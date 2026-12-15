import { inject, pageview, type BeforeSendEvent } from "@vercel/analytics";

// Count reach once per screen per document, even after Back or changing hours.
// These are report labels. Never use a town, link, search term or map state.
const screens = {
  story: "/story",
  start: "/",
  home: "/local-sky",
  world: "/city-sky",
  "world-places": "/world/compare",
  "world-destination": "/world/destination",
  "world-empty": "/world/compare/no-improvement",
  "world-missing": "/world/compare/unavailable",
  places: "/compare",
  "region-map": "/compare/regions",
  "region-trip": "/compare/region-trip",
  "region-saved": "/plan/region",
  drives: "/compare/drives",
  plan: "/plan/home",
  away: "/plan/travel",
  invite: "/invitation-preview",
  shared: "/shared-plan",
  outside: "/how-to-watch",
  empty: "/compare/no-improvement",
  missing: "/compare/unavailable",
  dated: "/forecast/paused",
  error: "/forecast/unavailable",
  atlas: "/map.html",
  planner: "/planner.html",
} as const;
type Screen = keyof typeof screens;
const paths = new Set<string>(Object.values(screens));

export function cleanView(event: BeforeSendEvent, origin: string) {
  if (event.type !== "pageview") return null;
  try {
    const url = new URL(event.url, origin);
    if (url.origin !== origin || !paths.has(url.pathname)) return null;
    return { type: "pageview" as const, url: origin + url.pathname };
  } catch {
    return null;
  }
}

export function allowAnalytics(
  production: boolean,
  privacy: { doNotTrack?: string | null; globalPrivacyControl?: boolean },
  referrer: string,
) {
  if (!production || privacy.globalPrivacyControl || privacy.doNotTrack === "1")
    return false;
  // The SDK may attach document.referrer separately from the current page.
  // Skip this visit if the referring site provided more than an origin.
  if (!referrer) return true;
  try {
    return new URL(referrer).origin + "/" === referrer;
  } catch {
    return false;
  }
}

export function screenCounter(send: (path: string) => void) {
  const seen = new Set<string>();
  return (screen: string) => {
    if (!Object.hasOwn(screens, screen) || seen.has(screen)) return;
    seen.add(screen);
    try {
      send(screens[screen as Screen]);
    } catch {
      // A blocked analytics request must never interrupt the planner.
    }
  };
}

let started = false;
export const showScreen = screenCounter((path) => {
  if (
    !allowAnalytics(
      import.meta.env.VITE_DEPLOY_ENV === "production",
      navigator,
      document.referrer,
    )
  )
    return;
  if (!started) {
    inject({
      mode: "production",
      disableAutoTrack: true,
      beforeSend: (event) => cleanView(event, location.origin),
    });
    started = true;
  }
  pageview({ path, route: path });
});
