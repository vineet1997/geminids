import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./nearby-sky.css";
import { ephemeris } from "./model.ts";
import { roads } from "./map.ts";
import { distance } from "./nearby.ts";
import { get } from "./data.ts";
import { directoryWorld, localDate, mapsUrl } from "./world.mjs";
import { provider } from "./icons";
import { loadGrid, cellKey, mapScore, pinHours } from "./global-grid.mjs";

const palette = [
  [39, 35, 66],
  [76, 65, 126],
  [48, 102, 135],
  [24, 149, 138],
  [85, 204, 176],
  [224, 248, 160],
];
const colors = Array.from({ length: 101 }, (_, i) => {
  const k = Math.min(4, Math.floor(i / 20)),
    w = i / 20 - k;
  return [
    ...palette[k].map((v, j) => v * (1 - w) + palette[k + 1][j] * w),
    255,
  ];
});
const coasts = new Map();
function coast(x, y) {
  const key = x + "-" + y;
  if (!coasts.has(key))
    coasts.set(
      key,
      get("coast/" + key + ".json").catch((e) => {
        coasts.delete(key);
        throw e;
      }),
    );
  return coasts.get(key);
}
async function onLand(lat, lon) {
  const x = Math.min(17, Math.floor((lon + 180) / 20)),
    y = Math.floor((lat + 80) / 20);
  const u = (lon + 180 - x * 20) * 1000,
    v = (lat + 80 - y * 20) * 1000;
  let inside = false;
  for (const ring of await coast(x, y)) {
    for (let i = 1; i < ring.length; i++) {
      const [a, b] = ring[i - 1],
        [c, d] = ring[i];
      if (b > v !== d > v && u < a + ((c - a) * (v - b)) / (d - b))
        inside = !inside;
    }
  }
  return inside;
}
async function land(ctx, bounds, project) {
  const tasks = [];
  for (
    let x = Math.max(0, Math.floor((bounds.getWest() + 180) / 20));
    x <= Math.min(17, Math.floor((bounds.getEast() + 180) / 20));
    x++
  )
    for (
      let y = Math.max(0, Math.floor((bounds.getSouth() + 80) / 20));
      y <= Math.min(7, Math.floor((bounds.getNorth() + 80) / 20));
      y++
    ) {
      tasks.push(
        coast(x, y).then((rings) => {
          for (const ring of rings) {
            ring.forEach(([u, v], i) => {
              const p = project(
                y * 20 - 80 + v / 1000,
                x * 20 - 180 + u / 1000,
              );
              if (i) ctx.lineTo(p.x, p.y);
              else ctx.moveTo(p.x, p.y);
            });
            ctx.closePath();
          }
        }),
      );
    }
  await Promise.all(tasks);
  ctx.globalCompositeOperation = "destination-in";
  ctx.fill("evenodd");
}
function scoreLayer(meta, at, onError) {
  const e = ephemeris(new Date(at)),
    hour = (at - Date.parse(meta.start)) / 3600000;
  class Score extends L.GridLayer {
    createTile(coords, done) {
      const canvas = document.createElement("canvas");
      const n = coords.z <= 8 ? 128 : 64;
      canvas.width = canvas.height = n;
      const ctx = canvas.getContext("2d"),
        base = L.point(coords.x, coords.y).multiplyBy(n),
        z = coords.z + Math.log2(n / 256);
      const pos = (i, j) => L.CRS.EPSG3857.pointToLatLng(base.add([i, j]), z);
      const xs = Array.from({ length: n }, (_, i) => pos(i + 0.5, 0).lng);
      const ys = Array.from({ length: n }, (_, j) => pos(0, j + 0.5).lat);
      const keys = new Set();
      for (const lat of ys) for (const lon of xs) keys.add(cellKey(lat, lon));
      keys.delete(null);
      const data = new Map();
      Promise.all(
        [...keys].map(async (key) => data.set(key, await loadGrid(meta, key))),
      )
        .then(async () => {
          if (!canvas.isConnected) return;
          const frame = ctx.createImageData(n, n);
          for (const [j, lat] of ys.entries())
            for (const [i, lon] of xs.entries()) {
              const tile = data.get(cellKey(lat, lon));
              if (tile)
                frame.data.set(
                  colors[mapScore(tile, lat, lon, hour, e)],
                  4 * (j * n + i),
                );
            }
          ctx.putImageData(frame, 0, 0);
          await land(ctx, L.latLngBounds(pos(0, 0), pos(n, n)), (lat, lon) =>
            L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lon), z).subtract(base),
          );
          done(undefined, canvas);
        })
        .catch((err) => {
          onError();
          done(err, canvas);
        });
      return canvas;
    }
  }
  return new Score({ keepBuffer: 1, updateWhenIdle: true });
}

