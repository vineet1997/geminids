import "./night.css";
import "./world-options.css";
import {
  directoryWorld,
  forecastWorld,
  matchCities,
  mapsUrl,
  nightOptions,
  readWorldPlan,
  windowText,
} from "./world.mjs";
import { worldView } from "./world-view.js";
import { driveAction, checkDrives } from "./drive-view.js";
import { comparison, drawOverview, countdown } from "./world-options.js";
import { distance } from "./nearby";
import {
  clock,
  windowName,
  calendarHour,
  localHourFor,
  outlook,
  settle,
  inviteTime,
  planHash,
  readPlan,
} from "./observing.mjs";
import { showScreen } from "./analytics";
import { openTravel } from "./open-travel.js";
import { placeSearch } from "./place-search.js";
import { get, extra } from "./data";
import { inside, rating, timeUTC } from "./model";
import {
  search,
  coordinates,
  locate,
  loadPoint,
  startDay,
  stamp,
  oldest,
  validate,
  nightName,
} from "./point";
import { homePlan, travel, status } from "./journey.js";
import { radius } from "./travel-scan.mjs";
const redirectToMap = new URLSearchParams(location.hash.slice(1)).has("lat");
if (redirectToMap) location.replace("/map.html" + location.hash);
import { travelLinks } from "./travel-links.mjs";
import { createAtlas } from "./night-atlas.js";
import { startSky } from "./landscape.js";
import { opening } from "./opening.js";
import { icon, paint, provider } from "./icons";
const $ = (q) => document.querySelector(q);
const scene = $("#scene"),
  panel = $("#panel"),
  overlay = $("#overlay");
const sky = startSky(scene);
const gallery = $("#lights-out");
gallery.onclick = () => gallery.close();
gallery.onclose = () => {
  scene.classList.remove("dim");
  sky.sync();
};
const data = Object.create(null),
  trips = Object.create(null);
const atlas = createAtlas(scene, data, trips);
let state = {
  page: "start",
  area: null,
  hour: null,
  town: null,
  traced: false,
};
const stack = [];
let index = 0;
history.replaceState(0, "");
history.scrollRestoration = "manual";
const btn = (action, text, type = "primary") =>
  `<button type="button" class="${type}" data-act="${action}">${text}</button>`;
const link = (action, text) => btn(action, text, "text");
const head = (label, title) =>
  `<div class="kicker">${label}</div><h1 tabindex="-1">${title}</h1>`;
const steps = (list) =>
  `<ol class="steps">${list.map(([title, desc]) => `<li><b>${title}</b>${desc}</li>`).join("")}</ol>`;
const note = (t) => `<small class="hint">${t}</small>`;
const astro =
  '<a href="https://science.nasa.gov/solar-system/meteors-meteorites/geminids/" target="_blank" rel="noopener">NASA’s guide to the Geminids ↗</a>';
const chosen = (name) =>
  state.hour === null ? data[name].windows : [state.hour];
function chooser() {
  return `<select class="hour-select" aria-label="Choose best hours or compare all places at one time"><option value="best">Best hours</option>${windowName.map((_, i) => (i < trips[state.town].first ? "" : `<option value="${i}" ${i === state.hour ? "selected" : ""}>${clock(i)}</option>`)).join("")}</select>`;
}

function watchLine(name, h) {
  const c = data[name].checks[h];
  const trip = trips[state.town];
  const date = nightName(trip.n.day + Number(h >= 4));
  const time =
    state.hour !== null
      ? "Your hour · "
      : c.low >= 30 && !c.split
        ? "Best hour · "
        : "";
  const choice =
    state.page === "home"
      ? `<select class="home-hour" aria-label="Viewing hour at home, Indian Standard Time">
  <option value="best">${trip.home.checks[trip.homeHour].low < 30 ? "" : "Best · "}${calendarHour(trip.n.day, trip.homeHour)}</option>
  ${windowName.map((_, i) => (i < trip.first ? "" : `<option value="${i}" ${i === state.hour ? "selected" : ""}>${calendarHour(trip.n.day, i)}</option>`)).join("")}</select>`
      : "";
  return `<div class="scoreline"><span class="points">${points(c.low).replace("/10", "<span>/10</span>")}</span><span><b>${c.label} ${c.split ? "" : "viewing"}</b>${choice || `<small>${time}${date} · ${watchTime(h)} IST</small>`}</span></div>`;
}
function watchTime(h) {
  const trip = trips[state.town];
  return Date.now() > trip.home.checks[h].at - 1800000
    ? "Now to " + clock(h + 1)
    : windowName[h];
}
function watchCell(name, h) {
  if (h === null) return '<span class="count uncertain">—</span>';
  const c = data[name].checks[h];
  return `<span class="count"><span aria-hidden="true">${c.split ? "Split" : (c.low / 10).toFixed(1) + '<span class="den">/10</span>'}<small>${clock(h)}</small></span><span class="sr">${c.label}, ${points(c.low)} at ${clock(h)}</span></span>`;
}
function dates(day) {
  return `${day}–${day + 1} Dec`;
}
function source(n) {
  return "NOAA + ECMWF · Oldest run issued " + stamp(oldest(n));
}
function condition(c) {
  if (c.split)
    return "Cloud forecasts disagree. Check again before making plans.";
  if (c.low === 0 && Math.min(c.gfs, c.ifs) >= 95)
    return "Both forecasts show nearly complete cloud cover. You may see no meteors.";
  if (c.low < 30)
    return (
      "You could watch for an hour and see no meteors. " + limits[c.reason][0]
    );
  if (c.low < 50)
    return (
      (c.low < 35 ? "Just inside fair. " : "") +
      "Brighter streaks may stand out. " +
      limits[c.reason][0]
    );
  return c.low < 70
    ? "Good conditions to catch bright streaks. Give your eyes time to adjust."
    : "Even faint meteors may stand out under this sky. Sightings still vary.";
}
const points = (n) => (n / 10).toFixed(1) + "/10";
const cloud = (c) =>
  (c.gfs === c.ifs
    ? c.gfs
    : Math.min(c.gfs, c.ifs) + "–" + Math.max(c.gfs, c.ifs)) + "%";
const limits = {
  sky: [
    "City lights hide faint streaks, even on a clear night.",
    "Look for darker skies",
    "City lights",
  ],
  cloud: [
    "Clouds could block most of the sky, even away from town.",
    "Look for clearer skies",
    "Cloud cover",
  ],
  aod: [
    "Haze can hide a faint meteor even where the sky is dark.",
    "Look for less haze",
    "Haze",
  ],
  vis: [
    "Poor visibility makes faint streaks hard to spot.",
    "Look for clearer skies",
    "Low visibility",
  ],
  moon: [
    "Moonlight washes out the faintest streaks.",
    "Compare other towns",
    "Moonlight",
  ],
  radiant: [
    "The shower is still low in the sky.",
    "Compare other towns",
    "The shower’s low position",
  ],
  twilight: [
    "The sky is still too bright for faint streaks.",
    "Compare skies elsewhere",
    "Twilight",
  ],
  mixed: [
    "Several factors could hide the faint streaks.",
    "Compare skies elsewhere",
    "A mix of conditions",
  ],
  split: [
    "The cloud forecasts disagree. Keep a backup plan.",
    "Compare skies elsewhere",
    "Uncertain cloud cover",
  ],
};

