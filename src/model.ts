import {
  Body,
  EquatorFromVector,
  GeoVector,
  Illumination,
  RotateVector,
  Rotation_EQJ_EQD,
  SiderealTime,
} from "astronomy-engine";

export const hours = [
  "20:30",
  "21:30",
  "22:30",
  "23:30",
  "00:30",
  "01:30",
  "02:30",
  "03:30",
  "04:30",
];
export const dates = ["Sat 12", "Sun 13", "Mon 14", "Tue 15"];
export const defaults = { cloud: 1, sky: 1, air: 1, radiant: 1 };
export type Weights = typeof defaults;
export type Weather = {
  cloud: number;
  gfs: number;
  ifs: number;
  spread: number;
  temp: number;
  rh: number;
  vis: number;
  aod: number;
};
export type Factors = Weather & {
  sky: number;
  sun: number;
  moon: number;
  radiant: number;
  moonLit: number;
  score: number;
  effective: number;
  terms: Weights;
  twilight: number;
};
export type Layer =
  | "score"
  | "sky"
  | "cloud"
  | "spread"
  | "rh"
  | "temp"
  | "vis"
  | "aod"
  | "moon"
  | "radiant";
export const clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(n, b));
const rad = Math.PI / 180;
export function timeUTC(day: number, hour: number) {
  return new Date(Date.UTC(2026, 11, day, 15 + hour));
}
export function inside(lat: number, lon: number) {
  return lat >= 5 && lat <= 40 && lon >= 65 && lon <= 100;
}
export function weatherAt(
  data: Uint16Array,
  lat: number,
  lon: number,
  hour: number,
): Weather {
  const x = clamp((lon - 65) * 4, 0, 140),
    y = clamp((40 - lat) * 4, 0, 140);
  const i = Math.min(139, Math.floor(x)),
    j = Math.min(139, Math.floor(y));
  const start = (hour * 141 * 141 + j * 141 + i) * 6,
    dx = x - i,
    dy = y - j;
  function value(k: number) {
    const z = start + k;
    return (
      (1 - dy) * ((1 - dx) * data[z] + dx * data[z + 6]) +
      dy * ((1 - dx) * data[z + 846] + dx * data[z + 852])
    );
  }
  const gfs = value(0) / 10,
    ifs = value(5) / 10;
  return {
    cloud: (gfs + ifs) / 2,
    gfs,
    ifs,
    spread: Math.abs(gfs - ifs),
    temp: value(1) / 10 - 100,
    rh: value(2) / 10,
    vis: value(3) / 100,
    aod: value(4) / 1000,
  };
}

// One ephemeris per hour. Rotate geocentric vectors to the true equator of date.
export function ephemeris(date: Date) {
  const rot = Rotation_EQJ_EQD(date);
  const equ = (body: Body) =>
    EquatorFromVector(RotateVector(rot, GeoVector(body, date, true)));
  const sun = equ(Body.Sun),
    moon = equ(Body.Moon),
    phase = Illumination(Body.Moon, date);
  const sidereal = SiderealTime(date) * 15;
  const alpha = phase.phase_angle;
  return {
    sun,
    moon,
    sidereal,
    moonLit: phase.phase_fraction * 100,
    lunarFlux: 10 ** (-0.4 * (3.84 + 0.026 * alpha + 4e-9 * alpha ** 4)),
    parallax: 6378 / (moon.dist * 149597870.7),
  };
}
export type Ephemeris = ReturnType<typeof ephemeris>;
export function geometry(lat: number, lon: number, e: Ephemeris) {
  const phi = lat * rad,
    st = e.sidereal + lon;
  function alt(ra: number, dec: number) {
    return (
      Math.asin(
        clamp(
          Math.sin(phi) * Math.sin(dec * rad) +
            Math.cos(phi) * Math.cos(dec * rad) * Math.cos((st - ra) * rad),
          -1,
          1,
        ),
      ) / rad
    );
  }
  const h = alt(e.moon.ra * 15, e.moon.dec);
  return {
    sun: alt(e.sun.ra * 15, e.sun.dec),
    moon: Math.atan2(Math.sin(h * rad) - e.parallax, Math.cos(h * rad)) / rad,
    radiant: alt(112, 33),
    moonLit: e.moonLit,
  };
}
// Krisciunas & Schaefer (1991), evaluated only at zenith. No local terrain or refraction.
export function withMoon(sky: number, moon: number, lunarFlux: number) {
  if (moon <= 0) return sky;
  const rho = 90 - moon,
    cos = Math.cos(rho * rad);
  const scattering = 10 ** 5.36 * (1.06 + cos * cos) + 10 ** (6.15 - rho / 40);
  const X = 1 / Math.sqrt(1 - 0.96 * cos ** 2),
    k = 0.2;
  const B =
    scattering * lunarFlux * 10 ** (-0.4 * k * X) * (1 - 10 ** (-0.4 * k));
  // Convert atlas mag/arcsec² to nanoLamberts and add scattered moonlight in linear units.
  const baseline = 34.08 * Math.exp(20.7233 - 0.92104 * sky);
  return sky - 2.5 * Math.log10(1 + B / baseline);
}
const limit = (m: number) => 7.93 - 5 * Math.log10(1 + 10 ** (4.316 - m / 5));
const reference = limit(22);
export function assess(
  sky: number,
  w: Weather,
  g: ReturnType<typeof geometry>,
  flux: number,
  weights: Weights = defaults,
): Factors {
  const effective = withMoon(sky, g.moon, flux);
  const terms = {
    cloud: clamp(1 - w.cloud / 100),
    sky: clamp(2.6 ** (limit(effective) - reference)),
    air: Math.min(2.6 ** (-1.086 * w.aod * 1.3), clamp(w.vis / 2)),
    radiant: clamp(Math.sin(g.radiant * rad)),
  };
  const twilight = clamp((-g.sun - 12) / 6);
  const score =
    100 *
    twilight *
    terms.cloud ** weights.cloud *
    terms.sky ** weights.sky *
    terms.air ** weights.air *
    terms.radiant ** weights.radiant;
  return {
    cloud: w.cloud,
    gfs: w.gfs,
    ifs: w.ifs,
    spread: w.spread,
    rh: w.rh,
    temp: w.temp,
    vis: w.vis,
    aod: w.aod,
    sun: g.sun,
    moon: g.moon,
    moonLit: g.moonLit,
    radiant: g.radiant,
    score,
    terms,
    sky,
    effective,
    twilight,
  };
}
export function compute(
  lat: number,
  lon: number,
  sky: number,
  wx: Uint16Array,
  hour: number,
  e: Ephemeris,
  weights: Weights,
) {
  return assess(
    sky,
    weatherAt(wx, lat, lon, hour),
    geometry(lat, lon, e),
    e.lunarFlux,
    weights,
  );
}
export function rating(score: number) {
  return score >= 70
    ? "Excellent"
    : score >= 50
      ? "Good"
      : score >= 30
        ? "Fair"
        : score >= 12
          ? "Limited"
          : "Poor";
}
export const layerInfo: Record<
  Layer,
  [string, string, number, number, string[], string, string]
