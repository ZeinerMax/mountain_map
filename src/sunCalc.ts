/*
 * Sun position and textbook sunrise/sunset (flat horizon). NOAA solar calculator formulas (after Meeus),
 * accurate to well under a minute for current dates. No dependencies so it is easy to unit-test.
 */

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/** Sun azimuth (degrees from north, clockwise) and geometric altitude (degrees, no refraction). */
export function sunPosition(date: Date, lat: number, lon: number): { azimuth: number; altitude: number } {
  const jd = date.getTime() / 86400000 + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const C = Math.sin(rad(M)) * (1.914602 - T * (0.004817 + 0.000014 * T))
    + Math.sin(rad(2 * M)) * (0.019993 - 0.000101 * T) + Math.sin(rad(3 * M)) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(rad(omega));
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(rad(omega));
  const decl = Math.asin(Math.sin(rad(eps)) * Math.sin(rad(lambda)));
  const y = Math.tan(rad(eps / 2)) ** 2;
  const eot = 4 * deg(y * Math.sin(2 * rad(L0)) - 2 * e * Math.sin(rad(M))
    + 4 * e * y * Math.sin(rad(M)) * Math.cos(2 * rad(L0))
    - 0.5 * y * y * Math.sin(4 * rad(L0)) - 1.25 * e * e * Math.sin(2 * rad(M))); // minutes

  const utcMin = (((date.getTime() / 60000) % 1440) + 1440) % 1440;
  const tst = (((utcMin + eot + 4 * lon) % 1440) + 1440) % 1440;
  const H = rad(tst / 4 - 180);
  const phi = rad(lat);
  const cosZ = Math.sin(phi) * Math.sin(decl) + Math.cos(phi) * Math.cos(decl) * Math.cos(H);
  const altitude = 90 - deg(Math.acos(Math.max(-1, Math.min(1, cosZ))));
  const azimuth = (deg(Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(decl) * Math.cos(phi))) + 180 + 360) % 360;
  return { azimuth, altitude };
}

/** Atmospheric refraction in degrees for a geometric altitude (Saemundsson; clamped below -1 deg). */
export function refraction(altDeg: number): number {
  const h = Math.max(-1, altDeg);
  return 1.02 / Math.tan(rad(h + 10.3 / (h + 5.11))) / 60;
}

/** Sun's apparent radius in degrees: "first sun" means the upper edge of the disc clears the horizon. */
export const SUN_SEMIDIAMETER = 0.266;

/** Midnight at the start of the local (browser time zone) calendar day containing `day`. */
export function localDayStart(day: Date): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate());
}

/**
 * Textbook sunrise/sunset for the local calendar day of `day` (flat horizon, standard -0.833 deg).
 * Missing fields mean the sun does not rise or set that day (polar night/day).
 */
export function sunTimes(day: Date, lat: number, lon: number): { rise?: Date; set?: Date } {
  const start = localDayStart(day).getTime();
  const end = localDayStart(new Date(start + 36 * 3600000)).getTime(); // next local midnight (DST-safe)
  const out: { rise?: Date; set?: Date } = {};
  const f = (t: number) => sunPosition(new Date(t), lat, lon).altitude + 0.833;
  let tPrev = start, vPrev = f(start);
  for (let t = start + 60000; t <= end; t += 60000) {
    const v = f(t);
    if (vPrev <= 0 && v > 0 && !out.rise) out.rise = new Date(tPrev + (60000 * -vPrev) / (v - vPrev));
    if (vPrev > 0 && v <= 0) out.set = new Date(tPrev + (60000 * vPrev) / (vPrev - v));
    tPrev = t; vPrev = v;
  }
  return out;
}
