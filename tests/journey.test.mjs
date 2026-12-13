import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  candidates,
  homePlan,
  status,
  travel,
  viewingGrid,
} from "../src/journey.js";
import { loadPoint, oldest } from "../src/point.ts";
import { forecast } from "../src/data.ts";
import { travelLinks } from "../src/travel-links.mjs";
import { scan, windows } from "../src/travel-scan.mjs";

const read = (path) => readFileSync("public/data/" + path);
const towns = JSON.parse(read("india.json"));
const original = globalThis.fetch;
test.after(() => {
  globalThis.fetch = original;
});
globalThis.fetch = async (path) => {
  assert.match(path, /^\/data\/[a-z0-9.\/-]+$/);
  return new Response(readFileSync("public" + path));
};
test("India journeys match point data, pin scores and map cells", async () => {
  const now = Date.parse("2026-12-13T12:20Z");
  const frame = await forecast(JSON.parse(read("forecast.json")).nights[1]);
  for (const name of [
    "Gurugram",
    "Faridabad",
    "Mumbai",
    "Kolkata",
    "Bengaluru",
    "Chennai",
  ]) {
    const [, , lat, lon] = towns.find((t) => t[1] === name);
    const p = { name, lat, lon };
    const point = await loadPoint(p, 13);
    const trip = homePlan(p, point, now);
    const { areas, count } = await travel(trip);
    assert.ok(count > 0 && areas.length <= 3);
    assert.ok(trip.homeHour >= 0 && trip.homeHour < 9);
    for (const area of areas) {
      for (const h of [area.pair, area.pair + 1])
        assert.ok(area.checks[h].low >= trip.home.checks[h].high + 5);
      assert.ok(area.km <= 350);
    }
    const bytes = viewingGrid(
      { n: 1, west: lon, north: lat, step: 1 / 20 },
      frame,
      2,
      () => trip.home.mag,
    );
    assert.deepEqual(
      [...bytes],
      point.checks.map((c) => (c.h < 2 ? 0 : c.low)),
    );
    assert.equal(
      status(point.n, point.checks, point.checks.at(-1).at + 1),
      "ended",
    );
    const late = homePlan(p, point, point.checks[5].at + 1);
    assert.equal(late.home.windows[0], null);
    assert.ok(late.homeHour >= 6);
  }
});
test("expiry applies only while there are checks left in the night", () => {
  const issue = "2026-12-13T00:00:00Z";
  const night = { gfs: issue, aod: issue, ifs: issue };
  const expiry = oldest(night) + 18 * 3600000;
  const checks = [{ at: Date.parse("2026-12-13T23:00:00Z") }];
  assert.equal(status(night, checks, expiry), "current");
  assert.equal(status(night, checks, expiry + 1), "dated");
  assert.equal(status(night, checks, checks[0].at + 1), "ended");
});
test("skip isolated improvements, elapsed checks and split forecasts", () => {
  const p = { lat: 27, lon: 78, checks: [null, { high: 10 }, { high: 10 }] };
  const site = {
    id: "1",
    lat: 27.1,
    lon: 78,
    checks: [{ low: 60 }, { low: 62 }, { low: 5 }],
  };
  assert.equal(scan(p, [site]).results.length, 0);
  assert.deepEqual(
    windows([
      null,
      { low: 65, split: true },
      { low: 60 },
      null,
      null,
      null,
      { low: 72 },
    ]),
    [2, 6],
  );
  assert.throws(() => candidates({ file: "old", rows: [] }, "new"));
});
test("private origins stay out of external links, dates follow the selected night", () => {
  const links = travelLinks(
    { lat: 27.12345, lon: 77.12345, private: true },
    { name: "Deota", lat: 27.812, lon: 76.759 },
    14,
  );
  assert.equal(new URL(links.maps).searchParams.has("origin"), false);
  assert.equal(
    new URL(links.airbnb).searchParams.get("checkout"),
    "2026-12-15",
  );
  assert.match(new URL(links.hotels).searchParams.get("q"), /15 December/);
  assert.doesNotMatch(JSON.stringify(links), /27.12345|77.12345/);
});
