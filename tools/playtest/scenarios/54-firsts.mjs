export default {
  about: `The first things that matter each get their moment. Expect: no music while you are alone, a few flute notes when you first meet someone.
The first spear: the craft menu closes, you hold the spear, and two of the tribe walk over and look at it. The first meat cooked: they come to the
fire. The first feast: everybody eats, you too. And after each, the mission panel names the next step. The second time none of that repeats.`,
  async run(t) {
    const heard = (from, name) => t.page((pt, from, name) => pt.heard.filter((h) => h.t >= from && h.name === name).length, from, name);
    const goal = () => t.page(() => document.getElementById('objectives').innerText);
    await t.page((pt) => { pt.newGame(); pt.G.setDressed('hide'); pt.setPhase(0.25); pt.step(3); });
    t.check('no tune while you are alone', await heard(0, 'flute') === 0);
    await t.page((pt) => {
      const G = pt.G;
      G.input.down.add('w');
      pt.until(() => { const c = pt.where('cave'); G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z); return G.seen; }, 90);
      G.input.down.delete('w');
      pt.until(() => G.talking(), 30); pt.step(1);
    });
    t.check('the flute comes in with the first people', await heard(0, 'flute') > 0);
    const spear = await t.page((pt) => {
      const G = pt.G;
      for (let i = 0; i < 4 && G.talking(); i++) { pt.say(1); pt.step(1.2); }
      if (G.talking()) pt.say('escape');
      G.fireBuilt = G.fireLit = G.everLit = true; G.fuel = 80; G.askT = 1e9;
      G.npcs[0].role = 'firekeeper'; G.npcs[0].knowsFire = true;
      const f = G.world.firePos; pt.teleport(f.x + 5, f.z + 4, Math.PI); pt.step(1);
      G.inv.stick = 3; G.inv.flint = 3;
      const t0 = pt.t;
      pt.press('c'); pt.step(0.2);
      const menu = G.talking(); pt.say(1); pt.step(0.3);
      return { t0, menu, closed: !G.talking(), toast: pt.toasts.at(-1).text, coming: G.npcs.filter((n) => n.task === 'errand').map((n) => n.name) };
    });
    t.check('the menu gets out of the way for the first spear', spear.menu && spear.closed, spear);
    t.check('some of them come to see it, and the text names them', spear.coming.length > 0 && spear.coming.every((n) => spear.toast.includes(n)), spear);
    t.check('it has its own notes', await heard(spear.t0, 'flute') >= 3);
    await t.page((pt) => pt.step(3.2));
    await t.shot('spear', 'The first spear, a few seconds on: game camera');
    const by = await t.page((pt, names) => names.map((k) => { const G = pt.G, n = G.npcs.find((x) => x.name === k), a = Math.atan2(G.ppos.x - n.pos.x, G.ppos.z - n.pos.z); return { k, far: +n.pos.distanceTo(G.ppos).toFixed(1), facing: +Math.cos(a - n.face).toFixed(2) }; }), spear.coming);
    t.check('they stand by you and look at you', by.some((n) => n.far < 3 && n.facing > 0.8), by);
    t.check('the next step is on screen', /hunt a deer/i.test(await goal()), await goal());
    const again = await t.page((pt) => { pt.step(8); pt.press('c'); pt.step(0.2); pt.say(1); pt.step(0.3); const r = { open: pt.G.talking(), toast: pt.toasts.at(-1).text }; pt.say('escape'); pt.step(0.3); return r; });
    t.check('the second spear is just a spear', again.open && !/first/i.test(again.toast), again);

    await t.page((pt) => { const G = pt.G, f = G.world.firePos; G.hunted = G.meatDelivered = true; G.npcs[1].role = 'hunter'; G.inv.raw = 2; G.inv.stick = 0; G.inv.flint = 0; pt.teleport(f.x, f.z + 1.9, Math.PI); pt.step(0.3); pt.hold('e', 1.7); pt.step(3.5); });
    await t.shot('cook', 'The first meat over the fire, 3.5 s on: game camera');
    const cook = await t.page((pt) => { const G = pt.G; return { cooked: G.cooked, toast: pt.toasts.at(-1).text, round: G.npcs.filter((n) => n.rig.root.visible && !n.inside && n.pos.distanceTo(G.world.firePos) < 3.6).length }; });
    t.check('the smell brings them to the fire', cook.cooked && cook.round >= 3, cook);
    t.check('and the next step is the feast', /share the feast/i.test(await goal()), await goal());
    const feast = await t.page((pt) => { const G = pt.G; pt.hold('e', 1.7); pt.step(0.2); const t0 = pt.t, prompt = pt.prompt(); pt.press('e'); pt.step(1.5); return { you: G.pshot?.act ?? null, hand: G.player.hand.userData.kind ?? null, t0, prompt, feasted: G.feasted, raw: G.inv.raw, talking: G.talking() }; });
    t.check('you eat with them', feast.feasted && feast.you === 'eat', feast);
    t.check('the feast has its own notes', await heard(feast.t0 - 0.1, 'flute') >= 5);
    await t.shot('you-eat', 'You eat with them: game camera');
    await t.page((pt) => pt.step(2.5));
    const eating = await t.page((pt) => pt.G.npcs.filter((n) => n.task === 'feast').length);
    t.check('everyone who was near eats', eating >= 4, eating);
    await t.shot('feast', 'The first feast: game camera');
  },
};
