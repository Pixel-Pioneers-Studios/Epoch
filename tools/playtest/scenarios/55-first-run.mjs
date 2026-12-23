export default {
  about: `The run from the landing down to the camp, drawn frame by frame, as the first thing a player does. Expect: nothing pops: no tree, rock or
patch of grass that changes from one frame to the next more than the running itself explains. And it stays cheap to draw all the way.`,
  async run(t) {
    const r = await t.page((pt) => {
      pt.newGame(); const G = pt.G; G.setDressed('hide'); pt.setPhase(0.25);
      G.npcs.forEach((n) => { n.inside = true; }); // people moving are not pop-in
      const W = 160, H = 90, C = 10, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const x = cv.getContext('2d', { willReadFrequently: true });
      const cells = [], frames = [];
      let last = null, draws = 0, tris = 0;
      const f = G.world.firePos;
      G.input.down.add('w'); G.input.down.add('shift');
      for (let i = 0; i < 540 && Math.hypot(f.x - G.ppos.x, f.z - G.ppos.z) > 9; i++) {
        G.yaw = Math.atan2(f.x - G.ppos.x, f.z - G.ppos.z);
        pt.step(1 / 60); pt.draw();
        draws = Math.max(draws, G.renderer.info.render.calls); tris = Math.max(tris, G.renderer.info.render.triangles);
        x.drawImage(G.renderer.domElement, 0, 0, W, H);
        const d = x.getImageData(0, 0, W, H).data;
        const c = new Float32Array((W / C) * (H / C));
        if (last) for (let q = 0, k = 0; q < d.length; q += 4, k++) c[Math.floor((k / W | 0) / C) * (W / C) + Math.floor((k % W) / C)] += (Math.abs(d[q] - last[q]) + Math.abs(d[q + 1] - last[q + 1]) + Math.abs(d[q + 2] - last[q + 2])) / 3 / (C * C);
        last = d; cells.push(c); frames.push({ x: +G.ppos.x.toFixed(1), z: +G.ppos.z.toFixed(1), y: G.yaw });
      }
      G.input.down.delete('w'); G.input.down.delete('shift');
      // Trees swap to their lighter build 44 m out, which measures up to 28 here and cannot be told apart by eye (looked at 2026-12-20).
      // A pop: one patch changes far more in this frame than in the frames either side of it.
      const pops = [];
      for (let i = 3; i < cells.length - 2; i++) for (let k = 0; k < cells[i].length; k++) {
        const round = Math.max(cells[i - 2][k], cells[i - 1][k], cells[i + 1][k], cells[i + 2][k]);
        if (cells[i][k] > 35 && cells[i][k] > round * 2.2) pops.push({ i, at: [k % 16, k / 16 | 0], was: +round.toFixed(1), now: +cells[i][k].toFixed(1), ...frames[i] });
      }
      return { frames: frames.length, moved: +cells.slice(3).reduce((a, c) => a + c.reduce((p, q) => p + q, 0) / c.length, 0).toFixed(0), end: frames.at(-1), draws, tris, pops: pops.slice(0, 12), n: pops.length };
    });
    t.check('the run was drawn, and the picture moved', r.frames > 120 && r.moved > 50, { frames: r.frames, moved: r.moved, end: r.end });
    t.check('nothing pops', r.n === 0, { n: r.n, pops: r.pops });
    t.check('cheap to draw all the way (700 draws, 2.6 million triangles)', r.draws < 700 && r.tris < 2.6e6, { draws: r.draws, tris: r.tris });
    t.note(r);
    await t.shot('camp', 'Where the run ends: game camera');
  },
};
