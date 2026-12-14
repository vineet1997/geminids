import test from "node:test";
import { worldView } from "../src/world-view.js";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  cityIndex,
  matchCities,
  validateWorld,
  cityHours,
  nightOptions,
  windowText,
  readWorldPlan,
} from "../src/world.mjs";
import { weatherAt } from "../src/model.ts";
const read = (name) => readFileSync("public/data/world/" + name);
const sha = (b) => createHash("sha256").update(b).digest("hex");
const catalog = read("cities.json");
const cities = cityIndex(JSON.parse(catalog));
const directory = { cities, digest: sha(catalog) };
const meta = JSON.parse(read("forecast.json"));
const start = Date.parse(meta.start);
const city = (name) => cities.find((c) => c.name === name);
const bytes = (site) =>
  read(meta.chunks[Math.floor(site.index / meta.size)] + ".bin");
const array = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);

test("a real city packet renders local source stamps, a shared hour and expiry states", () => {
  const site = city("Sydney");
  const oldest = validateWorld(meta, directory, start);
  const checks = cityHours(site, meta, array(bytes(site)));
  const world = { oldest, meta, checks };
  const ui = {
    btn: (_, label) => label,
    metrics: () => "",
    note: (s) => s,
    puzzle: () => "puzzle",
  };
  const at = nightOptions(checks, start)[0]?.winner.at;
  const render = (now, t = at) =>
    worldView({ site, world, at: t, sharedAt: t }, ui, now);
  const html = render(start);
  assert.match(html, /Sydney/);
  if (at) {
    assert.match(html, /Shared hour/);
    assert.match(html, /GMT\+11/);
    assert.match(html, /ECMWF IFS/);
    assert.match(render(start, start - 3600000), /Check remaining hours/);
  }
  assert.match(render(oldest + 18 * 3600000 + 1), /paused suggestions/);
});

test("global index covers distinct cities, all named time zones, native and ASCII names", () => {
  assert.ok(cities.length > 30000);
  assert.equal(new Set(cities.map((c) => c.id)).size, cities.length);
  assert.ok(
    cities.every(
      (c) =>
        c.code !== "IN" &&
        c.mag > 10 &&
        c.mag <= 22 &&
        c.lat >= -65 &&
        c.lat < 75 &&
        c.lon >= -180 &&
        c.lon < 180,
    ),
  );
  for (const timeZone of new Set(cities.map((c) => c.zone)))
    new Intl.DateTimeFormat("en", { timeZone });
  assert.equal(matchCities(cities, "sao paulo")[0].code, "BR");
  assert.equal(matchCities(cities, "London, canada")[0].code, "CA");
  assert.equal(matchCities(cities, "Kathmandu")[0].zone, "Asia/Kathmandu");
  const local = JSON.parse(read("india.json"));
  assert.ok(local.some((c) => c[0] === "Gurugram"));
  assert.ok(!local.some((c) => c[0] === "Kathmandu"));
});
test("all world packets have data in bounds, exact dimensions and matching hashes", () => {
  const issued = validateWorld(meta, directory, start + 1000);
  assert.ok(issued < start);
  assert.throws(() =>
    validateWorld({ ...meta, catalog: "changed" }, directory, start),
  );
  assert.throws(() => validateWorld(meta, directory, start - 100));
  assert.throws(() =>
    validateWorld(
      { ...meta, runs: { ...meta.runs, gfs: meta.start } },
      directory,
      start,
    ),
  );
  for (const [i, key] of meta.chunks.entries()) {
    const b = read(key + ".bin");
    assert.equal(sha(b), key);
    assert.equal(
      b.length,
      Math.min(meta.size, cities.length - meta.size * i) * 12 * meta.hours,
    );
    const a = new Uint16Array(array(b));
    for (let j = 0; j < a.length; j += 6)
      if (
        a[j] > 1000 ||
        a[j + 1] > 1650 ||
        a[j + 2] > 1000 ||
        a[j + 3] > 20000 ||
        a[j + 4] > 30000 ||
        a[j + 5] > 1000
      )
        assert.fail("invalid weather in " + key);
  }
});
test("Indian and global interpolations agree within one quantisation unit for matching runs", () => {
  const local = JSON.parse(readFileSync("public/data/forecast.json"));
  for (const n of local.nights) {
    if (!Object.keys(meta.runs).every((k) => meta.runs[k] === n[k])) continue;
    const wx = new Uint16Array(array(readFileSync("public/data/" + n.file)));
    for (const name of ["Dhaka", "Kathmandu", "Colombo", "Karachi"]) {
      const site = city(name);
      const rows = cityHours(site, meta, array(bytes(site)));
      for (let h = 0; h < 9; h++) {
        const c = rows.find((c) => c.at === Date.UTC(2026, 11, n.day, 15 + h));
        if (!c) continue;
        const w = weatherAt(wx, site.lat, site.lon, h);
        for (const [k, unit] of Object.entries({
          gfs: 0.1,
          ifs: 0.1,
          temp: 0.1,
          rh: 0.1,
          aod: 0.001,
          vis: 0.01,
        }))
          assert.ok(Math.abs(w[k] - c[k]) <= unit + 0.00001, name + " " + k);
      }
    }
  }
});
test("local nights follow the destination across midnight, summer time and the date line", () => {
  const at = Date.UTC(2026, 11, 14, 18);
  assert.match(
    windowText("Asia/Kathmandu", at),
    /14 Dec.*11:15 pm.*15 Dec.*12:15 am/,
  );
  assert.match(windowText("Australia/Sydney", at), /15 Dec.*4:30 am/);
  assert.match(windowText("Pacific/Apia", at), /15 Dec.*6:30 am/);
  assert.match(windowText("Pacific/Honolulu", at), /14 Dec.*7:30 am/);
  assert.deepEqual(readWorldPlan("#world-123-" + at), { id: 123, at });
  assert.equal(readWorldPlan("#world-123-" + (at + 1)), null);
  assert.equal(readWorldPlan("#world-<img>-" + at), null);
});
test("no daylight, expired or below-horizon winners and no inflated Southern Hemisphere rating", () => {
  const now = Date.UTC(2026, 11, 14, 6);
  for (const name of [
    "Sydney",
    "London",
    "Auckland",
    "Ushuaia",
    "Tokyo",
    "Apia",
    "Los Angeles",
  ]) {
    const site = { ...city(name), index: 0, mag: 22 };
    const raw = new ArrayBuffer(60 * 12),
      v = new DataView(raw);
    for (let t = 0; t < 60; t++) v.setUint16(t * 12 + 6, 5000, true);
    const rows = cityHours(
      site,
      { ...meta, start: new Date(now).toISOString() },
      raw,
    );
    const nights = nightOptions(rows, now);
    if (name === "Ushuaia") assert.equal(nights.length, 0);
    else assert.ok(nights.length);
    for (const n of nights) {
      assert.ok(
        n.rows.every(
          (c) =>
            c.at >= now &&
            c.sun < -12 &&
            c.radiant > 0 &&
            c.low === Math.min(c.g, c.i),
        ),
      );
      assert.equal(n.winner.low, Math.max(...n.rows.map((c) => c.low)));
      if (name === "Sydney") assert.ok(n.ceiling < 40);
    }
    assert.deepEqual(nightOptions(rows, Date.UTC(2026, 11, 18)), []);
  }
});
