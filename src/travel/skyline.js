// A hand-built night illustration. Deliberately separate from forecast data.
export function paint(canvas, country = false, mini = false) {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  if (!w || !h) return;
  let seed = 79832;
  const rand = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const d = Math.min(devicePixelRatio, 2);
  canvas.width = w * d;
  canvas.height = h * d;
  const c = canvas.getContext("2d");
  c.scale(d, d);
  function gradient(g, stops) {
    for (const [k, color] of stops) g.addColorStop(k, color);
    return g;
  }
  const sky = gradient(
    c.createLinearGradient(0, 0, 0, h),
    country
      ? [
          [0, "#060e20"],
          [0.43, "#10284a"],
          [0.71, "#335271"],
          [0.9, "#96796e"],
          [1, "#f0b47f"],
        ]
      : [
          [0, "#040b1b"],
          [0.27, "#102043"],
          [0.52, "#334466"],
          [0.73, "#966b6e"],
          [0.91, "#ffc37e"],
          [1, "#784259"],
        ],
  );
  const glow = (x, y, r, color) => {
    c.fillStyle = gradient(c.createRadialGradient(x, y, 0, x, y, r), [
      [0, color],
      [1, "transparent"],
    ]);
    c.fillRect(x - r, y - r, r * 2, r * 2);
  };
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);
  glow(0.48 * w, 0.86 * h, w * 0.58, country ? "#f8b97c28" : "#ffc36687");
  for (let i = 0; i < (mini ? 40 : 330); i++)
    glow(rand() * w, rand() * h, rand() * w * 0.19, "#7e86dc06");
  const count = Math.max(mini ? 100 : 550, Math.floor((w * h) / 300));
  for (let i = 0; i < count; i++) {
    const x = rand() * w,
      y = rand() * 0.82 * h,
      v = rand(),
      radius = (mini ? 0.25 : 0.33) + v ** 7 * (mini ? 0.72 : 1.34);
    c.globalAlpha =
      (0.35 + rand() * 0.65) *
      Math.max(0.13, 1 - y / h) *
      (country ? 1.2 : v > 0.78 ? 0.98 : 0.36);
    if (v > 0.978) {
      glow(x, y, radius * 7, "#b8dcff80");
      c.fillStyle = "#ffedcf";
      c.beginPath();
      c.moveTo(x, y - radius * 3);
      for (let j = 0; j < 8; j++) {
        let a = (j * Math.PI) / 4,
          r = j % 2 ? radius * 0.62 : radius * 2.7;
        c.lineTo(x + Math.sin(a) * r, y - Math.cos(a) * r);
      }
      c.fill();
    } else {
      c.fillStyle = "#f4faff";
      c.beginPath();
      c.arc(x, y, radius, 0, Math.PI * 2);
      c.fill();
    }
  }
  c.globalAlpha = 1;
  if (!mini) {
    for (let i = 0; i < Math.min(90000, (w * h) / 5); i++) {
      c.fillStyle = i % 2 ? "#fffffa0a" : "#00000a0b";
      c.fillRect(rand() * w, rand() * h, 1, 1);
    }
    const x = w * 0.42,
      y = h * 0.4,
      dx = Math.min(w * 0.37, h * 0.6),
      dy = dx * 0.47;
    const tail = gradient(c.createLinearGradient(x, y, x + dx, y - dy), [
      [0, "#fffce4"],
      [0.15, "#ffeac7bb"],
      [0.5, "#ffc8935a"],
      [1, "#ffe3bb00"],
    ]);
    c.fillStyle = tail;
    c.shadowColor = "#fff0c0";
    c.shadowBlur = 10;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + dx, y - dy);
    c.lineTo(x + 5, y + 0.9);
    c.fill();
    c.shadowBlur = 0;
    glow(x, y, 19, "#ffcb90b0");
    glow(x, y, 5, "#fffce8");
  }
  for (let k = 0; k < 4; k++) {
    c.fillStyle = ["#1a284880", "#172039ad", "#121c33", "#0a1324"][k];
    c.beginPath();
    c.moveTo(0, h);
    let offset = 0;
    for (let x = 0; x < w + 2; x += 1) {
      offset = offset * 0.96 + (rand() - 0.5) * (mini ? 0.7 : 1.7);
      const y =
        h *
          ((country ? 0.7 : 0.78) +
            0.06 * k +
            0.05 * Math.sin((x / w) * 7 + k) +
            0.025 * Math.cos((x / w) * 15 - k)) +
        offset;
      c.lineTo(x, y);
    }
    c.lineTo(w, h);
    c.fill();
  }
  if (!country) {
    const scale = mini ? 0.32 : Math.min(1.2, w / 620);
    for (let k = 0; k < 3; k++) {
      for (let x = -5; x < w;) {
        const width = (13 + rand() * 46) * scale,
          y = h * (0.835 + k * 0.067) - (rand() ** 2 * 0.13 + 0.026) * h;
        c.fillStyle = ["#39354b", "#192239", "#080f20"][k];
        c.fillRect(x, y, width, h - y);
        c.fillRect(x + width * 0.2, y - scale * 4, width * 0.55, 5 * scale);
        if (rand() > 0.8)
          c.fillRect(x + width * 0.4, y - scale * 16, 1, scale * 17);
        for (let i = x + 4 * scale; i < x + width - 4 * scale; i += 6 * scale)
          for (let j = y + 6 * scale; j < h; j += 9 * scale) {
            if (rand() > 0.65) {
              c.fillStyle = rand() > 0.5 ? "#ffc88ea9" : "#ffdf9f54";
              c.fillRect(i, j, 3 * scale, 3.3 * scale);
            }
          }
        x += width + rand() * scale * 5;
      }
    }
  } else {
    for (let i = 0; i < 55; i++)
      glow(w * rand(), h * (0.815 + 0.055 * rand()), rand() * 2 + 1, "#ffc777");
    const tree = (x, y, r) => {
      c.fillStyle = "#070f1e";
      c.fillRect(x - r * 0.07, y - r, r * 0.14, r * 1.6);
      for (let k = 0; k < 65; k++) {
        const a = rand() * Math.PI * 2,
          t = rand() * 0.88;
        c.beginPath();
        c.arc(
          x + Math.cos(a) * t * r,
          y - r + Math.sin(a) * r * 0.59 * t,
          r * (0.08 + rand() * 0.18),
          0,
          Math.PI * 2,
        );
        c.fill();
      }
    };
    tree(w * 0.23, h * 0.93, h * 0.105);
    tree(w * 0.79, h * 0.93, h * 0.065);
  }
  c.fillStyle = gradient(c.createLinearGradient(0, 0.84 * h, 0, h), [
    [0, "#060e1c00"],
    [1, "#060e1c"],
  ]);
  c.fillRect(0, 0, w, h);
}
