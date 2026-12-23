export default { about: 'Dogs, goats and the ox team among people. Expect: the small ones go round people, and people step out of the way of the team.', async run(t) {
  for (const epoch of [2, 3]) {
    const r = await t.page((pt, e) => {
      pt.resume(e); const G = pt.G, b = G.beasts, f = G.world.firePos; pt.setPhase(0.12); pt.step(3); G.npcSpeaksFirst = () => {};
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(1); }
      if (e === 3 && !G.carts.length) { const p = G.openSpot(G.store.pos, 5, 12) ?? G.store.pos; G.placeCart(p.x, p.z); }
      pt.teleport(f.x + 3, f.z + 3); const n = { dog: 0, goat: 0, team: 0 }, hit = { dog: 0, goat: 0, team: 0 }, long = { dog: 0, goat: 0 }, run = new Map();
      for (let s = 0; s < 120; s += 0.1) {
        if (G.phase > 0.5) pt.setPhase(0.2); pt.step(0.1);
        const who = [...G.npcs, ...G.villagers].filter((q) => q.rig.root.visible && !q.inside).map((q) => q.pos), T = b.team;
        for (const [k, list] of [['dog', b.dogs], ['goat', b.goats]]) for (const a of list) {
          n[k]++; const on = [0.32, 0, -0.32].some((d) => who.some((p) => Math.hypot(a.pos.x + Math.sin(a.face) * d - p.x, a.pos.z + Math.cos(a.face) * d - p.z) < 0.28));
          if (on) { hit[k]++; run.set(a, (run.get(a) ?? 0) + 0.1); long[k] = Math.max(long[k], run.get(a)); } else run.set(a, 0);
        }
        if (T.sp > 0.3 && T.wagon) { n.team++; if ([...b.oxen.map((o) => o.pos), T.pos].some((q) => who.some((p) => Math.hypot(q.x - p.x, q.z - p.z) < 0.45))) hit.team++; }
      }
      return { dog: +(hit.dog / n.dog).toFixed(4), goat: +(hit.goat / n.goat).toFixed(4), team: +(hit.team / (n.team || 1)).toFixed(4), long: { dog: +long.dog.toFixed(1), goat: +long.goat.toFixed(1) } };
    }, epoch);
    t.check(`Epoch ${epoch}: dogs and goats go round people, not through them`, r.dog < 0.01 && r.goat < 0.01 && r.long.dog < 0.6 && r.long.goat < 0.6, r);
    if (epoch === 3) t.check('people get out of the way of the ox team', r.team < 0.02, r);
  }
} };
