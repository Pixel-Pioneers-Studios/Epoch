/**
 * Epoch I's music, as notes: four themes that are one piece in four moods. They share a motif (A D E D A G A on the
 * minor pentatonic below), and each has its own tempo and players: bone flute, humming voices, skin drums, sticks,
 * stones and breath, all made in synth.ts. sound.ts plays the notes. This file is pure: the playtester and
 * tools/music render the same notes offline.
 *
 * A theme is a stream of forms. A form is a few bars of notes, made fresh from a random source each time, so no two
 * are the same. Day and night alternate a form of music with a rest of silence; the hunt and the years are made one
 * bar at a time, so they can follow how hard you are chased or how far the years have run.
 */
export type Theme = 'camp' | 'night' | 'hunt' | 'years' | SovTheme;
/** Sovereign's Theme in its three forms: a hint while he is near or watching, the full piece once you have met him, the chase. */
export type SovTheme = 'sovereign-hint' | 'sovereign' | 'sovereign-chase';
export type Player = 'flute' | 'hum' | 'drum' | 'tap' | 'sticks' | 'stone' | 'huff' | 'tone' | 'glass' | 'sub' | 'tick' | 'pulse';
type Rng = () => number;

/** A minor pentatonic in semitones from the flute's A (A4), the same scale as the old music. */
export const SCALE = [-12, -9, -7, -5, -2, 0, 3, 5, 7, 10, 12];
/** Each pitched player's recorded note, in semitones from A4. */
const BASE: Partial<Record<Player, number>> = { flute: 0, hum: -24, tone: 0, glass: 12, sub: -36 };

export interface Note {
  /** Beats from the start of the form. */
  b: number;
  on: Player;
  vol: number;
  /** Playback rate: 1 is the recorded pitch. */
  rate: number;
}
export interface Form { theme: Theme; bpm: number; beats: number; notes: Note[]; rest: boolean }

/** The motif and its answers: scale steps and lengths in beats. Eight beats each. */
const MOTIF: [number[], number[]] = [[5, 7, 8, 7, 5, 4, 5], [1, 0.5, 1.5, 1, 1, 0.5, 2.5]];
const ANSWERS: [number[], number[]][] = [
  [[5, 7, 8, 9, 8, 7, 8], [1, 0.5, 1.5, 1, 1, 0.5, 2.5]], // goes up and stays open
  [[8, 7, 5, 4, 3, 4, 5], [1, 0.5, 1.5, 1, 1, 0.5, 2.5]], // comes home
  [[6, 7, 8, 7, 6, 5, 4], [1.5, 0.5, 1, 1, 1, 1, 2]], // turns round the C
];
/** The motif a step up the scale, for the second time through by day. */
const MOTIF_UP: [number[], number[]] = [[6, 8, 9, 8, 6, 5, 6], MOTIF[1]];

const rateOf = (on: Player, step: number, shift: number) => 2 ** ((SCALE[step] + shift - (BASE[on] ?? 0)) / 12);

/**
 * A phrase into `out`, starting at beat `at`. Some long notes start with a quick note above, a different few each time;
 * `ornament` is the chance of that.
 */
function phrase(out: Note[], r: Rng, [steps, lens]: [number[], number[]], at: number, on: Player, shift: number, vol: number, ornament = 0): void {
  let b = at;
  steps.forEach((s, i) => {
    const len = lens[i], v = vol * (0.85 + 0.25 * r()) * (i === 0 ? 1.1 : 1);
    if (len >= 1 && s + 1 < SCALE.length && r() < ornament) {
      out.push({ b, on, vol: v * 0.7, rate: rateOf(on, s + 1, shift) });
      out.push({ b: b + 0.25, on, vol: v, rate: rateOf(on, s, shift) });
    } else out.push({ b: b + (r() - 0.5) * 0.04, on, vol: v, rate: rateOf(on, s, shift) });
    b += len;
  });
}
const hit = (out: Note[], r: Rng, on: Player, b: number, vol: number) => out.push({ b: b + (r() - 0.5) * 0.02, on, vol: vol * (0.85 + 0.3 * r()), rate: 1 });
const pick = <T>(r: Rng, xs: T[]): T => xs[Math.floor(r() * xs.length)];

