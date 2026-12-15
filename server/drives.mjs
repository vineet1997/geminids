const endpoint =
  "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
const fields =
  "originIndex,destinationIndex,status,condition,duration,distanceMeters,fallbackInfo";

function point(p) {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 90 &&
    Math.abs(p[1]) <= 180
  );
}
function inRange([lat, lon], [y, x]) {
  const r = Math.PI / 180;
  const h =
    Math.sin(((lat - y) * r) / 2) ** 2 +
    Math.cos(lat * r) * Math.cos(y * r) * Math.sin(((lon - x) * r) / 2) ** 2;
  return h > 0 && h <= Math.sin(350 / 12742) ** 2 + 1e-12;
}
const waypoint = ([latitude, longitude]) => ({
  waypoint: { location: { latLng: { latitude, longitude } } },
});

export function matrixRows(elements, count) {
  if (!Array.isArray(elements) || elements.length > count)
    throw Error("Invalid matrix");
  const rows = Array(count).fill(null);
  const seen = new Set();
  for (const element of elements) {
    // A zero-valued protobuf index can be omitted. Never infer order from the stream.
    const i = element.destinationIndex ?? 0;
    if (
      seen.has(i) ||
      !Number.isInteger(i) ||
      i < 0 ||
      i >= count ||
      (element.originIndex ?? 0) !== 0
    )
      throw Error("Invalid index");
    seen.add(i);
    if (
      element.condition !== "ROUTE_EXISTS" ||
      !element.status ||
      (element.status.code ?? 0) !== 0 ||
      element.fallbackInfo ||
      !Number.isInteger(element.distanceMeters) ||
      element.distanceMeters <= 0 ||
      !/^\d{1,7}(\.\d{1,9})?s$/.test(element.duration)
    )
      continue;
    const seconds = Math.ceil(parseFloat(element.duration));
    if (seconds > 0) rows[i] = { seconds, meters: element.distanceMeters };
  }
  return rows;
}

// Per warm instance only. Set the hard element quota in Google Cloud.
export function budget(now = Date.now) {
  let until = 0,
    remaining = 0;
  return (size) => {
    const time = now();
    if (time >= until) {
      until = time + 60000;
      remaining = 120;
    }
    if (size > remaining) return false;
    remaining -= size;
    return true;
  };
}
const reserve = budget();

export async function serveDrives(
  req,
  res,
  key,
  send = fetch,
  allow = reserve,
) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Type", "application/json");
  const reply = (status, data = {}) => {
    res.statusCode = status;
    res.end(JSON.stringify(data));
  };
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return reply(405);
  }
  const h = req.headers;
  // Referrer-Policy: no-referrer can give same-origin POSTs an opaque Origin.
  if (
    (h["sec-fetch-site"] && h["sec-fetch-site"] !== "same-origin") ||
    (h.origin && h.origin !== "null"
      ? !["https://" + h.host, "http://" + h.host].includes(h.origin)
      : h["sec-fetch-site"] !== "same-origin")
  )
    return reply(403);
  if (!/^application\/json(?:;|$)/i.test(h["content-type"] ?? ""))
    return reply(415);
  if (!key) return reply(503);
  if (+h["content-length"] > 1024) return reply(413);
  let data;
  try {
    if (req.body !== undefined) {
      data = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (JSON.stringify(data).length > 1024) return reply(413);
    } else {
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 1024) return reply(413);
      }
      data = JSON.parse(raw);
    }
  } catch {
    return reply(400);
  }
  const { origin, destinations } = data ?? {};
  if (
    !point(origin) ||
    !Array.isArray(destinations) ||
    !destinations.length ||
    destinations.length > 8 ||
    !destinations.every((p) => point(p) && inRange(origin, p)) ||
    new Set(destinations.map(String)).size !== destinations.length
  )
    return reply(400);
  if (!allow(destinations.length)) return reply(429);
  try {
    const response = await send(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask": fields,
      },
      body: JSON.stringify({
        origins: [waypoint(origin)],
        destinations: destinations.map(waypoint),
        travelMode: "DRIVE",
        routingPreference: "TRAFFIC_AWARE",
      }),
      signal: AbortSignal.timeout(8000),
      redirect: "error",
    });
    if (!response.ok) return reply(response.status === 429 ? 429 : 502);
    return reply(200, {
      rows: matrixRows(await response.json(), destinations.length),
    });
  } catch {
    return reply(502);
  }
}
