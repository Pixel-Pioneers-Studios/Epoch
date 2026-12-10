import * as THREE from 'three';
import { World, Pickup } from './world';
import * as M from './models';
import { heightAt, smoothstep, mulberry32 } from './noise';
import { UI, DialogueOption } from './ui';
import { Input } from './input';
import { Interior, InteriorKind, Painting, buildCave, buildHut, disposeInterior, animateInterior, clampInterior, INTERIOR_ORIGIN } from './interiors';

export type Path = 'wanderer' | 'ascendant';
type Role = 'none' | 'firekeeper' | 'hunter' | 'hideworker' | 'builder' | 'farmer' | 'baker' | 'potter';
type Task = 'wander' | 'tend' | 'relight' | 'hunt' | 'feast' | 'watch' | 'practice' | 'farm';
type Skill = 'fire' | 'spear' | 'hide' | 'shelter' | 'sow' | 'grind' | 'pottery';
type Inv = {
  stick: number; grass: number; flint: number; spear: number; raw: number; cooked: number; hide: number;
  grain: number; clay: number; digstick: number; bread: number;
};
const EMPTY_INV: Inv = { stick: 0, grass: 0, flint: 0, spear: 0, raw: 0, cooked: 0, hide: 0, grain: 0, clay: 0, digstick: 0, bread: 0 };

interface Interaction {
  id: string;
  label: string;
  hold?: number;
  disabled?: string;
  action: () => void;
}

const TAU = Math.PI * 2;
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
const SKIP_LEN = 19; // seconds the time skip lasts
const TRUST_SOW = 25;
const TRUST_GRIND = 35;
const TRUST_POT = 45;
const GROW_TIME = 90;  // seconds for a sown field to ripen
const MAX_FIELDS = 10; // fields the farmers keep during play
type EpochNo = 1 | 2;
const ERAS: Record<EpochNo, { title: string; year: string; from: number; to: number }> = {
  1: { title: 'Epoch I — Spark', year: 'c. 800,000 BCE', from: 800_000, to: 10_000 },
  2: { title: 'Epoch II — The First Harvest', year: 'c. 10,000 BCE', from: 10_000, to: 3_500 },
};
const ROLE_NAME: Record<Role, string> = {
  none: '', firekeeper: 'Firekeeper', hunter: 'Hunter', hideworker: 'Hide-worker', builder: 'Builder',
  farmer: 'Farmer', baker: 'Baker', potter: 'Potter',
};
const ROLE_ICON: Record<Role, string> = {
  none: '', firekeeper: '🔥 ', hunter: '🗡 ', hideworker: '🧵 ', builder: '🛖 ', farmer: '🌾 ', baker: '🍞 ', potter: '🏺 ',
};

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
    name: 'hunting with a spear', trust: TRUST_HUNT, needs: { spear: 1 }, needText: 'a spear (press C)',
    demo: 'Demonstrate: stalk low and thrust the spear', demoHold: 2.2,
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

interface Lesson {
  student: Npc;
  skill: Skill;
  stage: 'demo' | 'walk' | 'practice' | 'result';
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
  speed = 2 + Math.random() * 0.6;
  held: M.ItemKind | null = null;
  cloaked = false;
  job: FarmJob | null = null;
  farmT = Math.random() * 10;
  constructor(public name: string, public rig: M.HumanRig, public pos: THREE.Vector3, public label: HTMLDivElement) {}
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
  constructor(public rig: M.DeerRig, public pos: THREE.Vector3) {}
}

interface Field { rig: M.FieldRig; pos: THREE.Vector3; growth: number; sown: boolean }
interface FarmJob { kind: 'harvest' | 'sow' | 'new'; pos: THREE.Vector3; field?: Field }

interface Villager { rig: M.HumanRig; pos: THREE.Vector3; home: THREE.Vector3; target: THREE.Vector3 | null; wait: number; walkT: number; face: number }
interface Hut { obj: THREE.Group; pos: THREE.Vector3; door: THREE.Vector3; seed: number }

