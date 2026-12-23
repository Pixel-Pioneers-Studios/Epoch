import * as THREE from 'three';
import * as M from './models';
import { heightAt, mulberry32 } from './noise';
import { canvas, decal, PRINT_TEX } from './sovereign1';
import type { Cand, Game, Interaction, Npc } from './game';

/**
 * Sovereign in Epoch II (PLAN.md section 4, escalation 2): sabotage. He is still not met, but now he spoils things.
 *
 * He goes after whatever you protect least (how long you have been near each lately, and how many of the village are by
 * it now), never the thing he spoiled last, and never while a lesson, a raid or a dialog is open. One at a time: while
 * one is not put right, he waits. Every hit, and every fix, goes into his record (sovereign.ts), which carries on.
 *
 * - The fire: he puts it out and drags its burning wood out of the hearth. The ash is raked flat in dead-straight grooves,
 *   a furrow of ash runs out from it in a perfectly straight line beside his prints, and at the end lie the brands, laid
 *   side by side a hand apart, in a burn mark with one edge as straight as a cut. Nobody will light a new fire in the
 *   hearth he raked: you fetch the old fire back, and it lives again.
 * - The drying meat: he cuts the rack's pole through with one flat cut and drags the strips away, dropping one every
 *   four paces exactly, out to where the rest lie. You gather them up, lash the pole and hang them again.
 *
 * The rack is here from the start of the epoch. What is out, and where, is kept in `g.done` as `sov2:...`; whether a hit
 * is still open is the record's.
 */
export type Target2 = 'fire' | 'meat';
export const TARGETS2: readonly Target2[] = ['fire', 'meat'];
/** Days from the epoch's first day to the first sabotage, and the least between two. */
export const FIRST_AFTER = 1, EVERY = 2;
/** He does it only by day, while the village is out at work (phase of the day). */
export const DAY_FROM = 0.08, DAY_TO = 0.55;
/** How long you have been near a thing (seconds) fades by half in this long. */
const HALF_LIFE = 240;
/** The trail: how far out it runs, and how far apart the dropped strips lie. */
const TRAIL = 22, STRIP_EVERY = 3.2;

const TAU = Math.PI * 2;
const v3 = (x: number, z: number) => new THREE.Vector3(x, heightAt(x, z), z);

/* ------------------------------------------------------------ marks on the ground */

/** The hearth after he has raked it: ash spread flat to a clean circle, and combed in grooves as straight and as evenly
 * spaced as ruled lines. Nothing in this age has a rake. */
const RAKED_TEX = () => canvas(256, 256, (g) => {
  const rng = mulberry32(2880);
  g.save();
  g.beginPath(); g.arc(128, 128, 120, 0, TAU); g.clip();
  g.fillStyle = 'rgba(112,106,98,0.92)'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = rng() < 0.7 ? `rgba(60,56,52,${0.2 + rng() * 0.3})` : `rgba(215,210,200,${0.2 + rng() * 0.3})`;
    g.fillRect(rng() * 256, rng() * 256, 1 + rng() * 2, 1 + rng() * 2);
  }
  for (let x = 10; x < 256; x += 12) {
    g.fillStyle = 'rgba(40,36,32,0.5)'; g.fillRect(x, 0, 3, 256);
    g.fillStyle = 'rgba(170,166,158,0.35)'; g.fillRect(x + 3, 0, 2, 256);
  }
  g.restore();
});

/** The furrow the burning wood left as it was dragged: ash and char in a smear with edges ruled straight. */
const DRAG_TEX = () => canvas(64, 512, (g) => {
  const rng = mulberry32(2881);
  g.fillStyle = 'rgba(70,66,60,0.75)'; g.fillRect(12, 0, 40, 512);
  g.fillStyle = 'rgba(20,18,16,0.8)'; g.fillRect(12, 0, 3, 512); g.fillRect(49, 0, 3, 512);
  for (let i = 0; i < 700; i++) {
    g.fillStyle = rng() < 0.6 ? `rgba(18,16,14,${0.3 + rng() * 0.5})` : `rgba(190,186,176,${0.2 + rng() * 0.4})`;
    g.fillRect(14 + rng() * 36, rng() * 512, 1 + rng() * 3, 1 + rng() * 4);
  }
});

