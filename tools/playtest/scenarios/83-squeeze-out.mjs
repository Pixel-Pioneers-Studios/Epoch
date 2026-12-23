/** Shut in among things standing too close together: you squeeze out. Walking at a wall with a way round it: you do not go through. */
export default {
  about: 'Expect: closed in by five posts with no gap wide enough, a second of pushing gets you out; pushing at one big post never takes you through it.',
  async run(t) {
    const r = await t.page((pt) => {
      pt.newGame(); pt.setPhase(0.3); pt.step(1); const G = pt.G, w = G.world; G.hp = 1e6; G.askT = 1e9; G.seen = G.met = G.contacted = true;
      const f = w.firePos; let c = null;
      for (let d = 8; d < 40 && !c; d += 1) for (let k = 0; k < 24 && !c; k++) { const x = f.x + Math.sin(k / 24 * 6.283) * d, z = f.z + Math.cos(k / 24 * 6.283) * d; if (w.isClear(x, z, 6)) c = { x, z }; }
      if (!c) return { none: true };
      const push = (s) => { G.input.down.add('w'); let most = 0; const x = G.ppos.x, z = G.ppos.z; let last = [x, z], jump = 0; for (let i = 0; i < s * 60; i++) { pt.step(1 / 60); jump = Math.max(jump, Math.hypot(G.ppos.x - last[0], G.ppos.z - last[1])); last = [G.ppos.x, G.ppos.z]; most = Math.max(most, Math.hypot(G.ppos.x - x, G.ppos.z - z)); } G.input.down.delete('w'); return { most: +most.toFixed(2), jump: +jump.toFixed(3) }; };
      // One post, straight on: still on this side of it after four seconds.
      w.block(c.x, c.z + 2, 1); pt.teleport(c.x, c.z, 0); G.yaw = 0; const wall = push(4); wall.past = +(G.ppos.z - c.z).toFixed(2); wall.off = +Math.hypot(G.ppos.x - c.x, G.ppos.z - c.z - 2).toFixed(2); w.unblock(c.x, c.z + 2);
      const ring = []; for (let k = 0; k < 5; k++) ring.push([c.x + Math.sin(k * 1.2566) * 1.35, c.z + Math.cos(k * 1.2566) * 1.35]);
      for (const [x, z] of ring) w.block(x, z, 0.75);
      pt.teleport(c.x, c.z, 0.3); G.yaw = 0.3; const early = push(0.5), out = push(3);
      const away = +Math.hypot(G.ppos.x - c.x, G.ppos.z - c.z).toFixed(2), clear = ring.every(([x, z]) => Math.hypot(G.ppos.x - x, G.ppos.z - z) > 1.15);
      for (const [x, z] of ring) w.unblock(x, z);
      return { wall, early, out, away, clear };
    });
    t.check('one post stops you: you never pass through it', !r.none && r.wall.off > 1.4, r);
    t.check('shut in, you are held at first', r.early?.most < 0.8, r);
    t.check('then you squeeze out, without a jump, and stand clear', r.away > 2 && r.clear && r.out.jump < 0.2, r);
  },
};
