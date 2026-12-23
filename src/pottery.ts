/**
 * The pictures in the courtyard house (Epoch V), in the manner of the painted pots of the time: black figures on red clay, with the
 * folds and the eyes scratched through to the clay, women's skin in white, and a key pattern above and below. They make one long
 * frieze, and every scene in it is something the city has lived through with you.
 */
import type { Painting } from './interiors';

type Ctx = CanvasRenderingContext2D;
type Rng = () => number;
type P = [number, number];

const CLAY = '#c4703c', SLIP = '#1b1512', WHITE = '#ece0c8', WINE = '#7c2a22';

function line(c: Ctx, pts: P[], w: number, col = SLIP): void {
  c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round';
  c.beginPath(); c.moveTo(...pts[0]);
  for (const p of pts.slice(1)) c.lineTo(...p);
  c.stroke();
}
function shape(c: Ctx, pts: P[], col = SLIP): void {
  c.fillStyle = col; c.beginPath(); c.moveTo(...pts[0]);
  for (const p of pts.slice(1)) c.lineTo(...p);
  c.closePath(); c.fill();
}
function disc(c: Ctx, x: number, y: number, r: number, col = SLIP): void { c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); }

interface Look { flip?: boolean; woman?: boolean; armed?: boolean; shield?: boolean; stride?: number; near?: P; far?: P; bow?: number; crown?: boolean; staff?: boolean }

/** Somebody in profile, `h` tall, their feet at (x, y). `near` and `far` are where the hands go, in heights from the shoulder. */
function person(c: Ctx, x: number, y: number, h: number, o: Look = {}): P {
  const f = o.flip ? -1 : 1, bow = o.bow ?? 0, st = o.stride ?? 0.1;
  const at = (dx: number, up: number): P => [x + f * (dx + bow * Math.max(0, up - 0.45)) * h, y - (up - bow * 0.25 * Math.max(0, up - 0.45)) * h];
  const skin = o.woman ? WHITE : SLIP, cut = Math.max(1.5, h * 0.011);
  const limb = (pts: P[], a: number, b: number, col: string) => { // thick at the top, thin at the end
    for (let i = 1; i < pts.length; i++) line(c, [pts[i - 1], pts[i]], (a + (b - a) * (i - 1) / Math.max(1, pts.length - 2)) * h, col);
  };
  const sh = at(0.02, 0.8);
  const arm = (to: P, col: string): P => {
    const e: P = [sh[0] + f * to[0] * h, sh[1] - to[1] * h], m: P = [(sh[0] + e[0]) / 2 - f * 0.02 * h, (sh[1] + e[1]) / 2 + 0.06 * h];
    limb([sh, m, e], 0.055, 0.036, col);
    return e;
  };
  arm(o.far ?? [0.16, -0.24], skin);
  for (const s of [-1, 1]) if (!o.woman) {
    const hip = at(s * 0.03, 0.46), knee = at(s * st * 0.55 + 0.03, 0.26), foot = at(s * st, 0.02);
    limb([hip, knee, foot], 0.095, 0.05, SLIP);
    line(c, [foot, [foot[0] + f * 0.09 * h, y - 0.012 * h]], h * 0.032);
  } else line(c, [at(s * 0.05, 0.02), [x + f * (s * 0.05 + 0.09) * h, y - 0.012 * h]], h * 0.03, WHITE);
  // The tunic: to the knee, or to the ankle.
  const hem = o.woman ? 0.05 : 0.36, wide = o.woman ? 0.15 : 0.13;
  shape(c, [at(-0.12, 0.83), at(0.12, 0.83), at(0.075, 0.6), at(wide, hem), at(-wide, hem), at(-0.075, 0.6)]);
  for (const k of [-0.6, -0.2, 0.2, 0.6]) line(c, [at(k * 0.075, 0.57), at(k * wide, hem + 0.02)], cut, CLAY);
  line(c, [at(-0.078, 0.59), at(0.078, 0.59)], h * 0.02, WINE);
  line(c, [at(-0.1, 0.8), at(0.03, 0.68), at(0.08, 0.62)], cut, CLAY);
  // The head, looking the way they face.
  const n = at(0.01, 0.86), hd = at(0.025, 0.925);
  line(c, [at(0, 0.8), n], h * 0.055, skin);
  c.fillStyle = skin; c.beginPath(); c.ellipse(hd[0], hd[1], h * 0.052, h * 0.063, 0, 0, Math.PI * 2); c.fill();
  shape(c, [at(0.06, 0.955), at(0.1, 0.915), at(0.062, 0.9)], skin);
  if (o.armed) { // a crested helmet, the cheek-piece down
    shape(c, [at(-0.045, 0.87), at(-0.05, 0.96), at(-0.01, 1), at(0.055, 0.99), at(0.09, 0.95), at(0.05, 0.94), at(0.045, 0.87), at(0.02, 0.86)]);
    const crest: P[] = []; for (let i = 0; i <= 8; i++) { const a = -0.35 + i / 8 * 2.9; crest.push(at(0.01 + Math.cos(a) * 0.085, 0.955 + Math.sin(a) * 0.085)); }
    line(c, crest, h * 0.036, WINE);
    line(c, [at(-0.045, 0.94), at(0.05, 0.945)], cut, CLAY);
  } else {
    const hair: P[] = [at(0.06, 0.975), at(0.03, 1), at(-0.02, 0.995), at(-0.05, 0.95), at(-0.045, 0.88), at(-0.01, 0.9), at(0.01, 0.95)];
    shape(c, hair);
    if (o.woman) disc(c, at(-0.065, 0.93)[0], at(-0.065, 0.93)[1], h * 0.03);
    else shape(c, [at(0.02, 0.9), at(0.072, 0.895), at(0.075, 0.84), at(0.02, 0.86)]);
    line(c, [at(-0.05, 0.955), at(0.055, 0.975)], h * 0.013, o.crown ? WHITE : WINE);
  }
  const eye = at(0.045, 0.94);
  c.strokeStyle = o.woman ? SLIP : CLAY; c.lineWidth = cut; c.beginPath(); c.arc(eye[0], eye[1], h * 0.009, 0, Math.PI * 2); c.stroke();
  const hand = arm(o.near ?? [0.12, -0.26], skin);
  if (o.staff || o.armed) line(c, [[hand[0] - f * 0.02 * h, hand[1] + 0.62 * h], [hand[0] + f * 0.03 * h, hand[1] - 0.62 * h]], h * 0.016);
  if (o.armed) shape(c, [[hand[0] + f * 0.03 * h, hand[1] - 0.72 * h], [hand[0] + f * 0.05 * h, hand[1] - 0.62 * h], [hand[0] + f * 0.008 * h, hand[1] - 0.62 * h]]);
  if (o.shield) {
    const s = at(0.1, 0.62);
    disc(c, s[0], s[1], h * 0.2, CLAY); disc(c, s[0], s[1], h * 0.19); disc(c, s[0], s[1], h * 0.155, WINE); disc(c, s[0], s[1], h * 0.145);
    disc(c, s[0], s[1], h * 0.05, WHITE);
  }
  return hand;
}

