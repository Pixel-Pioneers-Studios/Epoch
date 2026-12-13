/**
 * Ways across the valley for a crowd with one destination: a map of square cells, each holding how far it is to the
 * goal on foot. Built once for a given set of obstacles, then following it costs a few lookups, from anywhere.
 */
import * as THREE from 'three';

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const;

/** A rectangle of 1 m cells, with the solid ones marked. */
export class Ground {
  readonly w: number;
  readonly h: number;
  readonly solid: Uint8Array;

  constructor(readonly x0: number, readonly z0: number, x1: number, z1: number) {
    this.w = Math.ceil(x1 - x0) + 1;
    this.h = Math.ceil(z1 - z0) + 1;
    this.solid = new Uint8Array(this.w * this.h);
  }

  /** The cell at (x, z), or -1 off the map. */
  cell(x: number, z: number): number {
    const i = Math.round(x - this.x0), j = Math.round(z - this.z0);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }

  /** Mark every cell whose middle is within r of (x, z). */
  block(x: number, z: number, r: number): void {
    const i0 = Math.max(0, Math.ceil(x - r - this.x0)), i1 = Math.min(this.w - 1, Math.floor(x + r - this.x0));
    const j0 = Math.max(0, Math.ceil(z - r - this.z0)), j1 = Math.min(this.h - 1, Math.floor(z + r - this.z0));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) if (Math.hypot(i + this.x0 - x, j + this.z0 - z) < r) this.solid[j * this.w + i] = 1;
    }
  }

  /** The eight neighbours you can step to from cell c, without cutting across a solid corner. */
  around(c: number, visit: (n: number, cost: number) => void): void {
    const i = c % this.w, j = (c - i) / this.w;
    for (const [di, dj] of DIRS) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= this.w || b >= this.h || this.solid[b * this.w + a]) continue;
      if (di && dj && (this.solid[j * this.w + a] || this.solid[b * this.w + i])) continue;
      visit(b * this.w + a, di && dj ? 7 : 5);
    }
  }
}

export class Route {
  private far: Int32Array;

  /** Every way to (x, z), ending within `reach` of it. */
  constructor(private ground: Ground, x: number, z: number, reach: number) {
    const g = ground;
    this.far = new Int32Array(g.w * g.h).fill(-1);
    // Dijkstra with steps of only 5 or 7, so a ring of 8 buckets does for a queue.
    const ring: number[][] = Array.from({ length: 8 }, () => []);
    const best = new Int32Array(g.w * g.h).fill(0x7fffffff);
    const r = Math.ceil(reach);
    let open = 0;
    for (let a = -r; a <= r; a++) {
      for (let b = -r; b <= r; b++) {
        const c = g.cell(x + a, z + b);
        if (c < 0 || g.solid[c] || best[c] === 0 || Math.hypot((c % g.w) + g.x0 - x, Math.floor(c / g.w) + g.z0 - z) > reach) continue;
        best[c] = 0; ring[0].push(c); open++;
      }
    }
    for (let d = 0; open; d++) {
      const q = ring[d % 8];
      ring[d % 8] = [];
      for (const c of q) {
        open--;
        if (this.far[c] >= 0 || best[c] !== d) continue;
        this.far[c] = d;
        g.around(c, (n, cost) => {
          if (this.far[n] < 0 && d + cost < best[n]) { best[n] = d + cost; ring[(d + cost) % 8].push(n); open++; }
        });
      }
    }
  }

  /** Whether there is a way from p at all. */
  reaches(p: THREE.Vector3): boolean {
    const c = this.ground.cell(p.x, p.z);
    return c >= 0 && this.far[c] >= 0;
  }

  /** Where to head from p: a couple of metres further along the way. Null when there (or where no way leads on). */
  next(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 | null {
    const g = this.ground;
    let c = g.cell(p.x, p.z);
    if (c < 0) return null;
    if (this.far[c] < 0) {
      // Squeezed against something: back to the nearest open cell first.
      let bd = Infinity, bc = -1;
      for (let a = -3; a <= 3; a++) {
        for (let b = -3; b <= 3; b++) {
          const n = g.cell(p.x + a, p.z + b);
          if (n < 0 || this.far[n] < 0) continue;
          const d = Math.hypot((n % g.w) + g.x0 - p.x, Math.floor(n / g.w) + g.z0 - p.z);
          if (d < bd) { bd = d; bc = n; }
        }
      }
      if (bc < 0) return null;
      return out.set((bc % g.w) + g.x0, p.y, Math.floor(bc / g.w) + g.z0);
    }
    if (this.far[c] === 0) return null;
    for (let k = 0; k < 2; k++) {
      let n = c;
      g.around(c, (m) => { if (this.far[m] >= 0 && this.far[m] < this.far[n]) n = m; });
      c = n;
    }
    return out.set((c % g.w) + g.x0, p.y, Math.floor(c / g.w) + g.z0);
  }
}
