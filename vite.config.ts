import {
  defineConfig,
  loadEnv,
  type PreviewServer,
  type ViteDevServer,
} from "vite";
import { existsSync } from "node:fs";
import { servePlanner } from "./server/planner.mjs";
import { serveDrives } from "./server/drives.mjs";

function localDrives(server: ViteDevServer | PreviewServer) {
  const key = loadEnv(
    server.config.mode,
    process.cwd(),
    "GOOGLE_MAPS_SERVER_KEY",
  ).GOOGLE_MAPS_SERVER_KEY;
  server.middlewares.use("/api/planner", (req, res) =>
    servePlanner(req, res, key),
  );
  server.middlewares.use("/api/drives", (req, res) => {
    const env = loadEnv(
      server.config.mode,
      process.cwd(),
      "GOOGLE_MAPS_SERVER_KEY",
    );
    return serveDrives(req, res, env.GOOGLE_MAPS_SERVER_KEY);
  });
}
export default defineConfig({
  optimizeDeps: {
    include: [
      "leaflet",
      "@photostructure/tz-lookup",
      "@mapbox/vector-tile",
      "pbf",
      "@vercel/analytics",
      "astronomy-engine",
    ],
  },
  server: {
    proxy: {
      ...(process.env.LIVE_FORECAST === "1"
        ? {
            "^/data/(world/(forecast\\.json|[a-f0-9]{64}\\.bin)|local/([0-9]+-[0-9]+|candidates)-wx-|forecast\\.json|wx-|areas/)":
              {
                target: "https://geminids-phi.vercel.app",
                changeOrigin: true,
                configure(proxy: import("vite").HttpProxy.Server) {
                  proxy.on("proxyReq", (req) => {
                    for (const key of [
                      "cookie",
                      "authorization",
                      "referer",
                      "origin",
                    ])
                      req.removeHeader(key);
                  });
                },
              },
          }
        : {}),
      // Local development and preview mirror the public tile fallback in vercel.json.
      "^/sky-data/[0-9a-z-]+/[0-9a-z.-]+$": {
        target: "https://geminids-phi.vercel.app",
        changeOrigin: true,
        configure(proxy) {
          proxy.on("proxyReq", (req) => {
            for (const key of ["cookie", "authorization", "referer", "origin"])
              req.removeHeader(key);
          });
        },
      },
    },
  },
  define: {
    __PLACES_ENABLED__:
      !!loadEnv("production", process.cwd(), "GOOGLE_MAPS_SERVER_KEY")
        .GOOGLE_MAPS_SERVER_KEY &&
      (!process.env.VERCEL || process.env.ENABLE_PLACES === "1"),
    __PLANNER_ENABLED__:
      !!loadEnv("production", process.cwd(), "GOOGLE_MAPS_SERVER_KEY")
        .GOOGLE_MAPS_SERVER_KEY &&
      (!process.env.VERCEL || process.env.ENABLE_REGION_PLANNER === "1"),
    __DRIVES_ENABLED__:
      !process.env.VERCEL || !!process.env.GOOGLE_MAPS_SERVER_KEY,
    "import.meta.env.VITE_DEPLOY_ENV": JSON.stringify(
      process.env.VERCEL_ENV || "local",
    ),
    __LOCAL_AIRBNB_MARK__: existsSync("public/brands/airbnb.png"),
  },
  build: {
    rollupOptions: {
      input: {
        travel: "travel.html",
        home: "index.html",
        planner: "planner.html",
        map: "map.html",
      },
    },
  },
  plugins: [
    {
      name: "local-drives",
      configureServer: localDrives,
      configurePreviewServer: localDrives,
    },
    {
      name: "social-domain",
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return html.replace(
            "%VITE_SITE_URL%",
            (process.env.VITE_SITE_URL || "https://geminids.vineet.cc").replace(
              /\/$/,
              "",
            ),
          );
        },
      },
    },
  ],
});
