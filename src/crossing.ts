/**
 * The way to a land over the sea: a jetty you can walk out on, and the ship that lies beside it. You step aboard, she sails
 * out into sea fog with you walking about on her deck, and in the fog one land's game is put away and the next one's takes over
 * (main.ts, moveOn). The ship, her crew and this object are handed from one game to the other, so nothing aboard changes.
 */
import * as THREE from 'three';
import * as M from './models';
import { heightAt, smoothstep, WATER_Y } from './noise';
import { seaLook } from './water';
import type { Cand, Game } from './game';

type Flat = { x: number; z: number };
/** From a thing's own directions (z ahead of it, turned by `yaw`, standing at `o`) to the world's, and back. */
export const toWorld = (o: Flat, yaw: number, lx: number, lz: number): Flat => { const c = Math.cos(yaw), s = Math.sin(yaw); return { x: o.x + lx * c + lz * s, z: o.z - lx * s + lz * c }; };
export const toLocal = (o: Flat, yaw: number, p: Flat): Flat => { const c = Math.cos(yaw), s = Math.sin(yaw), dx = p.x - o.x, dz = p.z - o.z; return { x: dx * c - dz * s, z: dx * s + dz * c }; };
/** Out of a round thing at (x, z), both in the same directions. */
const clear = (p: Flat, x: number, z: number, r: number): void => {
  const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
  if (d < r && d > 1e-4) { p.x = x + (dx / d) * r; p.z = z + (dz / d) * r; }
};

/* ------------------------------------------------------------ the jetty */

/** The top of its boards; how far the boards up to it reach inland; and where along it a ship is boarded. */
const TOP = WATER_Y + 0.79, RAMP = 1.4, STEP = 8.6;

/** A pier (models.ts, makePier) that carries you: up the gangway at its landward end, out to its end, and off nowhere else. */
export class Jetty {
  /** You are on it. */
  on = false;
  constructor(g: Game, readonly at: Flat, readonly yaw: number, /** Which side of it a ship of ours lies. */ readonly side: 1 | -1) {
    const foot = this.spot(0, -RAMP), way = M.make5('gangway');
    way.position.set(at.x, TOP, at.z);
    way.rotation.set(-Math.asin(THREE.MathUtils.clamp((TOP - heightAt(foot.x, foot.z)) / 1.5, -0.9, 0.9)), yaw, 0, 'YXZ');
    g.outdoor.add(way);
  }

  spot(lx: number, lz: number): Flat { return toWorld(this.at, this.yaw, lx, lz); }
  /** Where a ship of ours lies. */
  berth(): Flat { return this.spot(this.side * 3.75, 10); }

  /** Its height at a spot on it, or null off it. */
  top(p: Flat): number | null {
    const q = toLocal(this.at, this.yaw, p);
    if (Math.abs(q.x) > 1.3 || q.z < -RAMP || q.z > 14) return null;
    return q.z >= 0 ? TOP : THREE.MathUtils.lerp(heightAt(p.x, p.z), TOP, (q.z + RAMP) / RAMP);
  }

  /** Keep you on it, or out from under it. True while it is what you stand on. */
  keep(p: Flat): boolean {
    const q = toLocal(this.at, this.yaw, p);
    if (this.on && (q.z < -RAMP || q.z > 15 || Math.abs(q.x) > 2.5)) this.on = false;
    if (!this.on) {
      if (Math.abs(q.x) < 1.2 && q.z >= -RAMP && q.z < -0.5) this.on = true;
      else if (Math.abs(q.x) < 1.75 && q.z >= -0.5 && q.z < 14.4) { q.x = q.x < 0 ? -1.75 : 1.75; Object.assign(p, this.spot(q.x, q.z)); return false; }
      else return false;
    }
    for (const z of [3, 3.75]) clear(q, 0.6, z, 0.75);
    for (const z of [9.6, 10.6, 11.6]) clear(q, -0.6, z, 0.65);
    q.x = THREE.MathUtils.clamp(q.x, -1, 1);
    q.z = Math.min(q.z, 13.5);
    Object.assign(p, this.spot(q.x, q.z));
    return true;
  }

  ground(p: Flat): number | null { return this.on ? this.top(p) : null; }
}

/* ------------------------------------------------------------ the ship */