function evidence(compare = false) {
  const { town, area } = state,
    trip = trips[town],
    { n } = trip;
  const names = compare
    ? [town, ...(area ? [area] : trip.areas.map((a) => a.name))]
    : [town];
  return `<details><summary>How we worked this out</summary>
 <p>We check the middle of each hour from 8 pm to 5 am IST. Less cloud and haze, better visibility, a darker sky and a higher shower all help. Moonlight and twilight can wash out faint streaks. Temperature and humidity help you dress for the night.</p>
 <p>We score each cloud forecast separately and show the lower score. A higher score means better viewing conditions. The scale measures neither your odds nor the number of meteors. The shower’s activity can change throughout the night.</p>
 <p>Fair starts at 3, Good at 5 and Excellent at 7 out of 10. If the forecasts fall on opposite sides of Fair, we label that hour Split and skip it when choosing hours. A dash means no remaining hour with enough agreement.</p>
 ${
   compare
     ? `<p>We checked ${trip.count} named areas in India within ${radius} km. At two consecutive checks a place must reach Fair and beat the higher home score by at least 0.5 and a full rating band. We compare the weaker check of each place’s strongest qualifying pair and keep up to three options at least one point apart. Distances are straight lines. Travel time and access are up to you to check.</p>
 <p>The map shows the best remaining score in each cell or the hour you choose. Changing the hour keeps the same places. Grid spacing is about 4–6 km, weather about 25 km. Pins use finer light data.</p>`
     : ""
 }
 ${names
   .map(
     (name) =>
       `<p><b>${name}</b> · ${data[name].mag.toFixed(2)} mag/arcsec²</p><table class="checks"><thead><tr><th>IST</th><th>Score /10</th><th>Cloud %</th><th>Haze</th><th>°C · RH</th></tr></thead><tbody>${data[
         name
       ].checks
         .slice(Math.max(0, trip.first))
         .map(
           (c) =>
             `<tr><th>${clock(c.h, ":30")}</th><td>${(c.low / 10).toFixed(1)}${c.high !== c.low ? "–" + (c.high / 10).toFixed(1) : ""}</td><td>${c.gfs} / ${c.ifs}</td><td>${c.aod}</td><td>${c.temp}° · ${c.rh}%</td></tr>`,
         )
         .join("")}</tbody></table>`,
   )
   .join("")}
 <p>Cloud shows GFS / IFS. Haze is aerosol optical depth, lower is clearer. RH is relative humidity. Sky brightness comes from the <a href="https://djlorenz.github.io/astronomy/lp/" target="_blank" rel="noopener">2025 Lorenz atlas</a>. Locations from GeoNames and map context from Natural Earth. Local cloud, lamps and obstructions can change your view.</p>
 <p>Issued by NOAA GFS ${stamp(n.gfs)}, GEFS ${stamp(n.aod)} and ECMWF IFS ${stamp(n.ifs)}. ${astro}</p>
 <p><a href="/map.html">Explore individual layers</a> · <a href="/planner.html">Detailed hourly planner</a></p></details>`;
}
function forecastRow(town, hour) {
  const p = data[town],
    c = p.checks[hour];
  return metrics(p.mag, c);
}
function metrics(mag, c) {
  return (
    '<div class="metrics">' +
    [
      [
        "building-2",
        "Sky glow",
        mag < 19 ? "Bright" : mag < 21 ? "Moderate" : "Low",
      ],
      ["cloud", "Cloud", cloud(c)],
      [
        "cloud-fog",
        "Haze",
        c.aod < 0.2 ? "Light" : c.aod < 0.5 ? "Moderate" : "Heavy",
      ],
      ["moon", "Moon", c.moon ? "Up" : "Set"],
    ]
      .map(
        ([icon, label, value]) =>
          `<div><i data-glyph="${icon}" aria-hidden="true"></i>${label}<b>${value}</b></div>`,
      )
      .join("") +
    "</div>"
  );
}
function skyDiagram() {
  let i = 0;
  const rnd = () => {
    let f = Math.sin(++i * 23) * 1337;
    return f - Math.floor(f);
  };
  const stars = Array.from(
    { length: 165 },
    () =>
      `<circle cx="${rnd() * 600}" cy="${rnd() * 350}" r="${0.35 + rnd() ** 7 * 1.5}" opacity="${0.2 + rnd() * 0.65}" />`,
  ).join("");
  const trails = [
    [195, 1.09],
    [156, 0.85],
    [208, 1.05],
    [163, 0.87],
  ];
  return `<svg id="skyLesson" aria-label="Four shooting stars streak in different directions" role="img" viewBox="0 0 600 350" preserveAspectRatio="xMidYMid meet" fill="#fff"><defs><linearGradient id="streak"><stop stop-color="#efffff" stop-opacity=".12"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>${stars}<g transform="translate(300 174)">${trails
    .map(([len, s], idx) => {
      const angle = [20, 145, 203, 317][idx];
      return `<g transform="rotate(${angle})"><g class="rays"><path d="M ${len * 0.58} 0 H 0" stroke="#ffda98" stroke-width="2" pathLength="1"/></g><path d="M ${len * 0.46} 0 L ${len * s} -2 L ${len * s} 2Z" fill="url(#streak)"/><circle cx="${len * s}" cy="0" r="3" /></g>`;
    })
    .join("")}
 <g class="rays radiant" aria-hidden="true"><circle r="11" stroke="#ffda98" stroke-width="2" fill="none"/><text fill="#ffda98" font-size="24" text-anchor="middle" y="-49">Gemini</text></g></g></svg>`;
}
const question =
  "Pick one. Keep it a secret. Where would its trail lead if you followed it backwards?";
const answer =
  "All four point back towards Gemini. That’s how the shower got its name. A streak can appear anywhere in the sky.";
