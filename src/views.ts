import { icon, type Glyph } from "./icons";
import {
  choose,
  dayNames,
  nightName,
  sessionLabel,
  oldest,
  stale,
  stamp,
  time,
  when,
  type Check,
  type NightOption,
  type Site,
  type loadPoint,
} from "./point";
import { rating, timeUTC } from "./model";
import { searchAreas, type Row, type Match } from "./nearby";
import { nearbyName, type ContextMap } from "./sky-map";
export const esc = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const btn = (action: string, label: string, cls = "") =>
  `<button type="button" data-action="${action}" class="${cls}">${label}</button>`;
export const primary = (act: string, text: string) =>
  btn(act, text + icon("arrow-right", 19), "primary");
const mapButton = btn("map", icon("map") + " Map");
export const back = btn("back", icon("arrow-left") + " Back");
const showerOpening = (now: number) =>
  now >= Date.UTC(2026, 11, 4) && now <= +timeUTC(15, 8)
    ? "Right now, Earth is crossing an asteroid’s trail of dust."
    : "Every December, Earth crosses an asteroid’s trail of dust.";
export const home = (
  query: string,
  returning: boolean,
) => `<div class="welcome">
 <div class="night"><div class="bar">${returning ? back : "<strong>" + icon("sparkles", 20) + " Geminids</strong>"}${mapButton}</div>
 <figure class="invite">
 <blockquote cite="https://poets.org/poem/falling-star">“Good only to<br> make wishes on <em>And then forever<br> to be gone.”</em></blockquote>
 <figcaption>Sara Teasdale · <cite><a href="https://poets.org/poem/falling-star" target="_blank" rel="noopener noreferrer">The Falling Star</a></cite></figcaption>
 </figure></div>
 <section><div class="opening">
 <div class="eyebrow">India · Nights of 13 &amp; 14 Dec 2026</div>
 <h1 class="intro">How many wishes can you make <em>in one night?</em></h1>
 <p class="promise">${showerOpening(Date.now())} As the grains burn up overhead, we see shooting stars. That’s the <strong>Geminid meteor shower</strong>. Under clear, dark skies in India, you can watch it without a telescope.</p>
 </div>
 <label for="query" class="prompt">Find out when and where to watch</label>
 <label class="query">${icon("search", 21)}<input id="query" type="search" value="${esc(query)}" placeholder="Find your town or city" aria-label="Town, city or latitude and longitude" role="combobox" aria-autocomplete="list" aria-controls="matches" aria-expanded="false" autocomplete="off" spellcheck="false"></label>
 <div id="matches" role="listbox" aria-label="Places"></div><div id="message" role="status"></div>
 <div class="actions">${btn("gps", icon("locate-fixed") + " Use my location")}${btn("example", "See an example " + icon("arrow-right", 15), "gold")}</div>
 <div class="foot">No GPS needed. A town or coordinates will do.</div>
 <div class="credit">NOAA &amp; ECMWF forecasts · Lorenz 2025 light map</div></section></div>`;
export const privacy = `<section class="pad"><h2>Use your location?</h2><p>Your position stays on this device for the calculation. The map host can see which area tiles you load. Roads, if enabled, request tiles from another provider.</p>${primary("locate", "Continue") + btn("dismiss", "Search instead", "wide")}</section>`;
export const status = (title: string, msg: string, retry = false) =>
  `<div class="spot"><div class="bar">${back}${mapButton}</div><section class="pad" role="status">${icon("cloud-moon", 32)}<h1>${title}</h1><p>${msg}</p></section></div><section class="pad">${retry ? primary("reload", "Try again") + btn("search", "Search another town", "wide") : btn("back", "Cancel", "wide")}</section>`;

export type Data = Awaited<ReturnType<typeof loadPoint>>;
export type Selection = {
  p: Site;
  day: number;
  end: number;
  manual?: number;
  data: Data;
  checked?: string;
  areas?: Row[];
  areaError?: boolean;
  geo?: ContextMap;
};
const until = (end: number) =>
  end === 3 ? "midnight" : end === 5 ? "2 am" : "4:30 am";
