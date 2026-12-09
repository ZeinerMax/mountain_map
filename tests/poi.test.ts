import { afterEach, describe, expect, it, vi } from 'vitest';

// Row format: [name, kind(0 peak,1 alpine_hut,2 wilderness_hut,3 shelter), lat, lon, ele|null, "n|w|r"+osmId, altNames]
const ROWS = [
  ['Matterhorn', 0, 45.9766, 7.6585, 4478, 'n1', 'Monte Cervino'],
  ['Hörnlihütte', 1, 45.9822, 7.6823, 3260, 'w2', ''],
  ['Kleines Matterhorn', 0, 45.9389, 7.7302, 3883, 'n3', ''],
  ['Matterhorn Glacier Paradise', 3, 45.9385, 7.7298, null, 'n4', ''],
  ['Großglockner', 0, 47.0745, 12.6941, 3798, 'n5', ''],
  ['Bivacco Città di Cantù', 2, 45.95, 7.9, 3020, 'r6', ''],
  ['Weisshorn', 0, 46.1015, 7.7163, 4506, 'n7', ''],
];

/** Fresh module each time: the index is cached in module state. */
async function load(ok = true) {
  vi.resetModules();
  const fetchMock = vi.fn(async () => (ok
    ? { ok: true, status: 200, json: async () => ({ rows: ROWS }) }
    : { ok: false, status: 503, json: async () => ({}) }));
  vi.stubGlobal('fetch', fetchMock);
  const poi = await import('../src/poi');
  return { poi, fetchMock };
}

afterEach(() => vi.unstubAllGlobals());

describe('fold', () => {
  it('lowercases and strips accents and special letters', async () => {
    const { poi } = await load();
    expect(poi.fold('Hörnlihütte')).toBe('hornlihutte');
    expect(poi.fold('Großglockner')).toBe('grossglockner');
    expect(poi.fold('Città di Cantù')).toBe('citta di cantu');
    expect(poi.fold('Ødegård Łódź')).toBe('odegard lodz');
  });
});

describe('searchIndex', () => {
  it('returns nothing before the index is loaded or for queries under 2 letters', async () => {
    const { poi } = await load();
    expect(poi.searchIndex('matter')).toEqual([]);
    await poi.loadIndex();
    expect(poi.searchIndex('m')).toEqual([]);
  });

  it('ranks exact > prefix > word prefix > substring, then by elevation', async () => {
    const { poi } = await load();
    await poi.loadIndex();
    const names = poi.searchIndex('matterhorn').map((h) => h.hut.name);
    expect(names.filter((n) => !n.includes('Glacier'))).toEqual(['Matterhorn', 'Kleines Matterhorn']); // peaks
    expect(names).toContain('Matterhorn Glacier Paradise'); // huts/shelters listed separately
  });

  it('matches without accents and through alternative names', async () => {
    const { poi } = await load();
    await poi.loadIndex();
    expect(poi.searchIndex('hornli')[0].hut.name).toBe('Hörnlihütte');
    expect(poi.searchIndex('grossglock')[0].hut.name).toBe('Großglockner');
    expect(poi.searchIndex('cervino')[0].hut.name).toBe('Matterhorn');
  });

  it('limits peaks and huts separately so huts are not crowded out', async () => {
    const { poi } = await load();
    await poi.loadIndex();
    const hits = poi.searchIndex('r', 1); // too short: nothing
    expect(hits).toEqual([]);
    const all = poi.searchIndex('or', 1); // matches several peaks and huts
    expect(all.filter((h) => h.peak)).toHaveLength(1);
    expect(all.filter((h) => !h.peak).length).toBeLessThanOrEqual(1);
  });

  it('builds OSM ids, kinds and the subtitle', async () => {
    const { poi } = await load();
    await poi.loadIndex();
    const [hut] = poi.searchIndex('hornlihutte');
    expect(hut.hut).toMatchObject({ id: 'way/2', kind: 'alpine_hut', lat: 45.9822, lon: 7.6823, tags: { name: 'Hörnlihütte', ele: '3260' } });
    expect(hut.sub).toBe('3260 m · alpine hut');
    const [biv] = poi.searchIndex('cantu');
    expect(biv.hut.id).toBe('relation/6');
    expect(biv.hut.kind).toBe('wilderness_hut');
  });
});

describe('loadIndex', () => {
  it('loads once and reuses the result', async () => {
    const { poi, fetchMock } = await load();
    await Promise.all([poi.loadIndex(), poi.loadIndex()]);
    await poi.loadIndex();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(poi.indexReady()).toBe(true);
  });

  it('a failed load can be retried', async () => {
    const { poi, fetchMock } = await load(false);
    await expect(poi.loadIndex()).rejects.toThrow('HTTP 503');
    expect(poi.indexReady()).toBe(false);
    fetchMock.mockImplementation(async () => ({ ok: true, status: 200, json: async () => ({ rows: ROWS }) }));
    await poi.loadIndex();
    expect(poi.indexReady()).toBe(true);
  });
});
