import { PENDING_LOAD, latestSlot } from './saves';
import { isEpoch, nextEra, type EpochNo } from './epochs';

/**
 * The lands. People never stayed in one valley, and neither do yours: each epoch ends with them moving on, and the next
 * one happens somewhere else on Earth, with its own ground, water, plants and light. Where you are is settled once, as
 * the page loads (see `here` at the bottom), because the whole world is built from it. Moving on builds a new Game for
 * the next land on the same page (main.ts, moveOn) after `setPlace` has changed it.
 *
 * Every land has the same named spots (the camp, the meadow, the flint, the copper, the grassland, the water), so nothing
 * else has to know which land it is in, but each lays them out its own way (its `plan`). Only the camp, with its shelter
 * behind it to the north, and the passes stay put: they are where the lands join. A land has a way on only if there is a
 * land after it, and a way in only if people walked there (`nextLand`, `reachedOnFoot`).
 */
export type PlaceId = 'valley' | 'crescent' | 'rivers' | 'coast' | 'aegean';
export type TreeKind = 'pine' | 'broad' | 'palm' | 'cypress' | 'olive';
type XZ = { x: number; z: number };

/**
 * Where a land's named spots lie, in metres from the camp (+x east, +z south). The meadow, flint and copper are inside
 * the rim (within about 60 m, clear of the cave hill at 0, -24); the grassland is out past it, about 128 m away, and the
 * rim opens toward it. Keep the grassland and the water clear of the passes (north and south of the camp, x within
 * about 50) and of the land's finds and enemy camps (finds.ts).
 */
export interface Plan {
  /** Open grass by the camp: dry grass, the small herd, wild grain round its edge, and the first fields. */
  meadow: XZ;
  /** Rocks with flint in them, and clay round them. */
  flint: XZ;
  /** Green-streaked copper ore (Epoch III). */
  ore: XZ;
  /** The grassland out past the rim, where the big herd grazes. */
  steppe: XZ & { r: number };
  /** The wood inside the rim. */
  forest: XZ;
}

export interface Place {
  id: PlaceId;
  /** What you call it, and how the journey there is told. */
  name: string;
  land: string;
  journey: string;
  /** Longitude and latitude, for the map. */
  at: [number, number];
  /** Shape of the ground: how bumpy the middle is, the rim round it, the hills beyond it, the mountains at the edge. */
  bumps: number; rim: number; hills: number; peaks: number;
  lake: { x: number; z: number; r: number };
  river: boolean;
  plan: Plan;
  /** Trees in the valley and beyond: which, and how likely each is. `thick`: how much of the wilds is forest. */
  trees: [TreeKind, number][];
  thick: number;
  snow: boolean;
  ground: Partial<Record<'grass' | 'grass2' | 'dry' | 'dirt' | 'stone' | 'rock' | 'steppe' | 'sand' | 'mud' | 'pine', number>>;
  /**
   * Where the tribe's elders sleep and you rest to let the years pass, behind the camp to the north: a cave only where there
   * is a hill to cut one into. Every later land has a house of its own age instead (the cave never came with them).
   */
  shelter: Shelter;
  /** People come here by ship: no canyon leads in, and none leads out of the land before it. */
  bySea?: boolean;
  /** Where fields and farms have been burnt: black earth, and nothing growing on it. */
  burnt?: { x: number; z: number; r: number }[];
  /** Flat-topped rises: `h` metres high out to `top` from the middle, down to the land's own level at `r`. */
  mounds?: { x: number; z: number; r: number; top: number; h: number }[];
  /** Ground kept clear for what the land's epoch builds there: no trees, and no house, field or path laid out on it. */
  keep?: { x: number; z: number; r: number }[];
}

export interface Shelter {
  kind: 'cave' | 'round' | 'mud' | 'stone' | 'court';
  /** What it is called in text: "the cave", "the round house". */
  name: string;
  /** Its model in structures.glb (none for the cave, which is cut into the hill). */
  model?: string;
}

const SEA = 150;
/** The near shore stays where the valley's lake has it, so boats, birds and bog iron keep their beach. */
const sea = { x: (-104 / 138.85) * (112.85 + SEA), z: (92 / 138.85) * (112.85 + SEA), r: SEA };
const LAKE_AT = { x: -104, z: 92, r: 26 };

