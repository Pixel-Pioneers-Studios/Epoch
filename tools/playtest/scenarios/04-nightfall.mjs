export default {
  about: `Dusk falls with no fire in the valley (the tribe has not learned fire yet). You watch from out of their sight.
Expect: the tribe heads into the cave in ones and twos as it gets dark, nobody left wandering by midnight; wolves come
down from the hills; no fire glows in the cave (era consistency).`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.teleport(30, 45, Math.PI); pt.setPhase(0.66); });
    const s0 = await t.state();
    t.check('no fire yet', !s0.fireLit, `fireLit ${s0.fireLit}`);
    await t.page((pt) => pt.until(() => pt.G.isNight(), 60));
    await t.shot('dusk', 'Nightfall from where the player stands');
    const tribe = await t.page((pt) => pt.until(() => pt.G.npcs.every((n) => n.inside || n.task === 'shelter'), 40));
    const s = await t.state();
    t.check('everyone heads for shelter after dark', tribe >= 0, s.npcs.map((n) => `${n.name}:${n.task}${n.inside ? '(in)' : ''}`).join(', '));
    const n1 = s.npcs.find((n) => n.task === 'shelter' && !n.inside);
    if (n1) await t.film('to-cave', `${n1.name} going to the cave at dusk`, { focus: 'npc:' + n1.name, frames: 6, every: 0.5, caption: 'npc:' + n1.name });
    await t.step(25);
    const s2 = await t.state();
    // The black wolf may already have dragged one of them out (src/days.ts), and two may be coming to help: that is the story, not a stray.
    t.check('by full dark they are all inside, but for the wolf\'s doing', s2.npcs.every((n) => n.inside || n.task === 'prey') && s2.npcs.filter((n) => n.inside).length >= 3, s2.npcs.map((n) => `${n.name}${n.inside ? '(in)' : ':' + n.task}`).join(', '));
    const wolves = s2.preds.filter((p) => p.kind === 'wolf' && p.state !== 'off');
    t.check('wolves come down at night', wolves.length > 0, s2.preds.map((p) => `${p.kind}:${p.state}`).join(', '));
    await t.shot('cave-at-night', 'The cave mouth at night: should be dark, no fire inside before fire is discovered', { focus: 'cave', dist: 12, height: 4, angle: 0 });
    if (wolves.length) await t.film('wolf-night', 'A wolf at night (gait and eyes)', { focus: 'wolf', frames: 8, every: 0.15, caption: 'wolf:0' });
  },
};
