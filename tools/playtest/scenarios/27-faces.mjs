export default {
  about: `People's faces and hands, close up. Expect: skin, not clay; two lips, lids, a real nose; hair in locks. Everyone looks a
little different. Eyes blink and dart; the mouth works while they speak; each mood can be told from the others. Hands have
fingers that close round what they hold.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame(); pt.G.setDressed('hide'); pt.setPhase(0.3);
      const st = document.createElement('style'); st.textContent = 'body > *:not(#app), #app > *:not(canvas) { visibility: hidden !important; }'; document.head.append(st);
      const G = pt.G; G.seen = G.met = G.contacted = true; G.askT = 999;
      pt.teleport(-14, 20); pt.step(0.5);
    });
    const names = (await t.state()).npcs.filter((x) => x.visible && !x.inside).map((x) => x.name).slice(0, 6);
    for (const n of names) await t.shot('face-' + n, n, { focus: 'npc:' + n, dist: 1.15, height: 1.68, aim: 1.66, angle: 0.35, fov: 26 });
    await t.shot('you', 'You', { focus: 'player', dist: 1.15, height: 1.78, aim: 1.74, angle: 0.4, fov: 26 });
    const a = names[0];
    // Every mood, on the same face, held still.
    const set = (pt, [who, mood, talk]) => {
      const G = pt.G, n = G.npcs.find((x) => x.name === who);
      G.moodOf = () => mood; G.eyesOf = () => null; pt.teleport(n.pos.x + 4, n.pos.z - 3); n.task = 'wander'; n.wait = 99; n.target = null; n.work = 0;
      const r = n.rig.mien; pt.until(() => (r.next > 0.5 && r.blink === 0), 5); r.next = 9; pt.step(0.9); if (talk) n.talk = 1;
    };
    for (const m of ['calm', 'glad', 'angry', 'afraid', 'sad', 'awe']) {
      await t.page(set, [a, m]);
      await t.shot('mood-' + m, m, { focus: 'npc:' + a, dist: 1.1, height: 1.68, aim: 1.66, angle: 0.15, fov: 24 });
    }
    const moves = await t.page((pt, who) => {
      const G = pt.G; delete G.moodOf; delete G.eyesOf;
      const n = G.npcs.find((x) => x.name === who); pt.teleport(n.pos.x + 1.6, n.pos.z + 1); G.openNpc(n, '"Where do you come from? Nobody walks alone, not here, not in the cold moons. Sit down and tell us."');
      n.rig.mien.next = 1; const f = n.rig.face, jaw = [], lid = [], eye = [];
      for (let i = 0; i < 360; i++) { pt.step(1 / 60); jaw.push(f.jaw.rotation.x); lid.push(f.lidL.rotation.x); eye.push(f.eyeL.rotation.y); }
      const span = (v) => +(Math.max(...v) - Math.min(...v)).toFixed(3);
      return { jaw: span(jaw), lid: span(lid), eye: span(eye) };
    }, a);
    t.check('the jaw works while they speak', moves.jaw > 0.05, moves);
    t.check('they blink', moves.lid > 0.3, moves);
    await t.page((pt, who) => { const G = pt.G, n = G.npcs.find((x) => x.name === who); pt.say('escape'); pt.step(1); G.openNpc(n, '"You came back. Good. The fire was low and we were cold, and now you are here and it is warm."'); pt.step(1); }, a);
    await t.film('speaking', 'Speaking, 0.12 s apart', { game: true, frames: 8, every: 0.12 });
    await t.page((pt) => { pt.say('escape'); pt.G.inv.stick = 1; pt.G.inv.spear = 1; pt.G.refreshHeld(); pt.step(1); });
    await t.shot('hand', 'A hand on a spear', { focus: 'player', dist: 1.5, height: 1.2, aim: 0.95, angle: -0.8, fov: 30 });
  },
};
