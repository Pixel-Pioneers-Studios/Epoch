/** Tells around Sovereign's human form (sovereignform.ts `quiet`, birds.ts, sound.ts, beasts.ts `seen`). 86-sovereign-tells2..5 run the other ages. */
export const tells = (query) => ({
  about: `Sovereign's human form placed by a flock of birds, then by a dog${query ? ` (${query})` : ' (Epoch I, no dogs yet)'}. Expect: the birds near him leave
and do not come back while he stands there, and no bird is heard while you stand by him; song comes back within seconds of his going.
From Epoch II a dog that sees him faces him, head low, and barks in runs, from no nearer than a few metres and staying by its owner;
it stops once he is gone, and a person of the tribe standing in the same place gets no bark at all.`,
  query,
  async run(t) {
    await t.page(async (pt) => {
      if (pt.G.mode === 'title' || !pt.G.npcs.length && !pt.G.villagers.length) pt.newGame();
      // His models load on the first place; do it now, so the load does not run while a dog or a flock is being judged.
      await pt.G.sovereignForm.place(0, 0, 0); pt.G.sovereignForm.remove();
      const G = pt.G; G.askT = 1e9; G.hp = 1e6; G.seen = G.met = G.contacted = true;
      G.npcSpeaksFirst = () => {};
      G.preds.forEach((p) => G.predOff(p)); G.updatePredators = () => {}; // in Epoch II the pack would come down again
      // Nothing else for a dog to bark at: no wolves, no raiders, no war band.
      for (const b of G.foes.bands) for (const f of b.foes) { f.up = false; f.rig?.root && (f.rig.root.visible = false); }
      G.foes.bands.length = 0;
      pt.setPhase(0.3);
      pt.step(3);
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(1); }
    });

    /* ------------------------------------------------ birds */
    const birds = await t.page(async (pt) => {
      const G = pt.G, B = G.birds, S = G.sovereignForm;
      // By a flock on the ground or in the trees, in the open.
      const sit = B.flocks.filter((f) => f.state === 'feed' || f.state === 'perch').flatMap((f) => f.birds).filter((b) => b.mode === 'sit' && G.world.isClear(b.pos.x + 4, b.pos.z, 1));
      const b = sit[0];
      if (!b) return { none: true, flocks: B.flocks.map((f) => f.state) };
      const x = b.pos.x + 4, z = b.pos.z;
      const before = B.near(new pt.THREE.Vector3(x, 0, z), 28);
      await S.place(x, pt.ground(x, z), z, 0);
      pt.teleport(x + 2.5, z + 1.5);
      pt.step(1);
      const at = S.at.clone(), h0 = pt.heard.length;
      let most = 0, quiet = true;
      for (let i = 0; i < 40; i++) { pt.step(1); if (i >= 5) most = Math.max(most, B.near(at, 28)); quiet &&= !!S.quiet; }
      // The flocks are told to come down right by him: they will not.
      B.swoop(at.clone().setX(at.x + 2)); pt.step(3);
      const swooped = B.near(at, 28);
      const heardBy = pt.heard.slice(h0).filter((h) => /chirp|caw|gull/.test(h.name)).map((h) => h.name);
      S.remove();
      const h1 = pt.heard.length;
      pt.step(4);
      const stillQuiet = !!S.quiet;
      pt.step(40);
      const song = pt.heard.slice(h1).filter((h) => /chirp|caw/.test(h.name));
      const back = song.length ? song[0].t - pt.heard[h1 - 1 >= 0 ? h1 - 1 : 0].t : -1;
      return { before, most, swooped, quiet, heardBy, stillQuiet, after: song.length, firstSongAfter: +back.toFixed(1), gone: !S.quiet, cold: +G.chill.toFixed(2) };
    });
    t.note(birds);
    t.check('there are birds sitting near where he is put', !birds.none && birds.before > 0, birds);
    t.check('the birds near him leave and stay away while he stands there, even for seed by his feet', birds.most === 0 && birds.swooped === 0 && birds.quiet, birds);
    t.check('standing by him for 40 s you hear no bird at all', birds.heardBy.length === 0, birds);
    t.check('the quiet holds a few seconds after he goes, then song comes back', birds.stillQuiet && birds.gone && birds.after > 0, birds);

    /* ------------------------------------------------ the dog */
    const hasDogs = await t.page((pt) => pt.G.beasts.dogs.length > 0);
    if (!hasDogs) { t.note('no dogs in this age'); return; }
    // A person of the tribe in plain view of a dog, at an easy walk off: the dog takes no notice. Then he stands just there.
    const tribe = await t.page((pt) => {
      const G = pt.G, b = G.beasts;
      pt.step(8);
      for (let tries = 0; tries < 4; tries++, pt.step(6)) for (const d of b.dogs) {
        const own = d.owner;
        const who = [...G.npcs, ...G.villagers].find((n) => n !== own && n.rig.root.visible && !n.inside && !n.rig.root.userData.child
          && Math.hypot(n.pos.x - d.pos.x, n.pos.z - d.pos.z) > 7 && Math.hypot(n.pos.x - d.pos.x, n.pos.z - d.pos.z) < 28
          && G.world.nav.clearLine(d.pos.x, d.pos.z, n.pos.x, n.pos.z) && G.world.isClear(n.pos.x, n.pos.z, 0.8));
        if (!who) continue;
        const i = b.dogs.indexOf(d), s = { x: who.pos.x, z: who.pos.z }, h0 = pt.heard.length;
        let alert = 0, dist = 0;
        for (let k = 0; k < 80; k++) { pt.step(0.1); alert = Math.max(alert, d.alert); dist = Math.max(dist, Math.hypot(d.pos.x - who.pos.x, d.pos.z - who.pos.z)); }
        return { danger: b.dangers().map((p) => p.toArray().map(Math.round)), preds: G.preds.map((p) => p.kind + ':' + p.state), sieg: G.siege?.raiders?.length ?? 0, i, s, who: who.name ?? 'villager', barks: pt.heard.slice(h0).filter((h) => h.name === 'bark').length, alert: +alert.toFixed(2), dist: +dist.toFixed(1) };
      }
      return null;
    });
    t.note(tribe);
    t.check('a person of the tribe in plain view of a dog', !!tribe, tribe);
    if (!tribe) return;
    t.check('the dog takes no notice of them', tribe.barks === 0 && tribe.alert < 0.2, tribe);

    const dog = await t.page(async (pt, T) => {
      const G = pt.G, S = G.sovereignForm;
      // Where that person stood, if the dog still has it in view; otherwise open ground near its person in plain view
      // of the dog and of its person, who stays put. If this dog's person is somewhere shut in, another dog.
      let d, own, s = null;
      const sees = (x, z) => Math.hypot(x - own.pos.x, z - own.pos.z) < 24 && Math.hypot(x - own.pos.x, z - own.pos.z) > 7 && Math.hypot(x - d.pos.x, z - d.pos.z) > 9
        && G.world.isClear(x, z, 0.8) && G.world.nav.clearLine(d.pos.x, d.pos.z, x, z) && G.world.nav.clearLine(own.pos.x, own.pos.z, x, z);
      for (const i of [T.i, ...G.beasts.dogs.keys()]) {
        d = G.beasts.dogs[i]; own = d.owner; T.i = i;
        if (!own || own.inside || !own.rig.root.visible || Math.hypot(d.pos.x - own.pos.x, d.pos.z - own.pos.z) > 6) continue;
        if (sees(T.s.x, T.s.z)) { s = T.s; break; }
        for (let k = 0; k < 160 && !s; k++) { const a = (k / 32) * Math.PI * 2, r = [12, 9, 16, 20, 7.5][k / 32 | 0], x = own.pos.x + Math.sin(a) * r, z = own.pos.z + Math.cos(a) * r; if (sees(x, z)) s = { x, z }; }
        if (s) break;
      }
      if (!s) return { none: true };
      const seenAtStart = sees(s.x, s.z);
      pt.teleport(own.pos.x + 3, own.pos.z - 2);
      await S.place(s.x, pt.ground(s.x, s.z), s.z, Math.atan2(d.pos.x - s.x, d.pos.z - s.z));
      const at = S.at.clone(), h0 = pt.heard.length;
      // Judged only while it knows he is there (saw: it has had him in view in the last 3 s): round a corner it has nothing to face.
      // Its person stays where they are (talking to you, say), so what is judged is the dog.
      let near = 99, far = 0, alert = 0, faced = 0, neck = 0, n = 0;
      const o0 = own.pos.clone();
      for (let i = 0; i < 100; i++) {
        own.pos.copy(o0); own.rig.root.position.copy(o0);
        pt.step(0.1);
        near = Math.min(near, Math.hypot(d.pos.x - at.x, d.pos.z - at.z));
        far = Math.max(far, Math.hypot(d.pos.x - own.pos.x, d.pos.z - own.pos.z));
        if (i < 30 || !(d.saw > 0)) continue;
        const want = Math.atan2(at.x - d.pos.x, at.z - d.pos.z);
        n++; alert += d.alert; neck += d.rig.neck.rotation.x; faced += Math.abs(Math.atan2(Math.sin(want - d.face), Math.cos(want - d.face))) < 0.5 ? 1 : 0;
      }
      alert /= n || 1; faced /= n || 1; neck /= n || 1;
      const barks = pt.heard.slice(h0).filter((h) => h.name === 'bark').length;
      return { i: T.i, moved: +Math.hypot(s.x - T.s.x, s.z - T.s.z).toFixed(1), seen: seenAtStart, barks, near: +near.toFixed(1), fromOwner: +far.toFixed(1), alert: +alert.toFixed(2), faced: +faced.toFixed(2), neck: +neck.toFixed(2), inView: n, toast: G.done.has('dogs') };
    }, tribe);
    t.note(dog);
    t.check('a dog and its person with open ground in plain view', !dog.none, dog);
    if (dog.none) return;
    tribe.i = dog.i;
    t.check('the dog barks at him in runs', dog.barks >= 6, dog);
    t.check('it faces him, squared up, head low', dog.inView >= 20 && dog.faced > 0.6 && dog.alert > 0.8 && dog.neck > 0.1, dog);
    t.check('it keeps a few metres off him and stays by its owner', dog.near > 3 && dog.fromOwner < 12, dog);
    await t.shot('dog-barks', 'A dog squared up to Sovereign, barking, its owner behind it', { focus: `dog:${tribe.i}`, angle: 1.2, dist: 7, height: 2.2, aim: 0.5 });
    await t.shot('dog-him', 'Sovereign standing, the dog barking at him from beside its owner', { focus: 'sovereign', angle: 2.6, dist: 9, height: 2.4, aim: 0.8 });

    const gone = await t.page((pt, i) => {
      const G = pt.G, d = G.beasts.dogs[i];
      G.sovereignForm.remove();
      pt.step(4);
      const h0 = pt.heard.length;
      pt.step(8);
      return { barks: pt.heard.slice(h0).filter((h) => h.name === 'bark').length, alert: +d.alert.toFixed(2) };
    }, tribe.i);
    t.note(gone);
    t.check('it stops once he is gone', gone.barks === 0 && gone.alert < 0.2, gone);
  },
});
export default tells(undefined);
