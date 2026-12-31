import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/*
 * The CrazyGames build (npm run build:crazygames) as unzipped from release/epoch-crazygames.zip, served from a nested folder
 * on one host and shown in an 800x450 iframe (CrazyGames' smallest frame) on a page from another site. Uses the servers and
 * the DevTools client of 96-itch-embed. The outer page is a plain frame, not CrazyGames' real markup, which is behind a login.
 */

const ROOT = new URL('../../../', import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (srv, host) => new Promise((r) => srv.listen(0, host, () => r(srv.address().port)));
const W = 800, H = 450;

/** Every element with text of its own that is shown, and smaller than 11 px. */
const SMALL = `[...document.querySelectorAll('body *')].filter((e) => {
  if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
  const r = e.getBoundingClientRect(), s = getComputedStyle(e);
  return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && +s.opacity !== 0 && parseFloat(s.fontSize) < 11;
}).map((e) => (e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + e.className) + ' ' + getComputedStyle(e).fontSize + ' "' + e.textContent.trim().slice(0, 30) + '"').slice(0, 15)`;

export default {
  about: `The CrazyGames build, unzipped from its upload zip, in a cross-site ${W}x${H} iframe: it boots to the title with no failed request or
console error, asks for nothing outside its folder, shows no itch or GitHub link, has no text under 11 px on the title, pause menu, About
sheet or in play, a new game reaches play, and F5 (quicksave) is kept from reloading the page.`,
  async run(t) {
    execFileSync('node', [join(ROOT, 'tools/crazygames/build.mjs')], { cwd: ROOT, stdio: 'pipe' });
    const dist = mkdtempSync(join(tmpdir(), 'epoch-crazy-'));
    execFileSync('unzip', ['-q', join(ROOT, 'release/epoch-crazygames.zip'), '-d', dist]);
    process.env.EPOCH_ITCH_DIST = dist;
    const { gameServer, browser, NEST, CHROME } = await import(`./96-itch-embed.mjs?crazy`);
    if (!CHROME) throw new Error('no Chrome');

    const log = [];
    const game = gameServer(log);
    const gp = await listen(game, 'localhost');
    const src = `http://localhost:${gp}${NEST}index.html`;
    const outer = createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html><body style="margin:0;background:#222">
<iframe id="game" src="${src}" style="position:absolute;left:20px;top:20px;width:${W}px;height:${H}px;border:0" allow="autoplay; fullscreen *; gamepad" allowfullscreen></iframe></body></html>`));
    const op = await listen(outer, '127.0.0.1');
    const b = await browser();
    try {
      const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId: top } = await b.send('Target.attachToTarget', { targetId, flatten: true });
      let frame = null;
      const errors = [], failed = [];
      b.on(async (m) => {
        if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'iframe') {
          frame = m.params.sessionId;
          for (const d of ['Network', 'Runtime', 'Log', 'Page']) await b.send(`${d}.enable`, {}, frame);
          await b.send('Runtime.runIfWaitingForDebugger', {}, frame);
          return;
        }
        if (m.sessionId !== frame && m.sessionId !== top) return;
        const p = m.params;
        if (m.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 200));
        if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') errors.push('console.error: ' + p.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
        if (m.method === 'Log.entryAdded' && p.entry.level === 'error') errors.push('log: ' + p.entry.text.slice(0, 200));
        if (m.method === 'Network.loadingFailed' && !p.canceled) failed.push(p.errorText);
        if (m.method === 'Network.responseReceived' && p.response.status >= 400) failed.push(`${p.response.status} ${p.response.url}`);
      });
      await b.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, top);
      for (const d of ['Runtime', 'Log', 'Page']) await b.send(`${d}.enable`, {}, top);
      await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, top);

      const inFrame = async (expr, gesture = false) => {
        const r = await b.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: gesture }, frame);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result.value;
      };
      const until = async (expr, max, what) => {
        for (const t0 = Date.now(); ; await sleep(200)) {
          if (frame && await inFrame(expr).catch(() => false)) return Date.now() - t0;
          if (Date.now() - t0 > max) throw new Error(`${what}: not after ${max / 1000} s`);
        }
      };
      const shot = async (name) => {
        const { data } = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 80, clip: { x: 20, y: 20, width: W, height: H, scale: 1 } }, top);
        writeFileSync(join(ROOT, 'playtest-out', name), Buffer.from(data, 'base64'));
      };
      const TITLE = `!!document.getElementById('title') && !document.getElementById('title').classList.contains('hidden') && !document.getElementById('loading')`;
      const PLAY = `!!document.getElementById('hud') && !document.getElementById('hud').classList.contains('hidden') && !document.querySelector('.cs-skip')`;

      const t0 = Date.now();
      await b.send('Page.navigate', { url: `http://127.0.0.1:${op}/` }, top);
      await until(TITLE, 180000, 'title');
      await sleep(1500);
      t.check('Boots to the title in the 800x450 frame', true, `${((Date.now() - t0) / 1000).toFixed(1)} s`);
      const size = await inFrame(`[innerWidth, innerHeight]`);
      t.check('The frame is 800x450 inside', size[0] === W && size[1] === H, size);
      const outside = log.filter((e) => !e.path.startsWith(NEST)).map((e) => e.path);
      t.check('No request leaves the nested path', !outside.length, outside);
      t.check('No failed request and no console error on the way to the title', !failed.length && !errors.length, { failed, errors });
      const links = await inFrame(`[...document.querySelectorAll('a[href]')].map((a) => a.href).filter((h) => /itch|github/i.test(h))`);
      t.check('No itch or GitHub link on the page', !links.length && !(await inFrame(`!!document.getElementById('itch-feedback')`)), links);
      t.check('No text under 11 px on the title', !(await inFrame(SMALL)).length, await inFrame(SMALL));
      await shot('crazy-title.jpg');

      await inFrame(`document.querySelector('#title-menu .menu-btn').click()`, true);
      await until(`!!document.querySelector('.cs-skip')`, 30000, 'the intro').then(() => inFrame(`document.querySelector('.cs-skip').click()`, true)).catch(() => { /* no intro */ });
      await until(PLAY, 120000, 'play');
      await sleep(2000);
      t.check('A new game reaches play', true, `${((Date.now() - t0) / 1000).toFixed(1)} s from opening the page`);
      t.check('No text under 11 px in play', !(await inFrame(SMALL)).length, await inFrame(SMALL));
      await shot('crazy-play.jpg');

      // F5 is quicksave: the game's own handler must keep the browser from reloading the frame.
      await inFrame(`window.__f5 = null; addEventListener('keydown', (e) => { if (e.key === 'F5') window.__f5 = e.defaultPrevented; }); window.__alive = 1`);
      for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x: 20 + W / 2, y: 20 + H / 2, button: 'left', clickCount: 1 }, top);
      await sleep(500);
      await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F5', code: 'F5', windowsVirtualKeyCode: 116 }, frame);
      await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F5', code: 'F5', windowsVirtualKeyCode: 116 }, frame);
      await sleep(1500);
      const f5 = await inFrame(`({ prevented: window.__f5, alive: window.__alive === 1, toast: document.body.innerText.includes('Quicksaved') })`).catch(() => ({ alive: false }));
      t.check('F5 quicksaves without reloading the page', f5.prevented === true && f5.alive, f5);

      await inFrame(`dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }))`);
      await sleep(600);
      const pause = await inFrame(`({ fb: getComputedStyle(document.getElementById('pause-feedback')).display, small: ${SMALL} })`);
      t.check('The pause menu has no Send feedback button', pause.fb === 'none', pause.fb);
      t.check('No text under 11 px in the pause menu', !pause.small.length, pause.small);
      await shot('crazy-pause.jpg');
      await inFrame(`document.getElementById('pause-about').click()`, true);
      await sleep(600);
      const about = await inFrame(`({ small: ${SMALL}, named: /itch|github/i.test(document.querySelector('.changelog')?.textContent ?? '') })`);
      t.check('The About sheet names neither itch nor GitHub', !about.named);
      t.check('No text under 11 px in the About sheet', !about.small.length, about.small);
      t.check('Still no request outside the nested path, and no console error', !log.some((e) => !e.path.startsWith(NEST)) && !errors.length, errors);
    } finally {
      await b.close();
      game.close();
      outer.close();
      rmSync(dist, { recursive: true, force: true });
    }
  },
};
