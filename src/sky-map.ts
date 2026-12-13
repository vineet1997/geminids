import type { Place } from "./data";
import { distance } from "./nearby";
import { region, type Site } from "./point";

type Lines = [number, number][][];
export type ContextMap = {
  places: Place[];
  roads: Lines;
  rivers: Lines;
  coast: Lines;
};

export async function getContext(p: Site, signal: AbortSignal) {
  const { i, j } = region(p);
  const r = await fetch("/data/context/" + i + "-" + j + ".json", {
    signal: AbortSignal.any([signal, AbortSignal.timeout(3500)]),
  });
  if (!r.ok) throw Error("Context unavailable");
  const c: ContextMap = await r.json();
  if (![c.places, c.roads, c.rivers, c.coast].every(Array.isArray))
    throw Error("Invalid context");
  return c;
}
export function nearbyName(p: Site, geo?: ContextMap) {
  if (!geo || !p.private) return "";
  const ranked = geo.places
    .map(([name, lat, lon, pop]) => ({
      name,
      pop,
      d: distance(p, { name, lat, lon }),
    }))
    .filter((v) => v.d < 30)
    .sort((a, b) => a.d - b.d);
  const near = ranked.find((t) => t.d < 14 && t.pop >= 100000) ?? ranked[0];
  return near
    ? (near.d < 1 ? "Near " : "About " + Math.round(near.d) + " km from ") +
        near.name
    : "";
}

// Local equirectangular projection. Both the raster cell edges and the vector
// layer are registered to the selected coordinate, not the nearest town.
export function projection(p: Site, w: number, h: number) {
  const cosine = Math.cos((p.lat * Math.PI) / 180);
  const k = Math.max(w / (96 * cosine), h / 96);
  const cx = w / 2,
    cy = h / 2;
  const x = (lng: number) => cx + (lng - p.lon) * 120 * cosine * k;
  const y = (lat: number) => cy - (lat - p.lat) * 120 * k;
  const col = Math.min(4199, Math.floor((p.lon - 65) * 120)),
    row = Math.min(4199, Math.floor((p.lat - 5) * 120));
  const left = x(65 + (col - 49) / 120),
    top = y(5 + (row + 50) / 120);
  return {
    x,
    y,
    cx,
    cy,
    left,
    top,
    cellWidth: cosine * k,
    cellHeight: k,
    perKm: (k * 120) / 111.195,
  };
}
const palette = [
  [6, 23, 36],
  [10, 44, 57],
  [16, 70, 78],
  [38, 98, 96],
  [109, 129, 96],
  [210, 150, 70],
  [249, 197, 92],
  [255, 236, 166],
];
function surface(grid: Uint8Array) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 99;
  const pen = tile.getContext("2d")!,
    pixels = pen.createImageData(99, 99);
  grid.forEach((raw, i) => {
    if (!raw) return;
    const value = Math.min(6.999, Math.max(0, (22.15 - 10 - raw / 20) * 1.4)),
      n = Math.floor(value);
    for (let j = 0; j < 3; j++)
      pixels.data[i * 4 + j] =
        palette[n][j] + (palette[n + 1][j] - palette[n][j]) * (value - n);
    pixels.data[i * 4 + 3] = 255;
  });
  pen.putImageData(pixels, 0, 0);
  return tile;
}

