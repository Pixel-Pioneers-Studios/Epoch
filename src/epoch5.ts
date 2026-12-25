/**
 * Epoch V, The Plague Inside the Walls (430 BCE): what is new in it, kept out of game.ts (as epoch4.ts does for the raid).
 *
 * The war is outside the wall, the sickness is inside it, and what keeps you safe from one feeds the other. The city is
 * the one Epoch IV left, with its `Siege` retired (Siege.retire): the wall and its two ways through are still that code's,
 * and so are the guard and the fighting. The gap the raiders came through is the harbour gate now; the other is the
 * country gate.
 */
import * as THREE from 'three';
import * as M from './models';
import { heightAt, smoothstep, ARC, LAKE, WATER_Y } from './noise';
import { here } from './place';
import { WALL_R, type Field } from './epoch4';
import { ILL, Plague, type PlagueSave } from './plague';
import { Jetty, toLocal } from './crossing';
import { MIGHT_COMMAND } from './city4';
import { Smoke } from './smoke';
import { Gatekeeper, HandCart, Shutters } from './arrive5';
import type { Cand, Game, Npc, Villager } from './game';

/** Epoch V's people. */
export const TRIBE5: [string, number, number, number, boolean][] = [
  ['Theron', 0xb07a52, 0xb8ab90, 0x1e1712, true],
  ['Myrto', 0xc79568, 0xc9b58a, 0x2a1e16, false],
  ['Simon', 0x9c6a45, 0xa08a68, 0x2a1e16, true],
  ['Chloe', 0xc48a5e, 0xb0785a, 0x3a2618, false],
  ['Damon', 0xa67248, 0xc4b89c, 0x1e1712, true],
  ['Glauke', 0xb98557, 0x8f9a86, 0x4a3020, false],
  ['Lysis', 0xc79568, 0xa8784e, 0x3a2618, true],
  ['Melitta', 0xb07a52, 0xd0b878, 0x1e1712, false],
  ['Kallias', 0xa67248, 0xd2c8b0, 0x3a2618, true],
  ['Nikarete', 0xc48a5e, 0x9c6a70, 0x2a1e16, false],
  ['Philon', 0x9c6a45, 0x8c7a5e, 0x1e1712, true],
  ['Ianthe', 0xb98557, 0xb4a2a8, 0x2a1e16, false],
];
/** The jobs that come down to them, best kept first. */
export const TRADES5 = ['soldier', 'soldier', 'farmer', 'farmer', 'ironsmith', 'scribe', 'builder', 'baker', 'firekeeper', 'smith', 'soldier'] as const;

/** Which way something at `p` turns to have its front (+z) toward the camp. */
const toCamp = (p: { x: number; z: number }): number => Math.atan2(-p.x, -p.z);

export function line5(g: Game, n: Npc, pick: (a: string[]) => string): string {
  const asc = g.path === 'ascendant', c = g.city5;
  if (c?.broken) return pick([
    '"I keep counting the people in the street. Not for any reason."', '"My neighbour\'s door is open again. I had forgotten what colour it is inside."',
    `${n.name} is sitting in the sun with both hands open on their knees.`, '"It is very quiet, for so many people."',
    ...(asc ? ['"They say you let it go when you had made your point. I said I didn\'t think it was like that."'] : ['"You never got it. Not once." They look at you a moment longer. "Well. I am glad."']),
  ]);
  if (c?.plague.on && Math.random() < 0.5) return pick([
    '"Don\'t stand so close. I am sorry. Don\'t, though."', '"I boil it. I don\'t know what I am boiling, but I boil it."',
    c.war === WAR.lost ? '"They were laughing when they went out of the gate. I keep thinking of that."' : c.war === WAR.won ? '"No smoke this morning. I went up on the wall twice to make sure."' : '"My sister is up at the ward. They let me talk to her from the wall."',
    ...(c.vote ? [] : ['"It was clean here, before all those people came in. I am only saying what everyone is saying."']),
  ]);
  if (n.role === 'soldier') return pick(['"We could go out there. We have been told not to."', '"They burn a field, and look up at the wall to see if we are watching. We are."', '"My shield cost my father two oxen. So far it has kept the sun off me."']);
  if (n.role === 'farmer') return pick(['"That smoke, the third one along. That is my barley."', '"The olives will come back. They always do. It takes a man\'s whole life, but they do."', '"Eleven of us in one room, and the goat. The goat has the best of it."']);
  if (n.role === 'scribe') return pick(['"I have written the speech down as well as I could hear it from the back. It was a very good speech."', '"Somebody is going to write all of this down one day. I would like it to be somebody careful."']);
  if (n.role === 'builder') return pick(['"They want to know how many people fit between here and the harbour. Nobody asked what they will drink."', '"Tent, shed, tent, tomb with somebody living in it. That is a street now."']);
  if (n.role === 'baker') return pick(['"The grain comes by sea now. All of it. If the ships stop, so do I."', '"Twice the mouths, and one oven."']);
  const common = [
    '"The whole country is inside the walls. You cannot put a foot down."', '"They come every summer and burn it, and every autumn they go home. We only have to wait."',
    '"The ships still come. As long as the ships come, we eat."', `${n.name} shades their eyes and looks at the smoke on the plain.`,
  ];
  return pick(asc
    ? [...common, `${n.name} lowers their voice. "Some say you are a god. Kallias says there is no way to test it. Is there?"`]
    : [...common, g.city5?.sea ? '"You came on that ship? And they let you walk straight in?"' : '"You came in from <i>out there</i>? Through them?"', '"Another one. Well, find a wall and lean on it. That is what the rest of us did."']);
}

export function objectives5(g: Game): { id: string; text: string; done: boolean }[] {
  const c = g.city5!, i = g.inv, wand = g.path === 'wanderer';
  const gate = c.sea ? 'harbour' : 'country';
  const list = [{ id: 'meet', text: wand ? `Go in through the ${gate} gate and speak with someone` : `Go in through the ${gate} gate and let them see you`, done: g.met }];
  if (g.met && c.sea) list.push({ id: 'country', text: 'Go across the city to the country gate, and see what is burning', done: c.sea === SEA.seen });
  if (!g.met || !c.ship) return list;
  list.push({ id: 'quay', text: 'A ship has come in from the south. Go down to the quay, through the harbour gate', done: c.ship >= SHIP.seen });
  if (c.ship < SHIP.ashore) return list;
  list.push({ id: 'physician', text: `Teach someone to be a Physician${c.taught() ? '' : g.teachHow('heal', 'from the western rocks and under the trees', (n) => n.task === 'wander' && g.spare(n))}`, done: c.taught() });
  if (!c.taught()) return list;
  list.push({ id: 'ward', text: `Build a fever ward on the open ground in the north-east${c.ward ? '' : ` <small>· sticks ${Math.min(i.stick, WARD.stick)}/${WARD.stick}, dry grass for beds ${Math.min(i.grass, WARD.grass)}/${WARD.grass}</small>`}`, done: !!c.ward });
  if (c.ward) list.push({ id: 'carry', text: `Bring the sick to it (${Math.min(c.led, CARRY)}/${CARRY})`, done: c.carried() });
  if (!c.ward || !c.carried()) return list;
  list.push({ id: 'well', text: c.found ? 'Close the fouled well' : 'Find out which well is making people sick: ask the sick where they drink, or look down all three', done: !!c.shut });
  if (c.shut) list.push({ id: 'cistern', text: `Line and cover the cistern at the fountain house${c.cistern ? '' : ` <small>· clay ${Math.min(i.clay, 2)}/2, sticks ${Math.min(i.stick, 3)}/3</small>`}`, done: !!c.cistern });
  if (!c.cistern) return list;
  list.push({
    id: 'assembly', done: !!c.vote,
    text: c.vote || g.day >= c.voteDay ? `They are looking for somebody to blame. Go up to the voting hill in the west, by daylight, and speak${c.asked || c.vote ? '' : ' <small>· it would help to have asked the sick where they drink</small>'}`
      : 'They voted against you. They will hear you again tomorrow',
  });
  if (!c.vote) return list;
  list.push({ id: 'war', text: 'The guard wants to know what the city does about the men outside. Go to the country gate', done: c.war >= WAR.hold });
  if (c.war === WAR.sally || c.war >= WAR.won) list.push({ id: 'sally', text: g.siege!.alarm ? `Break them, on the burnt fields! Still standing: ${g.siege!.left()}` : 'Go out with the guard at first light: they are waiting at the country gate', done: c.war >= WAR.won });
  if (!c.settled()) return list;
  const n = c.plague.down().length;
  list.push({ id: 'break', text: `Nurse them until it burns itself out${c.broken ? '' : ` <small>· ${n ? `${n} still down with it` : 'nobody new today'}</small>`}`, done: !!c.broken });
  if (c.broken) list.push({ id: 'feast', text: 'Call everyone to the fire, and say the names', done: g.feasted });
  return list;
}

export function legacy5(g: Game): { id: string; text: string; done: boolean }[] {
  const n = g.npcs.filter((o) => o.role === 'physician').length;
  return [
    { id: 'physicians', text: `Two physicians (${Math.min(n, 2)}/2)`, done: n >= 2 },
    { id: 'school', text: 'A school: teach someone to be a Teacher', done: g.has('teacher') },
    { id: 'store5', text: `Grain for a city under siege (${Math.min(g.granary, 20)}/20)`, done: g.granary >= 20 },
  ];
}

/** `City5.ship`: not come yet; standing in; a man down on the quay; you have been to him; it is loose in the city. */
export const SHIP = { none: 0, coming: 1, tied: 2, seen: 3, ashore: 4 } as const;
/** `City5.sea`: you came in by land; off a ship; off a ship, and have seen the country gate since. */
export const SEA = { land: 0, shore: 1, seen: 2 } as const;
export const WARD = { stick: 4, grass: 2 };
const CARRY = 3;
const BEDS = 12;
export const WARD_AT = { x: 32, z: -34 }, FOUNTAIN = { x: 16, z: -15 };
const WELL_NAME = ['the old well', 'the fountain house', 'the well by the harbour gate'];

