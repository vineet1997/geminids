import { icon } from "./icons";
import { showScreen } from "./analytics";
import "@fontsource-variable/manrope/wght.css";
import "./home.css";
import { extra, get, type Place } from "./data";
import { inside } from "./model";
import {
  choose,
  coordinates,
  loadPoint,
  localNights,
  locate,
  search,
  stale,
  startDay,
  type Site,
} from "./point";
import { illustration } from "./art.js";
import { drawSkyMap, getContext } from "./sky-map";
import { fetchAreas } from "./nearby";
import {
  alternatives,
  comparison,
  watching,
  fallbackView,
  btn,
  compare,
  esc,
  evidence,
  home,
  plan,
  nightsView,
  nightOptions,
  privacy,
  result,
  loading,
  status,
  type Selection,
} from "./views";

if (new URLSearchParams(location.hash.slice(1)).has("lat"))
  location.replace("/map.html" + location.hash);
else showScreen("planner");
const app = document.querySelector<HTMLElement>("#app")!;
const dialog = document.createElement("dialog");
document.body.append(dialog);
const opening = illustration();
opening.setAttribute("aria-hidden", "true");
type Page = "home" | "result" | "hours" | "why" | "map" | "loading" | "error";
type View = {
  page: Page;
  selection?: Selection;
  query: string;
  retry?: () => void;
  pending?: { p: Site; day: number };
};
const stack: View[] = [{ page: "home", query: "" }];
let index = 0;
const view = () => stack[index];
history.replaceState(0, "");
history.scrollRestoration = "manual";
let active: AbortController | undefined;
let lastTick = "";
let cities: Place[] | undefined;
let loadingCities: Promise<void> | undefined;
let options: Site[] = [],
  focusIndex = 0,
  hidden = false,
  locating = false;
