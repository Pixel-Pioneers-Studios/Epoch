import { readFileSync } from 'node:fs';

/** Really reload the page with `session` and `local` storage set, so that main.ts picks the save up on its own, as it does for a player. */
async function comeBack(t, session, local = {}) {
  await t.page((pt, session, local) => {
    window.__old = true;
    pt.G.skipExitSave = true; // or leaving would write the game being left over what we put there
    for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
    for (const [k, v] of Object.entries(session)) sessionStorage.setItem(k, v);
    location.href = location.pathname + '?playtest';
  }, session, local);
  await t.back();
}

/** The route a save is on: its own Divergence state, or an old save's path (src/divergence.ts). */
const routeOf = (s) => { const d = s.base?.div; if (d) return d.god ? 'god' : d.v > 0 ? 'neutral' : 'none'; return s.path === 'ascendant' ? 'god' : (s.stats?.divergence ?? s.base?.divergence ?? 0) > 0 ? 'neutral' : 'none'; };
/** What a save says, in the terms of the game: the same summary for the file and for the game that loaded it. */
const count = (l) => l.reduce((m, b) => ({ ...m, [b.k]: (m[b.k] ?? 0) + 1 }), {});
const told = (s) => ({
  epoch: s.epoch, land: s.base.place, route: routeOf(s), day: s.day, roles: s.npcs.map((n) => n.role ?? n), granary: s.stats.granary, might: s.stats.might, trust: s.stats.trust,
  archive: s.stats.archive, well: s.stats.well, letters: s.stats.letters, huts: s.huts.length, fields: s.fields.length, sown: s.fields.filter((f) => f.sown).length, pots: s.pots, carts: s.carts,
  inv: s.inv, done: s.done, flags: s.flags, inherited: s.base.roles, town: count(s.base.layout ?? []),
});
const differ = (a, b) => Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).map((k) => `${k}: ${JSON.stringify(a[k])} -> ${JSON.stringify(b[k])}`);

export default {
  about: `Saves made by an older build, one from each epoch (tools/playtest/saves, never to be remade with a newer one), put where the
menu puts a save and picked up by a real page load. The land, the people and their trades, the stores, the fields and the town have to be the
ones in the file, and the game has to go on from there. Then the checkpoint from the start of the epoch, the way back after a death.`,
  async run(t) {
    for (const epoch of [1, 2, 3, 4]) {
      const { snap, start } = JSON.parse(readFileSync(new URL(`../saves/epoch-${epoch}.json`, import.meta.url), 'utf8'));
      await comeBack(t, { 'epoch.pendingLoad': JSON.stringify(snap) });
      // The menu fades out for half a second (of real time) before it loads.
      for (const t1 = Date.now(); (await t.page((pt) => pt.G.mode)) === 'title' && Date.now() - t1 < 15000;) await new Promise((r) => setTimeout(r, 100));
      const got = await t.page((pt) => ({ mode: pt.G.mode, snap: pt.G.snapshot() }));
      const diff = differ(told(snap), told(got.snap));
      t.check(`Epoch ${epoch}: the old save loads as it was`, got.mode === 'play' && snap.epoch === epoch && !diff.length,
        diff.length ? diff : { mode: got.mode, land: got.snap.base.place, people: snap.npcs.length, fields: snap.fields.length });
      const on = await t.page((pt) => {
        const G = pt.G; G.askT = 1e9; pt.step(8);
        return { mode: G.mode, epoch: G.epoch, hp: G.hp, people: G.npcs.length, goals: document.getElementById('objectives').innerText.trim().length };
      });
      t.check(`Epoch ${epoch}: and it plays on`, on.mode === 'play' && on.epoch === epoch && on.hp > 0 && on.people === snap.npcs.length && on.goals > 0, on);
      await t.shot(`epoch-${epoch}`, `The old save from Epoch ${epoch}, loaded`, { focus: 'fire', dist: 45, height: 30, angle: 0.8 });

      if (!start) continue; // Epoch I has no checkpoint: a death there starts the story again
      await comeBack(t, { 'epoch.retry': 'continue' }, { 'epoch.save': JSON.stringify(start) });
      const again = await t.page((pt) => { const s = pt.G.snapshot(); pt.step(3); return { mode: pt.G.mode, epoch: s.epoch, land: s.base.place, route: pt.G.route, inherited: s.base.roles, people: s.npcs.length, town: s.base.layout }; });
      const want = count(start.layout), have = count(again.town ?? []);
      t.check(`Epoch ${epoch}: the old checkpoint starts it again, in the same land and town`,
        again.mode === 'play' && again.epoch === epoch && again.land === start.place && again.route === routeOf({ base: start, path: start.path }) && again.people > 0
        && JSON.stringify(again.inherited) === JSON.stringify(start.roles) && Object.keys(want).every((k) => have[k] >= want[k]),
        { ...again, town: undefined, want, have });
    }
  },
};
