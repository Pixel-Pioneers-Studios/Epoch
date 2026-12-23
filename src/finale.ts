/**
 * The end of an epoch, acted out before the summary comes up: what its epilogue says happens, happening. The tribe walks off
 * after the herds; the story of the Fire-Giver is told round the fire and then they kneel to you; grain is carried in and
 * counted; tablets are carried into the house of clay; people stand in the breach and look at the ships across the bay.
 *
 * Built on the Npc errand (a place, somewhere to look, a pose, something held) and the villager `cue`, which game.ts lets
 * run in 'end' mode. Game drives the camera and the captions from what `stageFinale` returns; the poses hold behind the summary.
 */
import * as THREE from 'three';
import * as M from './models';
import { heightAt, BAY, WATER_Y } from './noise';
import { WARD_AT } from './epoch5';
import type { Game, Npc, Villager } from './game';

export interface Cue {
  to: THREE.Vector3; look: THREE.Vector3;
  kneel?: number; squat?: number; act?: M.Act; run?: boolean; fear?: number;
}

export interface Finale {
  t: number;
  /** Seconds before the summary comes up on its own. */
  len: number;
  lines: [number, string][];
  /** The camera goes from `a` to `b`, looking from `la` to `lb`. */
  a: THREE.Vector3; b: THREE.Vector3; la: THREE.Vector3; lb: THREE.Vector3;
  cues: [number, () => void][];
  /** How you stand (or sit) through it. */
  you: { squat?: number; kneel?: number; act?: M.Act; held?: M.ItemKind };
  shown: boolean;
  /** 0..1: how far you have settled into your pose. */
  ease: number;
  /** The year over the captions (Game fills it in). */
  year: string;
}

const LEN = 14;
const v3 = (x: number, z: number, up = 0) => new THREE.Vector3(x, heightAt(x, z) + up, z);
const flat = (v: THREE.Vector3) => v.clone().setY(0).normalize();
const _ray = new THREE.Raycaster(), _side = new THREE.Vector3(), _hit = new THREE.Vector3();

