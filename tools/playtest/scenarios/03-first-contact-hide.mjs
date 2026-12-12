export default {
  about: `First contact dressed as one of them (hide clothes, no coat).
Expect: curiosity, not panic. The one who spots you calls out and comes over to see who you are, others turn to look,
and the stranger is spoken to first (the NPC starts the conversation).`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.G.setDressed('hide'); });
    const took = await t.page((pt) => {
      const G = pt.G, inp = G.input;
      inp.down.add('w');
      const r = pt.until(() => { const c = pt.where('cave'); G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z); return G.seen; }, 90);
      inp.down.delete('w');
      return r;
    });
    t.check('someone notices you', took >= 0, took < 0 ? 'never seen' : `after ${took} s`);
    let s = await t.state();
    const ap = s.npcs.find((n) => n.task === 'approach');
    t.check('the spotter comes over (approach), nobody panics', !!ap && !s.npcs.some((n) => ['startle', 'shelter', 'guard'].includes(n.task)),
      s.npcs.map((n) => `${n.name}:${n.task}`).join(', '));
    if (ap) await t.film('approach', `${ap.name} coming over, curious, over 3 s`, { focus: 'npc:' + ap.name, frames: 6, every: 0.5, caption: 'npc:' + ap.name, angle: 0.3 });
    const spoke = await t.page((pt) => pt.until(() => pt.G.talking(), 40));
    s = await t.state();
    t.check('they start the conversation themselves', spoke >= 0, spoke < 0 ? 'nobody spoke within 40 s' : `talking after ${spoke} s more: ${String(s.dialogue).slice(0, 160)}`);
    if (spoke >= 0) await t.shot('talk', 'The conversation they opened (dialogue box)');
  },
};
