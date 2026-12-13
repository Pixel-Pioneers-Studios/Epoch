const VIEWS = { camp: [4, 12, 0], town: [4, 12, 2.2], gate: [-30, 30, 2.3] };
export default {
  about: `How much the graphics card is asked to do in the busiest place in the game, the Epoch IV city, and whether the
shortcuts show: everyone is drawn as one mesh (bodies.ts), all the grain as two, and shadows come from the light versions.
Expect: people with skin, hair, eyes, wraps and cloaks in their own colours and textures, near and far, with whole shadows.`,
  query: 'epoch=4',
  async run(t) {
    await t.page((pt) => { pt.setPhase(0.3); pt.step(14); });
    for (const [name, at] of Object.entries(VIEWS)) {
      const r = await t.page((pt, [x, z, yaw]) => {
        const G = pt.G;
        pt.teleport(x, z, yaw); pt.step(2); G.closeDialogue(); pt.draw();
        const c = G.renderer.info.render;
        return { draws: c.calls, triangles: c.triangles, people: G.npcs.length + G.villagers.length };
      }, at);
      t.check(`${name}: within budget (700 draws, 2.6 million triangles)`, r.draws < 700 && r.triangles < 2.6e6, r);
      await t.shot(name, `The city, ${name}: game camera`);
    }
    const who = await t.page((pt) => {
      const G = pt.G;
      G.villagers.slice(0, 3).forEach((v, i) => { v.pos.set(4 + i * 1.1, 0, 15); v.target = null; v.wait = 99; v.face = 0; });
      pt.teleport(4, 10, 0); pt.step(0.5);
      return 'villager:1';
    });
    await t.shot('faces', 'Three townspeople up close', { focus: who, dist: 3.2, height: 1.6, aim: 1.1, angle: 0.3 });
    await t.shot('far', 'The same three from 17 m: the light versions', { focus: who, dist: 17, height: 2, aim: 1, angle: 0.3, fov: 12 });
    // A cloak put on, a helmet, a field taken up: the welded mesh and the shared grain have to follow.
    const worn = await t.page((pt) => {
      const G = pt.G, n = G.npcs[0], whole = () => { let m; n.rig.root.traverse((o) => { if (o.name === 'whole') m = o; }); return m; };
      pt.draw();
      const before = whole().geometry;
      n.rig.hair.userData.off = false;
      const cap = G.siege.constructor && n.rig.hair.visible;
      const had = n.rig.cloak.userData.off;
      const f = G.fields.find((q) => q.sown), slot = f.rig.slot;
      G.removeField(f); pt.step(0.1); pt.draw();
      return { welded: !!before, cap, had, slot, after: f.rig.slot };
    });
    t.check('a field taken away takes its grain with it', worn.welded && worn.slot >= 0 && worn.after === -1, worn);
  },
};
