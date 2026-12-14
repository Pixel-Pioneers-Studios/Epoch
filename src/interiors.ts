import * as THREE from 'three';
import * as M from './models';
import { mulberry32 } from './noise';
import { surface } from './surface';
import type { Collider } from './world';

/**
 * Interiors are built fresh when you walk in and fully disposed when you walk out.
 * They sit far from the outdoor valley so nothing outside can wander into them.
 */
export const INTERIOR_ORIGIN = new THREE.Vector3(600, 0, 600);

export type InteriorKind = 'cave' | 'hut';
export type Painting = 'hands' | 'fire' | 'hunt' | 'god' | 'huts' | 'cloaks' | 'fields' | 'pots' | 'tablets' | 'copper';

export interface Spot { id: 'exit' | 'rest' | 'paintings'; pos: THREE.Vector3; r: number }

export interface Interior {
  kind: InteriorKind;
  root: THREE.Group;
  spawn: THREE.Vector3;
  face: number;
  /** Walkable ellipse around INTERIOR_ORIGIN. */
  rx: number;
  rz: number;
  colliders: Collider[];
  spots: Spot[];
  fires: M.FireRig[];
  bg: THREE.Color;
}

const W = (x: number, z: number) => new THREE.Vector3(INTERIOR_ORIGIN.x + x, 0, INTERIOR_ORIGIN.z + z);

function hearth(rng: () => number, x: number, z: number, scale: number, intensity: number): M.FireRig {
  const f = M.makeFire(rng);
  f.root.position.set(x, 0, z);
  f.root.scale.setScalar(scale);
  f.logs.visible = true;
  f.flames.visible = true;
  f.light.castShadow = false; // point-light shadows are 6 renders each; not worth it indoors
  f.light.intensity = intensity;
  f.light.distance = 16;
  f.light.userData.base = intensity;
  (f.glow.material as THREE.MeshBasicMaterial).opacity = 0.25;
  return f;
}

/** Cool daylight spilling in through the way out. */
function doorLight(x: number, z: number, intensity: number): THREE.PointLight {
  const l = new THREE.PointLight(0xbfd8f0, intensity, 12, 1.5);
  l.position.set(x, 2.2, z);
  return l;
}

