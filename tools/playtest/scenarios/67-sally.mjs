import { comeBack, told, same, diff } from './65-plague.mjs';
import { clean } from './66-assembly.mjs';

/** Ask for it at the gate, go out at first light, and wait for the fade to have put everybody on the field. */
export const goOut = async (t, lead) => {
  const ask = await t.page((pt, lead) => {
    const G = pt.G, c = G.city5; c.vote = 1; pt.teleport(c.country.x * 0.96, c.country.z * 0.96); pt.step(0.3);
    const first = pt.interact(); pt.step(0.3); const o = G.ui.dialogueOpts[lead ? 1 : 2]; if (!o) throw new Error('at the gate the prompt was: ' + first); const off = o.disabled; o.fn(); pt.step(0.3);
    const goal = G.objectives().find((o) => !o.done)?.id, what = pt.interact(); return { off, goal, what, war: c.war, command: G.command };
  }, lead);
  // The game's own timers run on the playtest's clock: step it, do not wait.
  const up = await t.page((pt) => { const G = pt.G, at = pt.until(() => G.siege.alarm && !G.busy, 6, 0.05); return [at, G.busy, G.city5.war, G.mode]; });
  if (up[0] < 0) throw new Error('the morning never came: ' + JSON.stringify([ask, up]));
  return ask;
};

export default {
  about: `Epoch V, going out of the gate. With Might 50 you can lead the guard. At first light the line stands outside the country gate and the enemy comes at it over
the burnt fields. Win it: the smoke stops and there is grain. Expect: a line of shields facing men who come at it, nobody stuck, nobody inside a wall.`,
  query: 'epoch=5',
  async run(t) {
    await t.page(clean, { might: 60 });
    await t.page((pt) => { const G = pt.G; for (const n of G.npcs) if (n.role === 'soldier') G.city5.plague.of(n).s = 4; return G.siege.soldiers().length; });
    const ask = await goOut(t, true);
    t.check('with Might 50 you can lead them, and it waits for first light', !ask.off && ask.goal === 'sally' && /first light/.test(ask.what) && ask.command === 1, ask);
    const line = await t.page((pt) => {
      const G = pt.G, s = G.siege, L = s.soldiers().filter((n) => n.task === 'battle'), r = Math.hypot(G.ppos.x, G.ppos.z);
      const a = { alarm: s.alarm, n: L.length, foes: s.left(), you: +r.toFixed(1), out: L.every((n) => Math.hypot(n.pos.x, n.pos.z) > 60), night: G.isNight(), phase: +G.phase.toFixed(3), hud: document.body.classList.contains('siege') };
      pt.step(4); return a;
    });
    t.check('the line stands outside the gate at dawn, with the enemy before it', line.alarm && line.n >= 2 && line.foes >= 8 && line.out && line.you > 60, line);
    await t.shot('line', 'The line in the burnt fields, the enemy coming on, farms burning behind them', { focus: 'player', dist: 9, height: 3, angle: 3.14 });
    const won = await t.page((pt) => {
      const G = pt.G, s = G.siege, c = G.city5, g0 = G.granary = 5; let near = 99, order = '';
      pt.press('2'); pt.step(0.2); order = s.order;
      const met = pt.until(() => { G.hp = 100; for (const r of s.raiders) near = Math.min(near, r.pos.distanceTo(G.ppos)); return s.raiders.some((r) => r.state === 'fight'); }, 40);
      pt.step(3); const fighting = s.raiders.filter((r) => r.state === 'fight').length;
      for (const r of s.raiders) if (r.state !== 'down' && Math.random() < 0.8) { r.hp = 1; }
      const end = pt.until(() => { G.hp = 100; for (const n of s.soldiers()) n.nerve = 100; for (const r of s.raiders) if (r.hp === 1 && r.state === 'fight') s.wound(r, 50, G.ppos, 'you', true); return !s.alarm; }, 120);
      return { order, met, near, fighting, end, war: c.war, bodies: s.raiders.length, grain: G.granary - g0, goal: G.objectives().find((o) => !o.done)?.id, smoke: (pt.step(0.2), c.smoke.visible) };
    });
    t.check('they come at the line and are beaten, and the farms stop burning', won.order === 'advance' && won.met >= 0 && won.fighting >= 2 && won.end >= 0 && won.war === 3 && won.grain > 0 && !won.smoke && won.goal === 'break', won);
    const a = await t.page(told); await comeBack(t, a.snap); const b = await t.page(told);
    t.check('reload: home from the field', same(a, b) && b.snap.city5.n.war === 3, diff(a, b));
    const over = await t.page((pt) => { const G = pt.G, c = G.city5; G.askT = 1e9; return { at: pt.until(() => c.broken, 420, 0.1), dead: c.plague.deaths(), max: c.plague.maxDeaths() }; });
    t.check('and the plague breaks after that too', over.at > 0 && over.dead <= over.max, over);

  },
};
