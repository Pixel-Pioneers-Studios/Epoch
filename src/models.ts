import * as THREE from 'three';

const cache = new Map<string, THREE.MeshLambertMaterial>();
/** Materials shared across the whole game. Unloading an interior must never dispose these. */
export const sharedMats = new Set<THREE.Material>();
export function mat(color: number): THREE.MeshLambertMaterial {
  const key = String(color);
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true });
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
  /** Hip pivots. */
  legL: THREE.Group;
  legR: THREE.Group;
  /** Shoulder pivots. */
  armL: THREE.Group;
  armR: THREE.Group;
  /** Held-item mount, on the right forearm. */
  hand: THREE.Group;
  kneeL: THREE.Group;
  kneeR: THREE.Group;
  elbowL: THREE.Group;
  elbowR: THREE.Group;
  chest: THREE.Group;
  head: THREE.Group;
  seed: number;
  cloak?: THREE.Mesh;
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
  if (!m) { m = new THREE.MeshLambertMaterial({ color, flatShading: true, side: THREE.DoubleSide }); coatMats.set(color, m); sharedMats.add(m); }
  return m;
}

let humanSeed = 0;

/* GLB characters built in Blender by art/build_models.py. Bones are driven through "proxy" pivots
 * (plain Groups whose rotation means the same thing it did on the old procedural rig: rotation about
 * the character's own axes at the joint), so all animation code keeps poking legL/kneeR/armR/head. */

const PROTOS = ['traveler', 'tribe_m', 'tribe_f', 'deer_stag', 'deer_doe'] as const;
type ProtoName = (typeof PROTOS)[number];
const protos = new Map<ProtoName, THREE.Object3D>();

/** Load every character model. Must finish before the Game is constructed. */
export async function loadCharacters(): Promise<void> {
  const [{ GLTFLoader }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js')]);
  const loader = new GLTFLoader();
  await Promise.all(PROTOS.map(async (n) => {
    const g = await loader.loadAsync(`${import.meta.env.BASE_URL}models/${n}.glb`);
    g.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.SkinnedMesh;
        m.geometry.userData.shared = true;
        m.userData.matName = (m.material as THREE.Material).name;
      }
    });
    protos.set(n, g.scene);
  }));
}

/** Colours for parts that are not tinted per character. */
const BASE: Record<string, number> = {
  coat: 0x4a5e7c, pants: 0x363f52, boot: 0x24262d, pack: 0x2a3242, glow: 0x5ff3ff,
  eye: 0xffffff, deer: 0xffffff, deyes: 0xffffff, antler: 0xffffff, skin: 0xb07a52, hair: 0x2a1e16, fur: 0x6e4a2e, cloak: 0x8a6a48,
};
const charMats = new Map<string, THREE.Material>();
/** Shared smooth-shaded materials; vertex colours carry the baked AO and paint, `color` tints. */
function charMat(name: string, tint: THREE.Color | number): THREE.Material {
  const c = typeof tint === 'number' ? new THREE.Color(tint) : tint;
  const key = name + ':' + c.getHexString();
  let m = charMats.get(key);
  if (!m) {
    if (name === 'glow') m = new THREE.MeshBasicMaterial({ color: c });
    else {
      const shell = name === 'hair' || name === 'fur' || name === 'cloak' || name === 'coat' || name === 'pants' || name === 'boot';
      m = new THREE.MeshLambertMaterial({ color: c, vertexColors: true, side: shell ? THREE.DoubleSide : THREE.FrontSide });
      // Thin shells would self-shadow in bands if both faces cast; only their inner faces cast.
      m.shadowSide = THREE.BackSide;
    }
    charMats.set(key, m);
    sharedMats.add(m);
  }
  return m;
}

interface Drive { proxy: THREE.Object3D; bone: THREE.Bone; rest: THREE.Quaternion; w: THREE.Quaternion; wi: THREE.Quaternion; scale: boolean }
const _q = new THREE.Quaternion();

