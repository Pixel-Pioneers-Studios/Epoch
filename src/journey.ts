import { JOURNEY, PLACES, type PlaceId } from './place';
import { num } from './lang';
import { yearsInto } from './epochs';

/**
 * The walk from one land to the next, drawn on a map over the loading of the new one: a route inked across the real
 * country between the two, while the years and the reason go by. It stays until the world behind it is ready and there has
 * been time to read it; then any key goes on.
 */
interface Trip { from: PlaceId; to: PlaceId; epoch: number }

const NS = 'http://www.w3.org/2000/svg';
const W = 1000, H = 640;
// Longitude 22..52, latitude 42..26, squeezed the way a map at 35 north is.
const X = (lon: number) => ((lon - 22) / 30) * W;
const Y = (lat: number) => ((42 - lat) / 16.2) * H;
const line = (pts: number[]) => { let d = ''; for (let i = 0; i < pts.length; i += 2) d += `${i ? 'L' : 'M'}${X(pts[i]).toFixed(1)} ${Y(pts[i + 1]).toFixed(1)}`; return d; };
/** The same through rounded corners. */
const curve = (pts: number[]) => {
  let d = `M${X(pts[0])} ${Y(pts[1])}`;
  for (let i = 2; i < pts.length - 2; i += 2) d += `Q${X(pts[i])} ${Y(pts[i + 1])} ${X((pts[i] + pts[i + 2]) / 2)} ${Y((pts[i + 1] + pts[i + 3]) / 2)}`;
  return `${d}L${X(pts[pts.length - 2])} ${Y(pts[pts.length - 1])}`;
};

// Seas, traced coarsely from the real coasts (lon, lat).
const SEAS = [
  // The eastern Mediterranean and the Aegean.
  [20, 43, 23.5, 40.3, 24.5, 40.9, 26.1, 40.7, 26.3, 39.5, 26.8, 38.5, 27.3, 37.2, 28.2, 36.7, 29.7, 36.2, 30.7, 36.8, 32.2, 36.1, 33.7, 36.2, 34.6, 36.7, 35.6, 36.6, 35.9, 35.9, 35.8, 34.8, 35.4, 33.8, 34.9, 32.7, 34.4, 31.5, 33.2, 31.1, 32.2, 31.3, 31, 31.55, 29.8, 31, 28.5, 31, 26.5, 31.4, 25, 31.6, 23, 32.5, 20, 32],
  // The Red Sea's two arms, and the Gulf, which reached further inland then.
  [32.5, 29.9, 33.2, 28.6, 34.2, 27.7, 34.5, 28.2, 34.95, 29.5, 35, 28, 36, 26.5, 36.8, 25, 34, 25, 33.5, 27.3, 32.6, 28.9],
  [46.6, 30.9, 47.8, 30.6, 49, 30.3, 50.2, 30, 51, 28.8, 52, 27.6, 53, 27, 53, 25, 50.5, 25, 50, 26.6, 49, 27.5, 48.3, 28.6, 47.7, 29.4, 47, 30.2],
  // The Black Sea and the Caspian.
  [27.8, 43, 28.2, 41.5, 29.2, 41.2, 31.3, 41.2, 33.3, 42, 35, 42.1, 36.5, 41.3, 38.5, 41, 40.5, 41.1, 41.6, 41.6, 41.6, 43],
  [49, 43, 49.5, 41, 49.4, 39.5, 48.9, 38.3, 50, 37.4, 51.5, 36.7, 53, 36.8, 53, 43],
];
const ISLANDS = [
  [32.3, 35, 32.9, 35.3, 34.5, 35.7, 33.9, 35, 33, 34.6, 32.4, 34.7],
  [23.5, 35.5, 24.8, 35.4, 26.3, 35.2, 25.7, 35, 24.7, 34.9, 23.6, 35.2],
  [20, 41, 22.8, 40.4, 23, 39.2, 24, 38.2, 23.1, 37.3, 22.9, 36.5, 21.8, 36.7, 20, 38.5],
];
const RIVERS = [
  [39.5, 39, 38.8, 38, 38, 37, 38.3, 36, 40.2, 35.2, 41.5, 34.3, 43, 33.5, 44.3, 32.4, 45.6, 31.3, 46.8, 30.9],
  [40.2, 38.4, 41.2, 37.5, 42.5, 36.8, 43.3, 35.8, 43.7, 34.6, 44.4, 33.3, 45.5, 32.6, 46.2, 32, 47, 30.9],
  [32.7, 24, 32.5, 26, 31.2, 27.4, 30.8, 29, 31.2, 30.1, 30.5, 31.4],
  [35.6, 33.2, 35.57, 32.6, 35.55, 31.7],
];
/** The way they went, by the land they were going to: along water, and round the desert. */
const ROADS: Record<PlaceId, number[]> = {
  valley: [],
  crescent: [35.6, 33, 36.2, 34.2, 36.7, 35.6, 37.6, 36.6, 38.8, 37.2, 39.8, 37.8],
  rivers: [39.8, 37.8, 39.6, 36.5, 40.6, 35.2, 42, 34.2, 43.6, 33.1, 44.6, 32, 45.6, 31.3],
  coast: [45.6, 31.3, 44, 32.8, 42, 34.1, 40.4, 35.1, 38.3, 35.9, 36.9, 36, 35.95, 35.75],
  aegean: [35.95, 35.75, 34.2, 35.95, 32.4, 35.7, 30.4, 35.9, 28.3, 35.9, 26.6, 36.6, 25.2, 37.2, 24.1, 37.5, 23.7, 38],
};

