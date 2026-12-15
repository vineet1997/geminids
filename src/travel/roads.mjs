import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
const min = Math.min,
  max = Math.max,
  floor = Math.floor,
  rad = Math.PI / 180;
function projection(z) {
  const N = 2 ** z;
  const tileX = (x) => (N * (1 + x / 180)) / 2,
    tileY = (y) => (N * (1 - Math.asinh(Math.tan(y * rad)) / Math.PI)) / 2;
  const lon = (x) => (360 * x) / N - 180,
    lat = (y) => Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N))) / rad;
  return { tileX, tileY, lon, lat };
}
const mix = ([x, y], [u, v], t) => [x + (u - x) * t, y + (v - y) * t];
const meters = ([x, y], [u, v]) =>
  Math.hypot(
    (x - u) * 111200 * Math.cos(((y + v) * rad) / 2),
    (y - v) * 111000,
  );
// Bucket boundary edges by latitude for parity tests, and by sky cell for
// intersections. Rings in a valid MultiPolygon have even-odd fill, including holes.
export function indexBoundary(geo, sky) {
  const { west, south, step, nx, ny } = sky;
  const col = (x) => floor((x - west) * step),
    row = (y) => floor((y - south) * step);
  const key = (i, j) => j * nx + i;
  const rows = new Map(),
    edges = new Map();
  function add(m, k, e) {
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(e);
  }
  let l = nx,
    r = 0,
    b = ny,
    t = 0;
  for (const ring of geo.type === "Polygon"
    ? geo.coordinates
    : geo.coordinates.flat()) {
    for (let z = 1; z < ring.length; z++) {
      const [x, y] = ring[z - 1],
        [u, v] = ring[z],
        e = [x, y, u, v];
      const i0 = col(min(x, u)),
        i1 = col(max(x, u)),
        j0 = row(min(y, v)),
        j1 = row(max(y, v));
      l = min(l, i0);
      r = max(r, i1);
      b = min(b, j0);
      t = max(t, j1);
      for (let j = j0; j <= j1; j++) {
        add(rows, j, e);
        for (let i = i0; i <= i1; i++) add(edges, key(i, j), e);
      }
    }
  }
  function inside([x, y]) {
    let hit = false;
    for (const [u, v, w, z] of rows.get(row(y)) || []) {
      if (v > y !== z > y && x < ((w - u) * (y - v)) / (z - v) + u) hit = !hit;
    }
    return hit;
  }
  const cells = [];
  for (let j = max(0, b); j <= min(t, ny - 1); j++)
    for (let i = max(0, l); i <= min(r, nx - 1); i++) {
      const x = west + i / step,
        y = south + j / step;
      if (!edges.has(key(i, j)) && !inside([x + 0.5 / step, y + 0.5 / step]))
        continue;
      cells.push({ i, j, x, y });
    }
  function split({ a, b, k, name }, eligible, out) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      cuts = [0, 1];
    const i0 = col(min(a[0], b[0])),
      i1 = col(max(a[0], b[0])),
      j0 = row(min(a[1], b[1])),
      j1 = row(max(a[1], b[1]));
    for (let i = i0 + 1; i <= i1; i++) cuts.push((west + i / step - a[0]) / dx);
    for (let j = j0 + 1; j <= j1; j++)
      cuts.push((south + j / step - a[1]) / dy);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        if (!eligible.has(key(i, j))) continue;
        for (const [x, y, u, v] of edges.get(key(i, j)) || []) {
          const det = dx * (v - y) - dy * (u - x);
          if (!det) continue;
          const s = ((x - a[0]) * (v - y) - (y - a[1]) * (u - x)) / det;
          const h = ((x - a[0]) * dy - (y - a[1]) * dx) / det;
          if (s > 0 && s < 1 && h >= 0 && h <= 1) cuts.push(s);
        }
      }
    cuts.sort((a, b) => a - b);
    for (let j = 1; j < cuts.length; j++) {
      const p = mix(a, b, (cuts[j] + cuts[j - 1]) / 2),
        id = key(col(p[0]), row(p[1]));
      if (!eligible.has(id) || !inside(p)) continue;
      const from = mix(a, b, cuts[j - 1]),
        to = mix(a, b, cuts[j]),
        len = meters(from, to);
      if (len > 0.01) out.push({ a: from, b: to, k, name, p, id, len });
    }
  }
  return { cells, key, split, inside };
}

