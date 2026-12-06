import './base';
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-semi-condensed/600.css';
import './style.css';
import { createMap, loadDetail, setDetail, type DetailLevel } from './map';
import { RouteManager } from './routes';
import { HutSearch } from './huts';
import { initSearch } from './search';
import { initCompass, initInfoBar } from './hud';
import { initSun } from './sun';
import { initBivyPanel } from './bivyPanel';
import { MAPTILER_KEY, TRACESTRACK_KEY } from './config';
import { enableRenderOnDemand } from './renderOnDemand';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const ctx = createMap();
const kickRender = enableRenderOnDemand(ctx.viewer);

// Missing-key banner (keys come from .env, see .env.example).
const missing = [!MAPTILER_KEY && 'VITE_MAPTILER_KEY (3D terrain + satellite)', !TRACESTRACK_KEY && 'VITE_TRACESTRACK_KEY (Topo overlay)'].filter(Boolean);
if (missing.length) {
  const b = $('banner');
  b.hidden = false;
  b.textContent = `Missing in .env: ${missing.join(', ')}. Copy .env.example to .env, add your keys and restart.`;
}

// Layer controls
const ovToggle = $<HTMLInputElement>('ovToggle'), ovOpacity = $<HTMLInputElement>('ovOpacity'), baseToggle = $<HTMLInputElement>('baseToggle');
ovToggle.disabled = ovOpacity.disabled = !ctx.overlay;
baseToggle.disabled = !ctx.base;
ovToggle.onchange = () => { if (ctx.overlay) ctx.overlay.show = ovToggle.checked; };
ovOpacity.oninput = () => { if (ctx.overlay) ctx.overlay.alpha = parseFloat(ovOpacity.value); };
baseToggle.onchange = () => { if (ctx.base) ctx.base.show = baseToggle.checked; };
const detailSelect = $<HTMLSelectElement>('detailSelect');
detailSelect.value = loadDetail();
detailSelect.onchange = () => setDetail(ctx.viewer, detailSelect.value as DetailLevel);

const routes = new RouteManager(ctx);
const huts = new HutSearch(ctx.viewer);
initSearch(huts, routes, ctx.viewer);
const sun = initSun(ctx);
initBivyPanel(sun);
initCompass(ctx.viewer);
initInfoBar(ctx.viewer);

// Tool rail: one drawer open at a time; clicking the open tool (or ✕) closes it. Remembered between visits.
const TOOL_KEY = 'mountainMap.tool';
const panel = $('panel');
const tools = [...document.querySelectorAll<HTMLButtonElement>('#rail .tool')];
function openTool(name: string | null) {
  for (const b of tools) {
    const on = b.dataset.tool === name;
    b.setAttribute('aria-expanded', String(on));
    $(`pane-${b.dataset.tool}`).hidden = !on;
  }
  panel.hidden = !name;
  document.body.classList.toggle('drawer-open', !!name);
  try { if (name) localStorage.setItem(TOOL_KEY, name); else localStorage.removeItem(TOOL_KEY); } catch { /* storage blocked */ }
}
for (const b of tools) b.onclick = () => openTool(b.getAttribute('aria-expanded') === 'true' ? null : b.dataset.tool!);
for (const c of panel.querySelectorAll<HTMLButtonElement>('.pane .close')) c.onclick = () => openTool(null);
let lastTool: string | null = null;
try { lastTool = localStorage.getItem(TOOL_KEY); } catch { /* storage blocked */ }
openTool(window.innerWidth >= 700 && tools.some((b) => b.dataset.tool === lastTool) ? lastTool : null);

(window as unknown as { mountainMap: unknown }).mountainMap = { ...ctx, routes, huts, sun, kickRender }; // handy for console debugging and browser tests
