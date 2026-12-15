# Geminids · December 2026

## Worldwide guide and nearby viewing map

The main search covers India and 30,486 city centres elsewhere. India retains the detailed regional planner and atlas. Elsewhere use a city, browser location or latitude and longitude between 65° S inclusive and 75° N exclusive. Private points use [tz-lookup](https://www.npmjs.com/package/@photostructure/tz-lookup) on the device. Check the local clock near borders. The map compares the selected instant everywhere. Pins can open a new local plan. No route, access or suitability is inferred from a pin.

### Global Mk2 destination comparisons

On demand, the browser checks named places 5–350 km away for the selected observing night. The 14 December catalogue includes 103,943 populated places in 183 countries and territories. Coverage varies widely. Build with `python scripts/destinations.py`. It uses the [GeoNames cities500 and admin1 extracts](https://download.geonames.org/export/dump/) adapted under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), and [Natural Earth](https://www.naturalearthdata.com/) 1:10m country, road and lake data. The inputs are cached in .cache. Refresh those inputs to pick up later releases. The generator selects populated settlements of 500 or more residents within 0.05 degrees of mapped roads, excludes India, checks country and lake polygons and writes a checksum index for 10° regional packs. No extra account or routing key is required.

At each of two consecutive hourly samples, the lower destination estimate must reach Fair, exceed the higher home estimate at that instant and the best conservative home score for the night by at least 0.5/10, and move into a higher viewing category. Rank by the weaker of the two hours and straight-line distance. Show up to three alternatives. The main score is the stronger hour in the chosen pair. Evening and after-midnight peaks are shown separately when available. A geographic screen samples approximate borders and water every 2 km or less along a straight line, rejecting foreign territory or continuous water over 6 km. It cannot verify routes, travel time, bridges, terrain, open hours or permission. Only public town IDs, pack keys and UTC times go into shared area links. Booking searches omit past check-in dates.

After a complete refresh run `npx tsx scripts/check-destinations.mjs` against the matching hosted tiles. It checks a sample of cities and reopens returned plans to test the time, country and paired forecast gains. An empty result is valid. Individual map checks remain available when travel coverage is limited.

The browser fetches 5° tiles from tiles.vineet.cc with a same-origin Vercel fallback for network failures. The host sees the region. Sky comparisons keep precise coordinates out of network requests, analytics and shared plans. Optional roads send the viewed map tiles to OpenFreeMap. Opening Google Maps sends it the selected coordinates. Coastlines come from Natural Earth, simplified and partitioned by `python scripts/coast.py`.

### Optional drive comparison

The regional planner opens from **Find a better sky**. For local testing set `GOOGLE_MAPS_SERVER_KEY` in the ignored `.env.local` with access to Isochrones, Map Tiles and Routes. On Vercel also set `ENABLE_REGION_PLANNER=1` at build and runtime after checking provider terms and quotas. Otherwise the site retains town comparisons. The outline uses current traffic. The map requests regional OpenFreeMap road tiles, and **Plan the trip** requests two Routes estimates for the chosen approach. An approach is a map reference with unverified parking and access. Neither a long drive nor missing travel estimates prevent saving the area.

Enable Routes API in a billing-enabled Google Cloud project. Restrict a server key to Routes API. Set `GOOGLE_MAPS_SERVER_KEY` in ignored `.env.local` for Vite dev or preview and as a sensitive server variable on Vercel before building. Never use a VITE_ prefix. Vercel builds without the key hide the action. The local UI lets you test the unavailable state. The static dist folder alone cannot serve `POST /api/drives`.

**Compare by drive time** sends the selected starting coordinates (including GPS if chosen) and up to eight public town pins through [the server](server/drives.mjs) to [Google Compute Route Matrix](https://developers.google.com/maps/documentation/routes/compute_route_matrix). A request uses one traffic-aware matrix element per destination. Set a [provider quota](https://developers.google.com/maps/documentation/routes/usage-and-billing) before enabling public traffic. The 120-element per minute throttle applies per running server instance and cannot cap total spend. The app logs no coordinates or provider responses. Avoid request body logging in infrastructure.

The map retains independent straight-line results. The separate driving screen compares a sample of qualifying towns, including close alternatives and stronger skies farther away. It uses departing-now estimates, with 30 minutes to get ready and two full hours of better sky after arrival. The weaker hour determines the score. [Ranking](src/drive-options.mjs) drops slower, weaker trips and near ties and shows at most three. Missing or downgraded estimates are excluded. Times clear on leaving the comparison, after five minutes or when a window becomes unreachable. A route to a town pin does not establish access to a viewing site. Check [Google’s display policies](https://developers.google.com/maps/documentation/routes/policies) and [service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) before release.

The Publish global sky tiles workflow follows successful forecast builds on main. For the first run, dispatch it with `atlas=true` to also build the 2025 sky layer. The object writer needs the same bucket credentials as r2-check. Each layer has 2,016 SHA-256 checked tiles, south to north. Sky brightness uses 600 × 600 cells at 0.05 mag/arcsec² increments. Weather uses 60 hourly 21 × 21 grids with shared edges and the six city fields. The client interpolates the quantised grid, so small rounding differences from cities are expected. The version includes all model runs and start time. The app declines to substitute an older map if a newer city forecast arrives before its tiles. Run `npx tsx scripts/check-tiles.mjs` against the matching checkout to verify both indexes and ten sample cities.

The global clock uses UTC for model samples and links. Each place has an IANA zone from [GeoNames](https://www.geonames.org/) (CC BY 4.0). Local noon separates observing nights with evening dates from 12 through 15 December. The guide ranks remaining hourly samples that have a positive twilight and radiant factor, within each night. A window is the hour around the sample. This uses the same two cloud scores and 18-hour expiry rule as India. It estimates sky conditions, without predicting meteor counts or varying intrinsic activity. A public link stores a city ID and UTC sample time in the fragment, never GPS. The viewer checks the latest forecast again.

Run `python scripts/world.py` for a rolling 60-hour city forecast. It samples global fields at city coordinates before quantisation and publishes SHA-256 checked groups of 256 cities. Each group is at most 184,320 bytes. The catalogue digest ties every packet to its city order. Do not edit the directory in isolation. Only to rebuild the static catalogue, run `python scripts/world_places.py` after refreshing the regional places, then regenerate forecasts. It uses the GeoNames cities15000 and admin1CodesASCII extracts, omits IN and points outside the Lorenz atlas, and stores one modelled zenith brightness per centre. Run the Python and JS tests before publication.

## India

Find a viewing hour across India and adjacent areas from 5–40° N, 65–100° E. Four evenings from 12 to 15 December have nine hourly samples each from 20:30 to 04:30 IST the next morning. The [IMO calendar, page 20](https://www.imo.net/files/meteor-shower/cal2026.pdf#page=20) places the centre of the broad maximum at 14:00 UTC on 14 December.

The home page opens on the night with the next available check. Search for a town, enter coordinates or opt into location. The app ranks the remaining hours by the lower of the GFS and IFS cloud-based scores. It skips checks where the forecasts disagree across Fair. After 18 hours from the oldest model run only a dated snapshot is available. The ten-point index describes observing conditions. Intrinsic meteor shower activity is outside the model. No meteor counts are predicted.

**Explore better skies elsewhere** loads the selected night’s compact India packet on demand. Each candidate within 350 km must reach Fair, exceed the higher home score by 0.5/10 and enter a higher rating band at two consecutive checks. The shortlist offers up to three distinct steps by straight-line distance and strength. Evening and overnight columns show the best remaining hour in each period. Choose a common hour to compare locations directly. A browser worker draws the map using the same scoring model on a coarser light grid. Local results work independently of the worker.

The offline plan and invitation preview recheck the manifest before export. Site access, routes and stays require separate confirmation. The app keeps device coordinates in memory. Regional data requests reveal a coarse area. External searches can reveal the public destination. The standalone explorer at `/map.html` has its own map sharing controls. Legacy map links still work.

## Detailed planner at `/planner.html`

If no eligible hour is fair in both forecasts and the chosen hour is below fair in both, the app checks named places within 50 km. If nothing qualifies it shows a clearly labelled farther option up to 100 km. Distance is straight-line. The closest town with two consecutive qualifying hours is shown, with a caution if the lower rating just reaches fair. Each candidate’s lower score must reach 30, beat the home location’s higher score by at least five points and sit in a higher band at each matching hour. The five-point display threshold is a design choice. A locked time must be one of the pair.

**Compare nights here** checks every remaining evening at the same point under the same cutoff. A single fair check in both forecasts qualifies at home. This comparison runs on demand even when there is a possible trip. Weather, access and travel remain uncertain.

The result map shows modelled 2025 sky brightness only. It uses a 99 × 99 cell crop of the Lorenz atlas and a local equirectangular projection centred on the chosen position. Labels come from [GeoNames](https://www.geonames.org/) and generalised roads, rivers and coasts from [Natural Earth](https://www.naturalearthdata.com/) at 1:10m scale. These are orientation aids. Open the full explorer to check weather at another point. Run `python scripts/context_map.py` after changing cities or geography to regenerate the static regional files in `public/data/context` using Shapely 2. One file is requested per selected region. A missing file leaves the sky and weather calculation available.

The GeoNames India extract supplies country codes and stable locality IDs via `scripts/areas.py`. Run `python scripts/places.py` to refresh it alongside the other place indexes. Builds compute both cloud scores for each hour using native sky tiles and the full weather grid. Only a regional sample is requested when needed. The browser calculates distances and applies the travel radius without sending exact GPS coordinates.

## Use the map

1. Search for a town or enter latitude and longitude in decimal degrees. Click or tap a location for a full-resolution sky estimate, the forecast and an hourly comparison. On small screens open the location button for details.
2. Compare sites at the same time before comparing hours. The night selector is labelled with both dates. All times are IST, even outside India.
3. Check **Cloud disagreement**. The gap in percentage points shows where two cloud forecasts differ. A large difference makes a confident ranking difficult. The point panel shows the two inputs separately.
4. Switch between **Light pollution**, **Aerosol haze** and **Visibility**. They estimate artificial sky brightness, airborne particles through the atmospheric column and near-surface horizontal sight distance respectively.
5. Open **Score breakdown** to see the calculation and vary the four exponents. **Share map** copies the selected coordinates, camera position, overlays, time and model settings. A later forecast refresh may change the numbers in a shared view.

## Run locally

Use Node 24 and npm. The checked-in data snapshot makes Python and weather API credentials unnecessary for the web build.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

Serve the output at the root of an HTTP(S) origin. Opening index.html from a file manager bypasses the server the app needs. The site uses Vite, TypeScript, Leaflet and Canvas. The browser calculates the score. The only outside map requests are for optional road vectors. Location access is opt-in, and hosted data requests may expose the selected 5° tile to the host. Sharing from the full explorer includes precise coordinates. External lodging searches can send the place or coordinates to that provider.

## Publish

Deploy **only this directory** as the project, or serve the contents of **dist/** on a static host. Do not include the parent travel workspace. The suggested domain is `geminids.vineet.cc`. To use another origin, set the build environment variable `VITE_SITE_URL` to its full HTTPS origin. This controls the Open Graph image. Share URLs always use the actual browser origin.

For Vercel, use the included vercel.json and set the project root to the folder containing package.json. Add the chosen subdomain in the hosting dashboard, apply its specified DNS record and verify HTTPS. Test the root page, a share link, /social.png and /data/forecast.json from outside the signed-in account. The social image shows the 2025 skyglow baseline so it remains meaningful across forecast runs. Regenerate it with `npx tsx scripts/social.ts` on a machine with Arial or DejaVu Sans.

## Reading Web Analytics

In Vercel, open **Analytics → Pages** for the production project. Each label counts the first time a screen is reached in one page load. These are internal names for screens in the single-page guide. They do not change the URL people share.

| Question | Pages to compare |
| --- | --- |
| Do people get to town search? | `/story` is the optional opening. `/` appears when search is visible, including visits that bypass the film. |
| Do they get an answer? | Compare `/local-sky` with `/`. Check `/forecast/paused` and `/forecast/unavailable` separately. |
| Can they find better skies? | `/compare` shows options. `/compare/no-improvement` and `/compare/unavailable` distinguish a valid empty result from a loading failure. |
| Which plan do they explore? | `/plan/home` and `/plan/travel` can both be reached in one visit. |
| Do they seek more help? | `/how-to-watch` and `/invitation-preview` count viewing the guide and drafting an invitation. |
| Did a shared proposal open? | `/shared-plan` counts a valid public plan view. An author previewing their own link can also register. |
| Do they use the full atlas or detailed planner? | `/map.html` and `/planner.html` count each document load. |

Use the same time range for comparisons. Counts show reach, not a linked sequence per person. Reloads can count again. A preview cannot tell us whether a message was sent or someone went outdoors.

[Screen measurement](src/analytics.ts) runs only on Vercel production builds. It disables automatic navigation tracking and uses fixed names. No search terms, GPS, pins, travel providers, URL parameters, invitation contents or user IDs are passed by the app. The app skips measurement for Do Not Track, Global Privacy Control and detailed referrers. [Vercel](https://vercel.com/docs/analytics/privacy-policy) also processes standard traffic information such as device, referring site and approximate geography. Hosting requests for regional data are separate from analytics. No paid custom events are used.

## Refresh the forecasts

Use Python 3.12 in an activated virtual environment.

```sh
python -m pip install -r scripts/requirements.txt
python scripts/data.py weather
npm test
npm run build
```

The program checks successive six-hour cycles separately for each product. It requires data through the three-hour interpolation endpoint, checks byte ranges, GRIB grid and time metadata, dimensions and physical bounds, then replaces the manifest after all nights succeed. A missing or older run cannot silently displace a newer complete snapshot. Run times indicate model initialisation. Until 04:30 IST a newer complete cycle issued before the first check can replace an earlier forecast for the whole evening. Completed nights are frozen. A static deployment changes when refreshed and rebuilt.

`npm run dev`, `npm test` and `npm run build` regenerate small regional files from the same grids as the full map via `scripts/packets.mjs`. After refreshing source data with the dev server already running, rerun `npm run packets`. Check again retrieves the published manifest. It cannot start an upstream model refresh.

### Operating the forecast backend

[GitHub Actions](https://github.com/vineet1997/geminids/actions/workflows/forecast.yml) checks for complete weather cycles at 05:42, 11:42, 17:42 and 23:42 UTC with follow-ups at 01:17, 07:17, 13:17 and 19:17 UTC on 12–16 December 2026. These are scheduled checks. The data age comes from the actual model runs. Compare both published manifests against Git after a refresh. A failed world download retains its last complete files and reports a failed check.

The workflow also runs after changes to the weather pipeline, workflow or tests and when started manually on main. The date guard applies to all three triggers. It runs only in `vineet1997/geminids`. Set the Actions repository variable `REFRESH_GEMINIDS` to `0` to pause it.

1. Python checks the NOAA and ECMWF runs, retaining the last complete snapshot on failure. Run the offline recovery checks with `python -m unittest discover -s tests -p 'test_*.py'`.
2. The runner rebuilds regional files and tests the snapshot and app. Only changed weather grids and their manifest are committed. Unchanged data keeps its issue time.
3. A connected static host must rebuild from that commit. Compare the deployed `/data/forecast.json` with the one on main before treating a refresh as live. A successful Actions run alone does not confirm publication.

For development, pull with `git pull --ff-only` before editing. If a forecast lands while you work, commit your changes and rebase onto `origin/main` before pushing. Keep the generated `public/data/local/` directory out of Git.

Rebuild the atlas with `python scripts/data.py sky` and place indexes with `python scripts/places.py`. Source downloads and decoded forecast fields are cached in .cache. Move that directory aside for a clean fetch. Keep the checked-in binary snapshots for historical reproducibility because upstream model archives rotate.

## What the score measures

The reference model describes relative observing conditions at a fixed incoming meteor rate. It has no empirical calibration against meteor counts. A score of 60 is neither 60 meteors per hour nor a 60% probability. Shower activity changes from night to night. This version deliberately separates that uncertainty from the conditions index.

```text
score = 100 × twilight × clear^w1 × darkness^w2 × air^w3 × radiant^w4
```

Each factor is a transmission or relative rate in [0,1]. The four default exponents are 1. An obstruction can remove an entire view, so losses multiply. Sensitivities are exploratory and have no fitted statistical interpretation.

| Factor | Calculation and limitations |
| --- | --- |
| Open sky | One minus the equally weighted total cloud fractions of GFS and IFS. Grid cover is a proxy for sky obstruction. Disagreement is shown separately, with no second penalty. |
| Darkness | Convert modelled zenith brightness with lunar scattering to an estimated naked-eye limiting magnitude. Use 2.6 raised to the difference from a 22 mag/arcsec² reference. The Geminid population index comes from IMO. The limiting magnitude relation comes from the [SQM manual](https://unihedron.com/projects/sqm-ll/SQM-LL_Users_manual.pdf). |
| Moon | Add [Krisciunas and Schaefer](https://articles.adsabs.harvard.edu/pdf/1991PASP..103.1033K) scattered moonlight in linear units at zenith, assuming extinction of 0.2 mag per airmass. Terrain and refraction are omitted. The artificial skyglow map stays fixed. |
| Air | Beer–Lambert extinction of 1.086 × AOD × 1.3 magnitudes. The representative airmass assumes a sightline near 50° elevation. The smaller of the remaining rate fraction and visibility / 2 km, capped at one, guards against severe fog. The cutoff is heuristic. Both inputs can describe the same loss. |
| Radiant and twilight | Positive sine of radiant altitude at RA 112°, Dec +33°. We neglect small nightly radiant drift. The twilight multiplier fades from 1 at solar altitude −18° to 0 at −12°. Sun and Moon from [Astronomy Engine](https://github.com/cosinekitty/astronomy). |
| Comfort | Temperature and relative humidity are mapped independently with zero direct weight to avoid using humidity as a second fog penalty. |

Skyglow, haze and cloud can interact. The index cannot model local glare, smoke, a blocked horizon, cloud optical thickness, rapidly changing fog or actual ground access. Check the sky and local conditions before relying on differences between sites.

## Data lineage

- [NOAA GFS](https://registry.opendata.aws/noaa-gfs-bdp-pds/) supplies hourly instantaneous total cloud, relative humidity and temperature at 2 m and surface visibility. [GEFS-Aerosols](https://registry.opendata.aws/noaa-gefs/) supplies total optical depth near 550 nm.
- This output is based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF). [IFS Open Data](https://www.ecmwf.int/en/forecasts/datasets/open-data), © ECMWF 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Cropped, interpolated, quantised and combined with NOAA. This independent project has no provider endorsement or warranty.
- Weather is on 0.25° grids, roughly 25 km. Model output spacing is different from resolving power. IFS and aerosol values between three-hour samples are linearly interpolated. Spatial sampling is bilinear. A national overview is resampled for display.
- [David Lorenz, 2025 Light Pollution Atlas](https://djlorenz.github.io/astronomy/lp/) estimates zenith brightness from VIIRS lights. The app converts to mag/arcsec² in steps of 0.05. Native cells span 1/120° and the overview averages 4 × 4 cells in linear radiance. These are modelled values, not observed Bortle classes. Retain the author credit and verify reuse terms before redistributing the raw or adapted dataset separately.
- [Natural Earth](https://www.naturalearthdata.com/) simplified coastlines, no political boundaries. Tiny islands and shorelines can be misrepresented. The point calculator works throughout the grid including water.
- [GeoNames](https://www.geonames.org/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) supplies filtered names and India hotel records. Directory entries may be mislocated or closed. Airbnb links are a small hand-curated sample pinned at approximate localities. Neither overlay checks pricing, availability or permission to observe.
- Optional road tiles from [OpenFreeMap](https://openfreemap.org/) © [OpenMapTiles](https://openmaptiles.org/) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Main dependencies and font licenses are in public/notices.txt.

## Modify

- src/model.ts contains the science, layer names, units, colour scales and default weights.
- src/world.mjs and src/world-view.js handle international search, time windows, forecast integrity and city results.
- src/data.ts loads static files and contains the approximate Airbnb coordinates and room IDs. Map rendering, labels, road vectors and clusters are in src/map.ts.
- src/main.ts manages time, search and sharing. src/science.ts explains the equations and limitations in the app.
- scripts/data.py writes each night as little-endian unsigned 16-bit values with shape [9,141,141,6]. Latitude decreases from 40 to 5, longitude increases from 65 to 100. Field order is GFS cloud percent × 10, (°C + 100) × 10, RH percent × 10, visibility in 10 m units, AOD × 1000 and IFS cloud percent × 10. Sky tiles begin at the south-west corner with rows increasing northward.
- tests/model.test.ts checks scoring behaviour, reference astronomy, binary dimensions, interpolation, coverage, model cycle dates and all weather record bounds. These tests check implementation consistency. Measuring forecast skill will need observations.

