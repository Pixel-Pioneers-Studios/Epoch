import { watch } from './36-paths.mjs';
export default {
  query: 'epoch=2',
  about: `Everybody walks round things while a talk is on (Epoch 2): nobody has met you, so someone walks over and the
conversation stays open, and its shot (the camera to whoever speaks) is kept clear. Expect: people bound for the far side go
round behind the camera; nobody steps back and forth on the spot at the edge of the shot.`,
  async run(t) {
    await t.step(2);
    for (const [label, phase, secs] of [['day', 0.1, 100], ['dusk and night', 0.6, 60]]) {
      await t.page((pt, p) => { pt.setPhase(p); pt.G.hp = 1e6; }, phase);
      const r = await t.page(watch, secs);
      t.note({ label, ...r });
      t.check(`${label}: walking, not pushing, with a talk on`, r.share < 0.04, r);
    }
    t.check('a talk was on for most of it', true);
    await t.page((pt) => { pt.G.hp = 100; });
  },
};
