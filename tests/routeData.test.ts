import { describe, expect, it } from 'vitest';
import { cloneRoute, sanitizeRoutes, serializeRoutes } from '../src/routeData';

describe('sanitizeRoutes (data from localStorage)', () => {
  it('returns [] for anything that is not an array', () => {
    for (const bad of [null, undefined, 42, 'x', {}, { routes: [] }]) expect(sanitizeRoutes(bad)).toEqual([]);
  });

  it('drops routes with fewer than 2 valid points and invalid points inside routes', () => {
    const out = sanitizeRoutes([
      { id: 'a', name: 'ok', points: [{ lat: 1, lon: 2 }, { lat: 'x', lon: 2 }, { lat: 3, lon: 4, ele: 5 }, null, { lat: 95, lon: 0 }] },
      { id: 'b', name: 'one point', points: [{ lat: 1, lon: 2 }] },
      { id: 'c', points: 'nope' },
      null,
    ]);
    expect(out).toEqual([{ id: 'a', name: 'ok', points: [{ lat: 1, lon: 2 }, { lat: 3, lon: 4, ele: 5 }] }]);
  });

  it('repairs missing names and duplicate or missing ids', () => {
    const pts = [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }];
    const out = sanitizeRoutes([{ id: 'x', points: pts }, { id: 'x', name: 'B', points: pts }, { name: 'C', points: pts }]);
    expect(out[0].name).toBe('Route');
    expect(new Set(out.map((r) => r.id)).size).toBe(3);
    expect(out.every((r) => typeof r.id === 'string' && r.id.length > 0)).toBe(true);
  });

  it('keeps valid waypoints only', () => {
    const out = sanitizeRoutes([{
      id: 'a', name: 'w', points: [{ lat: 1, lon: 2 }, { lat: 3, lon: 4 }],
      waypoints: [{ lat: 1, lon: 1, name: 'Hut' }, { lat: 1, lon: 1 }, { lat: 'x', lon: 1, name: 'bad' }, { lat: 2, lon: 2, name: 'W', ele: 10, desc: 7 }],
    }]);
    expect(out[0].waypoints).toEqual([{ lat: 1, lon: 1, name: 'Hut' }, { lat: 2, lon: 2, name: 'W', ele: 10 }]);
  });
});

describe('serializeRoutes / cloneRoute', () => {
  it('rounds coordinates and drops computed stats, and survives a round trip', () => {
    const r = { id: 'a', name: 'n', points: [{ lat: 46.123456789, lon: 7.987654321, ele: 1234.5678 }, { lat: 46.2, lon: 8 }], stats: { big: true } };
    const json = serializeRoutes([r]);
    expect(json).not.toContain('stats');
    expect(sanitizeRoutes(JSON.parse(json))[0].points[0]).toEqual({ lat: 46.123457, lon: 7.987654, ele: 1234.6 });
  });

  it('clones deeply (undo snapshots must not change when the route is edited)', () => {
    const r = { id: 'a', name: 'n', points: [{ lat: 1, lon: 2 }], waypoints: [{ lat: 1, lon: 1, name: 'w' }] };
    const c = cloneRoute(r);
    r.points[0].lat = 99; r.waypoints[0].name = 'changed';
    expect(c.points[0].lat).toBe(1);
    expect(c.waypoints![0].name).toBe('w');
  });
});

import { joinLegs, removeAnchor, splitLeg, straightLeg } from '../src/routeData';

const P = (lon: number, lat: number) => ({ lon, lat });
const A = P(7, 46), B = P(7.01, 46), C = P(7.02, 46), D = P(7.03, 46);

describe('legs (snap to trails)', () => {
  it('joinLegs concatenates and drops the shared joint point', () => {
    expect(joinLegs([{ snap: true, points: [A, B, C] }, { snap: false, points: [C, D] }])).toEqual([A, B, C, D]);
    expect(joinLegs([])).toEqual([]);
  });

  it('straightLeg copies its points', () => {
    const l = straightLeg(A, B, false);
    expect(l).toEqual({ snap: false, points: [A, B] });
    expect(l.points[0]).not.toBe(A);
  });

  it('splitLeg inserts an anchor and makes two straight legs with the same mode', () => {
    const r = { id: 'r', name: 'n', points: [A, B, C], anchors: [A, C], legs: [{ snap: true, points: [A, B, C] }] };
    splitLeg(r, 0, B);
    expect(r.anchors).toEqual([A, B, C]);
    expect(r.legs).toEqual([{ snap: true, points: [A, B] }, { snap: true, points: [B, C] }]);
  });

  it('removeAnchor in the middle merges legs with the earlier mode and asks to re-route it', () => {
    const r = {
      id: 'r', name: 'n', points: [A, B, C], anchors: [A, B, C],
      legs: [{ snap: false, points: [A, B] }, { snap: true, points: [B, C] }],
    };
    expect(removeAnchor(r, 1)).toEqual([0]);
    expect(r.anchors).toEqual([A, C]);
    expect(r.legs).toEqual([{ snap: false, points: [A, C] }]);
  });

  it('removeAnchor at an end drops its leg and needs no re-route', () => {
    const mk = () => ({
      id: 'r', name: 'n', points: [A, B, C], anchors: [A, B, C],
      legs: [{ snap: true, points: [A, B] }, { snap: true, points: [B, C] }],
    });
    const first = mk();
    expect(removeAnchor(first, 0)).toEqual([]);
    expect(first.anchors).toEqual([B, C]);
    expect(first.legs).toEqual([{ snap: true, points: [B, C] }]);
    const last = mk();
    expect(removeAnchor(last, 2)).toEqual([]);
    expect(last.legs).toEqual([{ snap: true, points: [A, B] }]);
  });

  it('sanitizeRoutes keeps consistent anchors/legs and drops inconsistent ones but keeps the line', () => {
    const good = { id: 'g', name: 'g', points: [A, B, C], anchors: [A, C], legs: [{ snap: true, failed: true, points: [A, B, C] }] };
    const bad = { id: 'b', name: 'b', points: [A, B, C], anchors: [A, B, C], legs: [{ snap: true, points: [A, C] }] };
    const [g, b] = sanitizeRoutes([good, bad]);
    expect(g.anchors).toEqual([A, C]);
    expect(g.legs).toEqual([{ snap: true, failed: true, points: [A, B, C] }]);
    expect(b.anchors).toBeUndefined();
    expect(b.legs).toBeUndefined();
    expect(b.points).toEqual([A, B, C]);
  });

  it('cloneRoute deep-copies anchors and legs; serialize round-trips them', () => {
    const r = { id: 'r', name: 'n', points: [A, C], anchors: [A, C], legs: [{ snap: false, points: [A, C] }] };
    const c = cloneRoute(r);
    c.legs![0].points[0].lat = 0; c.anchors![0].lat = 0;
    expect(r.legs[0].points[0].lat).toBe(46);
    expect(r.anchors[0].lat).toBe(46);
    expect(sanitizeRoutes(JSON.parse(serializeRoutes([r])))[0].legs).toEqual(r.legs);
  });
});
