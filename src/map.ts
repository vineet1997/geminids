import { icon as glyph, provider } from "./icons";
import L from "leaflet";
import { VectorTile } from "@mapbox/vector-tile";
import Pbf from "pbf";
import {
  clamp,
  compute,
  geometry,
  inside,
  layerInfo,
  palette,
  weatherAt,
  type Layer,
  type Weights,
} from "./model";
import {
  skyAt,
  hasSky,
  cell,
  requestSky,
  type Frame,
  type Land,
  type Place,
  type Stay,
} from "./data";

export function roads(onError: () => void, globalMap = false) {
  let source: Promise<string> | undefined;
  class Roads extends L.GridLayer {
    createTile(coords: L.Coords, done: L.DoneCallback) {
      const c = document.createElement("canvas");
      c.width = c.height = 512;
      const ctx = c.getContext("2d")!;
      source ??= fetch("https://tiles.openfreemap.org/planet")
        .then((r) => r.json())
        .then((data) => data.tiles[0]);
      source
        .then((template) => {
          if (!template.startsWith("https://tiles.openfreemap.org/"))
            throw Error("Bad tile source");
          return fetch(L.Util.template(template, coords));
        })
        .then(async (r) => {
          if (r.status === 204) return;
          if (!r.ok) throw Error("Road service");
          const layers = new VectorTile(
            new Pbf(new Uint8Array(await r.arrayBuffer())),
          ).layers;
          if (globalMap && layers.water) {
            ctx.fillStyle = "rgba(4,16,31,.88)";
            for (let j = 0; j < layers.water.length; j++) {
              const f = layers.water.feature(j);
              if (f.type !== 3) continue;
              const scale = 512 / f.extent;
              ctx.beginPath();
              for (const ring of f.loadGeometry()) {
                ring.forEach((p, i) =>
                  i === 0
                    ? ctx.moveTo(p.x * scale, p.y * scale)
                    : ctx.lineTo(p.x * scale, p.y * scale),
                );
                ctx.closePath();
              }
              ctx.fill("evenodd");
            }
          }
          const layer = layers.transportation;
          if (!layer) return;
          for (let n = 0; n < layer.length; n++) {
            const f = layer.feature(n),
              cls = String(f.properties.class);
            const major = /^(motorway|trunk|primary)$/.test(cls);
            if (
              f.type !== 2 ||
              (!major && !/^(secondary|tertiary|minor|service)$/.test(cls))
            )
              continue;
            const scale = 512 / f.extent;
            ctx.beginPath();
            for (const path of f.loadGeometry()) {
              path.forEach((p, i) =>
                i === 0
                  ? ctx.moveTo(p.x * scale, p.y * scale)
                  : ctx.lineTo(p.x * scale, p.y * scale),
              );
            }
            ctx.lineWidth = major ? 3 : 1.6;
            ctx.strokeStyle = "rgba(18,23,42,.6)";
            ctx.stroke();
            ctx.lineWidth = major ? 1.9 : 1;
            ctx.strokeStyle = major ? "#ffe6a6" : "#f2f6ff";
            ctx.stroke();
          }
        })
        .then(() => done(undefined, c))
        .catch((e) => {
          source = undefined;
          onError();
          done(e, c);
        });
      return c;
    }
  }
  return new Roads({
    pane: "roads",
    minZoom: 4,
    maxNativeZoom: 13,
    tileSize: 256,
    opacity: 0.85,
    noWrap: !globalMap,
    updateWhenIdle: true,
    keepBuffer: 1,
  });
}
export type Scene = {
  layer: Layer;
  hour: number;
  frame: Frame;
  weights: Weights;
  labels: boolean;
  hotels: boolean;
  airbnb: boolean;
};
export function makeMap(
  map: L.Map,
  land: Land,
  cities: Place[],
  hotels: Stay[],
  homes: Stay[],
  state: Scene,
  showGroup: (kind: string, group: Stay[], p: L.LatLng) => void,
  warn: () => void,
) {
  // Separate canvases keep text sharp without calculating one forecast per device pixel.
  const canvas = L.DomUtil.create(
    "canvas",
    "surface leaflet-zoom-hide",
    map.getPane("overlayPane"),
  );
  const text = L.DomUtil.create(
    "canvas",
    "surface leaflet-zoom-hide",
    map.getPane("labels"),
  );
  const groups = L.layerGroup().addTo(map);
  let serial = 0;
  const colors = Object.fromEntries(
    Object.keys(layerInfo).map((k) => [k, palette(k as Layer)]),
  );
  const polygons = land.map((ring) => ({
    ring,
    bounds: L.latLngBounds(ring.map(([x, y]) => [y, x] as L.LatLngTuple)),
  }));
  function render(fine = false) {
    const id = ++serial;
    const b = map.getBounds(),
      size = map.getSize(),
      z = map.getZoom();
    const refresh = !fine;
    if (!fine && z >= 8 && (state.layer === "sky" || state.layer === "score")) {
      const [left, bottom] = cell(b.getSouth(), b.getWest()),
        [right, top] = cell(b.getNorth(), b.getEast());
      const promises = [];
      for (let i = left; i <= right; i++)
        for (let j = bottom; j <= top; j++)
          if (!hasSky(i, j)) promises.push(requestSky(i, j));
      if (!promises.length) fine = true;
      else
        Promise.all(promises)
          .then(() => {
            if (serial === id) render(true);
          })
          .catch(warn);
    }
    const start = map.containerPointToLayerPoint([0, 0]);
    const res = Math.max(1, Math.sqrt((size.x * size.y) / 330000));
    const width = Math.ceil(size.x / res),
      height = Math.ceil(size.y / res);
    const { layer, frame, hour, weights } = state,
      ep = frame.astro[hour];
    const [, , lo, hi] = layerInfo[layer];
    const ctx = canvas.getContext("2d")!;
    canvas.width = width;
    canvas.height = height;
    const data = ctx.createImageData(width, height),
      pixels = new Uint32Array(data.data.buffer);
    const xs = Array.from(
      { length: width },
      (_, x) =>
        map.containerPointToLatLng([((x + 0.5) * size.x) / width, 0]).lng,
    );
    for (let j = 0; j < height; j++) {
      const y = map.containerPointToLatLng([
        0,
        ((j + 0.5) * size.y) / height,
      ]).lat;
      for (let i = 0; i < width; i++) {
        const x = xs[i];
        if (!inside(y, x)) continue;
        const value =
          layer === "score"
            ? compute(y, x, skyAt(y, x, fine), frame.weather, hour, ep, weights)
                .score
            : layer === "sky"
              ? skyAt(y, x, fine)
              : layer === "moon" || layer === "radiant"
                ? geometry(y, x, ep)[layer]
                : weatherAt(frame.weather, y, x, hour)[layer];
        pixels[j * width + i] =
          colors[layer][Math.round(clamp((value - lo) / (hi - lo)) * 255)];
      }
    }
    ctx.putImageData(data, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.beginPath();
    for (const { ring, bounds } of polygons) {
      if (!bounds.intersects(b)) continue;
      ring.forEach(([x, y], i) => {
        const p = map.latLngToContainerPoint([y, x]);
        if (i) ctx.lineTo((p.x * width) / size.x, (p.y * height) / size.y);
        else ctx.moveTo((p.x * width) / size.x, (p.y * height) / size.y);
      });
      ctx.closePath();
    }
    ctx.fill();
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#192b3f";
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    canvas.style.width = size.x + "px";
    canvas.style.height = size.y + "px";
    L.DomUtil.setPosition(canvas, start);
    if (refresh) drawLabels();
  }
  const priority = new Set([
    "Mumbai",
    "Delhi",
    "Hyderabad",
    "Chennai",
    "Bengaluru",
    "Kolkata",
    "Ahmedabad",
    "Jaipur",
    "Nagpur",
    "Kochi",
    "Guwahati",
    "Visakhapatnam",
    "Srinagar",
    "Lucknow",
    "Leh",
    "Thiruvananthapuram",
    "Bhubaneswar",
    "Kathmandu",
  ]);
  const rank = ([name, , , pop]: Place) =>
    Number(priority.has(name) && pop >= 150000) * 2e7 + pop;
  const labelCities = [...cities].sort((a, b) => rank(b) - rank(a));
  function drawLabels() {
    const b = map.getBounds(),
      size = map.getSize(),
      z = map.getZoom();
    const ctx = text.getContext("2d")!,
      scale = Math.min(2, window.devicePixelRatio || 1);
    text.width = size.x * scale;
    text.height = size.y * scale;
    text.style.width = size.x + "px";
    text.style.height = size.y + "px";
    L.DomUtil.setPosition(text, map.containerPointToLayerPoint([0, 0]));
    ctx.scale(scale, scale);
    const placed: number[][] = [];
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    if (state.labels) {
      for (const [city, lat, lon, pop] of labelCities) {
        const name = city === "Hyderabad" && lon < 70 ? "Hyderabad, PK" : city;
        if (
          !b.contains([lat, lon]) ||
          (z < 8 && pop < 370000 / Math.pow(3, z - 4))
        )
          continue;
        const { x, y } = map.latLngToContainerPoint([lat, lon]);
        const important = pop >= 3000000 || z > 9 || priority.has(name);
        ctx.font =
          (important ? "700 12px" : "600 11px") +
          ' "Source Sans 3", sans-serif';
        const w = ctx.measureText(name).width + 10;
        const left = [x, x - w].find(
          (a) =>
            a >= 0 &&
            a + w <= size.x &&
            !placed.some(
              ([l, r, t]) =>
                a < r + 7 &&
                a + w > l - 7 &&
                Math.abs(y - t) < (z < 6 ? 21 : 20),
            ),
        );
        if (left === undefined) continue;
        placed.push([left, left + w, y]);
        const labelX = left + (left === x ? 7 : 2);
        ctx.strokeStyle = "#081121bc";
        ctx.lineWidth = 3.2;
        ctx.fillStyle = important ? "#fff" : "#e4ebfa";
        ctx.strokeText(name, labelX, y);
        ctx.fillText(name, labelX, y);
        ctx.beginPath();
        ctx.arc(x, y, important ? 2.4 : 1.6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fill();
      }
    }
    groups.clearLayers();
    const draw = (items: Stay[], kind: string) => {
      const buckets = new Map<string, Stay[]>();
      for (const item of items) {
        const p = map.latLngToContainerPoint([item[1], item[2]]);
        if (p.x < 0 || p.y < 0 || p.x > size.x || p.y > size.y) continue;
        const key = Math.floor(p.x / 55) + "/" + Math.floor(p.y / 52);
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key)!.push(item);
      }
      buckets.forEach((group) => {
        const [, lat, lng] = group[0],
          count = group.length;
        const icon = L.divIcon({
          className: "stay " + kind,
          html:
            count > 1
              ? String(count)
              : kind === "hotel"
                ? glyph("bed-double", 17)
                : provider("airbnb"),
          iconSize: [28, 28],
          iconAnchor: [kind === "hotel" && state.airbnb ? 26 : 14, 14],
        });
        const marker = L.marker([lat, lng], {
          icon,
          title: count > 1 ? count + " " + kind + " listings" : group[0][0],
          alt: kind + " stays",
          riseOnHover: true,
        });
        marker.on("click", () => showGroup(kind, group, marker.getLatLng()));
        marker.addTo(groups);
      });
    };
    if (state.hotels) draw(hotels, "hotel");
    if (state.airbnb) draw(homes, "airbnb");
  }
  map.on("moveend", () => render());
  return { render, drawLabels };
}
