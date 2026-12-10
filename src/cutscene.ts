/**
 * Opening cutscene: 2879 war -> falling fortress -> time gate -> jump -> arrival.
 * Procedural 2D canvas + WebAudio, no assets. The overlay turns transparent in the
 * final shot so the live 3D valley shows through.
 * Controls: Space/Enter/click = next shot, Esc or Skip = end.
 */

type Draw = (c: CanvasRenderingContext2D, t: number, k: number, w: number, h: number) => void;
interface Shot { dur: number; draw: Draw; lines: [number, number, string][]; sound?: (s: Score) => void }

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function rng(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ================================================================ audio */

class Score {
  ctx: AudioContext;
  private master: GainNode;
  private bus: GainNode | null = null;
  private noise: AudioBuffer;

  constructor() {
    this.ctx = new AudioContext();
    const c = this.ctx;
    this.master = c.createGain();
    this.master.gain.setValueAtTime(0, c.currentTime);
    this.master.gain.linearRampToValueAtTime(0.55, c.currentTime + 2);
    this.master.connect(c.destination);

    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    // Low drone that runs under the whole scene.
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 320;
    const g = c.createGain(); g.gain.value = 0.07;
    for (const f of [55, 55.35, 82.4]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(lp); o.start();
    }
    lp.connect(g).connect(this.master);
  }

  /** Each shot gets its own bus so skipping cuts that shot's sounds cleanly. */
  newBus(): void {
    const now = this.ctx.currentTime;
    if (this.bus) {
      this.bus.gain.setValueAtTime(this.bus.gain.value, now);
      this.bus.gain.linearRampToValueAtTime(0, now + 0.25);
      const old = this.bus; setTimeout(() => old.disconnect(), 400);
    }
    this.bus = this.ctx.createGain();
    this.bus.connect(this.master);
  }

  boom(at: number, size = 1): void {
    const c = this.ctx, t = c.currentTime + at;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 140 + 60 * size;
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9 * size, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.2 + size);
    src.connect(lp).connect(g).connect(this.bus!);
    src.start(t); src.stop(t + 2);
  }

  tone(at: number, dur: number, f0: number, f1: number, vol: number, type: OscillatorType = 'sine'): void {
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(1.5, dur * 0.4));
    g.gain.setValueAtTime(vol, t + dur * 0.85);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g).connect(this.bus!);
    o.start(t); o.stop(t + dur + 0.05);
  }

  hiss(at: number, dur: number, vol: number): void {
    const c = this.ctx, t = c.currentTime + at;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const hp = c.createBiquadFilter(); hp.type = 'bandpass'; hp.Q.value = 0.8;
    hp.frequency.setValueAtTime(300, t);
    hp.frequency.exponentialRampToValueAtTime(5000, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.9);
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(hp).connect(g).connect(this.bus!);
    src.start(t); src.stop(t + dur + 0.05);
  }

  stop(): void {
    const now = this.ctx.currentTime;
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + 1.5);
    setTimeout(() => this.ctx.close(), 1700);
  }
}

/* ================================================================ shot 0: title card */

const drawYear: Draw = (c, t, _k, w, h) => {
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
  const on = smooth(0.4, 1.6, t);
  const glitch = t < 1.8 && Math.random() < 0.25;
  c.save();
  c.font = `300 ${Math.round(h * 0.16)}px ui-monospace, Menlo, monospace`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.shadowColor = '#5ff3ff'; c.shadowBlur = 30;
  c.fillStyle = `rgba(95,243,255,${on * (glitch ? 0.4 : 0.95)})`;
  c.fillText('2879', w / 2 + (glitch ? (Math.random() - 0.5) * 30 : 0), h * 0.45);
  c.restore();
  scanlines(c, w, h, 0.18);
};

/* ================================================================ shot 1: city at war */