const DECK = 0.75, L = 7, TOP_SPEED = 4;
/** How far she sails in each land before the fog has closed, and from how far out she comes in. */
const OUT = 75, IN = 95;
/** Seconds: when the fog has quite closed, when the other land may take over, when it has opened again. */
const CLOSED = 17, SWAP = 24, OPEN = 16;
const HOP = 1.1;
/** The time of day when she comes out of the fog. */
const DAWN = 0.15;
/** Half the width of her deck at z (art/build_epoch5.py, voyager). */
const half = (z: number): number => 2.25 * Math.max(0, 1 - Math.abs(z / L) ** 2.8) ** 0.7 + 0.05;

interface Mate { rig: M.HumanRig; look: Parameters<typeof M.makeHuman>[0]; x: number; z: number; face: number; walk: number; /** Going ashore: how far through the hop, and where to after it. */ hop: number; from: THREE.Vector3; path: Flat[] | null }

export class Crossing {
  readonly root = new THREE.Group();
  /** Waiting for you; sailing out; coming in; tied up at the other end. */
  stage: 'berth' | 'out' | 'in' | 'moored' = 'berth';
  /** Seconds into this stage. */
  t = 0;
  mist = 0;
  /** 0..1: a bank of fog right over the deck, so thick you can't see your own hands. One land gives way to the other in it. */
  bank = 0;
  private closing = false;
  /** The night in the fog has gone by. */
  private dawn = false;
  speed = 0;
  aboard = false;
  x = 0;
  z = 0;
  yaw = 0;
  private gone = 0;
  private left = 0;
  private clock = 0;
  private hop: { t: number; from: THREE.Vector3; to: Flat; ashore: boolean } | null = null;
  private crew: Mate[] = [];
  private young: Mate[] = [];
  private creak = 2;

  constructor(private g: Game, private jetty: Jetty) {
    this.root.rotation.order = 'YXZ';
    const hull = M.make5('voyager');
    this.root.add(hull);
    const mate = (skin: number, fur: number, hair: number, scale: number, x: number, z: number, face: number, more: { beard?: boolean; female?: boolean } = {}): Mate => {
      const look = { skin, fur, hair, scale, ...more }, rig = M.makeHuman(look);
      rig.root.position.set(x, DECK, z);
      rig.root.rotation.y = face;
      this.root.add(rig.root);
      return { rig, look, x, z, face, walk: 0, hop: 0, from: new THREE.Vector3(), path: null };
    };
    this.crew = [mate(0x9c6a45, 0x5e4a36, 0x2a1e16, 0.98, 0.9, -5.2, 0, { beard: true }), mate(0xb07a52, 0x7a5a3c, 0x1e1712, 0.95, -1, 0.1, 0.6, { beard: true })];
    this.young = [mate(0xb98557, 0x6e4a2e, 0x2a1e16, 0.86, -0.95, 4.1, 0.3, { female: true }), mate(0xa67248, 0x7a5a3c, 0x1c1410, 0.84, 0.75, 4.7, -0.4), mate(0xc48a5e, 0x5e4a36, 0x3a2a1c, 0.8, 0.25, 3.1, 0.1, { female: true })];
    this.lie(jetty.berth(), jetty.yaw);
    g.outdoor.add(this.root);
    this.place();
    seaLook.sea.value.set(1, 0, 0, 0);
  }

  private lie(p: Flat, yaw: number): void { this.x = p.x; this.z = p.z; this.yaw = yaw; }

  /** Whether you are hers to carry: on deck, or stepping on or off. */
  get holds(): boolean { return this.aboard || !!this.hop; }
  get hopping(): boolean { return !!this.hop; }
  /** The fog is still thick enough that nothing should be announced. */
  fogged(): boolean { return this.stage === 'out' || (this.stage === 'in' && this.t < OPEN - 1); }
  /** Asked for when the other land is built: once all is hidden but the ship the last of the fog closes over her too, and then that land may take over. */
  ready(): boolean {
    this.closing ||= this.stage === 'out' && this.t > SWAP && this.mist >= 1 && this.dawn;
    return this.closing && this.bank >= 1;
  }
  /** 0 before you sail, 0.5 in the thick of the fog, 1 when it has lifted, and over 1.6 some way on: what the years count by. */
  way(): number {
    return this.stage === 'berth' ? 0 : this.stage === 'out' ? 0.5 * Math.min(1, this.t / SWAP) : this.stage === 'in' ? (this.t < OPEN ? 0.5 + (0.5 * this.t) / OPEN : 1 + (this.t - OPEN) / 9) : 2;
  }