/** Clone a prototype under a fresh root, with proxies wired to its bones. */
function instance(name: ProtoName, tints: Record<string, number>, map: Record<string, string>, scaleBones: string[] = []) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const model = cloneSkinned(protos.get(name)!);
  body.add(model);
  const meshes: Record<string, THREE.Mesh> = {};
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mn = m.userData.matName as string;
    m.material = charMat(mn, tints[mn] ?? BASE[mn] ?? 0xffffff);
    m.castShadow = true;
    m.receiveShadow = true;
    meshes[m.name] = m;
  });
  model.updateMatrixWorld(true);
  const drives: Drive[] = [];
  const bones: Record<string, THREE.Bone> = {};
  const proxies: Record<string, THREE.Group> = {};
  for (const [key, boneName] of Object.entries(map)) {
    const bone = model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(boneName)) as THREE.Bone;
    if (!bone) throw new Error('missing bone ' + boneName);
    const w = bone.getWorldQuaternion(new THREE.Quaternion());
    const proxy = new THREE.Group();
    drives.push({ proxy, bone, rest: bone.quaternion.clone(), w, wi: w.clone().invert(), scale: scaleBones.includes(key) });
    bones[key] = bone;
    proxies[key] = proxy;
  }
  const sync = () => {
    for (const d of drives) {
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
  return { root, body, meshes, proxies, mount };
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

export function makeHuman(o: { skin: number; fur: number; hair: number; traveler?: boolean; beard?: boolean; female?: boolean; scale?: number }): HumanRig {
  const seed = ++humanSeed * 1.37;
  const name: ProtoName = o.traveler ? 'traveler' : o.female ? 'tribe_f' : 'tribe_m';
  const map = {
    legL: 'thigh.L', legR: 'thigh.R', kneeL: 'shin.L', kneeR: 'shin.R',
    armL: 'upperarm.L', armR: 'upperarm.R', elbowL: 'forearm.L', elbowR: 'forearm.R',
    chest: 'spine', head: 'head', hand: 'hand.R',
  };
  const inst = instance(name, { skin: o.skin, hair: o.hair, fur: o.fur || 0x6e4a2e }, map, ['chest']);
  if (inst.meshes.beard) inst.meshes.beard.visible = !!o.beard;
  if (inst.meshes.cloak) inst.meshes.cloak.visible = false;
  const P = inst.proxies;
  const hand = inst.mount('hand', new THREE.Vector3(0, -0.075, 0.035));
  if (o.scale) inst.root.scale.setScalar(o.scale);
  return {
    root: inst.root, legL: P.legL, legR: P.legR, kneeL: P.kneeL, kneeR: P.kneeR, armL: P.armL, armR: P.armR,
    elbowL: P.elbowL, elbowR: P.elbowR, hand, chest: P.chest, head: P.head, seed, cloak: inst.meshes.cloak,
  };
}

/** Wrap a tribe member in a scraped-hide cloak (the hide-worker's lesson). */
export function addCloak(r: HumanRig, color = 0x8a6a48): void {
  if (!r.cloak) return;
  r.cloak.visible = true;
  r.cloak.material = charMat('cloak', color);
}

/** Walk cycle. `amt` 0..1 blends from idle to walking; `work` > 0 plays a striking/working motion. */
export function animateHuman(r: HumanRig, t: number, amt: number, dt: number, work = 0): void {
  const k = Math.min(1, dt * 12);
  const ease = (o: THREE.Object3D, v: number) => { o.rotation.x += (v - o.rotation.x) * k; };
  const s = Math.sin(t) * 0.7 * amt, c = Math.cos(t);
  ease(r.legL, s);
  ease(r.legR, -s);
  // Knees bend while the leg swings forward.
  ease(r.kneeL, 0.04 + Math.max(0, -c) * 1.0 * amt);
  ease(r.kneeR, 0.04 + Math.max(0, c) * 1.0 * amt);

  ease(r.armR, work > 0 ? -1.3 + Math.sin(work * 16) * 0.5 : -s * 0.8);
  ease(r.armL, work > 0 ? -1.0 - Math.sin(work * 16) * 0.3 : s * 0.8);
  ease(r.elbowR, work > 0 ? -0.5 : -0.15 - amt * 0.35 - Math.max(0, s) * 0.3);
  ease(r.elbowL, work > 0 ? -0.6 : -0.15 - amt * 0.35 - Math.max(0, -s) * 0.3);

  // Idle life: breathing, a little lean into the walk, glancing around.
  const now = performance.now() / 1000;
  r.chest.scale.y = 1 + Math.sin(now * 1.6 + r.seed) * 0.012 * (1 - amt);
  r.chest.rotation.x += (amt * 0.08 + (work > 0 ? 0.15 : 0) - r.chest.rotation.x) * k;
  const look = (Math.sin(now * 0.37 + r.seed) * 0.35 + Math.sin(now * 0.11 + r.seed * 2) * 0.25) * (1 - amt);
  r.head.rotation.y += (look - r.head.rotation.y) * Math.min(1, dt * 3);
}

/* ---------------------------------------------------------------- items */

export type ItemKind = 'stick' | 'spear' | 'meat' | 'cooked' | 'digstick' | 'sheaf' | 'bread' | 'pot' | 'stylus' | 'tablet' | 'copper' | 'ore';

export function makeItem(kind: ItemKind): THREE.Object3D {
  const g = new THREE.Group();
  if (kind === 'stick') {
    const s = mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 5), 0x7a5434);
    s.rotation.x = Math.PI / 2;
    s.position.z = 0.25;
    g.add(s);
  } else if (kind === 'spear') {
    const shaft = mesh(new THREE.CylinderGeometry(0.035, 0.04, 2.2, 5), 0x8a6239);
    shaft.position.y = 0.4;
    g.add(shaft);
    const tip = mesh(new THREE.ConeGeometry(0.08, 0.3, 4), 0x384152);
    tip.position.y = 1.65;
    g.add(tip);
  } else if (kind === 'digstick') {
    const s = mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.5, 5), 0x7a5434);
    s.position.y = 0.2;
    g.add(s);
    const tip = mesh(new THREE.ConeGeometry(0.05, 0.25, 4), 0x384152);
    tip.rotation.x = Math.PI;
    tip.position.y = -0.65;
    g.add(tip);
  } else if (kind === 'sheaf') {
    for (let i = 0; i < 5; i++) {
      const st = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 3), 0xc9a95a, false);
      st.rotation.set(Math.PI / 2 + (i - 2) * 0.08, 0, (i - 2) * 0.08);
      st.position.z = 0.2;
      g.add(st);
      const hd = mesh(new THREE.ConeGeometry(0.035, 0.14, 4), 0xe2bd55, false);
      hd.rotation.x = Math.PI / 2;
      hd.position.set((i - 2) * 0.025, 0, 0.55);
      g.add(hd);
    }
  } else if (kind === 'bread') {
    const b = mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.06, 8), 0xc08a4a);
    b.rotation.x = Math.PI / 2;
    b.position.z = 0.12;
    g.add(b);
  } else if (kind === 'pot') {
    const p = makePot(Math.random, 0.6);
    p.position.set(0, -0.15, 0.12);
    g.add(p);
  } else if (kind === 'stylus') {
    const s = mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.4, 4), 0xb59a5a);
    s.rotation.x = Math.PI / 2;
    s.position.z = 0.15;
    g.add(s);
  } else if (kind === 'tablet') {
    const t = mesh(new THREE.BoxGeometry(0.26, 0.05, 0.34), 0xa8784e);
    t.rotation.x = -0.9;
    t.position.set(0, 0.05, 0.14);
    g.add(t);
  } else if (kind === 'copper' || kind === 'ore') {
    const c = kind === 'copper'
      ? mesh(new THREE.BoxGeometry(0.12, 0.08, 0.28), 0xc8743a)
      : mesh(new THREE.DodecahedronGeometry(0.13, 0), 0x3f8a6a);
    c.position.z = 0.13;
    g.add(c);
  } else {
    const m = mesh(new THREE.IcosahedronGeometry(0.17, 0), kind === 'meat' ? 0xa8363b : 0x6b3a1e);
    m.scale.set(1, 0.8, 1.3);
    m.position.z = 0.1;
    g.add(m);
    const bone = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.25, 4), 0xeee6d2);
    bone.rotation.x = Math.PI / 2;
    bone.position.z = 0.32;
    g.add(bone);
  }
  return g;
}

