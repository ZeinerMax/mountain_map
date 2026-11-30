# Snap to trails — design
Date: 2026-11-30 · Status: awaiting approval

## Intent
While drawing a route, the line between two clicks follows real trails (like Komoot / Mapy.cz) instead of a straight line. Mountain routes often leave the trail (glacier, scramble, pathless ridge), so the user can switch snapping off for those stretches.

## Goals / non-goals
- Goal: click-to-click routing along OSM trails while drawing; per-stretch on/off toggle; editing a snapped route re-routes only what changed.
- Non-goal: turn-by-turn directions, choosing between alternative routes, offline routing, picking a routing profile in the UI.
- Anti-goal: the map becoming unusable when the routing server is down — drawing must always still work (straight-line fallback).

## Approaches considered
1. **BRouter public server (chosen).** Free, no key, `hiking-mountain` profile understands SAC scale, returns GeoJSON with elevation. Spike 2026-11-30: CORS `*`, 0.2–0.4 s for 5–23 km, clear 400/403 errors when no route. Risk: single volunteer-run server with fair use.
2. OpenRouteService foot-hiking: more reliable SLA but another public key and coarser mountain handling.
3. In-browser routing over Overpass data: no new service but Overpass is the app's least reliable dependency, heavy data, much more code. Rejected.

## Design
- **Data model** (`routeData.ts`): a route keeps `points` (the full line — stats, profile, GPX, rendering unchanged) and gains optional `anchors: Pt[]` (the user's clicks) and `legs: { snap: boolean; failed?: boolean; points: Pt[] }[]` (leg *i* joins anchor *i* to *i+1*). `points` is rebuilt by concatenating legs. Routes without anchors (old saves, GPX imports, Waymarked Trails routes) behave exactly as today. `cloneRoute`, `serializeRoutes`, `sanitizeRoutes` extended; inconsistent anchors/legs are dropped (route falls back to plain points).
- **Router module** (`src/router.ts`): `routeLeg(a, b): Promise<Pt[]>` calling BRouter (`profile=hiking-mountain`, `format=geojson`), 15 s timeout, small in-memory cache keyed by rounded coordinates. URL in `config.ts`; `https://brouter.de` added to CSP `connect-src` in `vercel.json`.
- **Toggle**: "Snap to trails" checkbox/button next to Draw; default on; remembered in localStorage. It sets the mode of each *new* leg, so it can be flipped mid-route.
- **Drawing**: each click adds an anchor; the new leg is shown immediately as a dashed straight line, replaced by the trail when BRouter answers. On failure the leg stays straight, is marked `failed`, styled differently, and a short message says "No trail found — drawn straight". Double-click / Finish works while legs are still loading (finish waits for them). Right-click / undo removes the last anchor and its leg.
- **Edit mode on anchored routes**: handles only on anchors (not on every dense point). Drag an anchor → straight preview while dragging, on release re-route the two neighbouring legs (each in its own mode). Shift+click inserts an anchor in the nearest leg, splitting it into two legs with the same mode. Right-click deletes an anchor; the merged leg takes the mode of the leg before it and is re-routed. One undo step per action.
- **Stats/profile**: unchanged — computed from `points` with terrain sampling as now.

## Builder's calls (my decisions, correct me if wrong)
- Merged leg after deleting an anchor takes the earlier leg's mode.
- No per-leg toggle after drawing in this version (change it by deleting and redrawing the anchor).
- Fair use: one request per leg change, cached; no requests while dragging.

## Testing
Unit tests for leg split/merge/concat and `sanitizeRoutes` with anchors; live test (`npm run test:live`) for one BRouter request; browser check of draw → toggle → edit → undo → GPX export → reload. Update README + Obsidian notes afterwards. No commit unless asked.