const R1 = rng(2879);
const LAYERS = [0, 1, 2].map((li) => {
  const out: { x: number; bw: number; bh: number; jag: number[]; win: [number, number][] }[] = [];
  let x = -0.05;
  while (x < 1.1) {
    const bw = 0.025 + R1() * (0.05 + li * 0.02);
    const bh = (0.12 + R1() * 0.28) * (1 + li * 0.25);
    const jag = R1() < 0.45 ? [R1(), R1(), R1()] : [];
    const win: [number, number][] = [];
    for (let i = 0; i < 6; i++) if (R1() < 0.5) win.push([R1(), R1()]);
    out.push({ x, bw, bh, jag, win });
    x += bw + R1() * 0.01;
  }
  return out;
});
const BOOMS = Array.from({ length: 7 }, (_, i) => ({ t: 0.6 + i * 1.45 + R1() * 0.6, x: 0.1 + R1() * 0.8, s: 0.6 + R1() * 0.6 }));
const DRONES = Array.from({ length: 6 }, () => ({ y: 0.12 + R1() * 0.3, v: 0.03 + R1() * 0.05, p: R1(), s: 0.6 + R1() * 0.8 }));
const ASH = Array.from({ length: 140 }, () => ({ x: R1(), y: R1(), v: 0.01 + R1() * 0.03, s: 0.5 + R1() * 1.6 }));

const drawCity: Draw = (c, t, k, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#06030a'); g.addColorStop(0.5, '#2a0a0c'); g.addColorStop(0.72, '#7a2410'); g.addColorStop(1, '#120403');
  c.fillStyle = g; c.fillRect(0, 0, w, h);

  // Distant explosions on the horizon.
  let flash = 0;
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const b of BOOMS) {
    const d = t - b.t;
    if (d < 0 || d > 2) continue;
    const a = (1 - d / 2) ** 2;
    flash = Math.max(flash, a * b.s);
    const r = (0.06 + d * 0.1) * w * b.s;
    const rg = c.createRadialGradient(b.x * w, h * 0.64, 0, b.x * w, h * 0.64, r);
    rg.addColorStop(0, `rgba(255,220,150,${a})`); rg.addColorStop(0.4, `rgba(255,110,40,${a * 0.6})`); rg.addColorStop(1, 'rgba(120,20,0,0)');
    c.fillStyle = rg; c.fillRect(0, 0, w, h);
  }
  c.restore();

  c.save();
  const z = 1 + 0.07 * k;
  c.translate(w / 2, h * 0.75); c.scale(z, z); c.translate(-w / 2, -h * 0.75);

  const cols = ['#2a0f10', '#170809', '#0a0405'];
  LAYERS.forEach((layer, li) => {
    const shift = -k * w * 0.015 * (li + 1);
    const base = h * (0.66 + li * 0.12);
    c.fillStyle = cols[li];
    for (const b of layer) {
      const x0 = b.x * w + shift, x1 = x0 + b.bw * w, top = base - b.bh * h;
      c.beginPath(); c.moveTo(x0, h);
      if (b.jag.length) {
        c.lineTo(x0, top + b.jag[0] * 40);
        c.lineTo(x0 + (x1 - x0) * 0.3, top + b.jag[1] * 60);
        c.lineTo(x0 + (x1 - x0) * 0.6, top - 10 + b.jag[2] * 30);
        c.lineTo(x1, top + 50 * b.jag[0]);
      } else { c.lineTo(x0, top); c.lineTo(x1, top); }
      c.lineTo(x1, h); c.closePath(); c.fill();
      if (li < 2) {
        for (const [wx, wy] of b.win) {
          const flick = 0.5 + 0.5 * Math.sin(t * 3 + wx * 40);
          c.fillStyle = `rgba(255,170,70,${0.25 + 0.4 * flick})`;
          c.fillRect(x0 + wx * (x1 - x0) * 0.8, top + 30 + wy * (h - top) * 0.5, 3, 4);
        }
        c.fillStyle = cols[li];
      }
    }
  });

  // Machine drones with sweeping searchlights.
  for (const d of DRONES) {
    const x = (((d.p + t * d.v) % 1.3) - 0.15) * w, y = d.y * h, s = d.s * h * 0.018;
    const ang = Math.PI / 2 + Math.sin(t * 0.8 + d.p * 9) * 0.45;
    c.save(); c.globalCompositeOperation = 'lighter';
    const len = h * 0.9;
    const cg = c.createLinearGradient(x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    cg.addColorStop(0, 'rgba(255,80,60,0.28)'); cg.addColorStop(1, 'rgba(255,80,60,0)');
    c.fillStyle = cg;
    c.beginPath(); c.moveTo(x, y);
    c.lineTo(x + Math.cos(ang - 0.12) * len, y + Math.sin(ang - 0.12) * len);
    c.lineTo(x + Math.cos(ang + 0.12) * len, y + Math.sin(ang + 0.12) * len);
    c.closePath(); c.fill(); c.restore();

    c.fillStyle = '#050203';
    c.beginPath(); c.moveTo(x - s * 3, y); c.lineTo(x, y - s); c.lineTo(x + s * 3, y); c.lineTo(x, y + s * 1.4); c.closePath(); c.fill();
    c.save(); c.shadowColor = '#ff2a1a'; c.shadowBlur = 18; c.fillStyle = '#ff4a30';
    c.beginPath(); c.arc(x, y + s * 0.3, s * 0.5, 0, Math.PI * 2); c.fill(); c.restore();
  }
  c.restore();

  // Ash and flash.
  c.fillStyle = 'rgba(255,190,150,0.5)';
  for (const a of ASH) {
    const y = ((a.y + t * a.v) % 1) * h, x = (a.x + Math.sin(t * 0.5 + a.y * 10) * 0.01) * w;
    c.fillRect(x, y, a.s, a.s);
  }
  if (flash > 0) { c.fillStyle = `rgba(255,140,80,${flash * 0.18})`; c.fillRect(0, 0, w, h); }
  vignette(c, w, h);
};