export function plan(day: number, end: number) {
  return `<section class="pad"><div class="bar"><h2>Choose your night</h2>${btn("dismiss", icon("x") + " Close")}</div>
 <form id="plan"><fieldset><legend>Evening of December 2026</legend>
 ${dayNames
   .slice(0, 4)
   .map(
     (n, i) =>
       `<label><input type="radio" name="day" value="${i + 12}" ${day === i + 12 ? "checked" : ""}>${n} evening – ${dayNames[i + 1]} morning${+timeUTC(i + 12, 8) < Date.now() ? " · past" : ""}</label>`,
   )
   .join("")}</fieldset>
 <fieldset><legend>How late can you stay up? · IST</legend>${[3, 5, 8].map((e) => `<label><input type="radio" name="end" value="${e}" ${e === end ? "checked" : ""}>Until ${until(e)}</label>`).join("")}</fieldset>
 <button class="primary">Compare these hours ${icon("arrow-right")}</button></form></section>`;
}
export function nightsView(s: Selection) {
  return `<section class="pad"><div class="bar"><h2>Compare nights</h2>${btn("dismiss", icon("x") + " Close")}</div>
 <p class="timing">${esc(s.p.name)} · Until ${until(s.end)} IST</p>
 <div id="nightOptions" role="status">Checking each night here…</div>
 <small>We check every remaining hour up to your cutoff. Times after midnight fall on the next day.</small>
 ${btn("dismiss", "Back to my result", "wide")}</section>`;
}
export function nightOptions(s: Selection, options: NightOption[]) {
  const favourable = options.find((o) => o.status === "fair");
  const title = !options.length
    ? "No hours left in this window."
    : favourable
      ? "First chance rated fair or better in both forecasts"
      : options.some((o) => o.status === "split")
        ? "The forecasts disagree on some hours."
        : options.every((o) => o.status === "weak")
          ? "No remaining night looks promising here."
          : "Some forecasts are unavailable. Try checking again.";
  const rows = options
    .map(({ day, status, check }) => {
      const label = sessionLabel(day, Date.now());
      const detail =
        status === "missing"
          ? "Unavailable"
          : status === "dated"
            ? "Out of date"
            : status === "split"
              ? "Forecasts disagree"
              : status === "weak"
                ? rating(check!.low) + " at best"
                : grade(check!) + " · " + when(day, check!.h);
      const body = `<span><b>${label}${s.day === day ? " · Selected" : ""}</b><span>${detail}</span></span>`;
      return check
        ? btn(
            "evening-" + day,
            body + icon("chevron-right"),
            "travel " + status,
          )
        : `<div class="travel">${body}</div>`;
    })
    .join("");
  return `<p>${title}</p>${rows}`;
}
const limit = (c: Check) =>
  c.reasons
    .join(" and ")
    .replace("A low Geminids radiant", "The low angle of the shower");
const reason = (c: Check) =>
  c.reasons.includes("Light pollution")
    ? "Nearby lights can hide faint meteors."
    : c.reasons.includes("Aerosol haze")
      ? "Haze in the air can hide faint meteors."
      : c.reasons.includes("A low Geminids radiant")
        ? "The point the meteors appear to come from is still low in the sky."
        : c.reasons.includes("Cloud cover")
          ? "Clouds could block much of the sky."
          : limit(c) + " may make meteors harder to see.";
const pct = (v: number) => Math.round(v) + "%";
const grade = (c: Check) =>
  c.low >= 30 && c.low < 35 && !c.range ? "Just inside fair" : c.label;
const score = (c: Check) => Math.round(c.f.score);
const numeric = (x: number) => x.toFixed(1);
const stampLine = (d: Data) =>
  "NOAA + ECMWF · Oldest run issued " + stamp(oldest(d.n));
