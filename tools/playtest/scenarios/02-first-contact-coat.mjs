export default {
  about: `First contact in the 2879 coat. Walk openly toward the cave.
Expect (design: NPCs react on sight): someone spots you at range and shrieks; the tribe scatters into the cave and the
two nearest stand out front with stones raised. Nobody should "just stand there".`,
  async run(t) {
    await t.page((pt) => pt.newGame());
    const took = await t.page((pt) => {
      const G = pt.G, inp = G.input;
      inp.down.add('w');
      const r = pt.until(() => { const c = pt.where('cave'); G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z); return G.seen; }, 90);
      inp.down.delete('w');
      return r;
    });
    t.check('someone notices the stranger on the way in', took >= 0, took < 0 ? 'walked 90 s, never seen' : `seen after ${took} s`);
    let s = await t.state();
    const near = s.npcs.filter((n) => n.distToYou < 55);
    const reacting = near.filter((n) => ['startle', 'shelter', 'guard'].includes(n.task));
    t.check('everyone in sight reacts at once (startle, shelter or guard)', reacting.length === near.length && near.length > 0,
      near.map((n) => `${n.name}:${n.task}`).join(', '));
    await t.shot('spotted', 'The moment of being spotted (game camera)');
    const nameOf = s.npcs.find((n) => n.task === 'startle' || n.task === 'guard')?.name;
    if (nameOf) await t.film('reaction', `${nameOf} reacting to the coat over 2.4 s: should jump back, then run for the cave or square up with a stone`,
      { focus: 'npc:' + nameOf, frames: 8, every: 0.3, caption: 'npc:' + nameOf });
    await t.step(12);
    s = await t.state();
    const guards = s.npcs.filter((n) => n.task === 'guard');
    const hidden = s.npcs.filter((n) => n.inside || n.task === 'shelter');
    t.check('one or two stand guard', guards.length >= 1 && guards.length <= 2, guards.map((n) => n.name).join(', ') || 'none');
    t.check('the rest hide in (or run for) the cave', hidden.length >= s.npcs.length - 2 - 1, `${hidden.length} of ${s.npcs.length}: ` + s.npcs.map((n) => `${n.name}:${n.task}${n.inside ? '(in)' : ''}`).join(', '));
    const g = guards[0];
    if (g) {
      t.check('guards face you with a stone or stick', guards.every((n) => n.held), guards.map((n) => `${n.name} holds ${n.held}`).join(', '));
      await t.shot('guard', `${g.name} guarding 12 s later: should face the player, weapon up, between you and the cave`, { focus: 'npc:' + g.name, angle: 0.5 });
    }
  },
};
