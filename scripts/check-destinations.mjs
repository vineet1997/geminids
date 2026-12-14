// Run from the matching checkout after publication of both R2 indexes.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { directoryWorld, forecastWorld, nightOptions } from "../src/world.mjs";
import {
  discover,
  areaForecast,
  areaHash,
  sharedArea,
} from "../src/world-travel.mjs";
const request = globalThis.fetch;
globalThis.fetch = async (url, options) =>
  url.startsWith("/data/")
    ? new Response(await readFile("public" + url))
    : request(url, options);
const signal = new AbortController().signal;
const { cities } = await directoryWorld();
for (const name of [
  "London",
  "New York City",
  "Los Angeles",
  "Tokyo",
  "Sydney",
  "Honolulu",
  "Auckland",
  "Singapore",
  "Cape Town",
  "Dubai",
  "Paris",
  "Reykjavik",
  "Vancouver",
  "Kathmandu",
  "São Paulo",
  "Ushuaia",
  "Suva",
]) {
  const site = cities.find(
    (c) => c.name === name || c.keys[0] === name.toLowerCase(),
  );
  if (!site) {
    console.log(name, "missing");
    continue;
  }
  const world = await forecastWorld(site, signal);
  const n = nightOptions(world.checks, Date.now())[0];
  if (!n) {
    console.log(name, "no window");
    continue;
  }
  const start = performance.now();
  const result = await discover({ site, world, at: n.winner.at }, signal);
  console.log(
    name,
    site.code,
    n.winner.low,
    result.count,
    Math.round(performance.now() - start) + "ms",
    result.areas.length
      ? result.areas
          .map(
            (a) =>
              a.site.name +
              " " +
              Math.round(a.site.km) +
              "km " +
              a.chosen.low +
              " " +
              a.why,
          )
          .join(" / ")
      : result.reason,
  );
  assert.ok(result.areas.length <= 3);
  for (const a of result.areas) {
    assert.equal(a.site.code, site.code);
    const plan = await sharedArea(areaHash(a.site, a.chosen.at));
    const dest = await areaForecast(plan.site, signal);
    assert.equal(plan.at, a.chosen.at);
    for (const at of [a.first, a.first + 3600000]) {
      const c = dest.world.checks.find((r) => r.at === at);
      const here = world.checks.find((r) => r.at === at);
      assert.ok(c.low >= Math.max(here.high + 5, n.winner.low + 5, 30));
    }
  }
}
