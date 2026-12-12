import * as THREE from 'three';
import { World, Pickup } from './world';
import * as M from './models';
import { heightAt, smoothstep, mulberry32, WATER_Y, ARRIVAL as ARRIVAL_XZ } from './noise';
import { UI, DialogueOption } from './ui';
import { Input } from './input';
import { settings, onSettings, Settings } from './settings';
import { writeSlot, SlotId } from './saves';
import { Grass } from './grass';
import { glacial, yearAt, ICE_SKIP } from './climate';
import { snowLine, Snowfall } from './snow';
import { Interior, InteriorKind, Painting, buildCave, buildHut, disposeInterior, animateInterior, clampInterior, INTERIOR_ORIGIN } from './interiors';

export type Path = 'wanderer' | 'ascendant';
type Role = 'none' | 'firekeeper' | 'hunter' | 'hideworker' | 'builder' | 'farmer' | 'baker' | 'potter' | 'scribe' | 'smith' | 'wheelwright';
type Task = 'wander' | 'tend' | 'relight' | 'hunt' | 'feast' | 'watch' | 'practice' | 'farm' | 'assail' | 'flee' | 'shelter' | 'startle' | 'guard' | 'approach';
type Skill = 'fire' | 'spear' | 'hide' | 'shelter' | 'sow' | 'grind' | 'pottery' | 'write' | 'smelt' | 'wheel';
export type Inv = {
  stick: number; grass: number; flint: number; spear: number; raw: number; cooked: number; hide: number;
  grain: number; clay: number; digstick: number; bread: number;
  stylus: number; tablet: number; ore: number; copper: number;
};
const EMPTY_INV: Inv = {
  stick: 0, grass: 0, flint: 0, spear: 0, raw: 0, cooked: 0, hide: 0, grain: 0, clay: 0, digstick: 0, bread: 0,
  stylus: 0, tablet: 0, ore: 0, copper: 0,
};

interface Interaction {
  id: string;
  label: string;
  hold?: number;
  disabled?: string;
  action: () => void;
  /** How you look doing it: held for a hold, played once for a press. */
  act?: M.Act;
  /** A second choice on the same thing, on F: usually the 2879 way of doing it, which they will see. */
  alt?: { label: string; disabled?: string; action: () => void };
}

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
/** How much of a run an NPC's speed is: walking below 3.4 m/s, a full run by 4.6. */
const npcRun = (sp: number) => Math.max(0, Math.min(1, (sp - 3.4) / 1.2));
const DAY_LENGTH = 210; // seconds per in-game day
const NIGHT_START = 0.7;
const TRUST_FIRE = 40;
const TRUST_HUNT = 50;
const TRUST_HIDE = 55;
const TRUST_SHELTER = 60;
/** Where the tribe's first huts go, around the edge of camp. */
const HUT_PLOTS: [number, number][] = [[-9.5, 4], [9.5, 4.5], [-7.5, 10.5], [7.5, 10.5]];
/** Over-the-shoulder aim camera (always on): the mouse turns you and pitches the view, WASD walks and strafes. */
const CAM_DIST = 4.4;          // outdoors, before scroll zoom
const CAM_DIST_IN = 3.2;       // indoors
const CAM_SHOULDER = 0.9;      // sideways offset over the right shoulder
const CAM_EYE_Y = 1.75;        // pivot height above the feet
const CAM_FOV = 55;            // play view; the orbit shots keep 40
const CAM_SENS = 0.0024;
const PITCH_MIN = -0.35, PITCH_MAX = 1.05;
const SKIP_LEN = 19; // seconds the time skip lasts (Epoch I's, with its ice ages, runs to the end of ICE_SKIP)
const COLD_SKY = new THREE.Color(0xc4d0d8);
interface Mammoth { rig: M.MammothRig; a: number; r: number; walkT: number; grow: number; down: number }
const TRUST_SOW = 25;
const TRUST_GRIND = 35;
const TRUST_POT = 45;
const GROW_TIME = 90;  // seconds for a sown field to ripen
const MAX_FIELDS = 10; // fields the farmers keep during play
const TRUST_WRITE = 30;
const TRUST_WHEEL = 40;
const TRUST_SMELT = 50;
const THEFT_TIME = 45;  // seconds between grain going missing while nobody keeps records
const SCRIBE_TIME = 30; // seconds for one scribe to fill a tablet
const MAX_ARCHIVE = 24;
const MAX_CARTS = 4;
/** Awe at which they stop seeing a stranger and start seeing a god (the Ascendant's path). */
const AWE_GOD = 50;
/** ...and the point below which a god can become a person again. */
const AWE_HUMAN = 30;
/** Envy at which someone decides you have to go. */
const ENVY_ATTACK = 60;
const GRAVITY = 22;
const JUMP_V = 7.2;
/* Stamina: about 6 s of flat-out sprint from full; it starts coming back STAMINA_DELAY s after you stop. */
const RUN_DRAIN = 16;
const STAMINA_REGEN = 24;
const STAMINA_REGEN_MOVING = 13;
const STAMINA_DELAY = 0.7;
/** Winded until stamina is back to this. */
const WIND_BACK = 35;
const JUMP_COST = 6;
/** How long a click's throw or thrust animation plays. */
const THROW_T = 0.45;
const SPEAR_SPEED = 30;
const SPEAR_GRAVITY = 6;
/** Where the time gate drops you in Epoch I. */
const ARRIVAL = new THREE.Vector3(ARRIVAL_XZ.x, 0, ARRIVAL_XZ.z);export type EpochNo = 1 | 2 | 3;
const ERAS: Record<EpochNo, { title: string; year: string; from: number; to: number }> = {
  1: { title: 'Epoch I — Spark', year: 'c. 800,000 BCE', from: 800_000, to: 10_000 },
  2: { title: 'Epoch II — The First Harvest', year: 'c. 10,000 BCE', from: 10_000, to: 3_500 },
  3: { title: 'Epoch III — Marks in Clay', year: 'c. 3,500 BCE', from: 3_500, to: 1_200 },
};
const ROLE_NAME: Record<Role, string> = {
  none: '', firekeeper: 'Firekeeper', hunter: 'Hunter', hideworker: 'Hide-worker', builder: 'Builder',
  farmer: 'Farmer', baker: 'Baker', potter: 'Potter', scribe: 'Scribe', smith: 'Smith', wheelwright: 'Wheelwright',
};
const ROLE_ICON: Record<Role, string> = {
  none: '', firekeeper: '🔥 ', hunter: '🗡 ', hideworker: '🧵 ', builder: '🛖 ', farmer: '🌾 ', baker: '🍞 ', potter: '🏺 ',
  scribe: '📜 ', smith: '⚒ ', wheelwright: '☸ ',
};

/** What a save remembers: enough to rebuild the valley at the start of an epoch. */
export interface SaveData {
  epoch: EpochNo;
  path: Path;
  awe?: number;
  dressed?: 'coat' | 'hide';
  /** Lights left in the 2879 lighter you carry into this epoch (0: spent, or left behind in the pack). */
  lighter?: number;
  divergence: number;
  dependence: number;
  progress: number[];
  /** Roles held at the end of the previous epoch. */
  roles: string[];
}
export const SAVE_KEY = 'epoch.save';
/** How many times the 2879 lighter can be used, ever. */
const LIGHTER_MAX = 5;

/** A full save: everything needed to put you back mid-epoch (see Game.snapshot / Game.loadSnapshot). */
export interface Snapshot {
  v: 2;
  savedAt: number;
  playTime: number;
  epoch: EpochNo;
  path: Path;
  /** The start-of-epoch checkpoint that rebuilds the valley before the rest is laid over it (Epochs II and III). */
  base: SaveData;
  player: { x: number; z: number; face: number; pitch: number; hp: number; dressed: 'coat' | 'hide' };
  day: number;
  phase: number;
  stats: Record<string, number>;
  flags: Record<string, boolean>;
  inv: Inv;
  done: string[];
  npcs: { role: string; knowsFire: boolean; cloaked: boolean; talked: boolean; hp: number; x: number; z: number }[];
  huts: [number, number][];
  fields: { x: number; z: number; growth: number; sown: boolean }[];
  pots: number;
  carts: number;
  pack: [number, number] | null;
}
/** Numbers a Snapshot keeps by name. */
const SNAP_STATS = ['trust', 'awe', 'envy', 'divergence', 'dependence', 'food', 'campHides', 'fuel', 'granary', 'archive', 'stolen', 'rivalCd', 'lighterCharge'] as const;
const SNAP_FLAGS = ['met', 'seen', 'contacted', 'meatDelivered', 'cooked', 'feasted', 'hunted', 'fireBuilt', 'fireLit', 'everLit',
  'planted', 'harvested', 'baked', 'wrote', 'recorded', 'smelted', 'lighterOn'] as const;

interface CoachStep { cue: string; hint: string; ok: string; miss: string }
interface SkillDef {
  name: string;
  trust: number;
  needs: Partial<Inv>;
  needText: string;
  demo: string;
  demoHold: number;
  steps: CoachStep[];
}

/** Every lesson is: you demonstrate while they watch, then they try and you coach each step. */
const SKILLS: Record<Skill, SkillDef> = {
  fire: {
    name: 'making fire', trust: TRUST_FIRE, needs: { flint: 1, grass: 1 }, needText: '1 flint + 1 dry grass',
    demo: 'Demonstrate: strike flint into a bundle of dry grass', demoHold: 3,
    steps: [
      { cue: '%n taps the flint against the stone. Nothing happens.', hint: 'Show them: strike <b>down, at an angle</b>.', ok: 'A shower of sparks! %n gasps.', miss: '%n cracks their knuckles on the rock and yelps.' },
      { cue: 'The sparks scatter onto bare dirt.', hint: 'Show them: <b>aim into the grass</b>.', ok: 'A spark lands in the tinder and glows red.', miss: 'The sparks die on the ground.' },
      { cue: 'The ember smoulders. %n blows hard at it.', hint: 'Tell them: <b>slow, gentle breath</b>.', ok: 'A tiny flame blooms in %n\'s hands!', miss: 'Too hard. The ember blows out.' },
    ],
  },
  spear: {
    name: 'hunting with a stone-tipped spear', trust: TRUST_HUNT, needs: { spear: 1 }, needText: 'a stone-tipped spear (press C)',
    demo: 'Demonstrate: stalk a deer and bring it down with the spear', demoHold: 0,
    steps: [
      { cue: '%n grips the spear by the tip like a club.', hint: 'Show them: hold it at the <b>balance point</b>.', ok: '%n slides their hands to the middle. It sits right.', miss: '%n swings it and nearly hits Bru.' },
      { cue: '%n charges at the stump, shouting.', hint: 'Show them: <b>low and quiet</b>, stay downwind.', ok: '%n creeps forward without a sound.', miss: 'The shout echoes across the meadow. Every deer would be gone.' },
      { cue: '%n is close now, spear raised.', hint: 'Tell them: <b>strike now</b>.', ok: 'The spear bites deep into the wood!', miss: '%n hesitates and the moment passes.' },
    ],
  },
  hide: {
    name: 'working hides', trust: TRUST_HIDE, needs: { hide: 1, flint: 1 }, needText: '1 hide + 1 flint',
    demo: 'Demonstrate: scrape the hide clean with a flint edge', demoHold: 3,
    steps: [
      { cue: '%n scrapes the fur side of the hide.', hint: 'Show them: scrape the <b>inside</b>, where the fat is.', ok: 'Long clean strokes. The fat peels away.', miss: '%n gouges a hole in the hide.' },
      { cue: 'The hide is drying into a stiff board.', hint: 'Show them: <b>stretch and work it</b> while it dries.', ok: 'The hide softens in %n\'s hands.', miss: 'It cracks along one edge.' },
      { cue: '%n holds the soft hide, unsure what it is for.', hint: 'Show them: <b>wrap it around the shoulders</b>.', ok: '%n wraps it on and grins. Warm!', miss: '%n wears it on their head.' },
    ],
  },
  shelter: {
    name: 'building shelters', trust: TRUST_SHELTER, needs: { stick: 3, hide: 1 }, needText: '3 sticks + 1 hide',
    demo: 'Demonstrate: lean poles into a frame and wrap it in hide', demoHold: 3.5,
    steps: [
      { cue: '%n stands the poles up one at a time. They keep falling over.', hint: 'Show them: <b>lean them together</b> and tie the tops.', ok: 'The poles lock together into a cone.', miss: 'The whole frame collapses on %n.' },
      { cue: 'The hide flaps loose in the wind.', hint: 'Show them: <b>weigh the edges down with stones</b>.', ok: 'The hide pulls tight and stays put.', miss: 'A gust tears the hide off and across the camp.' },
      { cue: '%n has covered it completely. There is no way in.', hint: 'Show them: leave a <b>doorway away from the wind</b>.', ok: '%n crawls inside and laughs. Out of the wind at last!', miss: '%n cuts the door facing straight into the wind.' },
    ],
  },
  sow: {
    name: 'sowing grain', trust: TRUST_SOW, needs: { grain: 2 }, needText: '2 wild grain (and your digging stick)',
    demo: 'Demonstrate: break the soil with the digging stick and press seeds into it', demoHold: 3,
    steps: [
      { cue: '%n scatters the seeds across the hard ground.', hint: 'Show them: <b>break the soil first</b> with the stick.', ok: '%n drives the stick in and turns the earth over. Dark, soft soil.', miss: 'Birds swoop down and eat every seed.' },
      { cue: '%n jams the seeds deep, a whole fistful in one hole.', hint: 'Show them: <b>one seed, a finger deep</b>, in a line.', ok: 'Neat rows of little holes, one seed each.', miss: 'The seeds rot together in a clump.' },
      { cue: '%n walks away. The sun is hot and the soil is drying.', hint: 'Tell them: <b>bring water</b> and keep the weeds out.', ok: '%n comes back with a dripping skin of water and pulls the weeds.', miss: 'The soil cracks dry. Nothing sprouts.' },
    ],
  },
  grind: {
    name: 'grinding and baking', trust: TRUST_GRIND, needs: { grain: 2 }, needText: '2 grain',
    demo: 'Demonstrate: grind grain on a flat stone and bake it on the hearth', demoHold: 3,
    steps: [
      { cue: '%n bites a raw seed and spits it out. Too hard.', hint: 'Show them: <b>rub the husks off</b> between your palms first.', ok: 'The chaff blows away. Clean grain is left.', miss: '%n chews until their jaw aches.' },
      { cue: '%n pounds the grain with a rock, and it flies everywhere.', hint: 'Show them: <b>push and pull</b> the hand stone across the flat one.', ok: 'A fine pale flour gathers at the end of the stone.', miss: 'Grain bounces into the dirt.' },
      { cue: 'A wet lump of dough sits on a hot stone. %n stares at it.', hint: 'Tell them: <b>flip it before it burns</b>.', ok: 'A round flatbread, brown and crisp. %n tears it in half to share.', miss: 'Black smoke. It is charcoal now.' },
    ],
  },
  pottery: {
    name: 'making pots', trust: TRUST_POT, needs: { clay: 2 }, needText: '2 clay (from the bank by the western rocks)',
    demo: 'Demonstrate: coil clay into a pot and fire it in the embers', demoHold: 3.5,
    steps: [
      { cue: '%n squeezes a lump of clay into a bowl. The walls tear.', hint: 'Show them: <b>roll long coils</b> and stack them in rings.', ok: 'The coils rise into a round belly.', miss: 'The pot slumps into a flat cake.' },
      { cue: 'Gaps between the coils. Water would pour straight out.', hint: 'Show them: <b>smooth the joins</b> with wet fingers.', ok: 'The walls are smooth inside and out.', miss: 'A crack runs down the side.' },
      { cue: '%n shoves the wet pot straight into the flames.', hint: 'Tell them: <b>dry it in the sun first</b>, then fire it slowly.', ok: 'It comes out of the embers red and ringing when tapped. A real pot!', miss: 'It bursts with a crack, spraying shards.' },
    ],
  },
  write: {
    name: 'keeping records', trust: TRUST_WRITE, needs: { clay: 1 }, needText: '1 clay (and your stylus)',
    demo: 'Demonstrate: press marks for jars of grain into a wet clay tablet', demoHold: 3,
    steps: [
      { cue: '%n scratches a long wobbly picture of a jar. It takes ages.', hint: 'Show them: <b>one quick wedge</b> stands for one jar.', ok: '%n presses the reed in: tik, tik, tik. Three jars.', miss: 'The picture of the jar is lovely, and uses up the whole tablet.' },
      { cue: '%n makes forty wedges for forty jars, in one long row.', hint: 'Show them: a <b>round mark is ten</b>.', ok: 'Four round marks. Forty jars, in a moment.', miss: '%n loses count at twenty-six and starts again.' },
      { cue: 'The tablet is full of numbers. Whose grain is it?', hint: 'Tell them: <b>add a sign for the name</b>.', ok: '%n adds a little sign for each family. Nobody can argue with that.', miss: '%n draws a face. It looks like everyone.' },
    ],
  },
  smelt: {
    name: 'smelting copper', trust: TRUST_SMELT, needs: { ore: 2, stick: 2 }, needText: '2 copper ore + 2 sticks for charcoal',
    demo: 'Demonstrate: pack ore and charcoal into the kiln and pump the fire white-hot', demoHold: 3.5,
    steps: [
      { cue: '%n piles the green rocks on an ordinary cooking fire.', hint: 'Show them: it needs the <b>closed kiln</b> and charcoal.', ok: 'Ore and charcoal go in layers, and the kiln door is sealed with clay.', miss: 'The rocks just get warm. %n burns a finger.' },
      { cue: 'The kiln glows orange, but nothing melts.', hint: 'Show them: <b>blow air in</b> through a reed pipe, steady and long.', ok: 'The fire roars white. Something inside begins to drip.', miss: '%n blows so hard they get dizzy and sit down.' },
      { cue: 'Bright beads of metal shine in the ash. %n reaches for them.', hint: 'Tell them: <b>let it cool</b>, then pour it into a mould next time.', ok: 'A lump of red metal, heavy and cold. %n bites it, and grins.', miss: '%n grabs it bare-handed. A blister, and a lesson.' },
    ],
  },
  wheel: {
    name: 'making wheels', trust: TRUST_WHEEL, needs: { stick: 4 }, needText: '4 sticks',
    demo: 'Demonstrate: peg planks into a disc and set it on an axle', demoHold: 3,
    steps: [
      { cue: '%n tries to roll a square plank. It flops over.', hint: 'Show them: <b>pin three planks together</b> and cut a circle.', ok: 'A rough disc, almost round. %n rolls it across the square and laughs.', miss: 'The planks split along the grain.' },
      { cue: '%n nails the wheel straight to the cart. It cannot turn.', hint: 'Show them: a <b>hole in the middle</b>, around a smooth axle.', ok: 'The wheel spins freely around the axle.', miss: 'The wheel sticks, squeals and stops.' },
      { cue: 'The cart is loaded with grain. %n gets in front to push.', hint: 'Tell them: <b>an ox pulls</b>, you steer.', ok: 'The cart creaks off toward the storehouse with ten sacks on it. Ten!', miss: '%n pushes until their face goes purple.' },
    ],
  },
};

/** What teaching (and practising) each skill looks like. */
const SKILL_ACT: Record<Skill, M.Act> = {
  fire: 'flint', spear: 'strike', hide: 'scrape', shelter: 'build', sow: 'sow',
  grind: 'grind', pottery: 'mold', write: 'write', smelt: 'pump', wheel: 'hammer',
};

/** Epoch II: the tribe's great-great-(...)-grandchildren. */
const TRIBE2: [string, number, number, number, boolean][] = [
  ['Ashi', 0xb07a52, 0x7a5a3c, 0x2a1e16, false],
  ['Neb', 0x9c6a45, 0x6e4a2e, 0x1e1712, true],
  ['Ruda', 0xc48a5e, 0x8a6239, 0x3a2618, false],
  ['Tamu', 0xa67248, 0x5c3d25, 0x2a1e16, true],
  ['Iska', 0xb98557, 0x94704a, 0x4a3020, false],
  ['Oren', 0xc79568, 0x664530, 0x1e1712, true],
  ['Lal', 0xb07a52, 0x7b5a3a, 0x3a2618, false],
  ['Juno', 0x9c6a45, 0x8a6a48, 0x2a1e16, true],
];

/** Epoch III: the town's people, generations after the first farmers. */
const TRIBE3: [string, number, number, number, boolean][] = [
  ['Abi', 0xb07a52, 0x9a8466, 0x1e1712, false],
  ['Sabu', 0x9c6a45, 0xc9b08a, 0x2a1e16, true],
  ['Ninsi', 0xc48a5e, 0xa8784e, 0x3a2618, false],
  ['Lugi', 0xa67248, 0x8a6a48, 0x1e1712, true],
  ['Mesha', 0xb98557, 0xb59a5a, 0x2a1e16, false],
  ['Tiru', 0xc79568, 0x7a5a3c, 0x3a2618, true],
  ['Gemi', 0xb07a52, 0xc0a07a, 0x2a1e16, false],
  ['Kalu', 0x9c6a45, 0x9c7a56, 0x1e1712, true],
  ['Ishi', 0xc48a5e, 0x8c5034, 0x4a3020, false],
];

interface Lesson {
  student: Npc;
  skill: Skill;
  stage: 'demo' | 'walk' | 'practice' | 'result';
  /** Spear lessons: the deer the student is stalking. */
  deer?: Deer;
  spot: THREE.Vector3;
  step: number;
  misses: number;
  t: number;
  zone: number;
  wait: number;
  hit: boolean;
  text: string;
}

function lerpAngle(a: number, b: number, t: number): number {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return a + d * Math.min(1, t);
}

class Npc {
  role: Role = 'none';
  knowsFire = false;
  talked = false;
  face = Math.random() * TAU;
  walkT = Math.random() * 10;
  target: THREE.Vector3 | null = null;
  wait = Math.random() * 3;
  task: Task = 'wander';
  phase = 0;
  timer = 0;
  work = 0;
  /** What `work` looks like (see M.Act). */
  act: M.Act = 'strike';
  /** How fast they moved this frame, for walk or run. */
  gait = 0;
  /** Recoil from a blow, 1 falling to 0. */
  flinch = 0;
  speed = 2 + Math.random() * 0.6;
  held: M.ItemKind | null = null;
  cloaked = false;
  job: FarmJob | null = null;
  farmT = Math.random() * 10;
  crouch = 0;
  hp = 100;
  /** Gone in to sleep: 'cave' (rig hidden, or lying inside while you are in there too) or a hut. */
  inside: 'cave' | Hut | null = null;
  /** Running for shelter from a predator, not just turning in for the night. */
  scared = false;
  /** Held reaction postures (see M.Pose), eased toward what the task wants each frame. */
  fear = 0;
  kneel = 0;
  squat = 0;
  /** Height off the ground in a jump, and the tuck that goes with it. */
  hop = 0;
  air = 0;
  /** The lighter: they go down on their knees instead of backing off. */
  awed = false;
  /** What a startle jumps back from (the fire if null), and what they do once they have landed. */
  scareFrom: THREE.Vector3 | null = null;
  after: 'shelter' | 'guard' | null = null;
  /** Coming over to you with something to say (null: the first meeting). */
  ask: string | null = null;
  /** Seconds left standing and staring at you. */
  gawk = 0;
  constructor(public name: string, public rig: M.HumanRig, public pos: THREE.Vector3, public label: HTMLDivElement) {}
}

type PredState = 'off' | 'roam' | 'stalk' | 'charge' | 'recover' | 'eat' | 'flee' | 'dead';

/** Wolves come down from the hills in a pack at night; a sabre-tooth cat hunts the eastern grassland by day. */
class Predator {
  face = Math.random() * TAU;
  walkT = Math.random() * 10;
  gallop = 0;
  target: THREE.Vector3 | null = null;
  wait = 0;
  state: PredState = 'off';
  /** Seconds left in the current state (stalk, charge, recover, eat, flee). */
  t = 0;
  hp: number;
  crouch = 0;
  lunge = 0;
  snarl = 0;
  dead = 0;
  deadT = 0;
  /** What it is after: you, or a deer. */
  prey: 'you' | Deer | null = null;
  /** Its place in the ring a pack keeps around the fire. */
  slot = 0;
  /** Seconds until it may hunt a deer again (the cat). */
  huntCd = 40 + Math.random() * 40;
  /** Seconds until it may bite again. */
  cool = 0;
  /** Set by predGo each frame it moves. */
  moving = false;
  speed = 0;
  readonly maxHp: number;
  constructor(public kind: M.PredatorKind, public rig: M.PredatorRig, public pos: THREE.Vector3) {
    this.maxHp = this.hp = kind === 'cat' ? 110 : 40;
  }
}

class Deer {
  face = Math.random() * TAU;
  target: THREE.Vector3 | null = null;
  wait = Math.random() * 4;
  alive = true;
  deadT = 0;
  flee = 0;
  fleeFrom = new THREE.Vector3();
  walkT = 0;
  /** 0 walking .. 1 galloping, eased. */
  gallop = 0;
  /** Killed by a thrown spear: lies there until someone butchers it. */
  carcass = false;
  /** Your spear is stuck in it (comes back when you butcher it). */
  spearIn = false;
  /** Being stalked by a student in a lesson: it keeps grazing. */
  held = false;
  constructor(public rig: M.DeerRig, public pos: THREE.Vector3, public home: THREE.Vector3, public range: number) {}
}

interface Field { rig: M.FieldRig; pos: THREE.Vector3; growth: number; sown: boolean }
interface FarmJob { kind: 'harvest' | 'sow' | 'new'; pos: THREE.Vector3; field?: Field }

interface Villager { rig: M.HumanRig; pos: THREE.Vector3; home: THREE.Vector3; target: THREE.Vector3 | null; wait: number; walkT: number; face: number }
interface Hut { obj: THREE.Group; pos: THREE.Vector3; door: THREE.Vector3; seed: number }

interface Hunt { deer: Deer; party: Npc[]; resolved: boolean; success: boolean; auto: boolean }
interface Particle { pos: THREE.Vector3; v: THREE.Vector3; life: number; max: number; color: THREE.Color }
interface Spear { obj: THREE.Object3D; pos: THREE.Vector3; vel: THREE.Vector3; by: 'you' | Npc; target?: Deer; lesson?: boolean }
/** Someone who has decided you are too powerful to live. */
/** `wind` counts up through a wind-up to the swing, then from -0.7 back to 0 while they recover; `swung` marks that recovery. */
interface Rival { n: Npc; stage: 'brood' | 'stalk' | 'flee'; t: number; hp: number; wind: number; swung?: boolean }

const TRIBE: [string, number, number, number, boolean][] = [
  ['Ka', 0xb07a52, 0x6e4a2e, 0x2a1e16, true],
  ['Mira', 0xc48a5e, 0x8a6239, 0x3a2618, false],
  ['Tor', 0x9c6a45, 0x5c3d25, 0x1e1712, true],
  ['Ena', 0xb98557, 0x7b5a3a, 0x4a3020, false],
  ['Bru', 0xa67248, 0x94704a, 0x2a1e16, true],
  ['Lio', 0xc79568, 0x664530, 0x3a2618, false],
];

