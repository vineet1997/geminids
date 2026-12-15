import "./drive-view.css";
import { localDate } from "./world.mjs";
import { reachable, rankDrives } from "./drive-options.mjs";

const safe = (text) => String(text).replace(/[<>&"]/g, "");
const coords = (p) => [p.lat, p.lon];
const minute = 60000;
const newTab = 'target="_blank" rel="noopener noreferrer"';

export function driveAction(state, retry = false) {
  const pool = (state.result ?? state.trip)?.pool;
  if (!__DRIVES_ENABLED__ || !pool?.length) return "";
  const origin = state.site.private
    ? "your exact starting point"
    : "the selected town centre";
  return `<div class="drive-entry">
  <button class="drive-check" type="button" data-act="drives" aria-describedby="drive-notice">${retry ? "Check traffic again" : "Compare by drive time"} <span aria-hidden="true">→</span></button>
  <small id="drive-notice">Shares ${origin} and up to ${pool.length} town${pool.length === 1 ? "" : "s"} with Google Maps through our server.</small>
  <details><summary>Terms &amp; privacy</summary><p>Driving estimates are for planning. Confirm the route and access yourself. Our app uses the coordinates for this request only and keeps them out of analytics. By checking traffic you agree to the <a href="https://maps.google.com/help/terms_maps/" ${newTab}>Google Maps terms</a>. See the <a href="https://policies.google.com/privacy" ${newTab}>Google privacy policy</a>.</p></details></div>`;
}

function duration(seconds) {
  const n = Math.ceil(seconds / 60);
  return [
    n >= 60 ? Math.floor(n / 60) + " hr" : "",
    n % 60 ? (n % 60) + " min" : "",
  ]
    .filter(Boolean)
    .join(" ");
}
function card(p, origin) {
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  if (!origin.private) url.searchParams.set("origin", coords(origin).join(","));
  url.searchParams.set("destination", coords(p).join(","));
  url.searchParams.set("travelmode", "driving");
  const start = p.first - 30 * minute,
    end = start + 120 * minute;
  const clock = (at) =>
    localDate(p.zone, at, {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
    }).replace(":00 ", " ");
  const day = (at) => localDate(p.zone, at, { day: "numeric", month: "short" });
  return `<li><div class="drive-line"><strong>${safe(p.name)}</strong><b>${(p.floor / 10).toFixed(1)}<small>/10</small></b></div>
  <div class="drive-window">${day(start)} · ${clock(start)} – ${day(start) === day(end) ? "" : day(end) + " · "}${clock(end)}</div>
  <div class="drive-line drive-road"><span>${duration(p.seconds)} · ${Math.max(1, Math.round(p.meters / 1000))} km</span><a ${newTab} href="${url.href.replaceAll("&", "&amp;")}" aria-label="Directions to ${safe(p.name)} in Google Maps">Directions ↗</a></div></li>`;
}

export async function checkDrives(state, signal) {
  const { site, trip, result } = state;
  const { pool } = result ?? trip;
  const response = await fetch("/api/drives", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      origin: coords(site),
      destinations: pool.map(coords),
    }),
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
    cache: "no-store",
    credentials: "omit",
  });
  if (!response.ok) throw Error("Unavailable");
  const { rows } = await response.json();
  const count = rows.filter(Boolean).length;
  if (!count) throw Error("No routes");
  const now = Date.now();
  const picks = rankDrives(reachable(pool, rows, now, result?.reference.low));
  // Stop showing a window as soon as the setup buffer no longer fits.
  const expires = Math.min(
    now + 5 * minute,
    ...picks.map((p) => p.first - 30 * minute - p.seconds * 1000 - 30 * minute),
  );
  const checked = `${count}/${pool.length} routes · ${localDate(site.zone ?? "Asia/Kolkata", now, { hour: "numeric", minute: "2-digit", hour12: true })}`;
  const html = picks.length
    ? `<p>Leaving now gives you 30 minutes to settle in before these two-hour windows. Watch times are local to each town.</p>
    <ol class="drive-list">${picks.map((p) => card(p, site)).join("")}</ol>
    <small class="drive-source">${checked} · Traffic by <span translate="no">Google Maps</span></small>
    <p class="drive-notes">Scores show the weaker of the two hours. Drives end at town pins. Check access and find an open spot away from lamps.</p>`
    : `<p>None of the drives we checked leaves two full hours of better viewing after 30 minutes to settle in. Stay close to home or check another night.</p>
    <small class="drive-source">${checked} · Traffic by <span translate="no">Google Maps</span></small>`;
  return { html, expires };
}
