import { describe, expect, it } from 'vitest';
import { parseBrouter } from '../src/router';

describe('parseBrouter', () => {
  it('reads lon/lat/ele from a BRouter GeoJSON FeatureCollection', () => {
    const json = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: {
      type: 'LineString', coordinates: [[6.79748, 45.890707, 997.5], [6.79, 45.89, 1001], [6.755706, 45.879703, 1759.5]] } }] };
    expect(parseBrouter(json)).toEqual([
      { lon: 6.79748, lat: 45.890707, ele: 997.5 }, { lon: 6.79, lat: 45.89, ele: 1001 }, { lon: 6.755706, lat: 45.879703, ele: 1759.5 },
    ]);
  });
  it('throws when there is no usable line', () => {
    expect(() => parseBrouter({})).toThrow();
    expect(() => parseBrouter({ features: [{ geometry: { coordinates: [[1, 2]] } }] })).toThrow();
    expect(() => parseBrouter('Please, retry later!')).toThrow();
  });
});
