import * as Cesium from 'cesium';
import type { MapCtx } from './map';
import { pickGround } from './map';
import { buildSkyline, sunIntervals, type Skyline } from './horizon';
import { localDayStart, sunPosition, sunTimes } from './sunCalc';
import { initSkylineChart } from './skylineChart';
import { createSunDome } from './sunDome';
import { createFirstPerson, facing } from './firstPerson';

/*
 * "Sun" panel: date + time slider drive Cesium's clock (sun position, terrain lighting and shadows), and
 * "Pick spot" computes the real first/last sun behind the terrain skyline for one place.
 */

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const COMPASS16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
const compass = (az: number) => COMPASS16[Math.round(az / 22.5) % 16];
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

// Skyline sampling: every 2 deg out to 30 km, terrain level coarser with distance to keep tile loads low.
const AZ_STEP = 2, MAX_DIST = 30000, MIN_DIST = 30, N_DIST = 45, EYE = 1.7;
// 3D sun path: sky view when the camera looks less than this far down; sky arc distance.
const SKY_PITCH_DEG = 30, SKY_RADIUS_M = 30000;
const levelFor = (d: number) => (d <= 3000 ? 14 : d <= 10000 ? 12 : 10);

let picking = false, standing = false;
/** True while map clicks belong to the Sun panel ("Pick spot" or the first-person view); other handlers ignore them. */
export const isSunPicking = () => picking || standing;

/** Point `dist` metres from (lon, lat) towards azimuth `az` (great circle). */
function destination(lon: number, lat: number, az: number, dist: number): { lon: number; lat: number } {
  const R = 6371008.8, d = dist / R, b = Cesium.Math.toRadians(az);
  const p1 = Cesium.Math.toRadians(lat), l1 = Cesium.Math.toRadians(lon);
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lon: Cesium.Math.toDegrees(l2), lat: Cesium.Math.toDegrees(p2) };
}

/** Terrain skyline around a spot. Throws when the ground height itself cannot be read (no terrain). */
async function sampleSkyline(tp: Cesium.TerrainProvider, lon: number, lat: number): Promise<{ sky: Skyline; ground: number }> {
  const [c0] = await Cesium.sampleTerrainMostDetailed(tp, [Cesium.Cartographic.fromDegrees(lon, lat)]);
  if (!Number.isFinite(c0.height)) throw new Error('no terrain height here');
  const dists = Array.from({ length: N_DIST }, (_, i) => MIN_DIST * (MAX_DIST / MIN_DIST) ** (i / (N_DIST - 1)));
  const byLevel = new Map<number, { az: number; d: number; c: Cesium.Cartographic }[]>();
  for (let az = 0; az < 360; az += AZ_STEP) {
    for (const d of dists) {
      const p = destination(lon, lat, az, d);
      const lv = levelFor(d);
      if (!byLevel.has(lv)) byLevel.set(lv, []);
      byLevel.get(lv)!.push({ az, d, c: Cesium.Cartographic.fromDegrees(p.lon, p.lat) });
    }
  }
  // Never ask for a level finer than the terrain has (sampleTerrain does not fall back by itself).
  const maxLevel = (tp as { availability?: { maximumLevel?: number } }).availability?.maximumLevel ?? 14;
  await Promise.all([...byLevel].map(([lv, s]) => Cesium.sampleTerrain(tp, Math.min(lv, maxLevel), s.map((x) => x.c), false)));
  const rays = new Map<number, { d: number; h: number }[]>();
  for (const list of byLevel.values()) {
    for (const s of list) {
      if (!Number.isFinite(s.c.height)) continue;
      if (!rays.has(s.az)) rays.set(s.az, []);
      rays.get(s.az)!.push({ d: s.d, h: s.c.height });
    }
  }
  const ground = c0.height;
  return { sky: buildSkyline(ground + EYE, [...rays].map(([az, samples]) => ({ az, samples }))), ground };
}

