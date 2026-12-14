import * as THREE from 'three';
import * as M from './models';
import { heightAt, mulberry32 } from './noise';
import { here, type PlaceId } from './place';
import type { FoeKind } from './foes';
import type { Cand, Game } from './game';

/**
 * What is out there. Every land has things worth walking to, well away from the camp, and other people's fires you may
 * want to walk round. None of it is on the list of goals: the compass shows a question mark when you come near one, and
 * smoke shows where somebody else is sitting. What you bring back (better edges, salve, food) is for the fights.
 */
interface Find {
  id: string; title: string;
  /** Where to look for a place to put it: degrees (0 east, 90 south) and metres from the camp. */
  deg: number; far: number; room: number;
  /** Said when you first come up to it, and when you have gone through it. */
  see: string; take: string; label: string;
  build: (rng: () => number, g: Game) => THREE.Object3D;
  gain: (g: Game) => string;
  solid?: number;
}
interface Camp { id: string; deg: number; far: number; who: FoeKind[] }

const put = (o: THREE.Object3D, x: number, z: number, turn = 0, y = 0): THREE.Object3D => { o.position.set(x, y, z); o.rotation.y = turn; return o; };
const salve = (n: number) => (g: Game) => { g.inv.salve += n; return `+${n} salve`; };
const edge = (g: Game) => { g.edge++; return 'every blow of yours bites deeper'; };
const both = (...f: ((g: Game) => string)[]) => (g: Game) => f.map((k) => k(g)).join(', ');
const esteem = (n: number) => (g: Game) => { if (g.path === 'wanderer') { g.trust = Math.min(100, g.trust + n); return `+${n} trust, once you have told them`; } g.addAwe(n / 2); return 'a story for them to kneel to'; };

/** Black glass breaks sharper than any flint. */
const glass = (rng: () => number) => {
  const o = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const s = M.makeFlintRock(rng);
    s.root.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh) m.material = M.propMat(i % 3 ? 0x2b2d33 : 0x3c3a40); });
    const a = i * 2.4, r = i ? 0.8 + i * 0.22 : 0;
    s.root.scale.setScalar(0.7 + rng() * 0.8);
    o.add(put(s.root, Math.cos(a) * r, Math.sin(a) * r, rng() * 6));
  }
  return o;
};
const herbs = (rng: () => number) => {
  const o = new THREE.Group();
  for (let i = 0; i < 4; i++) o.add(put(M.makeRock(rng, 0.5 + rng() * 0.5, 0x8d8a80), Math.cos(i * 1.6) * 1.3, Math.sin(i * 1.6) * 1.3, 0, 0.1));
  for (let i = 0; i < 9; i++) o.add(put(M.makeBush(rng), Math.cos(i * 2.1) * (0.5 + i * 0.22), Math.sin(i * 2.1) * (0.5 + i * 0.22)));
  return o;
};

