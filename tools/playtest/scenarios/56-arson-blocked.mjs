export default {
  about: `The raid of 56-arson, but you stand square in the way of the one with the torch and do nothing. Expect: he cuts at you, then shoves past
and goes on to the house of tablets, so the raid still ends. (He used to stand and trade blows with you for good, and the night never ended.)`,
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
      // Step in front of him, between him and the house.
      const h = him(), f = s.city.site.front, d = f.clone().sub(h.pos).setY(0).normalize();
      pt.teleport(h.pos.x + d.x * 1.2, h.pos.z + d.z * 1.2, Math.atan2(-d.x, -d.z));
      const fought = pt.until(() => { G.hp = 100; return h.state === 'fight'; }, 3);
      const lit = pt.until(() => { G.hp = 100; return G.house === 1; }, 60);
      const over = pt.until(() => { G.hp = 100; return !s.alarm; }, 120);
      return { ashore, fought, lit, over };
    });
    t.check('he turns on you when you block him', r.ashore >= 0 && r.fought >= 0, r);
    t.check('but goes on and lights the house of tablets', r.lit >= 0, r);
    t.check('and the raid ends', r.over >= 0, r);
  },
};
