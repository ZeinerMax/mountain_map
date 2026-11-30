import { describe, expect, it } from 'vitest';
import { sunPosition, sunTimes } from '../src/sunCalc';

const maxAltitude = (dayUtc: string, lat: number, lon: number) => {
  let m = -90;
  for (let min = 0; min < 1440; min += 2) m = Math.max(m, sunPosition(new Date(Date.parse(dayUtc) + min * 60000), lat, lon).altitude);
  return m;
};
const utcMin = (d?: Date) => (d ? d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60 : NaN);

describe('sunPosition', () => {
  it('noon altitude on the solstices is 90 - lat +/- 23.44', () => {
    expect(maxAltitude('2026-06-21T00:00:00Z', 45.9, 6.87)).toBeCloseTo(90 - 45.9 + 23.44, 0);
    expect(maxAltitude('2026-12-21T00:00:00Z', 45.9, 6.87)).toBeCloseTo(90 - 45.9 - 23.44, 0);
  });
  it('equinox sun rises due east on the equator', () => {
    const t = sunTimes(new Date('2026-03-20T12:00:00Z'), 0, 0).rise!;
    expect(sunPosition(t, 0, 0).azimuth).toBeGreaterThan(88.5);
    expect(sunPosition(t, 0, 0).azimuth).toBeLessThan(91.5);
  });
  it('azimuth is south (180) around solar noon in the Alps', () => {
    const az = sunPosition(new Date('2026-12-21T11:35:00Z'), 45.92, 6.87).azimuth;
    expect(az).toBeGreaterThan(175);
    expect(az).toBeLessThan(185);
  });
});

describe('sunTimes (textbook, flat horizon)', () => {
  it('Chamonix midsummer: rise ~03:43 UTC, set ~19:28 UTC (published Geneva times shifted by longitude)', () => {
    const { rise, set } = sunTimes(new Date('2026-06-21T12:00:00Z'), 45.92, 6.87);
    expect(Math.abs(utcMin(rise) - (3 * 60 + 43))).toBeLessThan(8);
    expect(Math.abs(utcMin(set) - (19 * 60 + 28))).toBeLessThan(8);
  });
  it('no sunrise in polar night', () => {
    expect(sunTimes(new Date('2026-12-21T12:00:00Z'), 80, 15)).toEqual({});
  });
});
