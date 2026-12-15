import * as L from "leaflet";
import { mapLayers } from "./layers.js";
import { loadGrid, cellKey, mapScore, sample } from "../global-grid.mjs";
import { ephemeris } from "../model.ts";
const coasts = new Map();
function shore(x, y) {
  const key = x + "-" + y;
  if (!coasts.has(key))
    coasts.set(
      key,
      fetch("/data/coast/" + key + ".json")
        .then((r) => r.json())
        .catch((e) => {
          coasts.delete(key);
          throw e;
        }),
    );
  return coasts.get(key);
}
function hit(x, y, ring) {
  let ok = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [c, d] = ring[j];
    if (b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)) ok = !ok;
  }
  return ok;
}
async function land(lat, lng) {
  const x = Math.floor((lng + 180) / 20),
    y = Math.floor((lat + 80) / 20);
  let yes = false;
  for (const ring of await shore(x, y))
    if (hit((lng + 180 - x * 20) * 1000, (lat + 80 - y * 20) * 1000, ring))
      yes = !yes;
  return yes;
}
export async function detail(meta, time, [lat, lng]) {
  const key = cellKey(lat, lng);
  if (!key || !(await land(lat, lng))) return null;
  const tile = await loadGrid(meta, key),
    hour = (time - Date.parse(meta.start)) / 3600000;
  const { mag, field } = sample(tile, lat, lng);
  return {
    score: mapScore(tile, lat, lng, hour, ephemeris(new Date(time))) / 10,
    cloud: Math.max(field(hour, 0), field(hour, 5)) / 10,
    aod: field(hour, 4) / 1000,
    mag,
    temp: field(hour, 1) / 10 - 100,
  };
}
const spectrum = [
  "21182f",
  "403465",
  "4b5194",
  "256b99",
  "09899c",
  "0fa89c",
  "8cd699",
  "fff0a6",
].map((v) => v.match(/../g).map((c) => parseInt(c, 16)));
const levels = [0, 5, 10, 15, 20, 30, 40, 60];
export const gradient =
  "linear-gradient(90deg," +
  spectrum
    .map((rgb, i) => "rgb(" + rgb + ") " + levels[i] / 0.6 + "%")
    .join(",") +
  ")";
