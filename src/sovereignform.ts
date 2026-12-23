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
 *
 * Birds go quiet around him: `quiet` is the ground they leave and the song that stops (birds.ts, sound.ts), and it
 * lasts a few seconds after he has gone. Dogs that see him bark (beasts.ts, `seen`).
 */
/** How far from him no bird stays or sings, and how long after he is gone the quiet holds. */
export const QUIET_R = 28, QUIET_AFTER = 6;
export class SovereignForm {
  rig: M.HumanRig | null = null;
  /** Seconds into a shift, and how long it lasts; -1 when none is playing. */
  private shiftT = -1;
  private shiftLen = 0;
  private quietAt = new THREE.Vector3();
  private quietT = 0;
  /** Where the birds go quiet instead of the QUIET_R round him, while he is here and for QUIET_AFTER after: from him down to
   * the camp he is watching (sovereign1.ts, on the ridge). Cleared once the quiet has lifted. */
  quietOver: { at: THREE.Vector3; r: number } | null = null;

  /** `people`: everybody he might stand among; he dresses as most of them do (a cloak or mantle over the rest, or not). */
  constructor(private parent: THREE.Object3D, private people: () => M.HumanRig[] = () => []) {}

  /** Bumped by `remove`, so a `place` still waiting for his models knows it was cancelled. */
  private gen = 0;

  /**
   * Put him at (x, y, z), facing `yaw` (radians, 0 = +Z). Made the first time, in this land's clothes. His models are fetched
   * on the first call (not at startup), so await it; he is not added to the world until he is whole. When he is already
   * loaded, everything happens before the first await: the world has him as soon as `place` returns.
   * Resolves to null if `remove` was called while he loaded.
   */
  place(x: number, y: number, z: number, yaw = 0): Promise<M.HumanRig | null> {
    if (M.sovereignLoaded()) return Promise.resolve(this.put(x, y, z, yaw));
    const gen = this.gen;
    return M.loadSovereign().then(() => (gen === this.gen ? this.put(x, y, z, yaw) : null));
  }

  private put(x: number, y: number, z: number, yaw: number): M.HumanRig {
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
    this.gen++;
    if (!this.rig) return;
    this.rig.root.removeFromParent();
    this.rig = null;
    this.shiftT = -1;
    shiftU.uShift.value = 0;
  }

  get shifting(): boolean { return this.shiftT >= 0; }

  /** His human form breaks for `sec` seconds: it goes over fast, holds, and closes again. */
  shift(sec = 1.6): void { this.shiftT = 0; this.shiftLen = sec; }

  /** Where the birds have gone quiet, while he is here and for QUIET_AFTER seconds after. */
  get quiet(): { at: THREE.Vector3; r: number } | null {
    return this.quietT > 0 ? this.quietOver ?? { at: this.quietAt, r: QUIET_R } : null;
  }

  /** Where he stands, if he is out in the world to be seen. */
  get at(): THREE.Vector3 | null {
    const r = this.rig?.root;
    return r && r.visible && r.parent === this.parent ? r.position : null;
  }

  update(dt: number): void {
    const at = this.at;
    if (at) { this.quietAt.copy(at); this.quietT = QUIET_AFTER; } else if ((this.quietT = Math.max(0, this.quietT - dt)) === 0) this.quietOver = null;
    if (this.shiftT < 0) return;
    this.shiftT += dt;
    const k = this.shiftT / this.shiftLen;
    shiftU.uShiftT.value = this.shiftT;
    shiftU.uShift.value = k >= 1 ? 0 : Math.min(1, k / 0.3) * Math.min(1, (1 - k) / 0.35);
    if (k >= 1) this.shiftT = -1;
  }
}
