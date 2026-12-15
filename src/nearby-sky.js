import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "./nearby-sky.css";
import { ephemeris } from "./model.ts";
import { roads } from "./map.ts";
import { distance } from "./nearby.ts";
import { get } from "./data.ts";
import { directoryWorld, localDate, mapsUrl } from "./world.mjs";
import { icon } from "./icons";
import { loadGrid, cellKey, pinHours } from "./global-grid.mjs";

import { markup, evidence } from "./sky-controls.js";
import {
  layers,
  rasterValue,
  inspect,
  measure,
  watchChoice,
} from "./sky-layers.mjs";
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

  ctx.fill("evenodd");
}

function skyLayer(meta, at, onError) {
  let key = "score",
    hour,
    e;
  const live = new Set();
  function paint(canvas) {
    const { frame, pixels, xs, ys, data, ctx, mask } = canvas.sky;
    const color = layers[key].color;
    for (let j = 0; j < ys.length; j++) {
      const lat = ys[j];
      for (let i = 0; i < xs.length; i++) {
        const lon = xs[i],
          tile = data.get(cellKey(lat, lon));
        if (tile)
          pixels[j * xs.length + i] = color(
            rasterValue(key, tile, lat, lon, hour, e),
          );
      }
    }
    ctx.putImageData(frame, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask, 0, 0);
  }
  class Sky extends L.GridLayer {
    show(nextKey, time) {
      const next = (time - Date.parse(meta.start)) / 3600000;
      if (key === nextKey && (next === hour || key === "sky")) return;
      key = nextKey;
      hour = next;
      e = ephemeris(new Date(time));
      for (const tile of live) paint(tile);
    }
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
      const mask = document.createElement("canvas");
      mask.width = mask.height = n;
      Promise.all([
        land(
          mask.getContext("2d"),
          L.latLngBounds(pos(0, 0), pos(n, n)),
          (lat, lon) =>
            L.CRS.EPSG3857.latLngToPoint(L.latLng(lat, lon), z).subtract(base),
        ),
        ...[...keys].map(async (k) => data.set(k, await loadGrid(meta, k))),
      ])
        .then(() => {
          if (!canvas.isConnected) return;
          const frame = ctx.createImageData(n, n);
          canvas.sky = {
            frame,
            pixels: new Uint32Array(frame.data.buffer),
            xs,
            ys,
            data,
            ctx,
            mask,
          };
          paint(canvas);
          live.add(canvas);
          done(undefined, canvas);
        })
        .catch((err) => {
          if (!canvas.isConnected) return;
          onError();
          done(err, canvas);
        });
      return canvas;
    }
  }
  const layer = new Sky({ keepBuffer: 0, updateWhenIdle: true });
  layer.on("tileunload", ({ tile }) => live.delete(tile));
  layer.show(key, at);
  return layer;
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
        (p.y < 80 && p.x < margin + 210) ||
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

