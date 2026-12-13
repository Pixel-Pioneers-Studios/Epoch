export default {
  about: `Epoch IV from the start: you arrive outside the broken city wall, dig bog iron at the lake, build the bloomery,
smelt, teach an ironsmith, get a sword, and drill a soldier through the real coached lesson.
Expect: a wall with a torn gap you can walk through (and bricks you cannot), people on both sides of the story (dry
fields, no tin), a bloomery that appears where the ring of stones was, a student who copies the shield drill.`,
  query: 'epoch=4',
  async run(t) {
    await t.page((pt) => pt.step(1));
    await t.shot('arrival', 'Arrival: outside the breach, looking in (game camera, HUD)');
    await t.shot('wall', 'The breach from outside, higher up', { focus: await t.page((pt) => pt.G.siege.breach.toArray()), dist: 17, height: 7, angle: await t.page((pt) => Math.atan2(pt.G.siege.out.x, pt.G.siege.out.z) - pt.G.yaw - Math.PI) });
    await t.page((pt) => pt.step(4));
    await t.shot('overview', 'The city from above', { focus: 'fire', dist: 75, height: 50, angle: 0.8 });

    // The wall is solid; the breach is not.
    const wall = await t.page((pt) => {
      const s = pt.G.siege, b = s.breach, o = s.out, a = s.along;
      pt.teleport(b.x + a.x * 14 + o.x * 5, b.z + a.z * 14 + o.z * 5, Math.atan2(-o.x, -o.z));
      pt.hold('w', 3);
      const blocked = s.dist(pt.G.ppos) > 58;
      pt.teleport(b.x + o.x * 9, b.z + o.z * 9);
      const through = pt.walkTo([b.x - o.x * 8, 0, b.z - o.z * 8], { max: 10 });
      return { blocked, through };
    });
    t.check('you cannot walk through the wall', wall.blocked, wall);
    t.check('you can walk through the breach', wall.through >= 0, wall);

    const ore = await t.page((pt) => {
      const G = pt.G, ps = G.world.pickups.filter((p) => p.kind === 'bogiron');
      const p = ps[0], s = G.siege;
      G.askT = 1e9; // nobody comes over to talk while the checks need your hands
      pt.teleport(s.breach.x + s.out.x * 4, s.breach.z + s.out.z * 4); // the walker goes in straight lines: start outside
      const t0 = pt.walkTo([p.pos.x, p.pos.y, p.pos.z], { run: true, max: 60, reach: 1.5 });
      const prompt = pt.prompt();
      pt.interact(); pt.interact();
      return { n: ps.length, walk: t0, prompt, got: G.inv.bogiron };
    });
    t.check('bog ore can be reached from the breach and dug', ore.got >= 1, ore);
    await t.shot('bog', 'Digging bog ore by the lake: game camera');

    const made = await t.page((pt) => {
      const G = pt.G;
      Object.assign(G.inv, { bogiron: 8, stick: 20, clay: 3 });
      G.met = G.contacted = G.seen = true; G.trust = 80;
      const s = G.siege.site, f = G.world.firePos;
      const dx = f.x - s.x, dz = f.z - s.z, d = Math.hypot(dx, dz);
      pt.teleport(s.x + dx / d * 2, s.z + dz / d * 2, Math.atan2(-dx, -dz));
      pt.step(0.3);
      const a = pt.interact(); pt.step(2); G.closeDialogue(); G.npcs.forEach((n) => { if (n.task === 'approach') n.task = 'wander'; });
      const b = pt.interact(); pt.step(0.5);
      return { a, b, built: G.bloomBuilt, bloomed: G.bloomed, iron: G.inv.iron };
    });
    t.check('bloomery built and first bloom smelted', made.built && made.bloomed && made.iron === 1, made);
    await t.shot('bloomery', 'The bloomery: game camera');

    const lesson = await t.page((pt) => {
      const G = pt.G;
      const teach = (skill, n) => {
        n.task = 'wander'; G.unshelter(n);
        n.pos.set(G.ppos.x + 1.6, 0, G.ppos.z + 0.6); pt.prevPos.clear(); // put there by us, not a jump
        G.startLesson(n, skill);
        pt.step(0.5);
        pt.until(() => G.npcs.includes(n) && n.pos.distanceTo(G.ppos) < 3, 5);
        G.closeDialogue(); pt.step(0.1);
        const p = pt.interact();
        pt.until(() => G.lesson?.stage === 'practice', 10);
        return p;
      };
      const coach = () => {
        for (let i = 0; i < 2000 && G.lesson; i++) {
          const L = G.lesson;
          if (L.stage === 'practice' && Math.abs(G.marker(L) - L.zone) < G.zoneWidth(L) * 0.3) pt.press('e');
          else pt.step(1 / 60);
        }
      };
      const free = G.npcs.filter((n) => n.role === 'none');
      const p1 = teach('forge', free[0]);
      coach();
      pt.step(1);
      const p2 = pt.interact();
      pt.step(1);
      window.__coach = coach; window.__teach = teach;
      const f = G.world.firePos;
      const b = G.siege.breach, o = G.siege.out;
      pt.teleport(b.x - o.x * 8, b.z - o.z * 8, 0.5); // open ground, for the pictures
      free[1].rig.root.visible = false; pt.step(0.02); free[1].rig.root.visible = true;
      const p3 = teach('shield', free[1]);
      return { p1, p2, p3, smith: free[0].role, armed: G.armed, stage: G.lesson?.stage };
    });
    t.check('taught an ironsmith by hand', lesson.smith === 'ironsmith', lesson);
    t.check('forged the sword', lesson.armed, lesson);
    t.check('a shield lesson reaches practice', lesson.stage === 'practice', lesson);
    await t.film('drill', 'The student drilling behind a shield: thrusts out and back', { focus: await t.page((pt) => 'npc:' + pt.G.lesson.student.name), frames: 8, every: 0.2, dist: 4, height: 1.5, angle: 1.0 });
    await t.page(() => window.__coach());
    const sold = await t.page((pt) => pt.G.siege.soldiers().map((n) => ({ name: n.name, drilled: n.drilled, held: n.held })));
    t.check('they are a soldier now', sold.length === 1 && sold[0].held === 'ironspear', sold);
    // You, with sword and shield.
    await t.page((pt) => { // the sword in hand (not the leftover iron), and nobody between you and the camera
      const G = pt.G, b = G.siege.breach, o = G.siege.out;
      G.inv.iron = G.inv.bogiron = 0; G.refreshHeld();
      pt.teleport(b.x + o.x * 14, b.z + o.z * 14, Math.atan2(o.x, o.z)); pt.step(0.5);
    });
    await t.film('block', 'You raising the shield (hold R), then a sword stroke', { focus: await t.page((pt) => { pt.G.input.down.add('r'); return 'player'; }), frames: 4, every: 0.15, dist: 4, height: 1.5, angle: 0.8 });
    await t.page((pt) => { pt.G.input.down.delete('r'); pt.step(0.3); pt.G.attackQueued = true; pt.step(1 / 60); });
    await t.film('swing', 'Your sword stroke', { focus: 'player', frames: 8, every: 0.05, dist: 4, height: 1.6, angle: -2.2 });
    await t.page((pt) => pt.step(40));
    const s = await t.state();
    t.note(s.npcs);
  },
};
