# Snap to Trails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Drawn routes follow OSM trails between clicks (BRouter), with a toggle for straight off-trail stretches.

**Architecture:** Pure leg logic (concat/split/merge/validate) lives in `routeData.ts` and is unit-tested; network in a new `src/router.ts`; `routes.ts` wires it into drawing, Edit mode, undo and rendering. `points` stays the full line so stats/profile/GPX are untouched.

**Tech Stack:** TypeScript, CesiumJS, Vite, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-30-snap-to-trails-design.md`

## Global Constraints
- BRouter URL in `config.ts`, `profile=hiking-mountain`, `format=geojson`, 15 s timeout; `https://brouter.de` in CSP `connect-src`.
- Routes without `anchors` behave exactly as today.
- No commit (project rule: do not commit unless asked).

## Review Focus
- BRouter down / 400 / 403 / timeout → leg drawn straight, `failed: true`, one message, drawing continues.
- Old localStorage data (no anchors) and corrupt anchors/legs (length mismatch) → load as plain route.
- Responses arriving after the user undid / moved the anchor again → ignored (version check per route).
- Finish / double-click while legs are loading → route saved with pending legs, which update it when they arrive.
- Double-click adds two clicks → second duplicate anchor dropped (as today), including its leg.

---

### Task 1: Leg model in `routeData.ts`
**Files:** Modify `src/routeData.ts`; Test `tests/routeData.test.ts`

**Interfaces — Produces:**
- `interface Leg { snap: boolean; failed?: boolean; points: Pt[] }`; `RouteData` gains `anchors?: Pt[]; legs?: Leg[]` (invariant `legs.length === anchors.length - 1`).
- `joinLegs(legs: Leg[]): Pt[]` — concat, dropping each leg's first point after the first leg.
- `straightLeg(a: Pt, b: Pt, snap: boolean): Leg` — `{snap, points:[a,b]}` (copies).
- `splitLeg(r: RouteData, legIdx: number, p: Pt): void` — insert anchor `p` after `anchors[legIdx]`, leg becomes two straight legs with the same `snap`.
- `removeAnchor(r: RouteData, i: number): number[]` — removes anchor, merges neighbour legs (mode of the earlier leg; first/last anchor just drops its leg); returns indices of legs needing re-route.
- `cloneRoute`/`serializeRoutes`/`sanitizeRoutes` carry anchors+legs; sanitize drops both when inconsistent.

- [ ] Tests: `joinLegs` of `[[A,B,C],[C,D]]` → `[A,B,C,D]`; `splitLeg` count + snap; `removeAnchor` middle → merged leg mode of earlier one, returns `[i-1]`; end anchor → returns `[]`; sanitize keeps valid anchors/legs, drops on length mismatch but keeps `points`; clone deep-copies legs.
- [ ] Run `npx vitest run tests/routeData.test.ts` → FAIL; implement; → PASS.

### Task 2: `src/router.ts` + config + CSP
**Files:** Create `src/router.ts`; modify `src/config.ts`, `vercel.json`; Test `tests/router.test.ts`, `tests/router.live.test.ts`, `package.json` `test:live` script.

**Interfaces — Produces:** `routeLeg(a: Pt, b: Pt, signal?: AbortSignal): Promise<Pt[]>` — returns BRouter's `[lon,lat,ele]` coords as Pt, then prepends/appends `a`/`b` only if >1 m away so the line touches the anchors. Throws `Error` on non-200/timeout. Cache: Map keyed by coords rounded to 5 decimals, max 200 entries. `parseBrouter(json: unknown): Pt[]` exported for tests.
- [ ] Unit test `parseBrouter` with a fixture FeatureCollection → Pts with ele; throws on missing geometry.
- [ ] Live test: Les Houches (6.7975,45.8907) → Col de Voza (6.7563,45.8800): 4–6 km, >50 pts.
- [ ] `BROUTER_URL = 'https://brouter.de/brouter'` (VERIFIED 2026-11-30 spike); add host to CSP.

### Task 3: Drawing with snap + toggle (`routes.ts`, `index.html`, `style.css`)
**Interfaces — Consumes:** Task 1 + 2.
- [ ] Toggle `<label><input type="checkbox" id="snapToggle" checked> Snap to trails</label>` in Routes row; persisted in localStorage key `mountain_map.snap.v1` (try/catch).
- [ ] Draft gets `anchors: [], legs: []`; click pushes anchor; if ≥2 anchors push `straightLeg(prev, p, snap)`, then `requestLeg(route, legIdx)`.
- [ ] `requestLeg(r, i)`: per-leg token `${anchor[i]}|${anchor[i+1]}|${snap}`; skip if `!snap`; on reply, if leg i still has the same anchors, set `points`, rebuild `r.points = joinLegs`, `stats=undefined`, refresh line, save if r is saved, recompute stats if selected; on failure set `failed=true`, show message in `#routeHint`-adjacent status.
- [ ] Undo while drawing removes last anchor + leg; double-click drops duplicate anchor + leg.
- [ ] Rendering: straight legs (`!snap || failed`) get an extra dashed overlay polyline (id `route:<id>:o<i>`); picking strips the suffix.

### Task 4: Edit mode on anchored routes
- [ ] Handles: `r.anchors ?? r.points`. Drag moves anchor; preview makes neighbour legs straight; on release `requestLeg` for both neighbours.
- [ ] Shift+click on anchored route: nearest leg by vertex distance → `splitLeg` → request both halves. Right-click: `removeAnchor` (keep ≥2 anchors) → request returned legs.
- [ ] Each action one `snapshot()`.

### Task 5: Verify + docs
- [ ] `npm test`, `npm run test:live`, `npm run build` all pass.
- [ ] Browser check (preview build): draw 3 snapped clicks near Chamonix, toggle off, 1 straight click, finish; drag anchor; undo; reload page → route intact; export GPX.
- [ ] Update `README.md`, `CLAUDE.md` structure line, `obsidian/` + `notes/Mountain map` (Dev-log, Data-sources: BRouter verified, Status).
