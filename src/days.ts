import { settings } from './settings';
import * as THREE from 'three';
import type { Game, Npc, Predator, DialogueOption } from './game';
import * as M from './models';
import { heightAt, mulberry32, ARRIVAL, STEPPE } from './noise';
import { air } from './air';
import { here } from './place';

/**
 * The days of the early epochs, so that no two are alike, and the black wolf that gives the first ones their shape.
 *
 * Epoch I opens on it: coming over the ridge you find it on one of the tribe, out alone gathering sticks. Until there is
 * a fire it keeps coming, and on the nights it dares it walks into the cave and drags somebody out. Whoever it has
 * bitten lies shaking by the cold stones. The first night there is a fire, it walks to the edge of the light, and stops.
 *
 * After that the days have weather, and a herd of mammoths goes through on its way to the lake.
 * What has happened is kept in `Game.done` (so saves have it); who is hurt is `Game.bitten`, an index into the tribe.
 */

const TAU = Math.PI * 2;
type Go = (t: THREE.Vector3, sp?: number, reach?: number) => boolean;
export interface PreyPose { fear: number; squat: number; moving: boolean; jabP?: number }
export type Weather = 'clear' | 'rain' | 'mist' | 'mammoths';

/** Seconds it holds someone down, or has them by the arm, before the others find the courage to come. */
const ALONE = 11;
/** Springs at you in the first fight that come slowly (lesson). */
const LESSON = 4;
const HERD_PATH: [number, number][] = [[152, -4], [112, 2], [78, 26], [44, 64], [0, 64], [-44, 58], [-74, 66]];
const AWAY: [number, number][] = [[-84, 48], [-120, 40], [-168, 44]];

interface Beast { rig: M.MammothRig; pos: THREE.Vector3; face: number; leg: number; walkT: number; off: number; drink: number; speed: number }

export class Days {
  /** The attack on the slope. */
  hunt: 'wait' | 'out' | 'attack' | 'after' | 'lead' | 'over' = 'over';
  victim: Npc | null = null;
  /** In the cave, at night. */
  snatch: 'none' | 'in' | 'drag' | 'over' = 'none';
  /** At the edge of the first firelight. */
  edge: 'none' | 'come' | 'stare' | 'over' = 'none';
  wet = 0;
  mist = 0;
  /** A flash of lightning, 1 fading to 0. */
  flash = 0;
  herd: Beast[] = [];
  private herdDay = 0;
  private t = 0;
  private beat = 0;
  private bites = 0;
  private help: Npc[] = [];
  private snatchNight = -1;
  private weatherDay = 0;

  /**
   * The weather you walked in with from the last land (through a pass): it eases into this land's own from there, and its
   * morning news has already been heard.
   */
  carryWeather(wet: number, mist: number): void {
    this.wet = wet; this.mist = mist;
    this.weatherDay = this.g.day;
  }
  private boltT = 0;

  constructor(private g: Game) {}

  get wolf(): Predator { return this.g.preds[0]; }
  private get hurtOne(): Npc | null { return this.g.bitten >= 0 ? this.g.npcs[this.g.bitten] ?? null : null; }

  /** Something is being played out that nobody should wander into the middle of with small talk. */
  busy(): boolean { return this.hunt === 'out' || this.hunt === 'attack' || this.hunt === 'after' || this.hunt === 'lead' || this.snatch === 'in' || this.snatch === 'drag'; }

  /** The wolf does as this file says, not as the pack does. */
  holds(p: Predator): boolean {
    if (p !== this.wolf || p.state === 'flee' || p.state === 'dead' || p.state === 'off') return false;
    if (this.snatch === 'in' || this.snatch === 'drag' || this.shade > 0 || this.edge === 'come' || this.edge === 'stare') return true;
    return this.hunt === 'attack' && !this.onYou;
  }
  /** You hit it. */
  struck(p: Predator): void {
    if (p !== this.wolf) return;
    this.onYou = true;
    this.shade = 0;
    if (this.snatch === 'drag' || this.edge === 'come' || this.edge === 'stare') { p.state = 'flee'; p.target = null; }
  }
  /**
   * The first fight of your life: the black wolf on the slope, its first LESSON springs at you. It crouches longer, waits longer
   * between, and bites less deep (game.ts), so that somebody who has never played can see it coming, read what to do and do it.
   * It is still a wolf: it bites, and after these it fights as every wolf does.
   */
  lesson(p: Predator): boolean { return p === this.wolf && this.hunt === 'attack' && this.onYou && this.springs < LESSON; }
  sprang(p: Predator): void { if (p === this.wolf && this.hunt === 'attack') this.springs++; }
  private springs = 0;
  /** Out alone by day, and after you. */
  lone(p: Predator): boolean { return p === this.wolf && (this.hunt === 'attack' || this.hunt === 'after'); }
  private onYou = false;

  /* ------------------------------------------------------------ the slope, day one */

  /** A new game: somebody is already out on the slope when the gate opens. */
  begin(): void {
    const g = this.g;
    const n = g.npcs.find((o) => o.role === 'none' && o.rig.root.userData.female) ?? g.npcs[0];
    if (!n || g.done.has('hunted1')) return;
    this.hunt = 'out';
    this.victim = n;
    this.t = 0;
    const p = this.clear(ARRIVAL.x + 5, 61);
    n.pos.copy(p);
    n.face = Math.PI;
    n.task = 'prey';
    n.phase = 0;
    n.timer = 0;
    g.setNpcHeld(n, 'stick');
  }

