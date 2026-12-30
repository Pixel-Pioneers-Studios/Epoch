/**
 * The playtester's hands and eyes inside the page (dev builds, `?playtest`). tools/playtest/run.mjs drives it from
 * headless Chrome; any scenario can also call it from the console as `playtest`.
 *
 * It stops the real-time clock (game.manual) and steps the game itself, at a fixed 60 fps, as fast as the machine
 * allows. Every simulated frame it watches for things that look broken, without being told what to look for:
 *  - NaN anywhere in a position or a bone;
 *  - people and animals sunk into the ground, or floating above it;
 *  - anything visible jumping more than a few metres in one frame (a teleport on screen);
 *  - bones snapping: a sudden big turn in one frame against steady motion before it (a pop in an animation);
 *  - uncaught errors and console.error.
 * It can also play: walk somewhere the way a player would (turn the camera, hold W), press and hold keys, and
 * frame shots and filmstrips (a grid of frames of one subject) for whoever judges how things look.
 *
 * The game's private members are reached through `G` on purpose: this is a test harness, not game code.
 */
import { settings } from './settings';
import { quality } from './quality';
import * as THREE from 'three';
import { shiftU } from './shift';
import { air } from './air';
import { World } from './world';
import type { Game } from './game';
import type { LaterEpoch } from './epochs';
import * as M from './models';
import { heightAt } from './noise';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

/** As a player's screen runs: an eased start turns a little each frame, a snap turns all at once either way. */
const FPS = 60;
const DT = 1 / FPS;

export interface Issue { kind: string; who: string; detail: string; t: number; count: number }
type Focus = string | [number, number, number];
export interface ShotOpts {
  /** 'player', 'npc:Ama', 'npc:0', 'wolf', 'wolf:1', 'cat', 'deer:3', 'mammoth:0', 'bird:crow:2', 'fire', 'cave', or a point. */
  focus?: Focus;
  /** Distance from the subject (default suits its size). */
  dist?: number;
  /** Camera height above the subject's feet. */
  height?: number;
  /** Angle around the subject, from straight in front of it (radians; default a three-quarter view). */
  angle?: number;
  /** Look at this height above the subject's feet. */
  aim?: number;
  fov?: number;
}

interface Subject { name: string; root: THREE.Object3D; size: number; face: () => number }

export function install(game: Game): Playtest {
  const pt = new Playtest(game);
  (window as Any).playtest = pt;
  return pt;
}

export class Playtest {
  private G: Any;
  /** Game seconds stepped since install. */
  t = 0;
  issues = new Map<string, Issue>();
  toasts: { t: number; text: string }[] = [];
  /** Every sound the game would have made (nothing is audible here). */
  heard: { t: number; name: string; vol: number }[] = [];
  /** Epoch I's score note by note: theme, player, when it sounds (sound.clock), rate and volume. */
  notes: { theme: string; name: string; at: number; rate: number; vol: number }[] = [];
  /** What the bot did, for the report. */
  log: string[] = [];
  /** Real milliseconds per simulated frame (no drawing). */
  cost = { n: 0, sum: 0, max: 0 };
  private realNow: () => number;
  private timers: { id: number; at: number; fn: (...a: unknown[]) => void; args: unknown[] }[] = [];
  private timerSeq = 0;
  private prevPos = new Map<THREE.Object3D, { p: THREE.Vector3; vis: boolean }>();
  private prevBones = new Map<THREE.Bone, THREE.Quaternion>();
  private prevTurn = new Map<THREE.Bone, number>();
  /** The game's mode last frame: going from play into an epoch's ending is a camera cut (see `check`). */
  private lastMode = '';
  /** Gallery rigs built by `gallery()` (not part of the game). */
  private extra: { name: string; root: THREE.Object3D; anim: (t: number, dt: number) => void }[] = [];
  /** For scenarios: three.js itself, and the uniforms of Sovereign's shift (src/shift.ts). */
  readonly THREE = THREE;
  readonly SHIFT = shiftU;
  /** The light and air every surface reads, uYou and uTalk among them (what fades between the camera and you). */
  readonly AIR = air;

