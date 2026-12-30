import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { browser, CHROME, gameServer, outerPage, NEST, RUN_GAME } from './96-itch-embed.mjs';
import { osinput } from '../osinput.mjs';

/*
 * Pointer lock in itch's frame with a real mouse: headed Chrome, brought to the front, clicked and moved by macOS itself
 * (tools/playtest/osinput.mjs), on the same outer page as 96-itch-embed (itch's markup, Run game, focus after 100 ms).
 * The mouse and the front window are the Mac's own, so this takes them over for about a minute. macOS only, and the terminal
 * needs Accessibility permission. Not in a plain `npm run playtest` run unless named.
 */

const ROOT = new URL('../../../', import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (srv, host) => new Promise((r) => srv.listen(0, host, () => r(srv.address().port)));

export default {
  onlyNamed: true,
  about: `itch's embed in headed Chrome with real input from macOS: Run game focuses the frame; one click on the game takes the pointer
lock on the canvas and moving the mouse turns the camera; Esc frees it and the next click takes it again; a dialogue frees it and
the lock is back once the dialogue is closed by a click.`,
  async run(t) {
    if (!CHROME) throw new Error('no Chrome');
    if (process.platform !== 'darwin') throw new Error('macOS only (osinput)');
    if (!process.env.EPOCH_ITCH_DIST) execFileSync('node', [join(ROOT, 'tools/itch/build.mjs')], { cwd: ROOT, stdio: 'pipe' });
    const os = await osinput();
    t.check('macOS lets this process post mouse events (Accessibility)', (await os.cmd('trusted')) === 'yes');

    const log = [];
    const game = gameServer(log);
    let src = '';
    const outer = createServer((req, res) => {
      if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }).end(outerPage(src)); return; }
      res.writeHead(204).end();
    });
    const gp = await listen(game, 'localhost'), op = await listen(outer, '127.0.0.1');
    src = `http://localhost:${gp}${NEST}index.html`;
    const b = await browser({ headed: true });
    const before = await os.cmd('front');
    try {
      const { targetId } = await b.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId: top } = await b.send('Target.attachToTarget', { targetId, flatten: true });
      let frame = null;
      const errors = [];
      b.on(async (m) => {
        if (m.method === 'Target.attachedToTarget' && m.params.targetInfo.type === 'iframe') {
          frame = m.params.sessionId;
          await b.send('Runtime.enable', {}, frame);
          await b.send('Runtime.runIfWaitingForDebugger', {}, frame);
          return;
        }
        if (m.method === 'Runtime.exceptionThrown' && (m.sessionId === frame || m.sessionId === top)) errors.push(m.params.exceptionDetails.exception?.description?.slice(0, 200));
      });
      await b.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true }, top);
      await b.send('Runtime.enable', {}, top);
      await b.send('Page.enable', {}, top);
      const ev = async (expr, where = frame, gesture = false) => {
        const r = await b.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: gesture }, where);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
        return r.result.value;
      };
      const until = async (expr, max, what, where) => {
        for (const t0 = Date.now(); ; await sleep(200)) {
          if ((where ?? frame) && await ev(expr, where ?? frame).catch(() => false)) return;
          if (Date.now() - t0 > max) throw new Error(`${what}: not after ${max / 1000} s`);
        }
      };
      await b.send('Page.navigate', { url: `http://127.0.0.1:${op}/` }, top);
      await until(`!!document.querySelector('.load_iframe_btn')`, 20000, 'Run game', top);
      await b.send('Target.activateTarget', { targetId });
      await os.cmd(`activate ${b.pid}`);
      await sleep(800);
      const front = +(await os.cmd('front'));
      const frontName = front > 0 ? execFileSync('ps', ['-p', String(front), '-o', 'comm='], { encoding: 'utf8' }).trim().split('/').pop() : '?';
      t.check('Chrome comes to the front', front === b.pid, { front: frontName });
      // loginwindow in front: the Mac's screen is locked, and no input reaches any window. Nothing more can be checked.
      if (front !== b.pid) throw new Error(`Chrome could not come to the front (in front: ${frontName}${frontName === 'loginwindow' ? ', so the screen is locked' : ''})`);
      // Where the page's top left is on the screen (Chrome's window frame and toolbar above it).
      const o = await ev(`({ x: screenX + (outerWidth - innerWidth) / 2, y: screenY + outerHeight - innerHeight })`, top);
      const at = (x, y) => `${Math.round(o.x + x)} ${Math.round(o.y + y)}`;
      const LOCK = `document.pointerLockElement === document.querySelector('#app canvas')`;

      // Run game, with a real click; itch focuses the frame 100 ms later.
      await os.cmd(`click ${at(RUN_GAME.x, RUN_GAME.y)}`);
      await until(`document.activeElement?.id === 'game_drop'`, 5000, 'frame focus', top).catch(() => {});
      t.check('Run game (a real click) loads the frame and focuses it', await ev(`document.activeElement?.id === 'game_drop'`, top));
      await until(`!!document.getElementById('title') && !document.getElementById('title').classList.contains('hidden') && !document.getElementById('loading')`, 180000, 'title');
      await ev(`document.querySelector('#title-menu .menu-btn').click()`, frame, true);
      await until(`!!document.querySelector('.cs-skip')`, 30000, 'the intro').then(() => ev(`document.querySelector('.cs-skip').click()`, frame, true)).catch(() => {});
      await until(`!!document.getElementById('hud') && !document.getElementById('hud').classList.contains('hidden') && !document.querySelector('.cs-skip')`, 120000, 'play');
      await sleep(2500);
      // What the frame sees: lock changes and refusals, and the movement a locked pointer reports.
      await ev(`(() => { const w = window.__lk = { changes: 0, errors: 0, dx: 0 };
        document.addEventListener('pointerlockchange', () => w.changes++); document.addEventListener('pointerlockerror', () => w.errors++);
        addEventListener('mousemove', (e) => { if (document.pointerLockElement) w.dx += e.movementX; }); })()`);
      // The DOM clicks above count as input in Chrome and may already have taken the lock: let go, so the real click must take it.
      const early = await ev(LOCK);
      if (early) { await ev(`document.exitPointerLock()`); await sleep(1200); }
      const frameFocus = await ev(`document.hasFocus()`);

      // One real click on the game.
      await os.cmd(`click ${at(500, 330)}`);
      await sleep(1000);
      const lock1 = await ev(LOCK);
      t.check('One real click on the game takes the pointer lock on the canvas', lock1, { early, frameFocus, ...(await ev(`window.__lk`)) });
      const shot = async () => (await b.send('Page.captureScreenshot', { format: 'png', clip: { x: 20, y: 20, width: 960, height: 540, scale: 0.25 } }, top)).data;
      const diff = (a, c) => ev(`Promise.all([${JSON.stringify(a)}, ${JSON.stringify(c)}].map((d) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + d; })))
        .then(([p, q]) => { const cv = document.createElement('canvas'); cv.width = p.width; cv.height = p.height * 2; const x = cv.getContext('2d');
          x.drawImage(p, 0, 0); x.drawImage(q, 0, p.height); const A = x.getImageData(0, 0, p.width, p.height).data, B = x.getImageData(0, p.height, p.width, p.height).data;
          // Mean colour of 12 x 8 blocks: grass swaying in the wind changes every pixel by itself, a turn moves sky, trees and shadow.
          const W = p.width, H = p.height, N = 12, M = 8, blocks = (D) => { const s = new Float64Array(N * M * 3), n = new Float64Array(N * M);
            for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const b = Math.min(M - 1, (y * M / H) | 0) * N + Math.min(N - 1, (x * N / W) | 0), k = (y * W + x) * 4;
              s[b * 3] += D[k]; s[b * 3 + 1] += D[k + 1]; s[b * 3 + 2] += D[k + 2]; n[b]++; }
            return s.map((v, i) => v / n[(i / 3) | 0]); };
          const a = blocks(A), c = blocks(B); let s = 0; for (let k = 0; k < a.length; k++) s += Math.abs(a[k] - c[k]); return s / (N * M); })`, top);
      const s0 = await shot(); await sleep(500); const s1 = await shot();
      const still = await diff(s0, s1);
      const dx0 = (await ev(`window.__lk`)).dx;
      for (let i = 0; i < 12; i++) { await os.cmd('move 40 0'); await sleep(30); }
      await sleep(300);
      const s2 = await shot();
      const turned = await diff(s1, s2), dx = (await ev(`window.__lk`)).dx - dx0;
      writeFileSync(join(ROOT, 'playtest-out', 'itch-lock-turn.png'), Buffer.from(s2, 'base64'));
      t.check('Moving the mouse turns the camera (the locked pointer reports it, and the picture changes)', lock1 && dx > 100 && turned > Math.max(3, still * 3),
        { movementX: dx, picture: { still: +still.toFixed(2), turned: +turned.toFixed(2) } });

      // Esc frees it; the next click takes it again.
      await os.cmd('esc');
      await sleep(800);
      const freed = !(await ev(LOCK));
      const paused = await ev(`!document.getElementById('pause')?.classList.contains('hidden')`);
      t.check('Esc frees the mouse', freed, { paused });
      if (paused) { const r = await ev(`(() => { const e = document.getElementById('pause-resume').getBoundingClientRect(); return { x: e.x + e.width / 2, y: e.y + e.height / 2 }; })()`); await os.cmd(`click ${at(20 + r.x, 20 + r.y)}`); await sleep(800); }
      await sleep(1200); // Chrome refuses a lock asked for within a second of the player's Esc
      if (!(await ev(LOCK))) { await os.cmd(`click ${at(500, 330)}`); await sleep(1000); }
      t.check('The next click takes the lock again', await ev(LOCK), { paused, ...(await ev(`window.__lk`)) });

      // A dialogue: the pack, which lies where you land (E). It frees the mouse; closing it by a click brings the lock back.
      const key = async (type) => b.send('Input.dispatchKeyEvent', { type, key: 'e', code: 'KeyE', windowsVirtualKeyCode: 69, ...(type === 'keyDown' ? { text: 'e' } : {}) }, top);
      const DLG = `!document.getElementById('dialogue').classList.contains('hidden')`;
      for (let i = 0; i < 3 && !(await ev(DLG)); i++) { await key('keyDown'); await sleep(150); await key('keyUp'); await sleep(800); }
      const open = await ev(DLG), freedTalk = !(await ev(LOCK));
      t.check('A dialogue (the pack) frees the mouse', open && freedTalk, { open, freedTalk, prompt: await ev(`document.getElementById('prompt')?.innerText ?? ''`).catch(() => '') });
      let closed = !open;
      for (let i = 0; i < 5 && open && !closed; i++) {
        const r = await ev(`(() => { const bs = [...document.querySelectorAll('#dialogue button')].filter((x) => x.offsetHeight); const e = bs.at(-1)?.getBoundingClientRect();
          return e && { x: e.x + e.width / 2, y: e.y + e.height / 2, text: bs.at(-1).innerText.slice(0, 40) }; })()`);
        if (!r) break;
        await os.cmd(`click ${at(20 + r.x, 20 + r.y)}`);
        await sleep(1000);
        closed = !(await ev(DLG));
      }
      await sleep(600);
      t.check('Closed by a click, the dialogue gives the lock back', open && closed && (await ev(LOCK)), { closed, ...(await ev(`window.__lk`)) });
      t.check('No exception in the frame', !errors.length, errors);
    } finally {
      await os.cmd(`activate ${before}`).catch(() => {});
      os.close();
      await b.close();
      game.close();
      outer.close();
    }
  },
};
