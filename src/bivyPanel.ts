import { assessSlope, assessSun, assessWind, compass8, shelterAngles, type Rating, type SunEnd } from './bivouac';
import type { Spot, SpotState } from './sun';

/* "Bivy" panel: rates the picked spot for a night out without a tent. Three rows: ground, wind cover, sun. */

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const LABEL: Record<Rating, string> = { good: 'Good', okay: 'Okay', poor: 'Poor', bad: 'Bad' };
const LEVEL: Record<Rating, number> = { good: 4, okay: 3, poor: 2, bad: 1 };
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const dur = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

function row(title: string, rating: Rating | undefined, value: string, lines: string[]) {
  const meter = rating
    ? `<span class="meter r-${rating}" role="img" aria-label="${LABEL[rating]}">${[1, 2, 3, 4].map((i) => `<i${i <= LEVEL[rating] ? ' class="on"' : ''}></i>`).join('')}</span><b>${LABEL[rating]}</b>`
    : '<b class="na">Not available</b>';
  return `<div class="bivy-row"><div class="bivy-head"><span class="bivy-title">${title}</span>${meter}</div>
    <div class="bivy-value">${value}</div>${lines.map((l) => `<p>${l}</p>`).join('')}</div>`;
}

function sunLine(name: 'Sunset' | 'Sunrise', e: SunEnd) {
  const dir = compass8(e.az), hor = `${e.horizon.toFixed(0)}°`;
  if (!e.sunAt) return `${name}: no direct sun at all here on this day.`;
  if (e.lostMin! < -5) {
    return name === 'Sunset'
      ? `Sunset: open horizon to the ${dir}. From up here you see the sun until ${hhmm(e.sunAt)}, ${dur(-e.lostMin!)} after the ${hhmm(e.textbook)} sunset.`
      : `Sunrise: open horizon to the ${dir}. From up here you see the sun from ${hhmm(e.sunAt)}, ${dur(-e.lostMin!)} before the ${hhmm(e.textbook)} sunrise.`;
  }
  if (e.lostMin! <= 5) return `${name} ${hhmm(e.textbook)} on an open horizon to the ${dir}.`;
  return name === 'Sunset'
    ? `Sunset: the sun goes behind the terrain at ${hhmm(e.sunAt)}, ${dur(e.lostMin!)} before sunset (skyline ${hor} high to the ${dir}).`
    : `Sunrise: first sun at ${hhmm(e.sunAt)}, ${dur(e.lostMin!)} after sunrise (skyline ${hor} high to the ${dir}).`;
}

function render(s: Spot): string {
  const slope = assessSlope(s.ground, s.near);
  const wind = assessWind(shelterAngles(s.rays, s.ground));
  const sun = assessSun(s.sky, s.day, s.lat, s.lon);
  const date = s.day.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  const ground = row('Ground', slope.rating, `${slope.slope.toFixed(0)}° slope${slope.slope >= 2 ? `, falling to the ${compass8(slope.downhillAz)}` : ''}`, [
    ...(slope.dropOff ? [`Steep drop to the ${compass8(slope.dropOff.az)} within 20 m (${slope.dropOff.slope.toFixed(0)}°). Check for a cliff edge.`] : []),
    slope.rating === 'okay' ? 'Sleep with your head uphill.' : slope.rating === 'poor' ? 'You will slide without levelling a platform.' : slope.rating === 'bad' ? 'Too steep to sleep on without building a ledge.' : 'Flat enough to sleep well.',
    'Averaged over about 20 m. Boulders, small ledges and hollows don’t show in the terrain data, so check the spot itself.',
  ]);

  const windRow = row('Wind cover', wind.rating, `Sheltered on ${Math.round(wind.sheltered * 100)} % of sides`, [
    wind.openTo.length === 8 ? 'Open on all sides, like a ridge or summit.' : wind.openTo.length ? `Open to the ${list(wind.openTo)}.` : 'Terrain rises around you on all sides.',
    'From the terrain within 300 m only. Wind direction isn’t forecast yet, so every direction counts the same.',
  ]);

  const sunRow = sun
    ? row('Sunset and sunrise', sun.rating, `For ${date}`, [sunLine('Sunset', sun.evening), sunLine('Sunrise', sun.morning)])
    : row('Sunset and sunrise', undefined, `For ${date}`, ['The sun doesn’t rise or set here on this day.']);

  return `<p class="bivy-spot">${s.lat.toFixed(4)}, ${s.lon.toFixed(4)}, ${Math.round(s.ground)} m</p>${ground}${windRow}${sunRow}`;
}

export function initBivyPanel(sun: { onSpot: (f: (s: SpotState) => void) => void; stand: () => void }) {
  const out = $('bivyResult'), intro = $('bivyIntro'), standBtn = $<HTMLButtonElement>('bivyStand');
  standBtn.onclick = () => sun.stand();
  sun.onSpot((st) => {
    standBtn.disabled = st.status !== 'ready';
    intro.hidden = st.status !== 'none';
    if (st.status === 'loading') out.innerHTML = '<p class="hint">Reading the terrain around the spot…</p>';
    else if (st.status === 'error') out.innerHTML = `<p class="hint">Couldn’t read the terrain here (${esc(st.message)}). Try again or pick another spot.</p>`;
    else if (st.status === 'ready') out.innerHTML = render(st.spot);
    else out.innerHTML = '';
  });
}
