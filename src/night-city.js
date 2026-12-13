export function paintCity(scene, lit, unlit, city) {
  if (lit.hidden) return;
  const width = scene.clientWidth,
    height = scene.clientHeight;
  const ratio = Math.min(2, devicePixelRatio || 1);
  for (const canvas of [unlit, lit]) {
    const on = canvas === lit;
    const c = canvas.getContext("2d");
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    c.scale(ratio, ratio);
    let seed = city === "Gurugram" ? 4786 : 8220;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const W = width,
      H = height,
      small = H < 470;
    const skyline = H * (small ? 0.62 : 0.77);
    function rectangle(x, y, w, h, colour) {
      c.fillStyle = colour;
      c.fillRect(x, y, w, h);
    }
    function dot(x, y, r, col) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = col;
      c.fill();
    }
    function glow(x, y, r, colour) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, colour);
      g.addColorStop(1, "transparent");
      rectangle(x - r, y - r, r * 2, r * 2, g);
    }
    function poly(coords, col) {
      c.beginPath();
      coords.forEach(([x, y]) => c.lineTo(x, y));
      c.closePath();
      c.fillStyle = col;
      c.fill();
    }
    const ink = c.createLinearGradient(0, 0, 0, skyline);
    for (const [u, color] of [
      [0, "#040c21"],
      [0.42, "#101c40"],
      [0.8, "#273e76"],
      [1, "#5c638b"],
    ])
      ink.addColorStop(u, color);
    rectangle(0, 0, W, H, ink);
    c.globalCompositeOperation = "lighter";
    for (let n = 0; n < 620; n++) {
      const x = rnd() * W,
        y =
          (0.79 - (0.71 * x) / W) * skyline +
          (rnd() + rnd() + rnd() - 1.5) * skyline * 0.27;
      glow(x, y, 6 + rnd() * W * 0.08, n % 4 === 0 ? "#e7c7ff0e" : "#8caff70b");
    }
    for (let n = 0; n < Math.min(4700, (W * H) / 78); n++) {
      const x = rnd() * W,
        y = rnd() * skyline;
      const b = rnd() ** 9;
      const r = 0.18 + b * (small ? 0.82 : 1.18);
      c.globalAlpha = rnd() * 0.48 + 0.28;
      dot(x, y, r, n % 5 === 0 ? "#ffdbab" : "#edeeff");
      if (b > 0.94) glow(x, y, 5, "#d8e8ff87");
    }
    c.globalAlpha = 1;
    // One identical luminous streak in both illustrations. Only the background and the city change.
    const x = W * 0.32,
      y = skyline * 0.62,
      dx = W * 0.58,
      dy = -skyline * 0.49;
    const L = Math.hypot(dx, dy);
    c.save();
    c.translate(x, y);
    c.rotate(Math.atan2(dy, dx));
    const tail = c.createLinearGradient(0, 0, L, 0);
    for (const [t, a] of [
      [0, 1],
      [0.06, 0.95],
      [0.2, 0.51],
      [0.44, 0.27],
      [0.8, 0.12],
      [1, 0],
    ])
      tail.addColorStop(t, "rgba(221,239,255," + a + ")");
    const s = small ? 1.15 : 1.95;
    poly(
      [
        [0, 0],
        [L * 0.12, -s],
        [L * 0.48, -s * 0.7],
        [L, 0],
        [L * 0.4, s * 0.7],
        [L * 0.11, s],
      ],
      tail,
    );
    c.globalAlpha = 0.18;
    poly(
      [
        [0, 0],
        [L * 0.06, -s * 3],
        [L, 0],
        [L * 0.08, s * 3],
      ],
      tail,
    );
    c.globalAlpha = 1;
    glow(0, 0, s * 17, "#ffcc7c85");
    glow(0, 0, s * 6, "#ffd68cc7");
    poly(
      [
        [-s * 7, 0],
        [-s, -s],
        [0, -s * 5],
        [s, -s],
        [s * 7, 0],
        [s, s],
        [0, s * 5],
        [-s, s],
      ],
      "#fffbd5",
    );
    dot(0, 0, s * 1.65, "white");
    c.restore();
    glow(x, y, 10, "#ffefcef0");
    dot(x, y, 1.8, "white");
    c.globalCompositeOperation = "source-over";
    if (on) {
      const amber = c.createLinearGradient(0, 0, 0, skyline);
      for (const [t, col] of [
        [0, "#52425a96"],
        [0.2, "#705361dc"],
        [0.44, "#b46c59df"],
        [0.75, "#ed9952cf"],
        [1, "#ffc879ed"],
      ])
        amber.addColorStop(t, col);
      rectangle(0, 0, W, H, amber);
      c.globalCompositeOperation = "lighter";
      glow(W * 0.43, skyline, W * 0.66, "#ff79375c");
      c.globalCompositeOperation = "source-over";
    }
    function tower(x, y, w, h, layer) {
      const palette = on
        ? ["#905952", "#553c4c", "#29253b", "#0f1323"]
        : ["#29355b", "#1c274b", "#111c35", "#090f22"];
      const col = palette[layer];
      rectangle(x, y, w, h + 2, col);
      const kind = rnd();
      if (kind > 0.25)
        rectangle(x + w * 0.14, y - w * 0.13, w * 0.68, w * 0.17, col);
      if (kind > 0.8) {
        rectangle(x + w * 0.36, y - w * 0.29, w * 0.28, w * 0.3, col);
        rectangle(x + w * 0.49, y - w * 0.64, 1, w * 0.4, col);
        if (on) dot(x + w * 0.49, y - w * 0.63, 1, "#ff7c62");
      }
      const sx = Math.max(3, w / 8),
        sy = sx * 1.38;
      for (let a = sx * 0.5; a < w - sx * 0.6; a += sx)
        for (let b = sy * 0.65; b < h; b += sy) {
          const pick = rnd();
          if (on && pick > 0.66) {
            rectangle(
              x + a,
              y + b,
              sx * 0.53,
              sy * 0.39,
              pick > 0.93 ? "#ffeab3" : pick > 0.85 ? "#ffc481a6" : "#f7b97570",
            );
            if (pick > 0.96) glow(x + a, y + b, sx * 1.45, "#ffc16c69");
          } else if (layer >= 2 && pick > 0.12)
            rectangle(x + a, y + b, sx * 0.51, sy * 0.37, "#04091247");
        }
    }
    const unit = Math.min(W / 680, skyline / 440);
    for (let layer = 0; layer < 4; layer++) {
      let x = -8;
      while (x < W) {
        const w = (13 + rnd() * 28) * (1 + layer * 0.48) * unit;
        const h =
          (20 + rnd() * 54 + (layer === 2 && rnd() > 0.5 ? rnd() * 125 : 0)) *
          unit;
        const y = skyline + layer * H * 0.045 - h;
        tower(x, y, w, H - y, layer);
        x += w - unit * 0.5;
      }
    }
    // The nearest roof and two observers stay silhouetted.
    const roof = H * (small ? 0.88 : 0.85),
      shade = "#070e1d";
    rectangle(0, roof, W, H - roof, shade);
    const scale = Math.min(W / 670, H / 540);
    for (const [pos, size] of [
      [0.175, 1],
      [0.219, 0.9],
    ]) {
      const px = pos * W,
        u = scale * size;
      dot(px, roof - 54 * u, 7.5 * u, shade);
      poly(
        [
          [px - 14 * u, roof + 1],
          [px - 11 * u, roof - 37 * u],
          [px - 6 * u, roof - 48 * u],
          [px + 6 * u, roof - 48 * u],
          [px + 11 * u, roof - 37 * u],
          [px + 15 * u, roof + 1],
        ],
        shade,
      );
    }
    const vignette = c.createLinearGradient(0, H * 0.67, 0, H);
    vignette.addColorStop(0, "#070e1d00");
    vignette.addColorStop(1, "#0d1326");
    rectangle(0, H * 0.67, W, H * 0.33, vignette);
  }
}
