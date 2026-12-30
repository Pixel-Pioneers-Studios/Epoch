/**
 * Every sound in the game, made from scratch as raw samples: no audio files, nothing to license or download.
 * Built once behind the loading screen (see loading.ts) and played by sound.ts. Each recipe returns one mono take;
 * most have several takes so that repeated footsteps or knocks never sound like the same recording twice.
 * Pure maths, no Web Audio, so the playtester can measure the results.
 */
import { mulberry32 } from './noise';

export const RATE = 32000;
const TAU = Math.PI * 2;

type Rng = () => number;
type Buf = Float32Array;
interface Recipe {
  /** Different versions to pick from. */
  takes: number;
  /** Plays round and round without a seam. */
  loop?: boolean;
  /** Loudest sample after levelling. */
  peak: number;
  make: (r: Rng, take: number) => Buf;
}

/* ------------------------------------------------------------------ tools */

const buf = (sec: number): Buf => new Float32Array(Math.round(sec * RATE));
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Value at time `t` along points [time, value], in straight lines. */
function along(pts: [number, number][], t: number): number {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (t < pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (t - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return pts[pts.length - 1][1];
}
/** A quick rise, then a fall by 1/e every `fall` seconds. */
const hitEnv = (t: number, rise: number, fall: number) => (t < 0 ? 0 : t < rise ? t / rise : Math.exp(-(t - rise) / fall));

/** White noise, or softer the closer `warm` is to 1. */
function noise(r: Rng, sec: number, warm = 0): Buf {
  const o = buf(sec);
  let y = 0;
  for (let i = 0; i < o.length; i++) { y = y * warm + (r() * 2 - 1) * (1 - warm); o[i] = y; }
  return o;
}

type Freq = number | ((t: number) => number);
/** A resonant filter whose frequency can move. */
function filter(x: Buf, kind: 'lp' | 'hp' | 'bp', f: Freq, q = 0.7): Buf {
  const o = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % 32 === 0 && (i === 0 || typeof f !== 'number')) {
      const w = (TAU * clamp(typeof f === 'number' ? f : f(i / RATE), 10, RATE * 0.45)) / RATE;
      const c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
      if (kind === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; } else if (kind === 'hp') { b0 = b2 = (1 + c) / 2; b1 = -1 - c; } else { b0 = al; b1 = 0; b2 = -al; }
      b0 /= a0; b1 /= a0; b2 /= a0; a1 = (-2 * c) / a0; a2 = (1 - al) / a0;
    }
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y;
    o[i] = y;
  }
  return o;
}
function shape(x: Buf, env: (t: number) => number): Buf {
  for (let i = 0; i < x.length; i++) x[i] *= env(i / RATE);
  return x;
}
/** Add `b` into `a`, starting `at` seconds in. */
function mix(a: Buf, b: Buf, vol = 1, at = 0): Buf {
  const s = Math.round(at * RATE);
  for (let i = Math.max(0, -s); i < b.length && i + s < a.length; i++) a[i + s] += b[i] * vol;
  return a;
}
/** Make the end run into the start: the last `x` seconds are folded over the first. */
function seamless(a: Buf, x: number): Buf {
  const n = Math.round(x * RATE), o = a.slice(0, a.length - n);
  for (let i = 0; i < n; i++) { const k = (i / n) * Math.PI * 0.5; o[i] = a[i] * Math.sin(k) + a[a.length - n + i] * Math.cos(k); }
  return o;
}
/** A struck object ringing: [frequency, loudness, fall in seconds] for each of its tones. */
function ring(sec: number, modes: [number, number, number][]): Buf {
  const o = buf(sec);
  for (const [f, v, d] of modes) for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] += Math.sin(TAU * f * t) * v * hitEnv(t, 0.0008, d); }
  return o;
}
/** Many short bursts of noise, like stalks or grit moving: `n` of them over `sec`, between two frequencies. */
function rustle(r: Rng, sec: number, n: number, lo: number, hi: number, fall = 0.008): Buf {
  const o = buf(sec);
  for (let k = 0; k < n; k++) {
    const f = lo * (hi / lo) ** r();
    const g = shape(filter(noise(r, fall * 7), 'bp', f, 1.2), (t) => hitEnv(t, 0.001, fall * (0.5 + r() * 0.02)));
    mix(o, g, 0.3 + r() * 0.7, r() ** 1.3 * Math.max(0, sec - fall * 7));
  }
  return o;
}
/** A soft low knock: a falling tone with a little noise on its edge. */
function thump(r: Rng, sec: number, f: number, fall: number, edge = 0.3): Buf {
  const o = buf(sec);
  let ph = 0;
  for (let i = 0; i < o.length; i++) { const t = i / RATE; ph += (TAU * f * (1 + 0.9 * Math.exp(-t / 0.012))) / RATE; o[i] = Math.sin(ph) * hitEnv(t, 0.002, fall); }
  return mix(o, shape(filter(noise(r, sec), 'lp', f * 7), (t) => hitEnv(t, 0.001, fall * 0.4)), edge * 2);
}

/**
 * A throat: a buzz at pitch `f0` shaped by the resonances of a mouth. `rough` shakes it (a growl), `breath` mixes in air.
 * Formants are [frequency, width as Q, loudness].
 */
function throat(r: Rng, sec: number, f0: Freq, formants: [Freq, number, number][], env: (t: number) => number, o: { rough?: number; roughHz?: number; breath?: number; soft?: number } = {}): Buf {
  const src = buf(sec), soft = o.soft ?? 0.4;
  let ph = 0, rp = 0, jit = 0, lp = 0;
  for (let i = 0; i < src.length; i++) {
    const t = i / RATE;
    if (i % 64 === 0) jit = jit * 0.9 + (r() - 0.5) * 0.006;
    ph += ((typeof f0 === 'number' ? f0 : f0(t)) * (1 + jit)) / RATE;
    rp += ((o.roughHz ?? 28) * (1 + jit * 20)) / RATE;
    const p = ph - Math.floor(ph);
    // The glottis: opens smoothly, shuts sharply.
    const g = p < 0.6 ? Math.sin((p / 0.6) * Math.PI * 0.5) ** 2 * 2 - 1 : -1 + 2 * (1 - (p - 0.6) / 0.4) ** 2;
    const flutter = 1 - (o.rough ?? 0) * (0.5 + 0.5 * Math.sin(TAU * rp)) ** 2;
    lp = lp * soft + (g * flutter + (r() * 2 - 1) * (o.breath ?? 0.05)) * (1 - soft);
    src[i] = lp;
  }
  const out = buf(sec);
  for (const [f, q, v] of formants) mix(out, filter(src, 'bp', f, q), v);
  return shape(out, env);
}

