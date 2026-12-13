import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 as rng } from './noise';

/**
 * Buildings of 2879, stacked out of the kit in city.glb (art/build_city.py): a bay of wall is 3 m wide, a floor 3.4 m
 * high, the ground floor 4.2 m. Nothing here knows about the intro, so the same streets can be walked later.
 *
 * A Stack collects parts and comes out as one mesh per material. Windows are panes with a whole room behind each, worked
 * out in the shader: no geometry, but it moves as a room would when you walk past.
 */
export const BAY = 3, FLOOR = 3.4, GROUND = 4.2;

type Mat = 'brick' | 'stone' | 'concrete' | 'metal' | 'dark' | 'trim' | 'pane' | 'neon';
const kit = new Map<string, { mat: Mat; geo: THREE.BufferGeometry }[]>();

/** Unpack city.glb (called with the other models: see loadCharacters). */
export function loadKit(scene: THREE.Group): void {
  scene.updateMatrixWorld(true);
  for (const piece of scene.children) {
    const parts: { mat: Mat; geo: THREE.BufferGeometry }[] = [];
    piece.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const src = m.geometry, geo = new THREE.BufferGeometry(), c = src.attributes.color as THREE.BufferAttribute;
      const n = src.attributes.position.count, col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { col[i * 3] = c.getX(i); col[i * 3 + 1] = c.getY(i); col[i * 3 + 2] = c.getZ(i); }
      geo.setAttribute('position', src.attributes.position.clone());
      geo.setAttribute('normal', src.attributes.normal.clone());
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex(src.index!.clone());
      parts.push({ mat: (m.material as THREE.Material).name as Mat, geo });
    });
    kit.set(piece.name, parts);
  }
}

/* ---------------------------------------------------------------- surfaces */

/** Colour and relief drawn together: `px(x, y, w, h, light, high)` fills a rectangle of both. */
function drawn(w: number, h: number, metres: [number, number], bump: number, draw: (px: (x: number, y: number, w: number, h: number, light: number, high: number) => void, r: () => number, both: CanvasRenderingContext2D[]) => void) {
  const make = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d')!; };
  const a = make(), b = make(), r = rng(w + h + Math.round(metres[0] * 100));
  draw((x, y, pw, ph, light, high) => {
    const l = Math.round(light * 255), k = Math.round(high * 255);
    a.fillStyle = `rgb(${l},${l},${l})`; a.fillRect(x, y, pw, ph);
    b.fillStyle = `rgb(${k},${k},${k})`; b.fillRect(x, y, pw, ph);
  }, r, [a, b]);
  // Grit, the same in both.
  for (const g of [a, b]) {
    const d = g.getImageData(0, 0, w, h), q = rng(9);
    for (let i = 0; i < d.data.length; i += 4) { const k = (q() - 0.5) * 22; d.data[i] += k; d.data[i + 1] += k; d.data[i + 2] += k; }
    g.putImageData(d, 0, 0);
  }
  const tex = (g: CanvasRenderingContext2D, colour: boolean) => {
    const t = new THREE.CanvasTexture(g.canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / metres[0], 1 / metres[1]);
    t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: tex(a, true), bumpMap: tex(b, false), bumpScale: bump };
}

/** Dark runs down a wall, and blotches. */
function stains(gs: CanvasRenderingContext2D[], r: () => number, n: number, w: number, h: number): void {
  const g = gs[0];
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, sw = 4 + r() * 26, sh = h * (0.15 + r() * 0.5);
    const lg = g.createLinearGradient(0, y, 0, y + sh);
    lg.addColorStop(0, `rgba(30,26,24,${0.1 + r() * 0.22})`); lg.addColorStop(1, 'rgba(30,26,24,0)');
    g.fillStyle = lg;
    g.fillRect(x, y, sw, sh); g.fillRect(x - w, y, sw, sh);
  }
}

let mats: Record<Mat | 'sign', THREE.Material> | null = null;
/** Seconds, for what flickers behind the glass. */
const clock = { value: 0 };

