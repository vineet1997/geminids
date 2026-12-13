// Render a stable social card using the actual 2025 sky radiance overview.
import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import { Resvg } from "@resvg/resvg-js";
import { palette, clamp } from "../src/model";
import type { Land } from "../src/data";
const sky = readFileSync("public/data/sky/overview.bin");
const land: Land = JSON.parse(readFileSync("public/data/land.json", "utf8"));
const u32 = (value: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(value);
  return b;
};
function chunk(type: string, body: Buffer) {
  const bytes = Buffer.concat([Buffer.from(type), body]);
  return Buffer.concat([u32(body.length), bytes, u32(crc32(bytes))]);
}
const colors = palette("sky");
const rows = Buffer.alloc(1050 * (1050 * 4 + 1));
for (let y = 0; y < 1050; y++)
  for (let x = 0; x < 1050; x++) {
    const m = sky[(1049 - y) * 1050 + x] / 20 + 10;
    const color = colors[Math.round(clamp((m - 17) / 5) * 255)];
    rows.writeUInt32LE(color >>> 0, 4201 * y + 1 + 4 * x);
  }
const raster = Buffer.concat([
  Buffer.from("89504e470d0a1a0a", "hex"),
  chunk(
    "IHDR",
    Buffer.concat([u32(1050), u32(1050), Buffer.from([8, 6, 0, 0, 0])]),
  ),
  chunk("IDAT", deflateSync(rows)),
  chunk("IEND", Buffer.alloc(0)),
]);
const path = land
  .filter((r) => r.some(([x, y]) => x >= 65 && x <= 100 && y >= 5 && y <= 40))
  .map(
    (r) =>
      "M" +
      r
        .map(([x, y]) =>
          [
            (600 + (x - 65) * 17).toFixed(1),
            (12 + (40 - y) * 17).toFixed(1),
          ].join(","),
        )
        .join(" ") +
      "Z",
  )
  .join("");
const stars = Array.from(
  { length: 120 },
  (_, i) =>
    '<circle cx="' +
    ((i * 1237) % 1200) +
    '" cy="' +
    ((i * i * 73) % 628) +
    '" r="' +
    ((i % 4) * 0.45 + 0.5) +
    '" fill="#fff" opacity=".3"/>',
).join("");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1200" height="630">
 <defs><clipPath id="map"><path d="${path}"/></clipPath>
 <linearGradient id="edge" x1="0" x2="1"><stop stop-color="#081626"/><stop offset=".495" stop-color="#081626" stop-opacity=".98"/><stop offset=".605" stop-color="#081626" stop-opacity="0"/><stop offset=".935" stop-color="#081626" stop-opacity="0"/><stop offset="1" stop-color="#081626"/></linearGradient>
 <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#081626"/><stop offset=".18" stop-color="#081626" stop-opacity="0"/><stop offset=".83" stop-color="#081626" stop-opacity="0"/><stop offset="1" stop-color="#081626"/></linearGradient>
 </defs><rect width="1200" height="630" fill="#081626"/>
 <image clip-path="url(#map)" width="595" height="595" x="600" y="12" xlink:href="data:image/png;base64,${raster.toString("base64")}"/>
 <rect width="1200" height="630" fill="url(#edge)"/><rect width="1200" height="630" fill="url(#fade)"/>${stars}
 <path fill="#9af9d1" d="M80 139L283 19L93 153Z"/><circle cx="86" cy="146" r="12" fill="#fff"/>
 <path fill="#64b3ce" d="M113 157L248 85L120 165ZM40 133L175 63L47 140Z"/>
 <g font-family="Arial, DejaVu Sans" fill="#f6f8ff">
 <text x="68" y="286" font-weight="bold" font-size="106" letter-spacing="-5">Geminids</text>
 <text x="72" y="362" font-size="52" font-weight="bold" fill="#93edca">India viewing map</text>
 <text x="74" y="435" font-size="31">12–16 December 2026</text>
 <text x="74" y="531" font-size="26" fill="#bdcfe2">Compare dark skies, clouds and haze by hour.</text>
 <text x="1150" y="594" text-anchor="end" font-size="16" fill="#a8bbd3">Sky darkness · David Lorenz, 2025</text>
 </g></svg>`;
writeFileSync("public/social.png", new Resvg(svg).render().asPng());
