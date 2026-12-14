import { paintedNight } from "./painted-night.js";

// A drawn landscape, independent of the weather and of the meteor model.
// Render the sky and each horizon once. Only the small moving trails redraw.
function random(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const rand = random(5439),
  table = Float32Array.from({ length: 65536 }, rand);
function noise(x, y) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = (i + 257 * j) & 65535;
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return (
    (table[k] * (1 - u) + table[(k + 1) & 65535] * u) * (1 - v) +
    (table[(k + 257) & 65535] * (1 - u) + table[(k + 258) & 65535] * u) * v
  );
}
const exp = (x) => Math.exp(-x * x);
function mist(x, y) {
  let n = 0;
  for (let s = 1; s < 100; s *= 2.15)
    n += (noise(x * s, y * s) - 0.5) / Math.pow(s, 0.67);
  return n;
}
function glow(ctx, x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, "transparent");
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}
function sky(c, w, h) {
  const rng = random(793);
  const W = Math.min(w, 940),
    H = Math.round((W * h) / w);
  const base = document.createElement("canvas");
  base.width = W;
  base.height = H;
  const b = base.getContext("2d"),
    image = b.createImageData(W, H);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const u = i / W,
        v = j / H,
        x = (i - W * 0.5) / H;
      const a = mist(3 * x + 15, 3 * v + 5);
      const d = (u - 0.97 + 0.38 * v) * Math.min(1.45, w / h) + 0.07 * a;
      const b = mist(12 * x + 7, 12 * v + 3);
      const gal =
        exp(d / 0.125) *
        (0.6 + b * 0.77 + a * 0.3) *
        (0.77 - 0.5 * exp((d + 0.02 + b * 0.03) / 0.022));
      const band = exp(d / 0.31) * (0.4 + a * 0.52);
      const atmosphere =
        exp((v - 0.83 + 0.03 * a) / 0.21) *
        (0.68 + 0.36 * exp((u - 0.47) / 0.26) + 0.13 * b);
      const lastLight =
        exp((v - 0.814 + 0.024 * a) / 0.078) *
        (0.24 + 0.76 * exp((u - 0.46) / 0.33));
      const stars = (rng() - 0.5) * 6 + gal * (rng() - 0.5) * 35;
      const p = (j * W + i) * 4;
      image.data[p] =
        5 +
        9 * v +
        gal * 78 +
        band * 16 +
        atmosphere * 78 +
        lastLight * 158 +
        stars;
      image.data[p + 1] =
        11 +
        21 * v +
        gal * 75 +
        band * 28 +
        atmosphere * 63 +
        lastLight * 58 +
        stars;
      image.data[p + 2] =
        23 +
        38 * v +
        gal * 92 +
        band * 47 +
        atmosphere * 71 +
        lastLight * 15 +
        stars;
      image.data[p + 3] = 255;
    }
  b.putImageData(image, 0, 0);
  c.drawImage(base, 0, 0, w, h);
  const area = w * h;
  c.globalCompositeOperation = "lighter";
  for (let n = 0; n < area / 92; n++) {
    let y = rng() * 0.81,
      x = rng();
    if (n % 2) x = 0.97 - 0.38 * y + (rng() + rng() + rng() - 1.5) * 0.18;
    const r = 0.25 + rng() ** 12 * 1.15;
    const alpha =
      (0.12 + rng() ** 3 * 0.79) *
      (1 - 0.7 * exp((x - 0.5) / 0.26) * exp((y - 0.41) / 0.23));
    c.globalAlpha = alpha;
    const X = x * w,
      Y = y * h;
    c.fillStyle = rng() < 0.2 ? "#ffdfba" : "#cfdeff";
    c.beginPath();
    c.arc(X, Y, r, 0, 7);
    c.fill();
    if (r > 1.08) {
      glow(c, X, Y, 6, "#7da8ff80");
      if (alpha > 0.76) {
        c.fillStyle = "#ffeece";
        c.fillRect(X - 0.4, Y - 4, 0.8, 8);
        c.fillRect(X - 3, Y - 0.4, 6, 0.8);
      }
    }
  }
  c.globalCompositeOperation = "source-over";
  c.globalAlpha = 1;
}
function ridge(c, w, h, profile, seed, amp, color, trees = 0, snow = false) {
  const rng = random(seed),
    line = new Float32Array(w + 1);
  let j = 1;
  for (let i = 0; i <= w; i++) {
    const u = i / w;
    while (u > profile[j][0]) j++;
    const [a, y] = profile[j - 1],
      [b, z] = profile[j];
    line[i] = Math.round(
      (y + ((z - y) * (u - a)) / (b - a) + amp * mist((i / h) * 15, seed)) * h,
    );
  }
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(0, h);
  for (let i = 0; i <= w; i++) c.lineTo(i, line[i]);
  c.lineTo(w, h);
  c.fill();
  if (snow) {
    const depth = Math.floor(h * 0.124);
    for (let i = 0; i < w; i++) {
      const y = line[i],
        slope = (line[Math.min(i + 12, w)] - line[Math.max(0, i - 12)]) / 24;
      const light = Math.min(0.96, Math.max(0, 0.3 + slope * 0.75));
      for (let k = 0; k < depth; k += 2) {
        const t = k / depth;
        const v =
          noise((i - 0.6 * k) / 12, seed + k / 70) * 0.7 +
          noise((i - 0.41 * k) / 4, seed + k / 16) * 0.3;
        const coverage = 1 - t * 1.4 + (0.69 - y / h) * 2;
        if (v < coverage) {
          c.fillStyle = `rgba(${light > 0.54 ? "248,205,197" : "144,164,210"},${(0.065 + 0.48 * light) * v * (1 - t)})`;
          c.fillRect(i, y + k, 1, 2);
        }
      }
    }
  }
  if (trees) {
    c.fillStyle = color;
    for (let i = 0; i < w; i += 1 + rng() * 4) {
      const base = line[i | 0] + 3;
      const height =
        h *
        trees *
        (0.25 + rng() ** 3) *
        (0.4 + 0.65 * Math.abs(i / w - 0.5) * 2);
      const top = base - height;
      c.fillRect(i, top, 1, height);
      for (let k = 0; k < height; k += 1 + rng()) {
        const b = k * (0.06 + rng() * 0.18);
        c.beginPath();
        c.moveTo(i, top + k - 3);
        c.lineTo(i - b, top + k + 1);
        c.lineTo(i + b, top + k);
        c.fill();
      }
    }
  }
  return line;
}
function mountains(c, w, h) {
  const rng = random(178);
  ridge(
    c,
    w,
    h,
    [
      [0, 0.69],
      [0.16, 0.75],
      [0.23, 0.7],
      [0.32, 0.76],
      [0.46, 0.79],
      [0.61, 0.73],
      [0.69, 0.74],
      [0.88, 0.63],
      [1, 0.72],
    ],
    12,
    0.041,
    "#696189",
  );
  ridge(
    c,
    w,
    h,
    [
      [0, 0.67],
      [0.085, 0.58],
      [0.14, 0.66],
      [0.18, 0.635],
      [0.29, 0.756],
      [0.32, 0.734],
      [0.42, 0.8],
      [0.55, 0.825],
      [0.69, 0.751],
      [0.76, 0.702],
      [0.79, 0.72],
      [0.918, 0.565],
      [0.96, 0.64],
      [1, 0.61],
    ],
    65,
    0.043,
    "#333c60",
    0,
    true,
  );
  ridge(
    c,
    w,
    h,
    [
      [0, 0.715],
      [0.21, 0.78],
      [0.42, 0.845],
      [0.55, 0.843],
      [0.69, 0.786],
      [0.83, 0.742],
      [1, 0.648],
    ],
    53,
    0.027,
    "#242d4b",
    0.007,
  );
  const road = ridge(
    c,
    w,
    h,
    [
      [0, 0.76],
      [0.2, 0.823],
      [0.43, 0.863],
      [0.64, 0.84],
      [0.86, 0.81],
      [1, 0.743],
    ],
    11,
    0.015,
    "#151f36",
    0.016,
  );
  for (let i = 0; i < 200; i++) {
    const x = Math.floor(w * (0.2 + 0.46 * rng())),
      y = road[x] + rng() ** 2 * 17;
    if (noise(x / 23, y / 25) < 0.54) continue;
    c.fillStyle = rng() < 0.77 ? "#f7bf87" : "#f4eacc";
    c.fillRect(x, y, 0.6 + rng() * 1.5, 1);
    glow(c, x, y, 3, "#f79a6255");
  }
  const bank = ridge(
    c,
    w,
    h,
    [
      [0, 0.78],
      [0.19, 0.874],
      [0.37, 0.922],
      [0.54, 0.91],
      [0.72, 0.856],
      [0.82, 0.864],
      [1, 0.78],
    ],
    81,
    0.009,
    "#080e1c",
    0.047,
  );
  const x = Math.floor(w * 0.71),
    y = bank[x] + 3,
    k = Math.max(0.58, Math.min(w / 1150, h / 730));
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.fillStyle = "#070e19";
  c.fillRect(-21, -19, 48, 28);
  c.fillRect(9, -35, 4, 18);
  c.beginPath();
  c.moveTo(-27, -17);
  c.lineTo(-9, -35);
  c.lineTo(15, -35);
  c.lineTo(33, -17);
  c.fill();
  c.strokeStyle = "#6c6271";
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(-27, -17);
  c.lineTo(-9, -35);
  c.lineTo(15, -35);
  c.stroke();
  for (let u of [-15, -9, 5, 16]) {
    c.fillStyle = "#ffdb97";
    c.fillRect(u, -14, 4, 7);
    glow(c, u + 2, -10, 14, "#fa883885");
  }
  c.restore();
  ridge(
    c,
    w,
    h,
    [
      [0, 0.875],
      [0.23, 0.942],
      [0.51, 0.969],
      [0.74, 0.932],
      [0.91, 0.891],
      [1, 0.846],
    ],
    55,
    0.013,
    "#040810",
    0.092,
  );
}
function skyline(c, w, h) {
  const rng = random(624);
  for (let j = 0; j < 3; j++) {
    c.fillStyle = ["#413c56", "#1c2033", "#080d19"][j];
    for (let x = -4; x < w;) {
      const width = 9 + rng() * h * 0.042,
        y =
          h *
          (0.85 +
            j * 0.047 -
            rng() ** 3 * 0.105 -
            0.04 * Math.cos((x / w) * 12));
      c.fillRect(x, y, width, h - y);
      c.fillRect(x + 2, y - 3, width * 0.5, 4);
      if (rng() < 0.18) c.fillRect(x + 6, y - 12, 1, 16);
      c.save();
      for (let i = x + 3; i < x + width - 3; i += 5)
        for (let k = y + 4; k < h; k += 6) {
          if (rng() > 0.28) continue;
          c.fillStyle = rng() < 0.73 ? "#ffc27c88" : "#e6f1f877";
          c.fillRect(i, k, 2, 2);
        }
      c.restore();
      x += width + 1;
    }
  }
}

