import { rating } from "./model.ts";

const hour = 3600000;
const setup = hour / 2;
const limit = 8;

// Spend a single small matrix on a mix of nearby, intermediate and strong
// alternatives. Distance limits the search, never estimates a road time.
export function routePool(candidates, picks, valid = () => true) {
  if (!picks.length) return [];
  const nearest = candidates
    .slice()
    .sort(
      (a, b) => a.km - b.km || b.floor - a.floor || a.id.localeCompare(b.id),
    );
  const selected = new Map();
  const add = (p) => {
    if (
      p &&
      selected.size < limit &&
      !selected.has(p.lat + "," + p.lon) &&
      valid(p)
    )
      selected.set(p.lat + "," + p.lon, p);
  };
  picks.forEach(add);
  const best = nearest.slice().sort((a, b) => b.floor - a.floor);
  const first = nearest.find(valid);
  if (!first) return [];
  for (const distance of [
    first.km * 1.7,
    (first.km + picks.at(-1).km) / 2,
    Infinity,
  ]) {
    add(
      best.find(
        (p) =>
          p.km <= distance && !selected.has(p.lat + "," + p.lon) && valid(p),
      ),
    );
  }
  for (const p of nearest) {
    if (selected.size === limit) break;
    add(p);
  }
  return [...selected.values()];
}

export function opportunity(hours, homeBest) {
  let choice = null;
  for (let i = 1; i < hours.length; i++) {
    const a = hours[i - 1],
      b = hours[i];
    if (b.at - a.at !== hour) continue;
    const credible = (c) => {
      const baseline = Math.max(homeBest, c.home.high);
      return (
        c.low >= 30 &&
        c.low >= baseline + 5 &&
        rating(c.low) !== rating(baseline)
      );
    };
    if (!credible(a) || !credible(b)) continue;
    const floor = Math.min(a.low, b.low),
      best = a.low >= b.low ? a : b;
    if (
      !choice ||
      floor > choice.floor ||
      (floor === choice.floor && best.low > choice.best.low)
    )
      choice = { floor, best, first: a.at };
  }
  return choice;
}

export function reachable(pool, rows, now, homeBest = 0) {
  if (!Array.isArray(rows) || rows.length !== pool.length)
    throw Error("Invalid routes");
  return pool.flatMap((place, i) => {
    const route = rows[i];
    if (
      !route ||
      !Number.isSafeInteger(route.seconds) ||
      route.seconds <= 0 ||
      !Number.isSafeInteger(route.meters) ||
      route.meters <= 0
    )
      return [];
    const ready = now + route.seconds * 1000 + setup;
    // Forecast instants are midpoints. Keep two complete consecutive hours.
    const pick = opportunity(
      place.series.filter((c) => c.at - hour / 2 >= ready),
      homeBest,
    );
    return pick ? [{ ...place, ...pick, ...route, ready }] : [];
  });
}

// Keep genuine gains for the extra minutes, including gains below 1/10.
// Drop close ties, then choose the most improvement between the endpoints.
export function rankDrives(options) {
  const sorted = options
    .slice()
    .sort(
      (a, b) =>
        a.seconds - b.seconds || b.floor - a.floor || a.id.localeCompare(b.id),
    );
  const front = [];
  for (const option of sorted) {
    const last = front.at(-1);
    if (last && option.floor <= last.floor) continue;
    front.push(option);
  }
  if (front.length < 2) return front;
  const first = front[0];
  const near = front
    .filter(
      (p) => p.seconds <= first.seconds + Math.max(900, first.seconds * 0.25),
    )
    .at(-1);
  const base = near.floor >= first.floor + 4 ? near : first;
  const peak = front.find(
    (p) => p.seconds >= base.seconds && p.floor >= front.at(-1).floor - 2,
  );
  if (peak.floor < base.floor + 3) return [base];
  // A few minutes of estimated traffic can change on the way out the door.
  // Don't spend the middle slot on essentially the same drive as an endpoint.
  const middle = front.filter(
    (p) =>
      p.floor >= base.floor + 3 &&
      p.floor <= peak.floor - 3 &&
      p.seconds > base.seconds + 600 &&
      p.seconds < peak.seconds - 600,
  );
  const gain = (p) =>
    (p.floor - base.floor) / (peak.floor - base.floor) -
    (p.seconds - base.seconds) / (peak.seconds - base.seconds);
  middle.sort((a, b) => gain(b) - gain(a) || a.seconds - b.seconds);
  return [base, ...middle.slice(0, 1), peak];
}
