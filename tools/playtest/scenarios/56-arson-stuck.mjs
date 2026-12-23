export default {
  about: `The one with the torch is held fast in a street and can get no closer to the house of tablets (here: put back on the same spot every frame).
Expect: after a while he throws the torch down and runs for his ship, and the raid ends. A night must never hang on a raider who cannot get there.`,
  query: 'epoch=4',
  async run(t) {
    const r = await t.page((pt) => {
      const G = pt.G, s = G.siege;
      G.met = G.contacted = G.seen = G.armed = G.bloomBuilt = G.bloomed = true; G.granary = 16; G.askT = 1e9;
      pt.setPhase(0.75); pt.teleport(-30, 40, 0); pt.step(0.5);
      s.begin();
      const him = () => s.raiders.find((x) => x.arson);
      const ashore = pt.until(() => { G.hp = 100; return s.broke && s.ships.every((x) => x.landed) && !s.raiders.some((x) => x.state === 'ship' || x.state === 'hop') && him()?.state === 'run'; }, 60);
      for (const x of s.raiders) if (!x.arson) { s.setState(x, 'flee'); x.pos.copy(s.landing(x.ship)); }
      pt.teleport(-60, 60, 0);
      const h = him(), at = h.pos.clone();
      const gave = pt.until(() => { G.hp = 100; if (h.arson) h.pos.copy(at); return !h.arson; }, 40);
      const state = h.state, torch = h.torch;
      const over = pt.until(() => { G.hp = 100; return !s.alarm; }, 120);
      return { ashore, gave, state, torch, house: G.house, over };
    });
    t.check('he gives it up', r.ashore >= 0 && r.gave >= 20 && r.state === 'flee' && !r.torch, r);
    t.check('the house of tablets is not lit', r.house !== 1, r);
    t.check('and the raid ends', r.over >= 0, r);
  },
};
