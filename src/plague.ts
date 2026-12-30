/**
 * Epoch V: how the sickness works. Simple rules the player can see, with no dice in them: everyone gathers a dose from sick people
 * near them, from the fouled well and from the crowding; washing, boiling and the ward each cut it. Whoever has had enough care by
 * the time the fever turns lives. Those who have had it do not catch it again, so they nurse the others.
 *
 * Limits, so that no save is ever trapped: never more than a third die, never anyone whose job a goal still rests on, never more
 * than MAX_NAMED of the people you can teach down at once, and `budget` is how many more can fall ill at all.
 */
import * as THREE from 'three';
import * as M from './models';
import type { Cand, Game, Interaction, Npc, Villager } from './game';
import type { City5 } from './epoch5';

export const ILL = { well: 0, coming: 1, sick: 2, mending: 3, had: 4 } as const;
type Person = Npc | Villager;
export interface Health { s: number; t: number; care: number; dose: number; bed: number; /** Seconds until you can do more for them. */ cool: number; cough: number; spot?: THREE.Vector3 }
export interface PlagueSave { on: boolean; budget: number; start: number; dead: string[]; gone: number[]; ever: number; npcs: number[][]; folk: number[][] }

const COMING_T = 18, SICK_T = 100, MEND_T = 22;
const MAX_NAMED = 5;
const NEAR = 5;
const named = (p: Person): p is Npc => 'name' in p;

export class Plague {
  on = false;
  budget = 0;
  /** How many people there were when it came. */
  start = 0;
  /** How many have ever had it. */
  ever = 0;
  dead: string[] = [];
  /** Which of the unnamed died, as places in Game.villagers at the time: taken out again in the same order on a reload. */
  gone: number[] = [];
  private h = new Map<Person, Health>();
  private tick = 0;
  private nurseT = 6;

  constructor(private g: Game, private c: City5) {}

  of(p: Person): Health {
    let h = this.h.get(p);
    if (!h) this.h.set(p, h = { s: ILL.well, t: 0, care: 0, dose: 0, bed: -1, cool: 0, cough: Math.random() * 6 });
    return h;
  }
  /** How fast they go, against how fast they would: it slows people down before they know they have it, and for a while after. */
  pace(p: Person): number { const s = this.on ? this.h.get(p)?.s : undefined; return s === ILL.coming ? 0.55 : s === ILL.mending ? 0.75 : 1; }
  people(): Person[] { return [...this.g.npcs, ...this.g.villagers]; }
  private place(p: Person): number { return named(p) ? this.g.npcs.indexOf(p) : 100 + this.g.villagers.indexOf(p); }
  /** Something that differs from one person to the next and stays the same for each, 0..1. */
  private trait(p: Person): number { return (this.place(p) * 0.618034) % 1; }
  /** Which of the three wells they drink from. */
  wellOf(p: Person): number { return this.place(p) % 3; }

  down(): Person[] { return this.people().filter((p) => { const s = this.of(p).s; return s === ILL.sick || s === ILL.coming; }); }
  sick(): Person[] { return this.people().filter((p) => this.of(p).s === ILL.sick); }
  deaths(): number { return this.dead.length + this.gone.length; }
  maxDeaths(): number { return Math.floor(this.start / 3); }

  /** It comes ashore: the first few, from among those who drink at the fouled well. */
  begin(): void {
    this.on = true;
    this.start = this.people().length;
    this.budget = Math.max(8, Math.round(this.start * 0.3));
    const drink = (p: Person) => this.wellOf(p) === this.c.bad && this.canCatch(p);
    const first = [...this.g.npcs.filter(drink).slice(0, 1), ...this.g.villagers.filter(drink).slice(0, 4)];
    for (const p of first) this.catches(p, COMING_T * 0.6);
  }

  private ebbT = 0;
  /** People packed together, or men back from the field: it runs through the city once more, and `n` more can fall ill. */
  surge(n: number): void {
    this.budget = Math.min(this.budget, 4) + n;
    this.ebbT = 0;
    const next = this.people().filter((p) => this.of(p).s === ILL.well).sort((a, b) => this.of(b).dose - this.of(a).dose);
    let k = Math.ceil(n / 3);
    for (const p of next) { if (!k) break; if (this.canCatch(p)) { this.catches(p, k * 4); k--; } }
  }
  /** Nobody has it any more, and it has nobody left to go to. */
  over(): boolean { return this.on && this.budget <= 0 && !this.people().some((p) => { const s = this.of(p).s; return s > ILL.well && s < ILL.had; }); }
  /** Somebody who did not come back from the field. The same limits hold for them as for the sick. */
  fell(n: Npc): boolean { if (!this.mayDie(n)) return false; this.remove(n); return true; }

