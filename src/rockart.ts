/**
 * The tribe's story as rock art: red ochre and charcoal, laid on with fingers, pads of fur and blown pigment, the way
 * Chauvet, Lascaux and Bhimbetka were painted. Animals in profile with a charcoal contour over an ochre wash, people as
 * small lively stick-and-lozenge figures, hands stencilled by blowing pigment round them.
 *
 * `frieze` paints the whole back wall of the cave onto stone (pale limestone where it was painted, darker rock at the
 * edges, so it melts into the boulders round it). `scene` paints one picture with no ground, for the plaster of the
 * later halls. Old paint is faded and flaked; the newest is strong.
 */
import type { Painting } from './interiors';

type Ctx = CanvasRenderingContext2D;
type Rng = () => number;
type P = [number, number];

const OCHRE = '#8e2f1c', OCHRE_LIGHT = '#b4532c', YELLOW = '#c08a2e', CHARCOAL = '#1d1410';

/** A brush or finger stroke: several overlapping passes, each a little off, so the edge is soft and uneven. */
function stroke(c: Ctx, rng: Rng, pts: P[], w: number, col: string, alpha = 0.9): void {
  c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
  for (let k = 0; k < 4; k++) {
    c.globalAlpha = alpha * (k === 0 ? 0.55 : 0.3);
    c.lineWidth = w * (0.65 + rng() * 0.5);
    const j = w * 0.18;
    c.beginPath();
    pts.forEach(([x, y], i) => {
      const px = x + (rng() - 0.5) * j, py = y + (rng() - 0.5) * j;
      if (i === 0) c.moveTo(px, py);
      else if (i === pts.length - 1) c.lineTo(px, py);
      else { const [nx, ny] = pts[i + 1]; c.quadraticCurveTo(px, py, (px + nx) / 2, (py + ny) / 2); }
    });
    c.stroke();
  }
  c.globalAlpha = 1;
}

/** A closed smooth outline through points (midpoint quadratics). */
function outline(c: Ctx, pts: P[]): void {
  c.beginPath();
  const n = pts.length;
  const mid = (a: P, b: P): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const m0 = mid(pts[n - 1], pts[0]);
  c.moveTo(m0[0], m0[1]);
  for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); c.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
  c.closePath();
}

function dab(c: Ctx, x: number, y: number, r: number, col: string, alpha: number): void {
  c.globalAlpha = alpha; c.fillStyle = col;
  c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
  c.globalAlpha = 1;
}

/* ---------------------------------------------------------------- animals */

// Unit outlines, facing right, body about 1 long, origin mid-body, y down.
const DEER: P[] = [[-0.45, -0.12], [-0.1, -0.15], [0.24, -0.17], [0.36, -0.32], [0.45, -0.48], [0.44, -0.6], [0.5, -0.52], [0.67, -0.43],
  [0.6, -0.36], [0.4, -0.22], [0.34, 0.0], [0.33, 0.4], [0.31, 0.48], [0.26, 0.47], [0.25, 0.1], [0.0, 0.09], [-0.24, 0.07],
  [-0.28, 0.12], [-0.27, 0.46], [-0.31, 0.49], [-0.37, 0.47], [-0.4, 0.2], [-0.5, 0.0], [-0.54, -0.1]];
const AUROCHS: P[] = [[-0.5, -0.1], [-0.15, -0.16], [0.18, -0.26], [0.32, -0.22], [0.46, -0.12], [0.6, -0.02], [0.62, 0.14], [0.52, 0.16],
  [0.4, 0.1], [0.36, 0.2], [0.32, 0.42], [0.28, 0.46], [0.22, 0.44], [0.2, 0.22], [0.0, 0.24], [-0.26, 0.2], [-0.3, 0.44],
  [-0.36, 0.46], [-0.42, 0.42], [-0.44, 0.18], [-0.52, 0.04]];
const HORSE: P[] = [[-0.46, -0.08], [-0.12, -0.14], [0.2, -0.14], [0.3, -0.3], [0.4, -0.42], [0.47, -0.46], [0.62, -0.3], [0.6, -0.24],
  [0.48, -0.3], [0.38, -0.12], [0.32, 0.04], [0.3, 0.42], [0.25, 0.46], [0.22, 0.1], [0.0, 0.12], [-0.26, 0.1], [-0.3, 0.44],
  [-0.36, 0.46], [-0.4, 0.14], [-0.5, 0.02]];