  /** As if none of it had happened (the playtester, for scenarios about something else). */
  skip(): void {
    const g = this.g;
    for (const n of [this.victim, ...this.help]) if (n && n.task === 'prey') this.free(n);
    if (this.victim && this.hunt !== 'over') { this.victim.pos.set(3, heightAt(3, 5), 5); g.setNpcHeld(this.victim, null); }
    if (g.preds.length && this.hunt !== 'over' && this.hunt !== 'out') g.predOff(this.wolf);
    this.hunt = 'over';
    this.snatch = 'none';
    this.edge = 'none';
    this.victim = null;
    this.help = [];
    g.done.add('hunted1').add('snatched').add('edge');
  }

  private clear(x: number, z: number): THREE.Vector3 {
    for (let i = 0; i < 40; i++) {
      const a = i * 2.4, r = i * 0.35, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (this.g.world.isClear(px, pz, 0.8)) return new THREE.Vector3(px, heightAt(px, pz), pz);
    }
    return new THREE.Vector3(x, heightAt(x, z), z);
  }

  private free(n: Npc): void {
    n.task = 'wander'; n.target = null; n.wait = 1; n.lie = 0; n.inside = null;
    n.rig.root.visible = true;
    this.g.setNpcHeld(n, this.g.roleItem(n.role));
  }

  private cry(n: Npc, vol = 1): void { this.g.sound.play('shriek', { at: n.pos, vol, carry: 26, rate: this.g.voice(n) ** 0.4 }); }

  private place(p: Predator, at: THREE.Vector3, hp: number): void {
    Object.assign(p, { state: 'stalk', hp, dead: 0, deadT: 0, target: null, prey: null, turn: false, beaten: false, wind: 0, open: 0, cool: 1, hop: 0, gallop: 0 });
    p.pos.copy(at).setY(heightAt(at.x, at.z));
    p.shove.set(0, 0, 0);
    p.rig.root.position.copy(p.pos);
    p.rig.root.visible = true;
  }

  private updateHunt(dt: number): void {
    const g = this.g, n = this.victim!, p = this.wolf;
    this.t += dt;
    const you = n.pos.distanceTo(g.ppos);
    if (this.hunt === 'out') {
      // Nor while you read what is in your pack: it would all be over, unheard, by the time you looked up.
      if (g.arrival || g.talking()) { this.t = 0; return; }
      // Coming over the ridge is the moment; hang about at the top and you hear it instead.
      // The pack is the first thing you are told to open, so there is time to get to it before that.
      if (!(you < 20 || (you < 52 && this.sees(n.pos)) || this.t > (g.done.has('packed') ? 14 : 26))) return;
      this.hunt = 'attack';
      this.t = this.beat = this.bites = this.springs = 0;
      this.onYou = false;
      // From the far side, so that all three of you are in the picture.
      const a = Math.atan2(n.pos.z - g.ppos.z, n.pos.x - g.ppos.x) + 0.7;
      this.place(p, this.clear(n.pos.x + Math.cos(a) * 12, n.pos.z + Math.sin(a) * 12), 62);
      p.face = Math.atan2(n.pos.x - p.pos.x, n.pos.z - p.pos.z);
      n.phase = 1;
      this.cry(n);
      g.sound.play('growl', { at: p.pos, vol: 1, carry: 18 });
      g.ui.toast(`<b>A scream, down the slope.</b> A black wolf has someone cornered.${settings.tutorial ? '' : ' <b>Click</b> strike, <b>hold</b> heavy blow, <b>Space</b> spring aside.'}`, 'now');
      return;
    }
    if (this.hunt === 'attack') {
      if (p.state === 'flee' || p.state === 'dead' || p.state === 'off') { this.driven(p.state === 'dead'); return; }
      const yd = p.pos.distanceTo(g.ppos);
      if (!this.onYou && yd < 7.5) {
        this.onYou = true;
        p.state = 'stalk';
        p.cool = 0.8;
        g.packBiteT = 2.2; // a breath first: you have only just come down the slope
        g.sound.play('snarl', { at: p.pos, vol: 1, carry: 10 });
      } else if (this.onYou && yd > 17) this.onYou = false;
      // Nobody came. The rest of them do, at last, with sticks.
      if (this.bites && this.t > ALONE + 13 && !this.help.length) this.rescue(n.pos);
      if (this.help.some((h) => h.pos.distanceTo(p.pos) < 5)) { p.state = 'flee'; p.target = null; }
      return;
    }
    if (this.hunt === 'after') {
      if (n.lie > 0 && this.t > 2.5) n.lie = Math.max(0, n.lie - dt * 0.6);
      if (n.lie <= 0 && you < 2.9 && g.handsFree() && this.t > 1.6) { g.openNpc(n, undefined, true); return; }
      // You went your own way: so do they.
      if (this.t > 40 && !g.talking()) this.home();
      return;
    }
    if (this.hunt === 'lead' && !g.talking()) {
      if (n.pos.distanceTo(g.world.firePos) < 5.2) this.tell();
      else if (this.t > 75) this.home();
    }
  }

  /** Nothing but air between your eyes and somebody standing at `p`. */
  private sees(p: THREE.Vector3): boolean {
    const a = this.g.camera.position, ya = a.y, yb = heightAt(p.x, p.z) + 0.4;
    for (let k = 0.04; k < 1; k += 0.04) if (heightAt(a.x + (p.x - a.x) * k, a.z + (p.z - a.z) * k) > ya + (yb - ya) * k) return false;
    return true;
  }

  /** You died: if it was over the black wolf on the slope, the others came and drove it off without you. */
  fell(): void {
    if (this.hunt !== 'attack' || !this.victim) return;
    this.driven(false, true);
  }

