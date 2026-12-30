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
/** Wait out the menu's half-second fade before a pending load. */
async function played(t) {
  for (const t1 = Date.now(); (await t.page((pt) => pt.G.mode)) === 'title' && Date.now() - t1 < 15000;) await new Promise((r) => setTimeout(r, 100));
}
/** The route a save is on: its own Divergence state, or an old save's path (src/divergence.ts). */
const routeOf = (s) => { const d = s.base?.div; if (d) return d.god ? 'god' : d.v > 0 ? 'neutral' : 'none'; return s.path === 'ascendant' ? 'god' : (s.stats?.divergence ?? s.base?.divergence ?? 0) > 0 ? 'neutral' : 'none'; };
/** What a save says, as in 62-old-saves: the same summary for the file and for the game that loaded it. */
const count = (l) => l.reduce((m, b) => ({ ...m, [b.k]: (m[b.k] ?? 0) + 1 }), {});
const told = (s) => ({
  epoch: s.epoch, land: s.base.place, route: routeOf(s), day: s.day, roles: s.npcs.map((n) => n.role ?? n), stats: { ...s.stats, divergence: undefined }, flags: { ...s.flags, kitOn: undefined }, // the kit is on in any save past Epoch I (save.kit missing); divergence now lives in base.div (route compared above)
  huts: s.huts.length, fields: s.fields.length, pots: s.pots, carts: s.carts, inv: s.inv, done: s.done, inherited: s.base.roles,
  progress: s.base.progress, town: count(s.base.layout ?? []),
});
const differ = (a, b) => Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k])} -> ${JSON.stringify(b[k])}`);

export default {
  about: `Sovereign's record (src/sovereign.ts), with nothing on screen yet: the rules of PLAN.md section 4 and the save. A trick that
