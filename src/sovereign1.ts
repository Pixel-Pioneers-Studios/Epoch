import * as THREE from 'three';
import * as M from './models';
import { heightAt, mulberry32, WORLD_R } from './noise';
import type { Game, Npc } from './game';
import { canvasTexture } from './canvas-texture';

/**
 * Sovereign in Epoch I (PLAN.md section 4, escalation 1): he is never met here, only noticed.
 *
 * 1. A night, once the tribe has a fire: out on the far slope a gate like yours flickers, stutters and is gone. The warning.
 * 2. The days after, one a day, the traces: a burnt ring where that gate opened, prints no foot makes that come up to the
 *    edge of the firelight and go back, a deer killed with one straight cut and left uneaten. Each is laid while nobody
 *    is looking; one of the tribe finds it, crouches over it, and comes to tell you.
 * 3. Then, at dusk on a day with no raid, his human form far off on the ridge, facing the fire. He stands through dusk
 *    without moving; the birds leave and stop singing. Go towards him and he is gone. He can never be reached.
 *
 * Rarer than the raiders' scout (foes.ts), who shows on every raid day, every other day: the flicker once, the traces
 * once each, and the figure no more than every fourth day. All of it is kept in `g.done` (in the save) as `sov1:...`.
 */
export type Trace = 'ring' | 'prints' | 'kill';
export const TRACES: readonly Trace[] = ['ring', 'prints', 'kill'];
/** Days between his sightings on the ridge; the scout comes every RAID_EVERY. */
export const SIGHT_EVERY = 4;
/** The dusk he stands through: from when he is put there until he goes (phase of the day). */
// Late dusk, once the sky has begun to darken (Game.daylight falls from 0.616 to night at 0.68): early on, in full light,
// he was a man in the trees, not a dark shape against the evening. He can still be made out until DUSK_SEEN.
export const DUSK_FROM = 0.635, DUSK_PLACE_BY = 0.655, DUSK_SEEN = 0.69, DUSK_TO = 0.8;
/** Nearer than this and he goes the first moment you cannot see him; nearer than GONE_R, he is gone. */
export const NEAR_R = 45, GONE_R = 26;

interface Spots { fire: THREE.Vector3; gate: THREE.Vector3; ridge: THREE.Vector3; ridgeBack: 'sky' | 'ground' | 'trees'; kill: THREE.Vector3; killFace: number; prints: { at: THREE.Vector3; yaw: number }[] }

const TAU = Math.PI * 2;
const v3 = (x: number, z: number) => new THREE.Vector3(x, heightAt(x, z), z);

/* ------------------------------------------------------------ marks on the ground */

export const canvas = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = canvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};

