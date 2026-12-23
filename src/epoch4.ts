/**
 * Epoch IV, The Sea Raiders (c. 1177 BCE): what is new in it, kept out of game.ts.
 *
 * `Siege` owns the broken city wall (a real barrier now, with two ways through: the meadow gate and the breach), the
 * bloomery, the raiders and their ships, and the soldiers' side of the fight. Game calls into it from its own update,
 * attack, interaction and NPC code; everything else about the epoch (lessons, dialogue, saves) runs on Game's systems.
 *
 * The raid: three ships cross the lake after dark and land one after another. Raiders run for the breach. Trained
 * soldiers hold a line across it: shoulder to shoulder their shields turn most blows, and their nerve holds while you
 * are near. Anyone who gets past makes for the storehouse, fills a sack and runs for the ships. Losing grain, or the
 * line, never ends the run; only your own death does.
 *
 * One raider carries fire for the house of tablets: that, and everything around the raid, is in city4.ts (`city`).
 */
import * as THREE from 'three';
import * as M from './models';
import { heightAt, smoothstep, compass, ARC, LAKE, WATER_Y } from './noise';
import { here } from './place';
import { Ground, Route } from './routes';
import { City4, HOUSE, REF, TRUST_SIGNS } from './city4';
import { slide } from './fight';
import { hard } from './foes';
import type { Cand, Game, Interaction, Npc } from './game';

const TAU = Math.PI * 2;
export const WALL_R = 58;
/** Half the width of the hole in the wall you can walk through, metres. */
const GAP = 3;
const WALL_HALF = 0.6;
export const TRUST_FORGE = 30;
export const TRUST_SHIELD = 35;
/** Soldiers needed before the raid comes. */
export const MIN_SOLDIERS = 2;
export const MAX_SOLDIERS = 5;
const SACK = 4; // grain in one raider's sack
const JAB_T = 0.6;
const SWING_T = 1.1; // a raider's whole swing; the blow lands at 0.62 of it

/** Epoch IV's people: a city now, old in bronze and short of it. */
export const TRIBE4: [string, number, number, number, boolean][] = [
  ['Tali', 0xb07a52, 0xa88a5e, 0x1e1712, false],
  ['Keret', 0x9c6a45, 0xb8a078, 0x2a1e16, true],
  ['Milka', 0xc48a5e, 0x8c5034, 0x3a2618, false],
  ['Yarim', 0xa67248, 0x7a6a50, 0x1e1712, true],
  ['Sheru', 0xb98557, 0xc0a878, 0x2a1e16, false],
  ['Abdi', 0xc79568, 0x6a5a48, 0x3a2618, true],
  ['Puah', 0xb07a52, 0x9c6a4a, 0x2a1e16, false],
  ['Zimri', 0x9c6a45, 0x8a7a5a, 0x1e1712, true],
  ['Danel', 0xa67248, 0xa8784e, 0x2a1e16, true],
  ['Nuri', 0xc48a5e, 0xb0905e, 0x4a3020, false],
  ['Ilish', 0xb98557, 0x74543a, 0x1e1712, true],
];

export function line4(g: Game, n: Npc, pick: (a: string[]) => string): string {
  const asc = g.path === 'ascendant', siege = g.siege!;
  if (siege.alarm) return pick(['"They are at the wall!"', '"Stay with us. Don\'t go anywhere."']);
  if (n.role === 'soldier') {
    return g.raided
      ? pick(['"My arm still shakes. But I didn\'t step back."', '"Their shields were good. Ours were closer together."', `${n.name} is working a dent out of the rim of their shield.`])
      : pick(['"Shield on the left. Cover the one beside you. I say it in my sleep."', '"I was never in a fight before. Will it be like the practice?"', '"I watch the water every night. Nothing yet."']);
  }
  if (n.role === 'ironsmith') return pick(['"Tin comes from the end of the world. This comes from a ditch. A ditch!"', '"It never melts. You beat the dirt out of it until only iron is left."', `${n.name} holds a grey blade up to the light and grins.`]);
  if (siege.city.burning()) return pick(['"Water! Bring the jars! What are you standing there for?"', '"My grandfather\'s fields are written down in there. Everyone\'s are."']);
  if (n.name === 'Kerowo' || n.name === 'Aleka') return pick(['"The bread is different here. I am not complaining."', '"I keep waking up and listening for it. Then I hear your dogs instead."', '"Where I come from this would be called a village." A pause. "It is standing, though."']);
  if (n.role === 'scribe' && g.letters) return pick(['"Twenty-two. I spent twelve years learning six hundred."', '"The baker wrote me a note. <i>The baker.</i> It says I owe her for nine loaves."']);
  if (n.role === 'scribe' && g.house === HOUSE.raked) return pick(['"Stone. All of it, stone. I dropped one to see. It broke my toe."']);
  if (n.role === 'farmer' && g.well === 3) return pick(['"Forty buckets a morning, and the barley stands up straight. Let it not rain."']);
  if (g.refugees === REF.in && Math.random() < 0.3) return pick(['"They eat like people who are not sure about tomorrow. So do we, I suppose."', '"Six more, in a drought. I hope you can count."']);
  if (g.refugees === REF.away && Math.random() < 0.3) return pick(['"One of them was the size of my youngest."']);
  if (g.raided) return pick(['"I heard them shouting in a language I didn\'t know. I have never been so afraid."', '"They looked hungry. Did you see? They were as hungry as we are."', `${n.name} is carrying bricks toward the gap in the wall.`]);
  if (n.role === 'smith') return pick(['"No tin since the spring. Copper alone is too soft. I can\'t make a blade that holds."', '"The tin ships stopped. Nobody knows why. Maybe there is nobody left to send them."']);
  if (n.role === 'farmer') return pick(['"Third year without proper rain. The outer fields are dust."', '"I sow, and the wind takes it."']);
  if (n.role === 'scribe') return pick(['"The king across the water wrote to ask us for grain. I answered. No ship has come to collect the letter."', '"A trader told me the palace at the coast is ash. They kept tablets there too."']);
  if (n.role === 'builder') return pick(['"The earth shook and the wall opened like a loaf. I need a season to close it. Have we got a season?"', '"There is mud, there is straw, there is no water to mix them."']);
  const common = [
    '"At night there are fires along the coast. More every night."', '"The wall came down on the sea side when the ground shook. Anyone could walk in."',
    '"My cousin\'s town stopped answering messages."', `${n.name} keeps glancing toward the gap in the wall.`,
  ];
  return pick(asc
    ? [...common, `${n.name} touches your sleeve. "You gave us fire and grain. Give us a wall that stands."`]
    : [...common, '"You walked here? From outside? And nobody robbed you?"', '"There is red muck in the marsh by the shore. It stains everything. Useless stuff."']);
}

export function objectives4(g: Game): { id: string; text: string; done: boolean }[] {
  const i = g.inv, wand = g.path === 'wanderer', s = g.siege!;
  const soldiers = s.soldiers().length;
  const smith = g.has('ironsmith');
  return [
    { id: 'meet', text: wand ? 'Walk in through the broken wall and speak with someone' : 'Walk in through the broken wall and let them see you', done: g.met },
    { id: 'bloomery', text: `The tin has stopped, so there is no more bronze. Build a bloomery on the stone ring by the kiln: 2 clay (rocks, ${compass(g.world.flintArea)}) + 2 sticks (${Math.min(i.clay, 2)}/2, ${Math.min(i.stick, 2)}/2)`, done: g.bloomBuilt },
    { id: 'bogiron', text: `Dig the rust-red bog ore out of the marsh by the shore, SW through the breach (${Math.min(i.bogiron, 2)}/2)`, done: g.bloomed || i.bogiron >= 2 },
    { id: 'bloom', text: `Smelt it in the bloomery: 2 bog ore + 2 sticks (${Math.min(i.bogiron, 2)}/2, ${Math.min(i.stick, 2)}/2)`, done: g.bloomed },
    { id: 'ironsmith', text: `Teach someone to make iron (${wand ? `Trust ${TRUST_FORGE}; ` : ''}2 more bog ore + 2 sticks)`, done: smith },
    { id: 'arm', text: 'Have the ironsmith beat your bloom into a sword at the bloomery', done: g.armed },
    { id: 'soldiers', text: `Drill ${MIN_SOLDIERS} people in the shield wall (${wand ? `Trust ${TRUST_SHIELD}; ` : ''}2 sticks each) (${Math.min(soldiers, MIN_SOLDIERS)}/${MIN_SOLDIERS})`, done: soldiers >= MIN_SOLDIERS || g.raided },
    { id: 'raid', text: s.alarm ? `Hold the breach! Raiders left: ${s.left()}${g.command === 1 ? `. Orders: 1 hold · 2 advance · 3 fall back · 4 form on me (now: ${ORDER_NAME[s.order]})` : ''}` : 'Keep watch at the breach. They will come after dark', done: g.raided },
    ...(s.city.site ? [{
      id: 'archive', done: g.raided && (g.fired || g.house === HOUSE.saved || g.house === HOUSE.raked),
      text: g.house === HOUSE.burning ? 'The house of tablets is burning: put it out, or let it burn'
        : g.house === HOUSE.ash ? 'Rake through the ashes of the house of tablets'
          : `The house of tablets is full of soft clay: bake it hard (3 sticks) (${Math.min(i.stick, 3)}/3)`,
    }] : []),
    { id: 'feast', text: 'Call the town to the hearth and count who is left', done: g.feasted },
  ];
}