function townNames(map, cities, pins) {
  const group = L.layerGroup().addTo(map);
  function refresh() {
    group.clearLayers();
    const { x: w, y: h } = map.getSize(),
      { lat, lng: center } = map.getCenter();
    const markers = pins()
      .filter((pin) => pin && map.hasLayer(pin))
      .map((pin) => map.latLngToContainerPoint(pin.getLatLng()));
    const busy = [];
    for (const city of cities) {
      if (Math.abs(city.lat - lat) > 4) continue;
      const lon = city.lon + 360 * Math.round((center - city.lon) / 360);
      const pos = [city.lat, lon],
        p = map.latLngToContainerPoint(pos);
      const margin = Math.min(85, city.name.length * 4 + 8);
      const overlap = (y) =>
        markers.some(
          (m) => Math.abs(m.x - p.x) < margin + 12 && Math.abs(m.y - y) < 25,
        );
      const offset = overlap(p.y) ? (overlap(p.y - 32) ? 32 : -32) : 0;
      p.y += offset;
      if (
        overlap(p.y) ||
        p.x < margin ||
        p.y < 16 ||
        p.x > w - margin ||
        p.y > h - 20 ||
        (p.y > h - 88 && p.x < 300 + margin) ||
        (p.y < 96 && p.x > w - 60 - margin) ||
        busy.some((b) => Math.abs(b.x - p.x) < 115 && Math.abs(b.y - p.y) < 46)
      )
        continue;
      const label = document.createElement("span");
      label.textContent = city.name;
      L.marker(pos, {
        icon: L.divIcon({
          className: "sky-town",
          html: label,
          iconSize: [0, 0],
          iconAnchor: [0, -offset],
        }),
        keyboard: false,
        interactive: false,
        zIndexOffset: -2000,
      }).addTo(group);
      busy.push(p);
    }
  }
  map.on("moveend pinchange", refresh);
  refresh();
}
const score = (v) => (v / 10).toFixed(1);
const clock = (zone, at) =>
  localDate(zone, at, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "shortOffset",
  });