type Beast = 'deer' | 'stag' | 'aurochs' | 'horse';

/**
 * An animal in profile: an ochre wash, darker at the belly and the back as if shaded, then a charcoal contour that is
 * strongest along the back and head and gives out under the belly, and the far legs as single strokes.
 */
function beast(c: Ctx, rng: Rng, kind: Beast, x: number, y: number, s: number, flip = false, charcoalOnly = false): void {
  const src = kind === 'aurochs' ? AUROCHS : kind === 'horse' ? HORSE : DEER;
  const pts = src.map(([px, py]): P => [x + (flip ? -px : px) * s, y + py * s]);
  if (!charcoalOnly) {
    c.save();
    outline(c, pts); c.clip();
    c.globalAlpha = 0.6; c.fillStyle = kind === 'horse' ? YELLOW : OCHRE;
    c.fillRect(x - s, y - s, 2 * s, 2 * s);
    // shading: darker along the belly and the line of the back, a lighter flank
    const g = c.createLinearGradient(x, y - 0.25 * s, x, y + 0.15 * s);
    g.addColorStop(0, 'rgba(60,20,10,0.35)'); g.addColorStop(0.45, 'rgba(200,110,60,0.18)'); g.addColorStop(1, 'rgba(50,18,8,0.45)');
    c.globalAlpha = 1; c.fillStyle = g; c.fillRect(x - s, y - s, 2 * s, 2 * s);
    for (let i = 0; i < 18; i++) dab(c, x + (rng() - 0.5) * s * 0.8, y + (rng() - 0.6) * s * 0.3, s * (0.03 + rng() * 0.05), rng() < 0.5 ? OCHRE : OCHRE_LIGHT, 0.25);
    c.restore();
  }
  // contour: the back and head in one sure line, the belly and legs lighter
  const n = pts.length, w = Math.max(2, s * 0.028);
  const back = pts.slice(0, 10), rest = pts.slice(9).concat([pts[0]]);
  stroke(c, rng, back, w, CHARCOAL, 0.95);
  stroke(c, rng, rest, w * 0.75, CHARCOAL, 0.6);
  void n;
  // far legs
  const fx = (dx: number) => x + (flip ? -dx : dx) * s;
  stroke(c, rng, [[fx(0.22), y + 0.1 * s], [fx(0.2), y + 0.46 * s]], w * 0.8, CHARCOAL, 0.5);
  stroke(c, rng, [[fx(-0.34), y + 0.12 * s], [fx(-0.4), y + 0.45 * s]], w * 0.8, CHARCOAL, 0.5);
  if (kind === 'stag') {
    const hx = fx(0.46), hy = y - 0.52 * s;
    const tine = (dir: number) => {
      const a0: P = [hx, hy], a1: P = [fx(0.4 + dir * 0.02), hy - 0.25 * s], a2: P = [fx(0.3 + dir * 0.05), hy - 0.5 * s], a3: P = [fx(0.18), hy - 0.62 * s];
      stroke(c, rng, [a0, a1, a2, a3], w * 0.9, CHARCOAL, 0.9);
      for (const [t, [bx, by]] of [[0.3, a1], [0.6, a2]] as [number, P][]) stroke(c, rng, [[bx, by], [bx + (flip ? -1 : 1) * 0.12 * s, by - 0.14 * s * (1 + t)]], w * 0.7, CHARCOAL, 0.85);
    };
    tine(0); tine(1);
  }
  if (kind === 'aurochs') { // horns sweeping forward
    const hx = fx(0.42), hy = y - 0.2 * s;
    stroke(c, rng, [[hx, hy], [fx(0.5), hy - 0.18 * s], [fx(0.62), hy - 0.2 * s]], w, CHARCOAL, 0.9);
  }
  if (kind === 'horse') { // a stiff mane of short strokes
    for (let i = 0; i < 7; i++) { const t = i / 6; const mx = fx(0.22 + t * 0.22), my = y - (0.16 + t * 0.28) * s; stroke(c, rng, [[mx, my], [mx - (flip ? -1 : 1) * 0.03 * s, my - 0.07 * s]], w * 0.8, CHARCOAL, 0.8); }
  }
}

/* ---------------------------------------------------------------- people */

