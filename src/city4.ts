/**
 * The rest of Epoch IV, around the raid in epoch4.ts: the house of tablets and the fire in it, the refugees at the
 * breach, the well, the simplified script, Might and the offer of command, and the years from 1177 to 430 BCE.
 *
 * `Siege` owns one of these and calls it from its own setup, update and interactions. What has happened is kept on
 * Game (`house`, `fired`, `refugees`, `well`, `letters`, `might`, `command`) so that saves pick it up by name.
 */
import { toLocal } from './crossing';
import * as THREE from 'three';
import * as M from './models';
import { heightAt, smoothstep, ARC, BAY, LAKE, WATER_Y } from './noise';
import { WALL_R, type Siege } from './epoch4';
import { here } from './place';
import type { Cand, Errand, Game, Npc } from './game';

const TAU = Math.PI * 2;
export const TRUST_SIGNS = 40;
/** Might at which the guard asks you to lead it. */
export const MIGHT_COMMAND = 50;
/** Seconds the house of tablets burns if nobody does anything, and once you have told them to let it. */
const BURN = 90, BURN_LET = 14;
const LETTER_TIME = 32; // seconds for the letters to reach one more person
const DRAW_TIME = 24;   // seconds between people coming to the well

/** `Game.house`. */
export const HOUSE = { whole: 0, burning: 1, saved: 2, ash: 3, raked: 4 } as const;
/** `Game.refugees`. */
export const REF = { none: 0, waiting: 1, in: 2, fed: 3, away: 4 } as const;

/** What the closing years build besides houses, by the name a save keeps it under (Game.placeMade). */
export const MADE = {
  council: M.makeCouncil, barracks: M.makeBarracks, trophy: M.makeTrophy, stele: M.makeStele,
  forge: () => { const b = M.makeBloomery(); (b.userData.mouth as THREE.Object3D).visible = true; return b; },
};

interface Refugee {
  rig: M.HumanRig; pos: THREE.Vector3; face: number; walkT: number; path: THREE.Vector3[]; wait: number;
  /** Sitting down, eased; and whether they want to. */
  squat: number; sit: boolean; speed: number; name?: string;
  /** Talking to you, eased. */
  talk?: number;
}

/** The two who speak for them: they become townspeople if you let them in. */
const LEADERS: [string, number, number, number, boolean][] = [
  ['Kerowo', 0xb98557, 0x6e6a62, 0x8a8078, true],
  ['Aleka', 0xc48a5e, 0x75604e, 0x2a1e16, false],
];

export class City4 {
  /** The house of tablets: where it stands, how wide it is, and the ground in front of its door. */
  site: { pos: THREE.Vector3; r: number; yaw: number; scale: number; whole: THREE.Object3D; ruin: THREE.Group; front: THREE.Vector3 } | null = null;
  private blaze = M.makeBlaze();
  private light = new THREE.PointLight(0xff9040, 0, 40, 1.4);
  private burnT = 0;
  /** 0..1: how big the fire looks. */
  heat = 0;
  private letBurn = false;
  private crowdT = 0;

  wellPos = new THREE.Vector3();
  private wellHint = new THREE.Group();
  private pit!: THREE.Object3D;
  private wellObj!: THREE.Object3D;
  private drawT = 10;

  refugees: Refugee[] = [];
  private refT = 0;
  private greeted = false;
  private letterT = 0;
  private offerT = 0;

  constructor(private g: Game, private siege: Siege) {}

  /* ------------------------------------------------------------ the place */

  /** Behind the epoch's opening fade (it adds a light). */
  setup(): void {
    const g = this.g, w = g.world, f = w.firePos;
    // The house of tablets the last age left behind. Under a temple, or if nobody learned to write, a smaller one.
    const m = g.monument;
    if (m && !m.asc) this.placeHouse(m.pos, m.r, m.yaw, m.scale, m.obj);
    else {
      const was = g.recall('tablets');
      const sizes = was ? [[was.r!, was.s!]] : g.rebuilding ? [] : [[5.2, 0.62], [4.6, 0.55], [4, 0.48]];
      for (const [r, s] of sizes) {
        const sp = was ? [was.x, was.z] : g.hutSpot(10, 46, r);
        if (!sp) continue;
        g.log('tablets', sp[0], sp[1], { r, s });
        const yaw = Math.atan2(f.x - sp[0], f.z - sp[1]);
        const pos = new THREE.Vector3(sp[0], heightAt(sp[0], sp[1]) - 0.1, sp[1]);
        const obj = new THREE.Group();
        const a = M.makeArchive(g.rng);
        a.scale.setScalar(s);
        obj.add(a);
        obj.position.copy(pos);
        obj.rotation.y = yaw;
        g.outdoor.add(obj);
        w.statics.add(obj);
        w.block(sp[0], sp[1], r * 0.9);
        w.clearPickups(sp[0], sp[1], r + 1);
        this.placeHouse(pos, r, yaw, s, obj);
        break;
      }
    }
    this.blaze.visible = false;
    g.outdoor.add(this.blaze, this.light);

    // The well's place: the one patch in the city that is still green.
    const dug = g.recall('well');
    const sp = dug ? [dug.x, dug.z] : g.hutSpot(7, 22, 2.6) ?? g.hutSpot(7, 44, 2.2) ?? [f.x + 7, f.z + 7];
    g.log('well', sp[0], sp[1]);
    this.wellPos.set(sp[0], heightAt(sp[0], sp[1]), sp[1]);
    w.addSoft(sp[0], sp[1], 2.2);
    w.clearPickups(sp[0], sp[1], 2.5);
    for (let i = 0; i < 4; i++) {
      const b = M.makeBush(g.rng), a = (i / 4) * TAU + 0.4, x = sp[0] + Math.cos(a) * 1.5, z = sp[1] + Math.sin(a) * 1.5;
      b.position.set(x, heightAt(x, z), z);
      b.scale.setScalar(0.45 + g.rng() * 0.2);
      this.wellHint.add(b);
    }
    this.pit = new THREE.Group().add(M.makeWellPit());
    this.wellObj = new THREE.Group().add(M.makeWell());
    for (const o of [this.pit, this.wellObj]) {
      o.position.copy(this.wellPos);
      o.rotation.y = Math.atan2(f.x - sp[0], f.z - sp[1]);
      o.visible = false;
    }
    g.outdoor.add(this.wellHint, this.pit, this.wellObj);
  }