/** Echoes off the far side of the valley: a few, each later, quieter and duller. */
function valley(x: Buf, tail: number, wet: number): Buf {
  const o = new Float32Array(x.length + Math.round(tail * RATE));
  mix(o, x);
  let e = x;
  [0.31, 0.52, 0.83, 1.21].forEach((d, i) => { e = filter(e, 'lp', 1500 / (i + 1)); mix(o, e, wet * 0.75 ** i, d); });
  return o;
}

/* ------------------------------------------------------------------ the recipes */

const step = (weight: number, f: number, tex: (r: Rng) => Buf, vol: number) => (r: Rng): Buf => {
  const o = buf(0.34);
  mix(o, thump(r, 0.2, f * (0.9 + r() * 0.2), 0.03, 0.25), weight);          // the heel
  mix(o, thump(r, 0.16, f * 1.3, 0.018, 0.4), weight * 0.45, 0.07 + r() * 0.02); // the ball of the foot
  return mix(o, tex(r), vol, 0.005);
};

/** A person's shout: pitch and two mouth shapes to move between. */
const cry = (f0: [number, number][], a: [number, number], b: [number, number], sec: number, breath: number) => (r: Rng): Buf => {
  const k = 0.93 + r() * 0.16;
  const vib = r() * TAU;
  return valley(throat(r, sec, (t) => along(f0, t) * k * (1 + 0.012 * Math.sin(TAU * 5.5 * t + vib)),
    [[(t) => lerp(a[0], b[0], t / sec), 7, 1], [(t) => lerp(a[1], b[1], t / sec), 9, 0.55], [2700, 9, 0.22], [3500, 8, 0.1]],
    (t) => ease(0, 0.05, t) * (1 - ease(sec * 0.6, sec, t)), { breath }), 1.3, 0.1);
};

