import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  areaHash,
  readAreaPlan,
  geography,
  packsAround,
  plausible,
  opportunity,
  areaSite,
  discover,
} from "../src/world-travel.mjs";
import { internationalLinks } from "../src/travel-links.mjs";
import { comparison, destinationTools } from "../src/world-options.js";
const now = Date.UTC(2026, 11, 14, 9),
  hour = 3600000;
const c = (i, low, high = 15) => ({ at: now + i * hour, low, home: { high } });
test("no gain from a single clear gap, split forecasts, waiting at home or nonadjacent hours", () => {
  for (const rows of [
    [c(0, 90)],
    [c(1, 60), c(3, 70)],
    [c(1, 75), c(2, 73, 74)],
    [c(1, 50), c(2, 51, 47)],
    [c(1, 29), c(2, 85)],
  ]) {
    assert.equal(opportunity(rows, 10), null);
  }
  assert.equal(opportunity([c(1, 48), c(2, 48)], 35), null);
  assert.equal(opportunity([c(1, 55), c(2, 55)], 60), null);
  const best = opportunity([c(1, 60), c(2, 50), c(3, 82), c(4, 75)], 30);
  assert.equal(best.floor, 75);
  assert.equal(best.first, now + 3 * hour);
});
test("actual geographic packs match their digests and have unique, usable, non-India destinations", () => {
  const read = (k) => readFileSync("public/data/areas/" + k + ".json");
  const index = JSON.parse(read("index"));
  const ids = new Set(),
    codes = new Set(),
    zones = new Set();
  for (const [k, hash] of Object.entries(index)) {
    const bytes = read(k);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), hash);
    for (const [id, name, lat, lon, code, , zone] of JSON.parse(bytes).sites) {
      assert.ok(
        !ids.has(id) &&
          name &&
          lat >= -65 &&
          lat < 75 &&
          lon >= -180 &&
          lon < 180 &&
          code !== "IN",
      );
      assert.equal(
        k,
        Math.floor((lon + 180) / 10) + "-" + Math.floor((lat + 70) / 10),
      );
      ids.add(id);
      codes.add(code);
      zones.add(zone);
    }
  }
  for (const timeZone of zones)
    assert.doesNotThrow(() => new Intl.DateTimeFormat("en", { timeZone }));
  assert.ok(ids.size > 100000 && codes.size > 175);
});
test("screen lake crossings, country changes, offshore pins and wrapped longitudes", () => {
  const start = { lat: 0, lon: 0 },
    end = { lat: 0, lon: 1, km: 111, code: "US" };
  assert.ok(plausible(start, end, () => "US"));
  assert.ok(
    !plausible(start, end, (_, x) => (x > 0.4 && x < 0.5 ? null : "US")),
  );
  assert.ok(
    !plausible(start, end, (_, x) => (x > 0.4 && x < 0.5 ? "CA" : "US")),
  );
  assert.ok(!plausible(start, end, (_, x) => (x === 1 ? null : "US")));
  const seam = packsAround({ lat: 0, lon: 179.8 });
  assert.ok(seam.includes("0-7") && seam.includes("35-7"));
  const lookup = geography(
    new Map(
      ["17-12", "18-12", "10-11"].map((key) => [
        key,
        JSON.parse(readFileSync("public/data/areas/" + key + ".json")),
      ]),
    ),
  );
  assert.equal(lookup(51.51, -0.1), "GB");
  assert.equal(lookup(49.4, 0.5), null);
  assert.equal(lookup(50.8, 1.8), "FR");
  assert.equal(lookup(51, 1.6), null);
  assert.equal(lookup(40.73, -73.99), "US");
});
test("public area plans use validated IDs, do not encode origins, and use the local observing night for stays", () => {
  const site = areaSite("6-10", [
    123,
    "Sample",
    34,
    -118,
    "US",
    "California",
    "America/Los_Angeles",
  ]);
  const hash = areaHash(site, now);
  assert.deepEqual(readAreaPlan(hash), { id: 123, key: "6-10", at: now });
  assert.equal(readAreaPlan(hash + "00"), null);
  assert.equal(readAreaPlan(hash.replace("6-10", "36-10")), null);
  assert.equal(readAreaPlan(areaHash(site, now + 1)), null);
  assert.throws(() => areaHash({ ...site, private: true }, now));
  assert.throws(() => internationalLinks({ ...site, private: true }, now));
  const links = internationalLinks(
    site,
    Date.UTC(2026, 11, 13),
    Date.UTC(2026, 11, 14, 7),
  );
  const late = internationalLinks(
    site,
    Date.UTC(2026, 11, 13),
    Date.UTC(2026, 11, 14, 8),
  );
  assert.ok(late.late);
  assert.equal(new URL(late.airbnb).searchParams.get("checkin"), null);
  assert.doesNotMatch(late.hotels, /2026-12-13/);
  const drive = new URL(links.maps).searchParams;
  assert.equal(drive.get("destination"), "34,-118");
  assert.equal(drive.get("origin"), null);
  assert.equal(new URL(links.airbnb).searchParams.get("checkin"), "2026-12-13");
  assert.equal(
    new URL(links.airbnb).searchParams.get("checkout"),
    "2026-12-14",
  );
  assert.match(
    new URL(links.hotels).searchParams.get("q"),
    /California, United States/,
  );
  assert.match(
    destinationTools(site, now, () => ""),
    /Google Maps/,
  );
});
test("short night, excellent home and stale forecasts never trigger a tile search", async () => {
  const signal = new AbortController().signal;
  const forecast = {
    site: { name: "Origin", zone: "UTC" },
    at: now + hour,
    world: {
      oldest: now - hour,
      meta: { start: new Date(now).toISOString() },
      checks: [{ at: now + hour, night: now, low: 25, ceiling: 80 }],
    },
  };
  const result = await discover(forecast, signal, now);
  assert.equal(result.reason, "short");
  assert.match(
    comparison({ ...forecast, result }, (a) => a),
    /Too little night/,
  );
  forecast.world.checks[0].low = 74;
  assert.equal((await discover(forecast, signal, now)).reason, "excellent");
  forecast.world.oldest = now - 19 * hour;
  await assert.rejects(discover(forecast, signal, now), /Expired/);
});
