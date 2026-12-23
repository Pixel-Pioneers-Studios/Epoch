export default {
  about: `A goat strays in Epoch 3. Expect: the herder says so when you are near, it walks ahead of you, and joining the others earns thanks.`,
  async run(t) {
    /* ------------------------------------------------ Epoch 3: the stray */
    const e3 = await t.page((pt) => {
      pt.resume(3); const G = pt.G, b = G.beasts; pt.setPhase(0.1); pt.step(3); G.npcSpeaksFirst = () => {}; for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(1); }
      return { epoch: G.epoch, villagers: G.villagers.length, herder: !!b.herder, driver: !!b.driver, carts: G.carts.length, fields: G.fieldSpots().length, store: !!G.store, goats: b.goats.length, dogs: b.dogs.length, oxen: b.oxen.length, met: G.met, day: G.day };
    });
    t.check('Epoch 3 has a herder, goats, dogs and two oxen', e3.herder && e3.goats === 7 && e3.dogs === 3 && e3.oxen === 2, e3);
    await t.shot('oxen-loose', 'Oxen grazing, no cart yet', { focus: 'ox:0', dist: 7, height: 2.5, angle: 0.8 });
    const stray = await t.page((pt) => {
      const G = pt.G, b = G.beasts; G.met = true; G.askT = 1e9; if (G.day % 2 === 0) G.day++; pt.setPhase(0.15);
      const h = b.herder; pt.step(20);
      const o = b.goats.find((x) => x.stray); if (!o) return { none: true, day: G.day, phase: G.phase };
      pt.until(() => Math.hypot(o.pos.x - o.stray.x, o.pos.z - o.stray.z) < 5, 60);
      const others = () => { const m = [0, 0]; const q = b.goats.filter((x) => x !== o); q.forEach((x) => { m[0] += x.pos.x / q.length; m[1] += x.pos.z / q.length; }); return m; };
      const away = Math.hypot(o.pos.x - others()[0], o.pos.z - others()[1]);
      pt.teleport(h.pos.x + 3, h.pos.z + 2); pt.step(2);
      const told = pt.toasts.some((x) => JSON.stringify(x).includes('One goat is missing')), trust = G.trust;
      // Behind it, seen from the flock, and walk.
      const put = () => { const m = others(), dx = o.pos.x - m[0], dz = o.pos.z - m[1], l = Math.hypot(dx, dz) || 1; return [o.pos.x + (dx / l) * 3, o.pos.z + (dz / l) * 3]; };
      const p0 = put(); pt.teleport(p0[0], p0[1]);
      let s = 0;
      for (; s < 90 && o.stray; s += 0.1) {
        const p = put(), dx = p[0] - G.ppos.x, dz = p[1] - G.ppos.z;
        G.yaw = Math.hypot(dx, dz) > 1.5 ? Math.atan2(dx, dz) : Math.atan2(o.pos.x - G.ppos.x, o.pos.z - G.ppos.z);
        G.input.down.add('w'); pt.step(0.1);
      }
      G.input.down.delete('w');
      return { talk: G.talking(), free: G.handsFree(), mode: G.mode, phase: G.phase, gp: G.ppos.toArray().map(Math.round), op: o.pos.toArray().map(Math.round), away: +away.toFixed(1), told, back: !o.stray, s: +s.toFixed(0), trust: [trust, G.trust] };
    });
    t.check('a goat strays, and the herder says so', !stray.none && stray.away > 18 && stray.told, stray);
    t.check('driven back, it joins the others and the herder thanks you', stray.back && stray.trust?.[1] > stray.trust?.[0], stray);
    await t.shot('herder', 'The herder and the flock', { focus: 'goat:0', dist: 14, height: 5, angle: 2 });

  },
};
