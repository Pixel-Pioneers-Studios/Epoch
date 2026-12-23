/**
 * Birds (models: art/build_birds.py). Flocks of sparrows and crows in the valley and out on the grassland, gulls and
 * herons on the lake, and now and then a wedge of cranes going over.
 *
 * A flock feeds on the ground, perches in the treetops, wheels over the water or roosts for the night, and moves
 * between them together. Anything that comes too close (you, less so if you crouch; a predator; people or deer at a
 * run) puts it up: the nearest bird first, the rest a beat behind it. Crows find the dead.
 *
 * Every species is two instanced meshes, standing and flying, so all of them together cost eight draw calls. Wings
 * and pecking bodies are bent in the vertex shader from three numbers per bird.
 */
import * as THREE from 'three';
import { propGeo } from './models';
import { heightAt, smoothstep, ARC, BAY, LAKE, MEADOW, STEPPE, WATER_Y, WORLD_R } from './noise';
import type { World } from './world';

const TAU = Math.PI * 2;

export type Species = 'crow' | 'gull' | 'sparrow' | 'heron';
interface Spec {
  /** Wing joints, metres from the midline (see build_birds.py), and the height of the hips. */
  shoulder: number; wrist: number; hip: number;
  size: number; max: number;
  /** Flying speed, wingbeats a second, and how far each beat swings. */
  speed: number; beat: number; amp: number;
  /** How much of the time the wings are held still when not climbing. */
  glide: number;
  /** How close you can walk before it goes up. */
  shy: number;
}
const SPECIES: Record<Species, Spec> = {
  sparrow: { shoulder: 0.038, wrist: 0.1, hip: 0.045, size: 1.15, max: 20, speed: 9, beat: 11, amp: 0.95, glide: 0.35, shy: 5.5 },
  crow: { shoulder: 0.08, wrist: 0.28, hip: 0.15, size: 1.1, max: 9, speed: 8.5, beat: 3.6, amp: 0.75, glide: 0.2, shy: 8 },
  gull: { shoulder: 0.083, wrist: 0.32, hip: 0.16, size: 1.15, max: 11, speed: 8.5, beat: 2.7, amp: 0.6, glide: 0.75, shy: 9 },
  heron: { shoulder: 0.09, wrist: 0.42, hip: 0.52, size: 1.15, max: 12, speed: 8, beat: 1.9, amp: 0.6, glide: 0.15, shy: 13 },
};
/** How far a feeding bird has to tip forward for its beak to touch the ground. */
const PECK = 1.1;

type Rest = 'ground' | 'perch' | 'water' | 'wade';
interface Bird {
  pos: THREE.Vector3; face: number; pitch: number; roll: number;
  mode: 'sit' | 'fly' | 'soar' | 'cruise';
  /** Seconds before it takes off (the flock does not go as one block). */
  delay: number;
  p0: THREE.Vector3; p1: THREE.Vector3; p2: THREE.Vector3; p3: THREE.Vector3;
  u: number; dur: number;
  /** What it does when it gets there. */
  then: Rest | 'soar' | 'gone';
  rest: Rest;
  beat: number; amp: number; up: number; hand: number; fold: number; glideT: number;
  peck: number; peckT: number; pecks: number; wait: number;
  hop: number; from: THREE.Vector3; to: THREE.Vector3;
  /** Its place on the circle while it wheels: angle, radius, height. */
  a: number; r: number; h: number;
}
interface Flock {
  sp: Species; birds: Bird[]; state: 'feed' | 'perch' | 'soar' | 'roost' | 'cruise'; t: number;
  at: THREE.Vector3;
  /** Where it lives, and how far it strays. */
  home: THREE.Vector3; range: number;
  /** Seconds it will not be frightened off what it came for. */
  bold: number;
  cooldown: number;
  /** Seconds since a fright in which the stragglers are still getting away: no new one until then. */
  fright: number;
}

