export default {
  about: `The player sprinting on open flat ground, filmed side on, in the coat and in hides.
Expect: a smooth stride, no whip or snap of the knee or foot at push-off or landing, feet planted (not sliding or
sinking) while down. The watcher must find no bone pops on the player.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.teleport(20, 30, 0.3); pt.step(0.5); });
    for (const dress of ['coat', 'hide']) {
      await t.page((pt, dress) => { pt.G.setDressed(dress); const inp = pt.G.input; inp.down.add('w'); inp.down.add('shift'); pt.step(1.5); }, dress);
      await t.film(`sprint-${dress}`, `Sprinting in the ${dress}, side on, 1/30 s apart (one stride is about 0.45 s)`,
        { focus: 'player', frames: 12, every: 1 / 30, cols: 4, angle: Math.PI / 2, dist: 4, height: 1, aim: 0.8 });
      await t.page((pt) => { const inp = pt.G.input; inp.down.delete('w'); inp.down.delete('shift'); pt.step(1); pt.G.stamina = 100; pt.G.winded = false; });
    }
    const r = await t.page((pt) => [...pt.issues.values()].filter((i) => i.kind === 'bone-pop' && i.who.startsWith('player')));
    t.check('no snaps in the player\'s run', r.length === 0, r.map((i) => `${i.who}: ${i.detail} ×${i.count}`).join('; ') || 'none');
  },
};
