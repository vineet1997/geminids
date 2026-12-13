export function illustration() {
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d");
  const w = 780,
    h = 600;
  canvas.width = w;
  canvas.height = h;
  let seed = 64751;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const fill = (v) => (ctx.fillStyle = v);
  const dot = (x, y, r, c) => {
    fill(c);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  function path(points, c, stroke = 0) {
    ctx.beginPath();
    points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (stroke) {
      ctx.strokeStyle = c;
      ctx.lineWidth = stroke;
      ctx.stroke();
    } else {
      fill(c);
      ctx.fill();
    }
  }
  function glow(x, y, r, c) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, "transparent");
    fill(g);
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function flare(x, y, r, c) {
    path(
      [
        [x, y - r],
        [x + r * 0.12, y - r * 0.13],
        [x + r * 0.8, y],
        [x + r * 0.12, y + r * 0.13],
        [x, y + r],
        [x - r * 0.12, y + r * 0.13],
        [x - r * 0.8, y],
        [x - r * 0.12, y - r * 0.13],
      ],
      c,
    );
  }
  function noise(strength) {
    const im = ctx.getImageData(0, 0, w, h);
    for (let i = 0; i < im.data.length; i += 4) {
      const d = (rand() - 0.5) * strength;
      for (let j = 0; j < 3; j++) im.data[i + j] += d;
    }
    ctx.putImageData(im, 0, 0);
  }
  const shade = "#0d1326";
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  const stops = [
    [0, "#090d21"],
    [0.26, "#142049"],
    [0.51, "#343b81"],
    [0.69, "#8a669d"],
    [0.8, "#f49c85"],
    [0.86, "#e97f59"],
    [1, shade],
  ];
  stops.forEach(([p, c]) => gradient.addColorStop(p, c));
  fill(gradient);
  ctx.fillRect(0, 0, w, h);
  {
    ctx.globalCompositeOperation = "screen";
    for (let i = 0; i < 950; i++) {
      const x = rand() * w,
        y = 470 - x * 0.57 + (rand() + rand() + rand() - 1.5) * 155;
      glow(x, y, rand() * 55 + 4, rand() > 0.44 ? "#a5beff0e" : "#f6bafa0b");
    }
    ctx.globalCompositeOperation = "source-over";
  }
  for (let i = 0; i < 1850; i++) {
    const x = rand() * w,
      y = rand() * h * 0.78,
      r = rand() ** 6 * 1.75 + 0.34;
    ctx.globalAlpha = (0.22 + rand() * 0.74) * (1 - (y / h) * 0.76);
    dot(x, y, r, "#fff6d9");
  }
  ctx.globalAlpha = 1;
  for (const [x, y, r] of [
    [94, 274, 6],
    [354, 190, 9],
    [621, 244, 8],
    [531, 113, 5],
    [698, 154, 11],
    [283, 59, 5],
    [384, 309, 5],
    [208, 172, 6],
  ]) {
    glow(x, y, r * 1.7, "#b7cdff66");
    flare(x, y, r, "#fff7d3");
  }
  for (const [x, y, dx, dy, b] of [
    [473, 327, 292, -222, 1],
    [651, 324, 127, -112, 0.56],
    [312, 356, 121, -70, 0.5],
    [716, 198, 61, -58, 0.36],
  ]) {
    const g = ctx.createLinearGradient(x, y, x + dx, y + dy);
    g.addColorStop(0, "#fffdda");
    g.addColorStop(0.3, "#b3ddff");
    g.addColorStop(1, "#ffffff00");
    ctx.globalAlpha = b;
    ctx.shadowColor = "#bfe0ff";
    ctx.shadowBlur = 10;
    path(
      [
        [x - 3, y + 3],
        [x + dx * 0.25 - 3 * b, y + dy * 0.25 - 3 * b],
        [x + dx, y + dy],
        [x + dx * 0.24 + 3 * b, y + dy * 0.24 + 3 * b],
      ],
      g,
    );
    ctx.shadowBlur = 0;
    glow(x, y, 26, "#ffc48cbb");
    flare(x, y, 10 * b, "#fffce2");
  }
  ctx.globalAlpha = 1;
  function ridge(y, amp, color, k) {
    let v = 0,
      arr = [];
    for (let x = 0; x <= w; x++) {
      v = v * 0.91 + (rand() - 0.5) * 3;
      const d =
        y +
        amp *
          (Math.sin(x / 118 + k) +
            0.29 * Math.sin(x / 37 + k * 2) +
            0.16 * Math.sin(x / 15 - k)) +
        v;
      arr.push([x, d]);
    }
    path([...arr, [w, h], [0, h]], color);
    return arr;
  }
  const y = 445;
  ridge(y, 23, "#ac6985", 4);
  ridge(y + 18, 38, "#754e79", 5.5);
  ridge(y + 43, 24, "#4d365e", 2);
  const ridge3 = ridge(y + 68, 32, "#282745", 3.1);
  for (let i = 0; i < 370; i++) {
    const x = ~~(rand() * 780),
      Y = ridge3[x][1] + rand() * 35;
    if (Math.sin(x / 48) < -0.25) continue;
    dot(x, Y, rand() * 1.9, "#ffb96e");
    if (i % 6 === 0) glow(x, Y, 7, "#f7834899");
  }
  const close = ridge(y + 114, 33, "#0d1326", -1.5);
  for (let i = 0; i < 260; i++) {
    const x = ~~(rand() * w),
      Y = close[x][1],
      height =
        (0.3 + rand()) * (14 + 48 * Math.pow(Math.abs(390 - x) / 390, 3));
    for (let k = 0; k < 4; k++) {
      const a = height * (0.06 + 0.032 * k);
      path(
        [
          [x - a, Y - height * (0.46 - 0.2 * k)],
          [x, Y - height * (1 - 0.21 * k)],
          [x + a, Y - height * (0.46 - 0.2 * k)],
        ],
        shade,
      );
    }
  }
  {
    for (const [x, s] of [
      [145, 1],
      [172, 0.88],
    ]) {
      const y = close[x][1] + 6;
      dot(x, y - 57 * s, 8 * s, shade);
      path(
        [
          [x - 12, y - 6],
          [x - 11, y - 40 * s],
          [x - 6, y - 51 * s],
          [x + 6, y - 51 * s],
          [x + 10, y - 34 * s],
          [x + 13, y + 2],
        ],
        shade,
      );
    }
  }
  noise(13);

  return canvas;
}
