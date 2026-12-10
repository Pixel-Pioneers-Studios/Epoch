import * as THREE from 'three';
import { heightAt, mulberry32, smoothstep, vnoise, MEADOW, FLINT_AREA, ORE_AREA } from './noise';
import * as M from './models';

export interface Collider { x: number; z: number; r: number }
export type PickKind = 'stick' | 'grass' | 'flint' | 'grain' | 'clay' | 'ore';

export interface Pickup {
  kind: PickKind;
  obj: THREE.Object3D;
  shards?: THREE.Object3D;
  pos: THREE.Vector3;
  active: boolean;
  timer: number;
  uses: number;
  maxUses: number;
}

const RESPAWN: Record<PickKind, number> = { stick: 45, grass: 55, flint: 80, grain: 60, clay: 70, ore: 90 };

export class World {
  colliders: Collider[] = [];
  trees: THREE.Vector3[] = [];
  pickups: Pickup[] = [];
  fireCollider: Collider | null = null;
  /** Footprints you can walk across (fields) that new buildings must still avoid. */
  soft: Collider[] = [];

  readonly camp = new THREE.Vector3(0, 0, 0);
  readonly firePos = new THREE.Vector3(0, 0, 2);
  readonly cavePos = new THREE.Vector3(0, 0, -11);
  readonly meadow = new THREE.Vector3(MEADOW.x, 0, MEADOW.z);
  readonly flintArea = new THREE.Vector3(FLINT_AREA.x, 0, FLINT_AREA.z);
  readonly oreArea = new THREE.Vector3(ORE_AREA.x, 0, ORE_AREA.z);

  private rng = mulberry32(2879);

  constructor(private scene: THREE.Object3D) {
    for (const v of [this.firePos, this.cavePos, this.meadow, this.flintArea, this.oreArea]) v.y = heightAt(v.x, v.z);
    this.buildTerrain();
    this.buildCave();
    this.scatter();
  }

  private place(obj: THREE.Object3D, x: number, z: number, sink = 0): void {
    obj.position.set(x, heightAt(x, z) - sink, z);
    this.scene.add(obj);
  }