type Pose = 'stand' | 'arms-up' | 'throw' | 'bend' | 'dance' | 'walk';

/** A person as the painters drew them: a lozenge of a body, stick limbs, a dot of a head. */
function person(c: Ctx, rng: Rng, x: number, y: number, s: number, pose: Pose = 'stand', col = CHARCOAL, spear = false, flip = false): void {
  s *= 0.82;
  const f = flip ? -1 : 1, w = Math.max(2, s * 0.05);
  const hip: P = [x, y - 0.45 * s];
  const lean = pose === 'bend' ? 0.35 : pose === 'throw' ? 0.12 : 0;
  const neck: P = [x + f * lean * s, y - 0.95 * s + (pose === 'bend' ? 0.25 * s : 0)];
  // body: a narrow lozenge from hip to neck
  c.globalAlpha = 0.85; c.fillStyle = col;
  c.beginPath();
  const mx = (hip[0] + neck[0]) / 2, my = (hip[1] + neck[1]) / 2;
  c.moveTo(hip[0], hip[1]); c.lineTo(mx - 0.065 * s, my - 0.05 * s); c.lineTo(neck[0], neck[1]); c.lineTo(mx + 0.065 * s, my - 0.05 * s); c.closePath(); c.fill();
  c.globalAlpha = 1;
  dab(c, neck[0] + f * 0.03 * s, neck[1] - 0.1 * s, 0.065 * s, col, 0.85);
  // legs
  const stride = pose === 'walk' || pose === 'throw' ? 0.22 : pose === 'dance' ? 0.18 : 0.1;
  stroke(c, rng, [hip, [x + f * stride * s * 0.6, y - 0.2 * s], [x + f * stride * s, y]], w, col);
  stroke(c, rng, [hip, [x - f * stride * s * 0.5, y - 0.22 * s], [x - f * stride * s * (pose === 'dance' ? 1.2 : 0.8), y - (pose === 'dance' ? 0.08 * s : 0)]], w, col);
  // arms
  const sh: P = [neck[0], neck[1] + 0.08 * s];
  const arm = (dx: number, dy: number, ex: number, ey: number) => stroke(c, rng, [sh, [sh[0] + f * ex * s, sh[1] + ey * s], [sh[0] + f * dx * s, sh[1] + dy * s]], w * 0.85, col);
  if (pose === 'arms-up' || pose === 'dance') { arm(0.28, -0.32, 0.2, -0.05); arm(-0.28, -0.32 + (pose === 'dance' ? 0.15 : 0), -0.2, -0.05); }
  else if (pose === 'throw') { arm(-0.35, -0.2, -0.2, -0.15); arm(0.3, 0.05, 0.2, 0.0); }
  else if (pose === 'bend') { arm(0.32, 0.3, 0.2, 0.15); arm(0.22, 0.34, 0.1, 0.2); }
  else { arm(0.22, 0.3, 0.14, 0.12); arm(-0.2, 0.3, -0.12, 0.12); }
  if (spear) {
    const a: P = pose === 'throw' ? [sh[0] - f * 0.45 * s, sh[1] - 0.05 * s] : [sh[0] + f * 0.2 * s, sh[1] + 0.55 * s];
    const b: P = pose === 'throw' ? [sh[0] + f * 0.75 * s, sh[1] - 0.45 * s] : [sh[0] + f * 0.32 * s, sh[1] - 0.75 * s];
    stroke(c, rng, [a, b], w * 0.6, col);
  }
}

/* ---------------------------------------------------------------- hands */

function handPath(c: Ctx, x: number, y: number, s: number, a: number): void {
  c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
  c.beginPath();
  c.ellipse(0, 0.1, 0.32, 0.38, 0, 0, Math.PI * 2);
  const fingers: [number, number, number, number][] = [[-0.38, -0.02, 0.1, -1.1], [-0.2, -0.34, 0.085, -0.25], [-0.03, -0.4, 0.085, -0.05], [0.14, -0.37, 0.08, 0.12], [0.3, -0.26, 0.07, 0.35]];
  for (const [fx, fy, r, ang] of fingers) {
    const len = r === 0.1 ? 0.3 : 0.42 - Math.abs(fx) * 0.25;
    c.moveTo(fx, fy);
    c.ellipse(fx + Math.sin(ang) * len * 0.5, fy - Math.cos(ang) * len * 0.5, r, len * 0.62, ang, 0, Math.PI * 2);
  }
  c.restore();
}

