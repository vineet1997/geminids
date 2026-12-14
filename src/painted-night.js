// The Starry Night, 1889. Registered in the 960 × 766 scan's coordinates.
// https://commons.wikimedia.org/wiki/File:VanGogh-starry_night_ballance1.jpg
import { paintCity } from "./painted-city.js";

const stars = [
  [116, 54, 45],
  [233, 45, 26],
  [336, 49, 37],
  [400, 69, 26],
  [581, 82, 53],
  [235, 146, 34],
  [672, 191, 43],
  [321, 259, 25],
  [59, 351, 20],
  [142, 370, 31],
  [349, 407, 63],
  [860, 145, 109],
];
// Each line follows one painted current. Short dabs catch light in sequence.
// The underlying paint and the shoreline are never displaced.
const currents = [
  "M28 85 C120 353 302 150 394 151 C569 133 640 284 511 314",
  "M29 139 C145 375 303 170 423 174 C541 178 567 289 500 286",
  "M31 207 C164 366 289 221 409 202 Q504 191 489 280",
  "M351 278 C352 394 466 431 562 363 S719 317 690 376 Q661 422 621 384",
  "M373 273 C381 382 499 405 578 339 Q659 271 684 350",
  "M408 251 C434 355 481 374 573 322 S686 304 697 322",
  "M383 476 C532 424 717 451 791 383 Q849 313 927 298",
  "M388 521 C552 430 719 471 820 374 Q866 327 930 313",
];
const ease = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function canvas(parent, name) {
  const el = document.createElement("canvas");
  el.className = name;
  parent.append(el);
  return el;
}
function paths() {
  return currents.map((d) => {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    // SVG length queries are costly on phones. Sample the broad curves every
    // 12 scan pixels and interpolate the 2-pixel steps used by the highlights.
    const length = path.getTotalLength();
    const points = [];
    let a = path.getPointAtLength(0);
    for (let x = 0; x < length; x += 12) {
      const step = Math.min(12, length - x);
      const b = path.getPointAtLength(x + step);
      for (let i = 0; i < step; i += 2)
        points.push({
          x: a.x + (b.x - a.x) * (i / step),
          y: a.y + (b.y - a.y) * (i / step),
        });
      a = b;
    }
    return points;
  });
}
function accents(ctx, lines, time) {
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  stars.forEach(([x, y, r], i) => {
    const pulse = 0.5 + 0.5 * Math.sin(time * 1.6 + i * 8.7);
    const halo = ctx.createRadialGradient(x, y, 0, x, y, r * 1.32);
    halo.addColorStop(0, "#ffcd65");
    halo.addColorStop(0.42, "#e6b74766");
    halo.addColorStop(1, "#ffcf6600");
    ctx.fillStyle = halo;
    ctx.globalAlpha = 0.09 + 0.32 * pulse;
    ctx.fillRect(x - r * 1.4, y - r * 1.4, r * 2.8, r * 2.8);
  });
  ctx.lineCap = "round";
  lines.forEach((points, i) => {
    for (let j = 0; j < 24; j++) {
      const start = Math.floor(
        (time * (11 + (i % 3)) + j * 25.77 + i * 46) % (points.length - 9),
      );
      const a = points[start],
        b = points[start + 4 + (j % 5)];
      if (a.x > 146 && a.x < 246) continue;
      const delta = Math.sin(i * 34 + j * 28) * 10;
      ctx.globalAlpha =
        (0.09 + 0.08 * Math.sin(j * 45 + time * 2)) *
        Math.min(1, start / 18, (points.length - 9 - start) / 18);
      ctx.strokeStyle = j % 4 ? "#88c4ff" : "#ffeeb6";
      ctx.lineWidth = 1 + (j % 4) * 0.58;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y + delta);
      ctx.lineTo(b.x, b.y + delta + 0.4);
      ctx.stroke();
    }
  });
  ctx.restore();
}

// A fine, warm-edged mark against the much denser painted sky.
function streak(c, w, h, age) {
  const distance = Math.min(w * 0.47, h * 0.68);
  const stroke = Math.sin(Math.PI * age);
  const length = distance * 0.57 * stroke;
  const size = Math.max(1, Math.min(w, h) / 670);
  c.translate(w * 0.79, h * 0.09);
  c.rotate(2.64);
  c.translate(distance * age, 0);
  c.globalAlpha = Math.min(1, stroke * 2);
  const gold = c.createLinearGradient(-length, 0, 0, 0);
  gold.addColorStop(0, "#ffe69700");
  gold.addColorStop(0.65, "#ffdf81df");
  gold.addColorStop(1, "#ffffec");
  c.fillStyle = gold;
  c.shadowBlur = 7 * size;
  c.shadowColor = "#e79f34";
  c.beginPath();
  c.moveTo(-length, 0);
  c.lineTo(0, -1.5 * size);
  c.lineTo(0, 1.5 * size);
  c.fill();
  c.fillStyle = "#fffdeb";
  c.beginPath();
  c.ellipse(0, 0, 4 * size, 2 * size, 0, 0, Math.PI * 2);
  c.fill();
}

