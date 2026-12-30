import { animateFace, likeness, newFace, type FaceRig, type FaceState, type Mood } from './face';
import * as THREE from 'three';
import { leafMap, leafy, setLeafPicture } from './foliage';
import { surface, BODY_PARTS, SKINS, type Kind } from './surface';
import { Body, skinMaps } from './bodies';
import { loadKit } from './citykit';
import { air } from './air';
import { here } from './place';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture } from './canvas-texture';

const cache = new Map<string, THREE.MeshLambertMaterial>();
/** Materials shared across the whole game. Unloading an interior must never dispose these. */
export const sharedMats = new Set<THREE.Material>();
export function mat(color: number): THREE.MeshLambertMaterial {
  const key = String(color);
  let m = cache.get(key);
  if (!m) {
    m = surface(new THREE.MeshLambertMaterial({ color, flatShading: true }), 'scenery', true);
    cache.set(key, m);
    sharedMats.add(m);
  }
  return m;
}

export function mesh(geo: THREE.BufferGeometry, color: number, shadow = true): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat(color));
  m.castShadow = shadow;
  m.receiveShadow = true;
  return m;
}

function glow(geo: THREE.BufferGeometry, color: number, opacity = 1): THREE.Mesh {
  return new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 }),
  );
}

/* ---------------------------------------------------------------- humans */

export interface HumanRig {
  root: THREE.Group;
  /** Inside root: animateHuman moves it for the gait's rise and fall and to kneel, so callers can keep setting root. */
  body: THREE.Group;
  /** Hip pivots. L and R are the character's own left (+X, facing +Z) and right (-X) throughout. */
  legL: THREE.Group;
  legR: THREE.Group;
  /** Shoulder pivots. z: positive swings an arm toward +X (the right arm in across the body, the left arm out). */
  armL: THREE.Group;
  armR: THREE.Group;
  /** Held-item mount, in the right hand. */
  hand: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  /** Ankles: positive x points the toes down. */
  footL: THREE.Group;
  footR: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  seed: number;
  cloak?: THREE.Mesh;
  hair?: THREE.Mesh;
  /** At the left fist: a shield hangs here, kept upright whatever the arm does (see animateHuman). */
  shield: THREE.Group;
  /** Centred in the skull. */
  helm: THREE.Group;
  /** Jaw, lids, eyes, brows, mouth and fingers, and what they are doing (face.ts). animateHuman moves them. */
  face: FaceRig;
  mien: FaceState;
}

/** Low-poly cylinder; `sides` kept small so flat shading reads as facets. */
export function cyl(rt: number, rb: number, h: number, sides = 6, open = false): THREE.CylinderGeometry {
  return new THREE.CylinderGeometry(rt, rb, h, sides, 1, open);
}

/** Deterministic lumpiness keyed on position so shared vertices move together (no cracks). */
export function lumpy(geo: THREE.BufferGeometry, amt: number, seed = 1): THREE.BufferGeometry {
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const h = (k: number) => { const v = Math.sin(x * 127.1 * k + y * 311.7 + z * 74.7 * k + seed) * 43758.5453; return (v - Math.floor(v)) * 2 - 1; };
    p.setXYZ(i, x + h(1) * amt, y + h(2) * amt, z + h(3) * amt);
  }
  geo.computeVertexNormals();
  return geo;
}

const coatMats = new Map<number, THREE.MeshLambertMaterial>();
export function coatMat(color: number): THREE.MeshLambertMaterial {
  let m = coatMats.get(color);
  if (!m) { m = surface(new THREE.MeshLambertMaterial({ color, flatShading: true, side: THREE.DoubleSide }), 'hide', true); coatMats.set(color, m); sharedMats.add(m); }
  return m;
}

let humanSeed = 0;

/* GLB characters built in Blender by art/build_models.py. Bones are driven through "proxy" pivots
 * (plain Groups whose rotation means the same thing it did on the old procedural rig: rotation about
 * the character's own axes at the joint), so all animation code keeps poking legL/kneeR/armR/head. */

const PROTOS = ['traveler', 'traveler_hide', 'tribe_m', 'tribe_f', 'deer_stag', 'deer_doe', 'wolf', 'sabrecat', 'mammoth', 'ox', 'goat', 'dog'] as const;
/** The same people in the clothes of 430 BCE (art/build_clothes.py): made at load from the ones above, see `reclothe`. */
const DRESSED = { tribe_m5: ['tribe_m', 'clothes_m'], tribe_f5: ['tribe_f', 'clothes_f'], traveler_hide5: ['traveler_hide', 'clothes_you'] } as const;
/** Loaded the first time he is placed, not at startup (3 MB for a man who is in few scenes): see `loadSovereign`. */
const LAZY = { sovereign5: ['sovereign', 'clothes_m'] } as const;
type ProtoName = (typeof PROTOS)[number] | keyof typeof DRESSED | 'sovereign' | keyof typeof LAZY;
const protos = new Map<ProtoName, THREE.Object3D>();

interface Loader { parseAsync(data: ArrayBuffer, path: string): Promise<{ scene: THREE.Group }> }

let loaderOf: Loader | null = null, fileOf: ((name: string) => Promise<ArrayBuffer>) | null = null;
let sovereignLoad: Promise<void> | null = null;

/** Unpack one body model and share its geometry and skin. */
async function loadProto(loader: Loader, file: (name: string) => Promise<ArrayBuffer>, n: ProtoName): Promise<void> {
  const g = await loader.parseAsync(await file(`${n}.glb`), '');
  g.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.SkinnedMesh;
      m.geometry.userData.shared = true;
      m.userData.matName = (m.material as THREE.Material).name;
      // The one thing with a picture on it: skin (art/makehuman). Everybody made from this model shares it.
      const map = (m.material as THREE.MeshStandardMaterial).map;
      if (map && !skinMaps.has(n)) { map.anisotropy = 4; skinMaps.set(n, map); }
    }
  });
  protos.set(n, g.scene);
}

/* ---------------------------------------------------------------- Sovereign's mech (art/build_sovereign.py) */

/** The mech's clips, as art/build_sovereign.py names them. */
export const MECH_CLIPS = ['stand', 'walk', 'turn', 'reach', 'stagger'] as const;
export type MechClip = (typeof MECH_CLIPS)[number];
interface MechProto { scene: THREE.Object3D; clips: THREE.AnimationClip[] }
let mechProto: MechProto | null = null, mechLoad: Promise<void> | null = null;

/** True once sovereign-mech.glb is unpacked: `makeSovereignMech` needs this. */
export function sovereignMechLoaded(): boolean { return !!mechProto; }

/** Fetch and unpack the mech, the first time only. Like `loadSovereign`, never at startup: it shows for a moment in a few scenes. */
export function loadSovereignMech(): Promise<void> {
  if (mechProto) return Promise.resolve();
  if (!mechLoad) {
    const loader = loaderOf, file = fileOf;
    if (!loader || !file) return Promise.reject(new Error('models not loaded yet'));
    mechLoad = (async () => {
      const g = (await loader.parseAsync(await file('sovereign-mech.glb'), '')) as { scene: THREE.Group; animations: THREE.AnimationClip[] };
      g.scene.traverse((o) => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isMesh) return;
        m.geometry.userData.shared = true;
        const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((x) => mechMat(x.name));
        m.material = mats.length === 1 ? mats[0] : mats;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false; // its bounds are the rest pose; a reach goes outside them
      });
      mechProto = { scene: g.scene, clips: g.animations };
    })().catch((e) => { mechLoad = null; throw e; });
  }
  return mechLoad;
}

/** Steel and the man inside take the light like everything else (paint and AO are in the vertex colours); `glow` is unlit,
 * the same cold line as the seam at the human form's neck. */
function mechMat(name: string): THREE.Material {
  if (name === 'glow') return charMat('glow', BASE.glow);
  const key = 'mech:' + name;
  let m = charMats.get(key);
  if (!m) {
    m = surface(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: name !== 'mechflesh' }), name === 'mechflesh' ? 'skin' : 'scenery', true);
    charMats.set(key, m);
    sharedMats.add(m);
  }
  return m;
}

export interface MechRig {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: Record<MechClip, THREE.AnimationAction>;
}

/** A new mech, standing. Call `loadSovereignMech` first. */
export function makeSovereignMech(): MechRig {
  if (!mechProto) throw new Error('sovereign-mech.glb not loaded');
  const root = cloneSkinned(mechProto.scene);
  root.name = 'sovereignMech';
  const mixer = new THREE.AnimationMixer(root);
  const actions = {} as Record<MechClip, THREE.AnimationAction>;
  for (const n of MECH_CLIPS) {
    const clip = mechProto.clips.find((c) => c.name === n);
    if (!clip) throw new Error(`sovereign-mech.glb has no clip ${n}`);
    const a = mixer.clipAction(clip);
    if (n !== 'stand' && n !== 'walk') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    actions[n] = a;
  }
  actions.stand.play();
  return { root, mixer, actions };
}

/** True once Sovereign's two models (plain and woven) are unpacked: `makeHuman({ sovereign: true })` needs this. */
export function sovereignLoaded(): boolean { return protos.has('sovereign') && protos.has('sovereign5'); }

/** Fetch and unpack Sovereign's models, the first time only (a second call waits for the same load). */
export function loadSovereign(): Promise<void> {
  if (sovereignLoaded()) return Promise.resolve();
  if (!sovereignLoad) {
    const loader = loaderOf, file = fileOf;
    if (!loader || !file) return Promise.reject(new Error('models not loaded yet'));
    sovereignLoad = (async () => {
      await loadProto(loader, file, 'sovereign');
      for (const [name, [body, clothes]] of Object.entries(LAZY)) reclothe(name as ProtoName, body, (await loader.parseAsync(await file(`${clothes}.glb`), '')).scene);
    })().catch((e) => { sovereignLoad = null; throw e; });
  }
  return sovereignLoad;
}

/** Not seen before Epoch II: a new player's first load leaves them for later (`loadCharacters`, `laterModels`). */
const LATER_PROTOS: readonly ProtoName[] = ['ox', 'goat', 'dog'];
const LATER_PROPS = ['epoch4.glb', 'epoch5.glb', 'harness.glb'];
/** The model files a new player's first load leaves for later, for the loading bar (loading.ts). */
export const LATER_FILES = [...LATER_PROTOS.map((n) => `${n}.glb`), ...LATER_PROPS, ...new Set(Object.values(DRESSED).map(([, c]) => `${c}.glb`))];
let laterLoad: Promise<void> | null = null, laterDone = false;

/**
 * Unpack the models from their files (`file` gives the bytes: see loading.ts). Must finish before the Game is constructed.
 * With `firstOnly`, only what Epoch I needs: the rest is for `laterModels`, which anything going past Epoch I waits for.
 */
export async function loadCharacters(file: (name: string) => Promise<ArrayBuffer>, firstOnly = false): Promise<void> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/examples/jsm/libs/meshopt_decoder.module.js');
  const loader: Loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  // props.glb: nature (art/build_props.py); structures.glb: buildings and the intro's machines (art/build_structures.py);
  // birds.glb: art/build_birds.py. Later: harness.glb, the yoke and the cart that moves (art/build_beasts.py);
  // epoch4.glb: the bloomery, the raiders' ships, arms and armour (art/build_epoch4.py); epoch5.glb: the White City (art/build_epoch5.py).
  const props = Promise.all(['props.glb', 'structures.glb', 'birds.glb'].map(async (f) => loadProps(loader, await file(f))));
  // city.glb: the parts of 2879's streets (art/build_city.py), in the intro.
  const city = file('city.glb').then(async (d) => loadKit((await loader.parseAsync(d, '')).scene));
  loaderOf = loader;
  fileOf = file;
  await Promise.all(PROTOS.filter((n) => !LATER_PROTOS.includes(n)).map((n) => loadProto(loader, file, n)));
  await props;
  await city;
  linkLo();
  if (!firstOnly) await laterModels();
}

/** Everything `loadCharacters` left out: started at most once, and done at once if it was all loaded already. */
export function laterModels(): Promise<void> {
  if (laterDone) return Promise.resolve();
  if (!laterLoad) {
    const loader = loaderOf, file = fileOf;
    if (!loader || !file) return Promise.reject(new Error('models not loaded yet'));
    laterLoad = (async () => {
      await Promise.all([
        ...LATER_PROTOS.map((n) => loadProto(loader, file, n)),
        ...LATER_PROPS.map(async (f) => loadProps(loader, await file(f))),
        ...Object.entries(DRESSED).map(async ([name, [body, clothes]]) => {
          reclothe(name as ProtoName, body, (await loader.parseAsync(await file(`${clothes}.glb`), '')).scene);
        }),
      ]);
      linkLo();
      laterDone = true;
    })().catch((e) => { laterLoad = null; throw e; });
  }
  return laterLoad;
}

/** True once everything past Epoch I is unpacked too. */
export function laterLoaded(): boolean { return laterDone; }

function linkLo(): void {
  // Each full prop knows its light version (`pine0_hi` -> `pine0_lo`, `house0` -> `house0_lo`) for far tiles (statics.ts).
  for (const [name, geo] of propGeos) {
    if (name.includes('_lo')) continue;
    const lo = propGeos.get(name.includes('_hi') ? name.replace('_hi', '_lo') : name + '_lo');
    if (lo) geo.userData.lo = lo;
  }
}

/* ---------------------------------------------------------------- props (art/build_props.py) */

/**
 * Props built in Blender (see the two scripts named in loadCharacters), as named meshes, e.g. `pine0_hi`, `broad2_lo`, `rock1_hi`, `bush0_hi`, `grass1_lo`,
 * `reed_lo`, `sticks0_hi`, `flake0`, `crystal0`. `_hi` for single props in the valley, `_lo` for the wilds.
 * Geometry is cleaned to position / normal / colour (float RGB, AO and paint baked in) / index, and shared.
 */
const propGeos = new Map<string, THREE.BufferGeometry>();

async function loadProps(loader: Loader, data: ArrayBuffer): Promise<void> {
  const g = await loader.parseAsync(data, '');
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const src = m.geometry;
    const geo = new THREE.BufferGeometry();
    // Leaves are cut out of a picture (foliage.ts): they keep their place in it.
    if (m.name.endsWith('_leaf')) {
      geo.setAttribute('uv', src.attributes.uv.clone());
      const map = (m.material as THREE.MeshStandardMaterial).map;
      if (map && leafMap.image.width === 1) setLeafPicture(map.image as ImageBitmap);
    }
    geo.setAttribute('position', src.attributes.position.clone());
    geo.setAttribute('normal', src.attributes.normal.clone());
    const c = src.attributes.color as THREE.BufferAttribute | undefined;
    const n = src.attributes.position.count, col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      col[i * 3] = c ? c.getX(i) : 1; col[i * 3 + 1] = c ? c.getY(i) : 1; col[i * 3 + 2] = c ? c.getZ(i) : 1;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    if (src.index) geo.setIndex(src.index.clone());
    geo.applyMatrix4(m.matrixWorld);
    // Rocks and shards are used as centred blobs (cave arches, fire rings), like the shapes they replace.
    if (/^rock/.test(m.name)) { geo.computeBoundingBox(); const b = geo.boundingBox!; geo.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2); }
    geo.computeBoundingSphere();
    geo.userData.shared = true;
    propGeos.set(m.name, geo);
  });
}

/** A prop's geometry by name (see loadProps). Shared: clone before changing it. */
export function propGeo(name: string): THREE.BufferGeometry {
  const g = propGeos.get(name);
  if (!g) throw new Error('missing prop ' + name);
  return g;
}

const propMats = new Map<string, THREE.MeshLambertMaterial>();
/** Vertex-coloured material for props; `tint` multiplies the baked colours. */
export function propMat(tint: number | THREE.Color = 0xffffff, doubleSide = false, kind: Kind = 'scenery'): THREE.MeshLambertMaterial {
  const c = new THREE.Color(tint);
  const key = `${c.r.toFixed(3)},${c.g.toFixed(3)},${c.b.toFixed(3)}` + (doubleSide ? 'd' : '') + kind;
  let m = propMats.get(key);
  if (!m) {
    m = surface(new THREE.MeshLambertMaterial({ color: c, vertexColors: true, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide }), kind, kind !== 'leaves');
    if (kind === 'leaves') leafy(m);
    propMats.set(key, m);
    sharedMats.add(m);
  }
  return m;
}