/* ================================================================ shot 2: the fortress falls */

const R2 = rng(41);
const SWARM = Array.from({ length: 220 }, () => ({ a: R2() * Math.PI, r: 1.15 + R2() * 0.7, v: (R2() - 0.5) * 0.4, p: R2() * 10 }));
const HITS = Array.from({ length: 22 }, (_, i) => ({ t: 0.5 + i * 0.32 + R2() * 0.2, a: 0.25 + R2() * (Math.PI - 0.5) }));
const CRACKS = HITS.filter((_, i) => i % 2 === 0).map((hh) => {
  const pts: [number, number][] = [[Math.cos(hh.a), Math.sin(hh.a)]];
  let [x, y] = pts[0], dir = hh.a + Math.PI + (R2() - 0.5);
  for (let i = 0; i < 9; i++) { dir += (R2() - 0.5) * 1.1; x += Math.cos(dir) * 0.09; y += Math.sin(dir) * 0.09; pts.push([x, y]); }
  return { t: hh.t, pts };
});

const drawFortress: Draw = (c, t, k, w, h) => {
  const shatter = smooth(0.86, 0.9, k);
  const shake = (0.002 + k * 0.01 + shatter * 0.02) * h;
  c.save();
  c.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#040208'); g.addColorStop(0.7, '#1d0a12'); g.addColorStop(1, '#080304');
  c.fillStyle = g; c.fillRect(-50, -50, w + 100, h + 100);

  const cx = w / 2, cy = h * 0.82, rx = Math.min(w * 0.36, h * 0.62), ry = h * 0.5;
  const P = (a: number, r = 1): [number, number] => [cx + Math.cos(a) * rx * r, cy - Math.sin(a) * ry * r];

  // City under the dome.
  c.fillStyle = '#0c1418';
  const R = rng(7);
  for (let x = cx - rx * 0.85; x < cx + rx * 0.85; x += rx * 0.06) {
    const bh = (0.08 + R() * 0.22) * ry * (1 - Math.abs(x - cx) / rx);
    c.fillRect(x, cy - bh, rx * 0.05, bh);
    c.fillStyle = `rgba(120,220,255,${0.3 + 0.3 * R()})`; c.fillRect(x + 3, cy - bh * 0.7, 2, 3); c.fillStyle = '#0c1418';
  }
  c.fillStyle = '#050304'; c.fillRect(-50, cy, w + 100, h);

  // Shield dome.
  const domeA = (1 - shatter) * (k > 0.7 ? (Math.random() < 0.3 + k * 0.3 ? 0.35 : 1) : 1);
  if (domeA > 0.01) {
    c.save(); c.globalCompositeOperation = 'lighter';
    const dg = c.createRadialGradient(cx, cy, ry * 0.2, cx, cy, ry * 1.05);
    dg.addColorStop(0, 'rgba(95,243,255,0)'); dg.addColorStop(0.85, `rgba(95,243,255,${0.1 * domeA})`); dg.addColorStop(1, `rgba(95,243,255,${0.3 * domeA})`);
    c.fillStyle = dg;
    c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, Math.PI, 0); c.fill();
    c.strokeStyle = `rgba(150,250,255,${0.25 * domeA})`; c.lineWidth = 1;
    for (let i = 1; i < 5; i++) { c.beginPath(); c.ellipse(cx, cy, rx * (i / 5), ry, 0, Math.PI, 0); c.stroke(); }
    for (let i = 1; i < 4; i++) { c.beginPath(); c.ellipse(cx, cy - ry * (i / 4), rx * Math.sqrt(1 - (i / 4) ** 2), ry * 0.05, 0, 0, Math.PI * 2); c.stroke(); }
    c.strokeStyle = `rgba(160,250,255,${0.9 * domeA})`; c.lineWidth = 2.5; c.shadowColor = '#5ff3ff'; c.shadowBlur = 20;
    c.beginPath(); c.ellipse(cx, cy, rx, ry, 0, Math.PI, 0); c.stroke();

    // Impacts and spreading cracks.
    for (const hh of HITS) {
      const d = t - hh.t; if (d < 0 || d > 0.8) continue;
      const [x, y] = P(hh.a), a = 1 - d / 0.8;
      c.strokeStyle = `rgba(255,255,255,${a * domeA})`; c.lineWidth = 3 * a;
      c.beginPath(); c.arc(x, y, 6 + d * 80, 0, Math.PI * 2); c.stroke();
    }
    c.strokeStyle = `rgba(230,255,255,${0.85 * domeA})`; c.lineWidth = 1.5;
    for (const cr of CRACKS) {
      const n = Math.floor(clamp((t - cr.t) / 2.5) * cr.pts.length);
      if (n < 2) continue;
      c.beginPath();
      cr.pts.slice(0, n).forEach(([x, y], i) => { const px = cx + x * rx, py = cy - y * ry; i ? c.lineTo(px, py) : c.moveTo(px, py); });
      c.stroke();
    }
    c.restore();
  }

  // The swarm.
  c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = '#ff3a26';
  for (const s of SWARM) {
    const pull = 1 - k * 0.15 - shatter * 0.5;
    const a = s.a + Math.sin(t * s.v + s.p) * 0.3;
    const r = Math.max(0.3, s.r * pull + Math.sin(t * 2 + s.p) * 0.05);
    const [x, y] = P(a, r);
    c.fillRect(x, y, 2.2, 2.2);
  }
  c.restore();

  if (shatter > 0) { c.fillStyle = `rgba(220,255,255,${(1 - smooth(0.9, 1, k)) * shatter * 0.9})`; c.fillRect(-50, -50, w + 100, h + 100); }
  c.restore();
  vignette(c, w, h);
};

