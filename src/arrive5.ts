/** Epoch V's gate: the carts the farm people pull in, whoever stands guard there and what they say to you, and the houses that close against the sickness. */
import * as THREE from 'three';
import * as M from './models';
import { heightAt, mulberry32, smoothstep } from './noise';
import type { Plague } from './plague';
import type { Game, Npc, Villager } from './game';

const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/* ------------------------------------------------------------ carts */

/** From the axle to whoever is between the shafts; and how far down the shafts go when it is let go of. */
const SHAFT = 1.7, DOWN = 0.5, WHEEL = 0.5;

/** A cart drawn by hand. It follows whoever has hold of it, wheels turning, and stays where they leave it, its shafts on the ground. */
export class HandCart {
  readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3();
  face = 0;
  /** Who has it, 0..1 how far the shafts are down, and whether it has been left for good. */
  by: Villager | null = null;
  tip = 1;
  parked = false;
  private body = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private roll = 0;
  private creak = 0;

  /** `home`: where it ends up, with its shafts toward `way`. */
  constructor(private g: Game, readonly home: THREE.Vector3, readonly way: number) {
    const cart = M.make5('handcart');
    cart.position.y = -WHEEL;
    this.body.position.y = WHEEL;
    this.body.rotation.order = 'YXZ';
    this.body.add(cart);
    for (const s of [-1, 1]) {
      const w = M.make5('handcart_wheel');
      w.position.x = s * 0.62;
      this.body.add(w);
      this.wheels.push(w);
    }
    this.root.add(this.body);
    g.outdoor.add(this.root);
    g.world.addSoft(home.x, home.z, 1.3); // nothing is built there meanwhile
  }

  /** Where whoever pulls it has to go to leave it at home: up to it, then straight through. */
  way2(): THREE.Vector3[] {
    const f = new THREE.Vector3(Math.sin(this.way), 0, Math.cos(this.way));
    return [this.home.clone().addScaledVector(f, -1.6), this.home.clone().addScaledVector(f, SHAFT)];
  }

  take(v: Villager, back: THREE.Vector3): void {
    this.by = v;
    this.tip = 0;
    v.haul = 1;
    this.pos.copy(v.pos).addScaledVector(back, SHAFT);
    this.face = Math.atan2(-back.x, -back.z);
    this.place(0);
  }

  leave(): void {
    if (this.by) this.by.haul = 0;
    this.by = null;
    this.parked = true;
    this.g.world.block(this.home.x, this.home.z, 0.8);
  }

  /** Already there, from before you came. */
  park(): void {
    this.leave();
    this.pos.copy(this.home); this.face = this.way; this.tip = 1;
    this.place(0);
  }

  update(dt: number): void {
    const v = this.by;
    if (v) {
      const dx = v.pos.x - this.pos.x, dz = v.pos.z - this.pos.z, d = Math.hypot(dx, dz) || 1, on = d - SHAFT;
      this.pos.x += (dx / d) * on; this.pos.z += (dz / d) * on;
      this.face = Math.atan2(dx, dz);
      this.roll += on / WHEEL;
      if (on > 0.002 && (this.creak -= on) < 0) { this.creak = 2.4; this.g.sound.play('creak', { at: this.pos, vol: 0.35, carry: 6, rate: 1.25 }); }
    } else if (this.tip < 1 || flat(this.pos, this.home) > 0.01) {
      // Let down, and shoved the last hand's breadth into its place.
      this.tip = Math.min(1, this.tip + dt * 1.6);
      const k = Math.min(1, dt * 2.5), a = this.way - this.face;
      this.pos.lerp(this.home, k);
      this.face += Math.atan2(Math.sin(a), Math.cos(a)) * k;
    } else return;
    this.place(dt);
  }

  private place(_dt: number): void {
    const y = heightAt(this.pos.x, this.pos.z), s = Math.sin(this.face), c = Math.cos(this.face), ahead = heightAt(this.pos.x + s * SHAFT, this.pos.z + c * SHAFT);
    this.pos.y = y;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.face;
    this.body.rotation.x = -Math.atan2(ahead - y, SHAFT) + DOWN * smoothstep(0, 1, this.tip);
    for (const w of this.wheels) w.rotation.x = this.roll - this.body.rotation.x;
  }
}

/* ------------------------------------------------------------ doors and shutters */

/** The three houses' width and depth, as build_structures.py makes them. */
const HOUSE = [[3.8, 3.1], [4.4, 3.5], [4.8, 3.7]];
interface Front { x: number; y: number; z: number; yaw: number; w: number; d: number; door: THREE.Vector3; /** 0 open, 1 shut. */ k: number; to: number }

/** A leaf on every door and a shutter at every window: open, until somebody sick is near. */
export class Shutters {
  readonly fronts: Front[] = [];
  private leaf: THREE.InstancedMesh;
  private pane: THREE.InstancedMesh;
  private t = 0;

