/** Sovereign in Epoch I (sovereign1.ts): the gate's flicker, the three traces, the figure on the ridge who cannot be reached. */
export default {
  about: `Epoch I, the tribe has fire. Expect: on the night of day 2, out on the far slope, a ring of cold light like your gate opens,
stutters and closes; the people by the fire stand and stare at it, and one says so. Each morning after, one trace, never laid
where you are looking: a burnt ring where the gate was, boot prints that come to the edge of the firelight and go back, a deer
killed with one straight cut and not eaten. Someone of the tribe finds each, crouches over it and comes to tell you; walking up
to one tells you what it is. At dusk on day 5 (no raid that day) a still figure stands some 50-90 m out on open ground (sky or open grass behind him, never trees), in the last light of late dusk, facing the fire, the birds
leave the camp and stop singing, and he stands through dusk without a twitch. Run at him and he is gone well before you get there.`,
  async run(t) {
    await t.page(async (pt) => {
      if (pt.G.mode === 'title' || !pt.G.npcs.length) pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = G.everLit = G.fireLit = G.fireBuilt = true; G.fuel = 100; G.food = 80; G.arrival = null; G.askT = 1e9; G.hp = 1e6;
      G.trust = 70;
      const ap = G.approach.bind(G); G.apLog = []; G.approach = (n, a) => { G.apLog.push(`${pt.t.toFixed(1)} ${n.name}: ${(a ?? '').slice(0, 40)}`); ap(n, a); };
      G.preds.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {}; // the raids have their own scenarios (38-fights); here nothing else comes down off the ridge
      G.day = 2;
      await G.sovereignForm.place(0, 0, 0); G.sovereignForm.remove(); // his models, before anything is judged
      pt.teleport(G.world.firePos.x + 1, G.world.firePos.z + 4);
      pt.setPhase(0.3);
      pt.step(2);
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(1); }
    });

    /* ------------------------------------------------ the flicker */
    const fl = await t.page((pt) => {
      const G = pt.G, S = G.signs1, s = S.where();
      const before = S.plan().flicker;
      pt.setPhase(0.66); pt.step(3);
      const early = S.plan().flicker;      // not by day
      pt.teleport(s.fire.x + 1.5, s.fire.z + 1.5, Math.atan2(s.gate.x - s.fire.x, s.gate.z - s.fire.z));
      G.pface = G.yaw = Math.atan2(s.gate.x - s.fire.x, s.gate.z - s.fire.z);
      pt.setPhase(0.77);
      const t0 = pt.t;
      pt.until(() => S.flickering, 4);
      const at = pt.t - t0;
      pt.step(1.9);
      const scale = S.flickering ? +G.outdoor.children.find((o) => o.children.some((c) => c.isPointLight))?.scale.x.toFixed(2) : 0;
      const staring = G.npcs.filter((n) => n.task === 'errand' && n.errand?.look?.distanceTo(s.gate) < 1).map((n) => n.name);
      return { before, early, flick: S.plan().flicker, at: +at.toFixed(1), scale, staring, toast: pt.toasts.slice(-2).map((x) => x.text), gate: s.gate.toArray(), fireDist: Math.round(s.gate.distanceTo(s.fire)) };
    });
    t.note(fl);
    await t.shot('flicker', 'Night: far out on the slope his gate stutters open, cold light in the dark', { focus: fl.gate.map((v, i) => i === 1 ? v + 1.5 : v), dist: 22, height: 2, angle: 0, aim: 0.5 });
    t.check('the gate flickers on the night of day 2, not before', fl.before < 0 && fl.early < 0 && fl.flick === 2, fl);
    t.check('it is in sight of the fire, on the far slope', fl.fireDist > 50, fl);
    t.check('the people by the fire stand and stare at it', fl.staring.length >= 2, fl);
    t.check('you are told what it looked like', fl.toast.some((x) => /your gate/.test(x)), fl);
    const gone = await t.page((pt) => { pt.step(6); const G = pt.G; return { flickering: G.signs1.flickering, told: pt.toasts.slice(-3).map((x) => x.text).filter((x) => /sky-hole/i.test(x)).length, again: (pt.step(20), G.signs1.flickering) }; });
    t.check('it closes, and does not come back that night', !gone.flickering && !gone.again, gone);
    t.check('somebody by the fire says what they saw', gone.told > 0, gone);

    /* ------------------------------------------------ the traces, one a morning */
    for (const [day, k, see, tell] of [[3, 'ring', /burnt ring/i, /ring|Hot sky/], [4, 'prints', /Prints/, /Feet came|Not foot/], [5, 'kill', /not eaten/, /deer|One cut/]]) {
      const laid = await t.page((pt, [day, k]) => {
        const G = pt.G, S = G.signs1;
        pt.setPhase(0.99); pt.step(0.5);
        if (G.day !== day) G.day = day;
        for (const n of G.npcs) if (n.task === 'errand') { n.task = 'wander'; n.errand = null; }
        // Looking straight at where it goes, from close enough to see: it is not put there.
        const at = S.at(k);
        pt.teleport(at.x + 22, at.z, -Math.PI / 2);
        G.yaw = Math.atan2(at.x - G.ppos.x, at.z - G.ppos.z);
        pt.setPhase(0.1);
        pt.step(4);
        const watched = S.props.has(k);
        // Turned away: it is.
        // (It also waits while one of the tribe stands right by the spot: give them time to walk on. And one of them may come
        // up and talk to you, which turns you to face them, and the prints lie behind them to the west: so the place is in
        // view for as long as the talk is open. Leave the talk, as a player would, and turn away again.)
        G.yaw += Math.PI; pt.step(3);
        let talks = 0;
        for (let i = 0; i < 40 && !S.props.has(k); i++) {
          if (G.talking()) { talks++; pt.say('escape'); pt.step(0.6); G.pface = G.yaw = Math.atan2(G.ppos.x - at.x, G.ppos.z - at.z); }
          pt.step(1);
        }
        const by = G.npcs.filter((n) => !n.inside && n.pos.distanceTo(at) < 8).map((n) => `${n.name} ${n.task} ${n.pos.distanceTo(at).toFixed(1)}`);
        return { watched, laid: S.props.has(k), day: S.dayOf(k), by, talks, phase: +G.phase.toFixed(2), you: +Math.hypot(at.x - G.ppos.x, at.z - G.ppos.z).toFixed(1), others: ['ring', 'prints', 'kill'].filter((o) => S.props.has(o)) };
      }, [day, k]);
      t.note({ k, ...laid });
      t.check(`the ${k} is laid on day ${day}, and not while you are looking at the place`, !laid.watched && laid.laid && laid.day === day, laid);
      // One of the tribe goes out; for the ring, stop the clock while they crouch over it so the picture can show them.
      const out = await t.page((pt, k) => {
        const G = pt.G, S = G.signs1;
        // You go back to the fire; one of the tribe finds it.
        pt.teleport(S.where().fire.x + 2, S.where().fire.z + 5);
        let finder = null, squat = false;
        const n0 = pt.toasts.length;
        for (let i = 0; i < 160 && !G.done.has(`sov1:told:${k}`); i++) {
          pt.step(0.5);
          const n = G.npcs.find((n) => n.task === 'errand' && n.errand?.squat && n.errand.look === S.at(k));
          if (n) { finder ??= n.name; squat ||= n.pos.distanceTo(S.at(k)) < 3.5; }
          if (k === 'ring' && squat) break;
        }
        window.__fs = { finder, squat, n0 };
        return { finder, squat };
      }, k);
      if (k === 'ring') await t.shot('ring-found', 'The burnt ring on the far slope, somebody of the tribe come out to it, looking at it', { focus: await t.page((pt) => pt.G.signs1.at('ring').toArray()), dist: 7, height: 3.2, angle: 0.6 });
      const told = await t.page((pt, k) => {
        const G = pt.G, S = G.signs1;
        let { finder, squat, n0 } = window.__fs;
        for (let i = 0; i < 160 && !G.done.has(`sov1:told:${k}`); i++) {
          pt.step(0.5);
          const n = G.npcs.find((n) => n.task === 'errand' && n.errand?.squat && n.errand.look === S.at(k));
          if (n) { finder ??= n.name; squat ||= n.pos.distanceTo(S.at(k)) < 3.5; }
        }
        let ask = null;
        for (let i = 0; i < 60 && !ask && G.done.has(`sov1:told:${k}`) && !pt.toasts.slice(n0).some((x) => x.text.includes(`${finder} crouches`)); i++) {
          pt.step(0.5); ask = G.npcs.find((n) => n.task === 'approach')?.ask ?? (G.talking() ? 'talk:' + (document.querySelector('#dialogue')?.textContent ?? '') : null);
        }
        const lookers = G.npcs.filter((n) => n.task === 'errand' && n.errand?.look === S.at(k)).length;
        const fn = G.npcs.find((n) => n.name === finder); return { ap: G.apLog.slice(-2), t: pt.t.toFixed(1), fin: fn && [fn.task, fn.pos.distanceTo(G.ppos).toFixed(0), fn.errand?.t, G.dialogueNpc?.name], told: G.done.has(`sov1:told:${k}`), finder, squat, ask, lookers, murmur: pt.toasts.slice(n0).map((x) => x.text).slice(-3) };
      }, k);
      t.note(told);
      t.check(`somebody of the tribe goes out, crouches over the ${k}, and comes to tell you`, told.told && told.squat && (tell.test(told.ask ?? '') || told.murmur.some((x) => tell.test(x))), told);
      const found = await t.page((pt, k) => {
        const G = pt.G, S = G.signs1;
        for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
        const at = S.at(k);
        pt.teleport(at.x + 14, at.z + 3);
        G.yaw = Math.atan2(at.x - G.ppos.x, at.z - G.ppos.z);
        pt.walkTo([at.x, at.y, at.z], { reach: 3 });
        pt.step(0.5);
        return { found: G.done.has(`sov1:found:${k}`), toast: pt.toasts.slice(-3).map((x) => x.text) };
      }, k);
      t.check(`walking up to the ${k} you see what it is`, found.found && found.toast.some((x) => see.test(x)), found);
      if (k === 'prints') await t.shot('prints', 'Boot prints, square heels and chevron tread, coming up to the camp and going back', { focus: await t.page((pt) => pt.G.signs1.at('prints').toArray()), dist: 3.2, height: 2.6, angle: 0.5 });
      if (k === 'kill') await t.shot('kill', 'A deer lying on its side, a dark stain under its neck, untouched', { focus: await t.page((pt) => { const h = pt.G.signs1.props.get('kill').getObjectByName('head'); const v = h.getWorldPosition(h.position.clone()); return [v.x, v.y, v.z]; }), dist: 2.2, height: 1.6, angle: 2.4, aim: 0 });
    }

    /* ------------------------------------------------ on the ridge */
    const plan = await t.page((pt) => pt.G.signs1.plan());
    t.note(plan);
    t.check('he stands on the ridge no oftener than every fourth day, and never on a raid day (even days)', plan.nextSight === 5 && plan.nextSight % 2 === 1, plan);
    const eye = await t.page(async (pt) => {
      const G = pt.G, S = G.signs1, s = S.where();
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      for (const n of G.npcs) if (n.task === 'errand' || n.task === 'approach') { n.task = 'wander'; n.errand = null; n.ask = null; }
      // At the fire, looking away from the ridge, at dusk.
      pt.teleport(s.fire.x + 2, s.fire.z + 3, Math.atan2(s.fire.x - s.ridge.x, s.fire.z - s.ridge.z));
      G.yaw = Math.atan2(s.fire.x - s.ridge.x, s.fire.z - s.ridge.z);
      G.fuel = 100; G.fireLit = true;
      pt.setPhase(0.5); pt.step(2);
      const early = S.standing;
      G.litNight = false; // so the first fire-night toast would be due tonight, if he did not take the night
      pt.setPhase(0.64);
      pt.until(() => S.standing, 6);
      for (let i = 0; i < 20 && !G.sovereignForm.at; i++) await new Promise((r) => setTimeout(r, 100));
      pt.step(0.5);
      const placed = !!G.sovereignForm.at;
      // Turn to the ridge.
      G.yaw = Math.atan2(s.ridge.x - G.ppos.x, s.ridge.z - G.ppos.z);
      const camp = s.fire.clone();
      const birds0 = G.birds.near(camp, 40);
      const at0 = G.sovereignForm.at?.clone(), rig = G.sovereignForm.rig;
      const pose0 = rig ? [rig.armL.rotation.x, rig.armR.rotation.x, rig.body.position.y].map((v) => +v.toFixed(4)) : null;
      G.pface = G.yaw;
      pt.step(4);
      const staring = G.npcs.filter((n) => n.task === 'errand' && n.errand?.look?.distanceTo(s.ridge) < 2).length;
      // How tall he stands on your screen from beside the fire, as a share of its height (he was a speck at 96 m).
      G.draw(true);
      const foot = at0 ? at0.clone().project(G.camera) : null, head = at0 ? at0.clone().setY(at0.y + 1.8).project(G.camera) : null;
      const tall = foot ? +((head.y - foot.y) / 2).toFixed(3) : 0, onScreen = !!foot && Math.abs(foot.x) < 0.9 && Math.abs(head.y) < 0.9;
      G._sight = { early, placed, camp, birds0, at0, rig, pose0, staring, tall, onScreen };
      // Where your view is from in play (the camera just behind and above your head), to take the picture from there.
      const c = G.camera.position;
      return { ridge: s.ridge.toArray(), back: s.ridgeBack, d: Math.hypot(s.ridge.x - c.x, s.ridge.z - c.z), dy: c.y - s.ridge.y, angle: Math.atan2(c.x - s.ridge.x, c.z - s.ridge.z) - (G.yaw + Math.PI) };
    });
    t.note(eye);
    // From where your view is at the fire (the game's own camera), looking straight at him.
    await t.shot('ridge-dusk', 'From where you stand at the fire, late dusk: a still figure out on the open slope, nothing but grass or sky behind him', { focus: eye.ridge, angle: eye.angle, dist: eye.d, height: eye.dy, aim: 1.0 });
    await t.shot('ridge-dusk-wide', 'Over your shoulder at the fire: the camp, and him far out on the slope; no names floating in the air', { focus: 'player', angle: Math.PI + 0.25, dist: 3.5, height: 2.0, aim: 1.6 });
    await t.shot('ridge-close', 'Him on the ridge at dusk, facing the camp, too clean', { focus: 'sovereign', dist: 5, height: 1.9, angle: 0.4, aim: 1.2 });
    const sight = await t.page((pt) => {
      const G = pt.G, S = G.signs1, s = S.where();
      const { early, placed, camp, birds0, at0, rig, pose0, staring, tall, onScreen } = G._sight;
      const h0 = pt.heard.length, qlog = [];
      for (let i = 0; i < 26; i++) { pt.step(1); const q = G.sovereignForm.quiet; qlog.push(q ? Math.round(Math.hypot(G.camera.position.x - q.at.x, G.camera.position.z - q.at.z) - q.r) : 'none'); }
      const pose1 = rig ? [rig.armL.rotation.x, rig.armR.rotation.x, rig.body.position.y].map((v) => +v.toFixed(4)) : null;
      const songs = pt.heard.slice(h0).filter((h) => /chirp|caw/.test(h.name)), song = songs.length, songAt = songs.map((h) => [h.name, h.at && Math.round(Math.hypot(h.at.x - s.fire.x, h.at.z - s.fire.z)), +(h.t).toFixed(1)]);
      return {
        early, placed, dist: Math.round(s.ridge.distanceTo(s.fire)), birds0, songAt, qlog: qlog.join(','), t0: pt.heard[h0 - 1]?.t, birdsAfter: G.birds.near(camp, 30), song,
        moved: at0 && G.sovereignForm.at ? +at0.distanceTo(G.sovereignForm.at).toFixed(3) : -1, still: JSON.stringify(pose0) === JSON.stringify(pose1),
        staring, tall, onScreen,
        toast: pt.toasts.slice(-3).map((x) => x.text), standing: S.standing, phase: +G.phase.toFixed(3), night: G.isNight(),
        fireNight: pt.toasts.slice(-6).map((x) => x.text).filter((x) => /holds no terror|banks up the fire|tells a story|fire cracks/.test(x)),
      };
    });
    t.note(sight);
    t.check('he is not there before dusk, and is there at dusk on day 5', !sight.early && sight.placed, sight);
    // Out past where he lets you come (45 m): far enough that he can't be reached, near enough to read as a man.
    t.check('far off: well out past the firelight, beyond where he lets you come', sight.dist > 50, sight);
    t.check('from the fire he reads as a man standing: in view and at least 1/40 of the screen tall', sight.onScreen && sight.tall >= 0.025, sight);
    t.check('you see him and are told; the tribe turn and stare', sight.toast.some((x) => /somebody is standing/.test(x)) && sight.staring >= 2, sight);
    t.check('he does not move at all', sight.moved === 0 && sight.still && sight.standing, sight);
    t.check('the birds at the camp leave and stop singing', sight.birdsAfter === 0 && sight.song === 0, sight);
    t.check('behind him from the camp is sky or open grass, not the dark of trees', eye.back !== 'trees', eye);
    t.check('night falls while he stands, and the fire-night toast ("the dark holds no terror") waits for a night without him', sight.night && sight.fireNight.length === 0, sight);

    const chase = await t.page((pt) => {
      const G = pt.G, S = G.signs1, s = S.where();
      let near = 1e9, goneAt = -1;
      const I = G.input;
      const stood = S.standing;
      pt.setPhase(0.65); // still dusk as you set off (the wait for the birds ran the clock on)
      I.down.add('w'); I.down.add('shift');
      for (let i = 0; i < 60 * 45; i++) {
        G.yaw = Math.atan2(s.ridge.x - G.ppos.x, s.ridge.z - G.ppos.z);
        pt.tick();
        const at = G.sovereignForm.at, d = Math.hypot(s.ridge.x - G.ppos.x, s.ridge.z - G.ppos.z);
        if (at) near = Math.min(near, d);
        else if (goneAt < 0) goneAt = d;
        if (d < 4) break;
      }
      I.down.delete('w'); I.down.delete('shift');
      pt.step(1);
      return { stood, near: +near.toFixed(1), goneAt: +goneAt.toFixed(1), reached: Math.hypot(s.ridge.x - G.ppos.x, s.ridge.z - G.ppos.z) < 9, crest: G.done.has('sov1:crest'), standing: S.standing, toast: pt.toasts.slice(-2).map((x) => x.text) };
    });
    t.note(chase);
    t.check('run at him and he is gone well before you get there', chase.stood && chase.goneAt > 20 && chase.near > 20 && !chase.standing, chase);
    t.check('where he stood there is nobody, and nothing to show for it', chase.reached && chase.crest && chase.toast.some((x) => /Nobody/.test(x)), chase);
    const later = await t.page((pt) => { const G = pt.G; pt.step(8); return { quiet: !!G.sovereignForm.quiet, over: !!G.sovereignForm.quietOver }; });
    t.check('the quiet lifts a little after he has gone', !later.quiet && !later.over, later);
  },
};
