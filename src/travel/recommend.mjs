export const minute = 60000,
  hour = 60 * minute;
export const fresh = (at, now = Date.now()) =>
  Number.isFinite(at) && now - at >= 0 && now - at < 15 * minute;
// Group hours by the local date at the start of the night. Walk UTC
// instants so fractional offsets and changes of clock do not skip an hour.
export function slots(meta, zone, selected, now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const night = (t) => {
    const d = Object.fromEntries(
      parts.formatToParts(t).map((p) => [p.type, Number(p.value)]),
    );
    return Date.UTC(d.year, d.month - 1, d.day - (d.hour < 12 ? 1 : 0));
  };
  const chosen = night(selected);
  const start = Date.parse(meta.start);
  return Array.from({ length: meta.hours }, (_, i) => start + i * hour).filter(
    (t) => {
      if (t <= now || night(t) !== chosen) return false;
      const h = Number(
        parts.formatToParts(t).find((p) => p.type === "hour").value,
      );
      return h >= 18 || h < 6;
    },
  );
}
export function distance([, y, x], [, lat, lon]) {
  return Math.hypot(
    (y - lat) * 111.2,
    (x - lon) * 111.2 * Math.cos(((lat + y) * Math.PI) / 360),
  );
}
// Bucket intersecting edges by latitude so each settlement tests only nearby
// line segments. Preserve all of Google's rings, islands and interior holes.
export function indexBoundary(shape) {
  const buckets = new Map();
  const polys =
    shape.type === "Polygon" ? [shape.coordinates] : shape.coordinates;
  for (const [k, poly] of polys.entries())
    for (const ring of poly) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [x, y] = ring[i],
          [a, b] = ring[j];
        if (y === b) continue;
        const edge = [x, y, a, b, k];
        for (
          let r = Math.floor(Math.min(y, b) * 100);
          r <= Math.floor(Math.max(y, b) * 100);
          r++
        ) {
          if (!buckets.has(r)) buckets.set(r, []);
          buckets.get(r).push(edge);
        }
      }
    }
  return ([, lat, lon]) => {
    const hits = new Set();
    for (const [x, y, a, b, k] of buckets.get(Math.floor(lat * 100)) || []) {
      if (y > lat !== b > lat && lon < ((a - x) * (lat - y)) / (b - y) + x) {
        if (hits.has(k)) hits.delete(k);
        else hits.add(k);
      }
    }
    return hits.size > 0;
  };
}
// Use the drive budget only to pick a traffic sample. The eventual itinerary
// uses the returned duration. Time to adjust to darkness is optional.
const settling = 20 * minute;
export function schedule(watch, limit, now = Date.now()) {
  const leave = watch - limit * minute - settling,
    back = watch + 40 * minute;
  return { leave: leave > now + 10000 ? leave : null, back };
}
export function checkedPlan(watch, route) {
  const duration = (v) => (v ? Math.ceil(v.seconds / 60) : null);
  const out = duration(route.out),
    back = duration(route.back);
  const leave = out
      ? Math.max(route.at, watch - out * minute - settling)
      : null,
    arrive = out ? leave + out * minute : null,
    returnAt = back ? route.depart + back * minute : null;
  return {
    leave,
    arrive,
    returnAt,
    out,
    back,
    complete: !!(out && back),
  };
}