const FINDS: Record<PlaceId, Find[]> = {
  valley: [
    {
      id: 'mammoth', title: 'The one that fell', deg: -62, far: 122, room: 4, solid: 1.9, label: 'Cut what is still good',
      see: 'A mammoth, down on its side in the grass, dead a day at most. Nothing has been at it yet. Nothing has dared to.',
      take: 'You work fast, and keep looking over your shoulder.',
      build: (rng) => { 
        const m = M.makeMammoth(rng), o = new THREE.Group(), r = m.root;
        // Folded where it dropped: past flat on its side, legs out stiff and uneven, trunk along the ground.
        [0.5, -0.25, -0.45, 0.2].forEach((a, i) => (m.legs[i].rotation.x = a));
        m.trunk.forEach((j, i) => (j.rotation.x = -0.12 * i));
        r.rotation.set(0, 0.5, Math.PI / 2 + 0.16, 'YXZ');
        r.updateMatrixWorld(true);
        r.position.y = -new THREE.Box3().setFromObject(r, true).min.y - 0.22;
        o.add(r);
        return o;
      },
      gain: (g) => { g.inv.raw += 3; g.inv.hide += 2; return '+3 raw meat, +2 hide'; },
    },
    {
      id: 'glass', title: 'Black glass', deg: 196, far: 138, room: 3, solid: 1, label: 'Break off the best edges', build: glass,
      see: 'The hillside glitters. <b>Obsidian</b>: stone that was a river of fire once, and breaks to an edge one layer of atoms wide. Surgeons were still using it in your century.',
      take: 'You bind a black blade where the flint was.', gain: edge,
    },
    {
      id: 'others', title: 'A cold camp', deg: 118, far: 150, room: 4, label: 'Look through what they left',
      see: 'Stones in a ring, a frame for drying skins, and grass pressed flat where people slept. No ash. They never had a fire, and they are not coming back.',
      take: 'Yarrow and willow bark, tied up in a leaf. Somebody here knew what they were doing.',
      build: (rng) => {
        const o = new THREE.Group();
        for (let i = 0; i < 8; i++) o.add(put(M.makeRock(rng, 0.28, 0x7f776a), Math.cos(i * 0.785) * 0.9, Math.sin(i * 0.785) * 0.9, 0, 0.05));
        o.add(put(M.makeRack(rng), 2.4, -0.8, 0.6), put(M.makeBed(false, 0), -2.1, 0.6, 1), put(M.makeBed(false, 1), -1.4, -2, 2.2));
        return o;
      },
      gain: salve(2),
    },
  ],
  crescent: [
    {
      id: 'pillars', title: 'The ring on the hill', deg: -58, far: 128, room: 8, label: 'Put your hand on the stone',
      see: 'Stone pillars twice your height, shaped like people with no faces, with foxes and vultures crawling up their sides. <b>No farmer made this. There are no farmers yet.</b> Hunters came here from a hundred valleys and built a temple before anybody had built a town.',
      take: 'In your century it was a hill with a tree on it until 1994. You stand in it while the paint is still wet.',
      build: (rng) => {
        const o = new THREE.Group();
        for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; o.add(put(M.prop(`tpillar${i % 2}`), Math.cos(a) * 5.6, Math.sin(a) * 5.6, -a + Math.PI / 2 + (rng() - 0.5) * 0.1, -0.5)); }
        for (const s of [-1, 1]) { const p = put(M.prop('tpillar0'), s * 1.25, 0, 0, -0.1); p.scale.setScalar(1.3); o.add(p); }
        return o;
      },
      gain: esteem(12),
    },
    {
      id: 'glass', title: 'The black seam', deg: 205, far: 132, room: 3, solid: 1, label: 'Break off the best edges', build: glass,
      see: 'Obsidian, a whole seam of it. People will carry this stone six hundred miles on foot, because nothing else cuts like it.',
      take: 'You bind a black blade where the flint was.', gain: edge,
    },
    {
      id: 'spring', title: 'A spring under the oaks', deg: 100, far: 140, room: 4, label: 'Gather what heals', build: herbs,
      see: 'Water comes out of the rock here, cold even in this heat, and everything that grows round it smells of medicine.',
      take: 'Yarrow for bleeding, willow bark for pain, honey to keep it clean.', gain: salve(3),
    },
  ],
  rivers: [
    {
      id: 'mound', title: 'A town under a town', deg: -70, far: 126, room: 5, solid: 1.5, label: 'Dig out the jars',
      see: 'A low hill where there should be no hills. It is made of houses: a thousand years of mud walls, each one built on the one that fell before it. <b>They have already forgotten that anybody lived here.</b>',
      take: 'Painted jars, still stoppered, the barley in them hard as gravel.',
      build: (rng) => {
        const o = new THREE.Group();
        for (let i = 0; i < 9; i++) o.add(put(M.makeRock(rng, 1 + rng() * 1.2, 0x9c8462), Math.cos(i * 2.3) * (i * 0.4), Math.sin(i * 2.3) * (i * 0.4), 0, -0.25));
        for (let i = 0; i < 6; i++) { const p = put(M.makePot(rng, 0.9 + rng() * 0.5), Math.cos(i * 1.1) * 4, Math.sin(i * 1.1) * 4, rng() * 6); if (i % 2) p.rotation.z = 1.4; o.add(p); }
        return o;
      },
      gain: (g) => { const n = Math.min(6, g.grainCap() - g.granary); g.granary += Math.max(0, n); g.inv.copper += 1; return `+${Math.max(0, n)} grain for the store, +1 copper`; },
    },
    {
      id: 'shrine', title: 'The house on the far bank', deg: 186, far: 132, room: 5, solid: 2.4, label: 'Read the wall',
      see: 'One small house of brick, across the river from everything, whitewashed every spring by somebody. There is nothing in it but a step and a bowl.',
      take: 'Marks along the step: a fish, a reed, a star. <b>Somebody else is about a week away from writing.</b> You add one wedge, and leave the rest to them.',
      build: (rng) => { const o = new THREE.Group(); const h = M.makeHouse(rng); h.traverse((q) => { const m = q as THREE.Mesh; if (m.isMesh) m.material = M.propMat(new THREE.Color(3.3, 3.7, 4.6)); }); o.add(h, put(M.makePot(rng, 1.2), 1.2, 3.1), put(M.makePot(rng, 0.8), -1.4, 2.9)); return o; },
      gain: esteem(12),
    },
    {
      id: 'reeds', title: 'The reed-cutters\' bank', deg: 72, far: 128, room: 4, label: 'Gather what heals', build: herbs,
      see: 'Liquorice root, tamarisk and willow, all along the wet ground. A physician of this country will one day press the first list of medicines into clay, and these three will be on it.',
      take: 'You cut what you need, and leave the roots.', gain: both(salve(3), (g) => { g.inv.clay += 2; return '+2 clay'; }),
    },
  ],
  coast: [
    {
      id: 'wreck', title: 'The tin ship', deg: 112, far: 136, room: 8, solid: 2, label: 'Search the hold',
      see: 'A ship on its side in the scrub, thrown far up the beach by a storm. <b>The last of the tin was in it.</b> Whoever was waiting for it is still waiting.',
      take: 'Under the ballast there is one good bar, and a whetstone in a leather case.',
      build: (rng) => {
        const o = new THREE.Group(), s = M.makeShip();
        s.rotation.z = 0.5; s.position.y = -0.25;
        o.add(s);
        for (let i = 0; i < 5; i++) { const p = put(M.makePot(rng, 1), 2.6 + rng() * 2, -2 + i * 1.1, rng() * 6, 0.12); p.rotation.z = 1.45; o.add(p); }
        return o;
      },
      gain: edge,
    },
    {
      id: 'burnt', title: 'The town that did not answer', deg: -64, far: 134, room: 6, label: 'Pick up the letter',
      see: 'Walls, waist high. Roof beams burnt to black bones. <b>This was a city in the spring.</b> Grass has not even started on the streets.',
      take: 'A letter, baked hard by the fire that burnt the house it was in: <i>"My father, the enemy ships are already here. They have set fire to my towns. You should know this."</i> It was never sent.',
      build: (rng) => {
        const o = new THREE.Group();
        for (let i = 0; i < 4; i++) o.add(put(M.makeRubble(i % 2 ? 1 : 0), Math.cos(i * 1.57) * 4, Math.sin(i * 1.57) * 4, i * 1.57));
        const w = M.makeWallEnd(); w.scale.y = 0.4; o.add(put(w, 0.5, -1.5, 0.4));
        for (let i = 0; i < 5; i++) o.add(put(M.makeRock(rng, 0.5, 0x3a3532), rng() * 6 - 3, rng() * 6 - 3, 0, 0));
        return o;
      },
      gain: esteem(12),
    },
    {
      id: 'spring', title: 'A spring among the olives', deg: 10, far: 92, room: 4, label: 'Gather what heals', build: herbs,
      see: 'Three dry years, and this one has not stopped. Sage and oregano grow right down to the water.',
      take: 'Oil, honey and sage, worked into a paste. It will still be in use when you are born.', gain: salve(3),
    },
  ],
};