/** Somebody on a couch, their head at the left. */
function lying(c: Ctx, x: number, y: number, h: number): void {
  line(c, [[x - 0.52 * h, y - 0.3 * h], [x + 0.52 * h, y - 0.3 * h]], h * 0.045);
  for (const s of [-1, 1]) { line(c, [[x + s * 0.47 * h, y - 0.38 * h], [x + s * 0.47 * h, y]], h * 0.045); line(c, [[x + s * 0.47 * h - 0.03 * h, y - 0.15 * h], [x + s * 0.47 * h + 0.03 * h, y - 0.15 * h]], h * 0.03, CLAY); }
  shape(c, [[x - 0.46 * h, y - 0.33 * h], [x - 0.48 * h, y - 0.42 * h], [x - 0.28 * h, y - 0.42 * h], [x - 0.26 * h, y - 0.33 * h]], WINE);
  c.fillStyle = SLIP; c.beginPath(); c.ellipse(x - 0.36 * h, y - 0.46 * h, h * 0.063, h * 0.052, 0, 0, Math.PI * 2); c.fill();
  shape(c, [[x - 0.39 * h, y - 0.5 * h], [x - 0.35 * h, y - 0.54 * h], [x - 0.34 * h, y - 0.5 * h]]); // the nose
  shape(c, [[x - 0.28 * h, y - 0.34 * h], [x - 0.27 * h, y - 0.46 * h], [x, y - 0.47 * h], [x + 0.2 * h, y - 0.44 * h], [x + 0.46 * h, y - 0.42 * h], [x + 0.47 * h, y - 0.34 * h]]);
  for (let i = 0; i < 6; i++) line(c, [[x - 0.18 * h + i * 0.11 * h, y - 0.46 * h + i * 0.004 * h], [x - 0.13 * h + i * 0.11 * h, y - 0.34 * h]], Math.max(1.5, h * 0.011), CLAY);
}

