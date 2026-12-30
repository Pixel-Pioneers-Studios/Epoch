/**
 * The game's ears: plays the sounds made in synth.ts, placed in the world, and decides what the valley sounds like
 * from moment to moment. The game calls `play` for things that happen (a blow, a fire catching); `update` watches the
 * rest by itself every frame (feet, animals, wind, night, music), so most features need no sound code of their own.
 *
 *   voices -> inside/outside -> sounds bus -> \
 *   wind, crickets, water, fire ------------->  master -> limiter -> speakers
 *   flute, drums, drone ------> music bus --> /
 *
 * Browsers allow no sound before the first click or key, so the audio context is made then. Until then (and in the
 * playtester) `play` only reports what would have been heard.
 */
import * as THREE from 'three';
import type { Act } from './models';
import { LAKE, smoothstep } from './noise';
import { RATE, SOUND_NAMES, SoundName, caveEcho, isLoop, render } from './synth';
import { settings, onSettings } from './settings';
import { form, barSec, type Theme, type Form } from './score';
const isSov = (t: Theme): boolean => t.startsWith('sovereign');

export type Surface = 'grass' | 'dirt' | 'stone' | 'snow' | 'water';

/** Anyone on feet: where they are and how far through their stride (the same clock their legs are animated by). */
interface Walker { pos: THREE.Vector3; walkT: number; run: boolean; moving: boolean }
export interface SoundCtx {
  mode: 'title' | 'play' | 'skip' | 'end';
  /** Which land: Epoch I has its own score (score.ts); the others still play the old wandering flute. */
  epoch: number;
  /** 0..1 through the time skip. */
  skip: number;
  paused: boolean;
  /** The intro is on screen: it has its own sound. */
  intro: boolean;
  cam: THREE.Camera;
  you: Walker & { crouching: boolean; grounded: boolean; dead: boolean; hp: number; tired: number; act: Act | null; actT: number; strike: number };
  /** Where you are: outdoors, or in one of the interiors. */
  inside: 'cave' | 'hut' | null;
  people: (Walker & { act: Act | null; key: object })[];
  deer: (Walker & { flee: boolean; key: object })[];
  beasts: (Walker & { kind: 'wolf' | 'cat'; state: string; afterYou: boolean; key: object })[];
  fire: { pos: THREE.Vector3; size: number } | null;
  surface: (p: THREE.Vector3) => Surface;
  /** 0 noon .. 1 night. */
  dark: number;
  /** 0 .. 1, the ice ages. */
  cold: number;
  /** 0..1: how hard it is raining on you. */
  rain: number;
  /** Someone means you harm (a rival, a raid), beyond the beasts. */
  threat: boolean;
  /** Alone in the first land, nobody met yet: no tune, only wind and birds. The flute comes in with the first people. */
  hush: boolean;
  /**
   * Sovereign's music: `cue` 'hint' while he is about (seen, or his work found), 'chase' while he hunts you; `met` counts the
   * times he has spoken to you or spared you, and each new one plays his whole theme once.
   */
  sovereign?: { cue: 'hint' | 'chase' | null; met: number };
  /** His sign has been seen in Epoch I: the camp tune sometimes bends toward his motif. */
  omen?: boolean;
  /** No bird sings here (around Sovereign). */
  quiet?: { at: THREE.Vector3; r: number } | null;
  /** Out of doors in the White City: where the ships lie, who is about near you, and how sick the city is (0..1). */
  city?: { harbour: THREE.Vector3; crowd: THREE.Vector3[]; sick: number } | null;
}

interface PlayOpts {
  at?: THREE.Vector3;
  vol?: number;
  /** Playback speed: below 1 is lower and slower. */
  rate?: number;
  /** Seconds from now. */
  delay?: number;
  /** Distance at which it starts to fade: bigger carries further. */
  carry?: number;
  bus?: 'sfx' | 'music';
  /** Comes from outside wherever you are: muffled while you are in the cave or a hut. */
  outdoors?: boolean;
}

