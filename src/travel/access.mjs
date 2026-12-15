import { distance } from "./recommend.mjs";
import { hour } from "./recommend.mjs";
export const radius = 2.5;
const kinds = new Set(["residential", "tertiary", "unclassified", "parking"]);
// Stay away from fast carriageways, including places where a small road crosses
// one inside a narrow isochrone. Quantise only for the search index.
export function fastRoadIndex(network) {
  const buckets = new Map();
  for (const cell of network.cells)
    for (const v of cell.parts) {
      if (!["motorway", "trunk", "primary"].includes(v.kind)) continue;
      const n = Math.ceil(v.length / 0.05);
      for (let i = 0; i <= n; i++) {
        const p = [
          "",
          v.a[1] + ((v.b[1] - v.a[1]) * i) / n,
          v.a[0] + ((v.b[0] - v.a[0]) * i) / n,
        ];
        const k = Math.floor(p[1] * 400) * 100000 + Math.floor(p[2] * 400);
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(p);
      }
    }
  return (p) => {
    const k = Math.floor(p[1] * 400) * 100000 + Math.floor(p[2] * 400);
    for (let i = -1; i <= 1; i++)
      for (let j = -3; j <= 3; j++) {
        if (buckets.get(k + i * 100000 + j)?.some((x) => distance(x, p) < 0.18))
          return true;
      }
    return false;
  };
}
export function approaches(area, rows, score, t, contains, nearFast) {
  const options = [];
  for (const [kind, name, path, hours] of rows) {
    if (!kinds.has(kind) || !path.length) continue;
    const k = Math.floor((path.length - 1) / 2),
      a = path[k],
      b = path[k + 1] || a;
    const p = [area.p[0], (a[1] + b[1]) / 2, (a[0] + b[0]) / 2];
    const d = distance(area.p, p);
    if (d > radius || nearFast(p)) continue;
    const value = score(p, t),
      low = Math.min(value, score(p, t + hour));
    if (!Number.isFinite(low) || low < area.q - 0.501) continue;
    const inside = contains(p);
    options.push({
      kind,
      name,
      p,
      d,
      inside,
      value,
      low,
      hours,
      path: path.map(([x, y]) => [y, x]),
    });
  }
  const quality = (v) =>
    v.low -
    v.d * 0.08 +
    (v.kind === "parking" ? 0.28 : v.kind === "unclassified" ? 0.05 : 0);
  options.sort(
    (a, b) => Number(b.inside) - Number(a.inside) || quality(b) - quality(a),
  );
  const distinct = [];
  for (const o of options) {
    if (distinct.some((a) => distance(a.p, o.p) < 1.1)) continue;
    distinct.push(o);
    if (distinct.length === 3) break;
  }
  return distinct;
}
export function eligibleTags(t) {
  const open = (v) =>
    v == null || ["yes", "permissive", "public", "designated"].includes(v);
  return (
    [t.access, t.vehicle, t.motor_vehicle, t.motorcar].every(open) &&
    !Object.keys(t).some((k) => k.includes("conditional")) &&
    !["motorroad", "tunnel", "bridge", "ford", "toll", "construction"].some(
      (k) => t[k] && t[k] !== "no",
    ) &&
    !["motorway", "trunk", "primary", "secondary", "track", "service"].includes(
      t.highway,
    ) &&
    !["impassable", "very_horrible", "horrible"].includes(t.smoothness) &&
    !["no", "private", "no_stopping", "no_parking"].includes(t.parking) &&
    !["no_stopping", "no_parking"].includes(t["parking:both:restriction"]) &&
    !["no_stopping", "no_parking"].includes(t["parking:lane:both"]) &&
    !(parseFloat(t.maxspeed) > 60)
  );
}
