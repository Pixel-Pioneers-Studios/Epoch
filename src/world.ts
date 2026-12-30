import * as THREE from 'three';
import { heightAt, mulberry32, smoothstep, vnoise, passAt, passOwn, passWall, passPoint, passFloor, hasWay, PASS, type PassWay, CAVE_HILL, MEADOW, FLINT_AREA, ORE_AREA, FOREST, STEPPE, LAKE, WATER_Y, WORLD_HALF, WORLD_R, ARRIVAL, ARC, RIVER, inRiver, ashore } from './noise';
import { here, onPlace, type TreeKind, seaside } from './place';
import * as M from './models';
import { Statics } from './statics';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { leafy } from './foliage';
import { surface } from './surface';
import { air } from './air';
import { Lake } from './water';
import { Nav } from './nav';

/** `thin`: a tree. The camera looks through it (surface.ts) instead of being pushed in by it. */
export interface Collider { x: number; z: number; r: number; thin?: boolean }
export type PickKind = 'stick' | 'grass' | 'flint' | 'grain' | 'clay' | 'ore' | 'bogiron';

export interface Pickup {
  kind: PickKind;
  obj: THREE.Object3D;
  shards?: THREE.Object3D;
  pos: THREE.Vector3;
  active: boolean;
  timer: number;
  uses: number;
  maxUses: number;
}

const G = {
  grass: new THREE.Color(0x6b7a3c), grass2: new THREE.Color(0x586a35), dry: new THREE.Color(0xa39355), dirt: new THREE.Color(0x7d664a),
  stone: new THREE.Color(0x7f776a), rock: new THREE.Color(0x777067), steppe: new THREE.Color(0x9d9155), sand: new THREE.Color(0xb3a27c),
  mud: new THREE.Color(0x5e5a48), snow: new THREE.Color(0xe8ecef), pine: new THREE.Color(0x4a5a34),
};
const BASE = Object.fromEntries(Object.entries(G).map(([k, c]) => [k, c.getHex()])) as Record<keyof typeof G, number>;
/** The ground's colours for the land being built: the valley's, with this land's laid over them. */
function tint(): void {
  for (const k of Object.keys(G) as (keyof typeof G)[]) G[k].setHex(BASE[k]);
  for (const [k, hex] of Object.entries(here.ground)) G[k as keyof typeof here.ground].setHex(hex);
}
// Two lands can be alive for a moment (the next is built while the last is played), each in its turn: keep the colours with it.
onPlace(tint);

const drought = new THREE.Color();
const STRAW = [new THREE.Color(0xb59c5c), new THREE.Color(0x9a8a4c)];

/**
 * The ground's colour at (x, z) (height y), written into `c`. Returns how grassy the spot is, 0..1: bare dirt,
 * stone, rock, sand, mud and snow have none. The grass (grass.ts) uses both so its blades match the ground.
 * `kind`, if given, gets what the ground is made of there: bare earth, rock, sand (the rest is turf). `parched`: Epoch IV's dry
 * years, when the grass goes to straw and only patches keep some green (a world's own, see World.parched).
 */
export function groundColor(x: number, z: number, y: number, c: THREE.Color, kind?: THREE.Vector3, parched = false): number {
  const wDry = 1 - smoothstep(10, 22, Math.hypot(x - MEADOW.x, z - MEADOW.z));
  const wStone = 1 - smoothstep(5, 11, Math.hypot(x - FLINT_AREA.x, z - FLINT_AREA.z));
  const wDirt = 1 - smoothstep(5, 13, Math.hypot(x, z - 1));
  const wPine = smoothstep(0.55, 0.8, vnoise(x * 0.018 + 40, z * 0.018)) * smoothstep(100, 125, Math.hypot(x, z)) * 0.7;
  const wSteppe = 1 - smoothstep(STEPPE.r * 0.6, STEPPE.r + 18, Math.hypot(x - STEPPE.x, z - STEPPE.z));
  // High ground is bare, and so is the hill over the cave (where there is one).
  const hill = here.shelter.kind === 'cave' ? (1 - smoothstep(5, 13, Math.hypot(x - CAVE_HILL.x, z - CAVE_HILL.z))) * 0.85 : 0;
  const wRock = Math.max(smoothstep(5, 11, y), hill);
  const wSand = 1 - smoothstep(WATER_Y + 0.5, WATER_Y + 1.1, y);
  const wMud = 1 - smoothstep(WATER_Y - 1.2, WATER_Y - 0.2, y);
  const wSnow = here.snow ? smoothstep(30, 40, y + vnoise(x * 0.2, z * 0.2) * 4) : 0;
  c.copy(G.grass).lerp(G.grass2, vnoise(x * 0.15, z * 0.15));
  if (parched) {
    const w = 0.55 + 0.4 * smoothstep(0.35, 0.6, vnoise(x * 0.05 + 9, z * 0.05));
    c.lerp(drought.copy(STRAW[0]).lerp(STRAW[1], vnoise(x * 0.15, z * 0.15)), w);
  }
  c.lerp(G.dry, wDry).lerp(G.stone, wStone).lerp(G.dirt, wDirt).lerp(G.pine, wPine).lerp(G.steppe, wSteppe);
  c.lerp(G.rock, wRock).lerp(G.sand, wSand).lerp(G.mud, wMud).lerp(G.snow, wSnow);
  let burnt = 0;
  for (const b of here.burnt ?? []) burnt = Math.max(burnt, 1 - smoothstep(b.r * 0.72, b.r * 1.05, Math.hypot(x - b.x, z - b.z) + (vnoise(x * 0.22 + 3, z * 0.22) - 0.5) * b.r * 0.8));
  if (burnt > 0) c.lerp(ASH.set(vnoise(x * 0.7, z * 0.7 + 8) > 0.62 ? 0x57504a : 0x17120f), burnt * 0.95);
  // In a pass the rock is the pass's own, the same in every land, so the two halves of the canyon match where they meet.
  const pa = passAt(x, z), own = pa ? passOwn(pa) : 0;
  // Its floor is the bed of a dry canyon, not one grey: warm gravel and cooler grit in long patches down its length, worn
  // slabs showing through, and darker scree heaped at the foot of each wall.
  let grit = 0;
  if (own > 0) {
    const P = pa!, wall = passWall(P), n = vnoise(P.lat * 0.3 + 5, P.s * 0.3);
    const foot = smoothstep(PASS.half - 2.2, PASS.half + 0.6, Math.abs(P.lat)) * (1 - wall), long = vnoise(P.lat * 0.08 + 2, P.s * 0.06 + 7);
    PASS_ROCK.copy(PASS_GRIT).lerp(PASS_GRAVEL, smoothstep(0.3, 0.7, long)).lerp(PASS_FLOOR, 0.35);
    PASS_ROCK.lerp(PASS_SCREE, foot * (0.55 + 0.3 * n)).lerp(PASS_CLIFF, wall).multiplyScalar(0.84 + n * 0.2 + vnoise(x * 1.3 + 4, z * 1.3) * 0.12);
    c.lerp(PASS_ROCK, own);
    grit = own * (1 - wall) * (0.45 + 0.4 * smoothstep(0.25, 0.75, vnoise(P.lat * 0.22 + 11, P.s * 0.17)));
  }
  if (kind) {
    const rock = Math.max(wRock * 0.85, wStone * 0.55, own - grit) * (1 - wSnow * (1 - own)), sand = Math.max(wSand, wMud) * (1 - own);
    kind.set(Math.max(wDirt, wStone * 0.45, wPine * 0.5, grit) * (1 - rock) * (1 - sand) + grit * rock, rock * (1 - sand), sand);
  }
  return (1 - wStone) * (1 - wDirt) * (1 - wPine * 0.5) * (1 - wRock * 0.8) * (1 - wSand) * (1 - wMud) * (1 - wSnow) * (1 - own) * (1 - burnt);
}
const ASH = new THREE.Color();
const PASS_FLOOR = new THREE.Color(0x9a8d78), PASS_CLIFF = new THREE.Color(0x7d756b), PASS_ROCK = new THREE.Color();
const PASS_GRAVEL = new THREE.Color(0xa68d68), PASS_GRIT = new THREE.Color(0x8c8579), PASS_SCREE = new THREE.Color(0x675e52);

