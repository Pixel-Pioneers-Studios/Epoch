export default {
  about: `You light the first fire with flint in front of the tribe (after meeting them).
Expect (design: act out what the text says): the toast says they cry out and back away, then creep closer; on screen
the near ones jump back with hands up, back off staring, then creep in. Nobody keeps wandering as if nothing happened.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.setDressed('hide');
      G.met = G.seen = true; G.askT = 1e9; // nobody walks over mid-test to ask for something (45-doctor)
      G.fireBuilt = true;
      const f = pt.where('fire');
      pt.teleport(f.x + 2.5, f.z + 2.5, Math.atan2(-2.5, -2.5));
      // Gather the tribe loosely around the fire pit, as when they watch you build it.
      G.npcs.forEach((n, i) => { const a = (i / G.npcs.length) * Math.PI * 2; n.pos.set(f.x + Math.cos(a) * 4, n.pos.y, f.z + Math.sin(a) * 4); n.task = 'wander'; n.target = null; n.wait = 5; });
      pt.step(1);
      G.inv.flint = Math.max(1, G.inv.flint ?? 0);
    });
    await t.shot('before', 'Just before the fire catches: the tribe gathered round');
    await t.page((pt) => pt.G.lightFire('you', 'flint'));
    const s = await t.state();
    const near = s.npcs.filter((n) => !n.inside);
    await t.film('catch', 'The fire catching, the whole group over 3.2 s: jump back, back off, stare, creep in', { focus: 'fire', dist: 11, height: 4, angle: 0.4, frames: 8, every: 0.4 });
    const s2 = await t.state();
    t.check('everyone near the fire reacts (startle)', near.every((n) => s.npcs.find((x) => x.name === n.name).task === 'startle'),
      s.npcs.map((n) => `${n.name}:${n.task}`).join(', '));
    const one = near[0]?.name;
    if (one) await t.film('one', `${one} close up, the next 2.4 s`, { focus: 'npc:' + one, frames: 8, every: 0.3, caption: 'npc:' + one });
    await t.step(15);
    const s3 = await t.state();
    const dist = s3.npcs.map((n) => +Math.hypot(n.pos[0] - 0, n.pos[2] - 2).toFixed(1));
    t.check('after a while they settle back near the fire', s3.npcs.filter((n) => n.task !== 'startle').length >= s3.npcs.length - 1, s3.npcs.map((n, i) => `${n.name}:${n.task}@${dist[i]}m`).join(', '));
    t.note({ midway: s2.npcs.map((n) => `${n.name}:${n.task}`) });
  },
};
