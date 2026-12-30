import { execFileSync, spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

/*
 * The itch.io build as itch serves it: dist-itch/ from a nested folder on one host (http://localhost:P/html/123456/), shown in
 * an iframe on a page from another site (http://127.0.0.1:Q/), the way itch.io frames html-classic.itch.zone. Different
 * sites, so Chrome gives the frame its own process and partitioned storage, as it does on itch.
 *
 * This scenario does not use the harness's page (that is the dev server in ?playtest mode, with pointer lock switched off).
 * It builds dist-itch (npm run build:itch), runs its own two servers and its own headless Chrome, and drives the real
 * production page from outside, through the DOM, as a player would. The servers count every request and every byte.
 *
 * The outer page is itch's own markup for an HTML game, read from https://wronglysod.itch.io/epoch on 2026-12-29: a 960x540
 * div.game_frame holding a fullscreen button and a placeholder whose data-iframe is the frame (no sandbox; the allow list below);
 * its Run game button swaps the placeholder for the frame and focuses the frame 100 ms later, and the fullscreen button
 * fullscreens the frame. Not covered here: a real mouse (pointer lock is asked for by a dispatched click, which Chrome treats
 * as the player's). 108-itch-lock does that in a headed window with input from macOS.
 */

const ROOT = new URL('../../../', import.meta.url).pathname;
// EPOCH_ITCH_DIST serves a build made elsewhere (another commit's, to compare), without building.
export const DIST = process.env.EPOCH_ITCH_DIST ?? join(ROOT, 'dist-itch');
export const NEST = '/html/123456/';
export const CHROME = process.env.CHROME ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium'].find(existsSync);
/** What a new player may download before the first playable frame of Epoch I (see DEVLOG 2026-12-25, first-load weight). */
export const FIRST_PLAY_BUDGET = 32e6;

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };

/** The game's host: only files under NEST; everything else is a 404, and written down. */
export function gameServer(log) {
  return createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const entry = { path, t: Date.now(), bytes: 0, status: 404 };
    log.push(entry);
    if (!path.startsWith(NEST)) { res.writeHead(404).end(); return; }
    const rel = normalize(path.slice(NEST.length) || 'index.html');
    const file = join(DIST, rel.endsWith('/') ? rel + 'index.html' : rel);
    if (!file.startsWith(DIST) || !existsSync(file) || statSync(file).isDirectory()) { res.writeHead(404).end(); return; }
    const data = readFileSync(file);
    entry.status = 200;
    entry.bytes = data.length;
    // itch.zone serves with caching on; the model store is the game's own, so this is no-store to see what the game keeps itself.
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': data.length, 'cache-control': 'no-store' });
    res.end(data);
  });
}

/** itch's page (see above): the frame comes only from Run game. The game frame's box is at 20,20; Run game at its middle (500,290). */
const IFRAME = (src) => `<iframe id="game_drop" src="${src}" frameborder="0" allow="autoplay; fullscreen *; geolocation; microphone; camera; midi; monetization; `
  + `xr-spatial-tracking; gamepad; gyroscope; accelerometer; xr; cross-origin-isolated; web-share" allowtransparency="true" allowfullscreen="true" `
  + `webkitallowfullscreen="true" mozallowfullscreen="true" msallowfullscreen="true" scrolling="no"></iframe>`;
export const RUN_GAME = { x: 500, y: 290 };
export const outerPage = (src) => `<!doctype html><html><head><style>
body { margin: 0; background: #222 } .game_frame { position: absolute; left: 20px; top: 20px; background: #191919 }
.game_frame iframe { width: 100%; height: 100%; display: block; border: 0 } .fullscreen_btn { position: absolute; left: 980px; top: -10px }
.load_iframe_btn { position: absolute; left: 400px; top: 245px; width: 160px; height: 50px }
</style></head><body>
<div class="game_frame game_pending" style="width: 960px; height: 540px" data-width="960" data-height="540"><button class="fullscreen_btn" title="Enter fullscreen">Fullscreen</button><div class="iframe_placeholder" data-iframe="${IFRAME(src).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}"><button class="button load_iframe_btn">Run game</button></div></div>
<script>
const box = document.querySelector('.game_frame');
document.querySelector('.load_iframe_btn').onclick = () => {
  const p = document.querySelector('.iframe_placeholder');
  p.outerHTML = p.dataset.iframe;
  box.classList.add('game_loaded'); box.classList.remove('game_pending');
  const f = document.getElementById('game_drop');
  setTimeout(() => f.focus(), 100);
};
document.querySelector('.fullscreen_btn').onclick = () => document.querySelector('.game_frame iframe')?.requestFullscreen();
</script></body></html>`;