> = {
  score: [
    "Viewing score",
    "/100",
    0,
    100,
    ["272342", "4c417e", "306687", "18958a", "55ccb0", "e0f8a0"],
    "Poor",
    "Excellent",
  ],
  sky: [
    "Sky darkness",
    " mag/arcsec²",
    17,
    22,
    ["f7aa65", "c66065", "713d74", "38437d", "1c787d", "94ebc0"],
    "Bright",
    "Dark",
  ],
  cloud: [
    "Cloud cover",
    "%",
    0,
    100,
    ["152439", "385696", "617fc1", "90abc7", "c3d4e7", "ffffff"],
    "Clear",
    "Overcast",
  ],
  spread: [
    "Cloud disagreement",
    " pp",
    0,
    100,
    ["162d4b", "386899", "94b9a6", "d6a051", "dc684b", "a93860"],
    "Agree",
    "Diverge",
  ],
  aod: [
    "Aerosol haze",
    " AOD",
    0,
    1,
    ["192f4a", "347e82", "84ad8e", "deb564", "da7253", "993653"],
    "Clean",
    "Hazy",
  ],
  vis: [
    "Visibility",
    " km",
    0,
    25,
    ["af4167", "dc8458", "c7ad72", "4a9d96", "256188", "142a49"],
    "Fog risk",
    "Clear",
  ],
  rh: [
    "Humidity",
    "%",
    0,
    100,
    ["8c504b", "dc985c", "bbc66b", "5ba4ab", "485db1", "402776"],
    "Dry",
    "Humid",
  ],
  temp: [
    "Temperature",
    "°C",
    -15,
    35,
    ["433a90", "367cce", "8acadd", "e4d185", "e6814e", "bb365b"],
    "Cold",
    "Hot",
  ],
  radiant: [
    "Radiant altitude",
    "°",
    0,
    90,
    ["282347", "50478a", "37759d", "23999b", "5cc3a0", "d0ee99"],
    "Horizon",
    "Overhead",
  ],
  moon: [
    "Moon altitude",
    "°",
    -20,
    60,
    ["171d34", "242d52", "535d89", "969ac4", "ded8b6", "ffe9a0"],
    "Below horizon",
    "High Moon",
  ],
};
export function fmt(key: Layer, value: number) {
  const digits =
    key === "aod" || key === "sky"
      ? 2
      : key === "vis" || key === "temp"
        ? 1
        : 0;
  return value.toFixed(digits) + layerInfo[key][1];
}
export function palette(key: Layer) {
  const scale = layerInfo[key][4].map((c) =>
    [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)),
  );
  return Array.from({ length: 256 }, (_, i) => {
    const t = (i / 255) * (scale.length - 1),
      j = Math.min(scale.length - 2, Math.floor(t));
    const [r, g, b] = scale[j].map((v, k) =>
      Math.round(v + (scale[j + 1][k] - v) * (t - j)),
    );
    return (255 << 24) | (b << 16) | (g << 8) | r;
  });
}
