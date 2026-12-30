export default {
  about: `No technology in Epochs I and II (115-sovereign-routes has Epoch III and the other routes). Epoch I: he comes to
talk only after he has stood on the ridge, and he is the still man from it. Epoch II: no sabotage day ever comes, a talk is owed.`,
  async run(t) {
    const one = await t.page(async (pt) => {
      const G = pt.G;
      G.arrival = null; G.askT = 1e9; G.hp = 1e6;
      G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {};
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      const before = { epoch: G.epoch, route: G.route, owed: G.sovTalk.owed() };
      G.done.add(`sov1:sight@${G.day}`);
      const owed = G.sovTalk.owed();
      await G.sovereignForm.place(0, 0, 0); G.sovereignForm.remove(); // his models first (the page's timers are game time)
      pt.setPhase(0.8);
      await G.sovTalk.come('talk');
      const text = document.getElementById('dlg-text').textContent;
      G.ui.chooseDialogue(1);
      const reply = document.getElementById('dlg-text').textContent;
      G.ui.chooseDialogue(0);
      return { before, owed, text, reply, talked: [...G.sovereign.rec.talked], modal: G.modal };
    });
    t.note(one);
    t.check('Epoch I: no talk before the ridge, one after it', one.before.epoch === 1 && one.before.route === 'none' && one.before.owed === null && one.owed === 'talk', one);
    t.check('he is the still man from the ridge and asks about the elders; the talk is had', /still man from the ridge/.test(one.text) && /elders/.test(one.text) && /They have no word for it/.test(one.reply) && one.talked.includes(1) && !one.modal, one);

    const two = await t.page((pt) => {
      pt.resume(2, 0);
      const G = pt.G;
      for (const k of ['spear', 'hide', 'pottery', 'sow', 'grind']) G.done.add(`div:link:2:${k}`);
      return { epoch: G.epoch, route: G.route, next: G.signs2.nextDay(), owed: G.sovTalk.owed() };
    });
    t.note(two);
    t.check('Epoch II on No technology: no sabotage day, a talk owed', two.epoch === 2 && two.route === 'none' && two.next === -1 && two.owed === 'talk', two);
  },
};
