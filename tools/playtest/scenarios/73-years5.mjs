/** 430 to 48 BCE, after a run in which everything was done (the siege broken), or as little as the goals allow (behind the walls, or beaten outside them). */
export const years = (name, set, want, shots) => ({
  about: `The years to 48 BCE, ${name}. The smoke, the ship and the shacks go; the ward is rebuilt in stone; the wall comes down and goes up
again; then the empire's road, ships and warehouses, and, only if they were taught for, a library (Teacher) and an aqueduct (the cistern).`,
  query: 'epoch=5',
  async run(t) {
    const before = await t.page((pt, set) => {
      const G = pt.G, c = G.city5; 
      // Once, the pause menu was up all through the skip, and nobody found out what opened it. If it happens again, this says.
      const pause = G.pause.bind(G); G.pause = () => { window.pausedBy = new Error().stack.split('\n').slice(1, 8).join(' < ') + JSON.stringify([G.mode, G.busy, G.skipT]); pause(); };
      if (G.paused) window.pausedBy = 'paused before the scenario began';
      G.met = G.contacted = G.seen = G.feasted = true; G.askT = 1e9; G.day = 9;
      G.npcs.forEach((n) => { if (n.role === 'teacher' || n.role === 'physician') n.role = 'none'; });
      const free = G.npcs.filter((n) => n.role === 'none');
      (set.roles ?? []).forEach((r, i) => { (free[i] ?? G.npcs[i]).role = r; });
      G.divergence = set.path === 'ascendant' ? 100 : 0;
      Object.assign(c, { sea: 2, ship: 4, ward: 1, led: 4, found: 1, shut: 1, vote: 1, broken: 1, ...set.city });
      c.plague.on = true;
      c.plague.dead.push(...(set.dead ?? []));
      if (set.olive) G.done.add('favor:olive');
      pt.setPhase(0.2); pt.step(1);
      const n = { homes: c.homes.length, houses: G.layout.length, people: G.villagers.length };
      G.beginTimeSkip(); pt.until(() => G.mode === 'skip', 5);
      return n;
    }, set);
    const wall = [];
    for (const [at, shot] of [[4, 'early'], [7.8, 'down'], [12.4, 'road'], [14.8, 'water'], [18.4, 'port']]) {
      const s = await t.page((pt, at) => {
        const G = pt.G; pt.until(() => G.skipT >= at, 30);
        return { pausedBy: window.pausedBy, t: +G.skipT.toFixed(1), text: document.getElementById('timeskip').innerText, wall: G.cityWall ? +(G.cityWall.meshes[0].count / G.cityWall.total).toFixed(2) : null, smoke: G.city5.smoke.mesh.visible };
      }, at);
      wall.push(s.wall); t.note(s);
      if (shots.includes(shot)) await t.shot(shot, s.text.replace(/\s+/g, ' '));
    }
    t.check('the wall comes down, and goes up again', wall[1] !== null && wall[1] < 0.5 && wall[4] === 1, wall);
    const end = await t.page((pt) => {
      const G = pt.G, c = G.city5, has = (n) => { let k = 0; G.outdoor.traverse((o) => { if (o.userData.prop === n) k++; }); return k; };
      pt.until(() => G.mode === 'end', 10); pt.step(1);
      return { mode: G.mode, text: document.getElementById('summary-body').innerText, title: document.getElementById('sum-title').innerText, homes: c.homes.length, houses: G.layout.length, people: G.villagers.length,
        fleet: c.fleet.length, paving: c.paving?.count ?? 0, library: has('library'), bays: has('aqueduct'), sheds: has('warehouse'), smoke: c.smoke.mesh.visible };
    });
    t.check('it ends on its own summary, with what you did in it', end.mode === 'end' && /Plague/i.test(end.title) && want.rows.every((r) => end.text.includes(r)) && !/undefined|NaN|hide wrap/.test(end.text), end);
    t.check('the shacks and the smoke are gone, and there are more houses and people', before.homes > 0 && end.homes === 0 && !end.smoke && end.houses > before.houses && end.people > before.people, { before, end });
    t.check('the road is laid and the ships are in', end.paving > 30 && end.fleet === 5 && end.sheds > 0, end);
    t.check('a library only with a Teacher, an aqueduct only with the cistern', (end.library > 0) === want.library && (want.water ? end.bays >= 4 : end.bays === 0), end);
    const at = await t.page((pt) => { const c = pt.G.city5; document.querySelectorAll('#summary, #hud, #timeskip').forEach((e) => { e.style.visibility = 'hidden'; }); return { q: c.quay.toArray(), w: c.wells[1].toArray(), g: c.country.toArray(), f: pt.G.world.firePos.toArray(), huts: pt.G.huts.filter((h) => h.obj.visible).length, l: (() => { let p = null; pt.G.outdoor.traverse((o) => { if (o.userData.prop === 'library') p = [o.position.x, o.position.y, o.position.z, o.rotation.y]; }); return p; })() }; });
    if (at.l) { const d = Math.hypot(at.l[0] - at.f[0], at.l[2] - at.f[2]); t.check('the library does not stand in the town wall', Math.abs(d - 58) > 8, { d }); }
    t.check('no hide tent is left standing', at.huts === 0, at.huts);
    if (shots.includes('city')) await t.shot('city', 'The city in 48 BCE', { focus: 'fire', dist: 84, height: 54, angle: 2.2 });
    if (shots.includes('harbour')) await t.shot('harbour', 'The harbour', { focus: at.q, dist: 40, height: 16, angle: 0.4 });
    if (shots.includes('fountain')) await t.shot('fountain', 'Where the water comes in', { focus: at.w, dist: 30, height: 13, angle: 0.5 });
    if (at.l && shots.includes('gate')) await t.shot('library', 'The library', { focus: at.l.slice(0, 3), dist: 26, height: 10, angle: at.l[3] - (await t.page((pt) => pt.G.yaw)) + 0.3 });
    if (shots.includes('gate')) await t.shot('gate', "The empire's road at the country gate", { focus: at.g, dist: 24, height: 9, angle: 1.4 });
  },
});
export default years('with everything done and the siege broken', { path: 'wanderer', roles: ['physician', 'physician', 'teacher'], city: { cistern: 1, war: 3 }, dead: ['Simon'], olive: true },
  { rows: ['Physicians trained', 'broke the siege', 'cut in stone', 'cistern covered'], library: true, water: true }, ['early', 'down', 'road', 'water', 'port', 'city', 'harbour', 'fountain', 'gate']);
