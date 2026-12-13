import "./style.css";
import { showScreen } from "./analytics";
import L from "leaflet";
import { icon, paint, provider, type Glyph } from "./icons";
import {
  compute,
  dates,
  defaults,
  fmt,
  hours,
  inside,
  layerInfo,
  rating,
  clamp,
  type Layer,
  type Weights,
} from "./model";
import {
  get,
  initSky,
  requestSky,
  skyAt,
  cell,
  forecast,
  homes,
  extra,
  type Land,
  type Stay,
  type Place,
  type Forecast,
} from "./data";
import { makeMap, roads, type Scene } from "./map";
import { guide } from "./science";
const $ = (id: string) => document.getElementById(id)!;
const main = document.querySelector("main")!,
  dialog = $("dialog") as HTMLDialogElement;
const keys = Object.keys(layerInfo) as Layer[];
const ico: Record<Layer, Glyph> = {
  score: "orbit",
  sky: "stars",
  cloud: "cloud",
  spread: "chart-no-axes-combined",
  aod: "cloud-fog",
  rh: "droplets",
  temp: "thermometer",
  vis: "eye",
  radiant: "sunset",
  moon: "moon",
};
const overlays = {
  labels: ["Place names", "map-pin"],
  roads: ["Roads", "route"],
  airbnb: ["Airbnb", "house"],
  hotels: ["Hotels", "bed-double"],
} as const;
type Overlay = keyof typeof overlays;
const small = () => window.innerWidth <= 940;
const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const link = (href: string, title: string) =>
  '<a class="entry" target="_blank" rel="noopener noreferrer" href="' +
  esc(href) +
  '">' +
  esc(title) +
  icon("arrow-up-right", 15) +
  "</a>";
const time = (v: string) =>
  new Date(v).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }) + " IST";
function modal(title: string, content: string) {
  $("title").textContent = title;
  $("content").innerHTML = content;
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}
$("close").onclick = () => dialog.close();
dialog.onclick = (e) => {
  if (e.target === dialog) {
    const b = dialog.getBoundingClientRect();
    if (
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    )
      dialog.close();
  }
};
let timer: number;
function toast(msg: string) {
  $("toast").textContent = msg;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = window.setTimeout(() => ($("toast").hidden = true), 4200);
}
const host = window.frameElement as
  | (Element & {
      initialMap?: string;
      selectedPoint?: {
        name: string;
        lat: number;
        lon: number;
        private: boolean;
        day: number;
        h?: number;
      };
    })
  | null;
const params = new URLSearchParams(host?.initialMap || location.hash.slice(1));
let privatePoint = params.get("private") === "1";
function num(key: string, min: number, max: number, def: number) {
  const s = params.get(key),
    v = Number(s);
  return s && Number.isFinite(v) && v >= min && v <= max ? v : def;
}
const coords = (p: L.LatLng) =>
  p.lat.toFixed(3) + "° N · " + p.lng.toFixed(3) + "° E";
