export default {
  about: `Dying mid-conversation: at night with no fire, talking to someone outside the cave while a wolf closes in, and you
take the killing bite with the dialogue open. Expect: the conversation closes the moment you are hit (no dialogue box over
the death), the camera leaves the over-the-shoulder talk shot cleanly, and the death screen is the same as any other.`,
  async run(t) {
    const set = await t.page((pt) => {
      pt.newGame(); const G = pt.G;
      G.met = G.seen = G.contacted = true; G.setDressed('hide'); pt.setPhase(0.3);
      const n = G.npcs.find((x) => x.rig.root.visible && !x.inside);
      pt.teleport(n.pos.x + 1.8, n.pos.z + 1.2); pt.step(0.1);
      G.openNpc(n); pt.step(1.2);
      return { talking: G.talking(), who: G.dialogueNpc?.name };
    });
    t.check('in a conversation', set.talking, set);
    await t.page((pt) => { pt.G.hp = 10; pt.G.hurt(30, 'Bitten by a wolf', pt.G.ppos.clone().add({ x: 2, y: 0, z: 0, isVector3: true })); });
    const after = await t.page((pt) => { const G = pt.G; pt.step(0.05); return { dead: G.dead, talking: G.talking(), dlgShown: getComputedStyle(document.getElementById('dialogue')).display !== 'none' && !document.getElementById('dialogue').classList.contains('hidden') }; });
    t.check('the conversation closes on death', after.dead && !after.talking && !after.dlgShown, after);
    await t.film('fall', 'Dying mid-conversation, game camera, 0.35 s apart', { game: true, frames: 8, every: 0.35 });
    const screen = await t.page((pt) => ({ at: pt.until(() => !document.getElementById('death').classList.contains('hidden'), 10), npcs: pt.G.npcs.map((n) => `${n.name}:${n.task}`) }));
    t.check('the death screen comes up', screen.at >= 0, screen);
    t.note(screen);
    await t.grab('screen', 'Death screen after dying mid-conversation');
  },
};
