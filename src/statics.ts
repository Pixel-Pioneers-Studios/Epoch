import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { surface, type Kind } from './surface';
import { leafy } from './foliage';

/**
 * Merges static scenery (valley trees, rocks and bushes, the town's buildings) into a few meshes per tile,
 * with a light version for far tiles, so the town costs a handful of draw calls instead of hundreds.
 * The light version also casts the shadows of near tiles: nobody can tell, and it is a quarter of the triangles.
 *
 * Registered objects stay in the scene graph and stay the game's to move, hide or remove: the batcher only
 * moves their merged meshes onto a layer no camera draws. It watches each object's transform and visibility;
 * when one changes (a hut hidden for the house that replaces it, a building still growing in), its tile is
 * rebuilt without it until it has held still for SETTLE seconds. Only plain opaque Lambert meshes are merged;
 * glows, transparent and animated parts are left as they are.
 */

const TILE = 32;
/** Tiles further than this from the camera (to the tile's edge) draw their light version. */
const LOD_D = 44;
/** The same for leaves, which cost the most to draw and tell the least: the branches under them stay as they were. */
const LEAF_D = 28;
/** Seconds an object must hold still before it is merged. */
const SETTLE = 1;
/** Layer no camera renders: merged originals live here. */
const HIDDEN = 7;
/** Parts smaller than this (world radius, metres) are left out of the light version. */
const TINY = 0.35;

interface Entry { root: THREE.Object3D; tile: Tile; sig: Float32Array; vis: boolean; still: number; merged: THREE.Mesh[] }
/** `seen`: whether the camera is far enough off for the light version, and for that of the leaves. */
interface Tile { entries: Set<Entry>; dirty: boolean; group: THREE.Group; seen: { far: boolean; leaves: boolean }; cx: number; cz: number }
/** Where in a merged index each way of drawing it starts, and how long it runs (see `weld`). */
interface Ranges { near: [number, number]; far: [number, number]; shadow: [number, number] }

const mats = new Map<string, THREE.MeshLambertMaterial>();
function mergedMat(flat: boolean, side: THREE.Side, kind: Kind): THREE.MeshLambertMaterial {
  const key = `${flat}${side}${kind}`;
  let m = mats.get(key);
  if (!m) {
    m = surface(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat, side }), kind);
    if (kind === 'leaves') leafy(m);
    mats.set(key, m);
  }
  return m;
}

function mergeable(m: THREE.Mesh): boolean {
  const mat = m.material as THREE.MeshLambertMaterial;
  if (Array.isArray(mat) || !(mat as THREE.Material & { isMeshLambertMaterial?: boolean }).isMeshLambertMaterial) return false;
  if (mat.userData.kind !== 'leaves' && (mat.map || mat.alphaTest > 0)) return false; // all leaves are cut from one picture
  if (mat.transparent || mat.opacity < 1) return false;
  if (mat.emissive && (mat.emissive.r || mat.emissive.g || mat.emissive.b)) return false;
  if ((m as THREE.InstancedMesh).isInstancedMesh || (m as THREE.SkinnedMesh).isSkinnedMesh) return false;
  return !!m.geometry.attributes.position && !!m.geometry.attributes.normal;
}

const _n = new THREE.Matrix3();