function ship(c: Ctx, x: number, y: number, w: number): void {
  c.fillStyle = SLIP; c.beginPath();
  c.moveTo(x - 0.5 * w, y - 0.17 * w); c.quadraticCurveTo(x - 0.42 * w, y, x - 0.2 * w, y); c.lineTo(x + 0.3 * w, y); c.quadraticCurveTo(x + 0.46 * w, y - 0.02 * w, x + 0.52 * w, y - 0.28 * w);
  c.quadraticCurveTo(x + 0.42 * w, y - 0.12 * w, x + 0.25 * w, y - 0.11 * w); c.lineTo(x - 0.34 * w, y - 0.11 * w); c.closePath(); c.fill();
  line(c, [[x - 0.4 * w, y - 0.07 * w], [x + 0.42 * w, y - 0.07 * w]], w * 0.01, CLAY);
  const eye: P = [x - 0.36 * w, y - 0.085 * w]; disc(c, eye[0], eye[1], w * 0.024, WHITE); disc(c, eye[0], eye[1], w * 0.011);
  for (let i = 0; i < 9; i++) line(c, [[x - 0.25 * w + i * 0.06 * w, y - 0.05 * w], [x - 0.29 * w + i * 0.06 * w, y + 0.07 * w]], w * 0.009);
  line(c, [[x, y - 0.1 * w], [x, y - 0.6 * w]], w * 0.018);
  line(c, [[x - 0.27 * w, y - 0.56 * w], [x + 0.27 * w, y - 0.56 * w]], w * 0.014);
  c.fillStyle = WHITE; c.beginPath(); c.moveTo(x - 0.25 * w, y - 0.55 * w); c.lineTo(x + 0.25 * w, y - 0.55 * w); c.quadraticCurveTo(x + 0.32 * w, y - 0.36 * w, x + 0.22 * w, y - 0.2 * w); c.lineTo(x - 0.22 * w, y - 0.2 * w); c.quadraticCurveTo(x - 0.16 * w, y - 0.36 * w, x - 0.25 * w, y - 0.55 * w); c.fill();
  for (const k of [-0.5, 0, 0.5]) line(c, [[x + k * 0.5 * w, y - 0.55 * w], [x + k * 0.44 * w + 0.03 * w, y - 0.21 * w]], w * 0.006);
}

function flames(c: Ctx, rng: Rng, x: number, y: number, h: number): void {
  for (let i = -2; i <= 2; i++) {
    const k = h * (1 - Math.abs(i) * 0.22) * (0.85 + rng() * 0.3), X = x + i * h * 0.13;
    c.fillStyle = i % 2 ? WHITE : WINE; c.beginPath(); c.moveTo(X - h * 0.08, y); c.quadraticCurveTo(X - h * 0.12, y - k * 0.5, X + h * 0.03, y - k); c.quadraticCurveTo(X + h * 0.1, y - k * 0.4, X + h * 0.08, y); c.fill();
  }
}
const jar = (c: Ctx, x: number, y: number, h: number): void => {
  c.fillStyle = SLIP; c.beginPath(); c.ellipse(x, y - h * 0.5, h * 0.3, h * 0.38, 0, 0, Math.PI * 2); c.fill();
  c.fillRect(x - h * 0.12, y - h * 0.98, h * 0.24, h * 0.2); c.fillRect(x - h * 0.17, y - h, h * 0.34, h * 0.06); c.fillRect(x - h * 0.15, y - h * 0.12, h * 0.3, h * 0.12);
  for (const s of [-1, 1]) line(c, [[x + s * h * 0.14, y - h * 0.9], [x + s * h * 0.3, y - h * 0.84], [x + s * h * 0.26, y - h * 0.66]], h * 0.05);
  line(c, [[x - h * 0.27, y - h * 0.55], [x + h * 0.27, y - h * 0.55]], h * 0.03, CLAY);
};

