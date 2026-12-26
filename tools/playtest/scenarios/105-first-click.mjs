/** The first seconds after landing, before the first click: one thing on screen at a time, and W before the click still teaches the walk. */
export default {
  about: `Landing with hints on and the mouse not yet captured (the harness never has pointer lock). Expect: the hint asks for a click
and the pack's toast waits; once the mouse is captured, the pack's toast comes. Walking with W before that click shows the walk hint, ticked.`,
  async run(t) {
    const held = await t.page((pt) => {
      const txt = () => document.getElementById('tutor').innerText.replace(/\s+/g, ' ').trim();
      pt.tutorial(true); pt.newGame(); pt.step(1.8);
      const said = () => pt.toasts.some((x) => /Your pack/.test(x.text));
      const before = { hint: txt(), said: said() };
      const c = pt.G.renderer.domElement;
      Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => c });
      pt.step(0.2); const after = said(); delete document.pointerLockElement; pt.step(0.1);
      return { before, after };
    });
    t.check('before the click: the hint asks for a click and the pack waits', /^Click\b/.test(held.before.hint) && !held.before.said, held);
    t.check('once the mouse is captured, the pack is spoken of', held.after, held);
    const walk = await t.page((pt) => {
      const txt = () => document.getElementById('tutor').innerText.replace(/\s+/g, ' ').trim();
      pt.tutorial(true); pt.newGame(); pt.step(2);
      const G = pt.G, hint = txt(), seen = [];
      G.input.down.add('w');
      for (let i = 0; i < 60; i++) { pt.step(0.05); seen.push(txt()); }
      G.input.down.clear(); pt.step(2.5);
      return { hint, walked: seen.find((s) => /walk/.test(s)) ?? null, known: G.tutor.knows('move'), later: txt(), pack: pt.toasts.some((x) => /Your pack/.test(x.text)) };
    });
    t.check('W before the click: the walk hint shows, ticked', /^Click\b/.test(walk.hint) && /W A S D walk/.test(walk.walked ?? '') && walk.known, walk);
    t.check('then the click hint comes back', /^Click\b/.test(walk.later), walk);
  },
};