function materials() {
  if (mats) return mats;
  const wall = (t: ReturnType<typeof drawn>, roughness: number) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0, ...t });
  const brick = drawn(512, 512, [1.92, 1.28], 2.2, (px, r, both) => {
    px(0, 0, 512, 512, 0.5, 0.2);
    for (let row = 0; row < 16; row++) for (let i = -1; i < 8; i++) {
      const x = i * 64 + (row % 2) * 32, l = 0.66 + r() * 0.3;
      px(x + 3, row * 32 + 3, 58, 26, l, 0.75 + r() * 0.2);
      if (x + 64 > 512) px(x + 3 - 512, row * 32 + 3, 58, 26, l, 0.8);
    }
    stains(both, r, 10, 512, 512);
  });
  const stone = drawn(512, 512, [3, 2.27], 1.4, (px, r, both) => {
    px(0, 0, 512, 512, 0.52, 0.25);
    for (let row = 0; row < 4; row++) for (let i = -1; i < 4; i++) {
      const x = i * 128 + (row % 2) * 64, l = 0.76 + r() * 0.14;
      px(x + 2, row * 128 + 2, 124, 124, l, 0.8);
      if (x + 128 > 512) px(x + 2 - 512, row * 128 + 2, 124, 124, l, 0.8);
    }
    stains(both, r, 26, 512, 512);
  });
  const concrete = drawn(512, 512, [3, 3.4], 1.2, (px, r, both) => {
    px(0, 0, 512, 512, 0.8, 0.7);
    for (let i = 0; i < 14; i++) px(0, Math.round(i * 36.6), 512, 35, 0.76 + r() * 0.08, 0.68 + r() * 0.06); // board marks
    for (const x of [64, 192, 320, 448]) for (const y of [100, 356]) px(x, y, 7, 7, 0.35, 0);
    stains(both, r, 40, 512, 512);
  });
  mats = {
    brick: wall(brick, 0.92), stone: wall(stone, 0.85), concrete: wall(concrete, 0.9),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.45 }),
    dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 }),
    neon: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }),
    sign: new THREE.MeshBasicMaterial({ vertexColors: true, map: signTex() }),
    pane: paneMat(),
  };
  return mats;
}

/** What is behind a pane. */
export const ROOM = { dark: 0, warm: 1, cool: 2, fire: 3, smashed: 4 } as const;

