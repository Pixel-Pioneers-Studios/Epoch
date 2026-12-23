import { clean, sameAgain } from './66-assembly.mjs';

export default {
  about: `Epoch V, staying behind the walls. More farm people come in through the gate, the sickness runs through once more and burns itself out inside its
limits, and there is a quiet feast for the dead. Expect: people walking in with what they could carry; a reload in every stage gives the same city.`,
  query: 'epoch=5',
  async run(t) {
    const reload = (what) => sameAgain(t, what);
    await t.page(clean);
    await t.page((pt) => { pt.G.city5.vote = 1; });
    const hold = await t.page((pt) => {
      const G = pt.G, c = G.city5, f = G.villagers.length; pt.teleport(c.country.x * 0.96, c.country.z * 0.96); pt.step(0.3);
      const what = pt.interact(); pt.step(0.3); const opts = G.ui.dialogueOpts.map((o) => [o.label.slice(0, 24), o.disabled ?? 0]); G.ui.dialogueOpts[0].fn(); pt.step(1);
      return { what, opts, war: c.war, more: G.villagers.length - f, outside: c.walkers.length, budget: c.plague.budget, goal: G.objectives().find((o) => !o.done)?.id };
    });
    t.check('you can stay behind the walls, and more people come in', hold.war === 1 && hold.more === 5 && hold.outside >= 5 && hold.goal === 'break' && /Might 20\/50/.test(hold.opts[1][1]), hold);
    await t.shot('late', 'The last of the farm people coming in through the gate', { focus: 'player', dist: 10, height: 4, angle: 2.2 });
    await reload('behind the walls');
    const over = await t.page((pt) => {
      const G = pt.G, c = G.city5, p = c.plague, at = pt.until(() => c.broken, 420, 0.1), max = p.maxDeaths();
      return { at, dead: p.deaths(), max, down: p.down().length, goal: G.objectives().find((o) => !o.done)?.id, smoke: c.smoke.visible };
    });
    t.check('the plague burns itself out, inside its limits', over.at > 0 && over.dead <= over.max && !over.down && over.goal === 'feast', over);
    await reload('it has gone');
    const feast = await t.page((pt) => {
      const G = pt.G; pt.teleport(G.world.firePos.x + 1.9, G.world.firePos.z, -Math.PI / 2); pt.step(0.3); const what = pt.interact(); pt.step(3);
      return { what, feasted: G.feasted, round: G.npcs.filter((n) => n.task === 'feast').length, left: G.objectives().filter((o) => !o.done).length };
    });
    t.check('a quiet feast at the fire ends it', /names/.test(feast.what) && feast.feasted && feast.round >= 3 && !feast.left, feast);
    await reload('after the feast');
  },
};
