import * as THREE from 'three';
import { heightAt } from './noise';
import type { Game } from './game';

/**
 * He tests you on the No-technology route (PLAN.md section 4, agreed 2026-12-30). When a power would save a life, he is
 * there, seen at the edge, to see whether Oren breaks:
 * - Epoch I: the bitten one, freezing, before there has ever been a fire.
 * - Epochs I to III: someone down in a fight.
 * - Epoch V: someone sick in the plague.
 * Only with the kit on you (without it there is nothing to break with). Once an epoch.
 * - Use the power: the route is left the usual way (Game.diverge), he goes at once, and the marked talk follows that
 *   night (sovereigntalk.ts).
 * - Don't: when the danger is over he goes, and at your next talk he says one line about it (`owe`, `said`).
 * State lives in Game.done, so saves keep it: `sovtest:<epoch>` (he came), `sovtest:owe:<epoch>:<kind>` (you held),
 * `sovtest:said` + the same suffix (he has said it).
 */
export type TestKind = 'bite' | 'down' | 'plague';
/** How far off he stands, how near you may come before he goes, how far away before he gives up, and how many seconds
 * of no danger before he goes satisfied. */
export const EDGE = 38, TOO_NEAR = 14, TOO_FAR = 90, CALM = 15;

/** What he says at the next talk, if you held. */
export const TEST_LINE: Record<TestKind, string> = {
  bite: 'You had what would have closed that bite in a breath, and you let the fire do it. I was watching.',
  down: 'One of them lay on the ground, and you had the means to stand them up at once. You let them get up on their own. I was watching.',
  plague: 'They were dying in the street, and you had the means in your coat. You gave them water, and waited. I was watching.',
};

export class SovereignTest {
  /** He is at the edge now, watching this. */
  on: TestKind | null = null;
  private calm = 0;
  private epoch = 0;
  private readonly at = new THREE.Vector3();

  constructor(private g: Game) {}

  /** Someone a power would save right now, near you, or null. */
  need(): { kind: TestKind; at: THREE.Vector3 } | null {
    const g = this.g;
    if (!g.kitOn || g.interior) return null;
    const near = (p: THREE.Vector3, r: number) => Math.hypot(p.x - g.ppos.x, p.z - g.ppos.z) < r;
    if (g.epoch === 1 && g.bitten >= 0 && !g.everLit) {
      const n = g.npcs[g.bitten];
      if (n && !n.inside && near(n.pos, 30)) return { kind: 'bite', at: n.pos };
    }
    if (g.epoch <= 3) {
      const n = g.npcs.find((x) => x.task === 'down' && !x.inside && near(x.pos, 30));
      if (n) return { kind: 'down', at: n.pos };
    }
    if (g.epoch === 5 && g.city5?.plague.on) {
      const p = g.city5.plague.sick().find((x) => near(x.pos, 20));
      if (p) return { kind: 'plague', at: p.pos };
    }
    return null;
  }

  /** The line he owes you from a test you held, or null. */
  owed(): { key: string; line: string } | null {
    for (const k of this.g.done) {
      if (!k.startsWith('sovtest:owe:')) continue;
      const rest = k.slice('sovtest:owe:'.length);
      if (this.g.done.has(`sovtest:said:${rest}`)) continue;
      const kind = rest.split(':')[1] as TestKind;
      if (TEST_LINE[kind]) return { key: rest, line: TEST_LINE[kind] };
    }
    return null;
  }

  /** He has said it (sovereigntalk.ts). */
  said(key: string): void { this.g.done.add(`sovtest:said:${key}`); }

  update(dt: number): void {
    const g = this.g;
    if (this.on) {
      if (g.route !== 'none') { this.leave(false); return; }
      this.calm = this.need() ? 0 : this.calm + dt;
      const d = Math.hypot(this.at.x - g.ppos.x, this.at.z - g.ppos.z);
      if (this.calm > CALM || d < TOO_NEAR || d > TOO_FAR || g.epoch !== this.epoch || g.mode !== 'play' || g.dead) { this.leave(true); return; }
      const r = g.sovereignForm.rig;
      if (r) r.root.rotation.y = Math.atan2(g.ppos.x - this.at.x, g.ppos.z - this.at.z);
      return;
    }
    if (g.route !== 'none' || g.mode !== 'play' || g.arrival || g.dead || g.done.has(`sovtest:${g.epoch}`)) return;
    if (g.sovereignForm.at || g.sovTalk.on || g.signs1.standing || g.signs1.flickering || g.chase3.on) return;
    const n = this.need();
    if (n) void this.come(n.kind, n.at);
  }

  /** He comes to the edge (scenarios call this to skip the wait). */
  async come(kind: TestKind, near: THREE.Vector3): Promise<boolean> {
    const g = this.g;
    if (this.on) return false;
    this.on = kind;
    this.epoch = g.epoch;
    this.calm = 0;
    g.done.add(`sovtest:${g.epoch}`);
    // Beyond the one who needs saving, the way you are facing: you see him over their shoulder.
    this.at.set(near.x + Math.sin(g.pface) * EDGE, 0, near.z + Math.cos(g.pface) * EDGE);
    g.world.resolve(this.at, 0.5);
    this.at.y = heightAt(this.at.x, this.at.z);
    const rig = await g.sovereignForm.place(this.at.x, this.at.y, this.at.z, Math.atan2(g.ppos.x - this.at.x, g.ppos.z - this.at.z));
    if (!rig || this.on !== kind) { this.on = null; return false; }
    g.ui.toast('Beyond them, at the edge of what you can see, <b>a man is standing quite still, watching you.</b> He is not looking at the one who is hurt. He is looking at your hands.', 'big');
    return true;
  }

  /** He goes. `held`: you did not use it. */
  private leave(held: boolean): void {
    const g = this.g, kind = this.on!;
    this.on = null;
    if (!g.sovTalk.on) g.sovereignForm.remove();
    if (held && g.route === 'none') {
      g.done.add(`sovtest:owe:${this.epoch}:${kind}`);
      g.ui.toast('You look up, and the edge is empty. <b>The still man has gone</b>, and whatever he came to see, he saw.');
    } else if (!held) g.ui.toast('When you look up, <b>the still man has gone.</b>');
    g.autosave(true);
  }
}
