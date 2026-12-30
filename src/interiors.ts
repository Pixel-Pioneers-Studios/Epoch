import * as THREE from 'three';
import * as M from './models';
import { mulberry32 } from './noise';
import { surface } from './surface';
import type { Collider } from './world';
import { frieze, paintScene } from './rockart';
import { pebbles, potFrieze } from './pottery';
import { canvasTexture } from './canvas-texture';

/**
 * Interiors are built fresh when you walk in and fully disposed when you walk out.
 * They sit far from the outdoor valley so nothing outside can wander into them.
 */
export const INTERIOR_ORIGIN = new THREE.Vector3(600, 0, 600);

export type InteriorKind = 'cave' | 'hut';
export type Painting = 'hands' | 'fire' | 'hunt' | 'god' | 'huts' | 'cloaks' | 'fields' | 'pots' | 'tablets' | 'copper' | 'ships' | 'nurse' | 'water' | 'vote' | 'shields';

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
      if (layer === 0 && Math.abs(a - Math.PI / 2) < WALL_ARC * 0.75) continue;   // the painted wall stands here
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

  // The painted wall: a hollow of pale rock across the back of the cave, the tribe's story on the stone itself.
  const wall = paintedWall(paintings, rng);
  root.add(wall);
  for (let a = -0.72; a <= 0.721; a += 0.16) colliders.push({ x: INTERIOR_ORIGIN.x + Math.sin(a) * WALL_RX, z: INTERIOR_ORIGIN.z - Math.cos(a) * WALL_RZ - 0.3, r: 0.75 });

  return {
    kind: 'cave', root, spawn: W(0, 4.6), face: Math.PI, rx: 8.4, rz: 6.6, colliders,
    spots: [
      { id: 'exit', pos: W(0, 6.2), r: 1.8 },
      { id: 'rest', pos: W(-4.2, -2.4), r: 2.0 },
      { id: 'paintings', pos: W(0, -2.6), r: 2.4 },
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

/* ---------------------------------------------------------------- the elders' houses of the later lands */

/**
 * Inside the house that stands where the valley had its cave (Place.shelter): the same three things to find, the way out,
 * the furs to rest on and the tribe's story painted on the wall, in a room of the land's own age. `round`: a sunk round
 * house of dry stone, plastered and painted inside (the Golden Hills); `mud`: a whitewashed brick hall with a bench along
 * the back (Between the Rivers); `stone`: a limestone room, plastered, with a timber ceiling (the Bright Coast); `court`: a
 * plastered room with a pebble floor and a painted frieze, open on its courtyard between two columns (the White City). The front
 * is left open, like the hut's, so the camera can see in.
 */
export function buildHall(land: 'round' | 'mud' | 'stone' | 'court', paintings: Painting[], hides = true): Interior {
  const court = land === 'court', kind = court ? 'stone' : land; // the courtyard house is built like the stone one, and finished its own way
  const rng = mulberry32(kind === 'round' ? 211 : kind === 'mud' ? 212 : 213);
  const root = new THREE.Group();
  root.position.copy(INTERIOR_ORIGIN);
  const colliders: Collider[] = [];
  const col = (x: number, z: number, r: number) => colliders.push({ x: INTERIOR_ORIGIN.x + x, z: INTERIOR_ORIGIN.z + z, r });
  const plaster = kind === 'round' ? 0xb49a76 : kind === 'mud' ? 0xd6c7a6 : 0xe0d6c0;
  const floorC = kind === 'round' ? 0x6e5840 : kind === 'mud' ? 0x8a7050 : 0x9a8a70;
  const W2 = kind === 'round' ? 5.6 : 6.2, D2 = kind === 'round' ? 5.6 : 4.6, H = kind === 'round' ? 2.2 : 3.1;
  if (court) for (const x of [-3.4, 3.4]) col(x, D2 - 0.2, 0.4);

  const floor = new THREE.Mesh(
    kind === 'round' ? new THREE.CircleGeometry(W2, 32) : new THREE.PlaneGeometry(W2 * 2, D2 * 2 + 2),
    surface(new THREE.MeshLambertMaterial({ color: floorC }), 'plain'),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // The back of the room: a half ring of dry stone for the round house, three walls for the others: limestone blocks on the
  // coast, whitewashed brick on the plain.
  const wallMat = kind === 'mud' ? M.coatMat(plaster) : new THREE.MeshLambertMaterial({ map: masonry(kind === 'round', kind === 'round' ? 0x9a8a70 : 0xd0c4a8) });
  if (kind === 'round') {
    const ring = new THREE.Mesh(M.lumpy(new THREE.CylinderGeometry(W2, W2, H, 40, 3, true, Math.PI * 0.5, Math.PI), 0.05, 3), wallMat);
    ring.material.side = THREE.DoubleSide;
    (ring.material.map as THREE.Texture).repeat.set(5, 1);
    // A band of mud plaster where the paintings are, as at Çatalhöyük: they painted on plaster, not on bare stone.
    const band = new THREE.Mesh(new THREE.CylinderGeometry(W2 - 0.12, W2 - 0.12, 1.5, 40, 1, true, Math.PI * 0.72, Math.PI * 0.56), M.coatMat(plaster));
    band.material.side = THREE.DoubleSide;
    band.position.y = 1.3;
    root.add(band);
    ring.position.y = H / 2;
    root.add(ring);
    // Dry stone shows below the plaster, where it has worn off at the foot of the wall.
    for (let i = 0; i < 26; i++) {
      const a = Math.PI * (0.52 + (i / 25) * 0.96);
      const r = M.makeRock(rng, 0.32 + rng() * 0.18, [0x8a7c66, 0x9a8a70, 0x7a6e5a][i % 3]);
      r.position.set(Math.sin(a) * (W2 - 0.1), 0.15, Math.cos(a) * (W2 - 0.1));
      root.add(r);
    }
    // The roof from inside: reeds on rafters, rising to the post.
    const roof = new THREE.Mesh(new THREE.ConeGeometry(W2 + 0.3, 3.4, 32, 1, true, Math.PI * 0.5, Math.PI), M.coatMat(0x6a5634));
    roof.material.side = THREE.DoubleSide;
    roof.position.y = H + 1.7;
    root.add(roof);
    const post = M.mesh(M.cyl(0.14, 0.18, H + 3.4, 8), 0x5a3b22);
    post.position.set(-0.9, (H + 3.4) / 2, -1.4);
    root.add(post);
    col(-0.9, -1.4, 0.35);
  } else {
    const back = new THREE.Mesh(M.lumpy(new THREE.BoxGeometry(W2 * 2, H, 0.4, 24, 6, 1), 0.02, 5), wallMat);
    back.position.set(0, H / 2, -D2);
    root.add(back);
    for (const sx of [-1, 1]) {
      const side = new THREE.Mesh(M.lumpy(new THREE.BoxGeometry(0.4, H, D2 * 2, 1, 6, 16), 0.02, 6 + sx), wallMat);
      side.position.set(sx * W2, H / 2, 0);
      root.add(side);
    }
    if (kind === 'stone') { const m = wallMat.map!; m.repeat.set(3, 1); }
    if (court) courtyard(root, rng, paintings, W2, D2, H);
    // The roof from below: reed matting (on the plain) or boards (on the coast) laid over the beams.
    const ceil = M.mesh(new THREE.BoxGeometry(W2 * 2 + 0.4, 0.08, D2 * 2 + 0.4), kind === 'mud' ? 0x8a7448 : 0x6e5434);
    ceil.position.y = H + 0.05;
    root.add(ceil);
    // A dado of darker plaster (or the stone's footing) round the foot of the walls.
    const dado = M.mesh(new THREE.BoxGeometry(W2 * 2 - 0.1, 0.6, 0.05), court ? 0x7c3a2c : kind === 'mud' ? 0x9c7a56 : 0xa89c84);
    dado.position.set(0, 0.3, -D2 + 0.23);
    root.add(dado);
    // Ceiling beams: palm trunks on the plain, cedar on the coast.
    for (let i = 0; i < 9; i++) {
      const b = M.mesh(M.cyl(0.1, 0.11, D2 * 2 + 0.4, 7), kind === 'mud' ? 0x6a4a2a : 0x5a3b22);
      b.rotation.x = Math.PI / 2;
      b.position.set(-W2 + 0.6 + i * ((W2 * 2 - 1.2) / 8), H - 0.1, 0);
      root.add(b);
    }
    if (kind === 'stone' && !court) { // a plastered panel on the dressed stone, for the paintings
      const panel = M.mesh(new THREE.BoxGeometry(9.6, 1.7, 0.05), 0xe6dcc6);
      panel.position.set(0, 1.75, -D2 + 0.21);
      root.add(panel);
    }
    // A bench of brick (or stone) along the back wall, where the furs are.
    const bench = M.mesh(new THREE.BoxGeometry(4.2, 0.45, 1.2), kind === 'mud' ? 0xb89a72 : 0xc2b69c);
    bench.position.set(-W2 + 2.4, 0.225, -D2 + 0.8);
    root.add(bench);
    col(-W2 + 1.6, -D2 + 0.8, 0.8); col(-W2 + 3.2, -D2 + 0.8, 0.8);
    // Storage jars, and on the coast a couple of amphorae.
    for (let i = 0; i < 4; i++) {
      const pot = court ? M.make5(i % 2 ? 'jar_black' : 'jar_red') : M.makePot(rng, kind === 'stone' && i % 2 ? 1.5 : 1.2);
      if (court) { pot.scale.setScalar(1.35 - (i >> 1) * 0.25); pot.rotation.y = i * 1.3; }
      pot.position.set(W2 - 0.7 - (i % 2) * 0.7, 0, -D2 + 0.8 + Math.floor(i / 2) * 0.8);
      root.add(pot);
    }
    col(W2 - 1.0, -D2 + 1.2, 1.0);
  }

  root.add(doorLight(0, D2 + 0.4, court ? 22 : 10));
  const fire = hearth(rng, kind === 'round' ? 2.0 : 1.6, kind === 'round' ? 0.8 : 0.4, 0.6, 24);
  if (kind !== 'round') {
    // A raised clay hearth with a rim, not a ring of stones on the floor.
    const rim = M.mesh(M.cyl(0.85, 0.9, 0.22, 14), 0x9a7a5a);
    rim.position.set(1.6, 0.11, 0.4);
    root.add(rim);
    fire.root.position.y = 0.22;
  }
  root.add(fire.root);
  col(kind === 'round' ? 2.0 : 1.6, kind === 'round' ? 0.8 : 0.4, 0.8);

  const restAt = kind === 'round' ? { x: -3.2, z: -2.2 } : { x: -W2 + 2.4, z: -D2 + 0.8 };
  const bedGroup = new THREE.Group();
  furs(rng, restAt.x - 0.8, restAt.z, 3, bedGroup, hides);
  if (kind !== 'round') bedGroup.position.y = 0.45;
  root.add(bedGroup);

  // The tribe's story, painted on the plaster of the back wall.
  const shown = court ? [] : paintings.slice(0, kind === 'round' ? 4 : 5);
  shown.forEach((p, i) => {
    const tex = canvasTexture(paintScene(p, rng, i === shown.length - 1 ? 0.05 : 0.25));
    tex.colorSpace = THREE.SRGBColorSpace;
    const art = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.28), new THREE.MeshLambertMaterial({ map: tex, transparent: true }));
    if (kind === 'round') {
      const a = Math.PI * (0.78 + (i / Math.max(1, shown.length - 1)) * 0.44), r = W2 - 0.22; // in front of the band: a flat picture on a curve stands off it at the ends
      art.position.set(Math.sin(a) * r, 1.3, Math.cos(a) * r);
      art.rotation.y = a + Math.PI;
    } else {
      art.position.set((i - (shown.length - 1) / 2) * 1.9, 1.75, -D2 + 0.27);
    }
    root.add(art);
  });

  const front = kind === 'round' ? W2 - 0.6 : D2;
  const pool = floorPool(1.8);
  pool.position.z = front - 0.4;
  root.add(pool);

  return {
    kind: 'cave', root, spawn: W(0, front - 1.2), face: Math.PI, rx: W2 - 0.7, rz: kind === 'round' ? W2 - 0.7 : D2 - 0.4, colliders,
    spots: [
      { id: 'exit', pos: W(0, front - 0.4), r: 1.6 },
      { id: 'rest', pos: W(restAt.x, restAt.z + 1.0), r: 1.8 },
      { id: 'paintings', pos: W(0, kind === 'round' ? -3.6 : -D2 + 1.6), r: 2.0 },
    ],
    fires: [fire],
    bg: new THREE.Color(0x0d0906),
  };
}

/** What makes the stone room the courtyard house's: a pebble floor, plaster, the frieze along the back wall, and columns where it opens. */
function courtyard(root: THREE.Group, rng: () => number, paintings: Painting[], W2: number, D2: number, H: number): void {
  const tex = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W2 * 2, D2 * 2 + 1), new THREE.MeshLambertMaterial({ map: tex(pebbles(rng)) }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.012;
  floor.receiveShadow = true;
  root.add(floor);
  for (const [w, d, x, z] of [[W2 * 2 - 0.4, 0.04, 0, -D2 + 0.22], [0.04, D2 * 2, -W2 + 0.22, 0], [0.04, D2 * 2, W2 - 0.22, 0]]) {
    const coat = M.mesh(new THREE.BoxGeometry(w, H - 0.6, d), 0xe8ddc6);
    coat.position.set(x, 0.6 + (H - 0.6) / 2, z);
    coat.receiveShadow = true;
    root.add(coat);
    if (d > 1) { const foot = M.mesh(new THREE.BoxGeometry(0.05, 0.6, d), 0x7c3a2c); foot.position.set(x, 0.3, z); root.add(foot); }
  }
  const wide = W2 * 2 - 0.6, high = 1.24;
  const art = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshLambertMaterial({ map: tex(potFrieze(paintings.slice(-6), rng, wide / high)) }));
  art.position.set(0, 1.78, -D2 + 0.26);
  root.add(art);
  for (const y of [1.78 - high / 2 - 0.04, 1.78 + high / 2 + 0.04]) {
    const rail = M.mesh(new THREE.BoxGeometry(wide + 0.1, 0.07, 0.07), 0x241a14);
    rail.position.set(0, y, -D2 + 0.27);
    root.add(rail);
  }
  for (const x of [-3.4, 3.4]) {
    const shaft = M.mesh(new THREE.CylinderGeometry(0.2, 0.26, H - 0.35, 18), 0xe4dcc8), cap = M.mesh(new THREE.BoxGeometry(0.72, 0.14, 0.72), 0xd8ceb6), neck = M.mesh(new THREE.CylinderGeometry(0.34, 0.21, 0.16, 18), 0xe4dcc8);
    shaft.position.set(x, (H - 0.35) / 2, D2 - 0.2);
    neck.position.set(x, H - 0.28, D2 - 0.2);
    cap.position.set(x, H - 0.13, D2 - 0.2);
    root.add(shaft, neck, cap);
  }
}

