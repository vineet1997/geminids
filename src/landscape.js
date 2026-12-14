import { paintedNight } from "./painted-night.js";

import { glow, random, sky, mountains, skyline } from "./landscape-paint.js";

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
  let worker;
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
    trails.width = w;
    trails.height = h;
    draw();
    worker?.terminate();
    function finish(bitmaps) {
      if (W !== w || H !== h) {
        bitmaps?.forEach((bitmap) => bitmap.close());
        return;
      }
      worker?.terminate();
      worker = null;
      [skyLayer, hills, city].forEach((layer, i) => {
        layer.width = w;
        layer.height = h;
        const ctx = layer.getContext("2d");
        if (bitmaps) {
          ctx.drawImage(bitmaps[i], 0, 0);
          bitmaps[i].close();
        } else [sky, mountains, skyline][i](ctx, w, h);
      });
    }
    // The planner horizon is hidden behind the painting for two scenes.
    // Keep its procedural drawing off the thread handling Skip and playback.
    if (typeof OffscreenCanvas === "function" && typeof Worker === "function") {
      try {
        worker = new Worker(new URL("./landscape-worker.js", import.meta.url), {
          type: "module",
        });
        worker.onmessage = ({ data }) => finish(data);
        worker.onerror = () => finish();
        worker.postMessage([w, h]);
        return;
      } catch {
        // Restricted browsers can still paint on the main thread.
      }
    }
    setTimeout(() => finish(), 0);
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