const CAMPS: Record<PlaceId, Camp[]> = {
  valley: [{ id: 'a', deg: -18, far: 168, who: ['fighter', 'thrower'] }, { id: 'b', deg: 168, far: 108, who: ['fighter', 'fighter', 'brute'] }],
  crescent: [{ id: 'a', deg: -120, far: 130, who: ['fighter', 'fighter', 'thrower'] }, { id: 'b', deg: 62, far: 138, who: ['fighter', 'brute', 'thrower', 'fighter'] }],
  rivers: [{ id: 'a', deg: -32, far: 140, who: ['fighter', 'fighter', 'thrower', 'brute'] }, { id: 'b', deg: 160, far: 140, who: ['fighter', 'fighter', 'fighter', 'thrower'] }],
  coast: [{ id: 'a', deg: -110, far: 124, who: ['fighter', 'fighter', 'thrower', 'brute'] }, { id: 'b', deg: 40, far: 144, who: ['fighter', 'fighter', 'brute', 'brute', 'thrower'] }],
};

interface Spot { pos: THREE.Vector3; find?: Find; camp?: Camp; obj?: THREE.Object3D; fire?: M.FireRig; seen: boolean; live?: boolean }

export class Finds {
  spots: Spot[] = [];
  private built = 0;
  private smoke = 0;
  constructor(private g: Game) {}