/** A stencil: pigment blown round a hand held flat on the rock, so the hand is left bare in a cloud of colour. */
function stencil(c: Ctx, rng: Rng, x: number, y: number, s: number, col: string): void {
  const cv = document.createElement('canvas');
  const R = Math.ceil(s * 1.2);
  cv.width = cv.height = R * 2;
  const o = cv.getContext('2d')!;
  o.fillStyle = col;
  // densest against the hand, thinning out: the edge of the hand comes out sharp
  for (let i = 0; i < 1400; i++) {
    const r = (0.35 + rng() * rng() * 0.65) * R * 0.95, t = rng() * Math.PI * 2;
    o.globalAlpha = 0.07 + rng() * 0.1;
    o.beginPath(); o.arc(R + Math.cos(t) * r, R + Math.sin(t) * r, 1 + rng() * s * 0.1, 0, Math.PI * 2); o.fill();
  }
  o.globalCompositeOperation = 'destination-out'; o.globalAlpha = 1;
  handPath(o, R, R, s, (rng() - 0.5) * 0.6); o.fill();
  c.drawImage(cv, x - R, y - R);
}

function print(c: Ctx, rng: Rng, x: number, y: number, s: number, col: string): void {
  c.globalAlpha = 0.75; c.fillStyle = col;
  handPath(c, x, y, s, (rng() - 0.5) * 0.7); c.fill();
  c.globalAlpha = 1;
}

/* ---------------------------------------------------------------- scenes */

/**
 * One picture, drawn into the box (x, y, w, h). Each painting is what the tribe lived through, as they would have painted
 * it: no frames, figures at different sizes, things overlapping.
 */