export function setHeld(r: HumanRig, kind: ItemKind | null): void {
  r.hand.clear();
  if (kind) r.hand.add(makeItem(kind));
}

/* ---------------------------------------------------------------- nature */

const LEAVES = [0x2f6b35, 0x3d7a3a, 0x2a5e3a, 0x4f8a3c, 0x356f2c];

export function makeTree(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const h = 1.4 + rng() * 1.2;
  const trunk = mesh(new THREE.CylinderGeometry(0.16, 0.28, h, 6), 0x6b4a2f);
  trunk.position.y = h / 2;
  g.add(trunk);
  const leaf = LEAVES[Math.floor(rng() * LEAVES.length)];
  if (rng() < 0.55) {
    for (let i = 0; i < 3; i++) {
      const r = 1.5 - i * 0.38;
      const c = mesh(new THREE.ConeGeometry(r, 1.6, 7), leaf);
      c.position.y = h + 0.5 + i * 0.9;
      c.rotation.y = rng() * 6;
      g.add(c);
    }
  } else {
    const n = 2 + Math.floor(rng() * 2);
    for (let i = 0; i < n; i++) {
      const c = mesh(new THREE.IcosahedronGeometry(1.0 + rng() * 0.5, 0), leaf);
      c.position.set((rng() - 0.5) * 1.1, h + 0.6 + rng() * 0.9, (rng() - 0.5) * 1.1);
      g.add(c);
    }
  }
  g.scale.setScalar(0.85 + rng() * 0.6);
  g.rotation.y = rng() * 6;
  return g;
}

