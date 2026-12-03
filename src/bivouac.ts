import { elevationAngle, horizonAt, sunIntervals, type Skyline } from './horizon';
import { sunPosition, sunTimes } from './sunCalc';

/*
 * Bivouac rating for a picked spot: ground slope, wind cover, sunset/sunrise. Pure functions; the terrain
 * sampling lives in sun.ts (shared with "Pick spot"), the panel in bivyPanel.ts.
 *
 * Terrain limits (measured 2026-12-03 on the MapTiler quantized-mesh terrain at four Alpine sites, 1 m steps):
 * the mesh has a vertex every ~3-10 m on rough ground and ~20 m on smooth ground. So slope is measured over a
 * ~20 m patch; boulders, small ledges and hollows at body scale are invisible to it.
 */

export type Rating = 'good' | 'okay' | 'poor' | 'bad';
export const RATING_SCORE: Record<Rating, number> = { good: 3, okay: 2, poor: 1, bad: 0 };
const fromScore = (s: number): Rating => (['bad', 'poor', 'okay', 'good'] as const)[Math.max(0, Math.min(3, Math.round(s)))];

const COMPASS8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export const compass8 = (az: number) => COMPASS8[Math.round((((az % 360) + 360) % 360) / 45) % 8];
const deg = (r: number) => (r * 180) / Math.PI;

/* ---------- slope ---------- */

/**
 * Slope limits in degrees, upper bound of each class. Judgement calls, anchored on:
 * - accessible tent pads are built to max 2 % (~1°), state guides allow 2-5 % (~3°): truly flat;
 * - bivouac guides call flat ground the number one criterion, a slight slope becomes a problem over a night;
 * - user's own calibration: ~10° is still alright, 40° is unsleepable.
 * Above 20° you slide off a mat in a bivy bag unless you build a platform or ledge.
 */
export const SLOPE_LIMITS = { good: 5, okay: 10, poor: 20 } as const;

export function rateSlope(slopeDeg: number): Rating {
  return slopeDeg <= SLOPE_LIMITS.good ? 'good' : slopeDeg <= SLOPE_LIMITS.okay ? 'okay' : slopeDeg <= SLOPE_LIMITS.poor ? 'poor' : 'bad';
}

/** A terrain height `d` metres from the spot towards azimuth `az` (degrees). */
export interface NearSample { az: number; d: number; h: number }

/** Least-squares plane through the samples (plus the spot itself at d = 0). Slope in degrees, downhill azimuth. */
export function fitPlane(ground: number, near: NearSample[]): { slope: number; downhillAz: number } {
  const pts = [{ x: 0, y: 0, h: ground }, ...near.map((s) => {
    const a = (s.az * Math.PI) / 180;
    return { x: s.d * Math.sin(a), y: s.d * Math.cos(a), h: s.h }; // x east, y north
  })];
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n, mh = pts.reduce((s, p) => s + p.h, 0) / n;
  let sxx = 0, syy = 0, sxy = 0, sxh = 0, syh = 0;
  for (const p of pts) {
    const x = p.x - mx, y = p.y - my, h = p.h - mh;
    sxx += x * x; syy += y * y; sxy += x * y; sxh += x * h; syh += y * h;
  }
  const det = sxx * syy - sxy * sxy;
  if (Math.abs(det) < 1e-9) return { slope: 0, downhillAz: 0 };
  const gx = (sxh * syy - syh * sxy) / det, gy = (syh * sxx - sxh * sxy) / det; // dh/dx (east), dh/dy (north)
  const slope = deg(Math.atan(Math.hypot(gx, gy)));
  const downhillAz = (deg(Math.atan2(-gx, -gy)) + 360) % 360;
  return { slope, downhillAz };
}

export interface SlopeResult {
  rating: Rating;
  slope: number;          // degrees, over the patch
  downhillAz: number;     // degrees
  dropOff?: { az: number; slope: number }; // markedly steeper ground right next to the spot (cliff edge, gully)
}

/** Slope of the patch (samples up to `patchM`) plus a warning when the ground within `edgeM` falls away steeply. */
export function assessSlope(ground: number, near: NearSample[], patchM = 10, edgeM = 20): SlopeResult {
  const { slope, downhillAz } = fitPlane(ground, near.filter((s) => s.d <= patchM));
  let worst: { az: number; slope: number } | undefined;
  for (const s of near) {
    if (s.d > edgeM) continue;
    const down = deg(Math.atan((ground - s.h) / s.d)); // positive = ground falls away towards s
    if (!worst || down > worst.slope) worst = { az: s.az, slope: down };
  }
  const dropOff = worst && worst.slope >= 30 && worst.slope >= slope + 15 ? worst : undefined;
  // Rate the whole degrees the panel shows, so "10°" never reads as Poor.
  return { rating: rateSlope(Math.round(slope)), slope, downhillAz, dropOff };
}

/* ---------- wind ---------- */