  /** Before you move: she does, and you with her. */
  update(dt: number): void {
    const g = this.g, x0 = this.x, z0 = this.z;
    this.t += dt; this.clock += dt;
    this.bank = THREE.MathUtils.clamp(this.bank + (this.closing ? dt : this.t > 0.7 ? -dt : 0) / 2, 0, 1);
    if (this.stage === 'out') {
      this.mist = smoothstep(3, CLOSED, this.t);
      if (this.t > 1.5) this.speed = Math.min(TOP_SPEED, this.speed + dt * 0.5);
      const on = this.speed * dt;
      // Once nothing shows but the water, she can sail as long as she has to: the water goes by, and she stays in the land.
      if (this.gone < OUT || this.mist < 1) { this.gone += on; this.ahead(on); } else seaLook.sail(this.yaw, on);
    } else if (this.stage === 'in') {
      this.mist = 1 - smoothstep(4, OPEN, this.t);
      this.speed = Math.min(TOP_SPEED, Math.sqrt(0.32 * this.left) + 0.05);
      const on = Math.min(this.left, this.speed * dt);
      this.left -= on; this.ahead(on);
      if (this.left < 0.01) { this.stage = 'moored'; this.t = 0; this.mist = 0; g.sound.play('knock', { at: this.root.position, vol: 0.6, carry: 8, rate: 0.6 }); }
    } else this.speed = Math.max(0, this.speed - dt);
    if (this.aboard) { g.ppos.x += this.x - x0; g.ppos.z += this.z - z0; }
    if (this.hop && (this.hop.t += dt) >= HOP) {
      const h = this.hop;
      this.hop = null;
      g.ppos.x = h.to.x; g.ppos.z = h.to.z;
      if (h.ashore) this.jetty.on = true;
      else { this.aboard = true; this.stage = 'out'; this.t = 0; this.castOff(); }
    }
    if (this.speed > 0.5 && (this.creak -= dt) < 0) { this.creak = 2.5 + Math.random() * 3; g.sound.play('creak', { at: this.root.position, vol: 0.5, carry: 9, rate: 0.6 + Math.random() * 0.2 }); }
    this.place();
    this.updateCrew(dt);
    if (this.stage === 'moored') this.goAshore(dt);
  }

  private ahead(m: number): void { this.x += Math.sin(this.yaw) * m; this.z += Math.cos(this.yaw) * m; }

  private place(): void {
    const r = this.root, way = this.speed / TOP_SPEED;
    r.position.set(this.x, WATER_Y + 0.05 + Math.sin(this.clock * 1.2) * 0.05, this.z);
    r.rotation.set(Math.sin(this.clock * 0.8) * 0.006 * (1 + way), this.yaw, Math.sin(this.clock) * 0.014 * (1 + way * 0.7));
    r.updateMatrixWorld(true);
    seaLook.ship.value.set(this.x, this.z, Math.sin(this.yaw), Math.cos(this.yaw));
    seaLook.way.value = way;
  }

  private castOff(): void {
    const g = this.g;
    g.sound.play('creak', { at: this.root.position, vol: 0.8, carry: 10, rate: 0.7 });
    g.ui.toast('The ropes come in over the side. The one at the steering oar says a word to the sea, and drops a pinch of meal in it. Ahead there is <b>fog on the water</b>, and nobody seems to mind.', 'big');
  }

  /** After the day's weather: out here it is hers. And whenever you sailed, a night goes by in the fog, and it is early morning when it lifts. */
  weather(dt: number): void {
    if (this.stage !== 'out' && this.stage !== 'in') return;
    const g = this.g;
    g.days.mist = this.mist;
    if (this.stage !== 'out' || this.mist < 1) return;
    const to = (DAWN - g.phase + 1) % 1, by = dt * 0.14;
    // From then on it is held there (the day's own clock goes on by itself), however long the new land takes to build.
    this.dawn ||= to <= by || to > 0.99;
    g.phase = this.dawn ? DAWN : (g.phase + by) % 1;
  }

