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

## Lessons
- Public OSM-related servers are unreliable: always cache, retry, fall back, and show errors.
- Test in a real browser: several bugs only appeared there.
- Write long-running job output incrementally.

Next: [[Status-and-next-steps]]
