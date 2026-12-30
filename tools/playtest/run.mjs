#!/usr/bin/env node
/**
 * Epoch's playtester: runs scenarios against the real game in headless Chrome and writes a report with pictures.
 *
 *   npm run playtest                     every scenario in tools/playtest/scenarios
 *   npm run playtest -- nightfall fire   only those (by file name)
 *   npm run playtest -- --list           list them
 *   npm run playtest -- --headed         watch it in a real window
 *   npm run playtest -- --shard=1/3      a third of them, to run beside --shard=2/3 and --shard=3/3
 *                                        (a scenario marked `alone: true`, one that times real frames, runs while the others wait)
 *
 * Output: playtest-out/<time>/report.md (+ report.json and the images it links), and playtest-out/latest -> it.
 * The report is written for a judge (the `playtester` agent, or you) to read with the pictures: the checks catch
 * logic, the watcher catches breakage, and the pictures are for what only eyes can judge (animation, believability).
 *
 * No dependencies beyond the project's own: Vite serves the game, Chrome is driven over the DevTools protocol with
 * Node's built-in WebSocket. The game itself is stepped by src/playtest.ts (`?playtest`), not in real time.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync, symlinkSync, mkdtempSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { tmpdir, freemem } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCEN = join(ROOT, 'tools', 'playtest', 'scenarios');
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
// PLAYTEST_SIZE=1920x1080 and PLAYTEST_PNG=1 for pictures made to be shown (the itch page), not judged: the suite keeps 1280x720 JPEG.
const [VW, VH] = (process.env.PLAYTEST_SIZE ?? '1280x720').split('x').map(Number);
const PNG = process.env.PLAYTEST_PNG === '1';
const CAP = PNG ? { format: 'png' } : { format: 'jpeg', quality: 82 };
const wanted = args.filter((a) => !a.startsWith('--'));

const CHROME = process.env.CHROME ?? [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find(existsSync);

/* ------------------------------------------------------------------ scenarios */

const files = readdirSync(SCEN).filter((f) => f.endsWith('.mjs')).sort();
const scenarios = [];
for (const f of files) {
  const mod = (await import(pathToFileURL(join(SCEN, f)).href)).default;
  scenarios.push({ file: basename(f, '.mjs'), ...mod });
}
if (flag('--list')) {
  for (const s of scenarios) console.log(`${s.file.padEnd(18)} ${s.about.split('\n')[0]}`);
  process.exit(0);
}
const [shard, shards] = (args.find((a) => a.startsWith('--shard='))?.slice(8) ?? '1/1').split('/').map(Number);
if (!(shard >= 1 && shard <= shards)) { console.error('--shard=K/N, with K from 1 to N'); process.exit(2); }
// A scenario marked onlyNamed (one that takes over the Mac's mouse) runs only when asked for by name.
const run = (wanted.length ? scenarios.filter((s) => wanted.some((w) => (scenarios.some((o) => o.file === w) ? s.file === w : s.file.includes(w)))) : scenarios.filter((s) => !s.onlyNamed)).filter((_, i) => i % shards === shard - 1);
if (!run.length) { console.error('No scenario matches', wanted.join(' ')); process.exit(2); }
if (!CHROME) { console.error('No Chrome found; set CHROME=/path/to/chrome'); process.exit(2); }

/* ------------------------------------------------------------------ output */

