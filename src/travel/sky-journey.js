import "./sky-journey.css";

// A landscape illustration, independent of the position and the forecast.
// Each moving light on the road illuminates the stars above its destination.
function landscape(canvas) {
  const c = canvas.getContext("2d");
  if (!c) return () => {};
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let id,
    last = -Infinity,
    width,
    height,
    ratio,
    stars,
    routes,
    backdrop;
  const start = performance.now();
  const tau = Math.PI * 2;
  const clamp = (v) => Math.max(0, Math.min(1, v));
  function dot(g, x, y, r, color) {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, tau);
    g.fill();
  }
  function glow(g, x, y, w, h, color) {
    g.save();
    g.translate(x, y);
    g.scale(w, h);
    const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    fill.addColorStop(0, color);
    fill.addColorStop(1, color.slice(0, 7) + "00");
    g.fillStyle = fill;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  }
  function line(g, path, thickness, color) {
    g.strokeStyle = color;
    g.lineWidth = thickness;
    g.stroke(path);
  }
  function resize() {
    const w = (width = canvas.clientWidth),
      h = (height = canvas.clientHeight);
    if (!w || !h) return;
    ratio = Math.min(2, devicePixelRatio, Math.sqrt(2400000 / (w * h)));
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    backdrop = document.createElement("canvas");
    backdrop.width = canvas.width;
    backdrop.height = canvas.height;
    const g = backdrop.getContext("2d");
    if (!g) return;
    g.scale(ratio, ratio);
    c.setTransform(ratio, 0, 0, ratio, 0, 0);
    let seed = 111;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gradient = g.createLinearGradient(0, 0, 0, h);
    for (const [p, color] of [
      [0, "#050b1a"],
      [0.29, "#101f3a"],
      [0.46, "#224360"],
      [0.56, "#63818b"],
      [0.62, "#ce8862"],
      [0.64, "#13203b"],
      [1, "#060c17"],
    ])
      gradient.addColorStop(p, color);
    g.fillStyle = gradient;
    g.fillRect(0, 0, w, h);
    glow(g, w * 0.12, h * 0.59, w * 0.41, h * 0.24, "#fd8c56c4");
    glow(g, w * 0.72, h * 0.48, w * 0.46, h * 0.28, "#39978b95");
    // Broken bands of starlight and the haze above the town.
    for (let i = 0; i < 135; i++) {
      const x = rand();
      glow(
        g,
        x * w,
        (0.64 - x * 0.39 + (rand() - 0.5) * 0.15) * h,
        0.09 * w,
        0.065 * h,
        "#b9deff0a",
      );
    }
    stars = Array.from(
      { length: Math.min(2100, Math.ceil((w * h) / 530)) },
      () => {
        const x = rand(),
          y = rand() * 0.54;
        return {
          x,
          y,
          r: 0.24 + rand() ** 6 * 1.32,
          phase: rand() * tau,
          a: 0.15 + rand() * 0.85,
        };
      },
    );
    for (let i = 0; i < 1800; i++) {
      const x = rand(),
        y = 0.64 - x * 0.39 + (rand() + rand() + rand() - 1.5) * 0.062;
      if (y < 0.54) dot(g, x * w, y * h, rand() * 0.79, "#dcefff42");
    }
    for (let i = 0; i < 55; i++) {
      const x = rand() * 0.5;
      glow(
        g,
        x * w,
        (0.46 + x * 0.12 + rand() * 0.05) * h,
        0.18 * w,
        0.01 * h,
        "#fde8d916",
      );
    }
    // A series of ridges scaled to keep the road junction in frame on phones.
    const spread = Math.min(w, h * 1.52),
      mid = w / 2;
    for (const [level, color, amp] of [
      [0.565, "#364563", 0.066],
      [0.59, "#1e334e", 0.056],
      [0.607, "#10243c", 0.045],
      [0.652, "#091626", 0.058],
    ]) {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, h);
      let rough = 0;
      for (let i = 0; i <= 500; i++) {
        const u = i / 500,
          x = ((u - 0.5) * w) / spread;
        rough = rough * 0.91 + (rand() - 0.5) * 0.009;
        const ridge = Math.abs(
          Math.sin(x * 8 + level * 55) +
            0.37 * Math.sin(x * 21 + level * 80) +
            0.17 * Math.sin(x * 48),
        );
        g.lineTo(u * w, h * (level - amp * ridge + rough));
      }
      g.lineTo(w, h);
      g.fill();
      if (level === 0.607) {
        for (let i = 0; i < 570; i++) {
          const x = rand() ** 2 * 0.47;
          dot(
            g,
            x * w,
            (0.598 + rand() * 0.038) * h,
            rand() * 1.3,
            "#ffbf75c4",
          );
        }
        glow(g, 0.16 * w, 0.6 * h, 0.36 * w, 0.095 * h, "#ff9b574f");
      }
    }
    const ground = g.createLinearGradient(0, h * 0.56, 0, h);
    ground.addColorStop(0, "#172d42");
    ground.addColorStop(1, "#060c17");
    g.fillStyle = ground;
    g.beginPath();
    g.moveTo(0, h);
    for (let k = 0; k <= 260; k++) {
      const x = k / 260;
      g.lineTo(w * x, h * (0.604 + 0.018 * Math.sin(x * 17) + rand() * 0.005));
    }
    g.lineTo(w, h);
    g.fill();
    // Perspective field boundaries and side roads break up the valley floor.
    const project = (x, y) => [
      mid + x * spread * (0.94 + y),
      h * (0.615 + 0.38 * y ** 1.6),
    ];
    for (let j = 0; j < 31; j++) {
      const y = j / 31;
      let x = -1.75;
      while (x < 1.75) {
        const dx = 0.025 + rand() * 0.11;
        const field = new Path2D();
        field.moveTo(...project(x, y));
        field.lineTo(...project(x + dx, y + 0.008));
        field.lineTo(...project(x + dx - 0.013, y + 0.031));
        field.lineTo(...project(x - 0.009, y + 0.029));
        field.closePath();
        g.fillStyle = rand() < 0.5 ? "#0005181e" : "#619b9a0d";
        g.fill(field);
        if (rand() < 0.07) line(g, field, 0.6, "#e9ae6038");
        x += dx;
      }
    }
    // Vary the curves and speeds so lights arrive at different horizons.
    routes = [
      [
        [0, 0.844],
        [-0.09, 0.763],
        [-0.41, 0.75],
        [-0.25, 0.705],
        [-0.14, 0.672],
        [-0.43, 0.648],
        [-0.34, 0.613],
      ],
      [
        [0, 0.844],
        [0.18, 0.745],
        [-0.18, 0.748],
        [0.004, 0.694],
        [0.15, 0.651],
        [-0.042, 0.644],
        [0.055, 0.601],
      ],
      [
        [0, 0.844],
        [0.1, 0.776],
        [0.45, 0.767],
        [0.306, 0.712],
        [0.206, 0.665],
        [0.472, 0.645],
        [0.344, 0.591],
      ],
    ].map((row, i) => {
      const path = new Path2D(),
        pts = [];
      const xy = row.map(([x, y]) => [mid + x * spread, y * h]);
      path.moveTo(...xy[0]);
      for (let k = 0; k <= 3; k += 3) {
        path.bezierCurveTo(...xy[k + 1], ...xy[k + 2], ...xy[k + 3]);
        for (let j = 0; j < 100; j++) {
          const t = j / 100,
            u = 1 - t;
          pts.push(
            [0, 1].map(
              (a) =>
                u ** 3 * xy[k][a] +
                3 * u * u * t * xy[k + 1][a] +
                3 * u * t * t * xy[k + 2][a] +
                t ** 3 * xy[k + 3][a],
            ),
          );
        }
      }
      pts.push(xy[6]);
      for (let j = 0; j < 13; j++) {
        const [x, y] = pts[Math.floor(28 + rand() * 165)];
        const dx = (0.05 + rand() * 0.18) * spread * (j % 2 ? 1 : -1);
        const spur = new Path2D();
        spur.moveTo(x, y);
        spur.bezierCurveTo(
          x + dx * 0.55,
          y + h * 0.02,
          x + dx * 0.35,
          y - h * 0.038,
          x + dx,
          y - h * 0.026,
        );
        line(g, spur, 0.85, "#dcb47e54");
        for (let k = 0; k < 9; k++)
          dot(
            g,
            x + dx + (rand() - 0.5) * spread * 0.05,
            y - h * (0.024 + rand() * 0.009),
            rand(),
            "#fed6948c",
          );
      }
      glow(
        g,
        ...xy[6],
        spread * 0.09,
        h * 0.03,
        ["#ffa65598", "#ffe2a441", "#74ffe864"][i],
      );
      line(g, path, 7, "#e8ba7021");
      line(g, path, 1.2, "#f3c37798");
      return { pts, end: xy[6][0], speed: [3.2, 2.65, 2.1][i] };
    });
    for (let j = 0; j < 1650; j++) {
      const t = rand(),
        x = (rand() + rand() - 1) * (0.13 + t * 0.86);
      dot(
        g,
        mid + x * spread,
        h * (0.8 + t * 0.23),
        rand() ** 3 * 1.8,
        "#ffc77474",
      );
    }
    glow(g, mid, 0.87 * h, 0.35 * spread, h * 0.11, "#ffaf543b");
    last = -Infinity;
    draw(performance.now());
  }
  function draw(now) {
    cancelAnimationFrame(id);
    if (!width || !height || !routes) return;
    if (!reduced.matches) id = requestAnimationFrame(draw);
    if (now - last < 40 && !reduced.matches) return;
    last = now;
    const w = width,
      h = height,
      t = reduced.matches ? 1.8 : (now - start) / 1000;
    c.drawImage(backdrop, 0, 0, w, h);
    for (const [i, route] of routes.entries()) {
      const { end, speed, pts } = route;
      const arrival = (t / speed) % 1;
      const strength = 0.22 + 0.78 * Math.cos(Math.PI * arrival) ** 6;
      // Echo the viewing map palette across the fields under each sky.
      const shade = ["#805fbb", "#389cd0", "#53e1b2"][i];
      const reach = Math.min(w, h * 1.52);
      c.globalAlpha = 0.65 + strength * 0.35;
      glow(c, end, h * 0.64, reach * 0.27, h * 0.105, shade + "66");
      for (let scale of [0.62, 1, 1.4]) {
        const contour = new Path2D();
        for (let k = 0; k <= 72; k++) {
          const a = (k * tau) / 72;
          const radius =
            scale *
            (1 + 0.12 * Math.sin(a * 4 + i) + 0.08 * Math.cos(a * 7 + scale));
          contour.lineTo(
            end + Math.cos(a) * radius * reach * 0.13,
            h * (0.64 + Math.sin(a) * radius * 0.031),
          );
        }
        line(c, contour, 0.85, shade + "88");
      }
      c.globalAlpha = strength;
      glow(
        c,
        end,
        0.467 * h,
        w * 0.27,
        h * 0.19,
        ["#fda85346", "#92aaf060", "#6dffe899"][i],
      );
      c.globalAlpha = 1;
      for (let j = 0; j < 2; j++) {
        const pos = Math.floor(((arrival + j * 0.5) % 1) * 200);
        for (let k = 0; k < Math.min(35, pos); k++) {
          const tail = new Path2D();
          tail.moveTo(...pts[pos - k]);
          tail.lineTo(...pts[pos - k - 1]);
          line(c, tail, (1 - k / 36) * (4 - pos / 75), "#ffcf75");
        }
        glow(c, ...pts[pos], 12, 11, "#ffb447bb");
        dot(c, ...pts[pos], 2, "#fffade");
      }
    }
    for (const { x, y, r, a, phase } of stars) {
      const route = routes[x < 0.33 ? 0 : x < 0.66 ? 1 : 2];
      const light = Math.cos(Math.PI * (t / route.speed - y * 0.21)) ** 6;
      c.globalAlpha =
        clamp(a * (0.64 + 0.27 * Math.cos(phase + t * 2) + light * x)) *
        (y < 0.3 ? 0.48 : 1) *
        clamp((0.5 - y) * 24);
      dot(c, x * w, y * h, r, "#effaff");
      if (r > 1.4) glow(c, x * w, y * h, 7, 7, "#b6faff8f");
    }
    c.globalAlpha = 1;
    const m = reduced.matches ? 0.58 : ((t + 0.12) % 3.4) / 1.75;
    if (m < 1) {
      const x = w * (0.92 - 0.39 * m),
        y = h * (0.285 + 0.175 * m);
      c.globalAlpha = Math.sin(Math.PI * m);
      const trail = c.createLinearGradient(x, y, x + 0.18 * w, y - 0.08 * h);
      trail.addColorStop(0, "#edffff");
      trail.addColorStop(1, "#b2faff00");
      const streak = new Path2D();
      streak.moveTo(x, y);
      streak.lineTo(x + 0.18 * w, y - 0.08 * h);
      line(c, streak, 1.55, trail);
      glow(c, x, y, 11, 11, "#c7fbffb0");
      c.globalAlpha = 1;
    }
    const x = w / 2,
      y = h * 0.844;
    glow(c, x, y, 29, 29, "#ffb75399");
    dot(c, x, y, 8, "#fff3ca");
    dot(c, x, y, 5, "#e88836");
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  reduced.addEventListener("change", resize);
  return () => {
    observer.disconnect();
    reduced.removeEventListener("change", resize);
    cancelAnimationFrame(id);
  };
}

