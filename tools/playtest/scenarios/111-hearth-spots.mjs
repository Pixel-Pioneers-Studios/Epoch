/** Hearth spots (src/spots.ts): at night the tribe sits round the Epoch I fire, and looks up when something happens. */
export default {
  about: `Epoch I, the fire lit, phase 0.84 (night). You stand out in the dark, 15 m off. Expect: at least 3 of the
tribe within 2.5 m of the fire, down (sitting or squatting) and facing it, the whole of 20 s. Then you walk in to 6 m:
those who can see you turn their heads to you. Then a wolf howls: heads turn toward it, and settle back to the fire.`,
  async run(t) {
    const r = await t.page((pt) => {
      pt.newGame();
      const G = pt.G, f = G.world.firePos;
      G.setDressed('hide');
      G.met = G.contacted = G.seen = true; G.askT = 1e9; G.npcSpeaksFirst = () => {};
      G.fireBuilt = true; G.inv.flint = Math.max(1, G.inv.flint ?? 0);
      pt.teleport(f.x + 15, f.z, -Math.PI / 2);
      G.lightFire('you', 'flint');
      pt.step(12); // the startle at the first flame settles
      G.fuel = 100; G.fireLit = true;
      pt.setPhase(0.84);
      const at = (n) => {
        const d = Math.hypot(n.pos.x - f.x, n.pos.z - f.z), want = Math.atan2(f.x - n.pos.x, f.z - n.pos.z);
        const off = Math.abs(Math.atan2(Math.sin(n.face - want), Math.cos(n.face - want)));
        return { d, low: n.sit > 0.6 || n.squat > 0.6, off, ok: !n.inside && d < 2.5 && (n.sit > 0.6 || n.squat > 0.6) && off < 0.5 };
      };
      const count = () => G.npcs.filter((n) => at(n).ok).length;
      const keepSafe = () => { G.hp = 100; G.dead = false; G.fuel = 100; G.fireLit = true; };
      // Time to walk over and sit down.
      let settle = -1;
      for (let s = 0; s < 40; s += 0.5) { keepSafe(); pt.step(0.5); if (count() >= 3) { settle = s; break; } }
      const counts = [];
      for (let s = 0; s < 20; s += 0.5) { keepSafe(); pt.step(0.5); counts.push(count()); }
      const who = G.npcs.map((n) => { const a = at(n); return `${n.name}:${n.task}${n.seat ? '/' + n.seat.kind : ''} ${a.d.toFixed(1)}m sit${n.sit.toFixed(1)} sq${n.squat.toFixed(1)} off${a.off.toFixed(2)}`; });
      // The head's turn on the body (radians, + to their left), and which way `p` lies from where they face.
      const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
      const side = (n, p) => wrap(Math.atan2(p.x - n.pos.x, p.z - n.pos.z) - n.face);
      // Seated, with `p` within what a neck gives (not behind them): their head turn now.
      const reachable = (p) => G.npcs.map((n) => (at(n).ok && Math.abs(side(n, p)) < 1.5 ? n.rig.head.rotation.y : null));
      // How many of those are looking at `p` (the head turned as far as the neck takes it toward `p`, within 0.3 rad),
      // now and before: some must turn to it who were not already looking that way.
      const looking = (n, h, p) => Math.abs(h - Math.max(-0.95, Math.min(0.95, side(n, p))) * 0.8) < 0.3;
      const turned = (p, before) => {
        const now = G.npcs.filter((n, i) => before[i] !== null && looking(n, n.rig.head.rotation.y, p)).length;
        const was = G.npcs.filter((n, i) => before[i] !== null && looking(n, before[i], p)).length;
        return now > was ? now : 0;
      };
      // You come in from the dark.
      const you = f.clone().add(new f.constructor(6, 0, 0));
      const beforeYou = reachable(you);
      pt.teleport(you.x, you.z, -Math.PI / 2);
      keepSafe(); pt.step(1.5);
      const youCan = beforeYou.filter((x) => x !== null).length, youTurned = turned(G.ppos, beforeYou);
      const youWho = G.npcs.map((n, i) => `${n.name} side${side(n, G.ppos).toFixed(2)} head${beforeYou[i]?.toFixed(2)}>${n.rig.head.rotation.y.toFixed(2)} saw${n.sawYouCome} g${!!n.glance}`);
      pt.teleport(f.x + 15, f.z, -Math.PI / 2);
      keepSafe(); pt.step(5);
      // A howl from the hills.
      // (Called as wolvesArrive and the pack's howls call it: a point up the slope stands in for the wolf.)
      const hill = f.clone().add(new f.constructor(-25, 3, 10));
      const beforeHowl = reachable(hill);
      G.heardHowl([hill]);
      keepSafe(); pt.step(1.2);
      const n1 = turned(hill, beforeHowl);
      keepSafe(); pt.step(6);
      const back = G.npcs.filter((n) => at(n).ok && Math.abs(n.rig.head.rotation.y) < 0.3).length;
      const howl = { can: beforeHowl.filter((x) => x !== null).length, turned: n1, backToFire: back };
      const sitter = G.npcs.find((n) => n.seat?.kind === 'sit' && n.sit > 0.6)?.name ?? null;
      return { sitter, settle, counts, who, you: { can: youCan, turned: youTurned, who: youWho }, howl, spots: G.spots.of('hearth').map((s) => s.kind) };
    });
    t.note(r);
    t.check('the hearth has spots round it', r.spots.length >= 4, r.spots);
    t.check('within 40 s of nightfall at least 3 sit at the fire', r.settle >= 0, r.who);
    t.check('at least 3 of the tribe are low by the fire, facing it, for 20 s', r.counts.length === 40 && Math.min(...r.counts) >= 3, { counts: r.counts, who: r.who });
    t.check('you walk in from the dark: heads turn to you', r.you.turned >= Math.min(2, r.you.can) && r.you.can > 0, r.you);
    t.check('a wolf howls: heads turn toward it, then back to the fire', !!r.howl && r.howl.turned >= Math.min(2, r.howl.can) && r.howl.can > 0 && r.howl.backToFire >= 3, r.howl);
    await t.shot('night-hearth', 'Night: the tribe sitting and squatting round the fire', { focus: 'fire', dist: 6.5, height: 2.6, angle: 0.5 });
    if (r.sitter) await t.shot('sitter', `${r.sitter} sitting on the ground at the fire`, { focus: 'npc:' + r.sitter, dist: 2.6, height: 1.2, angle: 1.2 });
  },
};
