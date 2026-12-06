# Architecture
Back: [[Mountain-map-index]]

## Stack (decision)
CesiumJS + Vite + TypeScript, no UI framework. Reason: Cesium loads quantized-mesh terrain and imagery layers natively; Vite is light. All UI markup lives in `index.html`, styling in `src/style.css`.

## UI layout (2026-12-02)
Tool rail on the left (`#rail`, buttons `.tool[data-tool]`) opens one drawer at a time (`#panel` > `.pane#pane-<tool>`); `main.ts` wires it and remembers the open tool. Phones: rail = bottom tab bar, drawer = sheet. Fonts: Barlow via `@fontsource` (imported in `main.ts`). Colour tokens in `style.css`; canvas charts read `--fg`, `--fg2` (keep 6-digit hex), `--accent`, `--accent-fill`, `--grid`.

## Files (`src/`)
| File | Role |
|---|---|
| `base.ts` | sets `CESIUM_BASE_URL`, must be imported first |
| `config.ts` | env keys, tile/terrain/Overpass URLs |
| `map.ts` | Viewer, terrain, satellite base, Topo overlay, credits; `pickGround`, `flyToPlace` (terrain-aware fly-to, `FLY_RANGE_M` = 250), `terrainHeight`, detail presets (`DETAIL_LEVELS`) |
| `routes.ts` | draw/edit/delete routes, undo, waypoint markers, stats, GPX import/export UI, localStorage; list click selects + flies there (`zoomTo`, terrain-aware); `addRoute()` used by search |
| `sun.ts` | Sun panel: date/time -> Cesium clock, lighting + terrain shadows, Pick spot (skyline sampled every 2 deg to 30 km, terrain level 14/12/10 by distance, plus a fine ring at 5/10/20 m); keeps raw rays + ring and publishes the spot via `onSpot()`; all `[data-pick-spot]` buttons share one picking state |
| `bivouac.ts` | pure: bivouac ratings - slope (plane fit, limits 5/10/20 deg), wind cover (Winstral Sx within 300 m, pluggable per-direction weights), sunset/sunrise (skyline height towards the sun, minutes lost/gained) |
| `bivyPanel.ts` | Bivy panel: renders the three ratings for the picked spot |
| `sunCalc.ts`, `horizon.ts` | pure: sun position (NOAA), textbook sunrise/sunset; skyline angles with curvature + refraction, periods of direct sun |
| `sunDome.ts` | 3D sun path: 'dome' around the spot when looking down (always on top, ray to spot) or 'sky' arc 30 km out from the camera when pitch > -30 deg (depth-tested, ridges hide it) |
| `skylineChart.ts` | canvas chart: skyline + sun path + slider time |
| `router.ts` | BRouter client for snap to trails: `routeLeg(a, b)`, 15 s timeout, in-memory cache |
| `firstPerson.ts` | "Stand here": eye-level camera at the picked spot, look-around controls (any modifier held), camera pinned to the spot every frame (other flights cancelled, camera inputs off); `facing()` start direction |
| `routeData.ts` | route/waypoint/leg types (`anchors` + `legs` for drawn routes, `points` always the full line), leg split/merge/join, validation of saved data (`sanitizeRoutes`), compact serialisation, deep clone for undo |
| `wmt.ts` | Waymarked Trails route details -> main line (alternatives skipped, unsorted stretches reordered) |
| `profile.ts` | elevation profile canvas with hover marker |
| `geo.ts`, `gpx.ts` | haversine, ascent/descent (10 m hysteresis), GPX parse/build incl. waypoints |
| `huts.ts` | view-based hut search (Overpass) + marker/details panel; `show()` used by search |
| `search.ts` | search bar: coordinates, local index, routes (Waymarked Trails); route line via `wmt.ts`, Overpass fallback |
| `poi.ts` | loads/searches `public/data/poi-alps.json` (accent-insensitive, handles ß/ø) |
| `coords.ts` | coordinate parser (decimal, hemisphere letters, DMS) |
| `overpass.ts` | shared Overpass client with fallback servers |
| `hud.ts` | compass (bearing, e.g. "NW 315°") + tilt, cursor coords/elevation/slope, scale bar |
| `renderOnDemand.ts` | Cesium `requestRenderMode` + the render triggers Cesium lacks (entity changes with a 1 s tail, data sources building, page input); returns `kick()` |
| `scripts/build-index.mjs` | builds the search index from Overpass in 1 degree tiles |

Other: `vercel.json` (security + cache headers, also served by `npm run preview`), `tests/` (Vitest).

## Build gotcha
`vite-plugin-static-copy` needs `rename: { stripBase: 4 }`, otherwise Cesium files land in `dist/cesium/node_modules/...` and the built app cannot find them.
Cesium is split into its own chunk (`build.rolldownOptions.output.codeSplitting`).
The CSP needs `'unsafe-eval'` because of Knockout inside Cesium (see [[Dev-log]] 2026-11-19).

## Rendering
`globe.maximumScreenSpaceError` set by the Detail selector (Low 8 / Medium 4 default / High 2) and `tileCacheSize = 1000` so the map stops re-sharpening while moving (4000 while standing, see `STAND_TILE_CACHE` in `firstPerson.ts`). The scene renders on demand (`renderOnDemand.ts`): code that changes the scene without an entity or camera change must call `scene.requestRender()`. See [[Dev-log]].

See [[Data-sources]] for where data comes from.
