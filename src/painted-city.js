// A hand-composed southern horizon. The buildings are an illustration, not a
// map. Draw once at the viewport scale, with separate ink and window layers.
export function paintCity(ink, lights, width, height, random) {
  const s = height / 258;
  const w = width / s,
    base = 258;
  for (const c of [ink, lights])
    c.setTransform(s, 0, 0, s, 0, height - base * s);
  function rect(c, x, y, a, b, color) {
    c.fillStyle = color;
    c.fillRect(x, y, a, b);
  }
  function stroke(c, x, y, u, v, color, size = 1) {
    c.strokeStyle = color;
    c.lineWidth = size;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
  }
  function wash(x, y, r, colour) {
    const g = lights.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, colour);
    g.addColorStop(1, "transparent");
    rect(lights, x - r, y - r, 2 * r, 2 * r, g);
  }
  const warm = ["#ffd07c", "#ffe1a0", "#ec975a", "#fde1ad", "#a9c8cc"];
  function lamp(x, y, size = 2) {
    wash(x, y, 5 * size, "#ff9f4036");
    rect(lights, x - size / 2, y - size / 2, size, size, "#ffdb91");
  }
  const line = (...args) => stroke(ink, ...args);
  const block = (...args) => rect(ink, ...args);
  // Low ridges and the small, distant lights below them.
  for (let j = 0; j < 2; j++) {
    let y = 0;
    for (let x = 0; x < w; x += 1.5) {
      y = 0.965 * y + (random() - 0.5) * 1.8;
      const top =
        126 + j * 14 + y + 10 * Math.cos(x / 56 + j) + 12 * Math.sin(x / 161);
      block(x, top, 2, base, "#26264477");
      if (random() < 0.29) lamp(x, top + random() * 16, 0.8);
    }
  }
  function tower(x, y, a, tone, type = "flat") {
    const slant = type === "glass" ? a * 0.43 : 0;
    const wing = a * 0.26;
    // Keep the distant lights behind the faces of the next set of towers.
    lights.clearRect(x, y + slant, a, base - y);
    block(x, y + slant, a, base - y, tone);
    if (slant) {
      ink.fillStyle = tone;
      ink.beginPath();
      ink.moveTo(x, y);
      ink.lineTo(x + a, y + slant);
      ink.lineTo(x, y + slant + 1);
      ink.fill();
      line(x, y, x + a, y + slant, "#d69a64", 1.6);
      for (let i = 4; i < a; i += 5)
        line(x + i, y + i * 0.43, x + i, base, "#58709266", 1.2);
    } else {
      block(x + 3, y - 3, a * 0.48, 4, tone);
      if (type === "balcony") {
        block(x + a * 0.4, y - 8, a * 0.26, 8, tone);
        line(x + a * 0.49, y - 8, x + a * 0.49, y - 19, tone);
        lamp(x + a * 0.49, y - 19, 1.4);
      }
    }
    block(x + a - wing, y + slant, wing, base, "#060e20a8");
    for (
      let row = y + slant + 4;
      row < base;
      row += type === "balcony" ? 7 : 5
    ) {
      const strip = random();
      if (type === "balcony") {
        line(x - 1, row + 3, x + a - wing, row + 3, "#64729073", 1.6);
        line(x + a - wing, row + 3, x + a + 1, row + 3, "#33406277");
      }
      for (let k = x + 2; k < x + a - 3; k += 5) {
        if (random() > (strip > 0.82 ? 0.67 : 0.18)) continue;
        const colour = warm[Math.floor(random() * warm.length)];
        lights.globalAlpha = 0.35 + random() * 0.6;
        stroke(
          lights,
          k,
          row,
          k + 2 + random() * 1.45,
          row + random() * 0.6,
          colour,
          1 + random() * 1.6,
        );
      }
    }
    lights.globalAlpha = 1;
    for (let i = 0; i < a * 0.7; i++) {
      const u = x + random() * a,
        v = y + slant + random() * (base - y);
      line(u, v, u + 0.3, v + random() * 19, "#9899c315", random() * 2);
    }
  }
  for (let x = -4; x < w; x += 12 + random() * 21) {
    tower(x, 103 + random() * 58, 12 + random() * 22, "#34344c");
  }
  for (let x = -9; x < w; x += 18 + random() * 25) {
    tower(x, 120 + random() * 47, 24 + random() * 22, "#21273e");
  }
  // Apartments on the west, the folded glass roofs of Cyber City to the east.
  for (const [x, y, a] of [
    [-25, 95, 42],
    [21, 45, 45],
    [70, 65, 44],
    [117, 91, 32],
    [155, 108, 34],
  ])
    tower(w * 0.06 + x, y, a, "#141e36", "balcony");
  for (const [x, y, a] of [
    [-170, 105, 59],
    [-104, 62, 88],
    [-12, 32, 104],
    [86, 88, 51],
  ])
    tower(w * 0.81 + x, y, a, "#132139", "glass");
  // Rapid Metro viaduct, tapering away from the right edge.
  const deck = (x) => 202 - 47 * (x / w) ** 3;
  for (let x = w; x > w * 0.29; x -= 92) {
    const y = deck(x);
    block(x - 5, y, 11, base - y, "#10172b");
    block(x - 10, y, 21, 13, "#10172b");
    lights.clearRect(x - 5, y, 11, base - y);
  }
  for (let x = w * 0.29; x < w; x++) {
    const y = deck(x);
    block(x, y, 1.5, 9, "#0b152a");
    lights.clearRect(x, y, 1.6, 9);
    if (x % 22 < 1) lamp(x, y - 2, 1.35);
  }
  // Foreground terraces, water tanks, parapets and plant silhouettes.
  for (let x = -10; x < w;) {
    const y = 183 + random() * 43,
      a = 27 + random() * 72;
    const dark = "#070f21";
    block(x, y, a + 2, base - y, dark);
    lights.clearRect(x, y, a + 2, base - y);
    if (random() < 0.45) {
      block(x + 8, y - 14, 13, 15, dark);
      block(x + 10, y - 16, 9, 3, dark);
      line(x + 23, y, x + 23, y - 9, dark, 1.3);
    }
    if (random() < 0.65) {
      line(x, y - 7, x + a, y - 7, dark);
      for (let u = x; u < x + a; u += 9) line(u, y - 7, u, y, dark);
    }
    for (let j = 0; j < 6; j++) {
      const u = x + random() * a;
      line(u, y, u + random() * 7 - 3, y - random() * 9, dark, 2.2);
    }
    if (random() < 0.5) lamp(x + 4, y, 1.8);
    x += a;
  }
}