  private driven(dead: boolean, rescued = false): void {
    const g = this.g, n = this.victim!, yours = !rescued && !this.help.length;
    g.done.add('hunted1');
    this.hunt = 'after';
    this.t = 0;
    if (this.bites) g.bitten = g.npcs.indexOf(n);
    for (const h of this.help) this.free(h);
    this.help = [];
    n.phase = 2;
    if (dead) g.done.add('blackdead');
    if (!yours) {
      g.ui.toast(`Two of them come running up the slope, shouting. The black wolf slinks off into the trees. They help <b>${n.name}</b> home. They saw you.`, 'big');
      g.trust = Math.max(0, g.trust - 5);
      this.home();
    }
  }

  private home(): void {
    this.hunt = 'over';
    if (this.victim) this.free(this.victim);
    this.victim = null;
  }

  /** The first words anyone says to you, if it is someone you stood in front of. */
  thanks(n: Npc): { text: string; opts: DialogueOption[] } | null {
    if (this.hunt !== 'after' || n !== this.victim) return null;
    const g = this.g, coat = g.dressed === 'coat', bit = this.bites > 0;
    const go = (trust: number, awe: number, text: string) => () => {
      g.trust = Math.min(100, g.trust + trust);
      g.addAwe(awe);
      this.hunt = 'lead';
      this.t = 0;
      n.phase = 3;
      g.seen = true;
      g.stage(text);
      g.ui.openDialogue(n.name, text, [{ label: 'Go with them', fn: () => g.closeDialogue() }]);
    };
    const come = `"The black one. It comes when it is dark. It takes us from the cave, one, and one, and one." They look at the sun, and pull at your arm. "Come. Before dark."`;
    return {
      text: `${n.name} is shaking${bit ? ', and holding an arm that is red to the elbow' : ''}. They look at the trees, then at you, then at your hands. "You hit it. Nobody hits it."${coat ? ' Their fingers reach for the sleeve of your coat and stop just short. "What are you?"' : ' "You are not from the cave. Who are you?"'}`,
      opts: [
        { label: 'Crouch down and show your empty hands <small>(they will see a stranger who helped)</small>', fn: () => { g.openT = 3.2; go(18, -3, `${n.name} touches your palm with one finger, and lets out a breath. ${come} <b>(+18 Trust)</b>`)(); } },
        { label: 'Let the link on your wrist flare with light <small>(they will see something more)</small>', fn: () => {
          g.envy = Math.min(100, g.envy + 5); g.dependence += 3;
          for (let i = 0; i < 30; i++) g.spark(g.ppos.clone().setY(g.ppos.y + 1), 0x9ffbff, 1);
          go(8, 22, `Cyan light spills from your wrist, and ${n.name} drops to their knees. Then, very carefully, they take hold of your sleeve. ${come} <b>(Awe +22)</b>`)();
        } },
      ],
    };
  }

  /** Back at the cave, they tell it to the rest, with both hands. */
  private tell(): void {
    const g = this.g, n = this.victim!;
    const at = g.world.firePos.clone();
    g.seen = g.met = true;
    n.task = 'errand';
    n.errand = { to: n.pos.clone(), look: g.ppos, t: 10, act: 'orate' };
    g.setNpcHeld(n, null);
    g.sound.play('call', { at: n.pos, vol: 1, carry: 16, rate: g.voice(n) });
    const near = g.npcs.filter((o) => o !== n && o.task === 'wander' && !o.inside).sort((a, b) => a.pos.distanceTo(n.pos) - b.pos.distanceTo(n.pos)).slice(0, 5);
    near.forEach((o, i) => {
      const a = Math.atan2(n.pos.z - at.z, n.pos.x - at.x) + Math.PI + (i - 2) * 0.5;
      o.task = 'errand';
      o.errand = { to: new THREE.Vector3(n.pos.x + Math.cos(a) * 2.6, 0, n.pos.z + Math.sin(a) * 2.6), look: i % 2 ? g.ppos : n.pos, t: 9 + Math.random() * 3, run: i < 2, fear: g.dressed === 'coat' ? 0.4 : 0.1 };
      if (i < 3) g.sound.play('gasp', { at: o.pos, vol: 0.7, carry: 10, delay: 1 + i * 0.8, rate: g.voice(o) });
    });
    g.ui.toast(`<b>${n.name}</b> tells it to the others with both hands: the wolf, the stick, you. One after another, they turn and look at you. <b>Dark is coming, and all they have is a ring of cold stones.</b>`, 'big');
    this.hunt = 'over';
    this.victim = null;
  }

  /* ------------------------------------------------------------ the cave, at night */

  private nightOf(): number { return this.g.phase < 0.5 ? this.g.day - 1 : this.g.day; }

  private maybeSnatch(): void {
    const g = this.g, p = this.wolf;
    if (g.everLit || g.fireLit || !g.isNight() || g.phase < 0.79 || g.phase > 0.9 || g.interior || g.busy || g.talking() || this.busy()) return;
    // Only once they are your people, and while you are near enough to hear it: a story beat played to nobody is lost.
    if (!g.met || g.ppos.distanceTo(g.world.cavePos) > 70) return;
    const night = this.nightOf();
    if (this.snatchNight === night || g.done.has('blackdead') || (g.done.has('snatched') && night % 2 === 0)) return;
    if ((p.state !== 'roam' && p.state !== 'stalk' && p.state !== 'recover') || p.beaten || p.wind > 0 || p.pos.distanceTo(g.ppos) < 4) return;
    const asleep = g.npcs.filter((n) => n.inside === 'cave' && n.task === 'shelter' && n.phase === 3 && g.bitten !== g.npcs.indexOf(n));
    if (asleep.length < 3) return;
    this.snatchNight = night;
    this.snatch = 'in';
    this.victim = asleep[0];
    this.t = 0;
  }

