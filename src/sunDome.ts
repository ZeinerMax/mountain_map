import * as Cesium from 'cesium';
import { sunMargin, type Skyline } from './horizon';
import { sunPosition } from './sunCalc';

/*
 * 3D sun-path dome: the day's sun path as an arc around a spot, hour marks, a glowing sun at the slider time and
 * a ray from the sun to the spot (yellow = in sun, grey = hidden by terrain). Drawn on top of the terrain.
 */

export interface DomeState {
  center: { lon: number; lat: number; h: number };
  sky?: Skyline; // with a picked spot: visibility from the real skyline; otherwise sun above the flat horizon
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
  // Arc, ring and ray are dense dots in point collections: drawn at once and always on top of the terrain.
  // (Entity polylines are built in the background and sometimes did not appear at all in testing.)
  const pathDots = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection());
  const rayDots = viewer.scene.primitives.add(new Cesium.PointPrimitiveCollection());
  const ON_TOP = Number.POSITIVE_INFINITY;
  const img = sunImage();
  let ball: Cesium.Entity | undefined;
  let state: DomeState | undefined;
  let pathKey = '';

  const visible = (s: DomeState, t: Date) =>
    s.sky ? sunMargin(s.sky, t, s.center.lat, s.center.lon) > 0 : sunPosition(t, s.center.lat, s.center.lon).altitude > -0.833;

  /** World position for a sun direction, `r` metres from the centre. */
  function at(s: DomeState, az: number, alt: number, r = s.radius): Cesium.Cartesian3 {
    const frame = Cesium.Transforms.eastNorthUpToFixedFrame(Cesium.Cartesian3.fromDegrees(s.center.lon, s.center.lat, s.center.h));
    const a = Cesium.Math.toRadians(az), e = Cesium.Math.toRadians(alt);
    const local = new Cesium.Cartesian3(r * Math.cos(e) * Math.sin(a), r * Math.cos(e) * Math.cos(a), r * Math.sin(e));
    return Cesium.Matrix4.multiplyByPoint(frame, local, new Cesium.Cartesian3());
  }

  const dot = (c: Cesium.PointPrimitiveCollection, position: Cesium.Cartesian3, color: Cesium.Color, pixelSize: number) =>
    c.add({ position, color, pixelSize, disableDepthTestDistance: ON_TOP });

  function clearPath() { for (const e of pathEntities) viewer.entities.remove(e); pathEntities.length = 0; pathDots.removeAll(); }

  function drawPath(s: DomeState) {
    clearPath();
    // Sun path every 2 minutes while above the horizon: yellow where the spot is in sun, grey where it is hidden.
    for (let t = s.dayStart.getTime(); t <= s.dayEnd.getTime(); t += 120000) {
      const d = new Date(t);
      const p = sunPosition(d, s.center.lat, s.center.lon);
      if (p.altitude < 0) continue;
      const v = visible(s, d), pos = at(s, p.azimuth, p.altitude);
      dot(pathDots, pos, v ? SUN : HIDDEN, v ? 4 : 3);
      if (d.getMinutes() === 0) {
        pathEntities.push(viewer.entities.add({
          position: pos,
          point: { pixelSize: 5, color: v ? SUN : HIDDEN, disableDepthTestDistance: Number.POSITIVE_INFINITY },
          label: {
            text: String(d.getHours()), font: '12px system-ui', fillColor: Cesium.Color.WHITE, outlineColor: Cesium.Color.BLACK, outlineWidth: 3,
            style: Cesium.LabelStyle.FILL_AND_OUTLINE, pixelOffset: new Cesium.Cartesian2(0, -12), disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        }));
      }
    }
    // Horizon ring (faint) so the arc has a visual base.
    for (let az = 0; az < 360; az += 2) dot(pathDots, at(s, az, 0), Cesium.Color.WHITE.withAlpha(0.35), 2);
  }

  function clearSun() {
    if (ball) viewer.entities.remove(ball);
    rayDots.removeAll();
    ball = undefined;
  }
  function drawSun(s: DomeState) {
    clearSun();
    const p = sunPosition(s.now, s.center.lat, s.center.lon);
    if (p.altitude < -1) return; // night: no sun to show
    const v = visible(s, s.now);
    const pos = at(s, p.azimuth, Math.max(0, p.altitude));
    ball = viewer.entities.add({
      position: pos,
      billboard: { image: img, width: v ? 44 : 30, height: v ? 44 : 30, color: v ? Cesium.Color.WHITE : Cesium.Color.WHITE.withAlpha(0.5), disableDepthTestDistance: Number.POSITIVE_INFINITY },
    });
    // Ray from the sun to the spot.
    const base = Cesium.Cartesian3.fromDegrees(s.center.lon, s.center.lat, s.center.h);
    for (let i = 1; i < 40; i++) dot(rayDots, Cesium.Cartesian3.lerp(pos, base, i / 40, new Cesium.Cartesian3()), v ? SUN : HIDDEN, v ? 3 : 2);
    dot(rayDots, base, v ? SUN : HIDDEN, 8);
  }

  return {
    update(s?: DomeState) {
      state = s;
      if (!s) { clearPath(); clearSun(); pathKey = ''; viewer.scene.requestRender(); return; }
      const key = `${s.center.lon},${s.center.lat},${s.radius},${s.dayStart.getTime()},${s.sky ? s.sky.length : 0}`;
      if (key !== pathKey) { drawPath(s); pathKey = key; }
      drawSun(s);
      viewer.scene.requestRender();
    },
    get state() { return state; },
  };
}