function shoot(c, w, h, x, y, length, angle, age) {
  if (age <= 0 || age >= 1) return;
  const travel = length * (1 - (1 - age) ** 2);
  const len = length * Math.sin(Math.PI * age) * 0.72;
  c.save();
  c.translate(x * w, y * h);
  c.rotate(angle);
  c.translate(travel, 0);
  c.globalCompositeOperation = "lighter";
  c.globalAlpha = Math.min(1, age * 8, (1 - age) * 3);
  const tail = c.createLinearGradient(-len, 0, 0, 0);
  tail.addColorStop(0, "#a0d3ff00");
  tail.addColorStop(0.64, "#9cd7ff9c");
  tail.addColorStop(0.96, "#fff4dc");
  tail.addColorStop(1, "#fff9ea");
  c.fillStyle = tail;
  for (const [s, a] of [
    [5, 0.055],
    [2.6, 0.15],
    [0.9, 1],
  ]) {
    c.globalAlpha *= a;
    c.beginPath();
    c.moveTo(-len, 0);
    c.lineTo(-3, s);
    c.lineTo(0, 0);
    c.lineTo(-3, -s);
    c.fill();
    c.globalAlpha /= a;
  }
  glow(c, -3, 0, 22, "#90caff77");
  glow(c, -2, 0, 9, "#ffe4bfed");
  c.fillStyle = "#fff";
  c.beginPath();
  c.ellipse(-2, 0, 3, 1.35, 0, 0, 7);
  c.fill();
  c.restore();
}