/**
 * Terrain shelter per direction: Winstral's maximum upwind slope Sx (Winstral & Marks 2002), the highest
 * elevation angle of the terrain within `maxDist` metres, seen from just above the ground (lying person).
 * Positive = terrain rises above you on that side (sheltered), negative = ground falls away (exposed).
 */
export interface Ray { az: number; samples: { d: number; h: number }[] }
export function shelterAngles(rays: Ray[], ground: number, maxDist = 300, lieH = 0.5): { az: number; sx: number }[] {
  return rays
    .map((r) => {
      const close = r.samples.filter((s) => s.d <= maxDist);
      return { az: r.az, sx: close.length ? Math.max(...close.map((s) => elevationAngle(s.d, s.h - ground - lieH))) : NaN };
    })
    .filter((r) => Number.isFinite(r.sx))
    .sort((a, b) => a.az - b.az);
}

/** A direction counts as sheltered when terrain within 300 m rises at least this many degrees above you. */
export const SHELTER_DEG = 5;

/**
 * How much each wind direction matters, 0..1 by azimuth the wind comes FROM. Today: all equal. A wind simulator
 * or forecast can pass its own weights to assessWind later without touching the panel.
 */
export type WindWeights = (az: number) => number;
export const ALL_DIRECTIONS: WindWeights = () => 1;

export interface WindResult {
  rating: Rating;
  sheltered: number;  // 0..1, weighted share of directions with terrain cover
  openTo: string[];   // compass sectors that are mostly exposed, e.g. ['W', 'NW']
  weighted: boolean;  // false while all directions count the same
}

export function assessWind(shelter: { az: number; sx: number }[], weights: WindWeights = ALL_DIRECTIONS): WindResult {
  let tot = 0, cov = 0;
  const sectors = new Map<string, { n: number; open: number }>();
  for (const { az, sx } of shelter) {
    const w = weights(az);
    tot += w;
    if (sx >= SHELTER_DEG) cov += w;
    const k = compass8(az), s = sectors.get(k) ?? { n: 0, open: 0 };
    s.n++; if (sx < SHELTER_DEG) s.open++;
    sectors.set(k, s);
  }
  const sheltered = tot > 0 ? cov / tot : 0;
  const rating: Rating = sheltered >= 0.75 ? 'good' : sheltered >= 0.5 ? 'okay' : sheltered >= 0.25 ? 'poor' : 'bad';
  const openTo = COMPASS8.filter((k) => { const s = sectors.get(k); return !!s && s.open / s.n > 0.5; });
  return { rating, sheltered, openTo, weighted: weights !== ALL_DIRECTIONS };
}

/* ---------- sunset / sunrise ---------- */

/**
 * How high the skyline stands where the sun rises or sets. Low = you watch the sun go down into the horizon
 * with the colours; high = it disappears behind a ridge long before sunset. Degrees, upper bound per class.
 */
export const HORIZON_LIMITS = { good: 1, okay: 3, poor: 8 } as const;
export function rateHorizon(angle: number): Rating {
  return angle <= HORIZON_LIMITS.good ? 'good' : angle <= HORIZON_LIMITS.okay ? 'okay' : angle <= HORIZON_LIMITS.poor ? 'poor' : 'bad';
}

export interface SunEnd {
  rating: Rating;
  horizon: number;   // skyline angle towards the rising/setting sun, degrees
  az: number;        // azimuth of sunrise/sunset on a flat horizon
  sunAt?: Date;      // first/last direct sun at the spot
  textbook: Date;    // sunrise/sunset on a flat horizon
  lostMin?: number;  // minutes of sun lost to the terrain vs the flat horizon (negative = gained)
}
export interface SunResult { rating: Rating; evening: SunEnd; morning: SunEnd }

/** Undefined when the sun does not rise or set that day (polar day/night). */
export function assessSun(sky: Skyline, day: Date, lat: number, lon: number): SunResult | undefined {
  const tb = sunTimes(day, lat, lon);
  if (!tb.rise || !tb.set) return undefined;
  const iv = sunIntervals(sky, day, lat, lon);
  const end = (textbook: Date, sunAt: Date | undefined, evening: boolean): SunEnd => {
    const az = sunPosition(textbook, lat, lon).azimuth;
    const horizon = horizonAt(sky, az);
    // Positive = sun lost to the terrain. Negative = more sun than on a flat horizon (high spot, skyline below 0°).
    const lostMin = sunAt ? Math.round(((evening ? 1 : -1) * (textbook.getTime() - sunAt.getTime())) / 60000) : undefined;
    return { rating: sunAt ? rateHorizon(horizon) : 'bad', horizon, az, sunAt, textbook, lostMin };
  };
  const morning = end(tb.rise, iv[0]?.start, false);
  const evening = end(tb.set, iv[iv.length - 1]?.end, true);
  // One great end makes a spot worth it: average, rounded half up.
  return { rating: fromScore((RATING_SCORE[evening.rating] + RATING_SCORE[morning.rating]) / 2 + 1e-9), evening, morning };
}
