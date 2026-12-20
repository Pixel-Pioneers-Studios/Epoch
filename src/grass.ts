import * as THREE from 'three';
import { heightAt, mulberry32, vnoise, smoothstep, WATER_Y, WORLD_HALF } from './noise';
import { groundColor, type World } from './world';
import { SNOW_GLSL } from './snow';
import { AIR_GLSL } from './air';
import { airUniforms, FOG_GLSL, LIGHT_GLSL } from './surface';

/**
 * Short grass over the whole map, as clumps of blades that sway in the wind.
 *
 * The ground is cut into TILE-metre tiles, and only the tiles around where the camera is looking exist: each is one
 * InstancedMesh (one draw call, culled as a whole), built when it comes into reach and thrown away when it leaves.
 * Clumps take their colour from the ground under them (world.groundColor), so the meadow's grass is golden and the
 * forest floor's dark, and there is none on dirt, rock, sand or under anything built. Far clumps thin out and
 * shrink into the ground before the fog, and snow (snow.ts) buries them.
 */

interface Spec {
  tile: number; spacing: number;
  /** Tiles are kept within `reach` of a point `ahead` metres in front of the camera. */
  reach: number; ahead: number;
  /** Clumps shrink away between far * 0.7 and far metres from the camera. */
  far: number;
  /** Tiles built per frame once the first batch is in, so walking never hitches. */
  perFrame: number;
  blades: number; size: number;
}
/** The whole field, and a thick short sward laid into it close to you, where the gaps would show. */
const FIELD: Spec = { tile: 24, spacing: 0.7, reach: 64, ahead: 32, far: 78, perFrame: 2, blades: 6, size: 1 };
const SWARD: Spec = { tile: 8, spacing: 0.34, reach: 17, ahead: 10, far: 26, perFrame: 2, blades: 6, size: 0.62 };

interface Tile { key: string; cx: number; cz: number; mesh: THREE.InstancedMesh | null; dirty: boolean }

