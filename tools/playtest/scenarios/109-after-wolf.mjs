/** After the first wolf: the compass shows the way to the tribe, all the way home. */
export default {
  about: `Epoch I, after the black wolf is driven off the slope. Expect: while the one you saved walks you home, the
compass's goal mark points toward the tribe's fire and is far enough off to be shown (more than 4 m). Talking to them
counts as meeting the tribe, so before this fix the mark had already moved on to the next goal (sticks).`,
  async run(t) {
    const r = await t.page((pt) => {
      pt.newGame(true); pt.tutorial(true); const G = pt.G; G.hp = 100; G.dead = false; G.npcSpeaksFirst = () => {};
      pt.until(() => G.days.hunt === 'attack', 60);
      const n = G.days.victim, f = G.world.firePos;
      pt.teleport(n.pos.x + 3, n.pos.z + 1, Math.atan2(-3, -1));
      pt.step(0.5);
      const p = G.preds.find((o) => G.days.lone(o));
      p.state = 'flee'; p.target = null;
      pt.until(() => G.days.hunt !== 'attack', 5);
      // What the compass would show: the goal's label, how far, and how far off the way to the fire it points.
      const look = () => {
        const g = G.goal(); if (!g) return null;
        const a = Math.atan2(g.pos.x - G.ppos.x, g.pos.z - G.ppos.z), b = Math.atan2(f.x - G.ppos.x, f.z - G.ppos.z);
        const off = Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
        return { label: g.label, d: Math.hypot(g.pos.x - G.ppos.x, g.pos.z - G.ppos.z), off };
      };
      const tally = (k) => ({ k, n: 0, shown: 0, toward: 0, labels: {} });
      const lead = tally('lead');
      const add = (s) => {
        const l = look(); s.n++;
        if (!l) return;
        s.labels[l.label] = (s.labels[l.label] ?? 0) + 1;
        if (l.d > 4) s.shown++;
        if (l.d > 4 && l.off < 0.8) s.toward++;
      };
      const after = G.days.hunt;
      // Hear them out, take the first answer, and go with them, a few steps behind, at their pace.
      pt.until(() => n.lie <= 0, 8);
      // Close by, they speak first (Days.updateHunt): take the first answer, then go with them.
      pt.teleport(n.pos.x + 1.5, n.pos.z, Math.atan2(-1.5, 0));
      const asked = pt.until(() => G.talking(), 6); pt.step(0.2);
      pt.say(1); pt.step(0.3); if (G.talking()) { pt.say(1); pt.step(0.3); }
      const led = G.days.hunt;
      for (let s = 0; s < 70 && G.days.hunt === 'lead'; s += 0.5) {
        pt.step(0.5);
        const dx = n.pos.x - G.ppos.x, dz = n.pos.z - G.ppos.z, d = Math.hypot(dx, dz);
        if (d > 3) pt.teleport(G.ppos.x + (dx / d) * (d - 3), G.ppos.z + (dz / d) * (d - 3), Math.atan2(dx, dz));
        if (G.days.hunt === 'lead') add(lead);
      }
      const told = G.days.hunt === 'over' && G.met; // they got you to the fire and told the others
      return { asked, after, led, told, lead };
    });
    t.note(r);
    t.check('the wolf is driven off and the one you saved leads you home', r.after === 'after' && r.led === 'lead' && r.lead.n > 10 && r.told, r);
    t.check('while they lead you, the compass shows the way to the tribe', r.lead.toward >= r.lead.n * 0.9, r.lead);
  },
};
