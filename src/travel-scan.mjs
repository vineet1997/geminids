import { distance } from "./nearby.ts";
import { rating } from "./model.ts";
export const radius = 350;
export const minStep = 10;
// Within the same watching window, prefer less travel for the same or similar view.
// The spacing threshold is a presentation rule, not a meteor probability.
export function shortlist(entries) {
  const sorted = entries
    .slice()
    .sort(
      (a, b) => a.km - b.km || b.floor - a.floor || a.id.localeCompare(b.id),
    );
  const frontier = [];
  for (const entry of sorted) {
    if (frontier.length && entry.floor <= frontier.at(-1).floor) continue;
    frontier.push(entry);
  }
  if (!frontier.length) return [];
  // Avoid leading with a weak result when a substantially better one is almost as close.
  const nearby = frontier.filter((x) => x.km <= frontier[0].km * 1.15).at(-1);
  const base =
    nearby.floor >= frontier[0].floor + minStep ? nearby : frontier[0];
  const peak = frontier.at(-1);
  if (peak.floor - base.floor < minStep) return [base];
  const middle = frontier.filter(
    (x) => x.floor >= base.floor + minStep && x.floor <= peak.floor - minStep,
  );
  // Largest gain relative to the extra distance between the two endpoints.
  const gain = (x) =>
    (x.floor - base.floor) / (peak.floor - base.floor) -
    (x.km - base.km) / (peak.km - base.km);
  middle.sort((a, b) => gain(b) - gain(a) || a.km - b.km);
  return [base, ...middle.slice(0, 1), peak];
}
export function scan(origin, sites, limit = radius) {
  const seen = new Set(),
    eligible = [];
  for (const site of sites) {
    const km = distance(origin, site);
    if (!Number.isFinite(km) || km < 0.1 || km > limit || seen.has(site.id))
      continue;
    seen.add(site.id);
    const improves = (i) => {
      const here = origin.checks[i]?.high,
        there = site.checks[i]?.low;
      return (
        Number.isFinite(here) &&
        Number.isFinite(there) &&
        there >= 30 &&
        there >= here + 5 &&
        rating(there) !== rating(here)
      );
    };
    let best = null;
    for (let i = 0; i + 1 < site.checks.length; i++) {
      if (!improves(i) || !improves(i + 1)) continue;
      const floor = Math.min(site.checks[i].low, site.checks[i + 1].low);
      if (!best || floor > best.floor) best = { ...site, km, floor, pair: i };
    }
    if (best) eligible.push(best);
  }
  return { count: seen.size, results: shortlist(eligible), eligible };
}
export function cause(c) {
  if (c.split) return "split";
  if (c.reasons.length !== 1) return "mixed";
  return (
    {
      "Cloud cover": "cloud",
      "Light pollution": "sky",
      "Aerosol haze": "aod",
      "Low visibility": "vis",
      Moonlight: "moon",
      "A low Geminids radiant": "radiant",
      Twilight: "twilight",
    }[c.reasons[0]] ?? "mixed"
  );
}
// Find the best hour in each half of the night, favouring the earlier of equal scores.
// A separate two-check test guards the decision to include an area at all.
export function windows(checks) {
  return [
    [0, 4],
    [4, 9],
  ].map(([start, end]) => {
    let pick = null;
    for (let i = start; i < end; i++) {
      const c = checks[i];
      if (!Number.isFinite(c?.low) || c.split) continue;
      if (pick === null || c.low > checks[pick].low) pick = i;
    }
    return pick;
  });
}
