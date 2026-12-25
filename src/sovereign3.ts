import * as THREE from 'three';
import * as M from './models';
import { heightAt } from './noise';
import type { Trick } from './sovereign';
import type { Game } from './game';

/**
 * Sovereign in Epoch III (PLAN.md section 4, escalation 3): the chase. Built the way `g.rival` is (game.ts: brood,
 * stalk, flee), but he is not one of the town: his own body (sovereignform.ts), out of the dark.
 *
 * - On a night he is due, once you are out in the open, he comes: first he **stalks** from range. He stands dead still
 *   while you look at him and closes in only while you do not.
 * - Then he **hunts**: straight for you, faster than you can run. Caught, he strikes, and enough blows are the usual death.
 *   Your blows only make him give a step.
 * - Three things lose him, and each is counted in his record (sovereign.ts) as the trick that saved you:
 *   **hide** (go into a house), **sight** (get out of his line of sight long enough), **tribe** (get among people).
 *   Then he walks back into the dark, and is gone for the night. At first light he goes in any case, and nothing is counted.
 *
 * Not here yet (S6 part 2): his counters to a trick he has learned, their signs, his cold line, the weaknesses they
 * open, the night he passes up a kill, and the skill the tribe forgets when he catches you. A countered trick still
 * loses him for now.
 *
 * Nothing traps you: he never comes into a house, never during a lesson, a raid, a talk or the arrival, and the night ends.
 */
export type Stage3 = 'stalk' | 'hunt' | 'lost';
/** He comes from this night of the epoch on, every second night, this long after dark (seconds, with you out in it). */
export const FIRST_NIGHT = 2, EVERY_NIGHTS = 2, AFTER_DARK = 30;
/** How far off he stalks, and how close you may come before he hunts; how long he stalks at most. */
export const STALK_R = 30, STALK_NEAR = 14, STALK_FOR = 22;
/** How fast he moves: stalking, hunting (you run at 9) and walking away. */
export const STALK_SPEED = 3.4, HUNT_SPEED = 9.8, LEAVE_SPEED = 2.6;
/** Out of his sight this long, and this far off, and he has lost you; further than LOST_FAR, at once. */
export const BLIND_FOR = 3.5, BLIND_NEAR = 8, LOST_FAR = 70;
/** This many of the town within TRIBE_R of you, and he will not act. */
export const TRIBE_N = 3, TRIBE_R = 9;
/** His blow: reach, wind-up, recovery, and what it does. */
/** Hunting this long without getting nearer, he gives up. */
export const GIVE_UP = 8;
const REACH = 1.7, HIT_R = 2.2, WIND = 0.45, RECOVER = 0.8, BLOW = 48;

const LINES: Record<Trick | 'dawn' | 'gone', string> = {
  hide: 'Nothing comes to the door. Whoever he is, he did not follow you in.',
  sight: 'You have lost him in the dark. Somewhere out there he has stopped, and is listening.',
  tribe: 'He stops short of the people and stands a moment, looking at them. Then he turns and walks back into the dark.',
  dawn: 'Grey light comes up over the roofs, and the man in the dark is gone.',
  gone: 'He stands a long moment where he is. Then he turns, and is gone into the dark.',
};

export class Chase3 {
  stage: Stage3 | null = null;
  /** Where he is, and which way he faces. */
  readonly pos = new THREE.Vector3();
  face = 0;
  /** Seconds in this stage; seconds you have been out of his sight. */
  t = 0;
  blind = 0;
  /** Counts up through a wind-up, then from -RECOVER back to 0; `swung` marks that recovery. */
  wind = 0;
  swung = false;
  /** What lost him this night, if anything did. */
  lostBy: Trick | 'dawn' | 'gone' | null = null;
  /** Seconds out in the dark tonight, before he comes. */
  darkT = 0;
  private walkT = 0;
  private moving = 0;
  /** Seconds left of settling to a stand after he stops; then he is not animated at all. */
  private settle = 0;
  private stuckT = 0;
  /** Nearest he has come while hunting, and seconds since. */
  best = Infinity;
  bestT = 0;
  private side = 0;
  private sideDir = 1;
  private readonly stuckAt = new THREE.Vector3();
  private seenToast = false;
  private readonly away = new THREE.Vector3();
  /** Where he last saw you: he hunts you there, not where you are now. */
  readonly seen = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly step = new THREE.Vector3();