export interface BirdCtx {
  /** You, outdoors and on your feet (null: nobody to be afraid of). */
  you: THREE.Vector3 | null;
  /** 1 walking, more at a run, less crouched. */
  noise: number;
  /** Predators on the prowl, people and deer at a run, ships coming in. */
  threats: THREE.Vector3[];
  /** Carcasses. */
  carrion: THREE.Vector3[];
  /** Standing ripe grain. */
  grain: THREE.Vector3[];
  night: boolean;
  /** Deep in an ice age: they have all gone south. */
  away: boolean;
  /** Somewhere no bird will stay (Sovereign, sovereignform.ts): they leave it and will not come down in it. */
  quiet?: { at: THREE.Vector3; r: number } | null;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _s = new THREE.Vector3(), _v = new THREE.Vector3();
/** What a bird would touch going down: the lake's surface over the lake, the ground everywhere else. */
const surface = (x: number, z: number) => Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4 ? Math.max(heightAt(x, z), WATER_Y - 0.15) : heightAt(x, z);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Lambert with the bird's joints in the vertex shader: `aBird` is (shoulder, hand, fold) in flight, (tip, -, -) standing. */
function birdMat(sp: Spec, fly: boolean): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uJoint = { value: new THREE.Vector3(sp.shoulder, sp.wrist, sp.hip) };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aBird;\nuniform vec3 uJoint;')
      .replace('#include <beginnormal_vertex>', fly
        ? `#include <beginnormal_vertex>
          float bSide = sign(position.x), bX = abs(position.x);
          float bOn = step(uJoint.x, bX);
          float bBend = bOn * (aBird.x + aBird.y * step(uJoint.y, bX)) * bSide;
          { float c = cos(bBend), s = sin(bBend); objectNormal.xy = vec2(c * objectNormal.x - s * objectNormal.y, s * objectNormal.x + c * objectNormal.y); }`
        : `#include <beginnormal_vertex>
          float bTip = aBird.x * smoothstep(uJoint.z * 0.85, uJoint.z * 1.1, position.y);
          { float c = cos(bTip), s = sin(bTip); objectNormal.yz = vec2(c * objectNormal.y - s * objectNormal.z, s * objectNormal.y + c * objectNormal.z); }`)
      .replace('#include <begin_vertex>', fly
        ? `#include <begin_vertex>
          if (bOn > 0.5) {
            float d = (bX - uJoint.x) * mix(1.0, 0.25, aBird.z), w = (uJoint.y - uJoint.x) * mix(1.0, 0.25, aBird.z);
            float d1 = min(d, w), d2 = max(d - w, 0.0), a = aBird.x, b = aBird.x + aBird.y;
            transformed.x = bSide * (uJoint.x + d1 * cos(a) + d2 * cos(b));
            transformed.y += d1 * sin(a) + d2 * sin(b);
            transformed.z -= aBird.z * bX * 0.45;
          }`
        : `#include <begin_vertex>
          { float c = cos(bTip), s = sin(bTip), y = transformed.y - uJoint.z; transformed.y = uJoint.z + c * y - s * transformed.z; transformed.z = s * y + c * transformed.z; }`);
  };
  m.customProgramCacheKey = () => `bird${fly ? 'F' : 'S'}`;
  return m;
}

interface Pool { mesh: THREE.InstancedMesh; joint: THREE.InstancedBufferAttribute }

export class Birds {
  flocks: Flock[] = [];
  private pools = {} as Record<Species, { sit: Pool; fly: Pool }>;
  private craneT = rand(25, 60);
  private t = 0;
  private quiet: { at: THREE.Vector3; r: number } | null = null;

  /** Told when a flock takes fright: where, and whether they are big birds. */
  onFlush: ((at: THREE.Vector3, big: boolean) => void) | null = null;