export function initSun(ctx: MapCtx) {
  const { viewer } = ctx;
  const toggle = $<HTMLInputElement>('sunToggle'), dateIn = $<HTMLInputElement>('sunDate');
  const slider = $<HTMLInputElement>('sunTime'), label = $('sunTimeLabel'), play = $<HTMLButtonElement>('sunPlay');
  const pickBtn = $<HTMLButtonElement>('sunPick'), result = $('sunResult');
  const chart = initSkylineChart($<HTMLCanvasElement>('skyline'), $('skylineInfo'));
  viewer.clock.shouldAnimate = false;
  const dome = createSunDome(viewer);
  const standBtn = $<HTMLButtonElement>('sunStand');
  // Time controls repeated at the bottom of the first-person view (the side panel is hidden there).
  const fpTime = $<HTMLInputElement>('fpTime'), fpLabel = $('fpTimeLabel'), fpPlay = $<HTMLButtonElement>('fpPlay');
  const fpFirst = $<HTMLButtonElement>('fpFirst'), fpLast = $<HTMLButtonElement>('fpLast');

  const today = new Date();
  const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  dateIn.value = isoDay(today);
  slider.value = String(Math.round((today.getHours() * 60 + today.getMinutes()) / 5) * 5);
  let day = localDayStart(today);

  const time = () => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, Number(slider.value));
  const tzName = (t: Date) => new Intl.DateTimeFormat(undefined, { timeZoneName: 'short' }).formatToParts(t).find((p) => p.type === 'timeZoneName')?.value ?? '';

  function applyTime() {
    const t = time();
    label.textContent = `${hhmm(t)} ${tzName(t)}`;
    fpTime.value = slider.value;
    fpLabel.textContent = `${t.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${hhmm(t)}`;
    viewer.clock.currentTime = Cesium.JulianDate.fromDate(t);
    chart.setTime(t);
    refreshDome();
    viewer.scene.requestRender();
  }

  function applyLighting() {
    const on = toggle.checked;
    const g = viewer.scene.globe;
    g.enableLighting = on;
    viewer.shadows = on;
    viewer.terrainShadows = on ? Cesium.ShadowMode.ENABLED : Cesium.ShadowMode.RECEIVE_ONLY;
    if (on) {
      const sm = viewer.shadowMap;
      sm.size = 4096; sm.softShadows = true; sm.maximumDistance = 20000; sm.darkness = 0.35;
    }
    // Cesium's real sun in the sky: bigger glow so it is easy to spot when looking towards the horizon.
    if (viewer.scene.sun) viewer.scene.sun.glowFactor = on ? 3 : 1;
    refreshDome();
    // The Topo overlay hides the shading; fade it while the sun is on, back to the user's opacity when off.
    if (ctx.overlay) {
      const user = parseFloat($<HTMLInputElement>('ovOpacity').value);
      ctx.overlay.alpha = on ? Math.min(user, 0.3) : user;
    }
    viewer.scene.requestRender();
  }

  /* ---------- 3D sun-path dome ---------- */
  // Centre: the picked spot, otherwise the ground at the centre of the view (updated when the camera stops).
  let viewCenter: { lon: number; lat: number; h: number } | undefined;
  function updateViewCenter() {
    const c = viewer.scene.canvas;
    const g = pickGround(viewer, new Cesium.Cartesian2(c.clientWidth / 2, c.clientHeight / 2));
    if (!g) return;
    const k = Cesium.Cartographic.fromCartesian(g);
    viewCenter = { lon: Cesium.Math.toDegrees(k.longitude), lat: Cesium.Math.toDegrees(k.latitude), h: k.height };
  }
  const modeNote = $('domeMode');
  function refreshDome() {
    if (!toggle.checked && !spot) { dome.update(undefined); modeNote.textContent = ''; return; }
    const dayEnd = localDayStart(new Date(day.getTime() + 36 * 3600000));
    // Looking towards the horizon: the sun path in the sky as seen from the camera, 30 km out, so ridges in view
    // hide the parts behind them. Looking down: the dome around the spot (a dome seen edge-on folds onto itself).
    if (viewer.camera.pitch > Cesium.Math.toRadians(-SKY_PITCH_DEG)) {
      const c = viewer.camera.positionCartographic;
      dome.update({
        mode: 'sky', center: { lon: Cesium.Math.toDegrees(c.longitude), lat: Cesium.Math.toDegrees(c.latitude), h: c.height },
        radius: SKY_RADIUS_M, now: time(), dayStart: day, dayEnd,
      });
      modeNote.textContent = 'Sun path in the sky as seen from the camera (tilt the view down for the dome around the spot).';
      return;
    }
    if (!spot && !viewCenter) updateViewCenter();
    const center = spot ? { lon: spot.lon, lat: spot.lat, h: spot.ground } : viewCenter;
    if (!center) { dome.update(undefined); modeNote.textContent = ''; return; }
    // Size follows the zoom: about a third of the camera distance, 400 m to 6 km.
    const dist = Cesium.Cartesian3.distance(viewer.camera.positionWC, Cesium.Cartesian3.fromDegrees(center.lon, center.lat, center.h));
    const radius = Math.round(Math.min(6000, Math.max(400, dist * 0.3)) / 100) * 100;
    dome.update({ mode: 'dome', center, sky: spot?.sky, radius, now: time(), dayStart: day, dayEnd });
    modeNote.textContent = `Sun path around the ${spot ? 'spot' : 'view centre'} (tilt the view towards the horizon to see it in the sky).`;
  }
  viewer.camera.moveEnd.addEventListener(() => {
    if (!toggle.checked && !spot) return;
    if (!spot) updateViewCenter();
    refreshDome();
  });
  // moveEnd does not fire for every camera change (e.g. setView), so also switch dome <-> sky when the view angle
  // crosses the threshold (checked after each frame; cheap).
  viewer.scene.postRender.addEventListener(() => {
    const st = dome.state;
    if (!st) return;
    const want = viewer.camera.pitch > Cesium.Math.toRadians(-SKY_PITCH_DEG) ? 'sky' : 'dome';
    if (want !== st.mode) { if (want === 'dome' && !spot) updateViewCenter(); refreshDome(); }
  });

  /* ---------- play ---------- */
  let timer = 0;
  const playUi = (on: boolean) => {
    for (const b of [play, fpPlay]) { b.textContent = on ? '❚❚' : '▶'; b.title = on ? 'Pause' : 'Play the day'; }
  };
  const stop = () => { clearInterval(timer); timer = 0; playUi(false); };
  play.onclick = () => {
    if (timer) { stop(); return; }
    if (Number(slider.value) >= 1435) slider.value = '0';
    playUi(true);
    timer = window.setInterval(() => {
      const v = Number(slider.value) + 5;
      if (v > 1435) { stop(); return; }
      slider.value = String(v);
      applyTime();
    }, 70); // a whole day in about 20 s
  };

  /* ---------- spot ---------- */
  let spot: { lon: number; lat: number; ground: number; sky: Skyline } | undefined;
  let marker: Cesium.Entity | undefined;
  let pickVersion = 0;

  function renderSpot() {
    standBtn.disabled = !spot;
    if (!spot) { result.textContent = ''; chart.show(undefined); refreshDome(); return; }
    const { lon, lat, sky, ground } = spot;
    const iv = sunIntervals(sky, day, lat, lon);
    const tb = sunTimes(day, lat, lon);
    const hours = iv.reduce((s, i) => s + (i.end.getTime() - i.start.getTime()), 0) / 3600000;
    const h = Math.floor(hours), m = Math.round((hours - h) * 60);
    const lines: string[] = [`<b>Spot</b> ${lat.toFixed(4)}, ${lon.toFixed(4)} · ${Math.round(ground)} m`];
    if (!iv.length) lines.push('<b>No direct sun this day</b> (the sun stays behind the terrain).');
    else {
      const first = iv[0].start, last = iv[iv.length - 1].end;
      lines.push(`<b>First sun ${hhmm(first)}</b> from ${compass(sunPosition(first, lat, lon).azimuth)} · <b>last sun ${hhmm(last)}</b> towards ${compass(sunPosition(last, lat, lon).azimuth)}`);
      if (iv.length > 1) lines.push(`Sun periods: ${iv.map((i) => `${hhmm(i.start)}–${hhmm(i.end)}`).join(', ')}`);
      lines.push(`Direct sun ${h} h ${String(m).padStart(2, '0')} min`);
    }
    lines.push(`Textbook (flat horizon): sunrise ${tb.rise ? hhmm(tb.rise) : '–'} · sunset ${tb.set ? hhmm(tb.set) : '–'}`);
    result.innerHTML = lines.join('<br>');
    const dayEnd = localDayStart(new Date(day.getTime() + 36 * 3600000));
    chart.show({ sky, lat, lon, dayStart: day, dayEnd });
    chart.setTime(time());
    if (fp.active) updateFpSun();
    refreshDome();
  }

  async function pickAt(lon: number, lat: number) {
    const ver = ++pickVersion;
    spot = undefined;
    dome.update(undefined);
    if (marker) viewer.entities.remove(marker);
    marker = viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(lon, lat),
      point: {
        pixelSize: 12, color: Cesium.Color.fromCssColorString('#ffb300'), outlineColor: Cesium.Color.BLACK, outlineWidth: 2,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND, disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });
    standBtn.disabled = true;
    result.textContent = 'Reading the terrain around the spot…';
    chart.show(undefined);
    try {
      const s = await sampleSkyline(viewer.terrainProvider, lon, lat);
      if (ver !== pickVersion) return;
      spot = { lon, lat, ...s };
      renderSpot();
    } catch (e) {
      if (ver !== pickVersion) return;
      spot = undefined;
      result.textContent = `Could not read the terrain here (${(e as Error).message}). Try again or pick another spot.`;
    }
  }

  const setPicking = (on: boolean) => {
    picking = on;
    pickBtn.classList.toggle('active', on);
    pickBtn.textContent = on ? 'Click the map…' : 'Pick spot';
    $('cesiumContainer').style.cursor = on ? 'crosshair' : '';
  };
  pickBtn.onclick = () => setPicking(!picking);
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction((e: { position: Cesium.Cartesian2 }) => {
    if (!picking) return;
    const g = pickGround(viewer, e.position);
    // Clear the flag after every handler has seen this click (route drawing must ignore it too).
    setTimeout(() => setPicking(false), 0);
    if (!g) return;
    const c = Cesium.Cartographic.fromCartesian(g);
    void pickAt(Cesium.Math.toDegrees(c.longitude), Cesium.Math.toDegrees(c.latitude));
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && picking) setPicking(false); });

  /* ---------- first person ("Stand here") ---------- */
  let sunWasOn = false;
  const fp = createFirstPerson(viewer, (on) => {
    standing = on;
    document.body.classList.toggle('fp', on);
    $('fpBar').hidden = !on;
    $('fpSun').hidden = !on;
    if (on) updateFpSun();
    if (on) {
      sunWasOn = toggle.checked;
      if (!toggle.checked) { toggle.checked = true; applyLighting(); }
    } else if (!sunWasOn && toggle.checked) { toggle.checked = false; applyLighting(); }
    refreshDome();
  });
  function stand() {
    if (!spot) return;
    if (picking) setPicking(false);
    fp.enter(spot, facing(time(), day, spot.lat, spot.lon));
  }
  standBtn.onclick = stand;
  fpTime.oninput = () => { slider.value = fpTime.value; applyTime(); };
  fpPlay.onclick = () => play.click();
  /** First/last sun buttons: jump the slider there (rounded into the sun period) and look at the sun. */
  function updateFpSun() {
    const iv = spot ? sunIntervals(spot.sky, day, spot.lat, spot.lon) : [];
    $('fpNoSun').hidden = iv.length > 0;
    fpFirst.hidden = fpLast.hidden = !iv.length;
    if (!iv.length || !spot) return;
    const s0 = spot;
    const jump = (t: Date, btn: HTMLButtonElement, label: string, round: (x: number) => number) => {
      btn.textContent = label;
      btn.onclick = () => {
        if (timer) stop();
        const mins = (t.getTime() - day.getTime()) / 60000;
        slider.value = String(Math.min(1435, Math.max(0, round(mins / 5) * 5)));
        applyTime();
        const p = sunPosition(time(), s0.lat, s0.lon);
        fp.face({ heading: p.azimuth, pitch: Math.min(15, Math.max(-5, p.altitude - 3)) });
      };
    };
    const first = iv[0].start, last = iv[iv.length - 1].end;
    jump(first, fpFirst, `☀ First sun ${hhmm(first)}`, Math.ceil);
    jump(last, fpLast, `Last sun ${hhmm(last)} ☀`, Math.floor);
  }
  $<HTMLButtonElement>('fpBack').onclick = () => fp.exit();

  /* ---------- wiring ---------- */
  toggle.onchange = applyLighting;
  slider.oninput = applyTime;
  dateIn.onchange = () => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIn.value);
    if (!m) { dateIn.value = isoDay(day); return; } // cleared or invalid: keep the previous date
    day = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    applyTime();
    renderSpot();
  };
  $<HTMLInputElement>('ovOpacity').addEventListener('input', () => { if (toggle.checked) applyLighting(); });
  applyTime();
  applyLighting();

  return { pickAt, dome, stand, firstPerson: fp }; // exposed for browser tests via window.mountainMap
}
