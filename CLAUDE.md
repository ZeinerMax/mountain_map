# CLAUDE.md
3D hiking map: CesiumJS + Vite + TS. MapTiler terrain, Tracestrack Topo overlay. See README.md for details.

## Commands
- `npm install`, `npm run dev` (localhost:5173), `npm run build` (tsc + vite), `npm run preview` (serves dist/ with the production headers from vercel.json)
- `npm test` (Vitest unit tests), `npm run test:live` (real Waymarked Trails + BRouter APIs)
- Keys in `.env` (copy `.env.example`): `VITE_MAPTILER_KEY`, `VITE_TRACESTRACK_KEY`. Never commit `.env`.

## Structure
`src/`: base.ts (import first), config.ts, map.ts, routes.ts, routeData.ts, router.ts (BRouter, snap to trails), sun.ts + sunCalc.ts + horizon.ts + skylineChart.ts + sunDome.ts + firstPerson.ts (Sun panel), bivouac.ts + bivyPanel.ts (Bivy panel), renderOnDemand.ts (scene renders only on change: call `scene.requestRender()` after scene changes that are not entity/camera/clock), profile.ts, geo.ts, gpx.ts, huts.ts, hud.ts, search.ts, wmt.ts, poi.ts, coords.ts, overpass.ts, style.css; `index.html` holds all UI markup (tool rail `#rail` + one drawer `#panel` with `.pane#pane-<tool>`; keep element ids, the TS looks them up by id). `vercel.json`: security headers (new external hosts must be added to the CSP `connect-src`/`img-src`).

## Conventions
- No hard-coded keys; all URLs in config.ts. Mark unverified facts with `ASSUMPTION`/`PARTLY VERIFIED` comments.
- Cesium static files: copied to `/cesium` in build (vite.config.ts, `stripBase: 4`), served from node_modules in dev.
- Update README.md + obsidian/ notes after significant changes. Do not commit unless asked.

## Search index
`node scripts/build-index.mjs alps` rebuilds `public/data/poi-alps.json` (hours; resumable via `.cache/`). Add regions in the script AND `REGIONS` in `src/poi.ts`.
