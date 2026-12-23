import * as THREE from 'three';

/**
 * What makes a fight feel like one, apart from who hits whom (game.ts and epoch4.ts): the numbers for your blows and
 * your dodge, and `Jolt`, the moment the world holds still and the camera jumps when something connects.
 */

/** A click's whole blow or throw, seconds. */
export const BLOW_T = 0.45;
/** Where in it the arm is fully back: hold the button and it waits there. */
export const DRAWN = { swing: 0.35, stab: 0.25 } as const;
/** ...and where it lands. */
export const LANDS = 0.5;
/** Hold this long with the arm back and the blow is a heavy one; let go sooner and it is an ordinary one. */
export const HEAVY_HOLD = 0.5;
/** A heavy blow takes longer to come back from. */
export const HEAVY_SLOW = 0.62;

/** What is in your hands, and how it fights. */
export interface Arm {
  /** How far off it lands, metres. */
  reach: number;
  /** Closer than this and the point is past them: only the shaft hits. */
  inner: number;
  /** An ordinary blow and a heavy one. */
  hit: number; heavy: number;
  /** How quickly you are ready again once it has landed (1: as quick as it went out). */
  back: number;
  /** Stepping into a blow, you stop this far off. */
  stop: number;
  kind: 'stab' | 'swing';
}
export const ARMS = {
  hands: { reach: 2.6, inner: 0, hit: 0, heavy: 0, back: 1, stop: 1.35, kind: 'stab' },
  stick: { reach: 2.6, inner: 0, hit: 14, heavy: 20, back: 1, stop: 1.35, kind: 'swing' },
  club: { reach: 2.4, inner: 0, hit: 38, heavy: 76, back: 1.1, stop: 1.35, kind: 'swing' },
  spear: { reach: 3.2, inner: 1.5, hit: 45, heavy: 85, back: 0.7, stop: 2.1, kind: 'stab' },
  sword: { reach: 2.6, inner: 0, hit: 55, heavy: 95, back: 1, stop: 1.35, kind: 'swing' },
} as const satisfies Record<string, Arm>;
export type ArmName = keyof typeof ARMS;
/** What is left of a spear blow from inside its reach. */
export const SHAFT = 0.4;

/**
 * Everything you can throw. `slow`..`fast`: metres a second let go at once, and drawn right back. `beast`, `man`: what a
 * full throw does to them. A sling and a bow would be two more lines.
 */
export interface Missile { slow: number; fast: number; fall: number; beast: number; man: number; sticks: boolean }
export const MISSILES = {
  spear: { slow: 15, fast: 32, fall: 6, beast: 62, man: 66, sticks: true },
  rock: { slow: 11, fast: 25, fall: 9.8, beast: 22, man: 20, sticks: false },
} as const satisfies Record<string, Missile>;
export type MissileName = keyof typeof MISSILES;
/** The arm goes at least this far back, however short the click, and is all the way back by the second one: seconds. */
export const DRAW_MIN = 0.22, DRAW_FULL = 0.85;
/** How far drawn, 0..1, after holding for `t` seconds. */
export const drawn = (t: number): number => { const k = Math.max(0, Math.min(1, (t - DRAW_MIN) / (DRAW_FULL - DRAW_MIN))); return k * (2 - k); };
/** Share of the full damage a throw does. */
export const throwForce = (k: number): number => 0.5 + 0.5 * k;

/** A guard raised this long before the blow arrives turns it aside altogether. */
export const PARRY_T = 0.2;
/** ...if it had been down for this long: no drumming on the key. */
export const PARRY_REST = 0.45;

export const DODGE_T = 0.42;
/** How far one carries you, metres. */
export const DODGE_FAR = 3.2;
/** Nothing touches you between these, seconds into it. */
export const DODGE_SAFE: readonly [number, number] = [0.02, 0.34];

export interface Dodge { t: number; dir: THREE.Vector3 }
export const dodgeSafe = (d: Dodge | null): boolean => !!d && d.t >= DODGE_SAFE[0] && d.t <= DODGE_SAFE[1];
/** Speed at `t` seconds in: off hard, then slowing to a walk. Adds up to DODGE_FAR. */
export const dodgeSpeed = (t: number): number => (DODGE_FAR / DODGE_T) * (1.65 - 1.3 * (t / DODGE_T));
/** How far into the crouched spring the body is, 0..1. */
export const dodgePose = (t: number): number => Math.min(1, t / 0.07) * Math.min(1, Math.max(0, DODGE_T - t) / 0.16);

/** The jolt of a blow: a few frames almost stopped, and a kick that shakes out of the camera. */
export class Jolt {
  /** The camera shakes (a setting). The pause stays either way: it is what says the blow landed. */
  shake = true;
  private hold = 0;
  private slow = 0; private rate = 1;
  private x = 0; private y = 0; private z = 0;
  private vx = 0; private vy = 0; private vz = 0;

  /** `stop` seconds nearly still; `kick` about 1 for an ordinary blow; `side` -1..1 for where it came from. */
  hit(stop: number, kick: number, side = 0): void {
    this.hold = Math.max(this.hold, stop);
    if (!this.shake) return;
    this.vx += kick * 0.5;
    this.vy += kick * 0.45 * side;
    this.vz += kick * 0.6 * (side || (Math.random() < 0.5 ? -1 : 1) * 0.5);
  }

  /** Everything at `rate` of its speed for `secs`: the moment after a blow is turned aside. */
  beat(secs: number, rate: number): void { this.slow = secs; this.rate = rate; }

  /** Game seconds in `dt` real ones. Moves the camera's kick along too, which does not wait for the world. */
  time(dt: number): number {
    // A stiff spring, let go: one jump and it is gone in a third of a second. Small steps keep it steady at any frame rate.
    for (let left = dt; left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120), k = 900, c = 26;
      this.vx += (-k * this.x - c * this.vx) * h; this.x += this.vx * h;
      this.vy += (-k * this.y - c * this.vy) * h; this.y += this.vy * h;
      this.vz += (-k * this.z - c * this.vz) * h; this.z += this.vz * h;
    }
    const still = Math.min(dt, Math.max(0, this.hold));
    this.hold -= still;
    const rest = dt - still, slow = Math.min(rest, Math.max(0, this.slow));
    this.slow -= slow;
    // Eases back up to speed over the last tenth of a second.
    const rate = this.slow > 0.1 ? this.rate : this.rate + (1 - this.rate) * (1 - Math.max(0, this.slow) / 0.1);
    return still * 0.06 + slow * rate + (rest - slow);
  }

  /** Turn a camera that is already in place. */
  apply(cam: THREE.Camera): void {
    if (!this.shake || Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z) < 1e-5) return;
    cam.rotateX(this.x); cam.rotateY(this.y); cam.rotateZ(this.z);
  }
}

/** A shove that spends itself: call each frame with what is left of it. Carries about `shove / 8` metres. */
export function slide(pos: THREE.Vector3, shove: THREE.Vector3, dt: number): void {
  if (shove.lengthSq() < 0.01) return;
  const k = 1 - Math.exp(-dt * 8);
  pos.addScaledVector(shove, k / 8);
  shove.multiplyScalar(1 - k);
}
