import {
  layerInfo,
  palette,
  geometry,
  withMoon,
  assess,
  ephemeris,
} from "./model.ts";
import { mapScore, sample } from "./global-grid.mjs";
import { nightOptions } from "./world.mjs";

export const groups = {
  Overview: ["score"],
  Sky: ["sky", "cloud", "spread", "aod", "vis"],
  Timing: ["moon", "radiant"],
  Comfort: ["temp", "rh"],
};

// The Moon layer shows how much brightness the Moon adds at the zenith.
// Altitude alone misses both the lunar phase and the existing sky glow.
const scales = {
  score: [
    "Viewing score",
    "0 · Poor",
    "10 · Excellent",
    "Higher scores mean better viewing conditions.",
  ],
  sky: [
    "Light pollution",
    "≤17 · Bright",
    "22 · Dark",
    "Sky brightness in mag/arcsec², excluding moonlight. This 2025 estimate stays fixed.",
  ],
  cloud: [
    "Cloud cover",
    "0% · Clear",
    "100% · Overcast",
    "The cloudier of the NOAA and ECMWF forecasts, as used for viewing.",
  ],
  spread: [
    "Cloud disagreement",
    "0 · Agree",
    "100 pp · Differ",
    "Gap between cloud forecasts in percentage points. Agreement does not guarantee clear sky.",
  ],
  aod: [
    "Aerosol haze",
    "0 · Clear",
    "≥1 · Hazy",
    "Aerosol optical depth (AOD). More particles can hide faint meteors.",
  ],
  vis: [
    "Visibility",
    "0 km",
    "≥25 km",
    "Horizontal visibility near the ground. Fog can limit viewing even under clear skies.",
  ],
  moon: [
    "Moon interference",
    "0 · None",
    "≥3 mag",
    "Modelled loss of sky darkness overhead from moonlight, in magnitudes. Lower is better.",
    0,
    3,
  ],
  radiant: [
    "Radiant altitude",
    "≤0° · Horizon",
    "90° · Overhead",
    "The point meteors appear to come from. Higher usually means more visible paths.",
  ],
  temp: [
    "Temperature",
    "≤−15°C",
    "≥35°C",
    "Air temperature helps you plan what to wear. It has no direct score weight.",
  ],
  rh: [
    "Humidity",
    "0% · Dry",
    "100% · Humid",
    "Relative humidity helps you anticipate dew. It has no direct score weight.",
  ],
};

export const layers = Object.fromEntries(
  Object.entries(scales).map(([key, [name, left, right, help, min, max]]) => {
    const [, , lo, hi, colors] = layerInfo[key];
    const floor = min ?? lo,
      span = (max ?? hi) - floor,
      lut = palette(key);
    return [
      key,
      {
        name,
        left,
        right,
        help,
        gradient: "linear-gradient(90deg,#" + colors.join(",#") + ")",
        color: (v) =>
          lut[
            Math.max(0, Math.min(255, Math.round(((v - floor) * 255) / span)))
          ],
      },
    ];
  }),
);

export function rasterValue(key, tile, lat, lon, hour, e) {
  if (key === "score") return mapScore(tile, lat, lon, hour, e);
  if (key === "radiant") return geometry(lat, lon, e).radiant;
  const { mag, field } = sample(tile, lat, lon);
  switch (key) {
    case "sky":
      return mag;
    case "cloud":
      return Math.max(field(hour, 0), field(hour, 5)) / 10;
    case "spread":
      return Math.abs(field(hour, 0) - field(hour, 5)) / 10;
    case "aod":
      return field(hour, 4) / 1000;
    case "vis":
      return field(hour, 3) / 100;
    case "moon":
      return mag - withMoon(mag, geometry(lat, lon, e).moon, e.lunarFlux);
    case "temp":
      return field(hour, 1) / 10 - 100;
    case "rh":
      return field(hour, 2) / 10;
    default:
      throw Error("Unknown layer");
  }
}

export function inspect(site, check, weights) {
  const cloud = Math.max(check.gfs, check.ifs);
  const f = assess(
    site.mag,
    { ...check, cloud },
    check,
    ephemeris(new Date(check.at)).lunarFlux,
    weights,
  );
  return {
    ...f,
    score: Math.round(f.score),
    moon: site.mag - f.effective,
    spread: Math.abs(check.gfs - check.ifs),
  };
}

export function measure(key, v) {
  if (key === "score") return (v / 10).toFixed(1) + "/10";
  if (key === "moon") return v.toFixed(2) + " mag";
  const digits = ["aod", "sky"].includes(key)
    ? 2
    : ["temp", "vis", "spread", "cloud"].includes(key)
      ? 1
      : 0;
  return v.toFixed(digits) + layerInfo[key][1];
}

// Keep the UTC instant fixed when moving a pin across a time zone.
// A daylight check can be inspected but must never become a viewing plan.
export function watchChoice(checks, at, now) {
  const current = checks.find((c) => c.at === at && c.at >= now);
  const nights = nightOptions(checks, now);
  const best = (nights.find((n) => n.night === current?.night) ?? nights[0])
    ?.winner;
  return {
    current,
    best,
    planAt: current?.ceiling > 0 ? current.at : best?.at,
  };
}
