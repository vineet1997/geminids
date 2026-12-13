import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { projection, nearbyName, type ContextMap } from "../src/sky-map";
import {
  classify,
  region,
  localNights,
  type Check,
  type loadPoint,
} from "../src/point";
import { timeUTC } from "../src/model";
import type { Forecast } from "../src/data";
const p = { lat: 28.4601, lon: 77.0263, name: "Selected point", private: true };
test("Projection keeps the selected point in its atlas cell, with north up and a local km scale", () => {
  for (const site of [
    p,
    { ...p, lat: 5, lon: 65 },
    { ...p, lat: 40, lon: 100 },
    { ...p, lat: 27.5, lon: 77.5 },
  ]) {
    for (const [w, h] of [
      [320, 152],
      [600, 800],
      [844, 390],
    ]) {
      const { x, y, cx, cy, left, top, cellWidth, cellHeight, perKm } =
        projection(site, w, h);
      assert.equal(x(site.lon), w / 2);
      assert.equal(y(site.lat), h / 2);
      assert.ok(y(site.lat + 0.1) < cy && x(site.lon + 0.1) > cx);
      assert.ok(
        left < 0 &&
          top < 0 &&
          left + 99 * cellWidth >= w &&
          top + 99 * cellHeight >= h,
      );
      assert.ok(Math.abs((cx - left) / cellWidth - 49.5) <= 0.500001);
      assert.ok(Math.abs((cy - top) / cellHeight - 49.5) <= 0.500001);
      assert.ok(Math.abs(cy - y(site.lat + 10 / 111.195) - 10 * perKm) < 1e-6);
    }
  }
});
test("All forecast regions have context and a private point stays distinct from its nearest city", () => {
  for (let i = 0; i < 14; i++)
    for (let j = 0; j < 14; j++) {
      const ctx: ContextMap = JSON.parse(
        readFileSync("public/data/context/" + i + "-" + j + ".json", "utf8"),
      );
      assert.ok(
        [ctx.roads, ctx.rivers, ctx.coast, ctx.places].every(Array.isArray),
      );
      if (i === region(p).i && j === region(p).j) {
        assert.match(nearbyName(p, ctx), /Gurugram/);
        assert.ok(ctx.places.some(([name]) => name === "Faridabad"));
        assert.ok(ctx.roads.length > 0);
        assert.equal(nearbyName({ ...p, private: false }, ctx), "");
      }
    }
  assert.equal(nearbyName(p), "");
});
test("Local comparison distinguishes one fair hour, cutoff, disagreement, weak hours and missing data", async () => {
  const meta: Forecast = JSON.parse(
    readFileSync("public/data/forecast.json", "utf8"),
  );
  const n = meta.nights[3];
  const now = +timeUTC(15, 0);
  const run = "2026-12-15T12:00:00Z";
  Object.assign(n, {
    ifs: run,
    aod: run,
    gfs: run,
    file: "wx-15-1512-1512-1512.bin",
  });
  meta.generated = run;
  const checks = Array.from(
    { length: 9 },
    (_, h) => ({ h, at: +timeUTC(15, h), ...classify(5, 7) }) as Check,
  );
  const list = (end: number) =>
    localNights(
      p,
      { meta, n, checks, grid: new Uint8Array() } as Awaited<
        ReturnType<typeof loadPoint>
      >,
      end,
      now,
      new AbortController().signal,
    );
  Object.assign(checks[5], classify(35, 45));
  assert.equal((await list(8))[0].status, "fair");
  assert.equal((await list(8))[0].check?.h, 5);
  assert.equal((await list(3))[0].status, "weak");
  Object.assign(checks[5], classify(29, 45));
  assert.equal((await list(8))[0].status, "split");
  n.file = "invalid";
  assert.equal((await list(8))[0].status, "missing");
});
