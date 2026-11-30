import type { Pt } from './geo';

/** A named point from a GPX <wpt> (hut, water, pass...). Stored with the route it was imported with. */
export interface Waypoint { lat: number; lon: number; ele?: number; name: string; desc?: string }
/**
 * One stretch between two user clicks (anchors). `snap`: follow trails (BRouter) or straight line.
 * `failed`: snapping was asked for but no trail was found, so the stretch is straight.
 */
export interface Leg { snap: boolean; failed?: boolean; points: Pt[] }
/**
 * `points` is always the full line (stats, profile, GPX, rendering use it). Drawn routes also keep the clicks
 * (`anchors`) and the stretches between them (`legs`, legs.length === anchors.length - 1); routes from GPX or
 * search have neither and are edited point by point.
 */
export interface RouteData { id: string; name: string; points: Pt[]; waypoints?: Waypoint[]; anchors?: Pt[]; legs?: Leg[] }

export const uid = () => Math.random().toString(36).slice(2, 10);

const cleanPts = (a: any[]): Pt[] => a
  .filter(okLatLon)
  .map((p: any) => ({ lat: p.lat, lon: p.lon, ...(Number.isFinite(p.ele) ? { ele: p.ele } : {}) }));

/** Anchors + legs from storage, or nothing when they do not fit together (the route then keeps its plain line). */
function cleanLegs(r: any): { anchors: Pt[]; legs: Leg[] } | {} {
  if (!Array.isArray(r.anchors) || !Array.isArray(r.legs)) return {};
  const anchors = cleanPts(r.anchors);
  if (anchors.length !== r.anchors.length || anchors.length < 2 || r.legs.length !== anchors.length - 1) return {};
  const legs: Leg[] = [];
  for (const l of r.legs) {
    if (!l || typeof l !== 'object' || !Array.isArray(l.points)) return {};
    const points = cleanPts(l.points);
    if (points.length < 2 || points.length !== l.points.length) return {};
    legs.push({ snap: l.snap === true, ...(l.failed === true ? { failed: true } : {}), points });
  }
  return { anchors, legs };
}

const okLatLon = (p: any) =>
  p && Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;

const cp = (p: Pt): Pt => ({ ...p });

export const cloneRoute = <T extends RouteData>(r: T): RouteData => ({
  id: r.id, name: r.name, points: r.points.map(cp),
  ...(r.waypoints?.length ? { waypoints: r.waypoints.map((w) => ({ ...w })) } : {}),
  ...(r.anchors && r.legs ? {
    anchors: r.anchors.map(cp),
    legs: r.legs.map((l) => ({ snap: l.snap, ...(l.failed ? { failed: true } : {}), points: l.points.map(cp) })),
  } : {}),
});

/** The full line of a route made of legs: each leg starts where the previous one ends, so drop that joint. */
export function joinLegs(legs: Leg[]): Pt[] {
  return legs.flatMap((l, i) => (i === 0 ? l.points : l.points.slice(1)));
}
export const straightLeg = (a: Pt, b: Pt, snap: boolean): Leg => ({ snap, points: [cp(a), cp(b)] });

/** Insert anchor `p` into leg `legIdx`; the leg becomes two straight legs (same mode) waiting to be routed. */
export function splitLeg(r: RouteData, legIdx: number, p: Pt): void {
  if (!r.anchors || !r.legs) return;
  const snap = r.legs[legIdx].snap;
  r.anchors.splice(legIdx + 1, 0, cp(p));
  r.legs.splice(legIdx, 1, straightLeg(r.anchors[legIdx], p, snap), straightLeg(p, r.anchors[legIdx + 2], snap));
}

/**
 * Remove anchor `i`. A middle anchor merges its two legs into one straight leg with the mode of the earlier leg;
 * an end anchor just drops its leg. Returns the indices of legs that must be routed again.
 */
export function removeAnchor(r: RouteData, i: number): number[] {
  if (!r.anchors || !r.legs) return [];
  const last = r.anchors.length - 1;
  r.anchors.splice(i, 1);
  if (i === 0) { r.legs.shift(); return []; }
  if (i === last) { r.legs.pop(); return []; }
  r.legs.splice(i - 1, 2, straightLeg(r.anchors[i - 1], r.anchors[i], r.legs[i - 1].snap));
  return [i - 1];
}

/** JSON for localStorage. Coordinates rounded to 6 decimals (~0.1 m) and elevations to 0.1 m: about 40% smaller. */
export function serializeRoutes(routes: RouteData[]): string {
  return JSON.stringify(routes.map(cloneRoute), (k, v) =>
    typeof v === 'number' && (k === 'lat' || k === 'lon') ? Math.round(v * 1e6) / 1e6
      : typeof v === 'number' && k === 'ele' ? Math.round(v * 10) / 10 : v);
}

/** Keep only well-formed routes from untrusted storage (a corrupt entry must not break the app on every start). */
export function sanitizeRoutes(data: unknown): RouteData[] {
  if (!Array.isArray(data)) return [];
  const out: RouteData[] = [];
  const ids = new Set<string>();
  for (const r of data) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.points)) continue;
    const points = cleanPts(r.points);
    if (points.length < 2) continue;
    const waypoints: Waypoint[] = (Array.isArray(r.waypoints) ? r.waypoints : [])
      .filter((w: any) => okLatLon(w) && typeof w.name === 'string')
      .map((w: any) => ({
        lat: w.lat, lon: w.lon, name: w.name,
        ...(Number.isFinite(w.ele) ? { ele: w.ele } : {}), ...(typeof w.desc === 'string' ? { desc: w.desc } : {}),
      }));
    let id = typeof r.id === 'string' && r.id ? r.id : uid();
    while (ids.has(id)) id = uid(); // duplicate ids would make select/delete hit the wrong route
    ids.add(id);
    out.push({
      id, name: typeof r.name === 'string' && r.name.trim() ? r.name : 'Route', points,
      ...(waypoints.length ? { waypoints } : {}),
      ...cleanLegs(r),
    });
  }
  return out;
}