export function prop(name: string, tint: number | THREE.Color = 0xffffff, doubleSide = false, kind: Kind = 'scenery'): THREE.Mesh {
  const leaf = name.endsWith('_leaf');
  const m = new THREE.Mesh(propGeo(name), propMat(tint, doubleSide || leaf, leaf ? 'leaves' : kind));
  m.userData.prop = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** A few near-white multipliers so copies of the same prop don't all match. */
const VARY = [0xffffff, 0xeef2e4, 0xf6f0dc, 0xe2eae0, 0xfff6e8];

/** Colours for parts that are not tinted per character. */
const BASE: Record<string, number> = {
  coat: 0x4a5e7c, pants: 0x363f52, boot: 0x24262d, pack: 0x2a3242, glow: 0x5ff3ff,
  eye: 0xffffff, deer: 0xffffff, deyes: 0xffffff, antler: 0xffffff, wolf: 0xffffff, cat: 0xffffff, fang: 0xffffff, peye: 0xffffff,
  mammoth: 0xffffff, ox: 0xffffff, goat: 0xffffff, dog: 0xffffff, horn: 0xffffff, tusk: 0xffffff, skin: 0xb07a52, hair: 0x2a1e16, fur: 0x6e4a2e, cloak: 0x8a6a48,
};
const charMats = new Map<string, THREE.Material>();
/** Shared smooth-shaded materials; vertex colours carry the baked AO and paint, `color` tints. */
function charMat(name: string, tint: THREE.Color | number): THREE.Material {
  const c = typeof tint === 'number' ? new THREE.Color(tint) : tint;
  const key = name + ':' + c.getHexString();
  let m = charMats.get(key);
  if (!m) {
    if (name === 'glow') m = new THREE.MeshBasicMaterial({ color: c });
    // A predator's eyes are unlit, so they catch the eye in the dark (their colour is painted in).
    else if (name === 'peye') m = new THREE.MeshBasicMaterial({ color: c, vertexColors: true });
    else {
      const shell = name === 'hair' || name === 'fur' || name === 'cloak' || name === 'coat' || name === 'pants' || name === 'boot';
      m = new THREE.MeshLambertMaterial({ color: c, vertexColors: true, side: shell ? THREE.DoubleSide : THREE.FrontSide });
      surface(m, SKINS[name] ?? 'plain', true);
      // Thin shells would self-shadow in bands if both faces cast; only their inner faces cast.
      m.shadowSide = THREE.BackSide;
    }
    charMats.set(key, m);
    sharedMats.add(m);
  }
  return m;
}

/* ---------------------------------------------------------------- character distance versions */

interface LodPair { hi: THREE.Mesh; lo: THREE.Mesh }
interface LodRig { root: THREE.Object3D; pairs: LodPair[]; far: boolean; /** People: the one mesh they are drawn as (bodies.ts), and the parts it is welded from. */ body?: Body; parts: THREE.Mesh[]; model: string; stale: boolean; /** Metres from the camera. */ d: number }
const lodRigs = new Set<LodRig>();
/** Characters further than this from the camera draw their `_lo` parts (with a little hysteresis). */
const LOD_FAR = 15, LOD_NEAR = 13;
/** How many people at once get their full version. */
const FULL_PEOPLE = 6;
const shownAll = (o: THREE.Object3D | null): boolean => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
/** Parts that have been welded into a whole sit on this layer, which no camera draws. */
const WELDED = 7;

const under = (o: THREE.Object3D | null, scene: THREE.Object3D): boolean => { for (; o; o = o.parent) if (o === scene) return true; return false; };

/** Forget every character under `scene`: it is being thrown away (a new land), and they would otherwise be updated forever. */
export function forgetLods(scene: THREE.Object3D): void {
  for (const r of lodRigs) if (under(r.root, scene)) lodRigs.delete(r);
}

/** Weld a person into one mesh again, after what they wear has changed. */
function weldRig(r: LodRig): void {
  r.stale = false;
  r.body!.dress(r.model, r.parts.filter((m) => !m.userData.off).map((m) => ({
    hi: m as THREE.SkinnedMesh, lo: (m.userData.lo ?? m) as THREE.SkinnedMesh, name: m.userData.matName as string, tint: (m.material as THREE.MeshLambertMaterial).color,
  })));
  for (const m of r.parts) { m.layers.set(WELDED); (m.userData.lo as THREE.Mesh | undefined)?.layers.set(WELDED); }
}

/** Weld the people under `scene`, one at a time, before it is ever drawn (Game.prepare). */
export function* weldAhead(scene: THREE.Object3D): Generator<void> {
  for (const r of [...lodRigs]) if (r.body && r.stale && under(r.root, scene)) { weldRig(r); yield; }
}

/**
 * Swap the characters under `scene` between their full and light parts by distance, and weld people into one mesh. Call once a
 * frame before rendering. (Another land's people may be waiting their turn out of sight: they are not in this crowd.)
 */
export function updateLods(cam: THREE.Vector3, scene: THREE.Object3D): void {
  // In a crowd only the nearest few people are drawn in full: past those, the ones in front hide the rest anyway.
  const near: number[] = [];
  const mine = [...lodRigs].filter((r) => under(r.root, scene));
  for (const r of mine) {
    const e = r.root.matrixWorld.elements;
    r.d = Math.hypot(e[12] - cam.x, e[13] - cam.y, e[14] - cam.z);
    if (r.body && r.d < LOD_FAR && shownAll(r.root)) near.push(r.d);
  }
  const crowd = near.length > FULL_PEOPLE ? near.sort((a, b) => a - b)[FULL_PEOPLE - 1] : Infinity;
  for (const r of mine) {
    const d = r.d, far = (r.far ? d > LOD_NEAR : d > LOD_FAR) || (!!r.body && d > crowd + (r.far ? 0 : 0.6));
    if (r.body && r.stale) weldRig(r);
    if (far === r.far) continue;
    r.far = far;
    if (r.body) r.body.far = far;
    for (const p of r.pairs) { p.hi.userData.far = far; showPart(p.hi, !p.hi.userData.off); }
  }
}

/** Show or hide a character part (beard, cloak, pack...), whichever distance version is drawn. */
function showPart(m: THREE.Mesh, on: boolean): void {
  const r = m.userData.rig as LodRig | undefined;
  if (r && (on === !!m.userData.off || m.material !== m.userData.wore)) { r.stale = true; m.userData.wore = m.material; }
  m.userData.off = !on;
  const lo = m.userData.lo as THREE.Mesh | undefined;
  const far = !!m.userData.far && !!lo;
  m.visible = on && !far;
  if (lo) { lo.visible = on && far; lo.material = m.material; }
}

interface Drive { proxy: THREE.Object3D; bone: THREE.Bone; rest: THREE.Quaternion; w: THREE.Quaternion; wi: THREE.Quaternion; scale: boolean; /** Too small to see from far off. */ fine: boolean }
const _q = new THREE.Quaternion();

/** Clone a prototype under a fresh root, with proxies wired to its bones. */
function instance(name: ProtoName, tints: Record<string, number>, map: Record<string, string>, scaleBones: string[] = [], fine: string[] = []) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const model = cloneSkinned(protos.get(name)!);
  body.add(model);
  const meshes: Record<string, THREE.Mesh> = {};
  const los: Record<string, THREE.Mesh> = {};
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mn = m.userData.matName as string;
    m.material = charMat(mn, tints[mn] ?? BASE[mn] ?? 0xffffff);
    m.castShadow = true;
    m.receiveShadow = true;
    if (m.name.endsWith('_lo')) los[m.name.slice(0, -3)] = m;
    else meshes[m.name] = m;
  });
  // Distance versions (art/build_models.py add_lods): `body_lo` stands in for `body` far from the camera.
  const pairs: LodPair[] = [];
  for (const [n, lo] of Object.entries(los)) {
    const hi = meshes[n];
    if (!hi) { lo.visible = false; continue; }
    hi.userData.lo = lo;
    lo.visible = false;
    pairs.push({ hi, lo });
  }
  let mine: LodRig | undefined;
  if (pairs.length) {
    const person = name.startsWith('traveler') || name.startsWith('tribe_') || name.startsWith('sovereign');
    // Lit trim and screens are not a surface like the rest, and stay meshes of their own.
    const parts = person ? Object.values(meshes).filter((m) => BODY_PARTS.includes(m.userData.matName)) : [];
    const rig: LodRig = { root, pairs, far: false, parts, model: name, stale: true, d: 0, body: person ? new Body(sharedMats) : undefined };
    for (const m of parts) m.userData.rig = rig;
    lodRigs.add(rig);
    mine = rig;
  }
  model.updateMatrixWorld(true);
  const drives: Drive[] = [];
  const bones: Record<string, THREE.Bone> = {};
  const proxies: Record<string, THREE.Group> = {};
  for (const [key, boneName] of Object.entries(map)) {
    const bone = model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(boneName)) as THREE.Bone;
    if (!bone) throw new Error('missing bone ' + boneName);
    const w = bone.getWorldQuaternion(new THREE.Quaternion());
    const proxy = new THREE.Group();
    drives.push({ proxy, bone, rest: bone.quaternion.clone(), w, wi: w.clone().invert(), scale: scaleBones.includes(key), fine: fine.includes(key) });
    bones[key] = bone;
    proxies[key] = proxy;
  }
  const sync = () => {
    for (const d of drives) {
      if (d.fine && mine?.far) continue;
      _q.copy(d.wi).multiply(d.proxy.quaternion).multiply(d.w);
      d.bone.quaternion.copy(d.rest).multiply(_q);
      if (d.scale) d.bone.scale.copy(d.proxy.scale);
    }
  };
  // Bones follow their proxies right before the scene computes world matrices each frame.
  const base = root.updateMatrixWorld.bind(root);
  root.updateMatrixWorld = (force?: boolean) => { sync(); base(force); };
  /** A group on `bone` whose axes line up with the character's at rest (for held items). */
  const mount = (key: string, offset: THREE.Vector3) => {
    const d = drives.find((x) => x.bone === bones[key])!;
    const g = new THREE.Group();
    g.quaternion.copy(d.wi);
    g.position.copy(offset).applyQuaternion(d.wi);
    bones[key].add(g);
    return g;
  };
  return { root, body, meshes, proxies, mount, lod: mine };
}

/** The hides off and woven clothes on: `body`'s model with the parts in `clothes` hung on its own bones. */
function reclothe(name: ProtoName, body: ProtoName, clothes: THREE.Object3D): void {
  const model = cloneSkinned(protos.get(body)!);
  const off: THREE.Object3D[] = [];
  let like: THREE.SkinnedMesh | undefined;
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isMesh) return;
    if (['wrap', 'belt', 'footwraps', 'cloak'].includes(m.name.replace(/_lo$/, ''))) off.push(m);
    else if (m.isSkinnedMesh && m.name === 'body') like = m;
  });
  if (!like) throw new Error(`${body}: no body to dress`);
  for (const o of off) o.removeFromParent();
  const at = new Map(like.skeleton.bones.map((b, i) => [b.name, i]));
  const parts: THREE.SkinnedMesh[] = [];
  clothes.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh); });
  for (const p of parts) {
    // The same bones, but each file counts them in its own order.
    const from = p.geometry.attributes.skinIndex, to = new Uint16Array(from.count * 4), order = p.skeleton.bones.map((b) => at.get(b.name) ?? 0);
    for (let i = 0; i < to.length; i++) to[i] = order[from.getComponent(i >> 2, i & 3)];
    p.geometry.setAttribute('skinIndex', new THREE.BufferAttribute(to, 4));
    p.geometry.userData.shared = true;
    const m = new THREE.SkinnedMesh(p.geometry, p.material);
    m.name = p.name;
    m.userData.matName = (p.material as THREE.Material).name;
    m.bind(like.skeleton, like.bindMatrix);
    like.parent!.add(m);
  }
  const map = skinMaps.get(body);
  if (map) skinMaps.set(name, map);
  protos.set(name, model);
}

/** SkeletonUtils.clone, inlined so loading stays a single dynamic import. */
function cloneSkinned(source: THREE.Object3D): THREE.Object3D {
  const srcLookup = new Map<THREE.Object3D, THREE.Object3D>();
  const cloneLookup = new Map<THREE.Object3D, THREE.Object3D>();
  const clone = source.clone();
  const walk = (a: THREE.Object3D, b: THREE.Object3D) => {
    srcLookup.set(b, a);
    cloneLookup.set(a, b);
    for (let i = 0; i < a.children.length; i++) walk(a.children[i], b.children[i]);
  };
  walk(source, clone);
  clone.traverse((node) => {
    const sm = node as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh) return;
    const src = srcLookup.get(sm) as THREE.SkinnedMesh;
    sm.skeleton = src.skeleton.clone();
    sm.bindMatrix.copy(src.bindMatrix);
    sm.skeleton.bones = src.skeleton.bones.map((b) => cloneLookup.get(b) as THREE.Bone);
    sm.bind(sm.skeleton, sm.bindMatrix);
  });
  return clone;
}

/**
 * `coat`, `pants`, `glow` re-dress the traveler model (the intro's soldiers, technicians and civilians);
 * `pack: false` takes its pack off; `helmet` puts a helmet of that colour on.
 */
export function makeHuman(o: {
  skin: number; fur: number; hair: number; traveler?: boolean; /** The traveler in hides instead of the coat. */ hides?: boolean; beard?: boolean; female?: boolean; scale?: number;
  coat?: number; pants?: number; glow?: number; pack?: boolean; helmet?: number;
  /** Sovereign's human form (art/build_people.py `sovereign`): always the same face, whatever the order people are made in. */
  sovereign?: boolean;
}): HumanRig {
  const seed = o.sovereign ? 2879 : ++humanSeed * 1.37;
  const woven = here.id === 'aegean' && (!o.traveler || !!o.hides);
  const name: ProtoName = o.sovereign ? (woven ? 'sovereign5' : 'sovereign')
    : o.traveler ? (o.hides ? (woven ? 'traveler_hide5' : 'traveler_hide') : 'traveler') : `${o.female ? 'tribe_f' : 'tribe_m'}${woven ? '5' : ''}`;
  // The rig's L and R are the character's own left and right. The models' bone suffixes are not: characters face +Z, so
  // their right side is -X, which art/build_models.py calls `.L`. Arms and legs swap together, so every gait still
  // swings each arm against the leg on its own side.
  const map = {
    legL: 'thigh.R', legR: 'thigh.L', kneeL: 'shin.R', kneeR: 'shin.L', footL: 'foot.R', footR: 'foot.L',
    armL: 'upperarm.R', armR: 'upperarm.L', elbowL: 'forearm.R', elbowR: 'forearm.L',
    chest: 'spine', head: 'head', hand: 'hand.L',
    jaw: 'jaw', nose: 'nose', lidL: 'lid.R', lidR: 'lid.L', eyeL: 'eye.R', eyeR: 'eye.L', browL: 'brow.R', browR: 'brow.L',
    cornerL: 'corner.R', cornerR: 'corner.L', fingersL: 'fingers.R', fingersR: 'fingers.L', tipsL: 'tips.R', tipsR: 'tips.L',
  };
  const tints: Record<string, number> = { skin: o.skin, hair: o.hair, fur: o.fur || 0x6e4a2e };
  if (woven) { tints.coat = HIDES.includes(o.fur) ? 0xd6c8a4 : o.fur; tints.boot = 0x7a5232; tints.pants = MANTLES[(o.fur + o.skin * 3 + (o.beard ? 1 : 0)) % MANTLES.length]; }
  if (o.coat !== undefined) tints.coat = o.coat;
  if (o.pants !== undefined) tints.pants = o.pants;
  if (o.glow !== undefined) tints.glow = o.glow;
  if (o.sovereign) { tints.seam = 0x2a2d31; tints.glow = tints.glow ?? 0x55636b; }
  const inst = instance(name, tints, map, ['chest', 'jaw', 'nose', 'browL', 'browR'], FINE);
  if (o.pack === false) for (const n of ['pack', 'packglow', 'roll']) if (inst.meshes[n]) showPart(inst.meshes[n], false);
  if (o.helmet !== undefined) {
    const h = inst.mount('head', new THREE.Vector3(0, 0.13, -0.01));
    const shell = mesh(new THREE.SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55), o.helmet);
    shell.scale.set(1.05, 0.85, 1.15);
    h.add(shell);
  }
  if (inst.meshes.beard) showPart(inst.meshes.beard, !!o.beard);
  const cloak = inst.meshes.cloak ?? inst.meshes.mantle;
  if (cloak) showPart(cloak, false);
  const P = inst.proxies;
  // Held items sit on a grip inside the hand mount, so actions can turn a spear's point forward or a digging stick down.
  const hand = new THREE.Group();
  inst.mount('hand', new THREE.Vector3(0.026, -0.09, 0.03)).add(hand);
  const shield = new THREE.Group();
  inst.mount('elbowL', new THREE.Vector3(0, -0.27, 0.02)).add(shield);
  const helm = inst.mount('head', new THREE.Vector3(0, 0.13, -0.01));
  if (o.scale) inst.root.scale.setScalar(o.scale);
  inst.root.userData.female = !!o.female; // whose voice they have (game.ts)
  inst.root.userData.lod = inst.lod;
  const face = P as unknown as FaceRig;
  likeness(face, seed);
  return {
    face, mien: newFace(seed),
    root: inst.root, body: inst.body, legL: P.legL, legR: P.legR, kneeL: P.kneeL, kneeR: P.kneeR, armL: P.armL, armR: P.armR,
    elbowL: P.elbowL, elbowR: P.elbowR, footL: P.footL, footR: P.footR, hand, chest: P.chest, head: P.head, seed, cloak, hair: inst.meshes.hair, shield, helm,
  };
}

/**
 * A person-shaped figure made of light (the save doctor's presence, src/doctor.ts): the tribe body, kept out of the
 * welding and distance swaps people get so it can wear `mat` everywhere, with no hair, beard or cloak.
 */
export function makeLightFigure(mat: THREE.Material): HumanRig {
  const r = makeHuman({ skin: 0xffffff, fur: 0xffffff, hair: 0xffffff, scale: 1.06 });
  const lod = r.root.userData.lod as LodRig | undefined;
  if (lod) lodRigs.delete(lod);
  r.root.userData.lod = undefined;
  r.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const lo = m.name.endsWith('_lo'), part = m.name.replace(/_lo$/, '');
    m.material = mat;
    m.castShadow = m.receiveShadow = false;
    m.layers.set(0);
    m.visible = !lo && !['hair', 'beard', 'cloak', 'mantle'].includes(part);
  });
  return r;
}

/** The bones of a face and hands: left alone on people too far off for them to show. */
const FINE = ['jaw', 'nose', 'lidL', 'lidR', 'eyeL', 'eyeR', 'browL', 'browR', 'cornerL', 'cornerR', 'fingersL', 'fingersR', 'tipsL', 'tipsR'];

/** Colours a hide wrap comes in: nobody dyes wool these. */
const HIDES = [0, 0x6e4a2e, 0x7a5a3c];
/** Undyed, saffron, madder, sea blue, walnut: what the mantles are. */
const MANTLES = [0xcdbf9e, 0xb98a3e, 0x8e4a38, 0x52697c, 0x7a6750];

/** Wrap a tribe member in a scraped-hide cloak (the hide-worker's lesson), or the mantle of the time over their tunic. */
export function addCloak(r: HumanRig, color = 0x8a6a48): void {
  if (!r.cloak) return;
  if (r.cloak.name !== 'mantle') r.cloak.material = charMat('cloak', color);
  showPart(r.cloak, true);
}

/* ---------------------------------------------------------------- human animation */

/**
 * What a figure is doing with their hands while `work` > 0. Each has its own motion; the ones that kneel or
 * squat only fold the legs while the figure stands still (on the move, the gait keeps the legs).
 */
export type Act =
  | 'strike' | 'flint' | 'dig' | 'sow' | 'reap' | 'gather' | 'knap' | 'carve' | 'scrape' | 'grind' | 'cook'
  | 'write' | 'pump' | 'hammer' | 'build' | 'mold' | 'toss' | 'pull' | 'orate' | 'eat' | 'drill' | 'count' | 'heart';

/**
 * `crouch` (0..1) folds the legs and leans in for stalking; `air` (0..1) tucks the legs mid-jump;
 * `run` (0..1) blends the walk into the sprint cycle; `act` says what `work` is (default 'strike').
 * `throwP`, `stabP`, `swingP` are a one-shot's progress 0..1 (leave them out when it isn't playing);
 * `hit` (0..1) recoils from a blow; `tired` (0..1) is out of breath: hands on knees when standing still.
 * `fear`, `kneel` and `squat` (0..1) are held postures for reactions: cowering, bowing low, sitting by the fire.
 * The caller lowers the root for a crouch (see CROUCH_DROP); everything else moves `body`.
 */
export interface Pose {
  crouch?: number; air?: number; run?: number; act?: Act;
  throwP?: number; stabP?: number; swingP?: number; hit?: number; tired?: number;
  /** 0..1: forearms up in front of the face, leaning back from something frightening (upper body only). */
  fear?: number;
  /** 0..1: down on both knees, bowed low, hands reaching for the ground. */
  kneel?: number;
  /** 0..1: sitting on the heels, forearms on the knees (by a fire). */
  squat?: number;
  /** 0..1: sitting on the ground, knees up, forearms resting on them (at a hearth spot, spots.ts). */
  sit?: number;
  /** 0..1: both hands held out in front, low, palms to a fire (on top of `squat` or `sit`). */
  warm?: number;
  /** 0..1: behind a raised shield, weapon drawn back. */
  guard?: number;
  /** 0..1: the arm back to throw, weight on the back foot; `cock` 0..1 is how far back it has gone. */
  aim?: number; cock?: number;
  /** 0..1: a spear held in both hands, the point toward whoever is in front. */
  ready?: number;
  /** 1 falling to 0: a blow just knocked aside, the weapon flung across with it. */
  parry?: number;
  /** A one-shot 0..1: a spear thrust past the rim of the shield. */
  jabP?: number;
  /** 0..1: how much of the body is behind a swing or thrust: a deeper wind-up and a longer follow-through. */
  heavy?: number;
  /** 0..1: a low spring aside; `dodgeX` (their own left positive) and `dodgeZ` (forward positive) say which way. */
  dodge?: number; dodgeX?: number; dodgeZ?: number;
  /** 0..1: speaking, with the hands going and the head moving to the words. */
  talk?: number;
  /** 0..1: both hands held out low and open, to show there is nothing in them. */
  open?: number;
  /** 0..1: between the shafts of a cart, a hand on each, leaning into it. */
  haul?: number;
  /** What they feel, when nothing they are doing says it already. */
  mood?: Mood;
  /** What they are looking at, in the world. */
  lookAt?: THREE.Vector3 | null;
}
export const CROUCH_DROP = 0.42;

/** Joint targets for one frame. Signs: negative x swings a thigh, arm or forearm forward; positive bends a knee or leans the chest. */
interface Tg {
  legL: number; legR: number; kneeL: number; kneeR: number;
  armL: number; armR: number; elbowL: number; elbowR: number; armLz: number; armRz: number;
  chest: number; chestY: number; headX: number; grip: number; drop: number;
  /** The left upper arm rolled in its socket, and a held shaft turned across the body: what brings both hands onto a spear. */
  armLy: number; gripZ: number;
  /** Ankles (relative to the shin) and the whole body's lean from the feet. */
  footL: number; footR: number; lean: number;
}
type Part = Partial<Tg>;
const LEG_KEYS = new Set<keyof Tg>(['legL', 'legR', 'kneeL', 'kneeR', 'drop', 'footL', 'footR', 'lean']);

interface AnimState { amt: number; run: number; air: number; act: Act; actW: number; clock: number; working: boolean; look: number; y: number; swingP: number; swingW: number; /** 1 as a new act takes over from another, fading: the joints move across instead of snapping. */ settle: number; /** How far through a throw or thrust it was last frame. */ shot: number; /** 0..1: how far the head has turned to what they are looking at. */ seeing: number; /** Seconds left of moving no faster than muscles can. */ quick: number }
const animStates = new WeakMap<HumanRig, AnimState>();

