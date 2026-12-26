/**
 * The loading screen: everything the game will need is fetched, unpacked and built before the title appears, so nothing
 * loads while you play. Models are kept in the browser's own storage after the first visit, so from then on they come
 * off the player's disk instead of the network. Nobody has to choose this or manage it: a changed model has a new
 * fingerprint (vite.config.ts), is fetched again, and the old copy is thrown away.
 */
declare const __MODELS__: Record<string, { size: number; hash: string }>;

const $ = (id: string) => document.getElementById(id)!;
const STORE = 'epoch-models';
// While developing, models are rebuilt under a running server, whose fingerprints are from when it started.
const KEEP = !import.meta.env.DEV && 'caches' in window;

const url = (name: string) => `${import.meta.env.BASE_URL}models/${name}${KEEP ? `?v=${__MODELS__[name]?.hash ?? ''}` : ''}`;

/** How much of the bar each part fills: roughly how long each takes on a first visit. */
const PARTS = { models: 0.62, sounds: 0.18, world: 0.2 };
type Part = keyof typeof PARTS;
const at: Record<Part, number> = { models: 0, sounds: 0, world: 0 };

export function progress(part: Part, f: number, what?: string): void {
  at[part] = Math.max(at[part], Math.min(1, f));
  const all = (Object.keys(PARTS) as Part[]).reduce((s, p) => s + PARTS[p] * at[p], 0);
  // Models fetched later (Sovereign's) report here after the loading screen is gone.
  const fill = document.getElementById('load-fill'), label = document.getElementById('load-what');
  if (fill) fill.style.transform = `scaleX(${all.toFixed(3)})`;
  if (what && label) label.textContent = what;
}

let total = Object.values(__MODELS__).reduce((s, m) => s + m.size, 0);
let got = 0;
/** These are not part of this load: the bar fills without them. */
export function leaveOut(names: string[]): void { for (const n of names) total -= __MODELS__[n]?.size ?? 0; }
const count = (bytes: number) => { got += bytes; progress('models', got / total); };

/** One model's bytes: from the player's disk if this exact version is there, otherwise downloaded and kept. */
export async function modelFile(name: string): Promise<ArrayBuffer> {
  const u = url(name);
  // Storage can be full, blocked or private: then it is simply a download every time.
  const store = KEEP ? await caches.open(STORE).catch(() => null) : null;
  const kept = await store?.match(u).catch(() => undefined);
  if (kept) {
    const data = await kept.arrayBuffer();
    count(data.byteLength);
    return data;
  }
  const res = await fetch(u);
  if (!res.ok || !res.body) throw new Error(`${name}: ${res.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (const r = res.body.getReader(); ;) {
    const { done, value } = await r.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    count(value.length);
  }
  const data = new Uint8Array(size);
  let o = 0;
  for (const c of chunks) { data.set(c, o); o += c.length; }
  await store?.put(u, new Response(data)).catch(() => {});
  return data.buffer;
}

/** Throw away copies of models that have since changed. */
export async function tidy(): Promise<void> {
  if (!KEEP) return;
  try {
    const store = await caches.open(STORE);
    const now = new Set(Object.keys(__MODELS__).map((n) => new URL(url(n), location.href).href));
    for (const r of await store.keys()) if (!now.has(r.url)) await store.delete(r);
  } catch { /* nothing kept, nothing to tidy */ }
}

/** Let the browser draw the bar before the next heavy piece of work (or after a moment, in a tab nobody is looking at). */
export const breathe = () => new Promise<void>((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); })); });

export function loaded(): void {
  const el = $('loading');
  el.classList.add('done');
  setTimeout(() => el.remove(), 700);
}

export function failed(e: unknown): void {
  console.error(e);
  $('load-what').textContent = 'The game could not finish loading. Check your connection and try again.';
  const b = $('load-retry');
  b.classList.remove('hidden');
  b.onclick = () => location.reload();
}
