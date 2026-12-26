/**
 * Opening cutscene, in 3D: 2879, a city at war (street battle, then a jet run through the towers) -> a fortress
 * falls -> the time gate -> the jump.
 * Its own three.js renderer, finished the way the valley is (post.ts), run while the game is suspended; the arrival itself happens in the
 * game, through a portal in the real valley, so the cut from intro to play is one continuous world.
 * Procedural geometry and WebAudio only, no assets beyond the traveler model (which also plays the people of 2879).
 * Controls: Space/Enter/click = next shot, Esc or Skip = end.
 */
import { settings } from './settings';
import { num } from './lang';
import * as THREE from 'three';
import * as M from './models';
import { Post } from './post';
import { air } from './air';
import {
  clamp, smooth, rng, glowTex, sprite, basic, Bolts, Fx, Missiles, buildCity, searchlights, AVE,
  makeRobot, animateRobot, makeWalker, animateWalker, makeDrone, crashDrone, makeJet, addTrail, flyJet, hitJet, crashJet, fallPerson,
  makePerson, aimPose, shoot, flame, type Robot, type Drone, type Person,
} from './cutscene-props';
import { makeDebris } from './citykit';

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
    this.master.gain.linearRampToValueAtTime(0.55 * settings.volume, c.currentTime + 2);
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
    src.start(t); src.stop(t + 2.5 + size);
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

  /** A burst of rifle fire: `n` sharp cracks `gap` seconds apart. */
  gun(at: number, n: number, gap: number, vol = 0.1): void {
    const c = this.ctx;
    for (let i = 0; i < n; i++) {
      const t = c.currentTime + at + i * gap;
      const src = c.createBufferSource(); src.buffer = this.noise;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 + Math.random() * 900; bp.Q.value = 0.7;
      const g = c.createGain();
      g.gain.setValueAtTime(vol * (0.7 + Math.random() * 0.3), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(bp).connect(g).connect(this.bus!);
      src.start(t, Math.random()); src.stop(t + 0.1);
    }
  }

  /** A machine's energy weapon: a falling electric zap. */
  zap(at: number, vol = 0.04): void {
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(); o.type = 'square';
    o.frequency.setValueAtTime(1600, t);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.22);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    o.connect(g).connect(this.bus!);
    o.start(t); o.stop(t + 0.25);
  }

  /** A jet passing: a roar that swells to `peak` seconds in and dies away, falling in pitch as it goes by. */
  jet(at: number, peak: number, tail: number, vol = 0.35): void {
    const c = this.ctx, t = c.currentTime + at;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.6;
    bp.frequency.setValueAtTime(1800, t);
    bp.frequency.exponentialRampToValueAtTime(2600, t + peak);
    bp.frequency.exponentialRampToValueAtTime(350, t + peak + tail);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + peak);
    g.gain.exponentialRampToValueAtTime(0.001, t + peak + tail);
    src.connect(bp).connect(g).connect(this.bus!);
    src.start(t); src.stop(t + peak + tail + 0.05);
    this.tone(at, peak + tail, 520, 160, vol * 0.12, 'sawtooth');
  }

  stop(): void {
    const now = this.ctx.currentTime;
    this.master.gain.setValueAtTime(this.master.gain.value, now);
    this.master.gain.linearRampToValueAtTime(0, now + 1.5);
    setTimeout(() => this.ctx.close(), 1700);
  }
}

/* ================================================================ shared 3D helpers */

interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Bloom strength for this shot. */
  bloom: number;
  exposure?: number;
  /** Who has been lost so far, for the playtester. */
  losses?: () => Record<string, number>;
  /** The kit-built block, for the playtester. */
  block?: THREE.Object3D;
  update(t: number, k: number, dt: number): void;
}

/** A field of towers as one instanced mesh, for the fortress city. */
function towers(n: number, area: number, hMin: number, hMax: number, mat: THREE.Material, seed: number,
  keep: (x: number, z: number) => boolean): THREE.InstancedMesh {
  const r = rng(seed);
  const mats: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion(), e = new THREE.Euler();
  for (let i = 0; i < n * 4 && mats.length < n; i++) {
    const x = (r() - 0.5) * area, z = (r() - 0.5) * area;
    if (!keep(x, z)) continue;
    const w = 3 + r() * 5, d = 3 + r() * 5;
    const near = 1 - Math.min(1, Math.hypot(x, z) / (area * 0.6));
    const h = hMin + (hMax - hMin) * (r() * 0.6 + near * 0.4);
    q.setFromEuler(e.set(0, r() * 0.3, 0));
    mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, h / 2, z), q, new THREE.Vector3(w, h, d)));
  }
  const im = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, mats.length);
  mats.forEach((m, i) => im.setMatrixAt(i, m));
  im.computeBoundingSphere();
  return im;
}

/** Old-style window grid for the fortress towers (instanced, so one stretched texture is fine at that distance). */
function fortressWindows(): THREE.Texture {
  const r = rng(21);
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 256);
  for (let y = 4; y < 252; y += 8) for (let x = 4; x < 60; x += 8) {
    if (r() > 0.4) continue;
    g.fillStyle = ['#9ff8ff', '#5ff3ff', '#e0f6ff'][Math.floor(r() * 3)];
    g.globalAlpha = 0.4 + r() * 0.6;
    g.fillRect(x, y, 5, 4);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 3);
  return t;
}

/** Night over a burning city: the scene, sky, fog and lights both city shots share. */
function warScene(fog: number): { scene: THREE.Scene; sky: THREE.Mesh } {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x150709);
  scene.fog = new THREE.FogExp2(0x2a1012, fog);
  scene.add(new THREE.HemisphereLight(0x7a5a66, 0x0a0505, 0.9));
  const moon = new THREE.DirectionalLight(0xff9a7a, 0.8);
  moon.position.set(-1, 2, -3);
  scene.add(moon);
  // The cold light of the night over your shoulder, so that people are not just holes in the fire behind them.
  const key = new THREE.DirectionalLight(0x9db8e6, 1.5);
  key.position.set(-14, 26, 44);
  key.target.position.set(0, 0, 6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -26, right: 26, top: 30, bottom: -30, near: 1, far: 110 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.04;
  scene.add(key, key.target);
  // A sky dome lit orange from below by the fires.
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d')!;
  const lg = g.createLinearGradient(0, 0, 0, 256);
  lg.addColorStop(0, '#05030a'); lg.addColorStop(0.55, '#1c0a10'); lg.addColorStop(0.85, '#5a1e14'); lg.addColorStop(1, '#2a1012');
  g.fillStyle = lg; g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 24, 16), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(sky);
  return { scene, sky };
}

/** Rooftop AA guns: they hose tracers into the sky and the shells burst in puffs of flak. */
function aaGuns(scene: THREE.Scene, spots: THREE.Vector3[], bolts: Bolts, fx: Fx, seed: number) {
  const r = rng(seed);
  const guns = spots.map((p) => {
    const g = new THREE.Group();
    g.position.copy(p);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.5, 0.8, 8), new THREE.MeshStandardMaterial({ color: 0x2a2e30, metalness: 0.6, roughness: 0.5 }));
    base.position.y = 0.4;
    g.add(base);
    scene.add(g);
    return { p: p.clone().add(new THREE.Vector3(0, 1.6, 0)), next: r() * 1.5, aim: new THREE.Vector3(), sweep: r() * 6 };
  });
  return (t: number, dt: number, targets: () => THREE.Vector3 | null) => {
    for (const g of guns) {
      g.next -= dt;
      if (g.next > 0) continue;
      // Bursts of 6, then a pause; aim at a machine when there is one, otherwise sweep the sky.
      const target = targets();
      if (target) g.aim.copy(target).add(new THREE.Vector3((r() - 0.5) * 18, (r() - 0.5) * 10, (r() - 0.5) * 18));
      else g.aim.set(g.p.x + Math.sin(t * 0.4 + g.sweep) * 80, g.p.y + 110, g.p.z - 60 + Math.cos(t * 0.3 + g.sweep) * 60);
      const n = 6;
      for (let i = 0; i < n; i++) {
        const to = g.aim.clone().add(new THREE.Vector3((r() - 0.5) * 6, (r() - 0.5) * 6, (r() - 0.5) * 6));
        fx.after(i * 0.07, () => bolts.fire(g.p, to, 0xffb050, 240, 3.5, 0.16, () => { if (r() < 0.5) fx.flare(to, 6, 0.4, 0xffd090); }));
      }
      g.next = 0.9 + r() * 1.3;
    }
  };
}

/* ================================================================ shot 0: title card (2D on black) */

function blackStage(): Stage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0);
  return { scene, camera: new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 10), bloom: 0, update: () => {} };
}

/* ================================================================ shot 1: the street */

/** When the jets' missiles reach the walker, and when the fight's other set pieces happen. */
const ST = {
  jetIn: 1.6, launch: 3.0, hit: 4.15, facade: 6.3,
  /** Which machines the line brings down, and when: too few. */
  kills: { 1: 2.4, 4: 5.6 } as Record<number, number>,
  /** Which of the seven soldiers is shot, and when. */
  men: { 5: 2.0, 1: 3.5, 4: 5.3 } as Record<number, number>,
  /** The second jet is caught as it climbs away. */
  jetDown: 5.1,
  /** The second walker's shell lands on the barricade, and takes two more. */
  shell: 7.2, shelled: [2, 3],
  /** Whoever is left runs. */
  rout: 7.7,
};
const WALKER_Z = -205;
const JET_Z = (t: number) => 150 - (t - ST.jetIn) * 78;