const TAU = Math.PI * 2;
const sm = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
const wrapPi = (a: number) => a - TAU * Math.round(a / TAU);

/** Periodic Catmull-Rom through [phase, value] keys (phases 0..1, ascending). */
function cyc(k: readonly (readonly [number, number])[], u: number): number {
  u -= Math.floor(u);
  const n = k.length;
  let i = n - 1;
  for (let j = 0; j < n; j++) if (k[j][0] <= u) i = j;
  const a = k[i], b = k[(i + 1) % n];
  let span = b[0] - a[0];
  if (span <= 0) span += 1;
  let d = u - a[0];
  if (d < 0) d += 1;
  const f = d / span, f2 = f * f, f3 = f2 * f;
  const p0 = k[(i - 1 + n) % n][1], p1 = a[1], p2 = b[1], p3 = k[(i + 2) % n][1];
  return 0.5 * (2 * p1 + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f2 + (-p0 + 3 * p1 - 3 * p2 + p3) * f3);
}

/** One-shot curve through [progress, value] keys, eased between each pair and held past the ends. */
function path(k: readonly (readonly [number, number])[], x: number): number {
  if (x <= k[0][0]) return k[0][1];
  for (let i = 1; i < k.length; i++) {
    if (x <= k[i][0]) return lerp(k[i - 1][1], k[i][1], sm((x - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
  }
  return k[k.length - 1][1];
}

/** A strike: 0 at rest, rising to 1 by `top` of each cycle, then snapping back down within `snap`. */
function chop(u: number, top = 0.6, snap = 0.12): number {
  u -= Math.floor(u);
  return u < top ? sm(u / top) : 1 - sm((u - top) / snap);
}

function mixP(a: Part, b: Part, f: number): Part {
  const o: Part = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Tg>) {
    const va = a[key], vb = b[key];
    o[key] = va === undefined ? vb : vb === undefined ? va : lerp(va, vb, f);
  }
  return o;
}

/*
 * Run cycle for one leg; phase 0 = that foot lands. The keyframes drive the swing: the foot leaves the ground up on
 * its toes, the heel folds up under the hip, the knee drives forward and the foot reaches out, toes up, to land
 * a little ahead under a bent knee. While the foot is down (to RUN_TOE_OFF) the leg is solved instead (see
 * RUN_CONTACT), so the foot stays planted. The other leg runs half a cycle behind. Checked numerically for this
 * model's legs at 9 m/s: the ball of the planted foot holds still, the runner is off the ground about half the
 * time, and nothing sinks more than a centimetre.
 */
const RUN_THIGH = [[0, -0.5], [0.1, 0.1], [0.22, 0.66], [0.32, 0.62], [0.5, -0.3], [0.68, -1.15], [0.85, -0.85], [0.94, -0.55]] as const;
const RUN_KNEE = [[0, 0.3], [0.08, 0.7], [0.22, 0.12], [0.34, 1.3], [0.5, 2.1], [0.65, 1.75], [0.8, 0.85], [0.92, 0.4]] as const;
/** The foot's pitch to the ground (+ = toes down), not to the shin: flat through contact, up on the toes at push-off. */
const RUN_FOOT = [[0, 0.02], [0.06, 0], [0.13, 0.05], [0.22, 0.8], [0.32, 0.7], [0.5, 0.2], [0.72, -0.15], [0.9, -0.05]] as const;
const RUN_TOE_OFF = 0.22;
/** Whole-body lean from the ankles at a run, on top of which the trunk bends a little further. */
const RUN_LEAN = 0.55;
const THIGH = 0.41, SHIN = 0.425;

/** Where the ankle is for a thigh/knee pose: [depth below the hip, distance ahead of it]. */
const ankleAt = (th: number, kn: number) =>
  [THIGH * Math.cos(th) + SHIN * Math.cos(th + kn), -(THIGH * Math.sin(th) + SHIN * Math.sin(th + kn))] as const;
/** The ball of the foot from the ankle (0.095 m down, 0.13 m ahead when flat), with the foot pitched `ft` toes-down. */
const ballFrom = (ft: number) => [0.095 * Math.cos(ft) + 0.13 * Math.sin(ft), -0.095 * Math.sin(ft) + 0.13 * Math.cos(ft)] as const;

/*
 * Foot locking. The keyframes give the pose at landing (phase 0) and push-off (RUN_TOE_OFF). In between, the ball of
 * the foot stays put on the ground while the hips travel over it, and the thigh and knee are solved to reach it
 * (two-bone IK). The hips dip as the knee gives, then rise into a short float to the next landing.
 */
const RUN_CONTACT = (() => {
  const pose = (u: number) => {
    const a = ankleAt(cyc(RUN_THIGH, u), cyc(RUN_KNEE, u)), b = ballFrom(cyc(RUN_FOOT, u));
    return { h: a[0] + b[0], z: a[1] + b[1] }; // ball of the foot: depth below the hip = hip height off the ground
  };
  const land = pose(0), push = pose(RUN_TOE_OFF);
  return { land, push, sweep: land.z - push.z };
})();
/**
 * Gait-phase radians per metre at a run (player and NPCs). While a foot is down it sweeps RUN_CONTACT.sweep back
 * under the hips in RUN_TOE_OFF of a cycle; at this rate that takes exactly as long as the body takes to pass over it.
 */
export const RUN_RATE = (RUN_TOE_OFF * TAU) / RUN_CONTACT.sweep;

/** Hip height off the ground at run phase `u` (either foot's: the cycle repeats every half). */
function runHip(u: number): number {
  const { land, push } = RUN_CONTACT, half = (u - Math.floor(u)) % 0.5;
  if (half < RUN_TOE_OFF) {
    const f = half / RUN_TOE_OFF;
    return lerp(land.h, push.h, f) - 0.04 * Math.sin(f * Math.PI);
  }
  const f = (half - RUN_TOE_OFF) / (0.5 - RUN_TOE_OFF);
  return lerp(push.h, land.h, f) + 0.07 * 4 * f * (1 - f);
}

/** One leg at run phase `u`: [thigh, knee, foot pitch to the ground]. */
function runLeg(u: number): [number, number, number] {
  u -= Math.floor(u);
  const ft = cyc(RUN_FOOT, u);
  if (u >= RUN_TOE_OFF) {
    const th = cyc(RUN_THIGH, u), kn = cyc(RUN_KNEE, u);
    // The planted leg is solved, the swing is keyed, and they don't quite meet at toe-off: hand over gradually, or
    // the knee stalls for a frame and then snaps about 30° (the playtester caught it on every sprint stride).
    const f = (u - RUN_TOE_OFF) / RUN_HANDOFF;
    if (f >= 1) return [th, kn, ft];
    const [th0, kn0] = runStance(RUN_TOE_OFF - 1e-4, cyc(RUN_FOOT, RUN_TOE_OFF - 1e-4));
    const w = f * f * (3 - 2 * f);
    return [lerp(th0, th, w), lerp(kn0, kn, w), ft];
  }
  return runStance(u, ft);
}

/** Share of the stride over which the swing takes over from the planted leg's solve. */
const RUN_HANDOFF = 0.07;

/** The planted leg at run phase `u` (before toe-off): thigh and knee solved to keep the foot on the ground. */
function runStance(u: number, ft: number): [number, number, number] {
  const { land, sweep } = RUN_CONTACT, b = ballFrom(ft);
  const dy = runHip(u) - b[0], dz = land.z - sweep * (u / RUN_TOE_OFF) - b[1]; // the ankle, from the hip
  const d = Math.min(Math.hypot(dy, dz), THIGH + SHIN - 1e-4);
  const solved = Math.acos(Math.max(-1, Math.min(1, (d * d - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN))));
  // Never lock straight: just before toe-off the reach runs out and the solve would snap the knee to 0, then the swing
  // yanks it back. A sprinter's knee keeps some bend through push-off: a soft floor (the heel lifts a little instead).
  const kn = RUN_KNEE_MIN + Math.log1p(Math.exp((solved - RUN_KNEE_MIN) / 0.08)) * 0.08;
  const th = Math.atan2(-dz, dy) - Math.atan2(SHIN * Math.sin(kn), THIGH + SHIN * Math.cos(kn));
  return [th, kn, ft];
}

const RUN_KNEE_MIN = 0.4;

/**
 * runLeg rounded off: a Gaussian average over nearby phases (σ = 2.5% of a stride). The planted solve and the keyed
 * swing meet at corners (toe-off, landing) that read as a whip at sprint cadence; this takes the worst per-frame knee
 * acceleration from 46° to 18° at 60 fps. The planted foot slips under a centimetre and sinks about one, which the
 * run lifts the hips to cover (RUN_SMOOTH_LIFT).
 */
function runLegSmooth(u: number): [number, number, number] {
  const o: [number, number, number] = [0, 0, 0];
  let tw = 0;
  for (let i = -5; i <= 5; i++) {
    const x = (i / 5) * 2.5, w = Math.exp(-0.5 * x * x), r = runLeg(u + x * RUN_SIGMA);
    o[0] += r[0] * w; o[1] += r[1] * w; o[2] += r[2] * w;
    tw += w;
  }
  return [o[0] / tw, o[1] / tw, o[2] / tw];
}
const RUN_SIGMA = 0.025, RUN_SMOOTH_LIFT = 0.01;

/* Lower-body shapes for working on the ground (hips drop by `drop`; legs from the model: thigh 0.41 m, shin 0.425 m). */
const KNEEL: Part = { legL: -1.6, kneeL: 1.55, legR: 0.1, kneeR: 1.75, drop: 0.45 };
const SQUAT: Part = { legL: -1.05, kneeL: 1.95, legR: -0.95, kneeR: 1.85, drop: 0.35 };
const STOOP: Part = { legL: -0.35, kneeL: 0.55, legR: -0.25, kneeR: 0.5, drop: 0.04 };
/** On the ground: thighs raised past level, shins back down to feet flat in front, hips about 0.25 m up. */
const SIT: Part = { legL: -1.95, kneeL: 1.5, legR: -1.85, kneeR: 1.45, footL: 0.45, footR: 0.4, drop: 0.68 };

/** Grip angle that points a held item's tip (+y on the item) at world pitch `beta`, given the arm's chain. */
const aimGrip = (beta: number, chest: number, arm: number, elbow: number) => wrapPi(beta - chest - arm - elbow);
/** The digging stick's point hangs from the fist (-y): keep it pointing down, `lean` forward. */
const downGrip = (lean: number, chest: number, arm: number, elbow: number) => wrapPi(-lean - chest - arm - elbow);

function digPart(w: number): Part {
  const h = chop(w * 1.1, 0.6, 0.18); // 1 = stick raised, 0 = driven in
  const chest = 0.15 + 0.35 * (1 - h);
  const armR = lerp(-0.55, -1.25, h), elbowR = lerp(-0.5, -1.35, h);
  return {
    chest, headX: 0.25, armR, elbowR, armRz: 0.18, armL: armR + 0.05, elbowL: elbowR - 0.15, armLz: -0.3,
    grip: downGrip(0.2, chest, armR, elbowR),
    legL: -0.3, kneeL: 0.35 + 0.2 * (1 - h), legR: 0.15, kneeR: 0.2 + 0.15 * (1 - h), drop: 0.03 + 0.04 * (1 - h),
  };
}

/** Pick something up off the ground: bend, reach, straighten with it. Loops every 1.4 s, alternating hands. */
function gatherPart(w: number): Part {
  const t = w % 1.4, odd = Math.floor(w / 1.4) % 2;
  // Which hand reaches: it changes over while standing up between picks, not in an instant.
  const left = lerp(odd, 1 - odd, sm((t - 0.9) / 0.5));
  const down = t < 0.35 ? sm(t / 0.35) : t < 0.55 ? 1 : 1 - sm((t - 0.55) / 0.3);
  const reach = lerp(-0.5, -1.3, down), reachE = lerp(-1.6, -0.25, down);
  const rest = lerp(0, -0.9, down), restE = -0.15 - 0.3 * down;
  return {
    legL: -0.75 * down, kneeL: 1.25 * down, legR: -0.55 * down, kneeR: 1.1 * down, drop: 0.14 * down,
    chest: 0.05 + 0.95 * down, headX: 0.2 * down,
    armR: lerp(reach, rest, left), elbowR: lerp(reachE, restE, left), armL: lerp(rest, reach, left), elbowL: lerp(restE, reachE, left),
    armRz: 0.12 * (1 - left), armLz: -0.12 * left,
  };
}

/** The motion of one act, `w` seconds in. */
function actPart(act: Act, w: number, seed: number): Part {
  const osc = (f: number, ph = 0) => Math.sin((w * f + ph) * TAU);
  switch (act) {
    case 'flint': {
      // Kneel over the tinder; the right hand rakes the striker down across the stone in the left. Now and then, lean in and blow.
      const bu = (w / 3.2) % 1, blow = bu > 0.78 ? Math.sin(((bu - 0.78) / 0.22) * Math.PI) : 0;
      const h = chop(w * 2.4, 0.55, 0.15) * (1 - blow);
      return {
        ...KNEEL, chest: 0.55 + 0.3 * blow, headX: 0.25 + 0.15 * blow,
        armL: -0.85 + 0.2 * blow, elbowL: -0.95, armLz: -0.2,
        armR: lerp(-0.7, -1.45, h), elbowR: lerp(-0.6, -1.5, h), armRz: 0.25,
      };
    }
    case 'dig':
      return digPart(w);
    case 'sow': {
      // Two strokes to open the soil, then stoop and press seed in with the left hand.
      const t = w % 3;
      const press: Part = {
        legL: -0.75, kneeL: 1.25, legR: -0.55, kneeR: 1.1, drop: 0.14, chest: 0.95, headX: 0.15,
        armL: -1.2 + 0.12 * Math.sin(w * 3 * TAU), elbowL: -0.3, armLz: -0.1, armR: -0.75, elbowR: -0.6, armRz: 0.1,
      };
      press.grip = downGrip(0.1, press.chest!, press.armR!, press.elbowR!);
      return mixP(digPart(Math.min(t, 1.8)), press, sm((t - 1.75) / 0.3) * (1 - sm((t - 2.75) / 0.25)));
    }
    case 'reap': {
      // Stoop, grab a fistful of stalks with the left, cut through them with a sweep of the right.
      const cut = chop(w * 1.3, 0.55, 0.2); // 1 = wound out, 0 = cut through
      return {
        ...STOOP, chest: 0.75, headX: 0.15,
        armL: -1.1, elbowL: -0.5, armLz: -0.15 + 0.1 * cut,
        armR: -1.0, elbowR: -0.6, armRz: lerp(0.35, -0.55, cut), chestY: lerp(0.15, -0.2, cut),
      };
    }
    case 'gather':
      return gatherPart(w);
    case 'knap': {
      // Squat with the core in the left hand; the hammerstone in the right knocks flakes off it.
      const h = chop(w * 2.8, 0.5, 0.12);
      return {
        ...SQUAT, chest: 0.45, headX: 0.45, armL: -0.95, elbowL: -1.0, armLz: -0.25,
        armR: lerp(-0.85, -1.35, h), elbowR: lerp(-0.9, -1.6, h), armRz: 0.25,
      };
    }
    case 'carve': {
      const saw = osc(2);
      return {
        ...KNEEL, chest: 0.65, headX: 0.35, armL: -1.05, elbowL: -0.35, armLz: -0.05,
        armR: -1.0 + 0.22 * saw, elbowR: -0.75 - 0.45 * saw, armRz: 0.2, chestY: 0.06 * saw,
      };
    }
    case 'scrape': {
      const p = osc(1.5); // 1 = pushed out along the hide
      return {
        ...KNEEL, chest: 0.6 + 0.12 * p, headX: 0.3,
        armL: -1.05 - 0.3 * p, armR: -1.05 - 0.3 * p, elbowL: -0.7 + 0.45 * p, elbowR: -0.7 + 0.45 * p, armLz: -0.2, armRz: 0.2,
      };
    }
    case 'grind': {
      // A saddle quern: the whole body rocks over the stone with each push.
      const p = osc(1.1);
      return {
        ...KNEEL, chest: 0.7 + 0.2 * p, headX: 0.2,
        armL: -1.15 - 0.2 * p, armR: -1.15 - 0.2 * p, elbowL: -0.55 + 0.35 * p, elbowR: -0.55 + 0.35 * p, armLz: -0.22, armRz: 0.22,
      };
    }
    case 'cook': {
      const turn = osc(0.35);
      return {
        ...SQUAT, chest: 0.3, headX: 0.15, armR: -1.45, elbowR: -0.35, armRz: 0.1 + 0.05 * turn,
        armL: -1.2, elbowL: -0.9, armLz: -0.25, chestY: 0.05 * turn,
      };
    }
    case 'write': {
      const tap = chop(w * 3.2, 0.5, 0.15), drift = osc(0.25);
      return {
        chest: 0.18, headX: 0.45, armL: -0.45, elbowL: -1.45, armLz: -0.3,
        armR: -0.55 + 0.05 * drift, elbowR: lerp(-1.35, -1.65, tap), armRz: 0.32 + 0.08 * drift,
      };
    }
    case 'pump': {
      // Two bellows bags, worked hand over hand.
      const pl = chop(w * 1.5, 0.5, 0.25), pr = chop(w * 1.5 + 0.5, 0.5, 0.25);
      return {
        ...KNEEL, chest: 0.45 + 0.05 * (pl - pr), headX: 0.3,
        armL: lerp(-0.75, -1.15, pl), elbowL: lerp(-0.25, -1.1, pl), armLz: -0.1,
        armR: lerp(-0.75, -1.15, pr), elbowR: lerp(-0.25, -1.1, pr), armRz: 0.1,
      };
    }
    case 'hammer': {
      const h = chop(w * 1.5, 0.55, 0.12);
      return {
        ...KNEEL, chest: 0.35 + 0.25 * (1 - h), headX: 0.25,
        armR: lerp(-0.75, -2.5, h), elbowR: lerp(-0.25, -1.4, h), armRz: 0.15, armL: -0.85, elbowL: -0.8, armLz: -0.2,
      };
    }
    case 'build': {
      // Lift the poles into place overhead, then wrap the hide round the frame.
      const lift: Part = {
        chest: -0.08, headX: -0.35, armL: -2.3 + 0.2 * osc(0.5), armR: -2.3 - 0.2 * osc(0.5), elbowL: -0.4, elbowR: -0.4,
        armLz: -0.15, armRz: 0.15, legL: -0.2, kneeL: 0.1, legR: 0.1, kneeR: 0.05,
      };
      const wrap: Part = {
        chest: 0.15, headX: 0.1, armL: -1.2 + 0.25 * osc(1), armR: -1.2 - 0.25 * osc(1), elbowL: -0.7, elbowR: -0.7,
        armLz: -0.25 + 0.15 * osc(1, 0.25), armRz: 0.25 + 0.15 * osc(1, 0.25), chestY: 0.15 * osc(0.5), legL: 0, kneeL: 0.1, legR: 0, kneeR: 0.1,
      };
      const t = w % 4;
      return mixP(lift, wrap, sm((t - 1.8) / 0.4) * (1 - sm((t - 3.7) / 0.3)));
    }
    case 'mold': {
      const c = osc(0.9), s = osc(0.9, 0.25);
      return {
        ...KNEEL, chest: 0.6, headX: 0.35, armL: -1.05 + 0.08 * c, armLz: -0.28 + 0.06 * s, elbowL: -0.85,
        armR: -1.05 - 0.08 * c, armRz: 0.28 + 0.06 * s, elbowR: -0.85,
      };
    }
    case 'toss': {
      // Underarm: swing back, throw forward, let go.
      const p = (w % 1.2) / 0.7;
      return {
        armR: path([[0, 0], [0.3, 0.45], [0.5, -1.25], [0.75, -1.0], [1, -0.1]], p),
        elbowR: path([[0, -0.2], [0.3, -0.5], [0.5, -0.3], [1, -0.2]], p),
        chest: path([[0, 0.05], [0.3, 0.3], [0.55, 0.15], [1, 0.05]], p),
        armL: path([[0, 0], [0.3, -0.3], [0.6, 0.15], [1, 0]], p),
      };
    }
    case 'pull': {
      // Bend, grab the shaft in both hands, heave it out.
      const p = w / 0.8;
      const arm = path([[0, -0.6], [0.35, -1.3], [0.55, -1.25], [0.8, -0.9], [1, -0.4]], p);
      const el = path([[0, -0.3], [0.35, -0.3], [0.55, -0.4], [0.8, -1.2], [1, -0.4]], p);
      const knee = path([[0, 0.1], [0.35, 0.6], [0.55, 0.6], [0.8, 0.1]], p);
      return {
        chest: path([[0, 0.1], [0.35, 0.65], [0.55, 0.7], [0.8, 0.05]], p), armL: arm, armR: arm, elbowL: el, elbowR: el,
        armLz: -0.25, armRz: 0.25, legL: -0.35 * knee / 0.6, legR: -0.35 * knee / 0.6, kneeL: knee, kneeR: knee, drop: 0.1 * knee,
      };
    }
    case 'orate': {
      // Tablet held up in the right hand (where held items go), the left hand out to the crowd.
      const g = osc(0.45);
      return {
        chest: -0.05, headX: -0.12, armR: -1.0, elbowR: -1.1, armRz: 0.15,
        armL: -0.9 + 0.25 * g, armLz: 0.45 - 0.15 * osc(0.3), elbowL: -0.5 - 0.2 * g, chestY: 0.1 * osc(0.2),
      };
    }
    case 'count': {
      // One finger after another with the other hand; then a look up, and again from the first.
      const t = w % 4.6, up = sm((t - 3.2) / 0.3) * (1 - sm((t - 4.3) / 0.3)), tap = chop(w * 1.6, 0.5, 0.15);
      return {
        chest: 0.06, headX: lerp(0.42, -0.08, up), armL: -0.75, elbowL: -1.6, armLz: -0.32,
        armR: -0.8, elbowR: lerp(-1.5, -1.78, tap * (1 - up)), armRz: 0.42 + 0.05 * Math.min(4, Math.floor(t * 1.6)) * (1 - up),
      };
    }
    case 'heart': {
      const nod = 0.5 + 0.5 * osc(0.4);
      return { chest: 0.1 + 0.1 * nod, headX: 0.1 + 0.18 * nod, armR: -0.62, elbowR: -2.1, armRz: 0.62, armL: 0.02, elbowL: -0.2 };
    }
    case 'eat': {
      const t = (w + seed * 7) % 3.5;
      const up = t < 0.4 ? sm(t / 0.4) : t < 1.8 ? 1 : 1 - sm((t - 1.8) / 0.4);
      return {
        armR: lerp(-0.25, -1.05, up), elbowR: lerp(-0.6, -2.25, up), armRz: 0.25 * up,
        armL: -0.35, elbowL: -1.2, headX: 0.04 * Math.sin(w * 2.5 * TAU) * up,
      };
    }
    case 'strike':
    default: {
      const h = chop(w * 1.6, 0.55, 0.12);
      return {
        chest: 0.15 + 0.2 * (1 - h), armR: lerp(-0.8, -2.3, h), elbowR: lerp(-0.25, -1.3, h), armRz: 0.1,
        armL: -0.9, elbowL: -0.7, armLz: -0.15,
      };
    }
  }
}

/** Javelin: the spear is already gone at 0; the arm whips through and follows on down, with a step into it. */
function throwPart(p: number): Part {
  const chest = path([[0, -0.15], [0.25, -0.1], [0.5, 0.35], [1, 0.1]], p);
  const armR = path([[0, -2.55], [0.18, -2.7], [0.42, -1.2], [0.65, -0.55], [1, -0.2]], p);
  const elbowR = path([[0, -1.2], [0.2, -1.3], [0.42, -0.25], [0.7, -0.2], [1, -0.3]], p);
  return {
    chest, armR, elbowR, grip: aimGrip(1.25, chest, armR, elbowR),
    armL: path([[0, -1.35], [0.3, -1.3], [0.6, -0.4], [1, -0.2]], p), elbowL: path([[0, -0.3], [0.5, -0.9], [1, -0.4]], p),
    armLz: path([[0, 0.1], [0.5, -0.2], [1, 0]], p), armRz: 0,
    chestY: path([[0, -0.45], [0.2, -0.45], [0.5, 0.35], [1, 0.1]], p),
    legL: path([[0, -0.45], [0.5, -0.5], [1, -0.2]], p), kneeL: path([[0, 0.25], [0.5, 0.35], [1, 0.15]], p),
    legR: path([[0, 0.25], [0.5, 0.35], [1, 0.1]], p), kneeR: path([[0, 0.1], [0.5, 0.4], [1, 0.1]], p),
  };
}

/** The arm back and the spear level beside the ear: where throwPart starts from. */
function aimPart(cock: number): Part {
  const chest = -0.05 - 0.12 * cock, armR = -2.3 - 0.25 * cock, elbowR = -1.45 + 0.25 * cock;
  return {
    chest, armR, elbowR, grip: aimGrip(1.45, chest, armR, elbowR), chestY: -0.25 - 0.25 * cock, gripZ: -0.25 - 0.25 * cock, headX: 0.03,
    armL: -1.15 - 0.2 * cock, elbowL: -0.5 + 0.2 * cock, armLz: 0.1, armRz: -0.05,
    legL: -0.35 - 0.12 * cock, kneeL: 0.2, legR: 0.2 + 0.1 * cock, kneeR: 0.15 + 0.1 * cock, drop: 0.03 + 0.02 * cock,
  };
}

// The arms in these two were fitted by measurement (front palm within 8 cm of the shaft, the point level and dead ahead):
// change one of a row's numbers and the hand comes off the spear.
/** Facing them with a spear: the back hand at the hip, the front one along the shaft, the point at chest height. */
function readyPart(): Part {
  const chest = 0.16, armR = 0.55, elbowR = -1.65;
  return {
    chest, armR, elbowR, grip: aimGrip(1.99, chest, armR, elbowR), gripZ: -0.81, chestY: -0.55, headX: -0.06, armRz: 0.46,
    armL: -0.73, elbowL: -0.3, armLz: -0.46, armLy: 0.19,
    legL: -0.36, kneeL: 0.44, legR: 0.28, kneeR: 0.32, drop: 0.06,
  };
}

/** A thrust with both hands: drawn back past the hip at 0.25, all the way out by 0.45, and hauled back. */
function spearPart(p: number, heavy = 0): Part {
  const h = heavy, k = (ready: number, back: number, out: number, backH = back, outH = out) => {
    const b = lerp(back, backH, h), o = lerp(out, outH, h);
    return path([[0, ready], [0.25, b], [0.45, o], [0.62, o], [1, ready]], p);
  };
  const chest = k(0.16, 0, 0.42, -0.1, 0.6), armR = k(0.55, 0.8, -0.75, 1, -0.95), elbowR = k(-1.65, -1.75, -0.6, -1.8, -0.5);
  return {
    chest, armR, elbowR, grip: aimGrip(k(1.99, 1.96, 1.83, 1.78, 1.78), chest, armR, elbowR), gripZ: k(-0.81, -0.91, -0.06, -0.93, -0.03),
    chestY: k(-0.55, -0.7, -0.45, -0.9, -0.45), armRz: k(0.46, 0.3, 0.85, 0.01, 0.85), headX: -0.06,
    armL: k(-0.73, -0.6, -1.27, -0.54, -1.42), elbowL: -0.3, armLz: k(-0.46, -0.45, -0.06, -0.51, -0.05), armLy: k(0.19, -0.11, 0.18, -0.47, 0.25),
    legL: k(-0.36, -0.25, -0.78, -0.22, -0.98), kneeL: k(0.44, 0.25, 0.78, 0.2, 0.98),
    legR: k(0.28, 0.2, 0.48, 0.34, 0.62), kneeR: k(0.32, 0.3, 0.25, 0.42, 0.2), drop: k(0.06, 0.05, 0.12, 0.07, 0.19),
  };
}

/** A thrust with something short (or nothing), lunging off the front foot. */
function stabPart(p: number, heavy = 0): Part {
  const h = heavy;
  const chest = path([[0, 0.1], [0.25, -0.12 * h], [0.45, 0.4 + 0.2 * h], [0.7, 0.35 + 0.2 * h], [1, 0.1]], p);
  const armR = path([[0, -0.5], [0.25, -0.35], [0.45, -1.4], [0.65, -1.35], [1, -0.6]], p);
  const elbowR = path([[0, -1.5], [0.25, -1.75], [0.45, -0.2], [0.65, -0.3], [1, -1.0]], p);
  return {
    chest, armR, elbowR, grip: aimGrip(1.75, chest, armR, elbowR),
    armL: path([[0, -0.95], [0.25, -0.85], [0.45, -1.45], [0.65, -1.4], [1, -0.8]], p),
    elbowL: path([[0, -1.3], [0.25, -1.5], [0.45, -0.35], [0.65, -0.4], [1, -1.0]], p),
    armLz: path([[0, -0.2], [0.45, -0.35], [1, -0.2]], p), armRz: path([[0, 0.1], [0.45, 0.25], [1, 0.1]], p),
    chestY: path([[0, -0.15], [0.25, -0.3 - 0.4 * h], [0.45, 0.2 + 0.2 * h], [1, 0]], p),
    legL: path([[0, -0.2], [0.25, -0.25], [0.45, -0.75 - 0.2 * h], [0.7, -0.7 - 0.2 * h], [1, -0.2]], p), kneeL: path([[0, 0.2], [0.45, 0.75 + 0.2 * h], [1, 0.2]], p),
    legR: path([[0, 0.15], [0.25, 0.15 + 0.15 * h], [0.45, 0.45 + 0.15 * h], [1, 0.1]], p), kneeR: path([[0, 0.1], [0.45, 0.25], [1, 0.1]], p),
    drop: path([[0, 0], [0.45, 0.1 + 0.07 * h], [1, 0]], p),
  };
}

/** A club or blade brought down overhand: wind up to 0.5, strike by 0.68, recover. */
function swingPart(p: number, heavy = 0): Part {
  const h = heavy;
  return {
    armR: path([[0, -0.6], [0.5, -2.6 - 0.35 * h], [0.55, -2.65 - 0.35 * h], [0.68, -0.5], [0.8, -0.35 + 0.15 * h], [1, -0.3]], p),
    elbowR: path([[0, -0.6], [0.5, -1.4], [0.68, -0.2], [1, -0.4]], p),
    armRz: path([[0, 0], [0.5, -0.25], [0.68, 0.35], [1, 0.05]], p),
    armL: path([[0, -0.5], [0.5, -0.9], [0.68, -0.2], [1, -0.2]], p), elbowL: -0.6,
    chestY: path([[0, 0], [0.5, -0.45 - 0.35 * h], [0.68, 0.35 + 0.25 * h], [1, 0.05]], p),
    chest: path([[0, 0.05], [0.5, -0.1 - 0.12 * h], [0.68, 0.45 + 0.25 * h], [0.82, 0.4 + 0.25 * h], [1, 0.1]], p),
    legL: path([[0, 0], [0.5, -0.15 - 0.1 * h], [0.68, -0.6 - 0.3 * h], [1, -0.2]], p), kneeL: path([[0, 0.1], [0.68, 0.55 + 0.3 * h], [1, 0.1]], p),
    legR: path([[0, 0], [0.5, 0.2 * h], [0.68, 0.35 + 0.2 * h], [1, 0.05]], p), kneeR: 0.1 + 0.15 * h,
    drop: path([[0, 0], [0.5, 0.03 * h], [0.68, 0.12 * h], [1, 0]], p),
  };
}

/** Set behind the shield: left arm up and across, right arm cocked; a spear is levelled, a sword stands upright. */
function guardPart(blade: boolean): Part {
  const chest = 0.14, armR = -0.2, elbowR = -1.65;
  return {
    armL: -0.85, elbowL: -0.95, armLz: -0.32, armR, elbowR, armRz: 0.12, chest, chestY: -0.22, headX: -0.05,
    grip: blade ? 0.25 : aimGrip(1.6, chest, armR, elbowR),
    legL: -0.42, kneeL: 0.5, legR: 0.28, kneeR: 0.3, drop: 0.07,
  };
}

/** A one-handed thrust over the shield's rim, the shield held where it is: draw back to 0.3, out by 0.5, recover. */
function jabPart(p: number, blade = false): Part {
  const chest = path([[0, 0.14], [0.3, 0.05], [0.5, 0.34], [0.7, 0.3], [1, 0.14]], p);
  const armR = path([[0, -0.2], [0.3, 0.25], [0.5, -1.45], [0.68, -1.4], [1, -0.2]], p);
  const elbowR = path([[0, -1.65], [0.3, -1.85], [0.5, -0.12], [0.68, -0.2], [1, -1.65]], p);
  return {
    chest, armR, elbowR, grip: aimGrip(blade ? 0.05 : 1.62, chest, armR, elbowR),
    chestY: path([[0, -0.22], [0.3, -0.4], [0.5, 0.3], [1, -0.22]], p),
    legL: path([[0, -0.42], [0.3, -0.38], [0.5, -0.72], [0.7, -0.7], [1, -0.42]], p), kneeL: path([[0, 0.5], [0.5, 0.8], [1, 0.5]], p),
    drop: path([[0, 0.07], [0.5, 0.13], [1, 0.07]], p),
  };
}

function blend(tg: Tg, part: Part, w: number, wLegs: number): void {
  for (const key of Object.keys(part) as (keyof Tg)[]) {
    const f = LEG_KEYS.has(key) ? wLegs : w;
    if (key === 'grip') tg.grip += wrapPi(part.grip! - tg.grip) * f;
    else tg[key] = lerp(tg[key], part[key]!, f);
  }
}

/**
 * Pose a human for this frame. `t` is the gait phase (advance it with distance travelled); `amt` 0..1 blends from
 * standing to the gait; `work` > 0 plays `pose.act`.
 */
export function animateHuman(r: HumanRig, t: number, amt: number, dt: number, work = 0, pose: Pose = {}): void {
  let s = animStates.get(r);
  if (!s) {
    s = { amt, run: pose.run ?? 0, air: pose.air ?? 0, act: pose.act ?? 'strike', actW: 0, clock: 0, working: false, look: 0, y: 0, swingP: 0, swingW: 0, settle: 0, shot: 0, seeing: 0, quick: 0 };
    animStates.set(r, s);
  }
  const kSoft = 1 - Math.exp(-dt * 30);
  const blendK = 1 - Math.exp(-dt * 9);
  s.amt += (amt - s.amt) * blendK;
  s.run += ((pose.run ?? 0) - s.run) * (1 - Math.exp(-dt * 6));
  s.air += ((pose.air ?? 0) - s.air) * (1 - Math.exp(-dt * 14));
  const a = s.amt, air = s.air, cr = pose.crouch ?? 0, tired = pose.tired ?? 0;
  const R = s.run * a;

  // ---- gait: the walk, with each arm swinging against the leg on its own side
  const sw = Math.sin(t) * 0.7 * a * (1 - cr * 0.5), c = Math.cos(t);
  const walkW = 1 - R;
  const tg: Tg = {
    legL: sw, legR: -sw,
    kneeL: 0.04 + Math.max(0, -c) * a, kneeR: 0.04 + Math.max(0, c) * a,
    armL: -sw * 0.75, armR: sw * 0.75,
    elbowL: -0.15 - a * 0.35 - Math.max(0, sw) * 0.3, elbowR: -0.15 - a * 0.35 - Math.max(0, -sw) * 0.3,
    armLz: 0, armRz: 0,
    chest: a * 0.08, chestY: -0.1 * sw, headX: 0, grip: 0, armLy: 0, gripZ: 0, footL: 0, footR: 0, lean: 0,
    // Hips dip at double support, when the legs are spread, and rise as they pass (keeps the feet on the ground).
    drop: (1 - Math.abs(c)) * 0.1 * a * (1 - cr * 0.5),
  };
  // ---- the sprint, blended in by `run`
  if (R > 0.001) {
    const uu = t / TAU + 0.1;
    const [thL, knL, ftL] = runLegSmooth(uu), [thR, knR, ftR] = runLegSmooth(uu + 0.5);
    // Each arm swings with the opposite thigh: fully forward as that thigh drives furthest forward (phase 0.68).
    const fwdL = Math.cos((uu - 0.18) * TAU), fwdR = -fwdL;
    // Front-to-back from the shoulder, as a runner carries them: about 35° ahead of plumb and 30° behind, the elbow
    // held near a right angle (closing about 9° as the hand comes forward to chest height, opening 9° past the hip).
    // A bigger swing threw the fist up to the chin and read as flailing. The arms hang from a trunk pitched well
    // forward, which alone would point them back: centre the swing on plumb instead.
    const chest = 0.18, pitch = chest + RUN_LEAN;
    const arm = (f: number) => -pitch - (f > 0 ? 0.61 : 0.52) * f;
    const run: Tg = {
      // Leaning the whole body forward swings the legs back with it: take that back out of the thighs so the
      // feet still land where the fit put them.
      legL: thL - RUN_LEAN, legR: thR - RUN_LEAN, kneeL: knL, kneeR: knR,
      footL: ftL - thL - knL, footR: ftR - thR - knR,
      armL: arm(fwdL), armR: arm(fwdR), elbowL: -1.57 - 0.15 * fwdL, elbowR: -1.57 - 0.15 * fwdR,
      armLz: 0.08, armRz: -0.08,
      chest, chestY: -0.1 * fwdL, headX: -pitch * 0.45, grip: 0, armLy: 0, gripZ: 0, lean: RUN_LEAN,
      // The lean pivots at the ground, which lowers the hips: lift them back to the fitted height.
      drop: 0.93 * Math.cos(RUN_LEAN) - runHip(uu) - RUN_SMOOTH_LIFT,
    };
    for (const key of Object.keys(tg) as (keyof Tg)[]) tg[key] = tg[key] * walkW + run[key] * R;
  }
  // ---- crouch and jump
  tg.legL += -cr * 1.05; tg.legR += -cr * 0.85; tg.kneeL += cr * 1.75; tg.kneeR += cr * 1.55; tg.chest += cr * 0.82;
  if (air > 0.001) {
    tg.legL = lerp(tg.legL, -0.55, air); tg.legR = lerp(tg.legR, 0.25, air);
    tg.kneeL = lerp(tg.kneeL, 1.1, air); tg.kneeR = lerp(tg.kneeR, 0.6, air);
    tg.armL = lerp(tg.armL, -0.9, air); tg.armR = lerp(tg.armR, -0.9, air);
    tg.drop *= 1 - air;
    tg.lean *= 1 - air; // the tuck's leg angles are for an upright body: the run's lean would swing them back
  }
  // ---- winded: bent over, hands on knees, while standing; a heavier lean on the move
  if (tired > 0.001) {
    const still = tired * (1 - a) * (1 - s.actW);
    blend(tg, { legL: -0.25, legR: -0.25, kneeL: 0.45, kneeR: 0.45, chest: 0.8, armL: -0.75, armR: -0.75, elbowL: -0.15, elbowR: -0.15, armLz: -0.12, armRz: 0.12, headX: -0.5, drop: 0.02 }, still, still);
    tg.chest += 0.12 * tired * a;
  }

  // ---- the act
  const act = pose.act ?? 'strike';
  if (work > 0) {
    if (!s.working || act !== s.act) { s.clock = 0; s.settle = 1; }
    s.working = true;
    s.act = act;
    s.clock += dt;
  } else s.working = false;
  s.actW += ((work > 0 ? 1 : 0) - s.actW) * (1 - Math.exp(-dt * 10));
  if (s.actW > 0.001) blend(tg, s.act === 'drill' ? { ...guardPart(false), ...jabPart((s.clock * 0.7) % 1, !!r.hand.userData.blade) } : actPart(s.act, s.clock, r.seed), s.actW, s.actW * (1 - a));

  // ---- held postures: they belong to standing still, so walking fades them out of the legs
  const kneel = pose.kneel ?? 0, squat = pose.squat ?? 0, fear = pose.fear ?? 0;
  if (squat > 0.001) {
    blend(tg, { ...SQUAT, chest: 0.35, headX: -0.1, armL: -0.75, armR: -0.7, elbowL: -1.05, elbowR: -1.1, armLz: -0.1, armRz: 0.1 }, squat, squat * (1 - a));
  }
  const sit = pose.sit ?? 0, warm = pose.warm ?? 0;
  if (sit > 0.001) {
    // The trunk stays near upright over the hips; the forearms lie across the knees.
    blend(tg, { ...SIT, chest: 0.3, headX: -0.15, armL: -0.95, armR: -0.9, elbowL: -0.75, elbowR: -0.8, armLz: -0.12, armRz: 0.12 }, sit, sit * (1 - a));
  }
  if (warm > 0.001) {
    // Arms out over the knees toward the flames, elbows soft.
    blend(tg, { armL: -1.15, armR: -1.1, elbowL: -0.45, elbowR: -0.5, armLz: 0.05, armRz: -0.05, chest: 0.42 }, warm, 0);
  }
  if (kneel > 0.001) {
    blend(tg, {
      legL: -0.05, legR: -0.05, kneeL: 1.75, kneeR: 1.75, footL: 0.9, footR: 0.9, drop: 0.47,
      chest: 0.95, headX: 0.35, armL: -1.35, armR: -1.35, elbowL: -0.2, elbowR: -0.2, armLz: -0.15, armRz: 0.15,
    }, kneel, kneel * (1 - a));
  }
  if (fear > 0.001) {
    blend(tg, { armL: -1.5, armR: -1.4, elbowL: -1.8, elbowR: -1.85, armLz: -0.3, armRz: 0.3, chest: -0.22, headX: -0.18 }, fear, 0);
  }

  const talk = pose.talk ?? 0, open = pose.open ?? 0;
  if (talk > 0.001) {
    // Slow swells with a quicker beat inside them, each person at their own pace; one hand leads, then the other.
    const w = performance.now() / 1000 * (0.9 + (r.seed % 1) * 0.25) + r.seed * 3;
    const lead = 0.5 + 0.5 * Math.sin(w * 0.9), beat = Math.sin(w * 4.1) * Math.sin(w * 1.3), up = 0.55 + 0.45 * Math.sin(w * 1.7);
    blend(tg, {
      armR: -0.2 - 0.5 * lead * up, elbowR: -0.7 - 0.75 * lead * up - 0.16 * beat, armRz: -0.12 * lead,
      armL: -0.2 - 0.5 * (1 - lead) * up, elbowL: -0.7 - 0.75 * (1 - lead) * up + 0.16 * beat, armLz: 0.12 * (1 - lead),
      headX: 0.02 + 0.09 * beat, chest: 0.05 + 0.04 * up, chestY: 0.12 * Math.sin(w * 0.9),
    }, talk * (1 - kneel) * (1 - fear), 0);
  }
  if (open > 0.001) blend(tg, { armL: -0.95, armR: -0.95, elbowL: -0.35, elbowR: -0.35, armLz: 0.28, armRz: -0.28, headX: -0.25 }, open, 0);

  const haul = pose.haul ?? 0;
  if (haul > 0.001) blend(tg, { armL: -0.2, armR: -0.2, elbowL: -0.22, elbowR: -0.22, armLz: 0.13, armRz: -0.13, chest: 0.3 + 0.05 * a, headX: -0.22 }, haul, 0);

  const guard = pose.guard ?? 0;
  const ready = pose.ready ?? 0, aim = pose.aim ?? 0;
  if (ready > 0.001) blend(tg, readyPart(), ready, ready * (1 - a));
  if (aim > 0.001) blend(tg, aimPart(pose.cock ?? 0), aim, aim * (1 - a));
  if (guard > 0.001) blend(tg, guardPart(!!r.hand.userData.blade), guard, guard * (1 - a));
  const parry = pose.parry ?? 0;
  if (parry > 0.001) { tg.chestY += 0.6 * parry; tg.gripZ += 0.8 * parry; tg.armR -= 0.7 * parry; tg.armL -= 0.5 * parry; tg.armRz += 0.3 * parry; tg.chest -= 0.15 * parry; tg.legR += 0.2 * parry; }

  // ---- one-shots, over everything
  // Broken off half way (struck, or springing aside): ease out of it.
  const shotP = pose.throwP ?? pose.stabP;
  if (shotP === undefined && s.shot > 0 && s.shot < 0.9) s.settle = 1;
  s.shot = shotP ?? 0;
  const still = (1 - a) * (1 - air);
  if (pose.throwP !== undefined) blend(tg, throwPart(pose.throwP), sm(pose.throwP / 0.16), still * sm(pose.throwP / 0.16));
  if (pose.stabP !== undefined) blend(tg, r.hand.userData.long ? spearPart(pose.stabP, pose.heavy) : stabPart(pose.stabP, pose.heavy), sm(pose.stabP / 0.16), still * sm(pose.stabP / 0.16));
  // A swing eases in from wherever the arms were, and out again when it is knocked aside half way.
  if (pose.swingP !== undefined) { s.swingP = pose.swingP; s.swingW = sm(pose.swingP / 0.14); } else s.swingW *= Math.exp(-dt * 14);
  if (s.swingW > 0.01) {
    const part = swingPart(s.swingP, pose.heavy), w = s.swingW;
    if (guard > 0.3) { delete part.armL; delete part.elbowL; delete part.armLz; } // the shield stays up through the blow
    blend(tg, part, w, still * w);
  }
  if (pose.jabP !== undefined) blend(tg, jabPart(pose.jabP), 1, still);
  // Springing aside: low, knees bent, the whole body thrown the way they are going, feet apart to land on.
  const dodge = pose.dodge ?? 0, dX = pose.dodgeX ?? 0, dZ = pose.dodgeZ ?? 0;
  if (dodge > 0.001) {
    blend(tg, {
      legL: -0.85 - 0.3 * dZ, legR: -0.85 + 0.3 * dZ, kneeL: 1.5, kneeR: 1.5, footL: -0.3, footR: -0.3, drop: 0.24, lean: 0.3 * dZ,
      chest: 0.45, headX: -0.4, chestY: 0, armL: -0.55, armR: -0.55, elbowL: -1.2, elbowR: -1.2, armLz: 0.35 + 0.2 * dX, armRz: -0.35 + 0.2 * dX,
    }, dodge, dodge);
  }
  const hit = pose.hit ?? 0;
  if (hit > 0.001) {
    blend(tg, { chest: -0.35, headX: -0.3, armL: -0.6, armR: -0.6, armLz: 0.45, armRz: -0.45, elbowL: -1.2, elbowR: -1.2, kneeL: 0.25, kneeR: 0.25, drop: 0.03 }, hit, hit);
  }

  // ---- apply
  // Smoothing softens changes of pose, but on a run it would trim every joint's swing and the fitted footfall with
  // it, so a settled run drives the joints exactly (getting into and out of the run is smoothed by s.run and s.amt).
  s.settle *= Math.exp(-dt * 7);
  const k = lerp(kSoft * (1 - 0.72 * s.settle), 1, R * (1 - s.actW));
  // Muscles have a top speed. Without one, a blow begun in mid-stride puts the arm somewhere else in a single frame.
  s.quick = shotP !== undefined || pose.swingP !== undefined || pose.jabP !== undefined || (pose.hit ?? 0) > 0.01 ? 0.2 : s.quick - dt; // and for a moment after
  const fast = s.quick > 0 ? dt : Infinity;
  const ease = (o: THREE.Object3D, v: number, top = 20) => { const most = top * fast; o.rotation.x += Math.max(-most, Math.min(most, (v - o.rotation.x) * k)); };
  ease(r.legL, tg.legL); ease(r.legR, tg.legR); ease(r.kneeL, tg.kneeL); ease(r.kneeR, tg.kneeR);
  ease(r.armL, tg.armL, 14); ease(r.armR, tg.armR, 14); ease(r.elbowL, tg.elbowL); ease(r.elbowR, tg.elbowR);
  ease(r.chest, tg.chest); ease(r.head, tg.headX); ease(r.footL, tg.footL); ease(r.footR, tg.footR);
  r.body.rotation.x += (tg.lean - r.body.rotation.x) * k;
  r.armL.rotation.z += (tg.armLz - r.armL.rotation.z) * k;
  r.armR.rotation.z += (tg.armRz - r.armR.rotation.z) * k;
  r.armL.rotation.y += (tg.armLy - r.armL.rotation.y) * k;
  r.hand.rotation.z += (tg.gripZ - r.hand.rotation.z) * k;
  r.chest.rotation.y += (tg.chestY - r.chest.rotation.y) * k;
  if (pose.dodge !== undefined) {
    const side = (o: THREE.Object3D, v: number) => { o.rotation.z += (v * dodge - o.rotation.z) * k; };
    side(r.body, -0.42 * dX); side(r.legL, 0.22 + 0.25 * dX); side(r.legR, -0.22 + 0.25 * dX);
  }
  // A long shaft shows it when the wrist runs ahead of a shoulder still catching up: level it by where the arm is, not where it is going.
  const shaft = r.hand.userData.long ? Math.max(ready, aim, pose.stabP !== undefined ? sm(pose.stabP / 0.16) : 0) : 0;
  const lag = shaft * (tg.chest + tg.armR + tg.elbowR - r.chest.rotation.x - r.armR.rotation.x - r.elbowR.rotation.x);
  r.hand.rotation.x += wrapPi(tg.grip + lag - r.hand.rotation.x) * lerp(k, 1, shaft * 0.6);
  s.y += (-tg.drop - s.y) * k;
  r.body.position.y = s.y;
  // The lean pivots at the feet; slide back by as much as it carries the hips forward, so they stay over the root.
  r.body.position.z = -0.93 * Math.sin(r.body.rotation.x);

  // A shield hangs from the fist: undo the arm's pitch so it stays upright, turned out to the side until it is raised.
  if (r.shield.children.length) {
    const up = r.body.rotation.x + r.chest.rotation.x + r.armL.rotation.x + r.elbowL.rotation.x;
    const yaw = 1.25 * (1 - Math.max(guard, s.act === 'drill' ? s.actW : 0));
    r.shield.rotation.set(-up, r.shield.rotation.y + (yaw - r.shield.rotation.y) * (1 - Math.exp(-dt * 10)), 0);
  }

  // Idle life: breathing (hard after a sprint), glancing around; the head holds still against the shoulders' twist.
  const now = performance.now() / 1000;
  r.chest.scale.y = 1 + Math.sin(now * (1.6 + tired * 4) + r.seed) * (0.012 * (1 - a) + 0.03 * tired);
  const look = (Math.sin(now * 0.37 + r.seed) * 0.35 + Math.sin(now * 0.11 + r.seed * 2) * 0.25) * (1 - a) * (1 - s.actW);
  s.look += (look - s.look) * Math.min(1, dt * 3);
  let turn = s.look - r.chest.rotation.y * 0.85;
  const f = r.mien;
  if (pose.lookAt) {
    // The head does most of it and the eyes the rest.
    const e = r.root.matrixWorld.elements, sc = r.root.scale.y || 1;
    const dx = pose.lookAt.x - e[12], dz = pose.lookAt.z - e[14], d = Math.hypot(dx, dz) || 1;
    const yaw = wrapPi(Math.atan2(dx, dz) - Math.atan2(e[8], e[10])), eye = r.helm.matrixWorld.elements[13] || e[13] + 1.78 * sc;
    const pitch = -Math.atan2(pose.lookAt.y - eye, d), seen = Math.abs(yaw) < 1.7 ? 1 : 0;
    s.seeing += (seen - s.seeing) * (1 - Math.exp(-dt * 5));
    const want = Math.max(-0.95, Math.min(0.95, yaw)) * 0.8 - r.chest.rotation.y;
    turn = lerp(turn, want, s.seeing);
    // Yaw past what the neck gives, and whatever the head's own nod leaves over.
    const nod = r.body.rotation.x + r.chest.rotation.x + r.head.rotation.x;
    f.gaze = seen ? { yaw: yaw - (r.head.rotation.y + r.chest.rotation.y), pitch: pitch - nod } : null;
  } else { f.gaze = null; s.seeing *= Math.exp(-dt * 5); if (s.seeing > 0.01) turn = lerp(turn, r.head.rotation.y, s.seeing); }
  // A neck has a speed limit, however suddenly there is something to look at.
  const step = (turn - r.head.rotation.y) * (1 - Math.exp(-dt * 14)), most = 7 * dt;
  r.head.rotation.y += Math.max(-most, Math.min(most, step));

  if ((r.root.userData.lod as LodRig | undefined)?.far) return;
  const blow = shotP !== undefined || pose.swingP !== undefined || pose.jabP !== undefined;
  f.mood = hit > 0.15 || blow || dodge > 0.1 ? 'strain' : fear > 0.3 ? 'afraid' : pose.mood ?? (guard > 0.4 ? 'angry' : kneel > 0.4 ? 'awe' : tired > 0.5 ? 'sad' : 'calm');
  // A hand closes on what it holds, and on nothing when there is a fight on.
  const holds = r.hand.children.some((c) => c.visible), fight = Math.max(guard, hit, blow ? 1 : 0, R * 0.75);
  const busy = s.actW * (s.act === 'orate' ? 0 : 0.6);
  const free = 1 - Math.max(open, talk * 0.85);
  f.gripR = holds ? 0.92 : Math.max(fight, busy) * free;
  f.gripL = r.shield.children.length ? 1 : Math.max(shaft && !aim ? 0.92 * shaft : 0, Math.max(fight, busy) * free);
  animateFace(r.face, f, dt, talk, tired);
}

/* ---------------------------------------------------------------- deer gait */

/**
 * Walk/trot below about 3 m/s; above, a gallop: forelegs then hindlegs reach and gather in pairs (each pair a
 * little staggered), the body rocks nose-down as the forefeet land, and the whole deer floats between strides.
 */
export function animateDeer(r: DeerRig, t: number, moving: boolean, gallop: number, dt = 1 / 60): void {
  const walk = moving ? 1 - gallop : 0;
  const ws = Math.sin(t) * 0.5;
  const g = moving ? gallop : 0;
  const leg = (ph: number) => Math.sin(t + ph) * 1.0;
  const gl = [leg(0), leg(-0.4), leg(Math.PI * 0.85), leg(Math.PI * 0.85 - 0.4)];
  const wl = [ws, -ws, -ws, ws];
  // Eased, so setting off and pulling up don't snap the legs between standing and mid-stride.
  const k = 1 - Math.exp(-dt * 16);
  r.legs.forEach((l, i) => (l.rotation.x += (wl[i] * walk + gl[i] * g - l.rotation.x) * k));
  r.body.rotation.x += (Math.sin(t + 0.6) * 0.12 * g - r.body.rotation.x) * k;
  r.body.position.y += (Math.max(0, Math.sin(t - 0.9)) * 0.22 * g - r.body.position.y) * k;
}

/** A deer brought down: over on its side, on the ground, where it stood. */
export function layDeer(r: DeerRig, dt: number): void {
  const k = Math.min(1, dt * 4);
  r.body.rotation.z += (Math.PI / 2 - r.body.rotation.z) * k;
  r.body.rotation.x += (0 - r.body.rotation.x) * k;
  r.body.position.y += (0.17 - r.body.position.y) * k;
  r.body.position.x += (0.7 - r.body.position.x) * k;
  r.legs.forEach((l, i) => (l.rotation.x += ((i < 2 ? -0.35 : 0.3) + (i % 2 ? 0.12 : 0) - l.rotation.x) * k));
  r.neck.rotation.x += (-0.1 - r.neck.rotation.x) * k;
}

const _n = new THREE.Vector3(), _y = new THREE.Vector3(0, 1, 0), _tilt = new THREE.Quaternion();
/** Turn an animal to `face`, its feet (or its side, once dead) along ground that slopes by (sx, sz), as far as `lean` (0..1) says. */
export function settle(root: THREE.Object3D, face: number, sx = 0, sz = 0, lean = 0): void {
  root.rotation.set(0, face, 0);
  if (lean > 0) root.quaternion.premultiply(_tilt.setFromUnitVectors(_y, _n.set(-sx * lean, 1, -sz * lean).normalize()));
}

/* ---------------------------------------------------------------- mammoths (Epoch I's time skip) */

export interface MammothRig {
  root: THREE.Group;
  /** Everything but the root: tipped over when one is brought down. */
  body: THREE.Group;
  /** Hip pivots: front left, front right, back left, back right. */
  legs: THREE.Group[];
  /** Trunk joints, head end first. */
  trunk: THREE.Group[];
}

/**
 * A woolly mammoth facing +z (art/build_models.py build_mammoth): domed head, shoulder hump, sloping back, shaggy coat,
 * long curling tusks. The calf is the same model, small and without tusks.
 */
export function makeMammoth(rng: () => number, calf = false): MammothRig {
  const fur = [0xffffff, 0xe0d4cc, 0xc4bcb8][Math.floor(rng() * 3)];
  const inst = instance('mammoth', { mammoth: fur }, {
    fl: 'frontUpper.L', fr: 'frontUpper.R', bl: 'backUpper.L', br: 'backUpper.R',
    flL: 'frontLower.L', frL: 'frontLower.R', blL: 'backLower.L', brL: 'backLower.R',
    t0: 'trunk0', t1: 'trunk1', t2: 'trunk2', t3: 'trunk3',
  });
  const P = inst.proxies;
  const legs = [P.fl, P.fr, P.bl, P.br];
  const lows = [P.flL, P.frL, P.blL, P.brL];
  // Knees give a little as each leg swings forward, so the heavy walk doesn't read as stilts.
  const base = inst.root.updateMatrixWorld;
  inst.root.updateMatrixWorld = (force?: boolean) => {
    legs.forEach((l, i) => (lows[i].rotation.x = Math.max(0, -l.rotation.x) * (i < 2 ? 0.8 : -0.5)));
    base(force);
  };
  if (calf) showPart(inst.meshes.tusks, false);
  inst.root.scale.setScalar(calf ? 0.5 : 0.8 + rng() * 0.12);
  return { root: inst.root, body: inst.body, legs, trunk: [P.t0, P.t1, P.t2, P.t3] };
}

/** The slow, heavy walk: diagonal pairs of legs together, a rolling bob, a swinging trunk. */
export function animateMammoth(r: MammothRig, t: number, moving: boolean): void {
  const s = moving ? Math.sin(t) : 0;
  r.legs[0].rotation.x = r.legs[3].rotation.x = s * 0.32;
  r.legs[1].rotation.x = r.legs[2].rotation.x = -s * 0.32;
  r.body.position.y = moving ? Math.abs(Math.cos(t)) * 0.06 : 0;
  r.body.rotation.z = moving ? Math.sin(t) * 0.025 : 0;
  r.trunk.forEach((j, i) => (j.rotation.z = Math.sin(t * 0.5 - i * 0.6) * (0.08 + i * 0.05)));
}

/* ---------------------------------------------------------------- the animals people keep (art/build_beasts.py) */

export type BeastKind = 'ox' | 'goat' | 'dog';
export interface BeastRig {
  root: THREE.Group; body: THREE.Group;
  /** Front left, front right, back left, back right; and the joint halfway down each. */
  legs: THREE.Group[]; lows: THREE.Group[];
  neck: THREE.Group; head: THREE.Group; tail: THREE.Group;
  kind: BeastKind;
}
interface BeastShape {
  tints: number[]; size: number;
  /** Height of the hip, how far a leg swings at a walk, and the part of each step the foot is on the ground. */
  leg: number; swing: number; duty: number;
  /** As modelled (art/build_beasts.py `bones`): height of hip, knee and hock, and how far back the hind leg is set. */
  H: number; knee: number; hock: number; back: number;
  /** How far the body sinks into a walk (part of the hip height), so that a leg reaches the ground at both ends of its step without locking straight. */
  sink: number;
}
const BEAST: Record<BeastKind, BeastShape> = {
  ox: { tints: [0xffffff, 0xd8c4b4, 0x9c8a80], size: 1, leg: 0.92, swing: 0.33, duty: 0.6, H: 0.92, knee: 0.46, hock: 0.5, back: 0.12, sink: 0.05 },
  goat: { tints: [0xffffff, 0xf0e6dc, 0x8c7c74, 0xc8a890], size: 1.08, leg: 0.5, swing: 0.38, duty: 0.58, H: 0.46, knee: 0.24, hock: 0.25, back: 0.14, sink: 0.08 },
  dog: { tints: [0xffffff, 0xc8a480, 0xa09488], size: 1.18, leg: 0.45, swing: 0.46, duty: 0.52, H: 0.38, knee: 0.2, hock: 0.15, back: 0.2, sink: 0.08 },
};
/** The part of each step a foot is down at a trot. */
const TROT = 0.4;
const mix1 = (a: number, b: number, k: number) => a + (b - a) * k;
/** 0..1, walk to trot, for an animal going at `sp` metres a second: the small ones have to break into it sooner. */
export function beastTrot(r: BeastRig, sp: number): number {
  const b = BEAST[r.kind], fast = sp / Math.sqrt(9.8 * b.leg * (r.root.scale.x / b.size));
  return Math.max(0, Math.min(1, (fast - 0.7) / 0.35));
}
/** The speed at which it breaks into a run: a kid sooner than a grown goat, or its short legs would whirl. */
export const beastRunAt = (r: BeastRig): number => 2.9 * Math.sqrt(Math.min(1, r.root.scale.x / BEAST[r.kind].size + 0.06));
const _leg = { hip: 0, low: 0 };
/** Hip and knee (or hock) angles that put a foot `z` ahead of where it stands at rest and `y` above it. */
function putFoot(b: BeastShape, front: boolean, z: number, y: number): typeof _leg {
  const uz = front ? -0.02 * b.H : -1.3 * b.back * b.H, uy = (front ? b.knee : b.hock) - b.H, fz = front ? 0 : -0.6 * b.back * b.H, fy = 0.02 - b.H;
  const p = Math.hypot(uz, uy), q = Math.hypot(fz - uz, fy - uy), rest = Math.atan2(-uz, -uy);
  // Short of quite straight, and slower the nearer it gets: a leg that locks snaps when it bends again.
  const dz = fz + z, dy = fy + y, full = p + q, soft = full * 0.975, far = Math.hypot(dz, dy);
  const d = Math.max(Math.abs(p - q) + 1e-3, far < soft ? far : soft + (full - soft) * (1 - Math.exp((soft - far) / (full - soft)))), to = Math.atan2(-dz, -dy);
  // A knee folds forward, a hock back.
  const at = to + (front ? -1 : 1) * Math.acos(Math.max(-1, Math.min(1, (p * p + d * d - q * q) / (2 * p * d))));
  _leg.hip = at - rest;
  _leg.low = Math.atan2(Math.sin(to) * d - Math.sin(at) * p, Math.cos(to) * d - Math.cos(at) * p) - Math.atan2(uz - fz, uy - fy) - _leg.hip;
  return _leg;
}

/** An ox, a goat (or its kid: small, no horns or beard) or a village dog, facing +z. */
export function makeBeast(rng: () => number, kind: BeastKind, kid = false): BeastRig {
  const b = BEAST[kind], inst = instance(kind, { [kind]: b.tints[Math.floor(rng() * b.tints.length)] }, {
    fl: 'frontUpper.L', fr: 'frontUpper.R', bl: 'backUpper.L', br: 'backUpper.R',
    flL: 'frontLower.L', frL: 'frontLower.R', blL: 'backLower.L', brL: 'backLower.R',
    neck: 'neck', head: 'head', tail: 'tail',
  });
  const P = inst.proxies;
  if (kid) for (const part of ['horns', 'beard']) if (inst.meshes[part]) showPart(inst.meshes[part], false);
  inst.root.scale.setScalar(b.size * (kid ? 0.55 : 0.94 + rng() * 0.12));
  return { root: inst.root, body: inst.body, legs: [P.fl, P.fr, P.bl, P.br], lows: [P.flL, P.frL, P.blL, P.brL], neck: P.neck, head: P.head, tail: P.tail, kind };
}

/** How far the gait turns for each metre walked, so the feet stay where they are put. */
export function beastStride(r: BeastRig, run: number, trot = 0): number {
  const b = BEAST[r.kind], half = 2 * b.leg * (r.root.scale.x / b.size) * Math.sin(b.swing);
  return (Math.PI * 2) / (half * ((1 - run) / mix1(b.duty, TROT, trot) + 5.2 * run));
}

export interface BeastPose {
  /** 0..1 each: head down to the grass; lying with its legs folded under it; a dog's stiff stare at something; one bark. */
  graze?: number; lie?: number; alert?: number; bark?: number;
  /** A dog squared up to something: head low and level, the neck stretched out at it. */
  bristle?: number;
  /** A tail going hard: a dog that is pleased to see you. */
  wag?: number;
  /** 0..1: the walk quickened to a trot. */
  trot?: number;
  /** Head turned to the side, radians. */
  look?: number;
}

/**
 * Walk: one foot after another, as cattle and goats do, each set down and left where it is while the body goes over it.
 * Run (`run` 0..1): a bounding gait. The feet lift as they swing forward.
 */
export function animateBeast(r: BeastRig, t: number, moving: number, run: number, dt: number, p: BeastPose = {}): void {
  const k = 1 - Math.exp(-dt * 12), slow = 1 - Math.exp(-dt * 4), b = BEAST[r.kind], now = performance.now() / 1000;
  const lie = p.lie ?? 0, alert = p.alert ?? 0, bark = p.bark ?? 0, graze = p.graze ?? 0, bristle = r.kind === 'dog' ? p.bristle ?? 0 : 0;
  // At a trot the legs go in pairs, corner to corner.
  const trot = p.trot ?? 0, cross = (Math.PI / 2) * trot;
  const at = [Math.PI / 2, Math.PI * 1.5, -cross, Math.PI - cross], leap = [0, -0.35, Math.PI * 0.9, Math.PI * 0.9 - 0.35];
  // A walk is followed exactly, or the feet would lag behind the ground; everything else is eased into.
  const pace = moving * (1 - run), on = 1 - (1 - k) * (1 - pace), e = on + (slow - on) * Math.min(1, lie * 4);
  const bob = (Math.abs(Math.sin(t * 2)) * 0.012 - b.sink) * pace * b.H + Math.max(0, Math.sin(t - 0.9)) * 0.2 * run * moving * b.leg;
  // A bark lifts it only where it stands: on the move the feet are on the ground, and all four legs would jump with the body.
  r.body.position.y += (bob - lie * b.leg * 0.52 / b.size + bark * 0.03 * (1 - pace) - r.body.position.y) * e;
  const span = b.H * Math.sin(b.swing), down = Math.PI * mix1(b.duty, TROT, trot);
  r.legs.forEach((l, i) => {
    const front = i < 2, g = t + leap[i], a = Math.atan2(Math.sin(t + at[i]), Math.cos(t + at[i]));
    // On the ground it goes back as fast as the animal goes on; then up, forward and down again.
    const u = ((a < 0 ? a + TAU : a) - down) / (TAU - 2 * down), up = Math.abs(a) > down;
    const s = putFoot(b, front, up ? -span * Math.cos(Math.PI * u) : (-span * a) / down, (up ? Math.sin(Math.PI * u) ** 2 * 0.12 * b.H : 0) - r.body.position.y);
    const lift = Math.max(0, -Math.cos(g)) * 1.25 * run * moving, side = i % 2 ? 0.12 : 0;
    const hip = s.hip * pace + Math.sin(g) * 0.9 * run * moving + (front ? -0.1 : 0.12) * alert * (1 - pace);
    // Lying: forelegs folded back under the chest, hind feet brought forward beside the belly.
    l.rotation.x += (hip * (1 - lie) + (front ? -1.25 - side : 0.95 + side) * lie - l.rotation.x) * e;
    r.lows[i].rotation.x += ((s.low * pace + (front ? lift : -lift * 0.7)) * (1 - lie) + (front ? 2.5 : -2.25) * lie - r.lows[i].rotation.x) * e;
  });
  r.body.rotation.x += (Math.sin(t + 0.6) * 0.09 * run * moving - bark * 0.07 - r.body.rotation.x) * k;
  r.body.rotation.z += (Math.sin(t) * 0.018 * (1 - run) * moving - r.body.rotation.z) * k;
  // Down to the grass: most of it from the neck, the rest from the poll. A nod with every stride at a walk.
  const reach = r.kind === 'ox' ? 0.95 : r.kind === 'goat' ? 1.35 : 1.1, chew = Math.sin(now * 2.6 + r.root.id) * 0.06;
  const nod = Math.sin(t * 2) * 0.05 * (1 - run) * moving;
  const neck = graze * reach + chew * graze + nod + 0.2 * run * moving + (r.kind === 'dog' ? lie * 0.25 : 0) - alert * 0.12 - bark * 0.28 + bristle * 0.38 + (moving || graze || alert ? 0 : Math.sin(now * 0.5 + r.root.id) * 0.06);
  r.neck.rotation.x += (neck - r.neck.rotation.x) * (bark ? k : slow);
  r.head.rotation.x += (graze * 0.25 - bark * 0.35 - bristle * 0.3 + (moving || graze ? 0 : chew * 0.5) - r.head.rotation.x) * k;
  const look = p.look ?? (moving || graze > 0.5 || alert ? 0 : Math.sin(now * 0.29 + r.root.id * 1.7) * 0.45);
  r.neck.rotation.y += (look * 0.6 - r.neck.rotation.y) * slow;
  r.head.rotation.y += (look * 0.4 - r.head.rotation.y) * slow;
  // Tails: an ox's swings at flies, a goat's flicks, a dog's says what it thinks.
  const wag = p.wag ?? 0, flick = Math.max(0, Math.sin(now * 0.7 + r.root.id)) ** 6;
  const tail = r.kind === 'ox' ? Math.sin(now * 1.7 + r.root.id) * (0.12 + 0.5 * flick) : r.kind === 'goat' ? Math.sin(now * 22) * 0.45 * flick : Math.sin(now * (wag ? 15 : 3) + r.root.id) * (0.08 + 0.45 * wag) * (1 - alert);
  r.tail.rotation.z += (tail - r.tail.rotation.z) * (1 - Math.exp(-dt * 25));
}

/** The cart that moves: a bed whose wheels turn, a yoke for a pair (they stand at x = ±0.5, z = 3), and sacks to show or hide. */
export function makeWagon(): { root: THREE.Group; wheels: THREE.Mesh[]; yoke: THREE.Mesh; load: THREE.Mesh } {
  const root = new THREE.Group(), yoke = prop('yoke'), load = prop('wagonload');
  root.rotation.order = 'YXZ';
  const wheels = [-1, 1].map((s) => { const w = prop('wagonwheel'); w.position.set(s * 0.7, 0.48, 0); return w; });
  root.add(prop('wagon'), yoke, load, ...wheels);
  return { root, wheels, yoke, load };
}

/* ---------------------------------------------------------------- predators */

export type PredatorKind = 'wolf' | 'cat';

export interface PredatorRig {
  root: THREE.Group;
  /** Everything but the root: rocks with the gait, sinks for a stalk, rolls over when killed. */
  body: THREE.Group;
  /** Hip and shoulder pivots: front left, front right, back left, back right. */
  legs: THREE.Group[];
  /** The joint halfway down each leg. */
  lows: THREE.Group[];
  neck: THREE.Group;
  jaw: THREE.Group;
  tail: THREE.Group;
  /** Unlit, so they catch the eye in the dark. */
  eyes: THREE.Mesh[];
  kind: PredatorKind;
}

/** The tail's modelled rest angle (art/build_models.py TAIL_REST): the game's tail angles are absolute. */
const TAIL_REST: Record<PredatorKind, number> = { wolf: -2.35, cat: -1.9 };
const _ax = new THREE.Vector3(1, 0, 0), _az = new THREE.Vector3(0, 0, 1), _qa = new THREE.Quaternion(), _qb = new THREE.Quaternion();

/**
 * A grey wolf (about 0.8 m at the shoulder) or a sabre-tooth cat (heavier, about 1.1 m, short tail, long fangs),
 * both facing +z (art/build_models.py build_predator), jointed alike so one gait drives either.
 */
export function makePredator(rng: () => number, kind: PredatorKind, black = false): PredatorRig {
  const wolf = kind === 'wolf';
  const tint = wolf ? (black ? 0x857c74 : [0xffffff, 0xe4e2de, 0xf0e8dc][Math.floor(rng() * 3)]) : 0xffffff;
  const inst = instance(wolf ? 'wolf' : 'sabrecat', { [kind]: tint }, {
    fl: 'frontUpper.L', fr: 'frontUpper.R', bl: 'backUpper.L', br: 'backUpper.R',
    flL: 'frontLower.L', frL: 'frontLower.R', blL: 'backLower.L', brL: 'backLower.R',
    neck: 'neck', jaw: 'jaw', tail: 'tail',
  });
  const P = inst.proxies;
  // The tail is set like the old one, as absolute angles from straight up; the bone turns by the difference.
  const tail = new THREE.Group();
  tail.rotation.x = TAIL_REST[kind];
  const rest = TAIL_REST[kind];
  const base = inst.root.updateMatrixWorld;
  inst.root.updateMatrixWorld = (force?: boolean) => {
    // Old: Rx(x)·Rz(z) on a tail pointing up. Modelled: Rx(rest) on one pointing up. So the bone turns by Rx(x)·Rz(z)·Rx(-rest).
    P.tail.quaternion.setFromAxisAngle(_ax, tail.rotation.x).multiply(_qa.setFromAxisAngle(_az, tail.rotation.z)).multiply(_qb.setFromAxisAngle(_ax, -rest));
    base(force);
  };
  inst.root.scale.setScalar(wolf ? (black ? 1.22 : 0.95 + rng() * 0.15) : 1.05);
  const eyes = [inst.meshes.peyes];
  return { root: inst.root, body: inst.body, legs: [P.fl, P.fr, P.bl, P.br], lows: [P.flL, P.frL, P.blL, P.brL], neck: P.neck, jaw: P.jaw, tail, eyes, kind };
}

export interface PredatorPose {
  /** 0..1: belly to the ground, head low and level: stalking. */
  crouch?: number;
  /** 0..1: forelegs reaching, chest up: the spring at the end of a charge. */
  lunge?: number;
  /** Head down at a kill, tearing. */
  eat?: boolean;
  /** 0..1: lying on its side, dead. */
  dead?: number;
  /** 0..1: jaws open in a snarl. */
  snarl?: number;
}

/**
 * Walk: diagonal pairs. Run (`gallop`): a bounding gait, forelegs and hindlegs in near-pairs, the body rocking and
 * floating between strides. Each lower leg folds back as its upper leg swings forward, so the paws lift clear.
 */
export function animatePredator(r: PredatorRig, t: number, moving: boolean, gallop: number, dt: number, p: PredatorPose = {}): void {
  const k = 1 - Math.exp(-dt * 14);
  const g = moving ? gallop : 0, w = moving ? 1 - gallop : 0;
  const cr = p.crouch ?? 0, lunge = p.lunge ?? 0, dead = p.dead ?? 0;
  const ws = Math.sin(t) * 0.55;
  const walk = [ws, -ws, -ws, ws];
  const bound = [Math.sin(t) * 0.95, Math.sin(t - 0.35) * 0.95, Math.sin(t + Math.PI * 0.9) * 0.95, Math.sin(t + Math.PI * 0.9 - 0.35) * 0.95];
  // A stalk splays the legs out under a lowered body; a lunge throws the forelegs out ahead and the hindlegs back.
  const crouchHip = [-0.55, -0.55, 0.6, 0.6], crouchLow = [1.1, 1.1, -1.15, -1.15];
  const lungeHip = [-1.25, -1.15, 0.7, 0.75];
  r.legs.forEach((l, i) => {
    const front = i < 2;
    const swing = walk[i] * w * (1 - cr * 0.4) + bound[i] * g;
    const hip = swing + crouchHip[i] * cr + lungeHip[i] * lunge + (dead ? (front ? -0.5 : 0.4) * dead : 0);
    l.rotation.x += (hip - l.rotation.x) * k;
    const fold = front ? Math.max(0, -swing) * 1.3 : -Math.max(0, swing) * 1.0;
    const low = fold * (moving ? 1 : 0) + crouchLow[i] * cr + (front ? 0.2 : -0.2) * lunge;
    r.lows[i].rotation.x += (low - r.lows[i].rotation.x) * k;
  });
  const H = r.kind === 'wolf' ? 0.66 : 0.78;
  const bob = Math.max(0, Math.sin(t - 0.9)) * 0.12 * g + (moving ? Math.abs(Math.cos(t)) * 0.025 * w : 0);
  // The body turns about the ground between its paws, so on its side it has to come UP by half its own thickness (and
  // across, to lie where it stood). Lowering it instead buried it.
  const y = bob - cr * H * 0.38 + lunge * 0.12 + dead * (r.kind === 'wolf' ? 0.24 : 0.2);
  r.body.position.y += (y - r.body.position.y) * k;
  r.body.position.x += (dead * H * 0.75 - r.body.position.x) * k;
  const pitch = Math.sin(t + 0.6) * 0.1 * g - lunge * 0.28;
  r.body.rotation.x += (pitch - r.body.rotation.x) * k;
  r.body.rotation.z += (dead * Math.PI * 0.5 - r.body.rotation.z) * k;
  // Head: up and alert at rest, level and low on the stalk, down to tear at a kill.
  const now = performance.now() / 1000;
  const head = p.eat ? 0.95 + Math.sin(now * 5) * 0.12 : cr > 0.1 ? 0.3 * cr : moving ? 0.15 + 0.15 * g : -0.15 + Math.sin(now * 0.5 + r.root.id) * 0.08;
  r.neck.rotation.x += (head - r.neck.rotation.x) * k;
  r.neck.rotation.y += ((moving || p.eat ? 0 : Math.sin(now * 0.31 + r.root.id) * 0.4) - r.neck.rotation.y) * Math.min(1, dt * 3);
  const jawOpen = Math.max(p.snarl ?? 0, p.eat ? 0.3 + 0.3 * Math.sin(now * 10) : 0, lunge * 0.8);
  r.jaw.rotation.x += (jawOpen * 0.6 - r.jaw.rotation.x) * k;
  // Tail: low and swaying at a walk, out straight behind on the run and the stalk; a cat's twitches when it stalks.
  const tailX = r.kind === 'wolf' ? (g > 0.3 || cr > 0.3 ? -1.55 : -2.35) : -1.9 + cr * 0.2;
  r.tail.rotation.x += (tailX - r.tail.rotation.x) * k;
  // The lit eyes go out (and come back with the next one this body is used for).
  r.eyes[0].visible = dead < 0.5;
  r.tail.rotation.z = Math.sin(now * (cr > 0.3 ? 7 : 1.6) + r.root.id) * (cr > 0.3 ? 0.18 : 0.25) * (1 - dead);
}

/* ---------------------------------------------------------------- items */

export type ItemKind = 'stick' | 'spear' | 'meat' | 'cooked' | 'digstick' | 'sheaf' | 'bread' | 'pot' | 'stylus' | 'tablet' | 'copper' | 'ore'
  | 'sword' | 'bronzesword' | 'ironspear' | 'bogiron' | 'iron' | 'torch' | 'club' | 'copperaxe' | 'rock';

type ItemPart = [geo: THREE.BufferGeometry, color: number, pos?: [number, number, number], rot?: [number, number, number], scale?: [number, number, number]];

/** The plain carried things, each built as one mesh with its colours in its vertices: carrying costs one draw, not ten. */
const ITEM_PARTS: Partial<Record<ItemKind, () => ItemPart[]>> = {
  stick: () => [[new THREE.CylinderGeometry(0.02, 0.026, 0.9, 7), 0x7a5434, [0, 0, 0.25], [Math.PI / 2, 0, 0]]],
  // a flint blade is flat
  spear: () => [
    [new THREE.CylinderGeometry(0.0155, 0.019, 2.2, 8), 0x8a6239, [0, 0.4, 0]],
    [new THREE.ConeGeometry(0.048, 0.22, 4), 0x384152, [0, 1.6, 0], undefined, [1, 1, 0.45]],
  ],
  digstick: () => [
    [new THREE.CylinderGeometry(0.019, 0.023, 1.5, 7), 0x7a5434, [0, 0.2, 0]],
    [new THREE.ConeGeometry(0.034, 0.22, 4), 0x384152, [0, -0.65, 0], [Math.PI, 0, 0]],
  ],
  sheaf: () => Array.from({ length: 5 }, (_, i): ItemPart[] => [
    [new THREE.CylinderGeometry(0.012, 0.012, 0.6, 3), 0xc9a95a, [0, 0, 0.2], [Math.PI / 2 + (i - 2) * 0.08, 0, (i - 2) * 0.08]],
    [new THREE.ConeGeometry(0.035, 0.14, 4), 0xe2bd55, [(i - 2) * 0.025, 0, 0.55], [Math.PI / 2, 0, 0]],
  ]).flat(),
  bread: () => [[new THREE.CylinderGeometry(0.17, 0.19, 0.06, 8), 0xc08a4a, [0, 0, 0.12], [Math.PI / 2, 0, 0]]],
  stylus: () => [[new THREE.CylinderGeometry(0.018, 0.025, 0.4, 4), 0xb59a5a, [0, 0, 0.15], [Math.PI / 2, 0, 0]]],
  tablet: () => [[new THREE.BoxGeometry(0.26, 0.05, 0.34), 0xa8784e, [0, 0.05, 0.14], [-0.9, 0, 0]]],
  copper: () => [[new THREE.BoxGeometry(0.12, 0.08, 0.28), 0xc8743a, [0, 0, 0.13]]],
  ore: () => [[new THREE.DodecahedronGeometry(0.13, 0), 0x3f8a6a, [0, 0, 0.13]]],
  meat: () => joint(0xa8363b),
  cooked: () => joint(0x6b3a1e),
};
function joint(c: number): ItemPart[] {
  return [
    [new THREE.IcosahedronGeometry(0.17, 0), c, [0, 0, 0.1], undefined, [1, 0.8, 1.3]],
    [new THREE.CylinderGeometry(0.03, 0.03, 0.25, 4), 0xeee6d2, [0, 0, 0.32], [Math.PI / 2, 0, 0]],
  ];
}
const itemGeos = new Map<ItemKind, THREE.BufferGeometry>();
let itemMat: THREE.MeshLambertMaterial | null = null;
/** Parts, each with its own colour and place, baked into one geometry with the colours in its vertices. */
function weld(parts: ItemPart[]): THREE.BufferGeometry {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  const list = parts.map(([g, c, pos = [0, 0, 0], rot = [0, 0, 0], sc = [1, 1, 1]]) => {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    flat.deleteAttribute('uv');
    flat.applyMatrix4(m4.compose(new THREE.Vector3(...pos), q.setFromEuler(e.set(...rot)), new THREE.Vector3(...sc)));
    col.setHex(c);
    const n = flat.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
    flat.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return flat;
  });
  const geo = mergeGeometries(list, false)!;
  list.forEach((x) => x.dispose());
  return geo;
}
function weldMat(): THREE.MeshLambertMaterial {
  if (!itemMat) {
    itemMat = surface(new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, flatShading: true }), 'scenery', true);
    sharedMats.add(itemMat);
  }
  return itemMat;
}
function weldedItem(kind: ItemKind, parts: () => ItemPart[]): THREE.Mesh {
  let geo = itemGeos.get(kind);
  if (!geo) {
    geo = weld(parts());
    geo.userData.shared = true;
    itemGeos.set(kind, geo);
  }
  const m = new THREE.Mesh(geo, weldMat());
  m.castShadow = kind !== 'sheaf';
  m.receiveShadow = true;
  return m;
}