function scene(c: Ctx, rng: Rng, kind: Painting, x: number, y: number, w: number, h: number): void {
  const cx = x + w / 2, b = y + h, H = h * 0.9;
  switch (kind) {
    case 'ships':
      ship(c, cx, b - h * 0.13, Math.min(w * 0.86, h * 1.35));
      for (let i = 0; i < 9; i++) { c.strokeStyle = SLIP; c.lineWidth = h * 0.014; c.beginPath(); c.arc(x + (i + 0.5) * w / 9, b - h * 0.02, w / 20, Math.PI, 0); c.stroke(); }
      break;
    case 'huts': { // the temple on its rock
      const W = w * 0.8, t = b - h * 0.62;
      for (let i = 0; i < 3; i++) c.fillStyle = SLIP, c.fillRect(cx - W / 2 - i * 5, b - h * 0.11 + i * h * 0.037, W + i * 10, h * 0.03);
      for (let i = 0; i < 6; i++) { const X = cx - W * 0.45 + i * W * 0.18; shape(c, [[X - W * 0.026, t], [X + W * 0.026, t], [X + W * 0.034, b - h * 0.115], [X - W * 0.034, b - h * 0.115]], WHITE); c.fillStyle = SLIP; c.fillRect(X - W * 0.045, t - h * 0.03, W * 0.09, h * 0.03); }
      c.fillStyle = SLIP; c.fillRect(cx - W / 2, t - h * 0.1, W, h * 0.065);
      shape(c, [[cx - W * 0.53, t - h * 0.11], [cx, t - h * 0.33], [cx + W * 0.53, t - h * 0.11]]);
      shape(c, [[cx - W * 0.36, t - h * 0.14], [cx, t - h * 0.28], [cx + W * 0.36, t - h * 0.14]], WINE);
      break;
    }
    case 'fire': // bringing the first flame
      flames(c, rng, cx, b - h * 0.12, h * 0.42);
      c.fillStyle = SLIP; c.fillRect(cx - h * 0.2, b - h * 0.13, h * 0.4, h * 0.13);
      person(c, cx - w * 0.3, b, H, { near: [0.28, 0.02], far: [0.24, 0.1] });
      person(c, cx + w * 0.3, b, H, { flip: true, woman: true, near: [0.26, 0.05], far: [0.2, 0.18] });
      break;
    case 'fields': // the farms burning
      shape(c, [[x + w * 0.08, b], [x + w * 0.08, b - h * 0.34], [x + w * 0.27, b - h * 0.5], [x + w * 0.46, b - h * 0.34], [x + w * 0.46, b]]);
      c.fillStyle = CLAY; c.fillRect(x + w * 0.23, b - h * 0.22, w * 0.08, h * 0.22);
      flames(c, rng, x + w * 0.27, b - h * 0.42, h * 0.46);
      person(c, x + w * 0.64, b, H * 0.92, { stride: 0.17, bow: 0.18, near: [0.2, -0.05] });
      person(c, x + w * 0.86, b, H * 0.86, { woman: true, near: [0.2, -0.1] });
      break;
    case 'nurse':
      lying(c, cx - w * 0.06, b, H * 0.95);
      person(c, cx + w * 0.34, b, H, { flip: true, woman: true, bow: 0.12, near: [0.3, -0.1] });
      disc(c, cx + w * 0.34 - H * 0.36, b - H * 0.67, H * 0.045);
      person(c, cx - w * 0.4, b, H * 0.96, { near: [0.18, -0.12] });
      break;
    case 'water':
      person(c, x + w * 0.22, b, H, { woman: true, near: [0.27, 0.05], far: [0.22, -0.02] });
      jar(c, x + w * 0.45, b, h * 0.42);
      c.fillStyle = SLIP; c.fillRect(x + w * 0.62, b - h * 0.78, w * 0.045, h * 0.78); c.fillRect(x + w * 0.88, b - h * 0.78, w * 0.045, h * 0.78);
      shape(c, [[x + w * 0.57, b - h * 0.78], [x + w * 0.77, b - h * 0.96], [x + w * 0.97, b - h * 0.78]]);
      line(c, [[x + w * 0.62, b - h * 0.5], [x + w * 0.5, b - h * 0.48], [x + w * 0.46, b - h * 0.42]], h * 0.018, WHITE);
      break;
    case 'vote':
      c.fillStyle = SLIP; c.fillRect(cx - w * 0.44, b - h * 0.17, w * 0.24, h * 0.17);
      person(c, cx - w * 0.32, b - h * 0.17, H * 0.84, { near: [0.27, 0.16], crown: true });
      for (let i = 0; i < 4; i++) person(c, cx + w * (0.02 + i * 0.135), b, H * (0.86 + (i % 2) * 0.05), { flip: true, woman: i === 2, staff: i === 3, near: i === 3 ? [0.14, -0.16] : i % 2 ? [0.18, 0.3] : [0.12, -0.24] });
      break;
    case 'shields':
      for (let i = 0; i < 4; i++) person(c, x + w * (0.12 + i * 0.235), b, H * 0.92, { armed: true, shield: true, stride: 0.16, near: [0.1, -0.02] });
      break;
    case 'god':
      disc(c, cx + H * 0.02, b - H * 0.93, H * 0.15, WHITE); disc(c, cx + H * 0.02, b - H * 0.93, H * 0.13, CLAY);
      person(c, cx, b, H, { near: [0.26, 0.22], far: [0.2, 0.3], crown: true });
      person(c, x + w * 0.16, b, H * 0.8, { bow: 0.3, near: [0.24, 0.05] });
      person(c, x + w * 0.84, b, H * 0.8, { flip: true, woman: true, bow: 0.3, near: [0.24, 0.05] });
      break;
    default: jar(c, cx, b, h * 0.8);
  }
}