/** `City5.war`: not decided; behind the walls; going out at dawn; came back having won; came back having lost. */
export const WAR = { none: 0, hold: 1, sally: 2, won: 3, lost: 4 } as const;
const HILL = { x: -41, z: 6 };
/** How much of the crowd has to be with you. */
const CARRIED = 55;
/** Farm people who still come in if the city stays behind its walls. */
const LATE = 5;

/** What a save keeps of City5, by name. */
const KEEP = ['vote', 'voteDay', 'tries', 'war', 'fallen', 'farm', 'broken', 'ship', 'shipT', 'ward', 'led', 'touch', 'suspicion', 'asked', 'found', 'shut', 'cistern', 'bad', 'sea'] as const;
export interface Save5 { n: Record<string, number>; plague: PlagueSave }

type Field5 = Omit<Field, 'done'>;
export class City5 {
  /** The way in from the farms, and the way down to the ships: the middle of each gap in the wall. */
  country = new THREE.Vector3();
  harbour = new THREE.Vector3();

  ship: number = SHIP.none;
  shipT = 0;
  sea: number = SEA.land;
  ward = 0;
  led = 0;
  /** How many times you have had your hands on the sick, and what people who trust you less make of it. */
  touch = 0;
  suspicion = 0;
  asked = 0;
  /** The fouled well: which it is, whether you know, whether it is closed; and the clean cistern that takes its place. */
  bad = 2;
  found = 0;
  shut = 0;
  cistern = 0;
  /** The assembly: won or not, the day they will hear you (again), and how often they have voted you down. */
  vote = 0;
  voteDay = 0;
  tries = 0;
  war: number = WAR.none;
  /** Of the dead, how many fell outside the wall. */
  fallen = 0;
  /** Farm people who came in late, on top of the town a save is laid over. */
  farm = 0;
  /** It is over. */
  broken = 0;
  plague: Plague;

  /** People on their way in from the farms. */
  walkers: { v: Villager; path: THREE.Vector3[]; wait: number; cart?: HandCart }[] = [];
  carts: HandCart[] = [];
  shutters!: Shutters;
  keeper!: Gatekeeper;
  private walked = false;
  private crowd: Villager[] = [];
  private crowdT = 0;
  private smoke!: Smoke;
  private fires: THREE.Vector3[] = [];
  private pyre = new THREE.Group();
  readonly hill = new THREE.Vector3(HILL.x, 0, HILL.z);

  quay = new THREE.Vector3();
  wells: THREE.Vector3[] = [];
  readonly bedYaw = Math.PI / 2;
  private boat!: THREE.Object3D;
  private boatAt = new THREE.Vector3();
  private seaward = new THREE.Vector3();
  private sailor: { rig: M.HumanRig; from: THREE.Vector3; to: THREE.Vector3; t: number } | null = null;
  private wardObj = new THREE.Group();
  private lids: THREE.Object3D[] = [];
  private cover = new THREE.Group();
  /** Where the farm people live, and the ground each stands on. */
  private homes: { o: THREE.Object3D; x: number; z: number }[] = [];
  /** The last thing `stand` stood. */
  private stood!: THREE.Object3D;

  constructor(private g: Game) { this.plague = new Plague(g, this); }