function streetStage(): Stage {
  const { scene } = warScene(0.0062);
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.3, 1600);
  const city = buildCity();
  scene.add(city.group);
  const fx = new Fx(scene, 280, 160, camera);
  const bolts = new Bolts(scene, 500);
  const missiles = new Missiles(scene, fx);
  const r = rng(1);

  const near = city.roofs.filter((p) => Math.abs(p.x) < 90 && p.z < -40 && p.z > -320 && p.y > 8);
  const sweep = searchlights(scene, near.filter((_, i) => i % 9 === 0).slice(0, 6), 3);
  const aa = aaGuns(scene, near.filter((p, i) => i % 7 === 3 && p.z < -60).slice(0, 4), bolts, fx, 4);

  // The barricade across the avenue: concrete blocks, sandbags, a burnt-out bus turned on its side.
  const conc = new THREE.MeshStandardMaterial({ color: 0x6a6660, roughness: 0.95 });
  const bag = new THREE.MeshStandardMaterial({ color: 0x4a4434, roughness: 1 });
  const BZ = 17;
  for (let x = -AVE + 1; x < AVE - 1; x += 2.3) {
    if (Math.abs(x - 1) < 1) continue;
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.6, 0.95, 4, 1).rotateY(Math.PI / 4).scale(2.3, 1, 0.75), conc);
    b.position.set(x, 0.47, BZ + Math.sin(x) * 0.4);
    b.rotation.y = (r() - 0.5) * 0.3;
    scene.add(b);
    for (let k = 0; k < 2; k++) {
      const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.5, 2, 6).rotateZ(Math.PI / 2), bag);
      s.position.set(x + (k - 0.5) * 0.9, 1.12, BZ + 0.1);
      scene.add(s);
    }
  }
  const bus = new THREE.Mesh(new THREE.BoxGeometry(11, 2.6, 3), new THREE.MeshStandardMaterial({ color: 0x2a2220, roughness: 0.8, metalness: 0.3 }));
  // On its side: roll about its long axis first, then turn it across the road.
  bus.rotation.order = 'YXZ';
  bus.rotation.set(Math.PI / 2, 0.35, 0);
  bus.position.set(-6.5, 1.5, BZ - 6);
  scene.add(bus);
  const busFire = sprite(0xff6a20, 9, 0.35);
  busFire.position.set(-8, 3.2, BZ - 7);
  scene.add(busFire);
  for (const [x, size] of [[-9.6, 3.2], [-7.6, 4.4], [-5.4, 2.8]]) { const f = flame(size, x); f.position.set(x, 2.5, BZ - 6.6); scene.add(f); }
  const busLight = new THREE.PointLight(0xff7a30, 260, 30, 1.7);
  busLight.position.set(-7.5, 4.5, BZ - 4);
  scene.add(busLight);

  // The soldiers holding it.
  const xs = [-8.6, -4.6, -2.2, 0.4, 3.2, 5.6, 8.6];
  const soldiers = xs.map((x, i) => {
    const p = makePerson('soldier', i + 1);
    p.kneel = i % 2 === 0;
    p.rig.root.position.set(x, p.kneel ? -0.35 : 0, BZ + 1.6 + (i % 3) * 0.3);
    p.rig.root.rotation.y = Math.PI + (r() - 0.5) * 0.2;
    scene.add(p.rig.root);
    return { p, next: 0.3 + r() * 1.2, at: p.rig.root.position.clone(), face: p.rig.root.rotation.y, dieAt: ST.men[i] ?? 99, marked: false, walk: 0 };
  });
  type Soldier = (typeof soldiers)[number];
  const standing = () => soldiers.filter((s) => s.p.dead === 0);
  const down = (s: Soldier) => { if (s.p.dead === 0) s.p.dead = 0.001; };
  // Civilians running back past the line, toward the camera and away from the fighting.
  const civs = [0, 1, 2, 3].map((i) => {
    const p = makePerson('civilian', i);
    scene.add(p.rig.root);
    return { p, t0: 0.2 + i * 0.7, from: new THREE.Vector3(-9 + i * 1.2, 0, BZ - 1 - i), to: new THREE.Vector3(-5.5 + i * 0.9, 0, 70), walk: 0 };
  });

  // The machines: infantry advancing up the avenue, a siege walker behind them, drones overhead.
  const robots: (Robot & { x: number; z0: number; v: number; next: number; killAt: number })[] = [];
  for (let i = 0; i < 10; i++) {
    const rb = makeRobot(1 + r() * 0.15);
    const x = (r() - 0.5) * 2 * (AVE - 2), z0 = -18 - i * 7 - r() * 5;
    scene.add(rb.root);
    robots.push(Object.assign(rb, { x, z0, v: 1.6 + r() * 0.8, next: 0.5 + r() * 1.5, killAt: ST.kills[i] ?? 99 }));
  }
  const walker = makeWalker();
  walker.root.position.set(-3, 0, WALKER_Z);
  scene.add(walker.root);
  // Bring one down and there is another behind it.
  const walker2 = makeWalker();
  walker2.root.position.set(5, 0, WALKER_Z - 30);
  scene.add(walker2.root);
  const drones: Drone[] = [0, 1, 2, 3].map((i) => {
    const d = makeDrone();
    d.g.position.set((i - 1.5) * 26, 40 + i * 7, -90 - i * 45);
    scene.add(d.g);
    return d;
  });

  // Two human jets coming in low over the barricade.
  const jets = [makeJet(), makeJet()];
  jets.forEach((j) => { scene.add(j.root); addTrail(scene, j, 30); });
  const jetPos = (t: number, i: number) => {
    const z = JET_Z(t) + i * 14;
    const pull = Math.max(0, t - ST.hit - 0.3);
    return new THREE.Vector3((i ? -7 : 3) + pull * pull * (i ? -14 : 10), 18 + i * 3 + pull * pull * 9, z);
  };
  let fired = false, jetMarked = false, shelled = false, walkerNext = 0.8, walkerShots = 0;

  const walkerHit = () => {
    walker.dead = 0.001;
    fx.boom(new THREE.Vector3(-3, 16, WALKER_Z + ST.hit * 1.1), 2.6);
    fx.after(0.3, () => fx.boom(new THREE.Vector3(-1, 7, WALKER_Z + 6), 1.8));
    fx.after(1.3, () => fx.boom(new THREE.Vector3(-4, 1, WALKER_Z + 12), 2.2));
  };
  let facadeDone = false;
  const hole = city.block.blastAt, debris = makeDebris();
  scene.add(debris.group);
  // Lit from inside once it is open.
  const holeLight = new THREE.PointLight(0xff7a30, 0, 17, 1.6);
  holeLight.position.copy(hole).add(new THREE.Vector3(-1.2, 1.2, 0.4));
  scene.add(holeLight);
  const facadeFire = [sprite(0xff6a20, 6, 0), sprite(0xffb050, 2.6, 0)];
  facadeFire.forEach((f) => { f.position.copy(hole).add(new THREE.Vector3(1.2, 1.2, 0)); scene.add(f); });
  const burnt = flame(3.4, 3); burnt.position.copy(hole).add(new THREE.Vector3(1.6, 0.1, 0.6)); burnt.visible = false; scene.add(burnt);
  const tmp = new THREE.Vector3();
  return {
    scene, camera, bloom: 0.95, block: city.block.group,
    losses: () => ({ soldiers: soldiers.length - standing().length, of: soldiers.length, jets: jets.filter((j) => j.dead > 0).length }),
    update(t, k, dt) {
      city.update(t, dt);
      sweep(t);
      busFire.scale.setScalar(9 * (0.9 + Math.sin(t * 13) * 0.1));
      busLight.intensity = 260 + Math.sin(t * 13) * 50 + Math.sin(t * 31) * 30;
      facadeFire.forEach((f, i) => f.scale.setScalar((i ? 2.6 : 6) * (0.9 + Math.sin(t * 11 + i) * 0.1)));
      debris.update(dt);
      holeLight.intensity = facadeFire[0].material.opacity > 0 ? 110 + Math.sin(t * 12) * 24 + Math.sin(t * 29) * 14 : 0;
      burnt.visible = facadeFire[0].material.opacity > 0;
      if (facadeFire[0].material.opacity > 0 && Math.random() < dt * 8) fx.puff(facadeFire[0].position, 2, 3.5, 4, 0x1e1719, 0.55);

      // Infantry: walk forward, stop to shoot, fall when their time comes.
      const alive = robots.filter((rb) => rb.dead === 0);
      for (const rb of robots) {
        if (rb.dead === 0 && t >= rb.killAt) { rb.dead = 0.001; fx.spark(rb.root.position.clone().setY(3), 0xffc060, 4); fx.flare(rb.root.position.clone().setY(2.6), 5, 0.4, 0xff8040); }
        const z = rb.z0 + t * rb.v * 0.8;
        if (rb.dead === 0) rb.root.position.set(rb.x + Math.sin(t * 0.5 + rb.z0) * 0.8, 0, z);
        animateRobot(rb, dt, true);
        if (rb.dead > 0) continue;
        rb.next -= dt;
        if (rb.next <= 0) {
          rb.next = 0.5 + r() * 1.1;
          const from = rb.muzzle.getWorldPosition(tmp).clone();
          const line = standing();
          const target = (line.length ? line : soldiers)[Math.floor(r() * (line.length || soldiers.length))].p.rig.root.position.clone().add(new THREE.Vector3((r() - 0.5) * 3, 0.6 + r() * 1.6, -1.5 + r()));
          bolts.fire(from, target, 0xff3020, 130, 2.6, 0.13, () => fx.spark(target, 0xff5030, 2.2));
          fx.flare(from, 1.6, 0.1, 0xff4030);
        }
      }

      // Soldiers: short bursts at whichever machine is nearest their aim.
      for (const s of soldiers) {
        const g = s.p.rig.root;
        // Their time has come: the nearest machine puts a bolt through them.
        if (!s.marked && t >= s.dieAt) {
          s.marked = true;
          const by = alive.reduce<(typeof robots)[number] | null>((b, o) => (!b || o.root.position.z > b.root.position.z ? o : b), null);
          const chest = s.at.clone().setY(1.25);
          if (by) bolts.fire(by.muzzle.getWorldPosition(new THREE.Vector3()), chest, 0xff3020, 150, 3.4, 0.18, () => { down(s); fx.flare(chest, 3, 0.3, 0xff5030); fx.puff(chest, 0.7, 1, 0.5, 0x2a1a18, 0.6); });
          else down(s);
        }
        if (s.p.dead > 0) {
          M.animateHuman(s.p.rig, 0, 0, dt);
          fallPerson(s.p, s.at, s.face, dt);
          continue;
        }
        // The line is gone: turn and run, past the camera.
        const run = t - ST.rout - (s.at.x > 0 ? 0.35 : 0);
        if (run > 0) {
          const turn = smooth(0, 0.4, run);
          s.walk += dt * 11 * turn;
          g.position.set(s.at.x * (1 - 0.6 * smooth(0, 2, run)), s.at.y * (1 - turn), s.at.z + Math.max(0, run - 0.2) * 5);
          g.rotation.y = s.face + (Math.PI * (s.at.x > 0 ? 1 : -1)) * turn;
          s.p.rifle!.flash.material.opacity = 0;
          M.animateHuman(s.p.rig, s.walk, turn, dt, 0, { run: 1 });
          continue;
        }
        M.animateHuman(s.p.rig, 0, 0, dt);
        aimPose(s.p);
        s.p.rifle!.flash.material.opacity *= 0.5;
        s.next -= dt;
        if (s.next <= 0 && alive.length) {
          const target = alive[Math.floor(r() * alive.length)].root.position.clone().setY(2.6);
          for (let i = 0; i < 4; i++) fx.after(i * 0.085, () => s.p.dead === 0 && shoot(s.p, bolts, target, 0xffc060, 2, () => fx.spark(target.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 2 - 1, 0)), 0xffd090, 1.4)));
          s.next = 0.7 + r() * 1.4;
        }
      }

      for (const c of civs) {
        const u = clamp((t - c.t0) / 9);
        const p = c.from.clone().lerp(c.to, u);
        c.p.rig.root.position.copy(p);
        c.p.rig.root.rotation.y = 0.08;
        if (u > 0 && u < 1) c.walk += dt * 11;
        M.animateHuman(c.p.rig, c.walk, u > 0 && u < 1 ? 1 : 0, dt, 0, { run: 1 }); // fleeing: the sprint, already leaning in
      }

      // The walker stalks forward, sweeping its light over the street and firing; the jets bring it down.
      if (walker.dead === 0) walker.root.position.z = WALKER_Z + t * 1.1;
      animateWalker(walker, dt, walker.dead === 0);
      walker.beam.rotation.x = 0.35 + Math.sin(t * 0.7) * 0.25;
      walker.beam.rotation.z = Math.sin(t * 0.5) * 0.4;
      walkerNext -= dt;
      if (walker.dead === 0 && walkerNext <= 0) {
        walkerNext = 1.4;
        const m = walker.muzzles[walkerShots++ % 2];
        const from = m.getWorldPosition(new THREE.Vector3());
        const to = new THREE.Vector3((r() < 0.5 ? -1 : 1) * (AVE + 2 + r() * 4), 3 + r() * 10, -30 - r() * 50);
        bolts.fire(from, to, 0xff2a18, 140, 6, 0.4, () => fx.boom(to, 0.7));
      }

      // The second one strides through the smoke of the first, and puts a shell into the barricade.
      const on = Math.max(0, t - ST.hit - 0.4);
      walker2.root.position.z = WALKER_Z - 30 + on * 18;
      animateWalker(walker2, dt * 2.4, on > 0);
      walker2.beam.rotation.x = -0.75 + Math.sin(t * 0.9) * 0.12;
      walker2.beam.rotation.z = Math.sin(t * 0.8) * 0.2;
      if (!shelled && t >= ST.shell - 0.6) {
        shelled = true;
        const at = new THREE.Vector3(-1, 0.8, BZ - 1);
        const from = walker2.muzzles[0].getWorldPosition(new THREE.Vector3());
        fx.flare(from, 8, 0.25, 0xff4030);
        bolts.fire(from, at, 0xff2a18, from.distanceTo(at) / 0.6, 9, 0.5, () => { fx.boom(at, 0.5); ST.shelled.forEach((i) => down(soldiers[i])); });
      }

      // The jets climb away from their strike, and the drones are waiting for the second of them.
      if (!jetMarked && t >= ST.jetDown - 0.3) {
        jetMarked = true;
        const from = drones[0].muzzle.getWorldPosition(new THREE.Vector3());
        for (let i = 0; i < 4; i++) fx.after(i * 0.05, () => bolts.fire(from, jetPos(t + 0.3, 1), 0xff2a18, from.distanceTo(jetPos(t + 0.3, 1)) / 0.15, 5, 0.3, i === 3 ? () => hitJet(jets[1], fx) : undefined));
      }
      jets.forEach((j, i) => (j.dead > 0 ? crashJet(j, dt, fx, 2, 1.7) : flyJet(j, jetPos(t, i), t, dt)));
      if (!fired && t >= ST.launch) {
        fired = true;
        jets.forEach((j, i) => {
          for (const side of [-1, 1]) {
            const from = j.root.localToWorld(new THREE.Vector3(side * 4, -0.6, 0));
            const to = new THREE.Vector3(-3 + side * 2 + i, 14 + side, WALKER_Z + ST.hit * 1.1 + 2);
            missiles.fire(from, to, ST.hit - ST.launch - i * 0.05, i === 0 && side === 1 ? 1.4 : 0.7, i === 0 && side === 1 ? walkerHit : undefined, 3);
          }
        });
      }

      // A drone strafes a building: the face of it blows out.
      if (!facadeDone && t >= ST.facade) {
        facadeDone = true;
        const at = hole.clone().add(new THREE.Vector3(0, 1.6, 0));
        const from = drones[0].g.position.clone();
        bolts.fire(from, at, 0xff2a18, 120, 8, 0.5, () => { fx.boom(at, 0.75); city.block.blow(true); debris.burst(at, new THREE.Vector3(-1, 0, 0)); facadeFire.forEach((f) => (f.material.opacity = 0.5)); });
      }
      drones.forEach((d, i) => {
        d.g.position.x += Math.sin(t * 0.4 + i) * dt * 6;
        d.g.position.z += dt * 4;
        d.g.position.y += Math.sin(t * 1.1 + i) * dt;
        d.g.rotation.y = Math.PI + Math.sin(t * 0.3 + i) * 0.3;
        d.beamPivot.rotation.x = Math.sin(t * 0.8 + i) * 0.35;
        d.beamPivot.rotation.z = Math.cos(t * 0.6 + i) * 0.3;
      });
      aa(t, dt, () => drones[Math.floor(Math.random() * drones.length)].g.position);

      bolts.update(dt);
      missiles.update(dt);
      fx.update(dt);

      // Low behind the line, easing forward; handheld, and thrown about by near blasts.
      const sh = fx.shake * 0.6 + 0.02;
      camera.position.set(4 - k * 2.2 + (Math.random() - 0.5) * sh, 1.9 + k * 0.5 + (Math.random() - 0.5) * sh, 33 - k * 5);
      // Tilt up a touch as the jets go over, then back down the avenue to the walker.
      const up = smooth(ST.jetIn + 0.6, ST.jetIn + 1.3, t) * (1 - smooth(ST.launch, ST.hit, t));
      camera.lookAt(Math.sin(t * 0.3) * 1.5 - 1, 5 + up * 10, -80);
    },
  };
}