  constructor(public game: Game) {
    this.G = game as Any;
    game.manual = true;
    settings.tutorial = false; // it slows the first blows; 58-tutorial turns it on
    // Game time is the only time: idle motion that reads performance.now() (breathing, glances) follows the steps,
    // not the wall clock, which jumps while screenshots are taken.
    const real = performance.now.bind(performance);
    const t0 = real();
    this.realNow = real;
    performance.now = () => t0 + this.t * 1000;
    // The game's timers too (fades into the cave, delayed toasts): they fire as game time passes, not while the page
    // is busy stepping, when they could not fire at all and would leave the player frozen mid-transition.
    const w = window as Any;
    w.setTimeout = (fn: TimerHandler, ms = 0, ...args: unknown[]) => {
      const id = ++this.timerSeq;
      this.timers.push({ id, at: this.t + Math.max(0, +ms || 0) / 1000, fn: typeof fn === 'function' ? (fn as (...a: unknown[]) => void) : () => {}, args });
      return id;
    };
    w.clearTimeout = (id?: number) => { this.timers = this.timers.filter((x) => x.id !== id); };
    this.adopt(game);
    game.sound.onPlay = (name, vol) => { this.heard.push({ t: +this.t.toFixed(2), name, vol }); };
    // A theme change goes in the sound log as `theme:camp`, `theme:none` and so on.
    game.sound.onTheme = (th) => { this.heard.push({ t: +this.t.toFixed(2), name: `theme:${th ?? 'none'}`, vol: 0 }); };
    game.sound.onNote = (theme, name, at, rate, vol) => { this.notes.push({ theme, name, at: +at.toFixed(3), rate: +rate.toFixed(4), vol: +vol.toFixed(3) }); };
    addEventListener('error', (e) => this.issue('error', 'page', String(e.message)));
    addEventListener('unhandledrejection', (e) => this.issue('error', 'page', String(e.reason?.stack ?? e.reason)));
    const ce = console.error.bind(console);
    console.error = (...a: unknown[]) => { this.issue('console.error', 'page', a.map(String).join(' ').slice(0, 300)); ce(...a); };
  }

  /** Play this game from now on: moving on to a new land builds a new Game on the same page (main.ts, moveOn). */
  adopt(game: Game): void {
    if (this.game === game && (game as Any).ui.toast.wrapped) return;
    const fresh = this.game !== game;
    this.game = game;
    this.G = game as Any;
    game.manual = true;
    this.prevPos.clear(); this.prevBones.clear(); this.prevTurn.clear();
    const ui = this.G.ui;
    const toast = ui.toast.bind(ui);
    ui.toast = (msg: string, kind?: string) => {
      this.toasts.push({ t: +this.t.toFixed(1), text: msg.replace(/<[^>]+>/g, '') });
      toast(msg, kind);
    };
    ui.toast.wrapped = true;
    if (fresh) this.note('a new game took over (a new land)');
  }

  /**
   * What a world built for itself, to compare two builds of the same land: the ground's heights and colours, the wild trees
   * and rocks, the trees. `fresh`: build one all at once for the land being played, as a page load would, to compare with.
   * `of`: that world rather than the one being played (main.ts prints the next land the moment it is built, before any game
   * has changed it).
   */
  worldPrint(fresh = false, of?: World): { ground: number; colour: number; wilds: number; trees: number } {
    const w: Any = fresh ? new World(new THREE.Group(), false, this.G.world.parched) : of ?? this.G.world; // dry, like the land being played
    let ground = 0, colour = 0;
    for (const m of w.ground) {
      const a = m.geometry.attributes;
      for (let i = 0; i < a.position.count; i += 7) { ground += a.position.getY(i); colour += a.color.getX(i) + a.color.getY(i) * 2 + a.color.getZ(i) * 3; }
    }
    const print = { ground: Math.round(ground * 10), colour: Math.round(colour * 10), wilds: w.wilds.reduce((n: number, x: Any) => n + x.parts.length, 0), trees: w.trees.length };
    if (fresh) w.dispose();
    return print;
  }

  /* ------------------------------------------------------------ setup */

  /**
   * A new game as a first-time player sees it after the intro: through the gate, landed, in control. `wolf`: with the
   * black wolf on the slope (src/days.ts); without it, for scenarios about something else.
   */
  newGame(wolf = false): void {
    localStorage.setItem('epoch.introSeen', '1');
    document.getElementById('title')?.classList.add('hidden');
    this.game.start();
    // The landing takes about 7 s; step through it.
    for (let i = 0; i < 24 && this.G.arrival; i++) this.step(0.5);
    this.step(0.3);
    if (!wolf) { this.G.days.skip(); this.prevPos.clear(); }
    this.note('new game: landed');
  }

  /** The tutorial, from the beginning, or off. */
  tutorial(on: boolean): void { settings.tutorial = on; if (on) this.G.tutor.reset(); }

  /** Jump to the start of a later epoch, as `?epoch=` does. */
  /** `div`: Divergence to start at (0..100), or 'god' / the old 'ascendant' for 100, 'wanderer' for 0. */
  resume(epoch: LaterEpoch, div: number | 'god' | 'neutral' | 'none' | 'wanderer' | 'ascendant' = 0): void {
    document.getElementById('title')?.classList.add('hidden');
    const path = div;
    this.game.resume(epoch, typeof div === 'number' ? div : div === 'god' || div === 'ascendant' ? 100 : div === 'neutral' ? 40 : 0);
    // You are put down in another land: that is no teleport.
    this.prevPos.clear();
    this.step(1);
    this.note(`resumed epoch ${epoch} (${path})`);
  }

  /** Time of day: 0 dawn, NIGHT_START (0.7) dusk; night runs to 1. */
  setPhase(phase: number): void { this.G.phase = phase; this.G.wasNight = this.G.isNight(); }