/** When each action's blow lands, matched to its animation (the `chop` calls in models.ts): beats per second, phase. */
const WORK: Partial<Record<Act, { hz: number; at: number; sound: SoundName; vol: number }>> = {
  strike: { hz: 1.6, at: 0.67, sound: 'knock', vol: 0.6 },
  flint: { hz: 2.4, at: 0.7, sound: 'flint', vol: 0.8 },
  knap: { hz: 2.8, at: 0.62, sound: 'flint', vol: 0.7 },
  hammer: { hz: 1.5, at: 0.67, sound: 'flint', vol: 0.7 },
  build: { hz: 1.4, at: 0.6, sound: 'knock', vol: 0.6 },
  dig: { hz: 1.1, at: 0.78, sound: 'dig', vol: 0.8 },
  sow: { hz: 0.9, at: 0.4, sound: 'gather', vol: 0.3 },
  reap: { hz: 1.3, at: 0.65, sound: 'gather', vol: 0.6 },
  gather: { hz: 1.1, at: 0.15, sound: 'gather', vol: 0.8 },
  pull: { hz: 1.1, at: 0.15, sound: 'gather', vol: 0.8 },
  carve: { hz: 1.4, at: 0.3, sound: 'cut', vol: 0.4 },
  scrape: { hz: 1.2, at: 0.3, sound: 'cut', vol: 0.45 },
  grind: { hz: 1.1, at: 0.3, sound: 'dig', vol: 0.35 },
};
const STEP: Record<Surface, SoundName> = { grass: 'stepGrass', dirt: 'stepDirt', stone: 'stepStone', snow: 'stepSnow', water: 'stepWater' };
const VOICES = 36, HEAR = 95;
/** Overall level into the limiter: a quiet day sits around -27 dB, and a fight has room above it. */
const LOUD = 1.6;
/** A minor pentatonic in semitones from the flute's A, and the phrases it wanders through (indices; null is a breath). */
const SCALE = [-12, -9, -7, -5, -2, 0, 3, 5, 7, 10, 12];
const PHRASES: (number | null)[][] = [
  [5, 6, 5, null, 3, 4, 2], [7, 6, 5, 3, null, 4, 5], [2, 3, 5, null, 6, 5], [8, 7, 5, null, 6, 5, 3, 2], [5, null, 7, 6, null, 5, 3],
];
/** For the plague: the same scale at the bottom of a double pipe, falling, and never quite coming home. */
const LOW: (number | null)[][] = [[5, 4, 3, null, 3, 2], [3, null, 4, 3, 1, null, 2], [6, 5, null, 3, 4, 2, null, 1], [2, 3, 2, null, 1]];
const rand = (a: number, b: number) => a + Math.random() * (b - a);

export class Sound {
  /** Told of every sound as it starts, whether or not anything can be heard (the playtester listens here). */
  onPlay: ((name: SoundName, vol: number) => void) | null = null;
  /** The playtester steps far faster than real time: report sounds, but make none. */
  mute = false;

  private ctx: AudioContext | null = null;
  private bufs = new Map<SoundName, AudioBuffer[]>();
  private last = new Map<SoundName, number>();
  private master!: GainNode;
  private out!: { sfx: GainNode; music: GainNode };
  /** Sounds from outdoors pass through here: shut down to a murmur while you are inside. */
  private door!: BiquadFilterNode;
  private echo!: GainNode;
  private loops = new Map<SoundName, { gain: GainNode; pan: PannerNode | null; now: number }>();
  private voices = 0;

  private inside: SoundCtx['inside'] = null;
  private feet = new WeakMap<object, { n: number; run: boolean }>();
  private works = new WeakMap<object, { act: Act | null; t: number; n: number }>();
  private beasts = new WeakMap<object, { state: string; cd: number }>();
  private fled = new WeakSet<object>();
  private you = { grounded: true, strike: 0, breath: 0, heart: 0, actN: -1, act: null as Act | null };
  private next = { howl: 8, bird: 2, drip: 1, caw: 14, tune: 6, gull: 4, creak: 3 };
  private danger = 0;
  private beat = { at: 0, n: 0 };
  private level = -1;
  private tick = 0;

