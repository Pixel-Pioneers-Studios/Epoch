/** The pass, walked in real time: the page draws every frame on its own clock while you hold W, as a player's browser does. */
const OUT = -150, IN = -150 + 255 * (540 / 336);
const wind = (s) => 7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1);

export default {
  about: `Item 3m: walk the seamless mountain pass from the valley to the hills in real time, drawing every frame, W held the whole way.
Expect: no frame much over 100 ms anywhere in the canyon (the next land is built while you walk the first half), the bend changes
land without a stop, the walk never stalls, and the canyon opens onto the hills.`,
  async run(t) {
    await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = G.everLit = G.fireLit = true;
      ['firekeeper', 'hunter', 'hideworker'].forEach((r, i) => { G.npcs[i].role = r; });
      G.edge = 1; G.setDressed('hides'); pt.step(1);
      G.foes.clear(); G.endEpoch(); pt.until(() => G.finale?.shown, 40); pt.step(1);
      window.__old = pt.G; window.landState = '';
      pt.G.nextEpoch(); pt.step(1.5);
    });
    await t.page((pt, p) => { pt.teleport(p[0], p[1], Math.PI); pt.step(0.5); }, [wind(-6), OUT + 6]);
    await t.shot('mouth', 'At the mouth of the pass, about to walk in', { focus: 'player', dist: 6, height: 2.5, angle: 0.3 });
    const walk = await t.page((pt, OUT, IN) => new Promise((done) => {
      const wind = (s) => 7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1);
      const frames = [], t0 = pt.realNow(), old = pt.G;
      let last = t0, switchedAt = null, maxS = -99, stallT = 0;
      const tick = () => {
        const now = pt.realNow(), dt = Math.min(0.05, (now - last) / 1000); frames.push(now - last); last = now;
        const G = pt.G;
        if (G !== old && switchedAt === null) switchedAt = +((now - t0) / 1000).toFixed(1);
        const outS = G.inWayOn?.()?.s, inS = G.inWayIn?.()?.s, s = outS ?? inS ?? (G === old ? OUT - G.ppos.z : IN - G.ppos.z);
        const way = G === old ? OUT : IN, tx = wind(s + 4), tz = way - (s + 4);
        G.yaw = Math.atan2(tx - G.ppos.x, tz - G.ppos.z);
        G.input.down.add('w');
        if (G.talking()) G.closeDialogue();
        G.frame(dt, true);
        pt.t += dt; pt.runTimers();
        if (s > maxS + 0.2) { maxS = s; stallT = 0; } else stallT += dt;
        const secs = (now - t0) / 1000;
        if ((G !== old && s > 100) || secs > 90 || stallT > 6) {
          G.input.down.delete('w');
          const f = frames.slice(1).sort((a, b) => b - a);
          done({ secs: +secs.toFixed(1), switchedAt, s: +s.toFixed(1), stall: stallT > 6, n: frames.length,
            worst: f.slice(0, 5).map((x) => Math.round(x)), over100: f.filter((x) => x > 100).length, mean: Math.round(frames.reduce((a, b) => a + b, 0) / frames.length),
            epoch: G.epoch, mode: G.mode, state: window.landState });
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }), OUT, IN);
    t.check('walked through without stalling, and the bend changed land', !walk.stall && walk.switchedAt !== null && walk.epoch === 2, walk);
    t.check('no frame over 100 ms in the canyon (Mac shared with another suite: indicative)', walk.over100 === 0, walk);
    await t.shot('out', 'Out of the pass onto the hills, after the real-time walk', { focus: 'player', dist: 6, height: 2.5, angle: 0.3 });
  },
};
