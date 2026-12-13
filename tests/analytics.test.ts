import test from "node:test";
import assert from "node:assert/strict";
import { allowAnalytics, cleanView, screenCounter } from "../src/analytics";

test("count completed screens once and ignore loading, redraws and untrusted labels", () => {
  const sent: string[] = [];
  const view = screenCounter((path) => sent.push(path));
  for (const name of [
    "story",
    "start",
    "loading",
    "home",
    "finding",
    "places",
    "places",
    "away",
    "invite",
    "away",
    "home",
    "plan",
    "outside",
    "start",
    "constructor",
    "__proto__",
    "private town",
    "plan?name=private",
  ])
    view(name);
  assert.deepEqual(sent, [
    "/story",
    "/",
    "/local-sky",
    "/compare",
    "/plan/travel",
    "/invitation-preview",
    "/plan/home",
    "/how-to-watch",
  ]);
});

test("never turn an empty or unavailable result into a successful plan", () => {
  const sent: string[] = [];
  const view = screenCounter((path) => sent.push(path));
  for (const name of ["start", "error", "dated", "missing", "empty"])
    view(name);
  assert.deepEqual(sent, [
    "/",
    "/forecast/unavailable",
    "/forecast/paused",
    "/compare/unavailable",
    "/compare/no-improvement",
  ]);
});

test("strip pin, query, filters and extra fields before the SDK sends a view", () => {
  const origin = "https://example.org";
  const dirty = {
    type: "pageview" as const,
    url: origin + "/map.html?town=private&utm_source=secret#lat=12&lon=76",
    text: "private invitation",
  };
  assert.deepEqual(cleanView(dirty, origin), {
    type: "pageview",
    url: origin + "/map.html",
  });
  for (const url of [
    "/private/town",
    "https://elsewhere.example/",
    "https://[",
  ])
    assert.equal(cleanView({ type: "pageview", url }, origin), null);
  assert.equal(cleanView({ type: "event", url: origin }, origin), null);
});

test("exclude local builds, privacy signals and detailed referrers", () => {
  assert.equal(allowAnalytics(false, {}, ""), false);
  assert.equal(allowAnalytics(true, { globalPrivacyControl: true }, ""), false);
  assert.equal(allowAnalytics(true, { doNotTrack: "1" }, ""), false);
  assert.equal(
    allowAnalytics(true, {}, "https://example.org/secret?q=town"),
    false,
  );
  assert.equal(allowAnalytics(true, {}, "https://example.org/"), true);
  assert.equal(allowAnalytics(true, {}, ""), true);
});

test("blocked analytics cannot interrupt navigation", () => {
  const view = screenCounter(() => {
    throw new Error("blocked");
  });
  assert.doesNotThrow(() => view("plan"));
});
