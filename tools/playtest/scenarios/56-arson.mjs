export default {
  about: `A raid nobody stops, in which the looters go home early with their grain while the one with the torch is still in the streets. Expect:
he does not turn back with them, because nobody beat them: he goes on to the house of tablets and lights it, then runs for his ship.`,
  query: 'epoch=4',
  async run(t) {
    const r = await t.page((pt) => {
      const G = pt.G, s = G.siege;
      G.met = G.contacted = G.seen = G.armed = G.bloomBuilt = G.bloomed = true; G.granary = 16; G.askT = 1e9;
      pt.setPhase(0.75); pt.teleport(-30, 40, 0); pt.step(0.5);
      s.begin();
      const him = () => s.raiders.find((x) => x.arson);
      const ashore = pt.until(() => { G.hp = 100; return s.broke && s.ships.every((x) => x.landed) && !s.raiders.some((x) => x.state === 'ship' || x.state === 'hop') && him()?.state === 'run'; }, 60);
      // Everybody else is on the way home.
      for (const x of s.raiders) if (!x.arson) { s.setState(x, 'flee'); x.pos.copy(s.landing(x.ship)); }
      const routed = pt.until(() => { G.hp = 100; return s.routed; }, 5), then = him()?.state ?? null;
      const lit = pt.until(() => { G.hp = 100; return G.house === 1; }, 60);
      const over = pt.until(() => { G.hp = 100; return !s.alarm; }, 120);
      return { ashore, routed, then, lit, over };
    });
    t.check('the rest have gone, and he has not turned back', r.ashore >= 0 && r.routed >= 0 && r.then === 'run', r);
    t.check('he lights the house of tablets', r.lit >= 0, r);
    t.check('and the raid still ends', r.over >= 0, r);
  },
};
