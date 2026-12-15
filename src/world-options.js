import { localDate } from "./world.mjs";
import { internationalLinks } from "./travel-links.mjs";
const safe = (s) => String(s).replace(/[<>&"]/g, "");
const score = (n) => (n / 10).toFixed(1);
const minute = (zone, at) =>
  localDate(zone, at, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).replace(":00 ", " ");
const day = (night) =>
  localDate("UTC", night, { day: "numeric", month: "short", weekday: "short" });

export function destinationTools(site, night, provider) {
  const links = internationalLinks(site, night);
  const external = (key, label) =>
    `<a target="_blank" rel="noopener noreferrer" href="${links[key].replaceAll("&", "&amp;")}">${provider(key)}${label} ↗</a>`;
  return `<div class="resources"><div><span>Directions</span>${external("maps", "Google Maps")}</div><div><span>${links.late ? "Check late arrivals" : "Stay nearby · " + day(night)}</span>${external("airbnb", "Airbnb")}${external("hotels", "Google Hotels")}</div></div>
 <p class="world-access">${links.late ? "It’s after midnight here. Confirm late check-in directly. " : ""}Check the drive and permission to watch after dark. The forecast covers the town.</p>`;
}

export function countdown(at, now = Date.now()) {
  const minutes = Math.floor((at - 1800000 - now) / 60000);
  if (minutes <= 0) return "Window starting now";
  return (
    "Starts in " +
    (minutes >= 60 ? Math.floor(minutes / 60) + "h " : "") +
    (minutes % 60 ? (minutes % 60) + "m" : "")
  );
}

export function comparison({ site, result: r, world }, btn, driveAction = "") {
  const intro = `<div class="kicker">From ${safe(site.name)} · Night of ${day(r.night)}</div>`;
  const next = r.next
    ? btn(
        "world-next",
        "Compare " + day(r.next.night) + " night →",
        "text next-world",
      )
    : "";
  const foot = `<div class="compare-foot">${btn("world-map", "Explore the sky map", "text")}<span id="world-status" role="status"></span>
 <details><summary>How we compare towns</summary>
 <p>We look up to 350 km away in a sample of populated places near mapped roads. We compare two consecutive hourly checks against the stronger home forecast at each instant and your best local score for the night. Both checks must be fair or better, at least 0.5 points ahead and in a higher viewing category.</p>
 <p>We keep up to three options with distinct gains as distance increases. We screen for borders and stretches of water. Actual routes, mountain passes, access and night opening hours need checking.</p>
 <p>NOAA and ECMWF · Lorenz 2025 sky glow · <a href="https://www.geonames.org/">GeoNames</a> populated places, adapted under <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://www.naturalearthdata.com/">Natural Earth</a> roads, water and borders. Oldest forecast run ${localDate(site.zone, world.oldest)} local time.</p></details></div>`;
  const home = `${score(r.reference.low)}/10 at ${minute(site.zone, r.reference.at)}`;
  if (!r.areas.length) {
    const [title, message] = {
      border: [
        "Try the map instead.",
        "We couldn’t confidently place your starting point on land within a supported country. Pick a spot on the map to check its sky.",
      ],
      coverage: [
        "Try the map instead.",
        "We found no eligible towns in our catalogue within 350 km. You can still check individual spots on the map.",
      ],
      excellent: [
        "Stay close to home.",
        "Your best local hour already has excellent viewing conditions. Give your eyes time to adjust away from lamps.",
      ],
      short: [
        "Too little night left.",
        "We need two full hours to recommend a trip. You can still check a spot on the map or try another night.",
      ],
      gain: [
        "No clear reason to travel.",
        `We checked ${r.count.toLocaleString("en")} ${r.count === 1 ? "town" : "towns"} within 350 km. ${r.pairMax < 30 ? "None reached fair viewing for two hours in a row." : "None cleared both our viewing and geography checks for a better trip."}`,
      ],
    }[r.reason];
    return `<div class="world-empty">${intro}<h1 tabindex="-1">${title}</h1><p>${message}</p><p>Best local hour · ${home}</p>${btn("back", "Back to my forecast")}${next}${foot}</div>`;
  }
  const soon = r.areas.some((a) => a.chosen.at - Date.now() < 5 * 3600000);
  const cards = r.areas
    .map(({ site: s, windows, chosen, why }, i) => {
      const labels =
        windows.filter(Boolean).length === 1
          ? `<span>${minute(s.zone, chosen.at)} · ${day(chosen.night + (windows[1] ? 86400000 : 0))}</span>`
          : windows
              .map((w, j) =>
                w
                  ? `<span>${j ? "After midnight" : "Evening"} <b>${minute(s.zone, w.at)} · ${score(w.low)}/10</b></span>`
                  : "",
              )
              .join("");
      return btn(
        "world-go-" + i,
        `<span class="place-id">${i + 1}</span><span class="place-info"><strong>${safe(s.name)}</strong><small>${Math.round(s.km)} km · ${why}</small></span>
 <span class="place-rating">${score(chosen.low)}<small>/10</small></span>
 <span class="place-times">${labels}${soon ? `<span data-countdown="${chosen.at}">${countdown(chosen.at)}</span>` : ""}</span>`,
        "travel-row",
      );
    })
    .join("");
  return `<div class="world-compare"><div>${intro}<h1 tabindex="-1">${r.areas.length === 1 ? "One better sky." : "Better skies nearby."}</h1>
 <p class="home-ceiling">Best at home · <b>${home}</b></p>
 <canvas width="800" height="600" id="world-overview" role="img" aria-label="Area locations, north up. Numbered markers correspond to the towns in the list."></canvas></div>
 <div><div class="travel-hint">${soon ? "These windows start soon. Check the drive first." : "Choose an area to plan your watch"}</div>${cards}
 <p class="travel-note">Straight-line distances · Local times at each town<br>${r.count.toLocaleString("en")} towns checked within 350 km</p>${driveAction}${next}${foot}</div></div>`;
}

export function drawOverview(canvas, { points, edges, scale, labels }) {
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  ctx.fillStyle = "#0a192c";
  ctx.fillRect(0, 0, 400, 300);
  for (const lake of [false, true]) {
    ctx.beginPath();
    for (const [water, line] of edges) {
      if (water !== lake) continue;
      ctx.moveTo(line[0], line[1]);
      for (let i = 2; i < line.length; i += 2) ctx.lineTo(line[i], line[i + 1]);
      ctx.closePath();
    }
    ctx.fillStyle = lake ? "#0a192c" : "#1b4149";
    ctx.fill("evenodd");
  }
  const [ox, oy] = points[0];
  const step = [10, 20, 50, 100, 150, 200].find((k) => k * scale >= 58) ?? 200;
  ctx.strokeStyle = "#aadace54";
  ctx.lineWidth = 1;
  for (let i = 1; i <= 6; i++) {
    ctx.beginPath();
    ctx.arc(ox, oy, i * step * scale, 0, 2 * Math.PI);
    ctx.stroke();
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 14px system-ui";
  ctx.fillStyle = "#dceaf0";
  ctx.fillText("N ↑", 373, 21);
  ctx.font = "13px system-ui";
  ctx.fillText("Rings · " + step + " km", 66, 281);
  const used = [];
  points.forEach(([x, y], i) => {
    let u = x,
      v = y;
    for (
      let n = 0;
      n < 20 && used.some(([a, b]) => Math.hypot(a - u, b - v) < 34);
      n++
    ) {
      u = Math.min(383, Math.max(17, x + Math.cos(2.4 * n) * (36 + 2 * n)));
      v = Math.min(283, Math.max(17, y + Math.sin(2.4 * n) * (36 + 2 * n)));
    }
    used.push([u, v]);
    ctx.fillStyle = i ? "#f1cc99" : "#fff9ef";
    ctx.strokeStyle = ctx.fillStyle;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(u, v);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, 2 * Math.PI);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(u, v, 14, 0, 2 * Math.PI);
    ctx.fill();
    ctx.fillStyle = "#081625";
    ctx.font = "bold 14px system-ui";
    if (i) ctx.fillText(i, u, v);
    else {
      ctx.beginPath();
      ctx.arc(u, v, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  const taken = [
    ...used.map(([x, y]) => [x - 18, y - 19, x + 18, y + 19]),
    [0, 269, 126, 300],
    [350, 0, 400, 33],
  ];
  ctx.font = '600 16px "Source Sans 3",system-ui';
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#0c202a";
  ctx.fillStyle = "#fff9ef";
  used.forEach(([x, y], i) => {
    const label = labels[i],
      w = ctx.measureText(label).width / 2;
    for (const [cx, cy] of [
      [x + w + 21, y],
      [x - w - 21, y],
      [x, y - 29],
      [x, y + 29],
    ]) {
      if (
        cx - w < 6 ||
        cx + w > 394 ||
        cy < 14 ||
        cy > 286 ||
        taken.some(
          ([a, b, c, d]) =>
            cx + w > a && cx - w < c && cy + 11 > b && cy - 11 < d,
        )
      )
        continue;
      ctx.strokeText(label, cx, cy);
      ctx.fillText(label, cx, cy);
      taken.push([cx - w - 6, cy - 12, cx + w + 6, cy + 12]);
      break;
    }
  });
  const target = (event) => {
    const box = canvas.getBoundingClientRect();
    return used.findIndex(
      ([x, y]) =>
        Math.hypot(
          x - ((event.clientX - box.left) / box.width) * 400,
          y - ((event.clientY - box.top) / box.height) * 300,
        ) < 21,
    );
  };
  canvas.onpointermove = (e) => {
    canvas.style.cursor = target(e) > 0 ? "pointer" : "default";
  };
  canvas.onclick = (e) => {
    const i = target(e);
    if (i > 0)
      canvas
        .closest(".world-compare")
        .querySelector(`[data-act="world-go-${i - 1}"]`)
        ?.click();
  };
}
