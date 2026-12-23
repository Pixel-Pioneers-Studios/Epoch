import { clean } from './66-assembly.mjs';
export default {
  about: `How much the graphics card is asked to do in Epoch V: on arrival with carts, goats and smoke; in the city; before the temple; by the ward with people in its beds; and from
the burnt fields back at the wall. Expect: all of it inside the budget 23-cost holds Epoch IV to.`,
  query: 'epoch=5',
  async run(t) {
    const cost = (pt, at) => { const G = pt.G; if (at) { pt.teleport(at[0], at[1], Math.atan2(at[2] - at[0], at[3] - at[1])); pt.step(1.5); } G.closeDialogue(); pt.draw(); const c = G.renderer.info.render; return { draws: c.calls, triangles: c.triangles, people: G.npcs.length + G.villagers.length }; };
    const ok = (name, r) => t.check(`${name}: within budget (700 draws, 2.6 million triangles)`, r.draws < 700 && r.triangles < 2.6e6, r);
    await t.page((pt) => pt.step(1));
    const first = await t.page(cost, null); t.note({ firstFrame: first });
    // As in 23-cost: the scenery is still being merged, tile by tile, in the first seconds of any epoch.
    await t.page((pt) => { for (let i = 0; i < 20; i++) { pt.step(0.3); pt.draw(); } });
    ok('arrival', await t.page(cost, null));
    await t.page(clean, {});
    await t.page((pt) => pt.step(30));
    const at = await t.page((pt) => { const G = pt.G, f = G.world.firePos, c = G.city5.country; return { city: [f.x + 4, f.z + 14, f.x, f.z], temple: [f.x + 8, f.z - 6, -27, -28], ward: [20, -24, 32, -34], fields: [c.x * 1.5, c.z * 1.5, f.x, f.z], market: [30, 6, 0, -10] }; });
    for (const [name, a] of Object.entries(at)) { ok(name, await t.page(cost, a)); await t.shot(name, `Epoch V, ${name}: game camera`); }
  },
};
