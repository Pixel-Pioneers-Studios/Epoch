export default {
  about: `A long talk at the fire in Epoch I with the tribe going about their day around you. Expect: nobody walks
between the camera and the face you are talking to; people go round behind, or behind the camera. (The watcher's teleport lines are this scenario putting each walker on one side of the shot.)`,
  async run(t) {
    const r = await t.page((pt) => {
      pt.newGame(); const G = pt.G; pt.setPhase(0.3);
      G.met = G.seen = G.contacted = true; G.trust = 40;
      pt.teleport(1.5, 9, Math.PI); pt.step(2); // 9 m out: at 5 m the player can land on top of someone, and then E offers nothing
      // The nearest one who will talk (walking up can end on top of someone, or they wander off: try the next).
      let n = null; const tried = [];
      for (const c of G.npcs.filter((x) => x.rig.root.visible && !x.inside).sort((a, b) => a.pos.distanceTo(G.ppos) - b.pos.distanceTo(G.ppos))) {
        pt.walkTo('npc:' + c.name, { reach: 2 }); const label = pt.interact(); pt.step(1.5);
        tried.push(`${c.name}: ${label || '(no prompt)'} at ${c.pos.distanceTo(G.ppos).toFixed(1)} m`);
        if (G.talking()) { n = G.dialogueNpc ?? c; break; }
      }
      if (!n) return { talking: false, tried };
      let inShot = 0, worst = 0, who = new Set(), nearer = 0; const nearWho = new Set(); const v = G.ppos.clone();
      // Every few seconds, somebody is sent from one side of the shot to the other.
      const others = G.npcs.filter((o) => o !== n && o.rig.root.visible && !o.inside && o.role !== 'firekeeper');
      const across = (o, i) => {
        const c = G.camera.position, mx = (c.x + n.pos.x) / 2, mz = (c.z + n.pos.z) / 2, lx = n.pos.x - c.x, lz = n.pos.z - c.z, l = Math.hypot(lx, lz) || 1;
        const side = i % 2 ? 1 : -1, px = (-lz / l) * 5 * side, pz = (lx / l) * 5 * side;
        o.task = 'wander'; o.gawk = 0; o.wait = 0;
        o.pos.set(mx + px, o.pos.y, mz + pz);
        o.target = o.pos.clone().set(mx - px, 0, mz - pz);
      };
      for (let i = 0; i < 400; i++) {
        if (i % 50 === 0 && others.length) across(others[(i / 50) % others.length], i / 50);
        pt.step(0.1);
        if (!G.talking()) { pt.interact(); pt.step(0.5); }
        const c = G.camera.position, b = n.pos, lx = b.x - c.x, lz = b.z - c.z, ll = lx * lx + lz * lz;
        for (const o of G.npcs) {
          if (o === n || !o.rig.root.visible || o.inside) continue;
          const k = ((o.pos.x - c.x) * lx + (o.pos.z - c.z) * lz) / ll;
          if (k <= 0.05 || k >= 0.95) continue;
          const d = Math.hypot(o.pos.x - (c.x + lx * k), o.pos.z - (c.z + lz * k));
          if (d < 0.4) { inShot += 0.1; who.add(o.name); worst = Math.max(worst, 0.4 - d); }
        }
        // Anyone nearer the camera than the speaker and inside the frame (head or hips on screen) crowds the shot.
        G.camera.updateMatrixWorld();
        const sd = Math.hypot(n.pos.x - c.x, n.pos.z - c.z);
        for (const o of G.npcs) {
          if (o === n || !o.rig.root.visible || o.inside) continue;
          if (Math.hypot(o.pos.x - c.x, o.pos.z - c.z) >= sd - 0.7) continue; // beside the speaker is fine; well in front is not
          const on = [0.9, 1.5].some((h) => { v.set(o.pos.x, o.pos.y + h, o.pos.z).project(G.camera); return v.z < 1 && Math.abs(v.x) < 0.85 && Math.abs(v.y) < 0.95; });
          if (on) { nearer += 0.1; nearWho.add(o.name); }
        }
      }
      return { talking: true, with: n.name, inShot: +inShot.toFixed(1), who: [...who], nearerInFrame: +nearer.toFixed(1), nearWho: [...nearWho] };
    });
    t.note(r);
    t.check('a talk opened', r.talking, r);
    t.check('nobody stands in the shot for more than a second in 40', r.inShot <= 1, r);
    t.check('nobody nearer than the speaker lingers in the frame (over 3 s in 40)', r.nearerInFrame <= 3, r);
    await t.shot('end', 'After 40 s of talk at the fire (game camera)');
  },
};
