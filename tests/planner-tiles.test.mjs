import { test } from "node:test";
import assert from "node:assert/strict";
import { tiles } from "../server/planner-tiles.mjs";
const mock = () => {
  let t = 10000000;
  const calls = [];
  const serve = tiles(
    "example",
    async (url, init) => {
      calls.push({ url, init });
      assert(!url.includes("example"));
      assert.equal(init.headers["X-Goog-Api-Key"], "example");
      if (url.endsWith("/createSession"))
        return Response.json({
          session: "token",
          expiry: String(t / 1000 + 600),
          tileHeight: 256,
          tileWidth: 256,
        });
      if (url.includes("/viewport"))
        return Response.json({ copyright: "A © B", extra: "ignore" });
      return new Response(new Uint8Array([0, 1]), {
        headers: { "Content-Type": "image/png" },
      });
    },
    () => t,
  );
  return { serve, calls, expire: () => (t += 600000) };
};
test("use only allowed layers, bounded tile coordinates and viewports", async () => {
  const { calls, serve } = mock();
  for (const url of [
    "/tiles/bad/13/5/8",
    "/tiles/roads/10/0/1024",
    "/tiles/roads/25/2/2",
    "/tiles/satellite/11/1/-1",
    "/tiles/roads/10/20/30?foo",
    "/viewport/roads/12?89,12,15,14",
    "/viewport/satellite/12?10,12,10,9",
  ])
    await assert.rejects(serve(url), { status: 400 });
  assert.equal(calls.length, 0);
});
test("deduplicate concurrent sessions, separate the layers and renew before expiry", async () => {
  const { calls, serve, expire } = mock();
  await Promise.all([
    serve("/tiles/roads/10/10/10"),
    serve("/tiles/roads/10/11/11"),
  ]);
  assert.equal(calls.length, 3);
  const options = JSON.parse(calls[0].init.body);
  assert.deepEqual(options.layerTypes, ["layerRoadmap"]);
  assert.equal(options.overlay, true);
  const meta = await serve("/viewport/roads/10?29,28,77,76");
  assert.deepEqual(JSON.parse(meta.bytes), { copyright: "A © B" });
  assert.equal(calls.length, 4);
  await serve("/tiles/satellite/10/10/10");
  assert.equal(JSON.parse(calls[4].init.body).mapType, "satellite");
  assert.equal(JSON.parse(calls[4].init.body).overlay, undefined);
  expire();
  await serve("/tiles/roads/10/10/10");
  assert.equal(calls.length, 8);
});
test("do not forward upstream errors or HTML to the browser", async () => {
  const serve = tiles("mock", async (url) =>
    url.endsWith("/createSession")
      ? Response.json({
          session: "token",
          expiry: 1e10,
          tileWidth: 256,
          tileHeight: 256,
        })
      : new Response("not imagery"),
  );
  await assert.rejects(serve("/tiles/satellite/10/2/3"), { status: 502 });
});
