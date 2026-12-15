import { distance, minute, hour } from "./recommend.mjs";
// An improvement must survive moving from the corridor to a local road.
export function improves(now, low, homeNow, homeNext) {
  return now > homeNow && low > Math.min(homeNow, homeNext);
}
// Only number areas after the approach search has removed inaccessible
// candidates and reordered the rest. A road seed's old rank is never a name.
export function numberAreas(candidates) {
  const ranked = candidates
    .filter(Boolean)
    .sort(
      (a, b) =>
        b.options[0].low - a.options[0].low ||
        Number(b.options[0].inside) - Number(a.options[0].inside),
    );
  const first = ranked.findIndex((a) => a.options[0].inside);
  if (first > 0) ranked.unshift(...ranked.splice(first, 1));
  return ranked.slice(0, 3).map((a, i) => {
    const label = "Area " + (i + 1);
    for (const o of a.options) o.p[0] = label;
    return { ...a, id: i + 1, label: a.label || label };
  });
}
const pos = ([x, y]) => ["", y, x];
const key = (p) => p.map((v) => v.toFixed(7)).join(",");
const separation = (a, b) => distance(pos(a), pos(b));
export function prepareRoads({ lines, names }) {
  const cells = new Map(),
    byEnd = new Map();
  for (const [id, index, x, y, u, v] of lines) {
    const a = [x, y],
      b = [u, v],
      p = ["", (y + v) / 2, (x + u) / 2],
      length = separation(a, b);
    let cell = cells.get(id);
    if (!cell) cells.set(id, (cell = { parts: [], length: 0 }));
    if (length > cell.length) {
      cell.length = length;
      cell.p = p;
    }
    const [kind, name] = names[index].split("|");
    const part = { a, b, kind, name, p, cell, length, ends: [key(a), key(b)] };
    cell.parts.push(part);
    for (const k of part.ends) {
      if (!byEnd.has(k)) byEnd.set(k, []);
      byEnd.get(k).push(part);
    }
  }
  return { cells: [...cells.values()], byEnd };
}
// A near-peak stretch must extend at least 1 km, even when lanes double back.
// Measure the span between endpoints, never the sum of parallel lanes.
function connected(seed, byEnd, low) {
  const run = [seed],
    seen = new Set(run);
  for (const part of run)
    for (const end of part.ends)
      for (const v of byEnd.get(end)) {
        if (
          seen.has(v) ||
          v.kind !== seed.kind ||
          v.low < low - 0.301 ||
          distance(seed.p, v.p) > 2.8
        )
          continue;
        if (seed.name && v.name && seed.name !== v.name) continue;
        seen.add(v);
        run.push(v);
      }
  let p = seed.a,
    span = 0;
  for (let pass = 0; pass < 2; pass++) {
    const base = p;
    span = 0;
    for (const v of run)
      for (const x of [v.a, v.b]) {
        const d = separation(base, x);
        if (d > span) {
          span = d;
          p = x;
        }
      }
  }
  return { run, span };
}
function shortlist(network, score, t) {
  const parts = [];
  for (const c of network.cells)
    for (const v of c.parts) {
      v.now = score(v.p, t);
      v.low = Math.min(v.now, score(v.p, t + hour));
      if (Number.isFinite(v.low)) parts.push(v);
    }
  parts.sort((a, b) => b.low - a.low || b.now - a.now || b.length - a.length);
  const picks = [],
    failed = new Map();
  for (const seed of parts) {
    if (
      picks.some(
        (v) => distance(v.p, seed.p) < (v.ref && v.ref === seed.name ? 22 : 10),
      )
    )
      continue;
    if (failed.get(seed) === seed.low) continue;
    const { run, span } = connected(seed, network.byEnd, seed.low);
    if (span < 1) {
      for (const v of run) if (v.low === seed.low) failed.set(v, v.low);
      continue;
    }
    const best = run.reduce((a, v) => (v.now > a.now ? v : a), seed);
    const p = ["Area " + (picks.length + 1), seed.p[1], seed.p[2]];
    picks.push({
      p,
      q: seed.low,
      now: seed.now,
      peak: best.now,
      span,
      kind: seed.kind,
      ref: seed.name,
      lines: run.map((v) => [
        [v.a[1], v.a[0]],
        [v.b[1], v.b[0]],
      ]),
    });
    if (picks.length === 6) break;
  }
  return picks;
}
export function rankRegions(
  network,
  home,
  score,
  times,
  selected,
  limit,
  now = Date.now(),
) {
  const pairs = times.filter(
    (t) => t > now + limit * minute && times.includes(t + hour),
  );
  let time = selected || pairs[0] || null;
  // First pass compares one road point per ~1 km cell to choose the time.
  // For that hour, score each clipped road segment at its true midpoint.
  if (!selected) {
    let high = -Infinity;
    for (const t of pairs)
      for (const { p } of network.cells) {
        const value = Math.min(score(p, t), score(p, t + hour));
        if (value > high) {
          time = t;
          high = value;
        }
      }
  }
  const picks = pairs.includes(time) ? shortlist(network, score, time) : [];
  const baseline = Math.max(
    0,
    ...times
      .filter((t) => times.includes(t + hour))
      .map((t) => Math.min(score(home, t), score(home, t + hour))),
  );
  return { picks, time, count: network.cells.length, pairs, baseline };
}