export function makeItem(kind: ItemKind): THREE.Object3D {
  const g = new THREE.Group();
  const parts = ITEM_PARTS[kind];
  if (parts) {
    g.add(weldedItem(kind, parts));
  } else if (kind === 'pot') {
    const p = makePot(Math.random, 0.6);
    p.position.set(0, -0.15, 0.12);
    g.add(p);
  } else if (kind === 'sword' || kind === 'bronzesword') {
    g.add(prop(kind === 'sword' ? 'sword_iron' : 'sword_bronze'));
  } else if (kind === 'club' || kind === 'copperaxe') {
    g.add(prop(kind === 'club' ? 'club' : 'axe_copper'));
  } else if (kind === 'rock') {
    const c = prop('flake0', 0x4a5058);
    c.scale.setScalar(0.42);
    g.add(c);
  } else if (kind === 'ironspear') {
    g.add(prop('spear_iron'));
  } else if (kind === 'torch') {
    const s = mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.7, 5), 0x4a3420);
    s.rotation.x = Math.PI / 2;
    s.position.z = 0.2;
    g.add(s);
    for (const [h, w, c] of [[0.42, 0.11, 0xff7a1a], [0.26, 0.07, 0xffd070]] as const) {
      const f = glow(new THREE.ConeGeometry(w, h, 6), c);
      f.rotation.x = Math.PI / 2;
      f.position.z = 0.5 + h / 2;
      g.add(f);
    }
  } else if (kind === 'iron') {
    g.add(prop('bloom'));
  } else if (kind === 'bogiron') {
    const c = prop('bog0');
    c.scale.setScalar(0.2);
    c.position.z = 0.12;
    g.add(c);
  }
  return g;
}