function clumpGeometry(blades: number): THREE.BufferGeometry {
  const rng = mulberry32(4242);
  const pos: number[] = [], col: number[] = [], nor: number[] = [], h: number[] = [], idx: number[] = [];
  // Each blade: two quads tapering to a tip, bending more toward the top.
  const shape: [number, number][] = [[-1, 0], [1, 0], [-0.62, 0.5], [0.62, 0.5], [0, 1]];
  for (let b = 0; b < blades; b++) {
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 0.2;
    const bx = Math.cos(a) * r, bz = Math.sin(a) * r;
    const face = rng() * Math.PI, w = 0.017 + rng() * 0.013, ht = 0.3 + rng() * 0.3;
    const la = a + (rng() - 0.5) * 1.4, lean = 0.06 + rng() * 0.16;
    const lx = Math.cos(la) * lean, lz = Math.sin(la) * lean;
    const px = Math.cos(face) * w, pz = Math.sin(face) * w;
    const base = pos.length / 3;
    for (const [s, t] of shape) {
      pos.push(bx + px * s + lx * t * t, ht * t, bz + pz * s + lz * t * t);
      // Lit like the ground under it (normals point up), darker at the root.
      const l = Math.hypot(lx * 0.5, 1, lz * 0.5);
      nor.push((lx * 0.5) / l, 1 / l, (lz * 0.5) / l);
      const shade = 0.4 + 0.75 * t;
      col.push(shade, shade, shade * 0.96);
      h.push(t);
    }
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
  g.setIndex(idx);
  return g;
}

export class Grass {
  private layers: Layer[];
  constructor(parent: THREE.Object3D, world: World, trampleR: () => number) {
    this.layers = [FIELD, SWARD].map((s) => new Layer(parent, world, trampleR, s));
    world.onGroundTaken = (x, z, r) => { for (const l of this.layers) l.invalidate(x, z, r); };
  }
  /** The ground has changed colour (Epoch IV's drought): replant every tile to match. */
  recolour(): void { for (const l of this.layers) l.recolour(); }
  update(dt: number, camera: THREE.Camera): void { for (const l of this.layers) l.update(dt, camera); }
  /** Grow in a few tiles a frame from the start, nearest first, instead of all at once: for when nothing is hiding it
   * but there is no grass near enough to see it come (walking in through a canyon). */
  gently(): void { for (const l of this.layers) l.gently(); }
  get groups(): THREE.Object3D[] { return this.layers.map((l) => l.group); }
}

class Layer {
  readonly group = new THREE.Group();
  private tiles = new Map<string, Tile>();
  private geo: THREE.BufferGeometry;
  private mat: THREE.MeshLambertMaterial;
  private time = { value: 0 };
  private trample = 0;
  private primed = false;
  private c = new THREE.Color();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  private fwd = new THREE.Vector3();

  recolour(): void { for (const t of this.tiles.values()) t.dirty = true; this.primed = false; }

  /** `trampleR`: how far from the camp the ground is worn bare by the settlement (it grows with each epoch). */
  constructor(parent: THREE.Object3D, private world: World, private trampleR: () => number, private spec: Spec) {
    const FAR = spec.far;
    this.geo = clumpGeometry(spec.blades);
    parent.add(this.group);
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.mat.onBeforeCompile = (sh) => {
      airUniforms(sh);
      sh.uniforms.uWind = this.time;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float aH;
          uniform float uWind;
          varying vec3 vWorldP;
          ${SNOW_GLSL}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          {
            vec3 root = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            float d = distance(root.xz, cameraPosition.xz);
            float keep = 1.0 - smoothstep(${(FAR * 0.7).toFixed(1)}, ${FAR.toFixed(1)}, d);
            // Far away, every other clump is enough.
            float hsh = fract(sin(dot(root.xz, vec2(12.9898, 78.233))) * 43758.5453);
            keep *= step(0.55 * smoothstep(26.0, 44.0, d), hsh);
            keep *= 1.0 - smoothstep(0.3, 0.75, snowCover(root, 1.0));
            // Wind: a steady lean, rolling gusts across the field, and a little flutter.
            float gust = 0.5 + 0.5 * sin(uWind * 0.55 - root.x * 0.05 - root.z * 0.03);
            float flutter = sin(uWind * 2.3 + root.x * 0.9 + root.z * 0.7);
            vec3 wind = vec3(0.89, 0.0, 0.45) * (0.04 + 0.13 * gust + 0.025 * flutter) * aH * aH;
            mat3 im = mat3(instanceMatrix);
            transformed += transpose(im) * wind / dot(im[0], im[0]);
            transformed *= keep;
            vWorldP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          }`);
      // Blades are lit as the ground is, from either side.
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorldP;\n${AIR_GLSL}`)
        .replace('#include <lights_lambert_pars_fragment>', `#include <lights_lambert_pars_fragment>\n${LIGHT_GLSL}`)
        .replace('#include <fog_fragment>', FOG_GLSL)
        .replace('#include <normal_fragment_begin>', `sThrough = 0.75; sSpec = 0.05; sGloss = 16.0;
          #include <normal_fragment_begin>
          #ifdef DOUBLE_SIDED
            normal *= faceDirection;
          #endif`);
    };
    this.mat.customProgramCacheKey = () => `grass${spec.far}`;
  }

  /** Growing in a few tiles a frame until it has caught up (Grass.gently). */
  private gentle = false;
  gently(): void { this.gentle = true; }

  /** Mark the tiles touching a circle to be rebuilt (something was built there). */
  invalidate(x: number, z: number, r: number): void {
    const TILE = this.spec.tile;
    for (let cx = Math.floor((x - r) / TILE); cx <= Math.floor((x + r) / TILE); cx++) {
      for (let cz = Math.floor((z - r) / TILE); cz <= Math.floor((z + r) / TILE); cz++) {
        const t = this.tiles.get(`${cx},${cz}`);
        if (t) t.dirty = true;
      }
    }
  }

  update(dt: number, camera: THREE.Camera): void {
    const { tile: TILE, reach: REACH, ahead: AHEAD, perFrame: PER_FRAME } = this.spec;
    this.time.value += dt;
    const tr = this.trampleR();
    if (tr !== this.trample) {
      this.trample = tr;
      for (const t of this.tiles.values()) t.dirty = true;
    }
    camera.getWorldDirection(this.fwd);
    this.fwd.y = 0;
    if (this.fwd.lengthSq() < 1e-4) this.fwd.set(0, 0, -1);
    this.fwd.normalize();
    const fx = camera.position.x + this.fwd.x * AHEAD, fz = camera.position.z + this.fwd.z * AHEAD;
    const want = new Set<string>();
    const need: Tile[] = [];
    for (let cx = Math.floor((fx - REACH) / TILE); cx <= Math.floor((fx + REACH) / TILE); cx++) {
      for (let cz = Math.floor((fz - REACH) / TILE); cz <= Math.floor((fz + REACH) / TILE); cz++) {
        const mx = (cx + 0.5) * TILE, mz = (cz + 0.5) * TILE;
        if (Math.hypot(mx - fx, mz - fz) > REACH + TILE * 0.71) continue;
        if (Math.abs(mx) > WORLD_HALF || Math.abs(mz) > WORLD_HALF) continue;
        const key = `${cx},${cz}`;
        want.add(key);
        let t = this.tiles.get(key);
        if (!t) this.tiles.set(key, (t = { key, cx, cz, mesh: null, dirty: true }));
        if (t.dirty) need.push(t);
      }
    }
    for (const t of this.tiles.values()) {
      if (want.has(t.key)) continue;
      this.drop(t);
      this.tiles.delete(t.key);
    }
    // Nearest first. The first time (or after a jump, like a load) build them all: the screen is fading anyway.
    need.sort((a, b) => Math.hypot((a.cx + 0.5) * TILE - camera.position.x, (a.cz + 0.5) * TILE - camera.position.z)
      - Math.hypot((b.cx + 0.5) * TILE - camera.position.x, (b.cz + 0.5) * TILE - camera.position.z));
    const n = this.gentle || (this.primed && need.length < want.size / 2) ? PER_FRAME : need.length;
    if (!need.length) this.gentle = false;
    for (let i = 0; i < Math.min(n, need.length); i++) this.build(need[i]);
    this.primed = true;
  }

  private drop(t: Tile): void {
    if (!t.mesh) return;
    t.mesh.removeFromParent();
    t.mesh.dispose();
    t.mesh = null;
  }

  private build(t: Tile): void {
    t.dirty = false;
    const { tile: TILE, spacing: SPACING, size: SIZE } = this.spec;
    const rng = mulberry32((t.cx * 73856093) ^ (t.cz * 19349663) ^ (TILE * 83492791));
    const steps = Math.round(TILE / SPACING);
    const mats: THREE.Matrix4[] = [], cols: THREE.Color[] = [];
    for (let i = 0; i < steps; i++) {
      for (let j = 0; j < steps; j++) {
        const x = t.cx * TILE + (i + 0.15 + rng() * 0.7) * SPACING;
        const z = t.cz * TILE + (j + 0.15 + rng() * 0.7) * SPACING;
        const roll = rng(), turn = rng(), size = rng(), tint = rng();
        const y = heightAt(x, z);
        if (y < WATER_Y + 0.3 || y > 34) continue;
        let grassy = groundColor(x, z, y, this.c, undefined, this.world.parched);
        // Patchy: thick in places, thin in others.
        grassy *= 0.45 + 0.75 * vnoise(x * 0.11 + 17, z * 0.11 - 5);
        if (this.trample > 0) grassy *= 0.15 + 0.85 * smoothstep(this.trample * 0.7, this.trample, Math.hypot(x, z));
        if (roll > grassy) continue;
        if (!this.world.grassOk(x, z)) continue;
        const tall = 0.62 + 0.5 * vnoise(x * 0.07 - 3, z * 0.07 + 9) + size * 0.3;
        const sc = SIZE * tall * (0.55 + 0.45 * Math.min(1, grassy * 1.3));
        this.q.setFromAxisAngle(this.up, turn * Math.PI * 2);
        mats.push(new THREE.Matrix4().compose(this.v.set(x, y - 0.02, z), this.q, this.s.set(sc, sc, sc)));
        // A touch greener and brighter than the ground, with some blades gone straw-coloured.
        const k = 0.95 + tint * 0.2;
        cols.push(new THREE.Color(this.c.r * k, this.c.g * k * 1.04, this.c.b * k * 0.85).lerp(STRAW, tint > 0.85 ? 0.35 : 0));
      }
    }
    this.drop(t);
    if (!mats.length) return;
    const mesh = new THREE.InstancedMesh(this.geo, this.mat, mats.length);
    mats.forEach((m, i) => mesh.setMatrixAt(i, m));
    cols.forEach((c, i) => mesh.setColorAt(i, c));
    mesh.computeBoundingSphere();
    mesh.boundingSphere!.radius += 0.6; // the wind moves the tips a little
    mesh.userData.grass = true; // nothing to see past or around (finale.ts's camera looks through it)
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    t.mesh = mesh;
  }
}

const STRAW = new THREE.Color(0xc8b46a);
