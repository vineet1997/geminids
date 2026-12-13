import { clamp, inside, ephemeris, hours, timeUTC } from "./model";
export type Night = {
  day: number;
  gfs: string;
  aod: string;
  ifs: string;
  file: string;
};
export type Forecast = { generated: string; nights: Night[] };
export type Place = [string, number, number, number];
export type Stay = [string, number, number, string];
export type Land = [number, number][][];
export const base = "/data/";
export async function get<T>(file: string): Promise<T> {
  const res = await fetch(base + file);
  if (!res.ok) throw Error(file);
  return res.json();
}
async function bytes(file: string, length: number) {
  const r = await fetch(base + file);
  if (!r.ok) throw Error(file);
  const data = await r.arrayBuffer();
  if (data.byteLength !== length) throw Error("Invalid " + file);
  return data;
}
const cache = new Map<string, Promise<Uint16Array>>();
export async function forecast(n: Night) {
  if (!cache.has(n.file))
    cache.set(
      n.file,
      bytes(n.file, 9 * 141 * 141 * 12)
        .then((d) => new Uint16Array(d))
        .catch((e) => {
          cache.delete(n.file);
          throw e;
        }),
    );
  return {
    n,
    weather: await cache.get(n.file)!,
    astro: hours.map((_, i) => ephemeris(timeUTC(n.day, i))),
  };
}
export type Frame = Awaited<ReturnType<typeof forecast>>;
const pending = new Map<string, Promise<void>>(),
  detailed = new Map<string, Uint8Array>();
let overview: Uint8Array;
export async function initSky() {
  overview = new Uint8Array(await bytes("sky/overview.bin", 1050 * 1050));
}
export const cell = (y: number, x: number) => [
  clamp(Math.floor((x + 180) / 5) + 1, 50, 56),
  clamp(Math.floor((y + 65) / 5) + 1, 15, 21),
];
export const hasSky = (x: number, y: number) => detailed.has(x + "-" + y);
export function requestSky(x: number, y: number) {
  const name = x + "-" + y;
  if (detailed.has(name)) return Promise.resolve();
  if (!pending.has(name)) {
    pending.set(
      name,
      bytes("sky/" + name + ".bin", 360000)
        .then((d) => {
          detailed.set(name, new Uint8Array(d));
        })
        .finally(() => pending.delete(name)),
    );
  }
  return pending.get(name)!;
}
export function skyAt(y: number, x: number, fine = true) {
  if (!inside(y, x)) return NaN;
  const col = Math.min(4199, Math.floor((x - 65) * 120)),
    row = Math.min(4199, Math.floor((y - 5) * 120));
  const tile = fine
    ? detailed.get(
        50 + Math.floor(col / 600) + "-" + (15 + Math.floor(row / 600)),
      )
    : null;
  return (
    10 +
    (tile
      ? tile[(row % 600) * 600 + (col % 600)]
      : overview[(row >> 2) * 1050 + (col >> 2)]) /
      20
  );
}
export const homes: Stay[] = [
  ["Aranyam · Deota", 27.812, 76.759, "1576142081669256699"],
  ["Sanjhry · Deota", 27.812, 76.759, "1642700088771285249"],
  ["Amrai · Deota", 27.812, 76.759, "1502175391957020001"],
  ["Nellie's Farm · Patan Kalan", 28.053, 76.85, "26821034"],
  ["Swechha · Bhoodli", 28.163, 76.873, "930251234069973152"],
  ["Casa Serene · Tapukara", 28.08, 76.8, "902824686875498093"],
  ["Farm stay · Akbarpur", 27.43, 76.56, "30593073"],
  ["Farm stay · Mahendragarh", 28.27, 76.15, "1711537770330477165"],
  ["Villa · Palwal", 28.15, 77.33, "1310610386875395287"],
  ["Farm stay · Sohna", 28.24, 77.065, "972357674584482996"],
  ["Tanzi Home · Langza", 32.27, 78.08, "1625270541777796994"],
  ["River view room · Kaza", 32.225, 78.07, "834130398407136170"],
  ["Cabin · Jibhi", 31.59, 77.35, "1551564922936002743"],
  ["Farm stay · Diskit", 34.55, 77.55, "1204250758821683983"],
  ["Jade House · Leh", 34.16, 77.58, "27649239"],
  ["Cottage · Mukteshwar", 29.47, 79.65, "1358384783180524090"],
  ["Farm stay · Rishikesh", 30.09, 78.27, "1739276820274564299"],
  ["Farm stay · Bhuj", 23.25, 69.67, "1080207266316654586"],
  ["GreenArts · Jaisalmer", 26.92, 70.91, "21584630"],
  ["Farm stay · Pushkar", 26.49, 74.55, "1322146308179179864"],
  ["Farm stay · Udaipur", 24.58, 73.69, "921120877282864536"],
  ["Rang Mahal · Sawai Madhopur", 26.02, 76.35, "1526079319025673416"],
  ["Guest room · Khajuraho", 24.85, 79.93, "22806172"],
  ["Cottage · Pachmarhi", 22.47, 78.43, "1492876659900133358"],
  ["Khet · Jagdalpur", 19.07, 82.02, "1466054238844846368"],
  ["Home stay · Bodh Gaya", 24.695, 84.99, "1287555081275068093"],
  ["Apartment · Puri", 19.81, 85.83, "1832496894161087769"],
  ["Farm stay · Darjeeling", 27.04, 88.27, "53436199"],
  ["Dome · Shillong", 25.57, 91.88, "1646939602143028341"],
  ["Cottage · Majuli", 26.96, 94.17, "1293413758820578730"],
  ["Farm stay · Ziro", 27.55, 93.83, "36447759"],
  ["Sunberry Farms · Panchgani", 17.92, 73.8, "1221388139703006063"],
  ["Cottage · South Goa", 15.02, 74.05, "1784577958043971762"],
  ["Guest room · Hampi area", 15.34, 76.46, "977965465738874214"],
  ["Coffee estate · Madikeri", 12.42, 75.74, "1583467075085280561"],
  ["Orchard cabin · Kodaikanal", 10.24, 77.49, "1677484475188962690"],
  ["Treehouse · Munnar", 10.09, 77.06, "48837541"],
  ["Roys Villa · Havelock Island", 11.98, 93.0, "1389122974148941575"],
];
export const extra: Place[] = [
  ["New Delhi", 28.6139, 77.209, 1e7],
  ["Hanle", 32.78, 78.96, 100],
  ["Tehla", 27.24, 76.45, 101],
  ["Sariska", 27.425, 76.44, 100],
  ["Mangar", 28.39, 77.18, 100],
  ["Deota", 27.812, 76.759, 100],
  ["Patan Kalan", 28.053, 76.85, 100],
  ["Bhoodli", 28.163, 76.873, 100],
  ["Pangong Tso", 33.75, 78.65, 100],
  ["Kaza", 32.225, 78.07, 100],
  ["Spiti Valley", 32.25, 78.08, 100],
  ["Jibhi", 31.59, 77.35, 100],
  ["Rann of Kutch", 23.81, 69.51, 100],
  ["Swaraj Dweep", 11.98, 93, 100],
];
