/** Driving Sovereign off in Epoch III (sovereign3.ts, S7): the kiln's coals and a barred door, each once ever. */
export default {
  about: `Epoch III at night, the man in the dark hunting you. Two ways of using the town against him, each working once
ever, from his record. The kiln's coals: you stand at the kiln with him coming at you and fling its live coals at him.
Expect a burst of sparks on him, his human form breaking, and for a moment the machine under it showing where he stood,
reeling; then he is gone for the night. The next night he is due, the same coals fail: he walks through the sparks, says
so ("You did that once"), and comes on. The bar: with his hide counter armed he comes into the house after you; you get
past him and out, and bar the door on him. Expect the bar across the doorway, the machine showing in the doorway a moment,
and him gone. Done again on a later night, the door bursts off the bar and he is out after you, saying so.`,
  query: 'epoch=3',
  async run(t) {
    const setup = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      G.arrival = null; G.askT = 1e9; G.hp = 1e6;
      G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {};
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      G.done.add('sov3-spared'); // the kill he passes up has its own scenario (98)
      const r = G.sovereign.rec;
      Object.assign(r, { saves: { hide: 0, sight: 0, tribe: 0 }, armed: [], learning: null, learnedAt: 0, last: null, used: [] });
      // Nobody near: among people he does not act (the tribe trick has its own scenarios).
      window.__alone = (x, z) => {
        for (const p of [...G.npcs, ...G.villagers]) if (Math.hypot(p.pos.x - x, p.pos.z - z) < 30) p.rig.root.visible = false;
      };
      window.__night = (day) => { C.end(); C.lure = null; G.day = day; pt.setPhase(0.8); pt.step(0.2); };
      const k = G.kiln.pos, f = G.world.firePos;
      // A spot by the kiln, on its town side, that you can stand on.
      let at = null;
      // Room to stand (inside KILN_AT, 2.8 m, of it), with open ground out the way he comes from if there is any.
      for (const far of [true, false]) for (const r of [1.9, 2.2, 2.5]) for (let i = 0; i < 36 && !at; i++) {
        const a = Math.atan2(f.x - k.x, f.z - k.z) + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.18, x = k.x + Math.sin(a) * r, z = k.z + Math.cos(a) * r;
        if (G.world.nav.open(x, z) && (!far || G.world.nav.open(x + Math.sin(a) * 4.5, z + Math.cos(a) * 4.5))) at = [x, z, a];
      }
      window.__kilnAt = at;
      return { kiln: [k.x, k.z], at };
    });
    t.check('the town has a kiln with room to stand at it', !!setup.at, setup);
    if (!setup.at) return;
    t.note(setup);

    // He comes at you at the kiln: `night` is the day, `first` whether this is the first time with the coals.
    const kilnTry = (day) => t.page(async (pt, day) => {
      const G = pt.G, C = G.chase3, [x, z, a] = window.__kilnAt;
      window.__night(day);
      pt.teleport(x, z, a); window.__alone(x, z); pt.step(0.2);
      pt.step(0.3); for (let i = 0; i < 6 && G.talking(); i++) { pt.say('escape'); pt.step(0.25); } // somebody come to talk is answered
      const hx = x + Math.sin(a) * 4.5, hz = z + Math.cos(a) * 4.5; // out in front of you, the kiln at your back
      C.start({ x: hx, z: hz }); C.stage = 'hunt';
      if (!G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      pt.step(0.15);
      const yaw = Math.atan2(C.pos.x - G.ppos.x, C.pos.z - G.ppos.z); G.yaw = yaw; G.pface = yaw;
      const n0 = pt.toasts.length, hp0 = G.hp, d = +Math.hypot(C.pos.x - G.ppos.x, C.pos.z - G.ppos.z).toFixed(1);
      const label = pt.interact();
      const r = { d, label, stage: C.stage, used: [...G.sovereign.rec.used] };
      r.said = pt.toasts.slice(n0).map((x) => x.text).find((x) => /did that once/.test(x)) ?? null;
      pt.step(0.6);
      r.mech = !!G.sovereignMech.rig?.root.visible && !!G.sovereignMech.rig.root.parent;
      r.man = !!G.sovereignForm.rig?.root.visible;
      r.mechClip = G.sovereignMech.clip;
      r.mechAt = G.sovereignMech.rig ? G.sovereignMech.rig.root.position.toArray() : null;
      return r;
    }, day);
    const after = () => t.page((pt) => {
      const G = pt.G, C = G.chase3;
      pt.step(1.2);
      const toasts = pt.toasts.slice(-4).map((x) => x.text);
      return { stage: C.stage, on: C.on, lostBy: C.lostBy, driven: C.driven, mech: !!G.sovereignMech.rig, used: [...G.sovereign.rec.used], toasts, night: G.done.has(`sov3:${G.day}`) };
    });

    const k1 = await kilnTry(2);
    t.note(k1);
    if (k1.mech) await t.shot('kiln-break', 'The kiln: coals over him, and for a moment the machine where the man stood', { focus: [k1.mechAt?.[0] ?? setup.kiln[0], 1.2, k1.mechAt?.[2] ?? setup.kiln[1]], dist: 4, height: 1.8, angle: setup.at[2], aim: 1.1 });
    const k1b = await after();
    t.note(k1b);
    t.check('kiln: with him coming at you by the kiln, you can fling its coals at him', /coals/.test(k1.label ?? '') && k1.d < 7, k1);
    t.check('kiln: the first time, his form breaks and the machine shows a moment where he stood', k1.stage === 'broken' && k1.mech && !k1.man && k1.mechClip === 'stagger', k1);
    t.check('kiln: then he is gone for the night, driven off, and his record has it', k1b.stage === null && k1b.lostBy === 'driven' && k1b.driven === 'kiln' && !k1b.mech && k1b.used.join() === 'kiln' && k1b.toasts.some((x) => /not a man/.test(x)), k1b);

    const k2 = await kilnTry(4);
    const k2b = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      const r = { stage: C.stage, on: C.on, used: [...G.sovereign.rec.used] };
      C.end();
      return r;
    });
    t.note({ k2, k2b });
    t.check('kiln, again: the coals fail; he says so and comes on', /coals/.test(k2.label ?? '') && k2.stage === 'hunt' && !k2.mech && k2b.on && k2b.stage === 'hunt' && !!k2.said && k2b.used.join() === 'kiln', { k2, k2b });

    // The bar: he comes into the house after you, you get past him and out, and bar the door.
    const barTry = (day) => t.page(async (pt, day) => {
      const G = pt.G, C = G.chase3, O = (x, z) => ({ x: 600 + x, z: 600 + z });
      Object.assign(G.sovereign.rec, { armed: ['hide'], encounters: 10 });
      window.__night(day);
      const hut = G.huts.find((h) => G.world.nav.open(h.door.x + (h.door.x - h.pos.x) * 3, h.door.z + (h.door.z - h.pos.z) * 3)) ?? G.huts[0];
      pt.teleport(hut.door.x, hut.door.z); window.__alone(hut.door.x, hut.door.z); pt.step(0.2);
      const out = hut.door.clone().sub(hut.pos).setY(0).normalize();
      C.start({ x: hut.door.x + out.x * 14, z: hut.door.z + out.z * 14 }); C.stage = 'hunt';
      if (!G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      G.enter('hut', hut); pt.step(1.2);
      const p = O(2.6, -1.4); G.ppos.set(p.x, 0, p.z); pt.prevPos.clear(); // over by the far wall
      const r = { took: pt.until(() => C.stage === 'search', 15) };
      // He looks along the far wall from you first; when he is there, you go for the door.
      r.looking = pt.until(() => Math.hypot(C.pos.x - 597.4, C.pos.z - 601.2) < 0.6, 8);
      const ex = G.interior.spots.find((s) => s.id === 'exit').pos;
      G.ppos.set(ex.x, 0, ex.z - 0.2); pt.prevPos.clear(); pt.step(0.2);
      G.leave(); pt.step(0.8); pt.until(() => !G.busy && !G.talking(), 4); // out of the door and on your feet
      r.out = !G.interior; r.shut = C.stage;
      const n0 = pt.toasts.length;
      for (let i = 0; i < 6 && G.talking(); i++) { pt.say('escape'); pt.step(0.25); } // somebody come to talk is answered
      r.label = pt.interact();
      r.stage = C.stage;
      r.bar = !!C.bar?.parent;
      pt.step(0.6);
      r.mech = !!G.sovereignMech.rig?.root.visible && !!G.sovereignMech.rig.root.parent;
      r.said = pt.toasts.slice(n0).map((x) => x.text);
      r.door = [hut.door.x, hut.door.z]; r.outDir = [out.x, out.z];
      return r;
    }, day);

    const b1 = await barTry(6);
    t.note(b1);
    if (b1.mech) await t.shot('bar-break', 'The barred door: for a moment, the machine in the doorway', { focus: [b1.door[0], 1.2, b1.door[1]], dist: 4.5, height: 1.7, angle: Math.atan2(b1.outDir[0], b1.outDir[1]), aim: 1.1 });
    const b1b = await after();
    t.note(b1b);
    t.check('bar: you get out past him, and can bar the door on him', b1.took >= 0 && b1.out && b1.shut === 'shut' && /Bar the door/.test(b1.label ?? ''), b1);
    t.check('bar: the first time, the bar is across the door and the machine shows a moment in the doorway', b1.stage === 'broken' && b1.bar && b1.mech, b1);
    t.check('bar: then he is gone for the night, driven off, and his record has both ways', b1b.stage === null && b1b.lostBy === 'driven' && b1b.driven === 'bar' && b1b.used.join() === 'kiln,bar', b1b);
    if (b1.bar) await t.shot('bar', 'The bar across the door, after', { focus: [b1.door[0], 1, b1.door[1]], dist: 3, height: 1.5, angle: Math.atan2(b1.outDir[0], b1.outDir[1]) + 0.5, aim: 0.9 });

    const b2 = await barTry(8);
    const b2b = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      pt.step(0.3);
      const r = { stage: C.stage, out: !!G.sovereignForm.rig?.root.visible && G.sovereignForm.rig.root.parent === G.outdoor, bar: !!C.bar, used: [...G.sovereign.rec.used] };
      C.end();
      return r;
    });
    t.note({ b2, b2b });
    t.check('bar, again: the door bursts off the bar, he says so and is out after you', /Bar the door/.test(b2.label ?? '') && b2.stage === 'hunt' && !b2.bar && b2.said.some((x) => /did that once/.test(x)) && b2b.out && b2b.stage === 'hunt' && b2b.used.join() === 'kiln,bar', { b2, b2b });
  },
};