export function makeRock(rng: () => number, size = 1, color = 0x8a857c): THREE.Mesh {
  const r = mesh(new THREE.DodecahedronGeometry(size, 0), color);
  r.scale.set(1 + rng() * 0.4, 0.55 + rng() * 0.3, 1 + rng() * 0.4);
  r.rotation.set(rng(), rng() * 6, rng());
  return r;
}

export function makeBush(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const col = LEAVES[Math.floor(rng() * LEAVES.length)];
  for (let i = 0; i < 3; i++) {
    const b = mesh(new THREE.IcosahedronGeometry(0.35 + rng() * 0.25, 0), col);
    b.position.set((rng() - 0.5) * 0.7, 0.25, (rng() - 0.5) * 0.7);
    g.add(b);
  }
  return g;
}

export function makeFlintRock(rng: () => number): { root: THREE.Group; shards: THREE.Group } {
  const root = new THREE.Group();
  root.add(makeRock(rng, 0.75, 0x6d6a66));
  const shards = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const s = mesh(new THREE.OctahedronGeometry(0.2 + rng() * 0.12, 0), 0x2f3a4c);
    s.scale.y = 1.6;
    s.position.set((rng() - 0.5) * 0.9, 0.45 + rng() * 0.2, (rng() - 0.5) * 0.9);
    s.rotation.set(rng(), rng(), rng());
    shards.add(s);
  }
  root.add(shards);
  return { root, shards };
}

export function makeStickPile(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const s = mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.0 + rng() * 0.3, 5), 0x7a5434);
    s.rotation.set(Math.PI / 2, 0, rng() * 3);
    s.position.y = 0.06 + i * 0.05;
    g.add(s);
  }
  return g;
}

export function makeGrassTuft(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 6; i++) {
    const c = mesh(new THREE.ConeGeometry(0.06, 0.7 + rng() * 0.4, 3), i % 2 ? 0xd8c36a : 0xc4ad55);
    c.position.set((rng() - 0.5) * 0.45, 0.35, (rng() - 0.5) * 0.45);
    c.rotation.set((rng() - 0.5) * 0.5, 0, (rng() - 0.5) * 0.5);
    g.add(c);
  }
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
  const specs: [number, number, number, number][] = [
    [0xff5a14, 0.42, 1.3, 0],
    [0xff9a2a, 0.3, 1.0, 0.1],
    [0xffe27a, 0.16, 0.7, 0.2],
  ];
  for (const [c, r, h, off] of specs) {
    const f = glow(new THREE.ConeGeometry(r, h, 6), c, 0.92);
    f.position.y = h / 2 + 0.05 + off * 0.2;
    flames.add(f);
    flameMeshes.push(f);
  }
  flames.visible = false;
  root.add(flames);

  const g = new THREE.Mesh(
    new THREE.CircleGeometry(3.2, 24),
    new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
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

export function makeCave(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const mouth = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x0d0b0a }),
  );
  mouth.scale.z = 0.45;
  g.add(mouth);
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
  // hand-print cave painting by the entrance
  const paint = new THREE.Mesh(new THREE.CircleGeometry(0.25, 5), new THREE.MeshBasicMaterial({ color: 0x9c3b22 }));
  paint.position.set(-1.2, 1.4, 0.2);
  g.add(paint);
  return g;
}

/* ---------------------------------------------------------------- settlement */