  /** How high the ground is at (x, z). */
  ground(x: number, z: number): number { return heightAt(x, z); }

  /** Put the player at (x, z) on the ground, facing `yaw`. */
  teleport(x: number, z: number, yaw?: number): void {
    this.G.ppos.set(x, heightAt(x, z), z);
    if (yaw !== undefined) { this.G.yaw = yaw; this.G.pface = yaw; }
    this.prevPos.clear();
  }

  /** Named places: fire, cave, camp, meadow, steppe, spawn (as plain arrays). */
  places(): Record<string, [number, number, number]> {
    const w = this.G.world;
    const v = (p: THREE.Vector3) => [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] as [number, number, number];
    const out: Record<string, [number, number, number]> = {};
    for (const k of ['firePos', 'cavePos', 'caveMouth', 'camp', 'meadow', 'steppe']) if (w[k]?.isVector3) out[k.replace(/Pos$/, '')] = v(w[k]);
    return out;
  }

  /* ------------------------------------------------------------ time */

  /** Simulate `sec` game seconds at 30 fps, checking every frame. */
  step(sec: number): void {
    const n = Math.max(1, Math.round(sec * FPS));
    for (let i = 0; i < n; i++) this.tick();
  }

  /** Step until `cond()` holds (checked each frame) or `max` seconds pass. Returns the seconds it took, or -1. */
  until(cond: () => boolean, max: number): number {
    const t0 = this.t;
    while (this.t - t0 < max) {
      this.tick();
      if (cond()) return +(this.t - t0).toFixed(2);
    }
    return -1;
  }

  private tick(): void {
    const a = this.realNow();
    this.game.frame(DT, false);
    const ms = this.realNow() - a;
    this.cost.n++; this.cost.sum += ms; this.cost.max = Math.max(this.cost.max, ms);
    for (const e of this.extra) e.anim(this.t, DT);
    // Drawing is skipped, but bones follow their proxies in updateMatrixWorld (models.ts instance): run it as a draw would.
    this.G.scene.updateMatrixWorld();
    this.t += DT;
    this.runTimers();
    this.check();
  }

  /** The game's timers that game time has reached. */
  private runTimers(): void {
    for (let due = this.timers.filter((x) => x.at <= this.t); due.length; due = this.timers.filter((x) => x.at <= this.t)) {
      this.timers = this.timers.filter((x) => x.at > this.t);
      for (const x of due.sort((a, b) => a.at - b.at)) {
        try { x.fn(...x.args); } catch (e) { this.issue('error', 'timer', String((e as Error)?.stack ?? e).slice(0, 300)); }
      }
    }
  }

  /* ------------------------------------------------------------ the watcher */

  private issue(kind: string, who: string, detail: string): void {
    const key = kind + '|' + who;
    const i = this.issues.get(key);
    if (i) { i.count++; return; }
    this.issues.set(key, { kind, who, detail, t: +this.t.toFixed(2), count: 1 });
  }

  /** Everything with a body that is in the valley right now. */
  subjects(): Subject[] {
    const G = this.G;
    const out: Subject[] = [{ name: 'player', root: G.player.root, size: 1.8, face: () => G.pface }];
    G.npcs.forEach((n: Any) => out.push({ name: 'npc:' + n.name, root: n.rig.root, size: 1.7, face: () => n.face }));
    G.deer.forEach((d: Any, i: number) => out.push({ name: 'deer:' + i, root: d.rig.root, size: 1.6, face: () => d.face }));
    let w = 0;
    G.preds.forEach((p: Any) => out.push({ name: p.kind === 'cat' ? 'cat' : 'wolf:' + w++, root: p.rig.root, size: 1.1, face: () => p.face }));
    [...(G.mammoths ?? []), ...(G.days?.herd ?? [])].forEach((m: Any, i: number) => out.push({ name: 'mammoth:' + i, root: m.rig.root, size: 3.5, face: () => m.rig.root.rotation.y }));
    (G.villagers ?? []).forEach((v: Any, i: number) => out.push({ name: 'villager:' + i, root: v.rig.root, size: 1.7, face: () => v.face }));
    for (const kind of ['goats', 'dogs', 'oxen']) (G.beasts?.[kind] ?? []).forEach((a: Any, i: number) => out.push({ name: `${a.kind}:${i}`, root: a.rig.root, size: a.kind === 'ox' ? 1.6 : 0.8, face: () => a.face }));
    // Not while they are aboard: the lake bed is a long way under the deck.
    (G.siege?.raiders ?? []).forEach((r: Any, i: number) => { if (r.state !== 'ship' && r.state !== 'hop') out.push({ name: 'raider:' + i, root: r.rig.root, size: 1.7, face: () => r.face }); });
    const sov = G.sovereignForm?.rig;
    if (sov) out.push({ name: 'sovereign', root: sov.root, size: 1.8, face: () => sov.root.rotation.y });
    const mech = G.sovereignMech?.rig;
    if (mech?.root.parent) out.push({ name: 'mech', root: mech.root, size: 2.2, face: () => mech.root.rotation.y });
    for (const e of this.extra) out.push({ name: e.name, root: e.root, size: 2, face: () => e.root.rotation.y });
    return out;
  }

