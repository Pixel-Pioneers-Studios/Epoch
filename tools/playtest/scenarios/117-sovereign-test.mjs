/** Sovereign's test on the No-technology route (src/sovereigntest.ts). */
export default {
  about: `On No technology, with the kit on you, when a power would save a life he comes to the edge of sight to watch
whether you break: the bitten one in Epoch I before any fire, someone down in a fight in Epochs I to III, someone sick in
the Epoch V plague (117-sovereign-test-1). Once an epoch. Use the power and the route is left, he goes, and the marked talk comes that night.
Hold, and when the danger is over he goes and says one line about it at your next talk.`,
  async run(t) {
    /* ------------------------------------------------ Epoch I, the bite: he comes, you patch, the route is left */
    const used = await t.page(async (pt) => {
      pt.newGame(false); const G = pt.G;
      G.hp = 1e6; G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      G.kitOn = true; G.arrival = null;
      const i = G.npcs.findIndex((n) => n.hp > 0 && !n.inside);
      const n = G.npcs[i];
      G.bitten = i;
      n.pos.copy(G.ppos).add(new (G.ppos.constructor)(Math.sin(G.pface) * 4, 0, Math.cos(G.pface) * 4));
      const before = { route: G.route, need: G.sovTest.need()?.kind ?? null, lit: G.everLit };
      await G.sovereignForm.place(n.pos.x, 0, n.pos.z); G.sovereignForm.remove(); // fetch his models first
      pt.step(0.5);
      for (let k = 0; k < 20 && !G.sovereignForm.rig; k++) await Promise.resolve();
      const at = G.sovereignForm.rig?.root.position;
      const came = { on: G.sovTest.on, dist: at ? +Math.hypot(at.x - n.pos.x, at.z - n.pos.z).toFixed(1) : null, toast: document.body.innerText.includes('watching you') };
      // The patch, as the F option on the bite does.
      G.days.mend(); G.powers.use('patch', n.pos, [n]);
      pt.step(0.5);
      const after = { route: G.route, on: G.sovTest.on, form: !!G.sovereignForm.rig, owe: [...G.done].filter((k) => k.startsWith('sovtest:owe')) };
      const same = G.sovTalk.owed();
      G.day += 1;
      return { before, came, after, same, next: G.sovTalk.owed() };
    });
    t.note(used);
    t.check('Epoch I, No technology, kit on, the bitten one before any fire: he comes to the edge, about 38 m beyond them', used.before.route === 'none' && used.before.need === 'bite' && !used.before.lit && used.came.on === 'bite' && used.came.dist > 30 && used.came.dist < 45, used);
    t.check('patch the bite: the route is left, he goes at once, nothing owed', used.after.route === 'neutral' && used.after.on === null && !used.after.form && used.after.owe.length === 0, used);
    t.check('the marked talk is owed from the next day, not the same one', used.same === null && used.next === 'mark', used);

    /* ------------------------------------------------ Epoch II, someone down: you hold; he says one line at the talk */
    const held = await t.page(async (pt) => {
      pt.resume(2, 0); const G = pt.G;
      G.hp = 1e6; G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      G.kitOn = true; G.arrival = null;
      const n = G.npcs.find((x) => x.hp > 0 && !x.inside && x.task === 'wander') ?? G.npcs[0];
      pt.teleport(n.pos.x, n.pos.z - 4, 0); // you, 4 m off, facing them
      n.task = 'down'; n.timer = 0;
      pt.step(0.5);
      for (let k = 0; k < 20 && !G.sovereignForm.rig; k++) await Promise.resolve();
      const came = G.sovTest.on;
      n.task = 'recover'; n.timer = 0;
      pt.step(17);
      const owe = [...G.done].filter((k) => k.startsWith('sovtest:owe'));
      const gone = { on: G.sovTest.on, form: !!G.sovereignForm.rig, route: G.route };
      // The talk for Epoch II, as at night: his line comes first.
      const owed = G.sovTalk.owed();
      await G.sovTalk.come('talk');
      const text = document.getElementById('dlg-text').textContent;
      pt.say(1); pt.say(1);
      return { came, owe, gone, owed, text, said: [...G.done].filter((k) => k.startsWith('sovtest:said')), again: G.sovTest.owed() };
    });
    t.note(held);
    t.check('Epoch II: someone down, he comes; you hold, the danger passes, he goes and you are owed a line', held.came === 'down' && held.owe.length === 1 && /down/.test(held.owe[0]) && held.gone.on === null && !held.gone.form && held.gone.route === 'none', held);
    t.check('at the next talk he says it first, once', held.owed === 'talk' && /let them get up on their own/.test(held.text) && held.said.length === 1 && held.again === null, held);

  },
};
