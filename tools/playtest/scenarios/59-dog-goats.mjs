export default {
  about: `Epoch 2's animals. Expect: a dog faces the wolves and barks before you could see them, and you are told once; goats walk ahead of
anyone behind them, and at dusk go home and lie down.`,
  async run(t) {
    await t.page((pt) => { pt.resume(2); const G = pt.G; G.setDressed('hide'); pt.setPhase(0.3); G.preds.forEach((p) => { p.state = 'off'; p.cool = 1e9; p.rig.root.visible = false; }); const m = G.world.meadow; pt.teleport(m.x, m.z, 0.6); });
    // Somebody always wants a word when an epoch opens; hear them out some other time.
    await t.page((pt) => { const G = pt.G; pt.step(3); G.npcSpeaksFirst = () => {}; for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(1); } });
    /* ------------------------------------------------ Epoch 2: goats */
    const e2 = await t.page((pt) => { const b = pt.G.beasts; pt.step(20); return { goats: b.goats.length, dogs: b.dogs.map((d) => d.owner?.name ?? null), oxen: b.oxen.length }; });
    t.check('Epoch 2 has goats and dogs with owners, no oxen', e2.goats === 5 && e2.dogs.length === 2 && e2.dogs.every(Boolean) && !e2.oxen, e2);
    await t.shot('flock', 'The goats at pasture, Epoch 2', { focus: 'goat:0', dist: 11, height: 4.5, angle: 0.5 });
    const drive = await t.page((pt) => {
      const G = pt.G, b = G.beasts, mid = () => { const c = [0, 0]; b.goats.forEach((o) => { c[0] += o.pos.x / b.goats.length; c[1] += o.pos.z / b.goats.length; }); return c; };
      const a = mid(), f = G.world.firePos, dx = f.x - a[0], dz = f.z - a[1], l = Math.hypot(dx, dz);
      pt.teleport(a[0] - (dx / l) * 9, a[1] - (dz / l) * 9, Math.atan2(dx, dz));
      // Drive them as anyone would: keep on the far side of the flock from where you want them, and walk round what is in the way.
      const at = G.ppos.clone(), way = G.ppos.clone();
      let near = 99, fast = 0, touch = 0;
      for (let i = 0; i < 200; i++) {
        const m = mid(), r = Math.hypot(m[0] - f.x, m[1] - f.z) || 1;
        if (r < 8) break;
        at.set(m[0] + ((m[0] - f.x) / r) * 3.5, 0, m[1] + ((m[1] - f.z) / r) * 3.5);
        G.world.nav.steer(at, G.ppos, at, way); G.yaw = Math.atan2(way.x - G.ppos.x, way.z - G.ppos.z);
        if (Math.hypot(at.x - G.ppos.x, at.z - G.ppos.z) > 0.5) G.input.down.add('w'); else G.input.down.delete('w');
        pt.step(0.1); near = Math.min(near, ...b.goats.map((o) => Math.hypot(o.pos.x - G.ppos.x, o.pos.z - G.ppos.z))); if (b.goats.some((o) => Math.hypot(o.pos.x - G.ppos.x, o.pos.z - G.ppos.z) < 1)) touch += 0.1; fast = Math.max(fast, ...b.goats.map((o) => o.run));
      }
      G.input.down.delete('w');
      const z = mid();
      return { talk: G.talking(), free: G.handsFree(), p: G.ppos.toArray().map(Math.round), toFire: [+l.toFixed(1), +Math.hypot(f.x - z[0], f.z - z[1]).toFixed(1)], moved: +Math.hypot(z[0] - a[0], z[1] - a[1]).toFixed(1), near: +near.toFixed(1), touch: +touch.toFixed(1), spread: +Math.max(...b.goats.map((o) => Math.hypot(o.pos.x - z[0], o.pos.z - z[1]))).toFixed(1) };
    });
    t.check('goats walk ahead of you, the way you drive them', drive.moved > 6 && drive.toFire[1] < drive.toFire[0] - 5, drive);
    t.check('and stay together, just out of reach', drive.touch < 1 && drive.spread < 12, drive);
    await t.shot('driving', 'Driving the goats: from behind you');

    /* ------------------------------------------------ Epoch 2: the dog and the wolf */
    const dog = await t.page((pt) => {
      const G = pt.G, b = G.beasts, f = G.world.firePos; pt.setPhase(0.3);
      const n = b.dogs[0].owner; pt.teleport(n.pos.x + 2, n.pos.z + 1, 0); pt.step(6);
      const calm = Math.max(...b.dogs.map((q) => q.alert)); let d = b.dogs[0];
      // Dusk: the pack comes down from the hills, 64 m out, on its own.
      G.preds.forEach((p) => { p.cool = 0; }); pt.setPhase(0.705);
      const said = G.sound.play.bind(G.sound); let barks = 0; G.sound.play = (s, ...r) => { if (s === 'bark') barks++; return said(s, ...r); };
      let first = -1;
      window.__dog = () => b.dogs.indexOf(d); const gone = () => G.preds.filter((p) => p.state !== 'off' && p.state !== 'dead').sort((x, y) => Math.hypot(x.pos.x - d.pos.x, x.pos.z - d.pos.z) - Math.hypot(y.pos.x - d.pos.x, y.pos.z - d.pos.z))[0];
      let s = 0;
      for (; s < 60 && barks < 5; s += 0.1) { pt.step(0.1); d = b.dogs.find((q) => q.alert > 0.5) ?? d; const q = gone(); if (barks && first < 0 && q) first = Math.hypot(q.pos.x - G.ppos.x, q.pos.z - G.ppos.z); }
      const w = gone() ?? G.preds[0];
      const off = () => { const q = gone(); if (!q) return 9; const a = Math.atan2(q.pos.x - d.pos.x, q.pos.z - d.pos.z) - d.face; return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))); };
      const d0 = d.pos.clone(), o0 = d.owner?.pos.clone();
      const faced = pt.until(() => off() < 0.3 && d.alert > 0.8, 6); G.sound.play = said;
      // If it did not: how far it and its person walked meanwhile, and how far off the wolf it looked at the end.
      const walked = [+d0.distanceTo(d.pos).toFixed(1), o0 ? +o0.distanceTo(d.owner.pos).toFixed(1) : null, +off().toFixed(2), d.owner?.task ?? null];
      return { walked, which: b.dogs.indexOf(d), dogToWolf: +Math.hypot(w.pos.x - d.pos.x, w.pos.z - d.pos.z).toFixed(1), calm, after: +s.toFixed(1), barks, first: +first.toFixed(1), wolf: w.state, faced, alert: +d.alert.toFixed(2), wolfAt: +Math.hypot(w.pos.x - G.ppos.x, w.pos.z - G.ppos.z).toFixed(1), toast: pt.toasts.slice(-3) };
    });
    t.check('the dog is calm with nothing about', dog.calm < 0.1, dog);
    t.check('it barks while the wolf is still far off', dog.barks > 2 && dog.first > 20, dog);
    t.check('and faces it', dog.faced >= 0 && dog.alert > 0.8, dog);
    t.check('and you are told once', JSON.stringify(dog.toast).includes('smelled'), dog.toast);
    await t.shot('dog-warns', 'The dog has smelled a wolf: game camera');
    await t.film('dog-barks', 'The dog barking at a wolf', { focus: `dog:${dog.which}`, frames: 8, every: 0.12, cols: 4, angle: 0.8, dist: 3.2, height: 1 });
    await t.film('dog-guard', 'Dog, people and wolf: does it stand between?', { focus: `dog:${dog.which}`, frames: 4, every: 1, cols: 4, angle: 2.6, dist: 8, height: 3.5 });

    /* ------------------------------------------------ dusk */
    const dusk = await t.page((pt) => {
      const G = pt.G, b = G.beasts; G.preds.forEach((p) => { p.state = 'off'; p.cool = 1e9; p.rig.root.visible = false; });
      pt.teleport(G.world.firePos.x + 2, G.world.firePos.z + 2); pt.setPhase(0.6); pt.step(1);
      const home = b.flock.home;
      const s = pt.until(() => b.goats.every((o) => o.lie > 0.9), 90);
      return { s, far: b.goats.map((o) => +Math.hypot(o.pos.x - home.x, o.pos.z - home.z).toFixed(1)), lie: b.goats.map((o) => +o.lie.toFixed(2)), phase: +G.phase.toFixed(2) };
    });
    t.check('at dusk the goats go home and lie down', dusk.lie.every((x) => x > 0.85), dusk);
    await t.shot('goats-night', 'Goats lying down at home', { focus: 'goat:1', dist: 6, height: 2.4, angle: 0.7 });

  },
};