/** Day in camp: the flute plays the motif over sticks, unhurried, then a long rest. */
function camp(cycle: number, r: Rng, omen = false): Form {
  const bpm = 80;
  if (cycle % 2) return { theme: 'camp', bpm, beats: 4 * (8 + Math.floor(r() * 7)), notes: [], rest: true };
  const n: Note[] = [];
  const pats = [[0, 2], [0, 1.5, 2], [0, 2, 3, 3.5], [0, 1, 2.5]];
  const sticks = (bar: number, pat: number[], vol: number) => pat.forEach((b) => hit(n, r, 'sticks', bar * 4 + b, vol));
  sticks(0, [0, 2], 0.3); sticks(1, pick(r, pats), 0.35);
  phrase(n, r, MOTIF, 8, 'flute', 0, 0.34, 0.25); sticks(2, [0, 2], 0.3); sticks(3, [0, 2], 0.3);
  const ans = pick(r, ANSWERS);
  phrase(n, r, ans, 16, 'flute', 0, 0.32, 0.3); sticks(4, pick(r, pats), 0.32); sticks(5, pick(r, pats), 0.32);
  sticks(6, [0, 2, 3, 3.5], 0.38); hit(n, r, 'stone', 6 * 4 + 3.5, 0.32); sticks(7, pick(r, pats), 0.36); hit(n, r, 'stone', 7 * 4 + 1.5, 0.28);
  if (r() < 0.6) n.push({ b: 7 * 4, on: 'flute', vol: 0.24, rate: rateOf('flute', 8, 0) });
  phrase(n, r, r() < 0.5 ? MOTIF_UP : MOTIF, 32, 'flute', 0, 0.34, 0.35); sticks(8, [0, 2], 0.3); sticks(9, pick(r, pats), 0.3);
  phrase(n, r, ANSWERS[1], 40, 'flute', 0, 0.32, 0.25); sticks(10, pick(r, pats), 0.3); sticks(11, [0, 2], 0.28);
  // After the night his gate flickered, this last phrase sometimes bends its middle note down from D to his B flat: A, B flat,
  // E, the head of Sovereign's motif, played by the tribe's own flute (with its own drift). Meeting him pays it off.
  if (omen && r() < 0.4) for (const [b, st] of [[48, 0], [49, 1], [49.5, 7]]) n.push({ b: b + (r() - 0.5) * 0.04, on: 'flute', vol: 0.3, rate: 2 ** (st / 12) });
  else phrase(n, r, [[5, 7, 8], [1, 0.5, 6.5]], 48, 'flute', 0, 0.3);
  sticks(12, [0, 2], 0.24); sticks(13, [0], 0.2);
  sticks(14, [0], 0.16);
  return { theme: 'camp', bpm, beats: 64, notes: n, rest: false };
}

