import { comeBack, told, same, diff } from './65-plague.mjs';
import { clean } from './66-assembly.mjs';
import { goOut } from './67-sally.mjs';

export default {
  about: `Epoch V, going out of the gate and losing: you are cut down. One or two of the guard do not come back and grain is gone, and you wake up and go on.
Expect: never the end of the run, and the fallen stay gone after a reload.`,
  query: 'epoch=5',
  async run(t) {
    await t.page(clean);
    const back = await t.page((pt) => { const G = pt.G; for (const n of G.npcs) if (n.role === 'soldier') G.city5.plague.of(n).s = 4; return G.npcs.length; });
    const ask2 = await goOut(t, false);
    const lost = await t.page((pt, before) => {
      const G = pt.G, s = G.siege, c = G.city5; const up = s.alarm; G.granary = 12; pt.step(2); G.hp = 1; G.hurt(500, 'A soldier cut you down', null); pt.step(1);
      return { up, dead: G.dead, alarm: s.alarm, war: c.war, fallen: c.fallen, gone: before - G.npcs.length, grain: G.granary, wake: G.canWake(), names: c.plague.dead };
    }, back);
    t.check('losing costs lives and grain', !ask2.off && lost.up && lost.war === 4 && !lost.alarm && lost.fallen === lost.gone && lost.gone >= 1 && lost.gone <= 2 && lost.grain < 12, { ask2, lost });
    await t.page((pt) => pt.step(5));
    const wake = await t.page((pt) => {
      const G = pt.G, el = document.getElementById('wake'), can = !el.classList.contains('hidden'); el.click(); return { can };
    });
    await t.page((pt) => pt.step(2.5));
    const on = await t.page((pt) => { const G = pt.G; pt.step(1); return { dead: G.dead, mode: G.mode, goal: G.objectives().find((o) => !o.done)?.id, save: G.saveBlock() }; });
    t.check('and you wake up and go on', wake.can && !on.dead && on.mode === 'play' && on.goal === 'break', { wake, on });
    const c = await t.page(told); await comeBack(t, c.snap); const d = await t.page(told);
    t.check('reload: after a lost field, the fallen stay gone', same(c, d) && d.snap.city5.n.fallen === c.snap.city5.n.fallen, diff(c, d));
  },
};