export function skyJourney({ back, towns, minutes = 60 }) {
  const element = document.createElement("section");
  element.className = "sky-journey";
  element.innerHTML = `
    <canvas aria-hidden="true"></canvas>
    <button type="button" class="journey-back"><span aria-hidden="true">‹</span> Your sky</button>
    <div class="journey-heading">
      <h2>Where’s the best sky <br>within ${minutes === 60 ? "an hour" : minutes + " minutes"}?</h2>
      <p>We’re layering <strong>roads and current traffic</strong> over <em>the viewing score map.</em></p>
    </div>
    <div class="journey-status" role="status"><span></span></div>
    <div class="journey-wait" hidden>Taking a little longer. <button type="button">Compare nearby towns</button></div>`;
  element.querySelector(".journey-back").onclick = back;
  element.querySelector(".journey-wait button").onclick = towns;
  const stop = landscape(element.querySelector("canvas"));
  const labels = {
    forecast: "Reading the forecast for your night…",
    traffic: "Tracing your drive with Google Maps…",
    sky: "Scoring the sky for cloud, haze, moonlight and city glow…",
    access: "Checking smaller roads near promising skies…",
  };
  function progress(stage) {
    element.dataset.stage = stage;
    element.querySelector(".journey-status span").textContent = labels[stage];
  }
  progress("forecast");
  return {
    element,
    progress,
    slow() {
      element.querySelector(".journey-wait").hidden = false;
    },
    dispose() {
      stop();
      element.remove();
    },
  };
}
