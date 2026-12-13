import type * as THREE from 'three';

/**
 * What a face is doing. The bones are in art/build_people.py (`face_bones`); models.ts gives each one a stand-in that turns
 * in the character's own axes, so here: positive x turns the front of a thing down, L is their own left (+X).
 */
export interface FaceRig {
  jaw: THREE.Object3D; nose: THREE.Object3D;
  lidL: THREE.Object3D; lidR: THREE.Object3D; eyeL: THREE.Object3D; eyeR: THREE.Object3D;
  browL: THREE.Object3D; browR: THREE.Object3D; cornerL: THREE.Object3D; cornerR: THREE.Object3D;
  fingersL: THREE.Object3D; fingersR: THREE.Object3D; tipsL: THREE.Object3D; tipsR: THREE.Object3D;
}

export type Mood = 'calm' | 'glad' | 'angry' | 'afraid' | 'sad' | 'curious' | 'strain' | 'awe';

/** Jaw drop, upper lids (+ down), brows (- up), their slant (+ inner ends down), mouth corners (- up), and how wide the mouth is. */
interface Look { jaw: number; lid: number; brow: number; slant: number; corner: number; wide: number }
const MOODS: Record<Mood, Look> = {
  calm: { jaw: 0, lid: 0.03, brow: 0, slant: 0, corner: -0.01, wide: 0 },
  glad: { jaw: 0.02, lid: 0.2, brow: -0.025, slant: -0.05, corner: -0.15, wide: 0.12 },
  angry: { jaw: 0.02, lid: 0.12, brow: 0.06, slant: 0.3, corner: 0.06, wide: 0.02 },
  afraid: { jaw: 0.12, lid: -0.14, brow: -0.055, slant: -0.22, corner: 0.05, wide: 0.07 },
  sad: { jaw: 0, lid: 0.16, brow: -0.01, slant: -0.24, corner: 0.09, wide: -0.02 },
  curious: { jaw: 0.015, lid: -0.03, brow: -0.045, slant: -0.05, corner: 0, wide: 0 },
  strain: { jaw: 0.05, lid: 0.3, brow: 0.05, slant: 0.24, corner: -0.02, wide: 0.14 },
  awe: { jaw: 0.11, lid: -0.1, brow: -0.055, slant: -0.08, corner: 0, wide: -0.02 },
};

export interface FaceState {
  mood: Mood;
  /** Where the eyes want to be, from straight ahead: + left, + down. Null: wherever they drift. */
  gaze: { yaw: number; pitch: number } | null;
  /** What each hand is doing: 0 hanging open .. 1 a fist. */
  gripL: number; gripR: number;
  now: Look; t: number; blink: number; next: number; dart: number; dx: number; dy: number; gx: number; gy: number; gl: number; gr: number; seed: number;
}

const frac = (x: number) => x - Math.floor(x);
const hash = (x: number) => frac(Math.sin(x * 127.1) * 43758.5453);

export function newFace(seed: number): FaceState {
  return { mood: 'calm', gaze: null, gripL: 0, gripR: 0, now: { ...MOODS.calm }, t: hash(seed) * 50, blink: 0, next: 1 + hash(seed + 1) * 3, dart: 0, dx: 0, dy: 0, gx: 0, gy: 0, gl: 0.15, gr: 0.15, seed };
}

/** No two alike: small differences in nose, jaw and brow, fixed for life. */
export function likeness(f: FaceRig, seed: number): void {
  f.nose.scale.setScalar(0.86 + hash(seed + 2) * 0.34);
  f.jaw.scale.setScalar(0.965 + hash(seed + 3) * 0.075);
  const b = 0.97 + hash(seed + 4) * 0.05;
  f.browL.scale.setScalar(b); f.browR.scale.setScalar(b);
}

