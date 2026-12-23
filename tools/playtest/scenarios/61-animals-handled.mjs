/** What the words say about the animals has to be seen: feet on the ground, the yoke laid by somebody, the herder counting; and hitting one is felt. */
export default {
  about: `Animals handled close up. Expect: at a walk every animal has feet on the ground that stay where they were put; the driver goes out to
the oxen, brings them in and lays the yoke; the herder counts on their fingers and later touches a hand to their heart; hitting a goat, a dog or an
ox makes it cry out and somebody shout at you.`,
  async run(t) {
    /* ------------------------------------------------ feet */
    const feet = await t.page((pt) => {
      pt.resume(3); pt.setPhase(0.2); const m = pt.G.beasts.flock.pasture; pt.teleport(m.x, m.z); pt.step(1);
      const kinds = ['ox', 'goat', 'dog', 'trot'], names = pt.gallery(kinds.map((kind) => (kind === 'trot' ? { kind: 'dog', pose: 'trot' } : { kind, pose: 'walk' }))), out = {};
      kinds.forEach((kind, n) => {
        const e = pt.extra.find((x) => x.name === names[n]), root = e.root, v = root.position.clone(), sets = [[], [], [], []], sp = { ox: 1.15, trot: 2.2 }[kind] ?? 1.2;
        let mesh; root.traverse((o) => { if (o.isSkinnedMesh && !o.name.endsWith('_lo') && (!mesh || o.geometry.attributes.position.count > mesh.geometry.attributes.position.count)) mesh = o; });
        const local = (i) => { mesh.getVertexPosition(i, v); mesh.localToWorld(v); root.worldToLocal(v); return v; };
        const bones = ['frontLowerL', 'frontLowerR', 'backLowerL', 'backLowerR'].map((b) => mesh.skeleton.bones.findIndex((o) => o.name.replace(/[._]/g, '') === b));
        const si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, pos = mesh.geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) { let top = 0; for (let k = 1; k < 4; k++) if (sw.getComponent(i, k) > sw.getComponent(i, top)) top = k; const l = bones.indexOf(si.getComponent(i, top)); if (l >= 0) sets[l].push(i); }
        root.updateMatrixWorld(true); const sole = sets.map((set) => { const y = Math.min(...set.map((i) => local(i).y)); return set.filter((i) => local(i).y < y + 0.025); });
        for (let f = 0; f < 120; f++) e.anim(f / 60, 1 / 60);
        const s = root.scale.x, lows = [], most = [0, 0, 0, 0], least = [9, 9, 9, 9]; const held = [0, 0, 0, 0]; let was = null, air = 0, deep = 0, hind = 0;
        for (let f = 120; f < 300; f++) {
          e.anim(f / 60, 1 / 60); root.updateMatrixWorld(true);
          const now = sets.map((set, n) => { let y = 9, z = 0, c = 0; for (const i of set) y = Math.min(y, local(i).y); for (const i of sole[n]) { z += local(i).z; c++; } return { y: y * s, z: (z / c) * s }; });
          now.forEach((q, i) => { most[i] = Math.max(most[i], q.y); least[i] = Math.min(least[i], q.y); });
          const low = Math.min(...now.map((q) => q.y)); lows.push(low); if (low > 0.02) air++; if (low < -0.04) deep++; if (Math.min(now[2].y, now[3].y) > 0.03) hind++;
          // Held: near the ground and going back exactly as fast as the animal goes on. A foot just leaving is low too, and moving, so height alone won't do.
          if (was) now.forEach((q, i) => { if (q.y < 0.03 && Math.abs((q.z - was[i].z) * 60 + sp) < sp * 0.2) held[i]++; });
          was = now;
        }
        const cm = (x) => +(x * 100).toFixed(1);
        out[kind] = { verts: sets.map((x) => x.length), least: least.map(cm), most: most.map(cm), air, deep, hind, held: held.map((n) => +(n / 179).toFixed(2)), sp, low: [cm(Math.min(...lows)), cm(Math.max(...lows))] };
      });
      return out;
    });
    for (const [k, f] of Object.entries(feet)) {
      t.check(`${k}: hind and front feet all come down, and one is always down`, f.verts.every((n) => n > 5) && f.least.every((y) => y < 2) && (k === 'trot' ? f.air < 40 : !f.air && f.hind < 18), f);
      // The part of each step a foot should be down (BEAST duty, TROT in src/models.ts), less a little for the ends.
      const duty = { ox: 0.6, goat: 0.58, dog: 0.52, trot: 0.4 }[k];
      t.check(`${k}: none sinks in, and each stays where it is put for its whole step`, !f.deep && f.held.every((n) => n > duty - 0.1), f);
      await t.film(`walk-${k}`, `${k}, walking on the spot`, { focus: k === 'trot' ? 'gallery:dog:trot' : `gallery:${k}:walk`, frames: 8, every: 0.12, cols: 4, angle: 1.57, dist: k === 'ox' ? 4.5 : 2.4, height: k === 'ox' ? 1.1 : 0.6 });
    }
    /* ------------------------------------------------ the yoke */
    const yoke = await t.page((pt) => {
      pt.resume(3); const G = pt.G, b = G.beasts; pt.setPhase(0.1); pt.step(3); G.npcSpeaksFirst = () => {}; for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(1); }
      G.met = true; G.askT = 1e9; pt.setPhase(0.1); if (!G.carts.length) { const p = G.openSpot(G.store.pos, 5, 12) ?? G.store.pos; G.placeCart(p.x, p.z); }
      const T = b.team, said = () => pt.toasts.some((x) => JSON.stringify(x).includes('lay a yoke')), gap = (o) => Math.hypot(o.pos.x - b.driver.pos.x, o.pos.z - b.driver.pos.z);
      pt.teleport(T.pos.x + 7, T.pos.z + 3);
      const early = pt.until(() => said(), 60), near = Math.min(...b.oxen.map(gap)), rest = b.oxen.map((o, i) => +Math.hypot(o.pos.x - T.rest[i].x, o.pos.z - T.rest[i].z).toFixed(1));
      const lay = pt.until(() => T.lay > 1, 70); return { told: early, near: +near.toFixed(1), rest, lay, by: +Math.min(...b.oxen.map(gap)).toFixed(1), tip: +T.tip.toFixed(2), act: b.driver.work?.act, state: T.state };
    });
    t.check('the driver is with the oxen when we are told they are brought up', yoke.told >= 0 && yoke.near < 2.6 && yoke.rest.every((x) => x < 1), yoke);
    t.check('and is at the yoke, hands up, as it goes on', yoke.lay >= 0 && yoke.by < 2 && yoke.act === 'build', yoke);
    await t.shot('yoke', 'The yoke goes on', { focus: 'ox:1', dist: 5.5, height: 3.4, angle: -0.6 });
    const off = await t.page((pt) => ({ s: pt.until(() => pt.G.beasts.team.state === 'toField', 30) }));
    t.check('then they set off', off.s >= 0, off);
    /* ------------------------------------------------ blows */
    const hit = await t.page((pt) => {
      const G = pt.G, b = G.beasts, out = {};
      for (const kind of ['goats', 'dogs', 'oxen']) {
        const h = b.herder.pos, a = [...b[kind]].sort((p, q) => (kind === 'goats' ? Math.hypot(p.pos.x - h.x, p.pos.z - h.z) - Math.hypot(q.pos.x - h.x, q.pos.z - h.z) : 0))[0]; b.scoldT = 0; b.sign = null; const from = pt.toasts.length;
        const near = b.nearest(a.pos, b.dangers(), 25);
        // From its open side: beside a yoked pair or in a flock, the other side can be on top of the next animal, and then that one is hit.
        const room = (d) => Math.min(99, ...[...b.goats, ...b.dogs, ...b.oxen].filter((o) => o !== a).map((o) => Math.hypot(o.pos.x - a.pos.x - Math.sin(d) * 1.1, o.pos.z - a.pos.z - Math.cos(d) * 1.1)));
        const p = a.pos.clone(), dir = [1.57, -1.57].map((k) => a.face + k).sort((x, y) => room(y) - room(x))[0]; pt.teleport(p.x + Math.sin(dir) * 1.1, p.z + Math.cos(dir) * 1.1); G.yaw = G.pface = Math.atan2(a.pos.x - G.ppos.x, a.pos.z - G.ppos.z);
        const got = b.struck((q) => G.inFront(q, 2)); pt.step(0.1); const hurt = a.hurt > 0; pt.step(1.6);
        out[kind] = { got, near: !!near, hurt, moved: +Math.hypot(a.pos.x - p.x, a.pos.z - p.z).toFixed(1), said: pt.toasts.slice(from).some((x) => JSON.stringify(x).includes('Nobody here hits')) };
      }
      return out;
    });
    t.check('a goat hit runs, and somebody shouts', hit.goats.got && hit.goats.hurt && hit.goats.moved > 1.5 && hit.goats.said, hit);
    t.check('a dog hit yelps and runs', hit.dogs.got && hit.dogs.hurt && hit.dogs.moved > 1.5, hit);
    t.check('an ox hit throws its head up', hit.oxen.got && hit.oxen.hurt, hit);
    /* ------------------------------------------------ the herder's hands */
    const herd = await t.page((pt) => {
      const G = pt.G, b = G.beasts; if (G.day % 2 === 0) G.day++; b.strayDay = -1; b.goats.forEach((o) => { o.stray = null; }); pt.setPhase(0.15); pt.teleport(b.herder.pos.x + 45, b.herder.pos.z); pt.step(20);
      const o = b.goats.find((x) => x.stray); if (!o) return { none: true };
      pt.until(() => Math.hypot(o.pos.x - o.stray.x, o.pos.z - o.stray.z) < 5, 60); if (G.phase > 0.35) pt.setPhase(0.3);
      const h = b.herder; pt.teleport(h.pos.x + 3, h.pos.z + 2);
      const s = pt.until(() => b.sign?.act === 'count', 20); pt.step(1.2); return { s, act: h.work?.act, pose: +(h.pose?.act ?? 0).toFixed(2) };
    });
    t.check('the herder counts on their fingers', herd.s >= 0 && herd.act === 'count' && herd.pose > 0.5, herd);
    await t.page((pt) => { const h = pt.G.beasts.herder; pt.G.beasts.sign = { who: h, act: 'count', look: pt.G.ppos.clone(), t: 9 }; pt.step(1); pt.extra.push({ name: 'herder', root: h.rig.root, anim: () => {} }); });
    await t.film('count', 'Counting, and counting again', { focus: 'herder', frames: 8, every: 0.45, cols: 4, angle: 0.5, dist: 2.6, height: 1.5 });
    const heart = await t.page((pt) => { const b = pt.G.beasts; b.sign = { who: b.herder, act: 'heart', look: pt.G.ppos, t: 4.5 }; pt.step(1.4); return { act: b.herder.work?.act, pose: +(b.herder.pose?.act ?? 0).toFixed(2) }; });
    t.check('and touches a hand to their heart', heart.act === 'heart' && heart.pose > 0.5, heart);
    await t.shot('heart', 'A hand to the heart', { focus: 'herder', dist: 2.6, height: 1.5, angle: 0.4 });
  },
};
