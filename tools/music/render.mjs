/**
 * Renders Epoch I's four music themes, and the music it had before, to WAV files with a page to hear them on, and
 * measures them: peak, loudness against each other and against sound effects, how soon a theme repeats itself, and
 * what the new instruments cost at load. Nothing here ships: the output goes to playtest-out/music (git-ignored).
 *
 *   node tools/music/render.mjs
 *
 * The notes come from src/score.ts and the sounds from src/synth.ts, the same code the game runs; this file plays them
 * the way sound.ts does (music bus at the music setting squared, LOUD, the volume setting squared), with linear
 * resampling for pitch. It leaves out the browser's limiter and reports how often it would have had work to do.
 */
import { rolldown } from 'rolldown';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'playtest-out', 'music');
mkdirSync(OUT, { recursive: true });

// synth.ts needs only mulberry32 from noise.ts, which pulls in the whole world: give it just that.
const tmp = join(OUT, '.lib.mjs');
const bundle = await rolldown({
  input: 'entry',
  cwd: ROOT,
  logLevel: 'silent',
  plugins: [{
    name: 'stubs',
    resolveId(id, from) {
      if (id === 'entry') return '\0entry';
      if (id === './noise' && from?.endsWith('synth.ts')) return '\0noise';
      return null;
    },
    load(id) {
      if (id === '\0entry') return `export * from ${JSON.stringify(join(ROOT, 'src/synth.ts'))}; export * from ${JSON.stringify(join(ROOT, 'src/score.ts'))};`;
      if (id === '\0noise') return `export function mulberry32(seed) { let a = seed; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }`;
      return null;
    },
  }],
});
await bundle.write({ file: tmp, format: 'esm' });
const { render, RATE, RECIPES, form } = await import(pathToFileURL(tmp).href);
rmSync(tmp);

// The game's levels at default settings (settings.ts): volume 0.8, sounds 1, music 0.8; LOUD 1.6 (sound.ts).
const LOUD = 1.6, MASTER = LOUD * 0.8 ** 2, MUSIC = MASTER * 0.8 ** 2, SFX = MASTER * 1 ** 2;
const db = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const r1 = (x) => Math.round(x * 10) / 10;

// Load cost: every recipe once, timed, as the loading screen does.
const bufs = new Map(), cost = {};
for (const name of Object.keys(RECIPES)) { const t0 = performance.now(); bufs.set(name, render(name)); cost[name] = performance.now() - t0; }
const newCost = ['sticks', 'stone', 'huff', 'hum', 'tone', 'glass', 'sub', 'tick', 'pulse'].reduce((a, n) => a + cost[n], 0), allCost = Object.values(cost).reduce((a, b) => a + b, 0);