export function setHeld(r: HumanRig, kind: ItemKind | null): void {
  r.hand.clear();
  r.hand.userData.long = kind === 'spear' || kind === 'ironspear';
  r.hand.userData.blade = kind === 'sword' || kind === 'bronzesword';
  // The spear of the time is half as long again as a person. Yours stays one you can throw.
  if (kind === 'ironspear' && here.id === 'aegean' && !r.root.userData.you) r.hand.add(prop('spear_long'));
  else if (kind) r.hand.add(makeItem(kind));
}

/** Give them a round shield on the left arm and a helmet (or take them away). */
export function setArmour(r: HumanRig, kind: 'raider' | 'city' | 'hoplite' | 'laconian' | null, helmet = true): void {
  r.shield.clear();
  r.helm.clear();
  if (kind === 'city' && here.id === 'aegean') kind = 'hoplite';
  if (r.hair) showPart(r.hair, !(kind && kind !== 'raider' && helmet)); // a close cap: the hair is tucked up inside
  if (!kind) return;
  r.shield.rotation.y = 1.25;
  r.shield.add(prop(`shield_${kind}`));
  if (helmet) r.helm.add(prop(`helm_${kind}`));
}

/* ---------------------------------------------------------------- nature */

/** The wood of a tree or bush, and its leaves. */
function plant(g: THREE.Group, name: string, tint: number): void {
  g.add(prop(name, tint), prop(name + '_leaf', tint));
}