/** Night at the fire: the tribe hums the motif, slow, over a skin like a heartbeat; a low flute answers. */
function night(cycle: number, r: Rng): Form {
  const bpm = 56;
  if (cycle % 2) return { theme: 'night', bpm, beats: 4 * (7 + Math.floor(r() * 5)), notes: [], rest: true };
  const n: Note[] = [];
  for (let bar = 0; bar < 11; bar++) {
    const fade = bar < 9 ? 1 : 0.6;
    hit(n, r, 'drum', bar * 4, 0.42 * fade);
    if (r() < 0.55) hit(n, r, 'drum', bar * 4 + 2.5, 0.18 * fade);
  }
  const chord = (b: number, step: number, vol: number) => n.push({ b, on: 'hum', vol, rate: rateOf('hum', step, -24) });
  phrase(n, r, MOTIF, 8, 'hum', -24, 0.5, 0.15); chord(8, 3, 0.3); chord(12, 4, 0.26);
  phrase(n, r, pick(r, [ANSWERS[1], ANSWERS[2]]), 16, 'flute', -12, 0.24, 0.2);
  phrase(n, r, MOTIF, 24, 'hum', -24, 0.5, 0.2); phrase(n, r, [[8, 9, 9, 9, 8, 7, 8], MOTIF[1]], 24, 'hum', -24, 0.26); // a second voice a little above
  hit(n, r, 'tap', 33.5, 0.2); hit(n, r, 'tap', 35.5, 0.16);
  if (r() < 0.7) n.push({ b: 34, on: 'flute', vol: 0.2, rate: rateOf('flute', pick(r, [7, 8]), -12) });
  phrase(n, r, [[5, 7, 8, 7, 5], [1, 0.5, 2.5, 2, 4]], 40, 'hum', -24, 0.44); chord(40, 3, 0.24);
  return { theme: 'night', bpm, beats: 48, notes: n, rest: false };
}

/**
 * The hunt: one bar, made for how hard you are being chased (`d`, 0..1). Skins at first, then sticks, then the
 * hunters' breath, and when it is at its worst the flute crying the head of the motif.
 */
function hunt(cycle: number, r: Rng, d: number): Form {
  const bpm = 96 + 36 * d, n: Note[] = [], fill = cycle % 4 === 3, e = (k: number) => k / 2;
  hit(n, r, 'drum', 0, 0.85 * d); hit(n, r, 'drum', e(3), 0.55 * d);
  if (d > 0.5) hit(n, r, 'drum', e(5), 0.5 * d);
  if (d > 0.75 && fill) { hit(n, r, 'drum', e(6), 0.55 * d); hit(n, r, 'drum', e(7), 0.6 * d); }
  if (d > 0.3) { hit(n, r, 'sticks', e(2), 0.34 * d); hit(n, r, 'sticks', e(6), 0.34 * d); }
  if (d > 0.45) for (let k = 1; k < 8; k += 2) if (r() < 0.8) hit(n, r, 'tap', e(k), (k % 4 === 3 ? 0.36 : 0.2) * d);
  if (d > 0.6) { hit(n, r, 'huff', 0, 0.42 * d); hit(n, r, 'huff', e(4), 0.36 * d); }
  if (fill) pick(r, [[7], [6.5, 7], [5, 7]]).forEach((k) => hit(n, r, 'stone', e(k), 0.4 * d));
  // The flute's cries: the head of the motif, then its tail, a different turn of each every time.
  if (d > 0.7 && cycle % 8 === 2) phrase(n, r, pick(r, [[[5, 7, 8, 7], [0.5, 0.5, 1.5, 1.5]], [[5, 7, 8, 9], [0.5, 0.5, 1, 2]], [[7, 8, 7, 5], [0.5, 0.5, 1.5, 1.5]]]), 0, 'flute', 0, 0.34 * d);
  if (d > 0.7 && cycle % 8 === 6) phrase(n, r, pick(r, [[[8, 7, 5, 4], [0.5, 0.5, 1.5, 1.5]], [[8, 7, 5, 5], [1, 0.5, 0.5, 2]], [[9, 8, 7, 5], [0.5, 0.5, 1, 2]]]), 0, 'flute', 0, 0.3 * d);
  return { theme: 'hunt', bpm, beats: 4, notes: n, rest: false };
}

/**
 * The years passing: one bar at a time, building as the settlement grows (`k`, 0..1 through the time skip). First a
 * hummed note, then the heartbeat, the sticks, the motif on the flute, more voices and stones, and at the end everyone.
 */
