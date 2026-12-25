import * as THREE from 'three';
import * as M from './models';
import { heightAt, mulberry32 } from './noise';
import { here, type PlaceId } from './place';
import type { Cand, Game, Npc } from './game';
import type { DialogueOption } from './ui';

/**
 * Favors: somebody here wants something only you would walk out for. They come over and ask (the approach in game.ts),
 * you say yes or let it lie, and what they asked for is out in the land, on the compass, until you bring back what you
 * found. Some end in a choice about what to tell them.
 *
 * State lives in `g.done`, so it saves with everything else: `favor:<id>:by:<index of who asked>` once you agree,
 * `favor:<id>:got` once you have it, `favor:<id>` when it is over.
 */
interface Answer { label: string; disabled?: (g: Game) => string | undefined; say: (n: Npc, g: Game) => string }
interface Favor {
  id: string;
  /** Who might ask, and from when. */
  who: (n: Npc, g: Game) => boolean;
  when: (g: Game) => boolean;
  /** What they say when they come over. `way`: which way it is from the camp, in words. */
  ask: (n: Npc, way: string) => string;
  yes: string;
  agreed: (n: Npc) => string;
  /** On the compass and the goals, while it is open. */
  goal: string;
  /** Where it is: next to one of this land's finds, at a spot of its own, or the find itself (reached, not picked up). */
  at: { near?: string; deg?: number; far?: number; find?: string };
  /** What is there, and picking it up; absent when only going there counts. A child named 'take' goes when you pick it up. */
  build?: (rng: () => number) => THREE.Object3D;
  label?: string;
  /** Said when you have it (or got there). */
  found: string;
  /** What you can tell them when you come back. Each says what happens, rewards included. */
  back: (n: Npc) => Answer[];
}

const TRUST = (g: Game, n: number): string => {
  if (g.path === 'wanderer') { g.trust = Math.min(100, g.trust + n); return `+${n} Trust`; }
  g.addAwe(n / 2);
  return `Awe +${n / 2}`;
};
const put = (o: THREE.Object3D, x: number, z: number, turn = 0, y = 0): THREE.Object3D => { o.position.set(x, y, z); o.rotation.y = turn; return o; };
const WAYS = ['east', 'south-east', 'south', 'south-west', 'west', 'north-west', 'north', 'north-east'];
const wayOf = (p: { x: number; z: number }) => WAYS[Math.round(Math.atan2(p.z, p.x) / (Math.PI / 4)) & 7];

