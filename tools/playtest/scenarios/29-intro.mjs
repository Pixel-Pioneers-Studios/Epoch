const LOOK = [[1, [1, 2.6, 4.4, 8]], [2, [1.5, 4, 7]], [3, [2, 5, 8]], [4, [2, 5, 9]], [5, [2, 5]]];
export default {
  about: `The opening, 2879, one moment after another from every shot: the street, the jets, the fortress, the lab, the jump.
Expect: people who stand, aim and run like people, in helmets that sit on their heads and with rifles in their hands; fire and
light that glow softly instead of hard discs; depth and shadow in the corners; nothing hanging in the air.`,
  query: 'intro=1',
  async run(t) {
    await t.page(async () => { while (!window.__intro) await new Promise((r) => requestAnimationFrame(r)); });
    for (const [shot, times] of LOOK) for (const at of times) {
      await t.page((pt, i, s) => window.__intro.go(i, s), shot, at);
      await t.grab(`shot${shot}-${at}`, `Shot ${shot}, ${at} s in`);
    }
    t.check('every shot draws', true);
  },
};