export const PLACES: Record<PlaceId, Place> = {
  valley: {
    id: 'valley', name: 'The Valley', land: 'the rift valley', at: [35.6, 33],
    journey: '',
    bumps: 1, rim: 12, hills: 9, peaks: 1, lake: LAKE_AT, river: false,
    // The first plan: the meadow down the slope to the south-east, flint west, copper north-west, the herd east, the wood north-east.
    plan: { meadow: { x: 28, z: 36 }, flint: { x: -36, z: 12 }, ore: { x: -34, z: -30 }, steppe: { x: 128, z: -6, r: 38 }, forest: { x: 32, z: -28 } },
    trees: [['pine', 0.55], ['broad', 0.45]], thick: 1, snow: true, ground: {},
    shelter: { kind: 'cave', name: 'cave' },
  },
  crescent: {
    id: 'crescent', name: 'The Golden Hills', land: 'the hills at the head of the two rivers', at: [39.8, 37.8],
    journey: 'The ice went, and the herds went after the grass. The people followed them north, a day at a time, for longer than anyone can tell. They stopped where wild grain stands knee-deep on the hills.',
    bumps: 1.25, rim: 7, hills: 15, peaks: 0.85, lake: { x: 118, z: -8, r: 24 }, river: false,
    // Wild grain on the slope to the east, a spring-fed lake beyond it, flint and clay in the gully to the south-west,
    // the herds out on the grass where the valley's lake would be, and an oak wood north-west, over the cave.
    plan: { meadow: { x: 38, z: 10 }, flint: { x: -30, z: 32 }, ore: { x: -42, z: -22 }, steppe: { x: -98, z: 84, r: 40 }, forest: { x: -30, z: -40 } },
    trees: [['olive', 0.6], ['broad', 0.3], ['pine', 0.1]], thick: 0.45, snow: true,
    ground: { grass: 0x9a8a48, grass2: 0x7d7a40, dry: 0xc0a558, dirt: 0x8d6c48, stone: 0x9a8e78, rock: 0x94836a, steppe: 0xb29c58, pine: 0x77703e },
    // Half sunk into the slope, dry-stone walls and a reed roof on one post, plastered and painted inside (as at Çatalhöyük).
    shelter: { kind: 'round', name: 'round house', model: 'roundhouse' },
  },
  rivers: {
    id: 'rivers', name: 'Between the Rivers', land: 'the plain between two rivers', at: [45.6, 31.3],
    journey: 'Grain feeds more mouths than hills can hold. The grandchildren of the farmers went down with the water to where the land lies flat and black and nothing stands taller than a date palm. The mud there will grow anything. It will also take any mark you press into it.',
    bumps: 0.3, rim: 0, hills: 2.5, peaks: 0.16, lake: { x: -104, z: 92, r: 30 }, river: true,
    // Everything leans toward the water: the fields on the black silt toward the river, the clay bank by the ford, a
    // palm grove to the south-east. The copper is carried in from the rise to the north-east, and the herds keep east.
    plan: { meadow: { x: -34, z: 26 }, flint: { x: -50, z: -14 }, ore: { x: 38, z: -42 }, steppe: { x: 124, z: 24, r: 38 }, forest: { x: 30, z: 40 } },
    trees: [['palm', 0.86], ['broad', 0.14]], thick: 0.3, snow: false,
    ground: { grass: 0x7b8246, grass2: 0x62703a, dry: 0xa8935a, dirt: 0x8f7550, stone: 0x9c8a6c, rock: 0xa58d68, steppe: 0xae9a66, sand: 0xb59b6e, mud: 0x5c4c36, pine: 0x8f8550 },
    // No stone and no hills on the plain: sun-dried brick, buttressed and whitewashed, the elders' house of an Uruk town.
    shelter: { kind: 'mud', name: 'elders\' house', model: 'hall_mud' },
  },
  coast: {
    id: 'coast', name: 'The Bright Coast', land: 'the shore of the middle sea', at: [35.95, 35.75],
    journey: 'Copper needs tin, and tin comes by ship. The traders went west along the caravan road until the road ran out into the sea, and there they built again: white stone, olive terraces, and a wall, because by then there was something to take.',
    bumps: 1.1, rim: 9, hills: 14, peaks: 0.6, lake: sea, river: false,
    // The sea to the south-west, so the terraces are up the slope behind the city to the north-east, the meadow gate
    // facing away from the water. Clay and flint east, copper west, cypress and olive south-east, the grazing out east.
    plan: { meadow: { x: 32, z: -30 }, flint: { x: 42, z: 10 }, ore: { x: -40, z: -18 }, steppe: { x: 122, z: -38, r: 36 }, forest: { x: 30, z: 40 } },
    trees: [['cypress', 0.4], ['olive', 0.45], ['pine', 0.15]], thick: 0.5, snow: false,
    ground: { grass: 0x83803f, grass2: 0x676c38, dry: 0xb29c56, dirt: 0x9a7a54, stone: 0xb8ad98, rock: 0xbcb29e, steppe: 0xa6965a, sand: 0xd2c39c, mud: 0x8a8468, pine: 0x6e6c3e },
    // Dressed limestone on a rubble base, a timber-laced upper floor: a house of Ugarit.
    shelter: { kind: 'stone', name: 'stone house', model: 'hall_stone' },
  },
  aegean: {
    id: 'aegean', name: 'The White City', land: 'a dry plain between mountains and the sea', at: [23.7, 38], bySea: true,
    journey: 'The ships went out for tin, and stayed out for everything. Wherever there was a harbour and a rock to put a wall round, they left people behind. One of those places had thin soil, good clay and a great deal to say for itself, and it grew until it ruled the sea that had made it.',
    bumps: 0.7, rim: 6, hills: 12, peaks: 1, lake: sea, river: false,
    // The harbour to the south-west, the farms out through the country gate to the east-south-east, the temple's rock to
    // the north-west with the market under it, and the hill where they vote west of that. Olives south, marble north.
    plan: { meadow: { x: 36, z: 26 }, flint: { x: 46, z: -6 }, ore: { x: 10, z: -50 }, steppe: { x: 122, z: 40, r: 36 }, forest: { x: 2, z: 48 } },
    trees: [['olive', 0.6], ['cypress', 0.2], ['pine', 0.2]], thick: 0.4, snow: false,
    ground: { grass: 0x8f8a52, grass2: 0x74744a, dry: 0xc2ae70, dirt: 0xa88a62, stone: 0xc4bba8, rock: 0xc0b8a8, steppe: 0xb8a56a, sand: 0xd6c9a4, mud: 0x8f8870, pine: 0x77754a },
    shelter: { kind: 'court', name: 'courtyard house', model: 'hall_court' },
    mounds: [{ x: -27, z: -28, r: 17, top: 9, h: 7 }, { x: -41, z: 6, r: 12, top: 6, h: 2.6 }],
    burnt: [{ x: 78, z: 33, r: 13 }, { x: 74, z: 55, r: 10 }, { x: 60, z: 65, r: 13 }, { x: 92, z: 50, r: 9 }],
    // The fever ward's ground, the colonnade by the market, the fountain house over its cistern.
    keep: [{ x: 32, z: -34, r: 8 }, { x: 22, z: -4, r: 7 }, { x: 16, z: -15, r: 5.5 }],
  },
};

