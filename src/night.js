import "./night.css";
import { showScreen } from "./analytics";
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
const data = Object.create(null),
  trips = Object.create(null);
const atlas = createAtlas(scene, data, trips);
let state = {
  page: "start",
  area: null,
  hour: null,
  town: null,
  dim: false,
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
const clock = (h, minute = "") =>
  ((h + 7) % 12) + 1 + minute + (h < 4 ? " pm" : " am");
const windowName = Array.from({ length: 9 }, (_, h) =>
  h === 3 ? "11 pm to midnight" : clock(h).split(" ")[0] + "–" + clock(h + 1),
);
const chosen = (name) =>
  state.hour === null ? data[name].windows : [state.hour];
function chooser() {
  return `<select class="hour-select" aria-label="Choose best hours or compare all places at one time"><option value="best">Best hours</option>${windowName.map((_, i) => (i < trips[state.town].first ? "" : `<option value="${i}" ${i === state.hour ? "selected" : ""}>${clock(i)}</option>`)).join("")}</select>`;
}

function watchLine(name, h) {
  const c = data[name].checks[h];
  return `<div class="scoreline"><span class="points">${(c.low / 10).toFixed(1)}<span>/10</span></span><span><b>${c.label} ${c.split ? "" : "viewing"}</b><small>${c.split ? "Check" : "Best hour"} · ${nightName(trips[state.town].n.day + Number(h >= 4))} · ${watchTime(h)} IST</small></span></div>`;
}
function calendarHour(day, h) {
  return nightName(day + Number(h >= 4)) + " · " + windowName[h];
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
    "Travel for darker skies",
    "City lights",
  ],
  cloud: [
    "Clouds could block most of the sky, even away from town.",
    "Travel for clearer skies",
    "Cloud cover",
  ],
  aod: [
    "Haze can hide a faint meteor even where the sky is dark.",
    "Travel for less haze",
    "Haze",
  ],
  vis: [
    "Poor visibility makes faint streaks hard to spot.",
    "Travel for clearer skies",
    "Low visibility",
  ],
  moon: [
    "Moonlight washes out the faintest streaks.",
    "Explore better skies elsewhere",
    "Moonlight",
  ],
  radiant: [
    "The shower is still low in the sky.",
    "Travel for a better view",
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
function forecastRow(town) {
  const p = data[town],
    c = p.checks[trips[town].homeHour];
  return (
    '<div class="metrics">' +
    [
      [
        "building-2",
        "Sky glow",
        p.mag < 19 ? "Bright" : p.mag < 21 ? "Moderate" : "Low",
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
    { length: 480 },
    () =>
      `<circle cx="${rnd() * 900 - 150}" cy="${rnd() * 900 - 300}" r="${0.35 + rnd() ** 7 * 1.5}" opacity="${0.2 + rnd() * 0.65}" />`,
  ).join("");
  const trails = [
    [195, 1.09],
    [156, 0.85],
    [208, 1.05],
    [163, 0.87],
  ];
  return `<svg id="skyLesson" aria-label="Diagram showing four meteor trails pointing back to Gemini" role="img" viewBox="0 0 600 350" preserveAspectRatio="xMidYMid meet" fill="#fff"><defs><linearGradient id="streak"><stop stop-color="#efffff" stop-opacity=".12"/><stop offset="1" stop-color="#fff"/></linearGradient></defs>${stars}<g transform="translate(300 174)">${trails
    .map(([len, s], idx) => {
      const angle = [20, 145, 203, 317][idx];
      return `<g transform="rotate(${angle})"><path class="rays" d="M 16 0 H ${len * 0.52}" stroke="#ffda98" stroke-width="2" stroke-dasharray="4 7"/><path d="M ${len * 0.46} 0 L ${len * s} -2 L ${len * s} 2Z" fill="url(#streak)"/><circle cx="${len * s}" cy="0" r="3" /></g>`;
    })
    .join("")}
 <g class="rays"><circle r="11" stroke="#ffda98" stroke-width="2" fill="none"/><text fill="#ffda98" font-size="24" text-anchor="middle" y="-49">Gemini</text></g></g></svg>`;
}
const lesson = document.createElement("div");
lesson.innerHTML = skyDiagram();
scene.append(lesson);
function drawScene() {
  const { page, town, area, dim, traced } = state;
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
    !!town && ["home", "plan"].includes(page) && trips[town].factor === "sky",
  );
  lesson.hidden = page !== "outside";
  lesson.id = "lesson";
  scene.classList.toggle("dim", page === "home" && dim);
  sky.sync();
  if (page === "home" && trips[town].factor === "sky")
    overlay.innerHTML =
      btn(
        "switch",
        dim ? icon("sun") + " Lights on" : icon("moon") + " Lights off",
        "toggle",
      ) +
      `<small aria-live="polite">${dim ? "Illustration · Less city glow." : ""}</small>`;
  else if (page === "outside") {
    scene
      .querySelectorAll(".rays")
      .forEach((r) => (r.style.opacity = traced ? 1 : 0));
    overlay.innerHTML =
      btn(
        "trace",
        traced ? "Hide the guides" : "Trace the streaks back",
        "toggle",
      ) + "<small>Illustration · No compass needed</small>";
  } else overlay.innerHTML = "";
}
function nightChoice(action, sceneName, title, detail) {
  return btn(
    action,
    `<img class="vignette" width="64" height="49" alt="" src="/${sceneName}.svg"><span>${title}<small>${detail}</small></span>`,
    "choice night-choice",
  );
}
function welcome() {
  return `<div class="kicker">India <span>✦</span> 12 – 16 December 2026</div>
 <h1 tabindex="-1">Catch a <em>shooting star.</em></h1>
 <p class="promise">Find the best time and place to watch the Geminid meteor shower, close to home or a little farther away.</p>
 <div class="search-area">
 <label for="query" class="sr">Where are you starting from?</label>
 <div class="searchbar"><i data-glyph="search" aria-hidden="true"></i>
 <input id="query" role="combobox" aria-autocomplete="list" aria-controls="matches" aria-expanded="false" autocomplete="off" placeholder="Search your town" aria-describedby="privacy" />
 ${btn("gps", '<i data-glyph="locate-fixed" aria-hidden="true"></i>Use my location', "location")}</div>
 <div id="matches" role="listbox" aria-label="Matching towns"></div>
 <div id="message" role="status"></div>
 </div>
 <small class="sr" id="privacy">You can also enter coordinates. Your exact location stays on this device. We request regional data.</small>
 <button class="method" popovertarget="method">How we read the sky <span aria-hidden="true">＋</span></button>
 <div popover id="method"><button popovertarget="method" popovertargetaction="hide" aria-label="Close">×</button>
 <h2>A little dust, <em>a lot of light.</em></h2>
 <p>Each December, Earth crosses a trail of asteroid dust. A single grain can draw a streak across the sky. We call this shower the Geminids.</p>
 <p>For each hour we check cloud, haze, visibility, sky glow, moonlight, twilight and the shower’s height. We show the lower of two forecast scores. Even a perfect sky can’t guarantee a sighting.</p>
 <small>NOAA · ECMWF · 2025 Lorenz light atlas</small>
 <p>We load regional sky data. Your exact location stays on this device. We use Vercel Analytics to count which screens people reach. These counts exclude search text, coordinates and invitation text.</p></div>`;
}
function resources(town, area) {
  const { maps, airbnb, hotels } = travelLinks(
    data[town],
    data[area],
    trips[town].n.day,
  );
  const external = (url, label, brand) =>
    `<a href="${url.replaceAll("&", "&amp;")}" target="_blank" rel="noopener noreferrer">${provider(brand)}${label}${icon("arrow-up-right", 14)}</a>`;
  return `<div class="resources">
 <div><span>${data[town].private ? "Check route" : "Drive from " + town}</span>${external(maps, "Google Maps", "maps")}</div>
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
function watchOptions(area) {
  return `<div class="watches">${chosen(area)
    .filter((h) => h !== null)
    .map(
      (h) =>
        `<div><small>${nightName(trips[state.town].n.day + Number(h >= 4))}</small><b>${watchTime(h)}</b><strong>${points(data[area].checks[h].low)}</strong><small>${data[area].checks[h].label} · ${data[area].checks[h].temp}°C</small></div>`,
    )
    .join("")}</div>`;
}
function planTools() {
  return `<div class="tools">${link("outside", '<i data-glyph="eye"></i>How to watch')}${link("invite", '<i data-glyph="send"></i>Invite someone')}${link("save", '<i data-glyph="download"></i>Save offline')}</div>`;
}
function render(adjusting = false) {
  const { town, page, area } = state;
  drawScene();

  const trip = state.trip,
    options = trip?.areas ?? [],
    visit = options.find((p) => p.name === area);
  const localHour = trip?.homeHour,
    home = trip?.home.checks[localHour],
    day = trip?.n.day;
  const reason = home ? condition(home) : "";
  const local = !area;
  const date = day ? dates(day) : "";
  const fresh = trip ? note(source(trip.n)) : "";
  let html = "";
  switch (page) {
    case "start":
      html = welcome();
      break;
    case "loading":
      html =
        head(
          "Geminids · " + dates(state.day),
          "Checking the sky over <em>" + state.site.name + ".</em>",
        ) +
        '<p role="status">Comparing two cloud forecasts with haze, sky glow and the height of the shower.</p>';
      break;
    case "error":
      html =
        head("Forecast unavailable", "Let’s try <em>again.</em>") +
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
    case "home":
      html = `<div class="verdict"><div>
      ${head("Geminids · " + date, town)}
      ${watchLine(town, localHour)}
      <p>${reason}</p>
      ${forecastRow(town)}
      ${home.split ? btn("retry", "Check again") : ""}
      </div>
      <div class="night-choices" role="group" aria-label="Choose how to spend the night">
      <h2>Where will you <em>watch?</em></h2>
      ${nightChoice("local", "terrace", "Stay close to home", "Get your terrace ready")}
      ${nightChoice("places", "hills", "Travel for a better view", "Compare places on the map")}
      </div></div>
      <div class="receipts">${fresh}${nightPicker(day)}${evidence()}</div>`;
      break;
    case "finding":
      html =
        head(date + " · From " + town, "Looking for <em>better skies.</em>") +
        '<p role="status">Checking where conditions improve for two hours in a row within 350 km.</p>';
      break;
    case "missing":
      html =
        head(date + " · From " + town, "The area list <em>didn’t load.</em>") +
        btn("find", "Try again") +
        link("local", "Watch close to home");
      break;
    case "empty":
      html =
        head(date + " · From " + town, "No clear gain <em>nearby.</em>") +
        `<p>${trip.first === 8 ? "Only one check remains. We need two to compare trips." : `None of the ${trip.count} places we checked within 350 km showed a clear improvement for two checks in a row.`}</p>` +
        btn("local", "Watch close to home") +
        evidence(true) +
        nightPicker(day);
      break;
    case "places":
      html =
        head(
          "From " + town + " · " + date + " · IST",
          "Find a <em>better sky.</em>",
        ) +
        `<p class="compare-intro">${state.hour === null ? "Best hours for each place, scored out of 10 using weather, sky glow and the shower’s height." : "The map and scores show " + calendarHour(day, state.hour) + " at every spot. Higher scores mean better viewing."}</p>` +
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
        evidence(true) +
        link("local", "Watch close to home");
      break;
    case "away":
      html =
        head(
          date + " · " + visit.km + " km straight line · IST",
          `A night near <em>${area}</em>`,
        ) +
        watchOptions(area) +
        `<p class="watch-tip">${viewingNote(area)} Give your eyes 30 minutes in the dark before you start.</p>` +
        resources(town, area) +
        note(
          "The pin marks the area. Confirm the exact spot and after-dark access. For stays, check " +
            date +
            " and ask about outdoor lights.",
        ) +
        planTools() +
        evidence(true);
      break;
    case "plan":
      html =
        head(town + " · " + date, "A night on <em>the terrace.</em>") +
        watchLine(town, localHour) +
        `<p>About ${home.temp}°C at ${clock(localHour, ":30")}. ${reason}</p>` +
        steps([
          [
            "Settle in when you can",
            "Use a terrace or courtyard you can access. Bring a blanket and turn away from lamps.",
          ],
          [
            "Look wide",
            "After half an hour in the dark, lean back and take in the whole sky. No telescope needed.",
          ],
        ]) +
        planTools() +
        (options.length
          ? link("places", "Compare places outside " + town + " on the map")
          : "") +
        evidence();
      break;
    case "invite":
      html =
        head("Preview · Nothing sent", "Who would you <em>look up with?</em>") +
        `<p id="message" class="message">${
          local
            ? `Chai under the Geminids? Let’s try the terrace on ${calendarHour(day, localHour)} IST. Bring a blanket. ${home.split ? "The cloud forecasts disagree, so let’s check again first." : home.low < 30 ? "We might not see any meteors, but we can still look up together." : "Let’s give our eyes half an hour to adjust first."}`
            : `Want to watch the Geminids near ${area}? We could watch on ${chosen(
                area,
              )
                .filter((h) => h !== null)
                .map((h) => calendarHour(day, h))
                .join(
                  " or ",
                )} IST. ${state.hour !== null && data[area].checks[state.hour].split ? "Cloud forecasts disagree. Let’s recheck before deciding. " : ""}We’d need to check the route and find a spot we can use after dark.`
        }</p>` +
        note(
          "2026 · Times in IST · " +
            source(trip.n) +
            ". Recheck before making plans.",
        ) +
        btn("copy", "Copy invitation") +
        link("back", "Back to my plan");
      break;
    case "outside":
      html =
        head("Watching the Geminids", "Let your eyes <em>wander.</em>") +
        `<p>Lean back and take in as much sky as you can. Give your eyes about 30 minutes away from bright lights, including this screen.</p>
 <p id="explain">${state.traced ? "The trails point back towards Gemini. That’s how the shower got its name. You can see streaks far from Gemini too." : "A little puzzle before you put your phone away. The streaks go in different directions. Can you see what they have in common?"}</p>` +
        note(astro);
      break;
  }
  panel.dataset.page = page;
  panel.classList.toggle("adjusting", adjusting);
  panel.innerHTML =
    (index ? btn("back", icon("arrow-left", 18) + " Back", "back") : "") +
    html +
    (["plan", "away", "places"].includes(page) ? fresh : "");
  if (page === "start") setupSearch();
  panel
    .querySelector("details")
    ?.addEventListener("toggle", (e) =>
      document.body.classList.toggle("reading", e.target.open),
    );
  document.body.classList.remove("reading");
  paint();
  if (adjusting) {
    panel.querySelector(".hour-select").focus({ preventScroll: true });
    return;
  }
  panel.querySelector("h1").focus({ preventScroll: true });
  window.scrollTo(0, 0);
  if (page !== "start" && !redirectToMap) showScreen(page);
}

const el = (id) => document.getElementById(id);
const input = () => el("query");
const esc = (name) => name.replace(/[<>&"]/g, "");
let cities,
  loadingCities,
  options = [],
  focusIndex = 0,
  hidden = false;
let active;
function nightPicker(day) {
  const days = [12, 13, 14, 15].filter((d) => +timeUTC(d, 8) >= Date.now());
  return days.length < 2
    ? ""
    : `<label class="night-picker">Observing night <select class="hour-select" id="date">${days.map((d) => `<option value="${d}" ${d === day ? "selected" : ""}>${dates(d)}</option>`).join("")}</select></label>`;
}
function message(s) {
  if (el("message")) el("message").textContent = s;
}
function directory() {
  if (cities || loadingCities) return;
  loadingCities = get("cities.json")
    .then((list) => {
      cities = [...extra, ...list];
      if (input()) suggest();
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
  const invalid = point && !inside(point.lat, point.lon);
  options =
    hidden || invalid ? [] : point ? [point] : q ? search(cities ?? [], q) : [];
  focusIndex = 0;
  el("matches").innerHTML = options
    .map(
      (v, i) =>
        `<button type="button" id="opt${i}" role="option" tabindex="-1" data-act="pick-${i}"><b>${esc(v.name)}</b><small>${v.lat.toFixed(3)}° N · ${v.lon.toFixed(3)}° E</small></button>`,
    )
    .join("");
  input().setAttribute("aria-expanded", String(!!options.length));
  highlight();
  message(
    !q || hidden || options.length
      ? ""
      : invalid
        ? "Coverage is 5–40° N, 65–100° E. Try another point."
        : !cities
          ? "Loading towns…"
          : "No match. Try another spelling or enter latitude, longitude.",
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
  hidden = false;
  field.onfocus = () => {
    directory();
    hidden = false;
    suggest();
  };
  field.oninput = () => {
    hidden = false;
    directory();
    suggest();
  };
  field.onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      hidden = true;
      suggest();
    }
    if (e.key === "Enter" && options.length) {
      e.preventDefault();
      select(options[focusIndex]);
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
    directory();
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
        i < index && entry.trip === state.trip && entry.page === page,
    );
    if (earlier >= 0) return history.go(earlier - index);
  }
  if (page === "places" && !state.trip?.areas.length) return find();
  display({ ...state, page, dim: false, traced: false, ...patch });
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
async function select(p, day = startDay(Date.now()), replace = false) {
  if (!inside(p.lat, p.lon))
    return message("This point is outside coverage. Try a town in India.");
  const signal = controller();
  const site = { ...p, name: esc(p.name) };
  display(
    { page: "loading", town: null, area: null, hour: null, site, day },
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
        page: trip.status === "current" ? "home" : "dated",
      },
      true,
    );
  } catch (error) {
    if (!signal.aborted) display({ ...state, page: "error" }, true);
  }
}
async function find() {
  const signal = controller(),
    trip = state.trip;
  display(
    { ...state, page: "finding", area: null, hour: null },
    state.page === "missing",
  );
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
function current() {
  const { trip, page } = state;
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
  if (!Number.isInteger(i) || !stack[i]) return;
  active?.abort();
  state = stack[(index = i)];
  if (state.trip) activate(state.trip);
  if (state.page === "loading") return select(state.site, state.day, true);
  if (state.page === "finding") {
    state.page = "missing";
    return find();
  }
  if (current()) render();
};
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) void recheck();
});
setInterval(current, 30000);
panel.addEventListener("change", (e) => {
  if (!current()) return;
  if (e.target.id === "date")
    return select(state.site, Number(e.target.value), true);
  if (!e.target.matches(".hour-select")) return;
  state.hour = e.target.value === "best" ? null : Number(e.target.value);
  render(true);
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button[data-act]");
  if (!b) return;
  const a = b.dataset.act;
  if (a === "back") return history.back();
  if (!current()) return;
  if (a === "gps") {
    b.disabled = true;
    message("Finding you… Your exact location stays on this device.");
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
  if (a.startsWith("pick-")) return select(options[Number(a.slice(5))]);
  if (a === "retry")
    return select(state.site, Math.max(state.day, startDay(Date.now())), true);
  if (a === "find") return find();
  if (["copy", "save", "invite"].includes(a) && !(await recheck())) return;
  if (a === "switch" || a === "trace") {
    const field = a === "switch" ? "dim" : "traced";
    state[field] = !state[field];
    drawScene();
    if (field === "traced")
      $("#explain").textContent = state.traced
        ? "The trails point back towards Gemini. That’s how the shower got its name. You can see streaks far from Gemini too."
        : "The streaks go in different directions. Can you see what they have in common?";
    overlay.querySelector("button").focus({ preventScroll: true });
    return;
  }
  if (a === "copy") {
    const copy =
      $("#message").innerText +
      "\n2026 · IST · " +
      source(state.trip.n) +
      ". Recheck conditions.";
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
        ".kicker,h1,.scoreline,.watches,p:not(details p),li",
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
  if (a === "local") return go("plan", { area: null, hour: null });
  go(a);
});
stack[0] = state;
render();
if (!redirectToMap) opening(sky, showScreen);
