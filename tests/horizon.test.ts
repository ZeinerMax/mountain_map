import { describe, expect, it } from 'vitest';
import { buildSkyline, elevationAngle, horizonAt, sunIntervals, type Skyline } from '../src/horizon';
import { sunTimes } from '../src/sunCalc';

const LAT = 45.92, LON = 6.87;
const flat: Skyline = Array.from({ length: 180 }, (_, i) => ({ az: i * 2, angle: 0 }));
const withBlock = (from: number, to: number, angle: number): Skyline =>
  flat.map((s) => ({ az: s.az, angle: s.az >= from && s.az <= to ? angle : 0 }));
const mins = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) / 60000;

describe('elevationAngle', () => {
  it('a point at the same height 30 km away is below the horizontal (curvature minus refraction)', () => {
    expect(elevationAngle(30000, 0)).toBeCloseTo(-0.1176, 2);
  });
  it('a 1000 m higher ridge 1 km away is ~45 deg', () => {
    expect(elevationAngle(1000, 1000)).toBeCloseTo(45, 0);
  });
});

describe('buildSkyline / horizonAt', () => {
  it('takes the highest angle along each ray and interpolates between rays (wrapping at 360)', () => {
    const sky = buildSkyline(1000, [
      { az: 0, samples: [{ d: 1000, h: 1000 }, { d: 2000, h: 3000 }] }, // 45 deg vs ~45 deg: max
      { az: 180, samples: [{ d: 1000, h: 1000 }] },
    ]);
    expect(sky[0].angle).toBeGreaterThan(44.9);
    expect(sky[1].angle).toBeLessThan(0.1);
    expect(horizonAt(flat, 359)).toBe(0);
    expect(horizonAt([{ az: 0, angle: 10 }, { az: 180, angle: 0 }], 90)).toBeCloseTo(5, 5);
    expect(horizonAt([{ az: 0, angle: 10 }, { az: 180, angle: 0 }], 270)).toBeCloseTo(5, 5);
  });
});

describe('sunIntervals', () => {
  const june = new Date('2026-06-21T12:00:00Z'), dec = new Date('2026-12-21T12:00:00Z');
  it('flat skyline matches the textbook sunrise and sunset', () => {
    const iv = sunIntervals(flat, june, LAT, LON);
    const t = sunTimes(june, LAT, LON);
    expect(iv).toHaveLength(1);
    expect(mins(iv[0].start, t.rise!)).toBeLessThan(5);
    expect(mins(iv[0].end, t.set!)).toBeLessThan(5);
  });
  it('a 20 deg wall to the east delays first sun', () => {
    const iv = sunIntervals(withBlock(40, 120, 20), june, LAT, LON);
    expect(mins(iv[0].start, sunTimes(june, LAT, LON).rise!)).toBeGreaterThan(90);
  });
  it('a 40 deg peak due south splits a December day in two', () => {
    expect(sunIntervals(withBlock(170, 190, 40), dec, LAT, LON)).toHaveLength(2);
  });
  it('a deep valley gets no direct sun', () => {
    expect(sunIntervals(flat.map((s) => ({ ...s, angle: 60 })), dec, LAT, LON)).toEqual([]);
  });
});