/** Where the brands were dropped: scorched grass, ragged on three sides and on the fourth as straight as a cut. */
const BURN_TEX = () => canvas(256, 256, (g) => {
  const rng = mulberry32(2882);
  for (let i = 0; i < 60; i++) {
    const x = 40 + rng() * 176, y = 70 + rng() * 150, r = 18 + rng() * 40;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(22,18,14,0.6)'); rg.addColorStop(1, 'rgba(40,30,20,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
  }
  g.clearRect(0, 0, 256, 72); // the straight edge
  g.fillStyle = 'rgba(10,8,6,0.95)'; g.fillRect(24, 72, 208, 4);
});

/* ------------------------------------------------------------ the sabotage */

interface Out { t: Target2; tell: THREE.Vector3; end: THREE.Vector3; obj: THREE.Group }

export class Signs2 {
  /** The rack of drying meat, and where it stands. */
  private rack: { obj: THREE.Group; mesh: THREE.Mesh; at: THREE.Vector3; yaw: number } | null = null;
  private world: unknown = null;
  /** What he has spoiled and not yet put right: its tell, its trail and the end of it. */
  out: Out | null = null;
  private brandLight: THREE.PointLight | null = null;
  /** Grass kept off the trail (World.addSoft). */
  private soft: [number, number][] = [];
  /** Seconds you have spent near each, fading. */
  readonly near: Record<Target2, number> = { fire: 0, meat: 0 };
  private tick = 0;
  private seen = 0;
  private soon: { t: number; fn: () => void }[] = [];
  private after(sec: number, fn: () => void): void { this.soon.push({ t: sec, fn }); }

  constructor(private g: Game) {}

  private has(k: string): boolean { return this.g.done.has(k); }
  /** The number after `sov2:k@`, or -1. */
  private num(k: string): number {
    for (const d of this.g.done) if (d.startsWith(`sov2:${k}@`)) return +d.slice(k.length + 6);
    return -1;
  }
  private spot(k: string): THREE.Vector3 | null {
    for (const d of this.g.done) if (d.startsWith(`sov2:${k}@`)) { const [x, z] = d.slice(k.length + 6).split(',').map(Number); return v3(x, z); }
    return null;
  }
  private setSpot(k: string, p: THREE.Vector3): void {
    for (const d of [...this.g.done]) if (d.startsWith(`sov2:${k}@`)) this.g.done.delete(d);
    this.g.done.add(`sov2:${k}@${p.x.toFixed(2)},${p.z.toFixed(2)}`);
  }

  /** The open hit of this epoch, if any (the record's). */
  open(): Target2 | null {
    const h = this.g.sovereign.open().find((x) => x.epoch === 2 && TARGETS2.includes(x.t as Target2));
    return (h?.t as Target2) ?? null;
  }
  /** Is the fire his: put out, and not to be lit again until you bring its own fire back? */
  holds(t: Target2): boolean { return this.open() === t; }
  /** What you are carrying back, if anything. */
  get carrying(): Target2 | null {
    const t = this.open();
    return t && this.has(`sov2:carry:${t}`) ? t : null;
  }
  /** When the next sabotage may come (day), for a scenario. */
  nextDay(): number {
    const last = this.num('hitday'), start = this.num('start');
    return last >= 0 ? last + EVERY : start >= 0 ? start + FIRST_AFTER : -1;
  }
  /** Where the rack is. */
  rackAt(): THREE.Vector3 | null { return this.rack?.at ?? this.spot('rack'); }
  /** Where a thing he goes after stands. */
  at(t: Target2): THREE.Vector3 {
    return t === 'fire' ? this.g.world.firePos.clone().setY(heightAt(this.g.world.firePos.x, this.g.world.firePos.z)) : this.rackAt() ?? this.g.world.firePos.clone();
  }

  /* ------------------------------------------------------------ the rack */

  /** A clear spot 9-14 m from the fire, out of the way of the huts, the same for a save (kept in `g.done`). */
  private placeRack(): void {
    const g = this.g, w = g.world, f = w.firePos;
    let at = this.spot('rack');
    if (!at) {
      let best = -1e9;
      for (let i = 0; i < 48; i++) for (const r of [9, 11, 13]) {
        const a = (i / 48) * TAU, x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r;
        if (!w.isClear(x, z, 1.6) || !w.nav.open(x, z) || g.fields.some((fl) => Math.hypot(fl.pos.x - x, fl.pos.z - z) < 5)) continue;
        const hut = Math.min(99, ...g.huts.map((h) => Math.hypot(h.door.x - x, h.door.z - z)));
        const tilt = Math.abs(heightAt(x + 1, z) - heightAt(x - 1, z)) + Math.abs(heightAt(x, z + 1) - heightAt(x, z - 1));
        const s = Math.min(hut, 8) - tilt * 6 - Math.abs(r - 11) * 0.1;
        if (s > best) { best = s; at = v3(x, z); }
      }
      at ??= v3(f.x + 11, f.z);
      this.setSpot('rack', at);
    }
    const yaw = Math.atan2(f.x - at.x, f.z - at.z) + Math.PI / 2; // side on to the fire: its smoke goes through the strips
    const obj = new THREE.Group();
    obj.name = 'sov2:rack';
    const mesh = M.prop('meatrack');
    obj.add(mesh);
    obj.position.copy(at);
    obj.rotation.y = yaw;
    g.outdoor.add(obj);
    w.block(at.x, at.z, 1.0);
    this.rack = { obj, mesh, at, yaw };
  }

  private setRack(cut: boolean): void {
    const r = this.rack;
    if (!r) return;
    const name = cut ? 'meatrack_cut' : 'meatrack';
    if (r.mesh.userData.prop === name) return;
    r.mesh.removeFromParent();
    r.mesh = M.prop(name);
    r.obj.add(r.mesh);
  }

  /* ------------------------------------------------------------ choosing */

  /** How well each is guarded now: your time near it lately, and the people by it. Lower is less. */
  guard(t: Target2): number {
    const at = this.at(t);
    return this.near[t] + 30 * this.g.npcs.filter((n) => !n.inside && n.rig.root.visible && n.pos.distanceTo(at) < 10).length;
  }

  /** Could the player see `p` right now? */
  private inView(p: THREE.Vector3, far = 80): boolean {
    const g = this.g;
    if (g.interior) return false;
    if (Math.hypot(p.x - g.ppos.x, p.z - g.ppos.z) > far) return false;
    g.camera.updateMatrixWorld();
    const v = p.clone().setY(p.y + 0.8).project(g.camera);
    return v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
  }
  /** Nobody sees him do it: you are not near or looking, and nobody of the village stands by it. */
  unwatched(t: Target2): boolean {
    const g = this.g, at = this.at(t);
    if (this.inView(at) || Math.hypot(at.x - g.ppos.x, at.z - g.ppos.z) < 13) return false;
    const r = t === 'fire' ? 4.5 : 6; // the fire stands in the middle of the village: people pass it all day
    return !g.npcs.some((n) => !n.inside && n.rig.root.visible && n.pos.distanceTo(at) < r);
  }
  /** Why he cannot act now, or null. */
  blocked(): string | null {
    const g = this.g;
    if (g.lesson || g.coaching()) return 'lesson';
    if (g.foes.raid || g.siege?.alarm) return 'raid';
    if (g.modal || g.talking()) return 'modal';
    return null;
  }

  /** Is it his hour for `t`? By day, while the village is out at work. */
  when(_t: Target2): boolean {
    const g = this.g;
    return !g.isNight() && g.phase > DAY_FROM && g.phase < DAY_TO;
  }

  /** What he would go after now: the least guarded he can spoil, never the last. */
  choose(): Target2 | null {
    const opts = TARGETS2.filter((t) => t !== 'fire' || this.g.fireLit).map((t) => ({ t, guard: this.guard(t) }));
    return this.g.sovereign.pick(opts) as Target2 | null;
  }

  /* ------------------------------------------------------------ doing it */

  /** He spoils `t`. True if it was done. */
  strike(t: Target2): boolean {
    const g = this.g;
    if (this.open()) return false;
    const tell = this.at(t);
    const end = this.trailEnd(t, tell);
    this.setSpot(`end:${t}`, end);
    g.done.add(`sov2:hitday@${g.day}`);
    for (const d of [...g.done]) if (d.startsWith('sov2:hitday@') && d !== `sov2:hitday@${g.day}`) g.done.delete(d);
    for (const d of [...g.done]) if (d.startsWith(`sov2:seen:${t}`) || d.startsWith(`sov2:told:${t}`) || d.startsWith(`sov2:end:${t}`) || d.startsWith(`sov2:carry:${t}`)) g.done.delete(d);
    g.sovereign.hit(t, 2);
    if (t === 'fire') {
      g.fireLit = false;
      g.fuel = 0;
    }
    this.lay(t, tell, end);
    return true;
  }

  /** Where the trail from `t` runs out to: away from the fire and the huts, over open ground you can walk. */
  private trailEnd(t: Target2, tell: THREE.Vector3): THREE.Vector3 {
    const g = this.g;
    const f = g.world.firePos;
    let end: THREE.Vector3 | null = null, best = -1e9;
    const base = t === 'fire' ? 0 : Math.atan2(tell.z - f.z, tell.x - f.x);
    for (let i = 0; i < 40; i++) {
      const a = base + (i / 40) * TAU, x = tell.x + Math.cos(a) * TRAIL, z = tell.z + Math.sin(a) * TRAIL;
      if (!g.world.isClear(x, z, 1.4) || !g.world.nav.open(x, z)) continue;
      // A way you can walk, all along: no tree, rock or house in it, and no climb steeper than you can take.
      let clear = 0, walk = true;
      for (let k = 3; k <= TRAIL; k += 1) {
        const px = tell.x + Math.cos(a) * k, pz = tell.z + Math.sin(a) * k;
        if (!g.world.nav.open(px, pz) || Math.abs(heightAt(px + Math.cos(a), pz + Math.sin(a)) - heightAt(px, pz)) > 0.5) walk = false;
        if (g.world.isClear(px, pz, 0.5)) clear++; else if (k > 4) walk = false; // the first steps are by the rack or the hearth
      }
      if (!walk) continue;
      const hut = Math.min(30, ...g.huts.map((h) => Math.hypot(h.pos.x - x, h.pos.z - z)));
      if (hut < 7) continue; // not at somebody's door
      const s = clear * 2 + hut * 0.4 + Math.hypot(x - f.x, z - f.z) * 0.2;
      if (s > best) { best = s; end = v3(x, z); }
    }
    return end ?? v3(tell.x + TRAIL, tell.z);
  }

  /** Put out on the ground what a hit leaves. */
  private lay(t: Target2, tell: THREE.Vector3, end: THREE.Vector3): void {
    const g = this.g, o = new THREE.Group();
    o.name = `sov2:${t}`;
    const dx = end.x - tell.x, dz = end.z - tell.z, len = Math.hypot(dx, dz), yaw = Math.atan2(dx, dz);
    const ux = dx / len, uz = dz / len, sx = -uz, sz = ux;
    // His prints, the whole way, beside the trail: every stride the same.
    const tex = PRINT_TEX();
    for (let d = 2.2, i = 0; d < len - 1; d += 0.78, i++) {
      const s = 0.55 + (i % 2 ? 0.14 : -0.14), x = tell.x + ux * d + sx * s, z = tell.z + uz * d + sz * s;
      o.add(decal(tex, 0.14, 0.34, x, z, yaw));
    }
    // No grass grows up through what he left: the trail, and the heap or the burn at its end.
    this.soft = [];
    for (let d = 1.5; d < len; d += 0.9) this.soft.push([tell.x + ux * d, tell.z + uz * d]);
    this.soft.push([end.x, end.z]);
    this.soft.forEach(([x, z], i) => g.world.addSoft(x, z, i === this.soft.length - 1 ? 1.3 : 0.45));
    if (t === 'fire') {
      g.fire.logs.visible = false;
      o.add(decal(RAKED_TEX(), 2.3, 2.3, tell.x, tell.z, yaw));
      const from = 1.2, l = len - from - 0.6, mx = tell.x + ux * (from + l / 2), mz = tell.z + uz * (from + l / 2);
      o.add(decal(DRAG_TEX(), 0.42, l, mx, mz, yaw));
      o.add(decal(BURN_TEX(), 2.2, 2.2, end.x - ux * 0.2, end.z - uz * 0.2, yaw + Math.PI));
      if (!this.has('sov2:carry:fire')) {
        const b = M.prop('brands');
        b.name = 'brands';
        b.position.copy(end);
        b.rotation.y = yaw + Math.PI;
        o.add(b);
        const light = new THREE.PointLight(0xff6a2a, 0.5, 2.5, 2);
        light.position.copy(end).setY(end.y + 0.12);
        o.add(light);
        this.brandLight = light;
      }
    } else {
      this.setRack(true);
      if (!this.has('sov2:carry:meat')) {
        // A strip every STRIP_EVERY metres to the finger, and the rest in a heap at the end.
        for (let d = 2, i = 0; d < len - 1.5; d += STRIP_EVERY, i++) {
          const s = M.prop('meatstrip'), x = tell.x + ux * d, z = tell.z + uz * d;
          s.position.set(x, heightAt(x, z), z);
          s.rotation.y = yaw + (i % 2 ? 0.25 : -0.25);
          s.name = 'strip';
          o.add(s);
        }
        for (let i = 0; i < 7; i++) {
          const s = M.prop('meatstrip'), a = i * 2.4, r = 0.1 + (i % 3) * 0.12, x = end.x + Math.cos(a) * r, z = end.z + Math.sin(a) * r;
          s.position.set(x, heightAt(x, z) + i * 0.012, z);
          s.rotation.y = a * 1.7;
          s.name = 'strip';
          o.add(s);
        }
      }
    }
    o.traverse((m) => { if ((m as THREE.Mesh).isMesh && m.userData.prop) m.castShadow = true; });
    g.outdoor.add(o);
    this.out = { t, tell, end, obj: o };
  }

  /** Take away what he left, once it is put right (or the epoch is over). */
  private lift(): void {
    if (!this.out) return;
    this.out.obj.removeFromParent();
    for (const [x, z] of this.soft) this.g.world.removeSoft(x, z);
    this.soft = [];
    if (this.out.t === 'fire') this.g.fire.logs.visible = true;
    else this.setRack(false);
    this.brandLight = null;
    this.out = null;
  }

  /** You pick up what he dragged away. */
  private gather(t: Target2): void {
    const g = this.g, o = this.out!;
    g.done.add(`sov2:carry:${t}`);
    for (const c of [...o.obj.children]) if (c.name === 'brands' || c.name === 'strip' || (c as THREE.PointLight).isPointLight) c.removeFromParent();
    this.brandLight = null;
    g.refreshHeld();
    g.ui.toast(t === 'fire'
      ? 'You gather up the brands. Their ends are still red inside the black. <b>Carry them back to the hearth before they die.</b>'
      : 'You gather up the meat, and the strips along the way back. Grass and grit on them, but it will brush off. <b>Hang them up again.</b>');
  }

  /** You put it right. */
  private mend(t: Target2): void {
    const g = this.g;
    g.done.delete(`sov2:carry:${t}`);
    g.sovereign.fix(t);
    this.lift();
    g.refreshHeld();
    if (t === 'fire') {
      g.fireLit = true;
      g.fuel = Math.max(g.fuel, 60);
      for (let i = 0; i < 30; i++) g.spark(g.world.firePos, i % 2 ? 0xff9a2a : 0xffe27a, 1);
      g.sound.play('ignite', { at: g.world.firePos, vol: 1, carry: 8 });
      g.ui.toast('You scrape his lines out of the ash, lay the brands back in the hearth and blow on them. A flame stands up. <b>It is the same fire.</b>', 'big');
    } else {
      g.sound.play('knock', { at: this.at('meat') });
      g.ui.toast('You lash the two halves of the pole together across the fork and hang the strips again. <b>The knot will hold. The cut will always show.</b>', 'big');
    }
    // The village come back to it.
    const at = this.at(t), who = g.npcs.filter((n) => this.free(n) && n.pos.distanceTo(at) < 25).slice(0, 2);
    const a = who[0];
    if (a) this.after(2.5, () => g.ui.toast(t === 'fire'
      ? `${a.name} holds their hands to it. "Our fire. Not a new one. He did not kill it, then."`
      : `${a.name} runs a hand down a strip. "All of it back. Next time somebody sleeps by the rack."`));
  }

  /* ------------------------------------------------------------ interactions */

  /** The fire while he holds it: what you can do at the hearth (Game.fireInteraction asks first). */
  fireInteraction(): Interaction | null {
    if (!this.holds('fire')) return null;
    if (this.carrying === 'fire') return { id: 'sov2:mend', label: 'Lay the brands back in the hearth', hold: 2, act: 'flint', action: () => this.mend('fire') };
    return { id: 'sov2:hearth', label: 'Strike flint to rekindle', disabled: 'nobody will let a new fire into the hearth he raked: bring the old one back', action: () => {} };
  }

  interactions(cand: Cand): void {
    const g = this.g, o = this.out;
    if (!o || g.epoch !== 2) return;
    const de = Math.hypot(o.end.x - g.ppos.x, o.end.z - g.ppos.z);
    if (!this.has(`sov2:carry:${o.t}`)) {
      cand(de - 1.5, 3, () => ({ id: 'sov2:gather', label: o.t === 'fire' ? 'Gather up the brands' : 'Gather up the meat', hold: 1.4, act: 'gather', action: () => this.gather(o.t) }), 'sov2:gather');
    } else if (o.t === 'meat' && this.rack) {
      const dr = Math.hypot(this.rack.at.x - g.ppos.x, this.rack.at.z - g.ppos.z);
      cand(dr - 1, 2.4, () => ({ id: 'sov2:mend', label: 'Lash the pole and hang the meat again', hold: 2, act: 'build', action: () => this.mend('meat') }), 'sov2:mend');
    }
  }

  /* ------------------------------------------------------------ the village finds it */

  private free(n: Npc): boolean {
    return !n.inside && n.rig.root.visible && n !== this.g.dialogueNpc && ['wander', 'tend', 'feast', 'watch', 'errand', 'farm'].includes(n.task) && !n.errand?.squat;
  }

  private static SEE: Record<Target2, string> = {
    fire: '<b>The fire is out, and its wood is gone.</b> The ash in the hearth is raked flat and combed in grooves as straight and as even as a ruled line, and from it a furrow of ash runs out over the grass, straight as a stretched cord, with prints beside it: square heels, chevron tread. <b>The fire went that way.</b>',
    meat: '<b>The rack is down.</b> The pole lies under it in two pieces, cut through in the middle. The cut is flat as still water and pale: one stroke, with nothing that a flint can do. The meat is gone, and out across the grass lies one strip, then another, then another, <b>each the same four paces from the last.</b>',
  };
  private static END: Record<Target2, string> = {
    fire: '<b>The fire\'s brands, laid out in a row.</b> Four of them, a hand apart, their burnt ends in a line you could rule. They have scorched the grass under them, and that mark ends in an edge as straight as the rest. <b>They are still alight inside.</b>',
    meat: '<b>The rest of the meat, in a heap.</b> Not eaten, not even bitten. Whoever did this did not want it. <b>They wanted you to come and get it.</b>',
  };

  private tell(t: Target2, n: Npc): string {
    const you = this.g.path === 'ascendant' ? 'Fire-Giver' : 'Stranger';
    return t === 'fire'
      ? `${n.name} comes to you, ashen. "${you}. The fire is dead. Somebody pulled it out of the hearth and combed the ash in lines. Lines! Nobody will light it again in there. Not after his hands."`
      : `${n.name} comes to you. "The meat rack. The pole is cut in two, clean as water. And the meat is dragged off over the grass, a strip, four steps, a strip. Like counting."`;
  }
  private murmur(t: Target2, n: Npc): string {
    return t === 'fire'
      ? `${n.name} crouches at the raked hearth and will not touch the ash. "Not wind. Not rain. Somebody combed it. Somebody who wanted us to see."`
      : `${n.name} crouches by the cut pole and puts a thumb on the flat of it. "No flint cuts like that. No tooth. Smooth like water."`;
  }

  private updateFinds(dt: number): void {
    const g = this.g, o = this.out;
    if (!o || g.interior) return;
    const t = o.t, dt0 = Math.hypot(o.tell.x - g.ppos.x, o.tell.z - g.ppos.z), de = Math.hypot(o.end.x - g.ppos.x, o.end.z - g.ppos.z);
    if (!this.has(`sov2:seen:${t}`) && dt0 < 5) { g.done.add(`sov2:seen:${t}`); g.ui.toast(Signs2.SEE[t], 'big'); }
    if (!this.has(`sov2:end:${t}`) && de < 5) { g.done.add(`sov2:end:${t}`); g.ui.toast(Signs2.END[t], 'big'); }
    if (this.has(`sov2:told:${t}`) || g.isNight()) return;
    // Somebody of the village notices it: on sight, if they pass close, or after a while, when they come back to it.
    this.seen += dt;
    if (g.npcs.some((n) => n.task === 'errand' && n.errand?.look === o.tell)) return;
    const passing = g.npcs.find((n) => this.free(n) && n.pos.distanceTo(o.tell) < 14);
    const finder = passing ?? (this.seen > 25 ? g.npcs.filter((n) => this.free(n) && n.task !== 'errand').sort((a, b) => a.pos.distanceTo(o.tell) - b.pos.distanceTo(o.tell))[0] : undefined);
    if (finder) this.notice(t, finder);
  }

  /** One of the village goes to it, crouches, calls the others, and comes to tell you (or says it, if you are there). */
  private notice(t: Target2, n: Npc): void {
    const g = this.g, at = this.out!.tell;
    const a = Math.atan2(n.pos.x - at.x, n.pos.z - at.z), r = t === 'fire' ? 1.8 : 1.4;
    n.task = 'errand'; n.target = null;
    n.errand = {
      to: new THREE.Vector3(at.x + Math.sin(a) * r, 0, at.z + Math.cos(a) * r), look: at, t: 5, squat: 1, fear: 0.3,
      then: () => {
        if (this.has(`sov2:told:${t}`) || this.open() !== t) return;
        g.done.add(`sov2:told:${t}`);
        g.sound.play('call', { at: n.pos, vol: 1, carry: 40 });
        const near = g.npcs.filter((o) => o !== n && this.free(o) && o.task !== 'errand' && o.pos.distanceTo(at) < 60).sort((p, q) => p.pos.distanceTo(at) - q.pos.distanceTo(at)).slice(0, 2);
        near.forEach((o, i) => {
          const b = a + (i ? -1.3 : 1.3);
          o.task = 'errand'; o.target = null;
          o.errand = { to: new THREE.Vector3(at.x + Math.sin(b) * (r + 0.7), 0, at.z + Math.cos(b) * (r + 0.7)), look: at, t: 9, fear: 0.4 };
        });
        if (Math.hypot(n.pos.x - g.ppos.x, n.pos.z - g.ppos.z) < 25 && !g.interior) { g.ui.toast(this.murmur(t, n)); return; }
        const to = g.ppos.clone().add(new THREE.Vector3(n.pos.x - g.ppos.x, 0, n.pos.z - g.ppos.z).setLength(8));
        this.after(2.5, () => {
          if (!this.free(n) || n.errand?.squat) return;
          n.task = 'errand'; n.target = null;
          n.errand = { to, look: g.ppos.clone(), t: 1.5, run: true, then: () => { if (!g.interior) g.approach(n, this.tell(t, n)); } };
        });
      },
    };
  }

  /* ------------------------------------------------------------ each frame */

  private clear(): void {
    this.lift();
    if (this.rack) { this.rack.obj.removeFromParent(); this.g.world.unblock(this.rack.at.x, this.rack.at.z); }
    this.rack = null;
    this.soon = [];
  }

  update(dt: number): void {
    const g = this.g;
    if (g.epoch !== 2 || g.mode !== 'play') { if (this.rack || this.out) this.clear(); return; }
    if (g.arrival) return;
    if (this.world !== g.world) { this.clear(); this.world = g.world; }
    if (this.num('start') < 0) g.done.add(`sov2:start@${g.day}`);
    if (!this.rack) this.placeRack();
    for (const x of this.soon) x.t -= dt;
    const due = this.soon.filter((x) => x.t <= 0);
    this.soon = this.soon.filter((x) => x.t > 0);
    for (const x of due) x.fn();
    // A hit still open (a save loaded in the middle of it) is out on the ground from the first frame. After a death the
    // checkpoint brings back the world as the epoch began but his record as it was, hit included: the trail is laid
    // again where he would have left it, and it counts from today.
    const open = this.open();
    if (open && !this.out) {
      let end = this.spot(`end:${open}`);
      if (!end) {
        end = this.trailEnd(open, this.at(open));
        this.setSpot(`end:${open}`, end);
        if (this.num('hitday') < 0) g.done.add(`sov2:hitday@${g.day}`);
      }
      if (end) { this.seen = 0; this.lay(open, this.at(open), end); if (open === 'fire') { g.fireLit = false; g.fuel = 0; } }
    }
    if (!open && this.out) this.lift();
    if (this.out?.t === 'fire' && g.fireLit) { g.fireLit = false; g.fuel = 0; } // nothing lights it but its own fire
    if (this.brandLight) this.brandLight.intensity = 0.45 + Math.sin(g.elapsed * 7) * 0.1 + Math.sin(g.elapsed * 17) * 0.06;
    // How near you keep to each.
    const fade = Math.pow(0.5, dt / HALF_LIFE);
    for (const t of TARGETS2) {
      const at = this.at(t);
      this.near[t] = this.near[t] * fade + (!g.interior && Math.hypot(at.x - g.ppos.x, at.z - g.ppos.z) < 12 ? dt : 0);
    }
    this.updateFinds(dt);
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.5;
    this.schedule();
  }

  private schedule(): void {
    const g = this.g;
    if (this.open()) return;
    const next = this.nextDay();
    if (next < 0 || g.day < next) return;
    if (this.blocked()) return;
    const t = this.choose();
    if (!t || !this.when(t) || !this.unwatched(t)) return;
    this.seen = 0;
    this.strike(t);
  }

  /** For the village's own talk (Game.askLine), once he has spoiled something. */
  lines(): string[] {
    const g = this.g, out: string[] = [];
    const hits = g.sovereign.rec.hits.filter((h) => h.epoch === 2);
    if (hits.some((h) => h.t === 'fire')) out.push('"Somebody sleeps by the fire now, every day. Since the lines in the ash."');
    if (hits.some((h) => h.t === 'meat')) out.push('"The rack pole is tied where it was cut. Nobody\'s knife is that flat. Nobody\'s."');
    return out;
  }
}
