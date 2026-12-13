export default {
  about: `Trees and bushes: near, far, against the sky, behind somebody who is talking, at dusk and in the snow; and what they cost to draw.
Expect: needles on drooping boughs and leaves on twigs, with sky showing through; trunks that run up into the crown; no flat cards,
hard-edged shards or lumps; no jump as a tree changes to its light version; shadows dappled, not solid.`,
  async run(t) {
    const trees = await t.page((pt) => {
      pt.newGame();
      const st = document.createElement('style');
      st.textContent = 'body > *:not(#app), #app > *:not(canvas) { visibility: hidden !important; }';
      document.head.append(st);
      pt.setPhase(0.28); pt.step(3);
      // The loneliest tree of each kind in the valley: nothing else in front of it.
      const all = pt.G.world.scenery.filter((o) => o.children[0]?.name !== undefined && pt.G.world.trees.some((p) => Math.hypot(p.x - o.position.x, p.z - o.position.z) < 0.01));
      const kind = (o) => { let k = ''; o.traverse((m) => { if (m.userData.prop) k = k || m.userData.prop; }); return k; };
      const room = (o) => Math.min(...all.filter((q) => q !== o).map((q) => q.position.distanceTo(o.position)));
      const pick = (re) => all.filter((o) => re.test(kind(o))).sort((a, b) => room(b) - room(a)).slice(0, 2).map((o) => [o.position.x, o.position.y, o.position.z]);
      const any = [...all].sort((a, b) => room(b) - room(a)).slice(0, 4).map((o) => [o.position.x, o.position.y, o.position.z]);
      return { pine: pick(/^pine/), broad: pick(/^broad/), any };
    });
    t.note(trees);
    const list = trees.pine.length ? [['pine', trees.pine[0]], ['pine2', trees.pine[1]], ['broad', trees.broad[0]], ['broad2', trees.broad[1]]] : trees.any.map((p, i) => [`tree${i}`, p]);
    for (const [name, at] of list) {
      await t.page((pt, [x, , z]) => { pt.teleport(x + 8, z + 8, 0.78); pt.step(1.5); }, at);
      await t.shot(name, `${name}, whole`, { focus: at, dist: 11, height: 2.2, aim: 3, angle: 0.9, fov: 45 });
      await t.shot(`${name}-near`, `${name}, from under the edge of the crown`, { focus: at, dist: 3.6, height: 1.7, aim: 2.4, angle: 0.9, fov: 55 });
    }
    const at = async (name, label, phase, go, shot) => {
      await t.page((pt, [p, g]) => { pt.setPhase(p); if (g) pt.teleport(...g); pt.step(1.5); }, [phase, go]);
      await t.shot(name, label, shot);
    };
    await at('forest', 'In the forest, game camera', 0.28, [26, -14, 2.4]);
    await at('edge', 'The edge of the forest, from the camp', 0.2, [10, 6, 2.5]);
    await at('wilds', 'Out in the wilds, where the light versions are', 0.3, [-70, -95, 3.6]);
    await at('hill', 'Forest on the far hills', 0.3, [34, 40, -2.3], { focus: 'camp', dist: 60, height: 14, angle: 0.8, aim: 4, fov: 55 });
    await at('dusk', 'Against the low sun', 0.64, [26, -14, 1.6]);
    await at('night', 'By moonlight', 0.84, [26, -14, 2.4]);
    // The change from full to light, a step either side of it.
    await t.page((pt) => { pt.setPhase(0.28); pt.step(0.5); });
    const cost = await t.page((pt) => {
      const G = pt.G, r = G.renderer, gl = r.getContext(), px = new Uint8Array(4), out = {};
      const old = r.getPixelRatio();
      r.setPixelRatio(2.25); // 2880x1620
      const keep = G.post.scale; G.post.scale = 1;
      for (const [name, go] of Object.entries({ forest: [26, -14, 2.4], camp: [4, 12, 0], wilds: [-70, -95, 3.6] })) {
        pt.teleport(...go); pt.step(2);
        const ms = [];
        for (let k = 0; k < 7; k++) {
          const t0 = Date.now(); // performance.now() is the game's own clock in here
          for (let i = 0; i < 12; i++) { pt.draw(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } // waits for the card to finish
          ms.push((Date.now() - t0) / 12);
        }
        ms.sort((a, b) => a - b);
        out[name] = { ms: +ms[3].toFixed(1), draws: r.info.render.calls, triangles: r.info.render.triangles };
      }
      r.setPixelRatio(old); G.post.scale = keep;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      out.gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?';
      return out;
    });
    t.note(cost);
    for (const n of ['forest', 'camp', 'wilds']) t.check(`${n}: within budget (2.6 million triangles)`, cost[n].triangles < 2.6e6, cost[n]);
  },
};