  /** Behind the epoch's opening fade. */
  setup(): void {
    const g = this.g, w = g.world, s = g.siege!;
    this.country.copy(s.gate);
    this.harbour.copy(s.breach);

    // The quay, straight out from the harbour gate, and the ship that will lie beside it.
    const inward = Math.atan2(s.breach.x - LAKE.x, s.breach.z - LAKE.z);
    const shore = (da: number, r: number) => new THREE.Vector3(LAKE.x + Math.sin(inward + da * ARC) * r, 0, LAKE.z + Math.cos(inward + da * ARC) * r);
    const pier = M.makePier(), at = shore(0, LAKE.r + 1.5);
    pier.position.set(at.x, WATER_Y + 0.75, at.z);
    pier.rotation.y = inward + Math.PI;
    g.outdoor.add(pier);
    w.statics.add(pier);
    this.quay.copy(shore(0, LAKE.r + 7));
    w.resolve(this.quay, 0.6);
    this.quay.y = heightAt(this.quay.x, this.quay.z);
    this.boatAt.copy(shore(0.12, LAKE.r - 7));
    g.jetty = new Jetty(g, { x: at.x, z: at.z }, pier.rotation.y, toLocal(at, pier.rotation.y, this.boatAt).x < 0 ? 1 : -1);
    this.seaward.set(LAKE.x - s.breach.x, 0, LAKE.z - s.breach.z).normalize();
    this.boat = M.makeTrader();
    this.boat.rotation.y = inward + Math.PI + 0.12 * ARC;
    this.boat.visible = false;
    g.outdoor.add(this.boat);

    this.raiseCity();

    // Three places to drink. The old well is the one dug in the drought, if it was.
    const spot = (x: number, z: number) => this.roomAt(x, z, 1.8) ?? new THREE.Vector3(x, heightAt(x, z), z);
    const old = g.well === 3 ? s.city.wellPos.clone() : spot(22, -4);
    const near = this.harbour.clone().addScaledVector(s.out, -11).addScaledVector(s.along, 6);
    this.wells = [old, new THREE.Vector3(FOUNTAIN.x, heightAt(FOUNTAIN.x, FOUNTAIN.z), FOUNTAIN.z), spot(near.x, near.z)];
    this.wells.forEach((p, i) => {
      if (i === 1) {
        // The fountain house, its front to the camp.
        const at = this.stand('fountain', p.x, p.z, toCamp(p));
        w.block(p.x, p.z, 1.05);
        for (const x of [-1.6, -0.5, 0.6, 1.7]) { const q = at(x, -1.1); w.block(q.x, q.z, 0.55); }
      } else if (i || g.well !== 3) {
        const o = M.makeWell();
        o.position.copy(p);
        g.outdoor.add(o);
        w.statics.add(o);
        w.block(p.x, p.z, 1.05);
      }
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1, 0.16, 14), new THREE.MeshStandardMaterial({ color: 0x8a7a62, roughness: 1 }));
      lid.position.copy(p).setY(p.y + 0.95);
      lid.visible = false;
      g.outdoor.add(lid);
      this.lids.push(lid);
    });
    this.bad = [0, 2][g.layout.length % 2]; // never the fountain house: it is what they are left with

    // The ward: twelve beds under one awning.
    for (let i = 0; i < BEDS; i++) {
      const b = M.make5('sickbed');
      b.position.copy(this.bed(i));
      this.wardObj.add(b);
    }
    const awning = M.make5('ward_roof');
    awning.position.set(WARD_AT.x, heightAt(WARD_AT.x, WARD_AT.z), WARD_AT.z);
    this.wardObj.add(awning);
    this.wardObj.visible = false;
    g.outdoor.add(this.wardObj, this.cover);
    // The cistern beside the fountain house, open to whatever falls in until you cover it.
    const c0 = this.wells[1], turn = toCamp(c0), cx = c0.x + Math.cos(turn) * 4.3, cz = c0.z - Math.sin(turn) * 4.3;
    this.stand('cistern', cx, cz, turn);
    w.block(cx, cz, 1.7);
    const top = M.make5('cistern_lid');
    top.position.set(cx, heightAt(cx, cz), cz);
    top.rotation.y = turn;
    this.cover.add(top);
    this.cover.visible = false;

    // The hill where they vote, and the stone you speak from.
    this.hill.y = heightAt(HILL.x, HILL.z);
    this.stand('bema', HILL.x, HILL.z, toCamp(HILL));
    w.block(HILL.x, HILL.z, 1.3);

    // The burning farms: smoke that can be seen from anywhere in the city, and nothing green left on them.
    for (const b of here.burnt ?? []) w.clearLand(b.x, b.z, b.r * 0.95);
    const f = this.field();
    this.fires = [[-17, 24], [3, 33], [19, 27]].map(([side, far]) => {
      const p = f.gate.clone().addScaledVector(f.out, far).addScaledVector(f.along, side);
      return p.setY(heightAt(p.x, p.z));
    });
    for (const i of [0, 2]) { // the middle one burns behind their camp, where people have to be able to walk
      const p = this.fires[i];
      const at = this.stand('farm_burnt', p.x, p.z, toCamp(p) + (i ? 0.5 : -0.4), 0.15);
      for (const [x, z] of [[-2.2, -1.6], [0, -1.9], [2.2, -1.6], [-2.4, 0.8], [2.4, 0.8], [0, 0]]) { const q = at(x, z); w.block(q.x, q.z, 1.2); }
    }
    this.smoke = new Smoke(this.fires);
    g.outdoor.add(this.smoke.mesh);
    // The road they come in by is kept clear, and somebody stands where it goes through the wall.
    for (const far of [6, 13, 20, 27]) { const p = this.outside(far); w.clearLand(p.x, p.z, 4.5); }
    // So is the way from the harbour gate down to the landing: no tree stands in the gateway.
    const down = this.quay.clone().sub(this.harbour).setY(0), long = down.length();
    for (let d = -9; d < long; d += 4) w.clearLand(this.harbour.x + down.x / long * d, this.harbour.z + down.z / long * d, 3.6);
    this.keeper = this.post(f.gate, f.out, f.along);
    this.shutters = new Shutters(g, g.layout.filter((b) => b.k === 'house' || b.k === 'brick'));

    // Where they burn the dead, by the wall, beyond the ward.
    const at2 = spot(22, -45);
    this.pyre.add(M.make5('pyre'));
    this.pyre.position.copy(at2);
    this.pyre.visible = false;
    g.outdoor.add(this.pyre);
  }

  private post(gate: THREE.Vector3, out: THREE.Vector3, along: THREE.Vector3): Gatekeeper {
    return new Gatekeeper(this.g, gate.clone().addScaledVector(out, -1.5).addScaledVector(along, 2.3), gate.clone().addScaledVector(out, 16));
  }

  /** You have come over the sea: they meet you at the harbour gate, and the farms burn on the far side of the city until you go and look. */
  bySea(): void {
    const s = this.g.siege!, n = this.keeper.n;
    if (this.sea === SEA.land) this.sea = SEA.shore;
    if (n) { n.errand = null; if (n.task === 'errand') n.task = 'wander'; }
    this.keeper = this.post(s.breach, s.out, s.along);
  }

  /** The country gate, the first time you see it. */
  private updateSea(): void {
    const g = this.g;
    if (this.sea !== SEA.shore || !g.met || g.talking() || Math.hypot(g.ppos.x - this.country.x, g.ppos.z - this.country.z) > 14) return;
    this.sea = SEA.seen;
    g.ui.toast('Out past the gate the whole plain is smoking. An army is going from farm to farm, not hurrying. Everybody who lived there is <b>coming in here</b>, with what they could carry, and nobody has asked where they will sleep.', 'big');
  }

  /** On the way through either gate, or so near it that something `room` wide there would stand in the road. */
  private onRoad(x: number, z: number, room: number): boolean {
    const f = this.g.world.firePos;
    return [this.country, this.harbour].some((p) => {
      const L = Math.hypot(p.x - f.x, p.z - f.z), ux = (p.x - f.x) / L, uz = (p.z - f.z) / L;
      const far = (x - f.x) * ux + (z - f.z) * uz - L, side = Math.abs((x - f.x) * uz - (z - f.z) * ux);
      return far > -20 && far < 20 && side < room + 2.4;
    });
  }

  /** Clear ground nearest (x, z), off the roads, or null if there is none within a dozen steps. */
  private roomAt(x: number, z: number, room: number): THREE.Vector3 | null {
    for (let r = 0; r < 14; r += 1) for (let k = 0; k < 12; k++) {
      const a = k / 12 * Math.PI * 2, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r;
      if (this.g.world.isClear(X, Z, room) && !this.onRoad(X, Z, room)) return new THREE.Vector3(X, heightAt(X, Z), Z);
    }
    return null;
  }

  /** The nearest open ground to the fire with `room` round it, looked for everywhere: a full town has very little, and a few random tries miss it. */
  private openGround(min: number, max: number, room: number): [number, number] | null {
    const w = this.g.world, f = w.firePos, at: [number, number, number][] = [];
    for (let x = -max; x <= max; x += 1) for (let z = -max; z <= max; z += 1) { const d = Math.hypot(x, z); if (d >= min && d <= max) at.push([d, f.x + x, f.z + z]); }
    const hit = at.sort((a, b) => a[0] - b[0]).find(([, x, z]) => w.isClear(x, z, room) && !this.onRoad(x, z, room) && Math.abs(heightAt(x, z) - f.y) < 1.6);
    return hit ? [hit[1], hit[2]] : null;
  }

  /** Stand one of the city's buildings on the ground, for good. Gives back its own (x, z) turned into the world's. */
  private stand(name: M.Place5, x: number, z: number, turn: number, sink = 0, y = heightAt(x, z)): (lx: number, lz: number) => { x: number; z: number } {
    const o = M.make5(name), c = Math.cos(turn), s = Math.sin(turn);
    o.position.set(x, y - sink, z);
    o.rotation.y = turn;
    this.g.outdoor.add(o);
    this.g.world.statics.add(o);
    this.stood = o;
    return (lx, lz) => ({ x: x + lx * c + lz * s, z: z - lx * s + lz * c });
  }

  /** What makes it the White City: the rock and its temple, the colonnade, the gate towers, the landing, and where the farm people live. */
  private raiseCity(): void {
    const g = this.g, w = g.world, s = g.siege!;
    // The rock stands on the land's own level, and the only way up is the steps on the side toward the camp.
    const m = here.mounds![0], turn = toCamp(m), top = heightAt(m.x, m.z);
    this.stand('acropolis', m.x, m.z, turn, 0, top - m.h);
    const hall = this.stand('temple', m.x, m.z, turn, 0, top);
    for (const r of [12.2, 14.4]) for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2;
      if (Math.min(a, Math.PI * 2 - a) > 0.24) w.block(m.x + Math.sin(turn + a) * r, m.z + Math.cos(turn + a) * r, 1.25);
    }
    for (const z of [-4.4, -2.2, 0, 2.2, 4.4]) for (const x of [-1.7, 1.7]) { const q = hall(x, z); w.block(q.x, q.z, 2); }

    // The painted colonnade, open to the market.
    const st = { x: 22, z: -4 }, at = this.stand('stoa', st.x, st.z, toCamp(st), 0.05);
    const wall = (x: number, z: number, r: number) => { const q = at(x, z); w.block(q.x, q.z, r); };
    for (let x = -4.8; x <= 4.81; x += 1.2) wall(x, -1.75, 0.8);
    for (const x of [-4.95, 4.95]) for (const z of [-0.6, 0.6]) wall(x, z, 0.45);
    for (let i = 0; i < 6; i++) wall(-4.15 + i * 1.66, 1.65, 0.26);

    // A pair of towers at each way through the wall.
    for (const gate of [this.country, this.harbour]) {
      const f = w.firePos, out = Math.atan2(gate.x - f.x, gate.z - f.z);
      for (const k of [-1, 1]) {
        const x = gate.x + Math.cos(out) * k * 4.9, z = gate.z - Math.sin(out) * k * 4.9;
        this.stand('gate_tower', x, z, out, 0.3);
        w.block(x, z, 1.75);
      }
    }

    // The landing's paving, laid to the ground it is on.
    const q = this.quay, face = Math.atan2(s.breach.x - LAKE.x, s.breach.z - LAKE.z), pave = M.make5('quay'), geo = pave.geometry.clone(), p = geo.attributes.position;
    geo.userData = {};
    const base = heightAt(q.x, q.z), c = Math.cos(face), n = Math.sin(face);
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + heightAt(q.x + x * c + z * n, q.z - x * n + z * c) - base); }
    geo.computeVertexNormals();
    pave.geometry = geo;
    pave.position.set(q.x, base, q.z);
    pave.rotation.y = face;
    g.outdoor.add(pave);
    w.statics.add(pave);
    w.clearLand(q.x, q.z, 8.5);
    for (const x of [-4.5, 0, 4.5]) for (const z of [-2, 2]) w.addSoft(q.x + x * c + z * n, q.z - x * n + z * c, 3.4);

    // Whoever came in from the country lives where there was room: along the wall, and down by the harbour gate.
    const country = new THREE.Vector3(this.country.x, 0, this.country.z), out = country.clone().sub(w.firePos).setY(0).normalize(), along = new THREE.Vector3(-out.z, 0, out.x);
    const by = (o: THREE.Vector3, back: THREE.Vector3, side: THREE.Vector3, d: number, k: number) => o.clone().addScaledVector(back, -d).addScaledVector(side, k);
    const homes: [M.Place5, THREE.Vector3][] = [
      ['shack0', by(this.harbour, s.out, s.along, 7, 11)], ['tent0', by(this.harbour, s.out, s.along, 6, -10)], ['shack1', by(this.harbour, s.out, s.along, 8, -15)], ['tent1', by(this.harbour, s.out, s.along, 8, 16)],
      ['tent1', by(country, out, along, 6, 10)], ['shack1', by(country, out, along, 7, -10)], ['tent0', by(country, out, along, 8, 15)],
    ];
    homes.forEach(([name, want], i) => {
      const h = this.roomAt(want.x, want.z, 1.7);
      if (!h) return;
      this.stand(name, h.x, h.z, toCamp(h) + Math.sin(i * 2.3) * 0.5, 0.05);
      w.block(h.x, h.z, 1.35);
      this.homes.push({ o: this.stood, x: h.x, z: h.z });
    });
    // And two carts end up beside them, for good.
    for (const k of [6.5, -6.5]) {
      const want = by(country, out, along, 13, k), h = this.roomAt(want.x, want.z, 1.5);
      if (h) this.carts.push(new HandCart(g, h, Math.atan2(-out.x, -out.z)));
    }
  }

  /** The open ground outside the country gate, where the guard would meet them. */
  private field(): Field5 {
    const f = this.g.world.firePos, out = new THREE.Vector3(this.country.x - f.x, 0, this.country.z - f.z).normalize();
    const at = (far: number) => this.country.clone().addScaledVector(out, far).setY(0);
    return { gate: at(0), line: at(13), camp: at(33), away: at(56), out, along: new THREE.Vector3(-out.z, 0, out.x) };
  }

  /** On the road from the farms, `far` metres outside the country gate. */
  outside(far: number): { x: number; z: number } {
    const f = this.g.world.firePos, k = (WALL_R + far) / WALL_R;
    return { x: f.x + (this.country.x - f.x) * k, z: f.z + (this.country.z - f.z) * k };
  }

  /** Bed `i`: where their feet go. They lie back along -x. */
  bed(i: number): THREE.Vector3 {
    const x = WARD_AT.x + [-2.2, 1.2, 4.6][i % 3], z = WARD_AT.z + (Math.floor(i / 3) - 1.5) * 2.1;
    return new THREE.Vector3(x, heightAt(x, z), z);
  }
  freeBed(): number {
    const used = new Set(this.plague.people().map((p) => this.plague.of(p).bed));
    for (let i = 0; i < BEDS; i++) if (!used.has(i)) return i;
    return -1;
  }

  taught(): boolean { return this.g.has('physician'); }
  /** Enough of them are in, or there is nobody left lying about to bring; and once you have gone on to the water it stays done. */
  carried(): boolean { return this.led >= CARRY || !!this.found || (!!this.ward && !this.plague.down().some((p) => this.plague.of(p).bed < 0)); }
  /** How packed in they are: the farm people, and whatever the war has done about it. */
  crowding(): number { return this.war === WAR.hold ? 2.2 : this.war === WAR.lost ? 1.6 : this.war === WAR.won ? 0.6 : 1; }
  /** The city has made up its mind about the war, and lived through it. */
  settled(): boolean { return this.war === WAR.hold || this.war >= WAR.won; }
  /** Dead of the sickness, not of the war. */
  taken(): number { return this.plague.deaths() - this.fallen; }

  progress(): number {
    const g = this.g, nurses = g.npcs.filter((n) => n.role === 'physician').length;
    return Math.min(100, (g.met ? 4 : 0) + (this.ship >= SHIP.seen ? 4 : 0) + (this.taught() ? 12 : 0) + (this.ward ? 9 : 0) + Math.min(this.led, 5) * 2 + (this.shut ? 7 : 0) + (this.cistern ? 7 : 0)
      + (this.vote ? 11 : 0) + (this.settled() ? 9 : 0) + (this.broken ? 8 : 0) + (g.feasted ? 6 : 0) + (nurses >= 2 ? 5 : 0) + (g.has('teacher') ? 4 : 0) + Math.min(g.granary, 20) * 0.2);
  }

  /* ------------------------------------------------------------ every frame */

  update(dt: number): void {
    const g = this.g;
    if (this.years) { this.ride(); return; }
    this.updateShip(dt);
    this.updateFires(dt);
    if (g.mode !== 'play') return;
    if (!g.dead) this.plague.update(dt);
    if (!this.walked && !g.arrival && g.beasts.goats.length) {
      this.walked = true;
      if (!g.met) this.comeIn(g.villagers.filter((v) => !v.work && !v.hide).slice(-6), true);
      for (const c of this.carts) if (!c.by) c.park();
    }
    this.keeper.update();
    this.updateSea();
    this.updateWalkers(dt);
    for (const c of this.carts) c.update(dt);
    this.shutters.update(dt, this.plague);
    this.updateCrowd(dt);
    if (!this.broken && this.settled() && !g.siege!.alarm && this.plague.over()) this.breaks();
  }

  private updateFires(dt: number): void {
    const g = this.g, lit = this.war !== WAR.won && !this.broken;
    this.smoke.mesh.visible = lit && !g.interior;
    if (this.smoke.mesh.visible) {
      this.smoke.air(g.scene.fog as THREE.Fog);
      for (const p of this.fires) if (Math.random() < dt * 5 && p.distanceTo(g.ppos) < 60) g.spark(p, 0xff9a40, 0);
    }
    this.pyre.visible = this.taken() > 0;
    if (this.pyre.visible && !this.broken && !g.interior && Math.random() < dt * 14) g.spark(this.pyre.position.clone().setY(this.pyre.position.y + 0.5), Math.random() < 0.3 ? 0x77706a : 0xffa040, 0);
  }

  /* ------------------------------------------------------------ the farm people */

  /** Along the road, through the country gate and in among the houses, with what they could carry; `all`: with their carts and goats too. */
  private comeIn(vs: Villager[], all = false): void {
    const f = this.field(), at = (far: number, side: number) => f.gate.clone().addScaledVector(f.out, far).addScaledVector(f.along, side);
    vs.forEach((v, i) => {
      const cart = all && i % 3 === 0 ? this.carts[i / 3] : undefined;
      // The carts keep the middle of the road, and each has its people behind it.
      const far = all ? [2.5, 6.2, 8, 9.6, 13.2, 14.6][i] : 5 + i * 2.1, side = cart ? 0 : i % 2 ? 0.8 : -0.8;
      v.pos.copy(at(far, all && i > 3 ? side * 2.8 : side));
      v.pos.y = heightAt(v.pos.x, v.pos.z);
      v.face = Math.atan2(-f.out.x, -f.out.z);
      v.target = null;
      M.setHeld(v.rig, cart ? null : i % 3 === 2 ? 'stick' : 'pot');
      cart?.take(v, f.out);
      this.walkers.push({ v, wait: 0, cart, path: [...(far > 2 ? [at(1.5, side * 0.6)] : []), at(-5, side), ...(cart ? cart.way2() : []), v.home.clone()] });
      if (all && i === 2) this.g.beasts.follow(v);
    });
  }

  private updateWalkers(dt: number): void {
    // Nobody saw them come in while you were still on the other side of the city: they stand in line until you can.
    if (this.sea === SEA.shore && this.walkers.length && Math.hypot(this.g.ppos.x - this.country.x, this.g.ppos.z - this.country.z) > 32) {
      for (const w of this.walkers) w.v.work = { to: w.v.pos.clone(), look: this.country, sp: 1 };
      return;
    }
    this.walkers = this.walkers.filter((w) => {
      const to = w.path[0];
      if (!this.g.villagers.includes(w.v)) { w.cart?.leave(); return false; }
      if (to && ((w.wait += dt) > 45 || Math.hypot(to.x - w.v.pos.x, to.z - w.v.pos.z) < (w.cart && w.path.length === 2 ? 0.55 : 0.9))) { w.path.shift(); w.wait = 0; }
      if (w.cart && w.path.length < 2) { w.cart.leave(); w.cart = undefined; }
      if (!w.path.length) { w.v.work = undefined; M.setHeld(w.v.rig, null); return false; }
      w.v.work = { to: w.path[0], look: this.g.world.firePos, sp: this.carts.some((c) => c.by) ? 1.25 : 1.6 };
      return true;
    });
  }

  /** The same people a save was made with. */
  private lateOnes(n: number): Villager[] {
    const g = this.g, at = g.villagers.length;
    for (let i = 0; i < n; i++) {
      const p = new THREE.Vector3(this.country.x * 0.7 + (i - 2) * 2.2, 0, this.country.z * 0.7 - (i - 2) * 2.2);
      g.world.resolve(p, 0.6);
      g.addVillager(p, false);
    }
    return g.villagers.slice(at);
  }

  /* ------------------------------------------------------------ the assembly */

  /** Whether they will hear you now. */
  private sitting(): boolean { return !!this.cistern && !this.vote && this.g.day >= this.voteDay && !this.g.isNight(); }
  private here(): number {
    const near = (p: THREE.Vector3) => Math.hypot(p.x - HILL.x, p.z - HILL.z) < 8.5;
    return this.g.npcs.filter((n) => n.task === 'errand' && near(n.pos)).length + this.crowd.filter((v) => near(v.pos)).length;
  }

  /** They come up as you do, and stand round the stone until it is settled. */
  private updateCrowd(dt: number): void {
    const g = this.g, d = Math.hypot(g.ppos.x - HILL.x, g.ppos.z - HILL.z);
    const on = this.sitting() && d < 34 && !g.siege!.alarm && !g.dead;
    if (!on) { if (this.crowd.length) this.disperse(); this.crowdT = 0; return; }
    const was = this.crowdT;
    this.crowdT += dt;
    if (was === 0 || Math.floor(was / 20) !== Math.floor(this.crowdT / 20)) {
      const come = 9 - g.npcs.filter((n) => n.task === 'errand' && n.errand?.look === this.hill).length;
      if (come > 0) g.siege!.city.call(this.hill, come, 3.6 + (was ? 0.5 : 0), { t: 150 }, (n) => n.role !== 'physician' || !this.plague.sick().length);
      if (was === 0) {
        this.crowd = g.villagers.filter((v) => !v.work && !v.hide && !(v.lie! > 0)).sort((a, b) => a.pos.distanceTo(this.hill) - b.pos.distanceTo(this.hill)).slice(0, 10);
        this.crowd.forEach((v, i) => {
          const a = i / 10 * Math.PI * 2 + 0.3, ring = 5.2 + (i % 2) * 0.9;
          v.work = { to: new THREE.Vector3(HILL.x + Math.cos(a) * ring, 0, HILL.z + Math.sin(a) * ring), look: this.hill, sp: 2.3 };
        });
      }
    }
  }
  private disperse(): void {
    for (const v of this.crowd) if (v.work?.look === this.hill) { v.work = undefined; v.wait = Math.random() * 3; }
    this.crowd = [];
    for (const n of this.g.npcs) if (n.errand?.look === this.hill) n.errand.t = Math.min(n.errand.t, Math.random() * 2);
  }

  /** How much of the crowd is with you before anybody has said a word. */
  opening(): number {
    const g = this.g;
    return Math.max(4, Math.round(9 + (g.path === 'wanderer' ? g.trust * 0.16 : g.awe * 0.2) - this.taken() * 2.5 - this.suspicion * 0.1 + (g.granary >= 20 ? 5 : 0) + this.tries * 9));
  }

  /** Three people get up, one after another, each with something they are afraid of. */
  private speak(): void {
    const g = this.g, near = g.npcs.filter((n) => n.task === 'errand' && n.errand?.look === this.hill && n.role !== 'physician');
    const pool = near.length >= 3 ? near : g.npcs.filter((n) => n.task !== 'ill' && !n.inside && n.role !== 'physician');
    const first = pool.find((n) => n.role === 'baker' || n.role === 'builder') ?? pool[0];
    const second = pool.find((n) => n !== first && n.role === 'firekeeper') ?? pool.find((n) => n !== first) ?? first;
    const third = pool.find((n) => n !== first && n !== second && n.role === 'scribe') ?? pool.find((n) => n !== first && n !== second) ?? second;
    this.fear(0, [first, second, third], this.opening());
  }

  /** What each is afraid of, and what you have to say to it. An answer weighs what you have really done, and no more. */
  private fears(who: Npc[]): { text: string; say: { label: string; k: number; back: string; no?: string; then?: () => void }[] }[] {
    const g = this.g, asc = g.path === 'ascendant', had = g.npcs.find((n) => this.plague.of(n).s === ILL.had) ?? null;
    const lived = this.plague.people().filter((p) => this.plague.of(p).s === ILL.had).length;
    const doctor = g.npcs.find((n) => n.role === 'physician')?.name ?? 'the physician';
    return [
      {
        text: `${who[0].name} does not come up to the stone, only turns round where they are. "There was no fever here. Then we opened the gate, and they came in with their goats and their tents, and <b>now there is fever.</b> I am not a cruel person. Put them back outside, and shut it."`,
        say: [
          { label: 'Tell them what the sick said when you asked where they drink', k: 21, no: this.asked ? undefined : 'you never asked them', back: '"I asked them where they drink. Not where they come from. <b>They all said the same well.</b>" Heads turn, one after another, toward the harbour side. The farm people at the back have stopped looking at the ground.' },
          { label: 'Tell them about the man on the quay', k: 14, back: '"It came off a ship. I held his head." Somebody who was on the quay that morning says, "That is true. I was there. I ran."' },
          { label: 'Ask who will bring in their barley, with the farmers dead', k: 5, back: 'A few of them laugh, not kindly. "What barley?" says somebody. All of you look at the smoke.' },
        ],
      },
      {
        text: `${who[1].name} has been waiting for this. "It is not the farmers, and it is not the water. It is <b>us</b>. When did the temple last have an ox? We were proud, and we were rich, and we were told. We should be up there on our knees, all of us, tonight, together."`,
        say: [
          { label: had ? `Ask ${had.name} to stand up` : 'Point to the ones who had it, and are on their feet', k: 21, no: lived ? undefined : 'nobody has got over it yet', back: `${had ? `${had.name} gets up` : 'Two of them get up'}, thin as a rake, not sure where to look. "I had it. They boiled my water and they kept me out in the wind. I prayed too." A pause. "<b>I don't know which it was. I'd do both.</b>"` },
          { label: `Tell them to pray, and to wash their hands first, as ${doctor} does`, k: 14, back: `"Go up and pray. Go a few at a time, and wash before you do." ${who[1].name} was ready for an argument, and has to think. "There is nothing wrong with washing," they say.` },
          asc
            ? { label: 'Say that the god is not angry, and that you would know', k: 19, back: 'Nobody breathes. Then a woman near the front puts her forehead on the ground, and it goes back through the crowd like wind through barley. <b>Nobody up here will ask about the water again. They will ask you.</b>', then: () => { g.dependence += 6; } }
            : { label: 'Ask what a god would want with a well', k: -6, back: 'It gets one laugh, from somebody very young. Then it is so quiet that you can hear the flags on the ships. That was the wrong thing to say.' },
        ],
      },
      {
        text: `${who[2].name} speaks quietly, and everyone hears it. "You kneel beside them. You carry them. You have had your hands on every one of them, and I have never once heard you cough. <b>What are you?</b>"${asc ? ' It is not quite an accusation. They would like it to be true.' : ' The people nearest you have moved, a little.'}`,
        say: [
          { label: `Tell them you have carried ${this.led} of them, and ask who will carry the next`, k: 21, no: this.led >= CARRY ? undefined : 'you have carried too few to say it', back: `"I have carried ${this.led} of them up there. I could use another pair of hands." Nobody moves. Then somebody at the back says, "I'll do it," in the voice of a person who already wishes they hadn't. And then somebody else.` },
          { label: `Tell them ${doctor} has not coughed either, and why`, k: 14, back: `"Nor has ${doctor}. Boiled water. Clean hands. It isn't a secret, I have been telling anyone who stands still." ${doctor} holds up two very red, very clean hands.` },
          asc
            ? { label: 'Say: you know what I am', k: 20, back: '"Yes," says somebody, very low. <b>It is what they wanted. You can feel the whole hill let go of something, and hand it to you.</b>', then: () => { g.dependence += 8; g.addAwe(5); } }
            : { label: 'Tell them the truth: you don\'t know how to explain it', k: 11, back: `"I don't know how to tell you. I would, if I did. I am not doing it to you." ${who[2].name} looks at you for a long time. "That is the first thing anyone has said up here today that I believe."`, then: () => { g.trust = Math.min(100, g.trust + 5); } },
        ],
      },
    ];
  }

  private mood(k: number): string {
    return k >= CARRIED ? 'Most of the hill is with you.' : k >= CARRIED - 14 ? 'It is close to half of them now.' : k >= 24 ? 'Perhaps a third of them are with you.' : 'Very few of them will meet your eye.';
  }

  private fear(i: number, who: Npc[], sway: number): void {
    const g = this.g, f = this.fears(who)[i], n = who[i];
    g.modal = true;
    g.guest = n;
    g.ui.openDialogue(`${n.name}, before the assembly`, `${f.text}<br><small>${this.mood(sway)}</small>`, [
      ...f.say.map((o) => ({
        label: o.label, disabled: o.no, fn: () => {
          o.then?.();
          const now = sway + o.k;
          g.ui.openDialogue(`${n.name}, before the assembly`, `${o.back}<br><small>${this.mood(now)}</small>`, [{ label: i < 2 ? 'Hear the next' : 'Let them vote', fn: () => (i < 2 ? this.fear(i + 1, who, now) : this.count(now)) }]);
        },
      })),
      ...(i ? [] : [{ label: 'Not yet', fn: () => g.closeDialogue() }]),
    ]);
  }

  private count(sway: number): void {
    const g = this.g, wand = g.path === 'wanderer';
    g.closeDialogue();
    if (sway >= CARRIED) {
      this.vote = 1;
      this.disperse();
      g.divergence += 6;
      if (wand) { g.trust = Math.min(100, g.trust + 10); this.suspicion = Math.max(0, this.suspicion - 40); } else g.addAwe(6);
      g.ui.toast('The hands go up, and somebody counts them, and then counts them again. <b>The farm people stay. The well stays shut. The ward gets firewood, and turns are drawn for carrying.</b> Nobody cheers. They go down the hill talking, which they had stopped doing.', 'big');
      g.later(() => g.ui.toast('One of the guard is waiting for you at the bottom. "That is the inside settled. <b>They want to know about the outside.</b> At the country gate, when you can."'), 7000);
      return;
    }
    this.tries++;
    this.voteDay = g.day + 1;
    this.disperse();
    const grain = Math.min(6, g.granary);
    g.granary -= grain;
    if (wand) g.trust = Math.max(0, g.trust - 6); else g.addAwe(-4);
    this.plague.budget += 2;
    g.ui.toast(`The hands go up, and they are not for you. All of them will go to the temple tonight, together, shoulder to shoulder, and burn grain for the god${grain ? ` <b>(−${grain} grain)</b>` : ''}. <b>More of them will be sick for it.</b> "Say it again tomorrow," somebody tells you on the way down. "Some of us were listening."`, 'big');
  }

  /* ------------------------------------------------------------ the war */

  private fit(): Npc[] { return this.g.npcs.filter((n) => n.role === 'soldier' && n.task !== 'ill' && n.task !== 'recover' && n.task !== 'down' && this.plague.of(n).s !== ILL.coming); }

  private askWar(): void {
    const g = this.g, fit = this.fit(), n = fit[0] ?? g.npcs.find((o) => o.task !== 'ill' && !o.inside) ?? g.npcs[0];
    const none = fit.length ? undefined : 'nobody in the guard is fit to go';
    g.modal = true;
    g.guest = n;
    if (n.task === 'wander') { n.target = null; n.face = Math.atan2(g.ppos.x - n.pos.x, g.ppos.z - n.pos.z); }
    const go = (lead: boolean) => {
      g.closeDialogue();
      if (lead && g.command !== 1) g.ui.toast(g.siege!.city.accept(n), 'big');
      else if (!lead) g.command = g.command === 1 ? 1 : 2;
      this.war = WAR.sally;
      g.divergence += 2;
      if (!lead) g.ui.toast('"At first light, then." They look younger than they did a moment ago. <b>Somebody finds you a shield.</b>', 'big');
    };
    g.ui.openDialogue(`${n.name}, at the country gate`, `From here you can see it: three farms burning, and men sitting in the shade beside them, in no hurry. "Every morning they come a little closer, and shout," ${n.name} says. "<b>We can stay in and let them.</b> Then whoever is still out there comes in tonight, and we are packed tighter than we are now. <b>Or we go out at first light</b>, while they are still finding their boots. There are ${fit.length || 'none'} of us fit to."`, [
      { label: 'Hold the walls <small>(nobody fights; more people inside, and the sickness has more to feed on)</small>', fn: () => { g.closeDialogue(); this.hold(); } },
      { label: `Go out and lead them <small>(they do what you shout)</small>`, disabled: none ?? (g.might >= MIGHT_COMMAND || g.command === 1 ? undefined : `they do not know you as a fighter yet: Might ${Math.round(g.might)}/${MIGHT_COMMAND}`), fn: () => go(true) },
      { label: 'Go out, and stand in the line <small>(if it goes badly, some of them will not come back)</small>', disabled: none, fn: () => go(false) },
      { label: 'Give me a moment', fn: () => g.closeDialogue() },
    ]);
  }

  private hold(): void {
    const g = this.g;
    this.war = WAR.hold;
    this.farm = LATE;
    this.comeIn(this.lateOnes(LATE));
    this.plague.surge(8);
    g.divergence += 4;
    g.food = Math.max(0, g.food - 6);
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 3);
    g.ui.toast('The bar goes across behind the last of them: an old man, his daughters, a boy with a goat kid down his shirt. <b>Nobody will die outside the wall tomorrow.</b> Inside it there is no room left to lie down in without touching somebody.', 'big');
  }

  private sally(): void {
    const g = this.g, f = this.field();
    g.transition(() => {
      if (g.dead || this.war !== WAR.sally) return;
      if (g.phase > 0.1) g.day++;
      g.phase = 0.085;
      g.armed = true;
      g.wearShield();
      g.ppos.copy(f.gate).addScaledVector(f.out, 9);
      g.world.resolve(g.ppos, 0.45);
      g.ppos.y = heightAt(g.ppos.x, g.ppos.z);
      g.pface = Math.atan2(f.out.x, f.out.z);
      g.siege!.sally({ ...f, done: (won, down, killed) => this.back(won, down, killed) });
      g.ui.toast(`First light. The gate shuts behind you, because it has to. Through the smoke, men are getting up and reaching for their shields. <b>Click</b> to strike, hold for a heavy blow, <b>R</b> to raise your shield, <b>Space</b> to spring aside. Stay close to the line: they hold while you are there.${g.command === 1 ? ' <b>Orders: 1 hold, 2 advance, 3 back to the gate, 4 form on me.</b>' : ''}`, 'big');
    });
  }

  /** The field is decided. Losing costs lives and grain, and never the run. */
  private back(won: boolean, down: Npc[], killed: number): void {
    const g = this.g, wand = g.path === 'wanderer';
    if (won) {
      this.war = WAR.won;
      this.plague.surge(3);
      const grain = Math.min(8, Math.max(0, g.grainCap() - g.granary));
      g.granary += grain;
      g.divergence += 6;
      g.addMight(12);
      if (wand) g.trust = Math.min(100, g.trust + 8); else g.addAwe(6);
      g.ui.toast(`They are gone over the rise, and nobody chases them. ${killed} of them stay here. Behind you the gate opens, and people come out with buckets, for the fires, and then with sickles, for what is left <b>(+${grain} grain)</b>.${down.length ? ` ${down.map((n) => n.name).join(' and ')} will need carrying.` : ' All of yours are on their feet.'} <b>Tonight some of them can sleep outside the wall.</b>`, 'big');
      return;
    }
    this.war = WAR.lost;
    const dead: string[] = [];
    const risk = [...down, ...g.npcs.filter((n) => n.role === 'soldier' && !down.includes(n))].slice(0, 2);
    for (const n of risk) if (this.plague.fell(n)) { dead.push(n.name); this.fallen++; }
    this.plague.surge(5);
    const grain = Math.min(8, g.granary);
    g.granary -= grain;
    g.addMight(-4);
    if (wand) g.trust = Math.max(0, g.trust - 5); else g.addAwe(-4);
    g.ui.toast(`The gate opens as far as it must, and shuts. Outside, they are cheering. ${dead.length ? `<b>${dead.join(' and ')} did not come back.</b> ` : ''}They take the carts that were waiting on the road${grain ? ` <b>(−${grain} grain)</b>` : ''}. By noon they have asked for a truce to give back the dead, and it is granted. It is always granted.`, 'big');
  }

  /* ------------------------------------------------------------ it is over */

  private breaks(): void {
    const g = this.g;
    this.broken = 1;
    g.divergence += 5;
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 6);
    g.siege!.city.call(g.world.firePos, 6, 4.5, { t: 45 });
    g.ui.toast('A day goes by, and nobody new sits down against a wall. Then another. The pyre by the ward has gone out, and nobody lights it again. <b>People are standing in the street in the sun, with their doors open behind them, not doing anything.</b> It has gone.', 'big');
  }

  /** A quiet one. */
  feast(): void {
    const g = this.g, dead = this.plague.dead, more = this.taken() - (dead.length - this.fallen);
    g.feasted = true;
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 12); else g.dependence += 4;
    for (const n of g.npcs) if (n.task === 'shelter') g.unshelter(n);
    const names = dead.length > 1 ? `${dead.slice(0, -1).join(', ')} and ${dead.at(-1)}` : dead[0];
    g.ui.toast(names || more > 0
      ? `Nobody makes a speech. ${names ? `<b>${names}.</b> ` : ''}${more > 0 ? `${names ? 'And then' : 'There are'} ${more === 1 ? 'one' : more} whose names not everyone knew, so each is said twice. ` : ''}The bread goes round. Somebody has set out bowls for them, and nobody takes the bowls away.`
      : 'Nobody makes a speech. They go round the fire saying each other\'s names, and <b>everybody answers.</b> It takes a while for people to believe it. In every other city on this sea, they are still burning the dead.', 'big');
    g.later(() => g.ui.toast('There is still time here: a second physician, somebody to teach the young ones, grain in the store. Once they can manage without you, go in and rest, and let the years pass.'), 7500);
    g.gather(null, 'bread');
  }

  private updateShip(dt: number): void {
    const g = this.g;
    if (g.mode === 'play' && g.met && this.sea !== SEA.shore && !g.isNight()) this.shipT += dt;
    if (this.ship === SHIP.none) {
      if (this.shipT < 20) return;
      this.ship = SHIP.coming; this.shipT = 0;
      g.ui.toast('A shout from the wall over the harbour: <b>a sail, from the south.</b> People get up to look. Grain, somebody says. Or news.', 'big');
    }
    const k = this.ship === SHIP.coming ? smoothstep(0, 1, this.shipT / 16) : 1;
    this.boat.visible = true;
    this.boat.position.copy(this.boatAt).addScaledVector(this.seaward, (1 - k) * 70);
    this.boat.position.y = WATER_Y + 0.05 + Math.sin(g.elapsed * 1.2) * 0.06;
    this.boat.rotation.z = Math.sin(g.elapsed) * 0.025;
    if (this.ship === SHIP.coming && this.shipT > 16) {
      this.ship = SHIP.tied; this.shipT = 0;
      this.land(false);
      g.ui.toast('She is alongside. One man comes down onto the quay, takes a few steps, and stops. <b>Then the people who came to meet the ship start walking backwards.</b>', 'big');
      g.siege!.city.call(this.quay, 3, 4.2, { t: 40, fear: 0.35 });
    }
    if (this.ship === SHIP.seen && this.shipT > 30) {
      this.ship = SHIP.ashore;
      this.dropSailor();
      this.plague.begin();
      g.ui.toast('The sailor died before the tide turned. And now there is somebody sitting against a wall by the harbour gate, and somebody in the next street. <b>It is inside.</b>', 'big');
    }
    this.moveSailor(dt);
  }

  private land(already: boolean): void {
    const rig = M.makeHuman({ skin: 0xa06a44, fur: 0x8a7a60, hair: 0x1e1712, beard: true, female: false, scale: 0.97 });
    this.g.outdoor.add(rig.root);
    this.sailor = { rig, from: this.quay.clone().addScaledVector(this.seaward, 5), to: this.quay, t: already ? 99 : 0 };
  }
  private dropSailor(): void { this.sailor?.rig.root.removeFromParent(); this.sailor = null; }

  private moveSailor(dt: number): void {
    const s = this.sailor;
    if (!s) return;
    s.t += dt;
    const k = Math.min(1, s.t / 5), p = s.from.clone().lerp(s.to, k), lie = smoothstep(8.5, 10.5, s.t);
    const root = s.rig.root;
    root.rotation.order = 'YXZ';
    root.position.set(p.x, Math.max(heightAt(p.x, p.z), WATER_Y + 0.3) + lie * 0.16, p.z);
    root.rotation.set(-lie * Math.PI / 2 * 0.96, Math.atan2(-this.seaward.x, -this.seaward.z), 0);
    M.animateHuman(s.rig, s.t * 2, k < 1 ? 1 : 0, dt, 0, { tired: k < 1 ? 0 : 1 - lie, squat: smoothstep(6.5, 8, s.t) * (1 - lie), hit: s.t < 7 ? 0 : Math.max(0, Math.sin(s.t * 0.9) - 0.8) });
  }

  /* ------------------------------------------------------------ things to do */

  interactions(cand: Cand): void {
    const g = this.g, inv = g.inv, pos = g.ppos;
    if (!g.met) return;
    if (g.siege!.alarm) return;
    this.plague.interactions(cand);
    if (this.cistern && !this.vote) {
      const d = this.hill.distanceTo(pos);
      if (d < 4) cand(d - 2.2, 1.8, () => ({
        id: 'assembly', label: 'Get up on the stone and speak', hold: 1.2, act: 'orate',
        disabled: g.isNight() ? 'they meet by daylight' : g.day < this.voteDay ? 'they will hear you again tomorrow' : this.here() < 5 && this.crowdT < 40 ? 'they are still coming up the hill' : undefined,
        action: () => this.speak(),
      }), 'assembly');
    }
    if (this.vote && this.war === WAR.none || this.war === WAR.sally) {
      const d = Math.hypot(this.country.x - pos.x, this.country.z - pos.z);
      if (d < 5.5) cand(-1, 3, () => (this.war === WAR.none
        ? { id: 'war', label: 'Look out at the burning farms with the guard', hold: 1, action: () => this.askWar() }
        : {
          id: 'sally', label: 'Wait here for first light, and go out with them', hold: 1.6,
          disabled: this.fit().length ? undefined : 'nobody in the guard is fit to go', action: () => this.sally(),
          alt: { label: 'Send them home, and bar the gate', action: () => this.hold() },
        }), 'war');
    }
    if (this.ship === SHIP.tied && this.sailor && this.sailor.t > 9) {
      const d = this.quay.distanceTo(pos);
      cand(d - 1.5, 1.6, () => ({ id: 'sailor', label: 'Kneel down by the sailor', hold: 1.5, act: 'gather', action: () => this.kneel() }), 'sailor');
    }
    if (this.taught() && !this.ward) {
      const d = Math.hypot(WARD_AT.x - pos.x, WARD_AT.z - pos.z), ok = inv.stick >= WARD.stick && inv.grass >= WARD.grass;
      if (d < 7) cand(1, 2, () => ({
        id: 'ward', label: 'Lay out the fever ward here, away from the houses', hold: 4, act: 'build',
        disabled: ok ? undefined : `needs ${WARD.stick} sticks + ${WARD.grass} dry grass (${Math.min(inv.stick, WARD.stick)}/${WARD.stick}, ${Math.min(inv.grass, WARD.grass)}/${WARD.grass})`, action: () => this.build(),
      }), 'ward');
    }
    if (this.ship < SHIP.ashore) return;
    this.wells.forEach((p, i) => {
      const d = p.distanceTo(pos);
      if (d > 3.2) return;
      if (i === this.bad && this.found && !this.shut) cand(d - 1.6, 1.6, () => ({ id: 'well5', label: 'Take off the rope and cover the well over', hold: 3, act: 'build', action: () => this.close() }), 'well5');
      else if (i === 1 && this.shut && !this.cistern) {
        const ok = inv.clay >= 2 && inv.stick >= 3;
        cand(d - 1.6, 1.6, () => ({
          id: 'cistern', label: 'Line the cistern, and put a lid on it', hold: 3.5, act: 'mold',
          disabled: ok ? undefined : `needs 2 clay + 3 sticks (${Math.min(inv.clay, 2)}/2, ${Math.min(inv.stick, 3)}/3)`, action: () => this.line(),
        }), 'cistern');
      } else if (!this.found) cand(d - 1.2, 2, () => ({ id: 'well5', label: `Draw a bucket from ${WELL_NAME[i]}, and look at it`, hold: 1.6, act: 'pull', action: () => this.look(i) }), 'well5');
    });
  }

  private kneel(): void {
    const g = this.g;
    this.ship = SHIP.seen; this.shipT = 0;
    this.touch++;
    g.divergence += 1;
    g.ui.toast(`He is burning hot, and his eyes are red. He wants water, and when you give him some he cannot keep it. "Half of us," he says. "Before we saw land." ${g.path === 'ascendant' ? 'Behind you they are waiting for you to make him stand up.' : '"Come away from him," somebody calls to you. Nobody comes closer to say it.'}`, 'big');
  }

  private build(): void {
    const g = this.g;
    g.inv.stick -= WARD.stick; g.inv.grass -= WARD.grass;
    this.ward = 1;
    this.wardObj.visible = true;
    g.grow(this.wardObj);
    g.divergence += 4;
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 6); else g.dependence += 2;
    g.refreshHeld();
    g.ui.toast('Twelve beds, an arm\'s length and a half between them, with the wind going through. <b>Upwind of nobody.</b> Now bring the sick here. They will not come on their own.', 'big');
  }

  private look(i: number): void {
    const g = this.g;
    if (i !== this.bad) { g.ui.toast(`Cold, and clear to the bottom of the bucket. Whatever it is, it is not in ${WELL_NAME[i]}.`); return; }
    this.found = 1;
    g.ui.toast(`Cloudy, with a skin on it. You walk round behind the well, uphill, and there it is: <b>the tents have dug their latrine twenty steps away.</b> Everyone who drinks from ${WELL_NAME[i]} is drinking that.`, 'big');
  }

  private close(): void {
    const g = this.g;
    this.shut = 1;
    this.lids[this.bad].visible = true;
    g.grow(this.lids[this.bad]);
    g.divergence += 3;
    g.ui.toast(`You coil the rope over your shoulder and drag the cover across. A woman with an empty jar watches you do it. "And what do we drink?" <b>It is a fair question. The cistern at the fountain house is cracked, and open to the sky.</b>`, 'big');
  }

  private line(): void {
    const g = this.g;
    g.inv.clay -= 2; g.inv.stick -= 3;
    this.cistern = 1;
    this.cover.visible = true;
    g.grow(this.cover);
    g.divergence += 3;
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 6); else g.dependence += 2;
    g.refreshHeld();
    g.ui.toast('Clay into every crack, and a lid that shuts. The first jar comes out so clean that people pass it round to look at. <b>Nobody has to drink from the ground any more.</b>', 'big');
  }

  /** Where the present goal is, for the compass. */
  goal(id: string | undefined): { label: string; pos: THREE.Vector3 } | null {
    const at = (label: string, pos: THREE.Vector3) => ({ label, pos }), pl = this.plague;
    switch (id) {
      case 'meet': return this.sea ? at('Harbour gate', this.harbour) : null;
      case 'country': return at('Country gate', this.country);
      case 'quay': return at('Quay', this.quay);
      case 'ward': return this.g.inv.stick >= WARD.stick && this.g.inv.grass >= WARD.grass ? at('Fever ward', new THREE.Vector3(WARD_AT.x, 0, WARD_AT.z)) : null;
      case 'carry': {
        const p = pl.sick().filter((o) => pl.of(o).bed < 0).sort((a, b) => a.pos.distanceTo(this.g.ppos) - b.pos.distanceTo(this.g.ppos))[0];
        return p ? at('Someone sick', p.pos) : null;
      }
      case 'well': return this.found ? at('Fouled well', this.wells[this.bad]) : at('Well', this.wells.reduce((a, b) => (b.distanceTo(this.g.ppos) < a.distanceTo(this.g.ppos) ? b : a)));
      case 'cistern': return at('Fountain house', this.wells[1]);
      case 'assembly': return this.g.day >= this.voteDay ? at('Voting hill', this.hill) : null;
      case 'war': return at('Country gate', this.country);
      case 'sally': return at(this.g.siege!.alarm ? 'Line' : 'Country gate', this.g.siege!.field?.line ?? this.country);
      case 'break': {
        const p = pl.sick().sort((a, b) => a.pos.distanceTo(this.g.ppos) - b.pos.distanceTo(this.g.ppos))[0];
        return p ? at('Someone sick', p.pos) : null;
      }
      case 'feast': return at('Fire', this.g.world.firePos);
    }
    return null;
  }

  /* ------------------------------------------------------------ 430 to 48 BCE */

  /** The centuries are going by: the war, the ship and the smoke of 430 are over. */
  private years = false;
  private fleet: { o: THREE.Object3D; sail: boolean; x: number; z: number; yaw: number }[] = [];
  private paving: THREE.InstancedMesh | null = null;

  skipLines(wand: boolean): [number, string][] {
    const g = this.g, lost = this.taken();
    return [
      [0, this.war === WAR.won ? 'They do not come back the next summer. They come back the one after.' : this.war === WAR.lost ? 'The truce lasts until the graves are dug. In the spring they are back in the fields, burning.' : 'In the autumn the army goes home. In the spring it is back. It is like that for years.'],
      [2.6, wand ? 'They build the ward again in stone. You scrub its floor for three lifetimes, under five names.' : 'They build the ward again in stone, and call it yours. The sick sleep on its floor, and some of them get well.'],
      [5.2, 'The war takes twenty-seven years, and the city loses it. It has to pull down its own wall, while somebody plays the flute.'],
      [8, g.has('teacher') ? 'Then it builds the wall up again. The school fills a shelf with scrolls, then a room, then a house. People cross the sea to read them.' : 'Then it builds the wall up again. There are books here, in a few private houses. When a house burns, so do they.'],
      [10.6, 'A new power comes over the sea from the west. It burns nothing. It counts the harbour, and builds a road to it.'],
      [13, this.cistern ? 'It brings water down from the mountains on arches, all the way to the fountain house. The lid on the cistern is still the same shape.' : 'It asks which of the wells is good. Nobody is quite sure.'],
      [15.8, lost > 3 ? 'Oil, marble, grain, letters. A rich port again, and in somebody else\'s empire. It took a hundred years just to fill the empty houses.' : 'Oil, marble, grain, letters. It is a rich port, in somebody else\'s empire. And that empire is about to go to war with itself.'],
    ];
  }

  /** What the years build, decided by what was taught here. Times are seconds into the skip. */
  plan(): [number, () => void][] {
    const g = this.g, w = g.world, f = w.firePos, ev: [number, () => void][] = [], s = g.siege!;
    const up = (name: M.Place5, x: number, z: number, yaw: number, r = 0, y = heightAt(x, z) - 0.05) => {
      const o = M.make5(name);
      o.position.set(x, y, z);
      o.rotation.y = yaw;
      g.outdoor.add(o);
      w.statics.add(o);
      if (r) w.block(x, z, r);
      g.grow(o);
      return o;
    };
    const lost = this.taken();
    let shelf: [number, number] | null = null, water: ReturnType<City5['course']> | null = null;

    // First what ends, and the ground for the big things, while there is still room for them.
    ev.push([0.3, () => {
      this.years = true;
      this.smoke.mesh.visible = this.boat.visible = this.pyre.visible = false;
      this.dropSailor();
      for (const h of this.homes) { h.o.visible = false; w.unblock(h.x, h.z); }
      this.homes = [];
      if (this.cistern) {
        water = this.course();
        for (const p of water.bays) w.addSoft(p.x, p.z, 1.9);
        w.addSoft(water.end.x, water.end.z, 3);
      }
      // The library: inside the wall if there is room for it, else in the fields just outside, but never through the wall.
      if (g.has('teacher')) {
        for (const r of [7, 6.4, 5.8]) shelf ??= this.openGround(16, WALL_R - 9, r);
        shelf ??= this.openGround(WALL_R + 11, WALL_R + 34, 7);
      }
      if (shelf) w.addSoft(shelf[0], shelf[1], 7);
      // Nothing goes up in front of the fountain house or the ward: the ending is played there (finale.ts).
      for (const p of [this.wells[1], WARD_AT]) { const t = toCamp(p); for (const d of [6, 11]) w.addSoft(p.x + Math.sin(t) * d, p.z + Math.cos(t) * d, 5); }
    }]);
    // The farms come back, more of them if nobody was still outside to burn them.
    const farms = (here.burnt ?? []).slice(0, this.war === WAR.lost ? 2 : 4);
    farms.forEach((b, i) => [-1, 1].forEach((k) => ev.push([1.6 + i * 0.5 + (k + 1) * 0.1, () => g.addField(b.x + k * 3.6, b.z + k * 1.2)])));
    if (this.plague.dead.length) ev.push([1.4, () => { // their names, where the pyre was
      const o = M.makeStele(), p = this.pyre.position;
      o.position.copy(p);
      o.rotation.y = toCamp(p);
      g.outdoor.add(o);
      w.statics.add(o);
      w.block(p.x, p.z, 0.8);
      g.grow(o);
    }]);
    if (this.ward) ev.push([2.8, () => { this.wardObj.visible = false; up('stoa', WARD_AT.x, WARD_AT.z, toCamp(WARD_AT), 2.4); }]);
    if (g.done.has('favor:olive')) ev.push([1, () => {
      const sp = g.hutSpot(5, 16, 1.6);
      if (!sp) return;
      const o = M.makeTree(Math.random, () => 'olive');
      o.position.set(sp[0], heightAt(sp[0], sp[1]), sp[1]);
      g.outdoor.add(o);
      w.block(sp[0], sp[1], 0.6);
      g.grow(o);
    }]);
    const houses = (g.has('builder') ? 14 : 7) - Math.min(5, lost >> 1);
    for (let i = 0; i < houses; i++) ev.push([3 + i * 0.6, () => { const sp = g.hutSpot(14, 54, 2.4); if (sp) g.placeHouse(sp[0], sp[1]); }]);
    const people = Math.max(4, 14 - lost + (this.cistern ? 4 : 0));
    for (let i = 0; i < people; i++) ev.push([3.4 + i * 0.6, () => { const a = Math.random() * Math.PI * 2; g.addVillager(new THREE.Vector3(f.x + Math.cos(a) * 14, 0, f.z + Math.sin(a) * 14)); }]);
    if (g.has('teacher')) ev.push([8.4, () => { if (shelf) up('library', shelf[0], shelf[1], Math.atan2(f.x - shelf[0], f.z - shelf[1]), 5.4); }]);

    // The empire: its road, from the plain to the gate and on to the landing; its water; its ships.
    ev.push([10.7, () => this.pave()]);
    for (const far of [9, 41]) ev.push([11.6 + far / 40, () => { const p = this.outside(far), o = this.field().along; up('milestone', p.x + o.x * 2.7, p.z + o.z * 2.7, Math.atan2(-o.x, -o.z), 0.4); }]);
    if (this.cistern) ev.push([12.9, () => {
      if (!water) return;
      up('aqueduct_end', water.end.x, water.end.z, toCamp(water.end), 1.5);
      water.bays.forEach((p) => { w.clearLand(p.x, p.z, 2.4); up('aqueduct', p.x, p.z, p.yaw, 1.1, p.y); });
    }]);
    const inward = Math.atan2(s.breach.x - LAKE.x, s.breach.z - LAKE.z);
    const shore = (da: number, r: number) => ({ x: LAKE.x + Math.sin(inward + da * ARC) * r, z: LAKE.z + Math.cos(inward + da * ARC) * r });
    for (const k of [-1, 1]) ev.push([11 + k * 0.3, () => { const p = shore(k * 0.24, LAKE.r + 1.5), o = M.makePier(); o.position.set(p.x, WATER_Y + 0.75, p.z); o.rotation.y = inward + k * 0.24 * ARC + Math.PI; g.outdoor.add(o); w.statics.add(o); g.grow(o); }]);
    for (const k of [13, -13, 20]) ev.push([11.4 + Math.abs(k) / 20, () => {
      const want = this.harbour.clone().addScaledVector(s.out, -8).addScaledVector(s.along, k), h = this.roomAt(want.x, want.z, 3.4);
      if (h) up('warehouse', h.x, h.z, toCamp(h), 3);
    }]);
    ([[0.12, -7, false], [-0.13, -7, false], [0.36, -8, false], [-0.5, -34, true], [0.55, -46, true]] as [number, number, boolean][]).forEach(([da, r, sail], i) => ev.push([11.8 + i * 0.7, () => {
      const p = shore(da, LAKE.r + r), o = i === 0 ? M.make5('voyager') : M.makeTrader();
      const yaw = inward + da * ARC + (sail ? (i % 2 ? 0.9 : -0.8) : Math.PI);
      o.position.set(p.x, WATER_Y + 0.05, p.z);
      o.rotation.y = yaw;
      g.outdoor.add(o);
      g.grow(o);
      this.fleet.push({ o, sail, x: p.x, z: p.z, yaw });
    }]));
    return ev.sort((a, b) => a[0] - b[0]);
  }

  /** The line the water comes in by: from a tower beside the fountain house to the northern hills, the way with least standing in it. */
  private course(): { end: { x: number; z: number }; bays: { x: number; z: number; y: number; yaw: number }[] } {
    const w = this.g.world, c = this.wells[1], turn = toCamp(c);
    const end = { x: c.x - Math.cos(turn) * 4.6, z: c.z + Math.sin(turn) * 4.6 }, top = heightAt(end.x, end.z) + 7.05;
    let best: { x: number; z: number; y: number; yaw: number }[] = [], bad = Infinity;
    for (let a = -Math.PI / 2 - 0.8; a < -Math.PI / 2 + 1; a += 0.05) {
      const bays: typeof best = [];
      let n = 0;
      for (let i = 0; i < 26; i++) {
        const d = 1.6 + i * 6, x = end.x + Math.cos(a) * d, z = end.z + Math.sin(a) * d, y = top + i * 0.05;
        if (!w.isClear(x, z, 1.1)) n++;
        bays.push({ x, z, y, yaw: -a });
        if (heightAt(x + Math.cos(a) * 6, z + Math.sin(a) * 6) > y - 0.4) break; // into the hillside
      }
      if (bays.length === 26) n += 6;
      if (n < bad) { bad = n; best = bays; }
    }
    return { end, bays: best };
  }

  /** Fitted stone, out across the plain from the country gate, and down from the harbour gate to the ships. */
  private pave(): void {
    const g = this.g, w = g.world, f = this.field(), slab = M.make5('road_slab'), mats: THREE.Matrix4[] = [];
    const lay = (from: THREE.Vector3, dir: THREE.Vector3, d0: number, d1: number) => {
      const e = new THREE.Euler(0, 0, 0, 'YXZ');
      for (let d = d0; d < d1; d += 2) {
        const x = from.x + dir.x * d, z = from.z + dir.z * d, y0 = heightAt(x - dir.x, z - dir.z), y1 = heightAt(x + dir.x, z + dir.z);
        if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 1.5) break; // not by height: the ground at the harbour gate lies lower than the sea does
        e.set(-Math.atan2(y1 - y0, 2), Math.atan2(dir.x, dir.z), 0);
        mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, (y0 + y1) / 2 + 0.02, z), new THREE.Quaternion().setFromEuler(e), new THREE.Vector3(1, 1, 1)));
        w.clearLand(x, z, 2.2);
      }
    };
    lay(f.gate, f.out, -10, 66);
    lay(this.harbour, this.quay.clone().sub(this.harbour).setY(0).normalize(), -10, this.quay.distanceTo(this.harbour) - 4);
    const im = this.paving = new THREE.InstancedMesh(slab.geometry, slab.material, mats.length);
    mats.forEach((m, i) => im.setMatrixAt(i, m));
    im.receiveShadow = true;
    im.computeBoundingSphere();
    g.outdoor.add(im);
  }

  /** The ships of 48 BCE, on the water. */
  private ride(): void {
    const now = this.g.elapsed;
    this.fleet.forEach((s, i) => {
      const k = s.sail ? Math.min(26, this.sailT * 1.1) : 0;
      s.o.position.set(s.x + Math.sin(s.yaw) * k, WATER_Y + 0.05 + Math.sin(now * 1.2 + i * 2) * 0.06, s.z + Math.cos(s.yaw) * k);
      s.o.rotation.z = Math.sin(now + i) * 0.025;
    });
  }
  private sailT = 0;

  /** Every frame of the skip: the wall coming down and going up again, the road being laid; and the last part of it looks out over the harbour. */
  skipShot(t: number, dt: number, pos: THREE.Vector3, look: THREE.Vector3): number {
    const g = this.g, f = g.world.firePos, o = g.siege!.out, wall = g.cityWall;
    if (wall) {
      const up = 1 - 0.7 * smoothstep(5.4, 7.2, t) * (1 - smoothstep(8.6, 11.6, t));
      for (const m of wall.meshes) m.count = Math.floor(wall.total * up);
    }
    if (this.paving) this.paving.count = Math.max(1, Math.floor(this.paving.instanceMatrix.count * smoothstep(10.7, 14, t)));
    if (this.fleet.length) this.sailT += dt;
    this.ride();
    pos.set(f.x + o.x * 30, f.y + 23, f.z + o.z * 30);
    look.copy(this.quay).addScaledVector(this.seaward, 16);
    return smoothstep(15.2, 17.4, t);
  }

  /** Skipped early: everything in place at once. */
  finishYears(): void { if (this.paving) this.paving.count = this.paving.instanceMatrix.count; }

  summaryRows(row: (k: string, v: string) => string): string {
    const g = this.g, all = g.npcs.length + g.villagers.length, lost = this.taken();
    const doctors = g.npcs.filter((n) => n.role === 'physician').length;
    return row('Physicians trained', String(doctors))
      + row('Died of the sickness', lost ? `${lost}${this.plague.dead.length ? `, whose names are cut in stone` : ''}` : `Nobody, of ${all}`)
      + row('Clean water', this.cistern ? 'The fouled well closed, the cistern covered' : 'No')
      + row('The assembly', this.vote ? (this.tries ? `Won, after ${this.tries === 1 ? 'one bad day' : `${this.tries} bad days`}` : 'Won at the first hearing') : 'Never faced')
      + row('The war', this.war === WAR.won ? 'Went out, and broke the siege' : this.war === WAR.lost ? `Went out, and lost${this.fallen ? ` ${this.fallen}` : ''}` : 'Stayed behind the walls')
      + row('A school', g.has('teacher') ? 'Yes' : 'No');
  }

  /* ------------------------------------------------------------ saves */

  save(): Save5 { return { n: Object.fromEntries(KEEP.map((k) => [k, this[k]])), plague: this.plague.save() }; }

  /** Before a save's people are laid over the town. */
  thin(s?: Save5): void {
    if (!s) return;
    this.walked = true;
    if (s.n.farm) this.lateOnes(s.n.farm);
    this.plague.thin(s.plague);
  }

  /** After it. */
  restore(s?: Save5): void {
    if (!s) return;
    for (const k of KEEP) if (typeof s.n[k] === 'number') this[k] = s.n[k];
    if (this.sea === SEA.shore) this.bySea();
    this.wardObj.visible = !!this.ward;
    this.lids[this.bad].visible = !!this.shut;
    this.cover.visible = !!this.cistern;
    for (const c of this.carts) if (!c.parked) c.park();
    if (this.ship === SHIP.tied || this.ship === SHIP.seen) this.land(true);
    this.plague.restore(s.plague);
  }
}
