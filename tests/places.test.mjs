import { test } from "node:test";
import assert from "node:assert/strict";
import { places } from "../server/places.mjs";
import { plannerHandler } from "../server/planner.mjs";

const sessionToken = "19eafbe6-3537-41e9-9326-6156aa145a61";
const placeId = "ChIJsuggestion123";
test("autocomplete and the selected coordinates share a token and minimal fields", async () => {
  const calls = [];
  const search = places("server-only", async (url, options) => {
    calls.push({ url, ...options });
    return Response.json(
      options.method === "POST"
        ? {
            suggestions: [
              {
                placePrediction: {
                  placeId,
                  structuredFormat: {
                    mainText: { text: "Test station" },
                    secondaryText: { text: "India" },
                  },
                },
              },
              { queryPrediction: { text: "discard" } },
            ],
          }
        : { location: { latitude: 28, longitude: 77 }, unused: "test" },
    );
  });
  assert.deepEqual(
    await search({ sessionToken, input: "Test sta", region: "in" }),
    { options: [{ name: "Test station", label: "India", placeId }] },
  );
  assert.deepEqual(await search({ sessionToken, placeId }), {
    lat: 28,
    lon: 77,
  });
  assert.equal(calls.length, 2);
  assert.equal(JSON.parse(calls[0].body).sessionToken, sessionToken);
  assert.equal(
    new URL(calls[1].url).searchParams.get("sessionToken"),
    sessionToken,
  );
  assert.equal(calls[1].headers["X-Goog-FieldMask"], "location");
  for (const c of calls) {
    assert(!c.url.includes("server-only"));
    assert.equal(c.headers["X-Goog-Api-Key"], "server-only");
  }
});
test("reject invalid requests, coordinate strings and malformed results", async () => {
  let n = 0;
  const search = places("key", async () => {
    n++;
    return Response.json({ location: { latitude: 100, longitude: 200 } });
  });
  for (const body of [
    { input: "Ma" },
    { input: "28.1, 77.02" },
    { placeId: "../bad" },
    { input: "test", placeId },
    { sessionToken: "bad", input: "test" },
  ])
    await assert.rejects(search({ sessionToken, ...body }), { status: 400 });
  assert.equal(n, 0);
  await assert.rejects(search({ sessionToken, placeId }), { status: 502 });
});
test("places proxy never forwards upstream errors or caches a search", async () => {
  const gate = plannerHandler(
    async () => new Response("key, address", { status: 403 }),
  );
  const req = {
    method: "POST",
    url: "/api/planner?path=/places",
    headers: {
      "sec-fetch-site": "same-origin",
      "content-type": "application/json",
      "x-night": "1",
    },
    body: { input: "station", sessionToken },
  };
  const res = {
    setHeader(k, v) {
      this[k] = v;
    },
    end(body) {
      this.body = body;
    },
  };
  await gate(req, res, "key");
  assert.equal(res.statusCode, 502);
  assert.equal(res.body, undefined);
  assert.equal(res["Cache-Control"], "private, no-store");
});