import { distance } from "./recommend.mjs";
import { eligibleTags, radius } from "./access.mjs";
const grid = { west: -180, south: -65, step: 120, nx: 43200, ny: 16800 };
export function permitted(p) {
  return (
    !p.ramp &&
    p.brunnel !== "tunnel" &&
    [p.access, p.vehicle, p.motor_vehicle, p.motorcar].every(
      (a) =>
        a == null || ["yes", "permissive", "public", "designated"].includes(a),
    ) &&
    (!p.tunnel || p.tunnel === "no")
  );
}
export function localRoad(p) {
  return (
    ["minor", "tertiary"].includes(p.class) &&
    !p.brunnel &&
    !p.expressway &&
    permitted(p) &&
    eligibleTags(p)
  );
}
function decode(l, x, y, z) {
  const { lon, lat } = projection(z);
  const tags = new Map(),
    lines = [];
  for (let i = 0; i < (l.transportation_name?.length || 0); i++) {
    const f = l.transportation_name.feature(i),
      p = f.properties;
    if (f.type === 2 && f.id)
      tags.set(
        floor(f.id / 10),
        p.ref || p.name_en || p["name:latin"] || p.name,
      );
  }
  for (let i = 0; i < (l.transportation?.length || 0); i++) {
    const f = l.transportation.feature(i),
      p = f.properties,
      k = p.class;
    if (
      f.type !== 2 ||
      ![
        "motorway",
        "trunk",
        "primary",
        "secondary",
        "tertiary",
        "minor",
      ].includes(k) ||
      p.brunnel === "tunnel" ||
      p.ramp ||
      !permitted(p)
    )
      continue;
    const name = tags.get(floor(f.id / 10)) || "";
    for (const path of f.loadGeometry()) {
      for (let j = 1; j < path.length; j++) {
        // Clip tile buffers before joining consecutive pieces across seams.
        const a = path[j - 1],
          b = path[j],
          e = f.extent;
        let lo = 0,
          hi = 1;
        for (const key of ["x", "y"]) {
          const v = a[key],
            d = b[key] - v;
          if (!d) {
            if (v < 0 || v >= e) hi = -1;
            continue;
          }
          const t = -v / d,
            h = (e - v) / d;
          lo = max(lo, min(t, h));
          hi = min(hi, max(t, h));
        }
        if (hi <= lo) continue;
        const pt = (t) => [
          lon(x + (a.x + t * (b.x - a.x)) / e),
          lat(y + (a.y + t * (b.y - a.y)) / e),
        ];
        lines.push({ a: pt(lo), b: pt(hi), k, name, local: localRoad(p) });
      }
    }
  }

  const parking = [];
  for (let i = 0; i < (l.poi?.length || 0); i++) {
    const f = l.poi.feature(i),
      p = f.properties;
    if (f.type !== 1 || p.class !== "parking" || !eligibleTags(p)) continue;
    const v = f.loadGeometry()[0]?.[0];
    if (v)
      parking.push([
        "parking",
        p.name || "",
        [[lon(x + v.x / f.extent), lat(y + v.y / f.extent)]],
        p.opening_hours,
      ]);
  }
  const places = [];
  for (let i = 0; i < (l.place?.length || 0); i++) {
    const f = l.place.feature(i),
      p = f.properties;
    if (
      f.type !== 1 ||
      ![
        "city",
        "town",
        "village",
        "hamlet",
        "suburb",
        "neighbourhood",
      ].includes(p.class)
    )
      continue;
    const v = f.loadGeometry()[0]?.[0],
      name = p["name:en"] || p["name:latin"] || p.name;
    if (v && name)
      places.push([name, lat(y + v.y / f.extent), lon(x + v.x / f.extent)]);
  }
  return { lines, parking, places };
}

