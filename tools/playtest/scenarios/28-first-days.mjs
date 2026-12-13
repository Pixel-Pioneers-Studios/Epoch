export default {
  about: `The first quarter of an hour of Epoch I (src/days.ts). Over the ridge, the black wolf is on one of the tribe; you
stand in front of them, they thank you and lead you home, and tell the others. At night, with no fire, it walks into the
cave and drags someone out. By day the bitten one sits shaking by the cold stones. The first night with a fire, it comes to
the edge of the light and stops, and somebody throws a stick at it. Then days that differ: mammoths, rain, mist.
Expect: every line of text acted out where you can see it; a hunt you can read from a distance; nobody sliding or popping.`,
  async run(t) {
    await t.page((pt) => pt.newGame(true));
    const on = await t.page((pt) => {
      const G = pt.G, D = G.days; G.inv.stick = 1; G.refreshHeld();
      G.input.down.add('w');
      const r = pt.until(() => { const v = D.victim.pos; G.yaw = Math.atan2(v.x - G.ppos.x, v.z - G.ppos.z); return D.hunt === 'attack'; }, 30);
      G.input.down.delete('w');
      window.who = 'npc:' + D.victim.name;
      return r;
    });
    t.check('danger within half a minute of landing', on >= 0, `after ${on} s`);
    const who = await t.page(() => window.who);
    await t.page((pt) => pt.step(1.2));
    await t.shot('slope', 'Over the ridge: the wolf and the one it wants (game camera)');
    await t.film('cornered', 'The wolf working round them: circles, crouches, springs, is turned by the stick', { focus: who, frames: 10, every: 0.45, dist: 7.5, height: 2.6, caption: 'wolf:0' });
    const won = await t.page((pt) => {
      const G = pt.G, D = G.days, p = G.preds[0];
      let press = 0;
      const r = pt.until(() => {
        const d = Math.hypot(p.pos.x - G.ppos.x, p.pos.z - G.ppos.z);
        G.yaw = Math.atan2(p.pos.x - G.ppos.x, p.pos.z - G.ppos.z); G.hp = Math.max(G.hp, 60);
        if (d > 2.2) G.input.down.add('w'); else G.input.down.delete('w');
        if (d < 2.6 && ++press % 40 === 0) G.attackQueued = true;
        return D.hunt === 'after';
      }, 60);
      G.input.down.delete('w');
      return { r, bites: D.bites };
    });
    t.check('you can drive it off with a stick', won.r >= 0, won);
    await t.page((pt) => pt.step(2.4));
    await t.shot('stare', 'It turns on the slope and looks at you', { focus: 'wolf:0', dist: 5, height: 1.3, angle: 0.4 });
    const spoke = await t.page((pt) => pt.until(() => pt.G.talking(), 30));
    t.check('whoever you saved comes and speaks first', spoke >= 0, `after ${spoke} s`);
    await t.page((pt) => pt.step(2));
    await t.shot('thanks', 'The first conversation');
    const led = await t.page((pt) => {
      const G = pt.G, D = G.days, b = () => document.querySelector('#dlg-options button, .dlg-opt, #dialogue button');
      b()?.click(); pt.step(1); const said = document.getElementById('dialogue')?.innerText.slice(0, 300); b()?.click(); pt.step(0.5);
      const v = D.victim;
      G.input.down.add('w');
      const r = pt.until(() => { if (D.victim) G.yaw = Math.atan2(v.pos.x - G.ppos.x, v.pos.z - G.ppos.z); const d = v.pos.distanceTo(G.ppos); if (d < 3) G.input.down.delete('w'); else G.input.down.add('w'); return D.hunt === 'over'; }, 60);
      G.input.down.delete('w');
      return { r, said, trust: G.trust };
    });
    t.check('they lead you home and tell the others', led.r >= 0, led);
    await t.page((pt) => pt.step(3));
    await t.shot('told', 'Telling the rest, with both hands (game camera)');
    await t.shot('told2', 'The same from the side', { focus: who, dist: 7, height: 2.4, angle: 1.2 });

    // Night one, no fire.
    const night = await t.page((pt) => {
      const G = pt.G, D = G.days;
      pt.teleport(9, 4, Math.PI); pt.setPhase(0.69); G.hp = 100;
      const r = pt.until(() => { G.hp = 100; G.preds.slice(1, 3).forEach((p) => { p.cool = 9; }); return D.snatch === 'drag'; }, 60);
      window.who = D.victim && 'npc:' + D.victim.name;
      return { r, phase: +G.phase.toFixed(2), wolf: G.preds[0].state, snatch: D.snatch, in: G.npcs.map((n) => n.task + n.phase + (n.inside ? '*' : '')).join() };
    });
    t.check('with no fire, it comes into the cave for someone', night.r >= 0, night);
    const who2 = await t.page(() => window.who); if (night.r < 0) return;
    await t.page((pt) => pt.step(1.5));
    if (who2) await t.film('drag', 'Dragged out of the cave by the arm', { focus: who2, frames: 8, every: 0.4, dist: 6, height: 2.2, angle: 1.5, aim: 0.5 });
    const freed = await t.page((pt) => {
      const G = pt.G, D = G.days, p = G.preds[0];
      pt.teleport(p.pos.x + 1.6, p.pos.z + 0.6); G.yaw = G.pface = Math.atan2(p.pos.x - G.ppos.x, p.pos.z - G.ppos.z); pt.step(0.1);
      G.attackQueued = true;
      const r = pt.until(() => D.snatch === 'over', 12);
      return { r, hurt: G.bitten, help: D.help.length };
    });
    t.check('hit it, and it lets go', freed.r >= 0 && freed.r < 2 && freed.hurt >= 0, freed);
    await t.page((pt) => pt.step(1));
    await t.shot('letgo', 'After it lets go (game camera)');

    // Morning: cold stones. Then fire.
    const cold = await t.page((pt) => {
      const G = pt.G; G.closeDialogue(); G.askT = 1e9; G.preds.forEach((p) => G.predOff(p)); G.day = 2; pt.setPhase(0.06); pt.teleport(-3, 6, 2.4); pt.step(20);
      const n = G.npcs[G.bitten]; window.who = 'npc:' + n.name;
      return { task: n.task, dist: +n.pos.distanceTo(G.world.firePos).toFixed(1), squat: n.squat };
    });
    t.check('the bitten one sits by the cold stones', cold.dist < 3 && cold.squat > 0.5, cold);
    await t.shot('cold', 'Shaking by the stone ring', { focus: await t.page(() => window.who), dist: 4, height: 1.5 });
    const herd = await t.page((pt) => {
      const G = pt.G, D = G.days;
      const r = pt.until(() => D.herd.length && Math.hypot(D.herd[0].pos.x, D.herd[0].pos.z) < 67, 120);
      pt.teleport(6, 20, 0.5); pt.step(6); const m = D.herd[1].pos; G.yaw = Math.atan2(m.x - G.ppos.x, m.z - G.ppos.z); pt.step(0.5);
      return { r, weather: D.weather(), watching: G.npcs.filter((n) => n.task === 'errand' && n.errand?.look === D.herd[0].pos).length };
    });
    t.check('mammoths come through on the second day, and people run to look', herd.r >= 0 && herd.watching >= 2, herd);
    await t.shot('herd', 'The herd going through (game camera)');
    await t.shot('herdclose', 'One of them', { focus: 'mammoth:1', dist: 11, height: 2.5 });

    const edge = await t.page((pt) => {
      const G = pt.G, D = G.days;
      D.clearHerd();
      G.fireBuilt = true; G.fire.logs.visible = true; G.fuel = 100; pt.setPhase(0.66); pt.teleport(2.5, 4, 0);
      G.inv.flint = 1; G.lightFire('you', 'flint');
      const r = pt.until(() => { G.fuel = 90; G.hp = 100; return D.edge === 'stare'; }, 70);
      return { r, phase: +G.phase.toFixed(2), wolf: G.preds[0].state, d: +G.preds[0].pos.distanceTo(G.world.firePos).toFixed(1) };
    });
    t.check('the first night with a fire, it stops at the edge of the light', edge.r >= 0, edge);
    await t.page((pt) => { const G = pt.G, p = G.preds[0].pos; G.yaw = Math.atan2(p.x - G.ppos.x, p.z - G.ppos.z); G.pitch = 0.15; pt.step(2); });
    await t.shot('edge', 'The edge of the light (game camera)');
    await t.film('edge', 'Somebody walks up and throws a stick; it goes', { focus: 'wolf:0', frames: 10, every: 0.75, dist: 11, height: 3.5, angle: 2.6 });
    t.check('and goes', await t.page((pt) => { pt.step(3); return pt.G.done.has('edge'); }));

    for (const [day, name] of [[3, 'rain'], [4, 'mist']]) {
      const w = await t.page((pt, d) => {
        const G = pt.G; G.preds.forEach((p) => G.predOff(p)); G.day = d; G.hp = 100; pt.teleport(4, 26, Math.PI); pt.setPhase(0.11); pt.step(19);
        return { w: G.days.weather(), wet: +G.days.wet.toFixed(2), mist: +G.days.mist.toFixed(2), wolf: G.preds[0].state };
      }, day);
      t.check(`day ${day} is ${name}`, w.w === name && (w.wet > 0.8 || w.mist > 0.8), w);
      await t.shot(name, `${name}: the camp from the south (game camera)`);
    }
  },
};
