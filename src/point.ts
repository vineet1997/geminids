import {
  assess,
  clamp,
  compute,
  defaults,
  ephemeris,
  hours,
  inside,
  rating,
  timeUTC,
  type Factors,
} from "./model";
import type { Forecast, Night, Place } from "./data";

export type Site = {
  name: string;
  lat: number;
  lon: number;
  private?: boolean;
};
export const dayNames = ["Sat 12", "Sun 13", "Mon 14", "Tue 15", "Wed 16"];
export const nightName = (day: number) => dayNames[day - 12] + " Dec";
export const sessionLabel = (day: number, now: number) =>
  now > +timeUTC(day, 3)
    ? nightName(day + 1) + " morning"
    : nightName(day) + " evening";
export const time = (h: number) =>
  ((h + 7) % 12) + 1 + ":30 " + (h < 4 ? "pm" : "am");
export const when = (day: number, h: number) =>
  nightName(day + Number(h >= 4)) + ", " + time(h) + " IST";
const dateFmt = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});
export const stamp = (v: string | number) =>
  dateFmt.format(new Date(v)) + " IST";
export const startDay = (now: number) =>
  [12, 13, 14, 15].find((d) => +timeUTC(d, 8) >= now) ?? 15;
export const oldest = (n: Night) =>
  Math.min(...[n.ifs, n.gfs, n.aod].map(Date.parse));