/* ================================================================ shot 2: the jet run */

/** Drones the lead jet kills, when (kill time) and with what. */
const SKY_KILLS: { at: number; how: 'gun' | 'missile'; wing?: boolean }[] = [
  { at: 1.4, how: 'gun' }, { at: 2.7, how: 'missile' }, { at: 3.4, how: 'missile', wing: true }, { at: 4.4, how: 'gun' }, { at: 5.6, how: 'missile' },
];
/** When each of the three jets is shot down: the one ahead, the wingman, and at last the one we follow. */
const SKY_LOST = { ahead: 2.2, wing: 3.8, lead: 6.8 };
const SKY_PULL = 6.3;
const skyJet = (t: number) => {
  const pull = Math.max(0, t - SKY_PULL);
  return new THREE.Vector3(Math.sin(t * 0.8) * 4, 24 + Math.sin(t * 0.9) * 3 + pull * pull * 14, 60 - t * 46 + pull * pull * 6);
};

function skyStage(): Stage {
  const { scene } = warScene(0.0034);
  const camera = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.5, 2400);
  const city = buildCity();
  scene.add(city.group);
  const fx = new Fx(scene, 320, 180, camera);
  const bolts = new Bolts(scene, 600);
  const missiles = new Missiles(scene, fx);
  const r = rng(2);
  const near = city.roofs.filter((p) => Math.abs(p.x) < 140 && p.z < 0 && p.z > -500 && p.y > 8);
  const sweep = searchlights(scene, near.filter((_, i) => i % 7 === 0).slice(0, 10), 6);
  const aa = aaGuns(scene, near.filter((_, i) => i % 5 === 2).slice(0, 8), bolts, fx, 8);

  const lead = makeJet(), wing = makeJet(), ahead = makeJet();
  for (const j of [lead, wing, ahead]) { scene.add(j.root); addTrail(scene, j, 40); }
  const wingPos = (t: number) => skyJet(t + 0.25).add(new THREE.Vector3(-15 + Math.sin(t * 1.3) * 2, 6, 0));

  const aheadPos = (t: number) => skyJet(t + 0.5).add(new THREE.Vector3(9 + Math.sin(t * 1.1) * 2, 10, 0));
  const flight = [
    { j: ahead, at: aheadPos, lost: SKY_LOST.ahead, marked: false },
    { j: wing, at: wingPos, lost: SKY_LOST.wing, marked: false },
    { j: lead, at: skyJet, lost: SKY_LOST.lead, marked: false },
  ];

  // Drones in the jets' path, each placed where its killer will find it; more circling downtown.
  const targets = SKY_KILLS.map((kill, i) => {
    const d = makeDrone(i % 2 === 0);
    const lead = kill.how === 'gun' ? 0.45 : 0.75;
    const jp = skyJet(kill.at);
    d.g.position.set(jp.x + (i % 2 ? 14 : -12) + (kill.wing ? -16 : 0), jp.y + 6 + (i % 3) * 4, jp.z - 40);
    d.g.rotation.y = 0;
    scene.add(d.g);
    return { d, kill, fireAt: kill.at - lead, fired: false, down: false, alive: true };
  });
  const swarmN = 160;
  const swarm = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1.4), basic(0xff3a26), swarmN);
  const sw = Array.from({ length: swarmN }, () => ({ a: r() * 6.28, rad: 40 + r() * 160, y: 70 + r() * 110, v: 0.1 + r() * 0.25 }));
  scene.add(swarm);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();

  // Ground strikes ahead of the jets: the battle is everywhere.
  const strikes = Array.from({ length: 9 }, (_, i) => ({ t: 0.4 + i * 0.9 + r() * 0.4, p: new THREE.Vector3((r() - 0.5) * 260, 1, -100 - r() * 420), s: 1.2 + r() * 1.6, done: false }));
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let lastCam = 0;
  return {
    scene, camera, bloom: 1.0,
    losses: () => ({ jets: flight.filter((f) => f.j.dead > 0).length, of: flight.length }),
    update(t, _k, dt) {
      city.update(t, dt);
      sweep(t);
      const lp = skyJet(t);
      for (const f of flight) {
        // A burst from the dark ahead finds them, one after another.
        if (!f.marked && t >= f.lost - 0.4) {
          f.marked = true;
          const from = f.at(f.lost).add(new THREE.Vector3(f.j === wing ? -22 : 20, 26, -95));
          fx.flare(from, 7, 0.3, 0xff4030);
          for (let i = 0; i < 5; i++) fx.after(i * 0.04, () => {
            const to = f.at(f.lost);
            bolts.fire(from, to, 0xff2a18, from.distanceTo(to) / 0.24, 6, 0.35, i === 4 ? () => {
              hitJet(f.j, fx);
              // The wingman slews across in front of us, over the avenue, rather than into the roofs beside it.
              if (f.j === wing) f.j.vel.add(new THREE.Vector3(11, 7, -4));
            } : undefined);
          });
        }
        if (f.j.dead > 0) crashJet(f.j, dt, fx, 3, f.j === lead ? 0.95 : 1.5, f.j === lead ? 2 : 1.4);
        else flyJet(f.j, f.at(t), t, dt);
      }

      for (const x of targets) {
        if (x.alive && !x.down) {
          x.d.g.position.x += Math.sin(t * 2 + x.kill.at) * dt * 3;
          x.d.beamPivot.rotation.x = Math.sin(t + x.kill.at) * 0.4;
          // They shoot back.
          if (Math.random() < dt * 2.5 && lead.dead === 0) {
            const from = x.d.muzzle.getWorldPosition(new THREE.Vector3());
            bolts.fire(from, lp.clone().add(new THREE.Vector3((r() - 0.5) * 20, (r() - 0.5) * 10, 10)), 0xff2a18, 150, 3, 0.25);
          }
        }
        if (!x.fired && t >= x.fireAt) {
          x.fired = true;
          const shooter = x.kill.wing ? wing : lead;
          const target = x.d.g.position.clone();
          const kill = () => { x.down = true; x.d.vel.set((r() - 0.5) * 10, 4, 14); fx.boom(x.d.g.position, 0.9); };
          if (x.kill.how === 'missile') {
            missiles.fire(shooter.root.localToWorld(new THREE.Vector3(4, -0.6, 0)), target, x.kill.at - x.fireAt, 0.9, kill, 2);
          } else {
            for (let i = 0; i < 10; i++) fx.after(i * 0.04, () => {
              const from = shooter.root.localToWorld(new THREE.Vector3(0.6, 0, 9));
              bolts.fire(from, target.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0)), 0xffd070, 260, 4, 0.12, i === 9 ? kill : undefined);
            });
          }
        }
        if (x.down && x.alive) x.alive = crashDrone(x.d, dt, fx);
      }

      for (const s of strikes) if (!s.done && t >= s.t) { s.done = true; fx.boom(s.p, s.s); }
      aa(t, dt, () => {
        const live = targets.filter((x) => x.alive && !x.down);
        return live.length && Math.random() < 0.5 ? live[Math.floor(Math.random() * live.length)].d.g.position : null;
      });

      sw.forEach((s, i) => {
        const a = s.a + t * s.v;
        pos.set(Math.cos(a) * s.rad, s.y + Math.sin(t + i) * 3, -620 + Math.sin(a) * s.rad * 0.6);
        q.setFromEuler(new THREE.Euler(t * 2 + i, t, 0));
        swarm.setMatrixAt(i, m4.compose(pos, q, one));
      });
      swarm.instanceMatrix.needsUpdate = true;

      bolts.update(dt);
      missiles.update(dt);
      fx.update(dt);

      // Chase the lead jet down the avenue; when it pulls up, let it go and rise to watch the city burn.
      const free = smooth(SKY_PULL - 0.2, SKY_PULL + 1.2, t);
      if (free < 1 || lastCam === 0) {
        const chase = lp.clone().add(new THREE.Vector3(5, 4.5, 24));
        if (lastCam === 0) camPos.copy(chase);
        else camPos.lerp(chase, Math.min(1, dt * 8) * (1 - free));
        if (free > 0) camPos.add(new THREE.Vector3(0, dt * 16 * free, -dt * 40 * (1 - free)));
      } else camPos.add(new THREE.Vector3(0, dt * 16, -dt * 6));
      lastCam = t;
      const sh = fx.shake * 1.2;
      camera.position.copy(camPos).add(new THREE.Vector3((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh, 0));
      camLook.copy(lp).add(new THREE.Vector3(0, 0, -40)).lerp(new THREE.Vector3(0, 60, -520), free * 0.55);
      camera.lookAt(camLook);
      camera.rotation.z += lead.roll * 0.25 * (1 - free);
    },
  };
}

