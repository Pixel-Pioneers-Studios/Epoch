import { comeBack, told, same, diff } from './65-plague.mjs';

export default {
  about: `Epoch V, the worst plague there can be: nobody does anything about it for days. Expect: never more than a third die, never all of the people
you can teach, somebody who can still learn every lesson at every moment, and it ends on its own.`,
  query: 'epoch=5',
  async run(t) {
    const r = await t.page((pt) => {
      const G = pt.G, c = G.city5, p = c.plague; G.askT = 1e9; G.met = true;
      c.ship = 4; p.begin(); p.budget = 999;
      const start = p.start; let free = 99, named = 99, most = 0, t = 0;
      while (t < 900) {
        pt.step(5); t += 5; G.hp = 100; G.food = 60;
        const can = G.npcs.filter((n) => p.of(n).s === 0 || p.of(n).s === 4).filter((n) => G.spare(n)).length;
        free = Math.min(free, can); named = Math.min(named, G.npcs.length); most = Math.max(most, p.down().length);
        if (!p.down().length && t > 200) break;
      }
      return { start, deaths: p.deaths(), max: p.maxDeaths(), dead: p.dead, ever: p.ever, free, named, most, t, left: p.down().length, stray: G.npcs.filter((n) => n.task === 'ill' && p.of(n).s !== 2 && p.of(n).s !== 3).length };
    });
    t.check('people do die of it if nobody helps', r.deaths > 0, r);
    t.check('never more than a third', r.deaths <= r.max && r.deaths <= r.start / 3, r);
    t.check('there is always somebody who can be taught', r.free >= 3 && r.named >= 7, r);
    t.check('and nobody is left stuck in a sickness that is over', !r.stray, r);
    const a = await t.page(told);
    await comeBack(t, a.snap);
    const b = await t.page(told);
    t.check('a reload does not bring the dead back', same(a, b), diff(a, b));
  },
};