const colors = Array.from({ length: 101 }, (_, q) => {
  const k = levels.findLastIndex((n) => n <= q),
    f = (q - levels[k]) / (levels[k + 1] - levels[k] || 1);
  const [r, g, b] = spectrum[k].map((v, j) =>
    Math.round(v + ((spectrum[k + 1]?.[j] ?? v) - v) * f),
  );
  return r | (g << 8) | (b << 16) | (255 << 24);
});
function overlay(meta, onFail) {
  let hour, e;
  const active = new Set();
  function paint(canvas) {
    const { ctx, mask, xs, ys, tiles, image, pixels } = canvas.sky;
    for (let y = 0; y < ys.length; y++)
      for (let x = 0; x < xs.length; x++) {
        const lat = ys[y],
          lng = xs[x],
          tile = tiles.get(cellKey(lat, lng));
        if (tile)
          pixels[y * xs.length + x] = colors[mapScore(tile, lat, lng, hour, e)];
      }
    ctx.putImageData(image, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0);
  }
  class Layer extends L.GridLayer {
    set(t) {
      hour = (t - Date.parse(meta.start)) / 3600000;
      e = ephemeris(new Date(t));
      active.forEach(paint);
    }
    createTile(coords, done) {
      const canvas = document.createElement("canvas"),
        mask = document.createElement("canvas"),
        n = coords.z < 10 ? 128 : 64;
      canvas.width = canvas.height = mask.width = mask.height = n;
      const ctx = canvas.getContext("2d"),
        c = mask.getContext("2d"),
        tiles = new Map(),
        base = L.point(coords.x * n, coords.y * n),
        z = coords.z + Math.log2(n / 256);
      const project = (p) =>
        L.CRS.EPSG3857.latLngToPoint(L.latLng(p), z).subtract(base);
      const pos = (x, y) => L.CRS.EPSG3857.pointToLatLng(base.add([x, y]), z);
      const xs = Array.from({ length: n }, (_, i) => pos(i + 0.5, 0).lng),
        ys = Array.from({ length: n }, (_, i) => pos(0, i + 0.5).lat);
      const keys = new Set();
      for (const lat of ys) for (const lng of xs) keys.add(cellKey(lat, lng));
      keys.delete(null);
      const tasks = [...keys].map(async (k) =>
        tiles.set(k, await loadGrid(meta, k)),
      );
      for (
        let x = Math.max(0, Math.floor((xs[0] + 180) / 20));
        x <= Math.min(17, Math.floor((xs.at(-1) + 180) / 20));
        x++
      )
        for (
          let y = Math.max(0, Math.floor((ys.at(-1) + 80) / 20));
          y <= Math.min(7, Math.floor((ys[0] + 80) / 20));
          y++
        ) {
          tasks.push(
            shore(x, y).then((rings) => {
              c.beginPath();
              for (const ring of rings) {
                ring.forEach(([u, v], i) => {
                  const p = project([
                    y * 20 - 80 + v / 1000,
                    x * 20 - 180 + u / 1000,
                  ]);
                  if (i) c.lineTo(p.x, p.y);
                  else c.moveTo(p.x, p.y);
                });
                c.closePath();
              }
              c.fill("evenodd");
            }),
          );
        }
      Promise.all(tasks)
        .then(() => {
          if (!canvas.isConnected) return;
          const image = ctx.createImageData(n, n);
          canvas.sky = {
            ctx,
            mask,
            xs,
            ys,
            tiles,
            image,
            pixels: new Uint32Array(image.data.buffer),
          };
          paint(canvas);
          active.add(canvas);
          done(null, canvas);
        })
        .catch((err) => {
          if (canvas.isConnected) {
            onFail();
            done(err, canvas);
          }
        });
      return canvas;
    }
  }
  const layer = new Layer({
    noWrap: true,
    keepBuffer: 0,
    updateWhenIdle: true,
  });
  layer.on("tileunload", ({ tile }) => active.delete(tile));
  return layer;
}
export function atlas(where, { select, moveStart, onFail, notice }) {
  const map = L.map("map", {
    minZoom: 8,
    maxZoom: 20,
    zoomSnap: 0.25,
    zoomDelta: 1,
    preferCanvas: true,
    zoomAnimation: false,
    fadeAnimation: false,
    markerZoomAnimation: false,
    attributionControl: false,
    zoomControl: false,
    worldCopyJump: true,
  }).setView(where, 9.5);
  const marker = (kind, p, drag) =>
    L.marker(p, {
      draggable: true,
      autoPan: true,
      keyboard: true,
      title:
        kind === "start"
          ? "Drag to move the starting point"
          : "Drag to inspect a different point",
      icon: L.divIcon({
        className: "pin " + kind,
        html: kind === "start" ? "<i></i>" : "<i></i>",
        iconSize: [24, 24],
        iconAnchor: kind === "start" ? [12, 12] : [12, 25],
      }),
    }).on("dragend", (e) => drag(coords(e.target.getLatLng())));
  const coords = (ll) => [ll.lat, ll.wrap().lng];
  const home = marker("start", where, moveStart).addTo(map),
    pin = marker("finish", where, select);
  const pane = map.createPane("annotation");
  pane.style.cssText = "z-index:450;pointer-events:none";
  const canvas = L.DomUtil.create("canvas", "labels", pane);
  const c = canvas.getContext("2d");
  let places = [],
    outline = null,
    sky = null,
    hasMoved = false;
  const project = ([lng, lat]) => map.project([lat, lng], 0);
  const draw = () => {
    const { x: w, y: h } = map.getSize(),
      scale = Math.min(2, devicePixelRatio);
    L.DomUtil.setPosition(canvas, map.containerPointToLayerPoint([0, 0]));
    canvas.width = w * scale;
    canvas.height = h * scale;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    c.scale(scale, scale);
    if (outline) {
      const s = 2 ** map.getZoom(),
        corner = map.getPixelBounds().min;
      const path = new Path2D();
      const box = L.bounds(corner.divideBy(s), corner.add([w, h]).divideBy(s));
      for (const { pts, bounds } of outline.rings)
        if (box.intersects(bounds)) {
          for (let i = 0; i < pts.length; i++) {
            const x = pts[i][0] * s - corner.x,
              y = pts[i][1] * s - corner.y;
            if (i) path.lineTo(x, y);
            else path.moveTo(x, y);
          }
          path.closePath();
        }
      const mask = new Path2D(path);
      mask.rect(0, 0, w, h);
      c.fillStyle = layers.satellite ? "rgba(3,9,25,.12)" : "rgba(3,9,25,.29)";
      c.fill(mask, "evenodd");
      c.lineJoin = "round";
      c.lineWidth = 2.4;
      c.strokeStyle = "rgba(12,11,25,.59)";
      c.stroke(path);
      c.lineWidth = 1.18;
      c.strokeStyle = "#ffd17b";
      c.stroke(path);
    }
    if (layers.roads || layers.satellite) return;
    const occupied = [
      [95, 62, 106, 85],
      [w - 30, 98, 37, 104],
      [w / 2, h - 54, 139, 32],
    ];
    const reserve = (x, y, s, d) => {
      if (
        occupied.some(
          ([u, v, t, b]) => Math.abs(x - u) < s + t && Math.abs(y - v) < d + b,
        )
      )
        return false;
      occupied.push([x, y, s, d]);
      return true;
    };
    for (const m of [home, pin])
      if (map.hasLayer(m)) {
        const { x, y } = map.latLngToContainerPoint(m.getLatLng());
        reserve(x, y - 6, 27, 25);
      }
    const bounds = map.getBounds(),
      z = map.getZoom();
    c.textAlign = "center";
    c.lineJoin = "round";
    c.lineWidth = 3.2;
    c.strokeStyle = "rgba(5,12,29,.78)";
    for (const [name, lat, lng, pop] of places) {
      if (!bounds.contains([lat, lng]) || (!pop && z < 10.75)) continue;
      const { x, y } = map.latLngToContainerPoint([lat, lng]);
      const big = pop >= 180000;
      c.font = (big ? "bold 13" : "550 11") + "px DM, sans-serif";
      const half = c.measureText(name).width / 2;
      if (
        x < half + 8 ||
        x > w - half - 8 ||
        y < 23 ||
        y > h - 22 ||
        !reserve(x, y, half + (z < 11 ? 26 : 14), z < 11 ? 28 : 22)
      )
        continue;
      c.fillStyle = big ? "#fff8e9" : "#f0ebfa";
      c.beginPath();
      c.arc(x, y, big ? 2.6 : 2, 0, Math.PI * 2);
      c.stroke();
      c.fill();
      c.strokeText(name, x, y - 7);
      c.fillText(name, x, y - 7);
    }
  };
  const layers = mapLayers(map, notice, draw);
  function fit() {
    if (!outline) return map.setView(home.getLatLng(), 9.5, { animate: false });
    map.fitBounds(outline.box, {
      paddingTopLeft: [28, 36],
      paddingBottomRight: [28, 92],
      maxZoom: 12,
      animate: false,
    });
    hasMoved = false;
  }
  map.on("moveend resize", draw);
  map.on("dragstart zoomstart", () => {
    hasMoved = true;
  });
  map.on("click", (e) => select(coords(e.latlng)));
  new ResizeObserver(() => map.invalidateSize({ pan: false })).observe(
    document.getElementById("map"),
  );
  L.control
    .scale({ position: "bottomleft", imperial: false, maxWidth: 72 })
    .addTo(map);
  return {
    map,
    home,
    pin,
    fit,
    retryRoads: layers.retryRoads,
    start(p) {
      home.setLatLng(p);
      map.setView(p, 9.5, { animate: false });
      hasMoved = false;
      draw();
    },
    focus(p) {
      if (p) {
        hasMoved = true;
        pin.setLatLng(p).addTo(map);
        map.panInside(p, {
          paddingTopLeft: [48, 68],
          paddingBottomRight: [45, 105],
          animate: false,
        });
      } else pin.remove();
      draw();
    },
    places(list) {
      places = list;
      draw();
    },
    sky(meta, t) {
      if (sky) sky.remove();
      sky = meta ? overlay(meta, onFail) : null;
      if (sky) {
        sky.set(t);
        sky.addTo(map);
      }
    },
    hour(t) {
      sky?.set(t);
    },
    outline(geo) {
      outline = null;
      if (geo) {
        const polys =
          geo.type === "Polygon" ? [geo.coordinates] : geo.coordinates;
        const box = L.latLngBounds([]),
          rings = [];
        for (const poly of polys)
          for (const ring of poly) {
            const bounds = L.bounds([]),
              pts = [];
            for (const coord of ring) {
              const p = project(coord);
              bounds.extend(p);
              box.extend([coord[1], coord[0]]);
              pts.push([p.x, p.y]);
            }
            rings.push({ bounds, pts });
          }
        outline = { box, rings, polys };
        if (!hasMoved) fit();
      }
      draw();
    },
    inside([lat, lng]) {
      return outline
        ? outline.polys.some(
            (rs) =>
              hit(lng, lat, rs[0]) &&
              !rs.slice(1).some((r) => hit(lng, lat, r)),
          )
        : null;
    },
  };
}