/** Pole-and-hide hut. The doorway faces +z; rotate the group to aim it. */
export function makeHut(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const H = 3.1, R = 2.1;
  const hide = [0x8a6a48, 0x7a5a3c, 0x96764e][Math.floor(rng() * 3)];
  // Cover: a cone with a wedge cut out for the door.
  const gap = 0.75;
  const cover = new THREE.Mesh(
    lumpy(new THREE.ConeGeometry(R, H, 9, 3, true, Math.PI / 2 + gap / 2, Math.PI * 2 - gap), 0.05, rng() * 9),
    coatMat(hide),
  );
  cover.position.y = H / 2;
  cover.castShadow = true;
  cover.receiveShadow = true;
  g.add(cover);
  // Poles poke out of the top.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const p = mesh(cyl(0.035, 0.05, 1.1, 4), 0x5a3b22);
    p.position.set(Math.cos(a) * 0.12, H + 0.25, Math.sin(a) * 0.12);
    p.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    g.add(p);
  }
  // Dark doorway and stones holding the hide down.
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.5), mat(0x120d0a));
  door.position.set(0, 0.75, R * 0.62);
  g.add(door);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.cos(a), Math.sin(a))) < 0.5) continue;
    const s = makeRock(rng, 0.18, 0x7a7268);
    s.position.set(Math.sin(a) * R * 0.98, 0.08, Math.cos(a) * R * 0.98);
    g.add(s);
  }
  return g;
}

/** A frame for stretching hides to dry. */
export function makeRack(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.8, 0.8]) {
    const p = mesh(cyl(0.05, 0.06, 1.9, 5), 0x5a3b22);
    p.position.set(x, 0.95, 0);
    g.add(p);
  }
  const bar = mesh(cyl(0.04, 0.04, 1.8, 5), 0x5a3b22);
  bar.rotation.z = Math.PI / 2;
  bar.position.y = 1.8;
  g.add(bar);
  const h = mesh(lumpy(new THREE.BoxGeometry(1.3, 1.2, 0.04, 2, 2, 1), 0.04, rng() * 9), 0x9a7a52);
  h.position.y = 1.15;
  g.add(h);
  return g;
}

/** One sharpened stake of a palisade wall. */
export function makeStake(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const h = 2.2 + rng() * 0.5;
  const s = mesh(cyl(0.13, 0.15, h, 5), 0x6b4a2f);
  s.position.y = h / 2;
  g.add(s);
  const tip = mesh(new THREE.ConeGeometry(0.13, 0.35, 5), 0x7a5434);
  tip.position.y = h + 0.17;
  g.add(tip);
  g.rotation.z = (rng() - 0.5) * 0.08;
  return g;
}

/* ---------------------------------------------------------------- farming (Epoch II) */

/** Wild einkorn: a clump of thin stalks with heavy golden heads. */
export function makeWildGrain(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) {
    const h = 0.7 + rng() * 0.35;
    const x = (rng() - 0.5) * 0.5, z = (rng() - 0.5) * 0.5;
    const s = mesh(cyl(0.012, 0.02, h, 3), 0x9a9a48, false);
    s.position.set(x, h / 2, z);
    g.add(s);
    const head = mesh(new THREE.ConeGeometry(0.045, 0.2, 4), 0xd9b552, false);
    head.position.set(x, h + 0.08, z);
    head.rotation.set((rng() - 0.5) * 0.6, 0, (rng() - 0.5) * 0.6);
    g.add(head);
  }
  return g;
}

/** A lump of wet clay on the bank. */
export function makeClayLump(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const c = mesh(lumpy(new THREE.IcosahedronGeometry(0.28 + rng() * 0.12, 1), 0.05, rng() * 9), [0x9a5a3a, 0xa8643f, 0x8c5034][i]);
    c.scale.y = 0.55;
    c.position.set((rng() - 0.5) * 0.6, 0.1, (rng() - 0.5) * 0.6);
    g.add(c);
  }
  return g;
}

export interface FieldRig {
  root: THREE.Group;
  stalks: THREE.InstancedMesh;
  heads: THREE.InstancedMesh;
  soil: THREE.Mesh;
}

const STALK_GEO = new THREE.CylinderGeometry(0.018, 0.026, 1, 3);
STALK_GEO.translate(0, 0.5, 0);
const HEAD_GEO = new THREE.ConeGeometry(0.06, 0.22, 4);

