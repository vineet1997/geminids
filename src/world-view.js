import { localDate, windowText, nightOptions } from "./world.mjs";
import { destinationTools } from "./world-options.js";
const escape = (s) => s.replace(/[<>&"]/g, "");
const date = (night) =>
  localDate("UTC", night, { month: "short", day: "numeric", weekday: "short" });
const percent = (n) => Math.round(n) + "%";
const points = (n) => (n / 10).toFixed(1);

function advice(c, ceiling) {
  if (c.split)
    return "The cloud forecasts disagree about whether this hour is worth planning around. Check the sky before heading out.";
  if (Math.min(c.gfs, c.ifs) >= 95)
    return "Both forecasts show almost solid cloud. I’d stay in unless you see a break.";
  const limit = {
    cloud: "Clouds may hide much of the shower.",
    sky:
      c.moon > 0
        ? "Moonlight and city glow wash out faint streaks."
        : "City lights hide faint meteors. Face away from lamps.",
    air:
      c.vis < 2
        ? "Poor visibility may hide the shower."
        : "Haze can hide faint streaks.",
    twilight: "Twilight washes out faint meteors.",
    radiant: "The point the meteors seem to come from is low in the sky.",
  }[c.reason];
  if (c.low >= 30 && ceiling < 50 && c.low >= ceiling * 0.85)
    return "Close to the best this latitude allows. The shower stays low, so find a wide view of the sky.";
  if (c.low < 30)
    return limit + " You might not see a meteor, even in an hour.";
  return (
    (c.low >= 50
      ? "Give yourself an hour under open sky. "
      : "Look for the brighter streaks. ") + limit
  );
}

export function worldView(state, ui, now) {
  const { site, world, sharedAt, at } = state;
  const { btn, metrics, note, puzzle } = ui;
  const name = escape(site.name),
    label = escape(site.label),
    zone = site.zone;
  const heading = `<h1 tabindex="-1" class="${name.length > 14 ? "long-name" : ""}">${name}</h1>`;
  const location = `<small class="city-label">${site.private ? label : label + (site.areaKey ? " · Town area" : " · City centre")}</small>`;
  const retry = btn("world-refresh", "Check again");
  const runs = world.meta.runs;
  const stamp = (t) => localDate(zone, t) + " local time";
  const credit = note("NOAA + ECMWF · Oldest run " + stamp(world.oldest));
  if (now - world.oldest > 18 * 3600000)
    return (
      heading +
      location +
      "<p>This forecast is over 18 hours old. I’ve paused suggestions until fresher data arrives.</p>" +
      credit +
      retry
    );
  const nights = nightOptions(world.checks, now);
  const chosen = nights.find((n) => n.rows.some((c) => c.at === at));
  if (!chosen && at)
    return (
      heading +
      location +
      `<p>The selected hour (${localDate(zone, at)}) has passed or is outside this forecast. All times are local to ${name}.</p>` +
      btn("world-reset", "Check remaining hours")
    );
  if (!nights.length) {
    const left = world.checks.filter((c) => c.at >= now);
    const text = !left.length
      ? "The last forecast hour for this year’s guide has passed."
      : left.every((c) => c.sun >= -12)
        ? "The Sun stays too close to the horizon for a dark viewing window here. A trip away from streetlights won’t fix the twilight."
        : "There’s no hour in this forecast when the sky is dark enough and the Geminids’ starting point is above the horizon together.";
    return heading + location + "<p>" + text + "</p>" + credit + puzzle();
  }
  const active = chosen || nights[0];
  const c = active.rows.find((c) => c.at === at) || active.winner;
  const picker =
    nights.length > 1
      ? `<label class="night-picker">Night of <select class="hour-select" id="world-date">${nights.map((n) => `<option value="${n.winner.at}" ${n === active ? "selected" : ""}>${date(n.night)}</option>`).join("")}</select></label>`
      : "";
  const cityZone = localDate(zone, c.at, {
    hour: "numeric",
    timeZoneName: "shortOffset",
  })
    .split(" ")
    .at(-1);
  const shared = sharedAt === c.at;
  const title = shared
    ? "Shared hour · Updated outlook"
    : c === active.winner && c.low >= 30
      ? "Best conditions"
      : c === active.winner
        ? "No strong hour this night"
        : "Selected hour";
  const hours = `<select id="world-hour" class="home-hour" aria-label="Viewing window in ${name} local time">${active.rows.map((h) => `<option value="${h.at}" ${h === c ? "selected" : ""}>${windowText(zone, h.at, now)}${h === c ? "" : " · " + points(h.low) + "/10"}</option>`).join("")}</select>`;
  const relative =
    active.ceiling < 50 && active.ceiling >= 1
      ? `<p class="city-limit">Even without clouds, haze or lights, the shower’s angle and twilight limit these hours to about ${points(active.ceiling)}/10.</p>`
      : "";
  const report = `<details><summary>How we worked this out</summary>
    <p>At ${stamp(c.at)}, NOAA predicts ${percent(c.gfs)} cloud and ECMWF predicts ${percent(c.ifs)}. Their scores are ${points(c.g)}/10 and ${points(c.i)}/10. We use the lower score. Each hour is sampled at its midpoint.</p>
    <p>The Geminids’ starting point is ${Math.round(c.radiant)}° above the horizon. We include twilight, moonlight, the 2025 <a href="https://djlorenz.github.io/astronomy/lp/">Lorenz skyglow estimate</a> (${site.mag.toFixed(2)} mag/arcsec²), haze (AOD ${c.aod.toFixed(2)}) and visibility (${c.vis.toFixed(1)} km). Temperature ${Math.round(c.temp)}°C and humidity ${percent(c.rh)} are for comfort only.</p>
    <p>${site.private ? "Sky glow is modelled in roughly 1 km cells. The time zone is estimated on your device. Check the clock near borders." : 'Conditions at the <a href="https://www.geonames.org/">GeoNames</a> city centre can differ from your street.'} Weather grids are 0.25° apart. We interpolate the three-hourly ECMWF cloud and aerosol forecasts. This index describes viewing conditions, not meteor counts or changing shower activity.</p>
    <p>Local issue times · NOAA GFS ${localDate(zone, runs.gfs)}, GEFS ${localDate(zone, runs.aod)}, <a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">ECMWF IFS</a> ${localDate(zone, runs.ifs)}. Adapted ECMWF open data © ECMWF 2026, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.</p>
    ${btn("world-refresh", "Refresh forecast", "text")}</details>`;
  const preparation =
    c.low < 30 ? "If you’re still awake" : "Your hour outside";
  ui.setPicker?.(picker);
  return `<div class="verdict"><div>${heading}${location}
    <div class="scoreline"><span class="points">${points(c.low)}<span>/10</span></span><span><b>${c.label}${c.split ? "" : " viewing"}</b><small>${title}</small></span></div>
    <div class="city-time">${hours}<small>${site.private ? "Local" : name} time · ${cityZone}</small></div>
    <p class="outlook">${advice(c, active.ceiling)}</p>
    ${metrics(site.mag, { ...c, gfs: Math.round(c.gfs), ifs: Math.round(c.ifs), moon: c.moon > 0 })}</div>
    <div class="night-choices city-plan"><h2>${preparation}</h2>
    <p>${c.low < 30 ? (Math.max(c.gfs, c.ifs) > 70 ? "Skip the alarm. If there’s a break in the clouds, look up away from streetlights." : "Skip the alarm. Try a short watch somewhere with a wide view, away from streetlights.") : "Find a wide view away from lamps. Give your eyes 20–30 minutes to adjust, then take in the whole sky."}</p>
    ${relative}
    ${site.areaKey ? destinationTools(site, c.night, ui.provider) : typeof __PLANNER_ENABLED__ !== "undefined" && __PLANNER_ENABLED__ ? btn("travel-map", "Find a better sky") + "<small>Explore by drive time · Google Maps gets your start</small>" : btn("world-find", "Compare skies in nearby towns")}
    <div class="world-tools">${btn("world-map", "Explore the sky", "text")}
    ${site.private ? btn("pin-maps", (ui.mapsIcon ?? "") + "Open pin in Google Maps ↗", "text pin-maps") : btn("world-share", site.areaKey ? "Share this plan" : c.low < 30 ? "Share this forecast" : "Share this viewing hour", "text")}</div>
    <div id="world-status" role="status"></div>
    ${btn("outside", "Try the shooting star puzzle", "text")}</div></div>
    <div class="receipts">${credit}${report}</div>`;
}