export function drawSkyMap(
  host: HTMLElement,
  p: Site,
  grid: Uint8Array,
  geo?: ContextMap,
) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const tile = surface(grid);
  host.prepend(canvas);
  const ctx = canvas.getContext("2d")!;
  function paint() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const { x, y, cx, cy, left, top, cellWidth, cellHeight, perKm } =
      projection(p, w, h);
    ctx.fillStyle = "#384352";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(tile, left, top, 99 * cellWidth, 99 * cellHeight);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    const compact = h < 360 || w < 445;
    function trace(lines: Lines, ink: string, width: number) {
      ctx.strokeStyle = ink;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (const path of lines) {
        let prevX = NaN,
          prevY = NaN;
        for (const [lng, lat] of path) {
          const u = x(lng),
            v = y(lat);
          if (
            Math.max(u, prevX) >= 0 &&
            Math.min(u, prevX) <= w &&
            Math.max(v, prevY) >= 0 &&
            Math.min(v, prevY) <= h
          ) {
            ctx.moveTo(prevX, prevY);
            ctx.lineTo(u, v);
          }
          prevX = u;
          prevY = v;
        }
      }
      ctx.stroke();
    }
    if (geo) {
      trace(geo.roads, "#081d3144", compact ? 1.9 : 3);
      trace(geo.roads, "#fff6d485", compact ? 0.75 : 1.3);
      trace(geo.rivers, "#15495d", compact ? 1.6 : 3);
      trace(geo.rivers, "#84d8e0", compact ? 0.8 : 1.4);
      trace(geo.coast, "#d4f7ffb0", 1.6);
    }
    const margin = compact ? 13 : 28;
    const length = perKm * 10;
    ctx.fillStyle = "#0b2539da";
    ctx.beginPath();
    ctx.roundRect(
      margin - 8,
      h - margin - 30,
      Math.max(42, length) + 16,
      38,
      7,
    );
    ctx.roundRect(w - margin - 24, margin - 9, 28, 44, 7);
    ctx.fill();
    ctx.strokeStyle = "white";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(margin, h - margin - 6);
    ctx.lineTo(margin, h - margin);
    ctx.lineTo(margin + length, h - margin);
    ctx.lineTo(margin + length, h - margin - 6);
    ctx.stroke();
    ctx.font = "bold " + (compact ? 11 : 14) + "px sans-serif";
    ctx.fillStyle = "white";
    ctx.fillText("10 km", margin, h - margin - 11);
    ctx.textAlign = "center";
    ctx.fillText("N", w - margin - 10, margin + 9);
    ctx.beginPath();
    ctx.moveTo(w - margin - 10, margin + 14);
    ctx.lineTo(w - margin - 4, margin + 30);
    ctx.lineTo(w - margin - 10, margin + 26);
    ctx.lineTo(w - margin - 16, margin + 30);
    ctx.fill();
    const marker = host.querySelector<HTMLElement>(".here")!;
    type Box = [number, number, number, number];
    const half = marker.offsetWidth / 2;
    const taken: Box[] = [
      [cx - half - 6, cy - 17, cx + half + 6, cy + marker.offsetHeight + 17],
      [0, h - margin - 32, margin + length + 9, h],
      [w - margin - 28, 0, w, margin + 37],
    ];
    const origin = host.getBoundingClientRect();
    for (const node of host
      .closest("figure")!
      .querySelectorAll("figcaption,.map-key,.expand")) {
      const box = node.getBoundingClientRect();
      if (box.bottom > origin.top && box.top < origin.bottom)
        taken.push([
          box.left - origin.left,
          box.top - origin.top,
          box.right - origin.left,
          box.bottom - origin.top,
        ]);
    }
    const labels: string[] = [];
    // Give each quadrant its first label before filling more densely populated areas.
    const candidates = (geo?.places ?? []).filter(
      ([, lat, lon]) =>
        x(lon) > 9 && x(lon) < w - 9 && y(lat) > 11 && y(lat) < h - 11,
    );
    const occupied = new Set<number>();
    for (const [index, [name, lat, lon, pop]] of [
      ...candidates,
      ...candidates,
    ].entries()) {
      const quadrant = Number(lat >= p.lat) * 2 + Number(lon >= p.lon);
      if (index < candidates.length && occupied.has(quadrant)) continue;
      const u = x(lon),
        v = y(lat);
      if (
        u < 10 ||
        v < 12 ||
        u > w - 10 ||
        v > h - 12 ||
        name === p.name ||
        labels.includes(name)
      )
        continue;
      const font = compact ? 13 : pop > 500000 ? 18 : 15;
      ctx.font =
        (pop > 300000 ? "700 " : "600 ") +
        font +
        'px "Atkinson Hyperlegible Next",sans-serif';
      const size = ctx.measureText(name).width;
      const offsets = [
        [9 + size / 2, 0],
        [-9 - size / 2, 0],
        [0, -17],
        [0, 17],
      ];
      for (const [dx, dy] of offsets) {
        const a = u + dx,
          b = v + dy;
        const l = Math.min(u - 4, a - size / 2) - 4,
          r = Math.max(u + 4, a + size / 2) + 4,
          t = Math.min(v - 4, b - font / 2) - 4,
          z = Math.max(v + 4, b + font / 2) + 4;
        if (
          l < 5 ||
          r > w - 5 ||
          t < 5 ||
          z > h - 5 ||
          taken.some(
            ([i, j, k, m]) => l < k + 6 && r > i - 6 && t < m + 6 && z > j - 6,
          )
        )
          continue;
        ctx.strokeStyle = "#092633";
        ctx.fillStyle = "#fffef4";
        ctx.lineWidth = 3.8;
        ctx.textBaseline = "middle";
        ctx.strokeText(name, a, b);
        ctx.fillText(name, a, b);
        ctx.lineWidth = 1.7;
        ctx.beginPath();
        ctx.arc(u, v, compact ? 3 : 3.8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fill();
        taken.push([l, t, r, z]);
        labels.push(name);
        occupied.add(quadrant);
        break;
      }
      if (labels.length >= (compact ? 4 : 10)) break;
    }
    host.setAttribute(
      "aria-label",
      "Explore light pollution around " +
        p.name +
        (labels.length ? ". Nearby places include " + labels.join(", ") : ""),
    );
  }
  const observer = new ResizeObserver(paint);
  observer.observe(host);
  paint();
  void document.fonts.ready.then(() => {
    if (host.isConnected) paint();
  });
  return () => observer.disconnect();
}
