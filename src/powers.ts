import * as THREE from 'three';
import type { Game, Interaction, Npc, Skill } from './game';

/**
 * The 2879 kit: Med patch, Stun bolt and Cutter (PLAN.md section 4, "Powers"). Each is offered on F beside the hand way
 * on E, is quicker, and is seen.
 *
 * - They come in the pack in Epoch I's valley (Game.openPack): take the kit, or leave it there. Unlimited uses.
 * - A use someone sees (Game.witnessed) raises Divergence: the first of each power in an epoch by its full gain, the next
 *   two by `powerAgain`, after that by nothing (it still brings Sovereign).
 * - The cost, one rule: whoever saw a power used from within WITNESS metres won't learn its craft from you, by hand or
 *   through the link, for the rest of that epoch (`blocks`). Crafts: Med patch, healing; Stun bolt, the spear and the
 *   shield; Cutter, the tools of the age.
 * - Used on Sovereign (Epoch III's chase, sovereign3.ts) each works once ever, his drive-off rule.
 */

export type Power = 'patch' | 'bolt' | 'cutter';
export const POWER_NAME: Record<Power, string> = { patch: 'med patch', bolt: 'stun bolt', cutter: 'cutter' };

/** Who stands nearer than this when a power is used has seen it done. */
export const WITNESS = 12;
/** How far the stun bolt reaches. */
export const BOLT_R = 14;
/** Seen uses after the first, per power per epoch, that still raise Divergence a little. */
const AGAIN_MAX = 2;

/** The craft a power stands in for, by epoch: what a witness will not learn from you. */
function crafts(p: Power, epoch: number): Skill[] {
  if (p === 'patch') return ['heal'];
  if (p === 'bolt') return ['spear', 'shield'];
  return epoch === 1 ? ['spear'] : epoch === 2 ? ['grind'] : epoch === 3 ? ['smelt', 'wheel'] : ['forge'];
}

const BLOCK: Record<Power, string> = {
  patch: 'saw your med patch close a wound, and will not learn the slow way now',
  bolt: 'saw your stun bolt drop one, and will not learn to stand and fight now',
  cutter: 'saw your cutter do it in a breath, and will not learn the slow way now',
};

export class Powers {
  constructor(private g: Game) {}

  /** The F option for `p`: missing without the kit unless the pack still holds it (greyed out then). */
  alt(p: Power, label: string, run: () => void, at: THREE.Vector3, extra: Npc[] = []): Interaction['alt'] {
    const g = this.g;
    if (!g.kitOn) return g.pack && g.epoch === 1 ? { label, disabled: 'the kit is in your pack', action: () => {} } : undefined;
    return { label: `${label} (they will see)`, action: () => { run(); this.use(p, at, extra); } };
  }

  /** A use of `p` at `at`. Seen: Divergence, and everyone within WITNESS (and `extra`) remembers it. */
  use(p: Power, at: THREE.Vector3, extra: Npc[] = []): void {
    const g = this.g, e = g.epoch;
    const saw = g.npcs.filter((n) => n.hp > 0 && n.pos.distanceTo(at) < WITNESS);
    for (const n of extra) if (!saw.includes(n)) saw.push(n);
    if (!saw.length && !g.witnessed(at)) return;
    for (const n of saw) g.done.add(`pw:${e}:${p}:${n.name}`);
    let k = 0;
    while (g.done.has(`pwu:${e}:${p}:${k}`)) k++;
    g.done.add(`pwu:${e}:${p}:${k}`);
    g.diverge(k === 0 ? p : k <= AGAIN_MAX ? 'powerAgain' : 'powerUsual');
  }

  /** Why `n` won't learn `skill` from you now, or undefined. */
  blocks(n: Npc, skill: Skill): string | undefined {
    const e = this.g.epoch;
    for (const p of ['patch', 'bolt', 'cutter'] as Power[]) {
      if (crafts(p, e).includes(skill) && this.g.done.has(`pw:${e}:${p}:${n.name}`)) return `${n.name} ${BLOCK[p]}`;
    }
    return undefined;
  }

  /** The bolt's flight: a thin line of light from your hand to what it hits. */
  private streak(to: THREE.Vector3): void {
    const g = this.g, from = g.ppos.clone().setY(g.ppos.y + 1.3), end = to.clone().setY(to.y + 0.9);
    for (let i = 0; i <= 14; i++) g.spark(from.clone().lerp(end, i / 14), i % 2 ? 0x9fe8ff : 0xffffff, 1);
    for (let i = 0; i < 10; i++) g.spark(end, 0x9fe8ff, 2);
    g.sound.play('knock', { at: end, carry: 14, vol: 0.9, rate: 1.8 });
  }

  /** The bolt, for Sovereign's chase too: the streak and the use. */
  boltAt(to: THREE.Vector3): void { this.streak(to); }

  /** Downed people to patch, and anything alive in bolt range: offered behind whatever is nearer to hand. */
  interactions(cand: (d: number, max: number, make: () => Interaction, id?: string, rank?: number) => void): void {
    const g = this.g;
    if (g.interior || (!g.kitOn && !(g.pack && g.epoch === 1))) return;
    g.npcs.forEach((n, i) => {
      if (n.task !== 'down' || n.inside) return;
      const d = n.pos.distanceTo(g.ppos);
      if (d < 2.4) cand(d, 2.4, () => ({
        id: 'down' + i, label: `${n.name} is down`, disabled: 'they get up when the fight is over',
        action: () => {},
        alt: this.alt('patch', `Press a med patch on ${n.name}`, () => { n.task = 'recover'; n.timer = 0; n.hp = 60; for (let k = 0; k < 8; k++) g.spark(n.pos.clone().setY(n.pos.y + 0.4), 0x9fe8ff, 1); }, n.pos, [n]),
      }), 'down' + i);
    });
    const t = this.target();
    if (t) {
      // Last in line: a stick at your feet, a door or a friend still come first.
      cand(1.99, 2, () => ({
        id: 'bolt', label: `${t.name} is on you`, disabled: 'strike with the spear (click), or throw it (right click)', action: () => {},
        alt: this.alt('bolt', `Stun bolt the ${t.name}`, () => { this.streak(t.pos); t.drop(); }, t.pos),
      }), 'bolt', 1.99);
    }
  }

  /** The nearest thing the bolt can drop: a wolf or cat on the hunt, a raider of a band, a raider over the wall. */
  private target(): { name: string; pos: THREE.Vector3; drop: () => void } | null {
    const g = this.g, at = g.ppos;
    let best: { name: string; pos: THREE.Vector3; drop: () => void } | null = null, bd = BOLT_R;
    for (const p of g.preds) {
      if (p.state === 'off' || p.state === 'dead' || p.state === 'flee') continue;
      const d = p.pos.distanceTo(at);
      if (d < bd) { bd = d; best = { name: p.kind === 'cat' ? 'sabre-tooth' : 'wolf', pos: p.pos, drop: () => g.boltPred(p) }; }
    }
    for (const f of g.foes.live()) {
      if (f.state === 'flee') continue;
      const d = f.pos.distanceTo(at);
      if (d < bd) { bd = d; best = { name: 'raider', pos: f.pos, drop: () => g.foes.bolt(f) }; }
    }
    for (const r of g.siege?.raiders ?? []) {
      if (r.state === 'down' || r.state === 'ship' || r.state === 'hop') continue;
      const d = r.pos.distanceTo(at);
      if (d < bd) { bd = d; best = { name: 'raider', pos: r.pos, drop: () => g.siege!.bolt(r) }; }
    }
    return best;
  }
}
