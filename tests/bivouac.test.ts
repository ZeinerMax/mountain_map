import { describe, expect, it } from 'vitest';
import {
  assessSlope, assessSun, assessWind, compass8, fitPlane, rateHorizon, rateSlope, shelterAngles,
  type NearSample, type Ray,
} from '../src/bivouac';
import type { Skyline } from '../src/horizon';

const DISTS = [5, 10, 20];
/** Ring samples of a plane that rises `deg` degrees towards azimuth `upAz`. */
const plane = (ground: number, deg: number, upAz: number): NearSample[] =>
  DISTS.flatMap((d) => Array.from({ length: 16 }, (_, i) => {
    const az = i * 22.5;
    const along = d * Math.cos(((az - upAz) * Math.PI) / 180);
    return { az, d, h: ground + along * Math.tan((deg * Math.PI) / 180) };
  }));

describe('slope', () => {
  it('fits the slope and downhill direction of a tilted plane', () => {
    const r = fitPlane(2000, plane(2000, 12, 0)); // rises to the north
    expect(r.slope).toBeCloseTo(12, 5);
    expect(r.downhillAz).toBeCloseTo(180, 5);
  });
  it('classifies at the agreed limits (5 / 10 / 20 degrees)', () => {
    expect([0, 5, 5.1, 10, 10.1, 20, 20.1, 40].map(rateSlope)).toEqual(['good', 'good', 'okay', 'okay', 'poor', 'poor', 'bad', 'bad']);
  });
  it('rates a 10 degree slope okay and 40 degrees bad', () => {
    expect(assessSlope(1500, plane(1500, 10, 90)).rating).toBe('okay');
    expect(assessSlope(1500, plane(1500, 40, 90)).rating).toBe('bad');
  });
  it('flags a cliff edge next to an otherwise flat patch', () => {
    const near = plane(2500, 0, 0).map((s) => (s.d === 20 && s.az === 180 ? { ...s, h: 2500 - 30 } : s));
    const r = assessSlope(2500, near);
    expect(r.rating).toBe('good');
    expect(r.dropOff?.az).toBe(180);
    expect(r.dropOff!.slope).toBeGreaterThan(50);
  });
  it('does not flag a uniform slope as a drop-off', () => {
    expect(assessSlope(2500, plane(2500, 25, 0)).dropOff).toBeUndefined();
  });
});

describe('wind cover', () => {
  const rays = (heightAt: (az: number) => number): Ray[] =>
    Array.from({ length: 180 }, (_, i) => ({ az: i * 2, samples: [50, 100, 200, 300, 1000].map((d) => ({ d, h: 2000 + (d <= 300 ? heightAt(i * 2) * (d / 300) : 0) })) }));

  it('a summit (ground falls away everywhere) is bad and open on all sides', () => {
    const w = assessWind(shelterAngles(rays(() => -100), 2000));
    expect(w.rating).toBe('bad');
    expect(w.sheltered).toBe(0);
    expect(w.openTo).toHaveLength(8);
  });
  it('a hollow (terrain rises everywhere) is good', () => {
    const w = assessWind(shelterAngles(rays(() => 60), 2000));
    expect(w.rating).toBe('good');
    expect(w.openTo).toEqual([]);
  });
  it('below a ridge to the north: sheltered from the north half, open to the south', () => {
    const w = assessWind(shelterAngles(rays((az) => (az <= 90 || az >= 270 ? 80 : -20)), 2000));
    expect(w.rating).toBe('okay');
    expect(w.openTo).toEqual(expect.arrayContaining(['S', 'SE', 'SW']));
    expect(w.openTo).not.toContain('N');
  });
  it('ignores terrain beyond 300 m', () => {
    const far: Ray[] = [{ az: 0, samples: [{ d: 100, h: 2000 }, { d: 2000, h: 3000 }] }];
    expect(shelterAngles(far, 2000)[0].sx).toBeLessThan(0);
  });
  it('wind weights change the result (hook for a future wind simulator)', () => {
    const sx = shelterAngles(rays((az) => (az < 180 ? 80 : -20)), 2000);
    expect(assessWind(sx, (az) => (az < 180 ? 1 : 0)).rating).toBe('good'); // wind only from the sheltered east
    expect(assessWind(sx, (az) => (az < 180 ? 0 : 1)).rating).toBe('bad');
    expect(assessWind(sx, (az) => (az < 180 ? 0 : 1)).weighted).toBe(true);
  });
});

describe('sunset / sunrise', () => {
  const LAT = 46.5, LON = 8.0, DAY = new Date(2026, 5, 21);
  const flat: Skyline = Array.from({ length: 180 }, (_, i) => ({ az: i * 2, angle: 0 }));
  const block = (from: number, to: number, a: number): Skyline => flat.map((s) => ({ az: s.az, angle: s.az >= from && s.az <= to ? a : 0 }));

  it('horizon classes at 1 / 3 / 8 degrees', () => {
    expect([0, 1, 2, 3, 5, 8, 12].map(rateHorizon)).toEqual(['good', 'good', 'okay', 'okay', 'poor', 'poor', 'bad']);
  });
  it('an open horizon is good with almost no sun lost', () => {
    const r = assessSun(flat, DAY, LAT, LON)!;
    expect(r.rating).toBe('good');
    expect(r.evening.lostMin!).toBeLessThanOrEqual(5);
    expect(compass8(r.evening.az)).toBe('NW'); // midsummer sunset in the Alps
  });
  it('a high ridge in the west hides the sunset but a good sunrise keeps it okay', () => {
    const r = assessSun(block(240, 330, 15), DAY, LAT, LON)!;
    expect(r.evening.rating).toBe('bad');
    expect(r.evening.lostMin!).toBeGreaterThan(60);
    expect(r.morning.rating).toBe('good');
    expect(r.rating).toBe('okay');
  });
  it('a skyline below 0 (high summit) gains sun instead of losing it', () => {
    const r = assessSun(flat.map((s) => ({ ...s, angle: -2 })), DAY, LAT, LON)!;
    expect(r.rating).toBe('good');
    expect(r.evening.lostMin!).toBeLessThan(-5);
    expect(r.morning.lostMin!).toBeLessThan(-5);
  });
  it('no direct sun at all is bad', () => {
    const r = assessSun(flat.map((s) => ({ ...s, angle: 80 })), DAY, LAT, LON)!;
    expect(r.rating).toBe('bad');
    expect(r.evening.sunAt).toBeUndefined();
  });
});