/** A tilled plot: furrowed soil plus two instanced meshes of grain (2 draw calls), grown with `setFieldGrowth`. */
export function makeField(rng: () => number, size = 3): FieldRig {
  const root = new THREE.Group();
  const soil = mesh(lumpy(new THREE.BoxGeometry(size, 0.12, size, 4, 1, 4), 0.03, rng() * 9), 0x5e432c, false);
  soil.position.y = 0.02;
  root.add(soil);
  for (let r = 0; r < 4; r++) {
    const f = mesh(new THREE.BoxGeometry(size * 0.94, 0.06, 0.12), 0x4a3422, false);
    f.position.set(0, 0.09, -size / 2 + (r + 0.5) * (size / 4));
    root.add(f);
  }
  const rows = 4, per = 7, n = rows * per;
  const stalks = new THREE.InstancedMesh(STALK_GEO, new THREE.MeshLambertMaterial({ color: 0x6f9a3a, flatShading: true }), n);
  const heads = new THREE.InstancedMesh(HEAD_GEO, new THREE.MeshLambertMaterial({ color: 0x7fa040, flatShading: true }), n);
  const spots: { x: number; z: number; h: number; tilt: number }[] = [];
  for (let r = 0; r < rows; r++) for (let i = 0; i < per; i++) {
    spots.push({
      x: -size / 2 + ((i + 0.5) / per) * size + (rng() - 0.5) * 0.12,
      z: -size / 2 + (r + 0.5) * (size / rows) + (rng() - 0.5) * 0.12,
      h: 0.85 + rng() * 0.3,
      tilt: (rng() - 0.5) * 0.25,
    });
  }
  stalks.userData.spots = spots;
  for (const im of [stalks, heads]) { im.castShadow = true; im.receiveShadow = true; root.add(im); }
  const rig = { root, stalks, heads, soil };
  setFieldGrowth(rig, 0);
  return rig;
}

const GREEN = new THREE.Color(0x6f9a3a), GOLD = new THREE.Color(0xd8b24a), HEAD_G = new THREE.Color(0x7fa040), HEAD_Y = new THREE.Color(0xe2bd55);
/** 0 = bare soil, 1 = ripe and golden. */
export function setFieldGrowth(f: FieldRig, g: number): void {
  const spots = f.stalks.userData.spots as { x: number; z: number; h: number; tilt: number }[];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const h = Math.max(0.001, g * 1.15);
  spots.forEach((s, i) => {
    e.set(s.tilt, 0, s.tilt * 0.7);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(s.x, 0.08, s.z), q, new THREE.Vector3(1, s.h * h, 1));
    f.stalks.setMatrixAt(i, m);
    const top = new THREE.Vector3(0, s.h * h + 0.08, 0).applyQuaternion(q).add(new THREE.Vector3(s.x, 0, s.z));
    const hs = g > 0.45 ? (g - 0.45) / 0.55 : 0.001;
    m.compose(top, q, new THREE.Vector3(hs, hs, hs));
    f.heads.setMatrixAt(i, m);
  });
  f.stalks.instanceMatrix.needsUpdate = true;
  f.heads.instanceMatrix.needsUpdate = true;
  const ripe = Math.max(0, (g - 0.6) / 0.4);
  (f.stalks.material as THREE.MeshLambertMaterial).color.copy(GREEN).lerp(GOLD, ripe);
  (f.heads.material as THREE.MeshLambertMaterial).color.copy(HEAD_G).lerp(HEAD_Y, ripe);
  f.stalks.visible = f.heads.visible = g > 0.01;
}

/** Saddle quern: a flat grinding stone with a hand stone on top. */
export function makeQuern(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const base = mesh(lumpy(new THREE.BoxGeometry(1.0, 0.22, 0.55, 2, 1, 2), 0.03, rng() * 9), 0x8a857c);
  base.position.y = 0.11;
  g.add(base);
  const hand = mesh(new THREE.CapsuleGeometry(0.09, 0.3, 2, 6), 0x6d6a66);
  hand.rotation.z = Math.PI / 2;
  hand.position.set(0.1, 0.3, 0);
  g.add(hand);
  return g;
}

/** Round mud granary with a thatched cone roof. */
export function makeGranary(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const wall = mesh(lumpy(cyl(1.05, 1.2, 2.0, 9), 0.04, rng() * 9), 0xa8805a);
  wall.position.y = 1.0;
  g.add(wall);
  const roof = mesh(lumpy(new THREE.ConeGeometry(1.45, 1.3, 9), 0.05, rng() * 9), 0xc9a95a);
  roof.position.y = 2.6;
  g.add(roof);
  const hatch = mesh(new THREE.BoxGeometry(0.5, 0.6, 0.08), 0x4a3422, false);
  hatch.position.set(0, 1.3, 1.12);
  g.add(hatch);
  return g;
}

