import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readGrid } from "./grid";
import {
  assess,
  defaults,
  ephemeris,
  geometry,
  inside,
  timeUTC,
  weatherAt,
  withMoon,
} from "../src/model";
import { cell, homes, type Forecast } from "../src/data";
const clear = {
  cloud: 0,
  gfs: 0,
  ifs: 0,
  spread: 0,
  temp: 18,
  rh: 40,
  aod: 0,
  vis: 25,
};
const zenith = { sun: -30, moon: -10, radiant: 90, moonLit: 20 };
const score = (w = {}, g = {}, sky = 22) =>
  assess(sky, { ...clear, ...w }, { ...zenith, ...g }, 0.001).score;
test("Reference conditions, obstructions and daylight", () => {
  assert.equal(score(), 100);
  assert.equal(score({ cloud: 100 }), 0);
  assert.equal(score({ vis: 0 }), 0);
  assert.equal(score({}, { radiant: -10 }), 0);
  assert.equal(score({}, { sun: -12 }), 0);
  assert.equal(score({}, { sun: -15 }), 50);
  assert.ok(Math.abs(score({}, { radiant: 30 }) - 50) < 1e-8);
});
test("Sensitivity and physically directed losses", () => {
  assert.equal(score({ cloud: 50 }), 50);
  assert.equal(
    assess(22, { ...clear, cloud: 50 }, zenith, 0.001, {
      ...defaults,
      cloud: 2,
    }).score,
    25,
  );
  assert.ok(score({ aod: 0.5 }) < score({ aod: 0.1 }));
  assert.ok(score({}, {}, 18) < score({}, {}, 20));
  assert.equal(score({ rh: 100, temp: -12 }), 100);
  assert.equal(withMoon(21, -5, 0.001), 21);
  assert.ok(withMoon(21, 25, 0.001) < 21);
  assert.equal(score({ vis: 1, aod: 0.1 }), 50);
});
test("Indian local midnight and Delhi, evening of 14 December", () => {
  assert.equal(timeUTC(14, 4).toISOString(), "2026-12-14T19:00:00.000Z");
  const pos = (h: number) => geometry(28.61, 77.2, ephemeris(timeUTC(14, h)));
  assert.ok(pos(1).moon > 0 && pos(2).moon < 0);
  assert.ok(pos(6).radiant > 80 && pos(6).radiant < 87 && pos(6).sun < -18);
});
test("North to south grid, edges, interpolation, cloud disagreement and units", () => {
  const grid = new Uint16Array(141 * 141 * 6 * 9);
  grid.set([300, 1200, 500, 920, 200, 700]);
  grid.set([100, 1300, 100, 100, 300, 600], 6);
  grid.set([600, 1200, 500, 920, 200, 200], 141 * 6);
  grid.set([500, 1220, 300, 1200, 1500, 1000], grid.length - 6);
  assert.deepEqual(weatherAt(grid, 40, 65, 0), {
    cloud: 50,
    gfs: 30,
    ifs: 70,
    spread: 40,
    temp: 20,
    rh: 50,
    vis: 9.2,
    aod: 0.2,
  });
  assert.equal(weatherAt(grid, 40, 65.125, 0).gfs, 20);
  assert.equal(weatherAt(grid, 39.875, 65, 0).gfs, 45);
  assert.equal(weatherAt(grid, 5, 100, 8).cloud, 75);
  assert.ok(!inside(40.01, 65));
});
const read = (path: string) => readFileSync("public/data/" + path);
test("All 715,716 packed weather records, model cycles and dimensions", () => {
  const m: Forecast = JSON.parse(read("forecast.json").toString());
  assert.deepEqual(
    m.nights.map((n) => n.day),
    [12, 13, 14, 15],
  );
  for (const n of m.nights) {
    for (const run of [n.aod, n.gfs, n.ifs])
      assert.ok(
        Date.parse(run) < timeUTC(n.day, 0).valueOf() &&
          Date.parse(run) <= Date.parse(m.generated),
      );
    const grid = readGrid(n.file);
    assert.equal(grid.length, 9 * 141 * 141 * 6);
    for (let i = 0; i < grid.length; i += 6) {
      assert.ok(
        grid[i] <= 1000 &&
          grid[i + 1] <= 1650 &&
          grid[i + 2] <= 1000 &&
          grid[i + 3] <= 20000 &&
          grid[i + 4] <= 30000 &&
          grid[i + 5] <= 1000,
      );
    }
    for (let h = 0; h < 9; h++)
      for (const [, lat, lon] of homes) {
        const astro = ephemeris(timeUTC(n.day, h));
        const f = assess(
          21,
          weatherAt(grid, lat, lon, h),
          geometry(lat, lon, astro),
          astro.lunarFlux,
        );
        assert.ok(f.score >= 0 && f.score <= 100);
      }
  }
});
test("Native sky tile layout, local brightness and India coverage", () => {
  assert.equal(read("sky/overview.bin").length, 1050 ** 2);
  for (let x = 50; x <= 56; x++)
    for (let y = 15; y <= 21; y++)
      assert.equal(read("sky/" + x + "-" + y + ".bin").length, 600 ** 2);
  function sky(lat: number, lon: number) {
    const [x, y] = cell(lat, lon);
    return (
      10 +
      read("sky/" + x + "-" + y + ".bin")[
        (Math.floor((lat - 5) * 120) % 600) * 600 +
          (Math.floor((lon - 65) * 120) % 600)
      ] /
        20
    );
  }
  assert.ok(sky(28.614, 77.209) < 18);
  assert.ok(sky(27.812, 76.759) > 20);
  assert.ok(sky(32.78, 78.96) > 21);
  for (const [, lat, lon, id] of homes)
    assert.ok(inside(lat, lon) && /^\d+$/.test(id));
});
