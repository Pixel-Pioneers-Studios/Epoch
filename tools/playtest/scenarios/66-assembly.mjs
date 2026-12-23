import { comeBack, told, same, diff } from './65-plague.mjs';

/** The city as it is once the water is clean: goals 2-5 done, people sick, nobody asked anything yet. */
export const clean = (pt, o = {}) => {
  const G = pt.G, c = G.city5; G.askT = 1e9; G.met = G.contacted = true; G.trust = o.trust ?? 55; G.might = o.might ?? 20;
  // The gatekeeper may be in the middle of greeting you: days later that talk is long over.
  if (G.talking()) G.closeDialogue();
  for (const n of G.npcs) n.talked = true;
  c.walked = true; c.shipT = 0; c.ship = 4; c.plague.begin();
  const doc = G.npcs.find((n) => n.role !== 'soldier' && c.plague.of(n).s === 0); doc.role = 'physician';
  c.ward = 1; c.wardObj.visible = true; c.led = o.led ?? 4; c.touch = 4; c.asked = o.asked ?? 1; c.found = c.shut = c.cistern = 1; G.phase = 0.2;
  pt.step(0.3);
  // By now the gatekeeper is long back among the others, not in the gate where the scenarios stand.
  for (const n of G.npcs) if (Math.hypot(n.pos.x - c.country.x, n.pos.z - c.country.z) < 8) n.pos.multiplyScalar(0.7);
};
/** A real reload, and the same city after it. */
export const sameAgain = async (t, what) => {
  const a = await t.page(told);
  await comeBack(t, a.snap);
  const b = await t.page((pt) => { pt.G.askT = 1e9; return null; }).then(() => t.page(told));
  const n = (s) => JSON.stringify(['vote', 'voteDay', 'tries', 'war', 'fallen', 'farm', 'broken'].map((k) => s.snap.city5.n[k]));
  t.check(`reload: ${what}`, same(a, b) && n(a) === n(b), { ...diff(a, b), n: [n(a), n(b)] });
};
/** Up on the hill, and through the three of them with the given answers. */
export const speak = (pt, picks) => {
  const G = pt.G, c = G.city5;
  pt.teleport(c.hill.x + 2.6, c.hill.z + 0.8, Math.atan2(-2.6, -0.8)); pt.step(0.3);
  const early = pt.prompt?.(), came = pt.until(() => c.here() >= 5, 60), here = c.here(), opening = c.opening(), said = []; let paid = 0;
  const what = pt.interact(); pt.step(0.3);
  for (const k of picks) { const o = G.ui.dialogueOpts[k]; if (!o) return { early, came, here, opening, what, said, modal: G.modal, now: pt.prompt(), busy: !!G.busy, opts: G.ui.dialogueOpts.map((x) => x.label), at: G.ppos.toArray().map((v) => +v.toFixed(1)), hill: c.hill.toArray().map((v) => +v.toFixed(1)), night: G.isNight(), alarm: G.siege.alarm }; said.push([o.label, o.disabled ?? 0]); if (o.disabled) return { early, came, here, opening, said }; o.fn(); pt.step(0.2); const g0 = G.granary; G.ui.dialogueOpts[0].fn(); paid = g0 - G.granary; pt.step(0.2); }
  return { early, came, here, opening, what, said, paid, vote: c.vote, tries: c.tries, day: c.voteDay - G.day, open: G.modal, goal: G.objectives().find((o) => !o.done)?.id };
};

export default {
  about: `Epoch V, the assembly. Go up the voting hill with little to show and say the wrong things: they vote you down, it costs
grain and trust, and they will hear you again the next day. Win it with what you have really done. Expect: a crowd round the stone, a reload in every stage the same.`,
  query: 'epoch=5',
  async run(t) {
    const reload = (what) => sameAgain(t, what);
    const come = await t.page((pt) => {
      const G = pt.G, c = G.city5; pt.step(0.5);
      const w = c.walkers.map((o) => o.v), far = w.filter((v) => Math.hypot(v.pos.x, v.pos.z) > 58).length;
      pt.step(14); return { n: w.length, far, in: w.filter((v) => Math.hypot(v.pos.x, v.pos.z) < 57).length };
    });
    t.check('farm people come in through the country gate as you arrive', come.n === 6 && come.far >= 5 && come.in >= 5, come);
    await t.page(clean, { trust: 20, asked: 0, led: 1 });
    const lost = await t.page((pt, src) => {
      const G = pt.G, c = G.city5; G.granary = 12; const trust = G.trust;
      const r = eval(src)(pt, [2, 2, 1]);
      const goal = G.objectives().find((o) => !o.done); pt.step(1);
      return { ...r, trust: G.trust - trust, goal: goal.text, again: pt.prompt() };
    }, speak.toString());
    t.check('people come up and stand round the stone', lost.came >= 0 && lost.here >= 5, lost);
    t.check('with little to show and the wrong words, they vote you down, and it costs something', lost.vote === 0 && lost.tries === 1 && lost.day === 1 && lost.paid === 6 && lost.trust < 0 && /tomorrow/.test(lost.goal), lost);
    await reload('voted down');
    const won = await t.page((pt, src) => {
      const G = pt.G, c = G.city5; pt.step(0.3); const before = c.sitting(); G.day++; G.phase = 0.2; c.led = 4; c.asked = 1; G.trust = 55; pt.step(0.2);
      return { before, ...eval(src)(pt, [0, 1, 0]) };
    }, speak.toString());
    t.check('the next day, what you have really done wins them', !won.before && won.vote === 1 && won.goal === 'war' && !won.open, won);
    await reload('the vote won');
  },
};