/** Clay storage pot. */
export function makePot(rng: () => number, s = 1): THREE.Mesh {
  const pts = [[0.001, 0], [0.22, 0.03], [0.3, 0.22], [0.27, 0.42], [0.16, 0.52], [0.18, 0.58]].map(([x, y]) => new THREE.Vector2(x * s, y * s));
  const p = mesh(new THREE.LatheGeometry(pts, 8), [0xa8643f, 0x9a5a3a, 0xb8734a][Math.floor(rng() * 3)]);
  return p;
}

/** Rectangular mud-brick house with a flat roof and a dark doorway. The doorway faces +z. */
export function makeHouse(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const w = 3.6 + rng() * 1.2, d = 3.0 + rng() * 0.8, h = 2.3;
  const wall = mesh(lumpy(new THREE.BoxGeometry(w, h, d, 3, 2, 3), 0.04, rng() * 9), [0xb08a62, 0xa47e58, 0xbc9670][Math.floor(rng() * 3)]);
  wall.position.y = h / 2;
  g.add(wall);
  const roof = mesh(new THREE.BoxGeometry(w + 0.3, 0.25, d + 0.3), 0x7a5a3c);
  roof.position.y = h + 0.1;
  g.add(roof);
  for (let i = 0; i < 4; i++) {
    const beam = mesh(cyl(0.06, 0.06, 0.5, 4), 0x5a3b22);
    beam.rotation.x = Math.PI / 2;
    beam.position.set(-w / 2 + 0.4 + (i * (w - 0.8)) / 3, h - 0.2, d / 2 + 0.18);
    g.add(beam);
  }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.6), mat(0x120d0a));
  door.position.set(0, 0.8, d / 2 + 0.03);
  g.add(door);
  return g;
}

/* ---------------------------------------------------------------- town (Epoch III) */

/** A rock streaked with green malachite: copper ore. The streaks are the part you dig out. */
export function makeOreRock(rng: () => number): { root: THREE.Group; shards: THREE.Group } {
  const root = new THREE.Group();
  root.add(makeRock(rng, 0.85, 0x6e6458));
  const shards = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    const s = mesh(new THREE.DodecahedronGeometry(0.16 + rng() * 0.1, 0), [0x2f8a62, 0x3fa577, 0x246e4e][i % 3]);
    s.position.set((rng() - 0.5) * 1.0, 0.4 + rng() * 0.25, (rng() - 0.5) * 1.0);
    s.rotation.set(rng(), rng(), rng());
    shards.add(s);
  }
  root.add(shards);
  return { root, shards };
}

/** The town storehouse: a long mud-brick hall on a raised platform, with steps up to the door (+z). */
export function makeStorehouse(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const base = mesh(lumpy(new THREE.BoxGeometry(6.4, 0.5, 4.8, 3, 1, 3), 0.03, rng() * 9), 0x9c7a56);
  base.position.y = 0.25;
  g.add(base);
  const wall = mesh(lumpy(new THREE.BoxGeometry(5.6, 2.8, 4.0, 4, 2, 3), 0.04, rng() * 9), 0xb89268);
  wall.position.y = 0.5 + 1.4;
  g.add(wall);
  const roof = mesh(new THREE.BoxGeometry(6.0, 0.3, 4.4), 0x7a5a3c);
  roof.position.y = 3.45;
  g.add(roof);
  for (let i = 0; i < 3; i++) {
    const step = mesh(new THREE.BoxGeometry(1.6, 0.17, 0.4), 0x9c7a56);
    step.position.set(0, 0.08 + i * 0.17, 2.4 + 0.75 - i * 0.35);
    g.add(step);
  }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.9), mat(0x120d0a));
  door.position.set(0, 0.5 + 0.95, 2.02);
  g.add(door);
  // Sacks and jars stacked against the front wall.
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1;
    const p = makePot(rng, 1.1);
    p.position.set(side * (1.4 + (i % 2) * 0.7), 0.5, 2.15);
    g.add(p);
  }
  return g;
}

