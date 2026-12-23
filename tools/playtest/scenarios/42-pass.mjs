/** Where a spot in a pass is (the same sums as noise.ts: passWind, passPoint, PASS). */
const OUT = -150, IN = -150 + 255 * (540 / 336), L = 110;
const wind = (s) => 7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1);
const at = (way, s) => [wind(s), (way === 'out' ? OUT : IN) - s];

/**
 * `ways`: which passes this land has. The first land has no way in (you came through time), the last no way on (it is the end
 * of the world). A pass nobody is going through is choked with rockfall 14 m in.
 */
export const pass = (query, id, ways) => ({
  query,
  about: `The passes of ${id}: a slot canyon through the mountains. ${ways.out ? 'It has a way on, to the north.' : 'It has NO way on: it is the last land, and the mountains to the north are whole.'} ${ways.in ? 'It has a way in, from the south, that you came through.' : 'It has NO way in: nobody walked here.'}
Expect: where there is a canyon, a narrow crack in the mountain, rock walls close on both sides, no grass or trees in it, and a little
way in a heap of fallen rock fills it from wall to wall, plainly the end of the way for now (not a smooth wall, not an invisible stop).
Where there is no canyon, ordinary mountainside, no crack, no stub of a tunnel. The save doctor (a figure of light) never comes.`,
  async run(t) {
    await t.page((pt, q) => {
      if (!q) pt.newGame();
      pt.setPhase(0.3); pt.step(1); pt.G.hp = 1e6; pt.G.foes.clear?.();
    }, query);
    const has = await t.page(() => ({ out: window.playtest.G.world.passShut('out'), in: window.playtest.G.world.passShut('in') }));
    t.check(`the way on is ${ways.out ? 'there, and shut by rockfall' : 'not there'}`, ways.out ? has.out !== null : has.out === null, has);
    t.check(`the way in is ${ways.in ? 'there, and shut by rockfall' : 'not there'}`, ways.in ? has.in !== null : has.in === null, has);
    for (const way of ['out', 'in']) {
      const mouth = way === 'out' ? 0 : L, into = way === 'out' ? 1 : -1;
      // From the land, looking at where the mouth is (or would be).
      await t.page((pt, p) => { pt.teleport(p[0], p[1] + p[2] * 40, p[2] > 0 ? Math.PI : 0); pt.step(1); }, [...at(way, mouth), into]);
      await t.shot(`${way}-mouth`, `Where the way ${way === 'out' ? 'on' : 'in'} ${ways[way] ? 'is' : 'would be'}, from 40 m inside the land, game camera`);
      await t.shot(`${way}-above`, `The same from above`, { focus: [at(way, mouth + into * 20)[0], 10, at(way, mouth + into * 20)[1]], dist: 90, height: 60, angle: way === 'out' ? 0.4 : Math.PI + 0.4, aim: 0, fov: 55 });
      if (!ways[way]) continue;
      // Walk in as far as you can: you stop at the rocks, and nobody comes to rescue you.
      const walk = await t.page((pt, p) => {
        const G = pt.G;
        pt.walkTo([p.mouth[0], 0, p.mouth[1]], { reach: 1.5, max: 30 });
        pt.walkTo([p.far[0], 0, p.far[1]], { reach: 1, max: 25, blocked: true });
        const q = G.inWayOn() ?? G.inWayIn();
        pt.step(14); // the save doctor looks every 6 s
        const ills = G.doctor.diagnose().map((i) => i.id), stop = G.ppos.clone(), yaw = G.yaw;
        const back = pt.walkTo([p.mouth[0], 0, p.mouth[1]], { reach: 1.5, max: 30 }); // and out again
        pt.teleport(stop.x, stop.z, yaw); pt.step(0.5); // for the picture
        return { s: q ? +q.s.toFixed(1) : null, ills, back };
      }, { mouth: at(way, mouth), far: at(way, mouth + into * 40) });
      t.note(walk);
      t.check(`the rockfall stops you in the way ${way}`, walk.s !== null && (way === 'out' ? walk.s < 14 : walk.s > L - 14), walk);
      t.check(`and you can walk back out of the way ${way}`, walk.back >= 0, walk);
      t.check(`in the way ${way}, the save doctor finds nothing wrong`, !walk.ills.length, walk);
      await t.shot(`${way}-rocks`, `Stopped at the rockfall in the way ${way === 'out' ? 'on' : 'in'}, game camera`);
    }
  },
});
export default pass('', 'the valley', { out: true, in: false });