  /** Visible and in the scene being drawn (the valley leaves the scene while you are in the cave). */
  private shown(o: THREE.Object3D): boolean {
    let p: THREE.Object3D | null = o, top = o;
    for (; p; p = p.parent) { if (!p.visible) return false; top = p; }
    return top === this.G.scene;
  }

  private check(): void {
    const G = this.G;
    // Behind a fade (into the cave, out of a hut) the world is swapped wholesale on purpose: nobody sees it.
    // So is the cut into an epoch's ending: the people are gathered closer behind it on purpose (finale.ts, gather).
    const cut = G.mode !== this.lastMode;
    this.lastMode = G.mode;
    if (G.busy || cut) { this.prevPos.clear(); this.prevBones.clear(); this.prevTurn.clear(); return; }
    const outdoor: THREE.Object3D = G.outdoor;
    const _p = new THREE.Vector3(), _q = new THREE.Quaternion();
    for (const l of G.birds.lost()) this.issue('bird', l.split(':')[0], l);
    for (const s of this.subjects()) {
      const r = s.root;
      const vis = this.shown(r);
      r.getWorldPosition(_p);
      if (!Number.isFinite(_p.x + _p.y + _p.z)) { this.issue('nan-position', s.name, `position is ${_p.toArray()}`); continue; }
      const prev = this.prevPos.get(r);
      const wasVis = !!prev?.vis;
      if (prev && prev.vis && vis) {
        const d = Math.hypot(_p.x - prev.p.x, _p.z - prev.p.z);
        if (d > 3) this.issue('teleport', s.name, `moved ${d.toFixed(1)} m in one frame while visible`);
      }
      if (prev) { prev.p.copy(_p); prev.vis = vis; } else this.prevPos.set(r, { p: _p.clone(), vis });
      if (!vis) continue;
      // Ground contact, outdoors only (interiors have their own floors; the player can jump and wade).
      if (r.parent === outdoor || (s.name === 'player' && !G.interior)) {
        // Sovereign up a house wall or on its flat roof (sovereign3.ts, `climb`) stands on the house, not the ground.
        const g = s.name === 'sovereign' && G.chase3?.climb > 0 ? Math.min(_p.y, G.chase3.high?.y ?? _p.y) : heightAt(_p.x, _p.z);
        const sink = s.name === 'player' ? 0.6 : 0.35;
        if (_p.y < g - sink) this.issue('sunk', s.name, `${(g - _p.y).toFixed(2)} m under the ground at (${_p.x.toFixed(1)}, ${_p.z.toFixed(1)})`);
        else if (_p.y > g + 1.6 && s.name !== 'player') this.issue('floating', s.name, `${(_p.y - g).toFixed(2)} m above the ground at (${_p.x.toFixed(1)}, ${_p.z.toFixed(1)})`);
      }
      // Bones: NaN, or snapping. A sudden big turn against steady motion (see below).
      const seen = new Set<THREE.Bone>(); // a body's parts share one skeleton: each bone once per frame
      r.traverse((o) => {
        const sm = o as THREE.SkinnedMesh;
        if (!sm.isSkinnedMesh || !sm.visible) return;
        for (const b of sm.skeleton.bones) {
          if (seen.has(b)) continue;
          seen.add(b);
          const q = b.quaternion;
          if (!Number.isFinite(q.x + q.y + q.z + q.w)) { this.issue('nan-bone', s.name, `bone ${b.name} is NaN`); continue; }
          const pq = this.prevBones.get(b);
          if (pq) {
            const ang = 2 * Math.acos(Math.min(1, Math.abs(_q.copy(pq).dot(q))));
            const was = this.prevTurn.get(b) ?? 0;
            // A pop is a sudden jump against steady motion: a fast gallop turns a lot every frame, a snap turns once.
            // Eyes and lids are meant to: that is what darting and blinking are.
            if (ang > 0.5 && ang > was * 3 + 0.25 && wasVis && !/^(eye|lid)/.test(b.name)) this.issue('bone-pop', `${s.name} ${b.name}`, `${b.name} snapped ${(ang * 57.3).toFixed(0)}° in one frame (${(was * 57.3).toFixed(0)}° the frame before), while ${this.doing(s.name)}`);
            this.prevTurn.set(b, ang);
            pq.copy(q);
          } else this.prevBones.set(b, q.clone());
        }
      });
    }
  }

