// Keep mobile requests local. Source grids are also used by the full map.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { evaluate } from "../src/point.ts";
import { ephemeris, hours, timeUTC } from "../src/model.ts";
const base = "public/data/";
const out = base + "local/";
mkdirSync(out, { recursive: true });
function read(file, size) {
  const b = readFileSync(base + file);
  if (b.length !== size) throw Error("Unexpected grid size in " + file);
  return b;
}
const atlas = Buffer.alloc(4200 * 4200);
for (let y = 0; y < 7; y++)
  for (let x = 0; x < 7; x++) {
    const b = read("sky/" + (50 + x) + "-" + (15 + y) + ".bin", 600 * 600);
    for (let j = 0; j < 600; j++)
      b.copy(atlas, (600 * y + j) * 4200 + x * 600, j * 600, (j + 1) * 600);
  }
// Each 1.25° square has a 50-pixel border so the map can centre on any cell.
// Zero outside the atlas is a no-coverage sentinel, never inferred brightness.
for (let y = 0; y < 28; y++)
  for (let x = 0; x < 28; x++) {
    const b = Buffer.alloc(250 * 250);
    const left = 150 * x - 50;
    for (let j = 0; j < 250; j++) {
      const row = 150 * y - 50 + j;
      if (row < 0 || row >= 4200) continue;
      atlas.copy(
        b,
        250 * j + Math.max(0, -left),
        4200 * row + Math.max(0, left),
        4200 * row + Math.min(4200, left + 250),
      );
    }
    writeFileSync(out + "sky25-" + x + "-" + y + ".bin", b);
  }
// One extra grid point on each far edge for bilinear interpolation.
const { nights } = JSON.parse(readFileSync(base + "forecast.json", "utf8"));
const towns = JSON.parse(readFileSync(base + "india.json", "utf8"));
for (const n of nights) {
  const { file } = n;
  const wx = read(file, 9 * 141 * 141 * 12);
  const grid = new Uint16Array(wx.buffer, wx.byteOffset, wx.length / 2);
  const frames = hours.map((_, h) => ephemeris(timeUTC(n.day, h)));
  // A 100 km halo around each request tile keeps exact GPS coordinates local.
  const candidates = [];
  const nearby = Array.from({ length: 196 }, () => []);
  for (const [id, name, lat, lon] of towns) {
    const x = Math.min(4199, Math.floor((lon - 65) * 120));
    const y = Math.min(4199, Math.floor((lat - 5) * 120));
    const raw = atlas[y * 4200 + x];
    if (!raw || raw > 240) throw Error("Missing atlas value for " + id);
    const sky = 10 + raw / 20;
    const checks = evaluate({ name, lat, lon }, n, sky, grid, frames);
    const row = [id, name, lat, lon, checks.flatMap((c) => [c.g, c.i])];
    candidates.push(row);
    // 1° latitude and 1.25° longitude conservatively cover 100 km up to 40° N.
    for (
      let j = Math.max(0, Math.floor((39 - lat) / 2.5));
      j <= Math.min(13, Math.floor((41 - lat) / 2.5));
      j++
    )
      for (
        let i = Math.max(0, Math.floor((lon - 66.25) / 2.5));
        i <= Math.min(13, Math.floor((lon - 63.75) / 2.5));
        i++
      )
        nearby[j * 14 + i].push(row);
  }
  // Load the compact paired scores only when someone explores a trip.
  writeFileSync(
    out + "candidates-" + file + ".json",
    JSON.stringify({ file, rows: candidates }),
  );
  for (let y = 0; y < 14; y++)
    for (let x = 0; x < 14; x++) {
      writeFileSync(
        out + "areas-" + x + "-" + y + "-" + file + ".json",
        JSON.stringify({ file, rows: nearby[y * 14 + x] }),
      );
      const b = Buffer.alloc(9 * 11 * 11 * 12);
      for (let h = 0; h < 9; h++)
        for (let j = 0; j < 11; j++) {
          const start = ((h * 141 + y * 10 + j) * 141 + x * 10) * 12;
          wx.copy(b, (h * 11 + j) * 11 * 12, start, start + 11 * 12);
        }
      writeFileSync(out + x + "-" + y + "-" + file, b);
    }
}
