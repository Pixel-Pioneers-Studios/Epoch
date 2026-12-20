export default {
  about: `A mist morning in Epoch I (day 4). Expect: properly misty (the next stand of trees a grey shape, the far side of the
valley gone), and the black wolf that comes to stand in it and watch you does so away from the tribe: never in the camp
among people who carry on as if it were not there.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); });
    const near = await t.page((pt) => {
      const G = pt.G; G.preds.forEach((p) => G.predOff(p)); G.day = 4; G.hp = 100; pt.teleport(4, 26, Math.PI); pt.setPhase(0.11); pt.step(19);
      const w = G.days.wolf, seen = w.state !== 'off' && w.rig.root.visible;
      const near = seen ? Math.min(...G.npcs.filter((n) => !n.inside && n.rig.root.visible).map((n) => n.pos.distanceTo(w.pos))) : null;
      return { weather: G.days.weather(), mist: +G.days.mist.toFixed(2), fog: [Math.round(G.scene.fog.near), Math.round(G.scene.fog.far)], wolf: w.state, seen, nearestPerson: near && +near.toFixed(1), shade: G.done.has('shade4') };
    });
    t.note({ near });
    t.check('day 4 is mist, and thick', near.weather === 'mist' && near.mist > 0.8 && near.fog[1] <= 45, near);
    t.check('no wolf standing among the tribe', !near.seen || near.nearestPerson > 25, near);
    await t.shot('camp', 'Mist: the camp from the south, 14 m out (the player stands 26 m out, behind a tree)', { focus: 'camp', dist: 14, height: 2.5, angle: 0, aim: 1, fov: 60 });
    const far = await t.page((pt) => {
      const G = pt.G; G.preds.forEach((p) => G.predOff(p)); G.done.delete('shade4'); G.days.shade = 0;
      pt.teleport(70, 40, 0.6); pt.setPhase(0.11); pt.step(4);
      const w = G.days.wolf;
      if (w.state !== 'off') { G.yaw = Math.atan2(w.pos.x - G.ppos.x, w.pos.z - G.ppos.z); G.pitch = 0.05; }
      pt.step(0.3);
      return { wolf: w.state, d: +w.pos.distanceTo(G.ppos).toFixed(1), shade: G.done.has('shade4') };
    });
    t.note({ far });
    t.check('out on your own, it comes to watch you', far.shade && far.wolf !== 'off', far);
    await t.shot('watcher', 'Mist, out alone: the black wolf watching from the grey (game camera)');
  },
};