export function stageFinale(g: Game): Finale {
  const f = g.world.firePos, wand = g.path === 'wanderer';
  const nav = g.world.nav;
  // Somewhere near `p` a person can stand.
  const open = (p: THREE.Vector3): THREE.Vector3 => {
    if (nav.open(p.x, p.z)) return v3(p.x, p.z);
    for (let r = 0.8; r < 6; r += 0.8) for (let a = 0; a < Math.PI * 2; a += 0.7) {
      const x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (nav.open(x, z)) return v3(x, z);
    }
    return v3(p.x, p.z);
  };
  const send = (n: Npc, c: Cue, t = 1e6, then?: () => void) => {
    n.task = 'errand'; n.target = null; n.gawk = 0;
    n.errand = { to: open(c.to), look: c.look, t, act: c.act, kneel: c.kneel, squat: c.squat, run: c.run, fear: c.fear, then };
  };
  const cueV = (v: Villager, c: Cue) => {
    const to = open(c.to);
    v.cue = { ...c, to };
    v.target = to.clone(); v.home = to.clone(); v.stuck = 0; v.wait = 0;
  };
  const hold = (n: Npc, k: M.ItemKind | null) => g.setNpcHeld(n, k);
  const youAt = (p: THREE.Vector3, look: THREE.Vector3) => {
    const q = open(p);
    g.ppos.copy(q);
    g.player.root.position.copy(q);
    g.player.root.rotation.y = Math.atan2(look.x - q.x, look.z - q.z);
    return q;
  };
  /** A spot `d` along `dir` and `s` across it from `o`. */
  const at = (o: THREE.Vector3, dir: THREE.Vector3, d: number, s = 0) =>
    new THREE.Vector3(o.x + dir.x * d - dir.z * s, 0, o.z + dir.z * d + dir.x * s);
  /** Rows of people facing `look`, filling back from `front` along `dir`. */
  const rows = (front: THREE.Vector3, dir: THREE.Vector3, i: number, per = 5, gap = 1.5) =>
    at(front, dir, Math.floor(i / per) * 1.4, ((i % per) - (per - 1) / 2) * gap + (Math.floor(i / per) % 2) * 0.6);
  /**
   * A camera `d` along `dir` and `s` across it from `o`, `up` above the ground: turned a little round `o`, or brought in,
   * until nothing (a house, a trunk, leaves, a fence) is between it and the people at `o`.
   */
  const cam = (o: THREE.Vector3, dir: THREE.Vector3, d: number, s: number, up: number, look: THREE.Vector3) => {
    const p = at(o, dir, d, s), a0 = Math.atan2(p.z - o.z, p.x - o.x), far = Math.hypot(p.x - o.x, p.z - o.z);
    // What it has to see: what it looks at, or the people, if that is further off than the people are.
    const see = look.distanceTo(o) < 25 ? look : new THREE.Vector3(o.x, heightAt(o.x, o.z) + 1.3, o.z);
    let best = v3(p.x, p.z, up), room = -1;
    // Turned a little at the height asked for; then from higher up, over the walls; only then from well round the side.
    const near = [0, 0.25, -0.25, 0.5, -0.5, 0.8, -0.8], wide = [1.1, -1.1, 1.5, -1.5];
    const tries = [up, up * 1.8 + 2, up * 2.6 + 5].flatMap((h) => near.map((da) => [da, h])).concat([up, up * 2.6 + 5].flatMap((h) => wide.map((da) => [da, h])));
    for (const [da, h] of tries) {
      const a = a0 + da, want = v3(o.x + Math.cos(a) * far, o.z + Math.sin(a) * far, h), len = want.distanceTo(see);
      _ray.set(see, want.clone().sub(see).normalize());
      // A little past the camera, too: a trunk just behind it fills the picture as well as one in front.
      _ray.far = len + 1.5;
      const hit = cast();
      let free = Math.min(len, hit - 1.6);
      // Room round the camera itself as well, or a wall beside it fills half the picture.
      if (hit === Infinity && cramped(want)) free = 2;
      if (free > room + 1) { room = free; best = see.clone().lerp(want, Math.max(0.3, Math.min(1, free / len))); }
      if (free >= len) break;
    }
    // Not below the people either, where the ground falls away behind them.
    best.y = Math.max(best.y, heightAt(best.x, best.z) + 1.2, o.y + up * 0.7);
    return best;
  };
  /** How far along `_ray` (up to its `far`) the first thing in the way is, or Infinity. */
  const cast = (): number => {
    const h = _ray.intersectObjects(blockers(), false)[0];
    let d = h ? h.distance : Infinity;
    for (const sp of plants()) {
      if (!_ray.ray.intersectSphere(sp, _hit)) continue;
      const t = _hit.distanceTo(_ray.ray.origin);
      if (t <= _ray.far && t < d) d = t;
    }
    return d;
  };
  let wild: THREE.Sphere[] | null = null;
  /** The wild trees and bushes round the scene, as a few balls each: a trunk, and a crown. */
  const plants = () => wild ??= g.world.plantsNear(g.ppos.x, g.ppos.z, 60).flatMap((p) => p.tree
    ? [0.15, 0.45].map((k) => new THREE.Sphere(new THREE.Vector3(p.x, p.y + 6 * p.sy * k, p.z), 0.5 * p.s)).concat(new THREE.Sphere(new THREE.Vector3(p.x, p.y + 5.5 * p.sy, p.z), 2.4 * p.s))
    : [new THREE.Sphere(new THREE.Vector3(p.x, p.y + 0.6 * p.sy, p.z), 1.1 * p.s)]);
  /** The opening shot and where it looks; the closing one. */
  const A = (look: THREE.Vector3, o: THREE.Vector3, dir: THREE.Vector3, d: number, s: number, up: number) => ({ la: look, a: cam(o, dir, d, s, up, look) });
  const B = (look: THREE.Vector3, o: THREE.Vector3, dir: THREE.Vector3, d: number, s: number, up: number) => ({ lb: look, b: cam(o, dir, d, s, up, look) });
  const cramped = (p: THREE.Vector3) => {
    for (let i = 0; i < 13; i++) {
      // Six round it, six round and down, and straight down: a roof or a boulder just under it is as bad as a wall.
      const a = (i / 6) * Math.PI * 2;
      _side.set(Math.cos(a), i < 6 ? -0.15 : -1, Math.sin(a));
      if (i === 12) _side.set(0, -1, 0);
      _ray.set(p, _side.normalize());
      _ray.far = 2.4;
      if (cast() < Infinity) return true;
    }
    return false;
  };
  /** Something between `from` and `to`. */
  const blocked = (from: THREE.Vector3, to: THREE.Vector3) => {
    const d = to.distanceTo(from);
    _ray.set(from, _side.copy(to).sub(from).normalize());
    _ray.far = d;
    return cast() < Infinity;
  };
  let seen: THREE.Object3D[] | null = null;
  /** What could block the view: everything standing in the world but the ground, the grass and the people. */
  const blockers = () => {
    if (seen) return seen;
    const out: THREE.Object3D[] = [], skip = new Set<THREE.Object3D>([g.player.root, ...g.npcs.map((n) => n.rig.root), ...g.villagers.map((v) => v.rig.root)]);
    const walk = (o: THREE.Object3D) => {
      if (!o.visible || skip.has(o)) return;
      const m = o as THREE.Mesh, mat = m.material as THREE.Material | undefined;
      // Not the little things either (a hearth's stones, a pot): they hide nobody.
      const small = !(m as THREE.InstancedMesh).isInstancedMesh && m.geometry && (m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere))!.radius * m.getWorldScale(_side).x < 0.6;
      if (m.isMesh && !small && !g.world.isGround(m) && !m.userData.grass && !m.userData.wild && !(mat && !Array.isArray(mat) && mat.transparent && !mat.depthWrite)) {
        // Instanced things grown during the time skip (the palisade, the wall) were measured when there were none of them.
        if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).computeBoundingSphere();
        out.push(m);
      }
      for (const c of o.children) walk(c);
    };
    walk(g.outdoor);
    return (seen = out);
  };
  /** A wide clay bowl on the ground at `p`, to wash in. */
  const basin = (p: THREE.Vector3) => {
    const o = M.makePot(() => 0.5, 1);
    o.position.set(p.x, heightAt(p.x, p.z), p.z);
    o.scale.set(o.scale.x * 1.5, o.scale.y * 0.6, o.scale.z * 1.5);
    g.outdoor.add(o);
  };
  const npcs = g.npcs.filter((n) => n.rig.root.visible && !n.inside);
  let crowd: Villager[] = [];
  /**
   * Years have passed under the time skip, so the people in the scene may as well start near it: anyone further than `r` + 4
   * from `c` is put between `r` and `r` + 4 of it, on their own side, to walk in from there. The crowd is the `k` villagers
   * nearest; everyone else goes on with their day.
   */
  const gather = (c: THREE.Vector3, r: number, k = 14) => {
    const near = (p: THREE.Vector3) => {
      const d = Math.hypot(p.x - c.x, p.z - c.z);
      if (d <= r + 4) return null;
      const s = (r + Math.random() * 4) / d;
      return open(new THREE.Vector3(c.x + (p.x - c.x) * s + Math.random() - 0.5, 0, c.z + (p.z - c.z) * s + Math.random() - 0.5));
    };
    for (const n of npcs) { const q = near(n.pos); if (q) { n.pos.copy(q); nav.forget(n); } }
    crowd = g.villagers.filter((v) => v.rig.root.visible).sort((a, b) => a.pos.distanceTo(c) - b.pos.distanceTo(c)).slice(0, k);
    for (const v of crowd) { const q = near(v.pos); if (q) { v.pos.copy(q); nav.forget(v); } }
  };
  const cues: [number, () => void][] = [];
  const later = (t: number, fn: () => void) => cues.push([t, fn]);
  const fin = (o: Omit<Finale, 't' | 'len' | 'cues' | 'shown' | 'year' | 'ease'> & { len?: number }): Finale => {
    // The way between the two shots has to be clear too. If it is not, push in along the last one's clear line instead.
    const cam = new THREE.Vector3(), look = new THREE.Vector3();
    for (const k of [0, 0.2, 0.4, 0.6, 0.8]) {
      cam.lerpVectors(o.a, o.b, k); look.lerpVectors(o.la, o.lb, k);
      if ((look.distanceTo(cam) < 30 && blocked(look, cam)) || cramped(cam)) { o.a = o.lb.clone().lerp(o.b, 0.8); o.la = o.lb.clone(); break; }
    }
    return { len: LEN, ...o, t: 0, cues: cues.sort((x, y) => x[0] - y[0]), shown: false, ease: 0, year: '' };
  };
  const lead = (pick: (n: Npc) => boolean) => npcs.find(pick) ?? npcs[0];

  if (g.epoch === 1) {
    if (wand) {
      // The herds go north, and so does everyone. You stay by the fire and watch them go.
      const dir = heading(g, f);
      gather(f, 4, 8);
      const you = youAt(at(f, dir, -2.8, 1.2), at(f, dir, 30));
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const order = [...npcs].sort((a, b) => (b.role === 'hunter' ? 1 : 0) - (a.role === 'hunter' ? 1 : 0));
      order.forEach((n, i) => later(0.6 + i * 0.7, () => {
        hold(n, n.role === 'hunter' ? 'spear' : i % 3 === 0 ? 'meat' : i % 3 === 1 ? 'stick' : null);
        const to = at(f, dir, 52 + i * 2.2, (i % 2 ? 1 : -1) * (0.6 + (i % 3) * 0.5));
        send(n, { to, look: at(f, dir, 90) });
      }));
      crowd.forEach((v, i) => later(2 + i * 0.5, () => cueV(v, { to: at(f, dir, 46 + i * 1.8, (i % 2 ? -1 : 1) * 1.4), look: at(f, dir, 90) })));
      return fin({
        lines: [[0, 'The herds are moving north.'], [4.5, 'People do not stay. The tribe packs up what it can carry and goes after them.'], [9.5, 'You keep the fire going a while longer. Then you follow, at a distance.']],
        ...A(at(f, dir, 14).setY(f.y + 1.2), you, dir, -4.5, side.x >= 0 ? 1.6 : -1.6, 2.1),
        ...B(at(f, dir, 34).setY(f.y + 1), you, dir, -10, -3, 8.5),
        you: {},
      });
    }
    // The story of the Fire-Giver, told round the fire; then they turn to the one it is about.
    const you = youAt(at(f, new THREE.Vector3(0, 0, 1), 3.4), f);
    const back = flat(f.clone().sub(you)); // from you, across the fire
    gather(f, 5, 8);
    const teller = lead((n) => n.role === 'firekeeper');
    const tellAt = at(f, back, -0.3, 2.5);
    send(teller, { to: tellAt, look: at(f, back, 2.6), act: 'orate' });
    const rest = npcs.filter((n) => n !== teller);
    rest.forEach((n, i) => {
      const a = -1 + (2 * (i + 0.5)) / Math.max(1, rest.length);
      const p = at(f, back, Math.cos(a) * 3.3, Math.sin(a) * 3.3);
      send(n, { to: p, look: tellAt, squat: 1 });
      later(8.6 + i * 0.25, () => send(n, { to: p, look: you, kneel: 1 }));
    });
    crowd.forEach((v, i) => {
      const a = -0.9 + (1.8 * (i + 0.5)) / Math.max(1, crowd.length);
      const p = at(f, back, Math.cos(a) * 6.2, Math.sin(a) * 6.2);
      cueV(v, { to: p, look: tellAt });
      later(9.2 + i * 0.2, () => cueV(v, { to: p, look: you, kneel: 1 }));
    });
    later(10.2, () => send(teller, { to: tellAt, look: you, kneel: 1 }));
    return fin({
      lines: [[0, 'Round every fire, someone tells it the same way.'], [4.5, 'The Fire-Giver came out of the cold, and woke the sleeping stone.'], [9.5, 'The story will outlive this tribe by a hundred thousand years.']],
      ...A(f.clone().setY(f.y + 1.1), f, back, 9.5, 5, 2.6),
      ...B(you.clone().lerp(f, 0.4).setY(f.y + 1), f, back, 10, -6.5, 5.5),
      you: {},
    });
  }

  if (g.epoch === 2) {
    const grain = granary(g);
    const toFire = flat(f.clone().sub(grain).add(new THREE.Vector3(0.01, 0, 0)));
    const door = open(at(grain, toFire, 2.4));
    gather(door, 7);
    if (wand) {
      // Sheaves carried in from the fields and counted at the granary door. You are just someone helping.
      const counter = lead((n) => n.role === 'potter' || n.role === 'baker');
      hold(counter, 'tablet');
      send(counter, { to: door, look: at(door, toFire, 2), squat: 1, act: 'write' });
      const rest = npcs.filter((n) => n !== counter);
      const fields = [...g.fields].sort((a, b) => a.pos.distanceTo(door) - b.pos.distanceTo(door)).slice(0, 4);
      rest.forEach((n, i) => {
        const field = fields.length ? fields[i % fields.length].pos : at(grain, toFire, 12, i * 2 - 4);
        const drop = at(door, toFire, 1.6 + Math.floor(i / 4) * 1.2, ((i % 4) - 1.5) * 1.3);
        const bring = () => { hold(n, 'sheaf'); send(n, { to: drop, look: door }, 3.5, () => { hold(n, null); send(n, { to: drop, look: counter.pos, squat: 0.6 }); }); };
        later(i * 0.4, () => send(n, { to: field, look: field, act: 'reap' }, 2.5 + (i % 3), bring));
      });
      crowd.forEach((v, i) => cueV(v, { to: at(door, toFire, 4.5 + (i % 3), (i - crowd.length / 2) * 1.6), look: door }));
      const you = youAt(at(door, toFire, 3.2, -3.4), door);
      return fin({
        lines: [[0, 'You come back as a different stranger every lifetime. Nobody remembers your face.'], [5, 'The village has become a town.'], [9.5, 'And the town has started counting its grain, with marks pressed into clay.']],
        ...A(door.clone().setY(door.y + 1), door, toFire, 11, 7, 5),
        ...B(door.clone().lerp(you, 0.3).setY(door.y + 0.9), door, toFire, 7.5, -3, 4.2),
        you: { squat: 0 },
      });
    }
    // They kneel to the god of the harvest; a priest stands between, speaks for you, and then goes to stand at the granary.
    const you = youAt(at(door, toFire, 4, 4), at(door, toFire, 10, 4));
    const face = flat(at(door, toFire, 10, 4).sub(you));
    const priest = lead((n) => n.role === 'baker' || n.role === 'potter');
    const pAt = at(you, face, 2);
    send(priest, { to: pAt, look: at(you, face, 6), act: 'orate' });
    const rest = npcs.filter((n) => n !== priest);
    rest.forEach((n, i) => {
      const spot = rows(at(you, face, 4.5), face, i);
      if (n.role === 'farmer') {
        later(1 + i * 0.6, () => { hold(n, 'sheaf'); send(n, { to: at(pAt, face, 0.9, (i % 3 - 1) * 0.7), look: pAt, kneel: 0.7 }, 2.5, () => { hold(n, null); send(n, { to: spot, look: you, kneel: 1 }); }); });
      } else send(n, { to: spot, look: you, kneel: 1 });
    });
    crowd.forEach((v, i) => cueV(v, { to: rows(at(you, face, 4.5), face, i + rest.length), look: you, kneel: 1 }));
    later(9.4, () => send(priest, { to: door, look: at(door, toFire, 4) }));
    return fin({
      lines: [[0, 'The god of the harvest.'], [4.5, 'Priests speak for you now. Nobody else is allowed to.'], [9.5, 'And it is the priests who keep the granary keys.']],
      ...A(you.clone().setY(you.y + 1.2), you, face, 13, 3, 3.2),
      ...B(door.clone().lerp(you, 0.5).setY(door.y + 1), you, face, 8, -9, 6.5),
      you: {},
    });
  }

  if (g.epoch === 3) {
    const m = g.monument;
    const c = m ? m.pos : g.store ? g.store.pos : f.clone().add(new THREE.Vector3(6, 0, 0));
    const r = m ? m.r * 0.9 : 2;
    const out = flat(f.clone().sub(c).add(new THREE.Vector3(0.01, 0, 0)));
    const front = open(at(c, out, r + 1.4));
    gather(front, 7);
    // Whoever writes: the scribes, or at least somebody holding a tablet.
    const scribes = npcs.filter((n) => n.role === 'scribe');
    if (!scribes.length && npcs.length) scribes.push(npcs[npcs.length - 1]);
    if (wand) {
      // Scribes copying in front of the house of tablets, haulers carrying clay in, and you on your heels among them.
      const pile = open(at(front, out, 9));
      scribes.forEach((n, i) => { hold(n, 'tablet'); send(n, { to: at(front, out, 1.2, (i - 0.5) * 1.6 - 1.4), look: at(front, out, 3), squat: 1, act: 'write' }); });
      const rest = npcs.filter((n) => !scribes.includes(n));
      rest.forEach((n, i) => {
        const haul = (): void => {
          hold(n, 'tablet');
          send(n, { to: at(front, out, 0.2, (i % 4 - 1.5) * 0.9), look: c, squat: 0.5, act: 'gather' }, 1.6, () => {
            hold(n, null);
            send(n, { to: at(pile, out, 0, (i % 3 - 1) * 1), look: pile, squat: 0.5, act: 'gather' }, 1.4, haul);
          });
        };
        later(i * 0.9, haul);
      });
      crowd.forEach((v, i) => cueV(v, { to: at(front, out, 6 + (i % 3) * 1.5, (i % 2 ? 1 : -1) * (4 + i * 0.5)), look: front }));
      const you = youAt(at(front, out, 1.3, 1.6), at(front, out, 3, 1.6));
      return fin({
        lines: [[0, 'A trader, a copyist, a stranger at the gate. Nobody looks twice.'], [5, 'The town has become a city.'], [9.5, 'And the city keeps its own memory now, in rooms full of clay.']],
        // Aimed along the haulers' way, so a roof between the camera and them counts as in the way.
        ...A(front.clone().lerp(pile, 0.35).setY(front.y + 1), front, out, 10, 6, 4.5),
        ...B(front.clone().lerp(pile, 0.2).setY(front.y + 1.5), front, out, 15, -5, 8),
        you: { squat: 1, act: 'write', held: 'tablet' },
      });
    }
    // At the foot of your temple: the city on its knees, scribes writing at your feet, a priest telling them what you said.
    const you = youAt(front, at(front, out, 8));
    const priest = lead((n) => !scribes.includes(n));
    const pAt = at(you, out, 2.2);
    send(priest, { to: pAt, look: at(you, out, 8), act: 'orate' });
    scribes.forEach((n, i) => { hold(n, 'tablet'); send(n, { to: at(you, out, 1.4, i % 2 ? 2.2 : -2.2), look: you, squat: 1, act: 'write' }); });
    const rest = npcs.filter((n) => n !== priest && !scribes.includes(n));
    rest.forEach((n, i) => send(n, { to: rows(at(you, out, 5), out, i, 6), look: you, kneel: 1 }));
    crowd.forEach((v, i) => cueV(v, { to: rows(at(you, out, 5), out, i + rest.length, 6), look: you, kneel: 1 }));
    return fin({
      lines: [[0, 'They build you a mountain of brick, and the city comes to its steps to hear you.'], [5, 'Every tablet in the city begins with your name.'], [9.5, 'The priests who write them decide what you said.']],
      ...A(you.clone().setY(you.y + 2), you, out, 14, 2.5, 3.2),
      ...B(c.clone().lerp(you, 0.6).setY(you.y + 2.5), you, out, 20, -7, 9),
      you: {},
    });
  }

  if (g.epoch === 5) {
    const c = g.city5!;
    if (wand) {
      // The fountain house: a line for water, a physician washing their hands beside it, and you in the line like anybody else.
      const w = c.wells[1], front = flat(f.clone().sub(w)), head = open(at(w, front, 2.7));
      const place = (i: number) => at(head, front, i * 1.25, Math.sin(i * 0.8) * 0.5);
      gather(head, 6);
      const washer = lead((n) => n.role === 'physician');
      hold(washer, null);
      send(washer, { to: at(head, front, 0.5, -2.8), look: at(head, front, 0.5, -3.8), squat: 0.9, act: 'gather' });
      basin(at(head, front, 0.5, -3.4));
      const line = npcs.filter((n) => n !== washer), me = Math.min(3, line.length), queue = line.slice(0, 7);
      queue.forEach((n, i) => { hold(n, 'pot'); later(i * 0.2, () => send(n, { to: place(i < me ? i : i + 1), look: w })); });
      line.slice(7).forEach((n, i) => { hold(n, null); send(n, { to: rows(at(head, front, 2.5, 4.4), front, i, 3, 1.4), look: at(head, front, 1, 1.5), act: i === 0 ? 'orate' : undefined }); });
      crowd.forEach((v, i) => cueV(v, { to: rows(at(head, front, 3.4, -5.2), front, i, 3, 1.5), look: i % 3 ? head : w }));
      youAt(place(me), w);
      return fin({
        lines: [[0, c.cistern ? 'There is water from the mountains now, and nobody has to ask which well it came from.' : 'There are three wells, and everybody has an opinion about them.'],
          [5, 'They wash their hands. They boil what they drink, and keep the sick apart. If you ask them why, they say that is how it is done.'], [9.5, 'Nobody here knows your name. You wait in line for water, like everybody else.']],
        ...A(head.clone().setY(head.y + 1.2), head, front, 4.5, 5, 2.2),
        ...B(at(head, front, 1.5).setY(head.y + 1.8), head, front, 11, -7, 4.6),
        you: { held: 'pot' },
      });
    }
    // The ward in stone, with your name on it: rows of the sick and their families in front of you, a priest talking, and off
    // at the side a physician washing their hands, whom nobody is looking at.
    const p = v3(WARD_AT.x, WARD_AT.z), face = flat(f.clone().sub(p)), step = open(at(p, face, 3.8));
    gather(at(step, face, 4), 7);
    const washer = lead((n) => n.role === 'physician');
    hold(washer, null);
    send(washer, { to: at(step, face, 1, -5), look: at(step, face, 1, -6), squat: 0.9, act: 'gather' });
    basin(at(step, face, 1, -5.6));
    const priest = npcs.find((n) => n !== washer && n.role === 'scribe') ?? npcs.find((n) => n !== washer) ?? npcs[0];
    hold(priest, null);
    send(priest, { to: at(step, face, 0.8, 1.7), look: at(step, face, 6), act: 'orate' });
    const rest = npcs.filter((n) => n !== washer && n !== priest);
    rest.forEach((n, i) => { hold(n, null); later(i * 0.2, () => send(n, { to: rows(at(step, face, 3.6), face, i, 5, 1.5), look: step, kneel: i % 4 === 3 ? undefined : 0.9, squat: i % 4 === 3 ? 0.9 : undefined })); });
    crowd.forEach((v, i) => cueV(v, { to: rows(at(step, face, 3.6), face, i + rest.length, 5, 1.5), look: step, kneel: 0.9 }));
    youAt(step, at(step, face, 6));
    return fin({
      lines: [[0, 'They sleep on the floor of your house to be made well, and some of them are.'], [5, 'The priest tells them it was you. He washes his hands first, and does not mention it.'], [9.5, 'The physicians are paid at the side door.']],
      ...A(step.clone().setY(step.y + 1.4), step, face, 7, 3.5, 2.6),
      ...B(at(step, face, 1, -2).setY(step.y + 1), step, face, 10, -8, 4.4),
      you: {},
    });
  }
  // Epoch IV.
  const s = g.siege!, out = s.out.clone(), along = new THREE.Vector3(-out.z, 0, out.x);
  if (wand) {
    // Everyone in the breach, looking over the water at the ships and the city that watches this one.
    const bay = new THREE.Vector3(BAY.x + 12, WATER_Y, BAY.z + 12);
    const gaze = flat(bay.clone().sub(s.breach));
    // The highest open ground just out of the breach toward the water, so the sea shows over the hills behind them.
    let front = at(s.breach, gaze, 3), top = -1e9;
    for (let r = 3; r <= 36; r += 3) {
      const p = at(s.breach, gaze, r);
      if (nav.open(p.x, p.z) && heightAt(p.x, p.z) > top + 0.3) { top = heightAt(p.x, p.z); front = p; }
    }
    front = open(front);
    gather(front, 7);
    const soldiers = npcs.filter((n) => n.role === 'soldier');
    soldiers.forEach((n, i) => { hold(n, 'ironspear'); send(n, { to: at(front, gaze, 0, (i - (soldiers.length - 1) / 2) * 1.3), look: bay }); });
    const rest = npcs.filter((n) => !soldiers.includes(n));
    const pointer = rest[0];
    rest.forEach((n, i) => later(i * 0.3, () => send(n, { to: rows(at(front, gaze, -1.6), gaze.clone().negate(), i, 5, 1.3), look: bay, act: n === pointer ? 'orate' : undefined })));
    crowd.forEach((v, i) => cueV(v, { to: rows(at(front, gaze, -4.5), gaze.clone().negate(), i, 6, 1.4), look: bay }));
    const you = youAt(at(front, gaze, -0.4, 3.2), bay);
    return fin({
      lines: [[0, 'For the first few hundred years there is hardly anyone left to trade a story with.'], [5, 'Now there are ships in the bay again.'], [9.5, 'And a city on the far side of it that does not like the look of this one.']],
      ...A(at(front, gaze, 6).setY(front.y + 1), front, gaze, -9, -3, 3),
      ...B(at(front, gaze, 60).setY(Math.max(WATER_Y, front.y - 4)), front, gaze, -7.5, 2.5, 3.6),
      you: {},
    });
  }
  // The raid carved on the temple wall, you twice as tall; someone asking you about the weather; the soldiers off at the edge.
  const m = g.monument?.asc ? g.monument : null;
  // No temple: the city wall beside the breach will do, from the inside.
  const wall = m ? m.pos : s.breach.clone().addScaledVector(along, 8).addScaledVector(out, 0.6);
  const face = m ? flat(f.clone().sub(wall).add(new THREE.Vector3(0.01, 0, 0))) : out.clone().negate();
  const carveAt = open(at(wall, face, m ? m.r * 0.9 + 0.5 : 1.6));
  gather(carveAt, 7);
  const carver = lead((n) => n.role === 'builder' || n.role === 'ironsmith');
  hold(carver, null);
  send(carver, { to: carveAt, look: wall, act: 'carve' });
  const you = youAt(at(carveAt, face, 1.6, 3.4), at(carveAt, face, 6));
  const asker = npcs.find((n) => n !== carver && n.role === 'farmer') ?? npcs.find((n) => n !== carver && n.role !== 'soldier');
  if (asker) later(2.5, () => send(asker, { to: at(you, face, 1.3), look: you, kneel: 0.8, act: 'orate' }));
  const soldiers = npcs.filter((n) => n.role === 'soldier');
  soldiers.forEach((n, i) => { hold(n, 'ironspear'); send(n, { to: at(carveAt, face, 3 + i * 0.3, -6.5 - i * 1.1), look: carveAt }); });
  const rest = npcs.filter((n) => n !== carver && n !== asker && !soldiers.includes(n));
  rest.forEach((n, i) => send(n, { to: rows(at(carveAt, face, 3.6), face, i, 4, 1.3), look: carveAt }));
  crowd.forEach((v, i) => cueV(v, { to: rows(at(carveAt, face, 3.6), face, i + rest.length, 4, 1.3), look: i % 3 ? carveAt : you }));
  return fin({
    lines: [[0, m ? 'They keep you in a temple, and ask you about the weather.' : 'They give you the best house in the city, and ask you about the weather.'],
      [5, `They carve the raid into ${m ? 'the temple' : 'the city'} wall, with you twice as tall as everyone else.`], [9.5, 'The soldiers who stood in the breach are very small, and at the edge.']],
    ...A(carveAt.clone().setY(carveAt.y + 1.3), carveAt, face, 7, 3, 2.6),
    ...B(carveAt.clone().lerp(you, 0.3).setY(carveAt.y + 1), carveAt, face, 11, -7, 5),
    you: {},
  });
}

/** The way out of camp closest to north (-z) that people can actually walk. */
function heading(g: Game, f: THREE.Vector3): THREE.Vector3 {
  const nav = g.world.nav;
  for (const da of [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4]) {
    const a = -Math.PI / 2 + da, d = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    if ([12, 24, 36, 48].every((r) => nav.open(f.x + d.x * r, f.z + d.z * r))) return d;
  }
  return new THREE.Vector3(0, 0, -1);
}

/** The granary nearest the fire, or the storehouse, or somewhere beside the fire. */
function granary(g: Game): THREE.Vector3 {
  const f = g.world.firePos;
  const gs = g.layout.filter((b) => b.k === 'granary' && b.epoch === g.epoch).map((b) => v3(b.x, b.z));
  if (gs.length) return gs.reduce((a, b) => (b.distanceTo(f) < a.distanceTo(f) ? b : a));
  if (g.store) return g.store.pos.clone();
  return v3(f.x + 6, f.z);
}