  constructor(private g: Game, at: { x: number; z: number }[]) {
    const f = g.world.firePos;
    for (const { x, z } of at) {
      const rng = mulberry32(Math.round(x * 1000) * 73856093 ^ Math.round(z * 1000) * 19349663), [w, d] = HOUSE[Math.floor(rng() * 3)], yaw = Math.atan2(f.x - x, f.z - z);
      this.fronts.push({ x, y: heightAt(x, z) - 0.05, z, yaw, w, d, k: 0, to: 0, door: new THREE.Vector3(x + Math.sin(yaw) * d / 2, 0, z + Math.cos(yaw) * d / 2) });
    }
    const many = (name: M.Place5) => {
      const o = M.make5(name), im = new THREE.InstancedMesh(o.geometry, o.material, Math.max(1, this.fronts.length));
      im.count = this.fronts.length;
      im.castShadow = im.receiveShadow = true;
      im.frustumCulled = false;
      g.outdoor.add(im);
      return im;
    };
    this.leaf = many('doorleaf');
    this.pane = many('shutter');
    this.fronts.forEach((_, i) => this.set(i));
  }

  shut(): number { return this.fronts.filter((f) => f.k > 0.9).length; }

  update(dt: number, plague: Plague): void {
    if ((this.t -= dt) <= 0) {
      this.t = 0.5;
      const ill = plague.on ? plague.sick().filter((p) => plague.of(p).bed < 0) : [], g = this.g;
      for (const f of this.fronts) {
        const inOut = g.npcs.some((n) => n.task === 'shelter' && (n.phase === 2 || n.phase === 4) && flat(n.pos, f.door) < 3.5);
        f.to = !inOut && ill.some((p) => flat(p.pos, f) < 11) ? 1 : 0;
      }
    }
    this.fronts.forEach((f, i) => {
      if (f.k === f.to) return;
      f.k = f.to > f.k ? Math.min(1, f.k + dt * 0.9) : Math.max(0, f.k - dt * 0.6);
      this.set(i);
      if (f.k === 1 && flat(f, this.g.ppos) < 16) this.g.sound.play('knock', { at: f.door, vol: 0.5, carry: 7, rate: 0.8 });
    });
  }

  private set(i: number): void {
    const f = this.fronts[i], c = Math.cos(f.yaw), s = Math.sin(f.yaw), e = smoothstep(0, 1, f.k), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    const put = (im: THREE.InstancedMesh, x: number, y: number, open: number) => {
      const z = f.d / 2 + 0.06;
      q.setFromAxisAngle(up, f.yaw - open * (1 - e));
      im.setMatrixAt(i, m.compose(new THREE.Vector3(f.x + x * c + z * s, f.y + y, f.z - x * s + z * c), q, one));
      im.instanceMatrix.needsUpdate = true;
    };
    put(this.leaf, -0.43, 0.02, 2.75);
    put(this.pane, f.w / 2 - 0.8 - 0.26, 1.21, 2.95);
  }
}

/* ------------------------------------------------------------ the gatekeeper */

/** One of the guard (or, without any, whoever is free) stands in the country gate until somebody has spoken to you. */
export class Gatekeeper {
  n: Npc | null = null;
  constructor(private g: Game, private at: THREE.Vector3, private look: THREE.Vector3) {}

  update(): void {
    const g = this.g;
    if (g.met) {
      if (this.n?.errand?.look === this.look) { this.n.errand = null; if (this.n.task === 'errand') this.n.task = 'wander'; }
      this.n = null;
      return;
    }
    if (!this.n || !g.npcs.includes(this.n)) {
      this.n = g.npcs.find((n) => n.role === 'soldier' && n.task === 'wander') ?? g.npcs.find((n) => n.task === 'wander') ?? null; // a city that never had a guard still sends somebody
      if (!this.n) return;
      this.n.pos.copy(this.at).setY(heightAt(this.at.x, this.at.z));
      this.n.face = Math.atan2(this.look.x - this.at.x, this.look.z - this.at.z);
    }
    if (this.n.task === 'wander') { this.n.task = 'errand'; this.n.target = null; this.n.errand = { to: this.at, look: this.look, t: 1e9 }; }
  }
}

export interface Greeting { text: string; say: { label: string; back: string; trust: number; awe: number; envy?: number; flare?: boolean }[] }

