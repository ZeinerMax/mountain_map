import * as Cesium from 'cesium';
import { sunPosition, sunTimes } from './sunCalc';

/*
 * "Stand here": first-person view at a picked spot. The camera stays at eye height; dragging turns the head,
 * the mouse wheel narrows the field of view (binoculars), arrow keys turn too, Esc or "Back to map" returns.
 */

/** Start direction in degrees: towards the sun by day, towards sunrise at night, south in polar night. */
export function facing(now: Date, day: Date, lat: number, lon: number): { heading: number; pitch: number } {
  const p = sunPosition(now, lat, lon);
  if (p.altitude > -1) return { heading: p.azimuth, pitch: Math.min(15, Math.max(-5, p.altitude - 5)) };
  const { rise } = sunTimes(day, lat, lon);
  return { heading: rise ? sunPosition(rise, lat, lon).azimuth : 180, pitch: 0 };
}

const EYE_M = 2; // above the rendered ground (rendered terrain can sit a bit above the sampled height)
const DEFAULT_FOV = Math.PI / 3;
const FOV_MIN = Cesium.Math.toRadians(8), FOV_MAX = Cesium.Math.toRadians(100);

export function createFirstPerson(viewer: Cesium.Viewer, onChange: (active: boolean) => void) {
  const cam = viewer.camera;
  const ssc = viewer.scene.screenSpaceCameraController;
  const frustum = cam.frustum as Cesium.PerspectiveFrustum;
  let saved: { position: Cesium.Cartesian3; heading: number; pitch: number; roll: number; fov: number } | undefined;
  let handler: Cesium.ScreenSpaceEventHandler | undefined;
  let active = false;

  const look = (heading: number, pitch: number) => {
    cam.setView({
      orientation: { heading, pitch: Cesium.Math.clamp(pitch, Cesium.Math.toRadians(-85), Cesium.Math.toRadians(85)), roll: 0 },
    });
    viewer.scene.requestRender();
  };
  const onKey = (e: KeyboardEvent) => {
    if (!active) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const step = Cesium.Math.toRadians(e.shiftKey ? 15 : 3);
    if (e.key === 'Escape') exit();
    else if (e.key === 'ArrowLeft') look(cam.heading - step, cam.pitch);
    else if (e.key === 'ArrowRight') look(cam.heading + step, cam.pitch);
    else if (e.key === 'ArrowUp') look(cam.heading, cam.pitch + step);
    else if (e.key === 'ArrowDown') look(cam.heading, cam.pitch - step);
    else return;
    e.preventDefault();
  };
  window.addEventListener('keydown', onKey);

  // Finer terrain tiles keep arriving after the flight (on steep ground the surface can rise or drop several
  // metres), so hold the eye EYE_M above the ground actually rendered under the camera, every frame.
  let spotPos: Cesium.Cartographic | undefined;
  viewer.scene.preRender.addEventListener(() => {
    if (!active || !spotPos || flying) return;
    const g = viewer.scene.globe.getHeight(spotPos);
    if (g == null) return;
    const want = g + EYE_M;
    if (Math.abs(cam.positionCartographic.height - want) < 0.05) return;
    cam.setView({ destination: Cesium.Cartesian3.fromRadians(spotPos.longitude, spotPos.latitude, want), orientation: { heading: cam.heading, pitch: cam.pitch, roll: 0 } });
  });
  let flying = false;

  function enter(spot: { lon: number; lat: number; ground: number }, dir: { heading: number; pitch: number }) {
    if (!active) {
      saved = { position: cam.positionWC.clone(), heading: cam.heading, pitch: cam.pitch, roll: cam.roll, fov: frustum.fov ?? DEFAULT_FOV };
    }
    active = true;
    ssc.enableInputs = false;
    const rendered = viewer.scene.globe.getHeight(Cesium.Cartographic.fromDegrees(spot.lon, spot.lat));
    const h = Math.max(spot.ground, rendered ?? -Infinity) + EYE_M;
    spotPos = Cesium.Cartographic.fromDegrees(spot.lon, spot.lat);
    flying = true;
    const landed = () => { flying = false; viewer.scene.requestRender(); };
    cam.flyTo({
      complete: landed, cancel: landed,
      destination: Cesium.Cartesian3.fromDegrees(spot.lon, spot.lat, h),
      orientation: { heading: Cesium.Math.toRadians(dir.heading), pitch: Cesium.Math.toRadians(dir.pitch), roll: 0 },
      duration: 2,
    });
    handler?.destroy();
    handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    let drag: Cesium.Cartesian2 | undefined;
    handler.setInputAction((e: { position: Cesium.Cartesian2 }) => { drag = e.position.clone(); }, Cesium.ScreenSpaceEventType.LEFT_DOWN);
    handler.setInputAction(() => { drag = undefined; }, Cesium.ScreenSpaceEventType.LEFT_UP);
    handler.setInputAction((e: { endPosition: Cesium.Cartesian2 }) => {
      if (!drag) return;
      const c = viewer.scene.canvas;
      // Drag the view like grabbing the landscape: one canvas width = the horizontal field of view.
      const hfov = 2 * Math.atan(Math.tan((frustum.fov ?? DEFAULT_FOV) / 2) * Math.max(1, c.clientWidth / c.clientHeight));
      const vfov = 2 * Math.atan(Math.tan((frustum.fov ?? DEFAULT_FOV) / 2) * Math.min(1, c.clientHeight / c.clientWidth));
      const dx = e.endPosition.x - drag.x, dy = e.endPosition.y - drag.y;
      drag = e.endPosition.clone();
      look(cam.heading - (dx / c.clientWidth) * hfov, cam.pitch + (dy / c.clientHeight) * vfov);
    }, Cesium.ScreenSpaceEventType.MOUSE_MOVE);
    handler.setInputAction((delta: number) => {
      frustum.fov = Cesium.Math.clamp((frustum.fov ?? DEFAULT_FOV) * Math.exp(-delta / 1200), FOV_MIN, FOV_MAX);
      viewer.scene.requestRender();
    }, Cesium.ScreenSpaceEventType.WHEEL);
    onChange(true);
  }

  function exit() {
    if (!active) return;
    active = false;
    flying = false;
    handler?.destroy();
    handler = undefined;
    ssc.enableInputs = true;
    if (saved) {
      frustum.fov = saved.fov;
      cam.flyTo({ destination: saved.position, orientation: { heading: saved.heading, pitch: saved.pitch, roll: saved.roll }, duration: 1.5 });
    }
    onChange(false);
  }

  /** Turn the head towards a direction (degrees); no-op outside first person. */
  function face(dir: { heading: number; pitch: number }) {
    if (active && !flying) look(Cesium.Math.toRadians(dir.heading), Cesium.Math.toRadians(dir.pitch));
  }

  return { enter, exit, face, get active() { return active; } };
}