/* ================================================================ shot 3: the fortress falls */

const R2 = rng(41);
const HITS = Array.from({ length: 22 }, (_, i) => ({ t: 0.5 + i * 0.32 + R2() * 0.2, a: R2() * Math.PI * 2, e: 0.15 + R2() * 1.1 }));
const SHATTER = 0.87;
/** When each of the fortress's three fighters is shot down. */
const FORT_LOST = [2.2, 4.6, 6.2];

function fortressStage(dur: number): Stage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x04030a);
  scene.fog = new THREE.FogExp2(0x0a0610, 0.0035);
  const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.5, 2000);
  scene.add(new THREE.HemisphereLight(0x304060, 0x050305, 0.6));
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: 0x0a0a0e, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const fx = new Fx(scene, 120, 200);
  const bolts = new Bolts(scene, 500);
  const missiles = new Missiles(scene, fx);

  const R = 60;
  const cityMat = new THREE.MeshStandardMaterial({
    color: 0x10161c, roughness: 0.7, emissive: 0xffffff, emissiveMap: fortressWindows(), emissiveIntensity: 1.4,
  });
  const city = towers(260, R * 1.6, 8, 42, cityMat, 9, (x, z) => Math.hypot(x, z) < R * 0.8);
  scene.add(city);
  const cityLight = new THREE.PointLight(0x5ff3ff, 3000, 160, 1.4);
  cityLight.position.set(0, 30, 0);
  scene.add(cityLight);

  // The shield: a faint shell, a lattice, and a bright rim where it meets the ground.
  const shellMat = basic(0x5ff3ff, 0.07, true);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(R, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
  const latMat = new THREE.MeshBasicMaterial({ color: 0x7ff6ff, wireframe: true, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false });
  const lattice = new THREE.Mesh(new THREE.SphereGeometry(R + 0.2, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2), latMat);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R, 0.6, 8, 128), basic(0xbff8ff));
  rim.rotation.x = Math.PI / 2;
  scene.add(shell, lattice, rim);

  // Impact rings that bloom on the shield where the swarm hits it.
  const rings = HITS.map((h) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.2, 40), basic(0xffffff, 0, true));
    const n = new THREE.Vector3(Math.cos(h.a) * Math.cos(h.e), Math.sin(h.e), Math.sin(h.a) * Math.cos(h.e));
    m.position.copy(n).multiplyScalar(R + 0.5);
    m.lookAt(n.clone().multiplyScalar(R * 2));
    scene.add(m);
    return { m, h };
  });

  // The swarm: hundreds of red machines circling, tightening, and then diving in.
  const swarmN = 700;
  const swarm = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(0.9), basic(0xff3a26), swarmN);
  const sw = Array.from({ length: swarmN }, () => ({ a: R2() * Math.PI * 2, e: 0.08 + R2() * 1.2, r: R + 14 + R2() * 50, v: (R2() - 0.5) * 0.5, p: R2() * 10, dead: false, pos: new THREE.Vector3() }));
  scene.add(swarm);

  // The defenders: guns on the towers fire out through the shield, and fighters fly circles round it.
  const rr = rng(43);
  const guns = Array.from({ length: 14 }, () => {
    const a = rr() * 6.28, d = rr() * R * 0.6;
    return { p: new THREE.Vector3(Math.cos(a) * d, 26 + rr() * 16, Math.sin(a) * d), next: rr() * 0.5 };
  });
  const jets = [0, 1, 2].map((i) => {
    const j = makeJet();
    j.root.scale.setScalar(0.8);
    scene.add(j.root);
    addTrail(scene, j, 30);
    return { j, a: i * 2.1, rad: 88 + i * 12, y: 40 + i * 14, next: 0.4 + i * 0.3, lost: FORT_LOST[i] };
  });

  // Shards of the shield for the moment it breaks.
  const shardN = 420;
  const shards = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(3).scale(1, 0.12, 1), basic(0xbff8ff, 0.9, true), shardN);
  const sh = Array.from({ length: shardN }, () => {
    const a = R2() * Math.PI * 2, e = R2() * 1.4;
    const n = new THREE.Vector3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
    return { p0: n.clone().multiplyScalar(R), v: n.multiplyScalar(25 + R2() * 45), spin: new THREE.Vector3(R2(), R2(), R2()).multiplyScalar(6) };
  });
  shards.visible = false;
  scene.add(shards);

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), zero = new THREE.Vector3(), pos = new THREE.Vector3();
  let fell = false;
  const pick = () => { for (let i = 0; i < 20; i++) { const s = sw[Math.floor(rr() * swarmN)]; if (!s.dead) return s; } return null; };
  return {
    scene, camera, bloom: 1.3,
    losses: () => ({ jets: jets.filter((x) => x.j.dead > 0).length, of: jets.length }),
    update(t, k, dt) {
      const broke = k >= SHATTER, bt = (k - SHATTER) * dur;
      const shake = (0.15 + k * 0.6 + (broke ? Math.max(0, 1.5 - bt) * 2 : 0));
      const ang = 0.6 + t * 0.05, dist = 200 - k * 50;
      camera.position.set(Math.cos(ang) * dist + (Math.random() - 0.5) * shake, 34 + k * 8 + (Math.random() - 0.5) * shake, Math.sin(ang) * dist);
      camera.lookAt(0, 22, 0);
      // The shield stutters more and more as it fails.
      const flick = k > 0.55 && Math.random() < 0.15 + k * 0.4 ? 0.35 : 1;
      shellMat.opacity = broke ? 0 : 0.07 * flick + rings.reduce((s, r) => s + (r.m.material as THREE.MeshBasicMaterial).opacity * 0.04, 0);
      latMat.opacity = broke ? 0 : 0.22 * flick;
      rim.visible = !broke;
      for (const r of rings) {
        const d = t - r.h.t;
        const m = r.m.material as THREE.MeshBasicMaterial;
        if (d < 0 || d > 0.9 || broke) { m.opacity = 0; continue; }
        m.opacity = (1 - d / 0.9) ** 1.5;
        r.m.scale.setScalar(1 + d * 26);
      }
      sw.forEach((s, i) => {
        const pull = broke ? Math.max(0.05, 1 - bt * 0.6) : 1 - k * 0.12;
        const a = s.a + t * s.v * 0.4, e2 = s.e + Math.sin(t * 2 + s.p) * 0.05;
        const rr2 = Math.max(4, R + (s.r - R) * pull);
        s.pos.set(Math.cos(a) * Math.cos(e2) * rr2, Math.sin(e2) * rr2 + 2, Math.sin(a) * Math.cos(e2) * rr2);
        q.setFromEuler(e.set(t * 3 + s.p, t * 2, 0));
        swarm.setMatrixAt(i, m4.compose(s.pos, q, s.dead ? zero : one));
      });
      swarm.instanceMatrix.needsUpdate = true;

      // Until the shield goes, the city fights: cyan bolts out through the shell, machines bursting.
      if (!broke) {
        for (const g of guns) {
          g.next -= dt;
          if (g.next > 0) continue;
          g.next = 0.25 + rr() * 0.5;
          const s = pick();
          if (!s) continue;
          const to = s.pos.clone();
          bolts.fire(g.p, to, 0x7ff6ff, 220, 5, 0.3, () => { s.dead = true; fx.flare(to, 5, 0.4, 0xffa060); fx.spark(to, 0xffffff, 3); });
        }
      }
      for (const x of jets) {
        if (x.j.dead > 0) { crashJet(x.j, dt, fx, 1, 9, 1.2); continue; }
        if (t >= x.lost) {
          // The swarm turns on it.
          const at = x.j.root.position;
          for (let i = 0; i < 4; i++) { const s = pick(); if (s) bolts.fire(s.pos, at, 0xff3a26, 600, 6, 0.35); }
          hitJet(x.j, fx);
          continue;
        }
        x.a += dt * 0.55;
        flyJet(x.j, new THREE.Vector3(Math.cos(x.a) * x.rad, x.y + Math.sin(t + x.a) * 4, Math.sin(x.a) * x.rad), t, dt);
        x.next -= dt;
        if (x.next <= 0 && !broke) {
          x.next = 0.9 + rr() * 0.6;
          const s = pick();
          if (s) missiles.fire(x.j.root.position, s.pos.clone(), 0.6, 0.35, () => (s.dead = true), 2);
        }
      }
      bolts.update(dt);
      missiles.update(dt);
      fx.update(dt);

      shards.visible = broke;
      if (broke && !fell) {
        // Nothing between the machines and the towers any more.
        fell = true;
        for (let i = 0; i < 9; i++) {
          const a = rr() * 6.28, d = rr() * R * 0.6, at = new THREE.Vector3(Math.cos(a) * d, 12 + rr() * 24, Math.sin(a) * d);
          fx.after(0.15 + i * 0.1, () => fx.boom(at, 0.7 + rr() * 0.5));
        }
      }
      if (broke) {
        sh.forEach((s, i) => {
          pos.copy(s.p0).addScaledVector(s.v, bt);
          pos.y -= 9 * bt * bt;
          q.setFromEuler(e.set(s.spin.x * bt, s.spin.y * bt, s.spin.z * bt));
          shards.setMatrixAt(i, m4.compose(pos, q, one));
        });
        shards.instanceMatrix.needsUpdate = true;
        (shards.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.9 - bt * 0.4);
        // The city goes dark, block by block.
        cityMat.emissiveIntensity = Math.max(0, 1.4 - bt * 1.2);
        cityLight.intensity = Math.max(0, 3000 - bt * 3000);
      }
    },
  };
}