  /** What a subject is up to, for the watcher's reports. */
  doing(name: string): string {
    const G = this.G;
    if (name === 'player') {
      const bits = [G.pmoving ? (G.running ? 'running' : 'walking') : 'standing'];
      if (G.pwork > 0) bits.push(`doing "${G.pact}"`);
      if (!G.grounded) bits.push('in the air');
      if (G.crouchAmt > 0.1) bits.push('crouched');
      if (G.talking()) bits.push('talking');
      if (G.busy) bits.push('in a transition');
      const p = this.prompt();
      if (p) bits.push(`prompt "${p}"`);
      return bits.join(', ');
    }
    if (name.startsWith('npc:')) {
      const n = G.npcs.find((x: Any) => x.name === name.slice(4));
      return n ? `task ${n.task} (phase ${n.phase}${n.held ? ', holding ' + n.held : ''})` : '?';
    }
    if (name.startsWith('raider:')) {
      const r = G.siege?.raiders[+name.slice(7)];
      return r ? `state ${r.state} for ${r.t.toFixed(2)} s (gait ${r.gait}, swing ${r.swing.toFixed(2)}, flinch ${r.flinch.toFixed(2)}, guard ${r.guard.toFixed(2)})` : '?';
    }
    const p = G.preds.find((x: Any) => x.rig.root === this.subject(name)?.root);
    return p ? `state ${p.state}` : 'moving';
  }

  /* ------------------------------------------------------------ hands */

  /** Tap a key for one frame (as a real key press: wasPressed sees it). */
  press(k: string): void {
    const inp = this.G.input;
    k = k.toLowerCase();
    inp.pressed.add(k);
    inp.down.add(k);
    this.tick();
    inp.down.delete(k);
  }

  /** Hold a key for `sec` seconds. */
  hold(k: string, sec: number): void {
    const inp = this.G.input;
    k = k.toLowerCase();
    inp.pressed.add(k);
    inp.down.add(k);
    this.step(sec);
    inp.down.delete(k);
  }

  /** What E would do right now ('' if nothing). */
  prompt(): string {
    const it = this.G.dead || this.G.arrival ? null : this.G.findInteraction();
    return it ? String(it.label) : '';
  }

  /** Press (or hold, if the action needs it) E on whatever is in front of you. Returns what it was. */
  interact(): string {
    const it = this.G.findInteraction();
    if (!it) return '';
    this.note(`E: ${it.label}`);
    if (it.hold) this.hold('e', it.hold + 0.3);
    else this.press('e');
    return String(it.label);
  }

  /** Point of a focus spec (see ShotOpts). */
  where(f: Focus): THREE.Vector3 {
    if (Array.isArray(f)) return new THREE.Vector3(...f);
    const s = this.subject(f);
    if (s) return s.root.getWorldPosition(new THREE.Vector3());
    const pl = this.places()[f];
    if (pl) return new THREE.Vector3(...pl);
    throw new Error('unknown focus ' + f);
  }

  /**
   * Walk to a point or subject the way a player does: turn the view toward it and hold W (and Shift to run).
   * Stops within `reach`. Returns seconds taken, or -1 if it did not get there in `max` seconds; flags 'stuck' if it
   * makes no headway for 4 s, unless something is meant to stop it there (`blocked`).
   */
  walkTo(f: Focus, o: { reach?: number; run?: boolean; max?: number; blocked?: boolean } = {}): number {
    const G = this.G, inp = G.input;
    const reach = o.reach ?? 1.6, max = o.max ?? 60;
    const t0 = this.t;
    let best = Infinity, bestT = this.t;
    inp.down.add('w');
    if (o.run) inp.down.add('shift');
    let res = -1;
    if (G.interior && !Array.isArray(f) && !String(f).startsWith('npc:')) this.leave();
    while (this.t - t0 < max) {
      const target = this.where(f);
      const dx = target.x - G.ppos.x, dz = target.z - G.ppos.z;
      const d = Math.hypot(dx, dz);
      if (d < reach) { res = +(this.t - t0).toFixed(1); break; }
      G.yaw = Math.atan2(dx, dz);
      if (d < best - 0.3) { best = d; bestT = this.t; }
      if (this.t - bestT > 4) { if (!o.blocked) this.issue('stuck', 'player', `walking to ${JSON.stringify(f)}: no headway for 4 s at (${G.ppos.x.toFixed(1)}, ${G.ppos.z.toFixed(1)}), ${d.toFixed(1)} m short`); break; }
      if (G.talking()) break; // someone started talking to you
      this.tick();
    }
    inp.down.delete('w');
    inp.down.delete('shift');
    this.note(`walk to ${JSON.stringify(f)}: ${res < 0 ? 'did not arrive' : res + ' s'}`);
    return res;
  }

  /** Inside the cave or a hut: walk to the way out and use it. */
  leave(): void {
    const G = this.G;
    if (!G.interior) return;
    const inp = G.input;
    inp.down.add('s');
    const ok = this.until(() => /leave the cave|step outside/i.test(this.prompt()), 8);
    inp.down.delete('s');
    if (ok >= 0) { this.interact(); this.until(() => !G.busy, 3); }
    this.note(G.interior ? 'could not find the way out' : 'went outside');
  }