function floorPool(r: number): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(r * 1.5, 20),
    new THREE.MeshBasicMaterial({ color: 0xbfd8e6, map: M.softDisc(), transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  return m;
}

function furs(rng: () => number, x: number, z: number, n: number, g: THREE.Group, hides: boolean): void {
  if (!hides) n = Math.ceil(n / 2); // beds of grass are thicker than a skin
  for (let i = 0; i < n; i++) {
    const hide = M.makeBed(hides, Math.floor(rng() * 6));
    hide.position.set(x + (rng() - 0.5) * 1.2 + i * (hides ? 0.4 : 1.3), 0.01 + i * (hides ? 0.035 : 0), z + (rng() - 0.5) * 0.8);
    hide.rotation.y = 1.57 + rng() - 0.5;
    g.add(hide);
  }
}

/* ---------------------------------------------------------------- cave */

/** `lit`: the hearth burns. Before the tribe has fire it is a cold ring of stones, and the cave is dark. */
export function buildCave(paintings: Painting[], lit = true, hides = true): Interior {
  const rng = mulberry32(31);
  const root = new THREE.Group();
  root.position.copy(INTERIOR_ORIGIN);
  const colliders: Collider[] = [];

  const floor = new THREE.Mesh(
    M.lumpy(new THREE.CircleGeometry(10, 28, 0, Math.PI * 2), 0.0, 1),
    surface(new THREE.MeshLambertMaterial({ color: 0x4a4038 }), 'plain'),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.scale.y = 0.8;
  floor.receiveShadow = true;
  root.add(floor);

  // Walls: two layers of boulders around the back and sides. The front is left open so the camera can see in.
  for (let layer = 0; layer < 2; layer++) {
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * (-0.08 + (i / n) * 1.16);
      const rx = 9.2 + layer * 0.6, rz = 7.4 + layer * 0.6;
      const r = M.makeRock(rng, 2.2 + rng() * 0.9 - layer * 0.4, [0x5e564d, 0x6a6157, 0x544c44][i % 3]);
      r.position.set(Math.cos(a) * rx, 0.8 + layer * 2.6, -Math.sin(a) * rz);
      root.add(r);
      if (layer === 0) colliders.push({ x: INTERIOR_ORIGIN.x + Math.cos(a) * rx, z: INTERIOR_ORIGIN.z - Math.sin(a) * rz, r: 2.0 });
    }
  }
  // Low rocks framing the mouth, either side of the way out.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const r = M.makeRock(rng, 1.3 - i * 0.25, 0x5e564d);
      r.position.set(s * (4.2 + i * 1.6), 0.4, 5.6 - i * 0.9);
      root.add(r);
      colliders.push({ x: INTERIOR_ORIGIN.x + s * (4.2 + i * 1.6), z: INTERIOR_ORIGIN.z + 5.6 - i * 0.9, r: 1.1 - i * 0.2 });
    }
  }
  for (let i = 0; i < 14; i++) {
    const x = (rng() - 0.5) * 13, z = (rng() - 0.6) * 9;
    const r = M.makeRock(rng, 0.15 + rng() * 0.2, 0x5a5149);
    r.position.set(x, 0.05, z);
    root.add(r);
  }

  const pool = floorPool(2.6);
  pool.position.z = 6;
  root.add(pool);

  root.add(doorLight(0, 6.5, 14));
  const fire = hearth(rng, 2.6, 0.6, 0.8, 30);
  if (!lit) {
    fire.logs.visible = false;
    fire.flames.visible = false;
    fire.light.userData.base = 0;
    fire.light.intensity = 0;
    (fire.glow.material as THREE.MeshBasicMaterial).opacity = 0;
  }
  root.add(fire.root);
  colliders.push({ x: INTERIOR_ORIGIN.x + 2.6, z: INTERIOR_ORIGIN.z + 0.6, r: 0.8 });

  furs(rng, -4.6, -2.6, 4, root, hides);

  // Painted slabs along the back wall.
  const shown = paintings.slice(0, 6);
  shown.forEach((p, i) => {
    const x = (i - (shown.length - 1) / 2) * 2.4;
    const z = -3.9 + Math.abs(x) * 0.18;
    colliders.push({ x: INTERIOR_ORIGIN.x + x, z: INTERIOR_ORIGIN.z + z - 0.3, r: 1.0 });
    const slab = M.mesh(new THREE.BoxGeometry(2.3, 1.8, 0.3), 0x8a7f72);
    slab.position.set(x, 1.6, z - 0.1);
    slab.rotation.y = -x * 0.05;
    root.add(slab);
    const tex = new THREE.CanvasTexture(paint(p, rng));
    tex.colorSpace = THREE.SRGBColorSpace;
    const art = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.58), new THREE.MeshLambertMaterial({ map: tex, transparent: true }));
    art.position.set(x, 1.6, z + 0.07);
    art.rotation.y = slab.rotation.y;
    root.add(art);
  });

  return {
    kind: 'cave', root, spawn: W(0, 4.6), face: Math.PI, rx: 8.4, rz: 6.6, colliders,
    spots: [
      { id: 'exit', pos: W(0, 6.2), r: 1.8 },
      { id: 'rest', pos: W(-4.2, -2.4), r: 2.0 },
      { id: 'paintings', pos: W(0, -2.2), r: 2.4 },
    ],
    fires: [fire],
    bg: new THREE.Color(0x0b0807),
  };
}

/* ---------------------------------------------------------------- hut */