/** `kind`: which tree a roll of 0..1 gives, in this land (world.ts). */
export function makeTree(rng: () => number, pick: (roll: number) => string = (r) => (r < 0.55 ? 'pine' : 'broad')): THREE.Group {
  const g = new THREE.Group();
  const kind = pick(rng());
  const name = `${kind}${Math.floor(rng() * 3)}_hi`, tint = VARY[Math.floor(rng() * VARY.length)];
  if (kind === 'palm') g.add(prop(name, tint)); else plant(g, name, tint); // a palm's leaflets are blades, not a picture
  g.scale.setScalar(0.85 + rng() * 0.6);
  g.rotation.y = rng() * 6;
  return g;
}

/** A boulder about `size` across its middle, tinted `color` (rocks are baked in light greys). */
export function makeRock(rng: () => number, size = 1, color = 0x8a857c): THREE.Mesh {
  const r = prop(`rock${Math.floor(rng() * 4)}_hi`, new THREE.Color(color).multiplyScalar(1.25));
  r.scale.set(size * (1 + rng() * 0.4), size * (0.75 + rng() * 0.35), size * (1 + rng() * 0.4));
  r.rotation.set((rng() - 0.5) * 0.8, rng() * 6, (rng() - 0.5) * 0.8);
  return r;
}

