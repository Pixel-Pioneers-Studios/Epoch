export default {
  about: `Bare rock underfoot: looking ahead and down, by day, at dusk and by night, at every sharpness the game can drop to.
Expect: no evenly spaced dark bands across the ground or the people on it, and no straight black lines drawn on the rock; still a
soft shade where boots and grass meet the ground.`,
  async run(t) {
    const rows = await t.page((pt) => {
      pt.newGame();
      const G = pt.G, out = {}, keep = G.post.scale;
      const src = G.renderer.domElement, c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
      c.width = src.width; c.height = src.height;
      // How much each row of a strip of ground differs from its neighbours, with the corner shading on and off. Bands are whole rows.
      const rough = () => {
        pt.draw(); x.drawImage(src, 0, 0);
        const w = Math.round(c.width * 0.22), x0 = Math.round(c.width * 0.45), y0 = Math.round(c.height * 0.5), h = Math.round(c.height * 0.3);
        const d = x.getImageData(x0, y0, w, h).data, m = [];
        for (let j = 0; j < h; j++) { let s = 0; for (let i = 0; i < w; i++) s += d[(j * w + i) * 4 + 1]; m.push(s / w); }
        let r = 0, n = 0;
        for (let j = 4; j < h - 4; j++) { let a = 0; for (let k = -4; k <= 4; k++) a += m[j + k] / 9; r += Math.abs(m[j] - a) / a; n++; }
        return (r / n) * 100;
      };
      pt.setPhase(0.12); pt.teleport(46, 84, 5.2); G.pitch = 0.5; pt.step(1.2);
      for (const s of [1, 0.9, 0.8, 0.7, 0.6]) {
        G.post.scale = s; G.post.full = true; const on = rough();
        G.post.full = false; const off = rough();
        out[s] = { on: +on.toFixed(3), off: +off.toFixed(3) };
      }
      G.post.full = true; G.post.scale = keep;
      return out;
    });
    for (const [s, r] of Object.entries(rows)) t.check(`no bands at sharpness ${s}`, r.on < r.off + 0.09, r);
    for (const [name, yaw, pitch, phase] of [['ahead', 0.6, 0.2, 0.3], ['down', 2.2, 0.75, 0.3], ['dusk', 3.8, 0.3, 0.62], ['shade', 5.2, 0.5, 0.12], ['night', 2.2, 0.5, 0.85]]) {
      await t.page((pt, [y, p, ph]) => { pt.setPhase(ph); pt.teleport(46, 84, y); pt.G.pitch = p; pt.step(1.2); }, [yaw, pitch, phase]);
      await t.shot(name, `Bare rock, ${name}`);
    }
  },
};
