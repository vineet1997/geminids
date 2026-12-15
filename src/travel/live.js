import "leaflet/dist/leaflet.css";
import { provider } from "../icons";
import "./style.css";
import "./live.css";
import lookup from "@photostructure/tz-lookup";
import { searchRoads, nearby } from "./roads.mjs";
import { paint } from "./skyline.js";
const $ = (id) => document.getElementById(id);
const shapes = {
  arrow: "M4 12h16m-7-7 7 7-7 7",
  back: "M20 12H4m7 7-7-7 7-7",
  close: "M6 6l12 12M6 18 18 6",
  info: "M12 8v.1M12 11v5M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  watch: "M12 6v6l4 2M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  fit: "M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6",
  down: "m6 9 6 6 6-6",
  up: "m6 15 6-6 6 6",
  pin: "M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6",
  save: "M6 21V4q0-1 1-1h10q1 0 1 1v17l-6-4z",
  check: "M4 12l5 5L20 6",
  share: "M12 15V2m-5 5 5-5 5 5M5 10H3v11h18V10h-2",
  map: "M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17M15 5v17",
  list: "M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5",
  car: "M4 11l2-6h12l2 6M3 11h18v7H3zm3 4h1m10 0h1M5 18v2m14-2v2",
  sky: "M10 2Q11 12 19 13 11 14 10 23 9 14 1 13 9 12 10 2ZM19 1v6m-3-3h6",
};
const icon = (k) =>
  '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' +
  shapes[k] +
  '"/></svg>';
const btn = (action, text, kind = "link") =>
  '<button class="' +
  kind +
  '" data-do="' +
  action +
  '"' +
  (kind === "close"
    ? ' aria-label="Close"'
    : kind === "info"
      ? ' aria-label="How we compare skies"'
      : "") +
  ">" +
  text +
  "</button>";
const cta = (a, t, i = "arrow") => btn(a, t + icon(i), "primary");
const fmt = (n) => (n == null ? "—" : n.toFixed(1));
function note(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  clearTimeout(timer);
  timer = setTimeout(() => $("toast").classList.remove("show"), 3600);
}
function show(title, body) {
  sheet.innerHTML =
    '<div class="heading"><h2 id="title">' +
    title +
    "</h2>" +
    btn("close", icon("close"), "close") +
    "</div>" +
    body;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}

import * as L from "leaflet";
import {
  prepareRoads,
  rankRegions,
  numberAreas,
  improves,
} from "./regions.mjs";
import { atlas, gradient, detail } from "./atlas.js";
import { localDate } from "../world.mjs";
import { loadGrid, cellKey, mapScore } from "../global-grid.mjs";
import { ephemeris } from "../model.ts";
import {
  minute,
  hour,
  distance,
  indexBoundary,
  slots,
  fresh,
  schedule,
  checkedPlan,
} from "./recommend.mjs";
import { approaches, fastRoadIndex, radius } from "./access.mjs";
const context = window.frameElement?.plannerContext;
const home = [context.origin.name, context.origin.lat, context.origin.lon],
  origin = home.slice(1),
  sheet = $("sheet"),
  content = $("content"),
  zone = context.origin.zone;
const zoneLabel =
  zone === "Asia/Kolkata" || zone === "Asia/Calcutta"
    ? "IST"
    : zone.replaceAll("_", " ");
const shift = () => {
  if (!point) return "";
  const z = lookup(point[1], point[2]);
  const opts = { hour: "numeric", minute: "2-digit", hour12: true };
  const there = localDate(z, at, opts);
  return there === clock(at)
    ? ""
    : " · At the area " + there + " (" + z.replaceAll("_", " ") + ")";
};
const day = (t) =>
  localDate(zone, t, { weekday: "short", day: "numeric", month: "short" });
const clock = (t) =>
  localDate(zone, t, { hour: "numeric", minute: "2-digit", hour12: true });
const stamp = (t) => day(t) + " · " + clock(t);
const duration = (n) => (n ? n + " min" : "Unknown");
const key = "geminids-area-v1";
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const safe = (p) =>
  Array.isArray(p) &&
  p.length === 3 &&
  typeof p[0] === "string" &&
  p.slice(1).every(Number.isFinite);
const same = (p, b) => p && b && p[1] === b[1] && p[2] === b[2];
let timer,
  view,
  sky,
  grid,
  sites = [],
  times = [],
  at,
  limit = 60,
  step = "explore",
  point,
  inside = false,
  busy = "",
  error = "",
  checked = null,
  report = null,
  manual = false,
  locked = false,
  seq = 0,
  saved = null,
  route = null,
  homeTime,
  checkedHour,
  conditions,
  here,
  there;
const bands = new Map(),
  roads = new WeakMap();
let regions,
  tripRequest,
  driveFailed = false;
const region = () =>
  report?.picks.find((a) => a.options.some((o) => same(o.p, point)));
const approach = () => region()?.options.find((o) => same(o.p, point));
const roadName = (o) =>
  o?.name ||
  {
    unclassified: "Minor road",
    residential: "Residential road",
    tertiary: "Local road",
    parking: "Mapped parking",
  }[o?.kind] ||
  "Your pin";
