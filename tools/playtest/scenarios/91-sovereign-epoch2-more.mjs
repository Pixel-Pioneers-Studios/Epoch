/** Sovereign in Epoch II (sovereign2.ts), part two: the spear shaft on its trestle, the water hole and the grain basket. */
const KIND = {
  spear: { cut: 'shafttrestle_cut', whole: 'shafttrestle', item: 'shaft', said: /shaft|cut|flat|sharp/i, gather: /cut shaft/, mend: /Splice/, held: 'spear' },
  water: { cut: 'waterhole_foul', whole: 'waterhole', item: 'stone', said: /water|scum|filth|drink|stone/i, gather: /stones/, mend: /Bail/, held: 'rock' },
  stores: { cut: 'grainbasket_cut', whole: 'grainbasket', item: 'heap', said: /grain|basket|hide|cut/i, gather: /grain/, mend: /Pour the grain/, held: 'sheaf' },
};
export default {
  about: `Epoch II. Besides the rack and the fire, the village has a spear shaft on a trestle (the one the hunters are being
taught to make), a stone-lined water hole and a tall grain basket with a hide tied over it. Each is in turn left the least
guarded, with you away and the village out at the fields. Expect for each: he spoils it, with a tell no hand of the age
could leave. The shaft is cut through dead flat and its pointed half dragged off, scoring one straight groove to where it
stands upright in the ground. The water hole has half its stones pulled out and muck in it, under a scum with a ruled
edge, and a straight smear of muck runs back to a pit dug square, the stones in a row beside it. The basket's hide is cut
in one straight line and the grain poured out in a thin ruled line to a perfect cone. Someone of the village finds each
and says so; walking up to it tells you what is wrong; the trail leads to the end; you pick up what is there, carry it
back and put it right, and it stands as it was. His record shows all three hit and put right.`,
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
      const S = G.signs2, f = G.world.firePos, at = {};
      for (const k of ['meat', 'spear', 'water', 'stores']) { const p = S.stationAt(k); at[k] = p && [p.x, p.y, p.z]; }
      const d = Object.fromEntries(Object.entries(at).map(([k, p]) => [k, p && Math.round(Math.hypot(p[0] - f.x, p[2] - f.z))]));
      const apart = Math.min(...Object.values(at).flatMap((p, i, a) => a.slice(i + 1).map((q) => Math.hypot(p[0] - q[0], p[2] - q[2]))));
      const props = ['spear', 'water', 'stores'].map((k) => S.st[k]?.mesh.userData.prop);
      return { at, d, apart: +apart.toFixed(1), props };
    });
    t.note(setup);
    t.check('the village has a shaft on a trestle, a water hole and a grain basket, apart from each other and the rack',
      setup.props.join() === 'shafttrestle,waterhole,grainbasket' && setup.apart >= 5.5 && Object.values(setup.d).every((x) => x >= 5 && x <= 21), setup);
    await t.shot('trestle', 'The spear shaft on its trestle, whole, its flint point bound on', { focus: setup.at.spear, dist: 3, height: 1.6, angle: 0.6, aim: 0.5 });
    await t.shot('waterhole', 'The water hole, lined with stones, clear water', { focus: setup.at.water, dist: 3.5, height: 2.4, angle: 0.4, aim: 0 });
    await t.shot('basket', 'The grain basket on its stones, hide tied over it', { focus: setup.at.stores, dist: 3, height: 1.8, angle: 0.7, aim: 0.5 });

    const rec = [];
    for (const k of ['spear', 'water', 'stores']) {
      const K = KIND[k];
      const hit = await t.page((pt, k) => {
        const G = pt.G, S = G.signs2, f = G.world.firePos;
        pt.leave();
        for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
        pt.setPhase(0.99); pt.step(0.5);
        G.sovereign.seen(2, G.day); G.day = Math.max(G.day, S.nextDay());
        pt.setPhase(0.12);
        // Everything but this one is well guarded; you are away on the far side of the village, facing out.
        for (const o of ['fire', 'meat', 'spear', 'water', 'stores']) S.near[o] = o === k ? 0 : 1e5;
        const at = S.stationAt(k), out = f.clone().sub(at).setY(0).setLength(30).add(f);
        pt.teleport(out.x, out.z, Math.atan2(out.x - f.x, out.z - f.z));
        // A working day: the village is out at the fields (this jump-start village has no jobs, so it would idle at home).
        const m = G.world.meadow;
        const work = () => { for (const n of G.npcs) if (!n.inside && n.task !== 'errand') { n.task = 'errand'; n.target = null; n.errand = { to: new pt.THREE.Vector3(m.x + (Math.random() - 0.5) * 8, 0, m.z + (Math.random() - 0.5) * 8), look: m.clone(), t: 40 }; } };
        work();
        const n0 = G.sovereign.rec.hits.length, why = new Set();
        for (let i = 0; i < 300 && G.sovereign.rec.hits.length === n0; i++) {
          pt.step(0.5);
          if (G.talking()) pt.say('escape'); // somebody stopping you to talk is answered and you go on
          for (const o of ['fire', 'meat', 'spear', 'water', 'stores']) if (o !== k) S.near[o] = 1e5;
          if (i % 20 === 19) work();
          G.yaw = Math.atan2(G.ppos.x - at.x, G.ppos.z - at.z); // you keep looking out, away from it
          why.add(`${S.blocked() ?? '-'}/${S.choose()}/${S.unwatched(k)}/${G.phase.toFixed(2)}/${G.npcs.filter((n) => !n.inside && n.pos.distanceTo(at) < 6).map((n) => n.task).join("+")}/d${Math.round(Math.hypot(G.ppos.x - at.x, G.ppos.z - at.z))}/${G.interior ? "in" : ""}`);
        }
        const h = G.sovereign.rec.hits.at(-1), o = S.out;
        const items = o?.obj.children.map((c) => c.name).filter(Boolean) ?? [];
        return { why: [...why].slice(-4), hit: h, prop: S.st[k]?.mesh.userData.prop, items: [...new Set(items)], n: items.length, tell: o?.tell.toArray(), end: o?.end.toArray(), len: o && +o.tell.distanceTo(o.end).toFixed(1) };
      }, k);
      t.note({ k, ...hit });
      t.check(`${k}: left the least guarded, he spoils it`, hit.hit?.t === k && hit.hit.epoch === 2 && !hit.hit.fixed && hit.prop === K.cut, hit);
      t.check(`${k}: a trail runs out from it to what he left at the end`, hit.items.includes(K.item) && hit.len > 12, hit);

      const told = await t.page((pt, k) => {
        const G = pt.G, S = G.signs2, n0 = pt.toasts.length;
        // The village come back from the fields to the fire.
        const f = G.world.firePos;
        for (const n of G.npcs) if (!n.inside && n.task === 'errand') { n.errand = { to: new pt.THREE.Vector3(f.x + (Math.random() - 0.5) * 8, 0, f.z + (Math.random() - 0.5) * 8), look: f.clone(), t: 2 }; }
        pt.until(() => G.done.has(`sov2:told:${k}`), 120);
        let said = null;
        for (let i = 0; i < 50 && !said; i++) {
          pt.step(0.5);
          said = pt.toasts.slice(n0).map((x) => x.text).find((x) => /"/.test(x))
            ?? (G.talking() ? document.querySelector('#dialogue')?.textContent : null) ?? G.npcs.find((n) => n.task === 'approach')?.ask ?? null;
        }
        for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
        return { told: G.done.has(`sov2:told:${k}`), said };
      }, k);
      t.note({ k, ...told });
      t.check(`${k}: somebody of the village finds it and says what they saw`, told.told && K.said.test(told.said ?? ''), told);
      await t.shot(`${k}-tell`, `${k}: the spoiled thing, close`, { focus: hit.tell, dist: 3, height: 2, angle: 0.8, aim: 0.3 });
      await t.shot(`${k}-tell2`, `${k}: the spoiled thing and the trail running off, from the other side`, { focus: hit.tell, dist: 4.5, height: 3, angle: 3.6, aim: 0.2 });
      await t.shot(`${k}-end`, `${k}: what lies at the end of the trail`, { focus: hit.end, dist: 2.6, height: 1.6, angle: 0.8, aim: 0.2 });

      const fix = await t.page((pt, [k, hit]) => {
        const G = pt.G, S = G.signs2;
        // Walk there as a player would: somebody stopping you to talk is answered (Esc), and when something stands in the
        // way you step to one side of it and go on.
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
        // Come up to it from the village side.
        // From whichever side has open ground 6 m out: the village side first.
        const f = G.world.firePos, a0 = Math.atan2(f.x - hit.tell[0], f.z - hit.tell[2]);
        for (let i = 0; i < 12; i++) {
          const a = a0 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.5, x = hit.tell[0] + Math.sin(a) * 6, z = hit.tell[2] + Math.cos(a) * 6;
          if (!G.world.nav.open(x, z) || !G.world.isClear(x, z, 0.8)) continue;
          pt.teleport(x, z, a + Math.PI);
          if (go(hit.tell, 2.6, 15) >= 0) break;
        }
        const seen = G.done.has(`sov2:seen:${k}`);
        // Onto the head of the trail (the harness walks only in straight lines, and the way round a thing among the huts
        // is not one), then along it as a player would.
        const ux = hit.end[0] - hit.tell[0], uz = hit.end[2] - hit.tell[2], ul = Math.hypot(ux, uz);
        pt.teleport(hit.tell[0] + ux / ul * 3, hit.tell[2] + uz / ul * 3, Math.atan2(ux, uz));
        go(hit.end, 1.6); pt.step(0.3);
        const end = G.done.has(`sov2:end:${k}`), d = +Math.hypot(hit.end[0] - G.ppos.x, hit.end[2] - G.ppos.z).toFixed(1);
        const a = pt.interact();
        const carrying = S.carrying, held = G.player.hand?.children[0]?.userData?.prop ?? null;
        go(hit.tell, k === 'water' ? 2.1 : 1.9);
        const n0 = pt.toasts.length, b = pt.interact();
        pt.step(3.5); // somebody of the village comes to look, and says so
        const thanks = pt.toasts.slice(n0).map((x) => x.text).find((x) => /"/.test(x)) ?? null;
        return { you: [+G.ppos.x.toFixed(1), +G.ppos.z.toFixed(1)], thanks, seen, end, d, a, carrying, held, b, prop: S.st[k]?.mesh.userData.prop, open: S.open(), out: !!S.out, hit: G.sovereign.rec.hits.at(-1) };
      }, [k, hit]);
      t.note({ k, ...fix });
      t.check(`${k}: walking up you see what is wrong, and the trail leads to the end`, fix.seen && fix.end, fix);
      t.check(`${k}: you pick it up, carry it back, and it stands as it was`, K.gather.test(fix.a ?? '') && fix.carrying === k && K.mend.test(fix.b ?? '') && fix.prop === K.whole && !fix.open && !fix.out && fix.hit.fixed, fix);
      rec.push(k);
    }
    const end = await t.page((pt) => { const G = pt.G; for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); } return { rec: G.sovereign.rec.hits.filter((h) => h.epoch === 2), lines: pt.G.signs2.lines() }; });
    t.note(end);
    t.check('his record shows all three hit, in turn, and put right; the village talks of each',
      end.rec.map((h) => h.t).join() === 'spear,water,stores' && end.rec.every((h) => h.fixed) && end.lines.length === 3, end);
    await t.shot('mended', 'The trestle after: the shaft spliced and bound again', { focus: setup.at.spear, dist: 3, height: 1.6, angle: 0.6, aim: 0.5 });
  },
};