  private placeHouse(pos: THREE.Vector3, r: number, yaw: number, scale: number, whole: THREE.Object3D): void {
    const g = this.g, ruin = new THREE.Group(), model = M.makeArchiveRuin();
    model.scale.setScalar(scale);
    ruin.add(model);
    ruin.position.copy(pos);
    ruin.rotation.y = yaw;
    ruin.visible = false;
    g.outdoor.add(ruin);
    g.world.statics.add(ruin);
    const d = r * 0.9 + 1.4;
    const front = new THREE.Vector3(pos.x + Math.sin(yaw) * d, 0, pos.z + Math.cos(yaw) * d);
    front.y = heightAt(front.x, front.z);
    this.site = { pos: pos.clone(), r: r * 0.9, yaw, scale, whole, ruin, front };
    this.blaze.position.copy(pos);
    this.blaze.rotation.y = yaw;
    this.blaze.scale.setScalar(scale);
    this.light.position.set(front.x, pos.y + 5, front.z);
  }

  /** Put everything back after loading a save. */
  restore(): void {
    const g = this.g;
    if (g.house >= HOUSE.ash) this.collapse();
    this.showWell(false);
    if (g.refugees === REF.waiting) this.refugeesArrive(true);
  }

  /** Before a save's people are laid over the town: the two who were let in have to exist. */
  admitted(): void {
    LEADERS.forEach((l, i) => this.g.addNpc(...l, new THREE.Vector3(this.g.world.firePos.x + 4 + i, 0, this.g.world.firePos.z + 4)));
    for (let i = 0; i < 4; i++) this.g.addVillager(this.door(), false);
  }

  private door(): THREE.Vector3 {
    const h = this.g.huts;
    return h.length ? h[Math.floor(Math.random() * h.length)].door : this.g.world.camp;
  }

  /** Epoch V: nobody is waiting at the wall, and the well is only a well. */
  retire(): void {
    for (const r of this.refugees) r.rig.root.removeFromParent();
    this.refugees = [];
    this.wellHint.visible = false;
    if (this.g.well === 3) this.showWell(false);
    this.light.intensity = 0;
  }

  burning(): boolean { return this.g.house === HOUSE.burning; }

  /* ------------------------------------------------------------ people doing things */

  /** Send the `n` nearest people with nothing better to do to stand around `at`. */
  call(at: THREE.Vector3, n: number, ring: number, e: Partial<Errand>, pick?: (o: Npc) => boolean, first?: Npc): Npc[] {
    const g = this.g;
    const free = g.npcs.filter((o) => o.task === 'wander' && o !== g.dialogueNpc && !o.inside && o.rig.root.visible && o !== g.rival?.n && (pick ? pick(o) : true))
      .sort((a, b) => +(b === first) - +(a === first) || a.pos.distanceTo(at) - b.pos.distanceTo(at)).slice(0, n);
    const base = Math.atan2(g.ppos.x - at.x, g.ppos.z - at.z);
    const route = free.length ? g.siege!.routeTo(at, ring + 1) : undefined;
    free.forEach((o, i) => {
      const a = base + (i % 2 ? 1 : -1) * (0.55 + Math.floor(i / 2) * 0.5);
      o.task = 'errand';
      o.target = null;
      o.errand = { to: new THREE.Vector3(at.x + Math.sin(a) * ring, 0, at.z + Math.cos(a) * ring), look: at, t: 20, route, ...e };
    });
    return free;
  }

  /** People on an errand around `at`. */
  private crew(at: THREE.Vector3): Npc[] { return this.g.npcs.filter((n) => n.task === 'errand' && n.errand?.look === at); }
  private dismiss(at: THREE.Vector3): void { for (const n of this.crew(at)) if (n.errand) n.errand.t = Math.min(n.errand.t, Math.random() * 3); }
  private scribe(): Npc | undefined { return this.g.npcs.find((n) => n.role === 'scribe'); }

  /* ------------------------------------------------------------ things to do */

  interactions(cand: Cand): void {
    const g = this.g, inv = g.inv, pos = g.ppos, s = this.site;
    if (s && g.met) {
      const d = pos.distanceTo(s.pos) - s.r;
      const kept = g.archive ? `${g.archive} records` : 'the old records';
      if (d < 3.4 && g.house === HOUSE.burning && !this.letBurn) {
        cand(d - 2.5, 1, () => ({
          id: 'archive', label: 'Form a line from the water jars and put the fire out', hold: 4, act: 'toss',
          action: () => this.douse(),
          alt: { label: 'Hold them back, and let it burn', action: () => this.allowBurn() },
        }), 'archive');
      } else if (d < 2.8 && g.house === HOUSE.ash) {
        cand(d - 2.5, 1, () => ({ id: 'archive', label: 'Rake the tablets out of the ashes', hold: 3, act: 'dig', action: () => this.rake() }), 'archive');
      } else if (d < 2.6 && !g.fired && (g.house === HOUSE.whole || g.house === HOUSE.saved)) {
        cand(d - 1, 1.6, () => ({
          id: 'archive', label: `Bake the tablets hard in a slow fire (${kept})`, hold: 3, act: 'cook',
          disabled: inv.stick >= 3 ? undefined : `needs 3 sticks (${inv.stick}/3)`,
          action: () => this.bake(),
        }), 'archive');
      }
    }
    if (g.met && g.well < 3) {
      const d = pos.distanceTo(this.wellPos);
      if (d < 3.4) cand(d - 2.6, 0.8, () => { // people hauling earth stand close: the hole outranks them
        if (g.well < 2) {
          return {
            id: 'well', label: g.well ? 'Dig deeper, down to the water' : 'Dig for water: the ground is still green here', hold: 3.5, act: 'dig',
            disabled: inv.digstick ? undefined : 'needs a digging stick (C with 1 stick + 1 flint)', action: () => this.dig(),
          };
        }
        const ok = inv.stick >= 3 && inv.clay >= 2;
        return {
          id: 'well', label: 'Line the shaft and set a beam over it', hold: 3, act: 'build',
          disabled: ok ? undefined : `needs 3 sticks + 2 clay (${Math.min(inv.stick, 3)}/3, ${Math.min(inv.clay, 2)}/2)`, action: () => this.finishWell(),
        };
      }, 'well');
    }
    if (g.refugees === REF.waiting) {
      const r = this.refugees[0], d = r ? r.pos.distanceTo(pos) : 99;
      if (d < 3) cand(d - 0.4, 2.6, () => ({ id: 'refugees', label: `Talk to ${LEADERS[0][0]}`, action: () => this.parley() }), 'refugees');
    }
  }

