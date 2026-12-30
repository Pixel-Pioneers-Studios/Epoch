import * as THREE from 'three';
import { heightAt } from './noise';
import type { Game } from './game';

/**
 * Sovereign comes to talk (PLAN.md section 4, the route). Two scenes, both at night, outdoors, with nobody near:
 * - On the No-technology route, once in each of Epochs I to III, he asks about the people. He is learning them. In
 *   Epoch I only after he has stood on the ridge, so the man from the ridge is the one who comes.
 * - The night after the first use of technology people saw, on any other route, once per save: he saw it, and it is
 *   the last time he comes only to talk (`mark`). From then on the Epoch II sabotage and the Epoch III chase follow it.
 * He stands a few steps behind you, out of view, and the scene opens as you turn. When it closes he is gone.
 */
/** Seconds of dark before he comes, how far from anyone you must be, and how far behind you he stands. */
export const TALK_AFTER = 20, TALK_ALONE = 25, TALK_BEHIND = 5;

interface Talk { ask: string; replies: [string, string][] }

/** What he asks in each epoch, and what he says to each answer. */
export const TALKS: Record<number, Talk> = {
  1: {
    ask: 'They carry meat to the elders, who no longer hunt. Why do they feed them?',
    replies: [
      ['The elders know where the water is in a dry year.', 'So they are kept for what is in their heads. I had not thought of that.'],
      ['Because they are theirs. That is all.', 'Theirs. They have no word for it, and they do it every day.'],
    ],
  },
  2: {
    ask: 'They keep the grain in one basket for all of them, and nobody guards it from the others. Why does nobody take more than their share?',
    replies: [
      ['Everyone would see it.', 'So they keep watch on each other without meaning to.'],
      ['Next winter they will need each other.', 'A debt they keep in their heads instead of in the grain. I see.'],
    ],
  },
  3: {
    ask: 'In the town they argue all day over the marks on the clay, and still they fire the kiln together. I have watched them. How?',
    replies: [
      ['They argue because they care that it is right.', 'Then the noise is part of the work. I will listen to it differently.'],
      ['They need the pots more than they need to win.', 'Need, then. It holds them well enough.'],
    ],
  },
};
export const MARK = {
  ask: 'I saw what you did. They saw it too, and now they will want more of it. I came to talk with you. This is the last time I come only for that.',
  replies: [
    ['It was only once.', 'Once is how it starts. From now on I come for what you give them.'],
    ['They needed it.', 'Then you chose for them. From now on I come for what you give them.'],
  ] as [string, string][],
};

export class SovereignTalk {
  /** Seconds since it got dark tonight; reset by day. */
  private darkT = 0;
  /** He is here and the scene is open. */
  on: 'talk' | 'mark' | null = null;
  /** The test whose line he said in this talk, if any. */
  owe: string | null = null;
  private readonly at = new THREE.Vector3();

  constructor(private g: Game) {}

  /** Which scene is owed now, if any (ignores the time of night and who is near). */
  owed(): 'talk' | 'mark' | null {
    const g = this.g, r = g.sovereign.rec;
    if (g.epoch < 1 || g.epoch > 5) return null;
    if (g.route !== 'none' && r.firstUse && !r.marked && (g.epoch > r.firstUse.epoch || g.day > r.firstUse.day)) return 'mark';
    // From Epoch IV the talks are not written yet: he comes only to say what he saw at a test you held (sovereigntest.ts).
    if (g.epoch > 3 && !g.sovTest.owed()) return null;
    if (g.route === 'none' && !r.talked.includes(g.epoch) && (g.epoch !== 1 || g.signs1.plan().lastSight >= 0)) return 'talk';
    return null;
  }

  /** Why he cannot come right now, or null. */
  blocked(): string | null {
    const g = this.g;
    if (g.mode !== 'play' || g.arrival || g.dead) return 'play';
    if (!g.isNight() || this.darkT < TALK_AFTER) return 'light';
    if (g.interior) return 'inside';
    if (g.lesson || g.coaching() || g.busy || g.talking() || g.crossing?.holds) return 'busy';
    if (g.foes.raid || g.siege?.alarm || g.rival || g.chase3.on || g.signs1.standing || g.signs1.flickering || g.sovTest.on) return 'raid';
    const near = (p: THREE.Vector3) => Math.hypot(p.x - g.ppos.x, p.z - g.ppos.z) < TALK_ALONE;
    if (g.npcs.some((n) => !n.inside && n.rig.root.visible && near(n.pos)) || g.villagers.some((v) => v.rig.root.visible && !!v.rig.root.parent && near(v.pos))) return 'seen';
    return null;
  }

  update(dt: number): void {
    const g = this.g;
    this.darkT = g.isNight() ? this.darkT + dt : 0;
    if (this.on) return;
    const kind = this.owed();
    if (kind && !this.blocked()) void this.come(kind);
  }

  /** He comes now (scenarios call this to skip the wait). */
  async come(kind: 'talk' | 'mark'): Promise<boolean> {
    const g = this.g;
    if (this.on) return false;
    this.on = kind;
    const back = g.pface + Math.PI;
    this.at.set(g.ppos.x + Math.sin(back) * TALK_BEHIND, 0, g.ppos.z + Math.cos(back) * TALK_BEHIND);
    g.world.resolve(this.at, 0.5);
    this.at.y = heightAt(this.at.x, this.at.z);
    const rig = await g.sovereignForm.place(this.at.x, this.at.y, this.at.z, Math.atan2(g.ppos.x - this.at.x, g.ppos.z - this.at.z));
    if (!rig) { this.on = null; return false; }
    g.ui.toast(kind === 'mark' ? 'The birds have stopped. <b>He is standing behind you</b>, close, and this time he does not hide it.'
      : 'The night has gone quiet around you. <b>Somebody is standing behind you.</b> You did not hear him come.', 'big');
    g.modal = true;
    g.guest = { pos: this.at, rig };
    const t = kind === 'mark' ? MARK : TALKS[g.epoch];
    const intro = kind === 'mark' ? '' : g.epoch === 1 ? 'The still man from the ridge. Up close he is clean, too clean, and his breath makes no fog.<br><br>'
      : 'The still man again. The years have not touched him, and his clothes are this land\'s, and too clean.<br><br>';
    // A test you held (sovereigntest.ts): he says one line about it first.
    const owe = kind === 'talk' ? g.sovTest.owed() : null;
    if (owe) { this.owe = owe.key; g.sovTest.said(owe.key); }
    const saw = owe ? `<i>"${owe.line}"</i><br><br>` : '';
    if (!t) {
      g.ui.openDialogue('The still man', `${intro}${saw}`, [{ label: 'Say nothing', fn: () => this.end() }]);
      return true;
    }
    g.ui.openDialogue('The still man', `${intro}${saw}<i>"${t.ask}"</i>`, t.replies.map(([say, back]) => ({
      label: say,
      fn: () => g.ui.openDialogue('The still man', `<i>"${back}"</i>`, [{ label: 'Leave', fn: () => this.end() }]),
    })));
    return true;
  }

  private end(): void {
    const g = this.g;
    if (this.on === 'mark') {
      g.sovereign.mark();
      if (g.epoch === 3) g.done.add(`sov3:${g.day}`); // he has come tonight: no chase after it
    } else g.sovereign.talk(g.epoch);
    this.on = null;
    g.closeDialogue();
    g.sovereignForm.remove();
    g.ui.toast('You look down for a moment, and when you look up <b>he is gone</b>.');
    g.autosave(true);
  }
}