  /** Pick dialogue option `i` (1-based) if a dialogue is open; Escape closes it. */
  say(i: number | 'escape'): void {
    if (i === 'escape') this.press('escape');
    else this.press(String(i));
  }

  /**
   * Play on its own for `sec` seconds, roughly as a curious new player would: walk to people and things, use what is
   * in front of it, answer whoever speaks, and wander off when there is nothing to do. Seeded, so runs repeat.
   */
  autoplay(sec: number, seed = 1): void {
    const G = this.G;
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const t0 = this.t;
    const tried = new Map<string, number>();
    while (this.t - t0 < sec) {
      if (G.dead) { this.note(`autoplay: died (${this.toasts.at(-1)?.text ?? ''})`); return; }
      if (G.busy) { this.step(0.25); continue; }
      if (G.talking()) {
        const n = Math.min(6, G.ui.dialogueOpts?.length ?? 0);
        this.say(n ? 1 + Math.floor(rnd() * n) : 'escape');
        this.step(0.6);
        if (G.talking() && rnd() < 0.3) this.say('escape');
        continue;
      }
      const it = G.findInteraction();
      if (it && (tried.get(it.label) ?? -99) < this.t - 20) {
        tried.set(it.label, this.t);
        this.interact();
        this.step(0.5);
        continue;
      }
      const pick = rnd();
      const npcs = G.npcs.filter((n: Any) => n.rig.root.visible && !n.inside);
      const pl = this.places();
      let goal: Focus;
      if (pick < 0.45 && npcs.length) goal = 'npc:' + npcs[Math.floor(rnd() * npcs.length)].name;
      else if (pick < 0.65 && pl.fire) goal = 'fire';
      else if (pick < 0.8 && pl.meadow) goal = 'meadow';
      else { const a = rnd() * Math.PI * 2, r = 8 + rnd() * 25; goal = [G.ppos.x + Math.cos(a) * r, 0, G.ppos.z + Math.sin(a) * r]; }
      this.walkTo(goal, { reach: 2, max: 25, run: rnd() < 0.3 });
      this.step(0.5 + rnd() * 2);
    }
  }

  note(s: string): void { this.log.push(`[${this.t.toFixed(1)}s] ${s}`); }

  /* ------------------------------------------------------------ eyes */

  subject(name: string): Subject | undefined {
    const all = this.subjects();
    const bird = /^bird:(\w+)(?::(\d+))?$/.exec(name);
    if (bird) {
      const b = this.G.birds.find(bird[1], +(bird[2] ?? 0));
      if (!b) return undefined;
      const root = new THREE.Object3D();
      root.position.copy(b.pos);
      return { name, root, size: bird[1] === 'heron' ? 1 : bird[1] === 'sparrow' ? 0.2 : 0.4, face: () => b.face };
    }
    if (name === 'wolf') return all.find((s) => s.name.startsWith('wolf:') && this.shown(s.root)) ?? all.find((s) => s.name.startsWith('wolf:'));
    if (/^npc:\d+$/.test(name)) return all.filter((s) => s.name.startsWith('npc:'))[+name.slice(4)];
    return all.find((s) => s.name === name);
  }

  /** Aim the camera for a shot (does not draw). */
  frameCamera(o: ShotOpts = {}): void {
    const G = this.G, cam: THREE.PerspectiveCamera = G.camera;
    const f = o.focus ?? 'player';
    const sub = typeof f === 'string' ? this.subject(f) : undefined;
    const at = this.where(f);
    const size = sub?.size ?? 2;
    const face = sub ? sub.face() : G.yaw + Math.PI;
    const ang = face + (o.angle ?? 0.7);
    const dist = o.dist ?? size * 2.6 + 1.5;
    const h = o.height ?? size * 0.75;
    cam.fov = o.fov ?? 40;
    cam.updateProjectionMatrix();
    const cx = at.x + Math.sin(ang) * dist, cz = at.z + Math.cos(ang) * dist;
    cam.position.set(cx, Math.max(at.y + h, heightAt(cx, cz) + 0.4), cz);
    cam.lookAt(at.x, at.y + (o.aim ?? size * 0.5), at.z);
    cam.updateMatrixWorld();
  }

  /** Automatic quality (quality.ts), page-wide: its level and when it changed. */
  readonly quality = quality;
  /** The player's settings, as the menu sets them. */
  readonly settings = settings;

