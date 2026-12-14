export default {
  about: `Epoch 2 starts cleanly (the ?epoch=2 jump, as a save would) and lives for a minute: people at work, no errors.`,
  query: 'epoch=2',
  async run(t) {
    const busy = await t.page((pt) => { const b = new Set(); for (let i = 0; i < 60; i++) { pt.step(1); for (const n of pt.G.npcs) if (n.task !== 'wander') b.add(`${n.name}:${n.task}`); } return [...b]; });
    const s = await t.state();
    t.check('in play', s.mode === 'play' && s.epoch === 2, `mode ${s.mode}, epoch ${s.epoch}`);
    t.check('people are busy, not all idle', busy.length >= 1, busy.join(', '));
    await t.shot('after-a-minute', 'Epoch 2 after a minute: game camera');
    await t.shot('overview', 'The settlement from above', { focus: 'fire', dist: 40, height: 25, angle: 0.8 });
  },
};
