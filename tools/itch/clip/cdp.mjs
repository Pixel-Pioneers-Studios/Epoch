// Shared: a Vite server that exposes the game, Chrome over CDP, and a page handle.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function open({ headed = false, w = 1280, h = 720 } = {}) {
  const { createServer } = await import(pathToFileURL(join(ROOT, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href);
  const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0, strictPort: false },
    plugins: [{ name: 'expose-game', transform(code, id) { if (id.endsWith('/src/main.ts')) return code + '\n;window.__game = () => game;\n'; } }] });
  await server.listen();
  const base = server.resolvedUrls.local[0];
  const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const chrome = spawn(CHROME, [
    ...(headed ? [] : ['--headless=new']), '--remote-debugging-port=0', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'epoch-clip-'))}`,
    `--window-size=${w},${h + 92}`, '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required', '--auto-accept-this-tab-capture', '--hide-scrollbars', 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  const port = await new Promise((res, rej) => { let b = ''; chrome.stderr.on('data', (d) => { b += d; const m = b.match(/DevTools listening on ws:\/\/[^:]+:(\d+)/); if (m) res(m[1]); }); setTimeout(() => rej(new Error('no chrome\n' + b)), 20000); });
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0; const pending = new Map(); const logs = [];
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') logs.push('EXC ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 300));
    else if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) logs.push(m.params.type + ' ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  /** Run a function in the page (as if from a user gesture) and return its JSON value. */
  const page = async (fn, ...args) => {
    const r = await send('Runtime.evaluate', { expression: `(${fn.toString()})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  };
  await send('Runtime.enable'); await send('Page.enable');
  const fit = async () => {
  // Size the real window until the page itself is w x h: tab capture records the real surface, not an emulated one.
  const { windowId } = await send('Browser.getWindowForTarget');
  let size = null;
  for (let i = 0; i < 6; i++) {
    size = (await send('Runtime.evaluate', { expression: 'JSON.stringify([innerWidth, innerHeight, devicePixelRatio])', returnByValue: true })).result.value;
    const [iw, ih] = JSON.parse(size); if (iw === w && ih === h) break;
    const { bounds } = await send('Browser.getWindowForTarget');
    await send('Browser.setWindowBounds', { windowId, bounds: { width: bounds.width + (w - iw), height: bounds.height + (h - ih) } }); await sleep(300);
  }
  console.log('page size', size);
  };
  await fit();
  const close = async () => { try { ws.close(); } catch {} chrome.kill(); await server.close(); };
  return { base, send, page, logs, close, fit };
}