let source;
const cache = new Map();
const queue = [];
let running = 0;
function limited(task) {
  return new Promise((resolve, reject) => {
    const run = () => {
      running++;
      task()
        .then(resolve, reject)
        .finally(() => {
          running--;
          queue.shift()?.();
        });
    };
    if (running < 6) run();
    else queue.push(run);
  });
}
async function readTile(id) {
  const [z, x, y] = id.split("/").map(Number);
  source ??= fetch("https://tiles.openfreemap.org/planet", {
    signal: AbortSignal.timeout(8000),
    referrerPolicy: "no-referrer",
  })
    .then((r) => r.json())
    .then((j) => j.tiles[0])
    .catch((e) => {
      source = null;
      throw e;
    });
  const url = (await source)
    .replace("{z}", z)
    .replace("{x}", x)
    .replace("{y}", y);
  if (!url.startsWith("https://tiles.openfreemap.org/planet/"))
    throw Error("Unknown road source");
  const r = await fetch(url, {
    signal: AbortSignal.timeout(12000),
    referrerPolicy: "no-referrer",
  });
  if (!r.ok) throw Error("Missing roads");
  if (r.status === 204) return { lines: [], parking: [] };
  return decode(
    new VectorTile(new Pbf(new Uint8Array(await r.arrayBuffer()))).layers,
    x,
    y,
    z,
  );
}
function tile(id) {
  if (!cache.has(id)) {
    if (cache.size >= 96) cache.delete(cache.keys().next().value);
    cache.set(
      id,
      limited(() => readTile(id)).catch((e) => {
        cache.delete(id);
        throw e;
      }),
    );
  }
  return cache.get(id);
}
function tilesFor(boxes, z) {
  const { tileX, tileY } = projection(z),
    ids = new Set();
  for (const [left, bottom, right, top] of boxes)
    for (let x = floor(tileX(left)); x <= floor(tileX(right)); x++)
      for (let y = floor(tileY(top)); y <= floor(tileY(bottom)); y++)
        ids.add([z, x, y].join("/"));
  return [...ids];
}
export function clipNetwork(shape, lines, idx = indexBoundary(shape, grid)) {
  const eligible = new Set(idx.cells.map(({ i, j }) => idx.key(i, j))),
    parts = [],
    labels = new Map();
  for (const line of lines) idx.split(line, eligible, parts);
  const rows = parts.map(({ id, a, b, k, name }) => {
    const tag = k + "|" + name;
    if (!labels.has(tag)) labels.set(tag, labels.size);
    return [id, labels.get(tag), ...a, ...b];
  });
  return { names: [...labels.keys()], lines: rows };
}
export async function searchRoads(shape, read = tile) {
  const loops =
    shape.type === "Polygon" ? shape.coordinates : shape.coordinates.flat();
  let west = 180,
    east = -180,
    south = 90,
    north = -90;
  for (const ring of loops)
    for (const [x, y] of ring) {
      west = min(west, x);
      east = max(east, x);
      south = min(south, y);
      north = max(north, y);
    }
  if (east - west > 7 || north - south > 4 || south < -65 || north >= 75)
    throw Error("The drive area crosses the edge of our map coverage.");
  const idx = indexBoundary(shape, grid);
  const boxes = idx.cells.map(({ x, y }) => [
    x,
    y,
    x + 1 / grid.step,
    y + 1 / grid.step,
  ]);
  let z = 10,
    ids = tilesFor(boxes, z);
  while (ids.length > 32 && z > 8) ids = tilesFor(boxes, --z);
  if (!ids.length || ids.length > 48) throw Error("No road coverage here.");
  const results = await Promise.allSettled(ids.map(read));
  const lines = results.flatMap((r) => r.value?.lines || []);
  if (!lines.length)
    throw Error("Road data unavailable. Tap the map or compare towns.");
  return {
    ...clipNetwork(shape, lines, idx),
    partial: results.some((r) => r.status === "rejected"),
  };
}
export async function nearby(p, read = tile) {
  const [, y, x] = p,
    dy = (radius + 0.25) / 111,
    dx = dy / Math.cos(y * rad);
  const box = [[x - dx, y - dy, x + dx, y + dy]];
  let z = 14,
    ids = tilesFor(box, z);
  while (ids.length > 6 && z > 11) ids = tilesFor(box, --z);
  const tiles = await Promise.all(ids.map(read));
  const rows = [],
    fast = [];
  for (const { parking, lines } of tiles) {
    rows.push(...parking);
    for (const { a, b, k, name, local } of lines) {
      if (
        max(a[0], b[0]) < x - dx ||
        min(a[0], b[0]) > x + dx ||
        max(a[1], b[1]) < y - dy ||
        min(a[1], b[1]) > y + dy
      )
        continue;
      if (["motorway", "trunk", "primary"].includes(k)) {
        fast.push([a, b]);
        continue;
      }
      if (!local) continue;
      const n = Math.ceil(meters(a, b) / 200);
      for (let i = 0; i < n; i++) {
        const mid = mix(a, b, (i + 0.5) / n);
        if (distance(p, ["", mid[1], mid[0]]) <= radius)
          rows.push([
            k === "minor" ? "unclassified" : k,
            name,
            [mix(a, b, i / n), mix(a, b, (i + 1) / n)],
          ]);
      }
    }
  }
  return { rows, fast, places: tiles.flatMap((t) => t.places || []) };
}
