import * as THREE from 'three';
import { mulberry32 } from './noise';
import { drawHair } from './hair';

/**
 * The fine detail of every surface in the game: nine tiling patterns (turf, soil, rock, bark, leaves, fur, cloth,
 * skin, worn stone) drawn in code while the loading screen is up, so there is nothing to download. They carry no colour of their
 * own: the models' painted colours stay, and these give them grain and relief.
 *
 * Each is first drawn as a height map. What the shader (surface.ts) gets per texel is the slope of that height in both
 * directions (R, G: how the surface tilts the light), a brightness to multiply the colour by (B), and the height (A).
 */
export const N = 512;

export const LAYER = { turf: 0, soil: 1, rock: 2, bark: 3, leaf: 4, fur: 5, cloth: 6, skin: 7, slab: 8 } as const;
export type Layer = keyof typeof LAYER;
/** Steepest slope a texel can hold; the shader multiplies it back. */
export const SLOPE = 4;

const wrap = (i: number) => i & (N - 1);

/** Tiling value noise with `cells` cells across, added to `h`. */
function noise(h: Float32Array, cells: number, amp: number, seed: number, shape: (v: number) => number = (v) => v, cellsY = cells): void {
  const r = mulberry32(seed), g = new Float32Array(cells * cellsY);
  for (let i = 0; i < g.length; i++) g[i] = r();
  const xi = new Int32Array(N), xj = new Int32Array(N), xu = new Float32Array(N);
  for (let x = 0; x < N; x++) {
    const f = (x / N) * cells, i = Math.floor(f), t = f - i;
    xi[x] = i; xj[x] = (i + 1) % cells; xu[x] = t * t * t * (t * (t * 6 - 15) + 10);
  }
  for (let y = 0; y < N; y++) {
    const f = (y / N) * cellsY, i = Math.floor(f), t = f - i, v = t * t * t * (t * (t * 6 - 15) + 10);
    const a = i * cells, b = ((i + 1) % cellsY) * cells;
    for (let x = 0; x < N; x++) {
      const p = g[a + xi[x]], q = g[a + xj[x]], s = g[b + xi[x]], u = g[b + xj[x]];
      const m = p + (q - p) * xu[x], n = s + (u - s) * xu[x];
      h[y * N + x] += amp * shape(m + (n - m) * v);
    }
  }
}
const fbm = (h: Float32Array, cells: number, oct: number, amp: number, seed: number, shape?: (v: number) => number, stretch = 1) => {
  for (let o = 0; o < oct; o++) noise(h, cells << o, amp / 2 ** o, seed + o * 17, shape, Math.max(2, Math.round((cells << o) * stretch)));
};
const ridge = (v: number) => 1 - Math.abs(v * 2 - 1);

/** Cells: for each texel, distance to the nearest and second nearest of scattered points. `cb` gets both, in cell sizes. */
function cells(n: number, seed: number, cb: (i: number, d1: number, d2: number, id: number) => void): void {
  const r = mulberry32(seed), px = new Float32Array(n * n), py = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { px[i] = r(); py[i] = r(); }
  for (let y = 0; y < N; y++) {
    const fy = (y / N) * n, cy = Math.floor(fy);
    for (let x = 0; x < N; x++) {
      const fx = (x / N) * n, cx = Math.floor(fx);
      let a = 9, b = 9, id = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const k = ((cy + j + n) % n) * n + ((cx + i + n) % n);
        const dx = cx + i + px[k] - fx, dy = cy + j + py[k] - fy, d = dx * dx + dy * dy;
        if (d < a) { b = a; a = d; id = k; } else if (d < b) b = d;
      }
      cb(y * N + x, Math.sqrt(a), Math.sqrt(b), id);
    }
  }
}

/** A bent strand from (x, y), `len` texels along `ang`, raised to `top`: grass, needles, hairs, threads. */
function strand(h: Float32Array, tone: Float32Array | null, x: number, y: number, ang: number, len: number, wide: number, top: number, bend: number, t: number): void {
  const n = Math.ceil(len), w = Math.ceil(wide);
  for (let i = 0; i < n; i++) {
    const f = i / n, a = ang + bend * f;
    x += Math.cos(a); y += Math.sin(a);
    const ww = wide * (1 - f * f * 0.8), nx = -Math.sin(a), ny = Math.cos(a), lift = top * (0.55 + 0.45 * Math.sin(f * Math.PI));
    for (let j = -w; j <= w; j++) {
      const e = Math.abs(j) / (ww + 0.5);
      if (e >= 1) continue;
      const k = wrap(Math.round(y + ny * j)) * N + wrap(Math.round(x + nx * j)), v = lift * Math.sqrt(1 - e * e);
      if (v > h[k]) { h[k] = v; if (tone) tone[k] = t; }
    }
  }
}