const diagram = skyDiagram();
function puzzle(standalone = false) {
  const tag = standalone ? "h1" : "h2";
  return `<section class="puzzle ${state.traced ? "solved" : ""}">
  <div class="kicker">A sky puzzle · Illustration</div>
  <${tag} tabindex="-1">Which one would you wish on?</${tag}>
  ${diagram}
  <p id="explain" aria-live="polite">${state.traced ? answer : question}</p>
  ${btn("trace", state.traced ? "Hide the answer" : "Trace them back")}
  </section>`;
}
function drawScene() {
  const { page, town, area } = state;
  if (gallery.open) gallery.close();
  const mapped = page === "places" || page === "away";
  atlas.show(
    mapped,
    town,
    page === "away" ? area : null,
    state.hour,
    state.hour === null ? "Best viewing" : "Viewing · " + clock(state.hour),
  );
  document.body.dataset.page = page;
  document.body.classList.toggle(
    "in-city",
    !!town &&
      ["home", "plan"].includes(page) &&
      trips[town].home.checks[localHourFor(trips[town], state.hour)].reason ===
        "sky",
  );
  document.body.classList.toggle(
    "clouded",
    !!town && ["home", "plan"].includes(page) && outlook(trips[town]).covered,
  );
  sky.sync();
  if (
    page === "home" &&
    document.body.classList.contains("in-city") &&
    !outlook(trips[town]).covered
  )
    overlay.innerHTML = btn("switch", icon("moon") + " Lights off", "toggle");
  else overlay.innerHTML = "";
}
function nightChoice(action, sceneName, title, detail) {
  return btn(
    action,
    `<img class="vignette" width="64" height="49" alt="" src="/${sceneName}.svg"><span>${title}<small>${detail}</small></span>${icon("arrow-right", 22)}`,
    "night-choice",
  );
}
function welcome() {
  return `<div class="kicker">Worldwide <span aria-hidden="true">✦</span> 12–16 December 2026</div>
 <h1 tabindex="-1">The Geminids</h1>
 <p class="promise">Find your best hour for shooting stars. See where a drive could give you a better view.</p>
 <div class="search-area">
 <label for="query" class="sr">Where are you starting from?</label>
 <div class="searchbar"><i data-glyph="search" aria-hidden="true"></i>
 <input id="query" role="combobox" aria-autocomplete="list" aria-controls="matches" aria-expanded="false" autocomplete="off" maxlength="180" placeholder="${__PLACES_ENABLED__ ? "Address or place" : "Search your city"}" aria-describedby="privacy" />
 ${btn("gps", '<i data-glyph="locate-fixed" aria-hidden="true"></i>Use my location', "location")}</div>
 <div id="matches" role="listbox" aria-label="Matching places"></div>
 ${__PLACES_ENABLED__ ? '<small id="places-source">Search text goes to Google Maps</small>' : ""}
 <div id="message" role="status"></div>
 </div>
 <small class="sr" id="privacy">${__PLACES_ENABLED__ ? "Address searches go to Google Maps through our server. " : ""}You can also enter coordinates. Sky checks use regional data on this device. Optional drive checks send your starting point to Google Maps through our server.</small>
 <button class="method" popovertarget="method">How we read the sky <span aria-hidden="true">＋</span></button>
 <div popover id="method"><button popovertarget="method" popovertargetaction="hide" aria-label="Close">×</button>
 <h2>A little dust, a lot of light.</h2>
 <p>Each December, Earth crosses a trail of asteroid dust. A single grain can draw a streak across the sky. We call this shower the Geminids.</p>
 <p>For each hour we check cloud, haze, visibility, sky glow, moonlight, twilight and the shower’s height. We show the lower of two forecast scores. Even a perfect sky can’t guarantee a sighting.</p>
 <small>NOAA · ECMWF · 2025 Lorenz light atlas</small>
 <p>Opening footage from <a href="https://www.youtube.com/watch?v=rtT6NL4Sb0c" target="_blank" rel="noopener">Geminids pre-maximum 2026 December 12/13</a> by Javor Kac, Skies of Slovenia (Creative Commons Attribution, CC BY). We combined the meteors, cut the waits, reframed the sky and adjusted the colour. The film doesn’t predict how many you’ll see.</p>
 <p>Search a <a href="https://www.geonames.org/">GeoNames</a> city or enter latitude, longitude. The sky atlas covers 65° south to just below 75° north. Your device checks your point using regional data. Exploring by drive time sends your start through our server to Google Maps and loads regional road tiles from OpenFreeMap. Drive checks also send the destinations to Google Maps. Saving a travel area keeps its map reference on this device. Vercel Analytics excludes searches, coordinates and invitation text.</p></div>`;
}
function resources(town, area) {
  const { maps, airbnb, hotels, region } = travelLinks(
    data[town],
    data[area],
    trips[town].n.day,
  );
  const external = (url, label, brand) =>
    `<a href="${url.replaceAll("&", "&amp;")}" target="_blank" rel="noopener noreferrer">${provider(brand)}${label}${icon("arrow-up-right", 14)}</a>`;
  return `<p class="access"><strong>${area}${region ? ", " + region : ""} · Area only.</strong> The pin is approximate. Confirm a spot with permission to stay after dark.</p><div class="resources">
 <div><span>${data[town].private ? "Check the drive" : "Check drive from " + town}</span>${external(maps, "Google Maps", "maps")}</div>
 <div><span>Stay nearby</span>${external(airbnb, "Airbnb", "airbnb")}${external(hotels, "Google Hotels", "hotels")}</div></div>`;
}
function viewingNote(name) {
  const p = data[name],
    [early, late] = chosen(name);
  if (early == null || late == null) {
    const h = early ?? late;
    if (h == null) return "The forecasts disagree on both windows.";
    const c = p.checks[h];
    if (c.split)
      return "The cloud forecasts disagree at this hour. Check again before leaving.";
    return `At ${clock(h, ":30")}, the two forecasts show ${c.gfs === c.ifs ? c.gfs + "%" : c.gfs + "% and " + c.ifs + "%"} cloud cover.`;
  }
  const a = p.checks[early],
    b = p.checks[late];
  if (Math.abs(a.low - b.low) < 3)
    return "The two hours look much alike. Pick whichever fits your night.";
  const [best, other] = b.low > a.low ? [late, early] : [early, late];
  const x = p.checks[best],
    y = p.checks[other],
    at = clock(best, ":30");
  if (x.aod + 0.08 < y.aod)
    return `The forecast shows less haze at ${at}, so fainter streaks may stand out.`;
  if (Math.max(x.gfs, x.ifs) + 10 < Math.max(y.gfs, y.ifs))
    return `At ${at}, the forecasts leave more of the sky clear.`;
  if (x.radiant > y.radiant + 10)
    return `By ${at}, the shower’s starting point appears ${x.radiant >= 75 ? "nearly overhead" : "higher in the sky"}. That puts more of the shower in view.`;
  return `The combined viewing conditions look stronger at ${at}.`;
}
function travelTime(check) {
  const { when, left } = settle(trips[state.town].n.day, check, Date.now());
  return when ? "Arrive by " + when + (left ? " · " + left : "") : left;
}
function watchOptions(area) {
  return `<div class="watches">${chosen(area)
    .filter((h) => h !== null)
    .map(
      (h) =>
        `<div><small>${nightName(trips[state.town].n.day + Number(h >= 4))}</small><b>${watchTime(h)}</b><strong>${points(data[area].checks[h].low)}</strong><small>${data[area].checks[h].label} · ${data[area].checks[h].temp}°C</small><small class="settle">${travelTime(data[area].checks[h])}</small></div>`,
    )
    .join("")}</div>`;
}
function planTools(withPuzzle = false) {
  return `<div class="tools">${withPuzzle ? "" : link("outside", '<i data-glyph="eye"></i>How to watch')}${link("invite", '<i data-glyph="send"></i>Invite someone')}${link("save", '<i data-glyph="download"></i>Save offline')}</div>`;
}
function render(adjusting = false) {
  const { town, page, area } = state;
  drawScene();

  const trip = state.trip,
    options = trip?.areas ?? [],
    visit = options.find((p) => p.name === area);
  const localHour = trip && localHourFor(trip, state.hour),
    home = trip?.home.checks[localHour],
    day = trip?.n.day;
  const reason = home ? condition(home) : "";
  const local = !area;
  const { weak, covered } = trip ? outlook(trip) : {};
  const date = day ? dates(day) : "";
  const fresh = trip ? note(source(trip.n)) : "";
  let html = "",
    cityPicker = "";
  switch (page) {
    case "start":
      html = welcome();
      break;
    case "world-search":
      html =
        head("From " + esc(state.site.name), "Looking for better skies.") +
        '<p role="status" id="world-progress">Checking nearby towns for two hours of better viewing on the same night.</p>';
      break;
    case "world-places":
      html = comparison(state, btn, driveAction(state));
      break;
    case "drives":
      html =
        head("From " + esc(state.site.name), "What can you reach?") +
        '<div id="drive-result" role="status">' +
        (state.checking
          ? "<p>Checking traffic and the hours left to watch…</p>"
          : driveAction(state, true)) +
        "</div>" +
        link("back", "Back to sky comparison");
      break;
    case "world-missing":
      html =
        head("From " + esc(state.site.name), "Let’s check again.") +
        "<p>The forecast may have changed or part of the map didn’t load. Refresh your forecast before comparing towns.</p>" +
        btn("world-recover", "Refresh my forecast");
      break;
    case "world":
      html = worldView(
        state,
        {
          btn,
          metrics,
          note,
          puzzle,
          provider,
          mapsIcon: provider("maps"),
          setPicker: (control) => {
            cityPicker = control;
          },
        },
        Date.now(),
      );
      break;
    case "world-loading":
      html =
        head(
          "Geminids · Local forecast",
          "Checking the sky over " + esc(state.site.name) + ".",
        ) +
        '<p role="status">Comparing two cloud forecasts with haze, sky glow and the height of the shower.</p>';
      break;
    case "world-error":
      html =
        head("Forecast unavailable", esc(state.site.name)) +
        "<p>We couldn’t verify this forecast. Check your connection or go back and search for a city.</p>" +
        btn("world-refresh", "Check again");
      break;
    case "loading":
      html =
        head(
          "Geminids · " + dates(state.day),
          "Checking the sky over " + state.site.name + ".",
        ) +
        '<p role="status">Comparing two cloud forecasts with haze, sky glow and the height of the shower.</p>';
      break;
    case "error":
      html =
        head("Forecast unavailable", "Let’s try again.") +
        note("Check your connection or choose another town.") +
        btn("retry", "Check again");
      break;
    case "dated":
      html =
        head(date + " 2026 · Saved snapshot", town) +
        `<p>${trip.status === "ended" ? "The last check for this night has passed." : trip.status === "dated" ? "The oldest forecast is over 18 hours old." : trip.status === "changed" ? "The forecast or viewing window has changed. Check again to update your plan." : "We couldn’t verify this forecast."} You can read the saved conditions below. Planning is paused.</p>` +
        fresh +
        (trip.status === "ended" ? "" : btn("retry", "Check again")) +
        evidence() +
        link("outside", "How to watch");
      break;
    case "shared": {
      const check = trip.home.checks[state.hour];
      const past = check.at < Date.now();
      const region =
        state.shared.away &&
        travelLinks({ private: true }, trip.home, day).region;
      const arrival = settle(day, check, Date.now()).when;
      html =
        head(
          "Shared plan · " + nightName(day) + " night",
          town + (region ? ", " + region : ""),
        ) +
        (trip.n.file !== state.shared.file
          ? "<p>The forecast has changed since this was shared. These are the latest conditions.</p>"
          : "") +
        (past
          ? "<p>This check has passed. The original time was " +
            calendarHour(day, state.hour) +
            " IST.</p>"
          : watchLine(town, state.hour) +
            "<p><strong>" +
            (arrival
              ? "Be at the viewing spot by " + arrival + " IST."
              : "The suggested arrival time has passed.") +
            "</strong> About " +
            check.temp +
            "°C. " +
            reason +
            "</p>" +
            forecastRow(town, state.hour)) +
        (state.shared.away
          ? '<p class="access">Area only. Confirm a spot and night access before leaving.</p><div class="resources"><div><span>Check the drive</span><a rel="noopener noreferrer" target="_blank" href="' +
            travelLinks({ private: true }, trip.home, day).maps +
            '">' +
            provider("maps") +
            "Google Maps ↗</a></div></div>"
          : "") +
        (past ? "" : link("outside", "How to watch")) +
        fresh +
        evidence();
      break;
    }
    case "home": {
      const city = home.reason === "sky" && !covered;
      const context =
        "Each December, Earth crosses a trail of asteroid dust. " +
        (covered
          ? "Here, both forecasts show nearly complete cloud cover at every remaining check."
          : city
            ? "City lights here hide the faintest streaks."
            : limits[home.reason][0]);
      const result = covered
        ? "The shower carries on above the clouds. I’d stay in."
        : weak
          ? "You could watch an hour and see nothing. If you’re still up, take a look. No alarm needed."
          : reason;
      html = `<div class="verdict"><div>
      <h1 tabindex="-1" class="${town.length > 14 ? "long-name" : ""}">${town}</h1>
      ${weak ? '<p class="context">' + context + "</p>" : ""}
      ${watchLine(town, localHour)}
      <p class="outlook">${result}</p>
      ${forecastRow(town, localHour)}
      ${home.split ? btn("retry", "Check again") : ""}
      </div>
      <div class="night-choices watch-paths" role="group" aria-labelledby="watch-prompt">
      <h2 id="watch-prompt">Choose your next step</h2>
      ${nightChoice(covered ? "outside" : "local", "terrace", covered ? "Try the sky puzzle" : "Plan to watch at home", covered ? "Trace the meteors indoors" : "When and where to look")}
      ${__PLANNER_ENABLED__ ? nightChoice("travel-map", "hills", "Find a better sky", "Explore by drive time · Google Maps gets your start") : nightChoice("places", "hills", covered ? limits.cloud[1] : limits[home.reason][1], "See where you could travel")}
      </div></div>
      <div class="receipts">${fresh}${city ? '<div class="mobile-light">' + overlay.innerHTML + "</div>" : ""}${evidence()}</div>`;
      break;
    }
    case "finding":
      html =
        head(date + " · From " + town, "Looking for better skies.") +
        '<p role="status">Checking where conditions improve for two hours in a row within 350 km.</p>';
      break;
    case "missing":
      html =
        head(date + " · From " + town, "The area list didn’t load.") +
        btn("find", "Try again") +
        link("local", "Watch close to home");
      break;
    case "empty":
      html =
        head(date + " · From " + town, "No clear gain nearby.") +
        `<p>${trip.first === 8 ? "Only one check remains. We need two to compare trips." : `None of the ${trip.count} places we checked within 350 km showed a clear improvement for two checks in a row.`}</p>` +
        btn("local", "Watch close to home") +
        evidence(true);
      break;
    case "places":
      html =
        head("From " + town + " · IST", "Find a better sky.") +
        `<p class="compare-intro">${state.hour === null ? "Nearest first. Scores out of 10 combine weather, sky glow and the shower’s height." : "The map and scores show " + calendarHour(day, state.hour) + " at every spot. Higher scores mean better viewing."}</p>` +
        `<div class="watch-grid watch-head">${chooser()}${state.hour === null ? "<span>Evening</span><span>Overnight</span>" : "<span class='locked'>One hour · IST</span>"}</div>` +
        `<div class="watch-list" aria-live="polite">${options
          .map(({ name, km }, i) =>
            btn(
              "area-" + i,
              `<span class="destination"><span class="pin-num">${i + 1}</span><span>${name}<small>${km} km straight line</small></span></span>${chosen(
                name,
              )
                .map((h) => watchCell(name, h))
                .join("")}`,
              "choice place watch-grid" +
                (state.hour === null ? "" : " single"),
            ),
          )
          .join("")}</div>` +
        driveAction(state) +
        '<div class="home-reference">' +
        note(
          "At home · " +
            (state.hour === null
              ? points(home.low) + " at " + clock(localHour)
              : points(trip.home.checks[state.hour].low) +
                " at " +
                clock(state.hour)) +
            ". " +
            (state.hour === null
              ? "Choose an hour to compare all places at once."
              : "Choose Best hours to see the strongest times."),
        ) +
        link(
          "local",
          state.hour === null
            ? "Watch close to home"
            : "At home at " + clock(state.hour),
        ) +
        "</div>" +
        evidence(true);
      break;
    case "away":
      html =
        head(
          date + " · " + visit.km + " km straight line · IST",
          `A night near ${area}`,
        ) +
        watchOptions(area) +
        `<p class="watch-tip">${viewingNote(area)} Start looking as soon as you arrive. Your eyes will adjust over about 30 minutes.</p>` +
        resources(town, area) +
        note("For stays, check " + date + " and ask about outdoor lights.") +
        planTools() +
        evidence(true);
      break;
    case "plan":
      html =
        head(
          town + " · " + date,
          covered
            ? "A night indoors."
            : weak
              ? "A blanket and a wish."
              : "A night on the terrace.",
        ) +
        watchLine(town, localHour) +
        `<p>About ${home.temp}°C at ${clock(localHour, ":30")}. ${weak && !covered ? (Math.min(home.gfs, home.ifs) >= 95 ? "Both forecasts show almost complete cloud at this hour. Check for a break before stepping out." : "If you’re still up, take a blanket outside. Face away from lamps and start looking straight away.") : reason}</p>` +
        (state.hour !== null &&
        localHour !== trip.homeHour &&
        trip.home.checks[trip.homeHour].low > home.low
          ? link(
              "best-local",
              "See the best hour here · " + clock(trip.homeHour),
            )
          : "") +
        (weak ? puzzle() : "") +
        (covered
          ? "<p>With cloud forecast throughout, try the sky puzzle indoors.</p>"
          : weak
            ? "<p>Let your eyes wander over the whole sky. They’ll adjust as you watch, over about 30 minutes in the dark.</p>"
            : steps([
                [
                  "Settle in when you can",
                  "Use a terrace or courtyard you can access. Bring a blanket and turn away from lamps.",
                ],
                [
                  "Look wide",
                  "Start looking right away. Take in the whole sky as your eyes adjust over about 30 minutes. No telescope needed.",
                ],
              ])) +
        (covered
          ? link("places", "Compare skies elsewhere")
          : planTools(weak)) +
        (!covered && options.length
          ? link("places", "Compare places outside " + town + " on the map")
          : "") +
        evidence();
      break;
    case "invite": {
      const target = local ? trip.home : visit;
      const h = state.inviteHour;
      const check = target.checks[h];
      const timing = inviteTime(day, check, Date.now());
      const warning = check.split
        ? "The cloud forecasts disagree. Let’s check again first."
        : check.low < 30
          ? "We may see no meteors."
          : "Bring a blanket.";
      const hash = planHash(state.publicId, trip.n, h, !local);
      const url = hash ? location.origin + "/" + hash : "";
      const region = local ? null : travelLinks(trip.home, visit, day).region;
      const intro = local
        ? "Chai under the Geminids" + (hash ? " in " + town : "") + "?"
        : "Geminids near " + area + (region ? ", " + region : "") + "?";
      const logistics = local
        ? "Can we use the terrace?"
        : "We need to check the drive and confirm a spot with outdoor access after dark.";
      const choices = local ? [] : chosen(area).filter((i) => i !== null);
      html =
        head("Preview · Nothing sent", "Who would you look up with?") +
        (choices.length > 1
          ? '<label>Propose <select id="invite-hour" class="hour-select">' +
            choices
              .map(
                (i) =>
                  '<option value="' +
                  i +
                  '" ' +
                  (h === i ? "selected" : "") +
                  ">" +
                  calendarHour(day, i) +
                  "</option>",
              )
              .join("") +
            "</select></label>"
          : "") +
        '<p id="message" class="message">' +
        intro +
        " " +
        timing +
        " " +
        warning +
        " " +
        logistics +
        (url
          ? '\n<a target="_blank" rel="noopener noreferrer" href="' +
            url +
            '">' +
            url +
            "</a>"
          : "") +
        "\n2026 · " +
        source(trip.n) +
        ". Recheck conditions.</p>" +
        note(
          hash
            ? "Anyone can forward this public area and time. Your starting point is never added to a travel link."
            : "No location or link included. Agree on a spot privately.",
        ) +
        btn("copy", "Copy invitation") +
        link("back", "Back to my plan");
      break;
    }
    case "outside":
      html =
        puzzle(true) +
        (covered && !area
          ? "<p>The shower carries on above the clouds. You can stay in and show someone the puzzle.</p>"
          : "<p>When you head outside, lean back and take in the whole sky. Give your eyes about 30 minutes away from bright lights, including this screen.</p>") +
        note(astro);
      break;
  }
  panel.dataset.page = page;
  panel.classList.toggle("adjusting", adjusting);
  const back = index
    ? btn("back", icon("arrow-left", 18) + " Back", "back")
    : "";
  const picker = ["home", "places", "empty"].includes(page);
  panel.innerHTML =
    (picker || cityPicker
      ? '<div class="night-nav">' +
        back +
        (cityPicker || nightPicker(day)) +
        "</div>"
      : back) +
    html +
    (["plan", "away", "places"].includes(page) ? fresh : "");
  if (page === "start") setupSearch();
  if (page === "world-places" && state.result.overview)
    drawOverview(el("world-overview"), state.result.overview);
  panel
    .querySelector("details")
    ?.addEventListener("toggle", (e) =>
      document.body.classList.toggle("reading", e.target.open),
    );
  document.body.classList.remove("reading");
  paint();
  if (adjusting) {
    panel
      .querySelector(".watch-head .hour-select,#invite-hour,.home-hour")
      .focus({ preventScroll: true });
    return;
  }
  panel.querySelector("h1").focus({ preventScroll: true });
  window.scrollTo(0, 0);
  if (page !== "start" && !redirectToMap)
    showScreen(
      page === "world" && Date.now() - state.world.oldest > 18 * 3600000
        ? "dated"
        : page === "world" && state.site.areaKey
          ? "world-destination"
          : page === "world-places" && !state.result.areas.length
            ? "world-empty"
            : page,
    );
}

