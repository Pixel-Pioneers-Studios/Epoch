export default {
  about: `The traveller in the hide wrap, seen from behind and the side, as the game camera mostly sees them. Expect: a
pelt tied on the back that drapes and follows the body, with fur at the edges; not a hard shell or a turtle back.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame(); const G = pt.G; pt.setPhase(0.3);
      const st = document.createElement('style'); st.textContent = 'body > *:not(#app), #app > *:not(canvas) { visibility: hidden !important; }'; document.head.append(st);
      G.setDressed('hide'); pt.teleport(0, 14, Math.PI); pt.step(1);
    });
    await t.shot('back', 'In the hide, from behind (game camera)');
    await t.shot('back-close', 'The back, close', { focus: 'player', dist: 1.8, height: 1.5, aim: 1.2, angle: Math.PI, fov: 40 });
    await t.shot('side', 'From the side', { focus: 'player', dist: 2.4, height: 1.4, aim: 1.1, angle: Math.PI / 2, fov: 40 });
    await t.page((pt) => { pt.walkTo([0, -40], { run: true, max: 1.6 }); pt.G.input.down.add('w'); pt.G.input.down.add('shift'); pt.step(0.15); });
    await t.shot('run', 'Running in the hide, from behind and to the side', { focus: 'player', dist: 3, height: 1.5, aim: 1, angle: 2.4, fov: 40 });
    await t.page((pt) => { pt.G.input.down.clear(); });
  },
};
