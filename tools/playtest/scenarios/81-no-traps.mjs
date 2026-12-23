/**
 * Can you ever get stuck for good? Thousands of walks and dodges pushed hard into whatever stands in this land, and from where
 * each one ends, every way out tried. A spot nobody can leave is then tried again with the real controls.
 */
export const traps = (query, id) => ({
  query,
  about: `${id}: nowhere you can push yourself into holds you. Expect: from every place a walk or a dodge can end, some direction lets you walk away.`,
  async run(t) {
    await t.page((pt, q) => {
      if (!q) pt.newGame();
      pt.setPhase(0.3); pt.step(1); pt.G.hp = 1e6; pt.G.foes.clear?.(); pt.G.askT = 1e9; pt.G.seen = pt.G.met = true;
    }, query);
    const swept = await t.page((pt) => {
      const G = pt.G, w = G.world, R = 0.45, V = G.ppos.constructor;
      let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const go = (p, a, step, n) => { for (let i = 0; i < n; i++) { p.x += Math.sin(a) * step; p.z += Math.cos(a) * step; w.resolve(p, R); G.siege?.solid(p, R); } };
      // Open ground you can really get to, spread by walking from the fire.
      const free = (x, z) => { const p = new V(x, 0, z); w.resolve(p, R); G.siege?.solid(p, R); return Math.hypot(p.x - x, p.z - z) < 0.02; };
      const seen = new Set(), queue = [], key = (i, j) => i * 4096 + j, f = w.firePos;
      const add = (i, j) => { const k = key(i + 2048, j + 2048); if (seen.has(k)) return; seen.add(k); if (free(i, j)) queue.push([i, j]); };
      for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) add(Math.round(f.x) + i, Math.round(f.z) + j);
      for (let h = 0; h < queue.length; h++) { const [i, j] = queue[h]; add(i + 1, j); add(i - 1, j); add(i, j + 1); add(i, j - 1); }
      const near = queue.filter(([x, z]) => { for (let k = 0; k < 8; k++) if (!free(x + Math.sin(k * Math.PI / 4) * 1.2, z + Math.cos(k * Math.PI / 4) * 1.2)) return true; return false; });
      const held = []; let tried = 0;
      for (let n = 0; n < 6000 && near.length; n++) {
        const [x, z] = near[Math.floor(rnd() * near.length)], p = new V(x, 0, z);
        for (let k = 0; k < 3; k++) go(p, rnd() * Math.PI * 2, rnd() < 0.5 ? 0.12 : 0.3, 14);
        tried++;
        let best = 0;
        for (let k = 0; k < 16 && best < 2.5; k++) { const q = p.clone(); go(q, k * Math.PI / 8, 0.12, 40); best = Math.max(best, Math.hypot(q.x - p.x, q.z - p.z)); }
        if (best < 2.5 && !held.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 1)) held.push({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), best: +best.toFixed(2) });
      }
      return { ground: queue.length, besideThings: near.length, tried, held };
    });
    t.note(swept);
    t.check('the sweep had ground to cover', swept.ground > 2000 && swept.tried === 6000, { ground: swept.ground, tried: swept.tried });
    // The real thing: every direction, walking and then springing.
    const real = await t.page((pt, held) => held.slice(0, 12).map((h) => {
      const G = pt.G; let best = 0;
      for (const jump of [false, true]) for (let k = 0; k < 8 && best < 2.5; k++) {
        pt.teleport(h.x, h.z, k * Math.PI / 4); pt.step(0.1); G.yaw = k * Math.PI / 4;
        G.input.down.add('w'); pt.step(0.5); if (jump) pt.press(' '); pt.step(1.5); G.input.down.delete('w');
        best = Math.max(best, Math.hypot(G.ppos.x - h.x, G.ppos.z - h.z));
      }
      return { ...h, real: +best.toFixed(2) };
    }), swept.held);
    t.check('you can walk or spring away from everywhere', real.every((r) => r.real >= 2.5), real);
    for (const [i, r] of real.filter((r) => r.real < 2.5).slice(0, 3).entries()) {
      await t.page((pt, r) => { pt.teleport(r.x, r.z); pt.step(0.2); }, r);
      await t.shot(`held-${i}`, `Held at (${r.x}, ${r.z})`, { focus: [r.x, 1, r.z], dist: 7, height: 9, angle: 0.5, aim: 0, fov: 55 });
    }
  },
});
export default traps('', 'the valley');
