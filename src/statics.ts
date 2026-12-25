import * as THREE from 'three';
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
/** Milliseconds of rebuilding in a frame. */
const SLICE = 2.5;
/** Layer no camera renders: merged originals live here. */
const HIDDEN = 7;
/** Parts smaller than this (world radius, metres) are left out of the light version. */
const TINY = 0.35;

interface Entry { root: THREE.Object3D; tile: Tile; sig: Float32Array; vis: boolean; still: number; merged: THREE.Mesh[] }
/** `stale`: something merged in it has moved or gone, so what is drawn there is wrong until it is rebuilt.
 * `seen`: whether the camera is far enough off for the light version, and for that of the leaves. */
interface Tile { entries: Set<Entry>; dirty: boolean; stale: boolean; group: THREE.Group; seen: { far: boolean; leaves: boolean }; cx: number; cz: number }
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

/** One mesh's part of a merge: its shape, where it stands in the world, and its material's colour. */
interface Piece { geo: THREE.BufferGeometry; world: THREE.Matrix4; color: THREE.Color; vcol: boolean }
/** How many vertices are baked before a rebuild stops to look at the clock. */
const BITE = 1500;

/** `list` as one mesh, baked into world space with each material's colour multiplied into the vertex colours; it pauses every
 * BITE vertices or so, so that a big one can be spread over frames. */