/* ================================================================ shot 3: the time gate */

const drawLab: Draw = (c, t, k, w, h) => {
  const e = smooth(0.05, 0.95, k);
  c.fillStyle = '#03060a'; c.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h * 0.5, R = h * 0.3, floor = cy + R * 1.05;

  // Floor grid.
  c.strokeStyle = 'rgba(95,243,255,0.12)'; c.lineWidth = 1;
  for (let i = -14; i <= 14; i++) { c.beginPath(); c.moveTo(cx + i * 12, floor); c.lineTo(cx + i * w * 0.12, h); c.stroke(); }
  for (let i = 0; i < 10; i++) { const y = floor + (h - floor) * (1.35 ** i - 1) / (1.35 ** 9 - 1); c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }

  // Consoles.
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x = cx + side * (R * 1.6 + i * R * 0.45) - R * 0.15, top = floor - R * (1.1 - i * 0.12);
    c.fillStyle = '#0a1218'; c.fillRect(x, top, R * 0.3, floor - top + i * 20);
    for (let j = 0; j < 5; j++) {
      const on = Math.sin(t * (2 + j) + i * 3 + side) > 0.2;
      c.fillStyle = on ? (j % 2 ? '#5ff3ff' : '#e0b04a') : '#13212a';
      c.fillRect(x + 8 + j * R * 0.045, top + 14, R * 0.03, 4);
    }
  }

  // Gate interior and floor spill.
  c.save(); c.globalCompositeOperation = 'lighter';
  const ig = c.createRadialGradient(cx, cy, 0, cx, cy, R);
  ig.addColorStop(0, `rgba(255,255,255,${0.15 + e * 0.85})`); ig.addColorStop(0.5, `rgba(95,243,255,${0.1 + e * 0.5})`); ig.addColorStop(1, `rgba(30,90,140,${0.05 + e * 0.2})`);
  c.fillStyle = ig; c.beginPath(); c.arc(cx, cy, R * 0.92, 0, Math.PI * 2); c.fill();
  const fg = c.createRadialGradient(cx, floor, 0, cx, floor, R * 2.4);
  fg.addColorStop(0, `rgba(95,243,255,${0.08 + e * 0.35})`); fg.addColorStop(1, 'rgba(95,243,255,0)');
  c.fillStyle = fg; c.fillRect(0, 0, w, h);
  c.restore();

  // Gate ring and spinning energy arcs.
  c.strokeStyle = '#1a2730'; c.lineWidth = R * 0.12;
  c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.stroke();
  c.save(); c.lineCap = 'round'; c.shadowColor = '#5ff3ff'; c.shadowBlur = 22;
  for (let i = 0; i < 4; i++) {
    const spin = (0.6 + e * 6) * (i % 2 ? 1 : -1) * (1 + i * 0.3);
    const a0 = t * spin + i * 1.7;
    c.strokeStyle = i === 3 ? '#e0b04a' : '#9ff8ff'; c.lineWidth = 3;
    c.beginPath(); c.arc(cx, cy, R * (1 - 0.02 - i * 0.035), a0, a0 + 0.8 + e * 1.6); c.stroke();
  }
  c.restore();
  c.fillStyle = '#1a2730'; c.fillRect(cx - R * 0.35, floor - 6, R * 0.7, 10);

  // The traveler walks into the light.
  const walk = smooth(1.2, 7.2, t);
  const px = w * 0.1 + (cx - w * 0.1) * walk, moving = walk > 0 && walk < 1;
  figure(c, px, floor, R * 1.05, moving ? t * 5.5 : 0, moving, e * walk);

  // Burn to white.
  const white = smooth(0.84, 1, k);
  if (white > 0) { c.fillStyle = `rgba(235,255,255,${white})`; c.fillRect(0, 0, w, h); }
  vignette(c, w, h, 1 - white);
};