/** A leaf: an oval with a midrib, tilted, laid over what is already there. */
function leaf(h: Float32Array, tone: Float32Array, cx: number, cy: number, ang: number, len: number, wide: number, top: number, t: number, tilt: number): void {
  const c = Math.cos(ang), s = Math.sin(ang), R = Math.ceil(len);
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) {
    const u = (i * c + j * s) / len, v = (-i * s + j * c) / wide;
    if (Math.abs(u) >= 1) continue;
    const edge = (1 - u * u) * (1 - 0.35 * u); // pointed toward one end
    if (Math.abs(v) > edge) continue;
    const k = wrap(Math.round(cy + j)) * N + wrap(Math.round(cx + i));
    const z = top + tilt * u * 0.2 + 0.1 * (1 - (v / edge) ** 2) - 0.05 * Math.max(0, 1 - Math.abs(v) * 7);
    if (z > h[k]) { h[k] = z; tone[k] = t * (Math.abs(v) < 0.08 ? 1.12 : 1); }
  }
}

interface Map2 { h: Float32Array; tone: Float32Array; relief: number; dark: number }
const blank = (): Map2 => ({ h: new Float32Array(N * N), tone: new Float32Array(N * N).fill(1), relief: 1, dark: 0.5 });

const DRAW: Record<Layer, () => Map2> = {
  /** Trodden turf: short blades lying every way over dark earth. */
  turf() {
    const m = blank(), r = mulberry32(11);
    fbm(m.h, 8, 4, 0.16, 5);
    for (let i = 0; i < 9000; i++) strand(m.h, m.tone, r() * N, r() * N, r() * 6.283, 14 + r() * 26, 1.2 + r() * 1.1, 0.25 + (i / 9000) * 0.7, (r() - 0.5) * 1.6, 0.78 + r() * 0.5);
    m.relief = 9; m.dark = 0.62;
    return m;
  },
  /** Bare ground: lumps, grit, and pebbles pressed into it. */
  soil() {
    const m = blank(), r = mulberry32(23);
    fbm(m.h, 6, 6, 0.42, 31);
    noise(m.h, 128, 0.07, 77); noise(m.h, 256, 0.06, 78);
    for (let i = 0; i < 520; i++) {
      const x = r() * N, y = r() * N, s = 1.6 + r() ** 4 * 11, q = 0.65 + r() * 0.5, a = r() * 6.283, t = 0.8 + r() * 0.5;
      const R = Math.ceil(s * 1.3), c = Math.cos(a), sn = Math.sin(a), base = m.h[wrap(y | 0) * N + wrap(x | 0)];
      for (let j = -R; j <= R; j++) for (let k = -R; k <= R; k++) {
        const u = (k * c + j * sn) / s, v = (-k * sn + j * c) / (s * q), d = (u * u + v * v) ** 1.3;
        if (d >= 1) continue;
        const o = wrap(Math.round(y + j)) * N + wrap(Math.round(x + k)), z = base - 0.03 + 0.016 * s * (1 - d) ** 0.4;
        if (z > m.h[o]) { m.h[o] = z; m.tone[o] = t; }
      }
    }
    m.relief = 22; m.dark = 0.5;
    return m;
  },
  /** Weathered stone: facets, cracks between them, pits. */
  rock() {
    const m = blank();
    fbm(m.h, 4, 6, 0.5, 41, ridge);
    cells(5, 91, (i, a, b, id) => { m.h[i] += 0.07 * Math.min(1, (b - a) * 4) + ((id * 37) % 11) * 0.008; });
    cells(13, 92, (i, a, b) => { m.h[i] += 0.05 * Math.min(1, (b - a) * 4); });
    noise(m.h, 128, 0.05, 43); noise(m.h, 256, 0.05, 44);
    const s = new Float32Array(N * N);
    fbm(s, 10, 4, 0.5, 47);
    for (let i = 0; i < s.length; i++) m.tone[i] = 0.82 + s[i] * 0.36;
    m.relief = 30; m.dark = 0.5;
    return m;
  },
  /** Stone worn by weather and feet, for ground you walk on: grain and mottling, no cracks (seen along the ground they read as drawn lines). */
  slab() {
    const m = blank(), s = new Float32Array(N * N);
    fbm(m.h, 5, 6, 0.5, 141);
    fbm(s, 7, 6, 0.5, 147);
    for (let i = 0; i < s.length; i++) m.tone[i] = 0.72 + s[i] * 0.56;
    m.relief = 9; m.dark = 0.25;
    return m;
  },
  /** Bark: long plates with deep furrows up the trunk. */
  bark() {
    const m = blank();
    const warp = new Float32Array(N * N), src = new Float32Array(N * N);
    fbm(warp, 4, 3, 1, 53);
    fbm(src, 22, 3, 0.6, 51, ridge, 0.16);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) m.h[y * N + x] = Math.min(0.75, src[y * N + wrap(Math.round(x + warp[y * N + x] * 34))]);
    noise(m.h, 128, 0.09, 57, undefined, 24); noise(m.h, 256, 0.07, 58, undefined, 64);
    m.relief = 20; m.dark = 0.75;
    return m;
  },
  /** Leaves in layers, dark gaps between them. */
  leaf() {
    const m = blank(), r = mulberry32(61);
    m.tone.fill(0.35);
    for (let i = 0; i < 2300; i++) {
      const z = i / 2300;
      leaf(m.h, m.tone, r() * N, r() * N, r() * 6.283, 11 + r() * 9, 4.5 + r() * 3, 0.05 + z * 0.8, 0.55 + z * 0.45 + r() * 0.25, r() - 0.5);
    }
    m.relief = 15; m.dark = 0.9;
    return m;
  },
  /** Hair and fur: fine strands falling one way, in locks. */
  fur() {
    const m = blank(), r = mulberry32(71);
    const lock = new Float32Array(N * N);
    fbm(lock, 14, 3, 0.6, 73, undefined, 0.35);
    for (let i = 0; i < 15000; i++) {
      const x = r() * N, y = r() * N, l = lock[(y | 0) * N + (x | 0)];
      strand(m.h, m.tone, x, y, 1.571 + (l - 0.5) * 1.1 + (r() - 0.5) * 0.25, 26 + r() * 34, 0.9 + r() * 0.5, l * 0.55 + (i / 15000) * 0.35, (r() - 0.5) * 0.4, 0.8 + r() * 0.45);
    }
    m.relief = 14; m.dark = 0.6;
    return m;
  },
  /** Woven cloth, worn. */
  cloth() {
    const m = blank();
    const K = 64, TAU = Math.PI * 2;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = (x / N) * K, v = (y / N) * K, over = (Math.floor(u) + Math.floor(v)) & 1;
      const a = Math.abs(Math.sin(u * Math.PI)), b = Math.abs(Math.sin(v * Math.PI));
      m.h[y * N + x] = over ? 0.25 + 0.3 * a * (0.6 + 0.4 * b) : 0.25 + 0.3 * b * (0.6 + 0.4 * a) + 0.02 * Math.sin(u * TAU * 2);
    }
    fbm(m.h, 5, 4, 0.5, 83);
    const s = new Float32Array(N * N);
    fbm(s, 4, 5, 0.5, 87);
    for (let i = 0; i < s.length; i++) m.tone[i] = 0.84 + s[i] * 0.32;
    m.relief = 9; m.dark = 0.35;
    return m;
  },
  /** Skin: a net of fine creases, pores, and blotches. */
  skin() {
    const m = blank();
    cells(58, 95, (i, a, b) => { m.h[i] += 0.22 * Math.min(1, (b - a) * 2.2); });
    cells(31, 96, (i, a, b) => { m.h[i] += 0.16 * Math.min(1, (b - a) * 3); });
    fbm(m.h, 7, 4, 0.3, 97);
    const s = new Float32Array(N * N);
    fbm(s, 6, 5, 0.5, 99);
    for (let i = 0; i < s.length; i++) m.tone[i] = 0.83 + s[i] * 0.34;
    m.relief = 7; m.dark = 0.22;
    return m;
  },
};

const byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Every pattern, one per layer. `breathe` is awaited between them so the loading bar can move. */
export async function drawTextures(onPart: (f: number) => void, breathe: () => Promise<void>): Promise<void> {
  const names = Object.keys(LAYER) as Layer[];
  for (const [n, name] of names.entries()) {
    const { h, tone, relief, dark } = DRAW[name]();
    let lo = Infinity, hi = -Infinity, sum = 0;
    for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const k = 1 / (hi - lo);
    for (let i = 0; i < h.length; i++) { h[i] = (h[i] - lo) * k; tone[i] *= 1 - dark + dark * h[i]; sum += tone[i]; }
    const mean = sum / h.length; // brightness averages to 1, so nothing gets darker or lighter from afar
    const o = LAYER[name] * N * N * 4;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, p = o + i * 4;
      const dx = (h[y * N + wrap(x + 1)] - h[y * N + wrap(x - 1)]) * relief * 0.5, dy = (h[wrap(y + 1) * N + x] - h[wrap(y - 1) * N + x]) * relief * 0.5;
      data[p] = byte(127.5 + (dx / SLOPE) * 127.5);
      data[p + 1] = byte(127.5 + (dy / SLOPE) * 127.5);
      data[p + 2] = byte((tone[i] / mean) * 127.5);
      data[p + 3] = byte(h[i] * 255);
    }
    onPart((n + 1) / names.length);
    await breathe();
  }
  detail.needsUpdate = true;
  drawHair();
}

const data = new Uint8Array(N * N * 4 * Object.keys(LAYER).length);
/** One texture holding all the patterns. Shared by every material, and by the intro's renderer. */
export const detail = new THREE.DataArrayTexture(data, N, N, Object.keys(LAYER).length);
detail.format = THREE.RGBAFormat;
detail.type = THREE.UnsignedByteType;
detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
detail.magFilter = THREE.LinearFilter;
detail.minFilter = THREE.LinearMipmapLinearFilter;
detail.generateMipmaps = true;
detail.anisotropy = 4;