interface Hunt { deer: Deer; party: Npc[]; resolved: boolean; success: boolean; auto: boolean }
interface Particle { m: THREE.Mesh; v: THREE.Vector3; life: number; max: number }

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
  path: Path = 'wanderer';

  player: M.HumanRig;
  ppos = new THREE.Vector3(0, 0, 8);
  pface = Math.PI;
  pwalk = 0;
  pwork = 0;

  npcs: Npc[] = [];
  deer: Deer[] = [];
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
  private quiet = { harvest: 0, bake: 0 };
  private progress1 = 0;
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
  trust = 10;
  divergence = 0;
  dependence = 0;

  met = false;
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
    this.scene.fog = new THREE.Fog(0x9fd0ea, 55, 150);
    this.camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.5, 400);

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

    this.player = M.makeHuman({ skin: 0xd9a77c, fur: 0, hair: 0x1c1a18, traveler: true });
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

    for (let i = 0; i < 6; i++) {
      const rig = M.makeDeer(this.rng);
      const pos = this.meadowPoint(10);
      this.outdoor.add(rig.root);
      this.deer.push(new Deer(rig, pos));
    }

    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
    });
    this.setupMouseLook();
    addEventListener('wheel', (e) => {
      this.zoom = Math.min(1.7, Math.max(0.55, this.zoom * (1 + Math.sign(e.deltaY) * 0.08)));
    }, { passive: true });

    this.loop();
  }

  /* ============================================================ lifecycle */

  start(path: Path, quiet = false): void {
    this.path = path;
    this.trust = path === 'wanderer' ? 10 : 100;
    this.mode = 'play';
    this.tryLock(); // start() runs inside the path card's click, so the grab is allowed
    this.ui.show('hud');
    if (quiet) return;
    setTimeout(() => this.ui.toast('<b>Epoch I — Spark</b><br>c. 800,000 BCE. You arrive in a quiet valley. A small tribe shelters in the cave.', 'big'), 400);
    setTimeout(() => this.ui.toast(path === 'wanderer'
      ? 'They have never seen anyone like you. Earn their trust.'
      : 'Light bends around you as you arrive. To them, you are something more than human.'), 3200);
  }

  private loop = (): void => {
    requestAnimationFrame(this.loop);
    this.clock.update();
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.syncPointerLock();
    if (this.mode === 'play') this.update(dt);
    else if (this.mode === 'skip') this.updateSkip(dt);
    else this.idle(dt);
    this.input.endFrame();
    this.renderer.render(this.scene, this.camera);
  };

  /** Title / end screen: the world keeps living behind the menu. */
  private idle(dt: number): void {
    this.orbit += dt * 0.05;
    this.updateLighting();
    for (const n of this.npcs) this.updateNpc(n, dt);
    for (const d of this.deer) this.updateDeer(d, dt);
    this.updateFire(dt);
    this.updateParticles(dt);
    this.updateSettlement(dt);
    const end = this.mode === 'end', town = this.huts.length > 4, e2 = end && this.epoch === 2;
    const c = e2 ? this.world.firePos.clone().lerp(this.world.meadow, 0.3) : end ? this.world.firePos : this.world.camp;
    const r = e2 ? 52 : end ? (town ? 30 : 14) : 34;
    this.setFov(40);
    this.camera.position.set(c.x + Math.cos(this.orbit) * r, c.y + (e2 ? 34 : end ? (town ? 19 : 8) : 20), c.z + Math.sin(this.orbit) * r);
    this.camera.lookAt(c.x, c.y + 1, c.z);
    this.player.root.visible = this.mode === 'end';
    for (const n of this.npcs) n.label.style.display = 'none';
  }

  private update(dt: number): void {
    this.elapsed += dt;
    this.player.root.visible = true;
    this.updateTime(dt);
    this.updateLighting();
    this.world.update(dt);
    this.handleKeys();
    if (!this.talking() && !this.coaching() && !this.busy) this.updatePlayer(dt);
    else M.animateHuman(this.player, this.pwalk, 0, dt, this.coaching() ? 0 : this.pwork);
    for (const n of this.npcs) this.updateNpc(n, dt);
    for (const d of this.deer) this.updateDeer(d, dt);
    this.updateFire(dt);
    this.updateSpread(dt);
    this.updateInteraction(dt);
    this.updateParticles(dt);
    this.updateObjectives();
    this.updateCamera(dt);
    this.updateFood(dt);
    this.updateLesson(dt);
    this.updateHides(dt);
    this.updateAutoHunt(dt);
    this.updateBuilder(dt);
    if (this.epoch === 2) this.updateFarming(dt);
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
    (this.scene.fog as THREE.Fog).color.copy(bg);
  }

  /* ============================================================ player */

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
    if (moving) {
      const sp = (k.has('shift') && fwd > 0 ? 9 : 5.5) * (fwd < 0 ? 0.65 : fwd > 0 ? 1 : 0.85);
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), rx = -fz, rz = fx;
      this.ppos.x += ((fx * fwd + rx * side) / len) * sp * dt;
      this.ppos.z += ((fz * fwd + rz * side) / len) * sp * dt;
      this.pwalk += dt * sp * 1.6;
    }
    if (this.interior) {
      clampInterior(this.interior, this.ppos, 0.45);
      this.ppos.y = 0;
    } else {
      this.world.resolve(this.ppos, 0.45);
      this.ppos.y = heightAt(this.ppos.x, this.ppos.z);
    }
    this.player.root.position.copy(this.ppos);
    this.player.root.position.y += moving ? Math.abs(Math.sin(this.pwalk)) * 0.06 : 0;
    this.player.root.rotation.y = this.pface;
    if (this.pwork > 0) this.pwork += dt;
    M.animateHuman(this.player, this.pwalk, moving ? 1 : 0, dt, this.pwork);
  }

  private refreshHeld(): void {
    const i = this.inv;
    M.setHeld(this.player, i.digstick && this.epoch === 2 ? 'digstick' : i.spear ? 'spear' : i.bread ? 'bread' : i.cooked ? 'cooked'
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
    if (inp.wasPressed('c')) this.epoch === 2 && !this.inv.digstick ? this.craftDigStick() : this.craftSpear();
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
    this.pwork = 0.01;
    setTimeout(() => (this.pwork = 0), 700);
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
    this.pwork = 0.01;
    setTimeout(() => (this.pwork = 0), 700);
    this.ui.toast('You lash a flint point to a stout stick. <b>Digging stick crafted.</b> (Press C again for a spear.)');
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
      if (n.task !== 'hunt' && n.task !== 'practice') cand(n.pos.distanceTo(this.ppos) - 0.2, 2.4, () => ({ id: 'n' + i, label: `Talk to ${n.name}`, action: () => this.openNpc(n) }));
    });
    const L = this.lesson;
    if (L && L.stage === 'demo' && this.hasItems(SKILLS[L.skill].needs)) {
      if (L.skill === 'shelter' && !this.hutPlot()) {
        cand(0.5, 1, () => ({ id: 'demo', label: SKILLS.shelter.demo, disabled: 'no room left around camp', action: () => {} }), 'demo');
      } else if (L.skill === 'sow' && !this.inv.digstick) {
        cand(0.5, 1, () => ({ id: 'demo', label: SKILLS.sow.demo, disabled: 'you need your digging stick (C)', action: () => {} }), 'demo');
      } else {
      const near = L.student.pos.distanceTo(this.ppos) < 4.5;
      cand(near ? -1 : 0.5, 1, () => ({
        id: 'demo', label: `${SKILLS[L.skill].demo}`, hold: SKILLS[L.skill].demoHold,
        disabled: near ? undefined : `${L.student.name} is too far away to see`,
        action: () => this.finishDemo(),
      }), 'demo');
      }
    }
    const mouth = this.world.cavePos.clone().setZ(this.world.cavePos.z + 2.5);
    cand(mouth.distanceTo(this.ppos), 3.2, () => ({ id: 'cave', label: 'Enter the cave', action: () => this.enter('cave') }), 'cave');
    this.huts.forEach((h, i) => {
      cand(h.door.distanceTo(this.ppos), 1.8, () => ({ id: 'hut' + i, label: 'Enter the hut', action: () => this.enter('hut', h) }), 'hut' + i);
    });
    this.fields.forEach((f, i) => {
      const d = f.pos.distanceTo(this.ppos);
      if (d < 2.6) cand(d + (f.sown && f.growth < 1 ? 1 : 0), 3.6, () => this.fieldInteraction(f, i), 'f' + i);
    });
    if (this.epoch === 2 && this.ppos.distanceTo(this.world.meadow) < 15) {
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
        id: 'f' + i, label: 'Harvest the ripe grain', hold: 1.6,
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
      id: 'f' + i, label: 'Sow the empty field', hold: 1.2,
      disabled: ok ? undefined : this.inv.digstick ? 'needs 1 grain' : 'needs a digging stick (C) and 1 grain',
      action: () => { this.inv.grain--; this.sowField(f); this.refreshHeld(); },
    };
  }

  private newGroundInteraction(spot: THREE.Vector3): Interaction {
    const ok = this.inv.digstick > 0 && this.inv.grain >= 3;
    const full = this.fields.length >= MAX_FIELDS;
    return {
      id: 'ground', label: 'Break new ground and sow a field', hold: 2.5,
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

  private pickupInteraction(p: Pickup, i: number): Interaction {
    const names = { stick: 'sticks', grass: 'dry grass', flint: 'flint', grain: 'wild grain', clay: 'clay' };
    return {
      id: 'p' + i,
      label: p.kind === 'flint' ? 'Chip off flint' : p.kind === 'clay' ? 'Dig up clay' : `Gather ${names[p.kind]}`,
      hold: p.kind === 'flint' || p.kind === 'clay' ? 0.8 : undefined,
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
        label: 'Build a fire pit',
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
      if (this.path === 'ascendant') {
        return { id: 'light', label: this.everLit ? 'Rekindle the flame' : 'Call down fire from the sky', action: () => this.lightFire('you') };
      }
      return {
        id: 'light',
        label: this.everLit ? 'Strike flint to rekindle' : 'Strike flint into the grass',
        hold: 2.5,
        disabled: inv.flint < 1 ? 'needs 1 flint' : undefined,
        action: () => this.lightFire('you'),
      };
    }
    if (inv.raw > 0) {
      return {
        id: 'cook', label: 'Cook meat over the fire', hold: 1.5,
        action: () => {
          inv.raw--;
          inv.cooked++;
          this.cooked = true;
          this.ui.toast('The meat sizzles. The smell draws every head in camp toward you.');
          this.refreshHeld();
        },
      };
    }
    const food = inv.cooked + inv.bread;
    if (food > 0) {
      const what = inv.bread && inv.cooked ? 'food' : inv.bread ? 'flatbread' : 'cooked meat';
      return { id: 'feast', label: this.feasted ? `Share ${what} (${food}) with the village` : this.epoch === 2 ? 'Share the first bread with the village' : 'Share the feast with the tribe', action: () => this.feast() };
    }
    if (this.epoch === 2 && inv.grain > 0) {
      return {
        id: 'bake', label: 'Grind grain and bake flatbread on the hearth stones', hold: 2.2,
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
        id: 'fuel', label: `Feed the fire a stick (fuel ${Math.round(this.fuel)}%)`,
        action: () => { inv.stick--; this.fuel = Math.min(100, this.fuel + 30); this.refreshHeld(); },
      };
    }
    return { id: 'fire', label: `The fire burns (fuel ${Math.round(this.fuel)}%)`, disabled: 'bring sticks to feed it', action: () => {} };
  }

  private updateInteraction(dt: number): void {
    if (this.talking() || this.coaching() || this.busy) { this.ui.setPrompt(null); this.ui.setHold(null); return; }
    const it = this.findInteraction();
    if (!it) { this.ui.setPrompt(null); this.ui.setHold(null); this.holdT = 0; this.pwork = 0; return; }
    this.ui.setPrompt(it.label, it.hold ? 'Hold E' : 'E', it.disabled);
    if (it.disabled) { this.ui.setHold(null); return; }
    if (!it.hold) {
      this.ui.setHold(null);
      this.holdT = 0;
      if (this.input.wasPressed('e')) it.action();
      return;
    }
    if (this.input.down.has('e')) {
      if (this.holdId !== it.id) { this.holdId = it.id; this.holdT = 0; }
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

  private lightFire(by: 'you' | Npc): void {
    this.fireLit = true;
    this.fuel = Math.max(this.fuel, 70);
    for (let i = 0; i < 40; i++) this.spark(this.world.firePos, i % 2 ? 0xff9a2a : 0xffe27a, 1);
    if (by !== 'you') {
      this.ui.toast(`<b>${by.name}</b> strikes flint and rekindles the fire. The knowledge lives on without you.`);
      return;
    }
    const first = !this.everLit;
    this.everLit = true;
    if (this.path === 'wanderer') {
      this.inv.flint--;
      if (first) {
        this.trust = Math.min(100, this.trust + 30);
        this.divergence += 8;
        this.ui.toast('Sparks catch the dry grass… <b>FIRE.</b> The tribe cries out and backs away, then slowly creeps closer. (+30 Trust)', 'big');
      }
    } else {
      this.divergence += first ? 18 : 3;
      this.dependence += first ? 15 : 3;
      for (let i = 0; i < 60; i++) this.spark(this.world.firePos, 0x9ffbff, 3);
      if (first) this.ui.toast('You raise your hand. Light tears down from the sky into the pit. <b>FIRE.</b> The tribe falls to its knees.', 'big');
    }
    this.refreshHeld();
  }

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
      n.walkT += dt * sp * 1.8;
      moving = true;
      return false;
    };
    n.work = 0;

    switch (n.task) {
      case 'wander':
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
        }
        break;
      case 'tend':
        if (n.phase === 0) {
          if (go(n.target!)) { n.phase = 1; n.timer = 2; }
        } else if (n.phase === 1) {
          n.work = 1 + n.timer;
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
        if (!n.target) n.face = lerpAngle(n.face, Math.atan2(this.world.firePos.x - n.pos.x, this.world.firePos.z - n.pos.z), 6 * dt);
        if (this.mode === 'play' && this.feastT <= 0) {
          n.task = 'wander'; n.wait = 1 + Math.random() * 3;
          this.setNpcHeld(n, n.role === 'hunter' ? 'spear' : n.role === 'farmer' ? 'digstick' : null);
        }
        break;
      }
      case 'watch': {
        // Follow the teacher and keep eyes on them. They wait outside if you go in somewhere.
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
        if (L.stage === 'walk') {
          if (go(L.spot, n.speed * 1.4, 0.3)) this.beginPractice();
        } else {
          n.work = 1 + this.elapsed;
          n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z) + 0.6, 8 * dt);
        }
        break;
      }
    }

    if (this.dialogueNpc === n) {
      n.face = lerpAngle(n.face, Math.atan2(this.ppos.x - n.pos.x, this.ppos.z - n.pos.z), 10 * dt);
    }
    this.world.resolve(n.pos, 0.35);
    n.pos.y = heightAt(n.pos.x, n.pos.z);
    n.rig.root.position.copy(n.pos);
    if (moving) n.rig.root.position.y += Math.abs(Math.sin(n.walkT)) * 0.05;
    n.rig.root.rotation.y = n.face;
    M.animateHuman(n.rig, n.walkT, moving ? 1 : 0, dt, n.work);
    this.updateLabel(n);
  }

  private setNpcHeld(n: Npc, k: M.ItemKind | null): void {
    n.held = k;
    M.setHeld(n.rig, k);
  }

  private updateLabel(n: Npc): void {
    const el = n.label;
    if (this.mode !== 'play') { el.style.display = 'none'; return; }
    const p = n.pos.clone().setY(n.pos.y + 2.4).project(this.camera);
    const far = n.pos.distanceTo(this.ppos) > 22;
    if (p.z > 1 || far) { el.style.display = 'none'; return; }
    el.style.display = '';
    el.style.transform = `translate(-50%,-100%) translate(${((p.x + 1) / 2) * innerWidth}px,${((1 - p.y) / 2) * innerHeight}px)`;
    const icon = n.task === 'watch' || n.task === 'practice' ? '👀 ' : ROLE_ICON[n.role] || (n.knowsFire && this.epoch === 1 ? '✦ ' : '');
    const html = `${icon}${n.name}`;
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  /* ---------------------------------------------------------- dialogue */

  private line(n: Npc): string {
    const asc = this.path === 'ascendant';
    const pick = (a: string[]) => a[Math.floor(Math.random() * a.length)];
    if (n.task === 'watch') return pick([`${n.name} watches your hands closely, waiting.`, '"Show me. I watch."']);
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

  private openNpc(n: Npc): void {
    this.dialogueNpc = n;
    if (n.task === 'wander') { n.target = null; n.wait = 999; }
    if (!n.talked) {
      n.talked = true;
      this.met = true;
      if (this.path === 'wanderer') this.trust = Math.min(100, this.trust + 4);
    }
    this.renderDialogue(n, this.line(n));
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
          label: `${wand ? 'Teach' : 'Show them'}: ${def.name} <small>(you go first, they copy)</small>`,
          disabled: busy ?? (wand && this.trust < def.trust ? `needs Trust ${def.trust}` : undefined),
          fn: () => this.startLesson(n, skill),
        });
        if (!wand) {
          opts.push({
            label: `Bestow ${def.name} in a vision <small>(instant, more Dependence)</small>`,
            disabled: busy ?? (skill === 'fire' || this.hasItems(def.needs) ? undefined : `needs ${def.needText}`),
            fn: () => this.bestow(n, skill),
          });
        }
      };
      teach('fire', this.everLit && !n.knowsFire);
      teach('spear', this.inv.spear > 0 && n.role !== 'hunter', n.role === 'firekeeper' ? 'busy keeping the fire' : n.role === 'hideworker' ? 'busy working hides' : undefined);
      const busyRole = n.role !== 'none' ? `already has a role` : undefined;
      teach('hide', this.inv.hide > 0 && !this.npcs.some((o) => o.role === 'hideworker'), busyRole);
      teach('shelter', this.inv.hide > 0 && !this.npcs.some((o) => o.role === 'builder'), busyRole);
      if (this.epoch === 2) {
        // Hunters may put down the spear for a field: that is how it happened.
        const free = n.role === 'none' || n.role === 'hunter' ? undefined : 'already has a role';
        teach('sow', this.inv.digstick > 0 && this.npcs.filter((o) => o.role === 'farmer').length < 3, free);
        teach('grind', this.harvested && !this.npcs.some((o) => o.role === 'baker'), free);
        teach('pottery', this.inv.clay > 0 && !this.npcs.some((o) => o.role === 'potter'), free);
      }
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
    L.student.task = 'wander';
    L.student.wait = 1;
    L.student.target = null;
    this.lesson = null;
    this.ui.closeCoach();
    if (!quiet) this.ui.toast(`${L.student.name} wanders off. You can start the lesson again any time.`);
  }

  private finishDemo(): void {
    const L = this.lesson!;
    const n = L.student;
    this.takeItems(SKILLS[L.skill].needs);
    if (L.skill === 'fire') for (let i = 0; i < 28; i++) this.spark(this.front(0.8), i % 2 ? 0xff9a2a : 0xffe27a, 1);
    if (L.skill === 'spear') this.setNpcHeld(n, 'spear');
    const flavor: Record<Skill, string> = {
      fire: 'Your sparks catch, and a small flame flickers between you.',
      spear: 'You creep low and thrust. Then you hand them the spear.',
      hide: 'Fat peels away in long strips under the flint. Then you hand them a fresh hide.',
      shelter: 'You lean three poles together and throw the hide over them. Then you pull it down and hand them the poles.',
      sow: 'You break a strip of soil and press the seeds in, one by one. Then you hand them the grain.',
      grind: 'You rub the husks off, grind the grain to flour, and bake a flatbread on the hearth. Then you hand them grain of their own.',
      pottery: 'You roll coils, stack them into a pot and smooth the joins. Then you squash it flat and hand them the clay.',
    };
    this.ui.toast(`${flavor[L.skill]} <b>Now ${n.name} tries. Coach them.</b>`);
    L.stage = 'walk';
    L.spot = this.front(1.6, 0.9);
    n.task = 'practice';
    n.target = null;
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
      return `${n.name} has learned to hunt. <b>${n.name} is now a Hunter</b> and will lead hunts when food runs low.`;
    }
    if (skill === 'sow') {
      n.role = 'farmer';
      this.setNpcHeld(n, 'digstick');
      const spot = this.fieldSpot(true);
      if (spot) this.sowField(this.addField(spot.x, spot.z));
      const count = this.npcs.filter((o) => o.role === 'farmer').length;
      return `${n.name} sows a field of their own! <b>${n.name} is now a Farmer</b>${count > 1 ? ` (${count} farmers)` : ''} and will tend, harvest and resow the fields.`;
    }
    if (skill === 'grind') {
      n.role = 'baker';
      this.setNpcHeld(n, null);
      const q = M.makeQuern(this.rng);
      const x = this.world.firePos.x + 2.6, z = this.world.firePos.z + 2.2;
      q.position.set(x, heightAt(x, z), z);
      this.outdoor.add(q);
      this.grow(q);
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

  private bestow(n: Npc, skill: Skill): void {
    if (skill !== 'fire') this.takeItems(SKILLS[skill].needs);
    this.divergence += 10;
    this.dependence += 12;
    const msg = this.learn(n, skill);
    this.renderDialogue(n, `You touch ${n.name}'s brow. The knowledge pours in as a vision. They will treat it as a sacred gift, and you as its only source. ${msg}`);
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

  private updateAutoHunt(dt: number): void {
    const free = this.npcs.filter((n) => n.role === 'hunter' && n.task === 'wander');
    if (!free.length || this.hunt || this.food > 55) { this.autoHuntT = 0; return; }
    if ((this.autoHuntT += dt) < 25) return;
    this.autoHuntT = 0;
    this.startHunt(free.slice(0, 2), true);
  }

  /* ---------------------------------------------------------- farming (Epoch II) */

  grainCap(): number { return 10 + this.pots * 5; }

  private addField(x: number, z: number): Field {
    const rig = M.makeField(this.rng);
    rig.root.position.set(x, heightAt(x, z) - 0.04, z);
    rig.root.rotation.y = Math.atan2(this.world.firePos.x - x, this.world.firePos.z - z);
    this.outdoor.add(rig.root);
    this.world.soft.push({ x, z, r: 1.7 });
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
      const got = Math.min(5, this.grainCap() - this.granary);
      this.granary += got;
      this.sowField(f); // part of the harvest goes straight back in
      if (this.quiet.harvest++ % 3 === 0) {
        this.ui.toast(got < 5 ? `${n.name} brings in the harvest, but the stores are full and grain rots on the ground. <b>Pots would help.</b>` : `${n.name} harvests a field and resows it. <b>(Grain store ${this.granary}/${this.grainCap()})</b>`);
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
      if (n.task !== 'wander' || this.dialogueNpc === n || (n.farmT += dt) < 14) continue;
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

  /* ---------------------------------------------------------- time skip */

  private legacy(): { id: string; text: string; done: boolean }[] {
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
    const text = (this.epoch === 2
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
      if (this.epoch === 2) this.skipLines = this.skipLines2(wand);
      else this.skipLines = [
        [0, 'Days become seasons. Seasons become years.'],
        [3.5, wand ? `${keeper} grows grey beside the fire. You do not.` : `${keeper} grows grey. You do not. To them, that proves everything.`],
        [7, shelter ? 'Hut by hut, the camp becomes a village.' : 'Without shelter, they never stray far from the cave.'],
        [10.5, wand ? 'The whispers start. Before they turn to fear, you walk away, and return generations later as a stranger.' : 'Children are born, grow old and die, all of them kneeling to you.'],
        [14, 'There is no machine to carry you forward. You live through every one of those years.'],
        [17, 'The ice is retreating. Something new is beginning.'],
      ];
      if (this.epoch === 2) this.planTimelapse2(); else this.planTimelapse();
      this.orbit = 0;
      this.updateSkip(0);
    });
  }

  private updateSkip(dt: number): void {
    this.skipT += dt;
    const k = Math.min(1, this.skipT / SKIP_LEN);
    // Days speed up, but gently: no strobing.
    this.phase = (this.phase + dt * (0.06 + 0.3 * smoothstep(0, 0.5, k))) % 1;
    if (this.fireBuilt) { this.fireLit = true; this.fuel = 100; }
    while (this.skipEvents.length && this.skipEvents[0][0] <= this.skipT) this.skipEvents.shift()![1]();
    if (this.palisade && this.epoch === 1) {
      const p = this.palisade, n = Math.floor(p.total * smoothstep(p.from, p.from + 5, this.skipT));
      p.shafts.count = p.tips.count = n;
    }
    // Seasons roll over the fields: sown, green, gold, cut.
    this.fields.forEach((f, i) => {
      f.growth = Math.max(0, Math.min(1, 0.55 + 0.6 * Math.sin(this.skipT * 1.4 - i * 0.35)));
      M.setFieldGrowth(f.rig, f.growth);
    });
    this.updateLighting();
    this.world.update(dt);
    for (const n of this.npcs) this.updateNpc(n, dt);
    for (const d of this.deer) this.updateDeer(d, dt);
    this.updateFire(dt);
    this.updateParticles(dt);
    this.updateSettlement(dt);
    this.elapsed += dt;
    this.orbit += dt * 0.07;
    // Pull back as the village grows so the whole thing stays in frame.
    const e2 = this.epoch === 2;
    const town = e2 ? 1 : this.huts.length > 4 ? smoothstep(0.1, 0.85, k) : 0;
    const grow = e2 ? smoothstep(0.05, 0.9, k) : 0;
    const c = e2 ? this.world.firePos.clone().lerp(this.world.meadow, 0.3) : this.world.firePos, r = 17 + town * 20 + grow * 18;
    this.setFov(40);
    this.camera.position.set(c.x + Math.cos(this.orbit) * r, c.y + 9 + town * 15 + grow * 12, c.z + Math.sin(this.orbit) * r);
    this.camera.lookAt(c.x, c.y + 1, c.z);
    const era = ERAS[this.epoch], ease = e2 ? k : k * k * k;
    const year = Math.round((era.from - (era.from - era.to) * ease) / 100) * 100;
    const line = [...this.skipLines].reverse().find(([t]) => t <= this.skipT)![1];
    this.ui.setSkip(`c. ${year.toLocaleString('en-US')} BCE`, line);
    if (k >= 1 || this.input.wasPressed(' ') || this.input.wasPressed('escape')) this.finishSkip();
  }

  /** Skipping early still builds everything the timelapse would have. */
  private finishSkip(): void {
    for (const [, fn] of this.skipEvents) fn();
    this.skipEvents = [];
    if (this.palisade) this.palisade.shafts.count = this.palisade.tips.count = this.palisade.total;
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
    const living = this.deer.filter((d) => d.alive);
    if (!living.length) { if (!auto) this.ui.toast('No deer in the meadow. Wait for the herd to return.'); return; }
    const deer = living.sort((a, b) => a.pos.distanceTo(this.world.camp) - b.pos.distanceTo(this.world.camp))[0];
    this.hunt = { deer, party, resolved: false, success: false, auto };
    for (const n of party) { n.task = 'hunt'; n.target = null; }
    const names = party.map((n) => n.name).join(' and ');
    const trained = party.some((n) => n.role === 'hunter');
    this.ui.toast(auto
      ? `Food is running low. ${names} pick up their spears and head for the meadow. <b>Nobody told them to.</b>`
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
      this.yaw -= mx * CAM_SENS;
      this.pitch = Math.max(PITCH_MIN, Math.min(PITCH_MAX, this.pitch + my * CAM_SENS));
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
      if (this.canLock()) this.userFreed = true;
    });
  }

  private canLock(): boolean {
    return this.mode === 'play' && !this.talking() && !this.busy;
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
    if (document.pointerLockElement && (this.mode !== 'play' || this.talking())) { document.exitPointerLock(); return; }
    const act = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation;
    if (!this.userFreed && (act?.isActive ?? false)) this.tryLock();
  }

  /** Where the aim camera wants to be. `smooth` eases back out after being pushed in by a tree or wall. */
  private placeCamera(dt: number, smooth: boolean): void {
    this.setFov(CAM_FOV);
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
      this.interior = kind === 'cave' ? buildCave(this.paintings()) : buildHut(hut?.seed ?? 0);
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

  private unloadInterior(): void {
    if (!this.interior) return;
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

  /** A random open spot for a hut between two distances from the fire. */
  private hutSpot(minR: number, maxR: number): [number, number] | null {
    const f = this.world.firePos;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * TAU, r = minR + Math.random() * (maxR - minR);
      const x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r;
      if (Math.hypot(x - this.world.meadow.x, z - this.world.meadow.z) < 16) continue;
      if (Math.hypot(x - this.world.flintArea.x, z - this.world.flintArea.z) < 9) continue;
      if (Math.abs(heightAt(x, z) - f.y) > 1.6) continue; // stay on the valley floor, off the hills
      if (this.world.isClear(x, z, 2.4)) return [x, z];
    }
    return null;
  }

  private placeHut(x: number, z: number): void {
    const obj = M.makeHut(this.rng);
    obj.position.set(x, heightAt(x, z) - 0.05, z);
    const f = this.world.firePos, dx = f.x - x, dz = f.z - z, len = Math.hypot(dx, dz);
    obj.rotation.y = Math.atan2(dx, dz);
    this.outdoor.add(obj);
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
    this.world.block(x, z, 0.8);
    this.extraFires.push(f);
    this.grow(f.root);
  }

  private addRack(x: number, z: number): void {
    const r = M.makeRack(this.rng);
    r.position.set(x, heightAt(x, z), z);
    r.rotation.y = Math.random() * TAU;
    this.outdoor.add(r);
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

  /* ---------------------------------------------------------- deer */

  private meadowPoint(r: number): THREE.Vector3 {
    const a = Math.random() * TAU, d = Math.sqrt(Math.random()) * r;
    return new THREE.Vector3(this.world.meadow.x + Math.cos(a) * d, 0, this.world.meadow.z + Math.sin(a) * d);
  }

  private updateDeer(d: Deer, dt: number): void {
    const r = d.rig;
    if (!d.alive) {
      d.deadT += dt;
      r.body.rotation.z += (Math.PI / 2 - r.body.rotation.z) * Math.min(1, dt * 4);
      r.body.position.y += (-0.35 - r.body.position.y) * Math.min(1, dt * 4);
      if (d.deadT > 20) r.root.visible = false;
      if (d.deadT > 70) {
        d.alive = true;
        d.pos.copy(this.meadowPoint(12));
        r.body.rotation.z = 0;
        r.body.position.y = 0;
        r.root.visible = true;
      }
      r.root.position.set(d.pos.x, heightAt(d.pos.x, d.pos.z), d.pos.z);
      return;
    }
    let sp = 1.1;
    const pd = d.pos.distanceTo(this.ppos);
    if (this.mode === 'play' && pd < 6.5 && !(this.hunt && this.hunt.deer === d)) {
      d.flee = 2;
      d.fleeFrom.copy(this.ppos);
    }
    if (d.flee > 0) {
      d.flee -= dt;
      sp = 7;
      const away = d.pos.clone().sub(d.fleeFrom).setY(0).normalize();
      d.target = d.pos.clone().addScaledVector(away, 5);
      const m = d.target.clone().sub(this.world.meadow).setY(0);
      if (m.length() > 26) d.target = this.world.meadow.clone().addScaledVector(m.normalize(), 26).add(new THREE.Vector3(away.z * 6, 0, -away.x * 6));
    } else if (!d.target && (d.wait -= dt) <= 0) {
      d.target = this.meadowPoint(15);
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
        d.walkT += dt * sp * 2.2;
        moving = true;
      }
    }
    this.world.resolve(d.pos, 0.6);
    r.root.position.set(d.pos.x, heightAt(d.pos.x, d.pos.z), d.pos.z);
    r.root.rotation.y = d.face;
    const sw = moving ? Math.sin(d.walkT) * (sp > 3 ? 0.9 : 0.5) : 0;
    r.legs.forEach((l, i) => (l.rotation.x = i === 0 || i === 3 ? sw : -sw));
    const graze = moving ? -0.1 : 1.0 + Math.sin(this.elapsed * 0.7 + d.face) * 0.15;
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
    if (first && this.epoch === 2) {
      this.ui.toast('The village tears the bread and passes it hand to hand. Food that came from seeds they chose to plant. <b>Nobody here will ever need to wander after the herds again.</b>', 'big');
      setTimeout(() => this.ui.toast('Keep teaching: farmers, a baker, a potter. When you are ready, rest on the furs in the <b>cave</b> to let the years pass.'), 6500);
    } else if (first) {
      this.ui.toast('The whole tribe gathers around the fire. Cooked meat, warmth, light. Something has changed forever.', 'big');
      setTimeout(() => this.ui.toast('There is no rush to leave. Keep teaching, and when you are ready, rest on the furs in the <b>cave</b> to let the years pass.'), 6500);
    } else {
      this.ui.toast(`The tribe eats well tonight. <b>(Food +${22 * portions})</b>`);
    }
    this.feastT = 12;
    const eaters = this.npcs.filter((n) => n.task === 'wander' || n.task === 'feast');
    eaters.forEach((n, i) => {
      n.task = 'feast';
      const a = (i / eaters.length) * TAU;
      n.target = new THREE.Vector3(this.world.firePos.x + Math.cos(a) * 2.6, 0, this.world.firePos.z + Math.sin(a) * 2.6);
      this.setNpcHeld(n, this.epoch === 2 ? 'bread' : 'cooked');
    });
    if (this.fireLit) this.fuel = 100;
  }

  private progress(): number {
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
    if (this.epoch === 2) { this.endEpoch2(row, next); return; }
    this.progress1 = this.progress();
    next.disabled = false;
    next.textContent = 'Continue: Epoch II — The First Harvest';
    const YEAR_FROM = ERAS[1].from, YEAR_TO = ERAS[1].to;
    const epilogue = wand
      ? `You lived through ${(YEAR_FROM - YEAR_TO).toLocaleString('en-US')} years, never staying long enough for anyone to notice you don't age. <b>In Epoch II you walk back into the same valley as a stranger, again.</b>`
      : `You lived through ${(YEAR_FROM - YEAR_TO).toLocaleString('en-US')} years as a living legend. The story of the Fire-Giver outlived that tribe by a hundred thousand years. <b>In Epoch II, humanity already knows your name, and looks to you for answers.</b>`;
    document.getElementById('summary-body')!.innerHTML = `
      <p class="sum-lead">Habitual fire use reached in <b>c. 800,000 BCE</b>, about <b>400,000 years ahead</b> of the original timeline.</p>
      ${row('Path', wand ? 'The Wanderer' : 'The Ascendant')}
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
    next.disabled = true;
    next.textContent = 'Epoch III (coming soon)';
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
      ${row('Humanity progress (both epochs)', `${Math.round((this.progress1 + this.progress()) / 2)}`)}
      <p class="sum-epilogue">${epilogue}</p>
      <p class="sum-note">${this.divergence > 60
        ? 'History has drifted far from what you remember. Your knowledge of what comes next is becoming unreliable.'
        : 'History still mostly follows the path you remember. Your foresight remains sharp.'}</p>`;
    this.ui.show('summary');
  }

  /* ---------------------------------------------------------- Epoch II setup */

  /** From the Epoch I summary: walk back into the valley 790,000 years later. */
  nextEpoch(): void {
    if (this.epoch !== 1 || this.mode !== 'end') return;
    this.ui.hide('summary');
    this.transition(() => this.setupEpoch2());
  }

  /** Dev shortcut (?epoch=2): fake a solid Epoch I, build its village instantly, then start Epoch II. */
  skipToEpoch2(path: Path): void {
    this.start(path, true);
    const roles: Role[] = ['firekeeper', 'hunter', 'hunter', 'hideworker', 'builder', 'none'];
    this.npcs.forEach((n, i) => { n.role = roles[i]; n.knowsFire = true; });
    this.fireBuilt = this.fireLit = this.everLit = this.feasted = this.met = true;
    this.fire.logs.visible = true;
    this.world.fireCollider = { x: this.world.firePos.x, z: this.world.firePos.z, r: 0.9 };
    this.fuel = 100;
    for (let i = 0; i < 4; i++) { const p = this.hutPlot(); if (p) this.placeHut(p[0], p[1]); }
    this.skipT = 0;
    this.planTimelapse();
    for (const [, fn] of this.skipEvents) fn();
    this.skipEvents = [];
    if (this.palisade) this.palisade.shafts.count = this.palisade.tips.count = this.palisade.total;
    this.progress1 = this.progress();
    this.setupEpoch2();
  }

  private setupEpoch2(): void {
    const old = this.npcs;
    const roles: Role[] = old.map((n) => n.role).filter((r) => r !== 'none');
    const firesKnown = old.filter((n) => n.knowsFire).length;
    const cloaks = old.some((n) => n.role === 'hideworker');
    // The first tribe is long gone. Their descendants inherit the roles (one of each, two hunters at most).
    const labels = document.getElementById('labels')!;
    for (const n of old) {
      n.rig.root.removeFromParent();
      n.rig.root.traverse((o) => { if (o instanceof THREE.Mesh && !o.geometry.userData.shared) o.geometry.dispose(); });
      n.label.remove();
    }
    this.npcs = [];
    const keep: Role[] = [];
    for (const r of ['firekeeper', 'hunter', 'hunter', 'hideworker', 'builder'] as Role[]) {
      const i = roles.indexOf(r);
      if (i >= 0) { keep.push(r); roles.splice(i, 1); }
    }
    TRIBE2.forEach(([name, skin, fur, hair, beard], i) => {
      const rig = M.makeHuman({ skin, fur, hair, beard, female: !beard, scale: (beard ? 0.97 : 0.92) + (i % 3) * 0.03 });
      const a = (i / TRIBE2.length) * TAU;
      const pos = new THREE.Vector3(Math.cos(a) * 6, 0, 1 + Math.sin(a) * 5);
      this.outdoor.add(rig.root);
      const label = document.createElement('div');
      label.className = 'label';
      labels.appendChild(label);
      const n = new Npc(name, rig, pos, label);
      n.role = keep[i] ?? 'none';
      n.knowsFire = firesKnown >= 3 || n.role === 'firekeeper';
      if (n.role === 'hunter') this.setNpcHeld(n, 'spear');
      if (cloaks) this.giveCloak(n);
      this.npcs.push(n);
    });

    this.epoch = 2;
    this.mode = 'play';
    this.ui.hide('summary');
    this.ui.show('hud');
    this.day = 1;
    this.phase = 0.12;
    this.food = 45;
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
    for (const d of this.deer) d.alive = true;
    this.world.addHarvestPickups();
    for (const v of this.villagers) v.rig.root.scale.setScalar(1);
    document.getElementById('craft-help')!.textContent = 'craft digging stick / spear';
    // Arrive on the path in from the meadow, looking toward the village.
    this.ppos.set(12, 0, 22);
    this.world.resolve(this.ppos, 0.45);
    this.ppos.y = heightAt(this.ppos.x, this.ppos.z);
    this.pface = Math.atan2(this.world.firePos.x - this.ppos.x, this.world.firePos.z - this.ppos.z);
    this.pitch = 0.22;
    this.snapCamera();
    this.refreshHeld();
    this.tryLock();
    const wand = this.path === 'wanderer';
    setTimeout(() => this.ui.toast('<b>Epoch II — The First Harvest</b><br>c. 10,000 BCE. The ice has gone. The camp you knew is a village now, and nobody in it has ever seen you.', 'big'), 300);
    setTimeout(() => this.ui.toast(wand
      ? 'The herds are thinning. Wild grain grows thick at the edge of the meadow. They pick it as they pass, and never think to plant it.'
      : 'They have kept the story of the Fire-Giver for thirty thousand generations. When they see you, they drop to their knees.'), 3400);
  }

  /* ============================================================ objectives & HUD */

  private objectives(): { id: string; text: string; done: boolean }[] {
    if (this.epoch === 2) return this.objectives2();
    const i = this.inv;
    const wand = this.path === 'wanderer';
    const hunters = this.npcs.some((n) => n.role === 'hunter');
    return [
      { id: 'meet', text: 'Approach the tribe and speak with one of them', done: this.met },
      {
        id: 'gather',
        text: this.fireBuilt ? 'Gather materials for a fire' : `Gather materials: sticks ${Math.min(i.stick, 3)}/3 · dry grass ${Math.min(i.grass, 1)}/1 (meadow, SE)${wand ? ` · flint ${Math.min(i.flint, 1)}/1 (rocks, W)` : ''}`,
        done: this.fireBuilt || (i.stick >= 3 && i.grass >= 1 && (!wand || i.flint >= 1)),
      },
      { id: 'build', text: 'Build a fire pit in the stone circle at camp', done: this.fireBuilt },
      { id: 'light', text: wand ? 'Strike flint at the pit to make the first fire' : 'Call down fire upon the pit', done: this.everLit },
      { id: 'teach', text: wand ? `Teach a tribe member to make fire (Trust ${TRUST_FIRE})` : 'Pass the secret of fire to a tribe member', done: this.npcs.some((n) => n.role === 'firekeeper') },
      { id: 'spear', text: 'Craft a spear: press C with 1 stick + 1 flint', done: i.spear > 0 || hunters },
      { id: 'hunter', text: wand ? `Teach someone to hunt with the spear (Trust ${TRUST_HUNT})` : 'Teach someone to hunt with the spear', done: hunters },
      { id: 'hunt', text: 'Send out a hunting party (press H) and wait for their return', done: this.meatDelivered },
      { id: 'cook', text: 'Cook the meat over the fire', done: this.cooked },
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

  private lessonObjective(): string | null {
    const L = this.lesson;
    if (!L) return null;
    const def = SKILLS[L.skill], n = L.student.name;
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
    this.ui.setClock(ERAS[this.epoch].title, ERAS[this.epoch].year, this.day, this.isNight());
    const wand = this.path === 'wanderer';
    this.ui.setStats([
      wand
        ? { label: 'Trust', value: this.trust, color: '#e0b04a', hint: 'How much the tribe trusts you. Needed to teach.' }
        : { label: 'Dependence', value: this.dependence, color: '#c06cff', hint: 'How much the tribe relies on you instead of themselves.' },
      { label: 'Divergence', value: this.divergence, color: '#5ff3ff', hint: 'How far history has drifted from what you remember.' },
      { label: 'Progress', value: this.progress(), color: '#7ad36b', hint: 'How far humanity has advanced this epoch.' },
      ...(this.met ? [{ label: this.food < 15 ? 'Food (hungry!)' : 'Food', value: this.food, color: '#d9a35b', hint: 'Tribe food stores. Hunt and cook to fill them; trained hunters hunt on their own when it runs low.' }] : []),
      ...(this.fireBuilt ? [{ label: this.fireLit ? 'Fire' : 'Fire (out)', value: this.fuel, color: '#ff8a3d', hint: 'Fuel left in the fire.' }] : []),
      ...(this.epoch === 2 && this.npcs.some((n) => n.role === 'farmer') ? [{
        label: 'Grain store', value: (this.granary / this.grainCap()) * 100, display: `${this.granary}/${this.grainCap()}`, color: '#e2bd55',
        hint: 'Grain the farmers have stored. The baker turns it into bread; pots raise the limit.',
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
    ]);
  }

  /* ============================================================ particles */

  private spark(at: THREE.Vector3, color: number, kind: 0 | 1 | 2 | 3): void {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.07), new THREE.MeshBasicMaterial({ color, transparent: true }));
    m.position.copy(at).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0.4 + (kind === 3 ? 6 : 0), (Math.random() - 0.5) * 0.6));
    const v = kind === 0
      ? new THREE.Vector3((Math.random() - 0.5) * 0.5, 1.5 + Math.random() * 1.5, (Math.random() - 0.5) * 0.5)
      : kind === 3
        ? new THREE.Vector3((Math.random() - 0.5) * 1, -9 - Math.random() * 4, (Math.random() - 0.5) * 1)
        : new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4);
    const life = kind === 0 ? 1.2 + Math.random() : 0.6 + Math.random() * 0.5;
    this.scene.add(m);
    this.particles.push({ m, v, life, max: life });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.m);
        p.m.geometry.dispose();
        (p.m.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.m.position.addScaledVector(p.v, dt);
      p.v.y -= dt * 1.5;
      (p.m.material as THREE.MeshBasicMaterial).opacity = p.life / p.max;
    }
  }
}