let figCanvas: HTMLCanvasElement | null = null;

/**
 * The traveler: hooded long coat, pack, jointed limbs. Drawn to an offscreen
 * layer first so the gate's backlight halos the whole outline, not each part.
 */
function figure(c: CanvasRenderingContext2D, x: number, ground: number, H: number, ph: number, moving: boolean, glow: number): void {
  figCanvas ??= document.createElement('canvas');
  if (figCanvas.width !== c.canvas.width || figCanvas.height !== c.canvas.height) {
    figCanvas.width = c.canvas.width; figCanvas.height = c.canvas.height;
  }
  const f = figCanvas.getContext('2d')!;
  f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, figCanvas.width, figCanvas.height);
  f.setTransform(c.getTransform());

  const sw = moving ? Math.sin(ph) * 0.42 : 0;
  const bob = moving ? Math.abs(Math.cos(ph)) * H * 0.014 : 0;
  const hip = ground - H * 0.49 - bob, sh = ground - H * 0.8 - bob;
  const thigh = H * 0.25, shin = H * 0.25, upper = H * 0.17, fore = H * 0.16;
  const FRONT = '#020406', BACK = '#0a1117';
  f.lineCap = f.lineJoin = 'round';

  const limb = (pts: [number, number][], width: number, col: string) => {
    f.strokeStyle = col; f.lineWidth = width;
    f.beginPath(); pts.forEach(([px, py], i) => (i ? f.lineTo(px, py) : f.moveTo(px, py))); f.stroke();
  };
  const leg = (s: number, col: string) => {
    const th = sw * s;
    const bend = moving ? 0.7 * clamp(Math.sin(ph * s + (s > 0 ? 0.6 : 3.7))) : 0.05;
    const kx = x + Math.sin(th) * thigh, ky = hip + Math.cos(th) * thigh;
    const fx = kx + Math.sin(th - bend) * shin, fy = ky + Math.cos(th - bend) * shin;
    limb([[x, hip], [kx, ky], [fx, fy]], H * 0.07, col);
    f.fillStyle = col; f.beginPath(); f.ellipse(fx + H * 0.03, fy + H * 0.005, H * 0.05, H * 0.022, 0, 0, Math.PI * 2); f.fill();
  };
  const arm = (s: number, col: string, device: boolean) => {
    const a = -sw * s * 0.85;
    const ex = x + Math.sin(a) * upper, ey = sh + H * 0.03 + Math.cos(a) * upper;
    const hx = ex + Math.sin(a + 0.45) * fore, hy = ey + Math.cos(a + 0.45) * fore;
    limb([[x, sh + H * 0.03], [ex, ey], [hx, hy]], H * 0.055, col);
    f.fillStyle = col; f.beginPath(); f.arc(hx, hy, H * 0.026, 0, Math.PI * 2); f.fill();
    if (device) {
      f.save(); f.fillStyle = '#7ff6ff'; f.shadowColor = '#5ff3ff'; f.shadowBlur = H * 0.06;
      f.fillRect(ex + (hx - ex) * 0.72 - H * 0.012, ey + (hy - ey) * 0.72 - H * 0.008, H * 0.024, H * 0.016);
      f.restore();
    }
  };

  arm(-1, BACK, false);
  leg(-1, BACK);
  // Pack.
  f.fillStyle = FRONT; f.beginPath(); f.roundRect(x - H * 0.14, sh + H * 0.01, H * 0.08, H * 0.22, H * 0.02); f.fill();
  leg(1, FRONT);
  // Long coat, hem trailing the stride.
  const sway = sw * H * 0.04;
  f.fillStyle = FRONT; f.beginPath();
  f.moveTo(x - H * 0.075, sh);
  f.quadraticCurveTo(x - H * 0.095, hip, x - H * 0.13 - sway, ground - H * 0.21);
  f.lineTo(x + H * 0.02, ground - H * 0.19);
  f.lineTo(x + H * 0.1 - sway * 0.5, ground - H * 0.23);
  f.quadraticCurveTo(x + H * 0.075, hip, x + H * 0.07, sh);
  f.quadraticCurveTo(x, sh - H * 0.03, x - H * 0.075, sh);
  f.fill();
  // Hooded head.
  f.beginPath(); f.ellipse(x + H * 0.005, sh - H * 0.075, H * 0.066, H * 0.078, -0.15, 0, Math.PI * 2); f.fill();
  arm(1, FRONT, true);

  c.save();
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.shadowColor = `rgba(140,245,255,${0.35 + glow * 0.65})`; c.shadowBlur = (6 + glow * 30) * (c.canvas.width / innerWidth);
  c.drawImage(figCanvas, 0, 0);
  c.restore();
}

