import * as THREE from 'three';
import * as M from './models';
import { slide } from './fight';
import { heightAt, mulberry32, smoothstep } from './noise';
import { settings } from './settings';
import type { Game, Npc } from './game';
import type { EpochNo } from './epochs';

/**
 * Other people, who want what yours have. Bands of them come down on the camp, wait beside the road you travel by, and
 * sit round fires of their own out in the wilds (finds.ts says where).
 *
 * They fight as a group: a few come in at a time while the rest circle and look for your back. Three kinds, and each asks
 * for something different of you. A fighter raises his weapon against ordinary blows and may follow one swing with another.
 * A brute does not flinch, and what he hits stays hit: get out of the way, then punish him. A thrower keeps his distance.
 */
export type FoeKind = 'fighter' | 'brute' | 'thrower';
type State = 'sit' | 'march' | 'circle' | 'close' | 'wind' | 'recover' | 'reel' | 'loot' | 'flee' | 'down';
type Target = 'you' | Npc;

interface Stats { hp: number; dmg: number; wind: number; reach: number; rest: number; speed: number; scale: number }
const KINDS: Record<FoeKind, Stats> = {
  fighter: { hp: 85, dmg: 20, wind: 0.55, reach: 2.1, rest: 0.75, speed: 4.7, scale: 0.98 },
  brute: { hp: 165, dmg: 38, wind: 0.95, reach: 2.6, rest: 1.5, speed: 3.9, scale: 1.12 },
  thrower: { hp: 55, dmg: 18, wind: 0.8, reach: 17, rest: 1.9, speed: 4.5, scale: 0.94 },
};
/** How hard they hit, how many come in at once, and how long they leave between attacks. */
export const HARDNESS = {
  story: { dmg: 0.55, at: 1, pause: 1.5, heal: 2.5, hp: 0.8 },
  survivor: { dmg: 1, at: 2, pause: 0.8, heal: 1, hp: 1 },
  brutal: { dmg: 1.35, at: 3, pause: 0.4, heal: 0.5, hp: 1.2 },
} as const;
export const hard = () => HARDNESS[settings.difficulty] ?? HARDNESS.survivor;

class Foe {
  face = 0; walkT = Math.random() * 9; hp: number; readonly s: Stats;
  state: State = 'march'; t = 0; cool = 0.5 + Math.random(); flinch = 0; guard = 0; gait = 0; moving = false;
  /** Swings left in this attack; whether the one in the air has landed. */
  combo = 0; landed = false;
  target: Target | null = null;
  side = Math.random() < 0.5 ? -1 : 1;
  readonly shove = new THREE.Vector3();
  constructor(public kind: FoeKind, public rig: M.HumanRig, public pos: THREE.Vector3) {
    this.s = KINDS[kind];
    this.hp = this.s.hp * hard().hp;
  }
  get up(): boolean { return this.state !== 'down'; }
}

interface Band {
  id: string; foes: Foe[]; home: THREE.Vector3;
  /** What they are doing: waiting by the road or their own fire, or on their way to take something of yours. */
  aim: 'wait' | 'raid'; awake: boolean; broken: boolean; looted: boolean; total: number;
  then?: (won: boolean) => void;
}
interface Dart { obj: THREE.Object3D; pos: THREE.Vector3; vel: THREE.Vector3; dmg: number; life: number }