const FAVORS: Record<PlaceId, Favor[]> = {
  aegean: [{
    id: 'olive', who: (n) => n.role === 'farmer' || n.role === 'none', when: (g) => g.met,
    ask: (n, way) => `${n.name} looks at the smoke while they talk to you. "There is an olive by our wall, ${way}. My grandfather's grandfather set it. They will have burnt it: they burn those first, because of how long they take. But you can burn an olive to the ground, and sometimes it does not know it is dead. Nobody here is allowed out of the gate. You seem to go where you like."`,
    yes: 'I will look for it', agreed: (n) => `"If there is anything green," ${n.name} says, "cut it low, with some of the old wood on it. Keep it wet."`,
    goal: 'Burnt olive', at: { near: 'farm', far: 16 },
    build: (rng) => {
      const o = new THREE.Group();
      const wood = new THREE.MeshLambertMaterial({ color: 0x4a4038, flatShading: true }), leaf = new THREE.MeshLambertMaterial({ color: 0x8fa36a, side: THREE.DoubleSide });
      for (let i = 0; i < 5; i++) { // the stump: a few black ribs, leaning out
        const h = 0.7 + rng() * 0.7, m = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.27, h, 7), wood);
        m.rotation.set((rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.5);
        o.add(put(m, Math.cos(i * 1.26) * 0.24, Math.sin(i * 1.26) * 0.24, m.rotation.y, h / 2 - 0.05));
      }
      for (let i = 0; i < 6; i++) { const b = M.makeRock(rng, 0.2 + rng() * 0.16, 0x6b655d); b.scale.y *= 0.3; o.add(put(b, (rng() - 0.5) * 3, (rng() - 0.5) * 3, rng() * 6, 0.01)); }
      const shoot = new THREE.Group();
      shoot.name = 'take';
      shoot.add(put(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.6, 5), leaf), 0, 0, 0, 0.3));
      for (let i = 0; i < 12; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.04), leaf); l.rotation.set(0.5, i * 2.4, 0.5); shoot.add(put(l, Math.cos(i * 2.4) * 0.08, -Math.sin(i * 2.4) * 0.08, i * 2.4, 0.14 + i * 0.04)); }
      o.add(put(shoot, 0.52, 0.34));
      return o;
    },
    label: 'Cut the green shoot',
    found: 'Burnt to the root, and the axe marks still in it. You nearly walk away. Then, low down on the side that faces the hills: <b>a shoot as long as your hand, and eleven grey-green leaves.</b> It cannot have been there a week.',
    back: (n) => [
      { label: `Give ${n.name} the shoot, to plant inside the walls`, say: (m, g) => { g.divergence += 1; return `${m.name} counts the leaves, twice. They plant it by the fire, where everyone will have to walk round it, and stand there daring anybody to complain. "Forty years," they say, "and it will be a tree. Come back and see." <b>You can do that.</b> <b>(${TRUST(g, 10)})</b>`; } },
      { label: `Tell ${n.name} it is alive, and that you left it where it is`, say: (m, g) => `You left it, you say, and heaped the ash round it. ${m.name} breathes out. "Then it is still ours. The wall can go, the house can go. That is where it stands." <b>(${TRUST(g, 7)})</b>` },
    ],
  }],
  valley: [{
    id: 'oldone', who: () => true, when: (g) => g.everLit,
    ask: (n, way) => `${n.name} comes close and talks low, so the others do not hear. "My mother's father. He goes out to the dry ground, ${way}. Three nights now. He does not come back." They point. Birds are turning in the sky over there. "His stone. The one always in his hand. You bring it? Then it sits by the fire with us, and he sits with us."`,
    yes: 'I will bring it back', agreed: (n) => `${n.name} grips your arm, hard, and lets go. "Go before the birds finish."`,
    goal: 'His stone', at: { deg: -140, far: 104 },
    build: (rng) => {
      const o = new THREE.Group();
      o.add(put(M.makeRock(rng, 1.3, 0x8a7d6c), 0, 0));
      for (let i = 0; i < 6; i++) { const b = M.makeRock(rng, 0.3 + rng() * 0.2, 0x221613); b.scale.y *= 0.12; o.add(put(b, 1.2 + i * 0.7, (rng() - 0.5) * 0.8, 0, 0.01)); } // flat, near black: what dried there
      const f = M.makeFlintRock(rng).root; f.scale.setScalar(0.45); f.name = 'take'; o.add(put(f, 1.1, -0.9));
      return o;
    },
    label: 'Pick up his stone',
    found: 'Blood dried black on the rock, and drag marks into the long grass that stop where the grass is pressed flat. <b>The cat.</b> His stone lies where he dropped it, the grip worn smooth by one hand for forty years.',
    back: (n) => [
      { label: `Give ${n.name} the stone, and tell them it was the cat`, say: (m, g) => `${m.name} takes it in both hands and says nothing for a long time. Then they carry it to the fire and set it by the stones, where everyone will see it. "Now he sits with us." <b>(${TRUST(g, 10)})</b>` },
      { label: `Give ${n.name} the stone, and say he went quickly`, say: (m, g) => `"Quick," ${m.name} says, and nods, and nods. They set the stone by the fire. You do not know if it was quick. Nobody ever will. <b>(${TRUST(g, 6)})</b>` },
    ],
  }],
  crescent: [{
    id: 'ears', who: (n) => n.role === 'farmer', when: (g) => g.has('farmer'),
    ask: (n, way) => `${n.name} wipes their hands on their legs. "Up on the hill with the stone people, ${way}, the grain is different. Fat ears, and they stay on the stalk when you touch them. Ours fall in the dirt. Nobody goes up there: the stones watch. You are not afraid of stones. Bring me a handful?"`,
    yes: 'I will bring you some', agreed: (n) => `"Only the ones that stay on," ${n.name} says. "Shake the stalk. If it rains seed, leave it."`,
    goal: 'Heavy ears', at: { near: 'pillars', far: 15 },
    build: (rng) => {
      const o = new THREE.Group();
      for (let i = 0; i < 10; i++) o.add(put(M.makeWildGrain(rng), Math.cos(i * 2.4) * (0.4 + i * 0.25), Math.sin(i * 2.4) * (0.4 + i * 0.25), rng() * 6));
      return o;
    },
    label: 'Pick the heavy ears',
    found: 'You shake a stalk and nothing falls. In the wild grain the ears burst at a touch; these hold on until somebody picks them. <b>This is the one.</b> Every wheat field in your century comes from a stand like this.',
    back: (n) => [{
      label: `Give ${n.name} the heavy ears`,
      say: (m, g) => {
        const got = Math.max(0, Math.min(6, g.grainCap() - g.granary));
        g.granary += got;
        return `${m.name} rolls an ear between their fingers and laughs out loud. They sow them that same afternoon, apart from the others. "Next year, more. The year after, all of it." <b>(+${got} grain in the store, ${TRUST(g, 8)})</b>`;
      },
    }],
  }],
  rivers: [{
    id: 'boundary', who: (n) => n.role === 'farmer' || n.role === 'none', when: (g) => g.met,
    ask: (n, way) => `${n.name} is angry and trying not to be. "My field runs to the boundary stone. My neighbour's runs from it. Last night the stone walked ten paces into mine. Stones do not walk. It used to stand down by the water, ${way}. If it was dragged, the ground will say so. Will you look? They will not believe me."`,
    yes: 'I will look', agreed: (n) => `"Look for a hole," ${n.name} says. "A stone that size leaves a hole."`,
    goal: 'Old boundary', at: { deg: 140, far: 100 },
    build: (rng) => {
      const o = new THREE.Group();
      const earth = new THREE.MeshLambertMaterial({ color: 0x3a2c20 }); // Lambert, so the batcher merges the strips (statics.ts)
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshLambertMaterial({ color: 0x1e1610 }));
      hole.rotation.x = -Math.PI / 2; hole.position.y = 0.03; o.add(hole);
      for (let i = 0; i < 7; i++) o.add(put(M.makeRock(rng, 0.2, 0x6b5a46), Math.cos(i * 0.9) * 1, Math.sin(i * 0.9) * 1, 0, 0.02));
      // The sledge's two runners, a metre at a time so they follow the ground (the caller sets each piece on it).
      for (let i = 0; i < 9; i++) for (const s of [-0.45, 0.45]) {
        const g = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 1.05), earth);
        g.rotation.x = -Math.PI / 2; g.position.set(s + Math.sin(i * 0.5) * 0.08, 0.025, 1.1 + i);
        o.add(g);
      }
      return o;
    },
    label: 'Look at the ground',
    found: 'A square hole, still damp at the bottom, and two grooves through the grass toward the town, where somebody dragged a stone on a sledge in the dark. <b>It stood here.</b>',
    back: (n) => [
      { label: `Tell ${n.name} where the stone really stood`, say: (m, g) => `${m.name} goes straight to the neighbour's door with half the street behind them. By sundown the stone is back in its hole, and the neighbour will not look at you. <b>(${TRUST(g, 6)})</b>` },
      {
        label: 'Have a scribe press the line into clay, so no stone can walk again',
        disabled: (g) => (g.has('scribe') ? undefined : 'nobody here can write yet'),
        say: (m, g) => {
          g.archive += 1;
          g.divergence += 2;
          return `The scribe paces it out, writes it down, and both neighbours press their seals into the clay. In your history two cities went to war over a boundary stone like this, and only wrote it down after. <b>This one is written first.</b> <b>(+1 record, ${TRUST(g, 10)})</b>`;
        },
      },
    ],
  }],
  coast: [{
    id: 'sister', who: () => true, when: (g) => g.met && !!g.finds.where('burnt'),
    ask: (n, way) => `${n.name} catches your sleeve. "My sister married up the coast, ${way}, into the town with the red doors. The traders stopped coming from there in the spring. Nobody will walk that road now. You go where you like. Will you look for her?"`,
    yes: 'I will go and look', agreed: (n) => `${n.name} lets go of your sleeve. "Red doors. You cannot miss them."`,
    goal: 'Red doors', at: { find: 'burnt' },
    found: 'One door is still standing, burnt black. Under the soot it was red. Nobody is here, alive or dead: they ran, or the ships took them. <b>You will have to tell them something.</b>',
    back: (n) => [
      { label: `Tell ${n.name} the truth: the town is burnt and empty`, say: (m, g) => `${m.name} sits down where they stand. After a while they get up and go back to work, because the drought does not wait for anybody. "Thank you for going," they say, and mean it. <b>(${TRUST(g, 8)})</b>` },
      { label: `Tell ${n.name} the town got away by sea`, say: (m) => `${m.name}'s whole face changes. "By sea. Of course. She was always good in a boat." <b>They will watch the water for ships for the rest of their life.</b>` },
    ],
  }],
};

