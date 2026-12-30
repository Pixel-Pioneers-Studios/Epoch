/** Sovereign in Epoch II (sovereign2.ts): sabotage of what you protect least, never the same twice running, never in a lesson. */
export default {
  about: `Epoch II. A rack of meat drying near the fire. Expect: while you are teaching, nothing happens. Then, while you keep
by the fire and nobody stands at the rack, he cuts the rack's pole through with one flat cut and drags the meat off, a strip
every few paces, to a heap. Someone of the village finds it, crouches by it and says what they saw; walking up to the rack
tells you what is wrong, and following the strips leads to the heap. Gather it, hang it again: the rack stands as it was.
Two days on, though you are by the fire again and the rack is again the least guarded, he goes after the fire instead, never
the same thing twice running: the fire is out, the ash raked in straight grooves, a furrow of ash with prints beside it runs
out to the brands laid in a row. Nobody will light a new fire there; carry the brands back and it lives again. His record
shows both hit and both put right.`,
  query: 'epoch=2',
  async run(t) {
    const setup = await t.page((pt) => {
      const G = pt.G;
      G.arrival = null; G.askT = 1e9; G.hp = 1e6; G.food = 80;
      G.fireLit = G.fireBuilt = G.everLit = true; G.fuel = 100;
      G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {}; // the raids have their own scenarios
      G.divergence = 50; G.sovereign.rec.marked = true; // Neutral, past the night he only talks (115 has the routes)
      for (const k of ['spear', 'hide', 'pottery', 'sow', 'grind']) G.done.add(`div:link:2:${k}`); G.done.add('tech:fire:2'); // all given through technology
      G.sovereign.seen(2, G.day);
      pt.setPhase(0.15);
      pt.step(2);
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      const S = G.signs2, rack = S.rackAt();
      // The spear trestle, the water hole and the grain basket have their own scenario (91): kept guarded here, so this
      // one sees only the rack and the fire.
      S.near.spear = S.near.water = S.near.stores = 1e5;
      return { epoch: G.epoch, day: G.day, next: S.nextDay(), rack: rack?.toArray(), fire: G.world.firePos.toArray(), d: rack && Math.round(rack.distanceTo(G.world.firePos)) };
    });
    t.note(setup);
    t.check('Epoch II has a rack of drying meat near the fire', setup.epoch === 2 && !!setup.rack && setup.d >= 8 && setup.d <= 15, setup);
    await t.shot('rack', 'The rack of drying meat in the village, before', { focus: setup.rack, dist: 4.5, height: 2.2, angle: 0.5, aim: 1.2 });

    /* ------------------------------------------------ not during a lesson */
    const lesson = await t.page((pt) => {
      const G = pt.G, S = G.signs2, f = G.world.firePos;
      G.sovereign.seen(2, G.day); G.day = S.nextDay();
      pt.teleport(f.x + 2, f.z + 2);
      const n = G.npcs.find((n) => !n.inside);
      G.startLesson(n, G.npcs.length ? 'sow' : 'fire');
      const during = [];
      for (let i = 0; i < 30; i++) { if (!G.lesson) G.startLesson(n, 'sow'); pt.step(0.5); during.push(S.blocked()); }
      const hits = G.sovereign.rec.hits.length;
      G.cancelLesson?.(); G.lesson = null;
      return { hits, blocked: [...new Set(during)], choose: S.choose(), guard: { fire: Math.round(S.guard('fire')), meat: Math.round(S.guard('meat')) } };
    });
    t.note(lesson);
    t.check('while you are teaching, he does nothing', lesson.hits === 0 && lesson.blocked.includes('lesson'), lesson);

    /* ------------------------------------------------ the meat */
    const meat = await t.page((pt) => {
      const G = pt.G, S = G.signs2, f = G.world.firePos, rack = S.rackAt(), t = {};
      // By the fire, facing away from the rack: the rack is the least guarded, and nobody is looking at it.
      const away = Math.atan2(f.x - rack.x, f.z - rack.z);
      const k = 5 / Math.hypot(f.x - rack.x, f.z - rack.z);
      pt.teleport(f.x + (f.x - rack.x) * k, f.z + (f.z - rack.z) * k, away);
      const t0 = pt.t, why = new Set();
      for (let i = 0; i < 240 && !G.sovereign.rec.hits.length; i++) {
        pt.step(0.5);
        why.add(`${S.blocked() ?? '-'}/${S.choose()}/${S.unwatched('meat')}/${G.phase.toFixed(2)}/${G.npcs.filter((n) => !n.inside && n.pos.distanceTo(rack) < 6).length}`);
      }
      t.why = [...why].slice(-6);
      const hit = G.sovereign.rec.hits.at(-1);
      const strips = S.out?.obj.children.filter((c) => c.name === 'strip').length ?? 0;
      const cut = S.rack?.mesh.userData.prop;
      // Strips the same distance apart: the tell.
      const ss = S.out?.obj.children.filter((c) => c.name === 'strip').map((c) => c.position) ?? [];
      const gaps = ss.slice(1, 4).map((p, i) => +Math.hypot(p.x - ss[i].x, p.z - ss[i].z).toFixed(2));
      return { why: t.why, took: +(pt.t - t0).toFixed(1), hit, strips, cut, gaps, end: S.out?.end.toArray(), tell: S.out?.tell.toArray(), day: G.day };
    });
    t.note(meat);
    t.check('with you at the fire and nobody at the rack, he spoils the meat', meat.hit?.t === 'meat' && meat.hit.epoch === 2 && !meat.hit.fixed, meat);
    t.check('the pole is cut through and the meat dragged off a strip at a time', meat.cut === 'meatrack_cut' && meat.strips >= 8 && meat.gaps.every((g) => Math.abs(g - meat.gaps[0]) < 0.05), meat);

    const metold = await t.page((pt) => {
      const G = pt.G, S = G.signs2, n0 = pt.toasts.length;
      pt.until(() => G.done.has('sov2:told:meat'), 90);
      let said = null;
      for (let i = 0; i < 40 && !said; i++) {
        pt.step(0.5);
        said = pt.toasts.slice(n0).map((x) => x.text).find((x) => /cut|pole|rack|meat/i.test(x) && /"/.test(x))
          ?? (G.talking() ? document.querySelector('#dialogue')?.textContent : null) ?? G.npcs.find((n) => n.task === 'approach')?.ask ?? null;
      }
      const lookers = G.npcs.filter((n) => n.task === 'errand' && n.errand?.look === S.out?.tell).length;
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      return { told: G.done.has('sov2:told:meat'), said, lookers };
    });
    t.note(metold);
    t.check('somebody of the village finds the cut rack and says what they saw', metold.told && /cut|pole|clean|flint|water/i.test(metold.said ?? ''), metold);
    await t.shot('rack-cut', 'The rack after: posts standing empty, the pole in two on the ground with a flat pale cut, strips off over the grass', { focus: meat.tell, dist: 4, height: 2.4, angle: 0.9, aim: 0.3 });

    const mfix = await t.page((pt, meat) => {
      const G = pt.G, S = G.signs2;
      const go = (p, reach, max = 40) => {
        let r = -1;
        for (let i = 0; i < 6 && r < 0; i++) {
          for (let j = 0; j < 5 && G.talking(); j++) { pt.say('escape'); pt.step(0.4); }
          pt.leave();
          if (i) {
            const dx = p[0] - G.ppos.x, dz = p[2] - G.ppos.z, l = Math.hypot(dx, dz) || 1, s = i % 2 ? 2.2 : -2.2;
            pt.walkTo([G.ppos.x - dz / l * s - dx / l, 0, G.ppos.z + dx / l * s - dz / l], { reach: 0.6, max: 5, blocked: true });
          }
          r = pt.walkTo(p, { reach, max, blocked: true });
        }
        for (let j = 0; j < 5 && G.talking(); j++) { pt.say('escape'); pt.step(0.4); }
        return r;
      };
      const n0 = pt.toasts.length;
      go(meat.tell, 3);
      const seen = G.done.has('sov2:seen:meat');
      const wEnd = go(meat.end, 1.6); const dEnd = +Math.hypot(meat.end[0] - G.ppos.x, meat.end[2] - G.ppos.z).toFixed(1);
      pt.step(0.3);
      const end = G.done.has('sov2:end:meat');
      const p1 = pt.prompt(), a = pt.interact();
      const carrying = S.carrying, held = G.player.held?.name ?? null;
      go(meat.tell, 1.9);
      const p2 = pt.prompt(), b = pt.interact();
      pt.step(1);
      return { wEnd, dEnd, seen, end, p1, a, carrying, p2, b, rack: S.rack?.mesh.userData.prop, open: S.open(), hit: G.sovereign.rec.hits.at(-1), out: !!S.out };
    }, meat);
    t.note(mfix);
    t.check('walking up to the rack you see what is wrong, and the strips lead to the heap', mfix.seen && mfix.end, mfix);
    t.check('you gather the meat, carry it back, and the rack stands as it was', /Gather up the meat/.test(mfix.a) && mfix.carrying === 'meat' && /Lash the pole/.test(mfix.b) && mfix.rack === 'meatrack' && !mfix.open && mfix.hit.fixed && !mfix.out, mfix);

    /* ------------------------------------------------ the fire, never the same twice */
    const fire = await t.page((pt) => {
      const G = pt.G, S = G.signs2, f = G.world.firePos, rack = S.rackAt();
      pt.leave();
      G.fireLit = true; G.fuel = 100;
      pt.setPhase(0.99); pt.step(0.5);
      G.sovereign.seen(2, G.day); G.day = S.nextDay();
      pt.setPhase(0.12);
      // You go to the rack and stand guard by it, facing away from the fire. The meat is now the better guarded; leave it.
      // Then go back to stand where you stood before: the rack again the least guarded, but he took the meat last.
      pt.teleport(f.x + (f.x - rack.x) * 0.15, f.z + (f.z - rack.z) * 0.15, Math.atan2(f.x - rack.x, f.z - rack.z));
      pt.step(1);
      const choiceNearFire = { pick: S.choose(), guard: { fire: Math.round(S.guard('fire')), meat: Math.round(S.guard('meat')) } };
      // While you stand by the fire, he leaves it alone.
      const why = new Set(), byDay = G.sovereign.rec.hits.length;
      pt.step(20);
      const dayHits = G.sovereign.rec.hits.length - byDay;
      // Out of sight of the fire now, far side of the rack, so nothing watches it.
      const out = rack.clone().sub(f).setY(0).setLength(26).add(rack);
      pt.teleport(out.x, out.z, Math.atan2(out.x - f.x, out.z - f.z));
      // A working day: the village goes out to the fields (this jump-start village has no jobs, so it idles at the fire).
      const m = G.world.meadow;
      for (const n of G.npcs) if (!n.inside) { n.task = 'errand'; n.target = null; n.errand = { to: new pt.THREE.Vector3(m.x + (Math.random() - 0.5) * 8, 0, m.z + (Math.random() - 0.5) * 8), look: m.clone(), t: 40 }; }
      const t0 = pt.t;
      for (let i = 0; i < 300 && G.sovereign.rec.hits.length < 2; i++) {
        pt.step(0.5);
        why.add(`${S.blocked() ?? '-'}/${S.choose()}/${S.unwatched('fire')}/${G.phase.toFixed(2)}/${G.npcs.filter((n) => !n.inside && n.pos.distanceTo(f) < 4.5).map((n) => n.task).join('+')}`);
      }
      const hit = G.sovereign.rec.hits.at(-1);
      return { why: [...why].slice(0, 4), dayHits, phase: +G.phase.toFixed(2), choiceNearFire, took: +(pt.t - t0).toFixed(1), hit, lit: G.fireLit, logs: G.fire.logs.visible, end: S.out?.end.toArray(), tell: S.out?.tell.toArray(), brands: !!S.out?.obj.getObjectByName('brands'), you: G.ppos.toArray() };
    });
    t.note(fire);
    t.check('next time he goes after the other thing, never the same twice running', fire.choiceNearFire.pick === 'fire' && fire.dayHits === 0 && fire.hit?.t === 'fire', fire);
    t.check('the fire is out, its wood dragged off to the brands at the trail\'s end', !fire.lit && !fire.logs && fire.brands, fire);
    if (fire.tell) await t.shot('hearth-raked', 'The hearth after: no fire, ash raked in dead-straight grooves, a furrow of ash running off with prints beside it', { focus: fire.tell, dist: 4, height: 3.2, angle: 0.4, aim: 0 });
    if (fire.end) await t.shot('brands', 'At the end of the furrow: four brands laid side by side in a row, a burn mark with one straight edge', { focus: fire.end, dist: 2.8, height: 1.8, angle: 0.8, aim: 0 });

    const ffix = await t.page((pt, fire) => {
      const G = pt.G, S = G.signs2, f = G.world.firePos;
      const go = (p, reach, max = 40) => {
        let r = -1;
        for (let i = 0; i < 6 && r < 0; i++) {
          for (let j = 0; j < 5 && G.talking(); j++) { pt.say('escape'); pt.step(0.4); }
          pt.leave();
          if (i) {
            const dx = p[0] - G.ppos.x, dz = p[2] - G.ppos.z, l = Math.hypot(dx, dz) || 1, s = i % 2 ? 2.2 : -2.2;
            pt.walkTo([G.ppos.x - dz / l * s - dx / l, 0, G.ppos.z + dx / l * s - dz / l], { reach: 0.6, max: 5, blocked: true });
          }
          r = pt.walkTo(p, { reach, max, blocked: true });
        }
        for (let j = 0; j < 5 && G.talking(); j++) { pt.say('escape'); pt.step(0.4); }
        return r;
      };
      // Back in the village (the straight walk from out past the rack runs into the houses), you come up to the hearth.
      const k = 6 / Math.hypot(fire.end[0] - f.x, fire.end[2] - f.z);
      pt.teleport(f.x + (fire.end[0] - f.x) * k, f.z + (fire.end[2] - f.z) * k);
      const w1 = go([f.x, f.y, f.z], 2.2), d1 = +Math.hypot(f.x - G.ppos.x, f.z - G.ppos.z).toFixed(1);
      const refused = pt.prompt(), dis = G.findInteraction()?.disabled ?? null;
      // A firekeeper, if any, does not relight it either.
      pt.step(8);
      const stillOut = !G.fireLit;
      const n0 = pt.toasts.length;
      const w2 = go(fire.end, 1.6);
      pt.step(0.3);
      const end = G.done.has('sov2:end:fire'), d2 = +Math.hypot(fire.end[0] - G.ppos.x, fire.end[2] - G.ppos.z).toFixed(1);
      const a = pt.interact();
      const carrying = S.carrying;
      go([f.x, f.y, f.z], 2.2);
      const b = pt.interact();
      pt.step(1);
      const rec = G.sovereign.rec.hits.filter((h) => h.epoch === 2);
      return { w1, d1, w2, d2, refused, dis, stillOut, end, a, carrying, b, lit: G.fireLit, logs: G.fire.logs.visible, open: S.open(), rec };
    }, fire);
    t.note(ffix);
    t.check('nobody will light a new fire in the raked hearth', /rekindle/.test(ffix.refused) && /bring the old one back/.test(ffix.dis ?? '') && ffix.stillOut, ffix);
    t.check('you carry the brands back and the fire lives again', ffix.end && /brands/.test(ffix.a) && ffix.carrying === 'fire' && /brands back/.test(ffix.b) && ffix.lit && ffix.logs && !ffix.open, ffix);
    t.check('his record shows both hit, in turn, and both put right', ffix.rec.length === 2 && ffix.rec[0].t === 'meat' && ffix.rec[1].t === 'fire' && ffix.rec.every((h) => h.fixed), ffix);
    await t.shot('fire-back', 'The fire burning again in its hearth', { focus: 'fire', dist: 5, height: 2.5, angle: 0.6 });
  },
};
