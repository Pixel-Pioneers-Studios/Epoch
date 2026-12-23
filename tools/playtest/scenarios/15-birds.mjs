export default {
  about: `Birds: sparrows and crows feeding and perching in the valley, gulls and a pair of herons on the lake, cranes going over.
Expect: wings that bend at shoulder and wrist, bodies tipping forward to peck with the beak reaching the ground, short hops, a
flock bursting up when you walk into it (nearest first) and settling somewhere else, gulls banking round the lake, birds in
treetops at night, crows on a carcass, and the sowing lesson's "birds eat every seed" happening in front of you.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.teleport(6, 12, 2.4); pt.setPhase(0.3); pt.G.askT = 1e9; pt.G.met = pt.G.contacted = pt.G.seen = true; pt.G.birds.craneT = 1e9; pt.step(1); });
    for (const sp of ['crow', 'sparrow']) {
      await t.page((pt, sp) => {
        const G = pt.G, B = G.birds, f = B.flocks.find((q) => q.sp === sp);
        pt.teleport(G.world.meadow.x - 12, G.world.meadow.z - 2, 0.8);
        for (let i = 0; i < 400 && !(f.state === 'feed' && f.birds.every((b) => b.mode === 'sit' && b.rest === 'ground')); i++) { if (f.state !== 'feed') B.move(f, 'feed', null); pt.step(0.5); }
        f.t = 60; pt.setPhase(0.3);
      }, sp);
      await t.film(`${sp}-feeding`, `${sp}s feeding: pecks reach the ground, hops between`, { focus: `bird:${sp}:0`, frames: 8, every: 0.14, dist: sp === 'crow' ? 2.2 : 1.2, height: 0.5, aim: 0.12, angle: 1.3 });
      const up = await t.page((pt, sp) => {
        const G = pt.G, f = G.birds.flocks.find((q) => q.sp === sp), at = f.at;
        pt.teleport(at.x + 14, at.z, -Math.PI / 2);
        pt.step(0.5);
        const sat = f.birds.filter((b) => b.mode === 'sit').length;
        G.input.down.add('w');
        const t0 = pt.until(() => f.birds.some((b) => b.mode === 'fly'), 12);
        const d = Math.min(...f.birds.map((b) => b.pos.distanceTo(G.ppos)));
        G.input.down.delete('w');
        return { sat, t0, d: +d.toFixed(1) };
      }, sp);
      t.check(`${sp}s let you get fairly close, then fly`, up.t0 > 0 && up.d > 2.5, up);
      await t.film(`${sp}-flush`, `${sp}s bursting up as you walk in`, { focus: 'player', frames: 8, every: 0.16, dist: 9, height: 3.5, angle: 2.6, aim: 2 });
      await t.film(`${sp}-flight`, `A ${sp} in flight`, { focus: `bird:${sp}:3`, frames: 8, every: 0.06, dist: sp === 'crow' ? 3 : 1.6, height: 0.8, aim: 0.1, angle: 1.2 });
      const down = await t.page((pt, sp) => { const f = pt.G.birds.flocks.find((q) => q.sp === sp); return { s: pt.until(() => f.birds.every((b) => b.mode === 'sit'), 40), rest: f.birds.map((b) => b.rest) }; }, sp);
      t.check(`${sp}s settle again`, down.s >= 0, down);
    }
    // The lake.
    await t.page((pt) => { const l = pt.G.world.lake; pt.teleport(l.x + 24, l.z - 22, -0.8); pt.G.birds.move(pt.G.birds.flocks.find((f) => f.sp === 'gull'), 'soar', null); pt.step(7); });
    await t.shot('lake', 'The lake with gulls wheeling: from the shore', { focus: await t.page((pt) => pt.G.world.lake.toArray()), dist: 38, height: 4, aim: 6, angle: 2.4, fov: 55 });
    await t.film('gull', 'A gull wheeling: banked, mostly gliding', { focus: 'bird:gull:0', frames: 8, every: 0.15, dist: 3.4, height: -0.6, aim: 0, angle: 1.2 });
    await t.page((pt) => { const G = pt.G, f = G.birds.flocks.find((q) => q.sp === 'heron'); for (let i = 0; i < 80 && f.birds[0].mode !== 'sit'; i++) pt.step(0.5); f.birds[0].wait = 0.5; });
    await t.film('heron', 'A heron fishing in the shallows', { focus: 'bird:heron:0', frames: 8, every: 0.16, dist: 3, height: 0.9, aim: 0.5, angle: 1.4 });
    await t.page((pt) => { const G = pt.G, f = G.birds.flocks.find((q) => q.sp === 'heron'); G.birds.move(f, 'feed', null); pt.step(1.6); });
    await t.film('heron-fly', 'The heron moving to another spot', { focus: 'bird:heron:0', frames: 8, every: 0.09, dist: 4, height: 1, aim: 0, angle: 1.1 });
    await t.page((pt) => { pt.G.birds.cranes(pt.G.ppos); pt.step(17.5); });
    const cr = await t.page((pt) => pt.G.birds.flocks.at(-1).birds[0].pos.toArray());
    await t.shot('cranes', 'Cranes going over', { focus: cr, dist: 30, height: -18, aim: 0, angle: 0.9, fov: 45 });

    // Crows find the dead.
    const dead = await t.page((pt) => {
      const G = pt.G, d = G.deer[0], c = G.birds.flocks.find((f) => f.sp === 'crow');
      pt.setPhase(0.3); pt.teleport(-20, 60);
      d.pos.set(2, 0, 26); d.alive = false; d.carcass = true; d.deadT = 0;
      const s = pt.until(() => c.birds.filter((b) => b.mode === 'sit' && b.pos.distanceTo(d.pos) < 3.5).length >= 5, 45);
      return s;
    });
    t.check('crows come down on a carcass', dead >= 0, `after ${dead} s`);
    await t.film('carrion', 'Crows on a dead deer', { focus: 'deer:0', frames: 4, every: 0.4, dist: 4.5, height: 1.6, aim: 0.2, angle: 1.2 });

    // Night.
    const night = await t.page((pt) => {
      const G = pt.G;
      pt.setPhase(0.72); pt.step(30);
      return G.birds.flocks.filter((f) => f.sp !== 'heron').map((f) => `${f.sp}:${f.state}:${f.birds.every((b) => b.mode === 'sit')}`);
    });
    t.check('everything roosts at night', night.every((x) => x.endsWith('roost:true')), night);
    await t.shot('roost', 'Sparrows asleep in a treetop', { focus: 'bird:sparrow:0', dist: 3.5, height: 1.2, aim: 0.1, angle: 0.6 });

    // "Birds swoop down and eat every seed."
    const sow = await t.page((pt) => {
      const G = pt.G;
      G.lesson = null; G.epoch = 2; pt.setPhase(0.3); pt.step(6);
      pt.teleport(G.world.meadow.x, G.world.meadow.z, 0.5);
      const n = G.npcs[1]; n.task = 'wander'; G.unshelter(n); n.pos.set(G.ppos.x + 1.6, 0, G.ppos.z + 1);
      G.inv.digstick = 1; G.inv.grain = 5; G.trust = 90; G.fireLit = G.fireBuilt = true;
      G.startLesson(n, 'sow'); pt.step(0.5); G.finishDemo();
      pt.until(() => G.lesson?.stage === 'practice', 10);
      G.lesson.zone = 0.2; pt.until(() => G.marker(G.lesson) > 0.8, 8); G.coachPress();
      const f = G.birds.flocks.filter((q) => q.sp === 'sparrow');
      // The seed lies 2.4 m past them and the birds spread 1.5 m round it: up to 3.9 m off, and a hop.
      const s = pt.until(() => f.some((q) => q.birds.filter((b) => b.mode === 'sit' && b.pos.distanceTo(n.pos) < 4.2).length >= 6), 7);
      return { s, text: G.lesson?.text, who: n.name };
    });
    t.check('a bad first row brings the birds down on it before the next try', sow.s >= 0 && /eat every seed/.test(sow.text ?? ''), sow);
    await t.shot('seed-thieves', 'Birds eating every seed: game camera');
    await t.film('thieves', 'The same, close', { focus: 'npc:' + sow.who, frames: 4, every: 0.3, dist: 4, height: 1.6, aim: 0.3, angle: 0.8 });
    const left = await t.page((pt) => { pt.step(6); return pt.G.lesson?.stage; });
    t.check('and the lesson goes on', left === 'practice', left);
    t.note(await t.page((pt) => pt.cost));
  },
};