interface Live { f: Favor; pos: THREE.Vector3; obj?: THREE.Object3D }

export class Favors {
  private live: Live[] = [];
  private built = 0;
  /** Asked, not yet answered: who came over with which favor. Not saved; they will ask again. */
  private offer: { f: Favor; n: Npc } | null = null;
  constructor(private g: Game) {}

  private by(f: Favor): Npc | null {
    for (const k of this.g.done) {
      const m = k.match(new RegExp(`^favor:${f.id}:by:(\\d+)$`));
      if (m) return this.g.npcs[+m[1]] ?? this.g.npcs[0] ?? null;
    }
    return null;
  }
  private state(f: Favor): 'new' | 'open' | 'got' | 'over' {
    const d = this.g.done;
    return d.has(`favor:${f.id}`) ? 'over' : d.has(`favor:${f.id}:got`) ? 'got' : this.by(f) ? 'open' : 'new';
  }

  /** The things of this epoch's favours, if they are not set out yet. */
  ready(): void { for (const _ of this.readying()); }

  /** The same a little at a time, while the last land is still being played (Game.prepare): one favour's things a step. */
  *readying(): Generator<boolean | void> { if (this.built !== this.g.epoch) yield* this.build(); }

  private *build(): Generator<boolean | void> {
    const g = this.g;
    for (const l of this.live) l.obj?.removeFromParent();
    this.live = [];
    this.offer = null;
    for (const f of FAVORS[here.id]) {
      let pos: THREE.Vector3 | null = null;
      if (f.at.find) pos = g.finds.where(f.at.find);
      else if (f.at.near) {
        const c = g.finds.where(f.at.near);
        if (c) pos = g.finds.place((Math.atan2(c.z, c.x) * 180) / Math.PI + 9, Math.hypot(c.x, c.z) + (f.at.far ?? 12) * 0.4, 3);
      } else pos = g.finds.place(f.at.deg!, f.at.far!, 3);
      if (!pos || !pos.lengthSq()) continue;
      const l: Live = { f, pos };
      if (f.build) {
        g.world.clearLand(pos.x, pos.z, 4);
        const obj = f.build(mulberry32(Math.round(pos.x * 41 + pos.z * 3)));
        // Its +z (where drag marks lead) points home, to the camp; each piece then stands on the ground under it.
        obj.rotation.y = Math.atan2(-pos.x, -pos.z);
        const cy = Math.cos(obj.rotation.y), sy = Math.sin(obj.rotation.y);
        for (const c of obj.children) {
          const wx = c.position.x * cy + c.position.z * sy, wz = -c.position.x * sy + c.position.z * cy;
          c.position.y += heightAt(pos.x + wx, pos.z + wz) - pos.y;
        }
        obj.position.copy(pos);
        g.outdoor.add(obj);
        g.world.statics.add(obj);
        l.obj = obj;
      }
      this.live.push(l);
      yield true;
    }
    this.built = g.epoch; // only now: a build left half done (its land's turn came first) is started again by ready()
  }

