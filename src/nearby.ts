import { rating, inside } from "./model";
import { classify, region, stale, type Site, type Check } from "./point";
import type { Night } from "./data";
export type Row = [string, string, number, number, number[]];
type Context = {
  p: Site;
  end: number;
  manual?: number;
  data: { n: Night; checks: Check[] };
};
export type Match = {
  site: Site;
  id: string;
  distance: number;
  h: number;
  floor: number;
  scores: ReturnType<typeof classify>[];
};
export type Scan = { radius: number; count: number; best?: Match };
export function distance(a: Site, b: Site) {
  const d = Math.PI / 180;
  const v =
    Math.sin(((a.lat - b.lat) * d) / 2) ** 2 +
    Math.cos(a.lat * d) *
      Math.cos(b.lat * d) *
      Math.sin(((a.lon - b.lon) * d) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(v));
}
export function searchAreas(
  s: Context,
  rows: Row[],
  radius: number,
  now: number,
): Scan {
  const { p, end, manual, data } = s;
  if (stale(data.n, now)) throw Error("Old run");
  const seen = new Set<string>();
  const pairs: Match[] = [];
  for (const [id, name, lat, lon, points] of rows) {
    if (
      !id ||
      !name ||
      !inside(lat, lon) ||
      points.length !== 18 ||
      points.some((v) => !Number.isInteger(v) || v < 0 || v > 100)
    )
      throw Error("Invalid area data");
    const site = { name, lat, lon };
    const km = distance(p, site);
    if (seen.has(id) || km > radius || km < 0.1) continue;
    seen.add(id);
    const scores = data.checks.map((c) =>
      classify(points[c.h * 2], points[c.h * 2 + 1]),
    );
    function improves(h: number) {
      const a = data.checks[h],
        b = scores[h];
      return (
        a.at >= now &&
        b.low >= 30 &&
        b.low >= a.high + 5 &&
        rating(b.low) !== rating(a.high)
      );
    }
    for (let h = 0; h < end; h++) {
      if (manual !== undefined && manual !== h && manual !== h + 1) continue;
      if (improves(h) && improves(h + 1)) {
        pairs.push({
          site,
          id,
          distance: km,
          h,
          floor: Math.min(scores[h].low, scores[h + 1].low),
          scores,
        });
        break;
      }
    }
  }
  pairs.sort(
    (a, b) => a.distance - b.distance || a.h - b.h || a.id.localeCompare(b.id),
  );
  return { radius, count: seen.size, best: pairs[0] };
}
export async function fetchAreas(s: Context, signal: AbortSignal) {
  const file = s.data.n.file;
  const response = await fetch(
    "/data/local/areas-" + region(s.p).weather + file + ".json",
    { signal },
  );
  if (!response.ok) throw Error("Missing area data");
  const packet = await response.json();
  if (packet.file !== file || !Array.isArray(packet.rows))
    throw Error("Mismatched area data");
  return packet.rows as Row[];
}