  /**
   * Play `frames` frames as a player's machine would, drawing each, and time them on the wall clock (`Date.now`, since
   * `performance.now` follows game time here). `step` is the game's update, `draw` the drawing up to the picture being
   * read back (which waits for the graphics to finish). `auto`: feed each frame's time to Post.pace and automatic quality
   * as the game's own loop does outside playtests; they never see a frame otherwise, so pictures stay at full quality.
   */
  bench(frames: number, auto = false): { total: number[]; step: number[]; draw: number[]; level: number; scale: number } {
    const G = this.G, gl = G.renderer.getContext() as WebGLRenderingContext, px = new Uint8Array(4);
    const total: number[] = [], step: number[] = [], draw: number[] = [];
    for (let i = 0; i < frames; i++) {
      const a = Date.now();
      this.game.frame(DT, false);
      this.t += DT;
      this.runTimers();
      const b = Date.now();
      G.draw();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const c = Date.now();
      step.push(b - a); draw.push(c - b); total.push(c - a);
      if (auto) {
        G.post.pace(c - a);
        if (quality.feed(c - a, settings, G.post.scale >= 1)) G.applySettings(settings);
      }
    }
    return { total, step, draw, level: quality.level, scale: G.post.scale };
  }

  /** Draw the current frame (from the game's own camera, or framed with `o`). The runner screenshots the page after. */
  draw(o?: ShotOpts): void {
    const G = this.G;
    if (o) {
      this.frameCamera(o);
      // The names over people's heads were placed for the game's camera: place them again for this one, or they float in the sky.
      for (const n of G.npcs) {
        G.updateLabel(n);
        if (n.pos.distanceTo(G.camera.position) > 25) n.label.style.display = 'none'; // as near as they show to you in play
      }
    }
    G.world.statics.update(0, G.camera.position);
    M.updateLods(G.camera.position, G.scene);
    G.draw(true);
    // Fades run on the page's clock, not the game's: see them finished, not half way.
    for (const an of document.getAnimations()) try { an.finish(); } catch { /* endless ones */ }
  }

  /**
   * A grid of `frames` frames of one subject, `every` seconds apart (the game keeps running between them), each
   * labelled with the time and `caption()`. Returns a JPEG data URL.
   */
  filmstrip(o: ShotOpts & { /** From the game's own camera. */ game?: boolean; frames?: number; every?: number; cols?: number; caption?: string }): string {
    const frames = o.frames ?? 8, every = o.every ?? 0.1, cols = o.cols ?? 4;
    const src: HTMLCanvasElement = this.G.renderer.domElement;
    const cw = 400, ch = Math.round((cw * src.height) / src.width);
    const rows = Math.ceil(frames / cols);
    const out = document.createElement('canvas');
    out.width = cw * cols;
    out.height = ch * rows;
    const ctx = out.getContext('2d')!;
    ctx.font = '14px monospace';
    for (let i = 0; i < frames; i++) {
      if (i) this.step(every);
      this.draw(o.game ? undefined : o);
      const x = (i % cols) * cw, y = Math.floor(i / cols) * ch;
      ctx.drawImage(src, x, y, cw, ch);
      const cap = `${this.t.toFixed(2)}s ${o.caption ? this.caption(o.caption) : ''}`;
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(x, y + ch - 20, cw, 20);
      ctx.fillStyle = '#fff';
      ctx.fillText(cap.slice(0, 52), x + 6, y + ch - 6);
      ctx.strokeStyle = '#000';
      ctx.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
    }
    return out.toDataURL('image/jpeg', 0.85);
  }

  /** A caption key: 'npc:Ama' gives that person's task, 'wolf:0' a predator's state, anything else is literal. */
  private caption(k: string): string {
    const G = this.G;
    if (k.startsWith('npc:')) { const n = G.npcs.find((x: Any) => x.name === k.slice(4)); return n ? `${n.name}: ${n.task}${n.inside ? ' (inside)' : ''}` : k; }
    if (k === 'cat' || k.startsWith('wolf')) {
      const ps = G.preds.filter((p: Any) => (k === 'cat' ? p.kind === 'cat' : p.kind === 'wolf'));
      const p = ps[+(k.split(':')[1] ?? 0)];
      return p ? `${p.kind}: ${p.state}` : k;
    }
    return k;
  }

  /* ------------------------------------------------------------ the gallery */