export function makeBush(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  plant(g, `bush${Math.floor(rng() * 3)}_hi`, VARY[Math.floor(rng() * VARY.length)]);
  const s = 0.9 + rng() * 0.4, turn = rng() * 6;
  for (const b of g.children) { b.scale.setScalar(s); b.rotation.y = turn; }
  return g;
}

/** Shards: knapped flakes and crystals, tinted. Flat-faceted, so they glint. */
function shardMesh(name: string, color: number): THREE.Mesh {
  const m = new THREE.Mesh(propGeo(name), propMat(color));
  m.castShadow = false;
  m.receiveShadow = true;
  return m;
}

export function makeFlintRock(rng: () => number): { root: THREE.Group; shards: THREE.Group } {
  const root = new THREE.Group();
  root.add(makeRock(rng, 0.75, 0x6d6a66));
  const shards = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const s = shardMesh(`flake${i % 3}`, 0x3d434e);
    s.position.set((rng() - 0.5) * 0.6, rng() * 0.12, (rng() - 0.5) * 0.6); // rooted in the stone
    s.rotation.set((rng() - 0.5) * 0.9, rng() * 6, (rng() - 0.5) * 0.9);
    shards.add(s);
  }
  root.add(shards);
  return { root, shards };
}

/** A whole skin spread on the ground, hair up, ~1.7 m long. */
/** Somewhere to sleep: dry grass pressed flat, or (once somebody can work them soft) a hide. */
export const makeBed = (hides: boolean, i: number): THREE.Mesh => (hides ? makeHide(i) : prop(`grassbed${i % 2}`, 0xffffff, true));
export const makeHide = (i: number): THREE.Mesh => prop(`hide${i % 2}`, [0xffffff, 0xb8a090, 0xe0c8a8][i % 3], false, 'fur');

export function makeStickPile(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const m = prop(`sticks${Math.floor(rng() * 2)}_hi`);
  m.castShadow = false; // small props near the ground: their shadows cost a pass and show little
  g.add(m);
  g.rotation.y = rng() * 6;
  return g;
}

export function makeGrassTuft(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const m = prop(`grass${Math.floor(rng() * 2)}_hi`, VARY[Math.floor(rng() * VARY.length)], true);
  m.castShadow = false;
  m.scale.setScalar(0.9 + rng() * 0.3);
  g.add(m);
  return g;
}

/* ---------------------------------------------------------------- deer */

export interface DeerRig {
  root: THREE.Group;
  body: THREE.Group;
  legs: THREE.Group[];
  neck: THREE.Group;
}

export function makeDeer(rng: () => number): DeerRig {
  const inst = instance(rng() < 0.5 ? 'deer_stag' : 'deer_doe', {}, {
    fl: 'frontUpper.L', fr: 'frontUpper.R', bl: 'backUpper.L', br: 'backUpper.R',
    flL: 'frontLower.L', frL: 'frontLower.R', blL: 'backLower.L', brL: 'backLower.R', neck: 'neck',
  });
  const P = inst.proxies;
  const legs = [P.fl, P.fr, P.bl, P.br];
  const lows = [P.flL, P.frL, P.blL, P.brL];
  // Joints below the hip fold while a leg swings forward, so the gait reads as a step, not a pendulum.
  const base = inst.root.updateMatrixWorld;
  inst.root.updateMatrixWorld = (force?: boolean) => {
    legs.forEach((l, i) => (lows[i].rotation.x = Math.max(0, -l.rotation.x) * (i < 2 ? 1.6 : 0.9)));
    base(force);
  };
  inst.root.scale.setScalar(0.9 + rng() * 0.25);
  return { root: inst.root, body: inst.body, legs, neck: P.neck };
}

/* ---------------------------------------------------------------- fire */

export interface FireRig {
  root: THREE.Group;
  logs: THREE.Group;
  flames: THREE.Group;
  flameMeshes: THREE.Mesh[];
  light: THREE.PointLight;
  glow: THREE.Mesh;
}

let disc: THREE.DataTexture | null = null;
/** White fading to nothing at the edge: pools of light on the ground. Shared.
 *  Built pixel by pixel, not drawn on a 2D canvas: Safari/WebKit keeps a canvas premultiplied, and un-premultiplying its
 *  nearly clear pixels on upload gave them random saturated colours, which showed as coloured speckles in the cave's floor pool. */
export function softDisc(): THREE.DataTexture {
  if (disc) return disc;
  const n = 128, px = new Uint8Array(n * n * 4).fill(255);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const d = Math.min(1, Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / (n / 2));
      px[(y * n + x) * 4 + 3] = Math.round(((Math.cos(d * Math.PI) + 1) / 2) ** 1.5 * 255);
    }
  }
  disc = new THREE.DataTexture(px, n, n);
  disc.minFilter = THREE.LinearMipmapLinearFilter;
  disc.magFilter = THREE.LinearFilter;
  disc.generateMipmaps = true;
  disc.needsUpdate = true;
  return disc;
}

/** A sheet that always turns to face the eye (about its foot), with fire drawn on it. */
const FLAME_GEO = (() => { const g = new THREE.PlaneGeometry(1, 1, 1, 6); g.translate(0, 0.5, 0); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.5, 0), 1.2); g.userData.shared = true; return g; })();
let flame: THREE.ShaderMaterial | null = null;
function fireMat(): THREE.ShaderMaterial {
  if (flame) return flame;
  flame = new THREE.ShaderMaterial({
    uniforms: { uTime: air.uTime },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vSeed;
      void main() {
        vUv = uv;
        vec4 base = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vSeed = fract(base.x * 3.7 + base.z * 5.3) * 40.0;
        vec3 up = vec3(0.0, 1.0, 0.0), side = normalize(cross(up, cameraPosition - base.xyz));
        // Seen from above, the flames lean toward the eye a little, so they never thin to a line.
        vec3 eye = normalize(cameraPosition - base.xyz), rise = normalize(up - eye * max(0.0, eye.y) * 0.6);
        vec3 w = base.xyz + side * position.x * length(modelMatrix[0].xyz) + rise * position.y * length(modelMatrix[1].xyz);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; varying vec2 vUv; varying float vSeed;
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), u.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), u.x), u.y); }
      void main() {
        float t = uTime * 1.7 + vSeed, y = vUv.y;
        vec2 p = vec2(vUv.x * 3.6 + vSeed, y * 2.4 - t * 1.5);
        float a = n(p) * 0.5 + n(p * 2.1 + vec2(0.0, -t * 0.7)) * 0.32 + n(p * 4.3 + vec2(1.7, -t * 1.6)) * 0.18;
        // Round and wide at the foot, narrowing to tongues that lick from side to side and break off at the top.
        float x = (vUv.x - 0.5) * 2.0 + (a - 0.5) * 1.5 * y + sin(t * 1.3 + y * 3.0) * 0.14 * y;
        float wide = 0.78 * pow(max(0.0, 1.0 - y), 0.8) * sqrt(smoothstep(-0.02, 0.26, y));
        float f = 1.0 - abs(x) / max(0.02, wide);
        f = f * 0.9 - y * 0.35 + (a - 0.48) * (0.9 + y * 2.4);
        f *= smoothstep(1.0, 0.7, y);
        float al = smoothstep(0.02, 0.45, f);
        if (al < 0.01) discard;
        vec3 c = mix(vec3(0.75, 0.07, 0.004), vec3(1.0, 0.25, 0.015), smoothstep(0.02, 0.4, f));
        c = mix(c, vec3(1.0, 0.5, 0.09), smoothstep(0.35, 0.95, f));
        gl_FragColor = vec4(c * (0.7 + 0.75 * smoothstep(0.1, 0.9, f)) * al, al * 0.5);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  sharedMats.add(flame);
  return flame;
}