  update(): void {
    const g = this.g;
    if (g.mode !== 'play' || g.arrival || !g.finds.ready) return;
    this.ready();
    for (const l of this.live) {
      // Only going there counts: the find itself (the town, for the sister).
      if (!l.f.build && this.state(l.f) === 'open' && Math.hypot(l.pos.x - g.ppos.x, l.pos.z - g.ppos.z) < 12) this.take(l);
      const thing = l.obj?.getObjectByName('take');
      if (thing) thing.visible = this.state(l.f) === 'open' || this.state(l.f) === 'new';
    }
  }

  private take(l: Live): void {
    const g = this.g;
    g.done.add(`favor:${l.f.id}:got`);
    g.sound.play('chime', { vol: 0.6 });
    const n = this.by(l.f);
    g.ui.toast(`${l.f.found}${n ? `<br><small>Go back to ${n.name}.</small>` : ''}`, 'big');
  }

  /** Somebody near you with a favor to ask, for the approach: who, and what they say. */
  pitch(pool: Npc[]): { n: Npc; text: string } | null {
    const g = this.g;
    // An ask nobody answered (you left, or they gave up coming over) is dropped: they will come and ask again.
    this.offer = null;
    if (!this.live.length) return null;
    for (const l of this.live) {
      if (this.state(l.f) !== 'new' || !l.f.when(g)) continue;
      const n = pool.find((o) => l.f.who(o, g));
      if (!n) continue;
      this.offer = { f: l.f, n };
      return { n, text: l.f.ask(n, wayOf(l.pos)) };
    }
    return null;
  }