export const RECIPES = {
  /* feet */
  stepGrass: { takes: 6, peak: 0.5, make: step(0.5, 78, (r) => rustle(r, 0.22, 26, 1500, 6500, 0.007), 0.5) },
  stepDirt: { takes: 6, peak: 0.5, make: step(0.8, 92, (r) => rustle(r, 0.14, 16, 700, 3200, 0.005), 0.4) },
  stepStone: { takes: 6, peak: 0.5, make: step(0.6, 130, (r) => mix(rustle(r, 0.1, 10, 1800, 5000, 0.003), ring(0.1, [[900 + r() * 300, 0.25, 0.006], [2300, 0.12, 0.004]]), 1), 0.6) },
  stepSnow: { takes: 4, peak: 0.45, make: step(0.35, 70, (r) => rustle(r, 0.28, 44, 900, 3800, 0.009), 0.6) },
  stepWater: {
    takes: 4, peak: 0.55, make: (r) => {
      const o = buf(0.6);
      mix(o, shape(filter(noise(r, 0.5), 'bp', (t) => 900 + 1500 * Math.exp(-t / 0.08), 0.7), (t) => hitEnv(t, 0.015, 0.09)), 1);
      for (let k = 0; k < 9; k++) mix(o, bubble(r, 500 + r() * 1100), 0.22, 0.06 + r() * 0.35);
      return o;
    },
  },
  hoof: { takes: 4, peak: 0.6, make: (r) => mix(thump(r, 0.22, 68 + r() * 14, 0.032, 0.5), rustle(r, 0.12, 8, 800, 3000, 0.005), 0.25) },
  paw: { takes: 4, peak: 0.4, make: (r) => mix(thump(r, 0.16, 85 + r() * 15, 0.02, 0.2), rustle(r, 0.12, 9, 1500, 5000, 0.005), 0.25) },
  land: { takes: 2, peak: 0.7, make: (r) => mix(mix(buf(0.5), thump(r, 0.4, 58, 0.07, 0.5)), rustle(r, 0.35, 30, 900, 5000, 0.009), 0.35) },

  /* blows */
  whoosh: { takes: 3, peak: 0.45, make: (r) => shape(filter(noise(r, 0.36), 'bp', (t) => 450 + 1900 * Math.sin(clamp(t / 0.3) * Math.PI), 1.6), (t) => Math.sin(clamp(t / 0.32) * Math.PI) ** 2) },
  hit: {
    takes: 3, peak: 0.9, make: (r) => {
      const o = mix(buf(0.5), thump(r, 0.45, 74 + r() * 12, 0.075, 0.9));
      mix(o, shape(filter(noise(r, 0.2), 'bp', 1100, 0.8), (t) => hitEnv(t, 0.001, 0.022)), 1.1);
      return mix(o, rustle(r, 0.18, 14, 400, 1700, 0.012), 0.5, 0.012); // the wet part
    },
  },
  // A point going in: a short tear and a dull stop, with less of the thump of a club.
  stab: {
    takes: 3, peak: 0.85, make: (r) => {
      const o = mix(buf(0.45), shape(filter(noise(r, 0.12), 'bp', (t) => 2600 - 9000 * t, 1.1), (t) => hitEnv(t, 0.002, 0.03)), 1);
      mix(o, thump(r, 0.3, 96 + r() * 14, 0.045, 0.6), 0.8, 0.012);
      return mix(o, rustle(r, 0.22, 18, 350, 1500, 0.012), 0.6, 0.02);
    },
  },
  hurt: { takes: 3, peak: 0.85, make: (r) => mix(thump(r, 0.5, 62, 0.11, 0.7), shape(filter(noise(r, 0.3), 'bp', 600, 0.9), (t) => hitEnv(t, 0.002, 0.04)), 0.9) },
  bite: {
    takes: 2, peak: 0.9, make: (r) => {
      const o = mix(buf(0.4), thump(r, 0.3, 95, 0.05, 0.7));
      for (const at of [0, 0.028, 0.061]) mix(o, shape(filter(noise(r, 0.05), 'bp', 1700 + r() * 900, 2), (t) => hitEnv(t, 0.0006, 0.007)), 1.2, at);
      return mix(o, rustle(r, 0.25, 12, 500, 2000, 0.014), 0.5, 0.05);
    },
  },
  spearLand: { takes: 2, peak: 0.6, make: (r) => mix(mix(buf(0.5), thump(r, 0.2, 110, 0.03, 0.8)), ring(0.45, [[188, 0.5, 0.11], [412, 0.22, 0.06], [690, 0.1, 0.03]]), 0.6, 0.004) },

  /* work */
  knock: { takes: 4, peak: 0.55, make: (r) => { const k = 0.9 + r() * 0.25; return mix(ring(0.3, [[310 * k, 0.8, 0.035], [720 * k, 0.5, 0.02], [1480 * k, 0.25, 0.01]]), thump(r, 0.2, 100, 0.02, 0.4), 0.5); } },
  flint: { takes: 5, peak: 0.5, make: (r) => { const k = 0.88 + r() * 0.3; return mix(ring(0.25, [[1870 * k, 0.5, 0.012], [3140 * k, 0.6, 0.016], [4730 * k, 0.4, 0.01], [7100 * k, 0.2, 0.006]]), rustle(r, 0.12, 5, 3000, 8000, 0.003), 0.5); } },
  gather: { takes: 4, peak: 0.45, make: (r) => shape(rustle(r, 0.55, 75, 1300, 6500, 0.009), (t) => Math.sin(clamp(t / 0.55) * Math.PI) ** 0.7) },
  dig: { takes: 4, peak: 0.6, make: (r) => mix(mix(buf(0.45), thump(r, 0.2, 105, 0.028, 0.9)), shape(rustle(r, 0.34, 60, 500, 3000, 0.008), (t) => hitEnv(t, 0.06, 0.12)), 0.9, 0.02) },
  cloth: { takes: 2, peak: 0.4, make: (r) => { const o = buf(0.9); for (const at of [0, 0.28, 0.52]) mix(o, shape(filter(noise(r, 0.3), 'bp', 900 + r() * 900, 0.7), (t) => Math.sin(clamp(t / 0.28) * Math.PI) ** 2), 0.6 + r() * 0.4, at); return o; } },
  cut: { takes: 3, peak: 0.45, make: (r) => mix(shape(filter(noise(r, 0.3), 'bp', (t) => 1500 + 2600 * t / 0.3, 1.5), (t) => Math.sin(clamp(t / 0.26) * Math.PI)), rustle(r, 0.3, 12, 400, 1600, 0.015), 0.6) },
  sizzle: {
    takes: 1, peak: 0.4, make: (r) => {
      const o = shape(filter(noise(r, 2.6), 'hp', 3600), (t) => 0.3 * ease(0, 0.1, t) * (1 - ease(1.2, 2.6, t)));
      for (let k = 0; k < 90; k++) mix(o, shape(filter(noise(r, 0.02), 'bp', 2500 + r() * 5000, 2), (t) => hitEnv(t, 0.0005, 0.003)), 0.8 * r(), r() ** 1.4 * 2.4);
      return o;
    },
  },

  /* fire */
  ignite: {
    takes: 1, peak: 0.85, make: (r) => {
      const o = shape(filter(noise(r, 2.4, 0.5), 'lp', (t) => 250 + 2400 * Math.sin(clamp(t / 1.3) * Math.PI) ** 2, 0.9), (t) => ease(0, 0.16, t) * Math.exp(-Math.max(0, t - 0.3) / 0.6));
      mix(o, thump(r, 0.8, 46, 0.22, 0.2), 0.35, 0.05);
      for (let k = 0; k < 34; k++) mix(o, crackle(r), 0.25 + r() * 0.4, 0.1 + r() ** 1.6 * 2);
      return o;
    },
  },
  fire: {
    takes: 1, loop: true, peak: 0.6, make: (r) => {
      const n = 8.5, o = shape(filter(noise(r, n, 0.94), 'lp', 420), (t) => 2.2 * (0.8 + 0.2 * Math.sin(t * 5.1) * Math.sin(t * 1.7 + 1)));
      mix(o, shape(filter(noise(r, n), 'bp', 1600, 0.4), (t) => 0.5 + 0.3 * Math.sin(t * 3.3) * Math.sin(t * 7.9)), 0.09);
      for (let k = 0; k < 72; k++) mix(o, crackle(r), r() ** 2.2 * 0.75 + 0.04, r() * (n - 0.6));
      return seamless(o, 0.5);
    },
  },
  fireOut: { takes: 1, peak: 0.4, make: (r) => shape(filter(noise(r, 2), 'hp', (t) => 5000 - 1700 * t), (t) => hitEnv(t, 0.04, 0.5)) },
  lighter: {
    takes: 1, peak: 0.5, make: (r) => {
      const o = buf(1.1);
      let p = 0, q = 0;
      for (let i = 0; i < o.length; i++) {
        const t = i / RATE;
        p += (110 + 1500 * ease(0, 0.16, t)) / RATE; q += (112 + 1512 * ease(0, 0.16, t)) / RATE;
        o[i] = (((p % 1) - 0.5) * 0.3 + ((q % 1) - 0.5) * 0.3 + Math.sin(TAU * p * 2) * 0.3) * ease(0, 0.02, t) * Math.exp(-Math.max(0, t - 0.25) / 0.25);
      }
      return mix(filter(o, 'lp', 5200), shape(filter(noise(r, 1.1), 'hp', 4200), (t) => hitEnv(t, 0.1, 0.2)), 0.35);
    },
  },

  /* the valley */
  wind: {
    takes: 1, loop: true, peak: 0.6, make: (r) => {
      const n = 17, w = noise(r, n, 0.75), gust = (t: number) => 0.5 + 0.28 * Math.sin((TAU * t) / 7.3) + 0.22 * Math.sin((TAU * t) / 3.1 + 2);
      const o = shape(filter(w, 'bp', (t) => 240 + 260 * gust(t), 0.6), (t) => 0.5 + 0.7 * gust(t));
      mix(o, shape(filter(w, 'bp', (t) => 620 + 420 * gust(t + 0.4), 3.5), (t) => gust(t) ** 2), 0.28);       // the whistle in it
      mix(o, shape(filter(noise(r, n), 'bp', 3400, 0.5), (t) => gust(t - 0.3) ** 3), 0.05);                 // leaves
      return seamless(o, 2);
    },
  },
  rain: {
    takes: 1, loop: true, peak: 0.45, make: (r) => {
      const n = 9, o = shape(filter(noise(r, n), 'bp', 2600, 0.35), () => 0.5);
      mix(o, shape(filter(noise(r, n), 'bp', 700, 0.5), (t) => 0.3 + 0.1 * Math.sin((TAU * t) / 4.1)), 0.7);
      for (let k = 0; k < 240; k++) mix(o, bubble(r, 1200 + r() * 2600), 0.03 + r() * 0.07, r() * (n - 0.3)); // drops off the leaves
      return seamless(o, 1.2);
    },
  },
  /** A crack, then the sky rolling away from you. */
  thunder: {
    takes: 2, peak: 0.9, make: (r) => {
      const n = 5.5, o = shape(filter(noise(r, n, 0.9), 'lp', (t) => 420 * Math.exp(-t * 0.7) + 60, 0.7), (t) => hitEnv(t, 0.02, 1.3) * (0.65 + 0.35 * Math.sin(t * 9 + Math.sin(t * 5))));
      mix(o, shape(filter(noise(r, 0.5), 'bp', 1400, 0.5), (t) => hitEnv(t, 0.002, 0.07)), 0.5);
      for (let k = 0; k < 6; k++) mix(o, thump(r, 0.9, 36 + r() * 16, 0.25, 0.5), 0.3 + r() * 0.4, r() * 3);
      return valley(o, 1, 0.2);
    },
  },
  trumpet: { takes: 2, peak: 0.8, make: (r) => { const n = 1.9, k = 0.92 + r() * 0.16; return valley(throat(r, n, (t) => k * along([[0, 260], [0.2, 470], [0.9, 520], [1.4, 430], [1.9, 280]], t), [[520, 2, 1], [1250, 2.5, 0.9], [2500, 3, 0.5]], (t) => ease(0, 0.08, t) * (1 - ease(1.2, n, t)), { rough: 0.45, roughHz: 44, breath: 0.5, soft: 0.15 }), 1.4, 0.16); } },
  water: {
    takes: 1, loop: true, peak: 0.45, make: (r) => {
      const n = 10.5, o = shape(filter(noise(r, n, 0.6), 'bp', 520, 0.6), (t) => 0.25 + 0.5 * Math.max(0, Math.sin((TAU * t) / 2.6)) ** 2 + 0.3 * Math.max(0, Math.sin((TAU * t) / 3.7 + 1)) ** 2);
      for (let k = 0; k < 70; k++) mix(o, bubble(r, 350 + r() * 900), 0.05 + r() * 0.1, r() * (n - 0.3));
      return seamless(o, 1.2);
    },
  },
  crickets: {
    takes: 1, loop: true, peak: 0.4, make: (r) => {
      const n = 12, o = buf(n + 0.5);
      for (let c = 0; c < 6; c++) {
        // Each one trills at its own pitch and pace: three or four pulses, a rest, again.
        const f = 3900 + r() * 1300, gap = 0.55 + r() * 0.5, vol = 0.25 + r() * 0.75, pulses = 3 + Math.floor(r() * 2);
        for (let at = r() * gap; at < n; at += gap * (0.92 + r() * 0.16)) for (let p = 0; p < pulses; p++) {
          const s = Math.round((at + p * 0.034) * RATE), len = Math.round(0.024 * RATE);
          for (let i = 0; i < len && s + i < o.length; i++) o[s + i] += Math.sin((TAU * f * i) / RATE) * Math.sin((i / len) * Math.PI) ** 2 * vol;
        }
      }
      return seamless(o, 0.5);
    },
  },
  /** The heat, rasping: many of them, swelling and thinning together. */
  cicadas: {
    takes: 1, loop: true, peak: 0.35, make: (r) => {
      const n = 12.5, o = buf(n);
      for (let c = 0; c < 5; c++) {
        const f = 4300 + r() * 1900, hz = 62 + r() * 46, p = r() * TAU, vol = 0.4 + r() * 0.6, swell = 2 + Math.floor(r() * 3);
        const x = filter(noise(r, n), 'bp', f, 7);
        for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] += x[i] * vol * (0.25 + 0.75 * Math.max(0, Math.sin(TAU * hz * t)) ** 2) * (0.55 + 0.45 * Math.sin((TAU * swell * t) / 12 + p)); }
      }
      return seamless(o, 0.5);
    },
  },
  /** A street full of people, too far off to make out a word. */
  murmur: {
    takes: 1, loop: true, peak: 0.45, make: (r) => {
      const n = 11, o = buf(n);
      for (let k = 0; k < 92; k++) {
        const d = 0.13 + r() * 0.2, base = (r() < 0.45 ? 185 : 112) * (0.88 + r() * 0.3), f1 = 330 + r() * 420, f2 = 850 + r() * 950;
        mix(o, throat(r, d, (t) => base * (1.05 - 0.5 * t), [[f1, 5, 1], [f2, 7, 0.4]], (t) => ease(0, 0.04, t) * (1 - ease(d * 0.55, d, t)), { breath: 0.15, soft: 0.7 }), 0.2 + r() * 0.8, r() * (n - 0.4));
      }
      return seamless(filter(o, 'lp', 1700), 1);
    },
  },
  gull: { takes: 3, peak: 0.45, make: (r) => { const k = 0.92 + r() * 0.16; return valley(throat(r, 0.6, (t) => k * along([[0, 720], [0.08, 1180], [0.3, 1020], [0.6, 640]], t), [[1500, 3, 1], [2700, 4, 0.6], [4100, 5, 0.2]], (t) => ease(0, 0.04, t) * (1 - ease(0.35, 0.6, t)), { rough: 0.25, roughHz: 40, breath: 0.12 }), 1, 0.16); } },
  drip: { takes: 3, peak: 0.4, make: (r) => mix(buf(0.4), bubble(r, 900 + r() * 900), 1) },
  chirp: {
    takes: 5, peak: 0.35, make: (r) => {
      const o = buf(0.9), notes = 2 + Math.floor(r() * 4), base = 3000 + r() * 1500;
      let at = 0;
      for (let k = 0; k < notes; k++) {
        const d = 0.05 + r() * 0.07, f0 = base * (0.85 + r() * 0.5), f1 = base * (0.85 + r() * 0.5), s = Math.round(at * RATE), len = Math.round(d * RATE);
        let ph = 0;
        for (let i = 0; i < len && s + i < o.length; i++) { const u = i / len; ph += (TAU * (lerp(f0, f1, u) + 350 * Math.sin(u * Math.PI))) / RATE; o[s + i] += Math.sin(ph) * Math.sin(u * Math.PI) ** 1.5; }
        at += d + 0.03 + r() * 0.06;
      }
      return o;
    },
  },
  caw: { takes: 3, peak: 0.45, make: (r) => { const k = 0.9 + r() * 0.2; return valley(throat(r, 0.42, (t) => k * (430 - 120 * t), [[1150, 4, 1], [1750, 5, 0.8], [2900, 6, 0.35]], (t) => ease(0, 0.03, t) * (1 - ease(0.26, 0.42, t)), { rough: 0.6, roughHz: 75, breath: 0.5, soft: 0.1 }), 1, 0.08); } },
  wings: { takes: 2, peak: 0.45, make: (r) => { const o = buf(1.3); for (let k = 0; k < 12; k++) mix(o, shape(filter(noise(r, 0.09), 'bp', 700 + r() * 900, 0.8), (t) => Math.sin(clamp(t / 0.08) * Math.PI)), 1 - k / 14, k * 0.085 + r() * 0.02); return o; } },

  /* animals */
  howl: {
    takes: 4, peak: 0.6, make: (r, take) => {
      const n = 3.2 + r() * 1.4, k = 0.82 + take * 0.1 + r() * 0.06;
      const path: [number, number][] = [[0, 290], [0.35, 420], [0.8, 560 + r() * 60], [n * 0.6, 545 + r() * 40], [n * 0.85, 440], [n, 300]];
      const o = buf(n);
      let ph = 0;
      for (let i = 0; i < o.length; i++) {
        const t = i / RATE;
        ph += (TAU * along(path, t) * k * (1 + 0.009 * Math.sin(TAU * 4.6 * t + take) * ease(0.6, 1.4, t))) / RATE;
        o[i] = Math.sin(ph) + 0.42 * Math.sin(ph * 2 + 0.4) + 0.2 * Math.sin(ph * 3) + 0.07 * Math.sin(ph * 4) + 0.03 * Math.sin(ph * 5);
      }
      mix(o, filter(noise(r, n), 'bp', 900, 2), 0.16);
      return valley(shape(o, (t) => ease(0, 0.5, t) * (1 - ease(n * 0.72, n, t))), 2, 0.3);
    },
  },
  growl: { takes: 3, peak: 0.6, make: (r) => { const n = 1.5 + r() * 0.5; return throat(r, n, (t) => 74 + 12 * Math.sin(t * 3 + r() * 0.01), [[380, 2.5, 1], [820, 3, 0.7], [1900, 3, 0.2]], (t) => ease(0, 0.25, t) * (1 - ease(n * 0.6, n, t)), { rough: 0.75, roughHz: 24, breath: 0.7 }); } },
  snarl: { takes: 3, peak: 0.8, make: (r) => { const n = 0.62 + r() * 0.15; return throat(r, n, (t) => 120 + 110 * Math.sin(clamp(t / n) * Math.PI), [[620, 2, 1], [1350, 2.5, 0.9], [2700, 3, 0.4]], (t) => ease(0, 0.05, t) * (1 - ease(n * 0.5, n, t)), { rough: 0.7, roughHz: 36, breath: 1, soft: 0.2 }); } },
  yelp: { takes: 3, peak: 0.6, make: (r) => { const k = 0.9 + r() * 0.2; return valley(throat(r, 0.34, (t) => k * along([[0, 620], [0.06, 1150], [0.2, 820], [0.34, 520]], t), [[1200, 2.5, 1], [2300, 3, 0.5]], (t) => ease(0, 0.015, t) * (1 - ease(0.14, 0.34, t)), { breath: 0.15 }), 0.8, 0.08); } },
  catGrowl: { takes: 2, peak: 0.75, make: (r) => { const n = 2.3; return throat(r, n, (t) => 46 + 7 * Math.sin(t * 2.2 + r() * 0.01), [[210, 2, 1], [520, 2.5, 0.8], [1250, 3, 0.25]], (t) => ease(0, 0.4, t) * (1 - ease(1.4, n, t)), { rough: 0.85, roughHz: 17, breath: 0.8 }); } },
  roar: { takes: 2, peak: 0.95, make: (r) => { const n = 1.7; return valley(throat(r, n, (t) => 70 + 85 * Math.sin(clamp(t / 1.1) * Math.PI), [[430, 1.8, 1], [950, 2, 0.9], [2100, 2.5, 0.4]], (t) => ease(0, 0.09, t) * (1 - ease(0.8, n, t)), { rough: 0.6, roughHz: 30, breath: 1.1, soft: 0.2 }), 1.4, 0.16); } },
  bark: { takes: 4, peak: 0.75, make: (r) => { const k = 0.9 + r() * 0.2; return valley(throat(r, 0.24, (t) => k * along([[0, 260], [0.04, 520], [0.12, 400], [0.24, 210]], t), [[620, 2, 1], [1300, 2.5, 0.9], [2500, 3, 0.35]], (t) => ease(0, 0.012, t) * (1 - ease(0.09, 0.24, t)), { rough: 0.45, roughHz: 60, breath: 0.5, soft: 0.15 }), 0.9, 0.1); } },
  bleat: { takes: 4, peak: 0.45, make: (r) => { const n = 0.65 + r() * 0.35, k = 0.85 + r() * 0.35; return throat(r, n, (t) => k * (330 + 26 * Math.sin(TAU * 8.5 * t) - 60 * (t / n)), [[720, 3, 1], [1650, 4, 0.75], [2900, 5, 0.3]], (t) => ease(0, 0.06, t) * (1 - ease(n * 0.65, n, t)) * (0.72 + 0.28 * Math.sin(TAU * 8.5 * t)), { breath: 0.2, soft: 0.25 }); } },
  low: { takes: 3, peak: 0.6, make: (r) => { const n = 1.7 + r() * 0.6, k = 0.9 + r() * 0.2; return valley(throat(r, n, (t) => k * along([[0, 88], [0.35, 118], [n * 0.7, 126], [n, 92]], t), [[(t) => 260 + 260 * ease(0.1, 0.7, t), 2.5, 1], [880, 3, 0.45], [1900, 4, 0.12]], (t) => ease(0, 0.18, t) * (1 - ease(n * 0.7, n, t)), { rough: 0.2, breath: 0.15 }), 1, 0.12); } },
  creak: { takes: 4, peak: 0.35, make: (r) => { const n = 0.3 + r() * 0.25, f = 170 + r() * 120; return throat(r, n, (t) => f * (0.35 + 0.12 * t), [[f * 3.1, 9, 1], [f * 5.3, 10, 0.6], [f * 9, 9, 0.25]], (t) => ease(0, 0.05, t) * (1 - ease(n * 0.5, n, t)), { rough: 0.6, roughHz: 45, breath: 0.1, soft: 0.1 }); } },
  snort: { takes: 2, peak: 0.45, make: (r) => shape(filter(noise(r, 0.4), 'bp', (t) => 1500 - 1500 * t, 1.1), (t) => hitEnv(t, 0.012, 0.07) + 0.4 * hitEnv(t - 0.15, 0.01, 0.06)) },

  /* people */
  call: { takes: 3, peak: 0.5, make: cry([[0, 170], [0.12, 225], [0.5, 205], [0.75, 150]], [500, 1500], [760, 1150], 0.75, 0.08) },
  shriek: { takes: 2, peak: 0.55, make: cry([[0, 420], [0.1, 760], [0.5, 690], [0.85, 430]], [850, 1500], [950, 1350], 0.85, 0.2) },
  gasp: { takes: 4, peak: 0.45, make: cry([[0, 190], [0.1, 290], [0.3, 240], [0.55, 160]], [700, 1150], [480, 900], 0.55, 0.45) },
  mumble: {
    takes: 5, peak: 0.35, make: (r) => {
      // Two to four syllables of nothing in particular: they have no words you know.
      const o = buf(1.1), n = 2 + Math.floor(r() * 3), base = 125 + r() * 30;
      let at = 0;
      for (let k = 0; k < n; k++) {
        const d = 0.13 + r() * 0.13, f1 = 330 + r() * 420, f2 = 850 + r() * 1000, p = base * (1.08 - k * 0.06 + r() * 0.1);
        mix(o, throat(r, d, (t) => p * (1 - 0.35 * t), [[f1, 6, 1], [f2, 8, 0.45], [2500, 8, 0.12]], (t) => ease(0, 0.03, t) * (1 - ease(d * 0.6, d, t)), { breath: 0.12, soft: 0.6 }), 1, at);
        at += d + 0.015 + r() * 0.05;
      }
      return o;
    },
  },
  /** Two or three together, from the bottom of the chest. */
  cough: {
    takes: 5, peak: 0.55, make: (r) => {
      const o = buf(1.3), n = 2 + Math.floor(r() * 2), k = 0.85 + r() * 0.4;
      let at = 0;
      for (let i = 0; i < n; i++) {
        const d = 0.2 + r() * 0.08, v = 1 - i * 0.22;
        mix(o, shape(filter(noise(r, d), 'bp', (t) => (1250 - 2200 * t) * k, 0.9), (t) => hitEnv(t, 0.004, 0.045)), v, at);
        mix(o, throat(r, d, (t) => (170 - 260 * t) * k, [[620 * k, 3, 1], [1350 * k, 4, 0.5]], (t) => hitEnv(t, 0.012, 0.06), { rough: 0.5, roughHz: 34, breath: 0.6 }), v * 0.9, at + 0.012);
        at += d + 0.08 + r() * 0.12;
      }
      return o;
    },
  },
  breath: { takes: 3, peak: 0.35, make: (r) => { const a = 0.42 + r() * 0.06; const o = shape(filter(noise(r, 1.1), 'bp', (t) => (t < a ? 1500 : 850), 0.9), (t) => (t < a ? 0.55 * Math.sin((t / a) * Math.PI) : Math.sin(clamp((t - a) / 0.55) * Math.PI) ** 1.3)); return o; } },
  heart: { takes: 1, peak: 0.8, make: (r) => mix(mix(buf(0.6), thump(r, 0.3, 48, 0.055, 0.1)), thump(r, 0.3, 42, 0.045, 0.1), 0.65, 0.2) },

  /* the gate */
  gate: {
    takes: 1, peak: 0.85, make: (r) => {
      const n = 4, o = buf(n);
      const ph = [0, 0, 0, 0];
      for (let i = 0; i < o.length; i++) {
        const t = i / RATE, up = ease(0, 1.1, t) * (1 - ease(2.6, 3.4, t));
        [55, 82.6, 110.7, 331].forEach((f, k) => { ph[k] += (TAU * f * (0.6 + 0.55 * up)) / RATE; o[i] += Math.sin(ph[k] + 1.3 * Math.sin(ph[k] * 0.5)) * [0.5, 0.35, 0.3, 0.1][k] * up; });
      }
      mix(o, shape(filter(noise(r, n), 'bp', (t) => 300 + 2600 * ease(0, 1.2, t) * (1 - ease(2.6, 3.3, t)), 1.3), (t) => 0.5 * ease(0, 1.1, t) * (1 - ease(2.6, 3.3, t))));
      for (let k = 0; k < 40; k++) mix(o, crackle(r), 0.3 * r(), 0.2 + r() * 3);
      mix(o, thump(r, 1.2, 38, 0.3, 0.5), 1.1, 1.15); // throws you out
      return mix(o, thump(r, 0.6, 52, 0.12, 0.7), 0.8, 3.25); // and shuts
    },
  },

  /* music: a bone flute, skins and a held breath of strings */
  flute: {
    takes: 2, peak: 0.5, make: (r) => {
      const n = 2.6, f = 440, o = buf(n);
      let ph = 0;
      for (let i = 0; i < o.length; i++) {
        const t = i / RATE, v = ease(0.5, 1.2, t);
        ph += (TAU * f * (1 - 0.035 * Math.exp(-t / 0.05) + 0.007 * v * Math.sin(TAU * 4.9 * t))) / RATE;
        o[i] = Math.sin(ph) + 0.22 * Math.sin(ph * 2) + 0.1 * Math.sin(ph * 3) + 0.02 * Math.sin(ph * 4);
      }
      mix(o, filter(noise(r, n), 'bp', f * 2, 1.5), 0.3);
      mix(o, shape(filter(noise(r, 0.2), 'bp', 1800, 1), (t) => hitEnv(t, 0.01, 0.035)), 0.5);
      return shape(o, (t) => ease(0, 0.07, t) * (1 - 0.25 * ease(0.1, 0.6, t)) * (1 - ease(1.4, n, t)));
    },
  },
  /** Two reed pipes in one mouth, not quite agreeing. */
  aulos: {
    takes: 2, peak: 0.45, make: (r) => {
      const n = 3.4, o = buf(n), x = buf(n);
      let a = 0, b = 0;
      for (let i = 0; i < x.length; i++) {
        const t = i / RATE, v = 1 + 0.006 * ease(0.6, 1.4, t) * Math.sin(TAU * 4.4 * t) - 0.02 * Math.exp(-t / 0.07);
        a += (440 * v) / RATE; b += (441.3 * v) / RATE;
        x[i] = ((a % 1) < 0.36 ? 1 : -0.56) + ((b % 1) < 0.42 ? 0.7 : -0.5);
      }
      for (const [f, q, v] of [[880, 1.2, 1], [1500, 2.5, 0.35], [440, 1.5, 0.7]]) mix(o, filter(x, 'bp', f, q), v);
      return shape(filter(o, 'lp', 2600), (t) => ease(0, 0.12, t) * (1 - 0.3 * ease(0.2, 1, t)) * (1 - ease(1.8, n, t)));
    },
  },
  drum: { takes: 3, peak: 0.9, make: (r) => mix(mix(buf(1.1), thump(r, 1.1, 54 + r() * 3, 0.2, 0.25)), ring(0.5, [[131, 0.3, 0.09], [187, 0.16, 0.05]]), 0.7) },
  tap: { takes: 3, peak: 0.6, make: (r) => mix(ring(0.3, [[240 + r() * 20, 0.7, 0.04], [415, 0.4, 0.025], [660, 0.2, 0.015]]), shape(filter(noise(r, 0.1), 'bp', 1900, 0.8), (t) => hitEnv(t, 0.001, 0.009)), 0.7) },
  /** Two hardwood sticks knocked together. */
  sticks: { takes: 3, peak: 0.42, make: (r) => mix(ring(0.25, [[1550 + r() * 250, 0.6, 0.018], [3700 + r() * 300, 0.25, 0.007], [820 + r() * 60, 0.3, 0.028]]), shape(filter(noise(r, 0.05), 'bp', 3200, 1), (t) => hitEnv(t, 0.0005, 0.004)), 0.6) },
  /** A stone struck on a stone: duller and grittier than the sticks. */
  stone: { takes: 3, peak: 0.45, make: (r) => mix(mix(thump(r, 0.3, 170 + r() * 30, 0.025, 0.5), ring(0.2, [[1150 + r() * 350, 0.35, 0.01], [2500, 0.2, 0.005]]), 0.8), shape(filter(noise(r, 0.12), 'bp', 2400, 0.9), (t) => hitEnv(t, 0.001, 0.012)), 0.7) },
  /** A breath pushed out in time, as hunters do when they run together. */
  huff: { takes: 3, peak: 0.38, make: (r) => shape(mix(filter(noise(r, 0.4, 0.2), 'bp', 850 + r() * 150, 3), filter(noise(r, 0.4, 0.2), 'bp', 1500 + r() * 200, 4), 0.7), (t) => ease(0, 0.025, t) * Math.exp(-Math.max(0, t - 0.03) / 0.07)) },
  /** A voice humming with its mouth closed, low (A2): the tribe at the fire. */
  hum: {
    takes: 3, peak: 0.42, make: (r, take) => {
      const n = 3, vib = r() * TAU, k = 1 + (take - 1) * 0.004;
      return shape(throat(r, n, (t) => 110 * k * (1 - 0.02 * Math.exp(-t / 0.08) + 0.006 * ease(0.4, 1.2, t) * Math.sin(TAU * 5 * t + vib)),
        [[280 + take * 25, 5, 1], [650, 6, 0.22], [2300, 8, 0.04]], (t) => ease(0, 0.3, t) * (1 - 0.2 * ease(0.4, 1.5, t)) * (1 - ease(1.7, n, t)), { soft: 0.6, breath: 0.03 }), () => 1);
    },
  },
  /* Sovereign's instruments (score.ts): one take each, so every note is the same note exactly, as nothing in the valley is. */
  /** A pure tone at A4: no breath, no vibrato, struck on the instant and dying evenly. */
  tone: {
    takes: 1, peak: 0.5, make: () => {
      const n = 4, o = buf(n);
      for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] = (Math.sin(TAU * 440 * t) + 0.06 * Math.sin(TAU * 880 * t)) * Math.min(1, t / 0.004) * Math.exp(-t / 1.6) * (1 - ease(n - 0.6, n, t)); }
      return o;
    },
  },
  /** Struck glass at A5, its partials out of tune with each other as no bone or skin is: cold and exact. */
  glass: { takes: 1, peak: 0.36, make: () => mix(buf(3.2), ring(3, [[880, 0.7, 0.9], [2425, 0.28, 0.35], [4755, 0.12, 0.14], [7861, 0.05, 0.06]])) },
  /** A low sine at A1 that swells in and holds: weight more than pitch. */
  sub: {
    takes: 1, peak: 0.6, make: () => {
      const n = 5, o = buf(n);
      for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] = (Math.sin(TAU * 55 * t) + 0.3 * Math.sin(TAU * 110 * t)) * ease(0, 0.7, t) * (1 - ease(n - 1.6, n, t)); }
      return o;
    },
  },
  /** A tick like a clock's: a few milliseconds of high pure tone, always the same. */
  tick: {
    takes: 1, peak: 0.3, make: () => {
      const o = buf(0.05);
      for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] = (Math.sin(TAU * 3100 * t) + 0.5 * Math.sin(TAU * 6200 * t)) * hitEnv(t, 0.0003, 0.004); }
      return o;
    },
  },
  /** A beat with no skin in it: a sine falling from 150 to 42 Hz, the same every time. */
  pulse: {
    takes: 1, peak: 0.85, make: () => {
      const o = buf(0.45);
      let ph = 0;
      for (let i = 0; i < o.length; i++) { const t = i / RATE; ph += (TAU * (42 + 108 * Math.exp(-t / 0.03))) / RATE; o[i] = Math.sin(ph) * hitEnv(t, 0.001, 0.12); }
      return o;
    },
  },
  drone: {
    takes: 1, loop: true, peak: 0.5, make: (r) => {
      // Every partial fits the loop a whole number of times, so it has no seam at all.
      const n = 12, o = buf(n);
      for (const [f, v] of [[55, 1], [55.0834, 0.8], [82.5, 0.5], [82.4167, 0.4], [110, 0.4], [165, 0.16], [220.0833, 0.1], [330, 0.04]]) {
        const p = r() * TAU, lfo = 1 + Math.floor(r() * 3), q = r() * TAU;
        for (let i = 0; i < o.length; i++) { const t = i / RATE; o[i] += Math.sin(TAU * f * t + p) * v * (0.7 + 0.3 * Math.sin((TAU * lfo * t) / n + q)); }
      }
      return o;
    },
  },
  chime: { takes: 1, peak: 0.4, make: (r) => mix(mix(buf(1.6), ring(1.2, [[587, 0.6, 0.28], [1761, 0.12, 0.07]])), mix(ring(1.3, [[880, 0.6, 0.32], [2640, 0.1, 0.07]]), rustle(r, 0.05, 3, 1500, 3000, 0.004), 0.2), 0.9, 0.14) },
  miss: { takes: 1, peak: 0.35, make: (r) => mix(mix(buf(0.5), ring(0.4, [[233, 0.7, 0.06]])), thump(r, 0.3, 90, 0.05, 0.4), 0.5) },
} satisfies Record<string, Recipe>;