function areaName(p, places) {
  let nearest = null,
    km = 7;
  for (const a of [...places, ...sites]) {
    const d = distance(a, p);
    if (d < km && a[0].length < 22) {
      km = d;
      nearest = a[0];
    }
  }
  return nearest ? "Near " + nearest : null;
}
async function areas(result, network, shape) {
  const fast = fastRoadIndex(network),
    contains = indexBoundary(shape);
  const candidates = await Promise.all(
    result.picks.map(async (seed) => {
      let local;
      try {
        local = await nearby(seed.p);
        await conditions(local.rows.map(([, , [[x, y]]]) => ["", y, x]));
      } catch {
        result.partial = true;
        return null;
      }
      const { rows } = local;
      const close = fastRoadIndex({
        cells: [
          {
            parts: local.fast.map(([a, b]) => ({
              a,
              b,
              kind: "primary",
              length: distance(["", a[1], a[0]], ["", b[1], b[0]]),
            })),
          },
        ],
      });
      const options = approaches(
        seed,
        rows,
        q,
        result.time,
        contains,
        (p) => fast(p) || close(p),
      );
      for (const o of [...options]) {
        if (
          !improves(
            o.value,
            o.low,
            q(home, result.time),
            q(home, result.time + hour),
          ) ||
          !(await detail(sky.meta, result.time, o.p.slice(1)).catch(() => null))
        )
          options.splice(options.indexOf(o), 1);
      }
      if (!options.length) return null;
      const streets = rows
        .filter(
          ([kind, , path]) =>
            kind !== "parking" &&
            path.every(([x, y]) => distance(seed.p, ["", y, x]) <= radius),
        )
        .map(([, , path]) => path.map(([x, y]) => [y, x]));
      return {
        ...seed,
        streets,
        center: seed.p,
        options,
        p: options[0].p,
        label: areaName(seed.p, local.places),
      };
    }),
  );
  result.picks = numberAreas(candidates);
  return result;
}
function drawRegions() {
  if (!regions) return;
  regions.clearLayers();
  const active = region(),
    detail = view.map.getZoom() >= 11.25 || step === "place";
  const occupied = [];
  for (const a of [
    active,
    ...(report?.picks || []).filter((a) => a !== active),
  ].filter(Boolean)) {
    const selected = a === active,
      center = a.center.slice(1);
    const pick = () => {
      if (selected) inspect();
      else choose(a.p);
    };
    const tint = selected ? "#d7fabe" : "#91f0ed";
    L.circle(center, {
      radius: radius * 1000,
      pane: "stretches",
      weight: selected ? 2.5 : 1.8,
      fillOpacity: selected ? 0.23 : 0.1,
      color: tint,
      fillColor: selected ? "#a4ff9c" : "#5edbd8",
      dashArray: "6 5",
      interactive: false,
    }).addTo(regions);
    if (!detail || !selected) {
      const spot = view.map.latLngToContainerPoint(center);
      if (occupied.some((p) => Math.hypot(p.x - spot.x, p.y - spot.y) < 26))
        continue;
      occupied.push(spot);
      const label = String(a.id);
      L.marker(center, {
        title: "Area " + label + " · " + a.label,
        bubblingMouseEvents: false,
        icon: L.divIcon({
          className: "region-badge" + (selected ? " selected" : ""),
          iconSize: [24, 24],
          html: label,
        }),
      })
        .on("click", pick)
        .addTo(regions);
    } else {
      L.polyline(a.streets, {
        pane: "stretches",
        color: "#fff8db",
        opacity: 0.5,
        weight: 1.6,
        interactive: false,
      }).addTo(regions);
      for (const [i, o] of a.options.entries()) {
        const current = same(point, o.p),
          coords = o.p.slice(1);
        const pickRoad = () => {
          if (!busy) choose(o.p);
        };
        if (o.path.length > 1)
          L.polyline(
            o.path.map(([y, x]) => [y, x]),
            {
              pane: "stretches",
              weight: current ? 6 : 4,
              color: current ? "#d7fabe" : "#9df5ef",
              bubblingMouseEvents: false,
            },
          )
            .on("click", pickRoad)
            .addTo(regions);
        L.marker(coords, {
          title: roadName(o) + " · Estimate only",
          bubblingMouseEvents: false,
          icon: L.divIcon({
            className: "approach-dot" + (current ? " current" : ""),
            iconSize: [24, 24],
            html: String.fromCharCode(65 + i),
          }),
        })
          .on("click", pickRoad)
          .addTo(regions);
      }
    }
  }
}
function inspect() {
  const a = region();
  if (!a) return;
  view.map.setView(a.center.slice(1), view.map.getSize().x < 500 ? 12 : 12.75, {
    animate: false,
  });
  drawRegions();
}
try {
  const v = JSON.parse(localStorage.getItem(key));
  if (
    safe(v?.point) &&
    (v.area == null || typeof v.area === "string") &&
    !same(v.point, home) &&
    Math.abs(v.point[1]) <= 75 &&
    Math.abs(v.point[2]) <= 180 &&
    Number.isFinite(v.at) &&
    [30, 45, 60].includes(v.limit) &&
    distance(home, v.point) < 180
  )
    saved = v;
} catch {}
const homeScore = (p, t = at) =>
  same(p, home) ? context.checks.find((c) => c.at === t)?.low / 10 : NaN;
const q = (p, t = at) =>
  Number.isFinite(homeScore(p, t)) ? homeScore(p, t) : (grid?.(p, t) ?? NaN);
