export default {
  about: `The optional teaching goals (a potter, a baker...) used to give a Trust number and nothing about how to get there. Expect each one
to name its next step: what to fetch (with counts and where), the Trust still to earn, or who to talk to.`,
  query: 'epoch=2',
  async run(t) {
    const goals = await t.page((pt) => {
      const G = pt.G;
      G.feasted = true; G.harvested = true; G.trust = 10;
      G.inv.clay = 1; pt.step(0.5);
      const a = G.legacy().find((o) => o.id === 'potter').text;
      G.inv.clay = 2; pt.step(0.5);
      const b = G.legacy().find((o) => o.id === 'potter').text;
      G.trust = 90; pt.step(0.5);
      const c = G.legacy().find((o) => o.id === 'potter').text;
      return { a, b, c, all: G.legacy().map((o) => o.text) };
    });
    t.note(goals);
    const plain = (s) => s.replace(/<[^>]+>/g, '');
    t.check('short of clay: says how much more, and where', /clay 1\/2/.test(plain(goals.a)) && /western rocks/.test(plain(goals.a)), plain(goals.a));
    t.check('enough clay, too little Trust: says so, with the number', /earn Trust \(10\/45\)/.test(plain(goals.b)), plain(goals.b));
    t.check('ready: names somebody to talk to', /talk to \S+ \(E\)/.test(plain(goals.c)), plain(goals.c));
    await t.shot('goals', 'The goal list with its next steps, game camera');
  },
};