function advice(s: Selection, now: number) {
  const { day, end, manual, data } = s;
  const { c, eligible, fair, better, split } = choose(
    data.checks,
    now,
    end,
    manual,
  );
  const gone = c.at < now,
    old = stale(data.n, now);
  const next = better
    ? " Both forecasts reach at least " +
      rating(better.low).toLowerCase() +
      " at " +
      time(better.h) +
      "."
    : "";
  const follow = split ? " The forecasts split at " + time(split.h) + "." : "";
  let title = "Meteors may be hard to see here.",
    text = reason(c),
    action = "hours",
    cta = "Compare hours",
    tag = grade(c);
  if (gone) {
    tag = "Past forecast";
    title =
      now > +timeUTC(15, 8)
        ? "The shower forecast has ended."
        : eligible.length
          ? "That check has passed."
          : "No checks left before " + until(end) + ".";
    text = "These are past predictions. Actual conditions may have differed.";
    if (now <= +timeUTC(15, 8)) {
      action = eligible.length ? "auto" : "plan";
      cta = eligible.length ? "See remaining hours" : "Choose another night";
    }
  } else if (old) {
    tag = "Dated snapshot";
    title = "The forecast is out of date.";
    text =
      "The oldest input was issued " +
      stamp(oldest(data.n)) +
      ". We pause advice after 18 hours.";
    action = "reload";
    cta = "Check again";
  } else if (c.split) {
    title = "Clouds make meteor viewing uncertain.";
    text =
      "One predicts " +
      pct(c.f.gfs) +
      " cloud, the other " +
      pct(c.f.ifs) +
      ". Only one reaches fair. Check again before setting out.";
    action = "why";
    cta = "See both forecasts";
  } else if (c.low >= 30) {
    title = "Try watching for meteors at " + time(c.h) + ".";
    text =
      fair.length === 1
        ? "Only this check looks promising in both forecasts. Try a short look nearby rather than a special trip."
        : next.trim() ||
          "Both forecasts support a look. " +
            (c.low < 50
              ? reason(c)
              : "Find a dark spot with a wide view of the sky.") +
            follow;
    action = "watch";
    cta = "How to watch";
  } else if (fair.length) {
    const target = better ?? fair[0];
    title = "Meteors may be easier to see at " + time(target.h) + ".";
    text += " Both forecasts look better then.";
    action = "hour-" + target.h;
    cta = "See " + time(target.h);
  } else {
    const lights = eligible.every((v) => v.reasons.includes("Light pollution"));
    if (lights) title = "City lights make meteors hard to see here.";
    const window =
      end === 8
        ? "through 4:30 am, when our forecast ends."
        : "before your " + until(end) + " cutoff.";
    const outlook = split
      ? "Forecasts disagree at " + time(split.h) + "."
      : "No hour looks promising " + window;
    text =
      (lights ? "" : reason(c) + " ") +
      outlook +
      " If you’re up, try ten minutes under open sky. Any direction away from lamps works. Give your eyes about 30 minutes to adjust if you stay longer.";
    action = "nearby";
  }
  return {
    c,
    title,
    text,
    action,
    cta,
    tag,
    old,
    gone,
    better,
    eligible,
    split,
  };
}
function factors(c?: Check) {
  const f = c?.f;
  const group = (glyph: Glyph, label: string, value: string) =>
    `<span>${icon(glyph, 19)}<span>${label}</span><b>${value}</b></span>`;
  const cloud =
    f && Math.round(f.gfs) !== Math.round(f.ifs)
      ? Math.round(Math.min(f.gfs, f.ifs)) + "–" + pct(Math.max(f.gfs, f.ifs))
      : pct(f?.gfs ?? 0);
  return `<div class="factors">
 ${group("building-2", "Sky glow", f ? (f.sky < 19 ? "Bright" : f.sky < 21 ? "Moderate" : "Dark") : "City lights")}
 ${group("cloud", "Clouds", f ? cloud : "Sky cover")}
 ${group("cloud-fog", "Haze", f ? (f.aod < 0.2 ? "Light" : f.aod < 0.5 ? "Moderate" : "Heavy") : "Air clarity")}
 ${group("moon", "Moon", f ? (f.moon <= 0 ? "Down" : pct(f.moonLit) + " lit") : "Moonlight")}
 </div>`;
}
const explanation =
  "Dark skies reveal fainter meteors. Clouds, haze and moonlight can hide them. We check two cloud forecasts and how high the shower rises each hour.";