  private updateSnatch(dt: number): void {
    const g = this.g, n = this.victim!, p = this.wolf, c = g.world.cavePos;
    if (p.state === 'flee' || p.state === 'dead' || p.state === 'off' || g.fireLit || !g.isNight()) { this.dropped(p.state === 'dead'); return; }
    this.t += dt;
    g.packBiteT = Math.max(g.packBiteT, 1.5); // the others hold off and watch
    if (this.snatch === 'in') {
      if (this.t > 14) { this.snatch = 'none'; this.victim = null; p.state = 'roam'; p.rig.root.visible = true; return; }
      if (p.rig.root.visible) return; // still on its way (see wolfAct)
      if (this.beat > 0) { this.beat -= dt; return; }
      // Out again, backwards, with somebody's arm in its jaws.
      this.snatch = 'drag';
      this.t = 0;
      p.pos.set(c.x, 0, c.z + 1);
      p.face = Math.PI;
      p.hp = p.maxHp;
      p.rig.root.position.copy(p.pos).setY(heightAt(p.pos.x, p.pos.z));
      p.rig.root.visible = true;
      n.inside = null;
      n.task = 'prey';
      n.phase = 4;
      n.lie = 1;
      n.pos.set(c.x, 0, c.z - 1);
      n.rig.root.visible = true;
      this.cry(n);
      g.ui.toast(g.ppos.distanceTo(c) < 25
        ? `<b>The black wolf has ${n.name}.</b> It is dragging them out of the cave by the arm. <b>Hit it.</b>`
        : `<b>A scream from the cave.</b> The black wolf is dragging someone out into the dark.`, 'now');
      return;
    }
    if (this.t % 2.6 < dt) this.cry(n, 0.9);
    if (this.t > ALONE && !this.help.length) this.rescue(p.pos);
    if (this.help.some((h) => h.pos.distanceTo(p.pos) < 3.4)) { p.state = 'flee'; p.target = null; }
  }

  /** It lets go. */
  private dropped(dead: boolean): void {
    const g = this.g, n = this.victim!, yours = !this.help.length;
    this.snatch = 'over';
    this.t = 0;
    g.done.add('snatched');
    if (dead) g.done.add('blackdead');
    if (n.task !== 'prey') { this.victim = null; this.snatch = 'none'; return; }
    g.bitten = g.npcs.indexOf(n);
    n.phase = 5;
    if (yours) {
      if (!g.god) g.trust = Math.min(100, g.trust + 12);
      g.met = g.seen = true;
      g.ui.toast(`It lets go. <b>${n.name}</b> crawls back toward the cave, and faces look out of the dark at you. <b>(+12 Trust)</b> It will come again. The only thing it has never walked into is a fire.`, 'big');
    } else g.ui.toast(`They come out together, screaming, waving sticks, and the wolf lets go. <b>${n.name}</b> is alive. Tonight. <i>It has never walked into a fire.</i>`, 'big');
  }

  /** Two of them find the courage. */
  private rescue(at: THREE.Vector3): void {
    const g = this.g;
    this.help = g.npcs.filter((n) => n !== this.victim && n !== g.dialogueNpc && (n.task === 'wander' || (n.task === 'shelter' && (n.phase === 3 || n.phase < 2))))
      .sort((a, b) => a.pos.distanceTo(at) - b.pos.distanceTo(at)).slice(0, 2);
    for (const n of this.help) {
      if (n.inside) g.unshelter(n);
      n.task = 'prey';
      n.phase = 6;
      g.setNpcHeld(n, 'stick');
      g.sound.play('call', { at: n.pos, vol: 1, carry: 22, rate: g.voice(n) });
    }
  }

  /* ------------------------------------------------------------ bodies */

  /** What the wolf does while `holds` it. */
  wolfAct(p: Predator, dt: number): void {
    const g = this.g;
    if (this.shade > 0) { p.state = 'stalk'; g.predFace(p, g.ppos, 5, dt); return; }
    if (this.snatch === 'in') {
      if (!p.rig.root.visible) return; // in there, in the dark
      const c = g.world.cavePos, mouth = new THREE.Vector3(c.x, 0, c.z + 1.6);
      p.state = 'roam';
      p.crouch = 0.5;
      if (g.predGo(p, mouth, p.pos.distanceTo(mouth) > 9 ? 5.5 : 1.9, 1.5, dt)) { p.rig.root.visible = false; this.beat = 1.4; const n = this.victim!; this.cry(n, 0.8); }
      return;
    }
    if (this.snatch === 'drag') {
      // Backwards, in heaves, away from the cave.
      const pull = Math.max(0, Math.sin(this.t * 4)) * 1.5;
      p.state = 'stalk';
      p.face = Math.PI;
      p.pos.z += pull * dt;
      p.walkT -= pull * dt * 2.6;
      p.moving = pull > 0.2;
      p.speed = pull;
      p.crouch = 0.45;
      p.snarl = 0.35;
      return;
    }
    if (this.edge === 'come' || this.edge === 'stare') { this.edgeAct(p, dt); return; }
    const n = this.victim!, d = p.pos.distanceTo(n.pos);
    p.state = 'stalk';
    this.beat += dt;
    if (n.lie > 0.5) {
      // Standing over them.
      p.crouch = 0.3; p.snarl = 0.8;
      if (d > 1.5) g.predGo(p, n.pos, 3, 1.4, dt); else g.predFace(p, n.pos, 6, dt);
      return;
    }
    const cycle = this.beat % 3.4;
    if (d > 6) { g.predGo(p, n.pos, 5.2, 4, dt); p.crouch = 0.3; return; }
    if (cycle < 2) {
      // Round them, low, looking for the side the stick is not on.
      const a = Math.atan2(p.pos.z - n.pos.z, p.pos.x - n.pos.x) + 0.5;
      const to = new THREE.Vector3(n.pos.x + Math.cos(a) * 3.9, 0, n.pos.z + Math.sin(a) * 3.9);
      p.snarl = 0.5;
      if (g.predGo(p, to, 1.9, 0.3, dt)) g.predFace(p, n.pos, 6, dt);
      p.crouch = 0.5;
    } else if (cycle < 2.7) { p.crouch = 1; p.snarl = 1; g.predFace(p, n.pos, 10, dt); }
    else if (cycle < 3) {
      // In, and either the stick turns it or it does not.
      p.lunge = 1; p.snarl = 1;
      if (d > 1.5) p.pos.addScaledVector(new THREE.Vector3(Math.sin(p.face), 0, Math.cos(p.face)), 8 * dt);
      p.moving = true; p.speed = 8; p.walkT += dt * 12;
      if (cycle - dt < 2.7) g.sound.play('snarl', { at: p.pos, vol: 1, carry: 14 });
    } else {
      if (cycle - dt < 3 && this.t > ALONE) {
        this.bites++;
        n.lie = 0.01;
        n.flinch = 1;
        this.cry(n);
        g.sound.play('bite', { at: n.pos, vol: 1, carry: 12 });
        for (let i = 0; i < 12; i++) g.spark(n.pos.clone().setY(n.pos.y + 0.8), 0x4a0d0b, 1);
        g.ui.toast(`<b>${n.name} is down.</b>`, 'now');
        return;
      }
      g.predBackOff(p, n.pos, 4.5, dt);
    }
  }

