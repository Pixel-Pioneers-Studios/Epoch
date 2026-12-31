// The CrazyGames preview: tools/itch/clip/record.mjs at a given size (1920x1080, or 1080x1620 for the 2:3 portrait), with no sound and
// the HUD hidden, ending once the wolf fight is over. Prints times since the recording started, for trimming.
// node tools/crazygames/record.mjs OUT.webm W H
import { open, sleep } from '../itch/clip/cdp.mjs';
import { writeFileSync, appendFileSync } from 'node:fs';
const OUT = process.argv[2] ?? 'take.webm';
const W = +(process.argv[3] ?? 1920), H = +(process.argv[4] ?? 1080);
const t = await open({ w: W, h: H });
let R0 = 0;
const T0 = Date.now(), log = (...a) => console.log(((Date.now() - T0) / 1000).toFixed(1).padStart(5), R0 ? 'rec ' + ((Date.now() - R0) / 1000).toFixed(2) : '', ...a);
const VK = { w: ['w', 'KeyW', 87], e: ['e', 'KeyE', 69], shift: ['Shift', 'ShiftLeft', 16], ' ': [' ', 'Space', 32] };
const key = (type, k) => t.send('Input.dispatchKeyEvent', { type, key: VK[k][0], code: VK[k][1], windowsVirtualKeyCode: VK[k][2], ...(type === 'keyDown' && k.length === 1 ? { text: k } : {}) });
const tap = async (k, ms = 90) => { await key('keyDown', k); await sleep(ms); await key('keyUp', k); };
const click = async (x, y) => { await t.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(350); for (const type of ['mousePressed', 'mouseReleased']) { await t.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await sleep(60); } };
const st = () => t.page(() => { const G = window.__game(), g = G.goal?.(); return { mode: G.mode, arrival: !!G.arrival, lock: !!document.pointerLockElement, talk: G.talking(), x: G.ppos.x, z: G.ppos.z, yaw: G.yaw,
  gx: g?.pos.x, gz: g?.pos.z, gd: g ? Math.hypot(g.pos.x - G.ppos.x, g.pos.z - G.ppos.z) : null, hunt: G.days.hunt, hp: Math.round(G.hp), wind: +G.windup().toFixed(2), wx: G.days.wolf?.pos.x, wz: G.days.wolf?.pos.z, wd: G.days.wolf ? +Math.hypot(G.days.wolf.pos.x - G.ppos.x, G.days.wolf.pos.z - G.ppos.z).toFixed(1) : null, ws: G.days.wolf?.state, whp: G.days.wolf && Math.round(G.days.wolf.hp), vx: G.days.victim?.pos.x, vz: G.days.victim?.pos.z, vd: G.days.victim ? +Math.hypot(G.days.victim.pos.x - G.ppos.x, G.days.victim.pos.z - G.ppos.z).toFixed(1) : null, prompt: document.querySelector('#prompt, .prompt')?.textContent?.trim().slice(0, 50) }; });