/** `talk` 0..1: speaking. `pant` 0..1: out of breath. */
export function animateFace(f: FaceRig, s: FaceState, dt: number, talk: number, pant: number): void {
  s.t += dt;
  const to = MOODS[s.mood], k = 1 - Math.exp(-dt * (s.mood === 'afraid' || s.mood === 'strain' ? 16 : 7)), n = s.now;
  for (const key in to) { const q = key as keyof Look; n[q] += (to[q] - n[q]) * k; }

  // Blinks: a tenth of a second down, a little longer up, sometimes two together.
  if ((s.next -= dt) <= 0) { s.blink = 1; s.next = hash(s.t) < 0.15 ? 0.28 : 1.6 + hash(s.t + 1) * (s.mood === 'afraid' ? 1.5 : 4.2); }
  s.blink = Math.max(0, s.blink - dt / 0.19);
  const shut = s.blink > 0 ? Math.sin(Math.min(1, (1 - s.blink) / 0.9) * Math.PI) : 0;

  // Eyes jump from point to point and rest there; they never glide.
  if ((s.dart -= dt) <= 0) {
    s.dart = 0.5 + hash(s.t + 2) * 2.2;
    const r = s.gaze ? 0.045 : s.mood === 'afraid' ? 0.3 : 0.2;
    s.dx = (hash(s.t + 3) * 2 - 1) * r; s.dy = (hash(s.t + 4) * 2 - 1) * r * 0.45;
  }
  const cl = (v: number, m: number) => Math.max(-m, Math.min(m, v)), e = 1 - Math.exp(-dt * 45);
  s.gx += (cl((s.gaze?.yaw ?? 0) + s.dx, 0.5) - s.gx) * e;
  s.gy += (cl((s.gaze?.pitch ?? 0.04) + s.dy, 0.35) - s.gy) * e;
  f.eyeL.rotation.set(s.gy, s.gx, 0); f.eyeR.rotation.set(s.gy, s.gx, 0);

  // Speech: syllables about four a second, in words with gaps between them, the lips rounding and spreading as they go.
  const w = s.t * (4.1 + hash(s.seed) * 0.9), syl = Math.floor(w), word = hash(Math.floor(w / 5.3) + s.seed) > 0.12 ? 1 : 0.1;
  const open = Math.sin(frac(w) * Math.PI) ** 0.8 * (0.35 + 0.65 * hash(syl + s.seed)) * word * talk;
  const round = (hash(syl * 1.7 + s.seed) - 0.5) * talk * Math.sin(frac(w) * Math.PI);
  const breath = pant * (0.5 + 0.5 * Math.sin(s.t * 5.6));
  f.jaw.rotation.x = n.jaw + open * 0.15 + breath * 0.07 + pant * 0.04;
  const corner = n.corner + round * 0.02, wide = n.wide + round * 0.09;
  f.cornerL.rotation.set(corner, wide, 0); f.cornerR.rotation.set(corner, -wide, 0);

  // The brows go with the voice, and the upper lids with the eyes.
  const brow = n.brow - 0.035 * talk * (0.5 + 0.5 * Math.sin(s.t * 1.9 + s.seed)), lift = 0.01 * Math.sin(s.t * 0.7 + s.seed);
  f.browL.rotation.set(brow + lift, 0, n.slant); f.browR.rotation.set(brow, 0, -n.slant);
  const lid = n.lid + s.gy * 0.7, down = Math.max(-0.16, lid + (0.64 - lid) * shut);
  f.lidL.rotation.x = f.lidR.rotation.x = Math.min(0.64, down);

  // Hands.
  const ft = Math.min(dt, 1 / 30), g = 1 - Math.exp(-ft * 12), shut1 = (d: number) => Math.max(-6 * ft, Math.min(6 * ft, d * g)); // fingers close fast, not at once
  s.gl += shut1(Math.max(0.12 + 0.05 * Math.sin(s.t * 0.5), s.gripL) - s.gl);
  s.gr += shut1(Math.max(0.12 + 0.05 * Math.sin(s.t * 0.6 + 2), s.gripR) - s.gr);
  f.fingersL.rotation.z = -s.gl * 1.15; f.tipsL.rotation.z = -s.gl * 1.25;
  f.fingersR.rotation.z = s.gr * 1.15; f.tipsR.rotation.z = s.gr * 1.25;
}