  /* ---------------------------------------- you, on her */

  keep(p: Flat): boolean {
    if (this.hop) {
      const k = smoothstep(0, 1, this.hop.t / HOP), h = this.hop;
      p.x = THREE.MathUtils.lerp(h.from.x, h.to.x, k); p.z = THREE.MathUtils.lerp(h.from.z, h.to.z, k);
      return true;
    }
    if (!this.aboard) return false;
    const q = toLocal(this, this.yaw, p);
    clear(q, 0, 0.6, 0.5);
    for (const s of [-1, 1]) for (const z of [-3.4, -2.7]) clear(q, s * 1.4, z, 0.8);
    for (const m of [...this.crew, ...this.young]) if (!m.path) clear(q, m.x, m.z, 0.6);
    q.z = THREE.MathUtils.clamp(q.z, -L * 0.85, L * 0.85);
    const side = half(q.z) - 0.52;
    q.x = THREE.MathUtils.clamp(q.x, -side, side);
    Object.assign(p, toWorld(this, this.yaw, q.x, q.z));
    return true;
  }

  /** The deck under (x, z), moving as she does. */
  private deck(p: Flat): number {
    const q = toLocal(this, this.yaw, p);
    return new THREE.Vector3(q.x, DECK, q.z).applyMatrix4(this.root.matrixWorld).y;
  }

  ground(p: Flat): number | null {
    const h = this.hop;
    if (h) {
      const k = Math.min(1, h.t / HOP), end = h.ashore ? TOP : this.deck(h.to);
      return THREE.MathUtils.lerp(h.from.y, end, k) + 0.85 * 4 * k * (1 - k); // over her rail
    }
    return this.aboard ? this.deck(p) : null;
  }

  /** On deck, level with where the pier is boarded from. */
  private rail(): Flat {
    const q = toLocal(this, this.yaw, this.jetty.spot(0, STEP));
    return toWorld(this, this.yaw, Math.sign(q.x) * (half(q.z) - 0.6), q.z);
  }

  interactions(cand: Cand): void {
    const g = this.g, step = (to: Flat, ashore: boolean) => () => { this.aboard = false; this.jetty.on = false; this.hop = { t: 0, from: g.ppos.clone(), to, ashore }; };
    const far = (p: Flat) => Math.hypot(p.x - g.ppos.x, p.z - g.ppos.z);
    if (this.hop) return;
    if (this.stage === 'berth' && this.jetty.on) cand(far(this.jetty.spot(0, STEP)) - 1, 1.6, () => ({ id: 'aboard', label: 'Go aboard', hold: 0.6, act: 'gather', action: step(this.rail(), false) }), 'aboard');
    if (this.stage === 'moored' && this.aboard) cand(far(this.rail()) - 1, 2.2, () => ({ id: 'ashore', label: 'Step ashore', hold: 0.6, act: 'gather', action: step(this.jetty.spot(this.jetty.side * 0.3, STEP - 0.4), true) }), 'ashore');
  }

  /* ---------------------------------------- from one land's game to the next */

  /** Out of the old game's world, before that is thrown away. Where you stood on her comes back in `enter`. */
  lift(): Flat {
    this.root.removeFromParent();
    return toLocal(this, this.yaw, this.g.ppos);
  }

  /** Into the new game's, out in the bay with her bow to its harbour. Returns by how much everything has turned. */
  enter(g: Game, jetty: Jetty, you: Flat): number {
    const was = { x: this.x, z: this.z }, turn = jetty.yaw + Math.PI - this.yaw, b = jetty.berth();
    this.g = g; this.jetty = jetty;
    this.lie(toWorld(b, jetty.yaw, 0, IN), jetty.yaw + Math.PI);
    seaLook.turn(was, this, turn);
    this.stage = 'in'; this.t = 0; this.left = IN; this.mist = 1; this.bank = 1; this.closing = false;
    // They came aboard in the clothes of the old land, and are in this one's when the bank has gone by (as you are).
    for (const m of [...this.crew, ...this.young]) {
      const old = m.rig.root;
      m.rig = M.makeHuman(m.look);
      m.rig.root.position.copy(old.position);
      m.rig.root.rotation.copy(old.rotation);
      this.root.add(m.rig.root);
      old.removeFromParent();
    }
    g.outdoor.add(this.root);
    Object.assign(g.ppos, toWorld(this, this.yaw, you.x, you.z));
    this.place();
    g.ppos.y = this.deck(g.ppos);
    return turn;
  }