export function scene(c: Ctx, rng: Rng, kind: Painting, x: number, y: number, w: number, h: number): void {
  const cx = x + w / 2, base = y + h * 0.86, u = Math.min(w, h * 1.3);
  switch (kind) {
    case 'hands':
      for (let i = 0; i < 7; i++) {
        const hx = x + w * (0.1 + 0.8 * (i / 6)) + (rng() - 0.5) * w * 0.06, hy = y + h * (0.3 + rng() * 0.45);
        const hs = u * (i === 3 ? 0.07 : 0.1 + rng() * 0.03);           // one small hand: a child's
        if (i % 3 === 1) print(c, rng, hx, hy, hs, i % 2 ? OCHRE : CHARCOAL);
        else stencil(c, rng, hx, hy, hs, i % 2 ? CHARCOAL : OCHRE);
      }
      for (let i = 0; i < 9; i++) dab(c, x + w * (0.15 + i * 0.08), y + h * 0.9, u * 0.012, OCHRE, 0.8);   // a row of finger dots
      break;
    case 'fire': {
      const fy = base, fh = h * 0.55;
      for (const [col, sw, k] of [[OCHRE, 0.12, 1], [YELLOW, 0.07, 0.7]] as [string, number, number][]) {
        for (let i = 0; i < 5; i++) {
          const dx = (i - 2) * w * sw * 0.45;
          stroke(c, rng, [[cx + dx, fy], [cx + dx * 0.6 + (rng() - 0.5) * w * 0.04, fy - fh * k * 0.5], [cx + dx * 0.2, fy - fh * k * (0.8 + rng() * 0.2)]], u * 0.035, col, 0.85);
        }
      }
      for (let i = 0; i < 12; i++) dab(c, cx + (rng() - 0.5) * w * 0.3, fy - fh * (0.8 + rng() * 0.6), u * 0.01, OCHRE, 0.7);   // sparks
      person(c, rng, x + w * 0.2, base, h * 0.55, 'dance', CHARCOAL);
      person(c, rng, x + w * 0.8, base, h * 0.55, 'dance', CHARCOAL, false, true);
      person(c, rng, x + w * 0.32, base + h * 0.04, h * 0.4, 'arms-up', OCHRE);
      break;
    }
    case 'hunt':
      beast(c, rng, 'stag', x + w * 0.6, y + h * 0.6, Math.min(w * 0.62, h * 0.66), true);   // antlers fit under the top
      person(c, rng, x + w * 0.12, base, h * 0.5, 'throw', CHARCOAL, true);
      person(c, rng, x + w * 0.24, base + h * 0.03, h * 0.45, 'walk', CHARCOAL, true);
      stroke(c, rng, [[x + w * 0.3, y + h * 0.42], [x + w * 0.44, y + h * 0.36]], u * 0.012, CHARCOAL);   // a spear in flight
      break;
    case 'god': {
      const sy = y + h * 0.26, r = h * 0.17;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        stroke(c, rng, [[cx + Math.cos(a) * r * 1.1, sy + Math.sin(a) * r * 1.1], [cx + Math.cos(a) * r * 1.8, sy + Math.sin(a) * r * 1.8]], u * 0.02, YELLOW, 0.9);
      }
      dab(c, cx, sy, r, YELLOW, 0.75);
      person(c, rng, cx, base, h * 0.62, 'arms-up', CHARCOAL);
      for (const [dx, fl] of [[-0.36, false], [-0.24, false], [0.24, true], [0.36, true]] as [number, boolean][]) person(c, rng, cx + w * dx, base, h * 0.28, 'bend', OCHRE, false, fl);
      break;
    }
    case 'huts':
      for (const [dx, k] of [[-0.3, 0.8], [0, 1], [0.3, 0.85]] as [number, number][]) {
        const hx = cx + w * dx, hh = h * 0.55 * k, hw = w * 0.13 * k;
        c.save(); c.beginPath(); c.moveTo(hx - hw, base); c.lineTo(hx, base - hh); c.lineTo(hx + hw, base); c.closePath(); c.clip();
        c.globalAlpha = 0.45; c.fillStyle = OCHRE; c.fillRect(hx - hw, base - hh, hw * 2, hh); c.restore(); c.globalAlpha = 1;
        for (const sx of [-1, -0.4, 0.4, 1]) stroke(c, rng, [[hx + sx * hw, base], [hx - sx * hw * 0.12, base - hh * 1.12]], u * 0.014, CHARCOAL, 0.85);   // poles, crossing at the top
        stroke(c, rng, [[hx - hw * 0.25, base], [hx, base - hh * 0.3], [hx + hw * 0.25, base]], u * 0.016, CHARCOAL);              // the door
      }
      person(c, rng, x + w * 0.9, base, h * 0.32, 'walk', CHARCOAL, false, true);
      break;
    case 'cloaks':
      for (let i = 0; i < 4; i++) {
        const px = x + w * (0.15 + i * 0.23), ph = h * (0.5 + (i % 2) * 0.1);
        c.globalAlpha = 0.7; c.fillStyle = i % 2 ? OCHRE : '#6b3a22';
        c.beginPath(); c.moveTo(px - ph * 0.22, base); c.quadraticCurveTo(px - ph * 0.1, base - ph * 0.6, px, base - ph * 0.82); c.quadraticCurveTo(px + ph * 0.1, base - ph * 0.6, px + ph * 0.22, base); c.closePath(); c.fill();
        c.globalAlpha = 1;
        dab(c, px, base - ph * 0.9, ph * 0.08, CHARCOAL, 0.9);
        stroke(c, rng, [[px - ph * 0.22, base], [px, base - ph * 0.82], [px + ph * 0.22, base]], u * 0.012, CHARCOAL, 0.6);
      }
      for (let i = 0; i < 40; i++) dab(c, x + rng() * w, y + rng() * h * 0.5, u * 0.007, '#d8d0c4', 0.7);   // snow, in white clay
      break;
    case 'fields':
      for (let i = 0; i < 16; i++) {
        const sx = x + w * (0.06 + i * 0.055), top = base - h * (0.38 + rng() * 0.1);
        stroke(c, rng, [[sx, base], [sx + w * 0.01, top]], u * 0.01, YELLOW, 0.9);
        for (let k = 0; k < 4; k++) dab(c, sx + w * 0.012 + (k % 2 ? 1 : -1) * u * 0.008, top + k * u * 0.018, u * 0.009, YELLOW, 0.9);
      }
      person(c, rng, x + w * 0.62, base, h * 0.48, 'bend', CHARCOAL);
      stroke(c, rng, [[x + w * 0.7, base - h * 0.2], [x + w * 0.76, base - h * 0.14], [x + w * 0.74, base - h * 0.06]], u * 0.012, CHARCOAL);  // the sickle
      dab(c, x + w * 0.86, y + h * 0.16, h * 0.1, OCHRE, 0.85);
      break;
    case 'pots':
      for (let i = 0; i < 4; i++) {
        const px = x + w * (0.16 + i * 0.22), r = h * (0.16 + (i % 2) * 0.04), py = base - r;
        c.globalAlpha = 0.7; c.fillStyle = i % 2 ? OCHRE : '#6b3a22';
        c.beginPath(); c.ellipse(px, py, r * 0.9, r, 0, 0, Math.PI * 2); c.fill(); c.fillRect(px - r * 0.45, py - r * 1.3, r * 0.9, r * 0.45); c.globalAlpha = 1;
        const zig: P[] = [];
        for (let k = 0; k <= 8; k++) zig.push([px - r * 0.8 + k * r * 0.2, py - r * 0.25 + (k % 2) * r * 0.2]);
        stroke(c, rng, zig, u * 0.009, CHARCOAL, 0.8);
      }
      break;
    case 'tablets':
      for (let i = 0; i < 3; i++) {
        const tx = x + w * (0.08 + i * 0.31), ty = y + h * (0.18 + (i % 2) * 0.08), tw = w * 0.24, th = h * 0.55;
        c.globalAlpha = 0.55; c.fillStyle = OCHRE_LIGHT; c.fillRect(tx, ty, tw, th); c.globalAlpha = 1;
        for (let r = 0; r < 5; r++) for (let k = 0; k < 4; k++) {
          if (rng() < 0.25) continue;
          const wx = tx + tw * (0.12 + k * 0.22), wy = ty + th * (0.1 + r * 0.18), ws = u * 0.025;
          c.globalAlpha = 0.85; c.fillStyle = CHARCOAL;
          c.beginPath(); c.moveTo(wx, wy); c.lineTo(wx + ws, wy + ws * 0.35); c.lineTo(wx, wy + ws * 0.8); c.closePath(); c.fill();
          c.globalAlpha = 1;
        }
      }
      break;
    case 'copper': {
      const kx = x + w * 0.3, kr = h * 0.32;
      c.globalAlpha = 0.65; c.fillStyle = '#6b3a22';
      c.beginPath(); c.ellipse(kx, base, kr, kr * 1.15, 0, Math.PI, 0); c.fill(); c.globalAlpha = 1;
      stroke(c, rng, [[kx - kr, base], [kx - kr * 0.7, base - kr * 0.9], [kx, base - kr * 1.15], [kx + kr * 0.7, base - kr * 0.9], [kx + kr, base]], u * 0.016, CHARCOAL, 0.85);
      dab(c, kx, base - kr * 0.35, kr * 0.3, YELLOW, 0.85);
      dab(c, kx, base - kr * 0.35, kr * 0.16, OCHRE_LIGHT, 0.9);
      person(c, rng, x + w * 0.72, base, h * 0.55, 'arms-up', CHARCOAL);
      const ox = x + w * 0.72 + h * 0.55 * 0.28, oy = base - h * 0.55 * 0.87 - h * 0.55 * 0.32;
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; stroke(c, rng, [[ox + Math.cos(a) * u * 0.035, oy + Math.sin(a) * u * 0.035], [ox + Math.cos(a) * u * 0.07, oy + Math.sin(a) * u * 0.07]], u * 0.008, YELLOW); }
      dab(c, ox, oy, u * 0.025, YELLOW, 0.95);
      break;
    }
  }
}

