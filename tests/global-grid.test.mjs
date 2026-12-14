import test from "node:test";
import assert from "node:assert/strict";
import {
  cellKey,
  sample,
  cycle,
  pinHours,
  mapScore,
  loadGrid,
} from "../src/global-grid.mjs";
import { ephemeris } from "../src/model.ts";
import { mapsUrl } from "../src/world.mjs";
import { worldView } from "../src/world-view.js";

const meta = {
  start: "2026-12-14T03:00:00Z",
  hours: 60,
  size: 256,
  runs: {
    gfs: "2026-12-14T00:00:00Z",
    aod: "2026-12-14T00:00:00Z",
    ifs: "2026-12-13T18:00:00Z",
  },
};
const tile = {
  sky: new Uint8Array(360000).fill(235),
  weather: new DataView(new ArrayBuffer(441 * 60 * 12)),
  west: -5,
  south: 50,
};
for (let h = 0; h < 60; h++)
  for (let i = 0; i < 441; i++)
    [
      100 + (i % 21) * 10,
      1000,
      600,
      3500,
      50,
      300 + Math.floor(i / 21) * 10,
    ].forEach((v, k) =>
      tile.weather.setUint16((441 * h + i) * 12 + k * 2, v, true),
    );

test("5 degree boundaries, atlas limits and antimeridian", () => {
  assert.equal(cellKey(-65, -180), "1-1");
  assert.equal(cellKey(-65, 180), "1-1");
  assert.equal(cellKey(74.999, 179.999), "72-28");
  assert.equal(cellKey(-60, -175), "2-2");
  for (const [lat, lon] of [
    [75, 0],
    [-65.1, 0],
    [0, -181],
    [NaN, 22],
  ])
    assert.equal(cellKey(lat, lon), null);
  assert.equal(cycle(meta), "2026121403-2026121400-2026121400-2026121318");
});
test("quarter-degree interpolation uses east and north overlap and south-up atlas indexing", () => {
  const { field } = sample(tile, 50.375, -4.875);
  assert.equal(field(0, 0), 105);
  assert.equal(field(0, 5), 315);
  assert.equal(sample(tile, 54.99999, -0.00001).field(59, 5), 500);
  assert.equal(sample(tile, 54.99999, -0.00001).field(59, 0), 300);
  const sky = tile.sky.slice();
  sky[600] = 200;
  assert.equal(sample({ ...tile, sky }, 50.01, -5).mag, 20);
});
test("a private pin uses local dates, the same conservative map score and no shared link", () => {
  const { site, checks } = pinHours(
    { lat: 51.51, lon: -0.11, name: "Map pin" },
    meta,
    tile,
  );
  assert.equal(site.zone, "Europe/London");
  assert.ok(site.private);
  assert.equal(
    mapsUrl(site),
    "https://www.google.com/maps/search/?api=1&query=51.510000%2C-0.110000",
  );
  for (const c of checks)
    assert.equal(
      mapScore(
        tile,
        site.lat,
        site.lon,
        (c.at - Date.parse(meta.start)) / 3600000,
        ephemeris(new Date(c.at)),
      ),
      c.low,
    );
  const now = Date.parse(meta.start);
  const view = worldView(
    { site, world: { checks, meta, oldest: now } },
    { btn: (a) => a, metrics: () => "", note: () => "", puzzle: () => "" },
    now,
  );
  assert.match(view, /world-map/);
  assert.match(view, /pin-maps/);
  assert.doesNotMatch(view, /world-share|City centre|51\.51/);
});
test("reject packets that have the right length but wrong hash", async (t) => {
  t.mock.method(globalThis, "fetch", async (url) =>
    url.endsWith("json")
      ? Response.json({ "1-1": "f".repeat(64) })
      : new Response(
          new Uint8Array(url.includes("sky-2025") ? 360000 : 441 * 60 * 12),
        ),
  );
  await assert.rejects(loadGrid(meta, "1-1"), /Unverified/);
});