/* ================================================================ shot 4: the time gate */

/** Shocks from the battle above, felt in the bunker. */
const LAB_QUAKES = [2.6, 6.8];

/** Tactical display: the city (cyan) and the machines (red) pressing in. */
function tacticalTex(seed: number): THREE.Texture {
  const r = rng(seed);
  const c = document.createElement('canvas');
  c.width = 256; c.height = 144;
  const g = c.getContext('2d')!;
  g.fillStyle = '#02080c'; g.fillRect(0, 0, 256, 144);
  g.strokeStyle = 'rgba(95,243,255,0.18)'; g.lineWidth = 1;
  for (let x = 0; x < 256; x += 16) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 144); g.stroke(); }
  for (let y = 0; y < 144; y += 16) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
  g.strokeStyle = 'rgba(95,243,255,0.8)'; g.lineWidth = 2;
  g.beginPath(); g.arc(128, 72, 34, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 26; i++) { g.fillStyle = 'rgba(95,243,255,0.7)'; g.fillRect(128 + (r() - 0.5) * 50, 72 + (r() - 0.5) * 50, 3, 3); }
  for (let i = 0; i < 160; i++) {
    const a = r() * 6.28, d = 44 + r() * 90;
    g.fillStyle = `rgba(255,${40 + r() * 40},30,${0.5 + r() * 0.5})`;
    g.fillRect(128 + Math.cos(a) * d * 1.4, 72 + Math.sin(a) * d * 0.8, 3, 3);
  }
  g.fillStyle = 'rgba(255,60,40,0.9)'; g.font = 'bold 12px monospace'; g.fillText('BREACH  SECTOR 4', 8, 16);
  g.fillStyle = 'rgba(95,243,255,0.9)'; g.fillText('GATE  CHARGING', 8, 136);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labStage(): Stage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020407);
  scene.fog = new THREE.Fog(0x020407, 22, 70);
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 200);
  const hemi = new THREE.HemisphereLight(0x5a7488, 0x0a0d10, 1.1);
  scene.add(hemi);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.62, metalness: 0.15 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const grid = new THREE.GridHelper(80, 60, 0x5ff3ff, 0x5ff3ff);
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.035;
  grid.position.y = 0.01;
  scene.add(grid);

  // The hall: walls with structural ribs, a ceiling of girders, a blast door the traveler comes through.
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x2b353d, roughness: 0.8, metalness: 0.1, side: THREE.DoubleSide });
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x3a464f, roughness: 0.6, metalness: 0.2 });
  const W = 16, D0 = -10, D1 = 24, H = 15;
  const wall = (w: number, h: number, x: number, y: number, z: number, ry: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), wallMat);
    m.position.set(x, y, z); m.rotation.y = ry;
    scene.add(m);
  };
  wall(W * 2, H, 0, H / 2, D0, 0);
  wall(D1 - D0, H, W, H / 2, (D0 + D1) / 2, -Math.PI / 2);
  // Left wall with the door opening (z 7..11, up to y 4.5).
  wall(7 - D0, H, -W, H / 2, (D0 + 7) / 2, Math.PI / 2);
  wall(D1 - 11, H, -W, H / 2, (11 + D1) / 2, Math.PI / 2);
  wall(4, H - 4.5, -W, 4.5 + (H - 4.5) / 2, 9, Math.PI / 2);
  const corridor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4.5), basic(0x5a1410));
  corridor.position.set(-W - 3, 2.25, 9); corridor.rotation.y = Math.PI / 2;
  scene.add(corridor);
  const doorLight = new THREE.PointLight(0xff3a20, 30, 14, 1.5);
  doorLight.position.set(-W + 1, 3.5, 9);
  scene.add(doorLight);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, D1 - D0), wallMat);
  ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (D0 + D1) / 2);
  scene.add(ceil);
  for (let z = D0 + 2; z < D1; z += 4) {
    for (const side of [-1, 1]) {
      if (side === -1 && z > 6 && z < 12) continue;
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.6, H, 0.8), ribMat);
      rib.position.set(side * (W - 0.3), H / 2, z);
      scene.add(rib);
    }
    const girder = new THREE.Mesh(new THREE.BoxGeometry(W * 2, 0.8, 0.6), ribMat);
    girder.position.set(0, H - 0.4, z);
    scene.add(girder);
  }
  // Ceiling light strips (they stutter when the bunker is hit).
  const stripMat = basic(0xbfe8ff);
  for (const x of [-9, 9]) for (let z = -6; z < D1; z += 8) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 5), stripMat);
    s.position.set(x, H - 1, z);
    scene.add(s);
  }
  const roomLight = new THREE.PointLight(0xbfe8ff, 120, 40, 1.4);
  roomLight.position.set(0, H - 2, 10);
  scene.add(roomLight);
  // One lamp over the floor, throwing real shadows.
  const lamp = new THREE.SpotLight(0xdcecff, 900, 40, 0.95, 0.7, 1.6);
  lamp.position.set(4, H - 1, 13);
  lamp.target.position.set(-2, 0, 3);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.03;
  scene.add(lamp, lamp.target);
  // Red warning beacons on the walls.
  const beacons = [[-W + 0.6, 7, -2], [W - 0.6, 7, -2], [W - 0.6, 7, 12], [-W + 0.6, 9, 16]].map(([x, y, z]) => {
    const s = sprite(0xff2a1a, 2.4, 0);
    s.position.set(x, y, z);
    scene.add(s);
    return s;
  });
  // Displays on the back wall either side of the gate.
  for (const side of [-1, 1]) {
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(7, 3.9), new THREE.MeshBasicMaterial({ map: tacticalTex(side + 5), toneMapped: false }));
    scr.position.set(side * 9, 6.2, D0 + 0.1);
    scene.add(scr);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(7.4, 4.3, 0.2), ribMat);
    frame.position.set(side * 9, 6.2, D0 + 0.02);
    scene.add(frame);
  }

  // The gate: a heavy ring on a stepped plinth, energy arcs racing around it, light pouring out of the middle.
  const GY = 3.9, GR = 3.2;
  const gate = new THREE.Group();
  gate.position.set(0, GY, 0);
  scene.add(gate);
  const ringMat = new THREE.MeshStandardMaterial({ color: 0x35434d, metalness: 0.4, roughness: 0.4 });
  gate.add(new THREE.Mesh(new THREE.TorusGeometry(GR, 0.42, 16, 96), ringMat));
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const clamp_ = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 1.1), ringMat);
    clamp_.position.set(Math.cos(a) * GR, Math.sin(a) * GR, 0);
    clamp_.rotation.z = a;
    gate.add(clamp_);
    const led = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.3, 0.05), basic(0x5ff3ff));
    led.position.set(Math.cos(a) * (GR + 0.3), Math.sin(a) * (GR + 0.3), 0.56);
    led.rotation.z = a;
    gate.add(led);
  }
  // Power cables from the ceiling into the ring.
  for (const side of [-1, 1]) for (const k of [0, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * (5 + k * 3), H, -6 + k * 2), new THREE.Vector3(side * (4 + k), 9, -3 + k), new THREE.Vector3(side * (GR * 0.7), GY + GR * 0.7, -0.4),
    ]);
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.18 + k * 0.06, 6), ribMat));
  }
  const arcs = [0, 1, 2, 3].map((i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(GR - 0.55 - i * 0.12, 0.05, 6, 64, 0.9), basic(i === 3 ? 0xe0b04a : 0x9ff8ff));
    gate.add(m);
    return m;
  });
  const discMat = new THREE.SpriteMaterial({ map: glowTex(), color: 0xbff8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(GR - 0.4, 64), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0x9ff8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  gate.add(disc);
  const core = new THREE.Sprite(discMat);
  core.scale.setScalar(6);
  gate.add(core);
  const gateLight = new THREE.PointLight(0x7ff6ff, 50, 50, 1.2);
  gateLight.position.set(0, 0, 1.5);
  gate.add(gateLight);
  for (let i = 0; i < 3; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(9 - i * 1.6, 0.25, 4 - i * 0.6), ringMat);
    step.position.set(0, 0.125 + i * 0.25, 0);
    scene.add(step);
  }
  // Consoles down both sides, lights blinking, and pillars with cyan strips.
  const lights: { m: THREE.MeshBasicMaterial; p: number; f: number }[] = [];
  const consoles: { pos: THREE.Vector3; ry: number }[] = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.3, 0.9), new THREE.MeshStandardMaterial({ color: 0x26313a, metalness: 0.2, roughness: 0.6 }));
      c.position.set(side * (8 + i * 0.4), 0.65, 3 - i * 3.2);
      c.rotation.y = -side * 0.5;
      scene.add(c);
      consoles.push({ pos: c.position.clone(), ry: c.rotation.y });
      const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.8), new THREE.MeshBasicMaterial({ map: tacticalTex(side * 10 + i), toneMapped: false }));
      scr.position.set(0, 1.15, -0.1);
      scr.rotation.x = -0.25;
      c.add(scr);
      for (let j = 0; j < 6; j++) {
        const m = basic(j % 2 ? 0x5ff3ff : 0xe0b04a);
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.06, 0.02), m);
        l.position.set(-0.55 + (j % 3) * 0.55, 0.25 + Math.floor(j / 3) * 0.2, 0.46);
        c.add(l);
        lights.push({ m, p: Math.random() * 10, f: 2 + Math.random() * 5 });
      }
    }
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.8, 12, 0.8), ringMat);
      p.position.set(side * 13, 6, 6 - i * 7);
      scene.add(p);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 10, 0.1), basic(0x5ff3ff));
      strip.position.set(side * 12.55, 6, 6 - i * 7);
      scene.add(strip);
    }
  }

  // The people who built it, still at work: technicians at the consoles, guards, the commander by the gate.
  const crew: { p: Person; ry: number; type: 'tech' | 'guard' | 'officer'; watch: number }[] = [];
  consoles.forEach((c, i) => {
    if (i === 3 || i === 7) return;
    const p = makePerson('tech', 40 + i);
    // Stand in front of the console, facing it (its screens face +z in its own frame).
    const off = new THREE.Vector3(0, 0, 0.95).applyAxisAngle(new THREE.Vector3(0, 1, 0), c.ry);
    p.rig.root.position.set(c.pos.x + off.x, 0, c.pos.z + off.z);
    const ry = c.ry + Math.PI;
    p.rig.root.rotation.y = ry;
    scene.add(p.rig.root);
    crew.push({ p, ry, type: 'tech', watch: i % 2 ? 5.6 + i * 0.25 : 99 });
  });
  for (const [x, z, ry] of [[-W + 1.6, 6.4, Math.PI / 2], [-W + 1.6, 11.6, Math.PI / 2], [-5.5, -3.5, 0], [5.5, -3.5, 0]] as const) {
    const p = makePerson('soldier', Math.round(x * 7 + z));
    p.rig.root.position.set(x, 0, z);
    p.rig.root.rotation.y = ry;
    scene.add(p.rig.root);
    crew.push({ p, ry, type: 'guard', watch: 99 });
  }
  const cmd = makePerson('officer', 77);
  cmd.rig.root.position.set(4.6, 0, 5.2);
  scene.add(cmd.rig.root);
  crew.push({ p: cmd, ry: -2.2, type: 'officer', watch: 0 });

  // Dust shaken from the ceiling by each hit.
  const dustN = 500, dust = new Float32Array(dustN * 3), dustD = Array.from({ length: dustN }, () => Math.random() * 0.8);
  for (let i = 0; i < dustN; i++) { dust[i * 3] = (Math.random() - 0.5) * W * 2; dust[i * 3 + 1] = -5; dust[i * 3 + 2] = D0 + Math.random() * (D1 - D0); }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({ color: 0xa8b0b8, size: 0.06, transparent: true, opacity: 0.8, depthWrite: false })));

  // The traveler: the same model you play, walking out of the dark and into the light.
  const trav = M.makeHuman({ skin: 0xd9a77c, fur: 0, hair: 0x1c1a18, traveler: true });
  scene.add(trav.root);
  let walk = 0;
  const from = new THREE.Vector3(-11, 0, 9), to = new THREE.Vector3(0, 0.75, 0.6);
  return {
    scene, camera, bloom: 1.05,
    update(t, k, dt) {
      const en = smooth(0.05, 0.95, k);
      arcs.forEach((a, i) => (a.rotation.z += dt * (0.6 + en * 7) * (i % 2 ? 1 : -1) * (1 + i * 0.3)));
      disc.rotation.z -= dt * (0.5 + en * 3);
      (disc.material as THREE.MeshBasicMaterial).opacity = 0.2 + en * 0.6;
      core.scale.setScalar(5 + en * 7 + Math.sin(t * 13) * 0.3 * en);
      discMat.opacity = 0.2 + en * 0.6;
      gateLight.intensity = 20 + en * 120;
      for (const l of lights) { l.m.transparent = true; l.m.opacity = Math.sin(t * l.f + l.p) > 0.1 ? 1 : 0.15; }
      beacons.forEach((b, i) => (b.material.opacity = Math.max(0, Math.sin(t * 4 + i * 1.6)) * 0.9));

      // Hits on the bunker: the room jolts, the lights stutter, dust pours down.
      const quake = LAB_QUAKES.reduce((m, q) => (t >= q ? Math.max(m, Math.max(0, 1 - (t - q) / 1.4)) : m), 0);
      const lastQ = LAB_QUAKES.filter((q) => t >= q).pop();
      const stutter = quake > 0.3 && Math.random() < 0.4 ? 0.2 : 1;
      stripMat.color.setScalar(stutter);
      roomLight.intensity = 120 * stutter;
      lamp.intensity = 900 * stutter;
      hemi.intensity = 1.1 * (stutter < 1 ? 0.5 : 1);
      const dp = dustGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < dustN; i++) {
        const age = lastQ === undefined ? -1 : t - lastQ - dustD[i];
        dp.setY(i, age < 0 ? -5 : H - 0.5 - 0.5 * 5 * age * age);
      }
      dp.needsUpdate = true;

      // Walk across the hall, climb the plinth, stop in front of the light.
      const w = smooth(1.0, 8.2, t);
      const p = from.clone().lerp(to, w);
      const moving = w > 0.001 && w < 0.999;
      if (moving) walk += dt * 6.5;
      trav.root.position.set(p.x, p.z < 2.6 ? Math.min(0.75, (2.6 - p.z) * 0.4) : 0, p.z);
      trav.root.rotation.y = Math.atan2(to.x - from.x, to.z - from.z);
      if (!moving) trav.root.rotation.y += (Math.PI - trav.root.rotation.y) * smooth(8.2, 9.4, t);
      M.animateHuman(trav, walk, moving ? 1 : 0, dt);

      // The crew: techs work their consoles until some turn to watch; guards stand ready; the commander follows the traveler.
      for (const c of crew) {
        const rig = c.p.rig;
        M.animateHuman(rig, 0, 0, dt);
        if (c.type === 'officer') {
          const want = Math.atan2(p.x - rig.root.position.x, p.z - rig.root.position.z);
          rig.root.rotation.y += (want - rig.root.rotation.y) * Math.min(1, dt * 2.5);
          rig.head.rotation.y = 0;
        } else if (c.type === 'tech') {
          const turn = smooth(c.watch, c.watch + 1.2, t);
          const want = Math.atan2(-rig.root.position.x, -rig.root.position.z);
          rig.root.rotation.y = c.ry + (((want - c.ry + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * turn;
          const typing = 1 - turn;
          rig.armR.rotation.x = -0.75 * typing + Math.sin(t * 11 + rig.seed) * 0.06 * typing;
          rig.armL.rotation.x = -0.7 * typing + Math.sin(t * 9 + rig.seed * 2) * 0.06 * typing;
          rig.elbowR.rotation.x = -0.6 * typing; rig.elbowL.rotation.x = -0.6 * typing;
          rig.head.rotation.x = 0.25 * typing;
        } else {
          // Rifle held across the body.
          rig.armR.rotation.x = -0.5; rig.elbowR.rotation.x = -1.1;
          rig.armL.rotation.x = -0.9; rig.elbowL.rotation.x = -0.9;
          if (quake > 0.5) rig.head.rotation.y = Math.sin(t * 3) * 0.4;
        }
      }

      // Track alongside, then swing round behind them so they stand black against the gate.
      const swing = smooth(4.5, 9.5, t);
      const side = new THREE.Vector3(p.x + 9, 2.6, p.z + 9.5);
      const back = new THREE.Vector3(1.2, 2.1, 9.5);
      camera.position.copy(side.lerp(back, swing));
      camera.position.x += (Math.random() - 0.5) * quake * 0.25;
      camera.position.y += (Math.random() - 0.5) * quake * 0.25;
      camera.lookAt(new THREE.Vector3(p.x, 1.6, p.z).lerp(new THREE.Vector3(0, GY - 0.4, 0), swing * 0.8));
    },
  };
}

/* ================================================================ shot 5: the jump */

function jumpStage(): Stage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x01020a);
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.1, 400);
  const N = 1100, r = rng(800000);
  const streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.05, 0.05, 1), basic(0xffffff, 1, true), N);
  const st = Array.from({ length: N }, () => ({ a: r() * Math.PI * 2, rad: 1.4 + r() * 9, z: -r() * 200, s: 0.5 + r() }));
  const col = new THREE.Color();
  st.forEach((_, i) => streaks.setColorAt(i, col.set(0xffffff)));
  scene.add(streaks);
  const core = sprite(0xbff8ff, 30, 0.3);
  core.position.z = -150;
  scene.add(core);
  // Rings of light rushing past like the walls of a tunnel.
  const hoops = Array.from({ length: 14 }, (_, i) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(12, 0.06, 4, 64), basic(0x5ff3ff, 0.5, true));
    m.position.z = -i * 16;
    scene.add(m);
    return m;
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), sc = new THREE.Vector3();
  return {
    scene, camera, bloom: 1.1, exposure: 0.72,
    update(t, k, dt) {
      const speed = 25 + k * k * 300;
      const hue = (190 - 150 * smooth(0.3, 0.9, k)) / 360;
      camera.rotation.z = t * 0.25 + k * k * 2;
      st.forEach((s, i) => {
        s.z += speed * dt * s.s;
        if (s.z > 4) s.z -= 204;
        pos.set(Math.cos(s.a) * s.rad, Math.sin(s.a) * s.rad, s.z);
        sc.set(1 + k, 1 + k, 1 + speed * 0.05 * s.s);
        streaks.setMatrixAt(i, m4.compose(pos, q, sc));
        streaks.setColorAt(i, col.setHSL(hue + s.s * 0.05, 0.9, 0.55 + s.s * 0.2));
      });
      streaks.instanceMatrix.needsUpdate = true;
      streaks.instanceColor!.needsUpdate = true;
      for (const h of hoops) {
        h.position.z += speed * 0.6 * dt;
        if (h.position.z > 4) h.position.z -= 224;
        (h.material as THREE.MeshBasicMaterial).color.setHSL(hue, 0.9, 0.6);
      }
      core.scale.setScalar(30 + k * 120);
      (core.material as THREE.SpriteMaterial).color.setHSL(hue, 1, 0.8);
    },
  };
}