const TAU = Math.PI * 2;
const turn = (a: number, b: number, k: number) => a + (((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI) * Math.min(1, k);
const WEAPON: Record<EpochNo, Record<FoeKind, M.ItemKind>> = {
  1: { fighter: 'club', brute: 'club', thrower: 'spear' },
  2: { fighter: 'club', brute: 'club', thrower: 'spear' },
  3: { fighter: 'copperaxe', brute: 'club', thrower: 'spear' },
  4: { fighter: 'bronzesword', brute: 'bronzesword', thrower: 'spear' },
  5: { fighter: 'sword', brute: 'sword', thrower: 'spear' },
};
const WHO: Record<EpochNo, string> = {
  1: 'the people from over the ridge', 2: 'the hill people', 3: 'men from the dry country', 4: 'masterless men off the ships', 5: 'foragers from the army on the plain',
};
/** Who comes on the first raid. None: nobody raids in that epoch (Epoch IV has its ships instead, epoch4.ts, and V an army that stays outside the wall). */
const PARTY: Record<EpochNo, FoeKind[]> = {
  1: ['fighter', 'fighter', 'thrower'], 2: ['fighter', 'fighter', 'thrower', 'brute'], 3: ['fighter', 'fighter', 'fighter', 'thrower', 'brute'], 4: [], 5: [],
};
const JAB = 0.6;

export class Foes {
  bands: Band[] = [];
  private darts: Dart[] = [];
  private step = new THREE.Vector3();
  private raidWarned = -1;
  constructor(private g: Game) {}

  /* ------------------------------------------------------------ who is about */

  live(): Foe[] { const out: Foe[] = []; for (const b of this.bands) for (const f of b.foes) if (f.up) out.push(f); return out; }
  /** They are in the camp, or nearly: everybody who cannot fight gets indoors. */
  get raid(): Band | undefined { return this.bands.find((b) => b.aim === 'raid' && !b.broken && b.foes.some((f) => f.up)); }
  near(p: THREE.Vector3, r: number): boolean { return this.bands.some((b) => b.awake && b.foes.some((f) => f.up && f.state !== 'flee' && Math.hypot(f.pos.x - p.x, f.pos.z - p.z) < r)); }
  /** Where a blow aimed at you is coming from right now. */
  threats(): THREE.Vector3[] { return this.live().filter((f) => f.state === 'wind' && f.target === 'you').map((f) => f.pos); }

  clear(): void {
    for (const b of this.bands) for (const f of b.foes) this.drop(f);
    for (const d of this.darts) d.obj.removeFromParent();
    this.bands = []; this.darts = [];
  }

  private drop(f: Foe): void {
    f.rig.root.removeFromParent();
    f.rig.root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !m.geometry.userData.shared) m.geometry.dispose(); });
  }

  /** Put a band on the ground round (x, z). `sitting`: at their fire, until they notice you. */
  spawn(id: string, kinds: FoeKind[], x: number, z: number, aim: Band['aim'], then?: Band['then']): Band {
    const g = this.g, rng = mulberry32(Math.round(x * 7 + z * 13) + g.day);
    const pick = (a: number[]) => a[Math.floor(rng() * a.length)];
    const home = new THREE.Vector3(x, heightAt(x, z), z);
    const foes = kinds.map((kind, i) => {
      const s = KINDS[kind];
      const rig = M.makeHuman({
        skin: pick([0xa8704a, 0x9c6a45, 0xb07a52, 0x8f5f3e]), fur: g.epoch >= 4 ? pick([0xb59a70, 0x9c5a3a, 0xa8906a]) : pick([0x3e3228, 0x54402e, 0x2f2a26]),
        hair: pick([0x14100c, 0x2a1a10, 0x3a3028]), beard: rng() < 0.75, scale: s.scale * (0.98 + rng() * 0.04),
      });
      M.setHeld(rig, WEAPON[g.epoch][kind]);
      if (kind === 'brute' && g.epoch < 4) rig.hand.children[0].scale.setScalar(1.35);
      if (g.epoch >= 4) { M.setArmour(rig, 'raider', kind !== 'thrower'); if (kind !== 'fighter') rig.shield.clear(); }
      const a = (i / kinds.length) * TAU + rng(), r = aim === 'raid' ? 2 + i * 0.6 : 1.9 + rng() * 0.8;
      const pos = new THREE.Vector3(x + Math.cos(a) * r, 0, z + Math.sin(a) * r);
      g.world.resolve(pos, 0.4);
      pos.y = heightAt(pos.x, pos.z);
      const f = new Foe(kind, rig, pos);
      f.face = Math.atan2(x - pos.x, z - pos.z);
      f.state = aim === 'raid' ? 'march' : 'sit';
      rig.root.position.copy(pos);
      rig.root.rotation.y = f.face;
      g.outdoor.add(rig.root);
      return f;
    });
    const band: Band = { id, foes, home, aim, awake: aim === 'raid', broken: false, looted: false, total: foes.length, then };
    this.bands.push(band);
    return band;
  }

  /* ------------------------------------------------------------ raids */

  /** Who comes, by epoch and by how many times they have been before. */
  private party(times: number): FoeKind[] {
    const p = [...PARTY[this.g.epoch]];
    for (let i = 0; i < Math.min(3, times); i++) p.push((['brute', 'fighter', 'thrower'] as const)[i % 3]);
    return p;
  }

  private count(): number { let n = 0; for (const k of this.g.done) if (k.startsWith('raid:')) n++; return n; }

  /** Every other day, in the long light before dusk, once there is something here worth taking. */
  private schedule(): void {
    const g = this.g;
    if (!PARTY[g.epoch].length || !g.met || !g.everLit || g.arrival || g.isNight() || g.interior || g.lesson || g.modal || this.raid) return;
    if (g.day < 2 || g.day % 2 || g.done.has(`raid:${g.day}`)) return;
    const when = 0.42;
    if (g.phase > when + 0.2) return;
    if (g.phase > when - 0.1 && this.raidWarned !== g.day) {
      this.raidWarned = g.day;
      g.autosave(true, true); // somewhere to come back to
      g.ui.toast(this.count()
        ? `Smoke on the ridge that is not yours. <b>${WHO[g.epoch][0].toUpperCase()}${WHO[g.epoch].slice(1)} are coming back.</b>`
        : `Somebody is standing on the ridge, looking down at the ${g.epoch === 1 ? 'smoke' : 'storehouse'}. Then there is nobody there. <b>Make a spear, eat, and stay near the fire.</b>`, 'big');
    }
    if (g.phase > when) this.beginRaid();
  }

  beginRaid(): Band | null {
    const g = this.g, c = g.world.firePos, n = this.count();
    const a0 = Math.random() * TAU;
    for (let i = 0; i < 24; i++) {
      const a = a0 + i * 0.7, x = c.x + Math.cos(a) * 62, z = c.z + Math.sin(a) * 62;
      if (!g.world.isClear(x, z, 3)) continue;
      g.done.add(`raid:${g.day}`);
      if (g.dialogueNpc) g.closeDialogue(); // whatever was being said can wait
      const b = this.spawn('raid', this.party(n), x, z, 'raid', (won) => this.raidOver(won));
      const fighters = this.rally();
      for (const n of g.npcs) if (!n.inside && n.rig.root.visible && !['defend', 'shelter', 'hunt', 'down', 'recover', 'assail', 'flee'].includes(n.task)) { n.errand = null; n.job = null; g.beginShelter(n); }
      g.sound.play('drum', { bus: 'music', vol: 1, rate: 0.9 });
      g.ui.toast(`<b>Raiders!</b> ${b.total} of ${WHO[g.epoch]}, coming down at a run for your ${g.epoch === 1 ? 'fire and your meat' : 'grain'}. `
        + (fighters.length ? `${fighters.map((o) => o.name).join(' and ')} ${fighters.length > 1 ? 'pick' : 'picks'} up a spear and ${fighters.length > 1 ? 'stand' : 'stands'} with you. ` : 'Nobody here has ever learned to fight. ')
        + '<b>Click</b> to strike, <b>hold</b> for a heavy blow, <b>Space</b> to spring aside, <b>R</b> just as a blow lands to turn it.', 'now');
      return b;
    }
    return null;
  }

  /** Hunters know which end of a spear is which. */
  private rally(): Npc[] {
    const g = this.g;
    const list = g.npcs.filter((n) => (n.role === 'hunter' || n.role === 'soldier') && !n.inside && n !== g.dialogueNpc && ['wander', 'farm', 'feast', 'errand', 'tend'].includes(n.task)).slice(0, 4);
    for (const n of list) { n.task = 'defend'; n.target = null; n.errand = null; n.job = null; n.hp = 100; n.phase = 0; n.timer = 0.5; g.setNpcHeld(n, 'spear'); }
    return list;
  }

  private raidOver(won: boolean): void {
    const g = this.g;
    let hurt = 0;
    for (const n of g.npcs) {
      if (n.task === 'down') { n.task = 'recover'; n.timer = 0; n.hp = 60; hurt++; } else if (n.task === 'defend') { n.task = 'wander'; n.target = null; n.wait = 3; g.setNpcHeld(n, g.roleItem(n.role)); }
    }
    const tail = hurt ? ` ${hurt === 1 ? 'One of yours is' : `${hurt} of yours are`} bleeding, and will mend.` : '';
    if (won) {
      if (!g.god) g.trust = Math.min(100, g.trust + 10); else g.addAwe(3);
      g.addMight(6);
      g.ui.toast(`The last of them goes back over the ridge without looking round. <b>They got nothing.</b>${tail} For a long moment nobody says a word, and then everybody does.`, 'big');
    } else {
      if (!g.god) g.trust = Math.max(0, g.trust - 5);
      g.ui.toast(`They have what they came for.${tail} <b>They will be back, now that they know the way.</b>`, 'big');
    }
  }

  /** One of them has reached what they came for. */
  private take(b: Band, f: Foe): void {
    const g = this.g;
    if (!b.looted) {
      b.looted = true;
      if (g.epoch === 1) {
        const n = Math.min(20, Math.round(g.food));
        g.food -= n;
        if (g.fireLit) { g.fuel = Math.min(g.fuel, 8); }
        g.ui.toast(`One of them kicks the fire apart and runs with a burning branch and an armful of meat. <b>(−${n} food, and the fire is nearly out)</b>`, 'now');
        M.setHeld(f.rig, 'torch');
      } else {
        const n = Math.min(6, g.granary), m = Math.min(12, Math.round(g.food));
        g.granary -= n; g.food -= m;
        g.ui.toast(`One of them has a jar on his shoulder and is already running. <b>(${n ? `−${n} grain, ` : ''}−${m} food)</b>`, 'now');
        M.setHeld(f.rig, 'pot');
      }
    }
    this.set(f, 'flee');
    if (b.foes.filter((o) => o.up && o.state !== 'flee').length <= 2) this.rout(b);
  }

  /* ------------------------------------------------------------ every frame */

  update(dt: number): void {
    const g = this.g;
    if (g.mode !== 'play') return;
    if (!g.leaving) this.schedule(); // the land is being left: nobody comes for it now
    const h = hard();
    for (const b of [...this.bands]) {
      const up = b.foes.filter((f) => f.up), near = up.length ? Math.min(...up.map((f) => f.pos.distanceTo(g.ppos))) : 1e9;
      if (!b.awake && near > 75) { for (const f of b.foes) f.rig.root.visible = f.up ? near < 130 : f.rig.root.visible; if (near > 130) continue; }
      if (!b.awake && !g.interior && !g.dead) this.watch(b, near);
      // Only so many come in at once; throwers do not count, they never come in.
      let busy = up.filter((f) => f.kind !== 'thrower' && f.target === 'you' && (f.state === 'close' || f.state === 'wind')).length;
      for (const f of b.foes) {
        if (f.state === 'circle' && f.target === 'you' && f.cool <= 0 && f.kind !== 'thrower' && busy < h.at && f.pos.distanceTo(g.ppos) < 9) { this.set(f, 'close'); busy++; }
        this.updateFoe(b, f, dt);
      }
      if (b.awake && !b.broken && up.length <= Math.floor(b.total * 0.4)) this.rout(b);
      // Over, one way or another.
      if (b.awake && !b.foes.some((f) => f.up)) {
        if (b.then) { const t = b.then; b.then = undefined; t(!b.looted); }
        if (b.foes.every((f) => f.t > 60 && f.pos.distanceTo(g.ppos) > 30)) { for (const f of b.foes) this.drop(f); this.bands.splice(this.bands.indexOf(b), 1); }
      }
    }
    this.spread();
    this.updateDarts(dt);
  }

  /** Have they seen you? Low and slow gets you closer; their fire at night blinds them. */
  private watch(b: Band, near: number): void {
    const g = this.g, r = (g.crouching ? 7 : 19) * (g.isNight() ? 0.75 : 1);
    if (near > r) return;
    this.wake(b);
    g.ui.toast(b.id === 'road' ? '<b>They were waiting for somebody to come this way.</b>' : '<b>A shout.</b> They are on their feet.', 'now');
  }

  wake(b: Band): void {
    if (b.awake) return;
    b.awake = true;
    b.foes.forEach((f, i) => { if (f.up) { this.set(f, 'march'); f.cool = 0.4 + i * 0.5; } });
    this.g.sound.play('call', { at: b.home, carry: 14, vol: 1, rate: 0.8 });
  }

  private rout(b: Band): void {
    if (b.broken) return;
    b.broken = true;
    const left = b.foes.filter((f) => f.up);
    for (const f of left) this.set(f, 'flee');
    if (left.length && b.id !== 'raid') this.g.ui.toast(left.length > 1 ? 'The rest of them have seen enough. They run.' : 'The last one throws a look at the others, and runs.');
  }

  private set(f: Foe, s: State): void { f.state = s; f.t = 0; f.landed = false; if (s !== 'wind') f.combo = 0; }

  private at(t: Target): THREE.Vector3 { return t === 'you' ? this.g.ppos : t.pos; }
  private standing(t: Target | null): boolean {
    if (!t) return false;
    return t === 'you' ? !this.g.dead && !this.g.interior : t.task === 'defend';
  }

  /** The nearest of you and your people who is worth fighting. You count for more. */
  private choose(f: Foe, reach: number): Target | null {
    const g = this.g;
    let best: Target | null = null, bd = reach;
    if (this.standing('you')) { const d = f.pos.distanceTo(g.ppos) * 0.75; if (d < bd) { bd = d; best = 'you'; } }
    for (const n of g.npcs) if (n.task === 'defend') { const d = f.pos.distanceTo(n.pos); if (d < bd) { bd = d; best = n; } }
    return best;
  }

  private walk(f: Foe, to: THREE.Vector3, sp: number, reach: number, dt: number, faceIt = true): boolean {
    const left = Math.hypot(to.x - f.pos.x, to.z - f.pos.z);
    if (left < reach) return true;
    if (!this.g.world.nav.steer(f, f.pos, to, this.step) && left < reach + 3) return true;
    const dx = this.step.x - f.pos.x, dz = this.step.z - f.pos.z, d = Math.hypot(dx, dz) || 1, s = Math.min(d, sp * dt);
    f.pos.x += (dx / d) * s; f.pos.z += (dz / d) * s;
    if (faceIt) f.face = turn(f.face, Math.atan2(dx, dz), 8 * dt);
    f.walkT += dt * sp * (sp > 3.6 ? M.RUN_RATE : 1.8);
    f.moving = true; f.gait = sp;
    return false;
  }

  private updateFoe(b: Band, f: Foe, dt: number): void {
    const g = this.g, h = hard();
    f.t += dt; f.cool -= dt; f.moving = false; f.gait = 0;
    f.flinch = Math.max(0, f.flinch - dt * 3);
    slide(f.pos, f.shove, dt);
    let guard = 0, squat = 0, throwP: number | undefined, swingP: number | undefined, pitch = 0, lift = 0, heavy = 0, fear = 0;
    if (f.target && !this.standing(f.target)) f.target = null;
    const tp = f.target ? this.at(f.target) : null, d = tp ? f.pos.distanceTo(tp) : 1e9;
    const look = (k = 9) => { if (tp) f.face = turn(f.face, Math.atan2(tp.x - f.pos.x, tp.z - f.pos.z), k * dt); };
    switch (f.state) {
      case 'sit':
        squat = f.kind === 'brute' ? 0 : 1;
        f.face = turn(f.face, Math.atan2(b.home.x - f.pos.x, b.home.z - f.pos.z), 2 * dt);
        break;
      case 'march': {
        f.target = this.choose(f, b.aim === 'raid' ? 11 : 40);
        if (f.target) { this.set(f, 'circle'); break; }
        if (b.aim === 'raid') {
          const goal = g.store ? g.store.door : g.world.firePos;
          if (this.walk(f, goal, f.s.speed, 2.6, dt)) this.set(f, 'loot');
        } else if (this.walk(f, b.home, 1.6, 2.5, dt)) { f.state = 'sit'; b.awake = b.foes.some((o) => o.up && o.state !== 'sit'); }
        break;
      }
      case 'circle': {
        if (!f.target || d > 34) { this.set(f, 'march'); break; }
        guard = f.kind === 'fighter' ? 1 : 0.4;
        look();
        if (f.kind === 'thrower') {
          // Room to throw, and a clear line.
          if (d < 7) { this.back(f, tp!, 3.1, dt); if (d < 2.2 && f.cool <= 0) { this.set(f, 'wind'); break; } }
          else if (d > 16 || !g.world.nav.clearLine(f.pos.x, f.pos.z, tp!.x, tp!.z)) this.walk(f, tp!, f.s.speed, 9, dt);
          if (d > 5 && d < 18 && f.cool <= 0) this.set(f, 'wind');
          break;
        }
        // Round you, each a little further on, until it is his turn.
        const mine = b.foes.filter((o) => o.up && o.target === f.target && o.kind !== 'thrower'), i = mine.indexOf(f);
        const a = Math.atan2(f.pos.z - tp!.z, f.pos.x - tp!.x) + f.side * (0.35 + 0.12 * i), r = 4.2 + (i % 2) * 0.9;
        const p = new THREE.Vector3(tp!.x + Math.cos(a) * r, 0, tp!.z + Math.sin(a) * r);
        if (d > 8) this.walk(f, tp!, f.s.speed, 5, dt);
        else if (!g.world.nav.open(p.x, p.z)) f.side = -f.side;
        else { this.walk(f, p, 2.1, 0.25, dt, false); look(); }
        if (f.target !== 'you' && f.cool <= 0 && d < 9) this.set(f, 'close');
        if (f.t > 2.5 && f.target !== 'you' && f.pos.distanceTo(g.ppos) < 5 && this.standing('you')) f.target = 'you';
        break;
      }
      case 'close':
        if (!f.target || f.t > 4) { this.set(f, 'circle'); f.cool = 0.6; break; }
        guard = f.kind === 'fighter' ? 1 : 0.2;
        if (this.walk(f, tp!, f.s.speed * 1.08, f.s.reach * 0.8, dt)) { this.set(f, 'wind'); f.combo = f.kind === 'fighter' && Math.random() < 0.45 ? 1 : 0; g.sound.play('gasp', { at: f.pos, carry: 6, vol: 0.5, rate: f.kind === 'brute' ? 0.6 : 0.85 }); }
        break;
      case 'wind': {
        const far = f.kind === 'thrower' && d > 3.2, W = f.landed ? f.s.wind : f.s.wind;
        const k = f.t / W;
        if (far) throwP = Math.min(1, k * 0.55); else swingP = Math.min(1, k * 0.5);
        heavy = f.kind === 'brute' ? 1 : 0;
        if (k < 0.75) look(f.kind === 'brute' ? 7 : 10); // committed at the last: this is when to move
        if (k < 1) { if (f.kind === 'brute' && k > 0.7 && d > 1.6) { const s = 5 * dt; f.pos.x += Math.sin(f.face) * s; f.pos.z += Math.cos(f.face) * s; f.moving = true; f.gait = 3; } break; }
        if (!f.landed) {
          f.landed = true;
          if (far) this.throwDart(f, tp);
          else {
            g.sound.play('whoosh', { at: f.pos, carry: 7, vol: 0.8, rate: f.kind === 'brute' ? 0.65 : 0.95 });
            const facing = tp ? Math.cos(Math.atan2(tp.x - f.pos.x, tp.z - f.pos.z) - f.face) : 0;
            if (f.target && d < f.s.reach && facing > 0.45) this.hit(f, f.target);
          }
        }
        const after = (f.t - W) / 0.28;
        if (far) throwP = 0.55 + 0.45 * Math.min(1, after); else swingP = 0.5 + 0.5 * Math.min(1, after);
        if (after < 1) break;
        if (f.combo > 0 && d < 3.4) { const c = f.combo - 1; this.set(f, 'wind'); f.combo = c; f.t = f.s.wind * 0.45; break; }
        this.set(f, 'recover');
        break;
      }
      case 'recover':
        // Off balance: what a brute leaves you after he misses.
        look(3);
        if (f.t > f.s.rest) { this.set(f, f.target ? 'circle' : 'march'); f.cool = (0.5 + Math.random() * 1.4) * h.pause + (f.kind === 'thrower' ? 1.2 : 0.2); }
        break;
      case 'reel':
        f.flinch = Math.max(f.flinch, 0.6);
        if (f.t > 0.75) { this.set(f, 'circle'); f.cool = 0.5; }
        break;
      case 'loot':
        if ((f.target = this.choose(f, 3.5))) { this.set(f, 'circle'); break; }
        if (f.t > 2.6) this.take(b, f);
        break;
      case 'flee': {
        const a = Math.atan2(f.pos.z - g.ppos.z, f.pos.x - g.ppos.x), out = new THREE.Vector3(f.pos.x + Math.cos(a) * 14, 0, f.pos.z + Math.sin(a) * 14);
        fear = 0.25;
        this.walk(f, b.aim === 'raid' ? b.home : out, 5.6, 2, dt);
        if (f.t > 24 || (f.t > 5 && f.pos.distanceTo(g.ppos) > 55)) { this.drop(f); f.state = 'down'; f.t = 61; return; }
        break;
      }
      case 'down':
        pitch = -smoothstep(0, 0.7, f.t) * (Math.PI / 2) * 0.96;
        lift = smoothstep(0, 0.7, f.t) * 0.16;
        break;
    }
    if (f.state !== 'down') g.world.resolve(f.pos, 0.38);
    f.pos.y = heightAt(f.pos.x, f.pos.z);
    f.guard += (guard - f.guard) * (1 - Math.exp(-dt * 8));
    const root = f.rig.root;
    root.visible = true;
    root.rotation.order = 'YXZ';
    root.position.set(f.pos.x, f.pos.y + lift, f.pos.z);
    root.rotation.set(pitch, f.face, 0);
    if (f.state === 'down' && f.t > 1.5) return;
    M.animateHuman(f.rig, f.walkT, f.moving ? 1 : 0, dt, 0, {
      run: f.gait > 3.6 ? 1 : 0, guard: f.kind === 'fighter' && g.epoch >= 4 ? f.guard : 0, fear, squat, hit: f.state === 'down' ? 0 : f.flinch, swingP, throwP, heavy, crouch: f.state === 'circle' || f.state === 'close' ? 0.18 : 0,
      mood: f.state === 'down' ? undefined : 'angry', lookAt: f.target === 'you' ? null : undefined,
    });
  }

  private back(f: Foe, from: THREE.Vector3, sp: number, dt: number): void {
    const dx = f.pos.x - from.x, dz = f.pos.z - from.z, d = Math.hypot(dx, dz) || 1;
    f.pos.x += (dx / d) * sp * dt; f.pos.z += (dz / d) * sp * dt;
    f.walkT -= dt * sp * 1.8; f.moving = true; f.gait = sp;
  }

  private cause(f: Foe): string {
    return f.kind === 'brute' ? 'A man twice your weight broke you with one blow' : f.kind === 'thrower' ? 'A thrown spear found you' : `You were cut down by ${WHO[this.g.epoch]}`;
  }

  private hit(f: Foe, t: Target): void {
    const g = this.g;
    if (t === 'you') {
      const was = g.hp;
      if (!g.hurt(f.s.dmg * (f.kind === 'brute' && g.guarding ? 2.2 : 1), this.cause(f), f.pos)) return;
      if (f.kind === 'brute' && g.hp < was - 10) g.knock(new THREE.Vector3(Math.sin(f.face), 0, Math.cos(f.face)), 11);
      return;
    }
    t.hp -= f.s.dmg * 0.9;
    t.flinch = 1;
    for (let i = 0; i < 6; i++) g.spark(t.pos.clone().setY(t.pos.y + 1), 0x8a1f1c, 1);
    g.sound.play('hit', { at: t.pos, carry: 6, vol: 0.7 });
    if (t.hp > 0) return;
    t.task = 'down'; t.timer = 0; t.phase = 0;
    g.ui.toast(`<b>${t.name} is down!</b>`);
  }

  private throwDart(f: Foe, tp: THREE.Vector3 | null): void {
    if (!tp) return;
    const g = this.g, from = f.pos.clone().setY(f.pos.y + 1.6), aim = tp.clone().setY(tp.y + 1.05);
    const obj = M.makeItem('spear');
    obj.children.forEach((c) => (c.position.y -= 0.8));
    obj.position.copy(from);
    g.outdoor.add(obj);
    const d = from.distanceTo(aim), T = d / 17, vel = aim.sub(from).divideScalar(T);
    vel.y += 0.5 * 9 * T;
    this.darts.push({ obj, pos: from, vel, dmg: f.s.dmg, life: 4 });
    g.sound.play('whoosh', { at: f.pos, carry: 10, vol: 0.9, rate: 1.1 });
  }

  private updateDarts(dt: number): void {
    const g = this.g, up = new THREE.Vector3(0, 1, 0);
    for (let i = this.darts.length - 1; i >= 0; i--) {
      const s = this.darts[i];
      const gone = () => { s.obj.removeFromParent(); this.darts.splice(i, 1); };
      if ((s.life -= dt) <= 0) { gone(); continue; }
      if (s.vel.lengthSq() < 0.01) continue; // standing in the ground
      const was = s.pos.clone();
      s.vel.y -= 9 * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.obj.position.copy(s.pos);
      s.obj.quaternion.setFromUnitVectors(up, s.vel.clone().normalize());
      const through = (p: THREE.Vector3) => {
        const ab = s.pos.clone().sub(was), c = p.clone().setY(p.y + 1), t = Math.max(0, Math.min(1, c.clone().sub(was).dot(ab) / Math.max(1e-6, ab.lengthSq())));
        return was.clone().addScaledVector(ab, t).distanceTo(c) < 0.6;
      };
      if (!g.dead && !g.interior && through(g.ppos) && g.hurt(s.dmg, 'A thrown spear found you', s.pos.clone().addScaledVector(s.vel, -0.2))) { gone(); continue; }
      if (g.turned && through(g.ppos)) { g.turned = false; s.vel.multiplyScalar(-0.2).setY(3.5); continue; } // knocked out of the air
      const n = g.npcs.find((o) => o.task === 'defend' && through(o.pos));
      if (n) { n.hp -= s.dmg; n.flinch = 1; if (n.hp <= 0) { n.task = 'down'; n.timer = 0; } gone(); continue; }
      if (s.pos.y < heightAt(s.pos.x, s.pos.z) + 0.35) { s.vel.set(0, 0, 0); s.life = 12; g.sound.play('spearLand', { at: s.pos, carry: 8 }); }
    }
  }

  /** Nobody stands inside anybody. */
  private spread(): void {
    const all = this.live();
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i].pos, b = all[j].pos, dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.85 || d < 1e-4) continue;
      const p = Math.min(0.04, (0.85 - d) / 2) / d;
      a.x -= dx * p; a.z -= dz * p; b.x += dx * p; b.z += dz * p;
    }
    const y = this.g.ppos;
    for (const f of all) {
      const dx = f.pos.x - y.x, dz = f.pos.z - y.z, d = Math.hypot(dx, dz);
      if (d < 0.8 && d > 1e-4) { f.pos.x += (dx / d) * (0.8 - d); f.pos.z += (dz / d) * (0.8 - d); }
    }
  }

  /* ------------------------------------------------------------ what you do to them */

  ahead(inFront: (p: THREE.Vector3, reach: number) => boolean, reach = 2.6): Foe | undefined {
    return this.live().filter((f) => inFront(f.pos, reach)).sort((a, b) => a.pos.distanceTo(this.g.ppos) - b.pos.distanceTo(this.g.ppos))[0];
  }

  strike(inFront: (p: THREE.Vector3, reach: number) => boolean, dmg: number, heavy: boolean): boolean {
    const f = this.ahead(inFront);
    if (!f) return false;
    this.wound(f, dmg, this.g.ppos, 'you', heavy);
    return true;
  }

  /** A thrown spear passing close. */
  speared(dist: (q: THREE.Vector3) => number, dmg = 60, heavy = true): Foe | undefined {
    const f = this.live().find((o) => dist(o.pos.clone().setY(o.pos.y + 1)) < 0.55);
    if (f) this.wound(f, f.state === 'sit' && heavy ? 140 : dmg, this.g.ppos, 'you', heavy);
    return f;
  }

  /** You turned his blow aside: off balance, and open, for a good second. */
  parried(who: (p: THREE.Vector3) => boolean): void {
    const f = this.live().find((o) => who(o.pos));
    if (!f || f.kind === 'thrower' && f.state !== 'wind') return;
    this.set(f, 'reel');
    f.t = -0.6;
    f.combo = 0;
    f.landed = true;
    f.flinch = 1;
    f.shove.copy(f.pos).sub(this.g.ppos).setY(0).normalize().multiplyScalar(f.kind === 'brute' ? 3 : 6);
  }

  /** The stun bolt (src/powers.ts): he drops where he stands. */
  bolt(f: Foe): void { this.wound(f, 999, this.g.ppos, 'you', true); }

  private wound(f: Foe, dmg: number, from: THREE.Vector3, by: 'you' | Npc, heavy: boolean): void {
    const g = this.g, b = this.bands.find((o) => o.foes.includes(f))!;
    const caught = f.state === 'sit' || f.state === 'recover' || f.state === 'reel' || f.state === 'flee';
    if (f.state === 'sit') dmg *= 1.8; // never saw you
    if (!b.awake) this.wake(b);
    // A fighter who sees it coming gets his weapon in the way. Heavy blows go through, and so does anything when he is open.
    const facing = Math.cos(Math.atan2(from.x - f.pos.x, from.z - f.pos.z) - f.face);
    const blocked = !heavy && !caught && f.kind === 'fighter' && f.state !== 'wind' && facing > 0.3 && Math.random() < 0.55;
    if (blocked) dmg *= 0.15;
    if (f.kind === 'brute' && !caught) dmg *= 0.75;
    if (by === 'you') g.impact(f.pos, 1.15, heavy, blocked ? 'shield' : 'flesh');
    else { g.sound.play(blocked ? 'knock' : 'hit', { at: f.pos, carry: 6, vol: 0.6 }); for (let i = 0; i < 6; i++) g.spark(f.pos.clone().setY(f.pos.y + 1), 0x8a1f1c, 1); }
    f.hp -= dmg;
    if (!blocked) g.sound.play(f.hp > 0 ? 'gasp' : 'hurt', { at: f.pos, carry: 7, vol: 0.7, delay: 0.05, rate: f.kind === 'brute' ? 0.62 : 0.85 });
    const away = f.pos.clone().sub(from).setY(0).normalize();
    f.target = by;
    if (f.hp <= 0) {
      f.shove.copy(away).multiplyScalar(8);
      this.set(f, 'down');
      M.setHeld(f.rig, null);
      if (by === 'you') g.addMight(2);
      return;
    }
    if (blocked) { f.shove.copy(away).multiplyScalar(2.5); if (f.state === 'circle') f.cool = Math.min(f.cool, 0.25); return; } // and comes back at you
    f.flinch = 1;
    // A brute only stops for a heavy one, or if he is already off balance.
    if (f.kind === 'brute' && !heavy && !caught) return;
    f.shove.copy(away).multiplyScalar(heavy ? 11 : 5);
    if (f.state !== 'flee') this.set(f, 'reel');
    if (!heavy) f.t = 0.35;
  }

  /* ------------------------------------------------------------ your own people */

  /** Someone holding their ground beside you (Game.updateNpc). */
  defender(n: Npc, dt: number, go: (t: THREE.Vector3, sp: number, reach: number) => boolean): { guard: number; jabP?: number } {
    const g = this.g;
    if (!this.raid && !this.live().some((f) => f.pos.distanceTo(n.pos) < 25 && f.state !== 'flee')) {
      n.task = 'wander'; n.target = null; n.wait = 1; g.setNpcHeld(n, g.roleItem(n.role));
      return { guard: 0 };
    }
    n.timer -= dt;
    // One each, as far as they go round; the one fighting you counts as taken.
    const mates = g.npcs.filter((o) => o.task === 'defend'), me = mates.indexOf(n);
    const left = (f: Foe) => f.pos.distanceTo(n.pos) + (f.target && f.target !== n ? 6 : 0) + (mates.some((o) => o !== n && o.pos.distanceTo(f.pos) < 2.6) ? 5 : 0);
    const foe = this.live().filter((f) => f.state !== 'flee').sort((a, b) => left(a) - left(b))[0];
    // Room to swing: not on top of each other, and not on top of you.
    for (const o of [g.ppos, ...mates.filter((m) => m !== n).map((m) => m.pos)]) {
      const dx = n.pos.x - o.x, dz = n.pos.z - o.z, q = Math.hypot(dx, dz);
      if (q < 1.7 && q > 1e-3) { const k = (Math.min(1, (1.7 - q) * 2) * 2.2 * dt) / q; n.pos.x += dx * k; n.pos.z += dz * k; }
    }
    const d = foe ? foe.pos.distanceTo(n.pos) : 1e9;
    if (n.phase > 0) {
      const was = n.phase;
      n.phase += dt / JAB;
      if (n.phase >= 0.45 && was < 0.45 && foe && d < 2.7) this.wound(foe, 26, n.pos, n, false);
      if (n.phase >= 1) { n.phase = 0; n.timer = 0.9 + Math.random() * 0.9; }
      return { guard: 0.5, jabP: n.phase > 0 ? n.phase : undefined };
    }
    if (foe && d < 14) {
      n.face = turn(n.face, Math.atan2(foe.pos.x - n.pos.x, foe.pos.z - n.pos.z), 8 * dt);
      if (d < 2.4) { if (n.timer <= 0) n.phase = 0.001; } else go(foe.pos, 4.4, 2.1);
      return { guard: 0.5 };
    }
    // Nobody in reach: between them and the fire, near you.
    const post = g.ppos.distanceTo(g.world.firePos) < 22 ? g.ppos : g.world.firePos;
    // Either side of you, a little ahead of the fire.
    const a = (me / Math.max(1, mates.length)) * TAU;
    go(new THREE.Vector3(post.x + Math.cos(a) * 3.2, 0, post.z + Math.sin(a) * 3.2), 4, 0.8);
    return { guard: 0 };
  }
}
