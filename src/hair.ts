import * as THREE from 'three';
import { mulberry32 } from './noise';
import { cutMips } from './foliage';

/**
 * The picture that hair is cut out of: four tall strips of strands, root at the bottom, tip at the top. Drawn here, not
 * downloaded, like the patterns in textures.ts. R = brightness, averaging about a half; A = where there is a strand.
 *
 * The strips, left to right (art/build_people.py picks by number): 0 a full lock, 1 a lock in clumps, 2 a few loose
 * hairs, 3 a beard's, short and wiry. People's hair is made of narrow cards that wear one strip each (surface.ts, kind `body`).
 */
const N = 512, STRIPS = 4;
export const hairMap = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);

/** `start`: how far up the strip its strands may begin, so that locks grow out of each other instead of lying like tiles. */
interface Strip { start: number; count: number; clumps: number; wander: number; gather: number; wide: number; short: number }
const DRAW: Strip[] = [
  { start: 0.38, count: 100, clumps: 0, wander: 5, gather: 0.35, wide: 2.3, short: 0.72 },
  { start: 0.4, count: 64, clumps: 4, wander: 7, gather: 0.5, wide: 1.9, short: 0.62 },
  { start: 0.2, count: 13, clumps: 0, wander: 13, gather: 0.1, wide: 1.5, short: 0.5 },
  { start: 0.1, count: 30, clumps: 3, wander: 13, gather: 0.15, wide: 2.2, short: 0.45 },
];

export function drawHair(): void {
  const canvas = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c.getContext('2d', { willReadFrequently: true })!; };
  const tone = canvas(), cover = canvas(), r = mulberry32(77), W = N / STRIPS;
  tone.fillStyle = 'rgb(105,105,105)'; tone.fillRect(0, 0, N, N);
  cover.fillStyle = '#000'; cover.fillRect(0, 0, N, N);
  DRAW.forEach((s, k) => {
    const mid = (k + 0.5) * W;
    for (const c of [tone, cover]) { c.save(); c.beginPath(); c.rect(k * W + 2, 0, W - 4, N); c.clip(); c.lineCap = 'round'; }
    const tips = Array.from({ length: s.clumps }, (_, i) => ({ x: (i + 0.5) / s.clumps - 0.5 + (r() - 0.5) * 0.1, len: s.short + r() * (1 - s.short) }));
    for (let i = 0; i < s.count; i++) {
      const at = (i * 0.618 % 1 - 0.5) * 0.84; // spread evenly, but not in order
      const clump = tips.length ? tips.reduce((a, b) => (Math.abs(b.x - at) < Math.abs(a.x - at) ? b : a)) : null;
      const len = Math.min(0.985, (clump ? clump.len : s.short + r() * (1 - s.short)) * (0.86 + r() * 0.16));
      const to = clump ? at + (clump.x * 0.9 - at) * (0.55 + r() * 0.4) : at * (1 - s.gather) + (r() - 0.5) * 0.12;
      const a1 = r() * 6.28, a2 = r() * 6.28, f1 = 2 + r() * 3, f2 = 6 + r() * 5, wide = s.wide * (0.7 + r() * 0.6);
      // Later strands lie on top: let them be the lighter ones.
      const t = Math.round(46 + 125 * Math.min(1, (i / s.count) * 0.45 + r() * 0.62));
      const x = (f: number) => mid + W * (at + (to - at) * f * f) + s.wander * f * (Math.sin(a1 + f * f1) * 0.7 + Math.sin(a2 + f * f2) * 0.3);
      const parts = 26, from = s.start * r() * (1 - 0.3 * r());
      for (let q = 0; q < parts; q++) {
        const f = from + (1 - from) * (q / parts), g = from + (1 - from) * ((q + 1) / parts);
        for (const c of [tone, cover]) {
          c.lineWidth = wide * (1 - 0.72 * f * f) * Math.min(1, 0.25 + q * 0.12) + (c === tone ? 0.9 : 0); // its colour reaches a little past its edge
          c.strokeStyle = c === tone ? `rgb(${t},${t},${t})` : '#fff';
          c.beginPath(); c.moveTo(x(f), N * (1 - f * len)); c.lineTo(x(g), N * (1 - g * len)); c.stroke();
        }
      }
    }
    tone.restore(); cover.restore();
  });
  const a = tone.getImageData(0, 0, N, N).data, b = cover.getImageData(0, 0, N, N).data, first = new Uint8Array(N * N * 4);
  for (let i = 0; i < first.length; i += 4) { first[i] = first[i + 1] = first[i + 2] = a[i]; first[i + 3] = b[i]; }
  cutMips(hairMap, first, N, DRAW.map((_, k) => [k / STRIPS, 0, (k + 1) / STRIPS, 1]), 7);
}
