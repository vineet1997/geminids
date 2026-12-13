import test from "node:test";
import assert from "node:assert/strict";
import { timeUTC } from "../src/model.ts";
import {
  pinX,
  inviteTime,
  localHourFor,
  outlook,
  planHash,
  readPlan,
  settle,
} from "../src/observing.mjs";
test("offsetting a second map pin never pushes it back onto the town label", () => {
  const marks = [{ x: 215, y: 107, half: 36, origin: true }];
  for (const [anchor, y] of [
    [204, 95],
    [192, 95],
    [199, 112],
  ]) {
    const x = pinX(anchor, y, 344, 22, marks, true);
    assert.ok(x >= 25 && x <= 319);
    assert.ok(marks.every((p) => Math.abs(x - p.x) >= 22 + p.half + 4));
    marks.push({ x, y, half: 22 });
  }
});

const check = (h) => ({ h, at: +timeUTC(14, h) });
const before = +timeUTC(14, 0) - 3600000;
test("an explicit comparison time wins, even at the first hour", () => {
  const trip = { homeHour: 6 };
  assert.equal(localHourFor(trip, 0), 0);
  assert.equal(localHourFor(trip, 1), 1);
  assert.equal(localHourFor(trip, null), 6);
  assert.match(inviteTime(14, check(1), before), /8:30 pm.*9–10 pm/);
});
test("invitations handle the midnight boundary and a missed settling time", () => {
  assert.match(
    inviteTime(14, check(6), before),
    /Mon 14 Dec night.*Tue 15 Dec, 1:30 am.*Tue 15 Dec · 2–3 am/,
  );
  assert.match(
    inviteTime(14, check(4), before),
    /Mon 14 Dec, 11:30 pm.*Tue 15 Dec · 12–1 am/,
  );
  assert.equal(settle(14, check(6), check(6).at - 1800000).when, null);
  assert.doesNotMatch(inviteTime(14, check(6), check(6).at - 1000), /Be at/);
});
test("overcast requires agreement throughout all remaining checks", () => {
  const c = (gfs, ifs, high = 0) => ({ f: { gfs, ifs }, high });
  const trip = {
    first: 1,
    home: { checks: [c(0, 0, 68), c(100, 95), c(99, 100)] },
  };
  assert.deepEqual(outlook(trip), { weak: true, covered: true });
  trip.home.checks.push(c(94.9, 100));
  assert.deepEqual(outlook(trip), { weak: true, covered: false });
  trip.home.checks.push(c(90, 0, 30));
  assert.equal(outlook(trip).weak, false);
});
test("a public proposal only contains a known format, never an origin or extra fields", () => {
  const n = { file: "wx-14-1312-1312-1306.bin", lat: 22.0009 };
  const hash = planHash("1263865", n, 6, true);
  assert.doesNotMatch(hash, /\.bin|22\.0009/);
  assert.deepEqual(readPlan(hash), {
    away: true,
    id: "1263865",
    day: 14,
    hour: 6,
    file: n.file,
  });
  assert.equal(planHash(null, n, 6, false), "");
  for (const bad of [
    hash + "&lat=1",
    hash.replace("1312", "1313"),
    hash.replace("1312", "1512"),
    hash.replace("/6/", "/9/"),
    hash.replace("area", "gps"),
    hash.replace("1263865", "12.33"),
  ])
    assert.equal(readPlan(bad), null);
});
