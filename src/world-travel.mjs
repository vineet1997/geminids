import { distance } from "./nearby.ts";
import { rating, ephemeris, assess, defaults } from "./model.ts";
import { radius, shortlist } from "./travel-scan.mjs";
import {
  digest,
  worldSnapshot,
  nightOptions,
  readWorldPlan,
} from "./world.mjs";
import {
  cellKey,
  loadGrid,
  pinHours,
  mapScore,
  cycle,
} from "./global-grid.mjs";

const hour = 3600000;
const names = new Intl.DisplayNames("en", { type: "region" });
const wrap = (x) => ((x + 540) % 360) - 180;
const packKey = (lat, lon) =>
  Math.floor((wrap(lon) + 180) / 10) + "-" + Math.floor((lat + 70) / 10);
const cache = new Map();
async function bytes(key) {
  const res = await fetch("/data/areas/" + key + ".json", {
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok) throw Error("No area catalogue");
  return res.arrayBuffer();
}
const decode = (raw) => JSON.parse(new TextDecoder().decode(raw));
export async function pack(key, index) {
  const hash = index[key];
  if (!hash) return null;
  if (!/^[0-9a-f]{64}$/.test(hash)) throw Error("Invalid area checksum");
  if (cache.has(hash)) return cache.get(hash);
  const raw = await bytes(key);
  if ((await digest(raw)) !== hash) throw Error("Invalid area data");
  const result = decode(raw);
  if (cache.size >= 12) cache.delete(cache.keys().next().value);
  cache.set(hash, result);
  return result;
}
export function areaSite(key, [id, name, lat, lon, code, region, zone]) {
  return {
    areaKey: key,
    id: String(id),
    name,
    lat,
    lon,
    code,
    zone,
    label: [region, names.of(code)].filter(Boolean).join(", "),
  };
}
export function readAreaPlan(hash) {
  const match = /^#area-(\d{1,2})-(\d{1,2})-(\d{1,10})-(\d{13})$/.exec(hash);
  if (!match || +match[1] > 35 || +match[2] > 14) return null;
  const plan = readWorldPlan("#world-" + match[3] + "-" + match[4]);
  return plan ? { ...plan, key: match[1] + "-" + match[2] } : null;
}
export async function sharedArea(hash) {
  const plan = readAreaPlan(hash);
  if (!plan) throw Error("Invalid plan");
  const data = await pack(plan.key, decode(await bytes("index")));
  const row = data?.sites.find((row) => row[0] === plan.id);
  if (!row) throw Error("Unknown place");
  return { site: areaSite(plan.key, row), at: plan.at };
}
export function areaHash(site, at) {
  if (!site.areaKey || site.private) throw Error("Private origin");
  return "#area-" + site.areaKey + "-" + site.id + "-" + at;
}
export async function areaForecast(site, signal) {
  const { meta, oldest } = await worldSnapshot(signal);
  if (Date.now() - oldest > 18 * hour)
    return { site, world: { meta, oldest, checks: [] } };
  const grid = await loadGrid(meta, cellKey(site.lat, site.lon));
  signal.throwIfAborted();
  const result = pinHours(site, meta, grid, site.zone);
  return {
    site: { ...site, mag: result.site.mag },
    world: { meta, oldest, checks: result.checks },
  };
}

// Index boundary segments in latitude strips. Each crossing toggles the country
// at the query point, including polygon holes. Lakes take priority over land.
function countryReader(key, edges) {
  const [x, y] = key.split("-").map(Number);
  const strips = Array.from({ length: 100 }, () => []);
  for (const [code, coords] of edges) {
    for (let i = 2; i < coords.length; i += 2) {
      const a = coords[i - 2],
        b = coords[i - 1],
        c = coords[i],
        d = coords[i + 1];
      if (b === d) continue;
      const edge = [a, b, c, d, code];
      for (
        let k = Math.floor(Math.min(b, d) / 1000);
        k <= Math.min(99, Math.floor(Math.max(b, d) / 1000));
        k++
      )
        strips[k].push(edge);
    }
  }
  return (lat, lon) => {
    const u = (wrap(lon) + 180 - x * 10) * 10000,
      v = (lat + 70 - y * 10) * 10000;
    const codes = new Set();
    for (const [a, b, c, d, code] of strips[Math.floor(v / 1000)] ?? []) {
      if (b > v !== d > v && u < a + ((v - b) * (c - a)) / (d - b)) {
        if (codes.has(code)) codes.delete(code);
        else codes.add(code);
      }
    }
    return codes.size === 1 && !codes.has("~") ? [...codes][0] : null;
  };
}
export function geography(packs) {
  const lookups = new Map();
  return (lat, lon) => {
    const key = packKey(lat, lon);
    if (!packs.get(key)) return null;
    if (!lookups.has(key))
      lookups.set(key, countryReader(key, packs.get(key).edges));
    return lookups.get(key)(lat, lon);
  };
}
// A conservative geographic screen, never an assertion about the driving route.
export function plausible(origin, site, country) {
  const n = Math.ceil(site.km / 2);
  let water = 0;
  for (let i = 1; i <= n; i++) {
    const id = country(
      origin.lat + ((site.lat - origin.lat) * i) / n,
      origin.lon + (wrap(site.lon - origin.lon) * i) / n,
    );
    if (id && id !== site.code) return false;
    if (!id) {
      water += site.km / n;
      if (water > 6 || i === n) return false;
    } else water = 0;
  }
  return true;
}
export function packsAround(site) {
  const dy = radius / 110,
    dx = dy / Math.cos(((Math.abs(site.lat) + dy) * Math.PI) / 180);
  const keys = new Set();
  for (
    let y = Math.floor((Math.max(-65, site.lat - dy) + 70) / 10);
    y <= Math.floor((Math.min(74.99999, site.lat + dy) + 70) / 10);
    y++
  )
    for (
      let x = Math.floor((site.lon - dx + 180) / 10);
      x <= Math.floor((site.lon + dx + 180) / 10);
      x++
    )
      keys.add(((x + 36) % 36) + "-" + y);
  return [...keys];
}
export function opportunity(hours, homeBest) {
  let choice = null;
  for (let i = 1; i < hours.length; i++) {
    const a = hours[i - 1],
      b = hours[i];
    if (b.at - a.at !== hour) continue;
    const credible = (c) => {
      const baseline = Math.max(homeBest, c.home.high);
      return (
        c.low >= 30 &&
        c.low >= baseline + 5 &&
        rating(c.low) !== rating(baseline)
      );
    };
    if (!credible(a) || !credible(b)) continue;
    const floor = Math.min(a.low, b.low),
      best = a.low >= b.low ? a : b;
    if (
      !choice ||
      floor > choice.floor ||
      (floor === choice.floor && best.low > choice.best.low)
    )
      choice = { floor, best, first: a.at };
  }
  return choice;
}
function options(rows, zone) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "numeric",
    hourCycle: "h23",
  });
  const picks = [null, null];
  for (const c of rows) {
    if (c.split || c.ceiling <= 0) continue;
    const idx = Number(fmt.format(new Date(c.at))) < 12 ? 1 : 0;
    if (!picks[idx] || c.low > picks[idx].low) picks[idx] = c;
  }
  return picks;
}
export function difference(home, away, here, point) {
  const flux = ephemeris(new Date(away.at)).lunarFlux;
  const terms = (mag, c) => {
    const f = assess(mag, { ...c, cloud: Math.max(c.gfs, c.ifs) }, c, flux);
    return { ...f.terms, twilight: f.twilight };
  };
  const a = terms(home.mag, here),
    b = terms(point.mag, away);
  const gain = (k) => (b[k] / Math.max(a[k], 1e-8)) ** (defaults[k] ?? 1);
  const factor = Object.keys(a).sort((k, l) => gain(l) - gain(k))[0];
  return {
    sky: "Less sky glow",
    cloud: "Less cloud",
    air:
      here.vis < 2 && away.vis > here.vis ? "Better visibility" : "Less haze",
    twilight: "Less twilight",
    radiant: "Shower higher in the sky",
  }[factor];
}
// Small north-up location diagram. The distances on the cards use great circles.
function locator(site, areas, packs, code) {
  const east = 111.2 * Math.cos((site.lat * Math.PI) / 180);
  const xy = (lat, lon) => [
    east * wrap(lon - site.lon),
    111.2 * (site.lat - lat),
  ];
  const points = [[0, 0], ...areas.map((a) => xy(a.site.lat, a.site.lon))];
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const width = Math.max(...xs) - Math.min(...xs),
    height = Math.max(...ys) - Math.min(...ys);
  const scale = Math.min(326 / Math.max(width, 20), 230 / Math.max(height, 20));
  const cx = 200 - scale * (Math.min(...xs) + width / 2),
    cy = 150 - scale * (Math.min(...ys) + height / 2);
  const transform = ([x, y]) => [cx + x * scale, cy + y * scale];
  const edges = [];
  for (const [key, pack] of packs) {
    const [ix, iy] = key.split("-").map(Number);
    for (const [region, path] of pack?.edges ?? []) {
      if (region !== code && region !== "~") continue;
      const flat = [];
      for (let k = 0; k < path.length; k += 2) {
        const [x, y] = transform(
          xy(
            iy * 10 - 70 + path[k + 1] / 10000,
            ix * 10 - 180 + path[k] / 10000,
          ),
        );
        flat.push(Math.round(x), Math.round(y));
      }
      edges.push([region === "~", flat]);
    }
  }
  return {
    points: points.map(transform),
    edges,
    scale,
    labels: [site.name, ...areas.map((a) => a.site.name)],
  };
}
export async function discover(
  { site, world, at },
  signal,
  now = Date.now(),
  progress = () => {},
) {
  const { meta, oldest } = world;
  const nights = nightOptions(world.checks, now);
  const night = nights.find((n) => n.rows.some((c) => c.at === at));
  if (!night || now - oldest > 18 * hour) throw Error("Expired");
  const reference = night.winner;
  const base = {
    reference,
    next: nights.find((n) => n.night > night.night)?.winner,
    night: night.night,
    areas: [],
    count: 0,
    expires: Math.min(oldest + 18 * hour, ...night.rows.map((c) => c.at)),
  };
  if (reference.low >= 70) return { ...base, reason: "excellent" };
  const hours = night.rows
    .filter((c) => c.at - hour / 2 >= now)
    .map((home) => ({
      home,
      at: home.at,
      t: (home.at - Date.parse(meta.start)) / hour,
      e: ephemeris(new Date(home.at)),
    }));
  if (hours.length < 2) return { ...base, reason: "short" };
  const [index, snapshot] = await Promise.all([
    bytes("index").then(decode),
    worldSnapshot(signal),
  ]);
  if (cycle(meta) !== cycle(snapshot.meta)) throw Error("Changed forecast");
  const packs = new Map();
  await Promise.all(
    packsAround(site).map(async (key) =>
      packs.set(key, await pack(key, index)),
    ),
  );
  signal.throwIfAborted();
  const country = geography(packs),
    code = country(site.lat, site.lon);
  if (
    !code ||
    !/^[A-Z]{2}$/.test(code) ||
    code === "IN" ||
    (site.code && code !== site.code)
  )
    return { ...base, reason: "border" };
  const groups = new Map();
  for (const [key, data] of packs) {
    for (const row of data?.sites ?? []) {
      if (row[4] !== code) continue;
      const km = distance(site, { lat: row[2], lon: row[3] });
      if (km < 5 || km > radius) continue;
      const tileKey = cellKey(row[2], row[3]);
      if (!groups.has(tileKey)) groups.set(tileKey, []);
      groups.get(tileKey).push({ ...areaSite(key, row), km });
    }
  }
  const candidates = [];
  let pairMax = 0;
  let count = 0;
  const jobs = [...groups];
  const work = async () => {
    while (jobs.length) {
      signal.throwIfAborted();
      const [key, places] = jobs.pop();
      const tile = await loadGrid(meta, key);
      let last = performance.now();
      for (const place of places) {
        const series = hours.map((h) => ({
          at: h.at,
          home: h.home,
          low: mapScore(tile, place.lat, place.lon, h.t, h.e),
        }));
        for (let i = 1; i < series.length; i++)
          if (series[i].at - series[i - 1].at === hour)
            pairMax = Math.max(
              pairMax,
              Math.min(series[i].low, series[i - 1].low),
            );
        const choice = opportunity(series, reference.low);
        if (choice) candidates.push({ ...place, ...choice });
        count++;
        if (performance.now() - last > 16) {
          await new Promise((r) => setTimeout(r, 0));
          signal.throwIfAborted();
          last = performance.now();
        }
      }
      progress(count);
    }
  };
  await Promise.all([work(), work(), work()]);
  signal.throwIfAborted();
  // Only validate paths on the efficient frontier, then fill vacated slots.
  const rejected = new Set();
  let results = [];
  for (;;) {
    results = shortlist(candidates.filter((c) => !rejected.has(c.id)));
    const bad = results.filter((c) => !plausible(site, c, country));
    if (!bad.length) break;
    for (const c of bad) rejected.add(c.id);
  }
  const areas = [];
  for (const p of results) {
    const tile = await loadGrid(meta, cellKey(p.lat, p.lon));
    const { checks, site: point } = pinHours(p, meta, tile, p.zone);
    const chosen = checks.find((c) => c.at === p.best.at);
    if (!chosen || chosen.low !== p.best.low) continue;
    const rows = checks.filter(
      (c) => c.night === chosen.night && hours.some((h) => h.at === c.at),
    );
    if (
      !rows.some((c) => c.at === p.first) ||
      !rows.some((c) => c.at === p.first + hour)
    )
      continue;
    const { best, first, floor, ...area } = p;
    areas.push({
      site: area,
      chosen,
      first,
      windows: options(rows, p.zone),
      why: difference(site, chosen, best.home, point),
    });
  }
  const expires = Math.min(
    base.expires,
    ...areas.map((a) => a.first - hour / 2),
  );
  const overview = areas.length ? locator(site, areas, packs, code) : null;
  return {
    ...base,
    expires,
    areas,
    count,
    overview,
    pairMax,
    reason: groups.size ? "gain" : "coverage",
  };
}
