const WORDS = { 1: /sharp stone/, 2: /no longer bows/, 3: /priests/, 4: /priests/ };

export default {
  about: `Envy of your power (set high here) makes one of the people a rival, in each of the four epochs. The line that announces it
should fit the age: a sharp stone in the Stone Age, the old stories in the first village, the priests in the towns and the city. Then
what the rival visibly does should match the words: glaring from across the fire or square, not looking away, a stone turned over in the hands
in Epoch I. Then they come at you with a stone (Epoch I) or a blade, and drop it and run when beaten.`,
  async run(t) {
    for (const epoch of [1, 2, 3, 4]) {
      const made = await t.page((pt, epoch) => {
        if (epoch === 1) pt.newGame(); else pt.resume(epoch, 'ascendant');
        const G = pt.G; G.path = 'ascendant'; G.askT = 1e9; G.foes?.clear?.();
        pt.setPhase(0.3);
        // Past first contact and any kneeling on arrival, so that they are about their day.
        G.met = G.contacted = G.seen = G.everLit = G.fireLit = G.fireBuilt = true;
        pt.step(8);
        for (const n of G.npcs) { n.task = 'wander'; n.inside = false; n.target = null; n.errand = null; n.wait = 1; G.setNpcHeld(n, null); }
        const c = G.world.firePos; pt.teleport(c.x + 3, c.z + 3); pt.step(1);
        const from = pt.toasts.length;
        G.envy = 95; G.rivalCd = 0;
        pt.until(() => G.rival, 60);
        const line = pt.toasts.slice(from).map((x) => x.text);
        const n = G.rival?.n;
        return { name: n?.name, role: n?.role, line, priests: G.npcs.filter((x) => x.role === 'priest').length };
      }, epoch);
      const said = made.line.find((l) => made.name && l.includes(made.name)) ?? '';
      t.check(`Epoch ${epoch}: a rival starts brooding, with the line of that age`, WORDS[epoch].test(said) && (epoch === 1) === /sharp stone/.test(said), made);

      // What a player sees of the brooding, over twelve seconds standing still.
      const brood = await t.page((pt) => {
        const G = pt.G, r = G.rival, n = r.n, out = [];
        r.t = 1e9;
        for (let i = 0; i < 12; i++) {
          pt.step(1);
          const to = Math.atan2(G.ppos.x - n.pos.x, G.ppos.z - n.pos.z), off = Math.atan2(Math.sin(to - n.face), Math.cos(to - n.face));
          out.push({ task: n.task, held: n.held ?? null, dist: +n.pos.distanceTo(G.ppos).toFixed(1), bodyOffDeg: Math.round(off * 180 / Math.PI), work: +(n.work ?? 0).toFixed(1), squat: +(n.squat ?? 0).toFixed(1) });
        }
        return out;
      });
      t.note({ epoch, brood });
      await t.film(`brood-${epoch}`, `Epoch ${epoch}: the rival while brooding`, { focus: `npc:${made.name}`, frames: 6, every: 0.8, dist: 5, height: 1.8 });
      await t.page((pt) => pt.step(2)); // give the camera back to the game after the film
      await t.shot(`brood-${epoch}-game`, `Epoch ${epoch}: what the player sees when the line comes up`);

      const come = await t.page((pt) => {
        const G = pt.G, r = G.rival, from = pt.toasts.length;
        r.t = 0;
        pt.until(() => r.stage === 'stalk' || r.n.task === 'assail', 20);
        pt.step(0.6);
        return { stage: r.stage, held: r.n.held, line: pt.toasts.slice(from).map((x) => x.text) };
      });
      t.check(`Epoch ${epoch}: they come for you, armed for the age`, come.stage === 'stalk' && come.held === { 1: 'rock', 2: 'club', 3: 'copperaxe', 4: 'sword' }[epoch], come);
      await t.shot(`stalk-${epoch}`, `Epoch ${epoch}: the rival coming at you`, { focus: `npc:${made.name}`, dist: 4, height: 1.6, angle: 0.8 });

      const beaten = await t.page((pt) => {
        const G = pt.G, from = pt.toasts.length;
        G.strikeRival(200);
        pt.step(1);
        return pt.toasts.slice(from).map((x) => x.text);
      });
      t.check(`Epoch ${epoch}: beaten, they drop the right weapon`, beaten.some((l) => l.includes({ 1: 'drops the stone', 2: 'drops the club', 3: 'drops the copper axe', 4: 'drops the iron sword' }[epoch])), beaten);
    }
  },
};