/** Laid stone for a wall, drawn once a kind: rough rounded fieldstones (`rough`) or dressed blocks in courses. Repeats across. */
function masonry(rough: boolean, base: number): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d')!, rng = mulberry32(rough ? 5 : 9), c = new THREE.Color(base);
  g.fillStyle = '#2a2219';
  g.fillRect(0, 0, 512, 256);
  const course = rough ? 26 : 40;
  for (let y = 0, row = 0; y < 256; y += course, row++) {
    let x = row % 2 ? -30 : 0;
    while (x < 512) {
      const w = rough ? 30 + rng() * 40 : 70 + rng() * 40, k = 0.82 + rng() * 0.3;
      g.fillStyle = `#${c.clone().multiplyScalar(k).getHexString()}`;
      g.beginPath();
      if (rough) g.ellipse(x + w / 2, y + course / 2, w / 2 - 2, course / 2 - 1.5 + rng() * 2, (rng() - 0.5) * 0.2, 0, Math.PI * 2);
      else g.rect(x + 2, y + 2, w - 4, course - 4);
      g.fill();
      x += w;
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t; // a fresh one each time: disposeInterior frees it with the room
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

/* ---------------------------------------------------------------- the painted wall of the cave */

const WALL_RX = 6.6, WALL_RZ = 4.9, WALL_ARC = 0.8, WALL_H = 4.6;

/** Hand prints are the ancestors'; everything else this tribe painted, the newest strongest. */
const AGE: Partial<Record<Painting, number>> = { hands: 0.6 };

/**
 * A curved, lumpy face of rock across the back of the cave, bowing in toward the top like the start of the roof, with
 * the frieze (rockart.ts) on it. Its edges run into the boulders of the walls.
 */
function paintedWall(paintings: Painting[], rng: () => number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(1, 1, 120, 28);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5, v = p.getY(i) + 0.5;                     // 0..1 across, 0..1 up
    const a = (u - 0.5) * 2 * WALL_ARC;
    const lump = Math.sin(u * 37 + v * 5) * 0.07 + Math.sin(u * 13 - v * 9) * 0.12 + Math.sin(u * 71 + v * 23) * 0.025;
    const lean = v * v * 1.6;                                           // curves in overhead, into the roof
    const r = 1 - (lump + lean - Math.sin(Math.PI * u) * 0.0) / WALL_RZ;
    p.setXYZ(i, Math.sin(a) * WALL_RX * r, -0.3 + v * WALL_H, -Math.cos(a) * WALL_RZ * r);
  }
  geo.computeVertexNormals();
  const tex = new THREE.CanvasTexture(frieze(paintings.slice(0, 7), rng, (k) => AGE[k] ?? 0.1));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex }));
  m.receiveShadow = true;
  return m;
}