export function buildHut(seed: number, hides = true): Interior {
  const rng = mulberry32(100 + seed);
  const root = new THREE.Group();
  root.position.copy(INTERIOR_ORIGIN);
  const colliders: Collider[] = [];
  const R = 4.4;

  const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 18), surface(new THREE.MeshLambertMaterial({ color: 0x5c4a36 }), 'plain'));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // Back half of the hide wall only: a cutaway, so the camera sees inside.
  const hide = [0x8a6a48, 0x7a5a3c, 0x96764e][seed % 3];
  const wall = new THREE.Mesh(M.lumpy(new THREE.ConeGeometry(R + 0.3, 5.2, 12, 4, true, Math.PI * 0.55, Math.PI * 0.9), 0.06, seed), M.coatMat(hide));
  wall.position.y = 2.6;
  root.add(wall);
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.6 + (i / 6) * 0.8);
    const p = M.mesh(M.cyl(0.05, 0.07, 5.6, 5), 0x5a3b22);
    p.position.set(Math.sin(a) * R * 0.5, 2.6, Math.cos(a) * R * 0.5);
    p.rotation.set(-Math.cos(a) * 0.68, 0, Math.sin(a) * 0.68);
    root.add(p);
  }

  root.add(doorLight(0, R + 0.5, 6));
  const fire = hearth(rng, 0, -0.2, 0.55, 22);
  root.add(fire.root);
  colliders.push({ x: INTERIOR_ORIGIN.x, z: INTERIOR_ORIGIN.z - 0.2, r: 0.6 });

  furs(rng, -2.6, -1.2, 2, root, hides);
  furs(rng, 1.6, -1.8, 2, root, hides);
  // Spears and a bundle of sticks leaning on the wall.
  for (let i = 0; i < 3; i++) {
    const s = M.makeItem('spear');
    s.position.set(2.7 + i * 0.25, 0.2, 0.6 + i * 0.2);
    s.rotation.z = 0.25;
    root.add(s);
  }
  const pile = M.makeStickPile(rng);
  pile.position.set(-2.8, 0, 1.0);
  root.add(pile);

  const pool = floorPool(1.4);
  pool.position.z = R - 0.8;
  root.add(pool);

  return {
    kind: 'hut', root, spawn: W(0, 2.8), face: Math.PI, rx: 3.7, rz: 3.7, colliders,
    spots: [{ id: 'exit', pos: W(0, 3.5), r: 1.3 }],
    fires: [fire],
    bg: new THREE.Color(0x0d0906),
  };
}

/* ---------------------------------------------------------------- lifecycle */

export function animateInterior(i: Interior, t: number): void {
  i.fires.forEach((f, k) => {
    const flick = 0.85 + Math.sin(t * 17 + k) * 0.08 + Math.sin(t * 29 + k) * 0.07;
    f.light.intensity = f.light.userData.base * flick;
    f.flameMeshes.forEach((m, j) => {
      const w = 1 + Math.sin(t * (9 + j * 3) + j) * 0.12;
      m.scale.set(w, 1 + Math.sin(t * (13 + j * 2)) * 0.18, w);
      m.rotation.y = t * (1 + j);
    });
  });
}

/** Keep the player inside the room's walkable ellipse. */
export function clampInterior(i: Interior, p: THREE.Vector3, r: number): void {
  for (const c of i.colliders) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), min = c.r + r;
    if (d < min && d > 1e-4) { p.x += (dx / d) * (min - d); p.z += (dz / d) * (min - d); }
  }
  const lx = (p.x - INTERIOR_ORIGIN.x) / i.rx, lz = (p.z - INTERIOR_ORIGIN.z) / i.rz;
  const e = Math.hypot(lx, lz);
  if (e > 1) {
    p.x = INTERIOR_ORIGIN.x + (lx / e) * i.rx;
    p.z = INTERIOR_ORIGIN.z + (lz / e) * i.rz;
  }
}

