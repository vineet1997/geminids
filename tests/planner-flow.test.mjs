import assert from "node:assert/strict";
import { test } from "node:test";
import { numberAreas, improves } from "../src/travel/regions.mjs";
test("equal or worse skies cannot become automatic trip suggestions, including after moving off a motorway", () => {
  assert(!improves(0, 0, 0, 0));
  assert(!improves(5, 1, 1, 2));
  assert(!improves(2, 2, 3, 1));
  assert(improves(3.1, 2.8, 3, 2.5));
});
import {
  slots,
  hour,
  minute,
  schedule,
  checkedPlan,
} from "../src/travel/recommend.mjs";
import { localRoad, nearby, searchRoads } from "../src/travel/roads.mjs";
import { plannerHandler } from "../server/planner.mjs";

test("area titles, badges and approaches agree after re-ranking", () => {
  const candidate = (index, inside, low, label = null) => ({
    label,
    options: [
      { p: ["Area " + index, 0, 0], inside, low },
      { p: ["Area " + index, 1, 1], inside, low },
    ],
  });
  const picks = numberAreas([
    null,
    candidate(2, false, 7, "Near town"),
    candidate(3, true, 5),
    candidate(4, true, 4),
    candidate(5, false, 2),
  ]);
  assert.deepEqual(
    picks.map((p) => p.label),
    ["Area 1", "Near town", "Area 3"],
  );
  for (const a of picks)
    for (const o of a.options) assert.equal(o.p[0], "Area " + a.id);
});
const utc = (day, h) => Date.UTC(2026, 11, day, h);
const meta = { start: new Date(utc(14, 0)).toISOString(), hours: 72 };
test("choose the correct local night on either side of UTC midnight and keep fractional offsets", () => {
  for (const [zone, at, start, end] of [
    ["Asia/Kolkata", utc(15, 21), utc(15, 13), utc(16, 0)],
    ["Asia/Kathmandu", utc(15, 22), utc(15, 13), utc(16, 0)],
    ["America/Denver", utc(16, 9), utc(16, 1), utc(16, 12)],
    ["Australia/Sydney", utc(15, 14), utc(15, 7), utc(15, 18)],
    ["Europe/London", utc(16, 1), utc(15, 18), utc(16, 5)],
  ]) {
    const result = slots(meta, zone, at, 0);
    assert.equal(result[0], start);
    assert.equal(result.at(-1), end);
    assert(result.includes(at));
    assert.equal(result.length, 12);
    assert.deepEqual(slots(meta, zone, at, end - 19 * minute), [end]);
    assert.deepEqual(slots(meta, zone, at, end), []);
  }
});
test("Pondri: a 63-minute drive and 72-minute return inform the suggestion without blocking the watch", () => {
  const watch = utc(15, 21),
    { leave, back } = schedule(watch, 60, 0);
  assert.equal(leave, watch - 80 * minute);
  assert.equal(back, watch + 40 * minute);
  const route = {
    at: watch - 5 * hour,
    leave,
    depart: back,
    out: { seconds: 3780 },
    back: { seconds: 4320 },
  };
  const plan = checkedPlan(watch, route);
  assert.deepEqual(plan, {
    out: 63,
    back: 72,
    leave: watch - 83 * minute,
    arrive: watch - 20 * minute,
    returnAt: back + 72 * minute,
    complete: true,
  });
  const short = checkedPlan(watch, { ...route, at: leave });
  assert.equal(short.arrive, watch - 17 * minute);
  assert.equal(short.leave, leave);
  assert(short.complete);
  assert.equal(schedule(watch, 60, watch - hour).leave, null);
});
test("missing drive estimates keep the available leg without inventing a timestamp", () => {
  const route = {
    at: 0,
    depart: 6 * hour,
    out: { seconds: 1201 },
    back: { seconds: 600 },
  };
  const inboundOnly = checkedPlan(5 * hour, { ...route, out: null });
  assert.equal(inboundOnly.leave, null);
  assert.equal(inboundOnly.arrive, null);
  assert.equal(inboundOnly.returnAt, 6 * hour + 10 * minute);
  assert(!inboundOnly.complete);
  const outboundOnly = checkedPlan(5 * hour, { ...route, back: null });
  assert.equal(outboundOnly.out, 21);
  assert.equal(outboundOnly.returnAt, null);
  assert(!outboundOnly.complete);
});
test("fast roads, known restrictions and ramps never become automatic local approaches", () => {
  for (const tag of [
    { class: "motorway" },
    { class: "trunk" },
    { class: "secondary" },
    { class: "service" },
    { class: "track" },
    { access: "no" },
    { access: "private" },
    { ramp: 1 },
    { expressway: 1 },
    { brunnel: "bridge" },
    { brunnel: "tunnel" },
    { toll: 1 },
    { motor_vehicle: "no" },
  ])
    assert(!localRoad({ class: "minor", ...tag }));
  assert(localRoad({ class: "minor" }));
  assert(localRoad({ class: "tertiary" }));
});
test("partial road tiles are flagged, no coverage fails closed, no wrap across the dateline", async () => {
  const box = (l, r) => ({
    type: "Polygon",
    coordinates: [
      [
        [l, 15],
        [r, 15],
        [r, 15.3],
        [l, 15.3],
        [l, 15],
      ],
    ],
  });
  let i = 0;
  const data = await searchRoads(box(-0.1, 0.1), async () => {
    if (i++) throw Error();
    return {
      lines: [{ k: "primary", a: [-0.1, 15.1], b: [0.1, 15.1], name: "" }],
    };
  });
  assert(data.partial);
  assert(data.lines.length);
  await assert.rejects(
    searchRoads(box(-0.1, 0.1), async () => ({ lines: [] })),
    /unavailable/,
  );
  await assert.rejects(searchRoads(box(-179, 179)), /edge/);
  const at = ["", 72, 15];
  const rows = await nearby(at, async () => ({
    parking: [],
    lines: [{ k: "minor", local: true, a: [14.98, 72], b: [15.02, 72] }],
  }));
  assert(rows.rows.length > 1);
});
test("same-origin planner gateway rejects cross-site, oversized, arbitrary and unkeyed requests before making Google calls", async () => {
  let requests = 0;
  const run = plannerHandler(() => {
    requests++;
    throw Error("secret");
  });
  async function call(patch = {}, headers = {}, key = "fake") {
    const req = {
      url: "/api/planner?path=/outline",
      method: "POST",
      headers: {
        "content-type": "application/json",
        "sec-fetch-site": "same-origin",
        "x-night": "1",
        host: "localhost",
        ...headers,
      },
      body: { from: [25, 70], minutes: 60 },
      ...patch,
    };
    const res = {
      setHeader() {},
      end(bytes) {
        this.bytes = bytes;
      },
    };
    await run(req, res, key);
    assert(!res.bytes);
    return res.statusCode;
  }
  assert.equal(await call({}, { "sec-fetch-site": "cross-site" }), 403);
  assert.equal(await call({}, { origin: "https://example.org" }), 403);
  assert.equal(await call({}, { "x-night": "" }), 415);
  assert.equal(await call({ body: { input: "a".repeat(1025) } }), 413);
  assert.equal(await call({ url: "/?path=/object", method: "GET" }), 400);
  assert.equal(await call({}, {}, ""), 503);
  assert.equal(requests, 0);
  assert.equal(await call(), 502);
  assert.equal(requests, 1);
});