// Runs started in the same second (two at once, say) each claim a folder of their own, so neither overwrites the other's report.
const stem = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19) + (shards > 1 ? `-s${shard}` : '');
mkdirSync(join(ROOT, 'playtest-out'), { recursive: true });
let stamp = stem;
for (let n = 2; ; n++) {
  try { mkdirSync(join(ROOT, 'playtest-out', stamp)); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  stamp = `${stem}-r${n}`;
}
const OUT = join(ROOT, 'playtest-out', stamp);
const latest = join(ROOT, 'playtest-out', 'latest');
rmSync(latest, { force: true });
try { symlinkSync(stamp, latest); } catch { /* not fatal */ }

// Each run can be tens of MB of pictures, so only the newest few are kept.
const KEEP_RUNS = 12;
const oldRuns = readdirSync(join(ROOT, 'playtest-out'))
  .filter((name) => /^\d{4}(-\d\d){5}(-s\d+)?(-r\d+)?$/.test(name)).sort().slice(0, -KEEP_RUNS)
  // Never one from the last hour: another run beside this one may still be writing to it.
  .filter((name) => Date.now() - (statSync(join(ROOT, 'playtest-out', name), { throwIfNoEntry: false })?.birthtimeMs ?? Infinity) > 3600e3); // gone already: another shard cleared it
for (const name of oldRuns) {
  try { rmSync(join(ROOT, 'playtest-out', name), { recursive: true, force: true }); } catch { /* not fatal */ }
}

/* ------------------------------------------------------------------ the game server */

const { createServer } = await import(pathToFileURL(join(ROOT, 'node_modules', 'vite', 'dist', 'node', 'index.js')).href);
const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 0, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];

/* ------------------------------------------------------------------ Chrome over CDP */

