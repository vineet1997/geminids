// Geminids line drawings. Keep essential silhouettes readable at 18 px.
// Use a flat colour in toolbars, with an ivory highlight in the night guide.
const line = (d: string) => `<path d="${d}"/>`;
const solid = (d: string) =>
  `<path d="${d}" fill="currentColor" stroke="none"/>`;
const shine = (x: number, y: number, size: number) =>
  `<path transform="translate(${x} ${y}) scale(${size})" d="M0-1C.1-.26.22-.15.85 0 .22.13.1.3 0 1-.12.3-.2.12-.85 0-.22-.13-.11-.3 0-1Z" fill="var(--glint,currentColor)" stroke="none"/>`;
const ring = (x: number, y: number, r: number) =>
  `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const glow = (d: string) =>
  `<path d="${d}" fill="currentColor" stroke="none" opacity=".22"/>`;
const haze = line("M2 14.4h14m-9 3h14M3 20.4h9.5M19.5 14.4h2");
const book = line("M2 4q5-1 10 2 5-3 10-2v15q-5-1-10 2-5-3-10-2ZM12 6v15");
const needle = solid(
  "M21.7 1.4 14 22a.8.8 0 0 1-1.5 0L10 14 2 11.3A.8.8 0 0 1 2 10ZM11 12.7l2.3 6.3 5.3-13.3Z",
);
const outward = solid("M3 20 16.9 5.4H9V3.8h11v11h-1.6V7.1L4 21z");
const arrow = line("M2 12h19m-7-6 7 6-7 6");
const frame = line("M3 9V4h5m8 0h5v5m0 6v5h-5M8 20H3v-5");
const moon =
  line("M16.5 3.3a9.3 9.3 0 1 0 4.1 13.4A9 9 0 0 1 16.5 3.3Z") +
  glow("M16.5 3.3a9.3 9.3 0 1 0 4.1 13.4A9 9 0 0 1 16.5 3.3Z") +
  shine(17.8, 9.5, 3.6) +
  shine(21, 5, 1.6);
const cloud =
  line(
    "M6 18.8a4 4 0 1 1 .6-8 6 6 0 0 1 11.7 1.3 3.4 3.4 0 1 1 .4 6.7ZM6.6 10.8q1.8.2 2.7 1.9",
  ) +
  glow("M2.6 16q2 1 6-.6t7 0q4 1 6-1 1.2 4.5-3.5 4.5H6.4Q3 19 2.6 16") +
  shine(5, 5, 3) +
  shine(20.4, 6, 1.8);
const season = ring(12, 13, 8.8) + line("M12 7.4v5.8l4 2.1M9 1.7h6");
const drawings = {
  search:
    ring(10.25, 10.25, 7.6) +
    solid("m14.8 16.1 1.3-1.3 6.1 5.6a1.36 1.36 0 0 1-1.9 1.9Z") +
    shine(10, 10, 4.5),
  "locate-fixed": needle,
  play:
    line("M6.5 3.8 20 12 6.5 20.2Z") +
    glow("M6.5 3.8 20 12 6.5 20.2Z") +
    shine(3, 4, 2.4),
  map:
    line("m2 5 6-2.5 8 3 6-2.5v16l-6 2.5-8-3L2 21ZM8 2.5v16m8-13v16") +
    glow("m8 2.5 8 3v16l-8-3Z"),
  "map-pin":
    line(
      "M12 22C10 20 4.5 13.7 4.5 9a7.5 7.5 0 0 1 15 0c0 4.7-5.5 11-7.5 13Z",
    ) + shine(12, 9, 4.6),
  "map-pin-house": line(
    "M12 22C10 20 4.5 13.7 4.5 9a7.5 7.5 0 0 1 15 0c0 4.7-5.5 11-7.5 13ZM8 10l4-4 4 4m-7 0v3h6v-3",
  ),
  stars:
    shine(8, 15.5, 7) +
    shine(18, 6, 4.7) +
    shine(18, 19, 2.5) +
    solid("M8 9Q13 3 23 1 14 4 10 10Z"),
  sparkles:
    shine(7, 16, 7) +
    solid("M8 10Q13 4 23 1 14 6 11 12ZM12 13Q17 10 22 9L13 15Z") +
    shine(4, 5, 3.6) +
    shine(18, 19, 3),
  "building-2":
    line(
      "M1.5 21H23M3.5 21v-8h5v8m0-8V8h6v13m0-9h6v9M11.5 8V5M6 16v1m5.5-6v1m0 3v1m6-1v1",
    ) +
    glow("M3.5 21v-8h5V8h6v4h6v9Z") +
    shine(18.6, 5.7, 4) +
    line("M3.5 8.5 5.4 10M7 4.5l.8 1.7"),
  cloud: cloud,
  moon: moon,
  "cloud-moon": cloud + line("M8.8 5A8 8 0 0 1 17 2q-2 2-1.6 4"),
  "cloud-fog":
    haze + line("m3 11 4.5-5 3.7 4.7m-1.2-1.6 4-5.6 6.6 8") + shine(20, 4, 2.6),
  sunset:
    line(
      "M1.7 18h20.6M6 21h12M5.7 18a6.3 6.3 0 0 1 12.6 0M3 10l1.8 1.5M21 10l-1.8 1.5",
    ) + shine(12, 5.7, 5.4),
  sun:
    ring(12, 12, 4.5) +
    line(
      "M12 1v3m0 16v3M1 12h3m16 0h3M4.3 4.3l2.3 2.3m10.8 10.8 2.3 2.3M4.3 19.7l2.3-2.3M17.4 6.6l2.3-2.3",
    ),
  droplets:
    line(
      "M10 3Q3.5 12 3.5 15a6.5 6.5 0 0 0 13 0Q16.5 12 10 3ZM6.5 15q0 2.9 3 3.4",
    ) + shine(19, 8, 4),
  thermometer:
    line(
      "M8 14V5a3 3 0 0 1 6 0v9a4.9 4.9 0 1 1-6 0ZM11 10v8m6-13h3m-3 4h2m-2 4h3",
    ) + ring(11, 18, 1.25),
  eye: line("M1.6 12Q12-3 22.4 12 12 27 1.6 12Z") + shine(12, 12, 5.6),
  route:
    ring(5, 18.6, 2.2) +
    line("M7.2 18.6h10a3.3 3.3 0 0 0 0-6.6H7a3 3 0 0 1 0-6h5") +
    shine(17.5, 5.6, 5.5),
  "bed-double":
    line(
      "M2 20v-6h20v6M2 17.5h20M3.5 14V7h17v7M6 14v-3.4h4.5V14m3 0v-3.4H18V14",
    ) + shine(12, 3.4, 2.7),
  house:
    line("m1.5 12 10.5-9 10.5 9M4.5 10v11h15V10m-10 11v-7h5v7") +
    shine(19, 4, 3),
  "book-open": book + shine(6.7, 10.8, 3.8) + line("M15 10l4-1m-4 5 4-1"),
  send:
    line("m2 9 20-6-6.4 18-5.3-6.6ZM10.3 14.4 22 3M5 15l-2 2m5 0-3 4") +
    glow("M22 3 10.3 14.4l5.3 6.6Z"),
  download:
    line("M12 2v13m-5-5 5 5 5-5M3 15v5.5h18V15") + shine(19.5, 4.5, 3.3),
  orbit:
    ring(12, 12, 7.2) +
    line("M5 11C-8 26 29 11 21 6M17 6l1.5-.5") +
    shine(17.5, 5, 4),
  "share-2":
    ring(5, 12, 2.9) +
    ring(18, 5, 2.9) +
    ring(18, 19, 2.9) +
    line("M7.5 10.6 15.4 6.4m-7.9 7 7.9 4.2"),
  layers:
    line("M2 7 12 2l10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5") +
    glow("M2 7 12 2l10 5-10 5Z"),
  "sliders-horizontal":
    line("M2 7h4m5 0h11M2 17h11m5 0h4") +
    ring(8.5, 7, 2.5) +
    ring(15.5, 17, 2.5),
  "chart-no-axes-combined": line(
    "M2 4v16h20M5 14l4-5 4 3 8-8M5 17l5-3 4 2 7-5",
  ),
  "shield-check": line("m12 2 8 3v6q0 6-8 11-8-5-8-11V5ZM8 11l3 3 5-6"),
  "clock-3": season,
  "calendar-days":
    line("M3 5h18v16H3ZM3 10h18M8 2v5m8-5v5") + shine(12, 15.5, 4.5),
  "panel-left-close": line("M2 4h20v16H2ZM9 4v16m8-11-3 3 3 3"),
  expand: frame + shine(12, 12, 5),
  maximize: frame,
  "arrow-up-right": outward,
  "arrow-right": arrow,
  "arrow-left": line("M22 12H3m7-6-7 6 7 6"),
  "chevron-right": line("m8.5 5 7 7-7 7"),
  "chevron-left": line("m15.5 5-7 7 7 7"),
  "chevron-down": line("m5 8.5 7 7 7-7"),
  plus: line("M3 12h18M12 3v18"),
  minus: line("M3 12h18"),
  x: line("M5 5l14 14M19 5 5 19"),
  north: solid("M12 1 21 23 12 17Z") + line("M12 2 3 22l9-5Z"),
};
export type Glyph = keyof typeof drawings;
export function icon(name: Glyph, size = 20) {
  return `<svg aria-hidden="true" focusable="false" class="glyph glyph-${name}" viewBox="0 0 24 24" width="${size}" height="${size}" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" fill="none">${drawings[name]}</svg>`;
}
// Static HTML uses placeholders. Only hard-coded names can select a drawing.
export function paint(root: Document | HTMLElement = document) {
  for (const el of root.querySelectorAll<HTMLElement>("i[data-glyph]")) {
    const name = el.dataset.glyph as Glyph;
    if (Object.hasOwn(drawings, name)) el.outerHTML = icon(name);
  }
}
declare const __LOCAL_AIRBNB_MARK__: boolean;
export function provider(name: "maps" | "airbnb" | "hotels") {
  if (name === "airbnb" && !__LOCAL_AIRBNB_MARK__) return icon("house", 18);
  return `<img class="provider" src="/brands/${name}.png" width="20" height="20" alt="" aria-hidden="true">`;
}
