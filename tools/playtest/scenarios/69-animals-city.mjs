export default {
  about: `The animals in Epoch V. Expect: dogs that belong to somebody and keep by them, goats that stay inside the wall by day and lie down at home by night, and the ox team
hauling sacks from field to store and back, never through the wall.`,
  query: 'epoch=5',
  async run(t) {
    const start = await t.page((pt) => {
      const G = pt.G, b = G.beasts, f = G.world.firePos; G.askT = 1e9; G.seen = G.met = G.contacted = true;
      pt.setPhase(0.1); if (!G.carts.length) { const p = G.openSpot(G.store.pos, 5, 12) ?? G.store.pos; G.placeCart(p.x, p.z); }
      pt.teleport(f.x + 3, f.z + 3); pt.step(20);
      return { dogs: b.dogs.map((d) => d.owner ? d.owner.name ?? 'the herder' : null), goats: b.goats.length, oxen: b.oxen.length, fields: G.fieldSpots().length, state: b.team.state };
    });
    t.check('dogs with owners, seven goats, a pair of oxen', start.dogs.length === 3 && start.dogs.every(Boolean) && start.goats === 7 && start.oxen === 2, start);
    const day = await t.page((pt) => {
      const G = pt.G, b = G.beasts, T = b.team, f = G.world.firePos, far = (p) => Math.hypot(p.x - f.x, p.z - f.z), seen = new Set(), apart = []; let s = 0, out = 0, team = 0, ghost = 0;
      const n0 = T.trips, log = []; let was = T.state;
      // Round a crowded city one leg can be a hundred metres of walking: what counts is that they get there, and never stand about on the way.
      let still = 0, longest = 0; const p = T.pos.clone();
      for (; s < 320 && !(T.trips > n0 && s > 90); s += 0.1) {
        if (G.phase > 0.5) pt.setPhase(0.12);
        pt.step(0.1); seen.add(T.state); if (T.state !== was) { was = T.state; log.push([Math.round(s), was, Math.round(Math.hypot(T.goal.x - T.pos.x, T.goal.z - T.pos.z))]); } if (T.ghost > 0) ghost += 0.1;
        if (T.pos.distanceTo(p) > 0.5 || !T.state.startsWith('to')) { still = 0; p.copy(T.pos); } else longest = Math.max(longest, still += 0.1);
        out = Math.max(out, ...b.goats.filter((o) => !o.led).map((o) => far(o.pos))); team = Math.max(team, far(T.pos), ...b.oxen.map((o) => far(o.pos)));
        for (const d of b.dogs) if (d.owner) apart.push(Math.hypot(d.owner.pos.x - d.pos.x, d.owner.pos.z - d.pos.z));
      }
      apart.sort((a, c) => a - c);
      return { s: +s.toFixed(0), trips: T.trips - n0, seen: [...seen], log, longest: +longest.toFixed(1), out: +out.toFixed(1), team: +team.toFixed(1), ghost: +ghost.toFixed(1), apart: +apart[Math.floor(apart.length * 0.9)].toFixed(1) };
    });
    t.check('the team fetches sacks and never stands about on the way', day.trips >= 1 && day.longest < 12 && day.seen.includes('load') && day.seen.includes('unload'), day);
    t.check('goats and oxen stay inside the wall', day.out < 58 && day.team < 58, day);
    t.check('dogs keep by their people', day.apart < 12, day);
    await t.shot('team', 'The ox team in the white city', { focus: 'ox:0', dist: 9, height: 3.2, angle: 0.9 });
    await t.shot('dog', 'A dog and its owner', { focus: 'dog:0', dist: 5, height: 1.8, angle: 0.8 });
    const night = await t.page((pt) => { const G = pt.G, b = G.beasts; pt.setPhase(0.62); pt.step(70); return { night: G.isNight(), down: b.goats.filter((o) => o.lie > 0.8).length, team: b.team.state, ox: b.oxen.map((o) => +o.lie.toFixed(1)) }; });
    t.check('at night the goats lie down and the oxen are out of the yoke', night.down >= 5 && night.team === 'loose', night);
    // Morning after morning, from the driver going out to the oxen to the cart rolling, as in 59-ox-team. Planned through
    // the standing cart, the driver walked into its side and was held there until the yoke went on without them (38 s).
    const mornings = await t.page((pt) => {
      const G = pt.G, b = G.beasts, T = b.team, waits = [], starts = [];
      for (let m = 0; m < 3; m++) {
        pt.setPhase(0.5); pt.until(() => T.state === 'loose', 300); pt.setPhase(0.62); pt.until(() => b.oxen.every((o) => o.lie > 0.9), 60); pt.step(5);
        const start = T.state; // the morning only counts if the team was loose at dawn
        pt.setPhase(0.065); let s = 0, y = null;
        for (; s < 120; s += 0.1) { pt.step(0.1); if (y === null && T.state === 'yoking') y = s; if (T.state === 'toField' && T.sp > 0.3) break; }
        waits.push(y === null ? null : +(s - y).toFixed(1)); starts.push(start);
      }
      return { waits, starts };
    });
    // A morning whose team was never loose (no 'yoking' state seen) used to be timed from zero and could read as a long yoking.
    t.check('every morning starts with the oxen loose and sees the yoking', mornings.starts.every((x) => x === 'loose') && mornings.waits.every((w) => w !== null), { ...mornings, note: mornings.waits.some((w) => w === null) ? 'oxen never loose this morning (no yoking seen)' : undefined });
    t.check('every morning they are yoked and away within half a minute', mornings.waits.every((w) => w !== null && w < 30), mornings);
  },
};
