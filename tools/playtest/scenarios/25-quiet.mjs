const on = () => ({ bars: [...document.querySelectorAll('.stat.on')].map((e) => e.querySelector('span').textContent), big: [...document.querySelectorAll('#toasts .toast')].length, quiet: ['clock', 'objectives', 'inventory', 'help'].filter((i) => document.getElementById(i).classList.contains('quiet')) });
export default {
  about: `A quiet screen. Expect: everything shown when an age begins, then only the mission in a line; a bar appears when it jumps or
when it matters (health while hurt, food when low) and goes again; Tab brings everything back; messages keep out of the middle.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.setPhase(0.2); pt.step(1); });
    await t.shot('start', 'Just landed: everything, so you learn it is there');
    await t.page((pt) => pt.step(62));
    const idle = await t.page(on);
    t.check('a minute later no bars are up and the rest is put away', idle.bars.length === 0 && idle.quiet.length === 4, idle);
    await t.shot('idle', 'A minute in');
    const trust = await t.page((pt, src) => { pt.G.trust += 8; pt.step(0.5); return eval(src)(); }, on.toString());
    t.check('Trust shows itself when it jumps', trust.bars.join() === 'Trust', trust);
    const gone = await t.page((pt, src) => { pt.step(6); return eval(src)(); }, on.toString());
    t.check('and goes again', gone.bars.length === 0, gone);
    const hurt = await t.page((pt, src) => { pt.G.hurt(30, 'test'); pt.step(1); return eval(src)(); }, on.toString());
    t.check('Health stays while you are hurt', hurt.bars.includes('Health'), hurt);
    const tab = await t.page((pt, src) => { pt.G.input.down.add('tab'); pt.step(0.6); return eval(src)(); }, on.toString());
    await t.shot('tab', 'Tab held');
    t.check('Tab shows everything', tab.bars.length >= 5 && tab.quiet.length === 0, tab);
    const msgs = await t.page((pt) => {
      pt.G.input.down.delete('tab'); pt.step(1);
      const ui = pt.G.ui; ui.toast('A first long message that tells you something of the valley and what is in it.', 'big'); ui.toast('A second one.', 'big');
      ui.toast('Something smaller happened.'); pt.step(0.5);
      const a = document.getElementById('toasts').innerText; ui.toast('WOLF', 'now'); pt.step(0.2);
      const b = document.getElementById('toasts').innerText; pt.step(6.5);
      return { a, b, c: document.getElementById('toasts').innerText };
    });
    t.check('one message at a time, danger first, and the one it cut off comes back', /first/.test(msgs.a) && msgs.b.trim() === 'WOLF' && /first/.test(msgs.c), msgs);
  },
};
