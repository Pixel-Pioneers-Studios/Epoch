/**
 * The tribe's story on the wall, late in Epoch I when there is a lot of it, and on the plaster of the round house in Epoch II.
 */
export default {
  about: `The cave's painted wall with every Epoch I painting on it (hands, fire, hunt, god, huts, cloaks), then the round
house of Epoch II. Expect: red ochre and charcoal ON the rock (no board, no frame), animals in profile with a dark contour,
small lively people, stencilled hands; the hands faded as old, the rest stronger. In the round house: the same style on plaster.`,
  async run(t) {
    const all = ['hands', 'fire', 'hunt', 'god', 'huts', 'cloaks'];
    const shot = async (n, label) => {
      await t.page((pt) => {
        const G = pt.G, s = G.interior.spots.find((x) => x.id === 'paintings');
        for (const n of G.npcs) if (n.rig.root.parent === G.interior.root) n.rig.root.visible = false;
        pt.teleport(s.pos.x, s.pos.z + 1.6, Math.PI); pt.step(1);
      });
      await t.shot(n, label);
    };
    await t.page((pt, all) => {
      pt.newGame(); pt.setPhase(0.32); pt.step(1); pt.G.hp = 1e6;
      pt.G.paintings = () => all;
      pt.G.enter('cave'); pt.step(2);
    }, all);
    await shot('cave', 'The cave wall, all six Epoch I paintings, from the paintings spot (game camera)');
    const say = await t.page((pt) => { pt.G.describePaintings(); return document.querySelector('#toasts')?.innerText ?? ''; });
    t.check('looking at the wall describes the paintings', /Handprints/.test(say), say.slice(0, 200));
  },
};