function* weld(list: Piece[]): Generator<void, THREE.BufferGeometry> {
  let verts = 0, inds = 0, uvs = true;
  for (const { geo } of list) {
    verts += geo.attributes.position.count;
    inds += geo.index ? geo.index.count : geo.attributes.position.count;
    uvs &&= !!geo.attributes.uv;
  }
  const p = new Float32Array(verts * 3), nr = new Float32Array(verts * 3), c = new Float32Array(verts * 3), uv = uvs ? new Float32Array(verts * 2) : null;
  const ix = verts > 65535 ? new Uint32Array(inds) : new Uint16Array(inds);
  let v = 0, k = 0, bite = 0;
  for (const { geo, world, color, vcol } of list) {
    const pos = geo.attributes.position as THREE.BufferAttribute, n = pos.count;
    const src = geo.attributes.normal as THREE.BufferAttribute, sc = vcol ? geo.attributes.color as THREE.BufferAttribute | undefined : undefined;
    const su = geo.attributes.uv as THREE.BufferAttribute | undefined;
    const e = world.elements, ne = _n.getNormalMatrix(world).elements;
    for (let i = 0, o = v * 3; i < n; i++, o += 3) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      p[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      p[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      p[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      const a = src.getX(i), b = src.getY(i), d = src.getZ(i);
      const nx = ne[0] * a + ne[3] * b + ne[6] * d, ny = ne[1] * a + ne[4] * b + ne[7] * d, nz = ne[2] * a + ne[5] * b + ne[8] * d;
      const l = Math.hypot(nx, ny, nz) || 1;
      nr[o] = nx / l; nr[o + 1] = ny / l; nr[o + 2] = nz / l;
      c[o] = (sc ? sc.getX(i) : 1) * color.r;
      c[o + 1] = (sc ? sc.getY(i) : 1) * color.g;
      c[o + 2] = (sc ? sc.getZ(i) : 1) * color.b;
      if (uv) { uv[(v + i) * 2] = su!.getX(i); uv[(v + i) * 2 + 1] = su!.getY(i); }
    }
    const from = geo.index, m = from ? from.count : n;
    // A mirrored transform turns triangles inside out; flip them back.
    const flip = world.determinant() < 0;
    for (let i = 0; i < m; i++) {
      const j = flip && i % 3 ? i + (i % 3 === 1 ? 1 : -1) : i;
      ix[k + i] = v + (from ? from.getX(j) : j);
    }
    v += n; k += m;
    if ((bite += n) >= BITE) { bite = 0; yield; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(ix, 1));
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
      tile = { entries: new Set(), dirty: false, stale: false, group: new THREE.Group(), seen: { far: false, leaves: false }, cx, cz };
      this.parent.add(tile.group);
      this.tiles.set(key, tile);
    }
    const entry: Entry = { root, tile, sig: new Float32Array(root.matrixWorld.elements), vis: false, still: 0, merged: [] };
    tile.entries.add(entry);
    this.entries.set(root, entry);
  }

  /** The rebuild under way. */
  private job: Generator<void> | null = null;

  /** Start on the next tile that needs it: first those with something drawn where it no longer is. */
  private next(): Generator<void> | null {
    let t: Tile | null = null;
    for (const q of this.tiles.values()) if (q.dirty && (!t || (q.stale && !t.stale))) t = q;
    return t && this.rebuild(t);
  }

  /** Merge everything as it stands, without waiting for it to hold still: for a land made ready out of sight (Game.prepare). */
  *settle(): Generator<void> {
    for (const en of this.entries.values()) this.check(en, 0);
    for (const en of this.entries.values()) this.check(en, SETTLE);
    yield;
    for (;;) {
      this.job ??= this.next();
      if (!this.job) return;
      if (this.job.next().done) this.job = null; // (one step at a time: update may take it over between two)
      yield;
    }
  }

  /** Watch for changes, rebuild what changed, and pick each tile's version for this camera. Once a frame. */
  update(dt: number, cam: THREE.Vector3): void {
    this.checkT += dt;
    if (this.checkT >= 0.25) {
      const step = this.checkT;
      this.checkT = 0;
      for (const en of this.entries.values()) this.check(en, step);
    }
    // Rebuilds are spread over frames, a little of one in each: a tile of a town all at once held a frame up for 60 ms.
    for (const t0 = performance.now(); performance.now() - t0 < SLICE;) {
      this.job ??= this.next();
      if (!this.job) break;
      if (this.job.next().done) this.job = null;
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
      en.tile.dirty = en.tile.stale = true;
      return;
    }
    const m = en.root.matrixWorld.elements, vis = this.visible(en.root);
    let same = vis === en.vis;
    for (let i = 0; i < 16 && same; i++) if (Math.abs(m[i] - en.sig[i]) > 1e-5) same = false;
    if (!same) {
      en.sig.set(m);
      en.vis = vis;
      en.still = 0;
      if (en.merged.length) en.tile.dirty = en.tile.stale = true; // take it back out of the merge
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

  /** Merge a tile again, a bite at a time. What it was drawn with stays until the new meshes are whole. */
  private *rebuild(t: Tile): Generator<void> {
    t.dirty = t.stale = false;
    this.inv.copy(this.parent.matrixWorld).invert();
    type Bucket = { flat: boolean; side: THREE.Side; kind: Kind; cast: boolean; full: Piece[]; tiny: Piece[]; big: Piece[]; light: Piece[] };
    const buckets = new Map<string, Bucket>(), taken = new Map<Entry, THREE.Mesh[]>();
    for (const en of t.entries) {
      if (!en.vis || en.still < SETTLE) continue;
      const mine: THREE.Mesh[] = [];
      en.root.updateWorldMatrix(true, true);
      en.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || !this.visible(m) || !mergeable(m)) return;
        const mat = m.material as THREE.MeshLambertMaterial;
        const kind = (mat.userData.kind ?? 'scenery') as Kind, key = `${mat.flatShading}${mat.side}${kind}${m.castShadow}`;
        let b = buckets.get(key);
        if (!b) { b = { flat: mat.flatShading, side: mat.side, kind, cast: m.castShadow, full: [], tiny: [], big: [], light: [] }; buckets.set(key, b); }
        const world = new THREE.Matrix4().multiplyMatrices(this.inv, m.matrixWorld);
        const lo = m.geometry.userData.lo as THREE.BufferGeometry | undefined;
        if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
        const r = m.geometry.boundingSphere!.radius * world.getMaxScaleOnAxis();
        const piece = (geo: THREE.BufferGeometry): Piece => ({ geo, world, color: mat.color, vcol: mat.vertexColors });
        (lo ? b.full : r < TINY ? b.tiny : b.big).push(piece(m.geometry));
        if (lo) b.light.push(piece(lo));
        mine.push(m);
      });
      taken.set(en, mine);
    }
    yield;
    const made: THREE.Mesh[] = [];
    for (const b of buckets.values()) {
      // One index, laid out so that each way of drawing it is a single run: near = full, tiny, big; shadow = tiny, big,
      // light; far = big, light. (`tiny` and `big` are the pieces that have no light version.)
      const len = (l: Piece[]) => l.reduce((n, q) => n + (q.geo.index ?? q.geo.attributes.position).count, 0);
      const f = len(b.full), y = len(b.tiny), g = len(b.big), l = len(b.light);
      const geo = yield* weld([...b.full, ...b.tiny, ...b.big, ...b.light]);
      geo.computeBoundingSphere();
      const ranges: Ranges = { near: [0, f + y + g], shadow: [f, y + g + l], far: [f + y, g + l] };
      const mesh = new THREE.Mesh(geo, mergedMat(b.flat, b.side, b.kind)), seen = t.seen, far = b.kind === 'leaves' ? 'leaves' : 'far';
      mesh.castShadow = b.cast;
      mesh.receiveShadow = true;
      mesh.onBeforeRender = () => geo.setDrawRange(...(seen[far] ? ranges.far : ranges.near));
      mesh.onBeforeShadow = () => geo.setDrawRange(...(seen[far] ? ranges.far : ranges.shadow));
      made.push(mesh);
      yield;
    }
    // All at once now, so nothing is ever drawn twice or not at all.
    for (const c of t.group.children) (c as THREE.Mesh).geometry.dispose();
    t.group.clear();
    for (const en of t.entries) {
      this.release(en);
      const mine = taken.get(en) ?? [];
      if (mine.length && en.still < SETTLE) t.dirty = t.stale = true; // it moved while this was being made
      for (const m of mine) {
        m.userData.statMask ??= m.layers.mask;
        m.layers.set(HIDDEN);
        en.merged.push(m);
      }
    }
    if (made.length) t.group.add(...made);
  }

  /** Counts for checking the batcher from the console. */
  stats(): { tiles: number; objects: number; merged: number; meshes: number } {
    let merged = 0, meshes = 0;
    for (const en of this.entries.values()) if (en.merged.length) merged++;
    for (const t of this.tiles.values()) meshes += t.group.children.length;
    return { tiles: this.tiles.size, objects: this.entries.size, merged, meshes };
  }
}
