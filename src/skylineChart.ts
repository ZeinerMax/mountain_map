import { horizonAt, sunMargin, type Skyline } from './horizon';
import { sunPosition } from './sunCalc';

/*
 * Skyline chart for a picked spot: terrain skyline (filled), the day's sun path with hour ticks (solid where the
 * sun is visible, faint where it is behind the terrain) and a dot for the time on the slider.
 */

export interface SkyData { sky: Skyline; lat: number; lon: number; dayStart: Date; dayEnd: Date }

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const SUN = '#ffb300';

export function initSkylineChart(canvas: HTMLCanvasElement, info: HTMLElement) {
  const ctx = canvas.getContext('2d')!;
  let data: SkyData | undefined;
  let sunPath: ReturnType<typeof path> = []; // depends only on `data`: computed once per spot/date, not per redraw
  let now: Date | undefined;
  let hoverAz: number | undefined;
  const PAD = { l: 30, r: 8, t: 8, b: 16 };
  let azLo = 45, azHi = 315, angLo = -5, angHi = 30;

  /** Sun path sampled every 10 minutes while above -2 deg. */
  function path(d: SkyData) {
    const pts: { t: Date; az: number; alt: number; vis: boolean }[] = [];
    for (let t = d.dayStart.getTime(); t <= d.dayEnd.getTime(); t += 600000) {
      const s = sunPosition(new Date(t), d.lat, d.lon);
      if (s.altitude > -2) pts.push({ t: new Date(t), az: s.azimuth, alt: s.altitude, vis: sunMargin(d.sky, new Date(t), d.lat, d.lon) > 0 });
    }
    return pts;
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return; // hidden (Sun drawer closed): nothing to draw; the ResizeObserver redraws when it shows
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (!data) return;
    const d = data;
    const sun = sunPath;
    // Azimuth range: at least E..W, widened to the day's sunrise/sunset directions.
    azLo = Math.max(0, Math.min(90, ...sun.map((p) => p.az)) - 15);
    azHi = Math.min(360, Math.max(270, ...sun.map((p) => p.az)) + 15);
    let top = 10;
    for (let a = azLo; a <= azHi; a += 2) top = Math.max(top, horizonAt(d.sky, a));
    for (const p of sun) top = Math.max(top, p.alt);
    angLo = -5; angHi = Math.ceil((top + 5) / 10) * 10;
    const X = (az: number) => PAD.l + ((az - azLo) / (azHi - azLo)) * (w - PAD.l - PAD.r);
    const Y = (a: number) => PAD.t + (1 - (a - angLo) / (angHi - angLo)) * (h - PAD.t - PAD.b);

    ctx.font = '10px system-ui, sans-serif';
    ctx.strokeStyle = css('--grid'); ctx.fillStyle = css('--fg2'); ctx.lineWidth = 1;
    for (let a = 0; a <= angHi; a += angHi > 40 ? 20 : 10) {
      ctx.beginPath(); ctx.moveTo(PAD.l, Y(a)); ctx.lineTo(w - PAD.r, Y(a)); ctx.stroke();
      ctx.textAlign = 'right'; ctx.fillText(`${a}°`, PAD.l - 3, Y(a) + 3);
    }
    ctx.textAlign = 'center';
    for (let az = 0; az <= 360; az += 45) if (az >= azLo && az <= azHi) ctx.fillText(COMPASS[(az / 45) % 8], X(az), h - 3);

    // Skyline
    ctx.beginPath(); ctx.moveTo(X(azLo), Y(angLo));
    for (let a = azLo; a <= azHi; a += 1) ctx.lineTo(X(a), Y(Math.max(angLo, horizonAt(d.sky, a))));
    ctx.lineTo(X(azHi), Y(angLo)); ctx.closePath();
    ctx.fillStyle = css('--fg2') + '55'; ctx.fill();
    ctx.strokeStyle = css('--fg2'); ctx.stroke();

    // Sun path
    ctx.lineWidth = 2;
    for (let i = 1; i < sun.length; i++) {
      const p = sun[i - 1], q = sun[i];
      ctx.strokeStyle = SUN; ctx.globalAlpha = p.vis && q.vis ? 1 : 0.3;
      ctx.beginPath(); ctx.moveTo(X(p.az), Y(p.alt)); ctx.lineTo(X(q.az), Y(q.alt)); ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = css('--fg');
    for (const p of sun) {
      if (p.t.getMinutes() !== 0 || p.alt < 0) continue;
      ctx.beginPath(); ctx.arc(X(p.az), Y(p.alt), 2, 0, Math.PI * 2); ctx.fill();
      if (p.t.getHours() % 2 === 0) ctx.fillText(String(p.t.getHours()), X(p.az), Y(p.alt) - 5);
    }
    // Slider time
    if (now) {
      const s = sunPosition(now, d.lat, d.lon);
      if (s.altitude > angLo && s.azimuth >= azLo && s.azimuth <= azHi) {
        const vis = sunMargin(d.sky, now, d.lat, d.lon) > 0;
        ctx.fillStyle = vis ? SUN : css('--fg2'); ctx.strokeStyle = '#000'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(X(s.azimuth), Y(s.altitude), 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    if (hoverAz !== undefined) {
      ctx.strokeStyle = css('--fg'); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(hoverAz), PAD.t); ctx.lineTo(X(hoverAz), h - PAD.b); ctx.stroke();
    }
  }

  function setInfo() {
    if (!data || hoverAz === undefined) { info.textContent = data ? 'Grey: skyline · yellow: sun path (faint = behind terrain) · numbers: hours' : ''; return; }
    info.textContent = `Direction ${Math.round(hoverAz)}° (${COMPASS[Math.round(hoverAz / 45) % 8]}) · skyline ${horizonAt(data.sky, hoverAz).toFixed(1)}°`;
  }
  canvas.addEventListener('mousemove', (e) => {
    if (!data) return;
    const r = canvas.getBoundingClientRect();
    const az = azLo + ((e.clientX - r.left - PAD.l) / (r.width - PAD.l - PAD.r)) * (azHi - azLo);
    hoverAz = Math.max(azLo, Math.min(azHi, az));
    draw(); setInfo();
  });
  canvas.addEventListener('mouseleave', () => { hoverAz = undefined; draw(); setInfo(); });
  new ResizeObserver(draw).observe(canvas);

  return {
    show(d?: SkyData) { data = d; sunPath = d ? path(d) : []; hoverAz = undefined; canvas.hidden = !d; requestAnimationFrame(() => { draw(); setInfo(); }); },
    setTime(t: Date) { now = t; if (data) draw(); },
  };
}