/** Which land each epoch happens in. */
export const LAND_OF: Record<EpochNo, PlaceId> = { 1: 'valley', 2: 'crescent', 3: 'rivers', 4: 'coast', 5: 'aegean' };
/** The land the people move on to after `id`, if there is one: the last land has nowhere further to go. */
export const nextLand = (id: PlaceId): PlaceId | undefined => {
  const e = Object.keys(LAND_OF).map(Number).filter(isEpoch).find((k) => LAND_OF[k] === id), next = e && nextEra(e);
  return next ? LAND_OF[next] : undefined;
};
/** Whether anyone ever walks into `id` from another land: the first land was reached through time and some by ship, not a canyon. */
export const reachedOnFoot = (id: PlaceId): boolean => id !== LAND_OF[1] && !PLACES[id].bySea;
/** Whether the water here is the sea, not a lake. */
export const seaside = (): boolean => here.lake.r >= SEA;
const known = (p: unknown): PlaceId | null => (typeof p === 'string' && p in PLACES ? p as PlaceId : null);

/** Set when the people move on: the map of the road (src/journey.ts) is drawn while the next land is built. */
export const JOURNEY = 'epoch.journey';

/** The land to build on this page load: the one the save about to be loaded is in. Saves from before there were lands are all in the valley. */
function choose(): PlaceId {
  const read = (s: string | null) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
  const q = new URLSearchParams(location.search);
  const e = Number(q.get('epoch')), asked = known(q.get('place')) ?? (isEpoch(e) ? LAND_OF[e] : null);
  if (asked) return asked;
  try {
    const pending = read(sessionStorage.getItem(PENDING_LOAD));
    if (pending) return known(pending.base?.place) ?? 'valley';
    const retry = sessionStorage.getItem('epoch.retry');
    const start = read(localStorage.getItem('epoch.save'));
    if (retry === 'continue') return known(start?.place) ?? 'valley';
    if (retry) return 'valley';
    // At the title: the land you were last in, so Continue can walk straight into it.
    const last = latestSlot();
    if (last) return known(last.snap.base?.place) ?? 'valley';
    return known(start?.place) ?? 'valley';
  } catch { return 'valley'; }
}

/**
 * The land being played. It is a live binding: moving on (Game.migrate) builds the next land on the same page, and
 * `setPlace` changes it first, so everything built after that is built for the new land.
 */
export let here: Place = PLACES[choose()];
const moved: ((p: Place) => void)[] = [];
/** Call `fn` whenever the land changes (for values worked out from it once, like the lake's size). */
export function onPlace(fn: (p: Place) => void): void { moved.push(fn); }
export function setPlace(id: PlaceId): void {
  if (here.id === id) return;
  here = PLACES[id];
  for (const fn of moved) fn(here);
}
