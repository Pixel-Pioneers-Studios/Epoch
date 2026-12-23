import { readFileSync } from 'node:fs';

/**
 * Die, and go on as the death screen's button does (Game.retry: a real page load). The URL loses its ?epoch= first, or
 * main.ts would jump to a made-up run again instead of going on from the checkpoint.
 */
async function dieAndGoOn(t) {
  const died = await t.page((pt) => {
    const G = pt.G;
    G.hurt(999, 'Struck down');
    const at = pt.until(() => !document.getElementById('death').classList.contains('hidden'), 10);
    window.__old = true;
    history.replaceState(null, '', location.pathname + '?playtest');
    G.skipExitSave = true; // as the button does
    G.retry();
    return { dead: G.dead, screen: at };
  });
  await t.back((pt) => pt.G.mode === 'play', 90000);
  return died;
}
/** Really reload the page with `session` and `local` storage set, as 84-sovereign-record. */
async function comeBack(t, session, local = {}, ok = (pt) => pt.G.mode !== 'title') {
  await t.page((pt, session, local) => {
    window.__old = true;
    pt.G.skipExitSave = true;
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(session)) sessionStorage.setItem(k, v);
    location.href = location.pathname + '?playtest';
  }, session, local);
  await t.back(ok, 90000);
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const empty = (r) => r && Object.values(r.saves).every((n) => n === 0) && !r.armed.length && !r.learning && !r.used.length && !r.hits.length && !r.encounters;
/** A checkpoint without its record, to see that nothing else in it moved. */
const rest = (s) => { const c = { ...s }; delete c.sovereign; delete c.playTime; return c; };

