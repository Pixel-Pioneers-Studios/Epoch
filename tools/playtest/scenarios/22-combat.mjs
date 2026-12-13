/** On the open ground inside the breach with a sword, and one raider brought over to stand in front of you. */
const duel = (pt) => {
  const G = pt.G;
  G.met = G.contacted = G.seen = G.bloomBuilt = G.bloomed = G.armed = true;
  G.trust = 70;
  [...G.npcs].slice(0, 2).forEach((n) => { n.role = 'soldier'; n.drilled = 'clean'; });
  G.siege.restore(); G.refreshHeld(); G.wearShield();
  pt.setPhase(0.64);
  pt.until(() => G.siege.alarm, 40);
  pt.until(() => G.siege.raiders.some((r) => r.state === 'run'), 30);
  const b = G.siege.breach, o = G.siege.out, foe = G.siege.raiders.find((r) => r.state === 'run' && !r.arson);
  G.siege.raiders = [foe]; // the rest stay out of it
  window.foe = foe;
  window.face = (far, cool = 99) => {
    pt.teleport(b.x - o.x * 6, b.z - o.z * 6, Math.atan2(o.x, o.z));
    G.hp = 100; G.stamina = 100; G.winded = false; G.throwT = 0; G.dodge = null; G.dodgeCd = 0;
    Object.assign(foe, { state: 'fight', foe: 'you', hp: 90, cool, swing: 0, stun: 0, t: 0, slip: false, guard: 1 });
    foe.shove.set(0, 0, 0);
    foe.pos.set(G.ppos.x + o.x * far, 0, G.ppos.z + o.z * far);
    foe.face = Math.atan2(-o.x, -o.z);
    for (const n of G.siege.soldiers()) n.pos.copy(G.world.firePos);
  };
};
const SIDE = { focus: 'player', dist: 5, height: 1.5, aim: 1, angle: 1.45 };