function el<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, at: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v));
  parent.appendChild(e);
  return e;
}

export function pendingJourney(): Trip | null {
  try {
    const t = JSON.parse(sessionStorage.getItem(JOURNEY) ?? 'null') as Trip | null;
    sessionStorage.removeItem(JOURNEY);
    return t && t.from in PLACES && t.to in PLACES ? t : null;
  } catch { return null; }
}

/** Draw it. Returns what to call when the land is ready: it resolves when the player goes on. */
export function showJourney(t: Trip): () => Promise<void> {
  const to = PLACES[t.to], from = PLACES[t.from];
  const box = document.createElement('div');
  box.id = 'journey';
  box.innerHTML = `<div class="j-text"><p class="j-years"></p><h2>${to.name}</h2><p class="j-story">${to.journey}</p><button class="menu-btn j-go" disabled>${t.epoch === 5 ? 'The ship sails on…' : 'The road goes on…'}</button></div>`;
  const svg = el(box, 'svg', { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true' });
  box.prepend(svg);
  const defs = el(svg, 'defs', {});
  defs.innerHTML = `<filter id="j-ink" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="4" seed="7"/><feDisplacementMap in="SourceGraphic" scale="13"/></filter>
    <filter id="j-hide"><feTurbulence type="fractalNoise" baseFrequency="0.006 0.009" numOctaves="5" seed="3"/><feColorMatrix values="0 0 0 0 0.62  0 0 0 0 0.48  0 0 0 0 0.30  0.9 0 0 0 -0.18"/></filter>
    <radialGradient id="j-edge" cx="50%" cy="48%" r="62%"><stop offset="45%" stop-color="#1a1009" stop-opacity="0"/><stop offset="100%" stop-color="#0b0603" stop-opacity="0.88"/></radialGradient>`;
  el(svg, 'rect', { x: -400, y: -400, width: W + 800, height: H + 800, fill: '#cda873' });
  el(svg, 'rect', { x: -400, y: -400, width: W + 800, height: H + 800, filter: 'url(#j-hide)' });
  const ink = el(svg, 'g', { filter: 'url(#j-ink)' });
  for (const s of SEAS) el(ink, 'path', { d: `${line(s)}Z`, fill: '#6f7f72', 'fill-opacity': 0.5, stroke: '#4a3420', 'stroke-width': 3, 'stroke-linejoin': 'round' });
  for (const s of ISLANDS) el(ink, 'path', { d: `${line(s)}Z`, fill: '#cda873', stroke: '#4a3420', 'stroke-width': 2.4 });
  for (const r of RIVERS) el(ink, 'path', { d: curve(r), fill: 'none', stroke: '#51645c', 'stroke-width': 4, 'stroke-linecap': 'round', opacity: 0.85 });
  // Mountains, as anybody would draw them.
  const hills = [36.5, 37.4, 34.5, 37.3, 32.4, 37, 41.4, 38.6, 43.2, 38.2, 44.8, 37, 45.9, 35.7, 47, 34.4, 48.4, 33.2, 49.8, 32, 36.1, 34.1, 38.3, 39.6, 35.5, 39.6, 42.6, 40.2, 46.5, 39.5, 34, 28.6];
  for (let i = 0; i < hills.length; i += 2) {
    const x = X(hills[i]), y = Y(hills[i + 1]), s = 13 + (i % 5) * 2;
    el(ink, 'path', { d: `M${x - s} ${y + s * 0.6}L${x} ${y - s * 0.7}L${x + s} ${y + s * 0.6}M${x} ${y - s * 0.7}l${s * 0.25} ${s * 0.7}`, fill: 'none', stroke: '#5a4128', 'stroke-width': 2.6, 'stroke-linecap': 'round', opacity: 0.7 });
  }
  const road = el(ink, 'path', { d: curve(ROADS[t.to]), fill: 'none', stroke: '#8c2f1c', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-dasharray': '2 15' });
  const len = road.getTotalLength?.() || 600;
  const mask = el(defs, 'mask', { id: 'j-mask', maskUnits: 'userSpaceOnUse', x: -100, y: -100, width: W + 200, height: H + 200 });
  const shown = el(mask, 'path', { d: curve(ROADS[t.to]), fill: 'none', stroke: '#fff', 'stroke-width': 40, 'stroke-dasharray': `${len + 40}`, 'stroke-dashoffset': `${len + 40}` });
  road.setAttribute('mask', 'url(#j-mask)');
  const label = (p: typeof to, cls: string, dy: number) => {
    const [x, y] = [X(p.at[0]), Y(p.at[1])];
    el(svg, 'circle', { cx: x, cy: y, r: 8, fill: '#8c2f1c', class: cls });
    const s = el(svg, 'text', { x, y: y + dy, 'text-anchor': 'middle', class: `j-name ${cls}` });
    s.textContent = p.name;
  };
  label(from, '', 34);
  label(to, 'j-to', t.to === 'crescent' ? -24 : 36);
  const you = el(svg, 'circle', { r: 7, fill: '#f6e7c4', stroke: '#5a1c10', 'stroke-width': 3 });
  el(svg, 'rect', { x: -400, y: -400, width: W + 800, height: H + 800, fill: 'url(#j-edge)' });
  document.body.appendChild(box);

  const years = box.querySelector('.j-years') as HTMLElement, go = box.querySelector('.j-go') as HTMLButtonElement;
  const [y0, y1] = yearsInto(t.epoch), LONG = 7000, t0 = performance.now();
  let ready: (() => void) | null = null, done = false;
  const tick = () => {
    if (done) return;
    const k = Math.min(1, (performance.now() - t0) / LONG), e = k * k * (3 - 2 * k);
    shown.setAttribute('stroke-dashoffset', `${(len + 40) * (1 - e)}`);
    const p = road.getPointAtLength?.(len * e);
    if (p) { you.setAttribute('cx', `${p.x}`); you.setAttribute('cy', `${p.y}`); }
    const y = Math.round(y0 * (y1 / y0) ** e);
    years.textContent = `${num(y > 20000 ? Math.round(y / 1000) * 1000 : y)} BCE`;
    box.classList.toggle('there', k >= 0.97);
    if (k >= 1 && ready && go.disabled) { go.disabled = false; go.textContent = t.epoch === 5 ? 'Go ashore' : 'Walk in'; go.focus(); }
    requestAnimationFrame(tick);
  };
  tick();
  return () => new Promise<void>((resolve) => {
    ready = () => {
      if (done) return;
      done = true;
      removeEventListener('keydown', key);
      box.classList.add('gone');
      setTimeout(() => box.remove(), 900);
      resolve();
    };
    const key = (ev: KeyboardEvent) => { if (!go.disabled && (ev.key === 'Enter' || ev.key === ' ' || ev.key.toLowerCase() === 'e')) { ev.preventDefault(); ready!(); } };
    go.onclick = () => ready!();
    addEventListener('keydown', key);
  });
}