export default {
  about: `Sovereign's record survives a death (S3e). The epoch's checkpoint is written at its start; since then he may have counted a
trick, armed a counter, been driven off or spoiled something. Each change goes into the checkpoint (the record only; the rest stays as the
epoch began), so dying and going on from it does not make him forget. Epoch I has no checkpoint: a death starts it over at the gate, and the
record goes with you. A checkpoint from before Sovereign loads with an empty record and takes his changes from then on.`,
  query: 'epoch=2',
  async run(t) {
    // 1. Epoch II: tricks, a drive-off and a sabotage hit after the checkpoint, then a death and going on.
    const made = await t.page((pt) => {
      const G = pt.G, S = G.sovereign; pt.step(1);
      G.save(); // the checkpoint this epoch began from, with whatever record it began with
      const start = JSON.parse(localStorage.getItem('epoch.save'));
      S.encounter(); S.saved('hide'); S.saved('hide'); S.encounter(); S.encounter();
      S.driveOff('fire');
      S.hit('meat', 2); // as sovereign2.ts does when he cuts the rack
      return { start, rec: JSON.parse(JSON.stringify(S.rec)), checkpoint: JSON.parse(localStorage.getItem('epoch.save')) };
    });
    t.note({ made: { rec: made.rec, startRec: made.start.sovereign } });
    t.check('each change to his record goes into the checkpoint, and nothing else in it moves',
      empty(made.start.sovereign) && same(made.checkpoint.sovereign, made.rec) && same(rest(made.checkpoint), rest(made.start))
      && same(made.rec.armed, ['hide']) && made.rec.hits.length === 1, made);
    const died2 = await dieAndGoOn(t);
    const back2 = await t.page((pt) => { pt.step(1); const S2 = pt.G.signs2; return { mode: pt.G.mode, epoch: pt.G.epoch, dead: pt.G.dead, rec: pt.G.sovereign.rec, open: pt.G.sovereign.open().map((h) => h.t), fire: pt.G.sovereign.driveOff('fire'), laid: S2.out?.t ?? null, rack: S2.rack?.mesh.userData.prop ?? null }; });
    t.note({ died2, back2 });
    t.check('after a death in Epoch II and going on, the counted tricks, the armed counter, the used drive-off and the spoiled meat are all still his',
      died2.screen >= 0 && back2.mode === 'play' && back2.epoch === 2 && !back2.dead && same(back2.rec.saves, made.rec.saves)
      && same(back2.rec.armed, ['hide']) && back2.rec.encounters === 3 && same(back2.open, ['meat']) && back2.fire === false, { died2, back2 });
    // The world comes back as the epoch began, but the meat he spoiled is not put right by dying: the cut rack and the trail are there again.
    t.check('the meat he spoiled before you died is still spoiled when you go on: the cut rack and its trail are on the ground',
      back2.laid === 'meat' && back2.rack === 'meatrack_cut', back2);

    // 2. Put right, then die again: the fix is counted too.
    const fixed = await t.page((pt) => { const S = pt.G.sovereign; return { ok: S.fix('meat'), checkpoint: JSON.parse(localStorage.getItem('epoch.save')).sovereign.hits }; });
    await dieAndGoOn(t);
    const back3 = await t.page((pt) => ({ hits: pt.G.sovereign.rec.hits, open: pt.G.sovereign.open().length }));
    t.note({ fixed, back3 });
    t.check('a sabotage put right before a death is still put right after it', fixed.ok && fixed.checkpoint[0]?.fixed
      && back3.hits.length === 1 && back3.hits[0].t === 'meat' && back3.hits[0].fixed && back3.open === 0, { fixed, back3 });

    // 3. Epoch I has no checkpoint: dying sends you back to the gate, and the record goes with you; a new game after that starts clean.
    await comeBack(t, {}, {}, (pt) => pt.G.mode === 'title'); // a fresh page: the epoch II game above cannot become Epoch I
    const one = await t.page((pt) => {
      pt.newGame(); const S = pt.G.sovereign; pt.step(0.5);
      const before = localStorage.getItem('epoch.save');
      const start = JSON.parse(JSON.stringify(S.rec)); // a new game: he knows nothing yet
      S.encounter(); S.saved('sight'); S.saved('sight'); S.hit('fire', 1);
      return { epoch: pt.G.epoch, start, rec: JSON.parse(JSON.stringify(S.rec)), checkpointUntouched: localStorage.getItem('epoch.save') === before };
    });
    const died1 = await dieAndGoOn(t);
    const back1 = await t.page((pt) => {
      const G = pt.G, out = { mode: G.mode, epoch: G.epoch, rec: JSON.parse(JSON.stringify(G.sovereign.rec)), stash: sessionStorage.getItem('epoch.retry.sovereign') };
      pt.newGame();
      return { ...out, fresh: G.sovereign.rec };
    });
    t.note({ one, died1, back1 });
    t.check('after a death in Epoch I you start at the gate and he still knows what he learned; a new game knows nothing',
      one.checkpointUntouched && died1.screen >= 0 && one.epoch === 1 && back1.mode === 'play' && back1.epoch === 1 && same(back1.rec, one.rec)
      && back1.rec.learning === 'sight' && back1.stash === null && empty(back1.fresh) && empty(one.start), { one, back1 });

    // 4. A checkpoint from before Sovereign: an empty record, then it takes his changes and keeps them over a death.
    const { start } = JSON.parse(readFileSync(new URL('../saves/epoch-2.json', import.meta.url), 'utf8'));
    await comeBack(t, { 'epoch.retry': 'continue' }, { 'epoch.save': JSON.stringify(start) });
    const old = await t.page((pt) => {
      const G = pt.G, rec = JSON.parse(JSON.stringify(G.sovereign.rec)), loaded = JSON.parse(localStorage.getItem('epoch.save'));
      G.sovereign.hit('fire', 2);
      return { mode: G.mode, epoch: G.epoch, rec, loaded, after: JSON.parse(localStorage.getItem('epoch.save')) };
    });
    await dieAndGoOn(t);
    const oldBack = await t.page((pt) => { pt.step(1); return { epoch: pt.G.epoch, hits: pt.G.sovereign.rec.hits, laid: pt.G.signs2.out?.t ?? null, lit: pt.G.fireLit, holds: pt.G.signs2.holds('fire') }; });
    t.note({ oldRec: old.rec, oldAfter: old.after.sovereign, oldBack });
    t.check('a checkpoint from before Sovereign loads with an empty record, then keeps his sabotage over a death',
      !('sovereign' in start) && old.mode === 'play' && old.epoch === 2 && empty(old.rec) && same(rest(old.after), rest(old.loaded))
      && old.after.sovereign.hits.length === 1 && oldBack.epoch === 2 && oldBack.hits.length === 1 && oldBack.hits[0].t === 'fire'
      && oldBack.laid === 'fire' && !oldBack.lit && oldBack.holds,
      { old, oldBack });
  },
};