/* ---------------------------------------------------------------- ageing and the wall */

/** Flake the paint: little holes where it has come away with the rock skin, more the older it is. */
function weather(c: Ctx, rng: Rng, w: number, h: number, age: number): void {
  c.save();
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 900 * age; i++) {
    c.globalAlpha = 0.25 + rng() * 0.5;
    c.beginPath(); c.ellipse(rng() * w, rng() * h, 1 + rng() * 4, 1 + rng() * 2.5, rng() * 3, 0, Math.PI * 2); c.fill();
  }
  // a few big patches where a whole flake of stone fell
  for (let i = 0; i < 6 * age; i++) {
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, 'rgba(0,0,0,0.9)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.setTransform(30 + rng() * 40, 0, 0, 20 + rng() * 30, rng() * w, rng() * h);
    c.fillStyle = g; c.globalAlpha = 0.7; c.beginPath(); c.arc(0, 0, 1, 0, Math.PI * 2); c.fill();
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  c.restore();
}

/** One picture with no ground (for plaster walls), as a canvas. */
export function paintScene(kind: Painting, rng: Rng, age = 0.15): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 384;
  const c = cv.getContext('2d')!;
  scene(c, rng, kind, 16, 16, 480, 352);
  weather(c, rng, cv.width, cv.height, age);
  return cv;
}