export type SoundName = keyof typeof RECIPES;
export const SOUND_NAMES = Object.keys(RECIPES) as SoundName[];
export const isLoop = (n: SoundName): boolean => !!(RECIPES[n] as Recipe).loop;

/** An air bubble in water: a short tone that rises as it nears the surface. */
function bubble(r: Rng, f: number): Buf {
  const o = buf(0.12), d = 0.014 + r() * 0.02;
  let ph = 0;
  for (let i = 0; i < o.length; i++) { const t = i / RATE; ph += (TAU * f * (1 + t * 7)) / RATE; o[i] = Math.sin(ph) * hitEnv(t, 0.002, d); }
  return o;
}
/** One pop of burning wood. */
function crackle(r: Rng): Buf {
  return shape(filter(noise(r, 0.05), 'bp', 900 + r() ** 2 * 4500, 1.4), (() => { const d = 0.0015 + r() * 0.006; return (t: number) => hitEnv(t, 0.0004, d); })());
}

/** Make every take of one sound, levelled to its peak, with any constant offset removed and the ends eased to silence. */
export function render(name: SoundName): Buf[] {
  const R = RECIPES[name] as Recipe, seed = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);
  return Array.from({ length: R.takes }, (_, k) => {
    const raw = R.make(mulberry32(seed + k * 977), k);
    // (A filter settling in would put a click at a loop's seam: loops only have their average taken off.)
    const mean = raw.reduce((a, v) => a + v, 0) / raw.length;
    const x = R.loop ? raw.map((v) => v - mean) : filter(raw, 'hp', 25);
    let top = 1e-6;
    for (const v of x) top = Math.max(top, Math.abs(v));
    const fade = R.loop ? 0 : Math.min(x.length >> 2, Math.round(0.01 * RATE));
    for (let i = 0; i < x.length; i++) x[i] *= (R.peak / top) * Math.min(1, fade ? (x.length - 1 - i) / fade : 1);
    return x;
  });
}

/** How a cave answers back: dense echoes dying over about two seconds, left and right a little different. */
export function caveEcho(): [Buf, Buf] {
  const side = (seed: number) => {
    const x = filter(noise(mulberry32(seed), 2.2), 'lp', (t) => 4200 * Math.exp(-t * 1.5) + 350);
    return shape(x, (t) => Math.exp(-t / 0.42) * ease(0, 0.012, t));
  };
  return [side(11), side(12)];
}