  private key(s: Spot): string { return s.find ? `find:${s.find.id}` : `camp:${s.camp!.id}`; }
  done(s: Spot): boolean { return this.g.done.has(this.key(s)); }

  /** Dry, fairly level ground with room on it, as near as possible to where it was meant to be. */
  private place(deg: number, far: number, room: number): THREE.Vector3 {
    const w = this.g.world;
    let best = new THREE.Vector3(), score = 1e9;
    for (let i = 0; i < 90; i++) {
      const k = i / 90, a = (deg * Math.PI) / 180 + Math.sin(i * 2.4) * k * 0.45, d = far + Math.cos(i * 2.4) * k * 24;
      const x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (d > 178 || !w.isClear(x, z, Math.min(room, 3.5)) || !w.nav.open(x, z)) continue;
      const y = heightAt(x, z), tilt = Math.max(...[0, 1.57, 3.14, 4.71].map((b) => Math.abs(heightAt(x + Math.cos(b) * room, z + Math.sin(b) * room) - y)));
      const s = tilt * 4 + k * 3;
      if (s < score) { score = s; best = new THREE.Vector3(x, y, z); }
    }
    return best;
  }

  /** Set this land out. The same every time, so a save finds it where it was. */
  private build(): void {
    const g = this.g;
    for (const s of this.spots) { s.obj?.removeFromParent(); s.fire?.root.removeFromParent(); }
    this.spots = [];
    this.built = g.epoch;
    for (const f of FINDS[here.id]) {
      const pos = this.place(f.deg, f.far, f.room);
      if (!pos.lengthSq()) continue;
      g.world.clearLand(pos.x, pos.z, f.room + 1);
      const obj = f.build(mulberry32(Math.round(pos.x * 31 + pos.z)), g);
      // Each piece stands on the ground under it.
      for (const c of obj.children) c.position.y += heightAt(pos.x + c.position.x, pos.z + c.position.z) - pos.y;
      obj.position.copy(pos);
      g.outdoor.add(obj);
      if (f.solid) g.world.block(pos.x, pos.z, f.solid);
      this.spots.push({ pos, find: f, obj, seen: false });
    }
    for (const c of CAMPS[here.id]) {
      const pos = this.place(c.deg, c.far, 4);
      if (!pos.lengthSq()) continue;
      g.world.clearLand(pos.x, pos.z, 4);
      const rng = mulberry32(Math.round(pos.x * 17 + pos.z)), obj = new THREE.Group();
      obj.add(put(M.makeRack(rng), 3.4, 1.2, rng() * 6), put(M.makeBed(g.epoch > 1, 0), -3, 1.4, 1), put(M.makeBed(g.epoch > 1, 1), -2.4, -2.4, 2.4));
      // What they have carried off so far.
      for (let i = 0; i < 3; i++) obj.add(g.epoch > 2 ? put(M.makePot(rng, 0.7 + rng() * 0.4), 1.6 + i * 0.6, -2.4 - (i % 2) * 0.5, i) : put(M.makeRock(rng, 0.22 + rng() * 0.12, 0x4c4a48), 1.6 + i * 0.4, -2.4 - (i % 2) * 0.4, i, 0.05));
      for (const o of obj.children) o.position.y += heightAt(pos.x + o.position.x, pos.z + o.position.z) - pos.y;
      obj.position.copy(pos);
      g.outdoor.add(obj);
      const fire = M.makeFire(rng);
      fire.light.removeFromParent(); // another light would mean new shaders halfway through a walk
      fire.logs.visible = true;
      fire.flames.visible = g.epoch > 1; // only yours know fire in the first age
      fire.root.position.copy(pos);
      fire.root.scale.setScalar(0.8);
      g.outdoor.add(fire.root);
      g.world.block(pos.x, pos.z, 0.7);
      this.spots.push({ pos, camp: c, obj, fire, seen: false });
    }
  }

