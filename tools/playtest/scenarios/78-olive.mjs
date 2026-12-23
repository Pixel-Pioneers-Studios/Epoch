export default {
  about: 'The burnt olive outside the walls, close up. Expect charred wood with some shape to it, ash around it, and one green shoot.',
  query: 'epoch=5',
  async run(t) {
    const at = await t.page((pt) => {
      const G = pt.G; G.askT = 1e9; let o = null;
      G.scene.traverse((m) => { if (m.name === 'take' && !o) o = m.parent; });
      if (!o) return null;
      const p = o.getWorldPosition(G.ppos.clone()); pt.teleport(p.x + 2, p.z + 1); pt.step(0.5);
      return { x: p.x, y: p.y, z: p.z, seen: o.visible };
    });
    t.check('it stands outside', !!at, at);
    if (at) for (const [i, angle] of [0.6, 2.6].entries()) await t.shot('olive-' + i, 'The burnt olive', { focus: [at.x, at.y, at.z], dist: 4, height: 1.6, angle });
  },
};