/** `geo` baked into world space with its material colour multiplied into the vertex colours. */
function piece(geo: THREE.BufferGeometry, world: THREE.Matrix4, color: THREE.Color, vcol: boolean): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const pos = geo.attributes.position as THREE.BufferAttribute, n = pos.count;
  const p = new Float32Array(n * 3), nr = new Float32Array(n * 3), c = new Float32Array(n * 3);
  const src = geo.attributes.normal as THREE.BufferAttribute, sc = vcol ? geo.attributes.color as THREE.BufferAttribute | undefined : undefined;
  const e = world.elements;
  _n.getNormalMatrix(world);
  const ne = _n.elements;
  for (let i = 0; i < n; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    p[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
    p[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
    p[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    const a = src.getX(i), b = src.getY(i), d = src.getZ(i);
    const nx = ne[0] * a + ne[3] * b + ne[6] * d, ny = ne[1] * a + ne[4] * b + ne[7] * d, nz = ne[2] * a + ne[5] * b + ne[8] * d;
    const l = Math.hypot(nx, ny, nz) || 1;
    nr[i * 3] = nx / l; nr[i * 3 + 1] = ny / l; nr[i * 3 + 2] = nz / l;
    c[i * 3] = (sc ? sc.getX(i) : 1) * color.r;
    c[i * 3 + 1] = (sc ? sc.getY(i) : 1) * color.g;
    c[i * 3 + 2] = (sc ? sc.getZ(i) : 1) * color.b;
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (geo.attributes.uv) g.setAttribute('uv', geo.attributes.uv.clone());
  if (geo.index) g.setIndex(Array.from(geo.index.array as ArrayLike<number>));
  else g.setIndex(Array.from({ length: n }, (_, i) => i));
  // A mirrored transform turns triangles inside out; flip them back.
  if (world.determinant() < 0) {
    const ix = g.index!.array as Uint32Array | Uint16Array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  return g;
}

export class Statics {
  private entries = new Map<THREE.Object3D, Entry>();
  private tiles = new Map<string, Tile>();
  private checkT = 0;
  private readonly inv = new THREE.Matrix4();

  constructor(private parent: THREE.Object3D) {}

  /** Register an object (and everything under it) as static scenery. Call once it is placed in `parent`'s tree. */
  add(root: THREE.Object3D): void {
    if (this.entries.has(root)) return;
    root.updateWorldMatrix(true, false);
    const e = root.matrixWorld.elements;
    const cx = Math.floor(e[12] / TILE), cz = Math.floor(e[14] / TILE), key = `${cx},${cz}`;
    let tile = this.tiles.get(key);
    if (!tile) {
      tile = { entries: new Set(), dirty: false, group: new THREE.Group(), seen: { far: false, leaves: false }, cx, cz };
      this.parent.add(tile.group);
      this.tiles.set(key, tile);
    }
    const entry: Entry = { root, tile, sig: new Float32Array(root.matrixWorld.elements), vis: false, still: 0, merged: [] };
    tile.entries.add(entry);
    this.entries.set(root, entry);
  }

  /** Watch for changes, rebuild what changed, and pick each tile's version for this camera. Once a frame. */
  update(dt: number, cam: THREE.Vector3): void {
    this.checkT += dt;
    if (this.checkT >= 0.25) {
      const step = this.checkT;
      this.checkT = 0;
      for (const en of this.entries.values()) this.check(en, step);
      let budget = 3; // spread rebuilds over frames
      for (const t of this.tiles.values()) if (t.dirty && budget-- > 0) this.rebuild(t);
    }
    for (const t of this.tiles.values()) {
      const x0 = t.cx * TILE, z0 = t.cz * TILE;
      const dx = Math.max(x0 - cam.x, 0, cam.x - x0 - TILE), dz = Math.max(z0 - cam.z, 0, cam.z - z0 - TILE);
      const d = Math.hypot(dx, dz);
      t.seen.far = d > LOD_D; t.seen.leaves = d > LEAF_D;
    }
  }

  private attached(o: THREE.Object3D): boolean {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === this.parent) return true;
    return false;
  }

  private visible(o: THREE.Object3D): boolean {
    for (let p: THREE.Object3D | null = o; p && p !== this.parent; p = p.parent) if (!p.visible) return false;
    return true;
  }

  private check(en: Entry, step: number): void {
    if (!this.attached(en.root)) {
      this.release(en);
      en.tile.entries.delete(en);
      this.entries.delete(en.root);
      en.tile.dirty = true;
      return;
    }
    const m = en.root.matrixWorld.elements, vis = this.visible(en.root);
    let same = vis === en.vis;
    for (let i = 0; i < 16 && same; i++) if (Math.abs(m[i] - en.sig[i]) > 1e-5) same = false;
    if (!same) {
      en.sig.set(m);
      en.vis = vis;
      en.still = 0;
      if (en.merged.length) en.tile.dirty = true; // take it back out of the merge
      return;
    }
    const was = en.still;
    en.still += step;
    if (vis && !en.merged.length && was < SETTLE && en.still >= SETTLE) en.tile.dirty = true;
  }

  /** Give an entry's meshes back to the cameras. */
  private release(en: Entry): void {
    for (const m of en.merged) m.layers.mask = m.userData.statMask ?? 1;
    en.merged = [];
  }

  private rebuild(t: Tile): void {
    t.dirty = false;
    for (const c of t.group.children) (c as THREE.Mesh).geometry.dispose();
    t.group.clear();
    this.inv.copy(this.parent.matrixWorld).invert();
    type Bucket = { flat: boolean; side: THREE.Side; kind: Kind; cast: boolean; full: THREE.BufferGeometry[]; tiny: THREE.BufferGeometry[]; big: THREE.BufferGeometry[]; light: THREE.BufferGeometry[] };
    const buckets = new Map<string, Bucket>();
    const world = new THREE.Matrix4();
    for (const en of t.entries) {
      this.release(en);
      if (!en.vis || en.still < SETTLE) continue;
      en.root.updateWorldMatrix(true, true);
      en.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !this.visible(m) || !mergeable(m)) return;
        const mat = m.material as THREE.MeshLambertMaterial;
        const kind = (mat.userData.kind ?? 'scenery') as Kind, key = `${mat.flatShading}${mat.side}${kind}${m.castShadow}`;
        let b = buckets.get(key);
        if (!b) { b = { flat: mat.flatShading, side: mat.side, kind, cast: m.castShadow, full: [], tiny: [], big: [], light: [] }; buckets.set(key, b); }
        world.multiplyMatrices(this.inv, m.matrixWorld);
        const vcol = mat.vertexColors;
        const lo = m.geometry.userData.lo as THREE.BufferGeometry | undefined;
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        const r = m.geometry.boundingSphere!.radius * world.getMaxScaleOnAxis();
        (lo ? b.full : r < TINY ? b.tiny : b.big).push(piece(m.geometry, world, mat.color, vcol));
        if (lo) b.light.push(piece(lo, world, mat.color, vcol));
        m.userData.statMask ??= m.layers.mask;
        m.layers.set(HIDDEN);
        en.merged.push(m);
      });
    }
    for (const b of buckets.values()) {
      // One index, laid out so that each way of drawing it is a single run: near = full, tiny, big; shadow = tiny, big,
      // light; far = big, light. (`tiny` and `big` are the pieces that have no light version.)
      const list = [...b.full, ...b.tiny, ...b.big, ...b.light];
      const len = (l: THREE.BufferGeometry[]) => l.reduce((n, g) => n + g.index!.count, 0);
      const f = len(b.full), y = len(b.tiny), g = len(b.big), l = len(b.light);
      const geo = mergeGeometries(list, false);
      for (const q of list) q.dispose();
      if (!geo) continue;
      geo.computeBoundingSphere();
      const ranges: Ranges = { near: [0, f + y + g], shadow: [f, y + g + l], far: [f + y, g + l] };
      const mesh = new THREE.Mesh(geo, mergedMat(b.flat, b.side, b.kind)), seen = t.seen, far = b.kind === 'leaves' ? 'leaves' : 'far';
      mesh.castShadow = b.cast;
      mesh.receiveShadow = true;
      mesh.onBeforeRender = () => geo.setDrawRange(...(seen[far] ? ranges.far : ranges.near));
      mesh.onBeforeShadow = () => geo.setDrawRange(...(seen[far] ? ranges.far : ranges.shadow));
      t.group.add(mesh);
    }
  }

  /** Counts for checking the batcher from the console. */
  stats(): { tiles: number; objects: number; merged: number; meshes: number } {
    let merged = 0, meshes = 0;
    for (const en of this.entries.values()) if (en.merged.length) merged++;
    for (const t of this.tiles.values()) meshes += t.group.children.length;
    return { tiles: this.tiles.size, objects: this.entries.size, merged, meshes };
  }
}
