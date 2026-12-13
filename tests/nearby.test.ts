import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readGrid } from "./grid";
import { searchAreas, type Row } from "../src/nearby";
import { classify, region, evaluate, unpack, type Check } from "../src/point";
import type { Forecast } from "../src/data";
const p = { name: "Home", lat: 27, lon: 77, private: true };
const now = Date.parse("2026-12-12T12:00Z");
const run = new Date(now).toISOString();
const n = { day: 12, gfs: run, aod: run, ifs: run, file: "fixture" };
const checks = Array.from(
  { length: 9 },
  (_, h) => ({ h, at: now + (h + 3) * 3600000, ...classify(10, 25) }) as Check,
);
const s = { p, end: 8, data: { n, checks } };
function row(id: string, lat: number, hours: number[], score = 30): Row {
  return [
    id,
    "Town " + id,
    lat,
    77,
    checks.flatMap((c) => (hours.includes(c.h) ? [score, 40] : [0, 0])),
  ];
}
test("Only two adjacent, meaningful same-hour gains can qualify", () => {
  const hit = row("hit", 27.3, [2, 3]);
  assert.equal(searchAreas(s, [hit], 50, now).best?.h, 2);
  assert.equal(
    searchAreas(s, [row("isolated", 27.3, [1, 3])], 50, now).best,
    undefined,
  );
  assert.equal(
    searchAreas(s, [row("split", 27.3, [2, 3], 29)], 50, now).best,
    undefined,
  );
  const small = {
    ...s,
    data: { n, checks: checks.map((c) => ({ ...c, high: 26 })) },
  };
  assert.equal(searchAreas(small, [hit], 50, now).best, undefined);
  const same = {
    ...s,
    data: { n, checks: checks.map((c) => ({ ...c, high: 31 })) },
  };
  assert.equal(
    searchAreas(same, [row("same", 27.2, [2, 3], 39)], 50, now).best,
    undefined,
  );
});
test("Radius, duplicate IDs, manual time and cutoff restrict the search", () => {
  const far = row("far", 27.6, [3, 4]),
    near = row("near", 27.1, [2, 3]);
  const a = searchAreas(s, [far, near, near], 50, now);
  assert.equal(a.count, 1);
  assert.equal(searchAreas(s, [far, near], 100, now).best?.id, "near");
  assert.equal(
    searchAreas({ ...s, manual: 4 }, [far, near], 100, now).best?.id,
    "far",
  );
  assert.equal(
    searchAreas({ ...s, manual: 5 }, [far, near], 100, now).best,
    undefined,
  );
  assert.equal(searchAreas({ ...s, end: 3 }, [far], 100, now).best, undefined);
  assert.equal(searchAreas(s, [], 50, now).count, 0);
});
test("Elapsed hours, stale runs and corrupted data cannot recommend a trip", () => {
  const pair = row("near", 27.1, [2, 3]);
  assert.equal(searchAreas(s, [pair], 50, checks[2].at + 1).best, undefined);
  assert.throws(() => searchAreas(s, [pair], 50, now + 19 * 3600000));
  pair[4][3] = 105;
  assert.throws(() => searchAreas(s, [pair], 50, now));
});
const read = (name: string) => readFileSync("public/data/" + name);
test("Area scores for India anchors reproduce phone scores across all four nights", () => {
  const meta: Forecast = JSON.parse(read("forecast.json").toString());
  const sites: [string, string, number, number][] = JSON.parse(
    read("india.json").toString(),
  );
  const names = [
    "Gurugram",
    "Faridabad",
    "Deota",
    "Mumbai",
    "Bengaluru",
    "Chennai",
    "Kolkata",
    "Guwahati",
    "Jaipur",
  ];
  for (const name of names) {
    const [id, , lat, lon] = sites.find((c) => c[1] === name)!;
    const p = { name, lat, lon },
      r = region(p);
    for (const n of meta.nights) {
      const a = JSON.parse(
        read("local/areas-" + r.weather + n.file + ".json").toString(),
      );
      assert.equal(a.file, n.file);
      const found = a.rows.find((c: Row) => c[0] === id);
      const data = unpack(
        r,
        read("local/" + r.sky),
        readGrid("local/" + r.weather + n.file),
      );
      assert.deepEqual(
        found[4],
        evaluate(p, n, data.sky, data.wx).flatMap((c) => [c.g, c.i]),
      );
    }
  }
});