export function loading(p: Site) {
  return `<div class="prelude"><div class="bar">${back}</div><section role="status">
 <div class="eyebrow">${esc(p.name)} · Geminids</div>
 <h1>What makes a good night for meteors?</h1>
 <p>${explanation}</p>
 ${factors()}<div class="progress"></div><b>Checking your sky…</b>
 </section></div>`;
}
function areaMap(s: Selection) {
  return `<figure class="local-map">
 <figcaption><strong>Light pollution</strong><span>2025 · Lorenz atlas</span></figcaption>
 <button type="button" class="terrain" data-action="map" aria-label="Explore light pollution around ${esc(s.p.name)}">
 <span class="here"><i></i><strong>${esc(s.p.name)}</strong></span>
 <span class="expand">${icon("expand", 16)}</span>
 </button>
 <div class="map-key"><div class="legend"><span>Darker sky</span><i></i><span>Brighter sky</span></div>
 <div class="caption">${s.geo ? "" : "Place labels unavailable. "}Darker areas have less skyglow. Open the map to check a spot’s forecast.${s.data.grid.includes(0) ? " Grey means no data." : ""}</div>
 </div></figure>`;
}
export function result(s: Selection, now: number) {
  const { day, p, data, end, manual } = s;
  const { c, title, text, action, cta, tag, old, gone, eligible } = advice(
    s,
    now,
  );
  const near = nearbyName(p, s.geo);
  const scope = p.private ? near || "Selected location" : "Town centre";
  const dateLabel = when(day, c.h);
  const localWindow =
    action === "nearby" && manual === undefined && eligible.length > 1;
  const date = localWindow
    ? (c.h < 4 && end >= 4
        ? nightName(day) + " – " + nightName(day + 1)
        : nightName(day + Number(c.h >= 4))) +
      " · " +
      time(c.h) +
      " – " +
      time(end) +
      " IST"
    : dateLabel;
  const otherDates = data.meta.nights.some(
    (n) => n.day !== day && +timeUTC(n.day, end) >= now,
  );
  const localAction =
    action === "nearby"
      ? otherDates
        ? primary("nights", "Compare nights here")
        : primary("watch", "How to watch from here")
      : primary(action, cta);
  return `<div class="decision">
   <section class="local-core">
   <div class="placebar"><button data-action="search" aria-label="Choose another place. Current place: ${esc(p.name)}">${icon("map-pin", 18)}${esc(p.name)}${icon("chevron-down", 15)}</button><span>${esc(scope)}</span></div>
   <button class="dates" data-action="plan">${icon("calendar-days", 16)}${date}${icon("chevron-down", 14)}</button>
   <details class="how"><summary class="fact-title">What shapes your view · ${time(c.h)}${old || gone ? " snapshot" : ""} ${icon("chevron-down", 15)}</summary><p class="note">${explanation} We look for the first hour both forecasts rate fair or better.</p></details>
   ${factors(c)}
   <div class="verdict"><span class="signal ${old || gone || c.split ? "warning" : c.low >= 30 ? "good" : ""}">${tag} · Geminid meteor shower</span>
   <h1>${title}</h1>
   <p>${text}</p>${localAction}</div>
   </section>
   ${areaMap(s)}
   <section class="local-more">
   ${action === "nearby" ? '<div id="nearby" role="status">' + fallbackView(s, now) + "</div>" : ""}
   ${btn(action === "why" ? "hours" : "why", icon(action === "why" ? "clock-3" : "shield-check", 21) + "<span><b>" + (action === "why" ? "Compare hours" : "Why this result?") + "</b><small>" + stampLine(data) + "</small></span>" + icon("chevron-right", 17), "trust")}
   <div class="spread lower">${btn("plan", icon("clock-3", 16) + " Until " + until(end))}${manual !== undefined ? btn("auto", "Auto-pick hour") : action === "why" || action === "hours" ? btn("reload", "Check again") : btn("hours", "All hours " + icon("arrow-right", 16))}</div>
   ${s.checked ? '<small role="status">' + s.checked + "</small>" : ""}
   <small class="source-note">Hourly estimates · Sightings can vary</small>
   </section></div>`;
}
const spotlight = (
  name: string,
  title: string,
  text: string,
  right: string,
  warn = false,
) =>
  `<div class="spot ${warn ? "warn" : ""}"><div class="bar">${back}<b>${name}</b>${right}</div><section class="pad"><h1>${title}</h1><p>${text}</p></section></div>`;
