import type * as THREE from 'three';
import { WORLD_R, tooDeep } from './noise';

/**
 * How anybody gets anywhere on foot. The world keeps three maps of where a body fits: for people, for the bigger beasts
 * and for a pair of oxen side by side, in cells of 0.75 m. `steer` says which way to head for a place right now: straight at it when nothing
 * is in between, or else along the shortest way round, worked out once and then followed.
 *
 * (Route in routes.ts is for a crowd with one destination, which is cheaper there: one map for all of them.)
 */
const CELL = 0.75;
const N = Math.ceil((WORLD_R * 2) / CELL) + 3;
const HALF = (N - 1) / 2;
/** How much room each needs on either side of its middle. */
const BODY = [0.42, 0.66, 0.98] as const;
export type Size = 0 | 1 | 2;
/** Cells looked at before settling for the nearest place found. A walk across the whole map round a hill is about 9000. */
const PATIENCE = 24000;
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]] as const;

interface Trip {
  /** Where it was headed when this was worked out. */
  gx: number; gz: number;
  /** Corners still to pass, x then z; empty when the way is clear. */
  way: number[];
  /** The way ends short of the goal: that is inside something, or cut off. */
  short: boolean;
  /** Calls since it was worked out, and since the straight line was last looked along. */
  age: number; look: number;
  /** Worked out with leave to pass the `standing` thing. */
  free: boolean;
}

export class Nav {
  private maps = BODY.map(() => new Uint8Array(N * N));
  private trips = new WeakMap<object, Trip>();
  /** Things that come and go: the fire, a city wall with holes in it. */
  extra: ((x: number, z: number, body: number) => boolean) | null = null;
  /**
   * Something big that stands still for a while and then moves on (the ox team and its cart): shut on the people's map,
   * except for whoever works at it (`free`), who has to get in close: `shut` is told so, and leaves them what they may pass.
   */
  standing: { shut: (x: number, z: number, body: number, free: boolean) => boolean; free: (who: object) => boolean } | null = null;
  /** Who `steer` is finding the way for right now. */
  private who: object | null = null;

  // Scratch for the search: `seen` holds the number of the search that last touched a cell, so nothing needs clearing.
  private seen = new Int32Array(N * N);
  private done = new Int32Array(N * N);
  private cost = new Float32Array(N * N);
  private from = new Int32Array(N * N);
  private heap: number[] = [];
  private rank = new Float32Array(N * N);
  private run = 0;

  constructor() {
    for (let c = 0; c < N * N; c++) {
      const x = this.x(c), z = this.z(c);
      const out = Math.hypot(x, z) > WORLD_R - 0.5 || tooDeep(x, z);
      if (out) for (const m of this.maps) m[c] = 1;
    }
  }

  private x(c: number): number { return ((c % N) - HALF) * CELL; }
  private z(c: number): number { return (Math.floor(c / N) - HALF) * CELL; }
  private cell(x: number, z: number): number {
    const i = Math.max(0, Math.min(N - 1, Math.round(x / CELL + HALF))), j = Math.max(0, Math.min(N - 1, Math.round(z / CELL + HALF)));
    return j * N + i;
  }

  /** Something solid stands at (x, z) now. */
  block(x: number, z: number, r: number): void { this.mark(x, z, r, 1); }
  /** It is gone. Whatever else stands close by has to be marked again by the caller. */
  clear(x: number, z: number, r: number): void { this.mark(x, z, r, 0); }