export default {
  about: `Fighting as the player feels it. Expect: a click is a quick cut; holding draws the sword right back, then a blow with
the whole body in it that no shield stops and that sends the raider reeling; Space springs aside, low and fast, and a blow
that would have landed does not. When something connects the world almost stops for a few frames, drops fly the way the
blow went, and the camera jumps. Trees between you and the camera thin out until you can see yourself through them.`,
  query: 'epoch=4',
  async run(t) {
    await t.page(duel);
    const light = await t.page((pt) => {
      const G = pt.G, rnd = Math.random;
      Math.random = () => 0.9; // his shield does not catch it
      window.face(1.7);
      pt.step(0.1);
      G.attackQueued = true;
      const at = pt.until(() => window.foe.hp < 90, 1), hp = window.foe.hp, t0 = G.elapsed, x = pt.t;
      pt.step(0.05);
      const slow = (G.elapsed - t0) / (pt.t - x);
      const over = pt.until(() => G.throwT <= 0, 1);
      Math.random = rnd;
      return { at, hp, slow, over };
    });
    t.check('a click lands a quick blow', light.at > 0.1 && light.at < 0.35 && light.hp === 35, light);
    t.check('the world holds still for a moment as it lands', light.slow < 0.5, light.slow);

    await t.page((pt) => { window.face(1.8); pt.step(0.1); pt.G.input.down.add('mouse0'); pt.G.attackQueued = true; });
    await t.film('heavy', 'The button held: drawn back, the blow, the raider knocked reeling (0.09 s apart)', { ...SIDE, frames: 16, every: 0.09 });
    const heavy = await t.page((pt) => {
      const G = pt.G, out = {};
      const go = (hold) => {
        window.face(1.8); window.foe.hp = 200; pt.step(0.1);
        G.input.down.add('mouse0'); G.attackQueued = true;
        const p0 = window.foe.pos.clone();
        pt.step(hold); G.input.down.delete('mouse0');
        pt.until(() => window.foe.hp < 200, 1);
        const stun = window.foe.stun; pt.step(0.5);
        return { dmg: 200 - window.foe.hp, stun, back: +window.foe.pos.distanceTo(p0).toFixed(2), left: Math.round(G.stamina) };
      };
      const rnd = Math.random;
      Math.random = () => 0.1; // his shield catches anything it can
      out.full = go(1.2); out.early = go(0.35);
      window.face(1.8); window.foe.hp = 200; G.stamina = 10; pt.step(0.05);
      G.input.down.add('mouse0'); G.attackQueued = true; pt.step(0.6); G.input.down.delete('mouse0');
      out.tired = 200 - window.foe.hp;
      Math.random = rnd;
      return out;
    });
    t.check('a held blow goes through a raised shield and staggers', heavy.full.dmg === 95 && heavy.full.stun > 0 && heavy.full.back > 0.8, heavy.full);
    t.check('let go early, it is an ordinary blow, and the shield can take it', heavy.early.dmg < 20 && heavy.early.stun <= 0, heavy.early);
    t.check('without the breath for it, it is an ordinary blow', heavy.tired > 0 && heavy.tired < 60, heavy.tired);

    // The same swing three times: stood in, sprung out of, and sprung out of too early.
    const dodge = await t.page((pt) => {
      const G = pt.G, go = (when, key) => {
        window.face(1.6, 0);
        pt.until(() => window.foe.swing > when, 3);
        const p0 = G.ppos.clone();
        if (key) { G.input.down.add(key); pt.press(' '); pt.step(0.45); G.input.down.delete(key); }
        const far = G.ppos.distanceTo(p0);
        pt.step(0.8);
        return { hp: Math.round(G.hp), far: +far.toFixed(2), stamina: Math.round(G.stamina) };
      };
      return { stood: go(0.5, null), left: go(0.5, 'a'), back: go(0.5, 's') };
    });
    t.check('standing there, you are hit', dodge.stood.hp < 100, dodge.stood);
    t.check('springing aside, you are not', dodge.left.hp === 100 && dodge.back.hp === 100 && dodge.left.far > 2, dodge);
    for (const [k, name] of [['a', 'left'], ['s', 'back'], ['w', 'forward']]) {
      await t.page((pt, key) => { window.face(2.4); pt.step(0.2); pt.G.input.down.add(key); pt.press(' '); pt.G.input.down.delete(key); }, k);
      await t.film('dodge-' + name, `Springing ${name}, 0.06 s apart, seen from in front`, { focus: 'player', dist: 5, height: 1.5, aim: 0.9, angle: name === 'left' ? 2.6 : 1.4, frames: 8, every: 0.06 });
    }
    const dry = await t.page((pt) => {
      const G = pt.G, b = G.siege.breach, o = G.siege.out;
      window.foe.state = 'down';
      pt.teleport(b.x - o.x * 3, b.z - o.z * 3, Math.atan2(o.x, o.z));
      const at = G.ppos.clone(); pt.hold('w', 1);
      return { m: +G.ppos.distanceTo(at).toFixed(1), on: G.surface(G.ppos) };
    });
    t.check('the breach is dry land: you walk through it at full speed', dry.m > 4.5 && dry.on !== 'water', dry);
    const roll = await t.page((pt) => { window.foe.state = 'down'; window.foe.t = 9; pt.step(0.5); const y = pt.G.ppos.y; pt.press(' '); pt.step(0.15); return { up: pt.G.ppos.y - y, word: document.getElementById('space-help').innerText }; });
    t.check('with nobody to fight, Space jumps', roll.up > 0.5 && /jump/i.test(roll.word), roll);
    await t.page((pt) => { pt.step(1); window.face(1.8); pt.G.input.down.add('mouse0'); pt.G.attackQueued = true; pt.until(() => pt.G.heavy, 2); pt.until(() => window.foe.hp < 90, 1); pt.step(0.05); });
    await t.shot('blow', 'The moment a heavy blow lands: game camera');

    // Trees.
    const n = await t.page((pt) => {
      const G = pt.G;
      pt.setPhase(0.35); window.foe.state = 'down'; pt.step(1);
      // Out in the open: a house or a boulder near one would push the camera in, as it should.
      const near = (p) => G.world.colliders.filter((c) => !c.thin && Math.hypot(c.x - p.x, c.z - p.z) < c.r + 8).length;
      const trees = G.world.trees.filter((p) => Math.hypot(p.x, p.z) < 85 && !near(p));
      // Stand where a trunk is between the camera and you.
      window.behind = (i, back) => { const p = trees[i]; pt.teleport(p.x, p.z + back, 0); G.yaw = G.pface = 0; G.pitch = 0.2; pt.step(0.6); return G.camDist; };
      return trees.length;
    });
    const d = [];
    for (const [i, back] of [[2, 2.2], [9, 1.6], [20, 3]]) {
      d.push(await t.page((pt, a) => window.behind(...a), [i % n, back]));
      await t.shot('tree-' + i, `A tree ${back} m behind you: you should be plain to see through it`);
    }
    t.check('a tree does not push the camera in', d.every((x) => x > 4), d);
  },
};
