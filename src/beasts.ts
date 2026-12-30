import * as THREE from 'three';
import * as M from './models';
import { compassWords, heightAt, mulberry32 } from './noise';
import { WALL_R } from './epoch4';
import type { Game, Npc, Villager } from './game';

/**
 * The animals people keep, and the work each of them does.
 *
 * Dogs (from Epoch II) go about with somebody, and know that something is out there before you do: they get between it
 * and their person, face it and bark. Goats are half wild in Epoch II and herded by day after that; they drift away from
 * anyone who comes close, so walking behind them drives them, and now and then one strays. Oxen (from Epoch III) graze
 * by the store until the town has its first cart; then the pair hauls sacks between the fields and the store all day.
 *
 * Nothing here is saved: it all follows from the epoch, the hour and what the town has.
 */

const TAU = Math.PI * 2;
/** They go home at this point in the day (night falls at 0.7). */
const HOME = 0.6;
/** After this the team sets out on no new trip: there and back would run into the night. */
const LAST_TRIP = 0.45;
/** A field further than this (metres on foot from the store) is no day's work: there, loading and back must fit between morning and dusk. */
const DAY_WALK = 45;
/** How far off a dog knows of trouble. */
const NOSE = 45;
/** How far off a dog sees Sovereign standing in the open (sovereignform.ts): it has no scent of him, only the look. */
const EYE = 35;
const HITCH = 3;
const _s = new THREE.Vector3(), _d = new THREE.Vector3();