/** Scorched grass in a disc, ash grey in the middle, and a rim of black glassy char as sharp as if it had been cut. */
const RING_TEX = () => canvas(256, 256, (g) => {
  const rng = mulberry32(2879);
  const rg = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  rg.addColorStop(0, 'rgba(120,112,98,0.7)'); rg.addColorStop(0.55, 'rgba(96,86,72,0.75)');
  rg.addColorStop(0.72, 'rgba(52,44,36,0.9)'); rg.addColorStop(0.76, 'rgba(16,14,12,0.97)'); rg.addColorStop(0.86, 'rgba(14,12,11,0.97)');
  rg.addColorStop(0.865, 'rgba(70,54,34,0.8)'); rg.addColorStop(0.93, 'rgba(92,70,40,0.35)'); rg.addColorStop(1, 'rgba(92,70,40,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 256, 256);
  // Stubble burnt to the root, curls of white ash, and here and there a green blade that the heat missed.
  for (let i = 0; i < 1400; i++) {
    const a = rng() * TAU, r = Math.sqrt(rng()) * 94, x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r, k = rng();
    g.fillStyle = k < 0.6 ? `rgba(30,26,22,${0.35 + rng() * 0.5})` : k < 0.93 ? `rgba(196,190,178,${0.25 + rng() * 0.45})` : `rgba(70,90,40,${0.4 + rng() * 0.3})`;
    g.save(); g.translate(x, y); g.rotate(rng() * TAU); g.fillRect(0, 0, 1 + rng() * 4, 1 + rng() * 1.5); g.restore();
  }
  // The rim glints faintly, as if the grass had melted, not burnt.
  g.strokeStyle = 'rgba(140,150,160,0.3)'; g.lineWidth = 1.2;
  g.beginPath(); g.arc(128, 128, 104, 0, TAU); g.stroke();
});

/** A boot print: square heel, square toe, and a tread of exact little chevrons. Nothing in this age makes it. */
export const PRINT_TEX = () => canvas(64, 160, (g) => {
  g.fillStyle = 'rgba(72,56,40,0.62)';
  const sole = (y0: number, y1: number, w: number) => { g.beginPath(); g.roundRect(32 - w / 2, y0, w, y1 - y0, 6); g.fill(); };
  sole(6, 104, 46); sole(114, 154, 40);
  g.strokeStyle = 'rgba(30,22,15,0.85)'; g.lineWidth = 3.5;
  for (let y = 16; y < 100; y += 11) { g.beginPath(); g.moveTo(14, y + 5); g.lineTo(32, y); g.lineTo(50, y + 5); g.stroke(); }
  for (let y = 122; y < 150; y += 11) { g.beginPath(); g.moveTo(16, y + 5); g.lineTo(32, y); g.lineTo(48, y + 5); g.stroke(); }
});

/** Under the deer's neck: blood soaked in and gone dark. */
const BLOOD_TEX = () => canvas(128, 128, (g) => {
  const rng = mulberry32(31);
  for (let i = 0; i < 14; i++) {
    const x = 64 + (rng() - 0.5) * 50, y = 64 + (rng() - 0.5) * 30, r = 10 + rng() * 22;
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, 'rgba(48,10,8,0.85)'); rg.addColorStop(1, 'rgba(48,10,8,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  }
});

/** A flat mark of w x l metres laid over the ground at (x, z), turned to `yaw`, following the slope under it. */
export function decal(tex: THREE.Texture, w: number, l: number, x: number, z: number, yaw: number): THREE.Mesh {
  const seg = Math.max(2, Math.ceil(Math.max(w, l) / 0.5));
  const geo = new THREE.PlaneGeometry(w, l, seg, seg);
  geo.rotateX(-Math.PI / 2);
  geo.rotateY(yaw);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setY(i, heightAt(x + p.getX(i), z + p.getZ(i)) + 0.03);
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.position.set(x, 0, z);
  m.receiveShadow = true;
  m.renderOrder = 1;
  return m;
}

/* ------------------------------------------------------------ the signs */

export class Signs1 {
  private spots: Spots | null = null;
  private world: unknown = null;
  /** What is out on the ground now, by trace. */
  readonly props = new Map<Trace, THREE.Object3D>();
  private flick: { t: number; rig: M.PortalRig } | null = null;
  /** His sighting while it lasts: `near` once you have come close enough that he goes when you look away. */
  private sight: { near: boolean; seen: boolean; told: boolean } | null = null;
  /** Seconds the tribe has been free to notice a trace that is out. */
  private out = new Map<Trace, number>();
  private tick = 0;
  /** Things to do a little later, in game seconds (so a paused or stepped game keeps them in step). */
  private soon: { t: number; fn: () => void }[] = [];
  private after(sec: number, fn: () => void): void { this.soon.push({ t: sec, fn }); }
  /** True while the last flicker's light is up: for a scenario. */
  get flickering(): boolean { return !!this.flick; }
  get standing(): boolean { return !!this.sight; }
  /** The day you last saw him on the ridge: that night belongs to him, not to the fire (Game.onNightfall). */
  seenDay = -1;

  constructor(private g: Game) {}

  private has(k: string): boolean { return this.g.done.has(k); }
  /** The day a `sov1:` event happened, or -1. */
  dayOf(k: string): number {
    for (const d of this.g.done) if (d.startsWith(`sov1:${k}@`)) return +d.slice(k.length + 6);
    return -1;
  }
  /** When each step comes (days; -1 not yet known). */
  plan(): { flicker: number; ring: number; prints: number; kill: number; lastSight: number; nextSight: number } {
    const f = this.dayOf('flicker'), last = this.lastSight();
    const killDay = f < 0 ? -1 : f + 3;
    const from = last >= 0 ? last + SIGHT_EVERY : killDay;
    return { flicker: f, ring: f < 0 ? -1 : f + 1, prints: f < 0 ? -1 : f + 2, kill: killDay, lastSight: last, nextSight: from < 0 ? -1 : from % 2 ? from : from + 1 };
  }
  private lastSight(): number {
    let n = -1;
    for (const d of this.g.done) if (d.startsWith('sov1:sight@')) n = Math.max(n, +d.slice(11));
    return n;
  }

  /** Where everything goes in this land: the same every time, so a save finds it where it was. */
  where(): Spots {
    const g = this.g, w = g.world;
    if (this.spots && this.world === w) return this.spots;
    const fire = w.firePos.clone().setY(heightAt(w.firePos.x, w.firePos.z));
    const eye = fire.clone().setY(fire.y + 1.6);
    /**
     * Can you see `p`, `up` metres above the ground there, from beside the fire? Not over a rise, and not through a tree:
     * where the line passes lower than a tree is tall, the tree's crown (a few metres round its trunk) is in the way, not
     * only its trunk. A pine's crown hid the first gate from the camp, though its trunk was clear of the line.
     */
    const seen = (p: THREE.Vector3, up: number, from = eye, crownR = 3) => {
      const n = Math.max(24, Math.ceil(from.distanceTo(p) / 2));
      for (let i = 1; i < n; i++) {
        const k = i / n, x = from.x + (p.x - from.x) * k, z = from.z + (p.z - from.z) * k;
        const ground = heightAt(x, z), above = from.y + (p.y + up - from.y) * k - ground;
        if (above < 0.2) return false;
        if (k > 0.95 || Math.hypot(x - fire.x, z - fire.z) < 9) continue; // the camp's own fire stones, and the spot itself
        if (Math.hypot(x - w.cavePos.x, z - w.cavePos.z) < 7 && above < 8) return false;
        const crown = above < 14 ? crownR : 0;
        if (w.anyWithin(x, z, Math.max(0.4, crown))) return false;
      }
      return true;
    };
    const ok = (x: number, z: number, r: number) => Math.hypot(x, z) < WORLD_R - 14 && w.isClear(x, z, r) && w.nav.open(x, z);
    // His gate: out on open slope you can see from the fire, the higher the better (it shows against the sky).
    let gate = fire.clone().add(new THREE.Vector3(60, 0, 0)), best = -1e9;
    for (let i = 0; i < 64; i++) for (const far of [58, 66, 74]) {
      const a = (i / 64) * TAU, x = fire.x + Math.cos(a) * far, z = fire.z + Math.sin(a) * far;
      if (!ok(x, z, 3.2)) continue;
      const p = v3(x, z);
      if (!seen(p, 1.9)) continue;
      if (p.y - far * 0.02 > best) { best = p.y - far * 0.02; gate = p; }
    }
    // The ridge: a rise just out past where he lets you come (NEAR_R), in sight of the fire. Near, so that from the fire he
    // is plainly a man standing (at 96 m he was a speck); with sky, or at least open grass, behind him and no tree to
    // swallow his shape (the first camp's land has no open sky line in reach: there he stands on the open slope); towards
    // the evening sun (west) where the land allows; on a crest rather than below one. Seen from
    // where the player's camera is (a little behind and above you), through gaps wider than a tree's crown.
    const cam = eye.clone().setY(fire.y + 3);
    const west = new THREE.Vector2(-0.8, 0.45).normalize(); // the sun at dusk (Game.updateSky)
    // What stands behind him, seen from the camp: follow the line from the eye through his chest on past him. Open sky
    // is best; then bare ground far off, pale in the evening haze; never a tree's dark crown, or he is lost in it.
    const behind = (x: number, z: number, ux: number, uz: number, far: number, y: number): { kind: 'sky' | 'ground' | 'trees'; d: number } => {
      const chest = y + 1.3, slope = (chest - cam.y) / far;
      for (let d = 3; d < 420; d += 3) {
        const qx = x + ux * d, qz = z + uz * d, line = chest + slope * d, ground = heightAt(qx, qz);
        if (line - ground < 14 && w.anyWithin(qx, qz, 2.5)) return { kind: 'trees', d };
        if (ground > line) return { kind: w.anyWithin(qx, qz, 8) ? 'trees' : 'ground', d };
      }
      return { kind: 'sky', d: 420 };
    };
    const pick = (rings: number[]) => {
      let at: THREE.Vector3 | null = null, top = -1e9, back: Spots['ridgeBack'] = 'trees';
      for (let i = 0; i < 192; i++) for (const far of rings) {
        const a = (i / 192) * TAU, ux = Math.cos(a), uz = Math.sin(a), x = fire.x + ux * far, z = fire.z + uz * far;
        if (!ok(x, z, 1.5)) continue;
        const p = v3(x, z);
        if (!seen(p, 1.0, cam, 2.2)) continue;
        let round = 0;
        for (let k = 0; k < 8; k++) round += heightAt(x + Math.cos(k * 0.785) * 9, z + Math.sin(k * 0.785) * 9);
        const b = behind(x, z, ux, uz, far, p.y);
        const bs = b.kind === 'sky' ? 12 : b.kind === 'ground' ? 3 + Math.min(b.d, 240) / 40 : b.d < 40 ? -10 : -5;
        const sc = (p.y - round / 8) * 2 + bs + Math.max(0, ux * west.x + uz * west.y) * 4 - far * 0.35;
        if (sc > top) { top = sc; at = p; back = b.kind; }
      }
      return at && { at, back };
    };
    const best2 = pick([52, 56, 60, 64, 68, 72, 76, 80, 85, 90, 95]) ?? pick([100, 110, 125, 140]);
    const ridge = best2?.at ?? fire.clone().add(new THREE.Vector3(0, 0, 60)), ridgeBack = best2?.back ?? 'trees';
    // The prints: from the gate's side, up to the edge of the firelight and back, a little apart.
    const dir = new THREE.Vector3(gate.x - fire.x, 0, gate.z - fire.z).normalize(), side = new THREE.Vector3(-dir.z, 0, dir.x);
    const prints: Spots['prints'] = [];
    const inYaw = Math.atan2(-dir.x, -dir.z);
    for (let i = 0; i < 18; i++) {
      const d = 34 - i * 0.78, s = (i % 2 ? 0.14 : -0.14);
      const x = fire.x + dir.x * d + side.x * (s - 0.32), z = fire.z + dir.z * d + side.z * (s - 0.32);
      if (Math.hypot(x - fire.x, z - fire.z) > 19 && w.isClear(x, z, 0.2)) prints.push({ at: v3(x, z), yaw: inYaw });
    }
    for (let i = 0; i < 18; i++) {
      const d = 20.5 + i * 0.78, s = (i % 2 ? -0.14 : 0.14);
      const x = fire.x + dir.x * d + side.x * (s + 0.32), z = fire.z + dir.z * d + side.z * (s + 0.32);
      if (Math.hypot(x - fire.x, z - fire.z) > 19 && w.isClear(x, z, 0.2)) prints.push({ at: v3(x, z), yaw: inYaw + Math.PI });
    }
    // The kill: open ground on another side of the camp, a short walk out.
    let kill = fire.clone().add(new THREE.Vector3(-38, 0, 0)); best = -1e9;
    const ga = Math.atan2(gate.z - fire.z, gate.x - fire.x);
    for (let i = 0; i < 48; i++) for (const far of [34, 40, 46]) {
      const a = ga + Math.PI * 0.6 + (i / 48) * Math.PI * 0.8, x = fire.x + Math.cos(a) * far, z = fire.z + Math.sin(a) * far;
      if (!ok(x, z, 2.2)) continue;
      const tilt = Math.abs(heightAt(x + 1.5, z) - heightAt(x - 1.5, z)) + Math.abs(heightAt(x, z + 1.5) - heightAt(x, z - 1.5));
      const s = -tilt * 4 - Math.abs(far - 40) * 0.05 - Math.abs(i - 24) * 0.02;
      if (s > best) { best = s; kill = v3(x, z); }
    }
    this.world = w;
    return (this.spots = { fire, gate, ridge, ridgeBack, kill, killFace: Math.atan2(fire.x - kill.x, fire.z - kill.z) + 1.3, prints });
  }

  /* ------------------------------------------------------------ props */

  private make(k: Trace): THREE.Object3D {
    const s = this.where(), o = new THREE.Group();
    o.name = `sov1:${k}`;
    if (k === 'ring') {
      o.add(decal(RING_TEX(), 4.6, 4.6, s.gate.x, s.gate.z, 0.4));
      this.g.world.addSoft(s.gate.x, s.gate.z, 2.1); // no grass grows up through it
    } else if (k === 'prints') {
      const tex = PRINT_TEX();
      // Each print pressed down through the grass, so you can see it.
      for (const p of s.prints) { o.add(decal(tex, 0.14, 0.34, p.at.x, p.at.z, p.yaw)); this.g.world.addSoft(p.at.x, p.at.z, 0.32); }
    } else {
      const r = M.makeDeer(mulberry32(1117));
      for (let i = 0; i < 40; i++) M.layDeer(r, 0.1);
      const sx = (heightAt(s.kill.x + 0.5, s.kill.z) - heightAt(s.kill.x - 0.5, s.kill.z)), sz = (heightAt(s.kill.x, s.kill.z + 0.5) - heightAt(s.kill.x, s.kill.z - 0.5));
      M.settle(r.root, s.killFace, sx, sz, 1);
      r.root.position.copy(s.kill);
      r.root.traverse((m) => { if ((m as THREE.Mesh).isMesh) m.castShadow = true; });
      // Under its throat, where the posed body has put it (layDeer rolls it over and slides it aside): found by its bones.
      o.add(r.root);
      o.updateMatrixWorld(true);
      const bone = (n: string) => r.root.getObjectByName(n)?.getWorldPosition(new THREE.Vector3());
      const throat = (bone('head') ?? s.kill).clone().lerp(bone('neck') ?? s.kill, 0.4), f = s.killFace, nx = throat.x, nz = throat.z;
      o.add(decal(BLOOD_TEX(), 1.8, 1.4, nx, nz, f));
    }
    this.g.outdoor.add(o);
    this.props.set(k, o);
    return o;
  }

  private clear(): void {
    for (const [k, o] of this.props) {
      o.removeFromParent();
      if (k === 'ring' && this.spots) this.g.world.removeSoft(this.spots.gate.x, this.spots.gate.z);
      if (k === 'prints' && this.spots) for (const p of this.spots.prints) this.g.world.removeSoft(p.at.x, p.at.z);
    }
    this.props.clear();
    this.flick?.rig.root.removeFromParent();
    this.flick = null;
    if (this.sight) this.go();
    this.spots = null;
  }

  /** Could the player see `p` right now? Far off, or behind the camera, counts as not. */
  private inView(p: THREE.Vector3, far = 70): boolean {
    const g = this.g;
    if (g.interior) return false;
    if (Math.hypot(p.x - g.ppos.x, p.z - g.ppos.z) > far) return false;
    g.camera.updateMatrixWorld();
    const v = p.clone().setY(p.y + 0.8).project(g.camera);
    return v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
  }

  /* ------------------------------------------------------------ the flicker */

  /** His gate flickers on the far slope, and closes again: nothing comes through that anybody sees. */
  flicker(): void {
    const g = this.g, s = this.where();
    if (this.dayOf('flicker') < 0) g.done.add(`sov1:flicker@${g.day}`);
    const rig = M.makePortal();
    rig.root.position.copy(s.gate).setY(s.gate.y + 1.9);
    rig.root.rotation.y = Math.atan2(s.fire.x - s.gate.x, s.fire.z - s.gate.z);
    rig.root.scale.setScalar(0.001);
    g.outdoor.add(rig.root);
    this.flick = { t: 0, rig };
    g.sound.play('gate', { at: s.gate, vol: 0.55, carry: 160, rate: 0.8 });
    if (g.interior) return;
    // The tribe out by the fire stand up and look.
    const who = g.npcs.filter((n) => this.free(n) && n.pos.distanceTo(s.fire) < 30).slice(0, 6);
    who.forEach((n, i) => {
      n.task = 'errand'; n.target = null;
      n.errand = { to: n.pos.clone(), look: s.gate.clone(), t: 12, fear: 0.5 };
      if (i < 2) g.sound.play('gasp', { at: n.pos, vol: 0.9, carry: 20, delay: 0.4 + i * 0.6 });
    });
    const a = who[0];
    g.ui.toast('Far out on the slope, a ring of cold light opens in the dark. It stutters, opens again, and is gone. <b>It looked like your gate.</b>', 'big');
    if (a) this.after(4.2, () => g.ui.toast(`${a.name} stands and points out into the dark where it was. "A sky-hole. Like the one you came out of. Who comes through it?"`));
  }

  private updateFlicker(dt: number): void {
    const f = this.flick!;
    f.t += dt;
    const t = f.t, P = f.rig;
    // Three tries to open, each failing: a sliver, a half, a flash.
    const pulse = (a: number, b: number, h: number) => (t > a && t < b ? Math.sin(((t - a) / (b - a)) * Math.PI) * h : 0);
    const open = Math.max(pulse(0.2, 0.75, 0.3), pulse(1.6, 2.7, 0.62), pulse(3.4, 3.65, 0.45)) * (0.75 + 0.25 * Math.sin(t * 47));
    P.root.scale.setScalar(Math.max(0.001, open));
    P.arcs.forEach((a, i) => (a.rotation.z = t * (3 + i * 2) * (i % 2 ? 1 : -1)));
    P.disc.rotation.z = -t * 2;
    P.light.intensity = open * 60;
    if (open > 0.15 && Math.random() < dt * 25) this.g.spark(P.root.position.clone().setY(P.root.position.y - 1.4), 0x9ff8ff, 1);
    if (t > 4.2) { P.root.removeFromParent(); this.flick = null; }
  }

  /* ------------------------------------------------------------ the traces */

  /** Lay a trace, if nobody can see where it goes. True once it is out. */
  lay(k: Trace, force = false): boolean {
    if (this.props.has(k)) return true;
    const s = this.where(), at = k === 'ring' ? s.gate : k === 'kill' ? s.kill : s.prints[Math.floor(s.prints.length / 2)]?.at ?? s.fire;
    if (!force && (this.inView(at) || Math.hypot(at.x - this.g.ppos.x, at.z - this.g.ppos.z) < 16)) return false;
    if (!force && this.g.npcs.some((n) => !n.inside && n.rig.root.visible && n.pos.distanceTo(at) < 6)) return false;
    this.make(k);
    if (this.dayOf(k) < 0) this.g.done.add(`sov1:${k}@${this.g.day}`);
    this.out.set(k, 0);
    return true;
  }

  /** Where a trace lies. */
  at(k: Trace): THREE.Vector3 {
    const s = this.where();
    return k === 'ring' ? s.gate : k === 'kill' ? s.kill : s.prints[Math.floor(s.prints.length / 2)]?.at ?? s.fire;
  }

  private free(n: Npc): boolean {
    return !n.inside && n.rig.root.visible && n !== this.g.dialogueNpc && ['wander', 'tend', 'feast', 'watch', 'errand'].includes(n.task) && !n.errand?.squat;
  }

  /** You come up to a trace: what you see. */
  private static SEE: Record<Trace, string> = {
    ring: '<b>A burnt ring.</b> A circle of black in the grass, twice as wide as you are tall, its edge as clean as if it had been cut. No ash, no charred sticks: the grass is melted to the root. <b>This is where his gate opened.</b>',
    prints: '<b>Prints.</b> They come up out of the dark to the edge of the firelight, stand a while, and go back the way they came. Square heels, a tread of little chevrons, every stride the same length to a finger\'s width. <b>Nobody here wears anything on their feet.</b>',
    kill: '<b>A deer, killed and not eaten.</b> Its throat is opened in one dead-straight cut, and nothing has touched it since: not the wolves, not the crows. <b>Whoever killed it did not want the meat.</b>',
  };

  /** What the one who finds it comes and tells you. */
  private tell(k: Trace, n: Npc): string {
    const you = this.g.path === 'ascendant' ? 'Sky-one' : 'Stranger';
    return k === 'ring'
      ? `${n.name} comes over to you. "${you}. Out on the slope, the grass is burnt in a ring. Round like the moon. No fire does that. It is where the sky-hole was."`
      : k === 'prints'
        ? `${n.name} comes over to you. "Feet came in the night, to the edge of the fire light, and went back. Not feet. No toes. Every step the same, the same, the same."`
        : `${n.name} comes over to you. "A deer lies out there with its neck open in one straight line. Nobody ate it. Not wolf, not bird. Who kills and does not eat?"`;
  }

  /** Said by the one crouched over it, when you are close enough to hear. */
  private murmur(k: Trace, n: Npc): string {
    return k === 'ring'
      ? `${n.name} crouches at the edge of the black ring and does not touch it. "Hot sky did this. Not our fire."`
      : k === 'prints'
        ? `${n.name} crouches over the prints and lays a hand beside one. "Not foot. Not paw. It stood here. It watched us sleep."`
        : `${n.name} crouches by the deer and will not touch it. "One cut. Straight. No tooth does this. Leave it. Nobody eats this."`;
  }

  private updateTraces(dt: number): void {
    const g = this.g;
    for (const k of TRACES) {
      const o = this.props.get(k);
      if (!o) continue;
      const at = this.at(k), d = Math.hypot(at.x - g.ppos.x, at.z - g.ppos.z);
      if (!this.has(`sov1:found:${k}`) && !g.interior && d < (k === 'prints' ? 6 : 8)) {
        g.done.add(`sov1:found:${k}`);
        g.ui.toast(Signs1.SEE[k], 'big');
      }
      if (this.has(`sov1:told:${k}`) || g.isNight()) continue;
      // Somebody of the tribe notices it: on sight, if they pass close, or the morning after it is laid, when they go out.
      const t = (this.out.get(k) ?? 0) + dt;
      this.out.set(k, t);
      if (g.npcs.some((n) => n.task === 'errand' && n.errand?.look === at)) continue;
      const passing = g.npcs.find((n) => this.free(n) && n.pos.distanceTo(at) < 14);
      const finder = passing ?? (t > 25 ? g.npcs.filter((n) => this.free(n) && n.task !== 'errand').sort((a, b) => a.pos.distanceTo(at) - b.pos.distanceTo(at))[0] : undefined);
      if (finder) this.notice(k, finder);
    }
  }

  /** One of the tribe goes to the trace, crouches over it, calls the others over, and then comes to tell you. */
  private notice(k: Trace, n: Npc): void {
    const g = this.g, at = this.at(k);
    const a = Math.atan2(n.pos.x - at.x, n.pos.z - at.z), r = k === 'ring' ? 2.6 : 1.3;
    n.task = 'errand'; n.target = null;
    n.errand = {
      to: new THREE.Vector3(at.x + Math.sin(a) * r, 0, at.z + Math.cos(a) * r), look: at, t: 6, squat: 1, fear: 0.3,
      then: () => {
        if (this.has(`sov1:told:${k}`)) return;
        g.done.add(`sov1:told:${k}`);
        g.sound.play('call', { at: n.pos, vol: 1, carry: 40 });
        if (Math.hypot(n.pos.x - g.ppos.x, n.pos.z - g.ppos.z) < 30 && !g.interior) { g.ui.toast(this.murmur(k, n)); return; }
        // Two more come out to look; the finder goes to tell you.
        const near = g.npcs.filter((o) => o !== n && this.free(o) && o.task !== 'errand' && o.pos.distanceTo(at) < 70).sort((p, q) => p.pos.distanceTo(at) - q.pos.distanceTo(at)).slice(0, 2);
        near.forEach((o, i) => {
          const b = a + (i ? -1.2 : 1.2);
          o.task = 'errand'; o.target = null;
          o.errand = { to: new THREE.Vector3(at.x + Math.sin(b) * (r + 0.6), 0, at.z + Math.cos(b) * (r + 0.6)), look: at, t: 9, fear: 0.4 };
        });
        // Back towards you (far out on the slope, they would give up on the way), then to you, to tell it.
        const to = g.ppos.clone().add(new THREE.Vector3(n.pos.x - g.ppos.x, 0, n.pos.z - g.ppos.z).setLength(8));
        this.after(2.5, () => {
          if (!this.free(n) || n.errand?.squat) return;
          n.task = 'errand'; n.target = null;
          n.errand = { to, look: g.ppos.clone(), t: 1.5, run: true, then: () => { if (!g.interior) g.approach(n, this.tell(k, n)); } };
        });
      },
    };
  }

  /* ------------------------------------------------------------ on the ridge */

  /** He stands on the ridge, facing the fire. */
  async stand(): Promise<void> {
    const g = this.g, s = this.where();
    if (this.sight) return;
    if (this.lastSight() !== g.day) g.done.add(`sov1:sight@${g.day}`);
    this.sight = { near: false, seen: false, told: false };
    const rig = await g.sovereignForm.place(s.ridge.x, s.ridge.y, s.ridge.z, Math.atan2(s.fire.x - s.ridge.x, s.fire.z - s.ridge.z));
    if (!rig && this.sight) this.sight = null;
  }

  /** He is gone. */
  private go(): void {
    this.sight = null;
    this.g.sovereignForm.remove();
  }

  private updateSight(): void {
    const g = this.g, s = this.where(), S = this.sight!;
    const at = g.sovereignForm.at;
    if (!at) return; // still loading
    // Down at the camp the birds leave and stop singing, too: the quiet reaches from him to the fire he is watching.
    g.sovereignForm.quietOver ??= { at: s.ridge.clone().lerp(s.fire, 0.5), r: s.ridge.distanceTo(s.fire) / 2 + 40 };
    const d = Math.hypot(at.x - g.ppos.x, at.z - g.ppos.z);
    const look = this.inView(at, 175) && g.phase < DUSK_SEEN;
    if (look && !S.seen) {
      S.seen = true;
      this.seenDay = g.day;
      g.ui.toast('Out past the firelight, on the open slope, somebody is standing in the last of the light. Not moving. Looking at the fire. <b>The birds have stopped.</b>', 'big');
      const who = g.npcs.filter((n) => this.free(n) && n.task !== 'errand' && n.pos.distanceTo(s.fire) < 40).slice(0, 5);
      who.forEach((n) => { n.task = 'errand'; n.target = null; n.errand = { to: n.pos.clone(), look: at.clone(), t: 25, fear: 0.4 }; });
      const a = who[0];
      if (a) this.after(5.0, () => g.ui.toast(`${a.name} has seen him too, and says it low: "He stands like a dead tree. Nobody stands so long. Where is his fire?"`));
    }
    if (d < NEAR_R) S.near = true;
    // He goes when you come near and look away; come right up and he is gone anyway. At full dark he is gone.
    if (d < GONE_R || (S.near && !look) || (g.phase > DUSK_TO && !look) || g.phase < DUSK_FROM - 0.02) {
      const near = S.near;
      this.go();
      if (near) g.done.add('sov1:near');
      return;
    }
  }

  /* ------------------------------------------------------------ each frame */

  update(dt: number): void {
    const g = this.g;
    if (g.epoch !== 1 || g.mode !== 'play') { if (this.props.size || this.flick || this.sight) this.clear(); return; }
    if (g.arrival) return;
    for (const x of this.soon) x.t -= dt;
    const due = this.soon.filter((x) => x.t <= 0);
    this.soon = this.soon.filter((x) => x.t > 0);
    for (const x of due) x.fn();
    if (this.world !== g.world) { this.clear(); this.where(); }
    // Whatever is out already (a save loaded in the middle of it) is there from the first frame.
    for (const k of TRACES) if (!this.props.has(k) && this.dayOf(k) >= 0) { this.make(k); this.out.set(k, 0); }
    if (this.flick) this.updateFlicker(dt);
    if (this.sight) this.updateSight();
    this.updateTraces(dt);
    // Come up to where he stood, after he has gone.
    const s = this.where();
    if (this.has('sov1:near') && !this.has('sov1:crest') && !this.sight && Math.hypot(s.ridge.x - g.ppos.x, s.ridge.z - g.ppos.z) < 8) {
      g.done.add('sov1:crest');
      g.ui.toast('Nobody. The grass where he stood is not even pressed flat, and no tracks go away from it. <b>The birds are still not singing.</b>', 'big');
    }
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.5;
    this.schedule();
  }

  private schedule(): void {
    const g = this.g, p = this.plan();
    if (!g.met || !g.everLit || g.foes.raid) return;
    if (p.flicker < 0) {
      if (g.day >= 2 && g.isNight() && g.phase > 0.76 && g.phase < 0.95 && !g.interior && g.fireLit) this.flicker();
      return;
    }
    const day = !g.isNight() && g.phase > 0.06 && g.phase < 0.5;
    for (const k of TRACES) if (day && g.day >= p[k] && !this.props.has(k)) { this.lay(k); break; }
    if (!this.sight && this.props.has('kill') && g.day >= p.nextSight && g.day !== p.lastSight && g.phase > DUSK_FROM && g.phase < DUSK_PLACE_BY && !g.interior && !g.talking()
      && !this.inView(this.where().ridge, 400)) void this.stand();
  }

  /** For the tribe's own talk (Game.askLine), once they have seen something of his. */
  lines(): string[] {
    const out: string[] = [];
    if (this.has('sov1:told:ring')) out.push('"The black ring on the slope. The grass does not grow back. The deer walk round it."');
    if (this.has('sov1:told:kill')) out.push('"The deer with the straight cut is still there. The wolves will not go near it. Wolves eat everything."');
    if (this.lastSight() >= 0) out.push('"The still man out past the fire. He has no fire. He has no tribe. He looks only at you."');
    return out;
  }
}