function hash2(x: number, y: number, s: number): number { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }
function vnoise(x: number, y: number, s: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi, s), b = hash2(xi + 1, yi, s), c = hash2(xi, yi + 1, s), d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * The painted back wall of the cave: pale limestone in the middle, going to the dark rock of the cave at the edges and
 * the foot, with the pictures laid along it. `ages` maps each painting to 0 (fresh) .. 1 (ancient).
 */
export function frieze(paintings: Painting[], rng: Rng, ages: (p: Painting) => number, W = 2048, H = 1024): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d')!;
  // the stone: fbm-mottled limestone, darker toward the edges, with seams
  const img = c.createImageData(W, H);
  const pale = [178, 162, 136], dark = [86, 78, 70];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const nx = x / 90, ny = y / 90;
      const n = vnoise(nx, ny, 1) * 0.5 + vnoise(nx * 2.1, ny * 2.1, 2) * 0.28 + vnoise(nx * 5, ny * 5, 3) * 0.14 + hash2(x, y, 4) * 0.08;
      const ex = Math.min(x, W - x) / (W * 0.12), ey = Math.min((y - H * 0.12) / (H * 0.22), (H - y) / (H * 0.2));
      const edge = Math.max(0, Math.min(1, Math.min(ex, ey) + (n - 0.5) * 0.8));
      const k = 0.78 + n * 0.32;
      const i = (y * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) img.data[i + ch] = (dark[ch] + (pale[ch] - dark[ch]) * edge) * k;
      img.data[i + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
  // seams and cracks
  for (let i = 0; i < 14; i++) {
    let x = rng() * W, y = rng() * H;
    const pts: P[] = [[x, y]];
    const dx = (rng() - 0.5) * 2, dy = (rng() - 0.3);
    for (let k = 0; k < 10; k++) { x += (dx + (rng() - 0.5)) * 22; y += (dy + (rng() - 0.5)) * 18; pts.push([x, y]); }
    stroke(c, rng, pts, 2 + rng() * 2, '#3a332c', 0.5);
  }
  // the pictures, each on its own layer so it can age on its own
  const n = paintings.length;
  const top = H * 0.4, ph = H * 0.36;   // eye height on the wall: 0.8 to 2.5 m
  const span = W * 0.84, x0 = W * 0.08;
  paintings.forEach((p, i) => {
    const layer = document.createElement('canvas');
    layer.width = W; layer.height = H;
    const l = layer.getContext('2d')!;
    const pw = span / n;
    const jy = (rng() - 0.5) * H * 0.1, k = 0.85 + rng() * 0.3;           // not a row of framed pictures: heights and sizes wander
    scene(l, rng, p, x0 + i * pw - pw * 0.05, top + jy + ph * (1 - k) * 0.5, pw * 1.1, ph * k);
    const age = ages(p);
    weather(l, rng, W, H, age * 2.2);
    c.globalAlpha = 0.82 - age * 0.35;
    c.filter = 'blur(1.2px)';                                               // pigment soaks into the stone: no hard edges
    c.drawImage(layer, 0, 0);
    c.filter = 'none';
    c.globalAlpha = 1;
  });
  // the grain of the stone over the paint, so it sits in the rock and not on it
  c.globalCompositeOperation = 'multiply';
  c.globalAlpha = 0.5;
  const grain = c.createImageData(W, H);
  for (let i = 0; i < W * H; i++) { const g = 200 + hash2(i % W, (i / W) | 0, 9) * 55; grain.data[i * 4] = grain.data[i * 4 + 1] = grain.data[i * 4 + 2] = g; grain.data[i * 4 + 3] = 255; }
  const gc = document.createElement('canvas'); gc.width = W; gc.height = H; gc.getContext('2d')!.putImageData(grain, 0, 0);
  c.drawImage(gc, 0, 0);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  return cv;
}