export function legacy4(g: Game): { id: string; text: string; done: boolean }[] {
  const soldiers = g.siege!.soldiers().length;
  const home = objectives4(g).find((o) => o.id === 'archive'), scribe = g.has('scribe');
  return [
    ...(home && !home.done ? [home] : []),
    ...(g.refugees === REF.waiting ? [{ id: 'refugees', text: 'There are people sitting on the ground outside the breach. Go and speak to them', done: false }] : []),
    { id: 'well4', text: g.well === 2 ? `Line the well before it falls in: 3 sticks + 2 clay (${Math.min(g.inv.stick, 3)}/3, ${Math.min(g.inv.clay, 2)}/2)` : 'Dig a deep well where the ground is still green, by the hearth (digging stick)', done: g.well === 3 },
    ...(scribe ? [{ id: 'signs', text: g.letters ? `Let the letters spread (${Math.min(g.letters, 5)}/5 can read)` : `Teach the scribe a script of twenty-two signs (${g.path === 'wanderer' ? `Trust ${TRUST_SIGNS}; ` : ''}1 clay)`, done: g.letters >= 5 }] : []),
    { id: 'soldiers4', text: `Keep a standing guard (${Math.min(soldiers, 4)}/4 soldiers)`, done: soldiers >= 4 },
    { id: 'heads', text: `Iron spearheads for the guard, forged at the bloomery (${Math.min(g.ironheads, 4)}/4)`, done: g.ironheads >= 4 },
    { id: 'store4', text: `Grain against the drought (${Math.min(g.granary, 20)}/20)`, done: g.granary >= 20 },
    { id: 'fed4', text: `Keep the city fed (${Math.round(g.food)}/70)`, done: g.food >= 70 },
  ];
}

/** What the line has been told to do (keys 1-4), once you command it. */
export type Order = 'hold' | 'advance' | 'back' | 'me';
const ORDER_NAME: Record<Order, string> = { hold: 'hold', advance: 'advance', back: 'fall back', me: 'form on me' };

type RState = 'ship' | 'hop' | 'run' | 'fight' | 'loot' | 'flee' | 'down';
export interface Raider {
  rig: M.HumanRig; pos: THREE.Vector3; face: number; walkT: number; hp: number; state: RState; ship: number;
  /** Seconds in this state, and until the next swing may start. */
  t: number; cool: number;
  /** Progress through a swing, seconds (0: not swinging); `landed` once the blow has been dealt. */
  swing: number; landed: boolean;
  flinch: number; guard: number; gait: number; moving: boolean;
  /** Seen a way past the line and taking it. */
  slip: boolean;
  sack: number;
  foe: Npc | 'you' | null; think: number;
  from: THREE.Vector3; to: THREE.Vector3;
  /** Getting round something in the way: seconds left, which side, and the last place progress was checked. */
  side: number; sideDir: number; last: THREE.Vector3; lastT: number;
  torch: boolean;
  /** Sent to burn the house of tablets, not to fight or steal. */
  arson: boolean;
  /** For the one with the torch: the closest he has come to the house of tablets, seconds since he last got closer, and seconds since anyone struck him. */
  near: number; nearT: number; struck: number;
  /** `flinch`, eased in over a few frames for the pose. */
  recoil: number;
  /** What is left of a blow that knocked them back, and seconds before they can do anything about it. */
  shove: THREE.Vector3; stun: number;
}
interface Ship { obj: THREE.Object3D; from: THREE.Vector3; to: THREE.Vector3; dir: THREE.Vector3; t0: number; landed: boolean; leaving: number }

/** Epoch V: the same fight on open ground, with no ships in it and nothing to steal (`Siege.sally`). */
export interface Field {
  /** Where the line stands, and the gate behind it; out toward the enemy, and along the line; where they wait, and where they run to. */
  line: THREE.Vector3; gate: THREE.Vector3; out: THREE.Vector3; along: THREE.Vector3; camp: THREE.Vector3; away: THREE.Vector3;
  done: (won: boolean, down: Npc[], routed: number) => void;
}

export class Siege {
  field: Field | null = null;
  /** Middle of the hole in the wall, and unit vectors out of the city and along the wall. */
  breach = new THREE.Vector3();
  out = new THREE.Vector3();
  along = new THREE.Vector3();
  gate = new THREE.Vector3();
  private bins = new Uint8Array(1440);
  site = new THREE.Vector3();
  private bloomery!: THREE.Group;
  private siteRing = new THREE.Group();
  private braziers: THREE.Group[] = [];
  private light = new THREE.PointLight(0xffa860, 0, 46, 1.3);
  alarm = false;
  t = 0;
  raiders: Raider[] = [];
  ships: Ship[] = [];
  private total = 0;
  private downed = 0;
  private routed = false;
  private broke = false;
  private calm = 0;
  /** How the raid ended, for the hearth and the summary. */
  stats = { killed: 0, wounded: 0, lost: 0 };

  order: Order = 'hold';
  city: City4;
  /** The torn wall: its missing bricks, and the pieces put round the gap. */
  private bricks: { i: number; m: THREE.Matrix4[] }[] = [];
  private torn: THREE.Object3D[] = [];

  constructor(private g: Game) { this.city = new City4(g, this); }

  soldiers(): Npc[] { return this.g.npcs.filter((n) => n.role === 'soldier'); }
  ready(): boolean { return this.g.armed && this.soldiers().length >= MIN_SOLDIERS && !this.g.raided; }
  left(): number { return this.raiders.filter((r) => r.state !== 'down').length; }

  /* ------------------------------------------------------------ the place */

