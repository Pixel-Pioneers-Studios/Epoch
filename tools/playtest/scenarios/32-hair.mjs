export default {
  about: `Hair and beards up close, from every side, in three lights, and in motion.
Expect: strands, not clay; a hairline that thins out into the forehead; no bald patches from any side, no scalp like a cap; a
sheen that runs across the hair and moves with the light; no hair through the face or standing off the head; and no jump in
shape or colour where the light version takes over.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame(); pt.G.setDressed('hide'); pt.setPhase(0.3);
      const st = document.createElement('style'); st.textContent = 'body > *:not(#app), #app > *:not(canvas) { visibility: hidden !important; }'; document.head.append(st);
      const G = pt.G; G.seen = G.met = G.contacted = true; G.askT = 999;
      pt.teleport(-14, 20); pt.step(0.5);
    });
    const ns = (await t.state()).npcs.filter((x) => x.visible && !x.inside);
    const pick = await t.page((pt, names) => {
      const G = pt.G, seen = names.map((n) => G.npcs.find((x) => x.name === n));
      return [seen.find((n) => n.rig.root.userData.female)?.name, seen.find((n) => !n.rig.root.userData.female)?.name];
    }, ns.map((n) => n.name));
    // Everybody else out of the way.
    await t.page((pt) => { pt.G.npcs.forEach((n, i) => { n.pos.set(-24 + i * 2, 0, 4); n.task = 'wander'; n.wait = 999; n.target = null; }); pt.teleport(-14, 20); pt.step(0.2); });
    const stand = (who, x, z) => t.page((pt, [w, a, b]) => {
      const n = pt.G.npcs.find((q) => q.name === w); n.pos.set(a, 0, b); n.task = 'wander'; n.wait = 99; n.target = null; n.work = 0; pt.teleport(a + 5, b + 5); pt.step(0.6);
    }, [who, x, z]);
    for (const [who, tag] of [[pick[0], 'woman'], [pick[1], 'man']]) {
      if (!who) continue;
      const x = tag === 'man' ? 8 : 2;
      await stand(who, x, 10);
      for (const [side, angle, h] of [['front', 0.1, 1.68], ['side', 1.5, 1.68], ['back', 3.14, 1.72], ['above', 0.7, 2.25]]) await t.shot(`${tag}-${side}`, `${tag}, ${side}`, { focus: 'npc:' + who, dist: 1.1, height: h, aim: 1.6, angle, fov: 30 });
      await t.shot(`${tag}-hairline`, `${tag}, the hairline`, { focus: 'npc:' + who, dist: 0.95, height: 1.8, aim: 1.72, angle: 0.4, fov: 13 });
    }
    await t.page((pt) => { pt.teleport(2, 14, 0); pt.step(0.5); });
    for (const [side, angle] of [['front', 0.2], ['side', 1.5], ['back', 3.14]]) await t.shot(`you-${side}`, `You, ${side}`, { focus: 'player', dist: 1.1, height: 1.78, aim: 1.7, angle, fov: 28 });
    await t.shot('you-game', 'You, game camera');
    if (pick[0]) {
      for (const [d, f] of [[12.5, 5], [16.5, 3.8]]) {
        await stand(pick[0], 2, 10);
        await t.shot(`at-${Math.round(d)}m`, `${d} m off, enlarged: ${d < 14 ? 'full' : 'light'} version`, { focus: 'npc:' + pick[0], dist: d, height: 1.8, aim: 1.4, angle: 0.6, fov: f });
      }
      for (const [n, p] of [['low-sun', 0.63], ['night', 0.84]]) {
        await t.page((pt, q) => { pt.setPhase(q); }, p); await stand(pick[0], 2, 10);
        await t.shot(n, n, { focus: 'npc:' + pick[0], dist: 1.2, height: 1.7, aim: 1.6, angle: 0.9, fov: 30 });
      }
    }
  },
};