  private buildTerrain(): void {
    const geo = new THREE.PlaneGeometry(220, 220, 110, 110);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    const colors: number[] = [];
    const c = new THREE.Color();
    const grass = new THREE.Color(0x5f8a3a), grass2 = new THREE.Color(0x4d7a33);
    const dry = new THREE.Color(0xb3a450), dirt = new THREE.Color(0x8b7150);
    const stone = new THREE.Color(0x8c8478), rock = new THREE.Color(0x857d72);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const y = heightAt(x, z);
      pos.setY(i, y);
      c.copy(grass).lerp(grass2, vnoise(x * 0.15, z * 0.15));
      c.lerp(dry, 1 - smoothstep(10, 22, Math.hypot(x - MEADOW.x, z - MEADOW.z)));
      c.lerp(stone, 1 - smoothstep(5, 11, Math.hypot(x - FLINT_AREA.x, z - FLINT_AREA.z)));
      c.lerp(dirt, 1 - smoothstep(5, 13, Math.hypot(x, z - 1)));
      c.lerp(rock, smoothstep(5, 11, y));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const ground = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  private buildCave(): void {
    const cave = M.makeCave(this.rng);
    this.place(cave, this.cavePos.x, this.cavePos.z - 1.2, 0.3);
    for (let i = -3; i <= 3; i++) this.colliders.push({ x: i * 1.3, z: this.cavePos.z - 2, r: 1.2 });
  }

  /** True when (x,z) is free for a new object of radius r. */
  private free(x: number, z: number, r: number, opts: { camp?: number; meadow?: number; flint?: number } = {}): boolean {
    if (Math.hypot(x, z) < (opts.camp ?? 13)) return false;
    if (Math.hypot(x, z - this.cavePos.z + 4) < 8) return false;
    if (Math.hypot(x - MEADOW.x, z - MEADOW.z) < (opts.meadow ?? 0)) return false;
    if (Math.hypot(x - FLINT_AREA.x, z - FLINT_AREA.z) < (opts.flint ?? 0)) return false;
    if (Math.hypot(x, z) > 92) return false;
    for (const c of this.colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + r + 0.6) return false;
    return true;
  }

  private scatter(): void {
    const rng = this.rng;
    const avoid = { meadow: 17, flint: 9 };

    // forest to the north-east, plus scattered trees
    const tryTree = (x: number, z: number) => {
      if (!this.free(x, z, 0.6, avoid)) return;
      this.place(M.makeTree(rng), x, z);
      this.colliders.push({ x, z, r: 0.55 });
      this.trees.push(new THREE.Vector3(x, heightAt(x, z), z));
    };
    for (let i = 0; i < 260 && this.trees.length < 85; i++) {
      const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * 30;
      tryTree(32 + Math.cos(a) * r, -28 + Math.sin(a) * r);
    }
    for (let i = 0; i < 160; i++) tryTree((rng() - 0.5) * 180, (rng() - 0.5) * 180);
    // a ring of trees shading the camp
    for (let i = 0; i < 14; i++) {
      const a = rng() * Math.PI * 2;
      tryTree(Math.cos(a) * (15 + rng() * 6), Math.sin(a) * (15 + rng() * 6));
    }

    for (let i = 0; i < 45; i++) {
      const x = (rng() - 0.5) * 170, z = (rng() - 0.5) * 170;
      const s = 0.5 + rng() * 1.3;
      if (!this.free(x, z, s, { meadow: 12 })) continue;
      this.place(M.makeRock(rng, s), x, z, s * 0.2);
      this.colliders.push({ x, z, r: s * 0.9 });
    }
    for (let i = 0; i < 90; i++) {
      const x = (rng() - 0.5) * 170, z = (rng() - 0.5) * 170;
      if (Math.hypot(x, z) < 9) continue;
      this.place(M.makeBush(rng), x, z);
    }

    // camp dressing: hide bedding and bones near the cave
    for (let i = 0; i < 4; i++) {
      const hide = M.mesh(new THREE.BoxGeometry(1.6, 0.06, 1.1), [0x8a6239, 0x6e4a2e][i % 2]);
      const x = -5 + i * 3.3, z = this.cavePos.z + 3.5 + (i % 2);
      hide.rotation.y = rng() - 0.5;
      this.place(hide, x, z, -0.03);
    }

    // pickups
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2, r = 6 + rng() * 22;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.hypot(x, z - this.cavePos.z) < 5 || Math.hypot(x, z - this.firePos.z) < 3) continue;
      this.addPickup('stick', M.makeStickPile(rng), x, z, 1);
    }
    for (let i = 0; i < 12; i++) {
      const a = rng() * Math.PI * 2, r = 3 + rng() * 11;
      this.addPickup('grass', M.makeGrassTuft(rng), MEADOW.x + Math.cos(a) * r, MEADOW.z + Math.sin(a) * r, 1);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + rng() * 0.5, r = 2.5 + rng() * 4;
      const x = FLINT_AREA.x + Math.cos(a) * r, z = FLINT_AREA.z + Math.sin(a) * r;
      const f = M.makeFlintRock(rng);
      this.addPickup('flint', f.root, x, z, 2, f.shards);
      this.colliders.push({ x, z, r: 0.7 });
    }
  }

  /** Epoch II: wild grain around the meadow's edge and clay by the rocks to the west. */
  addHarvestPickups(): void {
    const rng = this.rng;
    let n = 0;
    for (let i = 0; i < 80 && n < 12; i++) {
      const a = rng() * Math.PI * 2, r = 13 + rng() * 6;
      const x = MEADOW.x + Math.cos(a) * r, z = MEADOW.z + Math.sin(a) * r;
      if (!this.isClear(x, z, 1)) continue;
      this.addPickup('grain', M.makeWildGrain(rng), x, z, 2);
      n++;
    }
    n = 0;
    for (let i = 0; i < 60 && n < 5; i++) {
      const a = rng() * Math.PI * 2, r = 5.5 + rng() * 3;
      const x = FLINT_AREA.x + Math.cos(a) * r, z = FLINT_AREA.z + Math.sin(a) * r;
      if (!this.isClear(x, z, 0.8)) continue;
      this.addPickup('clay', M.makeClayLump(rng), x, z, 2);
      n++;
    }
  }

  /** Epoch III: green-streaked copper ore in the rocks north-west of the cave hill. */
  addOrePickups(): void {
    if (this.pickups.some((p) => p.kind === 'ore')) return;
    const rng = this.rng;
    let n = 0;
    for (let i = 0; i < 80 && n < 6; i++) {
      const a = rng() * Math.PI * 2, r = 2 + rng() * 6;
      const x = ORE_AREA.x + Math.cos(a) * r, z = ORE_AREA.z + Math.sin(a) * r;
      if (!this.isClear(x, z, 1.1)) continue;
      const o = M.makeOreRock(rng);
      this.addPickup('ore', o.root, x, z, 2, o.shards);
      this.colliders.push({ x, z, r: 0.75 });
      n++;
    }
  }

  /** True when (x,z) is on open meadow ground, fit for a field. */
  fieldOk(x: number, z: number, r: number): boolean {
    if (Math.hypot(x - MEADOW.x, z - MEADOW.z) > 15) return false;
    for (const p of this.pickups) if (p.active && p.kind === 'grain' && Math.hypot(p.pos.x - x, p.pos.z - z) < r) return false;
    return this.isClear(x, z, r);
  }

  private addPickup(kind: PickKind, obj: THREE.Object3D, x: number, z: number, uses: number, shards?: THREE.Object3D): void {
    this.place(obj, x, z);
    this.pickups.push({ kind, obj, shards, pos: obj.position.clone(), active: true, timer: 0, uses, maxUses: uses });
  }

  take(p: Pickup): void {
    p.uses--;
    if (p.uses > 0) return;
    p.active = false;
    p.timer = RESPAWN[p.kind];
    if (p.shards) p.shards.visible = false;
    else p.obj.visible = false;
  }

  update(dt: number): void {
    for (const p of this.pickups) {
      if (p.active) continue;
      p.timer -= dt;
      if (p.timer <= 0) {
        p.active = true;
        p.uses = p.maxUses;
        if (p.shards) p.shards.visible = true;
        else p.obj.visible = true;
      }
    }
  }

  resolve(p: THREE.Vector3, r: number): void {
    const push = (c: Collider) => {
      const dx = p.x - c.x, dz = p.z - c.z;
      const d = Math.hypot(dx, dz), min = c.r + r;
      if (d < min && d > 1e-4) {
        p.x += (dx / d) * (min - d);
        p.z += (dz / d) * (min - d);
      }
    };
    for (const c of this.colliders) if (Math.abs(c.x - p.x) < 4 && Math.abs(c.z - p.z) < 4) push(c);
    if (this.fireCollider) push(this.fireCollider);
    const d = Math.hypot(p.x, p.z);
    if (d > 84) {
      p.x *= 84 / d;
      p.z *= 84 / d;
    }
  }

  /** True when (x,z) is inside a tree, rock, hut or the cave mouth, so the camera should stop short of it. */
  blocksView(x: number, z: number): boolean {
    for (const c of this.colliders) {
      if (Math.abs(c.x - x) > 4 || Math.abs(c.z - z) > 4) continue;
      if (Math.hypot(c.x - x, c.z - z) < c.r * 0.85) return true;
    }
    return false;
  }

  /** True when nothing solid sits within r of (x,z). Used to place huts and walls. */
  isClear(x: number, z: number, r: number): boolean {
    if (Math.hypot(x, z) > 80) return false;
    if (Math.hypot(x - this.cavePos.x, z - this.cavePos.z) < 7 + r) return false;
    for (const c of this.colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
    for (const c of this.soft) if (Math.hypot(c.x - x, c.z - z) < c.r + r) return false;
    if (this.fireCollider && Math.hypot(this.fireCollider.x - x, this.fireCollider.z - z) < 4 + r) return false;
    return true;
  }

  block(x: number, z: number, r: number): void {
    this.colliders.push({ x, z, r });
  }

  /** Permanently remove pickups that something was built on top of. */
  clearPickups(x: number, z: number, r: number): void {
    for (const p of this.pickups) {
      if (Math.hypot(p.pos.x - x, p.pos.z - z) > r) continue;
      p.active = false;
      p.timer = Infinity;
      p.obj.visible = false;
    }
  }

  nearestTree(p: THREE.Vector3): THREE.Vector3 {
    let best = this.trees[0], bd = Infinity;
    for (const t of this.trees) {
      const d = t.distanceToSquared(p);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
}
