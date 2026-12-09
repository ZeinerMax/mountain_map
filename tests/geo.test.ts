import { describe, expect, it } from 'vitest';
import { ascentDescent, densify, fmtKm, haversine, lengthM, type Pt } from '../src/geo';

/** A straight line north from (8, 46) with `n` vertices `stepM` metres apart. */
const line = (n: number, stepM: number): Pt[] =>
  Array.from({ length: n }, (_, i) => ({ lon: 8, lat: 46 + (i * stepM) / 111195 }));

describe('haversine / lengthM', () => {
  it('one degree of latitude is ~111.2 km', () => {
    expect(haversine({ lon: 8, lat: 46 }, { lon: 8, lat: 47 })).toBeCloseTo(111195, -2);
  });
  it('sums segment lengths', () => {
    expect(lengthM(line(11, 100))).toBeCloseTo(1000, 0);
    expect(lengthM([])).toBe(0);
  });
});

describe('densify', () => {
  it('samples a short line every 20 m, keeping both ends', () => {
    const d = densify(line(2, 200));
    expect(d).toHaveLength(11);
    expect(d[0].dist).toBe(0);
    expect(d[d.length - 1].dist).toBeCloseTo(200, 2);
  });
  it('caps the samples for a long route with very many vertices (e.g. an imported 160 km trail)', () => {
    const pts = line(40000, 4); // 160 km, a vertex every 4 m
    const d = densify(pts);
    expect(d.length).toBeLessThanOrEqual(1300);
    expect(d[d.length - 1].dist).toBeCloseTo(lengthM(pts), 0); // still ends at the true end
    expect(d[d.length - 1].p).toEqual({ lon: pts[pts.length - 1].lon, lat: pts[pts.length - 1].lat });
  });
  it('keeps distances increasing', () => {
    const d = densify(line(5000, 7));
    for (let i = 1; i < d.length; i++) expect(d[i].dist).toBeGreaterThan(d[i - 1].dist);
  });
  it('handles empty, single-point and zero-length input', () => {
    expect(densify([])).toEqual([]);
    expect(densify([{ lon: 8, lat: 46 }])).toHaveLength(1);
    expect(densify([{ lon: 8, lat: 46 }, { lon: 8, lat: 46 }])).toHaveLength(1);
  });
});

describe('ascentDescent', () => {
  it('ignores wiggles under the 10 m threshold', () => {
    expect(ascentDescent([1000, 1005, 998, 1004, 1001])).toEqual({ ascent: 0, descent: 0 });
  });
  it('counts real climbs and descents', () => {
    expect(ascentDescent([1000, 1100, 1050, 1200])).toEqual({ ascent: 250, descent: 50 });
  });
});

describe('fmtKm', () => {
  it('metres below 1 km, km with two decimals above', () => {
    expect(fmtKm(950.4)).toBe('950 m');
    expect(fmtKm(12345)).toBe('12.35 km');
  });
});