/** The same, to somebody who has just come up from the harbour. */
function greetQuay(g: Game, n: Npc, coat: boolean, guard: boolean): Greeting {
  if (g.path === 'ascendant') {
    return {
      text: coat
        ? `${n.name} has been counting heads off the ship, and stops counting. ${guard ? 'The butt of the spear comes down on the stone.' : 'They put down what they are carrying.'} "There is a coat like that on the temple," they say, not to you. "In gold. The old people always said that you went away over the sea. <b>They never said which way you would come back.</b>"`
        : `${n.name} is waving you through after the others, and then sees your face. They look up at the temple, and back. "You are... no. You have a cloak on like anybody." ${guard ? 'The spear does not know where to point.' : 'They take a step back anyway.'} "He has your nose. The one up there. <b>Who are you?</b>"`,
      say: [
        { label: 'Let them look <small>(the old story is true)</small>', back: `${n.name} goes down on one knee on the wet stone. Behind you somebody has stopped coiling a rope. "Then you know," ${n.name} says, to the ground. "They are burning the farms. Go through to the country gate and look. You will do something. Won't you?" <b>(Awe +8)</b>`, trust: 0, awe: 8, envy: 10 },
        { label: 'Tell them that marble always looks like somebody <small>(let the story fade)</small>', back: `It takes a moment, and then ${n.name} laughs, mostly from relief. "It does. My uncle looks like a river god." They stand aside. "Go in. If you want to know why nobody is smiling, it is on the other side, at the country gate." <b>(Awe −15, +6 Trust)</b>`, trust: 6, awe: -15 },
      ],
    };
  }
  return {
    text: coat
      ? `${n.name} ${guard ? 'puts the spear across the way in' : 'steps in front of you'}, and then forgets why. "What is that made of? It looks wet, and you are the only one off that ship who is dry." The young ones have gone by without anybody asking them a thing. "<b>What harbour do they dress like that in?</b>"`
      : `${n.name} looks at the way your cloak is folded, which is nobody's way here, and then past you at the ship. "Grain?" No. "Tin?" No. A long breath. "Just more people, then. We have all the people there are, friend. They are coming in at the other gate with their goats. <b>What did you come here for?</b>"`,
    say: [
      { label: 'Say you came to be of use, and pick up the other end of what they are guarding', back: `It is a sack of barley, and it is heavier than it looks. You carry it in under the gate between you. ${n.name} wipes their hands down their front. "Well. You lift like somebody who has eaten what they lifted." They nod you in. "You want to be of use, go through to the country gate. See for yourself." <b>(+6 Trust)</b>`, trust: 6, awe: -2 },
      { label: 'Let the link on your wrist flare with light', back: `${guard ? 'The spear rattles on the stone.' : `${n.name} falls back against the gate.`} All along the quay people are getting down on their knees among the ropes. "We asked," ${n.name} whispers. "We have been asking all summer. We did not think that anybody would <i>come</i>." <b>(Awe +20)</b>`, trust: 0, awe: 0, flare: true },
    ],
  };
}

/** The first words anybody in the white city says to you: at the gate if it is one of the guard, and by what you have on. */
export function greet5(g: Game, n: Npc): Greeting {
  const coat = g.dressed === 'coat', guard = n.role === 'soldier';
  if (g.city5?.sea) return greetQuay(g, n, coat, guard);
  if (g.path === 'ascendant') {
    return {
      text: coat
        ? `${n.name} has been counting carts, and stops counting. ${guard ? 'The point of the spear goes down until it touches the road.' : 'They put down what they are carrying.'} "There is a coat like that on the temple," they say, not to you. "In gold. We thought the man who made it was guessing."`
        : `${n.name} is waving you through with the rest, and then sees your face. They look up at the temple, and back. "You are... no. You have a cloak on like anybody." ${guard ? 'The spear does not know where to point.' : 'They take a step back anyway.'} "He has your nose. The one up there. <b>Who are you?</b>"`,
      say: [
        { label: 'Let them look <small>(the old story is true)</small>', back: `${n.name} goes down on one knee in the dust, with a goat walking past on either side. Behind you the carts have stopped. "They are burning the farms," ${n.name} says, to the ground. "You will do something. Won't you?" <b>(Awe +8)</b>`, trust: 0, awe: 8, envy: 10 },
        { label: 'Tell them that marble always looks like somebody <small>(let the story fade)</small>', back: `It takes a moment, and then ${n.name} laughs, mostly from relief. "It does. My uncle looks like a river god." They stand aside. "Go in. Find a wall, if there is one left." <b>(Awe −15, +6 Trust)</b>`, trust: 6, awe: -15 },
      ],
    };
  }
  return {
    text: coat
      ? `${n.name} ${guard ? 'puts the spear across the way in' : 'steps in front of you'}, and then forgets why. "What is that made of? It looks wet." A cart goes by behind them, and nobody on it looks at anything but your coat. "You are not off a farm. You are not one of <i>them</i>, they would never dare. <b>So where does somebody come from, dressed like that?</b>"`
      : `${n.name} looks at the way your cloak is folded, and then at your feet, and you can see them decide that you have walked a long way. "Up in the hills they still wear it like that, do they? You are late. ${guard ? 'I have had carts since before it was light.' : 'They have been coming in since before it was light.'}" A goat pushes past your knees. "<b>Which farm was yours?</b>"`,
    say: [
      { label: coat ? 'Say it is from far away, and take hold of a cart that is stuck' : 'Say it was not on this side of the hills, and take hold of a cart that is stuck', back: `You both put a shoulder to it, and it rolls. ${n.name} wipes their hands down their front. "Well. You push like a farmer." They nod you in. "Find a wall and lean on it. That is all any of us are doing." <b>(+6 Trust)</b>`, trust: 6, awe: -2 },
      { label: 'Let the link on your wrist flare with light', back: `${guard ? 'The spear rattles on the road.' : `${n.name} falls back against the gate.`} All along the line people are getting down off the carts to kneel. "We asked," ${n.name} whispers. "We have been asking all summer. We did not think that anybody would <i>come</i>." <b>(Awe +20)</b>`, trust: 0, awe: 0, flare: true },
    ],
  };
}