  update(dt: number): void {
    const g = this.g;
    if (g.mode !== 'play' || g.arrival) return;
    if (this.built !== g.epoch) this.build();
    if (g.interior) return;
    this.smoke -= dt;
    for (const s of this.spots) {
      const d = Math.hypot(s.pos.x - g.ppos.x, s.pos.z - g.ppos.z);
      if (s.fire && d < 120) {
        const now = g.elapsed;
        s.fire.flameMeshes.forEach((m, j) => { const w = 0.7 + Math.sin(now * (9 + j * 3)) * 0.08; m.scale.set(w, 0.7 + Math.sin(now * (13 + j * 2)) * 0.12, w); });
        if (this.smoke <= 0 && s.fire.flames.visible) g.spark(s.pos.clone().setY(s.pos.y + 0.8), 0x77706a, 0);
      }
      if (s.camp && !s.live && d < 130 && !this.done(s) && !g.done.has(`won:${s.camp.id}`)) {
        s.live = true;
        g.foes.spawn(this.key(s), s.camp.who, s.pos.x, s.pos.z, 'wait', () => { g.done.add(`won:${s.camp!.id}`); g.ui.toast('Their fire is still burning. <b>Whatever they had is yours now.</b>'); });
      }
      if (s.find && !s.seen && d < s.find.room + 9) {
        s.seen = true;
        if (!this.done(s)) g.ui.toast(`<b>${s.find.title}</b><br>${s.find.see}`, 'big');
      }
    }
    if (this.smoke <= 0) this.smoke = 0.22;
  }

  interactions(cand: Cand): void {
    const g = this.g;
    for (const s of this.spots) {
      if (this.done(s)) continue;
      const d = Math.hypot(s.pos.x - g.ppos.x, s.pos.z - g.ppos.z), key = this.key(s);
      if (s.find) {
        const f = s.find;
        cand(d - (f.solid ?? 0), 2.8, () => ({
          id: key, label: f.label, hold: 1.6, act: 'gather',
          action: () => { g.done.add(key); const got = f.gain(g); g.divergence += 0.5; g.sound.play('chime', { vol: 0.7 }); g.ui.toast(`${f.take} <b>(${got})</b>`, 'big'); g.refreshHeld(); },
        }), key);
      } else if (g.done.has(`won:${s.camp!.id}`)) {
        cand(d - 0.7, 2.6, () => ({
          id: key, label: 'Go through their things', hold: 1.6, act: 'gather',
          action: () => {
            g.done.add(key);
            g.inv.salve++; g.inv.flint += 2; g.inv.cooked += g.epoch > 1 ? 2 : 0; g.inv.raw += g.epoch > 1 ? 0 : 2; g.food = Math.min(100, g.food + 10);
            g.addMight(3);
            g.ui.toast(`Salve, flint, and food they took from somebody else. <b>(+1 salve, +2 flint, +2 ${g.epoch > 1 ? 'cooked' : 'raw'} meat, +10 food)</b>`);
          },
        }), key);
      }
    }
  }

  /** For the compass: a question mark near something unseen, smoke over somebody's fire. */
  marks(): [string, number, number, boolean][] {
    const g = this.g, out: [string, number, number, boolean][] = [];
    for (const s of this.spots) {
      if (this.done(s) || Math.hypot(s.pos.x - g.ppos.x, s.pos.z - g.ppos.z) > 100) continue;
      out.push([s.find ? (s.seen ? s.find.title : '?') : s.fire!.flames.visible ? 'Smoke' : 'Strangers', s.pos.x, s.pos.z, false]);
    }
    return out;
  }

  count(): { found: number; of: number } {
    const f = this.spots.filter((s) => s.find);
    return { found: f.filter((s) => this.done(s)).length, of: f.length };
  }
}
