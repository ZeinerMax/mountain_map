import { SUN_SEMIDIAMETER, localDayStart, refraction, sunPosition } from './sunCalc';

/*
 * Real first/last sun at a spot: the terrain skyline around it (elevation angle per azimuth) compared with the
 * sun's path for a day. Pure functions; terrain sampling lives in sun.ts.
 */

export type Skyline = { az: number; angle: number }[]; // sorted by azimuth, degrees
export interface SunInterval { start: Date; end: Date }

const R_EARTH = 6371000;
const K_REFRACTION = 0.13; // standard terrestrial refraction coefficient

/** Elevation angle (degrees) of terrain `dh` metres above the observer at distance `dist` (curvature + refraction). */
export function elevationAngle(dist: number, dh: number): number {
  const drop = (dist * dist * (1 - K_REFRACTION)) / (2 * R_EARTH);
  return (Math.atan((dh - drop) / dist) * 180) / Math.PI;
}

/** Highest elevation angle along each ray = the skyline. `observerH` is the eye height (ground + 1.7 m). */
export function buildSkyline(observerH: number, rays: { az: number; samples: { d: number; h: number }[] }[]): Skyline {
  return rays
    .map((r) => ({ az: r.az, angle: r.samples.reduce((m, s) => Math.max(m, elevationAngle(s.d, s.h - observerH)), -10) }))
    .sort((a, b) => a.az - b.az);
}

/** Skyline angle at any azimuth, interpolated between rays (wraps around north). */
export function horizonAt(sky: Skyline, az: number): number {
  const a = ((az % 360) + 360) % 360;
  for (let i = 0; i < sky.length; i++) {
    const p = sky[i], q = sky[(i + 1) % sky.length];
    const qa = i + 1 < sky.length ? q.az : q.az + 360;
    const x = a < p.az ? a + 360 : a;
    if (x >= p.az && x <= qa) return qa === p.az ? p.angle : p.angle + ((q.angle - p.angle) * (x - p.az)) / (qa - p.az);
  }
  return sky[0]?.angle ?? 0;
}

/** How far the top of the sun's disc is above the skyline (degrees, negative = hidden). */
export function sunMargin(sky: Skyline, t: Date, lat: number, lon: number): number {
  const s = sunPosition(t, lat, lon);
  return s.altitude + refraction(s.altitude) + SUN_SEMIDIAMETER - horizonAt(sky, s.azimuth);
}

/** Periods of direct sun during the local calendar day of `day`, found in `stepMin` steps and interpolated. */
export function sunIntervals(sky: Skyline, day: Date, lat: number, lon: number, stepMin = 1): SunInterval[] {
  const start = localDayStart(day).getTime();
  const end = localDayStart(new Date(start + 36 * 3600000)).getTime();
  const step = stepMin * 60000;
  const out: SunInterval[] = [];
  let tPrev = start, vPrev = sunMargin(sky, new Date(start), lat, lon);
  let open: number | undefined = vPrev > 0 ? start : undefined;
  for (let t = start + step; t <= end; t += step) {
    const v = sunMargin(sky, new Date(t), lat, lon);
    if (vPrev <= 0 && v > 0) open = tPrev + (step * -vPrev) / (v - vPrev);
    if (vPrev > 0 && v <= 0 && open !== undefined) {
      out.push({ start: new Date(open), end: new Date(tPrev + (step * vPrev) / (vPrev - v)) });
      open = undefined;
    }
    tPrev = t; vPrev = v;
  }
  if (open !== undefined) out.push({ start: new Date(open), end: new Date(end) });
  return out;
}
