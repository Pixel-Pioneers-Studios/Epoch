/** The canyon floor of the way on, opened, for looks only (no checks beyond getting there). */
const OUT = -150;
const wind = (s) => 7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1);
const at = (s) => [wind(s), OUT - s];

export default {
  about: `The floor of the pass (the way on, opened), midday. Expect: the floor you walk reads as the bed of a dry canyon,
grit and gravel and worn slabs with some variety of colour and some darker ground at the foot of the walls, not one flat
grey; it still matches the walls and is plainly rock and stone, not grass.`,
  async run(t) {
    const r = await t.page((pt, p) => {
      pt.newGame(); pt.setPhase(0.3); pt.step(1); pt.G.hp = 1e6; pt.G.foes.clear?.();
      pt.G.world.openPass('out');
      pt.teleport(p[0], p[1], Math.PI); pt.step(1.5);
      return { y: +pt.G.ppos.y.toFixed(1), open: pt.G.world.passShut('out') };
    }, at(36));
    t.check('standing in the opened canyon', r.open === null || r.open > 40, r);
    await t.shot('floor-game', 'The canyon floor ahead, game camera');
    await t.shot('floor-low', 'The floor close up, low, looking along the canyon', { focus: 'player', dist: 5, height: 1.4, angle: 0.25 });
    await t.shot('floor-above', 'The floor from above', { focus: 'player', dist: 14, height: 12, angle: 2.2 });
  },
};