export function paintedNight(scene, random, shoot) {
  const stage = scene.querySelector(".nocturne");
  const film = stage.querySelector(".meteor-film");
  const plate = stage.querySelector(".oil");
  const scan = plate.querySelector(".scan");
  const light = canvas(stage, "paint-light");
  const dusk = document.createElement("div");
  dusk.className = "dusk";
  stage.append(dusk);
  const ink = canvas(stage, "terraces"),
    windows = canvas(stage, "windows");
  let sky,
    lines,
    galleryCrop,
    frame,
    w = 0,
    h = 0,
    part = -1,
    elapsed = 0,
    last,
    duration = 0;
  let held = false,
    dim = false;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // The painting is reserved for Lights off, independent of intro playback.
  function loadPainting() {
    if (sky) return;
    sky = new Image();
    sky.alt = "";
    sky.src = innerWidth <= 720 || navigator.connection?.saveData
      ? "/starry-night-small.jpg" : "/starry-night.jpg";
    scan.append(sky);
    lines = paths();
    sky.decode().then(
      () => stage.classList.add("loaded"),
      () => sky.remove(),
    );
  }
  function size() {
    if (part < 0 && !dim) return;
    const a = scene.clientWidth,
      b = scene.clientHeight;
    if (!a || !b) return;
    const d = Math.min(devicePixelRatio, 1.6, 1720 / Math.max(a, b));
    if (
      w === Math.round(a * d) &&
      h === Math.round(b * d) &&
      galleryCrop === dim
    )
      return;
    galleryCrop = dim;
    w = Math.round(a * d);
    h = Math.round(b * d);
    light.width = w;
    light.height = h;
    if (dim) {
      const crop = scan.getBoundingClientRect();
      const origin = plate.getBoundingClientRect();
      const scale = (crop.width * w) / (960 * a);
      const dx = ((crop.left - origin.left) * w) / a;
      const dy = ((crop.top - origin.top) * h) / b;
      light.getContext("2d").setTransform(scale, 0, 0, scale, dx, dy);
    }
    for (const c of [ink, windows]) {
      c.width = w;
      c.height = Math.ceil(Math.min(h / 690, w / 690) * 258);
      c.style.height = (c.height / h) * 100 + "%";
    }
    paintCity(
      ink.getContext("2d"),
      windows.getContext("2d"),
      w,
      ink.height,
      random(9875),
    );
    render();
  }
  new ResizeObserver(size).observe(scene);
  function render() {
    if (!w || (part < 0 && !dim)) return;
    const t = elapsed / 1000;
    // During the first crossfade the city arrives before its light pollution.
    const p =
      part === 0
        ? t - duration / 1000
        : part === 1
          ? t
          : part === 2
            ? t + 7
            : 0;
    const rise = dim ? 1 : ease(-1.3, 0.95, p);
    const glow = dim ? 0 : ease(-0.65, 4.15, p);
    stage.style.opacity = part === 2 ? 1 - ease(0, 3.8, t) : 1;
    film.style.opacity = dim ? 0 : 1 - ease(-0.15, 2.8, p);
    plate.style.opacity = dim ? 1 : 0;
    dusk.style.opacity = glow;
    ink.style.opacity = rise;
    windows.style.opacity = glow;
    // The video supplies all the light in the opening. Do not repaint an
    // empty full-screen effects canvas on top of every decoded frame.
    if (!dim && part < 2 && t > 0) return;
    const ctx = light.getContext("2d");
    ctx.save();
    ctx.resetTransform();
    ctx.clearRect(0, 0, w, h);
    ctx.restore();
    if (dim) accents(ctx, lines, t);
    if (!reduced.matches) {
      const moment = dim
        ? (t - 1.45) / 1.1
        : part === 2
          ? (t - 1.2) / 1.06
          : -1;
      if (moment > 0 && moment < 1) {
        ctx.save();
        ctx.resetTransform();
        if (part === 2)
          shoot(
            ctx,
            w,
            h,
            0.76,
            0.075,
            Math.min(w * 0.44, h * 0.63),
            2.68,
            moment,
          );
        else streak(ctx, w, h, moment);
        ctx.restore();
      }
    }
  }
  function tick(now) {
    if (now - last >= 32) {
      elapsed += now - last;
      last = now;
      render();
    }
    if (
      (dim && elapsed < 6500) ||
      part === 0 ||
      (part === 1 && elapsed < 5000) ||
      (part === 2 && elapsed < 3900)
    )
      frame = requestAnimationFrame(tick);
  }
  function sync() {
    cancelAnimationFrame(frame);
    const active = part >= 0 || dim;
    if (!active) {
      stage.style.opacity = 0;
      return;
    }
    if (dim) loadPainting();
    size();
    render();
    if (!held && !reduced.matches && !document.hidden) {
      // A queued frame can have a timestamp from before the story began.
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  return {
    beat(n, ms = 0) {
      part = n;
      duration = ms;
      elapsed = 0;
      sync();
    },
    hold(pause) {
      held = pause;
      sync();
    },
    lights(value) {
      if (dim !== value) {
        dim = value;
        elapsed = 0;
        sync();
      } else if (dim) sync();
    },
  };
}
