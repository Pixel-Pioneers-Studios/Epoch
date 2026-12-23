import * as THREE from 'three';
import { surface, BODY_PARTS } from './surface';
import { withShift } from './shift';

/**
 * Draws a whole person as one mesh. A figure is modelled in up to nine parts (skin, hair, wrap, cloak, eyes...), each
 * with its own light version for far away; drawn one by one, and again for their shadows, a town of sixty was most of
 * what the graphics card did. Here the parts a person is wearing are welded into one geometry that several people can
 * share, with every vertex remembering which part it came from, so surface.ts still gives skin, hair and hide their own look and tint.
 *
 * The geometry holds the full version and then the light one. Which of the two is drawn is picked just before each draw:
 * by distance for the picture, always the light one for the shadow, whose outline is the same.
 */

/** A part as it would be drawn: its full and light version, and its material's name and tint. */
export interface BodyPart { hi: THREE.SkinnedMesh; lo: THREE.SkinnedMesh; name: string; tint: THREE.Color }

const geos = new Map<string, THREE.BufferGeometry>();
const mats = new Map<string, THREE.Material>();
/** The picture of the skin in each model's file, by the model's name. */
export const skinMaps = new Map<string, THREE.Texture>();

function weld(parts: BodyPart[]): THREE.BufferGeometry {
  // A part without a light version is drawn whole either way, and only needs to be there once per range.
  const runs = [parts.map((p) => ({ g: p.hi.geometry, name: p.name })), parts.map((p) => ({ g: p.lo.geometry, name: p.name }))];
  const all = runs.flat(), n = all.reduce((s, r) => s + r.g.attributes.position.count, 0), tris = all.reduce((s, r) => s + r.g.index!.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), part = new Float32Array(n);
  const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), index = new Uint32Array(tris);
  let v = 0, t = 0, split = 0;
  runs.forEach((run, half) => {
    if (half) split = t;
    for (const { g, name } of run) {
      const a = g.attributes, count = a.position.count, slot = BODY_PARTS.indexOf(name);
      for (let i = 0; i < count; i++) {
        const j = v + i;
        for (let k = 0; k < 3; k++) {
          pos[j * 3 + k] = a.position.getComponent(i, k);
          nor[j * 3 + k] = a.normal.getComponent(i, k);
          col[j * 3 + k] = a.color.getComponent(i, k);
        }
        for (let k = 0; k < 4; k++) { si[j * 4 + k] = a.skinIndex.getComponent(i, k); sw[j * 4 + k] = a.skinWeight.getComponent(i, k); }
        if (a.uv) { uv[j * 2] = a.uv.getX(i); uv[j * 2 + 1] = a.uv.getY(i); }
        part[j] = slot;
      }
      const ix = g.index!;
      for (let i = 0; i < ix.count; i++) index[t++] = ix.getX(i) + v;
      v += count;
    }
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  out.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  out.setAttribute('skinUv', new THREE.BufferAttribute(uv, 2));
  out.setAttribute('part', new THREE.BufferAttribute(part, 1));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere();
  out.userData = { shared: true, split, total: t };
  return out;
}

function bodyMat(model: string, parts: BodyPart[]): THREE.Material {
  const tints = BODY_PARTS.map((n) => parts.find((p) => p.name === n)?.tint ?? new THREE.Color(1, 1, 1));
  const key = model + ':' + tints.map((c) => c.getHexString()).join();
  let m = mats.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    m.userData.tints = tints;
    m.userData.skin = skinMaps.get(model);
    surface(m, 'body', true);
    if (model.startsWith('sovereign')) withShift(m); // his human form can break (src/shift.ts)
    m.alphaToCoverage = true; // strands of hair end softly, at as many steps as there are samples in a pixel
    // Hair and cloaks are thin shells: if both faces cast, they shade themselves in bands.
    m.shadowSide = THREE.BackSide;
    mats.set(key, m);
  }
  return m;
}

/** One person's single mesh. `dress` it again whenever what they wear changes. */
export class Body {
  far = false;
  private mesh: THREE.SkinnedMesh | null = null;

  constructor(private shared: Set<THREE.Material>) {}

  dress(model: string, parts: BodyPart[]): void {
    if (!parts.length) { if (this.mesh) this.mesh.visible = false; return; }
    const key = model + ':' + parts.map((p) => p.hi.name).join();
    let geo = geos.get(key);
    if (!geo) geos.set(key, geo = weld(parts));
    const mat = bodyMat(model, parts);
    this.shared.add(mat);
    if (!this.mesh) {
      const m = this.mesh = new THREE.SkinnedMesh(geo, mat), like = parts[0].hi;
      m.name = 'whole';
      m.bind(like.skeleton, like.bindMatrix);
      m.castShadow = m.receiveShadow = true;
      // The light version comes second in the index. Shared with others, so it is set every time, not once.
      const range = (g: THREE.BufferGeometry, lo: boolean) => { const { split, total } = g.userData; g.setDrawRange(lo ? split : 0, lo ? total - split : split); };
      m.onBeforeRender = (_r, _s, _c, g) => range(g, this.far);
      m.onBeforeShadow = (_r, _o, _c, _sc, g) => range(g, true);
      like.parent!.add(m);
    }
    this.mesh.visible = true;
    this.mesh.geometry = geo;
    this.mesh.material = mat;
    // As modelled, with room for arms and legs to reach out of it: worked out from the pose, it would be wrong in the next.
    this.mesh.boundingSphere = geo.boundingSphere!.clone();
    this.mesh.boundingSphere.radius *= 1.4;
  }
}
