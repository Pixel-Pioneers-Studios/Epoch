import * as THREE from 'three';
import { num, say } from './lang';
import { World, Pickup } from './world';
import type { Mood } from './face';
import * as M from './models';
import type { Route } from './routes';
import { ERAS, eraTitle, isLater, nextEra, type EpochNo, type LaterEpoch } from './epochs';
import { seaside, reachedOnFoot, here, LAND_OF, PLACES, JOURNEY, type PlaceId } from './place';
import { Foes, hard, type FoeKind } from './foes';
import { Finds } from './finds';
import { Favors } from './favors';
import { Doctor } from './doctor';
import { SovereignTalk } from './sovereigntalk';
import { SovereignTest } from './sovereigntest';
import { Selfish, cold } from './selfish';
import { Beasts, type Work } from './beasts';
import { stageFinale, type Cue, type Finale } from './finale';
import { BAY, heightAt, smoothstep, mulberry32, inLake, WATER_Y, FLINT_AREA, compass, compassWords, ARRIVAL as ARRIVAL_XZ, PASS, passAt, passPoint, type PassSpot } from './noise';
import { UI, DialogueOption } from './ui';
export type { DialogueOption } from './ui';
import { Input } from './input';
import { settings, onSettings, Settings } from './settings';
import { writeSlot, SlotId } from './saves';
import { Grass } from './grass';
import { Birds } from './birds';
import { Breath } from './breath';
import { SovereignForm } from './sovereignform';
import { SovereignMech } from './sovereignmech';
import { Sound, Surface } from './sound';
import { glacial, yearAt, ICE_SKIP } from './climate';
import { snowLine, Snowfall } from './snow';
import { Rain } from './rain';
import { Days } from './days';
import { Tutor } from './tutor';
import {
  BLOW_T, DRAWN, LANDS, HEAVY_HOLD, HEAVY_SLOW, DODGE_T, Jolt, dodgePose, dodgeSafe, dodgeSpeed, slide, type Dodge,
  ARMS, MISSILES, PARRY_REST, PARRY_T, SHAFT, DRAW_MIN, drawn, throwForce, type Arm, type ArmName, type MissileName,
} from './fight';
import { air } from './air';
import { Sky, skyU } from './sky';
import { lakeLight } from './water';
import { greet5 } from './arrive5';
import type { Crossing, Jetty } from './crossing';
import * as Sea from './crossing';
import { Post } from './post';
import { TalkCam, Shot } from './talk';
import { TRIBE_LINES } from './tribelines';
import { Signs1 } from './sovereign1';
import { CARRIED, Signs2 } from './sovereign2';
import { Chase3 } from './sovereign3';
import { Siege, TRIBE4, TRUST_FORGE, TRUST_SHIELD, MAX_SOLDIERS, MIN_SOLDIERS, line4, objectives4, legacy4 } from './epoch4';
import { MADE, TRUST_SIGNS, MIGHT_COMMAND, HOUSE, REF } from './city4';
import { City5, TRIBE5, TRADES5, line5, objectives5, legacy5, SHIP, WAR, type Save5 } from './epoch5';
import { Sovereign, type SovereignRecord } from './sovereign';
import { Spots, hearthRing, type Spot } from './spots';
import { quality } from './quality';
import { Interior, InteriorKind, Painting, buildCave, buildHall, buildHut, disposeInterior, animateInterior, clampInterior, INTERIOR_ORIGIN } from './interiors';

import { Powers } from './powers';
import { DIV, ROUTE_NAME, divFromSave, newDiv, raise, lower, route as routeOf, setDiv, tick as tickDiv, type DivState, type Route as DivRoute, type Use } from './divergence';
/** Old saves only: the two paths the route replaced (see src/divergence.ts). */
export type Path = 'wanderer' | 'ascendant';
export type Role = 'none' | 'firekeeper' | 'hunter' | 'hideworker' | 'builder' | 'farmer' | 'baker' | 'potter' | 'scribe' | 'smith' | 'wheelwright' | 'ironsmith' | 'soldier' | 'physician' | 'teacher';
type Task = 'wander' | 'tend' | 'relight' | 'hunt' | 'feast' | 'watch' | 'practice' | 'farm' | 'assail' | 'flee' | 'shelter' | 'startle' | 'guard' | 'approach'
  | 'battle' | 'down' | 'recover' | 'errand' | 'prey' | 'defend' | 'ill';
// 'defend': a hunter standing with you against raiders (foes.ts)
export type Skill = 'fire' | 'spear' | 'hide' | 'shelter' | 'sow' | 'grind' | 'pottery' | 'write' | 'smelt' | 'wheel' | 'forge' | 'shield' | 'signs' | 'heal' | 'school';
export type Inv = {
  /** Pots of healing salve. */
  salve: number;
  stick: number; grass: number; flint: number; spear: number; raw: number; cooked: number; hide: number;
  grain: number; clay: number; digstick: number; bread: number;
  stylus: number; tablet: number; ore: number; copper: number;
  bogiron: number; iron: number; club: number;
};
const EMPTY_INV: Inv = {
  stick: 0, grass: 0, flint: 0, spear: 0, raw: 0, cooked: 0, hide: 0, grain: 0, clay: 0, digstick: 0, bread: 0,
  stylus: 0, tablet: 0, ore: 0, copper: 0, bogiron: 0, iron: 0, salve: 0, club: 0,
};

export interface Interaction {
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

/** Offer an interaction at distance `d`, in reach under `max`: the nearest wins. */
export type Cand = (d: number, max: number, make: () => Interaction, id?: string) => void;

const TAU = Math.PI * 2;
/** Chance that belongs to a place: a building rebuilt at (x, z) comes out looking the way it did. */
const rngAt = (x: number, z: number) => mulberry32(Math.round(x * 1000) * 73856093 ^ Math.round(z * 1000) * 19349663);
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
const BLOOD = 0x4a0d0b;
/** A wolf takes two quick thrusts of a spear, or one heavy one. */
const WOLF_HP = 80;
/** Hurt this badly, it limps off and is out of it for the night. */
const WOLF_BEATEN = 25;
/** This share of them dead or driven off, and the rest lose heart. */
const PACK_BREAKS = 0.5;
/** How long one crouches and snarls before it springs: your warning, seconds. */
const WOLF_WIND = 0.6;
const WOLF_BITE = 18;
/** The black wolf's first springs at you on the slope (Days.lesson): a longer crouch, a longer breath between, a shallower bite. */
const LESSON_WIND = 1.1, LESSON_BITE = 11, LESSON_FLOOR = 30;
/** How often it leaps back from a blow it can see coming. */
const WOLF_WARY = 0.75;

const CAM_DIST = 4.4;          // outdoors, before scroll zoom
const CAM_DIST_IN = 3.2;       // indoors
const CAM_SHOULDER = 0.9;      // sideways offset over the right shoulder
const CAM_EYE_Y = 1.75;        // pivot height above the feet
const CAM_FOV = 55;            // play view; the orbit shots keep 40
const CAM_SENS = 0.0024;
const PITCH_MIN = -0.35, PITCH_MAX = 1.05;
/** "c. 9,300 BCE", "c. 370 BCE", "48 BCE": no closer than anybody could know. */
const roundYear = (y: number): string => { const r = y < 1000 ? 10 : 100; return y < 50 ? `${Math.round(y)} BCE` : `c. ${num(Math.round(y / r) * r)} BCE`; };
const SKIP_LEN = 19; // seconds the time skip lasts (Epoch I's, with its ice ages, runs to the end of ICE_SKIP)
const COLD_SKY = new THREE.Color(0xc4d0d8);

/** The colours of the air at one time of day (linear light, not screen colours). */
interface Air { zenith: THREE.Color; horizon: THREE.Color; haze: THREE.Color; glow: THREE.Color; lit: THREE.Color; dark: THREE.Color; ambient: THREE.Color; bounce: THREE.Color; sun: THREE.Color }
const rgb = (r: number, g: number, b: number) => new THREE.Color(r, g, b);
const DAY_AIR: Air = {
  zenith: rgb(0.075, 0.2, 0.5), horizon: rgb(0.3, 0.5, 0.74), haze: rgb(0.46, 0.6, 0.74), glow: rgb(0.5, 0.42, 0.3),
  lit: rgb(1.25, 1.22, 1.18), dark: rgb(0.42, 0.5, 0.62), ambient: rgb(0.78, 0.93, 1.15), bounce: rgb(0.46, 0.4, 0.27), sun: rgb(1, 0.91, 0.76),
};
const GOLD_AIR: Air = {
  zenith: rgb(0.06, 0.11, 0.27), horizon: rgb(0.34, 0.25, 0.28), haze: rgb(0.24, 0.165, 0.165), glow: rgb(1.15, 0.4, 0.085),
  lit: rgb(1.3, 0.72, 0.42), dark: rgb(0.25, 0.22, 0.3), ambient: rgb(0.62, 0.62, 0.78), bounce: rgb(0.36, 0.26, 0.18), sun: rgb(1, 0.56, 0.25),
};
const NIGHT_AIR: Air = {
  zenith: rgb(0.005, 0.011, 0.028), horizon: rgb(0.014, 0.027, 0.055), haze: rgb(0.02, 0.034, 0.06), glow: rgb(0.035, 0.05, 0.08),
  lit: rgb(0.06, 0.08, 0.125), dark: rgb(0.01, 0.015, 0.028), ambient: rgb(0.2, 0.3, 0.5), bounce: rgb(0.07, 0.09, 0.13), sun: rgb(0.5, 0.68, 1),
};
const MOON_DIR = new THREE.Vector3(-0.5, 0.62, -0.62).normalize();
/** Half the width of the ground the sun's shadow map covers, in metres. */
const SHADOW_R = 44;
const _haze = new THREE.Color(), _cold = new THREE.Color(), _right = new THREE.Vector3(), _up = new THREE.Vector3();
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
/** Envy at which someone decides you have to go. */
const ENVY_ATTACK = 60;
const GRAVITY = 22;
const JUMP_V = 7.2;
/** How close you and somebody else can stand, centre to centre, metres. */
const BODY = 0.6;
const SPEAR_GRAVITY = MISSILES.spear.fall;
const UP = new THREE.Vector3(0, 1, 0);
/** Where the time gate drops you in Epoch I. */
const _lbl = new THREE.Vector3();
/** How near `q` the line from `a` to `b` passes. */
const segDist = (a: THREE.Vector3, b: THREE.Vector3, q: THREE.Vector3): number => {
  const ab = b.clone().sub(a), t = Math.max(0, Math.min(1, q.clone().sub(a).dot(ab) / Math.max(1e-6, ab.lengthSq())));
  return a.clone().addScaledVector(ab, t).distanceTo(q);
};
const ARRIVAL = new THREE.Vector3(ARRIVAL_XZ.x, 0, ARRIVAL_XZ.z);
export const ROLE_NAME: Record<Role, string> = {
  none: '', firekeeper: 'Firekeeper', hunter: 'Hunter', hideworker: 'Hide-worker', builder: 'Builder',
  farmer: 'Farmer', baker: 'Baker', potter: 'Potter', scribe: 'Scribe', smith: 'Smith', wheelwright: 'Wheelwright',
  ironsmith: 'Ironsmith', soldier: 'Soldier', physician: 'Physician', teacher: 'Teacher',
};
const ROLE_ICON: Record<Role, string> = {
  none: '', firekeeper: '🔥 ', hunter: '🗡 ', hideworker: '🧵 ', builder: '🛖 ', farmer: '🌾 ', baker: '🍞 ', potter: '🏺 ',
  scribe: '📜 ', smith: '⚒ ', wheelwright: '☸ ', ironsmith: '🔨 ', soldier: '🛡 ', physician: '⚕ ', teacher: '📖 ',
};

/** The job each lesson gives (signs and fire change no one's job). */
export const SKILL_ROLE: Partial<Record<Skill, Role>> = {
  spear: 'hunter', hide: 'hideworker', shelter: 'builder', sow: 'farmer', grind: 'baker', pottery: 'potter', write: 'scribe',
  smelt: 'smith', wheel: 'wheelwright', forge: 'ironsmith', shield: 'soldier', heal: 'physician', school: 'teacher',
};

/** What a save remembers: enough to rebuild the valley at the start of an epoch. */
export interface SaveData {
  epoch: EpochNo;
  /** Old saves only; the route is read from `div` (src/divergence.ts). */
  path?: Path;
  div?: DivState;
  awe?: number;
  dressed?: 'coat' | 'hide';
  /** Lights left in the 2879 lighter you carry into this epoch (0: spent, or left behind in the pack). */
  lighter?: number;
  /** The 2879 kit (med patches, stun bolt, cutter, src/powers.ts) is on you. Missing in saves from before it: on, past Epoch I. */
  kit?: boolean;
  divergence: number;
  dependence: number;
  progress: number[];
  /** Roles held at the end of the previous epoch. */
  roles: string[];
  /** Which land it is in (src/place.ts). Saves from before people moved on have none: the valley. */
  place?: PlaceId;
  might?: number;
  edge?: number;
  playTime?: number;
  /** Everything standing, in the order it went up. Saves from before this was kept have none: their town is laid out afresh. */
  layout?: Built[];
  /** Epoch V: how the raid and the drought of the epoch before turned out, which its city still shows. */
  past4?: Past4;
  /** What Sovereign has learned about you (src/sovereign.ts). Saves from before him have none: an empty record. */
  sovereign?: SovereignRecord;
}
export interface Past4 { letters: number; well: number; refugees: number; fired: boolean; lineLost: boolean; might: number }
/**
 * One thing put up in the valley, and where: enough to put the same one up again (see Game.rebuild). `epoch` is the one
 * it went up in, its closing timelapse included.
 */
export interface Built {
  k: 'hut' | 'house' | 'brick' | 'field' | 'fallow' | 'hearth' | 'rack' | 'granary' | 'furnace' | 'cart' | 'quern' | 'pot' | 'villager'
    | 'palisade' | 'roads' | 'wall' | 'monument' | 'store' | 'kiln' | 'breach' | 'bloomery' | 'tablets' | 'well' | 'made';
  epoch: EpochNo; x: number; z: number;
  /** Footprint and model scale, for what comes in sizes. */
  r?: number; s?: number;
  /** A monument: a temple to you, not a house of tablets. */
  asc?: boolean;
  /** `made`: which building (MADE in city4.ts). */
  m?: keyof typeof MADE;
}
/** Placed by an epoch's own setup, which looks them up with Game.recall. */
const BY_SETUP: Built['k'][] = ['store', 'kiln', 'breach', 'bloomery', 'tablets', 'well'];
export const SAVE_KEY = 'epoch.save';
/** Sovereign's record across a death in Epoch I, which has no checkpoint (Game.retry, main.ts). */
export const RETRY_RECORD = 'epoch.retry.sovereign';
/** How many times the 2879 lighter can be used, ever. */
const LIGHTER_MAX = 5;

/** A full save: everything needed to put you back mid-epoch (see Game.snapshot / Game.loadSnapshot). */
export interface Snapshot {
  v: 2;
  savedAt: number;
  playTime: number;
  epoch: EpochNo;
  /** Old saves only: the route is in base.div. */
  path?: Path;
  /** The start-of-epoch checkpoint that rebuilds the valley before the rest is laid over it (Epochs II and III). */
  base: SaveData;
  player: { x: number; z: number; face: number; pitch: number; hp: number; dressed: 'coat' | 'hide' };
  day: number;
  phase: number;
  stats: Record<string, number>;
  flags: Record<string, boolean>;
  inv: Inv;
  done: string[];
  npcs: { role: string; knowsFire: boolean; cloaked: boolean; talked: boolean; hp: number; x: number; z: number; drilled?: Npc['drilled'] }[];
  huts: [number, number][];
  fields: { x: number; z: number; growth: number; sown: boolean }[];
  pots: number;
  carts: number;
  pack: [number, number] | null;
  bitten?: number;
  /** Epoch V, all of it (epoch5.ts). */
  city5?: Save5;
  /** What saves.ts had to mend in the file when it was read (never written). */
  torn?: string[];
}
/** Numbers a Snapshot keeps by name. */
const SNAP_STATS = ['trust', 'awe', 'envy', 'dependence', 'food', 'campHides', 'fuel', 'granary', 'archive', 'stolen', 'rivalCd', 'lighterCharge', 'ironheads', 'lootLost',
  'might', 'edge', 'house', 'well', 'refugees', 'letters', 'command'] as const;
const SNAP_FLAGS = ['met', 'seen', 'contacted', 'meatDelivered', 'cooked', 'feasted', 'hunted', 'fireBuilt', 'fireLit', 'everLit',
  'planted', 'harvested', 'baked', 'wrote', 'recorded', 'smelted', 'lighterOn', 'kitOn', 'bloomBuilt', 'bloomed', 'armed', 'raided', 'fired', 'lineLost', 'litNight', 'fireSat'] as const;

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
      { cue: '%n shrugs. A skin is stiff by morning, stinks by the third day and is thrown out by the fifth. That is what skins do. %n scrapes the fur side.', hint: 'Show them: scrape the <b>inside</b>, where the fat is.', ok: 'Long clean strokes. The fat peels away.', miss: '%n gouges a hole in the hide.' },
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
  forge: {
    name: 'making iron', trust: TRUST_FORGE, needs: { bogiron: 2, stick: 2 }, needText: '2 bog ore (marsh by the shore, SW) + 2 sticks',
    demo: 'Demonstrate: layer ore and charcoal in the bloomery and work the bellows', demoHold: 3.5,
    steps: [
      { cue: '%n pumps the bellows in quick little puffs and waits for the metal to run out.', hint: 'Tell them: <b>it never melts</b>. Long, steady breaths, all day.', ok: 'The shaft settles into a low roar, and stays there.', miss: 'The fire flares, then sulks. The ore has not changed at all.' },
      { cue: 'A spongy lump glows in the arch. %n turns away, disgusted: ruined.', hint: 'Show them: <b>that lump is the iron</b>. Drag it out hot.', ok: '%n hooks the bloom out onto the stone. It spits slag like a wet log.', miss: '%n shovels it onto the slag heap. You shovel it back.' },
      { cue: '%n taps the bloom once, politely. It crumbles at the edge.', hint: 'Show them: <b>fold it and beat the dirt out</b>, while it is hot.', ok: 'Fold, strike, fold, strike. The lump turns into a bar, grey and stubborn.', miss: 'It has gone cold. The hammer just bounces.' },
    ],
  },
  shield: {
    name: 'the shield wall', trust: TRUST_SHIELD, needs: { stick: 2 }, needText: '2 sticks for the spear shafts',
    demo: 'Demonstrate: set your shield, thrust past the rim, step back into place', demoHold: 3.2,
    steps: [
      { cue: '%n holds the shield out to one side and leads with their face.', hint: 'Show them: <b>shield up, chin behind the rim</b>.', ok: 'All you can see of %n is two eyes and a spear point.', miss: 'You tap %n on the forehead with a stick. They take the point.' },
      { cue: '%n charges off after an enemy who isn\'t there.', hint: 'Tell them: <b>never leave the line</b>. Your shield covers the one beside you.', ok: '%n stops, looks at the empty place they left, and steps back into it.', miss: '%n turns round, alone in the middle of the square.' },
      { cue: '%n thrusts and leaves the spear hanging out there.', hint: 'Show them: <b>out and back</b>, quick as a snake.', ok: 'Out, back, and the shield never moved.', miss: 'You catch the shaft and pull. %n comes with it.' },
    ],
  },
  signs: {
    name: 'a script of twenty-two signs', trust: TRUST_SIGNS, needs: { clay: 1 }, needText: '1 clay',
    demo: 'Demonstrate: write a name with one sign for each sound', demoHold: 3,
    steps: [
      { cue: '%n draws an ox, a house, and a man with a stick, and asks which one means "Abdi".', hint: 'Show them: a sign is <b>a sound</b>, not a thing.', ok: '%n covers the ox with a thumb, and says only the first sound of it. Then says it again.', miss: '%n adds a second, smaller ox.' },
      { cue: '%n has filled the tablet and is asking for the other five hundred signs.', hint: 'Tell them: <b>twenty-two</b>. There are no others.', ok: '%n counts them, turns the tablet over to look for the rest, and sits down.', miss: '%n invents a twenty-third, for "king".' },
      { cue: '%n stares at four marks in a row. Twelve years of training say it is nonsense.', hint: 'Tell them: <b>say them aloud</b>, one after another, faster.', ok: '"Mmm. Ill. Kah." A pause. "<i>Milka.</i> It says <i>Milka!</i>"', miss: '%n reads it backwards, and it means something rude.' },
    ],
  },
  heal: {
    name: 'nursing the sick', trust: 35, needs: { stick: 2, clay: 1 }, needText: '2 sticks for the fire + 1 clay for a clean jar',
    demo: 'Demonstrate: boil the water, scrub your hands, and only then touch the sick', demoHold: 3.5,
    steps: [
      { cue: '%n holds a cup of well water up to the sun. "It is clear. What is there to boil?"', hint: 'Show them: <b>two jars, one boiled</b>, and what grows in the other by morning.', ok: '%n looks at the green skin on one jar, and at the other, and puts the cup down very carefully.', miss: '%n drinks it, to make the point.' },
      { cue: '%n goes from one bed straight to the next, wiping their hands on their tunic.', hint: 'Tell them: <b>wash, every time</b>, between one and the next.', ok: 'Ash, water, up to the elbow. %n does it again without being told.', miss: '%n rinses two fingers.' },
      { cue: '%n folds up the blanket of someone who died, to give to someone who is cold.', hint: 'Tell them: <b>burn the bedding</b>, and keep the sick apart from the well.', ok: '%n stands and watches it burn. It was a good blanket. They do not look away.', miss: '%n shakes it out of the window, over the street.' },
    ],
  },
  school: {
    name: 'keeping a school', trust: 40, needs: { clay: 1 }, needText: '1 clay for a tablet to write on',
    demo: 'Demonstrate: ask a question, and wait for the answer', demoHold: 3,
    steps: [
      { cue: '%n recites two hundred lines at the children without a breath.', hint: 'Show them: <b>ask</b>, and then wait.', ok: 'A long silence. Then the smallest one puts a hand up.', miss: '%n asks, and answers, and asks.' },
      { cue: 'A child gets it wrong. %n opens their mouth to say so.', hint: 'Tell them: ask <b>how they got there</b>.', ok: 'The child gets halfway through explaining, stops, and laughs. "Oh."', miss: 'The child does not put a hand up again.' },
      { cue: 'A child asks %n something %n does not know.', hint: 'Tell them: <b>say so</b>, and find out together.', ok: '"I do not know," says %n. The whole class leans in.', miss: '%n makes something up. It involves a swan.' },
    ],
  },
};

/** What teaching (and practising) each skill looks like. */
const SKILL_ACT: Record<Skill, M.Act> = {
  fire: 'flint', spear: 'strike', hide: 'scrape', shelter: 'build', sow: 'sow',
  grind: 'grind', pottery: 'mold', write: 'write', smelt: 'pump', wheel: 'hammer', forge: 'pump', shield: 'drill', signs: 'write', heal: 'cook', school: 'orate',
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

/** The word for the people around you: "the tribe" in Epoch I, "the people" after it. `poss`: "the tribe's"; `cap`: capitalised. */
function folk(epoch: number, poss = false, cap = false): string {
  const w = epoch === 1 ? 'the tribe' : 'the people';
  const s = poss ? (epoch === 1 ? "the tribe's" : "the people's") : w;
  return cap ? s[0].toUpperCase() + s.slice(1) : s;
}

function lerpAngle(a: number, b: number, t: number): number {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return a + d * Math.min(1, t);
}

/** Somewhere to be and something to do there for a while, then back to their own business (Epoch IV's crowd scenes). */
const _via = new THREE.Vector3(), _step = new THREE.Vector3(), _finaleLook = new THREE.Vector3();
export interface Errand {
  to: THREE.Vector3; look: THREE.Vector3;
  /** Seconds to stay once there. */
  t: number;
  act?: M.Act; run?: boolean; fear?: number; kneel?: number; squat?: number;
  /** When they are done, before they go back to their own business. */
  then?: () => void;
  /** Held while they are at it. */
  carry?: M.ItemKind;
  /** The way there through the streets, where there are any. */
  route?: Route;
}

export class Npc {
  errand: Errand | null = null;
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
  /** What is left of a blow that knocked them back. */
  readonly shove = new THREE.Vector3();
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
  /** Seconds left of squeezing straight through what they were wedged against. */
  slip = 0;
  /** Held reaction postures (see M.Pose), eased toward what the task wants each frame. */
  fear = 0;
  talk = 0;
  kneel = 0;
  squat = 0;
  sit = 0;
  warm = 0;
  /** The place they hold by the fire, or are walking to (spots.ts). */
  seat: Spot | null = null;
  /** A turn of the head from their seat: at something (a howl), or at you when null; after `delay`, for `t` seconds. */
  glance: { at: THREE.Vector3 | null; delay: number; t: number } | null = null;
  /** Whether they have already seen you come in to the fire from their seat. */
  sawYouCome = false;
  /** 0..1: flat on their back (days.ts). */
  lie = 0;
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
  /** What they last said to you (Game.line: not the same twice running). */
  lastLine = '';
  /** Soldiers: courage left in this fight, and how they were taught (a lesson without a miss, a lesson, or the wrist link). */
  nerve = 100;
  drilled: 'clean' | 'hand' | 'link' | null = null;
  /** Held behind a raised shield (see M.Pose.guard). */
  guard = 0;
  constructor(public name: string, public rig: M.HumanRig, public pos: THREE.Vector3, public label: HTMLDivElement) {}
}

export type PredState = 'off' | 'roam' | 'stalk' | 'charge' | 'recover' | 'eat' | 'flee' | 'dead';

/** Wolves come down from the hills in a pack at night; a sabre-tooth cat hunts the eastern grassland by day. */
export class Predator {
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
  /** Wolves: it is this one's turn to attack; how long it has been crouched to spring; seconds it is off balance, standing still. */
  turn = false;
  turnT = 0;
  wind = 0;
  /** This spring is one of the black wolf's first at you (Days.lesson). */
  gentle = false;
  open = 0;
  /** Leaping back out of the way of your blow, seconds left; and whether it has made up its mind about this one. */
  hop = 0;
  wary = false;
  /** This spring has already gone by you. */
  missed = false;
  /** Dead or driven off tonight. */
  beaten = false;
  /** Seconds it has stood looking back at you. */
  stare = 0;
  /** Set by predGo each frame it moves. */
  moving = false;
  speed = 0;
  /** Walking round something: where it last stood and how far it meant to get, how long it has been held up, which way round. */
  readonly was = new THREE.Vector3();
  step = 0;
  /** What is left of a blow that knocked it back. */
  readonly shove = new THREE.Vector3();
  stuck = 0;
  roundT = 0;
  side = 1;
  readonly maxHp: number;
  constructor(public kind: M.PredatorKind, public rig: M.PredatorRig, public pos: THREE.Vector3) {
    this.maxHp = this.hp = kind === 'cat' ? 110 : WOLF_HP;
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

/** Anyone the conversation camera can be on. */
export interface Speaker { pos: THREE.Vector3; rig: M.HumanRig }
interface Field { rig: M.FieldRig; pos: THREE.Vector3; growth: number; sown: boolean }
interface FarmJob { kind: 'harvest' | 'sow' | 'new'; pos: THREE.Vector3; field?: Field }

export interface Villager { /** 0..1: flat on their back. */ lie?: number; /** Seconds shut in with somewhere to be, and metres left of squeezing straight out of it. */ wedged?: number; slip?: number; rig: M.HumanRig; pos: THREE.Vector3; home: THREE.Vector3; target: THREE.Vector3 | null; wait: number; walkT: number; face: number; hide?: THREE.Vector3; /** Minding the animals (beasts.ts): where to be, and what to do there. */ work?: Work;
  /** Somewhere to be and how to be there, in an epoch's ending (finale.ts), and how far into that pose they are. */ cue?: Cue; pose?: { kneel: number; squat: number; fear: number; act: number }; /** 0..1, eased: standing to walking. */ stride?: number; /** 0..1: pulling a cart (arrive5.ts). */ haul?: number; hauling?: number; /** Whether they are getting anywhere: looked at every second. */ t?: number; was?: THREE.Vector3; stuck?: number }
interface Hut { obj: THREE.Group; pos: THREE.Vector3; door: THREE.Vector3; seed: number }

interface Hunt { deer: Deer; party: Npc[]; resolved: boolean; success: boolean; auto: boolean }
interface Particle { pos: THREE.Vector3; v: THREE.Vector3; life: number; max: number; color: THREE.Color; size: number; /** How hard it falls, if not like a spark. */ fall?: number }
interface Spear { obj: THREE.Object3D; pos: THREE.Vector3; vel: THREE.Vector3; by: 'you' | Npc; target?: Deer; lesson?: boolean; what: MissileName; /** How hard it was thrown, 0..1. */ k: number }
/** Something you threw that has stopped: in the ground, or still in what it hit (`stuck`), which drops it unless it died. */
interface Dropped { obj: THREE.Object3D; pos: THREE.Vector3; what: MissileName; t: number; el: HTMLElement; stuck?: { root: THREE.Object3D; dead: () => boolean; deer?: Deer } }
/** Someone who has decided you are too powerful to live. */
/** `wind` counts up through a wind-up to the swing, then from -0.7 back to 0 while they recover; `swung` marks that recovery. */
interface Rival { n: Npc; stage: 'brood' | 'stalk' | 'flee'; t: number; hp: number; wind: number; swung?: boolean }
/** The rival's weapon in each age: what they hold, what the words call it (`a`), and what they drop or lower (`the`). */
const RIVAL_WEAPON: Record<number, { kind: M.ItemKind; a: string; the: string }> = {
  1: { kind: 'rock', a: 'a stone', the: 'stone' },
  2: { kind: 'club', a: 'a club', the: 'club' },
  3: { kind: 'copperaxe', a: 'a copper axe', the: 'copper axe' },
  4: { kind: 'sword', a: 'an iron sword', the: 'iron sword' },
  5: { kind: 'sword', a: 'an iron sword', the: 'iron sword' },
};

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
  private sky: Sky;
  readonly post: Post;
  private shadowTick = false;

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
  /** Divergence and the route read from it (src/divergence.ts). */
  div: DivState = newDiv();
  get divergence(): number { return this.div.v; }
  /** Sets it outright, for old saves, the doctor and scenarios; play moves it with diverge() and teachByHand(). */
  set divergence(v: number) { const was = this.route; setDiv(this.div, v); this.routeMoved(was); }
  get route(): DivRoute { return routeOf(this.div); }
  get god(): boolean { return this.route === 'god'; }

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
  private talkCam = new TalkCam();
  /** Who the camera is on (kept while it eases back out). */
  private talkTo: Speaker | null = null;
  /** Somebody who is not one of yours (the people from across the sea), while you talk to them. */
  guest: Speaker | null = null;
  private partner(): Speaker | null { return this.dialogueNpc ?? (this.modal ? this.guest : null); }
  /** Seconds left of whoever you are talking to speaking. */
  private sayMood: Mood = 'calm';
  private sayT = 0;
  /** They are down on their knees to you in this conversation. */
  private bowed = false;
  /** Seconds left of you crouched with your hands held out open. */
  openT = 0;
  private openAmt = 0;
  private throwT = 0;
  /** The last click: a throw, or a thrust at something in reach. */
  /** How far the spear is drawn back through the hand, in metres. */
  private choke = 0;
  private throwKind: 'throw' | 'stab' | 'swing' = 'throw';
  private attackQueued = false;
  /** Holding the button with the arm back, seconds; a heavy blow once it has been long enough. */
  private drawT = 0;
  private heavy = false;
  /** Eased `heavy`, for the pose and the camera. */
  private heft = 0;
  private dodge: Dodge | null = null;
  private dodgeCd = 0;
  /** Where you were when you last got anywhere, how long you have pushed since, and the way being squeezed out by, if you were shut in. */
  private readonly pinAt = new THREE.Vector3();
  private pinT = 0;
  private squeeze: { at: THREE.Vector3; to: THREE.Vector3 } | null = null;
  readonly jolt = new Jolt();
  readonly tutor = new Tutor();
  /** How hard you are breathing after a long sprint: only how you look, there is no stamina to run out of. */
  private tiredAmt = 0;
  private runFor = 0;
  hp = 100;
  hurtT = 99;
  dead = false;
  /** How godlike they think you are. Only a stat: it no longer decides the route. */
  awe = 0;
  /** How much someone resents that. High enough and they come for you. */
  envy = 0;
  /** Lights left in the 2879 plasma lighter. It never recharges. */
  lighterCharge = LIGHTER_MAX;
  /** Sovereign's record: which tricks have saved you, what he counters, what drove him off, what he spoiled. Kept in every save. */
  sovereign = new Sovereign(undefined, () => this.keepRecord());
  /** Carried (true) or left in the pack (false). The pack stays in Epoch I's valley, and the lighter with it. */
  lighterOn = true;
  /** The 2879 kit is on you (src/powers.ts): taken from the pack in Epoch I, or left there for good. */
  kitOn = false;
  rival: Rival | null = null;
  private rivalCd = 90;
  /** First contact in this epoch: a choice about how you present yourself. */
  private contacted = false;
  private spears: Spear[] = [];
  private groundSpears: Dropped[] = [];
  /** The right button held: what is in the raised hand, and for how long. */
  private aim: { what: MissileName; t: number; tapped: boolean } | null = null;
  /** Thought better of it: nothing is drawn again until the button has been let go. */
  private aimSpent = false;
  private aimAmt = 0;
  private aimK = 0;
  private arc: { dots: THREE.InstancedMesh; ring: THREE.Mesh } | null = null;
  /** The club rather than the spear, when you have both. */
  private useClub = false;
  private readyAmt = 0;
  private wasFight = false;
  /** Your body turning a little further than your eyes, onto whoever the blow is for. */
  private assist = 0;
  pack: { obj: THREE.Group; pos: THREE.Vector3 } | null = null;
  /** The opening: `onBack` while the pack is still on your back (it comes off in the cutscene). */
  arrival: { t: number; portal: M.PortalRig; onBack: boolean } | null = null;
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
  /** Places people take round props (spots.ts): so far the ring round the Epoch I fire. */
  readonly spots = new Spots();
  /** The day whose night the wolves have already come down on. */
  private wolfNight = -1;
  /** The day the cat was driven off or killed: it stays away until the next. */
  private catGone = -1;
  private catWarnT = 0;
  fire: M.FireRig;
  fireBuilt = false;
  fireLit = false;
  everLit = false;
  /** You have lit the fire, or stood by it a few seconds while it burned: you wake there after dying (Game.revive). */
  fireSat = false;
  private fireSitT = 0;
  /** A night has already passed by the fire: the first one is worth saying something about, the rest are not. */
  litNight = false;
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
  store: { obj: THREE.Group; pos: THREE.Vector3; door: THREE.Vector3 } | null = null;
  kiln: { obj: THREE.Group; pos: THREE.Vector3 } | null = null;
  wrote = false;
  recorded = false;
  smelted = false;
  archive = 0;
  stolen = 0;
  carts: THREE.Group[] = [];
  private thiefT = 0;
  private scribeT = 0;
  private cartT = 0;
  cityWall: { meshes: THREE.InstancedMesh[]; total: number; from: number; height: number } | null = null;
  private roads: { mesh: THREE.InstancedMesh; total: number; from: number } | null = null;
  /** The temple or house of tablets Epoch III's scribes left (see addMonument). */
  monument: { pos: THREE.Vector3; r: number; yaw: number; scale: number; asc: boolean; obj: THREE.Object3D } | null = null;
  /** Epoch IV: the raid (see epoch4.ts), and what has been done toward it. */
  siege: Siege | null = null;
  city5: City5 | null = null;
  private past4?: Past4;
  bloomBuilt = false;
  bloomed = false;
  armed = false;
  raided = false;
  ironheads = 0;
  lootLost = 0;
  /** Epoch IV, the rest (see city4.ts). Might: what they think you are for. Falls when you talk instead. */
  might = 0;
  /** The house of tablets (HOUSE in city4.ts), and whether its tablets have been through a fire. */
  house = 0;
  fired = false;
  well = 0;
  /** REF in city4.ts. */
  refugees = 0;
  /** How many people read the twenty-two signs. */
  letters = 0;
  /** 0 not asked, 1 you lead the line, 2 you turned it down. */
  command = 0;
  lineLost = false;
  private guardAmt = 0;
  /** Behind a raised shield, or the shaft of a spear. */
  get guarding(): boolean { return this.guardAmt > 0.5; }
  /** Seconds since the guard went up (a big number if it went up too soon after the last), and since it was last up. */
  private raisedT = 9;
  private downFor = 9;
  /** Since you last turned one aside. */
  private parryT = 9;
  /** The last thing `hurt` was asked about was turned aside. */
  turned = false;
  /** What is left of a blow that knocked you back. */
  private readonly shove = new THREE.Vector3();
  /** Knocked off your feet, nearly: `force` carries you about force / 8 metres. */
  knock(dir: THREE.Vector3, force: number): void { this.shove.copy(dir).multiplyScalar(force); this.dodge = null; }
  /** Better edges you have found: each makes your blows bite deeper. */
  edge = 0;
  readonly foes = new Foes(this);
  /** The 2879 kit: Med patch, Stun bolt, Cutter, offered on F (src/powers.ts). */
  readonly powers = new Powers(this);
  readonly finds = new Finds(this);
  /** Sovereign's signs in Epoch I: the gate's flicker, his traces, the figure on the ridge (sovereign1.ts). */
  readonly signs1 = new Signs1(this);
  /** Sovereign's sabotage in Epoch II: the fire, the drying meat (sovereign2.ts). */
  readonly signs2 = new Signs2(this);
  /** Sovereign's chase in Epoch III: he stalks at night and hunts, and three things lose him (sovereign3.ts). */
  readonly chase3 = new Chase3(this);
  /** Sovereign comes to talk: on No technology once an epoch, and the night after your first seen use (sovereigntalk.ts). */
  readonly sovTalk = new SovereignTalk(this);
  readonly sovTest = new SovereignTest(this);
  readonly selfish = new Selfish(this);
  readonly favors = new Favors(this);
  readonly doctor = new Doctor(this);
  readonly beasts = new Beasts(this);
  /** A blow is on its way and has not landed. */
  private landing = false;
  food = 50;
  campHides = 0;
  lesson: Lesson | null = null;
  private hideT = 0;
  private autoHuntT = 0;
  private feastT = 0;
  private hungryDay = 0;
  modal = false;
  private skipT = 0;
  private skipLines: [number, string][] = [];
  /** Everything outside. Detached from the scene while you are indoors, so none of it is drawn. */
  outdoor = new THREE.Group();
  interior: Interior | null = null;
  busy = false;
  private returnPos = new THREE.Vector3();
  private returnFace = 0;
  huts: Hut[] = [];
  private buildT = 0;
  private growing: { o: THREE.Object3D; t: number }[] = [];
  villagers: Villager[] = [];
  private extraFires: M.FireRig[] = [];
  private palisade: { shafts: THREE.InstancedMesh; tips: THREE.InstancedMesh; total: number; from: number } | null = null;
  private skipEvents: [number, () => void][] = [];
  /** What has been built, in order; saved, so that a load puts the same town back. */
  layout: Built[] = [];
  /** How much of `layout` was there when this epoch began. */
  private layoutStart = 0;
  /** While a save is being rebuilt: the layout it recorded. */
  private saved: Built[] | null = null;
  grass!: Grass;
  private snowfall!: Snowfall;
  private rain!: Rain;
  /** What sort of day it is, and the black wolf (days.ts). */
  readonly days = new Days(this);
  /** Who is hurt and cold, as an index into the tribe; -1: nobody. */
  bitten = -1;
  trumpetT = 0;
  birds!: Birds;
  /** Breath fog at dawn, for the tribe and the town; never for Sovereign (breath.ts). */
  breath!: Breath;
  /** Sovereign's human form, when he is somewhere in this land (sovereignform.ts). */
  sovereignForm!: SovereignForm;
  /** His base form, the mech, when it shows (sovereignmech.ts). */
  sovereignMech!: SovereignMech;
  /** 0..1: how deep in an ice age the time skip is (tints the sky). */
  private chill = 0;
  private mammoths: Mammoth[] = [];
  private mammothsGone = false;
  trust = 10;
  dependence = 0;

  met = false;
  /** Someone in the tribe has laid eyes on you (before you have spoken to anyone). */
  seen = false;
  /** Seconds the guards hold their ground before the bravest comes to find out what you are. */
  private panicT = 0;
  /** Until someone comes over to talk to you of their own accord. */
  private askT = 70;
  /** Who is going round something in their way: where they last were, and which way round. */
  private detours = new WeakMap<Npc, { x: number; z: number; t: number; left: number; dir: number; tries: number }>();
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
  dialogueNpc: Npc | null = null;
  done = new Set<string>();
  private particles: Particle[] = [];
  rng = mulberry32(7);
  private orbit = 0;
  /** The epoch's ending being acted out, before and then behind the summary. */
  finale: Finale | null = null;

  /**
   * `screen`: the renderer and post-processing of a game that came before on this page (see dispose). A new land is a
   * new Game, but the canvas, its programs and its render targets carry on.
   */
  constructor(container: HTMLElement, readonly sound = new Sound(), screen?: { renderer: THREE.WebGLRenderer; post: Post }, built?: { outdoor: THREE.Group; world: World }) {
    if (built) this.outdoor = built.outdoor;
    if (screen) { this.renderer = screen.renderer; this.post = screen.post; } else {
      this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' }); // post.ts smooths edges itself
      this.post = new Post(this.renderer);
      this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
      this.renderer.setSize(innerWidth, innerHeight);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      container.appendChild(this.renderer.domElement);
    }
    const on = { signal: this.bye.signal };

    this.scene.background = new THREE.Color();
    this.scene.fog = new THREE.Fog(0x9fd0ea, 70, 290);
    // Nothing past the fog's far edge can be seen, so the camera doesn't draw it (setFog keeps them together).
    this.camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 300);

    this.hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a3b2a, 1);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -SHADOW_R, right: SHADOW_R, top: SHADOW_R, bottom: -SHADOW_R, near: 1, far: 170 });
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.04;
    this.sun.shadow.radius = 1.25;
    this.scene.add(this.sun, this.sun.target);

    this.scene.add(this.outdoor);
    this.world = built?.world ?? new World(this.outdoor);
    this.sky = new Sky(this.outdoor);
    // The settlement wears the grass away around the camp as it grows.
    this.grass = new Grass(this.outdoor, this.world, () => (this.epoch >= 3 ? 34 : this.epoch === 2 ? 20 : 0));
    this.snowfall = new Snowfall(this.outdoor);
    this.rain = new Rain(this.outdoor);
    this.birds = new Birds(this.outdoor, this.world);
    this.breath = new Breath(this.outdoor);
    this.sovereignForm = new SovereignForm(this.outdoor, () => [...this.npcs, ...this.villagers].map((n) => n.rig));
    this.sovereignMech = new SovereignMech(this.outdoor);
    this.birds.onFlush = (at, big) => this.sound.play('wings', { at, vol: big ? 0.8 : 0.5, carry: 7, rate: big ? 0.8 : 1.5 });

    this.coatRig = M.makeHuman({ skin: 0xd9a77c, fur: 0, hair: 0x1c1a18, traveler: true, pack: false });
    this.hideRig = M.makeHuman({ skin: 0xd9a77c, fur: 0x7a5a3c, hair: 0x1c1a18, traveler: true, hides: true });
    this.coatRig.root.userData.you = this.hideRig.root.userData.you = true;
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
      label.style.display = 'none'; // until it is placed over them (updateLabel)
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

    // Wolves (the last two only join the pack later on) and one sabre-tooth, kept out of sight until their time of day (see updatePredators).
    for (const kind of ['wolf', 'wolf', 'wolf', 'cat', 'wolf', 'wolf'] as M.PredatorKind[]) {
      const rig = M.makePredator(this.rng, kind, !this.preds.length);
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
    }, on);
    this.setupMouseLook();
    this.bye.signal.addEventListener('abort', onSettings((s) => this.applySettings(s)));
    addEventListener('mousedown', (e) => {
      if (e.button === 2 && this.mode === 'play' && document.pointerLockElement === this.renderer.domElement) this.input.down.add('mouse2');
      if (e.button === 0 && this.mode === 'play' && document.pointerLockElement === this.renderer.domElement) { this.attackQueued = true; this.input.down.add('mouse0'); }
    }, on);
    addEventListener('mouseup', (e) => { if (e.button === 2) this.input.down.delete('mouse2'); if (e.button === 0) this.input.down.delete('mouse0'); }, on);
    this.renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault(), on);
    addEventListener('wheel', (e) => {
      this.zoom = Math.min(1.7, Math.max(0.55, this.zoom * (1 + Math.sign(e.deltaY) * 0.08)));
    }, { passive: true, signal: this.bye.signal });

    // One made ready ahead waits its turn (wake).
    if (!built) this.loop();
  }

  /* ============================================================ made ready ahead */

  /**
   * What a game made ready while the last one is still being played (main.ts moveOn) would have put on the page, in order,
   * kept until it is its turn (wake). Null once it is being played.
   */
  private unsaid: (() => void)[] | null = null;
  private realUi = this.ui;

  /** Keep off the page until `wake`: call straight after the constructor. */
  hold(): void {
    const said = this.unsaid = [];
    const ui = this.realUi = this.ui;
    this.ui = new Proxy(ui, {
      get: (t, k) => { const v = Reflect.get(t, k); return typeof v === 'function' ? (...a: unknown[]) => { (said as (() => void)[]).push(() => v.apply(t, a)); } : v; },
    });
  }

  /** Do something to the page, now or when this game's turn comes. */
  private onPage(fn: () => void): void { if (this.unsaid) this.unsaid.push(fn); else fn(); }

  /**
   * Its turn: the last land's game has been put away. `keys`: what was being held down in it, so that you do not stop dead
   * in the middle of a step. Returns what it has to say; call it once the page has been told about this game.
   */
  wake(keys: Set<string>): () => void {
    const said = this.unsaid ?? [];
    this.unsaid = null;
    this.ui = this.realUi;
    this.input.endFrame(); // what was pressed before was meant for the other one
    this.input.down = new Set(keys);
    this.attackQueued = false;
    this.clock.update();
    this.raf = requestAnimationFrame(this.loop);
    return () => { for (const f of said) f(); };
  }

  /**
   * Get this game's land ready to be seen, out of sight and a little at a time (main.ts slowly): merge its scenery, build its
   * shaders, and draw each thing once into a single pixel, so that the graphics card has met all of it before the first frame
   * that shows any. All of that in the frame that changes lands held it up for a tenth of a second, in the middle of a step.
   * Yields true when a frame has had enough: the card does its share of this after the call returns, and it adds up.
   * If its turn comes first, it leaves the rest.
   */
  *prepare(phase: number, onFoot: boolean): Generator<boolean | void> {
    this.phase = phase; // near enough: the flock is out on the grass by day and home by night
   this.beasts.ready();
    yield true;
   this.finds.lay();
    yield true;
    yield* this.favors.readying(); // (some are found by the finds)
    yield true;
    if (onFoot) { yield* this.roadPartying(passPoint('in', PASS.L), 1500); yield true; }
    yield* M.weldAhead(this.scene);
    yield true;
    this.scene.updateMatrixWorld();
    yield true;
    yield* this.world.statics.settle();
    this.scene.updateMatrixWorld();
    yield true;
    // The lights alone, as three.js makes a shader for each material and each count of lights.
    const lights = new THREE.Scene(), all: THREE.Object3D[] = [], shadows: [THREE.LightShadow, boolean][] = [];
    lights.fog = this.scene.fog; // and one with fog is another
    this.scene.traverseVisible((o) => {
      const l = o as THREE.DirectionalLight;
      if (!l.isLight) return;
      lights.children.push(l); // still where it was in its own scene, too
      if (l.shadow) shadows.push([l.shadow, l.shadow.autoUpdate]);
    });
    for (const [s] of shadows) s.autoUpdate = s.needsUpdate = false; // no shadows for one pixel
    // three.js draws a scene's shadows before it has counted its lights, so in its first frame it builds the shadow shaders for
    // a scene with none, and in the next one again. Have it count them now, with nothing there but the lights.
   const kids = this.scene.children;
    this.scene.children = [...lights.children];
    this.post.drawFor(new THREE.Object3D(), this.camera, this.scene);
    this.scene.children = kids;
    this.post.drawFor(new THREE.Object3D(), this.camera, lights);
    const one = new Map<string, THREE.Object3D>();
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m || !((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine || (o as THREE.Sprite).isSprite)) return;
      const k = `${(Array.isArray(m) ? m : [m]).map((x) => x.id).join()} ${o.type} ${!!(o as THREE.InstancedMesh).isInstancedMesh} ${o.receiveShadow} ${!!(o as THREE.Mesh).morphTargetInfluences} ${!!(o as THREE.InstancedMesh).instanceColor}`;
      if (!one.has(k)) one.set(k, o);
    });
    this.scene.traverseVisible((o) => {
      if (((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints || (o as THREE.Line).isLine) && o.layers.test(this.camera.layers)) all.push(o);
    });
    yield true;
    const programs = this.renderer.info.programs!;
    for (const o of one.values()) {
      if (!this.unsaid) break;
      const n = programs.length;
      Game.alone(o, () => this.post.compileFor(o, this.camera, lights));
      yield programs.length > n;
    }
    // The first drawing with a shader waits for it to be linked, which can take the card seconds the first time it ever meets it
    // (it is remembered after that): wait here instead, while the last land is still being played.
    const unlinked = () => programs.some((p) => !(p as unknown as { isReady(): boolean }).isReady());
    for (let i = 0; this.unsaid && (i < 30 || (i < 900 && unlinked())); i++) yield true;
    let n = 0;
    for (const o of all) {
      if (!this.unsaid) break;

      Game.alone(o, () => this.post.drawFor(o, this.camera, lights));
      yield ++n % 12 === 0;
    }
    // The shaders its shadows are drawn with are others again: one shadow of each kind of thing that casts one.
    const cast = new Map<string, THREE.Object3D>();
    for (const o of all) {
      const m = [(o as THREE.Mesh).material].flat()[0] as THREE.MeshLambertMaterial;
      if (o.castShadow) cast.set(`${o.type} ${!!(o as THREE.InstancedMesh).isInstancedMesh} ${o.customDepthMaterial?.id} ${m.map?.id} ${m.alphaTest} ${m.side} ${!!(o as THREE.InstancedMesh).instanceColor} ${!!(o as THREE.Mesh).morphTargetInfluences}`, o);
    }
    for (const o of cast.values()) {
      if (!this.unsaid) break;
      for (const [s] of shadows) s.needsUpdate = true;

      const cull = o.frustumCulled, before = o.onBeforeShadow;
      // three.js has one shadow material for everything, and only looks for the right shader for it when told it has changed:
      // left alone, this would be drawn with the one the last land's lights asked for.
      o.onBeforeShadow = (...a) => { before.apply(o, a); (a[5] as THREE.Material).needsUpdate = true; };
      o.frustumCulled = false; // it may stand out of the light's sight, and would be left out
      Game.alone(o, () => this.post.drawFor(o, this.camera, lights));
      o.frustumCulled = cull;
      o.onBeforeShadow = before;
      yield true;
    }
    for (const [s, auto] of shadows) { s.autoUpdate = auto; s.needsUpdate = true; }
  }

  /* ============================================================ going away */

  /** Everything this game listens to, stopped all at once by dispose. */
  private bye = new AbortController();
  private gone = false;
  private raf = 0;

  /** setTimeout, but nothing happens if this game has been replaced by then (a toast from the last land, say). */
  later(fn: () => void, ms: number): void { this.onPage(() => { setTimeout(() => { if (!this.gone) fn(); }, ms); }); }

  /**
   * Put this game away for good, so another can be built for the next land on the same page. It stops listening,
   * stops its loop and its timers, takes its labels off the page and lets the graphics card forget its meshes. The
   * renderer, post-processing and sounds are kept for the next one, which has them already (`screen`).
   */
  dispose(): void {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.bye.abort();
    this.input.stop();
    for (const n of this.npcs) n.label.remove();
    M.forgetLods(this.scene);
    this.world.dispose();
    // Geometry only: materials and pictures are mostly shared (models.ts, statics.ts) and would all have to be compiled
    // or uploaded again for the next land. Shared geometry still drawn later is uploaded again by three, unasked.
    const seen = new Set<THREE.BufferGeometry>();
    this.scene.traverse((o) => {
      const g = (o as THREE.Mesh).geometry;
      if (g && !seen.has(g)) { seen.add(g); g.dispose(); }
    });
    this.scene.clear();
  }

  /* ============================================================ lifecycle */

  /**
   * Nobody picks a route: you come through the gate as yourself, and the technology people see you use decides it
   * (src/divergence.ts). `div` and `awe` are only passed when resuming.
   */
  start(quiet = false, div: DivState = newDiv(), awe = 0): void {
    this.div = { ...div };
    this.awe = awe;
    this.trust = 10;
    this.setRecord(); // a new game; a save sets its own record after this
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
    this.arrival = { t: 0, portal, onBack: true };
    this.sound.play('gate', { vol: 0.75 }); // not placed: the camera has not left the title's orbit yet
    // You come through with the pack on your back, and set it down once you are on your feet (updateArrival). It is a
    // real pack from the first frame, so a save in the middle of this keeps it.
    this.placePack(ARRIVAL.x, ARRIVAL.z);
    this.pack!.obj.children.forEach((c) => { c.userData.yaw = c.rotation.y; c.rotation.y = 0; }); // square on the back
    this.pack!.obj.visible = false;                                   // comes through with you
    this.ppos.copy(at);
    this.pface = portal.root.rotation.y;
    this.yaw = this.pface;
    this.pitch = 0.2;
    this.player.root.visible = false;
    // Hidden until you are through, so the frame you are first seen in waited for your shaders (0.1 to 0.2 s, after the
    // intro): have the card link them now, in the background.
    for (const o of [this.player.root, this.pack!.obj]) { o.visible = true; void this.post.compileAsync(o, this.camera, this.scene); o.visible = false; }
    this.days.begin();
  }

  private placePack(x: number, z: number): void {
    const pk = M.makePack();
    pk.position.set(x, heightAt(x, z), z);
    this.outdoor.add(pk);
    this.pack = { obj: pk, pos: pk.position.clone() };
  }

  /**
   * The opening, about seven seconds: the gate tears open and you leap out onto the grass; it closes behind you for good.
   * You straighten, shrug the pack off one shoulder, crouch and set it down at your feet, and look out toward the valley.
   * Then you have control, and can open the pack to choose what to take, as ever. Enter or Esc skips it.
   */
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
    const side = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const R = this.player;
    // The unpacking, in beats: reach for the straps, slip off one shoulder, crouch to set it down, stand.
    const reach = smoothstep(2.7, 3.2, t) * (1 - smoothstep(3.5, 3.9, t));
    const slip = smoothstep(3.5, 4.0, t) * (1 - smoothstep(5.0, 5.4, t));
    const low = smoothstep(4.2, 4.8, t) * (1 - smoothstep(5.2, 5.8, t));
    if (t >= 1.2) {
      if (!R.root.visible) {
        R.root.visible = true;
        this.pvy = 4.2;                                     // a leap, not a fall: out and down onto the slope
        this.grounded = false;
        for (let i = 0; i < 30; i++) this.spark(this.ppos, 0xffffff, 1);
        if (this.pack) this.pack.obj.visible = true;
      }
      if (!this.grounded) {
        this.ppos.addScaledVector(fwd, dt * 4.2);
        this.pvy -= GRAVITY * dt;
        this.ppos.y += this.pvy * dt;
        const g = heightAt(this.ppos.x, this.ppos.z);
        if (this.ppos.y <= g) { this.ppos.y = g; this.grounded = true; this.pvy = 0; this.crouchAmt = 0.75; }
      }
      // Landed on bent knees: up again in a moment.
      this.crouchAmt = this.grounded ? Math.max(0, this.crouchAmt - dt * 1.1) : 0;
      const crouch = Math.max(this.crouchAmt, low * 0.85);
      R.root.position.copy(this.ppos);
      R.root.position.y -= crouch * M.CROUCH_DROP;
      R.root.rotation.y = this.pface;
      const pk = this.pack?.obj;
      const lookAt = low > 0.05 && pk ? pk.position.clone() : t > 5.4 ? this.ppos.clone().addScaledVector(fwd, 30).setY(this.ppos.y + 1.2) : null;
      M.animateHuman(R, 0, 0, dt, 0, { crouch, air: this.grounded ? 0 : 1, lookAt });
      // Arms, over what animateHuman wants (it eases back when this stops). R is the right arm, the one with the hand mount.
      if (reach > 0) {
        for (const [arm, el] of [[R.armL, R.elbowL], [R.armR, R.elbowR]] as const) {
          arm.rotation.x = THREE.MathUtils.lerp(arm.rotation.x, -0.95, reach);
          el.rotation.x = THREE.MathUtils.lerp(el.rotation.x, -2.3, reach);
        }
      }
      if (slip > 0) {
        R.armR.rotation.x = THREE.MathUtils.lerp(R.armR.rotation.x, -0.25 - low * 0.35, slip);
        R.armR.rotation.z = THREE.MathUtils.lerp(R.armR.rotation.z, -0.28, slip);
        R.elbowR.rotation.x = THREE.MathUtils.lerp(R.elbowR.rotation.x, -0.35, slip);
      }
      // The pack: on the back, then hanging from the right hand, then on the ground at your side.
      if (pk && A.onBack) {
        R.root.updateMatrixWorld(true);
        // R.chest is a proxy, outside the scene graph: work from the body, at shoulder-blade height, sinking as you crouch.
        const back = R.body.getWorldPosition(new THREE.Vector3()).addScaledVector(fwd, -0.24 - crouch * 0.12).add(new THREE.Vector3(0, 1.12 - crouch * 0.3, 0));
        const hand = R.hand.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, -0.24, 0));
        const k = smoothstep(3.55, 4.1, t);
        pk.position.copy(back.lerp(hand, k));
        pk.rotation.set(0, this.pface + k * 0.5, 0);
        const g = heightAt(pk.position.x, pk.position.z);
        if (pk.position.y < g) pk.position.y = g;
        if (t >= 5.15) this.setPackDown();
        else this.pack!.pos.copy(pk.position);
      }
    }
    // Camera. First a fixed shot from the side of the gate; then in close, three-quarter front, for the unpacking; then
    // easing into the over-the-shoulder view.
    const base = P.root.position;
    // From whichever side of the gate the hill falls away, and never under the grass.
    const at = (s: number) => base.clone().addScaledVector(fwd, 7.5).addScaledVector(side, 4.5 * s);
    const a = at(1), b = at(-1);
    const sgn = heightAt(a.x, a.z) <= heightAt(b.x, b.z) ? 1 : -1;
    const cine = sgn > 0 ? a : b;
    cine.y = Math.max(base.y + 0.6, heightAt(cine.x, cine.z) + 1.5);
    const look = base.clone().addScaledVector(fwd, 2.4).setY(base.y - 0.6);
    const near = this.ppos.clone().addScaledVector(fwd, 2.7).addScaledVector(side, 1.7 * sgn);
    near.y = Math.max(this.ppos.y + 1.35, heightAt(near.x, near.z) + 0.7);
    const nearLook = this.ppos.clone().setY(this.ppos.y + 0.85 - low * 0.25).addScaledVector(side, 0.25 * -sgn);
    const cut = smoothstep(2.4, 3.0, t);
    const camPos = cine.clone().lerp(near, cut);
    const lookPos = look.clone().lerp(nearLook, cut);
    const blend = smoothstep(5.6, 7.2, t);
    this.yaw = this.pface;
    this.setFov(this.fov);
    this.camera.position.copy(camPos);
    this.camera.lookAt(lookPos);
    if (blend > 0) {
      const cp = this.camera.position.clone(), cq = this.camera.quaternion.clone();
      this.placeCamera(dt, false);
      this.camera.position.copy(cp.lerp(this.camera.position, blend));
      this.camera.quaternion.copy(cq.slerp(this.camera.quaternion, blend));
    }
    if (t > 0.4 && t - dt <= 0.4) this.ui.toast('<b>Epoch I — Spark</b><br>c. 800,000 BCE. You will not age while the link in your arm holds. It was built to last until 2879.', 'big');
    const skip = this.input.wasPressed('enter') || this.input.wasPressed('escape');
    if (t >= 7.2 || skip) {
      P.root.removeFromParent();
      this.arrival = null;
      if (!R.root.visible) this.ppos.addScaledVector(fwd, 3.5);   // skipped before the leap: put you where you would land
      R.root.visible = true;
      this.ppos.y = heightAt(this.ppos.x, this.ppos.z);
      this.grounded = true;
      this.crouchAmt = 0;
      if (A.onBack) this.setPackDown();
      this.packSay = 0; // said once the click hint has had the screen to itself (updateTutor)
    }
  }

  /** The pack comes off your back onto the grass at your right side. */
  private setPackDown(): void {
    const A = this.arrival, pk = this.pack;
    if (A) A.onBack = false;
    if (!pk) return;
    const fwd = new THREE.Vector3(Math.sin(this.pface), 0, Math.cos(this.pface));
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x).negate();   // facing +z, the right hand is on -x
    const x = this.ppos.x + right.x * 0.55 + fwd.x * 0.3, z = this.ppos.z + right.z * 0.55 + fwd.z * 0.3;
    pk.obj.children.forEach((c) => { if (c.userData.yaw !== undefined) c.rotation.y = c.userData.yaw; });
    pk.obj.visible = true;
    pk.obj.position.set(x, heightAt(x, z), z);
    pk.obj.rotation.set(0, this.pface + 0.5, 0);
    pk.pos.copy(pk.obj.position);
    this.sound.play('land', { at: pk.pos, vol: 0.35 });
  }

  /**
   * Do `fn` with `o` on its own: without its children (compile and render go through them too) and never culled.
   * Not with a stand-in made by Object.create(o): a thing that is another's prototype is slow to read in V8 from then on,
   * and that cost every frame after the switch 2 to 5 ms.
   */
  private static alone(o: THREE.Object3D, fn: () => void): void {
    const kids = o.children, culled = o.frustumCulled;
    o.children = []; o.frustumCulled = false;
    try { fn(); } finally { o.children = kids; o.frustumCulled = culled; }
  }

  /** Get the graphics card ready for everything in the valley, seen or not yet, so the first look round does not stutter. */
  warm(): void {
    this.post.compile(this.scene, this.camera);
    this.frame(1 / 60);
  }

  /** What the next game on this page takes over from this one. */
  get screen(): { renderer: THREE.WebGLRenderer; post: Post } { return { renderer: this.renderer, post: this.post }; }

  /** Set by the playtester (src/playtest.ts): the clock stops and frames run only when it calls frame(). */
  manual = false;

  private loop = (): void => {
    if (this.gone) return;
    this.raf = requestAnimationFrame(this.loop);
    this.clock.update();
    const took = this.clock.getDelta(), dt = Math.min(took, 0.05);
    if (this.manual) return;
    if (!this.suspended) {
      this.post.pace(took * 1000);
      if (quality.feed(took * 1000, settings, this.post.scale >= 1)) this.applySettings(settings);
    }
    this.frame(dt);
  };

  /** One frame: simulate `dt` seconds, then draw (unless `draw` is false: the playtester skips drawing frames nobody sees). */
  frame(dt: number, draw = true): void {
    if (this.gone) return; // replaced by the next land's game
    if (this.suspended) { air.uGlow.value.setRGB(0, 0, 0); this.updateSound(dt); this.input.endFrame(); return; } // the intro has the screen
    this.syncPointerLock();
    // Nothing of the HUD behind the title, or before you have landed (style.css).
    document.body.classList.toggle('unlanded', this.mode === 'title' || (this.mode === 'play' && !!this.arrival));
    if (this.paused) this.dropAim(); /* and hold still; keep drawing */
    else if (this.mode === 'play') this.update(this.jolt.time(dt));
    else if (this.mode === 'skip') this.updateSkip(dt);
    else this.idle(dt);
    this.input.endFrame();
    this.world.statics.update(dt, this.camera.position);
    this.grass.update(dt, this.camera);
    this.world.nearWilds(dt, this.camera.position);
    if (!this.paused && !this.interior) this.updateBirds(dt);
    this.updateSound(dt);
    M.updateLods(this.camera.position, this.scene);
    if (!this.paused) air.uTime.value += dt;
    if (draw) this.draw();
  }

  /** Put the world on the screen as it stands. */
  draw(fresh = false): void {
    this.renderer.info.reset();
    // The sun's shadows are redrawn every other frame: a sixtieth of a second late is nothing you can see, and they are
    // a fifth of the work. `fresh`: the world has moved on since the last picture (the playtester skips ahead).
    this.sun.shadow.autoUpdate = false;
    this.shadowTick = !this.shadowTick;
    if (fresh || this.shadowTick || this.interior) this.sun.shadow.needsUpdate = true;
    const seen = this.talkCam.w > 0.5 ? this.partner()?.pos ?? this.ppos : this.ppos; // what must not be hidden by a tree
    // Lying dead, seen from above: you and whoever has come to you, so the wide clearing.
    air.uYou.value.set(seen.x, seen.y + (this.dead ? 0.4 : 1.2), seen.z, this.mode === 'play' && !this.interior && !this.arrival ? (this.talkCam.w > 0.5 || this.dead ? 2 : 1) : 0);
    const talking = this.talkCam.w > 0.5 && !!this.partner() && air.uYou.value.w > 0;
    air.uTalk.value.set(this.ppos.x, this.ppos.y + 1.2, this.ppos.z, talking ? 1 : 0);
    if (!this.interior) this.world.water.reflect(this.renderer, this.scene, this.camera, [this.sky.mesh, ...this.grass.groups]);
    this.post.render(this.scene, this.camera);
  }

  /** What you are walking on, for footsteps. */
  private surface = (p: THREE.Vector3): Surface => {
    const y = heightAt(p.x, p.z);
    if (inLake(p.x, p.z, y, 0.05)) return 'water';
    if (y > 33 || this.chill > 0.5) return 'snow';
    if (Math.hypot(p.x - FLINT_AREA.x, p.z - FLINT_AREA.z) < 8 || y > 9) return 'stone';
    // The camp's bare ground wears outward as the settlement grows, as the grass does; and the beach.
    return Math.hypot(p.x, p.z - 1) < (this.epoch >= 3 ? 34 : this.epoch === 2 ? 20 : 10) || y < WATER_Y + 0.9 ? 'dirt' : 'grass';
  };

  /** What can be heard (sound.ts). */
  private updateSound(dt: number): void {
    const i = this.interior, shot = this.pshot;
    const lit = this.fireLit && this.fire.root.visible;
    const hearth = i?.fires.find((f) => f.flames.visible);
    this.sound.mute = this.manual;
    this.sound.update(dt, {
      mode: this.mode, epoch: this.epoch, skip: this.mode === 'skip' ? Math.min(1, this.skipT / this.skipLen()) : 0,
      paused: this.paused, intro: this.suspended, cam: this.camera,
      you: {
        pos: this.ppos, walkT: this.pwalk, run: this.running, moving: this.pmoving && !this.talking() && !this.coaching() && !this.busy && !this.arrival,
        crouching: this.crouching, grounded: this.grounded, dead: this.dead, hp: this.hp, tired: this.tiredAmt,
        act: shot ? shot.act : this.pwork > 0 ? this.pact : null, actT: shot ? shot.t : this.pwork, strike: this.throwKind === 'throw' ? this.throwT : 0,
      },
      inside: i ? (i.kind === 'cave' && here.shelter.kind !== 'cave' ? 'hut' : i.kind) : null, // a house has walls, not a cave's echo and drips
      people: this.npcs.filter((n) => n.rig.root.visible && !n.inside).map((n) => ({ key: n, pos: n.pos, walkT: n.walkT, run: n.gait > 4, moving: n.gait > 0.3, act: n.work > 0 ? n.act : null })),
      deer: this.deer.filter((d) => d.alive && d.rig.root.visible).map((d) => ({ key: d, pos: d.pos, walkT: d.walkT, run: d.gallop > 0.5, moving: !!d.target, flee: d.flee > 0 }))
        .concat([...this.beasts.goats, ...this.beasts.oxen].map((a) => ({ key: a as never, pos: a.pos, walkT: a.walkT, run: a.run > 0.5, moving: a.going > 0.5, flee: false }))),
      beasts: this.preds.map((p) => ({
        key: p, pos: p.pos, walkT: p.walkT, run: p.speed > 3.2, moving: p.moving, kind: p.kind, state: p.state,
        afterYou: this.mode === 'play' && (p.kind === 'wolf' || p.prey === 'you') && !this.safeFromPredators(),
      })),
      fire: i ? (hearth ? { pos: hearth.root.getWorldPosition(new THREE.Vector3()), size: 0.5 } : null) : lit ? { pos: this.world.firePos, size: this.fuel / 100 } : null,
      surface: this.surface, dark: 1 - this.daylight(), cold: this.chill, rain: i ? 0 : this.days.wet,
      hush: this.epoch === 1 && !this.met,
      quiet: this.sovereignForm.quiet,
      sovereign: {
        cue: this.chase3.hunting || this.chase3.stage === 'broken' ? 'chase'
          : this.chase3.on || this.signs1.standing || this.signs1.flickering || this.signs2.hintT > 0 || this.sovereignForm.quiet ? 'hint' : null,
        met: this.chase3.met,
      },
      omen: this.epoch === 1 && this.signs1.dayOf('flicker') >= 0,
      city: this.city5 && !i ? {
        harbour: this.city5.quay, sick: this.city5.plague.on && !this.city5.broken ? Math.min(1, 0.35 + this.city5.plague.down().length / 14) : 0,
        crowd: this.villagers.filter((v) => v.rig.root.visible && v.pos.distanceToSquared(this.ppos) < 700).map((v) => v.pos),
      } : null,
      threat: this.rival?.stage === 'stalk' || this.chase3.hunting || !!this.siege?.alarm || !!this.foes.raid || this.foes.near(this.ppos, 30),
    });
  }

  /** A voice for each person: the same one every time, higher for the women. */
  voice(n: Npc): number {
    return (n.rig.root.userData.female ? 1.5 : 1) * (0.88 + ([...n.name].reduce((a, c) => a + c.charCodeAt(0) * 7, 0) % 25) / 100);
  }

  /** What the birds can see of everyone else (birds.ts). */
  private updateBirds(dt: number): void {
    const play = this.mode === 'play';
    const threats: THREE.Vector3[] = [];
    if (play) {
      for (const p of this.preds) if (p.state !== 'off' && p.state !== 'dead') threats.push(p.pos);
      for (const n of this.npcs) if (n.gait > 3.4) threats.push(n.pos);
      for (const d of this.deer) if (d.alive && d.flee > 0) threats.push(d.pos);
      for (const r of this.siege?.raiders ?? []) if (r.moving) threats.push(r.pos);
      for (const s of this.siege?.ships ?? []) if (!s.landed) threats.push(s.obj.position);
    }
    this.birds.update(dt, {
      you: play && !this.dead && !this.arrival ? this.ppos : null,
      noise: this.running ? 1.5 : this.crouching ? 0.5 : this.pmoving ? 1 : 0.7,
      threats,
      carrion: [...this.deer.filter((d) => !d.alive && d.rig.root.visible).map((d) => d.pos), ...this.preds.filter((p) => p.state === 'dead' && p.rig.root.visible).map((p) => p.pos)],
      grain: this.fields.filter((f) => f.sown && f.growth > 0.85).map((f) => f.pos),
      night: play && this.isNight(),
      away: this.chill > 0.4,
      quiet: this.sovereignForm.quiet,
    }, this.camera.position);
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
    if (this.mode === 'end') this.beasts.update(dt);
    for (const n of this.npcs) n.label.style.display = 'none';
    if (this.mode === 'end' && this.finale) { this.runFinale(this.finale, dt); return; }
    const end = this.mode === 'end', town = this.huts.length > 4, e2 = end && this.epoch >= 2, e3 = end && this.epoch >= 3;
    const c = e2 ? this.world.firePos.clone().lerp(this.world.meadow, e3 ? 0.15 : 0.3) : end ? this.world.firePos : this.world.camp;
    const r = e3 ? 72 : e2 ? 52 : end ? (town ? 30 : 14) : 34;
    this.setFov(40);
    this.camera.position.set(c.x + Math.cos(this.orbit) * r, c.y + (e3 ? 46 : e2 ? 34 : end ? (town ? 19 : 8) : 20), c.z + Math.sin(this.orbit) * r);
    this.camera.lookAt(c.x, c.y + 1, c.z);
    this.player.root.visible = this.mode === 'end';
    for (const n of this.npcs) n.label.style.display = 'none';
  }

  /** The epilogue acted out (finale.ts), with its lines over it; then the summary comes up over the scene. */
  private beginFinale(): void {
    for (const v of this.villagers) v.cue = undefined;
    if (this.isNight()) this.phase = NIGHT_START * 0.72;
    this.updateLighting();
    const f = this.finale = stageFinale(this);
    const year = this.epoch === 1 ? yearAt(ICE_SKIP, this.skipLen()) : ERAS[this.epoch].to;
    f.year = roundYear(year);
    M.setHeld(this.player, f.you.held ?? null);
    this.ui.show('timeskip');
    document.getElementById('timeskip')!.classList.add('finale');
    this.ui.setSkip(f.year, f.lines[0][1]);
  }

  private runFinale(f: Finale, dt: number): void {
    f.t += dt;
    this.elapsed += dt;
    while (f.cues.length && f.cues[0][0] <= f.t) f.cues.shift()![1]();
    const y = f.you, cam = this.camera.position;
    const k = f.ease = f.ease + (1 - f.ease) * (1 - Math.exp(-dt * 2.5));
    // What your hands are doing starts at the cut, where nobody sees it start.
    M.animateHuman(this.player, 0, 0, dt, y.act ? 1 + this.elapsed : 0, { squat: (y.squat ?? 0) * k, kneel: (y.kneel ?? 0) * k, act: y.act });
    this.setFov(40);
    if (!f.shown) {
      const k = smoothstep(0, f.len, f.t);
      cam.lerpVectors(f.a, f.b, k);
      _finaleLook.lerpVectors(f.la, f.lb, k);
      this.ui.setSkip(f.year, [...f.lines].reverse().find(([t]) => t <= f.t)![1]);
      const skip = f.t > 1.2 && (this.input.wasPressed(' ') || this.input.wasPressed('escape') || this.input.wasPressed('enter'));
      if (f.t >= f.len + 1.5 || skip) {
        f.shown = true;
        this.orbit = 0;
        this.ui.hide('timeskip');
        document.getElementById('timeskip')!.classList.remove('finale');
        this.ui.show('summary');
      }
    } else {
      // Behind the summary: the scene holds, and the camera sways a little round where it ended.
      this.orbit += dt;
      const r = Math.hypot(f.b.x - f.lb.x, f.b.z - f.lb.z), a = Math.atan2(f.b.z - f.lb.z, f.b.x - f.lb.x) + Math.sin(this.orbit * 0.05) * 0.08;
      cam.set(f.lb.x + Math.cos(a) * r, f.b.y, f.lb.z + Math.sin(a) * r);
      _finaleLook.copy(f.lb);
    }
    cam.y = Math.max(cam.y, heightAt(cam.x, cam.z) + 1.2);
    this.camera.lookAt(_finaleLook);
  }

  private update(dt: number): void {
    this.elapsed += dt;
    this.playTime += dt;
    this.tickAutosave(dt);
    // A few seconds by the burning fire and that is where you wake if you die (wakeSpot).
    if (this.mode === 'play' && !this.dead && !this.interior && this.fireLit && this.ppos.distanceTo(this.world.firePos) < 4.5) {
      if ((this.fireSitT += dt) > 3) this.fireSat = true;
    } else this.fireSitT = 0;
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
      this.crossing?.update(dt);
      if (this.selfish.walk && !this.talking()) {
        // The God route's selfish steps (selfish.ts): he walks himself to the elder's place, and you cannot steer.
        const walked = this.selfish.drive(dt);
        if (walked > 0) this.pwalk += walked * 1.6;
        this.crouchAmt += ((this.crouching ? 1 : 0) - this.crouchAmt) * Math.min(1, dt * 4);
        this.yaw = lerpAngle(this.yaw, this.pface, 3 * dt);
        this.ppos.y = heightAt(this.ppos.x, this.ppos.z);
        this.player.root.rotation.y = this.pface;
        this.player.root.position.copy(this.ppos);
        this.player.root.position.y -= this.crouchAmt * M.CROUCH_DROP;
        M.animateHuman(this.player, this.pwalk, walked > 0 ? 1 : 0, dt, 0, { crouch: this.crouchAmt, lookAt: this.yourEyes() });
      } else if (!this.talking() && !this.coaching() && !this.busy) this.updatePlayer(dt);
      else {
        this.dodge = null;
        this.dropAim();
        this.openT = Math.max(0, this.openT - dt);
        this.openAmt += ((this.openT > 0 ? 1 : 0) - this.openAmt) * (1 - Math.exp(-dt * 5));
        const n = this.partner();
        if (n) {
          // Turn to whoever you are talking to, and be looking at them when it is over.
          this.pface = lerpAngle(this.pface, Math.atan2(n.pos.x - this.ppos.x, n.pos.z - this.ppos.z), 8 * dt);
          this.yaw = lerpAngle(this.yaw, this.pface, 8 * dt);
          if (!this.crouching) this.crouchAmt = this.openAmt * 0.8;
          this.player.root.rotation.y = this.pface;
          this.player.root.position.copy(this.ppos);
          this.player.root.position.y -= this.crouchAmt * M.CROUCH_DROP;
        }
        M.animateHuman(this.player, this.pwalk, 0, dt, this.coaching() ? 0 : this.pwork, { crouch: this.crouchAmt, act: this.pact, tired: this.tiredAmt, open: this.openAmt, lookAt: this.yourEyes() });
      }
    }
    this.attackQueued = false;
    this.updateSpears(dt);
    this.updateDropped(dt);
    this.updateDanger(dt);
    if (this.mode === 'play') tickDiv(this.div, dt);
    this.updatePredators(dt);
    this.finds.update(dt);
    this.favors.update();
    this.doctor.update(dt);
    this.foes.update(dt);
    this.signs1.update(dt);
    this.signs2.update(dt);
    this.chase3.update(dt);
    this.sovTalk.update(dt);
    this.sovTest.update(dt);
    this.selfish.update(dt);
    this.sovereignForm.update(dt);
    this.sovereignMech.update(dt);
    this.breath.update(dt, this.dawnCold(), [...this.npcs, ...this.villagers].map((n) => n.rig.root), this.camera.position);
    this.updateMeeting(dt);
    this.days.update(dt);
    this.crossing?.weather(dt);
    this.rain.update(dt, this.interior ? 0 : this.days.wet, this.camera.position, this.scene.background as THREE.Color);
    for (const n of this.npcs) this.updateNpc(n, dt);
    for (const d of this.deer) this.updateDeer(d, dt);
    this.beasts.update(dt);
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
    if (this.epoch >= 3) this.updateTown(dt);
    this.siege?.update(dt);
    this.city5?.update(dt);
    this.updateSettlement(dt);
    if (this.interior) animateInterior(this.interior, this.elapsed);
    this.updateTutor(dt);
    this.updateHud();
  }

  talking(): boolean { return !!this.dialogueNpc || this.modal; }
  /** Nothing is going on that someone coming up to talk would interrupt. */
  handsFree(): boolean {
    return this.holdT === 0 && !this.crossing?.holds && !this.talking() && !this.lesson && !this.busy && !this.coaching() && !this.interior && !this.dead && !this.arrival && this.mode === 'play';
  }

  /* ============================================================ time & light */

  private daylight(): number {
    if (this.phase >= NIGHT_START) return 0;
    const s = this.phase / NIGHT_START;
    return smoothstep(0, 0.12, s) * (1 - smoothstep(0.88, 1, s));
  }

  isNight(): boolean { return this.daylight() < 0.12; }

  /** 0..1: how cold the first hours of the day are, enough to see breath (breath.ts). Nothing indoors. */
  dawnCold(): number {
    if (this.interior || this.phase >= NIGHT_START) return 0;
    return 1 - smoothstep(0.10, 0.22, this.phase / NIGHT_START);
  }

  private updateTime(dt: number): void {
    // The very first day runs at half speed: dark fell about two minutes after you landed, before you had met anyone.
    this.phase += dt / DAY_LENGTH * (this.epoch === 1 && this.day === 1 ? 0.5 : 1);
    if (this.days.hunt === 'attack' || this.days.hunt === 'after') this.phase = Math.min(this.phase, 0.45); // nor does the sun go down on that
    if (this.siege?.alarm) this.phase = Math.min(this.phase, 0.86); // the night lasts as long as the raid does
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
    if (this.siege?.onNightfall()) return;
    if (this.fireLit) {
      // A night you saw the still man out past the fire, nobody feels the dark holds no terror: that waits for a night without him.
      if (this.epoch === 1 && this.signs1.seenDay === this.day) { if (!this.god) this.trust = Math.min(100, this.trust + 5); return; }
      if (!this.litNight && this.epoch === 1) this.ui.toast('Night falls, but the tribe gathers around the fire. For the first time, the dark holds no terror.');
      else if (this.epoch === 1 && this.day % 3 === 0) this.ui.toast(['Night falls. The tribe banks up the fire and settles in round it.', 'Dark comes down over the valley. Somebody tells a story by the fire, mostly with their arms.', 'Night. The fire cracks, and the little ones fall asleep against whoever is nearest.'][Math.floor(this.day / 3) % 3]);
      this.litNight = true;
      if (!this.god) this.trust = Math.min(100, this.trust + 5);
    } else if (this.epoch > 1) {
      // Towns have their own fires, lamps and roofs: a cold hearth in the square is not a night in a cave.
    } else if (this.cloakedCount() >= 4) {
      this.ui.toast('No fire tonight, but wrapped in their new cloaks the tribe sleeps warm in the cave.');
    } else {
      this.ui.toast('Night falls. Without fire, the tribe huddles shivering in the cave.');
      if (!this.god && this.everLit) this.trust = Math.max(0, this.trust - 5);
    }
  }

  private updateLighting(): void {
    const fog = this.scene.fog as THREE.Fog, look = this.post.look;
    const show = (haze: THREE.Color) => { fog.color.copy(haze); (this.scene.background as THREE.Color).copy(haze); skyU.uHaze.value.copy(haze); };
    if (this.interior) {
      // Indoors: only the hearth and a little light from the doorway.
      this.sun.intensity = 0.04;
      this.hemi.intensity = 1.35;
      this.hemi.color.setRGB(0.62, 0.66, 0.75);
      this.hemi.groundColor.setRGB(0.3, 0.22, 0.15);
      air.uGlow.value.setRGB(0, 0, 0);
      air.uMist.value = 0;
      Object.assign(look, { shafts: 0, night: 0, exposure: 1.1, contact: 0 });
      show(this.interior.bg);
      return;
    }
    const dl = this.daylight();
    const s = Math.min(1, this.phase / NIGHT_START), ang = s * Math.PI, high = Math.sin(ang);
    const up = dl > 0.03; // the sun is; otherwise the moon has the sky
    const dir = air.uSunDir.value;
    if (up) dir.set(Math.cos(ang) * 0.8, Math.max(0.09, high), 0.45).normalize();
    else dir.copy(MOON_DIR);
    skyU.uMoonDir.value.copy(MOON_DIR);
    // Golden hour: the sun low, everything it touches warm.
    const gold = up ? 1 - smoothstep(0.12, 0.55, high) : 0, day = smoothstep(0, 0.35, dl), night = 1 - day;
    const mix = (out: THREE.Color, k: keyof Air) => out.copy(NIGHT_AIR[k]).lerp(GOLD_AIR[k], day).lerp(DAY_AIR[k], day * (1 - gold));
    mix(skyU.uZenith.value, 'zenith');
    mix(skyU.uHorizon.value, 'horizon');
    mix(skyU.uCloudLit.value, 'lit');
    mix(skyU.uCloudDark.value, 'dark');
    mix(air.uGlow.value, 'glow').multiplyScalar(up ? smoothstep(0, 0.12, dl) : 1);
    mix(this.hemi.color, 'ambient');
    mix(this.hemi.groundColor, 'bounce');
    this.hemi.intensity = 1;
    mix(_haze, 'haze');
    skyU.uNight.value = night;
    skyU.uDisc.value.setRGB(30 - 22 * gold, 26 - 22.2 * gold, 20 - 18.8 * gold).multiplyScalar(day);
    skyU.uCover.value = 0.46 + 0.2 * Math.sin((this.day + this.phase) * 2.3) + this.chill * 0.3 + this.days.wet * 0.5;

    this.sun.color.copy(up ? GOLD_AIR.sun : NIGHT_AIR.sun);
    if (up) this.sun.color.lerp(DAY_AIR.sun, 1 - gold);
    // Sun and moon change places while neither gives much light, so no shadow jumps.
    this.sun.intensity = up ? 3.3 * smoothstep(0.03, 0.7, dl) : 1.15 * (1 - dl / 0.03);
    // Between the two, the last of the light is in the sky itself: without it the changeover is the blackest minute of the day.
    this.hemi.intensity += 1.1 * night * Math.max(0, 1 - this.sun.intensity);
    // The raid comes under a full moon: enough to see the beach and who is running up it.
    if (this.siege?.alarm) { this.sun.intensity += 0.7 * night; this.hemi.intensity += 0.35 * night; }
    if (this.days.snatch === 'in' || this.days.snatch === 'drag') { this.sun.intensity += 0.7 * night; this.hemi.intensity += 0.35 * night; }
    if (this.chill > 0) {
      // Ice-age skies: paler and greyer, with snow throwing light back up.
      const k = this.chill * 0.6, d = 0.06 + 0.94 * day;
      _cold.copy(COLD_SKY).multiplyScalar(d);
      for (const c of [skyU.uZenith.value, skyU.uHorizon.value, _haze]) c.lerp(_cold, k);
      this.sun.color.lerp(COLD_SKY, this.chill * 0.4);
      this.hemi.groundColor.lerp(_cold, this.chill * 0.5);
      air.uGlow.value.multiplyScalar(1 - this.chill * 0.6);
    }
    const wet = this.days.wet, thick = this.days.mist;
    if (wet > 0 || thick > 0) {
      // Rain: one grey lid over everything, and no sun. Mist: the same, but pale.
      // Mist goes all the way: sky, haze and cloud one grey, or the far hills stand out against the sky behind them.
      const k = Math.max(wet * 0.85, Math.min(1, thick / 0.8)), d = 0.06 + 0.94 * day, lum = wet > thick ? 0.5 : 0.95;
      _cold.setRGB(0.36, 0.42, 0.48).multiplyScalar(d * lum);
      for (const c of [skyU.uZenith.value, skyU.uHorizon.value, _haze]) c.lerp(_cold, k);
      skyU.uCloudLit.value.lerp(_cold, k);
      skyU.uCloudDark.value.lerp(_cold, this.crossing ? k : k * 0.8);
      skyU.uDisc.value.multiplyScalar(1 - k);
      this.sun.intensity *= 1 - 0.9 * wet - 0.6 * thick * (1 - wet);
      this.hemi.intensity *= 1 - 0.12 * wet;
      air.uGlow.value.multiplyScalar(1 - k);
      this.hemi.intensity += this.days.flash * 4;
      // Out in the sea fog the light comes from nowhere: one land's sun can hand over to the next one's.
      if (this.crossing) { const f = this.crossing.mist; this.sun.intensity *= 1 - 0.96 * f; this.hemi.intensity += 0.5 * f * day; }
    }
    if (this.mode === 'play') {
      // Rain greys out the far hills; mist swallows the next stand of trees, so a wolf at twenty paces is a shape.
      const [n, f] = this.clearFog, r = wet * 0.55, m = Math.min(1, thick / 0.8); // whole by the time it has properly come down
      fog.near = Math.min(lerp(n, 8, r * 0.9), lerp(n, 4, m));
      fog.far = Math.min(lerp(f, 75, r), lerp(f, 40, m));
      if (this.crossing) { const b = smoothstep(0, 1, this.crossing.bank); fog.near = lerp(fog.near, 0, b); fog.far = 0.6 * (fog.far / 0.6) ** (1 - b); }
    }
    show(_haze);
    // Mist lies in the low ground through the night and burns off in the morning.
    air.uMist.value = Math.min(1.2, (0.05 + 0.3 * night + 0.6 * (1 - smoothstep(0.05, 0.3, s)) * day) * (1 - this.chill * 0.6) + thick * 0.7 + wet * 0.2);
    lakeLight.sun.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    lakeLight.sky.value.copy(this.hemi.color).multiplyScalar(this.hemi.intensity);
    Object.assign(look, { shafts: (0.25 + 0.75 * gold) * day * (1 - this.chill * 0.5) * (1 - Math.max(wet, thick * 0.6)), night, exposure: 1 + 0.25 * night, contact: Math.min(1, this.sun.intensity) });

    // The shadow map follows you in whole texels, or every edge would crawl as you walk.
    const focus = this.mode === 'play' ? this.ppos : this.world.camp;
    const texel = (SHADOW_R * 2) / this.sun.shadow.mapSize.x;
    _right.set(0, 1, 0).cross(dir).normalize();
    _up.copy(dir).cross(_right);
    const a = focus.dot(_right), b = focus.dot(_up);
    this.sun.target.position.copy(focus)
      .addScaledVector(_right, Math.round(a / texel) * texel - a)
      .addScaledVector(_up, Math.round(b / texel) * texel - b);
    this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 80);
  }

  /* ============================================================ player */

  running = false;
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
    this.pface = lerpAngle(this.pface, this.yaw + this.assist, 18 * dt);
    this.updateAim(dt);
    this.parryT += dt;
    const armName = this.armName, fight = this.inFight();
    if (fight !== this.wasFight) { this.wasFight = fight; this.refreshHeld(); } // the digging stick goes down and the spear comes up
    const block = (armName === 'sword' || armName === 'spear' || armName === 'club') && !this.interior && !this.aim
      && (k.has('r') || (k.has('mouse2') && !this.missile() && !this.aimSpent)) && this.throwT <= 0;
    if (!block) this.downFor += dt;
    else { this.raisedT = this.downFor > PARRY_REST ? 0 : this.downFor > 0 ? 9 : this.raisedT + dt; this.downFor = 0; }
    this.guardAmt += ((block ? 1 : 0) - this.guardAmt) * (1 - Math.exp(-dt * 12));
    const wantRun = moving && k.has('shift') && fwd > 0 && !block && !this.drawT && !this.aim;
    this.readyAmt += ((armName === 'spear' && fight && !wantRun && !this.aim && !this.interior ? 1 : 0) - this.readyAmt) * (1 - Math.exp(-dt * 8));
    this.running = wantRun;
    this.pmoving = moving;
    this.updateStamina(dt, wantRun);
    if (this.running) this.crouching = false; // breaking into a run stands you up
    this.crouchAmt += ((this.crouching && this.grounded ? 1 : 0) - this.crouchAmt) * Math.min(1, dt * 10);
    const wading = !this.interior && inLake(this.ppos.x, this.ppos.z, this.ppos.y);
    this.dodgeCd -= dt;
    if (this.input.wasPressed(' ') && this.inFight() && this.grounded) this.beginDodge(fwd, side);
    const dg = this.dodge;
    if (dg) {
      const sp = dodgeSpeed(dg.t) * (wading ? 0.6 : 1);
      this.ppos.addScaledVector(dg.dir, sp * dt);
      this.pwalk += dt * 5;
      if ((dg.t += dt) >= DODGE_T) { this.dodge = null; this.dodgeCd = 0.12; }
    } else if (moving) {
      const sp = (this.crouching ? 2.4 : this.running ? 9 : block || this.drawT || this.aim ? 2.8 : 5.5) * (fwd < 0 ? 0.65 : fwd > 0 ? 1 : 0.85) * (wading ? 0.55 : 1);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
      this.ppos.x += ((fx * fwd + rx * side) / len) * sp * dt;
      this.ppos.z += ((fz * fwd + rz * side) / len) * sp * dt;
      // Running strides are longer than walking ones, so the legs turn over less per metre.
      if (this.grounded) this.pwalk += dt * sp * (this.running ? M.RUN_RATE : 1.6);
    }
    slide(this.ppos, this.shove, dt);
    if (moving && !dg && !this.interior) this.roundPeople(dt);
    if (this.interior) clampInterior(this.interior, this.ppos, 0.45);
    else if (!this.crossing?.keep(this.ppos) && !this.jetty?.keep(this.ppos) && !this.squeezeOut(dt, moving)) this.solid(this.ppos);
    const ground = this.interior ? 0 : this.crossing?.ground(this.ppos) ?? this.jetty?.ground(this.ppos) ?? heightAt(this.ppos.x, this.ppos.z);
    if (this.grounded && this.input.wasPressed(' ') && !wading && !this.inFight()) {
      this.pvy = JUMP_V;
      this.grounded = false;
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
    this.updateBlow(dt);
    const shot = this.pshot;
    if (shot && (shot.t += dt) >= shot.dur) this.pshot = null;
    const oneP = this.throwT > 0 ? 1 - this.throwT / BLOW_T : undefined;
    const sx = Math.sin(this.pface), sz = Math.cos(this.pface);
    M.animateHuman(this.player, this.pwalk, moving && this.grounded ? 1 : 0, dt, shot ? shot.t + 0.01 : this.pwork, {
      crouch: this.crouchAmt, air: this.grounded && !this.crossing?.hopping ? 0 : 1, run: this.running ? 1 : 0, tired: this.tiredAmt,
      act: shot ? shot.act : this.pact,
      throwP: this.throwKind === 'throw' ? oneP : undefined, stabP: this.throwKind === 'stab' ? oneP : undefined,
      swingP: this.throwKind === 'swing' && oneP !== undefined ? (oneP < 0.35 ? (oneP / 0.35) * 0.5 : 0.5 + ((oneP - 0.35) / 0.65) * 0.5) : undefined, guard: this.guardAmt, heavy: this.heft,
      ready: this.readyAmt, aim: this.aimAmt, cock: this.aimK, parry: Math.max(0, 1 - this.parryT / 0.4),
      dodge: dg ? dodgePose(dg.t) : 0, dodgeX: dg ? dg.dir.x * sz - dg.dir.z * sx : 0, dodgeZ: dg ? dg.dir.x * sx + dg.dir.z * sz : 0,
      hit: Math.max(0, 1 - this.hurtT / 0.35), lookAt: this.running ? null : this.yourEyes(),
    });
    this.shorten(oneP, dt);
  }

  /** Put `p` outside whatever solid thing it is in, at your width. */
  private solid(p: THREE.Vector3): void { this.world.resolve(p, 0.45); this.siege?.solid(p, 0.45); }

  /** Can somebody of your width walk 2.5 m from `p`, whichever way they push? */
  private wayOut(p: THREE.Vector3): boolean {
    const q = new THREE.Vector3();
    for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8;
      q.copy(p);
      for (let i = 0; i < 40; i++) {
        q.x += Math.sin(a) * 0.12; q.z += Math.cos(a) * 0.12;
        this.solid(q);
        if (Math.hypot(q.x - p.x, q.z - p.z) >= 2.5) return true;
      }
    }
    return false;
  }

  /**
   * Rocks, trees and stalls can stand so close together that a dodge or a shove puts you among them with no gap wide enough to
   * leave by. After a moment of pushing and getting nowhere, and only if there really is no way out, you squeeze through the shortest one.
   * True while you do: then nothing else stops you.
   */
  private squeezeOut(dt: number, moving: boolean): boolean {
    const p = this.ppos, s = this.squeeze;
    if (s) {
      const dx = s.to.x - s.at.x, dz = s.to.z - s.at.z, d = Math.hypot(dx, dz), step = Math.min(d, dt * 2.4);
      if (d < 0.02 || Math.hypot(p.x - s.at.x, p.z - s.at.z) > 1.5) { this.squeeze = null; return false; } // through, or put somewhere else meanwhile
      s.at.x += (dx / d) * step; s.at.z += (dz / d) * step;
      p.x = s.at.x; p.z = s.at.z;
      return true;
    }
    if (Math.hypot(p.x - this.pinAt.x, p.z - this.pinAt.z) > 2.5) { this.pinAt.copy(p); this.pinT = 0; }
    if (!moving || (this.pinT += dt) < 0.6) return false;
    this.pinT = 0;
    this.solid(p);
    if (this.wayOut(p)) return false;
    const q = new THREE.Vector3();
    for (let r = 0.5; r <= 4; r += 0.25) for (let k = 0; k < 16; k++) {
      const a = (k * Math.PI) / 8, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r;
      q.set(x, 0, z); this.solid(q);
      if (Math.hypot(q.x - x, q.z - z) > 0.02 || !this.wayOut(q)) continue;
      // Between things, never through the town wall.
      let wall = false;
      for (let i = 0; i <= r && !wall; i += 0.2) { const wx = p.x + Math.sin(a) * i, wz = p.z + Math.cos(a) * i; q.set(wx, 0, wz); this.siege?.solid(q, 0.3); wall = Math.hypot(q.x - wx, q.z - wz) > 0.01; }
      if (wall) continue;
      this.squeeze = { at: p.clone(), to: new THREE.Vector3(x, 0, z) };
      return true;
    }
    return false;
  }

  /** You cannot walk through anybody: you are stopped at arm's length and slip round whichever side you are nearer. */
  private roundPeople(dt: number): void {
    for (const n of this.npcs) {
      if (n.inside || !n.rig.root.visible || n.lie > 0.5 || n.task === 'down' || n.task === 'recover' || n.task === 'battle') continue;
      const dx = this.ppos.x - n.pos.x, dz = this.ppos.z - n.pos.z, d = Math.hypot(dx, dz);
      if (d >= BODY) continue;
      // Straight into them there is no side to slip to: `pface` says which way you were going, and that picks one.
      const ux = d > 0.01 ? dx / d : -Math.sin(this.pface), uz = d > 0.01 ? dz / d : -Math.cos(this.pface);
      const out = Math.min(BODY - d, 10 * dt), side = Math.sin(this.pface) * uz - Math.cos(this.pface) * ux >= 0 ? 1 : -1;
      const into = Math.max(0, -(Math.sin(this.pface) * ux + Math.cos(this.pface) * uz));
      this.ppos.x += ux * out + uz * side * into * 3 * dt;
      this.ppos.z += uz * out - ux * side * into * 3 * dt;
    }
  }

  /** With something at arm's length, the spear is drawn back through the hand until the stroke, not left sticking through it. */
  private shorten(p: number | undefined, dt: number): void {
    const held = this.player.hand.children[0];
    if (!held) return;
    let want = 0;
    const long = !!this.player.hand.userData.long;
    if (long && p === undefined && !this.aim && (this.readyAmt > 0.3 || this.guardAmt > 0.3)) {
      const foe = this.foeAhead(2.6); // the point stops at them, not through them
      if (foe) want = Math.max(0, Math.min(0.85, 2.25 - foe.distanceTo(this.ppos)));
    } else if (this.throwKind === 'stab' && p !== undefined) {
      const foe = this.foeAhead(3);
      if (foe) want = Math.max(0, Math.min(0.75, 2.3 - foe.distanceTo(this.ppos))) * (p < DRAWN.stab + 0.05 ? 1 : 0.35);
    }
    this.choke += (want - this.choke) * (1 - Math.exp(-dt * 26));
    held.position.y = -this.choke;
  }

  /** No stamina: you can sprint as long as you like. After a long run you breathe hard for a moment, nothing more. */
  private updateStamina(dt: number, wantRun: boolean): void {
    this.runFor = this.running ? this.runFor + dt : Math.max(0, this.runFor - dt * 2);
    const want = wantRun ? 0 : Math.min(1, Math.max(0, this.runFor - 8) / 10) * 0.6;
    this.tiredAmt += (want - this.tiredAmt) * Math.min(1, dt * 2);
  }

  /** Something that means to hurt you is close: Space gets you out of its way instead of into the air. */
  inFight(): boolean {
    if (this.interior || this.dead) return false;
    const near = (p: THREE.Vector3, r: number) => Math.hypot(p.x - this.ppos.x, p.z - this.ppos.z) < r;
    if (this.rival?.stage === 'stalk' && near(this.rival.n.pos, 9)) return true;
    if (this.chase3.hunting && near(this.chase3.pos, 9)) return true;
    if (this.foes.near(this.ppos, 13)) return true;
    if (this.siege?.alarm && this.siege.raiders.some((r) => r.state !== 'down' && r.state !== 'ship' && r.state !== 'hop' && near(r.pos, 9))) return true;
    return this.preds.some((p) => (p.state === 'stalk' || p.state === 'charge' || p.state === 'recover') && (p.kind === 'wolf' || p.prey === 'you') && near(p.pos, 10));
  }

  /** Spring the way you are walking, or straight back if you are standing. Breaks off a blow you have not struck yet. */
  private beginDodge(fwd: number, side: number): void {
    if (this.dodge || this.dodgeCd > 0) return;
    this.dropAim();
    if (this.throwT > 0 && this.throwKind !== 'throw' && !this.landing) return; // already following through
    const len = Math.hypot(fwd, side), f = len ? fwd / len : -1, s = len ? side / len : 0;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    this.dodge = { t: 0, dir: new THREE.Vector3(fx * f - fz * s, 0, fz * f + fx * s) };
    this.dropBlow();
    this.done.add('did-dodge');
    this.crouching = false;
    this.sound.play('cloth', { vol: 0.7, rate: 1.25 });
    this.sound.play('whoosh', { vol: 0.35, rate: 1.3 });
  }

  /** Stop a blow that has not landed. */
  private dropBlow(): void {
    if (this.throwKind === 'throw') return;
    this.landing = this.heavy = false;
    this.throwT = this.drawT = 0;
  }

  /** The stroke itself: back, perhaps held there for a heavy one, then through, landing on the way. */
  private updateBlow(dt: number): void {
    const arm = this.arm;
    // While it is on its way the body comes round onto whoever it is for. Your view stays where you put it.
    const on = this.landing ? this.foeAhead(arm.reach + 1.3) : null;
    let off = 0;
    if (on) { const a = Math.atan2(on.x - this.ppos.x, on.z - this.ppos.z) - this.yaw; off = Math.max(-0.7, Math.min(0.7, Math.atan2(Math.sin(a), Math.cos(a)))); }
    this.assist += (off - this.assist) * (1 - Math.exp(-dt * (on ? 16 : 6)));
    this.heft += ((this.throwT > 0 && (this.heavy || this.drawT > 0.08) ? 1 : 0) - this.heft) * (1 - Math.exp(-dt * 12));
    if (this.throwT <= 0) { this.heavy = false; return; }
    if (this.throwKind === 'throw') { this.throwT = Math.max(0, this.throwT - dt); return; }
    const back = BLOW_T * (1 - DRAWN[this.throwKind]);
    const was = this.throwT;
    let next = this.throwT - dt * (this.landing ? 1 : (this.heavy ? HEAVY_SLOW : 1) * arm.back);
    if (this.landing && was > back - 1e-6 && next <= back) {
      if (this.input.down.has('mouse0')) {
        // Arm back, weight on the back foot. Let go early and it is an ordinary blow.
        this.drawT += dt;
        if (this.drawT < HEAVY_HOLD) { this.throwT = back; return; }
        this.heavy = true;
        this.done.add('did-heavy');
        this.input.down.delete('mouse0');
      }
      this.drawT = 0;
      this.sound.play('whoosh', this.heavy ? { vol: 0.95, rate: 0.72 } : { vol: 0.6 });
      if (next > back - 1e-4) next = back - 1e-4;
    }
    this.throwT = Math.max(0, next);
    if (!this.landing || this.throwT >= back) return;
    // Step into it, if whoever it is for stands a little too far off.
    const foe = this.foeAhead(arm.reach + (this.heavy ? 1.4 : 0.6));
    if (foe && foe.distanceTo(this.ppos) > arm.stop) this.ppos.addScaledVector(new THREE.Vector3(Math.sin(this.pface), 0, Math.cos(this.pface)), (this.heavy ? 7 : 4) * dt);
    if (this.throwT < BLOW_T * LANDS) { this.landing = false; this.landBlow(); }
  }

  private inFront(p: THREE.Vector3, reach: number): boolean {
    const dx = p.x - this.ppos.x, dz = p.z - this.ppos.z, d = Math.hypot(dx, dz);
    return d < reach && dx * Math.sin(this.pface) + dz * Math.cos(this.pface) > d * 0.35;
  }

  private beastAhead(extra = 0): Predator | undefined {
    const r = this.arm.reach + extra;
    return this.preds.filter((p) => p.state !== 'off' && p.state !== 'dead' && this.inFront(p.pos, (p.kind === 'cat' ? 0.4 : 0) + r))
      .sort((a, b) => a.pos.distanceTo(this.ppos) - b.pos.distanceTo(this.ppos))[0];
  }

  /** Where the nearest thing you could hit in front of you is. */
  private foeAhead(reach: number): THREE.Vector3 | null {
    const all: THREE.Vector3[] = [];
    if (this.siege?.alarm) for (const r of this.siege.raiders) if (r.state !== 'down' && r.state !== 'ship' && r.state !== 'hop') all.push(r.pos);
    if (this.rival?.stage === 'stalk') all.push(this.rival.n.pos);
    if (this.chase3.on) all.push(this.chase3.pos);
    for (const f of this.foes.live()) all.push(f.pos);
    for (const p of this.preds) if (p.state !== 'off' && p.state !== 'dead') all.push(p.pos);
    return all.filter((p) => this.inFront(p, reach)).sort((a, b) => a.distanceTo(this.ppos) - b.distanceTo(this.ppos))[0] ?? null;
  }

  /** The blow arrives: on whoever is there now, which may not be who was there when you began it. */
  private landBlow(): void {
    const arm = this.arm, name = this.armName, extra = this.heavy ? 0.4 : 0.15;
    const reach = (p: THREE.Vector3) => this.inFront(p, arm.reach + extra);
    // Past the point already: all you have for them is the shaft.
    const near = this.foeAhead(arm.reach + extra), shaft = !!near && Math.hypot(near.x - this.ppos.x, near.z - this.ppos.z) < arm.inner;
    const h = this.heavy && !shaft, sharp = 1 + this.edge * 0.2, own = h ? arm.heavy : arm.hit;
    const by = (hands: number) => (name === 'hands' || name === 'stick' ? sharp * (h ? hands * 2 : hands) + own : sharp * own * (shaft ? SHAFT : 1));
    if (shaft) {
      this.sound.play('knock', { at: near!, carry: 7, vol: 0.8, rate: 0.85 });
      if (!this.done.has('did-shaft')) {
        this.done.add('did-shaft');
        this.ui.toast(`Too close: the point is past them, and only the shaft hits. <b>Step back</b>${this.inv.club ? ', or take the club (<b>X</b>)' : ''}.`);
      }
    }
    if (this.foes.strike(reach, by(14), h)) return;
    if (this.siege?.alarm && this.siege.strike(reach, by(14), h)) return;
    if (this.rival?.stage === 'stalk' && reach(this.rival.n.pos)) { this.strikeRival(by(22), h); return; }
    if (this.chase3.struck(reach)) return;
    const beast = this.beastAhead(extra);
    if (beast) { this.damagePred(beast, by(8), h); return; }
    const deer = name === 'hands' || name === 'stick' ? undefined : this.deer.find((d) => d.alive && reach(d.pos));
    if (deer) { this.impact(deer.pos, 0.9, h, 'flesh'); this.killDeer(deer, 'you'); return; } // a thrust: the spear stays in your hands
    if (this.beasts.struck(reach)) { this.jolt.hit(0.05, 0.7); return; }
    if (name === 'hands') return;
    // Nobody there. A trunk or a rock is still something to hit.
    const tip = this.front(arm.reach * 0.6), wall = this.world.colliders.find((c) => Math.hypot(c.x - tip.x, c.z - tip.z) < c.r + 0.35);
    if (!wall) return;
    this.jolt.hit(0.02, 0.5);
    this.sound.play(wall.thin ? 'knock' : 'flint', { at: tip, carry: 6, vol: 0.8, rate: wall.thin ? 0.8 : 0.7 });
    this.spray(tip.setY(this.ppos.y + 1.15), new THREE.Vector3(-Math.sin(this.pface), 0, -Math.cos(this.pface)), wall.thin ? 0x8a6a44 : 0xffd080, 7, 2.2);
  }

  /** What you would fight with this moment. */
  get armName(): ArmName {
    const i = this.inv;
    return this.armed ? 'sword' : i.club && (this.useClub || !i.spear) ? 'club' : i.spear ? 'spear' : i.stick ? 'stick' : 'hands';
  }
  private get arm(): Arm { return ARMS[this.armName]; }

  /** X: the spear or the club. */
  private swapArm(): void {
    if (this.armed || this.interior || this.throwT > 0 || this.aim) return;
    if (!this.inv.club) { this.ui.toast('You have nothing to change to. A <b>club</b> is quicker than a spear up close: press <b>C</b>.'); return; }
    if (!this.inv.spear) { this.ui.toast('You have no spear, only the club.'); return; }
    this.useClub = !this.useClub;
    this.sound.play('cloth', { vol: 0.4, rate: 1.4 });
    this.refreshHeld();
  }

  /** Something of yours connects at `p`: a held breath, a kick in the arm, and what flies off it. */
  impact(p: THREE.Vector3, up: number, heavy: boolean, on: 'flesh' | 'shield'): void {
    this.jolt.hit(heavy ? 0.11 : on === 'shield' ? 0.035 : 0.055, heavy ? 1.5 : 0.7);
    const dir = p.clone().sub(this.ppos).setY(0).normalize();
    const at = p.clone().addScaledVector(dir, -0.25).setY(p.y + up);
    this.spray(at, on === 'shield' ? dir.clone().negate() : dir, on === 'shield' ? 0xffd080 : BLOOD, (heavy ? 16 : 9) * (on === 'flesh' ? 2 : 1), heavy ? 5 : 3.4);
    if (heavy) this.spray(p.clone(), new THREE.Vector3(), 0x8a7558, 8, 2); // dust off their feet
    this.sound.play(on === 'shield' ? 'knock' : this.throwKind === 'swing' && this.throwT > 0 ? 'hit' : 'stab', { at: p, carry: 8, vol: 1, rate: (on === 'shield' ? 0.8 : 1) * (heavy ? 0.72 : 1) });
    if (heavy && on === 'flesh') this.sound.play('land', { at: p, carry: 7, vol: 0.7, delay: 0.05, rate: 0.8 });
  }

  /** Drops or splinters thrown one way from a point. */
  private spray(at: THREE.Vector3, dir: THREE.Vector3, color: number, n: number, speed: number): void {
    for (let i = 0; i < n; i++) {
      const was = this.particles.length;
      this.spark(at, color, 1);
      const p = this.particles[was];
      if (!p) return;
      p.pos.copy(at).add(new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.2));
      p.v.set((Math.random() - 0.5) * 2.6, 0.4 + Math.random() * 2, (Math.random() - 0.5) * 2.6).addScaledVector(dir, speed * (0.4 + Math.random() * 0.6));
      p.max = p.life = 0.3 + Math.random() * 0.35;
      p.size *= color === BLOOD ? 0.16 + Math.random() * 0.2 : 0.4;
      p.fall = 9;
    }
  }

  /** Play a short action on the player: `act` for `dur` seconds. */
  oneShot(act: M.Act, dur: number): void {
    this.pshot = { act, t: 0, dur };
  }

  refreshHeld(): void {
    const i = this.inv;
    const e3 = this.epoch >= 3;
    const arm = this.armName, weapon = arm === 'club' ? 'club' : i.spear ? 'spear' : null;
    if (this.aim) { M.setHeld(this.player, this.aim.what); return; }
    const carry = this.signs2.carrying;
    if (carry) { M.setHeld(this.player, CARRIED[carry]); return; }
    if (this.epoch >= 4) { // iron, from here on
      M.setHeld(this.player, this.armed && (this.siege?.alarm || !(i.bogiron || i.iron)) ? 'sword' : i.iron ? 'iron' : i.bogiron ? 'bogiron'
        : weapon ?? (i.bread ? 'bread' : i.grain ? 'sheaf' : i.stick ? 'stick' : null));
      return;
    }
    if (weapon && this.wasFight) { M.setHeld(this.player, weapon); return; }
    M.setHeld(this.player, i.digstick && this.epoch === 2 ? 'digstick'
      : e3 && i.tablet ? 'tablet' : e3 && i.copper ? 'copper' : e3 && i.ore ? 'ore' : e3 && i.stylus ? 'stylus'
        : weapon ?? (i.bread ? 'bread' : i.cooked ? 'cooked'
          : i.raw ? 'meat' : i.grain ? 'sheaf' : i.stick ? 'stick' : null));
  }

  /** The iron sword's shield, on whichever of your two looks you are wearing. */
  wearShield(): void {
    for (const r of [this.coatRig, this.hideRig]) M.setArmour(r, 'city', false);
    document.getElementById('craft-help')!.innerHTML = 'craft <kbd>R</kbd> raise shield';
  }

  /** Whether E is being held on this interaction right now. */
  working(id: string): boolean { return this.holdId === id && this.holdT > 0; }

  /* ============================================================ keys */

  private handleKeys(): void {
    const inp = this.input;
    if (this.busy) return;
    if (this.talking()) {
      if (this.crafting && inp.wasPressed('c')) { this.closeDialogue(); return; }
      for (let i = 1; i <= 9; i++) if (inp.wasPressed(String(i))) this.ui.chooseDialogue(i - 1);
      if (inp.wasPressed('escape')) this.closeDialogue();
      return;
    }
    if (this.siege?.alarm) for (let i = 1; i <= 4; i++) if (inp.wasPressed(String(i))) this.siege.command(i);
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
    if (inp.wasPressed('c')) this.craftMenu();
    if (inp.wasPressed('x')) this.swapArm();
    if (inp.wasPressed('h')) this.sendHunt();
    if (inp.wasPressed('v')) this.tend();
  }

  /** Look after yourself: salve if you have it, or something to eat. */
  private tend(): void {
    const i = this.inv;
    if (this.pshot || this.throwT > 0 || this.dodge) return;
    if (this.hp >= 99) { this.ui.toast('You are not hurt.'); return; }
    const what = i.salve ? 'salve' : i.cooked ? 'cooked' : i.bread ? 'bread' : null;
    if (!what) { this.ui.toast('Nothing to treat it with. <b>Salve</b> comes from herbs out in the wilds; cooked meat and bread help too.'); return; }
    i[what]--;
    this.hp = Math.min(100, this.hp + (what === 'salve' ? 50 : 18));
    this.oneShot(what === 'salve' ? 'gather' : 'eat', 0.9);
    this.sound.play(what === 'salve' ? 'cloth' : 'gather', { vol: 0.8 });
    this.ui.toast(what === 'salve' ? 'You work salve into the wound and tie it off.' : 'You eat, fast, on your feet.');
    this.refreshHeld();
  }

  /** The craft menu is open (C again, Esc or Done shuts it). */
  private crafting = false;

  /**
   * C: everything you can make, what each takes and how many you have, and you pick. It stays open so you can make
   * several in a row. (C used to guess what you wanted from the epoch, and made a spear when you wanted a stylus.)
   */
  private craftMenu(): void {
    if (this.interior || this.dead || this.lesson?.stage === 'practice') return;
    // In a fight there is no time to sit down with a menu: C just makes a spear, as it always did.
    if (this.siege?.alarm || this.foes.near(this.ppos, 20)) { this.craftSpear(); return; }
    const i = this.inv;
    const has = (k: keyof Inv, n = 1) => i[k] >= n;
    const need = (...parts: [keyof Inv, number, string][]) => {
      const short = parts.filter(([k, n]) => !has(k, n)).map(([, n, what]) => `${n} ${what}`);
      return short.length ? `needs ${short.join(' + ')}` : undefined;
    };
    const opts: DialogueOption[] = [];
    const recipe = (label: string, cost: string, disabled: string | undefined, make: () => boolean | void) =>
      opts.push({ label: `${label} <small>(${cost})</small>`, disabled, fn: () => { this.crafting = false; if (make()) this.closeDialogue(); else this.craftMenu(); } });
    recipe(`Spear${i.spear ? ` · have ${i.spear}` : ''}`, '1 stick + 1 flint', need(['stick', 1, 'stick'], ['flint', 1, 'flint']), () => this.craftSpear());
    if (this.epoch >= 2) recipe('Digging stick', '1 stick + 1 flint', i.digstick ? 'you have one' : need(['stick', 1, 'stick'], ['flint', 1, 'flint']), () => this.craftDigStick());
    if (this.epoch >= 3) recipe('Stylus', '1 stick', i.stylus ? 'you have one' : need(['stick', 1, 'stick']), () => this.craftStylus());
    if (this.epoch <= 3) recipe('Club', '2 sticks', i.club ? 'you have one' : need(['stick', 2, 'sticks']), () => this.craftClub());
    opts.push({ label: 'Done', fn: () => this.closeDialogue() });
    const what = (['stick', 'flint', 'clay', 'grass'] as const).filter((k) => i[k] > 0).map((k) => `${i[k]} ${k === 'grass' ? 'dry grass' : k}`).join(' · ');
    this.crafting = true;
    this.modal = true;
    this.ui.openDialogue('Craft', `You have: ${what || 'nothing to work with yet'}.<br><small>Sticks lie under trees, flint on the rocky ground. <kbd>C</kbd> or <kbd>Esc</kbd> to close.</small>`, opts);
  }

  /** True for the very first one: put the menu away and look at it. */
  private craftSpear(): boolean {
    if (this.inv.stick < 1 || this.inv.flint < 1) {
      this.ui.toast('A spear needs <b>1 stick</b> and <b>1 flint</b>.');
      return false;
    }
    this.inv.stick--;
    this.inv.flint--;
    this.inv.spear++;
    this.oneShot('knap', 1.1);
    this.refreshHeld();
    const first = this.epoch === 1 && !this.hunted && !this.done.has('firstspear') && !this.npcs.some((n) => n.role === 'hunter') && !this.foes.near(this.ppos, 20);
    if (!first) { this.ui.toast('You knap the flint to a point and bind it to the stick. <b>Spear crafted.</b>'); return false; }
    this.done.add('firstspear');
    this.sound.motif('made');
    const came = this.met ? this.comeAndSee(this.ppos, 2, 1.9, 16, 5) : [];
    const who = came.map((n) => n.name).join(' and ');
    this.ui.toast(`You knap the flint to a point and bind it to the stick. <b>Your first spear.</b>${who ? ` ${who} ${came.length > 1 ? 'come' : 'comes'} over to look at the point.` : ''}`, 'big');
    return true;
  }

  /** The nearest few with nothing better to do walk over, stand round `at` and look at it for `secs`. */
  private comeAndSee(at: THREE.Vector3, count: number, ring: number, reach: number, secs: number): Npc[] {
    const c = at.clone();
    const who = this.npcs.filter((n) => n.task === 'wander' && !n.inside && n.rig.root.visible && n !== this.dialogueNpc && n.pos.distanceTo(c) < reach)
      .sort((a, b) => a.pos.distanceTo(c) - b.pos.distanceTo(c)).slice(0, count);
    // Each from their own side, but never two on the same spot.
    const taken: number[] = [];
    for (const n of who) {
      let a = Math.atan2(n.pos.x - c.x, n.pos.z - c.z);
      for (let i = 0; i < 12 && taken.some((b) => Math.cos(a - b) > Math.cos(0.7)); i++) a += 0.7;
      taken.push(a);
      n.target = null;
      n.task = 'errand';
      n.errand = { to: new THREE.Vector3(c.x + Math.sin(a) * ring, 0, c.z + Math.cos(a) * ring), look: at, t: secs };
    }
    return who;
  }

  private craftClub(): void {
    if (this.inv.stick < 2 || this.inv.club) return;
    this.inv.stick -= 2;
    this.inv.club = 1;
    this.oneShot('knap', 1.1);
    this.ui.toast(`You break the thick end off one branch and scrape the grip with the other. <b>A club.</b> Quicker than a spear when they are on top of you, but it does not reach.${this.inv.spear ? ' <b>X</b> changes between them.' : ''}`);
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
    this.ui.toast('You lash a flint point to a stout stick. <b>Digging stick crafted.</b>');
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
    this.ui.toast('You trim a stick to a sharp, wedge-shaped tip. <b>Stylus made.</b> It presses neat marks into wet clay.');
    this.refreshHeld();
  }

  /* ============================================================ interactions */

  /** How far round (radians, 0..π) you would have to turn to face `p`: the one you are looking at wins a tie on E. */
  private offFacing(p: THREE.Vector3): number {
    if (Math.hypot(p.x - this.ppos.x, p.z - this.ppos.z) < 0.4) return 0; // on top of them there is no way to face away
    const a = Math.atan2(p.x - this.ppos.x, p.z - this.ppos.z) - this.yaw;
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
  }

  private findInteraction(): Interaction | null {
    if (this.interior) return this.interiorInteraction();
    let best: (() => Interaction) | null = null;
    let bd = Infinity;
    // While E is held, the action in progress wins so a passer-by can't interrupt it.
    const holding = this.input.down.has('e') && this.holdT > 0;
    /** `rank`, when given, orders the ones in reach (lower first) without changing what is in reach. */
    const cand = (d: number, max: number, make: () => Interaction, id?: string, rank = d) => {
      if (d >= max) return;
      const score = holding && id === this.holdId ? -100 : rank;
      if (score < bd) { bd = score; best = make; }
    };
    // Looking somebody in the face, a stick off to one side does not come first. One under your nose still does.
    const facing = this.npcs.some((n) => !n.inside && n.rig.root.visible && n.pos.distanceTo(this.ppos) < 2.6 && this.offFacing(n.pos) < 0.25);
    this.world.pickups.forEach((p, i) => {
      if (!p.active) return;
      const d = p.pos.distanceTo(this.ppos);
      if (d < 2) cand(d, 2, () => this.pickupInteraction(p, i), 'p' + i, facing ? d + 5 * Math.min(this.offFacing(p.pos), 0.5) : d);
    });
    // Nobody stops to chat with raiders this close.
    if (!this.foes.near(this.ppos, 20)) this.npcs.forEach((n, i) => {
      if (!n.inside && n.rig.root.visible && n.task !== 'startle' && n.task !== 'hunt' && n.task !== 'practice' && n.task !== 'assail' && n.task !== 'flee' && n.task !== 'battle' && n.task !== 'down' && n.task !== 'recover' && !(n.task === 'prey' && (n.phase !== 2 || n.lie > 0))) cand(n.pos.distanceTo(this.ppos) - 0.2 + 3.5 * (1 - Math.cos(this.offFacing(n.pos))), 2.4 + 3.5 * (1 - Math.cos(this.offFacing(n.pos))), () => ({ id: 'n' + i, label: `Talk to ${n.name}`, action: () => this.openNpc(n),
        alt: i === this.bitten ? this.powers.alt('patch', 'Press a med patch on the bite', () => this.days.mend(), n.pos, [n]) : undefined }), 'n' + i, n.pos.distanceTo(this.ppos) - 0.2 + 3.5 * (1 - Math.cos(this.offFacing(n.pos))) + 5 * Math.min(this.offFacing(n.pos), 0.5)); // who you look at beats a neighbour a step nearer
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
      } else if (L.skill === 'forge' && this.siege!.site.distanceTo(this.ppos) > 4.5) {
        cand(0.5, 1, () => ({ id: 'demo', label: SKILLS.forge.demo, disabled: 'go to the bloomery', action: () => {} }), 'demo');
      } else {
      const near = L.student.pos.distanceTo(this.ppos) < 4.5;
      cand(near ? -1 : 0.5, 1, () => ({
        id: 'demo', label: `${SKILLS[L.skill].demo}`, hold: SKILLS[L.skill].demoHold, act: SKILL_ACT[L.skill],
        disabled: near ? undefined : `${L.student.name} is too far away to see`,
        action: () => this.finishDemo(),
      }), 'demo');
      }
    }
    this.powers.interactions(cand);
    this.finds.interactions(cand);
    this.favors.interactions(cand);
    this.doctor.interactions(cand);
    this.crossing?.interactions(cand);
    this.preds.forEach((p, i) => {
      if (p.state === 'dead') cand(p.pos.distanceTo(this.ppos) - 0.5, 2.6, () => ({ id: 'pred' + i, label: `Skin the ${p.kind === 'cat' ? 'sabre-tooth' : 'wolf'}`, hold: 1.8, act: 'carve', action: () => this.skinPred(p) }), 'pred' + i);
    });
    for (const d of this.deer) {
      if (d.carcass) cand(d.pos.distanceTo(this.ppos) - 0.5, 2.4, () => ({ id: 'deer', label: 'Butcher the deer', hold: 1.6, act: 'carve', action: () => this.butcher(d) }), 'deer');
    }
    this.groundSpears.forEach((g, i) => {
      if (g.stuck && (g.stuck.deer || !g.stuck.dead())) return; // butchering a deer gives it back; the living keep it a moment
      cand(g.pos.distanceTo(this.ppos) - 0.3, 2.2, () => ({
        id: 'gs' + i, label: g.what === 'rock' ? 'Pick up your flint' : g.stuck ? 'Pull your spear out' : 'Pull your spear out of the ground', act: 'pull',
        action: () => this.takeDropped(g),
      }), 'gs' + i);
    });
    if (this.pack && this.epoch === 1) cand(this.pack.pos.distanceTo(this.ppos) - 0.3, 2.2, () => ({ id: 'pack', label: 'Open your pack from 2879', action: () => this.openPack() }), 'pack');
    const rv = this.rival;
    if (rv && rv.stage === 'stalk') cand(rv.n.pos.distanceTo(this.ppos) - 5, 3.2 - 5, () => ({ id: 'calm', label: `Talk ${rv.n.name} down`, action: () => this.talkDown() }), 'calm');
    const mouth = this.world.cavePos.clone().setZ(this.world.cavePos.z + 2.5);
    cand(mouth.distanceTo(this.ppos), 3.2, () => ({ id: 'cave', label: `Enter the ${here.shelter.name}`, action: () => this.enter('cave') }), 'cave');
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
    this.chase3.interactions(cand); // the kiln's coals, a bar on a door: with him on you, these first
    this.siege?.interactions(cand);
    this.signs2.interactions(cand);
    this.city5?.interactions(cand);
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
      // The fire outranks people standing beside it, but not when there is nothing you can do there yet (a greyed-out
      // "Build a fire pit" in front of the person you walked up to talk to), and less so when you are facing away from it.
      const away = 1 - Math.cos(this.offFacing(this.world.firePos));
      // The first feast is what the whole tribe came to the fire for, and they crowd round it: whoever stood between you and
      // the meat took the key ("Talk") from the feast.
      const rank = fi.id === 'feast' && !this.feasted ? -0.5 : fi.disabled ? fd + 1.5 : fd - 1.5 + away;
      // Cold stones off to one side do not come before whoever you are looking at.
      cand(rank, fi.disabled ? 4.1 : 2.6, () => fi, fi.id, facing && !this.fireLit ? rank + 5 * Math.min(this.offFacing(this.world.firePos), 0.5) : rank);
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
          if (this.god) this.dependence += 5;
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
          if (!this.god) this.trust = Math.min(100, this.trust + 10);
          else this.dependence += 6;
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
      disabled: ok ? undefined : `needs 2 copper ore (hills, ${compass(this.world.oreArea)}) + 2 sticks (${Math.min(inv.ore, 2)}/2, ${Math.min(inv.stick, 2)}/2)`,
      action: () => {
        inv.ore -= 2;
        inv.stick -= 2;
        inv.copper++;
        for (let i = 0; i < 24; i++) this.spark(this.kiln!.pos, i % 2 ? 0xff7a2a : 0x7affc0, 1);
        if (!this.smelted) {
          this.ui.toast('The kiln roars. When it cools, there is a red-gold lump in the ash where the green stone was. <b>Copper.</b> It bends instead of shattering, and it takes an edge.', 'big');
        } else this.ui.toast('<b>+1 copper</b>');
        this.smelted = true;
        this.refreshHeld();
      },
    };
  }

  private pickupInteraction(p: Pickup, i: number): Interaction {
    const names = { stick: 'sticks', grass: 'dry grass', flint: 'flint', grain: 'wild grain', clay: 'clay', ore: 'copper ore', bogiron: 'bog ore' };
    return {
      id: 'p' + i,
      label: p.kind === 'flint' ? 'Chip off flint' : p.kind === 'clay' ? 'Dig up clay' : p.kind === 'ore' ? 'Prise out the green copper ore' : p.kind === 'bogiron' ? 'Dig the rust-red bog ore out of the mud' : `Gather ${names[p.kind]}`,
      hold: p.kind === 'flint' || p.kind === 'clay' ? 0.8 : p.kind === 'ore' || p.kind === 'bogiron' ? 1.2 : undefined,
      act: p.kind === 'flint' || p.kind === 'ore' ? 'knap' : p.kind === 'clay' || p.kind === 'bogiron' ? 'dig' : 'gather',
      action: () => {
        this.world.take(p);
        this.inv[p.kind]++;
        this.refreshHeld();
      },
      // The cutter: a tree's worth of sticks, or the stone split, in a breath.
      alt: p.kind === 'stick' || p.kind === 'flint' || p.kind === 'ore' ? this.powers.alt('cutter',
        p.kind === 'stick' ? 'Cut a whole bundle of sticks with the cutter' : p.kind === 'flint' ? 'Split the flint with the cutter' : 'Cut the ore out with the cutter',
        () => { this.world.take(p); this.inv[p.kind] += p.kind === 'stick' ? 3 : 2; for (let k = 0; k < 8; k++) this.spark(p.pos, 0xffb070, 1); this.refreshHeld(); }, p.pos) : undefined,
    };
  }

  private fireInteraction(): Interaction {
    const inv = this.inv;
    const his = this.signs2.fireInteraction();
    if (his) return his;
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
          for (let i = 0; i < 3; i++) this.sound.play('knock', { at: this.world.firePos, delay: 0.3 + i * 0.28 });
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
          this.sound.play('sizzle', { at: this.world.firePos });
          if (this.cooked) this.ui.toast('The meat sizzles. <b>(+1 cooked meat)</b>');
          else {
            const came = this.comeAndSee(this.world.firePos, 6, 2.4, 30, 9);
            this.ui.toast(`The meat sizzles.${came.length ? ' The smell brings them over to the fire.' : ''}`);
          }
          this.cooked = true;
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
    if (this.epoch === 4 && this.raided && !this.siege!.alarm && !this.feasted) {
      return { id: 'feast', label: 'Call the town to the hearth and count who is left', hold: 1.5, act: 'orate', action: () => this.countTheLiving() };
    }
    if (this.city5?.broken && !this.feasted && !this.siege!.alarm) {
      return { id: 'feast', label: 'Call everyone to the fire, and say the names', hold: 1.5, act: 'orate', action: () => this.city5!.feast() };
    }
    const food = inv.cooked + inv.bread;
    if (food > 0 && (this.epoch < 4 || this.feasted)) {
      const what = inv.bread && inv.cooked ? 'food' : inv.bread ? 'flatbread' : 'cooked meat';
      return { id: 'feast', label: this.feasted || this.epoch === 3 ? `Share ${what} (${food}) with the village` : this.epoch === 2 ? 'Share the first bread with the village' : 'Share the feast with the tribe', act: 'toss', action: () => this.feast() };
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
        action: () => { inv.stick--; this.fuel = Math.min(100, this.fuel + 30); this.sound.play('knock', { at: this.world.firePos, delay: 0.35 }); this.refreshHeld(); },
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
    // A fire lit with the lighter is one Sovereign may put out (sovereign2.ts); one lit by hand he leaves.
    if (how === 'tech') this.done.add(`tech:fire:${this.epoch}`); else this.done.delete(`tech:fire:${this.epoch}`);
    this.fuel = Math.max(this.fuel, 70);
    for (let i = 0; i < 40; i++) this.spark(this.world.firePos, i % 2 ? 0xff9a2a : 0xffe27a, 1);
    if (how === 'tech') this.sound.play('lighter', { vol: 0.7 });
    this.sound.play('ignite', { at: this.world.firePos, vol: 1, carry: 8, delay: how === 'tech' ? 0.2 : 0 });
    if (by !== 'you') {
      this.ui.toast(`<b>${by.name}</b> strikes flint and rekindles the fire. The knowledge lives on without you.`);
      return;
    }
    const first = !this.everLit;
    this.everLit = true;
    this.fireSat = true;
    if (first) this.sound.triumph();
    if (how === 'flint') {
      this.inv.flint--;
      if (first) {
        this.trust = Math.min(100, this.trust + 30);
        this.addAwe(4);
        this.ui.toast('Sparks catch the dry grass… <b>FIRE.</b> The tribe cries out and backs away, then slowly creeps closer. They saw you do it with stones they could pick up themselves. (+30 Trust)', 'big');
        this.startleAtFire(false);
      }
    } else {
      this.lighterCharge = Math.max(0, this.lighterCharge - 1);
      if (this.witnessed(this.world.firePos)) this.diverge('lighter');
      this.dependence += first ? 15 : 3;
      this.addAwe(first ? 30 : 4);
      this.envy = Math.min(100, this.envy + (first ? 12 : 2));
      for (let i = 0; i < 60; i++) this.spark(this.world.firePos, 0x9ffbff, 3);
      if (first) this.ui.toast('You thumb the lighter. A blue-white tongue of plasma licks the grass and it goes up at once. <b>FIRE.</b> The tribe falls to its knees. Nobody here will ever think they could do that themselves.', 'big');
      if (first) this.startleAtFire(true);
      else for (const n of this.npcs) if (n.pos.distanceTo(this.world.firePos) < 10 && !n.inside) n.flinch = 0.7; // still makes them jump
      if (this.lighterCharge === 0) this.later(() => this.ui.toast('The lighter sputters, flickers and goes cold. <b>Its charge is spent.</b> From now on it is a lump of metal, and fire comes from flint.'), first ? 1800 : 0);
      else if (this.lighterCharge === 1) this.ui.toast('The lighter\'s charge strip blinks red: <b>one light left.</b>');
    }
    this.refreshHeld();
  }

  private fireShadowT = 0;

  private updateFire(dt: number): void {
    const f = this.fire;
    if (this.fireLit) {
      this.fuel -= dt * (0.75 + 0.6 * this.days.wet);
      if (this.fuel <= 0) {
        this.fuel = 0;
        this.fireLit = false;
        this.sound.play('fireOut', { at: this.world.firePos, carry: 5 });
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
    f.light.intensity = this.fireLit ? (10 + night * 17) * size * flicker : 0;
    // The fire's shadow is six more renders of everything near it. In daylight the sun's shadow does the work, so it
    // fades in at dusk (shadow.intensity, no shader recompile) and is only redrawn while it shows and you are near;
    // from further off it refreshes twice a second.
    const sh = f.light.shadow, dusk = this.fireLit ? smoothstep(0.5, 0.85, night) : 0;
    sh.intensity = dusk;
    const near = this.camera.position.distanceTo(this.world.firePos) < 60;
    this.fireShadowT += dt;
    sh.autoUpdate = dusk > 0.01 && near;
    if (dusk > 0.01 && !near && this.fireShadowT > 0.5) { sh.needsUpdate = true; this.fireShadowT = 0; }
    (f.glow.material as THREE.MeshBasicMaterial).opacity = this.fireLit ? (0.02 + night * 0.12) * flicker : 0;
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

  /** Evening and night with the Epoch I fire burning: the ring round it is there to sit in. */
  private hearthTime(): boolean {
    return this.mode === 'play' && this.epoch === 1 && this.fireBuilt && this.fireLit && !this.interior && (this.isNight() || this.phase > NIGHT_START - 0.03);
  }

  /** The hearth's spots, made again only when the fire comes, goes or moves. */
  private hearthSpots(): void {
    const f = this.world.firePos, on = this.epoch === 1 && this.fireBuilt;
    this.spots.place('hearth', on ? `${f.x.toFixed(2)},${f.z.toFixed(2)}` : '', () => (on ? hearthRing(f, (x, z) => this.world.nav.open(x, z)) : []));
  }

  /** Still in the seat (or on the way to it): nobody has to hand a spot back when they are called off to something else. */
  private readonly stillSeated = (who: object, s: Spot): boolean => {
    const n = who as Npc;
    return n.seat === s && n.task === 'wander' && !n.inside;
  };

  /** Whether they are in their seat by the fire now, settled (not walking to it). */
  private seated(n: Npc): boolean {
    const s = n.seat;
    return !!s && s.holder === n && n.task === 'wander' && !n.target && Math.hypot(n.pos.x - s.pos.x, n.pos.z - s.pos.z) < 0.6;
  }

  /** A howl from the hills: everyone sitting at the fire looks up toward it, one after another, then back to the flames. */
  private heardHowl(at: THREE.Vector3[]): void {
    const f = this.world.firePos;
    let best: THREE.Vector3 | null = null, bd = Infinity;
    for (const p of at) { const d = p.distanceToSquared(f); if (d < bd) { bd = d; best = p; } }
    if (!best) return;
    const to = best.clone().setY(best.y + 0.6);
    for (const n of this.npcs) if (this.seated(n)) n.glance = { at: to, delay: 0.15 + Math.random() * 0.7, t: 2.2 + Math.random() * 1.5 };
  }

  private homePoint(n?: Npc): THREE.Vector3 {
    if (n) {
      if (this.hearthTime() && n.role !== 'soldier') {
        this.hearthSpots();
        // Another place round the ring than the one they just got up from.
        const s = this.spots.claim('hearth', n, n.pos, this.stillSeated, n.seat);
        n.seat = s;
        if (s) return s.pos.clone();
      } else if (n.seat) { this.spots.release(n); n.seat = null; }
    }
    const night = this.isNight();
    const c = night ? (this.fireLit ? this.world.firePos : this.world.cavePos.clone().setZ(this.world.cavePos.z + 2)) : this.world.camp;
    const r = night ? 3.2 : 9;
    return this.openSpot(c, night ? 1.6 : 0, night ? 1.6 + r : r);
  }

  /** Somewhere to stand between two distances of `c`: not inside a house, nor in among the ox team and its cart. */
  private openSpot(c: THREE.Vector3, min: number, max: number): THREE.Vector3 {
    const p = new THREE.Vector3();
    // Ten tries in the ring, then ten a little further out: a home beside where the cart stands could otherwise send
    // someone back into the team (the last try is kept when nothing is free).
    for (let i = 0; i < 20; i++) {
      const a = Math.random() * TAU, d = min + Math.random() * (max - min) + (i < 10 ? 0 : 4);
      p.set(c.x + Math.cos(a) * d, 0, c.z + Math.sin(a) * d);
      if (this.world.nav.open(p.x, p.z) && !this.beasts?.inTeam(p.x, p.z)) break;
    }
    return p;
  }

  private updateNpc(n: Npc, dt: number): void {
    let moving = false;
    n.slip = Math.max(0, n.slip - dt);
    const go = (t: THREE.Vector3, sp = n.speed, reach = 0.4): boolean => {
      const left = Math.hypot(t.x - n.pos.x, t.z - n.pos.z);
      if (left < reach) return true;
      if (this.city5) sp *= this.city5.plague.pace(n);
      // Through a doorway they go straight: the house they are stepping into is what the way round would avoid.
      const door = (n.task === 'shelter' && (n.phase === 2 || n.phase === 4)) || n.slip > 0;
      if (!door && !this.world.nav.steer(n, n.pos, t, _step)) {
        // As near as anyone can get. Good enough for a stroll, or if the place itself is solid.
        if (n.task === 'wander' || left < reach + 3) return true;
      }
      const w = door ? t : _step;
      let dx = w.x - n.pos.x, dz = w.z - n.pos.z;
      const d = Math.hypot(dx, dz);
      // Somebody in the way, or a corner that will not let them by: think again, and if that fails sidestep it.
      const u = this.detours.get(n) ?? { x: n.pos.x, z: n.pos.z, t: 0, left: 0, dir: 1, tries: 0 };
      this.detours.set(n, u);
      if ((u.t += dt) > 0.7) {
        const far = Math.hypot(n.pos.x - u.x, n.pos.z - u.z);
        if (u.left <= 0 && far < Math.min(sp * 0.2, left * 0.5)) {
          this.world.nav.forget(n);
          if (u.tries > 5) { n.slip = 1.1; u.tries = 0; } // wedged: better squeezed past a corner than running on the spot
          else if (++u.tries > 1) { u.dir = -u.dir; u.left = Math.min(1.6, 0.4 + u.tries * 0.2); }
        } else if (far > sp * 0.4) u.tries = 0;
        u.x = n.pos.x; u.z = n.pos.z; u.t = 0;
      }
      if (u.left > 0) { u.left -= dt; const x = dx; dx = dx * 0.2 - dz * u.dir; dz = dz * 0.2 + x * u.dir; }
      // Not into the picture between the camera and whoever you are talking to: along its edge and round, not through.
      if (this.shotLane && n !== this.talkTo) {
        const to = this.outOfShot(t.x, t.z);
        if (to && n.task === 'wander') { n.target = null; return true; } // where they meant to stand is in the shot: they stop short
        // Somewhere on the far side of it: round behind the camera, not along its edge to the point nearest there and
        // back and forth on that spot.
        const via = this.roundShot(n.pos.x, n.pos.z, t.x, t.z);
        if (via) { dx = via.x - n.pos.x; dz = via.z - n.pos.z; }
        const o = this.outOfShot(n.pos.x + dx * 0.01, n.pos.z + dz * 0.01, 0.35);
        if (o) {
          // Heading in: only the part of the step that runs along the edge, and out if already over it.
          const ox = o.x - n.pos.x, oz = o.z - n.pos.z, ol = Math.hypot(ox, oz) || 1;
          const inward = -(dx * ox + dz * oz) / ol;
          if (inward > 0) { dx += (ox / ol) * inward; dz += (oz / ol) * inward; }
          if (this.outOfShot(n.pos.x, n.pos.z)) { dx += (ox / ol) * d; dz += (oz / ol) * d; }
        }
      }
      const s = Math.min(d, sp * dt);
      const l = Math.hypot(dx, dz) || 1;
      n.pos.x += (dx / l) * s;
      n.pos.z += (dz / l) * s;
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
    slide(n.pos, n.shove, dt);
    n.hop = 0;
    n.air = 0;
    let fear = 0, kneel = 0, squat = 0, guard = 0, sit = 0, warm = 0;
    if (n.glance) { if (n.glance.delay > 0) n.glance.delay -= dt; else if ((n.glance.t -= dt) <= 0) n.glance = null; }
    let jabP: number | undefined;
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
        // Staring at the stranger, or turned to them, in among the ox team as it is yoked or loaded: out of the way first.
        if (!n.target && this.beasts?.inTeam(n.pos.x, n.pos.z, 0)) { n.gawk = 0; n.wait = 0; n.target = this.homePoint(n); }
        // The fire is out, or it is morning: whoever sits by it gets up soon after, and goes about the day.
        if (n.seat && (n.seat.holder !== n || !this.hearthTime())) {
          if (n.seat.holder === n) this.spots.release(n);
          n.seat = null;
          if (!n.target) n.wait = Math.min(n.wait, 1 + Math.random() * 4);
        }
        const seated = this.seated(n);
        // Standing in the picture while you talk to someone else: a few steps aside.
        if (this.shotLane && n !== this.talkTo && !n.target) {
          const o = this.outOfShot(n.pos.x, n.pos.z);
          if (o) { n.gawk = 0; n.wait = 0; n.target = o; }
        }
        if (n.gawk > 0) {
          // Stopped dead to stare at the stranger.
          n.gawk -= dt;
          n.target = null;
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 5 * dt);
          break;
        }
        // You walk up to them, looking at them: they stop and turn to you, instead of strolling off as you get there.
        // (From a seat by the fire they stay down and only turn their heads: see eyesOf.)
        if (!seated && this.mode === 'play' && this.met && !this.dead && !this.shotLane && !this.foes.near(this.ppos, 25) && !this.siege?.alarm && n.pos.distanceTo(this.ppos) < 3.4 && this.offFacing(n.pos) < 0.6) {
          n.target = null;
          n.wait = Math.max(n.wait, 1.5);
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 4 * dt);
          break;
        }
        if (n.role === 'firekeeper' && this.fireBuilt) {
          if (!this.fireLit && !this.signs2.holds('fire')) { n.task = 'relight'; n.phase = 0; break; }
          if (this.fuel < 55) {
            const tree = this.world.nearestTree(n.pos);
            const off = n.pos.clone().sub(tree).setY(0).normalize().multiplyScalar(1.3);
            n.task = 'tend'; n.phase = 0; n.target = tree.clone().add(off);
            break;
          }
        }
        if (n.target) {
          if (go(n.target)) {
            n.target = null;
            // A seat by the fire is kept a good while; anywhere else, a few seconds.
            const sat = n.seat?.holder === n;
            n.wait = sat ? 45 + Math.random() * 55 : 2 + Math.random() * 5;
            if (sat) n.sawYouCome = Math.hypot(this.ppos.x - this.world.firePos.x, this.ppos.z - this.world.firePos.z) < 9;
          }
        } else if ((n.wait -= dt) <= 0 || this.beasts?.inTeam(n.pos.x, n.pos.z, 0)) {
          // (Or the ox team has drawn up round where they stood: they move off rather than stand in among it.)
          n.target = n.role === 'soldier' && this.siege && this.mode === 'play' ? this.siege.post(n) : this.homePoint(n);
        } else if (seated) {
          // In their place at the fire: down on the ground or on their heels, facing the flames.
          const s = n.seat!;
          if (s.kind === 'sit') sit = 1; else squat = 1;
          if (s.kind === 'warm') warm = 1;
          n.face = lerpAngle(n.face, s.face, 4 * dt);
          // You come in to the fire from out in the dark: they look round at you, then back at the flames.
          const you = Math.hypot(this.ppos.x - this.world.firePos.x, this.ppos.z - this.world.firePos.z);
          if (you < 9 && !n.sawYouCome) { n.sawYouCome = true; if (!this.dead) n.glance = { at: null, delay: 0.1 + Math.random() * 0.8, t: 2.5 + Math.random() * 1.5 }; }
          else if (you > 13) n.sawYouCome = false;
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
        // Standing between you and the cave, stick raised higher the closer you come.
        const d = n.pos.distanceTo(this.ppos);
        if (this.dialogueNpc !== n) n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 6 * dt);
        // Stick up and back, the free hand out to ward you off: braver at range, more afraid as you come close.
        const close = 1 - smoothstep(3, 16, d);
        guard = 0.75 - 0.25 * close;
        fear = 0.1 + 0.4 * close;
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
        if (!this.met && n.held === 'stick') fear = 0.3; // still holding the stick where you can see it
        if (d > 2.7) {
          if (this.interior || d > 50 || (n.timer -= dt) <= 0) { this.giveUpApproach(n); break; }
          go(this.ppos, d > 10 ? n.speed * 1.5 : n.speed * (this.met ? 1 : 0.7), 2.4);
        } else {
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 8 * dt);
          // They wait for you to finish what your hands are doing.
          if (this.handsFree()) this.npcSpeaksFirst(n);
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
            if (!this.fireLit && !this.signs2.holds('fire')) this.lightFire(n);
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
      case 'prey': {
        const r = this.days.prey(n, dt, go);
        fear = r.fear; squat = r.squat; jabP = r.jabP;
        if (r.moving) moving = true;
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
      case 'battle': {
        const r = this.siege!.soldier(n, dt, go);
        guard = r.guard; jabP = r.jabP;
        break;
      }
      case 'defend': {
        const r = this.foes.defender(n, dt, go);
        guard = r.guard; jabP = r.jabP;
        break;
      }
      case 'ill': {
        if (this.mode !== 'play' || !this.city5) { n.task = 'wander'; n.lie = 0; break; }
        const r = this.city5.plague.npc(n, dt, go);
        squat = r.squat; fear = r.fear;
        break;
      }
      case 'down':
        n.timer = Math.min(0.8, n.timer + dt);
        break;
      case 'recover':
        // Up off the ground again, slowly.
        n.timer += dt;
        if (n.timer > 1.6) { n.task = 'wander'; n.target = null; n.wait = 3; }
        break;
      case 'errand': {
        const e = n.errand;
        if (!e || (this.mode !== 'play' && !(this.mode === 'end' && this.finale))) { n.task = 'wander'; n.errand = null; break; }
        if (this.dialogueNpc === n) break;
        fear = e.fear ?? 0;
        const via = e.route && n.pos.distanceTo(e.to) > 2 ? e.route.next(n.pos, _via) : null;
        // The streets are mapped by the metre and the ground underfoot more finely, so the next corner of the way can sit in a
        // spot the finer map calls solid, and `go` gives up on it. Then on toward where they are going, the fine map's own way,
        // until the streets lead on: not standing there for good.
        if (via && go(via, e.run ? 4.8 : n.speed, 0)) go(e.to, e.run ? 4.8 : n.speed, 0.5);
        if (via) e.t -= dt * 0.15;
        else if (go(e.to, e.run ? 4.8 : n.speed, 0.5)) {
          n.face = lerpAngle(n.face, Math.atan2(e.look.x - n.pos.x, e.look.z - n.pos.z), 6 * dt);
          kneel = e.kneel ?? 0;
          squat = e.squat ?? 0;
          if (e.carry && n.held !== e.carry) this.setNpcHeld(n, e.carry);
          if (e.act) { n.act = e.act; n.work = 1 + this.elapsed; }
          e.t -= dt;
        } else e.t -= dt * 0.15; // never forever: something may be in the way
        if (e.t <= 0) {
          if (e.carry) this.setNpcHeld(n, this.roleItem(n.role));
          n.errand = null; n.task = 'wander'; n.target = null; n.wait = 1 + Math.random() * 2;
          e.then?.();
        }
        break;
      }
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
          // The spot may be inside something (a wall, the well): where they have got to after a few seconds will do.
          if (go(L.spot, n.speed * 1.4, 0.3) || (L.wait += dt) > 4) { L.wait = 0; this.beginPractice(); }
        } else {
          n.work = 1 + this.elapsed;
          n.act = SKILL_ACT[L.skill];
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z) + 0.6, 8 * dt);
        }
        break;
      }
    }

    let talk = 0;
    if (this.dialogueNpc === n) {
      // Hands full of a raised stone, or of work, do not wave about.
      this.sayT = Math.max(0, this.sayT - dt);
      talk = this.sayT > 0 && n.work <= 0 ? 1 - guard : 0;
      if (this.bowed) kneel = 1;
      n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 10 * dt);
    }
    // Stepping through the cave mouth or a doorway goes past the colliders that keep everyone else out.
    const threshold = (n.task === 'shelter' && (n.phase === 2 || n.phase === 4)) || n.lie > 0.5;
    // Nobody stands inside anybody else.
    if (!threshold && this.mode === 'play' && n.task !== 'battle' && n.task !== 'down') {
      for (const o of this.npcs) {
        if (o === n || o.inside || o.lie > 0.5) continue;
        const dx = n.pos.x - o.pos.x, dz = n.pos.z - o.pos.z, d = Math.hypot(dx, dz);
        if (d < 0.66 && d > 0.001) { const k = ((0.66 - d) / d) * Math.min(1, dt * 5); n.pos.x += dx * k; n.pos.z += dz * k; }
      }
      // Nor inside you: they give way if they walked into you, or if a dodge left you on top of them.
      if (!this.interior && !this.dead && n.lie < 0.5) {
        const dx = n.pos.x - this.ppos.x, dz = n.pos.z - this.ppos.z, d = Math.hypot(dx, dz);
        if (d < BODY) {
          const k = (BODY - d) * Math.min(1, dt * 5);
          n.pos.x += (d > 0.01 ? dx / d : Math.sin(this.pface)) * k;
          n.pos.z += (d > 0.01 ? dz / d : Math.cos(this.pface)) * k;
        }
      }
    }
    if (!threshold) { if (n.slip <= 0) this.world.resolve(n.pos, 0.35); this.siege?.solid(n.pos, 0.35); }
    n.pos.y = heightAt(n.pos.x, n.pos.z);
    if (n.task !== 'watch' && n.task !== 'practice' && n.task !== 'startle' && n.task !== 'guard') n.crouch = 0;
    const ease = 1 - Math.exp(-dt * 5);
    n.fear += (fear - n.fear) * ease;
    n.talk += (talk - n.talk) * (1 - Math.exp(-dt * 6));
    n.kneel += (kneel - n.kneel) * (1 - Math.exp(-dt * 3.5));
    n.squat += (squat - n.squat) * (1 - Math.exp(-dt * 2.5));
    n.sit += (sit - n.sit) * (1 - Math.exp(-dt * 2));
    n.warm += (warm - n.warm) * (1 - Math.exp(-dt * 2));
    n.guard += (guard - n.guard) * (1 - Math.exp(-dt * 8));
    n.rig.root.position.copy(n.pos);
    n.rig.root.position.y -= n.crouch * M.CROUCH_DROP * n.rig.root.scale.y;
    n.rig.root.position.y += n.hop;
    n.rig.root.rotation.y = n.face;
    {
      // Knocked flat on their back in the raid, or getting up from it; or the wolf has them.
      const lie = n.task === 'down' ? smoothstep(0, 0.7, n.timer) : n.task === 'recover' ? 1 - smoothstep(0, 1.5, n.timer) : smoothstep(0, 1, n.lie);
      n.rig.root.rotation.order = 'YXZ';
      n.rig.root.rotation.x = -lie * Math.PI / 2 * 0.96;
      n.rig.root.position.y += lie * 0.16;
    }
    // The rival's swing: wind-up to 0.5 of the motion, then the blow and recovery after it lands.
    const rv = this.rival;
    let swingP: number | undefined;
    if (rv && rv.n === n && n.task === 'assail') {
      if (rv.wind > 0) swingP = Math.min(0.5, (rv.wind / 0.55) * 0.5);
      else if (rv.wind < 0 && rv.swung) swingP = 0.5 + ((rv.wind + 0.7) / 0.7) * 0.5;
    }
    M.animateHuman(n.rig, n.walkT, moving ? 1 : 0, dt, swingP === undefined ? n.work : 0, {
      crouch: n.crouch, act: n.act, run: npcRun(n.gait), swingP, hit: n.flinch,
      talk: n.talk, air: n.air, fear: n.fear, kneel: n.kneel, squat: n.squat, sit: n.sit, warm: n.warm, guard: n.guard, jabP,
      mood: this.moodOf(n), lookAt: this.eyesOf(n),
    });
    this.updateLabel(n);
  }

  /** What shows on their face, when what they are doing doesn't already decide it (models.ts). */
  private moodOf(n: Npc): Mood {
    if (this.rival?.n === n) return 'angry';
    if (n.task === 'guard') return 'angry';
    if (n.task === 'prey') return n.phase === 0 ? 'calm' : n.phase === 6 ? 'angry' : n.phase === 3 ? 'curious' : 'afraid';
    if (this.bitten >= 0 && this.npcs[this.bitten] === n) return this.fireLit ? 'glad' : 'sad';
    if (this.dialogueNpc === n) return this.sayMood;
    if (n.task === 'startle' || n.task === 'approach') return 'curious';
    if (n.task === 'ill' || this.food < 15) return 'sad';
    if (this.fireLit && (n.squat > 0.4 || n.sit > 0.4)) return 'glad';
    return 'calm';
  }

  private readonly gazeAt = new THREE.Vector3();
  /** Who or what they are looking at: you, when you are close or talking to them. People at work mind their hands. */
  private eyesOf(n: Npc): THREE.Vector3 | null {
    if (this.interior && !n.inside) return null;
    if (this.seated(n) && this.dialogueNpc !== n) {
      // At the fire: whatever made them look round, then the flames again.
      const g = n.glance;
      if (g && g.delay <= 0) return g.at ?? this.player.helm.getWorldPosition(this.gazeAt);
      // You stand right by them: up at you.
      if (n.pos.distanceToSquared(this.ppos) < 9) return this.player.helm.getWorldPosition(this.gazeAt);
      return n.seat!.look;
    }
    const near = n.pos.distanceToSquared(this.ppos);
    const watching = this.dialogueNpc === n || n.task === 'guard' || n.task === 'approach' || n.task === 'startle' || this.rival?.n === n;
    if (!watching && (n.work > 0 || near > 49)) return null;
    if (near > 900) return null;
    return this.player.helm.getWorldPosition(this.gazeAt);
  }

  /** You look at whoever you are talking to, and at whatever is hunting you. */
  private yourEyes(): THREE.Vector3 | null {
    if (this.dialogueNpc) return this.dialogueNpc.rig.helm.getWorldPosition(this.gazeAt);
    let best = 14, at: THREE.Vector3 | null = null;
    for (const p of this.preds) { const d = p.pos.distanceTo(this.ppos); if (d < best) { best = d; at = p.pos; } }
    return at ? this.gazeAt.copy(at).setY(at.y + 0.6) : null;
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
    // On your way out of a land its people let you go: nobody comes over to ask who you are, or for something.
    if (this.arrival || this.dead || this.mode !== 'play' || this.days.busy() || this.leaving || this.crossing?.holds) return;
    this.panicT = Math.max(0, this.panicT - dt);
    if (!this.seen && !this.met) {
      if (this.interior) return;
      const r = (this.dressed === 'coat' ? 36 : 24) * (this.crouching ? 0.55 : 1);
      let spotter: Npc | null = null, best = r;
      for (const n of this.npcs) {
        if (n.inside || !n.rig.root.visible || n.task === 'hunt' || n.task === 'prey') continue;
        const d = n.pos.distanceTo(this.ppos);
        if (d < best) { best = d; spotter = n; }
      }
      if (spotter) this.spotted(spotter);
      return;
    }
    if ((this.askT -= dt) > 0) return;
    this.askT = this.met ? 20 : 12; // look again soon if nobody can come right now
    if (this.talking() || this.lesson || this.busy || this.coaching() || this.rival || this.interior || this.foes.raid || this.chase3.on) return;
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
    // Somebody with a favor to ask comes before small talk.
    const fav = this.favors.pitch(pool);
    if (fav) { this.approach(fav.n, fav.text); this.askT = 90; return; }
    const n = pool[Math.floor(Math.random() * pool.length)];
    this.approach(n, this.askLine(n));
    this.askT = 80 + Math.random() * 70;
  }

  private spotted(spotter: Npc): void {
    this.seen = true;
    const coat = this.dressed === 'coat';
    this.sound.play(coat && this.epoch === 1 ? 'shriek' : coat ? 'gasp' : 'call', { at: spotter.pos, vol: 1, carry: 16, rate: coat && this.epoch === 1 ? this.voice(spotter) ** 0.4 : this.voice(spotter) });
    if (coat && this.epoch === 1) {
      // Panic: they scatter into the cave, and the two nearest stand their ground with sticks.
      const near = this.npcs.filter((o) => !o.inside && o.rig.root.visible && o.task !== 'hunt' && o.pos.distanceTo(this.ppos) < 55)
        .sort((a, b) => a.pos.distanceTo(this.ppos) - b.pos.distanceTo(this.ppos));
      const guards = [spotter, ...near.filter((o) => o !== spotter)].slice(0, 2);
      this.panicT = 45;
      for (const o of near) if (o !== spotter) this.sound.play('gasp', { at: o.pos, vol: 0.7, carry: 12, delay: 0.3 + o.pos.distanceTo(spotter.pos) * 0.03, rate: this.voice(o) });
      for (const o of near) this.scareNpc(o, guards.includes(o) ? 'guard' : 'shelter', o.pos.distanceTo(spotter.pos) * 0.03);
      const who = guards.length > 1 ? `${guards[0].name} and ${guards[1].name} stay out front` : `${guards[0].name} stays out front`;
      this.ui.toast(`<b>${spotter.name}</b> sees you and shrieks. The tribe scatters into the cave. ${who}, sticks held out. Nothing in this valley shines like your coat.`, 'big');
      return;
    }
    for (const o of this.npcs) if (o !== spotter && o.task === 'wander' && o.pos.distanceTo(this.ppos) < 55) o.gawk = 5 + Math.random() * 6;
    this.approach(spotter, null);
    const place = this.epoch === 1 ? 'tribe' : this.epoch === 2 ? 'village' : this.epoch === 3 ? 'town' : 'city';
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

  approach(n: Npc, ask: string | null): void {
    if (this.leaving) return;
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
    const asc = this.god, you = asc ? 'Sky-one' : 'Stranger';
    const now: string[] = [];
    if (this.isNight() && !this.fireLit && this.done.has('wolves')) now.push(`"${you}… you hear them? Wolves. Come in${here.shelter.kind === 'cave' ? ' the cave' : 'side'}. Outside, they eat you."`);
    if (this.done.has('cat') && !this.isNight()) now.push('"You go on the big grass? The cat with the long teeth is there. It takes our deer. It takes people too."');
    if (!this.fireBuilt && (this.inv.stick > 0 || this.inv.grass > 0)) now.push('"Why you carry sticks and dry grass? For a bed?"');
    if (this.fireBuilt && !this.everLit) now.push('"You put sticks in the stone ring. Why? What happens now?"');
    if (this.everLit && !this.npcs.some((o) => o.knowsFire) && !n.knowsFire) now.push('"The hot light. Show me how the stones bite. I want to make it too."');
    if (this.inv.spear > 0 && !this.npcs.some((o) => o.role === 'hunter')) now.push('"Your stick has a stone tooth. It kills better? Show me."');
    if (this.food < 30) now.push(`"Bellies are empty, ${you}. You hunt with us? You are clever."`);
    if (asc) now.push(`"${you}. The deer run from us. Make them come to us?"`, `"${you}, are you hungry? Do sky-people eat?"`);
    const hurt = this.npcs[this.bitten];
    if (hurt && !this.everLit) now.push(n === hurt ? '"Cold. The tooth is still in my arm. It is cold, cold."' : `"${hurt.name} shakes all night. We lie on both sides. It does not help. You know what helps?"`);
    if (this.days.hunt === 'over' && this.done.has('hunted1') && !this.everLit && !this.done.has('blackdead')) now.push('"The black one is not like the others. It is not hungry. It comes anyway."');
    if (this.done.has('edge')) now.push('"The black one looked at the fire and went away. I think about its face. I laugh."');
    if (this.days.wet > 0.5) now.push('"Sky water. Good for grass. Bad for bones."');
    now.push(...this.signs1.lines());
    now.push(...this.signs2.lines());
    if (this.days.herd.length) now.push(`"The big ones walk to the water. My mother's mother saw them. You do not stand in front."`);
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
    if (this.foes.raid || this.foes.near(n.pos, 16)) return true; // raiders in the camp
    if (this.siege?.alarm) return true; // the horn has gone up: indoors, everyone who is not in the line
    // Inside the firelight they feel safe: the wolves will not come in there.
    const lit = this.fireLit && n.pos.distanceTo(this.world.firePos) < 9;
    if (!lit && this.predatorNear(n.pos, n.inside ? 22 : 16)) return true;
    if (this.days.indoors(n)) return true;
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

  beginShelter(n: Npc): void {
    n.scared = this.predatorNear(n.pos, 16) || !!this.siege?.alarm || !!this.foes.raid;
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
  unshelter(n: Npc): void {
    if (n.rig.root.parent !== this.outdoor) {
      this.outdoor.add(n.rig.root);
      n.rig.root.rotation.set(0, n.face, 0);
    }
    if (n.inside || (n.task === 'shelter' && n.phase >= 2)) n.pos.copy(this.shelterFor(n).door);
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
      this.sound.play('gasp', { at: n.pos, vol: 0.8, carry: 7, delay: n.timer + 0.1, rate: this.voice(n) });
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

  roleItem(r: Role): M.ItemKind | null {
    return r === 'hunter' ? 'spear' : r === 'farmer' ? 'digstick' : r === 'scribe' ? 'tablet' : r === 'smith' ? 'copper'
      : r === 'ironsmith' ? 'iron' : r === 'soldier' ? 'ironspear' : r === 'physician' ? 'pot' : r === 'teacher' ? 'tablet' : null;
  }

  setNpcHeld(n: Npc, k: M.ItemKind | null): void {
    n.held = k;
    M.setHeld(n.rig, k);
  }

  /** Whether a tree stands between the camera and `n` (checked a few times a second): their name is not shown through it. */
  private behindTree(n: Npc): boolean {
    const c = (n as Npc & { hid?: { t: number; v: boolean } });
    if (c.hid && this.elapsed - c.hid.t < 0.25) return c.hid.v;
    const ax = this.camera.position.x, az = this.camera.position.z, bx = n.pos.x, bz = n.pos.z;
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    let v = false;
    if (L2 > 4) for (const t of this.world.trees) {
      const u = ((t.x - ax) * dx + (t.z - az) * dz) / L2;
      if (u < 0.05 || u > 0.92) continue;
      const qx = ax + dx * u - t.x, qz = az + dz * u - t.z;
      if (qx * qx + qz * qz < 1.1 * 1.1) { v = true; break; }
    }
    c.hid = { t: this.elapsed, v };
    return v;
  }

  /** Not private: a playtest picture framed from elsewhere places the names again for its own camera. */
  updateLabel(n: Npc): void {
    const el = n.label;
    if (this.mode !== 'play' || this.talking() || !n.rig.root.visible || n.rig.root.parent !== this.outdoor) { el.style.display = 'none'; return; }
    // Just over their own head, wherever it is: standing, crouched or kneeling.
    const p = n.rig.helm.getWorldPosition(_lbl).setY(Math.max(_lbl.y, n.pos.y + 0.8) + 0.3).project(this.camera);
    const far = n.pos.distanceTo(this.ppos) > 22;
    if (p.z > 1 || far || this.behindTree(n)) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.transform = `translate(-50%,-100%) translate(${((p.x + 1) / 2) * innerWidth}px,${((1 - p.y) / 2) * innerHeight}px)`;
    const icon = this.rival?.n === n && this.rival.stage !== 'flee' ? '😠 ' : n.task === 'guard' ? '❗ ' : n.task === 'approach' ? '💬 ' : n.task === 'watch' || n.task === 'practice' ? '👀 ' : ROLE_ICON[n.role] || (n.knowsFire && this.epoch === 1 ? '✦ ' : '');
    const html = `${icon}${n.name}`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* ---------------------------------------------------------- dialogue */

  /** The first thing one of the first tribe says to you, if they have something of their own for it. */
  private greeting(n: Npc): string | null {
    if (this.epoch !== 1 || this.god || this.everLit || this.isNight() || n.task === 'watch' || this.npcs[this.bitten] === n) return null;
    const own = TRIBE_LINES[n.name];
    const a = [...(own?.stranger ?? []), ...(this.dressed === 'coat' ? own?.shining ?? [] : [])];
    return a.length ? (n.lastLine = a[Math.floor(Math.random() * a.length)]) : null;
  }

  private line(n: Npc): string {
    const asc = this.god;
    // Never the same line twice running from the same person.
    const pick = (a: string[]) => {
      const fresh = a.length > 1 ? a.filter((x) => x !== n.lastLine) : a;
      return (n.lastLine = fresh[Math.floor(Math.random() * fresh.length)]);
    };
    if (n.task === 'watch') return pick([`${n.name} watches your hands closely, waiting.`, '"Show me. I watch."']);
    if (this.epoch === 5) return line5(this, n, pick);
    if (this.epoch === 4) return line4(this, n, pick);
    if (this.epoch === 3) return this.line3(n, pick);
    if (this.epoch === 2) return this.line2(n, pick);
    if (this.npcs[this.bitten] === n) return this.fireLit ? pick(['"The arm still hurts. But it is my arm, and it is warm."', `${n.name} holds the bitten arm out to the fire and grins at you.`]) : pick(['"Cold… so cold. It is not the bite. It is the cold."', `${n.name} is shaking too hard to speak.`]);
    const own = TRIBE_LINES[n.name] ?? {};
    // The herd is going past: that is what there is to talk about, though not twice running.
    if (own.herd && !this.isNight() && n.lastLine !== own.herd[0] && this.days.herd.some((b) => b.pos.distanceTo(n.pos) < 70)) return pick(own.herd);
    if (n.role === 'builder') return pick(['"Wind cannot find us inside. I build more."', `${n.name} is lashing poles together, tongue between their teeth.`]);
    if (n.role === 'hideworker') return pick(['"Bring skins. I make them warm."', `${n.name} is chewing a strip of hide soft.`]);
    if (this.food < 15) return pick(['"Belly empty… the children cry."', `${n.name} looks thin and tired.`, ...(this.has('hunter') ? [] : own.hungry ?? [])]);
    if (n.role === 'firekeeper') return pick(['"Fire is hungry. I feed it sticks. It does not die."', '"Fire is mine to keep now. Night does not frighten us."']);
    if (n.role === 'hunter') return pick(['"Sharp stick! The deer will fall."', '"I go where the deer eat. I wait. I strike."']);
    if (this.isNight() && !this.fireLit) return pick(['"Cold… dark… the wolves are near."', here.shelter.kind === 'cave' ? '"Night is long. We stay in the cave."' : '"Night is long. We stay inside."', ...(own.night ?? [])]);
    if (this.everLit) {
      return asc
        ? pick(['They touch the ground before you. "Sky-one gave us the hot light."', '"Fire-Giver… what do you ask of us?"'])
        : pick(['"Stranger makes the hot light! Show us. Show us!"', `${n.name} holds their hands toward the warmth and grins at you.`, ...(this.fireLit ? own.firelit ?? [] : [])]);
    }
    if (this.met && !asc) {
      // They know you now, and there is no fire yet: each has their own worry, and every one of them points at what is missing.
      const worries: string[][] = [
        ['"The black one walks round the cave at night. I hear it breathe."', '"Stones in a ring. Old ones made it. Nobody remembers why."'],
        ['"Dry grass by the water, the long yellow kind. It cracks when you bend it."', '"You stood in front of the wolf. Nobody does that."'],
        ['"The grey stones by the rocks to the west bite your fingers. Sharp. They spit when you hit them together."', '"Sticks under the trees. Always sticks. What do you want with them?"'],
        ['"At night the little ones cry with cold. We lie close. It is not enough."', '"You look at the stone ring a lot. What do you see in it?"'],
        ['"Once, lightning hit a tree on the hill. It was hot for days. Then it went out, and we were cold again."', '"Your hands are soft. You do not dig. What do you do?"'],
        ['"The wolf does not fear us. It fears nothing. Maybe nothing."', '"You came from over the ridge. Is it warm there?"'],
      ];
      const i = this.npcs.indexOf(n);
      const wolf = this.done.has('hunted1') && !this.done.has('blackdead');
      return pick([
        ...worries[((i % worries.length) + worries.length) % worries.length],
        ...(own.curious ?? []), ...(this.dressed === 'hide' ? own.bare ?? [] : []), ...(wolf ? own.wolf ?? [] : []),
      ]);
    }
    const coat = this.dressed === 'coat';
    return asc
      ? pick([`${n.name} trembles and will not meet your eyes.`, '"You walk with light in your skin. Are you of the sky?"'])
      : pick([coat ? `${n.name} eyes your strange clothes. "Hrrm. Not from the valley."` : `${n.name} looks you up and down. "Hrrm. Not from the valley."`, `${n.name} keeps very still and watches you.`, '"You smell strange. Where is your tribe?"']);
  }

  /** Epoch II: a village that has forgotten the first tribe, but not what it learned. */
  private line2(n: Npc, pick: (a: string[]) => string): string {
    const asc = this.god;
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
    const asc = this.god;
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
      : pick([`${n.name} looks you over. "Trader? We have grain. Too much grain, and too many arguments."`, '"You count well, stranger? We could use someone who counts."', `"There is green stone in the ${compassWords(this.world.oreArea)} hills. Pretty. Useless."`, `${n.name} is drawing marks in the dirt with a stick, then rubbing them out.`]);
  }

  /** The words are acted out: whoever speaks moves as they do, and goes down on their knees when it says so. */
  stage(text: string): void {
    const plain = text.replace(/<[^>]+>/g, ''), said = plain.match(/"[^"]*"?/g)?.join(' ') ?? '';
    this.sayT = said ? 0.6 + said.length * 0.055 : 0;
    // And their face says it too. What the story tells you they do counts before what they say.
    const told = plain.replace(/"[^"]*"?/g, ' ');
    const says = (a: RegExp) => a.test(told), hears = (a: RegExp) => a.test(said);
    this.sayMood = says(/\b(grins?|smiles?|laughs?|beams?|nods|cheers?)\b/i) ? 'glad'
      : says(/\b(afraid|flinch|trembl|shak|backs? away|stare|scream|fear)/i) ? 'afraid'
      : says(/\b(glar|scowl|spits?|narrow|angr|fist)/i) ? 'angry'
      : says(/\b(knees|bows?|whisper|awe|reverent)/i) ? 'awe'
      : says(/\b(thin|tired|hungry|weep|crying|grief|mourn|slump)/i) || hears(/\b(empty|hungry|dead|died|cry|cold|gone|lost)\b/i) ? 'sad'
      : hears(/\b(thief|liar|stole|enemy|kill|mine)\b/i) ? 'angry'
      : hears(/\b(good|thank|warm|friend|clever|full|happy)\b/i) ? 'glad'
      : hears(/\?/) ? 'curious' : 'calm';
    if (/to (their|his|her) knees|flat on the ground|stay on their knees|bows low/.test(plain)) this.bowed = true;
    else if (/to their feet|stands up/.test(plain)) this.bowed = false;
  }

  openNpc(n: Npc, opener?: string, theyCame = false): void {
    this.dialogueNpc = n;
    this.bowed = false;
    if (n.task === 'wander') { n.target = null; n.wait = 999; }
    const first = !n.talked;
    if (first) {
      n.talked = true;
      this.met = true;
      // What you wear when they first meet you is what they tell each other about you.
      if (this.dressed === 'hide') this.trust = Math.min(100, this.trust + 6);
      else { this.trust = Math.min(100, this.trust + 2); this.addAwe(4); }
    }
    if (!this.contacted) { this.contacted = true; this.firstContact(n, theyCame); return; }
    this.renderDialogue(n, opener ?? (first ? this.greeting(n) : null) ?? this.line(n));
  }

  /** The first person you meet in each epoch: how do you present yourself? */
  private firstContact(n: Npc, theyCame = false): void {
    const owed = this.days.thanks(n);
    if (owed) { this.stage(owed.text); this.ui.openDialogue(n.name, owed.text, owed.opts); return; }
    const coat = this.dressed === 'coat';
    // Whoever stood guard is still holding the stick.
    const armed = n.held === 'stick';
    const humble = (text: string, trust: number, awe: number) => () => {
      this.trust = Math.min(100, this.trust + trust);
      this.addAwe(awe);
      this.renderDialogue(n, text);
    };
    const flare = (text: string) => () => {
      this.diverge('flare'); // in a conversation: someone is always watching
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
          ? `${n.name} edges toward you ${n.held === 'stick' ? 'with a stick held out' : 'with empty hands half raised'}, ready to run, and stops an arm's length away. Their eyes go up and down your coat, which catches the light in a way nothing in this valley does. "What… are you?"`
          : `${n.name} freezes. Their eyes go to your coat, which catches the light in a way nothing in this valley does. ${n.held === 'stick' ? 'They grip their stick.' : 'They take a step back.'}`
        : theyCame
          ? `${n.name} walks right up to you and looks you over. The hide wrap fools them for a moment, but you walk wrong, and you smell wrong. "You. Which people? Why you walk alone?"`
          : `${n.name} squints at you. The hide wrap fools them for a moment, but you walk wrong, and you smell wrong. They go very still.`;
      const calm = armed ? `${n.name} lowers the stick, slowly.` : `${n.name}'s shoulders drop.`;
      opts = [
        { label: 'Crouch down and show your empty hands <small>(they will see a stranger)</small>', fn: () => { this.openT = 3.2; humble(`${calm} Then they hand you a strip of dried meat and watch you eat it. <b>(+8 Trust)</b>`, 8, -3)(); } },
        { label: 'Let the link on your wrist flare with light <small>(they will see something more)</small>', fn: flare(`Cyan light spills from your wrist. ${n.name} ${armed ? 'drops the stick and ' : ''}throws themselves flat on the ground. By nightfall, the whole tribe has heard. <b>(Awe +20)</b>`) },
      ];
    } else if (this.epoch === 5) {
      const hi = greet5(this, n);
      text = hi.text;
      opts = hi.say.map((o) => ({
        label: o.label, fn: o.flare ? flare(o.back) : () => { this.envy = Math.min(100, this.envy + (o.envy ?? 0)); humble(o.back, o.trust, o.awe)(); },
      }));
    } else if (this.god) {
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
    this.stage(text);
    this.ui.openDialogue(n.name, text, opts);
  }

  private renderDialogue(n: Npc, text: string): void {
    this.sound.play('mumble', { at: n.pos, vol: 0.9, carry: 4, rate: this.voice(n) });
    const wand = !this.god;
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

    const city = this.siege?.city;
    if (city && n.role === 'soldier' && this.command === 0 && this.might >= MIGHT_COMMAND && !this.raided) {
      opts.push({ label: wand ? 'Take command <small>(under a name that is not yours)</small>' : 'Lead them <small>(a god of war, and nothing without you)</small>', fn: () => this.renderDialogue(n, city.accept(n)) });
      opts.push({ label: 'No: the line belongs to them <small>(Might −6)</small>', fn: () => this.renderDialogue(n, city.refuse(n)) });
    }

    const L = this.lesson;
    if (L && L.student === n) {
      opts.push({ label: 'Stop the lesson for now', fn: () => { this.cancelLesson(); this.closeDialogue(); } });
    } else if (n.task === 'wander') {
      // Anyone can be retrained: a worker sets down their old job for the new one, unless they are the only one doing a job
      // the current goals still rest on. (Refusing everyone with a job could leave nobody to make a scribe: a softlock.)
      const swap = (skill: Skill) => {
        const to = SKILL_ROLE[skill];
        if (n.role === 'none' || !to || n.role === to) return undefined;
        return this.spare(n) ? undefined : `the only ${ROLE_NAME[n.role]}, and the town needs one`;
      };
      const teach = (skill: Skill, ok: boolean) => {
        if (!ok) return;
        const def = SKILLS[skill];
        const why = swap(skill);
        const busy = L ? `already teaching ${L.student.name}` : why ?? this.powers.blocks(n, skill);
        const to = SKILL_ROLE[skill];
        const leaves = to && n.role !== 'none' && n.role !== to && !why ? ` · stops being a ${ROLE_NAME[n.role]}` : '';
        opts.push({
          label: `${wand ? 'Teach' : 'Show them'}: ${def.name} <small>(${skill === 'spear' ? 'take them hunting: you go first, then they try' : 'you go first, they copy'}${leaves})</small>`,
          disabled: busy ?? (wand && this.trust < def.trust ? `needs Trust ${def.trust}` : undefined),
          fn: () => this.startLesson(n, skill),
        });
        opts.push({
          label: `Put ${def.name} straight into their head through the wrist link <small>(instant: they will see a god, and lean on you${leaves})</small>`,
          disabled: busy ?? (skill === 'fire' || this.hasItems(def.needs) ? undefined : `needs ${def.needText}`),
          fn: () => this.bestow(n, skill),
        });
      };
      const count = (r: Role) => this.npcs.filter((o) => o.role === r).length;
      // No firekeeper yet and everyone already knows fire (an old save, or a retrained keeper): let someone take it up again.
      const keeperless = !this.has('firekeeper') && this.epoch === 1;
      teach('fire', this.everLit && (!n.knowsFire || (keeperless && (n.role === 'none' || this.spare(n)))));
      teach('spear', this.inv.spear > 0 && n.role !== 'hunter');
      teach('hide', this.inv.hide > 0 && !this.has('hideworker'));
      teach('shelter', this.inv.hide > 0 && !this.has('builder'));
      if (this.epoch === 3) {
        teach('write', this.wrote && count('scribe') < 2);
        teach('smelt', this.smelted && count('smith') < 1);
        teach('wheel', this.wrote && this.inv.stick > 0 && count('wheelwright') < 1);
      }
      if (this.epoch === 4) {
        teach('forge', this.bloomed && !count('ironsmith'));
        teach('signs', n.role === 'scribe' && !this.letters);
        teach('shield', this.armed && n.role !== 'soldier' && count('soldier') < MAX_SOLDIERS);
      }
      if (this.epoch === 5) {
        teach('heal', this.city5!.ship >= SHIP.ashore && n.role !== 'physician' && count('physician') < 2);
        teach('school', this.city5!.taught() && n.role !== 'teacher' && !count('teacher'));
      }
      if (this.epoch >= 2) {
        teach('sow', this.inv.digstick > 0 && count('farmer') < 3);
        teach('grind', this.harvested && !this.has('baker'));
        teach('pottery', this.inv.clay > 0 && !this.has('potter'));
      }
      if (n.role !== 'none' && !L && !(n.role === 'soldier' && this.siege?.alarm)) {
        const was = ROLE_NAME[n.role];
        opts.push({
          label: `Ask them to set down their work as ${was} <small>(frees them to learn something else)</small>`,
          disabled: this.spare(n) ? undefined : `the town needs its only ${was}`,
          fn: () => { this.release(n); this.renderDialogue(n, `${n.name} puts down the tools of a ${was} and wipes their hands. "Then show me something new."`); },
        });
      }
    }
    if (!(L && L.student === n) && ['tend', 'relight', 'farm'].includes(n.task) && !this.siege?.alarm) {
      // Busy people used to show no lessons at all, with nothing saying why.
      opts.push({
        label: 'Ask them to stop a moment <small>(to teach them something)</small>',
        fn: () => { n.task = 'wander'; n.target = null; n.job = null; n.work = 0; n.wait = 999; this.setNpcHeld(n, this.roleItem(n.role)); this.renderDialogue(n, `${n.name} sets down what they were doing and turns to you.`); },
      });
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

    this.favors.options(n, opts, (t) => this.renderDialogue(n, t));
    opts.push({ label: 'Leave', fn: () => this.closeDialogue() });
    // He has sat in the elder's place (selfish.ts): the kind lines read colder.
    if (this.done.has('self:2')) for (const o of opts) o.label = cold(o.label);
    const roleName = ROLE_NAME[n.role] ? ` — ${ROLE_NAME[n.role]}` : '';
    this.stage(text);
    this.ui.openDialogue(`${n.name}${roleName}`, text, opts);
  }

  closeDialogue(): void {
    this.crafting = false;
    if (this.dialogueNpc) this.dialogueNpc.wait = 1;
    this.dialogueNpc = null;
    this.modal = false;
    this.guest = null;
    this.openT = this.sayT = 0;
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

  cancelLesson(quiet = false): void {
    const L = this.lesson;
    if (!L) return;
    if (L.deer) L.deer.held = false;
    L.student.crouch = 0;
    L.student.task = 'wander';
    L.student.wait = 1;
    L.student.target = null;
    if (L.skill === 'shield') { M.setArmour(L.student.rig, null); this.setNpcHeld(L.student, this.roleItem(L.student.role)); }
    this.lesson = null;
    this.ui.closeCoach();
    if (!quiet) this.ui.toast(`${L.student.name} wanders off. You can start the lesson again any time.`);
  }

  private finishDemo(kill?: Deer): void {
    const L = this.lesson!;
    const n = L.student;
    // A spear lesson ends with a real kill: the student pulls your spear out of the deer and keeps it.
    const stuck = kill && this.groundSpears.find((g) => g.stuck?.deer === kill);
    if (stuck) this.takeDropped(stuck, true);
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
      forge: 'You layer ore and charcoal and lean on the bellows until the shaft roars, then drag out a glowing lump. Then you hand them the rest of the ore.',
      shield: 'You set your feet, tuck your chin behind the rim, and thrust: out, back, out, back. Then you hand them a shield and a spear of their own.',
      wheel: 'You peg three planks together and carve them round. Then you knock it apart and hand them the wood.',
      heal: 'You boil a jar, scrub your hands with ash up to the elbow, and only then lay a wet cloth on a hot forehead. Then you hand them the other jar.',
      school: 'You ask them something, and wait, much longer than is comfortable. Then you hand them the tablet.',
      signs: `You press four little marks into the clay, and point at each one, and make its sound. Then you point at ${n.name}, and hand them fresh clay.`,
    };
    this.ui.toast(`${flavor[L.skill]} <b>Now ${n.name} tries. Coach them.</b>`);
    if (L.skill === 'shield') { M.setArmour(n.rig, 'city', false); this.setNpcHeld(n, 'ironspear'); }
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
    this.sound.play(L.hit ? 'tap' : 'miss', { vol: 0.8 });
    // Seed left lying on hard ground: the birds have been waiting for this.
    if (!L.hit && L.skill === 'sow' && L.step === 0) { this.birds.swoop(L.student.pos.clone().add(L.student.pos.clone().sub(this.ppos).setY(0).normalize().multiplyScalar(2.4))); L.wait = 4; }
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
    if (!this.god) {
      const t = clean ? 8 : 4;
      this.trust = Math.min(100, this.trust + t);
      bonus = clean ? ` A perfect lesson. (+${t} Trust)` : ` (+${t} Trust)`;
    } else {
      this.dependence += 3;
      bonus = ' They learned it with their own hands, not from a vision.';
    }
    this.addAwe(-2); // they watched you fumble and try again, like anyone
    this.teachByHand();
    this.done.delete(`linked:${this.epoch}:${n.name}:${L.skill}`); // learned by hand now: theirs
    if (L.skill === 'shield') { n.drilled = clean ? 'clean' : 'hand'; this.addMight(clean ? 10 : 8); }
    this.ui.toast(`${this.learn(n, L.skill)}${bonus}`, 'big');
  }

  /** Apply a learned skill and return the announcement. */
  private learn(n: Npc, skill: Skill): string {
    const to = SKILL_ROLE[skill];
    // Remembered in order, so a death to Sovereign can take the latest one back (forgetSkill).
    this.done.delete(`taught:${this.epoch}:${n.name}:${skill}`);
    this.done.add(`taught:${this.epoch}:${n.name}:${skill}`);
    if (to && n.role !== to && n.role !== 'none') this.release(n); // their old job goes; a soldier hands back the shield
    if (skill === 'fire') {
      n.knowsFire = true;
      if (!this.npcs.some((o) => o.role === 'firekeeper') && (n.role === 'none' || this.spare(n))) {
        if (n.role !== 'none') this.release(n);
        n.role = 'firekeeper';
        return `${n.name} makes fire on their own! <b>${n.name} is now ${folk(this.epoch,true)} Firekeeper.</b>`;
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
    if (skill === 'forge') {
      n.role = 'ironsmith';
      this.setNpcHeld(n, 'iron');
      return `${n.name} drags out a bloom of their own and beats it into a bar. <b>${n.name} is now the Ironsmith.</b> No tin, no ships, no king across the water: just mud, charcoal and work. ${this.armed ? '' : 'Bring your own bloom to the bloomery and make a blade of it.'}`;
    }
    if (skill === 'shield') {
      n.role = 'soldier';
      this.siege!.outfit(n);
      const count = this.siege!.soldiers().length;
      return `${n.name} steps back into place without being told. <b>${n.name} is now a Soldier</b>${count > 1 ? ` (${count} in the line)` : ''} and will stand guard at the breach.`;
    }
    if (skill === 'heal') {
      n.role = 'physician';
      this.setNpcHeld(n, 'pot');
      return `${n.name} washes, boils, washes again, and goes in to them. <b>${n.name} is now a Physician.</b> Nobody can see what it is they are washing off. But there are two jars on the wall, and one of them is green.`;
    }
    if (skill === 'school') {
      n.role = 'teacher';
      this.setNpcHeld(n, 'tablet');
      return `${n.name} sits down on a step with six children and a question. <b>${n.name} is now a Teacher.</b> What they know will not die with whoever knows it.`;
    }
    if (skill === 'signs') {
      this.letters = 1;
      return `${n.name} writes the names of everyone in the street, one after another, and reads them back. <b>Twenty-two signs, and anyone can learn them.</b> ${n.name} will teach the others.`;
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
      return `${n.name} has built ${folk(this.epoch,true)} first hut! <b>${n.name} is now the Builder</b> and will put up more on their own.`;
    }
    n.role = 'hideworker';
    this.giveCloak(n);
    return `${n.name} wears the first cloak. <b>${n.name} is now the Hide-worker.</b> Bring hides from hunts and they will make cloaks for everyone.`;
  }

  private addQuern(): void {
    const q = M.makeQuern(this.rng);
    const x = this.world.firePos.x + 2.6, z = this.world.firePos.z + 2.2;
    this.log('quern', x, z);
    q.position.set(x, heightAt(x, z), z);
    this.outdoor.add(q);
    this.world.statics.add(q);
    this.grow(q);
  }

  private bestow(n: Npc, skill: Skill): void {
    if (skill !== 'fire') this.takeItems(SKILLS[skill].needs);
    // The first time a skill goes in through the link this epoch counts in full; the same skill to someone else, a little.
    const key = `div:link:${this.epoch}:${skill}`;
    this.diverge(this.done.has(key) ? 'linkAgain' : 'link');
    this.done.add(key);
    // Who had what through the link: the only skills Sovereign makes them forget (forgetSkill).
    this.done.add(`linked:${this.epoch}:${n.name}:${skill}`);
    this.dependence += 12;
    this.addAwe(12);
    this.envy = Math.min(100, this.envy + 8);
    if (skill === 'shield') { n.drilled = 'link'; this.addMight(4); }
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

  /** Somebody can turn a skin into something soft enough to sleep on. Until then beds are grass. */
  private get hidesWorked(): boolean { return this.epoch > 1 || this.has('hideworker'); }

  private updateHides(dt: number): void {
    this.world.layBeds(this.hidesWorked);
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

  addMight(d: number): void { if (this.epoch >= 4) this.might = Math.max(0, Math.min(100, this.might + d)); }

  private updateFood(dt: number): void {
    this.feastT -= dt;
    if (!this.met) return;
    this.food = Math.max(0, this.food - dt * 0.09);
    if (this.food <= 0 && this.hungryDay !== this.day) {
      this.hungryDay = this.day;
      if (!this.god) this.trust = Math.max(0, this.trust - 4);
      this.ui.toast(`${folk(this.epoch,false,true)} ${this.epoch === 1 ? 'is' : 'are'} starving. Hunt, and cook what you catch.`);
    }
  }

  /**
   * They have always hunted: trained hunters go when food dips below 55, everyone else only when they are
   * getting hungry, with sharpened sticks, and they usually come back with nothing. One try a day: after that they dig
   * roots, which is dull, and works.
   */
  private huntDay = 0;
  private forages = 0;
  private updateAutoHunt(dt: number): void {
    if (this.siege?.alarm) return;
    const free = this.npcs.filter((n) => n.task === 'wander' && n !== this.dialogueNpc && n !== this.rival?.n);
    const hunters = free.filter((n) => n.role === 'hunter');
    const party = hunters.length ? hunters.slice(0, 2) : free.filter((n) => n.role === 'none').slice(0, 2);
    const hungry = hunters.length ? this.food <= 55 : this.food <= 35;
    if (!this.met || !party.length || this.hunt || !hungry) { this.autoHuntT = 0; return; }
    if (this.days.busy() || (this.autoHuntT += dt) < (hunters.length ? 25 : 35)) return;
    this.autoHuntT = 0;
    if (!hunters.length && (this.huntDay === this.day || this.isNight() || this.phase > 0.55)) { this.forage(free.filter((n) => n.role === 'none')); return; }
    this.huntDay = this.day;
    this.startHunt(party, true);
  }

  /** Roots and shoots from the edge of the meadow, carried home. You can see them at it, so nobody has to tell you every time. */
  private forage(who: Npc[]): void {
    if (this.isNight() || this.phase > 0.6 || !who.length) return;
    const m = this.world.meadow, a = Math.random() * TAU, party = who.slice(0, 3);
    party.forEach((n, i) => {
      const at = this.ringSpot(m, a + i * 0.35, 14), fire = this.world.firePos;
      n.task = 'errand';
      n.errand = {
        to: at, look: at.clone().add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a))), t: 9 + i * 1.5, act: 'gather',
        then: () => {
          this.setNpcHeld(n, 'sheaf');
          n.task = 'errand';
          n.errand = { to: new THREE.Vector3(fire.x + 2 + i * 0.8, 0, fire.z + 2), look: fire, t: 2, then: () => { this.setNpcHeld(n, this.roleItem(n.role)); this.food = Math.min(100, this.food + 7); } };
        },
      };
    });
    if (this.forages++ === 0) this.ui.toast(`The deer are too quick today. ${party.map((n) => n.name).join(', ')} go down to the meadow to dig for roots instead.`);
  }

  /* ---------------------------------------------------------- farming (Epoch II) */

  grainCap(): number { return 10 + this.pots * 5; }

  addField(x: number, z: number): Field {
    this.log('field', x, z);
    const rig = M.makeField(rngAt(x, z));
    rig.root.position.set(x, heightAt(x, z) - 0.04, z);
    rig.root.rotation.y = Math.atan2(this.world.firePos.x - x, this.world.firePos.z - z);
    this.outdoor.add(rig.root);
    this.world.statics.add(rig.root);
    this.world.addSoft(x, z, 1.7);
    this.world.clearPickups(x, z, 2);
    const f: Field = { rig, pos: new THREE.Vector3(x, heightAt(x, z), z), growth: 0, sown: false };
    this.fields.push(f);
    if (this.mode === 'play' && !this.interior) for (let i = 0; i < 10; i++) this.spark(f.pos, 0x5e432c, 1);
    return f;
  }

  /** Take a field away again, and give its ground back. Noted rather than forgotten: roads may have gone round it. */
  private removeField(f: Field): void {
    this.fields.splice(this.fields.indexOf(f), 1);
    M.setFieldGrowth(f.rig, 0);
    f.rig.root.removeFromParent();
    this.world.removeSoft(f.pos.x, f.pos.z);
    this.log('fallow', f.pos.x, f.pos.z);
  }

  private sowField(f: Field): void {
    f.sown = true;
    f.growth = 0.02;
    M.setFieldGrowth(f.rig, f.growth);
  }

  /** Open ground for a new field: in the meadow during play, anywhere flat around the village in the timelapse. */
  fieldSpot(meadow: boolean, maxR = 40): THREE.Vector3 | null {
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

  /** Where the fields are (beasts.ts: goats keep off them, the cart goes to them). */
  fieldSpots(): THREE.Vector3[] { return this.fields.map((f) => f.pos); }

  private addPot(): void {
    this.pots++;
    const a = this.pots * 0.9, x = this.world.cavePos.x + 4 + Math.cos(a) * 1.2, z = this.world.cavePos.z + 5 + Math.sin(a) * 0.8;
    const rng = rngAt(x, z);
    this.log('pot', x, z);
    const p = M.makePot(rng, 0.9 + rng() * 0.3);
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
    if (this.siege?.alarm) return;
    for (const f of this.fields) {
      if (!f.sown || f.growth >= 1) continue;
      const before = f.growth;
      f.growth = Math.min(1, f.growth + dt / (this.epoch === 4 && this.well < 3 ? GROW_TIME * 1.8 : GROW_TIME)); // the drought, until there is a well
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

  has(r: Role): boolean { return this.npcs.some((n) => n.role === r); }

  /** Jobs this epoch's goals still count, and how many of each they need. Losing one of these would undo a finished goal. */
  keyRoles(): Partial<Record<Role, number>> {
    if (this.epoch === 1) return { firekeeper: 1, hunter: 1 };
    if (this.epoch === 2) return { farmer: 1 };
    if (this.epoch === 3) return { scribe: 1 };
    if (this.epoch === 4) return { ironsmith: 1, scribe: this.letters ? 0 : 1, soldier: this.raided ? 0 : MIN_SOLDIERS };
    if (this.epoch === 5) return { physician: 1 };
    return {};
  }

  /** Whether `n` can leave their job without undoing a goal. */
  spare(n: Npc): boolean {
    const need = this.keyRoles()[n.role] ?? 0;
    return n.role === 'none' || this.npcs.filter((o) => o.role === n.role).length > need;
  }

  /** The first goal not yet done, for the save doctor. */
  goalNow(): string | undefined { return this.leaving ? undefined : this.objectives().find((o) => !o.done)?.id; }

  /** Give `n` a skill outright (the save doctor, mending a stuck town). */
  appoint(n: Npc, skill: Skill): string { const s = this.learn(n, skill); this.refreshHeld(); return s; }

  /** Take `n` off their job, so they can learn another. */
  release(n: Npc): void {
    if (n.role === 'soldier') { n.drilled = null; M.setArmour(n.rig, null); }
    n.role = 'none';
    this.setNpcHeld(n, this.roleItem('none'));
  }

  /**
   * The next step toward teaching `skill`, to hang off a goal: what you still have to fetch (with counts and where), the Trust
   * still to earn, or the person to go and talk to. Goals that only said "Teach someone X (Trust 45)" left players lost.
   */
  teachHow(skill: Skill, where = '', free: (n: Npc) => boolean = (n) => n.role === 'none' || n.role === 'hunter'): string {
    const def = SKILLS[skill], i = this.inv as unknown as Record<string, number>;
    const NAME: Record<string, string> = { stick: 'sticks', grass: 'dry grass', ore: 'copper ore', bogiron: 'bog ore' };
    const short = Object.entries(def.needs).filter(([k, n]) => (i[k] ?? 0) < n!).map(([k, n]) => `${NAME[k] ?? k} ${i[k] ?? 0}/${n}`);
    if (short.length) return ` <small>· next: get ${short.join(', ')}${where ? ` ${where}` : ''}</small>`;
    if (!this.god && this.trust < def.trust) return ` <small>· next: earn Trust (${Math.floor(this.trust)}/${def.trust}): offer gifts, share food, help out</small>`;
    const L = this.lesson;
    if (L) return ` <small>· finish teaching ${L.student.name} first</small>`;
    // The first one free, not the nearest: the panel lights up whenever its text changes, so it should not change as you walk.
    const who = this.npcs.find((n) => free(n));
    return who
      ? ` <small>· next: talk to ${who.name} (E), who has no job yet, and choose “${!this.god ? 'Teach' : 'Show them'}: ${def.name}”</small>`
      : ' <small>· everyone is busy: a hunter or someone with no job can learn this</small>';
  }

  /** Copper sickles cut more grain per field. */
  private harvestYield(): number { return this.epoch === 4 ? (this.well === 3 ? 5 : 2) : this.has('smith') ? 8 : 5; } // Epoch IV: the drought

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
    if (this.epoch === 3 && !scribes.length && this.granary >= 4) {
      if ((this.thiefT += dt) >= THEFT_TIME) {
        this.thiefT = 0;
        const lost = Math.min(this.granary, 3);
        this.granary -= lost;
        this.stolen += lost;
        const a = this.npcs[Math.floor(Math.random() * this.npcs.length)];
        const b = this.npcs.find((n) => n !== a && Math.random() < 0.5) ?? this.npcs.find((n) => n !== a)!;
        if (!this.god) this.trust = Math.max(0, this.trust - 1);
        this.ui.toast(this.quiet.theft++ === 0
          ? `<b>${lost} grain has vanished from the storehouse.</b> ${a.name} blames ${b.name}. ${b.name} blames the storekeeper. Nobody can prove anything. <i>If only someone had counted.</i>`
          : `Grain is missing from the store again (−${lost}). ${a.name} and ${b.name} are shouting about it.`);
      }
    } else this.thiefT = 0;
    if (scribes.length && !this.siege?.alarm && this.house !== HOUSE.burning && this.house !== HOUSE.ash) {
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
      if (!this.world.isClear(x, z, 1.2) || this.inCartYard(x, z)) continue;
      this.placeCart(x, z);
      return;
    }
  }

  /** In a doorway, or just outside one: a hut's or the store's, where people go in and out (an ox is not to lie there). */
  inDoorway(x: number, z: number, r = 1): boolean {
    for (const h of [...this.huts, ...(this.store ? [this.store] : [])]) {
      const ox = h.door.x - h.pos.x, oz = h.door.z - h.pos.z, l = Math.hypot(ox, oz) || 1;
      // From the threshold to two metres out in front of it.
      for (const k of [0, 1, 2]) if (Math.hypot(x - (h.door.x + (ox / l) * k), z - (h.door.z + (oz / l) * k)) < 1.1 + r) return true;
    }
    return false;
  }

  /**
   * The ground in front of the store door, where the ox cart turns, stands to be unloaded and sets off from (beasts.ts).
   * A cart parked there could wall it in: with the store behind and three carts round it there is no way out as wide as the pair.
   * Checked where carts and buildings are placed, not marked on the ground: the oxen graze in it and the driver walks it.
   */
  inCartYard(x: number, z: number, r = 1.2): boolean {
    const s = this.store;
    if (!s) return false;
    const out = s.door.clone().sub(s.pos).setY(0).normalize();
    return Math.hypot(x - (s.door.x + out.x * 3), z - (s.door.z + out.z * 3)) < 4.3 + r;
  }

  /**
   * Carts left standing in the yard (a town grown before it was kept clear, or an old save) are wheeled round to the side of
   * the store. Called when the team's wagon is made and once a save is rebuilt; a second call finds nothing to move.
   * Where they go follows from where they stood, so the same save always comes back the same, and the layout is corrected so
   * the next save records the new place.
   */
  clearCartYard(): void {
    const base = this.store?.pos;
    if (!base) return;
    for (const c of this.carts) {
      const ox = c.position.x, oz = c.position.z;
      if (!c.visible || !this.inCartYard(ox, oz)) continue;
      const rng = rngAt(ox, oz);
      let moved = false;
      // Nearest first, then further out: in the white city the ground right round the store is mostly built on.
      for (let i = 0; i < 120 && !moved; i++) {
        const a = rng() * TAU, r = 5 + i * 0.12 + rng() * 2, x = base.x + Math.cos(a) * r, z = base.z + Math.sin(a) * r;
        if (!this.world.isClear(x, z, 1.2) || this.inCartYard(x, z)) continue;
        this.world.unblock(ox, oz);
        c.position.set(x, heightAt(x, z), z);
        this.world.block(x, z, 1.0);
        const b = this.layout.find((o) => o.k === 'cart' && o.x === ox && o.z === oz);
        if (b) { b.x = x; b.z = z; }
        moved = true;
      }
      if (!moved) console.warn(`[epoch] no room beside the store for the cart in its yard at (${ox.toFixed(1)}, ${oz.toFixed(1)})`);
    }
  }

  private placeCart(x: number, z: number): void {
    const rng = rngAt(x, z);
    this.log('cart', x, z);
    this.carts.push(this.raise(M.makeCart(rng), x, z, 1.0, { yaw: rng() * TAU }));
  }

  /** Epoch III's "feast": the scribe reads the town's first record aloud, and the arguments stop. */
  private readRecord(): void {
    this.feasted = true;
    const scribe = this.npcs.find((n) => n.role === 'scribe')!;
    if (!this.god) this.trust = Math.min(100, this.trust + 20);
    else this.dependence += 4;
    this.ui.toast(`${scribe.name} holds up the tablet and reads it out, family by family, jar by jar. There is a long silence. Then ${this.npcs.find((n) => n !== scribe)!.name} laughs, and everyone starts talking at once. <b>For the first time, the town's memory is written down, not argued about.</b>`, 'big');
    this.later(() => this.ui.toast(`Keep teaching: copper from the green stone in the ${compassWords(this.world.oreArea)} hills, wheels, more scribes. Once they can manage without you, rest on the furs in the <b>${here.shelter.name}</b> to let the years pass.`), 6500);
    this.gather(scribe, 'tablet');
  }

  /** Epoch IV's "feast": after the raid, everyone to the fire. */
  private countTheLiving(): void {
    this.feasted = true;
    if (!this.god) this.trust = Math.min(100, this.trust + 15);
    else this.dependence += 4;
    for (const n of this.npcs) if (n.task === 'shelter') this.unshelter(n);
    this.ui.toast(this.siege!.hearth(), 'big');
    this.later(() => this.ui.toast(`They will be back, or someone like them. Train more guards, forge iron for their spears, fill the store. Once they can manage without you, rest on the furs in the <b>${here.shelter.name}</b>.`), 6500);
    this.gather(null, 'bread');
  }

  /* ---------------------------------------------------------- time skip */

  private legacy(): { id: string; text: string; done: boolean }[] {
    if (this.epoch === 5) return legacy5(this);
    if (this.epoch === 4) return legacy4(this);
    if (this.epoch === 3) {
      const scribes = this.npcs.filter((n) => n.role === 'scribe').length;
      return [
        { id: 'scribes2', text: `Train a second scribe (${Math.min(scribes, 2)}/2)${scribes >= 2 || !this.wrote ? '' : this.teachHow('write', 'by the western rocks')}`, done: scribes >= 2 },
        { id: 'smith', text: this.has('smith') ? 'Train a smith' : this.smelted ? `Train a smith: copper sickles reap more${this.teachHow('smelt', `from the ${compassWords(this.world.oreArea)} hills (compass: Copper ore)`)}` : `Smelt copper yourself first: dig ore in the ${compassWords(this.world.oreArea)} hills (${Math.min(this.inv.ore, 1)}/1), then hold E at the kiln by the storehouse`, done: this.has('smith') },
        { id: 'wheel', text: `Train a wheelwright: carts make the farmers quicker${this.has('wheelwright') ? '' : this.teachHow('wheel', 'from under the trees')}`, done: this.has('wheelwright') },
        { id: 'archive', text: `Keep a dozen records (${Math.min(this.archive, 12)}/12)`, done: this.archive >= 12 },
        { id: 'store3', text: `Fill the storehouse (${Math.min(this.granary, 25)}/25)`, done: this.granary >= 25 },
        { id: 'fed3', text: `Keep the town fed (${Math.round(this.food)}/70)`, done: this.food >= 70 },
      ];
    }
    if (this.epoch === 2) {
      const farmers = this.npcs.filter((n) => n.role === 'farmer').length;
      const has = (r: Role) => this.npcs.some((n) => n.role === r);
      return [
        { id: 'farmers2', text: `Train a second farmer (${Math.min(farmers, 2)}/2)${farmers >= 2 ? '' : this.teachHow('sow', `of wild grain, from the meadow's edge (${compass(this.world.meadow)})`)}`, done: farmers >= 2 },
        { id: 'baker', text: `Train a baker: someone to grind grain into bread${has('baker') ? '' : this.harvested ? this.teachHow('grind', 'from a harvested field') : ' <small>· first harvest a field</small>'}`, done: has('baker') },
        { id: 'potter', text: `Train a potter: every pot lets the store hold more grain${has('potter') ? '' : this.teachHow('pottery', 'from the clay bank by the western rocks (compass: Flint)')}`, done: has('potter') },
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
      { id: 'hunters', text: `Train a second hunter (${Math.min(hunters, 2)}/2)${hunters >= 2 ? '' : this.teachHow('spear', '(press C with 1 stick + 1 flint)', (n) => n.role === 'none')}`, done: hunters >= 2 },
      { id: 'hides', text: `Train a hide-worker: raw skins rot, worked ones keep${this.has('hideworker') ? '' : this.teachHow('hide', '(hide: skin a kill with E)', (n) => n.role === 'none')}`, done: this.has('hideworker') },
      { id: 'shelter', text: `Train a builder: huts, so not everyone sleeps in the cave${this.has('builder') ? '' : this.teachHow('shelter', '(hide: skin a kill with E)', (n) => n.role === 'none')}`, done: this.has('builder') },
      { id: 'cloaks', text: `Cloak the whole tribe (${this.cloakedCount()}/${total})`, done: this.cloakedCount() === total },
      { id: 'fed', text: `Fill the food stores (${Math.round(this.food)}/70)`, done: this.food >= 70 },
    ];
  }

  /**
   * What still keeps you from letting the years pass: `core`, steps of the mission never done, and `more`, how many of the
   * goals after it are wanted yet (half of them, three at most). Done once is done: a smith who dies does not undo it.
   * Every goal stays within reach whoever is left alive, since anyone can be taught a new trade.
   */
  private beforeRest(): { core: number; more: number } {
    const was = (o: { id: string; done: boolean }) => o.done || this.done.has(o.id);
    const legacy = this.legacy();
    return {
      core: this.objectives().filter((o) => !was(o)).length + (this.feasted ? 0 : 1),
      more: Math.max(0, Math.min(3, Math.ceil(legacy.length / 2)) - legacy.filter(was).length),
    };
  }

  private askTimeSkip(): void {
    this.modal = true;
    const todo = this.legacy().filter((o) => !o.done).map((o) => `◇ ${o.text}`);
    const text = (this.epoch === 5
      ? 'Nearly four centuries lie between this city and the next time you will be needed. It will lose this war, and outlive it. '
        + 'What it has learned about water, fever and crowds when you rest is what later cities will be able to look up.'
      : this.epoch === 4
      ? 'Seven and a half centuries lie between this city and the next time you will be needed. Most of the world spends them in the dark. '
        + 'What this city can make, remember and defend when you rest is what it will have to get through them with.'
      : this.epoch === 3
      ? 'More than two thousand years lie between this town and the age of iron. You will live through every one. '
        + 'What the town can write, smelt and carry when you rest is what its cities will be built from.'
      : this.epoch === 2
      ? 'Six and a half thousand years lie between this village and the first cities. You will live through all of them. '
        + 'Whatever farming this village knows when you rest is what it carries into them.'
      : 'You could stay with them for decades, but not forever: sooner or later they will notice you never age. '
        + 'When the years pass, what this tribe knows is all it keeps.')
      + (todo.length ? `<br><br><b>Still undone:</b><br>${todo.join('<br>')}` : '<br><br><b>The tribe is ready.</b>');
    this.ui.openDialogue('Let the years pass?', text, [
      { label: 'Live through the years', fn: () => { if (!nextEra(this.epoch)) { this.closeDialogue(); this.autosave(true, true); } this.beginTimeSkip(); } },
      { label: 'Not yet', fn: () => this.closeDialogue() },
    ]);
  }

  private beginTimeSkip(): void {
    this.days.reset();
    this.closeDialogue();
    this.cancelLesson(true);
    this.transition(() => {
      this.unloadInterior();
      if (this.hunt) {
        for (const n of this.hunt.party) { n.task = 'wander'; n.target = null; }
        this.hunt = null;
      }
      this.mode = 'skip';
      this.beasts.clear();
      this.skipT = 0;
      this.ui.hide('hud');
      this.ui.show('timeskip');
      this.ppos.copy(this.world.firePos).add(new THREE.Vector3(0, 0, 2.6));
      this.player.root.position.set(this.ppos.x, heightAt(this.ppos.x, this.ppos.z), this.ppos.z);
      this.player.root.rotation.y = Math.PI;
      M.setHeld(this.player, null);
      M.animateHuman(this.player, 0, 0, 1, 0);
      const keeper = (this.npcs.find((n) => n.role === 'firekeeper') ?? this.npcs[0]).name;
      const wand = !this.god;
      const shelter = this.npcs.some((n) => n.role === 'builder');
      if (this.epoch === 5) this.skipLines = this.city5!.skipLines(wand);
      else if (this.epoch === 4) this.skipLines = this.siege!.city.skipLines(wand);
      else if (this.epoch === 3) this.skipLines = this.skipLines3(wand);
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
      if (this.epoch >= 4) {
        this.skipEvents = this.epoch === 5 ? this.city5!.plan() : this.siege!.city.plan();
        // The wall and the roads are already there: nothing to reveal.
        if (this.cityWall) this.cityWall.from = -10;
        if (this.roads) this.roads.from = -10;
      } else if (this.epoch === 3) this.planTimelapse3();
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
    // (The last shot of Epoch IV's and V's waits for morning and stays there: there is something to see.)
    const hold = this.epoch >= 4 && this.skipT > 9.5 && this.phase > 0.2 && this.phase < 0.5;
    if (!hold) this.phase = (this.phase + dt * (0.06 + 0.3 * smoothstep(0, 0.5, k))) % 1;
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
    const e2 = this.epoch >= 2, e3 = this.epoch >= 3;
    const town = e2 ? 1 : this.huts.length > 4 ? smoothstep(0.1, 0.85, k) : 0;
    const grow = e2 ? smoothstep(0.05, 0.9, k) * (e3 ? 1.9 : 1) : 0;
    const c = e2 ? this.world.firePos.clone().lerp(this.world.meadow, e3 ? 0.15 : 0.3) : this.world.firePos, r = 17 + town * 20 + grow * 18;
    this.setFov(40);
    this.camera.position.set(c.x + Math.cos(this.orbit) * r, c.y + 9 + town * 15 + grow * 12, c.z + Math.sin(this.orbit) * r);
    const look = new THREE.Vector3(c.x, c.y + 1, c.z);
    if (this.epoch >= 4) {
      const at = new THREE.Vector3(), to = new THREE.Vector3(), b = this.city5 ? this.city5.skipShot(this.skipT, dt, at, to) : this.siege!.city.skipShot(this.skipT, at, to);
      this.camera.position.lerp(at, b);
      look.lerp(to, b);
    }
    this.camera.lookAt(look);
    const line = [...this.skipLines].reverse().find(([t]) => t <= this.skipT)![1];
    const age = this.epoch !== 1 ? '' : this.chill > 0.5 ? ' · glacial' : this.chill < 0.15 ? ' · interglacial' : '';
    this.ui.setSkip(`${roundYear(year)}${age}`, line);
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
    this.city5?.finishYears();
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
    if (!this.met) { this.ui.toast(`Meet ${folk(this.epoch)} first.`); return; }
    if (this.siege?.alarm) return;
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
    // What the words say they carry: a spear if they were taught it, a sharpened stick if not.
    for (const n of party) { n.task = 'hunt'; n.target = null; this.setNpcHeld(n, n.role === 'hunter' ? 'spear' : 'stick'); }
    const names = party.map((n) => n.name).join(' and ');
    const trained = party.some((n) => n.role === 'hunter');
    this.ui.toast(auto
      ? trained
        ? `Food is running low. ${names} pick up their spears and head out after the herd. <b>Nobody told them to.</b>`
        : [`Bellies are getting empty. ${names} grab sharpened sticks and go after the deer, the way they always have.`,
          `${names} take their sticks and go out after the herd again.`, `Hungry, ${names} try the deer once more. They go wide this time, and slow.`][Math.min(2, this.hunts++)]
      : `${names} head for the meadow to hunt.${trained ? '' : ' <i>Without a spear, their odds are poor.</i>'}`);
  }

  private hunts = 0;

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
    for (const n of h.party) this.setNpcHeld(n, this.roleItem(n.role));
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
  transition(swap: () => void): void {
    if (this.busy) return;
    this.busy = true;
    this.holdT = 0;
    this.pwork = 0;
    this.ui.setPrompt(null);
    this.ui.setHold(null);
    this.ui.fade(true);
    this.later(() => {
      swap();
      this.updateLighting();
      this.snapCamera();
      this.post.compile(this.scene, this.camera);
      this.later(() => {
        this.ui.fade(false);
        this.later(() => (this.busy = false), 250);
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
    }, { signal: this.bye.signal });
    const onInput = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key === 'Escape') return;
      this.userFreed = false;
      // A click asks every time. WebKit grants the lock only inside the click itself, so the 400 ms guard, set by the game's
      // own tries in between (after a dialogue, each frame while the page counts as active), must not throw that click away.
      this.tryLock(e.type === 'click' && e.isTrusted);
    };
    // Bubble phase: a dialogue button's own handler has already closed the dialogue by now.
    const on = { signal: this.bye.signal };
    addEventListener('keydown', onInput, on);
    document.addEventListener('click', onInput, on);
    // WebKit says no by this event (its requestPointerLock returns nothing); Chrome by a rejected promise as well.
    document.addEventListener('pointerlockerror', () => this.lockRefused(), on);
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === canvas) return;
      // The game let go itself (dying, a dialogue): the news can arrive after that has passed (waking up at once).
      if (this.letting) { this.letting = false; return; }
      // Lost the lock while nothing asked for the cursor: the player pressed Esc (or left the window).
      if (this.canLock()) {
        this.userFreed = true;
        if (this.wantsPause()) this.onPauseRequest?.();
      }
    }, on);
  }

  /** Free the cursor on the game's own account (not the player's Esc): see the pointerlockchange handler. */
  private letting = false;
  private letGo(): void {
    if (!document.pointerLockElement) return;
    this.letting = true;
    document.exitPointerLock?.();
  }

  private canLock(): boolean {
    return this.mode === 'play' && !this.unsaid && !this.talking() && !this.busy && !this.dead && !this.paused;
  }

  /** `click`: asked from the player's own click, which is never held back by the guard against asking every frame. */
  private tryLock(click = false): void {
    const canvas = this.renderer.domElement;
    if (!this.canLock() || document.pointerLockElement === canvas) return;
    const now = performance.now();
    if (!click && now - this.lockTry < 400) return;
    this.lockTry = now;
    if (click) this.lockClick = now;
    try { (canvas.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => this.lockRefused()); } catch { this.lockRefused(); }
  }

  /** When the player last clicked for the lock, and when a refusal was last told. */
  private lockClick = -1e9;
  private lockSaid = -1e9;
  /**
   * The browser refused the lock. The game's own tries (after a dialogue, on waking) may be refused without a word, since the
   * player did nothing; a refused click is told, so nobody is left moving a mouse that does nothing. Later clicks ask again.
   */
  private lockRefused(): void {
    const now = performance.now();
    if (now - this.lockClick > 1500 || now - this.lockSaid < 8000) return;
    if (!this.canLock() || document.pointerLockElement === this.renderer.domElement) return;
    if (settings.tutorial && this.tutor.step === 'look') return; // the first hint already asks for a click
    this.lockSaid = now;
    this.ui.toast('The mouse is free. <b>Click the game</b> to look around.');
  }

  /** Free the cursor while a dialogue or menu needs it; grab it back as soon as play resumes. */
  private syncPointerLock(): void {
    if (document.pointerLockElement && (this.mode !== 'play' || this.talking() || this.dead || this.paused)) { this.letGo(); return; }
    const act = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    if (!this.userFreed && (act?.isActive ?? false)) this.tryLock();
  }

  /** How long a wolf stays down on its haunches before it springs. */
  private windFor(p: Predator): number { return this.days.lesson(p) ? LESSON_WIND : WOLF_WIND; }

  /** How far into its swing the nearest blow coming at you is: 0 if there is none, 1 once it is on its way. */
  private windup(): number {
    let best = 0;
    if (!this.safeFromPredators()) for (const p of this.preds) {
      if (p.pos.distanceTo(this.ppos) > 6) continue;
      if (p.kind === 'wolf' && p.state === 'stalk' && p.wind > 0) best = Math.max(best, p.wind / this.windFor(p));
      else if (p.state === 'charge' && !p.missed && (p.kind === 'wolf' || p.prey === 'you')) best = 1;
    }
    for (const f of this.foes.live()) if (f.state === 'wind' && f.target === 'you' && !f.landed && f.pos.distanceTo(this.ppos) < 6) best = Math.max(best, f.t / f.s.wind);
    return Math.min(1, best);
  }

  /** Your own controls, taught as each is first needed. A blow you are being shown how to avoid comes slowly. */
  private updateTutor(dt: number): void {
    const inp = this.input, i = this.inv, far = (p: THREE.Vector3) => Math.hypot(p.x - this.ppos.x, p.z - this.ppos.z);
    const foes = [...this.preds.filter((p) => p.state === 'stalk' || p.state === 'charge' || p.state === 'recover'), ...this.foes.live()];
    const rate = this.tutor.update({
      free: this.mode === 'play' && !this.arrival && !this.dead && !this.talking() && !this.coaching() && !this.busy && !this.interior,
      epoch: this.epoch, yaw: this.yaw, moving: this.pmoving, running: this.running, crouching: this.crouching,
      fight: this.inFight(), foe: Math.min(99, ...foes.map((f) => far(f.pos))), windup: this.windup(), arm: this.armName,
      striking: this.throwT > 0 && this.throwKind !== 'throw', throwing: this.throwT > 0 && this.throwKind === 'throw',
      heavy: this.heavy, dodging: !!this.dodge, guarding: this.guardAmt > 0.5,
      hp: this.hp, remedy: i.salve + i.cooked + i.bread > 0, spear: i.spear, club: i.club, stick: i.stick, flint: i.flint,
      deer: Math.min(99, ...this.deer.filter((d) => d.alive).map((d) => far(d.pos))),
      met: this.met, hunters: this.npcs.filter((n) => n.role === 'hunter').length,
      locked: document.pointerLockElement === this.renderer.domElement,
      pressed: (k) => inp.wasPressed(k), held: (k) => inp.down.has(k),
    }, dt);
    if (rate < 1) this.jolt.beat(0.15, rate);
    // One thing at a time: while the first hint asks for a click, the pack's toast waits until the mouse is the game's.
    if (this.packSay !== null) {
      this.packSay += dt;
      const locked = document.pointerLockElement === this.renderer.domElement;
      if (locked || !settings.tutorial || this.packSay > 30 || (this.packSay > 2.5 && this.tutor.step !== 'look')) {
        this.packSay = null;
        this.ui.toast('A tribe shelters in a cave over the ridge. <b>Your pack</b> is at your feet: open it to choose what to take.');
      }
    }
  }
  /** Seconds the pack's toast has waited for the mouse to be captured, or null once said (or not due). */
  private packSay: number | null = null;

  /** An arrow round the middle of the screen at whatever is about to strike from out of sight. */
  private updateThreat(): void {
    const at: THREE.Vector3[] = [];
    for (const p of this.preds) if ((p.kind === 'wolf' ? p.wind > 0 || p.state === 'charge' : p.state === 'charge' && p.prey === 'you') && !this.safeFromPredators()) at.push(p.pos);
    if (this.rival && this.rival.wind > 0) at.push(this.rival.n.pos);
    at.push(...this.foes.threats());
    if (this.siege?.alarm) for (const r of this.siege.raiders) if (r.foe === 'you' && r.swing > 0 && !r.landed) at.push(r.pos);
    let best = 0;
    for (const p of at) {
      if (p.distanceTo(this.ppos) > 12) continue;
      const a = Math.atan2(p.x - this.ppos.x, p.z - this.ppos.z) - this.yaw, off = Math.atan2(Math.sin(a), Math.cos(a));
      if (Math.abs(off) > 0.6 && Math.abs(off) > Math.abs(best)) best = off;
    }
    const el = document.getElementById('threat')!;
    el.classList.toggle('on', best !== 0);
    if (best) el.style.transform = `rotate(${-best}rad)`;
  }

  /** Where the aim camera wants to be. `smooth` eases back out after being pushed in by a tree or wall. */
  private placeCamera(dt: number, smooth: boolean): void {
    // Closing in a little while the arm is back, and opening out as a heavy blow goes through.
    this.setFov(this.fov * (1 - 0.13 * this.aimAmt) * (1 + this.heft * (this.heavy ? 0.035 : -0.045)));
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
    const floor = this.interior ? 0.3 : Math.max(heightAt(ex, ez) + 0.3, this.crossing?.holds || this.jetty?.on ? WATER_Y + 0.4 : -99);
    const ey = Math.max(floor, py - dy * this.camDist);
    this.camera.position.set(ex, ey, ez);
    this.camera.lookAt(px + dx * 30, py + dy * 30, pz + dz * 30);
    this.jolt.apply(this.camera);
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

  snapCamera(): void {
    this.yaw = this.pface;
    this.player.root.position.copy(this.ppos);
    this.player.root.rotation.y = this.pface;
    this.placeCamera(0, false);
  }

  /** The haze on a clear day here (weather closes it in). */
  private clearFog = [70, 290];

  private setFog(near: number, far: number): void {
    const f = this.scene.fog as THREE.Fog;
    f.near = near;
    f.far = far;
    this.clearFog = [near, far];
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
      this.interior = kind === 'cave'
        ? here.shelter.kind === 'cave' ? buildCave(this.paintings(), this.epoch > 1 || this.everLit, this.hidesWorked) : buildHall(here.shelter.kind, this.paintings(), this.hidesWorked)
        : buildHut(hut?.seed ?? 0, this.hidesWorked);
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
      const tight = i.rx < 6 ? 0.85 : 1; // a round house is smaller than the cave
      for (const n of this.npcs) {
        if (n.inside !== 'cave' || n.task !== 'shelter' || n.phase !== 3 || k >= spots.length) continue;
        const [x, z] = spots[k++].map((v) => v * tight);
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
    const f = i.fires[0]?.root.position, hearth = new THREE.Vector2(f?.x ?? 2.6, f?.z ?? 0.6);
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
    // Sovereign, come in after you (sovereign3.ts), is not thrown away with it: the chase takes him out of the world itself.
    if (this.sovereignForm.rig?.root.parent === this.interior.root) this.sovereignForm.rig.root.removeFromParent();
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
    this.setFog(70, 290);
  }

  private paintings(): Painting[] {
    const c = this.city5;
    if (c) { // painted in the city's own manner, newest last
      const p: Painting[] = ['ships', 'huts', 'fire', 'fields'];
      if (this.god) p.splice(2, 1, 'god');
      if (c.ward) p.push('nurse');
      if (c.cistern) p.push('water');
      if (c.vote) p.push('vote');
      if (c.war >= WAR.won) p.push('shields');
      return p.slice(-6);
    }
    if (this.epoch >= 3) { // a town's own story: no tents, hide cloaks or cave hands on a brick wall. What Epoch III learned is history by IV.
      const p: Painting[] = ['fields', this.god ? 'god' : 'pots', 'fire'];
      if (this.epoch > 3 || this.wrote) p.push('tablets');
      if (this.epoch > 3 || this.smelted) p.push('copper');
      return p;
    }
    const p: Painting[] = ['hands'];
    if (this.epoch === 2 && this.harvested) p.push('fields');
    if (this.epoch === 2 && this.pots) p.push('pots');
    if (this.everLit) p.push('fire');
    if (this.meatDelivered || this.npcs.some((n) => n.role === 'hunter')) p.push('hunt');
    if (this.god) p.push('god');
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
      if (s.id === 'exit' && this.chase3.inDoorway()) best = { id: 'exit', label: 'He is in the doorway', action: () => this.ui.toast('<b>He stands in the doorway</b>, and there is no way out past him. Wait for him to come in from it.') };
      else if (s.id === 'exit') best = { id: 'exit', label: i.kind === 'cave' && here.shelter.kind === 'cave' ? 'Leave the cave' : 'Step outside', action: () => this.leave() };
      else if (s.id === 'rest') {
        const left = this.beforeRest();
        best = !left.core && !left.more
          ? { id: 'rest', label: `Rest on the ${this.hidesWorked ? 'furs' : 'dry grass'}: let the years pass…`, action: () => this.askTimeSkip() }
          : { id: 'rest', label: `Rest on the ${this.hidesWorked ? 'furs' : 'dry grass'}`, disabled: left.core ? `not yet: ${folk(this.epoch)} still need${this.epoch === 1 ? 's' : ''} you` : left.more === 1 ? 'not yet: teach them one more thing on your list' : `not yet: teach them ${left.more} more things on your list`, action: () => {} };
      } else best = { id: 'paintings', label: here.shelter.kind === 'cave' ? 'Look at the cave paintings' : 'Look at the paintings on the wall', action: () => this.describePaintings() };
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
      tablets: `Someone has painted a clay tablet here, wedge marks and all, as if the ${here.shelter.kind === 'cave' ? 'cave itself' : 'walls themselves'} should keep a record.`,
      copper: 'A kiln with a red heart, and a figure holding up something that shines.',
      pots: 'A row of fat round pots, painted by someone very proud of them.',
      ships: '', nurse: '', water: '', vote: '', shields: '',
    };
    if (this.city5) Object.assign(say, {
      ships: 'A ship with an eye on her bow, under a white sail.',
      huts: 'The temple on its rock.',
      fire: 'Two people and a flame on an altar. They do not know who brought it. They have always known that somebody did.',
      god: '<b>A figure with a ring of light round the head, and people bending to it. The nose is wrong. It is you.</b>',
      fields: 'A farmhouse burning, and a family with its back to it. The black is still wet.',
      nurse: 'Someone on a couch, and a woman holding a cup to them. Nobody has painted that on a wall before.',
      water: 'A fountain, a jar, and a girl waiting for it to fill.',
      vote: 'Someone up on the speaker\'s stone, one hand out, and a crowd that has not made up its mind.',
      shields: 'Four shields in a row, and four crests, and no faces.',
    });
    const p = this.paintings();
    this.ui.toast(p.map((k) => say[k]).join(' ') + (!this.god ? ' <i>You are not in any of them. Good.</i>' : ''), 'big');
  }

  /* ---------------------------------------------------------- huts & the settlement */

  private hutPlot(): [number, number] | null {
    for (const [x, z] of HUT_PLOTS) if (this.world.isClear(x, z, 2.2)) return [x, z];
    return this.hutSpot(9, 16);
  }

  /** A random open spot for a hut (or anything of radius `r`) between two distances from the fire. */
  hutSpot(minR: number, maxR: number, r = 2.4): [number, number] | null {
    const f = this.world.firePos;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * TAU, d = minR + Math.random() * (maxR - minR);
      const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
      if (Math.hypot(x - this.world.meadow.x, z - this.world.meadow.z) < 16) continue;
      if (Math.hypot(x - this.world.flintArea.x, z - this.world.flintArea.z) < 9) continue;
      if (Math.abs(heightAt(x, z) - f.y) > 1.6) continue; // stay on the valley floor, off the hills
      if (this.inCartYard(x, z, r)) continue; // the store's yard is built over by nobody
      if (this.world.isClear(x, z, r)) return [x, z];
    }
    return null;
  }

  /** Note something built, so that a save can put it back. */
  log(k: Built['k'], x: number, z: number, more: Pick<Built, 'r' | 's' | 'asc' | 'm'> = {}): void {
    this.layout.push({ k, epoch: this.epoch, x, z, ...more });
  }

  /** Where the save being rebuilt had one of the things an epoch's setup places. */
  recall(k: Built['k']): Built | undefined { return this.saved?.find((b) => b.k === k); }
  /** Rebuilding a save that knows its layout: nothing should be placed anywhere new. */
  get rebuilding(): boolean { return !!this.saved; }

  /** Put back what was built in `epoch`, in the same order: walls and roads go round whatever was already there. */
  private rebuild(epoch: EpochNo): void { for (const _ of this.puttingBack(epoch)) { /* all at once */ } }

  /** The same, one thing at a time. */
  private *puttingBack(epoch: EpochNo): Generator<void> {
    for (const b of this.saved ?? []) if (b.epoch === epoch && !BY_SETUP.includes(b.k)) { this.putBack(b); yield; }
  }

  private putBack(b: Built): void {
    const { x, z } = b;
    switch (b.k) {
      case 'hut': return this.placeHut(x, z);
      case 'house': return this.placeHouse(x, z);
      case 'brick': { const h = this.huts.find((o) => o.pos.x === x && o.pos.z === z); if (h?.obj.visible) this.brickOver(h); return; } // the setup may have built it over already
      case 'field': this.addField(x, z); return;
      case 'fallow': { const f = this.fields.find((q) => q.pos.x === x && q.pos.z === z); if (f) this.removeField(f); return; }
      case 'hearth': return this.addHearth(x, z);
      case 'rack': return this.addRack(x, z);
      case 'granary': return this.placeGranary(x, z);
      case 'furnace': return this.placeFurnace(x, z);
      case 'cart': return this.placeCart(x, z);
      case 'quern': return this.addQuern();
      case 'pot': return this.addPot();
      case 'villager': return this.addVillager(new THREE.Vector3(x, 0, z));
      case 'palisade': return this.buildPalisade(b.r!);
      case 'roads': return this.buildRoads();
      case 'wall': return this.raiseCityWall(b.r!);
      case 'made': return this.placeMade(b.m!, x, z, b.r!, b.s!);
      case 'monument': return this.placeMonument(x, z, b.r!, b.s!, !!b.asc);
    }
  }

  /** Stand a building at (x, z), facing the fire unless told otherwise, on ground of radius `r` nobody can walk through. */
  private raise<T extends THREE.Object3D>(o: T, x: number, z: number, r: number, { sink = 0, yaw = Math.atan2(this.world.firePos.x - x, this.world.firePos.z - z) } = {}): T {
    o.position.set(x, heightAt(x, z) - sink, z);
    o.rotation.y = yaw;
    this.outdoor.add(o);
    this.world.statics.add(o);
    if (r) this.world.block(x, z, r);
    this.grow(o);
    return o;
  }

  /** One of the buildings Epoch IV's closing years put up: on ground of radius `r`, its model at scale `s`. */
  placeMade(m: keyof typeof MADE, x: number, z: number, r: number, s: number): void {
    if (!MADE[m]) return; // a save from some other build
    this.log('made', x, z, { m, r, s });
    const o = MADE[m]();
    o.scale.setScalar(s);
    this.raise(new THREE.Group().add(o), x, z, r * 0.9, { sink: 0.05 });
  }

  placeHouse(x: number, z: number): void {
    this.log('house', x, z);
    this.raise(M.makeHouse(rngAt(x, z)), x, z, 2.3, { sink: 0.05 });
  }

  /** A mud-brick house where a hut was. */
  private brickOver(h: Hut): void {
    this.log('brick', h.pos.x, h.pos.z);
    h.obj.visible = false;
    this.raise(M.makeHouse(rngAt(h.pos.x, h.pos.z)), h.pos.x, h.pos.z, 0, { sink: 0.05 }); // the hut's ground is taken already
  }

  private placeGranary(x: number, z: number): void {
    this.log('granary', x, z);
    this.raise(M.makeGranary(rngAt(x, z)), x, z, 1.4, { yaw: 0 });
  }

  private placeFurnace(x: number, z: number): void {
    const rng = rngAt(x, z);
    this.log('furnace', x, z);
    this.raise(M.makeFurnace(rng), x, z, 1.0, { yaw: rng() * TAU });
  }

  private placeHut(x: number, z: number): void {
    this.log('hut', x, z);
    const obj = M.makeHut(rngAt(x, z));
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
  grow(o: THREE.Object3D): void {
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
    let moving = false, sp = 2;
    if ((this.siege?.alarm || this.foes.raid) && this.huts.length) {
      // The horn: everyone for the nearest door, and stay behind it.
      if (!v.rig.root.visible) return;
      if (!v.hide) {
        v.hide = this.huts.reduce((a, b) => (b.door.distanceTo(v.pos) < a.door.distanceTo(v.pos) ? b : a)).door;
        v.target = v.hide.clone();
      }
      sp = 5;
      if (!v.target || v.pos.distanceTo(v.hide) < 1) { v.rig.root.visible = false; v.target = null; return; }
    } else if (v.hide) { v.hide = undefined; v.rig.root.visible = true; v.target = null; v.wait = Math.random() * 6; }
    if (v.work && !v.hide && this.mode !== 'end') { sp = v.work.sp; v.target = Math.hypot(v.work.to.x - v.pos.x, v.work.to.z - v.pos.z) > 0.45 ? v.work.to : null; v.wait = 1; }
    if (this.city5 && !v.hide) sp *= this.city5.plague.pace(v);
    if (v.target) {
      const left = Math.hypot(v.target.x - v.pos.x, v.target.z - v.pos.z);
      let way = left >= 0.4 && this.world.nav.steer(v, v.pos, v.target, _step);
      // No way there, and nowhere near it: they stand in a pocket. A moment, then straight out of it.
      if (v.work && !v.hide && !way && left > 4 && !v.slip) { if ((v.wedged = (v.wedged ?? 0) + dt) > 1.5) { v.wedged = 0; v.slip = 2.5; } } else v.wedged = 0;
      if (v.slip && left >= 0.4) { way = true; _step.copy(v.target); } else v.slip = 0;
      if (!way) { v.target = null; v.wait = 2 + Math.random() * 5; }
      else {
        const dx = _step.x - v.pos.x, dz = _step.z - v.pos.z, d = Math.hypot(dx, dz) || 1;
        const s = Math.min(d, sp * dt);
        v.pos.x += (dx / d) * s;
        v.pos.z += (dz / d) * s;
        if (v.slip && (v.slip = Math.max(0, v.slip - s)) === 0) this.world.nav.forget(v);
        v.face = lerpAngle(v.face, Math.atan2(dx, dz), 8 * dt);
        v.walkT += dt * sp * (sp > 3 ? M.RUN_RATE : 1.8);
        moving = true;
      }
    } else if (v.cue && this.mode === 'end') {
      v.face = lerpAngle(v.face, Math.atan2(v.cue.look.x - v.pos.x, v.cue.look.z - v.pos.z), 5 * dt);
    } else if (v.work) {
      v.face = lerpAngle(v.face, Math.atan2(v.work.look.x - v.pos.x, v.work.look.z - v.pos.z), 5 * dt);
    } else if ((v.wait -= dt) <= 0 || this.beasts?.inTeam(v.pos.x, v.pos.z, 0)) {
      v.target = this.openSpot(v.home, 2, 7);
    }
    // Getting nowhere: somewhere else, then; and if even that fails, straight past whatever it is.
    if (moving && (v.t = (v.t ?? 0) + dt) > 1) {
      const far = v.was ? v.pos.distanceTo(v.was) : 9;
      if (far < sp * 0.25) { v.stuck = (v.stuck ?? 0) + 1; this.world.nav.forget(v); if (!v.hide) v.target = this.openSpot(v.home, 2, 7); } else v.stuck = 0;
      v.was = v.pos.clone(); v.t = 0;
    }
    if ((v.stuck ?? 0) < 3 && !v.slip) this.world.resolve(v.pos, 0.35);
    v.pos.y = heightAt(v.pos.x, v.pos.z);
    v.rig.root.position.copy(v.pos);
    v.rig.root.rotation.y = v.face;
    if (v.lie !== undefined) { // sick, in a bed (plague.ts)
      const lie = this.mode === 'play' ? smoothstep(0, 1, v.lie) : 0;
      v.rig.root.rotation.order = 'YXZ';
      v.rig.root.rotation.x = -lie * Math.PI / 2 * 0.96;
      v.rig.root.position.y += lie * 0.16;
    }
    const c = this.mode === 'end' ? v.cue : v.work;
    // Into a pose and out of it, never in one frame.
    const held = c && !moving, e = 1 - Math.exp(-dt * 3.5), p = v.pose ??= { kneel: 0, squat: 0, fear: 0, act: 0 };
    p.kneel += ((held ? c.kneel ?? 0 : 0) - p.kneel) * e;
    p.squat += ((held ? c.squat ?? 0 : 0) - p.squat) * e;
    p.fear += ((held ? c.fear ?? 0 : 0) - p.fear) * e;
    p.act += ((held && c.act ? 1 : 0) - p.act) * e;
    const stride = v.stride = (v.stride ?? 0) + ((moving ? 1 : 0) - (v.stride ?? 0)) * (1 - Math.exp(-dt * 7));
    if (v.haul !== undefined) v.hauling = (v.hauling ?? v.haul) + (v.haul - (v.hauling ?? v.haul)) * e;
    M.animateHuman(v.rig, v.walkT, stride, dt, c?.act && p.act > 0.5 ? 1 + this.elapsed : 0,
      { run: npcRun(moving ? sp : 0), kneel: p.kneel, squat: p.squat, fear: p.fear, haul: v.hauling, act: c?.act });
  }

  /** `log`: false for those a load brings back by other means. */
  addVillager(home: THREE.Vector3, log = true): void {
    if (log) this.log('villager', home.x, home.z);
    const skin = [0xb07a52, 0xc48a5e, 0x9c6a45, 0xb98557, 0xa67248][Math.floor(Math.random() * 5)];
    const beard = Math.random() < 0.4;
    const rig = M.makeHuman({ skin, fur: 0x6e4a2e, hair: 0x2a1e16, beard, female: !beard && Math.random() < 0.8, scale: 0.85 + Math.random() * 0.15 });
    if (this.cloakedCount() >= 3) M.addCloak(rig);
    const pos = new THREE.Vector3(home.x + (Math.random() - 0.5) * 3, 0, home.z + (Math.random() - 0.5) * 3);
    pos.y = heightAt(pos.x, pos.z);
    rig.root.position.copy(pos);
    this.outdoor.add(rig.root);
    this.grow(rig.root);
    this.villagers.push({ rig, pos, home: home.clone(), target: null, wait: Math.random() * 2, walkT: 0, face: Math.random() * TAU });
  }

  private addHearth(x: number, z: number): void {
    this.log('hearth', x, z);
    const f = M.makeFire(rngAt(x, z));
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
    const rng = rngAt(x, z);
    this.log('rack', x, z);
    this.raise(M.makeRack(rng), x, z, 0.9, { yaw: rng() * TAU });
  }

  /** A wooden wall around the village: two instanced meshes, revealed stake by stake. */
  private buildPalisade(radius: number): void {
    const f = this.world.firePos, rng = rngAt(f.x, f.z);
    this.log('palisade', f.x, f.z, { r: radius });
    // A way out toward each place people go: the meadow, the flint rocks, the copper hills, the water and the grassland.
    const gates = [this.world.meadow, this.world.flintArea, this.world.oreArea, this.world.lake, this.world.steppe].map((t) => Math.atan2(t.z - f.z, t.x - f.x));
    const spots: THREE.Matrix4[] = [];
    const tipSpots: THREE.Matrix4[] = [];
    const step = 0.42 / radius;
    const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    for (let a = 0; a < TAU; a += step) {
      if (gates.some((g, i) => Math.cos(a - g) > Math.cos(i ? 0.11 : 0.18))) continue;
      const x = f.x + Math.cos(a) * radius, z = f.z + Math.sin(a) * radius;
      if (!this.world.isClear(x, z, 0.3)) continue;
      const h = 2.2 + rng() * 0.5, y = heightAt(x, z);
      q.setFromAxisAngle(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), (rng() - 0.5) * 0.08);
      spots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), q, new THREE.Vector3(1, h, 1)));
      tipSpots.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h + 0.17, z), q, one));
    }
    const shafts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.15, 1, 5), M.mat(0x6b4a2f), spots.length);
    const tips = new THREE.InstancedMesh(new THREE.ConeGeometry(0.13, 0.35, 5), M.mat(0x7a5434), spots.length);
    spots.forEach((m, i) => { shafts.setMatrixAt(i, m); tips.setMatrixAt(i, tipSpots[i]); });
    for (const im of [shafts, tips]) { im.castShadow = true; im.receiveShadow = true; im.count = 0; this.outdoor.add(im); }
    this.palisade = { shafts, tips, total: spots.length, from: this.skipT };
    this.world.setFence(radius, spots.map((m) => ({ x: m.elements[12], z: m.elements[14] })));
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
      old.forEach((h, i) => ev.push([5 + i * 0.6, () => this.brickOver(h)]));
      for (let i = 0; i < 8; i++) {
        ev.push([7 + i * 0.8, () => { const sp = this.hutSpot(14, 30); if (sp) this.placeHouse(sp[0], sp[1]); }]);
      }
    }
    if (has('potter') || has('baker')) {
      for (let i = 0; i < 4; i++) {
        ev.push([9 + i * 1.2, () => { const sp = this.hutSpot(8, 20); if (sp) this.placeGranary(sp[0], sp[1]); }]);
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
      [17, 'Horses, ships, and iron. The world beyond the walls is starting to arrive.'],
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
        ev.push([4 + i * 0.6, () => { const sp = this.hutSpot(16, 48); if (sp) this.placeHouse(sp[0], sp[1]); }]);
      }
      ev.push([6.5, () => this.dropPalisade()]);
      ev.push([7, () => this.raiseCityWall(58)]);
    }
    if (this.has('smith')) {
      for (let i = 0; i < 3; i++) {
        ev.push([10 + i, () => { const sp = this.hutSpot(10, 34, 1.3); if (sp) this.placeFurnace(sp[0], sp[1]); }]);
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

  private dropPalisade(): void {
    if (this.palisade) this.palisade.shafts.visible = this.palisade.tips.visible = false;
    this.world.setFence(0, null);
  }

  /** The wall the builders put up where the palisade was. */
  private raiseCityWall(radius: number): void {
    this.log('wall', this.world.firePos.x, this.world.firePos.z, { r: radius });
    this.dropPalisade();
    this.buildCityWall(radius);
  }

  /** Scribes leave a monument: a temple to you on the Ascendant path, a house of tablets on the Wanderer's. */
  private addMonument(): void {
    for (const [r, s] of [[8, 1], [6.5, 0.8], [5, 0.62]]) {
      const sp = this.hutSpot(14, 44, r);
      if (sp) return this.placeMonument(sp[0], sp[1], r, s, this.god);
    }
  }

  private placeMonument(x: number, z: number, r: number, s: number, asc: boolean): void {
    this.log('monument', x, z, { r, s, asc });
    // grow() animates the wrapper's scale up to 1, so the size lives on the model inside it.
    const m = asc ? M.makeZiggurat(this.rng) : M.makeArchive(this.rng);
    m.scale.setScalar(s);
    const wrap = this.raise(new THREE.Group().add(m), x, z, r * 0.9, { sink: 0.1 });
    this.monument = { pos: wrap.position, r, yaw: wrap.rotation.y, scale: s, asc, obj: wrap };
  }

  /** Dirt roads out of town toward the meadow, the clay bank, the copper hills and south, to the way in. */
  private buildRoads(): void {
    const f = this.world.firePos;
    this.log('roads', f.x, f.z);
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
  buildCityWall(radius: number, height = 3.4): void {
    const f = this.world.firePos;
    const gate = Math.atan2(this.world.meadow.z - f.z, this.world.meadow.x - f.x);
    const body: THREE.Matrix4[] = [], tops: THREE.Matrix4[] = [];
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    const step = 1.4 / radius;
    for (let a = gate + 0.1; a < gate + TAU - 0.1; a += step) {
      const x = f.x + Math.cos(a) * radius, z = f.z + Math.sin(a) * radius;
      if (!this.world.isClear(x, z, 0.5)) continue;
      const y = heightAt(x, z), h = height;
      q.setFromAxisAngle(up, -a - Math.PI / 2);
      body.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2 - 0.4, z), q, new THREE.Vector3(1, h, 1)));
      tops.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + h - 0.4 + 0.25, z), q, one));
    }
    const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1.45, 1, 1.2), M.mat(0xb08a62), body.length);
    const merlons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.5, 1.2), M.mat(0xa47e58), tops.length);
    body.forEach((m, i) => { walls.setMatrixAt(i, m); merlons.setMatrixAt(i, tops[i]); });
    for (const im of [walls, merlons]) { im.castShadow = true; im.receiveShadow = true; im.count = 0; this.outdoor.add(im); }
    this.world.lop(f.x, f.z, radius);
    this.cityWall = { meshes: [walls, merlons], total: body.length, from: this.skipT, height };
  }

  /* ---------------------------------------------------------- deer */

  private updateDeer(d: Deer, dt: number): void {
    const r = d.rig;
    if (!d.alive) {
      d.deadT += dt;
      M.layDeer(r, dt);
      this.layOnSlope(r.root, d.pos, d.face, Math.min(1, d.deadT * 2.5));
      // Nobody came to butcher it: the scavengers do.
      if (d.carcass && d.deadT > 240) { d.carcass = false; d.deadT = 20; }
      if (!d.carcass && d.deadT > 20) r.root.visible = false;
      if (!d.carcass && d.deadT > 70) {
        d.alive = true;
        d.pos.copy(this.herdPoint(d, 0.8));
        r.body.rotation.z = 0;
        r.body.position.set(0, 0, 0);
        M.settle(r.root, d.face);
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
      const left = Math.hypot(d.target.x - d.pos.x, d.target.z - d.pos.z);
      const on = this.world.nav.steer(d, d.pos, d.target, _step, 1);
      const dx = _step.x - d.pos.x, dz = _step.z - d.pos.z, dist = Math.hypot(dx, dz) || 1;
      if (left < 0.4 || (!on && left < 4)) { d.target = null; d.wait = 3 + Math.random() * 6; }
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
    M.settle(r.root, d.face);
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
    // In Epoch III the town's gathering is the reading of its first record (readRecord): bread before it is only a meal.
    const first = !this.feasted && this.epoch < 3;
    if (first) this.feasted = true;
    // Those the smell brought over are here already: they eat too.
    for (const n of this.npcs) if (n.task === 'errand' && n.errand?.look === this.world.firePos) { n.task = 'wander'; n.errand = null; }
    if (first && this.epoch === 1) {
      this.sound.motif('meal');
      this.later(() => { if (!this.dead && !this.talking()) { M.setHeld(this.player, 'cooked'); this.oneShot('eat', 1.8); this.later(() => this.refreshHeld(), 1850); } }, 1100);
    }
    if (!this.god) this.trust = Math.min(100, this.trust + (first ? 20 : 4));
    this.refreshHeld();
    if (first && this.epoch >= 2) {
      this.ui.toast('The village tears the bread and passes it hand to hand. Food that came from seeds they chose to plant. <b>Nobody here will ever need to wander after the herds again.</b>', 'big');
      this.later(() => this.ui.toast(`Keep teaching: farmers, a baker, a potter. Once they can manage without you, rest on the furs in the <b>${here.shelter.name}</b> to let the years pass.`), 6500);
    } else if (first) {
      this.ui.toast('The whole tribe gathers around the fire. Cooked meat, warmth, light. Something has changed forever.', 'big');
      this.later(() => this.ui.toast('There is no rush to leave. Keep teaching, and once they can manage without you, rest on the furs in the <b>cave</b> to let the years pass.'), 6500);
    } else {
      this.ui.toast(`${folk(this.epoch,false,true)} eat${this.epoch === 1 ? 's' : ''} well tonight. <b>(Food +${22 * portions})</b>`);
    }
    this.gather(null, this.epoch >= 2 ? 'bread' : 'cooked');
    if (this.fireLit) this.fuel = 100;
  }

  /** Everyone free gathers in a ring around the fire for a while. */
  gather(speaker: Npc | null, held: M.ItemKind | null): void {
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
    if (this.epoch === 5) return this.city5!.progress();
    if (this.epoch === 4) {
      const soldiers = this.npcs.filter((n) => n.role === 'soldier').length;
      const kept = this.fired || this.house === HOUSE.raked ? 10 : this.house === HOUSE.saved ? 6 : 0;
      return Math.min(100, (this.bloomBuilt ? 6 : 0) + (this.bloomed ? 9 : 0) + (this.has('ironsmith') ? 12 : 0) + (this.armed ? 4 : 0)
        + Math.min(soldiers, 4) * 4 + (this.raided ? 12 : 0) + (this.feasted ? 6 : 0) + Math.min(this.ironheads, 4) + kept
        + (this.well === 3 ? 5 : 0) + (this.letters ? 4 : 0) + Math.min(this.letters, 5) * 0.8 + (this.refugees === 2 ? 3 : 0)
        + Math.min(this.granary, 20) * 0.2 + (this.food >= 50 ? 3 : 0));
    }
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
    const wand = !this.god;
    const row = (k: string, v: string) => `<div class="sum-row"><span>${k}</span><b>${v}</b></div>`;
    const next = document.getElementById('next-epoch') as HTMLButtonElement;
    this.progressHist[this.epoch - 1] = this.progress();
    if (this.epoch !== 1) { this.ending[this.epoch](row, next); return; }
    this.offerNext(next, 'Follow them north');
    const YEAR_FROM = ERAS[1].from, YEAR_TO = ERAS[1].to;
    const epilogue = wand
      ? `You lived through ${num(YEAR_FROM - YEAR_TO)} years, never staying long enough for anyone to notice you don't age. <b>But people do not stay. The herds are moving north, and the tribe is going after them.</b>`
      : `You lived through ${num(YEAR_FROM - YEAR_TO)} years as a living legend. The story of the Fire-Giver outlived that tribe by a hundred thousand years. <b>In Epoch II, humanity already knows your name, and looks to you for answers.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">Habitual fire use reached in <b>c. 800,000 BCE</b>, about <b>400,000 years ahead</b> of the original timeline.</p>
      ${row('Route', ROUTE_NAME[this.route])}
      ${row('How they saw you', this.dressed === 'coat' ? 'In the 2879 coat' : 'In a hide wrap')}
      ${row('Days taken', String(this.day))}
      ${row(`Found in ${here.name.replace('The ', 'the ')}`, `${this.finds.count().found} / ${this.finds.count().of}`)}
      ${row('Tribe members who know fire', `${knows} / ${this.npcs.length}`)}
      ${row('Trained hunters', String(hunters))}
      ${row('Cloaked against the cold', `${this.cloakedCount()} / ${this.npcs.length}`)}
      ${row('Huts standing by 10,000 BCE', String(this.huts.length))}
      ${wand ? row('Trust', String(Math.round(this.trust))) : row('Dependence', String(Math.round(this.dependence)))}
      ${row('Divergence', String(Math.round(this.divergence)))}
      ${row('Humanity progress', `${this.progress()}`)}
      <p class="sum-epilogue">${epilogue}</p>
      <p class="sum-note">${this.routeNote()}</p>`;
    this.beginFinale();
  }

  /** The summary's way on to the next epoch, if the story goes further yet. */
  private offerNext(next: HTMLButtonElement, how = 'Continue'): void {
    const to = nextEra(this.epoch);
    next.disabled = !to;
    next.textContent = to ? `${how}: ${eraTitle(to)}` : this.epoch === 5 ? 'Epoch VI (coming soon)' : 'Epoch V (coming soon)';
  }

  private endEpoch2(row: (k: string, v: string) => string, next: HTMLButtonElement): void {
    const wand = !this.god;
    const farmers = this.npcs.filter((n) => n.role === 'farmer').length;
    const has = (r: Role) => this.npcs.some((n) => n.role === r);
    const span = num(ERAS[2].from - ERAS[2].to);
    document.getElementById('sum-kicker')!.textContent = 'Epoch II complete';
    document.getElementById('sum-title')!.textContent = 'The First Harvest';
    this.offerNext(next, 'Go down to the rivers');
    const epilogue = wand
      ? `You lived through another ${span} years, a different stranger in every lifetime. <b>The village became a town, and the town has started counting its grain on clay tablets.</b>`
      : `You lived through another ${span} years as the god of the harvest. <b>Priests now speak for you, and they keep the granary keys.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">Farming took hold in <b>c. 10,000 BCE</b>, on the hills where the wild grain already grew.</p>
      ${row('Route', ROUTE_NAME[this.route])}
      ${row('Days taken', String(this.day))}
      ${row(`Found in ${here.name.replace('The ', 'the ')}`, `${this.finds.count().found} / ${this.finds.count().of}`)}
      ${row('Farmers trained', String(farmers))}
      ${row('Baker', has('baker') ? 'Yes' : 'No')}
      ${row('Potter', has('potter') ? `Yes, ${this.pots} pots` : 'No')}
      ${row('Fields by 3,500 BCE', String(this.fields.length))}
      ${wand ? row('Trust', String(Math.round(this.trust))) : row('Dependence', String(Math.round(this.dependence)))}
      ${row('Divergence', String(Math.round(this.divergence)))}
      ${row('Progress this epoch', `${Math.round(this.progress())}`)}
      ${row('Humanity progress (both epochs)', `${this.overallProgress()}`)}
      <p class="sum-epilogue">${epilogue}</p>
      <p class="sum-note">${this.routeNote()}</p>`;
    this.beginFinale();
  }

  private overallProgress(): number {
    const h = this.progressHist.filter((p) => p !== undefined);
    return h.length ? Math.round(h.reduce((a, b) => a + b, 0) / h.length) : 0;
  }

  private endEpoch3(row: (k: string, v: string) => string, next: HTMLButtonElement): void {
    const wand = !this.god;
    const scribes = this.npcs.filter((n) => n.role === 'scribe').length;
    const span = num(ERAS[3].from - ERAS[3].to);
    document.getElementById('sum-kicker')!.textContent = 'Epoch III complete';
    document.getElementById('sum-title')!.textContent = 'Marks in Clay';
    this.offerNext(next);
    const epilogue = wand
      ? `You lived through another ${span} years: a trader, a copyist, a stranger at the gate. <b>The town became a city, and the city keeps its own memory now, in rooms full of clay.</b>`
      : `You lived through another ${span} years at the top of the temple steps. <b>Every tablet in the city begins with your name. The priests who write them decide what you said.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">Writing began in <b>c. 3,500 BCE</b>, as a way to stop arguing about grain. It never stopped being useful.</p>
      ${row('Route', ROUTE_NAME[this.route])}
      ${row('Days taken', String(this.day))}
      ${row(`Found in ${here.name.replace('The ', 'the ')}`, `${this.finds.count().found} / ${this.finds.count().of}`)}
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
      <p class="sum-note">${this.routeNote()}</p>`;
    this.beginFinale();
  }

  private endEpoch4(row: (k: string, v: string) => string, next: HTMLButtonElement): void {
    const wand = !this.god;
    const soldiers = this.siege!.soldiers().length;
    const span = num(ERAS[4].from - ERAS[4].to);
    document.getElementById('sum-kicker')!.textContent = 'Epoch IV complete';
    document.getElementById('sum-title')!.textContent = 'The Sea Raiders';
    this.offerNext(next);
    const epilogue = wand
      ? `You lived through another ${span} years, and for the first few hundred of them there was hardly anyone to trade a story with. <b>Now there are ships in the bay, and a city on the far side of it that does not like the look of this one.</b>`
      : `You lived through another ${span} years in a temple, being asked about the weather. They carved the raid into its wall, with you twice as tall as everyone else. <b>The soldiers who stood in the breach are very small, and at the edge.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">Within about fifty years of <b>1177 BCE</b>, most of the great cities of the Bronze Age had been burned or abandoned. Iron needs no tin, and no trade with anyone.</p>
      ${row('Route', ROUTE_NAME[this.route])}
      ${row('Days taken', String(this.day))}
      ${row(`Found in ${here.name.replace('The ', 'the ')}`, `${this.finds.count().found} / ${this.finds.count().of}`)}
      ${row('Ironsmith', this.has('ironsmith') ? 'Yes' : 'No')}
      ${row('Soldiers trained', String(soldiers))}
      ${row('Iron spearheads', String(this.ironheads))}
      ${row('Grain lost to the raid', String(this.lootLost))}
      ${this.siege!.city.summaryRows(row)}
      ${wand ? row('Trust', String(Math.round(this.trust))) : row('Dependence', String(Math.round(this.dependence)))}
      ${row('Divergence', String(Math.round(this.divergence)))}
      ${row('Progress this epoch', `${Math.round(this.progress())}`)}
      ${row('Humanity progress (all epochs)', `${this.overallProgress()}`)}
      <p class="sum-epilogue">${epilogue}</p>
      <p class="sum-note">${this.routeNote()}</p>`;
    this.beginFinale();
  }

  private endEpoch5(row: (k: string, v: string) => string, next: HTMLButtonElement): void {
    const wand = !this.god;
    const span = num(ERAS[5].from - ERAS[5].to);
    document.getElementById('sum-kicker')!.textContent = 'Epoch V complete';
    document.getElementById('sum-title')!.textContent = 'The Plague Inside the Walls';
    this.offerNext(next);
    const epilogue = wand
      ? `You lived through another ${span} years: a water carrier, a ward hand, a name on nobody's list. They still boil the water, and nobody remembers who asked them to. <b>The city is a rich port in somebody else's empire now, and the empire is choosing sides.</b>`
      : `You lived through another ${span} years as the god of getting well. They bring you little clay hands and feet, one for each that healed. <b>The city is a rich port in somebody else's empire now, and both sides of its next war have sent to ask which of them you favour.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">The plague of <b>430 BCE</b> killed perhaps one in four of the people behind that wall, and came back twice. In the history you remember, nobody there ever found out what helped.</p>
      ${row('Route', ROUTE_NAME[this.route])}
      ${row('Days taken', String(this.day))}
      ${row(`Found in ${here.name.replace('The ', 'the ')}`, `${this.finds.count().found} / ${this.finds.count().of}`)}
      ${this.city5!.summaryRows(row)}
      ${wand ? row('Trust', String(Math.round(this.trust))) : row('Dependence', String(Math.round(this.dependence)))}
      ${row('Might', String(Math.round(this.might)))}
      ${row('Divergence', String(Math.round(this.divergence)))}
      ${row('Progress this epoch', `${Math.round(this.progress())}`)}
      ${row('Humanity progress (all epochs)', `${this.overallProgress()}`)}
      <p class="sum-epilogue">${epilogue}</p>
      <p class="sum-note">${this.routeNote()}</p>`;
    this.beginFinale();
  }

  /* ---------------------------------------------------------- next epochs, saves, dev shortcuts */

  /** From an epoch summary: walk back into the valley thousands of years later. */
  nextEpoch(): void {
    const to = nextEra(this.epoch);
    if (this.mode !== 'end' || !to || this.busy) return;
    this.ui.hide('summary');
    // The ending is over: everyone back to their own business, you on your feet and empty-handed.
    if (this.finale) {
      for (const n of this.npcs) if (n.task === 'errand') { n.task = 'wander'; n.errand = null; n.target = null; this.setNpcHeld(n, this.roleItem(n.role)); }
      for (const v of this.villagers) { v.cue = undefined; v.target = null; }
      M.setHeld(this.player, null);
      M.animateHuman(this.player, 0, 0, 1, 0); // up off your heels while the summary still covers it
    }
    this.finale = null;
    if (this.migrate(to)) return;
    // No storage to carry anything over a reload: the next age happens right here.
    this.transition(() => {
      for (const _ of this.setup[to]() ?? []) { /* all at once */ }
      this.save();
      this.autosave(true);
    });
  }

  /**
   * The people move on, and you with them. The next land is a world of its own, so it is built by a fresh Game (on the
   * same page, by main.ts; a reload where nothing has hooked that up): what
   * crosses over is what a generation can carry, meaning what they know, what they think of you, and what you own. The
   * town is laid out again where they stop, from everything you taught. False if nothing can be stored.
   */
  private migrate(to: LaterEpoch): boolean {
    const data: SaveData = {
      epoch: to, div: { ...this.div }, divergence: this.divergence, dependence: this.dependence + (this.god ? 5 : 0),
      progress: [...this.progressHist], roles: this.npcs.map((n) => n.role), awe: this.awe * 0.85, dressed: this.dressed,
      lighter: this.lighterOn ? this.lighterCharge : 0, kit: this.kitOn, place: LAND_OF[to], might: this.might * 0.85, edge: this.edge, playTime: this.playTime,
      past4: to === 5 ? { letters: this.letters, well: this.well, refugees: this.refugees, fired: this.fired, lineLost: this.lineLost, might: this.might } : undefined,
      sovereign: this.sovereign.save(),
    };
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      sessionStorage.setItem(JOURNEY, JSON.stringify({ from: here.id, to: data.place, epoch: to }));
      sessionStorage.setItem('epoch.retry', 'continue');
    } catch { return false; }
    this.skipExitSave = true;
    if (this.onMigrate && (reachedOnFoot(data.place!) || PLACES[data.place!].bySea)) { this.beginLeaving(data.place!); this.onMigrate(); return true; }
    this.ui.fade(true);
    setTimeout(() => location.reload(), 600);
    return true;
  }

  /** Set by main.ts: build the next land on this page instead of reloading it (the save and the trip are stored first). */
  onMigrate: (() => void) | null = null;

  /* ============================================================ the way on */

  /**
   * After the summary: the young ones have gone on ahead, north through the pass, and you follow them. You walk there yourself,
   * and main.ts builds the next land while you are in the canyon and swaps it in at the halfway bend (see noise.ts, PASS).
   * Raids and the day's troubles are over for this land.
   */
  leaving: PlaceId | null = null;
  /** A pier you can walk out on, and the ship you cross to the next land in, from the time she waits for you until she has gone (crossing.ts). */
  jetty: Jetty | null = null;
  crossing: Crossing | null = null;

  private beginLeaving(to: PlaceId): void {
    this.leaving = to;
    this.foes.clear();
    this.cancelLesson(true);
    this.closeDialogue();
    this.mode = 'play';
    this.paused = false;
    this.ui.fade(false);
    this.ui.show('hud');
    this.tryLock();
    const p = PLACES[to];
    // Travelling light: a spear and a pot of salve, exactly what the next land's game starts you with (Game.roadParty), so
    // nothing changes in your hands when it takes over in the canyon. Nothing else in a pack ever crossed to a new land.
    this.inv = { ...EMPTY_INV, spear: 1, salve: 1 };
    this.refreshHeld();
    if (p.bySea) {
      const h = this.siege!.city.harbour();
      this.siege!.open();
      this.jetty = new Sea.Jetty(this, h.at, h.yaw, h.side);
      this.crossing = new Sea.Crossing(this, this.jetty);
      this.ui.toast(`<b>The young ones are going</b>, over the sea, to ${p.land}. Over the years the breach in the wall has become the way down to the harbour, and there is a ship at the pier with a striped sail. <b>She is waiting for one more.</b> You leave the rest behind and take a spear and a pot of salve.`, 'big');
      return;
    }
    // The rockfall that choked the crack in the mountains: over the years, they dug and levered a way through it.
    this.world.openPass('out');
    this.ui.toast(`<b>The young ones have gone on ahead</b>, north, through the crack in the mountains, to ${p.land}. Over the years they have cleared the rockfall that choked it. Their tracks are fresh. <b>Follow them.</b> You leave the rest behind and take a spear and a pot of salve for the road.`, 'big');
  }

  /** Where you are in the way on, if you are in it. */
  inWayOn(): PassSpot | null {
    const p = passAt(this.ppos.x, this.ppos.z);
    return p && p.way === 'out' ? p : null;
  }

  /** Where you are in the way in, if you are in it. */
  inWayIn(): PassSpot | null {
    const p = passAt(this.ppos.x, this.ppos.z);
    return p && p.way === 'in' ? p : null;
  }

  /** Everything the next game needs to carry on the walk from the same step: where you are in the canyon, how you look, the light. */
  handOver(): { s: number; lat: number; yaw: number; pitch: number; pface: number; zoom: number; camDist: number; phase: number; wet: number; mist: number; walk: number } {
    const p = passAt(this.ppos.x, this.ppos.z)!;
    return { s: p.s, lat: p.lat, yaw: this.yaw, pitch: this.pitch, pface: this.pface, zoom: this.zoom, camDist: this.camDist, phase: this.phase, wet: this.days.wet, mist: this.days.mist, walk: this.pwalk };
  }

  /**
   * Walk on out of the way in, from exactly where the last land's game left you in its way on: same step, same look, same
   * time of day. Somebody is waiting on the road beyond, as on any road in.
   */
  enterByPass(h: ReturnType<Game['handOver']>): void {
    // You walked in through it, so it is open behind you (before the camera is placed: the rockfall would stop it short).
    // Once you are out, it comes down, and there is no way back.
    this.world.openPass('in');
    this.grass.gently(); // no grass in a canyon: it can grow in over a few frames, not in the one that switches lands
    const q = passPoint('in', h.s, h.lat);
    this.ppos.set(q.x, heightAt(q.x, q.z), q.z);
    this.yaw = h.yaw; this.pitch = h.pitch; this.pface = h.pface; this.zoom = h.zoom;
    this.phase = h.phase; this.wasNight = this.isNight(); this.pwalk = h.walk; // the step carries on, it does not start again
    this.days.carryWeather(h.wet, h.mist);
    this.player.root.position.copy(this.ppos);
    this.player.root.rotation.y = this.pface;
    this.placeCamera(0, false);
    this.camDist = h.camDist;
    this.placeCamera(0, false);
    this.refreshHeld();
    if (!this.foes.bands.length) this.roadParty(passPoint('in', PASS.L)); // (if there was no time for it before: prepare)
    let shaken = 0;
    this.world.onRockfall = (at) => {
      // The ground shakes under you with the first of it, and less with the rest.
      if (this.ppos.distanceTo(at) > 60 || shaken > 4) return;
      this.jolt.hit(0.02, 0.9 / (1 + shaken++));
    };
    // The land's name came up over the canyon's mouth (main.ts, passYears).
    this.outOfPass(() => {
      this.ui.toast(`The canyon opens out onto ${here.land}. Their smoke is to the ${this.compassTo(this.world.firePos)}.`, 'big');
      this.later(() => {
        this.world.shutPass('in', true);
        const at = passPoint('in', PASS.L - 18), v = new THREE.Vector3(at.x, heightAt(at.x, at.z), at.z);
        this.sound.play('thunder', { at: v, rate: 0.55, vol: 1, carry: 40 });
        for (let i = 0; i < 6; i++) this.sound.play('land', { at: v, rate: 0.5 + Math.random() * 0.3, delay: 0.6 + i * 0.35 + Math.random() * 0.2, carry: 30 });
        this.later(() => this.ui.toast('Behind you, the canyon walls give way. Rock thunders down where you just walked, and the dust takes a long time to settle. <b>There is no going back.</b>'), 1800);
      }, 1500);
    });
    this.autosave(true, true);
  }

  /** The same for a crossing: how you stood and looked, and the light. Where you stand on the ship, she knows. */
  shipOver(): { yaw: number; pitch: number; pface: number; zoom: number; camDist: number; phase: number; wet: number; elapsed: number; walk: number; you: { x: number; z: number } } {
    return { yaw: this.yaw, pitch: this.pitch, pface: this.pface, zoom: this.zoom, camDist: this.camDist, phase: this.phase, wet: this.days.wet, elapsed: this.elapsed, walk: this.pwalk, you: this.crossing!.lift() };
  }

  /** Sail on in, out of the fog the last land's game sailed into: same deck, same step, same look (all of it turned, together, to the new shore). */
  enterByShip(c: Crossing, h: ReturnType<Game['shipOver']>): void {
    this.grass.gently();
    this.crossing = c;
    const turn = c.enter(this, this.jetty!, h.you);
    this.yaw = h.yaw + turn; this.pface = h.pface + turn; this.pitch = h.pitch; this.zoom = h.zoom;
    this.phase = h.phase; this.wasNight = this.isNight(); this.elapsed = h.elapsed; this.pwalk = h.walk;
    this.days.carryWeather(h.wet, 1);
    this.player.root.position.copy(this.ppos);
    this.player.root.rotation.y = this.pface;
    this.placeCamera(0, false);
    this.camDist = h.camDist;
    this.placeCamera(0, false);
    this.seaParty();
    this.outOfPass(() => this.ui.toast(`The fog lifts off the water, and there is ${here.land}. <b>${here.name}</b>: a harbour, a wall, and a temple on a rock over all of it. And beyond, a great deal of smoke.`, 'big'));
    this.autosave(true, true);
  }

  /** The crossing was broken off in the fog by a reload, and told on the map: put down on the quay. */
  arriveBySea(): void {
    const q = this.city5!.quay;
    this.arrive(q.x, q.z);
    this.seaParty();
    this.later(() => this.ui.toast(`<b>${here.name}.</b> The ship has put you down on the quay and gone on to the next harbour. The harbour gate is straight ahead. You have a spear, and one pot of salve <i>(V)</i>.`, 'big'), 7200);
    this.autosave(true, true);
  }

  /** What you bring over the sea is what you would have brought by road. Nobody lies in wait on a quay. */
  private seaParty(): void {
    this.city5!.bySea();
    this.inv.spear = Math.max(this.inv.spear, 1);
    this.inv.salve += 1;
    this.refreshHeld();
  }

  /** Run `fn` once you are out of the way in (at once, if you are not in it), or out of the fog. */
  private outOfPass(fn: () => void): void {
    const wait = (): void => { if (this.crossing?.fogged() || (this.inWayIn()?.s ?? PASS.L) < PASS.L - 2) this.later(wait, 400); else fn(); };
    this.later(wait, 300);
  }

  /** The epoch's title card. Walking in through the canyon, it waits for the canyon to open out: in the dark of the rock the
   * years are still counting down over your head, and the card's date would argue with them. */
  private epochCard(html: string): void {
    this.outOfPass(() => this.ui.toast(html, 'big'));
  }

  /** Just off the road into a new land: the town is a thread of smoke, a good walk away, and you are not the only one on the road. */
  arriveByRoad(): void {
    const at = ARRIVAL;
    this.arrive(at.x, at.z);
    this.roadParty(at);
    this.later(() => this.ui.toast(`<b>${here.name}.</b> You have walked a long way to get to ${here.land}. Their smoke is to the ${this.compassTo(this.world.firePos)}. You have a spear, and one pot of salve <i>(V)</i>.`, 'big'), 7200);
    this.autosave(true, true);
  }

  /** Somebody waiting a third of the way along the road from `at` to the town; and a spear and a pot of salve for the walk. */
  private roadParty(at: { x: number; z: number }): void { for (const _ of this.roadPartying(at)); }

  /** The same a little at a time (Game.prepare): finding the way in can take a long road's search tens of ms. */
  private *roadPartying(at: { x: number; z: number }, every = Infinity): Generator<boolean> {
    const f = this.world.firePos;
    // A third of the way in, beside the way you are about to walk.
    const way = (yield* this.world.nav.pathSteps(at.x, at.z, f.x, f.z, 0, every)).way, mid = new THREE.Vector3(at.x, 0, at.z);
    for (let i = 0, left = 38; i < way.length && left > 0; i += 2) {
      const dx = way[i] - mid.x, dz = way[i + 1] - mid.z, d = Math.hypot(dx, dz), k = Math.min(1, left / (d || 1));
      mid.x += dx * k; mid.z += dz * k; left -= d;
    }
    const who: Partial<Record<EpochNo, FoeKind[]>> = { 2: ['fighter', 'thrower'], 3: ['fighter', 'fighter', 'thrower'], 4: ['fighter', 'fighter', 'brute'], 5: ['fighter', 'fighter', 'thrower'] };
    this.foes.spawn('road', who[this.epoch] ?? ['fighter'], mid.x + 4, mid.z, 'wait', () => this.ui.toast('The road is quiet again. The smoke is still there, up ahead.'));
    this.inv.spear = Math.max(this.inv.spear, 1);
    this.inv.salve += 1;
    this.refreshHeld();
  }

  private compassTo(p: THREE.Vector3): string {
    const a = Math.atan2(p.x - this.ppos.x, -(p.z - this.ppos.z)) / (TAU / 8);
    return ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][((Math.round(a) % 8) + 8) % 8];
  }

  private save(): void {
    const data: SaveData = {
      epoch: this.epoch, div: { ...this.div }, divergence: this.divergence, dependence: this.dependence,
      progress: this.progressHist, roles: this.inherited, awe: this.awe, dressed: this.dressed, place: here.id, might: this.might, edge: this.edge, playTime: this.playTime,
      lighter: this.lighterOn ? this.lighterCharge : 0, kit: this.kitOn, layout: this.layout.slice(0, this.layoutStart), past4: this.past4,
      sovereign: this.sovereign.save(),
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* private mode: no saves */ }
  }

  /** Sovereign's record from a save (nothing, for a new game), written into the checkpoint whenever it changes. */
  setRecord(raw?: unknown): void { this.sovereign = new Sovereign(raw, () => this.keepRecord()); }

  /**
   * Sovereign's record has changed: put it in this epoch's checkpoint too, so that dying and going on from the
   * checkpoint does not make him forget what he learned since the epoch began. Only the record changes there; the rest
   * stays as the epoch began. Epoch I has no checkpoint (a death starts it over from the gate): `retry` carries it.
   */
  private keepRecord(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      const s = raw ? (JSON.parse(raw) as SaveData) : null;
      if (!s || s.epoch !== this.epoch || (s.place ?? 'valley') !== here.id) return;
      s.sovereign = this.sovereign.save();
      localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    } catch { /* private mode, or a damaged checkpoint: it keeps what it had */ }
  }

  /* ---------------------------------------------------------- settings, pause, full saves */

  applySettings(s: Settings): void {
    this.sens = CAM_SENS * s.sensitivity;
    this.invertY = s.invertY;
    this.jolt.shake = s.shake;
    this.fov = s.fov;
    // Only if it has changed: setting it wipes the picture, and the next land's game is made while this one's is on the screen.
    // What is drawn: the player's choice, or less while automatic quality has had to give something up (quality.ts).
    const look = quality.look(s);
    const px = look.resolution, was = this.renderer.getSize(new THREE.Vector2());
    if (this.renderer.getPixelRatio() !== px) this.renderer.setPixelRatio(px);
    if (was.x !== innerWidth || was.y !== innerHeight) this.renderer.setSize(innerWidth, innerHeight);
    const size = look.shadows === 'high' ? 2048 : 1024;
    this.post.full = this.world.water.mirror = look.effects === 'high';
    this.sun.castShadow = look.shadows !== 'off';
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

  /**
   * Why you can't save right now, or null if you can. `force` skips the fade check (saving inside a transition).
   * `leaving`: the page is closing. A conversation or a lesson is no reason to lose everything: save what is
   * around it (neither is in a save; you come back to the world just before it).
   */
  saveBlock(force = false, leaving = false): string | null {
    if (this.mode === 'skip') return 'The years are passing. Save once you have arrived.';
    if (this.mode !== 'play') return 'There is nothing to save yet.';
    if (this.dead) return 'You cannot save after you have died.';
    if (this.arrival) return 'Wait until you have landed.';
    if (this.busy && !force) return 'Wait a moment.';
    if (this.siege?.alarm) return 'Not while they are at the wall.';
    if (this.foes.raid || this.foes.near(this.ppos, 25)) return 'Not in the middle of a fight.';
    if (this.siege?.city.burning()) return 'Not while the house of tablets is burning.';
    if (this.crossing?.holds && !force && !leaving) return 'Wait until you are ashore.';
    if (this.lesson && !leaving) return 'Finish or stop the lesson first.';
    if (this.talking() && !leaving) return 'Close the conversation first.';
    return null;
  }

  snapshot(): Snapshot {
    // A save has no ship in it, and nobody is put down on a pier: the quay does for both.
    const pos = this.interior ? this.returnPos : (this.crossing?.holds || this.jetty?.on) && this.city5 ? this.city5.quay : this.ppos;
    const num = (k: string) => (this as unknown as Record<string, number>)[k];
    const flag = (k: string) => (this as unknown as Record<string, boolean>)[k];
    return {
      v: 2, savedAt: Date.now(), playTime: this.playTime, epoch: this.epoch,
      base: {
        epoch: this.epoch, div: { ...this.div }, divergence: this.divergence, dependence: this.dependence,
        progress: [...this.progressHist], roles: [...this.inherited], awe: this.awe, dressed: this.dressed, place: here.id,
        lighter: this.lighterOn ? this.lighterCharge : 0, kit: this.kitOn, layout: [...this.layout], past4: this.past4,
        sovereign: this.sovereign.save(),
      },
      player: { x: pos.x, z: pos.z, face: this.interior ? this.returnFace : this.pface, pitch: this.pitch, hp: this.hp, dressed: this.dressed },
      day: this.day, phase: this.phase,
      stats: Object.fromEntries(SNAP_STATS.map((k) => [k, num(k)])),
      flags: Object.fromEntries(SNAP_FLAGS.map((k) => [k, flag(k)])),
      inv: { ...this.inv },
      done: [...this.done],
      city5: this.city5?.save(),
      npcs: this.npcs.map((n) => ({ role: n.role, knowsFire: n.knowsFire, cloaked: n.cloaked, talked: n.talked, hp: n.hp, x: n.pos.x, z: n.pos.z, drilled: n.drilled })),
      huts: this.epoch === 1 ? this.huts.map((h) => [h.pos.x, h.pos.z] as [number, number]) : [],
      fields: this.fields.map((f) => ({ x: f.pos.x, z: f.pos.z, growth: f.growth, sown: f.sown })),
      pots: this.pots,
      carts: this.carts.length,
      bitten: this.bitten,
      pack: this.pack && this.epoch === 1 ? [this.pack.pos.x, this.pack.pos.z] : null,
    };
  }

  /** Write a full save. Returns an error message, or null when it worked. */
  saveTo(slot: SlotId, force = false, leaving = false): string | null {
    const why = this.saveBlock(force, leaving);
    if (why) return why;
    return writeSlot(slot, this.snapshot()) ? null : 'The browser refused to store the save (storage full or private mode).';
  }

  /** Autosave now if it can, and say so. Called on a timer, at each new epoch and when the page closes. */
  autosave(force = false, quiet = false, leaving = false): void {
    if (!settings.autosave) return;
    if (this.saveTo('auto', force, leaving)) return;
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
    // Old snapshots keep their path at the top, not in base.
    const div = divFromSave({ ...s.base, path: s.base?.path ?? s.path, divergence: s.base?.div ? undefined : s.stats.divergence ?? s.base?.divergence });
    if (s.epoch === 1) this.start(true, div, s.stats.awe ?? 0);
    else this.resume(s.epoch, div, { ...s.base, div }, true);
    const before = new Set(this.npcs.map((n) => n.role));
    this.div = { ...div };
    const rec = this as unknown as Record<string, number | boolean>;
    for (const k of SNAP_STATS) if (typeof s.stats[k] === 'number') rec[k] = s.stats[k];
    for (const k of SNAP_FLAGS) if (typeof s.flags[k] === 'boolean') rec[k] = s.flags[k];
    // Saved between being spotted and speaking to anyone: the scare (the scatter, the guards) is not in a save, and
    // without it they would hide in the cave for good. They have not seen you yet; it plays again as you come.
    if (s.epoch === 1 && this.seen && !this.met) this.seen = this.contacted = false;
    this.playTime = s.playTime || 0;
    this.day = s.day;
    this.phase = s.phase;
    this.wasNight = this.isNight();
    this.inv = { ...EMPTY_INV, ...s.inv };
    this.done = new Set(s.done);
    // Bread shared before the first record used to count as the town's gathering, and the record could never be read out.
    if (s.epoch === 3 && this.feasted && !this.recorded) { this.feasted = false; this.done.delete('feast'); }
    this.setDressed(s.player.dressed);
    this.hp = s.player.hp;
    this.bitten = s.bitten ?? -1;
    this.doctor.torn = s.torn ?? [];
    this.setRecord(s.base.sovereign);

    // The fire pit.
    this.fire.logs.visible = this.fireBuilt;
    this.world.fireCollider = this.fireBuilt ? { x: this.world.firePos.x, z: this.world.firePos.z, r: 0.9 } : null;

    // The people, in the order this epoch made them.
    if (s.epoch === 4 && this.refugees === 2) this.siege!.city.admitted();
    this.city5?.thin(s.city5);
    s.npcs.forEach((d, i) => {
      const n = this.npcs[i];
      if (!n) return;
      n.role = d.role as Role;
      n.knowsFire = d.knowsFire;
      n.talked = d.talked;
      n.hp = d.hp;
      n.drilled = d.drilled ?? null;
      if (d.cloaked) this.giveCloak(n);
      if (Number.isFinite(d.x) && Number.isFinite(d.z)) n.pos.set(d.x, 0, d.z);
      else this.doctor.torn.push(`where ${n.name} stood`);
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
      // Without a recorded layout the town is laid out afresh, and may have come out with more fields than it had.
      for (const f of this.fields.slice(s.fields.length)) this.removeField(f);
      if (!s.base.layout && this.npcs.some((n) => n.role === 'baker') && !before.has('baker')) this.addQuern();
      while (this.pots < s.pots) this.addPot();
    }
    if (s.epoch >= 3) for (let i = this.carts.length; i < s.carts; i++) this.addCart();
    this.siege?.restore();
    this.city5?.restore(s.city5);
    if (s.pack) this.placePack(s.pack[0], s.pack[1]);
    this.settle();
    // Saved before the black wolf's first hunt was over: it is not in a save, so it starts again from the top
    // (you come over the ridge to it again), instead of never happening.
    if (s.epoch === 1 && !this.done.has('hunted1') && !this.met) this.days.begin();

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
    if (this.saved) this.rebuild(1);
    else {
      if (roles.includes('builder')) for (let i = 0; i < 4; i++) { const p = this.hutPlot(); if (p) this.placeHut(p[0], p[1]); }
      this.runTimelapse(() => this.planTimelapse());
    }
    if (this.palisade) this.palisade.shafts.count = this.palisade.tips.count = this.palisade.total;
    this.progressHist[0] ??= this.progress();
  }

  /** Same for Epoch II: plant its fields and build its farming village. */
  private fakeEpoch2(roles: Role[]): void {
    this.npcs.forEach((n, i) => { n.role = roles[i] ?? 'none'; });
    this.planted = this.harvested = this.baked = this.feasted = this.met = true;
    this.granary = 12;
    if (this.saved) this.rebuild(2);
    else {
      for (let i = 0; i < 6; i++) { const s = this.fieldSpot(true); if (s) this.sowField(this.addField(s.x, s.z)); }
      if (roles.includes('potter')) for (let i = 0; i < 3; i++) this.addPot();
      this.runTimelapse(() => this.planTimelapse2());
    }
    for (const f of this.fields) { f.sown = true; f.growth = 1; M.setFieldGrowth(f.rig, 1); }
    this.progressHist[1] ??= this.progress();
  }

  /** Same for Epoch III: the walled city its timelapse would have left. */
  private fakeEpoch3(roles: Role[]): void {
    this.npcs.forEach((n, i) => { n.role = roles[i] ?? 'none'; });
    this.wrote = this.recorded = this.feasted = this.met = true;
    this.smelted = roles.includes('smith');
    this.archive = 12;
    this.granary = 14;
    if (this.saved) this.rebuild(3);
    else this.runTimelapse(() => this.planTimelapse3());
    if (this.cityWall) for (const m of this.cityWall.meshes) m.count = this.cityWall.total;
    if (this.roads) this.roads.mesh.count = this.roads.total;
    for (const f of this.fields) { f.sown = true; f.growth = 1; M.setFieldGrowth(f.rig, 1); }
    this.progressHist[2] ??= this.progress();
  }

  /** Same for Epoch IV: the raid held or not, the well dug or not, and seven centuries of building after it. */
  private *fakeEpoch4(roles: Role[]): Generator<boolean | void> {
    const p = (this.past4 ??= { letters: 5, well: 3, refugees: REF.in, fired: true, lineLost: false, might: 45 });
    this.npcs.forEach((n, i) => { n.role = roles[i] ?? 'none'; });
    this.bloomBuilt = this.bloomed = roles.includes('ironsmith');
    this.raided = this.feasted = this.met = true;
    this.letters = p.letters; this.well = p.well; this.refugees = p.refugees; this.fired = p.fired; this.lineLost = p.lineLost; this.might = p.might;
    if (this.saved) yield* this.puttingBack(4);
    else yield* this.timelapse(() => { this.skipEvents = this.siege!.city.plan(); });
    for (const f of this.fields) { f.sown = true; f.growth = 1; M.setFieldGrowth(f.rig, 1); }
    this.progressHist[3] ??= this.progress();
  }

  private runTimelapse(plan: () => void): void { for (const _ of this.timelapse(plan)) { /* all at once */ } }

  /** The same, one thing at a time. */
  private *timelapse(plan: () => void): Generator<void> {
    this.skipT = 0;
    plan();
    yield;
    for (const [, fn] of this.skipEvents) { fn(); yield; }
    this.skipEvents = [];
    this.settle();
  }

  /** Everything still growing in is full size now. */
  private settle(): void {
    for (const g of this.growing) g.o.scale.setScalar(1);
    this.growing = [];
  }

  /**
   * Rebuild the valley as it would stand at the start of `epoch`, then start it. Used by Continue (with a save)
   * and by the ?epoch= dev shortcut (without one, a typical run is faked). A save that recorded its layout gets
   * exactly that town back, with whatever has been built since the epoch began.
   */
  resume(epoch: LaterEpoch, div: DivState | number = 0, save?: SaveData, quiet = false): void {
    for (const _ of this.resuming(epoch, div, save, quiet)) { /* all at once */ }
  }

  /** The same an epoch at a time, for a game made ready between the frames of another. */
  *resuming(epoch: LaterEpoch, from: DivState | number = 0, save?: SaveData, quiet = false): Generator<boolean | void> {
    const div = save ? divFromSave(save) : typeof from === 'number' ? newDiv(from) : from;
    this.start(true, div, save?.awe ?? (div.god ? 65 : 10));
    if (save?.dressed) this.setDressed(save.dressed);
    const typical1: Role[] = ['firekeeper', 'hunter', 'hunter', 'hideworker', 'builder', 'none'];
    const typical2: Role[] = ['farmer', 'farmer', 'baker', 'potter', 'builder', 'firekeeper', 'hunter', 'none'];
    const typical3: Role[] = ['farmer', 'farmer', 'scribe', 'scribe', 'smith', 'wheelwright', 'builder', 'baker', 'firekeeper'];
    const typical4: Role[] = ['farmer', 'farmer', 'ironsmith', 'scribe', 'soldier', 'soldier', 'soldier', 'builder', 'baker', 'smith', 'firekeeper'];
    if (save) this.progressHist = [...save.progress];
    this.past4 = save?.past4;
    this.saved = Array.isArray(save?.layout) ? save.layout : null;
    // Each epoch before it in turn, as a typical run would leave it: only the last of them has real people to go by.
    const lived: [LaterEpoch, () => void | Generator<boolean | void>][] = [
      [2, () => this.fakeEpoch1(epoch === 2 && save ? save.roles as Role[] : typical1)],
      [3, () => this.fakeEpoch2(epoch === 3 && save ? save.roles as Role[] : typical2)],
      [4, () => this.fakeEpoch3(epoch === 4 && save ? save.roles as Role[] : typical3)],
      [5, () => this.fakeEpoch4(epoch === 5 && save ? save.roles as Role[] : typical4)],
    ];
    this.world.replaying = true;
    for (const [into, live] of lived) if (into <= epoch) { yield* live() ?? []; yield true; yield* this.setup[into](into < epoch || quiet) ?? []; yield true; }
    this.world.replayed();
    if (this.saved) {
      yield* this.puttingBack(epoch);
      this.settle();
      this.saved = null;
      // A save made before the store's yard was kept clear can have carts in it, walling the ox team in.
      this.clearCartYard();
    }
    if (save) {
      this.div = divFromSave(save);
      this.awe = save.awe ?? (this.div.god ? 65 : 10);
      this.lighterCharge = save.lighter ?? LIGHTER_MAX;
      this.lighterOn = this.lighterCharge > 0;
      // Saves from before the kit: past Epoch I nobody had the chance to leave it, so it is on you.
      this.kitOn = save.kit ?? save.epoch > 1;
      this.dependence = save.dependence;
      this.progressHist = [...save.progress];
      this.might = save.might ?? this.might;
      this.edge = save.edge ?? 0;
      this.playTime = save.playTime ?? this.playTime;
      this.setRecord(save.sovereign);
      this.save();
    }
  }

  static loadSave(): (SaveData & { epoch: LaterEpoch }) | null {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as (SaveData & { epoch: LaterEpoch }) | null;
      return s && isLater(s.epoch) && (s.div || s.path === 'wanderer' || s.path === 'ascendant') ? s : null;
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
      const a = (i / people.length) * TAU;
      const pos = new THREE.Vector3(Math.cos(a) * 6, 0, 1 + Math.sin(a) * 5);
      const n = this.addNpc(name, skin, fur, hair, beard, pos, M.makeHuman({ skin, fur, hair, beard, female: !beard, scale: (beard ? 0.97 : 0.92) + (i % 3) * 0.03 }));
      n.role = keep[i] ?? 'none';
      n.knowsFire = fireForAll || firesKnown >= 3 || n.role === 'firekeeper';
      this.setNpcHeld(n, this.roleItem(n.role));
      if (cloaks) this.giveCloak(n);
    });
  }

  /** One more person with a name and a label. */
  addNpc(name: string, skin: number, fur: number, hair: number, beard: boolean, pos: THREE.Vector3, rig = M.makeHuman({ skin, fur, hair, beard, female: !beard, scale: beard ? 0.97 : 0.92 })): Npc {
    this.outdoor.add(rig.root);
    const label = document.createElement('div');
    label.className = 'label';
    label.style.display = 'none'; // until it is placed over them (updateLabel)
    document.getElementById('labels')!.appendChild(label);
    const n = new Npc(name, rig, pos, label);
    n.knowsFire = true;
    this.npcs.push(n);
    return n;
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
    this.foes.clear();
    this.beasts.clear();
    this.campHides = 0;
    this.fireBuilt = this.fireLit = this.everLit = true;
    this.fire.logs.visible = true;
    this.world.fireCollider = { x: this.world.firePos.x, z: this.world.firePos.z, r: 0.9 };
    this.fuel = 100;
    if (!this.god) this.trust = 15;
    else this.dependence += 5;
    // The story of you outlives everyone who saw you, a little faded; the grudges do not.
    this.addAwe(-this.awe * 0.15);
    this.envy *= 0.3;
    this.might *= 0.85;
    if (this.rival) this.setNpcHeld(this.rival.n, this.roleItem(this.rival.n.role));
    this.rival = null;
    this.rivalCd = 120;
    this.hp = 100;
    this.contacted = false;
    this.crouching = false;
    for (const g of this.groundSpears) { g.obj.removeFromParent(); g.el.remove(); }
    this.groundSpears = [];
    if (this.pack) { this.pack.obj.removeFromParent(); this.pack = null; }
    // The pack stays behind in Epoch I's valley, with whatever was left in it.
    if (!this.lighterOn) this.lighterCharge = 0;
    for (const d of this.deer) {
      d.alive = true; d.carcass = d.held = d.spearIn = false;
      d.rig.root.visible = true; d.rig.body.rotation.z = 0; d.rig.body.position.set(0, 0, 0);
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

  /** How each later epoch begins and how it closes. */
  private readonly setup: Record<LaterEpoch, (quiet?: boolean) => void | Generator<boolean | void>> = {
    2: (q) => this.setupEpoch2(q), 3: (q) => this.setupEpoch3(q), 4: (q) => this.setupEpoch4(q), 5: (q) => this.setupEpoch5(q),
  };
  private readonly ending: Record<LaterEpoch, (row: (k: string, v: string) => string, next: HTMLButtonElement) => void> = {
    2: (r, n) => this.endEpoch2(r, n), 3: (r, n) => this.endEpoch3(r, n), 4: (r, n) => this.endEpoch4(r, n), 5: (r, n) => this.endEpoch5(r, n),
  };

  private setupEpoch2(quiet = false): void {
    this.newGeneration(TRIBE2, ['firekeeper', 'hunter', 'hunter', 'hideworker', 'builder'], false);
    this.beginEpoch(2, 45);
    this.world.addHarvestPickups();
    this.layoutStart = this.layout.length;
    this.onPage(() => { document.getElementById('craft-help')!.textContent = say('craft'); });
    // Arrive on the path in from the meadow, looking toward the village.
    const m = this.world.meadow, md = Math.hypot(m.x, m.z) || 1;
    this.arrive((m.x / md) * 25, (m.z / md) * 25);
    if (quiet) return;
    const wand = !this.god;
    this.epochCard('<b>Epoch II — The First Harvest</b><br>c. 10,000 BCE. The ice has gone, and the people with it, north to the hills. The camp you knew is a village now, and nobody in it has ever seen you.');
    this.later(() => this.ui.toast(wand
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
    const was = this.recall('store'), wasKiln = this.recall('kiln');
    let spot: [number, number] | null = was ? [was.x, was.z] : null;
    if (!spot) for (const [x, z] of [[-8, 9], [8, 9], [-10, 0], [10, 0], [0, 12]] as [number, number][]) {
      if (this.world.isClear(f.x + x, f.z + z, 3.4)) { spot = [f.x + x, f.z + z]; break; }
    }
    spot ??= this.hutSpot(8, 22, 3.4) ?? [f.x - 8, f.z + 9];
    const [sx, sz] = spot;
    this.log('store', sx, sz);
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
    if (wasKiln) { kx = wasKiln.x; kz = wasKiln.z; }
    else if (!this.world.isClear(kx, kz, 2.4)) { kx = sx - Math.sin(side) * 5; kz = sz - Math.cos(side) * 5; }
    this.log('kiln', kx, kz);
    const kiln = M.makeFurnace(this.rng);
    kiln.position.set(kx, heightAt(kx, kz), kz);
    kiln.rotation.y = Math.atan2(f.x - kx, f.z - kz);
    this.outdoor.add(kiln);
    this.world.statics.add(kiln);
    this.world.block(kx, kz, 1.0);
    this.kiln = { obj: kiln, pos: new THREE.Vector3(kx, heightAt(kx, kz), kz) };
    this.layoutStart = this.layout.length;
    this.onPage(() => { document.getElementById('craft-help')!.textContent = say('craft'); });
    this.arrive(-5, 21);
    if (quiet) return;
    const wand = !this.god;
    this.epochCard('<b>Epoch III — Marks in Clay</b><br>c. 3,500 BCE. The village has come down off the hills to the great rivers, and is a town of mud brick now, ringed by fields. There is more grain than anyone can remember, and that is the problem.');
    this.later(() => this.ui.toast(wand
      ? 'Everyone says they gave more to the storehouse than they did. Nobody can prove it. The town is starting to turn on itself.'
      : 'Priests keep the storehouse in your name. They say the gods are angry that grain keeps disappearing. They are looking at you.'), 3400);
  }

  private setupEpoch4(quiet = false): void {
    this.newGeneration(TRIBE4, ['farmer', 'farmer', 'smith', 'scribe', 'builder', 'baker', 'firekeeper'], true);
    this.beginEpoch(4, 45);
    this.wrote = this.recorded = true;
    this.bloomBuilt = this.bloomed = this.armed = this.raided = false;
    this.ironheads = this.lootLost = this.house = this.well = this.refugees = this.letters = this.command = 0;
    this.fired = this.lineLost = false;
    this.siege = new Siege(this);
    this.siege.setup();
    this.world.addBogIronPickups();
    this.world.setDrought();
    this.grass.recolour();
    // Three dry years: the herds have left the meadow, and the fields outside the wall are dust.
    for (const d of this.deer) if (d.home === this.world.meadow) { d.home = this.world.steppe; d.range = 30; d.pos.copy(this.herdPoint(d, 0.9)); }
    const f = this.world.firePos;
    this.fields = this.fields.filter((q) => {
      if (Math.hypot(q.pos.x - f.x, q.pos.z - f.z) < 53) return true;
      M.setFieldGrowth(q.rig, 0);
      return false;
    });
    this.granary = Math.min(Math.max(this.granary, 12), 16);
    this.layoutStart = this.layout.length;
    this.onPage(() => { document.getElementById('craft-help')!.textContent = say('craft'); });
    const b = this.siege.breach, o = this.siege.out;
    this.arrive(b.x + o.x * 13, b.z + o.z * 13);
    if (quiet) return;
    const wand = !this.god;
    this.epochCard('<b>Epoch IV — The Sea Raiders</b><br>c. 1177 BCE. The traders went west until the road ran into the sea. Their town is a walled city now, and the ground has shaken a hole in the wall. It has barely rained in three years, and the ships that brought the tin have stopped coming.');
    this.later(() => this.ui.toast(wand
      ? 'You remember this century. Along the whole coast, the great cities burn, one after another, and people forget how to write. Nobody ever agreed on who did it. They came in ships.'
      : 'The priests say the gods are angry. They look at you when they say it. You remember this century: along the whole coast, the great cities burn, one after another.'), 3400);
  }

  private *setupEpoch5(quiet = false): Generator<boolean | void> {
    this.newGeneration(TRIBE5, [...TRADES5], true);
    yield true;
    this.beginEpoch(5, 50);
    this.wrote = this.recorded = this.raided = true; // the raid is seven centuries ago: nothing of it is still to come
    this.armed = this.lineLost = false;
    this.ironheads = this.lootLost = this.house = this.command = 0;
    this.siege!.retire();
    for (const h of this.huts) if (h.obj.visible) { this.brickOver(h); yield; } // nobody has slept under hides here for a very long time
    this.city5 = new City5(this);
    yield true;
    this.city5.setup();
    yield true;
    this.granary = Math.min(Math.max(this.granary, 10), 14);
    this.layoutStart = this.layout.length;
    this.onPage(() => { document.getElementById('craft-help')!.textContent = say('craft'); });
    const at = this.city5.outside(16);
    this.arrive(at.x, at.z);
    if (quiet) return;
    const wand = !this.god;
    this.epochCard('<b>Epoch V — The Plague Inside the Walls</b><br>430 BCE. The city rules the sea, and an army it cannot beat on land is burning its farms. So the whole country has moved inside the wall to wait.');
    this.later(() => this.outOfPass(() => this.ui.toast(wand
      ? 'You remember this summer. A ship is on its way here from the south, and nobody aboard feels well. No wall was ever built that keeps out what it is carrying.'
      : 'They have better gods than you now, in better marble. Some of them still make the old sign when you pass. You remember this summer: a ship is on its way here from the south, and nobody aboard feels well.')), 3400);
  }

  /* ============================================================ objectives & HUD */

  private objectives(): { id: string; text: string; done: boolean }[] {
    if (this.leaving && this.crossing) return [{ id: 'leave', text: this.crossing.holds ? `Cross the sea to ${PLACES[this.leaving].name}` : `Go down through the gap in the wall to the pier, and go aboard the ship for ${PLACES[this.leaving].name}`, done: false }];
    if (this.leaving) return [{ id: 'leave', text: `Follow the young ones north, through the crack in the mountains, to ${PLACES[this.leaving].name}`, done: false }];
    if (this.epoch === 5) return objectives5(this);
    if (this.epoch === 4) return objectives4(this);
    if (this.epoch === 3) return this.objectives3();
    if (this.epoch === 2) return this.objectives2();
    const i = this.inv;
    const wand = !this.god;
    const hunters = this.npcs.some((n) => n.role === 'hunter');
    const lighter = this.lighterOn && this.lighterCharge > 0;
    return [
      { id: 'meet', text: 'Approach the tribe and speak with one of them (the cave, north)', done: this.met },
      {
        id: 'gather',
        text: this.fireBuilt ? 'Gather materials for a fire' : `Gather materials for a fire${this.days.why()}: sticks ${Math.min(i.stick, 3)}/3 · dry grass ${Math.min(i.grass, 1)}/1 (meadow, ${compass(this.world.meadow)}) · flint ${Math.min(i.flint, 1)}/1 (rocks, ${compass(this.world.flintArea)})${lighter ? ' <small>(or skip the flint and use your 2879 lighter)</small>' : ''}`,
        done: this.fireBuilt || (i.stick >= 3 && i.grass >= 1),
      },
      { id: 'build', text: `Build a fire pit in the stone circle at camp${this.days.why()}`, done: this.fireBuilt },
      { id: 'light', text: lighter ? 'Light the fire: strike flint (hold E), or use your 2879 lighter (F) and let them see it' : 'Light the fire: strike flint (hold E)', done: this.everLit },
      { id: 'teach', text: wand ? `Teach a tribe member to make fire (Trust ${TRUST_FIRE})` : 'Pass the secret of fire to a tribe member', done: this.npcs.some((n) => n.role === 'firekeeper') },
      { id: 'spear', text: 'They hunt with plain sharpened sticks and rarely catch anything. Make a stone-tipped spear: press C with 1 stick + 1 flint', done: i.spear > 0 || this.hunted || hunters },
      { id: 'hunt', text: `Hunt a deer yourself: Q to crouch and creep close, hold right click to aim, let go to throw (meadow, ${compass(this.world.meadow)}; a bigger herd grazes on the grassland, ${compass(this.world.steppe)})`, done: this.hunted || hunters },
      { id: 'hunter', text: wand ? `Take someone hunting and teach them the spear (Trust ${TRUST_HUNT})` : 'Take someone hunting and teach them the spear', done: hunters },
      { id: 'cook', text: 'Butcher a kill (hold E) and cook the meat over the fire', done: this.cooked },
      { id: 'feast', text: 'Share the feast with the tribe at the fire', done: this.feasted },
    ];
  }

  private objectives2(): { id: string; text: string; done: boolean }[] {
    const i = this.inv;
    const wand = !this.god;
    const farmer = this.npcs.some((n) => n.role === 'farmer');
    const tools = i.digstick > 0 || this.planted;
    return [
      { id: 'meet', text: wand ? 'Walk into the village and speak with someone' : 'Walk into the village and let them see you', done: this.met },
      {
        id: 'gather', text: `Gather wild grain at the meadow's edge (${compass(this.world.meadow)}) (${Math.min(i.grain, 5)}/5)${tools ? '' : ` · stick ${Math.min(i.stick, 1)}/1 · flint ${Math.min(i.flint, 1)}/1 (rocks, ${compass(this.world.flintArea)})`}`,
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
    const wand = !this.god;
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
        ? `Lesson: with ${n} close behind, stalk a deer (Q to crouch) and bring it down with your spear (hold right click, let go to throw; or click up close)`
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

  private chimed = -9;

  private updateObjectives(): void {
    const core = this.objectives();
    const legacy = this.feasted && !this.leaving ? this.legacy() : [];
    for (const o of [...core, ...legacy]) {
      if (o.done && !this.done.has(o.id)) {
        this.done.add(o.id);
        if (this.playTime - this.chimed > 1) { this.chimed = this.playTime; this.sound.play('chime', { bus: 'music', vol: 0.6 }); } // several at once ring once
        // No toast as well: the mission panel lights up with it struck through, and saying it twice was noise.
      }
    }
    type Row = { text: string; state: 'done' | 'cur' | 'opt' };
    const rows: Row[] = [];
    const lesson = this.lessonObjective();
    if (lesson) rows.push({ text: lesson, state: 'cur' });
    // Steps passed over on the way to the feast are still the mission, one at a time, before the goals that come after it.
    const cur = core.findIndex((o) => !o.done && !(this.feasted && this.done.has(o.id)) && !legacy.some((l) => l.id === o.id));
    if (!this.feasted || cur >= 0) {
      const shown = core.slice(Math.max(0, cur - 2), cur + 1);
      rows.push(...shown.map((o) => ({ text: o.text, state: (o.done ? 'done' : lesson ? 'opt' : 'cur') as Row['state'] })));
      rows.push(...this.favors.rows().map((text) => ({ text, state: 'opt' as const })));
      this.ui.setObjectives('Mission', rows);
      return;
    }
    rows.push(...legacy.map((o) => ({ text: o.text, state: (o.done ? 'done' : 'opt') as Row['state'] })));
    rows.push(...this.favors.rows().map((text) => ({ text, state: 'opt' as const })));
    const { core: steps, more } = this.beforeRest(), next = lesson ? 'opt' : 'cur';
    rows.push(steps || more
      ? { text: `They cannot manage without you yet: ${Math.max(1, more)} more of these before you can rest`, state: next }
      : { text: `When you are ready, rest on the furs inside the ${here.shelter.name} to let the years pass`, state: next });
    this.ui.setObjectives('Before the years pass', rows);
  }

  private updateCamera(dt: number): void {
    this.placeCamera(dt, true);
    const n = this.partner();
    let shot: Shot | null = null;
    if (n && n.rig.root.visible) {
      shot = {
        you: this.ppos, them: n.pos, head: n.rig.helm.getWorldPosition(new THREE.Vector3()), wide: this.openT > 0.4,
        others: this.npcs.filter((o) => o !== n && o.rig.root.visible && o.pos.distanceTo(n.pos) < 8).map((o) => o.pos),
      };
      if (this.talkTo !== n || this.talkCam.w === 0) {
        this.talkTo = n;
        this.talkCam.choose(shot, (x, z) => this.camBlocked(x, z));
      }
    }
    this.talkCam.update(this.camera, dt, shot, (x, z) => this.camBlocked(x, z), (x, z) => (this.interior ? 0 : heightAt(x, z)));
    this.shotLane = n && shot && this.talkCam.w > 0.3
      ? { ax: this.camera.position.x, az: this.camera.position.z, bx: n.pos.x, bz: n.pos.z, tan: Math.tan(((this.camera.fov / 2) * Math.PI) / 180) * this.camera.aspect }
      : null;
  }
  /** On the ground: the talk camera, whoever you are talking to, and how wide the picture opens (tan of half the width). */
  private shotLane: { ax: number; az: number; bx: number; bz: number; tan: number } | null = null;

  /**
   * In the talk picture in front of the speaker (or at the camera itself)? Null if not; else the nearest point just
   * outside it. `pad` widens it. Behind or beside the speaker is the background, and anyone may be there.
   */
  /**
   * If the straight way from (x, z) to (tx, tz) crosses the shot, where to head first: behind the camera on this side
   * of it, then behind it on the far side. Both legs stay clear of the shot, which only widens away from the camera.
   */
  private roundShot(x: number, z: number, tx: number, tz: number): THREE.Vector3 | null {
    const L = this.shotLane;
    if (!L) return null;
    const lx = L.bx - L.ax, lz = L.bz - L.az, len = Math.hypot(lx, lz) || 1, ux = lx / len, uz = lz / len;
    const s = (x - L.ax) * ux + (z - L.az) * uz, side = (x - L.ax) * -uz + (z - L.az) * ux;
    const st = (tx - L.ax) * ux + (tz - L.az) * uz, sideT = (tx - L.ax) * -uz + (tz - L.az) * ux;
    let k = 0;
    if (Math.sign(side) !== Math.sign(sideT)) {
      // The straight way crosses it, unless it crosses beyond either end.
      const cross = s + ((st - s) * side) / (side - sideT);
      if (cross < -0.7 || cross > len - 0.1) return null;
      k = s < -0.9 ? Math.sign(sideT) : Math.sign(side);
    } else if (s < -0.7 && st > -0.7 && Math.abs(side) < 1.2) k = Math.sign(side); // just come round: out to the side first
    if (!k) return null;
    return new THREE.Vector3(L.ax - ux * 1.1 - uz * k * 1.3, 0, L.az - uz * 1.1 + ux * k * 1.3);
  }

  private outOfShot(x: number, z: number, pad = 0): THREE.Vector3 | null {
    const L = this.shotLane;
    if (!L) return null;
    const lx = L.bx - L.ax, lz = L.bz - L.az, len = Math.hypot(lx, lz) || 1, ux = lx / len, uz = lz / len;
    const s = (x - L.ax) * ux + (z - L.az) * uz, side = (x - L.ax) * -uz + (z - L.az) * ux;
    if (s < -0.7 || s > len - 0.1) return null;
    // The frame and a body's width; but right in front of the speaker only a strip, so that beside them is still free.
    const half = (s > len - 0.9 ? 0.6 : Math.max(0.7, Math.max(0, s) * L.tan * 0.9 + 0.3)) + pad;
    if (Math.abs(side) >= half) return null;
    const out = (half + 0.15) * (side >= 0 ? 1 : -1);
    return new THREE.Vector3(L.ax + ux * s - uz * out, 0, L.az + uz * s + ux * out);
  }

  private updateHud(): void {
    this.updateCompass();
    const fight = this.inFight();
    this.ui.talk(this.talking());
    // Until you have met the tribe in Epoch I: few keys, and no bars that mean nothing yet (ui.ts setClock, style.css).
    document.body.classList.toggle('calm', this.epoch === 1 && !this.met);
    this.ui.focus(this.input.down.has('tab') || settings.hud === 'full', fight);
    document.body.classList.toggle('siege', !!this.siege?.alarm);
    document.body.classList.toggle('tutored', settings.tutorial && this.epoch === 1);
    document.getElementById('fight-help')!.classList.toggle('teach', !settings.tutorial && !(this.done.has('did-heavy') && this.done.has('did-dodge')));
    this.updateThreat();
    this.markDropped();
    const aim = (!!this.inv.spear || !!this.aim) && !this.interior && !this.talking() && !this.coaching() && !this.arrival && !this.dead;
    document.getElementById('crosshair')!.classList.toggle('hidden', !aim);
    const spring = say(fight ? 'dodge' : 'jump'), sp = document.getElementById('space-help')!;
    if (sp.textContent !== spring) sp.textContent = spring;
    document.getElementById('crouch-tag')!.classList.toggle('hidden', !this.crouching);
    this.ui.setClock(eraTitle(this.epoch), ERAS[this.epoch].year, this.day, this.isNight());
    const wand = !this.god;
    this.ui.setStats([
      { id: 'hp', pin: this.hp < 99.5, label: this.hp < 35 ? 'Health (badly hurt)' : 'Health', value: this.hp, color: '#d65a5a', hint: 'You will not age, but you can be killed. Wounds heal slowly if you stay out of trouble.' },
      wand
        ? { label: 'Trust', value: this.trust, color: '#e0b04a', hint: `How much ${folk(this.epoch)} trust${this.epoch === 1 ? 's' : ''} you. Needed to teach.` }
        : { label: 'Dependence', value: this.dependence, color: '#c06cff', hint: `How much ${folk(this.epoch)} rely on you instead of themselves.` },
      { id: 'awe', label: wand ? 'Awe' : 'Awe (a god to them)', value: this.awe, color: '#d39bff', hint: 'How godlike they think you are. It falls when you live as one of them. Your coat, your 2879 tools and visions all raise it.' },
      ...(this.envy > 5 ? [{ id: 'envy', pin: !!this.rival || this.envy > ENVY_ATTACK * 0.8, label: this.rival ? 'Envy (someone wants you gone)' : 'Envy', value: this.envy, color: '#ff6a4a', hint: `Resentment of your power. Worship feeds it. At ${ENVY_ATTACK}, someone will try to kill you.` }] : []),
      ...(this.epoch >= 4 && this.might > 0 ? [{ id: 'might', label: this.command === 1 ? 'Might (you command)' : 'Might', value: this.might, color: '#d8894a', hint: `How far they see you as a fighter. Fighting, drilling and forging raise it; talking people down lowers it. At ${MIGHT_COMMAND}, the guard asks you to lead it.` }] : []),
      { id: 'divergence', label: `Divergence · ${ROUTE_NAME[this.route]}`, value: this.divergence, color: '#5ff3ff', hint: `How far you have strayed from your mission: to teach by hand and leave them able to stand without you. Every use of 2879 technology someone sees raises it; teaching by hand lowers it a little. 0 is the No-technology route, ${DIV.GOD} is God, between is Neutral.` },
      { label: 'Progress', value: this.progress(), color: '#7ad36b', hint: 'How far humanity has advanced this epoch.' },
      ...(this.met ? [{ id: 'food', pin: this.food < 25 && !fight, label: this.food < 15 ? 'Food (hungry!)' : 'Food', value: this.food, color: '#d9a35b', hint: `${this.epoch === 1 ? 'Tribe' : 'Their'} food stores. Hunt and cook to fill them; trained hunters hunt on their own when it runs low.` }] : []),
      ...(this.fireBuilt ? [{ id: 'fire', pin: !fight && this.fuel < 30 && (this.everLit || this.fireLit), label: this.fireLit ? 'Fire' : 'Fire (out)', value: this.fuel, color: '#ff8a3d', hint: 'Fuel left in the fire.' }] : []),
      ...((this.epoch === 2 && this.npcs.some((n) => n.role === 'farmer')) || this.epoch >= 3 ? [{
        label: 'Grain store', value: (this.granary / this.grainCap()) * 100, display: `${this.granary}/${this.grainCap()}`, color: '#e2bd55',
        hint: 'Grain the farmers have stored. The baker turns it into bread; pots raise the limit.',
      }] : []),
      ...(this.foes.raid ? [{ pin: true, label: 'Raiders', value: 100, display: `${this.foes.raid.foes.filter((f) => f.up).length}`, color: '#c8503a', hint: 'Raiders still on their feet. The rest lose heart when most of them are down.' }] : []),
      ...(this.city5?.plague.on ? [{
        id: 'sick', pin: true, label: 'Sick', value: Math.min(100, this.city5.plague.down().length * 5), display: `${this.city5.plague.down().length}`, color: '#a8b06a',
        hint: 'People down with the fever. It spreads by nearness, by the fouled well and by crowding. The ward, boiled water and washing each cut it.',
      }] : []),
      ...(this.siege?.alarm ? [{
        pin: true, label: this.siege.field ? 'Enemy' : 'Raiders', value: 100, display: `${this.siege.left()}`, color: '#c8503a', hint: 'How many are still on their feet. They run when most of them are down.',
      }, ...this.siege.soldiers().map((n) => ({
        id: `s-${n.name}`, pin: true, label: n.task === 'battle' ? n.name : `${n.name} (${n.task === 'down' ? 'down' : 'fled'})`, value: n.task === 'battle' ? Math.min(100, n.nerve) : 0, color: '#8fb4d0',
        hint: 'Nerve. It falls as they are hit and comes back while you stay close. At nothing, they run.',
      }))] : []),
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
      ['🏏', 'Club', i.club],
      ['🌿', 'Salve', i.salve],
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
      ['🟤', 'Bog ore', i.bogiron],
      ['⬛', 'Iron bloom', i.iron],
      ['⚔', 'Iron sword & shield', this.armed ? 1 : 0],
    ]);
  }

  /* ============================================================ hunting */

  /** Left click: a blow with whatever you hold, at whoever is there or at nothing. (Throwing is the right button: updateAim.) */
  private attack(): void {
    if (this.interior || this.throwT > 0 || this.dodge || this.talking() || this.coaching() || this.busy) return;
    if (this.aim) { this.dropAim(); return; } // think better of the throw
    const arm = this.arm, name = this.armName;
    const reach = (p: THREE.Vector3) => this.inFront(p, arm.reach);
    const beast = this.beastAhead(), prey = name !== 'hands' && name !== 'stick' && this.deer.some((d) => d.alive && reach(d.pos));
    const foe = !!this.foes.ahead(reach) || (!!this.siege?.alarm && !!this.siege.ahead(reach)) || (this.rival?.stage === 'stalk' && reach(this.rival.n.pos)) || !!beast;
    if (!foe && (name === 'hands' || name === 'stick') && !this.done.has('nospear') && !this.inFight()) {
      this.done.add('nospear');
      this.ui.toast('You need a spear to hunt: press <b>C</b> with 1 stick + 1 flint.');
    }
    if (!foe && name === 'hands') return;
    this.throwKind = name === 'sword' && (beast || prey) ? 'stab' : arm.kind;
    this.throwT = BLOW_T;
    this.drawT = 0;
    this.heavy = false;
    this.landing = true;
  }

  /* ------------------------------------------------------------ throwing */

  /** What the right button would throw. With a shield on your arm and someone in front of you, nothing: it raises that. */
  private missile(): MissileName | null {
    if (this.interior || (this.armed && this.inFight())) return null;
    return this.inv.spear ? 'spear' : this.inv.flint ? 'rock' : null;
  }

  /** The right button: hold to draw back, with the way it will fly laid out in front of you; let go to throw. */
  private updateAim(dt: number): void {
    const held = this.input.down.has('mouse2');
    if (!held) this.aimSpent = false;
    if (!this.aim) {
      const what = held && !this.aimSpent && this.throwT <= 0 && !this.dodge && !this.pshot && this.guardAmt < 0.5 ? this.missile() : null;
      if (what) { this.aim = { what, t: 0, tapped: false }; this.refreshHeld(); this.sound.play('cloth', { vol: 0.3, rate: 1.3 }); }
    } else {
      const a = this.aim;
      a.t += dt;
      if (!held) a.tapped = true; // the arm still has to go back before it can come forward
      if (a.tapped && a.t >= DRAW_MIN) { this.aim = null; this.throwSpear(drawn(a.t), a.what); }
    }
    this.aimAmt += ((this.aim ? 1 : 0) - this.aimAmt) * (1 - Math.exp(-dt * (this.aim ? 14 : 10)));
    if (this.throwT > 0) this.aimAmt = 0; // throwPart has the arm now
    if (this.aim) this.aimK = drawn(this.aim.t);
    this.drawArc();
  }

  private dropAim(): void {
    if (!this.aim) return;
    this.aim = null;
    this.aimSpent = true;
    this.refreshHeld();
    this.drawArc();
  }

  /** Everything a throw could hit: the middle of it, and how wide it is. */
  private *targets(): Generator<{ at: THREE.Vector3; r: number }> {
    const mid = (p: THREE.Vector3, up: number) => p.clone().setY(p.y + up);
    for (const d of this.deer) if (d.alive) yield { at: mid(d.pos, 0.9), r: 0.85 * d.rig.root.scale.x };
    for (const q of this.preds) if (q.state !== 'off' && q.state !== 'dead') yield { at: mid(q.pos, q.kind === 'cat' ? 0.8 : 0.6), r: q.kind === 'cat' ? 0.8 : 0.6 };
    for (const a of this.beasts.all()) if (a.rig.root.visible) yield { at: mid(a.pos, a.kind === 'ox' ? 0.9 : 0.3), r: a.kind === 'ox' ? 0.7 : 0.6 }; // the same reach as beasts.thrown
    for (const f of this.foes.live()) yield { at: mid(f.pos, 1), r: 0.55 };
    if (this.siege?.alarm) for (const o of this.siege.raiders) if (o.state !== 'down' && o.state !== 'ship') yield { at: mid(o.pos, 1), r: 0.55 };
    if (this.rival?.stage === 'stalk') yield { at: mid(this.rival.n.pos, 1), r: 0.6 };
  }

  /** Along the crosshair, with the lift that would land a full throw where it points: drawn less far, it falls short. */
  private throwLine(k: number, what: MissileName): { from: THREE.Vector3; vel: THREE.Vector3 } {
    const m = MISSILES[what], cam = this.camera, dir = cam.getWorldDirection(new THREE.Vector3());
    const p = new THREE.Vector3(), all = [...this.targets()];
    let aim: THREE.Vector3 | null = null;
    for (let t = 2; t < 80 && !aim; t += 0.4) {
      p.copy(cam.position).addScaledVector(dir, t);
      // Not what is beside or behind you, between the camera and your shoulder.
      const hit = t > 4 ? all.find((o) => o.at.distanceTo(p) < Math.max(0.7, o.r)) : undefined;
      if (hit) aim = hit.at;
      else if (p.y < heightAt(p.x, p.z)) aim = p.clone();
    }
    aim ??= cam.position.clone().addScaledVector(dir, 80);
    const right = new THREE.Vector3(-Math.cos(this.pface), 0, Math.sin(this.pface));
    const from = this.ppos.clone().addScaledVector(right, 0.25).setY(this.ppos.y + 1.6);
    const to = aim.sub(from), t = Math.max(0.05, to.length() / m.fast), vel = to.divideScalar(t);
    vel.y += 0.5 * m.fall * t;
    return { from, vel: vel.multiplyScalar((m.slow + (m.fast - m.slow) * k) / m.fast) };
  }

  /** The way it will fly, in dots, to a ring where it comes down. Warm once somebody is in the way of it. */
  private drawArc(): void {
    const a = this.aim, cross = document.getElementById('crosshair')!;
    if (!a || a.t < 0.12) { if (this.arc) this.arc.dots.visible = this.arc.ring.visible = false; cross.classList.remove('on'); return; }
    if (!this.arc) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, depthWrite: false, fog: false });
      const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), mat, 48);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 28).rotateX(-Math.PI / 2), mat);
      dots.frustumCulled = false;
      this.outdoor.add(dots, ring);
      this.arc = { dots, ring };
    }
    const { dots, ring } = this.arc, m = MISSILES[a.what], { from, vel } = this.throwLine(this.aimK, a.what);
    const all = [...this.targets()], p = from.clone(), was = p.clone(), at = new THREE.Matrix4(), size = new THREE.Vector3(), no = new THREE.Quaternion();
    let n = 0, hit = false, down = false;
    for (let i = 1; i < 260 && !hit && !down; i++) {
      was.copy(p);
      vel.y -= m.fall / 60;
      p.addScaledVector(vel, 1 / 60);
      hit = all.some((o) => segDist(was, p, o.at) < o.r);
      down = p.y < heightAt(p.x, p.z) + 0.1;
      if (i > 5 && i % 3 === 0 && n < 48) dots.setMatrixAt(n++, at.compose(p, no, size.setScalar(Math.max(0.5, Math.min(2.6, p.distanceTo(this.camera.position) / 9)))));
    }
    dots.count = n;
    dots.instanceMatrix.needsUpdate = true;
    dots.visible = true;
    ring.visible = down && !hit;
    ring.position.copy(p).setY(heightAt(p.x, p.z) + 0.07);
    ring.scale.setScalar(Math.max(0.7, Math.min(3, p.distanceTo(this.camera.position) / 9)));
    (ring.material as THREE.MeshBasicMaterial).color.setHex(hit ? 0xff9a4a : 0xfff0d6);
    cross.classList.toggle('on', hit);
  }

  /** Let go of it, drawn back this far (0..1). */
  private throwSpear(k = 1, what: MissileName = 'spear'): void {
    const { from, vel } = this.throwLine(k, what);
    this.throwT = BLOW_T;
    this.throwKind = 'throw';
    if (what === 'spear') this.inv.spear--; else this.inv.flint--;
    this.refreshHeld();
    this.launch(from, vel, 'you', undefined, false, what, k);
  }

  private launch(from: THREE.Vector3, vel: THREE.Vector3, by: 'you' | Npc, target?: Deer, lesson = false, what: MissileName = 'spear', k = 1): void {
    const obj = M.makeItem(what);
    if (what === 'spear') obj.children.forEach((c) => (c.position.y -= 0.8)); // pivot at the middle of the shaft
    obj.position.copy(from);
    this.outdoor.add(obj);
    this.spears.push({ obj, pos: from.clone(), vel, by, target, lesson, what, k });
  }

  private updateSpears(dt: number): void {
    const prev = new THREE.Vector3(), c = new THREE.Vector3();
    for (let i = this.spears.length - 1; i >= 0; i--) {
      const s = this.spears[i], m = MISSILES[s.what], yours = s.by === 'you', force = throwForce(s.k), hard = s.k > 0.6 && m.sticks;
      prev.copy(s.pos);
      s.vel.y -= m.fall * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.obj.position.copy(s.pos);
      if (m.sticks) s.obj.quaternion.setFromUnitVectors(UP, s.vel.clone().normalize()); else s.obj.rotation.x += dt * 14;
      const over = () => this.spears.splice(i, 1);
      if (s.target) {
        if (s.pos.distanceTo(c.copy(s.target.pos).setY(s.target.pos.y + 0.9)) < 1.1 || s.pos.y < heightAt(s.pos.x, s.pos.z)) {
          s.obj.removeFromParent();
          over();
          if (s.target.alive) this.killDeer(s.target, s.by);
        }
        continue;
      }
      const deer = this.deer.find((d) => d.alive && segDist(prev, s.pos, c.copy(d.pos).setY(d.pos.y + 0.9)) < 0.85 * d.rig.root.scale.x);
      if (deer) {
        over();
        if (!m.sticks) { this.sound.play('hit', { at: deer.pos, carry: 7, vol: 0.5, rate: 1.4 }); this.scare(deer, this.ppos); this.bounce(s); continue; }
        if (yours) { this.lodge(s, deer.rig.body, c.copy(deer.pos).setY(deer.pos.y + 1.12 * deer.rig.root.scale.y), () => deer.carcass, deer); deer.spearIn = true; } else s.obj.removeFromParent();
        this.killDeer(deer, s.by);
        continue;
      }
      const beast = yours && this.preds.find((q) => q.state !== 'off' && q.state !== 'dead'
        && segDist(prev, s.pos, c.copy(q.pos).setY(q.pos.y + (q.kind === 'cat' ? 0.8 : 0.6))) < (q.kind === 'cat' ? 0.8 : 0.6));
      if (beast) {
        over();
        this.damagePred(beast, m.beast * force, hard);
        this.lodge(s, beast.rig.body, c.copy(beast.pos).setY(beast.pos.y + (beast.kind === 'cat' ? 0.8 : 0.6)), () => beast.state === 'dead' && beast.rig.root.visible);
        continue;
      }
      const pass = (q: THREE.Vector3) => segDist(prev, s.pos, q);
      const man = !yours ? undefined : this.foes.speared(pass, m.man * force, hard) ?? (this.siege?.alarm ? this.siege.spearHit(pass, this.ppos, m.man * force) : undefined);
      if (man) {
        over();
        this.lodge(s, man.rig.root, c.copy(man.pos).setY(man.pos.y + 1.05), () => man.state === 'down' && !!man.rig.root.parent);
        continue;
      }
      const r = this.rival;
      if (yours && r && r.stage === 'stalk' && segDist(prev, s.pos, c.copy(r.n.pos).setY(r.n.pos.y + 1)) < 0.6) {
        over();
        this.strikeRival(m.man * 0.8 * force);
        this.bounce(s); // they pull it out and throw it down
        continue;
      }
      // Trunks and walls stop it.
      const wall = this.world.colliders.find((o) => Math.hypot(o.x - s.pos.x, o.z - s.pos.z) < o.r && s.pos.y < heightAt(o.x, o.z) + (o.thin ? 5 : Math.min(4, o.r * 1.2 + 0.4)));
      if (wall && yours) {
        over();
        this.sound.play(wall.thin ? 'knock' : 'flint', { at: s.pos, carry: 9, vol: 0.9, rate: 0.8 });
        this.spray(prev, s.vel.clone().normalize().negate(), wall.thin ? 0x8a6a44 : 0xffd080, 8, 2);
        s.pos.copy(prev);
        this.bounce(s);
        continue;
      }
      if (yours && this.beasts.thrown(pass)) { over(); this.bounce(s); continue; }
      const g = heightAt(s.pos.x, s.pos.z);
      if (s.pos.y < g + (m.sticks ? 0.3 : 0.08) || s.pos.distanceTo(this.ppos) > 150) {
        over();
        // Stuck in the ground, quivering: walk over it and it is yours again.
        if (!yours) s.obj.removeFromParent();
        else if (m.sticks) this.dropSpear(s.pos.clone().setY(g), s.obj);
        else this.bounce(s);
        for (const d of this.deer) if (d.alive && d.pos.distanceTo(s.pos) < 9) this.scare(d, s.pos);
      }
    }
  }

  /** It stays in what it hit, the head as deep as the middle of them, and goes where they go. */
  private lodge(s: Spear, root: THREE.Object3D, mid: THREE.Vector3, dead: () => boolean, deer?: Deer): void {
    if (!MISSILES[s.what].sticks) { this.bounce(s); return; }
    this.sound.play('spearLand', { at: mid, carry: 9, vol: 0.7, rate: 1.25 });
    s.obj.position.copy(mid).addScaledVector(s.vel.clone().normalize(), -0.72);
    root.updateWorldMatrix(true, false);
    root.attach(s.obj);
    this.addDropped(s.obj, mid.clone(), s.what).stuck = { root, dead, deer };
  }

  /** It hits, and falls at the foot of whatever it was. */
  private bounce(s: Spear): void {
    this.outdoor.attach(s.obj);
    const at = s.pos.clone().setY(heightAt(s.pos.x, s.pos.z));
    this.lay(s.obj, at, s.what);
    this.sound.play('land', { at, carry: 6, vol: 0.4, rate: 1.5 });
    this.addDropped(s.obj, at, s.what);
  }

  /** Flat on the ground, any way round. */
  private lay(obj: THREE.Object3D, at: THREE.Vector3, what: MissileName): void {
    const a = Math.random() * TAU;
    obj.position.copy(at).setY(at.y + (what === 'spear' ? 0.09 : 0.05));
    if (what === 'spear') {
      // Along the slope, not through it.
      const e = 0.9, dx = Math.sin(a), dz = Math.cos(a), rise = heightAt(at.x + dx * e, at.z + dz * e) - heightAt(at.x - dx * e, at.z - dz * e);
      obj.position.y = Math.max(obj.position.y, (heightAt(at.x + dx * e, at.z + dz * e) + heightAt(at.x - dx * e, at.z - dz * e)) / 2 + 0.07);
      obj.quaternion.setFromUnitVectors(UP, new THREE.Vector3(dx * 2 * e, rise, dz * 2 * e).normalize());
    }
  }

  private dropSpear(at: THREE.Vector3, obj: THREE.Object3D): void {
    obj.position.copy(at).setY(at.y + 0.45);
    this.sound.play('spearLand', { at, carry: 8 });
    this.addDropped(obj, at, 'spear');
  }

  private addDropped(obj: THREE.Object3D, pos: THREE.Vector3, what: MissileName): Dropped {
    const el = document.createElement('div');
    el.className = 'drop';
    el.style.display = 'none';
    document.getElementById('drops')!.appendChild(el);
    const d: Dropped = { obj, pos, what, t: 0, el };
    this.groundSpears.push(d);
    return d;
  }

  /** Yours again (unless `lost`: somebody else has it). */
  private takeDropped(g: Dropped, lost = false): void {
    const i = this.groundSpears.indexOf(g);
    if (i < 0) return;
    this.groundSpears.splice(i, 1);
    g.obj.removeFromParent();
    g.el.remove();
    if (g.stuck?.deer) g.stuck.deer.spearIn = false;
    if (lost) return;
    if (g.what === 'spear') this.inv.spear++; else this.inv.flint++;
    this.sound.play('gather', { vol: 0.5, rate: 1.3 });
    this.refreshHeld();
  }

  /** The living shake it out; the dead keep it; and walking over it picks it up without breaking step. */
  private updateDropped(dt: number): void {
    for (const g of [...this.groundSpears]) {
      g.t += dt;
      if (g.stuck) {
        g.obj.getWorldPosition(g.pos);
        g.pos.y = heightAt(g.pos.x, g.pos.z);
        const dead = g.stuck.dead();
        if (!dead && (g.t > 1.3 || !g.stuck.root.parent)) {
          if (g.stuck.deer) g.stuck.deer.spearIn = false;
          this.outdoor.attach(g.obj);
          this.lay(g.obj, g.pos, g.what);
          this.sound.play('land', { at: g.pos, carry: 6, vol: 0.4, rate: 1.4 });
          g.stuck = undefined;
          g.t = 0;
        } else if (!dead || g.stuck.deer) continue;
      }
      if (g.t > 0.35 && !this.dead && !this.interior && !this.arrival && !this.aim && Math.hypot(g.pos.x - this.ppos.x, g.pos.z - this.ppos.z) < 1.1) this.takeDropped(g);
    }
  }

  /** A small mark over whatever you have thrown and not picked up, with how far off it is. */
  private markDropped(): void {
    for (const g of this.groundSpears) {
      const d = g.pos.distanceTo(this.ppos), p = _lbl.copy(g.pos).setY(g.pos.y + (g.stuck ? 1.3 : g.what === 'spear' ? 1.5 : 0.5)).project(this.camera);
      if (this.mode !== 'play' || this.interior || this.talking() || (g.stuck && !g.stuck.dead()) || p.z > 1 || d > 90 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) { g.el.style.display = 'none'; continue; }
      g.el.style.display = '';
      g.el.style.transform = `translate(-50%,-100%) translate(${((p.x + 1) / 2) * innerWidth}px,${((1 - p.y) / 2) * innerHeight}px)`;
      const html = `${g.what === 'rock' ? 'flint' : 'spear'} <small>${Math.round(d)} m</small>`;
      if (g.el.innerHTML !== html) g.el.innerHTML = html;
    }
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
    this.sound.play('hit', { at: d.pos, carry: 9 });
    this.sound.play('land', { at: d.pos, vol: 0.8, carry: 7, delay: 0.45, rate: 0.85 });
    for (const o of this.deer) if (o !== d && o.alive && o.pos.distanceTo(d.pos) < 16) this.scare(o, d.pos);
    if (by !== 'you') return;
    const L = this.lesson;
    if (L && L.skill === 'spear' && L.stage === 'demo') {
      if (L.student.pos.distanceTo(d.pos) < 24) { this.finishDemo(d); return; }
      this.ui.toast(`${L.student.name} was too far behind to see it. Hunt again, with them close.`);
    }
    if (!this.hunted) {
      this.ui.toast('The deer drops. A clean kill. <b>Butcher it (hold E)</b> for the meat and the hide.', 'big');
      if (this.met && !this.god) this.trust = Math.min(100, this.trust + 6);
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
    this.sound.play('cut');
    const stuck = this.groundSpears.find((g) => g.stuck?.deer === d);
    if (stuck) this.takeDropped(stuck);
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
  predatorNear(p: THREE.Vector3, r: number): boolean {
    for (const q of this.preds) {
      if ((q.state === 'roam' || q.state === 'stalk' || q.state === 'charge' || q.state === 'recover') && q.pos.distanceTo(p) < r) return true;
    }
    return false;
  }

  /** You are out of reach: indoors, or inside the circle of a lit fire. */
  private safeFromPredators(): boolean {
    return !!this.interior || this.dead || (this.fireLit && this.ppos.distanceTo(this.world.firePos) < 10.5);
  }

  packBiteT = 0;
  /** Wolves dead or driven off tonight. */
  private packLost = 0;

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
      } else if (this.days.holds(p)) this.days.wolfAct(p, dt);
      else if (p.kind === 'wolf') this.updateWolf(p, dt, night);
      else this.updateCat(p, dt, night);
      if ((p.state as PredState) === 'off') continue;
      slide(p.pos, p.shove, dt);
      // Not through you: shouldered aside, unless it is flying at you.
      const gap = Math.hypot(p.pos.x - this.ppos.x, p.pos.z - this.ppos.z);
      if (p.state !== 'charge' && p.state !== 'dead' && this.days.snatch !== 'drag' && gap < 1.5 && gap > 0.01 && !this.interior) {
        const out = Math.min(1.5 - gap, dt * 6) / gap;
        p.pos.x += (p.pos.x - this.ppos.x) * out;
        p.pos.z += (p.pos.z - this.ppos.z) * out;
      }
      this.world.resolve(p.pos, p.kind === 'cat' ? 0.6 : 0.45);
      p.pos.y = heightAt(p.pos.x, p.pos.z);
      p.rig.root.position.copy(p.pos);
      if (p.dead > 0) this.layOnSlope(p.rig.root, p.pos, p.face, p.dead);
      else M.settle(p.rig.root, p.face);
      p.gallop += ((p.moving && p.speed > 3.2 ? 1 : 0) - p.gallop) * Math.min(1, dt * 6);
      M.animatePredator(p.rig, p.walkT, p.moving, p.gallop, dt, { crouch: p.crouch, lunge: p.lunge, eat: p.state === 'eat', dead: p.dead, snarl: p.snarl });
    }
  }

  /** A body lies along the hillside, not level in the air or half inside it. */
  private layOnSlope(root: THREE.Object3D, at: THREE.Vector3, face: number, lean: number): void {
    const e = 0.5;
    M.settle(root, face, (heightAt(at.x + e, at.z) - heightAt(at.x - e, at.z)) / (2 * e), (heightAt(at.x, at.z + e) - heightAt(at.x, at.z - e)) / (2 * e), lean);
  }

  /** Out of the world (a cutscene, the title screen, the third age). */
  private predatorsAway(): void {
    for (const p of this.preds) if (p.state !== 'off') this.predOff(p);
  }

  predOff(p: Predator): void {
    p.state = 'off';
    p.prey = null;
    p.target = null;
    p.rig.root.visible = false;
  }

  predGo(p: Predator, t: THREE.Vector3, sp: number, reach: number, dt: number): boolean {
    let dx = t.x - p.pos.x, dz = t.z - p.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < reach) return true;
    const size = p.kind === 'cat' ? 1 : 0;
    this.world.nav.steer(p, p.pos, t, _step, size);
    const way = Math.hypot(_step.x - p.pos.x, _step.z - p.pos.z) || 1;
    dx = _step.x - p.pos.x; dz = _step.z - p.pos.z;
    // Getting nowhere all the same (another of them in the way): round it, one side and then, if that fails, the other.
    if (Math.hypot(p.pos.x - p.was.x, p.pos.z - p.was.z) < p.step * 0.5) p.stuck += dt;
    else p.stuck = Math.max(0, p.stuck - dt * 2);
    if (p.stuck > 0.35 && p.roundT <= 0) { p.roundT = 0.6; this.world.nav.forget(p); p.side = -p.side; p.stuck = 0; }
    if (p.roundT > 0) {
      p.roundT -= dt;
      const a = p.side * 1.35, c = Math.cos(a), sn = Math.sin(a);
      [dx, dz] = [dx * c - dz * sn, dx * sn + dz * c];
    }
    const s = Math.min(way, sp * dt);
    p.was.copy(p.pos);
    p.step = s;
    p.pos.x += (dx / way) * s;
    p.pos.z += (dz / way) * s;
    p.face = lerpAngle(p.face, Math.atan2(dx, dz), 7 * dt);
    p.walkT += dt * sp * (sp > 3.2 ? 1.45 : 2.6);
    p.speed = sp;
    p.moving = true;
    return false;
  }

  predFace(p: Predator, t: THREE.Vector3, k: number, dt: number): void {
    p.face = lerpAngle(p.face, Math.atan2(t.x - p.pos.x, t.z - p.pos.z), k * dt);
  }

  /** Step back from t without turning away from it. */
  predBackOff(p: Predator, t: THREE.Vector3, sp: number, dt: number): void {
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
    this.packLost = 0;
    const a0 = Math.random() * TAU;
    let k = 0;
    for (const p of this.preds) {
      if (p.kind !== 'wolf' || (p === this.preds[0] && this.done.has('blackdead'))) continue;
      // A bigger pack as the nights go by, and a bigger one again in the second age.
      if (this.preds.indexOf(p) > 3 && this.epoch === 1 && night < this.preds.indexOf(p) - 1) continue;
      p.stare = 9;
      p.pos.copy(this.ringSpot(this.world.camp, a0 + (k - 1) * 0.12, 64 + k * 3));
      p.state = 'roam';
      p.hp = p.maxHp;
      p.dead = 0;
      p.deadT = 0;
      p.target = null;
      p.prey = null;
      p.slot = k++;
      p.turn = p.beaten = false;
      p.wind = p.open = 0;
      p.rig.root.visible = true;
    }
    this.sound.howl(this.preds.filter((p) => p.kind === 'wolf').map((p) => (this.interior ? null : p.pos)));
    if (!this.interior) this.heardHowl(this.preds.filter((p) => p.kind === 'wolf' && p.rig.root.visible).map((p) => p.pos));
    if (!this.done.has('wolves')) {
      this.done.add('wolves');
      this.ui.toast(this.fireBuilt
        ? `Howls drift down from the hills. <b>Wolves hunt at night.</b> They will not come into firelight: keep the fire burning and stay close to it, or get into the ${here.shelter.name}.`
        : `Howls drift down from the hills. <b>Wolves hunt at night.</b> Get into the ${here.shelter.name} with ${folk(this.epoch)}, or keep moving. (They would never come near a fire.)`, 'big');
    } else if (!this.fireLit) this.ui.toast('Wolves are howling in the hills, and there is no fire tonight.');
  }

  private updateWolf(p: Predator, dt: number, night: boolean): void {
    const fire = this.world.firePos, lit = this.fireLit;
    // Dawn sends them back up into the hills.
    const lone = this.days.lone(p); // out by day, and by itself
    if (!night && p.state !== 'flee' && !lone) { p.state = 'flee'; p.target = null; }
    if (p.state === 'flee') {
      p.target ??= this.ringSpot(this.world.camp, Math.atan2(p.pos.z - this.world.camp.z, p.pos.x - this.world.camp.x), 85);
      // The black one goes a little way off, turns, and has a long look at you first.
      if (lone && p.pos.distanceTo(this.ppos) > 13 && p.stare < 2.2) { p.stare += dt; this.predFace(p, this.ppos, 7, dt); return; }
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
      // Never through you: past your side, or stopped against you (it was flying straight through the body).
      if (!this.dead) {
        const ox = p.pos.x - this.ppos.x, oz = p.pos.z - this.ppos.z, od = Math.hypot(ox, oz), R = 0.8;
        if (od < R) {
          // Straight on: slip to whichever side it was already leaning toward.
          const side = od > 0.05 ? 1 : 0, sx = side ? ox / od : Math.cos(p.face), sz = side ? oz / od : -Math.sin(p.face);
          p.pos.x = this.ppos.x + sx * R; p.pos.z = this.ppos.z + sz * R;
        }
      }
      // Teeth in you, it lets go and backs off. Missed, it flies past and lands sprawling: that is your opening.
      const bite = p.gentle ? Math.max(3, Math.min(LESSON_BITE, this.hp - LESSON_FLOOR)) : WOLF_BITE;
      const bit = !safe && !p.missed && pd < (p.t <= 0 ? 1.8 : 1.3) && this.predBite(p, bite, this.days.lone(p) ? 'The black wolf dragged you down' : this.isNight() ? 'Wolves dragged you down in the dark' : 'Wolves dragged you down');
      if (pd < 1.3 && !bit) p.missed = true;
      if (bit || p.t <= 0) {
        p.missed = false;
        p.open = bit ? 0 : 1;
        p.state = 'recover';
        p.t = p.open + 1.3;
      }
      return;
    }
    // It sees the blow coming, unless it is already committed to a spring or sprawled after one: those are your chances.
    if (this.throwT <= 0 || this.throwKind === 'throw') p.wary = false;
    else if (!p.wary && this.landing && this.inFront(p.pos, 3.6)) {
      p.wary = true;
      if (p.wind === 0 && p.open <= 0 && Math.random() < WOLF_WARY) p.hop = 0.26;
    }
    if (p.hop > 0) {
      p.hop -= dt;
      this.predBackOff(p, this.ppos, 8.5, dt);
      return;
    }
    if (p.state === 'recover') {
      p.turn = false;
      p.wind = 0;
      if ((p.open -= dt) > 0) {
        p.crouch = 0.6;
        this.predFace(p, this.ppos, 2.5, dt);
      } else {
        p.snarl = 0.6;
        if (pd < 7) this.predBackOff(p, this.ppos, 2.8, dt);
        else this.predFace(p, this.ppos, 8, dt);
      }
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
    // Hunting you: they ring you and keep moving, and one at a time breaks in, crouches, and springs.
    if (!safe && pd < 30) {
      p.state = 'stalk';
      if (night && !this.done.has('wolfnear')) {
        this.done.add('wolfnear');
        this.ui.toast(`Eyes in the dark. <b>Wolves.</b> Get into the firelight or the ${here.shelter.name}, or fight${settings.tutorial ? '' : ': <b>click</b> to strike, <b>hold</b> for a heavy blow, <b>Space</b> to spring aside when one crouches to jump, <b>R</b> just as it lands to turn it'}.`, 'now');
      }
      const busy = this.preds.some((o) => o.kind === 'wolf' && (o.state === 'charge' || (o.turn && o.state === 'stalk')));
      if (!busy && this.packBiteT <= 0) {
        // Whoever is ready and near; they like the side you are not watching.
        const behind = (o: Predator) => -Math.cos(Math.atan2(o.pos.x - this.ppos.x, o.pos.z - this.ppos.z) - this.pface);
        const next = this.preds.filter((o) => o.kind === 'wolf' && o.state === 'stalk' && o.cool <= 0 && o.pos.distanceTo(this.ppos) < 9)
          .sort((x, y) => behind(y) - behind(x));
        if (next.length) (Math.random() < 0.6 ? next[0] : next[Math.floor(Math.random() * next.length)]).turn = true;
        for (const o of next) if (o.turn) o.turnT = 0;
      }
      p.snarl = pd < 8 ? 0.4 : 0;
      if (p.turn) {
        if (p.wind === 0 && pd > 3) {
          this.predGo(p, this.ppos, 5.2, 2.9, dt);
          p.crouch = 0.35;
          if ((p.turnT += dt) > 2.5) { p.turn = false; p.cool = 3; } // something is in the way: let another try
          return;
        }
        // Down on its haunches, teeth showing. Step out of reach and it has to come again.
        if (p.wind === 0) this.sound.play('growl', { at: p.pos, vol: 1, carry: 8, rate: 1.15 });
        p.wind += dt;
        p.crouch = 1;
        p.snarl = 1;
        const wind = this.windFor(p);
        this.predFace(p, this.ppos, p.wind < wind * 0.75 ? 10 : 2, dt); // committed at the last
        if (pd > 4.6) { p.wind = 0; return; }
        if (p.wind < wind) return;
        p.wind = 0;
        p.turn = false;
        p.state = 'charge';
        p.t = 0.34;
        p.cool = 2.2;
        p.gentle = this.days.lesson(p);
        this.days.sprang(p);
        // The first fight: time to see what happened, and to be told what to do about the next one.
        if (p.gentle) this.packBiteT = 3.2 + Math.random() * 1.2;
        else this.packBiteT = this.hp > 50 && Math.random() < 0.3 ? 0.15 : 0.9 + Math.random() * 1.1; // now and then two, one on the heels of the other, but not once you are badly hurt
        return;
      }
      if (pd > 9) { this.predGo(p, this.ppos, 6, 2.3, dt); return; }
      // Never inside your reach unless it means it.
      if (pd < 3.6) { this.predBackOff(p, this.ppos, 3, dt); return; }
      const a = p.slot * 2.1 + this.elapsed * 0.35, r = 5 + Math.sin(this.elapsed * 0.8 + p.slot * 2) * 0.7;
      // Round you to its place, never across: cutting through, it was turned back at arm's length and trod on the spot there.
      const now = Math.atan2(p.pos.z - this.ppos.z, p.pos.x - this.ppos.x), left = Math.atan2(Math.sin(a - now), Math.cos(a - now));
      const spot = this.ringSpot(this.ppos, now + Math.max(-0.7, Math.min(0.7, left)), r);
      const off = p.pos.distanceTo(spot);
      if (this.predGo(p, spot, off > 4 ? 6 : 2.6, 0.8, dt)) this.predFace(p, this.ppos, 6, dt);
      return;
    }
    p.turn = false;
    p.wind = 0;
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
            if (p.cool <= 0) this.predBite(p, 36, 'A sabre-tooth cat mauled you');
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
      this.ui.toast('The sabre-tooth drops low and fixes its eyes on you. <b>Back away now</b>, or stand your ground with a spear.', 'now');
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
    d.deadT = 20; // (updateDropped)
  }

  private predBite(p: Predator, dmg: number, cause: string): void {
    p.cool = p.kind === 'cat' ? 2.5 : 1.5;
    if (!this.hurt(dmg, cause, p.pos)) return; // you were not there any more
    this.sound.play('bite', { at: p.pos, rate: p.kind === 'cat' ? 0.8 : 1 });
  }

  /** Your blow or spear lands. Wolves yelp and back off (a hurt one runs); the cat gives way when it is badly hurt. */
  /** The stun bolt (src/powers.ts): it drops whatever it hits. */
  boltPred(p: Predator): void { this.damagePred(p, 999, true); }

  private damagePred(p: Predator, dmg: number, heavy = false): void {
    if (p.state === 'dead' || p.state === 'off') return;
    p.hp -= dmg;
    this.days.struck(p);
    this.impact(p.pos, p.kind === 'cat' ? 0.8 : 0.6, heavy, 'flesh');
    if (p.hp > 0) this.sound.play(p.kind === 'cat' ? 'snarl' : 'yelp', { at: p.pos, carry: 9, delay: 0.06, rate: p.kind === 'cat' ? 0.65 : 1 });
    const away = p.pos.clone().sub(this.ppos).setY(0).normalize();
    p.shove.copy(away).multiplyScalar(heavy ? 13 : 7.2);
    if (p.hp <= 0) { this.killPred(p); return; }
    if (p.kind === 'wolf') {
      if (dmg < 20 && !heavy && p.hp > WOLF_BEATEN) return; // a slap: it does not even stop
      p.turn = false;
      p.wind = 0;
      p.target = null;
      if (p.state === 'flee') return;
      if (p.hp <= WOLF_BEATEN) { p.state = 'flee'; this.wolfBeaten(p, this.days.lone(p) ? 'It breaks off. A little way up the slope the <b>black wolf</b> turns, and looks at you for a long time.' : 'It has had enough: it limps off into the dark.'); return; }
      p.state = 'recover';
      p.open = heavy ? 0.7 : 0.3;
      p.t = p.open + 1.2;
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
      p.t = heavy ? 1.6 : 0.9;
    }
  }

  /** One fewer tonight. The others draw back and then come on again, until too few are left. */
  private wolfBeaten(p: Predator, how: string): void {
    if (p.beaten) return;
    p.beaten = true;
    this.packLost++;
    const rest = this.preds.filter((o) => o.kind === 'wolf' && !o.beaten && o.state !== 'dead' && o.state !== 'off');
    if (!rest.length) { this.ui.toast(how); return; }
    if (this.packLost >= Math.max(2, (this.packLost + rest.length) * PACK_BREAKS)) {
      for (const o of rest) { o.state = 'flee'; o.target = null; o.turn = false; o.wind = 0; }
      this.ui.toast(`${how} <b>The pack breaks.</b> It will not be back tonight.`);
      return;
    }
    for (const o of rest) if (o.state === 'stalk' || o.state === 'charge') { o.state = 'recover'; o.open = 0; o.t = 1.6 + Math.random(); o.turn = false; o.wind = 0; }
    this.packBiteT = 3;
    this.sound.howl(rest.map((o) => o.pos));
    this.heardHowl(rest.map((o) => o.pos));
    this.ui.toast(`${how} The others draw back, but they do not leave.`);
  }

  private killPred(p: Predator): void {
    p.state = 'dead';
    p.deadT = 0;
    p.prey = null;
    const seen = this.npcs.some((n) => n.rig.root.visible && n.pos.distanceTo(p.pos) < 30);
    if (p.kind === 'wolf') {
      this.wolfBeaten(p, 'The wolf goes down.' + (seen ? ` ${folk(this.epoch,false,true)} saw it.` : ''));
    } else {
      this.catGone = this.day;
      this.ui.toast('<b>The sabre-tooth is dead.</b>' + (seen ? ` ${folk(this.epoch,false,true)} watched the whole thing, and they will be telling it for years.` : ' Nobody saw it but you.'), 'big');
    }
    if (seen) {
      this.addAwe(p.kind === 'cat' ? 5 : 2);
      if (!this.god) this.trust = Math.min(100, this.trust + (p.kind === 'cat' ? 6 : 3));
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

  /** Awe is a stat only: how godlike they think you are. The route comes from Divergence. */
  addAwe(d: number): void {
    this.awe = Math.max(0, Math.min(100, this.awe + d));
  }

  /* ============================================================ divergence and the route (src/divergence.ts) */

  /** Someone other than you is near enough to see something done at `at`. */
  witnessed(at: THREE.Vector3 = this.ppos, r = 30): boolean {
    return this.npcs.some((n) => n.hp > 0 && n.pos.distanceTo(at) < r);
  }

  /** A seen use of 2879 technology (or, later, a selfish act) raises Divergence. The only way it goes up in play. */
  diverge(use: Use): void {
    const was = this.route;
    raise(this.div, DIV.GAIN[use]);
    if (use !== 'selfish') this.sovereign.seen(this.epoch, this.day); // what brings Sovereign (sovereign.ts)
    this.routeMoved(was);
  }

  /** A lesson taught by hand: Divergence comes down a little, never to 0 once it has left it, slower the longer God has held. */
  teachByHand(): void {
    const was = this.route;
    lower(this.div, DIV.HAND);
    this.routeMoved(was);
  }

  /** Says so when the route changes into or out of God (leaving No technology is quiet: nobody tells you). */
  private routeMoved(was: DivRoute): void {
    const now = this.route;
    if (now === was || this.mode !== 'play') return;
    if (now === 'god') {
      this.envy = Math.min(100, this.envy + 10);
      this.ui.toast('Something has changed in how they look at you. They kneel when you pass and go quiet when you speak. <b>To them, you are a god now.</b> <i>(The God route: no Trust needed to teach, but they will lean on you, and not everyone will love you for it.)</i>', 'big');
    } else if (was === 'god') {
      this.trust = Math.max(this.trust, 30);
      this.ui.toast('They have stopped kneeling. <b>To them you are a person again</b>: strange, clever, but one of them. <i>(The Neutral route.)</i>', 'big');
    }
  }

  /** The line under an epoch's summary: what they have seen of you. */
  private routeNote(): string {
    return this.route === 'none'
      ? 'Nobody has seen anything from 2879. To them you are a stranger who teaches with his hands.'
      : this.route === 'neutral'
        ? 'People have seen things they cannot explain, and the stories follow you from place to place.'
        : 'They no longer ask how you do it. They only ask you.';
  }

  private updateDanger(dt: number): void {
    if (this.mode !== 'play' || this.arrival) return;
    // Wounds close on their own after a while, even for you.
    // The worst of them do not, out in the cold: those want a fire to sit by, or salve, or a meal (V).
    this.hurtT += dt;
    const warm = !!this.interior || (this.fireLit && this.ppos.distanceTo(this.world.firePos) < 8);
    if (this.hurtT > 8 && !this.dead && this.hp < (warm ? 100 : 55)) this.hp = Math.min(100, this.hp + dt * hard().heal * (warm ? 2 : 1));
    const vg = document.getElementById('hurt')!;
    vg.style.opacity = String(this.dead ? 0.85 : Math.max(Math.max(0, 1 - this.hurtT / 0.6) * 0.8, (1 - this.hp / 100) * 0.55));
    if (!this.met) return;
    // Being worshipped breeds envy; living as one of them lets it fade.
    if (this.god) this.envy = Math.min(100, this.envy + dt * (0.03 + this.awe * 0.0006));
    else this.envy = Math.max(0, this.envy - dt * 0.03);
    // The coat keeps drawing stares, and stares turn into stories.
    if (this.dressed === 'coat' && this.awe < 45 && this.npcs.some((n) => n.pos.distanceTo(this.ppos) < 8)) {
      if ((this.coatT += dt) > 20) { this.coatT = 0; this.addAwe(1); }
    }
    this.rivalCd -= dt;
    const r = this.rival;
    if (!r) {
      if (this.siege?.alarm || this.foes.raid || this.envy < ENVY_ATTACK || this.rivalCd > 0 || this.interior || this.dead || this.chase3.on) return;
      const pool = this.npcs.filter((n) => n.task === 'wander' && n !== this.dialogueNpc && n !== this.lesson?.student && n.role !== 'firekeeper');
      const n = pool.find((o) => o.role === 'none') ?? pool[0];
      if (!n) return;
      this.rival = { n, stage: 'brood', t: 25 + Math.random() * 15, hp: 100, wind: 0 };
      if (this.epoch === 1) this.setNpcHeld(n, RIVAL_WEAPON[1].kind);
      this.ui.toast(this.epoch >= 3
        ? `<b>${n.name}</b> has been seen with the priests, who do not like a god that walks around without them. ${n.name} watches you across the square and does not look away.`
        : this.epoch === 2
          ? `<b>${n.name}</b> no longer bows when you pass. "The old stories say the Sky-one left before. Maybe the Sky-one can be made to leave again."`
          : `<b>${n.name}</b> has stopped kneeling. They watch you from the edge of the firelight, turning a sharp stone over and over in their hands.`);
      return;
    }
    const n = r.n;
    if (r.stage === 'brood') {
      if ((r.t -= dt) > 0 || n.task !== 'wander' || this.interior || this.siege?.alarm) return;
      r.stage = 'stalk';
      n.task = 'assail';
      n.target = null;
      this.setNpcHeld(n, RIVAL_WEAPON[this.epoch].kind);
      if (this.dialogueNpc === n) this.closeDialogue();
      this.ui.toast(`<b>${n.name} is coming for you.</b> Fight back (click, or hold for a heavy blow), spring aside (Space), turn a blow (R, just as it lands), run (Shift), or face them and try to talk them down (E).`, 'now');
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
      this.setNpcHeld(n, this.broodHold(n));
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
      this.hurt(this.epoch === 1 ? 22 : 28, `${n.name} struck you down with ${RIVAL_WEAPON[this.epoch].a}`, n.pos);
    }
  }

  /** What a rival holds while brooding: the stone in Epoch I, otherwise their trade. */
  private broodHold(n: Npc): M.ItemKind | null {
    return this.epoch === 1 ? RIVAL_WEAPON[1].kind : this.roleItem(n.role);
  }

  private strikeRival(dmg: number, heavy = false): void {
    const r = this.rival!;
    const n = r.n;
    r.hp -= dmg;
    this.impact(n.pos, 1.15, heavy, 'flesh');
    this.sound.play('gasp', { at: n.pos, carry: 8, delay: 0.05, rate: this.voice(n) });
    r.wind = heavy ? -0.95 : -0.5;
    r.swung = false;
    n.flinch = 1;
    const away = n.pos.clone().sub(this.ppos).setY(0).normalize();
    n.shove.copy(away).multiplyScalar(heavy ? 15 : 10);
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
    this.addMight(6);
    if (!this.god) this.trust = Math.max(0, this.trust - 4);
    this.ui.toast(`${n.name} drops the ${RIVAL_WEAPON[this.epoch].the} and runs. The others saw all of it. They will remember that you could not be killed, and that you did not kill.`, 'big');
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
      this.addMight(-6);
      if (!this.god) this.trust = Math.min(100, this.trust + 6);
      this.ui.toast(`You open your hands and speak low. ${n.name} lowers the ${RIVAL_WEAPON[this.epoch].the}. "${this.epoch === 1 ? 'Sky-one eats. Sky-one never dies. We are afraid.' : 'They say you will rule us forever.'}" They walk away, shaking. <b>(Envy −35)</b>`, 'big');
    } else {
      r.wind = 0.3;
      this.ui.toast(`${n.name} is not listening.`);
    }
  }

  /**
   * `from`: where the blow comes from; a raised shield facing it takes nearly all of it, and some of your breath, and
   * springing aside takes you out of it altogether. False if it never touched you.
   */
  hurt(dmg: number, cause: string, from?: THREE.Vector3): boolean {
    this.turned = false;
    if (this.dead) return false;
    if (from && dodgeSafe(this.dodge)) return false;
    dmg *= hard().dmg;
    const side = from ? Math.max(-1, Math.min(1, Math.sin(Math.atan2(from.x - this.ppos.x, from.z - this.ppos.z) - this.pface))) : 0;
    const faced = !!from && Math.cos(Math.atan2(from.x - this.ppos.x, from.z - this.ppos.z) - this.pface) > 0.25;
    if (from && faced && this.downFor === 0 && this.raisedT <= PARRY_T) { this.parry(from, side); return false; }
    if (from && this.guardAmt > 0.5 && Math.cos(Math.atan2(from.x - this.ppos.x, from.z - this.ppos.z) - this.pface) > 0.25) {
      this.sound.play('knock', { vol: 1, rate: 0.7 });
      for (let i = 0; i < 8; i++) this.spark(this.front(0.6).setY(this.ppos.y + 0.8), 0xffd080, 1);
      dmg *= this.armed ? 0.12 : 0.35;
      this.hp = Math.max(1, this.hp - dmg);
      this.jolt.hit(0.03, 0.8, side);
      return true;
    }
    this.jolt.hit(0.07, 1 + dmg / 25, side);
    this.dropBlow(); // struck before you could strike
    this.dropAim();
    if (from) this.spray(this.ppos.clone().setY(this.ppos.y + 1.2), this.ppos.clone().sub(from).setY(0).normalize(), BLOOD, 22, 3);
    this.hp = Math.max(0, this.hp - dmg);
    this.sound.play('hurt', { vol: Math.min(1, 0.6 + dmg / 60) });
    this.hurtT = 0;
    if (this.dialogueNpc) this.closeDialogue();
    if (this.lesson && this.lesson.stage !== 'demo') this.cancelLesson(true);
    if (this.hp <= 0) this.die(cause);
    else if (this.hp < 40 && this.hp + dmg >= 40) this.ui.toast('<b>You are badly hurt.</b> You will not age, but you can still die.');
    return true;
  }

  /** Met just as it landed: knocked aside, and for a moment they are wide open and you have all the time in the world. */
  private parry(from: THREE.Vector3, side: number): void {
    this.turned = true;
    this.jolt.hit(0.07, 0.9, side);
    this.jolt.beat(0.5, 0.3);
    this.guardAmt = 1;
    this.raisedT = 9;
    this.parryT = 0;
    this.sound.play('knock', { vol: 1, rate: 1.35 });
    this.sound.play(this.armed ? 'flint' : 'knock', { vol: 0.7, rate: this.armed ? 0.6 : 0.75, delay: 0.02 });
    const out = from.clone().sub(this.ppos).setY(0).normalize();
    this.spray(this.ppos.clone().addScaledVector(out, 0.7).setY(this.ppos.y + 1.25), out, 0xffe0a0, 16, 3);
    const close = (p: THREE.Vector3) => Math.hypot(p.x - from.x, p.z - from.z) < 0.05;
    this.foes.parried(close);
    this.siege?.parried(close);
    const r = this.rival;
    if (r && close(r.n.pos)) { r.wind = -1.5; r.swung = false; r.n.flinch = 1; r.n.shove.copy(out).multiplyScalar(9); }
    for (const p of this.preds) if (close(p.pos)) { p.t = 0; p.shove.copy(out).multiplyScalar(6); p.cool = Math.max(p.cool, 2.5); }
    if (!this.done.has('did-parry')) { this.done.add('did-parry'); this.ui.toast('<b>Turned aside.</b> They are wide open: hit them now.'); }
  }

  private die(cause: string): void {
    this.dead = true;
    this.sound.play('drum', { bus: 'music', vol: 1, rate: 0.7 });
    this.sound.play('land', { delay: 0.6, rate: 0.8 });
    this.deadT = 0;
    this.crouching = false;
    this.cancelLesson(true);
    this.closeDialogue();
    this.letGo();
    document.body.classList.add('dead');
    this.mourn();
    const era = ERAS[this.epoch];
    this.later(() => {
      if (!this.dead) return; // already up again
      const wake = document.getElementById('wake')!;
      wake.classList.toggle('hidden', !this.canWake());
      wake.textContent = this.wakeSpot().fire ? 'Wake by the fire' : 'Wake up';
      document.getElementById('death-text')!.innerHTML = `${cause}, in ${era.year}.<br><br>You were immortal, not invulnerable. `
        + 'Without you, they go on the way history always went. '
        + `<b>In 2879, the last fortress falls.</b>`
        + (this.forgot ? `<br><br>And while you lay there, <b>${this.forgot.n.name} forgot ${SKILLS[this.forgot.skill].name}.</b>` : '');
      this.ui.show('death');
      this.onDeathShown?.();
    }, this.mourners.length ? 4200 : 2600); // long enough to see them reach you
  }

  private deadT = 0;
  /** Who came running when you fell: the first kneels by you, and is there beside you when you come to. */
  private mourners: Npc[] = [];
  /** Who forgot what when Sovereign caught you: told on the death screen, and acted out when you wake. */
  forgot: { n: Npc; skill: Skill } | null = null;

  /**
   * Sovereign caught you (sovereign3.ts): the latest skill put in through the link this epoch that someone still holds
   * is forgotten. One taught by hand is never taken. Teaching it again works as it did the first time, so this never blocks the epoch.
   */
  forgetSkill(): void {
    this.forgot = null;
    const pre = `taught:${this.epoch}:`;
    for (const k of [...this.done].reverse()) {
      if (!k.startsWith(pre)) continue;
      // Only what went in through the link: a skill taught by hand is theirs, and he leaves it (PLAN.md section 4).
      if (!this.done.has(`linked:${k.slice("taught:".length)}`)) continue;
      const cut = k.lastIndexOf(':'), name = k.slice(pre.length, cut), skill = k.slice(cut + 1) as Skill;
      const n = this.npcs.find((o) => o.name === name), role = SKILL_ROLE[skill];
      if (!n || (skill === 'fire' ? !n.knowsFire : !role || n.role !== role)) continue;
      this.done.delete(k);
      if (skill === 'fire') { n.knowsFire = false; if (n.role === 'firekeeper') this.release(n); } else this.release(n);
      this.forgot = { n, skill };
      return;
    }
  }

  /** On waking: whoever forgot comes to you empty-handed, if they are out; either way you hear of it. */
  private tellForgot(at: THREE.Vector3): void {
    const f = this.forgot;
    this.forgot = null;
    if (!f) return;
    const { n } = f, what = SKILLS[f.skill].name;
    if (!n.inside && n.rig.root.visible && n.lie <= 0 && n.pos.distanceTo(at) < 60) {
      const to = at.clone().add(n.pos.clone().sub(at).setY(0).normalize().multiplyScalar(1.6));
      n.task = 'errand';
      n.target = null;
      n.errand = { to, look: at.clone(), t: 14 };
      this.ui.toast(`${n.name} comes to you with empty hands. "I knew it. Last night I knew it." <b>${n.name} has forgotten ${what}.</b> You can teach it again.`, 'big');
    } else {
      this.ui.toast(`<b>${n.name} has forgotten ${what}.</b> Whatever they knew of it went while you lay in the dark. You can teach it again.`, 'big');
    }
  }

  /** Anyone of the tribe who sees you go down shouts and runs to you. */
  private mourn(): void {
    this.mourners = [];
    if (!this.met || this.interior) return;
    const free: Task[] = ['wander', 'tend', 'watch', 'feast', 'farm', 'errand', 'approach', 'guard', 'practice'];
    const near = this.npcs
      .filter((n) => !n.inside && n.rig.root.visible && n.lie <= 0 && free.includes(n.task) && !n.errand?.squat && n.pos.distanceTo(this.ppos) < 28)
      .sort((a, b) => a.pos.distanceTo(this.ppos) - b.pos.distanceTo(this.ppos))
      .slice(0, 2);
    const taken: THREE.Vector3[] = [];
    // You fall forward from your feet: the body lies along your facing, its middle about 0.85 m out.
    const fx = Math.sin(this.pface), fz = Math.cos(this.pface);
    const mid = new THREE.Vector3(this.ppos.x + fx * 0.85, this.ppos.y, this.ppos.z + fz * 0.85);
    near.forEach((n, i) => {
      // Beside the body, on their own side of it (or the other, if that is a tree or a rock): the first crouched
      // at your side, the second standing back. Never on it.
      const side0 = (n.pos.x - mid.x) * fz - (n.pos.z - mid.z) * fx >= 0 ? 1 : -1;
      let to: THREE.Vector3 | null = null;
      for (const side of [side0, -side0]) for (const along of i ? [0.3, -0.6, 1.0] : [0, 0.4, -0.4]) {
        if (to) break;
        const out = i ? 1.7 : 0.75;
        const x = mid.x + fz * out * side + fx * along, z = mid.z - fx * out * side + fz * along;
        if (this.world.isClear(x, z, 0.45) && taken.every((o) => Math.hypot(o.x - x, o.z - z) > 1)) to = new THREE.Vector3(x, 0, z);
      }
      to ??= new THREE.Vector3(mid.x + fz * (i ? 1.7 : 0.75) * side0, 0, mid.z - fx * (i ? 1.7 : 0.75) * side0);
      taken.push(to);
      n.task = 'errand';
      n.target = null;
      n.errand = { to, look: mid.clone(), t: 60, run: true, squat: i ? 0 : 1, fear: i ? 0.35 : 0.15 };
      this.sound.play(i ? 'gasp' : 'call', { at: n.pos, vol: 1, carry: 28, delay: 0.3 + i * 0.5, rate: this.voice(n) });
      this.mourners.push(n);
    });
    // They come shouting, sticks up: whatever was at you backs off before they get there.
    if (near.length) this.later(() => {
      for (const p of this.preds) if (p.state !== 'off' && p.state !== 'dead' && p.state !== 'flee' && p.pos.distanceTo(this.ppos) < 22) { p.state = 'flee'; p.target = null; }
    }, 1200);
  }

  private updateDeath(dt: number): void {
    this.deadT += dt;
    // The knees go first, then the body tips over onto the ground (not stiff as a plank from the ankles).
    const knees = smoothstep(0, 0.35, this.deadT) * (1 - smoothstep(0.55, 1.1, this.deadT));
    const k = smoothstep(0.2, 1.0, this.deadT);
    this.player.root.rotation.x = -k * Math.PI / 2 * 0.95;
    this.player.root.position.y = this.ppos.y + k * 0.25 - knees * M.CROUCH_DROP;
    M.animateHuman(this.player, 0, 0, dt, 0, { crouch: knees });
    this.camera.position.lerp(this.ppos.clone().add(new THREE.Vector3(1.5, 5 + this.deadT * 0.6, 1.5)), Math.min(1, dt * 1.2));
    this.camera.lookAt(this.ppos);
  }

  /** Waking is for the wild: not in the middle of a raid or a siege, where it would be a way out of losing. */
  canWake(): boolean { return !this.foes.raid && !this.siege?.alarm && !this.siege?.city.burning(); }

  /**
   * Where you come to after dying: the last fire you lit or stood by; without one, the tribe's home if they know you
   * (they dragged you there); without that, where you fell.
   */
  private wakeSpot(): { pos: THREE.Vector3; face: number; fire: boolean; text: string } {
    const f = this.world.firePos;
    if ((this.fireSat || (this.epoch > 1 && this.fireLit)) && !this.interior) {
      const a = Math.atan2(this.ppos.z - f.z, this.ppos.x - f.x);
      const pos = this.ringSpot(f, a, 2.3);
      return { pos, face: Math.atan2(f.x - pos.x, f.z - pos.z), fire: true,
        text: this.met ? '<b>You wake by the fire, aching.</b> Somebody dragged you here.' : '<b>You wake by the fire, aching.</b>' };
    }
    if (this.met) {
      // By night they are inside: you were left at the mouth of their shelter, facing out.
      const night = this.isNight(), c = night ? this.world.cavePos.clone().setZ(this.world.cavePos.z + 3) : this.world.camp;
      const pos = this.ringSpot(c, night ? Math.PI / 2 : Math.atan2(this.ppos.z - c.z, this.ppos.x - c.x), night ? 0.5 : 3);
      const home = here.shelter.kind === 'cave' ? 'the cave' : `the ${here.shelter.name}`;
      return { pos, face: night ? 0 : Math.atan2(c.x - pos.x, c.z - pos.z), fire: false,
        text: night ? `<b>You wake at the mouth of ${home}.</b> Somebody dragged you here, and left you outside.` : '<b>You wake in their camp.</b> Somebody dragged you home.' };
    }
    return { pos: this.ppos.clone(), face: this.pface, fire: false, text: '<b>You come to on the grass.</b> Whatever it was has gone.' };
  }

  /** Death screen: get up again, on the spot, with nothing rewound (no reload). */
  revive(): void {
    if (!this.dead || !this.canWake()) return;
    this.ui.hide('death');
    // Behind a fade, like any other move from one place to another.
    this.transition(() => {
      const w = this.wakeSpot();
      this.dead = false;
      this.deadT = 0;
      document.body.classList.remove('dead');
      this.player.root.rotation.x = 0;
      this.ppos.set(w.pos.x, heightAt(w.pos.x, w.pos.z), w.pos.z);
      this.pface = this.yaw = w.face;
      this.pvy = 0;
      this.grounded = true;
      this.hp = Math.max(this.hp, 50);
      this.days.fell();
      // Whatever killed you has had its fill: away, and a moment's grace before anything bites again.
      for (const p of this.preds) {
        if (p.state === 'off' || p.state === 'dead') continue;
        if (p.state === 'stalk' || p.state === 'charge' || p.state === 'recover' || p.pos.distanceTo(this.ppos) < 35) { p.state = 'flee'; p.target = null; }
      }
      this.packBiteT = 4;
      this.player.root.position.copy(this.ppos);
      this.player.root.rotation.y = this.pface;
      // Whoever knelt by you carried you here, and is still beside you as you come round; the other goes back.
      this.mourners.forEach((n, i) => {
        if (n.task !== 'errand' || !n.errand) return;
        if (i === 0 && n.pos.distanceTo(w.pos) > 1.5) {
          const a = w.face + Math.PI / 2, at = new THREE.Vector3(w.pos.x + Math.sin(a) * 0.9, 0, w.pos.z + Math.cos(a) * 0.9);
          n.pos.set(at.x, heightAt(at.x, at.z), at.z);
          n.rig.root.position.copy(n.pos);
          n.face = Math.atan2(w.pos.x - at.x, w.pos.z - at.z);
          n.errand = { to: n.pos.clone(), look: this.ppos.clone(), t: 3.5, squat: 1 };
        } else if (i === 0) n.errand.t = 3.5;
        else { n.errand = null; n.task = 'wander'; n.wait = 1; }
      });
      this.mourners = [];
      this.ui.toast(w.text);
      this.tellForgot(w.pos);
      this.tryLock();
    });
  }

  /** Death screen: back to the start of this epoch (Epoch I starts over from the gate). */
  retry(): void {
    sessionStorage.setItem('epoch.retry', this.epoch >= 2 ? 'continue' : 'start');
    // Epoch I has no checkpoint: what Sovereign learned before you died goes with you back to the gate (main.ts).
    if (this.epoch === 1) sessionStorage.setItem(RETRY_RECORD, JSON.stringify(this.sovereign.save()));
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
    this.sound.play('cloth');
    this.refreshHeld();
  }

  private openPack(): void {
    if (this.days.hunt === 'attack') { this.ui.toast('Somebody is screaming down there. <b>The pack can wait.</b>', 'now'); return; }
    this.done.add('packed');
    this.modal = true;
    this.sound.play('cloth');
    const coat = this.dressed === 'coat';
    const n = this.lighterCharge;
    const charge = n > 0 ? `${n} of ${LIGHTER_MAX} lights left, and it never recharges` : 'spent';
    const text = 'Inside: a hide wrap the 2879 team stitched to blend in, rations you will never need, and '
      + (this.lighterOn ? `room where the plasma lighter goes (it is on you: ${charge}). ` : `the plasma lighter (${charge}). `)
      + (this.kitOn ? 'There is a gap on the belt where the kit sat (it is on you). ' : 'There is also a palm-sized kit: a strip of med patches, a stun bolt and a cutter. ')
      + (coat ? 'Your coat shimmers faintly. Nothing in this valley looks like it.' : 'Your coat lies folded at the bottom, still faintly shimmering.')
      + '<br><br>The wrist link is not in here. It is grafted into your forearm, and it is the reason you will not age. It does not come off.'
      + '<br><br><i>Whatever you leave in the pack stays in this land when the years move on.</i>'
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
    if (this.kitOn) {
      opts.push({ label: 'Leave the kit in the pack <small>(med patches, stun bolt, cutter: they stay here when you move on)</small>', fn: () => { this.kitOn = false; this.closeDialogue(); this.ui.toast('You push the kit down under the rations. Wounds will be dressed, wolves fought and wood cut the way they are here.'); } });
    } else {
      opts.push({ label: 'Take the 2879 kit <small>(med patches, stun bolt, cutter: each quicker than the hand way, and they will see it)</small>', fn: () => { this.kitOn = true; this.closeDialogue(); this.ui.toast('The kit is the size of your palm: a strip of patches that close a wound at once, a bolt that drops whatever it is pointed at, and a cutter that goes through wood and stone like water. <b>It sits on your belt, under the wrap.</b>'); } });
    }
    opts.push({ label: 'Close the pack', fn: () => this.closeDialogue() });
    this.ui.openDialogue('Your pack from 2879', text, opts);
  }

  /* ============================================================ compass */

  private updateCompass(): void {
    const el = document.getElementById('compass')!;
    if (this.mode !== 'play' || this.interior || this.arrival) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.opacity = this.crossing && this.crossing.mist > 0.95 ? '0' : ''; // out in the fog nobody knows which way is which
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
    const marks: [string, number, number, boolean][] = [
      ['N', 0, -1e4, true], ['E', 1e4, 0, true], ['S', 0, 1e4, true], [say('W (west)').slice(0, 1), -1e4, 0, true],
      ['Camp', this.world.firePos.x, this.world.firePos.z, false],
      ['Meadow', this.world.meadow.x, this.world.meadow.z, false],
      ['Grassland', this.world.steppe.x, this.world.steppe.z, false],
      [seaside() ? 'Sea' : here.river ? 'Marsh' : 'Lake', seaside() ? BAY.x : this.world.lake.x, seaside() ? BAY.z : this.world.lake.z, false],
      ...this.finds.marks(),
      ...this.favors.marks(),
      ...this.doctor.marks(),
      ['Flint', this.world.flintArea.x, this.world.flintArea.z, false],
    ];
    if (this.siege) marks.push([this.city5 ? 'Harbour gate' : 'Breach', this.siege.breach.x, this.siege.breach.z, false]);
    for (const what of ['spear', 'rock'] as const) {
      const g = this.groundSpears.filter((d) => d.what === what).sort((a, b) => a.pos.distanceTo(this.ppos) - b.pos.distanceTo(this.ppos))[0];
      if (g) marks.push([what === 'rock' ? 'Your flint' : 'Your spear', g.pos.x, g.pos.z, false]);
    }
    if (this.pack && this.epoch === 1) marks.push(['Pack', this.pack.pos.x, this.pack.pos.z, false]);
    // The mission first, then cardinals, then places nearest first; one that would overlap a label already shown is dropped.
    const shown: { pos: number; half: number; html: string }[] = [];
    const bearing = (x: number, z: number) => {
      const dx = x - this.ppos.x, dz = z - this.ppos.z;
      return { d: Math.hypot(dx, dz), a: Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz) };
    };
    /** Half a label's width, in % of the compass: about 7 px a letter (or the distance under it) on 420 px, and a little air. */
    const halfOf = (label: string) => Math.max(label.length, 4) * 0.84 + 0.8;
    const g = this.goal();
    if (g) {
      const { d, a } = bearing(g.pos.x, g.pos.z);
      if (d > 4) {
        const behind = Math.abs(a) > 1.4;
        const label = behind ? (a > 0 ? `${g.label} ▸` : `◂ ${g.label}`) : `◆ ${g.label}`;
        // Kept whole at the edges, where the compass would cut it off.
        const half = halfOf(label), pos = THREE.MathUtils.clamp(behind ? (a > 0 ? 100 : 0) : 50 + (a / 1.4) * 50, half, 100 - half);
        shown.push({ pos, half, html: `<span class="goal" style="left:${pos}%">${label}<small>${Math.round(d)}m</small></span>` });
      }
    }
    const items = marks.map(([label, x, z, card]) => ({ label, card, ...bearing(x, z) }))
      .sort((a, b) => (a.card === b.card ? a.d - b.d : a.card ? -1 : 1));
    for (const it of items) {
      if ((!it.card && it.d < 25) || Math.abs(it.a) > 1.4) continue;
      const pos = 50 + (it.a / 1.4) * 50, half = it.card ? 2 : halfOf(it.label);
      if (shown.some((o) => Math.abs(o.pos - pos) < o.half + half)) continue;
      shown.push({ pos, half, html: `<span class="${it.card ? 'cardinal' : ''}" style="left:${pos}%">${it.label}${it.card ? '' : `<small>${Math.round(it.d)}m</small>`}</span>` });
    }
    const html = shown.map((o) => o.html).join('');
    if (this.compassHtml !== html) { el.innerHTML = html; this.compassHtml = html; }
  }

  /** Where the current step of the mission happens, for the compass (nothing for steps done anywhere, like crafting). */
  private goal(): { label: string; pos: THREE.Vector3 } | null {
    const w = this.world, i = this.inv;
    const L = this.lesson;
    if (L) return { label: L.student.name, pos: L.student.pos };
    // The one you saved off the black wolf walks you home: talking to them counted as meeting the tribe, but the tribe is still ahead.
    if (this.days.hunt === 'lead' && this.days.victim) return { label: 'Tribe', pos: this.world.firePos };
    if (this.leaving && this.crossing) { const q = this.jetty!.spot(0, 8); return this.crossing.holds ? null : { label: 'Ship', pos: new THREE.Vector3(q.x, 0, q.z) }; }
    if (this.leaving) return { label: 'Pass', pos: new THREE.Vector3(passPoint('out', 4).x, 0, passPoint('out', 4).z) };
    const cur = this.objectives().find((o) => !o.done && !(this.feasted && this.done.has(o.id)));
    if (this.epoch === 4 && this.refugees === 1) return { label: 'Strangers', pos: this.siege!.city.refugees[0]?.pos ?? this.siege!.breach };
    if (this.feasted && !cur) {
      const left = this.beforeRest();
      if (left.core || left.more) return null; // any of several goals: the list says where each one is
      return { label: here.shelter.name[0].toUpperCase() + here.shelter.name.slice(1), pos: w.cavePos };
    }
    if (!cur) return null;
    const g5 = this.city5?.goal(cur.id);
    if (g5) return g5;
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
        if (this.days.victim && this.days.hunt !== 'over') return { label: this.days.hunt === 'out' ? 'Tribe' : this.days.victim.name, pos: this.days.victim.pos };
        if (this.epoch > 1) return { label: this.epoch === 2 ? 'Village' : this.epoch === 3 ? 'Town' : 'City', pos: w.firePos };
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
      case 'bloomery':
        if (i.clay < 2) return { label: 'Clay', pos: near('clay', w.flintArea) };
        if (i.stick < 2) return { label: 'Sticks', pos: near('stick', w.camp) };
        return { label: 'Stone ring', pos: this.siege!.site };
      case 'bogiron': return { label: 'Bog ore', pos: near('bogiron', w.lake) };
      case 'bloom': return i.stick < 2 ? { label: 'Sticks', pos: near('stick', w.camp) } : { label: 'Bloomery', pos: this.siege!.site };
      case 'arm': return { label: 'Bloomery', pos: this.siege!.site };
      case 'ironsmith': return i.bogiron < 2 ? { label: 'Bog ore', pos: near('bogiron', w.lake) } : i.stick < 2 ? { label: 'Sticks', pos: near('stick', w.camp) } : camp;
      case 'soldiers': return i.stick < 2 ? { label: 'Sticks', pos: near('stick', w.camp) } : camp;
      case 'raid': return { label: 'Breach', pos: this.siege!.breach };
      case 'archive': return { label: this.house === HOUSE.whole && i.stick < 3 ? 'Sticks' : 'Tablets', pos: this.house === HOUSE.whole && i.stick < 3 ? near('stick', w.camp) : this.siege!.city.site!.front };
      case 'build': case 'light': case 'feast': case 'bake': return fire;
      case 'cook': return i.raw > 0 ? fire : { label: 'Deer', pos: w.meadow };
      case 'hunt': return { label: 'Deer', pos: w.meadow };
      case 'teach': case 'hunter': case 'allfire': case 'hunters': case 'hides': case 'shelter': case 'farmer': case 'baker': case 'scribe': case 'physician':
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

  spark(at: THREE.Vector3, color: number, kind: 0 | 1 | 2 | 3): void {
    if (!this.sparkMesh) {
      const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.04, 1), new THREE.MeshBasicMaterial(), Game.MAX_SPARKS);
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
    this.particles.push({ pos, v, life, max: life, color: new THREE.Color(color).multiplyScalar(kind === 0 ? 4 : 1), size: kind === 0 ? 0.45 : 1 });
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
      p.v.y -= dt * (p.fall ?? 1.5);
      // They shrink as they die (a shared material can't fade each one on its own).
      const k = p.life / p.max;
      m.setMatrixAt(n, mx.compose(p.pos, one, sc.setScalar((0.25 + 0.75 * k) * p.size)));
      m.setColorAt(n, p.color);
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}