  private mark(x: number, z: number, r: number, v: 0 | 1): void {
    BODY.forEach((body, s) => {
      const R = r + body, m = this.maps[s];
      const i0 = Math.max(0, Math.ceil((x - R) / CELL + HALF)), i1 = Math.min(N - 1, Math.floor((x + R) / CELL + HALF));
      const j0 = Math.max(0, Math.ceil((z - R) / CELL + HALF)), j1 = Math.min(N - 1, Math.floor((z + R) / CELL + HALF));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        if (Math.hypot((i - HALF) * CELL - x, (j - HALF) * CELL - z) < R) m[j * N + i] = v;
      }
    });
  }

  private shut(c: number, size: Size): boolean {
    return this.maps[size][c] === 1 || (!!this.extra && this.extra(this.x(c), this.z(c), BODY[size]))
      || (size === 0 && !!this.standing && this.standing.shut(this.x(c), this.z(c), BODY[0], !!this.who && this.standing.free(this.who)));
  }

  /** Whether there is room to stand at (x, z). */
  open(x: number, z: number, size: Size = 0): boolean { return !this.shut(this.cell(x, z), size); }

  /** Nothing in the way between two points. */
  clearLine(ax: number, az: number, bx: number, bz: number, size: Size = 0): boolean {
    const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / (CELL * 0.6));
    let last = -1;
    for (let i = 1; i <= n; i++) {
      const c = this.cell(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n);
      if (c !== last && this.shut(c, size)) return false;
      last = c;
    }
    return true;
  }

  /** The nearest open cell to (x, z), or -1 if there is none within a few metres. */
  private nearest(x: number, z: number, size: Size): number {
    const c = this.cell(x, z);
    if (!this.shut(c, size)) return c;
    const i = c % N, j = Math.floor(c / N);
    for (let r = 1; r <= 12; r++) {
      let best = -1, bd = Infinity;
      for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
        if (Math.max(Math.abs(a), Math.abs(b)) !== r || i + a < 0 || j + b < 0 || i + a >= N || j + b >= N) continue;
        const k = (j + b) * N + i + a, d = Math.hypot(this.x(k) - x, this.z(k) - z);
        if (d < bd && !this.shut(k, size)) { bd = d; best = k; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  private push(c: number): void {
    const h = this.heap, f = this.rank;
    let i = h.push(c) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (f[h[p]] <= f[c]) break;
      h[i] = h[p]; i = p;
    }
    h[i] = c;
  }

  private pop(): number {
    const h = this.heap, f = this.rank, top = h[0], c = h.pop()!;
    if (!h.length) return top;
    let i = 0;
    for (;;) {
      let k = 2 * i + 1;
      if (k >= h.length) break;
      if (k + 1 < h.length && f[h[k + 1]] < f[h[k]]) k++;
      if (f[h[k]] >= f[c]) break;
      h[i] = h[k]; i = k;
    }
    h[i] = c;
    return top;
  }

  /** The way from one point to another (A*), straightened so that only the corners are left. */
  path(ax: number, az: number, bx: number, bz: number, size: Size = 0): { way: number[]; short: boolean } {
    const steps = this.pathSteps(ax, az, bx, bz, size);
    for (;;) { const s = steps.next(); if (s.done) return s.value; }
  }

  /**
   * The same search, yielding true after every `every` cells looked at, so a long one can be spread over frames (Game.prepare).
   * Nothing else may search this map until it is finished.
   */
  *pathSteps(ax: number, az: number, bx: number, bz: number, size: Size = 0, every = Infinity): Generator<boolean, { way: number[]; short: boolean }> {
    const start = this.nearest(ax, az, size), goal = this.nearest(bx, bz, size);
    if (start < 0 || goal < 0) return { way: [], short: true };
    const run = ++this.run, { seen, done, cost, from, rank } = this;
    const gi = goal % N, gj = Math.floor(goal / N);
    const guess = (c: number) => {
      const a = Math.abs((c % N) - gi), b = Math.abs(Math.floor(c / N) - gj);
      return (Math.max(a, b) + (Math.SQRT2 - 1) * Math.min(a, b)) * 1.15; // a little greedy: far fewer cells, hardly longer
    };
    this.heap.length = 0;
    seen[start] = run; cost[start] = 0; from[start] = -1; rank[start] = guess(start);
    this.push(start);
    let end = start, near = rank[start], looked = 0;
    while (this.heap.length && looked < PATIENCE) {
      const c = this.pop();
      if (done[c] === run) continue;
      done[c] = run; looked++;
      if (looked % every === 0) yield true;
      const left = guess(c);
      if (left < near) { near = left; end = c; }
      if (c === goal) break;
      const i = c % N, j = Math.floor(c / N);
      for (const [di, dj, step] of DIRS) {
        const a = i + di, b = j + dj;
        if (a < 0 || b < 0 || a >= N || b >= N) continue;
        const k = b * N + a;
        if (done[k] === run || this.shut(k, size)) continue;
        if (di && dj && (this.shut(j * N + a, size) || this.shut(b * N + i, size))) continue; // not across a corner
        const g = cost[c] + step;
        if (seen[k] === run && g >= cost[k]) continue;
        seen[k] = run; cost[k] = g; from[k] = c; rank[k] = g + guess(k);
        this.push(k);
      }
    }
    const cells: number[] = [];
    for (let c = end; c >= 0; c = from[c]) cells.push(c);
    cells.reverse();
    // Straighten: from each corner, on to the furthest cell in plain sight.
    const way: number[] = [];
    let k = 0;
    if (Math.hypot(this.x(start) - ax, this.z(start) - az) > CELL) way.push(this.x(start), this.z(start)); // out of whatever they are pressed against
    while (k < cells.length - 1) {
      let lo = k + 1, jump = 32;
      while (jump >= 1) {
        const t = Math.min(cells.length - 1, lo + jump);
        if (t > lo && this.clearLine(this.x(cells[k]), this.z(cells[k]), this.x(cells[t]), this.z(cells[t]), size)) lo = t; else jump >>= 1;
      }
      k = lo;
      way.push(this.x(cells[k]), this.z(cells[k]));
    }
    const exact = end === goal && goal === this.cell(bx, bz);
    if (exact && way.length) { way[way.length - 2] = bx; way[way.length - 1] = bz; }
    return { way, short: !exact };
  }

  /**
   * Where `who` should head this moment to get to `to`, written into `out`. Returns false when they are already as near
   * as anybody can get (the place is inside something, or cut off). Call it every frame they walk.
   */
  steer(who: object, at: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3, size: Size = 0): boolean {
    this.who = who;
    try { return this.steerFor(who, at, to, out, size); } finally { this.who = null; }
  }

  private steerFor(who: object, at: THREE.Vector3, to: THREE.Vector3, out: THREE.Vector3, size: Size): boolean {
    let t = this.trips.get(who);
    const far = Math.hypot(to.x - at.x, to.z - at.z), free = size === 0 && !!this.standing?.free(who);
    const moved = t ? Math.hypot(to.x - t.gx, to.z - t.gz) : Infinity;
    if (!t || moved > Math.max(0.6, far * 0.12) || ++t.age > 240 || t.free !== free) {
      // Looked at again now and then: a hut may have gone up meanwhile. Not all on the same frame.
      const plan = this.clearLine(at.x, at.z, to.x, to.z, size) ? { way: [], short: false } : this.path(at.x, at.z, to.x, to.z, size);
      t = { gx: to.x, gz: to.z, ...plan, age: Math.floor(Math.random() * 60), look: 0, free };
      this.trips.set(who, t);
    }
    const w = t.way;
    while (w.length > 2 && Math.hypot(w[0] - at.x, w[1] - at.z) < 0.4) w.splice(0, 2);
    if (w.length && ++t.look > 12) {
      t.look = 0;
      if (w.length > 2 ? this.clearLine(at.x, at.z, w[2], w[3], size) : !t.short && this.clearLine(at.x, at.z, to.x, to.z, size)) w.splice(0, 2);
    }
    if (!w.length) { out.copy(to); return !t.short; }
    if (t.short && w.length === 2 && Math.hypot(w[0] - at.x, w[1] - at.z) < 0.4) { out.copy(to); return false; }
    out.set(w[0], to.y, w[1]);
    return true;
  }

  /** Work it out afresh next time (they have been getting nowhere). */
  forget(who: object): void { this.trips.delete(who); }
}