  private canCatch(p: Person): boolean {
    const g = this.g, h = this.of(p);
    if (h.s !== ILL.well) return false;
    if (!named(p)) return !p.work && !p.hide;
    if (p === g.dialogueNpc || p === g.rival?.n || p.inside || (p.task !== 'wander' && p.task !== 'errand' && p.task !== 'farm' && p.task !== 'tend')) return false;
    return g.npcs.filter((n) => { const s = this.of(n).s; return s > ILL.well && s < ILL.had; }).length < MAX_NAMED;
  }

  private catches(p: Person, t = 0): void {
    const h = this.of(p);
    h.s = ILL.coming; h.t = t; h.care = 0; h.bed = -1;
    this.budget--;
    this.ever++;
  }

  /* ------------------------------------------------------------ every frame */

  update(dt: number): void {
    if (!this.on) return;
    const g = this.g;
    for (const p of this.people()) {
      const h = this.of(p);
      if (h.s === ILL.well || h.s === ILL.had) continue;
      h.t += dt;
      h.cool = Math.max(0, h.cool - dt);
      if (h.s === ILL.coming && (h.cough -= dt) <= 0) {
        // The first anybody notices of it.
        h.cough = 5 + Math.random() * 6;
        if (named(p)) p.flinch = 0.3;
        if (p.pos.distanceTo(g.ppos) < 14) g.sound.play('cough', { at: p.pos, carry: 4, vol: 0.4 });
      }
      if (h.s === ILL.coming && h.t > COMING_T) this.fall(p, h);
      else if (h.s === ILL.sick) {
        // In the ward with somebody who knows what they are doing is the best place to be; the ward alone is better than a wall.
        if (h.bed >= 0) h.care += dt / (g.has('physician') ? 80 : 220);
        if ((h.cough -= dt) <= 0) {
          h.cough = 4 + Math.random() * 6;
          if (named(p)) p.flinch = 0.35;
          if (p.pos.distanceTo(g.ppos) < 18) g.sound.play('cough', { at: p.pos, carry: 5, vol: 0.55, rate: 0.9 });
        }
        if (h.t > SICK_T) this.turn(p, h);
      } else if (h.s === ILL.mending && h.t > MEND_T) this.up(p, h);
      if (!named(p)) this.folk(p, h, dt);
    }
    if ((this.tick += dt) >= 1) { this.spread(this.tick); this.tick = 0; }
    if ((this.nurseT -= dt) <= 0) this.nurse();
    // Once the city has made up its mind about the war, it burns itself out, whether or not it finds everybody it could have had.
    if (this.c.settled() && this.budget > 0 && (this.ebbT += dt) > 9) { this.ebbT = 0; this.budget--; }
  }

  /** What each of the well takes in, second by second. */
  private spread(dt: number): void {
    const g = this.g, c = this.c, ill = this.sick();
    const wash = g.has('physician') ? 0.5 : 1;
    for (const p of this.people()) {
      const h = this.of(p);
      if (h.s !== ILL.well) continue;
      let close = 0, by: THREE.Vector3 | null = null;
      for (const o of ill) {
        if (o.pos.distanceTo(p.pos) > NEAR) continue;
        close += this.of(o).bed >= 0 ? 0.2 : 1;
        if (this.of(o).bed < 0) by = o.pos;
      }
      const well = c.shut || this.wellOf(p) !== c.bad ? 0 : g.has('physician') ? 0.002 : 0.006;
      h.dose += (Math.min(3, close) * 0.01 + well + 0.0008 * c.crowding()) * wash * dt;
      if (this.budget > 0 && h.dose > 0.7 + 0.6 * this.trait(p) && this.canCatch(p)) { this.catches(p); continue; }
      // The well keep their distance.
      if (by && named(p) && p.task === 'wander' && !p.target && p !== g.dialogueNpc && p.role !== 'physician' && by.distanceTo(p.pos) < 3) {
        const away = p.pos.clone().sub(by).setY(0).normalize().multiplyScalar(5).add(p.pos);
        g.world.resolve(away, 0.5);
        p.target = away;
      }
    }
  }

