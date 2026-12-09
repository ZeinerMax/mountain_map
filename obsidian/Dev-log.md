# Dev log
Back: [[Mountain-map-index]]

## 2026-11-16
- One autonomous Claude Code run built the first version (terrain + overlay, routes, GPX, hut search, compass, info bar). Terminal closed by accident; work resumed from the files on disk.
- **Problem:** production build copied Cesium files to `dist/cesium/node_modules/...`. **Fix:** `rename: { stripBase: 4 }` in `vite.config.ts`.
- README, `CLAUDE.md` and these notes written.
- MapTiler key was pasted as a full URL into the committed template `.env.example`. Moved to git-ignored `.env`, kept only the key, blanked the template.
- **Problem:** imagery layers had no tiling scheme (Cesium defaults to geographic, tiles are Web Mercator). **Fix:** `WebMercatorTilingScheme`, 512 px tile size.
- Committed and pushed; deployed to Vercel (https://mountain-map.vercel.app); keys set as production env vars.

## 2026-11-17
- **Global search bar** added. First version: Photon for peaks/huts, Waymarked Trails for routes, Overpass for route geometry.
- Photon timed out all day, so a **local index** was built instead (`scripts/build-index.mjs`). One world query times out on Overpass, so it works in 1 degree tiles. The first run crashed on tile 45 and lost everything; the script now caches per tile, splits failing tiles and writes even when some patches fail.
- Index finished 2026-11-18: 108,191 places in the Alps (88,458 peaks, 4,483 alpine huts, 2,148 bivouacs, 13,102 shelters), 6.5 MB, about 2.4 MB gzipped. About 12 hours, mostly Overpass being slow.

## 2026-11-18
- Browser testing with headless Edge driven by Playwright. Found: ß not matched (Großglockner), huts crowded out by 88,000 peaks (now 6 peaks + 6 huts), route joining made the Tour du Mont Blanc 299 km (now follows the relation's member order: 182 km vs ~170 official).
- **Coordinate search:** paste `47.0386353N, 13.0670286E` (also decimal, DMS, N/E first) and press Enter for a pin and fly-to.
- **Fly-to bug:** camera targeted sea level so it ended up inside high peaks. Now samples terrain height first and stops 250 m away (about a 20 m scale bar).
- **Speed:** index preloaded at start-up, local results without debounce; routes debounced 250 ms.
- **Steadier rendering:** Detail selector (Low/Medium/High), bigger tile cache. Measured over 40 small moves: High 35 tile requests, Medium 15, Low 14.
- Commits: `de15d40` (local index), `2c2d8fe` (coordinates, fly-to; deployed), `98953a8` (detail selector; pushed, **not yet deployed**).

## 2026-11-19
- **Security pass.** `npm audit`: 0 vulnerabilities. Every place where OSM, search or GPX text reaches the page was checked: escaped or set as plain text. New `vercel.json` with Content-Security-Policy, X-Frame-Options, nosniff, Referrer-Policy, Permissions-Policy, HSTS; `npm run preview` serves the same headers.
- **Problem:** with a strict CSP the map did not start at all. **Cause:** Knockout (bundled inside Cesium) runs `eval("this")` at load and builds its UI bindings from strings. **Fix:** allow `'unsafe-eval'` only; scripts from other sites and injected scripts stay blocked.
- **Route loading rewritten.** Waymarked Trails `/api/v1/details/relation/{id}` (thought to have no geometry) returns the whole route tree with geometry in 30-300 ms, main line and alternatives (`appendices`) separated. New `src/wmt.ts`; Overpass is now only the fallback. TMB: 162 km / 9,938 m (was 182 km / ~14,000 m with variants).
- **Problem:** Stubaier Höhenweg had a 14.6 km straight jump. **Cause:** WMT marks it `linear: "no"` and lists a 1.2 km middle piece last. **Fix:** for unsorted routes, order stretches by nearest ends.
- **Ascent** was not changed: the inflated figure came from the variants, not from the formula.
- **Bug found by browser test:** Shift+click insert never worked (Cesium sends Shift-clicks only to actions registered with the SHIFT modifier). Fixed.
- **New:** undo (button + Ctrl+Z, 30 steps), GPX waypoints (import, markers, export, saved with the route), validation of saved routes (corrupt storage no longer breaks start-up), visible warning when the browser storage is full, coordinates rounded on save (~40% smaller), 30 MB GPX limit, favicon.
- **Bundle:** Cesium split into its own chunk (4.2 MB); the app chunk is 40 KB, so updates do not re-download Cesium (`/assets` cached as immutable).
- **Tests added:** Vitest unit tests (25) and live Waymarked Trails tests (4); browser UI test with 21 checks (scratch script, not in the repo).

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
- **Problem:** in first person you could still move away: the per-frame hold only corrected the height, route undo (Ctrl+Z) switched camera inputs back on, search/hut/route-zoom/compass buttons flew or orbited the camera away, and drags with Shift/Ctrl/Alt held never reached the look-around handler (Cesium only delivers modified events to actions registered with that modifier).
- **Fix:** every frame the camera is pinned to the spot at eye height; any other flight is cancelled and camera inputs are forced off, only heading and pitch survive. Drag and wheel are registered for every modifier. Undo only switches camera inputs back on when it ends a route-point drag. Commit `814cc49`.
- **Check:** unit tests pass; not browser-tested.
- **Side effect:** clicking a search result or hut while standing does nothing; press Esc first.

### 2026-12-02 (later): calmer UI
- **Why:** the single side panel showed every control of every feature at once (layers, routes, sun, huts with long hints).
- **New layout:** a slim tool rail (Map, Routes, Sun, Bivy, Huts) opens one drawer at a time, remembered in localStorage; on phones it becomes a bottom tab bar with a sheet. Routes show only the actions that apply right now (disabled buttons are hidden); the long route hint only shows while drawing or editing. Checkboxes became switches, copy is plainer, the compass shows a bearing ("NW 315°", tilt in its tooltip).
- **Look:** granite glass panels, one accent (trail-blaze red), a red-white-red waymark stripe beside the active tool. Barlow + Barlow Semi Condensed from `@fontsource` (self-hosted, so the CSP `font-src 'self'` covers it).
- **Kept:** every element id the code uses. Canvas charts read `--fg`, `--fg2`, `--accent`, `--accent-fill`, `--grid`; `--fg2` must stay 6-digit hex because the skyline chart appends an alpha.
- **Check:** screenshots (headless Chrome, production build) at 1440 px light/dark and 390 px. Found and fixed: search icon behind the input, credits hidden behind the phone tab bar. Commit `df69d91`.
- **Fixed 2026-12-06:** on phones an open drawer partly covered the credit bar. Sheets now sit above the credits (`--credits-bottom`, `--sheet-bottom` in `style.css`); the credits block measured 51 px tall at 360-390 px, no overlap at either width.

### 2026-12-03: Bivy tool (rate a spot for a night out)
- **New:** "Bivy" tool rates the picked spot for a bivouac without a tent: Ground, Wind cover, Sunset and sunrise, each with a 4-step meter, the measured value and a one-line explanation. Shares "Pick spot" with the Sun tool (one picking state, `data-pick-spot` buttons) and has its own "Stand here". `src/bivouac.ts` (pure scoring), `src/bivyPanel.ts` (panel); `sun.ts` now keeps the raw terrain rays and a fine ring of samples and publishes the spot via `onSpot()`.
- **Terrain resolution (measured):** sampling the MapTiler mesh at 1 m steps at four Alpine sites showed a vertex every ~3-10 m on rough ground and ~20 m on smooth ground. So slope is measured over a ~20 m patch; body-scale unevenness (boulders, small steps, hollows) is not measurable, and the panel says so.
- **Ground:** least-squares plane through samples within 10 m (16 directions at 5 and 10 m), rated on the whole degrees shown: <=5 Good, <=10 Okay, <=20 Poor, above Bad. Warns about a drop within 20 m (>=30° and 15° steeper than the patch). No source gives a sleeping angle in degrees: limits are a judgement from accessible tent pads (max 2 %, ~1°), state guides (2-5 %), bivouac guides (flat ground is the top criterion) and the user's own calibration (10° alright, 40° unsleepable).
- **Wind cover:** Winstral's maximum upwind slope (Sx) per 2° direction from the terrain within 300 m, seen 0.5 m above the ground; sheltered when >= 5°. Rating by sheltered share: >=75 % Good, 50 Okay, 25 Poor. `assessWind(shelter, weights)` takes per-direction weights so a wind simulator/forecast can plug in later; today all directions count the same.
- **Sunset and sunrise:** skyline height towards the flat-horizon sunset/sunrise azimuth (<=1° Good, 3 Okay, 8 Poor, above or no sun Bad) plus the minutes lost (or gained on a high spot) against a flat horizon; overall = average rounded half up, so one great end gives Okay. Uses the Sun tool's date.
- **Bugs found in the live check:** a summit (skyline below 0°) was described as losing sun instead of gaining it; a boundary slope of 10.000001° rated Poor while showing "10°".
- **Check (3 Dec, live terrain):** Eiger summit: 25° Bad, wind 11 % Bad, sun Good. Lauterbrunnen valley side: 11° Poor, wind 37 % Poor, sun Bad (gone at 13:08). Kleine Scheidegg: 13° Poor, 46 % Poor, sun Bad. 15 new unit tests (64 total). Commit `0b741b2`.
- **Known:** in wide valleys the walls are often beyond 300 m, so the floor reads as exposed (true for cross winds, harsh along the valley); the planned wind simulator should handle this.

### 2026-12-07: smoother rendering, "Stand here" keeps what it loaded
- **Stand here reloading (cause measured):** Cesium frees out-of-view tiles once the cache passes `globe.tileCacheSize` (1000). A full turn at eye level needs ~800 tiles at Medium but ~2060 at High (1280x800), so at High everything behind you was freed. Measured (headless Chrome, live tiles, Kleine Scheidegg, 360° in 30° steps twice): second turn re-downloaded **1050** tiles before, **0** after. **Fix:** while standing the cache limit is 4000 (2500 on devices reporting <= 4 GB RAM), restored to 1000 on exit (cache trimmed to ~270-320 tiles). Trade-off: a High-detail panorama holds ~500 imagery textures (up to ~1.4 MB GPU each) while standing.
- **Render on demand** (`src/renderOnDemand.ts`): Cesium redrew the whole scene every animation frame even when nothing moved. Now `requestRenderMode` with triggers Cesium does not provide itself (checked in its source): entity added/removed/changed (+1 s tail for asynchronously built clamped lines), data sources still building (`clockViewModel.canAnimate` false), any page input. Measured: idle frames in 2.5 s 0 (before: continuous); opacity slider, Sun slider, a route added from code all still render; route line shown.
- **Scale bar:** trailing update added, otherwise the last camera move could leave it stale now that frames stop.
- **Sun time step** (what Play does every 70 ms): skyline chart caches the day's sun path (was 144 sun/skyline evaluations per redraw) and skips drawing while hidden; the 3D sun ball and its 40 ray dots are moved in place instead of re-created. Measured median 3.47 -> **1.64 ms** JS per step (7x100 steps).
- **Smaller:** compass touches the DOM only when its values change (was every frame); profile hover marker reused instead of re-created per mouse move (0.63 -> 0.55 ms per move).
- **Bug found while writing:** updating a point's position by writing into its own position object is ignored by Cesium's setter (same reference); fixed before shipping by using a new vector.
- **Checked, not changed:** "Stand here" lock still holds (0 m horizontal drift after a fake flyTo). Pre-existing, identical in the old build: while finer tiles load the eye follows coarse terrain (e.g. 2223 m before settling at 2084 m, true ground 2082 m); the entry flight reported -25 km camera height mid-flight in headless (not investigated).
- **Tests:** 8 new (6 render-on-demand with a fake viewer, 2 stand cache size); 72 pass.
- **Not verified:** frame rate/smoothness on a real GPU (headless software rendering only measures frames and JS time).

### 2026-12-09: review, CI, tests
- **Stricter compiler:** `noUnusedLocals`, `noUnusedParameters`, `noFallthroughCasesInSwitch` in `tsconfig.json`; the only finding was an unused type in `search.ts`.
- **Bug: route profile sampling.** `densify()` promised ~1200 samples but added at least one per vertex: a 160 km route with a vertex every 4 m gave 40,000 samples and terrain lookups. Now samples at even steps along the line, always ending on the last vertex. (Vertex elevations for GPX export are still sampled per vertex, on purpose.)
- **CI:** `.github/workflows/ci.yml` (Node 24): `npm ci`, type check, `npm test`, `vite build` on push to `main` and pull requests. No keys needed. Badge in the README.
- **New tests:** `tests/geo.test.ts` (9: distances, densify incl. the 40,000-vertex case, ascent/descent hysteresis, km format), `tests/poi.test.ts` (8: accent folding, ranking, peak/hut limits, OSM ids, load once + retry). 89 unit tests total.

## Lessons
- Public OSM-related servers are unreliable: always cache, retry, fall back, and show errors.
- Test in a real browser: several bugs only appeared there.
- Write long-running job output incrementally.

Next: [[Status-and-next-steps]]
