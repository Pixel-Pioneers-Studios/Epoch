export default {
  about: `A bot plays Epoch I on its own for 4 game-minutes: walks to people and things, presses E on whatever it finds,
answers whoever talks to it. Nothing is scripted, so this finds what nobody thought to test.
Expect: no errors, never stuck, the game still in a sane state (see the player log for what it did).`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.autoplay(240, 7); });
    const s = await t.state();
    t.check('the game is still running (in play, or on the death screen after a fair death)', s.mode === 'play', `mode ${s.mode}, dead ${s.player.dead}`);
    if (s.player.dead) t.note('The bot died: see the last toasts for how. Dying at night outside is fair; dying somewhere safe is a bug.');
    t.note(`ended: day ${s.day}, phase ${s.phase}, met ${s.met}, trust ${s.trust}, fire ${s.fireLit}, hp ${s.player.hp}`);
    await t.shot('end', 'Where the bot ended up');
  },
};
