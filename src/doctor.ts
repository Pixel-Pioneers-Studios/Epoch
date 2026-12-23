import * as THREE from 'three';
import * as M from './models';
import { heightAt, passAt, PASS, WORLD_R } from './noise';
import { ROLE_NAME, SKILL_ROLE, type Cand, type Game, type Npc, type Skill } from './game';

/**
 * The save doctor. Something old and patient that only shows itself when this thread of time has knotted: a save that
 * can no longer go forward (nobody left who can learn the next skill), numbers gone bad, you or your people lost outside
 * the world. It checks quietly every few seconds; when something is wrong it stands beside you as a figure of light, and
 * you can walk up to it and let it mend what it found. When nothing is wrong it never comes.
 */
export interface Ailment { id: string; sign: string; mend: () => string }

/** Goals that are a person learning a job, and the lesson that gives it. */
const TEACH_GOAL: Record<string, Skill> = { teach: 'fire', hunter: 'spear', farmer: 'sow', scribe: 'write', ironsmith: 'forge', soldiers: 'shield', physician: 'heal' };
const CHECK_EVERY = 6;
const STATS = ['trust', 'awe', 'envy', 'food', 'fuel', 'granary', 'archive', 'divergence', 'dependence'] as const;

export class Doctor {
  private fig: THREE.Group | null = null;
  private rig: M.HumanRig | null = null;
  private beam: THREE.Mesh | null = null;
  private motes: THREE.Points | null = null;
  private light: THREE.PointLight | null = null;
  private mats: THREE.Material[] = [];
  private pos = new THREE.Vector3();
  /** 0 gone … 1 fully here. */
  private fade = 0;
  private want = false;
  private checkT = 2;
  private t = 0;
  private ills: Ailment[] = [];
  /** What saves.ts had to stitch back together when the file was read: told once, by the presence. */
  torn: string[] = [];

  constructor(private g: Game) {}

  /* ------------------------------------------------------------ what is wrong */

  /** Everything wrong with the running game right now that the presence can put right. */
  diagnose(): Ailment[] {
    const g = this.g, out: Ailment[] = [];
    const bad = (v: number) => typeof v !== 'number' || !Number.isFinite(v);
    const rec = g as unknown as Record<string, number>;

    if (this.torn.length) {
      const torn = this.torn;
      out.push({ id: 'torn', sign: `The record of this time was torn when it was read back (${torn.join('; ')}).`, mend: () => { this.torn = []; return 'The torn edges are already stitched. Nothing is missing that matters.'; } });
    }

    const inv = g.inv as unknown as Record<string, number>;
    const sour = Object.keys(inv).filter((k) => bad(inv[k]) || inv[k] < 0 || inv[k] !== Math.floor(inv[k]));
    const stats = STATS.filter((k) => bad(rec[k]));
    if (sour.length || stats.length || bad(g.hp)) {
      out.push({
        id: 'numbers', sign: 'Some of what you carry, and some of what the town remembers, has stopped being a number at all.',
        mend: () => {
          for (const k of sour) inv[k] = bad(inv[k]) ? 0 : Math.max(0, Math.floor(inv[k]));
          for (const k of stats) rec[k] = k === 'trust' ? 10 : k === 'food' ? 50 : 0;
          if (bad(g.hp)) g.hp = 60;
          g.trust = Math.min(100, g.trust);
          g.refreshHeld();
          return 'What you carry is counted again, and counts true.';
        },
      });
    }

    // The canyons run out past the edge of the land, and are as much a part of the world as the camp.
    const inPass = (p: THREE.Vector3) => { const a = passAt(p.x, p.z); return !!a && Math.abs(a.lat) < PASS.half + 4; };
    const lost = (p: THREE.Vector3) => bad(p.x) || bad(p.z) || (Math.hypot(p.x, p.z) > WORLD_R + 25 && !inPass(p));
    if (lost(g.ppos) && !g.interior) {
      out.push({ id: 'lost', sign: 'You are standing somewhere that is not anywhere.', mend: () => { this.home(g.ppos, 2.5); g.snapCamera(); return 'You are by the fire again. The ground under you is real.'; } });
    }
    const astray = g.npcs.filter((n) => lost(n.pos));
    if (astray.length) {
      out.push({
        id: 'astray', sign: `${astray.map((n) => n.name).join(', ')} ${astray.length > 1 ? 'have' : 'has'} slipped out of the world.`,
        mend: () => { astray.forEach((n, i) => this.home(n.pos, 3 + i * 0.8)); return `${astray.map((n) => n.name).join(' and ')} ${astray.length > 1 ? 'are' : 'is'} back at the hearth, and do not remember leaving.`; },
      });
    }

    const goal = g.goalNow(), skill = goal ? TEACH_GOAL[goal] : undefined;
    if (skill && g.npcs.length && !g.npcs.some((n) => this.canLearn(n, skill))) {
      const job = SKILL_ROLE[skill] ?? 'firekeeper';
      out.push({
        id: 'stuck', sign: `Everyone here is bound to work they cannot leave, and nobody is free to become a ${ROLE_NAME[job]}. Time cannot go on from here.`,
        mend: () => {
          const n = this.pick(skill);
          if (!n) return 'There is nobody to give it to.';
          return `It touches ${n.name}'s brow, and ${n.name} blinks as if waking. ${g.appoint(n, skill)}`;
        },
      });
    }
    return out;
  }