/** A random source like the game's, but the same every run. */
function rng(seed) { let a = seed; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** A clip: a buffer `sec` long with the drone under it and notes laid in. */
function clip(sec) {
  const x = new Float32Array(Math.ceil(sec * RATE)), last = new Map(), pick = rng(99);
  return {
    x,
    /** One note, as sound.ts plays it: a take not the same as the last one, at `rate`, `vol` into the music bus. */
    note(on, at, vol, rate = 1) {
      const all = bufs.get(on);
      let k = Math.floor(pick() * all.length);
      if (all.length > 1 && k === last.get(on)) k = (k + 1) % all.length;
      last.set(on, k);
      const b = all[k], g = vol * MUSIC, i0 = Math.round(at * RATE);
      for (let i = 0; ; i++) {
        const p = i * rate, j = Math.floor(p);
        if (j + 1 >= b.length || i0 + i >= x.length) break;
        if (i0 + i >= 0) x[i0 + i] += (b[j] + (b[j + 1] - b[j]) * (p - j)) * g;
      }
    },
    /** The drone loop, at a level that may change over time (followed with sound.ts's 0.5 s smoothing). */
    drone(level) {
      const b = bufs.get('drone')[0];
      let g = level(0);
      for (let i = 0; i < x.length; i++) { const t = i / RATE; g += (level(t) - g) * (1 - Math.exp(-1 / RATE / 0.5)); x[i] += b[(i + 7919) % b.length] * g * MUSIC; }
    },
  };
}

/**
 * A theme's notes over `sec` seconds, form after form as sound.ts's conduct() makes them. `d(t)` is the chase or the
 * years; `w(t)` the stream's fade weight. Returns the notes with their beats (for the repeat check).
 */
function theme(name, sec, d = () => 0, w = (t) => Math.min(1, 0.3 + t / 2), seed = 1) {
  const r = rng(seed), out = [];
  let t = 0.3, cycle = 0;
  while (t < sec) {
    const f = form(name, cycle, r, d(t)), spb = 60 / f.bpm;
    f.notes.sort((a, b) => a.b - b.b);
    for (const n of f.notes) { const at = t + n.b * spb; if (at < sec && w(at) > 0) out.push({ at, on: n.on, vol: n.vol * w(at), rate: n.rate, beat: n.b, cycle, bpm: f.bpm }); }
    t += f.beats * spb; cycle++;
  }
  return out;
}

/** The danger level over time for a wanted level over time, smoothed as sound.ts does it. */
function smoothed(want, sec) {
  const dt = 0.02, v = [];
  let d = 0;
  for (let t = 0; t < sec; t += dt) { const w = want(t); d += (w - d) * (1 - Math.exp(-dt / (w > d ? 0.5 : 2.5))); if (d < 0.02) d = 0; v.push(d); }
  return (t) => v[Math.min(v.length - 1, Math.floor(t / dt))];
}

const clips = {};

// Day in camp: one form and some of the rest after it.
{
  const c = clip(60), ns = theme('camp', 60);
  c.drone(() => 0.1); ns.forEach((n) => c.note(n.on, n.at, n.vol, n.rate));
  clips.camp = { x: c.x, ns, idea: 'Day in camp, 80 bpm. The bone flute plays the motif (A D E D A G A) and answers it over two knocked sticks and a stone, then a long rest of nothing but the low drone.' };
}
// Night at the fire.
{
  const c = clip(58), ns = theme('night', 58);
  c.drone(() => 0.1 + 0.12 * 0.9); ns.forEach((n) => c.note(n.on, n.at, n.vol, n.rate));
  clips.night = { x: c.x, ns, idea: 'Night at the fire, 56 bpm. The same motif hummed low by the tribe, a second voice above it, a skin drum like a heartbeat and a low flute answering.' };
}
// The hunt: a wolf stalks (half), then comes on (full), then gives up at 24 s; the theme fades once the danger is past 0.25.
{
  const sec = 36, danger = smoothed((t) => (t < 7 ? 0.5 : t < 24 ? 1 : 0), sec);
  let off = null;
  for (let t = 0; t < sec; t += 0.02) if (t > 24 && danger(t) <= 0.25) { off = t; break; }
  const w = (t) => Math.max(0, Math.min(1, 0.3 + t / 2) - (off !== null && t > off ? (t - off) / 3 : 0));
  const c = clip(sec), ns = theme('hunt', sec, danger, w);
  c.drone((t) => Math.max(0.1, danger(t) * 0.4)); ns.forEach((n) => c.note(n.on, n.at, n.vol, n.rate));
  clips.hunt = { x: c.x, ns, idea: 'The hunt, 96 to 132 bpm with the chase. Skins first, then sticks, taps and the hunters\' breath, and the flute crying the head of the motif at its worst. Here a wolf stalks, charges at 7 s, gives up at 24 s.' };
}
// The years: 27 s of time skip (Epoch I), then the last chord.
{
  const sec = 40, c = clip(sec), ns = theme('years', sec, (t) => Math.min(1, t / 27));
  c.drone((t) => 0.18 + 0.2 * Math.min(1, t / 27)); ns.forEach((n) => c.note(n.on, n.at, n.vol, n.rate));
  clips.years = { x: c.x, ns, idea: 'The years passing, 68 to 90 bpm, built a layer at a time as the settlement grows: a hummed note, the heartbeat, sticks, the motif on the flute in halves, more voices and stones, then everyone, and a last held chord.' };
}
// Sovereign: the hint of him (a few forms), his whole theme once, and the chase (he comes on at 4 s, gives up at 22 s).
{
  const sec = 40, c = clip(sec), ns = theme('sovereign-hint', sec);
  c.drone(() => 0.1); ns.forEach((n) => c.note(n.on, n.at, n.vol, n.rate));
  clips['sovereign-hint'] = { x: c.x, ns, sov: true, idea: 'When he is about: seen standing out on the slope, the flicker of him, something of his found, the birds gone quiet. 60 bpm, exact. A pure tone and a glass bell sound his motif (A B-flat E E-flat) a piece at a time, with long silences, over a low sine swell.' };
}
{
  const sec = 122, c = clip(sec), ns = theme('sovereign', sec);
  c.drone(() => 0.1); ns.forEach((n) => c.note(n.on, n.at, n.vol, n.rate));
  clips.sovereign = { x: c.x, ns, sov: true, idea: 'His whole theme, once each time he speaks to you or spares you. 60 bpm, two minutes. The motif stated, then answered by itself a tritone away in canon; then the man in him, a human hum under the pure tone for a few bars; then the return, cut dead, and a coda that ends on E-flat, unresolved.' };
}
{
  const sec = 30, danger = smoothed((t) => (t < 4 ? 0.4 : t < 22 ? 1 : 0), sec);
  let off = null;
  for (let t = 0; t < sec; t += 0.02) if (t > 22 && danger(t) <= 0.25) { off = t; break; }
  const w = (t) => Math.max(0, Math.min(1, 0.3 + t / 2) - (off !== null && t > off ? (t - off) / 3 : 0));
  const c = clip(sec), ns = theme('sovereign-chase', sec, danger, w);
  c.drone((t) => Math.max(0.1, danger(t) * 0.4)); ns.forEach((n) => c.note(n.on, n.at, n.vol, n.rate));
  clips['sovereign-chase'] = { x: c.x, ns, sov: true, idea: 'When he hunts you (Epoch III). 144 bpm, not a beat out of place: the clock tick and a skinless pulse, the motif in the low sine, the glass on top as he closes. No human hand in it, unlike the hunt.' };
}
// The old music: a day with two flute phrases over the drone, then a hunt with the old drum loop.
{
  const sec = 60, c = clip(sec), r = rng(5), rand = (a, b) => a + r() * (b - a);
  const SCALE = [-12, -9, -7, -5, -2, 0, 3, 5, 7, 10, 12], PHRASES = [[5, 6, 5, null, 3, 4, 2], [7, 6, 5, 3, null, 4, 5], [2, 3, 5, null, 6, 5], [8, 7, 5, null, 6, 5, 3, 2], [5, null, 7, 6, null, 5, 3]];
  const tune = (at, ph) => { let t = at + 0.1; for (const n of ph) { const len = n === null ? 0.7 : rand(0.55, 1.15); if (n !== null) c.note('flute', t, 0.3 * rand(0.8, 1), 2 ** (SCALE[n] / 12)); t += len; } };
  tune(2, PHRASES[0]); tune(19, PHRASES[3]);
  const danger = smoothed((t) => (t < 34 ? 0 : t < 54 ? 1 : 0), sec);
  c.drone((t) => Math.max(0.1, danger(t) * 0.4));
  let at = null, n = 0;
  for (let t = 0; t < sec; t += 0.02) {
    const d = danger(t);
    if (d <= 0.25) { at = null; continue; }
    if (at === null || at < t) { at = t + 0.05; n = 0; }
    for (; at < t + 0.25; n++) {
      const k = n % 16;
      if (k % 8 === 0 || k === 3 || (d > 0.7 && (k === 6 || k === 11 || k === 14))) c.note('drum', at, (k % 8 === 0 ? 0.85 : 0.55) * d);
      if (d > 0.6 && k % 2 === 1) c.note('tap', at, (k % 4 === 3 ? 0.4 : 0.2) * d);
      at += 60 / (88 + 34 * d) / 2;
    }
  }
  clips.old = { x: c.x, ns: [], idea: 'Before: two of the old flute phrases by day over the drone (in the game, one every 26 to 55 s, and nothing at night but the drone), then the old drum loop for a hunt from 34 s.' };
}

/* ---------------------------------------------------------------- measure */

/** Loudness the simple way: RMS over 400 ms blocks every 100 ms, gated at -60 dB, then at 10 dB below that average. */
function loud(x) {
  const n = Math.round(0.4 * RATE), hop = Math.round(0.1 * RATE), ms = [];
  for (let i = 0; i + n <= x.length; i += hop) { let s = 0; for (let j = i; j < i + n; j++) s += x[j] * x[j]; ms.push(s / n); }
  const g1 = ms.filter((m) => db(Math.sqrt(m)) > -60), m1 = g1.reduce((a, b) => a + b, 0) / (g1.length || 1);
  const g2 = g1.filter((m) => m > m1 / 10), m2 = g2.reduce((a, b) => a + b, 0) / (g2.length || 1);
  let peak = 0, over = 0;
  for (const v of x) { const a = Math.abs(v); peak = Math.max(peak, a); if (a > 10 ** (-14 / 20)) over++; }
  // And over 50 ms, the length of a hit: the loudest, and the loud end (95th percentile) of what sounds.
  const s = Math.round(0.05 * RATE), short = [];
  for (let i = 0; i + s <= x.length; i += s) { let q = 0; for (let j = i; j < i + s; j++) q += x[j] * x[j]; if (db(Math.sqrt(q / s)) > -60) short.push(Math.sqrt(q / s)); }
  short.sort((a, b) => a - b);
  return { gated: r1(db(Math.sqrt(m2))), loudest400ms: r1(db(Math.sqrt(Math.max(...ms)))), loudest50ms: r1(db(short.at(-1) ?? 0)), loud50ms: r1(db(short[Math.floor(short.length * 0.95)] ?? 0)), peak: r1(db(peak)), limiter: +(over / x.length * 100).toFixed(3) };
}
/** How soon twelve notes in a row (same players, pitches and gaps in beats) come round again; null if never. */
function repeats(ns) {
  const seen = new Map();
  let soonest = null;
  const key = (n) => n.cycle * 1000 + n.beat;
  for (let i = 0; i + 12 <= ns.length; i++) {
    const w = ns.slice(i, i + 12), s = w.map((n, k) => `${n.on}${n.rate.toFixed(4)}@${k ? (Math.round((n.at - w[k - 1].at) * n.bpm / 60 * 8) / 8) : ''}`).join(' ');
    if (seen.has(s)) { const gap = w[0].at - seen.get(s); soonest = soonest === null ? gap : Math.min(soonest, gap); }
    seen.set(s, w[0].at);
    void key;
  }
  return soonest === null ? null : r1(soonest);
}

const report = { levels: { MASTER: +MASTER.toFixed(3), MUSIC: +MUSIC.toFixed(3), SFX: +SFX.toFixed(3) }, music: {}, sfx: {}, load: { newRecipesMs: r1(newCost), allRecipesMs: r1(allCost), each: Object.fromEntries(['sticks', 'stone', 'huff', 'hum', 'tone', 'glass', 'sub', 'tick', 'pulse'].map((n) => [n, r1(cost[n])])) } };
for (const [k, c] of Object.entries(clips)) report.music[k] = { sec: r1(c.x.length / RATE), notes: c.ns.length, ...loud(c.x), repeatsAfter: k === 'old' ? '-' : repeats(c.ns) };
// A longer run of camp and of night, for the repeat check: ten minutes each.
for (const k of ['camp', 'night']) report.music[k].repeatsAfterIn10min = repeats(theme(k, 600, () => 0, () => 1, 7));
report.music.hunt.repeatsAtFullChase10min = repeats(theme('hunt', 600, () => 1, () => 1, 7));
// The hunt is a groove, so twelve notes come round within a bar or two; what should not come round is a whole phrase.
{
  const ns = theme('hunt', 600, () => 1, () => 1, 7), bars = new Map();
  for (const n of ns) { const b = bars.get(n.cycle) ?? { at: n.at - n.beat * 60 / n.bpm, s: [] }; b.s.push(`${n.on}${n.rate.toFixed(4)}@${Math.round(n.beat * 8) / 8}`); bars.set(n.cycle, b); }
  const all = [...bars.entries()].sort((a, b) => a[0] - b[0]).map(([, b]) => b), seen = new Map();
  let soonest = null;
  for (let i = 0; i + 8 <= all.length; i += 8) {
    const key = all.slice(i, i + 8).map((b) => b.s.join(',')).join('|');
    if (seen.has(key)) soonest = Math.min(soonest ?? Infinity, all[i].at - seen.get(key));
    seen.set(key, all[i].at);
  }
  report.music.hunt.eightBarPhraseRepeatsAfter10min = soonest === null ? null : r1(soonest);
}
// Sound effects at the volumes the game plays them, heard from close by.
for (const [name, vol] of [['stepGrass', 0.36], ['flint', 0.8], ['knock', 0.6], ['snarl', 1]]) {
  const b = bufs.get(name)[0], x = new Float32Array(Math.max(b.length, Math.round(0.4 * RATE)));
  for (let i = 0; i < b.length; i++) x[i] = b[i] * vol * SFX;
  const l = loud(x);
  report.sfx[`${name} ${vol}`] = { loudest50ms: l.loudest50ms, peak: l.peak };
}
const m = Object.entries(report.music).filter(([k]) => k !== 'old').map(([, v]) => v.gated);
report.checks = {
  noClipping: Object.values(report.music).every((v) => v.peak < 0),
  themesWithin3dB: r1(Math.max(...m) - Math.min(...m)),
  // A theme's loud notes against each effect's loudest moment: every theme should sit under flint, knock and snarl.
  musicBelowSfx: Object.fromEntries(Object.entries(report.music).map(([k, v]) => [k, Object.entries(report.sfx).filter(([, s]) => s.loudest50ms < v.loud50ms).map(([n]) => n)])),
};

/* ---------------------------------------------------------------- write */

// One listening gain for every clip, so they compare as they would in the game: the loudest peak at -1 dB.
const top = Math.max(...Object.values(clips).map((c) => c.x.reduce((a, v) => Math.max(a, Math.abs(v)), 0)));
const gain = 10 ** (-1 / 20) / top;
report.listeningGainDb = r1(db(gain));
function wav(x) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(x[i] * gain * 32767))), 44 + i * 2);
  return b;
}
const titles = { camp: 'Day in camp', night: 'Night at the fire', hunt: 'The hunt', years: 'The years', 'sovereign-hint': 'Sovereign: the hint of him', sovereign: "Sovereign's Theme", 'sovereign-chase': 'Sovereign: the chase', old: 'The old music, for comparison' };
for (const k of Object.keys(clips)) writeFileSync(join(OUT, `${k}.wav`), wav(clips[k].x));
writeFileSync(join(OUT, 'report.json'), JSON.stringify(report, null, 2));
writeFileSync(join(OUT, 'index.html'), `<!DOCTYPE html>
<html lang="en"><meta charset="utf-8"><title>Epoch I music</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#222}h2{font-size:1.05rem;margin:1.6rem 0 .2rem}h3{font-size:1rem;margin:1.4rem 0 .2rem}audio{width:100%}p{margin:.2rem 0}small{color:#666}</style>
<h1>Epoch I: four themes, one piece</h1>
<p>Each clip is rendered from the game's own code (src/score.ts and src/synth.ts), at the same listening level for all five, so you can compare them as they would sit in the game.</p>
${Object.keys(clips).filter((k) => !clips[k].sov).map((k) => `<h2>${titles[k]}</h2>\n<audio controls preload="none" src="${k}.wav"></audio>\n<p>${clips[k].idea}</p>\n<small>${report.music[k].sec} s, loudness ${report.music[k].gated} dB, peak ${report.music[k].peak} dB</small>`).join('\n')}
<h2>Soundtrack</h2>
<p>Themes for the rest of the game, starting with Sovereign's. His are made to sound unhuman: exact timing, one take of each sound, pure tones, notes outside the tribe's scale.</p>
${Object.keys(clips).filter((k) => clips[k].sov).map((k) => `<h3>${titles[k]}</h3>\n<audio controls preload="none" src="${k}.wav"></audio>\n<p>${clips[k].idea}</p>\n<small>${report.music[k].sec} s, loudness ${report.music[k].gated} dB, peak ${report.music[k].peak} dB</small>`).join('\n')}
</html>
`);
console.log(JSON.stringify(report, null, 1));