/** A key pattern `h` tall along (x, y), w long. */
function key(c: Ctx, x: number, y: number, w: number, h: number): void {
  c.fillStyle = SLIP; c.fillRect(x, y, w, h);
  const u = h * 0.9, n = Math.round(w / u), s = w / n, pts: P[] = [];
  for (let i = 0; i < n; i++) for (const [a, k] of [[0.08, 0.82], [0.08, 0.18], [0.82, 0.18], [0.82, 0.62], [0.42, 0.62], [0.42, 0.42]] as P[]) pts.push([x + (i + a) * s, y + k * h]);
  for (let i = 0; i < n; i++) { line(c, pts.slice(i * 6, i * 6 + 6), h * 0.09, CLAY); line(c, [[x + (i + 0.08) * s, y + 0.82 * h], [x + (i + 1.08) * s, y + 0.82 * h]], h * 0.09, CLAY); }
}

/** The whole frieze, its scenes side by side: `wide` times as long as it is high. */
export function potFrieze(kinds: Painting[], rng: Rng, wide: number): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.height = 320; cv.width = Math.min(2560, Math.round(320 * wide));
  const c = cv.getContext('2d')!, W = cv.width, cell = W / kinds.length;
  c.fillStyle = CLAY; c.fillRect(0, 0, W, 320);
  for (let i = 0; i < 500; i++) { c.globalAlpha = 0.05; disc(c, rng() * W, rng() * 320, 4 + rng() * 26, i % 2 ? '#e09a5c' : '#8a4522'); } // an uneven kiln
  c.globalAlpha = 1;
  kinds.forEach((k, i) => {
    scene(c, rng, k, i * cell + cell * 0.06, 62, cell * 0.88, 206);
    if (i) for (const dx of [-5, 5]) line(c, [[i * cell + dx, 50], [i * cell + dx, 270]], 3);
  });
  key(c, 0, 0, W, 40); key(c, 0, 280, W, 40);
  line(c, [[0, 47], [W, 47]], 3); line(c, [[0, 272], [W, 272]], 4);
  c.fillStyle = WHITE; // worn where hands and chairs have rubbed it
  for (let i = 0; i < 70; i++) { c.globalAlpha = 0.1 + rng() * 0.16; c.beginPath(); c.ellipse(rng() * W, rng() * 320, 1 + rng() * 5, 1 + rng() * 2, rng() * 3, 0, Math.PI * 2); c.fill(); }
  c.globalAlpha = 1;
  return cv;
}

/** A pebble floor: pale stones, with a border in dark ones. */
export function pebbles(rng: Rng): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 832;
  const c = cv.getContext('2d')!, W = cv.width, H = cv.height;
  c.fillStyle = '#7d7363'; c.fillRect(0, 0, W, H);
  const m = document.createElement('canvas'); m.width = W; m.height = H;
  const g = m.getContext('2d')!;
  g.fillStyle = CLAY; g.fillRect(0, 0, W, H);
  key(g, 90, 80, W - 180, 56); key(g, 90, H - 136, W - 180, 56);
  g.save(); g.translate(146, 136); g.rotate(Math.PI / 2); key(g, 0, 0, H - 272, 56); g.restore();
  g.save(); g.translate(W - 90, 136); g.rotate(Math.PI / 2); key(g, 0, 0, H - 272, 56); g.restore();
  const px = g.getImageData(0, 0, W, H).data;
  for (let y = 0, r = 0; y < H + 8; y += 9, r++) for (let x = (r % 2) * 5; x < W + 8; x += 10) {
    const X = Math.min(W - 1, x), Y = Math.min(H - 1, y), dark = px[(Y * W + X) * 4] < 90, k = 0.86 + rng() * 0.24;
    c.fillStyle = dark ? `rgb(${66 * k},${60 * k},${56 * k})` : `rgb(${196 * k},${184 * k},${160 * k})`;
    c.beginPath(); c.ellipse(x + rng() * 2, y + rng() * 2, 4.7, 3.9, rng() * 3, 0, Math.PI * 2); c.fill();
  }
  return cv;
}
