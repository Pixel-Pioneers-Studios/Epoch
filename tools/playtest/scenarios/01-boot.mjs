export default {
  about: `A new game from the top: the landing through the gate, then the first seconds in control.
Expect: no errors, the player standing on the ground with the HUD up, the tribe somewhere in the valley.`,
  async run(t) {
    await t.page((pt) => pt.newGame(true));
    const s = await t.state();
    t.check('in play after the landing', s.mode === 'play', `mode ${s.mode}`);
    t.check('player alive and outdoors', !s.player.dead && !s.player.interior, s.player);
    t.check('the tribe exists and is out', s.npcs.filter((n) => n.visible).length >= 4, `${s.npcs.filter((n) => n.visible).length} of ${s.npcs.length} visible`);
    await t.shot('landed', 'Just landed: game camera, HUD and toasts as a player sees them');
    await t.page((pt) => pt.hold('w', 3));
    await t.shot('walking', 'After walking forward 3 s: the game camera behind the player');
    t.note(await t.page((pt) => pt.places()));
  },
};
