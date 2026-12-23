export default {
  about: `The ox, the goat and the dog up close, each in its gaits and poses. Expect: feet that lift and land, a muzzle that reaches the grass,
legs folded under when lying.`,
  async run(t) {
    /* ------------------------------------------------ up close */
    await t.page((pt) => { pt.resume(2); const G = pt.G; G.setDressed('hide'); pt.setPhase(0.3); G.preds.forEach((p) => { p.state = 'off'; p.cool = 1e9; p.rig.root.visible = false; }); const m = G.world.meadow; pt.teleport(m.x, m.z, 0.6); });
    for (const [kind, poses] of [['ox', ['walk', 'idle', 'graze', 'lie']], ['goat', ['walk', 'run', 'graze', 'lie']], ['dog', ['walk', 'run', 'bark', 'lie']]]) {
      const names = await t.page((pt, k, ps) => { pt.extra.forEach((e) => e.root.removeFromParent()); pt.extra = []; const n = pt.gallery(ps.map((pose) => ({ kind: k, pose }))); pt.step(2.5); return n; }, kind, poses);
      for (const n of names) await t.film(`near-${kind}-${n.split(':')[2]}`, `${kind}: ${n.split(':')[2]}`, { focus: n, frames: 4, every: 0.17, cols: 4, angle: 1.2, dist: kind === 'ox' ? 4.6 : 2.7, height: kind === 'ox' ? 1.5 : 0.8, aim: kind === 'ox' ? 0.8 : 0.4 });
    }
    await t.page((pt) => { pt.extra.forEach((e) => e.root.removeFromParent()); pt.extra = []; });

  },
};
