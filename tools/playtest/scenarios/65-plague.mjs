/** Really reload the page with a save in `session` storage, the way main.ts picks it up for a player. */
export async function comeBack(t, snap) {
  await t.page((pt, snap) => {
    window.__old = true;
    pt.G.skipExitSave = true;
    sessionStorage.setItem('epoch.pendingLoad', snap);
    location.href = location.pathname + '?playtest';
  }, JSON.stringify(snap));
  await t.back((pt) => pt.G.mode !== 'title');
}
export const told = (pt) => {
  const G = pt.G, c = G.city5, p = c.plague, S = G.snapshot();
  return { snap: S, city: JSON.stringify(S.city5), names: G.npcs.map((n) => n.name).join(), folk: G.villagers.length, ill: G.npcs.filter((n) => n.task === 'ill').length, down: p.down().length, goal: G.objectives().find((o) => !o.done)?.id };
};
export const same = (a, b) => ['names', 'folk', 'ill', 'down', 'goal'].every((k) => a[k] === b[k]) && a.snap.city5.n.ship === b.snap.city5.n.ship;
export const diff = (a, b) => Object.fromEntries(['names', 'folk', 'ill', 'down', 'goal'].map((k) => [k, [a[k], b[k]]]));

export default {
  about: `Epoch V, the sickness and what you do about it. A ship comes in, a sailor goes down on the quay, and the next people are sick.
Teach a Physician, build the ward, lead the sick to it, find and close the fouled well, line the cistern. Expect: sick people sitting against walls
or lying in the beds, not standing about; each goal leads to the next; a reload in every stage puts the same people back in the same state.`,
  query: 'epoch=5',
  async run(t) {
    const reload = async (what) => {
      const a = await t.page(told);
      await comeBack(t, a.snap);
      const b = await t.page((pt) => { pt.G.askT = 1e9; return null; }).then(() => t.page(told));
      t.check(`reload: ${what}`, same(a, b), diff(a, b));
    };
    const ship = await t.page((pt) => {
      const G = pt.G, c = G.city5; G.askT = 1e9; G.met = G.contacted = true; G.trust = 60;
      for (const n of G.npcs) n.talked = true;
      const came = pt.until(() => c.ship === 2, 60);
      pt.teleport(c.quay.x - c.seaward.x * 5, c.quay.z - c.seaward.z * 5); pt.step(11);
      return { came, goal: G.objectives().find((o) => !o.done)?.id, lying: +c.sailor.rig.root.rotation.x.toFixed(2) };
    });
    t.check('a ship comes in, and a man goes down on the quay', ship.came > 0 && ship.goal === 'quay' && ship.lying < -1.3, ship);
    await t.shot('quay', 'The sailor down on the quay, the ship alongside', { focus: 'player', dist: 11, height: 4, angle: 2.4 });
    await reload('a man down on the quay');
    const kneel = await t.page((pt) => {
      const G = pt.G, c = G.city5; pt.step(1); pt.walkTo([c.quay.x, 0, c.quay.z], { reach: 1.2, max: 12 });
      const what = pt.interact(); const out = pt.until(() => c.ship === 4, 60); const ill = pt.until(() => c.plague.sick().length >= 3, 40);
      return { what, ship: c.ship, out, ill, down: c.plague.down().length, goal: G.objectives().find((o) => !o.done)?.id };
    });
    t.check('you go to him, and then it is loose in the city', /sailor/.test(kneel.what) && kneel.out > 0 && kneel.ill >= 0 && kneel.goal === 'physician', kneel);
    await reload('the first people sick');
    const teach = await t.page((pt) => {
      const G = pt.G, c = G.city5, n = G.npcs.find((o) => o.task === 'wander' && G.spare(o) && !o.inside);
      Object.assign(G.inv, { stick: 2, clay: 1 });
      pt.teleport(n.pos.x + 1.5, n.pos.z); G.openNpc(n); pt.step(0.3);
      const i = G.ui.dialogueOpts.findIndex((o) => /Teach: nursing/.test(o.label)), off = G.ui.dialogueOpts[i]?.disabled;
      if (i >= 0) G.ui.dialogueOpts[i].fn();
      const demo = pt.prompt(); if (G.lesson) pt.interact();
      const L = G.lesson;
      pt.until(() => !G.lesson || G.lesson.stage === 'practice', 12);
      for (let k = 0; k < 2400 && G.lesson; k++) { const l = G.lesson; if (l.stage === 'practice' && Math.abs(G.marker(l) - l.zone) < 0.03) pt.press('e'); else pt.step(0.017); }
      return { i, off, demo, role: n.role, had: !!L, goal: G.objectives().find((o) => !o.done)?.id };
    });
    t.check('somebody can be taught to be a Physician', teach.role === 'physician' && teach.goal === 'ward', teach);
    await reload('a Physician taught');
    const ward = await t.page((pt) => {
      const G = pt.G, c = G.city5, p = c.plague;
      Object.assign(G.inv, { stick: 4, grass: 2 });
      pt.teleport(32, -30); pt.step(0.3);
      const what = pt.interact(), led = [];
      for (let k = 0; k < 3; k++) {
        if (!pt.until(() => p.sick().some((o) => p.of(o).bed < 0), 40) < 0) break;
        const s = p.sick().find((o) => p.of(o).bed < 0); if (!s) break;
        pt.teleport(s.pos.x + 0.9, s.pos.z + 0.6, Math.atan2(-0.9, -0.6)); pt.step(0.3);
        led.push(pt.interact());
      }
      const inBed = pt.until(() => p.people().some((o) => p.of(o).bed >= 0 && (o.lie ?? 0) > 0.95), 90);
      return { what, led, inBed, ward: c.ward, n: c.led, beds: p.people().filter((o) => p.of(o).bed >= 0).length, goal: G.objectives().find((o) => !o.done)?.id };
    });
    t.check('the ward is built, and the sick are led to it and lie down', ward.ward === 1 && ward.n >= 1 && ward.inBed >= 0 && ward.goal === 'well', ward);
    await t.shot('ward', 'The fever ward with people in the beds', { focus: [32, 1, -34], dist: 13, height: 6, angle: 0.7 });
    await reload('people in the ward');
    const water = await t.page((pt) => {
      const G = pt.G, c = G.city5, did = [];
      const at = (w) => { pt.teleport(w.x + 1.9, w.z + 0.6, Math.atan2(-1.9, -0.6)); pt.step(0.3); const s = pt.interact(); did.push(s); pt.step(0.3); };
      at(c.wells[1]); const none = c.found; at(c.wells[c.bad]); const found = c.found; at(c.wells[c.bad]);
      Object.assign(G.inv, { stick: 3, clay: 2 }); at(c.wells[1]);
      return { did, none, found, shut: c.shut, cistern: c.cistern, left: G.objectives().filter((o) => !o.done).map((o) => o.id) };
    });
    t.check('the fouled well is found and closed, and the cistern lined', !water.none && water.found === 1 && water.shut === 1 && water.cistern === 1, water);
    await reload('clean water');
  },
};