  /** What whoever it is after does: the task 'prey'. Phases: 0 gathering, 1 cornered, 2 saved, 3 leading you home, 4 dragged, 5 let go, 6 coming to help. */
  prey(n: Npc, dt: number, go: Go): PreyPose {
    const g = this.g, p = this.wolf, out: PreyPose = { fear: 0, squat: 0, moving: false };
    const face = (t: THREE.Vector3, k = 8) => { const a = Math.atan2(t.x - n.pos.x, t.z - n.pos.z); n.face += ((((a - n.face + Math.PI) % TAU) + TAU) % TAU - Math.PI) * Math.min(1, k * dt); };
    switch (n.phase) {
      case 0: n.act = 'gather'; n.work = 1 + g.elapsed; break;
      case 1: {
        if (n.lie > 0) { n.lie = Math.min(1, n.lie + dt * 3); out.fear = 1; break; }
        out.fear = 0.45;
        face(p.pos, 9);
        const d = p.pos.distanceTo(n.pos), cycle = this.beat % 3.4;
        // The stick out in front of them, and a jab when it comes in.
        if (!this.onYou && cycle > 2.6) out.jabP = Math.min(1, (cycle - 2.6) / 0.8);
        if (d < 4.6) {
          // Downhill, toward home, never turning their back on it.
          const back = n.pos.clone().sub(p.pos).setY(0).normalize().add(new THREE.Vector3(0, 0, -0.6)).normalize();
          n.pos.addScaledVector(back, 0.75 * dt);
          n.walkT -= dt * 0.75 * 1.8; n.gait = 0.75; out.moving = true;
        }
        if (this.t % 4.2 < dt) this.cry(n, 0.7);
        break;
      }
      case 2:
        out.fear = 0.35 * Math.max(0, 1 - this.t / 6);
        if (n.lie > 0) { out.squat = Math.sin(Math.min(1, n.lie * 1.15) * Math.PI); break; }
        if (n.pos.distanceTo(g.ppos) > 2.6) { if (this.t > 1.4 && g.dialogueNpc !== n) go(g.ppos, 2.2, 2.4); else face(p.pos); } else face(g.ppos);
        break;
      case 3: {
        // Ahead of you, and back for you when you dawdle.
        if (g.dialogueNpc === n) break;
        const you = n.pos.distanceTo(g.ppos), f = g.world.firePos;
        const ahead = n.pos.distanceTo(f) < g.ppos.distanceTo(f) - 1.5;
        if (you > 12 && ahead) { face(g.ppos); n.act = 'orate'; n.work = 1 + g.elapsed; if (this.t % 3 < dt) g.sound.play('call', { at: n.pos, vol: 0.9, carry: 18, rate: g.voice(n) }); } else go(f, you < 6 || !ahead ? 4.3 : 2.6, 4.8);
        break;
      }
      case 4:
        out.fear = 1;
        n.lie = 1;
        n.face = p.face;
        n.pos.copy(p.pos).add(new THREE.Vector3(Math.sin(p.face), 0, Math.cos(p.face)).multiplyScalar(2.2));
        break;
      case 5:
        out.fear = 0.5;
        n.lie = Math.max(0, n.lie - dt * 0.5);
        out.squat = Math.sin(Math.min(1, n.lie * 1.15) * Math.PI); // up by way of their knees
        if (n.lie <= 0) {
          for (const h of this.help) this.free(h);
          this.help = [];
          this.victim = null;
          this.free(n);
        }
        break;
      case 6:
        out.fear = 0.3;
        if (go(p.pos, 5.4, 2.6)) out.jabP = (g.elapsed * 1.4) % 1;
        if (p.state !== 'stalk' && p.state !== 'roam' && this.snatch !== 'over') this.free(n);
        break;
    }
    return out;
  }

  /* ------------------------------------------------------------ the hurt one, and the fire */

  private mornings = 0;