  constructor(parent: THREE.Object3D, private world: World) {
    for (const name of Object.keys(SPECIES) as Species[]) {
      const sp = SPECIES[name];
      const pool = (fly: boolean): Pool => {
        const geo = propGeo(`${name}_${fly ? 'fly' : 'sit'}`).clone();
        const joint = new THREE.InstancedBufferAttribute(new Float32Array(sp.max * 3), 3);
        joint.setUsage(THREE.DynamicDrawUsage);
        geo.setAttribute('aBird', joint);
        const mesh = new THREE.InstancedMesh(geo, birdMat(sp, fly), sp.max);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.castShadow = true;
        mesh.frustumCulled = false; // a flock is spread over the whole valley
        mesh.count = 0;
        parent.add(mesh);
        return { mesh, joint };
      };
      this.pools[name] = { sit: pool(false), fly: pool(true) };
    }
    const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);
    const lake = v(BAY.x, BAY.z);
    this.addFlock('sparrow', 10, v(MEADOW.x * 0.6, MEADOW.z * 0.6), 34);
    this.addFlock('sparrow', 9, v(STEPPE.x, STEPPE.z), STEPPE.r);
    this.addFlock('crow', 7, v(-4, 4), 46);
    this.addFlock('gull', 9, lake, BAY.r);
    this.addFlock('heron', 1, lake, BAY.r);
    this.addFlock('heron', 1, lake, BAY.r);
  }

  private addFlock(sp: Species, n: number, home: THREE.Vector3, range: number): void {
    const f: Flock = { sp, birds: [], state: 'feed', t: rand(10, 25), at: new THREE.Vector3(), home, range, bold: 0, cooldown: 0, fright: 0 };
    const spots = this.settle(f, sp === 'sparrow' && n > 9 ? 'feed' : this.pickState(f, false), null);
    for (let i = 0; i < n; i++) {
      const b = this.makeBird();
      this.put(b, spots[i % spots.length]);
      f.birds.push(b);
    }
    this.flocks.push(f);
  }

  private makeBird(): Bird {
    const v = () => new THREE.Vector3();
    return {
      pos: v(), face: Math.random() * TAU, pitch: 0, roll: 0, mode: 'sit', delay: 0, p0: v(), p1: v(), p2: v(), p3: v(), u: 0, dur: 1, then: 'ground', rest: 'ground',
      beat: Math.random() * TAU, amp: 0, up: 0, hand: 0, fold: 0, glideT: 0, peck: 0, peckT: 0, pecks: 0, wait: rand(0, 3), hop: 0, from: v(), to: v(), a: 0, r: 10, h: 12,
    };
  }

  private put(b: Bird, s: { p: THREE.Vector3; rest: Rest }): void {
    b.pos.copy(s.p); b.rest = s.rest; b.mode = 'sit'; b.pitch = b.roll = 0; b.hop = 0;
  }

  /* ------------------------------------------------------------ where they go */

  private pickState(f: Flock, night: boolean): Flock['state'] {
    if (night) return 'roost';
    if (f.sp === 'gull') return Math.random() < 0.55 ? 'soar' : 'feed';
    if (f.sp === 'heron') return 'feed';
    if (f.sp === 'crow') return Math.random() < 0.15 ? 'soar' : Math.random() < 0.5 ? 'perch' : 'feed';
    return Math.random() < 0.4 ? 'perch' : 'feed';
  }

  /** Choose a place for a flock to do `state`, away from `from`, and a spot there for each bird. */
  private settle(f: Flock, state: Flock['state'], ctx: BirdCtx | null, from: THREE.Vector3 | null = null): { p: THREE.Vector3; rest: Rest }[] {
    const w = this.world, n = Math.max(f.birds.length, 12);
    f.state = state;
    f.t = state === 'soar' ? rand(18, 35) : state === 'perch' ? rand(12, 30) : f.sp === 'heron' ? rand(50, 110) : rand(22, 50);
    const q = ctx?.quiet;
    const ok = (x: number, z: number) => (!from || Math.hypot(x - from.x, z - from.z) > 22) && (!q || Math.hypot(x - q.at.x, z - q.at.z) > q.r + 6);
    const near = (x: number, z: number) => !!ctx?.you && Math.hypot(x - ctx.you.x, z - ctx.you.z) < SPECIES[f.sp].shy * 1.8;
    const out: { p: THREE.Vector3; rest: Rest }[] = [];
    if (f.sp === 'gull' || f.sp === 'heron') {
      // Along the shore: gulls on the sand or bobbing just off it, herons up to the knee.
      let a = 0;
      for (let i = 0; i < 14; i++) {
        a = Math.atan2(-LAKE.z, -LAKE.x) + (Math.random() - 0.5) * TAU * ARC; // round the lake, or along the near beach of a sea
        const x = LAKE.x + Math.cos(a) * LAKE.r, z = LAKE.z + Math.sin(a) * LAKE.r;
        if (ok(x, z) && !near(x, z)) break;
      }
      f.at.set(LAKE.x + Math.cos(a) * LAKE.r, WATER_Y, LAKE.z + Math.sin(a) * LAKE.r);
      const float = f.sp === 'gull' && Math.random() < 0.4;
      for (let i = 0; i < n; i++) {
        const b = a + (f.sp === 'heron' ? 0 : rand(-0.16, 0.16) * ARC), r = f.sp === 'heron' ? LAKE.r - 1 : float ? LAKE.r - rand(5, 10) : LAKE.r + rand(2, 5.5);
        const x = LAKE.x + Math.cos(b) * r, z = LAKE.z + Math.sin(b) * r;
        out.push({ p: new THREE.Vector3(x, float ? WATER_Y - 0.15 : heightAt(x, z), z), rest: float ? 'water' : f.sp === 'heron' ? 'wade' : 'ground' });
      }
      return out;
    }
    const trees = w.treeTops;
    if ((state === 'perch' || state === 'roost') && trees.length) {
      // A few neighbouring treetops, with the flock shared between them.
      const reach = f.home.distanceTo(_v.set(0, 0, 0)) > 90 ? 1e9 : f.range + 14;
      const pool = trees.filter((t) => Math.hypot(t.x - f.home.x, t.z - f.home.z) < reach && ok(t.x, t.z) && !near(t.x, t.z));
      const list = pool.length ? pool : trees;
      const c = reach > 1e8 ? list.reduce((a, b) => (Math.hypot(b.x - f.home.x, b.z - f.home.z) < Math.hypot(a.x - f.home.x, a.z - f.home.z) ? b : a)) : list[Math.floor(Math.random() * list.length)];
      f.at.copy(c);
      const some = [...trees].filter((t) => t === c || !q || Math.hypot(t.x - q.at.x, t.z - q.at.z) > q.r + 2).sort((a, b) => a.distanceToSquared(c) - b.distanceToSquared(c)).slice(0, Math.min(5, Math.ceil(n / 3)));
      for (let i = 0; i < n; i++) {
        const t = some[i % some.length], k = Math.floor(i / some.length), a = k * 2.4, r = k ? 0.22 + 0.1 * k : 0;
        out.push({ p: new THREE.Vector3(t.x + Math.cos(a) * r, t.y - 0.06 - r * 0.9, t.z + Math.sin(a) * r), rest: 'perch' });
      }
      return out;
    }
    // On the ground: at a carcass, in the ripe grain, or wherever there is open ground to pick over.
    const dead = f.sp === 'crow' ? ctx?.carrion.find((c) => ok(c.x, c.z) && !near(c.x, c.z)) : undefined;
    const crop = f.sp === 'sparrow' && ctx?.grain.length && Math.random() < 0.6 ? ctx.grain[Math.floor(Math.random() * ctx.grain.length)] : undefined;
    const want = dead ?? (crop && ok(crop.x, crop.z) && !near(crop.x, crop.z) && Math.hypot(crop.x - f.home.x, crop.z - f.home.z) < f.range * 1.6 ? crop : undefined);
    if (want) f.at.copy(want);
    else {
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * f.range;
        const x = f.home.x + Math.cos(a) * r, z = f.home.z + Math.sin(a) * r;
        f.at.set(x, 0, z);
        if (w.isClear(x, z, 1.6) && ok(x, z) && !near(x, z)) break;
      }
    }
    const spread = dead ? 1.3 : f.sp === 'crow' ? 3.6 : 2.2;
    for (let i = 0; i < n; i++) {
      let x = f.at.x, z = f.at.z;
      for (let k = 0; k < 8; k++) {
        const a = Math.random() * TAU, r = (dead ? 0.7 : 0.2) + Math.sqrt(Math.random()) * spread;
        x = f.at.x + Math.cos(a) * r; z = f.at.z + Math.sin(a) * r;
        if (dead || crop || w.isClear(x, z, 0.25)) break;
      }
      out.push({ p: new THREE.Vector3(x, heightAt(x, z), z), rest: 'ground' });
    }
    return out;
  }

  /** The whole flock up and over to what it does next. */
  private move(f: Flock, state: Flock['state'], ctx: BirdCtx | null, from: THREE.Vector3 | null = null): void {
    if (state === 'soar') {
      f.state = 'soar';
      f.t = rand(18, 35);
      const lake = f.sp === 'gull';
      f.at.set(f.home.x + rand(-8, 8), 0, f.home.z + rand(-8, 8));
      // Not circling over the quiet place: out past the edge of it.
      const q = ctx?.quiet, qd = q ? Math.hypot(f.at.x - q.at.x, f.at.z - q.at.z) : 1e9;
      if (q && qd < q.r + 18) f.at.set(q.at.x + ((f.at.x - q.at.x) / (qd || 1)) * (q.r + 18), 0, q.at.z + ((f.at.z - q.at.z) / (qd || 1)) * (q.r + 18));
      f.birds.forEach((b, i) => {
        b.r = (lake ? 11 : 7) + (i % 4) * 2.4 + Math.random() * 2;
        b.h = (lake ? WATER_Y + 8 : heightAt(f.at.x, f.at.z) + 15) + (i % 5) * 1.5;
        b.a = Math.atan2(b.pos.z - f.at.z, b.pos.x - f.at.x) + 0.9;
        this.fly(b, f.sp, this.circle(f, b, new THREE.Vector3()), 'soar', this.lag(b, from, i), new THREE.Vector3(-Math.sin(b.a), 0, Math.cos(b.a)));
      });
      return;
    }
    const spots = this.settle(f, state, ctx, from);
    f.birds.forEach((b, i) => this.fly(b, f.sp, spots[i % spots.length].p, spots[i % spots.length].rest, this.lag(b, from, i)));
  }

  /** Frightened, the nearest goes first and the rest follow within half a second; otherwise they leave in ones and twos. */
  private lag(b: Bird, from: THREE.Vector3 | null, i: number): number {
    return from ? Math.min(0.5, Math.max(0, (b.pos.distanceTo(from) - 4) * 0.05)) + Math.random() * 0.12 : i * 0.16 + Math.random() * 0.5;
  }

  private circle(f: Flock, b: Bird, out: THREE.Vector3): THREE.Vector3 {
    const x = f.at.x + Math.cos(b.a) * b.r, z = f.at.z + Math.sin(b.a) * b.r;
    // Over the hills behind the lake they ride up with the slope.
    return out.set(x, Math.max(b.h, heightAt(x, z) + 5) + Math.sin(b.a * 1.7 + b.r) * 0.8, z);
  }

  /** Off to `to` along a curve that climbs out, clears what is in between and comes down the last stretch. */
  private fly(b: Bird, sp: Species, to: THREE.Vector3, then: Bird['then'], delay: number, out?: THREE.Vector3): void {
    if (b.mode === 'soar' || b.mode === 'fly') delay = Math.min(delay, 0.3);
    b.delay = delay;
    b.p3.copy(to);
    b.then = then;
    // `p1` is set at take-off, from wherever it is by then; keep the arrival direction in p2 until that happens.
    b.p2.copy(out ?? _v.set(0, 0, 0));
    b.u = -1;
    b.dur = 1 / SPECIES[sp].speed;
  }

  private takeOff(b: Bird): void {
    const inAir = b.mode === 'fly' || b.mode === 'soar' || b.mode === 'cruise';
    if (b.mode === 'sit') b.fold = 1;
    b.p0.copy(b.pos);
    const d = b.p0.distanceTo(b.p3), dir = _v.copy(b.p3).sub(b.p0).setY(0).normalize();
    const top = Math.min(9, 1.2 + d * 0.22);
    const fx = Math.sin(b.face), fz = Math.cos(b.face);
    // Out the way it is already heading if it is flying; from a standstill, toward where it is going.
    b.p1.set(b.p0.x + (inAir ? fx : dir.x) * d * 0.3, b.p0.y + (inAir ? 0 : top), b.p0.z + (inAir ? fz : dir.z) * d * 0.3);
    if (b.then === 'soar') b.p2.multiplyScalar(-d * 0.3).add(b.p3);
    else b.p2.set(b.p3.x - dir.x * d * 0.3, b.p3.y + top * 0.8, b.p3.z - dir.z * d * 0.3);
    b.dur = Math.max(0.5, (d * 1.12 + top * 0.5) * b.dur);
    b.u = 0;
    b.mode = 'fly';
    b.hop = 0;
    b.wait = 0;
  }

  /* ------------------------------------------------------------ what happens to them */

  /** A flock comes down on seed left lying at `at` and cleans it up, whoever is standing there. */
  swoop(at: THREE.Vector3): void {
    if (this.quiet && Math.hypot(at.x - this.quiet.at.x, at.z - this.quiet.at.z) < this.quiet.r) return;
    for (const sp of ['crow', 'sparrow'] as const) {
      const f = this.flocks.filter((x) => x.sp === sp).sort((a, b) => a.birds[0].pos.distanceTo(at) - b.birds[0].pos.distanceTo(at))[0];
      if (f) this.descend(f, at);
    }
  }

  private descend(f: Flock, at: THREE.Vector3): void {
    f.state = 'feed'; f.t = 4.2; f.bold = 4; f.at.copy(at);
    const a0 = Math.random() * TAU;
    f.birds.forEach((b, i) => {
      // They were in the nearest trees all along: bring them to the edge of it if they were somewhere else.
      if (b.pos.distanceTo(at) > 26) { b.pos.set(at.x + Math.cos(a0) * 15 + rand(-2, 2), at.y + rand(6, 8), at.z + Math.sin(a0) * 15 + rand(-2, 2)); b.mode = 'fly'; b.face = a0 + Math.PI; }
      const a = Math.random() * TAU, r = 0.2 + Math.random() * 1.3, x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
      this.fly(b, f.sp, new THREE.Vector3(x, heightAt(x, z), z), 'ground', i * 0.05);
      b.dur *= 0.8;
    });
  }

  private danger(f: Flock, ctx: BirdCtx, near: { d: number }): THREE.Vector3 | null {
    const shy = SPECIES[f.sp].shy;
    let hit: THREE.Vector3 | null = null;
    near.d = 99;
    const test = (p: THREE.Vector3, r: number) => {
      for (const b of f.birds) {
        if (b.mode !== 'sit') continue;
        const d = Math.hypot(b.pos.x - p.x, b.pos.z - p.z) + Math.max(0, b.pos.y - p.y - 2.5) * 1.6; // safe enough up a tree
        near.d = Math.min(near.d, d / r);
        if (d < r) hit ??= p;
      }
    };
    if (ctx.you) test(ctx.you, shy * ctx.noise);
    for (const p of ctx.threats) test(p, shy * 1.1);
    return hit;
  }

  /** A wedge of cranes, high up and going somewhere else. */
  private cranes(c: THREE.Vector3): void {
    const a = Math.random() * TAU, off = rand(-25, 25);
    const f: Flock = { sp: 'heron', birds: [], state: 'cruise', t: 40, at: new THREE.Vector3(Math.sin(a), 0, Math.cos(a)), home: new THREE.Vector3(), range: 0, bold: 0, cooldown: 0, fright: 0 };
    const side = new THREE.Vector3(f.at.z, 0, -f.at.x);
    const lead = new THREE.Vector3(c.x, 0, c.z).addScaledVector(f.at, -235).addScaledVector(side, off);
    lead.y = Math.max(44, heightAt(lead.x, lead.z) + 20);
    for (let i = 0; i < 9; i++) {
      const b = this.makeBird(), k = Math.ceil(i / 2), s = i % 2 ? 1 : -1;
      b.mode = 'cruise';
      b.pos.copy(lead).addScaledVector(f.at, -k * 2.5).addScaledVector(side, s * k * 2.3);
      b.face = a; b.beat = -k * 0.5; b.amp = 0.5;
      f.birds.push(b);
    }
    this.flocks.push(f);
  }

  /* ------------------------------------------------------------ every frame */

  update(dt: number, ctx: BirdCtx, cam: THREE.Vector3): void {
    this.t += dt;
    if (!ctx.night && !ctx.away && ctx.you && (this.craneT -= dt) <= 0) {
      this.craneT = rand(110, 220);
      this.cranes(ctx.you);
    }
    const near = { d: 99 }, q = this.quiet = ctx.quiet ?? null;
    for (let i = this.flocks.length - 1; i >= 0; i--) {
      const f = this.flocks[i];
      if (f.state === 'cruise') {
        if ((f.t -= dt) <= 0) { this.flocks.splice(i, 1); continue; }
        // High enough to clear the mountains on the way in and out, all of them together.
        const l = f.birds[0].pos;
        let need = 44;
        // Every bird in the wedge, not only the first; and far enough ahead to be over a steep one at the rate they climb.
        for (const b of f.birds) for (let d = 0; d <= 120; d += 15) need = Math.max(need, heightAt(b.pos.x + f.at.x * d, b.pos.z + f.at.z * d) + 13 - Math.max(0, d - 30) * 0.25);
        const want = need - l.y, rise = Math.max(-2.2, Math.min(3.5, want * 0.5)) * dt;
        for (const b of f.birds) {
          b.pos.addScaledVector(f.at, 12 * dt);
          b.pos.y += rise;
          b.beat += dt * 1.5 * TAU;
          b.up = 0.08 + 0.42 * Math.sin(b.beat); b.hand = 0.3 * Math.sin(b.beat - 1); b.fold = 0;
        }
        continue;
      }
      f.bold -= dt; f.cooldown -= dt; f.fright -= dt;
      const scare = this.danger(f, ctx, near);
      // Near him they go, all of them, however bold, and quietly: no alarm calls, only wings.
      const shun = q && f.fright <= 0 && (Math.hypot(f.at.x - q.at.x, f.at.z - q.at.z) < q.r || f.birds.some((b) => b.mode === 'sit' && Math.hypot(b.pos.x - q.at.x, b.pos.z - q.at.z) < q.r));
      if (shun) {
        f.fright = 1.2; f.bold = 0;
        if (f.birds.some((b) => b.mode === 'sit')) this.onFlush?.(f.birds[0].pos, f.sp !== 'sparrow');
        this.move(f, ctx.night ? 'roost' : f.sp === 'gull' ? 'soar' : f.sp === 'heron' ? 'feed' : Math.random() < 0.65 ? 'perch' : 'feed', ctx, q.at);
        if (ctx.night) f.t = 1e9;
        f.cooldown = 2;
      } else if (scare && f.bold <= 0 && f.fright <= 0) {
        f.fright = 1.2;
        this.onFlush?.(f.birds[0].pos, f.sp !== 'sparrow');
        this.move(f, ctx.night ? 'roost' : f.sp === 'gull' ? 'soar' : f.sp === 'heron' ? 'feed' : Math.random() < 0.65 ? 'perch' : 'feed', ctx, scare);
        if (ctx.night) f.t = 1e9;
        f.cooldown = 2;
      } else if (ctx.night !== (f.state === 'roost') && f.cooldown <= 0) {
        this.move(f, this.pickState(f, ctx.night), ctx);
        f.cooldown = 4;
      } else if (f.state !== 'roost') {
        // Crows do not wait their turn when something has died.
        if (f.sp === 'crow' && ctx.carrion.length && f.t > 4 && !ctx.carrion.some((c) => c.distanceTo(f.at) < 2)) f.t = rand(2, 4);
        if ((f.t -= dt) <= 0) this.move(f, f.sp === 'crow' && ctx.carrion.length ? 'feed' : this.pickState(f, false), ctx);
      }
      const wary = near.d < 1.7;
      for (const b of f.birds) this.updateBird(f, b, dt, wary ? scare ?? ctx.you : null, ctx.night);
    }
    this.draw(cam, ctx.away);
  }

  private updateBird(f: Flock, b: Bird, dt: number, watch: THREE.Vector3 | null, night: boolean): void {
    const sp = SPECIES[f.sp];
    if (b.u === -1 && (b.delay -= dt) <= 0) this.takeOff(b);
    if (b.mode === 'sit') {
      b.fold = 1; b.pitch = 0; b.roll = 0;
      if (b.rest === 'water') { b.pos.y = WATER_Y - 0.15 + Math.sin(this.t * 1.6 + b.a + b.pos.x) * 0.03; b.peck += (0 - b.peck) * Math.min(1, dt * 8); return; }
      if (b.hop > 0) {
        b.hop = Math.max(0, b.hop - dt / 0.2);
        const k = 1 - b.hop;
        b.pos.lerpVectors(b.from, b.to, k);
        b.pos.y = heightAt(b.pos.x, b.pos.z) + Math.sin(k * Math.PI) * sp.hip * 0.5;
      }
      if (watch) {
        // Head up, one eye on it.
        b.pecks = 0; b.peckT = 0;
        b.peck += (-0.18 - b.peck) * Math.min(1, dt * 14);
        b.wait = Math.max(b.wait, 0.5);
        return;
      }
      if (b.rest === 'perch' || night) {
        b.peck += (0.06 * Math.sin(this.t * 0.9 + b.beat) - b.peck) * Math.min(1, dt * 5);
        if (!night && Math.random() < dt * 0.25) b.face += rand(-1.2, 1.2);
        return;
      }
      if (b.pecks > 0) {
        // Down, a jab, and up again.
        const len = f.sp === 'heron' ? 0.75 : 0.26;
        b.peckT += dt / len;
        b.peck = PECK * Math.sin(Math.min(1, b.peckT) * Math.PI) ** 0.6;
        if (b.peckT >= 1) { b.peckT = 0; if (--b.pecks <= 0) b.wait = f.sp === 'heron' ? rand(5, 14) : rand(0.2, 1.6); }
        return;
      }
      b.peck += ((f.sp === 'heron' ? 0.12 + 0.1 * Math.sin(this.t * 0.5 + b.beat) : 0) - b.peck) * Math.min(1, dt * 10);
      if ((b.wait -= dt) > 0 || b.hop > 0) return;
      if (f.sp !== 'heron' && Math.random() < 0.45) {
        // A hop or two to the next thing worth looking at, never far from the others.
        b.face = Math.hypot(b.pos.x - f.at.x, b.pos.z - f.at.z) > (f.sp === 'crow' ? 2.6 : 3.2) ? Math.atan2(f.at.x - b.pos.x, f.at.z - b.pos.z) : b.face + rand(-1.3, 1.3);
        const d = rand(0.9, 2) * sp.hip * 1.6;
        b.from.copy(b.pos);
        b.to.set(b.pos.x + Math.sin(b.face) * d, 0, b.pos.z + Math.cos(b.face) * d);
        b.hop = 1;
        b.wait = rand(0.05, 0.6);
      } else { b.pecks = f.sp === 'heron' ? 1 : 1 + Math.floor(Math.random() * 4); b.peckT = 0; }
      return;
    }

    b.peck = 0;
    let vx = 0, vy = 0, vz = 0, climb = 0, landing = 0;
    const was = b.face;
    if (b.mode === 'soar') {
      b.a += ((sp.speed * 0.8) / b.r) * dt;
      const p = this.circle(f, b, _v);
      vx = -Math.sin(b.a); vz = Math.cos(b.a); vy = (p.y - b.pos.y) / Math.max(1e-3, dt) / sp.speed;
      b.pos.copy(p);
      b.fold = 0;
    } else {
      if (b.u < 0) { vx = Math.sin(b.face); vz = Math.cos(b.face); b.pos.x += vx * sp.speed * dt; b.pos.z += vz * sp.speed * dt; b.pos.y = Math.max(b.pos.y, surface(b.pos.x, b.pos.z) + 0.3); } // mid-air, about to turn
      else {
        b.u = Math.min(1, b.u + dt / b.dur);
        // A little slower at each end than in the middle.
        const u = b.u * 0.55 + b.u * b.u * (3 - 2 * b.u) * 0.45, k = 1 - u;
        const c = (a: number, p: number, q: number, e: number) => k * k * k * a + 3 * k * k * u * p + 3 * k * u * u * q + u * u * u * e;
        const x = c(b.p0.x, b.p1.x, b.p2.x, b.p3.x), z = c(b.p0.z, b.p1.z, b.p2.z, b.p3.z);
        let y = c(b.p0.y, b.p1.y, b.p2.y, b.p3.y);
        y = Math.max(y, surface(x, z) + 0.9 * smoothstep(0, 0.12, u) * smoothstep(0, 0.12, k)); // over the rise, not through it
        vx = x - b.pos.x; vy = y - b.pos.y; vz = z - b.pos.z;
        b.pos.set(x, y, z);
        climb = vy / (Math.hypot(vx, vz) + 1e-5);
        landing = b.then === 'soar' ? 0 : smoothstep(0.86, 0.99, b.u);
        const left = (1 - b.u) * b.dur;
        b.fold = b.then === 'soar' ? Math.max(0, b.fold - dt * 6) : left < 0.14 ? 1 - left / 0.14 : Math.max(0, b.fold - dt * 6);
        if (b.u >= 1) {
          if (b.then === 'soar') b.mode = 'soar';
          else { b.mode = 'sit'; b.rest = b.then as Rest; b.wait = rand(0.2, 1.2); }
          b.u = 0;
          return;
        }
      }
    }
    if (Math.hypot(vx, vz) > 1e-5) {
      const want = Math.atan2(vx, vz), d = ((((want - b.face + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
      b.face += d * Math.min(1, dt * 9);
    }
    const turn = (((b.face - was + Math.PI) % TAU) + TAU) % TAU - Math.PI;
    b.roll += (Math.max(-0.7, Math.min(0.7, (-turn / Math.max(dt, 1e-3)) * 0.4)) - b.roll) * Math.min(1, dt * 4);
    const pitch = -Math.max(-0.6, Math.min(0.75, climb * 0.6)) * (1 - landing) - landing * 0.75; // flares to land
    b.pitch += (pitch - b.pitch) * Math.min(1, dt * 8);
    // Beating hard to climb, to set off and to land; otherwise each to its own rhythm of beats and glides.
    if ((b.glideT -= dt) <= -1) b.glideT = Math.random() < sp.glide ? rand(0.2, f.sp === 'sparrow' ? 0.2 : 2.5) : -rand(0, 0.5);
    const hard = climb > 0.12 || landing > 0 || b.fold > 0.05;
    const amp = hard ? sp.amp * 1.15 : b.glideT > 0 ? 0 : sp.amp * 0.8;
    b.amp += (amp - b.amp) * Math.min(1, dt * 7);
    b.beat += dt * TAU * sp.beat * (hard ? 1.2 : 1);
    b.up = 0.12 + b.amp * Math.sin(b.beat);
    b.hand = -0.1 + b.amp * 0.7 * Math.sin(b.beat - 1.1);
  }

  private draw(cam: THREE.Vector3, away: boolean): void {
    for (const name of Object.keys(SPECIES) as Species[]) { this.pools[name].sit.mesh.count = 0; this.pools[name].fly.mesh.count = 0; }
    if (away) return;
    for (const f of this.flocks) {
      const sp = SPECIES[f.sp];
      for (const b of f.birds) {
        const sit = b.mode === 'sit', d = b.pos.distanceTo(cam);
        if (d > (f.sp === 'sparrow' ? 70 : sit ? 110 : 260)) continue;
        const pool = this.pools[f.sp][sit ? 'sit' : 'fly'], i = pool.mesh.count;
        if (i >= sp.max) continue;
        pool.mesh.count = i + 1;
        _q.setFromEuler(_e.set(b.pitch, b.face, b.roll));
        _s.setScalar(sp.size);
        _v.copy(b.pos);
        if (!sit) _v.y += sp.hip * sp.size * (1 - smoothstep(0, 1, 1 - b.fold) * 0.4); // the flying model is centred on the body
        pool.mesh.setMatrixAt(i, _m.compose(_v, _q, _s));
        pool.joint.setXYZ(i, sit ? b.peck : b.up * (1 - b.fold * 0.5), sit ? 0 : b.hand, b.fold);
      }
    }
    for (const name of Object.keys(SPECIES) as Species[]) {
      for (const k of ['sit', 'fly'] as const) {
        const p = this.pools[name][k];
        p.mesh.visible = p.mesh.count > 0;
        p.mesh.instanceMatrix.needsUpdate = true;
        p.joint.needsUpdate = true;
      }
    }
  }

  /** For the playtester: bird `i` of a species, and what the flocks are up to. */
  find(sp: Species, i = 0): Bird | undefined { return this.flocks.filter((f) => f.sp === sp && f.state !== 'cruise').flatMap((f) => f.birds)[i]; }
  /** For the playtester: birds sitting, or on their way down to sit, within `r` of `p`. */
  near(p: THREE.Vector3, r: number): number {
    let n = 0;
    for (const f of this.flocks) if (f.state !== 'cruise' && f.state !== 'soar') for (const b of f.birds) {
      const at = b.mode === 'sit' ? b.pos : b.p3;
      if (Math.hypot(at.x - p.x, at.z - p.z) < r) n++;
    }
    return n;
  }
  /** Anywhere a bird should never be: in the ground, out of the world, or nowhere. */
  lost(): string[] {
    const out: string[] = [];
    for (const f of this.flocks) for (const b of f.birds) {
      const p = b.pos;
      if (!Number.isFinite(p.x + p.y + p.z + b.face + b.pitch + b.up)) out.push(`${f.sp}: NaN`);
      else if (f.state !== 'cruise' && Math.hypot(p.x, p.z) > WORLD_R + 25) out.push(`${f.sp}: out of the valley`);
      else if (p.y < heightAt(p.x, p.z) - 0.35) out.push(`${f.sp}: ${(heightAt(p.x, p.z) - p.y).toFixed(2)} m under the ground`);
      else if (b.mode === 'sit' && b.rest === 'ground' && Math.abs(p.y - heightAt(p.x, p.z)) > 0.3) out.push(`${f.sp}: standing on air (${(p.y - heightAt(p.x, p.z)).toFixed(2)} m)`);
    }
    return out;
  }
}