const el = (id) => document.getElementById(id);
const input = () => el("query");
const esc = (name) => name.replace(/[<>&"]/g, "");
let worldCities,
  loadingWorld,
  worldFailed = false;
let cities,
  loadingCities,
  options = [],
  focusIndex = 0,
  hidden = false;
let places;
function chooseMatch(item) {
  if (!item) return;
  if (item.placeId) return places.resolve(item);
  return select(item);
}
function googleMatches(items, status) {
  options = items;
  focusIndex = 0;
  const box = el("matches");
  box.replaceChildren();
  box.classList.toggle("google-results", !!items.length);
  for (const [i, item] of items.entries()) {
    const b = document.createElement("button");
    b.type = "button";
    b.id = "opt" + i;
    b.tabIndex = -1;
    b.dataset.act = "pick-" + i;
    b.setAttribute("role", "option");
    const name = document.createElement("b"),
      detail = document.createElement("small");
    name.textContent = item.name;
    detail.textContent = item.label;
    b.append(name, detail);
    box.append(b);
  }
  if (items.length) {
    const credit = document.createElement("div");
    credit.className = "places-credit";
    credit.innerHTML =
      '<img src="/google-maps.svg" height="16" alt="Google Maps">';
    box.append(credit);
  }
  input().setAttribute("aria-expanded", String(!!items.length));
  highlight();
  message(status);
}
let active;
function nightPicker(day) {
  const days = [12, 13, 14, 15].filter((d) => +timeUTC(d, 8) >= Date.now());
  return days.length < 2
    ? note("Observing night · " + dates(day))
    : `<label class="night-picker">Observing night <select class="hour-select" id="date">${days.map((d) => `<option value="${d}" ${d === day ? "selected" : ""}>${dates(d)}</option>`).join("")}</select></label>`;
}
function message(s) {
  if (el("message")) el("message").textContent = s;
}
function directory() {
  if (cities || loadingCities) return;
  loadingCities = get("world/india.json")
    .then((list) => {
      cities = [...extra, ...list];
      if (input() && !places?.enabled) suggest();
    })
    .catch(() => {
      message(
        "The town list couldn’t load. Try typing again or enter coordinates.",
      );
    })
    .finally(() => (loadingCities = undefined));
}
function suggest() {
  if (!input()) return;
  const q = input().value.trim();
  const point = coordinates(q);
  if (places?.enabled) {
    if (!point && !hidden) return places.search(q);
    places.cancel();
    googleMatches([], "");
    if (hidden) return;
  }
  const invalid =
    point && (Math.abs(point.lat) > 90 || Math.abs(point.lon) > 180);
  if (
    !hidden &&
    !point &&
    q.length >= 2 &&
    !worldCities &&
    !loadingWorld &&
    !worldFailed
  ) {
    loadingWorld = directoryWorld()
      .then((d) => {
        worldCities = d.cities;
        if (!places?.enabled) suggest();
      })
      .catch(() => {
        worldFailed = true;
        if (!places?.enabled) suggest();
      })
      .finally(() => {
        loadingWorld = null;
      });
  }
  options =
    hidden || invalid
      ? []
      : point
        ? [point]
        : q
          ? [
              ...search(cities ?? [], q.replace(/,\s*(india|in)$/i, "")),
              ...matchCities(worldCities ?? [], q),
            ]
              .sort((a, b) => a.rank - b.rank || b.pop - a.pop)
              .slice(0, 6)
          : [];
  focusIndex = 0;
  el("matches").innerHTML = options
    .map(
      (v, i) =>
        `<button type="button" id="opt${i}" role="option" tabindex="-1" data-act="pick-${i}"><b>${esc(v.name)}</b><small>${v.zone ? esc(v.label) : v.private ? "Find local coverage" : "India · " + v.lat.toFixed(3) + "° N · " + v.lon.toFixed(3) + "° E"}</small></button>`,
    )
    .join("");
  input().setAttribute("aria-expanded", String(!!options.length));
  highlight();
  message(
    !q || hidden || options.length
      ? ""
      : invalid
        ? "Enter a valid latitude and longitude."
        : worldFailed
          ? "Worldwide search couldn’t load. Try typing again."
          : !cities || (!worldCities && q.length >= 2)
            ? "Loading towns…"
            : "Try a larger city nearby, or enter latitude, longitude.",
  );
}
function highlight() {
  input().removeAttribute("aria-activedescendant");
  options.forEach((_, i) =>
    el("opt" + i).setAttribute("aria-selected", String(i === focusIndex)),
  );
  if (options.length)
    input().setAttribute("aria-activedescendant", "opt" + focusIndex);
}
document.addEventListener("pointerdown", (e) => {
  if (state.page === "start" && !e.target.closest(".search-area") && input()) {
    hidden = true;
    suggest();
  }
});
function setupSearch() {
  const field = input();
  places?.cancel();
  options = [];
  if (__PLACES_ENABLED__) {
    field.placeholder = "Address or place";
    el("places-source").textContent = "Search text goes to Google Maps";
  }
  places = __PLACES_ENABLED__
    ? placeSearch(field, {
        publish: googleMatches,
        choose: select,
        fallback() {
          const source = el("places-source");
          source.textContent = "City search only. ";
          const retry = document.createElement("button");
          retry.type = "button";
          retry.textContent = "Retry Google Maps";
          retry.onclick = () => {
            setupSearch();
            field.focus();
          };
          source.append(retry);
          field.placeholder = "Search your city";
          directory();
          suggest();
        },
      })
    : null;
  hidden = false;
  field.onfocus = () => {
    if (!places?.enabled) directory();
    hidden = false;
    suggest();
  };
  field.oninput = (event) => {
    if (event.isComposing) {
      places?.cancel();
      return;
    }
    worldFailed = false;
    hidden = false;
    if (!places?.enabled) directory();
    suggest();
  };
  field.onkeydown = (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      hidden = true;
      suggest();
    }
    if (e.key === "Enter" && options.length) {
      e.preventDefault();
      chooseMatch(options[focusIndex]);
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      if (hidden) {
        hidden = false;
        suggest();
        return;
      }
      if (!options.length) return;
      focusIndex =
        (focusIndex + (e.key === "ArrowUp" ? -1 : 1) + options.length) %
        options.length;
      highlight();
      el("opt" + focusIndex).scrollIntoView({ block: "nearest" });
    }
  };
  if (field.value) {
    if (!places?.enabled) directory();
    suggest();
  } else options = [];
}

function display(next, replace = false) {
  if (!replace) {
    history.pushState(++index, "");
    stack.splice(index);
  }
  state = next;
  stack[index] = state;
  render();
}
function go(page, patch = {}) {
  if (page === "places" || page === "plan") {
    const earlier = stack.findIndex(
      (entry, i) =>
        i < index &&
        entry.trip === state.trip &&
        entry.page === page &&
        entry.hour === state.hour,
    );
    if (earlier >= 0) return history.go(earlier - index);
  }
  if (page === "places" && !state.trip?.areas.length) return find();
  display({ ...state, page, traced: false, ...patch });
}
function activate(trip) {
  for (const key of Object.keys(data)) delete data[key];
  for (const key of Object.keys(trips)) delete trips[key];
  trips[trip.home.name] = trip;
  for (const p of [trip.home, ...trip.areas]) data[p.name] = p;
}
function controller() {
  active?.abort();
  active = new AbortController();
  return active.signal;
}
async function locateCity(point) {
  const field = input();
  const value = field?.value;
  const domestic = inside(point.lat, point.lon);
  const exact = () => select(point, undefined, false, null, true);
  message("Checking nearby cities on your device…");
  try {
    if (domestic) {
      // Keep exact Indian locations independent of the world catalogue.
      // Compare only directory anchors in the existing regional grid.
      const [regional, india] = await Promise.all([
        get("cities.json"),
        get("world/india.json"),
      ]);
      if (!field?.isConnected || field.value !== value) return;
      const nearest = (rows) =>
        rows.reduce(
          (d, [, lat, lon]) => Math.min(d, distance(point, { lat, lon })),
          Infinity,
        );
      if (nearest([...extra, ...india]) <= nearest(regional)) return exact();
    }
    if (point.lat < -65 || point.lat >= 75)
      return message(
        "The sky atlas covers 65° S to just below 75° N. Try a city within that range.",
      );
    return selectWorld(point);
  } catch {
    if (domestic && field?.isConnected && field.value === value) return exact();
    if (field?.isConnected && field.value === value)
      message("City search couldn’t load. Try a town name.");
  }
}
async function worldData(site, signal) {
  if (site.areaKey) {
    const { areaForecast } = await import("./world-travel.mjs");
    return areaForecast(site, signal);
  }
  if (site.private) {
    const { pinForecast } = await import("./global-grid.mjs");
    return pinForecast(site, signal);
  }
  return { site, world: await forecastWorld(site, signal) };
}
async function findWorld(replace = false, at = state.at) {
  const signal = controller();
  const { site, world, sharedAt } = state;
  display({ page: "world-search", site, world, at, sharedAt }, replace);
  try {
    const { discover } = await import("./world-travel.mjs");
    const result = await discover(
      { site, world, at },
      signal,
      Date.now(),
      (count) => {
        if (!signal.aborted && el("world-progress"))
          el("world-progress").textContent =
            "Compared " +
            count.toLocaleString("en") +
            " towns so far. Checking the next stretch of sky…";
      },
    );
    if (signal.aborted) return;
    if (Date.now() >= result.expires) throw Error("Expired");
    display({ ...state, page: "world-places", result }, true);
  } catch {
    if (!signal.aborted) display({ ...state, page: "world-missing" }, true);
  }
}
async function selectWorld(site, at = null, replace = false, sharedAt = null) {
  const signal = controller();
  display({ page: "world-loading", site, at, sharedAt, hour: null }, replace);
  try {
    let world;
    ({ site, world } = await worldData(site, signal));
    if (signal.aborted) return;
    const chosen = at ?? nightOptions(world.checks, Date.now())[0]?.winner.at;
    display({ ...state, site, world, at: chosen, page: "world" }, true);
  } catch {
    if (!signal.aborted) display({ ...state, page: "world-error" }, true);
  }
}
async function shareWorld() {
  if (state.site.private) return;
  const saved = state;
  const { site, world, at } = state;
  const output = el("world-status");
  output.textContent = "Checking the latest forecast…";
  try {
    const { world: next } = await worldData(site, controller());
    if (state !== saved || state.at !== at) return;
    if (
      next.oldest !== world.oldest ||
      next.meta.start !== world.meta.start ||
      JSON.stringify(next.meta.runs) !== JSON.stringify(world.meta.runs) ||
      (!site.areaKey &&
        next.meta.chunks[Math.floor(site.index / 256)] !==
          world.meta.chunks[Math.floor(site.index / 256)]) ||
      Date.now() - next.oldest > 18 * 3600000 ||
      !next.checks.some(
        (c) => c.at === at && c.at >= Date.now() && c.ceiling > 0,
      )
    ) {
      display({ ...state, world: next }, true);
      if (el("world-status"))
        el("world-status").textContent =
          "Forecast updated. Review this hour before sharing.";
      return;
    }
    const hash = site.areaKey
      ? (await import("./world-travel.mjs")).areaHash(site, at)
      : "#world-" + site.id + "-" + at;
    const link = location.origin + "/" + hash;
    const text =
      "Geminids · " +
      site.name +
      ", " +
      site.label +
      " · " +
      windowText(site.zone, at) +
      " local time. Check the forecast before going out.\n" +
      link;
    try {
      await navigator.clipboard.writeText(text);
      output.textContent = site.areaKey
        ? "Copied the town, local hour and forecast link. Your starting point stays private."
        : "Copied the city, local hour and forecast link.";
    } catch {
      output.textContent = text;
    }
  } catch {
    output.textContent =
      "Couldn’t verify the forecast. Try again before sharing.";
  }
}
async function select(
  p,
  day = startDay(Date.now()),
  replace = false,
  shared = null,
  confirmed = false,
) {
  if (p.zone) return selectWorld(p);
  if (p.private && !replace && !confirmed) return locateCity(p);
  if (!inside(p.lat, p.lon)) return message("Search for a nearby city.");
  const signal = controller();
  const site = { ...p, name: esc(p.name) };
  display(
    {
      page: "loading",
      town: null,
      area: null,
      hour: shared?.hour ?? null,
      shared,
      site,
      day,
    },
    replace,
  );
  try {
    const point = await loadPoint(site, day, signal);
    if (signal.aborted) return;
    const trip = homePlan(site, point, Date.now());
    activate(trip);
    display(
      {
        ...state,
        trip,
        town: site.name,
        page:
          trip.status === "current" ? (shared ? "shared" : "home") : "dated",
      },
      true,
    );
  } catch (error) {
    if (!signal.aborted) display({ ...state, page: "error" }, true);
  }
}
async function prepareInvite() {
  const saved = state;
  const target = data[state.area || state.town];
  const inviteHour = state.area
    ? chosen(state.area)
        .filter((h) => h !== null)
        .sort((a, b) => target.checks[b].low - target.checks[a].low)[0]
    : localHourFor(state.trip, state.hour);
  let publicId = state.area ? target.id : null;
  if (!state.area && !target.private) {
    try {
      const towns = await get("india.json");
      publicId = towns.find(
        ([, name, lat, lon]) =>
          name === target.name && lat === target.lat && lon === target.lon,
      )?.[0];
    } catch {
      /* Text alone is still useful offline. */
    }
  }
  if (state === saved && current())
    go("invite", { inviteHour, publicId: target.private ? null : publicId });
}
async function find() {
  const signal = controller(),
    trip = state.trip;
  display({ ...state, page: "finding", area: null }, state.page === "missing");
  try {
    const result = await travel(trip, signal);
    if (signal.aborted || !current()) return;
    Object.assign(trip, result);
    activate(trip);
    display({ ...state, page: trip.areas.length ? "places" : "empty" }, true);
  } catch (error) {
    if (!signal.aborted) display({ ...state, page: "missing" }, true);
  }
}
async function compareDrives() {
  const signal = controller();
  const next = { ...state, page: "drives", checking: true };
  display(next, state.page === "drives");
  next.checking = false;
  const target = el("drive-result");
  try {
    const { html, expires } = await checkDrives(next, signal);
    if (signal.aborted || next !== state || !current()) return;
    target.innerHTML = html;
    target.dataset.expires = String(expires);
    const timer = setTimeout(
      () => {
        if (next === state) current();
      },
      Math.max(0, expires - Date.now()) + 1,
    );
    signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
  } catch {
    if (signal.aborted || next !== state) return;
    target.innerHTML =
      "<p>Drive times are unavailable. You can still compare skies and open directions from a town’s plan.</p>" +
      driveAction(state, true);
  }
}
function current() {
  const { trip, page } = state;
  if (
    (page === "world-places" || (page === "drives" && state.result)) &&
    Date.now() >= state.result.expires
  ) {
    active?.abort();
    display({ ...state, page: "world-missing" }, true);
    return false;
  }
  if (page === "drives") {
    const target = el("drive-result");
    if (target && Date.now() >= Number(target.dataset.expires)) {
      delete target.dataset.expires;
      target.innerHTML =
        "<p>Check again to see what’s still within reach.</p>" +
        driveAction(state, true);
    }
  }
  if (page === "world-places")
    for (const label of panel.querySelectorAll("[data-countdown]"))
      label.textContent = countdown(Number(label.dataset.countdown));
  if (
    page === "world" &&
    el("world-hour") &&
    (Date.now() > state.at || Date.now() - state.world.oldest > 18 * 3600000)
  ) {
    render();
    return false;
  }
  if (!trip || ["dated", "outside"].includes(page)) return true;
  const now = Date.now();
  const validity = status(trip.n, trip.home.checks, now);
  if (
    validity !== "current" ||
    trip.status !== "current" ||
    trip.home.checks[trip.first]?.at < now
  ) {
    if (validity !== "current") trip.status = validity;
    else if (trip.status === "current") trip.status = "changed";
    active?.abort();
    display({ ...state, page: "dated" }, true);
    return false;
  }
  return true;
}
async function recheck() {
  const saved = state,
    trip = state.trip;
  if (!trip || !current() || state.page === "dated") return false;
  let reason = "";
  try {
    const r = await fetch("/data/forecast.json", {
      cache: "no-cache",
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw Error();
    const n = validate(await r.json(), trip.n.day, Date.now());
    if (n.file !== trip.n.file) reason = "changed";
  } catch {
    reason = "unverified";
  }
  if (saved !== state || !current()) return false;
  if (!reason) return true;
  trip.status = reason;
  return current();
}
window.onpopstate = ({ state: i }) => {
  document.querySelector("dialog.near-sky")?.close();
  if (!Number.isInteger(i) || !stack[i]) return;
  active?.abort();
  state = stack[(index = i)];
  if (state.page === "world-search") return findWorld(true);
  if (state.page === "world-loading")
    return selectWorld(state.site, state.at, true, state.sharedAt);
  if (state.trip) activate(state.trip);
  if (state.page === "loading")
    return select(state.site, state.day, true, state.shared);
  if (state.page === "finding") {
    state.page = "missing";
    return find();
  }
  if (current()) render();
};
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state.page === "drives" && state.world)
    return current();
  if (document.querySelector("dialog.near-sky[open]")) return;
  if (!document.hidden && state.page === "world-places") return current();
  if (!document.hidden && state.page === "world")
    return selectWorld(state.site, state.at, true, state.sharedAt);
  if (!document.hidden) void recheck();
});
setInterval(current, 30000);
panel.addEventListener("change", (e) => {
  if (!current()) return;
  if (["world-date", "world-hour"].includes(e.target.id)) {
    const id = e.target.id;
    state.at = Number(e.target.value);
    render();
    el(id)?.focus({ preventScroll: true });
    return;
  }
  if (e.target.id === "date") {
    const compare = state.page !== "home";
    return select(state.site, Number(e.target.value)).then(() => {
      if (compare && state.page === "home") return find();
    });
  }
  if (e.target.id === "invite-hour") {
    state.inviteHour = Number(e.target.value);
    render(true);
    return;
  }
  if (!e.target.matches(".hour-select,.home-hour")) return;
  state.hour = e.target.value === "best" ? null : Number(e.target.value);
  render(true);
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const a = b.dataset.act;
  if (a === "back") return history.back();
  if (!current()) return;
  if (
    a === "drives" &&
    ["places", "world-places", "drives"].includes(state.page)
  )
    return compareDrives();
  if (a === "travel-map" && __PLANNER_ENABLED__) {
    const global = state.page === "world";
    const site = global ? state.site : state.trip.home;
    const checks = global ? state.world.checks : site.checks;
    const at = global
      ? state.at
      : checks[localHourFor(state.trip, state.hour)].at;
    return openTravel({
      origin: {
        name: site.private ? "Your start" : site.name,
        lat: site.lat,
        lon: site.lon,
        zone: site.zone || "Asia/Kolkata",
      },
      at,
      checks: checks.map(({ at, low }) => ({ at, low })),
      nextNight: global
        ? nightOptions(checks, Date.now()).find(
            (n) => n.winner.at > at + 12 * 3600000,
          )?.winner.at
        : null,
      snapshot: () =>
        import("./world.mjs").then((m) =>
          m.worldSnapshot(AbortSignal.timeout(15000)),
        ),
      screen: showScreen,
      onExit(mode) {
        if (!current()) return;
        if (mode === "towns") return global ? findWorld() : find();
        if (mode === "local" && !global) return go("plan", { area: null });
      },
    });
  }
  if (a === "world-find") return findWorld();
  if (a === "world-next" && state.result?.next)
    return findWorld(true, state.result.next.at);
  if (a === "world-recover") return selectWorld(state.site, null, true);
  if (a.startsWith("world-go-") && state.page === "world-places") {
    const area = state.result.areas[Number(a.slice(9))];
    if (area) return selectWorld(area.site, area.chosen.at);
  }
  if (a === "pin-maps" && state.site.private)
    return window.open(mapsUrl(state.site), "_blank", "noopener,noreferrer");
  if (a === "world-map") {
    const saved = state;
    b.disabled = true;
    try {
      const { openSky } = await import("./nearby-sky.js");
      if (state === saved && current())
        openSky(state, (point, at) => selectWorld(point, at));
    } catch {
      if (el("world-status"))
        el("world-status").textContent =
          "Map unavailable. Check your connection and try again.";
    } finally {
      b.disabled = false;
    }
    return;
  }
  if (a === "world-share") return shareWorld();
  if (a === "world-reset") return selectWorld(state.site, null, true);
  if (a === "world-refresh")
    return selectWorld(state.site, state.at, true, state.sharedAt);
  if (a === "gps") {
    places?.cancel();
    b.disabled = true;
    message("Finding you… Your sky forecast is calculated on this device.");
    try {
      const p = await locate(navigator.geolocation);
      if (b.isConnected) await select(p);
    } catch (err) {
      if (b.isConnected) message(err.message);
    } finally {
      b.disabled = false;
    }
    return;
  }
  if (a.startsWith("pick-")) return chooseMatch(options[Number(a.slice(5))]);
  if (a === "retry")
    return select(
      state.site,
      state.shared ? state.day : Math.max(state.day, startDay(Date.now())),
      true,
      state.shared,
    );
  if (a === "find") return find();
  if (["copy", "save", "invite"].includes(a) && !(await recheck())) return;
  if (a === "trace") {
    state.traced = !state.traced;
    b.closest(".puzzle").classList.toggle("solved", state.traced);
    $("#explain").textContent = state.traced ? answer : question;
    b.textContent = state.traced ? "Hide the answer" : "Trace them back";
    return;
  }
  if (a === "switch") {
    gallery.showModal();
    scene.classList.add("dim");
    sky.sync();
    return;
  }
  if (a === "invite") return prepareInvite();
  if (a === "copy") {
    const copy = $("#message").innerText;
    try {
      await navigator.clipboard.writeText(copy);
      b.textContent = "Copied ✓";
    } catch {
      const r = document.createRange();
      r.selectNodeContents($("#message"));
      const s = getSelection();
      s.removeAllRanges();
      s.addRange(r);
      b.textContent = "Text selected · Copy manually";
    }
    return;
  }
  if (a === "save") {
    const parts = [
      ...panel.querySelectorAll(
        ".kicker:not(.puzzle *),h1,.scoreline,.watches,p:not(details p, .puzzle p),li",
      ),
    ].map((el) => el.innerText);
    const text = [
      "Geminids 2026 · Saved snapshot · All times IST",
      source(state.trip.n) +
        ". Saved " +
        stamp(Date.now()) +
        ". Recheck before heading out.",
      ...parts,
      ...(state.area
        ? [...panel.querySelectorAll(".resources a")].map(
            (a) => a.innerText + " " + a.href,
          )
        : []),
      "Watch a wide stretch of sky away from lights. Give your eyes about 30 minutes to adjust. Sightings vary. No access or bookings verified.",
    ].join("\n\n");
    const url = URL.createObjectURL(
        new Blob([text], { type: "text/plain;charset=utf-8" }),
      ),
      anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "Geminids-plan.txt";
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    b.textContent = "Download again";
    return;
  }

  if (a.startsWith("area-"))
    return go("away", { area: state.trip.areas[Number(a.slice(5))].name });
  if (a === "best-local") return display({ ...state, hour: null });
  if (a === "local") return go("plan", { area: null });
  go(a);
});
stack[0] = state;
render();
async function followPlan(hash) {
  const plan = readPlan(hash);
  history.replaceState(0, "", location.pathname);
  try {
    if (!plan) throw Error();
    const towns = await get("india.json");
    const [, name, lat, lon] = towns.find(([id]) => id === plan.id);
    if (index === 0 && !input()?.value)
      await select({ name, lat, lon }, plan.day, false, plan);
  } catch {
    if (input())
      message("We couldn’t open this plan. Search for a town to start again.");
  }
}
if (!redirectToMap) {
  opening(sky, showScreen);
  if (location.hash.startsWith("#g26")) void followPlan(location.hash);
  if (location.hash.startsWith("#area-")) {
    const hash = location.hash;
    history.replaceState(0, "", location.pathname);
    import("./world-travel.mjs")
      .then((m) => m.sharedArea(hash))
      .then(({ site, at }) => {
        if (index === 0 && !input()?.value)
          return selectWorld(site, at, false, at);
      })
      .catch(() => {
        if (input() && !input().value)
          message("This area plan is unavailable. Search for a city instead.");
      });
  }
  if (location.hash.startsWith("#world-")) {
    const plan = readWorldPlan(location.hash);
    history.replaceState(0, "", location.pathname);
    directoryWorld()
      .then(({ cities }) => {
        if (index !== 0 || input()?.value) return;
        const site = cities.find((c) => c.id === plan?.id);
        if (site) return selectWorld(site, plan.at, false, plan.at);
        message("This link is invalid. Search for a city instead.");
      })
      .catch(() => message("The city list didn’t load. Try searching again."));
  }
}
