export default {
  about: `Every night used to say "for the first time, the dark holds no terror". Expect it
once only, then nothing or a quieter line.`,
  async run(t) {
    const nights = await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = G.everLit = G.fireLit = G.fireBuilt = true;
      G.fuel = 100;
      const seen = [];
      for (let d = 0; d < 4; d++) {
        pt.setPhase(0.6); pt.step(0.5);
        const n0 = pt.toasts.length;
        G.phase = 0.79; pt.step(8); G.fuel = 100; G.fireLit = true;
        seen.push(pt.toasts.slice(n0).map((x) => x.text).filter((x) => /night|dark/i.test(x)));
      }
      return seen;
    });
    t.note(nights);
    const first = nights.flat().filter((x) => /first time/i.test(x));
    t.check('"for the first time" is said once, not every night', first.length === 1, first);

  },
};
