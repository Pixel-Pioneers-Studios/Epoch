import * as THREE from 'three';
import { canvasTexture } from './canvas-texture';

/**
 * Breath fog at dawn (PLAN.md section 4: Sovereign has none). The air is coldest just after first light, and everybody
 * near you breathes out a small grey cloud every few seconds. Anyone not handed in (Sovereign) breathes no cloud at all.
 */
const POOL = 48, LIFE = 1.7, NEAR = 32;
/** The mouth, above the root of the head bone (metres; checked in 85-sovereign-body's pictures). */
const MOUTH = 0.07;

function puffTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = canvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Puff { s: THREE.Sprite; age: number; vel: THREE.Vector3 }

export class Breath {
  private puffs: Puff[] = [];
  private next = new WeakMap<THREE.Object3D, number>();
  /** Clouds breathed, by whose root: for the playtests. */
  readonly count = new WeakMap<THREE.Object3D, number>();
  private t = 0;

  constructor(parent: THREE.Object3D) {
    const map = puffTexture();
    for (let i = 0; i < POOL; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xe8ecef, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false;
      s.renderOrder = 2;
      parent.add(s);
      this.puffs.push({ s, age: LIFE, vel: new THREE.Vector3() });
    }
  }

  /** `cold` 0..1: how much the breath shows (0 by day). */
  update(dt: number, cold: number, who: THREE.Object3D[], cam: THREE.Vector3): void {
    this.t += dt;
    const p = new THREE.Vector3(), fwd = new THREE.Vector3(), q = new THREE.Quaternion();
    if (cold > 0.05) {
      for (const root of who) {
        if (!root.parent || !root.visible) continue;
        // The head bone (the rig's `head` is a proxy outside the scene): its root sits at the top of the neck.
        const head = (root.userData.headBone ??= root.getObjectByName('head')) as THREE.Object3D | undefined;
        if (!head) continue;
        head.getWorldPosition(p);
        if (p.distanceTo(cam) > NEAR) continue;
        const due = this.next.get(root);
        if (due === undefined) { this.next.set(root, this.t + Math.random() * 3); continue; }
        if (this.t < due) continue;
        this.next.set(root, this.t + 2.8 + Math.random() * 1.4);
        const puff = this.puffs.find((x) => x.age >= LIFE);
        if (!puff) continue;
        root.getWorldQuaternion(q);
        fwd.set(0, 0, 1).applyQuaternion(q).setY(0).normalize(); // people face +Z
        puff.age = 0;
        puff.s.position.copy(p).addScaledVector(fwd, 0.14).add(new THREE.Vector3(0, MOUTH, 0));
        puff.vel.copy(fwd).multiplyScalar(0.32).add(new THREE.Vector3(0, 0.07, 0));
        puff.s.userData.cold = cold;
        puff.s.visible = true;
        this.count.set(root, (this.count.get(root) ?? 0) + 1);
      }
    }
    for (const x of this.puffs) {
      if (x.age >= LIFE) continue;
      x.age += dt;
      const k = Math.min(1, x.age / LIFE);
      x.s.position.addScaledVector(x.vel, dt);
      x.vel.multiplyScalar(1 - 1.6 * dt);
      x.s.scale.setScalar(0.05 + 0.26 * Math.sqrt(k));
      (x.s.material as THREE.SpriteMaterial).opacity = 0.28 * (x.s.userData.cold as number) * Math.min(1, x.age * 8) * (1 - k);
      if (x.age >= LIFE) x.s.visible = false;
    }
  }
}
