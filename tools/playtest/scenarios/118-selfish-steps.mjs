/** The God route's selfish steps (src/selfish.ts), 1 to 3; step 4 is in 118-selfish-steps-1. */
export default {
  about: `While Divergence holds at 100, Oren does things for himself without a key press, once each and in order: he
takes the best cut at the fire, then walks round to the elder's place and sits in it (the kind talk lines read colder from
then on), then drops someone who argues with him with the stun bolt (passed over without the kit). Each calls the selfish
hook: Divergence stays at 100 and the hold goes on.`,
  query: 'epoch=3&div=100',
  async run(t) {
    const setup = await t.page((pt) => {
      const G = pt.G;
      G.arrival = null; G.askT = 1e9; G.hp = 1e6;
      G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {}; G.chase3.update = () => {}; G.sovTalk.update = () => {};
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      G.fireLit = true; G.fire.root.visible = true; G.kitOn = true; G.day = 2; pt.setPhase(0.3);
      const f = G.world.firePos;
      pt.teleport(f.x + 4, f.z, -Math.PI / 2);
      const by = G.npcs.filter((n) => n.hp > 0 && !n.inside).slice(0, 3);
      by.forEach((n, i) => { n.rig.root.visible = false; n.pos.set(f.x + Math.sin(i * 2) * 3, n.pos.y, f.z + Math.cos(i * 2) * 3); n.task = 'wander'; n.wait = 99; });
      pt.step(0.2);
      by.forEach((n) => { n.rig.root.visible = true; });
      // Held long enough for every step: only the first may come, then each waits its gap.
      G.div.held = 2000;
      const food = G.food;
      pt.step(0.5);
      return { route: G.route, v: G.div.v, self: [...G.done].filter((k) => k.startsWith('self:')), food, food2: G.food, toast: document.body.innerText };
    });
    t.note({ ...setup, toast: undefined });
    t.check('God route, held long: step 1 alone comes first, the best cut at the fire, with no key press', setup.route === 'god' && setup.self.join() === 'self:1' && setup.food2 < setup.food, setup);

    const two = await t.page((pt) => {
      const G = pt.G, S = G.selfish;
      pt.step(5);
      const early = [...G.done].filter((k) => k.startsWith('self:'));
      const f = G.world.firePos;
      const why = { busy: G.busy, talking: G.talking(), fire: +G.ppos.distanceTo(f).toFixed(1), by: G.npcs.filter((n) => !n.inside && n.rig.root.visible && n.pos.distanceTo(f) < 12).length, fight: G.inFight(), lesson: !!G.lesson, coach: G.coaching(), interior: !!G.interior, mode: G.mode };
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.1); }
      S.since = 100;
      pt.step(0.2);
      const walking = !!S.walk, to = S.walk?.to.clone();
      const yaw = G.yaw;
      pt.step(8);
      const d = to ? +Math.hypot(G.ppos.x - to.x, G.ppos.z - to.z).toFixed(2) : null;
      const n = G.npcs.find((x) => x.hp > 0 && !x.inside);
      G.renderDialogue(n, '');
      const opts = [...document.querySelectorAll('#dlg-opts button')].map((b) => b.textContent);
      G.closeDialogue();
      return { why, early, walking, d, done: !S.walk, self: [...G.done].filter((k) => k.startsWith('self:')), opts, v: G.div.v, held: G.div.held };
    });
    t.note(two);
    t.check('step 2 waits its gap, then he walks himself to the elder\'s place and sits there', two.early.join() === 'self:1' && two.walking && two.d !== null && two.d < 0.3 && two.done && two.self.join() === 'self:1,self:2', two);
    t.check('after it the kind talk lines read colder', two.opts.some((o) => /Send them off/.test(o)) && !two.opts.some((o) => /^\d*\s*Leave$/.test(o)), two);

    const three = await t.page((pt) => {
      const G = pt.G, S = G.selfish;
      const n = G.npcs.find((x) => x.hp > 0 && !x.inside && x.rig.root.visible && x.pos.distanceTo(G.ppos) < 14);
      if (n) { n.task = 'wander'; n.wait = 99; }
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.1); }
      S.since = 100;
      pt.step(0.5);
      const argue = /stands in your way/.test(document.body.innerText) || G.ui.bigs?.some((m) => /stands in your way/.test(m));
      pt.step(3);
      const who = G.npcs.find((x) => x.task === 'down') ?? null;
      const down = who?.task;
      const used = G.done.has('pwu:3:bolt:0');
      pt.step(10);
      return { argue, down, used, up: who?.task, self: [...G.done].filter((k) => k.startsWith('self:')), v: G.div.v, god: G.div.god, route: G.route };
    });
    t.note(three);
    t.check('step 3: someone argues, and a few seconds later the stun bolt drops them; they get up after', !!three.argue && three.down === 'down' && three.used && three.up !== 'down' && three.self.includes('self:3'), three);
    t.check('through all three Divergence holds at 100 on the God route', three.v === 100 && three.god && three.route === 'god', three);

    const none = await t.page((pt) => {
      const G = pt.G, S = G.selfish;
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.1); }
      G.done.delete('self:3'); G.kitOn = false; S.since = 100;
      pt.step(0.3);
      return { self: [...G.done].filter((k) => k.startsWith('self:')), next: S.next() };
    });
    t.note(none);
    t.check('without the kit step 3 is passed over, and step 4 waits for the plague', none.self.includes('self:3:none') && none.next === 4, none);
  },
};