function years(cycle: number, r: Rng, k: number): Form {
  const bpm = 68 + 22 * k, n: Note[] = [], half = cycle % 2;
  if (k >= 0.97) {
    n.push({ b: 0, on: 'hum', vol: 0.5, rate: rateOf('hum', 5, -24) }, { b: 0, on: 'hum', vol: 0.36, rate: rateOf('hum', 8, -24) });
    n.push({ b: 0, on: 'flute', vol: 0.34, rate: rateOf('flute', 5, 0) });
    hit(n, r, 'drum', 0, 0.7);
    return { theme: 'years', bpm, beats: 16, notes: n, rest: false };
  }
  n.push({ b: 0, on: 'hum', vol: 0.3 + 0.15 * k, rate: rateOf('hum', half ? 4 : 5, -24) });
  if (k > 0.2) n.push({ b: 2, on: 'hum', vol: 0.2 + 0.12 * k, rate: rateOf('hum', half ? 7 : 8, -24) });
  if (k > 0.1) { hit(n, r, 'drum', 0, 0.3 + 0.4 * k); if (k > 0.35) hit(n, r, 'drum', 2, 0.25 + 0.3 * k); }
  if (k > 0.28) { hit(n, r, 'sticks', 1, 0.3); hit(n, r, 'sticks', 3, 0.3); }
  if (k > 0.55) for (const b of [0.5, 1.5, 2.5, 3.5]) hit(n, r, 'sticks', b, 0.18);
  if (k > 0.4) {
    // Half the motif in each bar: the first half, then the second.
    const [steps, lens] = MOTIF, cut = 3, s = half ? steps.slice(cut) : steps.slice(0, cut), l = half ? lens.slice(cut) : lens.slice(0, cut);
    phrase(n, r, [s, l.map((x) => x * (half ? 0.8 : 4 / 3))], 0, 'flute', 0, 0.26 + 0.12 * k, 0.2);
    if (k > 0.6) phrase(n, r, [s, l.map((x) => x * (half ? 0.8 : 4 / 3))], 0, 'hum', -24, 0.28, 0);
  }
  if (k > 0.6) { hit(n, r, 'stone', 3.5, 0.3); if (half) hit(n, r, 'stone', 1.5, 0.24); }
  if (k > 0.78) { hit(n, r, 'drum', 1.5, 0.45); hit(n, r, 'drum', 3, 0.4); hit(n, r, 'huff', 1, 0.3); hit(n, r, 'huff', 3, 0.3); hit(n, r, 'tap', 3.5, 0.3); }
  return { theme: 'years', bpm, beats: 4, notes: n, rest: false };
}


/* ------------------------------------------------------------ Sovereign's Theme */
/*
 * He does not belong to the age he is heard in, so neither does his music. The tribe's players breathe, drift a little
 * in time and are never quite the same note twice; his are pure tones, struck glass, a low sine, a clock's tick and a
 * beat with no skin in it, one take each, on the beat to the sample, every note of a line at one weight. The tribe plays
 * on the five notes of the pentatonic; his motif lives in the gaps between them.
 *
 * The motif: A, B flat, E, E flat (in semitones from A4: 0 1 7 6), three even beats and a long one. A half step and a
 * tritone, neither of them in the tribe's scale. Played backwards it is itself a tritone higher (6 7 1 0), and the
 * development uses that.
 */
export const SOV_MOTIF: [number[], number[]] = [[0, 1, 7, 6], [1, 1, 1, 3]];
const semi = (on: Player, s: number) => 2 ** ((s - (BASE[on] ?? 0)) / 12);
/** A line of his: exact, no ornament, no drift, every note the same weight. */
function line(out: Note[], on: Player, [steps, lens]: [number[], number[]], at: number, shift: number, vol: number, stretch = 1): void {
  let b = at;
  steps.forEach((s, i) => { out.push({ b, on, vol, rate: semi(on, s + shift) }); b += lens[i] * stretch; });
}
const put = (out: Note[], on: Player, b: number, s: number | null, vol: number) => out.push({ b, on, vol, rate: s === null ? 1 : semi(on, s) });
const ticks = (out: Note[], from: number, to: number, every: number, vol: number) => { for (let b = from; b < to - 1e-6; b += every) put(out, 'tick', b, null, vol * (b % 1 ? 0.6 : 1)); };

