/** Really reload the page and load `snap`, as the menu would, without stepping the game: what the load itself left. */
async function reload(t, snap) {
  await t.page(() => { window.__old = true; location.href = location.pathname + '?playtest'; });
  await t.back();
  return t.page((pt, snap) => {
    document.getElementById('title')?.classList.add('hidden');
    const G = pt.G;
    G.loadSnapshot(snap);
    const yard = G.carts.filter((c) => c.visible && G.inCartYard(c.position.x, c.position.z)).length;
    const was = G.carts.map((c) => [c.position.x, c.position.z]);
    G.clearCartYard(); // a second call must change nothing
    const same = G.carts.every((c, i) => c.position.x === was[i][0] && c.position.z === was[i][1]);
    const logged = G.layout.filter((b) => b.k === 'cart' && G.inCartYard(b.x, b.z)).length;
    return { yard, same, logged, carts: G.carts.length };
  }, snap);
}

export default {
  about: `An old Epoch V save with carts parked in the ox cart yard in front of the store (towns grown before the yard was kept clear).
Expect: once loaded no cart stands in the yard, a second clearing moves nothing, the next save records the new places, and the ox
team gets out from the store door to a field and back with sacks in sane time.`,
  query: 'epoch=5',
  async run(t) {
    // Wall the yard in, as the old towns could: three carts round the turning ground, saved before anything moved them.
    const before = await t.page((pt) => {
      const G = pt.G, s = G.store;
      pt.step(1);
      const out = s.door.clone().sub(s.pos).setY(0).normalize(), side = { x: out.z, z: -out.x };
      const c = { x: s.door.x + out.x * 3, z: s.door.z + out.z * 3 };
      for (const [f, k] of [[1.5, -2.6], [3.2, 0], [1.5, 2.6]]) G.placeCart(s.door.x + out.x * f + side.x * k, s.door.z + out.z * f + side.z * k);
      const snap = G.snapshot();
      const yard = snap.base.layout.filter((b) => b.k === 'cart' && G.inCartYard(b.x, b.z)).length;
      return { snap, yard, carts: G.carts.length, centre: c };
    });
    t.check('the save has carts standing in the yard', before.yard >= 3, { yard: before.yard, carts: before.carts });
    const loaded = await reload(t, before.snap);
    t.note(loaded);
    t.check('after the load no cart stands in the yard', loaded.yard === 0 && loaded.carts === before.carts, loaded);
    t.check('clearing the yard again moves nothing', loaded.same, loaded);
    t.check('the layout the next save records has no cart in the yard', loaded.logged === 0, loaded);
    await t.shot('yard', 'The store yard after the load, from above', { focus: [before.centre.x, 0, before.centre.z], dist: 16, height: 14, angle: 0.6 });
    await t.shot('yard-low', 'The store door after the load', { focus: [before.centre.x, 0, before.centre.z], dist: 10, height: 2.5, angle: 0.6 });
    const run = await t.page((pt) => {
      const G = pt.G, b = G.beasts, T = b.team, door = G.store.door;
      G.npcSpeaksFirst = () => {}; G.askT = 1e9; G.seen = true;
      pt.setPhase(0.1);
      let s = 0, away = null, load = null;
      for (; s < 240 && load === null; s += 0.1) {
        if (G.phase > 0.5) pt.setPhase(0.15);
        pt.step(0.1);
        if (away === null && T.state === 'toField' && Math.hypot(T.pos.x - door.x, T.pos.z - door.z) > 12) away = +s.toFixed(1);
        if (T.state === 'load') load = +s.toFixed(1);
      }
      return { away, load, state: T.state, wagon: !!T.wagon, yard: G.carts.filter((c) => c.visible && G.inCartYard(c.position.x, c.position.z)).length };
    });
    t.check('the ox team gets 12 m clear of the store door within 90 s', run.away !== null && run.away < 90, run);
    t.check('and reaches a field and loads within 4 minutes', run.load !== null, run);
    t.check('no cart has come back into the yard', run.yard === 0, run);
    await t.shot('team', 'The ox team at the field after the load', { focus: 'ox:0', dist: 9, height: 3.2, angle: 0.9 });
  },
};