const profile = mkdtempSync(join(tmpdir(), 'epoch-playtest-'));
const chrome = spawn(CHROME, [
  ...(flag('--headed') ? [] : ['--headless=new']),
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, `--window-size=${VW},${VH}`,
  '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling',
  '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--mute-audio',
  '--enable-unsafe-swiftshader', 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((res, rej) => {
  let buf = '';
  chrome.stderr.on('data', (d) => {
    buf += d;
    const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
    if (m) res(m[1]);
  });
  chrome.on('exit', (c) => rej(new Error('Chrome exited ' + c + '\n' + buf)));
  setTimeout(() => rej(new Error('Chrome did not start\n' + buf)), 20000);
});

// The last things Chrome said, to go with a crash (a renderer killed for memory says so here, if anywhere).
const chromeSaid = [];
chrome.stderr.on('data', (d) => { chromeSaid.push(...String(d).split('\n').filter((l) => /FATAL|ERROR|Check failed|crash|memory|OOM|killed/i.test(l) && !/CVDisplayLink|updater/.test(l))); chromeSaid.splice(0, chromeSaid.length - 6); });
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0;
const pending = new Map();
const listeners = [];
ws.onmessage = (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const { res, rej } = pending.get(m.id);
    pending.delete(m.id);
    m.error ? rej(new Error(m.error.message + (m.error.data ? ': ' + m.error.data : ''))) : res(m.result);
  } else if (m.method) for (const l of listeners) l(m);
};
// Chrome gone (crashed, or closed by something else): say so at once, instead of waiting for answers that will not come.
let lost = null, ending = 'still running';
chrome.once('exit', (code, signal) => { ending = `${signal ?? 'exit code ' + code} at ${new Date().toTimeString().slice(0, 8)}`; });
ws.onclose = () => setTimeout(() => { lost = new Error(`Chrome went away (${ending})`); for (const { rej } of pending.values()) rej(lost); pending.clear(); }, 200);
// Every call has a limit: a page whose process has stalled never answers, and the run would wait for ever.
const send = (method, params = {}, sessionId, limit = 60000) => new Promise((res, rej) => {
  if (lost) return rej(lost);
  const id = ++seq;
  const late = setTimeout(() => { if (pending.delete(id)) rej(new Error(`Chrome gave no answer to ${method} in ${limit / 1000} s (the page's process has stalled; not a result about the game)`)); }, limit);
  pending.set(id, { sessionId, method, since: Date.now(), res: (v) => { clearTimeout(late); res(v); }, rej: (e) => { clearTimeout(late); rej(e); } });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});

const shutdown = async () => {
  try { ws.close(); } catch { /* */ }
  const gone = new Promise((r) => chrome.once('exit', r));
  chrome.kill();
  await Promise.race([gone, new Promise((r) => setTimeout(r, 3000))]);
  await server.close();
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { /* Chrome's leftovers in the temp dir */ }
};

/** Fail every call still waiting on one page, at once. */
const failSession = (sessionId, err) => {
  for (const [id, p] of pending) if (p.sessionId === sessionId) { pending.delete(id); p.rej(err); }
};
// Told when any page's process crashes, so the scenario on it fails at once instead of waiting out its limits.
await send('Target.setDiscoverTargets', { discover: true });
/** All the CPU the page processes have used so far, in seconds (null if Chrome will not say). */
const rendererCpu = async () => {
  const { processInfo } = await send('SystemInfo.getProcessInfo', {}, undefined, 10000).catch(() => ({}));
  return processInfo ? processInfo.filter((p) => p.type === 'renderer').reduce((a, p) => a + p.cpuTime, 0) : null;
};
/** A call that has waited this long with the page's process doing nothing means the process has hung. */
const IDLE_LIMIT = 60000;

/* ------------------------------------------------------------------ one scenario */

async function runScenario(sc) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p, limit) => {
    if (dead) return Promise.reject(dead);
    return send(m, p, sessionId, limit);
  };
  const consoleLines = [];
  // The page dead (its process crashed or was killed, or it stopped answering): every call on it fails from then on, with this.
  let dead = null;
  const die = (why) => {
    if (dead) return;
    const said = chromeSaid.length ? ` Chrome's last words: ${chromeSaid.join(' | ').slice(0, 600)}` : '';
    dead = new Error(`The game page died: ${why}, at ${new Date().toTimeString().slice(0, 8)}, free memory ${Math.round(freemem() / 1e6)} MB. Not a result about the game's checks; the scenario stops here.${said}`);
    failSession(sessionId, dead);
  };
  const onEvent = (m) => {
    if (m.method === 'Target.targetCrashed' && m.params.targetId === targetId) return die(`its process crashed (${m.params.status}, code ${m.params.errorCode})`);
    if (m.method === 'Target.detachedFromTarget' && m.params.sessionId === sessionId) return die('Chrome let go of it');
    if (m.method === 'Target.targetDestroyed' && m.params.targetId === targetId) return die('Chrome closed it');
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Inspector.targetCrashed') return die('its process crashed');
    if (m.method === 'Runtime.exceptionThrown') consoleLines.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
      consoleLines.push(`${m.params.type}: ` + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    }
  };
  listeners.push(onEvent);
  // A call left waiting while the page's processes use no CPU at all: the process has hung (an answer that is only slow keeps it busy).
  let idleSince = null, cpuWas = null;
  const watchdog = setInterval(async () => {
    const waiting = [...pending.values()].some((p) => p.sessionId === sessionId && Date.now() - p.since > 15000);
    const cpu = waiting ? await rendererCpu() : null;
    if (!waiting || cpu === null || cpuWas === null || Math.abs(cpu - cpuWas) > 0.5) { idleSince = waiting ? Date.now() : null; cpuWas = cpu; return; }
    if (Date.now() - idleSince > IDLE_LIMIT) die(`it stopped answering, its process idle for ${IDLE_LIMIT / 1000} s`);
  }, 5000);
  await S('Runtime.enable');
  await S('Inspector.enable').catch(() => {});
  await S('Page.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: VW, height: VH, deviceScaleFactor: 1, mobile: false });
  // Nothing saved by the scenario before: the land a page builds depends on the last save.
  await S('Storage.clearDataForOrigin', { origin: new URL(base).origin, storageTypes: 'local_storage' });
  // Input nobody here sent, and what opened the pause menu: a game paused from outside fails every check for no reason of its own.
  await S('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const seen = window.outside = [], at = () => Math.round(performance.now());
    for (const k of ['keydown', 'mousedown', 'click', 'blur', 'focus', 'visibilitychange', 'pointerlockchange', 'pointerlockerror'])
      addEventListener(k, (e) => { if (e.isTrusted && seen.length < 40) seen.push([at(), k, e.key ? 'a key' : '', document.hasFocus(), !!document.pointerLockElement]); }, true);
    // The mouse is never given to a page here. Now and then Chrome did give it, took it back when another page came to the front, and the
    // game opened its pause menu, as it should when a player leaves the window: every check after that failed.
    Element.prototype.requestPointerLock = function () { return Promise.reject(new DOMException('no mouse in a playtest', 'NotAllowedError')); };
    const exit = Document.prototype.exitPointerLock;
    Document.prototype.exitPointerLock = function () { if (seen.length < 40) seen.push([at(), 'let go of the mouse', new Error().stack.split('\\n').slice(2, 8).map((l) => l.trim().replace(/\\(.*\\/|\\?[^:]*/g, '')).join(' < ')]); return exit.call(this); };
  })()` });
  await S('Input.setIgnoreInputEvents', { ignore: true }); // nor does anybody's real mouse or keyboard reach it
  await S('Page.navigate', { url: base + '?playtest' + (sc.query ? '&' + sc.query : '') });

  const evaluate = async (expr, limit = 620000) => {
    const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: Math.min(600000, limit) }, limit);
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n').slice(0, 4).join('\n'));
    return r.result.value;
  };
  // Wait for the models to load and the playtester to take the clock.
  const t0 = Date.now();
  while (!(await evaluate('!!window.playtest', 30000).catch(() => false))) {
    if (lost) throw lost;
    if (dead) throw dead;
    if (Date.now() - t0 > 60000) throw new Error(`the game never got ready (no window.playtest after 60 s)${consoleLines.length ? ': ' + consoleLines.slice(0, 3).join(' | ').slice(0, 500) : ''}`);
    await new Promise((r) => setTimeout(r, 250));
  }

  const res = { name: sc.name ?? sc.file, file: sc.file, about: sc.about, checks: [], images: [], notes: [], error: null, console: consoleLines };
  let imgN = 0;
  const save = (name, b64, caption) => {
    const f = `${sc.file}-${String(++imgN).padStart(2, '0')}-${name.replace(/[^\w-]+/g, '_')}.${PNG ? 'png' : 'jpg'}`;
    writeFileSync(join(OUT, f), Buffer.from(b64, 'base64'));
    res.images.push({ file: f, caption });
  };
  const t = {
    /** Run fn(playtest, ...args) in the page; returns its (JSON) result. */
    page: (fn, ...a) => evaluate(`(${fn.toString()})(window.playtest, ...${JSON.stringify(a)})`),
    /** After a reload: wait until the page has come back and `ok(playtest)` holds in it. The page must have set window.__old before it went. */
    back: async (ok, max = 60000) => {
      const from = Date.now();
      let said = '';
      for (;;) {
        const there = await evaluate(`!window.__old && !!window.playtest && !!(${ok ? ok.toString() : '() => true'})(window.playtest)`, 30000).catch((e) => { said = String(e.message ?? e); return false; });
        if (there) return;
        if (lost) throw lost;
        if (dead) throw dead;
        if (Date.now() - from > max) throw new Error(`the page did not come back in ${max / 1000} s${said ? `; last answer: ${said}` : ''}`);
        await new Promise((r) => setTimeout(r, 250));
      }
    },
    state: () => evaluate('window.playtest.state()'),
    step: (sec) => evaluate(`window.playtest.step(${+sec})`),
    /** Screenshot of the whole page (HUD and toasts included), from the game camera or framed by `opts`. */
    shot: async (name, caption, opts) => {
      await evaluate(`window.playtest.draw(${opts ? JSON.stringify(opts) : ''})`);
      const { data } = await S('Page.captureScreenshot', CAP);
      save(name, data, caption);
    },
    /** The page as it stands, whatever is drawing it (the intro has its own screen). */
    grab: async (name, caption) => {
      await evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
      const { data } = await S('Page.captureScreenshot', CAP);
      save(name, data, caption);
    },
    /** A filmstrip grid (see Playtest.filmstrip). */
    film: async (name, caption, opts) => {
      const url = await evaluate(`window.playtest.filmstrip(${JSON.stringify(opts)})`);
      save(name, url.split(',')[1], caption);
    },
    check: (label, pass, detail = '') => { res.checks.push({ label, pass: !!pass, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); return !!pass; },
    /** A Chrome DevTools command on this page, e.g. ('Emulation.setCPUThrottlingRate', { rate: 4 }). */
    cdp: (method, params = {}) => S(method, params),
    note: (s) => res.notes.push(typeof s === 'string' ? s : JSON.stringify(s)),
  };
  const started = Date.now();
  try {
    await sc.run(t);
  } catch (e) {
    res.error = String(e.stack ?? e).split('\n').slice(0, 6).join('\n');
  }
  if (dead && !res.error) res.error = String(dead.message);
  const outside = await evaluate('window.outside ?? []').catch(() => []);
  if (outside.length) res.notes.push('Input from outside, and what let go of the mouse: ' + JSON.stringify(outside));
  try { res.watch = await evaluate('window.playtest.report()'); } catch (e) { res.watch = { issues: [{ kind: 'harness', who: 'page', detail: String(e), t: 0, count: 1 }], toasts: [], log: [], msPerFrame: {} }; }
  res.seconds = Math.round((Date.now() - started) / 1000);
  clearInterval(watchdog);
  listeners.splice(listeners.indexOf(onEvent), 1);
  await send('Target.closeTarget', { targetId }).catch(() => {});
  return res;
}

/* ------------------------------------------------------------------ run and report */

// Shards run side by side on one machine. A scenario that times real frames (marked `alone`) measures the other shards
// as much as the game, so while one runs the other shards wait between scenarios, and it waits for theirs to finish.
// Each runner says it is busy with a file of its own; the quiet lock is a folder, so only one runner can take it.
const QUIET = join(ROOT, 'playtest-out', '.quiet');
const BUSY = join(ROOT, 'playtest-out', `.busy-${process.pid}`);
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const ownerOf = (dir) => { try { return +readFileSync(join(dir, 'pid'), 'utf8'); } catch { return 0; } };
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const othersBusy = () => readdirSync(join(ROOT, 'playtest-out')).some((f) => {
  const pid = +(f.match(/^\.busy-(\d+)$/)?.[1] ?? 0);
  return pid && pid !== process.pid && alive(pid);
});
/** Waits for a quiet lock someone else holds to go (or its runner to have died: then it is cleared). */
const quietGone = async () => {
  for (;;) {
    if (!existsSync(QUIET)) return;
    const pid = ownerOf(QUIET);
    // A lock left by a runner that died, or one just made whose pid is not written yet (wait for it).
    if (pid && !alive(pid)) { rmSync(QUIET, { recursive: true, force: true }); return; }
    await nap(500);
  }
};
const startScenario = async (sc) => {
  if (sc.alone) {
    for (;;) {
      await quietGone();
      try { mkdirSync(QUIET); writeFileSync(join(QUIET, 'pid'), String(process.pid)); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
    while (othersBusy()) await nap(500);
    return;
  }
  // Busy first, then look for the lock: a runner taking the lock in between then sees this one busy and waits.
  for (;;) {
    writeFileSync(BUSY, '');
    if (!existsSync(QUIET) || ownerOf(QUIET) === process.pid) return;
    rmSync(BUSY, { force: true });
    await quietGone();
  }
};
const endScenario = () => {
  rmSync(BUSY, { force: true });
  if (ownerOf(QUIET) === process.pid) rmSync(QUIET, { recursive: true, force: true });
};
process.on('exit', endScenario);

const results = [];
try {
  for (const sc of run) {
    await startScenario(sc);
    process.stdout.write(`▶ ${sc.file} … `);
    // Still reported, as an error, so that what was not run is not taken for what passed.
    const r = await runScenario(sc).catch((e) => ({ name: sc.name ?? sc.file, file: sc.file, about: sc.about, checks: [], images: [], notes: [], error: String(e), console: [], watch: { issues: [], toasts: [], log: [], msPerFrame: {} }, seconds: 0 }));
    endScenario();
    results.push(r);
    const failed = r.checks.filter((c) => !c.pass).length;
    const issues = r.watch?.issues?.length ?? 0;
    console.log(`${r.error ? 'ERROR' : failed ? `${failed} failed` : 'ok'}, ${r.checks.length} checks, ${issues} watcher issues, ${r.images.length} images (${r.seconds}s)`);
  }
} finally {
  await shutdown();
}

const md = [];
const total = results.reduce((a, r) => a + r.checks.length, 0);
const fails = results.reduce((a, r) => a + r.checks.filter((c) => !c.pass).length, 0);
md.push(`# Playtest ${stamp}`, '');
md.push(`${results.length} scenarios, ${total} checks, **${fails} failed**, ${results.filter((r) => r.error).length} crashed, ` +
  `${results.reduce((a, r) => a + (r.watch?.issues?.length ?? 0), 0)} watcher issues.`, '');
md.push('Images are listed under each scenario; open them to judge what checks cannot (animation, staging, believability).', '');
for (const r of results) {
  const w = r.watch ?? {};
  md.push(`## ${r.file}`, '', r.about.trim(), '');
  if (r.error) md.push('**Scenario crashed:**', '```', r.error, '```', '');
  if (r.checks.length) {
    md.push('| | check | detail |', '|---|---|---|');
    for (const c of r.checks) md.push(`| ${c.pass ? '✓' : '✗'} | ${c.label} | ${c.detail.replace(/\|/g, '\\|').slice(0, 300)} |`);
    md.push('');
  }
  if (w.issues?.length) {
    md.push('**Watcher** (found without being asked):', '');
    for (const i of w.issues) md.push(`- \`${i.kind}\` ${i.who}: ${i.detail} (first at ${i.t}s, ${i.count}×)`);
    md.push('');
  }
  if (r.console.length) md.push('**Console:**', '', ...[...new Set(r.console)].slice(0, 15).map((c) => '- ' + c), '');
  if (r.images.length) md.push('**Images:**', '', ...r.images.map((i) => `- [${i.file}](${i.file}): ${i.caption}`), '');
  if (r.notes.length) md.push('**Notes:**', '', ...r.notes.map((n) => '- ' + n), '');
  if (w.toasts?.length) md.push('<details><summary>Toasts</summary>', '', ...w.toasts.map((x) => `- ${x.t}s: ${x.text}`), '', '</details>', '');
  if (w.log?.length) md.push('<details><summary>Player log</summary>', '', ...w.log.map((x) => '- ' + x), '', '</details>', '');
  if (w.msPerFrame) md.push(`Simulation cost: ${w.msPerFrame.avg} ms/frame average, ${w.msPerFrame.max} ms worst, over ${w.msPerFrame.frames} frames. Took ${r.seconds}s.`, '');
}
writeFileSync(join(OUT, 'report.md'), md.join('\n'));
writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 2));
console.log(`\nReport: ${join(OUT, 'report.md')}`);
// Not results about the game: these have still to be run.
const unrun = results.filter((r) => /Chrome went away|The game page died/.test(`${r.error} ${JSON.stringify(r.watch?.issues ?? [])}`)).map((r) => r.file);
if (unrun.length) console.log(`Not run to the end, Chrome or the page died (run these again): ${unrun.join(' ')}`);
process.exit(fails || results.some((r) => r.error) ? 1 : 0);