/** Inside a pass or its walls: nothing of the land grows or lies there (see noise.ts, PASS). */
const inPass = (x: number, z: number): boolean => { const p = passAt(x, z); return !!p && passOwn(p) > 0.02; };

const RESPAWN: Record<PickKind, number> = { stick: 45, grass: 55, flint: 80, grain: 60, clay: 70, ore: 90, bogiron: 100 };

/** One plant or rock of the wilds in its tile's merged mesh: its vertices, its indices, and its full model while you are near. */
interface Wild {
  x: number; z: number; from: number; n: number; ix: number; nx: number;
  kind?: string; mat?: THREE.Matrix4; col?: THREE.Color; full?: THREE.Mesh; was?: Uint32Array | Uint16Array; gone?: boolean;
}

/** One of this land's trees. */
function treeKind(roll: number): TreeKind {
  for (const [k, w] of here.trees) if ((roll -= w) < 0) return k;
  return here.trees[0][0];
}
const TREES = /^(pine|broad|palm|cypress|olive)/;
const WET = (x: number, z: number, m: number) => inRiver(x, z, m);

/** How the passes' rock faces are drawn into the sun's shadow map: moved 35 cm toward the sun (World.buildPass). Shared. */
let passDepth: THREE.MeshDepthMaterial | null = null;
function passCaster(): THREE.MeshDepthMaterial {
  if (passDepth) return passDepth;
  const caster = passDepth = new THREE.MeshDepthMaterial();
  caster.onBeforeCompile = (sh) => {
    sh.uniforms.uSunDir = air.uSunDir;
    sh.vertexShader = 'uniform vec3 uSunDir;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += uSunDir * 0.35;');
  };
  caster.customProgramCacheKey = () => 'pass-caster';
  return caster;
}

export class World {
  colliders: Collider[] = [];
  trees: THREE.Vector3[] = [];
  /** The top of every tree in the valley, for birds to sit in. */
  treeTops: THREE.Vector3[] = [];
  pickups: Pickup[] = [];
  fireCollider: Collider | null = null;
  /** Footprints you can walk across (fields) that new buildings must still avoid. */
  soft: Collider[] = [];

  readonly camp = new THREE.Vector3(0, 0, 0);
  readonly firePos = new THREE.Vector3(0, 0, 2);
  readonly cavePos = new THREE.Vector3(0, 0, -11);
  readonly meadow = new THREE.Vector3(MEADOW.x, 0, MEADOW.z);
  readonly flintArea = new THREE.Vector3(FLINT_AREA.x, 0, FLINT_AREA.z);
  readonly oreArea = new THREE.Vector3(ORE_AREA.x, 0, ORE_AREA.z);
  readonly steppe = new THREE.Vector3(STEPPE.x, 0, STEPPE.z);
  readonly lake = new THREE.Vector3(LAKE.x, WATER_Y, LAKE.z);
  /** Called when something solid or a field is put down or taken away, so the grass there can follow (grass.ts). */
  onGroundTaken: ((x: number, z: number, r: number) => void) | null = null;
  water!: Lake;
  /** Colliders bucketed into 8 m cells, so a big world stays cheap to walk around in. */
  private grid = new Map<number, Collider[]>();

  /** How people and beasts find their way round all of it. */
  readonly nav = new Nav();
  /** The stakes round the village: a ring about the fire, open wherever `shut` is 0. */
  private fence: { r: number; shut: Uint8Array } | null = null;
  /** Epoch IV's city wall, asked by the pathfinder (epoch4.ts owns it). */
  cityWall: ((x: number, z: number, body: number) => boolean) | null = null;

  private rng = mulberry32(2879);

  /** Static scenery merged per tile (trees, rocks, bushes here; the town's buildings from game.ts). */
  readonly statics: Statics;

  /**
   * `slow`: build nothing yet, and let the caller run `steps()` a few at a time between frames (the next land, built while
   * this one is still being played: see main.ts). Otherwise it is all built now. `parched`: paint it in Epoch IV's dry years
   * from the start, so setDrought has nothing left to repaint at the switch.
   */
  constructor(private scene: THREE.Object3D, slow = false, parched = false) {
    this.parched = parched;
    this.statics = new Statics(scene);
    this.nav.extra = (x, z, body) => {
      const f = this.fireCollider;
      return (!!f && Math.hypot(x - f.x, z - f.z) < f.r + body) || this.fenced(x, z, body + 0.1) || !!this.cityWall?.(x, z, body);
    };
    if (!slow) for (const _ of this.steps()) { /* all at once */ }
  }

  /** The building of the land, in pieces small enough that a few fit in a frame without it stuttering. */
  *steps(): Generator<void> {
    for (const v of [this.firePos, this.cavePos, this.meadow, this.flintArea, this.oreArea, this.steppe]) v.y = heightAt(v.x, v.z);
    yield* this.buildTerrain();
    for (const way of ['out', 'in'] as const) {
      if (!hasWay(way)) continue;
      this.buildPass(way);
      this.shutPass(way); // rockfall across it, until someone is going through (Game.beginLeaving, Game.enterByPass)
      yield;
    }
    this.buildShelter();
    yield;
    this.scatter();
    yield;
    yield* this.scatterWilds();
    this.buildLake();
  }

  private cell(x: number, z: number): number { return (Math.floor(x / 8) + 512) * 4096 + (Math.floor(z / 8) + 512); }

  private addCollider(c: Collider): void {
    this.colliders.push(c);
    this.nav.block(c.x, c.z, c.r);
    const k = this.cell(c.x, c.z);
    const list = this.grid.get(k);
    if (list) list.push(c); else this.grid.set(k, [c]);
  }

  private fenceBin(x: number, z: number, n: number): number {
    const a = Math.atan2(z - this.firePos.z, x - this.firePos.x) / (Math.PI * 2);
    return Math.floor((a - Math.floor(a)) * n) % n;
  }

  /** Stand a fence round the village: a stake at each of `at`, and nobody walks through where they stand. Null takes it down. */
  setFence(r: number, at: { x: number; z: number }[] | null): void {
    if (!at) { this.fence = null; return; }
    const shut = new Uint8Array(720);
    for (const p of at) {
      const b = this.fenceBin(p.x, p.z, shut.length);
      for (let k = -1; k <= 1; k++) shut[(b + k + shut.length) % shut.length] = 1;
    }
    this.fence = { r, shut };
  }

  /** Nothing standing at (x, z) that a camera at head height or so would see as a wall: a house, a tree, rock, the palisade. */
  open(x: number, z: number): boolean { return this.nav.open(x, z) && !this.fenced(x, z, 0.4); }

  private fenced(x: number, z: number, body: number): boolean {
    const f = this.fence;
    return !!f && Math.abs(Math.hypot(x - this.firePos.x, z - this.firePos.z) - f.r) < 0.15 + body && f.shut[this.fenceBin(x, z, f.shut.length)] === 1;
  }

