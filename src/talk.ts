import * as THREE from 'three';

/**
 * The conversation camera: over your shoulder, close on whoever is speaking, with room for the words underneath.
 * `choose` picks the side when it starts, `update` moves the camera between play and the shot.
 */
/** How much of them the picture takes in, top to bottom, metres: the lens narrows as they stand further off. */
const TALL = 1.5;
/** Camera to face, metres: never closer than this, never further. */
const NEAR = 2.2, FAR = 3.7;
const IN = 0.75, OUT = 0.45;

export interface Shot {
  you: THREE.Vector3; them: THREE.Vector3; head: THREE.Vector3;
  /** Both of you from the side: for when it is you doing something. */
  wide: boolean;
  /** Everyone else who is about, who could walk between. */
  others: THREE.Vector3[];
}

type Blocked = (x: number, z: number) => boolean;

export class TalkCam {
  /** 0 in play .. 1 in the shot. */
  w = 0;
  private side = 1;
  private t = 0;
  private wide = false;
  private hidden = 0;
  private fov = 33;
  private aim = new THREE.Vector3();
  private at = new THREE.Vector3();
  private look = new THREE.Quaternion();
  private readonly m = new THREE.Matrix4();
  private readonly up = new THREE.Vector3(0, 1, 0);

  /** Whichever shoulder has the clearer view. `blocked`: solid there; `others`: people who could stand in the way. */
  choose(s: Shot, blocked: Blocked): void {
    this.t = this.hidden = 0;
    this.wide = s.wide;
    this.side = this.cost(s, 1, blocked) <= this.cost(s, -1, blocked) + 0.5 ? 1 : -1; // the right, where the play camera already is, unless it is worse
    this.aim.copy(s.head);
  }

  private cost(s: Shot, side: number, blocked: Blocked): number {
    const c = this.place(s, side), p = new THREE.Vector3();
    let n = 0;
    for (let k = 0; k <= 8; k++) {
      p.lerpVectors(c, s.them, (k / 8) * 0.8);
      if (blocked(p.x, p.z)) n += 2;
      for (const o of s.others) if (Math.hypot(o.x - p.x, o.z - p.z) < 0.45) n += 1;
    }
    return n;
  }

  private place(s: Shot, side: number): THREE.Vector3 {
    const dx = s.them.x - s.you.x, dz = s.them.z - s.you.z, d = Math.hypot(dx, dz) || 1;
    if (this.wide) {
      // Off to the side and a little behind them, so it is your front that shows.
      const mx = (s.you.x + s.them.x) / 2 + (dx / d) * 0.9, mz = (s.you.z + s.them.z) / 2 + (dz / d) * 0.9, out = 3.1 * side;
      return new THREE.Vector3(mx - (dz / d) * out, 0, mz + (dx / d) * out);
    }
    const back = Math.max(NEAR, Math.min(FAR, d + 0.95)), out = 0.78 * side;
    // A slow push in, so the shot is never quite still.
    const k = back * (1 - 0.05 * Math.min(1, this.t / 14));
    return new THREE.Vector3(s.them.x - (dx / d) * k - (dz / d) * out, 0, s.them.z - (dz / d) * k + (dx / d) * out);
  }

  /** Call once the play camera is in place. `s` is null when nobody is talking. */
  update(cam: THREE.PerspectiveCamera, dt: number, s: Shot | null, blocked: Blocked, floor: (x: number, z: number) => number): void {
    this.w = Math.max(0, Math.min(1, this.w + (s ? dt / IN : -dt / OUT)));
    if (this.w <= 0) return;
    if (s) {
      this.t += dt;
      // Cuts, as in a film: to both of you and back, and to the other shoulder when somebody stops in the way.
      if (s.wide !== this.wide) this.choose(s, blocked);
      const now = this.cost(s, this.side, blocked);
      this.hidden = now > 0 ? this.hidden + dt : 0;
      if (this.hidden > 0.3 && this.t > 1 && this.cost(s, -this.side, blocked) < now) { this.side = -this.side; this.t = this.hidden = 0; }
      const c = this.place(s, this.side);
      const to = this.wide ? new THREE.Vector3((s.you.x + s.them.x) / 2, 0, (s.you.z + s.them.z) / 2) : s.them;
      // Something solid behind you: come forward until it is clear.
      for (let k = 0.6; k <= 1; k += 0.1) {
        const x = to.x + (c.x - to.x) * k, z = to.z + (c.z - to.z) * k;
        if (!blocked(x, z)) continue;
        c.set(to.x + (c.x - to.x) * (k - 0.12), 0, to.z + (c.z - to.z) * (k - 0.12));
        break;
      }
      // They may drop to their knees, or get up: follow the face, softly.
      this.aim.lerp(s.head, 1 - Math.exp(-dt * 4));
      if (this.wide) {
        c.y = Math.max(floor(c.x, c.z) + 0.6, s.you.y + 1.25);
        this.m.lookAt(c, new THREE.Vector3(to.x, s.you.y + 0.72, to.z), this.up);
        this.fov = 36;
        this.at.copy(c);
        this.look.setFromRotationMatrix(this.m);
      } else {
        c.y = Math.max(floor(c.x, c.z) + 0.5, Math.max(this.aim.y, s.you.y + 1.35) + 0.06);
        const right = this.side;
        const dx = this.aim.x - c.x, dz = this.aim.z - c.z, d = Math.hypot(dx, dz) || 1;
        // The face sits above the words and a little to the side, so that your shoulder fills the other.
        const tx = this.aim.x + (dz / d) * -0.3 * right, tz = this.aim.z + (dx / d) * 0.3 * right;
        this.m.lookAt(c, new THREE.Vector3(tx, this.aim.y - 0.26, tz), this.up);
        this.at.copy(c);
        this.look.setFromRotationMatrix(this.m);
        this.fov = (2 * Math.atan(TALL / 2 / d) * 180) / Math.PI;
      }
    }
    const e = this.w * this.w * (3 - 2 * this.w);
    cam.position.lerp(this.at, e);
    cam.quaternion.slerp(this.look, e);
    cam.fov += (this.fov - cam.fov) * e;
    cam.updateProjectionMatrix();
  }
}