saves you twice is learned (its sign shows for one encounter) and then countered, and no other trick with it; a second trick that has earned
a counter waits until the first is armed; a drive-off move works once ever; a save from before he existed loads with an empty record and
everything else as it was; and the record comes back from a full save after a real page load, and goes into the checkpoint the next age starts from.`,
  async run(t) {
    // 1. A trick used twice arms its counter, and no other.
    const one = await t.page((pt) => {
      pt.newGame(); const S = pt.G.sovereign, log = [];
      const at = (what) => log.push({ what, learning: S.learning, armed: [...S.armed] });
      S.encounter(); S.saved('hide'); at('hid once');
      S.saved('sight'); at('broke sight once');
      S.encounter(); S.saved('hide'); at('hid twice');
      S.encounter(); at('next encounter: the sign');
      S.encounter(); at('the one after: armed');
      return { log, countered: { hide: S.countered('hide'), sight: S.countered('sight'), tribe: S.countered('tribe') } };
    });
    t.note({ one });
    const [h1, s1, h2, sign, arm] = one.log;
    t.check('a trick that saved you twice is learned, shown for one encounter, then countered, and no other trick is',
      !h1.learning && !s1.learning && h2.learning === 'hide' && !h2.armed.length && sign.learning === 'hide' && !sign.armed.length
      && !arm.learning && JSON.stringify(arm.armed) === '["hide"]' && one.countered.hide && !one.countered.sight && !one.countered.tribe, one);

    // 2. A second counter waits its turn: the most-used goes first, one at a time.
    const two = await t.page((pt) => {
      pt.newGame(); const S = pt.G.sovereign, log = [];
      const at = (what) => log.push({ what, learning: S.learning, armed: [...S.armed] });
      S.encounter(); S.saved('tribe'); S.saved('tribe'); at('tribe twice');
      S.encounter(); S.saved('sight'); S.saved('sight'); S.saved('sight'); S.saved('hide'); S.saved('hide'); at('sight three times, hide twice, still learning tribe');
      for (let i = 0; i < 6; i++) { S.encounter(); at(`encounter ${S.rec.encounters}`); }
      return { log };
    });
    t.note({ two });
    const steps = two.log.map((l) => l.armed.length);
    const oneAtATime = steps.every((n, i) => i === 0 || n - steps[i - 1] <= 1);
    const order = two.log.at(-1).armed;
    t.check('a second earned counter waits until the first is armed, the most-used goes next, and only one arms per encounter',
      two.log[1].learning === 'tribe' && !two.log[1].armed.length && oneAtATime && JSON.stringify(order) === '["tribe","sight","hide"]'
      && two.log.every((l) => !l.learning || !l.armed.includes(l.learning)), two);

    // 3. A drive-off move works once, ever.
    const three = await t.page((pt) => {
      pt.newGame(); const S = pt.G.sovereign;
      return { fire: S.driveOff('fire'), fireAgain: S.driveOff('fire'), water: S.driveOff('water'), waterAgain: S.driveOff('water'), used: [...S.rec.used] };
    });
    t.note({ three });
    t.check('a drive-off move works the first time and is refused after', three.fire && !three.fireAgain && three.water && !three.waterAgain
      && JSON.stringify(three.used) === '["fire","water"]', three);

    // 4. A save from before this change loads with an empty record, and the rest of it as it was.
    const { snap, start } = JSON.parse(readFileSync(new URL('../saves/epoch-2.json', import.meta.url), 'utf8'));
    await comeBack(t, { 'epoch.pendingLoad': JSON.stringify(snap) });
    await played(t);
    const old = await t.page((pt) => ({ mode: pt.G.mode, snap: pt.G.snapshot(), rec: pt.G.sovereign.rec }));
    await comeBack(t, { 'epoch.retry': 'continue' }, { 'epoch.save': JSON.stringify(start) });
    const oldStart = await t.page((pt) => ({ mode: pt.G.mode, epoch: pt.G.epoch, rec: pt.G.sovereign.rec }));
    const empty = (r) => r && Object.values(r.saves).every((n) => n === 0) && !r.armed.length && !r.learning && !r.used.length && !r.hits.length;
    const diff = differ(told(snap), told(old.snap));
    t.note({ diff, rec: old.rec, oldStart });
    t.check('a save and a checkpoint from before Sovereign load with an empty record and everything else as it was',
      'sovereign' in snap.base === false && old.mode === 'play' && !diff.length && empty(old.rec) && empty(old.snap.base.sovereign)
      && oldStart.mode === 'play' && oldStart.epoch === 2 && empty(oldStart.rec), { diff, rec: old.rec, oldStart });

    // 5. The record survives a full save and a real page load, and goes into the checkpoint the next age starts from.
    const made = await t.page((pt) => {
      pt.newGame(); const G = pt.G, S = G.sovereign; pt.step(1);
      S.encounter(); S.saved('hide'); S.saved('hide'); S.saved('sight');
      S.encounter(); S.encounter(); S.saved('sight');
      S.driveOff('gate');
      S.hit('fire', 1); S.hit('meat', 1); S.fix('fire');
      const err = G.saveTo('2', true);
      G.save(); // the checkpoint an age starts from (private in the game; written here as nextEpoch would)
      const checkpoint = JSON.parse(localStorage.getItem('epoch.save')).sovereign;
      localStorage.removeItem('epoch.save');
      return { err, rec: JSON.parse(JSON.stringify(S.rec)), checkpoint, slot: localStorage.getItem('epoch.slot.2') };
    });
    await comeBack(t, { 'epoch.pendingLoad': made.slot ?? 'null' });
    await played(t);
    const back = await t.page((pt) => ({ mode: pt.G.mode, rec: pt.G.sovereign.rec, lastHit: pt.G.sovereign.lastHit, open: pt.G.sovereign.open().map((h) => h.t) }));
    delete made.slot;
    t.note({ made, back });
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    t.check('the record comes back whole from a full save after a page load, and is in the checkpoint for the next age',
      made.err === null && back.mode === 'play' && same(made.rec, back.rec) && same(made.rec, made.checkpoint)
      && same(back.rec.armed, ['hide']) && back.rec.learning === 'sight' && same(back.open, ['meat']) && back.lastHit === 'meat', { made, back });
  },
};
