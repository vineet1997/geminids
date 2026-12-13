import { icon } from "./icons";
// A compact north-up stack of hourly composite scores, sampled from the
// same paired cloud forecasts and sky tiles as the area comparisons.
const palette = [
  "272342",
  "4c417e",
  "306687",
  "18958a",
  "55ccb0",
  "e0f8a0",
].map((hex) => hex.match(/../g).map((c) => parseInt(c, 16)));
function texture(bytes, size, hour) {
  const cells = size * size;
  if (bytes.length !== 9 * cells) throw Error("Invalid viewing grid");
  const tile = document.createElement("canvas");
  tile.width = tile.height = size;
  const c = tile.getContext("2d"),
    im = c.createImageData(size, size);
  for (let i = 0; i < cells; i++) {
    if (bytes[i] === 255) continue;
    let q = bytes[i];
    if (hour === null) {
      for (let j = 1; j < 9; j++) q = Math.max(q, bytes[i + j * cells]);
    } else q = bytes[i + hour * cells];
    if (q > 100) throw Error("Invalid score");
    const val = q / 20,
      n = Math.min(4, Math.floor(val));
    for (let k = 0; k < 3; k++)
      im.data[4 * i + k] =
        palette[n][k] + (palette[n + 1][k] - palette[n][k]) * (val - n);
    im.data[4 * i + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  return tile;
}
export function createAtlas(scene, data, trips) {
  const host = document.createElement("div");
  host.id = "atlas";
  host.hidden = true;
  host.innerHTML = `<canvas aria-hidden="true"></canvas><div class="atlas-pins"></div>
 <div class="atlas-key"><b>Best viewing</b><div>Poor<i></i>Excellent</div></div>
 <span class="atlas-north">${icon("north", 16)} N</span><div class="atlas-scale">50 km</div>
 <span class="atlas-status">Loading map…</span>`;
  scene.prepend(host);
  const canvas = host.querySelector("canvas"),
    pins = host.querySelector(".atlas-pins"),
    status = host.querySelector(".atlas-status");
  let activeGrid,
    worker,
    town,
    selected,
    tile,
    bytes,
    hour = null,
    geo,
    version = 0;
  function paint() {
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!tile || !w || !h || host.hidden) return;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    const c = canvas.getContext("2d");
    c.scale(dpr, dpr);
    const { grid, areas } = trips[town],
      points = [data[town], ...areas.map((a) => data[a.name])];
    const range = (key) => {
      const vals = points.map((p) => p[key]),
        min = Math.min(...vals),
        max = Math.max(...vals);
      return [(max + min) / 2, Math.max(0.1, max - min)];
    };
    const [cx, width] = range("lon"),
      [cy, height] = range("lat"),
      cos = Math.cos((cy * Math.PI) / 180);
    const compact = h < 480 || w < 540;
    const k = Math.min(
      (w - (compact ? 110 : 200)) / (width * cos),
      Math.max(60, h - (compact ? 170 : 260)) / height,
      Math.min(w, h) / 1.35,
    );
    const x = (lon) => w / 2 + (lon - cx) * cos * k,
      y = (lat) => h / 2 - (lat - cy) * k;
    const span = grid.n * grid.step;
    c.drawImage(
      tile,
      x(grid.west - grid.step / 2),
      y(grid.north + grid.step / 2),
      k * span * cos,
      k * span,
    );
    host.classList.toggle("compact", compact);
    const trace = (lines, col, size) => {
      c.lineWidth = size;
      c.strokeStyle = col;
      c.beginPath();
      for (const path of lines)
        path.forEach(([lon, lat], i) => {
          if (!i) c.moveTo(x(lon), y(lat));
          else c.lineTo(x(lon), y(lat));
        });
      c.stroke();
    };
    if (geo) {
      trace(geo.roads, "#1a213957", compact ? 1.9 : 3);
      trace(geo.roads, "#fff1ce85", compact ? 0.7 : 1.15);
      trace(geo.rivers, "#193852", compact ? 1.7 : 3);
      trace(geo.rivers, "#b1eaff", compact ? 0.85 : 1.55);
      trace(geo.coast, "#b9efebad", compact ? 1.1 : 1.6);
    }
    const scale = host.querySelector(".atlas-scale"),
      km = k > 300 ? 10 : k > 134 ? 20 : 50;
    scale.textContent = km + " km";
    scale.style.width = (km * k) / 111.195 + "px";
    const taken = [],
      marked = [];
    pins.querySelectorAll("[data-place]").forEach((el) => {
      const p = data[el.dataset.place],
        u = x(p.lon),
        v = y(p.lat);
      // Offset crowded buttons with a leader to the actual anchor.
      let px = u;
      for (const [a, b, origin] of marked) {
        if (
          Math.abs(v - b) < (compact ? 44 : 68) &&
          Math.abs(px - a) < (compact ? (origin ? 65 : 44) : 112)
        ) {
          const shift = compact ? (origin ? 66 : 47) : 115;
          const direction = u < a ? -1 : 1;
          const edge = compact ? 24 : 68;
          px = a + direction * shift;
          if (px < edge || px > w - edge) px = a - direction * shift;
        }
      }
      if (px !== u) {
        c.beginPath();
        c.moveTo(u, v);
        c.lineTo(px, v);
        c.strokeStyle = "#e6ffef";
        c.lineWidth = 1.4;
        c.stroke();
        c.beginPath();
        c.arc(u, v, 3, 0, Math.PI * 2);
        c.fillStyle = "#e6ffef";
        c.fill();
      }
      marked.push([px, v, el.dataset.place === town]);
      el.style.left = px + "px";
      el.style.top = v + "px";
      for (const box of [el, el.querySelector("span")]) {
        const r = box.getBoundingClientRect(),
          parent = host.getBoundingClientRect();
        if (r.width)
          taken.push([
            r.left - parent.left - 6,
            r.top - parent.top - 4,
            r.right - parent.left + 6,
            r.bottom - parent.top + 4,
          ]);
      }
    });
    c.font = "600 " + (compact ? 12 : 14) + "px Manrope, sans-serif";
    c.lineJoin = "round";
    c.textAlign = "center";
    const neighbours = geo?.places || [];
    let left = compact ? 9 : 18;
    for (const [name, lat, lon] of neighbours) {
      if (!left) break;
      if (points.some((p) => p.name === name)) continue;
      const u = x(lon),
        v = y(lat),
        r = c.measureText(name).width / 2 + 7;
      if (
        u - r < 7 ||
        u + r > w - 7 ||
        v < 62 ||
        v > h - 85 ||
        taken.some(
          ([l, t, right, b]) =>
            u + r > l && u - r < right && v + 23 > t && v - 6 < b,
        )
      )
        continue;
      c.strokeStyle = "#0b1525ae";
      c.lineWidth = 4;
      c.fillStyle = "#fff9ef";
      c.strokeText(name, u, v + 17);
      c.fillText(name, u, v + 17);
      c.beginPath();
      c.arc(u, v, 2.3, 0, 2 * Math.PI);
      c.stroke();
      c.fill();
      taken.push([u - r - 6, v - 12, u + r + 6, v + 29]);
      left--;
    }
  }
  new ResizeObserver(paint).observe(host);
  const fetchFile = async (path) => {
    const res = await fetch("/data/" + path);
    if (!res.ok) throw Error("No map");
    return res;
  };

  async function load(origin) {
    const run = ++version;
    tile = geo = bytes = null;
    host.classList.remove("loaded");
    status.textContent = "Loading map…";
    const { areas, grid, n, first } = trips[origin];
    activeGrid = grid;
    canvas.width = 0;
    const ids = new Set(
      [origin, ...areas.map((a) => a.name)].map((name) => {
        const p = data[name];
        return (
          Math.floor((p.lon - 65) / 2.5) + "-" + Math.floor((40 - p.lat) / 2.5)
        );
      }),
    );
    Promise.all(
      [...ids].map((id) =>
        fetchFile("context/" + id + ".json")
          .then((r) => r.json())
          .catch(() => null),
      ),
    ).then((files) => {
      if (run !== version) return;
      geo = Object.fromEntries(
        ["places", "roads", "rivers", "coast"].map((key) => [
          key,
          files.flatMap((f) => f?.[key] || []),
        ]),
      );
      geo.places.sort((a, b) => b[3] - a[3]);
      paint();
    });
    try {
      worker?.terminate();
      const raster = await new Promise((resolve, reject) => {
        worker = new Worker(new URL("./view-worker.js", import.meta.url), {
          type: "module",
        });
        worker.onmessage = ({ data }) =>
          data ? resolve(data) : reject(Error("No grid"));
        worker.onerror = reject;
        worker.postMessage({ grid, n, first });
      });
      if (run !== version) return;
      worker.terminate();
      bytes = raster;
      tile = texture(bytes, grid.n, hour);
      host.classList.add("loaded");
      paint();
    } catch {
      if (run === version)
        status.textContent =
          "Map unavailable · You can still compare the scores.";
    }
  }
  return {
    show(visible, origin, area, selectedHour, label) {
      host.hidden = !visible;
      document.body.toggleAttribute("data-atlas", visible);
      if (!visible) return;
      const reload =
        activeGrid !== trips[origin].grid ||
        (!tile && status.textContent.startsWith("Map unavailable"));
      const changed = hour !== selectedHour;
      hour = selectedHour;
      host.querySelector(".atlas-key b").textContent = label;
      if (changed && !reload) tile = texture(bytes, trips[origin].grid.n, hour);
      town = origin;
      selected = area;
      pins.innerHTML =
        `<div class="pin origin" data-place="${town}"><i></i><span>${town}</span></div>` +
        trips[town].areas
          .map(({ name }, index) => {
            const cls = selected
              ? selected === name
                ? "selected"
                : "muted"
              : "";
            const tag = selected ? "div" : "button";
            const attrs = selected
              ? ""
              : `type="button" data-act="area-${index}" aria-label="Plan near ${name}"`;
            return `<${tag} class="pin ${cls}" data-place="${name}" ${attrs}><i>${index + 1}</i><span>${name}</span></${tag}>`;
          })
          .join("");
      if (reload) load(town);
      paint();
    },
  };
}