export function openSky({ world, site, at }, plan) {
  const { meta, oldest } = world;
  const start = world.checks.find((c) => c.at === at);
  if (!start) return;
  const box = document.createElement("dialog");
  box.className = "near-sky";
  box.setAttribute("aria-label", "Nearby viewing conditions");
  box.innerHTML = `<header><button class="close-sky" aria-label="Back to forecast" autofocus>←</button><div><h2>Nearby skies</h2><span></span></div>
 <div class="sky-ramp">Viewing score<div>0<i></i>10</div></div></header>
 <div class="sky-window"><div class="sky-map" role="region" aria-label="Viewing scores. Pan with the arrow keys and check the centre."></div>
 <div class="sky-actions"><button class="recenter">Recenter</button><button class="center-pin">Check centre</button><button class="streets" aria-pressed="false">Roads</button></div>
 <div class="sky-error" role="status"></div></div>
 <footer><div class="sky-readout" aria-live="polite"></div>
 <div class="pin-actions" hidden><button class="pin-plan primary">See best hours</button><a target="_blank" rel="noopener noreferrer">${provider("maps")}Google Maps ↗</a></div>
 <details><summary>About the map</summary><p>Brighter greens mean better viewing at the same instant. We use the lower of two cloud scores, with haze, visibility, sky glow, moonlight, twilight and shower height. Sky glow cells are about 1 km across. Weather samples are 0.25° apart. Pin clocks are approximate near borders.</p>
 <p>Check access and local conditions yourself. Coastlines are approximate. Turning on roads sends map areas to OpenFreeMap. The Google Maps link shares the selected coordinates with Google.</p>
 <p>NOAA · <a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">ECMWF</a> adapted © 2026 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://djlorenz.github.io/astronomy/lp/">Lorenz 2025</a> · <a href="https://www.naturalearthdata.com/">Natural Earth</a> · <a href="https://www.geonames.org/">GeoNames</a></p></details></footer>`;
  const q = (s) => box.querySelector(s);
  q("header span").textContent = clock(site.zone, at);
  document.body.append(box);
  box.showModal();
  const origin = [site.lat, site.lon];
  const map = L.map(q(".sky-map"), {
    minZoom: 8,
    maxZoom: 13,
    zoomControl: false,
    attributionControl: false,
    doubleClickZoom: false,
  }).setView(origin, 9);
  L.control.zoom({ position: "topright" }).addTo(map);
  L.control.scale({ imperial: false, position: "bottomright" }).addTo(map);
  const error = (text) => (q(".sky-error").textContent = text);
  const read = q(".sky-readout"),
    actions = q(".pin-actions");
  const output = (value, title, detail) => {
    read.innerHTML = `<strong>${score(value)}<small>/10</small></strong><div><b></b><p></p></div>`;
    q(".sky-readout b").textContent = title;
    q(".sky-readout p").textContent = detail;
  };
  const layer = scoreLayer(meta, at, () =>
    error("Part of this map couldn’t load. Close and retry."),
  ).addTo(map);
  map.createPane("roads").style.zIndex = 350;
  const streets = roads(() => error("Roads unavailable."), true);
  let credit;
  q(".streets").onclick = () => {
    const show = !map.hasLayer(streets);
    q(".streets").setAttribute("aria-pressed", String(show));
    if (show) {
      streets.addTo(map);
      credit = L.control
        .attribution({ position: "bottomleft", prefix: false })
        .addTo(map);
      credit.addAttribution(
        '<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://openmaptiles.org/">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright">OSM contributors</a>',
      );
    } else {
      streets.remove();
      credit.remove();
    }
  };
  directoryWorld()
    .then(({ cities }) => {
      if (box.open) townNames(map, cities, () => [home, pin]);
    })
    .catch(() => error("City names unavailable."));
  const marker = (pos, cl) =>
    L.marker(pos, {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: cl, iconSize: [18, 18] }),
    }).addTo(map);
  const home = marker(origin, "sky-start");
  let pin,
    ticket = 0;
  const valid = () =>
    box.open && Date.now() <= at && Date.now() - oldest <= 18 * 3600000;
  function reset() {
    if (!valid()) return fresh();
    ticket++;
    pin?.remove();
    actions.hidden = true;
    map.setView(origin, 9);
    map.fire("pinchange");
    output(start.low, site.name, "Tap the map to compare a spot at this hour.");
  }
  reset();
  q(".recenter").onclick = reset;
  q(".close-sky").onclick = () => box.close();
  map.on("moveend", () =>
    home.setLatLng([
      site.lat,
      site.lon + 360 * Math.round((map.getCenter().lng - site.lon) / 360),
    ]),
  );
  async function select(pos) {
    if (!valid()) return;
    const task = ++ticket;
    const { lat, lng: lon } = pos.wrap(),
      key = cellKey(lat, lon);
    pin?.remove();
    pin = marker(pos, "sky-point");
    map.fire("pinchange");
    actions.hidden = true;
    if (!key) {
      read.textContent =
        "Outside coverage. Choose a point from 65° S to below 75° N.";
      return;
    }
    read.textContent = "Checking this spot…";
    try {
      const [tile, landPoint] = await Promise.all([
        loadGrid(meta, key),
        onLand(lat, lon),
      ]);
      if (task !== ticket || !valid()) return;
      const point = { lat, lon, name: "Map pin", private: true };
      const { site: target, checks } = pinHours(point, meta, tile);
      const c = checks.find((r) => r.at === at);
      if (!c) {
        read.textContent = "Outside the local dates for this shower.";
        return;
      }
      const km = distance(site, point);
      output(
        c.low,
        landPoint
          ? `${km < 1 ? "Under 1" : Math.round(km)} km from ${site.name} (${score(start.low)}/10) · ${c.label}`
          : "This pin may be over water. Check the coastline.",
        `${clock(target.zone, at)} · Cloud ${Math.round(c.gfs)}% / ${Math.round(c.ifs)}% · Visibility ${c.vis.toFixed(1)} km · ${Math.round(c.temp)}°C`,
      );
      actions.hidden = false;
      q(".pin-plan").hidden = !landPoint;
      q(".pin-actions a").href = mapsUrl(point);
      q(".pin-plan").onclick = () => {
        if (!valid()) return;
        box.close();
        plan(point);
      };
    } catch {
      if (task === ticket && valid())
        read.textContent =
          "Couldn’t verify this point. Tap again or try another spot.";
    }
  }
  map.on("click", (ev) => select(ev.latlng));
  q(".center-pin").onclick = () => select(map.getCenter());
  const resize = new ResizeObserver(() => map.invalidateSize({ pan: false }));
  resize.observe(q(".sky-map"));
  function fresh() {
    if (valid()) return;
    if (!box.open) return;
    layer.remove();
    actions.hidden = true;
    read.textContent =
      "This forecast has expired. Go back to choose a current hour.";
  }
  const timer = setInterval(fresh, 15000);
  document.addEventListener("visibilitychange", fresh);
  box.onclose = () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", fresh);
    resize.disconnect();
    map.remove();
    box.remove();
  };
}
