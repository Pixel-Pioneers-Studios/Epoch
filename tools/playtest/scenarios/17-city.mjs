/** After the raid and the hearth: everyone home, the morning after. */
const after = (pt) => {
  const G = pt.G;
  G.met = G.contacted = G.seen = G.bloomBuilt = G.bloomed = G.armed = G.raided = G.feasted = true;
  G.trust = 70; G.askT = 1e9; G.archive = 10; G.granary = 14; G.food = 60;
  G.npcs.filter((n) => n.role === 'none').slice(0, 4).forEach((n, i) => { n.role = i ? 'soldier' : 'ironsmith'; n.drilled = 'clean'; });
  G.siege.restore();
  pt.setPhase(0.12);
  const b = G.siege.breach, o = G.siege.out;
  pt.teleport(b.x - o.x * 2, b.z - o.z * 2, Math.atan2(o.x, o.z));
};

export default {
  about: `What is left of Epoch IV around the raid: refugees at the breach, the well, the letters, the offer of command.
Expect: six ragged people walking up the lake road, sitting down worn out, one getting up to meet you; townspeople coming
to look; then, let in, walking through the gap and becoming part of the town. A pit with a tripod, then a stone well with
people drawing water. A scribe learning letters, and others after them.`,
  query: 'epoch=4',
  async run(t) {
    await t.page(after);
    const came = await t.page((pt) => pt.until(() => pt.G.refugees === 1, 40));
    t.check('refugees come once the town has caught its breath', came >= 0, came);
    await t.page((pt) => pt.step(9));
    const walk = await t.page((pt) => pt.G.siege.city.refugees[0].pos.toArray());
    await t.film('road', 'Six people on the lake road', { focus: walk, frames: 8, every: 0.3, dist: 8, height: 4, angle: 0.6 });
    await t.shot('road-game', 'The same from the breach: game camera');
    await t.page((pt) => pt.until(() => pt.G.siege.city.refugees.every((r) => !r.path.length), 40));
    await t.page((pt) => { const s = pt.G.siege; pt.teleport(s.breach.x - s.out.x * 16, s.breach.z - s.out.z * 16); pt.step(5); });
    const sit = await t.page((pt) => ({ squat: pt.G.siege.city.refugees.map((r) => +r.squat.toFixed(2)), look: pt.G.npcs.filter((n) => n.task === 'errand').length, at: pt.G.siege.breach.clone().addScaledVector(pt.G.siege.out, 7).toArray() }));
    t.check('they sit down, and the town comes to look', sit.squat.filter((q) => q > 0.8).length >= 4 && sit.look >= 1, sit);
    await t.shot('waiting', 'Waiting outside the breach', { focus: sit.at, dist: 9, height: 6.5, angle: 2.6 });
    const met = await t.page((pt) => {
      const G = pt.G, s = G.siege;
      pt.teleport(s.breach.x - s.out.x * 1, s.breach.z - s.out.z * 1, Math.atan2(s.out.x, s.out.z));
      const t0 = pt.until(() => G.modal, 20);
      return { t0, text: document.getElementById('dialogue')?.innerText.slice(0, 900) };
    });
    t.check('one of them gets up and speaks to you first', met.t0 >= 0 && /burned in one night/.test(met.text), met);
    await t.shot('parley', 'Kerowo speaks: game camera');
    const into = await t.page((pt) => {
      const G = pt.G, n = G.npcs.length, v = G.villagers.length;
      pt.say(1); pt.step(0.5);
      const crossed = [];
      const t0 = pt.until(() => {
        for (const r of G.siege.city.refugees) if (Math.abs(G.siege.dist(r.pos) - 58) < 0.8) crossed.push(r.pos.distanceTo(G.siege.breach));
        return !G.siege.city.refugees.length;
      }, 60);
      return { t0, npcs: G.npcs.length - n, villagers: G.villagers.length - v, names: G.npcs.slice(n).map((o) => o.name), widest: Math.max(...crossed), food: G.food, envy: G.envy };
    });
    t.check('they come in through the gap and join the town', into.t0 >= 0 && into.npcs === 2 && into.villagers === 4 && into.widest < 4, into);

    // The well.
    const well = await t.page((pt) => {
      const G = pt.G, w = G.siege.city.wellPos, f = G.world.firePos;
      Object.assign(G.inv, { digstick: 1, stick: 3, clay: 2 });
      const a = Math.atan2(f.x - w.x, f.z - w.z);
      pt.setPhase(0.15);
      pt.teleport(w.x + Math.sin(a) * 2, w.z + Math.cos(a) * 2, a + Math.PI);
      pt.step(0.3);
      return { p: pt.prompt(), d: Math.hypot(w.x - f.x, w.z - f.z) };
    });
    await t.shot('well-0', 'The green patch: game camera');
    const focus = await t.page((pt) => pt.G.siege.city.wellPos.toArray());
    const dug = await t.page((pt) => { const p = pt.interact(); pt.step(6); return { p, stage: pt.G.well, help: pt.G.npcs.filter((n) => n.task === 'errand').length }; });
    t.check('you can dig, and people come to help', dug.stage === 1 && dug.help >= 1, { ...well, ...dug });
    await t.film('digging', 'Digging, with help', { focus, frames: 8, every: 0.2, dist: 7, height: 3, angle: 0.8 });
    const done = await t.page((pt) => { pt.setPhase(0.15); const a = pt.interact(); pt.step(1); const b = pt.interact(); pt.step(2); return { a, b, stage: pt.G.well, yield: pt.G.harvestYield() }; });
    t.check('the well is finished and the fields drink from it', done.stage === 3 && done.yield === 5, done);
    const drew = await t.page((pt) => pt.until(() => pt.G.npcs.some((n) => n.task === 'errand' && n.act === 'pull' && n.held === 'pot'), 60));
    t.check('people come to draw water', drew >= 0, drew);
    await t.film('drawing', 'Someone drawing water', { focus, frames: 8, every: 0.2, dist: 6, height: 2.2, angle: 0.8 });

    // The letters.
    const signs = await t.page((pt) => {
      const G = pt.G, n = G.npcs.find((o) => o.role === 'scribe');
      if (!n) return null;
      G.inv.clay = 1; G.unshelter(n);
      n.rig.root.visible = false; pt.step(0.02); n.pos.set(G.ppos.x + 1.5, 0, G.ppos.z + 0.8); pt.step(0.02); n.rig.root.visible = true;
      G.startLesson(n, 'signs'); pt.step(0.5);
      const p = pt.interact();
      pt.until(() => G.lesson?.stage === 'practice', 10);
      const coach = document.getElementById('coach')?.innerText;
      for (let i = 0; i < 2400 && G.lesson; i++) {
        const L = G.lesson;
        if (L.stage === 'practice' && Math.abs(G.marker(L) - L.zone) < G.zoneWidth(L) * 0.3) pt.press('e'); else pt.step(1 / 60);
      }
      const one = G.letters, role = n.role;
      pt.setPhase(0.1);
      pt.until(() => G.letters >= 2, 60);
      return { p, coach, one, role, now: G.letters };
    });
    t.check('the scribe learns the letters, stays a scribe, and passes them on', signs && signs.one === 1 && signs.role === 'scribe' && signs.now >= 2, signs);
    const sc = await t.page((pt) => { pt.step(2.5); return 'npc:' + pt.G.npcs.find((n) => n.role === 'scribe').name; });
    await t.film('letters', 'The scribe teaching someone to write', { focus: sc, frames: 8, every: 0.25, dist: 4.5, height: 1.8, angle: 0.9 });

    // Save, reload, look again.
    const saved = await t.page((pt) => { const G = pt.G; G.closeDialogue(); pt.step(1); const s = G.snapshot(); return { block: G.saveBlock(), stats: s.stats, npcs: s.npcs.length }; });
    t.check('all of it is in the save', !saved.block && saved.stats.refugees === 2 && saved.stats.well === 3 && saved.stats.letters >= 2 && saved.npcs === 13, saved);
    const loaded = await t.page((pt) => {
      // A save is only ever laid over a fresh game; here it is enough that the parts that rebuild things do not throw.
      const G = pt.G, n = G.npcs.length;
      G.siege.city.admitted();
      return { added: G.npcs.length - n, names: G.npcs.slice(n).map((o) => o.name) };
    });
    t.check('loading makes the two who were let in', loaded.added === 2 && loaded.names[0] === 'Kerowo', loaded);

    // Command, on another day: before a raid, with a name for fighting.
    const cmd = await t.page((pt) => {
      const G = pt.G, s = G.siege;
      G.raided = false; G.might = 55; G.closeDialogue();
      pt.setPhase(0.2); pt.teleport(s.breach.x - s.out.x * 9, s.breach.z - s.out.z * 9);
      s.soldiers().forEach((n, i) => { G.unshelter(n); n.errand = null; n.pos.copy(s.breach).addScaledVector(s.out, -4).addScaledVector(s.along, i * 1.5 - 1.5); }); // on guard already
      const t0 = pt.until(() => G.dialogueNpc?.role === 'soldier', 60);
      const text = document.getElementById('dialogue')?.innerText ?? '';
      const opts = [...document.querySelectorAll('#dialogue button')].map((b) => b.innerText);
      const k = opts.findIndex((o) => /command/i.test(o));
      pt.say(k + 1); pt.step(0.3);
      const c = G.command; G.closeDialogue();
      s.begin(); pt.step(7);
      const c0 = s.soldiers().map((n) => +(n.pos.clone().sub(s.breach).dot(s.out)).toFixed(1));
      pt.press('2'); pt.step(4);
      const c1 = s.soldiers().map((n) => +(n.pos.clone().sub(s.breach).dot(s.out)).toFixed(1));
      return { who: s.soldiers().map((n) => `${n.name}:${n.task}`), t0, c, c0, c1, order: s.order, goal: document.getElementById('objectives').innerText };
    });
    t.check('the guard asks you to lead it', cmd.t0 >= 0 && cmd.c === 1, cmd);
    t.check('the line obeys: 2 sends it forward', cmd.order === 'advance' && Math.min(...cmd.c1) > Math.max(...cmd.c0) - 0.5 && Math.max(...cmd.c1) > 3, cmd);
    await t.page((pt) => { const s = pt.G.siege; pt.teleport(s.breach.x - s.out.x * 3, s.breach.z - s.out.z * 3, Math.atan2(s.out.x, s.out.z)); pt.press('4'); pt.step(3); });
    await t.shot('form', 'The line formed up on you: game camera');
    const form = await t.page((pt) => ({ d: pt.G.siege.soldiers().map((n) => `${n.task}:${n.pos.distanceTo(pt.G.ppos).toFixed(1)}`), order: pt.G.siege.order }));
    t.check('4 brings them to your side', form.order === 'me' && form.d.filter((x) => x.startsWith('battle') && +x.split(':')[1] < 5).length >= 2, form);
  },
};
