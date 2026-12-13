export default {
  about: `The block of kit buildings to the right of the barricade in the intro (art/build_city.py, src/citykit.ts), from the street,
before and after it is hit. Expect: walls with depth (sills, frames and ledges that stand out, windows set back), rooms behind
the glass that shift as you move, shops you could walk into; one house already half down, with floors and rods showing; and the
stone house losing its front at 6.3 s. No holes you can see the sky through, no parts floating or fighting for the same place.`,
  query: 'intro=1',
  async run(t) {
    await t.page(async () => { while (!window.__intro) await new Promise((r) => requestAnimationFrame(r)); });
    const look = async (at, name, caption, from, to) => {
      await t.page((pt, at, from, to) => {
        window.__intro.go(1, at);
        const s = window.__intro.stage();
        s.update = () => { s.camera.position.set(...from); s.camera.lookAt(...to); };
      }, at, from, to);
      await t.grab(name, caption);
    };
    await look(5, 'street', 'From across the street, whole', [-8, 2, 24], [14, 9, 2]);
    await look(5, 'eye', 'At the shop windows, eye level', [8.5, 1.9, 24], [14, 3.2, 14]);
    await look(5, 'ruin', 'The ruined house', [-6, 8, 8], [14, 16, -6]);
    await look(5, 'glass', 'The glass block and the brick flats', [-4, 12, 20], [14, 13, 14]);
    await look(8, 'hit', 'The stone house after it is hit', [-5, 5, 12], [14, 12, 2]);
    await look(8, 'hit-near', 'Into the hole', [4, 11, 8], [14, 12.5, 2]);
    await look(5, 'above', 'From the air', [-20, 45, 30], [20, 8, 5]);
    const tris = await t.page(() => { let n = 0, m = 0; window.__intro.stage().block.traverse((o) => { if (o.isMesh && o.visible) { n += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3; m++; } }); return { tris: Math.round(n), meshes: m }; });
    t.check('the block is cheap to draw', tris.tris < 150000 && tris.meshes < 40, tris);
  },
};
