export default {
  about: `Night, alone in the dark away from the fire and cave, 20 m from the wolf pack.
Expect: the nearest wolf stalks low, then charges and bites, the others circle; you take damage; the animation reads as
a hunt (crouch, gallop, lunge), not sliding or popping.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.G.seen = pt.G.met = true; pt.setPhase(0.72); });
    const out = await t.page((pt) => pt.until(() => pt.G.preds.some((p) => p.kind === 'wolf' && p.state !== 'off'), 60));
    t.check('wolves come out after dark', out >= 0, `after ${out} s`);
    await t.page((pt) => {
      const w = pt.G.preds.find((p) => p.kind === 'wolf' && p.state !== 'off');
      const a = Math.atan2(w.pos.z, w.pos.x); // step out from the camp side, toward the pack
      pt.teleport(w.pos.x - Math.cos(a) * 20, w.pos.z - Math.sin(a) * 20, Math.atan2(Math.cos(a), Math.sin(a)));
    });
    const found = await t.page((pt) => pt.until(() => pt.G.preds.some((p) => p.kind === 'wolf' && (p.state === 'stalk' || p.state === 'charge')), 30));
    t.check('the pack comes for you', found >= 0, found < 0 ? 'no wolf stalked you within 30 s' : `stalking after ${found} s`);
    t.note((await t.state()).preds);
    await t.film('hunt', 'The pack hunting you over 4 s (game camera): stalk, circle, charge', { focus: 'player', frames: 8, every: 0.5, caption: 'wolf:0', dist: 9, height: 5, angle: Math.PI });
    const hit = await t.page((pt) => { const hp = pt.G.hp; return pt.until(() => pt.G.hp < hp, 40); });
    t.check('a wolf bites (you take damage)', hit >= 0, hit < 0 ? 'never bitten' : `bitten after ${hit} s more`);
    await t.film('charge', 'Close on the wolf nearest you, 0.1 s apart (lunge and recovery)', { focus: 'wolf', frames: 8, every: 0.1, caption: 'wolf:0', dist: 4, height: 1.2 });
    await t.shot('bitten', 'Under attack: game camera');
  },
};
