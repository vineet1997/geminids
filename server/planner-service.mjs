import { matrixRows } from "./drives.mjs";
const geo = "https://isochrones.googleapis.com/v1/isochrones:generate";
const matrix =
  "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
const valid = (p) =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every(Number.isFinite) &&
  Math.abs(p[0]) <= 85 &&
  Math.abs(p[1]) <= 180;
const loc = ([latitude, longitude]) => ({ latitude, longitude });
const pt = (p) => ({ waypoint: { location: { latLng: loc(p) } } });
const fail = (status) => {
  throw Object.assign(new Error("Drive request failed"), { status });
};
export function service(key, send = fetch, clock = Date.now) {
  const limits = { outline: [], trip: [] };
  return async function request(type, data) {
    const t = clock();
    const { from, to, minutes, leave, back } = data ?? {};
    if (!valid(from) || !["trip", "outline"].includes(type)) fail(400);
    if (!key) fail(503);
    async function call(url, body, fields) {
      const headers = {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
      };
      if (fields) headers["X-Goog-FieldMask"] = fields;
      const r = await send(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(fields ? 18000 : 55000),
      });
      if (!r.ok) fail(r.status === 429 ? 429 : 502);
      return r.json();
    }
    const permit = () => {
      limits[type] = limits[type].filter((n) => n > t - 60000);
      if (limits[type].length >= (type === "outline" ? 10 : 12)) fail(429);
      limits[type].push(t);
    };
    if (type === "outline") {
      if (![30, 45, 60].includes(minutes)) fail(400);
      permit();
      const r = await call(geo, {
        location: loc(from),
        travelDuration: minutes * 60 + "s",
        travelMode: "DRIVE",
        travelDirection: "FROM",
        routingPreference: "TRAFFIC_AWARE",
        polygonFidelity: "HIGH",
        enableSmoothing: false,
      });
      const shape = r.isochrone?.geoJson;
      if (
        !["Polygon", "MultiPolygon"].includes(shape?.type) ||
        !shape.coordinates?.length
      )
        fail(502);
      return { at: t, shape, minutes };
    }
    const future = (x) =>
      Number.isSafeInteger(x) && x > t + 5000 && x < t + 7 * 86400000;
    if (
      !valid(to) ||
      String(to) === String(from) ||
      !(leave === null || future(leave)) ||
      !future(back) ||
      back <= (leave ?? t)
    )
      fail(400);
    permit();
    async function leg(a, b, at) {
      const body = {
        origins: [pt(a)],
        destinations: [pt(b)],
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE_OPTIMAL",
      };
      if (at) body.departureTime = new Date(at).toISOString();
      const rows = await call(
        matrix,
        body,
        "originIndex,destinationIndex,status,condition,duration,distanceMeters,fallbackInfo",
      );
      return matrixRows(rows, 1)[0];
    }
    const legs = await Promise.allSettled([
      leg(from, to, leave),
      leg(to, from, back),
    ]);
    if (legs.every((l) => l.status === "rejected")) throw legs[0].reason;
    return { at: t, out: legs[0].value ?? null, back: legs[1].value ?? null };
  };
}