export function openSky({ world, site, at, result }, plan) {
  const { meta, oldest } = world;
  const timeline = world.checks.filter((c) => c.at >= Date.now());
  let index = timeline.findIndex((c) => c.at === at);
  if (index < 0) return;
  const box = document.createElement("dialog");
  box.className = "near-sky";
  box.setAttribute("aria-label", "Explore the sky");
  box.innerHTML = markup;
  const q = (s) => box.querySelector(s);
  const picker = q(".sky-picker select"),
    track = q(".sky-track input"),
    play = q(".sky-play"),
    read = q(".sky-readout"),
    actions = q(".pin-actions"),
    bestButton = q(".pin-best"),
    planButton = q(".pin-plan"),
    why = q(".sky-why"),
    details = q("#sky-evidence"),
    google = q(".sky-google");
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
  const loading = "Loading sky data…";
  const layer = skyLayer(meta, at, () =>
    error("Part of this map couldn’t load. Close and retry."),
  );
  layer.once("loading", () => error(loading));
  layer.once("load", () => {
    if (q(".sky-error").textContent === loading) error("");
  });
  layer.addTo(map);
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

  const marker = (pos, cl) =>
    L.marker(pos, {
      interactive: false,
      keyboard: false,
      icon: L.divIcon({ className: cl, iconSize: [18, 18] }),
    }).addTo(map);
  const home = marker(origin, "sky-start");
  const towns = [];
  let pin,
    ticket = 0,
    playback,
    pending,
    expired = false;
  const base = { site, checks: world.checks, land: true };
  let selection = base;
  const wrap = (p) => [
    p.lat,
    p.lon + 360 * Math.round((map.getCenter().lng - p.lon) / 360),
  ];
  const time = () => timeline[index].at;
  const valid = () =>
    box.open && !expired && Date.now() - oldest <= 18 * 3600000;
  function pause() {
    clearInterval(playback);
    playback = undefined;
    play.setAttribute("aria-label", "Play forecast");
    play.innerHTML = icon("play");
    read.setAttribute("aria-live", "polite");
  }
  function update() {
    if (!valid()) return fresh();
    const now = Date.now(),
      at = time();
    if (at < now) return fresh();
    const key = picker.value,
      info = layers[key];
    const { site: target, checks, land: landPoint } = selection ?? base;
    const { current: c, best, planAt } = watchChoice(checks, at, now);
    const f = c && inspect(target, c);
    const stamp = clock(target.zone, at);
    track.value = index;
    track.setAttribute("aria-valuetext", stamp);
    q("time").textContent = stamp;
    q(".sky-prev").disabled = index <= +track.min;
    q(".sky-next").disabled = index >= +track.max;
    play.disabled = track.max === track.min;
    q(".sky-ramp i").style.background = info.gradient;
    q(".sky-ramp span").textContent = info.left;
    q(".sky-ramp span:last-child").textContent = info.right;
    q(".sky-help").textContent = info.help;
    layer.show(key, at);
    actions.hidden = google.hidden = true;
    if (!details.hidden) evidence(q, meta, target, selection && c, f);
    if (!selection) return;
    if (!c) {
      read.textContent = "Outside the shower dates here. Try another hour.";
      return;
    }
    const isHome = selection === base;
    const km = distance(site, target);
    const place = !landPoint
      ? "Possibly over water"
      : isHome || target.areaKey
        ? target.name
        : (km < 1 ? "Under 1" : Math.round(km)) + " km from " + site.name;
    const context =
      c.sun >= -12
        ? "Too light to watch"
        : c.radiant <= 0
          ? "Radiant below horizon"
          : c.label;
    read.innerHTML = `<strong>${score(c.low)}<small>/10</small></strong><div><b></b><p></p></div>`;
    q(".sky-readout b").textContent = place + " · " + context;
    q(".sky-readout p").textContent =
      key !== "score"
        ? info.name + " · " + measure(key, f[key])
        : !landPoint
          ? "Check the coastline before choosing a spot."
          : isHome
            ? "Tap the map to compare a spot at this hour."
            : site.name +
              " · " +
              measure("score", timeline[index].low) +
              " at the same instant";
    if (!isHome) {
      google.hidden = false;
      google.href = mapsUrl(target);
    }
    if (!landPoint || !planAt) return;
    actions.hidden = false;
    const canJump = best && timeline.some((row) => row.at === best.at);
    bestButton.hidden =
      !canJump || best.at === at || (c.ceiling > 0 && c.low === best.low);
    if (canJump) {
      bestButton.textContent =
        "Best · " +
        localDate(target.zone, best.at) +
        " · " +
        measure("score", best.low);
      bestButton.onclick = () =>
        seek(timeline.findIndex((row) => row.at === best.at));
    }
    const original = isHome && at === initial;
    planButton.textContent = original
      ? "Back to plan"
      : planAt === at
        ? "Plan this hour"
        : "Plan best hour";
    planButton.onclick = () => {
      if (!valid() || planAt < Date.now()) return fresh();
      box.close();
      if (original) return;
      plan(
        target.areaKey || isHome
          ? target
          : {
              lat: target.lat,
              lon: target.lon,
              name: "Map pin",
              private: true,
            },
        planAt,
      );
    };
  }
  const initial = at;
  function seek(next, auto = false) {
    if (!auto) pause();
    index = Math.max(+track.min, Math.min(+track.max, next));
    if (index === +track.max) pause();
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(update);
  }
  track.max = timeline.length - 1;
  track.oninput = () => seek(+track.value);
  q(".sky-prev").onclick = () => seek(index - 1);
  q(".sky-next").onclick = () => seek(index + 1);
  picker.onchange = () => seek(index);
  play.onclick = () => {
    if (playback) return pause();
    if (index === +track.max) seek(+track.min);
    read.setAttribute("aria-live", "off");
    play.setAttribute("aria-label", "Pause forecast");
    play.innerHTML =
      '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20"><path d="M7 4v12M13 4v12" stroke="currentColor" stroke-width="3"/></svg>';
    playback = setInterval(() => seek(index + 1, true), 1000);
  };
  why.onclick = () => {
    pause();
    details.hidden = !details.hidden;
    why.setAttribute("aria-expanded", String(!details.hidden));
    if (!details.hidden) {
      update();
      details.scrollTop = 0;
      details.focus({ preventScroll: true });
    }
  };

  async function select(pos, area) {
    if (!valid()) return fresh();
    pause();
    const task = ++ticket;
    const { lat, lng: lon } = pos.wrap(),
      key = cellKey(lat, lon);
    pin?.remove();
    pin = marker(pos, "sky-point");
    map.fire("pinchange");
    selection = null;
    update();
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
      const point = area ?? { lat, lon, name: "Map pin", private: true };
      const forecast = pinHours(point, meta, tile, area?.zone);
      if (area) forecast.site = { ...area, mag: forecast.site.mag };
      selection = { ...forecast, land: landPoint };
      update();
    } catch {
      if (task === ticket && valid()) {
        selection = null;
        read.textContent =
          "Couldn’t verify this point. Tap again or try another spot.";
      }
    }
  }
  function reset() {
    if (!valid()) return fresh();
    pause();
    ticket++;
    pin?.remove();
    pin = undefined;
    map.setView(origin, 9);
    map.fire("pinchange");
    selection = base;
    update();
  }
  q(".recenter").onclick = reset;
  q(".close-sky").onclick = () => box.close();
  map.on("click", (ev) => select(ev.latlng));
  q(".center-pin").onclick = () => select(map.getCenter());
  for (const { site: town } of result?.areas ?? []) {
    const tag = document.createElement("span");
    tag.textContent = town.name;
    const mark = L.marker(wrap(town), {
      title: town.name,
      alt: town.name,
      icon: L.divIcon({
        className: "sky-destination",
        html: tag,
        iconSize: [0, 0],
      }),
    }).addTo(map);
    mark.on("click", () => select(mark.getLatLng(), town));
    towns.push({ town, mark });
    const jump = document.createElement("button");
    jump.textContent = town.name;
    jump.onclick = () => {
      const pos = L.latLng(wrap(town));
      map.setView(pos, 9);
      select(pos, town);
    };
    q(".sky-towns").append(jump);
  }
  map.on("moveend", () => {
    home.setLatLng(wrap(site));
    for (const { town, mark } of towns) mark.setLatLng(wrap(town));
  });
  directoryWorld()
    .then(({ cities }) => {
      if (box.open)
        townNames(map, cities, () => [home, pin, ...towns.map((t) => t.mark)]);
    })
    .catch(() => error("City names unavailable."));
  const resize = new ResizeObserver(() => {
    map.invalidateSize({ animate: false });
    if (pin && map.hasLayer(pin)) {
      const { x, y } = map.latLngToContainerPoint(pin.getLatLng());
      const size = map.getSize();
      if (x < 18 || x > size.x - 18 || y < 74 || y > size.y - 75)
        map.panTo(pin.getLatLng(), { animate: false });
    }
  });
  resize.observe(q(".sky-map"));
  function fresh() {
    if (!box.open || expired) return;
    if (document.hidden) pause();
    const now = Date.now(),
      first = timeline.findIndex((c) => c.at >= now);
    if (!valid() || first < 0) {
      expired = true;
      pause();
      layer.remove();
      actions.hidden = google.hidden = details.hidden = why.hidden = true;
      for (const el of box.querySelectorAll(
        ".sky-time button,.sky-time input,.sky-picker select,.sky-actions button,.sky-towns button",
      ))
        el.disabled = true;
      read.textContent =
        "This forecast has expired. Go back for an updated outlook.";
      return;
    }
    if (result && now >= result.expires && towns.length) {
      for (const { mark } of towns) mark.remove();
      towns.length = 0;
      q(".sky-towns").replaceChildren();
    }
    if (+track.min !== first) {
      track.min = first;
      seek(Math.max(index, first));
    }
  }
  update();
  const timer = setInterval(fresh, 15000);
  document.addEventListener("visibilitychange", fresh);
  box.onclose = () => {
    pause();
    cancelAnimationFrame(pending);
    clearInterval(timer);
    document.removeEventListener("visibilitychange", fresh);
    resize.disconnect();
    map.remove();
    box.remove();
  };
}
