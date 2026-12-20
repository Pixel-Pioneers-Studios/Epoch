export default {
  about: `The cave mouth in Epoch I, from outside, morning and dusk, and a talk in front of it. Expect: a mouth you can see
into, rock walls and floor taking the light near the opening and going dark further in, not a flat black cut-out;
the hand prints on the rock by the entrance, not a sticker floating in the air.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame();
      const st = document.createElement('style');
      st.textContent = 'body > *:not(#app), #app > *:not(canvas) { visibility: hidden !important; }';
      document.head.append(st);
    });
    const c = await t.page((pt) => { const c = pt.where('cave'); return [c.x, c.y, c.z]; });
    const at = async (name, phase, label, shot) => {
      await t.page((pt, p) => { pt.setPhase(p); pt.teleport(6, 4, Math.PI); pt.step(1); }, phase);
      await t.shot(name, label, shot);
    };
    const f = [c[0], c[1], c[2] - 1.2];
    await at('front', 0.2, 'The cave mouth head on, morning', { focus: f, dist: 9, height: 1.8, angle: 0, aim: 1.4, fov: 50 });
    await at('three-q', 0.3, 'The cave mouth from the left, noon', { focus: f, dist: 7, height: 1.7, angle: -0.7, aim: 1.4, fov: 50 });
    await at('close', 0.3, 'Close on the mouth and the hand prints', { focus: f, dist: 4, height: 1.6, angle: 0.35, aim: 1.3, fov: 50 });
    await at('dusk', 0.64, 'The cave mouth at dusk', { focus: f, dist: 8, height: 1.8, angle: 0.4, aim: 1.4, fov: 50 });
  },
};