  /* ---------------------------------------- the others aboard */

  private updateCrew(dt: number): void {
    const g = this.g, you = toLocal(this, this.yaw, g.ppos), near = Math.hypot(you.x, you.z) < 16;
    for (const m of [...this.crew, ...this.young]) {
      if (m.path) continue;
      // The young ones watch you come, and then where they are going; the two sailors have work to do.
      const look = this.young.includes(m) && this.stage === 'berth' && near ? Math.atan2(you.x - m.x, you.z - m.z) : m.face;
      const a = look - m.rig.root.rotation.y;
      m.rig.root.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 3);
      const haul = m === this.crew[1] && ((this.stage === 'out' && this.t < 7) || (this.stage === 'in' && this.left < 12));
      M.animateHuman(m.rig, 0, 0, dt, haul ? 1 + this.clock : 0, { act: 'pull' });
    }
  }

  /** Tied up: the young ones are over the side one after another, up the pier and in at the harbour gate. */
  private goAshore(dt: number): void {
    const g = this.g, j = this.jetty, city = g.city5!;
    this.young.forEach((m, i) => {
      if (!m.path) {
        if (this.t < 1.2 + i * 1.5) return;
        m.rig.root.getWorldPosition(m.from);
        const s = g.siege!, at = (far: number, side: number): Flat => ({ x: city.harbour.x + s.out.x * far + s.along.x * side, z: city.harbour.z + s.out.z * far + s.along.z * side });
        m.path = [j.spot(j.side * 0.4, STEP - 0.6), j.spot(0, 1), j.spot(0, -RAMP - 0.4), at(3, 0), at(-14, (i - 1) * 1.6)];
        m.face = m.rig.root.rotation.y + this.yaw;
        g.outdoor.add(m.rig.root);
      }
      const r = m.rig.root, to = m.path[0];
      let going = 0;
      if (m.hop < 1) {
        m.hop = Math.min(1, m.hop + dt / HOP);
        const k = m.hop, e = smoothstep(0, 1, k);
        r.position.set(THREE.MathUtils.lerp(m.from.x, to.x, e), THREE.MathUtils.lerp(m.from.y, TOP, k) + 0.85 * 4 * k * (1 - k), THREE.MathUtils.lerp(m.from.z, to.z, e));
        if (m.hop === 1) m.path.shift();
      } else if (to) {
        const dx = to.x - r.position.x, dz = to.z - r.position.z, d = Math.hypot(dx, dz), sp = 2 + i * 0.12, a = Math.atan2(dx, dz) - m.face;
        r.position.x += (dx / d) * Math.min(d, sp * dt); r.position.z += (dz / d) * Math.min(d, sp * dt);
        r.position.y = j.top(r.position) ?? heightAt(r.position.x, r.position.z);
        m.face += Math.atan2(Math.sin(a), Math.cos(a)) * Math.min(1, dt * 7);
        m.walk += dt * sp * 1.6;
        going = 1;
        if (d < 0.4) m.path.shift();
      } else if (this.unseen(r.position, 14)) r.removeFromParent();
      r.rotation.y = m.face;
      if (r.parent) M.animateHuman(m.rig, m.walk, going, dt, 0, { air: m.hop < 1 ? 1 : 0 });
    });
    // She does not wait: there are other harbours. Nobody sees her go.
    if (!this.holds && this.t > 20 && !j.on && this.young.every((m) => !m.rig.root.parent) && this.unseen(this.root.position, 45)) {
      this.root.removeFromParent();
      seaLook.way.value = 0;
      g.crossing = null;
    }
  }

  private unseen(p: THREE.Vector3, far: number): boolean {
    const g = this.g, d = p.distanceTo(g.ppos);
    return d > far && p.clone().sub(g.camera.position).dot(g.camera.getWorldDirection(new THREE.Vector3())) < d * 0.3;
  }
}
