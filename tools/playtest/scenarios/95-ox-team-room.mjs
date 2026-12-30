export default {
  about: `Room round the ox team in Epoch 3 (7i, 7a). Expect: while the yoke goes on and while sacks go on and off, nobody but
the driver stands still inside the team: not among the oxen, not between their rumps and the cart. Walking past is fine.`,
  async run(t) {
    const r = await t.page((pt) => {
      pt.resume(3); const G = pt.G, b = G.beasts, T = b.team, f = G.world.firePos;
      // Nobody gets a word in: whoever comes over to speak is turned away, as if you had shaken your head. (A plain no-op left
      // them standing at your elbow for good, which put them in the team whenever the cart drew up by you.)
      pt.setPhase(0.1); pt.step(3); G.npcSpeaksFirst = (n) => G.giveUpApproach(n); G.askT = 1e9; for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(1); }
      pt.setPhase(0.1);
      if (!G.fieldSpots().length) return { noFields: true };
      if (!G.carts.length) { const p = G.openSpot(G.store.pos, 5, 12) ?? G.store.pos; G.placeCart(p.x, p.z); }
      pt.teleport(f.x + 3, f.z + 3); pt.step(1);
      // Ten minutes of game time, the day held: yoking, loading and unloading, sampled every half second. Somebody counts as standing in the
      // team if they are inside it (no margin) and moved less than 10 cm since the last sample.
      const was = new Map(), seen = {}, who = {};
      let samples = 0, standing = 0, s = 0;
      for (; s < 600; s += 0.5) {
        if (G.phase > 0.5) pt.setPhase(0.1);
        pt.step(0.5);
        const st = T.state;
        if (st !== 'yoking' && st !== 'load' && st !== 'unload') { was.clear(); continue; }
        seen[st] = (seen[st] ?? 0) + 1; samples++;
        for (const n of [...G.npcs, ...G.villagers]) {
          if (n === b.driver || n.hide || n.inside || !n.rig.root.visible) continue;
          const p = was.get(n), still = p && Math.hypot(p[0] - n.pos.x, p[1] - n.pos.z) < 0.1;
          was.set(n, [n.pos.x, n.pos.z]);
          if (still && b.inTeam(n.pos.x, n.pos.z, 0)) { standing++; const k = `${n.name ?? n.role ?? 'villager'}:${n.task ?? (n.work ? 'work-' + (n.work.act ?? 'go') : n.target ? 'going' : 'idle')}${n.gawk > 0 ? ':gawk' : ''}${!n.task && n.target && b.inTeam(n.target.x, n.target.z, 0) ? ':to-in' : ''}:${st}`; who[k] = (who[k] ?? 0) + 1; }
        }
      }
      return { samples, standing, seen, who, trips: T.trips };
    });
    t.note(r);
    t.check('the team was watched yoking, loading and unloading', !r.noFields && r.seen.yoking > 0 && r.seen.load > 0 && r.seen.unload > 0, r);
    // Somebody held up a moment while walking past the cart, or a farmer at the edge of their plot, can count for a few
    // samples (0 to 1.2% with the fix); people picking places to stand in the team made it 20 to 40% before it.
    t.check('nobody but the driver stands in among the oxen or between them and the cart', r.standing <= r.samples * 0.02, r);
  },
};
