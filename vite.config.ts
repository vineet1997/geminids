import { defineConfig } from "vite";
import { existsSync } from "node:fs";
export default defineConfig({
  define: {
    "import.meta.env.VITE_DEPLOY_ENV": JSON.stringify(
      process.env.VERCEL_ENV || "local",
    ),
    __LOCAL_AIRBNB_MARK__: existsSync("public/brands/airbnb.png"),
  },
  build: {
    rollupOptions: {
      input: { home: "index.html", planner: "planner.html", map: "map.html" },
    },
  },
  plugins: [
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