/* ================================================================ the reel */

interface Shot {
  dur: number;
  stage: (dur: number) => Stage;
  lines: [number, number, string][];
  sound?: (s: Score) => void;
  /** Big centred text over the picture (the year), if any. */
  card?: (t: number, k: number) => string | null;
  /** 0..1 white flash over everything. */
  white?: (t: number, k: number) => number;
}

/** Gunfire and machine fire scattered through a shot (the picture's own shots aren't tracked one by one). */
function battleNoise(s: Score, dur: number, seed: number, rate = 1): void {
  const r = rng(seed);
  for (let t = 0.2; t < dur; t += (0.25 + r() * 0.5) / rate) {
    if (r() < 0.65) s.gun(t, 3 + Math.floor(r() * 4), 0.085, 0.05 + r() * 0.07);
    else s.zap(t, 0.02 + r() * 0.025);
  }
  for (let t = 0.8; t < dur; t += 1.2 + r() * 1.5) s.boom(t, 0.25 + r() * 0.35);
}

const SHOTS: Shot[] = [
  { dur: 5, stage: blackStage, lines: [[1.6, 4.8, 'Humanity is losing.']],
    card: (t) => (t > 0.4 ? '2879' : null),
    sound: (s) => { s.tone(0.3, 4.5, 880, 860, 0.03, 'triangle'); s.boom(2.5, 0.3); s.boom(3.9, 0.2); } },
  { dur: 10, stage: streetStage,
    lines: [[0.6, 4.6, 'The war against the machines has raged for decades.'], [5.2, 9.6, 'Street by street, we are losing.']],
    sound: (s) => {
      battleNoise(s, 10, 11);
      s.jet(ST.jetIn - 0.2, 1.4, 2.2, 0.4);
      s.hiss(ST.launch, ST.hit - ST.launch, 0.12);
      s.boom(ST.hit, 1.8); s.boom(ST.hit + 0.3, 1.2); s.boom(ST.hit + 1.3, 1.4);
      s.boom(ST.facade + 0.6, 0.9);
      s.boom(ST.jetDown, 0.8); s.tone(ST.jetDown, 1.7, 700, 160, 0.03, 'sawtooth'); s.boom(ST.jetDown + 1.7, 1.1);
      s.boom(ST.shell, 1.3);
      for (const at of Object.values(ST.men)) s.zap(at, 0.06);
    } },
  { dur: 9, stage: skyStage,
    lines: [[0.8, 4.4, 'We fight back on the ground and in the air.'], [4.9, 8.7, 'But their intelligence grows faster than ours ever could.']],
    sound: (s) => {
      s.jet(0, 0.6, 8.6, 0.3);
      s.tone(0, 9, 140, 90, 0.04, 'sawtooth');
      battleNoise(s, 9, 22, 0.7);
      for (const k of SKY_KILLS) { if (k.how === 'gun') s.gun(k.at - 0.45, 10, 0.04, 0.12); s.boom(k.at, 0.8); }
      for (const at of Object.values(SKY_LOST)) { s.zap(at - 0.3, 0.06); s.boom(at, 1); const fall = at === SKY_LOST.lead ? 0.95 : 1.5; s.tone(at, fall, 800, 150, 0.035, 'sawtooth'); s.boom(at + fall, 1.2); }
    } },
  { dur: 9, stage: fortressStage,
    lines: [[0.4, 4.3, 'Every city still standing is a fortress.'], [4.7, 7.6, 'And the fortresses are falling.']],
    sound: (s) => { HITS.forEach((hh) => s.boom(hh.t, 0.3)); s.boom(9 * SHATTER, 1.6); FORT_LOST.forEach((at) => { s.boom(at, 0.8); s.tone(at, 2, 700, 140, 0.025, 'sawtooth'); }); for (let t = 0.3; t < 7.6; t += 0.35) s.zap(t, 0.015); } },
  { dur: 11, stage: labStage,
    lines: [
      [0.6, 5.4, 'One chance remains: send a single person back to the dawn of humanity, armed with the whole of history.'],
      [5.8, 9.6, 'Raise humanity faster. Prevent its disasters. Be ready when <b>2879</b> comes.'],
    ],
    sound: (s) => { s.tone(0, 11, 70, 280, 0.09, 'sawtooth'); s.tone(4, 7, 440, 1320, 0.025); LAB_QUAKES.forEach((q) => s.boom(q, 0.9)); } },
  { dur: 7.5, stage: jumpStage, lines: [[1.2, 6.4, 'You are that person.']],
    sound: (s) => { s.tone(0, 7.5, 60, 900, 0.08, 'sawtooth'); s.hiss(0, 7.4, 0.25); s.boom(7.3, 1.2); },
    card: (_t, k) => {
      const p = smooth(0.08, 0.86, k) ** 3;
      const y = Math.round(2879 - 802878 * p);
      return y >= 1 ? `${y} CE` : `${num(1 - y)} BCE`;
    },
    white: (t, k) => Math.max(1 - t / 0.6, smooth(0.86, 1, k)) },
];

