import * as L from "leaflet";
const $ = (id) => document.getElementById(id);
export function mapLayers(map, notice, draw) {
  const state = { roads: true, satellite: false };
  const area = document.querySelector(".maparea");
  const credit = area.querySelector(".credit");
  new ResizeObserver(() =>
    area.style.setProperty(
      "--tray",
      Math.max(40, credit.offsetHeight + 8) + "px",
    ),
  ).observe(credit);
  const layer = {};
  let generation = 0,
    timer;
  const credits = { roads: "", satellite: "" };
  const describe = () => {
    $("copyright").textContent = [
      ...new Set(
        Object.keys(layer)
          .filter((k) => state[k] && credits[k])
          .map((k) => credits[k]),
      ),
    ].join(" · ");
  };
  function disable(kind) {
    if (!state[kind]) return;
    state[kind] = false;
    render();
    notice(
      kind === "roads"
        ? "Roads unavailable. Tap refresh to retry."
        : "Imagery unavailable here. Try zooming out.",
    );
  }
  // Only currently visible layers need a viewport credit lookup.
  async function attribution() {
    if (!area.offsetWidth || !area.offsetHeight) return;
    const id = ++generation,
      b = map.getBounds(),
      z = Math.round(map.getZoom());
    const lng = (v) =>
      Math.min(
        179.999999,
        Math.max(-179.999999, L.Util.wrapNum(v, [-180, 180])),
      );
    const coords = [
      Math.min(85.09, b.getNorth()),
      Math.max(-85.09, b.getSouth()),
      lng(b.getEast()),
      lng(b.getWest()),
    ]
      .map((x) => x.toFixed(6))
      .join(",");
    await Promise.all(
      Object.keys(layer)
        .filter((k) => state[k])
        .map(async (k) => {
          try {
            const r = await fetch(
              "/api/planner?path=/viewport/" + k + "/" + z + "?" + coords,
              {
                signal: AbortSignal.timeout(15000),
              },
            );
            if (!r.ok) throw Error();
            const info = await r.json();
            if (generation === id) {
              credits[k] = info.copyright;
              describe();
            }
          } catch {
            if (generation === id) disable(k);
          }
        }),
    );
  }
  function schedule() {
    ++generation;
    clearTimeout(timer);
    timer = setTimeout(attribution, 140);
  }
  for (const [kind, level] of [
    ["satellite", 310],
    ["roads", 330],
  ]) {
    const pane = map.createPane(kind);
    pane.style.zIndex = level;
    pane.style.pointerEvents = "none";
    const grid = L.tileLayer(
      "/api/planner?path=/tiles/" + kind + "/{z}/{x}/{y}",
      {
        pane: kind,
        maxZoom: 20,
        minZoom: 8,
        noWrap: true,
        updateWhenIdle: true,
        updateWhenZooming: false,
        keepBuffer: 0,
        className: "google-" + kind,
      },
    );
    let failure = false;
    grid.on("loading", () => {
      failure = false;
      area.classList.add(kind + "-loading");
    });
    grid.on("tileerror", (e) => {
      if (e.tile.isConnected) failure = true;
    });
    grid.on("load", () => {
      area.classList.remove(kind + "-loading");
      if (failure && map.hasLayer(grid)) disable(kind);
    });
    layer[kind] = grid;
  }
  function contrast() {
    layer.roads.setOpacity(
      state.satellite
        ? 0.97
        : Math.min(0.97, 0.65 + Math.max(0, map.getZoom() - 10) * 0.07),
    );
  }
  function render() {
    for (const kind of Object.keys(layer)) {
      const grid = layer[kind];
      if (!state[kind]) {
        grid.remove();
        credits[kind] = "";
        area.classList.remove(kind + "-loading");
      } else if (!map.hasLayer(grid)) grid.addTo(map);
    }
    area.classList.toggle("photo", state.satellite);
    $("key").hidden = state.satellite;
    $("skyView").setAttribute("aria-pressed", String(!state.satellite));
    $("satView").setAttribute("aria-pressed", String(state.satellite));
    contrast();
    describe();
    schedule();
    draw();
  }
  $("skyView").onclick = () => {
    state.satellite = false;
    render();
  };
  $("satView").onclick = () => {
    state.satellite = true;
    render();
  };
  state.retryRoads = () => {
    if (state.roads) return;
    state.roads = true;
    render();
  };
  map.on("moveend resize", schedule);
  map.on("zoomend", contrast);
  // Finish constructing the annotation renderer before the first paint.
  queueMicrotask(render);
  return state;
}
