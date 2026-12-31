# Hive Astra

An interactive solar-system workbench by **Codex Hive Labs LLC**. Deep graphite panels, gold accents, and hexagonal motifs match the visual direction of Hive Scribe (`scribe.codex-hive.com`).

**Live site:** https://astra.codex-hive.com/

## Features

- Responsive desktop and mobile layout, with the Hive Astra emblem.
- Interactive 3D solar system (WebGL, three.js r187): select the Sun, Mercury, Venus, Earth, the Moon, Mars, Jupiter, Saturn, Uranus or Neptune; drag, zoom, reset, search, and click a planet to fly to it. If WebGL is not available, the original 2D canvas orrery is used.
- **Computed positions**: planet, Moon and Sun positions, IAU body orientations and the Moon's phase come from [Astronomy Engine](https://github.com/cosinekitty/astronomy) 2.1.19 (MIT, vendored), an offline VSOP87/ELP-based ephemeris good to about one arcminute. Directions are real; on-screen distances are compressed (r^0.55 in 3D, r^0.45 in 2D) and body sizes are exaggerated. It is not a navigation-grade tool.
- Time slider: ±1 year of computed motion, with a PLAY time-lapse (6 days/s in the solar system, 15 min/s in the sky view).
- **Sky from here**: the real sky for the chosen observer location and time: 9,096 Yale BSC5 stars, the Sun, the Moon with its true phase, and the planets, under a physical Rayleigh/Mie daylight and twilight sky, with a short list of which planets are up. The Sun and Moon are drawn 3× larger than they appear.
- Realistic bodies: NASA Blue Marble day and Black Marble night Earth with a soft terminator, city lights, ocean sun-glint and a light-scattering atmosphere (adapted from Codex Hive Labs' Skyborne web build; thickness exaggerated); atmosphere rims on Venus, Mars and the giant planets; Saturn's rings with the planet's shadow; a gold AIA 171 Å Sun with glow; real BSC5 starfield and a procedural Milky Way on the real galactic plane.
- **Full-screen explorer**: click or tap the 3D solar system (or the Full screen button) to go full screen (Fullscreen API; a fixed full-viewport overlay on iOS Safari). Click a planet, the Sun or the Moon to fly to it and open a side drawer (bottom sheet on phones) with NASA fact-sheet values (diameter, mass, gravity, day, year, moons, average temperature), live distances from Earth and the Sun and its constellation (Astronomy Engine), your-sky altitude and next rise/set, a short kid-friendly blurb, and Fly to / See in sky / Close buttons. Arrow keys and the ‹ › buttons cycle bodies; Play and the date slider stay in a compact bar.
- **Sun observatory** (click the Sun in full screen): 11 NASA SDO filters (HMI intensitygram and magnetogram, AIA 1700, 1600, 304, 171, 193, 211, 335, 094, 131 and the 211-193-171 composite), each with its wavelength, temperature, a one-line kid-friendly explanation and the exact image time; a swipe slider to compare two filters; the chosen image projected onto the Earth-facing side of the 3D Sun (a real image placed on a model, labelled as such; the camera is held on the photographed side unless “Keep the photo in view” is turned off); and a solar-activity panel (NASA DONKI flares from the last 7 days, NOAA Kp, solar wind speed, 10.7 cm radio flux). Images are cached same-origin by `tools/bake_sdo.py` (`data/sdo/`, refreshed every 6 h by `.github/workflows/sdo-cache.yml` once on `main`) because `sdo.gsfc.nasa.gov` sends no CORS headers, so the browser cannot use its images as textures or read their times. A cache older than 12 h is replaced by the live NASA image (shown without a readable time) and the 3D projection is skipped. A 24-hour time-lapse is not included: it would need a day of frames from a host with no CORS, which is neither cheap nor honest to fake.
- **Learn more about Earth**: Earth's card has a gold button that dives the camera into Earth and crossfades into the Hive Academy Earth Atlas (`science/earth/`, shown in a frame with the same camera angle, date and so sun direction). Inside the Atlas a topic chooser (Geology, Atmosphere, Oceans, Water, Weather) turns on the matching layers and **Back to Hive Astra** returns to the solar system exactly as you left it. The Atlas address comes from `?atlas=` (localhost and `*.codex-hive.com` only), then `window.HiveAstraConfig.earthAtlasUrl` in `v4/config.js`, then port 8931 on localhost. With no address (production, until the Atlas is deployed) the button is disabled and says "coming soon"; an unreachable or silent Atlas leaves you in the solar system with a message. The Atlas confirms it is ready by `postMessage` (origin checked both ways), so a 404 page is never shown.
- Earth layers (Layers menu): live USGS M2.5+ earthquakes and the reported ISS position drawn on the globe (only real feed values; nothing is drawn when a feed is down), plus PB2002 plate boundaries from the Hive Academy Earth Atlas.
- WebXR (VR button on headsets): the solar system as a table-top model, or stand under the sky. Hold the grip (middle finger) to grab the model, then move and tilt it by hand; hold both grips and pull apart or together to resize it. It stays where you let go. Trigger steps through three views: the model, the sky, and **Above the Sun**, where you stand on a glass deck and look down at about 40° on a huge moving Sun (entering VR from the Sun page starts there). In the model and sky, A or X starts and stops a time-lapse, the thumbstick turns and resizes, and pressing the stick puts the model back. Tested in the iwer Quest 3 emulator only.
- Above the Sun (VR): hold the grip to swing the Sun to another angle, thumbstick up/down to go nearer or farther, A or X to change the look. *Fire* (304 Å) and *Loops* (171 Å) are one real day of NASA/SDO stills, sped up, with in-between frames interpolated and the ends blended so that it loops; the photographed half is stretched over the part of the ball you can see, and fine grain from the simulation is laid on top. *Fireworks* is 4 July 2026, a day with 16 M flares and an X1.3: 193 Å with the bright parts of 131 Å (flare-hot gas) laid over it in white. `v4/src/storm.js` names each flare as it peaks and runs that day's GOES X-ray record above the panel on the same clock. *Boiling layers* is a 3D simulation of layered convection made with `tools/bake_convection.py` and shown at three sizes with the deeper layer glowing through the lanes. It is convection of the same kind as the Sun's, not a model of the Sun (limits are listed in that file). *Living Sun* uses the same simulated convection at a finer grain. Its magnetic field lines are calculated from one real NASA/SDO magnetic map (`tools/bake_magnetic.py`; `--check` compares the method with known answers), and its spots and bright patches sit where that map is strong. In its flare, about every 42 seconds, the lines of the busiest region relax from a twisted shape to the calmest one. The twist, timing and brightness are chosen, not measured; the corona's rays, spicules and flame arches are drawn (`v4/src/livesun.js`). *Magnetic map* lays the same lines over the gold footage: red where the field leaves the Sun, blue where it returns. The panel shows today's chance of an M flare, from this site's experiment and from NOAA. The picture itself does not predict when a flare will happen.
- Object inspector, comparison metrics, mission archive links, a learning section, and a sources / attribution dialog.
- Live public feeds: NASA DONKI solar flares, NASA EPIC Earth imagery, NOAA SWPC Kp index, USGS earthquakes, Where the ISS At, and NASA NeoWs close approaches (7-day window on this static host).
- No telemetry values are fabricated when a feed is unavailable. The UI shows a dash and the source status instead.

## Deploy

This repository is a static site on GitHub Pages (`main` branch, site root) with the custom domain `astra.codex-hive.com`. DNS is a CNAME from `astra` to `voineagvalentin5.github.io`, managed separately in GoDaddy.

To preview locally, serve the folder with any static file server, for example:

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080` in a modern browser. Opening `index.html` as a `file://` URL renders the interface, but remote API calls may not work.

## Data notes

- Positions: computed with Astronomy Engine for the selected date (about 1 arcminute). Orbit paths are sampled from the same ephemeris over one sidereal period from today. Distances on screen are compressed and sizes exaggerated; the Moon is drawn about 4 Earth radii from Earth instead of 60. If the library cannot load, the page falls back to the old circular-orbit estimate and labels it as approximate.
- Sky view: topocentric positions with atmospheric refraction for the observer location (default 40°N, 100°W, or the place chosen under "Observing from"; kept in this browser only). Star positions are J2000, rotated to the date by Astronomy Engine. Asterism lines are drawn for a few well-known patterns only.
- Earth EPIC: latest released sunlit-disk image, not real-time 360° cloud coverage.
- ISS: instantaneous reported ground position, **not** a visibility or overhead-pass forecast.
- Solar flare reports: reported NASA DONKI events over seven days, not all sub-threshold flare activity.
- NOAA Kp: observed planetary geomagnetic index; not an auroral-visibility forecast.
- Close-approach count: near-Earth objects within 0.05 AU over the upcoming 7 days (NASA NeoWs), not predicted collisions.
- Attribution: NASA, NOAA, USGS and JPL independently. No affiliation or endorsement.
- Third-party ISS data commercial licensing must be confirmed before commercial production.

## Source links

- https://ccmc.gsfc.nasa.gov/DONKI-API/get/FLR (DONKI solar flares; official CCMC API after the 2026 endpoint move)
- https://api.nasa.gov/neo/rest/v1/feed (NASA NeoWs close approaches)
- https://epic.gsfc.nasa.gov/about/api (EPIC)
- https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json (NOAA)
- https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php (USGS)
- https://wheretheiss.at/w/developer (ISS third party)

## Files

- `v4/src/facts.js` — body fact cards (NASA Planetary Fact Sheets, read Dec 10, 2026); `v4/src/immersive.js` — full-screen explorer and drawer
- `v4/src/` → `v4/astra3d.min.js` — the WebGL scene (orrery, sky view, WebXR). Rebuild with `NODE_PATH=<node_modules with three@0.187.0 and esbuild@0.28.2> node tools/build_v4.mjs`
- `v4/v4.css` — 3D scene chrome; `v4/textures/` Earth day/night maps; `v4/stars/` packed BSC5 catalogue (built by `tools/build_stars.py` from VizieR V/50); `v4/data/plates_pb2002.json`
- `vendor/astronomy-engine-2.1.19/` — Astronomy Engine browser build + MIT license

- `index.html` — page structure and accessible navigation
- `styles.css` — responsive branded design
- `app.js` — interactive 3D-projected orbital canvas, cards, and telemetry
- `assets/hive-astra-emblem.webp` / `assets/icon.png` — brand emblem and 512px app icon
- `globe.js` / `epic.js` — textured sphere renderer and NASA EPIC sequence
- `assets/textures/` — planet texture maps
- `data/epic/` + `tools/bake_epic.py` + `.github/workflows/epic-cache.yml` — same-origin EPIC cache and its 6-hour refresh
- `CNAME` / `.nojekyll` — GitHub Pages custom domain

## Textured planets and NASA EPIC sequence

- **Textured planets.** `globe.js` draws every body as a rotating, sunlit sphere by sampling real equirectangular texture maps on a 2D canvas (no WebGL or CDN). Saturn has a textured ring. Textures are in `assets/textures/` (about 600 KB, WebP). If they cannot load (for example via `file://`), simple procedural discs are used instead.
- **NASA EPIC sequence (Earth).** `epic.js` loads the latest published day of EPIC natural-color images (about 12 frames, roughly 1h48m apart) and plays them in the Earth inspector, either as the original disk photos or re-projected onto the 3D globe. It is labeled as real NASA EPIC images with the capture date and time in UTC, and is not live.
- **How the projection works.** Each frame's metadata gives the centroid latitude/longitude (the point directly below DSCOVR). The disk is located in the photo, the view is treated as orthographic from that point, and every map pixel on the visible side is looked up in the photo and blended over the NASA Blue Marble base map, fading toward the limb. Areas EPIC did not see keep the base map.
- **Image access.** epic.gsfc.nasa.gov serves images without CORS headers, so the page cannot read their pixels directly. `tools/bake_epic.py` keeps a resized same-origin copy of the latest day in `data/epic/`, refreshed every 6 hours by `.github/workflows/epic-cache.yml`. If that copy is older than the newest EPIC day, the page falls back to api.nasa.gov (`DEMO_KEY`, up to 6 frames), then to the original photos without projection. If EPIC cannot be reached, the panel says so and shows the static base map.

### Texture credits

- Earth (3D view): day map NASA Blue Marble (NASA Visible Earth / Earth Observatory, NASA GSFC); night map NASA Black Marble 2016 (NASA Earth Observatory, Joshua Stevens, Suomi NPP VIIRS data from Miguel Román, NASA GSFC). Public domain, resized to 1k/2k WebP. No NASA endorsement implied.
- Stars: Yale Bright Star Catalogue, 5th rev. ed. (Hoffleit & Warren 1991), NASA ADC / CDS VizieR V/50; catalogue facts, treated as public domain.
- Plate boundaries: Bird, P. (2003) G3 4(3) 1027; GeoJSON by Hugo Ahlenius, Nordpil; ODC-BY 1.0.
- Libraries: three.js r187 (MIT, `v4/THREE_LICENSE.txt`), Astronomy Engine 2.1.19 (MIT, `vendor/astronomy-engine-2.1.19/LICENSE`). Test-only (not shipped): Playwright (Apache-2.0), iwer (MIT).

- Earth: NASA Visible Earth "Blue Marble" (NASA Goddard / Reto Stöckli), public domain.
- **Flare chances today** (Live signals, or `#flares`): `flare-odds.js` reads `data/flare/forecast.json` (this site's experimental forecast beside NOAA's, every sunspot group's own chance marked on today's SDO photo, the next two days, and what then happened) and `data/flare/record.json` (how both did on every day since 2020). NOAA publishes C, M and X separately; the card adds them up to "that size or bigger" so that both forecasts mean the same. `tools/bake_flare.py` writes one row a day through `.github/workflows/flare-forecast.yml` and never changes a forecast it has written; the job asks every hour and after each photo refresh, because GitHub starts scheduled jobs late, and until today's row exists the card shows what the last forecast said about today. Rows marked `after` were worked out late or once the day was over, from what was known before it. On the Loops look, a real one-day SDO clip plays in place of the still; circles follow the groups as the Sun turns; a flare lights up only when NOAA reported a location or region. Magnetic map and Sunspots stay as photos.
- `tools/flare_model.py` (the forecast; numpy only) and `tools/flare_train.py` (fetching the archives, training, testing): two steps of logistic regression, first each sunspot group, then the whole Sun, learned from NOAA's daily sunspot reports, X-ray background and flare lists, 1996 to October 2026. Flares listed before December 2019 are put on today's scale (NOAA used to list them at 0.7 of their size). Tested on 2,383 days since 2020, each year with a version that had seen only earlier years, the squared error is lower than NOAA's by 30% for C flares, 11% for M and 8% for X, or by 26%, 6% and 8% when it may use only what NOAA had when it issued its forecast at 22:00 UTC. NOAA's whole-Sun C chance is not archived, so its past ones are combined from its forecasts for each group. These are results on archives; the live comparison starts with the first daily run. `tests/flare_check.py` checks the daily job, including a spotless Sun. It is statistics, not a simulation, and nobody checks it by hand: use NOAA SWPC for real warnings.
- **The Sun's own fireworks** (Live signals, or `#fireworks`): `storm.js` replays 4 July 2026. The film (`v4/video/sun_storm_day.mp4`), the names on the Sun and the GOES X-ray chart share one clock: `v4/video/sun_storm.json` holds the time of every still, the flares NOAA listed and the X-rays every two minutes. Rebuild with `tools/bake_sunvideo.py 2026-07-04 0193 --flares 0131 --name storm`. What both forecasts said that morning is `replay` in `data/flare/record.json` (`tools/flare_train.py`), from a version that had not seen 2026.
- Sun footage in `v4/video/` (`sun_0304.mp4`, `sun_0171.mp4`, `sun_storm.mp4`, `sun_storm_day.mp4`; dates in `sun.json`): courtesy of NASA/SDO and the AIA, EVE, and HMI science teams, public domain. Rebuild with `tools/bake_sunvideo.py`.
- Phone-sized daily clip for Flare chances: `data/sunclip/` (about 397 KB for the 24 December 2026 fallback). `tools/bake_sunclip.py` rebuilds it from NASA/SDO 2048 px AIA 171 Å stills, scaled down for a phone. The clock uses each still’s own time, the same lookup as the fireworks replay, and the published clip starts after the one-second loop fade. After merge, `.github/workflows/sunclip.yml` publishes each new day to the `footage` branch so `main` does not store a new video commit every day. The card loads the clip only when it is near the screen, shows the photo first, and keeps the latest available day with its true date if a fresh bake is missing. In-between frames are smoothed; the credit says so.
- 3D Sun: the default surface is the same NASA/SDO AIA 171 Å footage used in the VR "Above the Sun" view, shown on the side facing the camera and labelled as the Earth-facing view. The limb shows the off-limb loops in that footage, then gold helmet streamers and polar plumes that fade into space. The fallback, when the clip cannot play, is the drawn shader. A small daily clip is used until the Sun is close; the sharper VR clip loads then. Reduced motion shows a still frame. In the Sun observatory the chosen NASA SDO photo is still projected onto the model. The Sun picture listed next is used by the small 2D globe.
- Sun, Mercury, Venus (atmosphere), Moon, Mars, Jupiter, Saturn and ring, Uranus, Neptune: [Solar System Scope](https://www.solarsystemscope.com/textures/), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), based on NASA data. Resized to WebP.
- EPIC imagery: NASA EPIC team / NOAA DSCOVR, public domain.
