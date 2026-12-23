/** The first thing you are told to do is open your pack. Someone who reads all of it must not miss the black wolf. */
export default {
  about: `A slow reader in the first minute. Expect: the hunt on the slope waits while the pack is open; afterwards you hear the scream before
anyone is down; urgent messages that came in during a conversation are shown in the order they came.`,
  async run(t) {
    const r = await t.page((pt) => {
      pt.newGame(true); const G = pt.G, d = G.days, before = d.hunt;
      G.openPack(); pt.step(1); const open = G.talking();
      pt.step(60);
      const read = { hunt: d.hunt, bites: d.bites, lie: d.victim?.lie ?? null };
      pt.say('escape'); pt.step(1); const from = pt.toasts.length, shut = !G.talking();
      const heard = pt.until(() => d.hunt === 'attack', 30), lieThen = d.victim?.lie ?? null;
      return { before, open, read, shut, heard, lieThen, after: pt.toasts.slice(from).map((x) => x.text ?? x) };
    });
    t.check('the hunt waits while you read', r.open && r.before === 'out' && r.read.hunt === 'out' && !r.read.bites && !r.read.lie, r);
    t.check('then it starts, with nobody down yet', r.shut && r.heard >= 0 && !r.lieThen, r);
    const order = await t.page((pt) => {
      const ui = pt.G.ui; ui.bigs.length = 0; if (ui.bigNow) { ui.bigNow.el.remove(); ui.bigNow = null; }
      ui.talk(true); ui.toast('ONE', 'now'); ui.toast('TWO', 'now'); const waiting = [...ui.bigs]; ui.talk(false);
      return { waiting, shown: document.getElementById('toasts').innerText.trim() };
    });
    t.check('urgent messages keep their order', order.waiting.join() === 'ONE,TWO' && order.shown.includes('ONE'), order);
    const late = await t.page((pt) => {
      pt.G.done.delete('packed'); pt.newGame(true); const G = pt.G, d = G.days, wait = pt.until(() => d.hunt === 'attack', 60); G.openPack(); pt.step(0.5);
      return { wait, open: G.talking(), said: pt.toasts.some((x) => JSON.stringify(x).includes('The pack can wait')) };
    });
    t.check('there is time to reach the pack, and it stays shut once somebody screams', late.wait > 20 && !late.open && late.said, late);
  },
};