  /** By day whoever was bitten sits by the cold stones; once there is a fire, against it, and mends. */
  private updateHurt(): void {
    const g = this.g, n = this.hurtOne;
    if (!n) return;
    const lit = g.fireLit;
    if (n.task === 'wander' && !n.inside && g.dialogueNpc !== n && (lit || !g.isNight()) && !(n.role === 'firekeeper') && !g.predatorNear(n.pos, 18)) {
      const f = g.world.firePos, r = lit ? 1.9 : 2.1;
      n.task = 'errand';
      n.errand = { to: new THREE.Vector3(f.x + r, 0, f.z + 0.9), look: f, t: 60, squat: 1, fear: lit ? 0 : 0.35 };
    }
    if (n.task === 'errand' && n.errand?.squat) {
      if (!lit && (g.isNight() || g.predatorNear(n.pos, 16))) { n.errand = null; n.task = 'wander'; n.wait = 0; return; }
      n.errand.fear = lit ? 0 : 0.35 + 0.1 * Math.sin(g.elapsed * 9);
    }
    if (!g.everLit && this.mornings !== g.day && !g.isNight() && g.phase > 0.05 && g.phase < 0.4 && n.task === 'errand' && n.pos.distanceTo(g.world.firePos) < 3.5) {
      this.mornings = g.day;
      g.ui.toast(`<b>${n.name}</b> has dragged themselves to the ring of stones and sits there shaking, as if it might be warm. It isn't. The bite will close. The cold is what kills them.`);
    }
    if (lit && g.everLit && !g.done.has('warmed') && n.task === 'errand' && n.pos.distanceTo(g.world.firePos) < 3) {
      g.done.add('warmed');
      if (!g.god) g.trust = Math.min(100, g.trust + 6);
      g.ui.toast(`<b>${n.name}</b> holds both hands out to the fire, and little by little the shaking stops. <b>(+6 Trust)</b>`);
      this.healBy = g.day + 1;
    }
    if (this.healBy && g.day >= this.healBy) { this.healBy = 0; g.bitten = -1; if (n.errand) n.errand.t = 0; }
  }
  private healBy = 0;

  /** A med patch on the bite (src/powers.ts): mended now, not by the fire. */
  mend(): void {
    const g = this.g, n = this.hurtOne;
    if (!n) return;
    this.healBy = 0;
    g.bitten = -1;
    if (n.errand) n.errand.t = 0;
    for (let i = 0; i < 8; i++) g.spark(n.pos.clone().setY(n.pos.y + 0.6), 0x9fe8ff, 1);
    g.ui.toast(`The patch takes the shape of the bite and goes the colour of skin. <b>${n.name}</b> stares at it, then at you, and flexes the leg as if it had never been torn.`);
  }

  private updateEdge(dt: number): void {
    const g = this.g, p = this.wolf;
    if (this.edge === 'none') {
      if (g.done.has('edge') || !g.fireLit || !g.isNight() || g.phase < 0.74 || g.interior || g.epoch !== 1) return;
      if (g.ppos.distanceTo(g.world.firePos) > 14 || p.state !== 'roam' || p.beaten || p.pos.distanceTo(g.world.firePos) > 40) return;
      if (g.npcs.filter((n) => n.pos.distanceTo(g.world.firePos) < 8 && !n.inside).length < 3) return;
      this.edge = 'come';
      this.t = 0;
      return;
    }
    this.t += dt;
    if (!g.fireLit || !this.holds(p)) { this.edge = 'over'; g.done.add('edge'); if (p.state === 'stalk') p.state = 'roam'; return; }
  }

  private edgeAct(p: Predator, dt: number): void {
    const g = this.g, f = g.world.firePos;
    const a = Math.atan2(p.pos.z - f.z, p.pos.x - f.x), spot = new THREE.Vector3(f.x + Math.cos(a) * 11.2, 0, f.z + Math.sin(a) * 11.2);
    p.state = 'roam';
    if (this.edge === 'come') {
      if (!g.predGo(p, spot, p.pos.distanceTo(spot) > 12 ? 4 : 1.3, 0.6, dt) && this.t < 25) return;
      this.edge = 'stare';
      this.t = 0;
      g.sound.play('growl', { at: p.pos, vol: 1, carry: 20 });
      const near = g.npcs.filter((n) => !n.inside && n.task === 'wander' && n.pos.distanceTo(f) < 9).slice(0, 6);
      for (const n of near) { n.task = 'errand'; n.errand = { to: n.pos.clone(), look: p.pos, t: 9, fear: 0.4 }; g.sound.play('gasp', { at: n.pos, vol: 0.7, carry: 8, delay: Math.random() * 0.6, rate: g.voice(n) }); }
      this.help = near.slice(0, 1);
      g.ui.toast('<b>The black wolf walks to the edge of the light, and stops.</b> It looks at the fire. It looks at them. Nobody breathes.', 'big');
      return;
    }
    const n = this.help[0];
    g.predFace(p, f, 5, dt);
    p.snarl = this.t > 3.5 ? 0.6 : 0.1;
    if (n?.errand) {
      // One of them walks up to it, to the very edge, and throws something.
      if (this.t > 4 && this.t < 6.6) n.errand.to = new THREE.Vector3(f.x + Math.cos(a) * 6.5, 0, f.z + Math.sin(a) * 6.5);
      if (this.t > 4) { n.errand.fear = 0; n.errand.t = Math.max(n.errand.t, 2); }
      if (this.t > 6.6) n.errand.act = 'toss';
      if (this.t > 7.2 && this.t - dt <= 7.2) g.sound.play('call', { at: n.pos, vol: 1, carry: 14, rate: g.voice(n) });
    }
    if (this.t < 8.4) return;
    this.edge = 'over';
    this.help = [];
    g.done.add('edge');
    p.state = 'flee';
    p.target = null;
    for (const o of g.npcs) if (o.task === 'errand' && o.errand?.look === p.pos) { o.errand.t = 1 + Math.random() * 2; o.errand.fear = 0; }
    if (!g.god) g.trust = Math.min(100, g.trust + 8);
    g.ui.toast(`${n ? `<b>${n.name}</b> walks to the edge of the light and throws a stick at it.` : 'Somebody shouts at it.'} The wolf turns round, and goes. Then somebody laughs. You don't think any of them has ever laughed at night before.`, 'big');
  }