  private fall(p: Person, h: Health): void {
    if (named(p)) {
      const g = this.g;
      if (p === g.dialogueNpc || g.lesson?.student === p || g.siege?.alarm || p.task === 'battle' || p.inside || p.task === 'shelter') return; // in a moment
      if (p.errand?.carry || p.job) g.setNpcHeld(p, null);
      p.errand = null; p.job = null; p.target = null; p.work = 0;
      p.task = 'ill';
      g.setNpcHeld(p, null);
      g.ui.toast(`<b>${p.name} is sick.</b> They sit down where they are, and the people nearest them get up and move.`);
    }
    h.s = ILL.sick; h.t = 0;
    h.spot = this.wall(p);
  }

  /** Somewhere against a house to sit. */
  private wall(p: Person): THREE.Vector3 {
    const hut = this.g.huts.reduce<{ door: THREE.Vector3; pos: THREE.Vector3 } | null>((a, b) => (!a || b.door.distanceTo(p.pos) < a.door.distanceTo(p.pos) ? b : a), null);
    if (!hut) return p.pos.clone();
    const out = hut.door.clone().sub(hut.pos).setY(0).normalize(), side = this.trait(p) < 0.5 ? 1 : -1;
    const q = hut.door.clone().addScaledVector(out, 0.2).add(new THREE.Vector3(-out.z, 0, out.x).multiplyScalar(side * 1.5));
    this.g.world.resolve(q, 0.4);
    return q;
  }

  /** The fever turns, one way or the other: enough care, or not. */
  private turn(p: Person, h: Health): void {
    if (h.care >= 0.3 + 0.4 * this.trait(p) || !this.mayDie(p)) { h.s = ILL.mending; h.t = 0; return; }
    this.die(p);
  }

  mayDie(p: Person): boolean {
    const g = this.g;
    if (this.deaths() >= this.maxDeaths()) return false;
    if (!named(p)) return true;
    return this.dead.length < Math.floor((g.npcs.length + this.dead.length) / 3) && g.spare(p) && p !== g.dialogueNpc && p !== g.rival?.n;
  }

  private die(p: Person): void {
    const g = this.g, h = this.of(p);
    g.ui.toast(named(p)
      ? `<b>${p.name} has died.</b> ${h.bed >= 0 ? 'Somebody was holding their hand.' : 'Nobody had gone near enough to notice when.'}`
      : h.bed >= 0 ? 'Someone in the ward has died. The others are very quiet.' : 'Someone has died in the street, sitting against a wall.');
    this.remove(p);
  }

  private remove(p: Person): void {
    const g = this.g;
    p.rig.root.removeFromParent();
    this.h.delete(p);
    if (named(p)) { this.dead.push(p.name); p.label.remove(); g.npcs.splice(g.npcs.indexOf(p), 1); } else {
      const i = g.villagers.indexOf(p);
      this.gone.push(i);
      g.villagers.splice(i, 1);
    }
  }

  private up(p: Person, h: Health): void {
    h.s = ILL.had; h.bed = -1; h.spot = undefined;
    if (named(p)) {
      if (p.task === 'ill') { p.task = 'wander'; p.target = null; p.wait = 2; p.lie = 0; }
      this.g.setNpcHeld(p, this.g.roleItem(p.role));
      this.g.ui.toast(`<b>${p.name} is on their feet again.</b> Thinner, and not afraid of it any more. It does not take anyone twice.`);
    } else { p.work = undefined; p.lie = 0; }
  }

  /** Physicians, and those who have had it, go from one to the next with water. Without any, now and then somebody braves it. */
  private nurse(): void {
    const g = this.g;
    this.nurseT = g.has('physician') ? 7 : 16;
    if (g.siege?.alarm) return;
    const need = this.sick().filter((p) => !this.g.npcs.some((n) => n.errand?.look === p.pos)).sort((a, b) => this.of(a).care - this.of(b).care)[0];
    if (!need) return;
    const free = g.npcs.filter((n) => n.task === 'wander' && !n.inside && n !== g.dialogueNpc && n !== g.rival?.n && this.of(n).s !== ILL.coming);
    const good = free.filter((n) => n.role === 'physician' || this.of(n).s === ILL.had);
    const n = (good.length ? good : free).sort((a, b) => a.pos.distanceTo(need.pos) - b.pos.distanceTo(need.pos))[0];
    if (!n) return;
    const by = need.pos.clone().add(n.pos.clone().sub(need.pos).setY(0).normalize().multiplyScalar(1));
    n.task = 'errand';
    n.target = null;
    n.errand = {
      to: by, look: need.pos, t: 5, squat: 1, carry: 'pot', act: 'toss', route: g.siege!.routeTo(need.pos, 1.6),
      then: () => { if (n.pos.distanceTo(need.pos) < 3) this.of(need).care += good.length ? 0.3 : 0.15; },
    };
  }

