export default {
  about: `The animal models (Blender: deer, wolf, sabre-tooth, mammoth) in daylight, side on, through their gaits and poses.
Shot from the far side (the player stands behind them). Judge: proportions, no gaps or tears at joints, feet meeting the ground, legs stepping in a believable order, tails
and jaws moving, nothing popping or sliding.`,
  async run(t) {
    const kinds = [
      ['wolf', ['walk', 'run', 'stalk', 'lunge', 'dead']],
      ['cat', ['walk', 'run', 'stalk', 'lunge', 'eat']],
      ['deer', ['walk', 'run']],
      ['mammoth', ['walk']], ['calf', ['walk']],
    ];
    await t.page((pt) => { pt.newGame(); pt.teleport(20, 30, 0); pt.setPhase(0.3); pt.step(0.5); });
    for (const [kind, poses] of kinds) {
      const names = await t.page((pt, kind, poses) => pt.gallery(poses.map((pose) => ({ kind, pose }))), kind, poses);
      for (const n of names) {
        const big = kind === 'mammoth' || kind === 'calf';
        await t.film(n.replace(/:/g, '-'), `${n}: 8 frames, 0.1 s apart`, { focus: n, frames: 8, every: 0.1, angle: -Math.PI / 2, dist: big ? 13 : 4, height: big ? 2.5 : 0.9, aim: big ? 1.6 : 0.5 });
      }
      await t.page((pt) => { for (const e of pt.extra) e.root.removeFromParent(); pt.extra.length = 0; });
    }
    await t.page((pt) => pt.gallery([{ kind: 'wolf', pose: 'lunge' }, { kind: 'cat', pose: 'lunge' }]));
    await t.shot('faces-wolf', 'Wolf snarling, face on', { focus: 'gallery:wolf:lunge', angle: 0.35, dist: 2.2, height: 0.8, aim: 0.7 });
    await t.shot('faces-cat', 'Sabre-tooth snarling, face on', { focus: 'gallery:cat:lunge', angle: 0.35, dist: 2.6, height: 0.9, aim: 0.8 });
  },
};