/** A clay furnace: a squat dome with a glowing mouth and a chimney. */
export function makeFurnace(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const body = mesh(lumpy(new THREE.SphereGeometry(0.9, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0.05, rng() * 9), 0x9a5a3a);
  body.scale.y = 1.25;
  g.add(body);
  const chimney = mesh(lumpy(cyl(0.22, 0.32, 0.8, 6, true), 0.02, rng() * 9), 0x8c5034);
  chimney.position.y = 1.35;
  g.add(chimney);
  const mouth = glow(new THREE.CircleGeometry(0.3, 8), 0xff7a2a);
  mouth.position.set(0, 0.32, 0.84);
  g.add(mouth);
  g.userData.mouth = mouth;
  return g;
}

/** Two-wheeled cart with solid plank wheels. */
export function makeCart(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const bed = mesh(new THREE.BoxGeometry(1.2, 0.12, 1.8), 0x7a5434);
  bed.position.y = 0.7;
  g.add(bed);
  for (const x of [-0.62, 0.62]) {
    const rail = mesh(new THREE.BoxGeometry(0.06, 0.3, 1.8), 0x6b4a2f);
    rail.position.set(x, 0.9, 0);
    g.add(rail);
    const wheel = mesh(cyl(0.48, 0.48, 0.1, 10), 0x5a3b22);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(x * 1.12, 0.48, 0);
    g.add(wheel);
  }
  const pole = mesh(cyl(0.04, 0.04, 1.6, 4), 0x6b4a2f);
  pole.rotation.x = Math.PI / 2 - 0.25;
  pole.position.set(0, 0.5, 1.55);
  g.add(pole);
  if (rng() < 0.6) {
    for (let i = 0; i < 3; i++) {
      const sack = mesh(lumpy(new THREE.IcosahedronGeometry(0.28, 0), 0.04, rng() * 9), 0xc9b08a);
      sack.position.set((rng() - 0.5) * 0.6, 0.95, -0.5 + i * 0.5);
      g.add(sack);
    }
  }
  return g;
}

/** A stepped mud-brick temple with a shrine on top. */
export function makeZiggurat(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const tiers = [[13, 2.2], [9.5, 2.0], [6.5, 1.8], [3.6, 1.8]];
  let y = 0;
  tiers.forEach(([w, h], i) => {
    const t = mesh(lumpy(new THREE.BoxGeometry(w, h, w * 0.85, 4, 1, 4), 0.05, rng() * 9), [0xb08a62, 0xa47e58, 0xbc9670, 0xc9a27a][i]);
    t.position.y = y + h / 2;
    g.add(t);
    y += h;
  });
  const stair = mesh(new THREE.BoxGeometry(1.8, 0.4, 7.5), 0x9c7a56);
  stair.position.set(0, y * 0.45, 13 * 0.85 / 2 + 0.6);
  stair.rotation.x = Math.atan2(y * 0.9, 7.5); // low end at the front
  g.add(stair);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.4), mat(0x120d0a));
  door.position.set(0, y - 1.8 + 0.7, 3.6 * 0.85 / 2 + 0.02);
  g.add(door);
  g.userData.height = y;
  return g;
}

/** A house of tablets: a long low hall with a colonnade of wooden posts and shelves of tablets under the eaves. */
export function makeArchive(rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const wall = mesh(lumpy(new THREE.BoxGeometry(9, 3, 5, 4, 2, 3), 0.04, rng() * 9), 0xc0a07a);
  wall.position.y = 1.5;
  g.add(wall);
  const roof = mesh(new THREE.BoxGeometry(10.4, 0.35, 7.2), 0x7a5a3c);
  roof.position.set(0, 3.2, 0.9);
  g.add(roof);
  for (let i = 0; i < 6; i++) {
    const post = mesh(cyl(0.12, 0.14, 3.0, 6), 0x6b4a2f);
    post.position.set(-4.6 + i * 1.84, 1.5, 4.2);
    g.add(post);
  }
  // Shelves either side of the door.
  for (let i = 0; i < 4; i++) {
    const sx = i < 2 ? -2.4 : 2.4, row = i % 2;
    const shelf = mesh(new THREE.BoxGeometry(3.2, 0.08, 0.5), 0x5a3b22);
    shelf.position.set(sx, 0.9 + row * 0.8, 2.75);
    g.add(shelf);
    for (let k = 0; k < 6; k++) {
      const t = mesh(new THREE.BoxGeometry(0.28, 0.36, 0.08), 0xa8784e, false);
      t.position.set(sx - 1.3 + k * 0.52, 1.13 + row * 0.8, 2.75);
      t.rotation.z = (rng() - 0.5) * 0.2;
      g.add(t);
    }
  }
  const door = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.0), mat(0x120d0a));
  door.position.set(0, 1.0, 2.52);
  g.add(door);
  return g;
}