  /* ------------------------------------------------------------ how it looks */

  /** A sick person's turn in Game.updateNpc. */
  npc(n: Npc, dt: number, go: (t: THREE.Vector3, sp: number, reach: number) => boolean): { squat: number; fear: number } {
    const h = this.of(n);
    if (h.s !== ILL.sick && h.s !== ILL.mending) { n.task = 'wander'; n.lie = 0; return { squat: 0, fear: 0 }; }
    if (h.s === ILL.mending && h.t > MEND_T - 5) { n.lie = Math.max(0, n.lie - dt * 0.5); return { squat: Math.sin(Math.min(1, n.lie * 1.15) * Math.PI), fear: 0 }; }
    const to = h.bed >= 0 ? this.c.bed(h.bed) : h.spot ??= this.wall(n);
    if (n.lie > 0 || Math.hypot(to.x - n.pos.x, to.z - n.pos.z) < 0.5 || go(to, 1.1, 0.45)) {
      if (h.bed < 0) return { squat: 1, fear: 0.12 };
      n.pos.x += (to.x - n.pos.x) * Math.min(1, dt * 3); n.pos.z += (to.z - n.pos.z) * Math.min(1, dt * 3);
      n.face = this.c.bedYaw;
      n.lie = Math.min(1, n.lie + dt * 0.5);
      return { squat: Math.sin(Math.min(1, n.lie * 1.15) * Math.PI), fear: 0 };
    }
    return { squat: 0, fear: 0.1 };
  }

  /** The same for one of the unnamed, through the job slot Game.updateVillager already walks them to. */
  private folk(v: Villager, h: Health, dt: number): void {
    if (h.s === ILL.coming) return;
    const to = h.bed >= 0 ? this.c.bed(h.bed) : h.spot ??= this.wall(v);
    const up = h.s === ILL.mending && h.t > MEND_T - 5;
    const there = Math.hypot(to.x - v.pos.x, to.z - v.pos.z) < 0.6;
    if (h.bed >= 0 && there && !up) { v.pos.x += (to.x - v.pos.x) * Math.min(1, dt * 3); v.pos.z += (to.z - v.pos.z) * Math.min(1, dt * 3); }
    v.work = { to, look: to.clone().add(new THREE.Vector3(Math.sin(this.c.bedYaw), 0, Math.cos(this.c.bedYaw))), sp: 1.1, squat: h.bed < 0 && !up ? 1 : 0 };
    v.lie = Math.max(0, Math.min(1, (v.lie ?? 0) + (h.bed >= 0 && there && !up ? dt * 0.5 : -dt * 0.5)));
  }

  /* ------------------------------------------------------------ what you can do */

  interactions(cand: Cand): void {
    if (!this.on) return;
    const g = this.g, c = this.c;
    this.sick().forEach((p) => {
      const d = p.pos.distanceTo(g.ppos), h = this.of(p), who = named(p) ? p.name : 'them';
      if (d > 2.6) return;
      const asked: Interaction['alt'] = { label: `Ask where ${named(p) ? who : 'they'} drink`, action: () => this.ask(p) };
      // Once you know where they drink, F is the med patch (src/powers.ts), if you carry the kit.
      // On the God route he may have kept the patches for himself (selfish.ts, step 4).
      const ask = g.done.has(`plague:asked:${this.place(p)}`) && !g.done.has('self:4')
        ? g.powers.alt('patch', `Press a med patch on ${who}`, () => this.patch(p), p.pos, named(p) ? [p] : []) ?? asked : asked;
      const bed = c.ward ? c.freeBed() : -1;
      if (h.bed < 0 && bed >= 0) {
        cand(d - 1.4, 1.2, () => ({ id: 'ill', label: `Help ${who} up, and to the fever ward`, hold: 1.4, act: 'gather', action: () => this.lead(p), alt: ask }), 'ill' + this.place(p));
      } else {
        cand(d - 1.2, 1.4, () => ({
          id: 'ill', label: `Give ${who} ${c.taught() ? 'boiled water' : 'water'}, and stay a while`, hold: 2, act: 'gather',
          disabled: h.cool > 0 ? 'let them rest a little' : undefined, action: () => this.tend(p), alt: ask,
        }), 'ill' + this.place(p));
      }
    });
  }

