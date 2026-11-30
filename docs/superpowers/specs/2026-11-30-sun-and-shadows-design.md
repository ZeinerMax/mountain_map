# Sun & shadows + real sunrise/sunset at a spot — design
Date: 2026-11-30 · Status: awaiting approval

## Intent
Plan bivouacs (where and when the first/last sun is, best sunrise/sunset) and see how sun and shadow move over the terrain for a chosen date and time. The user also mentioned winter/avalanche use but is undecided: out of scope for now.

## Goals / non-goals
- Goals: (1) date + time slider (+ play) that moves the sun, shades terrain and casts terrain shadows; (2) click a spot → real first/last sun behind the terrain skyline, textbook sunrise/sunset, hours of direct sun, sunrise/sunset directions, and a skyline chart with the sun's path.
- Non-goals: time-zone lookup by location, sun along a route (dropped by the user), avalanche/slope layers.
- Anti-goal: making the map slow by default — shadows are off until switched on.

## Approaches
1. Sun & shadows: **Cesium built-ins (chosen)** — `globe.enableLighting`, `viewer.shadows`, `terrainShadows`, clock time. A custom shading shader was rejected (weeks of work, worse result).
2. Spot sun: **terrain horizon computed in the browser (chosen)** — sample terrain heights around the spot, build the skyline, follow the sun through the day. Rejected: reading shadows from the 3D view (camera dependent, unreliable); external horizon services (none free with an API).

## Design
- **UI** (`index.html`, new "Sun" section): checkbox "Show sun & shadows"; date input (default today); time slider 00:00–24:00 in 5 min steps with the time and zone name shown (browser time zone, e.g. "14:35 CET"); ▶ play/pause (a day in ~20 s); "Pick spot" button. Below: spot results + skyline chart canvas.
- **`src/sun.ts`** (Cesium side): sets `viewer.clock.currentTime` from date+slider, `shouldAnimate = false`. When on: `enableLighting`, `shadows = true`, `terrainShadows = ENABLED`, shadow map ~4096 px, soft, `maximumDistance` ~20 km (tuned by eye); Topo overlay opacity lowered while on and restored when off (satellite photos keep their baked-in shadows: mention in hint). When off: everything back to today's look.
- **`src/sunCalc.ts`** (pure, unit-tested): sun azimuth/altitude for a time and place (NOAA/Meeus simplified formulas, with atmospheric refraction); textbook sunrise/sunset.
- **`src/horizon.ts`**: `skyline(lon, lat)` — heights sampled every 2° of azimuth out to 30 km, coarser terrain level with distance (near ≤3 km fine, far coarse) to keep tile loads to a few hundred; elevation angle includes Earth curvature and refraction (k = 0.13); observer 1.7 m above ground. Pure part `horizonAngles(...)` and `sunIntervals(skyline, sunPath)` unit-tested.
- **Results**: first sun / last sun (with skyline), textbook sunrise / sunset, total hours of direct sun, sunrise/sunset azimuth as compass direction. Handles: sun never clears the skyline ("no direct sun this day"), and sun disappearing behind a peak midday (several sun intervals listed). Recomputed when the date changes (skyline cached per spot).
- **Skyline chart** (canvas, styled like the elevation profile): x = azimuth (E → S → W, extends to the day's sunrise/sunset azimuths), y = elevation angle; skyline filled; the day's sun path with hour ticks; dot for the slider's current time; hovering shows azimuth/angle.
- **Map**: marker at the picked spot; picking does not interfere with route drawing (only active after "Pick spot").

## Builder's calls (correct me if wrong)
- Time zone = the browser's; shown on screen.
- Shadows off by default (performance); spot calculation works with shadows on or off.
- 2° azimuth / 30 km radius / 1-minute sun steps; may be tuned if it is too slow or too coarse.

## Testing
Unit tests: sun altitude at solar noon on the solstices (90° − lat ∓ 23.44°), equinox sunrise azimuth ≈ 90°, textbook sunrise/sunset within ±3 min of published values, curvature drop over 30 km, sun-interval logic with synthetic skylines (flat, wall to the east, peak at noon, never clears). Browser check: toggle, slider, play, pick spot near Chamonix (results + chart), date change, 0 CSP violations. Update README + notes. Deploy only when asked (push to main deploys).