  constructor(private g: Game) {}

  get on(): boolean { return this.stage === 'stalk' || this.stage === 'hunt'; }
  /** He is coming at you now. */
  get hunting(): boolean { return this.stage === 'hunt'; }

  /** Is tonight one he is due, and has he not come yet? */
  due(): boolean {
    const g = this.g;
    return g.epoch === 3 && g.isNight() && g.day >= FIRST_NIGHT && (g.day - FIRST_NIGHT) % EVERY_NIGHTS === 0 && !g.done.has(`sov3:${g.day}`);
  }

  /** Why he cannot start now, or null. */
  blocked(): string | null {
    const g = this.g;
    if (g.mode !== 'play' || g.arrival || g.dead) return 'play';
    if (g.interior) return 'inside';
    if (g.lesson || g.coaching() || g.busy) return 'lesson';
    if (g.foes.raid || g.siege?.alarm || g.rival) return 'raid';
    if (g.modal || g.talking() || g.crossing?.holds) return 'modal';
    return null;
  }

  /** People of the town near enough to you that he will not act in front of them. */
  crowd(): number {
    const g = this.g, near = (p: THREE.Vector3) => Math.hypot(p.x - g.ppos.x, p.z - g.ppos.z) < TRIBE_R;
    return g.npcs.filter((n) => !n.inside && n.rig.root.visible && near(n.pos)).length
      + g.villagers.filter((v) => v.rig.root.visible && !!v.rig.root.parent && near(v.pos)).length;
  }

  /** Can he see you from where he is (nothing standing between)? */
  sees(): boolean {
    const g = this.g;
    return !g.interior && g.world.nav.clearLine(this.pos.x, this.pos.z, g.ppos.x, g.ppos.z);
  }

  /** Could you see him right now (on screen, and nothing between)? */
  inView(): boolean {
    const g = this.g;
    if (g.interior || !this.sees()) return false;
    g.camera.updateMatrixWorld();
    const v = this.tmp.copy(this.pos).setY(this.pos.y + 1.2).project(g.camera);
    return v.z < 1 && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05;
  }

  /**
   * He comes: at (x, z) if given, else STALK_R from you, out of view where he can see you. True if he is out there now.
   * The night is marked as had, so he comes once a night.
   */
  start(at?: { x: number; z: number }): boolean {
    const g = this.g;
    const spot = at ?? this.spawn();
    if (!spot) return false;
    g.done.add(`sov3:${g.day}`);
    this.pos.set(spot.x, heightAt(spot.x, spot.z), spot.z);
    this.away.copy(this.pos);
    this.seen.copy(g.ppos);
    this.face = Math.atan2(g.ppos.x - spot.x, g.ppos.z - spot.z);
    this.stage = 'stalk';
    this.t = this.blind = this.wind = 0;
    this.swung = false;
    this.lostBy = null;
    this.best = Infinity; this.bestT = 0;
    this.seenToast = false;
    g.sovereign.encounter();
    void g.sovereignForm.place(this.pos.x, this.pos.y, this.pos.z, this.face);
    return true;
  }

  /** A place STALK_R off that he can see you from and you are not looking at; null if there is none. */
  private spawn(): { x: number; z: number } | null {
    const g = this.g, nav = g.world.nav, a0 = g.pface + Math.PI;
    let fallback: { x: number; z: number } | null = null, open: { x: number; z: number } | null = null;
    for (let i = 0; i < 72; i++) {
      const a = a0 + (i % 2 ? 1 : -1) * Math.ceil((i % 24) / 2) * (Math.PI / 12), r = STALK_R - 4 + Math.floor(i / 24) * 6;
      const x = g.ppos.x + Math.sin(a) * r, z = g.ppos.z + Math.cos(a) * r;
      if (!nav.open(x, z) || Math.abs(heightAt(x, z) - g.ppos.y) > 8) continue;
      open ??= { x, z };
      if (!nav.clearLine(x, z, g.ppos.x, g.ppos.z)) continue;
      this.pos.set(x, heightAt(x, z), z);
      if (!this.inView()) return { x, z };
      fallback ??= { x, z };
    }
    return fallback ?? open;
  }

