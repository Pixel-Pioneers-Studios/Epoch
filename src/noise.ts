import { here, onPlace } from './place';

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
/**
 * Where the time gate drops you in Epoch I (kept clear of trees so you can see it happen): outside the valley,
 * behind its southern rim, so nobody in camp sees the gate open, and you walk in over the ridge.
 */
export const ARRIVAL = { x: -8, z: 112 };
/** Open grassland east of the valley, where the big herd grazes. */
export const STEPPE = { x: 128, z: -6, r: 38 };
/** The water in the south-west, past a gap in the valley rim: a lake, or (on the coast) the edge of the sea. */
export const LAKE = { ...here.lake };
/** The angle a stretch of shore covers, next to the valley's small lake: multiply by this to keep distances along the beach. */
export let ARC = 26 / LAKE.r;
/** Open water just off the near shore, as big as the valley's lake. */
export const BAY = { x: 0, z: 0, r: 26 };
/** LAKE and BAY are changed in place, never replaced, so whatever imported them sees the new land's. */
function water(): void {
  Object.assign(LAKE, here.lake);
  ARC = 26 / LAKE.r;
  const d = Math.hypot(LAKE.x, LAKE.z);
  BAY.x = (LAKE.x / d) * (d - LAKE.r + 26); BAY.z = (LAKE.z / d) * (d - LAKE.r + 26);
  LAKE_ANG = Math.atan2(LAKE.z, LAKE.x);
}

/** The river between the camp and the west, where there is one: its middle line, half its width, and where you can wade it. */
const riverX = (z: number) => -80 + 7 * Math.sin(z * 0.025) - 20 * smoothstep(20, 90, z);
export const RIVER = { half: 8, fords: [-18, 150], x: riverX } as const;
export const inRiver = (x: number, z: number, margin = 0): boolean => here.river && Math.abs(x - riverX(z)) < RIVER.half + margin;
const atFord = (z: number): boolean => RIVER.fords.some((f) => Math.abs(z - f) < 5);
/** Water too deep to walk in. */
export const tooDeep = (x: number, z: number): boolean => Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r - 1.5 || (inRiver(x, z, -1.5) && !atFord(z));
/** Put `p` back on the bank if it has strayed out of its depth. */
export function ashore(p: { x: number; z: number }): void {
  const lx = p.x - LAKE.x, lz = p.z - LAKE.z, ld = Math.hypot(lx, lz), shore = LAKE.r - 1.5;
  if (ld < shore && ld > 1e-4) { p.x = LAKE.x + (lx / ld) * shore; p.z = LAKE.z + (lz / ld) * shore; }
  if (inRiver(p.x, p.z, -1.5) && !atFord(p.z)) {
    const c = riverX(p.z);
    p.x = c + (p.x < c ? -1 : 1) * (RIVER.half - 1.5);
  }
}
export const WATER_Y = -1.2;
/** Standing in the lake, at height `y`. Dry hollows elsewhere lie lower than its surface, so height alone does not say. */
export const inLake = (x: number, z: number, y: number, deep = 0.15): boolean => y < WATER_Y - deep && (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 3 || inRiver(x, z, 3));
/** Half the side of the terrain mesh, and how far from the camp anyone can walk. */
export const WORLD_HALF = 270;
export const WORLD_R = 188;

/** 1 when the angle from the camp points at `a`, falling to 0 a little to either side. */
const gap = (ang: number, a: number, width = 6) => Math.max(0, Math.cos(ang - a)) ** width;
const STEPPE_ANG = Math.atan2(STEPPE.z, STEPPE.x);
let LAKE_ANG = 0;
water();
onPlace(water);

/** Terrain height. Used both to build the mesh and to place everything on it. */
export function heightAt(x: number, z: number): number {
  let h = vnoise(x * 0.035 + 100, z * 0.035 + 100) * 5 + vnoise(x * 0.09, z * 0.09) * 1.6 - 3.3;
  const d = Math.hypot(x, z);
  h *= smoothstep(12, 30, d) * here.bumps; // flat camp
  const md = Math.hypot(x - MEADOW.x, z - MEADOW.z);
  h *= 0.35 + 0.65 * smoothstep(6, 20, md); // gentle meadow
  // The valley rim, broken by passes toward the grassland and the lake.
  const ang = Math.atan2(z, x);
  const pass = Math.min(1, gap(ang, STEPPE_ANG) + gap(ang, LAKE_ANG));
  h += smoothstep(68, 96, d) * (1 - smoothstep(96, 124, d)) * here.rim * (1 - 0.85 * pass);
  // Rolling hills beyond the rim, then mountains all around the edge.
  h += smoothstep(100, 130, d) * vnoise(x * 0.02 + 7, z * 0.02 + 3) * here.hills;
  h += smoothstep(150, 215, d) * (34 + vnoise(x * 0.03, z * 0.03) * 22) * here.peaks;
  const sd = Math.hypot(x - STEPPE.x, z - STEPPE.z);
  h = h + (0.5 - h) * (1 - smoothstep(STEPPE.r * 0.5, STEPPE.r + 14, sd)) * 0.8; // flat open grass
  const cd = Math.hypot(x - CAVE_HILL.x, z - CAVE_HILL.z);
  h += Math.max(0, 1 - Math.hypot(cd, 4) / 14) ** 2 * 14; // hill the cave is cut into, rounded at the top
  if (here.river) {
    // Low banks of silt, then the bed; at a ford it is a bar of gravel just under the water.
    const rd = Math.abs(x - riverX(z)), bar = Math.max(...RIVER.fords.map((f) => 1 - smoothstep(4, 9, Math.abs(z - f))));
    h += (WATER_Y + 0.5 - h) * smoothstep(RIVER.half + 14, RIVER.half + 2, rd);
    h += (WATER_Y - 2.4 + bar * 2.05 - h) * smoothstep(RIVER.half + 1.5, RIVER.half - 4, rd);
  }
  // The lake: a low beach, then a bowl under the water.
  const ld = Math.hypot(x - LAKE.x, z - LAKE.z);
  h += (WATER_Y + 0.4 - h) * smoothstep(LAKE.r + 16, LAKE.r + 2, ld);
  h += (WATER_Y - 3 - h) * smoothstep(LAKE.r + 1, LAKE.r - 7, ld);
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
