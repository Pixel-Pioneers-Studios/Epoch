import * as THREE from 'three';
import * as M from './models';
import { heightAt } from './noise';
import type { DriveOff, Trick } from './sovereign';
import type { Game, Interaction, Npc, Villager } from './game';
import { INTERIOR_ORIGIN, clampInterior } from './interiors';
import { canvas, decal } from './sovereign1';
import { hard } from './foes';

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
 * He learns (sovereign.ts): a trick he is learning shows its **sign** for one whole encounter (`sign`), and is
 * **countered** from the one after. In the sign encounter he also says his one cold line when he is close (`speak`).
 * Each counter opens a weakness (PLAN.md section 4):
 * - hide. Sign: he comes up to the door you went in by, stands, and goes; his prints stay at it. Counter: he comes in
 *   and looks (`door`, then `search`). Weakness: in there he is in a closed place, off the open ground. Get past him and
 *   out of the door and he has lost you ('slip'); while he stands in the doorway you cannot.
 * - sight. Sign: you see him standing on the high point, looking down over the roofs. Counter: he goes up there and
 *   watches (`high`), and from up there the houses do not hide you. Weakness: he is slow to come down (DOWN_FOR).
 * - tribe. Sign: a cry in the dark, and two of the town walk off toward it; nobody is there. Counter: the same cry
 *   draws off everyone near you before he comes (`lure`). Weakness: he made the noise, so he starts far off (LURE_R), and
 *   whoever comes back has seen the trick and does not go again (`wise`).
 *
 * The man in him (PLAN.md section 4): on Neutral, once in the epoch, with the blow up that would kill you, he does not
 * bring it down (`spareT`); on God he passes up no kill. The arm stays up, his form breaks for a moment, and he lowers it and goes.
 *
 * Seen: anyone of the town who sees him out there stops, stares at him and backs off from him (`react`).
 *
 * Caught (the blow that kills you): the usual death, and the town forgets one skill you put in through the link this
 * epoch, the latest one still held (`g.forgetSkill`); what you taught by hand he leaves. It can be taught again, so it never blocks the epoch.
 *
 * Nothing traps you: a hut has a door and he cannot stand in it for ever, never during a lesson, a raid, a talk or the
 * arrival, and the night ends.
 */
export type Stage3 = 'stalk' | 'hunt' | 'lost' | 'door' | 'search' | 'high' | 'shut' | 'broken';
/** How it lost him: a trick, the night ending, him giving up, or the weakness of his hide counter. */
export type LostBy = Trick | 'dawn' | 'gone' | 'slip' | 'spared' | 'driven';
/** On Neutral he comes from this night of the epoch on (on God from the first), this long after dark (seconds, with you
 * out in it). Which nights follow the route: only after a seen use, and the higher Divergence the fewer nights between
 * (sovereign.ts, `cadence`). On No technology never. */
export const FIRST_NIGHT = 2, AFTER_DARK = 30;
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
/** Passing up the kill: seconds the arm stays up, then seconds to lower it. */
export const SPARE_HOLD = 2.6, SPARE_LOWER = 1;
/** Near enough to speak: his one line. */
export const SPEAK_R = 8;
/** Townspeople this near him, with nothing between, see him (and react). */
export const SAW_R = 28;
export const COLD_LINE = 'That worked one time. It won\'t work twice.';
/** Inside a house: how fast he searches, and how near and how far round he sees you in the dark of it. */
export const SEARCH_SPEED = 1.5, SEARCH_SEE = 2.8, DOORWAY = 1.5;
/** High ground: how much higher than you it must be, how far round he looks for it, how long he watches from it. */
export const HIGH_RISE = 2.5, HIGH_FAR = 48, HIGH_WATCH = 12, HIGH_SEES = 60;
/** Coming down from it: this slow, this long. */
export const DOWN_SPEED = 3, DOWN_FOR = 4.5;
/** A roof: how long he takes up the wall and down it, where on the roof he stands and where he climbs (m from the middle). */
export const CLIMB_UP = 1.2, CLIMB_DOWN = 2.4, ROOF_EDGE = 1.3, ROOF_FOOT = 2.7;
/** The false alarm: how far off he makes it, and who it draws (near you, and how many). */
export const LURE_R = 46, LURE_NEAR = 40, LURE_MAX = 8, LURE_SIGN = 2;

/**
 * Driving him off (S7). The kiln's coals: you stand within KILN_AT of the kiln with him coming at you, within KILN_R.
 * The bar: you got out of the house he is searching (`shut`), and stand within BAR_AT of its door, within BAR_FOR seconds.
 * Driven off, his form breaks (BREAK_FOR); MECH_AT into it the mech shows where he stood, for MECH_FOR, and he is gone.
 */
export const POWER_R = 12, KILN_AT = 2.8, KILN_R = 7, BAR_AT = 2.6, BAR_FOR = 7, BREAK_FOR = 2.2, MECH_AT = 0.45, MECH_FOR = 0.9;
/** The two ways of driving him off in this town, as his record names them. */
export const DRIVE3: readonly DriveOff[] = ['kiln', 'bar'];
const DRIVEN: Record<string, string> = {
  kiln: 'The coals burst over him in a spray of sparks. <b>For a moment he is not a man at all</b>: something tall and grey-plated staggers in the glare. Then the dark has him, and he is gone.',
  bar: 'The bar drops into its pegs. The door jumps once against it, hard enough to split the boards, <b>and in the doorway, for a moment, there is something that is not a man</b>: tall, plated, reeling back. Then nothing. The house is quiet.',
  bolt: 'The bolt takes him in the chest. He folds, <b>and for a moment what folds is not a man</b>: grey plates under the skin, locked rigid, light running in the seams. Then the dark has him, and he is gone.',
  cutter: 'The cutter\'s line goes across him at the shoulder, and the skin there parts on grey plate. <b>For a moment he is not a man at all</b>, and he staggers back from the light of it. Then he is gone.',
};
const REFUSED: Record<string, string> = {
  kiln: 'The coals burst over him, and he walks on through the sparks, brushing them off his sleeve. <b>"Fire from the oven. You did that once."</b>',
  bar: 'The bar has hardly dropped into its pegs when the door bursts out off it. He steps out over the pieces. <b>"A barred door. You did that once."</b>',
  bolt: 'The bolt hits him and spreads across his chest like water, and is gone. He does not even break stride. <b>"Our own bolt. You did that once."</b>',
  cutter: 'The cutter\'s line skates off him in a shower of sparks. <b>"A cutter, on what made it. You did that once."</b>',
};

