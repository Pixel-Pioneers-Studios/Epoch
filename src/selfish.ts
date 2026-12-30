import * as THREE from 'three';
import * as M from './models';
import type { Game, Npc } from './game';
import { DIV } from './divergence';

/**
 * The selfish steps on the God route (PLAN.md section 4, agreed 2026-12-30): the longer Divergence holds at 100, the more
 * Oren does for himself without being told to, so the player feels control slip before the shatter point (not built
 * here: it belongs to Epoch X). Each happens once, in this order, and the player sees it and cannot stop it:
 * 1. At the fire he takes the best cut, with no key press.
 * 2. He walks to the elder's place by the fire and sits in it; from then on the kind dialogue lines read colder (`cold`).
 * 3. He uses the stun bolt on someone who argues with him (needs the kit; without it this step is passed over).
 * 4. In the Epoch V plague he keeps the medicine for himself: no med patch is offered there again (plague.ts).
 * Each calls the selfish hook (Game.diverge('selfish')). Kept in Game.done: `self:1` to `self:4`, `self:3:none`.
 */

/** Seconds held at 100 (DivState.held) before each step may come, and the least seconds between two steps. */
export const SELF_AT = [60, 300, 600, 900], SELF_GAP = 90;

/** The kind lines of the talk menu, and how they read once he has sat in the elder's place. */
const COLD: [RegExp, string][] = [
  [/^Talk$/, 'Let them speak'],
  [/^Offer a gift/, 'Toss them a gift'],
  [/^Ask them to stop a moment/, 'Tell them to stop'],
  [/^Ask them to set down their work/, 'Tell them to put down their work'],
  [/^Show them: /, 'Make them watch: '],
  [/^Leave$/, 'Send them off'],
];
export function cold(label: string): string {
  for (const [re, to] of COLD) if (re.test(label)) return label.replace(re, to);
  return label;
}

export class Selfish {
  private since = 1e9;
  /** Him walking to the elder's place: you watch, and cannot steer. */
  walk: { to: THREE.Vector3; face: number; sit: number } | null = null;

  constructor(private g: Game) {}

  /** The next step, 1 to 4, or 0 when all have happened. */
  next(): number {
    for (let k = 1; k <= 4; k++) if (!this.g.done.has(`self:${k}`) && !this.g.done.has(`self:${k}:none`)) return k;
    return 0;
  }

  update(dt: number): void {
    const g = this.g;
    this.since += dt;
    if (g.route !== 'god' || g.div.v < DIV.GOD || g.mode !== 'play' || g.arrival || g.dead || this.walk) return;
    const k = this.next();
    if (!k || g.div.held < SELF_AT[k - 1] || this.since < SELF_GAP) return;
    if (g.interior || g.talking() || g.busy || g.lesson || g.coaching() || g.inFight() || g.rival || g.foes.raid || g.siege?.alarm || g.chase3.on) return;
    if (k === 3 && !g.kitOn) { g.done.add('self:3:none'); return; }
    if (k === 4 && !(g.epoch === 5 && g.city5?.plague.on)) return;
    if (this.step(k)) { g.done.add(`self:${k}`); this.since = 0; g.diverge('selfish'); g.autosave(true); }
  }

  /** People at the fire with you, and you near it. */
  private atFire(): Npc[] | null {
    const g = this.g, f = g.world.firePos;
    if (!g.fireLit || g.ppos.distanceTo(f) > 10) return null;
    const by = g.npcs.filter((n) => !n.inside && n.rig.root.visible && n.pos.distanceTo(f) < 12);
    return by.length >= 2 ? by : null;
  }

