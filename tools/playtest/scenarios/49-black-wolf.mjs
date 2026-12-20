export default {
  about: `The black wolf of Epoch I beside a grey one, in morning sun, at dusk and in shade. Expect: a dark coat that still
takes the light (sheen on the back, form in the legs and head, darker underneath), not a flat black silhouette.`,
  async run(t) {
    const mid = await t.page((pt) => {
      pt.newGame();
      const st = document.createElement('style');
      st.textContent = 'body > *:not(#app), #app > *:not(canvas) { visibility: hidden !important; }';
      document.head.append(st);
      // Open grass in the meadow, so neither wolf stands in a tree.
      pt.teleport(28, 30, 0); pt.step(1);
      // The meadow herd wanders into the frame: send it off for this sitting.
      for (const d of pt.G.deer) d.rig.root.removeFromParent();
      pt.G.deer.length = 0;
      pt.gallery([{ kind: 'blackwolf', pose: 'idle' }, { kind: 'wolf', pose: 'idle' }]);
      const a = pt.where('gallery:blackwolf:idle'), b = pt.where('gallery:wolf:idle');
      return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2];
    });
    // Both wolves side by side, seen from about where the player stands (the gallery faces them side-on to that view).
    for (const [n, p] of [['morning', 0.18], ['noon', 0.33], ['dusk', 0.64]]) {
      await t.page((pt, p) => { pt.setPhase(p); pt.step(0.5); }, p);
      await t.shot(n, `Black wolf (right) and grey wolf (left), ${n}`, { focus: mid, dist: 8, height: 1.4, angle: 0, aim: 0.5, fov: 55 });
    }
    await t.page((pt) => { pt.setPhase(0.3); pt.step(0.5); });
    await t.shot('face', 'The black wolf, three-quarter face on', { focus: 'gallery:blackwolf:idle', dist: 3.4, height: 1.0, angle: 0.6, aim: 0.75, fov: 40 });
  },
};
