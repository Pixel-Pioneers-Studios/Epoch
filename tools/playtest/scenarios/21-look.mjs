export default {
  about: `How Epoch I looks: the same views at every hour, the lake, fire at night, faces, a hide, the cave. No HUD.
Expect: a sky that matches the far hills; turf, earth and rock with grain, nothing smooth and plastic; the lake holding
the trees and the sky; a night dark enough to fear and light enough to see a wolf in; nothing floating or cut off.`,
  async run(t) {
    const errs = await t.page((pt) => {
      pt.newGame();
      const st = document.createElement('style');
      st.textContent = 'body > *:not(#app), #app > *:not(canvas) { visibility: hidden !important; }';
      document.head.append(st);
      return pt.issues.size;
    });
    t.check('lands without errors', errs === 0);
    const at = async (name, phase, label, shot, go) => {
      await t.page((pt, [p, g]) => { pt.setPhase(p); if (g) pt.teleport(...g); pt.step(1); }, [phase, go ?? null]);
      await t.shot(name, label, shot);
    };
    // Mean brightness of the picture, 0..255: night must be dark, but not black.
    const bright = () => t.page((pt) => {
      pt.draw();
      const c = document.createElement('canvas'); c.width = 64; c.height = 36;
      const x = c.getContext('2d'); x.drawImage(pt.G.renderer.domElement, 0, 0, 64, 36);
      const d = x.getImageData(0, 0, 64, 36).data; let s = 0;
      for (let i = 0; i < d.length; i += 4) s += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      return +(s / (64 * 36)).toFixed(1);
    });
    const lum = {};
    for (const [n, p] of [['dawn', 0.05], ['morning', 0.15], ['noon', 0.35], ['dusk', 0.64], ['night', 0.82]]) {
      await at(n, p, `${n}, where you land, game camera`);
      lum[n] = await bright();
    }
    t.note(lum);
    t.check('night is dark but readable', lum.night > 14 && lum.night < 60, JSON.stringify(lum));
    t.check('noon is bright, not washed out', lum.noon > 70 && lum.noon < 175, JSON.stringify(lum));
    const vista = { focus: 'camp', dist: 60, height: 14, angle: 0.8, aim: 4, fov: 55 };
    await at('vista-noon', 0.3, 'The valley at noon', vista, [34, 40, -2.3]);
    await at('vista-dusk', 0.655, 'The valley at dusk', vista);
    await at('vista-night', 0.85, 'The valley by moonlight', vista);
    await at('sunset', 0.655, 'Looking into the low sun', { focus: [-2, 0, 6], dist: 13, height: 1.7, angle: 2.09, aim: 4.5, fov: 60 }, [12, 12, -2]);
    await at('ground', 0.2, 'Turf, earth and stones up close', { focus: [-30, 0, 14], dist: 5, height: 1.5, angle: 0.5, aim: 0, fov: 50 }, [-27, 20, 2.6]);
    await at('forest', 0.28, 'In the forest, game camera', undefined, [26, -14, 2.4]);
    await at('player-close', 0.3, 'The traveler', { focus: 'player', dist: 2.4, height: 1.6, aim: 1.3, angle: 0.6, fov: 35 }, [0, 12, 3.14]);
    const n = (await t.state()).npcs.find((x) => x.visible && !x.inside);
    if (n) {
      await t.shot('npc-face', 'A face', { focus: 'npc:' + n.name, dist: 1.6, height: 1.5, aim: 1.45, angle: 0.4, fov: 30 });
      await t.shot('npc-body', 'A body, hide and hair', { focus: 'npc:' + n.name, dist: 4, height: 1.5, aim: 0.9, angle: 0.6 });
    }
    await t.shot('hides', 'Skins spread by the cave', { focus: [-1.7, 0, -7], dist: 4.5, height: 2, aim: 0, angle: 0.3, fov: 45 });
    await t.shot('deer', 'A deer', { focus: 'deer:0', dist: 3.4, height: 1.5, aim: 0.9, angle: 1 });
    const lake = [-104, -1.2, 92];
    await at('lake', 0.3, 'The lake by day', { focus: lake, dist: 38, height: 4, angle: 0.5, aim: 1, fov: 50 }, [-84, 74, -0.78]);
    await at('lake-player', 0.3, 'From the beach, game camera');
    await at('lake-dusk', 0.65, 'The lake at dusk', { focus: lake, dist: 34, height: 3, angle: 0.7, aim: 2, fov: 55 });
    await at('lake-night', 0.84, 'The lake under the moon', { focus: lake, dist: 34, height: 3, angle: 0.7, aim: 2, fov: 55 });
    await t.page((pt) => { pt.teleport(0.5, 8, Math.PI); pt.G.fireLit = true; pt.G.fuel = 100; pt.step(1); });
    await t.shot('fire-night', 'The fire at night, game camera');
    await t.shot('fire-close', 'The fire close up', { focus: 'fire', dist: 4, height: 1.4, aim: 0.7, angle: 0.4, fov: 45 });
    await t.page((pt) => { pt.setPhase(0.3); pt.G.enter('cave'); pt.step(2); });
    await t.shot('cave', 'In the cave, game camera');
    // The floor pool's soft disc once came from a 2D canvas, and Safari's upload of its nearly clear pixels gave them random
    // colours: speckles on the floor. Headless Chrome never showed them, so check the texture itself: white pixel data.
    const pool = await t.page((pt) => {
      const m = pt.G.interior?.root.children.find((c) => c.material?.blending === 2)?.material.map; // additive: the pool
      const d = m?.image?.data;
      return { data: !!d && !m.isCanvasTexture, white: !!d && d.every((v, i) => i % 4 === 3 || v === 255) };
    });
    t.check('the cave floor pool is plain white light, no canvas', pool.data && pool.white, pool);
    const unsettledIn = await t.page((pt) => {
      // Any 2D canvas with see-through pixels must come through canvasTexture(): Safari wraps its dithered soft edges into
      // saturated specks otherwise (src/canvas-texture.ts). Opaque canvases are safe as they are.
      const bad = new Set();
      pt.G.scene.traverse((o) => {
        for (const m of [o.material].flat()) {
          const map = m?.map;
          if (!map?.isCanvasTexture || map.userData.settled || bad.has(o.name || o.type)) continue;
          const c = map.image, d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
          if (d?.some((v, i) => i % 4 === 3 && v < 255)) bad.add(o.name || o.type);
        }
      });
      return [...bad];
    });
    t.check('see-through canvas textures in the cave go through canvasTexture()', unsettledIn.length === 0, unsettledIn);
    await t.page((pt) => { pt.leave(); pt.step(1); });
    await t.shot('cave-mouth', 'Back outside');
    const unsettledOut = await t.page((pt) => {
      // Any 2D canvas with see-through pixels must come through canvasTexture(): Safari wraps its dithered soft edges into
      // saturated specks otherwise (src/canvas-texture.ts). Opaque canvases are safe as they are.
      const bad = new Set();
      pt.G.scene.traverse((o) => {
        for (const m of [o.material].flat()) {
          const map = m?.map;
          if (!map?.isCanvasTexture || map.userData.settled || bad.has(o.name || o.type)) continue;
          const c = map.image, d = c.getContext('2d')?.getImageData(0, 0, c.width, c.height).data;
          if (d?.some((v, i) => i % 4 === 3 && v < 255)) bad.add(o.name || o.type);
        }
      });
      return [...bad];
    });
    t.check('see-through canvas textures outside go through canvasTexture()', unsettledOut.length === 0, unsettledOut);
    // Every setting has to draw the same world, only plainer.
    const plain = await t.page(async (pt) => {
      const G = pt.G, s = { ...(await import('/Epoch/src/settings.ts')).DEFAULTS };
      pt.setPhase(0.3); pt.step(0.5);
      G.applySettings({ ...s, effects: 'low', shadows: 'off', resolution: 1 });
      return [G.post.full, G.world.water.mirror, G.sun.castShadow];
    });
    const low = await bright();
    await t.shot('plain', 'Effects low, shadows off');
    await t.page(async (pt) => { const s = (await import('/Epoch/src/settings.ts')).DEFAULTS; pt.G.applySettings({ ...s }); pt.step(0.2); });
    const high = await bright();
    t.check('low effects draw the same world', plain.every((x) => x === false) && Math.abs(low - high) < 30, { low, high });
    await at('nightfall', 0.695, 'The darkest moment: the sun down and the moon not yet up', { focus: 'fire', dist: 9, height: 2, aim: 1, angle: 0.4 });
    const fall = await bright();
    t.check('nightfall is not black', fall > 14, fall);
    // The ice ages of the first time skip: snow on everything, the lake frozen, a pale sky.
    const ice = await t.page((pt) => {
      const G = pt.G; pt.setPhase(0.3); G.beginTimeSkip();
      return pt.until(() => G.mode === 'skip' && G.chill > 0.85, 60);
    });
    if (ice >= 0) {
      await t.shot('ice', 'Deep in an ice age, as the time skip shows it');
      await t.shot('ice-lake', 'The frozen lake', { focus: lake, dist: 34, height: 4, angle: 0.7, aim: 1, fov: 55 });
    }
    t.check('the ice comes', ice >= 0, ice);
  },
};
