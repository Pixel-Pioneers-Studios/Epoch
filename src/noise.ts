import { here, onPlace, nextLand, reachedOnFoot } from './place';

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

/**
 * The land's named spots (its plan, see place.ts). Like LAKE and BAY below they are changed in place when the land
 * changes, never replaced, so whatever imported them sees the new land's.
 */
export const MEADOW = { ...here.plan.meadow };
export const FLINT_AREA = { ...here.plan.flint };
/** Copper ore outcrop (Epoch III). */
export const ORE_AREA = { ...here.plan.ore };
/** The wood inside the rim. */
export const FOREST = { ...here.plan.forest };
/** The hill the cave is cut into, behind the camp. Only the land with a cave has it (Place.shelter). */
export const CAVE_HILL = { x: 0, z: -24 };
/**
 * Where the time gate drops you in Epoch I (kept clear of trees so you can see it happen): outside the valley,
 * behind its southern rim, so nobody in camp sees the gate open, and you walk in over the ridge.
 */
export const ARRIVAL = { x: -8, z: 112 };
/** Open grassland out past the rim, where the big herd grazes. */
export const STEPPE = { ...here.plan.steppe };
/** The water past a gap in the rim: a lake, or (on the coast) the edge of the sea. */
export const LAKE = { ...here.lake };
/** The angle a stretch of shore covers, next to the valley's small lake: multiply by this to keep distances along the beach. */
export let ARC = 26 / LAKE.r;
/** Open water just off the near shore, as big as the valley's lake. */
export const BAY = { x: 0, z: 0, r: 26 };
function lay(): void {
  const p = here.plan;
  Object.assign(MEADOW, p.meadow); Object.assign(FLINT_AREA, p.flint); Object.assign(ORE_AREA, p.ore);
  Object.assign(FOREST, p.forest); Object.assign(STEPPE, p.steppe);
  Object.assign(LAKE, here.lake);
  ARC = 26 / LAKE.r;
  const d = Math.hypot(LAKE.x, LAKE.z);
  BAY.x = (LAKE.x / d) * (d - LAKE.r + 26); BAY.z = (LAKE.z / d) * (d - LAKE.r + 26);
  LAKE_ANG = Math.atan2(LAKE.z, LAKE.x);
  STEPPE_ANG = Math.atan2(STEPPE.z, STEPPE.x);
}

/** The compass word for the way from the camp to (x, z): "N", "SE" and so on, for goals that say where to go. */
export function compass(p: { x: number; z: number }): string {
  return ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][Math.round(Math.atan2(p.z, p.x) / (Math.PI / 4)) & 7];
}
/** The same, spelt out: "north-west". */
export function compassWords(p: { x: number; z: number }): string {
  return ({ E: 'east', SE: 'south-east', S: 'south', SW: 'south-west', W: 'west', NW: 'north-west', N: 'north', NE: 'north-east' } as Record<string, string>)[compass(p)];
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
let STEPPE_ANG = 0, LAKE_ANG = 0;
lay();
onPlace(lay);

/**
 * The passes: a slot canyon through the mountains, the only way between lands. Every land has the same two: the way on,
 * leaving to the north, and the way in, arriving from the south. They are one canyon cut in two. `s` runs along it (0 at
 * the way-on's mouth, L at the way-in's) and `lat` across it, and its middle stretch is identical in every land: the same
 * floor, walls and colours, worked out from s and lat only. So the next land can be built while you walk in, and at the
 * bend halfway (`MID`) the game swaps one land for the other with you at the same place in the same canyon (main.ts).
 */
export const PASS = {
  L: 110, half: 3, MID: 55,
  /** Floor height in the middle stretch, the same everywhere. */
  floor: 4,
  /** Where the way on starts (its mouth, s = 0), and where the way in starts (s = 0 at the far end, out by the edge). */
  out: -150,
  /** A whole number of terrain cells away from `out` (540 m / 336 cells), so both are drawn from the same grid of points. */
  in: -150 + 255 * ((2 * 270) / 336),
} as const;
/** The canyon's bends, across it, at distance s along: enough that you can never see from one end to the other. */
export const passWind = (s: number): number => 7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1);
export type PassWay = 'out' | 'in';
export interface PassSpot { way: PassWay; s: number; lat: number }
/** Where (x, z) is in a pass, if it is near one. */
export function passAt(x: number, z: number): PassSpot | null {
  if (z < -120) { const s = PASS.out - z; return hasWay('out') ? passNear('out', s, x) : null; }
  if (z > 120) { const s = PASS.in - z; return hasWay('in') ? passNear('in', s, x) : null; }
  return null;
}
/**
 * Whether this land has the pass at all: a way on only if there is a land to go on to, a way in only if anyone walked in.
 * The last land ends at its mountains, and the first was reached through time: no canyon there that goes nowhere.
 */