/** Free every geometry, texture and non-shared material the interior created. */
export function disposeInterior(i: Interior): void {
  i.root.removeFromParent();
  i.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (M.sharedMats.has(mat)) continue;
      const map = (mat as THREE.MeshLambertMaterial).map;
      if (map !== M.softDisc()) map?.dispose();
      mat.dispose();
    }
  });
  for (const f of i.fires) f.light.dispose();
}

/* ---------------------------------------------------------------- cave paintings */

/** Ochre-and-charcoal paintings of what the tribe has lived through. */
function paint(kind: Painting, rng: () => number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 384;
  const c = cv.getContext('2d')!;
  const ochre = '#9c3b22', dark = '#2a1a12', yellow = '#c98a2c';
  c.lineCap = 'round'; c.lineJoin = 'round';
  const person = (x: number, y: number, s: number, col = dark, arms = 0) => {
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 7 * s;
    c.beginPath(); c.arc(x, y - 62 * s, 11 * s, 0, Math.PI * 2); c.fill();
    c.beginPath();
    c.moveTo(x, y - 50 * s); c.lineTo(x, y - 18 * s);
    c.moveTo(x, y - 18 * s); c.lineTo(x - 13 * s, y + 10 * s);
    c.moveTo(x, y - 18 * s); c.lineTo(x + 13 * s, y + 10 * s);
    c.moveTo(x - 20 * s, y - 40 * s + arms * s); c.lineTo(x, y - 44 * s); c.lineTo(x + 20 * s, y - 40 * s - arms * s);
    c.stroke();
  };
  const deer = (x: number, y: number, s: number) => {
    c.fillStyle = ochre; c.strokeStyle = ochre; c.lineWidth = 6 * s;
    c.beginPath(); c.ellipse(x, y, 48 * s, 20 * s, 0, 0, Math.PI * 2); c.fill();
    c.beginPath();
    for (const lx of [-34, -22, 24, 36]) { c.moveTo(x + lx * s, y + 12 * s); c.lineTo(x + lx * s, y + 46 * s); }
    c.moveTo(x + 40 * s, y - 8 * s); c.lineTo(x + 58 * s, y - 38 * s);
    c.moveTo(x + 58 * s, y - 38 * s); c.lineTo(x + 50 * s, y - 64 * s); c.moveTo(x + 58 * s, y - 38 * s); c.lineTo(x + 74 * s, y - 60 * s);
    c.stroke();
  };
  c.globalAlpha = 0.88;
  switch (kind) {
    case 'hands':
      for (let i = 0; i < 6; i++) {
        const x = 70 + i * 75 + (rng() - 0.5) * 20, y = 140 + (rng() - 0.5) * 120;
        c.fillStyle = i % 2 ? ochre : dark;
        c.beginPath(); c.ellipse(x, y, 22, 28, 0, 0, Math.PI * 2); c.fill();
        for (let f = 0; f < 5; f++) {
          const a = -2.4 + f * 0.42;
          c.beginPath(); c.ellipse(x + Math.cos(a) * 36, y + Math.sin(a) * 40, 6, 16, a + Math.PI / 2, 0, Math.PI * 2); c.fill();
        }
      }
      break;
    case 'fire':
      for (const [col, w, h] of [[ochre, 90, 170], [yellow, 55, 120]] as [string, number, number][]) {
        c.fillStyle = col;
        c.beginPath(); c.moveTo(256 - w, 300); c.quadraticCurveTo(256 - w * 0.3, 300 - h * 0.6, 256, 300 - h); c.quadraticCurveTo(256 + w * 0.3, 300 - h * 0.6, 256 + w, 300); c.fill();
      }
      person(120, 300, 1.2, dark, 18); person(392, 300, 1.2, dark, -18);
      break;
    case 'hunt':
      deer(330, 200, 1.4);
      person(110, 290, 1.2); person(175, 300, 1.1);
      c.strokeStyle = dark; c.lineWidth = 5;
      c.beginPath(); c.moveTo(130, 230); c.lineTo(250, 190); c.stroke();
      break;
    case 'god':
      c.fillStyle = yellow;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        c.beginPath(); c.moveTo(256, 120); c.lineTo(256 + Math.cos(a) * 95, 120 + Math.sin(a) * 95); c.lineTo(256 + Math.cos(a + 0.18) * 95, 120 + Math.sin(a + 0.18) * 95); c.fill();
      }
      person(256, 310, 2.2, dark, 30);
      for (const x of [80, 140, 372, 432]) person(x, 340, 0.8, ochre, -10);
      break;
    case 'huts':
      for (const [x, s] of [[120, 1], [256, 1.3], [392, 1]] as [number, number][]) {
        c.fillStyle = ochre;
        c.beginPath(); c.moveTo(x - 70 * s, 320); c.lineTo(x, 320 - 170 * s); c.lineTo(x + 70 * s, 320); c.fill();
        c.fillStyle = dark; c.fillRect(x - 14 * s, 320 - 50 * s, 28 * s, 50 * s);
      }
      break;
    case 'fields':
      c.strokeStyle = yellow; c.lineWidth = 5;
      for (let i = 0; i < 14; i++) {
        const x = 60 + i * 30 + (rng() - 0.5) * 8;
        c.beginPath(); c.moveTo(x, 330); c.lineTo(x + 6, 200); c.stroke();
        c.fillStyle = yellow; c.beginPath(); c.ellipse(x + 7, 188, 7, 18, 0.1, 0, Math.PI * 2); c.fill();
      }
      person(256, 330, 1.3, dark, 22);
      c.fillStyle = ochre; c.beginPath(); c.arc(420, 80, 34, 0, Math.PI * 2); c.fill();
      break;
    case 'pots':
      for (let i = 0; i < 4; i++) {
        const x = 110 + i * 100, s = 0.9 + (i % 2) * 0.25;
        c.fillStyle = i % 2 ? ochre : dark;
        c.beginPath(); c.ellipse(x, 290 - 20 * s, 42 * s, 55 * s, 0, 0, Math.PI * 2); c.fill();
        c.fillRect(x - 22 * s, 210 - 30 * s, 44 * s, 30 * s);
      }
      break;
    case 'tablets':
      for (let i = 0; i < 3; i++) {
        const x = 70 + i * 135, y = 90 + (i % 2) * 30;
        c.fillStyle = ochre; c.fillRect(x, y, 110, 150);
        c.fillStyle = dark;
        for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) {
          if (rng() < 0.25) continue;
          const wx = x + 14 + k * 24, wy = y + 18 + r * 26;
          if (rng() < 0.3) { c.beginPath(); c.arc(wx + 6, wy + 6, 6, 0, Math.PI * 2); c.fill(); }
          else { c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + 14, wy + 5); c.lineTo(wx, wy + 12); c.fill(); }
        }
      }
      break;
    case 'copper':
      c.fillStyle = ochre;
      c.beginPath(); c.ellipse(170, 300, 95, 110, 0, Math.PI, 0); c.fill();
      c.fillStyle = yellow; c.beginPath(); c.arc(170, 280, 28, 0, Math.PI * 2); c.fill();
      person(370, 320, 1.4, dark, 34);
      c.fillStyle = yellow; c.fillRect(392, 180, 26, 14);
      break;
    case 'cloaks':
      for (let i = 0; i < 4; i++) {
        const x = 100 + i * 105;
        c.fillStyle = ochre;
        c.beginPath(); c.moveTo(x - 32, 320); c.lineTo(x, 175); c.lineTo(x + 32, 320); c.fill();
        c.fillStyle = dark; c.beginPath(); c.arc(x, 160, 18, 0, Math.PI * 2); c.fill();
      }
      break;
  }
  return cv;
}
