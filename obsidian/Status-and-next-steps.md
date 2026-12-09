# Status and next steps
Back: [[Mountain-map-index]]
Updated: 2026-12-03

## What works (browser-tested 2026-11-19 in headless Edge, production build with the production security headers)
- 3D terrain, satellite base, Tracestrack Topo overlay with opacity and toggle; Detail selector.
- Search bar: peaks, huts, bivouacs, shelters (local Alps index), routes (Waymarked Trails), coordinates.
- Route loading: Waymarked Trails route details, 2.5-6.5 s including elevation (was 75-105 s via Overpass). Main line only, alternatives excluded. Overpass is the fallback.
  - Tour du Mont Blanc 162 km, ↗ 9,938 m (official ~170 km / ~10,000 m). West Highland Way 153 km (official 154).
- Routes: draw/edit/delete, Shift+click insert (was broken, fixed), undo (button + Ctrl+Z, 30 steps), GPX import/export incl. waypoints, saved in localStorage. 21 automated UI checks pass.
- Snap to trails (added and deployed 2026-11-30, commit `b059eef`): drawing follows trails via BRouter; "Snap to trails" checkbox for off-trail stretches; Edit mode re-routes changed stretches. Browser test 22/22 against the production build.
- Sun panel (added and deployed 2026-11-30, commit `d5c4de4`): date/time slider, sun lighting + terrain shadows, real first/last sun + skyline chart for a picked spot, 3D sun-path dome. Browser test 13/13.
- Routes list (2026-12-01, commit `78bdcac`): clicking a route name flies to a tilted view of the whole route; zoom-to-route samples terrain first so the camera is never underground.
- "Stand here" first-person view from a picked spot with sun and shadows (2026-12-02): drag to look, wheel to zoom, Esc back; time slider, play and First/Last sun buttons in the view. Browser test 13/14 (see [[Dev-log]]).
- "Stand here" locks you in place (2026-12-02, commit `814cc49`): only looking around, whatever key is held. Unit-tested only.
- Calmer UI (2026-12-02, commit `df69d91`): tool rail with one drawer at a time, bottom tab bar on phones, Barlow type, single red accent. Checked in screenshots (1440 px light/dark, 390 px).
- Bivy tool (2026-12-03, commit `0b741b2`): rates a picked spot for a night out without a tent: Ground (slope), Wind cover (terrain shelter), Sunset and sunrise. Checked on live terrain at three spots; 15 unit tests.
- Smoother rendering and "Stand here" keeps what it loaded (2026-12-07): second full turn at High detail 1050 -> 0 tile downloads; scene renders only on change; Sun time step 3.47 -> 1.64 ms. Measured headless; not yet felt on real hardware.
- Compass, tilt, cursor coordinates/elevation/slope, scale bar.
- Security headers (CSP etc.) in `vercel.json`; 0 CSP violations; `npm audit`: 0 vulnerabilities.
- Unit tests: `npm test` (89), live API tests: `npm run test:live` (6). CI (GitHub Actions) runs type check, unit tests and build on every push to `main`; first run green 2026-12-09.

## Deployment state
- Live (https://mountain-map.vercel.app) is at commit `ea87383` (deployed 2026-11-19 with `vercel deploy --prod`). Verified on the live site: security headers present, 0 CSP violations, all tiles 200, Tour du Mont Blanc loads in ~6 s, 21/21 UI checks pass.

## Known issues
- Walker's Haute Route is 204 km because the OSM relation itself is that long (Waymarked Trails says 209 km); official ~180 km.
- Small gaps (0.3-1 km) inside some OSM routes are bridged with straight lines.
- Search index covers only the Alps (lat 43.5-48.3, lon 4.8-17.0). Unnamed huts missing.
- CSP must allow `'unsafe-eval'`: Knockout (bundled in Cesium's widgets) evaluates strings at start-up. Everything else is strict.
- Tracestrack usage terms unread.
- Snap to trails depends on the single public BRouter server (fair-use terms unread). If it is down, stretches are drawn straight and marked.
- Sun: time zone is the browser's (wrong local times when looking at other continents); satellite photos have baked-in shadows; terrain shadows have some blocky edges. Winter/avalanche use (sun warming slopes, slope steepness) discussed but not decided.
- Snapped stretches cannot be switched to straight after drawing (delete the click and redraw).
- Stand here: search results, hut clicks etc. do nothing while standing (the lock cancels their flights); Esc first.
- Stand here: while finer tiles load, the eye follows the coarse rendered ground (seen 140 m too high for ~10 s in headless). Holds up to ~500 imagery textures at High detail (GPU memory).
- Render on demand: anything new that changes the scene outside entities/camera/clock must call `scene.requestRender()`, or it shows only on the next interaction.
- Bivy: slope is averaged over ~20 m (terrain mesh resolution), body-scale unevenness is invisible; wind cover uses terrain within 300 m only, so wide valley floors read as exposed; all wind directions weighted equally until a wind simulator exists. Rating limits are judgement calls (see [[Data-sources]]).

## TODO (decisions needed from the user in bold)
1. Done 2026-11-19: both API keys restricted (see [[Data-sources]] for the Tracestrack format); 2FA on Vercel enabled by the user.
2. More regions for the index (edit `REGIONS` in `scripts/build-index.mjs` and `src/poi.ts`), then rebuild (hours).
3. Optional: let the user pick a route's alternatives (Waymarked Trails lists them as `appendices`).
4. Judge the 250 m fly-to distance and Detail default on real hardware.
5. Wind simulator for the Bivy tool: feed per-direction weights into `assessWind(shelter, weights)` in `src/bivouac.ts` (the panel needs no change). **Which wind data source?**
6. Browser-test the "Stand here" lock and the new UI on real hardware; check the live deployment picked up commits `814cc49`, `df69d91`, `0b741b2`.

Related: [[Dev-log]], [[Data-sources]], [[How-to-run-and-deploy]]
