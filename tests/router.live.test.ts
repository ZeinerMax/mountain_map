import { describe, expect, it } from 'vitest';
import { routeLeg } from '../src/router';
import { lengthM } from '../src/geo';

// Talks to the real BRouter server. Run with: npm run test:live
describe.runIf(import.meta.env.MODE === 'live')('BRouter (live)', () => {
  it('Les Houches -> Col de Voza follows trails: 4-6 km, many points, starts/ends at the clicks', async () => {
    const a = { lon: 6.7975, lat: 45.8907 }, b = { lon: 6.7563, lat: 45.88 };
    const pts = await routeLeg(a, b);
    expect(lengthM(pts) / 1000).toBeGreaterThan(4);
    expect(lengthM(pts) / 1000).toBeLessThan(6.5);
    expect(pts.length).toBeGreaterThan(50);
    expect(pts[0]).toMatchObject(a);
    expect(pts[pts.length - 1]).toMatchObject(b);
  }, 30000);
  it('rejects when no trail can be found', async () => {
    await expect(routeLeg({ lon: 6.7975, lat: 45.8907 }, { lon: -30, lat: 40 })).rejects.toThrow();
  }, 30000);
});