const available = () => sky && Date.now() - sky.oldest < 18 * hour;
const valid = () => checked && fresh(checked.at) && checked.minutes === limit;
const go = (next) => {
  sheet.close();
  step = next;
  context.screen(
    next === "plan"
      ? "region-saved"
      : next === "place"
        ? "region-trip"
        : "region-map",
  );
  document.body.dataset.step = next;
  render();
  window.scrollTo(0, 0);
  $("pane").scrollTop = 0;
};
async function ask(name, body) {
  const res = await fetch("/api/planner?path=/" + name, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Night": "1" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(58000),
  });
  if (!res.ok)
    throw Error(
      res.status === 429
        ? "Too many requests. Try again in a minute."
        : "Google could not complete this check.",
    );
  return res.json();
}
async function begin() {
  const id = ++seq;
  try {
    const snap = await (context.forecast || context.snapshot());
    context.forecast = null;
    const list = snap.directory.cities.map((c) => [
      c.name,
      c.lat,
      c.lon,
      c.pop,
    ]);
    if (id !== seq) return;
    sky = snap;
    if (!available()) throw Error("This forecast is too old.");
    times = slots(sky.meta, zone, context.at);
    if (times.length < 2) {
      context.ready();
      $("nav").innerHTML = btn("back", icon("back") + " Your sky");
      content.innerHTML =
        '<h1>Too little night left for a drive.</h1><p class="lead">We need two forecasts an hour apart to check a watch after the drive. There’s still time to look up close to home.</p>' +
        (context.nextNight ? cta("nextNight", "Explore the next night") : "") +
        btn("homePlan", "Back to your sky");
      return;
    }
    const seen = new Set();
    sites = list
      .filter((p) => {
        const k = p[1].toFixed(4) + "," + p[2].toFixed(4);
        if (seen.has(k) || distance(p, home) > 160) return false;
        seen.add(k);
        return true;
      })
      .map((p) => p.slice(0, 3));
    const models = new Map(),
      start = Date.parse(sky.meta.start),
      e = new Map(times.map((t) => [t, ephemeris(new Date(t))]));
    grid = (p, t) => {
      const tile = models.get(cellKey(p[1], p[2]));
      if (!tile || !e.has(t)) return NaN;
      return mapScore(tile, p[1], p[2], (t - start) / hour, e.get(t)) / 10;
    };
    conditions = async (rows) => {
      await Promise.all(
        [...new Set(rows.map((p) => cellKey(p[1], p[2])))].map(async (k) => {
          if (!models.has(k)) models.set(k, await loadGrid(snap.meta, k));
        }),
      );
    };
    await conditions([home]);
    const best = times
      .slice(0, -1)
      .reduce((a, t) =>
        Math.min(q(home, t), q(home, t + hour)) >
        Math.min(q(home, a), q(home, a + hour))
          ? t
          : a,
      );
    homeTime = best;
    at =
      times.includes(context.at) &&
      times.includes(context.at + hour) &&
      context.at > Date.now() + limit * minute
        ? context.at
        : best;
    locked =
      at === context.at &&
      times.includes(context.at + hour) &&
      at > Date.now() + limit * minute;
    here = await detail(snap.meta, at, origin);
    if (!here) throw Error("Missing land coverage");
    if (id === seq) {
      await scan({ fit: true });
      context.ready();
    }
  } catch (e) {
    sky = null;
    context.ready();
    $("nav").innerHTML = btn("homePlan", icon("back") + " Your sky");
    content.innerHTML =
      '<h1>Sky unavailable</h1><p class="lead">We couldn’t verify two upcoming hours of sky data here.</p>' +
      cta("towns", "Compare nearby towns") +
      btn("reload", "Try again");
  }
}
function setup() {
  if (view) return;
  view = atlas(origin, {
    select: ([y, x]) => {
      if (step === "plan" || step === "home") return;
      let near = null,
        d = 12;
      for (const p of sites) {
        let km = distance(p, ["", y, x]);
        if (km < d) {
          near = p;
          d = km;
        }
      }
      choose([near ? (d > 0.4 ? "Near " : "") + near[0] : "Dropped pin", y, x]);
    },
    moveStart: () => {},
    notice: note,
    onFail: () => note("A forecast tile could not load. Refresh to retry."),
  });
  view.map.createPane("stretches").style.zIndex = 465;
  regions = L.layerGroup().addTo(view.map);
  view.map.on("zoomend", drawRegions);
  view.home.dragging.disable();
  view.map.on("resize", () => {
    if (step === "explore" && valid()) {
      view.fit();
      if (point && !region()) view.focus(point.slice(1));
    }
  });
  view.home.getElement().title = home[0];
  view.home.bindTooltip(esc(home[0]), {
    permanent: true,
    direction: "top",
    offset: [0, -10],
  });
  view.places(sites.map((p) => [...p, 0]));
  view.sky(sky.meta, at);
  checkedHour = at;
  $("plus").onclick = () => view.map.zoomIn();
  $("minus").onclick = () => view.map.zoomOut();
  $("fit").onclick = () => {
    view.fit();
    if (point && !region()) view.focus(point.slice(1));
  };
  $("ramp").style.background = gradient;
}
function focus() {
  if (!view) return;
  drawRegions();
  view.pin.unbindTooltip();
  view.focus(region() ? null : point?.slice(1));
  if (region()) return;
  if (point) {
    const el = document.createElement("span");
    el.textContent = region() ? point[0] + " · " + fmt(q(point)) : point[0];
    view.pin.bindTooltip(el, {
      permanent: true,
      direction: "bottom",
      offset: [0, 2],
    });
  }
}
function panel() {
  const map = step === "explore" || (step === "place" && !same(point, home));
  $("atlas").hidden = !map;
  $("scene").hidden = map;
  if (map) {
    setup();
    view.map.invalidateSize({ animate: false });
    if (at !== checkedHour) {
      view.hour(at);
      checkedHour = at;
    }
    $("time").innerHTML = "Sky · " + clock(at) + icon("down");
  } else {
    const rural = step === "plan" && !same(point, home);
    $("sceneCopy").innerHTML =
      "<small>" +
      (rural ? "GEMINIDS · " + day(at).toUpperCase() : "GEMINIDS") +
      "</small><strong>" +
      esc(rural ? point[0] : home[0]) +
      "</strong>";
    paint($("skyline"), rural);
  }
}
function compareReason() {
  if (!there || !here) return "Check the forecast at this pin.";
  if (q(point) === 0)
    return "The forecast gives this area a zero. Try another hour before considering a drive.";
  const gain = q(point) - q(home);
  if (gain < 0.5)
    return gain < -0.2
      ? "The sky looks less promising here than at home."
      : "This looks much like home. You could save the drive.";
  const reasons = [
    [
      Math.max(0, here.cloud - there.cloud) / 20,
      "Less cloud here could open a clearer view.",
    ],
    [
      Math.max(0, here.aod - there.aod) * 3,
      "Less haze may help faint streaks stand out.",
    ],
    [
      Math.max(0, there.mag - here.mag),
      "Less city glow could reveal fainter streaks.",
    ],
  ].sort((a, b) => b[0] - a[0]);
  return (
    (reasons[0][0] > 0.03
      ? reasons[0][1]
      : "The combined forecast looks better here.") +
    (there.score < 3 ? " It’s still a difficult sky." : "")
  );
}
async function readPin(id) {
  const p = point;
  [here, there] = await Promise.all(
    [home, p].map((a) => detail(sky.meta, at, a.slice(1))),
  ).then((r) => (id === seq ? r : [here, there]));
  if (id !== seq) return;
  if (!here || !there)
    throw Error("There is no verified land forecast at this point.");
  inside = valid() ? view.inside(p.slice(1)) : null;
  focus();
}
async function scan({ force = false, fit = false } = {}) {
  const id = ++seq;
  route = null;
  report = null;
  there = null;
  error = "";
  if (!manual) point = null;
  const cached = bands.get(limit);
  checked = !force && cached && fresh(cached.at) ? cached : null;
  busy = checked
    ? "Comparing nearby skies…"
    : "Tracing " + limit + " minutes of driving…";
  go("explore");
  regions.clearLayers();
  view.focus(null);
  view.outline(null);
  try {
    if (!available())
      throw Error("The forecast has expired. Reload for a fresh forecast.");
    if (!checked) {
      context.progress?.("traffic");
      const current = await ask("outline", { from: origin, minutes: limit });
      bands.set(current.minutes, current);
      if (id !== seq) return;
      checked = current;
    }
    if (id !== seq) return;
    view.outline(checked.shape);
    context.progress?.("sky");
    if (fit) view.fit();
    if (!roads.has(checked)) {
      const band = checked;
      busy = "Looking for stretches with a better sky…";
      render();
      const data = await searchRoads(band.shape);
      if (id !== seq) return;
      roads.set(band, { ...prepareRoads(data), partial: data.partial });
    }
    const network = roads.get(checked);
    await conditions([
      ...network.cells.map((c) => c.p),
      ...(point ? [point] : []),
    ]);
    if (id !== seq) return;
    const result = rankRegions(
      network,
      home,
      q,
      times,
      locked ? at : null,
      limit,
    );
    result.partial = network.partial;
    if (result.time && result.picks.length) {
      result.picks = result.picks.filter((p) =>
        improves(p.now, p.q, q(home, result.time), q(home, result.time + hour)),
      );
      result.noGain = !result.picks.length;
    }
    busy = "Checking smaller roads near the best skies…";
    context.progress?.("access");
    render();
    const enriched = await areas(result, network, checked.shape);
    if (id !== seq) return;
    report = enriched;
    at = report.time ?? at;
    locked = true;
    if (!manual) point = report.picks[0]?.p || null;
    if (point) await readPin(id);
    else drawRegions();
  } catch (e) {
    if (id !== seq) return;
    error = checked
      ? "We couldn’t complete the road search. Tap a point or compare nearby towns."
      : "Google couldn’t trace a current drive boundary. Tap a point to compare skies or try nearby towns.";
    report = null;
  }
  if (id === seq) {
    busy = "";
    render();
  }
}
async function choose(p) {
  if (busy) return;
  if (distance(home, p) < 0.05)
    return note("That's your starting point. Try a different location.");
  sheet.close();
  manual = true;
  point = p;
  route = null;
  there = null;
  error = "";
  const id = ++seq;
  busy = "Reading this pin…";
  go("explore");
  try {
    await conditions([p]);
    if (id === seq) await readPin(id);
  } catch (e) {
    if (id === seq) error = "No sky data here. Choose another point.";
  }
  if (id === seq) {
    busy = "";
    render();
  }
}
function why() {
  show(
    "What’s behind this?",
    `<div class="notes"><p><b>Sky · ${stamp(at)} ${zoneLabel}</b><br>Verified forecast tiles for cloud, haze and visibility combined with light pollution, moonlight, twilight and shower height. The cloudier of NOAA GFS and ECMWF IFS is used. Oldest model run · ${stamp(sky.oldest)} ${zoneLabel}. A score measures conditions, not a probability or a meteor count.</p>
 ${there && step !== "home" ? "<p><b>" + esc(point[0]) + "</b><br>" + Math.round(there.cloud) + "% cloud · " + there.aod.toFixed(2) + " aerosol optical depth · " + there.mag.toFixed(1) + " mag/arcsec² sky brightness · " + Math.round(there.temp) + "°C</p>" : ""}
 <p><b>Gold line · ${valid() ? limit + " min at " + clock(checked.at) + " " + zoneLabel : "No current drive boundary"}</b><br>Google Isochrones uses traffic at lookup time from your start. The line may miss a reachable spot or include a slower one. You can check either side. It doesn’t predict the return.</p>
 ${report ? "<p><b>" + report.count.toLocaleString("en-IN") + " road cells inside the line</b><br>We clip mapped roads to Google’s current boundary and the roughly 1 km light grid. For the chosen sky time we rank segment midpoints by the weaker of two consecutive hourly scores. A strong kilometre of road starts a 2.5 km search for nearby mapped parking and local roads with similar conditions. We exclude known restrictions and keep samples away from mapped fast roads. The circles show areas to explore. A letter marks a reference for drive times only. Parking, access and safety need local confirmation.</p>" : ""}
 <p>Road geometry © <a class="osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>. Includes rural roads and major routes, but some smaller roads may be missing. Weather varies across large areas. The light grid is roughly 1 km. Neither shows every lamp, gate or place to park. Times use ${zoneLabel}. Map roads via OpenFreeMap. Access tags may be missing.</p></div>`,
  );
}
function slider() {
  return `<div class="slider"><div class="between"><label for="distance">${icon("car")} One-way drive time</label><output id="duration">${limit} min</output></div>
 <input id="distance" type="range" min="30" max="60" step="15" value="${limit}" style="--progress:${((limit - 30) * 100) / 30}%" aria-valuetext="${limit} minutes">
 <div class="ticks">${[30, 45, 60].map((n) => btn("limit" + n, n + " min", "tick")).join("")}</div></div>`;
}
function result() {
  if (busy)
    return '<p class="lead">' + busy + '</p><div class="spinner"></div>';
  if (error)
    return (
      '<p class="lead">' +
      esc(error) +
      "</p>" +
      cta("refresh", "Refresh map") +
      btn("towns", "Compare nearby towns") +
      btn("homePlan", "Watch from here")
    );
  if (!point && report?.noGain)
    return `<h1>No clearer sky on these roads.</h1><p class="lead">At ${clock(at)}, we couldn’t find a lasting improvement over home. Try another hour or tap anywhere to compare.</p>${cta("homePlan", "Watch from home")}${btn("hours", "Choose another hour")}${btn("towns", "Compare nearby towns")}`;
  if (!point)
    return `<h1>${report?.pairs.length ? "No suitable approach found." : "Try a later time."}</h1><p class="lead">${report?.pairs.length ? "We couldn’t pair a promising stretch with a nearby smaller road. Try a different drive time." : "Try a shorter drive or a later hour."} Tap anywhere to compare a point.</p>${btn("towns", "Compare nearby towns")}${btn("auto", "Find the best remaining hour")}${cta("homePlan", "Watch from here")}`;
  const [, y, x] = point,
    dir =
      (Math.atan2(
        (x - home[2]) * Math.cos((home[1] * Math.PI) / 180),
        y - home[1],
      ) *
        4) /
      Math.PI;
  const side = [
    "North",
    "Northeast",
    "East",
    "Southeast",
    "South",
    "Southwest",
    "West",
    "Northwest",
  ][(Math.round(dir) + 8) % 8];
  return `<div class="eyeline"><p class="kicker">${side} of ${esc(home[0])} · ${inside === null ? "Drive boundary unavailable" : inside ? "Inside" : "Outside"} ${inside === null ? "" : "the gold line"}</p>${btn("why", icon("info"), "info")}</div>
 <h1>${esc(region()?.label || point[0])}</h1><p class="lead">${compareReason()}</p>
 <button class="pair" data-do="why">${[home, point].map((p, i) => `<span><canvas id="compare${i}" aria-hidden="true"></canvas><span class="value">${fmt(q(p))}<small>/10</small></span><span class="place">${esc(p[0])}</span></span>`).join("")}</button>
 <div class="caption">Sky forecast · ${stamp(at)} ${zoneLabel}${shift()} · Illustrated</div>
 <div class="area-info">${region() ? btn("inspect", icon("map") + "Explore area " + region().id + " · " + region().options.length + " approach" + (region().options.length > 1 ? "es" : ""), "area-link") : "<b>Your map selection</b>"}
 <p>${inside === false ? "This approach may take longer than " + limit + " min. " : ""}${approach() ? "Drive to the area via " + String.fromCharCode(65 + region().options.indexOf(approach())) + ". " : "Area estimate only. "}${approach()?.kind === "parking" ? "Parking is mapped. Check night access and permission." : "Parking and access unverified."}</p></div>
 ${report?.partial ? '<p class="warn">Some roads could not be checked. These are partial results.</p>' : ""}
 ${btn("place", '<img src="/brands/maps.png" alt=""> Plan the trip ' + icon("arrow"), "primary plan-trip")}
 <p class="route-credit">${valid() ? "Google Maps · Traffic now, checked at " + clock(checked.at) : "Refresh for the current drive boundary."}</p>
 <div class="links">${btn("list", icon("list") + " Compare areas")}${btn("homePlan", "Watch from home")}</div>`;
}

