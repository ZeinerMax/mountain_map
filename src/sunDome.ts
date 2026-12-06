import * as Cesium from 'cesium';
import { sunMargin, type Skyline } from './horizon';
import { sunPosition } from './sunCalc';

/*
 * The day's sun path in 3D, in one of two forms:
 * - 'dome' (camera looking down): an arc around the spot with hour marks, a glowing sun at the slider time and a
 *   ray to the spot (yellow = in sun, grey = hidden by terrain). Drawn on top of the terrain.
 * - 'sky' (camera looking towards the horizon): the sun path as seen from the camera, placed far away in the real
 *   sun directions, so the mountains in view hide the parts behind ridges (depth-tested).
 */

export type DomeMode = 'dome' | 'sky';
export interface DomeState {
  mode: DomeMode;
  center: { lon: number; lat: number; h: number }; // dome: the spot; sky: the camera
  sky?: Skyline; // dome with a picked spot: visibility from the real skyline; otherwise flat horizon
  dayStart: Date; dayEnd: Date; now: Date;
  radius: number; // metres
}

const SUN = Cesium.Color.fromCssColorString('#ffb300');
const HIDDEN = Cesium.Color.fromCssColorString('#9aa7b8').withAlpha(0.45);

function sunImage(): string {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 4, 32, 32, 32);
  grad.addColorStop(0, '#fffde7'); grad.addColorStop(0.35, '#ffd54f'); grad.addColorStop(0.6, '#ffb30099'); grad.addColorStop(1, '#ffb30000');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return c.toDataURL();
}