  constructor() {
    const wake = () => this.wake();
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
    // A hidden tab stops drawing but would go on humming.
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.ctx?.suspend(); else void this.ctx?.resume(); });
    onSettings(() => this.applyVolume());
  }

  /** Make every sound, a few at a time so the loading bar keeps moving. `done` is told how far along it is, 0..1. */
  async prepare(done: (f: number) => void): Promise<void> {
    let since = performance.now();
    for (let i = 0; i < SOUND_NAMES.length; i++) {
      const n = SOUND_NAMES[i];
      this.bufs.set(n, render(n).map((x) => {
        const b = new AudioBuffer({ length: x.length, sampleRate: RATE });
        b.getChannelData(0).set(x);
        return b;
      }));
      if (performance.now() - since < 30) continue;
      done((i + 1) / SOUND_NAMES.length);
      await new Promise((r) => setTimeout(r));
      since = performance.now();
    }
    done(1);
  }

  /* ------------------------------------------------------------ the machinery */

  private wake(): void {
    if (this.mute) return;
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume(); return; }
    if (!this.bufs.size) return;
    let c: AudioContext;
    try { c = new AudioContext(); } catch { return; } // no sound card: the game plays on in silence
    this.ctx = c;
    void c.resume();
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -14; limit.ratio.value = 6; limit.attack.value = 0.004; limit.release.value = 0.2;
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(limit).connect(c.destination);
    this.out = { sfx: c.createGain(), music: c.createGain() };
    this.out.sfx.connect(this.master);
    this.out.music.connect(this.master);
    this.door = c.createBiquadFilter();
    this.door.type = 'lowpass'; this.door.frequency.value = 18000;
    this.door.connect(this.out.sfx);
    const cave = c.createConvolver(), echoes = caveEcho(), k = RATE / c.sampleRate;
    // Other sounds are resampled as they play, but an echo has to be at the speakers' own rate already.
    const ir = c.createBuffer(2, Math.floor((echoes[0].length - 1) / k), c.sampleRate);
    echoes.forEach((x, ch) => { const d = ir.getChannelData(ch); for (let i = 0; i < d.length; i++) { const p = i * k, j = Math.floor(p); d[i] = x[j] + (x[j + 1] - x[j]) * (p - j); } });
    cave.buffer = ir;
    this.echo = c.createGain();
    this.echo.gain.value = 0;
    this.echo.connect(cave).connect(this.out.sfx);
    for (const n of SOUND_NAMES) {
      if (!isLoop(n)) continue;
      const src = c.createBufferSource(), gain = c.createGain();
      src.buffer = this.bufs.get(n)![0]; src.loop = true;
      gain.gain.value = 0;
      const pan = n === 'fire' || n === 'water' || n === 'murmur' ? this.panner(n === 'fire' ? 3.2 : 9) : null;
      src.connect(gain);
      if (pan) gain.connect(pan).connect(n === 'fire' ? this.out.sfx : this.door);
      else gain.connect(n === 'drone' ? this.out.music : this.door);
      src.start(0, Math.random() * src.buffer!.duration);
      this.loops.set(n, { gain, pan, now: 0 });
    }
    this.level = -1;
    this.applyVolume();
  }

  private panner(carry: number): PannerNode {
    const p = this.ctx!.createPanner();
    p.panningModel = 'equalpower'; p.distanceModel = 'inverse'; p.refDistance = carry; p.rolloffFactor = 1.3;
    return p;
  }

  private applyVolume(): void {
    if (!this.ctx) return;
    // Squared, so the middle of the slider sounds like half as loud.
    this.out.sfx.gain.setTargetAtTime(settings.sounds ** 2, this.ctx.currentTime, 0.05);
    this.out.music.gain.setTargetAtTime(settings.music ** 2, this.ctx.currentTime, 0.05);
    this.level = -1;
  }

  /** Can anything actually be heard right now? */
  get live(): boolean { return !this.mute && this.ctx?.state === 'running'; }

  play(name: SoundName, o: PlayOpts = {}): void {
    const vol = o.vol ?? 1, carry = o.carry ?? 5;
    if (o.at && o.at.distanceTo(this.ear) > HEAR * Math.max(1, carry / 12)) return;
    this.onPlay?.(name, vol);
    if (!this.live) return;
    if (this.voices >= VOICES && vol < 0.8) return; // a crowd: let the small sounds go
    const c = this.ctx!, all = this.bufs.get(name)!;
    let k = Math.floor(Math.random() * all.length);
    if (all.length > 1 && k === this.last.get(name)) k = (k + 1) % all.length; // never the same take twice running
    this.last.set(name, k);
    const src = c.createBufferSource(), g = c.createGain();
    src.buffer = all[k];
    src.playbackRate.value = (o.rate ?? 1) * (o.bus === 'music' ? 1 : rand(0.95, 1.05));
    g.gain.value = vol;
    src.connect(g);
    let end: AudioNode = g;
    if (o.at) {
      const p = this.panner(carry);
      p.positionX.value = o.at.x; p.positionY.value = o.at.y + 1; p.positionZ.value = o.at.z;
      g.connect(p);
      end = p;
    }
    if (o.bus === 'music') end.connect(this.out.music);
    else {
      const near = !o.outdoors;
      end.connect(near ? this.out.sfx : this.door);
      if (this.inside === 'cave' && near) end.connect(this.echo);
    }
    this.voices++;
    src.onended = () => { this.voices--; end.disconnect(); };
    src.start(c.currentTime + (o.delay ?? 0));
  }

  private ear = new THREE.Vector3();

  private loop(name: SoundName, vol: number, at?: THREE.Vector3): void {
    const l = this.loops.get(name);
    if (!l) return;
    if (Math.abs(l.now - vol) > 0.004) { l.now = vol; l.gain.gain.setTargetAtTime(vol, this.ctx!.currentTime, 0.5); }
    if (at && l.pan) { l.pan.positionX.value = at.x; l.pan.positionY.value = at.y + 0.5; l.pan.positionZ.value = at.z; }
  }

  /* ------------------------------------------------------------ every frame */

  update(dt: number, x: SoundCtx): void {
    x.cam.getWorldPosition(this.ear);
    if (this.live) {
      const c = this.ctx!, L = c.listener, e = x.cam.matrixWorld.elements;
      if (L.positionX) {
        L.positionX.value = this.ear.x; L.positionY.value = this.ear.y; L.positionZ.value = this.ear.z;
        L.forwardX.value = -e[8]; L.forwardY.value = -e[9]; L.forwardZ.value = -e[10];
        L.upX.value = e[4]; L.upY.value = e[5]; L.upZ.value = e[6];
      } else { // Firefox
        L.setPosition(this.ear.x, this.ear.y, this.ear.z);
        L.setOrientation(-e[8], -e[9], -e[10], e[4], e[5], e[6]);
      }
      const want = LOUD * (x.intro ? 0 : x.paused ? 0.2 : 1) * settings.volume ** 2;
      if (want !== this.level) { this.level = want; this.master.gain.setTargetAtTime(want, c.currentTime, x.intro ? 0.1 : 0.35); }
      if (x.inside !== this.inside) {
        this.door.frequency.setTargetAtTime(x.inside ? 420 : 18000, c.currentTime, 0.15);
        this.echo.gain.setTargetAtTime(x.inside === 'cave' ? 0.5 : 0, c.currentTime, 0.2);
      }
    }
    this.inside = x.inside;
    if (x.intro || x.paused) return;
    if (x.mode === 'play') {
      this.player(dt, x);
      this.others(dt, x);
    }
    this.valley(dt, x);
    this.music(dt, x);
  }

  /** Did a foot come down since last frame? A walking foot lands as the legs are furthest apart; a running one at its contact phase. */
  private stepped(key: object, w: Walker): boolean {
    const n = w.run ? Math.floor((w.walkT / (Math.PI * 2) + 0.1) * 2) : Math.floor(w.walkT / Math.PI - 0.5);
    const was = this.feet.get(key);
    this.feet.set(key, { n, run: w.run });
    return w.moving && !!was && was.run === w.run && n !== was.n;
  }

  private player(dt: number, x: SoundCtx): void {
    const y = x.you, s = this.you, ground = x.inside ? (x.inside === 'cave' ? 'stone' : 'dirt') : x.surface(y.pos);
    const step = STEP[ground];
    if (this.stepped(s, y) && y.grounded && !y.dead) this.play(step, { vol: (y.run ? 0.6 : 0.36) * (y.crouching ? 0.3 : 1), rate: y.run ? 0.94 : 1 });
    if (y.grounded !== s.grounded) {
      if (y.grounded) { this.play('land', { vol: 0.5 }); this.play(step, { vol: 0.6 }); } else this.play('cloth', { vol: 0.25, rate: 1.3 });
      s.grounded = y.grounded;
    }
    if (y.strike > s.strike) this.play('whoosh', { vol: 0.6, delay: 0.1 });
    s.strike = y.strike;
    if (y.act !== s.act || y.actT === 0) { s.act = y.act; s.actN = -1; }
    const w = y.act && y.actT > 0 ? WORK[y.act] : undefined;
    if (w) {
      const n = Math.floor(y.actT * w.hz - w.at);
      if (n > s.actN) { s.actN = n; this.play(w.sound, { vol: w.vol }); }
    }
    // Out of breath, or badly hurt: you hear your own body.
    if (y.tired > 0.35 && !y.dead) { if ((s.breath -= dt) <= 0) { s.breath = 1.5 - 0.5 * y.tired; this.play('breath', { vol: 0.5 * y.tired, rate: 1.05 }); } } else s.breath = 0;
    if (y.hp < 35 && !y.dead) { if ((s.heart -= dt) <= 0) { s.heart = 0.65 + y.hp * 0.012; this.play('heart', { vol: 0.75 - y.hp * 0.01 }); } } else s.heart = 0;
  }

  private others(dt: number, x: SoundCtx): void {
    if (x.inside) return;
    const you = x.you.pos;
    for (const p of x.people) {
      const d = p.pos.distanceTo(you);
      if (d > 26) continue;
      if (this.stepped(p.key, p)) this.play(STEP[x.surface(p.pos)], { at: p.pos, vol: p.run ? 0.45 : 0.22, carry: 3 });
      const w = p.act ? WORK[p.act] : undefined;
      const was = this.works.get(p.key) ?? { act: null, t: 0, n: -1 };
      this.works.set(p.key, was);
      if (p.act !== was.act) { was.act = p.act; was.t = 0; was.n = -1; }
      if (!w) continue;
      was.t += dt;
      const n = Math.floor(was.t * w.hz - w.at);
      if (n > was.n) { was.n = n; this.play(w.sound, { at: p.pos, vol: w.vol * 0.7, carry: 3.5 }); }
    }
    for (const d of x.deer) {
      const far = d.pos.distanceTo(you);
      if (far > 45) continue;
      if (this.stepped(d.key, d) && (d.run || far < 14)) this.play('hoof', { at: d.pos, vol: d.run ? 0.7 : 0.15, carry: d.run ? 6 : 3 });
      if (d.flee && !this.fled.has(d.key)) { this.fled.add(d.key); if (Math.random() < 0.5) this.play('snort', { at: d.pos, vol: 0.6, carry: 6 }); }
      if (!d.flee) this.fled.delete(d.key);
    }
    for (const b of x.beasts) {
      const s = this.beasts.get(b.key) ?? { state: 'off', cd: 0 };
      this.beasts.set(b.key, s);
      s.cd -= dt;
      const far = b.pos.distanceTo(you), cat = b.kind === 'cat';
      if (far < 22 && this.stepped(b.key, b)) this.play('paw', { at: b.pos, vol: b.run ? 0.6 : 0.2, carry: 3, rate: cat ? 0.8 : 1 });
      if (b.state !== s.state) {
        if (b.state === 'charge' && b.afterYou) this.play(cat ? 'roar' : 'snarl', { at: b.pos, vol: 1, carry: cat ? 12 : 7 });
        else if (b.state === 'dead') this.play(cat ? 'catGrowl' : 'yelp', { at: b.pos, vol: 0.9, carry: 7, rate: 0.8 });
        s.state = b.state;
      }
      // A growl you hear before you see what is making it.
      if (b.state === 'stalk' && b.afterYou && s.cd <= 0 && far < 26) { s.cd = rand(3.5, 7); this.play(cat ? 'catGrowl' : 'growl', { at: b.pos, vol: 0.9, carry: 7 }); }
    }
  }

  /** Wind, night, water, fire, birds and the wolves in the hills. */
  private valley(dt: number, x: SoundCtx): void {
    const day = 1 - x.dark, at = x.mode === 'play' ? x.you.pos : this.ear;
    if (this.live && (this.tick -= dt) <= 0) {
      this.tick = 0.15;
      const high = x.inside ? 0 : smoothstep(6, 30, at.y);
      this.loop('wind', 0.2 + 0.25 * high + 0.5 * x.cold + 0.05 * x.dark);
      this.loop('crickets', x.mode === 'skip' ? 0 : 0.16 * smoothstep(0.6, 1, x.dark) * (1 - x.cold) * (1 - high));
      const dx = at.x - LAKE.x, dz = at.z - LAKE.z, d = Math.hypot(dx, dz) || 1, shore = Math.min(d, LAKE.r);
      this.loop('water', 0.7 * (1 - x.cold), new THREE.Vector3(LAKE.x + (dx / d) * shore, -1, LAKE.z + (dz / d) * shore));
      this.loop('rain', x.rain * 0.8);
      // A hot dry land: cicadas from the heat of the morning until the sun is low. And the talk of a crowd, which the sickness thins.
      const c = x.city;
      this.loop('cicadas', c && x.mode !== 'skip' ? 0.13 * smoothstep(0.55, 0.9, day) * (1 - x.rain) * (1 - 0.6 * high) : 0);
      const n = c?.crowd.length ?? 0;
      this.loop('murmur', c && n > 2 && x.mode === 'play' ? Math.min(0.5, n * 0.035) * (0.25 + 0.75 * day) * (1 - 0.7 * c.sick) : 0,
        n ? c!.crowd.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / n) : undefined);
      if (x.fire) this.loop('fire', 0.35 + 0.75 * x.fire.size, x.fire.pos);
      else this.loop('fire', 0);
    }
    const n = this.next;
    if (x.mode !== 'play' && x.mode !== 'title') return;
    const around = (r0: number, r1: number, h: number) => { const a = Math.random() * 7, r = rand(r0, r1); return new THREE.Vector3(at.x + Math.cos(a) * r, at.y + h, at.z + Math.sin(a) * r); };
    // Around him the birds have stopped, and the song is missing from that side; stand near him and there is none at all, not even far off.
    const q = x.quiet, far = (p: THREE.Vector3) => !q || Math.hypot(p.x - q.at.x, p.z - q.at.z) > q.r + 12, sings = (p: THREE.Vector3) => far(p) && far(at);
    if (x.inside === 'cave') { if ((n.drip -= dt) <= 0) { n.drip = rand(1.5, 6); this.play('drip', { vol: rand(0.1, 0.3), rate: rand(0.8, 1.2) }); } }
    if (!x.inside && day > 0.3 && x.cold < 0.3) {
      if ((n.bird -= dt) <= 0) { n.bird = rand(1.2, 7); const p = around(9, 32, 6); if (sings(p)) this.play('chirp', { at: p, vol: rand(0.25, 0.6), carry: 9, rate: rand(0.85, 1.15) }); }
      if ((n.caw -= dt) <= 0) { n.caw = rand(18, 55); const p = around(30, 60, 14); if (sings(p)) for (let i = 0; i < 1 + Math.random() * 3; i++) this.play('caw', { at: p, vol: 0.6, carry: 14, delay: i * 0.6 }); }
    }
    if (x.city && x.mode === 'play' && x.city.harbour.distanceTo(at) < 60) {
      const h = x.city.harbour, by = (r: number, up: number) => new THREE.Vector3(h.x + rand(-r, r), h.y + up, h.z + rand(-r, r));
      if (day > 0.3 && (n.gull -= dt) <= 0) { n.gull = rand(5, 16); const p = by(16, 12); if (sings(p)) for (let i = 0; i < 1 + Math.random() * 3; i++) this.play('gull', { at: p, vol: 0.5, carry: 14, delay: i * rand(0.35, 0.6), rate: rand(0.92, 1.1) }); }
      if ((n.creak -= dt) <= 0) { n.creak = rand(4, 9); this.play('creak', { at: by(5, 0), vol: 0.35, carry: 8, rate: rand(0.5, 0.7) }); } // hulls against the pier
    }
    const pack = x.beasts.filter((b) => b.kind === 'wolf' && b.state !== 'off' && b.state !== 'dead');
    if (pack.length && x.dark > 0.6 && (n.howl -= dt) <= 0) {
      const quiet = !pack.some((b) => b.pos.distanceTo(at) < 25 && b.afterYou); // hunting wolves keep their mouths shut
      n.howl = rand(22, 50);
      if (quiet) this.howl(x.inside ? pack.map(() => null) : pack.map((b) => b.pos));
    }
  }

  /** One wolf starts, and the others join in. From nowhere in particular (null) when you hear it from indoors. */
  howl(from: (THREE.Vector3 | null)[]): void {
    from.forEach((p, i) => this.play('howl', { at: p?.clone(), outdoors: true, vol: p ? 0.8 : 0.5, carry: 30, delay: i * rand(0.9, 1.8), rate: rand(0.92, 1.06) }));
    this.next.howl = rand(22, 50);
  }

  /* ------------------------------------------------------------ music */

  /**
   * Mostly silence, and nothing at all until you have met someone. By day a bone flute now and then over a held low note; at night only the note. When something hunts
   * you the skins start, slow at first and then driving, and stop a few seconds after it gives up.
   */
  private music(dt: number, x: SoundCtx): void {
    const at = x.you.pos;
    let want = 0;
    if (x.mode === 'play' && !x.you.dead && !x.inside) {
      for (const b of x.beasts) if (b.afterYou && (b.state === 'stalk' || b.state === 'charge' || b.state === 'recover') && b.pos.distanceTo(at) < 30) want = Math.max(want, b.state === 'stalk' && b.pos.distanceTo(at) > 12 ? 0.5 : 1);
      // You running down a deer that is running from you is a hunt too (Epoch I only, for now).
      if (x.epoch === 1 && x.you.run) for (const d of x.deer) if (d.flee && d.run && d.pos.distanceTo(at) < 22) want = Math.max(want, 0.7);
      if (x.threat) want = 1;
    }
    this.danger += (want - this.danger) * (1 - Math.exp(-dt / (want > this.danger ? 0.5 : 2.5)));
    if (this.danger < 0.02) this.danger = 0;
    this.tense = this.danger > 0.25;
    if (x.mode === 'play') {
      if (this.hushed && !x.hush) this.motif('met');
      this.hushed = x.hush;
    }
    // A new meeting with him (he spoke, or spared you): his whole theme is owed, once.
    const met = x.sovereign?.met ?? 0;
    if (this.met !== null && met > this.met) this.meet = true;
    this.met = met;
    if (x.you.dead) this.meet = false;
    const sov = x.mode === 'play' && !x.you.dead && (!!x.sovereign?.cue || this.meet);
    if ((x.epoch === 1 && x.mode !== 'title') || sov || [...this.streams.keys()].some(isSov)) { this.conduct(dt, x); return; }
    if (!this.live) return;
    const c = this.ctx!, now = c.currentTime;
    const calm = x.mode === 'title' ? 0.3 : x.inside ? 0.16 : 0.1 + 0.12 * x.dark;
    this.loop('drone', x.you.dead ? 0.1 : x.mode === 'skip' ? 0.35 : Math.max(calm, this.danger * 0.4));
    if (this.tense) {
      if (this.beat.at < now) this.beat = { at: now + 0.05, n: 0 };
      // Sixteen eighth-notes: the big skin carries it, the small one fills in as it gets worse.
      for (; this.beat.at < now + 0.25; this.beat.n++) {
        const k = this.beat.n % 16, d = this.danger, t = this.beat.at - now;
        if (k % 8 === 0 || k === 3 || (d > 0.7 && (k === 6 || k === 11 || k === 14))) this.play('drum', { bus: 'music', delay: t, vol: (k % 8 === 0 ? 0.85 : 0.55) * d });
        if (d > 0.6 && k % 2 === 1) this.play('tap', { bus: 'music', delay: t, vol: (k % 4 === 3 ? 0.4 : 0.2) * d });
        this.beat.at += 60 / (88 + 34 * d) / 2;
      }
      this.next.tune = 14;
      return;
    }
    if ((this.next.tune -= dt) > 0 || x.you.dead || x.mode === 'skip' || (x.mode === 'play' && x.hush)) return;
    this.next.tune = rand(26, 55) * (x.mode === 'title' ? 0.5 : 1) * (1 + x.dark * 0.6);
    if (x.city?.sick) {
      this.next.tune = rand(20, 34);
      this.tune(LOW[Math.floor(Math.random() * LOW.length)], 0.2 + 0.12 * x.city.sick, -7, 'aulos', 1.7);
      return;
    }
    this.tune(PHRASES[Math.floor(Math.random() * PHRASES.length)], x.dark > 0.6 ? 0.22 : 0.3, x.dark > 0.6 ? -5 : 0);
  }
  /** The drums are going (for the playtester). */
  tense = false;

  /* Epoch I's score: themes from score.ts, each a stream of forms, crossfaded on bar lines. */

  /** The theme playing (or being faded to), null for silence. */
  theme: Theme | null = null;
  /** Told when the theme changes (the playtester's sound log). */
  onTheme: ((theme: Theme | null) => void) | null = null;
  /** Told of every note of the score as it is scheduled, with the time it sounds on `clock`. */
  onNote: ((theme: Theme, name: SoundName, at: number, rate: number, vol: number) => void) | null = null;
  /** Seconds of music time: game time, locked to the audio clock while sound is running. */
  clock = 0;
  private lastClock = 0;
  private clockOff: number | null = null;
  private streams = new Map<Theme, { f: Form; start: number; i: number; cycle: number; w: number }>();
  private switchTo: { theme: Theme | null; at: number } | null = null;
  private night = false;
  /** The last `met` count seen (null before the first frame), and whether his full theme is owed. */
  private met: number | null = null;
  private meet = false;
  /** A motif of its own is playing (a first, the first fire): day and night keep quiet till then. */
  private cueUntil = 0;

  private conduct(dt: number, x: SoundCtx): void {
    if (this.live) {
      const real = this.ctx!.currentTime;
      if (this.clockOff === null) this.clockOff = real - this.clock;
      this.clock = real - this.clockOff;
    } else { this.clockOff = null; this.clock += dt; }
    const now = this.clock, gap = now - this.lastClock - dt;
    this.lastClock = now;
    // Paused (the clock ran on without us): carry on where the music was, not from wherever it would have got to.
    if (gap > 0.4) { for (const s of this.streams.values()) s.start += gap; if (this.switchTo) this.switchTo.at += gap; }

    this.night = x.dark > (this.night ? 0.5 : 0.62);
    // His themes come first, in any land: the chase, then a meeting owed, then the hint of him. Then Epoch I's own.
    const alive = x.mode === 'play' && !x.you.dead, cue = alive ? x.sovereign?.cue : null;
    if (cue === 'chase' && this.theme === 'sovereign') this.meet = false;
    const want: Theme | null = cue === 'chase' ? 'sovereign-chase' : alive && this.meet ? 'sovereign' : cue === 'hint' ? 'sovereign-hint'
      : x.epoch !== 1 ? null
      : x.mode === 'skip' ? 'years'
      : x.mode !== 'play' || x.hush || x.you.dead ? null
      : this.danger > 0.25 ? 'hunt' : this.night ? 'night' : 'camp';
    if (want !== this.theme) {
      if (this.switchTo?.theme !== want) {
        const cur = this.theme ? this.streams.get(this.theme) : undefined;
        let at = now;
        if (cur && !cur.f.rest && cur.w > 0.05) {
          // On the next bar line of what is playing; into the hunt on the next beat, it can't wait.
          const unit = want === 'hunt' || want === 'sovereign-chase' ? barSec(cur.f) / 4 : barSec(cur.f);
          at = cur.start + Math.ceil((now - cur.start) / unit - 1e-6) * unit;
        }
        this.switchTo = { theme: want, at };
      }
      if (now >= this.switchTo.at - 0.02) {
        const at = this.switchTo.at;
        this.theme = want;
        this.switchTo = null;
        if (want && !this.streams.get(want)?.w) this.streams.set(want, { f: this.form(want, 0, x), start: at, i: 0, cycle: 0, w: 0.3 });
        this.onTheme?.(want);
      }
    } else this.switchTo = null;

    const calm = x.inside ? 0.16 : 0.1 + 0.12 * x.dark;
    if (this.live) this.loop('drone', x.you.dead ? 0.1 : x.mode === 'skip' ? 0.18 + 0.2 * x.skip : Math.max(calm, this.danger * 0.4));

    const LOOK = 0.3, quiet = now < this.cueUntil;
    for (const [th, s] of this.streams) {
      // Fade in over about two seconds, out over three.
      s.w = th === this.theme ? Math.min(1, s.w + dt / 2) : Math.max(0, s.w - dt / 3);
      if (!s.w && th !== this.theme) { this.streams.delete(th); continue; }
      for (;;) {
        const spb = 60 / s.f.bpm;
        if (s.i >= s.f.notes.length) {
          const end = s.start + s.f.beats * spb;
          if (end > now + LOOK) break;
          s.cycle++; s.start = end; s.i = 0;
          if (th === 'sovereign') this.meet = false; // heard through once: paid
          s.f = this.form(th, s.cycle, x);
          continue;
        }
        const n = s.f.notes[s.i], when = s.start + n.b * spb;
        if (when > now + LOOK) break;
        s.i++;
        if (when < now - 0.1 || (quiet && (th === 'camp' || th === 'night'))) continue;
        const vol = n.vol * s.w * (x.inside ? 0.6 : 1);
        this.onNote?.(th, n.on, when, n.rate, vol);
        this.play(n.on, { bus: 'music', delay: Math.max(0, when - now), vol, rate: n.rate });
      }
    }
  }

  private form(th: Theme, cycle: number, x: SoundCtx): Form {
    const f = form(th, cycle, Math.random, th === 'hunt' || th === 'sovereign-chase' ? this.danger : th === 'years' ? x.skip : 0, !!x.omen);
    f.notes.sort((a, b) => a.b - b.b);
    return f;
  }

  private tune(notes: (number | null)[], vol: number, shift = 0, on: SoundName = 'flute', slow = 1): void {
    let t = 0.1;
    for (const n of notes) {
      const len = (n === null ? 0.7 : rand(0.55, 1.15)) * slow;
      if (n !== null) this.play(on, { bus: 'music', delay: t, vol: vol * rand(0.8, 1), rate: 2 ** ((SCALE[n] + shift) / 12) });
      t += len;
    }
  }

  private hushed = false;

  /** A few notes of its own for a first: people met, a spear made, a meal shared. */
  motif(of: 'met' | 'made' | 'meal'): void {
    this.next.tune = 40;
    this.cueUntil = this.clock + 9;
    if (of === 'made') this.play('drum', { bus: 'music', delay: 1.1, vol: 0.5 });
    this.tune({ met: [3, 5, 6, null, 7, 6, 5], made: [null, 5, 7, 8], meal: [5, 6, 7, null, 8, 7, 5, null, 6, 5] }[of], of === 'met' ? 0.34 : 0.4);
  }

  /** Something that will be remembered: the first fire. */
  triumph(): void {
    [0, 0.5, 1, 2, 2.25, 2.5].forEach((t, i) => this.play('drum', { bus: 'music', delay: 1.2 + t, vol: 0.5 + i * 0.07 }));
    this.next.tune = 40;
    this.cueUntil = this.clock + 10;
    if (!this.live) return;
    setTimeout(() => this.tune([2, 5, 7, 8, null, 10, 8, 7, 8], 0.42), 1200);
  }
}