function row(i, title, t, sub = "", value = null) {
  return `<li>${icon(i)}<div>${title}${sub ? "<small>" + sub + "</small>" : ""}</div><b>${value ?? (t ? clock(t) : "Unknown")}</b></li>`;
}
function itinerary() {
  if (same(point, home))
    return (
      "<ol>" +
      row(
        "watch",
        "Step outside",
        at - 20 * minute,
        "Find a spot shielded from lamps",
      ) +
      row("sky", "Watch the Geminids", at, "Until " + clock(at + 40 * minute)) +
      "</ol>"
    );
  if (!route)
    return busy
      ? ""
      : "<ol>" +
          row("sky", "Watch the Geminids", at, day(at) + " · 40 minutes") +
          "</ol>";
  const plan = checkedPlan(at, route);
  const drive = (n) => (n ? duration(n) + " drive" : "Drive time unavailable");
  // Keep the selected sky sample separate when arrival would be after it.
  if (plan.arrive > at) {
    return (
      "<ol>" +
      row("car", "Leave " + esc(home[0]), plan.leave, drive(plan.out)) +
      row("pin", "Reach the area", plan.arrive, "After your selected time") +
      row(
        "car",
        "Return drive",
        null,
        "Estimate at " + clock(route.depart),
        duration(plan.back),
      ) +
      "</ol>"
    );
  }
  return (
    "<ol>" +
    row(
      "car",
      "Suggested departure",
      plan.leave,
      plan.leave ? day(plan.leave) + " · " + drive(plan.out) : drive(plan.out),
    ) +
    row("pin", "Reach the area", plan.arrive) +
    row("sky", "Watch the Geminids", at, day(at) + " · 40 minutes") +
    row("car", "Head back", route.depart, drive(plan.back)) +
    row("check", "Back home", plan.returnAt) +
    "</ol>"
  );
}
function localTips() {
  const a = region(),
    access = approach();
  const advice =
    (access
      ? "Drive time uses approach " +
        String.fromCharCode(65 + a.options.indexOf(access)) +
        " as a reference. "
      : "This pin only estimates the drive. ") +
    "Confirm off-road parking and night access. Never stop on a highway or shoulder.";
  const skyTip =
    there?.cloud > 60
      ? "Cloud may block this window. Look for a clear opening before setting out."
      : there?.aod > 0.7
        ? "Haze can spread glare. Put a tree or wall between you and direct lights."
        : "Shield your eyes from lamps and headlights. Find a wide view and give your eyes 20 minutes to adjust.";
  return (
    '<div class="local-tips"><b>Finding a spot nearby</b><p>' +
    advice +
    " " +
    skyTip +
    "</p></div>"
  );
}
function travelTools() {
  const [, y, x] = point;
  const coords = y + "," + x;
  const params = new URLSearchParams({
    api: "1",
    destination: coords,
    travelmode: "driving",
  });
  const hotel = new URLSearchParams({ q: "Hotels near " + coords });
  const dy = 0.16,
    dx = dy / Math.cos((y * Math.PI) / 180);
  const homes = new URLSearchParams({
    search_by_map: "true",
    ne_lat: y + dy,
    ne_lng: Math.min(180, x + dx),
    sw_lat: y - dy,
    sw_lng: Math.max(-180, x - dx),
  });
  const link = (url, label, brand) =>
    '<a target="_blank" rel="noopener noreferrer" href="' +
    esc(url) +
    '">' +
    provider(brand) +
    " " +
    label +
    " ↗</a>";
  return (
    '<details class="trip-tools"><summary>Directions and stays nearby</summary><p>Check the approach, parking and night access before leaving. Confirm dates with your host.</p>' +
    (route
      ? "<p>Traffic estimates for " +
        clock(route.leave) +
        " out and " +
        clock(route.depart) +
        " back. Suggested departure allows about 20 minutes to settle in when possible.</p>"
      : "") +
    link(
      "https://www.google.com/maps/dir/?" + params,
      "Check directions in Google Maps",
      "maps",
    ) +
    link(
      "https://www.google.com/travel/hotels?" + hotel,
      "Search Google Hotels",
      "hotels",
    ) +
    link("https://www.airbnb.com/s/homes?" + homes, "Search Airbnb", "airbnb") +
    "</details>"
  );
}
function trip() {
  const stay = same(point, home),
    plan = route && checkedPlan(at, route),
    savedView = step === "plan";
  const failed = route ? !plan.complete : driveFailed;
  const warn =
    plan && !plan.complete
      ? "We couldn’t get " +
        (!plan.out && !plan.back
          ? "either drive estimate"
          : !plan.out
            ? "the outbound drive time"
            : "the return drive time") +
        "."
      : "";
  let action = "";
  if (savedView)
    action =
      cta("share", "Invite a friend", "share") +
      '<div class="links">' +
      (stay
        ? ""
        : '<a href="https://www.google.com/maps/search/?api=1&query=' +
          point[1] +
          "," +
          point[2] +
          '" target="_blank" rel="noopener">Explore area in Maps ↗</a>') +
      btn("download", "Offline notes") +
      btn("edit", "Review plan") +
      "</div>";
  else if (busy) action = "<p>" + busy + '</p><div class="spinner"></div>';
  else {
    action = cta("save", "Save this plan", "save");
    if (!stay && (failed || !route))
      action += btn(
        "check",
        failed ? "Retry drive estimates" : "Refresh drive estimates",
      );
  }
  return `<p class="kicker">${savedView ? icon("check") + " Saved on this device" : stay ? "At home" : "From " + esc(home[0])}</p>
 <h1>${stay ? "Your terrace watch" : esc(region()?.label || point[0])}</h1>
 <p class="lead">${stamp(at)} ${zoneLabel}${shift()} · ${fmt(q(point))}/10</p>
 ${!stay && route ? '<div class="route-credit">Drive estimates by <img src="/google-maps.svg" alt="Google Maps"></div>' : ""}
 ${itinerary()}
 ${warn ? '<p class="warn">' + warn + "</p>" : ""}
 ${error ? '<p class="warn">' + esc(savedView && driveFailed ? "Drive times are unavailable." : error) + "</p>" : ""}
 ${!stay ? localTips() : ""}
 ${action}
 ${!stay && !busy ? travelTools() : ""}
 ${!savedView && !busy ? '<div class="links">' + btn("hours", icon("watch") + " Change time") + (stay ? btn("explore", "Explore areas") : btn("list", "Other areas")) + "</div>" : ""}`;
}
function render() {
  panel();
  $("nav").innerHTML =
    (step === "home"
      ? "<span>Geminids 2026</span>"
      : btn(
          "back",
          icon("back") +
            (step === "place" && !same(point, home)
              ? "Compare skies"
              : "Your sky"),
        )) +
    (step === "explore"
      ? btn("refresh", "Refresh map ↻", "demo")
      : btn("why", "Forecast · " + day(at) + icon("info"), "demo"));
  content.innerHTML =
    step === "explore"
      ? slider() +
        '<div id="result">' +
        result() +
        "</div>" +
        (!busy
          ? '<div class="links">' +
            (saved ? btn("saved", "Open saved area") : "") +
            (!error && point ? btn("towns", "Compare nearby towns") : "") +
            "</div>"
          : "")
      : trip();
  if (step === "explore") {
    const input = $("distance");
    input.oninput = () => {
      input.style.setProperty(
        "--progress",
        ((input.value - 30) * 100) / 30 + "%",
      );
      $("duration").textContent = input.value + " min";
    };
    input.onchange = () => changeLimit(+input.value);
    if ($("compare0")) {
      paint($("compare0"), false, true);
      paint($("compare1"), there.mag > here.mag + 0.1, true);
    }
  }
}
function changeLimit(n) {
  if (n === limit) return;
  limit = n;
  scan({ fit: true });
}
function list() {
  show(
    "Compare areas",
    "<p>" +
      stamp(at) +
      " " +
      zoneLabel +
      " · Scores at each approach</p>" +
      (report?.picks || [])
        .map((a, i) =>
          btn(
            "pick" + i,
            "<span>" +
              a.p[0] +
              " · " +
              esc(a.label) +
              "<small>" +
              a.options.length +
              " local approach" +
              (a.options.length > 1 ? "es" : "") +
              " · " +
              (a.options[0].inside ? "Inside" : "Outside") +
              " the gold line</small></span><b>" +
              fmt(q(a.p)) +
              "</b>" +
              icon("arrow"),
            "row" + (region() === a ? " current" : ""),
          ),
        )
        .join("") +
      "<p>Each circle covers a 2.5 km radius. Check parking and access before going.</p>" +
      btn("auto", "Find the best area and hour", "secondary"),
  );
}
function compass(from, to) {
  const n = Math.round(
    (Math.atan2(
      (to[2] - from[2]) * Math.cos((home[1] * Math.PI) / 180),
      to[1] - from[1],
    ) *
      4) /
      Math.PI,
  );
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][(n + 8) % 8];
}
function showApproaches() {
  const a = region();
  if (!a) return;
  inspect();
  show(
    "Explore area " + a.id,
    "<p>" +
      esc(a.label) +
      " · " +
      clock(at) +
      " sky</p><p>Choose where to estimate the drive. These are map references. Check for permitted parking and night access nearby.</p>" +
      a.options
        .map((o, i) =>
          btn(
            "road" + i,
            "<span>" +
              String.fromCharCode(65 + i) +
              " · " +
              esc(roadName(o)) +
              "<small>" +
              o.d.toFixed(1) +
              " km " +
              compass(a.center, o.p) +
              " of centre · " +
              (o.inside ? "Inside" : "Outside") +
              " the gold line · " +
              (o.kind === "parking" ? "Parking mapped" : "Parking unknown") +
              (o.hours ? " · " + esc(o.hours) : "") +
              "</small></span><b>" +
              fmt(o.value) +
              "</b>" +
              icon("arrow"),
            "row" + (same(o.p, point) ? " current" : ""),
          ),
        )
        .join("") +
      "<p>After choosing, switch to Satellite to inspect the area. Gates, private land and current conditions may differ.</p>",
  );
}
function hours() {
  show(
    "When to watch",
    "<p>Sky forecast · " +
      zoneLabel +
      " · Conditions out of 10. The gold line always uses traffic at lookup time.</p>" +
      times
        .map((t, i) =>
          t > Date.now() && times.includes(t + hour)
            ? btn(
                "hour" + i,
                "<span>" +
                  stamp(t) +
                  "<small>Home · " +
                  fmt(q(home, t)) +
                  "</small></span><b>" +
                  (point && !same(point, home)
                    ? fmt(q(point, t)) + "/10"
                    : "") +
                  "</b>",
                "row" + (at === t ? " current" : ""),
              )
            : "",
        )
        .join(""),
  );
}
async function check() {
  if (busy || same(point, home) || !available()) return;
  const tripKey = JSON.stringify([point.slice(1), limit, at]);
  if (
    tripRequest?.key === tripKey &&
    fresh(tripRequest.value.at) &&
    tripRequest.value.leave > Date.now() + 10000 &&
    tripRequest.value.out &&
    tripRequest.value.back
  ) {
    driveFailed = false;
    route = tripRequest.value;
    render();
    return;
  }
  const id = ++seq;
  const timing = schedule(at, limit);
  const start = Date.now();
  if (at <= start) return hours();
  driveFailed = false;
  busy = "Checking both drives with Google…";
  route = null;
  error = "";
  render();
  try {
    const response = await ask("trip", {
      from: origin,
      to: point.slice(1),
      ...timing,
    });
    if (id !== seq) return;
    route = {
      ...response,
      leave: timing.leave ?? response.at,
      depart: timing.back,
    };
    tripRequest = { key: tripKey, value: route };
  } catch (e) {
    if (id === seq) {
      driveFailed = true;
      error = "Drive times are unavailable. You can still save this area.";
    }
  }
  if (id === seq) {
    busy = "";
    render();
  }
}
function invite() {
  const plan = route && checkedPlan(at, route);
  const trip = same(point, home)
    ? "from home"
    : region()
      ? region().label.startsWith("Near ")
        ? region().label.replace(/^Near /, "near ")
        : "in this area"
      : "at the spot we choose";
  return (
    "Want to catch the Geminids " +
    trip +
    "? Let’s watch on " +
    day(at) +
    " from " +
    clock(at) +
    " to " +
    clock(at + 40 * minute) +
    " " +
    zoneLabel +
    shift() +
    "." +
    (plan?.complete && plan.arrive <= at
      ? " We could leave around " +
        stamp(plan.leave) +
        " and be back around " +
        stamp(plan.returnAt) +
        ". Let’s confirm parking and access first."
      : "") +
    (region()
      ? "\nApproach for estimating the drive · https://www.google.com/maps/search/?api=1&query=" +
        point.slice(1).join(",") +
        "\nParking is unverified. Choose a permitted spot nearby, away from the highway."
      : "")
  );
}
function stop() {
  ++seq;
  busy = "";
  error = "";
  route = null;
  manual = false;
  locked = false;
  point = null;
  there = null;
  report = null;
}
const actions = {
  nextNight() {
    context.at = context.nextNight;
    context.nextNight = null;
    content.innerHTML = '<p class="lead">Reading the next observing night…</p>';
    begin();
  },
  explore() {
    stop();
    at = homeTime;
    scan({ fit: true });
  },
  refresh() {
    if (!available()) return context.close();
    view.retryRoads();
    scan({ force: true });
  },
  back() {
    if (step === "place" && !same(point, home)) {
      ++seq;
      busy = "";
      error = "";
      route = null;
      go("explore");
      view.fit();
      focus();
    } else {
      stop();
      at = homeTime;
      context.close();
    }
  },
  auto() {
    manual = false;
    locked = false;
    scan({ fit: true });
  },
  towns: () => context.close("towns"),
  homePlan: () => context.close("local"),
  place() {
    route = null;
    driveFailed = false;
    go("place");
    if (region()) inspect();
    else view.map.setView(point.slice(1), 12, { animate: false });
    focus();
    check();
  },
  save() {
    if (!available()) return context.close();
    if (at <= Date.now()) return hours();
    if (route && !fresh(route.at)) route = null;
    const plan = { at, point, limit, area: region()?.label };
    try {
      localStorage.setItem(key, JSON.stringify(plan));
      saved = plan;
    } catch {
      return note("Unable to save in this browser.");
    }
    go("plan");
  },
  async saved() {
    if (!times.includes(saved.at) || !times.includes(saved.at + hour))
      return show(
        "That watch has passed",
        "<p>" +
          esc(saved.area || saved.point[0]) +
          " · " +
          stamp(saved.at) +
          " " +
          zoneLabel +
          "</p>" +
          cta("explore", "Find a new window"),
      );
    stop();
    at = saved.at;
    limit = saved.limit;
    point = saved.area
      ? [saved.area, saved.point[1], saved.point[2]]
      : saved.point;
    if (same(point, home)) return go("plan");
    manual = locked = true;
    await scan({ fit: true });
    if (step === "explore" && !busy && !error && same(point, saved.point))
      note("Saved area restored. Plan the trip to update drive times.");
  },
  edit() {
    if (same(point, home)) return go("place");
    manual = locked = true;
    scan({ fit: true });
  },
  share() {
    show(
      "Invite a friend",
      "<p>Your start stays private. " +
        (region()
          ? "This shares the approach to the area."
          : "Your dropped pin is omitted.") +
        '</p><textarea id="message" aria-label="Invitation">' +
        esc(invite()) +
        "</textarea>" +
        cta("copy", "Copy invitation", "share"),
    );
  },
  download() {
    const text = [
      "Geminids · " + (region()?.label || point[0]),
      "Watch " +
        stamp(at) +
        " to " +
        clock(at + 40 * minute) +
        " " +
        zoneLabel +
        shift(),
      "Map reference only · https://www.google.com/maps/search/?api=1&query=" +
        point.slice(1).join(","),
      "Confirm permission, night access and off-road parking. Never stop on the highway or shoulder.",
      "Check both drives and the forecast before leaving. Allow 20 minutes away from headlights to adjust.",
    ].join("\n\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" }),
    );
    a.download = "Geminids-area.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  async copy() {
    try {
      await navigator.clipboard.writeText($("message").value);
      sheet.close();
      note("Invitation copied");
    } catch {
      $("message").focus();
      $("message").select();
    }
  },
  reload: () => location.reload(),
  close: () => sheet.close(),
  why,
  list,
  hours,
  inspect: showApproaches,
  check,
};
document.addEventListener("click", (e) => {
  const a = e.target.closest("button[data-do]")?.dataset.do;
  if (!a) return;
  if (a.startsWith("limit")) return changeLimit(+a.slice(5));
  if (a.startsWith("pick")) {
    view.fit();
    return choose(report.picks[+a.slice(4)].p);
  }
  if (a.startsWith("road")) return choose(region().options[+a.slice(4)].p);
  if (/^hour\d+$/.test(a)) {
    at = times[+a.slice(4)];
    locked = true;
    sheet.close();
    route = null;
    if (same(point, home)) return render();
    manual = manual || step === "place";
    return scan();
  }
  actions[a]?.();
});
$("fit").innerHTML = icon("fit");
$("time").onclick = () => {
  if (!busy) hours();
};
window.addEventListener("resize", () => {
  if (!$("scene").hidden)
    paint($("skyline"), step === "plan" && !same(point, home));
});
function expire() {
  if (!sky || !at || busy) return;
  if (step === "plan" && (!available() || at < Date.now())) {
    if (route) {
      route = null;
      error =
        "This plan is out of date. Check the forecast and travel times again.";
      render();
    }
    return;
  }
  if (!available() || (at < Date.now() && step !== "plan")) {
    if (step !== "plan") context.close();
    return;
  }
  if (checked && !valid()) {
    checked = null;
    report = null;
    inside = null;
    view.outline(null);
    regions.clearLayers();
    if (step === "explore") {
      error = "This traffic outline expired. Refresh for a current comparison.";
      render();
    }
  }
  if (route && !fresh(route.at) && (step === "place" || step === "plan")) {
    route = null;
    driveFailed = false;
    error = "Drive times are out of date.";
    render();
  }
}
setInterval(expire, 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) expire();
});
begin();
