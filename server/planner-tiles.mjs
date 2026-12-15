// Server-only Google Map Tiles sessions. Session tokens, not the imagery, are reused.
const root = "https://tile.googleapis.com";
const options = {
  roads: {
    mapType: "satellite",
    layerTypes: ["layerRoadmap"],
    overlay: true,
    imageFormat: "png",
  },
  satellite: { mapType: "satellite", imageFormat: "jpeg" },
};
function fail(status) {
  throw Object.assign(new Error("Map layer unavailable"), { status });
}
export function tiles(key, send = fetch, now = Date.now) {
  const sessions = new Map();
  let start = 0,
    remaining = 0;
  async function google(path, body) {
    const response = await send(root + path, {
      method: body ? "POST" : "GET",
      signal: AbortSignal.timeout(12000),
      redirect: "error",
      headers: {
        "X-Goog-Api-Key": key,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) fail(response.status === 429 ? 429 : 502);
    return response;
  }
  async function session(kind) {
    let entry = sessions.get(kind);
    if (!entry || entry.expires <= now()) {
      const token = google("/v1/createSession", {
        language: "en-US",
        region: "IN",
        ...options[kind],
      })
        .then((r) => r.json())
        .then((data) => {
          if (
            !data.session ||
            !Number.isFinite(+data.expiry) ||
            data.tileWidth !== 256 ||
            data.tileHeight !== 256
          )
            fail(502);
          entry.expires = +data.expiry * 1000 - 60000;
          return data.session;
        })
        .catch((e) => {
          sessions.delete(kind);
          throw e;
        });
      entry = { token, expires: Infinity };
      sessions.set(kind, entry);
    }
    return entry.token;
  }
  return async function serve(url) {
    if (!key) fail(503);
    const tile =
      /^\/tiles\/(roads|satellite)\/(\d{1,2})\/(\d{1,7})\/(\d{1,7})$/.exec(url);
    const viewport =
      /^\/viewport\/(roads|satellite)\/(\d{1,2})\?([\d.,-]{7,96})$/.exec(url);
    if (!tile && !viewport) fail(400);
    const [, kind, zoom] = tile || viewport,
      z = Number(zoom);
    if (z < 8 || z > 20) fail(400);
    let path,
      query = {};
    if (tile) {
      const x = Number(tile[3]),
        y = Number(tile[4]);
      if (x >= 2 ** z || y >= 2 ** z) fail(400);
      path = "/v1/2dtiles/" + z + "/" + x + "/" + y;
    } else {
      const values = viewport[3].split(",");
      const [north, south, east, west] = values.map(Number);
      if (
        values.length !== 4 ||
        values.some((v) => !v || !Number.isFinite(+v)) ||
        north > 85.1 ||
        south < -85.1 ||
        north <= south ||
        Math.abs(east) >= 180 ||
        Math.abs(west) >= 180 ||
        east === west
      )
        fail(400);
      path = "/tile/v1/viewport";
      query = { zoom: z, north, south, east, west };
    }
    if (now() - start >= 60000 || !start) {
      start = now();
      remaining = 520;
    }
    if (remaining-- <= 0) fail(429);
    const r = await google(
      path +
        "?" +
        new URLSearchParams({ ...query, session: await session(kind) }),
    );
    if (viewport) {
      const data = await r.json();
      if (typeof data.copyright !== "string") fail(502);
      return {
        bytes: JSON.stringify({ copyright: data.copyright }),
        mime: "application/json",
      };
    }
    const mime = r.headers.get("content-type")?.split(";")[0];
    if (!["image/jpeg", "image/png"].includes(mime)) fail(502);
    return { mime, bytes: Buffer.from(await r.arrayBuffer()) };
  };
}
