const LOOK = [[1, [1, 2.6, 4.4, 5.6, 6.2, 7.4, 8.4, 9.4]], [2, [1.5, 2.6, 4.1, 4.5, 4.9, 7, 7.5, 7.85, 8.6]], [3, [2, 2.8, 5, 6.6, 8, 8.8]], [4, [2, 5, 9]], [5, [2, 5]]];
export default {
  about: `The opening, 2879, one moment after another from every shot: the street, the jets, the fortress, the lab, the jump.
Expect: people who stand, aim and run like people, in helmets that sit on their heads and with rifles in their hands; fire and
light that glow softly instead of hard discs; depth and shadow in the corners; nothing hanging in the air.
And people who are LOSING: soldiers shot down at the barricade until the last of them run, jets falling out of the sky burning, the
fortress's fighters gone before its shield is.`,
  query: 'intro=1',
  async run(t) {
    await t.page(async () => { while (!window.__intro) await new Promise((r) => requestAnimationFrame(r)); });
    for (const [shot, times] of LOOK) for (const at of times) {
      await t.page((pt, i, s) => window.__intro.go(i, s), shot, at);
      await t.grab(`shot${shot}-${at}`, `Shot ${shot}, ${at} s in`);
    }
    const lost = (shot, at) => t.page((pt, i, s) => { window.__intro.go(i, s); return window.__intro.stage().losses(); }, shot, at);
    const street0 = await lost(1, 0.5), street = await lost(1, 9.8), sky = await lost(2, 8.8), fort = await lost(3, 8.8);
    t.check('the line starts whole', street0.soldiers === 0, street0);
    t.check('and most of it is lost by the end', street.soldiers >= 5 && street.jets === 1, street);
    t.check('every jet in the air shot is lost', sky.jets === sky.of, sky);
    t.check('and every fighter over the fortress', fort.jets === fort.of, fort);
  },
};
