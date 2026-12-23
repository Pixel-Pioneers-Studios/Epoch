import { clean } from './66-assembly.mjs';

export default {
  about: `Three slips the playtester found in Epoch V. A sick person with a bed, shut in where the way-finding sees no way out, used to stand there for good:
expect them in bed all the same. A message from the land you left used to come up in the new one. The ending's title pushed the results off a 720 px screen.`,
  query: 'epoch=5',
  async run(t) {
    const w = await t.page((pt) => {
      const G = pt.G, c = G.city5, p = c.plague;
      const v = G.villagers.find((o) => p.of(o).s === 0), h = p.of(v);
      return { ok: !!v, ill: Object.keys(h) };
    });
    t.note(w);
    await t.page(clean, {});
    const r = await t.page((pt) => {
      const G = pt.G, c = G.city5, p = c.plague;
      pt.until(() => p.sick().some((o) => !o.name && p.of(o).bed < 0), 60);
      const v = p.sick().find((o) => !o.name && p.of(o).bed < 0);
      if (!v) return { none: true };
      p.lead(v); pt.step(0.5);
      const bed = c.bed(p.of(v).bed), x = v.pos.x, z = v.pos.z;
      for (let i = 0; i < 16; i++) { // a ring of posts, too close together to pass
        const a = i * Math.PI / 8, q = { x: x + Math.cos(a) * 1.6, z: z + Math.sin(a) * 1.6 };
        G.world.colliders.push({ ...q, r: 0.3 }); G.world.nav.block(q.x, q.z, 0.3);
      }
      G.world.nav.forget(v);
      const from = Math.hypot(bed.x - v.pos.x, bed.z - v.pos.z);
      // Long enough for the walk; kept ill, so that what is measured is the walk.
      const h = p.of(v), t0 = h.t, took = pt.until(() => { h.t = t0; return Math.hypot(bed.x - v.pos.x, bed.z - v.pos.z) < 0.6; }, 240);
      return { from: +from.toFixed(1), left: +Math.hypot(bed.x - v.pos.x, bed.z - v.pos.z).toFixed(1), took: +took.toFixed?.(1) };
    });
    t.check('a sick person shut in on all sides still gets to their bed', r.left < 0.7, r);
    const ui = await t.page((pt) => {
      const G = pt.G, old = new G.ui.constructor(), box = document.getElementById('toasts');
      old.toast('left over, one', 'big'); old.toast('left over, two', 'big');
      old.wipe();
      old.toast('left over, three', 'big'); old.nextBig(); old.bigNow = null; old.nextBig();
      return { box: box.textContent };
    });
    t.check('a message from the land before does not come up in this one', !/left over/.test(ui.box), ui);
    for (const [name, title] of [['en', null], ['es', 'La peste intramuros'], ['long', 'The Plague Inside the Walls']]) {
      const s = await t.page((pt, title) => {
        const el = document.getElementById('summary'), h = document.getElementById('sum-title'), was = h.textContent;
        if (title) h.textContent = title;
        el.classList.remove('hidden');
        const b = h.getBoundingClientRect(), n = Math.round(b.height / parseFloat(getComputedStyle(h).lineHeight) || b.height / (parseFloat(getComputedStyle(h).fontSize) * 1.2));
        el.classList.add('hidden'); const out = { title: h.textContent, h: Math.round(b.height), lines: n, wide: innerWidth };
        h.textContent = was; return out;
      }, title);
      t.check(`the ending's title takes two lines at most (${name})`, s.h < 130, s);
    }
  },
};