  private lead(p: Person): void {
    const h = this.of(p), bed = this.c.freeBed();
    if (bed < 0) return;
    h.bed = bed;
    if (named(p)) p.target = null;
    this.c.led++;
    this.touched();
    if (this.c.led <= 1) this.g.ui.toast('They weigh almost nothing. People stand back to let you both past, further back than they need to.');
  }

  private tend(p: Person): void {
    const h = this.of(p);
    h.cool = 25;
    h.care += this.c.taught() ? 0.35 : 0.2;
    this.touched();
  }

  /** You sit with them and never fall sick yourself, and people notice. */
  private touched(): void {
    const g = this.g, c = this.c;
    c.touch++;
    if (g.god) g.addAwe(1);
    else { g.trust = Math.min(100, g.trust + 1); c.suspicion = Math.min(100, c.suspicion + 4); }
    if (c.touch === 4) {
      g.ui.toast(g.god
        ? 'You have had your hands on four of them, and you are well. They have started bringing the sick out to lie where your shadow will fall.'
        : 'You have had your hands on four of them, and you are well. Two women at a door stop talking as you pass. <b>They have noticed.</b>', 'big');
    }
  }

  /** The med patch: the fever breaks at once, and they mend. */
  private patch(p: Person): void {
    const h = this.of(p);
    if (h.s !== ILL.sick) return;
    h.s = ILL.mending; h.t = 0;
    for (let i = 0; i < 8; i++) this.g.spark(p.pos.clone().setY(p.pos.y + 0.5), 0x9fe8ff, 1);
    if (!this.g.done.has('plague:patched')) {
      this.g.done.add('plague:patched');
      this.g.ui.toast(`You press the patch to ${named(p) ? `${p.name}'s` : 'the'} neck. Inside a minute the sweat stops and the eyes clear. <b>Everyone in the room saw it.</b>`);
    }
  }

  private ask(p: Person): void {
    const c = this.c, w = this.wellOf(p);
    c.asked++;
    this.g.done.add(`plague:asked:${this.place(p)}`);
    this.g.ui.toast(`${named(p) ? p.name : 'They'} have to think about it. "${['The old well. We always have.', 'The fountain house, in the queue.', 'The one by the harbour gate. It is nearest.'][w]}"`);
  }

  /* ------------------------------------------------------------ saves */

  save(): PlagueSave {
    const r = (n: number) => Math.round(n * 1000) / 1000;
    const row = (p: Person) => { const h = this.of(p); return [h.s, r(h.t), r(h.care), r(h.dose), h.bed]; };
    return { on: this.on, budget: this.budget, start: this.start, ever: this.ever, dead: [...this.dead], gone: [...this.gone], npcs: this.g.npcs.map(row), folk: this.g.villagers.map(row) };
  }

  /** Before a save's people are laid over the town: those who had died by then are not in it. */
  thin(s: PlagueSave): void {
    for (const name of s.dead) { const n = this.g.npcs.find((o) => o.name === name); if (n) this.remove(n); }
    for (const i of s.gone) { const v = this.g.villagers[i]; if (v) this.remove(v); }
    this.dead = [...s.dead]; this.gone = [...s.gone];
  }

  restore(s: PlagueSave): void {
    this.on = s.on; this.budget = s.budget; this.start = s.start; this.ever = s.ever;
    const put = (p: Person | undefined, d: number[]) => {
      if (!p) return;
      const h = this.of(p);
      [h.s, h.t, h.care, h.dose, h.bed] = d;
      if (h.s !== ILL.sick && h.s !== ILL.mending) return;
      const at = h.bed >= 0 ? this.c.bed(h.bed) : h.spot = this.wall(p);
      p.pos.set(at.x, p.pos.y, at.z);
      if (h.bed >= 0) p.lie = 1;
      if (named(p)) { p.task = 'ill'; p.target = null; this.g.setNpcHeld(p, null); }
    };
    s.npcs.forEach((d, i) => put(this.g.npcs[i], d));
    s.folk.forEach((d, i) => put(this.g.villagers[i], d));
  }
}