const turn = (a: number, b: number, k: number) => a + (((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI) * Math.min(1, Math.max(0, k));
const flat = (a: THREE.Vector3, b: THREE.Vector3) => Math.hypot(a.x - b.x, a.z - b.z);
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** What somebody from the town is doing for the animals: Game.updateVillager walks them there. */
export interface Work { to: THREE.Vector3; sp: number; look: THREE.Vector3; act?: M.Act; squat?: number; kneel?: number; fear?: number }

class Animal {
  face = Math.random() * TAU; walkT = Math.random() * 9;
  /** Eased 0..1: standing to walking, and walking to running; and the speed asked for this frame. */
  going = 0; run = 0; trot = 0; sp = 0;
  /** How fast it was going a frame ago: it gathers speed, or its legs would jump. */
  was = 0;
  graze = 0; lie = 0;
  target: THREE.Vector3 | null = null;
  wait = Math.random() * 6;
  voice = rand(4, 30);
  /** Getting nowhere: seconds, and seconds left of going straight past whatever it is. */
  stuck = 0; ghost = 0;
  /** Seconds left of having been hit, and of running from it. */
  hurt = 0; bolt = 0;
  constructor(readonly kind: M.BeastKind, readonly rig: M.BeastRig, readonly pos: THREE.Vector3, readonly kid = false) {}
}
class Goat extends Animal { /** Coming along at somebody's heel, and on which side of them. */ led: Villager | null = null; side = 1; pushed = 0; stray: THREE.Vector3 | null = null; off = new THREE.Vector3(); }
class Dog extends Animal { owner: Npc | Villager | null = null; alert = 0; bark = 0; next = 0; burst = 0; hush = 0; /** Seconds it keeps on at Sovereign after losing sight of him. */ saw = 0; /** Its walk-and-stare cycle while it keeps pace with its person against something out there. */ stare = 0; side = Math.random() * TAU; told = false; }

type TeamState = 'loose' | 'yoking' | 'toField' | 'load' | 'toStore' | 'unload';

export class Beasts {
  goats: Goat[] = [];
  dogs: Dog[] = [];
  oxen: Animal[] = [];
  private epoch = 0;
  private flock = { pasture: new THREE.Vector3(), home: new THREE.Vector3(), at: new THREE.Vector3(), held: 0 };
  private strayDay = -1;
  private strayTold = false;
  herder: Villager | null = null;
  driver: Villager | null = null;
  /** Whoever has something to say with their hands for a moment, whatever they were at. */
  private sign: { who: Villager; act: M.Act; look: THREE.Vector3; t: number } | null = null;
  private scoldT = 0;
  /** The cart that moves: `pos` is where its axle is, the pair stands HITCH ahead of it. */
  team = {
    wagon: null as ReturnType<typeof M.makeWagon> | null, pos: new THREE.Vector3(), face: 0, tip: 1, sp: 0, state: 'loose' as TeamState,
    /** Yoking: the driver has come for them; how long they have been at the yoke with it; and nobody has been told yet. */
    led: false, lay: 0, news: false,
    t: 0, goal: new THREE.Vector3(), field: null as THREE.Vector3 | null, was: new THREE.Vector3(), wasT: 0, tight: false, far: false, hold: 0, lead: 0, hand: 1, wait: 0, waited: 0, stuck: 0, ghost: 0, creak: 0, trips: 0, rest: [new THREE.Vector3(), new THREE.Vector3()],
  };

  constructor(private g: Game) {}

  clear(): void {
    for (const a of this.all()) a.rig.root.removeFromParent();
    this.team.wagon?.root.removeFromParent();
    this.team.wagon = null;
    if (this.herder) this.herder.work = undefined;
    if (this.driver) this.driver.work = undefined;
    this.herder = this.driver = null;
    this.sign = null;
    this.goats = []; this.dogs = []; this.oxen = [];
    this.epoch = 0;
  }

  all(): Animal[] { return [...this.goats, ...this.dogs, ...this.oxen]; }

  /* ------------------------------------------------------------ setting up */

  /** Open ground between r0 and r1 of `c`, away from the fields; the best of a few tries. */
  private open(c: THREE.Vector3, r0: number, r1: number, room: number): THREE.Vector3 {
    const g = this.g, best = new THREE.Vector3(c.x + r0, 0, c.z);
    let top = -Infinity;
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * TAU, r = rand(r0, r1), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (!g.world.isClear(x, z, room)) continue;
      const fields = g.fieldSpots().reduce((m, f) => Math.min(m, Math.hypot(f.x - x, f.z - z)), 14);
      const score = fields - Math.abs(heightAt(x, z) - c.y) * 1.5 - Math.hypot(x, z) * 0.05;
      if (score > top) { top = score; best.set(x, 0, z); }
    }
    best.y = heightAt(best.x, best.z);
    return best;
  }

  /** The way to face at `p`, near `from`, with clear ground ahead for the pair, in the yoke and out of it. */
  private clearWay(p: THREE.Vector3, from: number): number {
    let best = from, top = -1;
    for (let i = 0; i < 16; i++) {
      const a = from + (i / 16) * TAU, sn = Math.sin(a), c = Math.cos(a);
      const free = (f: number, s: number) => this.g.world.isClear(p.x + sn * f + c * s, p.z + c * f - sn * s, 0.9);
      // The yoke itself before all: with that against a wall nobody can get to it to lay it.
      const n = (free(HITCH, 0) ? 3 : 0) + (free(HITCH + 2.6, -1.9) ? 1 : 0) + (free(HITCH + 2.6, 1.9) ? 1 : 0);
      if (n > top) { top = n; best = a; }
    }
    return best;
  }

  private add<T extends Animal>(a: T): T {
    this.g.world.resolve(a.pos, 0.4);
    a.pos.y = heightAt(a.pos.x, a.pos.z);
    this.g.outdoor.add(a.rig.root);
    this.place(a, 0);
    return a;
  }

  /** The animals of the epoch being played, if they are not here yet. */
  ready(): void { if (this.g.epoch !== this.epoch) { this.clear(); this.setup(); } }

  private setup(): void {
    const g = this.g, e = g.epoch, rng = mulberry32(e * 977 + 3), f = this.flock;
    this.epoch = e;
    if (e < 2) return;
    // With an army outside the wall, they eat what grows inside it.
    f.pasture.copy(e === 5 ? this.open(g.world.firePos, 20, WALL_R - 14, 3) : this.open(g.world.meadow, 14, 27, 3));
    f.home.copy(this.open(g.world.firePos, 15, 27, 3));
    f.at.copy(this.day() ? f.pasture : f.home);
    const n = e === 2 ? 5 : 7;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, r = 1.5 + rng() * 4, kid = i >= n - 2;
      const goat = new Goat('goat', M.makeBeast(rng, 'goat', kid), new THREE.Vector3(f.at.x + Math.cos(a) * r, 0, f.at.z + Math.sin(a) * r), kid);
      goat.off.set(Math.cos(a) * r, 0, Math.sin(a) * r);
      this.goats.push(this.add(goat));
    }
    for (let i = 0; i < (e === 2 ? 2 : 3); i++) this.dogs.push(this.add(new Dog('dog', M.makeBeast(rng, 'dog'), new THREE.Vector3(g.world.firePos.x + 3 + i, 0, g.world.firePos.z + 4))));
    if (e < 3) return;
    const t = this.team, turned = rng() * TAU;
    for (let i = 0; i < 8; i++) {
      t.pos.copy(this.open(g.store?.pos ?? g.world.firePos, 7, 16 + i * 2, 2.6)); t.face = this.clearWay(t.pos, turned);
      const at = this.yokePlace(0, _d);
      if (g.world.isClear(at.x, at.z, 0.9)) break;
    }
    t.state = 'loose'; t.t = 0; t.tip = 1; t.sp = 0; t.trips = 0;
    [-1, 1].forEach((s, i) => this.loosePlace(s, t.rest[i]));
    for (const s of [-1, 1]) {
      const ox = new Animal('ox', M.makeBeast(rng, 'ox'), t.rest[s < 0 ? 0 : 1].clone());
      ox.face = t.face + s * 0.6;
      this.oxen.push(this.add(ox));
    }
  }

  private day(): boolean { return this.g.phase > 0.06 && this.g.phase < HOME && !this.g.isNight(); }
  private alarm(): boolean { return !!this.g.siege?.alarm || !!this.g.foes.raid; }

  /* ------------------------------------------------------------ every frame */

  update(dt: number): void {
    const g = this.g;
    this.ready();
    this.keepClear();
    if (this.epoch < 2) return;
    const danger = this.dangers();
    this.crowd = this.people();
    this.hire();
    this.updateFlock(dt, danger);
    for (const d of this.dogs) this.updateDog(d, dt, danger);
    if (this.oxen.length) this.updateTeam(dt);
    this.scoldT -= dt;
    if (this.sign) {
      const { who, act, look } = this.sign;
      who.work = { to: who.pos.clone(), sp: 1, look, act };
      if ((this.sign.t -= dt) <= 0) { who.work = undefined; this.sign = null; }
    }
    if (g.mode === 'play' && !g.interior && !g.dead) this.keepOff();
    if (g.mode === 'play' && this.team.wagon) this.makeWay(dt);
    for (const a of this.all()) {
      if ((a.voice -= dt) > 0) continue;
      a.voice = a.kind === 'ox' ? rand(35, 90) : rand(12, 45);
      if (g.interior || a.kind === 'dog' || a.lie > 0.5) continue;
      if (a.kind === 'goat') g.sound.play('bleat', { at: a.pos, vol: a.kid ? 0.4 : 0.5, carry: 6, rate: a.kid ? 1.4 : 1 });
      else g.sound.play('low', { at: a.pos, vol: 0.6, carry: 12 });
    }
  }

  /** Your blow finds one of them. It does no lasting harm, but it is felt, and somebody minds. */
  struck(reach: (p: THREE.Vector3) => boolean): boolean {
    const g = this.g, danger = this.dangers();
    if (this.nearest(g.ppos, danger, 25)) return false; // in a fight a dog keeps out of the way of your arm
    const a = this.all().filter((o) => (o.kind === 'ox' ? [0, 0.7, -0.5] : [0]).some((k) => reach(_d.set(o.pos.x + Math.sin(o.face) * k, o.pos.y, o.pos.z + Math.cos(o.face) * k))))
      .sort((p, q) => flat(p.pos, g.ppos) - flat(q.pos, g.ppos))[0]; // the nearest, as with any blow
    if (!a) return false;
    this.blow(a);
    return true;
  }

  /** A spear or rock of yours flies through one of them (`pass`: distance from the flight to a point). It is a blow, and the missile falls there. */
  thrown(pass: (q: THREE.Vector3) => number): boolean {
    if (this.g.interior) return false;
    const a = this.all().find((o) => {
      if (!o.rig.root.visible) return false;
      // Low down: a spear comes in at about the height it sticks in the ground, and a flight step is half a metre, so a small body needs a wide reach.
      const h = o.kind === 'ox' ? 0.9 : 0.3, r = o.kind === 'ox' ? 0.7 : 0.6;
      return (o.kind === 'ox' ? [0, 0.7, -0.5] : [0]).some((k) => pass(_d.set(o.pos.x + Math.sin(o.face) * k, o.pos.y + h, o.pos.z + Math.cos(o.face) * k)) < r);
    });
    if (!a) return false;
    this.blow(a);
    return true;
  }

  /** What a blow does to one of them: it cries out and flinches, and somebody minds. */
  private blow(a: Animal): void {
    const g = this.g;
    a.hurt = 0.7; a.lie = Math.min(a.lie, 0.3);
    g.sound.play('hit', { at: a.pos, carry: 7, vol: 0.8 });
    if (a.kind === 'ox') g.sound.play('low', { at: a.pos, vol: 1, carry: 14, delay: 0.1, rate: 1.15 });
    else g.sound.play(a.kind === 'dog' ? 'yelp' : 'bleat', { at: a.pos, vol: 0.9, carry: 12, delay: 0.06, rate: a.kind === 'dog' ? 1.25 : 1.2 });
    if (a.kind === 'goat') for (const o of this.goats) { if (flat(o.pos, a.pos) < 7) o.bolt = Math.max(o.bolt, o === a ? 2.5 : 1.2); }
    else if (a.kind === 'dog') { a.bolt = 3; a.target = null; }
    if (this.scoldT > 0) return;
    this.scoldT = 12;
    const who = a.kind === 'ox' ? this.driver : a.kind === 'dog' ? (a as Dog).owner : this.herder ?? g.npcs.filter((n) => !n.inside && n.rig.root.visible).sort((p, q) => flat(p.pos, a.pos) - flat(q.pos, a.pos))[0];
    if (!who || !who.rig.root.visible || flat(who.pos, a.pos) > 30) return;
    if (!('task' in who)) this.sign = { who, act: 'orate', look: g.ppos, t: 3 };
    else if (who.task === 'wander' && who !== g.dialogueNpc) { who.errand = { to: who.pos.clone(), look: g.ppos, t: 3, act: 'orate' }; who.task = 'errand'; }
    const name = 'name' in who ? who.name : a.kind === 'ox' ? 'The driver' : 'The herder';
    if (g.path === 'wanderer') g.trust = Math.max(0, g.trust - 3);
    g.ui.toast(`${name} shouts at you, both arms out. <b>Nobody here hits the animals.</b>${g.path === 'wanderer' ? ' <b>Trust -3</b>' : ''}`);
  }

  /** Everything that would hurt somebody, wherever it is. */
  private crowd: THREE.Vector3[] = [];
  /** Where each of those the team is bearing down on is stepping to. */
  private aside = new WeakMap<object, THREE.Vector3>();
  private dangers(): THREE.Vector3[] {
    const g = this.g, out: THREE.Vector3[] = [];
    if (g.mode !== 'play') return out;
    for (const p of g.preds) if (p.state !== 'off' && p.state !== 'dead' && p.state !== 'flee') out.push(p.pos);
    for (const b of g.foes.bands) if (b.aim === 'raid' || b.awake) for (const f of b.foes) if (f.up && f.state !== 'flee') out.push(f.pos);
    for (const r of g.siege?.raiders ?? []) if (r.state !== 'ship' && r.state !== 'hop' && r.state !== 'down' && r.state !== 'flee') out.push(r.pos);
    return out;
  }

  private nearest(p: THREE.Vector3, list: THREE.Vector3[], within: number): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null, d = within;
    for (const q of list) { const e = flat(p, q); if (e < d) { d = e; best = q; } }
    return best;
  }

  /** Somebody from the town for each job; never one of the people you teach. */
  private hire(): void {
    const g = this.g;
    if (this.epoch < 3) return;
    const pick = (at: THREE.Vector3) => {
      const v = g.villagers.filter((o) => o !== this.herder && o !== this.driver && o.rig.root.visible && !o.hide).sort((a, b) => flat(a.pos, at) - flat(b.pos, at))[0] ?? null;
      return v;
    };
    if (this.herder && !g.villagers.includes(this.herder)) this.herder = null;
    if (this.driver && !g.villagers.includes(this.driver)) this.driver = null;
    this.herder ??= pick(this.flock.at);
    if (this.team.wagon) this.driver ??= pick(this.team.pos);
  }

  /** Out of whatever `p` is in, but no further than `most` from (x, z), where it was: eased out, never thrown. */
  private slip(p: THREE.Vector3, r: number, x: number, z: number, most: number): void {
    this.g.world.resolve(p, r);
    const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
    if (d > most) { p.x = x + (dx / d) * most; p.z = z + (dz / d) * most; }
  }

  /** Everyone on their feet out of doors, you among them. */
  private people(): THREE.Vector3[] {
    const g = this.g, out = [...g.npcs, ...g.villagers].filter((n) => n.rig.root.visible && !('inside' in n && n.inside)).map((n) => n.pos);
    if (g.mode === 'play' && !g.interior) out.push(g.ppos);
    return out;
  }
  /** Which way to go so as to pass beside anyone standing in the way of heading `h`, not between their legs. */
  private round(a: Animal, h: number, left: number): number {
    for (const p of this.crowd) {
      const dx = p.x - a.pos.x, dz = p.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d > 1.9 || d < 1e-3 || d > left) continue;
      const off = Math.atan2(Math.sin(Math.atan2(dx, dz) - h), Math.cos(Math.atan2(dx, dz) - h)), need = Math.asin(Math.min(1, 0.75 / d));
      if (Math.abs(off) < need) return h + (off > 0 ? off - need : off + need);
    }
    return h;
  }
  /** Eased out from under anyone's feet. */
  private giveRoom(a: Animal, dt: number): void {
    for (const k of a.rig.root.scale.x < 0.7 ? [0] : [0.32, -0.32]) for (const p of this.crowd) {
      const dx = a.pos.x + Math.sin(a.face) * k - p.x, dz = a.pos.z + Math.cos(a.face) * k - p.z, d = Math.hypot(dx, dz);
      if (d < 0.65 && d > 1e-3) { const m = Math.min(0.65 - d, dt * 2.2) / d; a.pos.x += dx * m; a.pos.z += dz * m; if (dt > 0) a.sp = Math.max(a.sp, Math.min(1.2, (m * d) / dt)); }
    }
  }

  /** Walk `a` toward `to` at `sp`; true once within `reach`, or when nobody could get nearer. */
  private go(a: Animal, to: THREE.Vector3, sp: number, reach: number, dt: number, size: 0 | 1 = 0): boolean {
    const left = flat(a.pos, to);
    if (left < reach) return true;
    const on = this.g.world.nav.steer(a, a.pos, to, _s, size);
    if (!on && left < 6) return true;
    const dx = _s.x - a.pos.x, dz = _s.z - a.pos.z, d = Math.hypot(dx, dz) || 1, x = a.pos.x, z = a.pos.z;
    const h = a.kind === 'ox' || ('bolt' in a && ((a as Goat).pushed > 0 || (a as Goat).bolt > 0)) ? Math.atan2(dx, dz) : this.round(a, Math.atan2(dx, dz), left);
    a.face = turn(a.face, h, dt * (sp > 3 ? 8 : a.kind === 'ox' ? 2 : 5));
    // Turn first, then set off: nothing walks sideways.
    const along = Math.max(0, Math.cos(h - a.face)), s = Math.min(d, Math.min(sp * (0.15 + 0.85 * along), a.was + (a.kind === 'ox' ? 2 : a.kind === 'dog' ? 14 : 9) * dt) * dt);
    a.pos.x += Math.sin(a.face) * s; a.pos.z += Math.cos(a.face) * s;
    if (a.ghost > 0) a.ghost -= dt; else this.slip(a.pos, a.kind === 'ox' ? 0.6 : 0.3, x, z, s * 1.5 + dt);
    a.sp = Math.max(a.sp, s / Math.max(dt, 1e-4));
    if (Math.hypot(a.pos.x - x, a.pos.z - z) < s * 0.4) a.stuck += dt; else a.stuck = Math.max(0, a.stuck - dt);
    if (a.stuck > 1.5) { a.stuck = 0; a.ghost = 1.2; this.g.world.nav.forget(a); }
    return false;
  }

  /** Put an animal where it is, legs and all. `sp` was set by `go` this frame. */
  private place(a: Animal, dt: number, pose: M.BeastPose = {}): void {
    const r = a.rig;
    if (a.kind !== 'ox' && (pose.lie ?? 0) < 1) {
      this.giveRoom(a, dt);
      // Nor pushed into a wall by whoever it made room for.
      if (a.ghost <= 0) this.slip(a.pos, 0.3, a.pos.x, a.pos.z, dt * 3);
    }
    if (a.hurt > 0) { a.hurt -= dt; pose = { ...pose, graze: 0, alert: 1, bark: a.hurt > 0.5 ? 1 : pose.bark }; }
    a.going += ((Math.abs(a.sp) > 0.08 ? 1 : 0) - a.going) * Math.min(1, dt * 7);
    a.run += ((a.sp > M.beastRunAt(r) ? 1 : 0) - a.run) * Math.min(1, dt * 8); // quick, or a leg races through its walk first
    if (a.sp > 0.08) a.trot += (M.beastTrot(r, a.sp) - a.trot) * Math.min(1, dt * 8);
    a.walkT += Math.min(dt * 22, a.sp * dt * M.beastStride(r, a.run, a.trot)); // a kid about to run: its short legs would whirl
    a.graze += ((pose.graze ?? 0) - a.graze) * Math.min(1, dt * 2.5);
    a.lie += ((pose.lie ?? 0) - a.lie) * Math.min(1, dt * 1.8);
    a.pos.y = heightAt(a.pos.x, a.pos.z);
    r.root.position.copy(a.pos);
    const e = a.kind === 'ox' ? 0.6 : 0.3, sx = (heightAt(a.pos.x + e, a.pos.z) - heightAt(a.pos.x - e, a.pos.z)) / (2 * e), sz = (heightAt(a.pos.x, a.pos.z + e) - heightAt(a.pos.x, a.pos.z - e)) / (2 * e);
    M.settle(r.root, a.face, sx, sz, 0.8);
    r.root.visible = this.g.mode !== 'skip' && a.pos.distanceTo(this.g.camera.position) < 130;
    if (r.root.visible) M.animateBeast(r, a.walkT, a.going, a.run, dt, { ...pose, trot: a.trot, graze: a.graze * (1 - a.lie), lie: a.lie });
    a.was = Math.abs(a.sp);
    a.sp = 0;
  }

  /** The team standing still, as circles, for the way-finding (see keepClear); none while it rolls. */
  private still: [number, number, number][] = [];
  private stillBox = [0, 0, 0, 0];
  private readonly standing = {
    // The driver may pass between the oxen's bodies, never through the cart: planned through it they walked into its side
    // and were held there by makeWay until the yoke went on without them (Epoch V mornings of 38 s).
    shut: (x: number, z: number, body: number, free: boolean): boolean => {
      const b = this.stillBox;
      if (x < b[0] - body || x > b[1] + body || z < b[2] - body || z > b[3] + body) return false;
      const from = free ? this.oxen.length * 3 : 0, s = this.still;
      for (let i = from; i < s.length; i++) if ((x - s[i][0]) ** 2 + (z - s[i][1]) ** 2 < (s[i][2] + body) ** 2) return true;
      return false;
    },
    // The driver once beside the team or near their place at it; from further off they go round it like anyone. Beside
    // it, sent round, they could be led round the whole store from the tail of the cart to the oxen's heads when it stands
    // by a wall, or stand short of a grazing ox whose bulk shuts the gap; makeWay keeps them off the bodies as they pass.
    free: (who: object): boolean => who === this.team || (this.oxen as object[]).includes(who)
      || (who === this.driver && !!this.driver.work && (flat(this.driver.pos, this.driver.work.to) < 4 || flat(this.driver.pos, this.team.pos) < HITCH + 3)),
  };
  /**
   * Townspeople plan their way round the oxen and the cart when the team stands, instead of walking straight at it and
   * being held off it by makeWay for as long as it stays (it stands all night). While it rolls, makeWay sends them aside.
   */
  private keepClear(): void {
    const t = this.team, nav = this.g.world.nav, roll = t.sp > 0.3 && (t.state === 'toField' || t.state === 'toStore');
    this.still = this.epoch >= 2 && this.oxen.length && !roll ? this.bulk() : [];
    if (!this.still.length) { if (nav.standing === this.standing) nav.standing = null; return; }
    const b = this.stillBox;
    b[0] = b[2] = Infinity; b[1] = b[3] = -Infinity;
    for (const [x, z, r] of this.still) { b[0] = Math.min(b[0], x - r); b[1] = Math.max(b[1], x + r); b[2] = Math.min(b[2], z - r); b[3] = Math.max(b[3], z + r); }
    nav.standing = this.standing;
  }

  /** The oxen and the cart, as circles: three to each ox, then the cart's (`standing.shut` counts on that order). */
  private bulk(): [number, number, number][] {
    const t = this.team, solid: [number, number, number][] = [];
    for (const a of this.oxen) for (const k of [-0.45, 0.35, 0.95]) solid.push([a.pos.x + Math.sin(a.face) * k, a.pos.z + Math.cos(a.face) * k, 0.42]);
    if (t.wagon) for (const k of [-0.5, 0.5, 1.6]) solid.push([t.pos.x + Math.sin(t.face) * k, t.pos.z + Math.cos(t.face) * k, k > 1 ? 0.3 : 0.75]);
    return solid;
  }
  /** The townspeople step out of the team's way as it comes, and whoever is too slow is pushed aside. */
  private makeWay(dt: number): void {
    const g = this.g, t = this.team, sn = Math.sin(t.face), c = Math.cos(t.face), solid = this.bulk();
    const roll = t.sp > 0.3 && (t.state === 'toField' || t.state === 'toStore');
    const pair = t.state !== 'loose' && this.oxen.every((o, i) => flat(o.pos, this.yokePlace(i * 2 - 1, _d)) < 0.6);
    for (const v of [...g.npcs, ...g.villagers]) {
      if (!v.rig.root.visible || ('inside' in v && v.inside) || flat(v.pos, t.pos) > 9) continue;
      const dx = v.pos.x - t.pos.x, dz = v.pos.z - t.pos.z, on = dx * sn + dz * c, side = dx * c - dz * sn;
      const free = 'task' in v ? v.task === 'wander' && v !== g.dialogueNpc && v !== g.lesson?.student : !v.work && !v.hide;
      if (roll && free && on > -1 && on < HITCH + 5 && Math.abs(side) < 1.4 && (!v.target || v.target !== this.aside.get(v))) {
        // Between walls there is no room beside the team: then on ahead of it, to the first gap.
        const k0 = side < 0 ? -1 : 1;
        // Across to the other side only well in front of them; level with the oxen it is on or back along your own side.
        const far = on > HITCH + 2.2;
        for (const [k, f] of far ? [[k0, 0], [-k0, 0], [k0, 2], [-k0, 2], [k0, 4], [-k0, 4], [k0, 7], [-k0, 7]] : [[k0, 0], [k0, 1.5], [k0, -1.5], [k0, 3], [k0, -3], [k0, 5], [k0, -5]]) {
          const x = v.pos.x + c * (k * 2.1 - side) + sn * f, z = v.pos.z - sn * (k * 2.1 - side) + c * f;
          if (!g.world.isClear(x, z, 0.4)) continue;
          v.target = new THREE.Vector3(x, 0, z); this.aside.set(v, v.target);
          break;
        }
      }
      // Out to the side they are on: between the two oxen each pushes toward the other, and you would be carried along.
      if (roll && on > -1 && on < HITCH + 1.4 && Math.abs(side) < 1.2) {
        let k = side < 0 ? -1 : 1;
        const room = (q: number) => g.world.isClear(v.pos.x + c * (q * 1.25 - side), v.pos.z - sn * (q * 1.25 - side), 0.2);
        if (on > HITCH + 0.9 && !room(k) && room(-k)) k = -k; // still in front of their noses: across to the open side
        if (room(k)) { const m = k * Math.min(1.2 - Math.abs(side), dt * 2.4); v.pos.x += c * m; v.pos.z -= sn * m; }
        // A wall there: along it instead, ahead of the oxen or back past the cart, not pinned between. The driver always
        // goes ahead, to the oxen's heads where they lead from, and the pair waits for them: shoved back past the cart in a
        // lane, they would trail it the rest of the way with nobody at the yoke.
        else { const ahead = on > HITCH - 0.3 || v === this.driver, m = (ahead ? 1 : -1) * dt * 2.4, o = k * Math.min(1.2 - Math.abs(side), dt * 2.4);
          v.pos.x += sn * m + c * o; v.pos.z += c * m - sn * o; g.world.resolve(v.pos, 0.25); if (ahead) t.wait = 0.5; }
        continue;
      }
      // The pair closing on whoever stands between them at the yoke: out by the front.
      if (pair && Math.abs(side) < 0.45 && on > HITCH - 1.2 && on < HITCH + 1.4) { v.pos.x += sn * dt * 2.4; v.pos.z += c * dt * 2.4; continue; }
      for (const [x, z, r] of solid) {
        const ex = v.pos.x - x, ez = v.pos.z - z, d = Math.hypot(ex, ez), min = r + 0.25;
        if (d < min && d > 1e-3) { const m = Math.min(min - d, dt * 2.4) / d; v.pos.x += ex * m; v.pos.z += ez * m; }
      }
    }
  }

  /** You do not walk through them, nor through the cart. */
  private keepOff(): void {
    const g = this.g, solid = this.bulk();
    let moved = false;
    for (const a of this.goats) if (!a.kid) solid.push([a.pos.x, a.pos.z, 0.35]);
    for (const [x, z, r] of solid) {
      const dx = g.ppos.x - x, dz = g.ppos.z - z, d = Math.hypot(dx, dz), min = r + 0.35;
      if (d < min && d > 1e-3) { g.ppos.x += (dx / d) * (min - d); g.ppos.z += (dz / d) * (min - d); moved = true; }
    }
    // Shouldered aside, but not into the wall behind you.
    if (moved) g.world.resolve(g.ppos, 0.45);
  }

  /* ------------------------------------------------------------ goats */

  /** Two of them come in with somebody, walking at their heel, and join the others when they get there. */
  follow(v: Villager): void {
    this.goats.filter((o) => !o.led && !o.stray).slice(-3, -1).forEach((o, i) => {
      o.led = v; o.side = i ? 1 : -1; o.target = null; o.lie = 0;
      o.pos.set(v.pos.x + (i ? 0.9 : -0.9), 0, v.pos.z).addScaledVector(_d.copy(v.pos).sub(this.g.world.firePos).setY(0).normalize(), 1 + i * 0.5);
      o.pos.y = heightAt(o.pos.x, o.pos.z);
      o.face = v.face;
      this.place(o, 0);
    });
  }

  private updateFlock(dt: number, danger: THREE.Vector3[]): void {
    const g = this.g, f = this.flock, day = this.day() && !this.alarm(), play = g.mode === 'play' && !g.interior && !g.dead && !g.arrival;
    for (const o of this.goats) if (o.led && (!g.villagers.includes(o.led) || !o.led.work || o.led.hide)) o.led = null;
    const herd = this.goats.filter((o) => !o.stray && !o.led), mid = _d.set(0, 0, 0);
    for (const o of herd) mid.add(o.pos);
    mid.divideScalar(Math.max(1, herd.length));
    const centre = mid.clone();
    // Where you leave them is where they stay for a while; then they drift back to where they belong.
    const driven = herd.some((o) => o.pushed > 0);
    if (driven) { f.at.copy(centre); f.held = 60; }
    else if ((f.held -= dt) <= 0 || !day) f.at.copy(day ? f.pasture : f.home);
    if (day && this.epoch >= 3 && this.strayDay !== g.day && g.phase > 0.14 && g.phase < 0.4 && g.met && flat(g.ppos, centre) > 12) this.straysOff();
    for (const o of this.goats) {
      const wolf = this.nearest(o.pos, danger, 20), you = flat(o.pos, g.ppos);
      // On their way to bed they only mind you if you run at them: you may well be standing between them and it.
      const shy = !day ? (g.running ? 3 : 0) : (this.epoch === 2 ? 6.5 : 4) * (g.crouching ? 0.6 : g.running ? 1.7 : 1);
      if (wolf) o.bolt = 2.5;
      o.bolt -= dt; o.pushed -= dt;
      let graze = 0;
      if (o.led && o.bolt <= 0) {
        // A step behind and to the side, hurrying when it has stopped to look at something.
        const v = o.led, s = Math.sin(v.face), c = Math.cos(v.face), to = new THREE.Vector3(v.pos.x - s * 1.3 + c * o.side * 0.8, 0, v.pos.z - c * 1.3 - s * o.side * 0.8), off = flat(o.pos, to);
        this.go(o, to, off > 4 ? 3 : off > 1.2 ? 1.9 : 1.3, 0.25, dt);
        o.wait = rand(0.5, 2);
      } else if (o.bolt > 0) {
        // Away from it, and home if that is not where it is.
        const from = wolf ?? g.ppos, away = Math.atan2(o.pos.x - from.x, o.pos.z - from.z), home = Math.atan2(f.home.x - o.pos.x, f.home.z - o.pos.z);
        const a = Math.cos(away - home) > -0.2 && flat(o.pos, f.home) > 6 ? turn(away, home, 0.6) : away;
        this.go(o, _d.set(o.pos.x + Math.sin(a) * 5, 0, o.pos.z + Math.cos(a) * 5).clone(), 5.2, 0.5, dt);
        o.target = null;
      } else if (play && (you < shy || (o.pushed > 0 && you < shy * 1.35))) {
        // Driven: straight away from you, leaning in toward the others. Straight away alone fans the flock out in an arc round
        // you, so one out on the flank leans in harder the further out it is, as a goat that finds itself alone hurries back.
        if (you < shy) o.pushed = 0.8;
        let dx = (o.pos.x - g.ppos.x) / (you || 1), dz = (o.pos.z - g.ppos.z) / (you || 1);
        const m = flat(o.pos, centre), lean = 0.45 + THREE.MathUtils.clamp((m - 4) / 5, 0, 1) * 0.9;
        if (!o.stray && m > 1.5) { dx += ((centre.x - o.pos.x) / m) * lean; dz += ((centre.z - o.pos.z) / m) * lean; }
        const l = Math.hypot(dx, dz) || 1;
        this.go(o, new THREE.Vector3(o.pos.x + (dx / l) * 4, 0, o.pos.z + (dz / l) * 4), g.running && you < shy ? 4.4 : 2.1, 0.3, dt);
        o.target = null; o.wait = rand(0.5, 2);
        if (Math.random() < dt * 0.25) o.voice = 0;
      } else if (driven && day && !o.stray && flat(o.pos, centre) > ((o.pos.x - centre.x) * (centre.x - g.ppos.x) + (o.pos.z - centre.z) * (centre.z - g.ppos.z) > 0 ? 8 : 4)) {
        // The others are leaving, and a goat will not be left behind. One already out in front lets them come to it.
        this.go(o, new THREE.Vector3(centre.x + o.off.x * 0.4, 0, centre.z + o.off.z * 0.4), 2.3, 0.6, dt);
        o.target = null; o.wait = rand(0.5, 2);
      } else {
        const at = o.stray ?? f.at;
        if (flat(o.pos, at) > (day ? 9 : 5) && !o.target) o.target = new THREE.Vector3(at.x + o.off.x, 0, at.z + o.off.z);
        else if (!o.target && (o.wait -= dt) <= 0) {
          if (day) { const a = rand(0, TAU), r = rand(1, 7); o.target = new THREE.Vector3(at.x + Math.cos(a) * r, 0, at.z + Math.sin(a) * r); }
          o.wait = rand(5, 13);
        }
        if (o.target) { if (flat(o.target, at) > 12 || this.go(o, o.target, flat(o.pos, at) > 14 ? 1.7 : 0.9, 0.5, dt)) { o.target = null; o.wait = rand(4, 12); } } else graze = day ? 1 : 0;
      }
      if (o.stray) { if (o.pushed > 0) o.stray.copy(o.pos); this.strayCheck(o, centre, day); }
      for (const q of this.goats) {
        const dx = o.pos.x - q.pos.x, dz = o.pos.z - q.pos.z, d = Math.hypot(dx, dz);
        if (q !== o && d < 0.85 && d > 1e-3) { const k = Math.min(0.85 - d, dt * 0.8) / d; o.pos.x += dx * k; o.pos.z += dz * k; }
      }
      this.place(o, dt, { graze, lie: !day && !this.alarm() && !o.target && o.bolt <= 0 && flat(o.pos, f.home) < 9 ? 1 : 0 });
    }
    const h = this.herder;
    if (!h) return;
    // On the side the flock came from, a few steps off, watching it; by the fire side of it at night.
    const back = _d.copy(g.world.firePos).sub(centre).setY(0).normalize().multiplyScalar(day ? 6.5 : 7).add(centre), far = flat(h.pos, back);
    if (!h.work || flat(h.work.to, back) > 2.5) h.work = { to: back.clone(), sp: 2, look: centre };
    h.work.sp = far > 12 ? 2.6 : 1.7;
    h.work.look = centre;
  }

  private straysOff(): void {
    const g = this.g, o = this.goats.find((q) => !q.kid && !q.stray);
    this.strayDay = g.day; this.strayTold = false;
    if (!o || g.day % 2 === 0) return; // not every day
    o.stray = this.open(this.flock.pasture, 30, 42, 2);
    // Not out through the wall, when there is an army on the other side of it.
    for (let i = 0; this.epoch === 5 && i < 12; i++) { o.stray = this.open(g.world.firePos, 22, WALL_R - 10, 2); if (flat(o.stray, this.flock.pasture) > 28) break; }
    o.target = null;
  }

  private strayCheck(o: Goat, centre: THREE.Vector3, day: boolean): void {
    const g = this.g, who = this.herder;
    if (!day) { o.stray = null; return; } // it finds its own way home for the night
    if (o.voice > 9) o.voice = rand(4, 9);
    if (!this.strayTold && who && flat(o.pos, centre) > 24 && flat(g.ppos, who.pos) < 26 && g.handsFree()) {
      this.strayTold = true;
      this.sign = { who, act: 'count', look: centre.clone(), t: 9 };
      g.ui.toast(`The herder counts on their fingers, and counts again. <b>One goat is missing.</b> There is bleating somewhere to the ${compassWords({ x: o.pos.x - g.ppos.x, z: o.pos.z - g.ppos.z })}. Get behind it, and it will walk ahead of you.`);
    }
    if (flat(o.pos, centre) < 9 && (o.pushed > 0 || flat(o.pos, g.ppos) < 12) && this.strayDay === g.day) {
      o.stray = null; o.target = null;
      if (who) this.sign = { who, act: 'heart', look: g.ppos, t: 4.5 };
      if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 4); else g.addAwe(2);
      g.ui.toast(`The stray trots in among the others as if it had never been gone. The herder laughs, and touches a hand to their heart.${g.path === 'wanderer' ? ' <b>Trust +4</b>' : ''}`);
    }
  }

  /* ------------------------------------------------------------ dogs */

  private updateDog(d: Dog, dt: number, danger: THREE.Vector3[]): void {
    const g = this.g, i = this.dogs.indexOf(d);
    // The last one is the herder's, where there is one; the others go about with people you know.
    if (this.herder && i === this.dogs.length - 1) d.owner = this.herder;
    else if (!d.owner || !g.npcs.includes(d.owner as Npc)) d.owner = g.npcs.filter((n) => n.role !== 'firekeeper')[i * 2] ?? g.npcs[0] ?? null;
    const own = d.owner, inside = !!own && (('inside' in own && !!own.inside) || !own.rig.root.visible);
    const by = own && !inside ? own.pos : g.world.firePos, you = flat(d.pos, g.ppos), yours = you < 22 && !g.interior && g.mode === 'play';
    // Once roused it keeps hold of the scent a little further out, so a wolf on the edge of it does not switch the dog on and off.
    const nose = d.alert > 0.4 ? NOSE + 10 : NOSE, him = this.seen(d, dt);
    const foe = this.nearest(d.pos, danger, nose) ?? this.nearest(by, danger, nose) ?? him;
    d.alert += ((foe ? 1 : 0) - d.alert) * Math.min(1, dt * 5);
    d.bark = Math.max(0, d.bark - dt * 5);
    if ((d.bolt -= dt) > 0) {
      const a = Math.atan2(d.pos.x - g.ppos.x, d.pos.z - g.ppos.z);
      this.go(d, new THREE.Vector3(d.pos.x + Math.sin(a) * 4, 0, d.pos.z + Math.cos(a) * 4), 5, 0.3, dt);
      d.wait = 4;
      this.place(d, dt);
      return;
    }
    if (foe) {
      // Between it and whoever it has to look after; and never quite within its reach.
      const guard = yours && flat(g.ppos, foe) < flat(by, foe) ? g.ppos : by, gap = flat(guard, foe) || 1;
      const out = Math.min(4 + i * 0.8, gap * 0.45), side = (i - 1) * 1.4, ux = (foe.x - guard.x) / gap, uz = (foe.z - guard.z) / gap;
      const hold = new THREE.Vector3(guard.x + ux * out - uz * side, 0, guard.z + uz * out + ux * side), near = flat(d.pos, foe);
      // Him it will not go near at all, wherever its person walks: it keeps a wide ring round him and barks from there.
      const ring = foe === him ? 6 : 0, hd = flat(hold, foe);
      if (hd < ring) { const k = ring / (hd || 1); hold.set(foe.x + (hold.x - foe.x) * k, 0, foe.z + (hold.z - foe.z) * k); }
      // Too near: it gives ground backwards, still facing it, and only turns and runs with it all but on top of it.
      // (Him it holds off at `ring`, well outside this, so it does not shuttle between the two.)
      const was = d.face, back = near < 4.5 && near > 1.8;
      let ax = foe === him ? (d.pos.x - foe.x) / (near || 1) : -ux, az = foe === him ? (d.pos.z - foe.z) / (near || 1) : -uz;
      // Backed against a wall by him, it gets out along it rather than standing there.
      if (foe === him) for (const k of [0, 0.8, -0.8, 1.5, -1.5]) {
        const a = Math.atan2(ax, az) + k, x = d.pos.x + Math.sin(a) * 3, z = d.pos.z + Math.cos(a) * 3;
        if (g.world.nav.open(x, z) && Math.hypot(x - foe.x, z - foe.z) > near + 1) { ax = Math.sin(a); az = Math.cos(a); break; }
      }
      // On the wrong side of him: round him at the edge of that ring, not past him.
      if (ring) {
        const ad = Math.atan2(d.pos.x - foe.x, d.pos.z - foe.z), off = Math.atan2(Math.sin(Math.atan2(hold.x - foe.x, hold.z - foe.z) - ad), Math.cos(Math.atan2(hold.x - foe.x, hold.z - foe.z) - ad));
        if (Math.abs(off) > 0.7) { const a = ad + Math.sign(off) * 0.7, r = Math.max(ring + 1.5, near); hold.set(foe.x + Math.sin(a) * r, 0, foe.z + Math.cos(a) * r); }
      }
      // Backing is a step straight back, still facing it (turning to walk off and turning back again went nowhere).
      let there = false;
      // Keeping pace with its person a few steps from its place, it never got there and so never looked: now it stops
      // every few steps and stands stiff, staring at it, then trots on.
      d.stare = (d.stare + dt) % 2.6;
      const halt = !back && near >= 4.5 && d.stare > 1.7 && flat(d.pos, hold) < 4;
      if (back) {
        const x = d.pos.x + ax * 2 * dt, z = d.pos.z + az * 2 * dt;
        if (g.world.nav.open(x, z)) { d.pos.x = x; d.pos.z = z; d.sp = -2; } else there = true;
        d.face = was;
      } else there = halt || (near < 4.5
        ? this.go(d, new THREE.Vector3(d.pos.x + ax * 3, 0, d.pos.z + az * 3), 3.4, 0.2, dt)
        : this.go(d, hold, flat(d.pos, hold) > 3 ? 5.2 : 1.6, ring ? 2 : 0.8, dt)); // near enough its place by him to stand and face him
      if (there || back) d.face = turn(d.face, Math.atan2(foe.x - d.pos.x, foe.z - d.pos.z), dt * 9);
      // A run of barks, then a stiff silence, listening.
      if (d.hush > 0) d.hush -= dt;
      else if ((d.next -= dt) <= 0) {
        d.bark = 1; d.next = rand(0.28, 0.62);
        g.sound.play('bark', { at: d.pos, vol: 0.9, carry: 18, rate: 0.92 + i * 0.09 });
        if (++d.burst >= 9) { d.burst = 0; d.hush = rand(4, 9); g.sound.play('growl', { at: d.pos, vol: 0.4, carry: 6, rate: 1.5 }); }
      }
      if (foe !== him && !g.done.has('dogs') && g.mode === 'play' && !g.interior && you < 45) {
        g.done.add('dogs');
        g.ui.toast(`${own && 'name' in own ? `${own.name}'s dog` : 'The dog'} is up, stiff-legged, barking to the ${compassWords({ x: foe.x - d.pos.x, z: foe.z - d.pos.z })}. <b>It has smelled something you have not seen yet.</b>`, 'now');
      }
      this.place(d, dt, { alert: d.alert, bark: d.bark, look: 0, bristle: d.alert });
      return;
    }
    d.burst = 0; d.hush = 0;
    const night = g.isNight(), spot = new THREE.Vector3(by.x + Math.cos(d.side) * 1.7, 0, by.z + Math.sin(d.side) * 1.7);
    if (by === g.world.firePos) spot.set(by.x + Math.cos(d.side) * 3.2, 0, by.z + Math.sin(d.side) * 3.2);
    const far = flat(d.pos, spot);
    if (d.target || far > 4.5) {
      d.target = spot;
      if (this.go(d, spot, far > 9 ? 4.4 : 2.2, 0.7, dt)) { d.target = null; d.wait = rand(5, 14); }
    } else if ((d.wait -= dt) <= 0) { d.side = rand(0, TAU); d.wait = rand(8, 20); d.target = spot; }
    // Somebody about to tread on it: it gets up and shifts.
    const still = !d.target && !this.crowd.some((p) => flat(p, d.pos) < 0.6), friend = still && yours && you < 4;
    if (friend) d.face = turn(d.face, Math.atan2(g.ppos.x - d.pos.x, g.ppos.z - d.pos.z), dt * 2.5);
    this.place(d, dt, { lie: still && !friend && (night || d.wait > 6) ? 1 : 0, wag: friend ? 1 : 0, look: friend ? 0 : undefined });
  }

  /** Sovereign, if this dog can see him: in the open, near enough, and nothing built in between. A tribesman standing there is nothing to it. */
  private seen(d: Dog, dt = 0): THREE.Vector3 | null {
    const at = this.g.sovereignForm?.at;
    if (!at || flat(d.pos, at) > (d.alert > 0.4 ? EYE + 7 : EYE)) { d.saw = 0; return null; }
    // Round a corner for a moment, it knows he is still there and keeps on: it does not fall quiet and start again.
    if (this.g.world.nav.clearLine(d.pos.x, d.pos.z, at.x, at.z)) d.saw = 3;
    else d.saw = Math.max(0, d.saw - dt);
    return d.saw > 0 ? at : null;
  }

  /* ------------------------------------------------------------ the ox team */

  /**
   * Is (x, z) within `pad` of the ox team: the cart and its pole, the pair at the yoke (or being brought to it), and each
   * ox out grazing. Nobody picks a place to stand there: not among the oxen while the yoke goes on, nor between their
   * rumps and the cart while the sacks go on and off.
   */
  inTeam(x: number, z: number, pad = 0.4): boolean {
    const t = this.team;
    if (!t.wagon) return false;
    const sn = Math.sin(t.face), c = Math.cos(t.face), dx = x - t.pos.x, dz = z - t.pos.z;
    const along = dx * sn + dz * c, across = dx * c - dz * sn;
    // Out of the yoke the pole lies bare; in it (or with the yoke coming), the pair stands at its end with their heads beyond.
    const head = t.state === 'loose' ? HITCH + 0.3 : HITCH + 1.6;
    if (along > -1.6 - pad && along < head + pad && Math.abs(across) < 1.5 + pad) return true;
    return this.oxen.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 1.6 + pad);
  }

  /** Where each ox grazes when it is out of the yoke: worked out as they are let out (`team.rest`), the left one first. */
  private loosePlace(s: number, out: THREE.Vector3): THREE.Vector3 {
    const t = this.team, f = HITCH + 2.6, sn = Math.sin(t.face), c = Math.cos(t.face);
    out.set(t.pos.x + sn * f + c * s * 1.9, 0, t.pos.z + c * f - sn * s * 1.9);
    // Not on the storehouse steps, nor against a wall, nor on top of each other, nor in anybody's doorway.
    // And with room at its head for the driver who comes for it, on its own side (`headRoom`); else they go round for it.
    const free = (x: number, z: number) => this.g.world.isClear(x, z, 1.3) && !this.g.inDoorway(x, z, 1.3) && (s < 0 || Math.hypot(x - t.rest[0].x, z - t.rest[0].z) > 2.4) && Math.hypot(x - t.pos.x, z - t.pos.z) > 3.4
      && this.headRoom(s, _d.set(x, 0, z), t.face + s * 0.7);
    // Nor just behind a house: every morning they would be led the long way round it. When the pole points at a wall (the
    // store door, where the day's last load came off), ahead is that house, so the search goes on round beside and behind
    // the cart; if nowhere is a short walk, the shortest walk found.
    const yoke = this.yokePlace(s, new THREE.Vector3()), at = out.clone();
    let best = Infinity, asked = 0;
    for (let i = 0; i < 260 && asked < 24; i++) {
      const a = t.face + i * 2.4, q = Math.sqrt(i) * 0.9, x = at.x + Math.sin(a) * q, z = at.z + Math.cos(a) * q;
      if (!free(x, z)) continue;
      asked++;
      const straight = Math.hypot(x - yoke.x, z - yoke.z), walk = this.walk(x, z, yoke.x, yoke.z, 1);
      if (walk < straight + 5) return out.set(x, 0, z);
      if (walk < best) { best = walk; out.set(x, 0, z); }
    }
    return out;
  }
  /** Metres on foot from a to b for somebody that wide; no way there counts as 60 more. */
  private walk(ax: number, az: number, bx: number, bz: number, size: 1 | 2): number {
    const { way, short } = this.g.world.nav.path(ax, az, bx, bz, size);
    let d = short ? 60 : 0, x = ax, z = az;
    for (let i = 0; i < way.length; i += 2) { d += Math.hypot(way[i] - x, way[i + 1] - z); x = way[i]; z = way[i + 1]; }
    return d;
  }
  /** And where it stands in it. */
  private yokePlace(s: number, out: THREE.Vector3): THREE.Vector3 {
    const t = this.team, sn = Math.sin(t.face), c = Math.cos(t.face);
    return out.set(t.pos.x + sn * HITCH + c * s * 0.5, 0, t.pos.z + c * HITCH - sn * s * 0.5);
  }

  private updateTeam(dt: number): void {
    const g = this.g, t = this.team, day = this.day() && !this.alarm() && g.mode === 'play';
    // The first cart the town builds is theirs: the parked one goes, and stands here instead.
    if (!t.wagon && g.carts.length) {
      const c = g.carts[0];
      c.visible = false;
      g.world.unblock(c.position.x, c.position.z);
      g.clearCartYard();
      t.wagon = M.makeWagon();
      t.wagon.load.visible = false;
      g.outdoor.add(t.wagon.root);
      t.news = g.mode === 'play' && g.met;
    }
    const w = t.wagon, work = !!w && day && !!this.driver && !this.driver.hide && g.fieldSpots().length > 0 && !!g.store;
    t.t += dt;
    let want = 0;
    const next = (s: TeamState) => { t.state = s; t.t = 0; t.stuck = 0; t.wasT = 0; this.yokePlace(0, t.was); t.tight = false; t.led = false; t.lay = 0; g.world.nav.forget(t); if (s === 'loose') [-1, 1].forEach((k, i) => this.loosePlace(k, t.rest[i])); };
    switch (t.state) {
      case 'loose': if (work && t.t > 5) next('yoking'); break;
      case 'yoking': {
        const in_ = this.oxen.every((o, i) => flat(o.pos, this.yokePlace(i * 2 - 1, _d)) < 0.3 && Math.cos(o.face - t.face) > 0.97);
        if (!work) { next('loose'); break; }
        const v = this.driver!;
        // Somebody goes out to them first; they do not yoke themselves. (Nor wait for ever, if the way is blocked.)
        if (!t.led && (this.oxen.some((o) => flat(o.pos, v.pos) < 2.3) || t.t > 25)) {
          t.led = true;
          if (t.news && !g.interior) { t.news = false; g.ui.toast('They bring the two oxen up from the grass and lay a yoke across their necks. <b>From now on the cart goes to the fields, and nobody carries sacks on their back.</b>'); }
        }
        // Their place at the near ox's head can be pressed against a wall; then as near to it as there is room will do.
        if (in_ && (flat(v.pos, this.yokePlace(0, _d)) < 2.4 || (!!v.work && flat(v.pos, v.work.to) < 1.2) || t.t > 60)) t.lay += dt;
        if (t.lay > 3 && t.tip < 0.03) this.toField(next);
        break;
      }
      case 'load': case 'unload':
        if (t.state === 'load' && !t.far && t.t < 9 && !this.day()) { this.toStore(next); break; } // dusk before the sacks are on: they can wait
        if (w && t.t > 9) w.load.visible = t.state === 'load';
        if (t.t > 12) { if (t.state === 'load') this.toStore(next); else if (!work) next('loose'); else if (g.phase < LAST_TRIP) this.toField(next); }
        break;
      default: {
        const front = this.yokePlace(0, new THREE.Vector3()), left = flat(front, t.goal);
        // Done for the day, or trouble: stop where they are only if it is trouble; otherwise finish the trip first.
        if (this.alarm() || !this.driver) break;
        // Dusk, and nothing on the cart yet: home with it empty. Even from a far field, once a trip out has gone on this long.
        if (t.state === 'toField' && (!t.far || t.t > 90) && !this.day()) { this.toStore(next); break; }
        const there = () => {
          if (t.state === 'toField') return next('load');
          if (w && !w.load.visible) return next('loose'); // came home empty
          t.trips++; next('unload');
        };
        if (left < 1.6 || (t.t > 100 && left < 8)) { there(); break; }
        let on = g.world.nav.steer(t, front, t.goal, _s, t.tight ? 1 : 2);
        // No way as wide as the pair: squeeze through where one ox fits.
        if (!on && left >= 7 && !t.tight) { t.tight = true; g.world.nav.forget(t); on = g.world.nav.steer(t, front, t.goal, _s, 1); }
        if (!on && left < 7) { there(); break; }
        const a = Math.atan2(_s.x - front.x, _s.z - front.z), ahead = g.mode === 'play' && !g.interior
          && flat(g.ppos, front) < 3.4 && Math.cos(Math.atan2(g.ppos.x - front.x, g.ppos.z - front.z) - t.face) > 0.6;
        const x = front.x, z = front.z, h = turn(t.face, a, 1), off = Math.atan2(Math.sin(h - t.face), Math.cos(h - t.face));
        // They stop for you, but not for good: then you are shouldered aside.
        t.hold = ahead ? t.hold + dt : Math.max(0, t.hold - dt * 0.5);
        // Nor do they walk down somebody caught in a narrow place, unless it takes too long.
        t.wait = Math.max(0, t.wait - dt); t.waited = t.wait > 0 ? t.waited + dt : Math.max(0, t.waited - dt * 0.5);
        // And they set off when the driver has come up from the tail of the cart to their heads.
        const give = (t.wait > 0 && t.waited < 4) || (t.t < 7 && t.sp < 0.3 && flat(this.driver.pos, front) > 2.4);
        want = (ahead && t.hold < 5) || give ? 0 : Math.abs(off) > 1.2 ? 0.7 : 1.15;
        // The pair leads and the cart is drawn after it; to turn right round they sidle and back it, a step at a time.
        const dir = t.face + Math.max(-2.2, Math.min(2.2, off)), s = t.sp * dt;
        front.x += Math.sin(dir) * s; front.z += Math.cos(dir) * s;
        if (t.ghost > 0) t.ghost -= dt; else this.slip(front, t.tight ? 0.6 : 0.92, x, z, s * 1.5 + dt);
        if (Math.hypot(front.x - x, front.z - z) < s * 0.4 && !ahead && !give) t.stuck += dt; else t.stuck = Math.max(0, t.stuck - dt);
        // Going back and forth is getting nowhere too.
        if (!ahead && !give && (t.wasT += dt) > 9) { if (flat(t.was, front) < 2.5) t.stuck = 9; t.was.copy(front); t.wasT = 0; }
        if (t.stuck > 2.5) { t.stuck = 0; t.ghost = 2.5; g.world.nav.forget(t); }
        t.face = Math.atan2(front.x - t.pos.x, front.z - t.pos.z);
        const px = t.pos.x, pz = t.pos.z;
        t.pos.x = front.x - Math.sin(t.face) * HITCH; t.pos.z = front.z - Math.cos(t.face) * HITCH;
        // Round a corner the cart cuts in behind them: it slides along the wall, not through it.
        if (t.ghost <= 0) {
          const q = _d.copy(t.pos);
          this.slip(q, 0.6, t.pos.x, t.pos.z, dt * 0.9);
          const c = Math.cos(t.face), sn = Math.sin(t.face), over = (q.x - t.pos.x) * c - (q.z - t.pos.z) * sn; // sideways only: the pole does not stretch
          // A corner in front of or behind the cart: the whole team gives, if the oxen have the room.
          const al = (q.x - t.pos.x) * sn + (q.z - t.pos.z) * c;
          if (Math.abs(al) > 1e-3 && g.world.isClear(front.x + sn * al, front.z + c * al, t.tight ? 0.6 : 0.9)) { front.x += sn * al; front.z += c * al; t.pos.x += sn * al; t.pos.z += c * al; }
          t.pos.x += c * over; t.pos.z -= sn * over;
          t.face = Math.atan2(front.x - t.pos.x, front.z - t.pos.z);
        }
        const rolled = (t.pos.x - px) * Math.sin(t.face) + (t.pos.z - pz) * Math.cos(t.face);
        if (w) for (const q of w.wheels) q.rotation.x += rolled / 0.48;
        if ((t.creak -= Math.abs(rolled)) <= 0) { t.creak = rand(1.2, 3); if (!g.interior) g.sound.play('creak', { at: t.pos, vol: 0.35, carry: 4 }); }
      }
    }
    t.sp += (want - t.sp) * Math.min(1, dt * 1.6);
    const loose = t.state === 'loose' || (t.state === 'yoking' && t.lay < 0.8);
    t.tip += ((loose ? 1 : 0) - t.tip) * Math.min(1, dt * 1.8);
    t.pos.y = heightAt(t.pos.x, t.pos.z);
    if (w) {
      const f = heightAt(t.pos.x + Math.sin(t.face) * HITCH, t.pos.z + Math.cos(t.face) * HITCH);
      w.root.position.copy(t.pos);
      // Out of the yoke, the pole's end rests on the ground.
      w.root.rotation.set(Math.atan2(t.pos.y - f, HITCH) + t.tip * 0.35, t.face, 0);
      w.root.visible = g.mode !== 'skip';
    }
    this.oxen.forEach((o, i) => {
      const s = i * 2 - 1, inYoke = t.state !== 'loose' && t.state !== 'yoking';
      if (inYoke) {
        const x = o.pos.x, z = o.pos.z;
        this.yokePlace(s, o.pos);
        o.face = t.face;
        const on = (o.pos.x - x) * Math.sin(o.face) + (o.pos.z - z) * Math.cos(o.face);
        o.sp = dt > 0 ? Math.min(2, Math.hypot(o.pos.x - x, o.pos.z - z) / dt) * (on < 0 ? -1 : 1) : 0;
        this.place(o, dt, { look: 0 });
        return;
      }
      const out = t.state === 'loose' || !t.led;
      const at = this.goSlow(o, out ? t.rest[i] : this.yokePlace(s, new THREE.Vector3()), dt);
      if (at) o.face = turn(o.face, t.face + (out ? s * 0.7 : 0), dt * 2);
      this.place(o, dt, { graze: at && out && this.day() ? 1 : 0, lie: at && out && !this.day() ? 1 : 0 });
    });
    const v = this.driver;
    if (!v) return;
    // At the head of the near ox on the road; at the tail of the cart when there are sacks to shift.
    const sn = Math.sin(t.face), c = Math.cos(t.face), busy = t.state === 'load' || t.state === 'unload', roll = t.sp > 0.3;
    // They keep to the side they are on, the near ox or the off one, rather than cross through the pair.
    const vx = v.pos.x - t.pos.x, vz = v.pos.z - t.pos.z, across = vx * c - vz * sn, before = vx * sn + vz * c;
    if (Math.abs(across) > 0.4 && (t.state !== 'yoking' || t.lay > 0)) t.hand = across < 0 ? -1 : 1;
    // Where a wall leaves no room beside the ox, they lead from in front until there is room again, on either side.
    const shut = (k: number) => [-0.8, 0.6, 1.6, 3].some((f) => !g.world.isClear(t.pos.x + sn * (HITCH + f) + c * 1.55 * k, t.pos.z + c * (HITCH + f) - sn * 1.55 * k, 0.35));
    let tight = roll && !busy && shut(t.hand);
    if (tight && before > HITCH + 1.8 && !shut(-t.hand)) { t.hand = -t.hand; tight = false; }
    t.lead = tight ? 1.5 : Math.max(0, t.lead - dt);
    const lead = !busy && t.lead > 0;
    const f = busy ? -1.7 : lead ? HITCH + 2 : HITCH + 0.6 + (roll ? 1 : 0), side = busy || lead ? 0 : 1.55 * t.hand;
    if (t.state === 'loose' && !work) { v.work = undefined; return; }
    if (t.state === 'yoking') {
      // Their side is the one with room at the ox's head once it is in the yoke: by a hut wall the other ox is gone to, or
      // they stood a minute pressed against the wall a metre short of it (Epoch III, about one first yoking in ten).
      if (t.lay === 0 && !this.headRoom(t.hand) && this.headRoom(-t.hand)) t.hand = -t.hand;
      // Out to the near ox, along at its head, and then the yoke goes on.
      const h = t.hand, o = this.oxen[h > 0 ? 1 : 0], at = this.yokePlace(h, new THREE.Vector3()), there = flat(o.pos, at) < 0.6, face = there ? t.face : o.face;
      const by = new THREE.Vector3(o.pos.x + Math.sin(face) * 0.8 + Math.cos(face) * 1.05 * h, 0, o.pos.z + Math.cos(face) * 0.8 - Math.sin(face) * 1.05 * h);
      v.work = { to: by, sp: t.led ? Math.min(2, Math.max(0.9, flat(v.pos, by) * 1.2)) : 2.2, look: this.yokePlace(0, new THREE.Vector3()), act: t.lay > 0 ? 'build' : undefined };
      return;
    }
    const to = new THREE.Vector3(t.pos.x + sn * f + c * side, 0, t.pos.z + c * f - sn * side), d = flat(v.pos, to);
    v.work = { to, sp: Math.min(3, Math.max(0.9, d * 1.15)), look: busy ? t.pos : new THREE.Vector3(to.x + sn, 0, to.z + c), act: busy ? 'gather' : undefined };
  }

  /**
   * Room for the driver at the head of the ox on side `h`: walls, the fire and the fence, not the team. By default the ox
   * stands in the yoke; or it stands at `at`, facing `face`.
   */
  private headRoom(h: number, at?: THREE.Vector3, face = this.team.face): boolean {
    const nav = this.g.world.nav, a = at ?? this.yokePlace(h, _d), sn = Math.sin(face), c = Math.cos(face), was = nav.standing;
    nav.standing = null;
    try { return this.g.world.open(a.x + sn * 0.8 + c * 1.05 * h, a.z + c * 0.8 - sn * 1.05 * h); } finally { nav.standing = was; }
  }

  /** Into the yoke or out of it: a straight line, the last step sideways, as cattle are pushed. */
  private goSlow(o: Animal, to: THREE.Vector3, dt: number): boolean {
    const d = flat(o.pos, to);
    // `go` also gives up when there is no way round: then the last of it is a straight line too.
    if (d > 2.2 && !this.go(o, to, 1.05, 0.12, dt, 1)) return false;
    if (d < 0.06) return true;
    const s = Math.min(d, dt * 0.75);
    o.pos.x += ((to.x - o.pos.x) / d) * s; o.pos.z += ((to.z - o.pos.z) / d) * s;
    o.sp = s / Math.max(dt, 1e-4);
    o.face = turn(o.face, this.team.face, dt * 2.5);
    return false;
  }

  private toField(next: (s: TeamState) => void): void {
    const g = this.g, t = this.team, all = g.fieldSpots(), store = g.store!.door;
    // A different field each trip, the ones with the shortest way there first: a palisade can make a near field a long walk.
    const walk = (f: THREE.Vector3, size: 1 | 2) => { const to = this.beside(f, store, 3.6); return this.walk(store.x, store.z, to.x, to.z, size); };
    const by = [...all].sort((a, b) => flat(a, store) - flat(b, store)).slice(0, 9).map((f) => ({ f, d: walk(f, 2), foot: walk(f, 1) })).sort((a, b) => a.d - b.d);
    // One right by the store door needs no cart: those sacks are carried over. Measured on foot: a gap too narrow for the
    // pair makes their way long, but not a man's with a sack (and the team would squeeze round to it for a minute, then
    // be home in three seconds).
    const off = by.filter((o) => o.foot > 10), all_ = off.length ? off : by, day = all_.filter((o) => o.d <= DAY_WALK);
    t.far = !day.length; // every field is a long way out: the nearest, and they see it through even if it gets late
    const near = (t.far ? all_.slice(0, 1) : day.slice(0, 5)).map((o) => o.f);
    t.field = near[t.trips % near.length];
    t.goal.copy(this.beside(t.field, store, 3.6));
    next('toField');
  }
  private toStore(next: (s: TeamState) => void): void {
    const store = this.g.store!;
    const d = store.door.clone().sub(store.pos).setY(0).normalize();
    this.team.goal.copy(this.beside(store.door.clone().addScaledVector(d, 2.2), this.g.world.firePos, 0.5));
    next('toStore');
  }
  /** Clear ground about `r` from `p`, on the side toward `from`. */
  private beside(p: THREE.Vector3, from: THREE.Vector3, r: number): THREE.Vector3 {
    const a0 = Math.atan2(from.z - p.z, from.x - p.x);
    for (let i = 0; i < 24; i++) {
      const a = a0 + Math.ceil(i / 2) * 0.4 * (i % 2 ? 1 : -1), q = r + Math.floor(i / 8) * 1.2, x = p.x + Math.cos(a) * q, z = p.z + Math.sin(a) * q;
      if (this.g.world.isClear(x, z, 1)) return new THREE.Vector3(x, heightAt(x, z), z);
    }
    return p.clone();
  }
}