  /** What you can say to `n` about a favor: yes to one they asked, or what you found for one you took on. */
  options(n: Npc, opts: DialogueOption[], reply: (text: string) => void): void {
    const g = this.g;
    if (this.offer?.n === n && this.state(this.offer.f) === 'new') {
      const f = this.offer.f;
      opts.push({
        label: f.yes,
        fn: () => {
          g.done.add(`favor:${f.id}:by:${g.npcs.indexOf(n)}`);
          this.offer = null;
          g.ui.toast(`Favor for ${n.name}: <b>${f.goal}</b> (on your compass)`);
          reply(f.agreed(n));
        },
      });
    }
    for (const l of this.live) {
      if (this.state(l.f) !== 'got' || this.by(l.f) !== n) continue;
      for (const a of l.f.back(n)) {
        const why = a.disabled?.(g);
        opts.push({ label: a.label, disabled: why, fn: () => { g.done.add(`favor:${l.f.id}`); g.sound.play('chime', { vol: 0.7 }); reply(a.say(n, g)); } });
      }
    }
  }

  interactions(cand: Cand): void {
    const g = this.g;
    for (const l of this.live) {
      if (!l.f.build || this.state(l.f) !== 'open') continue;
      const key = `favor:${l.f.id}`;
      cand(Math.hypot(l.pos.x - g.ppos.x, l.pos.z - g.ppos.z) - 1, 2.8, () => ({ id: key, label: l.f.label!, hold: 1.4, act: 'gather', action: () => this.take(l) }), key);
    }
  }

  /** For the compass: what you are looking for, or who you owe an answer. */
  marks(): [string, number, number, boolean][] {
    const out: [string, number, number, boolean][] = [];
    for (const l of this.live) {
      const s = this.state(l.f), n = this.by(l.f);
      if (s === 'open') out.push([l.f.goal, l.pos.x, l.pos.z, false]);
      if (s === 'got' && n) out.push([n.name, n.pos.x, n.pos.z, false]);
    }
    return out;
  }

  /** For the goals panel. */
  rows(): string[] {
    const out: string[] = [];
    for (const l of this.live) {
      const s = this.state(l.f), n = this.by(l.f);
      if (s === 'open') out.push(`Favor for ${n?.name ?? 'them'}: ${l.f.goal.toLowerCase()} <small>(${wayOf(l.pos)})</small>`);
      if (s === 'got') out.push(`Favor: go back to ${n?.name ?? 'them'}`);
    }
    return out;
  }
}
