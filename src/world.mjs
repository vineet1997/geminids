import { assess, geometry, ephemeris } from "./model.ts";
import { classify } from "./point.ts";

const hour = 3600000;
export function mapsUrl({ lat, lon }) {
  return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)}%2C${lon.toFixed(6)}`;
}
const hashPattern = /^[a-f0-9]{64}$/;
export const normalize = (s) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const countries = new Intl.DisplayNames("en", { type: "region" });
export function cityIndex(rows) {
  const labels = new Map();
  return rows.map(
    ([id, name, ascii, code, region, lat, lon, zone, pop, mag], index) => {
      if (!labels.has(code)) labels.set(code, countries.of(code));
      const country = labels.get(code);
      const label = [
        ...new Set([region !== name ? region : "", country].filter(Boolean)),
      ].join(", ");
      return {
        id,
        name,
        label,
        code,
        zone,
        lat,
        lon,
        pop,
        mag,
        index,
        keys: [normalize(name), normalize(ascii)],
        context: normalize(label + " " + code),
      };
    },
  );
}
export function matchCities(cities, query) {
  const [q, region] = normalize(query).split(/,\s*/, 2);
  if (q.length < 2) return [];
  const groups = [[], [], []];
  for (const city of cities) {
    if (region && !city.context.includes(region)) continue;
    const [a, b] = city.keys;
    const rank =
      a === q || b === q
        ? 0
        : a.startsWith(q) || b.startsWith(q)
          ? 1
          : q.length >= 3 && (a.includes(q) || b.includes(q))
            ? 2
            : 3;
    if (rank < 3 && groups[rank].length < 6)
      groups[rank].push({ ...city, rank });
  }
  return groups.flat().slice(0, 6);
}
export function validateWorld(meta, directory, now) {
  const start = Date.parse(meta.start);
  if (
    meta.catalog !== directory.digest ||
    meta.count !== directory.cities.length ||
    meta.hours !== 60 ||
    meta.size !== 256 ||
    !Array.isArray(meta.chunks) ||
    meta.chunks.length !== Math.ceil(meta.count / meta.size) ||
    !meta.chunks.every((s) => hashPattern.test(s)) ||
    !Number.isFinite(start) ||
    start % (3 * hour) ||
    start > now
  )
    throw Error("Invalid forecast");
  const runs = ["gfs", "ifs", "aod"].map((k) => Date.parse(meta.runs[k]));
  if (
    !runs.every(
      (t) =>
        Number.isFinite(t) &&
        t % (6 * hour) === 0 &&
        t < start &&
        t >= start - 18 * hour,
    )
  )
    throw Error("Invalid cycles");
  return Math.min(...runs);
}
async function checked(path, signal, cache = "no-cache") {
  const r = await fetch("/data/world/" + path, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    cache,
  });
  if (!r.ok) throw Error("Forecast unavailable");
  return r;
}
export async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
let loading;
export function directoryWorld() {
  return (loading ??= checked("cities.json", new AbortController().signal)
    .then((r) => r.arrayBuffer())
    .then(async (bytes) => ({
      digest: await digest(bytes),
      cities: cityIndex(JSON.parse(new TextDecoder().decode(bytes))),
    }))
    .catch((e) => {
      loading = undefined;
      throw e;
    }));
}
export async function worldSnapshot(signal) {
  const [directory, meta] = await Promise.all([
    directoryWorld(),
    checked("forecast.json", signal).then((r) => r.json()),
  ]);
  const oldest = validateWorld(meta, directory, Date.now());
  return { directory, meta, oldest };
}
export async function forecastWorld(site, signal) {
  const { directory, meta, oldest } = await worldSnapshot(signal);
  if (directory.cities[site.index]?.id !== site.id) throw Error("City changed");
  if (Date.now() - oldest > 18 * hour) return { oldest, meta, checks: [] };
  const page = Math.floor(site.index / meta.size),
    hash = meta.chunks[page];
  const raw = await (
    await checked(hash + ".bin", signal, "default")
  ).arrayBuffer();
  if (
    (await digest(raw)) !== hash ||
    raw.byteLength !==
      Math.min(meta.size, meta.count - page * meta.size) * meta.hours * 12
  )
    throw Error("Packet mismatch");
  const checks = cityHours(site, meta, raw);
  return { oldest, meta, checks };
}
export function localDate(
  zone,
  at,
  options = {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  },
) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    ...options,
  }).format(new Date(at));
}
export function windowText(zone, at, now = 0) {
  const start = Math.max(now, at - hour / 2),
    end = at + hour / 2;
  const clock = { hour: "numeric", minute: "2-digit", hour12: true };
  const day = { month: "short", day: "numeric" };
  const first = localDate(zone, start, day);
  const last = localDate(zone, end, day);
  return (
    first +
    " · " +
    (now > at - hour / 2 ? "now" : localDate(zone, start, clock)) +
    " – " +
    (first === last ? "" : last + " · ") +
    localDate(zone, end, clock)
  );
}
// Local noon separates observing nights. Never infer the destination date from the viewer's device.
export function cityHours(site, meta, raw) {
  const { lat, lon, mag, zone } = site;
  const view = new DataView(raw);
  const times = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
  });
  const checks = [];
  for (let t = 0; t < meta.hours; t++) {
    const at = Date.parse(meta.start) + t * hour;
    const parts = Object.fromEntries(
      times.formatToParts(at).map((x) => [x.type, Number(x.value)]),
    );
    const night = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day - (parts.hour < 12 ? 1 : 0),
    );
    if (night < Date.UTC(2026, 11, 12) || night > Date.UTC(2026, 11, 15))
      continue;
    const e = ephemeris(new Date(at)),
      geo = geometry(lat, lon, e);
    const twilight = Math.max(0, Math.min(1, (-geo.sun - 12) / 6));
    const ceiling =
      100 * twilight * Math.max(0, Math.sin((geo.radiant * Math.PI) / 180));
    const read = (i) =>
      view.getUint16(
        ((site.index % meta.size) * meta.hours + t) * 12 + 2 * i,
        true,
      );
    const w = {
      gfs: read(0) / 10,
      temp: read(1) / 10 - 100,
      rh: read(2) / 10,
      vis: read(3) / 100,
      aod: read(4) / 1000,
      ifs: read(5) / 10,
    };
    if (
      w.gfs > 100 ||
      w.ifs > 100 ||
      w.rh > 100 ||
      w.temp > 65 ||
      w.vis > 200 ||
      w.aod > 30 ||
      !(mag > 10 && mag <= 22)
    )
      throw Error("Invalid measurements");
    const score = (cloud) => assess(mag, { ...w, cloud }, geo, e.lunarFlux);
    const a = score(w.gfs),
      b = score(w.ifs),
      f = a.score <= b.score ? a : b;
    const terms = { ...f.terms, twilight };
    const reason = Object.keys(terms).sort((x, y) => terms[x] - terms[y])[0];
    checks.push({
      at,
      night,
      ceiling,
      reason,
      raw: f.score,
      ...w,
      ...geo,
      ...classify(a.score, b.score),
    });
  }
  return checks;
}
export function nightOptions(checks, now) {
  const groups = new Map();
  for (const c of checks) {
    if (c.ceiling <= 0 || c.at < now) continue;
    if (!groups.has(c.night)) groups.set(c.night, []);
    groups.get(c.night).push(c);
  }
  return [...groups].map(([night, rows]) => {
    const winner = rows.reduce((best, c) =>
      c.low > best.low ||
      (c.low === best.low &&
        (best.split !== c.split
          ? !c.split
          : c.raw > best.raw ||
            (c.raw === best.raw && c.ceiling > best.ceiling)))
        ? c
        : best,
    );
    return {
      night,
      rows,
      winner,
      ceiling: Math.max(
        ...checks.filter((c) => c.night === night).map((c) => c.ceiling),
      ),
    };
  });
}
export function readWorldPlan(hash) {
  const match = /^#world-(\d{1,10})-(\d{13})$/.exec(hash);
  if (!match) return null;
  const at = Number(match[2]);
  if (at % hour || at < Date.UTC(2026, 11, 11) || at >= Date.UTC(2026, 11, 18))
    return null;
  return { id: Number(match[1]), at };
}
