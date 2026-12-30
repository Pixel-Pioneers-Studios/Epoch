/** Sovereign's test in the Epoch V plague (src/sovereigntest.ts); the rest is in 117-sovereign-test. */
export default {
  about: `On No technology, with the kit on you, someone sick near you in the plague brings him to the edge. Hold, and he
goes when the danger is over; from Epoch IV on there are no talks written, so he comes that night with only that line.`,
  query: 'epoch=5',
  async run(t) {
    /* ------------------------------------------------ Epoch V, the plague: a held test brings a talk with only that line */
    const plague = await t.page(async (pt) => {
      const G = pt.G, P = G.city5?.plague;
      if (!P) return { none: true };
      G.hp = 1e6; G.arrival = null;
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      G.kitOn = true;
      const n = G.npcs.find((x) => x.hp > 0 && !x.inside) ?? G.npcs[0];
      pt.teleport(n.pos.x, n.pos.z - 4, 0);
      P.on = true; P.of(n).s = 2;
      const before = G.sovTalk.owed();
      const need = G.sovTest.need()?.kind ?? null;
      pt.step(0.5);
      for (let k = 0; k < 20 && !G.sovereignForm.rig; k++) await Promise.resolve();
      const came = G.sovTest.on;
      P.of(n).s = 3; P.on = false;
      pt.step(17);
      const owed = G.sovTalk.owed();
      await G.sovTalk.come('talk');
      const text = document.getElementById('dlg-text').textContent;
      const opts = [...document.querySelectorAll('#dlg-opts button')].map((b) => b.textContent);
      pt.say(1);
      return { before, need, came, owed, text, opts, after: G.sovTalk.owed(), modal: G.modal };
    });
    t.note(plague);
    t.check('Epoch V: no talk at all until a test is held; then one with only his line and "Say nothing"', !plague.none && plague.before === null && plague.need === 'plague' && plague.came === 'plague' && plague.owed === 'talk' && /gave them water, and waited/.test(plague.text) && plague.opts.length === 1 && /Say nothing/.test(plague.opts[0]) && plague.after === null && !plague.modal, plague);
  },
};
