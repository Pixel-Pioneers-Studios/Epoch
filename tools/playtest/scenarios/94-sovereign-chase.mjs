/** Sovereign's chase in Epoch III (sovereign3.ts, S6 part 1): he stalks at night, hunts, and three tricks lose him. */
export default {
  about: `Epoch III at night, out in the open. Expect: not while you are indoors; then on the night he is due he comes, stalking
from range, dead still while you look at him; then he hunts you, faster than you run, going for where he saw you last. Each
of the three tricks loses him and is counted in his record: going into a house, getting out of his sight behind one, and
getting among people. At first light he goes and nothing is counted. Caught, he strikes, and that is the usual death; the
chase ends with it.`,
  query: 'epoch=3',
  async run(t) {
    const setup = await t.page((pt) => {
      const G = pt.G;
      G.arrival = null; G.askT = 1e9; G.hp = 1e6;
      G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {};
      G.divergence = 50; G.sovereign.rec.marked = true; // Neutral, past the night he only talks (115 has the routes)
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      const nav = G.world.nav, C = G.chase3;
      // Open ground near the town with nobody about, so that only what each case sets up can lose him.
      const people = () => [...G.npcs.filter((n) => !n.inside && n.rig.root.visible), ...G.villagers.filter((v) => v.rig.root.visible && v.rig.root.parent)];
      const c = G.huts[0]?.pos ?? G.world.firePos;
      let spot = null;
      for (let r = 14; r < 60 && !spot; r += 4) for (let a = 0; a < 6.28 && !spot; a += 0.3) {
        const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
        if (nav.open(x, z) && !people().some((p) => Math.hypot(p.pos.x - x, p.pos.z - z) < 22)) spot = [x, z];
      }
      window.__spot = spot;
      G.sovereign.seen(3, 1); G.day = 2; pt.setPhase(0.8);
      pt.teleport(spot[0], spot[1]);
      // Indoors on the night he is due: he does not come.
      const hut = G.huts[0];
      G.enter('hut', hut); pt.step(1.5);
      const inside = !!G.interior;
      const day0 = G.day;
      C.darkT = 1e3; pt.step(2); // long past dark: he would come now, if you were out
      const startedInside = C.stage, whyNot = C.blocked();
      C.darkT = 0;
      G.leave();
      pt.step(1.5);
      G.sovereign.seen(3, 1); G.day = 2; pt.setPhase(0.8); C.darkT = 0; C.stage = null; G.sovereignForm.remove();
      pt.teleport(spot[0], spot[1]);
      return { spot, inside, startedInside, whyNot, day0, huts: G.huts.length, night: G.isNight(), due: C.due(), blocked: C.blocked(), rec: G.sovereign.save() };
    });
    t.note(setup);
    t.check('not while you are indoors, on a night he is due', setup.inside && setup.startedInside === null && setup.whyNot === 'inside', setup);
    t.check('the town has houses and open ground at night', setup.huts > 2 && !!setup.spot && setup.night && setup.due && setup.blocked === null, setup);

    /* ------------------------------------------------ he comes, stalks, stands still while looked at, hunts */
    const come = await t.page(async (pt) => {
      const G = pt.G, C = G.chase3, e0 = G.sovereign.save().encounters;
      C.darkT = 28; // most of the half minute after dark already out in it
      const took = pt.until(() => C.stage === 'stalk', 10);
      if (C.stage && !G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face); // his model, the first time
      pt.step(0.1);
      const at = C.pos.clone(), d = at.distanceTo(G.ppos);
      // Look at him: he stands dead still.
      const yaw = Math.atan2(at.x - G.ppos.x, at.z - G.ppos.z);
      G.yaw = yaw; G.pface = yaw; pt.step(0.3);
      let looked = C.inView();
      if (!looked) { G.yaw = yaw + Math.PI; pt.step(0.3); looked = C.inView(); }
      const p0 = C.pos.clone(); pt.step(2);
      const still = C.pos.distanceTo(p0);
      return { at: at.toArray(), took, d: +d.toFixed(1), looked, still: +still.toFixed(3), stage: C.stage, form: !!G.sovereignForm.at, enc: G.sovereign.save().encounters - e0, yaw: G.yaw };
    });
    t.note(come);
    t.check('after dark on a night he is due, he comes, stalking from range', come.took > 0 && come.stage === 'stalk' && come.form && come.d > 20 && come.enc === 1, come);
    t.check('while you look at him he stands dead still', come.looked && come.still < 0.01, come);
    await t.shot('stalk', 'Epoch III, night: the man at the edge of the dark, stalking', { focus: come.at, angle: 0.4, dist: 6, height: 1.7, aim: 1.3 });

    const hunt = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      const took = pt.until(() => C.stage === 'hunt', 30);
      const p0 = C.pos.clone(); pt.step(0.5);
      const sp = C.pos.distanceTo(p0) / 0.5;
      return { took, sp: +sp.toFixed(2), d: +C.pos.distanceTo(G.ppos).toFixed(1) };
    });
    t.note(hunt);
    t.check('then he hunts, faster than you can run (9 m/s)', hunt.took >= 0 && hunt.sp > 9.2, hunt);

    /* ------------------------------------------------ trick 1: hide */
    const hide = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      G.enter('hut', G.huts[0]); pt.step(1.5);
      const r = { inside: !!G.interior, lostBy: C.lostBy, saves: G.sovereign.save().saves };
      pt.step(4);
      r.after = C.stage;
      G.leave();
      pt.step(1.5);
      return r;
    });
    t.note(hide);
    t.check('hiding in a house loses him, and is counted', hide.inside && hide.lostBy === 'hide' && hide.saves.hide === 1, hide);
    t.check('he does not come in after you, and is gone for the night', hide.after === null, hide);

    /* ------------------------------------------------ trick 2: out of his sight behind a house */
    const sight = await t.page((pt) => {
      const G = pt.G, C = G.chase3, nav = G.world.nav;
      // A house with open ground on both sides: you in its lee, him far out on the other side, where he saw you last.
      let set = null;
      // Fewer than the three it takes to keep him off, so that only the house can lose him here.
      const free = ([x, z]) => nav.open(x, z) && [...G.npcs, ...G.villagers].filter((p) => p.rig.root.visible && !p.inside && Math.hypot(p.pos.x - x, p.pos.z - z) < 11).length < 2;
      for (const h of G.huts) {
        for (let a = 0; a < 6.28 && !set; a += 0.2) for (const m of [3, 4, 5, 6]) for (const q of [8, 10, 12]) {
          if (set) break;
          const dx = Math.sin(a), dz = Math.cos(a);
          const me = [h.pos.x - dx * m, h.pos.z - dz * m], seen = [h.pos.x + dx * q, h.pos.z + dz * q];
          if (!free(me) || !free(seen) || nav.clearLine(seen[0], seen[1], me[0], me[1])) continue;
          // He is somewhere out past where he saw you, with a clear line to it and none to you.
          for (let b = 0; b < 6.28 && !set; b += 0.3) for (const k of [18, 24, 30]) {
            const him = [seen[0] + Math.sin(b) * k, seen[1] + Math.cos(b) * k];
            if (set || !nav.open(...him) || Math.hypot(him[0] - me[0], him[1] - me[1]) < 16) continue;
            if (!nav.clearLine(him[0], him[1], seen[0], seen[1])) continue;
            // Nowhere on his run to where he saw you, nor a step round it, can he see you.
            let hid = true;
            for (let f = 0; f <= 1.0001 && hid; f += 0.04) for (const [ox, oz] of [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]]) {
              const px = him[0] + (seen[0] - him[0]) * f + (f > 0.9 ? ox : 0), pz = him[1] + (seen[1] - him[1]) * f + (f > 0.9 ? oz : 0);
              if (nav.clearLine(px, pz, me[0], me[1])) { hid = false; break; }
            }
            if (hid) set = { me, seen, him };
          }
        }
        if (set) break;
      }
      if (!set) return { set, tried: G.huts.length };
      G.sovereign.seen(3, 3); G.day = 4; pt.setPhase(0.8);
      pt.teleport(set.seen[0], set.seen[1]);
      C.start({ x: set.him[0], z: set.him[1] });
      C.stage = 'hunt';
      pt.step(0.2);
      pt.teleport(set.me[0], set.me[1]); // round the corner, out of his sight
      const took = pt.until(() => C.stage !== 'hunt', 12);
      return { set: !!set, took, lostBy: C.lostBy, saves: G.sovereign.save().saves, d: +C.pos.distanceTo(G.ppos).toFixed(1), dead: G.dead };
    });
    t.note(sight);
    t.check('getting out of his sight behind a house loses him, and is counted', sight.set && sight.lostBy === 'sight' && sight.saves.sight === 1 && !sight.dead, sight);

    /* ------------------------------------------------ trick 3: among people */
    const tribe = await t.page((pt) => {
      const G = pt.G, C = G.chase3, nav = G.world.nav, [x, z] = window.__spot;
      pt.step(25); C.end();
      G.sovereign.seen(3, 5); G.day = 6; pt.setPhase(0.8);
      pt.teleport(x, z);
      // Three of the town by you (gathered here if none stand together at this hour).
      const folk = G.npcs.filter((n) => !n.inside && n.rig.root.visible).slice(0, 3);
      folk.forEach((n, i) => { const a = i * 2.1; n.pos.set(x + Math.sin(a) * 2.5, pt.ground(x + Math.sin(a) * 2.5, z + Math.cos(a) * 2.5), z + Math.cos(a) * 2.5); });
      const t0 = G.sovereign.save().saves.tribe;
      const ok = C.start();
      C.stage = 'hunt';
      const took = pt.until(() => C.stage !== 'hunt', 3);
      pt.step(3);
      return { t0, at: C.pos.toArray(), folk: folk.length, ok, crowd: C.crowd(), took, lostBy: C.lostBy, saves: G.sovereign.save().saves, hp: G.hp, leaving: C.stage };
    });
    t.note(tribe);
    t.check('getting among people loses him, and is counted', tribe.folk === 3 && tribe.ok && tribe.lostBy === 'tribe' && tribe.saves.tribe === tribe.t0 + 1, tribe);
    await t.shot('tribe', 'He stops short of the people and walks back into the dark', { focus: tribe.at, angle: 2.6, dist: 7, height: 2, aim: 1.2 });

    /* ------------------------------------------------ first light */
    const dawn = await t.page((pt) => {
      const G = pt.G, C = G.chase3, [x, z] = window.__spot;
      pt.step(25); C.end();
      pt.teleport(x, z);
      G.sovereign.seen(3, 7); G.day = 8; pt.setPhase(0.8);
      const before = JSON.stringify(G.sovereign.save().saves);
      C.start();
      pt.setPhase(0.05);
      pt.step(0.5);
      return { lostBy: C.lostBy, same: JSON.stringify(G.sovereign.save().saves) === before };
    });
    t.note(dawn);
    t.check('at first light he goes, and nothing is counted', dawn.lostBy === 'dawn' && dawn.same, dawn);

    /* ------------------------------------------------ caught: the usual death */
    const caught = await t.page((pt) => {
      const G = pt.G, C = G.chase3, [x, z] = window.__spot;
      pt.step(25); C.end();
      pt.teleport(x, z);
      G.sovereign.seen(3, 9); G.day = 10; pt.setPhase(0.8); G.hp = 100;
      G.done.add('sov3-spared'); // the once he holds back is 98-sovereign-caught
      const ok = C.start();
      C.stage = 'hunt';
      const took = pt.until(() => G.dead, 25);
      pt.step(0.5);
      const dead = G.dead, stage = C.stage, form = !!G.sovereignForm.at;
      pt.step(4); document.getElementById('wake').click(); // the usual button
      const woke = pt.until(() => !G.dead, 10);
      pt.step(5);
      return { woke, again: C.stage, stage, form, ok, took, hp: G.hp, d: +C.pos.distanceTo(G.ppos).toFixed(2), wind: C.wind, raisedT: G.raisedT, dead, cause: document.getElementById('wake')?.textContent?.slice(0, 160) ?? '' };
    });
    t.note(caught);
    t.check('caught, he strikes you down: the usual death, and the chase ends with it', caught.ok && caught.dead && caught.stage === null && !caught.form, caught);
    t.check('you wake as after any death, and he does not come again that night', caught.woke > 0 && caught.again === null, caught);
  },
};
