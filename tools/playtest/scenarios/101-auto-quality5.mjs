/** Automatic quality (src/quality.ts) under Chrome's CPU throttle, in Epoch V's city, the heaviest place in the game. */
const stat = (a) => { const s = [...a].sort((x, y) => x - y); return { med: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) }; };
export default {
  about: `A slow laptop, played as Chrome's CPU throttle (6x) makes this machine one: Epoch V's city, frames drawn and fed to automatic
quality as the game's loop does. Expect: it steps down at least once (shadows, then effects), what is drawn changes with it (the sun's
shadow map, the effects), and frames get faster than they were at full quality. Then, unthrottled and turned off and on, it is back at full.`,
  query: 'epoch=5',
  // Times real frames: run while the other shards wait (see run.mjs).
  alone: true,
  async run(t) {
    await t.page((pt) => { pt.step(3); const f = pt.G.world.firePos; pt.teleport(f.x + 4, f.z + 14, Math.atan2(-4, -14)); pt.step(2); });
    await t.cdp('Emulation.setCPUThrottlingRate', { rate: 6 });
    try {
      await t.page((pt) => { pt.quality.reset(); pt.bench(30); });
      const full = await t.page((pt) => pt.bench(150));
      const runs = [];
      let r;
      for (let i = 0; i < 16; i++) {
        r = await t.page((pt) => ({ ...pt.bench(60, true), trying: pt.quality.trying }));
        runs.push(r.level);
        if (r.level >= 3 && !r.trying) break; // a step still on trial may yet be undone
      }
      const last = await t.page((pt) => ({ ...pt.bench(150), log: pt.quality.log, tried: pt.quality.tried, shadows: pt.G.sun.castShadow, map: pt.G.sun.shadow.mapSize.x, effects: pt.G.post.full }));
      const a = stat(full.total), b = stat(last.total);
      t.note({ full: a, fullDraw: stat(full.draw), after: b, afterDraw: stat(last.draw), levels: runs, log: last.log, tried: last.tried, scale: last.scale });
      t.check('Under 6x it steps down at least once', last.level >= 1, { level: last.level, log: last.log });
      t.check('What is drawn follows it (shadow map below 2048 or none, or the effects off)', last.map < 2048 || !last.shadows || !last.effects, last);
      t.check('Frames are faster than at full quality (median and mean)', b.med < a.med && b.mean < a.mean, { full: a, after: b });
    } finally {
      await t.cdp('Emulation.setCPUThrottlingRate', { rate: 1 });
    }
    const back = await t.page((pt) => {
      pt.quality.reset(); pt.G.post.scale = 1; pt.G.applySettings(pt.settings);
      return { level: pt.quality.level, shadows: pt.G.sun.castShadow, map: pt.G.sun.shadow.mapSize.x, effects: pt.G.post.full };
    }).catch((e) => ({ err: String(e) }));
    t.check('Reset, it draws at full quality again', back.level === 0 && back.shadows && back.map === 2048 && back.effects, back);
  },
};
