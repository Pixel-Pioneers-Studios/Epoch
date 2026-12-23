import * as THREE from 'three';
import * as M from './models';
import { shiftU } from './shift';

/**
 * Sovereign's human form in the world (PLAN.md section 4). Nothing here decides when he comes (S3 and on do that):
 * `place` puts him somewhere, `shift` breaks his form for a moment. He is the same man in every age, in its clothes
 * (models.ts picks the woven ones in Epoch V), but too clean, with one seam of metal at his neck.
 *
 * He stands too still: once placed he is never animated, no gait, no sway, no breath. He breathes no fog at dawn
 * either (breath.ts only clouds the people the game hands it).
 */
export class SovereignForm {
  rig: M.HumanRig | null = null;
  /** Seconds into a shift, and how long it lasts; -1 when none is playing. */
  private shiftT = -1;
  private shiftLen = 0;

  /** `people`: everybody he might stand among; he dresses as most of them do (a cloak or mantle over the rest, or not). */
  constructor(private parent: THREE.Object3D, private people: () => M.HumanRig[] = () => []) {}

  /** Put him at (x, y, z), facing `yaw` (radians, 0 = +Z). Made the first time, in this land's clothes. */
  place(x: number, y: number, z: number, yaw = 0): M.HumanRig {
    if (!this.rig) {
      this.rig = M.makeHuman({ skin: 0xa8805e, fur: 0x8d6440, hair: 0x1d1814, sovereign: true });
      this.rig.root.name = 'sovereign';
      const all = this.people(), cloaked = all.filter((p) => p.cloak && !p.cloak.userData.off).length;
      if (cloaked * 2 > all.length) M.addCloak(this.rig, 0x9a7a56); // one even colour, no wear in it
    }
    const r = this.rig.root;
    if (r.parent !== this.parent) this.parent.add(r);
    r.position.set(x, y, z);
    r.rotation.set(0, yaw, 0);
    r.visible = true;
    return this.rig;
  }

  /** Take him away (and make him again next time: a new land has other clothes). */
  remove(): void {
    if (!this.rig) return;
    this.rig.root.removeFromParent();
    this.rig = null;
    this.shiftT = -1;
    shiftU.uShift.value = 0;
  }

  get shifting(): boolean { return this.shiftT >= 0; }

  /** His human form breaks for `sec` seconds: it goes over fast, holds, and closes again. */
  shift(sec = 1.6): void { this.shiftT = 0; this.shiftLen = sec; }

  update(dt: number): void {
    if (this.shiftT < 0) return;
    this.shiftT += dt;
    const k = this.shiftT / this.shiftLen;
    shiftU.uShiftT.value = this.shiftT;
    shiftU.uShift.value = k >= 1 ? 0 : Math.min(1, k / 0.3) * Math.min(1, (1 - k) / 0.35);
    if (k >= 1) this.shiftT = -1;
  }
}
