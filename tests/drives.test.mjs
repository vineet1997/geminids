import test from "node:test";
import assert from "node:assert/strict";
import { budget, serveDrives, matrixRows } from "../server/drives.mjs";
import { routePool, rankDrives, reachable } from "../src/drive-options.mjs";

const good = {
  destinationIndex: 0,
  originIndex: 0,
  status: {},
  condition: "ROUTE_EXISTS",
  duration: "123.9s",
  distanceMeters: 2300,
};
const body = { origin: [28, 77], destinations: [[28.2, 77.1]] };
const headers = {
  host: "example.org",
  origin: "https://example.org",
  "content-type": "application/json",
};
async function call(
  patch = {},
  key = "placeholder",
  send = () => {
    throw Error("unexpected call");
  },
  allow = () => true,
) {
  const res = {
    setHeader(name, value) {
      this[name] = value;
    },
    end(text) {
      this.data = JSON.parse(text);
    },
  };
  await serveDrives(
    { method: "POST", headers, body, ...patch },
    res,
    key,
    send,
    allow,
  );
  assert.equal(res["Cache-Control"], "private, no-store");
  return res;
}
test("one fixed traffic matrix, no cookies, arbitrary settings or credentials forwarded", async () => {
  let sent;
  const r = await call(
    {
      body: { ...body, mode: "WALK", debug: true },
      headers: {
        ...headers,
        origin: "null",
        "sec-fetch-site": "same-origin",
        cookie: "private",
      },
    },
    "test-key",
    async (url, init) => {
      sent = { url, init };
      return Response.json([good]);
    },
  );
  assert.equal(
    sent.url,
    "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix",
  );
  const {
    origins,
    destinations,
    travelMode,
    routingPreference,
    departureTime,
  } = JSON.parse(sent.init.body);
  assert.equal(origins.length, 1);
  assert.equal(destinations.length, 1);
  assert.deepEqual(origins[0].waypoint.location.latLng, {
    latitude: 28,
    longitude: 77,
  });
  assert.equal(travelMode, "DRIVE");
  assert.equal(routingPreference, "TRAFFIC_AWARE");
  assert.equal(departureTime, undefined);
  assert.equal(sent.init.headers["X-Goog-Api-Key"], "test-key");
  assert(!JSON.stringify(sent).includes("private"));
  assert.deepEqual(r.data, { rows: [{ seconds: 124, meters: 2300 }] });
});
test("matrix is keyed by destination, with missing, failed or downgraded routes excluded", () => {
  const rows = matrixRows(
    [
      { ...good, destinationIndex: 3 },
      { ...good, status: { code: 7 } },
      { ...good, destinationIndex: 2, fallbackInfo: {} },
    ],
    4,
  );
  assert.deepEqual(rows, [null, null, null, { seconds: 124, meters: 2300 }]);
  assert.throws(() => matrixRows([good, good], 2));
  assert.throws(() => matrixRows([{ ...good, destinationIndex: 1 }], 1));
  for (const bad of [
    { condition: "ROUTE_NOT_FOUND" },
    { duration: "3mins" },
    { status: undefined },
    { distanceMeters: 0 },
  ])
    assert.deepEqual(matrixRows([{ ...good, ...bad }], 1), [null]);
});
test("reject cross-site, malformed, oversized, duplicate or distant requests before billing", async () => {
  let calls = 0;
  const check = async (patch) =>
    (await call(patch, "key", () => calls++)).statusCode;
  assert.equal(await check({ method: "GET" }), 405);
  assert.equal(
    await check({ headers: { ...headers, origin: "https://other.org" } }),
    403,
  );
  assert.equal(
    await check({ headers: { ...headers, "sec-fetch-site": "cross-site" } }),
    403,
  );
  assert.equal(
    await check({ headers: { ...headers, "content-type": "text/plain" } }),
    415,
  );
  assert.equal(
    await check({ headers: { ...headers, "content-length": "1025" } }),
    413,
  );
  for (const destinations of [
    [],
    [[28, 77]],
    [[28, "77"]],
    [[110, 77]],
    [[0, 1]],
    [
      [28, 78],
      [28, 78],
    ],
    Array.from({ length: 9 }, (_, i) => [28 + i / 10, 78]),
  ])
    assert.equal(await check({ body: { ...body, destinations } }), 400);
  assert.equal(calls, 0);
});
test("missing key, rate limits and provider failures never fabricate times or leak provider payloads", async () => {
  assert.equal((await call({}, "")).statusCode, 503);
  const rate = budget(() => 0);
  for (let i = 0; i < 15; i++) assert(rate(8));
  assert.equal((await call({}, "key", undefined, rate)).statusCode, 429);
  for (const status of [429, 403, 500]) {
    const r = await call(
      {},
      "key",
      async () => new Response("sensitive", { status }),
    );
    assert.equal(r.statusCode, status === 429 ? 429 : 502);
    assert.deepEqual(r.data, {});
  }
  assert.equal((await call()).statusCode, 502);
});
test("routing pool spans the near alternatives and far winners and respects geographic exclusions", () => {
  const towns = [31, 36, 34, 38, 39, 40, 44, 49, 57, 60, 72].map(
    (floor, i) => ({
      floor,
      km: [56, 61, 64, 82, 87, 91, 123, 135, 140, 257, 275][i],
      lat: i,
      lon: 0,
      id: String(i),
    }),
  );
  const pool = routePool(
    towns,
    [towns[0], towns[8], towns[10]],
    (p) => p.floor !== 60,
  );
  assert.equal(pool.length, 8);
  for (const i of [0, 1, 5, 8, 10]) assert(pool.includes(towns[i]));
  assert(!pool.includes(towns[9]));
});
test("recompute after parking, including exact boundary, missing hours and overnight", () => {
  const hour = 3600000,
    now = Date.UTC(2026, 11, 14, 22);
  const series = [72, 70, 58, 52].map((low, i) => ({
    low,
    home: { high: 18 },
    at: now + (2 + i) * hour,
  }));
  const check = (seconds, hours = series, best = 0) =>
    reachable([{ series: hours }], [{ seconds, meters: 100 }], now, best)[0];
  assert.equal(check(3600).floor, 70);
  assert.equal(check(3601).floor, 58);
  assert.equal(check(7201).floor, 52);
  assert.equal(check(10801), undefined);
  assert.equal(check(3600, [series[0], series[2]]), undefined);
  assert.equal(check(3601, series, 60), undefined);
  assert.deepEqual(reachable([{ series }], [null], now), []);
});
test("driving frontier can surface Doha and still cap results at three", () => {
  const pick = (id, min, floor) => ({ id, seconds: min * 60, floor });
  const options = [
    pick("Beri", 101, 31),
    pick("Bhakli", 118, 36),
    pick("Doha", 122, 40),
    pick("Nagina", 108, 34),
    pick("Mandholi", 217, 57),
    pick("slower", 250, 56),
    pick("far", 350, 61),
  ];
  assert.deepEqual(
    rankDrives(options.reverse()).map((p) => p.id),
    ["Doha", "Mandholi", "far"],
  );
  assert.deepEqual(
    rankDrives([pick("a", 30, 40), pick("b", 80, 45)]).map((p) => p.id),
    ["a", "b"],
  );
  assert.deepEqual(rankDrives([]), []);
  const close = [
    pick("near", 120, 40),
    pick("middle", 215, 50),
    pick("peak", 218, 57),
  ];
  assert.deepEqual(
    rankDrives(close).map((p) => p.id),
    ["near", "peak"],
  );
});