  /**
   * Stand every animal model in a row in good light near the player, each driven through one gait or pose, so their
   * models and animation can be judged up close. Kinds: deer, wolf, blackwolf (the one that hunts in Epoch I), cat, mammoth, calf, ox, goat, kid, dog. Poses: walk, run, idle,
   * stalk, lunge, eat, dead; graze, lie, alert, bark for the last four. Returns the subject names ('gallery:wolf:run', ...) to point shots at.
   */
  gallery(items: { kind: 'deer' | 'wolf' | 'blackwolf' | 'cat' | 'mammoth' | 'calf' | 'ox' | 'goat' | 'kid' | 'dog'; pose: string }[]): string[] {
    const G = this.G;
    const rng = (() => { let s = 9; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
    const base = G.ppos.clone();
    const fwd = new THREE.Vector3(Math.sin(G.yaw), 0, Math.cos(G.yaw));
    const side = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const names: string[] = [];
    items.forEach((it, i) => {
      const spot = base.clone().addScaledVector(fwd, 10).addScaledVector(side, (i - (items.length - 1) / 2) * 6);
      spot.y = heightAt(spot.x, spot.z);
      let root: THREE.Object3D, anim: (t: number, dt: number) => void;
      const moving = it.pose === 'walk' || it.pose === 'run' || it.pose === 'trot';
      if (it.kind === 'deer') {
        const r = M.makeDeer(rng);
        root = r.root;
        anim = (t, dt) => M.animateDeer(r, t * (it.pose === 'run' ? 9 : 4), moving, it.pose === 'run' ? 1 : 0, dt);
      } else if (it.kind === 'wolf' || it.kind === 'blackwolf' || it.kind === 'cat') {
        const r = M.makePredator(rng, it.kind === 'cat' ? 'cat' : 'wolf', it.kind === 'blackwolf');
        root = r.root;
        const g = it.pose === 'run' ? 1 : 0;
        const pose: M.PredatorPose = { crouch: it.pose === 'stalk' ? 1 : 0, lunge: it.pose === 'lunge' ? 1 : 0, eat: it.pose === 'eat', dead: it.pose === 'dead' ? 1 : 0, snarl: it.pose === 'lunge' ? 1 : 0 };
        anim = (t, dt) => M.animatePredator(r, t * (g ? 10 : it.pose === 'stalk' ? 3 : 5), moving || it.pose === 'stalk', g, dt, pose);
      } else if (it.kind === 'ox' || it.kind === 'goat' || it.kind === 'kid' || it.kind === 'dog') {
        const r = M.makeBeast(rng, it.kind === 'kid' ? 'goat' : it.kind, it.kind === 'kid');
        root = r.root;
        const run = it.pose === 'run' ? 1 : 0, sp = run ? 5 : it.pose === 'trot' ? 2.2 : it.kind === 'ox' ? 1.15 : it.kind === 'kid' ? 0.9 : 1.2, trot = it.pose === 'trot' ? 1 : 0, on = (p: string) => (it.pose === p ? 1 : 0);
        anim = (t, dt) => M.animateBeast(r, t * sp * M.beastStride(r, run, trot), moving ? 1 : 0, run, dt, { trot, graze: on('graze'), lie: on('lie'), alert: on('alert') || on('bark'), bark: on('bark') * (t % 0.5 < 0.12 ? 1 : 0) });
      } else {
        const r = M.makeMammoth(rng, it.kind === 'calf');
        root = r.root;
        anim = (t) => M.animateMammoth(r, t * 2.2, moving);
      }
      root.position.copy(spot);
      root.rotation.y = Math.atan2(side.x, side.z); // side-on to the camera behind the player
      G.outdoor.add(root);
      const name = `gallery:${it.kind}:${it.pose}`;
      this.extra.push({ name, root, anim });
      names.push(name);
    });
    return names;
  }

  /* ------------------------------------------------------------ reading the game */

  /** A plain snapshot of what is going on, for checks and the report. */
  state(): Any {
    const G = this.G;
    const r = (v: THREE.Vector3) => [+v.x.toFixed(1), +v.y.toFixed(1), +v.z.toFixed(1)];
    return {
      t: +this.t.toFixed(1), mode: G.mode, epoch: G.epoch, day: G.day, phase: +G.phase.toFixed(3), night: G.isNight(),
      player: { pos: r(G.ppos), hp: Math.round(G.hp), dead: G.dead, dressed: G.dressed, interior: !!G.interior, talking: G.talking(), prompt: this.prompt() },
      met: G.met, seen: G.seen, fireBuilt: G.fireBuilt, fireLit: G.fireLit, food: Math.round(G.food), trust: Math.round(G.trust), awe: Math.round(G.awe),
      npcs: G.npcs.map((n: Any) => ({
        name: n.name, task: n.task, role: n.role, pos: r(n.pos), inside: !!n.inside, visible: n.rig.root.visible,
        scared: !!n.scared, held: n.held ?? null, distToYou: +n.pos.distanceTo(G.ppos).toFixed(1),
      })),
      preds: G.preds.map((p: Any) => ({ kind: p.kind, state: p.state, pos: r(p.pos), visible: p.rig.root.visible, hp: Math.round(p.hp) })),
      deer: { alive: G.deer.filter((d: Any) => d.alive).length, total: G.deer.length },
      mammoths: (G.mammoths ?? []).length,
      dialogue: G.talking() ? (document.getElementById('dialogue')?.innerText ?? '').slice(0, 400) : null,
    };
  }

  /** Everything the watcher saw, plus the cost of a simulated frame. */
  report(): Any {
    return {
      t: +this.t.toFixed(1),
      issues: [...this.issues.values()],
      toasts: this.toasts,
      log: this.log,
      msPerFrame: { avg: +(this.cost.sum / Math.max(1, this.cost.n)).toFixed(2), max: +this.cost.max.toFixed(1), frames: this.cost.n },
    };
  }
}