const listen = (srv, host) => new Promise((r) => srv.listen(0, host, () => r(srv.address().port)));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A small DevTools client: the page, and the game's frame (its own target, being cross-site). */
export async function browser({ headed = false } = {}) {
  const profile = mkdtempSync(join(tmpdir(), 'epoch-itch-'));
  const proc = spawn(CHROME, [...(headed ? [] : ['--headless=new']), '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,720', '--no-first-run',
    '--no-default-browser-check', '--mute-audio', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', 'about:blank'],
  { stdio: ['ignore', 'ignore', 'pipe'] });
  const wsUrl = await new Promise((res, rej) => {
    let buf = '';
    proc.stderr.on('data', (d) => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) res(m[1]); });
    setTimeout(() => rej(new Error('Chrome did not start')), 20000);
  });
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let seq = 0;
  const pending = new Map(), handlers = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else if (m.method) for (const h of handlers) h(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params, sessionId }));
    setTimeout(() => { if (pending.delete(id)) rej(new Error(`no answer to ${method}`)); }, 120000);
  });
  const close = async () => { try { ws.close(); } catch { /* */ } proc.kill(); await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch { /* */ } };
  return { send, on: (h) => handlers.push(h), close, pid: proc.pid };
}

export default {
  about: `The itch.io build (npm run build:itch) in a cross-site iframe from a nested path, as itch.io shows it: it boots to the title with no
failed request and no console error, asks for nothing outside its folder, a new game reaches play, pointer lock and fullscreen work from the frame,
a save outlives a reload of the frame, the model store keeps the models (and the game still boots when the frame is refused it), Spanish loads,
and a new player downloads less than the first-play budget before Epoch I is playable.`,
  async run(t) {
    if (!CHROME) throw new Error('no Chrome');
    if (!process.env.EPOCH_ITCH_DIST) execFileSync('node', [join(ROOT, 'tools/itch/build.mjs')], { cwd: ROOT, stdio: 'pipe' });

    // Nothing in the built files names a path outside the game's own folder.
    const html = readFileSync(join(DIST, 'index.html'), 'utf8');
    const rooted = [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('./') && !/^https?:/.test(u));
    const manifest = JSON.parse(readFileSync(join(DIST, 'manifest.webmanifest'), 'utf8'));
    const manifestRooted = [manifest.start_url, manifest.scope, ...manifest.icons.map((i) => i.src)].filter((u) => u.startsWith('/'));
    t.check('Built page and manifest name only relative paths', !rooted.length && !manifestRooted.length, { rooted, manifestRooted });

    const log = [];
    const game = gameServer(log), outer = createServer((req, res) => {
      if (req.url === '/' || req.url.startsWith('/?')) { res.writeHead(200, { 'content-type': 'text/html' }).end(outerPage(src)); return; }
      res.writeHead(204).end();
    });
    const gp = await listen(game, 'localhost'), op = await listen(outer, '127.0.0.1');
    let src = `http://localhost:${gp}${NEST}index.html`;
    const b = await browser();
    try {
      const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId: top } = await b.send('Target.attachToTarget', { targetId, flatten: true });
      let frame = null; // the game frame's session
      const errors = [], failed = [];
      let breakStore = false;
      b.on(async (m) => {
        if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'iframe') {
          const s = m.params.sessionId;
          frame = s;
          await b.send('Network.enable', {}, s);
          await b.send('Runtime.enable', {}, s);
          await b.send('Log.enable', {}, s);
          await b.send('Page.enable', {}, s);
          // EPOCH_MBIT=10 holds the frame to about that speed (to measure the first load; the checks are the same).
          if (process.env.EPOCH_MBIT) await b.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: +process.env.EPOCH_MBIT * 125000, uploadThroughput: 250000 }, s);
          if (breakStore) await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'CacheStorage.prototype.open = () => Promise.reject(new DOMException("refused", "SecurityError"));' }, s);
          await b.send('Runtime.runIfWaitingForDebugger', {}, s);
          return;
        }
        if (m.sessionId !== frame && m.sessionId !== top) return;
        const p = m.params;
        if (m.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 200));
        if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push('console.error: ' + p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
        if (m.method === 'Log.entryAdded' && p.entry.level === 'error') errors.push('log: ' + p.entry.text.slice(0, 200) + (p.entry.url ? ` (${p.entry.url})` : ''));
        if (m.method === 'Network.loadingFailed' && !p.canceled) failed.push(p.errorText);
        if (m.method === 'Network.responseReceived' && p.response.status >= 400) failed.push(`${p.response.status} ${p.response.url}`);
      });
      await b.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, top);
      await b.send('Runtime.enable', {}, top);
      await b.send('Log.enable', {}, top);
      await b.send('Page.enable', {}, top);
      await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, top);

      /** Run an expression in the game's frame (or the top page). */
      const inFrame = async (expr, gesture = false, where = frame) => {
        const r = await b.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: gesture }, where);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result.value;
      };
      const until = async (expr, max, what) => {
        const t0 = Date.now();
        for (;;) {
          const ok = frame && await inFrame(expr).catch(() => false);
          if (ok) return Date.now() - t0;
          if (Date.now() - t0 > max) throw new Error(`${what}: not after ${max / 1000} s`);
          await sleep(200);
        }
      };
      const TITLE = `!window.__old && !!document.getElementById('title') && !document.getElementById('title').classList.contains('hidden') && !document.getElementById('loading')`;
      const PLAY = `!!document.getElementById('hud') && !document.getElementById('hud').classList.contains('hidden') && !document.querySelector('.cs-skip')`;
      const bytesSince = (from) => log.filter((e) => e.t >= from).reduce((s, e) => s + e.bytes, 0);
      const click = async (x, y) => {
        for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }, top);
      };
      /** itch's Run game, once the top page has loaded: the frame exists only after it. */
      const runGame = async () => {
        for (const t0 = Date.now(); !(await inFrame(`!!document.querySelector('.load_iframe_btn')`, false, top).catch(() => false)); await sleep(100)) {
          if (Date.now() - t0 > 20000) throw new Error('no Run game button');
        }
        await click(RUN_GAME.x, RUN_GAME.y);
      };

      // 1. First visit, fresh profile.
      await b.send('Page.navigate', { url: `http://127.0.0.1:${op}/` }, top);
      await runGame();
      await until(TITLE, 180000, 'title');
      await sleep(1500); // anything fetched just after the title shows
      const outside = log.filter((e) => !e.path.startsWith(NEST)).map((e) => e.path);
      t.check('Boots to the title in the frame', true);
      t.check('No request leaves the nested path', !outside.length, outside);
      t.check('No failed request and no console error on the way to the title', !failed.length && !errors.length, { failed, errors });

      // The itch build's own link, to its page there for a rating or a comment.
      const link = await inFrame(`(() => { const a = document.getElementById('itch-feedback'); return a && { text: a.textContent, href: a.href, target: a.target, rel: a.rel, shown: a.offsetHeight > 0 && a.getBoundingClientRect().bottom <= innerHeight && document.getElementById('title').scrollTop === 0 }; })()`);
      t.check('The title has a plain "Leave feedback" link to the itch page, in a new tab', link?.text === 'Leave feedback' && link.href === 'https://wronglysod.itch.io/epoch'
        && link.target === '_blank' && link.rel.includes('noopener') && link.shown, link);
      const { data } = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }, top);
      writeFileSync(join(ROOT, 'playtest-out', 'itch-title.jpg'), Buffer.from(data, 'base64'));

      // 2. A new game reaches play.
      await inFrame(`document.querySelector('#title-menu .menu-btn').click()`, true);
      await until(`!!document.querySelector('.cs-skip')`, 30000, 'the intro').then(() => inFrame(`document.querySelector('.cs-skip').click()`, true)).catch(() => { /* no intro */ });
      await until(PLAY, 120000, 'play');
      // What the frame itself fetched, by its own clock: what had to come before the title, and what else before play. The intro was
      // skipped at once, so the models for later epochs (models.ts, LATER_FILES), which start after the title, are still coming in: not
      // counted, since nothing waits for them.
      const w = await inFrame(`(() => {
        const title = performance.getEntriesByName('epoch-title')[0]?.startTime ?? Infinity, play = performance.now();
        const later = /\\/(ox|goat|dog|harness|epoch4|epoch5|clothes_[mfyou]+)\\.glb/;
        const all = [performance.getEntriesByType('navigation')[0], ...performance.getEntriesByType('resource')];
        const size = (l) => l.reduce((s, e) => s + (e.encodedBodySize || e.transferSize || 0), 0);
        const before = all.filter((e) => e.startTime <= title), after = all.filter((e) => e.startTime > title && e.startTime <= play && !later.test(e.name));
        return { title, play, titleBytes: size(before), playBytes: size(before) + size(after), files: before.length,
          late: all.filter((e) => later.test(e.name) && e.startTime <= title).map((e) => e.name.split('/').pop()) };
      })()`);
      t.check('A new game reaches play', true, `${(w.play / 1000).toFixed(1)} s from opening the frame`);
      t.check('Nothing only later epochs need is fetched before the title', !w.late.length, w.late);
      t.check(`Bytes fetched before Epoch I is playable stay under ${FIRST_PLAY_BUDGET / 1e6} MB`, w.playBytes < FIRST_PLAY_BUDGET,
        `${(w.playBytes / 1e6).toFixed(1)} MB (${(w.titleBytes / 1e6).toFixed(1)} MB in ${w.files} files before the title)`);
      t.note(`First visit${process.env.EPOCH_MBIT ? ` at ${process.env.EPOCH_MBIT} Mbit/s` : ''}: title after ${(w.title / 1000).toFixed(1)} s and ${(w.titleBytes / 1e6).toFixed(2)} MB; `
        + `playable (intro skipped at once) after ${(w.play / 1000).toFixed(1)} s and ${(w.playBytes / 1e6).toFixed(2)} MB`);

      // 3. Pointer lock, from a click on the game, as the game asks for it itself.
      let locked = false;
      for (let i = 0; i < 8 && !locked; i++) {
        await click(500, 300);
        await sleep(600);
        locked = await inFrame(`!!document.pointerLockElement`);
      }
      t.check('Pointer lock works in the frame (a click on the game)', locked);
      await inFrame(`document.exitPointerLock()`);
      await sleep(300);

      // 3b. The same under WebKit's rules (Safari, Nimbus): the lock is granted only inside a click, requestPointerLock returns
      // nothing, and a refusal comes as pointerlockerror. The game's own tries in between (each frame, after a dialogue) are
      // refused; the player's click must still take it.
      await inFrame(`(() => { const real = Element.prototype.requestPointerLock; window.__wk = { asked: 0, refused: 0, refuseAll: false };
        Element.prototype.requestPointerLock = function () { __wk.asked++;
          if (!__wk.refuseAll && window.event?.type === 'click') { real.call(this); return undefined; }
          __wk.refused++; setTimeout(() => document.dispatchEvent(new Event('pointerlockerror')), 0); return undefined; }; })()`);
      await sleep(1500);
      await click(500, 300);
      await sleep(600);
      const wk = await inFrame(`({ locked: !!document.pointerLockElement, ...__wk })`);
      t.check('Under WebKit\'s rules, a click on the game takes the lock', wk.locked, wk);
      // Moving the mouse while locked reaches the game as movement (what turns the camera, setupMouseLook). Headless pictures
      // change too much by themselves to show the turn; 108-itch-lock checks the picture with a real mouse.
      await inFrame(`window.__mv = 0; addEventListener('mousemove', (e) => { if (document.pointerLockElement === document.querySelector('#app canvas')) __mv += Math.abs(e.movementX); })`);
      for (let i = 1; i <= 15; i++) { await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500 + i * 20, y: 300 }, top); await sleep(40); }
      const mv = await inFrame(`__mv`);
      t.check('Moving the mouse while locked reaches the game as movement', mv >= 200, { movementX: mv });
      await inFrame(`document.exitPointerLock()`);
      await sleep(1200);
      // A browser that refuses every lock: the click is answered by a line asking for a click, and later clicks keep asking.
      await inFrame(`__wk.refuseAll = true; __wk.asked = 0`);
      const toastsBefore = await inFrame(`document.getElementById('feed').innerText`);
      await click(500, 300);
      await sleep(800);
      await click(500, 300);
      await sleep(600);
      const told = await inFrame(`({ said: /Click the game/.test(document.getElementById('feed').innerText), asked: __wk.asked, feed: document.getElementById('feed').innerText.slice(0, 200) })`);
      t.check('A refused click is told to click the game, and the next click asks again', told.said && !/Click the game/.test(toastsBefore) && told.asked >= 2, told);
      await inFrame(`__wk.refuseAll = false`);

      // 4. Fullscreen: itch's own button outside the frame, and from inside the frame.
      await click(1030, 20);
      await sleep(1000);
      const fs1 = await inFrame(`({ fs: document.fullscreenElement?.id, w: innerWidth })`, false, top);
      const inner1 = await inFrame(`({ w: innerWidth, canvas: document.querySelector('#app canvas')?.clientWidth })`);
      await inFrame(`document.exitFullscreen()`, true, top).catch(() => {});
      await sleep(800);
      const fs2 = await inFrame(`document.documentElement.requestFullscreen().then(() => !!document.fullscreenElement, (e) => String(e))`, true);
      await inFrame(`document.exitFullscreen().catch(() => {})`, true).catch(() => {});
      await sleep(600);
      t.check('Fullscreen from itch\'s button fills the screen with the game', fs1.fs === 'game_drop' && inner1.w > 960 && inner1.canvas > 960, { fs1, inner1 });
      t.check('Fullscreen from inside the frame is allowed', fs2 === true, fs2);

      // 5. The model store kept the models, and a reload of the frame keeps the save (autosaved as the page goes).
      // The later epochs' models may still be on their way (they start after the title): wait for them to be kept too.
      let kept = 0, models = 0;
      for (const t1 = Date.now(); Date.now() - t1 < 180000; await sleep(1000)) {
        kept = await inFrame(`caches.open('epoch-models').then((c) => c.keys()).then((k) => k.length)`);
        models = log.filter((e) => e.path.includes('/models/')).length;
        if (kept >= models && models >= 22) break;
      }
      t.check('The model store keeps every model fetched', kept > 0 && kept >= models, { kept, fetched: models });
      // A new game can't be saved for its first moments (the pause menu says why); wait until it can, as a player who reloads later would.
      const notes = [];
      for (let i = 0; i < 30; i++) {
        const why = await inFrame(`(() => {
          if (document.getElementById('pause').classList.contains('hidden')) dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }));
          return document.getElementById('pause').classList.contains('hidden') ? 'no pause menu' : document.getElementById('pause-note').textContent;
        })()`);
        if (!why) break;
        if (why !== 'no pause menu' && notes.at(-1) !== why) notes.push(why);
        await inFrame(`document.getElementById('pause-resume').click()`, true);
        await sleep(2000);
      }
      if (notes.length) t.note('Before it could be saved, the pause menu said: ' + notes.join(' / '));
      const r0 = Date.now();
      await inFrame(`window.__old = true`);
      await inFrame(`document.getElementById('game_drop').src = ${JSON.stringify(src)}`, false, top);
      await until(TITLE, 180000, 'title after reload');
      const again = log.filter((e) => e.t >= r0);
      const first = await inFrame(`document.querySelector('#title-menu .menu-btn')?.textContent ?? ''`);
      const keys = await inFrame(`Object.keys(localStorage).sort()`);
      t.check('A save outlives a reload of the frame', first.startsWith('Continue') && keys.some((k) => k.startsWith('epoch.slot.')), { first, keys });
      t.check('Every storage key the game wrote carries the epoch. prefix', keys.every((k) => k.startsWith('epoch.')), keys);
      t.check('On the second visit the models come from the store, not the network', !again.some((e) => e.path.includes('/models/')),
        `${again.length} requests, ${(bytesSince(r0) / 1e6).toFixed(2)} MB`);

      // 6. A frame refused the model store still boots, downloading the models instead.
      breakStore = true;
      const s0 = Date.now(), e0 = errors.length, f0 = failed.length;
      frame = null;
      src += '?lang=es';
      await b.send('Page.reload', { ignoreCache: true }, top);
      await sleep(300);
      await runGame();
      await until(TITLE, 180000, 'title without the store');
      const refused = await inFrame(`caches.open('x').then(() => 'open', (e) => e.name)`);
      const fetchedAgain = log.filter((e) => e.t >= s0 && e.path.includes('/models/')).length;
      t.check('Refused the model store, it still boots to the title (and downloads the models)', refused === 'SecurityError' && fetchedAgain > 0
        && errors.length === e0 && failed.length === f0, { refused, fetchedAgain, errors: errors.slice(e0), failed: failed.slice(f0) });
      // ...and the same load was in Spanish: its words are a lazy chunk of their own.
      const es = log.filter((e) => e.t >= s0 && /\/assets\/es-[\w-]+\.js$/.test(e.path)).length;
      const word = await inFrame(`document.querySelector('#title-menu .menu-btn')?.textContent ?? ''`);
      const linkEs = await inFrame(`document.getElementById('itch-feedback')?.textContent`);
      t.check('Spanish loads from the nested path', es > 0 && /^(Continuar|Empezar)/.test(word) && linkEs === 'Deja tu opinión', { es, word, linkEs });
      const outside2 = log.filter((e) => !e.path.startsWith(NEST)).map((e) => e.path);
      t.check('Still no request outside the nested path, after reloads and Spanish', !outside2.length, outside2);
    } finally {
      await b.close();
      game.close();
      outer.close();
    }
  },
};