const LINES: Record<LostBy, string> = {
  hide: 'Nothing comes to the door. Whoever he is, he did not follow you in.',
  sight: 'You have lost him in the dark. Somewhere out there he has stopped, and is listening.',
  tribe: 'He stops short of the people and stands a moment, looking at them. Then he turns and walks back into the dark.',
  dawn: 'Grey light comes up over the roofs, and the man in the dark is gone.',
  gone: 'He stands a long moment where he is. Then he turns, and is gone into the dark.',
  slip: 'You are out under the sky, and he is still in there among the dark corners. <b>By the time he ducks out, you are gone.</b>',
  driven: '',
  spared: 'His arm comes down, empty. <b>He had you, and he let you go.</b> He turns his back on you and walks into the dark, not looking back.',
};

/**
 * His prints pressed into the town's trodden mud, for night: the hollow dark, the chevron tread darker, and the mud squeezed
 * up round the sole catching the moon, a pale rim. Dark marks alone (sovereign1's PRINT_TEX) vanish on dark ground.
 */
const PRINT_TEX = () => canvas(64, 160, (g) => {
  const sole = (y0: number, y1: number, w: number) => { g.beginPath(); g.roundRect(32 - w / 2, y0, w, y1 - y0, 7); };
  g.strokeStyle = 'rgba(214,204,182,0.75)'; g.lineWidth = 6;
  sole(8, 104, 44); g.stroke(); sole(114, 152, 38); g.stroke();
  g.fillStyle = 'rgba(40,30,22,0.8)';
  sole(8, 104, 44); g.fill(); sole(114, 152, 38); g.fill();
  g.strokeStyle = 'rgba(12,9,6,0.95)'; g.lineWidth = 3.5;
  for (let y = 16; y < 100; y += 11) { g.beginPath(); g.moveTo(15, y + 5); g.lineTo(32, y); g.lineTo(49, y + 5); g.stroke(); }
  for (let y = 122; y < 148; y += 11) { g.beginPath(); g.moveTo(17, y + 5); g.lineTo(32, y); g.lineTo(47, y + 5); g.stroke(); }
});

/** Walkable spots of a house's floor, round the wall: where he looks, in turn. */
const LOOK_AT = [[-2.6, 1.2], [-2.7, -1.4], [-1, -2.8], [1, -2.8], [2.7, -1.4], [2.6, 1.2], [0, -0.6]];