  /** Gone for the night (or for good, on a death or a new land). */
  end(): void {
    this.stage = null;
    this.g.sovereignForm.remove();
  }

  /** You hit him. True if he was there to be hit: he gives a step, and nothing more. */
  struck(reach: (p: THREE.Vector3) => boolean): boolean {
    if (!this.on || !reach(this.pos)) return false;
    const g = this.g;
    this.wind = -1;
    this.swung = false;
    const back = this.pos.clone().sub(g.ppos).setY(0).normalize();
    this.pos.addScaledVector(back, 0.9);
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    g.impact(this.pos, 1.15, false, 'flesh');
    if (!g.done.has('sov3-struck')) {
      g.done.add('sov3-struck');
      g.ui.toast('Your blow lands as if on a post. <b>He gives a step, and nothing more.</b> You cannot fight him: lose him.');
    }
    return true;
  }

  update(dt: number): void {
    const g = this.g;
    if (g.epoch !== 3) { if (this.stage) this.end(); return; }
    if (!this.stage) {
      if (!this.due() || this.blocked()) { if (!g.isNight()) this.darkT = 0; return; }
      if ((this.darkT += dt) >= AFTER_DARK) this.start();
      return;
    }
    if (g.mode !== 'play' || g.dead) { this.end(); return; }
    this.t += dt;
    if (this.stage === 'lost') { this.leave(dt); return; }
    if (!g.isNight()) { this.lose('dawn'); return; }
    if (g.interior) { this.lose('hide'); return; }
    const d = Math.hypot(g.ppos.x - this.pos.x, g.ppos.z - this.pos.z);
    if (this.crowd() >= TRIBE_N && d > 2.5) { this.lose('tribe'); return; }
    const sees = this.sees();
    this.blind = sees ? 0 : this.blind + dt;
    if (sees) this.seen.copy(g.ppos);
    // Out of his sight long enough, or he has come to where he saw you last and you are not there.
    const there = Math.hypot(this.seen.x - this.pos.x, this.seen.z - this.pos.z) < 1.2;
    if (d > LOST_FAR || (d > BLIND_NEAR && (this.blind > BLIND_FOR || (there && this.blind > 0.8)))) { this.lose('sight'); return; }
    // Hunting and getting no nearer for a long while (no way through to you): he gives it up, and nothing is counted.
    if (this.stage === 'hunt') {
      if (d < this.best - 1 || d < HIT_R) { this.best = d; this.bestT = 0; } else if ((this.bestT += dt) > GIVE_UP) { this.lose('gone'); return; }
    }
    if (this.stage === 'stalk') this.stalk(dt, d); else this.hunt(dt, d);
    this.pose(dt);
  }

  private stalk(dt: number, d: number): void {
    const g = this.g;
    const looked = this.inView();
    if (looked && !this.seenToast) {
      this.seenToast = true;
      g.ui.toast('<b>Someone is out there.</b> A man stands at the edge of the dark, too still, watching you.');
    }
    this.turnTo(g.ppos, dt);
    if (this.t > STALK_FOR || d < STALK_NEAR) {
      this.stage = 'hunt';
      this.t = 0;
      this.best = d; this.bestT = 0;
      if (g.dialogueNpc) g.closeDialogue();
      g.ui.toast('<b>He is coming, and he is faster than you.</b> Get inside, get out of his sight, or get among people.', 'now');
      return;
    }
    // He stands dead still while you look, and comes on only while you do not.
    if (!looked && d > STALK_R * 0.8) this.walk(g.ppos, STALK_SPEED, dt); else this.moving = 0;
  }

