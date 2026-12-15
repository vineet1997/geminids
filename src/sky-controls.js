import { icon, provider } from "./icons";
import { groups, layers, measure, inspect } from "./sky-layers.mjs";
import { localDate } from "./world.mjs";

const sensitivities = {
  cloud: "Cloud",
  sky: "Sky glow",
  air: "Air clarity",
  radiant: "Radiant",
};
export const markup = `<header>
  <button class="close-sky" aria-label="Back to forecast" autofocus>${icon("arrow-left", 22)}</button>
  <h2>Explore the sky</h2>
  <label class="sky-picker">
    <select aria-label="Map layer">${Object.entries(groups)
      .map(
        ([group, keys]) =>
          `<optgroup label="${group}">${keys.map((key) => `<option value="${key}">${layers[key].name}</option>`).join("")}</optgroup>`,
      )
      .join("")}</select>
    ${icon("chevron-down", 16)}
  </label>
</header>
<div class="sky-window">
  <div class="sky-map" role="region" aria-label="Pan with arrow keys and use Check centre to select a spot."></div>
  <div class="sky-ramp"><i></i><div><span></span><span></span></div></div>
  <div class="sky-actions">
    <button class="recenter" aria-label="Recenter on starting point" title="Recenter">${icon("locate-fixed", 18)}</button>
    <button class="center-pin">Check centre</button>
    <button class="streets" aria-pressed="false">Roads</button>
  </div>
  <div class="sky-error" role="status"></div>
  <div class="sky-towns" aria-label="Compared towns"></div>
</div>
<footer>
  <div class="sky-time">
    <button class="sky-play" aria-label="Play forecast">${icon("play")}</button>
    <time></time>
    <div class="sky-track">
      <button class="sky-prev" aria-label="Previous hour">${icon("chevron-left")}</button>
      <input type="range" min="0" step="1" aria-label="Forecast hour">
      <button class="sky-next" aria-label="Next hour">${icon("chevron-right")}</button>
    </div>
  </div>
  <div class="sky-panel">
    <div class="sky-readout" aria-live="polite"></div>
    <div class="pin-actions" hidden>
      <button class="pin-best"></button>
      <button class="pin-plan primary">Plan this hour</button>
    </div>
  </div>
  <div class="sky-links">
    <button aria-expanded="false" aria-controls="sky-evidence" class="sky-why">Sky details & sources</button>
    <a class="sky-google" target="_blank" rel="noopener noreferrer" hidden>${provider("maps")} Google Maps ↗</a>
  </div>
  <section id="sky-evidence" hidden tabindex="-1" aria-label="Sky details and sources">
    <p class="sky-help"></p>
    <div class="sky-factors"></div>
    <details class="sky-tune"><summary>Experiment with the score</summary>
      <p>Higher weights increase the penalty from each factor. Your map and plan always use the standard score.</p>
      ${Object.entries(sensitivities)
        .map(
          ([key, name]) =>
            `<label>${name}<input type="range" data-term="${key}" min="0.5" max="2" step="0.25" value="1"><span>1×</span></label>`,
        )
        .join("")}
      <div><output></output> <button class="sky-defaults">Reset weights</button></div>
    </details>
    <p class="sky-runs"></p>
    <p>We use the lower viewing score from the two cloud forecasts. The index describes viewing conditions. It cannot predict sightings. Temperature and humidity are for comfort only.</p>
    <p>Weather grids are 0.25° apart. We interpolate three-hourly ECMWF cloud and NOAA aerosol forecasts. Sky glow is modelled in roughly 1 km cells. Pin clocks near borders and coastlines are approximate. Check access and local conditions yourself.</p>
    <p>Roads send map areas to OpenFreeMap. Opening Google Maps shares the selected coordinates with Google.</p>
    <p>NOAA · <a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">ECMWF</a> adapted © 2026 <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a> · <a href="https://djlorenz.github.io/astronomy/lp/">Lorenz 2025</a> · <a href="https://www.naturalearthdata.com/">Natural Earth</a> · <a href="https://www.geonames.org/">GeoNames</a></p>
  </section>
</footer>`;

export function evidence(q, meta, site, c, f) {
  q(".sky-tune").hidden = !c;
  q(".sky-factors").innerHTML = !c
    ? ""
    : `<dl>${Object.keys(layers)
        .map(
          (key) =>
            `<div><dt>${layers[key].name}</dt><dd>${measure(key, f[key])}</dd></div>`,
        )
        .join("")}</dl>
  <p>NOAA predicts ${c.gfs.toFixed(1)}% cloud (${measure("score", c.g)}). ECMWF predicts ${c.ifs.toFixed(1)}% (${measure("score", c.i)}). ${c.split ? "The models disagree on whether viewing reaches fair." : ""}</p>
  <p>Sun ${Math.round(c.sun)}° · Moon ${Math.round(c.moon)}° above the horizon, ${Math.round(c.moonLit)}% illuminated. The score includes twilight and moonlight.</p>`;
  q(".sky-runs").textContent =
    "Forecast runs in local time · " +
    [
      ["NOAA GFS", "gfs"],
      ["GEFS", "aod"],
      ["ECMWF IFS", "ifs"],
    ]
      .map(([model, key]) => model + " " + localDate(site.zone, meta.runs[key]))
      .join(" · ");
  const adjust = () => {
    if (!c) return;
    const weights = {};
    for (const key of Object.keys(sensitivities)) {
      const input = q(`[data-term="${key}"]`);
      weights[key] = +input.value;
      input.nextElementSibling.textContent = input.value + "×";
    }
    q(".sky-tune output").textContent =
      "Experimental · " + measure("score", inspect(site, c, weights).score);
  };
  q(".sky-tune").oninput = adjust;
  q(".sky-defaults").onclick = () => {
    for (const key of Object.keys(sensitivities))
      q(`[data-term="${key}"]`).value = 1;
    adjust();
  };
  adjust();
}
