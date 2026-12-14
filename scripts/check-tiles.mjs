// Run with tsx after the two layer indexes are public.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { cityHours, cityIndex } from "../src/world.mjs";
import {
  cellKey,
  loadGrid,
  pinHours,
  mapScore,
  cycle,
} from "../src/global-grid.mjs";
import { ephemeris } from "../src/model.ts";

const read = (path) => readFileSync("public/data/world/" + path);
const meta = JSON.parse(read("forecast.json"));
const cities = cityIndex(JSON.parse(read("cities.json")));
for (const layer of ["sky-2025", cycle(meta)]) {
  const r = await fetch("https://tiles.vineet.cc/v1/" + layer + "/index.json", {
    headers: { Origin: "https://geminids-phi.vercel.app" },
  });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  const index = await r.json();
  for (let x = 1; x <= 72; x++)
    for (let y = 1; y <= 28; y++)
      assert.match(index[x + "-" + y], /^[a-f0-9]{64}$/);
}
for (const name of [
  "Sydney",
  "London",
  "New York City",
  "Cape Town",
  "Tokyo",
  "Auckland",
  "Kathmandu",
  "São Paulo",
  "Honolulu",
  "Suva",
]) {
  const p = cities.find((c) => c.name === name);
  assert.ok(p, name);
  const raw = read(meta.chunks[Math.floor(p.index / 256)] + ".bin");
  const rows = cityHours(
    p,
    meta,
    raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
  );
  const tile = await loadGrid(meta, cellKey(p.lat, p.lon));
  const { site, checks } = pinHours(p, meta, tile);
  assert.ok(Math.abs(site.mag - p.mag) <= 0.031);
  const delta = (k) =>
    Math.max(...rows.map((c, i) => Math.abs(c[k] - checks[i][k])));
  for (const key of ["gfs", "ifs", "rh", "temp"])
    assert.ok(delta(key) <= 0.101, key);
  assert.ok(delta("aod") <= 0.00101 && delta("vis") <= 0.0101);
  assert.ok(delta("low") <= 3);
  for (const c of checks)
    assert.equal(
      c.low,
      mapScore(
        tile,
        p.lat,
        p.lon,
        (c.at - Date.parse(meta.start)) / 3600000,
        ephemeris(new Date(c.at)),
      ),
    );
  console.log(
    name,
    checks.length,
    "samples, max score delta /100",
    delta("low"),
  );
}
