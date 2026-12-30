/**
 * Props for the opening cutscene's war: a whole city (streets, low-rise, towers, cars, lamps, an overpass),
 * machine infantry and walkers, human soldiers and civilians, fighter jets, and the effects they share
 * (tracers, missiles, explosions, smoke). Procedural geometry only; the people are the traveler model, re-dressed.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as M from './models';
import { makeBlock, cityTime, type Block } from './citykit';
import { canvasTexture } from './canvas-texture';

export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ================================================================ materials and sprites */

const texCache = new Map<string, THREE.Texture>();

/** Soft round glow for sprites: white core fading out. Tinted by the sprite's colour. */
export function glowTex(): THREE.Texture {
  let t = texCache.get('glow');
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  // The way light really falls off, all but gone long before the edge: a gentler slope shows its rim as a disc in the dark.
  for (let i = 0; i <= 24; i++) { const u = i / 24; rg.addColorStop(u, `rgba(255,255,255,${(Math.exp(-u * u * 14) * 0.75 + 0.25 * (1 - u) ** 4) * (1 - u * u)})`); }
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  t = canvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set('glow', t);
  return t;
}

/** A ball of fire: ragged, white in the middle, dying to red at the edges. */
function blastTex(): THREE.Texture {
  let t = texCache.get('blast');
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, r = rng(8);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const a = r() * 6.28, d = r() ** 0.7 * 38, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, rad = 7 + r() * 17 * (1 - d / 60), hot = 1 - d / 42;
    const rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, `rgba(255,${120 + hot * 120},${30 + hot * 130},0.34)`); rg.addColorStop(1, 'rgba(160,30,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  }
  t = canvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set('blast', t);
  return t;
}

