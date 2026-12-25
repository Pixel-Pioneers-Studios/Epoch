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
  /** Shut in, so you can see it before you can reach it: see Gate. */
  gate?: Gate;
}

/**
 * Something round a find that only what you have taught gets you through: thorn scrub burnt off, a tamarisk brake cut
 * down with copper, fallen stone levered aside with iron. It stands in a ring with one way in, on the side facing the
 * camp, so you see what is inside long before you can have it.
 */
interface Gate {
  kind: 'thorn' | 'reeds' | 'rubble';
  /** What you see when you first walk up to it, shut. */
  shut: string;
  /** Why you cannot get through yet, said on the way in; null once you can. */
  need: (g: Game) => string | null;
  label: string; act: M.Act;
  /** Said as it opens. */
  open: (g: Game) => string;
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
    {
      id: 'knappers', title: 'The knappers\' floor', deg: 32, far: 118, room: 3, label: 'Take the best of them',
      see: 'Flakes everywhere, thick as gravel, and three hand-axes lying where they were dropped: teardrops of stone, even on both faces. <b>Somebody sat here making them for a lifetime</b>, long before anyone in this valley was born.',
      take: 'You choose the one that sits in your hand as if it was made for it, and a pouch of flakes.',
      build: (rng) => {
        const o = new THREE.Group();
        for (let i = 0; i < 3; i++) o.add(M.makeFlintRock(rng).root);
        o.children.forEach((c, i) => c.position.set(Math.cos(i * 2.1) * 1.2, 0, Math.sin(i * 2.1) * 1.2));
        for (let i = 0; i < 5; i++) o.add(put(M.makeRock(rng, 0.35, 0x6d6a66), rng() * 4 - 2, rng() * 4 - 2, 0, 0.05));
        return o;
      },
      gain: both(edge, (g) => { g.inv.flint += 4; return '+4 flint'; }),
      gate: {
        kind: 'thorn', label: 'Burn a way through the thorns', act: 'flint',
        shut: 'Thorn scrub, grown into a wall taller than you, all the way round. Through it you can see stone glinting on bare ground. Nothing has been in there for years. <b>Fire would open it.</b>',
        need: (g) => (g.everLit ? null : 'you need fire: make it at the camp first'),
        open: () => 'You carry a brand out from the camp fire and push it into the dead wood at the bottom. The thorns go up with a roar, and burn down to a black gap you can walk through.',
      },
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
    {
      id: 'bees', title: 'The bees\' oak', deg: 20, far: 124, room: 3, solid: 1.2, label: 'Smoke them and take the comb',
      see: 'An old oak, down on its side, hollow from end to end. The hollow hums. <b>Wild bees</b>, and the comb is thick with honey.',
      take: 'You smoke them drowsy with a handful of green leaves and cut out comb, gold and dripping. Honey keeps a wound clean. Nobody here knows that yet.',
      build: (rng) => {
        const o = new THREE.Group(), t = M.makeTree(rng, () => 'broad');
        t.rotation.set(0, 0.6, Math.PI / 2 - 0.08, 'YXZ');
        t.position.y = 0.3;
        o.add(t);
        for (let i = 0; i < 4; i++) o.add(put(M.makeBush(rng), Math.cos(i * 1.7) * 2.4, Math.sin(i * 1.7) * 2.4, rng() * 6));
        return o;
      },
      gain: both(salve(3), (g) => { g.food = Math.min(100, g.food + 15); return '+15 food'; }),
      gate: {
        kind: 'thorn', label: 'Clear it the way the farmers clear a field', act: 'reap',
        shut: 'Wild almond and thorn, grown so thick round the old oak that the deer go round it. You hear bees inside. <b>The people here do not clear ground. Farmers would.</b>',
        need: (g) => (g.has('farmer') ? null : 'nobody here clears ground yet: teach someone to sow'),
        open: (g) => `${g.npcs.find((n) => n.role === 'farmer')?.name ?? 'The farmer'} showed you how they do it now: cut low with the flint sickle, pile it, burn it. By noon there is a way in.`,
      },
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
    {
      id: 'pitch', title: 'The black spring', deg: 235, far: 120, room: 3, label: 'Fill a pot with pitch',
      see: 'A pool of something black and slow, bubbling up out of the ground. It smells of your century. <b>Bitumen.</b> Set a blade in it, and the blade never comes loose.',
      take: 'You haft your blade in hot pitch. It sets like stone.',
      build: (rng) => {
        const o = new THREE.Group();
        const pool = new THREE.Mesh(new THREE.CircleGeometry(2.2, 20), new THREE.MeshStandardMaterial({ color: 0x241d16, roughness: 0.08, metalness: 0.35 }));
        pool.rotation.x = -Math.PI / 2;
        pool.position.y = 0.04;
        o.add(pool);
        for (let i = 0; i < 9; i++) o.add(put(M.makeRock(rng, 0.45 + rng() * 0.3, 0x3a3532), Math.cos(i * 0.7) * 2.6, Math.sin(i * 0.7) * 2.6, 0, 0.05));
        o.add(put(M.makePot(rng, 1), 3.2, 0.4, 0));
        return o;
      },
      gain: both(edge, (g) => { g.inv.copper += 1; return '+1 copper'; }),
      gate: {
        kind: 'reeds', label: 'Cut through the brake', act: 'carve',
        shut: 'Tamarisk and reed, grown solid, taller than your head. Something in the middle smells of tar. <b>You would need an axe, and there is no axe here that would not break.</b>',
        need: (g) => (g.has('smith') ? null : 'stone will not cut it: train a smith, who will make you a copper axe'),
        open: (g) => `${g.npcs.find((n) => n.role === 'smith')?.name ?? 'The smith'}'s copper axe bites the tamarisk where flint would only bruise it. By evening the brake is down.`,
      },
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
    {
      id: 'store', title: 'The sealed storeroom', deg: 200, far: 122, room: 4, solid: 1.4, label: 'Break the seals',
      see: 'A palace storeroom, roofless, the jars still standing in their rows. The clay seals on the lids are whole. <b>Nobody came back for this.</b>',
      take: 'Grain in some, oil in others, and in the last one a bronze razor wrapped in linen.',
      build: (rng) => {
        const o = new THREE.Group();
        for (let i = 0; i < 8; i++) { const p = put(M.makePot(rng, 1.5 + rng() * 0.3), (i % 4) * 1.9 - 2.85, Math.floor(i / 4) * 2.4 - 1.2, rng() * 6); o.add(p); }
        return o;
      },
      gain: (g) => { const n = Math.max(0, Math.min(8, g.grainCap() - g.granary)); g.granary += n; g.inv.salve += 2; return `+${n} grain for the store, +2 salve`; },
      gate: {
        kind: 'rubble', label: 'Lever the stones aside', act: 'pull',
        shut: 'The wall came down outward in the earthquake, in blocks a man cannot lift. Through a gap you can see jars standing in rows. <b>Bronze would bend on stones like these. Iron would not.</b>',
        need: (g) => (g.has('ironsmith') ? null : 'bronze bends on these: train an ironsmith, who will make you an iron bar'),
        open: (g) => `You put ${g.npcs.find((n) => n.role === 'ironsmith')?.name ?? 'the ironsmith'}'s bar under the first block and lean. It moves. It does not bend. One by one, the stones come away.`,
      },
    },
  ],
  aegean: [
    {
      id: 'spring', title: 'The healing spring', deg: -20, far: 100, room: 4, label: 'Gather what heals', build: herbs,
      see: 'Water out of a crack in the rock, and strips of cloth tied to every branch round it. One for each person who came here sick. <b>Some of the knots are very new.</b>',
      take: 'Thyme, honey from the wild hives, and clean water to wash with. The last of those does most of the work.', gain: salve(3),
    },
    {
      id: 'farm', title: 'A burnt farm', deg: 62, far: 108, room: 5, label: 'Dig where the floor sounds hollow',
      see: 'Four walls and no roof. The vines are cut off at the root, one by one, by somebody who knew exactly how long a vine takes to grow. <b>They took the doors with them when they left. Wood is expensive.</b>',
      take: 'A jar set in the floor under a flat stone, still full. They meant to be back by the autumn.',
      build: (rng) => {
        const o = new THREE.Group();
        for (let i = 0; i < 3; i++) o.add(put(M.makeRubble(i % 2 ? 1 : 0), Math.cos(i * 2.1) * 3.4, Math.sin(i * 2.1) * 3.4, i * 2.1));
        for (let i = 0; i < 6; i++) o.add(put(M.makeRock(rng, 0.45, 0x3a3532), rng() * 6 - 3, rng() * 6 - 3));
        o.add(put(M.makePot(rng, 1.4), 0.8, 0.4, 0, -0.35));
        return o;
      },
      gain: (g) => { const n = Math.max(0, Math.min(6, g.grainCap() - g.granary)); g.granary += n; g.inv.salve++; return `+${n} grain for the store, +1 salve`; },
    },
    {
      id: 'quarry', title: 'The marble cut', deg: -115, far: 118, room: 4, solid: 1.4, label: 'Take the mason\'s irons',
      see: 'White stone, cut in steps like a staircase for giants. A column drum lies half finished with the chisel marks still sharp in it. <b>Everyone who worked here is on the wall now.</b>',
      take: 'A roll of oiled leather with the good chisels in it, and the stone they were sharpened on.',
      build: (rng) => {
        const o = new THREE.Group();
        for (let i = 0; i < 9; i++) o.add(put(M.makeRock(rng, 0.7 + rng() * 0.6, 0xe4dfd4), Math.cos(i * 0.7) * (1 + (i % 3)), Math.sin(i * 0.7) * (1 + (i % 3)), rng() * 6));
        return o;
      },
      gain: edge,
      gate: {
        kind: 'rubble', label: 'Lever the blocks aside', act: 'pull',
        shut: 'The last blocks they cut were left where they slid, right across the way in. Past them the stone is white as salt. <b>One person with a good iron bar could shift them.</b>',
        need: (g) => (g.has('ironsmith') ? null : 'nobody shifts marble by hand: train an ironsmith, who will make you an iron bar'),
        open: (g) => `You set ${g.npcs.find((n) => n.role === 'ironsmith')?.name ?? 'the ironsmith'}'s bar under the first block and lean. Marble is heavy, but it slides.`,
      },
    },
  ],
};

const CAMPS: Record<PlaceId, Camp[]> = {
  valley: [{ id: 'a', deg: -18, far: 168, who: ['fighter', 'thrower'] }, { id: 'b', deg: 168, far: 108, who: ['fighter', 'fighter', 'brute'] }],
  crescent: [{ id: 'a', deg: -120, far: 130, who: ['fighter', 'fighter', 'thrower'] }, { id: 'b', deg: 62, far: 138, who: ['fighter', 'brute', 'thrower', 'fighter'] }],
  rivers: [{ id: 'a', deg: -32, far: 140, who: ['fighter', 'fighter', 'thrower', 'brute'] }, { id: 'b', deg: 160, far: 140, who: ['fighter', 'fighter', 'fighter', 'thrower'] }],
  coast: [{ id: 'a', deg: -110, far: 124, who: ['fighter', 'fighter', 'thrower', 'brute'] }, { id: 'b', deg: 40, far: 144, who: ['fighter', 'fighter', 'brute', 'brute', 'thrower'] }],
  aegean: [{ id: 'a', deg: -60, far: 132, who: ['fighter', 'fighter', 'thrower', 'brute'] }, { id: 'b', deg: 75, far: 146, who: ['fighter', 'fighter', 'brute', 'thrower', 'thrower'] }],
};

/** One piece of a gate's ring: a bush, a clump of reeds or a block, with the collider under it. */
interface Piece { obj: THREE.Object3D; x: number; z: number; r: number; door: boolean; left?: THREE.Object3D }
interface Ring { pieces: Piece[]; door: THREE.Vector3; r: number; burn: number; peeked: boolean }
interface Spot { pos: THREE.Vector3; find?: Find; camp?: Camp; obj?: THREE.Object3D; fire?: M.FireRig; seen: boolean; live?: boolean; ring?: Ring }

export class Finds {
  spots: Spot[] = [];
  private built = 0;
  private smoke = 0;
  constructor(private g: Game) {}

  private key(s: Spot): string { return s.find ? `find:${s.find.id}` : `camp:${s.camp!.id}`; }
  private opened(s: Spot): boolean { return this.g.done.has(`gate:${s.find!.id}`); }
  done(s: Spot): boolean { return this.g.done.has(this.key(s)); }

  /** Dry, fairly level ground with room on it, as near as possible to where it was meant to be. */
  place(deg: number, far: number, room: number): THREE.Vector3 {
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
    for (const s of this.spots) { s.obj?.removeFromParent(); s.fire?.root.removeFromParent(); s.ring?.pieces.forEach((p) => { p.obj.removeFromParent(); p.left?.removeFromParent(); }); }
    this.spots = [];
    this.built = g.epoch;
    for (const f of FINDS[here.id]) {
      // A gated find needs room for its ring, clear of whatever reaches over from outside.
      const R = f.gate ? f.room + (f.solid ?? 0) + 3 : 0;
      const pos = this.place(f.deg, f.far, f.gate ? R + 1 : f.room);
      if (!pos.lengthSq()) continue;
      g.world.clearLand(pos.x, pos.z, f.gate ? R + 2 : f.room + 1);
      const obj = f.build(mulberry32(Math.round(pos.x * 31 + pos.z)), g);
      // Each piece stands on the ground under it.
      for (const c of obj.children) c.position.y += heightAt(pos.x + c.position.x, pos.z + c.position.z) - pos.y;
      obj.position.copy(pos);
      g.outdoor.add(obj);
      if (f.solid) g.world.block(pos.x, pos.z, f.solid);
      if (f.gate) g.world.statics.add(obj);
      const s: Spot = { pos, find: f, obj, seen: false };
      if (f.gate) s.ring = this.ring(pos, R, f.gate.kind, !this.opened(s));
      this.spots.push(s);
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

  /**
   * A closed ring of thicket, reeds or fallen stone at radius `r` round `pos`, with colliders touching so nothing walks
   * through. The way in is the stretch facing the camp: `door`, left out when the gate is already open.
   */
  private ring(pos: THREE.Vector3, r: number, kind: Gate['kind'], shut: boolean): Ring {
    const g = this.g, rng = mulberry32(Math.round(pos.x * 7 + pos.z * 13));
    // Growth comes round; a building that fell is square. Either way the way in faces the camp.
    const square = kind === 'rubble', toCamp = Math.atan2(-pos.z, -pos.x), cu = Math.cos(toCamp), su = Math.sin(toCamp);
    const n = square ? Math.ceil((8 * r) / 1.25) : Math.ceil((Math.PI * 2 * r) / 1.25);
    const ring: Ring = { pieces: [], door: new THREE.Vector3(pos.x + cu * r, 0, pos.z + su * r), r, burn: -1, peeked: false };
    ring.door.y = heightAt(ring.door.x, ring.door.z);
    for (let i = 0; i < n; i++) {
      // u toward the camp, v across it.
      let u: number, v: number;
      if (square) {
        const t = (i / n) * 8 * r, side = Math.floor(t / (2 * r)), k = (t % (2 * r)) - r;
        [u, v] = side === 0 ? [r, k] : side === 1 ? [-k, r] : side === 2 ? [-r, -k] : [k, -r];
      } else { const a = (i / n) * Math.PI * 2; u = Math.cos(a) * r; v = Math.sin(a) * r; }
      const a = Math.atan2(su * u + cu * v, cu * u - su * v), x = pos.x + cu * u - su * v, z = pos.z + su * u + cu * v;
      const door = square ? u > r - 0.01 && Math.abs(v) < 2.6 : Math.abs(Math.atan2(v, u)) < 2.6 / r;
      const obj = new THREE.Group();
      // Above head height, all of it: anything lower and you would expect to step or jump over it.
      if (kind === 'rubble') {
        // Blocks fallen outward, piled on each other, with a stub of the wall still standing here and there.
        const big = M.makeRock(rng, 1.3 + rng() * 0.4, 0xb3a58c);
        big.scale.y *= 1.7;
        obj.add(big);
        obj.add(put(i % 2 ? M.makeRubble(i) : M.makeRock(rng, 0.8, 0xa8997e), (rng() - 0.5) * 0.6, (rng() - 0.5) * 0.6, rng() * 6, 1.3 + rng() * 0.3));
      } else {
        const b = M.makeBush(rng);
        b.scale.setScalar(kind === 'thorn' ? 2.7 + rng() * 0.5 : 2 + rng() * 0.4);
        obj.add(b);
        if (kind === 'thorn') for (let k = 0; k < 2; k++) { const d = put(M.makeStickPile(rng), (rng() - 0.5) * 1.2, (rng() - 0.5) * 1.2, rng() * 6, 0.4 + k * 0.7); d.scale.setScalar(1.6); d.rotation.z = (rng() - 0.5) * 0.8; obj.add(d); }
        if (kind === 'reeds') for (let k = 0; k < 4; k++) { const q = M.prop('reed_lo'); q.scale.set(2.4, 3 + rng() * 0.8, 2.4); q.position.set((rng() - 0.5) * 1.6, 0, (rng() - 0.5) * 1.6); q.rotation.y = rng() * 6; obj.add(q); }
      }
      // Not a hedge: in and out a little, as it grew or fell.
      const wob = (rng() - 0.5) * 0.7;
      obj.position.set(x + Math.cos(a) * wob, heightAt(x, z), z + Math.sin(a) * wob);
      obj.rotation.y = rng() * 6;
      const piece: Piece = { obj, x, z, r: 0.85, door };
      ring.pieces.push(piece);
      if (door && !shut) continue;
      g.outdoor.add(obj);
      g.world.statics.add(obj); // a ring is dozens of bushes: merged, they cost a few draws instead of a hundred
      g.world.block(x, z, piece.r);
    }
    return ring;
  }

  /** What is left where a stretch of the way in was: char where thorns burnt, cut stems, a block dragged aside. */
  private leave(p: Piece, kind: Gate['kind'], on: boolean): void {
    if (!on) { p.left?.removeFromParent(); return; }
    if (!p.left) {
      const rng = mulberry32(Math.round(p.x * 11 + p.z * 5)), o = new THREE.Group();
      if (kind === 'thorn') for (let k = 0; k < 4; k++) { const c = M.makeRock(rng, 0.3, 0x24201c); c.scale.y *= 0.3; o.add(put(c, (rng() - 0.5) * 1.4, (rng() - 0.5) * 1.4)); }
      else if (kind === 'reeds') o.add(put(M.makeStickPile(rng), 0, 0, rng() * 6));
      else for (let k = 0; k < 3; k++) o.add(put(M.makeRock(rng, 0.35, 0xb3a58c), (rng() - 0.5) * 1.6, (rng() - 0.5) * 1.6, 0, -0.05)); // chips: nothing you would have to climb
      for (const c of o.children) c.position.y += heightAt(p.x + c.position.x, p.z + c.position.z);
      o.position.set(p.x, 0, p.z);
      p.left = o;
    }
    if (!p.left.parent) { this.g.outdoor.add(p.left); this.g.world.statics.add(p.left); }
  }

  /** The door as the save has it: a quickload can open a gate, or shut one that was burnt after the save. */
  private syncRing(s: Spot): void {
    const R = s.ring!, open = this.opened(s);
    for (const p of R.pieces) {
      if (!p.door) continue;
      const up = !!p.obj.parent;
      if (open && up && R.burn < 0) { p.obj.removeFromParent(); this.g.world.unblock(p.x, p.z); }
      if (!open && !up) { p.obj.scale.setScalar(1); this.g.outdoor.add(p.obj); this.g.world.statics.add(p.obj); this.g.world.block(p.x, p.z, p.r); R.burn = -1; }
      this.leave(p, s.find!.gate!.kind, open && !p.obj.parent);
    }
  }

  /** Opening, over a few seconds: the thorns burn and the reeds fall, the stones are dragged out of the way. */
  private openRing(s: Spot, dt: number): void {
    const R = s.ring!, g = this.g, kind = s.find!.gate!.kind;
    R.burn += dt;
    const f = Math.min(1, R.burn / 3);
    for (const p of R.pieces) {
      if (!p.door || !p.obj.parent) continue;
      p.obj.scale.setScalar(Math.max(0.01, 1 - f));
      if (kind === 'thorn' && Math.random() < dt * 8) g.spark(new THREE.Vector3(p.x, p.obj.position.y + 0.6 + Math.random(), p.z), Math.random() < 0.5 ? 0xff9a3a : 0x6f6a64, 0);
      if (f >= 1) { p.obj.removeFromParent(); g.world.unblock(p.x, p.z); this.leave(p, kind, true); }
    }
    if (f >= 1) R.burn = -1;
  }

  /** Set out this epoch's finds, if they are not there yet. */
  lay(): void { if (!this.ready) this.build(); }

  update(dt: number): void {
    const g = this.g;
    if (g.mode !== 'play' || g.arrival) return;
    this.lay();
    if (g.interior) return;
    this.smoke -= dt;
    for (const s of this.spots) {
      const d = Math.hypot(s.pos.x - g.ppos.x, s.pos.z - g.ppos.z);
      if (s.ring) {
        if (s.ring.burn >= 0) this.openRing(s, dt); else this.syncRing(s);
        if (!this.opened(s) && !s.ring.peeked && d < s.ring.r + 12) {
          s.ring.peeked = true;
          g.ui.toast(`<b>${s.find!.title}</b><br>${s.find!.gate!.shut}`, 'big');
        }
        if (!this.opened(s) || d > s.ring.r) continue; // what is inside is said once you are in
      }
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
      if (s.ring && !this.opened(s)) {
        const gate = s.find!.gate!, R = s.ring, gk = `gate:${s.find!.id}`;
        cand(Math.hypot(R.door.x - g.ppos.x, R.door.z - g.ppos.z) - 1, 2.6, () => {
          const why = gate.need(g);
          return {
            id: gk, label: gate.label, hold: 2.2, act: gate.act, disabled: why ?? undefined,
            action: () => {
              g.done.add(gk);
              R.burn = 0;
              g.sound.play(gate.kind === 'thorn' ? 'ignite' : gate.kind === 'reeds' ? 'cut' : 'knock', { at: R.door, vol: 1, carry: 14 });
              g.ui.toast(gate.open(g), 'big');
            },
          };
        }, gk);
      }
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
      const shut = s.ring && !this.opened(s) && s.ring.peeked ? ({ thorn: 'Thorns', reeds: 'Brake', rubble: 'Fallen stone' } as const)[s.find!.gate!.kind] : null;
      out.push([shut ?? (s.find ? (s.seen ? s.find.title : '?') : s.fire!.flames.visible ? 'Smoke' : 'Strangers'), s.ring ? s.ring.door.x : s.pos.x, s.ring ? s.ring.door.z : s.pos.z, false]);
    }
    return out;
  }

  /** Where this land's find `id` lies, once the land is set out. */
  where(id: string): THREE.Vector3 | null { return this.spots.find((s) => s.find?.id === id)?.pos ?? null; }
  /** Whether this land has been set out yet (it is, on the first frame of play). */
  get ready(): boolean { return this.built === this.g.epoch; }

  count(): { found: number; of: number } {
    const f = this.spots.filter((s) => s.find);
    return { found: f.filter((s) => this.done(s)).length, of: f.length };
  }
}