export function startSky(scene) {
  const art = paintedNight(scene, random, shoot);
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  const skyLayer = scene.querySelector("#stars"),
    hills = scene.querySelector("#hills"),
    city = scene.querySelector("#city"),
    trails = scene.querySelector("#trails");
  let w,
    h,
    frame,
    elapsed = 0,
    previous = 0,
    waiting,
    paused = false;
  function paint() {
    const width = scene.clientWidth,
      height = scene.clientHeight;
    if (!width || !height || document.body.hasAttribute("data-atlas")) return;
    const d = Math.min(devicePixelRatio, 2, 2100 / Math.max(width, height));
    const W = Math.round(width * d),
      H = Math.round(height * d);
    if (W === w && H === h) return;
    w = W;
    h = H;
    for (const layer of [skyLayer, hills, city, trails]) {
      layer.width = w;
      layer.height = h;
    }
    sky(skyLayer.getContext("2d"), w, h);
    mountains(hills.getContext("2d"), w, h);
    skyline(city.getContext("2d"), w, h);
    draw();
  }
  let drawn = false;
  function draw() {
    if (!w) return;
    const c = trails.getContext("2d");
    if (drawn) c.clearRect(0, 0, w, h);
    drawn = false;
    const l = Math.min(w, h * 1.45);
    const sec = elapsed / 1000;
    for (const [start, x, y, len, angle, duration] of [
      [0.12, 0.88, 0.07, 0.48, 2.58, 1.39],
      [0.87, 0.2, 0.09, 0.24, 2.31, 0.92],
      [2.68, 0.68, 0.02, 0.17, 2.42, 0.73],
      [5.26, 0.45, 0.08, 0.38, 2.6, 1.21],
      [8.2, 0.98, 0.34, 0.29, 2.73, 0.85],
      [11.49, 0.75, 0.1, 0.32, 2.61, 1],
      [12.04, 0.55, 0.06, 0.22, 2.45, 0.78],
      [14.06, 0.29, 0.33, 0.24, 2.66, 1.08],
    ]) {
      const age = ((sec + 16 - start) % 16) / duration;
      if (age <= 0 || age >= 1) continue;
      drawn = true;
      shoot(c, w, h, x, y, l * len, angle, age);
    }
  }
  function loop(now) {
    if (previous && now - previous < 16) {
      frame = requestAnimationFrame(loop);
      return;
    }
    if (previous) elapsed += Math.min(80, now - previous);
    previous = now;
    draw();
    frame = requestAnimationFrame(loop);
  }
  function sync() {
    cancelAnimationFrame(frame);
    previous = 0;
    const inStory = document.body.classList.contains("watching");
    const lightsOff = scene.classList.contains("dim");
    art.lights(lightsOff);
    const quiet =
      inStory || lightsOff ||
      document.body.classList.contains("clouded") ||
      ["outside", "plan"].includes(document.body.dataset.page);
    if ((media.matches || quiet) && drawn) {
      trails.getContext("2d").clearRect(0, 0, w, h);
      drawn = false;
    }
    if (
      !paused &&
      !quiet &&
      !media.matches &&
      !document.hidden &&
      !document.body.hasAttribute("data-atlas")
    )
      frame = requestAnimationFrame(loop);
  }
  new ResizeObserver(() => {
    clearTimeout(waiting);
    waiting = setTimeout(paint, 80);
  }).observe(scene);
  document.addEventListener("visibilitychange", sync);
  media.addEventListener("change", sync);
  paint();
  sync();
  return {
    sync,
    beat: art.beat,
    hold(value) {
      paused = value;
      art.hold(value);
      sync();
    },
    restart() {
      elapsed = 0;
      sync();
    },
  };
}
