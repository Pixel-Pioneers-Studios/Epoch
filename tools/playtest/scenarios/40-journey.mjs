/** Where a spot in a pass is (the same sums as noise.ts: passWind, passPoint, PASS). */
const OUT = -150, IN = -150 + 255 * (540 / 336), L = 110, MID = 55;
const wind = (s) => 7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1);
const at = (way, s) => [wind(s), (way === 'out' ? OUT : IN) - s];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
  about: `The whole road, on foot: the valley, then the hills, then the rivers, then the coast, each reached by finishing the epoch before.
Expect: after the summary you are back in the old land with one goal, to follow the young ones north through the crack in the
mountains, and the compass points there. In the canyon the next land is built as you walk (no map, nothing goes black). At the bend
halfway the new land takes over with you at the same step: the pictures just before and just after must look the same, apart
from the new epoch's title coming up. Then the canyon opens out, somebody is waiting by the road, and what you taught and were
given has come with you.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = G.everLit = G.fireLit = true;
      ['firekeeper', 'hunter', 'hideworker'].forEach((r, i) => { G.npcs[i].role = r; });
      G.edge = 1; G.setDressed('hides');
      pt.step(1);
    });
    const names = { 2: 'hills', 3: 'rivers', 4: 'coast' };
    for (const e of [2, 3, 4]) {
      const before = await t.page((pt) => {
        // As a player sees it: the ending is acted out, then the summary comes up over it, and only then can you go on.
        const G = pt.G; G.foes.clear(); G.endEpoch(); pt.until(() => G.finale?.shown, 40); pt.step(1);
        return { mode: G.mode, taught: G.npcs.filter((n) => n.role).map((n) => n.role), edge: G.edge, trust: Math.round(G.trust) };
      });
      await t.shot(`summary-${e}`, `The end of epoch ${e - 1}: the summary over its acted-out ending`);
      const leave = await t.page((pt) => {
        window.__old = pt.G; window.landState = '';
        pt.G.nextEpoch(); pt.step(1.5);
        const G = pt.G;
        return { mode: G.mode, leaving: G.leaving, goals: G.objectives().map((o) => o.text), compass: G.goal()?.label };
      });
      t.check(`after the summary, back in the old land with the way on to find (${names[e]})`, leave.mode === 'play' && !!leave.leaving && leave.goals.length === 1 && leave.compass === 'Pass', leave);
      t.check(`leaving, the spear is in hand (${names[e]})`, await t.page((pt) => pt.G.player.hand.children.length) === 1);
      await t.shot(`leave-${e}`, 'Told to follow them, game camera');
      // Close to the mouth (the walk there is ordinary walking), then in on foot.
      await t.page((pt, p) => { pt.teleport(p[0], p[1], Math.PI); pt.step(0.5); }, at('out', -18));
      for (const s of [0, 12, 24, 36, 48]) await t.page((pt, p) => { pt.walkTo([p[0], 0, p[1]], { reach: 1.2, max: 20 }); }, at('out', s));
      // Let the next land finish (it is built between frames, which only come when the page is left alone).
      const t0 = Date.now();
      while ((await t.page(() => window.landState)) !== 'built' && Date.now() - t0 < 20000) await sleep(100);
      await t.page((pt, p) => { pt.walkTo([p[0], 0, p[1]], { reach: 0.4, max: 10 }); }, at('out', MID - 0.6));
      const was = await t.page((pt) => ({ land: pt.G.world.place?.id ?? null, epoch: pt.G.epoch, x: pt.G.ppos.x, z: pt.G.ppos.z, yaw: pt.G.yaw, phase: pt.G.phase, held: pt.G.player.hand.children.length, inv: pt.G.inv.spear, armed: pt.G.armed }));
      t.check(`in the canyon, the spear for the road is in your hand (${names[e]})`, was.held === 1, was);
      await t.shot(`bend-before-${e}`, 'Just short of the bend, the old land, game camera');
      // One step on, past the bend, facing the way you were: the new land takes over.
      await t.page((pt) => { const G = pt.G; G.input.down.add('w'); pt.until(() => (G.inWayOn()?.s ?? 0) >= 55.05, 3); G.input.down.delete('w'); pt.step(0.05); });
      const t1 = Date.now();
      while (!(await t.page(() => window.landState === 'switched' && window.playtest.G !== window.__old)) && Date.now() - t1 < 20000) await sleep(100);
      // What the old land's game had at the moment it was put away (it is still there to read).
      // (Worked out from where it stood: its land is no longer the one loaded, and the last land has no way on of its own.)
      const old = await t.page(() => { const G = window.__old, s = -150 - G.ppos.z, lat = G.ppos.x - (7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1)); return { s: +s.toFixed(2), lat: +lat.toFixed(2), yaw: G.yaw, phase: G.phase }; });
      const now = await t.page((pt) => {
        const G = pt.G, p = G.inWayIn();
        return { epoch: G.epoch, mode: G.mode, s: p ? +p.s.toFixed(2) : null, lat: p ? +p.lat.toFixed(2) : null, yaw: G.yaw, phase: G.phase, leaving: G.leaving };
      });
      t.check(`over the bend, the new land, same step, same look, same light (${names[e]})`,
        now.epoch === e && now.mode === 'play' && !now.leaving && now.s !== null && Math.abs(now.s - old.s) < 0.3 && Math.abs(now.lat - old.lat) < 0.05 && Math.abs(now.yaw - old.yaw) < 0.01 && Math.abs(now.phase - old.phase) < 0.01, { was, old, now });
      await t.shot(`bend-after-${e}`, 'Just past the bend, the new land (compare with bend-before), game camera');
      const prints = await t.page((pt) => ({ slow: window.landPrint, fresh: pt.worldPrint(true) }));
      t.check(`built a little at a time, it is the same land as built all at once (${names[e]})`, JSON.stringify(prints.slow) === JSON.stringify(prints.fresh), prints);
      // Out of the way in.
      for (const s of [70, 85, 100]) await t.page((pt, p) => { pt.walkTo([p[0], 0, p[1]], { reach: 1.2, max: 20 }); }, at('in', s));
      await t.page((pt, p) => { for (let i = 0; i < 100 && (pt.G.inWayIn()?.s ?? 110) < 108; i++) pt.walkTo([p[0], 0, p[1]], { reach: 1.2, max: 0.2 }); window.__outAt = pt.t; }, at('in', L + 12));
      await t.page((pt, p) => { pt.walkTo([p[0], 0, p[1]], { reach: 1.2, max: 20 }); }, at('in', L + 12));
      await t.shot(`out-of-the-pass-${e}`, 'The canyon opens out onto the new land, game camera');
      // The epoch's title card waits for the canyon to open out (in the canyon the years are still counting down), and is shown.
      const card = await t.page((pt, e) => {
        const title = ['', '', 'Epoch II —', 'Epoch III —', 'Epoch IV —'][e], seen = [];
        const inside = pt.toasts.filter((x) => x.text.startsWith(title) && x.t < window.__outAt - 0.5).length;
        for (let i = 0; i < 60 && !seen.length; i++) { pt.step(0.5); document.querySelectorAll('#toasts .big').forEach((el) => { if (el.innerText.startsWith(title)) seen.push(+pt.t.toFixed(1)); }); }
        return { inside, seen, queued: pt.toasts.filter((x) => x.t > window.__outAt - 30).map((x) => `${x.t}: ${x.text.slice(0, 40)}`) };
      }, e);
      t.check(`the epoch's title card comes up out of the canyon, not in it (${names[e]})`, card.inside === 0 && card.seen.length > 0, card);
      // Behind you the way in comes down: rock across it, and no way back. The save doctor never thought you were lost.
      const back = await t.page((pt) => { pt.step(8); const G = pt.G; return { shut: G.world.passShut('in'), ills: G.doctor.diagnose().map((i) => i.id), told: pt.toasts.some((x) => /no going back/.test(x.text)) }; });
      t.check(`the canyon comes down behind you (${names[e]})`, back.shut !== null && back.told, back);
      t.check(`the save doctor never comes on the road (${names[e]})`, !back.ills.length, back);
      await t.shot(`shut-behind-${e}`, 'Looking back at the way in after the rockfall', { focus: [at('in', L - 16)[0], 6, at('in', L - 16)[1]], dist: 40, height: 14, angle: Math.PI, aim: 3, fov: 55 });
      const s = await t.page((pt) => {
        const G = pt.G, f = G.world.firePos;
        return { epoch: G.epoch, mode: G.mode, paused: G.paused, far: Math.round(Math.hypot(G.ppos.x - f.x, G.ppos.z - f.z)), spear: G.inv.spear, salve: G.inv.salve, edge: G.edge, dressed: G.dressed, band: G.foes.bands.map((b) => `${b.id}:${b.foes.length}`), roles: G.inherited };
      });
      t.check(`in epoch ${e}, outside the town, equipped`, s.epoch === e && s.mode === 'play' && !s.paused && s.far > 25 && s.spear >= 1 && s.salve >= 1 && s.edge === before.edge, { ...s, before });
      const ambush = await t.page((pt) => {
        const G = pt.G, f = G.world.firePos, w = G.world.nav.path(G.ppos.x, G.ppos.z, f.x, f.z).way;
        G.hp = 100; let met = false;
        for (let i = 0; i < w.length && !met; i += 2) { pt.walkTo([w[i], 0, w[i + 1]], { reach: 1.2, max: 25 }); met = pt.toasts.some((x) => /waiting for somebody/.test(x.text)); }
        const b = G.foes.live()[0]; if (b) { G.yaw = Math.atan2(b.pos.x - G.ppos.x, b.pos.z - G.ppos.z); pt.step(1.2); }
        return { met, bands: G.foes.bands.map((b) => [b.id, b.awake, Math.round(b.home.x), Math.round(b.home.z)]), hp: Math.round(G.hp), at: [Math.round(G.ppos.x), Math.round(G.ppos.z)] };
      });
      t.check('somebody was waiting by the road', ambush.met, ambush);
      await t.shot(`ambush-${e}`, 'Who was waiting, game camera');
      await t.page((pt) => { pt.G.foes.clear(); pt.G.hp = 100; pt.G.dead = false; pt.step(7); });
      t.note(await t.page((pt) => pt.toasts.slice(-3).map((x) => x.text)));
    }
    const build = await t.page(() => window.landBuild);
    t.note({ build });
    t.check('building the next land never holds a frame up for more than 25 ms', build.length === 3 && build.every((b) => b.worst <= 25), build);
    // main.ts moveOn builds the shaders of a land with other lights ahead (Game.lightsFor): it must have guessed them right.
    // main.ts moveOn also draws a land with other lights (the coast) once out of sight on the walk (Game.drawAhead).
    t.check('the coast is drawn once out of sight before the bend', build[2]?.drawn > 0, build.map((b) => b.drawn));
    t.check('each land has the lights its shaders were built for ahead', build.every((b) => b.lights === true), build.map((b) => b.lights));
  },
};