export function makeFire(rng: () => number): FireRig {
  const root = new THREE.Group();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const s = makeRock(rng, 0.2, 0x75706a);
    s.position.set(Math.cos(a) * 0.8, 0.08, Math.sin(a) * 0.8);
    root.add(s);
  }
  const logs = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const l = mesh(new THREE.CylinderGeometry(0.07, 0.09, 1.1, 5), 0x5a3b22);
    const a = (i / 4) * Math.PI * 2;
    l.position.set(Math.cos(a) * 0.2, 0.38, Math.sin(a) * 0.2);
    l.rotation.set(Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6);
    logs.add(l);
  }
  const tuft = mesh(new THREE.IcosahedronGeometry(0.22, 0), 0xc4ad55);
  tuft.position.y = 0.12;
  tuft.scale.y = 0.5;
  logs.add(tuft);
  logs.visible = false;
  root.add(logs);

  const flames = new THREE.Group();
  const flameMeshes: THREE.Mesh[] = [];
  // A few tongues at different depths, so the fire has some thickness as you walk round it.
  for (const [x, z, w, h] of [[0, 0, 1.15, 1.75], [0.2, 0.12, 0.75, 1.15], [-0.18, 0.16, 0.7, 1.05], [0.02, -0.2, 0.8, 1.3]]) {
    const f = new THREE.Mesh(FLAME_GEO, fireMat());
    f.position.set(x, 0.06, z);
    const g = new THREE.Group(); // the game scales and turns the mesh; its size is its own
    g.scale.set(w, h, w);
    g.add(f);
    f.renderOrder = 5;
    flames.add(g);
    flameMeshes.push(f);
  }
  flames.visible = false;
  root.add(flames);

  const g = new THREE.Mesh(
    new THREE.CircleGeometry(3.6, 24),
    new THREE.MeshBasicMaterial({ color: 0xff7a2a, map: softDisc(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  g.rotation.x = -Math.PI / 2;
  g.position.y = 0.06;
  root.add(g);

  const light = new THREE.PointLight(0xff8a3d, 0, 22, 1.4);
  light.position.y = 1.2;
  light.castShadow = true;
  light.shadow.mapSize.set(512, 512);
  root.add(light);
  return { root, logs, flames, flameMeshes, light, glow: g };
}

/* ---------------------------------------------------------------- cave */

/**
 * The cave in the hill: a ring of boulders round a mouth you can see into. Inside, rock walls and an earth floor take
 * the daylight at the opening and go dark further in. `ground(x, z)`: the height of the land there, local to the cave,
 * so the floor follows the hill as it climbs inside.
 */
export function makeCave(rng: () => number, ground: (x: number, z: number) => number = () => 0): THREE.Group {
  const g = new THREE.Group();
  const R = 2.9, DEEP = 0.95; // the mouth's radius, its rim tucked in behind the ring of boulders; how far in, in radii
  const lip = new THREE.Color(0x6c645a), floorLip = new THREE.Color(0x5b4c3d), dark = new THREE.Color(0x0a0908);
  const fade = (z: number) => THREE.MathUtils.smoothstep(-z / (R * DEEP), 0.08, 0.85);
  // Walls and roof: the back half of a dome, its faces turned inward, a little lumpy so it reads as rock.
  const wall = new THREE.SphereGeometry(R, 28, 14, Math.PI, Math.PI, 0, Math.PI / 2).toNonIndexed();
  const p = wall.getAttribute('position') as THREE.BufferAttribute, col: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i) * DEEP;
    const k = 1 + 0.07 * Math.sin(x * 2.3 + y * 1.7) * Math.cos(z * 2.9 - y * 1.1) + 0.04 * Math.sin(x * 5.1 - z * 4.3);
    p.setXYZ(i, x * k, y * k, z * k);
    c.copy(lip).lerp(dark, fade(z));
    col.push(c.r, c.g, c.b);
  }
  for (let i = 0; i < p.count; i += 3) { // turn the faces inward
    const ax = p.getX(i + 1), ay = p.getY(i + 1), az = p.getZ(i + 1);
    p.setXYZ(i + 1, p.getX(i + 2), p.getY(i + 2), p.getZ(i + 2));
    p.setXYZ(i + 2, ax, ay, az);
    for (let j = 0; j < 3; j++) { const t = col[(i + 1) * 3 + j]; col[(i + 1) * 3 + j] = col[(i + 2) * 3 + j]; col[(i + 2) * 3 + j] = t; }
  }
  wall.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  wall.deleteAttribute('normal'); wall.deleteAttribute('uv');
  const shell = mergeVertices(wall);
  shell.computeVertexNormals();
  const walls = new THREE.Mesh(shell, propMat(0xffffff));
  walls.castShadow = walls.receiveShadow = true;
  g.add(walls);
  // The floor: trodden earth over the land, which climbs as the hill does.
  const RINGS = 8, ARC = 20, fp: number[] = [], fc: number[] = [], idx: number[] = [];
  for (let r = 0; r <= RINGS; r++) {
    for (let a = 0; a <= ARC; a++) {
      const rr = (r / RINGS) * R * 1.02, ang = Math.PI + (a / ARC) * Math.PI;
      const x = Math.cos(ang) * rr, z = Math.sin(ang) * rr * DEEP;
      fp.push(x, ground(x, z) + 0.03 + 0.2 * fade(z), z); // the land is drawn coarser than this: stay above it
      c.copy(floorLip).lerp(dark, fade(z));
      fc.push(c.r, c.g, c.b);
      if (r < RINGS && a < ARC) {
        const i0 = r * (ARC + 1) + a, i1 = i0 + ARC + 1;
        idx.push(i0, i0 + 1, i1, i0 + 1, i1 + 1, i1);
      }
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
  fg.setAttribute('color', new THREE.Float32BufferAttribute(fc, 3));
  fg.setIndex(idx);
  fg.computeVertexNormals();
  const floorMat = propMat(0xffffff).clone();
  floorMat.polygonOffset = true; floorMat.polygonOffsetFactor = -2; floorMat.polygonOffsetUnits = -2;
  const floor = new THREE.Mesh(fg, floorMat);
  floor.receiveShadow = true;
  g.add(floor);
  for (let i = 0; i <= 10; i++) {
    const a = -0.15 + (i / 10) * (Math.PI + 0.3);
    const r = makeRock(rng, 0.9 + rng() * 0.5, i % 2 ? 0x7a7268 : 0x857c70);
    r.position.set(Math.cos(a) * 3.1, Math.sin(a) * 3.0, -0.2);
    g.add(r);
  }
  for (let i = 0; i < 6; i++) {
    const r = makeRock(rng, 1.4 + rng() * 0.8, 0x7a7268);
    r.position.set((rng() - 0.5) * 7, 3 + rng() * 1.5, -1.5 - rng() * 2);
    g.add(r);
  }
  // Hands pressed in red ochre on the boulders beside the way in, where the light still reaches.
  g.updateMatrixWorld(true);
  const rocks = g.children.filter((o) => o !== walls && o !== floor);
  const ray = new THREE.Raycaster();
  const ochre = new THREE.MeshLambertMaterial({ color: 0x8a2f1a, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  // In clusters, a little over life size (a print spreads), so from a few paces they read as hands and not as blood.
  const hands: [number, number, number, number][] = [
    [-2.15, 1.5, 0.16, 1.3], [-1.95, 1.12, -0.35, 1.15], [-2.3, 1.2, 0.5, 1.2], [-2.0, 1.75, -0.1, 1.05], [-2.4, 1.62, 0.3, 0.95],
    [2.2, 1.35, -0.2, 1.25], [2.05, 1.0, 0.25, 1.1], [2.35, 1.6, -0.45, 1.0],
  ];
  for (const [x, y, turn, size] of hands) {
    // From in front of the mouth toward the rock beside it, outward and a little in.
    ray.set(new THREE.Vector3(x * 0.55, y, 2.4), new THREE.Vector3(x * 0.45, 0, -2.6).normalize());
    const hit = ray.intersectObjects(rocks, true)[0];
    if (!hit?.face) continue;
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    const hand = new THREE.Mesh(handPrint(), ochre);
    hand.position.copy(hit.point).addScaledVector(n, 0.01);
    hand.lookAt(hit.point.clone().add(n));
    hand.rotateZ(turn + (x > 0 ? 0.3 : 0));
    hand.scale.set(x > 0 ? -size : size, size, 1); // a right hand on that side
    g.add(hand);
  }
  return g;
}

let handGeo: THREE.BufferGeometry | null = null;
/** A left hand, palm and spread fingers, about 19 cm tall, lying flat on xy facing +z. */
function handPrint(): THREE.BufferGeometry {
  if (handGeo) return handGeo;
  const blob = (cx: number, cy: number, rx: number, ry: number, rot: number) => {
    const s = new THREE.Shape();
    s.absellipse(cx, cy, rx, ry, 0, Math.PI * 2, false, rot);
    return s;
  };
  const parts = [
    blob(0, -0.035, 0.048, 0.055, 0), // palm
    blob(-0.058, -0.012, 0.014, 0.038, 0.85), // thumb
    blob(-0.032, 0.05, 0.011, 0.034, 0.18),
    blob(-0.008, 0.062, 0.011, 0.04, 0.04),
    blob(0.017, 0.058, 0.011, 0.037, -0.08),
    blob(0.039, 0.04, 0.01, 0.029, -0.25),
  ];
  handGeo = mergeGeometries(parts.map((s) => new THREE.ShapeGeometry(s, 10)));
  return handGeo;
}

/* ---------------------------------------------------------------- settlement */

/** Pole-and-hide hut. The doorway faces +z; rotate the group to aim it. */
export function makeHut(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop(`hut${Math.floor(rng() * 3)}`));
  return g;
}

/** A frame for stretching hides to dry. */
export function makeRack(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('rack', VARY[Math.floor(rng() * VARY.length)]));
  return g;
}

/** One sharpened stake of a palisade wall. */
export function makeStake(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop(`stake${Math.floor(rng() * 2)}`));
  g.rotation.set(0, rng() * 6, 0);
  g.children[0].rotation.z = (rng() - 0.5) * 0.08;
  return g;
}

/* ---------------------------------------------------------------- farming (Epoch II) */

/** Wild einkorn: a clump of thin stalks with heavy golden heads. */
export function makeWildGrain(rng: () => number): THREE.Group {
  const g = new THREE.Group(), parts: ItemPart[] = [];
  for (let i = 0; i < 7; i++) {
    const h = 0.7 + rng() * 0.35;
    const x = (rng() - 0.5) * 0.5, z = (rng() - 0.5) * 0.5;
    parts.push([cyl(0.012, 0.02, h, 3), 0x9a9a48, [x, h / 2, z]]);
    parts.push([new THREE.ConeGeometry(0.045, 0.2, 4), 0xd9b552, [x, h + 0.08, z], [(rng() - 0.5) * 0.6, 0, (rng() - 0.5) * 0.6]]);
  }
  const m = new THREE.Mesh(weld(parts), weldMat()); // one draw a clump, not fourteen
  m.receiveShadow = true;
  g.add(m);
  return g;
}

/** A lump of wet clay on the bank. */
export function makeClayLump(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const c = mesh(lumpy(new THREE.IcosahedronGeometry(0.28 + rng() * 0.12, 1), 0.05, rng() * 9), [0x9a5a3a, 0xa8643f, 0x8c5034][i], false);
    c.scale.y = 0.55;
    c.position.set((rng() - 0.5) * 0.6, 0.1, (rng() - 0.5) * 0.6);
    g.add(c);
  }
  return g;
}

export interface FieldRig {
  root: THREE.Group;
  /** Where each plant stands in the plot, its height and lean. */
  spots: { x: number; z: number; h: number; tilt: number }[];
  /** Its place in the shared grain, once something grows here. */
  slot: number;
}

const STALK_GEO = new THREE.CylinderGeometry(0.018, 0.026, 1, 3);
STALK_GEO.translate(0, 0.5, 0);
const HEAD_GEO = new THREE.ConeGeometry(0.06, 0.22, 4);

const ROWS = 4, PER_ROW = 7, PLANTS = ROWS * PER_ROW;

/** All the grain of a town stands in two instanced meshes, however many fields there are. */
class Grain {
  private stalks!: THREE.InstancedMesh;
  private heads!: THREE.InstancedMesh;
  private free: number[] = [];
  private used = 0;
  private room = 0;

  constructor(private parent: THREE.Object3D) { this.grow(32); }

  private grow(room: number): void {
    const make = (geo: THREE.BufferGeometry, old?: THREE.InstancedMesh) => {
      const m = new THREE.InstancedMesh(geo, old?.material ?? surface(new THREE.MeshLambertMaterial({ flatShading: true }), 'blade'), room * PLANTS);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * PLANTS * 3), 3);
      if (old) { m.instanceMatrix.array.set(old.instanceMatrix.array); m.instanceColor.array.set(old.instanceColor!.array); old.removeFromParent(); old.dispose(); }
      m.count = this.used * PLANTS;
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false; // it spreads over the whole town
      this.parent.add(m);
      return m;
    };
    this.stalks = make(STALK_GEO, this.stalks);
    this.heads = make(HEAD_GEO, this.heads);
    this.room = room;
  }

  set(f: FieldRig, g: number): void {
    if (f.slot < 0) {
      if (g <= 0.01) return;
      f.slot = this.free.pop() ?? this.used++;
      if (this.used > this.room) this.grow(this.room * 2);
    }
    f.root.updateMatrix();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), ripe = Math.max(0, (g - 0.6) / 0.4);
    const stalk = GREEN.clone().lerp(GOLD, ripe), head = HEAD_G.clone().lerp(HEAD_Y, ripe);
    const bare = g <= 0.01, h = Math.max(0.001, g * 1.15), hs = bare ? 0 : g > 0.45 ? (g - 0.45) / 0.55 : 0.001;
    f.spots.forEach((s, i) => {
      const at = f.slot * PLANTS + i;
      e.set(s.tilt, 0, s.tilt * 0.7);
      q.setFromEuler(e);
      m.compose(new THREE.Vector3(s.x, 0.08, s.z), q, bare ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(1, s.h * h, 1)).premultiply(f.root.matrix);
      this.stalks.setMatrixAt(at, m);
      const top = new THREE.Vector3(0, s.h * h + 0.08, 0).applyQuaternion(q).add(new THREE.Vector3(s.x, 0, s.z));
      m.compose(top, q, new THREE.Vector3(hs, hs, hs)).premultiply(f.root.matrix);
      this.heads.setMatrixAt(at, m);
      this.stalks.setColorAt(at, stalk);
      this.heads.setColorAt(at, head);
    });
    for (const im of [this.stalks, this.heads]) { im.count = this.used * PLANTS; im.instanceMatrix.needsUpdate = true; im.instanceColor!.needsUpdate = true; }
    if (bare) { this.free.push(f.slot); f.slot = -1; }
  }
}
const grains = new WeakMap<THREE.Object3D, Grain>();

/** A tilled plot: furrowed soil, and grain that grows with `setFieldGrowth`. Put it where it belongs before anything grows on it. */
export function makeField(rng: () => number, size = 3): FieldRig {
  const root = new THREE.Group();
  const soil = mesh(lumpy(new THREE.BoxGeometry(size, 0.12, size, 4, 1, 4), 0.03, rng() * 9), 0x5e432c, false);
  soil.position.y = 0.02;
  root.add(soil);
  for (let r = 0; r < ROWS; r++) {
    const f = mesh(new THREE.BoxGeometry(size * 0.94, 0.06, 0.12), 0x4a3422, false);
    f.position.set(0, 0.09, -size / 2 + (r + 0.5) * (size / ROWS));
    root.add(f);
  }
  const spots: FieldRig['spots'] = [];
  for (let r = 0; r < ROWS; r++) for (let i = 0; i < PER_ROW; i++) {
    spots.push({
      x: -size / 2 + ((i + 0.5) / PER_ROW) * size + (rng() - 0.5) * 0.12,
      z: -size / 2 + (r + 0.5) * (size / ROWS) + (rng() - 0.5) * 0.12,
      h: 0.85 + rng() * 0.3,
      tilt: (rng() - 0.5) * 0.25,
    });
  }
  return { root, spots, slot: -1 };
}

const GREEN = new THREE.Color(0x6f9a3a), GOLD = new THREE.Color(0xd8b24a), HEAD_G = new THREE.Color(0x7fa040), HEAD_Y = new THREE.Color(0xe2bd55);
/** 0 = bare soil, 1 = ripe and golden. */
export function setFieldGrowth(f: FieldRig, g: number): void {
  const p = f.root.parent;
  if (!p) return;
  let grain = grains.get(p);
  if (!grain) grains.set(p, grain = new Grain(p));
  grain.set(f, g);
}

/** Saddle quern: a flat grinding stone with a hand stone on top. */
export function makeQuern(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('quern'));
  g.rotation.y = (rng() - 0.5) * 0.4;
  return g;
}

/** Round mud granary with a thatched cone roof. */
export function makeGranary(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('granary', VARY[Math.floor(rng() * VARY.length)]));
  return g;
}

/** Clay storage pot. */
export function makePot(rng: () => number, s = 1): THREE.Mesh {
  const p = prop('pot', new THREE.Color([0xa8643f, 0x9a5a3a, 0xb8734a][Math.floor(rng() * 3)]).multiplyScalar(1.2));
  p.scale.setScalar(s);
  p.rotation.y = rng() * 6;
  return p;
}

/** Rectangular mud-brick house with a flat roof and a dark doorway. The doorway faces +z. */
export function makeHouse(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop(`house${Math.floor(rng() * 3)}`));
  return g;
}

/* ---------------------------------------------------------------- town (Epoch III) */

/** A rock streaked with green malachite: copper ore. The streaks are the part you dig out. */
export function makeOreRock(rng: () => number): { root: THREE.Group; shards: THREE.Group } {
  const root = new THREE.Group();
  root.add(makeRock(rng, 0.85, 0x6e6458));
  const shards = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const s = shardMesh(`crystal${i % 3}`, [0x3a9a6e, 0x4ab884, 0x2e8058][i % 3]);
    s.position.set((rng() - 0.5) * 1.0, 0.3 + rng() * 0.25, (rng() - 0.5) * 1.0);
    s.rotation.set((rng() - 0.5) * 0.8, rng() * 6, (rng() - 0.5) * 0.8);
    shards.add(s);
  }
  root.add(shards);
  return { root, shards };
}

/** The town storehouse: a long mud-brick hall on a raised platform, with steps up to the door (+z). */
export function makeStorehouse(_rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('storehouse'));
  return g;
}

/** A clay furnace: a squat dome with a glowing mouth and a chimney. */
export function makeFurnace(_rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('furnace'));
  const mouth = glow(new THREE.CircleGeometry(0.28, 12), 0xff7a2a);
  mouth.position.set(0, 0.3, 0.62);
  g.add(mouth);
  g.userData.mouth = mouth;
  return g;
}

/* ---------------------------------------------------------------- Epoch IV (art/build_epoch4.py) */

/** A shaft furnace for iron, with its bellows; `userData.mouth` glows while it is worked. */
export function makeBloomery(): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('bloomery'));
  const mouth = glow(new THREE.CircleGeometry(0.17, 12), 0xffa24a);
  mouth.position.set(0, 0.24, 0.5);
  g.add(mouth);
  g.userData.mouth = mouth;
  return g;
}

let brazierN = 0;
/** A watch-fire on legs: coals by day, flames (`userData.flames`) once it is lit. */
export function makeBrazier(): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('brazier'));
  const flames = new THREE.Group();
  const f = makeFlame(brazierN++);
  f.scale.setScalar(0.36);
  f.position.y = 1.02;
  flames.add(f);
  g.add(flames);
  g.userData.flames = flames;
  return g;
}

export const makeShip = (): THREE.Mesh => prop('ship');
/** The house of tablets after the fire: the same footprint as makeArchive. */
export const makeArchiveRuin = (): THREE.Mesh => prop('archive_burnt');
export const makeWellPit = (): THREE.Mesh => prop('well_pit');
export const makeWell = (): THREE.Mesh => prop('well');
/* What the years to 430 BCE build. The pier runs out along +z from the shore with its deck at y 0; ships point +z. */
export const makeCouncil = (): THREE.Mesh => prop('council');
export const makeBarracks = (): THREE.Mesh => prop('barracks');
export const makeTrophy = (): THREE.Mesh => prop('trophy');
export const makeStele = (): THREE.Mesh => prop('stele');
export const makePier = (): THREE.Mesh => prop('pier');
export const makeTrader = (): THREE.Mesh => prop('trader');
/* ---------------------------------------------------------------- Epoch V (art/build_epoch5.py, which says where each has its origin) */
export type Place5 = 'acropolis' | 'temple' | 'stoa' | 'fountain' | 'cistern' | 'cistern_lid' | 'sickbed' | 'ward_roof' | 'bema' | 'pyre' | 'gate_tower' | 'quay'
  | 'shack0' | 'shack1' | 'tent0' | 'tent1' | 'farm_burnt' | 'jar_black' | 'jar_red' | 'handcart' | 'handcart_wheel' | 'shutter' | 'doorleaf' | 'voyager' | 'gangway'
  | 'aqueduct' | 'aqueduct_end' | 'library' | 'warehouse' | 'road_slab' | 'milestone';
export const make5 = (name: Place5): THREE.Mesh => prop(name);
/** The city across the bay, ~38 m wide, with 8 m of foundations below y 0. */
export const makeRival = (): THREE.Mesh => prop('rival');

const flameMat = new THREE.MeshBasicMaterial({ vertexColors: true });
/** One of three sheets of fire, ~2.4 m tall, unlit: it is its own light. */
function makeFlame(i: number): THREE.Mesh { return new THREE.Mesh(propGeo(`flame${i % 3}`), flameMat); }

/** Fire along the front and roof of the house of tablets, sized for makeArchive at scale 1. The game scales each tongue. */
export function makeBlaze(): THREE.Group {
  const g = new THREE.Group();
  for (const [x, y, z] of [[-3.4, 0.3, 3], [-1.6, 0.3, 3.1], [2.1, 0.3, 3], [3.8, 0.3, 2.9], [-4, 3, 1], [-2.2, 3.1, -0.6], [-0.2, 3.1, 1.6], [1.6, 3.1, -0.4], [3.6, 3, 1.2], [0.6, 3.1, -1.6]]) {
    const tongue = makeFlame(g.children.length);
    tongue.position.set(x, y, z);
    tongue.rotation.y = g.children.length * 2.1;
    g.add(tongue);
  }
  return g;
}

export const makeRubble = (i: number): THREE.Mesh => prop(`rubble${i % 2}`);
/** The torn end of the city wall: full height at -x, stepping down to nothing at +x. */
export const makeWallEnd = (): THREE.Mesh => prop('wall_end');

/** A cake of bog ore in black mud. */
export function makeBogIron(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop(rng() < 0.5 ? 'bog0' : 'bog1'));
  g.rotation.y = rng() * 6;
  return g;
}

/** Two-wheeled cart with solid plank wheels. */
export function makeCart(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop(rng() < 0.6 ? 'cart0' : 'cart1'));
  return g;
}

/** A stepped mud-brick temple with a shrine on top. */
export function makeZiggurat(_rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('ziggurat'));
  g.userData.height = 7.8;
  return g;
}

/** A house of tablets: a long low hall with a colonnade of wooden posts and shelves of tablets under the eaves. */
export function makeArchive(_rng: () => number): THREE.Group {
  const g = new THREE.Group();
  g.add(prop('archive'));
  return g;
}

/* ---------------------------------------------------------------- 2879 */

export interface PortalRig { root: THREE.Group; ring: THREE.Mesh; disc: THREE.Mesh; arcs: THREE.Mesh[]; light: THREE.PointLight }

/** The time gate's far end: a ring of light that tears open, spits the traveler out, and collapses. */
export function makePortal(): PortalRig {
  const root = new THREE.Group();
  const ring = glow(new THREE.TorusGeometry(1.6, 0.09, 8, 48), 0x9ff8ff);
  root.add(ring);
  const tex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.35, 'rgba(160,250,255,0.9)');
    rg.addColorStop(0.8, 'rgba(40,140,200,0.5)'); rg.addColorStop(1, 'rgba(0,40,80,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
    return canvasTexture(c);
  })();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 40),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
  );
  root.add(disc);
  const arcs: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const a = glow(new THREE.TorusGeometry(1.75 + i * 0.12, 0.035, 4, 32, 1.6 + i * 0.5), i === 2 ? 0xe0b04a : 0x5ff3ff);
    root.add(a);
    arcs.push(a);
  }
  const light = new THREE.PointLight(0x7ff6ff, 0, 18, 1.5);
  root.add(light);
  return { root, ring, disc, arcs, light };
}

/** The traveler's pack from 2879: a scuffed case with a cyan strip, dropped where they landed. */
export function makePack(): THREE.Group {
  const g = new THREE.Group();
  const body = mesh(new THREE.BoxGeometry(0.55, 0.32, 0.38), 0x2a3242);
  body.position.y = 0.16;
  body.rotation.y = 0.4;
  g.add(body);
  const strip = glow(new THREE.BoxGeometry(0.56, 0.035, 0.39), 0x5ff3ff);
  strip.position.y = 0.22;
  strip.rotation.y = 0.4;
  g.add(strip);
  const roll = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.6, 6), 0x8a6a48);
  roll.rotation.z = Math.PI / 2;
  roll.rotation.y = 0.4;
  roll.position.set(0.05, 0.4, 0.02);
  g.add(roll);
  return g;
}