export function compare(s: Selection, now: number) {
  const { p, day, end, data } = s;
  const { c, old, gone, better, split } = advice(s, now);
  const later = split && split.h > c.h;
  const [title, text] = gone
    ? ["Past forecast.", "Earlier predictions are shown for reference."]
    : old
      ? [
          "Dated snapshot.",
          "A forecast is over 18 hours old. Check again before planning.",
        ]
      : c.split
        ? [
            "This hour is uncertain.",
            "Only one cloud forecast supports a fair view.",
          ]
        : better
          ? [
              "Better at <em>" + time(better.h) + ".</em>",
              "Both forecasts reach at least " +
                rating(better.low).toLowerCase() +
                " then. At " +
                time(c.h) +
                " the rating is " +
                c.label.toLowerCase() +
                ".",
            ]
          : later
            ? [
                "Later hours are uncertain.",
                "The cloud models disagree about reaching fair at " +
                  time(split.h) +
                  ".",
              ]
            : c.h === end
              ? [
                  "Your last check.",
                  "There are no more samples before your " +
                    until(end) +
                    " cutoff.",
                ]
              : c.low < 30
                ? [
                    "Waiting looks unlikely to help.",
                    "No later check reaches fair in both forecasts.",
                  ]
                : [
                    "No need to wait.",
                    "No later check improves the rating supported by both forecasts.",
                  ];
  const groups: Check[][] = [];
  for (const v of data.checks.slice(0, end + 1)) {
    const last = groups.at(-1);
    if (last && last[0].label === v.label && last[0].at < now === v.at < now)
      last.push(v);
    else groups.push([v]);
  }
  const line = (v: Check) =>
    btn(
      "hour-" + v.h,
      `<b>${time(v.h)}</b><span>${v.label}</span><b>${score(v)}/100</b>${icon("chevron-right", 14)}`,
      "hour " + (v.h === c.h ? "picked" : ""),
    );
  return `<div class="detail">${spotlight("Compare hours", title, text, btn("plan", icon("clock-3", 16) + " Cutoff"), c.split)}
 <section class="pad"><div class="spread subtitle"><b>${esc(p.name)}</b><small>${nightName(day)} night · IST</small></div>
 ${groups
   .map((g) => {
     const first = g[0],
       active = g.includes(c);
     return `<details class="group ${active ? "selected" : ""} ${first.at < now ? "elapsed" : ""}"><summary><span><b>${time(first.h)}${g.length > 1 ? " – " + time(g.at(-1)!.h) : ""}</b>
 <small>${first.at < now ? "Past · " : ""}${g.length > 1 ? g.length + " hourly checks" : "One check"}${active ? " · " + time(c.h) + " selected" : ""}</small></span><strong>${first.label}</strong>${icon("chevron-down", 15)}</summary>${g.map(line).join("")}</details>`;
   })
   .join("")}
 <p class="note">Tap a group for individual hours. ${end > 3 ? "After midnight it’s " + nightName(day + 1) + ". " : ""}Scores use mean cloud cover. Ratings reflect both forecasts.</p>
 <small>${stampLine(data)}</small>
 ${primary("why", "Why " + time(c.h) + "?")}${btn("all", "See every hour and score", "wide")}
 </section></div>`;
}
const stat = (label: string, value: string) =>
  `<div class="stat"><span>${label}</span><b>${value}</b></div>`;