/** Near, or watching: a few bars at a time, mostly silence over a low A; now and then two or three notes of the motif. */
function sovHint(cycle: number, r: Rng): Form {
  const n: Note[] = [];
  put(n, 'sub', 0, -36, 0.28);
  const k = cycle === 0 ? 0 : Math.floor(r() * 4);
  if (k === 0) { ticks(n, 4, 8, 1, 0.12); put(n, 'tone', 8, 0, 0.22); put(n, 'tone', 9, 1, 0.22); }
  else if (k === 1) put(n, 'glass', 6, 6 + 12, 0.14);
  else if (k === 2) { put(n, 'tone', 4, 0, 0.2); put(n, 'tone', 5, 1, 0.2); put(n, 'tone', 6, 7, 0.2); }
  else { ticks(n, 2, 6, 0.5, 0.1); put(n, 'glass', 8, 12, 0.12); }
  return { theme: 'sovereign-hint', bpm: 60, beats: 12, notes: n, rest: false };
}

/**
 * The full theme, once, when you have met him: 120 s at 60 bpm (one beat a second, a clock), then nothing.
 * Statement (bars 1-6), development (7-14: the motif backwards, then a minor third up, then in canon with itself a beat
 * apart, a tritone up over the low E flat), the man in him (15-20: the tribe's hum starts their own motif and his tone
 * bends it to his, then for two bars the two hold one A together), return (21-26: everything at once, cut off dead),
 * and a last statement alone, ending on the E flat, unresolved.
 */
function sovFull(cycle: number): Form {
  if (cycle > 0) return { theme: 'sovereign', bpm: 60, beats: 8, notes: [], rest: true };
  const n: Note[] = [];
  for (let bar = 0; bar < 14; bar++) put(n, 'sub', bar * 4, bar >= 10 && bar < 14 ? -30 : -36, bar < 2 ? 0.2 + 0.05 * bar : 0.32);
  ticks(n, 4, 32, 1, 0.1); ticks(n, 32, 56, 0.5, 0.11);
  line(n, 'tone', SOV_MOTIF, 8, 0, 0.4);
  line(n, 'tone', SOV_MOTIF, 16, 0, 0.36); line(n, 'glass', SOV_MOTIF, 16, 12, 0.18);
  line(n, 'tone', [[6, 7, 1, 0], SOV_MOTIF[1]], 24, 0, 0.36);
  line(n, 'tone', SOV_MOTIF, 32, 3, 0.36); line(n, 'glass', SOV_MOTIF, 34, 15, 0.16);
  line(n, 'tone', SOV_MOTIF, 40, 6, 0.38); line(n, 'glass', SOV_MOTIF, 41, 18, 0.2);
  line(n, 'tone', SOV_MOTIF, 48, 0, 0.4); line(n, 'glass', SOV_MOTIF, 49, 12, 0.22);
  for (let b = 40; b < 56; b += 2) put(n, 'pulse', b, null, 0.28);
  // The man in him: the tribe's hum, a little loose in time as people are, and his tone answering it.
  for (const bar of [14, 16, 18]) put(n, 'sub', bar * 4, -36, 0.22);
  const hum = (b: number, steps: number[], lens: number[], vol: number) => { let t = b; steps.forEach((s, i) => { n.push({ b: t + [0.03, -0.02, 0.04, -0.01, 0.02][i % 5], on: 'hum', vol, rate: semi('hum', s - 24) }); t += lens[i]; }); };
  hum(56, [0, 5, 7, 5, 0], [1, 0.5, 1.5, 1, 4], 0.42);
  line(n, 'tone', [[0, 1], [1, 3]], 64, 0, 0.3);
  hum(66, [0, 5, 7], [1, 0.5, 4], 0.38); line(n, 'tone', [[7, 6], [1, 5]], 68, 0, 0.32);
  put(n, 'hum', 72, -24, 0.36); put(n, 'tone', 72, 0, 0.26); put(n, 'glass', 76, 12, 0.1);
  // Return: all of it, then cut.
  for (let bar = 20; bar < 25; bar++) put(n, 'sub', bar * 4, bar % 2 ? -30 : -36, 0.34);
  ticks(n, 80, 99, 0.25, 0.1);
  for (let b = 80; b < 99; b += 2) put(n, 'pulse', b, null, 0.34);
  line(n, 'tone', SOV_MOTIF, 80, 0, 0.4); line(n, 'glass', SOV_MOTIF, 80, 12, 0.22);
  line(n, 'tone', SOV_MOTIF, 88, 0, 0.34, 2); line(n, 'glass', SOV_MOTIF, 88, 12, 0.2); line(n, 'glass', SOV_MOTIF, 92, 15, 0.18);
  line(n, 'tone', SOV_MOTIF, 96, 12, 0.36); line(n, 'tone', SOV_MOTIF, 96, 0, 0.36); line(n, 'glass', SOV_MOTIF, 96, 12, 0.22);
  // Silence, beats 100 to 104. Then the motif alone, and the low A under its last note.
  line(n, 'tone', SOV_MOTIF, 104, 0, 0.28); put(n, 'sub', 107, -36, 0.24); put(n, 'glass', 112, 6 + 12, 0.1);
  return { theme: 'sovereign', bpm: 60, beats: 120, notes: n, rest: false };
}