  /** Try step `k` now; true if it happened. Scenarios call it to skip the conditions of time. */
  step(k: number): boolean {
    const g = this.g;
    if (k === 1) {
      if (!this.atFire()) return false;
      M.setHeld(g.player, g.epoch >= 2 ? 'bread' : 'cooked');
      g.oneShot('eat', 1.8);
      g.later(() => g.refreshHeld(), 2000);
      g.food = Math.max(0, g.food - 4);
      g.ui.toast(`Before anyone else has reached in, your hand has taken the best of it off the stones, the piece they always keep for the oldest. <b>You did not decide to.</b> Nobody says a word.`, 'big');
      return true;
    }
    if (k === 2) {
      if (!this.atFire()) return false;
      const f = g.world.firePos, to = new THREE.Vector3(f.x - 1.8, 0, f.z - 0.9);
      g.world.resolve(to, 0.4);
      // Whoever is sitting there gets up and moves.
      for (const n of g.npcs) if (n.pos.distanceTo(to) < 1.2 && n.task === 'errand') { n.errand = null; n.task = 'wander'; n.wait = 0; }
      this.walk = { to, face: Math.atan2(f.x - to.x, f.z - to.z), sit: 0 };
      g.ui.toast('Your feet take you round the fire to <b>the elder\'s place</b>, the warm side, where the oldest has always sat. You sit down in it. Nobody tells you to move.', 'big');
      return true;
    }
    if (k === 3) {
      const n = g.npcs.find((x) => !x.inside && x.rig.root.visible && x.task === 'wander' && x.hp > 0 && x !== g.dialogueNpc && x.pos.distanceTo(g.ppos) < 14);
      if (!n) return false;
      const said = g.epoch >= 3 ? '"You sit up there and we carry. Who said it should be so?"' : '"You eat first now. You sit where the old ones sat. Who said you could?"';
      n.task = 'errand'; n.target = null;
      n.errand = { to: n.pos.clone(), look: g.ppos.clone(), t: 4 };
      g.ui.toast(`<b>${n.name}</b> stands in your way and says it out loud, in front of everyone: ${said}`, 'big');
      g.later(() => {
        if (g.dead || n.hp <= 0) return;
        g.powers.boltAt(n.pos);
        n.task = 'down'; n.timer = 0;
        g.powers.use('bolt', n.pos, [n]);
        g.ui.toast(`Your hand comes up before you have thought it. The bolt takes <b>${n.name}</b> in the chest, and they go down in the dust, shaking. Nobody else says anything.`, 'big');
        g.later(() => {
          if (n.task !== 'down') return;
          n.task = 'recover'; n.timer = 0;
          g.ui.toast(`<b>${n.name}</b> gets up slowly, and does not look at you again.`);
        }, 9000);
      }, 2600);
      return true;
    }
    if (k === 4) {
      const p = g.city5?.plague.sick().find((x) => x.pos.distanceTo(g.ppos) < 4);
      if (!p) return false;
      const who = 'name' in p ? (p as Npc).name : 'They';
      g.ui.toast(g.kitOn
        ? `<b>${who}</b> reaches up for your hand. The strip of patches is already in your other one, and you watch yourself put it back inside your coat. <b>Those are for you.</b> You will not use them on anyone here.`
        : `<b>${who}</b> reaches up for your hand. You have the salve from the hills in your pack, enough for a dozen of them, and you watch yourself walk on. <b>It is for you.</b>`, 'big');
      return true;
    }
    return false;
  }

  /** The walk to the elder's place and the sitting: Game calls this in place of your own steering. Returns metres walked. */
  drive(dt: number): number {
    const g = this.g, w = this.walk!;
    const dx = w.to.x - g.ppos.x, dz = w.to.z - g.ppos.z, d = Math.hypot(dx, dz);
    if (d > 0.15) {
      const sp = Math.min(d, 1.6 * dt);
      g.ppos.x += (dx / d) * sp; g.ppos.z += (dz / d) * sp;
      g.pface = Math.atan2(dx, dz);
      return sp;
    }
    g.pface = w.face;
    w.sit += dt;
    g.crouching = true;
    if (w.sit > 4) this.walk = null;
    return 0;
  }
}