  /* ------------------------------------------------------------ weather and the herd */

  /** What sort of day it is. The first few are laid out; after that, chance (the same chance every time you load it). */
  weather(day = this.g.day): Weather {
    const e = this.g.epoch;
    if (e > 3) return 'clear';
    if (e === 1 && day <= 5) return (['clear', 'clear', 'mammoths', 'rain', 'mist', 'clear'] as const)[day] ?? 'clear';
    const r = mulberry32(day * 7919 + e * 101)();
    return r < 0.22 ? 'rain' : r < 0.4 ? 'mist' : r < 0.58 && e === 1 ? 'mammoths' : 'clear';
  }

  private updateWeather(dt: number): void {
    const g = this.g, w = this.weather(), ph = g.phase;
    const ease = Math.min(1, dt * 0.12);
    const rain = w === 'rain' && ph > 0.1 && ph < 0.52 ? 1 : 0;
    this.wet += Math.sign(rain - this.wet) * Math.min(Math.abs(rain - this.wet), dt * 0.09);
    this.mist += ((w === 'mist' && ph < 0.42 ? 1 : 0) - this.mist) * ease;
    this.flash = Math.max(0, this.flash - dt * 3.2);
    if (this.weatherDay !== g.day && ph > (w === 'rain' ? 0.12 : 0.03) && ph < 0.5) {
      this.weatherDay = g.day;
      if (w === 'rain') g.ui.toast(g.fireLit ? 'The sky goes dark, and it begins to <b>rain</b>. The fire hisses: it will need feeding faster today.' : `The sky goes dark, and it begins to <b>rain</b>. They crowd under ${here.shelter.kind === 'cave' ? 'the lip of the cave' : `the eaves of the ${here.shelter.name}`} and watch it come down.`);
      if (w === 'mist') g.ui.toast('<b>Mist</b> lies on the land as high as the treetops this morning. You can hear further than you can see, and so can everything else.');
    }
    if (this.wet > 0.7 && !g.interior && (this.boltT -= dt) <= 0) {
      this.boltT = 16 + Math.random() * 22;
      this.flash = 1;
      g.sound.play('thunder', { vol: 0.9, delay: 0.5 + Math.random() * 1.6 });
      for (const n of g.npcs) if (!n.inside && n.task === 'wander') n.flinch = 0.6;
    }
    // Half of them sit the rain out in the dry; the rest have things to do.
    if (w === 'mist' && !g.done.has('shade' + g.day) && this.mist > 0.8 && g.epoch === 1 && !g.interior && !this.busy() && this.wolf.state === 'off' && !g.done.has('blackdead') && g.ppos.length() > 24) {
      // It is watching you, and only you: never where the tribe would see it standing in their camp and carry on.
      const lonely = (v: THREE.Vector3) => v.distanceTo(g.world.firePos) > 30 && g.npcs.every((n) => n.inside || !n.rig.root.visible || n.pos.distanceTo(v) > 28);
      for (const turn of [0.5, -0.5, 1.2, -1.2]) {
        const a = g.pface + turn, at = this.clear(g.ppos.x + Math.sin(a) * 17, g.ppos.z + Math.cos(a) * 17);
        if (!lonely(at) || !this.inView(g.ppos, at)) continue;
        g.done.add('shade' + g.day);
        this.place(this.wolf, at, 62);
        this.shade = 9;
        g.sound.play('growl', { at: this.wolf.pos, vol: 0.9, carry: 12 });
        break;
      }
    }
    if (this.shade > 0) {
      const p = this.wolf;
      this.shade -= dt;
      if (this.shade <= 0 || p.pos.distanceTo(g.ppos) < 9 || p.state === 'flee' || p.state === 'dead') { this.shade = 0; if (p.state !== 'dead') { p.state = 'flee'; p.target = null; } }
    }
  }
  /** No hill between your eyes and its head: it is there to be seen. */
  private inView(eye: THREE.Vector3, at: THREE.Vector3): boolean {
    for (let k = 1; k < 12; k++) {
      const f = k / 12, x = eye.x + (at.x - eye.x) * f, z = eye.z + (at.z - eye.z) * f;
      if (heightAt(x, z) > eye.y + 1.6 + (at.y + 0.6 - eye.y - 1.6) * f) return false;
    }
    return true;
  }
  /** Seconds the black wolf goes on standing in the mist, watching you. */
  shade = 0;

  /** Rain keeps this one in. */
  indoors(n: Npc): boolean { return this.wet > 0.5 && this.g.epoch <= 2 && this.g.npcs.indexOf(n) % 2 === 1 && n.role !== 'firekeeper' && this.g.bitten !== this.g.npcs.indexOf(n); }

