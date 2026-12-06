import * as Cesium from 'cesium';

/*
 * Render only when something changes (Cesium "request render mode"). Without it Cesium redraws the whole scene
 * every animation frame (~60 per second) even when nothing moves, which keeps the GPU busy (heavy with sun
 * shadows on) and costs smoothness elsewhere.
 *
 * Cesium renders by itself when the camera moves, tiles load, the clock time changes (Sun slider) or the window
 * resizes. It does NOT render for entity changes or for geometry it finishes building in the background
 * (checked in @cesium/engine Scene.js / DataSourceDisplay.js, 2026-12-06), so this module adds those triggers.
 */
export function enableRenderOnDemand(viewer: Cesium.Viewer): () => void {
  const scene = viewer.scene;
  scene.requestRenderMode = true;
  scene.maximumRenderTimeChange = 0; // any clock change renders (the Sun time slider moves the clock)

  // After a change keep rendering briefly: clamped route lines and markers are built asynchronously.
  const TAIL_MS = 1000;
  let until = 0;
  const kick = () => { until = performance.now() + TAIL_MS; scene.requestRender(); };

  // Entities: added, removed, or a property changed (route line positions, markers moved).
  const unwatch = new WeakMap<Cesium.Entity, () => void>();
  const watch = (e: Cesium.Entity) => unwatch.set(e, e.definitionChanged.addEventListener(kick));
  viewer.entities.values.forEach(watch);
  viewer.entities.collectionChanged.addEventListener((_c: Cesium.EntityCollection, added: Cesium.Entity[], removed: Cesium.Entity[]) => {
    added.forEach(watch);
    for (const e of removed) { unwatch.get(e)?.(); unwatch.delete(e); }
    kick();
  });

  // Runs every tick, also when no frame is drawn. The Viewer marks the clock as unable to animate while data
  // sources are still building their primitives: keep rendering until they are done.
  scene.postUpdate.addEventListener(() => {
    if (performance.now() < until || !viewer.clockViewModel.canAnimate) scene.requestRender();
  });

  // UI controls change layers, opacity, lighting, detail...: any input in the page renders (one cheap frame).
  for (const t of ['input', 'change', 'click', 'keydown', 'pointerup', 'wheel']) {
    document.addEventListener(t, kick, { capture: true, passive: true });
  }
  return kick;
}