export class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  world: World;
  ui = new UI();
  input = new Input();
  clock = new THREE.Timer();
  private sun: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private sky = { day: new THREE.Color(0x9fd0ea), dusk: new THREE.Color(0xf0a46a), night: new THREE.Color(0x0b1020) };
  private sunCol = { day: new THREE.Color(0xfff1d6), night: new THREE.Color(0x8fa6ff) };

  mode: 'title' | 'play' | 'skip' | 'end' = 'title';
  /** True while the intro cutscene runs with its own renderer: skip updating and drawing the valley. */
  suspended = false;
  /** The pause menu is open: the valley holds still behind it. */
  paused = false;
  /** Asked for the pause menu (lost the mouse grab, or pressed Esc / P with nothing else to close). */
  onPauseRequest: (() => void) | null = null;
  /** Seconds actually played across every session of this run. */
  playTime = 0;
  /** Set before a deliberate reload, so leaving the page does not autosave over what is being loaded. */
  skipExitSave = false;
  onDeathShown: (() => void) | null = null;
  private autosaveT = 0;
  private fov = CAM_FOV;
  private sens = CAM_SENS;
  private invertY = false;
  path: Path = 'wanderer';

  player: M.HumanRig;
  /** Your two looks: the 2879 coat, and the hide wrap packed to blend in. */
  private coatRig: M.HumanRig;
  private hideRig: M.HumanRig;
  dressed: 'coat' | 'hide' = 'coat';
  ppos = new THREE.Vector3(0, 0, 8);
  private pvy = 0;
  private grounded = true;
  crouching = false;
  private crouchAmt = 0;
  private throwT = 0;
  /** The last click: a throw, or a thrust at something in reach. */
  private throwKind: 'throw' | 'stab' = 'throw';
  private attackQueued = false;
  /** Sprinting drains it; out of it you are winded until it is back to WIND_BACK. */
  stamina = 100;
  private winded = false;
  private sinceRun = 99;
  private tiredAmt = 0;
  hp = 100;
  private hurtT = 99;
  dead = false;
  /** How godlike they think you are. Crossing AWE_GOD puts you on the Ascendant's path. */
  awe = 0;
  /** How much someone resents that. High enough and they come for you. */
  envy = 0;
  /** Lights left in the 2879 plasma lighter. It never recharges. */
  lighterCharge = LIGHTER_MAX;
  /** Carried (true) or left in the pack (false). The pack stays in Epoch I's valley, and the lighter with it. */
  lighterOn = true;
  private rival: Rival | null = null;
  private rivalCd = 90;
  /** First contact in this epoch: a choice about how you present yourself. */
  private contacted = false;
  private spears: Spear[] = [];
  private groundSpears: { obj: THREE.Object3D; pos: THREE.Vector3 }[] = [];
  private pack: { obj: THREE.Group; pos: THREE.Vector3 } | null = null;
  private arrival: { t: number; portal: M.PortalRig } | null = null;
  private hunted = false;
  pface = Math.PI;
  pwalk = 0;
  pwork = 0;
  /** What you are doing with your hands while pwork > 0. */
  private pact: M.Act = 'strike';
  /** A short action that plays out by itself (picking something up, feeding the fire, crafting). */
  private pshot: { act: M.Act; t: number; dur: number } | null = null;

  npcs: Npc[] = [];
  deer: Deer[] = [];
  preds: Predator[] = [];
  /** The day whose night the wolves have already come down on. */
  private wolfNight = -1;
  /** The day the cat was driven off or killed: it stays away until the next. */
  private catGone = -1;
  private catWarnT = 0;
  fire: M.FireRig;
  fireBuilt = false;
  fireLit = false;
  everLit = false;
  fuel = 0;

  inv: Inv = { ...EMPTY_INV };
  epoch: EpochNo = 1;
  /** Epoch II farming. */
  fields: Field[] = [];
  granary = 0;
  pots = 0;
  planted = false;
  harvested = false;
  baked = false;
  private bakeT = 0;
  private potT = 0;
  private eatT = 0;
  private quiet = { harvest: 0, bake: 0, theft: 0, scribe: 0 };
  /** Progress score of every finished epoch, in order. */
  private progressHist: number[] = [];
  /** Epoch III: the town. */
  private store: { obj: THREE.Group; pos: THREE.Vector3; door: THREE.Vector3 } | null = null;
  private kiln: { obj: THREE.Group; pos: THREE.Vector3 } | null = null;
  wrote = false;
  recorded = false;
  smelted = false;
  archive = 0;
  stolen = 0;
  carts: THREE.Group[] = [];
  private thiefT = 0;
  private scribeT = 0;
  private cartT = 0;
  private cityWall: { meshes: THREE.InstancedMesh[]; total: number; from: number } | null = null;
  private roads: { mesh: THREE.InstancedMesh; total: number; from: number } | null = null;
  food = 50;
  campHides = 0;
  lesson: Lesson | null = null;
  private hideT = 0;
  private autoHuntT = 0;
  private feastT = 0;
  private hungryDay = 0;
  private modal = false;
  private skipT = 0;
  private skipLines: [number, string][] = [];
  /** Everything outside. Detached from the scene while you are indoors, so none of it is drawn. */
  outdoor = new THREE.Group();
  interior: Interior | null = null;
  private busy = false;
  private returnPos = new THREE.Vector3();
  private returnFace = 0;
  huts: Hut[] = [];
  private buildT = 0;
  private growing: { o: THREE.Object3D; t: number }[] = [];
  private villagers: Villager[] = [];
  private extraFires: M.FireRig[] = [];
  private palisade: { shafts: THREE.InstancedMesh; tips: THREE.InstancedMesh; total: number; from: number } | null = null;
  private skipEvents: [number, () => void][] = [];
  private grass!: Grass;
  private snowfall!: Snowfall;
  /** 0..1: how deep in an ice age the time skip is (tints the sky). */
  private chill = 0;
  private mammoths: Mammoth[] = [];
  private mammothsGone = false;
  trust = 10;
  divergence = 0;
  dependence = 0;

  met = false;
  /** Someone in the tribe has laid eyes on you (before you have spoken to anyone). */
  seen = false;
  /** Seconds the guards hold their ground before the bravest comes to find out what you are. */
  private panicT = 0;
  /** Until someone comes over to talk to you of their own accord. */
  private askT = 70;
  meatDelivered = false;
  cooked = false;
  feasted = false;
  hunt: Hunt | null = null;
  spreadT = 0;

  phase = 0.1;
  day = 1;
  wasNight = false;
  elapsed = 0;
  zoom = 1;
  /** Aim camera: yaw uses the same convention as pface (forward = sin, cos); pitch > 0 looks down. */
  yaw = Math.PI;
  pitch = 0.28;
  private camDist = CAM_DIST;
  private userFreed = false;
  private lockTry = 0;

  private holdT = 0;
  private holdId = '';
  private dialogueNpc: Npc | null = null;
  private done = new Set<string>();
  private particles: Particle[] = [];
  private rng = mulberry32(7);
  private orbit = 0;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);

    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.Fog(0x9fd0ea, 70, 290);
    // Nothing past the fog's far edge can be seen, so the camera doesn't draw it (setFog keeps them together).
    this.camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 300);

    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a3b2a, 1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 150 });
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    this.scene.add(this.outdoor);
    this.world = new World(this.outdoor);
    // The settlement wears the grass away around the camp as it grows.
    this.grass = new Grass(this.outdoor, this.world, () => (this.epoch >= 3 ? 34 : this.epoch === 2 ? 20 : 0));
    this.snowfall = new Snowfall(this.outdoor);

    this.coatRig = M.makeHuman({ skin: 0xd9a77c, fur: 0, hair: 0x1c1a18, traveler: true, pack: false });
    this.hideRig = M.makeHuman({ skin: 0xd9a77c, fur: 0x7a5a3c, hair: 0x1c1a18, beard: false });
    M.addCloak(this.hideRig, 0x8a6a48);
    this.player = this.coatRig;
    this.scene.add(this.player.root);

    this.fire = M.makeFire(this.rng);
    this.fire.root.position.copy(this.world.firePos);
    this.outdoor.add(this.fire.root);

    const labels = document.getElementById('labels')!;
    TRIBE.forEach(([name, skin, fur, hair, beard], i) => {
      const rig = M.makeHuman({ skin, fur, hair, beard, female: !beard, scale: (beard ? 0.97 : 0.92) + (i % 3) * 0.03 });
      const a = (i / TRIBE.length) * TAU;
      const pos = new THREE.Vector3(Math.cos(a) * 5, 0, -4 + Math.sin(a) * 4);
      this.outdoor.add(rig.root);
      const label = document.createElement('div');
      label.className = 'label';
      labels.appendChild(label);
      this.npcs.push(new Npc(name, rig, pos, label));
    });

    // A small herd in the meadow by camp, and the big one out on the eastern grassland.
    const herds: [THREE.Vector3, number, number][] = [[this.world.meadow, 15, 4], [this.world.steppe, 30, 8]];
    for (const [home, range, count] of herds) {
      for (let i = 0; i < count; i++) {
        const rig = M.makeDeer(this.rng);
        const d = new Deer(rig, new THREE.Vector3(), home, range);
        d.pos.copy(this.herdPoint(d, 0.7));
        this.outdoor.add(rig.root);
        this.deer.push(d);
      }
    }

    // Three wolves and one sabre-tooth, kept out of sight until their time of day (see updatePredators).
    for (const kind of ['wolf', 'wolf', 'wolf', 'cat'] as M.PredatorKind[]) {
      const rig = M.makePredator(this.rng, kind);
      rig.root.visible = false;
      this.outdoor.add(rig.root);
      const p = new Predator(kind, rig, new THREE.Vector3());
      p.slot = this.preds.length;
      this.preds.push(p);
    }

    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
    this.setupMouseLook();
    onSettings((s) => this.applySettings(s));
    addEventListener('mousedown', (e) => {
      if (e.button === 0 && this.mode === 'play' && document.pointerLockElement === this.renderer.domElement) this.attackQueued = true;
    });
    addEventListener('wheel', (e) => {
      this.zoom = Math.min(1.7, Math.max(0.55, this.zoom * (1 + Math.sign(e.deltaY) * 0.08)));
    }, { passive: true });

    this.loop();
  }

  /* ============================================================ lifecycle */

  /**
   * Nobody picks a path any more: you come through the gate as yourself, and what you do decides whether they
   * see a stranger (the Wanderer) or a god (the Ascendant). `path` and `awe` are only passed when resuming.
   */
  start(quiet = false, path: Path = 'wanderer', awe = 0): void {
    this.path = path;
    this.awe = awe;
    this.trust = 10;
    this.mode = 'play';
    this.tryLock(); // start() runs inside a click, so the grab is allowed
    this.ui.show('hud');
    if (quiet) return;
    this.beginArrival();
  }

  /* ============================================================ arrival through the gate */

  private beginArrival(): void {
    const portal = M.makePortal();
    const at = ARRIVAL.clone();
    at.y = heightAt(at.x, at.z) + 1.9;
    portal.root.position.copy(at);
    portal.root.rotation.y = Math.atan2(this.world.firePos.x - at.x, this.world.firePos.z - at.z);
    portal.root.scale.setScalar(0.001);
    this.outdoor.add(portal.root);
    this.arrival = { t: 0, portal };
    // The pack lands a few steps from where you do.
    this.placePack(ARRIVAL.x + 2.2, ARRIVAL.z - 1.2);
    this.ppos.copy(at);
    this.pface = portal.root.rotation.y;
    this.yaw = this.pface;
    this.pitch = 0.2;
    this.player.root.visible = false;
  }

  private placePack(x: number, z: number): void {
    const pk = M.makePack();
    pk.position.set(x, heightAt(x, z), z);
    this.outdoor.add(pk);
    this.pack = { obj: pk, pos: pk.position.clone() };
  }

  /** Six seconds: the gate tears open, throws you out onto the grass, and closes behind you for good. */
  private updateArrival(dt: number): void {
    const A = this.arrival!;
    A.t += dt;
    const t = A.t, P = A.portal;
    const open = smoothstep(0, 1.1, t) * (1 - smoothstep(2.6, 3.3, t));
    P.root.scale.setScalar(Math.max(0.001, open * (1 + Math.sin(t * 30) * 0.03 * open)));
    P.arcs.forEach((a, i) => (a.rotation.z = t * (3 + i * 2) * (i % 2 ? 1 : -1)));
    P.disc.rotation.z = -t * 2;
    P.light.intensity = open * 40;
    if (open > 0.2 && Math.random() < dt * 30) this.spark(P.root.position.clone().setY(P.root.position.y - 1.2), Math.random() < 0.5 ? 0x9ff8ff : 0xffffff, 1);
    if (t > 2.6 && t < 3.3 && Math.random() < dt * 60) this.spark(P.root.position.clone().setY(P.root.position.y - 1.5), 0x9ff8ff, 1);
    const fwd = new THREE.Vector3(Math.sin(this.pface), 0, Math.cos(this.pface));
    if (t >= 1.2) {
      if (!this.player.root.visible) {
        this.player.root.visible = true;
        this.pvy = 3;
        this.grounded = false;
        for (let i = 0; i < 30; i++) this.spark(this.ppos, 0xffffff, 1);
      }
      if (!this.grounded) {
        this.ppos.addScaledVector(fwd, dt * 5);
        this.pvy -= GRAVITY * dt;
        this.ppos.y += this.pvy * dt;
        const g = heightAt(this.ppos.x, this.ppos.z);
        if (this.ppos.y <= g) { this.ppos.y = g; this.grounded = true; this.pvy = 0; this.crouchAmt = 1; }
      }
      // Landed hard: stay down a moment, then stand up.
      this.crouchAmt = this.grounded ? Math.max(0, this.crouchAmt - dt * 0.7) : 0;
      this.player.root.position.copy(this.ppos);
      this.player.root.position.y -= this.crouchAmt * M.CROUCH_DROP;
      this.player.root.rotation.y = this.pface;
      M.animateHuman(this.player, 0, 0, dt, 0, { crouch: this.crouchAmt, air: this.grounded ? 0 : 1 });
    }
    // Camera: a fixed shot from the side of the gate, easing into the over-the-shoulder view at the end.
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const base = P.root.position;
    const cine = base.clone().addScaledVector(fwd, 7.5).addScaledVector(side, 4.5).setY(base.y + 0.6);
    const look = base.clone().addScaledVector(fwd, 2.4).setY(base.y - 0.6);
    const blend = smoothstep(4.2, 6, t);
    this.yaw = this.pface;
    this.setFov(this.fov);
    if (blend > 0) {
      this.placeCamera(dt, false);
      const pp = this.camera.position.clone(), pq = this.camera.quaternion.clone();
      this.camera.position.copy(cine);
      this.camera.lookAt(look);
      this.camera.position.lerp(pp, blend);
      this.camera.quaternion.slerp(pq, blend);
    } else {
      this.camera.position.copy(cine);
      this.camera.lookAt(look);
    }
    if (t > 0.4 && t - dt <= 0.4) this.ui.toast('<b>Epoch I — Spark</b><br>c. 800,000 BCE. The machine can only send you back. You will not age, and you will live through every year until 2879.', 'big');
    if (t > 5.6 && t - dt <= 5.6) {
      this.ui.toast('A small tribe shelters in a cave in the valley over the ridge, to the north. <b>Your pack landed beside you.</b> How you walk in there is up to you. <i>(The compass at the top marks where to go.)</i>');
      setTimeout(() => this.ui.toast('They see what you do. Act like one of them and they will trust you. Use 2879 in front of them, and they will kneel, and someone will come to hate you for it.'), 4200);
    }
    const skip = this.input.wasPressed('enter') || this.input.wasPressed('escape');
    if (t >= 6 || skip) {
      P.root.removeFromParent();
      this.arrival = null;
      this.player.root.visible = true;
      this.ppos.y = heightAt(this.ppos.x, this.ppos.z);
      this.grounded = true;
      this.crouchAmt = 0;
      if (skip && t < 5.6) this.ui.toast('A small tribe shelters in a cave in the valley over the ridge, to the north. <b>Your pack landed beside you.</b>');
    }
  }

  /** Set by the playtester (src/playtest.ts): the clock stops and frames run only when it calls frame(). */
  manual = false;

  private loop = (): void => {
    requestAnimationFrame(this.loop);
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 0.05);
    if (this.manual) return;
    this.frame(dt);
  };

  /** One frame: simulate `dt` seconds, then draw (unless `draw` is false: the playtester skips drawing frames nobody sees). */
  frame(dt: number, draw = true): void {
    if (this.suspended) { this.input.endFrame(); return; } // the intro has the screen
    this.syncPointerLock();
    if (this.paused) { /* hold still; keep drawing */ }
    else if (this.mode === 'play') this.update(dt);
    else if (this.mode === 'skip') this.updateSkip(dt);
    else this.idle(dt);
    this.input.endFrame();
    this.world.statics.update(dt, this.camera.position);
    this.grass.update(dt, this.camera);
    M.updateLods(this.camera.position);
    if (draw) this.renderer.render(this.scene, this.camera);
  }

  /** Title / end screen: the world keeps living behind the menu. */
  private idle(dt: number): void {
    this.orbit += dt * 0.05;
    this.updateLighting();
    this.predatorsAway();
    for (const n of this.npcs) this.updateNpc(n, dt);
    for (const d of this.deer) this.updateDeer(d, dt);
    this.updateFire(dt);
    this.updateParticles(dt);
    this.updateSettlement(dt);
    const end = this.mode === 'end', town = this.huts.length > 4, e2 = end && this.epoch >= 2, e3 = end && this.epoch === 3;
    const c = e2 ? this.world.firePos.clone().lerp(this.world.meadow, e3 ? 0.15 : 0.3) : end ? this.world.firePos : this.world.camp;
    const r = e3 ? 72 : e2 ? 52 : end ? (town ? 30 : 14) : 34;
    this.setFov(40);
    this.camera.position.set(c.x + Math.cos(this.orbit) * r, c.y + (e3 ? 46 : e2 ? 34 : end ? (town ? 19 : 8) : 20), c.z + Math.sin(this.orbit) * r);
    this.camera.lookAt(c.x, c.y + 1, c.z);
    this.player.root.visible = this.mode === 'end';
    for (const n of this.npcs) n.label.style.display = 'none';
  }

  private update(dt: number): void {
    this.elapsed += dt;
    this.playTime += dt;
    this.tickAutosave(dt);
    // Esc stops a lesson first (handleKeys); with nothing to stop it opens the pause menu, as P always does.
    if (((this.input.wasPressed('escape') && !this.lesson) || this.input.wasPressed('p')) && this.wantsPause()) this.onPauseRequest?.();
    this.updateTime(dt);
    this.updateLighting();
    this.world.update(dt);
    if (this.arrival) this.updateArrival(dt);
    else if (this.dead) this.updateDeath(dt);
    else {
      this.player.root.visible = true;
      this.handleKeys();
      if (!this.talking() && !this.coaching() && !this.busy) this.updatePlayer(dt);
      else M.animateHuman(this.player, this.pwalk, 0, dt, this.coaching() ? 0 : this.pwork, { crouch: this.crouchAmt, act: this.pact, tired: this.tiredAmt });
    }
    this.attackQueued = false;
    this.updateSpears(dt);
    this.updateDanger(dt);
    this.updatePredators(dt);
    this.updateMeeting(dt);
    for (const n of this.npcs) this.updateNpc(n, dt);
    for (const d of this.deer) this.updateDeer(d, dt);
    this.updateFire(dt);
    this.updateSpread(dt);
    this.updateInteraction(dt);
    this.updateParticles(dt);
    this.updateObjectives();
    if (!this.arrival && !this.dead) this.updateCamera(dt);
    this.updateFood(dt);
    this.updateLesson(dt);
    this.updateHides(dt);
    this.updateAutoHunt(dt);
    this.updateBuilder(dt);
    if (this.epoch >= 2) this.updateFarming(dt);
    if (this.epoch === 3) this.updateTown(dt);
    this.updateSettlement(dt);
    if (this.interior) animateInterior(this.interior, this.elapsed);
    this.updateHud();
  }

  private talking(): boolean { return !!this.dialogueNpc || this.modal; }

  /* ============================================================ time & light */

  private daylight(): number {
    if (this.phase >= NIGHT_START) return 0;
    const s = this.phase / NIGHT_START;
    return smoothstep(0, 0.12, s) * (1 - smoothstep(0.88, 1, s));
  }

  isNight(): boolean { return this.daylight() < 0.12; }

  private updateTime(dt: number): void {
    this.phase += dt / DAY_LENGTH;
    if (this.phase >= 1) {
      this.phase -= 1;
      this.day++;
      this.ui.toast(`Dawn breaks — Day ${this.day}`);
    }
    const night = this.isNight();
    if (night && !this.wasNight) this.onNightfall();
    this.wasNight = night;
  }

  private onNightfall(): void {
    if (this.fireLit) {
      this.ui.toast('Night falls, but the tribe gathers around the fire. For the first time, the dark holds no terror.');
      if (this.path === 'wanderer') this.trust = Math.min(100, this.trust + 5);
    } else if (this.cloakedCount() >= 4) {
      this.ui.toast('No fire tonight, but wrapped in their new cloaks the tribe sleeps warm in the cave.');
    } else {
      this.ui.toast('Night falls. Without fire, the tribe huddles shivering in the cave.');
      if (this.path === 'wanderer' && this.everLit) this.trust = Math.max(0, this.trust - 5);
    }
  }

  private updateLighting(): void {
    if (this.interior) {
      // Indoors: only the hearth and a little light from the doorway.
      this.sun.intensity = 0.04;
      this.hemi.intensity = 0.55;
      (this.scene.background as THREE.Color).copy(this.interior.bg);
      (this.scene.fog as THREE.Fog).color.copy(this.interior.bg);
      return;
    }
    const dl = this.daylight();
    const s = Math.min(1, this.phase / NIGHT_START);
    const ang = s * Math.PI;
    const dir = dl > 0.05
      ? new THREE.Vector3(Math.cos(ang) * 0.8, Math.max(0.2, Math.sin(ang)), 0.45).normalize()
      : new THREE.Vector3(0.3, 0.85, 0.4).normalize();
    const focus = this.mode === 'play' ? this.ppos : this.world.camp;
    this.sun.position.copy(focus).addScaledVector(dir, 60);
    this.sun.target.position.copy(focus);
    this.sun.intensity = 0.25 + dl * 2.2;
    this.sun.color.copy(this.sunCol.night).lerp(this.sky.dusk, smoothstep(0, 0.4, dl)).lerp(this.sunCol.day, smoothstep(0.4, 1, dl));
    this.hemi.intensity = 0.2 + dl * 0.9;
    const bg = this.scene.background as THREE.Color;
    bg.copy(this.sky.night).lerp(this.sky.dusk, smoothstep(0, 0.35, dl)).lerp(this.sky.day, smoothstep(0.3, 1, dl));
    if (this.chill > 0) {
      // Ice-age skies: paler and greyer, with snow throwing light back up.
      bg.lerp(COLD_SKY, this.chill * 0.55 * (0.3 + 0.7 * dl));
      this.sun.color.lerp(COLD_SKY, this.chill * 0.3);
      this.hemi.intensity *= 1 + this.chill * 0.2;
    }
    (this.scene.fog as THREE.Fog).color.copy(bg);
  }

  /* ============================================================ player */

  private running = false;
  private pmoving = false;

  private updatePlayer(dt: number): void {
    const k = this.input.down;
    // Moves relative to where you're looking; you always face the aim direction.
    let fwd = 0, side = 0;
    if (k.has('w') || k.has('arrowup')) fwd += 1;
    if (k.has('s') || k.has('arrowdown')) fwd -= 1;
    if (k.has('a') || k.has('arrowleft')) side -= 1;
    if (k.has('d') || k.has('arrowright')) side += 1;
    const len = Math.hypot(fwd, side);
    const moving = len > 0;
    this.pface = lerpAngle(this.pface, this.yaw, 18 * dt);
    const wantRun = moving && k.has('shift') && fwd > 0;
    this.running = wantRun && !this.winded && this.stamina > 0;
    this.pmoving = moving;
    this.updateStamina(dt, wantRun);
    if (this.running) this.crouching = false; // breaking into a run stands you up
    this.crouchAmt += ((this.crouching && this.grounded ? 1 : 0) - this.crouchAmt) * Math.min(1, dt * 10);
    const wading = !this.interior && this.ppos.y < WATER_Y - 0.15;
    if (moving) {
      const sp = (this.crouching ? 2.4 : this.running ? 9 : 5.5) * (fwd < 0 ? 0.65 : fwd > 0 ? 1 : 0.85) * (wading ? 0.55 : 1);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
      this.ppos.x += ((fx * fwd + rx * side) / len) * sp * dt;
      this.ppos.z += ((fz * fwd + rz * side) / len) * sp * dt;
      // Running strides are longer than walking ones, so the legs turn over less per metre.
      if (this.grounded) this.pwalk += dt * sp * (this.running ? M.RUN_RATE : 1.6);
    }
    if (this.interior) clampInterior(this.interior, this.ppos, 0.45);
    else this.world.resolve(this.ppos, 0.45);
    const ground = this.interior ? 0 : heightAt(this.ppos.x, this.ppos.z);
    if (this.grounded && this.input.wasPressed(' ') && !wading) {
      this.pvy = JUMP_V;
      this.grounded = false;
      this.stamina = Math.max(0, this.stamina - JUMP_COST);
      this.sinceRun = 0;
      this.crouching = false;
    }
    if (!this.grounded) {
      this.pvy -= GRAVITY * dt;
      this.ppos.y += this.pvy * dt;
      if (this.ppos.y <= ground) { this.ppos.y = ground; this.grounded = true; this.pvy = 0; }
    } else this.ppos.y = ground;
    this.player.root.position.copy(this.ppos);
    this.player.root.position.y -= this.crouchAmt * M.CROUCH_DROP; // the gait's rise and fall is animateHuman's
    this.player.root.rotation.y = this.pface;
    if (this.pwork > 0) this.pwork += dt;
    this.throwT = Math.max(0, this.throwT - dt);
    const shot = this.pshot;
    if (shot && (shot.t += dt) >= shot.dur) this.pshot = null;
    const oneP = this.throwT > 0 ? 1 - this.throwT / THROW_T : undefined;
    M.animateHuman(this.player, this.pwalk, moving && this.grounded ? 1 : 0, dt, shot ? shot.t + 0.01 : this.pwork, {
      crouch: this.crouchAmt, air: this.grounded ? 0 : 1, run: this.running ? 1 : 0, tired: this.tiredAmt,
      act: shot ? shot.act : this.pact,
      throwP: this.throwKind === 'throw' ? oneP : undefined, stabP: this.throwKind === 'stab' ? oneP : undefined,
      hit: Math.max(0, 1 - this.hurtT / 0.35),
    });
  }

  /**
   * Sprinting burns stamina; it comes back once you ease off, faster standing still. Run it dry and you are winded:
   * no sprinting until it is back to WIND_BACK, and you stand bent over catching your breath.
   */
  private updateStamina(dt: number, wantRun: boolean): void {
    const wading = !this.interior && this.ppos.y < WATER_Y - 0.15;
    if (this.running) {
      this.stamina = Math.max(0, this.stamina - RUN_DRAIN * (wading ? 1.5 : 1) * dt);
      this.sinceRun = 0;
      if (this.stamina === 0) {
        this.winded = true;
        this.running = false;
        if (!this.done.has('windtip')) {
          this.done.add('windtip');
          this.ui.toast('<b>Out of breath.</b> You cannot sprint again until you have caught it.');
        }
      }
    } else if ((this.sinceRun += dt) > STAMINA_DELAY) {
      this.stamina = Math.min(100, this.stamina + (this.pmoving ? STAMINA_REGEN_MOVING : STAMINA_REGEN) * dt);
    }
    if (this.winded && this.stamina >= WIND_BACK) this.winded = false;
    // Breathing hard follows how empty you are, and lingers a little after.
    const want = this.winded ? 1 : wantRun ? 0 : Math.max(0, 1 - this.stamina / 45) * 0.6;
    this.tiredAmt += (want - this.tiredAmt) * Math.min(1, dt * 2);
  }

  /** Play a short action on the player: `act` for `dur` seconds. */
  private oneShot(act: M.Act, dur: number): void {
    this.pshot = { act, t: 0, dur };
  }

  private refreshHeld(): void {
    const i = this.inv;
    const e3 = this.epoch === 3;
    M.setHeld(this.player, i.digstick && this.epoch === 2 ? 'digstick'
      : e3 && i.tablet ? 'tablet' : e3 && i.copper ? 'copper' : e3 && i.ore ? 'ore' : e3 && i.stylus ? 'stylus'
        : i.spear ? 'spear' : i.bread ? 'bread' : i.cooked ? 'cooked'
          : i.raw ? 'meat' : i.grain ? 'sheaf' : i.stick ? 'stick' : null);
  }

  /* ============================================================ keys */

  private handleKeys(): void {
    const inp = this.input;
    if (this.busy) return;
    if (this.talking()) {
      for (let i = 1; i <= 6; i++) if (inp.wasPressed(String(i))) this.ui.chooseDialogue(i - 1);
      if (inp.wasPressed('escape')) this.closeDialogue();
      return;
    }
    if (this.coaching()) {
      if (inp.wasPressed('e') || inp.wasPressed(' ')) this.coachPress();
      return;
    }
    if (inp.wasPressed('escape') && this.lesson) this.cancelLesson();
    if (inp.wasPressed('q') && !this.interior) {
      this.crouching = !this.crouching;
      if (this.crouching && !this.done.has('crouchtip')) {
        this.done.add('crouchtip');
        this.ui.toast('Crouching. Deer only notice you when you are very close. <b>Q</b> to stand.');
      }
    }
    if (this.attackQueued) this.attack();
    if (inp.wasPressed('c')) {
      if (this.epoch === 3 && !this.inv.stylus) this.craftStylus();
      else if (this.epoch >= 2 && !this.inv.digstick) this.craftDigStick();
      else this.craftSpear();
    }
    if (inp.wasPressed('h')) this.sendHunt();
  }

  private craftSpear(): void {
    if (this.inv.stick < 1 || this.inv.flint < 1) {
      this.ui.toast('A spear needs <b>1 stick</b> and <b>1 flint</b>.');
      return;
    }
    this.inv.stick--;
    this.inv.flint--;
    this.inv.spear++;
    this.oneShot('knap', 1.1);
    this.ui.toast('You knap the flint to a point and bind it to the stick. <b>Spear crafted.</b>');
    this.refreshHeld();
  }

  private craftDigStick(): void {
    if (this.inv.stick < 1 || this.inv.flint < 1) {
      this.ui.toast('A digging stick needs <b>1 stick</b> and <b>1 flint</b> to weight and point it.');
      return;
    }
    this.inv.stick--;
    this.inv.flint--;
    this.inv.digstick = 1;
    this.oneShot('knap', 1.1);
    this.ui.toast('You lash a flint point to a stout stick. <b>Digging stick crafted.</b> (Press C again for a spear.)');
    this.refreshHeld();
  }

  private craftStylus(): void {
    if (this.inv.stick < 1) {
      this.ui.toast('A stylus needs <b>1 stick</b> (a reed would do) to cut a wedge-shaped tip.');
      return;
    }
    this.inv.stick--;
    this.inv.stylus = 1;
    this.oneShot('knap', 1.1);
    this.ui.toast('You trim a stick to a sharp, wedge-shaped tip. <b>Stylus made.</b> It presses neat marks into wet clay. (Press C again for a digging stick.)');
    this.refreshHeld();
  }

  /* ============================================================ interactions */

  private findInteraction(): Interaction | null {
    if (this.interior) return this.interiorInteraction();
    let best: (() => Interaction) | null = null;
    let bd = Infinity;
    // While E is held, the action in progress wins so a passer-by can't interrupt it.
    const holding = this.input.down.has('e') && this.holdT > 0;
    const cand = (d: number, max: number, make: () => Interaction, id?: string) => {
      if (d >= max) return;
      const score = holding && id === this.holdId ? -100 : d;
      if (score < bd) { bd = score; best = make; }
    };
    this.world.pickups.forEach((p, i) => {
      if (p.active) cand(p.pos.distanceTo(this.ppos), 2.0, () => this.pickupInteraction(p, i), 'p' + i);
    });
    this.npcs.forEach((n, i) => {
      if (!n.inside && n.rig.root.visible && n.task !== 'startle' && n.task !== 'hunt' && n.task !== 'practice' && n.task !== 'assail' && n.task !== 'flee') cand(n.pos.distanceTo(this.ppos) - 0.2, 2.4, () => ({ id: 'n' + i, label: `Talk to ${n.name}`, action: () => this.openNpc(n) }));
    });
    const L = this.lesson;
    if (L && L.stage === 'demo' && L.skill !== 'spear' && this.hasItems(SKILLS[L.skill].needs)) {
      if (L.skill === 'shelter' && !this.hutPlot()) {
        cand(0.5, 1, () => ({ id: 'demo', label: SKILLS.shelter.demo, disabled: 'no room left around camp', action: () => {} }), 'demo');
      } else if (L.skill === 'sow' && !this.inv.digstick) {
        cand(0.5, 1, () => ({ id: 'demo', label: SKILLS.sow.demo, disabled: 'you need your digging stick (C)', action: () => {} }), 'demo');
      } else if (L.skill === 'write' && !this.inv.stylus) {
        cand(0.5, 1, () => ({ id: 'demo', label: SKILLS.write.demo, disabled: 'you need your stylus (C)', action: () => {} }), 'demo');
      } else if (L.skill === 'smelt' && (!this.kiln || this.kiln.pos.distanceTo(this.ppos) > 4.5)) {
        cand(0.5, 1, () => ({ id: 'demo', label: SKILLS.smelt.demo, disabled: 'go to the kiln by the storehouse', action: () => {} }), 'demo');
      } else {
      const near = L.student.pos.distanceTo(this.ppos) < 4.5;
      cand(near ? -1 : 0.5, 1, () => ({
        id: 'demo', label: `${SKILLS[L.skill].demo}`, hold: SKILLS[L.skill].demoHold, act: SKILL_ACT[L.skill],
        disabled: near ? undefined : `${L.student.name} is too far away to see`,
        action: () => this.finishDemo(),
      }), 'demo');
      }
    }
    this.preds.forEach((p, i) => {
      if (p.state === 'dead') cand(p.pos.distanceTo(this.ppos) - 0.5, 2.6, () => ({ id: 'pred' + i, label: `Skin the ${p.kind === 'cat' ? 'sabre-tooth' : 'wolf'}`, hold: 1.8, act: 'carve', action: () => this.skinPred(p) }), 'pred' + i);
    });
    for (const d of this.deer) {
      if (d.carcass) cand(d.pos.distanceTo(this.ppos) - 0.5, 2.4, () => ({ id: 'deer', label: 'Butcher the deer', hold: 1.6, act: 'carve', action: () => this.butcher(d) }), 'deer');
    }
    this.groundSpears.forEach((g, i) => {
      cand(g.pos.distanceTo(this.ppos) - 0.3, 2.2, () => ({
        id: 'gs' + i, label: 'Pull your spear out of the ground', act: 'pull',
        action: () => { g.obj.removeFromParent(); this.groundSpears.splice(this.groundSpears.indexOf(g), 1); this.inv.spear++; this.refreshHeld(); },
      }), 'gs' + i);
    });
    if (this.pack && this.epoch === 1) cand(this.pack.pos.distanceTo(this.ppos) - 0.3, 2.2, () => ({ id: 'pack', label: 'Open your pack from 2879', action: () => this.openPack() }), 'pack');
    const rv = this.rival;
    if (rv && rv.stage === 'stalk') cand(rv.n.pos.distanceTo(this.ppos) - 5, 3.2 - 5, () => ({ id: 'calm', label: `Talk ${rv.n.name} down`, action: () => this.talkDown() }), 'calm');
    const mouth = this.world.cavePos.clone().setZ(this.world.cavePos.z + 2.5);
    cand(mouth.distanceTo(this.ppos), 3.2, () => ({ id: 'cave', label: 'Enter the cave', action: () => this.enter('cave') }), 'cave');
    this.huts.forEach((h, i) => {
      cand(h.door.distanceTo(this.ppos), 1.8, () => ({ id: 'hut' + i, label: h.obj.visible ? 'Enter the hut' : 'Enter the house', action: () => this.enter('hut', h) }), 'hut' + i);
    });
    if (this.store) {
      const d = this.store.door.distanceTo(this.ppos);
      cand(d - 0.5, 3.2, () => this.storeInteraction(), 'store');
    }
    if (this.kiln) {
      const d = this.kiln.pos.distanceTo(this.ppos);
      cand(d - 1.6, 2.6, () => this.kilnInteraction(), 'kiln'); // outranks a field or passer-by beside it
    }
    this.fields.forEach((f, i) => {
      const d = f.pos.distanceTo(this.ppos);
      if (d < 2.6) cand(d + (f.sown && f.growth < 1 ? 1 : 0), 3.6, () => this.fieldInteraction(f, i), 'f' + i);
    });
    if (this.epoch >= 2 && this.ppos.distanceTo(this.world.meadow) < 15) {
      const spot = this.front(2.2);
      if (this.world.fieldOk(spot.x, spot.z, 1.9)) cand(2.0, 3, () => this.newGroundInteraction(spot), 'ground');
    }
    const fd = this.world.firePos.distanceTo(this.ppos);
    if (fd < 2.6) {
      const fi = this.fireInteraction();
      cand(fd - 1.5, 2.6, () => fi, fi.id); // the fire outranks people standing beside it
    }
    return best ? (best as () => Interaction)() : null;
  }

  private fieldInteraction(f: Field, i: number): Interaction {
    if (f.sown && f.growth >= 1) {
      return {
        id: 'f' + i, label: 'Harvest the ripe grain', hold: 1.6, act: 'reap',
        action: () => {
          this.inv.grain += 5;
          f.sown = false;
          f.growth = 0;
          M.setFieldGrowth(f.rig, 0);
          if (!this.harvested) this.ui.toast('You cut the golden stalks and beat the seeds loose. <b>(+5 grain)</b> One handful of seed gave back a whole armful.', 'big');
          else this.ui.toast('<b>+5 grain</b>');
          this.harvested = true;
          this.refreshHeld();
        },
      };
    }
    if (f.sown) return { id: 'f' + i, label: `The grain is growing (${Math.round(f.growth * 100)}%)`, disabled: 'come back when it turns gold', action: () => {} };
    const ok = this.inv.digstick > 0 && this.inv.grain >= 1;
    return {
      id: 'f' + i, label: 'Sow the empty field', hold: 1.2, act: 'sow',
      disabled: ok ? undefined : this.inv.digstick ? 'needs 1 grain' : 'needs a digging stick (C) and 1 grain',
      action: () => { this.inv.grain--; this.sowField(f); this.refreshHeld(); },
    };
  }

  private newGroundInteraction(spot: THREE.Vector3): Interaction {
    const ok = this.inv.digstick > 0 && this.inv.grain >= 3;
    const full = this.fields.length >= MAX_FIELDS;
    return {
      id: 'ground', label: 'Break new ground and sow a field', hold: 2.5, act: 'sow',
      disabled: full ? 'the farmers have all the fields they can tend' : ok ? undefined : `needs a digging stick (C) and 3 grain (${Math.min(this.inv.grain, 3)}/3)`,
      action: () => {
        this.inv.grain -= 3;
        const f = this.addField(spot.x, spot.z);
        this.sowField(f);
        if (!this.planted) {
          this.ui.toast('You break the meadow open, drop the seeds into the furrows and cover them. <b>The first field.</b> Nobody here has ever planted anything on purpose.', 'big');
          if (this.path === 'wanderer') this.divergence += 6;
          else { this.divergence += 10; this.dependence += 5; }
        }
        this.planted = true;
        this.refreshHeld();
      },
    };
  }

  /** Epoch III: the storehouse, where the first records are kept. */
  private storeInteraction(): Interaction {
    const inv = this.inv;
    if (inv.tablet > 0 && this.wrote) {
      return {
        id: 'store', label: `Shelve your tablet${inv.tablet > 1 ? `s (${inv.tablet})` : ''} in the storehouse`, act: 'gather',
        disabled: this.archive >= MAX_ARCHIVE ? 'the shelves are full' : undefined,
        action: () => {
          const put = Math.min(inv.tablet, MAX_ARCHIVE - this.archive);
          this.archive += put;
          inv.tablet -= put;
          this.ui.toast(`The tablet goes on the shelf beside the jars. <b>(${this.archive} records kept)</b>`);
          this.refreshHeld();
        },
      };
    }
    if (inv.grain > 0) {
      return {
        id: 'store', label: `Pour your grain (${inv.grain}) into the storehouse jars`, act: 'toss',
        disabled: this.granary >= this.grainCap() ? 'the jars are full' : undefined,
        action: () => {
          const put = Math.min(inv.grain, this.grainCap() - this.granary);
          this.granary += put;
          inv.grain -= put;
          this.ui.toast(`<b>+${put} grain</b> in the store (${this.granary}/${this.grainCap()}).`);
          this.refreshHeld();
        },
      };
    }
    const ok = inv.stylus > 0 && inv.clay >= 1;
    return {
      id: 'store', label: this.wrote ? 'Press another tablet: count the jars' : 'Press marks into wet clay: count the jars in the store', hold: 2.4, act: 'write',
      disabled: ok ? undefined : `needs a stylus (C with 1 stick) and 1 clay (${Math.min(inv.clay, 1)}/1)`,
      action: () => {
        inv.clay--;
        inv.tablet++;
        if (!this.wrote) {
          this.wrote = true;
          this.ui.toast(`You count the jars and press a mark for each into the clay: ${this.granary || 'no'} jars, and a sign for the storehouse. <b>The first written record.</b> The clay remembers, even when people argue.`, 'big');
          if (this.path === 'wanderer') { this.divergence += 6; this.trust = Math.min(100, this.trust + 10); }
          else { this.divergence += 10; this.dependence += 6; }
        }
        this.refreshHeld();
      },
    };
  }

  /** Epoch III: the potter's kiln, hot enough (with charcoal and air) to melt copper out of its ore. */
  private kilnInteraction(): Interaction {
    const inv = this.inv;
    const ok = inv.ore >= 2 && inv.stick >= 2;
    return {
      id: 'kiln', label: this.smelted ? 'Smelt more copper in the kiln' : 'Pack the kiln with ore and charcoal, and smelt it', hold: 3, act: 'pump',
      disabled: ok ? undefined : `needs 2 copper ore (hills, NW) + 2 sticks (${Math.min(inv.ore, 2)}/2, ${Math.min(inv.stick, 2)}/2)`,
      action: () => {
        inv.ore -= 2;
        inv.stick -= 2;
        inv.copper++;
        for (let i = 0; i < 24; i++) this.spark(this.kiln!.pos, i % 2 ? 0xff7a2a : 0x7affc0, 1);
        if (!this.smelted) {
          this.ui.toast('The kiln roars. When it cools, there is a red-gold lump in the ash where the green stone was. <b>Copper.</b> It bends instead of shattering, and it takes an edge.', 'big');
          this.divergence += this.path === 'wanderer' ? 5 : 8;
        } else this.ui.toast('<b>+1 copper</b>');
        this.smelted = true;
        this.refreshHeld();
      },
    };
  }

  private pickupInteraction(p: Pickup, i: number): Interaction {
    const names = { stick: 'sticks', grass: 'dry grass', flint: 'flint', grain: 'wild grain', clay: 'clay', ore: 'copper ore' };
    return {
      id: 'p' + i,
      label: p.kind === 'flint' ? 'Chip off flint' : p.kind === 'clay' ? 'Dig up clay' : p.kind === 'ore' ? 'Prise out the green copper ore' : `Gather ${names[p.kind]}`,
      hold: p.kind === 'flint' || p.kind === 'clay' ? 0.8 : p.kind === 'ore' ? 1.2 : undefined,
      act: p.kind === 'flint' || p.kind === 'ore' ? 'knap' : p.kind === 'clay' ? 'dig' : 'gather',
      action: () => {
        this.world.take(p);
        this.inv[p.kind]++;
        this.refreshHeld();
      },
    };
  }

  private fireInteraction(): Interaction {
    const inv = this.inv;
    if (!this.fireBuilt) {
      const ok = inv.stick >= 3 && inv.grass >= 1;
      return {
        id: 'build',
        label: 'Build a fire pit', act: 'gather',
        disabled: ok ? undefined : `needs 3 sticks + 1 dry grass (${inv.stick}/3, ${inv.grass}/1)`,
        action: () => {
          inv.stick -= 3;
          inv.grass -= 1;
          this.fireBuilt = true;
          this.fire.logs.visible = true;
          this.world.fireCollider = { x: this.world.firePos.x, z: this.world.firePos.z, r: 0.9 };
          this.ui.toast('You stack the wood over the dry grass. The tribe watches, puzzled.');
          this.refreshHeld();
        },
      };
    }
    if (!this.fireLit) {
      return {
        id: 'light',
        label: this.everLit ? 'Strike flint to rekindle' : 'Strike flint into the grass',
        hold: 2.5, act: 'flint',
        disabled: inv.flint < 1 ? 'needs 1 flint' : undefined,
        action: () => this.lightFire('you', 'flint'),
        alt: this.lighterAlt(this.everLit ? 'Rekindle it with your 2879 lighter' : 'Light it with your 2879 plasma lighter'),
      };
    }
    if (inv.raw > 0) {
      return {
        id: 'cook', label: 'Cook meat over the fire', hold: 1.5, act: 'cook',
        action: () => {
          inv.raw--;
          inv.cooked++;
          this.cooked = true;
          this.ui.toast('The meat sizzles. The smell draws every head in camp toward you.');
          this.refreshHeld();
        },
      };
    }
    if (this.epoch === 3 && this.recorded && !this.feasted) {
      return {
        id: 'feast', label: 'Call the town to the hearth and read the record aloud', hold: 1.5, act: 'orate',
        disabled: this.npcs.some((n) => n.role === 'scribe') ? undefined : 'you need the scribe here',
        action: () => this.readRecord(),
      };
    }
    const food = inv.cooked + inv.bread;
    if (food > 0) {
      const what = inv.bread && inv.cooked ? 'food' : inv.bread ? 'flatbread' : 'cooked meat';
      return { id: 'feast', label: this.feasted ? `Share ${what} (${food}) with the village` : this.epoch === 2 ? 'Share the first bread with the village' : 'Share the feast with the tribe', act: 'toss', action: () => this.feast() };
    }
    if (this.epoch >= 2 && inv.grain > 0) {
      return {
        id: 'bake', label: 'Grind grain and bake flatbread on the hearth stones', hold: 2.2, act: 'grind',
        disabled: inv.grain < 2 ? 'needs 2 grain' : undefined,
        action: () => {
          inv.grain -= 2;
          inv.bread++;
          if (!this.baked) this.ui.toast('You crush the grain between two stones, wet it, and lay it on the hot hearth. The smell of <b>bread</b> drifts through the village for the first time.', 'big');
          this.baked = true;
          this.refreshHeld();
        },
      };
    }
    if (inv.stick > 0) {
      return {
        id: 'fuel', label: `Feed the fire a stick (fuel ${Math.round(this.fuel)}%)`, act: 'toss',
        action: () => { inv.stick--; this.fuel = Math.min(100, this.fuel + 30); this.refreshHeld(); },
      };
    }
    return { id: 'fire', label: `The fire burns (fuel ${Math.round(this.fuel)}%)`, disabled: 'bring sticks to feed it', action: () => {} };
  }

  private updateInteraction(dt: number): void {
    if (this.talking() || this.coaching() || this.busy) { this.ui.setPrompt(null); this.ui.setHold(null); return; }
    const it = this.dead || this.arrival ? null : this.findInteraction();
    if (!it) { this.ui.setPrompt(null); this.ui.setHold(null); this.holdT = 0; this.pwork = 0; return; }
    this.ui.setPrompt(it.label, it.hold ? 'Hold E' : 'E', it.disabled, it.alt);
    if (it.alt && !it.alt.disabled && this.input.wasPressed('f')) { this.holdT = 0; this.pwork = 0; this.ui.setHold(null); it.alt.action(); return; }
    if (it.disabled) { this.ui.setHold(null); return; }
    if (!it.hold) {
      this.ui.setHold(null);
      this.holdT = 0;
      if (this.input.wasPressed('e')) {
        if (it.act) this.oneShot(it.act, it.act === 'gather' ? 1.0 : it.act === 'pull' ? 0.85 : 0.75);
        it.action();
      }
      return;
    }
    if (this.input.down.has('e')) {
      if (this.holdId !== it.id) { this.holdId = it.id; this.holdT = 0; }
      this.pact = it.act ?? 'strike';
      this.holdT += dt;
      if (this.pwork === 0) this.pwork = 0.01;
      this.ui.setHold(this.holdT / it.hold);
      if (it.id === 'light' && Math.random() < 0.5) this.spark(this.world.firePos, 0xffe27a, 2);
      if (it.id === 'demo' && this.lesson?.skill === 'fire' && Math.random() < 0.5) this.spark(this.front(0.8), 0xffe27a, 2);
      if (this.holdT >= it.hold) {
        this.holdT = 0;
        this.pwork = 0;
        this.ui.setHold(null);
        it.action();
      }
    } else {
      this.holdT = 0;
      this.pwork = 0;
      this.ui.setHold(null);
    }
  }

  /* ============================================================ fire */

  /** The F option to use the lighter: missing once it is gone, greyed out while it sits in the pack or is spent. */
  private lighterAlt(label: string): Interaction['alt'] {
    if (!this.lighterOn) return this.pack ? { label, disabled: 'it is in your pack', action: () => {} } : undefined;
    if (this.lighterCharge <= 0) return { label, disabled: 'its charge is spent', action: () => {} };
    const n = this.lighterCharge;
    return { label: `${label} (they will see; ${n} light${n === 1 ? '' : 's'} left)`, action: () => this.lightFire('you', 'tech') };
  }

  private lightFire(by: 'you' | Npc, how: 'flint' | 'tech' = 'flint'): void {
    this.fireLit = true;
    this.fuel = Math.max(this.fuel, 70);
    for (let i = 0; i < 40; i++) this.spark(this.world.firePos, i % 2 ? 0xff9a2a : 0xffe27a, 1);
    if (by !== 'you') {
      this.ui.toast(`<b>${by.name}</b> strikes flint and rekindles the fire. The knowledge lives on without you.`);
      return;
    }
    const first = !this.everLit;
    this.everLit = true;
    if (how === 'flint') {
      this.inv.flint--;
      if (first) {
        this.trust = Math.min(100, this.trust + 30);
        this.divergence += 8;
        this.addAwe(4);
        this.ui.toast('Sparks catch the dry grass… <b>FIRE.</b> The tribe cries out and backs away, then slowly creeps closer. They saw you do it with stones they could pick up themselves. (+30 Trust)', 'big');
        this.startleAtFire(false);
      }
    } else {
      this.lighterCharge = Math.max(0, this.lighterCharge - 1);
      this.divergence += first ? 18 : 3;
      this.dependence += first ? 15 : 3;
      this.addAwe(first ? 30 : 4);
      this.envy = Math.min(100, this.envy + (first ? 12 : 2));
      for (let i = 0; i < 60; i++) this.spark(this.world.firePos, 0x9ffbff, 3);
      if (first) this.ui.toast('You thumb the lighter. A blue-white tongue of plasma licks the grass and it goes up at once. <b>FIRE.</b> The tribe falls to its knees. Nobody here will ever think they could do that themselves.', 'big');
      if (first) this.startleAtFire(true);
      else for (const n of this.npcs) if (n.pos.distanceTo(this.world.firePos) < 10 && !n.inside) n.flinch = 0.7; // still makes them jump
      if (this.lighterCharge === 0) setTimeout(() => this.ui.toast('The lighter sputters, flickers and goes cold. <b>Its charge is spent.</b> From now on it is a lump of metal, and fire comes from flint.'), first ? 1800 : 0);
      else if (this.lighterCharge === 1) this.ui.toast('The lighter\'s charge strip blinks red: <b>one light left.</b>');
    }
    this.refreshHeld();
  }

  private fireShadowT = 0;

  private updateFire(dt: number): void {
    const f = this.fire;
    if (this.fireLit) {
      this.fuel -= dt * 0.75;
      if (this.fuel <= 0) {
        this.fuel = 0;
        this.fireLit = false;
        const keeper = this.npcs.some((n) => n.role === 'firekeeper');
        if (this.mode === 'play') this.ui.toast(keeper ? 'The fire burns out — the Firekeeper will rekindle it.' : 'The fire has burned out. Feed it sticks to keep it alive.');
      }
      if (!this.interior && Math.random() < dt * 14) this.spark(this.world.firePos, Math.random() < 0.5 ? 0xff9a2a : 0xffc04a, 0);
    }
    f.flames.visible = this.fireLit;
    const t = this.elapsed + this.orbit * 20;
    const size = 0.55 + (this.fuel / 100) * 0.7;
    f.flameMeshes.forEach((m, i) => {
      const w = 1 + Math.sin(t * (9 + i * 3) + i) * 0.12;
      m.scale.set(size * w, size * (1 + Math.sin(t * (13 + i * 2)) * 0.18), size * w);
      m.rotation.y = t * (1 + i);
    });
    const night = 1 - this.daylight();
    const flicker = 0.85 + Math.sin(t * 17) * 0.08 + Math.sin(t * 29) * 0.07;
    f.light.intensity = this.fireLit ? (12 + night * 38) * size * flicker : 0;
    // The fire's shadow is six more renders of everything near it. In daylight the sun's shadow does the work, so it
    // fades in at dusk (shadow.intensity, no shader recompile) and is only redrawn while it shows and you are near;
    // from further off it refreshes twice a second.
    const sh = f.light.shadow, dusk = this.fireLit ? smoothstep(0.5, 0.85, night) : 0;
    sh.intensity = dusk;
    const near = this.camera.position.distanceTo(this.world.firePos) < 60;
    this.fireShadowT += dt;
    sh.autoUpdate = dusk > 0.01 && near;
    if (dusk > 0.01 && !near && this.fireShadowT > 0.5) { sh.needsUpdate = true; this.fireShadowT = 0; }
    (f.glow.material as THREE.MeshBasicMaterial).opacity = this.fireLit ? (0.03 + night * 0.28) * flicker : 0;
  }

  /** Fire knowledge spreads on its own once someone besides you knows it. */
  private updateSpread(dt: number): void {
    if (!this.npcs.some((n) => n.knowsFire)) return;
    this.spreadT += dt;
    if (this.spreadT < 90) return;
    this.spreadT = 0;
    const learner = this.npcs.find((n) => !n.knowsFire);
    if (!learner) return;
    learner.knowsFire = true;
    const count = this.npcs.filter((n) => n.knowsFire).length;
    this.ui.toast(`${learner.name} has been watching the Firekeeper closely… and now knows fire too. (${count}/${this.npcs.length})`);
  }

  /* ============================================================ tribe */

  private homePoint(): THREE.Vector3 {
    const night = this.isNight();
    const c = night ? (this.fireLit ? this.world.firePos : this.world.cavePos.clone().setZ(this.world.cavePos.z + 2)) : this.world.camp;
    const r = night ? 3.2 : 9;
    const a = Math.random() * TAU, d = (night ? 1.6 : 0) + Math.random() * r;
    return new THREE.Vector3(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d);
  }

  private updateNpc(n: Npc, dt: number): void {
    let moving = false;
    const go = (t: THREE.Vector3, sp = n.speed, reach = 0.4): boolean => {
      const dx = t.x - n.pos.x, dz = t.z - n.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < reach) return true;
      const s = Math.min(d, sp * dt);
      n.pos.x += (dx / d) * s;
      n.pos.z += (dz / d) * s;
      n.face = lerpAngle(n.face, Math.atan2(dx, dz), 8 * dt);
      // Past a jog they run, with longer strides (see npcRun).
      n.walkT += dt * sp * lerp(1.8, M.RUN_RATE, npcRun(sp));
      n.gait = sp;
      moving = true;
      return false;
    };
    n.work = 0;
    n.gait = 0;
    n.flinch = Math.max(0, n.flinch - dt * 3);
    n.hop = 0;
    n.air = 0;
    let fear = 0, kneel = 0, squat = 0;
    // Reactions only belong to live play: the title screen and the time skip run their own crowd.
    if (this.mode !== 'play' && (n.task === 'shelter' || n.task === 'startle' || n.task === 'guard' || n.task === 'approach')) {
      this.unshelter(n);
      this.setNpcHeld(n, this.roleItem(n.role));
    }
    // Asleep inside: nothing to move. In the cave with you, they lie on the floor (see enter); otherwise unseen.
    if (n.inside && n.task === 'shelter' && n.phase === 3) {
      if (n.rig.root.parent !== this.outdoor) {
        M.animateHuman(n.rig, 0, 0, dt, 0, this.hidingFromYou() ? { crouch: 0.35, fear: 1 } : { crouch: 0.55 });
        n.label.style.display = 'none';
        return;
      }
      n.rig.root.visible = false;
      n.label.style.display = 'none';
      if (!this.wantsShelter(n)) { n.phase = 4; n.timer = Math.random() * 4; }
      return;
    }

    switch (n.task) {
      case 'wander':
        if (this.mode === 'play' && this.dialogueNpc !== n && this.wantsShelter(n)) { this.beginShelter(n); break; }
        if (n.gawk > 0) {
          // Stopped dead to stare at the stranger.
          n.gawk -= dt;
          n.target = null;
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 5 * dt);
          break;
        }
        if (n.role === 'firekeeper' && this.fireBuilt) {
          if (!this.fireLit) { n.task = 'relight'; n.phase = 0; break; }
          if (this.fuel < 55) {
            const tree = this.world.nearestTree(n.pos);
            const off = n.pos.clone().sub(tree).setY(0).normalize().multiplyScalar(1.3);
            n.task = 'tend'; n.phase = 0; n.target = tree.clone().add(off);
            break;
          }
        }
        if (n.target) {
          if (go(n.target)) { n.target = null; n.wait = 2 + Math.random() * 5; }
        } else if ((n.wait -= dt) <= 0) {
          n.target = this.homePoint();
        } else if (this.isNight() && this.fireLit && n.pos.distanceTo(this.world.firePos) < 6.5) {
          // Night round the fire: sit on their heels and look into it, a little longer each time.
          squat = 1;
          n.face = lerpAngle(n.face, Math.atan2(this.world.firePos.x - n.pos.x, this.world.firePos.z - n.pos.z), 4 * dt);
          n.wait = Math.max(n.wait, 1);
          if (Math.random() < dt * 0.04) n.wait = 0; // now and then someone gets up and shifts round
        }
        break;
      case 'shelter':
        this.shelter(n, dt, go);
        break;
      case 'startle': {
        const r = this.startle(n, dt);
        fear = r.fear; kneel = r.kneel;
        if (r.moving) moving = true;
        break;
      }
      case 'guard': {
        // Standing between you and the cave, stone raised higher the closer you come.
        const d = n.pos.distanceTo(this.ppos);
        if (this.dialogueNpc !== n) n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 6 * dt);
        fear = 0.35 + 0.55 * (1 - smoothstep(3, 16, d));
        n.crouch = 0.2;
        if (this.met) {
          n.task = 'wander'; n.wait = 2; n.target = null;
          this.setNpcHeld(n, this.roleItem(n.role));
        } else if (this.panicT <= 0 && this.dialogueNpc !== n) {
          // Nothing terrible has happened yet. The bravest one comes closer to find out what you are.
          if (!this.npcs.some((o) => o.task === 'approach') && this.npcs.find((o) => o.task === 'guard') === n) this.approach(n, null);
        }
        break;
      }
      case 'approach': {
        const d = n.pos.distanceTo(this.ppos);
        if (!this.met && n.held === 'stick') fear = 0.3; // still holding the stone where you can see it
        if (d > 2.7) {
          if (this.interior || d > 50 || (n.timer -= dt) <= 0) { this.giveUpApproach(n); break; }
          go(this.ppos, d > 10 ? n.speed * 1.5 : n.speed * (this.met ? 1 : 0.7), 2.4);
        } else {
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 8 * dt);
          const free = !this.talking() && !this.lesson && !this.busy && !this.coaching() && !this.interior && !this.dead && !this.arrival;
          if (free) this.npcSpeaksFirst(n);
          else if ((n.timer -= dt) <= 0) this.giveUpApproach(n);
        }
        break;
      }
      case 'tend':
        if (n.phase === 0) {
          if (go(n.target!)) { n.phase = 1; n.timer = 2; }
        } else if (n.phase === 1) {
          n.work = 1 + n.timer;
          n.act = 'gather';
          if ((n.timer -= dt) <= 0) { n.phase = 2; this.setNpcHeld(n, 'stick'); }
        } else if (go(this.world.firePos, n.speed, 1.7)) {
          if (this.fireLit) this.fuel = Math.min(100, this.fuel + 35);
          this.setNpcHeld(n, n.role === 'hunter' ? 'spear' : null);
          n.task = 'wander'; n.target = null; n.wait = 1;
        }
        break;
      case 'relight':
        if (n.phase === 0) {
          if (go(this.world.firePos, n.speed, 1.7)) { n.phase = 1; n.timer = 3; }
        } else {
          n.work = 1 + n.timer;
          n.act = 'flint';
          n.face = lerpAngle(n.face, Math.atan2(this.world.firePos.x - n.pos.x, this.world.firePos.z - n.pos.z), 8 * dt);
          if (Math.random() < 0.4) this.spark(this.world.firePos, 0xffe27a, 2);
          if ((n.timer -= dt) <= 0) {
            if (!this.fireLit) this.lightFire(n);
            n.task = 'wander'; n.target = null; n.wait = 2;
          }
        }
        break;
      case 'hunt': {
        const h = this.hunt!;
        if (!h.resolved) {
          if (go(h.deer.pos, 4.4, 2.2)) this.resolveHunt();
        } else if (go(this.world.firePos, 3.8, 2.8)) {
          n.task = 'wander'; n.target = null; n.wait = 2;
          this.setNpcHeld(n, n.role === 'hunter' ? 'spear' : null);
          this.hunterReturned();
        }
        break;
      }
      case 'feast': {
        if (n.target && go(n.target, n.speed * 1.4, 0.3)) n.target = null;
        if (!n.target) {
          n.face = lerpAngle(n.face, Math.atan2(this.world.firePos.x - n.pos.x, this.world.firePos.z - n.pos.z), 6 * dt);
          n.work = 1;
          n.act = 'eat';
        }
        if (this.mode === 'play' && this.feastT <= 0) {
          n.task = 'wander'; n.wait = 1 + Math.random() * 3;
          this.setNpcHeld(n, this.roleItem(n.role));
        }
        break;
      }
      case 'assail':
        this.assail(n, dt, go);
        break;
      case 'flee':
        if (n.target && go(n.target, 6.5, 1)) n.target = null;
        break;
      case 'watch': {
        // Follow the teacher and keep eyes on them, crouching when they crouch. They wait outside if you go in somewhere.
        n.crouch = this.crouchAmt;
        if (this.interior) break;
        const d = n.pos.distanceTo(this.ppos);
        if (d > 2.8) go(this.ppos, d > 7 ? n.speed * 2.2 : n.speed * 1.4, 2.4);
        if (!moving) n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 8 * dt);
        break;
      }
      case 'farm': {
        const job = n.job;
        if (!job) { n.task = 'wander'; break; }
        if (n.phase === 0) {
          if (go(n.target!)) { n.phase = 1; n.timer = 2.5; }
        } else {
          n.work = 1 + n.timer;
          n.act = job.kind === 'harvest' ? 'reap' : 'sow';
          n.face = lerpAngle(n.face, Math.atan2(job.pos.x - n.pos.x, job.pos.z - n.pos.z), 8 * dt);
          if ((n.timer -= dt) <= 0) {
            this.finishFarmJob(n, job);
            n.job = null;
            n.task = 'wander'; n.target = null; n.wait = 2;
          }
        }
        break;
      }
      case 'practice': {
        const L = this.lesson;
        if (!L) { n.task = 'wander'; break; }
        if (L.skill === 'spear') {
          // The student stalks a real deer, and you have to be there to coach them.
          if (!L.deer || !L.deer.alive) L.deer = this.stalkDeer(n);
          const d = L.deer;
          if (!d) break;
          const toDeer = d.pos.distanceTo(n.pos);
          n.crouch = toDeer < 18 ? 1 : 0;
          if (L.stage === 'walk') {
            const spot = d.pos.clone().add(n.pos.clone().sub(d.pos).setY(0).normalize().multiplyScalar(5));
            if (go(spot, toDeer < 18 ? 1.8 : n.speed * 1.4, 0.5)) {
              if (this.ppos.distanceTo(n.pos) < 14) this.beginPractice();
              else n.face = lerpAngle(n.face, Math.atan2(d.pos.x - n.pos.x, d.pos.z - n.pos.z), 6 * dt);
            }
          } else n.face = lerpAngle(n.face, Math.atan2(d.pos.x - n.pos.x, d.pos.z - n.pos.z), 8 * dt);
          break;
        }
        if (L.stage === 'walk') {
          if (go(L.spot, n.speed * 1.4, 0.3)) this.beginPractice();
        } else {
          n.work = 1 + this.elapsed;
          n.act = SKILL_ACT[L.skill];
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z) + 0.6, 8 * dt);
        }
        break;
      }
    }

    if (this.dialogueNpc === n) {
      n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 10 * dt);
    }
    // Stepping through the cave mouth or a doorway goes past the colliders that keep everyone else out.
    const threshold = n.task === 'shelter' && (n.phase === 2 || n.phase === 4);
    if (!threshold) this.world.resolve(n.pos, 0.35);
    n.pos.y = heightAt(n.pos.x, n.pos.z);
    if (n.task !== 'watch' && n.task !== 'practice' && n.task !== 'startle' && n.task !== 'guard') n.crouch = 0;
    const ease = 1 - Math.exp(-dt * 5);
    n.fear += (fear - n.fear) * ease;
    n.kneel += (kneel - n.kneel) * (1 - Math.exp(-dt * 3.5));
    n.squat += (squat - n.squat) * (1 - Math.exp(-dt * 2.5));
    n.rig.root.position.copy(n.pos);
    n.rig.root.position.y -= n.crouch * M.CROUCH_DROP * n.rig.root.scale.y;
    n.rig.root.position.y += n.hop;
    n.rig.root.rotation.y = n.face;
    // The rival's swing: wind-up to 0.5 of the motion, then the blow and recovery after it lands.
    const rv = this.rival;
    let swingP: number | undefined;
    if (rv && rv.n === n && n.task === 'assail') {
      if (rv.wind > 0) swingP = Math.min(0.5, (rv.wind / 0.55) * 0.5);
      else if (rv.wind < 0 && rv.swung) swingP = 0.5 + ((rv.wind + 0.7) / 0.7) * 0.5;
    }
    M.animateHuman(n.rig, n.walkT, moving ? 1 : 0, dt, swingP === undefined ? n.work : 0, {
      crouch: n.crouch, act: n.act, run: npcRun(n.gait), swingP, hit: n.flinch,
      air: n.air, fear: n.fear, kneel: n.kneel, squat: n.squat,
    });
    this.updateLabel(n);
  }

  /* ---------------------------------------------------------- meeting the tribe */

  /** In the coat, in the first age, after they have seen you and before anyone has spoken to you. */
  private hidingFromYou(): boolean {
    return this.epoch === 1 && this.seen && !this.met && this.dressed === 'coat';
  }

  /**
   * They notice you before you reach them: the coat from far off (it catches the light), a hide wrap only closer,
   * and less if you crouch. After that, every so often someone comes over with something to say.
   */
  private updateMeeting(dt: number): void {
    if (this.arrival || this.dead || this.mode !== 'play') return;
    this.panicT = Math.max(0, this.panicT - dt);
    if (!this.seen && !this.met) {
      if (this.interior) return;
      const r = (this.dressed === 'coat' ? 36 : 24) * (this.crouching ? 0.55 : 1);
      let spotter: Npc | null = null, best = r;
      for (const n of this.npcs) {
        if (n.inside || !n.rig.root.visible || n.task === 'hunt') continue;
        const d = n.pos.distanceTo(this.ppos);
        if (d < best) { best = d; spotter = n; }
      }
      if (spotter) this.spotted(spotter);
      return;
    }
    if ((this.askT -= dt) > 0) return;
    this.askT = this.met ? 20 : 12; // look again soon if nobody can come right now
    if (this.talking() || this.lesson || this.busy || this.coaching() || this.rival || this.interior) return;
    if (this.npcs.some((n) => n.task === 'approach' || n.task === 'guard')) return;
    const pool = this.npcs.filter((n) => n.task === 'wander' && n.rig.root.visible && !n.inside && n !== this.dialogueNpc
      && n.pos.distanceTo(this.ppos) < (this.met ? 35 : 30) && n.pos.distanceTo(this.ppos) > 3.5);
    if (!pool.length) return;
    if (!this.met) {
      // Still a stranger: the nearest one comes over to find out who you are.
      pool.sort((a, b) => a.pos.distanceTo(this.ppos) - b.pos.distanceTo(this.ppos));
      this.approach(pool[0], null);
      this.askT = 30;
      return;
    }
    const n = pool[Math.floor(Math.random() * pool.length)];
    this.approach(n, this.askLine(n));
    this.askT = 80 + Math.random() * 70;
  }

  private spotted(spotter: Npc): void {
    this.seen = true;
    const coat = this.dressed === 'coat';
    if (coat && this.epoch === 1) {
      // Panic: they scatter into the cave, and the two nearest stand their ground with stones.
      const near = this.npcs.filter((o) => !o.inside && o.rig.root.visible && o.task !== 'hunt' && o.pos.distanceTo(this.ppos) < 55)
        .sort((a, b) => a.pos.distanceTo(this.ppos) - b.pos.distanceTo(this.ppos));
      const guards = [spotter, ...near.filter((o) => o !== spotter)].slice(0, 2);
      this.panicT = 45;
      for (const o of near) this.scareNpc(o, guards.includes(o) ? 'guard' : 'shelter', o.pos.distanceTo(spotter.pos) * 0.03);
      const who = guards.length > 1 ? `${guards[0].name} and ${guards[1].name} stay out front` : `${guards[0].name} stays out front`;
      this.ui.toast(`<b>${spotter.name}</b> sees you and shrieks. The tribe scatters into the cave. ${who}, stones raised. Nothing in this valley shines like your coat.`, 'big');
      return;
    }
    for (const o of this.npcs) if (o !== spotter && o.task === 'wander' && o.pos.distanceTo(this.ppos) < 55) o.gawk = 5 + Math.random() * 6;
    this.approach(spotter, null);
    const place = this.epoch === 1 ? 'tribe' : this.epoch === 2 ? 'village' : 'town';
    this.ui.toast(coat
      ? `<b>${spotter.name}</b> sees you and stops dead. A whisper runs through the ${place}. Then ${spotter.name} comes over, slowly.`
      : `<b>${spotter.name}</b> spots you and calls out. Heads turn your way, and ${spotter.name} comes over to see who you are.`);
  }

  /** They jump back from you; once they land, `after` says what they do. */
  private scareNpc(n: Npc, after: 'shelter' | 'guard', delay: number): void {
    if (n.held) this.setNpcHeld(n, this.roleItem(n.role));
    if (after === 'guard') this.setNpcHeld(n, 'stick');
    n.task = 'startle';
    n.awed = false;
    n.after = after;
    n.scareFrom = this.ppos.clone();
    n.phase = 0;
    n.target = null;
    n.timer = delay + Math.random() * 0.2;
  }

  private approach(n: Npc, ask: string | null): void {
    n.task = 'approach';
    n.ask = ask;
    n.timer = 35;
    n.target = null;
    n.gawk = 0;
  }

  private giveUpApproach(n: Npc): void {
    n.ask = null;
    if (this.hidingFromYou()) { n.task = 'guard'; this.panicT = 30; return; }
    n.task = 'wander';
    n.target = null;
    n.wait = 2;
    if (!this.met) this.setNpcHeld(n, this.roleItem(n.role));
  }

  /** They have come over and start the talking. */
  private npcSpeaksFirst(n: Npc): void {
    const ask = n.ask;
    n.ask = null;
    n.task = 'wander';
    this.openNpc(n, ask ?? undefined, true);
    if (this.met && n.held === 'stick') this.setNpcHeld(n, this.roleItem(n.role));
  }

  /** What someone comes over to ask you, from what is going on right now. */
  private askLine(n: Npc): string {
    const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
    if (this.epoch !== 1) return `${n.name} comes over to you. ${this.line(n)}`;
    const asc = this.path === 'ascendant', you = asc ? 'Sky-one' : 'Stranger';
    const now: string[] = [];
    if (this.isNight() && !this.fireLit && this.done.has('wolves')) now.push(`"${you}… you hear them? Wolves. Come in the cave. Outside, they eat you."`);
    if (this.done.has('cat') && !this.isNight()) now.push('"You go on the big grass? The cat with the long teeth is there. It takes our deer. It takes people too."');
    if (!this.fireBuilt && (this.inv.stick > 0 || this.inv.grass > 0)) now.push('"Why you carry sticks and dry grass? For a bed?"');
    if (this.fireBuilt && !this.everLit) now.push('"You put sticks in the stone ring. Why? What happens now?"');
    if (this.everLit && !this.npcs.some((o) => o.knowsFire) && !n.knowsFire) now.push('"The hot light. Show me how the stones bite. I want to make it too."');
    if (this.inv.spear > 0 && !this.npcs.some((o) => o.role === 'hunter')) now.push('"Your stick has a stone tooth. It kills better? Show me."');
    if (this.food < 30) now.push(`"Bellies are empty, ${you}. You hunt with us? You are clever."`);
    if (asc) now.push(`"${you}. The deer run from us. Make them come to us?"`, `"${you}, are you hungry? Do sky-people eat?"`);
    const always = [
      `"${you}, where is your tribe? Why you walk alone?"`,
      `"Why are your hands so soft, ${you}? You never dig?"`,
      ...(this.dressed === 'coat' && this.awe < 45 ? ['"Your skin is strange. Is it skin? I touch it?"'] : []),
      ...(this.everLit ? ['"Since the fire, the children sleep. No more crying in the dark."'] : []),
    ];
    const line = now.length && Math.random() < 0.75 ? pick(now) : pick(always);
    return `${n.name} comes over to you. ${line}`;
  }

  /* ---------------------------------------------------------- shelter */

  /**
   * In for the night when it is dark and there is no fire (the Firekeeper stays out to rekindle it), and at any
   * hour when a predator is prowling close by.
   */
  private wantsShelter(n: Npc): boolean {
    // They have seen a shining stranger and nobody has spoken to it yet: they stay in the cave.
    if (this.hidingFromYou()) return true;
    // Inside the firelight they feel safe: the wolves will not come in there.
    const lit = this.fireLit && n.pos.distanceTo(this.world.firePos) < 9;
    if (!lit && this.predatorNear(n.pos, n.inside ? 22 : 16)) return true;
    if (!this.isNight() || this.fireLit) return false;
    return !(n.role === 'firekeeper' && this.fireBuilt);
  }

  /** Where they sleep: the cave in the first age, their own huts after that (the cave if there are none yet). */
  private shelterFor(n: Npc): { door: THREE.Vector3; inner: THREE.Vector3; place: 'cave' | Hut } {
    const i = this.npcs.indexOf(n);
    if (this.epoch >= 2 && this.huts.length) {
      const h = this.huts[i % this.huts.length];
      return { door: h.door.clone(), inner: h.pos.clone(), place: h };
    }
    // Spread along the mouth, so they file in side by side instead of through one point.
    const x = this.world.cavePos.x + ((i % 5) - 2) * 0.45;
    return { door: new THREE.Vector3(x, 0, this.world.cavePos.z + 0.5), inner: new THREE.Vector3(x * 0.6, 0, this.world.cavePos.z - 1.5), place: 'cave' };
  }

  private beginShelter(n: Npc): void {
    n.scared = this.predatorNear(n.pos, 16);
    n.task = 'shelter';
    n.target = null;
    // Turning in for the night happens in ones and twos; running from a wolf happens now.
    n.phase = 0;
    n.timer = n.scared ? 0 : Math.random() * 7;
    if (n.held === 'stick') this.setNpcHeld(n, this.roleItem(n.role));
  }

  /** Phases: 0 waiting to go, 1 walking to the door, 2 stepping through it, 3 inside, 4 coming back out. */
  private shelter(n: Npc, dt: number, go: (t: THREE.Vector3, sp?: number, reach?: number) => boolean): void {
    const s = this.shelterFor(n);
    if (this.dialogueNpc === n && n.phase < 2) return; // they hear you out first
    if (n.phase === 0) {
      if (!this.wantsShelter(n)) { n.task = 'wander'; n.wait = 1; return; }
      if ((n.timer -= dt) <= 0) n.phase = 1;
      return;
    }
    if (n.phase === 1) {
      if (!this.wantsShelter(n)) { n.task = 'wander'; n.wait = 1; return; }
      n.scared ||= this.predatorNear(n.pos, 16);
      if (go(s.door, n.scared ? 5.6 : n.speed * 1.15, 0.45)) n.phase = 2;
      return;
    }
    if (n.phase === 2) {
      // Into the dark of the cave mouth (or through the hut door), then out of sight.
      if (go(s.inner, 1.4, 0.3)) {
        n.phase = 3;
        n.inside = s.place;
        n.scared = false;
        n.rig.root.visible = false;
      }
      return;
    }
    if (n.phase === 4) {
      if ((n.timer -= dt) > 0) return;
      if (this.wantsShelter(n)) { n.phase = 3; return; }
      n.rig.root.visible = true;
      n.inside = null;
      if (go(s.door, 1.3, 0.3)) { n.task = 'wander'; n.target = null; n.wait = 1 + Math.random() * 3; }
    }
  }

  /** Straight back out into the world, wherever they were in going in. */
  private unshelter(n: Npc): void {
    if (n.rig.root.parent !== this.outdoor) {
      this.outdoor.add(n.rig.root);
      n.rig.root.rotation.set(0, n.face, 0);
    }
    if (n.inside || n.task === 'shelter') n.pos.copy(this.shelterFor(n).door);
    n.inside = null;
    n.scared = false;
    n.rig.root.visible = true;
    n.task = 'wander';
    n.target = null;
    n.wait = Math.random() * 3;
  }

  /* ---------------------------------------------------------- startle */

  /** Everyone close enough to see the fire catch reacts to it, nearest first. */
  private startleAtFire(awed: boolean): void {
    const f = this.world.firePos;
    for (const n of this.npcs) {
      const d = n.pos.distanceTo(f);
      if (d > 22 || n.inside || n === this.dialogueNpc) continue;
      if (n.task !== 'wander' && n.task !== 'feast' && n.task !== 'tend') continue;
      if (n.task === 'tend' && n.held) this.setNpcHeld(n, this.roleItem(n.role));
      n.task = 'startle';
      n.awed = awed;
      n.phase = 0;
      n.target = null;
      // Sound and light reach the near ones first; and nobody flinches in perfect step with anyone else.
      n.timer = d * 0.012 + Math.random() * 0.2;
    }
  }

  /**
   * The fire catches: they jump back with their hands up, back off with their eyes on it, stand and stare, then
   * creep in close. Lit with the lighter, they jump, then drop to their knees facing you.
   * Phases: 0 reaction delay, 1 the jump, 2 backing off (or kneeling), 3 staring, 4 creeping closer, 5 settling.
   */
  private startle(n: Npc, dt: number): { fear: number; kneel: number; moving: boolean } {
    const f = n.scareFrom ?? this.world.firePos;
    const away = n.pos.clone().sub(f).setY(0);
    const dist = away.length();
    away.divideScalar(Math.max(0.01, dist));
    const faceFire = (k: number) => { n.face = lerpAngle(n.face, Math.atan2(-away.x, -away.z), k * dt); };
    const out = { fear: 0, kneel: 0, moving: false };
    n.timer -= dt;
    switch (n.phase) {
      case 0:
        faceFire(3);
        if (n.timer <= 0) { n.phase = 1; n.timer = 0.5; }
        break;
      case 1: {
        // A hop straight back from it, still facing it.
        const k = 1 - Math.max(0, n.timer) / 0.5;
        n.hop = Math.sin(Math.PI * k) * 0.42;
        n.air = Math.sin(Math.PI * k);
        n.pos.addScaledVector(away, (dist < 9 ? 4 : 2) * dt);
        n.flinch = Math.max(n.flinch, 0.8);
        out.fear = 1;
        faceFire(8);
        if (n.timer <= 0) {
          if (n.after) {
            // Seeing you, not the fire: once they land they run for the cave, or stand their ground.
            const next = n.after;
            n.after = null;
            n.scareFrom = null;
            if (next === 'shelter') { this.beginShelter(n); n.scared = true; n.timer = 0; }
            else { n.task = 'guard'; n.phase = 0; }
            break;
          }
          n.phase = 2;
          n.timer = n.awed ? 4.5 + Math.random() * 2 : 1.4 + Math.random() * 0.8;
        }
        break;
      }
      case 2:
        if (n.awed) {
          // Down on their knees to whoever made it.
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 4 * dt);
          out.kneel = 1;
          if (n.timer <= 0) { n.phase = 5; n.timer = 1.2; }
        } else {
          // Backing off step by step without turning their back on it.
          out.fear = 0.85;
          n.crouch = 0.25;
          faceFire(6);
          if (dist < 8) {
            n.pos.addScaledVector(away, 1.15 * dt);
            n.walkT -= dt * 1.15 * 1.8;
            out.moving = true;
          }
          if (n.timer <= 0) { n.phase = 3; n.timer = 1.2 + Math.random() * 1.4; }
        }
        break;
      case 3:
        out.fear = 0.35;
        n.crouch = 0.3;
        faceFire(4);
        if (n.timer <= 0) {
          n.phase = 4;
          n.target = f.clone().addScaledVector(away, 3.4 + Math.random() * 1.4);
          n.timer = 8;
        }
        break;
      case 4: {
        // Slow, low, and with one hand still half up.
        n.crouch = 0.45;
        out.fear = 0.15;
        const to = n.target!.clone().sub(n.pos).setY(0);
        const d = to.length();
        if (d > 0.3 && n.timer > 0) {
          n.pos.addScaledVector(to.divideScalar(d), Math.min(d, 0.75 * dt));
          n.walkT += dt * 0.75 * 1.8;
          n.gait = 0.75;
          out.moving = true;
          faceFire(5);
        } else { n.phase = 5; n.timer = 1.5 + Math.random(); }
        break;
      }
      default:
        faceFire(3);
        n.crouch = Math.max(0, n.crouch - dt);
        if (n.timer <= 0) { n.task = 'wander'; n.target = null; n.wait = 2 + Math.random() * 3; n.awed = false; }
    }
    return out;
  }

  private roleItem(r: Role): M.ItemKind | null {
    return r === 'hunter' ? 'spear' : r === 'farmer' ? 'digstick' : r === 'scribe' ? 'tablet' : r === 'smith' ? 'copper' : null;
  }

  private setNpcHeld(n: Npc, k: M.ItemKind | null): void {
    n.held = k;
    M.setHeld(n.rig, k);
  }

  private updateLabel(n: Npc): void {
    const el = n.label;
    if (this.mode !== 'play' || !n.rig.root.visible || n.rig.root.parent !== this.outdoor) { el.style.display = 'none'; return; }
    const p = n.pos.clone().setY(n.pos.y + 2.4).project(this.camera);
    const far = n.pos.distanceTo(this.ppos) > 22;
    if (p.z > 1 || far) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.transform = `translate(-50%,-100%) translate(${((p.x + 1) / 2) * innerWidth}px,${((1 - p.y) / 2) * innerHeight}px)`;
    const icon = this.rival?.n === n && this.rival.stage !== 'flee' ? '😠 ' : n.task === 'guard' ? '❗ ' : n.task === 'approach' ? '💬 ' : n.task === 'watch' || n.task === 'practice' ? '👀 ' : ROLE_ICON[n.role] || (n.knowsFire && this.epoch === 1 ? '✦ ' : '');
    const html = `${icon}${n.name}`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* ---------------------------------------------------------- dialogue */

  private line(n: Npc): string {
    const asc = this.path === 'ascendant';
    const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
    if (n.task === 'watch') return pick([`${n.name} watches your hands closely, waiting.`, '"Show me. I watch."']);
    if (this.epoch === 3) return this.line3(n, pick);
    if (this.epoch === 2) return this.line2(n, pick);
    if (n.role === 'builder') return pick(['"Wind cannot find us inside. I build more."', `${n.name} is lashing poles together, tongue between their teeth.`]);
    if (n.role === 'hideworker') return pick(['"Bring skins. I make them warm."', `${n.name} is chewing a strip of hide soft.`]);
    if (this.food < 15) return pick(['"Belly empty… the children cry."', `${n.name} looks thin and tired.`]);
    if (n.role === 'firekeeper') return pick(['"Fire is hungry. I feed it sticks. It does not die."', '"Fire is mine to keep now. Night does not frighten us."']);
    if (n.role === 'hunter') return pick(['"Sharp stick! The deer will fall."', '"I go where the deer eat. I wait. I strike."']);
    if (this.isNight() && !this.fireLit) return pick(['"Cold… dark… the wolves are near."', '"Night is long. We stay in the cave."']);
    if (this.everLit) {
      return asc
        ? pick(['They touch the ground before you. "Sky-one gave us the hot light."', '"Fire-Giver… what do you ask of us?"'])
        : pick(['"Stranger makes the hot light! Show us. Show us!"', `${n.name} holds their hands toward the warmth and grins at you.`]);
    }
    return asc
      ? pick([`${n.name} trembles and will not meet your eyes.`, '"You walk with light in your skin. Are you of the sky?"'])
      : pick([`${n.name} eyes your strange clothes. "Hrrm. Not from the valley."`, `${n.name} grips a rock and watches you carefully.`, '"You smell strange. Where is your tribe?"']);
  }

  /** Epoch II: a village that has forgotten the first tribe, but not what it learned. */
  private line2(n: Npc, pick: (a: string[]) => string): string {
    const asc = this.path === 'ascendant';
    if (n.role === 'farmer') return pick(['"Seeds go in, food comes up. I still don\'t understand it, but it works."', '"The deer eat my field when I sleep. I need a fence."', `${n.name} has dirt to the elbows and looks very pleased about it.`]);
    if (n.role === 'baker') return pick(['"Grind, wet, flip. Grind, wet, flip. My arms are like a bear\'s now."', '"Bring me grain. Everyone wants bread now."']);
    if (n.role === 'potter') return pick(['"A pot holds grain all winter. Mice can\'t get in."', `${n.name} turns a coil of clay in their hands, humming.`]);
    if (this.food < 15) return pick(['"The deer are fewer every year. We are hungry."', `${n.name} is chewing a grass stem to forget their belly.`]);
    if (n.role === 'firekeeper') return pick(['"My grandmother\'s grandmother kept this fire. So do I."', '"The fire has not gone out since before anyone remembers."']);
    if (n.role === 'hunter') return pick(['"The herds go further away every season. A day\'s walk now."', '"I hunt like my fathers. But I come back with less."']);
    if (n.role === 'hideworker') return pick(['"Every child in the village has a cloak. I made half of them."', `${n.name} is scraping a hide, flint flashing.`]);
    if (n.role === 'builder') return pick(['"Huts, huts, huts. Could a hut be made of something other than hide?"', '"Mud and straw dry hard in the sun. I have been thinking about that."']);
    if (this.harvested) return pick(['"You made the grass give us food. How?"', `${n.name} keeps looking toward the fields, as if they might vanish.`]);
    return asc
      ? pick([`${n.name} drops to their knees. "The stories said the Fire-Giver would return."`, '"The old songs speak of you. You have not changed at all."', '"What gift have you brought us this time, Sky-one?"'])
      : pick([`${n.name} squints at you. "A stranger. We have not had one in years."`, '"You walk like the people in the old stories. Strange."', '"The wild grain by the meadow? We pick it when we pass. Why?"', `${n.name} offers you a strip of dried meat, then watches you eat it.`]);
  }

  /** Epoch III: a town that has grown too big to remember who owes what. */
  private line3(n: Npc, pick: (a: string[]) => string): string {
    const asc = this.path === 'ascendant';
    const scribe = this.npcs.some((o) => o.role === 'scribe');
    if (n.role === 'scribe') return pick(['"Wedge, wedge, circle. Ten and two. The clay never forgets."', '"People bring me arguments now. I bring them the tablet."', `${n.name} has clay under every fingernail and looks very serious about it.`]);
    if (n.role === 'smith') return pick(['"Green stone in, red metal out. I still don\'t know why."', '"A copper blade stays sharp a whole season. Flint? A week."']);
    if (n.role === 'wheelwright') return pick(['"Round. Everything should be round. I\'m thinking about the pots next."', '"One ox, one cart, ten sacks. My grandfather carried one."']);
    if (!scribe && this.stolen > 0) {
      return pick(['"Grain went missing again. I know it was the family by the wall."', '"I gave nine jars to the store. They say I gave six. Who can prove it?"', `${n.name} is shouting at a neighbour about grain.`, '"The storekeeper swears the jars were full. Then where did it go?"']);
    }
    if (n.role === 'farmer') return pick(['"The fields go all the way to the old palisade now."', '"Good harvest. Too good. Nobody can keep track of it."']);
    if (n.role === 'potter') return pick(['"I make jars faster than they can fill them. Then they argue about the jars."', `${n.name} is pressing a pattern into a wet pot with a thumbnail.`]);
    if (n.role === 'baker') return pick(['"Bread for the whole town, every morning. Ask me how many loaves. I couldn\'t tell you."']);
    if (n.role === 'builder') return pick(['"Mud bricks, three hundred a day. The town needs a wall, a big one."']);
    if (this.food < 15) return pick(['"The store is full but nobody will share until they know whose grain it is."']);
    return asc
      ? pick([`${n.name} bows low. "The priests said you would walk among us again."`, '"Are you the one in the old songs? The one who gave fire, and then grain?"', '"Tell us what the gods want. The priests keep changing their minds."'])
      : pick([`${n.name} looks you over. "Trader? We have grain. Too much grain, and too many arguments."`, '"You count well, stranger? We could use someone who counts."', '"There is green stone in the north-west hills. Pretty. Useless."', `${n.name} is drawing marks in the dirt with a stick, then rubbing them out.`]);
  }

  private openNpc(n: Npc, opener?: string, theyCame = false): void {
    this.dialogueNpc = n;
    if (n.task === 'wander') { n.target = null; n.wait = 999; }
    if (!n.talked) {
      n.talked = true;
      this.met = true;
      // What you wear when they first meet you is what they tell each other about you.
      if (this.dressed === 'hide') this.trust = Math.min(100, this.trust + 6);
      else { this.trust = Math.min(100, this.trust + 2); this.addAwe(4); }
    }
    if (!this.contacted) { this.contacted = true; this.firstContact(n, theyCame); return; }
    this.renderDialogue(n, opener ?? this.line(n));
  }

  /** The first person you meet in each epoch: how do you present yourself? */
  private firstContact(n: Npc, theyCame = false): void {
    const coat = this.dressed === 'coat';
    // Whoever stood guard is still holding the stone.
    const armed = coat || n.held === 'stick';
    const humble = (text: string, trust: number, awe: number) => () => {
      this.trust = Math.min(100, this.trust + trust);
      this.addAwe(awe);
      this.renderDialogue(n, text);
    };
    const flare = (text: string) => () => {
      this.addAwe(20);
      this.envy = Math.min(100, this.envy + 5);
      this.dependence += 3;
      for (let i = 0; i < 30; i++) this.spark(this.ppos.clone().setY(this.ppos.y + 1), 0x9ffbff, 1);
      this.renderDialogue(n, text);
    };
    let text: string, opts: DialogueOption[];
    if (this.epoch === 1) {
      text = coat
        ? theyCame
          ? `${n.name} edges toward you with a stone raised, ready to run, and stops an arm's length away. Their eyes go up and down your coat, which catches the light in a way nothing in this valley does. "What… are you?"`
          : `${n.name} freezes. Their eyes go to your coat, which catches the light in a way nothing in this valley does. They grip a rock.`
        : theyCame
          ? `${n.name} walks right up to you and looks you over. The hide wrap fools them for a moment, but you walk wrong, and you smell wrong. "You. Which people? Why you walk alone?"`
          : `${n.name} squints at you. The hide wrap fools them for a moment, but you walk wrong, and you smell wrong. They grip a rock.`;
      const calm = armed ? `${n.name} lowers the rock, slowly.` : `${n.name}'s shoulders drop.`;
      opts = [
        { label: 'Crouch down and show your empty hands <small>(they will see a stranger)</small>', fn: humble(`${calm} Then they hand you a strip of dried meat and watch you eat it. <b>(+8 Trust)</b>`, 8, -3) },
        { label: 'Let the link on your wrist flare with light <small>(they will see something more)</small>', fn: flare(`Cyan light spills from your wrist. ${n.name} ${armed ? 'drops the rock and ' : ''}throws themselves flat on the ground. By nightfall, the whole tribe has heard. <b>(Awe +20)</b>`) },
      ];
    } else if (this.path === 'ascendant') {
      text = `${n.name} sees you and goes pale. "${this.epoch === 2 ? 'The Fire-Giver' : 'The one from the old songs'}…" They drop to their knees, and the people behind them do the same.`;
      opts = [
        { label: 'Let them kneel <small>(the old story is true)</small>', fn: () => { this.addAwe(8); this.envy = Math.min(100, this.envy + 10); this.renderDialogue(n, `They stay on their knees until you tell them to rise. <b>(Awe +8)</b>`); } },
        { label: 'Lift them up: you are only a traveler <small>(let the story fade)</small>', fn: humble(`You pull ${n.name} to their feet. "Just a traveler," you say. They do not quite believe you, but they want to. <b>(Awe −15, +6 Trust)</b>`, 6, -15) },
      ];
    } else {
      text = theyCame
        ? `${n.name} breaks off from the others and comes straight over. "A stranger. We have not had one in a long time. Where from?"`
        : `${n.name} squints at you. "A stranger. We have not had one in a long time."`;
      opts = [
        { label: 'Trade news like any traveler would', fn: humble(`You swap stories of the road. ${n.name} laughs at one of them. <b>(+6 Trust)</b>`, 6, -2) },
        { label: 'Let the link on your wrist flare with light', fn: flare(`${n.name} stumbles back from the light and falls to their knees. "The old stories…" <b>(Awe +20)</b>`) },
      ];
    }
    this.ui.openDialogue(n.name, text, opts);
  }

  private renderDialogue(n: Npc, text: string): void {
    const wand = this.path === 'wanderer';
    const opts: DialogueOption[] = [{ label: 'Talk', fn: () => this.renderDialogue(n, this.line(n)) }];

    if (wand) {
      const gift = (['grass', 'flint', 'stick', 'clay'] as const).find((k) => this.inv[k] > 0);
      opts.push({
        label: `Offer a gift${gift ? ` (${gift === 'grass' ? 'dry grass' : gift})` : ''}`,
        disabled: gift ? undefined : 'nothing to give',
        fn: () => {
          this.inv[gift!]--;
          this.trust = Math.min(100, this.trust + 6);
          this.refreshHeld();
          this.renderDialogue(n, `${n.name} turns the gift over in their hands, then nods slowly. <b>(+6 Trust)</b>`);
        },
      });
    }

    const L = this.lesson;
    if (L && L.student === n) {
      opts.push({ label: 'Stop the lesson for now', fn: () => { this.cancelLesson(); this.closeDialogue(); } });
    } else if (n.task === 'wander') {
      const teach = (skill: Skill, ok: boolean, why?: string) => {
        if (!ok) return;
        const def = SKILLS[skill];
        const busy = L ? `already teaching ${L.student.name}` : why;
        opts.push({
          label: `${wand ? 'Teach' : 'Show them'}: ${def.name} <small>(${skill === 'spear' ? 'take them hunting: you go first, then they try' : 'you go first, they copy'})</small>`,
          disabled: busy ?? (wand && this.trust < def.trust ? `needs Trust ${def.trust}` : undefined),
          fn: () => this.startLesson(n, skill),
        });
        opts.push({
          label: `Put ${def.name} straight into their head through the wrist link <small>(instant: they will see a god, and lean on you)</small>`,
          disabled: busy ?? (skill === 'fire' || this.hasItems(def.needs) ? undefined : `needs ${def.needText}`),
          fn: () => this.bestow(n, skill),
        });
      };
      teach('fire', this.everLit && !n.knowsFire);
      teach('spear', this.inv.spear > 0 && n.role !== 'hunter', n.role === 'firekeeper' ? 'busy keeping the fire' : n.role === 'hideworker' ? 'busy working hides' : undefined);
      const busyRole = n.role !== 'none' ? `already has a role` : undefined;
      teach('hide', this.inv.hide > 0 && !this.npcs.some((o) => o.role === 'hideworker'), busyRole);
      teach('shelter', this.inv.hide > 0 && !this.npcs.some((o) => o.role === 'builder'), busyRole);
      if (this.epoch === 3) {
        const free = n.role === 'none' || n.role === 'hunter' ? undefined : 'already has a role';
        const count = (r: Role) => this.npcs.filter((o) => o.role === r).length;
        teach('write', this.wrote && count('scribe') < 2, free);
        teach('smelt', this.smelted && count('smith') < 1, free);
        teach('wheel', this.wrote && this.inv.stick > 0 && count('wheelwright') < 1, free);
      }
      if (this.epoch >= 2) {
        // Hunters may put down the spear for a field: that is how it happened.
        const free = n.role === 'none' || n.role === 'hunter' ? undefined : 'already has a role';
        teach('sow', this.inv.digstick > 0 && this.npcs.filter((o) => o.role === 'farmer').length < 3, free);
        teach('grind', this.harvested && !this.npcs.some((o) => o.role === 'baker'), free);
        teach('pottery', this.inv.clay > 0 && !this.npcs.some((o) => o.role === 'potter'), free);
      }
    }
    if (n.role === 'scribe' && this.inv.tablet > 0) {
      opts.push({
        label: `Give your tablets (${this.inv.tablet}) to the scribe`,
        disabled: this.archive >= MAX_ARCHIVE ? 'the shelves are full' : undefined,
        fn: () => {
          const put = Math.min(this.inv.tablet, MAX_ARCHIVE - this.archive);
          this.archive += put;
          this.inv.tablet -= put;
          this.refreshHeld();
          this.renderDialogue(n, `${n.name} reads your marks under their breath, nods, and shelves them. "Neat. Your tens are good."`);
        },
      });
    }
    if ((n.role === 'farmer' || n.role === 'baker') && this.inv.grain > 0) {
      opts.push({
        label: `Put your grain (${this.inv.grain}) in the village stores`,
        disabled: this.granary >= this.grainCap() ? 'the stores are full: make pots' : undefined,
        fn: () => {
          const put = Math.min(this.inv.grain, this.grainCap() - this.granary);
          this.granary += put;
          this.inv.grain -= put;
          this.refreshHeld();
          this.renderDialogue(n, `${n.name} pours the grain into the store. "Food for the cold months."`);
        },
      });
    }
    if (n.role === 'hideworker' && this.inv.hide > 0) {
      opts.push({
        label: `Hand over hides (${this.inv.hide}) to make cloaks`,
        fn: () => {
          this.campHides += this.inv.hide;
          this.inv.hide = 0;
          this.renderDialogue(n, `${n.name} piles the hides by the cave. "I make them warm. One for each."`);
        },
      });
    }

    opts.push({ label: 'Leave', fn: () => this.closeDialogue() });
    const roleName = ROLE_NAME[n.role] ? ` — ${ROLE_NAME[n.role]}` : '';
    this.ui.openDialogue(`${n.name}${roleName}`, text, opts);
  }

  private closeDialogue(): void {
    if (this.dialogueNpc) this.dialogueNpc.wait = 1;
    this.dialogueNpc = null;
    this.modal = false;
    this.ui.closeDialogue();
  }

  /* ---------------------------------------------------------- lessons */

  private hasItems(needs: Partial<Inv>): boolean {
    return (Object.keys(needs) as (keyof Inv)[]).every((k) => this.inv[k] >= needs[k]!);
  }

  private takeItems(needs: Partial<Inv>): void {
    for (const k of Object.keys(needs) as (keyof Inv)[]) this.inv[k] -= needs[k]!;
    this.refreshHeld();
  }

  coaching(): boolean {
    return !!this.lesson && this.lesson.stage !== 'demo';
  }

  /** A point in front of the player. */
  private front(d: number, side = 0): THREE.Vector3 {
    const s = Math.sin(this.pface), c = Math.cos(this.pface);
    return new THREE.Vector3(this.ppos.x + s * d + c * side, this.ppos.y, this.ppos.z + c * d - s * side);
  }

  private startLesson(n: Npc, skill: Skill): void {
    this.closeDialogue();
    n.task = 'watch';
    n.target = null;
    this.lesson = { student: n, skill, stage: 'demo', spot: new THREE.Vector3(), step: 0, misses: 0, t: 0, zone: 0.5, wait: 0, hit: false, text: '' };
    const def = SKILLS[skill];
    const what = def.demo.split(': ')[1];
    this.ui.toast(`${n.name} follows you, watching closely. <b>Do it first so they can see:</b> ${what}.${this.hasItems(def.needs) ? '' : ` <i>You'll need ${def.needText}.</i>`}`);
  }

  private cancelLesson(quiet = false): void {
    const L = this.lesson;
    if (!L) return;
    if (L.deer) L.deer.held = false;
    L.student.crouch = 0;
    L.student.task = 'wander';
    L.student.wait = 1;
    L.student.target = null;
    this.lesson = null;
    this.ui.closeCoach();
    if (!quiet) this.ui.toast(`${L.student.name} wanders off. You can start the lesson again any time.`);
  }

  private finishDemo(kill?: Deer): void {
    const L = this.lesson!;
    const n = L.student;
    // A spear lesson ends with a real kill: the student pulls your spear out of the deer and keeps it.
    if (kill?.spearIn) kill.spearIn = false;
    else this.takeItems(SKILLS[L.skill].needs);
    if (L.skill === 'fire') for (let i = 0; i < 28; i++) this.spark(this.front(0.8), i % 2 ? 0xff9a2a : 0xffe27a, 1);
    if (L.skill === 'spear') this.setNpcHeld(n, 'spear');
    const flavor: Record<Skill, string> = {
      fire: 'Your sparks catch, and a small flame flickers between you.',
      spear: `${n.name} saw all of it: the slow creep downwind, the throw. They run to the deer and pull your spear out of it, wide-eyed. Their own sticks never once did that.`,
      hide: 'Fat peels away in long strips under the flint. Then you hand them a fresh hide.',
      shelter: 'You lean three poles together and throw the hide over them. Then you pull it down and hand them the poles.',
      sow: 'You break a strip of soil and press the seeds in, one by one. Then you hand them the grain.',
      grind: 'You rub the husks off, grind the grain to flour, and bake a flatbread on the hearth. Then you hand them grain of their own.',
      pottery: 'You roll coils, stack them into a pot and smooth the joins. Then you squash it flat and hand them the clay.',
      write: 'You smooth the clay flat and press a row of wedges into it: one for each jar. Then you hand them the stylus and fresh clay.',
      smelt: 'You pack ore and charcoal into the kiln and blow until it roars. Then you rake it out and hand them more ore.',
      wheel: 'You peg three planks together and carve them round. Then you knock it apart and hand them the wood.',
    };
    this.ui.toast(`${flavor[L.skill]} <b>Now ${n.name} tries. Coach them.</b>`);
    L.stage = 'walk';
    L.spot = this.front(1.6, 0.9);
    n.task = 'practice';
    n.target = null;
    if (L.skill === 'spear') {
      L.deer = this.stalkDeer(n);
      this.ui.toast(`${n.name} sets off after another deer, crouching the way you did. <b>Go with them</b> and coach them when they get close.`);
    }
  }

  private beginPractice(): void {
    const L = this.lesson!;
    L.stage = 'practice';
    L.step = 0;
    this.newZone(L);
    this.ui.openCoach(`Coaching ${L.student.name}: ${SKILLS[L.skill].name}`);
  }

  private newZone(L: Lesson): void {
    L.zone = 0.2 + Math.random() * 0.6;
    L.t = Math.random() * 3;
  }

  private zoneWidth(L: Lesson): number { return [0.26, 0.2, 0.15][L.step] ?? 0.15; }
  private marker(L: Lesson): number { return 0.5 + 0.5 * Math.sin(L.t * (1.8 + L.step * 0.55)); }

  private coachPress(): void {
    const L = this.lesson!;
    if (L.stage !== 'practice') return;
    const step = SKILLS[L.skill].steps[L.step];
    L.hit = Math.abs(this.marker(L) - L.zone) <= this.zoneWidth(L) / 2;
    L.text = (L.hit ? step.ok : step.miss).replaceAll('%n', L.student.name);
    L.stage = 'result';
    L.wait = 1.4;
    if (!L.hit) L.misses++;
    else if (L.skill === 'fire') for (let i = 0; i < 14; i++) this.spark(L.student.pos, 0xffe27a, 2);
  }

  private updateLesson(dt: number): void {
    const L = this.lesson;
    if (!L || (L.stage !== 'practice' && L.stage !== 'result')) return;
    const steps = SKILLS[L.skill].steps;
    const name = L.student.name;
    const dots = steps.map((_, i) => (i < L.step || (i === L.step && L.stage === 'result' && L.hit) ? 'done' : i === L.step ? 'cur' : 'todo') as 'done' | 'cur' | 'todo');
    if (L.stage === 'practice') {
      L.t += dt;
      const st = steps[L.step];
      this.ui.setCoach(st.cue.replaceAll('%n', name), `${st.hint} Press <kbd>E</kbd> when the marker is in the gold.`, dots);
      this.ui.setCoachTrack(L.zone, this.zoneWidth(L), this.marker(L), null);
      return;
    }
    this.ui.setCoach(L.text, L.hit ? '&nbsp;' : 'They try again…', dots);
    this.ui.setCoachTrack(L.zone, this.zoneWidth(L), this.marker(L), L.hit ? 'hit' : 'miss');
    if ((L.wait -= dt) > 0) return;
    if (L.hit) L.step++;
    if (L.step >= steps.length) this.completeLesson();
    else { L.stage = 'practice'; this.newZone(L); }
  }

  private completeLesson(): void {
    const L = this.lesson!;
    const n = L.student;
    this.lesson = null;
    n.crouch = 0;
    if (L.skill === 'spear' && L.deer?.alive) {
      // The student's own throw, for real.
      const d = L.deer;
      const from = n.pos.clone().setY(n.pos.y + 1.5), to = d.pos.clone().setY(d.pos.y + 0.9);
      const t = from.distanceTo(to) / 22, vel = to.sub(from).divideScalar(t);
      vel.y += 0.5 * SPEAR_GRAVITY * t;
      this.launch(from, vel, n, d, true);
      d.held = false;
    }
    this.ui.closeCoach();
    n.task = 'wander';
    n.wait = 2;
    n.target = null;
    const clean = L.misses === 0;
    let bonus = '';
    if (this.path === 'wanderer') {
      const t = clean ? 8 : 4;
      this.trust = Math.min(100, this.trust + t);
      this.divergence += 4;
      bonus = clean ? ` A perfect lesson. (+${t} Trust)` : ` (+${t} Trust)`;
    } else {
      this.divergence += 6;
      this.dependence += 3;
      bonus = ' They learned it with their own hands, not from a vision.';
    }
    this.addAwe(-2); // they watched you fumble and try again, like anyone
    this.ui.toast(`${this.learn(n, L.skill)}${bonus}`, 'big');
  }

  /** Apply a learned skill and return the announcement. */
  private learn(n: Npc, skill: Skill): string {
    if (skill === 'fire') {
      n.knowsFire = true;
      if (!this.npcs.some((o) => o.role === 'firekeeper') && n.role === 'none') {
        n.role = 'firekeeper';
        return `${n.name} makes fire on their own! <b>${n.name} is now the tribe's Firekeeper.</b>`;
      }
      return `${n.name} makes fire on their own!`;
    }
    if (skill === 'spear') {
      n.role = 'hunter';
      this.setNpcHeld(n, 'spear');
      return `${n.name}'s spear flies true and the deer goes down. <b>${n.name} is now a Hunter</b>, and will lead hunts with stone-tipped spears when food runs low.`;
    }
    if (skill === 'sow') {
      n.role = 'farmer';
      this.setNpcHeld(n, 'digstick');
      const spot = this.fieldSpot(true);
      if (spot) this.sowField(this.addField(spot.x, spot.z));
      const count = this.npcs.filter((o) => o.role === 'farmer').length;
      return `${n.name} sows a field of their own! <b>${n.name} is now a Farmer</b>${count > 1 ? ` (${count} farmers)` : ''} and will tend, harvest and resow the fields.`;
    }
    if (skill === 'write') {
      n.role = 'scribe';
      this.setNpcHeld(n, 'tablet');
      this.scribeT = SCRIBE_TIME * 0.5; // the first count comes quickly
      const count = this.npcs.filter((o) => o.role === 'scribe').length;
      return `${n.name} presses a whole tablet without help! <b>${n.name} is now a Scribe</b>${count > 1 ? ` (${count} scribes)` : ''} and will keep the storehouse records.`;
    }
    if (skill === 'smelt') {
      n.role = 'smith';
      this.setNpcHeld(n, 'copper');
      return `${n.name} pulls copper from the kiln on their own. <b>${n.name} is now the Smith</b> and will make copper sickles: every harvest brings in more.`;
    }
    if (skill === 'wheel') {
      n.role = 'wheelwright';
      this.setNpcHeld(n, null);
      this.addCart();
      return `${n.name} rolls the town's first cart up to the storehouse. <b>${n.name} is now the Wheelwright.</b> Carts let the farmers bring in the harvest much faster.`;
    }
    if (skill === 'grind') {
      n.role = 'baker';
      this.setNpcHeld(n, null);
      this.addQuern();
      return `${n.name} bakes their first flatbread. <b>${n.name} is now the Baker</b> and will turn the village's stored grain into bread.`;
    }
    if (skill === 'pottery') {
      n.role = 'potter';
      this.setNpcHeld(n, null);
      this.addPot();
      return `${n.name} pulls a whole pot from the embers. <b>${n.name} is now the Potter.</b> Every pot lets the village store more grain.`;
    }
    if (skill === 'shelter') {
      n.role = 'builder';
      const plot = this.hutPlot();
      if (plot) this.placeHut(plot[0], plot[1]);
      return `${n.name} has built the tribe's first hut! <b>${n.name} is now the Builder</b> and will put up more on their own.`;
    }
    n.role = 'hideworker';
    this.giveCloak(n);
    return `${n.name} wears the first cloak. <b>${n.name} is now the Hide-worker.</b> Bring hides from hunts and they will make cloaks for everyone.`;
  }

  private addQuern(): void {
    const q = M.makeQuern(this.rng);
    const x = this.world.firePos.x + 2.6, z = this.world.firePos.z + 2.2;
    q.position.set(x, heightAt(x, z), z);
    this.outdoor.add(q);
    this.world.statics.add(q);
    this.grow(q);
  }

  private bestow(n: Npc, skill: Skill): void {
    if (skill !== 'fire') this.takeItems(SKILLS[skill].needs);
    this.divergence += 10;
    this.dependence += 12;
    this.addAwe(12);
    this.envy = Math.min(100, this.envy + 8);
    const msg = this.learn(n, skill);
    this.renderDialogue(n, `You touch ${n.name}'s brow and the link hums. The knowledge pours in as a vision. They will treat it as a sacred gift, and you as its only source. ${msg} <b>(Awe +12)</b>`);
  }

  /* ---------------------------------------------------------- hides & food */

  private cloakedCount(): number { return this.npcs.filter((n) => n.cloaked).length; }

  private giveCloak(n: Npc): void {
    if (n.cloaked) return;
    n.cloaked = true;
    M.addCloak(n.rig, [0x8a6a48, 0x7a5a3c, 0x9a7a52][Math.floor(Math.random() * 3)]);
  }

  private updateHides(dt: number): void {
    const worker = this.npcs.find((n) => n.role === 'hideworker' && n.task === 'wander');
    const bare = this.npcs.filter((n) => !n.cloaked);
    if (!worker || !this.campHides || !bare.length) { this.hideT = 0; return; }
    if ((this.hideT += dt) < 18) return;
    this.hideT = 0;
    this.campHides--;
    const who = bare[Math.floor(Math.random() * bare.length)];
    this.giveCloak(who);
    this.ui.toast(`${worker.name} has made a cloak for ${who.name}. (${this.cloakedCount()}/${this.npcs.length} cloaked)`);
  }

  private updateFood(dt: number): void {
    this.feastT -= dt;
    if (!this.met) return;
    this.food = Math.max(0, this.food - dt * 0.09);
    if (this.food <= 0 && this.hungryDay !== this.day) {
      this.hungryDay = this.day;
      if (this.path === 'wanderer') this.trust = Math.max(0, this.trust - 4);
      this.ui.toast('The tribe is starving. Hunt, and cook what you catch.');
    }
  }

  /**
   * They have always hunted: trained hunters go when food dips below 55, everyone else only when they are
   * getting hungry, with sharpened sticks, and they usually come back with nothing.
   */
  private updateAutoHunt(dt: number): void {
    const free = this.npcs.filter((n) => n.task === 'wander' && n !== this.dialogueNpc && n !== this.rival?.n);
    const hunters = free.filter((n) => n.role === 'hunter');
    const party = hunters.length ? hunters.slice(0, 2) : free.filter((n) => n.role === 'none').slice(0, 2);
    const hungry = hunters.length ? this.food <= 55 : this.food <= 35;
    if (!this.met || !party.length || this.hunt || !hungry) { this.autoHuntT = 0; return; }
    if ((this.autoHuntT += dt) < (hunters.length ? 25 : 50)) return;
    this.autoHuntT = 0;
    this.startHunt(party, true);
  }

  /* ---------------------------------------------------------- farming (Epoch II) */

  grainCap(): number { return 10 + this.pots * 5; }

  private addField(x: number, z: number): Field {
    const rig = M.makeField(this.rng);
    rig.root.position.set(x, heightAt(x, z) - 0.04, z);
    rig.root.rotation.y = Math.atan2(this.world.firePos.x - x, this.world.firePos.z - z);
    this.outdoor.add(rig.root);
    this.world.addSoft(x, z, 1.7);
    this.world.clearPickups(x, z, 2);
    const f: Field = { rig, pos: new THREE.Vector3(x, heightAt(x, z), z), growth: 0, sown: false };
    this.fields.push(f);
    if (this.mode === 'play' && !this.interior) for (let i = 0; i < 10; i++) this.spark(f.pos, 0x5e432c, 1);
    return f;
  }

  private sowField(f: Field): void {
    f.sown = true;
    f.growth = 0.02;
    M.setFieldGrowth(f.rig, f.growth);
  }

  /** Open ground for a new field: in the meadow during play, anywhere flat around the village in the timelapse. */
  private fieldSpot(meadow: boolean, maxR = 40): THREE.Vector3 | null {
    const c = meadow ? this.world.meadow : this.world.firePos;
    for (let i = 0; i < 80; i++) {
      const a = Math.random() * TAU, r = meadow ? Math.sqrt(Math.random()) * 13 : 12 + Math.random() * (maxR - 12);
      const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
      if (Math.abs(heightAt(x, z) - c.y) > 1.4) continue;
      if (!meadow && this.palisade && Math.abs(Math.hypot(x - c.x, z - c.z) - 31) < 2.6) continue;
      if (meadow ? this.world.fieldOk(x, z, 1.9) : this.world.isClear(x, z, 1.9)) return new THREE.Vector3(x, 0, z);
    }
    return null;
  }

  private addPot(): void {
    this.pots++;
    const a = this.pots * 0.9, x = this.world.cavePos.x + 4 + Math.cos(a) * 1.2, z = this.world.cavePos.z + 5 + Math.sin(a) * 0.8;
    const p = M.makePot(this.rng, 0.9 + Math.random() * 0.3);
    p.position.set(x, heightAt(x, z), z);
    this.outdoor.add(p);
    this.world.statics.add(p);
    this.grow(p);
  }

  private farmJob(n: Npc, job: FarmJob): void {
    n.task = 'farm';
    n.phase = 0;
    n.job = job;
    const off = n.pos.clone().sub(job.pos).setY(0);
    if (off.lengthSq() < 0.01) off.set(1, 0, 0);
    n.target = job.pos.clone().add(off.normalize().multiplyScalar(2));
  }

  private finishFarmJob(n: Npc, job: FarmJob): void {
    const f = job.field;
    if (job.kind === 'harvest' && f && f.sown && f.growth >= 1) {
      const yieldN = this.harvestYield();
      const got = Math.min(yieldN, this.grainCap() - this.granary);
      this.granary += got;
      this.sowField(f); // part of the harvest goes straight back in
      if (this.quiet.harvest++ % 3 === 0) {
        this.ui.toast(got < yieldN ? `${n.name} brings in the harvest, but the stores are full and grain rots on the ground. <b>Pots would help.</b>` : `${n.name} harvests a field and resows it. <b>(Grain store ${this.granary}/${this.grainCap()})</b>`);
      }
    } else if (job.kind === 'sow' && f && !f.sown && this.granary >= 1) {
      this.granary--;
      this.sowField(f);
    } else if (job.kind === 'new' && this.granary >= 2 && this.world.fieldOk(job.pos.x, job.pos.z, 1.9)) {
      this.granary -= 2;
      this.sowField(this.addField(job.pos.x, job.pos.z));
      this.ui.toast(`${n.name} has broken new ground for another field. (${this.fields.length} fields)`);
    }
    this.setNpcHeld(n, 'digstick');
  }

  private updateFarming(dt: number): void {
    for (const f of this.fields) {
      if (!f.sown || f.growth >= 1) continue;
      const before = f.growth;
      f.growth = Math.min(1, f.growth + dt / GROW_TIME);
      if (Math.floor(before * 40) !== Math.floor(f.growth * 40) || f.growth >= 1) M.setFieldGrowth(f.rig, f.growth);
    }
    const farmers = this.npcs.filter((n) => n.role === 'farmer');
    for (const n of farmers) {
      if (n.task !== 'wander' || this.dialogueNpc === n || (n.farmT += dt) < this.farmEvery()) continue;
      n.farmT = 0;
      const taken = new Set(this.npcs.map((o) => o.job?.field));
      const ripe = this.fields.find((f) => f.sown && f.growth >= 1 && !taken.has(f));
      const bare = this.fields.find((f) => !f.sown && !taken.has(f));
      if (ripe) this.farmJob(n, { kind: 'harvest', pos: ripe.pos, field: ripe });
      else if (bare && this.granary >= 1) this.farmJob(n, { kind: 'sow', pos: bare.pos, field: bare });
      else if (this.granary >= 2 && this.fields.length < Math.min(MAX_FIELDS, 2 + farmers.length * 3)) {
        const spot = this.fieldSpot(true);
        if (spot) this.farmJob(n, { kind: 'new', pos: spot });
      }
    }
    const baker = this.npcs.find((n) => n.role === 'baker');
    if (baker && this.granary >= 2) {
      if ((this.bakeT += dt) >= 20) {
        this.bakeT = 0;
        this.granary -= 2;
        this.food = Math.min(100, this.food + 16);
        if (this.quiet.bake++ % 4 === 0) this.ui.toast(`${baker.name} bakes a stack of flatbread for the village. <b>(Food +16)</b>`);
      }
    } else if (!baker && this.granary >= 2 && this.food < 40) {
      if ((this.eatT += dt) >= 25) {
        this.eatT = 0;
        this.granary -= 2;
        this.food = Math.min(100, this.food + 8);
        this.ui.toast('The village boils stored grain into a thin porridge. <b>(Food +8)</b> A baker would get more out of it.');
      }
    }
    const potter = this.npcs.find((n) => n.role === 'potter' && n.task === 'wander');
    if (potter && this.pots < 6 && (this.potT += dt) >= 35) {
      this.potT = 0;
      this.addPot();
      this.ui.toast(`${potter.name} has fired another storage pot. <b>(Grain store holds ${this.grainCap()})</b>`);
    }
  }

  /* ---------------------------------------------------------- the town (Epoch III) */

  private has(r: Role): boolean { return this.npcs.some((n) => n.role === r); }

  /** Copper sickles cut more grain per field. */
  private harvestYield(): number { return this.has('smith') ? 8 : 5; }

  /** Carts bring the harvest in faster, so farmers get through more fields. */
  private farmEvery(): number { return this.has('wheelwright') ? 8 : 14; }

  private updateTown(dt: number): void {
    if (this.kiln) {
      const mouth = this.kiln.obj.userData.mouth as THREE.Mesh;
      const hot = this.has('smith') || (this.holdId === 'kiln' && this.holdT > 0);
      mouth.visible = hot;
      if (hot && !this.interior && Math.random() < dt * 6) this.spark(this.kiln.pos.clone().setY(this.kiln.pos.y + 1.4), 0x77706a, 0);
    }
    if (!this.met) return;
    const scribes = this.npcs.filter((n) => n.role === 'scribe');
    // Without records, nobody can prove what they gave, and grain walks out of the store.
    if (!scribes.length && this.granary >= 4) {
      if ((this.thiefT += dt) >= THEFT_TIME) {
        this.thiefT = 0;
        const lost = Math.min(this.granary, 3);
        this.granary -= lost;
        this.stolen += lost;
        const a = this.npcs[Math.floor(Math.random() * this.npcs.length)];
        const b = this.npcs.find((n) => n !== a && Math.random() < 0.5) ?? this.npcs.find((n) => n !== a)!;
        if (this.path === 'wanderer') this.trust = Math.max(0, this.trust - 1);
        this.ui.toast(this.quiet.theft++ === 0
          ? `<b>${lost} grain has vanished from the storehouse.</b> ${a.name} blames ${b.name}. ${b.name} blames the storekeeper. Nobody can prove anything. <i>If only someone had counted.</i>`
          : `Grain is missing from the store again (−${lost}). ${a.name} and ${b.name} are shouting about it.`);
      }
    } else this.thiefT = 0;
    if (scribes.length) {
      if ((this.scribeT += dt * scribes.length) >= SCRIBE_TIME) {
        this.scribeT = 0;
        const s = scribes[Math.floor(Math.random() * scribes.length)];
        if (this.archive < MAX_ARCHIVE) this.archive++;
        if (!this.recorded) {
          this.recorded = true;
          this.ui.toast(`${s.name} has counted every jar in the storehouse and written down who gave what. <b>The grain has stopped disappearing.</b> Now the town should hear it.`, 'big');
        } else if (this.quiet.scribe++ % 3 === 0 && this.archive < MAX_ARCHIVE) {
          this.ui.toast(`${s.name} files another tablet. <b>(${this.archive} records)</b>`);
        }
      }
    }
    const ww = this.npcs.find((n) => n.role === 'wheelwright' && n.task === 'wander');
    if (ww && this.carts.length < MAX_CARTS) {
      if ((this.cartT += dt) >= 40) {
        this.cartT = 0;
        this.addCart();
        this.ui.toast(`${ww.name} has finished another cart. (${this.carts.length} carts)`);
      }
    }
  }

  private addCart(): void {
    const base = this.store ? this.store.pos : this.world.firePos;
    for (let i = 0; i < 30; i++) {
      const a = Math.random() * TAU, r = 5 + Math.random() * 3;
      const x = base.x + Math.cos(a) * r, z = base.z + Math.sin(a) * r;
      if (!this.world.isClear(x, z, 1.2)) continue;
      const c = M.makeCart(this.rng);
      c.position.set(x, heightAt(x, z), z);
      c.rotation.y = Math.random() * TAU;
      this.outdoor.add(c);
      this.world.statics.add(c);
      this.world.block(x, z, 1.0);
      this.carts.push(c);
      this.grow(c);
      return;
    }
  }

  /** Epoch III's "feast": the scribe reads the town's first record aloud, and the arguments stop. */
  private readRecord(): void {
    this.feasted = true;
    const scribe = this.npcs.find((n) => n.role === 'scribe')!;
    if (this.path === 'wanderer') this.trust = Math.min(100, this.trust + 20);
    else this.dependence += 4;
    this.ui.toast(`${scribe.name} holds up the tablet and reads it out, family by family, jar by jar. There is a long silence. Then ${this.npcs.find((n) => n !== scribe)!.name} laughs, and everyone starts talking at once. <b>For the first time, the town's memory is written down, not argued about.</b>`, 'big');
    setTimeout(() => this.ui.toast('Keep teaching: copper from the green stone in the north-west hills, wheels, more scribes. When you are ready, rest on the furs in the <b>cave</b> to let the years pass.'), 6500);
    this.gather(scribe, 'tablet');
  }

  /* ---------------------------------------------------------- time skip */

  private legacy(): { id: string; text: string; done: boolean }[] {
    if (this.epoch === 3) {
      const scribes = this.npcs.filter((n) => n.role === 'scribe').length;
      return [
        { id: 'scribes2', text: `Train a second scribe (${Math.min(scribes, 2)}/2)`, done: scribes >= 2 },
        { id: 'smith', text: this.smelted || this.has('smith') ? `Teach someone to smelt copper (Trust ${TRUST_SMELT})` : 'Dig copper ore in the north-west hills and smelt it in the kiln by the storehouse', done: this.has('smith') },
        { id: 'wheel', text: `Teach someone to make wheels (Trust ${TRUST_WHEEL}; 4 sticks)`, done: this.has('wheelwright') },
        { id: 'archive', text: `Keep a dozen records (${Math.min(this.archive, 12)}/12)`, done: this.archive >= 12 },
        { id: 'store3', text: `Fill the storehouse (${Math.min(this.granary, 25)}/25)`, done: this.granary >= 25 },
        { id: 'fed3', text: `Keep the town fed (${Math.round(this.food)}/70)`, done: this.food >= 70 },
      ];
    }
    if (this.epoch === 2) {
      const farmers = this.npcs.filter((n) => n.role === 'farmer').length;
      const has = (r: Role) => this.npcs.some((n) => n.role === r);
      return [
        { id: 'farmers2', text: `Train a second farmer (${Math.min(farmers, 2)}/2)`, done: farmers >= 2 },
        { id: 'baker', text: `Teach someone to grind and bake (Trust ${TRUST_GRIND})`, done: has('baker') },
        { id: 'potter', text: this.inv.clay || has('potter') ? `Teach someone to make pots (Trust ${TRUST_POT})` : 'Dig clay by the western rocks, then teach someone to make pots', done: has('potter') },
        { id: 'fields6', text: `Six fields under the plough (${Math.min(this.fields.filter((f) => f.sown).length, 6)}/6)`, done: this.fields.filter((f) => f.sown).length >= 6 },
        { id: 'store', text: `Fill the grain stores (${Math.min(this.granary, 20)}/20)`, done: this.granary >= 20 },
        { id: 'fed2', text: `Keep the village fed (${Math.round(this.food)}/70)`, done: this.food >= 70 },
      ];
    }
    const knows = this.npcs.filter((n) => n.knowsFire).length;
    const hunters = this.npcs.filter((n) => n.role === 'hunter').length;
    const total = this.npcs.length;
    return [
      { id: 'allfire', text: `Everyone can make fire (${knows}/${total})`, done: knows === total },
      { id: 'hunters', text: `Train a second hunter (${Math.min(hunters, 2)}/2)`, done: hunters >= 2 },
      { id: 'hides', text: this.inv.hide || this.npcs.some((n) => n.role === 'hideworker') ? `Teach someone to work hides (Trust ${TRUST_HIDE})` : 'Bring back a hide from a hunt, then teach someone to work it', done: this.npcs.some((n) => n.role === 'hideworker') },
      { id: 'shelter', text: this.inv.hide || this.npcs.some((n) => n.role === 'builder') ? `Teach someone to build shelters (Trust ${TRUST_SHELTER})` : 'Bring back another hide, then teach someone to build shelters', done: this.npcs.some((n) => n.role === 'builder') },
      { id: 'cloaks', text: `Cloak the whole tribe (${this.cloakedCount()}/${total})`, done: this.cloakedCount() === total },
      { id: 'fed', text: `Fill the food stores (${Math.round(this.food)}/70)`, done: this.food >= 70 },
    ];
  }

  private askTimeSkip(): void {
    this.modal = true;
    const todo = this.legacy().filter((o) => !o.done).map((o) => `◇ ${o.text}`);
    const text = (this.epoch === 3
      ? 'More than two thousand years lie between this town and the age of iron. You will live through every one. '
        + 'What the town can write, smelt and carry when you rest is what its cities will be built from.'
      : this.epoch === 2
      ? 'Six and a half thousand years lie between this village and the first cities. You will live through all of them. '
        + 'Whatever farming this village knows when you rest is what it carries into them.'
      : 'You could stay with them for decades, but not forever: sooner or later they will notice you never age. '
        + 'When the years pass, what this tribe knows is all it keeps.')
      + (todo.length ? `<br><br><b>Still undone:</b><br>${todo.join('<br>')}` : '<br><br><b>The tribe is ready.</b>');
    this.ui.openDialogue('Let the years pass?', text, [
      { label: 'Live through the years', fn: () => this.beginTimeSkip() },
      { label: 'Not yet', fn: () => this.closeDialogue() },
    ]);
  }

  private beginTimeSkip(): void {
    this.closeDialogue();
    this.cancelLesson(true);
    this.transition(() => {
      this.unloadInterior();
      if (this.hunt) {
        for (const n of this.hunt.party) { n.task = 'wander'; n.target = null; }
        this.hunt = null;
      }
      this.mode = 'skip';
      this.skipT = 0;
      this.ui.hide('hud');
      this.ui.show('timeskip');
      this.ppos.copy(this.world.firePos).add(new THREE.Vector3(0, 0, 2.6));
      this.player.root.position.set(this.ppos.x, heightAt(this.ppos.x, this.ppos.z), this.ppos.z);
      this.player.root.rotation.y = Math.PI;
      M.setHeld(this.player, null);
      M.animateHuman(this.player, 0, 0, 1, 0);
      const keeper = (this.npcs.find((n) => n.role === 'firekeeper') ?? this.npcs[0]).name;
      const wand = this.path === 'wanderer';
      const shelter = this.npcs.some((n) => n.role === 'builder');
      if (this.epoch === 3) this.skipLines = this.skipLines3(wand);
      else if (this.epoch === 2) this.skipLines = this.skipLines2(wand);
      else {
        const spear = this.npcs.some((n) => n.role === 'hunter');
        this.skipLines = [
          [0, 'Days become seasons. Seasons become years.'],
          [2.6, 'The ice comes and goes. Every hundred thousand years or so, the winters win for a while.'],
          [5.5, wand ? `${keeper} grows grey beside the fire. You do not.` : `${keeper} grows grey. You do not. To them, that proves everything.`],
          [8.5, shelter ? 'Hut by hut, the camp becomes a village.' : 'Without shelter, they never stray far from the cave.'],
          [11.5, wand ? 'The whispers start. Before they turn to fear, you walk away, and return generations later as a stranger.' : 'Children are born, grow old and die, all of them kneeling to you.'],
          [14.5, 'There is no machine to carry you forward. You live through every one of those years.'],
          [18, 'A warm age, as warm as your own. Then the cold creeps back, one last time.'],
          [20.6, 'The last great cold. Woolly mammoths come down across the frozen grass.'],
          [22.6, spear ? 'The stone-tipped spear has outlived ten thousand generations. With it, the hunters bring down a mammoth.' : 'The tribe watches them pass. With sharpened sticks, nobody dares go near one.'],
          [25, 'The ice is retreating, and the mammoths go with it. Something new is beginning.'],
        ];
      }
      if (this.epoch === 3) this.planTimelapse3();
      else if (this.epoch === 2) this.planTimelapse2();
      else this.planTimelapse();
      this.orbit = 0;
      this.updateSkip(0);
    });
  }

  private updateSkip(dt: number): void {
    this.skipT += dt;
    const k = Math.min(1, this.skipT / this.skipLen());
    const year = this.skipYear();
    if (this.epoch === 1) this.updateIceAge(year, dt);
    // Days speed up, but gently: no strobing.
    this.phase = (this.phase + dt * (0.06 + 0.3 * smoothstep(0, 0.5, k))) % 1;
    if (this.fireBuilt) { this.fireLit = true; this.fuel = 100; }
    while (this.skipEvents.length && this.skipEvents[0][0] <= this.skipT) this.skipEvents.shift()![1]();
    if (this.palisade && this.epoch === 1) {
      const p = this.palisade, n = Math.floor(p.total * smoothstep(p.from, p.from + 5, this.skipT));
      p.shafts.count = p.tips.count = n;
    }
    if (this.cityWall) {
      const w = this.cityWall, n = Math.floor(w.total * smoothstep(w.from, w.from + 6, this.skipT));
      for (const m of w.meshes) m.count = n;
    }
    if (this.roads) this.roads.mesh.count = Math.floor(this.roads.total * smoothstep(this.roads.from, this.roads.from + 5, this.skipT));
    // Seasons roll over the fields: sown, green, gold, cut.
    this.fields.forEach((f, i) => {
      f.growth = Math.max(0, Math.min(1, 0.55 + 0.6 * Math.sin(this.skipT * 1.4 - i * 0.35)));
      M.setFieldGrowth(f.rig, f.growth);
    });
    this.updateLighting();
    this.world.update(dt);
    this.predatorsAway();
    for (const n of this.npcs) this.updateNpc(n, dt);
    for (const d of this.deer) this.updateDeer(d, dt);
    this.updateFire(dt);
    this.updateParticles(dt);
    this.updateSettlement(dt);
    this.elapsed += dt;
    this.orbit += dt * 0.07;
    // Pull back as the village grows so the whole thing stays in frame.
    const e2 = this.epoch >= 2, e3 = this.epoch === 3;
    const town = e2 ? 1 : this.huts.length > 4 ? smoothstep(0.1, 0.85, k) : 0;
    const grow = e2 ? smoothstep(0.05, 0.9, k) * (e3 ? 1.9 : 1) : 0;
    const c = e2 ? this.world.firePos.clone().lerp(this.world.meadow, e3 ? 0.15 : 0.3) : this.world.firePos, r = 17 + town * 20 + grow * 18;
    this.setFov(40);
    this.camera.position.set(c.x + Math.cos(this.orbit) * r, c.y + 9 + town * 15 + grow * 12, c.z + Math.sin(this.orbit) * r);
    this.camera.lookAt(c.x, c.y + 1, c.z);
    const line = [...this.skipLines].reverse().find(([t]) => t <= this.skipT)![1];
    const shown = Math.round(year / 100) * 100;
    const age = this.epoch !== 1 ? '' : this.chill > 0.5 ? ' · glacial' : this.chill < 0.15 ? ' · interglacial' : '';
    this.ui.setSkip(`c. ${shown.toLocaleString('en-US')} BCE${age}`, line);
    if (k >= 1 || this.input.wasPressed(' ') || this.input.wasPressed('escape')) this.finishSkip();
  }

  private skipLen(): number { return this.epoch === 1 ? ICE_SKIP[ICE_SKIP.length - 1][0] : SKIP_LEN; }

  private skipYear(): number {
    if (this.epoch === 1) return yearAt(ICE_SKIP, this.skipT);
    const era = ERAS[this.epoch], k = Math.min(1, this.skipT / SKIP_LEN);
    return era.from - (era.from - era.to) * k;
  }

  /**
   * Epoch I's skip runs through eight ice ages. The snow line comes down off the mountains and back up, the lake
   * freezes and thaws, and in the last glacial a herd of woolly mammoths crosses the valley.
   */
  private updateIceAge(year: number, dt: number): void {
    const g = glacial(year);
    this.chill = g;
    snowLine.value = g < 0.03 ? 1000 : 30 - 36 * smoothstep(0.05, 0.75, g);
    this.world.setFrozen(smoothstep(0.55, 0.8, g));
    this.snowfall.update(dt, smoothstep(0.45, 0.8, g), this.world.firePos);
    const want = year < 115e3 && g > 0.4 && !this.mammothsGone;
    if (want && !this.mammoths.length) this.spawnMammoths();
    if (!want && this.mammoths.length) this.mammothsGone = true;
    for (const m of this.mammoths) {
      m.grow = want ? Math.min(1, m.grow + dt * 1.5) : Math.max(0, m.grow - dt * 1.2);
      const r = m.rig;
      if (m.down > 0) {
        // Brought down: it sinks onto its side and stays there.
        m.down += dt;
        r.body.rotation.z += (1.45 - r.body.rotation.z) * Math.min(1, dt * 3);
        r.body.position.y += (0.85 - r.body.position.y) * Math.min(1, dt * 3);
        for (const l of r.legs) l.rotation.x *= 1 - Math.min(1, dt * 3);
      } else {
        m.a += (3.2 / m.r) * dt;
        m.walkT += dt * 3.2;
        M.animateMammoth(r, m.walkT, true);
      }
      const x = this.world.firePos.x + Math.cos(m.a) * m.r, z = this.world.firePos.z + Math.sin(m.a) * m.r;
      r.root.position.set(x, heightAt(x, z), z);
      if (m.down === 0) r.root.rotation.y = Math.atan2(-Math.sin(m.a), Math.cos(m.a));
      r.root.visible = m.grow > 0.01;
      r.root.scale.setScalar((r.root.userData.size as number) * Math.max(0.01, m.grow));
    }
    if (this.mammothsGone && this.mammoths.every((m) => m.grow === 0)) this.clearMammoths();
  }

  /** A herd walking in a loose line around the far side of the village from the camera, so the shot shows it. */
  private spawnMammoths(): void {
    const rng = mulberry32(12000);
    const a0 = this.orbit + Math.PI - 0.35;
    for (let i = 0; i < 8; i++) {
      const calf = i === 2 || i === 5;
      const rig = M.makeMammoth(rng, calf);
      rig.root.userData.size = rig.root.scale.x;
      this.outdoor.add(rig.root);
      this.mammoths.push({ rig, a: a0 - i * 0.12 + (calf ? 0.07 : 0), r: 42 + (rng() - 0.5) * 4 + (calf ? 2.5 : 0), walkT: rng() * 6, grow: 0, down: 0 });
    }
  }

  /** The hunters bring one down (only if the tribe has the spear). */
  private mammothHunt(): void {
    const m = this.mammoths.find((x, i) => i === 3 && x.down === 0);
    if (m) m.down = 0.001;
  }

  private clearMammoths(): void {
    for (const m of this.mammoths) {
      m.rig.root.removeFromParent();
      m.rig.root.traverse((o) => { const g = (o as THREE.Mesh).geometry; if ((o as THREE.Mesh).isMesh && !g.userData.shared) g.dispose(); });
    }
    this.mammoths = [];
  }

  /** Back to the warm world we live in. */
  private endIceAge(): void {
    this.chill = 0;
    snowLine.value = 1000;
    this.world.setFrozen(0);
    this.snowfall.update(0, 0, this.world.firePos);
    this.clearMammoths();
    this.mammothsGone = false;
  }

  /** Skipping early still builds everything the timelapse would have. */
  private finishSkip(): void {
    for (const [, fn] of this.skipEvents) fn();
    this.skipEvents = [];
    this.endIceAge();
    if (this.palisade) this.palisade.shafts.count = this.palisade.tips.count = this.palisade.total;
    if (this.cityWall) for (const m of this.cityWall.meshes) m.count = this.cityWall.total;
    if (this.roads) this.roads.mesh.count = this.roads.total;
    for (const f of this.fields) { f.sown = true; f.growth = 1; M.setFieldGrowth(f.rig, 1); }
    this.endEpoch();
  }

  /* ---------------------------------------------------------- hunting */

  private sendHunt(): void {
    if (!this.met) { this.ui.toast('Meet the tribe first.'); return; }
    if (this.hunt) { this.ui.toast('A hunting party is already out.'); return; }
    const pool = this.npcs.filter((n) => n.task === 'wander' && n !== this.dialogueNpc);
    const party = [
      ...pool.filter((n) => n.role === 'hunter'),
      ...pool.filter((n) => n.role === 'none'),
    ].slice(0, 2);
    if (!party.length) { this.ui.toast('Nobody is free to hunt right now.'); return; }
    this.startHunt(party, false);
  }

  private startHunt(party: Npc[], auto: boolean): void {
    const living = this.deer.filter((d) => d.alive && !d.held);
    if (!living.length) { if (!auto) this.ui.toast('No deer in the meadow. Wait for the herd to return.'); return; }
    const deer = living.sort((a, b) => a.pos.distanceTo(this.world.camp) - b.pos.distanceTo(this.world.camp))[0];
    this.hunt = { deer, party, resolved: false, success: false, auto };
    for (const n of party) { n.task = 'hunt'; n.target = null; }
    const names = party.map((n) => n.name).join(' and ');
    const trained = party.some((n) => n.role === 'hunter');
    this.ui.toast(auto
      ? trained
        ? `Food is running low. ${names} pick up their spears and head out after the herd. <b>Nobody told them to.</b>`
        : `Bellies are getting empty. ${names} grab sharpened sticks and go after the deer, the way they always have.`
      : `${names} head for the meadow to hunt.${trained ? '' : ' <i>Without a spear, their odds are poor.</i>'}`);
  }

  private resolveHunt(): void {
    const h = this.hunt!;
    if (h.resolved) return;
    h.resolved = true;
    const trained = h.party.some((n) => n.role === 'hunter');
    h.success = Math.random() < (trained ? 0.85 : 0.3) - (this.food < 15 ? 0.15 : 0);
    if (h.success) {
      h.deer.alive = false;
      h.deer.deadT = 0;
      for (const n of h.party) this.setNpcHeld(n, 'meat');
      this.ui.toast('The hunters bring down a deer!');
    } else {
      h.deer.flee = 6;
      h.deer.fleeFrom.copy(h.party[0].pos);
      this.ui.toast('The deer bolts. The hunters return empty-handed.');
    }
  }

  private hunterReturned(): void {
    const h = this.hunt;
    if (!h || h.party.some((n) => n.task === 'hunt')) return;
    if (h.success && h.auto) {
      this.campHides++;
      const cook = this.fireLit || this.npcs.some((n) => n.knowsFire);
      this.food = Math.min(100, this.food + (cook ? 30 : 14));
      this.ui.toast(cook
        ? 'The hunters roast the meat at the fire themselves and share it out. <b>(Food +30)</b>'
        : 'The hunters share the raw meat. It is better than nothing. <b>(Food +14)</b>');
    } else if (h.success) {
      this.inv.raw += 2;
      this.inv.hide += 1;
      this.meatDelivered = true;
      this.ui.toast('The hunting party drops fresh meat and a hide at camp. <b>(+2 raw meat, +1 hide)</b>');
      this.refreshHeld();
    }
    this.hunt = null;
  }

  /* ---------------------------------------------------------- places & loading */

  /**
   * Fade to black, swap what is loaded behind the black screen, warm up shaders, fade back in.
   * Light counts change between places, so three.js recompiles here, not mid-play.
   */
  private transition(swap: () => void): void {
    if (this.busy) return;
    this.busy = true;
    this.holdT = 0;
    this.pwork = 0;
    this.ui.setPrompt(null);
    this.ui.setHold(null);
    this.ui.fade(true);
    setTimeout(() => {
      swap();
      this.updateLighting();
      this.snapCamera();
      this.renderer.compile(this.scene, this.camera);
      setTimeout(() => {
        this.ui.fade(false);
        setTimeout(() => (this.busy = false), 250);
      }, 350);
    }, 550);
  }

  private setFov(f: number): void {
    if (this.camera.fov === f) return;
    this.camera.fov = f;
    this.camera.updateProjectionMatrix();
  }

  /**
   * Pointer-lock mouse look, grabbed automatically: when play starts, after every dialogue, and on any key or
   * click. Browsers only allow the grab right after user input, so it rides on the latest key/click.
   * Esc frees the cursor until the next key or click; dialogues free it so answers can be clicked.
   */
  private setupMouseLook(): void {
    const canvas = this.renderer.domElement;
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas || this.mode !== 'play') return;
      const mx = Math.max(-150, Math.min(150, e.movementX || 0)), my = Math.max(-150, Math.min(150, e.movementY || 0));
      this.yaw -= mx * this.sens;
      this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch + my * this.sens * (this.invertY ? -1 : 1)));
    });
    const onInput = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key === 'Escape') return;
      this.userFreed = false;
      this.tryLock();
    };
    // Bubble phase: a dialogue button's own handler has already closed the dialogue by now.
    addEventListener('keydown', onInput);
    document.addEventListener('click', onInput);
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === canvas) return;
      // Lost the lock while nothing asked for the cursor: the player pressed Esc (or left the window).
      if (this.canLock()) {
        this.userFreed = true;
        if (this.wantsPause()) this.onPauseRequest?.();
      }
    });
  }

  private canLock(): boolean {
    return this.mode === 'play' && !this.talking() && !this.busy && !this.dead && !this.paused;
  }

  private tryLock(): void {
    const canvas = this.renderer.domElement;
    if (!this.canLock() || document.pointerLockElement === canvas) return;
    const now = performance.now();
    if (now - this.lockTry < 400) return;
    this.lockTry = now;
    try { (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* ignore */ }
  }

  /** Free the cursor while a dialogue or menu needs it; grab it back as soon as play resumes. */
  private syncPointerLock(): void {
    if (document.pointerLockElement && (this.mode !== 'play' || this.talking() || this.dead || this.paused)) { document.exitPointerLock(); return; }
    const act = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    if (!this.userFreed && (act?.isActive ?? false)) this.tryLock();
  }

  /** Where the aim camera wants to be. `smooth` eases back out after being pushed in by a tree or wall. */
  private placeCamera(dt: number, smooth: boolean): void {
    this.setFov(this.fov);
    const yaw = this.yaw, p = this.pitch;
    const fx = Math.sin(yaw), fz = Math.cos(yaw), rx = -fz, rz = fx;
    const cp = Math.cos(p), sp = Math.sin(p);
    const px = this.ppos.x + rx * CAM_SHOULDER, pz = this.ppos.z + rz * CAM_SHOULDER, py = this.ppos.y + CAM_EYE_Y;
    const dx = fx * cp, dy = -sp, dz = fz * cp;
    const want = (this.interior ? CAM_DIST_IN : CAM_DIST) * this.zoom;
    // Pull in in front of anything solid between the shoulder and the camera.
    let d = want;
    for (let k = 0.5; k <= want; k += 0.25) {
      const x = px - dx * k, z = pz - dz * k;
      if (this.camBlocked(x, z)) { d = Math.max(0.6, k - 0.35); break; }
    }
    this.camDist = !smooth || d < this.camDist ? d : this.camDist + (d - this.camDist) * (1 - Math.exp(-dt * 4));
    const ex = px - dx * this.camDist, ez = pz - dz * this.camDist;
    const floor = this.interior ? 0.3 : heightAt(ex, ez) + 0.3;
    const ey = Math.max(floor, py - dy * this.camDist);
    this.camera.position.set(ex, ey, ez);
    this.camera.lookAt(px + dx * 30, py + dy * 30, pz + dz * 30);
  }

  private camBlocked(x: number, z: number): boolean {
    if (this.interior) {
      const i = this.interior;
      const lx = (x - INTERIOR_ORIGIN.x) / (i.rx * 0.95), lz = (z - INTERIOR_ORIGIN.z) / (i.rz * 0.95);
      // The front of every interior is open, so only the back and sides stop the camera.
      return Math.hypot(lx, lz) > 1 && z < INTERIOR_ORIGIN.z + i.rz * 0.3;
    }
    return this.world.blocksView(x, z);
  }

  private snapCamera(): void {
    this.yaw = this.pface;
    this.player.root.position.copy(this.ppos);
    this.player.root.rotation.y = this.pface;
    this.placeCamera(0, false);
  }

  private setFog(near: number, far: number): void {
    const f = this.scene.fog as THREE.Fog;
    f.near = near;
    f.far = far;
    this.camera.far = far + 10;
    this.camera.updateProjectionMatrix();
  }

  private enter(kind: InteriorKind, hut?: Hut): void {
    this.transition(() => {
      if (hut) {
        this.returnPos.copy(hut.door);
        this.returnFace = Math.atan2(hut.door.x - hut.pos.x, hut.door.z - hut.pos.z);
      } else {
        this.returnPos.set(this.world.cavePos.x, 0, this.world.cavePos.z + 3.6);
        this.returnFace = 0;
      }
      this.interior = kind === 'cave' ? buildCave(this.paintings(), this.epoch > 1 || this.everLit) : buildHut(hut?.seed ?? 0);
      if (kind === 'cave') this.bedDownSleepers(this.interior);
      this.scene.remove(this.outdoor);
      this.scene.add(this.interior.root);
      this.ppos.copy(this.interior.spawn);
      this.pface = this.interior.face;
      this.setFog(12, 34);
    });
  }

  private leave(): void {
    this.transition(() => this.unloadInterior());
  }

  /** The tribe members asleep in the cave are in there when you walk in: curled up on the floor around the hearth. */
  private bedDownSleepers(i: Interior): void {
    if (this.hidingFromYou()) {
      // Not asleep: hiding from you, pressed against the back wall, watching the way in.
      const spots: [number, number][] = [[-3.2, -2.4], [-1.4, -2.9], [1.5, -2.9], [3.5, -2.3], [5.3, -1.1], [-5.0, -0.9], [0.1, -3.1], [-4.4, 0.6]];
      let k = 0;
      for (const n of this.npcs) {
        if (n.inside !== 'cave' || n.task !== 'shelter' || n.phase !== 3 || k >= spots.length) continue;
        const [x, z] = spots[k++];
        const r = n.rig.root;
        i.root.add(r);
        r.visible = true;
        r.position.set(x, -0.35 * M.CROUCH_DROP * r.scale.y, z);
        r.rotation.set(0, Math.atan2(0 - x, 6 - z), 0);
        i.colliders.push({ x: INTERIOR_ORIGIN.x + x, z: INTERIOR_ORIGIN.z + z, r: 0.5 });
      }
      return;
    }
    const beds: [number, number][] = [[0.6, -0.6], [4.7, -0.4], [2.9, -1.7], [-1.4, 0.4], [-2.6, -0.9], [5.0, 1.8], [-0.6, 2.0], [-2.9, 1.6]];
    const hearth = new THREE.Vector2(2.6, 0.6);
    let k = 0;
    for (const n of this.npcs) {
      if (n.inside !== 'cave' || n.task !== 'shelter' || n.phase !== 3 || k >= beds.length) continue;
      const [x, z] = beds[k++];
      const head = new THREE.Vector2(x, z).sub(hearth).normalize(); // feet to the fire
      const r = n.rig.root;
      i.root.add(r);
      r.visible = true;
      r.position.set(x - head.x * 0.75, 0.17, z - head.y * 0.75);
      r.rotation.set(0, Math.atan2(head.y, -head.x), Math.PI / 2);
      i.colliders.push({ x: INTERIOR_ORIGIN.x + x, z: INTERIOR_ORIGIN.z + z, r: 0.6 });
    }
  }

  private unloadInterior(): void {
    if (!this.interior) return;
    // Sleepers go back to the valley before the cave is thrown away (it disposes everything still inside it).
    for (const n of this.npcs) {
      if (n.rig.root.parent !== this.interior.root) continue;
      this.outdoor.add(n.rig.root);
      n.rig.root.rotation.set(0, n.face, 0);
      n.rig.root.visible = false;
    }
    disposeInterior(this.interior);
    this.interior = null;
    this.scene.add(this.outdoor);
    this.ppos.copy(this.returnPos);
    this.ppos.y = heightAt(this.ppos.x, this.ppos.z);
    this.pface = this.returnFace;
    this.setFog(55, 150);
  }

  private paintings(): Painting[] {
    const p: Painting[] = ['hands'];
    if (this.epoch === 2 && this.harvested) p.push('fields');
    if (this.epoch === 2 && this.pots) p.push('pots');
    if (this.epoch === 3 && this.wrote) p.push('tablets');
    if (this.epoch === 3 && this.smelted) p.push('copper');
    if (this.everLit) p.push('fire');
    if (this.meatDelivered || this.npcs.some((n) => n.role === 'hunter')) p.push('hunt');
    if (this.path === 'ascendant') p.push('god');
    if (this.huts.length) p.push('huts');
    if (this.cloakedCount() >= 2) p.push('cloaks');
    return p;
  }

  private interiorInteraction(): Interaction | null {
    const i = this.interior!;
    let best: Interaction | null = null, bd = Infinity;
    for (const s of i.spots) {
      const d = s.pos.distanceTo(this.ppos);
      if (d >= s.r || d >= bd) continue;
      bd = d;
      if (s.id === 'exit') best = { id: 'exit', label: i.kind === 'cave' ? 'Leave the cave' : 'Step outside', action: () => this.leave() };
      else if (s.id === 'rest') {
        best = this.feasted
          ? { id: 'rest', label: 'Rest on the furs: let the years pass…', action: () => this.askTimeSkip() }
          : { id: 'rest', label: 'Rest on the furs', disabled: 'not yet: the tribe still needs you', action: () => {} };
      } else best = { id: 'paintings', label: 'Look at the cave paintings', action: () => this.describePaintings() };
    }
    // The tribe pressed against the back wall, hiding from you: the nearest one can be spoken to.
    for (const n of this.npcs) {
      if (n.rig.root.parent !== i.root || !this.hidingFromYou()) continue;
      const d = n.rig.root.getWorldPosition(new THREE.Vector3()).setY(0).distanceTo(this.ppos.clone().setY(0));
      if (d < 2.6 && d < bd) { bd = d; best = { id: 'cower' + n.name, label: `Talk to ${n.name}`, action: () => this.openNpc(n) }; }
    }
    return best;
  }

  private describePaintings(): void {
    const say: Record<Painting, string> = {
      hands: 'Handprints, dozens of them, some tiny.',
      fire: 'A great red flame with two figures dancing beside it.',
      hunt: 'Hunters with spears, and a deer twice their size.',
      god: '<b>At the centre, a figure crowned in light. You.</b>',
      huts: 'Three pointed huts in a row.',
      cloaks: 'People wrapped in hides, standing in the snow.',
      fields: 'Fresh paint: rows of grain under a red sun, and someone bending to cut them.',
      tablets: 'Someone has painted a clay tablet here, wedge marks and all, as if the cave itself should keep a record.',
      copper: 'A kiln with a red heart, and a figure holding up something that shines.',
      pots: 'A row of fat round pots, painted by someone very proud of them.',
    };
    const p = this.paintings();
    this.ui.toast(p.map((k) => say[k]).join(' ') + (this.path === 'wanderer' ? ' <i>You are not in any of them. Good.</i>' : ''), 'big');
  }

  /* ---------------------------------------------------------- huts & the settlement */

  private hutPlot(): [number, number] | null {
    for (const [x, z] of HUT_PLOTS) if (this.world.isClear(x, z, 2.2)) return [x, z];
    return this.hutSpot(9, 16);
  }

  /** A random open spot for a hut (or anything of radius `r`) between two distances from the fire. */
  private hutSpot(minR: number, maxR: number, r = 2.4): [number, number] | null {
    const f = this.world.firePos;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * TAU, d = minR + Math.random() * (maxR - minR);
      const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
      if (Math.hypot(x - this.world.meadow.x, z - this.world.meadow.z) < 16) continue;
      if (Math.hypot(x - this.world.flintArea.x, z - this.world.flintArea.z) < 9) continue;
      if (Math.abs(heightAt(x, z) - f.y) > 1.6) continue; // stay on the valley floor, off the hills
      if (this.world.isClear(x, z, r)) return [x, z];
    }
    return null;
  }

  private placeHut(x: number, z: number): void {
    const obj = M.makeHut(this.rng);
    obj.position.set(x, heightAt(x, z) - 0.05, z);
    const f = this.world.firePos, dx = f.x - x, dz = f.z - z, len = Math.hypot(dx, dz);
    obj.rotation.y = Math.atan2(dx, dz);
    this.outdoor.add(obj);
    this.world.statics.add(obj);
    this.world.block(x, z, 2.1);
    this.world.clearPickups(x, z, 2.8);
    const door = new THREE.Vector3(x + (dx / len) * 2.8, 0, z + (dz / len) * 2.8);
    door.y = heightAt(door.x, door.z);
    this.huts.push({ obj, pos: new THREE.Vector3(x, 0, z), door, seed: this.huts.length });
    this.grow(obj);
  }

  /** Pop something into the world with a little overshoot and a puff of dust. */
  private grow(o: THREE.Object3D): void {
    o.scale.setScalar(0.001);
    this.growing.push({ o, t: 0 });
    if (this.mode === 'play' && !this.interior) for (let i = 0; i < 10; i++) this.spark(o.position, 0x9a8466, 1);
  }

  private updateBuilder(dt: number): void {
    const b = this.npcs.find((n) => n.role === 'builder' && n.task === 'wander');
    if (!b || this.huts.length >= HUT_PLOTS.length) { this.buildT = 0; return; }
    if ((this.buildT += dt) < 45) return;
    this.buildT = 0;
    const plot = this.hutPlot();
    if (!plot) return;
    this.placeHut(plot[0], plot[1]);
    this.ui.toast(`${b.name} has put up another hut. (${this.huts.length} standing)`);
  }

  private updateSettlement(dt: number): void {
    for (let i = this.growing.length - 1; i >= 0; i--) {
      const g = this.growing[i];
      g.t = Math.min(1, g.t + dt / 1.3);
      const k = g.t - 1;
      g.o.scale.setScalar(1 + 2.4 * k * k * k + 1.4 * k * k); // ease-out-back
      if (g.t >= 1) { g.o.scale.setScalar(1); this.growing.splice(i, 1); }
    }
    for (const v of this.villagers) this.updateVillager(v, dt);
    const t = this.elapsed;
    this.extraFires.forEach((f, i) => f.flameMeshes.forEach((m, j) => {
      const w = 0.7 + Math.sin(t * (9 + j * 3) + i) * 0.08;
      m.scale.set(w, 0.7 + Math.sin(t * (13 + j * 2) + i) * 0.12, w);
    }));
  }

  private updateVillager(v: Villager, dt: number): void {
    let moving = false;
    if (v.target) {
      const dx = v.target.x - v.pos.x, dz = v.target.z - v.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.4) { v.target = null; v.wait = 2 + Math.random() * 5; }
      else {
        const s = Math.min(d, 2 * dt);
        v.pos.x += (dx / d) * s;
        v.pos.z += (dz / d) * s;
        v.face = lerpAngle(v.face, Math.atan2(dx, dz), 8 * dt);
        v.walkT += dt * 3.6;
        moving = true;
      }
    } else if ((v.wait -= dt) <= 0) {
      const a = Math.random() * TAU, r = 1 + Math.random() * 5;
      v.target = new THREE.Vector3(v.home.x + Math.cos(a) * r, 0, v.home.z + Math.sin(a) * r);
    }
    this.world.resolve(v.pos, 0.35);
    v.pos.y = heightAt(v.pos.x, v.pos.z);
    v.rig.root.position.copy(v.pos);
    v.rig.root.rotation.y = v.face;
    M.animateHuman(v.rig, v.walkT, moving ? 1 : 0, dt, 0);
  }

  private addVillager(home: THREE.Vector3): void {
    const skin = [0xb07a52, 0xc48a5e, 0x9c6a45, 0xb98557, 0xa67248][Math.floor(Math.random() * 5)];
    const beard = Math.random() < 0.4;
    const rig = M.makeHuman({ skin, fur: 0x6e4a2e, hair: 0x2a1e16, beard, female: !beard && Math.random() < 0.8, scale: 0.85 + Math.random() * 0.15 });
    if (this.cloakedCount() >= 3) M.addCloak(rig);
    const pos = new THREE.Vector3(home.x + (Math.random() - 0.5) * 3, 0, home.z + (Math.random() - 0.5) * 3);
    rig.root.position.copy(pos);
    this.outdoor.add(rig.root);
    this.grow(rig.root);
    this.villagers.push({ rig, pos, home: home.clone(), target: null, wait: Math.random() * 2, walkT: 0, face: Math.random() * TAU });
  }

  private addHearth(x: number, z: number): void {
    const f = M.makeFire(this.rng);
    f.light.removeFromParent(); // more point lights would mean a shader recompile mid-timelapse
    f.logs.visible = true;
    f.flames.visible = true;
    f.root.scale.setScalar(0.7);
    f.root.position.set(x, heightAt(x, z), z);
    this.outdoor.add(f.root);
    this.world.statics.add(f.root);
    this.world.block(x, z, 0.8);
    this.extraFires.push(f);
    this.grow(f.root);
  }

  private addRack(x: number, z: number): void {
    const r = M.makeRack(this.rng);
    r.position.set(x, heightAt(x, z), z);
    r.rotation.y = Math.random() * TAU;
    this.outdoor.add(r);
    this.world.statics.add(r);
    this.world.block(x, z, 0.9);
    this.grow(r);
  }

  /** A wooden wall around the village: two instanced meshes, revealed stake by stake. */
  private buildPalisade(radius: number): void {
    const f = this.world.firePos;
    const gate = Math.atan2(this.world.meadow.z - f.z, this.world.meadow.x - f.x);
    const spots: THREE.Matrix4[] = [];
    const tipSpots: THREE.Matrix4[] = [];
    const step = 0.42 / radius;
    const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (let a = gate + 0.18; a < gate + TAU - 0.18; a += step) {
      const x = f.x + Math.cos(a) * radius, z = f.z + Math.sin(a) * radius;
      if (!this.world.isClear(x, z, 0.3)) continue;
      const h = 2.2 + Math.random() * 0.5, y = heightAt(x, z);
      q.setFromAxisAngle(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), (Math.random() - 0.5) * 0.08);
      spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), q, new THREE.Vector3(1, h, 1)));
      tipSpots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h + 0.17, z), q, one));
    }
    const shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.15, 1, 5), M.mat(0x6b4a2f), spots.length);
    const tips = new THREE.InstancedMesh(new THREE.ConeGeometry(0.13, 0.35, 5), M.mat(0x7a5434), spots.length);
    spots.forEach((m, i) => { shafts.setMatrixAt(i, m); tips.setMatrixAt(i, tipSpots[i]); });
    for (const im of [shafts, tips]) { im.castShadow = true; im.receiveShadow = true; im.count = 0; this.outdoor.add(im); }
    this.palisade = { shafts, tips, total: spots.length, from: this.skipT };
  }

  /** What the timelapse builds, decided by what the tribe actually learned. */
  private planTimelapse(): void {
    const ev: [number, () => void][] = [];
    const shelter = this.npcs.some((n) => n.role === 'builder');
    const hides = this.npcs.some((n) => n.role === 'hideworker');
    const knows = this.npcs.filter((n) => n.knowsFire).length;
    const hunters = this.npcs.filter((n) => n.role === 'hunter').length;
    if (shelter) {
      const total = 16 - this.huts.length;
      for (let i = 0; i < total; i++) {
        ev.push([3 + (i * 11) / total, () => {
          const s = this.hutSpot(9, 12 + (i / total) * 16);
          if (s) this.placeHut(s[0], s[1]);
        }]);
      }
      if (hunters >= 2) ev.push([11, () => this.buildPalisade(31)]);
    }
    if (hides) {
      for (let i = 0; i < 4; i++) {
        ev.push([6 + i * 2, () => {
          const h = this.huts[Math.floor(Math.random() * this.huts.length)];
          const base = h ? h.pos : this.world.camp;
          const a = Math.random() * TAU, x = base.x + Math.cos(a) * 3.4, z = base.z + Math.sin(a) * 3.4;
          if (this.world.isClear(x, z, 1)) this.addRack(x, z);
        }]);
      }
    }
    if (knows >= 3) {
      for (let i = 0; i < 3; i++) {
        ev.push([7 + i * 2.5, () => { const s = this.hutSpot(8, 22); if (s) this.addHearth(s[0], s[1]); }]);
      }
    }
    if (hunters >= 1) ev.push([22.6, () => this.mammothHunt()]);
    const people = shelter ? 12 : 4;
    for (let i = 0; i < people; i++) {
      ev.push([4.5 + i * (shelter ? 0.9 : 2.5), () => {
        const h = this.huts.length ? this.huts[Math.floor(Math.random() * this.huts.length)].door : this.world.camp;
        this.addVillager(h);
      }]);
    }
    this.skipEvents = ev.sort((a, b) => a[0] - b[0]);
  }

  private skipLines2(wand: boolean): [number, string][] {
    const farmers = this.npcs.filter((n) => n.role === 'farmer').length;
    const potter = this.npcs.some((n) => n.role === 'potter');
    return [
      [0, 'Seed, sprout, harvest. Seed, sprout, harvest.'],
      [3.5, farmers ? 'The fields spread out from the meadow, one family at a time.' : 'A few still pick wild grain. Most still follow the herds.'],
      [7, this.npcs.some((n) => n.role === 'builder') ? 'Hide huts give way to houses of sun-dried mud.' : 'The village stays a ring of huts around the old fire.'],
      [10.5, potter ? 'Granaries rise. For the first time, a bad winter does not mean death.' : 'Mice and damp take half of every harvest. They make do.'],
      [14, wand ? 'You come and go: a trader one lifetime, a shepherd the next. Nobody remembers your face.' : 'Every planting festival begins with your name. Every harvest ends with it.'],
      [17, 'People are counting their grain now, and they need a way to write it down.'],
    ];
  }

  /** Epoch II timelapse: fields spread, huts become mud-brick houses, granaries and ovens appear. */
  private planTimelapse2(): void {
    const ev: [number, () => void][] = [];
    const farmers = this.npcs.filter((n) => n.role === 'farmer').length;
    const has = (r: Role) => this.npcs.some((n) => n.role === r);
    const fieldCount = farmers ? 8 + farmers * 8 : 3;
    for (let i = 0; i < fieldCount; i++) {
      ev.push([1.5 + (i * 12) / fieldCount, () => {
        const sp = this.fieldSpot(false, 22 + (i / fieldCount) * 26);
        if (sp) this.addField(sp.x, sp.z);
      }]);
    }
    if (has('builder')) {
      const old = this.huts.slice(0, Math.min(10, this.huts.length));
      old.forEach((h, i) => ev.push([5 + i * 0.6, () => {
        h.obj.visible = false;
        const house = M.makeHouse(this.rng);
        house.position.copy(h.obj.position);
        house.rotation.y = h.obj.rotation.y;
        this.outdoor.add(house);
        this.world.statics.add(house);
        this.grow(house);
      }]));
      for (let i = 0; i < 8; i++) {
        ev.push([7 + i * 0.8, () => {
          const sp = this.hutSpot(14, 30);
          if (!sp) return;
          const house = M.makeHouse(this.rng);
          house.position.set(sp[0], heightAt(sp[0], sp[1]) - 0.05, sp[1]);
          house.rotation.y = Math.atan2(this.world.firePos.x - sp[0], this.world.firePos.z - sp[1]);
          this.outdoor.add(house);
          this.world.statics.add(house);
          this.world.block(sp[0], sp[1], 2.3);
          this.grow(house);
        }]);
      }
    }
    if (has('potter') || has('baker')) {
      for (let i = 0; i < 4; i++) {
        ev.push([9 + i * 1.2, () => {
          const sp = this.hutSpot(8, 20);
          if (!sp) return;
          const g = M.makeGranary(this.rng);
          g.position.set(sp[0], heightAt(sp[0], sp[1]), sp[1]);
          this.outdoor.add(g);
          this.world.statics.add(g);
          this.world.block(sp[0], sp[1], 1.4);
          this.grow(g);
        }]);
      }
    }
    if (has('baker')) for (let i = 0; i < 3; i++) ev.push([8 + i * 2, () => { const sp = this.hutSpot(8, 24); if (sp) this.addHearth(sp[0], sp[1]); }]);
    if (has('potter')) for (let i = 0; i < 4; i++) ev.push([10 + i, () => this.addPot()]);
    const people = farmers ? 16 : 5;
    for (let i = 0; i < people; i++) {
      ev.push([4 + i * (12 / people), () => {
        const f = this.fields.length && Math.random() < 0.5 ? this.fields[Math.floor(Math.random() * this.fields.length)].pos : null;
        const h = f ?? (this.huts.length ? this.huts[Math.floor(Math.random() * this.huts.length)].door : this.world.camp);
        this.addVillager(h);
      }]);
    }
    this.skipEvents = ev.sort((a, b) => a[0] - b[0]);
  }

  private skipLines3(wand: boolean): [number, string][] {
    const scribes = this.npcs.filter((n) => n.role === 'scribe').length;
    return [
      [0, 'Tablet by tablet, the storehouse becomes a memory.'],
      [3.5, scribes ? 'Scribes teach their children, and the children teach the next. Marks for grain become marks for words.' : 'Without scribes, the arguments never end. The town splits, and splits again.'],
      [7, this.has('builder') ? 'The old palisade comes down. A wall of brick goes up, three times as thick.' : 'The town sprawls past the old palisade with nothing to hold it together.'],
      [10.5, this.has('smith') ? 'Copper, then bronze. Every farmer carries a blade that does not chip.' : 'Flint still does the work. It always has.'],
      [14, wand ? 'You copy tablets in the archive for one lifetime, and drive carts for the next. Nobody looks twice.' : 'They build you a mountain of brick, and the priests climb it to speak in your name.'],
      [17, 'Horses, ships, and iron. The world beyond the valley is starting to arrive.'],
    ];
  }

  /** Epoch III timelapse: the town becomes a walled city, built from what it learned. */
  private planTimelapse3(): void {
    const ev: [number, () => void][] = [];
    const farmers = this.npcs.filter((n) => n.role === 'farmer').length;
    const scribes = this.npcs.filter((n) => n.role === 'scribe').length;
    // The monument goes up first, while there is still room for it.
    if (scribes) ev.push([1, () => this.addMonument()]);
    if (this.has('wheelwright')) {
      ev.push([2, () => this.buildRoads()]);
      for (let i = 0; i < 6; i++) ev.push([8 + i * 0.9, () => this.addCart()]);
    }
    const fieldCount = farmers ? 8 + farmers * 5 : 2;
    for (let i = 0; i < fieldCount; i++) {
      ev.push([3 + (i * 10) / fieldCount, () => {
        const sp = this.fieldSpot(false, 40 + (i / fieldCount) * 22);
        if (sp) this.addField(sp.x, sp.z);
      }]);
    }
    if (this.has('builder')) {
      for (let i = 0; i < 14; i++) {
        ev.push([4 + i * 0.6, () => {
          const sp = this.hutSpot(16, 48);
          if (!sp) return;
          const house = M.makeHouse(this.rng);
          house.position.set(sp[0], heightAt(sp[0], sp[1]) - 0.05, sp[1]);
          house.rotation.y = Math.atan2(this.world.firePos.x - sp[0], this.world.firePos.z - sp[1]);
          this.outdoor.add(house);
          this.world.statics.add(house);
          this.world.block(sp[0], sp[1], 2.3);
          this.grow(house);
        }]);
      }
      ev.push([6.5, () => {
        if (this.palisade) this.palisade.shafts.visible = this.palisade.tips.visible = false;
      }]);
      ev.push([7, () => this.buildCityWall(58)]);
    }
    if (this.has('smith')) {
      for (let i = 0; i < 3; i++) {
        ev.push([10 + i, () => {
          const sp = this.hutSpot(10, 34, 1.3);
          if (!sp) return;
          const k = M.makeFurnace(this.rng);
          k.position.set(sp[0], heightAt(sp[0], sp[1]), sp[1]);
          k.rotation.y = Math.random() * TAU;
          this.outdoor.add(k);
          this.world.statics.add(k);
          this.world.block(sp[0], sp[1], 1.0);
          this.grow(k);
        }]);
      }
    }
    const people = 6 + farmers * 3 + scribes * 3;
    for (let i = 0; i < people; i++) {
      ev.push([4 + i * (12 / people), () => {
        const f = this.fields.length && Math.random() < 0.4 ? this.fields[Math.floor(Math.random() * this.fields.length)].pos : null;
        const h = f ?? (this.store && Math.random() < 0.3 ? this.store.door : this.huts.length ? this.huts[Math.floor(Math.random() * this.huts.length)].door : this.world.camp);
        this.addVillager(h);
      }]);
    }
    this.skipEvents = ev.sort((a, b) => a[0] - b[0]);
  }

  /** Scribes leave a monument: a temple to you on the Ascendant path, a house of tablets on the Wanderer's. */
  private addMonument(): void {
    const asc = this.path === 'ascendant';
    for (const [r, s] of [[8, 1], [6.5, 0.8], [5, 0.62]]) {
      const sp = this.hutSpot(14, 44, r);
      if (!sp) continue;
      // grow() animates the wrapper's scale up to 1, so the size lives on the model inside it.
      const m = asc ? M.makeZiggurat(this.rng) : M.makeArchive(this.rng);
      m.scale.setScalar(s);
      const wrap = new THREE.Group();
      wrap.add(m);
      wrap.position.set(sp[0], heightAt(sp[0], sp[1]) - 0.1, sp[1]);
      wrap.rotation.y = Math.atan2(this.world.firePos.x - sp[0], this.world.firePos.z - sp[1]);
      this.outdoor.add(wrap);
      this.world.statics.add(wrap);
      this.world.block(sp[0], sp[1], r * 0.9);
      this.grow(wrap);
      return;
    }
  }

  /** Dirt roads out of town toward the meadow, the clay bank, the copper hills and the south. */
  private buildRoads(): void {
    const f = this.world.firePos;
    const dirs = [this.world.meadow, this.world.flintArea, this.world.oreArea, new THREE.Vector3(f.x, 0, f.z + 60)]
      .map((t) => Math.atan2(t.z - f.z, t.x - f.x));
    const mats: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (const a of dirs) {
      for (let d = 5; d < 62; d += 1.2) {
        const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
        if (!this.world.isClear(x, z, 0.4) && d > 6) continue;
        q.setFromAxisAngle(up, -a);
        mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, heightAt(x, z) + 0.03, z), q, one));
      }
    }
    // Keep later houses and fields off the road (added after, so tiles don't block each other).
    const p = new THREE.Vector3();
    for (const m of mats) { p.setFromMatrixPosition(m); this.world.addSoft(p.x, p.z, 1.1); }
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.08, 2.3), M.mat(0x8b7150), mats.length);
    mats.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.receiveShadow = true;
    mesh.count = 0;
    this.outdoor.add(mesh);
    this.roads = { mesh, total: mats.length, from: this.skipT };
  }

  /** A mud-brick city wall with merlons, revealed segment by segment like the palisade. */
  private buildCityWall(radius: number): void {
    const f = this.world.firePos;
    const gate = Math.atan2(this.world.meadow.z - f.z, this.world.meadow.x - f.x);
    const body: THREE.Matrix4[] = [], tops: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    const step = 1.4 / radius;
    for (let a = gate + 0.1; a < gate + TAU - 0.1; a += step) {
      const x = f.x + Math.cos(a) * radius, z = f.z + Math.sin(a) * radius;
      if (!this.world.isClear(x, z, 0.5)) continue;
      const y = heightAt(x, z), h = 3.4;
      q.setFromAxisAngle(up, -a - Math.PI / 2);
      body.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2 - 0.4, z), q, new THREE.Vector3(1, h, 1)));
      tops.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h - 0.4 + 0.25, z), q, one));
    }
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1.45, 1, 1.2), M.mat(0xb08a62), body.length);
    const merlons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.5, 1.2), M.mat(0xa47e58), tops.length);
    body.forEach((m, i) => { walls.setMatrixAt(i, m); merlons.setMatrixAt(i, tops[i]); });
    for (const im of [walls, merlons]) { im.castShadow = true; im.receiveShadow = true; im.count = 0; this.outdoor.add(im); }
    this.cityWall = { meshes: [walls, merlons], total: body.length, from: this.skipT };
  }

  /* ---------------------------------------------------------- deer */

  private updateDeer(d: Deer, dt: number): void {
    const r = d.rig;
    if (!d.alive) {
      d.deadT += dt;
      r.body.rotation.z += (Math.PI / 2 - r.body.rotation.z) * Math.min(1, dt * 4);
      r.body.position.y += (-0.35 - r.body.position.y) * Math.min(1, dt * 4);
      r.body.rotation.x += (0 - r.body.rotation.x) * Math.min(1, dt * 4);
      // Nobody came to butcher it: the scavengers do.
      if (d.carcass && d.deadT > 240) { d.carcass = false; d.spearIn = false; d.deadT = 20; }
      if (!d.carcass && d.deadT > 20) r.root.visible = false;
      if (!d.carcass && d.deadT > 70) {
        d.alive = true;
        d.pos.copy(this.herdPoint(d, 0.8));
        r.body.rotation.z = 0;
        r.body.position.y = 0;
        r.root.visible = true;
      }
      r.root.position.set(d.pos.x, heightAt(d.pos.x, d.pos.z), d.pos.z);
      return;
    }
    let sp = 1.1;
    const pd = d.pos.distanceTo(this.ppos);
    if (this.mode === 'play' && !this.interior && !this.arrival && !d.held && pd < this.noticeRange() && !(this.hunt && this.hunt.deer === d)) {
      this.scare(d, this.ppos);
    }
    if (d.held) {
      d.flee = 0;
      d.target = null;
    } else if (d.flee > 0) {
      d.flee -= dt;
      sp = 7.5;
      const away = d.pos.clone().sub(d.fleeFrom).setY(0).normalize();
      d.target = d.pos.clone().addScaledVector(away, 5);
      const m = d.target.clone().sub(d.home).setY(0);
      const lim = d.range * 1.6;
      if (m.length() > lim) d.target = d.home.clone().addScaledVector(m.normalize(), lim).add(new THREE.Vector3(away.z * 6, 0, -away.x * 6));
    } else if (!d.target && (d.wait -= dt) <= 0) {
      d.target = this.herdPoint(d);
    }
    let moving = false;
    if (d.target) {
      const dx = d.target.x - d.pos.x, dz = d.target.z - d.pos.z, dist = Math.hypot(dx, dz);
      if (dist < 0.4) { d.target = null; d.wait = 3 + Math.random() * 6; }
      else {
        const s = Math.min(dist, sp * dt);
        d.pos.x += (dx / dist) * s;
        d.pos.z += (dz / dist) * s;
        d.face = lerpAngle(d.face, Math.atan2(dx, dz), 6 * dt);
        // Galloping strides cover more ground per beat than a walk.
        d.walkT += dt * sp * (sp > 3 ? 1.75 : 2.2);
        moving = true;
      }
    }
    this.world.resolve(d.pos, 0.6);
    r.root.position.set(d.pos.x, heightAt(d.pos.x, d.pos.z), d.pos.z);
    r.root.rotation.y = d.face;
    d.gallop += ((moving && sp > 3 ? 1 : 0) - d.gallop) * Math.min(1, dt * 6);
    M.animateDeer(r, d.walkT, moving, d.gallop, dt);
    // A deer that half-notices you stops grazing and stands with its head up, watching.
    const wary = this.mode === 'play' && !d.held && !moving && pd < this.noticeRange() * 1.7;
    if (wary) d.face = lerpAngle(d.face, Math.atan2(this.ppos.x - d.pos.x, this.ppos.z - d.pos.z), 1.5 * dt);
    const graze = moving ? -0.1 - 0.15 * d.gallop : wary ? -0.35 : 1.0 + Math.sin(this.elapsed * 0.7 + d.face) * 0.15;
    r.neck.rotation.x += (graze - r.neck.rotation.x) * Math.min(1, dt * 3);
  }

  /* ---------------------------------------------------------- feast & end */

  private feast(): void {
    const portions = this.inv.cooked + this.inv.bread;
    this.inv.cooked = 0;
    this.inv.bread = 0;
    this.food = Math.min(100, this.food + 22 * portions);
    const first = !this.feasted;
    this.feasted = true;
    if (this.path === 'wanderer') this.trust = Math.min(100, this.trust + (first ? 20 : 4));
    this.refreshHeld();
    if (first && this.epoch >= 2) {
      this.ui.toast('The village tears the bread and passes it hand to hand. Food that came from seeds they chose to plant. <b>Nobody here will ever need to wander after the herds again.</b>', 'big');
      setTimeout(() => this.ui.toast('Keep teaching: farmers, a baker, a potter. When you are ready, rest on the furs in the <b>cave</b> to let the years pass.'), 6500);
    } else if (first) {
      this.ui.toast('The whole tribe gathers around the fire. Cooked meat, warmth, light. Something has changed forever.', 'big');
      setTimeout(() => this.ui.toast('There is no rush to leave. Keep teaching, and when you are ready, rest on the furs in the <b>cave</b> to let the years pass.'), 6500);
    } else {
      this.ui.toast(`The tribe eats well tonight. <b>(Food +${22 * portions})</b>`);
    }
    this.gather(null, this.epoch >= 2 ? 'bread' : 'cooked');
    if (this.fireLit) this.fuel = 100;
  }

  /** Everyone free gathers in a ring around the fire for a while. */
  private gather(speaker: Npc | null, held: M.ItemKind | null): void {
    this.feastT = 12;
    const eaters = this.npcs.filter((n) => n.task === 'wander' || n.task === 'feast');
    eaters.forEach((n, i) => {
      n.task = 'feast';
      const a = (i / eaters.length) * TAU;
      n.target = new THREE.Vector3(this.world.firePos.x + Math.cos(a) * 2.6, 0, this.world.firePos.z + Math.sin(a) * 2.6);
      this.setNpcHeld(n, n === speaker || !speaker ? held : null);
    });
  }

  private progress(): number {
    if (this.epoch === 3) {
      const scribes = this.npcs.filter((n) => n.role === 'scribe').length;
      return Math.min(100, (this.wrote ? 12 : 0) + Math.min(scribes, 2) * 10 + (this.recorded ? 8 : 0) + (this.feasted ? 8 : 0)
        + (this.smelted ? 6 : 0) + (this.has('smith') ? 10 : 0) + (this.has('wheelwright') ? 10 : 0) + this.carts.length * 2
        + Math.min(this.archive, 12) + Math.min(this.granary, 25) * 0.2 + (this.food >= 50 ? 5 : 0));
    }
    if (this.epoch === 2) {
      const farmers = this.npcs.filter((n) => n.role === 'farmer').length;
      const has = (r: Role) => this.npcs.some((n) => n.role === r);
      return Math.min(100, (this.planted ? 12 : 0) + Math.min(farmers, 3) * 8 + (this.harvested ? 10 : 0) + (this.baked ? 6 : 0)
        + (this.feasted ? 8 : 0) + (has('baker') ? 8 : 0) + (has('potter') ? 8 : 0) + this.pots * 2
        + Math.min(this.fields.length, 8) + Math.min(this.granary, 20) * 0.25 + (this.food >= 50 ? 4 : 0));
    }
    const knows = this.npcs.filter((n) => n.knowsFire).length;
    const hunters = this.npcs.filter((n) => n.role === 'hunter').length;
    const worker = this.npcs.some((n) => n.role === 'hideworker');
    return Math.min(100, (this.everLit ? 15 : 0) + knows * 5 + Math.min(hunters, 3) * 5 + (this.meatDelivered ? 5 : 0) + (this.cooked ? 4 : 0)
      + (this.feasted ? 8 : 0) + (worker ? 6 : 0) + (this.npcs.some((n) => n.role === 'builder') ? 5 : 0) + Math.min(this.huts.length, 4) + this.cloakedCount() * 2 + (this.food >= 50 ? 5 : 0));
  }

  private endEpoch(): void {
    this.mode = 'end';
    this.closeDialogue();
    this.ui.hide('hud');
    this.ui.hide('timeskip');
    this.ppos.copy(this.world.firePos).add(new THREE.Vector3(0, 0, 2.6));
    this.player.root.position.set(this.ppos.x, heightAt(this.ppos.x, this.ppos.z), this.ppos.z);
    this.player.root.rotation.y = Math.PI;
    M.setHeld(this.player, null);

    const knows = this.npcs.filter((n) => n.knowsFire).length;
    const hunters = this.npcs.filter((n) => n.role === 'hunter').length;
    const wand = this.path === 'wanderer';
    const row = (k: string, v: string) => `<div class="sum-row"><span>${k}</span><b>${v}</b></div>`;
    const next = document.getElementById('next-epoch') as HTMLButtonElement;
    this.progressHist[this.epoch - 1] = this.progress();
    if (this.epoch === 3) { this.endEpoch3(row, next); return; }
    if (this.epoch === 2) { this.endEpoch2(row, next); return; }
    next.disabled = false;
    next.textContent = 'Continue: Epoch II — The First Harvest';
    const YEAR_FROM = ERAS[1].from, YEAR_TO = ERAS[1].to;
    const epilogue = wand
      ? `You lived through ${(YEAR_FROM - YEAR_TO).toLocaleString('en-US')} years, never staying long enough for anyone to notice you don't age. <b>In Epoch II you walk back into the same valley as a stranger, again.</b>`
      : `You lived through ${(YEAR_FROM - YEAR_TO).toLocaleString('en-US')} years as a living legend. The story of the Fire-Giver outlived that tribe by a hundred thousand years. <b>In Epoch II, humanity already knows your name, and looks to you for answers.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">Habitual fire use reached in <b>c. 800,000 BCE</b>, about <b>400,000 years ahead</b> of the original timeline.</p>
      ${row('Path', wand ? 'The Wanderer' : 'The Ascendant')}
      ${row('How they saw you', this.dressed === 'coat' ? 'In the 2879 coat' : 'In a hide wrap')}
      ${row('Days taken', String(this.day))}
      ${row('Tribe members who know fire', `${knows} / ${this.npcs.length}`)}
      ${row('Trained hunters', String(hunters))}
      ${row('Cloaked against the cold', `${this.cloakedCount()} / ${this.npcs.length}`)}
      ${row('Huts standing by 10,000 BCE', String(this.huts.length))}
      ${wand ? row('Trust', String(Math.round(this.trust))) : row('Dependence', String(Math.round(this.dependence)))}
      ${row('Divergence', String(Math.round(this.divergence)))}
      ${row('Humanity progress', `${this.progress()}`)}
      <p class="sum-epilogue">${epilogue}</p>
      <p class="sum-note">${this.divergence > 40
        ? 'History has drifted far from what you remember. Your knowledge of what comes next is becoming unreliable.'
        : 'History still mostly follows the path you remember. Your foresight remains sharp.'}</p>`;
    this.ui.show('summary');
  }

  private endEpoch2(row: (k: string, v: string) => string, next: HTMLButtonElement): void {
    const wand = this.path === 'wanderer';
    const farmers = this.npcs.filter((n) => n.role === 'farmer').length;
    const has = (r: Role) => this.npcs.some((n) => n.role === r);
    const span = (ERAS[2].from - ERAS[2].to).toLocaleString('en-US');
    document.getElementById('sum-kicker')!.textContent = 'Epoch II complete';
    document.getElementById('sum-title')!.textContent = 'The First Harvest';
    next.disabled = false;
    next.textContent = 'Continue: Epoch III — Marks in Clay';
    const epilogue = wand
      ? `You lived through another ${span} years, a different stranger in every lifetime. <b>The village became a town, and the town has started counting its grain on clay tablets.</b>`
      : `You lived through another ${span} years as the god of the harvest. <b>Priests now speak for you, and they keep the granary keys.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">Farming took hold in <b>c. 10,000 BCE</b>, in a valley that never had to wait for it to arrive from somewhere else.</p>
      ${row('Path', wand ? 'The Wanderer' : 'The Ascendant')}
      ${row('Days taken', String(this.day))}
      ${row('Farmers trained', String(farmers))}
      ${row('Baker', has('baker') ? 'Yes' : 'No')}
      ${row('Potter', has('potter') ? `Yes, ${this.pots} pots` : 'No')}
      ${row('Fields by 3,500 BCE', String(this.fields.length))}
      ${wand ? row('Trust', String(Math.round(this.trust))) : row('Dependence', String(Math.round(this.dependence)))}
      ${row('Divergence', String(Math.round(this.divergence)))}
      ${row('Progress this epoch', `${Math.round(this.progress())}`)}
      ${row('Humanity progress (both epochs)', `${this.overallProgress()}`)}
      <p class="sum-epilogue">${epilogue}</p>
      <p class="sum-note">${this.divergence > 60
        ? 'History has drifted far from what you remember. Your knowledge of what comes next is becoming unreliable.'
        : 'History still mostly follows the path you remember. Your foresight remains sharp.'}</p>`;
    this.ui.show('summary');
  }

  private overallProgress(): number {
    const h = this.progressHist.filter((p) => p !== undefined);
    return h.length ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : 0;
  }

  private endEpoch3(row: (k: string, v: string) => string, next: HTMLButtonElement): void {
    const wand = this.path === 'wanderer';
    const scribes = this.npcs.filter((n) => n.role === 'scribe').length;
    const span = (ERAS[3].from - ERAS[3].to).toLocaleString('en-US');
    document.getElementById('sum-kicker')!.textContent = 'Epoch III complete';
    document.getElementById('sum-title')!.textContent = 'Marks in Clay';
    next.disabled = true;
    next.textContent = 'Epoch IV (coming soon)';
    const epilogue = wand
      ? `You lived through another ${span} years: a trader, a copyist, a stranger at the gate. <b>The town became a city, and the city keeps its own memory now, in rooms full of clay.</b>`
      : `You lived through another ${span} years at the top of the temple steps. <b>Every tablet in the city begins with your name. The priests who write them decide what you said.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">Writing began in <b>c. 3,500 BCE</b>, as a way to stop arguing about grain. It never stopped being useful.</p>
      ${row('Path', wand ? 'The Wanderer' : 'The Ascendant')}
      ${row('Days taken', String(this.day))}
      ${row('Scribes trained', String(scribes))}
      ${row('Records kept', String(this.archive))}
      ${row('Smith', this.has('smith') ? 'Yes' : 'No')}
      ${row('Wheelwright', this.has('wheelwright') ? `Yes, ${this.carts.length} carts` : 'No')}
      ${row('Grain lost before anyone counted', String(this.stolen))}
      ${wand ? row('Trust', String(Math.round(this.trust))) : row('Dependence', String(Math.round(this.dependence)))}
      ${row('Divergence', String(Math.round(this.divergence)))}
      ${row('Progress this epoch', `${Math.round(this.progress())}`)}
      ${row('Humanity progress (all epochs)', `${this.overallProgress()}`)}
      <p class="sum-epilogue">${epilogue}</p>
      <p class="sum-note">${this.divergence > 80
        ? 'History has drifted far from what you remember. Your knowledge of what comes next is becoming unreliable.'
        : 'History still mostly follows the path you remember. Your foresight remains sharp.'}</p>`;
    this.ui.show('summary');
  }

  /* ---------------------------------------------------------- next epochs, saves, dev shortcuts */

  /** From an epoch summary: walk back into the valley thousands of years later. */
  nextEpoch(): void {
    if (this.mode !== 'end' || this.epoch === 3 || this.busy) return;
    this.ui.hide('summary');
    this.transition(() => {
      if (this.epoch === 1) this.setupEpoch2(); else this.setupEpoch3();
      this.save();
      this.autosave(true);
    });
  }

  private save(): void {
    const data: SaveData = {
      epoch: this.epoch, path: this.path, divergence: this.divergence, dependence: this.dependence,
      progress: this.progressHist, roles: this.inherited, awe: this.awe, dressed: this.dressed,
      lighter: this.lighterOn ? this.lighterCharge : 0,
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* private mode: no saves */ }
  }

  /* ---------------------------------------------------------- settings, pause, full saves */

  applySettings(s: Settings): void {
    this.sens = CAM_SENS * s.sensitivity;
    this.invertY = s.invertY;
    this.fov = s.fov;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, s.resolution));
    this.renderer.setSize(innerWidth, innerHeight);
    const size = s.shadows === 'high' ? 2048 : 1024;
    this.sun.castShadow = s.shadows !== 'off';
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null as unknown as THREE.WebGLRenderTarget;
    }
    document.getElementById('labels')!.classList.toggle('hidden', !s.showLabels);
    document.getElementById('help')!.classList.toggle('hidden', !s.showControls);
    document.getElementById('compass')!.classList.toggle('hidden', !s.showCompass);
  }

  /** Whether the pause menu can open now (not mid-dialogue, mid-arrival, dead or behind a fade). */
  wantsPause(): boolean {
    return this.mode === 'play' && !this.paused && !this.talking() && !this.dead && !this.busy && !this.arrival && !this.suspended;
  }

  pause(): void {
    this.paused = true;
    this.holdT = 0;
    this.ui.setHold(null);
    document.exitPointerLock?.();
  }

  resumePlay(): void {
    this.paused = false;
    this.input.endFrame(); // the Esc / P that closed the menu must not reopen it next frame
    this.userFreed = false;
    this.lockTry = 0;
    this.tryLock();
  }

  /** Why you can't save right now, or null if you can. `force` skips the fade check (saving inside a transition). */
  saveBlock(force = false): string | null {
    if (this.mode === 'skip') return 'The years are passing. Save once you are back in the valley.';
    if (this.mode !== 'play') return 'There is nothing to save yet.';
    if (this.dead) return 'You cannot save after you have died.';
    if (this.arrival) return 'Wait until you have landed.';
    if (this.busy && !force) return 'Wait a moment.';
    if (this.lesson) return 'Finish or stop the lesson first.';
    if (this.talking()) return 'Close the conversation first.';
    return null;
  }

  snapshot(): Snapshot {
    const pos = this.interior ? this.returnPos : this.ppos;
    const num = (k: string) => (this as unknown as Record<string, number>)[k];
    const flag = (k: string) => (this as unknown as Record<string, boolean>)[k];
    return {
      v: 2, savedAt: Date.now(), playTime: this.playTime, epoch: this.epoch, path: this.path,
      base: {
        epoch: this.epoch, path: this.path, divergence: this.divergence, dependence: this.dependence,
        progress: [...this.progressHist], roles: [...this.inherited], awe: this.awe, dressed: this.dressed,
        lighter: this.lighterOn ? this.lighterCharge : 0,
      },
      player: { x: pos.x, z: pos.z, face: this.interior ? this.returnFace : this.pface, pitch: this.pitch, hp: this.hp, dressed: this.dressed },
      day: this.day, phase: this.phase,
      stats: Object.fromEntries(SNAP_STATS.map((k) => [k, num(k)])),
      flags: Object.fromEntries(SNAP_FLAGS.map((k) => [k, flag(k)])),
      inv: { ...this.inv },
      done: [...this.done],
      npcs: this.npcs.map((n) => ({ role: n.role, knowsFire: n.knowsFire, cloaked: n.cloaked, talked: n.talked, hp: n.hp, x: n.pos.x, z: n.pos.z })),
      huts: this.epoch === 1 ? this.huts.map((h) => [h.pos.x, h.pos.z] as [number, number]) : [],
      fields: this.fields.map((f) => ({ x: f.pos.x, z: f.pos.z, growth: f.growth, sown: f.sown })),
      pots: this.pots,
      carts: this.carts.length,
      pack: this.pack && this.epoch === 1 ? [this.pack.pos.x, this.pack.pos.z] : null,
    };
  }

  /** Write a full save. Returns an error message, or null when it worked. */
  saveTo(slot: SlotId, force = false): string | null {
    const why = this.saveBlock(force);
    if (why) return why;
    return writeSlot(slot, this.snapshot()) ? null : 'The browser refused to store the save (storage full or private mode).';
  }

  /** Autosave now if it can, and say so. Called on a timer, at each new epoch and when the page closes. */
  autosave(force = false, quiet = false): void {
    if (!settings.autosave) return;
    if (this.saveTo('auto', force)) return;
    this.autosaveT = 0;
    if (!quiet) this.ui.toast('<small>Autosaved</small>', 'save');
  }

  private tickAutosave(dt: number): void {
    if (!settings.autosave) return;
    this.autosaveT += dt;
    if (this.autosaveT < settings.autosave * 60) return;
    // Not a good moment (a lesson, a conversation...): try again in a few seconds.
    if (this.saveBlock()) { this.autosaveT -= 5; return; }
    this.autosave();
  }

  /** Rebuild the valley from a full save. Only on a fresh Game, still at the title. */
  loadSnapshot(s: Snapshot): void {
    if (s.epoch === 1) this.start(true, s.path, s.stats.awe ?? 0);
    else this.resume(s.epoch, s.path, s.base, true);
    const before = new Set(this.npcs.map((n) => n.role));
    this.path = s.path;
    const rec = this as unknown as Record<string, number | boolean>;
    for (const k of SNAP_STATS) if (typeof s.stats[k] === 'number') rec[k] = s.stats[k];
    for (const k of SNAP_FLAGS) if (typeof s.flags[k] === 'boolean') rec[k] = s.flags[k];
    this.playTime = s.playTime || 0;
    this.day = s.day;
    this.phase = s.phase;
    this.wasNight = this.isNight();
    this.inv = { ...EMPTY_INV, ...s.inv };
    this.done = new Set(s.done);
    this.setDressed(s.player.dressed);
    this.hp = s.player.hp;

    // The fire pit.
    this.fire.logs.visible = this.fireBuilt;
    this.world.fireCollider = this.fireBuilt ? { x: this.world.firePos.x, z: this.world.firePos.z, r: 0.9 } : null;

    // The people, in the order this epoch made them.
    s.npcs.forEach((d, i) => {
      const n = this.npcs[i];
      if (!n) return;
      n.role = d.role as Role;
      n.knowsFire = d.knowsFire;
      n.talked = d.talked;
      n.hp = d.hp;
      if (d.cloaked) this.giveCloak(n);
      n.pos.set(d.x, 0, d.z);
      this.world.resolve(n.pos, 0.35);
      n.pos.y = heightAt(n.pos.x, n.pos.z);
      this.setNpcHeld(n, this.roleItem(n.role));
    });

    // What they built.
    if (s.epoch === 1) for (const [x, z] of s.huts) this.placeHut(x, z);
    else {
      s.fields.forEach((f, i) => {
        const field = this.fields[i] ?? this.addField(f.x, f.z);
        field.sown = f.sown;
        field.growth = f.growth;
        M.setFieldGrowth(field.rig, f.sown ? f.growth : 0);
      });
      if (this.npcs.some((n) => n.role === 'baker') && !before.has('baker')) this.addQuern();
      while (this.pots < s.pots) this.addPot();
    }
    if (s.epoch === 3) for (let i = this.carts.length; i < s.carts; i++) this.addCart();
    if (s.pack) this.placePack(s.pack[0], s.pack[1]);
    for (const g of this.growing) g.o.scale.setScalar(1);
    this.growing = [];

    // You.
    this.ppos.set(s.player.x, 0, s.player.z);
    this.world.resolve(this.ppos, 0.45);
    this.ppos.y = heightAt(this.ppos.x, this.ppos.z);
    this.pface = s.player.face;
    this.pitch = s.player.pitch;
    this.snapCamera();
    this.refreshHeld();
    this.updateLighting();
    this.autosaveT = 0;
  }

  /** Roles the previous generation handed down at the start of this epoch (saved so a reload can rebuild it). */
  private inherited: string[] = [];

  /** Pretend the tribe finished Epoch I with these roles, and build the village its timelapse would have. */
  private fakeEpoch1(roles: Role[]): void {
    this.npcs.forEach((n, i) => { n.role = roles[i] ?? 'none'; n.knowsFire = true; });
    if (roles.includes('hideworker')) for (const n of this.npcs) this.giveCloak(n);
    this.fireBuilt = this.fireLit = this.everLit = this.feasted = this.met = true;
    this.fire.logs.visible = true;
    this.world.fireCollider = { x: this.world.firePos.x, z: this.world.firePos.z, r: 0.9 };
    this.fuel = 100;
    if (roles.includes('builder')) for (let i = 0; i < 4; i++) { const p = this.hutPlot(); if (p) this.placeHut(p[0], p[1]); }
    this.runTimelapse(() => this.planTimelapse());
    if (this.palisade) this.palisade.shafts.count = this.palisade.tips.count = this.palisade.total;
    this.progressHist[0] ??= this.progress();
  }

  /** Same for Epoch II: plant its fields and build its farming village. */
  private fakeEpoch2(roles: Role[]): void {
    this.npcs.forEach((n, i) => { n.role = roles[i] ?? 'none'; });
    this.planted = this.harvested = this.baked = this.feasted = this.met = true;
    for (let i = 0; i < 6; i++) { const s = this.fieldSpot(true); if (s) this.sowField(this.addField(s.x, s.z)); }
    if (roles.includes('potter')) for (let i = 0; i < 3; i++) this.addPot();
    this.granary = 12;
    this.runTimelapse(() => this.planTimelapse2());
    for (const f of this.fields) { f.sown = true; f.growth = 1; M.setFieldGrowth(f.rig, 1); }
    this.progressHist[1] ??= this.progress();
  }

  private runTimelapse(plan: () => void): void {
    this.skipT = 0;
    plan();
    for (const [, fn] of this.skipEvents) fn();
    this.skipEvents = [];
    for (const g of this.growing) g.o.scale.setScalar(1);
    this.growing = [];
  }

  /**
   * Rebuild the valley as it would stand at the start of `epoch`, then start it. Used by Continue (with a save)
   * and by the ?epoch= dev shortcut (without one, a typical run is faked).
   */
  resume(epoch: 2 | 3, path: Path, save?: SaveData, quiet = false): void {
    this.start(true, path, save?.awe ?? (path === 'ascendant' ? 65 : 10));
    if (save?.dressed) this.setDressed(save.dressed);
    const typical1: Role[] = ['firekeeper', 'hunter', 'hunter', 'hideworker', 'builder', 'none'];
    const typical2: Role[] = ['farmer', 'farmer', 'baker', 'potter', 'builder', 'firekeeper', 'hunter', 'none'];
    if (save) this.progressHist = [...save.progress];
    this.fakeEpoch1(epoch === 2 && save ? save.roles as Role[] : typical1);
    this.setupEpoch2(epoch === 3 || quiet);
    if (epoch === 3) {
      this.fakeEpoch2(save ? save.roles as Role[] : typical2);
      this.setupEpoch3(quiet);
    }
    if (save) {
      this.path = save.path;
      this.awe = save.awe ?? (save.path === 'ascendant' ? 65 : 10);
      this.lighterCharge = save.lighter ?? LIGHTER_MAX;
      this.lighterOn = this.lighterCharge > 0;
      this.divergence = save.divergence;
      this.dependence = save.dependence;
      this.progressHist = [...save.progress];
      this.save();
    }
  }

  static loadSave(): SaveData | null {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as SaveData | null;
      return s && (s.epoch === 2 || s.epoch === 3) && (s.path === 'wanderer' || s.path === 'ascendant') ? s : null;
    } catch { return null; }
  }

  /**
   * The previous generation is long gone. Their descendants inherit the roles listed in `order`
   * (each entry is one slot, so a role listed twice can be inherited twice).
   */
  private newGeneration(people: [string, number, number, number, boolean][], order: Role[], fireForAll: boolean): void {
    const old = this.npcs;
    this.inherited = old.map((n) => n.role);
    const roles: Role[] = old.map((n) => n.role).filter((r) => r !== 'none');
    const firesKnown = old.filter((n) => n.knowsFire).length;
    const cloaks = old.some((n) => n.role === 'hideworker' || n.cloaked);
    const labels = document.getElementById('labels')!;
    for (const n of old) {
      n.rig.root.removeFromParent();
      n.rig.root.traverse((o) => { if (o instanceof THREE.Mesh && !o.geometry.userData.shared) o.geometry.dispose(); });
      n.label.remove();
    }
    this.npcs = [];
    const keep: Role[] = [];
    for (const r of order) {
      const i = roles.indexOf(r);
      if (i >= 0) { keep.push(r); roles.splice(i, 1); }
    }
    people.forEach(([name, skin, fur, hair, beard], i) => {
      const rig = M.makeHuman({ skin, fur, hair, beard, female: !beard, scale: (beard ? 0.97 : 0.92) + (i % 3) * 0.03 });
      const a = (i / people.length) * TAU;
      const pos = new THREE.Vector3(Math.cos(a) * 6, 0, 1 + Math.sin(a) * 5);
      this.outdoor.add(rig.root);
      const label = document.createElement('div');
      label.className = 'label';
      labels.appendChild(label);
      const n = new Npc(name, rig, pos, label);
      n.role = keep[i] ?? 'none';
      n.knowsFire = fireForAll || firesKnown >= 3 || n.role === 'firekeeper';
      this.setNpcHeld(n, this.roleItem(n.role));
      if (cloaks) this.giveCloak(n);
      this.npcs.push(n);
    });
  }

  /** Everything every epoch resets when you walk back into the valley. */
  private beginEpoch(epoch: EpochNo, food: number): void {
    this.epoch = epoch;
    this.mode = 'play';
    this.ui.hide('summary');
    this.ui.show('hud');
    this.day = 1;
    this.phase = 0.12;
    this.food = food;
    this.inv = { ...EMPTY_INV };
    this.done.clear();
    this.feasted = this.met = false;
    this.hunt = null;
    this.lesson = null;
    this.campHides = 0;
    this.fireBuilt = this.fireLit = this.everLit = true;
    this.fire.logs.visible = true;
    this.world.fireCollider = { x: this.world.firePos.x, z: this.world.firePos.z, r: 0.9 };
    this.fuel = 100;
    if (this.path === 'wanderer') this.trust = 15;
    else this.dependence += 5;
    // The story of you outlives everyone who saw you, a little faded; the grudges do not.
    this.addAwe(-this.awe * 0.15);
    this.envy *= 0.3;
    this.rival = null;
    this.rivalCd = 120;
    this.hp = 100;
    this.stamina = 100;
    this.winded = false;
    this.contacted = false;
    this.crouching = false;
    for (const g of this.groundSpears) g.obj.removeFromParent();
    this.groundSpears = [];
    if (this.pack) { this.pack.obj.removeFromParent(); this.pack = null; }
    // The pack stays behind in Epoch I's valley, with whatever was left in it.
    if (!this.lighterOn) this.lighterCharge = 0;
    for (const d of this.deer) {
      d.alive = true; d.carcass = d.held = d.spearIn = false;
      d.rig.root.visible = true; d.rig.body.rotation.z = 0; d.rig.body.position.y = 0;
    }
    for (const v of this.villagers) v.rig.root.scale.setScalar(1);
  }

  /** Arrive at (x, z), looking toward the fire. */
  private arrive(x: number, z: number): void {
    this.ppos.set(x, 0, z);
    this.world.resolve(this.ppos, 0.45);
    this.ppos.y = heightAt(this.ppos.x, this.ppos.z);
    this.pface = Math.atan2(this.world.firePos.x - this.ppos.x, this.world.firePos.z - this.ppos.z);
    this.pitch = 0.22;
    this.snapCamera();
    this.refreshHeld();
    this.tryLock();
  }

  private setupEpoch2(quiet = false): void {
    this.newGeneration(TRIBE2, ['firekeeper', 'hunter', 'hunter', 'hideworker', 'builder'], false);
    this.beginEpoch(2, 45);
    this.world.addHarvestPickups();
    document.getElementById('craft-help')!.textContent = 'craft digging stick / spear';
    // Arrive on the path in from the meadow, looking toward the village.
    this.arrive(12, 22);
    if (quiet) return;
    const wand = this.path === 'wanderer';
    setTimeout(() => this.ui.toast('<b>Epoch II — The First Harvest</b><br>c. 10,000 BCE. The ice has gone. The camp you knew is a village now, and nobody in it has ever seen you.', 'big'), 300);
    setTimeout(() => this.ui.toast(wand
      ? 'The herds are thinning. Wild grain grows thick at the edge of the meadow. They pick it as they pass, and never think to plant it.'
      : 'They have kept the story of the Fire-Giver for thirty thousand generations. When they see you, they drop to their knees.'), 3400);
  }

  private setupEpoch3(quiet = false): void {
    this.newGeneration(TRIBE3, ['farmer', 'farmer', 'farmer', 'baker', 'potter', 'builder', 'firekeeper', 'hunter'], true);
    this.beginEpoch(3, 55);
    this.wrote = this.recorded = this.smelted = false;
    this.archive = this.stolen = 0;
    this.thiefT = THEFT_TIME * 0.6; // the first theft comes soon after you arrive
    this.granary = Math.max(this.granary, 9);
    this.world.addOrePickups();
    // The storehouse sits on the open ground by the fire; the potter's kiln is beside it.
    const f = this.world.firePos;
    let spot: [number, number] | null = null;
    for (const [x, z] of [[-8, 9], [8, 9], [-10, 0], [10, 0], [0, 12]] as [number, number][]) {
      if (this.world.isClear(f.x + x, f.z + z, 3.4)) { spot = [f.x + x, f.z + z]; break; }
    }
    spot ??= this.hutSpot(8, 22, 3.4) ?? [f.x - 8, f.z + 9];
    const [sx, sz] = spot;
    const obj = M.makeStorehouse(this.rng);
    obj.position.set(sx, heightAt(sx, sz) - 0.05, sz);
    const face = Math.atan2(f.x - sx, f.z - sz);
    obj.rotation.y = face;
    this.outdoor.add(obj);
    this.world.statics.add(obj);
    this.world.block(sx, sz, 3.0);
    this.world.clearPickups(sx, sz, 4);
    const door = new THREE.Vector3(sx + Math.sin(face) * 3.6, 0, sz + Math.cos(face) * 3.6);
    door.y = heightAt(door.x, door.z);
    this.store = { obj, pos: new THREE.Vector3(sx, heightAt(sx, sz), sz), door };
    // Kiln: to the store's side.
    const side = face + Math.PI / 2;
    let kx = sx + Math.sin(side) * 5, kz = sz + Math.cos(side) * 5;
    if (!this.world.isClear(kx, kz, 2.4)) { kx = sx - Math.sin(side) * 5; kz = sz - Math.cos(side) * 5; }
    const kiln = M.makeFurnace(this.rng);
    kiln.position.set(kx, heightAt(kx, kz), kz);
    kiln.rotation.y = Math.atan2(f.x - kx, f.z - kz);
    this.outdoor.add(kiln);
    this.world.statics.add(kiln);
    this.world.block(kx, kz, 1.0);
    this.kiln = { obj: kiln, pos: new THREE.Vector3(kx, heightAt(kx, kz), kz) };
    document.getElementById('craft-help')!.textContent = 'craft stylus / digging stick / spear';
    this.arrive(-5, 21);
    if (quiet) return;
    const wand = this.path === 'wanderer';
    setTimeout(() => this.ui.toast('<b>Epoch III — Marks in Clay</b><br>c. 3,500 BCE. The village is a town of mud brick now, ringed by fields. There is more grain than anyone can remember, and that is the problem.', 'big'), 300);
    setTimeout(() => this.ui.toast(wand
      ? 'Everyone says they gave more to the storehouse than they did. Nobody can prove it. The town is starting to turn on itself.'
      : 'Priests keep the storehouse in your name. They say the gods are angry that grain keeps disappearing. They are looking at you.'), 3400);
  }

  /* ============================================================ objectives & HUD */

  private objectives(): { id: string; text: string; done: boolean }[] {
    if (this.epoch === 3) return this.objectives3();
    if (this.epoch === 2) return this.objectives2();
    const i = this.inv;
    const wand = this.path === 'wanderer';
    const hunters = this.npcs.some((n) => n.role === 'hunter');
    const lighter = this.lighterOn && this.lighterCharge > 0;
    return [
      { id: 'meet', text: 'Approach the tribe and speak with one of them (the cave, north)', done: this.met },
      {
        id: 'gather',
        text: this.fireBuilt ? 'Gather materials for a fire' : `Gather materials: sticks ${Math.min(i.stick, 3)}/3 · dry grass ${Math.min(i.grass, 1)}/1 (meadow, SE) · flint ${Math.min(i.flint, 1)}/1 (rocks, W)${lighter ? ' <small>(or skip the flint and use your 2879 lighter)</small>' : ''}`,
        done: this.fireBuilt || (i.stick >= 3 && i.grass >= 1),
      },
      { id: 'build', text: 'Build a fire pit in the stone circle at camp', done: this.fireBuilt },
      { id: 'light', text: lighter ? 'Light the fire: strike flint (hold E), or use your 2879 lighter (F) and let them see it' : 'Light the fire: strike flint (hold E)', done: this.everLit },
      { id: 'teach', text: wand ? `Teach a tribe member to make fire (Trust ${TRUST_FIRE})` : 'Pass the secret of fire to a tribe member', done: this.npcs.some((n) => n.role === 'firekeeper') },
      { id: 'spear', text: 'They hunt with plain sharpened sticks and rarely catch anything. Make a stone-tipped spear: press C with 1 stick + 1 flint', done: i.spear > 0 || this.hunted || hunters },
      { id: 'hunt', text: 'Hunt a deer yourself: Q to crouch and creep close, click to throw (meadow, SE; a bigger herd grazes on the grassland, E)', done: this.hunted || hunters },
      { id: 'hunter', text: wand ? `Take someone hunting and teach them the spear (Trust ${TRUST_HUNT})` : 'Take someone hunting and teach them the spear', done: hunters },
      { id: 'cook', text: 'Butcher a kill (hold E) and cook the meat over the fire', done: this.cooked },
      { id: 'feast', text: 'Share the feast with the tribe at the fire', done: this.feasted },
    ];
  }

  private objectives2(): { id: string; text: string; done: boolean }[] {
    const i = this.inv;
    const wand = this.path === 'wanderer';
    const farmer = this.npcs.some((n) => n.role === 'farmer');
    const tools = i.digstick > 0 || this.planted;
    return [
      { id: 'meet', text: wand ? 'Walk into the village and speak with someone' : 'Walk into the village and let them see you', done: this.met },
      {
        id: 'gather', text: `Gather wild grain at the meadow's edge (SE) (${Math.min(i.grain, 5)}/5)${tools ? '' : ` · stick ${Math.min(i.stick, 1)}/1 · flint ${Math.min(i.flint, 1)}/1 (rocks, W)`}`,
        done: this.planted || (i.grain >= 5 && (tools || (i.stick >= 1 && i.flint >= 1))),
      },
      { id: 'digstick', text: 'Craft a digging stick: press C with 1 stick + 1 flint', done: tools },
      { id: 'plant', text: 'In the meadow, break new ground and sow the first field (hold E, 3 grain)', done: this.planted },
      { id: 'farmer', text: wand ? `Teach someone to sow grain (Trust ${TRUST_SOW}; costs 2 grain)` : 'Teach someone to sow grain (costs 2 grain)', done: farmer },
      { id: 'harvest', text: 'Wait for a field to turn gold, then harvest it', done: this.harvested },
      { id: 'bake', text: 'Bake flatbread at the village fire (2 grain)', done: this.baked },
      { id: 'feast', text: 'Share the bread with the village at the fire', done: this.feasted },
    ];
  }

  private objectives3(): { id: string; text: string; done: boolean }[] {
    const i = this.inv;
    const wand = this.path === 'wanderer';
    const stylus = i.stylus > 0 || this.wrote;
    return [
      { id: 'meet', text: wand ? 'Walk into the town and speak with someone' : 'Walk into the town and let them see you', done: this.met },
      {
        id: 'gather3', text: `Dig clay by the western rocks (${Math.min(i.clay, 1)}/1)${stylus ? '' : ` · find a stick (${Math.min(i.stick, 1)}/1)`}`,
        done: this.wrote || (i.clay >= 1 && (stylus || i.stick >= 1)),
      },
      { id: 'stylus', text: 'Cut a stylus: press C with 1 stick', done: stylus },
      { id: 'write', text: 'At the storehouse by the fire, press the first record into the clay (hold E)', done: this.wrote },
      { id: 'scribe', text: wand ? `Teach someone to keep records (Trust ${TRUST_WRITE}; 1 more clay)` : 'Teach someone to keep records (1 more clay)', done: this.has('scribe') },
      { id: 'count', text: 'Let the new scribe count the storehouse', done: this.recorded },
      { id: 'feast', text: 'Call the town to the hearth and read the record aloud', done: this.feasted },
    ];
  }

  private lessonObjective(): string | null {
    const L = this.lesson;
    if (!L) return null;
    const def = SKILLS[L.skill], n = L.student.name;
    if (L.skill === 'spear') {
      if (L.stage === 'demo') return this.inv.spear || this.groundSpears.length
        ? `Lesson: with ${n} close behind, stalk a deer (Q to crouch) and bring it down with your spear (click)`
        : `Lesson: make a spear (C) and hunt a deer with ${n} watching`;
      if (L.stage === 'walk') return `Lesson: go with ${n}; they are stalking a deer, and need you there to coach them`;
    }
    if (L.stage === 'demo') {
      return this.hasItems(def.needs)
        ? `Lesson: with ${n} watching, ${def.demo.split(': ')[1]} (hold E)`
        : `Lesson: get ${def.needText} to show ${n} how it's done`;
    }
    return `Lesson: coach ${n} through ${def.name}`;
  }

  private updateObjectives(): void {
    const core = this.objectives();
    const legacy = this.feasted ? this.legacy() : [];
    for (const o of [...core, ...legacy]) {
      if (o.done && !this.done.has(o.id)) {
        this.done.add(o.id);
        if (o.id !== 'feast') this.ui.toast(`✓ ${o.text.split(/[:(]/)[0].trim()}`, 'ok');
      }
    }
    type Row = { text: string; state: 'done' | 'cur' | 'opt' };
    const rows: Row[] = [];
    const lesson = this.lessonObjective();
    if (lesson) rows.push({ text: lesson, state: 'cur' });
    if (!this.feasted) {
      const cur = core.findIndex((o) => !o.done);
      const shown = core.slice(Math.max(0, cur - 2), cur + 1);
      rows.push(...shown.map((o) => ({ text: o.text, state: (o.done ? 'done' : lesson ? 'opt' : 'cur') as Row['state'] })));
      this.ui.setObjectives('Mission', rows);
      return;
    }
    rows.push(...legacy.map((o) => ({ text: o.text, state: (o.done ? 'done' : 'opt') as Row['state'] })));
    rows.push({ text: 'When you are ready, rest on the furs inside the cave to let the years pass', state: lesson ? 'opt' : 'cur' });
    this.ui.setObjectives('Before the years pass', rows);
  }

  private updateCamera(dt: number): void {
    this.placeCamera(dt, true);
  }

  private updateHud(): void {
    this.updateCompass();
    const aim = !!this.inv.spear && !this.interior && !this.talking() && !this.coaching() && !this.arrival && !this.dead;
    document.getElementById('crosshair')!.classList.toggle('hidden', !aim);
    document.getElementById('crouch-tag')!.classList.toggle('hidden', !this.crouching);
    const stam = document.getElementById('stamina')!;
    stam.classList.toggle('full', this.stamina >= 99.9 || this.interior !== null || this.talking() || this.dead);
    stam.classList.toggle('winded', this.winded);
    (stam.firstElementChild as HTMLElement).style.width = `${this.stamina.toFixed(1)}%`;
    this.ui.setClock(ERAS[this.epoch].title, ERAS[this.epoch].year, this.day, this.isNight());
    const wand = this.path === 'wanderer';
    this.ui.setStats([
      { label: this.hp < 35 ? 'Health (badly hurt)' : 'Health', value: this.hp, color: '#d65a5a', hint: 'You will not age, but you can be killed. Wounds heal slowly if you stay out of trouble.' },
      wand
        ? { label: 'Trust', value: this.trust, color: '#e0b04a', hint: 'How much the tribe trusts you. Needed to teach.' }
        : { label: 'Dependence', value: this.dependence, color: '#c06cff', hint: 'How much the tribe relies on you instead of themselves.' },
      { label: wand ? 'Awe' : 'Awe (a god to them)', value: this.awe, color: '#d39bff', hint: `How godlike they think you are. At ${AWE_GOD} they start to worship you (the Ascendant's path); it falls when you live as one of them. Your coat, your 2879 tools and visions all raise it.` },
      ...(this.envy > 5 ? [{ label: this.rival ? 'Envy (someone wants you gone)' : 'Envy', value: this.envy, color: '#ff6a4a', hint: `Resentment of your power. Worship feeds it. At ${ENVY_ATTACK}, someone will try to kill you.` }] : []),
      { label: 'Divergence', value: this.divergence, color: '#5ff3ff', hint: 'How far history has drifted from what you remember.' },
      { label: 'Progress', value: this.progress(), color: '#7ad36b', hint: 'How far humanity has advanced this epoch.' },
      ...(this.met ? [{ label: this.food < 15 ? 'Food (hungry!)' : 'Food', value: this.food, color: '#d9a35b', hint: 'Tribe food stores. Hunt and cook to fill them; trained hunters hunt on their own when it runs low.' }] : []),
      ...(this.fireBuilt ? [{ label: this.fireLit ? 'Fire' : 'Fire (out)', value: this.fuel, color: '#ff8a3d', hint: 'Fuel left in the fire.' }] : []),
      ...((this.epoch === 2 && this.npcs.some((n) => n.role === 'farmer')) || this.epoch === 3 ? [{
        label: 'Grain store', value: (this.granary / this.grainCap()) * 100, display: `${this.granary}/${this.grainCap()}`, color: '#e2bd55',
        hint: 'Grain the farmers have stored. The baker turns it into bread; pots raise the limit.',
      }] : []),
      ...(this.epoch === 3 && this.wrote ? [{
        label: 'Records', value: (this.archive / MAX_ARCHIVE) * 100, display: `${this.archive}`, color: '#c9a27a',
        hint: 'Tablets kept in the storehouse. Scribes add one every so often; you can shelve your own.',
      }] : []),
    ]);
    const i = this.inv;
    this.ui.setInventory([
      ['🪵', 'Sticks', i.stick],
      ['🌾', 'Dry grass', i.grass],
      ['🪨', 'Flint', i.flint],
      ['🗡', 'Spear', i.spear],
      ['🥩', 'Raw meat', i.raw],
      ['🍖', 'Cooked meat', i.cooked],
      ['🟫', 'Hide', i.hide],
      ['⛏', 'Digging stick', i.digstick],
      ['🌾', 'Grain', i.grain],
      ['🟤', 'Clay', i.clay],
      ['🫓', 'Flatbread', i.bread],
      ['✒', 'Stylus', i.stylus],
      ['📜', 'Clay tablet', i.tablet],
      ['🟢', 'Copper ore', i.ore],
      ['🟠', 'Copper', i.copper],
    ]);
  }

  /* ============================================================ hunting */

  /** Left click: strike whoever is attacking you, stab a deer at arm's length, or throw the spear. */
  private attack(): void {
    if (this.interior || this.throwT > 0 || this.talking() || this.coaching() || this.busy) return;
    const fwd = new THREE.Vector3(Math.sin(this.pface), 0, Math.cos(this.pface));
    const inFront = (p: THREE.Vector3, reach: number) => {
      const d = p.clone().sub(this.ppos).setY(0);
      return d.length() < reach && d.normalize().dot(fwd) > 0.35;
    };
    const r = this.rival;
    if (r && r.stage === 'stalk' && inFront(r.n.pos, 2.6)) {
      this.throwT = THROW_T;
      this.throwKind = 'stab';
      this.strikeRival(this.inv.spear ? 45 : 22);
      return;
    }
    // A wolf or the cat at arm's length: a thrust with the spear, or whatever you can do with bare hands.
    const beast = this.preds.find((p) => p.state !== 'off' && p.state !== 'dead' && inFront(p.pos, p.kind === 'cat' ? 3 : 2.6));
    if (beast) {
      this.throwT = THROW_T;
      this.throwKind = 'stab';
      this.damagePred(beast, this.inv.spear ? 45 : 12);
      return;
    }
    if (!this.inv.spear) {
      if (!this.done.has('nospear')) { this.done.add('nospear'); this.ui.toast('You need a spear to hunt: press <b>C</b> with 1 stick + 1 flint.'); }
      return;
    }
    const close = this.deer.find((d) => d.alive && inFront(d.pos, 2.8));
    this.throwT = THROW_T;
    this.throwKind = close ? 'stab' : 'throw';
    if (close) { this.killDeer(close, 'you'); return; } // a thrust: the spear stays in your hands
    this.throwSpear();
  }

  /** Throw along the crosshair, with just enough lift to land where it points. */
  private throwSpear(): void {
    const cam = this.camera, dir = cam.getWorldDirection(new THREE.Vector3());
    const p = new THREE.Vector3();
    let aim: THREE.Vector3 | null = null;
    for (let t = 2; t < 80 && !aim; t += 0.4) {
      p.copy(cam.position).addScaledVector(dir, t);
      if (p.y < heightAt(p.x, p.z)) aim = p.clone();
      for (const d of this.deer) if (d.alive && d.pos.clone().setY(d.pos.y + 0.9).distanceTo(p) < 0.9) { aim = d.pos.clone().setY(d.pos.y + 0.9); break; }
      for (const q of this.preds) if (!aim && q.state !== 'off' && q.state !== 'dead' && q.pos.clone().setY(q.pos.y + 0.6).distanceTo(p) < 0.9) aim = q.pos.clone().setY(q.pos.y + 0.6);
    }
    aim ??= cam.position.clone().addScaledVector(dir, 80);
    const right = new THREE.Vector3(-Math.cos(this.pface), 0, Math.sin(this.pface));
    const from = this.ppos.clone().addScaledVector(right, -0.25).setY(this.ppos.y + 1.6);
    const to = aim.sub(from), t = Math.max(0.05, to.length() / SPEAR_SPEED);
    const vel = to.divideScalar(t);
    vel.y += 0.5 * SPEAR_GRAVITY * t;
    this.inv.spear--;
    this.refreshHeld();
    this.launch(from, vel, 'you');
  }

  private launch(from: THREE.Vector3, vel: THREE.Vector3, by: 'you' | Npc, target?: Deer, lesson = false): void {
    const obj = M.makeItem('spear');
    obj.children.forEach((c) => (c.position.y -= 0.8)); // pivot at the middle of the shaft
    obj.position.copy(from);
    this.outdoor.add(obj);
    this.spears.push({ obj, pos: from.clone(), vel, by, target, lesson });
  }

  private updateSpears(dt: number): void {
    const up = new THREE.Vector3(0, 1, 0), prev = new THREE.Vector3(), c = new THREE.Vector3();
    const segDist = (a: THREE.Vector3, b: THREE.Vector3, q: THREE.Vector3) => {
      const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, q.clone().sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq())));
      return a.clone().addScaledVector(ab, t).distanceTo(q);
    };
    for (let i = this.spears.length - 1; i >= 0; i--) {
      const s = this.spears[i];
      prev.copy(s.pos);
      s.vel.y -= SPEAR_GRAVITY * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.obj.position.copy(s.pos);
      s.obj.quaternion.setFromUnitVectors(up, s.vel.clone().normalize());
      const done = () => { s.obj.removeFromParent(); this.spears.splice(i, 1); };
      if (s.target) {
        if (s.pos.distanceTo(c.copy(s.target.pos).setY(s.target.pos.y + 0.9)) < 1.1 || s.pos.y < heightAt(s.pos.x, s.pos.z)) {
          done();
          if (s.target.alive) this.killDeer(s.target, s.by);
        }
        continue;
      }
      const deer = this.deer.find((d) => d.alive && segDist(prev, s.pos, c.copy(d.pos).setY(d.pos.y + 0.9)) < 0.85 * d.rig.root.scale.x);
      if (deer) {
        done();
        this.killDeer(deer, s.by);
        deer.spearIn = s.by === 'you';
        continue;
      }
      const beast = s.by === 'you' && this.preds.find((q) => q.state !== 'off' && q.state !== 'dead'
        && segDist(prev, s.pos, c.copy(q.pos).setY(q.pos.y + (q.kind === 'cat' ? 0.8 : 0.6))) < (q.kind === 'cat' ? 0.8 : 0.6));
      if (beast) {
        this.damagePred(beast, 55);
        this.dropSpear(s.pos.clone().setY(heightAt(s.pos.x, s.pos.z)), s.obj);
        this.spears.splice(i, 1);
        continue;
      }
      const r = this.rival;
      if (s.by === 'you' && r && r.stage === 'stalk' && segDist(prev, s.pos, c.copy(r.n.pos).setY(r.n.pos.y + 1)) < 0.6) {
        this.strikeRival(50);
        this.dropSpear(s.pos.clone().setY(heightAt(s.pos.x, s.pos.z)), s.obj);
        this.spears.splice(i, 1);
        continue;
      }
      const g = heightAt(s.pos.x, s.pos.z);
      if (s.pos.y < g + 0.3 || s.pos.distanceTo(this.ppos) > 150) {
        // Stuck in the ground, quivering: walk over and pick it up.
        if (s.by === 'you') this.dropSpear(s.pos.clone().setY(g), s.obj);
        else done();
        if (s.by === 'you') this.spears.splice(i, 1);
        for (const d of this.deer) if (d.alive && d.pos.distanceTo(s.pos) < 9) this.scare(d, s.pos);
      }
    }
  }

  private dropSpear(at: THREE.Vector3, obj: THREE.Object3D): void {
    obj.position.copy(at).setY(at.y + 0.45);
    this.groundSpears.push({ obj, pos: at });
  }

  private scare(d: Deer, from: THREE.Vector3): void {
    if (d.held) return;
    d.flee = 3;
    d.fleeFrom.copy(from);
  }

  /** The deer goes down where it stands and stays there until someone butchers it. */
  private killDeer(d: Deer, by: 'you' | Npc): void {
    d.alive = false;
    d.carcass = true;
    d.held = false;
    d.deadT = 0;
    for (const o of this.deer) if (o !== d && o.alive && o.pos.distanceTo(d.pos) < 16) this.scare(o, d.pos);
    if (by !== 'you') return;
    const L = this.lesson;
    if (L && L.skill === 'spear' && L.stage === 'demo') {
      if (L.student.pos.distanceTo(d.pos) < 24) { this.finishDemo(d); return; }
      this.ui.toast(`${L.student.name} was too far behind to see it. Hunt again, with them close.`);
    }
    if (!this.hunted) {
      this.ui.toast('The deer drops. A clean kill. <b>Butcher it (hold E)</b> for the meat and the hide.', 'big');
      if (this.met && this.path === 'wanderer') this.trust = Math.min(100, this.trust + 6);
    }
    this.hunted = true;
  }

  private butcher(d: Deer): void {
    d.carcass = false;
    d.rig.root.visible = false;
    d.deadT = 20; // the herd fills back in a minute or so later
    this.inv.raw += 2;
    this.inv.hide += 1;
    this.meatDelivered = true;
    if (d.spearIn) { this.inv.spear++; d.spearIn = false; }
    for (let i = 0; i < 10; i++) this.spark(d.pos, 0x7a3a2a, 1);
    this.ui.toast(`You cut the meat from the bones and roll up the hide.${this.inv.spear ? '' : ''} <b>(+2 raw meat, +1 hide)</b>`);
    this.refreshHeld();
  }

  /** A deer near where the student is, to stalk; it keeps grazing until the lesson is over. */
  private stalkDeer(n: Npc): Deer | undefined {
    const d = this.deer.filter((o) => o.alive && !o.held).sort((a, b) => a.pos.distanceTo(n.pos) - b.pos.distanceTo(n.pos))[0];
    if (d) { d.held = true; d.target = null; d.flee = 0; }
    return d;
  }

  private herdPoint(d: Deer, k = 1): THREE.Vector3 {
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * d.range * k;
      const p = new THREE.Vector3(d.home.x + Math.cos(a) * r, 0, d.home.z + Math.sin(a) * r);
      if (this.world.isClear(p.x, p.z, 0.6) || i === 19) return p;
    }
    return d.home.clone();
  }

  /** How close you can get before a deer bolts. */
  private noticeRange(): number {
    const base = this.crouchAmt > 0.5 ? 3.2 : this.running ? 12 : this.pmoving ? 7 : 5.5;
    return base * (this.dressed === 'coat' ? 1.3 : 1);
  }

  /* ============================================================ predators */

  /** Somewhere a predator is on the prowl near p (not fleeing, feeding or dead). */
  private predatorNear(p: THREE.Vector3, r: number): boolean {
    for (const q of this.preds) {
      if ((q.state === 'roam' || q.state === 'stalk' || q.state === 'charge' || q.state === 'recover') && q.pos.distanceTo(p) < r) return true;
    }
    return false;
  }

  /** You are out of reach: indoors, or inside the circle of a lit fire. */
  private safeFromPredators(): boolean {
    return !!this.interior || this.dead || (this.fireLit && this.ppos.distanceTo(this.world.firePos) < 10.5);
  }

  private packBiteT = 0;

  /**
   * Wolves come down from the hills once a night and go back at dawn; they will not come into firelight. The
   * sabre-tooth keeps to the far side of the eastern grassland by day, hunting the herd, and only hunts you if you
   * get close. The third age has a city wall and no wild beasts near it.
   */
  private updatePredators(dt: number): void {
    if (this.arrival || this.epoch > 2) { this.predatorsAway(); return; }
    const night = this.isNight();
    // The dark hours after midnight belong to the night before: the day counter turning over at phase 1 must not send
    // the pack in a second time (it teleported every wolf back to the hills and revived the ones you had killed).
    const nightOf = this.phase < 0.5 ? this.day - 1 : this.day;
    if (night && this.wolfNight !== nightOf) this.wolvesArrive(nightOf);
    this.packBiteT -= dt;
    this.catWarnT -= dt;
    for (const p of this.preds) {
      if (p.state === 'off') {
        if (p.kind === 'cat' && !night && this.daylight() > 0.4 && this.catGone !== this.day) this.catArrives(p);
        continue;
      }
      p.moving = false;
      p.crouch = 0;
      p.lunge = 0;
      p.snarl = 0;
      p.cool -= dt;
      if (p.state === 'dead') {
        p.dead = Math.min(1, p.dead + dt * 2.5);
        if ((p.deadT += dt) > 300) { this.predOff(p); continue; }
      } else if (p.kind === 'wolf') this.updateWolf(p, dt, night);
      else this.updateCat(p, dt, night);
      if ((p.state as PredState) === 'off') continue;
      this.world.resolve(p.pos, p.kind === 'cat' ? 0.6 : 0.45);
      p.pos.y = heightAt(p.pos.x, p.pos.z);
      p.rig.root.position.copy(p.pos);
      p.rig.root.rotation.y = p.face;
      p.gallop += ((p.moving && p.speed > 3.2 ? 1 : 0) - p.gallop) * Math.min(1, dt * 6);
      M.animatePredator(p.rig, p.walkT, p.moving, p.gallop, dt, { crouch: p.crouch, lunge: p.lunge, eat: p.state === 'eat', dead: p.dead, snarl: p.snarl });
    }
  }

  /** Out of the world (a cutscene, the title screen, the third age). */
  private predatorsAway(): void {
    for (const p of this.preds) if (p.state !== 'off') this.predOff(p);
  }

  private predOff(p: Predator): void {
    p.state = 'off';
    p.prey = null;
    p.target = null;
    p.rig.root.visible = false;
  }

  private predGo(p: Predator, t: THREE.Vector3, sp: number, reach: number, dt: number): boolean {
    const dx = t.x - p.pos.x, dz = t.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d < reach) return true;
    const s = Math.min(d, sp * dt);
    p.pos.x += (dx / d) * s;
    p.pos.z += (dz / d) * s;
    p.face = lerpAngle(p.face, Math.atan2(dx, dz), 7 * dt);
    p.walkT += dt * sp * (sp > 3.2 ? 1.45 : 2.6);
    p.speed = sp;
    p.moving = true;
    return false;
  }

  private predFace(p: Predator, t: THREE.Vector3, k: number, dt: number): void {
    p.face = lerpAngle(p.face, Math.atan2(t.x - p.pos.x, t.z - p.pos.z), k * dt);
  }

  /** Step back from t without turning away from it. */
  private predBackOff(p: Predator, t: THREE.Vector3, sp: number, dt: number): void {
    const away = p.pos.clone().sub(t).setY(0).normalize();
    p.pos.addScaledVector(away, sp * dt);
    p.walkT -= dt * sp * 2.6;
    p.speed = sp;
    p.moving = true;
    this.predFace(p, t, 8, dt);
  }

  /** A clear spot on a ring of radius d around c, near angle a. */
  private ringSpot(c: THREE.Vector3, a: number, d: number): THREE.Vector3 {
    for (let i = 0; i < 12; i++) {
      const b = a + i * 0.35 * (i % 2 ? 1 : -1);
      const x = c.x + Math.cos(b) * d, z = c.z + Math.sin(b) * d;
      if (this.world.isClear(x, z, 0.5)) return new THREE.Vector3(x, heightAt(x, z), z);
    }
    return new THREE.Vector3(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d);
  }

  private wolvesArrive(night: number): void {
    this.wolfNight = night;
    const a0 = Math.random() * TAU;
    let k = 0;
    for (const p of this.preds) {
      if (p.kind !== 'wolf') continue;
      p.pos.copy(this.ringSpot(this.world.camp, a0 + (k - 1) * 0.12, 64 + k * 3));
      p.state = 'roam';
      p.hp = p.maxHp;
      p.dead = 0;
      p.deadT = 0;
      p.target = null;
      p.prey = null;
      p.slot = k++;
      p.rig.root.visible = true;
    }
    if (!this.done.has('wolves')) {
      this.done.add('wolves');
      this.ui.toast(this.fireBuilt
        ? 'Howls drift down from the hills. <b>Wolves hunt at night.</b> They will not come into firelight: keep the fire burning and stay close to it, or get into the cave.'
        : 'Howls drift down from the hills. <b>Wolves hunt at night.</b> Get into the cave with the tribe, or keep moving. (They would never come near a fire.)', 'big');
    } else if (!this.fireLit) this.ui.toast('Wolves are howling in the hills, and there is no fire tonight.');
  }

  private updateWolf(p: Predator, dt: number, night: boolean): void {
    const fire = this.world.firePos, lit = this.fireLit;
    // Dawn sends them back up into the hills.
    if (!night && p.state !== 'flee') { p.state = 'flee'; p.target = null; }
    if (p.state === 'flee') {
      p.target ??= this.ringSpot(this.world.camp, Math.atan2(p.pos.z - this.world.camp.z, p.pos.x - this.world.camp.x), 85);
      if (this.predGo(p, p.target, 6.5, 2, dt)) this.predOff(p);
      return;
    }
    const pd = p.pos.distanceTo(this.ppos);
    const safe = this.safeFromPredators();
    if (p.state === 'charge') {
      // The lunge: a burst straight at you, jaws open.
      p.lunge = 1;
      p.t -= dt;
      p.pos.addScaledVector(new THREE.Vector3(Math.sin(p.face), 0, Math.cos(p.face)), 8.5 * dt);
      p.walkT += dt * 12;
      p.moving = true;
      p.speed = 8.5;
      if (p.t <= 0) {
        if (pd < 1.8 && !safe) this.predBite(p, 9, 'Wolves dragged you down in the dark');
        p.state = 'recover';
        p.t = 1.3;
      }
      return;
    }
    if (p.state === 'recover') {
      p.snarl = 0.6;
      this.predBackOff(p, this.ppos, 2.4, dt);
      if ((p.t -= dt) <= 0) p.state = 'roam';
      return;
    }
    if (p.state === 'eat') {
      const d = p.prey as Deer;
      if (!d || !d.carcass) { p.state = 'roam'; p.prey = null; return; }
      this.predFace(p, d.pos, 4, dt);
      if (!safe && pd < 9) { p.state = 'roam'; return; } // you come close: leave the meat and deal with you
      if ((p.t -= dt) <= 0) this.carcassEaten(d);
      return;
    }
    // Hunting you: the nearest wolf closes in and lunges while the others circle and snap, one bite at a time.
    if (!safe && pd < 30) {
      p.state = 'stalk';
      if (!this.done.has('wolfnear')) {
        this.done.add('wolfnear');
        this.ui.toast('Eyes in the dark. <b>Wolves.</b> Get into the firelight or the cave, or fight: click to strike.', 'big');
      }
      const wolves = this.preds.filter((o) => o.kind === 'wolf' && o.state === 'stalk');
      const lead = wolves.reduce((a, b) => (a.pos.distanceTo(this.ppos) < b.pos.distanceTo(this.ppos) ? a : b), p);
      p.snarl = pd < 8 ? 0.7 : 0;
      if (lead === p) {
        if (pd > 2.4) { this.predGo(p, this.ppos, pd > 9 ? 6.5 : 3.4, 2.3, dt); p.crouch = pd < 9 ? 0.5 : 0; }
        else {
          this.predFace(p, this.ppos, 9, dt);
          p.crouch = 0.35;
          if (this.packBiteT <= 0 && p.cool <= 0) {
            p.state = 'charge';
            p.t = 0.32;
            p.cool = 1.5;
            this.packBiteT = 2.2;
          }
        }
      } else {
        const a = p.slot * 2.1 + this.elapsed * 0.35;
        const spot = this.ppos.clone().add(new THREE.Vector3(Math.cos(a) * 5.5, 0, Math.sin(a) * 5.5));
        if (this.predGo(p, spot, p.pos.distanceTo(spot) > 4 ? 6 : 2.6, 0.8, dt)) this.predFace(p, this.ppos, 6, dt);
      }
      return;
    }
    p.state = 'roam';
    // Meat left lying out draws them before anything else.
    const meal = this.deer.find((d) => !d.alive && d.carcass && d.pos.distanceTo(p.pos) < 70 && !(lit && d.pos.distanceTo(fire) < 15));
    if (meal) {
      if (this.predGo(p, meal.pos, p.pos.distanceTo(meal.pos) > 12 ? 5 : 1.8, 1.4, dt)) { p.state = 'eat'; p.prey = meal; p.t = 25; }
      return;
    }
    // Prowling: just outside the firelight if the fire burns; right into the camp, nosing at the cave, if it does not.
    const c = lit ? fire : this.world.cavePos.clone().setZ(this.world.cavePos.z + 6);
    const r = lit ? 15.5 : 6;
    const a = p.slot * (TAU / 3) + this.elapsed * (lit ? 0.04 : 0.07);
    let spot = new THREE.Vector3(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r);
    if (lit && p.pos.distanceTo(fire) < 24) {
      // Never across the light: work round its edge toward their place in the ring.
      const now = Math.atan2(p.pos.z - fire.z, p.pos.x - fire.x);
      const diff = ((((a - now + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
      const b = now + Math.max(-0.5, Math.min(0.5, diff));
      spot = new THREE.Vector3(fire.x + Math.cos(b) * r, 0, fire.z + Math.sin(b) * r);
    }
    const d = p.pos.distanceTo(spot);
    // Caught inside the light (a fire just lit beside them): out of it, fast.
    const inLight = lit && p.pos.distanceTo(fire) < 13;
    if (d > 0.8) this.predGo(p, spot, inLight ? 6.5 : d > 20 ? 5 : 1.4, 0.8, dt);
    else this.predFace(p, lit ? fire : this.world.cavePos, 2, dt);
  }

  /** The sabre-tooth's ground, on the far side of the eastern grassland. */
  private catHome(): THREE.Vector3 {
    return new THREE.Vector3(this.world.steppe.x + 14, 0, this.world.steppe.z - 30);
  }

  private catArrives(p: Predator): void {
    const home = this.catHome();
    p.pos.copy(this.ringSpot(home, Math.random() * TAU, 10 + Math.random() * 10));
    p.state = 'roam';
    p.hp = p.maxHp;
    p.dead = 0;
    p.deadT = 0;
    p.target = null;
    p.prey = null;
    // Placed now: the frame it arrives skips the usual position copy, and it would show for a frame where it last was.
    p.rig.root.position.copy(p.pos);
    p.rig.root.visible = true;
  }

  private updateCat(p: Predator, dt: number, night: boolean): void {
    const home = this.catHome();
    const pd = p.pos.distanceTo(this.ppos);
    const safe = this.safeFromPredators();
    // Dusk: back to its den. Driven off: it limps away and does not come back today.
    if ((night || this.daylight() < 0.3) && p.state !== 'flee' && p.state !== 'charge') { p.state = 'flee'; p.target = null; }
    if (p.state === 'flee') {
      p.target ??= this.ringSpot(home, Math.atan2(home.z - this.world.camp.z, home.x - this.world.camp.x), 40);
      if (this.predGo(p, p.target, 6, 2, dt) || (pd > 70 && p.pos.distanceTo(p.target) < 25)) this.predOff(p);
      return;
    }
    if (!this.done.has('cat') && pd < 45 && !safe) {
      this.done.add('cat');
      this.ui.toast('A <b>sabre-tooth cat</b> is stalking the herd. Give it room: it will leave you alone unless you come close.', 'big');
    }
    const prey = p.prey;
    switch (p.state) {
      case 'roam': {
        if (!safe && pd < 15) { this.catStalksYou(p); return; }
        if ((p.huntCd -= dt) <= 0) {
          const d = this.deer.filter((o) => o.alive && !o.held && o.pos.distanceTo(p.pos) < 55)
            .sort((a, b) => a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos))[0];
          if (d) { p.state = 'stalk'; p.prey = d; p.t = 30; return; }
          p.huntCd = 20;
        }
        if (p.wait > 0) { p.wait -= dt; return; } // sitting up, looking over the grass
        if (!p.target || p.pos.distanceTo(home) > 34) p.target = this.ringSpot(home, Math.random() * TAU, Math.random() * 24);
        if (this.predGo(p, p.target, 1.3, 0.8, dt)) { p.target = null; p.wait = 3 + Math.random() * 6; }
        return;
      }
      case 'stalk':
        p.crouch = 1;
        if (prey === 'you') {
          // Low, eyes locked, edging in. Back away and it loses interest; stand there or come closer and it charges.
          if (safe || pd > 21) { p.state = 'roam'; p.prey = null; p.target = null; return; }
          p.snarl = 0.8;
          this.predFace(p, this.ppos, 6, dt);
          if (pd > 9) this.predGo(p, this.ppos, 0.9, 8, dt);
          if ((p.t -= dt) <= 0 || pd < 8) { p.state = 'charge'; p.t = 3; }
          return;
        }
        if (!prey || !prey.alive || prey.held) { p.state = 'roam'; p.prey = null; p.huntCd = 30; return; }
        if (!safe && pd < 12) { this.catStalksYou(p); return; }
        if (this.predGo(p, prey.pos, 2, 13, dt) === true || (p.t -= dt) <= 0) {
          p.state = 'charge';
          p.t = 3.2;
        }
        return;
      case 'charge': {
        const target = prey === 'you' ? this.ppos : prey?.pos;
        if (!target || (prey !== 'you' && (!prey!.alive || prey!.held)) || (prey === 'you' && safe)) { p.state = 'recover'; p.t = 1.5; return; }
        if (prey !== 'you') this.scare(prey!, p.pos);
        p.snarl = 1;
        const d = p.pos.distanceTo(target);
        p.lunge = d < 3 ? 1 - d / 3 : 0;
        if (this.predGo(p, target, 10.5, 1.5, dt)) {
          if (prey === 'you') {
            if (p.cool <= 0) this.predBite(p, 28, 'A sabre-tooth cat mauled you');
            p.state = 'recover';
            p.t = 1.8;
          } else this.catKills(p, prey!);
          return;
        }
        if ((p.t -= dt) <= 0) {
          // Cats sprint, they do not chase: out of breath, it gives up.
          p.state = 'recover';
          p.t = 2.5;
          if (prey !== 'you') { p.prey = null; p.huntCd = 60 + Math.random() * 40; }
        }
        return;
      }
      case 'recover':
        if (prey === 'you') { p.snarl = 0.5; this.predBackOff(p, this.ppos, 1.6, dt); }
        if ((p.t -= dt) <= 0) {
          if (prey === 'you' && !safe && pd < 15) { p.state = 'stalk'; p.t = 1.2; }
          else { p.state = 'roam'; p.prey = null; p.target = null; }
        }
        return;
      case 'eat': {
        const d = prey as Deer;
        if (!d || !d.carcass) { p.state = 'roam'; p.prey = null; return; }
        this.predFace(p, d.pos, 4, dt);
        // It defends its kill.
        if (!safe && pd < 11) { this.catStalksYou(p, 1.5); return; }
        if ((p.t -= dt) <= 0) { this.carcassEaten(d); p.state = 'roam'; p.prey = null; p.huntCd = 90 + Math.random() * 60; }
        return;
      }
    }
  }

  private catStalksYou(p: Predator, t = 3.5): void {
    if (p.state === 'eat' && p.prey && p.prey !== 'you') (p.prey as Deer).held = false;
    p.state = 'stalk';
    p.prey = 'you';
    p.t = t;
    if (this.catWarnT <= 0) {
      this.catWarnT = 45;
      this.ui.toast('The sabre-tooth drops low and fixes its eyes on you. <b>Back away now</b>, or stand your ground with a spear.');
    }
  }

  private catKills(p: Predator, d: Deer): void {
    d.alive = false;
    d.carcass = true;
    d.held = false;
    d.deadT = 0;
    for (const o of this.deer) if (o !== d && o.alive && o.pos.distanceTo(d.pos) < 20) this.scare(o, d.pos);
    p.state = 'eat';
    p.prey = d;
    p.t = 35;
    if (p.pos.distanceTo(this.ppos) < 70) this.ui.toast('The sabre-tooth brings down a deer, and settles over it to feed.');
  }

  /** Picked clean: nothing left to butcher. A spear in it falls out where it lay. */
  private carcassEaten(d: Deer): void {
    d.carcass = false;
    d.deadT = 20;
    if (d.spearIn) {
      d.spearIn = false;
      const obj = M.makeItem('spear');
      obj.children.forEach((c) => (c.position.y -= 0.8));
      obj.rotation.z = 1.3;
      this.outdoor.add(obj);
      this.dropSpear(d.pos.clone(), obj);
    }
  }

  private predBite(p: Predator, dmg: number, cause: string): void {
    p.cool = p.kind === 'cat' ? 2.5 : 1.5;
    this.hurt(dmg, cause);
    for (let i = 0; i < 6; i++) this.spark(this.ppos.clone().setY(this.ppos.y + 1), 0xb0303a, 1);
  }

  /** Your blow or spear lands. Wolves yelp and back off (a hurt one runs); the cat gives way when it is badly hurt. */
  private damagePred(p: Predator, dmg: number): void {
    if (p.state === 'dead' || p.state === 'off') return;
    p.hp -= dmg;
    const away = p.pos.clone().sub(this.ppos).setY(0).normalize();
    p.pos.addScaledVector(away, 0.9);
    for (let i = 0; i < 6; i++) this.spark(p.pos.clone().setY(p.pos.y + 0.7), 0x8a2a20, 1);
    if (p.hp <= 0) { this.killPred(p); return; }
    if (p.kind === 'wolf') {
      p.state = p.hp < p.maxHp * 0.5 ? 'flee' : 'recover';
      p.t = 2.5;
      p.target = null;
      return;
    }
    if (p.hp <= 55) {
      p.state = 'flee';
      p.target = null;
      this.catGone = this.day;
      this.ui.toast('The sabre-tooth snarls, wheels and limps away into the long grass. It will not come back today.');
    } else {
      p.state = 'recover';
      p.prey = 'you';
      p.t = 0.9;
    }
  }

  private killPred(p: Predator): void {
    p.state = 'dead';
    p.deadT = 0;
    p.prey = null;
    const seen = this.npcs.some((n) => n.rig.root.visible && n.pos.distanceTo(p.pos) < 30);
    if (p.kind === 'wolf') {
      for (const o of this.preds) if (o.kind === 'wolf' && o.state !== 'dead' && o.state !== 'off') { o.state = 'flee'; o.target = null; }
      this.ui.toast('The wolf goes down. The rest of the pack scatters into the dark, and does not come back tonight.' + (seen ? ' The tribe saw it.' : ''));
    } else {
      this.catGone = this.day;
      this.ui.toast('<b>The sabre-tooth is dead.</b>' + (seen ? ' The tribe has watched the whole thing, and they will be telling it for years.' : ' Nobody saw it but you.'), 'big');
    }
    if (seen) {
      this.addAwe(p.kind === 'cat' ? 5 : 2);
      if (this.path === 'wanderer') this.trust = Math.min(100, this.trust + (p.kind === 'cat' ? 6 : 3));
    }
  }

  private skinPred(p: Predator): void {
    const n = p.kind === 'cat' ? 2 : 1;
    this.inv.hide += n;
    this.predOff(p);
    for (let i = 0; i < 10; i++) this.spark(p.pos, 0x7a3a2a, 1);
    this.ui.toast(`You skin the ${p.kind === 'cat' ? 'sabre-tooth' : 'wolf'}. <b>(+${n} hide)</b>`);
    this.refreshHeld();
  }

  /* ============================================================ awe, envy, danger */

  /** Awe moves you between the paths: past AWE_GOD they kneel; below AWE_HUMAN a god becomes a person again. */
  private addAwe(d: number): void {
    this.awe = Math.max(0, Math.min(100, this.awe + d));
    if (this.path === 'wanderer' && this.awe >= AWE_GOD) {
      this.path = 'ascendant';
      this.envy = Math.min(100, this.envy + 10);
      this.ui.toast('Something has changed in how they look at you. They kneel when you pass and go quiet when you speak. <b>To them, you are a god now.</b> <i>(The Ascendant\'s path: no Trust needed to teach, but they will lean on you, and not everyone will love you for it.)</i>', 'big');
    } else if (this.path === 'ascendant' && this.awe < AWE_HUMAN) {
      this.path = 'wanderer';
      this.trust = Math.max(this.trust, 30);
      this.ui.toast('They have stopped kneeling. <b>To them you are a person again</b>: strange, clever, but one of them. <i>(The Wanderer\'s path.)</i>', 'big');
    }
  }

  private updateDanger(dt: number): void {
    if (this.mode !== 'play' || this.arrival) return;
    // Wounds close on their own after a while, even for you.
    if ((this.hurtT += dt) > 6 && this.hp < 100 && !this.dead) this.hp = Math.min(100, this.hp + dt * 2.5);
    const vg = document.getElementById('hurt')!;
    vg.style.opacity = String(this.dead ? 0.85 : Math.max(Math.max(0, 1 - this.hurtT / 0.6) * 0.8, (1 - this.hp / 100) * 0.55));
    if (!this.met) return;
    // Being worshipped breeds envy; living as one of them lets it fade.
    if (this.path === 'ascendant') this.envy = Math.min(100, this.envy + dt * (0.03 + this.awe * 0.0006));
    else this.envy = Math.max(0, this.envy - dt * 0.03);
    // The coat keeps drawing stares, and stares turn into stories.
    if (this.dressed === 'coat' && this.awe < 45 && this.npcs.some((n) => n.pos.distanceTo(this.ppos) < 8)) {
      if ((this.coatT += dt) > 20) { this.coatT = 0; this.addAwe(1); }
    }
    this.rivalCd -= dt;
    const r = this.rival;
    if (!r) {
      if (this.envy < ENVY_ATTACK || this.rivalCd > 0 || this.interior || this.dead) return;
      const pool = this.npcs.filter((n) => n.task === 'wander' && n !== this.dialogueNpc && n !== this.lesson?.student && n.role !== 'firekeeper');
      const n = pool.find((o) => o.role === 'none') ?? pool[0];
      if (!n) return;
      this.rival = { n, stage: 'brood', t: 25 + Math.random() * 15, hp: 100, wind: 0 };
      this.ui.toast(this.epoch === 3
        ? `<b>${n.name}</b> has been seen with the priests, who do not like a god that walks around without them. ${n.name} watches you across the square and does not look away.`
        : this.epoch === 2
          ? `<b>${n.name}</b> no longer bows when you pass. "The old stories say the Sky-one left before. Maybe the Sky-one can be made to leave again."`
          : `<b>${n.name}</b> has stopped kneeling. They watch you from the edge of the firelight, turning a sharp stone over and over in their hands.`);
      return;
    }
    const n = r.n;
    if (r.stage === 'brood') {
      if ((r.t -= dt) > 0 || n.task !== 'wander' || this.interior) return;
      r.stage = 'stalk';
      n.task = 'assail';
      n.target = null;
      this.setNpcHeld(n, this.epoch === 1 ? 'stick' : 'copper');
      if (this.dialogueNpc === n) this.closeDialogue();
      this.ui.toast(`<b>${n.name} is coming for you.</b> Fight back (click), run (Shift), or face them and try to talk them down (E).`, 'big');
    } else if (r.stage === 'flee') {
      if ((r.t -= dt) <= 0) {
        n.task = 'wander';
        n.wait = 2;
        this.setNpcHeld(n, this.roleItem(n.role));
        this.rival = null;
      }
    }
  }

  private coatT = 0;

  /** The rival's turn in updateNpc: close in, wind up, swing. */
  private assail(n: Npc, dt: number, go: (t: THREE.Vector3, sp: number, reach: number) => boolean): void {
    const r = this.rival;
    if (!r || r.n !== n) { n.task = 'wander'; return; }
    if (this.interior || this.dead) return; // they wait outside
    const d = n.pos.distanceTo(this.ppos);
    if (d > 50) {
      // Lost you. They will try again some other day.
      r.stage = 'brood';
      r.t = 60;
      n.task = 'wander';
      this.setNpcHeld(n, this.roleItem(n.role));
      this.envy = Math.max(0, this.envy - 10);
      this.ui.toast(`You have lost ${n.name}. For now.`);
      return;
    }
    if (r.wind < 0) { r.wind += dt; return; } // recovering from a swing
    if (d > 1.6 && r.wind === 0) { go(this.ppos, 5.2, 1.5); return; }
    n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 10 * dt);
    r.wind += dt;
    r.swung = false;
    if (r.wind < 0.55) return;
    r.wind = -0.7;
    r.swung = true;
    if (d < 2.1) {
      this.hurt(this.epoch === 1 ? 22 : 28, `${n.name} struck you down with ${this.epoch === 1 ? 'a stone' : 'a copper blade'}`);
      this.spark(this.ppos.clone().setY(this.ppos.y + 1.2), 0xb0303a, 1);
    }
  }

  private strikeRival(dmg: number): void {
    const r = this.rival!;
    const n = r.n;
    r.hp -= dmg;
    r.wind = -0.5;
    r.swung = false;
    n.flinch = 1;
    const away = n.pos.clone().sub(this.ppos).setY(0).normalize();
    n.pos.addScaledVector(away, 1.3);
    for (let i = 0; i < 8; i++) this.spark(n.pos.clone().setY(n.pos.y + 1), 0x9a8466, 1);
    if (r.hp > 0) return;
    // Beaten: they drop the weapon and run, and everyone saw.
    r.stage = 'flee';
    r.t = 10;
    n.task = 'flee';
    n.target = n.pos.clone().addScaledVector(away, 30);
    this.setNpcHeld(n, null);
    this.envy = 20;
    this.rivalCd = 200;
    this.addAwe(4);
    if (this.path === 'wanderer') this.trust = Math.max(0, this.trust - 4);
    this.ui.toast(`${n.name} drops the ${this.epoch === 1 ? 'stone' : 'blade'} and runs. The others saw all of it. They will remember that you could not be killed, and that you did not kill.`, 'big');
  }

  private talkDown(): void {
    const r = this.rival!;
    const n = r.n;
    const chance = Math.max(0.1, Math.min(0.85, 0.25 + this.trust / 160 - this.awe / 300));
    if (Math.random() < chance) {
      r.stage = 'flee';
      r.t = 6;
      n.task = 'wander';
      n.target = null;
      n.wait = 3;
      this.setNpcHeld(n, this.roleItem(n.role));
      this.rival = null;
      this.envy = Math.max(0, this.envy - 35);
      this.rivalCd = 180;
      if (this.path === 'wanderer') this.trust = Math.min(100, this.trust + 6);
      this.ui.toast(`You open your hands and speak low. ${n.name} lowers the ${this.epoch === 1 ? 'stone' : 'blade'}. "${this.epoch === 1 ? 'Sky-one eats. Sky-one never dies. We are afraid.' : 'They say you will rule us forever.'}" They walk away, shaking. <b>(Envy −35)</b>`, 'big');
    } else {
      r.wind = 0.3;
      this.ui.toast(`${n.name} is not listening.`);
    }
  }

  private hurt(dmg: number, cause: string): void {
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.hurtT = 0;
    if (this.dialogueNpc) this.closeDialogue();
    if (this.lesson && this.lesson.stage !== 'demo') this.cancelLesson(true);
    if (this.hp <= 0) this.die(cause);
    else if (this.hp < 40) this.ui.toast('<b>You are badly hurt.</b> You will not age, but you can still die.');
  }

  private die(cause: string): void {
    this.dead = true;
    this.deadT = 0;
    this.crouching = false;
    this.cancelLesson(true);
    this.closeDialogue();
    document.exitPointerLock?.();
    const era = ERAS[this.epoch];
    setTimeout(() => {
      document.getElementById('death-text')!.innerHTML = `${cause}, in ${era.year}.<br><br>You were immortal, not invulnerable. `
        + 'Without you, the valley goes on the way history always went. '
        + `<b>In 2879, the last fortress falls.</b>`;
      this.ui.show('death');
      this.onDeathShown?.();
    }, 2600);
  }

  private deadT = 0;

  private updateDeath(dt: number): void {
    this.deadT += dt;
    const k = smoothstep(0, 0.8, this.deadT);
    this.player.root.rotation.x = -k * Math.PI / 2 * 0.95;
    this.player.root.position.y = this.ppos.y + k * 0.25;
    M.animateHuman(this.player, 0, 0, dt, 0);
    this.camera.position.lerp(this.ppos.clone().add(new THREE.Vector3(1.5, 5 + this.deadT * 0.6, 1.5)), Math.min(1, dt * 1.2));
    this.camera.lookAt(this.ppos);
  }

  /** Death screen: back to the start of this epoch (Epoch I starts over from the gate). */
  retry(): void {
    sessionStorage.setItem('epoch.retry', this.epoch >= 2 ? 'continue' : 'start');
    location.reload();
  }

  /* ============================================================ clothes */

  private setDressed(d: 'coat' | 'hide'): void {
    if (this.dressed === d) return;
    const old = this.player, nu = d === 'coat' ? this.coatRig : this.hideRig;
    nu.root.position.copy(old.root.position);
    nu.root.rotation.copy(old.root.rotation);
    nu.root.visible = old.root.visible;
    old.root.removeFromParent();
    M.setHeld(old, null);
    this.scene.add(nu.root);
    this.player = nu;
    this.dressed = d;
    this.refreshHeld();
  }

  private openPack(): void {
    this.modal = true;
    const coat = this.dressed === 'coat';
    const n = this.lighterCharge;
    const charge = n > 0 ? `${n} of ${LIGHTER_MAX} lights left, and it never recharges` : 'spent';
    const text = 'Inside: a hide wrap the 2879 team stitched to blend in, rations you will never need, and '
      + (this.lighterOn ? `room where the plasma lighter goes (it is on you: ${charge}). ` : `the plasma lighter (${charge}). `)
      + (coat ? 'Your coat shimmers faintly. Nothing in this valley looks like it.' : 'Your coat lies folded at the bottom, still faintly shimmering.')
      + '<br><br>The wrist link is not in here. It is grafted into your forearm, and it is the reason you will not age. It does not come off.'
      + '<br><br><i>Whatever you leave in the pack stays in this valley when the years move on.</i>'
      + (this.met ? '' : '<br><i>First impressions matter. What they see when they first meet you is what they will tell each other.</i>');
    const toHide = (keep: boolean) => () => {
      this.setDressed('hide');
      if (!keep) this.lighterOn = false;
      this.closeDialogue();
      this.ui.toast('The hide is stiff and smells of smoke. From a distance, you could be anyone.'
        + (this.lighterOn ? ' The lighter sits in a fold of the wrap, out of sight.' : ''));
    };
    const opts: { label: string; fn: () => void }[] = [];
    if (coat && this.lighterOn) {
      opts.push({ label: 'Change into the hide wrap and tuck the lighter into it <small>(blend in, but keep it to hand)</small>', fn: toHide(true) });
      opts.push({ label: 'Change into the hide wrap and leave the lighter in the pack <small>(blend in all the way)</small>', fn: toHide(false) });
    } else if (coat) {
      opts.push({ label: 'Change into the hide wrap <small>(blend in: they will see a stranger, not a marvel)</small>', fn: toHide(false) });
    } else {
      opts.push({ label: 'Put the 2879 coat back on <small>(they will stare)</small>', fn: () => { this.setDressed('coat'); this.closeDialogue(); this.ui.toast('The coat catches the light. Nobody here will mistake you for one of them.'); } });
    }
    if (this.lighterOn) {
      opts.push({ label: 'Leave the lighter in the pack <small>(it stays here when you move on)</small>', fn: () => { this.lighterOn = false; this.closeDialogue(); this.ui.toast('You bury the lighter under the rations. Fire, from now on, comes from stones.'); } });
    } else if (!this.lighterOn) {
      opts.push({ label: `Take the lighter <small>(${n > 0 ? `${n} light${n === 1 ? '' : 's'} left` : 'spent'})</small>`, fn: () => { this.lighterOn = true; this.closeDialogue(); this.ui.toast('The lighter is cold and heavy in your hand.'); } });
    }
    opts.push({ label: 'Close the pack', fn: () => this.closeDialogue() });
    this.ui.openDialogue('Your pack from 2879', text, opts);
  }

  /* ============================================================ compass */

  private updateCompass(): void {
    const el = document.getElementById('compass')!;
    if (this.mode !== 'play' || this.interior || this.arrival) { el.style.display = 'none'; return; }
    el.style.display = '';
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    const marks: [string, number, number, boolean][] = [
      ['N', 0, -1e4, true], ['E', 1e4, 0, true], ['S', 0, 1e4, true], ['W', -1e4, 0, true],
      ['Camp', this.world.firePos.x, this.world.firePos.z, false],
      ['Meadow', this.world.meadow.x, this.world.meadow.z, false],
      ['Grassland', this.world.steppe.x, this.world.steppe.z, false],
      ['Lake', this.world.lake.x, this.world.lake.z, false],
      ['Flint', this.world.flintArea.x, this.world.flintArea.z, false],
    ];
    if (this.pack && this.epoch === 1) marks.push(['Pack', this.pack.pos.x, this.pack.pos.z, false]);
    // Cardinals first, then places nearest first; a place that would overlap one already shown is dropped.
    const shown: { pos: number; html: string; card: boolean }[] = [];
    const items = marks.map(([label, x, z, card]) => {
      const dx = x - this.ppos.x, dz = z - this.ppos.z;
      return { label, card, d: Math.hypot(dx, dz), a: Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz) };
    }).sort((a, b) => (a.card === b.card ? a.d - b.d : a.card ? -1 : 1));
    for (const it of items) {
      if ((!it.card && it.d < 25) || Math.abs(it.a) > 1.4) continue;
      const pos = 50 + (it.a / 1.4) * 50;
      if (!it.card && shown.some((o) => Math.abs(o.pos - pos) < (o.card ? 5 : 13))) continue;
      shown.push({ pos, card: it.card, html: `<span class="${it.card ? 'card' : ''}" style="left:${pos}%">${it.label}${it.card ? '' : `<small>${Math.round(it.d)}m</small>`}</span>` });
    }
    const g = this.goal();
    if (g) {
      const dx = g.pos.x - this.ppos.x, dz = g.pos.z - this.ppos.z, d = Math.hypot(dx, dz);
      const a = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz);
      if (d > 4) {
        const behind = Math.abs(a) > 1.4;
        const pos = behind ? (a > 0 ? 95 : 5) : 50 + (a / 1.4) * 50;
        const label = behind ? (a > 0 ? `${g.label} ▸` : `◂ ${g.label}`) : `◆ ${g.label}`;
        shown.push({ pos, card: false, html: `<span class="goal" style="left:${pos}%">${label}<small>${Math.round(d)}m</small></span>` });
      }
    }
    const html = shown.map((o) => o.html).join('');
    if (this.compassHtml !== html) { el.innerHTML = html; this.compassHtml = html; }
  }

  /** Where the current step of the mission happens, for the compass (nothing for steps done anywhere, like crafting). */
  private goal(): { label: string; pos: THREE.Vector3 } | null {
    const w = this.world, i = this.inv;
    const L = this.lesson;
    if (L) return { label: L.student.name, pos: L.student.pos };
    if (this.feasted) return { label: 'Cave', pos: w.cavePos };
    const cur = this.objectives().find((o) => !o.done);
    if (!cur) return null;
    const near = (k: string, fallback: THREE.Vector3) => {
      let best: THREE.Vector3 | null = null, bd = 1e9;
      for (const p of w.pickups) {
        if (!p.active || p.kind !== k) continue;
        const d = p.pos.distanceTo(this.ppos);
        if (d < bd) { bd = d; best = p.pos; }
      }
      return best ?? fallback;
    };
    const fire = { label: 'Fire', pos: w.firePos }, camp = { label: 'Camp', pos: w.firePos };
    switch (cur.id) {
      case 'meet': {
        if (this.epoch > 1) return { label: this.epoch === 2 ? 'Village' : 'Town', pos: w.firePos };
        const seen = this.npcs.filter((n) => n.rig.root.visible && !n.inside)
          .sort((a, b) => a.pos.distanceTo(this.ppos) - b.pos.distanceTo(this.ppos))[0];
        return { label: 'Tribe', pos: seen && seen.pos.distanceTo(w.cavePos) < 40 ? seen.pos : w.cavePos };
      }
      case 'gather': {
        const lighter = this.lighterOn && this.lighterCharge > 0;
        if (i.stick < 3) return { label: 'Sticks', pos: near('stick', w.camp) };
        if (i.grass < 1) return { label: 'Dry grass', pos: near('grass', w.meadow) };
        if (i.flint < 1 && !lighter) return { label: 'Flint', pos: near('flint', w.flintArea) };
        return fire;
      }
      case 'build': case 'light': case 'feast': case 'bake': return fire;
      case 'cook': return i.raw > 0 ? fire : { label: 'Deer', pos: w.meadow };
      case 'hunt': return { label: 'Deer', pos: w.meadow };
      case 'teach': case 'hunter': case 'allfire': case 'hunters': case 'hides': case 'shelter': case 'farmer': case 'baker': case 'scribe':
        return camp;
      case 'plant': return { label: 'Meadow', pos: w.meadow };
      case 'harvest': {
        const ripe = this.fields.find((f) => f.sown && f.growth >= 1);
        return { label: 'Field', pos: ripe ? ripe.pos : w.meadow };
      }
      case 'write': case 'count': return this.store ? { label: 'Storehouse', pos: this.store.door } : camp;
      case 'smith': return i.ore > 0 && this.kiln ? { label: 'Kiln', pos: this.kiln.pos } : { label: 'Copper ore', pos: w.oreArea };
      case 'potter': return i.clay > 0 ? camp : { label: 'Clay', pos: near('clay', w.flintArea) };
      default: return null;
    }
  }

  private compassHtml = '';

  /* ============================================================ particles */

  /** Every spark, dust mote and drip shares one instanced mesh: one draw call however many are flying. */
  private sparkMesh: THREE.InstancedMesh | null = null;
  private static readonly MAX_SPARKS = 1500;

  private spark(at: THREE.Vector3, color: number, kind: 0 | 1 | 2 | 3): void {
    if (!this.sparkMesh) {
      const m = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), new THREE.MeshBasicMaterial(), Game.MAX_SPARKS);
      m.count = 0;
      m.frustumCulled = false; // instances fly anywhere; the box is tiny to draw
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(Game.MAX_SPARKS * 3), 3);
      this.scene.add(m);
      this.sparkMesh = m;
    }
    if (this.particles.length >= Game.MAX_SPARKS) return;
    const pos = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.4 + (kind === 3 ? 6 : 0), (Math.random() - 0.5) * 0.6));
    const v = kind === 0
      ? new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 0.5)
      : kind === 3
        ? new THREE.Vector3((Math.random() - 0.5) * 1, -9 - Math.random() * 4, (Math.random() - 0.5) * 1)
        : new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4);
    const life = kind === 0 ? 1.2 + Math.random() : 0.6 + Math.random() * 0.5;
    this.particles.push({ pos, v, life, max: life, color: new THREE.Color(color) });
  }

  private updateParticles(dt: number): void {
    const m = this.sparkMesh;
    if (!m) return;
    const mx = new THREE.Matrix4(), one = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    let n = 0;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) { this.particles[i] = this.particles[this.particles.length - 1]; this.particles.pop(); continue; }
      p.pos.addScaledVector(p.v, dt);
      p.v.y -= dt * 1.5;
      // They shrink as they die (a shared material can't fade each one on its own).
      const k = p.life / p.max;
      m.setMatrixAt(n, mx.compose(p.pos, one, sc.setScalar(0.25 + 0.75 * k)));
      m.setColorAt(n, p.color);
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}
