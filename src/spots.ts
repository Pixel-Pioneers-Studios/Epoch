import * as THREE from 'three';

/**
 * Spots: places the world puts down with its props, each saying where a person goes, which way they face and what
 * they do there. A prop brings its own (the hearth a ring round the fire); people ask for a free one near where they
 * are headed, hold it while they stay, and let it go when they leave. Only the Epoch I hearth makes them so far.
 */

/** What a person does at a spot: sit on the ground, sit on their heels, or squat with their hands out to the fire. */
export type SpotKind = 'sit' | 'squat' | 'warm';

export interface Spot {
  /** Where they put themselves (y unused: the ground decides). */
  pos: THREE.Vector3;
  /** Which way they face there (radians, as Npc.face). */
  face: number;
  kind: SpotKind;
  /** What they are looking at while nothing else calls them (the fire, for the hearth). */
  look: THREE.Vector3;
  /** Which prop made it, so the prop can take its spots away again. */
  group: string;
  /** Whoever has it, or nobody. */
  holder: object | null;
}

export class Spots {
  private all: Spot[] = [];
  private keys = new Map<string, string>();

  /**
   * The spots a prop brings, rebuilt only when `key` changes (the prop moved or came or went). `make` is called
   * then; an empty list takes the group away.
   */
  place(group: string, key: string, make: () => Omit<Spot, 'group' | 'holder'>[]): void {
    if (this.keys.get(group) === key) return;
    this.keys.set(group, key);
    this.all = this.all.filter((s) => s.group !== group);
    for (const s of make()) this.all.push({ ...s, group, holder: null });
  }

  /**
   * The nearest free spot of `group` to `from`, for `who`, or null. A spot whose holder `still` says has left it
   * counts as free, so nobody has to remember to give a spot back when they are called away.
   */
  claim(group: string, who: object, from: THREE.Vector3, still: (holder: object, s: Spot) => boolean, not?: Spot | null): Spot | null {
    let best: Spot | null = null, bd = Infinity;
    for (const s of this.all) {
      if (s.group !== group || s === not) continue;
      if (s.holder && s.holder !== who && still(s.holder, s)) continue;
      const d = s.pos.distanceToSquared(from) * (0.6 + Math.random() * 0.8);
      if (d < bd) { bd = d; best = s; }
    }
    this.release(who);
    if (best) best.holder = who;
    return best;
  }

  /** Whatever `who` holds goes back. */
  release(who: object): void {
    for (const s of this.all) if (s.holder === who) s.holder = null;
  }

  /** Every spot of a group (for tests and pictures). */
  of(group: string): readonly Spot[] { return this.all.filter((s) => s.group === group); }
}

/**
 * The ring round a hearth at `fire`: six places 1.65 m out (clear of the stones), facing in, a mix of sitting,
 * squatting and warming hands. `open` says whether a person fits at a point; a blocked one is left out.
 */
export function hearthRing(fire: THREE.Vector3, open: (x: number, z: number) => boolean, r = 1.65): Omit<Spot, 'group' | 'holder'>[] {
  const kinds: SpotKind[] = ['sit', 'warm', 'squat', 'sit', 'squat', 'warm'];
  const out: Omit<Spot, 'group' | 'holder'>[] = [];
  const look = fire.clone().setY(fire.y + 0.3);
  for (let i = 0; i < kinds.length; i++) {
    const a = (i / kinds.length) * Math.PI * 2 + 0.35;
    const x = fire.x + Math.sin(a) * r, z = fire.z + Math.cos(a) * r;
    if (!open(x, z)) continue;
    out.push({ pos: new THREE.Vector3(x, 0, z), face: Math.atan2(fire.x - x, fire.z - z), kind: kinds[i], look });
  }
  return out;
}
