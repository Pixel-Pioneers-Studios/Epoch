/** A new player's first load (main.ts `fresh`, models.ts `laterModels`): Epoch I's models only, the rest after the title. */
export default {
  about: `A first visit, with no save of any kind (&lazy: other playtests load everything at once). Expect: the models only later epochs
need (oxen, goats, dogs, the cart, Epoch IV and V's things, the clothes of 430 BCE) are fetched only after the title shows, Epoch I plays
without them, they arrive in the background, and Epoch II then has its goats and dogs.`,
  query: 'lazy',
  async run(t) {
    const when = await t.page(() => {
      const title = performance.getEntriesByName('epoch-title')[0]?.startTime;
      const glb = performance.getEntriesByType('resource').filter((e) => /\.glb/.test(e.name)).map((e) => [e.name.split('/').pop().split('?')[0], Math.round(e.startTime)]);
      return { title: title && Math.round(title), glb };
    });
    const later = /^(ox|goat|dog|harness|epoch4|epoch5|clothes_\w+)\.glb$/;
    const early = when.glb.filter(([n, s]) => later.test(n) && !(s >= when.title));
    t.check('The title shows before any model only later epochs need is asked for', when.title > 0 && !early.length, early.length ? early : when.title);
    t.check('Epoch I\'s own models came before the title', when.glb.filter(([n]) => !later.test(n)).every(([, s]) => s < when.title), when.glb);

    await t.page((pt) => pt.newGame(true));
    await t.step(20);
    const s = await t.state();
    t.check('Epoch I plays', s.mode === 'play' && !s.player.dead, s.mode);

    const done = await t.page(async () => { const M = await import(new URL('src/models.ts', document.baseURI).href.replace(location.search, '')); await M.laterModels(); return M.laterLoaded(); });
    t.check('The later models arrive in the background', done === true);
    const e2 = await t.page((pt) => {
      const G = pt.G;
      pt.resume(2, 'wanderer');
      pt.step(5);
      return { epoch: G.epoch, mode: G.mode, goats: G.beasts.goats.length, dogs: G.beasts.dogs.length };
    });
    t.check('Epoch II after them has its goats and dogs', e2.epoch === 2 && e2.mode === 'play' && e2.goats > 0 && e2.dogs > 0, e2);
    await t.shot('epoch2', 'Epoch II, after the later models came in the background', { focus: 'fire', dist: 30, height: 18, angle: 0.6 });
  },
};
