import { describe, expect, it } from 'vitest';
import { facing } from '../src/firstPerson';
import { sunPosition, sunTimes } from '../src/sunCalc';

const day = new Date(2026, 11, 21);
describe('facing (first-person start direction)', () => {
  it('faces the sun during the day, pitch keeps the horizon in view', () => {
    const now = new Date('2026-12-21T11:35:00Z');
    const f = facing(now, day, 45.92, 6.87);
    expect(f.heading).toBeCloseTo(sunPosition(now, 45.92, 6.87).azimuth, 5);
    expect(f.pitch).toBeGreaterThanOrEqual(-5);
    expect(f.pitch).toBeLessThanOrEqual(15);
  });
  it('faces the sunrise direction at night', () => {
    const now = new Date('2026-12-21T01:00:00Z');
    const rise = sunTimes(day, 45.92, 6.87).rise!;
    const f = facing(now, day, 45.92, 6.87);
    expect(f.heading).toBeCloseTo(sunPosition(rise, 45.92, 6.87).azimuth, 5);
    expect(f.pitch).toBe(0);
  });
  it('polar night: faces south', () => {
    const f = facing(new Date('2026-12-21T00:00:00Z'), day, 80, 15);
    expect(f).toEqual({ heading: 180, pitch: 0 });
  });
});