const isCustom = (w: Weights) => Object.values(w).some((v) => v !== 1);
const weightsKeys = Object.keys(defaults) as (keyof Weights)[];
const asDate = (day: number) => "2026-12-" + day;
let point = L.latLng(num("lat", 5, 40, 28.614), num("lng", 65, 100, 77.209));
let name = params.has("lat") ? "Map point" : "New Delhi";
const marker = L.marker(point, {
  interactive: false,
  keyboard: false,
  icon: L.divIcon({
    className: "pin",
    html: "<div></div>",
    iconSize: [18, 18],
  }),
});
async function start() {
  const meta = await get<Forecast>("forecast.json");
  const day = Math.round(num("night", 12, 15, 14));
  const [frame, land, locations, hotels] = await Promise.all([
    forecast(meta.nights[day - 12]),
    get<Land>("land.json"),
    get<Place[]>("cities.json"),
    get<Stay[]>("hotels.json"),
    initSky(),
  ]);
  const cities = [...extra, ...locations].sort((a, b) => b[3] - a[3]);
  const active = params.get("layer") as Layer;
  const state: Scene = {
    layer: keys.includes(active) ? active : "score",
    frame,
    hour: Math.round(num("h", 0, 8, 5)),
    weights: { ...defaults },
    labels: params.get("labels") !== "0",
    airbnb: params.get("airbnb") === "1",
    hotels: params.get("hotels") === "1",
  };
  weightsKeys.forEach(
    (k) => (state.weights[k] = num(k + "Weight", 0.25, 2, 1)),
  );
  const map = L.map("map", {
    zoomControl: false,
    attributionControl: false,
    zoomSnap: 0.25,
    zoomDelta: 0.75,
    minZoom: 2.5,
    maxZoom: 14,
    zoomAnimation: false,
    markerZoomAnimation: false,
    maxBounds: [
      [-65, -20],
      [80, 185],
    ],
    maxBoundsViscosity: 0.9,
    worldCopyJump: false,
    preferCanvas: true,
  });
  map.createPane("roads").style.zIndex = "420";
  map.createPane("labels").style.zIndex = "440";
  map.getPane("labels")!.style.pointerEvents = "none";
  map.getPane("roads")!.style.pointerEvents = "none";
  function fit() {
    const pad = small() ? 0 : Math.min(235, window.innerWidth * 0.2);
    map.fitBounds(
      [
        [5.65, 66.75],
        [39.4, 98.5],
      ],
      {
        paddingTopLeft: [pad, small() ? 54 : 4],
        paddingBottomRight: [
          pad + (small() ? 0 : 54),
          Math.min(
            map.getSize().y * 0.34,
            small() && innerWidth <= 600 ? 192 : 212,
          ),
        ],
        animate: false,
      },
    );
  }
  if (params.has("z"))
    map.setView(
      [num("y", -65, 80, point.lat), num("x", -20, 185, point.lng)],
      num("z", 2.5, 14, 6),
    );
  else fit();
  marker.addTo(map);
  let lastWarn = 0;
  const roadLayer = roads(() => {
    if (Date.now() - lastWarn > 60000) {
      toast("Road tiles could not load. Other layers are still available.");
      lastWarn = Date.now();
    }
  });
  if (
    params.get("roads") === "1" &&
    confirm(
      "This map requests third-party road tiles for the displayed area. Load roads?",
    )
  )
    roadLayer.addTo(map);
  const view = makeMap(map, land, cities, hotels, homes, state, showGroup, () =>
    toast("Using the 4 km overview. Detailed sky tile unavailable."),
  );
  const nearest = (p: L.LatLng) =>
    cities.find(
      (c) => Math.abs(c[1] - p.lat) < 0.0006 && Math.abs(c[2] - p.lng) < 0.0006,
    );
  if (params.has("lat"))
    name = privatePoint ? "Selected point" : nearest(point)?.[0] || "Map point";
  let explicitHour = false;
  function syncPin() {
    if (!host) return;
    host.selectedPoint = {
      name,
      lat: point.lat,
      lon: point.lng,
      private: privatePoint || !nearest(point),
      day: state.frame.n.day,
      h: explicitHour ? state.hour : undefined,
    };
    host.dispatchEvent(new Event("pinchange"));
  }
  if (params.has("lat")) syncPin();
  window.addEventListener("hashchange", () => location.reload());
  let detailed = false;
  function showGroup(kind: string, group: Stay[], p: L.LatLng) {
    const home = kind === "airbnb",
      date = state.frame.n.day;
    const msg = home
      ? "Markers represent localities, never exact homes. Check access, lights and availability with each host."
      : "GeoNames directory entries can be outdated or misplaced. Verify each name and address. No availability is implied.";
    const links = group
      .map(([title, lat, lng, id]) =>
        link(
          home
            ? "https://www.airbnb.co.in/rooms/" +
                id +
                "?check_in=" +
                asDate(date) +
                "&check_out=" +
                asDate(date + 1) +
                "&adults=2"
            : "https://www.google.com/maps/search/?api=1&query=" +
                encodeURIComponent(title + " near " + lat + "," + lng),
          title,
        ),
      )
      .join("");
    modal(
      (home ? "Airbnb" : "Hotel") + " listings · " + group.length,
      "<p>" +
        msg +
        '</p><button id="focusGroup">Explore this area</button>' +
        `<h3 class="provider-title">${home ? provider("airbnb") + "Airbnb" : provider("maps") + "Google Maps"}</h3>` +
        links,
    );
    $("focusGroup").onclick = () => {
      dialog.close();
      select(
        p,
        home ? "Listing area" : "Hotel area",
        Math.min(14, map.getZoom() + 2),
      );
    };
  }
  function select(p: L.LatLng, label: string, z?: number) {
    if (!inside(p.lat, p.lng)) {
      toast("Select a point inside 5–40° N, 65–100° E.");
      return;
    }
    point = p;
    name = label;
    privatePoint = label === "My location";
    syncPin();
    marker.setLatLng(p);
    if (z) map.setView(p, z, { animate: false });
    main.classList.remove("noDetails", "showLayers");
    if (small()) main.classList.add("showDetails");
    updatePoint();
  }
  function updatePoint() {
    detailed = false;
    details();
    const ref = point;
    const [x, y] = cell(point.lat, point.lng);
    requestSky(x, y)
      .then(() => {
        if (point === ref) {
          detailed = true;
          details();
        }
      })
      .catch(() => toast("Point estimate uses the coarser sky overview."));
  }
  function details() {
    const { hour, weights, frame: f } = state;
    const sky = skyAt(point.lat, point.lng, detailed);
    const series = f.astro.map((e, i) =>
      compute(point.lat, point.lng, sky, f.weather, i, e, weights),
    );
    const now = series[hour],
      s = Math.round(now.score),
      label = rating(s);
    const best = series.reduce(
      (b, a, i) => (a.score > series[b].score ? i : b),
      0,
    );
    const tone = s >= 50 ? "#87eaca" : s >= 30 ? "#f6d58f" : "#ffab9d";
    $("context").textContent =
      f.n.day + (hour >= 4 ? 1 : 0) + " Dec · " + hours[hour] + " IST";
    $("place").textContent = name;
    $("coords").textContent = coords(point);
    $("summary").textContent = name + " · " + s + "/100";
    const cloudScore = (c: number) =>
      Math.round(
        now.terms.cloud > 0
          ? now.score * ((1 - c / 100) / now.terms.cloud) ** weights.cloud
          : 0,
      );
    const comparison =
      '<div class="comparison">Cloud forecast · GFS ' +
      Math.round(now.gfs) +
      "% / IFS " +
      Math.round(now.ifs) +
      "%" +
      (now.spread >= 10
        ? "<br>Score by cloud model · " +
          cloudScore(now.gfs) +
          " / " +
          cloudScore(now.ifs)
        : "") +
      "</div>";
    const rows = keys
      .slice(1)
      .map(
        (k) =>
          '<button class="row ' +
          (k === state.layer ? "active" : "") +
          '" data-layer="' +
          k +
          '">' +
          icon(ico[k]) +
          layerInfo[k][0] +
          "<strong>" +
          fmt(k, now[k]) +
          "</strong></button>",
      )
      .join("");
    const bars = series
      .map(
        (v, i) =>
          '<button title="' +
          hours[i] +
          " IST · " +
          Math.round(v.score) +
          '/100" aria-label="' +
          hours[i] +
          " score " +
          Math.round(v.score) +
          '" data-hour="' +
          i +
          '" class="' +
          (i === hour ? "on" : "") +
          '"><i style="height:' +
          v.score +
          '%"></i></button>',
      )
      .join("");
    $("reading").innerHTML =
      `<div class="score" style="--tone:${tone};--value:${s}"><div class="ring"><div>${s}<small>/ 100</small></div></div>
    <div><small>${isCustom(weights) ? "Custom" : "Viewing"} score</small><b>${label}</b><br><button class="explain" id="math">Score breakdown ↗</button></div></div>
    ${comparison}<div class="metrics">${rows}</div><div class="chart"><div class="spread"><strong>Hourly score</strong><span>${series[best].score < 0.5 ? "No clear window" : "Highest at " + hours[best]}</span></div><div class="bars">${bars}</div>
    <div class="spread"><span>20:30</span><span>00:30</span><span>04:30</span></div></div>`;
    paint($("reading"));
    $("math").onclick = () => science(true);
    $("reading")
      .querySelectorAll<HTMLButtonElement>("[data-layer]")
      .forEach((b) => (b.onclick = () => layer(b.dataset.layer as Layer)));
    $("reading")
      .querySelectorAll<HTMLButtonElement>("[data-hour]")
      .forEach((b) => (b.onclick = () => setHour(Number(b.dataset.hour))));
  }
  function layer(k: Layer) {
    state.layer = k;
    if (small()) main.classList.remove("showLayers", "showDetails");
    updateLayer();
    details();
    view.render();
  }
  function updateLayer() {
    const [title, unit, lo, hi, ramp, a, b] = layerInfo[state.layer];
    $("current").textContent = title;
    $("list")
      .querySelectorAll("button")
      .forEach((el) =>
        el.setAttribute("aria-pressed", String(el.dataset.key === state.layer)),
      );
    const label =
      state.layer === "score" && isCustom(state.weights)
        ? "Custom score"
        : state.layer === "sky"
          ? "Sky darkness · Light pollution"
          : title;
    $("legend").innerHTML =
      `<div class="spread"><b>${label}</b><span>${state.layer === "score" ? "0–100" : unit.trim()}</span></div><div class="ramp" style="background:linear-gradient(90deg,${ramp.map((c) => "#" + c).join(",")})"></div><div class="spread"><span>${a} · ${lo}${state.layer === "moon" ? " or less" : ""}</span><span>${hi}${state.layer === "aod" || state.layer === "vis" || state.layer === "temp" || state.layer === "moon" ? "+" : ""} · ${b}</span></div>`;
  }
  function overlayButtons() {
    $("osm").hidden = !map.hasLayer(roadLayer);
    for (const k of Object.keys(overlays) as Overlay[]) {
      const pressed = k === "roads" ? map.hasLayer(roadLayer) : state[k];
      $("o-" + k).setAttribute("aria-pressed", String(pressed));
    }
  }
  function updateTime() {
    const {
      hour,
      frame: { n },
    } = state;
    $("hours")
      .querySelectorAll("button")
      .forEach((b, i) => b.classList.toggle("on", i === hour));
    $("dates")
      .querySelectorAll("button")
      .forEach((b, i) => b.classList.toggle("on", i === n.day - 12));
    ($("back") as HTMLButtonElement).disabled = hour === 0;
    ($("next") as HTMLButtonElement).disabled = hour === 8;
    const age =
      (Date.now() - Math.min(...[n.gfs, n.ifs, n.aod].map(Date.parse))) / 36e5;
    const old = Date.now() > Date.UTC(2026, 11, n.day, 23);
    $("stamp").textContent =
      (old ? "Archived · " : age > 18 ? "Older run · " : "") +
      "NOAA + ECMWF · " +
      time(n.gfs) +
      " GFS · Sources";
    $("activeTime").textContent =
      n.day + (hour >= 4 ? 1 : 0) + " Dec · " + hours[hour] + " IST";
  }
  function setHour(h: number) {
    state.hour = clamp(h, 0, 8);
    explicitHour = true;
    if (host?.selectedPoint) syncPin();
    updateTime();
    details();
    view.render();
  }
  let serial = 0;
  async function setNight(i: number) {
    const v = ++serial;
    $("time").setAttribute("aria-busy", "true");
    try {
      const f = await forecast(meta.nights[i]);
      if (serial !== v) return;
      state.frame = f;
      setHour(state.hour);
    } catch {
      toast("That forecast failed to load. The previous night is still shown.");
    } finally {
      if (serial === v) $("time").removeAttribute("aria-busy");
    }
  }
  function science(showMath = false) {
    const { hour, frame: f, weights: w } = state;
    const value = compute(
      point.lat,
      point.lng,
      skyAt(point.lat, point.lng, detailed),
      f.weather,
      hour,
      f.astro[hour],
      w,
    );
    modal(
      showMath ? "Your viewing score" : "How this map works",
      guide(name, value, w, f.n, meta, detailed, showMath),
    );
    const bind = () => {
      for (const k of weightsKeys) {
        const el = $("w-" + k) as HTMLInputElement;
        el.oninput = () => {
          $("v-" + k).textContent = (+el.value).toFixed(2) + "×";
        };
      }
    };
    bind();
    $("apply").onclick = () => {
      for (const k of weightsKeys)
        w[k] = Number(($("w-" + k) as HTMLInputElement).value);
      dialog.close();
      layer("score");
      toast(
        isCustom(w)
          ? "Custom sensitivities applied"
          : "Reference model restored",
      );
    };
    $("reset").onclick = () => {
      for (const k of weightsKeys) {
        ($("w-" + k) as HTMLInputElement).value = "1";
        $("v-" + k).textContent = "1.00×";
      }
    };
  }

  $("list").innerHTML = keys
    .map(
      (k) =>
        '<button data-key="' +
        k +
        '">' +
        icon(ico[k]) +
        (k === "sky" ? "Light pollution" : layerInfo[k][0]) +
        "</button>",
    )
    .join("");
  $("list")
    .querySelectorAll("button")
    .forEach((b) => (b.onclick = () => layer(b.dataset.key as Layer)));
  for (const k of Object.keys(overlays) as Overlay[]) {
    const b = document.createElement("button");
    b.id = "o-" + k;
    b.innerHTML =
      (k === "airbnb" ? provider("airbnb") : icon(overlays[k][1])) +
      overlays[k][0];
    b.onclick = () => {
      if (k === "roads") {
        if (map.hasLayer(roadLayer)) roadLayer.remove();
        else {
          if (
            !confirm(
              "Roads load third-party map tiles. The provider can see the area you view. Continue?",
            )
          )
            return;
          roadLayer.addTo(map);
        }
      } else {
        state[k] = !state[k];
        if (state[k] && k === "airbnb")
          toast(homes.length + " curated listings · approximate areas only");
        if (state[k] && k === "hotels")
          toast("Hotel directory · zoom in to separate nearby listings");
        view.drawLabels();
      }
      overlayButtons();
    };
    $("overlays").append(b);
  }
  hours.forEach((h, i) => {
    const b = document.createElement("button");
    b.textContent = h;
    b.onclick = () => setHour(i);
    $("hours").append(b);
  });
  dates.forEach((d, i) => {
    const b = document.createElement("button");
    b.textContent = d + "–" + (13 + i);
    b.title = d + " Dec → " + (13 + i) + " Dec 2026";
    b.onclick = () => setNight(i);
    $("dates").append(b);
  });
  $("plus").onclick = () => map.zoomIn();
  $("minus").onclick = () => map.zoomOut();
  $("home").onclick = fit;
  $("back").onclick = () => setHour(state.hour - 1);
  $("next").onclick = () => setHour(state.hour + 1);
  $("locate").onclick = () => {
    if (
      !confirm(
        "Use your location for the sky map? Your device calculates the result. Tile providers can see the area you load.",
      )
    )
      return;
    return navigator.geolocation
      ? navigator.geolocation.getCurrentPosition(
          (p) =>
            select(
              L.latLng(p.coords.latitude, p.coords.longitude),
              "My location",
              9,
            ),
          () =>
            toast("Location unavailable. Try a town or coordinates instead."),
          { timeout: 10000 },
        )
      : toast("Location is unavailable. Search by town instead.");
  };
  $("hideLayers").onclick = () => {
    main.classList.remove("showLayers");
    main.classList.add("noLayers");
  };
  $("hideDetails").onclick = () => {
    main.classList.remove("showDetails");
    main.classList.add("noDetails");
  };
  $("openLayers").onclick = () => {
    main.classList.remove("noLayers", "showDetails");
    main.classList.add("showLayers");
  };
  $("openDetails").onclick = () => {
    main.classList.remove("noDetails", "showLayers");
    main.classList.add("showDetails");
  };
  $("stamp").onclick = $("method").onclick = () => science();
  $("method").setAttribute("aria-label", "How it works");
  $("share").setAttribute("aria-label", "Share map");
  $("share").onclick = async () => {
    if (privatePoint)
      return toast("Your location is private. Choose a town to share a map.");
    if (
      !confirm(
        "Copy a link containing the selected coordinates and map centre?",
      )
    )
      return;
    const c = map.getCenter();
    const p = new URLSearchParams({
      lat: point.lat.toFixed(4),
      lng: point.lng.toFixed(4),
      night: String(state.frame.n.day),
      h: String(state.hour),
      x: c.lng.toFixed(4),
      y: c.lat.toFixed(4),
      z: String(map.getZoom()),
      layer: state.layer,
    });
    for (const k of weightsKeys)
      if (state.weights[k] !== 1) p.set(k + "Weight", String(state.weights[k]));
    for (const k of Object.keys(overlays) as Overlay[])
      p.set(k, $("o-" + k).getAttribute("aria-pressed") === "true" ? "1" : "0");
    const url = location.origin + location.pathname + "#" + p;
    try {
      await navigator.clipboard.writeText(url);
      toast("Copied map link including selected coordinates");
    } catch {
      modal(
        "Share this map",
        "<p>Copy this link, including the selected point.</p><p>" +
          esc(url) +
          "</p>",
      );
    }
  };
  $("stays").onclick = () => {
    const n = state.frame.n.day;
    const near = (items: Stay[]) =>
      items
        .map((s) => ({ s, d: point.distanceTo(L.latLng(s[1], s[2])) / 1000 }))
        .filter((o) => o.d < 100)
        .sort((a, b) => a.d - b.d)
        .slice(0, 6);
    const a = near(homes),
      h = near(hotels);
    const precision = privatePoint ? 1 : 3;
    const query =
      point.lat.toFixed(precision) + "," + point.lng.toFixed(precision);
    modal(
      "Stays near " + name,
      `<p>Distances are approximate straight lines. Confirm access, outdoor hours and local lighting. These links do not verify availability or safety.</p>
   ${privatePoint ? "<p>External area searches use approximate coordinates rounded to 0.1°.</p>" : ""}
   <h3 class="provider-title">${provider("airbnb")}Airbnb · sample listings</h3><small>Town centres only · ${n}–${n + 1} Dec · 2 adults</small>
   ${a.map(({ s, d }) => link("https://www.airbnb.co.in/rooms/" + s[3] + "?check_in=" + asDate(n) + "&check_out=" + asDate(n + 1) + "&adults=2", s[0] + " · ~" + Math.round(d) + " km")).join("") || "<p>No curated homes within 100 km.</p>"}
   ${link("https://www.airbnb.co.in/s/homes?query=" + encodeURIComponent(privatePoint || ["Map point", "My location", "Hotel area", "Listing area"].includes(name) ? query : name) + "&checkin=" + asDate(n) + "&checkout=" + asDate(n + 1) + "&adults=2", "Search Airbnb for this area")}
   <h3 class="provider-title">${provider("maps")}Hotel searches on Google Maps</h3><small>GeoNames points may be misplaced or outdated.</small>
   ${h.map(({ s, d }) => link("https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(s[0] + " near " + s[1] + "," + s[2]), s[0] + " · ~" + Math.round(d) + " km")).join("") || "<p>No directory entries within 100 km.</p>"}
   ${link("https://www.google.com/maps/search/hotels/@" + query + ",12z", "Search hotels on Google Maps")}`,
    );
  };
  const input = $("query") as HTMLInputElement,
    hits = $("hits");
  if (innerWidth < 600) input.placeholder = "Find a place";
  const aliases: Record<string, string> = {
    bangalore: "bengaluru",
    gurgaon: "gurugram",
    bombay: "mumbai",
    calcutta: "kolkata",
    madras: "chennai",
    pondicherry: "puducherry",
    benaras: "varanasi",
    banaras: "varanasi",
  };
  function search() {
    const text = input.value.trim().toLowerCase(),
      q = aliases[text] || text;
    hits.hidden = !text;
    hits.replaceChildren();
    if (!q) return;
    const pair = q.split(/[,\s]+/).map(Number);
    const results: Place[] =
      pair.length === 2 && inside(pair[0], pair[1])
        ? [["Map point", pair[0], pair[1], 0]]
        : [
            ...cities.filter((c) => c[0].toLowerCase() === q),
            ...cities.filter((c) => c[0].toLowerCase().startsWith(q)),
            ...cities.filter((c) => c[0].toLowerCase().includes(q)),
          ];
    const used = new Set<string>();
    for (const [n, lat, lon] of results) {
      const code = lat.toFixed(2) + ", " + lon.toFixed(2);
      if (used.has(code)) continue;
      used.add(code);
      const b = document.createElement("button");
      b.innerHTML = esc(n) + "<small>" + code + "</small>";
      b.onclick = () => {
        input.value = "";
        hits.hidden = true;
        input.blur();
        select(L.latLng(lat, lon), n, 8.5);
      };
      hits.append(b);
      if (used.size >= 7) break;
    }
    if (!used.size)
      hits.innerHTML =
        "<p>Try a nearby town or coordinates such as 27.81, 76.76.</p>";
  }
  input.oninput = input.onfocus = search;
  input.onkeydown = (e) => {
    if (e.key === "Enter") hits.querySelector("button")?.click();
    if (e.key === "Escape") hits.hidden = true;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      hits.querySelector("button")?.focus();
    }
  };
  document.addEventListener("click", (e) => {
    if (!(e.target as HTMLElement).closest(".search")) hits.hidden = true;
  });
  map.on("click", (e: L.LeafletMouseEvent) => {
    if (
      small() &&
      (main.classList.contains("showLayers") ||
        main.classList.contains("showDetails"))
    ) {
      main.classList.remove("showLayers", "showDetails");
      return;
    }
    const p = e.latlng;
    select(p, nearest(p)?.[0] || "Map point");
  });
  paint();
  updatePoint();
  updateLayer();
  updateTime();
  overlayButtons();
  view.render();
  document.fonts.ready.then(() => view.drawLabels());
  $("loading").hidden = true;
}
showScreen("atlas");
start().catch((e) => {
  console.error(e);
  $("loading").innerHTML =
    'Sky data failed to load.<button class="accent" onclick="location.reload()">Try again</button>';
});