/* ================================================================ shot 4: the jump */

const R4 = rng(800000);
const STREAKS = Array.from({ length: 360 }, () => ({ a: R4() * Math.PI * 2, z: R4(), s: 0.5 + R4() }));

const drawJump: Draw = (c, t, k, w, h) => {
  const cx = w / 2, cy = h / 2, speed = 0.25 + k * k * 2.2;
  c.fillStyle = 'rgba(2,3,8,0.35)'; c.fillRect(0, 0, w, h); // motion trails
  c.save(); c.globalCompositeOperation = 'lighter';
  const hue = 190 - 150 * smooth(0.3, 0.9, k);
  for (const s of STREAKS) {
    const z = 1 - ((s.z + t * speed * 0.35) % 1);
    const r0 = (0.02 / Math.max(z, 0.02)) * Math.max(w, h) * 0.5, r1 = r0 * (1.08 + k * 0.5);
    const a = clamp(1 - z) * 0.9;
    c.strokeStyle = `hsla(${hue + s.s * 20},90%,${60 + s.s * 15}%,${a})`; c.lineWidth = s.s * (1 + k * 2);
    c.beginPath(); c.moveTo(cx + Math.cos(s.a) * r0, cy + Math.sin(s.a) * r0); c.lineTo(cx + Math.cos(s.a) * r1, cy + Math.sin(s.a) * r1); c.stroke();
  }
  const core = c.createRadialGradient(cx, cy, 0, cx, cy, h * 0.25);
  core.addColorStop(0, `hsla(${hue},100%,85%,${0.3 + k * 0.5})`); core.addColorStop(1, 'hsla(0,0%,0%,0)');
  c.fillStyle = core; c.fillRect(0, 0, w, h);
  c.restore();

  // Year counter rolling back to the Paleolithic.
  const p = smooth(0.08, 0.86, k) ** 3;
  const y = Math.round(2879 - 802878 * p);
  const txt = y >= 1 ? `${y} CE` : `${(1 - y).toLocaleString('en-US')} BCE`;
  c.save(); c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `400 ${Math.round(h * 0.085)}px 'Iowan Old Style', Palatino, Georgia, serif`;
  c.shadowColor = `hsl(${hue},100%,60%)`; c.shadowBlur = 25; c.fillStyle = '#fff';
  c.fillText(txt, cx, cy);
  c.restore();

  const white = smooth(0.88, 1, k);
  if (white > 0) { c.fillStyle = `rgba(255,250,235,${white})`; c.fillRect(0, 0, w, h); }
  if (t < 0.6) { c.fillStyle = `rgba(235,255,255,${1 - t / 0.6})`; c.fillRect(0, 0, w, h); }
};