  /** Break the wall on the lake side, set the watch-fires and the ring where the bloomery goes. Behind a fade: it adds a light. */
  setup(): void {
    const g = this.g, w = g.world, f = w.firePos;
    if (!g.cityWall) g.buildCityWall(WALL_R, 1.7); // nobody learned to build: a low bank of mud, thrown up in a hurry
    const wall = g.cityWall!;
    const tall = wall.height > 2.5;
    // The clearest line out to the lake, so nobody has to fight in a thicket. Where it is the harbour gate, a street has to run in from it.
    const aim = Math.atan2(LAKE.z - f.z, LAKE.x - f.x);
    let best = aim, score = -1;
    const was = g.recall('breach');
    if (was) best = Math.atan2(was.z - f.z, was.x - f.x);
    else for (let i = 0; i <= 40; i++) {
      const a = aim + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.02;
      let s = 0;
      for (let r = WALL_R - (here.bySea ? 16 : 8); r <= WALL_R + 12; r += 2) if (w.isClear(f.x + Math.cos(a) * r, f.z + Math.sin(a) * r, 2.4)) s++;
      if (s > score) { score = s; best = a; }
    }
    const at = (a: number, r: number) => { const x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r; return new THREE.Vector3(x, heightAt(x, z), z); };
    this.breach.copy(at(best, WALL_R));
    if (here.bySea) for (let r = WALL_R - 18; r <= WALL_R + 14; r += 4) { const p = at(best, r); w.addSoft(p.x, p.z, 2.6); } // and nobody builds in it later
    g.log('breach', this.breach.x, this.breach.z);
    this.out.set(Math.cos(best), 0, Math.sin(best));
    this.along.set(-Math.sin(best), 0, Math.cos(best));
    this.gate.copy(at(Math.atan2(w.meadow.z - f.z, w.meadow.x - f.x), WALL_R));

    w.cityWall = (x, z, r) => this.brick(x, z, r);
    // Knock out the bricks, and note where the wall that is left stands.
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < wall.total; i++) {
      wall.meshes[0].getMatrixAt(i, m);
      p.setFromMatrixPosition(m);
      const off = Math.hypot(p.x - this.breach.x, p.z - this.breach.z);
      if (off < GAP + 2) {
        this.bricks.push({ i, m: wall.meshes.map((im) => { const was = new THREE.Matrix4(); im.getMatrixAt(i, was); im.setMatrixAt(i, none); return was; }) });
        continue;
      }
      const b = this.bin(p.x, p.z);
      for (let k = -4; k <= 4; k++) this.bins[(b + k + this.bins.length) % this.bins.length] = 1;
    }
    for (const im of wall.meshes) { im.count = wall.total; im.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); }
    for (const s of [1, -1]) {
      const end = M.makeWallEnd();
      const c = this.breach.clone().addScaledVector(this.along, s * (GAP + 1.3));
      end.position.set(c.x, heightAt(c.x, c.z) - 0.1, c.z);
      end.rotation.y = Math.atan2(s * this.along.z, -s * this.along.x); // its torn side (+x) toward the gap
      if (!tall) end.scale.y = 0.5;
      g.outdoor.add(end);
      w.statics.add(end);
      this.torn.push(end);
      for (let k = -4; k <= 12; k++) {
        const q = this.breach.clone().addScaledVector(this.along, s * (GAP + k * 0.25 + 1));
        this.bins[this.bin(q.x, q.z)] = 1;
      }
      const ru = M.makeRubble(s > 0 ? 0 : 1);
      const rc = this.breach.clone().addScaledVector(this.along, s * (GAP + 1.6)).addScaledVector(this.out, s > 0 ? 1.7 : 1.5);
      ru.position.set(rc.x, heightAt(rc.x, rc.z) - 0.08, rc.z);
      ru.rotation.y = Math.atan2(this.out.x, this.out.z) + s * 0.4;
      g.outdoor.add(ru);
      w.statics.add(ru);
      this.torn.push(ru);
      w.block(rc.x, rc.z, 0.9);
      const br = M.makeBrazier();
      const bc = this.breach.clone().addScaledVector(this.along, s * (GAP + 0.6)).addScaledVector(this.out, -2.6);
      br.position.set(bc.x, heightAt(bc.x, bc.z), bc.z);
      g.outdoor.add(br);
      w.block(bc.x, bc.z, 0.4);
      this.braziers.push(br);
    }
    const lp = this.breach.clone().addScaledVector(this.out, -2.5);
    this.light.position.set(lp.x, lp.y + 6.5, lp.z);
    g.outdoor.add(this.light);

    // The bloomery's place: a ring of stones beside the copper kiln.
    const k = g.kiln?.pos ?? f;
    // Somewhere with room to stand back and see it: the widest clearing near the kiln, or the best there is.
    const built = g.recall('bloomery');
    let spot: [number, number] | null = built ? [built.x, built.z] : null;
    for (const room of [5.5, 4.5, 3.5, 2.6, 1.8]) {
      for (let r = 4; r < 20 && !spot; r += 1.5) {
        for (let i = 0; i < 16 && !spot; i++) {
          const a = (i / 16) * TAU, x = k.x + Math.cos(a) * r, z = k.z + Math.sin(a) * r;
          if (w.isClear(x, z, room)) spot = [x, z];
        }
      }
    }
    const [x, z] = spot ?? [k.x + 4, k.z + 4];
    g.log('bloomery', x, z);
    this.site.set(x, heightAt(x, z), z);
    w.clearPickups(x, z, 2);
    w.addSoft(x, z, 1.8);
    const rng = g.rng;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU, s = M.makeRock(rng, 0.22);
      const sx = x + Math.cos(a) * 1.05, sz = z + Math.sin(a) * 1.05;
      s.position.set(sx, heightAt(sx, sz) + 0.04, sz);
      this.siteRing.add(s);
    }
    g.outdoor.add(this.siteRing);
    this.bloomery = M.makeBloomery();
    this.bloomery.position.copy(this.site);
    this.bloomery.rotation.y = Math.atan2(f.x - x, f.z - z);
    this.bloomery.visible = false;
    g.outdoor.add(this.bloomery);
    this.city.setup();
  }

  /** The years close the gap: the bricks go back, and nobody remembers where it was. */
  mend(): void {
    const wall = this.g.cityWall!;
    for (const b of this.bricks) wall.meshes.forEach((im, k) => im.setMatrixAt(b.i, b.m[k]));
    for (const im of wall.meshes) im.instanceMatrix.needsUpdate = true;
    for (const o of this.torn) o.visible = false;
    for (const b of this.braziers) b.visible = false;
  }

  /** The raid is history (Epoch V): its watch-fires, broken wall ends and empty stone ring go. The wall stays a wall, and the
   * gap in it a way through: the harbour gate, once there is a harbour. */
  retired = false;
  /** The bricks out of the gap again: there is a harbour outside it. */
  open(): void {
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const b of this.bricks) for (const im of this.g.cityWall!.meshes) { im.setMatrixAt(b.i, none); im.instanceMatrix.needsUpdate = true; }
  }
  retire(): void {
    const w = this.g.world;
    this.retired = true;
    this.open();
    for (const o of [...this.torn, ...this.braziers, this.siteRing]) o.visible = false;
    this.light.intensity = 0;
    if (this.g.bloomBuilt) this.raiseBloomery(false);
    for (const p of w.pickups) if (p.kind === 'bogiron') { p.active = false; p.timer = Infinity; p.obj.visible = false; }
    if (w.parched) { w.setDrought(false); this.g.grass.recolour(); }
    this.city.retire();
  }

  /** Put the built things back after loading a save. */
  restore(): void {
    if (this.g.bloomBuilt) this.raiseBloomery(false);
    if (this.g.armed) this.g.wearShield();
    for (const n of this.soldiers()) this.outfit(n);
    this.city.restore();
  }

  private raiseBloomery(grow = true): void {
    if (this.bloomery.visible) return;
    this.siteRing.visible = false;
    this.bloomery.visible = true;
    this.g.world.block(this.site.x, this.site.z, 0.75);
    if (grow) this.g.grow(this.bloomery);
  }

  outfit(n: Npc): void {
    M.setArmour(n.rig, 'city');
    this.g.setNpcHeld(n, 'ironspear');
  }

  /* ------------------------------------------------------------ the wall as a barrier */

  private bin(x: number, z: number): number {
    const f = this.g.world.firePos, a = Math.atan2(z - f.z, x - f.x);
    return Math.floor((((a % TAU) + TAU) % TAU) / TAU * this.bins.length) % this.bins.length;
  }

  dist(p: THREE.Vector3): number { const f = this.g.world.firePos; return Math.hypot(p.x - f.x, p.z - f.z); }

  /** Keep someone out of the brickwork, on whichever side they are. */
  solid(p: THREE.Vector3, r: number): void {
    const d = this.dist(p), k = WALL_HALF + r;
    if (Math.abs(d - WALL_R) >= k || !this.bins[this.bin(p.x, p.z)]) return;
    const f = this.g.world.firePos, want = d < WALL_R ? WALL_R - k : WALL_R + k;
    p.x = f.x + ((p.x - f.x) * want) / d;
    p.z = f.z + ((p.z - f.z) * want) / d;
  }

  /** Brickwork within `r` of (x, z), for anyone planning a way through the town. */
  private brick(x: number, z: number, r: number): boolean {
    const f = this.g.world.firePos;
    return Math.abs(Math.hypot(x - f.x, z - f.z) - WALL_R) < WALL_HALF + r + 0.1 && this.bins[this.bin(x, z)] === 1;
  }

  /* ------------------------------------------------------------ things to do */

  interactions(cand: Cand): void {
    const g = this.g, inv = g.inv, pos = g.ppos;
    if (this.alarm || this.retired) return;
    this.city.interactions(cand);
    const d = this.site.distanceTo(pos);
    if (d < 3.2) {
      if (!g.bloomBuilt) {
        const ok = inv.clay >= 2 && inv.stick >= 2;
        cand(d - 1.2, 2.6, () => ({
          id: 'bloomery', label: 'Build a bloomery: a tall clay shaft to cook iron out of mud', hold: 3, act: 'mold',
          disabled: ok ? undefined : `needs 2 clay + 2 sticks (${Math.min(inv.clay, 2)}/2, ${Math.min(inv.stick, 2)}/2)`,
          action: () => {
            inv.clay -= 2; inv.stick -= 2;
            g.bloomBuilt = true;
            this.raiseBloomery();
            g.refreshHeld();
            g.ui.toast('You coil the clay up chest-high around a frame of withies and leave an arch at the foot for the air. <b>It is far too small to melt anything. It does not have to.</b>', 'big');
            const smith = g.npcs.find((n) => n.role === 'smith' && n.task === 'wander') ?? g.npcs.find((n) => n.task === 'wander' && n.role === 'none');
            if (smith) g.approach(smith, `${smith.name} walks all the way round it, and then all the way round again. "What can you possibly melt in <i>that</i>?" Nothing, you say. Iron never melts. ${smith.name} looks at you the way people look at someone who has been in the sun too long.`);
          },
        }), 'bloomery');
      } else cand(d - 1.2, 2.6, () => this.forgeInteraction(), 'bloomery');
    }
    if (this.ready() && !g.isNight() && this.breach.distanceTo(pos) < 5) {
      cand(0.5, 1, () => ({
        id: 'watch', label: 'Take your place in the breach and keep watch until dark', hold: 1.2, act: 'orate',
        action: () => g.transition(() => { g.phase = 0.655; }),
      }), 'watch');
    }
  }

  private forgeInteraction(): Interaction {
    const g = this.g, inv = g.inv, smith = g.npcs.find((n) => n.role === 'ironsmith');
    const heads = this.soldiers().length - g.ironheads;
    if (smith && inv.iron > 0 && (!g.armed || heads > 0)) {
      return {
        id: 'bloomery', label: g.armed ? 'Beat a bloom into an iron spearhead for the guard' : `Beat your bloom into a sword, with ${smith.name}`, hold: 2.4, act: 'hammer',
        action: () => {
          inv.iron--;
          for (let i = 0; i < 20; i++) g.spark(this.site, 0xffc060, 1);
          if (g.armed) {
            g.ironheads++;
            g.addMight(3);
            g.ui.toast(`The slag flies off in sparks, and what is left takes an edge. <b>Iron spearheads: ${g.ironheads}.</b> The guard's thrusts bite deeper.`);
          } else {
            g.armed = true;
            g.addMight(6);
            g.wearShield();
            g.ui.toast(`You fold and beat the bloom until it stops spitting slag. It comes out grey and ugly, and it shears straight through ${smith.name}'s bronze knife. <b>An iron sword, and a shield to go with it.</b> <b>Click</b> to strike, or hold the button for a heavy blow; hold <b>R</b> or the right mouse button to raise the shield.`, 'big');
          }
          g.refreshHeld();
        },
      };
    }
    const ok = inv.bogiron >= 2 && inv.stick >= 2;
    return {
      id: 'bloomery', label: g.bloomed ? 'Smelt another bloom of iron' : 'Pack the bloomery with bog ore and charcoal, and work the bellows', hold: 3.2, act: 'pump',
      disabled: ok ? undefined : `needs 2 bog ore (marsh by the shore, SW) + 2 sticks (${Math.min(inv.bogiron, 2)}/2, ${Math.min(inv.stick, 2)}/2)`,
      action: () => {
        inv.bogiron -= 2; inv.stick -= 2; inv.iron++;
        for (let i = 0; i < 24; i++) g.spark(this.site, i % 2 ? 0xff7a2a : 0xffd080, 1);
        if (!g.bloomed) {
          g.bloomed = true;
          g.divergence += g.path === 'wanderer' ? 5 : 8;
          g.ui.toast('You break the arch open and drag out a spongy, glowing lump, half slag. It looks like a mistake. <b>It is iron</b>, and nobody had to sail to the end of the world for it. Now someone else has to learn this.', 'big');
        } else g.ui.toast('<b>+1 iron bloom</b>');
        g.refreshHeld();
      },
    };
  }

  /** Where a soldier spends the day: by the breach, looking out. */
  post(n: Npc): THREE.Vector3 {
    const i = this.soldiers().indexOf(n);
    const p = this.breach.clone().addScaledVector(this.along, (Math.random() - 0.5) * 5 + (i % 2 ? 1 : -1)).addScaledVector(this.out, -2.5 - Math.random() * 5);
    p.y = 0;
    return p;
  }

  /* ------------------------------------------------------------ the raid */

  onNightfall(): boolean {
    const g = this.g;
    if (this.ready()) { this.begin(); return true; }
    if (!g.raided) {
      g.ui.toast(g.day <= 1
        ? 'Night falls. Far off, across the water, <b>there are fires along the coast.</b>'
        : 'Night falls. The fires on the coast are <b>closer than last night.</b>');
      return true;
    }
    return false;
  }

  begin(): void {
    const g = this.g;
    this.alarm = true;
    this.t = this.downed = this.calm = 0;
    this.routed = this.broke = g.lineLost = false;
    this.order = 'hold';
    this.stats = { killed: 0, wounded: 0, lost: 0 };
    g.cancelLesson(true);
    g.closeDialogue();
    // Everyone drops what they are doing (the Game's shelter code then takes them indoors).
    g.hunt = null;
    for (const n of g.npcs) {
      if (['farm', 'tend', 'relight', 'hunt', 'feast', 'approach', 'watch', 'errand'].includes(n.task)) { n.task = 'wander'; n.target = null; n.job = null; g.setNpcHeld(n, g.roleItem(n.role)); }
    }
    for (const n of this.soldiers()) {
      if (n.inside || n.task === 'shelter') g.unshelter(n);
      n.task = 'battle';
      n.target = null;
      n.hp = 100;
      n.nerve = n.drilled === 'clean' ? 120 : 100;
      n.phase = 0; n.timer = 0.4 + Math.random();
    }
    // Three ships; the more soldiers, the more raiders, but never enough to swamp a good line.
    this.total = 6 + 2 * Math.min(3, this.soldiers().length);
    const toCamp = new THREE.Vector3(this.breach.x - LAKE.x, 0, this.breach.z - LAKE.z).normalize();
    const base = Math.atan2(toCamp.z, toCamp.x);
    for (let s = 0; s < 3; s++) {
      const a = base + [0, 0.42, -0.42][s] * ARC;
      const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const c = new THREE.Vector3(LAKE.x, WATER_Y, LAKE.z);
      const to = c.clone().addScaledVector(dir, LAKE.r - 4.4), from = c.clone().addScaledVector(dir, LAKE.r - 44);
      const obj = new THREE.Group();
      obj.add(M.makeShip());
      const lamp = M.makeItem('torch');
      lamp.position.set(0, 1.5, 4.4);
      lamp.rotation.x = -Math.PI / 2;
      obj.add(lamp);
      obj.position.copy(from);
      obj.rotation.y = Math.atan2(dir.x, dir.z);
      g.outdoor.add(obj);
      this.ships.push({ obj, from, to, dir, t0: s * 11, landed: false, leaving: 0 });
      const crew = Math.floor(this.total / 3) + (s < this.total % 3 ? 1 : 0);
      for (let i = 0; i < crew; i++) this.raiders.push(this.makeRaider(s, i));
    }
    this.mapRoutes();
    g.refreshHeld();
    g.ui.toast('<b>Ships off the shore!</b> Black hulls with birds\' heads, rowing without a sound. The shout goes along the wall, and doors slam all over the city. <b>Hold the breach.</b> <b>Click</b> to strike, or hold for a heavy blow no shield stops. Raise your own with <b>R</b> or the right mouse button, spring aside with <b>Space</b>, and stay close to the line: they hold their nerve while you are there.' + (g.command === 1 ? ' <b>They are waiting for your word: 1 hold, 2 advance, 3 fall back, 4 form on me.</b>' : ''), 'big');
  }

  /** Out of the gate at first light, against the men who are burning the farms. Behind a fade: it puts people where they start. */
  sally(f: Field): void {
    const g = this.g;
    this.clearField();
    this.field = f;
    this.alarm = true;
    this.t = this.downed = this.calm = 0;
    this.routed = this.broke = false;
    this.order = 'hold';
    this.stats = { killed: 0, wounded: 0, lost: 0 };
    g.cancelLesson(true);
    g.closeDialogue();
    g.hunt = null;
    const line = this.soldiers().filter((n) => n.task !== 'ill' && n.task !== 'down' && n.task !== 'recover');
    line.forEach((n, i) => {
      if (n.inside || n.task === 'shelter') g.unshelter(n);
      n.task = 'battle';
      n.errand = null; n.job = null; n.target = null; n.work = 0;
      n.hp = 100;
      n.nerve = n.drilled === 'clean' ? 120 : 100;
      n.phase = 0; n.timer = 0.4 + Math.random();
      g.setNpcHeld(n, g.roleItem(n.role));
      this.outfit(n);
      const at = this.place(i, line.length);
      n.pos.set(at.slot.x, 0, at.slot.z);
      g.world.resolve(n.pos, 0.4);
      n.face = at.face;
    });
    this.total = 4 + 2 * Math.min(3, line.length);
    for (let i = 0; i < this.total; i++) {
      const r = this.makeRaider(0, i, true), side = (i - (this.total - 1) / 2) * 1.7;
      r.pos.copy(f.camp).addScaledVector(f.along, side).addScaledVector(f.out, (i % 3) * 2.2);
      g.world.resolve(r.pos, 0.4);
      r.pos.y = heightAt(r.pos.x, r.pos.z);
      r.face = Math.atan2(-f.out.x, -f.out.z);
      r.t = -2.5 - (i % 3) * 0.8;
      this.raiders.push(r);
      this.setState(r, 'run');
      r.t = -2.5 - (i % 3) * 0.8;
    }
    g.refreshHeld();
  }

  private makeRaider(ship: number, i: number, field = false): Raider {
    const g = this.g;
    const pick = (a: number[]) => a[Math.floor(Math.random() * a.length)];
    const rig = M.makeHuman({ skin: pick([0xc08a60, 0xb07a52, 0xa8704a]), fur: field ? 0x7a2420 : pick([0xb59a70, 0x9c5a3a, 0xa8906a]), hair: 0x1e1712, beard: Math.random() < (field ? 0.7 : 0.3), scale: 0.96 + Math.random() * 0.07 });
    M.setArmour(rig, field ? 'laconian' : 'raider');
    const torch = i === 0 && !field, arson = torch && ship === 1 && !!this.city.site && g.house === HOUSE.whole;
    M.setHeld(rig, torch ? 'torch' : field ? 'ironspear' : 'bronzesword');
    g.outdoor.add(rig.root);
    const r: Raider = {
      rig, pos: new THREE.Vector3(), face: 0, walkT: Math.random() * 9, hp: 90 * hard().hp, state: 'ship', ship, t: -i * 0.45, cool: Math.random(), swing: 0, landed: false,
      flinch: 0, guard: 0, gait: 0, moving: false, slip: arson, sack: 0, foe: null, think: Math.random() * 0.4, from: new THREE.Vector3(), to: new THREE.Vector3(),
      side: 0, sideDir: 1, last: new THREE.Vector3(), lastT: 0, torch, arson, near: Infinity, nearT: 0, struck: 1e9, recoil: 0, shove: new THREE.Vector3(), stun: 0,
    };
    rig.root.userData.seat = i;
    return r;
  }

  /** Every frame in Epoch IV. */
  update(dt: number): void {
    const g = this.g;
    this.city.update(dt);
    const dark = g.isNight();
    const now = g.elapsed;
    if (!this.retired) this.braziers.forEach((b, i) => {
      const fl = b.userData.flames as THREE.Group;
      fl.visible = dark;
      fl.scale.set(0.9 + 0.12 * Math.sin(now * 11 + i), 0.9 + 0.2 * Math.sin(now * 15 + i * 2), 0.9 + 0.12 * Math.sin(now * 9 + i));
      if (dark && !g.interior && Math.random() < dt * 4) g.spark(b.position.clone().setY(b.position.y + 1), 0xffa040, 0);
    });
    this.light.intensity += ((dark && !this.retired ? 44 + 4 * Math.sin(now * 13) + 3 * Math.sin(now * 7.3) : 0) - this.light.intensity) * Math.min(1, dt * 4);
    const mouth = this.bloomery.userData.mouth as THREE.Mesh;
    mouth.visible = g.has('ironsmith') || g.working('bloomery');
    if (this.bloomery.visible && mouth.visible && !g.interior && Math.random() < dt * 5) g.spark(this.site.clone().setY(this.site.y + 1.3), 0x77706a, 0);
    if (!this.alarm) {
      // On open ground the fallen are not taken up under your eyes.
      if (this.raiders.length && !dark && !(this.field && g.ppos.distanceTo(this.field.line) < 45)) this.clearField();
      return;
    }
    this.t += dt;
    this.updateShips(dt);
    for (const r of this.raiders) this.updateRaider(r, dt);
    this.spread();
    for (let i = this.raiders.length - 1; i >= 0; i--) {
      const r = this.raiders[i];
      if (r.state === 'flee' && (r.pos.distanceTo(this.landing(r.ship)) < 1.5 || (this.field && (this.dist(r.pos) > WALL_R + 46 || r.t > 30)))) {
        if (r.sack > 0) this.stats.lost += r.sack;
        this.dropRig(r);
        this.raiders.splice(i, 1);
      }
    }
    const ashore = this.raiders.filter((r) => r.state !== 'down' && r.state !== 'ship').length;
    const landed = this.ships.every((s) => s.landed);
    if (!this.routed && landed && !this.raiders.some((r) => r.state === 'ship') && ashore <= Math.max(2, this.total * 0.3)) {
      this.routed = true;
      // With the line broken nobody has beaten them, they have what they came for: the one with the torch still means to use it.
      for (const r of this.raiders) if (r.state !== 'down' && r.state !== 'flee' && !(r.arson && this.broke)) this.setState(r, 'flee');
      if (ashore) g.ui.toast(this.field ? 'A horn, thin and far back. They look round for each other, and there are not enough of them. <b>They are running!</b>' : 'One of them shouts, and the rest turn. <b>They are running for the ships!</b>', 'big');
    }
    if (!this.broke && this.t > 5 && !this.soldiers().some((n) => n.task === 'battle')) {
      this.broke = true;
      if (!this.field) g.lineLost = true;
      g.ui.toast(this.field ? '<b>The line is broken.</b> There is nobody out here but you. <b>Get back through the gate</b>, or stand alone.' : '<b>The line is broken.</b> There is nobody in the breach but you.', 'big');
    }
    if (this.field) {
      // Lost: you are down, or you have left the field to them.
      if (g.dead || (this.broke && !this.routed && this.dist(g.ppos) < WALL_R - 1)) { this.quit(false); return; }
      if (this.left() === 0 && (this.calm += dt) > 2.5) this.quit(true);
      return;
    }
    if (landed && this.left() === 0 && (this.calm += dt) > 2.5) this.finish();
  }

  /** The field is one side's or the other's. */
  private quit(won: boolean): void {
    const g = this.g, f = this.field!, down = this.soldiers().filter((n) => n.task === 'down');
    this.alarm = false;
    for (const n of this.soldiers()) {
      if (n.task === 'down') { n.task = 'recover'; n.timer = 0; n.hp = 40; }
      else if (n.task === 'battle') { n.task = 'wander'; n.target = null; n.wait = 3 + Math.random() * 4; n.phase = 0; }
    }
    // They do not stand about on a field they have won: back to their fires, out of sight.
    if (!won) this.clearField();
    g.refreshHeld();
    f.done(won, down, this.stats.killed);
  }

  /** Where a ship's crew wades ashore. */
  private landing(i: number): THREE.Vector3 {
    if (this.field) return this.field.away;
    const s = this.ships[i];
    const p = new THREE.Vector3(LAKE.x, 0, LAKE.z).addScaledVector(s.dir, LAKE.r + 2.2);
    p.y = heightAt(p.x, p.z);
    return p;
  }

  private updateShips(dt: number): void {
    const g = this.g;
    this.ships.forEach((s, i) => {
      const k = Math.min(1, Math.max(0, (this.t - s.t0) / 9));
      const e = 1 - (1 - k) ** 2;
      if (!s.landed) s.obj.position.lerpVectors(s.from, s.to, e);
      if (k >= 1 && !s.landed) {
        s.landed = true;
        if (i === 0) g.ui.toast('The first keel grinds onto the beach. Feathered helmets come over the side, running.');
      }
      if (s.landed && !s.leaving && !this.raiders.some((r) => r.ship === i && r.state !== 'down')) s.leaving = 0.001;
      if (s.leaving) {
        s.leaving += dt;
        s.obj.position.lerpVectors(s.to, s.from, smoothstep(0, 1, s.leaving / 14));
      }
      s.obj.position.y = WATER_Y + Math.sin(this.t * 1.3 + i * 2) * 0.05 + (s.landed && !s.leaving ? 0.12 : 0);
      s.obj.rotation.z = Math.sin(this.t * 1.1 + i) * 0.03;
    });
  }

  private setState(r: Raider, s: RState): void {
    r.state = s; r.t = 0; r.foe = null; r.swing = 0; r.landed = false; r.side = 0;
    r.lastT = 0; r.last.copy(r.pos);
    if (r.torch && !r.arson && (s === 'fight' || s === 'loot')) { r.torch = false; M.setHeld(r.rig, 'bronzesword'); }
  }

  private toStore?: Route;
  private storeReach = 1.5;
  private toBreach?: Route;
  private toHouse?: Route;
  private toShip: Route[] = [];
  private wp = new THREE.Vector3();

  private lastWay: { x: number; z: number; until: number; route: Route } | null = null;
  /** The way through the streets to within `reach` of `at`, for anybody who has to get there. */
  routeTo(at: THREE.Vector3, reach: number): Route {
    const l = this.lastWay, now = this.g.elapsed;
    if (l && l.x === at.x && l.z === at.z && now < l.until && now > l.until - 21) return l.route;
    const route = new Route(this.streets(), at.x, at.z, reach);
    this.lastWay = { x: at.x, z: at.z, until: now + 20, route };
    return route;
  }

  /** Work out the ways through the streets, as the town stands tonight: to the breach, the storehouse and each ship. */
  private mapRoutes(): void {
    const g = this.g, f = g.world.firePos, land = this.ships.map((_, i) => this.landing(i)), m = this.streets();
    const goal = g.store ? g.store.door : f;
    // A door can be hemmed in by a jar or a neighbour's wall: settle for the nearest ground that can be reached from the breach.
    for (const reach of g.store ? [1.5, 2.5, 3.5, 5] : [4, 6]) {
      this.toStore = new Route(m, goal.x, goal.z, reach);
      this.storeReach = reach + 0.3;
      if (this.toStore.reaches(this.breach)) break;
    }
    const h = this.city.site;
    if (h) this.toHouse = new Route(m, h.front.x, h.front.z, 1.5);
    this.toBreach = new Route(m, this.breach.x, this.breach.z, 1.5);
    this.toShip = land.map((q) => new Route(m, q.x, q.z, 1.5));
  }

  /** Where one can walk, in the city and down to the ships. */
  private streets(): Ground {
    const g = this.g, f = g.world.firePos, land = this.ships.map((_, i) => this.landing(i));
    const xs = [f.x - WALL_R, f.x + WALL_R, ...land.map((p) => p.x)], zs = [f.z - WALL_R, f.z + WALL_R, ...land.map((p) => p.z)];
    const m = new Ground(Math.floor(Math.min(...xs)) - 8, Math.floor(Math.min(...zs)) - 8, Math.max(...xs) + 8, Math.max(...zs) + 8);
    const body = 0.4;
    for (const c of g.world.colliders) m.block(c.x, c.z, c.r + body);
    const fire = g.world.fireCollider;
    if (fire) m.block(fire.x, fire.z, fire.r + body);
    m.block(LAKE.x, LAKE.z, LAKE.r - 1.5);
    const p = new THREE.Vector3();
    for (let c = 0; c < m.solid.length; c++) {
      p.set((c % m.w) + m.x0, 0, Math.floor(c / m.w) + m.z0);
      if (Math.abs(this.dist(p) - WALL_R) < WALL_HALF + body + 0.2 && this.bins[this.bin(p.x, p.z)]) m.solid[c] = 1;
    }
    return m;
  }

  /** Move toward `t`; true once within `reach`. Slides round whatever is in the way. */
  private step(r: Raider, t: THREE.Vector3, sp: number, reach: number, dt: number, route?: Route): boolean {
    if (route && Math.hypot(t.x - r.pos.x, t.z - r.pos.z) < reach) return true;
    const next = route?.next(r.pos, this.wp);
    if (!next) this.g.world.nav.steer(r, r.pos, t, this.wp);
    const way = next ?? (this.wp.distanceToSquared(t) < 0.01 ? t : this.wp);
    let dx = way.x - r.pos.x, dz = way.z - r.pos.z;
    const d = Math.hypot(dx, dz);
    if (way === t && d < reach) return true;
    dx /= d || 1; dz /= d || 1;
    if ((r.lastT += dt) > 0.6) {
      if (r.last.distanceTo(r.pos) < sp * 0.2) { r.side = 0.8; r.sideDir = Math.random() < 0.5 ? -1 : 1; }
      r.last.copy(r.pos); r.lastT = 0;
    }
    if (r.side > 0) { r.side -= dt; const x = dx; dx = dx * 0.25 - dz * r.sideDir; dz = dz * 0.25 + x * r.sideDir; }
    const s = Math.min(d, sp * dt);
    r.pos.x += dx * s; r.pos.z += dz * s;
    r.face = turn(r.face, Math.atan2(dx, dz), 9 * dt);
    r.gait = sp; r.moving = true;
    r.walkT += dt * sp * (sp > 3.6 ? M.RUN_RATE : 1.8);
    return false;
  }

  private foePos(f: Npc | 'you'): THREE.Vector3 { return f === 'you' ? this.g.ppos : f.pos; }
  private foeUp(f: Npc | 'you'): boolean { return f === 'you' ? !this.g.dead && !this.g.interior : f.task === 'battle'; }

  /** Who a raider goes for: whoever is in front of them and not already swarmed. */
  private chooseFoe(r: Raider): Npc | 'you' | null {
    const on = (f: Npc | 'you') => this.raiders.filter((o) => o !== r && o.state === 'fight' && o.foe === f).length;
    let best: Npc | 'you' | null = null, bd = r.arson ? 1.6 : r.slip ? 2.2 : this.field ? 13 : 6;
    const all: (Npc | 'you')[] = [...this.soldiers().filter((n) => n.task === 'battle'), 'you'];
    for (const f of all) {
      if (!this.foeUp(f) || (r.slip && f !== 'you')) continue;
      if (f === 'you' && on(f) >= 2) continue; // two at a time is fair; the rest go for the line, or the grain
      const d = this.foePos(f).distanceTo(r.pos) + on(f) * 1.6;
      if (d < bd) { bd = d; best = f; }
    }
    return best;
  }

  private updateRaider(r: Raider, dt: number): void {
    const g = this.g;
    r.t += dt;
    r.moving = false; r.gait = 0;
    r.flinch = Math.max(r.stun > 0 ? 0.55 : 0, r.flinch - dt * 3);
    r.cool -= dt;
    slide(r.pos, r.shove, dt);
    let guard = 0, act = 0, pitch = 0, lift = 0;
    const ship = this.ships[r.ship];
    r.struck += dt;
    if (r.arson && r.state !== 'ship' && r.state !== 'hop' && r.state !== 'down' && r.state !== 'loot') {
      // A raid lasts the night and the night lasts the raid, so a torch that never gets there would hold the town in the dark for good:
      // when he has come no closer for 25 s (penned in, or held off by somebody who will not finish him), he gives it up and runs.
      const d = r.pos.distanceTo(this.city.site!.front);
      if (d < r.near - 0.5) { r.near = d; r.nearT = 0; }
      else if ((r.nearT += dt) > 25) {
        r.arson = false; r.torch = false; r.sack = 0; M.setHeld(r.rig, 'bronzesword');
        this.setState(r, 'flee');
        g.ui.toast('The one with the torch throws it down in the street and runs for the ships. <b>The house of tablets is safe.</b>');
      }
    }
    switch (r.state) {
      case 'ship': {
        // Standing between the benches, two by two, until the keel touches.
        const seat = r.rig.root.userData.seat as number;
        const local = new THREE.Vector3(seat % 2 ? 0.45 : -0.45, 0.26, 2.4 - Math.floor(seat / 2) * 1.2);
        r.pos.copy(local.applyAxisAngle(new THREE.Vector3(0, 1, 0), ship.obj.rotation.y)).add(ship.obj.position);
        r.face = ship.obj.rotation.y;
        guard = 0.5;
        if (!ship.landed) r.t = -seat * 0.45;
        else if (r.t > 0.3) {
          r.from.copy(r.pos);
          const side = new THREE.Vector3(ship.dir.z, 0, -ship.dir.x).multiplyScalar(seat % 2 ? 1.5 : -1.5);
          r.to.copy(this.landing(r.ship)).add(side);
          r.to.y = heightAt(r.to.x, r.to.z);
          this.setState(r, 'hop');
        }
        break;
      }
      case 'hop': {
        const k = Math.min(1, r.t / 1.1);
        r.pos.lerpVectors(r.from, r.to, k);
        lift = Math.sin(k * Math.PI) * 1.1;
        r.moving = true; r.gait = 4; r.walkT += dt * 8;
        if (k >= 1) this.setState(r, 'run');
        break;
      }
      case 'run': {
        if (this.field && r.t < 0) { guard = 1; break; } // forming up
        if ((r.think -= dt) <= 0) {
          r.think = 0.35;
          r.foe = this.chooseFoe(r);
          if (r.foe) { const f = r.foe; this.setState(r, 'fight'); r.foe = f; break; }
        }
        if (r.t > 40) { this.setState(r, 'flee'); break; } // lost in the streets: give it up
        if (r.arson) {
          if (!r.sack && this.dist(r.pos) < WALL_R - 4) {
            r.sack = -1; // said once
            g.ui.toast('One of them has run straight past the fighting with a torch. He is not looking for grain. <b>He is making for the house of tablets.</b>', 'big');
          }
          if (this.step(r, this.city.site!.front, 4.8, 1.8, dt, this.toHouse)) this.setState(r, 'loot');
          break;
        }
        if (this.field) {
          // At the line, and if there is none left, at you, as far as the gate.
          r.t = Math.min(r.t, 1);
          this.step(r, this.lineSize() ? this.field.line : g.ppos, 3.8, 1.5, dt);
          break;
        }
        const goal = g.store ? g.store.door : g.world.firePos;
        if (this.step(r, goal, 4.6, this.storeReach, dt, this.toStore)) this.setState(r, 'loot');
        break;
      }
      case 'fight': {
        const f = r.foe;
        if (!f || !this.foeUp(f)) { this.setState(r, 'run'); break; }
        const p = this.foePos(f), d = p.distanceTo(r.pos);
        if ((r.stun -= dt) > 0) break; // reeling
        // The torch is not for fighting: he only cuts at whoever stands in his way, and once nobody has struck him for a while he shoves past.
        // Without this he stood and traded blows with anybody who did not fight back, and never went on to the house.
        if (r.arson && r.swing === 0 && r.t > 2.5 && r.struck > 2.5) { this.setState(r, 'run'); r.think = 3; break; }
        if (d > (this.field ? 16 : 9)) { this.setState(r, 'run'); break; }
        if (r.swing > 0) {
          r.swing += dt;
          r.face = turn(r.face, Math.atan2(p.x - r.pos.x, p.z - r.pos.z), 4 * dt);
          if (!r.landed && r.swing > SWING_T * 0.62) {
            r.landed = true;
            if (d < 2.1) this.blow(r, f);
          }
          if (r.swing >= SWING_T) { r.swing = 0; r.cool = 0.7 + Math.random() * 1.1; }
          break;
        }
        guard = 1;
        // Every so often one of them spots a hole beside the line and goes for the town.
        if (f !== 'you' && (r.think -= dt) <= 0) {
          r.think = 0.5;
          const other = this.chooseFoe(r);
          if (other && other !== f) r.foe = other;
          if (!this.field && r.t > 4 && Math.random() < 0.3 / Math.max(1, this.lineSize() - 1)) { r.slip = true; this.setState(r, 'run'); break; }
        }
        if (d > 1.65) this.step(r, p, d > 4 ? 4.4 : 2.2, 1.5, dt);
        r.face = turn(r.face, Math.atan2(p.x - r.pos.x, p.z - r.pos.z), 9 * dt);
        if (d < 1.9 && r.cool <= 0) { r.swing = 0.001; r.landed = false; }
        break;
      }
      case 'loot': {
        act = 1;
        if (r.arson) {
          const h = this.city.site!.pos;
          r.face = turn(r.face, Math.atan2(h.x - r.pos.x, h.z - r.pos.z), 8 * dt);
          if (r.t > 2.4) { this.city.ignite(); r.arson = false; r.sack = 0; this.setState(r, 'flee'); }
          break;
        }
        const s = g.store;
        if (s) r.face = turn(r.face, Math.atan2(s.pos.x - r.pos.x, s.pos.z - r.pos.z), 8 * dt);
        if (r.t > 3.5) {
          r.sack = Math.min(SACK, g.granary);
          g.granary -= r.sack;
          M.setHeld(r.rig, r.sack ? 'pot' : 'bronzesword');
          this.setState(r, 'flee');
          g.ui.toast(r.sack
            ? `A raider kicks in the storehouse door and comes out with a jar of grain (−${r.sack}). <b>Catch them before the ships!</b>`
            : 'A raider kicks in the storehouse door, finds it empty, and curses.');
        }
        break;
      }
      case 'flee':
        this.step(r, this.landing(r.ship), 4.9, 1.2, dt, this.toShip[r.ship]);
        break;
      case 'down':
        pitch = -smoothstep(0, 0.7, r.t) * (Math.PI / 2) * 0.96;
        lift = smoothstep(0, 0.7, r.t) * 0.16;
        break;
    }
    if (r.state !== 'ship' && r.state !== 'hop') {
      if (r.state !== 'down') { g.world.resolve(r.pos, 0.35); this.solid(r.pos, 0.35); }
      r.pos.y = heightAt(r.pos.x, r.pos.z);
    }
    r.recoil += (r.flinch - r.recoil) * (1 - Math.exp(-dt * 16));
    r.guard += (guard - r.guard) * (1 - Math.exp(-dt * 8));
    const root = r.rig.root;
    root.rotation.order = 'YXZ';
    root.position.set(r.pos.x, r.pos.y + lift, r.pos.z);
    root.rotation.set(pitch, r.face, 0);
    M.animateHuman(r.rig, r.walkT, r.moving ? 1 : 0, dt, act, {
      act: 'gather', run: r.gait > 3.6 ? 1 : 0, guard: r.guard, hit: r.state === 'down' ? 0 : r.recoil, air: r.state === 'hop' ? 1 : 0,
      swingP: r.swing > 0 ? Math.min(1, r.swing / SWING_T) : undefined,
    });
  }

  /** Bodies do not stand inside each other. */
  private spread(): void {
    const g = this.g;
    const all = [...this.raiders.filter((r) => r.state !== 'down' && r.state !== 'ship' && r.state !== 'hop').map((r) => ({ p: r.pos, w: 1 })),
      ...this.soldiers().filter((n) => n.task === 'battle').map((n) => ({ p: n.pos, w: 0.35 })), { p: g.ppos, w: 0 }];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i], b = all[j], dx = b.p.x - a.p.x, dz = b.p.z - a.p.z, d = Math.hypot(dx, dz), w = a.w + b.w;
      if (d > 0.8 || d < 1e-4 || !w) continue;
      const push = Math.min(0.05, 0.8 - d) / w / d;
      a.p.x -= dx * push * a.w; a.p.z -= dz * push * a.w;
      b.p.x += dx * push * b.w; b.p.z += dz * push * b.w;
    }
  }

  /** Soldiers still standing in the breach. */
  private lineSize(): number { return this.soldiers().filter((n) => n.task === 'battle').length; }
  /** Someone's shield overlaps theirs (another soldier's, or yours). */
  private covered(n: Npc): boolean {
    return this.soldiers().some((o) => o !== n && o.task === 'battle' && o.pos.distanceTo(n.pos) < 1.9) || (this.g.armed && this.g.ppos.distanceTo(n.pos) < 1.9);
  }

  /** A raider's blow lands. */
  private blow(r: Raider, f: Npc | 'you'): void {
    const g = this.g;
    if (f === 'you') {
      // The other one gives you a moment before his own swing.
      for (const o of this.raiders) if (o !== r && o.foe === 'you' && o.swing === 0) o.cool = Math.max(o.cool, 0.6);
      g.hurt(20, this.field ? 'A soldier cut you down among the burnt barley' : 'A raider from the sea cut you down in the breach', r.pos);
      return;
    }
    const cover = this.covered(f);
    for (let i = 0; i < 5; i++) g.spark(f.pos.clone().setY(f.pos.y + 0.9), cover ? 0xffd080 : 0xb0303a, 1);
    f.hp -= cover ? 11 : 22;
    f.flinch = cover ? 0.35 : 1;
    this.shake(f, cover ? 11 : 20);
    if (f.hp > 0) return;
    f.task = 'down';
    f.timer = 0;
    this.stats.wounded++;
    g.ui.toast(`<b>${f.name} is down!</b>`);
    for (const o of this.soldiers()) if (o.task === 'battle') this.shake(o, 22);
  }

  private shake(n: Npc, by: number): void {
    n.nerve -= by;
    if (n.nerve > 0 || n.task !== 'battle') return;
    n.task = 'wander'; // Game's shelter code takes it from here: they run for the nearest door
    n.target = null;
    this.g.ui.toast(n.drilled === 'link'
      ? `<b>${n.name} looks round for you, finds nobody, and runs.</b> The vision taught them how to fight. It never taught them to stand alone.`
      : `<b>${n.name}'s nerve breaks</b>, and they run for the houses.`);
  }

  /** A soldier's turn in updateNpc: hold a place in the line, thrust at whatever comes in reach. */
  soldier(n: Npc, dt: number, go: (t: THREE.Vector3, sp: number, reach: number) => boolean): { guard: number; jabP?: number } {
    const g = this.g;
    const line = this.soldiers().filter((o) => o.task === 'battle');
    const i = line.indexOf(n);
    const { slot, face } = this.place(i, line.length);
    const god = g.command === 1 && g.path === 'ascendant';
    // Nerve: steady while you are close, and back to steady between blows; a vision's drill needs you beside them.
    const near = g.ppos.distanceTo(n.pos) < 13 && !g.dead && !g.interior;
    if (god && (g.dead || g.ppos.distanceTo(n.pos) > 22)) { this.shake(n, dt * 9); if (n.task !== 'battle') return { guard: 0 }; }
    if (near) n.nerve = Math.min((g.command === 1 ? 20 : 0) + (n.drilled === 'clean' ? 120 : 100), n.nerve + dt * 4);
    else if (n.drilled === 'link' && this.raiders.some((r) => r.pos.distanceTo(n.pos) < 20)) { this.shake(n, dt * 7); if (n.task !== 'battle') return { guard: 0 }; }
    n.timer -= dt;
    if (n.phase > 0) {
      // Mid-thrust.
      n.phase += dt / JAB_T;
      if (n.phase >= 0.45 && n.phase - dt / JAB_T < 0.45) {
        const r = this.reach(n, 2.5);
        if (r) this.wound(r, (g.ironheads > i ? 40 : 27) * (god ? 1.25 : 1), n.pos, n);
      }
      if (n.phase >= 1) { n.phase = 0; n.timer = 0.7 + Math.random() * 0.8; }
      return { guard: 1, jabP: n.phase > 0 ? n.phase : undefined };
    }
    const foe = this.reach(n, 2.3);
    if (foe) {
      n.face = turn(n.face, Math.atan2(foe.pos.x - n.pos.x, foe.pos.z - n.pos.z), 8 * dt);
      if (n.timer <= 0) n.phase = 0.001;
      return { guard: 1 };
    }
    // Nobody left outside, but someone is loose in the town: go after them.
    const live = this.raiders.filter((r) => r.state !== 'down' && r.state !== 'ship' && r.state !== 'hop');
    const inside = live.filter((r) => this.dist(r.pos) < WALL_R - 3);
    if (inside.length && inside.length === live.length && this.ships.every((s) => s.landed)) {
      inside.sort((a, b) => a.pos.distanceTo(n.pos) - b.pos.distanceTo(n.pos));
      const r = inside[0];
      go(r.pos, 4.8, 1.8);
      return { guard: 0.4 };
    }
    if (n.pos.distanceTo(slot) > 4) { go(slot, 5.4, 0.2); return { guard: 0 }; }
    if (go(slot, 2, 0.2)) n.face = turn(n.face, face, 6 * dt);
    return { guard: n.pos.distanceTo(slot) < 1.5 ? 1 : 0 };
  }

  /** Where the i-th of n soldiers stands under the current order, which way they look, and the way there from far off. */
  private place(i: number, n: number): { slot: THREE.Vector3; face: number } {
    const g = this.g, fl = this.field, off = (i - (n - 1) / 2) * 1.15, o = this.order, out = fl ? Math.atan2(fl.out.x, fl.out.z) : Math.atan2(this.out.x, this.out.z);
    if (o === 'me') {
      // Either side of you, half a step back, looking where you look.
      const f = g.pface, side = (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 1) * 1.15;
      return { slot: new THREE.Vector3(g.ppos.x + Math.cos(f) * side - Math.sin(f) * 0.4, 0, g.ppos.z - Math.sin(f) * side - Math.cos(f) * 0.4), face: f };
    }
    if (fl) return { slot: (o === 'back' ? fl.gate : fl.line).clone().addScaledVector(fl.along, off).addScaledVector(fl.out, o === 'advance' ? 8 : o === 'back' ? 1.5 : 0), face: out };
    if (o === 'back' && g.store) {
      // Across the storehouse door, facing the way they will come.
      const d = g.store.door, dx = this.breach.x - d.x, dz = this.breach.z - d.z, l = Math.hypot(dx, dz) || 1;
      return { slot: new THREE.Vector3(d.x + (dx / l) * 2 - (dz / l) * off, 0, d.z + (dz / l) * 2 + (dx / l) * off), face: Math.atan2(dx, dz) };
    }
    return { slot: this.breach.clone().addScaledVector(this.along, off).addScaledVector(this.out, o === 'advance' ? 6 : -0.4), face: out };
  }

  /** Keys 1-4 in the fight, if the line has asked you to lead it. */
  command(k: number): void {
    const g = this.g, o = (['hold', 'advance', 'back', 'me'] as Order[])[k - 1];
    if (!this.alarm || g.command !== 1 || !o || o === this.order) return;
    this.order = o;
    if (this.field) { g.ui.toast({ hold: '"<b>Hold here!</b>" The shields close up.', advance: '"<b>Forward!</b>" The line walks out over the stubble, in step.', back: '"<b>Back to the gate!</b>"', me: '"<b>To me!</b>"' }[o]); return; }
    g.ui.toast({ hold: '"<b>Hold the gap!</b>" The shields close across it.', advance: '"<b>Forward!</b>" The line walks out over the rubble, in step.', back: '"<b>Back! Back to the storehouse!</b>"', me: '"<b>To me!</b>"' }[o]);
  }

  private reach(n: Npc, d: number): Raider | undefined {
    return this.raiders.filter((r) => r.state !== 'down' && r.state !== 'ship' && r.state !== 'hop' && r.pos.distanceTo(n.pos) < d)
      .sort((a, b) => a.pos.distanceTo(n.pos) - b.pos.distanceTo(n.pos))[0];
  }

  /** Hurt a raider. A raised shield facing the blow takes most of it. */
  private wound(r: Raider, dmg: number, from: THREE.Vector3, by: Npc | 'you', heavy = false): void {
    const g = this.g;
    const facing = Math.cos(Math.atan2(from.x - r.pos.x, from.z - r.pos.z) - r.face);
    const blocked = !heavy && r.stun <= 0 && r.guard > 0.7 && r.swing === 0 && facing > 0.4 && Math.random() < 0.45;
    if (blocked) dmg *= 0.25;
    if (by === 'you') g.impact(r.pos, blocked ? 1.1 : 1.2, heavy, blocked ? 'shield' : 'flesh');
    else {
      for (let i = 0; i < 7; i++) g.spark(r.pos.clone().setY(r.pos.y + 0.9), blocked ? 0xffd080 : 0x8a1f1c, 1);
      g.sound.play(blocked ? 'knock' : 'hit', { at: r.pos, carry: 5, vol: 0.6, rate: 1.1 });
    }
    if (!blocked) g.sound.play(r.hp > dmg ? 'gasp' : 'hurt', { at: r.pos, carry: 7, vol: 0.7, delay: 0.05, rate: 0.8 });
    r.hp -= dmg;
    r.flinch = blocked ? 0.3 : 1;
    r.struck = 0;
    // Your blows knock a swing aside; a spear point only stops one that has hardly begun.
    if (!blocked && (by === 'you' || r.swing < SWING_T * 0.3)) {
      r.swing = 0; r.cool = Math.max(r.cool, 0.45);
      const away = r.pos.clone().sub(from).setY(0).normalize();
      r.shove.copy(away).multiplyScalar(heavy ? 11 : 2.8);
      if (heavy) r.stun = 0.9; // the shield is knocked wide
    }
    if ((r.state === 'run' || r.state === 'loot') && !(r.arson && by !== 'you')) { this.setState(r, 'fight'); r.foe = by; r.slip = false; }
    if (r.hp > 0) return;
    if (by === 'you') g.addMight(4);
    if (r.arson) g.ui.toast('The torch rolls out of his hand and gutters on the stones. <b>The house of tablets is safe.</b>');
    if (r.sack > 0) {
      g.granary = Math.min(g.grainCap(), g.granary + r.sack);
      g.ui.toast(`The raider drops, and the jar rolls free. <b>(+${r.sack} grain back)</b>`);
      r.sack = 0;
    }
    this.setState(r, 'down');
    this.stats.killed++;
    this.downed++;
  }

  /** The player's click: strike a raider at arm's length. False if there was nobody there. */
  strike(inFront: (p: THREE.Vector3, reach: number) => boolean, dmg: number, heavy = false): boolean {
    const r = this.ahead(inFront);
    if (!r) return false;
    this.wound(r, dmg, this.g.ppos, 'you', heavy);
    return true;
  }

  /** The nearest raider within arm's length. */
  ahead(inFront: (p: THREE.Vector3, reach: number) => boolean): Raider | undefined {
    return this.raiders.filter((o) => o.state !== 'down' && o.state !== 'ship' && o.state !== 'hop' && inFront(o.pos, 2.6))
      .sort((a, b) => a.pos.distanceTo(this.g.ppos) - b.pos.distanceTo(this.g.ppos))[0];
  }

  /** A thrown spear passing from a to b. */
  spearHit(dist: (q: THREE.Vector3) => number, from: THREE.Vector3, dmg = 70): Raider | undefined {
    const r = this.raiders.find((o) => o.state !== 'down' && dist(o.pos.clone().setY(o.pos.y + 1)) < 0.55);
    if (r) this.wound(r, dmg, from, 'you');
    return r;
  }

  /** You turned his blow aside: his arm is flung wide and the shield with it. */
  parried(who: (p: THREE.Vector3) => boolean): void {
    const r = this.raiders.find((o) => o.state === 'fight' && who(o.pos));
    if (!r) return;
    r.swing = 0; r.stun = 1.3; r.flinch = 1; r.cool = Math.max(r.cool, 0.8);
    r.shove.copy(r.pos).sub(this.g.ppos).setY(0).normalize().multiplyScalar(6);
  }

  private dropRig(r: Raider): void {
    r.rig.root.removeFromParent();
  }

  /** Daylight: the dead have been carried down to the shore, and the ships are gone. */
  private clearField(): void {
    for (const r of this.raiders) this.dropRig(r);
    this.raiders = [];
    for (const s of this.ships) s.obj.removeFromParent();
    this.ships = [];
    this.field = null;
  }

  private finish(): void {
    const g = this.g, s = this.stats;
    this.alarm = false;
    g.raided = true;
    g.lootLost = s.lost;
    const stood = this.soldiers().filter((n) => n.task === 'battle').length;
    for (const n of this.soldiers()) {
      if (n.task === 'down') { n.task = 'recover'; n.timer = 0; n.hp = 40; }
      else if (n.task === 'battle') { n.task = 'wander'; n.target = null; n.wait = 6 + Math.random() * 4; n.phase = 0; }
    }
    g.divergence += 6;
    g.addMight(this.broke ? 4 : 10);
    this.city.afterRaid();
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + (this.broke ? 8 : 16));
    else g.addAwe(this.broke ? 2 : 6);
    g.refreshHeld();
    const hurt = s.wounded ? ` ${s.wounded === 1 ? 'One of them is' : `${s.wounded} of them are`} on the ground, hurt but breathing.` : '';
    const next = g.house === HOUSE.burning ? ' <b>And something behind you is on fire.</b>' : ' Call everyone to the hearth.';
    g.ui.toast(this.broke
      ? `The oars dip, and the ships slide back into the dark. The line did not hold, but the town is still here.${hurt}${s.lost ? ` <b>${s.lost} grain is gone.</b>` : ''}${next}`
      : `The oars dip, and the ships slide back into the dark. <b>The line held.</b> ${stood} ${stood === 1 ? 'soldier is' : 'soldiers are'} still standing in the breach.${hurt}${s.lost ? ` ${s.lost} grain is gone.` : ''}${next}`, 'big');
  }

  /** The town gathers after the raid: this epoch's "feast". */
  hearth(): string {
    const g = this.g, names = this.soldiers().map((n) => n.name);
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0] ?? 'Nobody';
    return g.lineLost
      ? `The names go round the fire, and everyone answers to theirs. ${who} eat${names.length === 1 ? 's' : ''} with the rest, and nobody says a word about the line. <b>Across the sea, whole cities had walls and kings and did not live through this. This one did.</b>`
      : `The names go round the fire, and everyone answers to theirs. ${who} cannot get through a mouthful without someone asking to hold the shield. <b>Across the sea, whole cities are ash tonight. This one learned to stand in a line.</b>${g.path === 'ascendant' ? ' They thank you for it, and not each other.' : ''}`;
  }
}

function turn(a: number, b: number, k: number): number {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return a + d * Math.min(1, k);
}