/** The chase: one bar at a time at 144 bpm, harder with `d` (0..1), and never a sample out of time. */
function sovChase(cycle: number, d: number): Form {
  const n: Note[] = [], k = cycle % 8;
  ticks(n, 0, 4, d > 0.5 ? 0.25 : 0.5, 0.13 * (0.6 + 0.4 * d));
  for (let b = 0; b < 4; b += d > 0.5 ? 1 : 2) put(n, 'pulse', b, null, (b ? 0.42 : 0.55) * (0.6 + 0.4 * d));
  if (k % 2 === 0) put(n, 'sub', 0, k === 4 ? -30 : -36, 0.32);
  if (k === 0 || k === 4) line(n, 'tone', [SOV_MOTIF[0], [0.5, 0.5, 0.5, 2.5]], 0, k === 4 ? 6 : 0, 0.34);
  if ((k === 2 || k === 6) && d > 0.6) line(n, 'glass', [[6, 7, 1, 0], [0.5, 0.5, 0.5, 2.5]], 0, 12, 0.2);
  if (k === 7) { put(n, 'glass', 3, 7 + 12, 0.18); put(n, 'glass', 3.5, 6 + 12, 0.18); }
  return { theme: 'sovereign-chase', bpm: 144, beats: 4, notes: n, rest: false };
}

/**
 * The next form of a theme: `cycle` counts forms since the theme began, `d` is the chase or the years (0..1). `omen`: his
 * gate has been seen, so the camp flute may carry the head of his motif.
 */
export function form(theme: Theme, cycle: number, r: Rng, d = 0, omen = false): Form {
  const f = theme === 'camp' ? camp(cycle, r, omen) : theme === 'night' ? night(cycle, r) : theme === 'hunt' ? hunt(cycle, r, d) : theme === 'years' ? years(cycle, r, d)
    : theme === 'sovereign-hint' ? sovHint(cycle, r) : theme === 'sovereign' ? sovFull(cycle) : sovChase(cycle, d);
  for (const n of f.notes) n.vol *= GAIN[theme];
  return f;
}
/**
 * Each theme's level, measured with tools/music/render.mjs: all four within 3 dB of each other, and the notes of day
 * and night no louder than your own footsteps, flint and knocks.
 */
const GAIN: Record<Theme, number> = { camp: 0.75, night: 0.72, hunt: 0.47, years: 0.6, 'sovereign-hint': 1.15, sovereign: 0.65, 'sovereign-chase': 0.5 };
/** Seconds in a bar of this form. */
export const barSec = (f: Form): number => (4 * 60) / f.bpm;
