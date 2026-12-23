export default {
  about: `Getting close to people. Expect: you cannot walk through anyone, nor stand inside them: you slide round. Even if you are put down
right on top of someone, E still offers to talk to them, whichever way you face, and you are eased apart within a second or so.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame(); const G = pt.G; G.setDressed('hide'); pt.setPhase(0.25);
      G.input.down.add('w');
      pt.until(() => { const c = pt.where('cave'); G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z); return G.seen; }, 90);
      G.input.down.delete('w');
      pt.until(() => G.talking(), 30);
      for (let i = 0; i < 4 && G.talking(); i++) { pt.say(1); pt.step(1.5); }
      if (G.talking()) pt.say('escape');
      pt.step(1);
    });
    const on = await t.page((pt) => {
      const G = pt.G, out = [];
      for (const n of G.npcs.filter((x) => x.rig.root.visible && !x.inside)) for (const turn of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        if (G.talking()) { pt.say('escape'); pt.step(0.5); }
        pt.teleport(n.pos.x + 0.02, n.pos.z, n.face + turn); pt.step(1 / 60);
        const prompt = pt.prompt();
        pt.step(1.5);
        out.push({ name: n.name, task: n.task, turn: +turn.toFixed(1), prompt, apart: +Math.hypot(n.pos.x - G.ppos.x, n.pos.z - G.ppos.z).toFixed(2) });
      }
      return out;
    });
    t.check('on top of someone, E offers a talk', on.every((r) => /talk/i.test(r.prompt ?? '')), on.filter((r) => !/talk/i.test(r.prompt ?? '')));
    t.check('and you are eased apart', on.every((r) => r.apart > 0.45), on.filter((r) => r.apart <= 0.45));
    const through = await t.page((pt) => {
      const G = pt.G, out = [];
      for (const n of G.npcs.filter((x) => x.rig.root.visible && !x.inside && x.task === 'wander')) {
        const f = G.world.firePos;
        // Out in the open, standing still: nothing but them in the way.
        n.inside = true; n.rig.root.visible = false; pt.step(0.05); n.pos.set(f.x + 5, 0, f.z + 9); n.target = null; n.wait = 99; pt.step(0.05); n.inside = false; n.rig.root.visible = true; pt.step(0.1);
        const a = Math.atan2(n.pos.x - f.x, n.pos.z - f.z);
        pt.teleport(n.pos.x + Math.sin(a) * 2, n.pos.z + Math.cos(a) * 2, a + Math.PI);
        let near = 9; G.input.down.add('w');
        for (let i = 0; i < 60; i++) { pt.step(1 / 60); near = Math.min(near, Math.hypot(n.pos.x - G.ppos.x, n.pos.z - G.ppos.z)); }
        G.input.down.delete('w');
        n.inside = true; n.rig.root.visible = false; pt.step(0.05); n.pos.set(f.x - 6, 0, f.z + 2 + out.length * 1.2); pt.step(0.05); n.inside = false; n.rig.root.visible = true;
        out.push({ name: n.name, near: +near.toFixed(2), went: +Math.hypot(f.x + 5 + Math.sin(a) * 2 - G.ppos.x, f.z + 9 + Math.cos(a) * 2 - G.ppos.z).toFixed(2) });
      }
      return out;
    });
    t.check('you cannot walk through anyone', through.length > 0 && through.every((r) => r.near > 0.35), through);
    t.check('nor get stuck on them', through.every((r) => r.went > 2.6), through);
  },
};
