/** Sovereign in Epoch III (sovereign3.ts, S6 part 2b): the kill he passes up, and what being caught costs. */
export default {
  about: `Epoch III at night. Expect: the first time his blow would kill you, he holds it: his arm stays up, still, his form
breaks for a moment, and he lowers it and walks off, and nothing is counted. That happens once in the epoch. The next time
he catches you it is the usual death, and the town also forgets the latest skill you taught this epoch (here, keeping
records, the one the epoch's goals need), and divergence does not move (only seen technology moves it). The death screen says so; when you wake, the one who
forgot comes to you empty-handed. You can teach it again, and the epoch can still be finished: the years pass and it
ends on the summary.`,
  query: 'epoch=3',
  async run(t) {
    const setup = await t.page((pt) => {
      const G = pt.G;
      G.arrival = null; G.askT = 1e9;
      G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {};
      G.divergence = 50; G.sovereign.rec.marked = true; // Neutral, past the night he only talks (115 has the routes)
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      const nav = G.world.nav;
      // Open ground near the town with nobody about, so that nobody's company loses him.
      const people = () => [...G.npcs.filter((n) => !n.inside && n.rig.root.visible), ...G.villagers.filter((v) => v.rig.root.visible && v.rig.root.parent)];
      const c = G.huts[0]?.pos ?? G.world.firePos;
      let spot = null;
      for (let r = 14; r < 60 && !spot; r += 4) for (let a = 0; a < 6.28 && !spot; a += 0.3) {
        const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
        if (nav.open(x, z) && !people().some((p) => Math.hypot(p.pos.x - x, p.pos.z - z) < 22)) spot = [x, z];
      }
      window.__spot = spot;
      // Two skills taught this epoch, the way every lesson ends (learn): copper first, then records.
      G.met = true; G.wrote = true; G.smelted = true;
      const free = G.npcs.filter((n) => n.role === 'none');
      const smith = free[0], scribe = free[1];
      G.learn(smith, 'smelt');
      G.learn(scribe, 'write');
      G.done.add(`linked:3:${smith.name}:smelt`); G.done.add(`linked:3:${scribe.name}:write`); // both put in through the link: what he can take
      window.__who = [smith.name, scribe.name];
      return { spot, smith: smith.name, scribe: scribe.name, roles: [smith.role, scribe.role], spared: G.done.has('sov3-spared') };
    });
    t.note(setup);
    t.check('a smith and a scribe taught this epoch, open ground at night', !!setup.spot && setup.roles[0] === 'smith' && setup.roles[1] === 'scribe' && !setup.spared, setup);

    /* ------------------------------------------------ townspeople who see him */
    const saw = await t.page(async (pt) => {
      const G = pt.G, C = G.chase3, [x, z] = window.__spot, nav = G.world.nav;
      G.sovereign.seen(3, 7); G.day = 8; pt.setPhase(0.8); pt.teleport(x, z); pt.step(0.5);
      // Someone out at night, 10 m from where he will stand, with nothing between.
      const n = G.npcs.find((o) => o.role === 'none' && !window.__who.includes(o.name)) ?? G.npcs[0];
      let at = null;
      for (let a = 0; a < 6.28 && !at; a += 0.4) {
        const hx = x + Math.sin(a) * 24, hz = z + Math.cos(a) * 24, nx = hx + Math.sin(a + 2) * 10, nz = hz + Math.cos(a + 2) * 10;
        if (nav.open(hx, hz) && nav.open(nx, nz) && nav.clearLine(hx, hz, nx, nz) && Math.hypot(nx - x, nz - z) > 12) at = [hx, hz, nx, nz];
      }
      // Put there out of sight (the watcher rightly flags anyone seen to jump), then shown.
      n.inside = false; n.rig.root.visible = false; n.task = 'wander'; n.errand = null;
      n.pos.set(at[2], n.pos.y, at[3]); n.rig.root.position.copy(n.pos); pt.step(0.1);
      n.rig.root.visible = true;
      const t0 = pt.toasts.length;
      C.start({ x: at[0], z: at[1] });
      if (C.stage && !G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      const p0 = n.pos.clone(), d0 = Math.hypot(n.pos.x - C.pos.x, n.pos.z - C.pos.z);
      pt.step(0.5);
      const looks = n.task === 'errand' && n.errand?.look === C.pos;
      pt.step(2);
      const r = { stage: C.stage, looks, fear: n.errand?.fear ?? 0, back: +(Math.hypot(n.pos.x - C.pos.x, n.pos.z - C.pos.z) - d0).toFixed(2), moved: +n.pos.distanceTo(p0).toFixed(2),
        told: pt.toasts.slice(t0).some((x) => /has seen him too/.test(x.text)) };
      C.end(); pt.step(0.5);
      return r;
    });
    t.note(saw);
    t.check('someone of the town who sees him stops, stares at him and backs away', saw.looks && saw.fear > 0.5 && saw.moved > 1 && saw.told, saw);

    /* ------------------------------------------------ the kill he passes up */
    const spare = await t.page(async (pt) => {
      const G = pt.G, C = G.chase3, [x, z] = window.__spot;
      G.sovereign.seen(3, 1); G.day = 2; pt.setPhase(0.8); pt.teleport(x, z);
      G.hp = 1; // any blow kills (it creeps back up as you breathe, but stays far under one blow)
      const saves0 = JSON.stringify(G.sovereign.save().saves), div0 = G.divergence;
      const ok = C.start();
      if (C.stage && !G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      C.stage = 'hunt'; C.best = Infinity;
      const took = pt.until(() => C.spareT >= 0 || G.dead, 25);
      const at = C.pos.clone();
      pt.step(1.2);
      const held = { wind: +C.wind.toFixed(2), moved: +C.pos.distanceTo(at).toFixed(3), d: +C.pos.distanceTo(G.ppos).toFixed(2) };
      return { him: C.pos.toArray(), ok, took, dead: G.dead, hp: G.hp, held, stage: C.stage, lostBy: C.lostBy, saves0, div0 };
    });
    t.note(spare);
    t.check('the blow that would kill you, he does not bring down: you live', spare.ok && spare.took > 0 && !spare.dead && spare.hp >= 1 && spare.lostBy === 'spared', spare);
    t.check('his arm stays up and he stands still, close enough to have struck', spare.held.wind > 0.4 && spare.held.moved < 0.05 && spare.held.d < 2.3, spare.held);
    await t.shot('spare-arm-up', 'Epoch III, night: his arm up over you, and it stays there', { focus: spare.him, angle: 1.2, dist: 3.6, height: 1.7, aim: 1.4 });

    const after = await t.page((pt, s) => {
      const G = pt.G, C = G.chase3;
      let shifted = false;
      pt.until(() => { shifted ||= G.sovereignForm.shifting; return C.spareT < 0; }, 6);
      const p0 = C.pos.clone(), d0 = C.pos.distanceTo(G.ppos);
      pt.step(3);
      const said = pt.toasts.map((x) => x.text);
      return {
        shifted, wind: C.wind, walked: +C.pos.distanceTo(p0).toFixed(2), away: +(C.pos.distanceTo(G.ppos) - d0).toFixed(2), dead: G.dead,
        held: said.some((x) => /His arm is up, and it stays there/.test(x)), let: said.some((x) => /he let you go/.test(x)),
        same: JSON.stringify(G.sovereign.save().saves) === s.saves0, div: G.divergence - s.div0, once: G.done.has('sov3-spared'),
      };
    }, spare);
    t.note(after);
    t.check('his form breaks for a moment, the arm comes down, and he walks off from you', after.shifted && after.wind === 0 && after.walked > 1 && after.away > 1 && !after.dead, after);
    t.check('you are told what you saw, and nothing is counted as a trick', after.held && after.let && after.same && after.div === 0 && after.once, after);

    /* ------------------------------------------------ caught: death, and a skill forgotten */
    const caught = await t.page(async (pt) => {
      const G = pt.G, C = G.chase3, [x, z] = window.__spot, [smithN, scribeN] = window.__who;
      pt.step(20); C.end();
      G.sovereign.seen(3, 3); G.day = 4; pt.setPhase(0.8); pt.teleport(x, z);
      G.hp = 1;
      const div0 = G.divergence;
      const ok = C.start();
      if (C.stage && !G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      C.stage = 'hunt'; C.best = Infinity;
      const took = pt.until(() => G.dead, 25);
      const smith = G.npcs.find((n) => n.name === smithN), scribe = G.npcs.find((n) => n.name === scribeN);
      const right = { forgot: G.forgot?.n.name ?? null, skill: G.forgot?.skill ?? null, scribe: scribe.role, smith: smith.role, div: G.divergence - div0 };
      pt.step(6);
      const text = document.getElementById('death-text').innerText;
      const t0 = pt.toasts.length;
      document.getElementById('wake').click();
      const woke = pt.until(() => !G.dead, 10);
      pt.step(4);
      const told = pt.toasts.slice(t0).map((x) => x.text).filter((x) => /has forgotten/.test(x));
      return { ok, took, ...right, text: text.slice(-160), woke, told, task: scribe.task, look: scribe.errand ? +scribe.errand.look.distanceTo(G.ppos).toFixed(2) : null, inside: scribe.inside, scribeAt: scribe.pos.toArray(), left: G.forgot };
    });
    t.note(caught);
    t.check('caught: the usual death', caught.ok && caught.took > 0 && caught.woke > 0, caught);
    t.check('the latest skill taught this epoch is forgotten (records), the one before is kept, and divergence does not move', caught.forgot === setup.scribe && caught.skill === 'write' && caught.scribe === 'none' && caught.smith === 'smith' && caught.div === 0, caught);
    t.check('the death screen says who forgot what', caught.text.includes(setup.scribe) && /forgot keeping records/.test(caught.text), caught.text);
    t.check('waking, you are told, and they come to you if they are out', caught.told.length === 1 && caught.left === null && (caught.inside || (caught.task === 'errand' && caught.look < 0.5)), caught);
    if (!caught.inside) await t.shot('forgot', 'Woken: the one who forgot comes to you with empty hands', { focus: caught.scribeAt, angle: 0.8, dist: 5, height: 1.8, aim: 1.2 });

    /* ------------------------------------------------ taught again, and the epoch can still be finished */
    const finish = await t.page((pt) => {
      const G = pt.G, [, scribeN] = window.__who, scribe = G.npcs.find((n) => n.name === scribeN);
      const offered = G.wrote && G.npcs.filter((n) => n.role === 'scribe').length < 2; // the "Teach: keeping records" offer (game.ts)
      G.learn(scribe, 'write');
      const role = scribe.role;
      G.recorded = true; G.feasted = true; G.archive = 12; G.granary = 25; G.food = 70;
      pt.setPhase(0.3); pt.step(2);
      const rest = G.beforeRest();
      G.beginTimeSkip();
      const skip = pt.until(() => G.mode === 'skip', 8);
      const end = pt.until(() => G.mode === 'end', 90);
      return { offered, role, rest, skip, end, mode: G.mode, text: document.getElementById('summary-body')?.innerText.slice(0, 200) ?? '' };
    });
    t.note(finish);
    t.check('the skill can be taught again', finish.offered && finish.role === 'scribe', finish);
    t.check('a caught player can still finish Epoch III: the years pass and it ends on the summary', finish.rest.core === 0 && finish.skip > 0 && finish.end > 0 && finish.mode === 'end' && !/undefined|NaN/.test(finish.text), finish);
  },
};
