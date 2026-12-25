import { leave, toShip, board, until, aboard, toFog, through } from '../crossing.mjs';

export default {
  about: `The way into Epoch V, by sea. After Epoch IV's summary you are back in the old city with one goal: down through the gap in the wall to the
pier, where a ship with a striped sail waits and the compass says Ship. You walk up a gangway onto the pier and out along it, step aboard, and walk about on deck while she
sails into fog. Expect: in the thick of the fog the new land takes over with the ship, the crew, you and the light exactly as they were (fog-before and fog-after look the
same); then the fog lifts on the harbour, she ties up, the young ones go ashore first, and somebody at the harbour gate speaks to you. Not an invisible wall, a jump or a black frame.`,
  query: 'epoch=4',
  async run(t) {
    const l = await leave(t, { iron: true, path: 'wanderer', dressed: 'hides' });
    t.check('after the summary, the old city with a ship to find', l.mode === 'play' && l.leaving === 'aegean' && l.ship && l.goals.length === 1 && l.compass === 'Ship' && l.held === 1, l);
    const pier = await toShip(t);
    t.check('you walk up onto the pier and out along it, and she can be boarded', pier.on && Math.abs(pier.y + 0.41) < 0.03 && Math.abs(pier.foot + 0.41) < 0.05 && /aboard/i.test(pier.prompt), pier);
    await t.shot('pier', 'On the pier beside the ship, game camera');
    await t.shot('pier-wide', 'The pier, the ship at it, and the traders', { focus: 'player', dist: 24, height: 9, angle: 0.8, aim: 1, fov: 50 });
    const b = await board(t);
    t.check('aboard, and she casts off', b.aboard && b.stage === 'out', b);
    await t.page((pt) => pt.step(6));
    await t.shot('sailing', 'Under way, still clear, game camera');
    await t.shot('sailing-wide', 'Under way from the side: wake, sail, crew', { focus: 'player', dist: 20, height: 5, angle: 1.4, aim: 1.5, fov: 50 });
    // Walk all over her: never off, never through the mast.
    const walk = await t.page((pt) => {
      const G = pt.G, out = [];
      for (const [k, yaw] of [['w', 0], ['d', 0], ['a', 0], ['s', 0], ['d', 0]]) {
        G.yaw = G.crossing.yaw + yaw; G.input.down.add(k);
        for (let i = 0; i < 16; i++) { pt.step(0.1); const q = [G.ppos.x - G.crossing.x, G.ppos.z - G.crossing.z], c = Math.cos(G.crossing.yaw), s = Math.sin(G.crossing.yaw); out.push([q[0] * c - q[1] * s, q[0] * s + q[1] * c, G.ppos.y]); }
        G.input.down.delete(k);
      }
      return { x: Math.max(...out.map((o) => Math.abs(o[0]))), z: [Math.min(...out.map((o) => o[1])), Math.max(...out.map((o) => o[1]))], y: [Math.min(...out.map((o) => o[2])), Math.max(...out.map((o) => o[2]))], mast: Math.min(...out.map((o) => Math.hypot(o[0], o[1] - 0.6))), ills: G.doctor.diagnose().map((i) => i.id) };
    });
    t.check('you can walk the length of her, and stay on deck', walk.x < 1.85 && walk.z[1] - walk.z[0] > 5 && walk.y[0] > -0.6 && walk.y[1] < -0.2 && walk.mast > 0.45 && !walk.ills.length, walk);
    const was = await toFog(t);
    t.check('the next land is built while you sail, and in the fog it comes to early morning', was.stage === 'out' && Math.abs(was.phase - 0.15) < 0.01, was);
    await t.page((pt) => { pt.G.yaw = pt.G.crossing.yaw + 0.25; pt.step(0.3); });
    const before = await t.page(aboard);
    await t.shot('fog-before', 'In the fog, the old land, game camera');
    await t.page((pt) => { const c = pt.G.crossing; for (let i = 0; i < 60; i++) { c.ready(); pt.step(0.02); } });
    await t.shot('bank', 'The bank closing over the deck, game camera');
    t.check('in the fog the new land takes over', await through(t), was);
    // She rises and falls about 0.1 m on the swell in the 2 s between the two reads, so the height is held against the old game's
    // last frame instead: that is the one the new game takes over from.
    const after = await t.page(aboard), last = await t.page(() => window.__old.ppos.y), near = (a, b, d) => Math.abs(a - b) <= d;
    t.check('same place on deck, same look, same light', after.epoch === 5 && after.stage === 'in' && near(after.x, before.x, 0.06) && near(after.z, before.z, 0.06) && near(after.y, last, 0.05) && near(after.yaw, before.yaw, 0.01) && near(after.face, before.face, 0.03) && near(after.phase, before.phase, 0.01) && after.mist === 1 && (await t.page((pt) => pt.G.crossing.bank)) > 0.9 && near(after.speed, before.speed, 0.05), { before, after, last: +last.toFixed(3) });
    await t.page((pt) => pt.step(2.9));
    await t.shot('fog-after', 'In the fog, the new land, the bank gone by (compare with fog-before: only the clothes are new), game camera');
    const kept = await t.page(() => [sessionStorage.getItem('epoch.retry'), Object.keys(sessionStorage)]);
    t.check('once she is across, a reload has nothing left to redo', kept[0] === null, kept);
    await t.page((pt) => { pt.G.yaw = pt.G.crossing.yaw; pt.step(6); });
    await t.shot('lifting', 'The fog lifting off the harbour, game camera');
    await t.page((pt) => pt.step(9));
    await t.shot('harbour', 'The harbour of the White City from the ship, game camera');
    const tied = await t.page((pt) => { const G = pt.G; const s = pt.until(() => G.crossing.stage === 'moored', 60); pt.step(0.5); return { s, stage: G.crossing.stage, met: G.met, talking: G.talking(), ills: G.doctor.diagnose().map((i) => i.id), card: pt.toasts.filter((x) => /Epoch V|fog lifts/.test(x.text)).map((x) => x.text.slice(0, 40)) }; });
    t.check('she ties up, and the epoch has been announced', tied.stage === 'moored' && !tied.met && !tied.talking && !tied.ills.length && tied.card.length === 2, tied);
    await t.page((pt) => { const G = pt.G, j = G.jetty, r = j.spot(j.side * 2.2, 8.4); pt.walkTo([r.x, 0, r.z], { reach: 0.6, max: 6 }); });
    await t.shot('moored', 'Alongside, the young ones going ashore', { focus: 'player', dist: 18, height: 7, angle: 2.4, aim: 1, fov: 50 });
    const ashore = await t.page((pt) => { const p = pt.prompt(); pt.hold('e', 0.9); pt.until(() => !pt.G.crossing.holds, 4); pt.step(0.2); return { p, on: pt.G.jetty.on, y: +pt.G.ppos.y.toFixed(2), goals: pt.G.objectives().map((o) => o.text), compass: pt.G.goal()?.label }; });
    t.check('you step ashore onto the pier', /ashore/i.test(ashore.p) && ashore.on && /harbour gate/.test(ashore.goals[0]) && ashore.compass === 'Harbour gate', ashore);
    const gate = await t.page((pt) => {
      const G = pt.G, j = G.jetty, s = G.siege, go = (p, o = {}) => pt.walkTo([p.x, 0, p.z], { reach: 0.7, max: 25, ...o });
      go(j.spot(0, 1)); go(j.spot(0, -3)); const off = !j.on;
      go({ x: s.breach.x + s.out.x * 4, z: s.breach.z + s.out.z * 4 });
      pt.until(() => G.talking(), 15);
      const k = G.city5.keeper.n;
      return { off, talking: G.talking(), who: k && [k.role, +Math.hypot(k.pos.x - s.breach.x, k.pos.z - s.breach.z).toFixed(1)], line: document.querySelector('#dialogue')?.innerText.slice(0, 160), walkers: G.city5.walkers.length };
    });
    t.check('somebody at the harbour gate speaks to you, about the ship', gate.off && gate.talking && /ship/.test(gate.line ?? ''), gate);
    await t.shot('greeting', 'The greeting at the harbour gate, game camera');
    const seen = await t.page((pt) => {
      const G = pt.G; document.querySelector('#dialogue button')?.click(); pt.step(1); if (G.talking()) G.closeDialogue(); pt.step(1);
      const goals = G.objectives().map((o) => [o.id, o.done]), compass = G.goal()?.label, c = G.city5.country, waiting = G.city5.walkers.map((w) => Math.round(Math.hypot(w.v.pos.x - c.x, w.v.pos.z - c.z)));
      pt.step(22); const early = G.city5.ship;
      const f = G.world.firePos, d = Math.hypot(c.x - f.x, c.z - f.z), w = G.world.nav.path(G.ppos.x, G.ppos.z, c.x - (c.x - f.x) / d * 6, c.z - (c.z - f.z) / d * 6).way;
      for (let i = 0; i < w.length && G.city5.sea === 1; i += 2) { if (G.talking()) G.closeDialogue(); pt.walkTo([w[i], 0, w[i + 1]], { reach: 1.2, max: 20 }); }
      pt.step(2);
      return { met: G.met, goals, compass, waiting, early, sea: G.city5.sea, now: G.city5.walkers.length, ship: !!G.crossing };
    });
    t.check('then the country gate, where the farm people have waited for you to see them', seen.met && seen.compass === 'Country gate' && seen.waiting.length === 6 && seen.early === 0 && seen.sea === 2, seen);
    await t.shot('country-gate', 'The country gate, reached from the harbour, game camera');
    const later = await t.page((pt) => { const G = pt.G; for (let i = 0; i < 8 && (G.crossing || !G.city5.ship); i++) { if (G.talking()) G.closeDialogue(); G.yaw = Math.atan2(G.city5.country.x, G.city5.country.z); pt.step(5); } return { ship: !!G.crossing, plague: G.city5.ship }; });
    t.check('the ship has gone on, and the next one is coming', !later.ship && later.plague > 0, later);
    const build = await t.page(() => window.landBuild);
    t.check('building the new land never holds a frame up for more than 25 ms', build.length === 1 && build[0].worst <= 25, build);
    t.check('the new land was wholly ready before the fog, with no shader left to build', build[0]?.ready === true && build[0]?.late === 0, build[0]);
  },
};