  /* ------------------------------------------------------------ the house of tablets */

  /** A raider has got a torch under the eaves. */
  ignite(): void {
    const g = this.g;
    if (!this.site || g.house !== HOUSE.whole) return;
    g.house = HOUSE.burning;
    this.burnT = 0;
    this.heat = 0.05;
    this.letBurn = false;
    this.blaze.visible = true;
    for (let i = 0; i < 24; i++) g.spark(this.site.front, i % 2 ? 0xff7a2a : 0xffd080, 1);
    g.ui.toast('A raider has put his torch to the <b>house of tablets</b>. Everything the city has ever written down is in there.', 'big');
  }

  /** The raid is over and the house is still alight. */
  afterRaid(): void {
    const g = this.g;
    if (g.house !== HOUSE.burning) return;
    this.crowdT = 2;
    g.later(() => {
      if (g.house === HOUSE.burning && !this.letBurn) g.ui.toast(`<b>The house of tablets is burning.</b> ${this.scribe()?.name ?? 'Someone'} is running toward it. Put it out, or think about what is in there: <i>unbaked clay, and a very hot fire.</i>`, 'big');
    }, 5200);
  }

  private douse(): void {
    const g = this.g, s = this.site!, name = this.scribe()?.name ?? 'The storekeeper';
    g.house = HOUSE.saved;
    const lost = g.fired ? 0 : Math.ceil(g.archive / 2);
    g.archive -= lost;
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 8);
    for (let i = 0; i < 30; i++) g.spark(s.front, 0xd8e4ea, 0);
    g.ui.toast(lost
      ? `Jar after jar, hand to hand, until it only smokes. The house stands. But the tablets were never baked, and half of them are <b>mud again</b>. ${name} tries to read one, and it comes apart in their fingers. <b>(−${lost} records)</b>`
      : 'Jar after jar, hand to hand, until it only smokes. The house stands, and the tablets you baked are wet, black, and perfectly readable.', 'big');
    this.dismiss(s.pos);
  }

  private allowBurn(): void {
    const g = this.g, s = this.site!, name = this.scribe()?.name;
    this.letBurn = true;
    this.burnT = 0;
    if (g.path === 'wanderer') g.trust = Math.max(0, g.trust - 6);
    for (const n of this.crew(s.pos)) if (n.errand) { n.errand.t = BURN_LET + 8; n.errand.fear = 0.5; if (n.role === 'scribe') n.errand.kneel = 1; }
    g.ui.toast(`You stand across the path with your arms out, and nobody gets past you. ${name ? `${name} goes down on their knees. "That is <i>everything</i>. That is everyone we ever were!"` : 'They stare at you as if you had lit it yourself.'} You cannot explain a kiln to them now.${g.path === 'wanderer' ? ' <b>(−6 Trust)</b>' : ''}`, 'big');
  }

  private collapse(): void {
    const s = this.site;
    if (!s) return;
    s.whole.visible = false;
    s.ruin.visible = true;
  }

  private rake(): void {
    const g = this.g, s = this.site!, name = this.scribe()?.name;
    g.house = HOUSE.raked;
    g.fired = true;
    g.divergence += 4;
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 18);
    else g.addAwe(8);
    for (let i = 0; i < 26; i++) g.spark(s.front, i % 2 ? 0xb4552e : 0x8a8278, 1);
    g.ui.toast(`You pull one out, knock the ash off, and hit it with a stone. <b>It rings.</b> The fire has baked every tablet as hard as a pot, and every mark is still sharp. ${g.archive ? `<b>All ${g.archive} records, for good.</b>` : ''} Across the sea, this is how most of them will be found, three thousand years from now.`, 'big');
    const sc = this.scribe();
    if (sc && sc.task !== 'battle' && !sc.inside) {
      g.approach(sc, `${name} has a tablet in both hands, still warm, and reads it twice. "It was mud. You could have rubbed it out with a thumb." A long look at you. "You knew. You stood there and let me scream at you, and you <i>knew</i>."`);
    }
    this.dismiss(s.pos);
  }

  private bake(): void {
    const g = this.g, s = this.site!;
    g.inv.stick -= 3;
    g.fired = true;
    g.divergence += 5;
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 5);
    g.refreshHeld();
    for (let i = 0; i < 16; i++) g.spark(s.front, i % 2 ? 0xff7a2a : 0x77706a, 0);
    g.ui.toast('You stack the tablets like pots, bank the fire round them, and wait. They come out red and ringing. <b>Nothing will ever rub these out.</b> Water will not, and fire has already tried.', 'big');
    const sc = this.scribe();
    if (sc?.task === 'wander' && !sc.inside) g.approach(sc, `${sc.name} raps a baked tablet with a knuckle, and then raps it again, for the sound. "So if I write something <i>wrong</i> on one of these…" They go a little pale.`);
  }

  private updateHouse(dt: number): void {
    const g = this.g, s = this.site;
    if (!s) return;
    const on = g.house === HOUSE.burning;
    const now = g.elapsed;
    if (on) {
      // While the fighting lasts it only takes hold; the choice comes afterwards.
      this.burnT += siegeSlow(this.siege.alarm, this.burnT) ? 0 : dt;
      const len = this.letBurn ? BURN_LET : BURN;
      const want = this.siege.alarm ? 0.55 : this.letBurn ? 1.25 : 0.9;
      this.heat += (want - this.heat) * Math.min(1, dt * 0.5);
      if (!this.siege.alarm) {
        this.crowdT -= dt;
        if (this.crowdT <= 0) {
          this.crowdT = 2.5;
          // The scribe comes whoever is nearer: it is their life's work in there (and the toast has said they are running to it).
          const crew = this.crew(s.pos), sc = this.scribe(), lack = !!sc && !crew.includes(sc);
          if (crew.length < 5 || lack) {
            const full = crew.length >= 5; // then only the scribe, one more
            for (const n of this.call(s.pos, full ? 1 : 5 - crew.length, s.r + 3.2, { t: len, run: true, fear: 0.35 }, full ? (o) => o === sc : undefined, sc)) if (n.role === 'scribe' && n.errand) n.errand.fear = 1;
          }
        }
        const work = g.working('archive');
        for (const n of this.crew(s.pos)) if (n.errand) n.errand.act = work ? 'toss' : undefined;
        if (work && Math.random() < dt * 30) {
          const p = s.front.clone();
          p.y -= 2;
          g.spark(p, 0x9fd0ea, 3);
        }
      }
      if (this.burnT >= len) {
        g.house = HOUSE.ash;
        this.collapse();
        for (let i = 0; i < 60; i++) g.spark(s.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * s.r * 1.6, Math.random() * 2, (Math.random() - 0.5) * s.r)), i % 3 ? 0xff7a2a : 0x4a4440, 1);
        for (const n of this.crew(s.pos)) if (n.errand) { n.errand.t = 30; n.errand.fear = 0; }
        g.ui.toast('The roof goes, and the walls after it. When the sparks settle there is a heap of grey ash with something <b>red</b> in it.', 'big');
      }
    } else this.heat = Math.max(0, this.heat - dt * (g.house === HOUSE.ash ? 0.12 : 0.6));
    if (g.interior) return;
    this.blaze.visible = this.heat > 0.01;
    this.blaze.children.forEach((f, i) => {
      const k = Math.max(0.01, Math.min(1.3, this.heat * 1.5 - (i % 3) * 0.14)) * (g.house === HOUSE.ash ? 0.5 : 1);
      f.scale.set(k * (0.9 + 0.13 * Math.sin(now * 9 + i * 1.7)), k * (0.95 + 0.22 * Math.sin(now * 13 + i * 2.3)), k * (0.9 + 0.13 * Math.sin(now * 8 + i)));
      if (g.house === HOUSE.ash) f.position.y = Math.min(f.position.y, 0.2);
    });
    this.light.intensity = Math.min(1, this.heat) * (g.isNight() ? 1 : 0.22) * (60 + 9 * Math.sin(now * 12) + 6 * Math.sin(now * 7.7));
    if (this.heat > 0.05 && Math.random() < dt * 26 * this.heat) {
      const p = s.pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * s.r * 1.4, 2.4 * s.scale + Math.random() * 2, (Math.random() - 0.5) * s.r));
      g.spark(p, Math.random() < 0.55 ? 0x5a544e : 0xffa040, 0);
    }
    // The ash cools, but not quickly.
    if (g.house === HOUSE.ash && Math.random() < dt * 4) g.spark(s.pos.clone().setY(s.pos.y + 0.3), 0x77706a, 0);
  }

  /* ------------------------------------------------------------ the well */

  private showWell(grow: boolean): void {
    const g = this.g, n = g.well;
    this.wellHint.visible = n === 0;
    const was = [this.pit.visible, this.wellObj.visible];
    this.pit.visible = n === 1 || n === 2;
    this.wellObj.visible = n === 3;
    if (n && !this.blocked) { g.world.block(this.wellPos.x, this.wellPos.z, 1.05); this.blocked = true; }
    if (grow && this.pit.visible && !was[0]) g.grow(this.pit);
    if (grow && this.wellObj.visible && !was[1]) g.grow(this.wellObj);
  }
  private blocked = false;

  private dig(): void {
    const g = this.g;
    g.well++;
    this.showWell(true);
    for (let i = 0; i < 20; i++) g.spark(this.wellPos, g.well === 1 ? 0x7a5c3e : 0x3a2c20, 1);
    if (g.well === 1) {
      const help = this.call(this.wellPos, 2, 2.4, { t: 26, act: 'dig' });
      g.ui.toast(`Dust, then gravel, then a band of grey clay. ${help.length ? `${help.map((n) => n.name).join(' and ')} come${help.length === 1 ? 's' : ''} over to see what you are burying, and start${help.length === 1 ? 's' : ''} hauling earth.` : ''} <b>It is cooler down here. Keep going.</b>`);
    } else {
      this.call(this.wellPos, 2, 2.4, { t: 20, act: 'pull' });
      g.ui.toast('At three times your own height the clay turns dark, then shines, and then <b>there is water round your ankles</b>. Line the shaft before it falls in: 3 sticks and 2 clay.', 'big');
    }
  }

  private finishWell(): void {
    const g = this.g;
    g.inv.stick -= 3;
    g.inv.clay -= 2;
    g.well = 3;
    this.showWell(true);
    this.drawT = 4;
    g.divergence += 3;
    if (g.path === 'wanderer') g.trust = Math.min(100, g.trust + 8);
    else g.dependence += 2;
    g.refreshHeld();
    g.ui.toast('The first bucket comes up brown, the second grey, and the third clear and so cold it hurts. <b>The city has a well.</b> Let the rain stay away: the fields will drink from this.', 'big');
  }

  private updateWell(dt: number): void {
    const g = this.g;
    if (g.well < 3 || g.isNight() || (this.drawT -= dt) > 0) return;
    this.drawT = DRAW_TIME;
    for (const n of this.call(this.wellPos, 1, 1.75, { t: 9, act: 'pull' }, (o) => o.role !== 'soldier' && o.role !== 'ironsmith')) n.errand!.carry = 'pot';
  }

  /* ------------------------------------------------------------ the letters */

  private updateLetters(dt: number): void {
    const g = this.g;
    if (!g.letters || g.letters >= g.npcs.length || g.isNight()) return;
    if ((this.letterT += dt) < LETTER_TIME) return;
    const sc = this.scribe();
    if (!sc || sc.task !== 'wander' || sc.inside) return;
    const [n] = this.call(sc.pos.clone(), 1, 1.5, { t: 9, act: 'write', carry: 'tablet' }, (o) => o.role !== 'scribe');
    if (!n) return;
    this.letterT = 0;
    sc.task = 'errand';
    sc.errand = { to: sc.pos.clone(), look: n.pos, t: 11, act: 'orate' };
    g.letters++;
    if (g.letters <= 3) {
      g.ui.toast([
        `${n.name} has scratched something on a potsherd and holds it up. It says <b>${n.name.toUpperCase()}</b>. They cannot stop looking at it.`,
        `${n.name} learned the letters in an afternoon. It takes ${LEARN_OLD} to learn the old signs. <b>(${g.letters} can read)</b>`,
      ][g.letters === 2 ? 0 : 1]);
    }
  }

  /* ------------------------------------------------------------ refugees */

  /** Six people on the road from a city that is not there any more. */
  private refugeesArrive(already: boolean): void {
    const g = this.g, s = this.siege;
    g.refugees = REF.waiting;
    const people: [number, number, number, boolean, number][] = [
      [0xa67248, 0x6a5a4a, 0x1e1712, false, 0.62], [0xb07a52, 0x7a6e60, 0x3a2618, false, 0.92], [0x9c6a45, 0x5c5248, 0x8a8078, true, 0.95], [0xc48a5e, 0x80705c, 0x2a1e16, false, 0.7],
    ];
    const all = [...LEADERS.map((l) => [l[1], l[2], l[3], l[4], l[4] ? 0.97 : 0.92] as [number, number, number, boolean, number]), ...people];
    all.forEach(([skin, fur, hair, beard, scale], i) => {
      const rig = M.makeHuman({ skin, fur, hair, beard, female: !beard, scale });
      const side = ((i % 3) - 1) * 1.7 + (i > 2 ? 0.7 : 0), back = 5.5 + (i ? 1.2 : 0) + Math.floor(i / 3) * 1.8;
      const to = s.breach.clone().addScaledVector(s.out, back).addScaledVector(s.along, side);
      g.world.resolve(to, 0.5);
      const pos = already ? to.clone() : s.breach.clone().addScaledVector(s.out, back + 34).addScaledVector(s.along, side * 1.2);
      g.world.resolve(pos, 0.5);
      if (i === 1) M.setHeld(rig, 'pot');
      if (i === 4) M.setHeld(rig, 'stick');
      g.outdoor.add(rig.root);
      this.refugees.push({ rig, pos, face: Math.atan2(-s.out.x, -s.out.z), walkT: i * 1.3, path: already ? [] : [to], wait: 0, squat: already && i ? 1 : 0, sit: i > 0, speed: 1.35 + (i % 3) * 0.08, name: LEADERS[i]?.[0] });
    });
    if (already) return;
    g.ui.toast('There are people on the shore road. No ships, no shields: <b>six of them, walking very slowly</b>, and one is being half carried. They are coming to the breach.', 'big');
    // Someone has to go and look, and then others do.
    this.call(s.breach, 3, 1, { t: 60 }).forEach((n, i) => {
      const to = s.breach.clone().addScaledVector(s.out, -2.6).addScaledVector(s.along, (i - 1) * 1.4);
      n.errand!.to = to;
    });
  }

  private stepTo = new THREE.Vector3();
  private updateRefugees(dt: number): void {
    const g = this.g, s = this.siege;
    if (g.refugees === REF.none) {
      if (!g.raided || !g.feasted || g.isNight() || g.phase > 0.55 || (this.refT += dt) < 14) return;
      this.refugeesArrive(false);
      return;
    }
    for (let i = this.refugees.length - 1; i >= 0; i--) {
      const r = this.refugees[i];
      let moving = false;
      const to = r.path[0];
      if (to && (r.wait -= dt) <= 0) {
        if (r.squat > 0.25) r.squat = Math.max(0, r.squat - dt * 1.2); // up off the ground first
        else {
          const left = Math.hypot(to.x - r.pos.x, to.z - r.pos.z), on = g.world.nav.steer(r, r.pos, to, this.stepTo);
          const dx = this.stepTo.x - r.pos.x, dz = this.stepTo.z - r.pos.z, d = Math.hypot(dx, dz) || 1;
          if (left < 0.35 || !on) r.path.shift();
          else {
            const k = Math.min(d, r.speed * dt) / d;
            r.pos.x += dx * k; r.pos.z += dz * k;
            r.face = turn(r.face, Math.atan2(dx, dz), 5 * dt);
            r.walkT += dt * r.speed * 1.8;
            moving = true;
          }
        }
      } else if (!to) {
        const near = g.ppos.distanceTo(r.pos) < 9;
        const at = near ? g.ppos : s.breach;
        r.face = turn(r.face, Math.atan2(at.x - r.pos.x, at.z - r.pos.z), 2.5 * dt);
        r.squat += ((r.sit && g.refugees === REF.waiting ? 1 : 0) - r.squat) * (1 - Math.exp(-dt * 2));
      }
      if (moving) g.world.resolve(r.pos, 0.35);
      r.pos.y = heightAt(r.pos.x, r.pos.z);
      r.rig.root.position.copy(r.pos);
      r.rig.root.rotation.y = r.face;
      const talking = g.guest === r;
      r.talk = (r.talk ?? 0) + ((talking ? 1 : 0) - (r.talk ?? 0)) * (1 - Math.exp(-dt * 5));
      M.animateHuman(r.rig, r.walkT, moving ? 1 : 0, dt, 0, { talk: r.talk * 0.8, kneel: g.path === 'ascendant' ? r.talk : 0, squat: r.squat, tired: moving ? 0 : r.sit ? 0 : 0.5 });
      if (g.refugees > REF.waiting && !to) {
        if (g.refugees === REF.in) this.settle(r, i);
        else if (r.pos.distanceTo(g.ppos) > 40) { r.rig.root.removeFromParent(); this.refugees.splice(i, 1); }
      }
    }
    // They do not wait to be noticed: the one in front comes to you.
    const k = this.refugees[0];
    if (g.refugees === REF.waiting && k && !this.greeted) {
      const d = k.pos.distanceTo(g.ppos);
      if (d < 12 && !k.path.length && s.dist(g.ppos) > WALL_R - 8) {
        if (d > 2.4) k.path = [g.ppos.clone().add(k.pos.clone().sub(g.ppos).setY(0).normalize().multiplyScalar(1.9))];
        else if (g.handsFree()) { this.greeted = true; this.parley(); }
      }
    }
  }

  private parley(): void {
    const g = this.g, wand = g.path === 'wanderer';
    g.modal = true;
    g.guest = this.refugees[0] ?? null;
    const feed = 12, send = 6;
    g.ui.openDialogue(`${LEADERS[0][0]} — from across the sea`, `${LEADERS[0][0]} stays on his feet, barely. "We had a city. It had a king, and a wall higher than yours, and forty men who could write. <b>It burned in one night.</b> ${LEADERS[1][0]} carried the lists out. There is nobody left who can read them." Behind him a child is asleep sitting up.${wand ? '' : ' He looks at the way the others look at you, and goes down on one knee.'}`, [
      {
        label: `Bring them in <small>(food −${feed}; more hands, and some will resent it)</small>`, fn: () => {
          g.closeDialogue();
          g.refugees = REF.in;
          g.food = Math.max(0, g.food - feed);
          g.envy = Math.min(100, g.envy + 10);
          g.divergence += 3;
          g.addMight(-2);
          if (wand) g.trust = Math.min(100, g.trust + 6);
          else g.dependence += 3;
          const b = this.siege.breach, o = this.siege.out;
          this.refugees.forEach((r, i) => {
            r.wait = i * 0.7;
            r.path = [b.clone().addScaledVector(o, 2.5), b.clone().addScaledVector(o, -3), b.clone().addScaledVector(o, -8).addScaledVector(this.siege.along, (i % 3) - 1)];
          });
          g.ui.toast(`"Then come in," you say, and nobody moves, because they did not expect it. Then ${LEADERS[1][0]} starts to cry. <b>Six more mouths, and six more pairs of hands.</b> Behind you somebody mutters about the grain.`, 'big');
        },
      },
      {
        label: `Give them grain for the road <small>(${send} grain from the store)</small>`, disabled: g.granary >= send ? undefined : `needs ${send} grain in the store`, fn: () => {
          g.closeDialogue();
          g.refugees = REF.fed;
          g.granary -= send;
          g.divergence += 1;
          if (wand) g.trust = Math.min(100, g.trust + 3);
          this.leave();
          g.ui.toast(`You have the jars brought out. ${LEADERS[0][0]} weighs one in his arms, and nods. "There is a river in the north, they say." <b>They go on along the shore, a little faster than they came.</b>`, 'big');
        },
      },
      {
        label: 'Turn them away', fn: () => {
          g.closeDialogue();
          g.refugees = REF.away;
          g.addMight(4);
          if (wand) g.trust = Math.max(0, g.trust - 6);
          this.leave();
          g.ui.toast(`Nobody argues. That is the worst of it. They get up one at a time and go back the way they came. ${g.npcs.find((n) => n.role === 'baker')?.name ?? g.npcs[0].name} watches them until they are out of sight, and does not speak to you for the rest of the day.${wand ? ' <b>(−6 Trust)</b>' : ''}`, 'big');
        },
      },
      { label: 'Give me a moment', fn: () => g.closeDialogue() },
    ]);
  }

  private leave(): void {
    const s = this.siege;
    this.refugees.forEach((r, i) => {
      r.wait = i * 0.8;
      r.path = [s.breach.clone().addScaledVector(s.out, 16 + (i % 2) * 1.5).addScaledVector(s.along, 8), s.breach.clone().addScaledVector(s.out, 30).addScaledVector(s.along, 46 + (i % 3) * 1.5)];
    });
    this.dismiss(s.breach);
  }

  /** Through the wall: the two who lead them join the town by name, the rest find a corner of it. */
  private settle(r: Refugee, i: number): void {
    const g = this.g, l = LEADERS.find((x) => x[0] === r.name);
    if (l) {
      const n = g.addNpc(...l, r.pos.clone(), r.rig);
      n.face = r.face;
      n.talked = true;
      n.wait = 2;
      M.setHeld(n.rig, null);
    } else {
      M.setHeld(r.rig, null);
      g.villagers.push({ rig: r.rig, pos: r.pos, home: this.door().clone(), target: null, wait: 1 + Math.random() * 2, walkT: r.walkT, face: r.face });
    }
    this.refugees.splice(i, 1);
    if (!this.refugees.length) this.dismiss(this.siege.breach);
  }

  /* ------------------------------------------------------------ command */

  /** The guard has seen enough of you to ask. */
  private updateCommand(dt: number): void {
    const g = this.g;
    this.offerT -= dt;
    if (g.command || this.offerT > 0 || g.raided || g.might < MIGHT_COMMAND || this.siege.soldiers().length < 2 || !g.handsFree()) return;
    const n = this.siege.soldiers().find((o) => o.task === 'wander' && !o.inside && o.pos.distanceTo(g.ppos) < 35);
    if (!n) return;
    this.offerT = 60; // and again later, if you walked off before they got it out
    g.approach(n, this.offer(n));
  }

  offer(n: Npc): string {
    return this.g.path === 'ascendant'
      ? `${n.name} kneels, and lays a spear across your feet. "We have seen you fight. Every one of us has sworn it. <b>Stand in front of us when they come, and tell us where to die.</b>"`
      : `${n.name} has been sent by the others, and is trying to stand up straight. "Somebody has to shout, when it starts. Somebody we'd listen to. <b>We talked about it. We want it to be you.</b> You don't have to say where you learned it."`;
  }

  accept(n: Npc): string {
    const g = this.g;
    g.command = 1;
    if (g.path === 'ascendant') { g.addAwe(6); g.dependence += 6; }
    return g.path === 'ascendant'
      ? `The shout goes along the wall from one to the next. They will fight harder for you than for their own children. <b>And if you fall, or leave, they will not know how to go on.</b> Orders in the fight: <b>1</b> hold, <b>2</b> advance, <b>3</b> fall back, <b>4</b> form on me.`
      : `"What do we call you?" You give the first name you think of. ${n.name} repeats it, to be sure of it. <b>You have an army, and a name that isn't yours.</b> Orders in the fight: <b>1</b> hold, <b>2</b> advance, <b>3</b> fall back, <b>4</b> form on me.`;
  }

  refuse(n: Npc): string {
    this.g.command = 2;
    this.g.addMight(-6);
    if (this.g.path === 'wanderer') this.g.trust = Math.min(100, this.g.trust + 4);
    return `"The line is yours. I'll stand in it." ${n.name} thinks about that for a while. "Then I suppose I'd better learn to shout."`;
  }

  /* ------------------------------------------------------------ every frame */

  update(dt: number): void {
    const g = this.g;
    if (this.siege.retired) return;
    this.updateHouse(dt);
    if (this.siege.alarm || g.dead) return;
    this.updateRefugees(dt);
    this.updateWell(dt);
    this.updateLetters(dt);
    this.updateCommand(dt);
  }

  /* ------------------------------------------------------------ 1177 to 430 BCE */

  skipLines(wand: boolean): [number, string][] {
    const g = this.g;
    const held = !g.lineLost;
    return [
      [0, 'The rain comes back the next spring, as if nothing had happened.'],
      [2.8, g.fired ? 'The baked tablets go back on their shelves. Other cities have to begin their memory again from nothing.' : g.house === HOUSE.ash ? 'Nobody looks in the ashes. In three generations, nobody here can read at all.' : 'Across the sea, whole kingdoms forget how to write. Here, a few still remember.'],
      [5.6, g.has('ironsmith') ? 'There is bog iron in every valley, so there is an iron blade in every house. No king can stop it at a harbour.' : 'Without tin there is no bronze, and nobody learned anything else. For two centuries they farm with stone.'],
      [8.3, g.letters ? 'Twenty-two signs. A child can learn them in a season, and children do.' : held ? 'The families of those who stood in the breach still sit on the same bench. In time, everyone wants a seat on it.' : 'They tell the story of the raid so often that in the end the line holds.'],
      [11, g.might >= 40 ? 'Every generation builds the wall a little higher, and the next city along builds its own a little higher than that.' : wand ? 'You are a ferryman, a potter, a man who fixes nets. Once you hear a song about the raid, and you are not in it.' : 'They swear their oaths by you now, in court, in the market, and in bed.'],
      [13.6, g.has('ironsmith') ? 'Ships again. This time they come to trade.' : 'A sail, now and then. Most of them go past.'],
      [16.2, 'And on the far side of the bay, another city, with its own wall. It is looking at this one.'],
    ];
  }

  /** What the years build, decided by what happened here. Times are seconds into the skip. */
  plan(): [number, () => void][] {
    const g = this.g, w = g.world, f = w.firePos, ev: [number, () => void][] = [];
    const s = this.siege, soldiers = s.soldiers().length;
    const put = (o: THREE.Object3D, x: number, z: number, r: number, scale = 1, yaw = Math.atan2(f.x - x, f.z - z), y = heightAt(x, z) - 0.05) => {
      o.scale.setScalar(scale);
      const wrap = new THREE.Group().add(o);
      wrap.position.set(x, y, z);
      wrap.rotation.y = yaw;
      g.outdoor.add(wrap);
      w.statics.add(wrap);
      if (r) w.block(x, z, r);
      g.grow(wrap);
      return wrap;
    };
    const near = (what: keyof typeof MADE, min: number, max: number, sizes: [number, number][]) => {
      for (const [r, k] of sizes) { const sp = g.hutSpot(min, max, r); if (sp) { g.placeMade(what, sp[0], sp[1], r, k); return; } }
    };
    // First the big things, while there is still room for them.
    ev.push([0.4, () => {
      w.setDrought(false);
      g.grass.recolour();
      for (const r of this.refugees) r.rig.root.removeFromParent();
      this.refugees = [];
      this.blaze.visible = false;
      this.heat = 0;
      this.light.intensity = 0;
    }]);
    if (g.house >= HOUSE.ash && this.site && g.fired) {
      ev.push([2.6, () => { const h = this.site!; h.ruin.visible = false; h.whole.visible = true; g.grow(h.whole); }]);
    }
    if (soldiers >= 2) ev.push([1, () => { near('council', 9, 50, [[6, 1], [5, 0.82], [4.2, 0.68], [3.5, 0.56]]); }]);
    if (g.might >= 40) {
      ev.push([1.4, () => { near('barracks', 12, 52, [[6, 1], [4.8, 0.8], [3.9, 0.65]]); }]);
      ev.push([9.5, () => { near('trophy', 6, 20, [[1.6, 1.3], [1.2, 1]]); }]);
    }
    if (g.letters) ev.push([8.4, () => { near('stele', 5, 18, [[1.6, 1.25], [1.2, 1]]); }]);
    if (g.has('builder')) ev.push([3.4, () => s.mend()]);
    if (g.has('ironsmith')) {
      for (let i = 0; i < 3; i++) ev.push([5.8 + i * 0.8, () => { near('forge', 10, 48, [[1.4, 1]]); }]);
    }
    for (let i = 0; i < (g.has('builder') ? 16 : 6); i++) ev.push([4 + i * 0.55, () => { const sp = g.hutSpot(14, 54, 2.4); if (sp) g.placeHouse(sp[0], sp[1]); }]);
    const farmers = g.npcs.filter((n) => n.role === 'farmer').length;
    for (let i = 0; i < 8 + farmers * 5; i++) {
      ev.push([2 + i * 0.4, () => { const sp = g.fieldSpot(false, 40 + (i % 12) * 2); if (sp) g.addField(sp.x, sp.z); }]);
    }
    const people = 8 + (g.refugees === REF.in ? 6 : 0) + (g.well === 3 ? 4 : 0);
    for (let i = 0; i < people; i++) ev.push([3 + i * 0.6, () => g.addVillager(this.door())]);

    // The harbour, where the raiders came ashore.
    if (g.has('ironsmith') && here.id === 'coast') {
      const inward = Math.atan2(s.breach.x - LAKE.x, s.breach.z - LAKE.z); // yaw from the lake toward the city
      const shore = (da: number, r: number) => new THREE.Vector3(LAKE.x + Math.sin(inward + da * ARC) * r, 0, LAKE.z + Math.cos(inward + da * ARC) * r);
      const off = (da: number, r: number) => new THREE.Vector3(BAY.x + Math.sin(inward + da) * r, 0, BAY.z + Math.cos(inward + da) * r);
      [-0.22, 0.24].forEach((da, i) => ev.push([11.6 + i * 0.7, () => { const p = shore(da, LAKE.r + 1.5); put(M.makePier(), p.x, p.z, 0, 1, inward + da + Math.PI, WATER_Y + 0.75); }]));
      for (let i = 0; i < 4; i++) {
        ev.push([12.2 + i * 0.8, () => {
          const o = M.makeTrader(), moored = i < 2;
          const p = moored ? shore([-0.02, 0.46][i], LAKE.r - 7) : off(i === 2 ? 1.1 : -1.3, 9 + i * 2);
          o.position.set(p.x, WATER_Y + 0.05, p.z);
          o.rotation.y = moored ? inward + Math.PI + [-0.02, 0.46][i] : inward + (i === 2 ? 0.7 : -0.5);
          g.outdoor.add(o);
          g.grow(o);
          this.traders.push({ o, sail: !moored, x: p.x, z: p.z, yaw: o.rotation.y });
        }]);
      }
    }
    // And the city across the bay. It watched this one, and learned.
    if (here.id === 'coast') ev.push([12.6, () => { const [rx, rz] = LAKE.r > 60 ? [-42, 152] : [-72, 128]; w.clearLand(rx, rz, 29); put(M.makeRival(), rx, rz, 0, g.might >= 40 ? 1.12 : 0.95, 2.4, 4.6); }]);
    return ev.sort((a, b) => a[0] - b[0]);
  }

  /** The pier by the breach (the years after the raid build it, if anybody can work iron; the way on needs it either way), and which side of it is free. */
  harbour(): { at: { x: number; z: number }; yaw: number; side: 1 | -1 } {
    const s = this.siege, g = this.g, inward = Math.atan2(s.breach.x - LAKE.x, s.breach.z - LAKE.z), da = -0.22, a = inward + da * ARC, r = LAKE.r + 1.5;
    const at = { x: LAKE.x + Math.sin(a) * r, z: LAKE.z + Math.cos(a) * r }, yaw = inward + da + Math.PI, by = this.traders.find((t) => !t.sail);
    if (!g.has('ironsmith') || !by) {
      const o = M.makePier();
      o.position.set(at.x, WATER_Y + 0.75, at.z);
      o.rotation.y = yaw;
      g.outdoor.add(o);
      g.world.statics.add(o);
    }
    return { at, yaw, side: by && toLocal(at, yaw, by.o.position).x < 0 ? 1 : -1 };
  }

  private traders: { o: THREE.Object3D; sail: boolean; x: number; z: number; yaw: number }[] = [];

  /** The last part of the skip leaves the orbit and looks out over the wall at the bay. 0..1, and where from. */
  skipShot(t: number, pos: THREE.Vector3, look: THREE.Vector3): number {
    const now = this.g.elapsed;
    this.traders.forEach((s, i) => {
      const k = s.sail ? (this.sailT += 0.004) : 0;
      s.o.position.set(s.x + Math.sin(s.yaw) * k * (i % 2 ? 1 : -0.6), WATER_Y + 0.05 + Math.sin(now * 1.2 + i * 2) * 0.06, s.z + Math.cos(s.yaw) * k * (i % 2 ? 1 : -0.6));
      s.o.rotation.z = Math.sin(now + i) * 0.025;
    });
    const f = this.g.world.firePos, o = this.siege.out;
    pos.set(f.x + o.x * 34, f.y + 25, f.z + o.z * 34);
    look.set(BAY.x + 12, WATER_Y, BAY.z + 12);
    return smoothstep(10.6, 13.4, t);
  }
  private sailT = 0;

  summaryRows(row: (k: string, v: string) => string): string {
    const g = this.g;
    const tablets = !this.site ? '' : g.house === HOUSE.ash ? 'Burned, and left in the ash'
      : g.house === HOUSE.raked ? `Burned with the house: all ${g.archive} baked hard by it`
        : g.house === HOUSE.saved ? (g.fired ? 'Pulled out of the fire, and baked' : `Half washed away putting out the fire: ${g.archive} left`)
          : g.fired ? `${g.archive}, baked on purpose` : `${g.archive}, still soft clay`;
    return (tablets ? row('The records', tablets) : '')
      + row('The refugees', ['Never came', 'Still waiting at the breach', 'Taken in', 'Fed and sent on', 'Turned away'][g.refugees])
      + row('A well against the drought', g.well === 3 ? 'Yes' : 'No')
      + row('People who can read the new letters', String(g.letters))
      + row('Might', `${Math.round(g.might)}${g.command === 1 ? (g.path === 'ascendant' ? ', their war god' : ', a captain under a borrowed name') : ''}`);
  }
}

const LEARN_OLD = 'twelve years';

/** During the raid the fire takes hold for a while, then waits: the choice about it belongs to the calm after. */
function siegeSlow(alarm: boolean, t: number): boolean { return alarm && t > 4; }

function turn(a: number, b: number, k: number): number {
  const d = ((((b - a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return a + d * Math.min(1, k);
}