const el = (id: string) => document.getElementById(id)!;
const input = () => el("query") as HTMLInputElement;
function go(
  page: Page,
  selection = view().selection,
  replace = false,
  pending?: View["pending"],
) {
  const target = {
    page,
    pending,
    selection,
    query: page === "home" ? "" : view().query,
  };
  if (!replace) {
    history.pushState(++index, "");
    stack.splice(index);
  }
  stack[index] = target;
  render();
}
window.onpopstate = (e) => {
  if (Number.isInteger(e.state) && stack[e.state]) {
    index = e.state;
    if (view().page === "loading") view().page = "error";
    render();
  }
};
function popup(html: string) {
  dialog.innerHTML = html;
  dialog.showModal();
}
function message(s: string) {
  if (el("message")) el("message").textContent = s;
}
function directory() {
  if (cities || loadingCities) return;
  loadingCities = get<Place[]>("cities.json")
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
        `<button type="button" id="opt${i}" role="option" tabindex="-1" data-action="pick-${i}"><b>${esc(v.name)}</b><small>${v.lat.toFixed(3)}° N · ${v.lon.toFixed(3)}° E</small></button>`,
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
  if (!options.length && q && !hidden && cities)
    el("message").insertAdjacentHTML(
      "beforeend",
      btn("map", "Choose on map", "gold"),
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
function setupSearch() {
  const field = input();
  hidden = false;
  field.onfocus = () => {
    directory();
    hidden = false;
    suggest();
  };
  field.oninput = () => {
    view().query = field.value;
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
async function select(
  p: Site,
  day = view().selection?.day ?? startDay(Date.now()),
  end = view().selection?.end ?? 8,
  manual?: number,
  replace = false,
) {
  if (!inside(p.lat, p.lon))
    return message(
      "That location is outside our coverage. Try a town in India.",
    );
  if (view().page === "home" && !replace) manual = view().selection?.manual;
  const previous = view().selection;
  const retry = () => select(p, day, end, manual, true);
  go("loading", undefined, replace, { p, day });
  view().retry = retry;
  const controller = (active = new AbortController());
  const timeout = setTimeout(() => controller.abort("timeout"), 16000);
  try {
    const [data, geo] = await Promise.all([
      loadPoint(p, day, controller.signal),
      getContext(p, controller.signal).catch(() => undefined),
    ]);
    const checked =
      previous &&
      previous.p === p &&
      previous.day === day &&
      previous.end === end
        ? "Checked " +
          new Intl.DateTimeFormat("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          }).format(new Date()) +
          " IST · " +
          (data.n.file === previous.data.n.file
            ? "Same model runs"
            : "Updated forecast")
        : undefined;
    if (active === controller)
      go("result", { data, p, day, end, manual, checked, geo }, true);
  } catch {
    if (active === controller) {
      go("error", undefined, true);
      view().retry = retry;
    }
  } finally {
    clearTimeout(timeout);
  }
}
function tick(s: Selection) {
  const now = Date.now();
  return (
    s.data.checks.filter((c) => c.at < now).length + "-" + stale(s.data.n, now)
  );
}
async function findBetter(s: Selection) {
  const panel = el("nearby");
  if (!panel || s.areas || s.areaError) return;
  const controller = (active = new AbortController());
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const rows = await fetchAreas(s, controller.signal);
    if (active !== controller) return;
    s.areas = rows;
  } catch {
    if (active !== controller) return;
    s.areaError = true;
  } finally {
    clearTimeout(timer);
  }
  if (tick(s) !== lastTick) {
    render();
    return;
  }
  panel.innerHTML = fallbackView(s, Date.now());
}
let disconnectMap: (() => void) | undefined;
function render() {
  disconnectMap?.();
  disconnectMap = undefined;
  active?.abort();
  active = undefined;
  locating = false;
  dialog.close();
  const { page, selection: s, query } = view();
  app.className = page;
  const now = Date.now();
  lastTick = s ? tick(s) : "";
  if (page === "home") {
    app.innerHTML = home(query, index > 0);
    app.querySelector(".night")!.prepend(opening);
    setupSearch();
  } else if (page === "map") {
    app.innerHTML = `<div class="mapTop">${btn("back", icon("arrow-left", 18) + " Back")}<small>Explore the sky</small>${btn("usepin", "Check this point")}</div>`;
    const frame = document.createElement("iframe");
    frame.title = "Interactive Geminids map";
    const params = new URLSearchParams({ night: String(startDay(now)) });
    const check = app.querySelector<HTMLButtonElement>(
      '[data-action="usepin"]',
    )!;
    check.disabled = true;
    check.textContent = "Select a pin";
    frame.addEventListener("pinchange", () => {
      check.disabled = false;
      check.textContent = "Check this point";
    });
    if (s) {
      const h = choose(s.data.checks, now, s.end, s.manual).c.h;
      for (const [k, v] of Object.entries({
        lat: s.p.lat,
        lng: s.p.lon,
        z: 9,
        night: s.day,
        h,
        private: Number(!!s.p.private),
      }))
        params.set(k, String(v));
    }
    Object.assign(frame, { initialMap: params.toString() });
    frame.src = "/map.html";
    app.append(frame);
  } else if (page === "loading" && view().pending)
    app.innerHTML = loading(view().pending!.p);
  else if (page === "error")
    app.innerHTML = status(
      "Forecast unavailable.",
      "We couldn’t verify the local sky and weather data. Check your connection and try again.",
      true,
    );
  else if (s) {
    app.innerHTML =
      page === "result"
        ? result(s, now)
        : page === "hours"
          ? compare(s, now)
          : evidence(s, now);
    const atlas = app.querySelector<HTMLElement>(".terrain");
    if (atlas) {
      disconnectMap = drawSkyMap(atlas, s.p, s.data.grid, s.geo);
      void findBetter(s);
    }
  }
  app.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function updateTime() {
  const { page, selection: s } = view();
  if (
    s &&
    ["result", "hours", "why"].includes(page) &&
    (!dialog.open || !el("plan")) &&
    tick(s) !== lastTick
  )
    render();
}
setInterval(updateTime, 15000);
document.addEventListener("visibilitychange", updateTime);
window.addEventListener("pageshow", updateTime);
dialog.onsubmit = (e) => {
  e.preventDefault();
  const f = new FormData(e.target as HTMLFormElement);
  const s = view().selection!;
  dialog.close();
  select(s.p, Number(f.get("day")), Number(f.get("end")));
};
document.addEventListener("click", async (e) => {
  const button = (e.target as Element).closest<HTMLButtonElement>(
    "button[data-action]",
  );
  if (!button) return;
  const [act, id] = button.dataset.action!.split("-");
  const s = view().selection;
  switch (act) {
    case "back":
      history.back();
      break;
    case "dismiss":
      dialog.close();
      break;
    case "map":
      go("map");
      break;
    case "usepin": {
      const frame = app.querySelector("iframe") as HTMLIFrameElement & {
        selectedPoint?: Site & { day: number; h?: number };
      };
      const p = frame.selectedPoint;
      if (p)
        select(
          p,
          p.day,
          (p.h ?? 0) > (s?.end ?? 8) ? 8 : s?.end,
          p.h ?? s?.manual,
        );
      break;
    }
    case "search":
      go("home");
      break;
    case "example":
      select({ name: "Deota", lat: 27.812, lon: 76.759 });
      break;
    case "pick":
      select(options[+id]);
      break;
    case "gps":
      popup(privacy);
      break;
    case "locate": {
      dialog.close();
      if (locating) return;
      locating = true;
      const origin = view();
      message("Waiting for your location…");
      try {
        const point = await locate(navigator.geolocation);
        if (view() === origin && locating) select(point);
      } catch (err) {
        if (view() === origin && locating)
          message(
            err instanceof Error ? err.message : "Search for a town instead.",
          );
      } finally {
        locating = false;
      }
      break;
    }
    case "plan":
      if (s) popup(plan(s.day, s.end));
      break;
    case "retryareas":
      if (s) {
        s.areaError = false;
        render();
      }
      break;
    case "watch":
      if (s && !stale(s.data.n, Date.now())) popup(watching(s, Date.now()));
      else render();
      break;
    case "nights": {
      if (!s) break;
      popup(nightsView(s));
      const task = new AbortController();
      dialog.addEventListener("close", () => task.abort(), { once: true });
      const timer = setTimeout(() => task.abort(), 8000);
      const panel = el("nightOptions");
      const list = await localNights(
        s.p,
        s.data,
        s.end,
        Date.now(),
        task.signal,
      );
      clearTimeout(timer);
      if (panel.isConnected && dialog.open) {
        if (tick(s) !== lastTick) render();
        else panel.innerHTML = nightOptions(s, list);
      }
      break;
    }
    case "evening":
      if (s) select(s.p, +id, s.end);
      break;
    case "comparearea": {
      const html = s && comparison(s, Date.now());
      if (html) popup(html);
      else render();
      break;
    }
    case "areamap": {
      if (s && tick(s) !== lastTick) {
        render();
        break;
      }
      const m = s && alternatives(s, Date.now())?.search.best;
      if (s && m) go("map", { ...s, p: m.site, manual: m.h });
      else render();
      break;
    }
    case "hours":
    case "why":
      go(act);
      break;
    case "all": {
      const groups = app.querySelectorAll("details");
      const open = [...groups].some((g) => !g.open);
      groups.forEach((g) => (g.open = open));
      button.textContent = open ? "Collapse hours" : "See every hour and score";
      groups[0].scrollIntoView({ block: "start" });
      break;
    }
    case "hour":
      if (s) go("result", { ...s, manual: +id });
      break;
    case "auto":
      if (s)
        go("result", {
          ...s,
          manual: undefined,
          areas: undefined,
        });
      break;
    case "reload":
      if (view().page === "error") view().retry?.();
      else if (s) select(s.p, s.day, s.end, s.manual);
      break;
  }
});
render();
