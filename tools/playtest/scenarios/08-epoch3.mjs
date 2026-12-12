export default {
  about: `Epoch 3 starts cleanly (the ?epoch=3 jump, as a save would) and lives for a minute: people at work, no errors.`,
  query: 'epoch=3',
  async run(t) {
    await t.page((pt) => pt.step(60));
    const s = await t.state();
    t.check('in play', s.mode === 'play' && s.epoch === 3, `mode ${s.mode}, epoch ${s.epoch}`);
    t.check('people are busy, not all idle', s.npcs.filter((n) => n.task !== 'wander').length >= 1, s.npcs.map((n) => `${n.name}:${n.role ?? '-'}:${n.task}`).join(', '));
    await t.shot('after-a-minute', 'Epoch 3 after a minute: game camera');
    await t.shot('overview', 'The settlement from above', { focus: 'fire', dist: 40, height: 25, angle: 0.8 });
  },
};