export const stale = (n: Night, now: number) => now - oldest(n) > 18 * 3600_000;
export function validate(meta: Forecast, day: number, now: number) {
  const n = meta.nights?.[day - 12];
  if (!n || n.day !== day || meta.nights.length !== 4)
    throw Error("Missing observing night");
  const cycles = [n.gfs, n.aod, n.ifs].map((t) => {
    const d = new Date(t);
    if (
      !Number.isFinite(+d) ||
      d.getUTCFullYear() !== 2026 ||
      d.getUTCMonth() !== 11 ||
      d.getUTCHours() % 6 ||
      d.getUTCMinutes() ||
      d.getUTCSeconds() ||
      +d > now ||
      +d >= +timeUTC(day, 0) ||
      !(+d <= Date.parse(meta.generated))
    )
      throw Error("Invalid run");
    return d.toISOString().slice(8, 13).replace("T", "");
  });
  if (n.file !== "wx-" + day + "-" + cycles.join("-") + ".bin")
    throw Error("Mismatched run");
  return n;
}
export function classify(a: number, b: number) {
  const g = Math.round(a),
    i = Math.round(b),
    low = Math.min(g, i),
    high = Math.max(g, i);
  const split = low < 30 && high >= 30;
  const range = rating(low) !== rating(high);
  const label = split
    ? "Forecasts split"
    : range
      ? rating(low) + " to " + rating(high).toLowerCase()
      : rating(low);
  return { g, i, low, high, split, range, label };
}
export function evaluate(
  p: Site,
  n: Night,
  sky: number,
  wx: Uint16Array,
  frames?: ReturnType<typeof ephemeris>[],
) {
  return hours.map((_, h) => {
    const at = timeUTC(n.day, h),
      e = frames?.[h] ?? ephemeris(at);
    const f = compute(p.lat, p.lon, sky, wx, h, e, defaults);
    const score = (cloud: number) =>
      assess(sky, { ...f, cloud }, f, e.lunarFlux).score;
    const moonless = assess(sky, f, f, 0);
    const reasons = limits(f, moonless.terms.sky);
    return { at: +at, h, f, reasons, ...classify(score(f.gfs), score(f.ifs)) };
  });
}
export type Check = ReturnType<typeof evaluate>[number];
function limits(f: Factors, dark: number) {
  const air = 2.6 ** (-1.086 * f.aod * 1.3),
    vis = clamp(f.vis / 2);
  const sky = dark > 0 ? f.terms.sky / dark : 1;
  const names = {
    cloud: "Cloud cover",
    sky:
      sky < dark
        ? "Moonlight"
        : sky === dark
          ? "Moonlight and skyglow"
          : "Light pollution",
    air:
      air < vis
        ? "Aerosol haze"
        : air === vis
          ? "Haze and low visibility"
          : "Low visibility",
    radiant: "A low Geminids radiant",
    twilight: "Twilight",
  };
  const terms = { ...f.terms, twilight: f.twilight };
  const min = Math.min(...Object.values(terms));
  return (Object.keys(terms) as (keyof typeof terms)[])
    .filter((k) => terms[k] === min)
    .map((k) => names[k]);
}
export function choose(
  checks: Check[],
  now: number,
  end: number,
  manual?: number,
) {
  const eligible = checks.filter((c) => c.at >= now && c.h <= end);
  const fair = eligible.filter((c) => c.low >= 30);
  const split = eligible.find((c) => c.split);
  const c =
    checks[manual ?? -1] ?? fair[0] ?? split ?? eligible[0] ?? checks[end];
  const better = fair.find(
    (v) => v.h > c.h && v.low > c.low && rating(v.low) !== rating(c.low),
  );
  return { eligible, fair, split, c, better };
}
export function region({ lat, lon }: Site) {
  if (!inside(lat, lon)) throw Error("Outside coverage");
  const x = Math.min(4199, Math.floor((lon - 65) * 120)),
    y = Math.min(4199, Math.floor((lat - 5) * 120));
  const i = Math.min(13, Math.floor(((lon - 65) * 4) / 10)),
    j = Math.min(13, Math.floor(((40 - lat) * 4) / 10));
  return {
    x: (x % 150) + 50,
    y: (y % 150) + 50,
    i,
    j,
    sky: "sky25-" + Math.floor(x / 150) + "-" + Math.floor(y / 150) + ".bin",
    weather: i + "-" + j + "-",
  };
}
export function unpack(
  r: ReturnType<typeof region>,
  tile: Uint8Array,
  packet: Uint16Array,
) {
  if (tile.length !== 62500 || packet.length !== 9 * 11 * 11 * 6)
    throw Error("Incomplete packet");
  const raw = tile[r.y * 250 + r.x];
  if (!raw || raw > 240) throw Error("Missing atlas cell");
  const grid = new Uint8Array(99 * 99);
  for (let y = 0; y < 99; y++) {
    const pos = (r.y + 49 - y) * 250 + r.x - 49;
    grid.set(tile.subarray(pos, pos + 99), y * 99);
  }
  return { sky: 10 + raw / 20, wx: expandWeather(r, packet), grid };
}
function expandWeather(r: ReturnType<typeof region>, packet: Uint16Array) {
  const max = [1000, 1650, 1000, 20000, 30000, 1000];
  if (
    packet.length !== 9 * 11 * 11 * 6 ||
    packet.some((v, k) => v > max[k % 6])
  )
    throw Error("Invalid weather field");
  // Restore original offsets to use exactly the same interpolation as the explorer.
  const wx = new Uint16Array(9 * 141 * 141 * 6);
  for (let h = 0; h < 9; h++)
    for (let y = 0; y < 11; y++) {
      const a = (11 * h + y) * 66;
      wx.set(
        packet.subarray(a, a + 66),
        ((h * 141 + 10 * r.j + y) * 141 + 10 * r.i) * 6,
      );
    }
  return wx;
}
export async function loadPoint(p: Site, day: number, signal: AbortSignal) {
  const r = region(p);
  async function read(path: string) {
    const resp = await fetch("/data/" + path, {
      signal,
      cache: path === "forecast.json" ? "no-cache" : "default",
    });
    if (!resp.ok) throw Error("Unavailable forecast");
    return resp;
  }
  const meta: Forecast = await (await read("forecast.json")).json();
  const n = validate(meta, day, Date.now());
  const packet = (name: string) =>
    read("local/" + name).then((r) => r.arrayBuffer());
  const [tile, wx] = await Promise.all([
    packet(r.sky),
    packet(r.weather + n.file),
  ]);
  const data = unpack(r, new Uint8Array(tile), new Uint16Array(wx));
  const checks = evaluate(p, n, data.sky, data.wx);
  return { n, checks, grid: data.grid, meta };
}