export function createSunDome(viewer: Cesium.Viewer) {
  const pathEntities: Cesium.Entity[] = [];
  // Arc, ring and ray are dense dots in point collections: drawn at once. (Entity polylines are built in the
  // background and sometimes did not appear at all in testing.)
  const pathDots = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection());
  const rayDots = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection());
  const img = sunImage();
  let ball: Cesium.Entity | undefined;
  let state: DomeState | undefined;
  let pathKey = '';

  /** Dome: always on top. Sky: depth-tested, so ridges in front hide the path behind them. */
  const depth = (s: DomeState) => (s.mode === 'dome' ? Number.POSITIVE_INFINITY : 0);
  const visible = (s: DomeState, t: Date) =>
    s.mode === 'sky' ? true
      : s.sky ? sunMargin(s.sky, t, s.center.lat, s.center.lon) > 0 : sunPosition(t, s.center.lat, s.center.lon).altitude > -0.833;

  /** World position for a sun direction, `r` metres from the centre. */
  function at(s: DomeState, az: number, alt: number, r = s.radius): Cesium.Cartesian3 {
    const frame = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(s.center.lon, s.center.lat, s.center.h));
    const a = Cesium.Math.toRadians(az), e = Cesium.Math.toRadians(alt);
    const local = new Cesium.Cartesian3(r * Math.cos(e) * Math.sin(a), r * Math.cos(e) * Math.cos(a), r * Math.sin(e));
    return Cesium.Matrix4.multiplyByPoint(frame, local, new Cesium.Cartesian3());
  }

  const dot = (s: DomeState, c: Cesium.PointPrimitiveCollection, position: Cesium.Cartesian3, color: Cesium.Color, pixelSize: number) =>
    c.add({ position, color, pixelSize, disableDepthTestDistance: depth(s) });

  function clearPath() { for (const e of pathEntities) viewer.entities.remove(e); pathEntities.length = 0; pathDots.removeAll(); }

  function drawPath(s: DomeState) {
    clearPath();
    const sky = s.mode === 'sky';
    // Sun path every 2 minutes while above the horizon (every minute in the sky: it is much larger on screen).
    const step = sky ? 60000 : 120000;
    for (let t = s.dayStart.getTime(); t <= s.dayEnd.getTime(); t += step) {
      const d = new Date(t);
      const p = sunPosition(d, s.center.lat, s.center.lon);
      if (p.altitude < 0) continue;
      const v = visible(s, d), pos = at(s, p.azimuth, p.altitude);
      dot(s, pathDots, pos, v ? SUN : HIDDEN, sky ? 5 : v ? 4 : 3);
      if (d.getMinutes() === 0) {
        pathEntities.push(viewer.entities.add({
          position: pos,
          point: { pixelSize: sky ? 7 : 5, color: v ? SUN : HIDDEN, disableDepthTestDistance: depth(s) },
          label: {
            text: sky ? `${d.getHours()}:00` : String(d.getHours()), font: sky ? '13px system-ui' : '12px system-ui',
            fillColor: Cesium.Color.WHITE, outlineColor: Cesium.Color.BLACK, outlineWidth: 3,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cesium.Cartesian2(0, -14), disableDepthTestDistance: depth(s),
          },
        }));
      }
    }
    // Horizon ring (faint): around the spot in the dome; at eye level in the sky.
    for (let az = 0; az < 360; az += sky ? 0.5 : 2) dot(s, pathDots, at(s, az, 0), Cesium.Color.WHITE.withAlpha(0.35), 2);
  }

  function clearSun() {
    if (ball) viewer.entities.remove(ball);
    rayDots.removeAll();
    ball = undefined;
  }
  // The sun moves on every time step (Play: every 70 ms). Update the one billboard and the 40 ray dots in place;
  // removing and re-adding the entity and dots each step rebuilt them every time.
  const RAY_N = 40;
  const DIM = Cesium.Color.WHITE.withAlpha(0.5);
  function drawSun(s: DomeState) {
    const p = sunPosition(s.now, s.center.lat, s.center.lon);
    if (p.altitude < -1) { clearSun(); return; } // night: no sun to show
    const v = visible(s, s.now);
    const pos = at(s, p.azimuth, Math.max(0, p.altitude));
    const size = s.mode === 'sky' ? 64 : v ? 44 : 30;
    if (!ball) ball = viewer.entities.add({ position: pos, billboard: { image: img } });
    ball.position = new Cesium.ConstantPositionProperty(pos);
    const b = ball.billboard!;
    b.width = new Cesium.ConstantProperty(size); b.height = new Cesium.ConstantProperty(size);
    b.color = new Cesium.ConstantProperty(v ? Cesium.Color.WHITE : DIM);
    b.disableDepthTestDistance = new Cesium.ConstantProperty(depth(s));
    if (s.mode === 'sky') { rayDots.removeAll(); return; } // no spot to point at
    const base = Cesium.Cartesian3.fromDegrees(s.center.lon, s.center.lat, s.center.h);
    if (rayDots.length !== RAY_N) {
      rayDots.removeAll();
      for (let i = 0; i < RAY_N; i++) rayDots.add({ position: base });
    }
    const col = v ? SUN : HIDDEN;
    for (let i = 1; i <= RAY_N; i++) {
      const d = rayDots.get(i - 1), last = i === RAY_N; // the last dot marks the spot itself
      d.position = last ? base : Cesium.Cartesian3.lerp(pos, base, i / RAY_N, new Cesium.Cartesian3()); // new object: the setter ignores an unchanged reference
      d.color = col; d.pixelSize = last ? 8 : v ? 3 : 2; d.disableDepthTestDistance = depth(s);
    }
  }

  return {
    update(s?: DomeState) {
      state = s;
      if (!s) { clearPath(); clearSun(); pathKey = ''; viewer.scene.requestRender(); return; }
      const key = `${s.mode},${s.center.lon},${s.center.lat},${s.center.h},${s.radius},${s.dayStart.getTime()},${s.sky ? s.sky.length : 0}`;
      if (key !== pathKey) { drawPath(s); pathKey = key; }
      drawSun(s);
      viewer.scene.requestRender();
    },
    get state() { return state; },
  };
}
