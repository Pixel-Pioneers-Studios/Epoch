/**
 * You cannot sleep through the epochs. The furs let the years pass only when every step of the mission has been done and half
 * of the goals after it (three at most), so sharing two grains' worth of bread is a meal, not the end of an age.
 */
const gate = (epoch, about, run) => ({ query: epoch > 1 ? `epoch=${epoch}` : '', about, run });
export default gate(2, `Resting on the furs. Expect: arriving and resting is refused; baking two wild grain and sharing the bread is refused too, and the
goal list still shows the steps you skipped; with the mission done, it asks for three of the goals; with three done, the furs let the years pass.
A goal once done stays done. In Epoch III, bread shared before the first record does not take the place of reading it aloud.`, async (t) => {
  const rest = () => t.page((pt) => {
    const G = pt.G;
    if (G.talking()) { G.closeDialogue(); pt.step(0.2); }
    if (!G.interior) { G.enter('cave'); pt.step(2); }
    const r = G.interior.spots.find((s) => s.id === 'rest');
    pt.teleport(r.pos.x, r.pos.z + 0.3, Math.PI); pt.step(0.6);
    const prompt = document.getElementById('prompt').innerText; pt.press('e'); pt.step(0.4);
    const asked = !!G.talking(); if (asked) { G.closeDialogue(); pt.step(0.2); }
    return { prompt, asked, left: G.beforeRest(), goals: document.getElementById('objectives').innerText };
  });
  await t.page((pt) => { const G = pt.G; G.askT = 1e9; pt.setPhase(0.3); pt.step(1); });
  const fresh = await rest();
  t.check('nothing done: no rest', /not yet/.test(fresh.prompt) && !fresh.asked, fresh);

  // The short cut: two wild grain, baked and shared.
  const bread = await t.page((pt) => {
    const G = pt.G, f = G.world.firePos; G.leave(); pt.step(2);
    G.met = G.contacted = G.seen = true; G.askT = 1e9; G.inv.grain = 2; G.inv.stick = 0;
    pt.teleport(f.x, f.z + 1.9, Math.PI); pt.step(0.4); const bake = pt.prompt(); pt.hold('e', 2.5); pt.step(1);
    const share = pt.prompt(); pt.press('e'); pt.step(2);
    return { bake, share, feasted: G.feasted };
  });
  t.check('the bread is shared', bread.feasted, bread);
  const cheap = await rest();
  t.check('bread alone does not let you rest', !cheap.asked && /not yet/.test(cheap.prompt) && cheap.left.core > 0, cheap);
  t.check('the steps you skipped are still on the list', /mission/i.test(cheap.goals) && /gather wild grain/i.test(cheap.goals), cheap.goals);
  await t.shot('refused', 'By the furs with the mission unfinished: the prompt refuses, and the goals say what is left, game camera');

  // The mission itself, then the goals one at a time.
  const steps = await t.page((pt) => {
    const G = pt.G; G.planted = G.harvested = G.baked = true;
    if (!G.npcs.some((n) => n.role === 'farmer')) G.appoint(G.npcs[0], 'sow');
    G.food = 20; G.granary = 0; pt.step(1); return G.legacy().filter((o) => o.done).map((o) => o.id);
  });
  const mission = await rest();
  t.check('mission done: it wants goals, and says how many', mission.left.core === 0 && (mission.left.more === 0 || /not yet: teach them/.test(mission.prompt)) && mission.asked === (mission.left.more === 0), { steps, ...mission });
  t.check('the goal list says so too', /cannot manage without you yet: 3 more/i.test(mission.goals), mission.goals);
  await t.shot('goals', 'The mission done, three goals still wanted: the list says so and nothing overlaps, game camera');
  const list = [];
  for (const what of ['store', 'fed2', 'baker', 'potter']) {
    await t.page((pt, what) => {
      const G = pt.G;
      if (what === 'store') G.granary = 20; else if (what === 'fed2') G.food = 90;
      else if (!G.has(what)) G.appoint(G.npcs.find((n) => n.role === 'none') ?? G.npcs.filter((n) => n.role !== 'farmer').at(-1), what === 'baker' ? 'grind' : 'pottery');
      pt.step(1);
    }, what);
    list.push(await rest());
  }
  t.note(list.map((x) => [x.prompt, x.asked, x.left]));
  t.check('the furs open exactly when nothing is left', list.every((x) => x.asked === (x.left.core + x.left.more === 0)), list.map((x) => x.left));
  t.check('three goals are enough', list.at(-1).asked && /let the years pass/.test(list.at(-1).prompt), list.at(-1));
  const later = await t.page((pt) => { const G = pt.G; G.food = 10; G.granary = 0; pt.step(1); return G.beforeRest(); });
  t.check('a goal once done stays done', later.core === 0 && later.more === 0, later);

  const three = await t.page((pt) => {
    pt.G.leave(); pt.step(2); pt.resume(3); const G = pt.G; G.met = G.contacted = G.seen = true; G.askT = 1e9; G.inv.bread = 1; pt.step(0.5); G.feast(); pt.step(1);
    const early = G.feasted; G.recorded = G.wrote = true;
    if (!G.npcs.some((n) => n.role === 'scribe')) G.appoint(G.npcs[0], 'write');
    const f = G.world.firePos; pt.teleport(f.x, f.z + 1.9, Math.PI); pt.step(0.5);
    return { epoch: G.epoch, early, prompt: pt.prompt(), talking: G.talking(), inside: !!G.interior, scribe: G.has('scribe'), mode: G.mode, at: [G.ppos.x - f.x, G.ppos.z - f.z] };
  });
  t.check('Epoch III: bread is only a meal, and the record can still be read out', !three.early && /read the record aloud/.test(three.prompt), three);
});
