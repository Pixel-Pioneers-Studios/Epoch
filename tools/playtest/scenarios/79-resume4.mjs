import { readFileSync } from 'node:fs';

/** Really reload the page with `session` and `local` storage set, so that main.ts picks the save up on its own (as 62-old-saves). */
async function comeBack(t, session, local = {}) {
  await t.page((pt, session, local) => {
    window.__old = true;
    pt.G.skipExitSave = true;
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(session)) sessionStorage.setItem(k, v);
    location.href = location.pathname + '?playtest';
  }, session, local);
  await t.back();
}

/** What Epoch IV starts with: people, buildings by kind, stores, the drought, and the ground as painted against one painted dry from the start. */
const read = (pt) => {
  const G = pt.G, s = G.snapshot(), town = {};
  for (const b of s.base.layout ?? []) town[b.k] = (town[b.k] ?? 0) + 1;
  return {
    mode: G.mode, epoch: G.epoch, people: G.npcs.length, roles: G.npcs.map((n) => n.role), town,
    stores: { granary: G.granary, archive: G.archive, well: G.well, letters: G.letters, food: G.food }, fields: G.fields.length,
    parched: G.world.parched, siege: !!G.siege, painted: pt.worldPrint(false).colour, dry: pt.worldPrint(true).colour,
  };
};

export default {
  about: `Epoch IV started two ways: from its checkpoint (the save made as it began, picked up by a real page load, the way back after a
death) and replayed from nothing (the ?epoch=4 shortcut). Both must hold the same number of people, the same kinds of building and
stores in Epoch IV's range, with the land in drought and its ground painted exactly as dry as a land built dry from the start.`,
  async run(t) {
    const { start } = JSON.parse(readFileSync(new URL('../saves/epoch-4.json', import.meta.url), 'utf8'));
    await comeBack(t, { 'epoch.retry': 'continue' }, { 'epoch.save': JSON.stringify(start) });
    const saved = await t.page(read);
    await t.page(() => { window.__old = true; location.href = location.pathname + '?playtest'; });
    await t.back((pt) => pt.G.mode === 'title');
    await t.page((pt) => { pt.resume(4); });
    const fresh = await t.page(read);
    t.note({ saved, fresh });
    for (const [name, r] of [['from the save', saved], ['replayed', fresh]]) {
      t.check(`${name}: Epoch IV, in play, in drought, ground as dry as one built dry`, r.mode === 'play' && r.epoch === 4 && r.parched && r.siege && r.painted === r.dry, r);
      t.check(`${name}: stores in Epoch IV's range`, r.stores.granary >= 12 && r.stores.granary <= 16 && r.stores.well === 0 && r.stores.letters === 0 && r.stores.food === 45, r.stores);
    }
    const want = {}; for (const b of start.layout) want[b.k] = (want[b.k] ?? 0) + 1;
    t.check('from the save: every building in the save is back', Object.keys(want).every((k) => (saved.town[k] ?? 0) >= want[k]), { want, have: saved.town });
    t.check('the same people and kinds of building both ways', saved.people === fresh.people // (how many of each differs: the save is another run's town)
      && JSON.stringify(Object.keys(saved.town).sort()) === JSON.stringify(Object.keys(fresh.town).sort()), { saved: [saved.people, saved.fields, saved.town], fresh: [fresh.people, fresh.fields, fresh.town] });
  },
};