function dispose(scene: THREE.Scene): void {
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    for (const x of mats) if (!M.sharedMats.has(x)) x.dispose();
  });
}

/** Play the intro. `from` starts at a later shot (dev: `?intro=2`). */
export function playIntro(onDone: () => void, from = 0): void {
  const root = document.createElement('div');
  root.id = 'cutscene';
  root.innerHTML = `<div class="cs-bars"></div><div class="cs-card"></div><div class="cs-white"></div><p class="cs-line"></p>
    <button class="cs-skip">Skip <kbd>Esc</kbd></button><div class="cs-hint"><kbd>Space</kbd> next</div>`;
  document.body.appendChild(root);
  const line = root.querySelector<HTMLParagraphElement>('.cs-line')!;
  const card = root.querySelector<HTMLDivElement>('.cs-card')!;
  const white = root.querySelector<HTMLDivElement>('.cs-white')!;

  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  root.prepend(renderer.domElement);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const post = new Post(renderer);
  // The valley's air stays in the valley.
  air.uGlow.value.setRGB(0, 0, 0); air.uMist.value = 0; air.uYou.value.w = 0;

  let stage: Stage | null = null;
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    if (stage) { stage.camera.aspect = innerWidth / innerHeight; stage.camera.updateProjectionMatrix(); }
  };
  addEventListener('resize', resize);

  let score: Score | null = null;
  try { score = new Score(); } catch { /* no audio, still fine */ }

  let shot = -1, t = 0, last = performance.now(), done = false, shownLine = '', shownCard = '';
  /**
   * Shots built before their cut. The street and the sky each took 0.3 to 0.45 s to build and draw for the first time,
   * and that showed as the picture stopping just as it cut to them. They are built while the first shot is still black,
   * their shaders linked in the background, and each drawn once when they are (for the shadows' shaders, which compiling
   * does not reach). Drawing one before it is linked waits for the card: that was seconds, the first time on a machine.
   */
  const ready = new Map<number, Stage>(), linked = new Set<number>(), drawn = new Set<number>();
  const prepare = (i: number) => {
    if (i >= SHOTS.length || ready.has(i)) return;
    const s = SHOTS[i].stage(SHOTS[i].dur);
    s.update(0, 0, 1 / 60);
    ready.set(i, s);
    void post.compileAsync(s.scene, s.camera).then(() => linked.add(i));
  };
  const enter = (i: number) => {
    shot = i; t = 0;
    if (stage) { dispose(stage.scene); stage = null; }
    if (shot >= SHOTS.length) return finish();
    stage = ready.get(shot) ?? null;
    ready.delete(shot);
    if (!stage) {
      stage = SHOTS[shot].stage(SHOTS[shot].dur);
      stage.update(0, 0, 1 / 60);
    }
    Object.assign(post.look, { contact: 0, night: 0, shafts: 0, exposure: stage.exposure ?? 1.25, bloom: stage.bloom });
    post.compile(stage.scene, stage.camera);
    // Building a shot can take a moment; don't let that count as screen time.
    last = performance.now();
    if (score) { score.newBus(); SHOTS[shot].sound?.(score); }
  };
  const finish = () => {
    if (done) return; done = true;
    score?.stop();
    removeEventListener('resize', resize); removeEventListener('keydown', onKey);
    // Hold on white while the valley loads in behind, then fade out onto the gate opening.
    white.style.opacity = '1';
    root.classList.add('out');
    onDone();
    setTimeout(() => {
      if (stage) dispose(stage.scene);
      for (const s of ready.values()) dispose(s.scene);
      ready.clear();
      post.dispose();
      renderer.dispose();
      root.remove();
    }, 900);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') finish();
    else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); enter(shot + 1); }
  };
  addEventListener('keydown', onKey);
  root.querySelector<HTMLButtonElement>('.cs-skip')!.onclick = (e) => { e.stopPropagation(); finish(); };
  root.onclick = () => enter(shot + 1);

  // Dev: window.__intro.paused / .seek(seconds) for looking at a moment of a shot.
  const dbg = { paused: false, seek: (sec: number) => { while (t < sec) { t += 1 / 30; stage!.update(t, t / SHOTS[shot].dur, 1 / 30); } }, stage: () => stage, go: (i: number, sec: number) => { dbg.paused = true; enter(i); dbg.seek(sec); },
    /** Draw `n` frames and wait for the graphics card, to be timed from outside (the playtester stops the page's clock). */
    frames: (n: number) => { const gl = renderer.getContext(), px = new Uint8Array(4); for (let i = 0; i < n; i++) { post.render(stage!.scene, stage!.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } } };
  if (import.meta.env.DEV) (window as unknown as { __intro: typeof dbg }).__intro = dbg;

  const frame = (now: number) => {
    if (done) return;
    // On black, before the first words: nothing on screen moves, so the time it takes is not seen.
    if (shot === 0 && t > 0.05 && ready.size === 0 && !dbg.paused) { prepare(1); prepare(2); now = last = performance.now(); }
    // Drawn here, under the shot on screen, which is drawn over it before anything is shown.
    for (const [i, s] of ready) if (linked.has(i) && !drawn.has(i)) { drawn.add(i); post.render(s.scene, s.camera); now = last = performance.now(); break; }
    const dt = dbg.paused ? 0 : Math.min((now - last) / 1000, 0.1);
    t += dt; last = now;
    if (t >= SHOTS[shot].dur) { enter(shot + 1); if (done) return; }
    const cur = SHOTS[shot], k = t / cur.dur;
    stage!.update(t, k, dt);
    M.updateLods(stage!.camera.position, stage!.scene);
    post.render(stage!.scene, stage!.camera);

    const c = cur.card?.(t, k) ?? '';
    if (c !== shownCard) { card.textContent = c; shownCard = c; }
    card.classList.toggle('year', shot === SHOTS.length - 1);
    card.style.opacity = c ? String(shot === 0 ? smooth(0.4, 1.6, t) * (t < 1.8 && Math.random() < 0.25 ? 0.4 : 1) : 1) : '0';
    white.style.opacity = String(cur.white?.(t, k) ?? 0);
    const l = cur.lines.find(([a, b]) => t >= a && t <= b);
    const html = l ? l[2] : '';
    if (html !== shownLine) { if (html) line.innerHTML = html; shownLine = html; }
    line.style.opacity = l ? String(clamp(Math.min((t - l[0]) / 0.6, (l[1] - t) / 0.6))) : '0';
    requestAnimationFrame(frame);
  };
  enter(Math.max(0, Math.min(SHOTS.length - 1, from)));
  requestAnimationFrame(frame);
}