/* ================================================================ shot 5: arrival (3D world shows through) */

const drawArrival: Draw = (c, _t, k, w, h) => {
  c.clearRect(0, 0, w, h);
  const a = 1 - smooth(0, 0.55, k);
  c.fillStyle = `rgba(255,250,235,${a})`; c.fillRect(0, 0, w, h);
  vignette(c, w, h, 0.6);
};

/* ================================================================ shared fx */

function vignette(c: CanvasRenderingContext2D, w: number, h: number, s = 1): void {
  if (s <= 0) return;
  const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${0.75 * s})`);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}

function scanlines(c: CanvasRenderingContext2D, w: number, h: number, a: number): void {
  c.fillStyle = `rgba(0,0,0,${a})`;
  for (let y = 0; y < h; y += 3) c.fillRect(0, y, w, 1);
}

/* ================================================================ the reel */

const SHOTS: Shot[] = [
  { dur: 5, draw: drawYear, lines: [[1.6, 4.8, 'Humanity is losing.']],
    sound: (s) => s.tone(0.3, 4.5, 880, 860, 0.03, 'triangle') },
  { dur: 11, draw: drawCity,
    lines: [[0.6, 5.3, 'The war against the machines has raged for decades.'], [5.7, 10.7, 'Their intelligence grows faster than ours ever could.']],
    sound: (s) => BOOMS.forEach((b) => s.boom(b.t, b.s)) },
  { dur: 9, draw: drawFortress,
    lines: [[0.4, 4.3, 'Every city still standing is a fortress.'], [4.7, 7.6, 'And the fortresses are falling.']],
    sound: (s) => { HITS.forEach((hh) => s.boom(hh.t, 0.3)); s.boom(9 * 0.87, 1.6); } },
  { dur: 11, draw: drawLab,
    lines: [
      [0.6, 5.4, 'One chance remains: send a single person back to the dawn of humanity, armed with the whole of history.'],
      [5.8, 9.6, 'Raise humanity faster. Prevent its disasters. Be ready when <b>2879</b> comes.'],
    ],
    sound: (s) => { s.tone(0, 11, 70, 280, 0.09, 'sawtooth'); s.tone(4, 7, 440, 1320, 0.025); } },
  { dur: 7.5, draw: drawJump, lines: [[1.2, 6.4, 'You are that person.']],
    sound: (s) => { s.tone(0, 7.5, 60, 900, 0.08, 'sawtooth'); s.hiss(0, 7.4, 0.25); s.boom(7.3, 1.2); } },
  { dur: 6, draw: drawArrival,
    lines: [[0.8, 5.6, '<span class="cs-kicker">c. 800,000 BCE</span>The machine can only send you back. You will not age, and you will live through every year until 2879.']],
    sound: (s) => [220, 277.2, 329.6].forEach((f, i) => s.tone(i * 0.25, 5.5, f, f, 0.035)) },
];

export function playIntro(onDone: () => void): void {
  const root = document.createElement('div');
  root.id = 'cutscene';
  root.innerHTML = `<canvas></canvas><div class="cs-bars"></div><p class="cs-line"></p>
    <button class="cs-skip">Skip <kbd>Esc</kbd></button><div class="cs-hint"><kbd>Space</kbd> next</div>`;
  document.body.appendChild(root);
  const canvas = root.querySelector('canvas')!, ctx = canvas.getContext('2d')!;
  const line = root.querySelector<HTMLParagraphElement>('.cs-line')!;

  let w = 0, h = 0;
  const resize = () => {
    const dpr = Math.min(devicePixelRatio, 2);
    w = innerWidth; h = innerHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize(); addEventListener('resize', resize);

  let score: Score | null = null;
  try { score = new Score(); } catch { /* no audio, still fine */ }

  let shot = -1, t = 0, last = performance.now(), done = false, shownLine = '';
  const enter = (i: number) => {
    shot = i; t = 0;
    if (shot >= SHOTS.length) return finish();
    if (score) { score.newBus(); SHOTS[shot].sound?.(score); }
  };
  const finish = () => {
    if (done) return; done = true;
    score?.stop();
    removeEventListener('resize', resize); removeEventListener('keydown', onKey);
    root.classList.add('out');
    setTimeout(() => root.remove(), 700);
    onDone();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') finish();
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); enter(shot + 1); }
  };
  addEventListener('keydown', onKey);
  root.querySelector<HTMLButtonElement>('.cs-skip')!.onclick = (e) => { e.stopPropagation(); finish(); };
  root.onclick = () => enter(shot + 1);

  const frame = (now: number) => {
    if (done) return;
    t += Math.min((now - last) / 1000, 0.1); last = now;
    const s = SHOTS[shot];
    if (t >= s.dur) { enter(shot + 1); if (done) return; }
    const cur = SHOTS[shot];
    ctx.save(); cur.draw(ctx, t, t / cur.dur, w, h); ctx.restore();

    const l = cur.lines.find(([a, b]) => t >= a && t <= b);
    const html = l ? l[2] : '';
    if (html !== shownLine) { if (html) line.innerHTML = html; shownLine = html; }
    line.style.opacity = l ? String(clamp(Math.min((t - l[0]) / 0.6, (l[1] - t) / 0.6))) : '0';
    root.classList.toggle('see-through', shot === SHOTS.length - 1);
    requestAnimationFrame(frame);
  };
  enter(0);
  requestAnimationFrame(frame);
}