function paneMat(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uT: clock },
    vertexShader: /* glsl */ `
      attribute vec3 aRight; attribute vec4 aRoom; attribute vec2 aPane;
      varying vec3 vRight, vN, vEye; varying vec4 vRoom; varying vec2 vPane;
      #include <fog_pars_vertex>
      void main() {
        vRight = aRight; vRoom = aRoom; vPane = aPane;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vEye = w.xyz - cameraPosition;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    // aRoom: where in its bay this point is (x from the middle, y from the floor), the room's number, its state.
    fragmentShader: /* glsl */ `
      uniform float uT;
      varying vec3 vRight, vN, vEye; varying vec4 vRoom; varying vec2 vPane;
      #include <fog_pars_fragment>
      float h(float n) { return fract(sin(n * 127.1 + 3.7) * 43758.5453); }
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        float id = vRoom.z, state = floor(vRoom.w + 0.5);
        vec3 d = normalize(vEye);
        vec3 v = vec3(dot(d, vRight), d.y, dot(d, vN));       // the line of sight, as the room sees it: into it is -z
        v.z = min(v.z, -0.02);
        vec3 p = vec3(vRoom.x, vRoom.y, 0.0);
        const float HX = 1.5, TOP = 3.1; float deep = 3.2 + h(id) * 1.8;
        // Where that line meets the room: a side wall, the floor or ceiling, or the back.
        float tx = ((v.x > 0.0 ? HX : -HX) - p.x) / (abs(v.x) < 1e-4 ? 1e-4 : v.x);
        float ty = ((v.y > 0.0 ? TOP : 0.0) - p.y) / (abs(v.y) < 1e-4 ? 1e-4 : v.y);
        float tz = -deep / v.z;
        float t = min(max(tx, 0.0), min(max(ty, 0.0), tz));
        vec3 q = p + v * t;
        vec3 wall = mix(vec3(0.5, 0.42, 0.32), mix(vec3(0.34, 0.42, 0.44), vec3(0.52, 0.34, 0.28), h(id + 5.0)), h(id + 2.0));
        vec3 c = wall;
        if (t == tz) {
          // The back wall: a door, or a picture and a shelf.
          float dx = q.x - (h(id + 7.0) - 0.5) * 1.6;
          if (h(id + 8.0) < 0.5) { if (abs(dx) < 0.45 && q.y < 2.1) c *= 0.35; }
          else { if (abs(dx) < 0.5 && abs(q.y - 1.7) < 0.32) c = mix(vec3(0.15, 0.2, 0.25), vec3(0.6, 0.4, 0.2), h(id + 9.0)); }
        } else if (t == max(ty, 0.0)) c = v.y > 0.0 ? vec3(0.62) : vec3(0.22, 0.15, 0.1);
        else c *= 0.8;
        // Furniture: dark shapes standing part of the way in.
        float tf = -(deep * 0.55) / v.z;
        vec3 f = p + v * tf;
        float col = floor((f.x + 1.5) / 0.6), tall = h(id * 3.0 + col) ;
        if (tf < t && tall > 0.35 && f.y < 0.4 + tall * 1.3 && abs(fract((f.x + 1.5) / 0.6) - 0.5) < 0.42) { c = wall * 0.16; q = f; }
        // One lamp, hung from the ceiling.
        vec3 lamp = vec3((h(id + 4.0) - 0.5) * 1.4, 2.5, -deep * 0.5);
        float ld = length(q - lamp);
        vec3 tint = state == 2.0 ? vec3(0.55, 0.85, 1.0) : vec3(1.0, 0.66, 0.32);
        float lit = 1.9 / (0.6 + ld * ld * 0.7);
        vec3 room;
        if (state == 1.0 || state == 2.0) {
          room = c * tint * lit * (0.7 + 0.8 * h(id + 6.0));
          vec3 toL = lamp - p; float along = dot(toL, v); float off = length(toL - v * along);
          room += tint * smoothstep(0.16, 0.1, off) * 2.6;
        } else if (state == 3.0) {
          // On fire inside: light climbing the walls from the floor, smoke under the ceiling.
          float fl = 0.75 + 0.25 * sin(uT * 13.0 + id) + 0.2 * sin(uT * 31.0 + id * 2.0);
          float tongue = n2(vec2(q.x * 2.5 + id, q.y * 1.6 - uT * 2.4)) + 0.5 * n2(vec2(q.x * 6.0, q.y * 4.0 - uT * 4.0));
          room = mix(vec3(1.0, 0.16, 0.02), vec3(2.6, 1.2, 0.3), smoothstep(0.5, 1.2, tongue + 0.5 - q.y * 0.3)) * fl * smoothstep(3.2, 0.2, q.y) * 1.5 + c * vec3(0.5, 0.14, 0.03);
        } else room = c * vec3(0.016, 0.014, 0.018);
        // Curtains or a blind, drawn part of the way across.
        if (state < 3.0 && h(id + 11.0) < 0.55) {
          float open = 0.25 + h(id + 12.0) * 1.1;
          float fold = 0.75 + 0.25 * sin(p.x * 34.0);
          if (h(id + 13.0) < 0.6 ? abs(p.x) > open : p.y > 1.2 + open) room = (state == 0.0 ? vec3(0.018) : tint * 0.34) * wall * 2.2 * (h(id + 13.0) < 0.6 ? fold : 0.8 + 0.2 * step(0.5, fract(p.y * 14.0)));
        }
        // The glass: more mirror the more you look along it. It shows the red sky and the fires down the street.
        float fres = 0.05 + 0.75 * pow(1.0 - abs(v.z), 4.0);
        float up = v.y + 0.06 * (n2(vRoom.xy * 1.3 + id) - 0.5);
        vec3 sky = mix(vec3(0.2, 0.065, 0.035), vec3(0.016, 0.014, 0.026), smoothstep(-0.05, 0.5, up));
        sky *= 0.6 + 0.8 * n2(vec2(v.x * 9.0 + id * 0.3, up * 14.0));
        vec3 glass = mix(room, sky, fres);
        if (state == 4.0) {
          // Smashed: long splinters left in the frame, more along the foot of it, and cracks running into them.
          vec2 e = vPane; float side = min(e.x, 1.0 - e.x), end = min(e.y * 0.8, 1.0 - e.y);
          float s1 = abs(fract(e.y * 3.3 + h(id) * 5.0 + e.x) - 0.5), s2 = abs(fract(e.x * 2.6 + h(id + 1.0) * 5.0 + e.y * 0.6) - 0.5);
          float jag = max(0.34 * h(floor(e.y * 3.3 + h(id) * 5.0 + e.x) + id) * (1.0 - 2.0 * s1) - side, 0.42 * h(floor(e.x * 2.6 + h(id + 1.0) * 5.0 + e.y * 0.6) + id) * (1.0 - 2.0 * s2) - end);
          glass = jag > 0.0 ? mix(room, sky, fres * 0.8) + vec3(0.012, 0.013, 0.016) + 0.07 * smoothstep(0.012, 0.0, jag) : room;
        }
        gl_FragColor = vec4(glass, 1.0);
        #include <fog_fragment>
      }`,
  });
}

/* ---------------------------------------------------------------- signs */

const SIGNS: [string, string][] = [['HALO NOODLES', '#ffb45a'], ['MERIDIAN BANK', '#9fe0ff'], ['PHARMACY', '#8dffb0'], ['ORBIT LINE  ↓', '#ffffff'], ['TIDE & SONS', '#ff8f6a'], ['24 HOURS', '#ff5a8a'], ['REPAIRS', '#ffd070'], ['KESTREL HOTEL', '#ff6a5a']];
function signTex(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = SIGNS.length * 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#08080a'; g.fillRect(0, 0, 512, c.height);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  SIGNS.forEach(([s, col], i) => {
    g.font = '600 38px "Helvetica Neue", Arial, sans-serif';
    g.fillStyle = col;
    g.fillText(s.split('').join(' '), 256, i * 64 + 34, 470);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/* ---------------------------------------------------------------- stacking */

/** Something burnt or burning: walls within `r` of it are blackened, most of all above it. */
export interface Soot { at: THREE.Vector3; r: number }

const _p = new THREE.Vector3(), _c = new THREE.Color();

export class Stack {
  private lists = new Map<Mat | 'sign', THREE.BufferGeometry[]>();
  private rooms = 0;
  constructor(public soot: Soot[] = []) {}

  /** One part at `m`. `tint` colours the walls; `along` and `up` carry the pattern of the wall on from its neighbour. */
  add(name: string, m: THREE.Matrix4, tint = 0xffffff, room: number = ROOM.dark, along = 0, up = 0): void {
    const parts = kit.get(name);
    if (!parts) throw new Error('missing city part ' + name);
    const right = new THREE.Vector3().setFromMatrixColumn(m, 0).normalize();
    const id = ++this.rooms * 1.37 + 0.5;
    for (const { mat, geo } of parts) {
      const g = geo.clone(), pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute, col = g.attributes.color as THREE.BufferAttribute;
      const n = pos.count;
      if (mat === 'pane') {
        const a = new Float32Array(n * 3), b = new Float32Array(n * 4), e = new Float32Array(n * 2);
        for (let i = 0; i < n; i++) {
          right.toArray(a, i * 3);
          b.set([pos.getX(i), pos.getY(i), id, room], i * 4);
          // Each pane is a quad of its own: which corner of it this is.
          const q = i - (i % 4);
          let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
          for (let k = q; k < q + 4; k++) { x0 = Math.min(x0, pos.getX(k)); x1 = Math.max(x1, pos.getX(k)); y0 = Math.min(y0, pos.getY(k)); y1 = Math.max(y1, pos.getY(k)); }
          e.set([(pos.getX(i) - x0) / (x1 - x0), (pos.getY(i) - y0) / (y1 - y0)], i * 2);
        }
        g.setAttribute('aRight', new THREE.BufferAttribute(a, 3));
        g.setAttribute('aRoom', new THREE.BufferAttribute(b, 4));
        g.setAttribute('aPane', new THREE.BufferAttribute(e, 2));
        g.deleteAttribute('color');
      } else if (mat !== 'neon') {
        const wall = mat === 'brick' || mat === 'stone' || mat === 'concrete';
        if (wall) {
          const uv = new Float32Array(n * 2);
          for (let i = 0; i < n; i++) {
            const x = pos.getX(i) + along, y = pos.getY(i) + up, z = pos.getZ(i), ax = Math.abs(nor.getX(i)), ay = Math.abs(nor.getY(i));
            uv.set(ax > 0.7 ? [z, y] : ay > 0.7 ? [x, z] : [x, y], i * 2);
          }
          g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
          _c.set(tint);
        } else _c.set(0xffffff);
        for (let i = 0; i < n; i++) {
          _p.fromBufferAttribute(pos, i).applyMatrix4(m);
          let k = 0.62 + 0.38 * Math.min(1, _p.y / 5);   // the street's grime
          for (const s of this.soot) {
            const dy = _p.y - s.at.y, d = Math.hypot(_p.x - s.at.x, dy > 0 ? dy * 0.5 : dy * 1.5, _p.z - s.at.z) / s.r;
            k *= 1 - 0.85 * Math.max(0, 1 - d) ** 0.7;
          }
          col.setXYZ(i, col.getX(i) * _c.r * k, col.getY(i) * _c.g * k, col.getZ(i) * _c.b * k);
        }
      }
      g.applyMatrix4(m);
      this.push(mat, g);
    }
  }

  /** A lit sign: number `i` of SIGNS on a board `w` x `h` metres. */
  sign(i: number, m: THREE.Matrix4, w: number, h: number, light = 1): void {
    const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv as THREE.BufferAttribute, n = SIGNS.length;
    for (let k = 0; k < 4; k++) uv.setY(k, 1 - (i % n + 1 - uv.getY(k)) / n);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(light), 3));
    this.push('sign', g.applyMatrix4(m));
  }

  /** A plain flat piece (a roof) in the dark material. */
  raw(g: THREE.BufferGeometry): void { g.deleteAttribute('uv'); this.push('dark', g); }

  private push(mat: Mat | 'sign', g: THREE.BufferGeometry): void {
    const l = this.lists.get(mat);
    if (l) l.push(g); else this.lists.set(mat, [g]);
  }

  /** Everything so far, one mesh per material. */
  build(): THREE.Group {
    const out = new THREE.Group(), M = materials();
    for (const [mat, list] of this.lists) {
      const g = mergeGeometries(list, false)!;
      list.forEach((x) => x.dispose());
      const mesh = new THREE.Mesh(g, M[mat]);
      mesh.castShadow = mesh.receiveShadow = mat !== 'pane' && mat !== 'neon' && mat !== 'sign';
      out.add(mesh);
    }
    this.lists.clear();
    return out;
  }
}

/** Keep what moves behind the glass moving. */
export const cityTime = (t: number): void => { clock.value = t; };

export interface Building {
  /** Middle of the front wall, at street level, and the way it looks (0 = +z). */
  x: number; z: number; ry: number;
  bays: number; floors: number; deep: number;
  tint: number;
  /** The part for each bay of each floor above the street (f from 1), and at the street. */
  wall: (i: number, f: number) => string;
  ground: (i: number) => string;
  /** Plain wall for its sides and back. */
  side: string;
  top: 'cornice' | 'coping';
  room: (i: number, f: number) => number;
  /** Bays gone from the front (f from 1), and from its right-hand side (j from the front back). */
  gone?: (i: number, f: number) => boolean;
  goneSide?: (j: number, f: number) => boolean;
  y?: number;
}

/** Puts up one building; `place` then gives the spot for anything to hang on it. */
export function raise(s: Stack, b: Building): { place: (x: number, y: number, z: number, ry?: number) => THREE.Matrix4; height: number } {
  const base = new THREE.Matrix4().makeRotationY(b.ry).setPosition(b.x, b.y ?? 0, b.z);
  const place = (x: number, y: number, z: number, ry = 0) => base.clone().multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z));
  const w = b.bays * BAY, d = b.deep * BAY, at = (f: number) => (f ? GROUND + (f - 1) * FLOOR : 0);
  const H = at(b.floors);
  const X = (i: number) => (i - (b.bays - 1) / 2) * BAY;
  const torn = new Set(['stone', 'concrete']);
  const stuff = b.wall(0, 1).split('_')[0];
  const gone = (i: number, f: number) => f >= 1 && f < b.floors && i >= 0 && i < b.bays && !!b.gone?.(i, f);
  const guts = new Set<string>();
  for (let f = 0; f < b.floors; f++) for (let i = 0; i < b.bays; i++) {
    const here = place(X(i), at(f), 0);
    if (!f) { s.add(b.ground(i), here, b.tint, b.room(i, 0), X(i)); continue; }
    if (gone(i, f)) { guts.add(`${i},${f},0`); guts.add(`${i},${f + 1},1`); continue; }
    // Next to a gap, a wall with a piece out of it.
    const part = !torn.has(stuff) ? null : gone(i + 1, f) ? 'r' : gone(i - 1, f) ? 'l' : gone(i, f + 1) ? 'top' : gone(i, f - 1) ? 'foot' : null;
    if (part) { s.add(`${stuff}_torn_${part}`, here, b.tint, ROOM.dark, X(i), at(f)); guts.add(`${i},${f},1`); guts.add(`${i},${f + 1},1`); }
    else s.add(b.wall(i, f), here, b.tint, b.room(i, f), X(i), at(f));
  }
  // Rooms behind what is missing, each walled off from the next.
  const walls = new Set<string>();
  for (const g of guts) {
    const [i, f, back] = g.split(',').map(Number);
    if (f >= b.floors || (back && guts.has(`${i},${f},0`))) continue;
    s.add(`gut${(i * 2 + f) % 3}`, place(X(i), at(f), back ? -0.36 : 0), b.tint);
    for (const e of [i, i + 1]) if (e < b.bays || !b.goneSide?.(0, f)) walls.add(`${e},${f}`);
  }
  for (const k of walls) { const [e, f] = k.split(',').map(Number); s.add('party', place(X(e) - BAY / 2 - (e === b.bays ? 0.1 : e ? 0 : -0.1), at(f), -0.3), b.tint); }
  // Where the next room is behind a sound wall, and so was never built: close off the dark between them.
  const built = (i: number, f: number) => guts.has(`${i},${f},0`) || guts.has(`${i},${f},1`);
  for (const k of walls) {
    const [e, f] = k.split(',').map(Number);
    if (built(e - 1, f) && built(e, f)) continue;
    const g = new THREE.PlaneGeometry(4, FLOOR).rotateY(Math.PI / 2).translate(0, FLOOR / 2, -2.3);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(0.03), 3));
    s.raw(g.applyMatrix4(place(X(e) - BAY / 2 + (built(e, f) ? -0.12 : 0.12), at(f), 0)));
  }
  // Sides and back.
  for (let f = 0; f < b.floors; f++) {
    for (let j = 0; j < b.deep; j++) {
      const z = -(j + 0.5) * BAY;
      for (const side of [-1, 1]) {
        if (side > 0 && f && b.goneSide?.(j, f)) continue;
        const name = side > 0 && f && torn.has(stuff) && b.goneSide ? (b.goneSide(j, f + 1) && f + 1 < b.floors ? `${stuff}_torn_top` : b.goneSide(j - 1, f) ? `${stuff}_torn_r` : b.side) : b.side;
        // The ground floor is taller: a second course fills the rest.
        s.add(name, place(side * w / 2, at(f), z, side * Math.PI / 2), b.tint, 0, z, at(f));
        if (!f) s.add(b.side, place(side * (w / 2 - 0.02), GROUND - FLOOR, z, side * Math.PI / 2), b.tint, 0, z, GROUND - FLOOR);
      }
    }
    for (let i = 0; i < b.bays; i++) {
      s.add(b.side, place(X(i), at(f), -d, Math.PI), b.tint, 0, X(i), at(f));
      if (!f) s.add(b.side, place(X(i), GROUND - FLOOR, -d + 0.02, Math.PI), b.tint, 0, X(i), GROUND - FLOOR);
    }
  }
  // Roof and its edge, except over a collapse.
  const open = (i: number) => gone(i, b.floors - 1), openSide = (j: number) => !!b.goneSide?.(j, b.floors - 1);
  for (let i = 0; i < b.bays; i++) {
    if (!open(i)) s.add(b.top, place(X(i), H, 0), b.tint, 0, X(i));
    s.add('coping', place(X(i), H, -d, Math.PI), b.tint, 0, X(i));
    for (let j = 0; j < b.deep; j++) {
      if (open(i) && j < 2) continue;
      const g = new THREE.PlaneGeometry(BAY, BAY).rotateX(-Math.PI / 2);
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12).fill(0.07), 3));
      s.raw(g.applyMatrix4(place(X(i), H + 0.02, -(j + 0.5) * BAY)));
    }
  }
  for (let j = 0; j < b.deep; j++) for (const side of [-1, 1]) if (side < 0 || !openSide(j)) s.add('coping', place(side * w / 2, H, -(j + 0.5) * BAY, side * Math.PI / 2), b.tint, 0, j * BAY);
  return { place, height: H };
}

/* ---------------------------------------------------------------- the block by the barricade */

export interface Block {
  group: THREE.Group;
  /** Where the shell hits, and what is burning already. */
  blastAt: THREE.Vector3; fires: { at: THREE.Vector3; size: number }[];
  /** Blow the front off the third house (or put it back). */
  blow(on: boolean): void;
}

/**
 * Four houses, 36 m of street, fronts at x = `x` looking toward -x, from z = `z1` down to z1 - 36: brick flats over shops,
 * a glass block, a stone house with balconies (the one that is hit), and a concrete one already half down.
 */
export function makeBlock(x: number, z1: number, y = 0.25, seed = 4): Block {
  const r = rng(seed), group = new THREE.Group(), ry = -Math.PI / 2;
  const lit = (p: number, cool = 0.3) => { const q = r(); return q < p ? (r() < cool ? ROOM.cool : ROOM.warm) : q > 0.9 ? ROOM.smashed : ROOM.dark; };
  // Each building draws its rooms once, so that the house before and after the blast is the same house.
  const roomsOf = (p: number, cool?: number) => { const m = new Map<string, number>(); return (i: number, f: number) => { const k = `${i},${f}`; if (!m.has(k)) m.set(k, lit(p, cool)); return m.get(k)!; }; };
  const common = { x, y, ry, bays: 3, deep: 4 };
  const ruin = new THREE.Vector3(x + 1, y + 19, z1 - 28), blastAt = new THREE.Vector3(x - 0.4, y + GROUND + FLOOR * 2, z1 - 22.5);
  const s = new Stack([{ at: ruin, r: 7 }]);

  // Brick, four floors, over a noodle bar and the door to the flats.
  const a = raise(s, {
    ...common, z: z1 - 4.5, floors: 5, tint: 0xd07a5c, side: 'brick_blank', top: 'cornice',
    wall: () => 'brick_bay', ground: (i) => ['shop_green', 'lobby', 'shop_green'][i], room: roomsOf(0.4, 0.1),
  });
  for (let f = 2; f < 5; f++) s.add('escape', a.place(0, GROUND + (f - 1) * FLOOR, 0));
  s.add('ledge', a.place(-3, GROUND - 0.2, 0), 0xb0a290); s.add('ledge', a.place(0, GROUND - 0.2, 0), 0xb0a290); s.add('ledge', a.place(3, GROUND - 0.2, 0), 0xb0a290);
  s.add('awning', a.place(-3, 0, 0.06));
  s.sign(0, a.place(-3, 3.42, 0.2), 2.5, 0.42); s.sign(6, a.place(3, 3.42, 0.2), 2.5, 0.42, 0.12);
  for (const [i, f] of [[-3, 2], [3, 1], [3, 3]]) s.add('aircon', a.place(i + 0.2, GROUND + (f - 1) * FLOOR + 0.45, 0.02));
  s.add('tank', a.place(-1.5, a.height, -6)); s.add('plant', a.place(2, a.height, -8));

  // Glass, seven floors.
  const b = raise(s, {
    ...common, z: z1 - 13.5, floors: 8, tint: 0xb4bac0, side: 'concrete_blank', top: 'coping',
    wall: () => 'glass_bay', ground: (i) => ['shop_dark', 'shop_dark', 'lobby'][i], room: roomsOf(0.34, 0.7),
  });
  s.sign(1, b.place(-3, 3.42, 0.2), 2.5, 0.42); s.sign(1, b.place(0, 3.42, 0.2), 2.5, 0.42);
  s.add('blade_sign', b.place(-4.4, GROUND + 0.6, 0.1));
  for (const side of [-1, 1]) s.sign(7, b.place(-4.4 + side * 0.12, GROUND + 1.9, 0.75, side * Math.PI / 2).multiply(new THREE.Matrix4().makeRotationZ(Math.PI / 2)), 2.5, 0.6);
  s.add('plant', b.place(-1, b.height, -5)); s.add('mast', b.place(2.6, b.height, -8));

  // Concrete, seven floors, its near corner gone from the fourth up.
  const d = raise(s, {
    ...common, z: z1 - 31.5, floors: 7, tint: 0xc8c2b6, side: 'concrete_blank', top: 'coping',
    wall: () => 'concrete_bay', ground: (i) => ['shop_dark', 'shutter', 'shutter'][i], room: roomsOf(0.12),
    gone: (i, f) => f >= (i === 2 ? 3 : i === 1 ? 5 : 99), goneSide: (j, f) => f >= (j === 0 ? 4 : j === 1 ? 6 : 99),
  });
  s.sign(2, d.place(-3, 3.42, 0.2), 2.5, 0.42, 0.8);
  s.add('rubble', d.place(3.2, -0.1, 1.6)); s.add('rubble', d.place(0.6, -0.1, 1.2, 1));
  group.add(s.build());

  // Stone, five floors: once whole, once hit.
  const rooms = roomsOf(0.4, 0.15);
  const c = (stack: Stack, hit: boolean) => {
    const open = new Set(['1,2', '1,3', '2,2']);
    const k = raise(stack, {
      ...common, z: z1 - 22.5, floors: 6, tint: 0xe6cca8, side: 'brick_blank', top: 'cornice',
      wall: (i, f) => ((i + f) % 2 && f < 5 ? 'stone_balcony' : 'stone_bay'), ground: (i) => ['shop_red', 'lobby', 'shop_red'][i],
      room: (i, f) => (hit && f && rooms(i, f) !== ROOM.smashed ? (f === 4 && i < 2 ? ROOM.fire : ROOM.smashed) : hit && !f ? ROOM.smashed : rooms(i, f)),
      gone: hit ? (i, f) => open.has(`${i},${f}`) : undefined,
    });
    for (const i of [-3, 0, 3]) { stack.add('ledge', k.place(i, GROUND - 0.2, 0), 0xc8b69c); stack.add('ledge', k.place(i, GROUND + FLOOR * 4 - 0.1, 0), 0xc8b69c); }
    for (const e of [-1, 1]) for (let f = 1; f < 6; f++) if (!(hit && e > 0 && f > 1 && f < 4)) stack.add('pier', k.place(e * 4.5, GROUND + (f - 1) * FLOOR, 0, e < 0 ? -Math.PI / 2 : 0), 0xc8b69c);
    stack.sign(4, k.place(-3, 3.42, 0.2), 2.5, 0.42, hit ? 0.04 : 1); stack.sign(5, k.place(3, 3.42, 0.2), 2.5, 0.42, hit ? 0.04 : 1);
    if (!hit) stack.add('awning', k.place(3, 0, 0.06));
    else { stack.add('rubble', k.place(1, -0.1, 1.3)); stack.add('rubble', k.place(3.4, -0.1, 1.7, 2)); }
    stack.add('tank', k.place(1.5, k.height, -7));
    return stack.build();
  };
  const whole = c(new Stack(), false), blown = c(new Stack([{ at: blastAt.clone().add(new THREE.Vector3(0, 1.5, 0)), r: 8 }]), true);
  blown.visible = false;
  group.add(whole, blown);
  return {
    group, blastAt,
    fires: [{ at: ruin, size: 4 }, { at: new THREE.Vector3(x + 2, y + GROUND + FLOOR * 2, z1 - 28.5), size: 2.6 }],
    blow(on) { whole.visible = !on; blown.visible = on; },
  };
}

/** Lumps of wall thrown out by a blast, falling and tumbling until they lie in the street. */
export function makeDebris(n = 46) {
  const group = new THREE.Group(), r = rng(12), M = materials();
  const list = Array.from({ length: n }, (_, i) => {
    const geo = kit.get(`chunk${r() < 0.5 ? 2 : r() < 0.6 ? 0 : 1}`)![0].geo.clone();
    const m = new THREE.Mesh(geo, M.trim);
    m.castShadow = true;
    m.visible = false;
    group.add(m);
    return { m, v: new THREE.Vector3(), spin: new THREE.Vector3(), i };
  });
  return {
    group,
    /** From `at`, mostly the way `out` points. */
    burst(at: THREE.Vector3, out: THREE.Vector3): void {
      for (const c of list) {
        c.m.visible = true;
        c.m.position.copy(at).add(new THREE.Vector3((r() - 0.5) * 1, (r() - 0.3) * 6, (r() - 0.5) * 6));
        c.v.copy(out).multiplyScalar(2 + r() * 9).add(new THREE.Vector3((r() - 0.5) * 3, r() * 6, (r() - 0.5) * 8));
        c.spin.set(r() - 0.5, r() - 0.5, r() - 0.5).multiplyScalar(14);
        c.m.scale.setScalar(0.5 + r() * 0.9);
      }
    },
    update(dt: number): void {
      for (const c of list) {
        if (!c.m.visible || c.v.lengthSq() === 0) continue;
        c.v.y -= 14 * dt;
        c.m.position.addScaledVector(c.v, dt);
        c.m.rotation.x += c.spin.x * dt; c.m.rotation.y += c.spin.y * dt; c.m.rotation.z += c.spin.z * dt;
        if (c.m.position.y < 0.15) {
          c.m.position.y = 0.15;
          if (c.v.y < -3) { c.v.set(c.v.x * 0.4, -c.v.y * 0.25, c.v.z * 0.4); c.spin.multiplyScalar(0.4); } else c.v.set(0, 0, 0);
        }
      }
    },
  };
}