  /** Whether `n` could be taught `skill` the ordinary way (see Game.renderDialogue). */
  private canLearn(n: Npc, skill: Skill): boolean {
    const g = this.g, to = SKILL_ROLE[skill];
    if (skill === 'fire') return !n.knowsFire || n.role === 'none' || g.spare(n);
    if (n.role === to) return false;
    return n.role === 'none' || g.spare(n);
  }

  /** Who the presence gives a stuck skill to: someone idle, else someone whose job is least missed. */
  private pick(skill: Skill): Npc | undefined {
    const g = this.g, to = SKILL_ROLE[skill] ?? 'firekeeper';
    const pool = g.npcs.filter((n) => n.role !== to && n.role !== 'scribe' && n.role !== 'ironsmith');
    const count = (n: Npc) => g.npcs.filter((o) => o.role === n.role).length;
    return pool.find((n) => n.role === 'none') ?? pool.sort((a, b) => count(b) - count(a))[0] ?? g.npcs.find((n) => n.role !== to);
  }

  /** Put someone back on solid ground by the fire. */
  private home(p: THREE.Vector3, r: number): void {
    const f = this.g.world.firePos, a = Math.random() * Math.PI * 2;
    p.set(f.x + Math.cos(a) * r, 0, f.z + Math.sin(a) * r);
    this.g.world.resolve(p, 0.4);
    p.y = heightAt(p.x, p.z);
  }

  /* ------------------------------------------------------------ the presence */