/** Someone of the town drawn off by his false alarm: where they were, and whether they are back. */
interface Drawn { p: Npc | Villager; from: THREE.Vector3; there: boolean; back: boolean }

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
  lostBy: LostBy | null = null;
  /** The trick whose sign shows this encounter (he is learning it), or null. */
  sign: Trick | null = null;
  /** Said his line this encounter. */
  spoke = false;
  /** Times he has spoken to you or spared you (each plays his whole theme: sound.ts). */
  met = 0;
  /** Seconds into passing up the kill (arm up, then down), or -1. */
  spareT = -1;
  /** Where you were last out in the open: the door of the house you went into. */
  readonly lastOut = new THREE.Vector3();
  /** The door he is going to (hide), and seconds he has stood at it. */
  readonly doorAt = new THREE.Vector3();
  private doorT = 0;
  /** For the sign of hide: come to the door, stand, and go (not in). */
  private toDoor = false;
  /** His prints, and the door they lead up to. */
  prints: THREE.Group | null = null;
  readonly printsAt = new THREE.Vector3();
  private printFrom = new THREE.Vector3();
  private printN = 0;
  private foundPrints = false;
  /** The high point he goes up to (sight); whether he has been up it this encounter; seconds left of coming down. */
  high: THREE.Vector3 | null = null;
  private wentHigh = false;
  downT = 0;
  /** The foot of it (where he climbs, for a roof), and how far up he is, 0..1. */
  readonly foot = new THREE.Vector3();
  climb = 0;
  private readonly roofs = new WeakMap<object, number>();
  private primed: M.HumanRig | null = null;
  /** For the sign of sight: he stands up there after losing you. */
  private perch = false;
  private perchSeen = false;
  /** His false alarm: where the cry was, and who went. */
  lure: { at: THREE.Vector3; folk: Drawn[]; sign: boolean; said: number } | null = null;
  /** Townspeople who went out to a false alarm and found nobody: they do not go again. Names; villagers by object. */
  private readonly wiseV = new WeakSet<Villager>();
  /** Townspeople who have seen him this encounter, and whether you were told of the first; seconds to the next look. */
  private sawHim = new WeakSet<object>();
  private sawSaid = false;
  private lookT = 0;
  /** The bar you dropped across a door on him, till day. */
  bar: THREE.Object3D | null = null;
  /** Which way he was driven off this encounter. */
  driven: DriveOff | null = null;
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

  get on(): boolean { return !!this.stage && this.stage !== 'lost'; }
  /** He is coming at you now. */
  get hunting(): boolean { return this.stage === 'hunt' || this.stage === 'search'; }
  /** In the house with you, standing in its doorway: you cannot get out past him. */
  inDoorway(): boolean {
    const i = this.g.interior, ex = i?.spots.find((s) => s.id === 'exit');
    return this.stage === 'search' && !!ex && Math.hypot(this.pos.x - ex.pos.x, this.pos.z - ex.pos.z) < DOORWAY;
  }

  /** Is tonight one he is due, and has he not come yet? */
  due(): boolean {
    const g = this.g;
    if (g.epoch !== 3 || !g.isNight() || g.done.has(`sov3:${g.day}`)) return false;
    if (g.sovTalk.on || !g.sovereign.rec.marked) return false; // the night he comes only to talk (sovereigntalk.ts)
    const next = g.sovereign.nextComing(g.route, g.divergence, 3, this.lastNight(), g.god ? 1 : FIRST_NIGHT);
    return next >= 0 && g.day >= next;
  }
  /** The last night he came this epoch, or -1. */
  lastNight(): number {
    let n = -1;
    for (const d of this.g.done) if (/^sov3:\d+$/.test(d)) n = Math.max(n, +d.slice(5));
    return n;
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
    // Whoever his cry drew off has turned their back on you to go to it, until they are back.
    const off = new Set(this.lure?.folk.filter((d) => !d.back).map((d) => d.p) ?? []);
    return g.npcs.filter((n) => !n.inside && n.rig.root.visible && !off.has(n) && near(n.pos)).length
      + g.villagers.filter((v) => v.rig.root.visible && !!v.rig.root.parent && !off.has(v) && near(v.pos)).length;
  }

  /** Can he see you from where he is (nothing standing between)? */
  sees(): boolean {
    const g = this.g;
    if (this.up) return this.seesFromHigh();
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
    this.spoke = this.wentHigh = this.perch = this.perchSeen = this.toDoor = false;
    this.high = null; this.downT = 0; this.climb = 0;
    this.spareT = -1;
    this.driven = null;
    this.sawHim = new WeakSet(); this.sawSaid = false;
    g.sovereign.encounter();
    g.sovereign.answer();
    const rec = g.sovereign.rec;
    this.sign = rec.learning && rec.learnedAt <= rec.encounters ? rec.learning : null;
    // The time before he comes in after you, his prints are at the door you hid behind: still there, or laid now.
    if (this.sign === 'hide' && !this.prints) this.layPrints(this.lastHut(), 'sign');
    else if (this.sign !== 'hide' && !g.sovereign.countered('hide')) this.clearPrints();
    if (g.sovereign.countered('tribe') || this.sign === 'tribe') this.falseAlarm(!g.sovereign.countered('tribe'));
    void g.sovereignForm.place(this.pos.x, this.pos.y, this.pos.z, this.face);
    void M.loadSovereignMech(); // ready for the moment his form breaks, if he is driven off tonight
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
    this.spareT = -1;
    this.high = null;
    this.g.sovereignForm.remove();
  }

  /** You hit him. True if he was there to be hit: he gives a step, and nothing more. */
  struck(reach: (p: THREE.Vector3) => boolean): boolean {
    if (!this.on || !reach(this.pos) || this.climb > 0) return false;
    const g = this.g;
    this.wind = -1;
    this.swung = false;
    const back = this.pos.clone().sub(g.ppos).setY(0).normalize();
    this.pos.addScaledVector(back, 0.9);
    if (this.stage === 'search' && g.interior) clampInterior(g.interior, this.pos, 0.35);
    this.pos.y = this.stage === 'search' ? 0 : heightAt(this.pos.x, this.pos.z);
    g.impact(this.pos, 1.15, false, 'flesh');
    if (!g.done.has('sov3-struck')) {
      g.done.add('sov3-struck');
      g.ui.toast('Your blow lands as if on a post. <b>He gives a step, and nothing more.</b> You cannot fight him: lose him.');
    }
    return true;
  }

  update(dt: number): void {
    const g = this.g;
    if (g.epoch !== 3) { if (this.stage) this.end(); this.clearPrints(); return; }
    if (!g.interior) this.lastOut.copy(g.ppos);
    if (this.bar && !g.isNight() && !this.on) { this.bar.removeFromParent(); this.bar = null; }
    this.updateLure();
    this.checkPrints();
    if (!this.stage) {
      if (!this.due() || this.blocked()) { if (!g.isNight()) this.darkT = 0; return; }
      if ((this.darkT += dt) >= AFTER_DARK) this.start();
      return;
    }
    if (g.mode !== 'play' || g.dead) { this.end(); return; }
    this.t += dt;
    if ((this.lookT -= dt) <= 0) { this.lookT = 0.25; this.react(); }
    if (this.stage === 'broken') { this.broken(dt); return; }
    if (this.stage === 'shut') { this.shut(); return; }
    if (this.stage === 'lost') { this.leave(dt); return; }
    if (!g.isNight()) { this.lose('dawn'); return; }
    if (this.stage === 'search') { this.search(dt); return; }
    if (this.stage === 'door') { this.door(dt); return; }
    if (g.interior) {
      // Countered, he comes after you: to the door you went in by, and in.
      if (g.sovereign.countered('hide')) { this.stage = 'door'; this.t = 0; this.doorAt.copy(this.doorOf()); this.toDoor = false; return; }
      this.lose('hide');
      return;
    }
    const d = Math.hypot(g.ppos.x - this.pos.x, g.ppos.z - this.pos.z);
    if (this.crowd() >= TRIBE_N && d > 2.5) { this.lose('tribe'); return; }
    if (d < SPEAK_R && this.sign) this.speak();
    if (this.stage === 'high') { this.watch(dt, d); return; }
    const sees = this.sees();
    this.blind = sees ? 0 : this.blind + dt;
    if (sees) this.seen.copy(g.ppos);
    // Out of his sight long enough, or he has come to where he saw you last and you are not there.
    const there = Math.hypot(this.seen.x - this.pos.x, this.seen.z - this.pos.z) < 1.2;
    if (d > LOST_FAR || (d > BLIND_NEAR && (this.blind > BLIND_FOR || (there && this.blind > 0.8)))) {
      // Countered, he does not lose you: he goes up where he can see over the houses, once a night.
      if (d <= LOST_FAR && g.sovereign.countered('sight') && !this.wentHigh && (this.high = this.highPoint(this.seen))) {
        this.wentHigh = true; this.stage = 'high'; this.t = 0;
        return;
      }
      this.lose('sight');
      return;
    }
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
    // Coming down off the high ground he is slow.
    if (this.downT > 0) this.downT -= dt;
    if (this.climb > 0) { this.comeDown(dt); return; }
    if (d > REACH && this.wind === 0) { this.walk(this.blind > 0 ? this.seen : g.ppos, this.downT > 0 ? DOWN_SPEED : HUNT_SPEED, dt); return; }
    this.moving = 0;
    this.turnTo(g.ppos, dt * 2);
    this.wind += dt;
    this.swung = false;
    if (this.wind < WIND) return;
    // The blow that would kill you, the first time in the epoch: the man in him holds it.
    if (d < HIT_R && !g.god && !g.done.has('sov3-spared') && g.hp - BLOW * hard().dmg <= 0) { this.spare(); return; }
    this.wind = -RECOVER;
    this.swung = true;
    if (d < HIT_R && g.hurt(BLOW, 'The man in the dark caught you', this.pos) && g.dead) g.forgetSkill();
  }

  /** He has you, and does not strike: the arm stays up, his face goes through something, and he lowers it and goes. */
  private spare(): void {
    const g = this.g;
    g.done.add('sov3-spared');
    this.met++;
    this.stage = 'lost';
    this.lostBy = 'spared';
    this.t = 0;
    this.spareT = 0;
    this.wind = WIND;
    this.swung = false;
    this.moving = 0;
    if (g.dialogueNpc) g.closeDialogue();
    g.ui.toast('He has you. <b>His arm is up, and it stays there.</b> Something moves in his face, the first thing you have ever seen on it.', 'big');
  }

  /** Arm up, still, facing you; then his form breaks for a moment and the arm comes down. */
  private spared(dt: number): void {
    const g = this.g, was = this.spareT;
    this.spareT += dt;
    this.moving = 0;
    this.turnTo(g.ppos, dt);
    if (was < SPARE_HOLD && this.spareT >= SPARE_HOLD) g.sovereignForm.shift(0.7);
    this.wind = this.spareT < SPARE_HOLD ? WIND : WIND * Math.max(0, 1 - (this.spareT - SPARE_HOLD) / SPARE_LOWER);
    if (this.spareT >= SPARE_HOLD + SPARE_LOWER) {
      this.spareT = -1; this.wind = 0; this.t = 0;
      g.ui.toast(LINES.spared, 'big');
    }
    this.pose(dt);
  }

  /** It lost him (or the night ended): count it, and he walks back the way he came. */
  private lose(by: LostBy): void {
    const g = this.g;
    this.lostBy = by;
    this.stage = 'lost';
    this.t = 0;
    this.wind = 0;
    this.downT = 0;
    const trick = by === 'hide' || by === 'sight' || by === 'tribe';
    if (trick) g.sovereign.saved(by);
    // Learning this trick (now, or the time before), he lets you see it: he comes up to the door, or goes up high.
    const learns = trick && (this.sign === by || g.sovereign.learning === by);
    if (learns && by === 'hide') {
      this.toDoor = true; this.doorAt.copy(this.doorOf()); this.doorT = 0;
      this.printFrom.copy(this.pos); this.printN = 0;
      g.ui.toast('Through the wall you hear him coming. Not running. <b>Footsteps, straight to the door.</b>', 'big');
      return;
    }
    if (learns && by === 'sight' && (this.high = this.highPoint(this.seen))) this.perch = true;
    g.ui.toast(LINES[by], trick ? 'big' : undefined);
  }

  private leave(dt: number): void {
    const g = this.g;
    if (this.spareT >= 0) { this.spared(dt); return; }
    if (this.toDoor) { this.comeToDoor(dt); return; }
    if (this.perch && this.high) { this.onHigh(dt); return; }
    if (this.climb > 0) { this.comeDown(dt); this.pose(dt); return; }
    const far = Math.hypot(g.ppos.x - this.pos.x, g.ppos.z - this.pos.z);
    // Away from you, back the way he came; gone once out of your sight, or after a while in any case.
    if (this.t > 1.2 && this.away.distanceTo(this.pos) > 2) this.walk(this.away, LEAVE_SPEED, dt); else this.moving = 0;
    this.pose(dt);
    if (this.t > 20 || this.away.distanceTo(this.pos) <= 2 && this.t > 3 || (this.t > 3 && (g.interior || !this.inView() || far > 45))) this.end();
  }

  /**
   * Anyone of the town who sees him out there (near enough, nothing between) stops what they were doing, stares at him and
   * backs away from him a few steps; whoever was coming over to talk to you thinks better of it. Once each, an encounter.
   */
  private react(): void {
    const g = this.g, nav = g.world.nav;
    const out = this.stage === 'stalk' || this.stage === 'hunt' || this.stage === 'high';
    // Stopped short of the people, he stands and looks at them: they see him then, if not before.
    if (!out && !(this.stage === 'lost' && (this.lostBy === 'tribe' || this.lostBy === 'spared') && this.t < 4)) return;
    const lured = new Set<object>(this.lure?.folk.map((d) => d.p) ?? []);
    const free = ['wander', 'tend', 'watch', 'feast', 'farm', 'approach', 'practice'];
    const sees = (p: THREE.Vector3) => Math.hypot(p.x - this.pos.x, p.z - this.pos.z) < SAW_R && nav.clearLine(p.x, p.z, this.pos.x, this.pos.z);
    const back = (p: THREE.Vector3) => {
      const dx = p.x - this.pos.x, dz = p.z - this.pos.z, l = Math.hypot(dx, dz) || 1;
      const x = p.x + (dx / l) * 3, z = p.z + (dz / l) * 3;
      return nav.open(x, z) ? new THREE.Vector3(x, heightAt(x, z), z) : p.clone();
    };
    for (const n of g.npcs) {
      if (n.inside || !n.rig.root.visible || lured.has(n) || this.sawHim.has(n) || !free.includes(n.task) || n === g.dialogueNpc || !sees(n.pos)) continue;
      this.sawHim.add(n);
      n.task = 'errand';
      n.target = null;
      n.errand = { to: back(n.pos), look: this.pos, t: 6, fear: 0.7 };
      if (!this.sawSaid) {
        this.sawSaid = true;
        g.sound.play('gasp', { at: n.pos, vol: 0.8, carry: 20, rate: g.voice(n) });
        g.ui.toast(`<b>${n.name} has seen him too.</b> They stop dead, staring at the man in the dark, and back away from him.`);
      }
    }
    for (const v of g.villagers) {
      if (!v.rig.root.visible || !v.rig.root.parent || lured.has(v) || this.sawHim.has(v) || !sees(v.pos)) continue;
      this.sawHim.add(v);
      v.target = back(v.pos); v.wait = 6;
    }
  }

  /* ------------------------------------------------------------ his line */

  /** Once an encounter, close enough to speak: flat, every word the same weight. */
  speak(): void {
    if (this.spoke) return;
    this.spoke = true;
    this.met++;
    this.g.ui.toast(`He speaks, flat, every word the same weight: <b>"${COLD_LINE}"</b>`, 'big');
  }

  /* ------------------------------------------------------------ hide: the door, and in */

  /** The door you went in by: a house's, if you were at one, else just where you were last outside. */
  private doorOf(): THREE.Vector3 {
    const d = this.lastHut();
    return d.distanceTo(this.lastOut) < 4 ? d : this.lastOut;
  }

  /** The house nearest where you went in last (or are now): its door. */
  private lastHut(): THREE.Vector3 {
    const g = this.g, at = this.lastOut;
    const h = g.huts.reduce<THREE.Vector3 | null>((a, b) => (!a || b.door.distanceTo(at) < a.distanceTo(at) ? b.door : a), null);
    return h ?? at;
  }

  /** Countered: he goes to the door you went in by. There, if you are still in, he comes in. */
  private door(dt: number): void {
    const g = this.g;
    if (!g.interior) { this.stage = 'hunt'; this.best = Infinity; this.bestT = 0; this.seen.copy(g.ppos); return; } // out again before he got there
    if (Math.hypot(this.doorAt.x - this.pos.x, this.doorAt.z - this.pos.z) > 1.2) { this.walk(this.doorAt, HUNT_SPEED, dt); this.pose(dt); return; }
    const i = g.interior, ex = i.spots.find((s) => s.id === 'exit')?.pos ?? i.spawn;
    const rig = g.sovereignForm.rig;
    if (rig) i.root.add(rig.root);
    this.pos.set(ex.x, 0, ex.z - 0.3);
    this.face = Math.atan2(INTERIOR_ORIGIN.x - ex.x, INTERIOR_ORIGIN.z - ex.z);
    this.stage = 'search'; this.t = 0; this.doorT = 0; this.wind = 0;
    this.pose(0);
    g.ui.toast('The doorway darkens. <b>He has come in after you.</b> He stands a moment, then begins to look along the walls.', 'big');
  }

  /** In the house with you. He looks along the walls in turn; near enough, or once he has seen you, he comes at you. */
  private search(dt: number): void {
    const g = this.g, i = g.interior;
    if (!i) {
      // You got past him and out of the door: he is in a closed place, and you are out on the open ground.
      g.done.add('sov3-weak:hide');
      this.lostBy = 'slip';
      this.stage = 'shut'; this.t = 0;
      g.ui.toast('You are out under the sky, and he is still in there among the dark corners. <b>The door has a bar, leaning by it.</b>', 'big');
      return;
    }
    const d = Math.hypot(g.ppos.x - this.pos.x, g.ppos.z - this.pos.z);
    if (d < SPEAK_R) this.speak();
    const ahead = Math.cos(Math.atan2(g.ppos.x - this.pos.x, g.ppos.z - this.pos.z) - this.face) > 0.6;
    if (this.t > 1.2 && (d < SEARCH_SEE || (ahead && d < SEARCH_SEE * 1.4))) this.doorT = 1; // he has you
    if (this.wind !== 0 || (this.doorT > 0 && d <= REACH)) { this.hunt(dt, d); this.pose(dt); return; }
    if (this.t < 1.2) { this.moving = 0; this.pose(dt); return; } // in the doorway, looking
    const k = Math.floor((this.t - 1.2) / 3.2) % LOOK_AT.length, [lx, lz] = LOOK_AT[k];
    const to = this.doorT > 0 ? g.ppos : this.tmp.set(INTERIOR_ORIGIN.x + lx, 0, INTERIOR_ORIGIN.z + lz);
    const dx = to.x - this.pos.x, dz = to.z - this.pos.z, l = Math.hypot(dx, dz), sp = this.doorT > 0 ? STALK_SPEED : SEARCH_SPEED;
    if (l > 0.3) {
      this.pos.x += (dx / l) * Math.min(l, sp * dt); this.pos.z += (dz / l) * Math.min(l, sp * dt);
      clampInterior(i, this.pos, 0.35);
      this.turnTo(to, dt);
      this.moving = sp;
      this.walkT += dt * sp * 1.8;
    } else { this.moving = 0; this.turnTo(this.tmp.set(INTERIOR_ORIGIN.x, 0, INTERIOR_ORIGIN.z), dt); }
    this.pose(dt);
  }

  /** The sign of hide: up to the door, stand there, and go, leaving his prints. */
  private comeToDoor(dt: number): void {
    const g = this.g;
    const d = Math.hypot(this.doorAt.x - this.pos.x, this.doorAt.z - this.pos.z);
    if (this.doorT === 0 && d > 1.3 && this.t < 15) { this.walk(this.doorAt, STALK_SPEED, dt); this.pose(dt); return; }
    if (this.doorT === 0) {
      this.layPrints(this.doorAt, 'walked');
      if (g.interior) g.ui.toast('The footsteps stop, just the other side of the door. Nothing, for a long moment.');
      this.speak();
    }
    this.moving = 0;
    this.pose(dt);
    if ((this.doorT += dt) > 4) { this.toDoor = false; this.t = 1.3; g.ui.toast('Then the steps go away, the same pace they came.'); }
  }

  /** Prints up to the door at `to`: from where he came ('walked'), or from out in the dark ('sign', the time before). */
  layPrints(to: THREE.Vector3, how: 'walked' | 'sign'): void {
    const g = this.g;
    this.clearPrints();
    const from = how === 'walked' && this.printFrom.distanceTo(to) > 3 ? this.printFrom : to.clone().add(to.clone().sub(this.lastHutCentre(to)).setY(0).normalize().multiplyScalar(12));
    const o = new THREE.Group(), tex = PRINT_TEX(), dir = to.clone().sub(from).setY(0), len = Math.min(14, dir.length());
    dir.normalize();
    o.name = 'sov3:prints';
    const yaw = Math.atan2(dir.x, dir.z);
    // The last 14 m, a stride apart, left and right; then the two at the door, side by side, where he stood.
    for (let k = 0, n = Math.floor(len / 0.8); k <= n; k++) {
      const side = k % 2 ? 0.13 : -0.13, f = len - k * 0.8;
      const x = to.x - dir.x * f + dir.z * side, z = to.z - dir.z * f - dir.x * side;
      o.add(decal(tex, 0.15, 0.36, x, z, yaw));
      g.world.addSoft(x, z, 0.3);
    }
    g.outdoor.add(o);
    this.prints = o;
    this.printsAt.copy(to);
    this.foundPrints = false;
  }

  private lastHutCentre(door: THREE.Vector3): THREE.Vector3 {
    const h = this.g.huts.find((x) => x.door.distanceTo(door) < 0.5);
    return h ? h.pos : door.clone().add(new THREE.Vector3(0, 0, -1));
  }

  clearPrints(): void {
    if (!this.prints) return;
    this.prints.removeFromParent();
    this.prints.traverse((m) => { if (m instanceof THREE.Mesh) { m.geometry.dispose(); (m.material as THREE.MeshLambertMaterial).map?.dispose(); (m.material as THREE.Material).dispose(); } });
    this.prints = null;
  }

  /** Out of the house, by the door he came to: you see his prints, and what they mean. */
  private checkPrints(): void {
    const g = this.g;
    if (!this.prints || this.foundPrints || g.interior || g.dead) return;
    if (Math.hypot(g.ppos.x - this.printsAt.x, g.ppos.z - this.printsAt.z) > 4) return;
    this.foundPrints = true;
    g.ui.toast('<b>Prints, right up to the door.</b> Square heels, a tread of little chevrons, every stride the same. They stop at the threshold, side by side, where he stood. <b>He knows where you hide.</b>', 'big');
  }

  /* ------------------------------------------------------------ sight: the high ground */

  /**
   * The high ground near `from`: a rise of the land HIGH_RISE over it if there is one, else the flat roof of a mud-brick
   * house (the town is built on the flat of the river), at its edge on your side. Null if there is neither.
   */
  highPoint(from: THREE.Vector3): THREE.Vector3 | null {
    const g = this.g, nav = g.world.nav, base = heightAt(from.x, from.z);
    let best: THREE.Vector3 | null = null, top = base + HIGH_RISE;
    for (let r = 8; r <= HIGH_FAR; r += 4) for (let a = 0; a < Math.PI * 2; a += Math.PI / 16) {
      const x = from.x + Math.sin(a) * r, z = from.z + Math.cos(a) * r, h = heightAt(x, z);
      if (h > top && nav.open(x, z)) { top = h; best = new THREE.Vector3(x, h, z); }
    }
    if (best) { this.foot.copy(best); return best; }
    // A roof: of the houses 6 m or more from where he saw you, the one nearest him.
    let pick: { at: THREE.Vector3; y: number } | null = null, pd = Infinity;
    for (const h of g.huts) {
      const ds = Math.hypot(h.pos.x - from.x, h.pos.z - from.z), y = this.roofY(h);
      if (y === null || ds < 6 || ds > HIGH_FAR * 0.6) continue;
      const dm = Math.hypot(h.pos.x - this.pos.x, h.pos.z - this.pos.z);
      if (dm < pd) { pd = dm; pick = { at: h.pos, y }; }
    }
    if (!pick) return null;
    // He stands at the roof's edge over where he saw you; he climbs the wall on his own side.
    const toYou = new THREE.Vector3(from.x - pick.at.x, 0, from.z - pick.at.z).normalize(), toHim = new THREE.Vector3(this.pos.x - pick.at.x, 0, this.pos.z - pick.at.z).normalize();
    const fx = pick.at.x + toHim.x * ROOF_FOOT, fz = pick.at.z + toHim.z * ROOF_FOOT;
    this.foot.set(fx, heightAt(fx, fz), fz);
    return new THREE.Vector3(pick.at.x + toYou.x * ROOF_EDGE, pick.y, pick.at.z + toYou.z * ROOF_EDGE);
  }

  /** The top of the flat roof over this house (a hut bricked over), or null if it is still a hut. */
  private roofY(h: Game['huts'][number]): number | null {
    if (h.obj.visible) return null;
    let y = this.roofs.get(h);
    if (y === undefined) {
      const house = this.g.outdoor.children.find((c) => c !== h.obj && Math.abs(c.position.x - h.pos.x) < 0.01 && Math.abs(c.position.z - h.pos.z) < 0.01);
      y = house ? new THREE.Box3().setFromObject(house).max.y : NaN;
      if (Number.isFinite(y)) this.roofs.set(h, y);
    }
    return Number.isFinite(y) ? y : null;
  }

  /** On the high point now. */
  get up(): boolean { return !!this.high && this.pos.distanceTo(this.high) < 0.4; }

  /** Up on the high ground, the houses do not hide you from him. */
  seesFromHigh(): boolean {
    const g = this.g;
    return !g.interior && this.up && Math.hypot(g.ppos.x - this.pos.x, g.ppos.z - this.pos.z) < HIGH_SEES;
  }

  /** Get up there: walk to the foot of it, and climb. True once he is up. */
  private goUp(dt: number, sp: number): boolean {
    if (this.up) return true;
    if (this.climb === 0 && Math.hypot(this.foot.x - this.pos.x, this.foot.z - this.pos.z) > 0.5) { this.walk(this.foot, sp, dt); return false; }
    this.climb = Math.min(1, this.climb + dt / CLIMB_UP);
    this.pos.lerpVectors(this.foot, this.high!, this.climb);
    this.turnTo(this.high!, dt);
    this.moving = 1.2;
    this.walkT += dt * 2.5;
    return this.climb >= 1;
  }

  /** Coming back down, slowly: true once he is on the ground. */
  private comeDown(dt: number): boolean {
    if (this.climb <= 0 || !this.high) return true;
    this.climb = Math.max(0, this.climb - dt / CLIMB_DOWN);
    this.pos.lerpVectors(this.foot, this.high, this.climb);
    this.moving = 1;
    this.walkT += dt * 1.5;
    return this.climb <= 0;
  }

  /** Countered: up to the high point and watch. Seeing you, he comes down, slowly; not seeing you, he has lost you. */
  private watch(dt: number, d: number): void {
    const g = this.g;
    if (!this.goUp(dt, HUNT_SPEED * 0.75)) { this.t = 0; this.pose(dt); return; }
    this.moving = 0;
    this.turnTo(g.ppos, dt);
    this.pose(dt);
    if (this.seesFromHigh()) {
      if (!g.done.has('sov3-high-told')) {
        g.done.add('sov3-high-told');
        g.ui.toast('<b>He is up on the high ground</b>, and from up there the roofs do not hide you. He starts down, picking his way.', 'big');
      }
      this.stage = 'hunt'; this.t = 0; this.blind = 0; this.seen.copy(g.ppos);
      this.best = d; this.bestT = 0;
      this.downT = DOWN_FOR;
      return;
    }
    if (this.t > HIGH_WATCH) { this.comeDownNow(); this.lose('sight'); }
  }

  /** Off the roof at once (he walks away from the foot of it). */
  private comeDownNow(): void {
    if (this.climb > 0) { this.pos.copy(this.foot); this.climb = 0; }
  }

  /** The sign of sight: having lost you, he goes up and stands there looking down over the roofs, then goes. */
  private onHigh(dt: number): void {
    const g = this.g;
    if (this.t < 30 && !this.goUp(dt, STALK_SPEED * 1.2)) { this.pose(dt); return; }
    this.moving = 0;
    this.turnTo(g.ppos, dt * 0.3);
    this.pose(dt);
    if (!this.perchSeen && this.inView()) {
      this.perchSeen = true;
      g.ui.toast('<b>Up on the high ground</b>, against the sky: he stands and looks down over the roofs, slowly, the way a man looks for something he knows is down there.', 'big');
    }
    if (this.t > 45) { this.perch = false; this.end(); }
  }

  /* ------------------------------------------------------------ tribe: the false alarm */

  /** Who of the town near you can be drawn off (not inside, not busy, not wise to it). */
  private drawable(at: THREE.Vector3): (Npc | Villager)[] {
    const g = this.g, near = (p: THREE.Vector3) => Math.hypot(p.x - at.x, p.z - at.z) < LURE_NEAR;
    const n = g.npcs.filter((x) => !x.inside && x.rig.root.visible && x.task === 'wander' && !g.done.has(`sov3-wise:${x.name}`) && near(x.pos));
    const v = g.villagers.filter((x) => x.rig.root.visible && !!x.rig.root.parent && !x.work && !x.hide && !this.wiseV.has(x) && near(x.pos));
    return [...n, ...v].sort((a, b) => a.pos.distanceTo(at) - b.pos.distanceTo(at));
  }

  /** A cry out in the dark where he is, far off. The people near you go to look; nobody is there. */
  falseAlarm(sign: boolean): void {
    const g = this.g;
    // He makes it far from you, and comes from there.
    if (!sign) {
      const dir = this.pos.clone().sub(g.ppos).setY(0).normalize();
      for (let r = LURE_R; r > STALK_R; r -= 4) {
        const x = g.ppos.x + dir.x * r, z = g.ppos.z + dir.z * r;
        if (g.world.nav.open(x, z)) { this.pos.set(x, heightAt(x, z), z); this.away.copy(this.pos); break; }
      }
    }
    const at = this.pos.clone();
    const folk = this.drawable(g.ppos).slice(0, sign ? LURE_SIGN : LURE_MAX);
    this.lure = { at, folk: [], sign, said: 0 };
    g.sound.play('shriek', { at, vol: 1, carry: 60 });
    for (const [k, p] of folk.entries()) {
      const a = k * 2.4, to = new THREE.Vector3(at.x + Math.sin(a) * (1.5 + k * 0.4), at.y, at.z + Math.cos(a) * (1.5 + k * 0.4));
      const d: Drawn = { p, from: p.pos.clone(), there: false, back: false };
      this.lure.folk.push(d);
      if ('task' in p) {
        p.task = 'errand';
        p.target = null;
        p.errand = { to, look: at, t: 7, run: true, fear: 0.3, then: () => { d.there = true; this.comeBack(d); } };
      } else { p.target = to; p.wait = 8; }
    }
    const names = folk.filter((p): p is Npc => 'task' in p).map((p) => p.name);
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? (folk.length ? 'Some of the town' : '');
    if (!who) g.ui.toast('<b>A cry, out in the dark</b>, like someone hurt. Then nothing.');
    else if (sign) g.ui.toast(`<b>A cry, out in the dark</b>, like someone hurt. ${who} go${names.length === 1 ? 'es' : ''} to look.`, 'big');
    else g.ui.toast(`<b>A cry, out past the last houses</b>, like someone hurt. ${who} hurr${names.length === 1 ? 'ies' : 'y'} off toward it, and you are left on your own.`, 'big');
  }

  /** Back where they were, having seen there was nobody: they will not go out to his cry again. */
  private comeBack(d: Drawn): void {
    const g = this.g, p = d.p;
    if ('task' in p) {
      g.done.add(`sov3-wise:${p.name}`);
      p.task = 'errand';
      p.errand = { to: d.from, look: this.lure?.at ?? d.from, t: 1.5, run: true, then: () => { d.back = true; } };
    } else { this.wiseV.add(p); p.target = d.from.clone(); p.wait = 5; d.back = true; }
  }

  /** Follow the ones he drew off: there, nobody; then back. */
  private updateLure(): void {
    const L = this.lure, g = this.g;
    if (!L) return;
    for (const d of L.folk) {
      if (!d.there && Math.hypot(d.p.pos.x - L.at.x, d.p.pos.z - L.at.z) < 3) {
        d.there = true;
        if (!('task' in d.p)) this.comeBack(d);
      }
    }
    const first = L.folk.find((d) => d.there && 'task' in d.p)?.p as Npc | undefined;
    if (first && L.said === 0 && !g.interior) {
      L.said = 1;
      g.ui.toast(`${first.name} stands where the cry came from and turns about, and about. <b>Nobody is there.</b>`);
    }
    const back = L.folk.find((d) => d.back && 'task' in d.p)?.p as Npc | undefined;
    if (back && L.said === 1 && !g.interior) {
      L.said = 2;
      g.ui.toast(`${back.name} is back, shaking their head. "Nobody. Nobody at all. Who cries out like that, and is gone?"`);
    }
    if (L.folk.every((d) => d.back) || !g.isNight()) this.lure = null;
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
  /* ---------------------------------------------------------- driving him off */

  /** What you can do to him here and now: offered first, over anything else in reach (see Game.findInteraction). */
  interactions(cand: (d: number, max: number, make: () => Interaction, id?: string, rank?: number) => void): void {
    const g = this.g;
    if (g.epoch !== 3 || g.interior) return;
    const k = g.kiln;
    if (k && (this.stage === 'hunt' || this.stage === 'stalk') && this.climb === 0 && this.spareT < 0) {
      const dk = Math.hypot(k.pos.x - g.ppos.x, k.pos.z - g.ppos.z), dh = Math.hypot(this.pos.x - g.ppos.x, this.pos.z - g.ppos.z);
      if (dk < KILN_AT && dh < KILN_R) cand(0, 1, () => ({ id: 'sov-kiln', label: 'Fling the kiln\'s coals at him', act: 'toss', action: () => this.coals() }), 'sov-kiln', -50);
    }
    if (this.stage === 'shut' && Math.hypot(this.doorAt.x - g.ppos.x, this.doorAt.z - g.ppos.z) < BAR_AT) {
      cand(0, 1, () => ({ id: 'sov-bar', label: 'Bar the door on him', act: 'pull', action: () => this.barDoor() }), 'sov-bar', -50);
    }
    // The kit (src/powers.ts): each of its powers drives him off once ever, then fails. Behind anything nearer to hand
    // (a door to hide behind comes first), like the bolt on a wolf.
    if ((this.stage === 'hunt' || this.stage === 'stalk') && this.climb === 0 && Math.hypot(this.pos.x - g.ppos.x, this.pos.z - g.ppos.z) < POWER_R) {
      const m: 'bolt' | 'cutter' = !g.sovereign.usedOn('bolt') ? 'bolt' : !g.sovereign.usedOn('cutter') ? 'cutter' : 'bolt';
      const alt = g.powers.alt(m, m === 'bolt' ? 'Stun bolt him' : 'Turn the cutter on him', () => this.power(m), this.pos);
      if (alt) cand(1.98, 2, () => ({ id: 'sov-power', label: 'He is coming for you', disabled: 'run: hide, break his sight, or reach the people', action: () => {}, alt }), 'sov-power', 1.98);
    }
  }

  /** A power of the kit, on him: the streak or the line of light, then his drive-off rule. */
  power(m: 'bolt' | 'cutter'): boolean {
    const g = this.g, to = this.pos.clone();
    if (m === 'bolt') g.powers.boltAt(to);
    else for (let i = 0; i < 24; i++) g.spark(to.clone().setY(to.y + 0.6 + Math.random() * 1.2), i % 2 ? 0xffb070 : 0xffffff, 1);
    return this.drive(m);
  }

  /** A shovel of live coals out of the kiln's mouth, into him. */
  coals(): void {
    const g = this.g, k = g.kiln;
    if (!k) return;
    const mouth = k.pos.clone().setY(k.pos.y + 0.7), to = this.pos.clone().setY(this.pos.y + 1.1);
    for (let i = 0; i < 36; i++) g.spark(mouth.clone().lerp(to, 0.5 + Math.random() * 0.5).add(new THREE.Vector3((Math.random() - 0.5) * 0.8, Math.random() * 0.9, (Math.random() - 0.5) * 0.8)), i % 3 ? 0xff7a2a : 0xffc060, 1);
    this.drive('kiln');
  }

  /**
   * The doorway of `hut` as its model has it (a mud-brick house of any of its sizes, or the hut itself if not bricked
   * over): `face`, how far out from the middle of the house the wall is round the door, and `back`, how far out the back
   * of the doorway is, and `top`, how far out the wall is at head height over the door (in a hut's cone, less than `face`).
   * Rays in from outside: either side of the door for the wall, through it for the back.
   */
  private doorway(hut: Game['huts'][number]): { face: number; back: number; top: number } {
    const g = this.g, c = hut.pos, out = new THREE.Vector3(hut.door.x - c.x, 0, hut.door.z - c.z).normalize();
    const model = hut.obj.visible ? hut.obj
      : g.outdoor.children.find((o) => o !== hut.obj && Math.abs(o.position.x - c.x) < 0.01 && Math.abs(o.position.z - c.z) < 0.01) ?? hut.obj;
    model.updateMatrixWorld(true);
    const side = new THREE.Vector3(out.z, 0, -out.x), ray = new THREE.Raycaster(), y0 = heightAt(c.x, c.z);
    ray.layers.enableAll(); // statics.ts draws the buildings merged and keeps the originals on a hidden layer
    const reach = (across: number, up = 0.9): number | null => {
      const from = new THREE.Vector3(c.x + out.x * 6 + side.x * across, y0 + up, c.z + out.z * 6 + side.z * across);
      ray.set(from, out.clone().negate()); ray.far = 6;
      const hit = ray.intersectObject(model, true)[0];
      return hit ? 6 - hit.distance : null;
    };
    const walls = [reach(-0.75), reach(0.75)].filter((d): d is number => d !== null);
    const face = walls.length ? Math.max(...walls) : 2.2;
    const back = reach(0), top = reach(0, 1.9);
    return { face, back: back !== null && back < face && back > face - 0.8 ? back : face - 0.25, top: top !== null && top < face ? top : face };
  }

  /** The bar across the door of the house he is in: a pole set in two pegs either side of the doorway. */
  barDoor(): void {
    const g = this.g, door = this.doorAt;
    const hut = g.huts.reduce<Game['huts'][number] | null>((a, h) => (!a || h.door.distanceTo(door) < a.door.distanceTo(door) ? h : a), null);
    const out = hut ? Math.atan2(hut.door.x - hut.pos.x, hut.door.z - hut.pos.z) : 0;
    const { face, back, top } = hut ? this.doorway(hut) : { face: 0, back: 0, top: 0 };
    this.bar?.removeFromParent();
    // One of the town's palisade stakes, laid flat across the doorway: 1.7 m, wider than the door; two short ends of
    // stake driven into the wall either side carry it.
    const bar = new THREE.Group(), stake = (len: number): THREE.Mesh => {
      const m = M.prop('stake0');
      m.geometry.computeBoundingBox();
      const bb = m.geometry.boundingBox!, k = len / Math.max(0.1, bb.max.y - bb.min.y);
      m.scale.setScalar(k);
      m.userData.mid = ((bb.max.y + bb.min.y) / 2) * k;
      return m;
    };
    const pole = stake(1.7);
    pole.rotation.z = Math.PI / 2;
    pole.position.set(pole.userData.mid, 0, 0.07);
    bar.add(pole);
    for (const s of [-0.62, 0.62]) {
      const peg = stake(0.34);
      peg.rotation.x = Math.PI / 2; // out of the wall, point first into it
      peg.position.set(s, -0.07, 0.02 - peg.userData.mid);
      bar.add(peg);
    }
    // Local +z is out of the house: the group stands on the wall face round the door, the pole just proud of it.
    const at = hut ? hut.pos.clone().add(new THREE.Vector3(Math.sin(out) * face, 0, Math.cos(out) * face)) : door.clone();
    bar.position.set(at.x, heightAt(at.x, at.z) + 0.95, at.z);
    bar.rotation.y = out;
    bar.name = 'sov3:bar';
    g.outdoor.add(bar);
    this.bar = bar;
    // He is in there, come to the doorway: just inside it, so what shows in the dark of the door is him, plates and all.
    // He is taller and broader than the door, and his arms fly wide as he reels: what would come through the wall is cut
    // away at its face (`back`, the doorway's depth, is all of him there is to see).
    const wall = Math.min(face, top), inAt = hut ? Math.min(wall - 0.25, Math.max(back - 0.1, face - 0.36)) : 0;
    const me = hut ? hut.pos.clone().add(new THREE.Vector3(Math.sin(out) * inAt, 0, Math.cos(out) * inAt)) : door.clone();
    this.pos.set(me.x, heightAt(at.x, at.z), me.z);
    this.face = out;
    if (this.drive('bar')) {
      if (hut) {
        g.renderer.localClippingEnabled = true;
        // A little inside the face: the plaster is lumpy, and a limb crossing it would show as a sliver along its bumps.
        const inward = new THREE.Vector3(-Math.sin(out), 0, -Math.cos(out));
        g.sovereignMech.behind(new THREE.Plane().setFromNormalAndCoplanarPoint(inward, at.clone().addScaledVector(inward, 0.07 + face - wall)));
      }
    } else {
      // The door bursts out off it, and he is out after you.
      bar.removeFromParent(); this.bar = null;
      this.pos.set(door.x + Math.sin(out) * 0.6, heightAt(door.x, door.z), door.z + Math.cos(out) * 0.6);
      // Out of the house, where he was not to be seen, into the doorway: a body put there fresh.
      g.sovereignForm.remove();
      void g.sovereignForm.place(this.pos.x, this.pos.y, this.pos.z, this.face);
      g.impact(this.pos, 1.2, true, 'flesh');
    }
  }

  /**
   * Try to drive him off with `m`: the first time ever it works (his record, sovereign.ts) and he breaks and is gone for the
   * night; after that it fails, he says so, and he comes on.
   */
  private drive(m: DriveOff): boolean {
    const g = this.g;
    if (!g.sovereign.driveOff(m)) {
      g.ui.toast(REFUSED[m] ?? '', 'big');
      this.stage = 'hunt'; this.t = 0; this.best = Infinity; this.bestT = 0; this.blind = 0; this.seen.copy(g.ppos);
      this.wind = 0;
      return false;
    }
    this.driven = m;
    this.lostBy = 'driven';
    this.stage = 'broken'; this.t = 0; this.wind = 0; this.moving = 0; this.downT = 0; this.climb = 0;
    if (g.dialogueNpc) g.closeDialogue();
    g.sovereignForm.shift(BREAK_FOR);
    g.ui.toast(DRIVEN[m] ?? '', 'big');
    return true;
  }

  /** Driven off: his form breaks, the machine under it shows a moment where he stood, reeling, and he is gone. */
  private broken(dt: number): void {
    const g = this.g, was = this.t - dt; // update has counted this.t on
    if (was < MECH_AT && this.t >= MECH_AT) {
      const rig = g.sovereignForm.rig;
      if (rig) rig.root.visible = false;
      // Reeling back, away from what did it. Loaded already (start), it stands at once; else as soon as it comes.
      const loaded = M.sovereignMechLoaded();
      void g.sovereignMech.place(this.pos.x, this.pos.y, this.pos.z, this.face).then((m) => { if (m && !loaded && this.stage === 'broken') g.sovereignMech.play('stagger', 0); });
      if (loaded) g.sovereignMech.play('stagger', 0);
    }
    if (this.t >= MECH_AT + MECH_FOR) { g.sovereignMech.remove(); this.end(); }
  }

  /** Out of the house he is searching: he is in there a little longer, and the door can be barred on him. */
  private shut(): void {
    const g = this.g;
    if (g.interior || this.t > BAR_FOR || !g.isNight()) this.end();
  }

  private pose(dt: number): void {
    const rig = this.g.sovereignForm.rig;
    if (!rig) return;
    // A new body stands first: its gait then eases up from standing (animateHuman starts from whatever it is first given).
    if (rig !== this.primed) { this.primed = rig; M.animateHuman(rig, this.walkT, 0, 0.016, 0, { run: 0 }); }
    rig.root.position.copy(this.pos);
    if (this.stage === 'search') rig.root.position.sub(INTERIOR_ORIGIN);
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
