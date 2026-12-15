import { assess, geometry, inside, weatherAt } from "./model";
import { loadPoint, stale } from "./point";
import { cause, scan, windows } from "./travel-scan.mjs";
import { routePool } from "./drive-options.mjs";

export function status(n, checks, now) {
  const first = checks.findIndex((c) => c.at >= now);
  if (first < 0) return "ended";
  if (stale(n, now)) return "dated";
  return "current";
}

export function describe(p, checks, first) {
  return {
    ...p,
    mag: checks[0].f.sky,
    windows: windows(checks.map((c, i) => (i < first ? null : c))),
    checks: checks.map((c) => ({
      ...c,
      reason: cause(c),
      gfs: Math.round(c.f.gfs),
      ifs: Math.round(c.f.ifs),
      temp: Math.round(c.f.temp),
      rh: Math.round(c.f.rh),
      aod: +c.f.aod.toFixed(2),
      moon: c.f.moon > 0,
      radiant: Math.round(c.f.radiant),
    })),
  };
}

export function homePlan(p, { n, checks }, now) {
  const first = checks.findIndex((c) => c.at >= now);
  const home = describe(p, checks, Math.max(0, first));
  const best = home.windows
    .filter((h) => h !== null)
    .sort((a, b) => checks[b].low - checks[a].low)[0];
  const homeHour = best ?? Math.max(0, first);
  return {
    n,
    home,
    homeHour,
    first,
    factor: home.checks[homeHour].reason,
    areas: [],
    status: status(n, checks, now),
  };
}

export function candidates(packet, file) {
  if (
    packet.file !== file ||
    !Array.isArray(packet.rows) ||
    !packet.rows.length
  )
    throw Error("Wrong area forecast");
  return packet.rows.map(([id, name, lat, lon, scores]) => {
    if (
      typeof id !== "string" ||
      typeof name !== "string" ||
      !inside(lat, lon) ||
      !Array.isArray(scores) ||
      scores.length !== 18 ||
      scores.some((v) => !Number.isInteger(v) || v < 0 || v > 100)
    )
      throw Error("Invalid area");
    return {
      id,
      name,
      lat,
      lon,
      checks: Array.from({ length: 9 }, (_, h) => ({
        low: Math.min(scores[2 * h], scores[2 * h + 1]),
      })),
    };
  });
}

export async function travel(trip, signal) {
  const { home, first, n } = trip;
  const response = await fetch("/data/local/candidates-" + n.file + ".json", {
    signal,
  });
  if (!response.ok) throw Error("Missing areas");
  const sites = candidates(await response.json(), n.file);
  const { count, results, eligible } = scan(
    { ...home, checks: home.checks.map((c, i) => (i < first ? null : c)) },
    sites,
  );
  const used = new Set([home.name]);
  const areas = await Promise.all(
    results.map(async (site) => {
      let name = site.name.replace(/[<>&"]/g, "");
      if (used.has(name))
        name += ` (${site.lat.toFixed(2)}, ${site.lon.toFixed(2)})`;
      used.add(name);
      const p = { id: site.id, name, lat: site.lat, lon: site.lon };
      const detail = await loadPoint(p, n.day, signal);
      if (
        detail.n.file !== n.file ||
        detail.checks.some((c, i) => c.low !== site.checks[i].low)
      )
        throw Error("Forecast changed");
      return {
        ...describe(p, detail.checks, first),
        km: Math.round(site.km),
        pair: site.pair,
      };
    }),
  );
  const centre = (key) => {
    const values = [home, ...areas].map((p) => p[key]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  return {
    areas,
    pool: routePool(eligible, results).map(
      ({ id, name, lat, lon, checks }) => ({
        id,
        name,
        lat,
        lon,
        zone: "Asia/Kolkata",
        series: home.checks
          .map((c, i) => ({ at: c.at, home: c, low: checks[i].low }))
          .slice(first),
      }),
    ),
    count,
    grid: {
      n: 241,
      step: 1 / 20,
      west: centre("lon") - 6,
      north: centre("lat") + 6,
    },
  };
}

export function viewingGrid(
  { n, step, west, north },
  { weather, astro },
  first,
  skyAt,
) {
  const cells = n * n,
    bytes = new Uint8Array(cells * 9).fill(255);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const lat = north - y * step,
        lon = west + x * step;
      if (!inside(lat, lon)) continue;
      const mag = skyAt(lat, lon, false);
      for (let h = 0; h < 9; h++) {
        const pos = h * cells + y * n + x;
        if (h < first) {
          bytes[pos] = 0;
          continue;
        }
        const w = weatherAt(weather, lat, lon, h),
          e = astro[h];
        w.cloud = Math.max(w.gfs, w.ifs);
        const { score } = assess(mag, w, geometry(lat, lon, e), e.lunarFlux);
        if (!Number.isFinite(score) || score < 0 || score > 100)
          throw Error("Invalid viewing score");
        bytes[pos] = Math.round(score);
      }
    }
  return bytes;
}