export function evidence(s: Selection, now: number) {
  const { p, day, data } = s;
  const { c, gone, old } = advice(s, now),
    { f } = c,
    n = data.n;
  const title = c.split
    ? "The models disagree."
    : limit(c) + (c.reasons.length > 1 ? " limit" : " limits") + " the view.";
  const text =
    (gone ? "Past prediction. " : old ? "Dated snapshot. " : "") +
    (c.split
      ? "Only one forecast reaches fair. A single average would hide that risk."
      : (f.spread >= 30
          ? "Cloud estimates differ by " +
            Math.round(f.spread) +
            " percentage points. "
          : "") +
        "The viewing rating is " +
        grade(c).toLowerCase() +
        ". " +
        reason(c));
  const model = (name: string, v: number, r: number) =>
    `<div class="model"><b>${name}</b><strong>${pct(v)}</strong><small>cloud cover</small><b>${rating(r)} · ${r}/100</b></div>`;
  return `<div class="detail">${spotlight("Why this result?", title, text, mapButton, c.split)}
 <section class="pad"><h2>${esc(p.name)}</h2><small>${nightName(day)} night · ${when(day, c.h)} · ${p.private ? "Selected point" : "Town centre"}</small>
 <div class="models">${model("NOAA GFS", f.gfs, c.g)}${model("ECMWF IFS", f.ifs, c.i)}</div>
 ${stat("Score with mean cloud cover", score(c) + "/100")}
 <p class="note">Only cloud cover changes between these two estimates. Fair starts at 30. This score describes viewing conditions, not a meteor count or a probability.</p>
 ${stat("Sky darkness · 2025", f.sky.toFixed(2) + " mag/arcsec²") + stat("Aerosol haze", f.aod.toFixed(2) + " AOD") + stat("Visibility", numeric(f.vis) + " km") + stat("Moon", numeric(f.moon) + "° · " + pct(f.moonLit) + " lit") + stat("Geminids radiant", numeric(f.radiant) + "°") + stat("Temperature · humidity", numeric(f.temp) + "°C · " + pct(f.rh))}
 <p class="note">Higher sky readings mean darker skies. Temperature and humidity help you dress for the night. Neither changes the score. Local fog, lamps and blocked views can make conditions worse.</p>
 <details><summary>How we calculate it ${icon("chevron-down")}</summary>
 <p class="note">Version 1 · Multiply 100 by clear sky fraction, darkness including moonlight, air clarity, radiant altitude factor and twilight. The lowest factor usually limits the view. Shower activity is held fixed.</p>
 ${Object.entries({ ...f.terms, twilight: f.twilight })
   .map(([k, v]) => stat(k, "× " + v.toFixed(3)))
   .join("")}
 <p class="note">Rounded scores of 0–11 are poor, 12–29 limited, 30–49 fair, 50–69 good and 70–100 excellent. The earliest available hour reaching fair in both models is selected automatically. Open the map’s methodology for the full equations.</p></details>
 <h3>Sources and issue times</h3>
 <p class="note">The local map uses town names from <a href="https://www.geonames.org/">GeoNames</a> and generalised roads, rivers and coasts from <a href="https://www.naturalearthdata.com/">Natural Earth</a>. Use it for orientation only. Sky glow is labelled bright below 19 and dark from 21 mag/arcsec². Haze is light below 0.2 and heavy from 0.5 AOD. These labels summarise the readings.</p>
 ${stat("NOAA GFS", stamp(n.gfs)) + stat("ECMWF IFS", stamp(n.ifs)) + stat("NOAA GEFS", stamp(n.aod))}
 <p class="note"><a href="https://djlorenz.github.io/astronomy/lp/">Lorenz 2025</a> modelled sky brightness at about 1 km. <a href="https://www.nco.ncep.noaa.gov/pmb/products/gfs/">GFS</a>, <a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">IFS</a> and <a href="https://www.nco.ncep.noaa.gov/pmb/products/gens/">GEFS</a> weather and aerosols on a 0.25° grid, roughly 25 km. Some fields interpolate between three-hour forecasts. Astronomy Engine calculates the Sun and Moon.</p>
 ${primary("reload", "Check again")}</section></div>`;
}

export function watching(s: Selection, now: number) {
  const { c } = advice(s, now);
  return `<section class="pad"><div class="bar"><h2>How to watch</h2>${btn("dismiss", icon("x") + " Close")}</div>
 <div class="timing">${esc(s.p.name)} · ${when(s.day, c.h)}</div>
 <p>Find a familiar spot with a wide view and no direct lights. Give your eyes about 30 minutes in the dark. Put the phone away, lean back and take in as much sky as you can.</p>
 <p>Expect about ${numeric(c.f.temp)}°C at that hour. Check for clouds before heading out.</p>
 <small><a href="https://science.nasa.gov/solar-system/meteors-meteorites/geminids/" target="_blank" rel="noopener noreferrer">NASA’s Geminids viewing tips</a></small>
 ${btn("dismiss", "Got it", "primary")}</section>`;
}
export function alternatives(s: Selection, now: number) {
  if (!s.areas || stale(s.data.n, now)) return;
  const near = searchAreas(s, s.areas, 50, now);
  const search = near.best ? near : searchAreas(s, s.areas, 100, now);
  return { near, search };
}
function sampled(n: number, r: number) {
  return n + " named " + (n === 1 ? "area" : "areas") + " within " + r + " km";
}
function pairTime(day: number, h: number) {
  return h === 3
    ? when(day, h) + " and " + when(day, h + 1)
    : nightName(day + Number(h >= 4)) +
        " · " +
        time(h) +
        " &amp; " +
        time(h + 1) +
        " IST";
}
const distanceText = (m: Match) =>
  (m.distance < 1 ? "under 1" : Math.round(m.distance)) +
  " km in a straight line";
