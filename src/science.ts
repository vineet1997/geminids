import { type Factors, type Weights } from "./model";
import { type Night, type Forecast, homes } from "./data";
const local = (date: string) =>
  new Date(date).toLocaleString("en-GB", {
    timeZone: "Asia/Kolkata",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) + " IST";
const titles = {
  cloud: "Open sky",
  sky: "Darkness",
  air: "Air clarity",
  radiant: "Radiant",
};
export function guide(
  _name: string,
  f: Factors,
  w: Weights,
  n: Night,
  meta: Forecast,
  detailed: boolean,
  math: boolean,
) {
  const keys = Object.keys(titles) as (keyof Weights)[];
  const calc = keys
    .map(
      (k) =>
        f.terms[k].toFixed(3) + (w[k] !== 1 ? "<sup>" + w[k] + "</sup>" : ""),
    )
    .join(" × ");
  return `
<p><strong>Geminids · India · December 2026</strong></p>
<p>Pick an evening, then an hour. Times are in IST. After midnight the date advances by one day. Select anywhere on the map or search for a town, or enter latitude and longitude.</p>
<p>The <a href="https://www.imo.net/files/meteor-shower/cal2026.pdf#page=20">IMO forecast</a> places the broad maximum around 19:30 IST on 14 December. Try both 13–14 and 14–15 December. The radiant climbs higher late at night. Look across the darkest open sky, away from direct lights. Allow about 30 minutes for your eyes to adjust.</p>
<h3>What the score means</h3>
<p>The index compares <strong>conditions for seeing Geminids</strong> at a fixed intrinsic shower rate. It is an experimental relative index, not a probability, a meteor count or a validated forecast of the shower’s intensity. A darker night can score higher even if the stream is less active. Compare sites at the same hour first.</p>
<p>100 represents clear, moonless, dark skies with the radiant overhead and no additional aerosol loss. Independent losses multiply. Thick cloud cannot be offset by a perfect dark sky.</p>
<p><strong>Cloud cover · ${f.cloud.toFixed(1)}%</strong> is the equal mean of NOAA GFS (${f.gfs.toFixed(1)}%) and ECMWF IFS (${f.ifs.toFixed(1)}%). They differ by ${f.spread.toFixed(1)} percentage points (pp). High disagreement calls for caution. Agreement does not guarantee accuracy. We use no second penalty for disagreement.</p>
<h3>Selected point · ${f.score.toFixed(1)} / 100</h3>
<p>100 × open sky × darkness × air clarity × radiant × twilight</p>
<p class="formula">100 × ${calc} × ${f.twilight.toFixed(3)}</p>
<details ${math ? "open" : ""}><summary>Adjust model sensitivities</summary>
<p>These are exponents. The reference model uses 1 for each term. Raising a value increases the penalty for that factor. Custom settings are exploratory and travel with your share link.</p>
${keys.map((k) => "<label>" + titles[k] + '<input id="w-' + k + '" type="range" min=".25" max="2" step=".05" value="' + w[k] + '"><output id="v-' + k + '">' + w[k].toFixed(2) + "×</output></label>").join("")}
<button id="reset">Reset sliders</button> <button class="accent" id="apply">Apply to map</button></details>
<details ${math ? "open" : ""}><summary>Model equations and limitations</summary>
<p><strong>Open sky · ${f.terms.cloud.toFixed(3)}</strong> = 1 − total cloud fraction. Forecast grid cover approximates the obscured sky and cannot resolve gaps, cirrus transparency or mountain horizons.</p>
<p><strong>Darkness · ${f.terms.sky.toFixed(3)}</strong>. A ${f.sky.toFixed(2)} mag/arcsec² background becomes ${f.effective.toFixed(2)} with moonlight. Moon illumination is ${f.moonLit.toFixed(0)}%. We add scattered light in linear units at the zenith using <a href="https://articles.adsabs.harvard.edu/pdf/1991PASP..103.1033K">Krisciunas &amp; Schaefer</a> with extinction 0.2 mag/airmass when the Moon is above the geometric horizon. The sky darkness layer itself always shows the static atlas.</p>
<p>For brightness m, estimated naked-eye limit L(m) = 7.93 − 5 log₁₀(1 + 10<sup>4.316 − m/5</sup>) from the <a href="https://unihedron.com/projects/sqm-ll/SQM-LL_Users_manual.pdf">SQM manual</a>. The model uses 2.6<sup>L(m) − L(22)</sup> with the Geminid population index 2.6. This is a visual proxy. Individual eyesight and the near-horizon background vary widely.</p>
<p><strong>Air clarity · ${f.terms.air.toFixed(3)}</strong>. Aerosols attenuate incoming light. We approximate the extra loss in magnitudes as 1.086 × aerosol optical depth × 1.3 (a representative line of sight around 50° high). Use the smaller of 2.6<sup>−loss</sup> and visibility in km divided by 2, capped at 1. This severe-fog guard is a heuristic. Horizontal visibility and column haze are different. Their effects can overlap, so we avoid multiplying them. Atlas skyglow assumes a standard atmosphere and the model does not dynamically re-scatter city light.</p>
<p><strong>Radiant · ${f.terms.radiant.toFixed(3)}</strong> = max(0, sin altitude), using the IMO near-peak radiant at RA 112°, declination +33°. We neglect the small nightly drift. <a href="https://www.imo.net/files/books/Handbook_for_meteors_observers.pdf#page=141">IMO observer handbook</a>.</p>
<p><strong>Twilight · ${f.twilight.toFixed(3)}</strong>. Solar altitude ${f.sun.toFixed(1)}°. The score fades linearly between −18° and −12°, a conservative cut-off. Positions from <a href="https://github.com/cosinekitty/astronomy">Astronomy Engine</a> with approximate lunar parallax, no terrain or refraction.</p>
<p>Humidity and temperature have zero direct weight. They help you plan for cold and dew. High humidity alone does not prove fog. Labels for poor, limited, fair, good and excellent start at 0, 12, 30, 50 and 70. All thresholds are design choices.</p></details>
<h3>Forecast sources · ${n.day}–${n.day + 1} Dec</h3>
<p>This output is based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF). <a href="https://www.ecmwf.int/en/forecasts/datasets/open-data">ECMWF IFS</a> run ${local(n.ifs)}, © ECMWF 2026, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>. Three-hourly total cloud at 0.25° was cropped, interpolated in time and space, rounded and averaged with GFS. The index is independent and carries no warranty or provider endorsement.</p>
<p><a href="https://registry.opendata.aws/noaa-gfs-bdp-pds/">NOAA GFS</a> run ${local(n.gfs)}. Hourly total cloud, 2 m humidity and temperature, and surface visibility. <a href="https://registry.opendata.aws/noaa-gefs/">NOAA GEFS-Aerosols</a> run ${local(n.aod)}. Total column aerosol optical depth near 550 nm, linearly interpolated from three-hour steps. Both grids are 0.25° (roughly 25 km), interpolated between grid centres. These are forecasts, including for past hours. The map is not a live sky camera. Snapshot assembled ${local(meta.generated)}.</p>
<p>Artificial skyglow from <a href="https://djlorenz.github.io/astronomy/lp/index.html">David Lorenz’s 2025 Light Pollution Atlas</a> using VIIRS. This is modelled zenith brightness, not a Bortle class. Point resolution here is about ${detailed ? "1 km" : "4 km"}. The overview averages 4 × 4 cells in linear light. Zoom in for native tiles. Lamps, trees and local smoke can swamp differences between nearby scores.</p>
<h3>Map and lodging</h3>
<p><a href="https://www.naturalearthdata.com/">Natural Earth</a> land, simplified. Coastlines are approximate. The grid spans 5–40° N and 65–100° E, including neighbouring regions. Road vectors from <a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://openmaptiles.org/">OpenMapTiles</a>, <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>. Road requests transmit the viewed map tiles to OpenFreeMap.</p>
<p>Places and India hotel entries adapted from <a href="https://www.geonames.org/">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>). Hotel records may be stale. The ${homes.length} manually selected Airbnb links use approximate town centres. Neither layer represents all stays or current availability. No affiliation, pricing or endorsement is implied.</p>
<p>Review <a href="https://mausam.imd.gov.in/">local forecasts and warnings</a> and ask permission to use private grounds after dark. Map quality says nothing about safety, legal access or road conditions.</p>
<p><a href="/notices.txt">Software and font licenses</a></p>`;
}
