import { smoothstep } from './noise';

/**
 * The ice ages, roughly as the deep-sea record has them. Since about 800,000 years ago the ice has come and gone
 * on a ~100,000-year beat: a slow, wobbly slide into the cold, then a fast melt (a "termination").
 *
 * TERM: the middle of each melt, in years BCE (I to IX, youngest last; dates rounded, and BCE rather than
 * "years ago", which only matters at the very end). PEAK: how hard each cold spell bit (MIS 12 and the last one
 * were the worst).
 */
const TERM = [790e3, 715e3, 621e3, 533e3, 424e3, 337e3, 243e3, 130e3, 14e3];
const PEAK = [0.7, 0.95, 0.75, 1, 0.8, 0.75, 0.95, 1];

/** How glacial the world is in a given year BCE: 0 in a warm interglacial (like today), 1 at a glacial maximum. */
export function glacial(year: number): number {
  let g = 0;
  for (let i = 0; i + 1 < TERM.length; i++) {
    const older = TERM[i], L = older - TERM[i + 1], a = older - year;
    if (a < 0 || a > L + 4e3) continue;
    // A short warm spell after the last melt, then the ice builds, unevenly, until the next one.
    const build = Math.min(1, Math.max(0, (a - 12e3) / (L - 18e3))) ** 1.5;
    const wobble = 1 + 0.15 * Math.sin((a / 23e3) * Math.PI * 2);
    const melt = 1 - smoothstep(L - 6e3, L + 4e3, a);
    g = Math.max(g, PEAK[i] * Math.min(1, build * wobble) * melt);
  }
  return g;
}

/**
 * Epoch I's time skip, as (seconds into the skip, year BCE). The early cycles fly past; the last glacial, with its
 * mammoths, gets several seconds, and the final melt slows down so you can watch it go.
 */
export const ICE_SKIP: [number, number][] = [
  [0, 800e3], [3, 775e3], [14, 245e3], [17.5, 125e3], [23, 22e3], [25, 12e3], [27, 10e3],
];

export function yearAt(keys: [number, number][], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, y1] = keys[i], [t0, y0] = keys[i - 1];
    if (t <= t1) return y0 + (y1 - y0) * ((t - t0) / (t1 - t0));
  }
  return keys[keys.length - 1][1];
}