export function fallbackView(s: Selection, now: number) {
  if (s.areaError)
    return btn("retryareas", "Nearby check unavailable · Retry", "wide");
  const a = alternatives(s, now);
  if (!a)
    return '<div class="checking">Checking whether travelling would help…</div>';
  const { search } = a,
    m = search.best;
  if (m) {
    const name = esc(m.site.name);
    const nearer =
      !a.near.best && a.near.count
        ? "We checked " +
          a.near.count +
          (a.near.count === 1 ? " place" : " places") +
          " within 50 km. None looked clearly better for two hours in a row. "
        : "";
    return btn(
      "comparearea",
      `<span><b>${m.floor < 35 ? "A trip probably isn’t worth it." : "Better meteor viewing near " + name}</b>
 <span>${nearer}${m.floor < 35 ? name + " (" + distanceText(m) + ") offers only a small improvement." : name + " is " + distanceText(m) + ". Compare the same hours."}</span></span>${icon("chevron-right", 18)}`,
      "travel",
    );
  }
  const last = choose(s.data.checks, now, s.end, s.manual).eligible.length < 2;
  const info = last
    ? "Only one forecast remains. We need two consecutive hours to suggest another area."
    : search.count
      ? "No clear improvement across " +
        sampled(search.count, 100) +
        " at two consecutive hours."
      : "There are no other towns in our India sample within 100 km.";
  return `<div class="local-note"><b>${last ? "Too little time to assess a trip" : "Would travelling help?"}</b><span>${info}</span></div>`;
}
export function comparison(s: Selection, now: number) {
  const a = alternatives(s, now),
    m = a?.search.best;
  if (!m || !a) return;
  const name = esc(m.site.name);
  const rows = [m.h, m.h + 1]
    .map(
      (h) =>
        `<tr><th>${time(h)}</th><td>${s.data.checks[h].label}</td><td>${m.scores[h].label}</td></tr>`,
    )
    .join("");
  const raw = [m.h, m.h + 1]
    .map(
      (h) =>
        `<p class="note"><b>${time(h)} · GFS / IFS</b><br>${esc(s.p.name)} · ${s.data.checks[h].g} / ${s.data.checks[h].i}<br>${name} · ${m.scores[h].g} / ${m.scores[h].i}</p>`,
    )
    .join("");
  return `<section class="pad area"><div class="bar"><b>Same hours · Two places</b>${btn("dismiss", icon("x") + " Close")}</div>
  <h2>${m.floor < 35 ? "No special trip to " + name + " needed." : "Better skies near " + name + "."}</h2>
 <p>${pairTime(s.day, m.h)}</p>
 <table><thead><tr><th>IST</th><th>${esc(s.p.name)}</th><th>${name}</th></tr></thead><tbody>${rows}</tbody></table>
  <p>${name} is ${distanceText(m)}. ${m.floor < 35 ? "It barely reaches fair. That’s worth a look if you’re there, but you could still see no meteors in half an hour." : "Both forecasts favour this area. They can’t predict how many meteors you’ll see."}</p>
 <small>Town centre only. Travel time, night access and local lighting are unverified.</small>
 <details><summary>Why this place? ${icon("chevron-down")}</summary>
 <p class="note">Closest qualifying result among ${sampled(a.search.count, a.search.radius)} in the GeoNames India sample. At both hours, the lower score there must reach fair, beat the higher score here by five points and move up at least one rating. The five-point buffer is a design choice.</p>${raw}<small>${stampLine(s.data)}</small></details>
  ${btn("dismiss", "Back to " + esc(s.p.name), "primary")}
  ${btn("areamap", "Explore " + name + " on the map", "wide")}</section>`;
}
