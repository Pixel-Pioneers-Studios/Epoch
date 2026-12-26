import * as THREE from 'three';
import * as M from './models';

/**
 * Sovereign's base form, the mech (PLAN.md section 4; art/build_sovereign.py, public/models/sovereign-mech.glb): 2.2 m of
 * steel built round a man. Through Epoch V it is only seen for a moment, when his human form breaks (S7 decides when).
 * Its model is fetched the first time it is placed, never at startup.
 *
 * Clips: `stand` and `walk` loop; `turn` (a quarter turn to its own left), `reach` and `stagger` play once and hold their
 * last pose. All are in place: whoever moves it sets `root`'s position and yaw.
 */
export class SovereignMech {
  rig: M.MechRig | null = null;
  /** The clip playing now. */
  clip: M.MechClip = 'stand';
  private gen = 0;

  /** A wall it stands behind: all of it on the near side of this plane is cut away (`behind`). */
  private cut: THREE.Plane | null = null;
  constructor(private parent: THREE.Object3D) {}
  /**
   * Stand behind a wall: whatever of it would come through `plane` (normal pointing back into the room it is in) is not
   * drawn, so a 2.2 m machine just inside a small doorway shows in the doorway and nowhere else. Null for none.
   * Needs the renderer's local clipping on. `remove` clears it.
   */
  behind(plane: THREE.Plane | null): void {
    this.cut = plane;
    this.rig?.root.traverse((o) => {
      const mat = (o as THREE.Mesh).material;
      if (mat) for (const m of Array.isArray(mat) ? mat : [mat]) { m.clippingPlanes = plane ? [plane] : null; m.clipShadows = !!plane; m.needsUpdate = true; }
    });
  }

  /** Put it at (x, y, z), facing `yaw` (radians, 0 = +Z), standing. Resolves to null if `remove` was called while it loaded. */
  place(x: number, y: number, z: number, yaw = 0): Promise<M.MechRig | null> {
    if (M.sovereignMechLoaded()) return Promise.resolve(this.put(x, y, z, yaw));
    const gen = this.gen;
    return M.loadSovereignMech().then(() => (gen === this.gen ? this.put(x, y, z, yaw) : null));
  }

  private put(x: number, y: number, z: number, yaw: number): M.MechRig {
    if (!this.rig) this.rig = M.makeSovereignMech();
    const r = this.rig.root;
    if (r.parent !== this.parent) this.parent.add(r);
    r.position.set(x, y, z);
    r.rotation.set(0, yaw, 0);
    r.visible = true;
    if (this.cut) this.behind(this.cut);
    this.play('stand', 0);
    return this.rig;
  }

  /** Cross-fade to `clip` over `fade` seconds; a one-shot clip starts from its beginning. */
  play(clip: M.MechClip, fade = 0.2): void {
    const rig = this.rig;
    if (!rig) return;
    const next = rig.actions[clip], prev = rig.actions[this.clip];
    next.reset().play();
    if (prev !== next && fade > 0) prev.crossFadeTo(next, fade, false);
    else for (const a of Object.values(rig.actions)) if (a !== next) a.stop();
    this.clip = clip;
  }

  /** True while a one-shot clip is still playing. */
  get busy(): boolean {
    const a = this.rig?.actions[this.clip];
    return !!a && a.loop === THREE.LoopOnce && a.isRunning();
  }

  remove(): void {
    this.gen++;
    if (this.cut) this.behind(null);
    if (!this.rig) return;
    this.rig.mixer.stopAllAction();
    this.rig.root.removeFromParent();
    this.rig = null;
    this.clip = 'stand';
  }

  update(dt: number): void {
    if (this.rig?.root.parent) this.rig.mixer.update(dt);
  }
}
