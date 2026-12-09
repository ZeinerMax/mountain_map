# mountain_map

[![CI](https://github.com/ZeinerMax/mountain_map/actions/workflows/ci.yml/badge.svg)](https://github.com/ZeinerMax/mountain_map/actions/workflows/ci.yml)

**Live:** https://mountain-map.vercel.app · **Repo:** https://github.com/ZeinerMax/mountain_map

3D hiking/mountaineering map: MapTiler Terrain 3D (Cesium quantized mesh) + Tracestrack Topo overlay (OSM-based, tourist paths).

## What you can do
Each tool sits in the rail on the left and opens on its own (bottom tab bar on phones).
- **Search** (top bar): peaks, huts, bivouacs and shelters in the Alps, hiking routes worldwide, or coordinates.
- **Map:** satellite imagery, Topo map with trails and its strength, render detail.
- **Routes:** draw a route that follows trails (or straight off-trail), edit, undo, import/export GPX; distance, ascent/descent and an elevation profile.
- **Sun:** sun and terrain shadows for any date and time; pick a spot to get its real first and last sun behind the mountains.
- **Bivy:** pick a spot to rate it for a night out without a tent: how flat the ground is, how sheltered from wind, and how the sunset and sunrise look.
- **Stand here:** look around at eye level from the picked spot, with the sun moving through the day.
- **Huts:** find huts and bivouacs in the current view.

## Run
```
cp .env.example .env     # then fill in the keys (Windows: copy .env.example .env)
npm install
npm run dev              # http://localhost:5173
npm run build            # type-check + production build -> dist/
npm run preview          # serve dist/ with the production security headers
npm test                 # unit tests (Vitest), no keys or network needed
npm run test:live        # tests against the real Waymarked Trails and BRouter APIs
```
Every push to `main` runs the type check, the unit tests and a production build on GitHub Actions (`.github/workflows/ci.yml`).
Keys go in `.env` (git-ignored): `VITE_MAPTILER_KEY` (https://cloud.maptiler.com/account/keys/) and `VITE_TRACESTRACK_KEY` (Tracestrack console). `VITE_*` values end up in the client bundle: restrict keys by origin in the provider consoles. Without keys the app starts and shows a red banner.

## Stack (decision)
CesiumJS + Vite + TypeScript, no UI framework. Cesium natively loads quantized-mesh terrain and imagery layers; Vite is light and fast. Cesium static assets are copied to `/cesium` by `vite-plugin-static-copy` (`stripBase: 4` so they land in `dist/cesium/Workers` etc.); in dev they are served from `node_modules`.

## Architecture (`src/`)
| File | Role |
|---|---|
| `base.ts` | sets `CESIUM_BASE_URL` (imported first) |
| `config.ts` | env keys, tile/terrain/Overpass URLs |
| `map.ts` | Viewer, terrain, satellite base, Topo overlay, credits, `pickGround` |
| `routes.ts` | draw/edit/delete routes, snap to trails, undo (button + Ctrl+Z), GPX waypoint markers, stats, GPX import/export UI, localStorage |
| `sun.ts` | Sun panel: date/time slider -> Cesium clock, lighting + terrain shadows, "Pick spot" (terrain skyline sampling + fine ring for slope, shared with the Bivy panel via `onSpot()`), "Stand here" |
| `bivouac.ts`, `bivyPanel.ts` | Bivy panel: rates the picked spot for a night out without a tent (ground slope, wind cover, sunset/sunrise); scoring is pure and unit-tested |
| `firstPerson.ts` | first-person view at the picked spot (eye height, look-around controls, camera locked to the spot, `facing()`) |
| `sunCalc.ts`, `horizon.ts` | sun position + textbook sunrise/sunset; skyline angles (curvature, refraction) and periods of direct sun |
| `sunDome.ts` | 3D sun path: dome around the spot (looking down) or sky arc from the camera (looking towards the horizon) |
| `skylineChart.ts` | skyline chart with the day's sun path |
| `router.ts` | BRouter client for snap to trails (one request per stretch, 15 s timeout, in-memory cache) |
| `routeData.ts` | route/waypoint/leg types, leg split/merge/join, validation of saved routes, compact serialisation |
| `wmt.ts` | Waymarked Trails route details -> main line of a route (alternatives skipped) |
| `profile.ts` | elevation profile canvas with hover marker |
| `geo.ts`, `gpx.ts` | haversine/ascent/descent, GPX parse/build (tracks, routes, waypoints) |
| `huts.ts` | view-based Overpass hut/bivouac search, markers, details panel (also shows peaks/huts picked in the global search) |
| `search.ts` | global search bar: local index for peaks/huts/bivouacs + Waymarked Trails for routes; route line from Waymarked Trails (`wmt.ts`), Overpass fallback |
| `poi.ts` | loads and searches the local index `public/data/poi-alps.json` (accent-insensitive, ß/ø handled) |
| `scripts/build-index.mjs` | builds the index from Overpass in 1 degree tiles (resumable, cache in `.cache/`, splits failing tiles) |
| `overpass.ts` | shared Overpass client with fallback servers |
| `hud.ts` | compass + tilt, cursor coords/elevation/slope, scale bar |
| `renderOnDemand.ts` | renders only when something changes (Cesium request-render mode plus triggers for entity changes, background geometry and page input) |

Also: `vercel.json` (security headers incl. Content-Security-Policy, cache headers; also applied by `npm run preview`), `tests/` (Vitest).

## Data sources & status of verification
- **VERIFIED** (MapTiler Cesium docs): terrain `https://api.maptiler.com/tiles/terrain-quantized-mesh-v2/?key=KEY` via `CesiumTerrainProvider.fromUrl`; satellite `maps/satellite-v4/{z}/{x}/{y}.jpg?key=KEY`.
- **PARTLY VERIFIED**: Tracestrack `https://tile.tracestrack.com/topo__/{z}/{x}/{y}.png?key=KEY` (host answers 403 "Key is empty" without key). With a real key the URL returns 512 px PNG tiles in standard XYZ numbering (VERIFIED by request, 2026-11-16). Style name and max zoom 19 still come from secondary sources, not official docs. Tracestrack's usage/licence terms are **NOT verified** - check before public use.
- **VERIFIED** (OSM wiki): Overpass public instance is OK below ~10,000 queries / ~1 GB per day; we query only on button click for the current view. OSM data is ODbL, attribution shown.
- **VERIFIED** (requests, 2026-11-30): BRouter `https://brouter.de/brouter?lonlats=..&profile=hiking-mountain&format=geojson`, CORS `*`, 0.2-0.4 s; HTTP 400 when no trail is near a point. Single volunteer-run server: fair-use terms **not read in full**.
- **ASSUMPTION**: hut tags `tourism=alpine_hut|wilderness_hut`, `amenity=shelter`.
- Attribution shown in the Cesium credit bar: MapTiler, OpenStreetMap contributors, Tracestrack. MapTiler terms of use not re-read in detail.

## Feature status
| Feature | Status |
|---|---|
| 3D terrain + Topo overlay, opacity, toggle | implemented; **not tested with real keys** |
| Route draw/edit/delete, Shift+click insert, undo, distance, ascent/descent, profile | browser-tested 2026-11-19 (21 automated UI checks) |
| GPX import/export incl. waypoints, localStorage | browser-tested 2026-11-19 |
| Sun & shadows for a date/time; real first/last sun + skyline chart at a picked spot; 3D sun-path dome | browser-tested 2026-11-30 (13 automated checks) |
| Snap to trails (BRouter) with off-trail toggle, re-routing in Edit mode | browser-tested 2026-11-30 (22 automated checks) |
| "Stand here" first-person view, locked in place | view browser-tested 2026-12-02; lock (2026-12-02) unit-tested only |
| Tool rail UI (one drawer at a time, bottom tab bar on phones) | checked in screenshots 2026-12-02 (1440 px light/dark, 390 px) |
| Bivy rating: ground slope, wind cover, sunset/sunrise for a picked spot | checked on live terrain 2026-12-03 (3 spots), 15 unit tests |
| Route search + loading (Waymarked Trails, Overpass fallback) | browser-tested 2026-11-19: 2.5-6.5 s; TMB 162 km / ↗ 9,938 m |
| Hut search + markers + details (current view) | implemented; untested against live Overpass |
| Global search bar with suggestions (peaks, huts, bivouacs from local Alps index; routes worldwide) | implemented and browser-tested 2026-11-18 (16/17 automated checks; 1 failure was an Overpass timeout) |
| Compass, pitch/tilt | implemented; untested |
| Cursor coords/elevation/slope, scale | implemented; untested |

Verified by running: MapTiler terrain+satellite and Tracestrack tile requests return 200 with real keys; Web-Mercator tiling scheme set for both imagery layers (was missing). Not yet seen in a browser. Also: `npm run build` passes (tsc + vite); dev server serves index, `/src/main.ts` and Cesium workers/widgets with HTTP 200.

## Open issues / next steps
1. Wind data for the Bivy wind rating: per-direction weights plug into `assessWind(shelter, weights)` in `src/bivouac.ts`.
2. Try "Stand here" and the on-demand rendering on real hardware (measured only in headless Chrome so far).
3. Verify Tracestrack docs/terms and the exact style name.
4. More regions for the search index.
5. Optional: let users choose a route's alternatives (Waymarked Trails `appendices`).

Done: both API keys restricted to the Vercel domain and `localhost`, 2FA on Vercel (2026-11-19).

Notes for resuming: `obsidian/`, `CLAUDE.md`.

## Development log (all on 2026-11-16)

### How it was built
1. **Plan and scaffold.** One autonomous Claude Code run produced the Vite + TypeScript + CesiumJS project and all six feature areas (terrain + overlay, routes, GPX, hut search, compass, info bar). The terminal was then closed by accident, so the work was resumed in a new session by reading the files left on disk.
2. **Review and build check.** `npm run build` passed, but the output was wrong (see problem 1). Dev server was started and its static files requested to confirm they are served.
3. **Documentation.** README, `CLAUDE.md` and Obsidian notes in `obsidian/` were written so a later session can resume without re-analysis.
4. **Keys and live check.** MapTiler and Tracestrack keys were added to `.env` and tested with real requests (see problems 2-4).
5. **Publish.** Committed and pushed to GitHub, then deployed to Vercel with the keys set as production environment variables.

### What was difficult and how it was solved
| # | Problem | How it was found | Fix |
|---|---|---|---|
| 1 | Production build copied Cesium workers/assets to `dist/cesium/node_modules/cesium/Build/Cesium/...`, so the built app could not find them. | Listing `dist/` after the first build. | `rename: { stripBase: 4 }` in `vite.config.ts`, now `dist/cesium/Workers` etc. |
| 2 | MapTiler key in `.env.example` was actually the full terrain URL (`.../tiles.json?key=...`), and sat in the template that gets committed. API answered 403 "Invalid key". | Key length (92) did not match a real key; masked-pattern check of the value. | Moved to git-ignored `.env`, kept only the part after `key=`, blanked `.env.example`. Terrain and satellite then returned 200. |
| 3 | Imagery layers had no tiling scheme. Cesium's `UrlTemplateImageryProvider` defaults to a geographic scheme, but MapTiler/Tracestrack tiles are Web Mercator, so they would be misplaced. | Code review while testing the tile URLs. | `tilingScheme: new Cesium.WebMercatorTilingScheme()` on both layers. |
| 4 | Tracestrack tile size and style name were only assumed (docs site was not reachable). | Real tile request with the key. | Confirmed `topo__` URL returns 512 px PNG tiles in XYZ numbering; set `tileWidth/Height: 512`. Max zoom 19 and licence terms are still unverified. |
| 5 | Public Overpass server answered 502 "at capacity" (and 406 to a bare curl). | Test query. | Not a code bug: the app shows an error message and the user can retry; endpoint is configurable via `VITE_OVERPASS_URL`. |
| 6 | Vercel `env add` for `VITE_*` names refused interactive use and warned the value is public. | CLI output. | Added with `--type config --value ...`. Keys in a client-only app are public by design, so they must be restricted by origin in the provider consoles. |

### Key decisions
- CesiumJS + Vite, no UI framework: native quantized-mesh terrain and imagery layers, light bundler.
- Keys only through `VITE_*` env vars; `.env` is git-ignored; `.env.example` stays blank.
- Overlay is Tracestrack (needs its own key); OSM data for huts comes from Overpass (no key).
- Routes stored in browser `localStorage` (no backend).

### Deployment
- GitHub: `main` pushed 2026-11-16 (commit `2e5c4c4`).
- Vercel: `vercel deploy --prod` from the project folder, project `mountain-map`, alias https://mountain-map.vercel.app. The repo is not connected to Vercel, so pushes do not auto-deploy.
- TODO: restrict both API keys to the Vercel domain and `localhost`; enable 2FA on the Vercel account.

### 2026-11-17: global search bar
- **Goal:** search peaks, huts, bivouacs and routes across the whole world (not just the view), with suggestions while typing.
- **Sources (no keys):** Photon `photon.komoot.io` with `osm_tag` filters (natural:peak, tourism:alpine_hut, tourism:wilderness_hut, amenity:shelter) - verified by request; Waymarked Trails `hiking.waymarkedtrails.org/api/v1/list/search` for routes - verified by request, CORS open. Nominatim rejected: its policy forbids autocomplete. MapTiler geocoding also works with the existing key (not used; returns places/landforms, weaker for huts).
- **Difficult part - route geometry:** Waymarked Trails finds routes but has no simple geometry endpoint (`/geometry/geojson` returns 404). Solved with an Overpass query for the relation and its sub-relations (`rel(ID)->.a;rel(r.a)->.b;(way(r.a);way(r.b););out geom;`), then chaining the ways greedily into one line (`chainWays` in `search.ts`).
- **Difficult part - Overpass reliability:** the public server returned 502/504 and two fallback servers did not answer. `overpass.ts` tries the configured server, then `maps.mail.ru` (answered 200), then `private.coffee`.
- **Measured:** Walker's Haute Route (997 ways, 26,000 points) took ~35 s and 1.9 MB from Overpass. Long routes are slow to load.
- **Known limitation:** routes with alternative variants are chained into one line, so length can exceed the official one (this route: 292 km vs 209 km, with one 25 km straight jump between branches). A proper fix would draw each way as its own segment.
- **Untested:** typing/dropdown/keyboard behaviour and layout in a browser; Photon fair-use terms not read in full.

### 2026-11-18: local index, browser test, route fix
- **Photon dropped.** Its public server timed out on every request on 2026-11-17. Replaced by a local index `public/data/poi-alps.json` (108,191 named places: 88,458 peaks, 4,483 alpine huts, 2,148 bivouacs, 13,102 shelters; 6.5 MB, ~2.4 MB gzipped; built 2026-11-17/18, no tiles missing). Served as a static file by Vercel, searched in the browser, loaded on first search.
- **Difficult part - building the index.** One world-wide Overpass query times out, so `scripts/build-index.mjs` queries 1 degree tiles (78 for the Alps). The public servers returned 502/504 for hours; the first run crashed on tile 45 and lost everything because it only wrote at the end. Fixed: per-tile cache in `.cache/` (resume), automatic splitting into quarter tiles, skipped boxes listed in the file's `incomplete` field and retried on rerun. Total time about 12 hours of waiting, mostly Overpass.
- **Search limits.** Only the Alps (lat 43.5-48.3, lon 4.8-17.0). Unnamed huts are not indexed. Up to 6 peaks and 6 huts shown so huts are not crowded out. Index must be refreshed by rerunning the script (delete `.cache/` first for fresh data). Data is OSM, ODbL, attribution in the UI.
- **Browser test** (Playwright driving Edge, headless): typing, suggestions, Enter, details panel, route loading, layout on 1366 px and 390 px. Found and fixed: ß not matched (Großglockner), huts crowded out by peaks.
- **Route geometry fix.** Joining all sub-relations greedily made the Tour du Mont Blanc 299 km / 29,600 m ascent. Now uses the relation's own ways in member order and skips alternative/excursion roles. Result: TMB 182 km (official ~170), Walker's Haute Route 268 km (official ~209, variants remain). Load time 75-105 s, dominated by Overpass.
- **Ascent is approximate.** Terrain-sampled ascent is inflated (TMB ~14,000 m vs ~10,000 m commonly quoted); hysteresis threshold raised 3 m -> 10 m, only a small improvement. Do not treat as survey-grade.
- **Known issues.** Route loading fails when Overpass is down (message shown, retry). Desktop headless screenshots showed a black globe (software WebGL in the test browser), not checked on real hardware by me.

### 2026-11-18 (later): coordinates, fly-to fix, faster search
- **Coordinate search** (`src/coords.ts`): paste `47.0386353N, 13.0670286E`, `47.0386353, 13.0670286`, `N 47.0386 E 13.0670`, DMS `47°02'19.9"N 13°04'01.3"E`, or decimal-minutes; hemisphere letters (any order) decide lat/lon, otherwise lat, lon; south/west give negatives. A "Coordinates" suggestion appears at once; Enter drops a pin labelled with coordinates and terrain elevation and flies there. 24 parser cases tested (node) and 4 formats tested in the browser. Needs a decimal point, hemisphere letter or degree sign so plain numbers in names are not hijacked. Plain "lat, lon" with lat <= 90 is always read as lat, lon (a lon, lat order cannot be detected).
- **Fly-to bug fixed:** the old code looked at a point at sea level from 2.5 km, so at high peaks (Grossglockner 3798 m) the camera was inside the mountain. Now the real terrain height is sampled first (`flyToPlace` in `map.ts`) and the camera sits `FLY_RANGE_M = 250` m away at -35 deg pitch (measured: 150 m gave a ~10 m scale bar, 250 m gives roughly 20 m). Change the constant to taste.
- **Speed:** the index loads in the background at start-up (idle), local results and coordinates are computed on every keystroke without debounce (measured 200-330 ms from typing to suggestions in the headless test, including browser overhead); only the route lookup is debounced (250 ms). Route loading itself (75-105 s for long routes) is still limited by the public Overpass servers.
- **Fixes found by testing:** a pending route search could re-open the dropdown after choosing a result (now cancelled); Waymarked Trails returned loose fuzzy matches such as "Gross - Gross" for "Grossglockner" (now only routes containing all query words are shown).
- **Not tested:** feel of the 250 m distance on real hardware, other coordinate styles (e.g. "47 02 19 N"), route loading on the live site while Overpass was down.

### 2026-11-18 (later): steadier rendering
- **Problem:** Cesium re-picks tile detail on almost every camera move (`globe.maximumScreenSpaceError` default 2) and keeps only 100 tiles (`tileCacheSize`), so the map kept re-sharpening and re-loading while panning.
- **Change:** `Detail` selector in the Layers panel (Low = 8, Medium = 4 (default), High = 2, stored in localStorage), `tileCacheSize = 1000`, `preloadSiblings = false` (`src/map.ts`). Higher error value = detail changes only after larger zoom steps.
- **Measured** (headless browser, 40 identical small camera moves near Grossglockner, one run each so treat as indicative): High 113 tiles drawn / 35 tile requests / 15 render-set changes; Medium 58 / 15 / 14; Low 27 / 14 / 9.
- **Trade-off:** lower detail looks blurrier at a given zoom. Not judged by eye on real hardware.

### 2026-11-19: security, fast routes, undo, waypoints, tests
- **Security:** `npm audit` 0 vulnerabilities; every place where external text (OSM, search, GPX) reaches the page checked (escaped or plain text). `vercel.json` adds CSP, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS. **Difficult part:** with a strict CSP the map did not start; Knockout (inside Cesium's widgets) evaluates strings, so the CSP allows `'unsafe-eval'` (external and injected scripts stay blocked). Tested: 0 CSP violations in the production build.
- **Route loading:** Waymarked Trails `/api/v1/details/relation/{id}` does return geometry (a route tree with main line and `appendices`), in 30-300 ms. Now used first (`src/wmt.ts`), Overpass only as fallback. Load time incl. elevation 2.5-6.5 s (was 75-105 s). Tour du Mont Blanc 162 km / ↗ 9,938 m (official ~170 km / ~10,000 m): the inflated ascent came from the variants, not from the formula. Unsorted routes (WMT `linear: "no"`, e.g. Stubaier Höhenweg, which had a 14.6 km straight jump) are reordered by nearest ends.
- **Routes UI:** undo (30 steps; button and Ctrl+Z), GPX waypoints (import, labelled markers, export, saved with the route), Shift+click insert fixed (Cesium only delivers Shift-clicks to SHIFT-modifier actions; it never worked before), saved routes validated on load, warning when browser storage is full, coordinates rounded on save, 30 MB GPX limit.
- **Bundle:** Cesium in its own chunk; app chunk 40 KB; `/assets` cached as immutable.
- **Tests:** 25 unit tests, 4 live API tests, 21-check browser UI test (scratch script, not in the repo).

### 2026-11-30: snap to trails
- **New:** while drawing, the line between two clicks follows hiking trails (BRouter public server, `hiking-mountain` profile, `src/router.ts`). A "Snap to trails" checkbox (remembered) sets the mode of each new stretch, so off-trail parts (glacier, scramble) can be drawn straight in the same route.
- **Data model:** drawn routes keep the clicks (`anchors`) and the stretches between them (`legs`, each `snap` / `failed`); `points` is still the full line, so stats, profile and GPX are unchanged. Old routes, GPX imports and searched routes have no anchors and edit as before.
- **Edit mode on drawn routes:** handles only on the clicks; dragging re-routes the two neighbouring stretches on release (no requests while dragging); Shift+click splits a stretch; right-click deletes a click and the merged stretch keeps the earlier stretch's mode.
- **Failures:** server down / no trail near a click (BRouter HTTP 400, 403 outside its data, 15 s timeout) -> stretch drawn straight, dashed pink, message "No trail found". Off-trail stretches are dashed white.
- **Spike before building (2026-11-30):** BRouter answers with CORS `*`, 0.2-0.4 s for 5-23 km, 292 points with elevation for Les Houches -> Col de Voza. Its 403 "Please, retry later!" was the answer for a point outside its data, not rate limiting.
- **Bug found in self-review:** an elevation run still in flight could write heights onto the re-indexed points after a trail answer arrived; fixed by invalidating the run when a stretch changes.
- **Tests:** 34 unit tests (9 new), 6 live tests (2 new BRouter), browser test 22/22 checks against the production build (draw, toggle, undo, delete/drag/insert in Edit mode, server down, reload, GPX export, 0 CSP violations). Design and plan: `docs/superpowers/`.

### 2026-11-30: sun, shadows and real first/last sun
- **New "Sun" panel:** date + time slider (5 min, browser time zone shown) + play (a day in ~20 s) drive Cesium's clock; "Show sun & shadows" turns on terrain lighting and terrain-cast shadows (shadow map 4096 px, soft, 20 km range) and fades the Topo layer (user opacity restored when off). Off by default for speed.
- **"Pick spot":** real first/last sun behind the terrain skyline, textbook sunrise/sunset, hours of direct sun, sun periods when a peak hides the sun midday, sunrise/sunset directions, and a skyline chart (skyline + the day's sun path with hours + slider time). Purpose: planning bivouacs.
- **How:** `sunCalc.ts` (NOAA formulas), `horizon.ts` (skyline angle with Earth curvature and refraction k 0.13, sun periods at 1-minute steps, top of the sun disc), `sun.ts` samples terrain every 2 deg out to 30 km with coarser levels far away (14 / 12 / 10).
- **Measured (headless):** Chamonix town 21 Dec: first sun 12:21, last 15:59, 3 h 38 min (textbook 08:11-16:50). 21 Jun: 07:30-18:52, 11 h 22 min (textbook 05:42-21:26). First pick ~7 s while terrain tiles load, ~1 s after.
- **Test gotcha:** Cesium's `JulianDate` is TAI, 37 s ahead of UTC.
- **Known:** satellite photos keep their own baked-in shadows; Cesium terrain shadows show some hard, blocky edges.
- **Tests:** 12 new unit tests (sun position, solstice noon altitude, sunrise times, skyline, sun periods; also run in UTC and New York time zones), browser check 13/13.

### 2026-11-30 (later): 3D sun-path dome
- **New:** around the picked spot (or the centre of the view) the day's sun path is drawn as a 3D arc with hour labels, a glowing sun at the slider time and a ray to the spot (yellow = in sun, grey = hidden by terrain, from the same skyline as the chart). Size follows the zoom (a third of the camera distance, 400 m - 6 km). Cesium's own sun glows brighter while the panel is on. `src/sunDome.ts`.
- **Problem:** the arc and ray drawn as entity polylines sometimes never appeared (the ray never did); points and labels always did. **Fix:** arc, ray and horizon ring are dense dots in `PointPrimitiveCollection`s, drawn at once and always on top of the terrain.

### 2026-11-30 (later): sky arc for low camera angles
- **Problem:** from a low angle near the spot the dome folds onto itself (morning and afternoon halves overlap, the near side swings past the camera).
- **Fix:** when the camera looks less than 30 deg down, the sun path is drawn in the sky as seen from the camera, 30 km out in the real sun directions and depth-tested, so ridges in view hide the parts behind them (like PeakFinder). Looking down keeps the dome. A note in the Sun panel says which view is on.
- **Check:** 21 Dec, 12:00, from ~2600 m above Chamonix looking SSE: the arc rises over the ridge and disappears behind it; our sun ball sits exactly on Cesium's own rendered sun.
- **Gotcha:** `camera.moveEnd` does not fire for `setView`, so the dome/sky switch is also checked after each rendered frame.

### 2026-12-01: click a route to fly there
- **New:** clicking a route's name in the Routes list selects it and flies to a tilted (-45 deg) view of the whole route, keeping the current heading, at least 1.5 km away.
- **Fix:** zoom-to-route ignored terrain height, so short routes in high valleys put the camera underground (921 m in the Dolomites). `zoomTo` in `routes.ts` now samples terrain along the route first (also used by GPX import and search). Measured: camera ~1160 m above ground for the same route.

### 2026-12-02: "Stand here" first-person view
- **New:** after "Pick spot", the Sun panel's "👁 Stand here" button flies to the spot at eye height (2 m above the rendered ground), facing the sun at the slider time (sunrise direction at night, south in polar night). Sun & shadows switch on (and back off on exit if they were off); the sun path shows as the sky arc. Drag turns the head in place, wheel narrows the field of view (8-100 deg), arrow keys turn (Shift = 15 deg). Esc or "Back to map" flies back to the previous view. Search and side panel hide meanwhile; map clicks are ignored by route drawing. `src/firstPerson.ts`.
- **Problem found in testing:** on a steep spot finer terrain tiles arrived after the flight and the ground rose ~7 m above the camera. **Fix:** while standing, the eye is held 2 m above the ground rendered under it, every frame.
- **Tests:** 3 unit tests (`tests/firstPerson.test.ts`), browser check 13/14; the one miss (map drag right after Esc) passed in 3 separate runs and is a headless timing issue.
- **Known:** satellite photos look blurry at eye level; distant ridges and the skyline are the useful part.

### 2026-12-02 (later): time controls in "Stand here"
- **New:** a bar at the bottom of the first-person view with play, the time slider and the date/time (synced with the Sun panel), plus "First sun" / "Last sun" buttons: they jump to the real first/last sun at the spot (rounded into the sun period, e.g. 12:21 -> 12:25) and turn the view to the sun. The elevation profile is hidden meanwhile.
- **Check:** Chamonix town, 21 Dec: "First sun 12:21" shows the sun just clearing the ridge. Browser check 9/9.

### 2026-12-02 (later): "Stand here" locks you in place
- **Problem:** you could still move in first person: the per-frame hold only fixed the height, Ctrl+Z (route undo) re-enabled camera inputs, search/hut/route/compass buttons flew the camera away, and drags with Shift/Ctrl/Alt never reached the look-around handler.
- **Fix:** the camera is pinned to the spot every frame (other flights cancelled, inputs off); drag/wheel registered for every modifier; undo only re-enables inputs after a route-point drag. Unit tests pass; not browser-tested.

### 2026-12-02 (later): calmer UI
- **New:** tool rail (Map, Routes, Sun, Bivy, Huts) with one drawer at a time, bottom tab bar on phones; only applicable route actions shown; switches instead of checkboxes; plainer copy; compass shows a bearing. Granite glass panels, one trail-blaze red accent, Barlow type (self-hosted via `@fontsource`).
- **Check:** screenshots at 1440 px (light/dark) and 390 px. On phones an open drawer partly covered the credit bar; fixed 2026-12-06 (measured: no overlap at 360 and 390 px).

### 2026-12-03: Bivy tool
- **New:** rates the picked spot for a bivouac without a tent: **Ground** (plane-fit slope over ~20 m; <=5° Good, <=10° Okay, <=20° Poor, above Bad; drop-off warning), **Wind cover** (Winstral maximum upwind slope per direction within 300 m, sheltered when >= 5°; takes per-direction weights for a future wind simulator), **Sunset and sunrise** (skyline height towards the setting/rising sun and minutes of sun lost or gained).
- **Terrain resolution (measured):** the MapTiler mesh has a vertex every ~3-10 m on rough and ~20 m on smooth ground, so body-scale unevenness is not measurable; the panel says so.
- **Sources / judgement:** no source gives a sleeping angle in degrees; limits are anchored on accessible tent pads (max 2 %), state guides (2-5 %), bivouac guides (flat ground first) and the user's calibration (10° alright, 40° not). Details in `obsidian/Data-sources.md`.
- **Check (3 Dec, live terrain):** Eiger summit 25° Bad / wind 11 % Bad / sun Good; Lauterbrunnen valley side 11° Poor / 37 % Poor / sun Bad. Two text bugs found and fixed (summit gaining sun read as losing it; 10.000001° rated Poor while showing 10°).

### 2026-12-07: smoother rendering, "Stand here" keeps what it loaded
- **Stand here:** a full turn at High detail needs ~2060 tiles but Cesium kept only 1000, so everything behind you was freed and reloaded on each turn. The cache limit is now 4000 while standing (2500 on devices reporting <= 4 GB RAM) and back to 1000 on exit. Measured second full turn: **1050 -> 0** tile downloads.
- **Render on demand:** the scene was redrawn every frame even when idle; now only on change (0 frames while idle, all interactions still draw).
- **Sun time step** (Play): sun path in the skyline chart cached, 3D sun marker moved instead of re-created: **3.47 -> 1.64 ms** JS per step. Also fewer compass DOM writes, reused profile hover marker, trailing scale-bar update.
- Measured in headless Chrome with software rendering; frame rate on real GPUs not measured. 72 unit tests pass (8 new).