export type NightOption = {
  day: number;
  status: "dated" | "missing" | "split" | "weak" | "fair";
  check?: Check;
};

// A single good hour can help at home. Only travel suggestions require a pair.
export async function localNights(
  p: Site,
  data: Awaited<ReturnType<typeof loadPoint>>,
  end: number,
  now: number,
  signal: AbortSignal,
): Promise<NightOption[]> {
  const days = [12, 13, 14, 15].filter((day) => +timeUTC(day, end) >= now);
  return Promise.all(
    days.map(async (day): Promise<NightOption> => {
      try {
        const n = validate(data.meta, day, now);
        if (stale(n, now)) return { day, status: "dated" };
        let checks = data.checks;
        if (day !== data.n.day) {
          const response = await fetch(
            "/data/local/" + region(p).weather + n.file,
            { signal },
          );
          if (!response.ok) throw Error("Missing local forecast");
          const wx = expandWeather(
            region(p),
            new Uint16Array(await response.arrayBuffer()),
          );
          checks = evaluate(p, n, data.checks[0].f.sky, wx);
        }
        const { c, fair, split, eligible } = choose(checks, now, end);
        if (fair.length) return { day, status: "fair", check: c };
        if (split) return { day, status: "split", check: split };
        const best = eligible.reduce((a, b) => (a.low >= b.low ? a : b));
        return { day, status: "weak", check: best };
      } catch {
        return { day, status: "missing" };
      }
    }),
  );
}

const normalize = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const aliases: Record<string, string> = {
  gurgaon: "gurugram",
  bangalore: "bengaluru",
  bombay: "mumbai",
  calcutta: "kolkata",
  madras: "chennai",
  havelock: "swaraj dweep",
  cochin: "kochi",
  banaras: "varanasi",
  pondicherry: "puducherry",
  poona: "pune",
};
export function search(places: Place[], q: string): Site[] {
  const key = normalize(q);
  if (!key) return [];
  const terms = Object.keys(aliases)
    .filter((a) => key.length >= 3 && a.startsWith(key))
    .map((k) => aliases[k]);
  const rank = (s: string) =>
    s === key || aliases[key] === s
      ? 0
      : s.startsWith(key) || terms.includes(s)
        ? 1
        : s.includes(key)
          ? 2
          : 3;
  return places
    .map(([name, lat, lon, pop]) => ({
      name,
      lat,
      lon,
      pop,
      rank: rank(normalize(name)),
    }))
    .filter((x) => x.rank < 3)
    .sort((a, b) => a.rank - b.rank || b.pop - a.pop)
    .slice(0, 6);
}
export function coordinates(q: string): Site | undefined {
  const m = q
    .trim()
    .match(/^(-?\d+(?:\.\d+)?)\s*(?:,|\s)\s*(-?\d+(?:\.\d+)?)$/);
  if (m)
    return { name: "Selected point", lat: +m[1], lon: +m[2], private: true };
}
export function locate(
  geo?: Pick<Geolocation, "getCurrentPosition">,
): Promise<Site> {
  return new Promise((resolve, reject) => {
    const fail = (msg: string) =>
      reject(new Error(msg + " Search by town or coordinates instead."));
    if (!geo) return fail("Location is unavailable.");
    geo.getCurrentPosition(
      (p) =>
        resolve({
          name: "Your location",
          lat: p.coords.latitude,
          lon: p.coords.longitude,
          private: true,
        }),
      (err) =>
        fail(
          err.code === 1
            ? "Location permission declined."
            : err.code === 3
              ? "Location timed out."
              : "Location is unavailable.",
        ),
      { timeout: 10000, maximumAge: 60000 },
    );
  });
}
