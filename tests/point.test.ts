import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  choose,
  classify,
  coordinates,
  evaluate,
  locate,
  oldest,
  region,
  search,
  stale,
  startDay,
  sessionLabel,
  time,
  unpack,
  validate,
  when,
  type Check,
} from "../src/point";
import { extra, type Forecast, type Place } from "../src/data";
import { timeUTC, weatherAt } from "../src/model";
const read = (f: string) => readFileSync("public/data/" + f);
const meta: Forecast = JSON.parse(read("forecast.json").toString());
const cities: Place[] = JSON.parse(read("cities.json").toString());

test("IST after midnight belongs to the evening before, up to and including its last sample", () => {
  assert.equal(startDay(Date.parse("2026-12-15T00:15+05:30")), 14);
  assert.equal(startDay(+timeUTC(12, 8)), 12);
  assert.equal(startDay(+timeUTC(12, 8) + 1), 13);
  assert.equal(startDay(+timeUTC(15, 8) + 1), 15);
  assert.equal(when(14, 4), "Tue 15 Dec, 12:30 am IST");
  assert.equal(when(14, 3), "Mon 14 Dec, 11:30 pm IST");
  assert.equal(time(8), "4:30 am");
  const now = Date.parse("2026-12-13T01:15+05:30");
  assert.equal(sessionLabel(12, now), "Sun 13 Dec morning");
  assert.equal(sessionLabel(13, now), "Sun 13 Dec evening");
});
test("Cloud outcomes use rounded scores and conservative bands", () => {
  assert.equal(classify(29.49, 30).split, true);
  assert.equal(classify(29.5, 49.5).label, "Fair to good");
  assert.equal(classify(11.5, 29).label, "Limited");
  assert.equal(classify(69.6, 100).label, "Excellent");
  assert.equal(classify(6, 25).split, false);
});
test("Automatic selection uses both forecasts, handles disagreement, elapsed checks and cutoffs", () => {
  const a = [
    [75, 76],
    [4, 8],
    [29, 50],
    [12, 20],
    [31, 38],
    [42, 55],
    [54, 55],
    [50, 22],
    [44, 42],
  ].map(([g, i], h) => ({ h, at: h, ...classify(g, i) }) as Check);
  assert.equal(choose(a, 1, 8).c.h, 4);
  assert.equal(choose(a, 1, 8).better?.h, 6);
  assert.equal(choose(a, 1, 3).c.h, 2);
  assert.equal(choose(a, 1, 5).better, undefined);
  assert.equal(choose(a, 3, 3).c.h, 3);
  assert.equal(choose(a, 4, 3).eligible.length, 0);
  assert.equal(choose(a, 4, 8, 0).c.h, 0);
  assert.equal(choose(a, 9, 8).fair.length, 0);
});
test("Freshness uses the oldest input. Malformed run identifiers are rejected", () => {
  const n = validate(meta, 14, Date.parse(meta.generated));
  assert.equal(stale(n, oldest(n) + 18 * 3600000), false);
  assert.equal(stale(n, oldest(n) + 18 * 3600000 + 1), true);
  const bad = structuredClone(meta);
  bad.nights[2].file = meta.nights[0].file;
  assert.throws(() => validate(bad, 14, Date.parse(meta.generated)));
  assert.throws(() => validate(meta, 14, oldest(n) - 1));
});
test("Search resolves aliases and coordinates without silently substituting a town", () => {
  for (const [q, name] of [
    ["Gurgaon", "Gurugram"],
    ["faridabad", "Faridabad"],
    ["bombay", "Mumbai"],
    ["Havelock", "Swaraj Dweep"],
    ["Bangalore", "Bengaluru"],
  ]) {
    assert.equal(search([...extra, ...cities], q)[0]?.name, name);
  }
  assert.deepEqual(search(cities, "zzxyxy"), []);
  assert.equal(coordinates("28.12, 77.3")?.lon, 77.3);
  assert.equal(coordinates("28.12 77.3")?.private, true);
  assert.throws(() => region(coordinates("42, 120")!));
});
test("Location permission failure, timeout and unsupported browser preserve a manual route", async () => {
  await assert.rejects(locate(), /Search by town/);
  for (const code of [1, 2, 3]) {
    await assert.rejects(
      locate({
        getCurrentPosition(_, reject) {
          reject!({ code } as GeolocationPositionError);
        },
      }),
      /Search by town/,
    );
  }
  const p = await locate({
    getCurrentPosition(success) {
      success({
        coords: { latitude: 28, longitude: 76 },
      } as GeolocationPosition);
    },
  });
  assert.equal(p.private, true);
  assert.equal(p.lat, 28);
});
test("Phone packets equal native atlas and full 0.25° interpolation for all hours, borders and tile seams", () => {
  const points = [
    [5, 65],
    [40, 100],
    [40, 65],
    [5, 100],
    [28.4601, 77.0263],
    [28.4112, 77.3132],
    [27.812, 76.759],
    [28.74999, 77.49999],
    [28.75, 77.5],
    [27.5, 75],
    [11.98, 93],
    [9.99, 85.001],
  ];
  for (const n of meta.nights) {
    const full = new Uint16Array(read(n.file).buffer);
    for (const [lat, lon] of points) {
      const p = { name: "test", lat, lon },
        r = region(p);
      const x = Math.min(4199, Math.floor((lon - 65) * 120)),
        y = Math.min(4199, Math.floor((lat - 5) * 120));
      const source = read(
        "sky/" +
          (50 + Math.floor(x / 600)) +
          "-" +
          (15 + Math.floor(y / 600)) +
          ".bin",
      );
      const raw = source[(y % 600) * 600 + (x % 600)];
      const tile = read("local/" + r.sky);
      const wx = new Uint16Array(read("local/" + r.weather + n.file).buffer);
      const data = unpack(r, tile, wx);
      assert.equal(data.sky, 10 + raw / 20);
      assert.equal(data.grid[49 * 99 + 49], raw);
      for (let h = 0; h <= 8; h++)
        assert.deepEqual(
          weatherAt(data.wx, lat, lon, h),
          weatherAt(full, lat, lon, h),
        );
      for (const c of evaluate(p, n, data.sky, data.wx))
        assert.ok(
          Number.isFinite(c.low) &&
            c.high <= 100 &&
            c.low >= 0 &&
            c.reasons.length > 0,
        );
      assert.throws(() => unpack(r, tile.subarray(0, 100), wx));
      assert.throws(() => unpack(r, tile, wx.subarray(6)));
    }
  }
});
