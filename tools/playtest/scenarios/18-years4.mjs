/** A run in which everything was done, or nearly nothing. */
const set = (pt, full) => {
  const G = pt.G;
  G.met = G.contacted = G.seen = G.bloomBuilt = G.bloomed = G.armed = G.raided = G.feasted = true;
  G.trust = 70; G.askT = 1e9; G.archive = 12; G.granary = 14;
  const free = G.npcs.filter((n) => n.role === 'none');
  if (full) {
    free.slice(0, 4).forEach((n, i) => { n.role = i ? 'soldier' : 'ironsmith'; });
    G.might = 55; G.command = 1; G.letters = 6; G.well = 3; G.refugees = 2; G.house = 4; G.fired = true;
  } else { G.npcs.forEach((n) => { if (n.role === 'builder') n.role = 'none'; }); G.house = 3; G.lineLost = true; }
  G.siege.restore();
  pt.setPhase(0.2);
  pt.step(1.5);
  G.beginTimeSkip();
  pt.until(() => G.mode === 'skip', 5);
};
const look = (pt) => {
  const G = pt.G;
  return { mode: G.mode, t: +G.skipT.toFixed(1), line: document.getElementById('timeskip').innerText };
};

export default {
  about: `1177 to 430 BCE. With everything taught: rain, the gap in the wall closed, a council house, a barracks and a trophy
(Might), the letters on a stone, forges, more houses and fields, a harbour with trading ships, and a rival city across
the bay, which the camera turns to look at. With next to nothing: a thinner city with a hole in its wall and a ruin in it.`,
  query: 'epoch=4',
  async run(t) {
    await t.page(set, true);
    const focus = null; void focus;
    for (const [at, name, cap] of [[4, 'early', 'The rain back, first buildings'], [9.5, 'middle', 'Midway'], [13.6, 'bay', 'Turning to the bay'], [17.8, 'late', 'The harbour and the city across the bay']]) {
      await t.page((pt, s) => pt.until(() => pt.G.skipT >= s, 30), at);
      t.note(await t.page(look));
      await t.shot(name, cap);
    }
    const end = await t.page((pt) => { pt.until(() => pt.G.mode === 'end', 10); pt.step(2); return { mode: pt.G.mode, text: document.getElementById('summary-body').innerText, traders: pt.G.siege.city.traders.length, torn: pt.G.siege.torn.some((o) => o.visible) }; });
    t.check('it ends on the summary, with what you did in it', end.mode === 'end' && /Taken in/.test(end.text) && /borrowed name/.test(end.text) && !/undefined|NaN/.test(end.text), end);
    t.check('the wall is whole and the harbour has ships', !end.torn && end.traders === 4, { torn: end.torn, traders: end.traders });
    await t.shot('summary', 'The summary');
    const hide = (on) => document.querySelectorAll('#summary, #hud').forEach((e) => { e.style.visibility = on ? 'hidden' : ''; });
    await t.page(new Function('pt', `(${hide.toString()})(true)`));
    const b = await t.page((pt) => pt.G.siege.breach.toArray());
    await t.shot('city', 'The city in 430 BCE', { focus: 'fire', dist: 80, height: 52, angle: 2.2 });
    await t.shot('city-near', 'Inside it', { focus: 'fire', dist: 34, height: 16, angle: 0.6 });
    await t.shot('mended', 'Where the breach was', { focus: b, dist: 22, height: 9, angle: await t.page((pt) => Math.atan2(pt.G.siege.out.x, pt.G.siege.out.z) - pt.G.yaw) });
    await t.shot('harbour', 'The harbour', { focus: [-85, -1, 76], dist: 30, height: 10, angle: 0.4 });
    await t.shot('rival', 'The rival city', { focus: [-72, 6, 128], dist: 60, height: 14, angle: 2.6 });
  },
};