  /** Every collider whose centre is within `reach` (plus one cell) of (x, z). */
  private *near(x: number, z: number, reach: number): Generator<Collider> {
    const x0 = Math.floor((x - reach) / 8), x1 = Math.floor((x + reach) / 8);
    const z0 = Math.floor((z - reach) / 8), z1 = Math.floor((z + reach) / 8);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const list = this.grid.get((cx + 512) * 4096 + (cz + 512));
        if (list) yield* list;
      }
    }
  }

  /** How far the ground falls away within `r` of a point: anything wide sits that much deeper, so no side of it floats. */
  private drop(x: number, z: number, r: number): number {
    const y = heightAt(x, z);
    return Math.max(0, y - Math.min(heightAt(x + r, z), heightAt(x - r, z), heightAt(x, z + r), heightAt(x, z - r)));
  }

  private place(obj: THREE.Object3D, x: number, z: number, sink = 0, fixed = false): void {
    obj.position.set(x, heightAt(x, z) - sink, z);
    this.scene.add(obj);
    if (fixed) { this.statics.add(obj); this.scenery.push(obj); }
  }
  private beds: THREE.Mesh[] = [];
  /** Hides on the beds, or only grass. */
  layBeds(hides: boolean): void {
    if (this.beds[0]?.userData.hides === hides) return;
    this.beds = this.beds.map((was, i) => {
      const b = M.makeBed(hides, i);
      b.position.copy(was.position); b.rotation.copy(was.rotation); b.userData.hides = hides;
      was.removeFromParent();
      this.scene.add(b);
      return b;
    });
  }
  private scenery: THREE.Object3D[] = [];
  /** The merged wilds, and which vertices belong to the plant or rock at (x, z). */
  private wilds: { geo: THREE.BufferGeometry; parts: Wild[] }[] = [];
  private wildsT = 0;

  /** Trees and bushes of the wilds close to the camera get their full models; the merged light ones fold away meanwhile. */
  nearWilds(dt: number, cam: THREE.Vector3): void {
    if ((this.wildsT -= dt) > 0) return;
    this.wildsT = 0.2;
    for (const w of this.wilds) {
      const bs = w.geo.boundingSphere ?? (w.geo.computeBoundingSphere(), w.geo.boundingSphere!);
      const reach = Math.hypot(bs.center.x - cam.x, bs.center.z - cam.z) < bs.radius + 40;
      const ix = w.geo.index!;
      for (const q of w.parts) {
        if (!q.kind || q.gone) continue;
        const d = reach ? Math.hypot(q.x - cam.x, q.z - cam.z) : 1e9, r = q.kind.startsWith('bush') ? 17 : 27;
        if (!q.full && d < r) {
          const m = M.prop(q.kind.replace('_lo', '_hi'), q.col); // a tree's wood and its leaves are two parts
          m.matrixAutoUpdate = false;
          m.matrix.copy(q.mat!);
          this.scene.add(m);
          q.full = m;
          q.was ??= (ix.array as Uint32Array).slice(q.ix, q.ix + q.nx);
          (ix.array as Uint32Array).fill(q.from, q.ix, q.ix + q.nx);
        } else if (q.full && d > r + 3) {
          q.full.removeFromParent();
          q.full = undefined;
          (ix.array as Uint32Array).set(q.was!, q.ix);
        } else continue;
        ix.addUpdateRange(q.ix, q.nx);
        ix.needsUpdate = true;
      }
    }
  }

  /** Cut back the trees that stand against a wall (a ring round (x, z)), or their boughs would grow through the brick. */
  lop(x: number, z: number, ring: number): void {
    for (const o of this.scenery) {
      if (o.userData.lopped || !TREES.test(o.children[0]?.userData.prop ?? '')) continue;
      const off = Math.abs(Math.hypot(o.position.x - x, o.position.z - z) - ring) - 0.6, reach = 2.7 * o.scale.x;
      if (off >= reach) continue;
      const k = Math.max(0.4, off / reach);
      o.scale.x *= k; o.scale.z *= k;
      o.userData.lopped = true;
    }
  }

  /** Clear the trees, rocks and bushes off a place that something big is about to stand on. */
  clearLand(x: number, z: number, r: number): void {
    const off = (p: THREE.Vector3) => Math.hypot(p.x - x, p.z - z) > r;
    for (const o of this.scenery) if (!off(o.position)) o.visible = false;
    for (const w of this.wilds) {
      const pos = w.geo.attributes.position as THREE.BufferAttribute;
      for (const q of w.parts) {
        if (Math.hypot(q.x - x, q.z - z) > r) continue;
        q.gone = true;
        q.full?.removeFromParent();
        for (let i = q.from; i < q.from + q.n; i++) pos.setXYZ(i, q.x, -50, q.z); // folded to nothing, out of sight
        pos.needsUpdate = true;
      }
    }
    this.trees = this.trees.filter(off);
    this.treeTops = this.treeTops.filter(off);
  }

  private ground: THREE.Mesh[] = [];
  /** The wild trees and bushes within `r` of (x, z): where each stands, how big, and whether it is a tree (finale.ts's camera keeps clear of them). */
  plantsNear(x: number, z: number, r: number): { x: number; y: number; z: number; s: number; sy: number; tree: boolean }[] {
    const out = [];
    for (const w of this.wilds) for (const p of w.parts) {
      if (!p.kind || !p.mat || p.gone || Math.hypot(p.x - x, p.z - z) > r) continue;
      const e = p.mat.elements;
      out.push({ x: p.x, y: e[13], z: p.z, s: Math.hypot(e[0], e[1], e[2]), sy: Math.hypot(e[4], e[5], e[6]), tree: TREES.test(p.kind) });
    }
    return out;
  }
  /** One of the ground's tiles (a camera looking for a clear view ignores the ground). */
  isGround(o: THREE.Object3D): boolean { return this.ground.includes(o as THREE.Mesh); }

  /** The ground, in tiles so a camera only draws what it faces. Normals come from the height itself, so tiles meet unseen. */
  private *buildTerrain(): Generator<void> {
    tint();
    const mat = surface(new THREE.MeshLambertMaterial({ vertexColors: true }), 'ground');
    const T = 8, size = (WORLD_HALF * 2) / T, cells = 42, e = 0.6;
    const index = new THREE.PlaneGeometry(1, 1, cells, cells).index!;
    const n = new THREE.Vector3(), k = cells + 1;
    for (let tz = 0; tz < T; tz++) for (let tx = 0; tx < T; tx++) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(k * k * 3), nor = new Float32Array(k * k * 3);
      for (let j = 0, i = 0; j < k; j++) for (let l = 0; l < k; l++, i += 3) {
        const x = -WORLD_HALF + (tx + l / cells) * size, z = -WORLD_HALF + (tz + j / cells) * size;
        pos[i] = x; pos[i + 1] = heightAt(x, z); pos[i + 2] = z;
        n.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
        nor[i] = n.x; nor[i + 1] = n.y; nor[i + 2] = n.z;
      }
      geo.setIndex(index);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(k * k * 3), 3));
      geo.setAttribute('ground', new THREE.BufferAttribute(new Float32Array(k * k * 3), 3));
      const m = new THREE.Mesh(geo, mat);
      m.receiveShadow = true;
      this.ground.push(m);
      this.scene.add(m);
      yield;
    }
    yield* this.paintSteps();
  }

  /**
   * The walls of a pass. The ground's own walls are drawn with a point every 1.6 m and smear on a cliff, so the slot is
   * lined with rock faces of its own: finely cut, leaning back as they rise, and worked out from where they are in the
   * canyon only, so they are the same rock in every land. They stand clear of the floor you walk (World.resolve).
   */
  private buildPass(way: PassWay): void {
    const mat = surface(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'ground');
    // Shadows. The light's bias left a thin sunlit strip on the floor along the foot of the wall in shade, a pale ragged lip.
    // So only the side of a face turned from the sun casts (every face is wound to front the slot), a hand nearer
    // the sun than it is: that covers the strip, and the wall in sun cannot shade itself for it.
    mat.shadowSide = THREE.BackSide;
    const caster = passCaster();
    const H = 30, L = PASS.L, cut = 2.5;
    // Full height inside; low at the open mouth, where the ground's walls take over.
    const tall = (s: number) => H * (way === 'out' ? smoothstep(-2, 14, s) : smoothstep(L + 2, L - 14, s));
    const [s0, s1] = way === 'out' ? [0, L - cut] : [cut, L];
    const face = (cols: number, rows: number, at: (i: number, j: number, o: THREE.Vector3) => number, flip: boolean) => {
      const pos = new Float32Array(cols * rows * 3), col = new Float32Array(cols * rows * 3), kind = new Float32Array(cols * rows * 3);
      const o = new THREE.Vector3(), c = new THREE.Color();
      for (let j = 0, k = 0; j < rows; j++) for (let i = 0; i < cols; i++, k += 3) {
        const n = at(i, j, o);
        pos[k] = o.x; pos[k + 1] = o.y; pos[k + 2] = o.z;
        c.copy(PASS_CLIFF).multiplyScalar(0.8 + n * 0.32);
        col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
        kind[k + 1] = 1; // rock
      }
      const index: number[] = [];
      for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
        const a = j * cols + i;
        if (flip) index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1);
        else index.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
      }
      const geo = new THREE.BufferGeometry();
      geo.setIndex(index);
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('ground', new THREE.BufferAttribute(kind, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      m.customDepthMaterial = caster;
      this.scene.add(m);
    };
    /** How far the rock stands out of the wall at (u along, v up): ledges, bulges, a few deep cracks. Never into the slot. */
    const bulge = (u: number, v: number, seed: number) => {
      const n = vnoise(u * 0.45 + seed, v * 0.35) * 0.9 + vnoise(u * 0.12 + seed * 3, v * 0.1) * 1.8 + vnoise(u * 1.3, v * 1.1 + seed) * 0.25;
      return { out: n, n: n / 2.95 };
    };
    const rows = Math.ceil(H / 0.75) + 1, cols = Math.ceil((s1 - s0) / 0.5) + 1;
    for (const side of [-1, 1]) {
      face(cols, rows, (i, j, o) => {
        const s = s0 + ((s1 - s0) * i) / (cols - 1), top = tall(s), v = (top * j) / (rows - 1);
        const b = bulge(s, v, side * 17);
        const lat = side * (PASS.half + v * 0.15 + b.out);
        const q = passPoint(way, s, lat);
        o.set(q.x, passFloor({ way, s, lat: 0 }) + v - 0.3, q.z);
        return b.n;
      }, side > 0); // along s, then up: that fronts +x, away from the slot on the east side
    }
    // The shut end, across the slot.
    const end = way === 'out' ? L - cut : cut, dir = way === 'out' ? 1 : -1, w = PASS.half + 2, across = Math.ceil((2 * w) / 0.5) + 1;
    face(across, rows, (i, j, o) => {
      const lat = -w + (2 * w * i) / (across - 1), v = (H * j) / (rows - 1), b = bulge(lat + 300, v, 41);
      const s = end + dir * (b.out + v * 0.12);
      const q = passPoint(way, s, lat);
      o.set(q.x, passFloor({ way, s: end, lat: 0 }) + v - 0.3, q.z);
      return b.n;
    }, way === 'in'); // across, then up: that fronts +z, toward the slot only in the way on
  }

  private paintGround(): void { for (const _ of this.paintSteps()) { /* all at once */ } }

  private *paintSteps(): Generator<void> {
    const c = new THREE.Color(), kind = new THREE.Vector3();
    for (const g of this.ground) {
      const { position: pos, color: col, ground } = g.geometry.attributes;
      for (let i = 0; i < pos.count; i++) {
        groundColor(pos.getX(i), pos.getZ(i), pos.getY(i), c, kind, this.parched);
        col.setXYZ(i, c.r, c.g, c.b);
        ground.setXYZ(i, kind.x, kind.y, kind.z);
      }
      col.needsUpdate = ground.needsUpdate = true;
      yield;
    }
    this.painted = this.parched;
  }

  /** Epoch IV's dry years: the green goes out of the ground (the grass, once planted, has to be told to regrow). */
  /** Epoch IV's dry years. Each world keeps its own: the next land is built while this one is still played. */
  parched = false;
  /** Whether the ground was last painted dry (null: not painted yet). */
  private painted: boolean | null = null;
  setDrought(on = true): void { this.parched = on; if (!this.replaying && this.painted !== on) this.paintGround(); }

  /** While the ages before a save are gone through again (Game.resuming), the dry years come and go: paint only how it ends. */
  replaying = false;
  replayed(): void { this.replaying = false; this.setDrought(this.parched); }

  /**
   * Where the elders sleep and you rest, behind the camp: the cave in the valley's hill, or the land's own house (Place.shelter).
   * Either way its way in is at the same spot (cavePos, a little south), so who goes in and out does not need to know which.
   */
  private buildShelter(): void {
    for (const k of [...(here.keep ?? []), ...(here.mounds ?? [])]) this.addSoft(k.x, k.z, k.r);
    const sh = here.shelter, c = this.cavePos;
    if (sh.kind === 'cave') {
      const mx = c.x, mz = c.z - 1.2, base = heightAt(mx, mz) - 0.3;
      const cave = M.makeCave(this.rng, (x, z) => heightAt(mx + x, mz + z) - base);
      this.place(cave, mx, mz, 0.3, true);
      for (let i = -3; i <= 3; i++) this.addCollider({ x: i * 1.3, z: c.z - 2, r: 1.2 });
      return;
    }
    // The door (+z) half a metre in front of where the cave's mouth was; the rest of the house behind it.
    const round = sh.kind === 'round', depth = round ? 4.4 : sh.kind === 'mud' ? 3.5 : 3.3, z = c.z + 0.6 - depth;
    const house = new THREE.Group();
    house.add(M.prop(sh.model!));
    this.place(house, c.x, z, round ? 0.25 : 0.1 + this.drop(c.x, z, 4.5), true);
    if (round) {
      // Round the wall, leaving the doorway; the doorway itself is shut too, but people sheltering step past it.
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        this.addCollider({ x: c.x + Math.sin(a) * 3.9, z: z + Math.cos(a) * 3.9, r: 0.95 });
      }
      this.addCollider({ x: c.x, z, r: 3.2 });
    } else {
      const w = sh.kind === 'mud' ? 4.6 : 4.3;
      for (let x = -w + 0.9; x <= w - 0.9 + 0.01; x += 1.2) for (let zz = -depth + 0.9; zz <= depth - 0.9 + 0.01; zz += 1.2) this.addCollider({ x: c.x + x, z: z + zz, r: 0.9 });
    }
  }

  /* ------------------------------------------------------------ rockfalls in the passes */

  /**
   * A pass that nobody is going through is choked with fallen rock, a little way in: you can see the canyon is there and
   * that it does not go anywhere now. The way on is cleared when the people move on; the way in comes down behind you once
   * you are out of it, and stays down (there is no going back).
   */
  private plugs: Partial<Record<PassWay, { s: number; root: THREE.Group }>> = {};
  /** Rocks still coming down: where they land, how fast they are falling, when they let go. */
  private falling: { o: THREE.Object3D; y: number; v: number; wait: number; spin: THREE.Vector3; done?: boolean }[] = [];
  /** Called as the first rocks hit the floor (Game shakes the camera and plays the sound). */
  onRockfall: ((at: THREE.Vector3) => void) | null = null;

  /** Where a pass is shut, as how far along it you can get: the way on short of the rocks, the way in only beyond them. */
  passShut(way: PassWay): number | null { return this.plugs[way]?.s ?? null; }

  /** Bring rock down across `way`; `fall`: watch it come down, rather than find it already there. */
  shutPass(way: PassWay, fall = false): void {
    if (this.plugs[way] || !hasWay(way)) return;
    const L = PASS.L, root = new THREE.Group();
    const rng = mulberry32((way === 'out' ? 61 : 62) + [...here.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 9973);
    // The near face of the pile, and which way the pile runs from it (away from the land you are in). The way in comes down
    // close to its mouth, so you see it fall.
    const face = way === 'out' ? 14 : L - 9, dir = way === 'out' ? 1 : -1, half = PASS.half + 0.6;
    // How high the heap already stands, in half-metre cells across and along it: each rock lies on what fell before it.
    const top = new Float32Array(24 * 20), cell = (along: number, lat: number) => Math.min(23, Math.max(0, Math.floor(along * 2))) * 20 + Math.min(19, Math.max(0, Math.floor((lat + half) * 2.5)));
    const rocks: [number, number, number][] = [];
    // A packed face of big blocks across the whole slot first, then the heap behind it, biggest at the bottom.
    for (let lat = -half; lat <= half + 0.01; lat += 1.1) rocks.push([rng() * 0.8, lat + (rng() - 0.5) * 0.3, 1.1 + rng() * 0.5]);
    for (let i = 0; i < 48; i++) rocks.push([0.6 + rng() ** 0.8 * 9, (rng() * 2 - 1) * half, 0.5 + rng() * 1.3]);
    rocks.sort((a, b) => b[2] - a[2]);
    for (const [along, lat, size] of rocks) {
      const s = face + dir * along, q = passPoint(way, s, lat), k = cell(along, lat);
      // Settled into what is under it, a little.
      const under = Math.max(top[k], top[Math.max(0, k - 1)], top[Math.min(top.length - 1, k + 1)]);
      if (under > 5.2) continue; // as high as rock piles in a slot this wide
      const r = M.makeRock(rng, size, [0x857c70, 0x7a7268, 0x8f8576][rocks.length % 3]);
      const y = passFloor({ way, s, lat: 0 }) + under + size * 0.35;
      const lift = under + size * 0.9;
      for (const dk of [-21, -20, -19, -1, 0, 1, 19, 20, 21]) { const j = k + dk; if (j >= 0 && j < top.length) top[j] = Math.max(top[j], lift - (dk ? size * 0.35 : 0)); }
      r.position.set(q.x, y, q.z);
      root.add(r);
      if (fall) {
        r.position.y = y + 14 + rng() * 16;
        this.falling.push({ o: r, y, v: 0, wait: under * 0.25 + rng() * 0.8, spin: new THREE.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(5) });
      }
    }
    this.scene.add(root);
    this.plugs[way] = { s: face - dir * 0.9, root };
  }

  /** Clear the rock out of `way` (the years have passed; the young ones dug and levered a way through). */
  openPass(way: PassWay): void {
    const p = this.plugs[way];
    if (!p) return;
    p.root.removeFromParent();
    this.falling = this.falling.filter((f) => f.o.parent !== p.root);
    delete this.plugs[way];
  }

  private fallRocks(dt: number): void {
    if (!this.falling.length) return;
    let hit: THREE.Vector3 | null = null;
    for (const f of this.falling) {
      if ((f.wait -= dt) > 0) continue;
      f.v += 22 * dt;
      f.o.position.y -= f.v * dt;
      f.o.rotation.x += f.spin.x * dt; f.o.rotation.y += f.spin.y * dt; f.o.rotation.z += f.spin.z * dt;
      if (f.o.position.y <= f.y) {
        // Landed: a little bounce and settle, and a burst of dust off the floor.
        hit ??= f.o.position.clone();
        if (f.v > 6) { if (this.dust.length < 45) this.puff(f.o.position); f.v = -f.v * 0.18; f.o.position.y = f.y; continue; }
        f.o.position.y = f.y; f.done = true;
      }
    }
    this.falling = this.falling.filter((f) => !f.done);
    if (hit) this.onRockfall?.(hit);
  }

  /** Dust off the rockfall: soft clouds that billow up and out, then hang in the slot a long time and thin away. */
  private dust: { s: THREE.Sprite; t: number; life: number; v: THREE.Vector3 }[] = [];
  private puff(at: THREE.Vector3): void {
    for (let i = 0; i < 3; i++) {
      const m = new THREE.SpriteMaterial({ map: M.softDisc(), color: 0xb5a68a, transparent: true, opacity: 0, depthWrite: false, fog: true });
      const s = new THREE.Sprite(m);
      s.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 2, 0.5 + Math.random(), (Math.random() - 0.5) * 2));
      this.scene.add(s);
      this.dust.push({ s, t: 0, life: 7 + Math.random() * 5, v: new THREE.Vector3((Math.random() - 0.5) * 1.6, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 1.6) });
    }
  }
  private settleDust(dt: number): void {
    for (const d of this.dust) {
      d.t += dt;
      const k = d.t / d.life;
      d.s.position.addScaledVector(d.v, dt * (1 - k));
      d.s.scale.setScalar(2 + 9 * Math.sqrt(k));
      (d.s.material as THREE.SpriteMaterial).opacity = 0.55 * Math.min(1, d.t * 3) * (1 - k);
    }
    for (const d of this.dust.filter((d) => d.t >= d.life)) { d.s.removeFromParent(); d.s.material.dispose(); }
    this.dust = this.dust.filter((d) => d.t < d.life);
  }

  /** True when (x,z) is free for a new object of radius r. */
  private free(x: number, z: number, r: number, opts: { camp?: number; meadow?: number; flint?: number } = {}): boolean {
    if (Math.hypot(x, z) < (opts.camp ?? 13)) return false;
    if (Math.hypot(x, z - this.cavePos.z + 4) < 8) return false;
    if (Math.hypot(x - MEADOW.x, z - MEADOW.z) < (opts.meadow ?? 0)) return false;
    if (Math.hypot(x - FLINT_AREA.x, z - FLINT_AREA.z) < (opts.flint ?? 0)) return false;
    if (Math.hypot(x, z) > 92 || WET(x, z, r + 1.5)) return false;
    if (Math.hypot(x - ARRIVAL.x, z - ARRIVAL.z) < 13) return false;
    for (const k of [...(here.keep ?? []), ...(here.mounds ?? [])]) if (Math.hypot(x - k.x, z - k.z) < k.r + r) return false;
    for (const c of this.near(x, z, r + 9)) if (Math.hypot(c.x - x, c.z - z) < c.r + r + 0.6) return false;
    return true;
  }

  private scatter(): void {
    const rng = this.rng;
    const avoid = { meadow: 17, flint: 9 };

    // the land's wood (its plan), plus scattered trees
    const tryTree = (x: number, z: number) => {
      if (!this.free(x, z, 0.6, avoid)) return;
      const tree = M.makeTree(rng, treeKind);
      this.place(tree, x, z, 0, true);
      this.treeTops.push(new THREE.Vector3(x, new THREE.Box3().setFromObject(tree).max.y, z));
      this.addCollider({ x, z, r: 0.55, thin: true });
      this.trees.push(new THREE.Vector3(x, heightAt(x, z), z));
    };
    for (let i = 0; i < 260 && this.trees.length < 85; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 30;
      tryTree(FOREST.x + Math.cos(a) * r, FOREST.z + Math.sin(a) * r);
    }
    for (let i = 0; i < 160; i++) tryTree((rng() - 0.5) * 180, (rng() - 0.5) * 180);
    // a ring of trees shading the camp
    for (let i = 0; i < 14; i++) {
      const a = rng() * Math.PI * 2;
      tryTree(Math.cos(a) * (15 + rng() * 6), Math.sin(a) * (15 + rng() * 6));
    }

    for (let i = 0; i < 45; i++) {
      const x = (rng() - 0.5) * 170, z = (rng() - 0.5) * 170;
      const s = 0.5 + rng() * 1.3;
      if (!this.free(x, z, s, { meadow: 12 })) continue;
      this.place(M.makeRock(rng, s), x, z, s * 0.2, true);
      this.addCollider({ x, z, r: s * 0.9 });
    }
    for (let i = 0; i < 90; i++) {
      const x = (rng() - 0.5) * 170, z = (rng() - 0.5) * 170;
      if (Math.hypot(x, z) < 9 || WET(x, z, 2)) continue;
      this.place(M.makeBush(rng), x, z, 0.06 + this.drop(x, z, 0.7), true);
    }

    // Where they sleep in front of the cave: grass, until somebody learns to work a hide (layBeds).
    for (let i = 0; i < 4; i++) {
      const hide = M.makeBed(false, i);
      const x = -5 + i * 3.3, z = this.cavePos.z + 3.5 + (i % 2);
      hide.rotation.y = 1.57 + rng() - 0.5;
      this.place(hide, x, z);
      this.beds.push(hide);
    }

    // pickups
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2, r = 6 + rng() * 22;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x, z - this.cavePos.z) < 5 || Math.hypot(x, z - this.firePos.z) < 3) continue;
      this.addPickup('stick', M.makeStickPile(rng), x, z, 1);
    }
    for (let i = 0; i < 12; i++) {
      const a = rng() * Math.PI * 2, r = 3 + rng() * 11;
      this.addPickup('grass', M.makeGrassTuft(rng), MEADOW.x + Math.cos(a) * r, MEADOW.z + Math.sin(a) * r, 1);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rng() * 0.5, r = 2.5 + rng() * 4;
      const x = FLINT_AREA.x + Math.cos(a) * r, z = FLINT_AREA.z + Math.sin(a) * r;
      const f = M.makeFlintRock(rng);
      this.addPickup('flint', f.root, x, z, 2, f.shards);
      this.addCollider({ x, z, r: 0.7 });
    }
  }

  /**
   * Everything past the valley rim: pine and broadleaf forests, boulders, scrub, the grassland's tall grass
   * and standing stones. All instanced (a handful of draw calls for thousands of objects).
   */
  private *scatterWilds(): Generator<void> {
    const rng = mulberry32(1879);
    // Props are the light `_lo` Blender meshes (art/build_props.py); `col` multiplies their baked colours.
    type Inst = { geo: THREE.BufferGeometry; mats: THREE.Matrix4[]; cols: THREE.Color[] };
    const kinds: Record<string, Inst> = {};
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
    const put = (k: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, col: number, rot = 0) => {
      q.setFromEuler(e.set(0, rot, 0));
      const kind = (kinds[k] ??= { geo: M.propGeo(k), mats: [], cols: [] });
      kind.mats.push(new THREE.Matrix4().compose(v.set(x, y, z), q, sc.set(sx, sy, sz)));
      kind.cols.push(new THREE.Color(col));
    };
    /** A tree or bush: its wood, and the leaves on it. */
    const plant: typeof put = (k, ...at) => { put(k, ...at); put(k + '_leaf', ...at); };
    const VARY = [0xffffff, 0xe8f0e0, 0xf6f0d8, 0xdce8dc, 0xfff4e4, 0xd8e0d0];
    const vary = () => VARY[Math.floor(rng() * VARY.length)];
    const steppeD = (x: number, z: number) => Math.hypot(x - STEPPE.x, z - STEPPE.z);
    const lakeD = (x: number, z: number) => Math.hypot(x - LAKE.x, z - LAKE.z);
    const occupied: { x: number; z: number; r: number }[] = [];
    const clear = (x: number, z: number, r: number) => occupied.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r);

    let trees = 0;
    for (let i = 0; i < 9000 && trees < 1500; i++) {
      if (i % 300 === 299) yield;
      const a = rng() * Math.PI * 2, d = 92 + Math.sqrt(rng()) * 150;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(x) > WORLD_HALF - 4 || Math.abs(z) > WORLD_HALF - 4) continue;
      // Forests are patchy: dense where the noise is high, open elsewhere.
      const dense = vnoise(x * 0.018 + 40, z * 0.018);
      // Where a river runs, the groves stand along it.
      const bank = here.river && inRiver(x, z, 22) ? 0.35 : 0;
      if (rng() > (smoothstep(0.35, 0.75, dense) * 0.9 + 0.04) * here.thick + bank) continue;
      if (steppeD(x, z) < STEPPE.r + 8 || lakeD(x, z) < LAKE.r + 5 || WET(x, z, 2.5)) continue;
      if (inPass(x, z)) continue;
      const y = heightAt(x, z);
      if (y > 36) continue; // bare peaks
      if (!clear(x, z, 1.1)) continue;
      const s = 0.85 + rng() * 0.8, sy = s * (0.85 + rng() * 0.35), rot = rng() * 6;
      const pineChance = smoothstep(4, 18, y) * 0.6 + (dense > 0.6 ? 0.4 : 0.1);
      const pick = rng(), kind = here.id === 'valley' ? (pick < pineChance ? 'pine' : 'broad') : treeKind(pick);
      (kind === 'palm' ? put : plant)(`${kind}${Math.floor(rng() * 3)}_lo`, x, y - 0.05, z, s, sy, s, vary(), rot);
      occupied.push({ x, z, r: 0.6 });
      if (Math.hypot(x, z) < WORLD_R + 3) {
        this.addCollider({ x, z, r: 0.55 * s, thin: true });
        this.trees.push(new THREE.Vector3(x, y, z));
      }
      trees++;
    }

    yield;
    for (let i = 0; i < 500; i++) {
      const a = rng() * Math.PI * 2, d = 95 + rng() * 140;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (lakeD(x, z) < LAKE.r + 2 || WET(x, z, 3) || !clear(x, z, 2) || (here.river && i % 6) || inPass(x, z)) continue;
      const s = 0.5 + rng() * (heightAt(x, z) > 12 ? 3 : 1.6);
      const y = heightAt(x, z) - s * 0.2;
      put(`rock${i % 4}_lo`, x, y, z, s * (1 + rng() * 0.4), s * (0.55 + rng() * 0.3), s * (1 + rng() * 0.4), [0xaca69b, 0x9c968b, 0xb9b2a5][i % 3], rng() * 6);
      occupied.push({ x, z, r: s });
      if (Math.hypot(x, z) < WORLD_R + 3) this.addCollider({ x, z, r: s * 0.9 });
    }
    yield;
    // Scrub everywhere outside the valley.
    for (let i = 0; i < 900; i++) {
      const a = rng() * Math.PI * 2, d = 90 + rng() * 140;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (lakeD(x, z) < LAKE.r || WET(x, z, 1) || heightAt(x, z) > 30 || inPass(x, z)) continue;
      const r = 0.35 + rng() * 0.3;
      plant(`bush${i % 3}_lo`, x, heightAt(x, z) - 0.08 - this.drop(x, z, r * 1.6), z, r * 2.2, r * 1.9, r * 2.2, vary(), rng() * 6);
    }
    yield;
    // Tall grass on the steppe, and reeds along the lake shore.
    for (let i = 0; i < 1400; i++) {
      const a = rng() * Math.PI * 2, d = Math.sqrt(rng()) * (STEPPE.r + 12);
      const x = STEPPE.x + Math.cos(a) * d, z = STEPPE.z + Math.sin(a) * d;
      const s = 0.7 + rng() * 0.7;
      put(`grass${i % 2}_lo`, x, heightAt(x, z), z, s, s, s, [0xffffff, 0xeae2c8, 0xd8dcb0][i % 3], rng() * 6);
    }
    yield;
    const banks = here.river ? 700 : 0;
    for (let i = 0; i < (seaside() ? 0 : 260) + banks; i++) {
      const a = rng() * Math.PI * 2, d = LAKE.r - 2 + rng() * 4, along = (rng() - 0.5) * 380, side = i % 2 ? 1 : -1;
      const x = i < banks ? RIVER.x(along) + side * (RIVER.half - 1.5 + rng() * 4) : LAKE.x + Math.cos(a) * d;
      const z = i < banks ? along : LAKE.z + Math.sin(a) * d;
      if (i < banks && RIVER.fords.some((f) => Math.abs(z - f) < 6)) continue;
      const s = 1 + rng() * 0.8;
      put('reed_lo', x, Math.max(heightAt(x, z), WATER_Y - 0.6), z, s * 0.8, s * 1.2, s * 0.8, VARY[i % 3], rng() * 6);
    }

    yield;
    // Bake everything into one mesh per 80 m tile, so cameras and shadow maps cull whole tiles they can't see.
    // (One instanced mesh across the map can't be culled, and every shadow pass would draw all of it.)
    const TILE = 80;
    const tiles = new Map<string, { solid: THREE.BufferGeometry[]; leaves: THREE.BufferGeometry[]; grass: THREE.BufferGeometry[] }>();
    const p = new THREE.Vector3();
    let baked = 0;
    for (const [name, k] of Object.entries(kinds)) {
      const base = k.geo;
      const isGrass = /^(grass|reed)/.test(name);
      for (let i = 0; i < k.mats.length; i++) {
        if (++baked % 40 === 0) yield;
        const m = k.mats[i];
        p.setFromMatrixPosition(m);
        const key = `${Math.floor(p.x / TILE)},${Math.floor(p.z / TILE)}`;
        let t = tiles.get(key);
        if (!t) tiles.set(key, (t = { solid: [], leaves: [], grass: [] }));
        const g = base.clone().applyMatrix4(m);
        const col = g.attributes.color as THREE.BufferAttribute, c = k.cols[i];
        for (let j = 0; j < col.count; j++) col.setXYZ(j, col.getX(j) * c.r, col.getY(j) * c.g, col.getZ(j) * c.b);
        g.userData = { at: [p.x, p.z], ...(/^(pine|broad|palm|cypress|olive|bush)/.test(name) && { kind: name, mat: m, col: c }) }; // its own: a clone shares the original's
        (isGrass ? t.grass : name.endsWith('_leaf') ? t.leaves : t.solid).push(g);
      }
    }
    const mat = surface(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const leafMat = leafy(surface(new THREE.MeshLambertMaterial({ vertexColors: true }), 'leaves'));
    const grassMat = surface(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 'blade');
    for (const t of tiles.values()) {
      for (const [list, shadow, mt] of [[t.solid, true, mat], [t.leaves, true, leafMat], [t.grass, false, grassMat]] as const) {
        if (!list.length) continue;
        const merged = mergeGeometries(list);
        let from = 0, ix = 0;
        const parts = list.map((g): Wild => { const n = g.attributes.position.count, nx = g.index!.count, [x, z] = g.userData.at as [number, number], { kind, mat: at, col } = g.userData; from += n; ix += nx; return { x, z, from: from - n, n, ix: ix - nx, nx, kind, mat: at, col }; });
        merged.computeBoundingSphere(); // here, a tile at a time, not all at once on the land's first frame (nearWilds)
        this.wilds.push({ geo: merged, parts });
        list.forEach((g) => g.dispose());
        const m = new THREE.Mesh(merged, mt);
        // Far too many triangles to aim a ray at: a camera looking for a clear view asks plantsNear instead.
        m.userData.wild = true;
        m.castShadow = shadow;
        m.receiveShadow = true;
        this.scene.add(m);
        yield;
      }
    }


    // Standing stones on the grassland: something to walk toward.
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, x = STEPPE.x + 6 + Math.cos(a) * 7, z = STEPPE.z - 14 + Math.sin(a) * 7;
      const st = M.mesh(new THREE.BoxGeometry(1.1, 3.6 + rng() * 1.4, 0.7), 0x8c867c);
      st.rotation.set((rng() - 0.5) * 0.12, a, (rng() - 0.5) * 0.12);
      this.place(st, x, z, -1.6, true);
      this.addCollider({ x, z, r: 0.8 });
    }
    const toCamp = Math.atan2(-LAKE.z, -LAKE.x);
    // Sticks and flint out in the wilds too.
    for (let i = 0; i < 18; i++) {
      const a = rng() * Math.PI * 2, d = 96 + rng() * 80;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (!this.isClear(x, z, 1) || lakeD(x, z) < LAKE.r + 2 || WET(x, z, 2) || inPass(x, z)) continue;
      this.addPickup('stick', M.makeStickPile(rng), x, z, 2);
    }
    for (let i = 0; i < 4; i++) {
      const a = toCamp + (0.9 + i * 1.3) * ARC, x = LAKE.x + Math.cos(a) * (LAKE.r + 5), z = LAKE.z + Math.sin(a) * (LAKE.r + 5);
      const f = M.makeFlintRock(rng);
      this.addPickup('flint', f.root, x, z, 3, f.shards);
      this.addCollider({ x, z, r: 0.7 });
    }
  }

  private buildLake(): void { this.water = new Lake(this.scene); }
  /** What the graphics card keeps for this land beyond its meshes (Game.dispose frees those). */
  dispose(): void { this.water.dispose(); }

  /** 0..1: how much of the lake is iced over (the time skip's glacials). */
  setFrozen(f: number): void { this.water.frozen.value = f; }

  /** Epoch II: wild grain around the meadow's edge and clay by the flint rocks. */
  addHarvestPickups(): void {
    const rng = this.rng;
    let n = 0;
    for (let i = 0; i < 80 && n < 12; i++) {
      const a = rng() * Math.PI * 2, r = 13 + rng() * 6;
      const x = this.meadow.x + Math.cos(a) * r, z = this.meadow.z + Math.sin(a) * r;
      if (!this.isClear(x, z, 1)) continue;
      this.addPickup('grain', M.makeWildGrain(rng), x, z, 2);
      n++;
    }
    n = 0;
    for (let i = 0; i < 60 && n < 5; i++) {
      const a = rng() * Math.PI * 2, r = 5.5 + rng() * 3;
      const x = this.flintArea.x + Math.cos(a) * r, z = this.flintArea.z + Math.sin(a) * r;
      if (!this.isClear(x, z, 0.8)) continue;
      this.addPickup('clay', M.makeClayLump(rng), x, z, 2);
      n++;
    }
  }

  /** Epoch III: green-streaked copper ore in the rocks where the land's plan has it. */
  addOrePickups(): void {
    if (this.pickups.some((p) => p.kind === 'ore')) return;
    const rng = this.rng;
    let n = 0;
    for (let i = 0; i < 80 && n < 6; i++) {
      const a = rng() * Math.PI * 2, r = 2 + rng() * 6;
      const x = this.oreArea.x + Math.cos(a) * r, z = this.oreArea.z + Math.sin(a) * r;
      if (!this.isClear(x, z, 1.1)) continue;
      const o = M.makeOreRock(rng);
      this.addPickup('ore', o.root, x, z, 2, o.shards);
      this.addCollider({ x, z, r: 0.75 });
      n++;
    }
  }

  /** Epoch IV: cakes of rust-red bog ore in the mud along the lake's near shore, either side of where boats can land. */
  addBogIronPickups(): void {
    if (this.pickups.some((p) => p.kind === 'bogiron')) return;
    const rng = this.rng, toCamp = Math.atan2(-LAKE.z, -LAKE.x);
    let n = 0;
    for (let i = 0; i < 120 && n < 8; i++) {
      const a = toCamp + (i % 2 ? 1 : -1) * (0.65 + rng() * 0.7) * ARC, r = LAKE.r + 1 + rng() * 4;
      const x = LAKE.x + Math.cos(a) * r, z = LAKE.z + Math.sin(a) * r;
      if (!this.isClear(x, z, 1) || this.pickups.some((p) => Math.hypot(p.pos.x - x, p.pos.z - z) < 2.5)) continue;
      this.addPickup('bogiron', M.makeBogIron(rng), x, z, 2);
      n++;
    }
  }

  /** True when (x,z) is on open meadow ground, fit for a field. */
  fieldOk(x: number, z: number, r: number): boolean {
    if (Math.hypot(x - this.meadow.x, z - this.meadow.z) > 15) return false;
    for (const p of this.pickups) if (p.active && p.kind === 'grain' && Math.hypot(p.pos.x - x, p.pos.z - z) < r) return false;
    return this.isClear(x, z, r);
  }

  private addPickup(kind: PickKind, obj: THREE.Object3D, x: number, z: number, uses: number, shards?: THREE.Object3D): void {
    this.place(obj, x, z);
    this.pickups.push({ kind, obj, shards, pos: obj.position.clone(), active: true, timer: 0, uses, maxUses: uses });
  }

  take(p: Pickup): void {
    p.uses--;
    if (p.uses > 0) return;
    p.active = false;
    p.timer = RESPAWN[p.kind];
    if (p.shards) p.shards.visible = false;
    else p.obj.visible = false;
  }

  update(dt: number): void {
    this.fallRocks(dt);
    if (this.dust.length) this.settleDust(dt);
    for (const p of this.pickups) {
      if (p.active) continue;
      p.timer -= dt;
      if (p.timer <= 0) {
        p.active = true;
        p.uses = p.maxUses;
        if (p.shards) p.shards.visible = true;
        else p.obj.visible = true;
      }
    }
  }

  resolve(p: THREE.Vector3, r: number): void {
    const push = (c: Collider) => {
      const dx = p.x - c.x, dz = p.z - c.z;
      const d = Math.hypot(dx, dz), min = c.r + r;
      if (d < min && d > 1e-4) {
        p.x += (dx / d) * (min - d);
        p.z += (dz / d) * (min - d);
      }
    };
    for (const c of this.near(p.x, p.z, 9)) push(c);
    if (this.fireCollider) push(this.fireCollider);
    if (this.fenced(p.x, p.z, r)) {
      const f = this.firePos, d = Math.hypot(p.x - f.x, p.z - f.z), want = this.fence!.r + (d < this.fence!.r ? -1 : 1) * (0.15 + r);
      p.x = f.x + ((p.x - f.x) * want) / d;
      p.z = f.z + ((p.z - f.z) * want) / d;
    }
    // Wade in up to the knees, no further.
    ashore(p);
    // In a pass: between its walls and short of its shut end, however far out from the camp that is.
    const pa = passAt(p.x, p.z);
    if (pa && Math.abs(pa.lat) < PASS.half + 4 && (pa.way === 'out' ? pa.s > 0.5 : pa.s < PASS.L - 0.5)) {
      const side = PASS.half - r, lat = Math.max(-side, Math.min(side, pa.lat)), shut = this.passShut(pa.way);
      const s = pa.way === 'out' ? Math.min(pa.s, (shut ?? PASS.L - 2.5) - r) : Math.max(pa.s, (shut ?? 2.5) + r);
      const q = passPoint(pa.way, s, lat);
      p.x = q.x; p.z = q.z;
      return;
    }
    const d = Math.hypot(p.x, p.z);
    if (d > WORLD_R) {
      p.x *= WORLD_R / d;
      p.z *= WORLD_R / d;
    }
  }

  /** True when (x,z) is inside a tree, rock, hut or the cave mouth, so the camera should stop short of it. */
  blocksView(x: number, z: number): boolean {
    const pa = passAt(x, z);
    if (pa && passOwn(pa) > 0.5 && (Math.abs(pa.lat) > PASS.half - 0.1 || (pa.way === 'out' ? pa.s > PASS.L - 2.6 : pa.s < 2.6))) return true; // the canyon's walls
    const shut = pa && this.passShut(pa.way);
    if (pa && shut !== null && Math.abs(pa.lat) < PASS.half + 1 && (pa.way === 'out' ? pa.s > shut : pa.s < shut)) return true; // the rockfall in it
    for (const c of this.near(x, z, 9)) if (!c.thin && Math.hypot(c.x - x, c.z - z) < c.r * 0.85) return true;
    return false;
  }

  /** True when a tree, rock or wall stands within `r` of (x, z) (its own size added). Water and soft ground do not count. */
  anyWithin(x: number, z: number, r: number): boolean {
    for (const c of this.near(x, z, r + 9)) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return true;
    return false;
  }

  /** True when nothing solid sits within r of (x,z). Used to place huts and walls. */
  isClear(x: number, z: number, r: number): boolean {
    if (Math.hypot(x, z) > WORLD_R - 4 || WET(x, z, r + 1)) return false;
    if (Math.hypot(x - this.cavePos.x, z - this.cavePos.z) < 7 + r) return false;
    for (const c of this.near(x, z, r + 9)) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
    for (const c of this.soft) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
    if (this.fireCollider && Math.hypot(this.fireCollider.x - x, this.fireCollider.z - z) < 4 + r) return false;
    return true;
  }

  block(x: number, z: number, r: number): void {
    this.addCollider({ x, z, r });
    this.onGroundTaken?.(x, z, r);
  }

  /** Take away what `block` put at exactly (x, z): a way through burnt, cut or levered open (finds.ts, gates). */
  unblock(x: number, z: number): void {
    const list = this.grid.get(this.cell(x, z)), c = list?.find((o) => o.x === x && o.z === z);
    if (!c) return;
    list!.splice(list!.indexOf(c), 1);
    this.colliders.splice(this.colliders.indexOf(c), 1);
    this.nav.clear(x, z, c.r);
    // Clearing took the neighbours' cells with it: mark them again.
    for (const o of this.colliders) if (Math.hypot(o.x - x, o.z - z) < c.r + o.r + 2) this.nav.block(o.x, o.z, o.r);
    this.onGroundTaken?.(x, z, c.r);
  }

  /** Ground you can walk across (a field, a road) that new buildings and the grass must still avoid. */
  addSoft(x: number, z: number, r: number): void {
    this.soft.push({ x, z, r });
    this.onGroundTaken?.(x, z, r);
  }

  /** Give back ground taken with addSoft. */
  removeSoft(x: number, z: number): void {
    const i = this.soft.findIndex((c) => c.x === x && c.z === z);
    if (i < 0) return;
    const [c] = this.soft.splice(i, 1);
    this.onGroundTaken?.(x, z, c.r); // the grass looks again, and grows back
  }

  /** True when grass can grow at (x, z): nothing solid, no field or road, not the cave mouth or a pickup. */
  grassOk(x: number, z: number): boolean {
    if (inPass(x, z)) return false;
    if (Math.hypot(x - this.cavePos.x, z - this.cavePos.z) < 6) return false;
    for (const c of this.near(x, z, 4)) if (Math.hypot(c.x - x, c.z - z) < c.r + 0.15) return false;
    for (const c of this.soft) if (Math.hypot(c.x - x, c.z - z) < c.r + 0.2) return false;
    for (const p of this.pickups) if (Math.abs(p.pos.x - x) < 1 && Math.abs(p.pos.z - z) < 1 && Math.hypot(p.pos.x - x, p.pos.z - z) < 0.9) return false;
    return true;
  }

  /** Permanently remove pickups that something was built on top of. */
  clearPickups(x: number, z: number, r: number): void {
    for (const p of this.pickups) {
      if (Math.hypot(p.pos.x - x, p.pos.z - z) > r) continue;
      p.active = false;
      p.timer = Infinity;
      p.obj.visible = false;
    }
  }

  nearestTree(p: THREE.Vector3): THREE.Vector3 {
    let best = this.trees[0], bd = Infinity;
    for (const t of this.trees) {
      const d = t.distanceToSquared(p);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
}
