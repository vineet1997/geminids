import { service } from "./planner-service.mjs";
import { tiles } from "./planner-tiles.mjs";
import { places } from "./places.mjs";

export function plannerHandler(send = fetch) {
  let active, request, image, search;
  return async function handle(req, res, key) {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const fail = (code) => {
      res.statusCode = code;
      res.end();
    };
    const h = req.headers;
    if (h["sec-fetch-site"] && h["sec-fetch-site"] !== "same-origin")
      return fail(403);
    const origin = h.origin;
    if (
      origin &&
      origin !== "null" &&
      !["https://" + h.host, "http://" + h.host].includes(origin)
    )
      return fail(403);
    if (!origin || origin === "null") {
      if (h["sec-fetch-site"] !== "same-origin") return fail(403);
    }
    if (!key) return fail(503);
    if (key !== active) {
      active = key;
      request = service(key, send);
      search = places(key, send);
      image = tiles(key, send);
    }
    const path =
      new URL(req.url, "http://localhost").searchParams.get("path") || "";
    try {
      if (req.method === "GET") {
        const { bytes, mime } = await image(path);
        res.setHeader("Content-Type", mime);
        return res.end(bytes);
      }
      if (
        req.method !== "POST" ||
        !["/trip", "/outline", "/places"].includes(path)
      )
        return fail(405);
      if (
        h["x-night"] !== "1" ||
        !/^application\/json(?:;|$)/i.test(h["content-type"] || "")
      )
        return fail(415);
      if (+h["content-length"] > 1024) return fail(413);
      let data;
      try {
        let raw = req.body;
        if (raw === undefined) {
          raw = "";
          for await (const chunk of req) {
            raw += chunk;
            if (raw.length > 1024) return fail(413);
          }
        }
        data = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (JSON.stringify(data).length > 1024) return fail(413);
      } catch {
        return fail(400);
      }
      const value =
        path === "/places"
          ? await search(data)
          : await request(path.slice(1), data);
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(value));
    } catch (e) {
      fail([400, 429, 503].includes(e.status) ? e.status : 502);
    }
  };
}
export const servePlanner = plannerHandler();
