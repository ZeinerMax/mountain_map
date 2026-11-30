# Sun & Shadows Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Date/time-driven sun lighting and terrain shadows, plus real first/last sun and a skyline chart for a picked spot.

**Architecture:** Pure math in `src/sunCalc.ts` (sun position, textbook rise/set) and `src/horizon.ts` (skyline angles, sun intervals), unit-tested. Cesium wiring + UI in `src/sun.ts`; chart in `src/skylineChart.ts`. Markup in `index.html`.

**Tech Stack:** TypeScript, CesiumJS, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-sun-and-shadows-design.md`

## Global Constraints
- Browser time zone, shown on screen. Shadows off by default. No new external hosts.
- 2° azimuth, 30 km radius, 1-minute sun steps, observer +1.7 m, refraction k = 0.13.
- Commit only when asked; pushing to main deploys.

## Review Focus
- Spot with no direct sun all day → "No direct sun this day", chart still drawn.
- Sun behind a peak at midday → several intervals, hours summed.
- Spot picked where terrain tiles fail to load → message, no crash.
- Date input cleared/invalid → keep previous date.
- Toggling shadows off restores overlay opacity the user had set (not a hard-coded value).

---

### Task 1: `src/sunCalc.ts`
**Produces:** `sunPosition(date: Date, lat: number, lon: number): { azimuth: number; altitude: number }` (degrees; azimuth from north clockwise; altitude geometric, no refraction); `refraction(altDeg: number): number` (degrees, Bennett); `sunTimes(day: Date, lat, lon): { rise?: Date; set?: Date }` (textbook, altitude −0.833°, searched over the local calendar day of `day` in 1-min steps with linear interpolation).
- [ ] Tests `tests/sunCalc.test.ts`: solar-noon max altitude 2026-06-21 at lat 45.9 ≈ 90−45.9+23.44 (±0.3°) and 2026-12-21 ≈ 90−45.9−23.44 (±0.3°); 2026-03-20 sunrise azimuth at lat 0 within 89–91°; Chamonix (45.92, 6.87) 2026-06-21 rise 05:3x–05:4x CEST, set 21:1x–21:2x CEST (±10 min band, timezone-independent by comparing UTC: rise ≈ 03:38 UTC ±10 min, set ≈ 19:20 UTC ±10 min).
- [ ] RED → implement (NOAA formulas) → GREEN.

### Task 2: `src/horizon.ts` (pure part)
**Produces:** `elevationAngle(dist: number, dh: number): number` (degrees, curvature + refraction k 0.13: `atan((dh − d²(1−k)/(2R))/d)`); `buildSkyline(observerH: number, rays: { az: number; samples: { d: number; h: number }[] }[]): { az: number; angle: number }[]`; `horizonAt(sky, az): number` (linear interp, wraps 360); `sunIntervals(sky, day: Date, lat, lon, stepMin = 1): { start: Date; end: Date }[]` (sun altitude + refraction > horizonAt).
- [ ] Tests: `elevationAngle(30000, 0)` ≈ −0.118° (±0.01); flat skyline (angle 0) intervals ≈ textbook rise/set ±5 min; skyline 20° from az 60–120 delays sunrise in June; a 40° peak at az 170–190 splits the December day into 2 intervals; 60° everywhere → `[]`.
- [ ] RED → implement → GREEN.

### Task 3: Cesium sampling + UI + shadows (`src/sun.ts`, `src/skylineChart.ts`, `index.html`, `style.css`, `main.ts`)
- `sampleSkyline(viewer, lon, lat): Promise<Skyline>`: rays every 2°, distances 30 m…30 km geometric (~45 per ray); terrain level by distance (≤3 km: 14, ≤10 km: 12, else 10), `Cesium.sampleTerrain` per level; observer height via `sampleTerrainMostDetailed`.
- Sun section: `#sunToggle`, `#sunDate`, `#sunTime` (0–1435 step 5), `#sunTimeLabel`, `#sunPlay`, `#sunPick`, `#sunResult`, `<canvas id="skyline">`.
- Lighting on/off as spec; overlay alpha saved and restored; clock set from local date + minutes.
- Pick mode: crosshair cursor, next LEFT_CLICK on globe picks (routes ignore that click: RouteManager checks `window.__sunPicking`… → **use a shared flag export `isPicking()` from sun.ts imported by routes.ts**), marker entity, compute, render results + chart; recompute intervals on date change; chart dot follows slider.
- [ ] `npx tsc --noEmit` clean; `npm test` green; `npm run build` ok.

### Task 4: Verify + docs
- [ ] Browser check (preview build): toggle sets lighting/shadows, slider changes clock, play advances, pick spot near Chamonix gives results + chart pixels, date change updates, Draw not triggered by pick click, 0 CSP violations.
- [ ] README, CLAUDE.md structure, notes (both copies).