/** Seconds, for every flame there is. */
const flameT = { value: 0 };
const WHITE = new THREE.Color(0xffffff);
const flameGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.42, 0);
/** A standing fire about `size` m tall: tongues of it climbing a card that turns to face you. */
export function flame(size: number, seed = Math.random() * 50): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(flameGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: flameT, uSeed: { value: seed }, uOn: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() {
      vUv = uv;
      vec4 o = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float s = length(modelMatrix[0].xyz);
      vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - o.xyz));
      o.xyz += (side * position.x + vec3(0.0, position.y, 0.0)) * s;
      gl_Position = projectionMatrix * viewMatrix * o;
    }`,
    fragmentShader: /* glsl */ `uniform float uT, uSeed, uOn; varying vec2 vUv;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        vec2 p = vec2((vUv.x - 0.5) * 2.0, vUv.y);
        vec2 q = vec2(p.x * 2.2 + uSeed, p.y * 2.6 - uT * 1.9);
        float f = n(q) * 0.5 + n(q * 2.1 + 7.0) * 0.3 + n(q * 4.3 - uT) * 0.2;
        p.x += (n(vec2(uSeed, p.y * 2.0 - uT * 1.4)) - 0.5) * p.y * 0.9;
        float wide = 0.72 * (1.0 - p.y * 0.75), body = 1.0 - abs(p.x) / max(0.05, wide);
        float heat = clamp(body * 1.15 + f * 1.1 - 0.35 - p.y * 1.25, 0.0, 1.0) * smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.75, abs(vUv.x - 0.5) * 2.0);
        vec3 c = mix(vec3(0.9, 0.09, 0.01), vec3(2.4, 0.75, 0.1), smoothstep(0.1, 0.5, heat));
        c = mix(c, vec3(3.6, 2.3, 0.9), smoothstep(0.5, 0.95, heat));
        gl_FragColor = vec4(c * uOn, smoothstep(0.02, 0.35, heat));
      }`,
  }));
  m.scale.setScalar(size);
  m.frustumCulled = false;
  return m;
}
export const burn = (t: number): void => { flameT.value = t; };

/** A soft lumpy puff for smoke (normal blending). */
function puffTex(): THREE.Texture {
  let t = texCache.get('puff');
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = rng(5);
  for (let i = 0; i < 14; i++) {
    const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 50, rad = 22 + r() * 26;
    const rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, 'rgba(255,255,255,0.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  }
  t = canvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  texCache.set('puff', t);
  return t;
}

/**
 * Windows: a 16 x 32 grid of panes, some lit, whole floors blacked out. Box UVs are scaled per building
 * so one pane is always the same size in the world (WIN_U x WIN_V), whatever the building's size.
 */
const WIN_U = 2.4, WIN_V = 3.4;
function windowTex(seed: number, lit: string[], chance: number): THREE.Texture {
  const key = `win${seed}`;
  let t = texCache.get(key);
  if (t) return t;
  const r = rng(seed);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 32; y++) {
    const floorLit = r() < 0.7;
    for (let x = 0; x < 16; x++) {
      if (!floorLit || r() > chance) continue;
      g.fillStyle = lit[Math.floor(r() * lit.length)];
      g.globalAlpha = 0.35 + r() * 0.65;
      g.fillRect(x * 16 + 4, y * 16 + 4, 9, 8);
    }
  }
  // Row 0, column 0 stays black: anything that should have no windows maps there.
  g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, 16, 16);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  texCache.set(key, t);
  return t;
}

/** A shop front: a dark frame, glazing bars, a lit interior fading up, a sign band along the top. */
function shopTex(): THREE.Texture {
  let t = texCache.get('shop');
  if (t) return t;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, 128, 64);
  g.fillStyle = '#cfcfcf'; g.fillRect(4, 3, 120, 9);
  const lg = g.createLinearGradient(0, 16, 0, 60);
  lg.addColorStop(0, 'rgba(150,150,150,1)'); lg.addColorStop(1, 'rgba(70,70,70,1)');
  g.fillStyle = lg;
  g.fillRect(6, 16, 34, 44); g.fillRect(46, 16, 22, 48); g.fillRect(74, 16, 48, 44);
  g.fillStyle = '#0a0a0a';
  for (const x of [23, 98]) g.fillRect(x, 16, 2, 44);
  g.fillRect(6, 36, 34, 2); g.fillRect(74, 36, 48, 2);
  t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  texCache.set('shop', t);
  return t;
}

export function sprite(color: number, scale: number, opacity = 1, additive = true): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex(), color, transparent: true, opacity, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  }));
  s.scale.setScalar(scale);
  return s;
}

export const basic = (color: number, opacity = 1, additive = false) => new THREE.MeshBasicMaterial({
  color, transparent: opacity < 1 || additive, opacity, depthWrite: !additive && opacity >= 1,
  blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, side: THREE.DoubleSide,
});


/* ================================================================ effects: tracers, smoke, explosions, missiles */

const UP = new THREE.Vector3(0, 0, 1);

/** Bolts of light flying from A to B: gunfire, cannon, machine lasers. One instanced mesh, coloured per bolt. */
export class Bolts {
  mesh: THREE.InstancedMesh;
  private live: { a: THREE.Vector3; b: THREE.Vector3; t: number; dur: number; len: number; w: number; col: THREE.Color; hit?: () => void }[] = [];
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private d = new THREE.Vector3(); private s = new THREE.Vector3();
  constructor(scene: THREE.Scene, private max = 400) {
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), basic(0xffffff, 1, true), max);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, new THREE.Color());
    scene.add(this.mesh);
  }
  fire(a: THREE.Vector3, b: THREE.Vector3, color: number, speed = 160, len = 2.5, w = 0.12, hit?: () => void): void {
    if (this.live.length >= this.max) this.live.shift();
    const dur = a.distanceTo(b) / speed;
    this.live.push({ a: a.clone(), b: b.clone(), t: 0, dur, len, w, col: new THREE.Color(color), hit });
  }
  update(dt: number): void {
    let n = 0;
    this.live = this.live.filter((x) => {
      x.t += dt;
      if (x.t >= x.dur) { x.hit?.(); return false; }
      return true;
    });
    for (const x of this.live) {
      this.p.copy(x.a).lerp(x.b, x.t / x.dur);
      this.d.copy(x.b).sub(x.a).normalize();
      this.q.setFromUnitVectors(UP, this.d);
      this.s.set(x.w, x.w, x.len);
      this.mesh.setMatrixAt(n, this.m4.compose(this.p, this.q, this.s));
      this.mesh.setColorAt(n, x.col);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

interface Puff { s: THREE.Sprite; age: number; life: number; grow: number; rise: number; base: number; op: number; vx: number; vz: number }

/** Smoke puffs and fireballs from a fixed pool of sprites. */
export class Fx {
  private smoke: Puff[] = []; private fire: Puff[] = [];
  private si = 0; private fi = 0;
  light: THREE.PointLight;
  private lightT = 99; private lightPow = 0;
  /** Biggest recent blast near the camera, 0..1, for shaking it. */
  shake = 0;
  private queue: { t: number; fn: () => void }[] = [];
  /** Run `fn` after `sec` seconds of shot time (not wall-clock time, so pausing, seeking and hitches stay in step). */
  after(sec: number, fn: () => void): void { this.queue.push({ t: sec, fn }); }
  constructor(scene: THREE.Scene, nSmoke = 260, nFire = 140, private camera?: THREE.Camera) {
    for (let i = 0; i < nSmoke; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex(), color: 0x2a2224, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false; scene.add(s);
      this.smoke.push({ s, age: 1, life: 0, grow: 0, rise: 0, base: 1, op: 0, vx: 0, vz: 0 });
    }
    for (let i = 0; i < nFire; i++) {
      const s = sprite(0xffa050, 1, 0);
      s.material.map = blastTex();
      s.visible = false; scene.add(s);
      this.fire.push({ s, age: 1, life: 0, grow: 0, rise: 0, base: 1, op: 0, vx: 0, vz: 0 });
    }
    this.light = new THREE.PointLight(0xff9a50, 0, 160, 1.6);
    scene.add(this.light);
  }
  puff(p: THREE.Vector3, size: number, life: number, rise: number, color = 0x2a2224, op = 0.6): void {
    const x = this.smoke[this.si++ % this.smoke.length];
    x.s.position.copy(p); x.age = 0; x.life = life; x.base = size; x.grow = size * 2.2; x.rise = rise; x.op = op;
    x.vx = (Math.random() - 0.5) * 2; x.vz = (Math.random() - 0.5) * 2;
    (x.s.material as THREE.SpriteMaterial).color.set(color);
    x.s.material.rotation = Math.random() * 6.28;
    x.s.visible = true;
  }
  flare(p: THREE.Vector3, size: number, life: number, color = 0xffa050, rise = 0): void {
    const x = this.fire[this.fi++ % this.fire.length];
    x.s.position.copy(p); x.age = 0; x.life = life; x.base = size * 0.3; x.grow = size; x.rise = rise; x.op = 1;
    x.vx = 0; x.vz = 0;
    (x.s.material as THREE.SpriteMaterial).color.set(color).lerp(WHITE, 0.6).multiplyScalar(2.6);
    x.s.material.rotation = Math.random() * 6.28;
    x.s.visible = true;
  }
  /** An explosion: a white flash, a fireball, licks of fire thrown out, and smoke that climbs. */
  boom(p: THREE.Vector3, size = 1): void {
    this.flare(p, 26 * size, 0.35, 0xfff0d0);
    this.flare(p, 18 * size, 1.1, 0xff8a30, 2 * size);
    for (let i = 0; i < 5; i++) {
      const q = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 7, Math.random() * 6, (Math.random() - 0.5) * 7).multiplyScalar(size));
      this.flare(q, (6 + Math.random() * 8) * size, 0.6 + Math.random() * 0.8, 0xff6a20, 4 * size);
    }
    for (let i = 0; i < 6; i++) {
      const q = p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6).multiplyScalar(size));
      this.puff(q, (5 + Math.random() * 5) * size, 3 + Math.random() * 2.5, (3 + Math.random() * 4) * size, 0x1e1a1c, 0.75);
    }
    this.light.position.copy(p).add(new THREE.Vector3(0, 6 * size, 0));
    this.lightT = 0; this.lightPow = 2200 * size * size;
    if (this.camera) this.shake = Math.max(this.shake, clamp(size * 30 / Math.max(10, this.camera.position.distanceTo(p))));
  }
  /** A spark where a bolt lands. */
  spark(p: THREE.Vector3, color: number, size = 1.6): void { this.flare(p, size, 0.18, color); }
  update(dt: number): void {
    if (this.queue.length) {
      const due = this.queue.filter((q) => (q.t -= dt) <= 0);
      this.queue = this.queue.filter((q) => q.t > 0);
      due.forEach((q) => q.fn());
    }
    for (const x of this.smoke) {
      if (!x.s.visible) continue;
      x.age += dt;
      const u = x.age / x.life;
      if (u >= 1) { x.s.visible = false; continue; }
      x.s.position.y += x.rise * dt * (1 - u * 0.5);
      x.s.position.x += x.vx * dt; x.s.position.z += x.vz * dt;
      x.s.scale.setScalar(x.base + x.grow * Math.sqrt(u));
      (x.s.material as THREE.SpriteMaterial).opacity = x.op * Math.min(1, u * 8) * (1 - u);
    }
    for (const x of this.fire) {
      if (!x.s.visible) continue;
      x.age += dt;
      const u = x.age / x.life;
      if (u >= 1) { x.s.visible = false; continue; }
      x.s.position.y += x.rise * dt;
      x.s.scale.setScalar(x.base + (x.grow - x.base) * Math.sqrt(u));
      (x.s.material as THREE.SpriteMaterial).opacity = (1 - u) ** 1.5;
    }
    this.lightT += dt;
    this.light.intensity = this.lightPow * Math.max(0, 1 - this.lightT / 0.7) ** 2;
    this.shake = Math.max(0, this.shake - dt * 1.6);
  }
}

/** Missiles: a hot point riding a gentle arc, trailing smoke, that blows up on arrival. */
export class Missiles {
  private live: { s: THREE.Sprite; a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3; t: number; dur: number; size: number; hit?: () => void; trail: number }[] = [];
  private p = new THREE.Vector3();
  constructor(private scene: THREE.Scene, private fx: Fx) {}
  fire(a: THREE.Vector3, b: THREE.Vector3, dur: number, size = 1, hit?: () => void, lift = 4): void {
    const s = sprite(0xfff2c0, 2.5);
    this.scene.add(s);
    const c = a.clone().lerp(b, 0.35).add(new THREE.Vector3((Math.random() - 0.5) * 8, lift, (Math.random() - 0.5) * 8));
    this.live.push({ s, a: a.clone(), b: b.clone(), c, t: 0, dur, size, hit, trail: 0 });
  }
  update(dt: number): void {
    this.live = this.live.filter((m) => {
      m.t += dt;
      const u = Math.min(1, m.t / m.dur);
      // Quadratic Bezier a -> c -> b.
      this.p.copy(m.a).multiplyScalar((1 - u) ** 2).addScaledVector(m.c, 2 * u * (1 - u)).addScaledVector(m.b, u * u);
      m.s.position.copy(this.p);
      m.trail += dt;
      while (m.trail > 0.025) { m.trail -= 0.025; this.fx.puff(this.p, 1.2, 1.8, 0.4, 0x8a8088, 0.45); }
      if (u >= 1) {
        this.fx.boom(m.b, m.size);
        m.hit?.();
        this.scene.remove(m.s);
        m.s.material.dispose();
        return false;
      }
      return true;
    });
  }
}

/* ================================================================ the city */

export interface City {
  group: THREE.Group;
  /** Roof points (top centres of buildings) near the avenue, for AA guns and searchlights. */
  roofs: THREE.Vector3[];
  /** Points on facades where something is burning. */
  burning: THREE.Vector3[];
  /** The block on the right of the barricade, built from the kit (citykit.ts). */
  block: Block;
  update(t: number, dt: number): void;
}

/** Half-width of the avenue the camera travels along (x = 0, running to -z). */
export const AVE = 11;
const BLOCK = 36, ROAD = 10, PITCH = BLOCK + ROAD;
/** Downtown's centre: the towers cluster here. */
const DOWNTOWN = new THREE.Vector2(0, -560);

const FACADES = [0x2a2c31, 0x34302d, 0x3b2b26, 0x262a33, 0x30343a, 0x403830, 0x23262c, 0x3a3532];
const CAR_COLS = [0x2b2f36, 0x4a1e1c, 0x23324a, 0x5a5a58, 0x1c1c1e, 0x3d3a2a, 0x6b6a66];

/**
 * Builds the city. Low-rise shops and flats near the barricade, mid-rise blocks, a dense knot of towers downtown,
 * houses and parks out at the edges, ruined blocks, streets with lamps and abandoned cars, and a broken overpass.
 * Everything static is merged into a few meshes.
 */
export function buildCity(seed = 2879): City {
  const r = rng(seed);
  const group = new THREE.Group();
  const warm: THREE.BufferGeometry[] = [], cool: THREE.BufferGeometry[] = [], plain: THREE.BufferGeometry[] = [], neon: THREE.BufferGeometry[] = [];
  const roofs: THREE.Vector3[] = [], burning: THREE.Vector3[] = [];
  const col = new THREE.Color();

  const paint = (g: THREE.BufferGeometry, color: number, jitter = 0.08) => {
    col.set(color).offsetHSL(0, 0, (r() - 0.5) * jitter);
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3));
    return g;
  };
  const noUV = (g: THREE.BufferGeometry) => {
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.01, 0.99);
    return g;
  };
  /** A building block with windows scaled to the world, sitting on y0. */
  const box = (list: THREE.BufferGeometry[], x: number, y0: number, z: number, w: number, h: number, d: number, ry: number, color: number, windows = true, tilt = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const ou = Math.floor(r() * 16) / 16, ov = Math.floor(r() * 32) / 32;
    for (let f = 0; f < 6; f++) {
      const face = f >> 1; // 0: ±x, 1: ±y, 2: ±z
      for (let v = 0; v < 4; v++) {
        const i = f * 4 + v;
        if (!windows || face === 1) { uv.setXY(i, 0.01, 0.99); continue; }
        const span = face === 0 ? d : w;
        // Shift so every face starts on a whole pane, floors line up with the ground.
        uv.setXY(i, ou + uv.getX(i) * span / (WIN_U * 16), ov + uv.getY(i) * h / (WIN_V * 32));
      }
    }
    paint(g, color);
    g.translate(0, h / 2, 0);
    if (tilt) g.rotateZ(tilt);
    g.rotateY(ry);
    g.translate(x, y0, z);
    list.push(g);
    return g;
  };
  const prop = (geo: THREE.BufferGeometry, x: number, y: number, z: number, color: number, ry = 0, rx = 0, rz = 0) => {
    const g = noUV(paint(geo, color, 0.05));
    if (rx || rz) g.rotateX(rx), g.rotateZ(rz);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    plain.push(g);
  };

  // The ground: asphalt everywhere, pavements raised on each block.
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.MeshStandardMaterial({ color: 0x1a181b, roughness: 0.78 }));
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  const zoneOf = (x: number, z: number) => {
    const dt = Math.hypot(x - DOWNTOWN.x, (z - DOWNTOWN.y) * 0.8);
    if (dt < 190) return 'tower';
    if (dt < 380) return 'mid';
    if (Math.abs(x) > 230 || z > 120) return 'house';
    return 'low';
  };

  // Blocks, between roads at x = ±(AVE + i*PITCH) and z = 30 - j*PITCH.
  for (let i = -7; i < 7; i++) {
    const x0 = i >= 0 ? AVE + 1 + i * PITCH : -AVE - 1 - (-i - 1) * PITCH - BLOCK;
    const x1 = x0 + BLOCK;
    for (let j = -3; j < 22; j++) {
      const z1 = 30 - j * PITCH - ROAD / 2, z0 = z1 - BLOCK;
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
      const kitBlock = i === 0 && j === 0, kept = [warm, cool, plain, neon, roofs, burning].map((l) => l.length);
      // Pavement slab.
      prop(new THREE.BoxGeometry(BLOCK + 3, 0.25, BLOCK + 3), cx, 0.125, cz, 0x2c2b2e);
      const zone = zoneOf(cx, cz);
      const roll = r();
      const facesAve = Math.abs(cx) < AVE + BLOCK;

      if (roll < 0.06 && zone !== 'tower') {
        // A park: trees on a dark lawn.
        prop(new THREE.BoxGeometry(BLOCK, 0.1, BLOCK), cx, 0.3, cz, 0x16201a);
        for (let k = 0; k < 14; k++) {
          const tx = x0 + 3 + r() * (BLOCK - 6), tz = z0 + 3 + r() * (BLOCK - 6), th = 4 + r() * 4;
          prop(new THREE.CylinderGeometry(0.2, 0.3, th * 0.5, 5), tx, th * 0.25, tz, 0x2a2018);
          prop(new THREE.ConeGeometry(1.6 + r(), th, 6), tx, th * 0.75, tz, r() < 0.3 ? 0x2a2a1c : 0x1a2a1e);
        }
        continue;
      }
      if (roll < 0.13 && zone !== 'house') {
        // A ruined block: broken stumps, rubble, fires.
        for (let k = 0; k < 4; k++) {
          const bx = x0 + 6 + r() * (BLOCK - 12), bz = z0 + 6 + r() * (BLOCK - 12);
          const h = 4 + r() * (zone === 'tower' ? 40 : 14);
          box(cool, bx, 0, bz, 6 + r() * 8, h, 6 + r() * 8, r() * 0.6, FACADES[Math.floor(r() * FACADES.length)], true, (r() - 0.5) * 0.25);
        }
        for (let k = 0; k < 18; k++) {
          const s = 1 + r() * 3;
          prop(new THREE.BoxGeometry(s * 2, s, s * 1.5), x0 + r() * BLOCK, s * 0.3, z0 + r() * BLOCK, 0x2a2826, r() * 3, r() - 0.5, r() - 0.5);
        }
        burning.push(new THREE.Vector3(cx, 2, cz));
        continue;
      }

      if (zone === 'tower') {
        // One to three towers, with setbacks, roof gear and spires.
        const n = 1 + Math.floor(r() * 3);
        for (let k = 0; k < n; k++) {
          const w = n === 1 ? 22 + r() * 10 : 12 + r() * 8, d = n === 1 ? 22 + r() * 10 : 12 + r() * 8;
          const bx = n === 1 ? cx : x0 + w / 2 + 1 + r() * (BLOCK - w - 2), bz = n === 1 ? cz : z0 + d / 2 + 1 + r() * (BLOCK - d - 2);
          const near = 1 - Math.hypot(cx - DOWNTOWN.x, cz - DOWNTOWN.y) / 200;
          let h = 50 + r() * 60 + near * 90;
          const broken = r() < 0.15;
          if (broken) h *= 0.55;
          const c = FACADES[Math.floor(r() * FACADES.length)];
          box(cool, bx, 0, bz, w, h, d, 0, c, true, broken ? (r() - 0.5) * 0.08 : 0);
          let top = h;
          if (!broken && r() < 0.6) {
            const h2 = 12 + r() * 25;
            box(cool, bx, h, bz, w * 0.7, h2, d * 0.7, 0, c);
            top += h2;
            if (r() < 0.5) { const h3 = 8 + r() * 12; box(cool, bx, top, bz, w * 0.45, h3, d * 0.45, 0, c); top += h3; }
          }
          if (!broken && r() < 0.45) prop(new THREE.CylinderGeometry(0.25, 0.5, 14, 5), bx, top + 7, bz, 0x3a3a40);
          if (broken) burning.push(new THREE.Vector3(bx, top - 2, bz));
          else if (r() < 0.18) burning.push(new THREE.Vector3(bx + w / 2 + 0.5, h * (0.3 + r() * 0.5), bz));
        }
        continue;
      }

      if (zone === 'house') {
        // Houses with pitched roofs and yards.
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) {
          if (r() < 0.15) continue;
          const hx = x0 + 6 + a * 12 + (r() - 0.5) * 2, hz = z0 + 6 + b * 12 + (r() - 0.5) * 2;
          const w = 6 + r() * 2, d = 7 + r() * 2, h = 3.4 + (r() < 0.4 ? 3.2 : 0);
          box(warm, hx, 0.25, hz, w, h, d, 0, [0x4a4038, 0x3e3a36, 0x50443a, 0x3a3a3e][Math.floor(r() * 4)]);
          const roof = new THREE.CylinderGeometry(0.01, w * 0.62, 2.6, 4, 1).rotateY(Math.PI / 4).scale(1, 1, d / w);
          prop(roof, hx, 0.25 + h + 1.3, hz, r() < 0.5 ? 0x2a1e1a : 0x26262a);
          if (r() < 0.06) burning.push(new THREE.Vector3(hx, h, hz));
        }
        continue;
      }

      // Low and mid rise: buildings around the edge of the block, shop fronts on the ground floor.
      const mid = zone === 'mid';
      const along = (side: number, len: number) => {
        let s = 0;
        while (s < len - 4) {
          const w = Math.min(len - s, (mid ? 10 : 7) + r() * (mid ? 12 : 9));
          const d = (mid ? 12 : 9) + r() * 6;
          const h = mid ? 14 + r() * 34 : 5 + r() * 13 + (r() < 0.15 ? 10 : 0);
          const c = FACADES[Math.floor(r() * FACADES.length)];
          const u = s + w / 2;
          // Sides: 0 = faces +x (west edge), 1 = faces -x, 2 = faces +z, 3 = faces -z.
          let bx: number, bz: number, bw: number, bd: number;
          if (side < 2) { bx = side === 0 ? x0 + d / 2 : x1 - d / 2; bz = z0 + u; bw = d; bd = w - 0.4; }
          else { bz = side === 2 ? z1 - d / 2 : z0 + d / 2; bx = x0 + u; bw = w - 0.4; bd = d; }
          box(r() < 0.65 ? warm : cool, bx, 0.25, bz, bw, h, bd, 0, c);
          roofs.push(new THREE.Vector3(bx, h + 0.25, bz));
          // Roof gear: plant rooms, a water tank, a parapet.
          if (r() < 0.6) prop(new THREE.BoxGeometry(2 + r() * 3, 1.5 + r() * 1.5, 2 + r() * 3), bx + (r() - 0.5) * bw * 0.5, h + 1, bz + (r() - 0.5) * bd * 0.5, 0x2e2e32);
          if (r() < 0.25) {
            const tx = bx + (r() - 0.5) * bw * 0.4, tz = bz + (r() - 0.5) * bd * 0.4;
            prop(new THREE.CylinderGeometry(1.3, 1.3, 2.4, 8), tx, h + 3.6, tz, 0x3a2e26);
            prop(new THREE.ConeGeometry(1.4, 0.9, 8), tx, h + 5.2, tz, 0x2a2420);
            for (const [lx, lz] of [[-0.9, -0.9], [0.9, 0.9], [-0.9, 0.9], [0.9, -0.9]]) prop(new THREE.CylinderGeometry(0.08, 0.08, 2.2, 4), tx + lx, h + 1.3, tz + lz, 0x222224);
          }
          // Shop front: a lit band on the street side of the ground floor (some dark, some neon).
          if (!mid || r() < 0.4) {
            const lit = r() < 0.55;
            const sc = lit ? [0xffb060, 0xffd090, 0xff7040, 0x60e0ff, 0xff4a8a, 0xffe0a0][Math.floor(r() * 6)] : 0x0c0c0e;
            const sw = side < 2 ? bd * 0.9 : bw * 0.9;
            const g = new THREE.PlaneGeometry(sw, 2.2);
            const suv = g.attributes.uv as THREE.BufferAttribute;
            for (let q = 0; q < suv.count; q++) suv.setX(q, suv.getX(q) * Math.max(1, Math.round(sw / 4)));
            const out = side === 0 ? -1 : side === 1 ? 1 : 0;
            if (side < 2) g.rotateY(out < 0 ? -Math.PI / 2 : Math.PI / 2);
            else if (side === 3) g.rotateY(Math.PI);
            const fx = side === 0 ? bx - bw / 2 - 0.05 : side === 1 ? bx + bw / 2 + 0.05 : bx;
            const fz = side === 2 ? bz + bd / 2 + 0.05 : side === 3 ? bz - bd / 2 - 0.05 : bz;
            g.translate(fx, 1.45, fz);
            neon.push(paint(g, sc, 0.2));
            // An awning over it.
            if (r() < 0.4) {
              const aw = new THREE.BoxGeometry(side < 2 ? 1.6 : sw, 0.12, side < 2 ? sw : 1.6);
              const ax = side === 0 ? fx - 0.8 : side === 1 ? fx + 0.8 : fx, az = side === 2 ? fz + 0.8 : side === 3 ? fz - 0.8 : fz;
              prop(aw, ax, 2.9, az, [0x5a2020, 0x204050, 0x3a3a20][Math.floor(r() * 3)]);
            }
          }
          if (r() < (facesAve ? 0.14 : 0.07)) burning.push(new THREE.Vector3(side === 0 ? bx - bw / 2 - 0.4 : side === 1 ? bx + bw / 2 + 0.4 : bx, 2 + r() * (h - 2), side === 2 ? bz + bd / 2 + 0.4 : side === 3 ? bz - bd / 2 - 0.4 : bz));
          s += w;
        }
      };
      // The edge facing the avenue always gets buildings; the others mostly do.
      const aveSide = cx > 0 ? 0 : 1;
      along(aveSide, BLOCK);
      for (const side of [0, 1, 2, 3]) if (side !== aveSide && r() < (mid ? 0.7 : 0.55)) along(side, BLOCK);
      // This one is put up from the kit instead. The plain houses are still drawn and then thrown away, so that the rest
      // of the city comes out of the dice as it always has (the jets' flight is fitted to it).
      if (kitBlock) {
        [warm, cool, plain, neon, roofs, burning].forEach((l, n) => { const cut = l.splice(kept[n] + (n === 2 ? 1 : 0)); for (const g of cut) (g as THREE.BufferGeometry).dispose?.(); });
        for (const side of [z1 - 5, z1 - 19, z1 - 31]) box(warm, x1 - 5, 0.25, side, 10, 12 + (side % 5), 10, 0, FACADES[2]);
      }
    }
  }

  // Lane markings down the avenue, and crossings.
  for (let z = 40; z > -900; z -= 9) {
    prop(new THREE.BoxGeometry(0.25, 0.02, 4), -0.4, 0.02, z, 0x8a7a40);
    prop(new THREE.BoxGeometry(0.25, 0.02, 4), 0.4, 0.02, z, 0x8a7a40);
    prop(new THREE.BoxGeometry(0.2, 0.02, 3), -5.5, 0.02, z, 0x6a6a68);
    prop(new THREE.BoxGeometry(0.2, 0.02, 3), 5.5, 0.02, z, 0x6a6a68);
  }

  // Street lamps down both sides of the avenue: pole, arm, a sodium glow. Some are out.
  const lamps: { s: THREE.Sprite; p: number; flick: boolean }[] = [];
  for (let z = 44; z > -700; z -= 16) {
    for (const side of [-1, 1]) {
      const x = side * (AVE + 0.3);
      prop(new THREE.CylinderGeometry(0.1, 0.14, 8, 5), x, 4, z, 0x2a2a2e);
      prop(new THREE.BoxGeometry(2.2, 0.12, 0.2), x - side * 1.1, 8, z, 0x2a2a2e);
      if (r() < 0.3) continue;
      const s = sprite(0xffb060, 3.2, 0.6);
      s.position.set(x - side * 2, 7.8, z);
      group.add(s);
      lamps.push({ s, p: r() * 10, flick: r() < 0.25 });
    }
  }

  // Abandoned cars along every road, some crashed or flipped, some burning.
  const car = (x: number, z: number, ry: number) => {
    const c = CAR_COLS[Math.floor(r() * CAR_COLS.length)];
    const flipped = r() < 0.12;
    const tilt = flipped ? Math.PI : (r() - 0.5) * 0.15;
    const bodyG = new THREE.BoxGeometry(1.9, 0.8, 4.4).translate(0, flipped ? -0.45 : 0.75, 0);
    const cab = new THREE.BoxGeometry(1.7, 0.6, 2.3).translate(0, flipped ? -1.15 : 1.45, -0.2);
    for (const g of [bodyG, cab]) {
      noUV(paint(g, g === cab ? 0x15171c : c, 0.05));
      g.rotateZ(tilt); g.rotateY(ry); g.translate(x, flipped ? 0.85 : 0, z);
      plain.push(g);
    }
    if (r() < 0.12) burning.push(new THREE.Vector3(x, 1.2, z));
  };
  for (let z = 10; z > -800; z -= 5 + r() * 14) {
    if (r() < 0.55) car((r() < 0.5 ? -1 : 1) * (6.5 + r() * 2.5), z, (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.9);
  }
  for (let i = -6; i <= 6; i++) {
    if (i === 0) continue;
    // Cross streets run between the blocks.
    const x = Math.sign(i) * (AVE + 1 + Math.abs(i) * PITCH - ROAD / 2);
    for (let z = 20; z > -800; z -= 8 + r() * 30) if (r() < 0.4) car(x + (r() - 0.5) * 5, z, (r() - 0.5) * 0.6);
  }

  // The overpass: an elevated road across the avenue, snapped in the middle, one span hanging into the street.
  const OZ = 30 - 4 * PITCH, OY = 11;
  for (const side of [-1, 1]) {
    const g = new THREE.BoxGeometry(400, 1.4, 9);
    noUV(paint(g, 0x3a3836));
    g.translate(side * (200 + 7), OY, OZ);
    plain.push(g);
    for (const yy of [OY + 1.1]) for (const dz of [-4.3, 4.3]) prop(new THREE.BoxGeometry(400, 0.8, 0.3), side * (200 + 7), yy, OZ + dz, 0x4a4844);
    for (let x = 18; x < 400; x += 26) prop(new THREE.BoxGeometry(2.2, OY, 2.2), side * x, OY / 2, OZ, 0x34322f);
  }
  // The broken span: one end still on the deck, the other on the road.
  const span = new THREE.BoxGeometry(15, 1.4, 9);
  noUV(paint(span, 0x3a3836));
  span.translate(-7.5, 0, 0); span.rotateZ(0.75); span.translate(7.2, OY, OZ);
  plain.push(span);
  for (let k = 0; k < 10; k++) prop(new THREE.BoxGeometry(1 + r() * 2.5, 0.8 + r(), 1 + r() * 2.5), (r() - 0.5) * 12, 0.5, OZ + (r() - 0.5) * 14, 0x34322f, r() * 3, r() * 0.5, r() * 0.5);

  const block = makeBlock(AVE + 2, 25);
  group.add(block.group);

  // Merge and add.
  const facade = (tex: THREE.Texture) => new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0.15, map: null,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.5,
  });
  const add = (list: THREE.BufferGeometry[], m: THREE.Material) => {
    if (!list.length) return;
    const g = mergeGeometries(list, false)!;
    list.forEach((x) => x.dispose());
    g.computeBoundingSphere();
    const whole = new THREE.Mesh(g, m);
    whole.castShadow = whole.receiveShadow = true;
    group.add(whole);
  };
  add(warm, facade(windowTex(11, ['#ffb35a', '#ff9a4a', '#ffd9a0', '#ffe8c0'], 0.32)));
  add(cool, facade(windowTex(12, ['#bfe6ff', '#8fd8ff', '#ffd9a0', '#e8f4ff'], 0.3)));
  add(plain, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.9, metalness: 0.1 }));
  add(neon, new THREE.MeshBasicMaterial({ vertexColors: true, map: shopTex(), side: THREE.DoubleSide }));

  // Fires on facades and in the rubble, each with smoke climbing off it.
  const fires: { s: THREE.Sprite; base: number; p: number }[] = [];
  const smoke: { s: THREE.Sprite; v: number; p: number; at: THREE.Vector3; w: number }[] = [];
  const smokeMat = () => new THREE.SpriteMaterial({ map: puffTex(), color: 0x1e1719, transparent: true, opacity: 0, depthWrite: false });
  burning.forEach((p, i) => {
    // Those beside the barricade stand close to the camera; kept small, or they fill it.
    const size = p.z > -25 ? 2.2 + r() * 1.5 : 5 + r() * 7;
    for (let j = 0; j < 2; j++) {
      const f = flame(size * (j ? 0.6 : 0.95), r() * 50);
      f.position.copy(p).add(new THREE.Vector3(j * size * 0.28, -size * 0.2, j * 0.4));
      group.add(f);
    }
    const s = sprite(0xff6a20, size * 2.2, 0.35);
    s.position.copy(p);
    group.add(s);
    fires.push({ s, base: s.scale.x, p: r() * 10 });
    if (i % 2) return;
    for (let j = 0; j < 4; j++) {
      const sm = new THREE.Sprite(smokeMat());
      group.add(sm);
      smoke.push({ s: sm, v: 3 + r() * 3, p: j / 4 + r() * 0.1, at: p, w: 1 + r() });
    }
  });
  for (const f of block.fires) {
    const m = flame(f.size, f.at.z); m.position.copy(f.at); group.add(m);
    const s = sprite(0xff6a20, f.size * 2, 0.3); s.position.copy(f.at); group.add(s);
    fires.push({ s, base: s.scale.x, p: f.at.y });
  }
  const fireLights = burning.filter((p) => p.z > -300 && Math.abs(p.x) < 120).slice(0, 5).map((p, i) => {
    const l = new THREE.PointLight(0xff7a30, 600, 70, 1.6);
    l.position.copy(p).add(new THREE.Vector3(0, 2, 0));
    l.userData.p = i;
    group.add(l);
    return l;
  });

  return {
    group, roofs, burning, block,
    update(t, dt) {
      burn(t);
      cityTime(t);
      for (const f of fires) f.s.scale.setScalar(f.base * (0.85 + Math.sin(t * 9 + f.p) * 0.1 + Math.sin(t * 23 + f.p) * 0.06));
      fireLights.forEach((l, i) => (l.intensity = 600 + Math.sin(t * 11 + i) * 150 + Math.sin(t * 27 + i) * 80));
      for (const s of smoke) {
        const u = (s.p + t * 0.07) % 1;
        s.s.position.set(s.at.x + u * 16, s.at.y + u * s.v * 22, s.at.z + u * 4);
        s.s.scale.setScalar((8 + u * 36) * s.w);
        s.s.material.opacity = 0.55 * Math.sin(u * Math.PI);
      }
      for (const l of lamps) if (l.flick) l.s.material.opacity = Math.sin(t * 17 + l.p) + Math.sin(t * 5.3 + l.p) > 0.6 ? 0.08 : 0.6;
      void dt;
    },
  };
}

/** Pale searchlights sweeping the sky from rooftops: the city is still defending itself. */
export function searchlights(scene: THREE.Scene, spots: THREE.Vector3[], seed: number) {
  const r = rng(seed);
  const geo = new THREE.CylinderGeometry(0.6, 9, 260, 20, 1, true).translate(0, 130, 0);
  const list = spots.map((p) => {
    const m = new THREE.Mesh(geo, basic(0xcfe8ff, 0.05, true));
    m.position.copy(p);
    scene.add(m);
    const head = sprite(0xe8f4ff, 4, 0.9);
    head.position.copy(p);
    scene.add(head);
    return { m, a: r() * 6, sp: 0.2 + r() * 0.3, tilt: 0.25 + r() * 0.35 };
  });
  return (t: number) => {
    for (const s of list) s.m.rotation.set(Math.sin(t * s.sp + s.a) * s.tilt, 0, Math.cos(t * s.sp * 0.8 + s.a) * s.tilt);
  };
}

/* ================================================================ machines */

/** Machines and kit are Blender meshes (art/build_structures.py) with plating, seams and AO in their vertex colours. */
let machineMat: THREE.MeshStandardMaterial | null = null, jetMat: THREE.MeshStandardMaterial | null = null;
function part(name: string, kind: 'machine' | 'jet' | 'kit' = 'machine'): THREE.Mesh {
  machineMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.42 });
  jetMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.38 });
  const m = new THREE.Mesh(M.propGeo(name), kind === 'jet' ? jetMat : kind === 'kit' ? M.propMat() : machineMat);
  m.castShadow = true;
  return m;
}

export interface Robot {
  root: THREE.Group;
  legs: THREE.Group[]; knees: THREE.Group[];
  torso: THREE.Group; gun: THREE.Group; muzzle: THREE.Object3D;
  eye: THREE.Mesh; eyeGlow: THREE.Sprite;
  walk: number; dead: number;
}

/** Machine infantry: about 3 m tall, narrow, backward knees, a gun arm, a red visor. */
export function makeRobot(scale = 1): Robot {
  const root = new THREE.Group();
  root.add(part('robot_pelvis'));
  const torso = new THREE.Group();
  torso.position.y = 2.25;
  root.add(torso);
  torso.add(part('robot_torso'));
  const eye = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 0.02), basic(0xff2a1a));
  eye.position.set(0, 1.17, 0.305);
  torso.add(eye);
  const eyeGlow = sprite(0xff2a1a, 0.9, 0.9);
  eyeGlow.position.set(0, 1.17, 0.33);
  torso.add(eyeGlow);
  // Arms: one ends in a gun.
  const gun = new THREE.Group();
  gun.position.set(0.62, 0.8, 0);
  torso.add(gun);
  gun.add(part('robot_gun'));
  const tip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.06, 0.1), basic(0xff3020));
  tip.position.set(0, -1.77, 0);
  gun.add(tip);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, -1.85, 0);
  gun.add(muzzle);
  gun.rotation.x = -1.35;
  const arm = part('robot_arm');
  arm.position.set(-0.62, 0.8, 0);
  arm.rotation.z = 0.15;
  torso.add(arm);
  // Legs: thigh forward, shin back (digitigrade), a splayed foot.
  const legs: THREE.Group[] = [], knees: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.28, 2.05, 0);
    root.add(hip);
    hip.add(part('robot_thigh'));
    const knee = new THREE.Group();
    knee.position.set(0, -0.98, 0.36);
    hip.add(knee);
    knee.add(part('robot_shin'));
    legs.push(hip); knees.push(knee);
  }
  root.scale.setScalar(scale);
  return { root, legs, knees, torso, gun, muzzle, eye, eyeGlow, walk: Math.random() * 6, dead: 0 };
}

/** Walk the robot; once `dead` > 0 it buckles and falls on its face. */
export function animateRobot(r: Robot, dt: number, moving: boolean): void {
  if (r.dead > 0) {
    r.dead += dt;
    const u = smooth(0, 0.9, r.dead);
    r.root.rotation.x = u * 1.45;
    r.root.position.y = -u * 0.4;
    r.legs.forEach((l, i) => (l.rotation.x = -u * (0.6 + i * 0.3)));
    (r.eye.material as THREE.MeshBasicMaterial).color.setScalar(0.2).lerp(new THREE.Color(0xff2a1a), Math.max(0, 1 - r.dead * 2));
    r.eyeGlow.material.opacity = Math.max(0, 0.9 - r.dead * 2);
    return;
  }
  if (moving) r.walk += dt * 5.5;
  const s = Math.sin(r.walk) * (moving ? 0.45 : 0);
  r.legs[0].rotation.x = s; r.legs[1].rotation.x = -s;
  r.knees[0].rotation.x = Math.max(0, -Math.cos(r.walk)) * 0.5 * (moving ? 1 : 0);
  r.knees[1].rotation.x = Math.max(0, Math.cos(r.walk)) * 0.5 * (moving ? 1 : 0);
  r.torso.position.y = 2.25 + Math.abs(Math.cos(r.walk)) * 0.08;
  r.torso.rotation.y = Math.sin(r.walk) * 0.08;
}

export interface Walker { root: THREE.Group; hips: THREE.Group[]; knees: THREE.Group[]; body: THREE.Group; beam: THREE.Group; muzzles: THREE.Object3D[]; eye: THREE.Sprite; t: number; dead: number }

/** A siege walker: two huge bird legs under an armoured hull with twin cannons and a searchlight. ~18 m tall. */
export function makeWalker(): Walker {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 15.5;
  root.add(body);
  body.add(part('walker_hull'));
  const eye = sprite(0xff2a1a, 3, 1);
  eye.position.set(0, 0.4, 5.95);
  body.add(eye);
  const slit = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.22, 0.05), basic(0xff2a1a));
  slit.position.set(0, 0.4, 5.83);
  body.add(slit);
  const muzzles: THREE.Object3D[] = [];
  for (const side of [-1, 1]) {
    const m = new THREE.Object3D();
    m.position.set(side * 4, -0.6, 6.9);
    body.add(m);
    muzzles.push(m);
  }
  const beam = new THREE.Group();
  beam.position.set(0, -1.9, 4);
  body.add(beam);
  beam.add(new THREE.Mesh(new THREE.ConeGeometry(7, 60, 24, 1, true).translate(0, -30, 0), basic(0xff3020, 0.08, true)));
  const lens = sprite(0xff4030, 2.2, 0.9);
  lens.position.set(0, -1.95, 4);
  body.add(lens);
  const hips: THREE.Group[] = [], knees: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const hip = new THREE.Group();
    hip.position.set(side * 3.2, 14.2, 0);
    root.add(hip);
    hip.add(part('walker_thigh'));
    const knee = new THREE.Group();
    knee.position.set(0, -7, 3.8);
    hip.add(knee);
    knee.add(part('walker_shin'));
    hips.push(hip); knees.push(knee);
  }
  return { root, hips, knees, body, beam, muzzles, eye, t: 0, dead: 0 };
}

export function animateWalker(w: Walker, dt: number, moving: boolean): void {
  if (w.dead > 0) {
    // Hit: the hull pitches forward, the legs fold, the whole thing drops into the street.
    w.dead += dt;
    const u = smooth(0, 1.6, w.dead);
    w.root.rotation.x = u * 0.9;
    w.root.rotation.z = u * 0.35;
    w.root.position.y = -u * 7;
    w.hips.forEach((h, i) => (h.rotation.x = -u * (0.4 + i * 0.5)));
    w.eye.material.opacity = Math.max(0, 1 - w.dead * 1.5);
    w.beam.visible = w.dead < 0.3 && Math.random() < 0.5;
    return;
  }
  if (moving) w.t += dt * 1.4;
  const s = Math.sin(w.t) * 0.28;
  w.hips[0].rotation.x = s; w.hips[1].rotation.x = -s;
  w.body.position.y = 15.5 + Math.abs(Math.cos(w.t)) * 0.6;
  w.body.rotation.z = Math.sin(w.t) * 0.03;
}

export interface Drone { g: THREE.Group; beamPivot: THREE.Group; beam: THREE.Mesh; muzzle: THREE.Object3D; dead: number; vel: THREE.Vector3 }

/** Machine drone: a dark flying wedge with a red eye and a sweeping searchlight. */
export function makeDrone(withBeam = true): Drone {
  const g = new THREE.Group();
  g.add(part('drone_body'));
  for (const side of [-1, 1]) {
    const rotor = sprite(0xff5030, 1.2, 0.5);
    rotor.position.set(side * 2.2, -0.15, -0.6);
    g.add(rotor);
  }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), basic(0xff2a1a));
  eye.position.set(0, -0.3, 1.1);
  g.add(eye, sprite(0xff2a1a, 4, 0.8));
  const beamPivot = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.ConeGeometry(12, 80, 24, 1, true).translate(0, -40, 0), basic(0xff3020, 0.08, true));
  beam.visible = withBeam;
  beamPivot.add(beam);
  g.add(beamPivot);
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, -0.4, 1.7);
  g.add(muzzle);
  return { g, beamPivot, beam, muzzle, dead: 0, vel: new THREE.Vector3() };
}

/** A shot-down drone: tumbles, falls, trails fire and smoke. Returns false once it's on the ground. */
export function crashDrone(d: Drone, dt: number, fx: Fx): boolean {
  d.dead += dt;
  d.vel.y -= 22 * dt;
  d.g.position.addScaledVector(d.vel, dt);
  d.g.rotation.x += dt * 3; d.g.rotation.z += dt * 5;
  d.beam.visible = false;
  if (Math.random() < 0.6) fx.puff(d.g.position, 2.5, 2.2, 1, 0x1a1416, 0.7);
  if (Math.random() < 0.5) fx.flare(d.g.position, 3, 0.25, 0xff7030);
  if (d.g.position.y < 0.5) { fx.boom(d.g.position, 0.7); d.g.visible = false; return false; }
  return true;
}

/* ================================================================ humans and their kit */

export interface Jet { root: THREE.Group; burners: THREE.Sprite[]; nav: THREE.Mesh[]; trail: THREE.Sprite[]; trailI: number; last: THREE.Vector3; roll: number; /** Seconds since it was hit; 0 while it flies. */ dead: number; vel: THREE.Vector3 }

/** A human strike fighter: long nose, delta wing, twin canted tails, two afterburners. ~16 m long, nose to +z. */
export function makeJet(): Jet {
  const root = new THREE.Group();
  root.add(part('jet', 'jet'));
  const burners: THREE.Sprite[] = [];
  for (const side of [-1, 1]) {
    const b = sprite(0xffa040, 2.2, 0.8);
    b.position.set(side * 0.6, 0, -6.7);
    root.add(b);
    const core = sprite(0x9fd8ff, 1.1, 0.9);
    core.position.set(side * 0.6, 0, -6.5);
    root.add(core);
    burners.push(b, core);
  }
  // Wingtip nav lights: red to port, green to starboard.
  const nav: THREE.Mesh[] = [];
  for (const [side, c] of [[1, 0xff2020], [-1, 0x20ff60]] as const) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.15, 6, 4), basic(c));
    l.position.set(side * 7.65, 0.15, -3.7);
    root.add(l);
    nav.push(l);
  }
  return { root, burners, nav, trail: [], trailI: 0, last: new THREE.Vector3(), roll: 0, dead: 0, vel: new THREE.Vector3() };
}

/** Give a jet a glowing exhaust trail: sprites left behind it, fading. Call once, then flyJet each frame. */
export function addTrail(scene: THREE.Scene, j: Jet, n = 40): void {
  for (let i = 0; i < n; i++) {
    const s = sprite(0xff9a50, 2, 0);
    scene.add(s);
    j.trail.push(s);
  }
}

/** Place the jet at `p`, nose along its motion, banked into its turns. */
export function flyJet(j: Jet, p: THREE.Vector3, t: number, dt: number): void {
  const vel = p.clone().sub(j.last);
  const first = j.last.lengthSq() === 0;
  if (!first && dt > 0) j.vel.copy(vel).divideScalar(dt);
  j.last.copy(p);
  j.root.position.copy(p);
  if (!first && vel.lengthSq() > 1e-6) {
    const fwd = vel.clone().normalize();
    const prev = new THREE.Vector3(0, 0, 1).applyQuaternion(j.root.quaternion);
    const turn = prev.clone().cross(fwd).y;
    j.roll += (clamp(-turn / Math.max(dt, 1e-3) * 0.9, -1.2, 1.2) - j.roll) * Math.min(1, dt * 3);
    const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), fwd.clone().negate(), new THREE.Vector3(0, 1, 0));
    j.root.quaternion.setFromRotationMatrix(m);
    j.root.rotateZ(j.roll);
  }
  for (const b of j.burners) b.material.opacity = 0.6 + Math.sin(t * 50 + b.id) * 0.15;
  j.nav.forEach((n) => (n.visible = Math.sin(t * 6) > 0));
  if (j.trail.length) {
    const s = j.trail[j.trailI++ % j.trail.length];
    s.position.set(0, 0, -7).applyQuaternion(j.root.quaternion).add(j.root.position);
    s.userData.age = 0;
    fadeTrail(j, dt);
  }
}

function fadeTrail(j: Jet, dt: number): void {
  for (const x of j.trail) {
    x.userData.age = (x.userData.age ?? 9) + dt;
    const u = x.userData.age / 0.6;
    x.material.opacity = Math.max(0, 0.5 * (1 - u));
    x.scale.setScalar(2 + u * 3);
  }
}

/** A jet is hit: a blast on it, the engines out. From here on call crashJet instead of flyJet. */
export function hitJet(j: Jet, fx: Fx): void {
  if (j.dead > 0) return;
  j.dead = 0.001;
  fx.boom(j.root.position, 0.7);
  for (const b of j.burners) b.visible = false;
  for (const n of j.nav) n.visible = false;
}

/** Carry a hit jet down: it keeps its speed, rolls over, drops its nose and burns until it strikes `floor` (or `life` seconds are up). */
export function crashJet(j: Jet, dt: number, fx: Fx, floor = 1, life = 9, size = 1.6): void {
  fadeTrail(j, dt);
  if (!j.root.visible) return;
  j.dead += dt;
  j.vel.y -= 24 * dt;
  j.root.position.addScaledVector(j.vel, dt);
  const nose = new THREE.Matrix4().lookAt(new THREE.Vector3(), j.vel.clone().normalize().negate(), new THREE.Vector3(0, 1, 0));
  j.root.quaternion.slerp(new THREE.Quaternion().setFromRotationMatrix(nose), Math.min(1, dt * 2));
  j.root.rotateZ(dt * Math.min(7, 2 + j.dead * 5));
  const p = j.root.position;
  if (Math.random() < dt * 40) fx.puff(p, 3, 2.6, 1, 0x1a1416, 0.75);
  if (Math.random() < dt * 40) fx.flare(p, 5, 0.35, 0xff7030);
  if (p.y < floor || j.dead > life) { fx.boom(p, size); j.root.visible = false; }
}

/** A rifle: stock, receiver, barrel, magazine; barrel along -y so it points where the forearm points. */
export function makeRifle(): { g: THREE.Group; muzzle: THREE.Object3D; flash: THREE.Sprite } {
  const g = new THREE.Group();
  g.add(part('rifle', 'kit'));
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, -0.82, 0.05);
  g.add(muzzle);
  const flash = sprite(0xffd080, 0.45, 0);
  flash.position.copy(muzzle.position);
  g.add(flash);
  return { g, muzzle, flash };
}

export type Dress = 'soldier' | 'tech' | 'civilian' | 'officer';
const SKINS = [0xd9a77c, 0x8a5a3c, 0xc08a62, 0x6a4430, 0xe0b490, 0xa87250];
const HAIRS = [0x1c1a18, 0x3a2618, 0x0e0c0a, 0x5a4030, 0x2a2420];

export interface Person { rig: M.HumanRig; rifle?: ReturnType<typeof makeRifle>; phase: number; kneel: boolean; /** Seconds since they were hit; 0 while they stand. */ dead: number }

/** A person of 2879, the traveler model re-dressed: soldier (helmet, rifle), technician, officer, civilian. */
export function makePerson(dress: Dress, i: number): Person {
  const r = rng(i * 97 + 13);
  const skin = SKINS[Math.floor(r() * SKINS.length)], hair = HAIRS[Math.floor(r() * HAIRS.length)];
  const look = {
    soldier: { coat: 0x4a5034, pants: 0x34372a, glow: 0xe0b04a, pack: true, helmet: 0x3a3f2c },
    tech: { coat: 0x7a848c, pants: 0x3a3f48, glow: 0x5ff3ff, pack: false },
    officer: { coat: 0x22262e, pants: 0x1c1f26, glow: 0xe0b04a, pack: false },
    civilian: { coat: [0x6a4a3a, 0x3a4a5a, 0x5a3040, 0x4a4a42][i % 4], pants: [0x2a2a30, 0x3a3228][i % 2], glow: 0x30383c, pack: r() < 0.6 },
  }[dress];
  const rig = M.makeHuman({ skin, hair, fur: 0, traveler: true, ...look });
  const p: Person = { rig, phase: r() * 10, kneel: false, dead: 0 };
  if (dress === 'soldier') {
    p.rifle = makeRifle();
    rig.hand.add(p.rifle.g);
  }
  return p;
}

/** Aim the rifle: both arms forward, a little lean; `kneel` folds one leg. Call after M.animateHuman. */
export function aimPose(p: Person, aim = 1): void {
  const r = p.rig;
  r.armR.rotation.x = -1.45 * aim + r.armR.rotation.x * (1 - aim);
  r.elbowR.rotation.x = -0.15 * aim;
  r.armL.rotation.x = -1.2 * aim + r.armL.rotation.x * (1 - aim);
  r.armL.rotation.z = -0.35 * aim;
  r.elbowL.rotation.x = -0.55 * aim;
  if (p.kneel) {
    r.legL.rotation.x = -1.4; r.kneeL.rotation.x = 1.5;
    r.legR.rotation.x = 0.15; r.kneeR.rotation.x = 1.6;
  }
}

/**
 * A soldier is hit (`dead` > 0): knocked off their feet and onto their back, where they stay. Call after M.animateHuman
 * and aimPose, every frame; `at` is where they stood and `face` the way they looked.
 */
export function fallPerson(p: Person, at: THREE.Vector3, face: number, dt: number): void {
  p.dead += dt;
  const u = smooth(0, 0.65, p.dead), r = p.rig, side = Math.sin(p.phase * 7), thrown = smooth(0, 0.5, p.dead) * 0.9;
  const to = (o: THREE.Object3D, x: number) => { o.rotation.x += (x - o.rotation.x) * u; };
  // The aim goes out of the arms, one knee stays bent, the head rolls aside.
  // (On their back, an arm turned forward points at the sky: they lie flat, out to the side or flung up past the head.)
  const flung = side > 0.2;
  to(r.armR, 0.12); to(r.elbowR, -0.12); to(r.armL, flung ? -2.9 : 0.1); to(r.elbowL, flung ? -0.25 : -0.4);
  r.armL.rotation.z = (flung ? 0.35 : 0.9) * u; r.armR.rotation.z = -(0.45 + 0.4 * Math.abs(side)) * u;
  to(r.legL, side > 0 ? -0.55 : 0.05); to(r.kneeL, side > 0 ? 0.9 : 0.1); to(r.legR, side > 0 ? 0.05 : -0.4); to(r.kneeR, side > 0 ? 0.1 : 0.7);
  r.head.rotation.y = side * 0.6 * u;
  if (p.rifle) p.rifle.flash.material.opacity = 0;
  r.root.rotation.order = 'YXZ';
  r.root.rotation.set(-u * (Math.PI / 2) * 0.96, face + side * 0.8 * u, 0);
  // Off the ground by the pack they come down on.
  r.root.position.set(at.x - Math.sin(face) * thrown, at.y * (1 - u) + 0.2 * u + Math.sin(u * Math.PI) * 0.15, at.z - Math.cos(face) * thrown);
}

/** Fire one round: muzzle flash, and a bolt toward `at` with some spread. */
export function shoot(p: Person, bolts: Bolts, at: THREE.Vector3, color = 0xffc060, spread = 1.2, hit?: () => void): void {
  if (!p.rifle) return;
  const from = p.rifle.muzzle.getWorldPosition(new THREE.Vector3());
  const to = at.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread));
  bolts.fire(from, to, color, 180, 1.8, 0.07, hit);
  p.rifle.flash.material.opacity = 1;
  p.rifle.flash.scale.setScalar(0.3 + Math.random() * 0.3);
}