const aim = (a) => t.page((a) => { window.__bot.aim = a; }, a);
const until = async (f, max = 30000) => { const t0 = Date.now(); for (;;) { const s = await st(); if (f(s)) return s; if (Date.now() - t0 > max) { log('timed out', JSON.stringify(s)); return s; } await sleep(80); } };
try {
  await t.send('Page.navigate', { url: t.base });
  for (let i = 0; i < 120; i++) { await sleep(500); if (await t.page(() => !!window.__game && !document.getElementById('title')?.classList.contains('hidden'))) break; }
  const begin = await t.page(() => {
    localStorage.setItem('epoch.introSeen', '1');
    // Mouse look: turn toward the aim with a speed limit and some lag, and send it as mouse movement.
    const b = window.__bot = { aim: null, vy: 0, vp: 0, rx: 0, ry: 0, last: 0 };
    const wrap = (v) => Math.atan2(Math.sin(v), Math.cos(v));
    (function loop() { requestAnimationFrame(loop);
      const G = window.__game(), now = performance.now(), dt = Math.min(0.05, (now - (b.last || now)) / 1000); b.last = now;
      if (!b.aim || !document.pointerLockElement) { b.vy = b.vp = 0; return; }
      const ty = b.aim.yaw ?? Math.atan2(b.aim.x - G.ppos.x, b.aim.z - G.ppos.z), tp = b.aim.pitch ?? 0.22, max = b.aim.speed ?? 2.0;
      const wy = Math.max(-max, Math.min(max, wrap(ty - G.yaw) * 3.5)), wp = Math.max(-0.9, Math.min(0.9, (tp - G.pitch) * 3.5));
      b.vy += (wy - b.vy) * Math.min(1, dt * 7); b.vp += (wp - b.vp) * Math.min(1, dt * 7);
      b.rx += -(b.vy * dt) / G.sens; b.ry += (b.vp * dt) / G.sens * (G.invertY ? -1 : 1);
      const ix = Math.trunc(b.rx), iy = Math.trunc(b.ry); b.rx -= ix; b.ry -= iy;
      if (ix || iy) window.dispatchEvent(new MouseEvent('mousemove', { movementX: ix, movementY: iy }));
    })();
    const R = window.__rec = { chunks: [] };
    R.share = async () => {
      R.stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60, width: innerWidth, height: innerHeight }, audio: false, preferCurrentTab: true });
    };
    R.start = () => { const s = R.stream;
      const type = ['video/mp4;codecs=avc1.640028', 'video/webm;codecs=h264', 'video/webm;codecs=vp9'].find((m) => MediaRecorder.isTypeSupported(m));
      R.rec = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 30e6 });
      R.rec.ondataavailable = (e) => { if (e.data.size) R.chunks.push(e.data); };
      R.rec.start(500); return type;
    };
    R.stop = () => new Promise((res) => { R.rec.onstop = () => { R.blob = new Blob(R.chunks, { type: R.rec.mimeType }); R.stream.getTracks().forEach((x) => x.stop()); res(R.blob.size); }; R.rec.stop(); });
    R.slice = async (a, n) => { const u = new Uint8Array(await R.blob.slice(a, a + n).arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); return btoa(s); };
    const st = document.createElement('style');
    st.textContent = '#hud, #labels, #drops, #toasts, #coach, #dialogue, #feed { opacity: 0 !important; }';
    document.head.appendChild(st);
    const r = [...document.querySelectorAll('#title-menu button')].find((x) => x.textContent.trim() === 'Begin').getBoundingClientRect();
    return [Math.round(r.x + r.width / 2), Math.round(r.y + r.height / 2)];
  });
  await t.page(() => window.__rec.share()); await sleep(800); await t.fit(); await sleep(500);
  log('recording as', await t.page(() => window.__rec.start()), R0 = Date.now(), JSON.stringify(await t.page(() => [innerWidth, innerHeight, window.__rec.stream.getVideoTracks()[0].getSettings().height])));
  await sleep(1200);
  await click(...begin); log('Begin');
  let s = await until((s) => s.mode === 'play' && !s.arrival && s.lock, 25000); log('landed', JSON.stringify(s));
  await sleep(500);
  // Look around: left, right and up a little, then down at the pack.
  const y0 = s.yaw;
  await aim({ yaw: y0 + 0.9, pitch: 0.12, speed: 1.4 }); await sleep(1300);
  await aim({ yaw: y0 - 0.7, pitch: 0.2, speed: 1.6 }); await sleep(1700);
  await aim({ yaw: y0, pitch: 0.34, speed: 1.6 }); await sleep(900);
  await tap('e'); log('E on the pack');
  s = await until((s) => s.talk, 3000);
  await sleep(3200);
  const opt = await t.page(() => { const b = [...document.querySelectorAll('#dialogue button, .dialogue button')].filter((x) => x.offsetParent); const r = b[0]?.getBoundingClientRect(); return r ? { n: b.length, text: b[0].textContent.trim().slice(0, 60), x: Math.round(r.x + Math.min(r.width / 2, 200)), y: Math.round(r.y + r.height / 2) } : null; });
  log('pack options', JSON.stringify(opt));
  if (opt) await click(opt.x, opt.y);
  await sleep(700);
  if (!(await st()).lock) { await click(640, 400); log('clicked to take the mouse back'); }
  // A scream down the slope: turn to the compass mark, walk, then run to it.
  let tgt = 'goal';
  const steer = setInterval(async () => { const q = await st().catch(() => null); if (!q) return;
    const p = tgt === 'wolf' ? [q.wx, q.wz] : tgt === 'victim' ? [q.vx, q.vz] : [q.gx, q.gz];
    if (p[0] != null) await aim({ x: p[0], z: p[1], pitch: tgt === 'wolf' ? 0.3 : 0.2, speed: tgt === 'wolf' ? 3.2 : 1.8 }).catch(() => {}); }, 120);
  await sleep(900);
  await key('keyDown', 'w'); log('walking'); await sleep(1800);
  await key('keyDown', 'shift'); log('running');
  s = await until((s) => s.hunt === 'attack' && s.wd < 11, 40000); log('at the wolf', JSON.stringify(s));
  await key('keyUp', 'shift'); tgt = 'wolf';
  // The fight: close in, strike when it is not winding up, spring aside when it is.
  let lastHit = 0, lastDodge = 0, walking = true, hits = 0; const f0 = Date.now();
  for (;;) {
    s = await st();
    if (s.hunt !== 'attack' || Date.now() - f0 > 40000 || s.mode !== 'play') break;
    const now = Date.now();
    if (s.wind > 0.5 && now - lastDodge > 1100) { lastDodge = now; await tap(' '); log('dodge', s.wind, 'hp', s.hp); }
    else if (s.wd < 2.5 && s.wind < 0.3 && now - lastHit > 600 && now - lastDodge > 300) {
      const heavy = hits === 2; hits++;
      await t.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 640, y: 360, button: 'left', clickCount: 1 }); await sleep(heavy ? 750 : 50);
      await t.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 360, button: 'left', clickCount: 1 }); lastHit = Date.now();
      log(heavy ? 'heavy blow' : 'strike', 'wolf', s.ws, s.whp, 'd', s.wd); }
    const want = s.wd > 1.9;
    if (want !== walking) { walking = want; await key(want ? 'keyDown' : 'keyUp', 'w'); }
    await sleep(50);
  }
  log('fight over', JSON.stringify(s), ((Date.now() - f0) / 1000).toFixed(1) + ' s');
  if (walking) await key('keyUp', 'w');
  clearInterval(steer);
  await sleep(2500);
  const size = await t.page(() => window.__rec.stop()); log('recorded bytes', size);
  writeFileSync(OUT, '');
  for (let a = 0; a < size; a += 4e6) appendFileSync(OUT, Buffer.from(await t.page((a) => window.__rec.slice(a, 4e6), a), 'base64'));
  log('saved', OUT, t.logs.slice(0, 6));
} finally { await t.close(); }