  private updateHerd(dt: number): void {
    const g = this.g;
    if (!this.herd.length) {
      if (this.weather() !== 'mammoths' || this.herdDay === g.day || g.phase < 0.03 || g.phase > 0.2) return;
      this.herdDay = g.day;
      if (Math.hypot(g.ppos.x - STEPPE.x, g.ppos.z - STEPPE.z) < 70) return;
      const rng = mulberry32(g.day * 31 + 5);
      for (let i = 0; i < 5; i++) {
        const rig = M.makeMammoth(rng, i === 2), b: Beast = { rig, pos: new THREE.Vector3(HERD_PATH[0][0] + i * 6.5, 0, HERD_PATH[0][1] + (i % 2) * 4), face: -Math.PI / 2, leg: 1, walkT: rng() * 6, off: (rng() - 0.5) * 5, drink: 0, speed: 0 };
        b.pos.y = heightAt(b.pos.x, b.pos.z);
        rig.root.position.copy(b.pos);
        g.outdoor.add(rig.root);
        this.herd.push(b);
      }
      return;
    }
    const path = [...HERD_PATH, ...AWAY];
    this.herd.forEach((b, i) => {
      const [tx, tz] = path[Math.min(b.leg, path.length - 1)];
      const you = Math.hypot(b.pos.x - g.ppos.x, b.pos.z - g.ppos.z);
      let dx = tx - b.pos.x, dz = tz + b.off - b.pos.z;
      const d = Math.hypot(dx, dz), ahead = this.herd[i - 1], gap = ahead ? ahead.pos.distanceTo(b.pos) : 99;
      if (d < 4) { if (b.leg === HERD_PATH.length - 1 && b.drink < 22) b.drink += dt; else b.leg++; }
      let want = b.leg >= path.length || (b.drink > 0 && b.drink < 22) ? 0 : gap < 5 ? 1 : 2.1;
      // Too near: it swings round to face you, and then it is no longer walking past.
      const cross = you < 7.5 && !g.interior && !g.dead;
      if (cross) {
        dx = g.ppos.x - b.pos.x; dz = g.ppos.z - b.pos.z; want = 0;
        if (g.trumpetT <= 0) { g.trumpetT = 7; g.sound.play('trumpet', { at: b.pos, vol: 1, carry: 40 }); g.ui.toast('It swings round and lifts its head. <b>Back away.</b>', 'now'); }
        if (you < 3.6 && g.hurtT > 1.5) { g.hurt(34, 'A mammoth threw you aside', b.pos); }
      }
      b.speed += (want - b.speed) * Math.min(1, dt * 1.2);
      const a = Math.atan2(dx, dz);
      b.face += ((((a - b.face + Math.PI) % TAU) + TAU) % TAU - Math.PI) * Math.min(1, dt * 0.9);
      b.pos.x += Math.sin(b.face) * b.speed * dt;
      b.pos.z += Math.cos(b.face) * b.speed * dt;
      g.world.resolve(b.pos, 1.3);
      b.pos.y = heightAt(b.pos.x, b.pos.z);
      const step = b.walkT;
      b.walkT += dt * b.speed * 1.15;
      if (Math.floor(step / Math.PI) !== Math.floor(b.walkT / Math.PI) && you < 45) {
        g.sound.play('land', { at: b.pos, vol: 0.8, carry: 16, rate: 0.6 });
        if (you < 14) g.jolt.hit(0, 0.18 * (1 - you / 14));
      }
      b.rig.root.position.copy(b.pos);
      b.rig.root.rotation.y = b.face;
      M.animateMammoth(b.rig, b.walkT, b.speed > 0.15);
    });
    g.trumpetT -= dt;
    const lead = this.herd[0];
    if (!g.done.has('herd' + this.herdDay) && Math.hypot(lead.pos.x, lead.pos.z) < 72) {
      g.done.add('herd' + this.herdDay);
      g.sound.play('trumpet', { at: lead.pos, vol: 1, carry: 60 });
      const go = g.npcs.filter((n) => n.task === 'wander' && !n.inside && n.role !== 'firekeeper' && n !== g.dialogueNpc).slice(0, 4);
      go.forEach((n, i) => { n.task = 'errand'; n.errand = { to: this.clear(6 + i * 1.7, 17 + (i % 2) * 1.5), look: lead.pos, t: 34, run: true, fear: 0.12 }; });
      g.ui.toast(this.herdDay <= 2
        ? `The ground hums under your feet. <b>Mammoths</b>, coming through the gap from the grassland on their way to the lake. ${go.length ? `${go[0].name} runs to see, and the others after them.` : ''}`
        : 'The mammoths are going through to the lake again.', 'big');
    }
    if (this.herd.every((b) => b.pos.length() > 125 && b.pos.x < 0 && b.pos.distanceTo(g.ppos) > 60)) this.clearHerd();
  }

  clearHerd(): void {
    for (const b of this.herd) {
      b.rig.root.removeFromParent();
      b.rig.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.geometry.userData.shared) m.geometry.dispose(); });
    }
    this.herd = [];
  }

  /* ------------------------------------------------------------ every frame */

  update(dt: number): void {
    const g = this.g;
    if (g.mode !== 'play') return;
    if (g.epoch !== 4) this.updateWeather(dt); else this.wet = this.mist = this.flash = 0; // Epoch IV: the drought
    if (g.leaving) return; // on the way out of the land: its troubles are behind you
    if (g.epoch !== 1) { if (this.herd.length) this.clearHerd(); return; }
    if (this.hunt !== 'over' && this.victim) this.updateHunt(dt);
    this.maybeSnatch();
    if (this.victim && (this.snatch === 'in' || this.snatch === 'drag')) this.updateSnatch(dt);
    if (!this.busy()) this.updateEdge(dt);
    this.updateHurt();
    if (!g.arrival) this.updateHerd(dt);
  }

  /** The years pass: nothing of this is left. */
  reset(): void {
    this.clearHerd();
    this.hunt = 'over'; this.snatch = 'none'; this.edge = 'none';
    this.victim = null; this.help = [];
    this.wet = this.mist = this.flash = this.shade = 0;
    this.g.bitten = -1;
    for (const n of this.g.npcs) { n.lie = 0; if (n.task === 'prey') this.free(n); }
  }

  /** Why a fire matters today, for the mission list. */
  why(): string {
    const n = this.hurtOne, g = this.g;
    if (g.everLit || !g.met) return '';
    return n ? ` <small>(${n.name} is bitten and freezing, and the black wolf will be back at dark)</small>` : g.done.has('hunted1') ? ' <small>(the black wolf comes back at dark)</small>' : '';
  }
}
