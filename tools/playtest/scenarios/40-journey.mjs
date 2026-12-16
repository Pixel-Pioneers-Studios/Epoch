/** The next land is being built on the same page: step time (the map and the build wait on timers) until a new game has taken over. */
const arrive = async (t) => {
  const t0 = Date.now();
  while (!(await t.page((pt) => { pt.step(0.2); return pt.G !== window.__old; }))) {
    if (Date.now() - t0 > 60000) throw new Error('no new land was built');
  }
};
export default {
  about: `The whole road: the valley, then the hills, then the rivers, then the coast, each reached by finishing the epoch before. Expect: a
map with a route drawn across real country and the years running down; "Walk in" once it is ready; then you, alone on the road, with a spear and a pot of
salve, the new town some way off, and somebody waiting beside the path. What you taught and were given comes with you.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = G.everLit = G.fireLit = true;
      ['firekeeper', 'hunter', 'hideworker'].forEach((r, i) => { G.npcs[i].role = r; });
      G.edge = 1; G.setDressed('hides');
      pt.step(1);
    });
    const names = { 2: 'hills', 3: 'rivers', 4: 'coast' };
    for (const e of [2, 3, 4]) {
      const before = await t.page((pt) => {
        const G = pt.G; G.foes.clear(); G.endEpoch(); pt.step(2);
        return { mode: G.mode, taught: G.npcs.filter((n) => n.role).map((n) => n.role), edge: G.edge, trust: Math.round(G.trust) };
      });
      await t.grab(`summary-${e}`, `The end of epoch ${e - 1}`);
      await t.page((pt) => { window.__old = pt.G; pt.G.nextEpoch(); pt.step(1.2); });
      await arrive(t);
      await t.page((pt) => pt.step(3.4));
      await t.grab(`map-${e}`, 'On the way');
      await t.page((pt) => pt.step(6));
      await t.grab(`there-${e}`, 'Arrived');
      const go = await t.page((pt) => { const b = document.querySelector('.j-go'); const ok = !!b && !b.disabled; b?.click(); return ok; });
      t.check(`the map lets you go on (${names[e]})`, go);
      await t.page((pt) => pt.step(1.5));
      await t.shot(`road-${e}`, 'On the road, game camera');
      const s = await t.page((pt) => {
        const G = pt.G, f = G.world.firePos;
        return { epoch: G.epoch, mode: G.mode, paused: G.paused, map: !!document.getElementById('journey'), far: Math.round(Math.hypot(G.ppos.x - f.x, G.ppos.z - f.z)), spear: G.inv.spear, salve: G.inv.salve, edge: G.edge, dressed: G.dressed, band: G.foes.bands.map((b) => `${b.id}:${b.foes.length}`), roles: G.inherited, hash: G.world.place?.id };
      });
      t.check(`in epoch ${e}, outside the town, equipped`, s.epoch === e && s.mode === 'play' && !s.paused && !s.map && s.far > 45 && s.spear >= 1 && s.salve >= 1 && s.edge === before.edge, { ...s, before });
      const prints = await t.page((pt) => ({ slow: window.landPrint, fresh: pt.worldPrint(true) }));
      t.check(`built a little at a time, it is the same land as built all at once (${names[e]})`, JSON.stringify(prints.slow) === JSON.stringify(prints.fresh), prints);
      const ambush = await t.page((pt) => {
        const G = pt.G, f = G.world.firePos, w = G.world.nav.path(G.ppos.x, G.ppos.z, f.x, f.z).way;
        G.hp = 100; let met = false;
        for (let i = 0; i < w.length && !met; i += 2) { pt.walkTo([w[i], 0, w[i + 1]], { reach: 1.2, max: 25 }); met = pt.toasts.some((x) => /waiting for somebody/.test(x.text)); }
        const b = G.foes.live()[0]; if (b) { G.yaw = Math.atan2(b.pos.x - G.ppos.x, b.pos.z - G.ppos.z); pt.step(1.2); }
        return { met, bands: G.foes.bands.map((b) => [b.id, b.awake, Math.round(b.home.x), Math.round(b.home.z)]), hp: Math.round(G.hp), at: [Math.round(G.ppos.x), Math.round(G.ppos.z)] };
      });
      t.check('somebody was waiting by the road', ambush.met, ambush);
      await t.shot(`ambush-${e}`, 'Who was waiting, game camera');
      await t.page((pt) => { pt.G.foes.clear(); pt.G.hp = 100; pt.G.dead = false; pt.step(7); });
      t.note(await t.page((pt) => pt.toasts.slice(-3).map((x) => x.text)));
    }
    const build = await t.page(() => window.landBuild);
    t.note({ build });
    // A frame at 60 fps is 17 ms. The switch to the new game is still one longer pause (see DEVLOG): it is measured, not judged, here.
    t.check('building the next land never holds a frame up for more than 25 ms', build.length === 3 && build.every((b) => b.worst <= 25), build);
  },
};
