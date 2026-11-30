import { BROUTER_PROFILE, BROUTER_URL } from './config';
import { haversine, type Pt } from './geo';

/* Trail routing for "Snap to trails": one BRouter request per stretch between two clicks. */

const TIMEOUT_MS = 15000;
const CACHE_MAX = 200;
const cache = new Map<string, Pt[]>();
const key = (a: Pt, b: Pt) => [a.lon, a.lat, b.lon, b.lat].map((v) => v.toFixed(5)).join(',');

/** Line from a BRouter GeoJSON answer. Throws when there is no line (BRouter sends plain-text errors). */
export function parseBrouter(json: unknown): Pt[] {
  const coords = (json as any)?.features?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coords)) throw new Error('No route in the answer');
  const pts: Pt[] = coords
    .filter((c: any) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]))
    .map((c: number[]) => ({ lon: c[0], lat: c[1], ...(Number.isFinite(c[2]) ? { ele: c[2] } : {}) }));
  if (pts.length < 2) throw new Error('No route in the answer');
  return pts;
}

/** Route from a to b along trails. The line starts at a and ends at b (BRouter snaps clicks to the nearest path). */
export async function routeLeg(a: Pt, b: Pt, signal?: AbortSignal): Promise<Pt[]> {
  const k = key(a, b);
  const hit = cache.get(k);
  if (hit) return hit.map((p) => ({ ...p }));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  const onAbort = () => ctl.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const url = `${BROUTER_URL}?lonlats=${a.lon.toFixed(6)},${a.lat.toFixed(6)}|${b.lon.toFixed(6)},${b.lat.toFixed(6)}` +
      `&profile=${BROUTER_PROFILE}&alternativeidx=0&format=geojson`;
    let res: Response;
    try { res = await fetch(url, { signal: ctl.signal }); } catch (e) {
      throw new Error((e as Error).name === 'AbortError' ? 'trail routing timed out' : 'trail routing unavailable');
    }
    if (!res.ok) throw new Error(res.status === 400 ? 'no trail near these points' : `trail routing failed (HTTP ${res.status})`);
    const pts = parseBrouter(await res.json().catch(() => null));
    if (haversine(pts[0], a) > 1) pts.unshift({ lon: a.lon, lat: a.lat });
    else pts[0] = { ...pts[0], lon: a.lon, lat: a.lat };
    const n = pts.length - 1;
    if (haversine(pts[n], b) > 1) pts.push({ lon: b.lon, lat: b.lat });
    else pts[n] = { ...pts[n], lon: b.lon, lat: b.lat };
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
    cache.set(k, pts);
    return pts.map((p) => ({ ...p }));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}
