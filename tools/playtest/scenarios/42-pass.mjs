/** Where a spot in a pass is (the same sums as noise.ts: passWind, passPoint, PASS). */
const OUT = -150, IN = -150 + 255 * (540 / 336), L = 110;
const wind = (s) => 7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1);
const at = (way, s) => [wind(s), (way === 'out' ? OUT : IN) - s];

export const pass = (query, id) => ({
  query,
  about: `The passes of ${id}: a slot canyon through the mountains, the way on to the north and the way in from the south. Expect: from
inside the land, a mountain with a narrow crack in it; inside, rock walls close on both sides and a strip of sky, no grass, no trees,
nothing of the land poking through; it bends so you never see out of the far end; you cannot climb the walls or walk past the shut
end.`,
  async run(t) {
    await t.page((pt, q) => {
      if (!q) pt.newGame();
      pt.setPhase(0.3); pt.step(1); pt.G.hp = 1e6; pt.G.foes.clear?.();
    }, query);
    // The way on, from the land.
    await t.page((pt, p) => { pt.teleport(p[0], p[1] + 40, Math.PI); pt.step(1); }, at('out', 0));
    await t.shot('out-mouth', 'The way on, from 40 m inside the land, game camera');
    await t.shot('out-above', 'The way on from above', { focus: [at('out', 30)[0], 10, at('out', 30)[1]], dist: 90, height: 60, angle: 0.4, aim: 0, fov: 55 });
    const walk = await t.page((pt, pts) => {
      const r = [];
      for (const [x, z] of pts) { pt.walkTo([x, 0, z], { reach: 1.5, max: 30 }); r.push([+pt.G.ppos.x.toFixed(1), +pt.G.ppos.z.toFixed(1), +pt.G.ppos.y.toFixed(1)]); }
      return r;
    }, [10, 25, 40, 55].map((s) => at('out', s)));
    t.note(walk);
    t.check('you can walk the way on to its middle', Math.hypot(walk[3][0] - at('out', 55)[0], walk[3][1] - at('out', 55)[1]) < 3, walk);
    await t.shot('out-mid', 'Halfway along the way on, facing on, game camera');
    // Push into a wall, and on past the shut end.
    const wall = await t.page((pt, p) => {
      const G = pt.G; G.yaw = Math.PI / 2; G.input.down.add('w'); pt.step(3); G.input.down.delete('w');
      const s = -150 - G.ppos.z, side = G.ppos.x - (7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1));
      pt.walkTo([p[2], 0, p[3] - 30], { reach: 1, max: 25 });
      return { side: +side.toFixed(2), end: +G.ppos.z.toFixed(1) };
    }, [...at('out', 55), ...at('out', L)]);
    t.check('the walls hold you in', Math.abs(wall.side) < 3.2, wall);
    t.check('and so does the shut end', wall.end > OUT - L + 1, wall);
    await t.shot('out-end', 'The shut end of the way on, game camera');
    // The way in, from its middle out into the land.
    await t.page((pt, p) => { pt.teleport(p[0], p[1], Math.PI); pt.step(1); }, at('in', 55));
    await t.shot('in-mid', 'Halfway along the way in, facing on (the same view as out-mid, if they match), game camera');
    const out = await t.page((pt, p) => { pt.walkTo([p[0], 0, p[1] - 30], { reach: 2, max: 40 }); return [+pt.G.ppos.x.toFixed(1), +pt.G.ppos.z.toFixed(1)]; }, at('in', L));
    t.check('the way in comes out into the land', out[1] < IN - L - 20, out);
    await t.shot('in-mouth', 'Out of the way in, looking back at it', { focus: [at('in', L)[0], 6, at('in', L)[1]], dist: 45, height: 12, angle: 0, aim: 4, fov: 55 });
  },
});
export default pass('', 'the valley');
