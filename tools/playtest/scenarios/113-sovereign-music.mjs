/** Sovereign's music in Epoch III: his hint while he stalks, his chase while he hunts, his whole theme after a meeting. */
export default {
  about: `Epoch III at night (set up as 94-sovereign-chase). Expect: while he stalks, his hint plays (the land has no score of its
own, so out of silence); when he hunts, his chase comes in on a beat, exact, in his own sounds, and falls away once a house has
lost him; after he speaks to you (or spares you) his whole theme plays once, about two minutes, and then silence again.
Nothing is audible here: this reads the sound log and the score's notes.`,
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

    /* ------------------------------------------------ the music of it */
    const music = await t.page((pt) => {
      const S = pt.G.sound;
      const themes = pt.heard.filter((h) => h.name.startsWith('theme:')).map((h) => h.name.slice(6));
      const chase = pt.notes.filter((n) => n.theme === 'sovereign-chase');
      const st = S.streams.get('sovereign-chase');
      // Exact: every note on a sixteenth of the beat from the stream's start.
      const spb = st ? 60 / st.f.bpm : 60 / 144;
      const off = st ? Math.max(...chase.filter((n) => n.at >= st.start).map((n) => { const q = (n.at - st.start) / (spb / 4); return Math.abs(q - Math.round(q)); })) : null;
      return { themes, theme: S.theme, chaseNotes: chase.length, players: [...new Set(chase.map((n) => n.name))], off: off === null ? null : +off.toFixed(4) };
    });
    t.note(music);
    t.check('while he stalks, his hint', music.themes.includes('sovereign-hint') && music.themes.indexOf('sovereign-hint') < music.themes.indexOf('sovereign-chase'), music);
    t.check('when he hunts, his chase: exact, in his own sounds', music.theme === 'sovereign-chase' && music.chaseNotes > 8 && music.off !== null && music.off < 0.01
      && music.players.every((p) => ['tone', 'glass', 'sub', 'tick', 'pulse'].includes(p)), music);

    const after = await t.page((pt) => {
      const G = pt.G, C = G.chase3, S = G.sound;
      G.enter('hut', G.huts[0]); pt.step(1.5);
      const lostBy = C.lostBy;
      const t1 = pt.until(() => S.theme !== 'sovereign-chase', 15);
      const at = S.clock; pt.step(6);
      const tail = pt.notes.filter((n) => n.theme === 'sovereign-chase' && n.at > at);
      G.leave(); pt.step(1.5);
      const owed = S.meet; S.meet = false; // he spoke during the hunt: that theme is owed after it; not this test's business
      G.sovereignForm.remove(); G.sovereignForm.quietT = 0; G.sovereignForm.quietOver = null;
      pt.until(() => !S.theme, 15);
      return { lostBy, owed, t1, theme: S.theme, gone: !S.streams.has('sovereign-chase'), tail: tail.length };
    });
    t.note(after);
    t.check('lost in a house, the chase falls away', after.lostBy === 'hide' && after.t1 >= 0 && after.gone, after);

    const full = await t.page((pt) => {
      const G = pt.G, S = G.sound;
      const m0 = G.chase3.met;
      G.chase3.spoke = false; G.chase3.speak();
      const t1 = pt.until(() => S.theme === 'sovereign', 10);
      const start = S.streams.get('sovereign')?.start;
      let t2 = -1;
      for (let i = 0; i < 30 && t2 < 0; i++) t2 = pt.until(() => S.theme !== 'sovereign', 5);
      const ns = pt.notes.filter((n) => n.theme === 'sovereign');
      return { met: G.chase3.met - m0, t1, t2, back: S.theme, ran: start === undefined ? null : +(S.clock - start).toFixed(1), notes: ns.length, players: [...new Set(ns.map((n) => n.name))] };
    });
    t.note(full);
    t.check('his line counts as a meeting and plays his whole theme once, then silence', full.met === 1 && full.t1 >= 0 && full.t2 >= 0 && full.back === null && full.ran >= 115 && full.notes > 100, full);
  },
};