  private hunt(dt: number, d: number): void {
    const g = this.g;
    if (this.wind < 0) { this.wind = Math.min(0, this.wind + dt); this.moving = 0; return; }
    if (d > REACH && this.wind === 0) { this.walk(this.blind > 0 ? this.seen : g.ppos, HUNT_SPEED, dt); return; }
    this.moving = 0;
    this.turnTo(g.ppos, dt * 2);
    this.wind += dt;
    this.swung = false;
    if (this.wind < WIND) return;
    this.wind = -RECOVER;
    this.swung = true;
    if (d < HIT_R) g.hurt(BLOW, 'The man in the dark caught you', this.pos);
  }

  /** It lost him (or the night ended): count it, and he walks back the way he came. */
  private lose(by: Trick | 'dawn' | 'gone'): void {
    const g = this.g;
    this.lostBy = by;
    this.stage = 'lost';
    this.t = 0;
    this.wind = 0;
    if (by !== 'dawn' && by !== 'gone') g.sovereign.saved(by);
    g.ui.toast(LINES[by], by === 'dawn' || by === 'gone' ? undefined : 'big');
  }

  private leave(dt: number): void {
    const g = this.g;
    const far = Math.hypot(g.ppos.x - this.pos.x, g.ppos.z - this.pos.z);
    // Away from you, back the way he came; gone once out of your sight, or after a while in any case.
    if (this.t > 1.2 && this.away.distanceTo(this.pos) > 2) this.walk(this.away, LEAVE_SPEED, dt); else this.moving = 0;
    this.pose(dt);
    if (this.t > 20 || this.away.distanceTo(this.pos) <= 2 && this.t > 3 || (this.t > 3 && (g.interior || !this.inView() || far > 45))) this.end();
  }

  private turnTo(p: THREE.Vector3, dt: number): void {
    const want = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    let dA = want - this.face;
    dA = Math.atan2(Math.sin(dA), Math.cos(dA));
    this.face += dA * Math.min(1, dt * 8);
  }

  private walk(to: THREE.Vector3, sp: number, dt: number): void {
    const nav = this.g.world.nav;
    const step = this.step;
    nav.steer(this, this.pos, to, step);
    let dx = step.x - this.pos.x, dz = step.z - this.pos.z;
    const l = Math.hypot(dx, dz);
    if (l < 0.05) { this.moving = 0; return; }
    // Getting nowhere against a corner: plan again, and step sideways a moment (as the town's people do, game.ts `go`).
    if ((this.stuckT += dt) > 0.7) {
      if (this.side <= 0 && Math.hypot(this.pos.x - this.stuckAt.x, this.pos.z - this.stuckAt.z) < sp * 0.2) { nav.forget(this); this.side = 0.8; this.sideDir = -this.sideDir; }
      this.stuckAt.copy(this.pos); this.stuckT = 0;
    }
    if (this.side > 0) { this.side -= dt; const x = dx; dx = dx * 0.2 - dz * this.sideDir; dz = dz * 0.2 + x * this.sideDir; }
    const m = Math.hypot(dx, dz), k = Math.min(l, sp * dt) / m;
    const nx = this.pos.x + dx * k, nz = this.pos.z + dz * k;
    this.pos.set(nx, heightAt(nx, nz), nz);
    this.turnTo(step, dt);
    this.moving = sp;
    this.walkT += dt * sp * (sp > 4.6 ? M.RUN_RATE : 1.8);
  }

  /** Put his body where he is. Still, he does not move at all: no sway, no breath. */
  private pose(dt: number): void {
    const rig = this.g.sovereignForm.rig;
    if (!rig) return;
    rig.root.position.copy(this.pos);
    rig.root.rotation.y = this.face;
    let swingP: number | undefined;
    if (this.wind > 0) swingP = Math.min(0.5, (this.wind / WIND) * 0.5);
    else if (this.wind < 0 && this.swung) swingP = 0.5 + ((this.wind + RECOVER) / RECOVER) * 0.5;
    if (this.moving > 0 || swingP !== undefined) this.settle = 0.6;
    else this.settle -= dt;
    if (this.settle > 0) {
      M.animateHuman(rig, this.walkT, this.moving > 0 ? 1 : 0, dt, 0, { run: Math.max(0, Math.min(1, (this.moving - 3.4) / 1.2)), swingP });
    }
  }
}
