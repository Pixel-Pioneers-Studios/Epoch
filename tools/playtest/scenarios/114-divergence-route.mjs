export default {
  about: `Divergence sets the route (src/divergence.ts): 0 is No technology, 100 is God, between is Neutral. Only a use of 2879
technology that someone sees raises it; teaching by hand lowers it a little but never back to 0; God holds down to 70 and gets
stickier the longer it holds and the more often it comes back; after a fall back, passing 85 snaps it to 100. Also the tuning
target: taking every offer through Epochs I to III reaches 100 in Epoch III and not before; taking none stays at 0.`,
  async run(t) {
    // A player who never uses technology: lessons by hand, flint, being caught by Sovereign. Nothing moves it.
    const never = await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = true; G.askT = 1e9;
      const f = G.world.firePos; pt.teleport(f.x + 3, f.z + 2); pt.step(1);
      G.inv.flint = 3;
      G.lightFire('you', 'flint');
      for (let i = 0; i < 5; i++) G.teachByHand();
      G.forgetSkill();
      pt.step(2);
      const a = { v: G.divergence, route: G.route };
      // The lighter where nobody is near enough to see it.
      for (const n of G.npcs) n.pos.set(f.x + 200, n.pos.y, f.z + 200);
      G.lighterOn = true; G.lighterCharge = 5;
      G.lightFire('you', 'tech');
      return { ...a, unseen: G.divergence, charge: G.lighterCharge };
    });
    t.check('never using technology stays at 0, No technology', never.v === 0 && never.route === 'none', never);
    t.check('the lighter used with nobody near does not count', never.unseen === 0 && never.charge === 4, never);

    // The first seen use leaves 0 for good.
    const left = await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = true; G.askT = 1e9;
      const f = G.world.firePos; pt.teleport(f.x + 3, f.z + 2);
      G.npcs[0].pos.set(f.x + 5, G.npcs[0].pos.y, f.z);
      pt.step(1);
      G.lighterOn = true; G.lighterCharge = 5;
      G.lightFire('you', 'tech');
      const after = { v: G.divergence, route: G.route };
      for (let i = 0; i < 20; i++) G.teachByHand();
      return { after, floor: G.divergence, route: G.route };
    });
    t.check('a seen lighter leaves 0: Neutral', left.after.v > 0 && left.after.route === 'neutral', left);
    t.check('teaching by hand brings it down to 1, never 0', left.floor === 1 && left.route === 'neutral', left);

    // God at 100; holds down to 70; stickier with time; falls back below 70; snaps back past 85, stickier again.
    const god = await t.page((pt) => {
      pt.newGame();
      const G = pt.G, D = G.div;
      G.met = G.contacted = G.seen = true; G.askT = 1e9;
      pt.step(1);
      G.divergence = 99.5;
      const at99 = G.route;
      G.diverge('lighter');
      const at100 = { v: G.divergence, route: G.route, reached: D.reached };
      G.teachByHand();
      const fresh = +(100 - G.divergence).toFixed(3);
      G.divergence = 100; D.held = 1200; // twenty minutes at 100
      G.teachByHand();
      const held = +(100 - G.divergence).toFixed(3);
      G.divergence = 71;
      const at71 = G.route;
      G.teachByHand(); G.teachByHand();
      const fell = { v: +G.divergence.toFixed(2), route: G.route };
      G.diverge('link'); G.diverge('link');
      const climbing = { v: +G.divergence.toFixed(2), route: G.route };
      G.diverge('link'); G.diverge('link'); // past 85 (DIV.GAIN.link 5)
      const snapped = { v: G.divergence, route: G.route, reached: D.reached };
      G.teachByHand();
      const again = +(100 - G.divergence).toFixed(3);
      return { at99, at100, fresh, held, at71, fell, climbing, snapped, again };
    });
    t.check('99.5 is still Neutral; reaching 100 is God', god.at99 === 'neutral' && god.at100.v === 100 && god.at100.route === 'god' && god.at100.reached === 1, god);
    t.check('the longer it has held 100, the less a lesson by hand takes off', god.fresh === 2 && god.held < god.fresh, god);
    t.check('God holds at 71 and falls back to Neutral below 70', god.at71 === 'god' && god.fell.v < 70 && god.fell.route === 'neutral', god);
    t.check('climbing back stays Neutral up to 85, then snaps to 100', god.climbing.v <= 85 && god.climbing.route === 'neutral' && god.snapped.v === 100 && god.snapped.route === 'god' && god.snapped.reached === 2, god);
    t.check('each return to 100 makes it stickier', god.again < god.fresh, god);

    // Tuning: every offer taken, epoch by epoch. Epoch I is played for real (link teaching through bestow, the lighter by
    // the fire); Epochs II and III count their offers (the first meeting's flare, each skill once through the link and
    // again to someone else, the lighter's last lights) through the same entry, Game.diverge.
    const tune = await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = true; G.askT = 1e9;
      const f = G.world.firePos; pt.teleport(f.x + 3, f.z + 2);
      for (const n of G.npcs) n.pos.set(f.x + 4, n.pos.y, f.z + 1);
      pt.step(1);
      G.diverge('flare'); // the first meeting
      G.lighterOn = true; G.lighterCharge = 5;
      G.lightFire('you', 'tech'); G.lightFire('you', 'tech');
      Object.assign(G.inv, { spear: 9, hide: 9, flint: 9, stick: 9, grass: 9 });
      const [a, b, c, d, e] = G.npcs;
      G.bestow(a, 'fire'); G.bestow(b, 'spear'); G.bestow(c, 'hide'); G.bestow(d, 'shelter');
      for (const n of [b, c, d, e]) if (n) G.bestow(n, 'fire');
      // The kit (src/powers.ts): each power used four times where they see it (full, again, again, then nothing more).
      G.kitOn = true;
      const kit = () => { for (const p of ['patch', 'bolt', 'cutter']) for (let i = 0; i < 4; i++) G.powers.use(p, f); };
      kit();
      const e1 = { v: G.divergence, route: G.route, charge: G.lighterCharge };
      const offers = (link, again, lights) => {
        G.diverge('flare'); for (let i = 0; i < link; i++) G.diverge('link'); for (let i = 0; i < again; i++) G.diverge('linkAgain'); for (let i = 0; i < lights; i++) G.diverge('lighter');
        for (const k of [...G.done]) if (k.startsWith('pwu:')) G.done.delete(k); // the kit's counts start again each epoch
        kit();
      };
      offers(3, 2, 2); // II: sow, grind, pottery; sow twice more
      const e2 = { v: G.divergence, route: G.route };
      offers(3, 1, 1); // III: write, smelt, wheel; write once more; the last light
      const e3 = { v: G.divergence, route: G.route };
      return { e1, e2, e3 };
    });
    t.note(tune);
    t.check('every offer taken: Neutral after Epochs I and II, short of 100', tune.e1.route === 'neutral' && tune.e2.v < 100 && tune.e2.route === 'neutral', tune);
    t.check('every offer taken: 100 and God by the end of Epoch III', tune.e3.v === 100 && tune.e3.route === 'god', tune);

    // Carried over: a save keeps the state; an old Ascendant save is 100, an old Wanderer save keeps its number.
    const saves = await t.page((pt) => {
      const G = pt.G, s = G.snapshot();
      return { base: s.base.div, hud: document.getElementById('hud')?.textContent?.includes('God') ?? null };
    });
    t.check('a save carries the Divergence state', saves.base?.v === 100 && saves.base.god === true, saves);
  },
};
