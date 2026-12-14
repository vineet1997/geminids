import lookup from "@photostructure/tz-lookup";
import { cityHours, digest, worldSnapshot } from "./world.mjs";
import { assess, geometry } from "./model.ts";
import { distance } from "./nearby.ts";

const host = "https://tiles.vineet.cc/v1/";
const indexes = new Map(),
  tiles = new Map();

export function cycle(meta) {
  return [meta.start, ...["gfs", "aod", "ifs"].map((k) => meta.runs[k])]
    .map((d) => new Date(d).toISOString().replace(/\D/g, "").slice(0, 10))
    .join("-");
}
export function cellKey(lat, lon) {
  if (!(lat >= -65 && lat < 75 && lon >= -180 && lon <= 180)) return null;
  const x = lon === 180 ? 0 : Math.min(43199, Math.floor((lon + 180) * 120));
  const y = Math.min(16799, Math.floor((lat + 65) * 120));
  return Math.floor(x / 600) + 1 + "-" + (Math.floor(y / 600) + 1);
}
function cached(cache, key, max, load) {
  if (!cache.has(key)) {
    if (cache.size >= max) cache.delete(cache.keys().next().value);
    const value = load().catch((e) => {
      if (cache.get(key) === value) cache.delete(key);
      throw e;
    });
    cache.set(key, value);
  }
  return cache.get(key);
}
async function get(path) {
  const options = {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(18000),
  };
  // Some resolvers cache a missing record after a new domain goes live.
  const r = await fetch(host + path, options).catch((error) => {
    if (options.signal.aborted || typeof location === "undefined") throw error;
    return fetch("/sky-data/" + path, options);
  });
  if (!r.ok) throw Error("Map layer unavailable");
  return r;
}
async function packet(layer, key, length) {
  const index = cached(indexes, layer, 4, async () =>
    (await get(layer + "/index.json")).json(),
  );
  const [checks, raw] = await Promise.all([
    index,
    get(layer + "/" + key + ".bin").then((r) => r.arrayBuffer()),
  ]);
  if (raw.byteLength !== length || (await digest(raw)) !== checks[key])
    throw Error("Unverified map data");
  return raw;
}
export function loadGrid(meta, key) {
  if (!key) throw Error("Outside sky atlas");
  const wx = cycle(meta);
  return cached(tiles, wx + "/" + key, 18, async () => {
    const [sky, weather] = await Promise.all([
      packet("sky-2025", key, 360000),
      packet(wx, key, meta.hours * 441 * 12),
    ]);
    const [x, y] = key.split("-").map(Number);
    return {
      sky: new Uint8Array(sky),
      weather: new DataView(weather),
      west: (x - 1) * 5 - 180,
      south: (y - 1) * 5 - 65,
    };
  });
}
// The glow atlas uses pixel cells. Weather uses shared nodes every quarter degree.
export function sample(tile, lat, lon) {
  const x = Math.max(
    0,
    Math.min(4.999999999, (lon === 180 ? -180 : lon) - tile.west),
  );
  const y = Math.max(0, Math.min(4.999999999, lat - tile.south));
  const mag =
    10 +
    tile.sky[
      (Math.min(16799, Math.floor((lat + 65) * 120)) % 600) * 600 +
        (lon === 180 ? 0 : Math.min(43199, Math.floor((lon + 180) * 120)) % 600)
    ] /
      20;
  const i = Math.floor(x * 4),
    j = Math.floor(y * 4),
    a = x * 4 - i,
    b = y * 4 - j;
  const field = (hour, k) => {
    const pos = ((hour * 441 + j * 21 + i) * 6 + k) * 2;
    const get = (d) => tile.weather.getUint16(pos + d * 12, true);
    return Math.round(
      (1 - b) * ((1 - a) * get(0) + a * get(1)) +
        b * ((1 - a) * get(21) + a * get(22)),
    );
  };
  return { mag, field };
}
export function mapScore(tile, lat, lon, hour, e) {
  const { mag, field } = sample(tile, lat, lon);
  const cloud = Math.max(field(hour, 0), field(hour, 5)) / 10;
  return Math.round(
    assess(
      mag,
      { cloud, vis: field(hour, 3) / 100, aod: field(hour, 4) / 1000 },
      geometry(lat, lon, e),
      e.lunarFlux,
    ).score,
  );
}
export function pinHours(point, meta, tile, namedZone) {
  const { lat, lon } = point;
  const { mag, field } = sample(tile, lat, lon);
  const raw = new ArrayBuffer(meta.hours * 12),
    view = new DataView(raw);
  for (let t = 0; t < meta.hours; t++)
    for (let k = 0; k < 6; k++)
      view.setUint16(t * 12 + 2 * k, field(t, k), true);
  const zone = namedZone ?? lookup(lat, lon === 180 ? -180 : lon);
  const site = {
    ...point,
    index: 0,
    mag,
    zone,
    private: true,
    label: zone.replaceAll("_", " "),
  };
  return { site, checks: cityHours(site, meta, raw) };
}
export async function pinForecast(point, signal) {
  const { meta, oldest, directory } = await worldSnapshot(signal);
  const tile = await loadGrid(meta, cellKey(point.lat, point.lon));
  signal.throwIfAborted();
  const { site, checks } = pinHours(point, meta, tile);
  let nearest,
    km = 100;
  for (const city of directory.cities) {
    if (Math.abs(point.lat - city.lat) > 1) continue;
    const next = distance(point, city);
    if (next < km) {
      nearest = city;
      km = next;
    }
  }
  site.label = nearest
    ? (km < 1 ? "Near " : Math.round(km) + " km from ") +
      nearest.name +
      ", " +
      nearest.code
    : "Time zone · " + site.label;
  return { site, world: { meta, oldest, checks } };
}
