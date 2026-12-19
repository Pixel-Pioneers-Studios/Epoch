export default {
  about: `The player's arms on the run, from the front and three-quarter view, and blending walk → sprint → stop.
Expect: arms swing front to back from the shoulder (about 35° ahead, 30° behind), elbows held near a right angle, the
hand coming up no higher than the chest. No flailing, no fist at the chin, no arms crossing the body. Walk into sprint
and sprint into a stop blend smoothly with no snap. The watcher must find no bone pops on the player.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.teleport(20, 30, 0.3); pt.step(0.5); pt.G.setDressed('hide'); });
    for (const [name, angle] of [['front', 0], ['three-quarter', Math.PI / 4]]) {
      await t.page((pt) => { const inp = pt.G.input; inp.down.add('w'); inp.down.add('shift'); pt.step(1.5); });
      await t.film(`sprint-${name}`, `Sprinting, ${name} view, 1/30 s apart`,
        { focus: 'player', frames: 12, every: 1 / 30, cols: 4, angle, dist: 4, height: 1, aim: 0.9 });
      await t.page((pt) => { const inp = pt.G.input; inp.down.delete('w'); inp.down.delete('shift'); pt.step(1); });
    }
    // Walk, then shift held (into the sprint), filmed through the blend.
    await t.page((pt) => { const inp = pt.G.input; inp.down.add('w'); pt.step(1); inp.down.add('shift'); });
    await t.film('walk-to-sprint', 'Walking, then sprint pressed at the first frame: 1/15 s apart, side on',
      { focus: 'player', frames: 12, every: 1 / 15, cols: 4, angle: Math.PI / 2, dist: 4, height: 1, aim: 0.8 });
    await t.page((pt) => { const inp = pt.G.input; inp.down.delete('w'); inp.down.delete('shift'); });
    await t.film('sprint-to-stop', 'Sprinting, keys let go at the first frame: 1/15 s apart, side on',
      { focus: 'player', frames: 12, every: 1 / 15, cols: 4, angle: Math.PI / 2, dist: 4, height: 1, aim: 0.8 });
    const r = await t.page((pt) => [...pt.issues.values()].filter((i) => i.kind === 'bone-pop' && i.who.startsWith('player')));
    t.check('no snaps in the player\'s arms or stride', r.length === 0, r.map((i) => `${i.who}: ${i.detail} ×${i.count}`).join('; ') || 'none');
  },
};