  update(dt: number): void {
    const g = this.g;
    this.t += dt;
    if ((this.checkT -= dt) <= 0) {
      this.checkT = CHECK_EVERY;
      // Only look when nothing else is going on, so it never interrupts a lesson, a fight or a cutscene.
      if (g.handsFree() || this.fig) {
        this.ills = this.diagnose();
        if (this.ills.length && !this.want && g.handsFree()) this.summon();
        else if (!this.ills.length && this.want && !g.talking()) this.want = false;
      }
    }
    // Walked a long way off: it is beside you again.
    if (this.want && this.fig && g.handsFree() && this.pos.distanceTo(g.ppos) > 45) this.place();
    this.fade = THREE.MathUtils.clamp(this.fade + (this.want ? dt / 1.6 : -dt / 2.2), 0, 1);
    if (!this.fig) return;
    if (this.fade === 0 && !this.want) { this.dispose(); return; }
    const k = this.fade * (0.82 + 0.18 * Math.sin(this.t * 1.7));
    this.fig.visible = !g.interior;
    this.fig.position.set(this.pos.x, this.pos.y + 0.12 + Math.sin(this.t * 0.9) * 0.06, this.pos.z);
    const r = this.rig!;
    r.root.rotation.y = Math.atan2(g.ppos.x - this.pos.x, g.ppos.z - this.pos.z);
    M.animateHuman(r, 0, 0, dt, 0, {});
    (this.mats[0] as THREE.MeshBasicMaterial).opacity = 0.55 * k;
    (this.beam!.material as THREE.ShaderMaterial).uniforms.k.value = k;
    (this.motes!.material as THREE.PointsMaterial).opacity = 0.9 * k;
    this.light!.intensity = 9 * k;
    const p = this.motes!.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      let y = p.getY(i) + dt * (0.35 + (i % 5) * 0.08);
      if (y > 3.2) y = 0;
      p.setY(i, y);
    }
    p.needsUpdate = true;
    if (this.want && Math.random() < dt * 4) g.spark(this.pos.clone().setY(this.pos.y + 0.3 + Math.random() * 1.6), 0xfff2c8, 1);
  }

  interactions(cand: Cand): void {
    if (!this.want || !this.fig || this.fade < 0.5 || this.g.interior) return;
    // Outranks a kiln or a passer-by it happens to stand beside: it came for you.
    cand(this.pos.distanceTo(this.g.ppos) - 6, 3.4 - 6, () => ({ id: 'presence', label: 'Face the presence', action: () => this.open() }), 'presence');
  }

  /** On the compass while it waits for you. */
  marks(): [string, number, number, boolean][] { return this.want ? [['Presence', this.pos.x, this.pos.z, false]] : []; }

  private summon(): void {
    const g = this.g;
    this.want = true;
    if (!this.fig) this.build();
    this.place();
    g.sound.play('drone', { vol: 0.6 });
    g.ui.toast('The air beside you goes still and bright, and every sound in the valley stops at once. <b>Something here has come undone, and something has come to mend it.</b> Walk up to the light.', 'big');
  }

  /** Stand a few steps off to your side, where you will see it turning. */
  private place(): void {
    const g = this.g, side = Math.random() < 0.5 ? 1 : -1;
    const a = g.pface + side * 0.9;
    this.pos.set(g.ppos.x + Math.sin(a) * 4, 0, g.ppos.z + Math.cos(a) * 4);
    g.world.resolve(this.pos, 0.5);
    this.pos.y = heightAt(this.pos.x, this.pos.z);
  }

  private open(): void {
    const g = this.g;
    this.ills = this.diagnose();
    g.modal = true;
    g.guest = { pos: this.pos, rig: this.rig! };
    g.sound.play('chime', { vol: 0.7 });
    if (!this.ills.length) {
      g.ui.openDialogue('The presence', 'It looks at you for a long time. <i>"It has come right on its own."</i> The light thins, and it is gone.', [{ label: 'Leave', fn: () => { this.want = false; g.closeDialogue(); } }]);
      return;
    }
    const text = 'It has no face you can hold on to. It is older than the valley, and it is not from your century or any other. '
      + 'When it speaks it is in your own voice, from just behind your eyes.<br><br>'
      + '<i>"This thread has knotted. I can untie it."</i><br><br>'
      + this.ills.map((a) => `◇ ${a.sign}`).join('<br>');
    const opts = [
      { label: this.ills.length > 1 ? 'Let it mend everything' : 'Let it mend this', fn: () => this.mend(this.ills) },
      ...(this.ills.length > 1 ? this.ills.map((a) => ({ label: `Only: ${a.sign.split(/[.,(]/)[0]}`, fn: () => this.mend([a]) })) : []),
      { label: 'Not yet <small>(it will wait)</small>', fn: () => g.closeDialogue() },
    ];
    g.ui.openDialogue('The presence', text, opts);
  }

  private mend(list: Ailment[]): void {
    const g = this.g;
    const said = list.map((a) => a.mend());
    this.ills = this.diagnose();
    g.sound.play('chime', { vol: 0.9 });
    for (let i = 0; i < 40; i++) g.spark(this.pos.clone().setY(this.pos.y + Math.random() * 2), 0xfff2c8, 2);
    const left = this.ills.length;
    g.ui.openDialogue('The presence', `${said.join('<br><br>')}<br><br>${left ? '<i>"There is more. I will wait."</i>' : 'The light folds in on itself and is gone. The valley is as it was, except that it can go on now.'}`, [
      { label: left ? 'Back' : 'Leave', fn: () => { if (left) this.open(); else { this.want = false; g.closeDialogue(); g.autosave(true); } } },
    ]);
  }

  /* ------------------------------------------------------------ how it looks */

  /** A human shape made of light standing in a pale column, with motes rising through it. */
  private build(): void {
    const fig = new THREE.Group();
    const glowMat = new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const rig = M.makeLightFigure(glowMat);
    fig.add(rig.root);

    const beamMat = new THREE.ShaderMaterial({
      uniforms: { k: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 w=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-w.xyz); gl_Position=projectionMatrix*w; }',
      fragmentShader: 'uniform float k; varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ float face=abs(dot(vN,vV)); float a=pow(1.-vUv.y,3.)*smoothstep(0.,.03,vUv.y)*pow(face,4.); gl_FragColor=vec4(vec3(1.,.9,.72)*a*k*0.35,1.); }',
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 22, 28, 1, true), beamMat);
    beam.position.y = 11;
    fig.add(beam);

    const n = 60, pts = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * 0.9;
      pts.set([Math.cos(a) * r, Math.random() * 3.2, Math.sin(a) * r], i * 3);
    }
    const mg = new THREE.BufferGeometry();
    mg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    const motes = new THREE.Points(mg, new THREE.PointsMaterial({ color: 0xfff4d8, size: 0.05, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    fig.add(motes);

    const light = new THREE.PointLight(0xffe6b8, 0, 12, 1.6);
    light.position.y = 1.4;
    fig.add(light);

    this.g.outdoor.add(fig);
    Object.assign(this, { fig, rig, beam, motes, light, mats: [glowMat] });
  }

  private dispose(): void {
    const fig = this.fig!;
    fig.removeFromParent();
    this.beam!.geometry.dispose();
    (this.beam!.material as THREE.Material).dispose();
    this.motes!.geometry.dispose();
    (this.motes!.material as THREE.Material).dispose();
    for (const m of this.mats) m.dispose();
    this.fig = this.rig = this.beam = this.motes = this.light = null;
    this.mats = [];
  }
}
