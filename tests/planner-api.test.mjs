import test from "node:test";
import assert from "node:assert/strict";
import { service } from "../server/planner-service.mjs";
const now = Date.UTC(2026, 11, 15, 11, 0);
const from = [28.47961, 77.08017],
  to = [28.8945, 76.5892];
const trip = { from, to, leave: null, back: now + 36000000 };
const valid = {
  originIndex: 0,
  destinationIndex: 0,
  condition: "ROUTE_EXISTS",
  duration: "3600.1s",
  distanceMeters: 38211,
  status: {},
};
function fixture(responses = []) {
  const calls = [];
  return {
    calls,
    request: service(
      "test",
      async (url, options) => {
        calls.push(JSON.parse(options.body));
        return Response.json(responses.shift() ?? [valid]);
      },
      () => now,
    ),
  };
}
test("leaving now, reserve return separately and reverse endpoints", async () => {
  const { calls, request } = fixture();
  const res = await request("trip", trip);
  assert.deepEqual(res.out, { seconds: 3601, meters: 38211 });
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[1].origins, calls[0].destinations);
  assert.deepEqual(calls[1].destinations, calls[0].origins);
  assert.equal(calls[0].departureTime, undefined);
  assert.equal(Date.parse(calls[1].departureTime), trip.back);
});
test("future origin time and missing return", async () => {
  const { calls, request } = fixture([
    [valid],
    [{ ...valid, fallbackInfo: {} }],
  ]);
  const leave = now + 3600000;
  const result = await request("trip", { ...trip, leave });
  assert.equal(Date.parse(calls[0].departureTime), leave);
  assert.equal(result.back, null);
  assert.equal(result.out.seconds, 3601);
});
test("refuses bad input before requests", async () => {
  const { calls, request } = fixture();
  for (const change of [
    { from: [95, 12] },
    { to: from },
    { leave: now - 1000 },
    { back: now },
    { leave: trip.back },
    { to: "Rohtak" },
    { to: [NaN, 2] },
  ])
    await assert.rejects(request("trip", { ...trip, ...change }), {
      status: 400,
    });
  await assert.rejects(request("outline", { from, minutes: 90 }), {
    status: 400,
  });
  assert.equal(calls.length, 0);
});
test("boundary stays live when a planned time is supplied", async () => {
  const { request, calls } = fixture([
    {
      isochrone: {
        geoJson: {
          type: "Polygon",
          coordinates: [
            [
              [0, 0],
              [0, 1],
              [1, 0],
              [0, 0],
            ],
          ],
        },
      },
    },
  ]);
  await request("outline", { from, minutes: 45, leave: now + 3600000 });
  assert.equal(calls[0].travelDuration, "2700s");
  assert.equal(calls[0].routingPreference, "TRAFFIC_AWARE");
  assert.equal(calls[0].departureTime, undefined);
  assert.equal(calls[0].travelDirection, "FROM");
});
test("capped per-minute checks", async () => {
  const { calls, request } = fixture();
  for (let i = 0; i < 12; i++) await request("trip", trip);
  await assert.rejects(request("trip", trip), { status: 429 });
  assert.equal(calls.length, 24);
});
