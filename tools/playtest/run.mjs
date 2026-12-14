#!/usr/bin/env node
/**
 * Epoch's playtester: runs scenarios against the real game in headless Chrome and writes a report with pictures.
 *
 *   npm run playtest                     every scenario in tools/playtest/scenarios
 *   npm run playtest -- nightfall fire   only those (by file name)
 *   npm run playtest -- --list           list them
 *   npm run playtest -- --headed         watch it in a real window
 *
 * Output: playtest-out/<time>/report.md (+ report.json and the images it links), and playtest-out/latest -> it.
 * The report is written for a judge (the `playtester` agent, or you) to read with the pictures: the checks catch
 * logic, the watcher catches breakage, and the pictures are for what only eyes can judge (animation, believability).
 *
 * No dependencies beyond the project's own: Vite serves the game, Chrome is driven over the DevTools protocol with
 * Node's built-in WebSocket. The game itself is stepped by src/playtest.ts (`?playtest`), not in real time.
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readdirSync, rmSync, symlinkSync, mkdtempSync, existsSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SCEN = join(ROOT, 'tools', 'playtest', 'scenarios');
const args = process.argv.slice(2);
const flag = (f) => args.includes(f);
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
const run = wanted.length ? scenarios.filter((s) => wanted.some((w) => s.file.includes(w))) : scenarios;
if (!run.length) { console.error('No scenario matches', wanted.join(' ')); process.exit(2); }
if (!CHROME) { console.error('No Chrome found; set CHROME=/path/to/chrome'); process.exit(2); }

/* ------------------------------------------------------------------ output */

const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const OUT = join(ROOT, 'playtest-out', stamp);
mkdirSync(OUT, { recursive: true });
const latest = join(ROOT, 'playtest-out', 'latest');
rmSync(latest, { force: true });
try { symlinkSync(stamp, latest); } catch { /* not fatal */ }

// Each run can be tens of MB of pictures, so only the newest few are kept.
const KEEP_RUNS = 10;
const oldRuns = readdirSync(join(ROOT, 'playtest-out'))
  .filter((name) => /^\d{4}(-\d\d){5}$/.test(name)).sort().slice(0, -KEEP_RUNS);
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
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1280,720',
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
const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
  const id = ++seq;
  pending.set(id, { res, rej });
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

/* ------------------------------------------------------------------ one scenario */

async function runScenario(sc) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  const consoleLines = [];
  const onEvent = (m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') consoleLines.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) {
      consoleLines.push(`${m.params.type}: ` + m.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    }
  };
  listeners.push(onEvent);
  await S('Runtime.enable');
  await S('Page.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  // Nothing saved by the scenario before: the land a page builds depends on the last save.
  await S('Storage.clearDataForOrigin', { origin: new URL(base).origin, storageTypes: 'local_storage' });
  await S('Page.navigate', { url: base + '?playtest' + (sc.query ? '&' + sc.query : '') });

  const evaluate = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, timeout: 600000 });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n').slice(0, 4).join('\n'));
    return r.result.value;
  };
  // Wait for the models to load and the playtester to take the clock.
  const t0 = Date.now();
  while (!(await evaluate('!!window.playtest').catch(() => false))) {
    if (Date.now() - t0 > 60000) throw new Error('the game never got ready (no window.playtest after 60 s)');
    await new Promise((r) => setTimeout(r, 250));
  }

  const res = { name: sc.name ?? sc.file, file: sc.file, about: sc.about, checks: [], images: [], notes: [], error: null, console: consoleLines };
  let imgN = 0;
  const save = (name, b64, caption) => {
    const f = `${sc.file}-${String(++imgN).padStart(2, '0')}-${name.replace(/[^\w-]+/g, '_')}.jpg`;
    writeFileSync(join(OUT, f), Buffer.from(b64, 'base64'));
    res.images.push({ file: f, caption });
  };
  const t = {
    /** Run fn(playtest, ...args) in the page; returns its (JSON) result. */
    page: (fn, ...a) => evaluate(`(${fn.toString()})(window.playtest, ...${JSON.stringify(a)})`),
    state: () => evaluate('window.playtest.state()'),
    step: (sec) => evaluate(`window.playtest.step(${+sec})`),
    /** Screenshot of the whole page (HUD and toasts included), from the game camera or framed by `opts`. */
    shot: async (name, caption, opts) => {
      await evaluate(`window.playtest.draw(${opts ? JSON.stringify(opts) : ''})`);
      const { data } = await S('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
      save(name, data, caption);
    },
    /** The page as it stands, whatever is drawing it (the intro has its own screen). */
    grab: async (name, caption) => {
      await evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
      const { data } = await S('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
      save(name, data, caption);
    },
    /** A filmstrip grid (see Playtest.filmstrip). */
    film: async (name, caption, opts) => {
      const url = await evaluate(`window.playtest.filmstrip(${JSON.stringify(opts)})`);
      save(name, url.split(',')[1], caption);
    },
    check: (label, pass, detail = '') => { res.checks.push({ label, pass: !!pass, detail: typeof detail === 'string' ? detail : JSON.stringify(detail) }); return !!pass; },
    note: (s) => res.notes.push(typeof s === 'string' ? s : JSON.stringify(s)),
  };
  const started = Date.now();
  try {
    await sc.run(t);
  } catch (e) {
    res.error = String(e.stack ?? e).split('\n').slice(0, 6).join('\n');
  }
  try { res.watch = await evaluate('window.playtest.report()'); } catch (e) { res.watch = { issues: [{ kind: 'harness', who: 'page', detail: String(e), t: 0, count: 1 }], toasts: [], log: [], msPerFrame: {} }; }
  res.seconds = Math.round((Date.now() - started) / 1000);
  listeners.splice(listeners.indexOf(onEvent), 1);
  await send('Target.closeTarget', { targetId });
  return res;
}

/* ------------------------------------------------------------------ run and report */

const results = [];
try {
  for (const sc of run) {
    process.stdout.write(`▶ ${sc.file} … `);
    const r = await runScenario(sc);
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
process.exit(fails || results.some((r) => r.error) ? 1 : 0);
