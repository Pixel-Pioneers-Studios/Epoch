export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function hash(x: number, z: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

export function vnoise(x: number, z: number): number {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

export const MEADOW = { x: 28, z: 36 };
export const FLINT_AREA = { x: -36, z: 12 };
/** Copper ore outcrop, north-west of the cave hill (Epoch III). */
export const ORE_AREA = { x: -34, z: -30 };
export const CAVE_HILL = { x: 0, z: -24 };

/** Terrain height. Used both to build the mesh and to place everything on it. */
export function heightAt(x: number, z: number): number {
  let h = vnoise(x * 0.035 + 100, z * 0.035 + 100) * 5 + vnoise(x * 0.09, z * 0.09) * 1.6 - 3.3;
  const d = Math.hypot(x, z);
  h *= smoothstep(12, 30, d); // flat camp
  const md = Math.hypot(x - MEADOW.x, z - MEADOW.z);
  h *= 0.35 + 0.65 * smoothstep(6, 20, md); // gentle meadow
  h += smoothstep(68, 96, d) * 16; // valley walls
  const cd = Math.hypot(x - CAVE_HILL.x, z - CAVE_HILL.z);
  h += Math.max(0, 1 - cd / 14) ** 2 * 9; // hill the cave is cut into
  return h;
}

export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