export const hasWay = (way: PassWay): boolean => {
  const id = way === 'out' ? nextLand(here.id) : here.id;
  return !!id && reachedOnFoot(id);
};
function passNear(way: PassWay, s: number, x: number): PassSpot | null {
  const lat = x - passWind(s);
  return Math.abs(lat) < 46 && s > -16 && s < PASS.L + 16 ? { way, s, lat } : null;
}
/** Where in the world a spot in a pass is. */
export const passPoint = (way: PassWay, s: number, lat = 0): { x: number; z: number } => ({ x: passWind(s) + lat, z: (way === 'out' ? PASS.out : PASS.in) - s });
/** How much a spot belongs to the pass rather than the land round it, 0..1: all of it near the slot, none out at the mouth. */
export function passOwn(p: PassSpot): number {
  const across = 1 - smoothstep(16, 45, Math.abs(p.lat));
  const along = p.way === 'out' ? smoothstep(-14, 2, p.s) : 1 - smoothstep(PASS.L - 2, PASS.L + 14, p.s);
  return across * along;
}
/** How much of a wall a spot is, 0 on the floor of the slot to 1 up the sides and across the shut end. */
export function passWall(p: PassSpot): number {
  // The ground only rises behind the rock faces that line the slot (World.buildPass): its own cliffs, drawn with a point
  // every 1.6 m, smear, so they are kept out of sight.
  const side = smoothstep(PASS.half + 3, PASS.half + 10, Math.abs(p.lat)) ** 0.8;
  const end = p.way === 'out' ? smoothstep(PASS.L - 3, PASS.L, p.s) : 1 - smoothstep(0, 3, p.s);
  return Math.max(side, end);
}
/** Open floor, where you can walk: in the slot and short of its shut end. */
export const passOpen = (p: PassSpot, margin = 0): boolean => Math.abs(p.lat) < PASS.half - margin && (p.way === 'out' ? p.s < PASS.L - 2.5 - margin : p.s > 2.5 + margin);

/** Each land's ground at the two mouths, so the floor can run from there to the middle (worked out once per land). */
let mouths: { out: number; in: number } | null = null;
onPlace(() => { mouths = null; });
/** The floor of a pass at a spot in it: from the land at the mouth to `PASS.floor` in the middle. */
export function passFloor(p: PassSpot): number {
  mouths ??= { out: baseHeight(passWind(0), PASS.out), in: baseHeight(passWind(PASS.L), PASS.in - PASS.L) };
  const L = PASS.L;
  return p.way === 'out'
    ? mouths.out + (PASS.floor - mouths.out) * smoothstep(0, 0.35 * L, p.s)
    : PASS.floor + (mouths.in - PASS.floor) * smoothstep(0.65 * L, L, p.s);
}

/** Terrain height. Used both to build the mesh and to place everything on it. */
export function heightAt(x: number, z: number): number {
  const h = baseHeight(x, z), p = passAt(x, z);
  if (!p) return h;
  const own = passOwn(p);
  if (own <= 0) return h;
  // Walls rise from the floor; their faces are rough, from where they are in the canyon only (never the land around).
  // Ledges and buttresses a few metres across (finer than the mesh, they would come out as pleats).
  const w = passWall(p), rough = vnoise(p.lat * 0.16 + 31, p.s * 0.13) * 3 + vnoise(p.lat * 0.06, p.s * 0.05) * 9;
  const cliff = passFloor(p) + w * (24 + rough);
  return h + (cliff - h) * own;
}

/** The land's own height, without the passes cut into it. */
function baseHeight(x: number, z: number): number {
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
  if (here.shelter.kind === 'cave') {
    const cd = Math.hypot(x - CAVE_HILL.x, z - CAVE_HILL.z);
    h += Math.max(0, 1 - Math.hypot(cd, 4) / 14) ** 2 * 14; // hill the cave is cut into, rounded at the top
  }
  for (const m of here.mounds ?? []) h += (m.h - h) * (1 - smoothstep(m.top, m.r, Math.hypot(x - m.x, z - m.z)));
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
