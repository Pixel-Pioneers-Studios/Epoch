/** Sovereign's counters in Epoch III (sovereign3.ts, S6 part 2a): each trick's sign, its counter, and the weakness it opens. */
export default {
  about: `Epoch III at night. For each of the three tricks: the sign shows first, in the world (his prints at the door you hid
behind; him standing on the high ground; a cry in the dark that two of the town walk off to, and nobody there), and he
says his one cold line when he is close. Then the counter works: he comes into the house after you; he goes up the high
ground and sees you over the roofs; his false alarm draws off everyone near you first. Then the weakness it opens can be
used: you get past him in the house and out, and he has lost you; coming down off the high ground he is slow; he starts
the alarm far off, and whoever came back from it does not go again.`,
  query: 'epoch=3',
  async run(t) {
    const setup = await t.page((pt) => {
      const G = pt.G;
      G.arrival = null; G.askT = 1e9; G.hp = 1e6;
      G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {};
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      const nav = G.world.nav, C = G.chase3;
      const people = () => [...G.npcs.filter((n) => !n.inside && n.rig.root.visible), ...G.villagers.filter((v) => v.rig.root.visible && v.rig.root.parent)];
      // Out from a house's door, on open ground with nobody about.
      let spot = null, hut = null;
      for (const h of G.huts) {
        const dir = h.door.clone().sub(h.pos).setY(0).normalize();
        for (let r = 6; r < 30 && !spot; r += 2) for (const s of [0, 0.4, -0.4, 0.8, -0.8]) {
          const x = h.door.x + (dir.x * Math.cos(s) - dir.z * Math.sin(s)) * r, z = h.door.z + (dir.z * Math.cos(s) + dir.x * Math.sin(s)) * r;
          if (!spot && nav.open(x, z) && !people().some((p) => Math.hypot(p.pos.x - x, p.pos.z - z) < 10)) { spot = [x, z]; hut = h; }
        }
        if (spot) break;
      }
      window.__spot = spot; window.__hut = hut;
      window.__folk = (n, wise) => {
      const [x, z] = window.__spot;
      for (const p of window.__hidden ?? []) p.rig.root.visible = true;
      window.__hidden = [];
      const all = G.npcs.filter((p) => !p.inside && p.rig.root.visible && p.task !== 'down' && !!G.done.has(`sov3-wise:${p.name}`) === wise).slice(0, n);
      all.forEach((p, i) => { const a = i * 2.1, px = x + Math.sin(a) * 2.5, pz = z + Math.cos(a) * 2.5; p.pos.set(px, pt.ground(px, pz), pz); p.task = 'wander'; p.target = null; p.wait = 30; p.errand = null; });
      // Nobody else of the town near enough to be drawn.
      for (const v of G.villagers) if (Math.hypot(v.pos.x - x, v.pos.z - z) < 45) v.rig.root.visible = false;
      for (const p of G.npcs) if (!all.includes(p) && p.rig.root.visible && Math.hypot(p.pos.x - x, p.pos.z - z) < 45) { p.rig.root.visible = false; window.__hidden.push(p); }
      pt.prevPos.clear();
      return all.map((p) => p.name);
    };

      if (!spot) return { spot, huts: G.huts.length };
      // His record, set by hand for each case.
      window.__rec = (o) => { const r = G.sovereign.rec; Object.assign(r, { saves: { hide: 0, sight: 0, tribe: 0 }, armed: [], learning: null, learnedAt: 0, last: null }, o); };
      // A fresh night, you by the hut, nobody hunting.
      window.__night = (day) => { C.end(); C.lure = null; G.day = day; pt.setPhase(0.8); pt.teleport(spot[0], spot[1]); pt.step(0.2); };
      // Until the tribe's own cases, nobody of the town is near enough to save you: only the trick under test can.
      C.crowd = () => 0;
      return { spot, door: hut.door.toArray(), huts: G.huts.length };
    });
    t.note(setup);
    t.check('a house with open ground before its door', !!setup.spot && setup.huts > 2, setup);

    /* ================================================ hide */
    // Second time hiding saves you: he learns it, and shows it. He comes up to the door, stands, speaks through it, goes.
    const hideSign = await t.page(async (pt) => {
      const G = pt.G, C = G.chase3, hut = window.__hut;
      window.__rec({ saves: { hide: 1, sight: 0, tribe: 0 }, encounters: 4 });
      window.__night(2);
      C.start(); C.stage = 'hunt';
      if (!G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      pt.step(0.5);
      pt.teleport(hut.door.x, hut.door.z); pt.step(0.2); // at its door, and in
      G.enter('hut', hut); pt.step(1.5);
      const r = { lostBy: C.lostBy, learning: G.sovereign.learning, inside: !!G.interior };
      pt.until(() => !!C.prints, 20);
      r.prints = !!C.prints; r.atDoor = +C.printsAt.distanceTo(hut.door).toFixed(2); r.spoke = C.spoke; r.n = C.prints?.children.length ?? 0;
      pt.step(6);
      r.stage = C.stage;
      G.leave(); pt.step(2);
      r.found = C.foundPrints; r.door = hut.door.toArray();
      return r;
    });
    t.note(hideSign);
    t.check('hide, sign: he learns it, comes up to the door you hid behind, and leaves his prints at it', hideSign.lostBy === 'hide' && hideSign.learning === 'hide' && hideSign.prints && hideSign.atDoor < 0.5 && hideSign.n > 6, hideSign);
    t.check('hide, sign: he says his cold line through the door, and you find the prints coming out', hideSign.spoke && hideSign.found && hideSign.stage === null, hideSign);
    await t.page((pt) => { const h = window.__hut, d = h.door.clone().sub(h.pos).setY(0).normalize(); pt.teleport(h.door.x + d.x * 8 + d.z * 3, h.door.z + d.z * 8 - d.x * 3); pt.step(0.2); });
    await t.shot('hide-sign', 'Hide, the sign: his prints up to the hut door', { focus: hideSign.door, angle: 2.4, dist: 3.6, height: 3.2, aim: 0 });

    // The next encounter is the sign one: the prints are still there. The one after, the counter is armed.
    const hideArm = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      window.__night(4); C.start(); const a = { sign: C.sign, prints: !!C.prints, armed: G.sovereign.countered('hide') };
      window.__night(6); C.start(); a.armed2 = G.sovereign.countered('hide'); a.sign2 = C.sign;
      C.end();
      return a;
    });
    t.note(hideArm);
    t.check('hide: the sign shows for one whole encounter, and the counter is armed in the one after', hideArm.sign === 'hide' && hideArm.prints && !hideArm.armed && hideArm.armed2, hideArm);

    // Countered: he comes in after you, and looks.
    const hideCounter = await t.page(async (pt) => {
      const G = pt.G, C = G.chase3, hut = window.__hut, O = (x, z) => ({ x: 600 + x, z: 600 + z });
      window.__rec({ armed: ['hide'], encounters: 10 });
      window.__night(8);
      C.start(); C.stage = 'hunt';
      if (!G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      pt.teleport(hut.door.x, hut.door.z); pt.step(0.2);
      G.enter('hut', hut); pt.step(1.2);
      const p = O(2.6, -1.4); G.ppos.set(p.x, 0, p.z); pt.prevPos.clear(); // over by the far wall
      const r = { stage0: C.stage };
      r.took = pt.until(() => C.stage === 'search', 15);
      r.inHut = G.sovereignForm.rig?.root.parent === G.interior?.root;
      pt.step(0.3);
      r.doorway = C.inDoorway();
      const ex = G.interior.spots.find((s) => s.id === 'exit').pos;
      G.ppos.set(ex.x, 0, ex.z); r.label = G.interiorInteraction?.()?.label ?? null; G.ppos.set(p.x, 0, p.z);
      // Can't get out past him while he is in the doorway.
      r.spoke = C.spoke;
      // He looks along the far wall from you first; when he is there, you go for the door.
      r.looking = pt.until(() => Math.hypot(C.pos.x - 597.4, C.pos.z - 601.2) < 0.6, 8);
      r.hisPos = [+(C.pos.x - 600).toFixed(2), +(C.pos.z - 600).toFixed(2)];
      const yaw = Math.atan2(C.pos.x - G.ppos.x, C.pos.z - G.ppos.z); G.yaw = yaw; G.pface = yaw; pt.step(0.1);
      return r;
    });
    t.note(hideCounter);
    t.check('hide, counter: he comes to the door you went in by, and in after you', hideCounter.took > 0 && hideCounter.inHut, hideCounter);
    t.check('hide, counter: while he stands in the doorway you cannot get out past him', hideCounter.doorway && hideCounter.label === 'He is in the doorway', hideCounter);
    await t.shot('hide-counter', 'Hide, countered: he is in the hut, looking along the walls', { focus: [600 + hideCounter.hisPos[0], 0, 600 + hideCounter.hisPos[1]], angle: 0.9, dist: 2.6, height: 1.5, aim: 1.1 });

    const hideWeak = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      const ex = G.interior.spots.find((s) => s.id === 'exit').pos;
      G.ppos.set(ex.x, 0, ex.z - 0.2); pt.prevPos.clear(); pt.step(0.2); // along the other wall, to the door
      const r = { stage: C.stage, doorway: C.inDoorway(), label: G.interiorInteraction?.()?.label ?? null };
      G.leave(); pt.step(8); // he stays in there BAR_FOR (7 s), the door to be barred on him (S7, scenario 99), then is gone
      Object.assign(r, { lostBy: C.lostBy, after: C.stage, out: !G.interior, dead: G.dead, weak: G.done.has('sov3-weak:hide') });
      return r;
    });
    t.note(hideWeak);
    t.check('hide, weakness: with him at the far wall you get out of the door, and he has lost you in his closed place', hideWeak.stage === 'search' && !hideWeak.doorway && hideWeak.lostBy === 'slip' && hideWeak.after === null && hideWeak.out && !hideWeak.dead && hideWeak.weak, hideWeak);

    /* ================================================ sight */
    const sightSet = await t.page((pt) => {
      const G = pt.G, C = G.chase3, nav = G.world.nav;
      // Where you can get behind a house from him, with high ground near enough to see over it from.
      const free = ([x, z]) => nav.open(x, z); // nobody of the town counts here (crowd is stubbed above)
      let set = null;
      for (const h of G.huts) {
        for (let a = 0; a < 6.28 && !set; a += 0.3) for (const m of [3, 4, 5]) for (const q of [8, 10, 12]) {
          if (set) break;
          const dx = Math.sin(a), dz = Math.cos(a);
          const me = [h.pos.x - dx * m, h.pos.z - dz * m], seen = [h.pos.x + dx * q, h.pos.z + dz * q];
          if (!free(me) || !free(seen) || nav.clearLine(seen[0], seen[1], me[0], me[1])) continue;
          const high = C.highPoint(G.ppos.clone().set(seen[0], 0, seen[1]));
          if (!high || high.distanceTo(G.ppos.clone().set(me[0], high.y, me[1])) > 50 || high.y - pt.ground(me[0], me[1]) < 2) continue;
          for (let b = 0; b < 6.28 && !set; b += 0.3) for (const k of [16, 20, 24]) {
            const him = [seen[0] + Math.sin(b) * k, seen[1] + Math.cos(b) * k];
            if (set || !nav.open(...him) || Math.hypot(him[0] - me[0], him[1] - me[1]) < 16) continue;
            if (!nav.clearLine(him[0], him[1], seen[0], seen[1])) continue;
            let hid = true;
            for (let f = 0; f <= 1.0001 && hid; f += 0.05) {
              const px = him[0] + (seen[0] - him[0]) * f, pz = him[1] + (seen[1] - him[1]) * f;
              if (nav.clearLine(px, pz, me[0], me[1])) hid = false;
            }
            if (hid) set = { me, seen, him, high: high.toArray() };
          }
        }
        if (set) break;
      }
      window.__sight = set;
      if (set) return set;
      // How much the land rises anywhere near the houses.
      let lo = 1e9, hi = -1e9;
      for (const h of G.huts) for (let r = 0; r < 50; r += 5) for (let a = 0; a < 6.28; a += 0.4) { const y = pt.ground(h.pos.x + Math.sin(a) * r, h.pos.z + Math.cos(a) * r); lo = Math.min(lo, y); hi = Math.max(hi, y); }
      return { none: true, lo, hi, roofs: G.huts.map((h) => C.roofY(h)).filter((y) => y !== null).map((y) => +y.toFixed(2)), hutsShown: G.huts.filter((h) => h.obj.visible).length };
    });
    t.note(sightSet);
    t.check('the town has high ground to see over its houses from', !!sightSet.high, sightSet);

    const sightRun = async (pt) => {
      const G = pt.G, C = G.chase3, set = window.__sight, sign = window.__signCase;
      if (!set) return { set: false };
      window.__rec(sign ? { saves: { hide: 0, sight: 2, tribe: 0 }, learning: 'sight', learnedAt: 21, encounters: 20 } : { armed: ['sight'], encounters: 30 });
      window.__night(sign ? 10 : 12);
      pt.teleport(set.seen[0], set.seen[1]);
      C.start({ x: set.him[0], z: set.him[1] }); C.stage = 'hunt';
      if (!G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      pt.step(0.2);
      pt.teleport(set.me[0], set.me[1]);
      const r = { set: true, sign: C.sign };
      r.took = pt.until(() => C.stage !== 'hunt', 12);
      r.stage = C.stage; r.lostBy = C.lostBy; r.high = C.high?.toArray() ?? null;
      return r;
    };
    await t.page(() => { window.__signCase = true; });
    const sightSign = await t.page(sightRun);
    const perch = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      if (!C.high) return { high: false };
      const up = pt.until(() => C.high && C.pos.distanceTo(C.high) < 1.6, 25);
      const yaw = Math.atan2(C.pos.x - G.ppos.x, C.pos.z - G.ppos.z);
      G.yaw = yaw; G.pface = yaw; G.pitch = 0.25; pt.step(1.5);
      return { up, at: C.pos.toArray(), seen: C.perchSeen, stage: C.stage, rise: +(C.pos.y - G.ppos.y).toFixed(1) };
    });
    t.note({ sightSign, perch });
    t.check('sight, sign: having lost you behind a house, he goes up the high ground and stands there, where you see him', sightSign.sign === 'sight' && sightSign.lostBy === 'sight' && perch.up > 0 && perch.seen && perch.stage === 'lost', { sightSign, perch });
    await t.shot('sight-sign', 'Sight, the sign: him on the high ground, from where you hid', null);
    if (perch.at) await t.shot('sight-sign-near', 'Sight, the sign: on the high point', { focus: perch.at, angle: 2.2, dist: 7, height: 1.6, aim: 1.2 });

    await t.page(() => { window.__signCase = false; });
    const sightCounter = await t.page(sightRun);
    const down = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      if (C.stage !== 'high') return { high: false };
      const up = pt.until(() => C.stage === 'hunt', 25);
      const r = { up, downT: +C.downT.toFixed(2), at: C.pos.toArray() };
      // You run from him at your 9 m/s while he picks his way down.
      const away = G.ppos.clone().sub(C.pos).setY(0).normalize(), d0 = C.pos.distanceTo(G.ppos), p0 = C.pos.clone();
      const me0 = G.ppos.clone();
      for (let i = 0; i < 30; i++) {
        for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
          const c = Math.cos(turn), sn = Math.sin(turn), dx = away.x * c - away.z * sn, dz = away.z * c + away.x * sn;
          const x = G.ppos.x + dx * 0.9, z = G.ppos.z + dz * 0.9;
          if (G.world.nav.open(x, z)) { G.ppos.set(x, pt.ground(x, z), z); break; }
        }
        pt.prevPos.clear(); pt.step(0.1);
      }
      r.ran = +G.ppos.distanceTo(me0).toFixed(1);
      r.sp = +(Math.hypot(C.pos.x - p0.x, C.pos.z - p0.z) / 3).toFixed(2); r.gained = +(C.pos.distanceTo(G.ppos) - d0).toFixed(1);
      // And reach people while he is still slow.
      const [x, z] = [G.ppos.x, G.ppos.z];
      const folk = G.npcs.filter((n) => !n.inside && n.rig.root.visible).slice(0, 3);
      folk.forEach((n, i) => { const a = i * 2.1; n.pos.set(x + Math.sin(a) * 2.5, pt.ground(x + Math.sin(a) * 2.5, z + Math.cos(a) * 2.5), z + Math.cos(a) * 2.5); }); pt.prevPos.clear();
      pt.step(0.5);
      delete C.crowd;
      pt.step(0.5);
      r.lostBy = C.lostBy;
      return r;
    });
    t.note({ sightCounter, down });
    t.check('sight, counter: out of his sight, he does not lose you: he goes up the high ground, and sees you from there', sightCounter.stage === 'high' && down.up > 0, { sightCounter, down });
    t.check('sight, weakness: he is slow coming down, and you gain on him and get among people', down.sp > 0 && down.sp <= 3.2 && down.gained > 10 && down.lostBy === 'tribe', down);

    /* ================================================ tribe */
    const tribeSign = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      delete C.crowd;
      window.__rec({ saves: { hide: 0, sight: 0, tribe: 2 }, learning: 'tribe', learnedAt: 41, encounters: 40 });
      window.__night(14);
      const names = window.__folk(3, false);
      C.start();
      const L = C.lure, gone = L?.folk.map((d) => d.p.name) ?? [];
      const d0 = L?.folk.map((d) => d.p.pos.distanceTo(L.at)) ?? [];
      pt.step(6);
      const d1 = L?.folk.map((d) => d.p.pos.distanceTo(L.at)) ?? [];
      return { names, gone, d0: d0.map((v) => +v.toFixed(1)), d1: d1.map((v) => +v.toFixed(1)), sign: C.sign, at: L?.at.toArray(), mid: L?.folk[0]?.p.pos.toArray() };
    });
    t.note(tribeSign);
    t.check('tribe, sign: a cry in the dark, and two of the three by you walk off toward it', tribeSign.sign === 'tribe' && tribeSign.gone.length === 2 && tribeSign.d1.every((v, i) => v < tribeSign.d0[i] - 5), tribeSign);
    if (tribeSign.mid) await t.shot('tribe-sign', 'Tribe, the sign: two of the town walk off toward the cry', { focus: tribeSign.mid, angle: 3.6, dist: 6, height: 2, aim: 1 });
    const tribeBack = await t.page((pt) => {
      const G = pt.G, C = G.chase3, L = C.lure;
      C.end(); // he is away in the dark while they go and look
      const took = pt.until(() => !C.lure || L.folk.every((d) => d.back), 60);
      const nobody = L.folk.every((d) => d.there);
      return { took, nobody, wise: L.folk.map((d) => G.done.has(`sov3-wise:${d.p.name}`)), back: L.folk.map((d) => +d.p.pos.distanceTo(d.from).toFixed(1)) };
    });
    t.note(tribeBack);
    t.check('tribe, sign: they find nobody there, and come back having seen it', tribeBack.took > 0 && tribeBack.nobody && tribeBack.wise.every(Boolean), tribeBack);

    const tribeCounter = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      window.__rec({ armed: ['tribe'], encounters: 50 });
      window.__night(16);
      const names = window.__folk(3, false);
      C.start();
      const far = +C.pos.distanceTo(G.ppos).toFixed(1), drawn = C.lure?.folk.length ?? 0;
      pt.step(4);
      const crowd = C.crowd();
      C.stage = 'hunt';
      pt.step(1);
      const stage = C.stage, lostBy = C.lostBy, L = C.lure;
      C.end();
      const back = pt.until(() => !C.lure || L.folk.every((d) => d.back), 60);
      return { names, far, drawn, crowd, stage, lostBy, back };
    });
    t.note(tribeCounter);
    t.check('tribe, counter: his cry draws off everyone near you before he comes, and the people no longer save you', tribeCounter.drawn === 3 && tribeCounter.crowd < 3 && tribeCounter.lostBy !== 'tribe', tribeCounter);
    t.check('tribe, weakness: he made the noise, so he starts far off', tribeCounter.far > 40, tribeCounter);
    const tribeWise = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      window.__rec({ armed: ['tribe'], encounters: 60 });
      window.__night(18);
      const names = window.__folk(3, true);
      C.start();
      const drawn = C.lure?.folk.length ?? 0;
      C.stage = 'hunt';
      const took = pt.until(() => C.stage !== 'hunt', 3);
      return { names, drawn, lostBy: C.lostBy, crowd: C.crowd() };
    });
    t.note(tribeWise);
    t.check('tribe, weakness: the ones who came back have seen the trick, do not go again, and keep him off', tribeWise.names.length === 3 && tribeWise.drawn === 0 && tribeWise.lostBy === 'tribe', tribeWise);
  },
};
