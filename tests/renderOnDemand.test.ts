// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Cesium from 'cesium';
import { enableRenderOnDemand } from '../src/renderOnDemand';

/** The parts of a Viewer the module touches, with Cesium's real Event and EntityCollection. */
function fakeViewer() {
  const postUpdate = new Cesium.Event();
  const scene = { requestRenderMode: false, maximumRenderTimeChange: 5, postUpdate, requestRender: vi.fn() };
  const viewer = { scene, entities: new Cesium.EntityCollection(), clockViewModel: { canAnimate: true } };
  return { viewer: viewer as unknown as Cesium.Viewer, scene, tick: () => postUpdate.raiseEvent() };
}

describe('enableRenderOnDemand', () => {
  afterEach(() => vi.useRealTimers());

  it('switches Cesium to request-render mode and renders on clock changes', () => {
    const { viewer, scene } = fakeViewer();
    enableRenderOnDemand(viewer);
    expect(scene.requestRenderMode).toBe(true);
    expect(scene.maximumRenderTimeChange).toBe(0);
  });

  it('renders when an entity is added and when one of its properties changes', () => {
    const { viewer, scene } = fakeViewer();
    enableRenderOnDemand(viewer);
    const e = viewer.entities.add({ position: Cesium.Cartesian3.fromDegrees(8, 46) });
    expect(scene.requestRender).toHaveBeenCalled();
    scene.requestRender.mockClear();
    e.position = new Cesium.ConstantPositionProperty(Cesium.Cartesian3.fromDegrees(8.1, 46));
    expect(scene.requestRender).toHaveBeenCalled();
  });

  it('stops listening to removed entities', () => {
    const { viewer, scene } = fakeViewer();
    enableRenderOnDemand(viewer);
    const e = viewer.entities.add({ position: Cesium.Cartesian3.fromDegrees(8, 46) });
    viewer.entities.remove(e);
    scene.requestRender.mockClear();
    e.position = new Cesium.ConstantPositionProperty(Cesium.Cartesian3.fromDegrees(9, 46));
    expect(scene.requestRender).not.toHaveBeenCalled();
  });

  it('keeps rendering for about a second after a change (async geometry), then stops', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { viewer, scene, tick } = fakeViewer();
    enableRenderOnDemand(viewer);
    viewer.entities.add({ position: Cesium.Cartesian3.fromDegrees(8, 46) });
    scene.requestRender.mockClear();
    vi.advanceTimersByTime(500); tick();
    expect(scene.requestRender).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(700); tick();
    expect(scene.requestRender).toHaveBeenCalledTimes(1); // tail over: idle ticks draw nothing
  });

  it('keeps rendering while data sources are still building (clock cannot animate)', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { viewer, scene, tick } = fakeViewer();
    enableRenderOnDemand(viewer);
    vi.advanceTimersByTime(5000);
    (viewer.clockViewModel as { canAnimate: boolean }).canAnimate = false;
    tick();
    expect(scene.requestRender).toHaveBeenCalled();
  });

  it('renders on UI input (layer switches, sliders)', () => {
    const { viewer, scene } = fakeViewer();
    enableRenderOnDemand(viewer);
    scene.requestRender.mockClear();
    document.body.dispatchEvent(new Event('change', { bubbles: true }));
    expect(scene.requestRender).toHaveBeenCalled();
  });
});
