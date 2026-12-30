/** The God route's last selfish step (src/selfish.ts): the Epoch V plague. */
export default {
  about: `With the first three steps behind him and Divergence held at 100, in the Epoch V plague Oren keeps the med patches
for himself near someone sick: before it the F option on them is the patch, after it, never again.`,
  query: 'epoch=5&div=100',
  async run(t) {
    const r = await t.page((pt) => {
      const G = pt.G, P = G.city5?.plague;
      if (!P) return { none: true };
      G.arrival = null; G.hp = 1e6;
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      G.kitOn = true;
      const n = G.npcs.find((x) => x.hp > 0 && !x.inside) ?? G.npcs[0];
      pt.teleport(n.pos.x, n.pos.z - 1.5, 0);
      P.on = true; P.of(n).s = 2;
      const i = G.npcs.indexOf(n);
      G.done.add(`plague:asked:${i}`);
      const alt = () => { const got = []; P.interactions((d, max, make) => got.push(make())); return got.map((x) => x.alt?.label ?? null); };
      const before = alt();
      ['self:1', 'self:2', 'self:3'].forEach((k) => G.done.add(k));
      G.div.held = 2000; G.selfish.since = 100;
      pt.step(0.3);
      n.pos.set(G.ppos.x, n.pos.y, G.ppos.z + 1.5);
      const self = [...G.done].filter((k) => k.startsWith('self:'));
      return { before, after: alt(), self, v: G.div.v, route: G.route, who: n.name };
    });
    t.note(r);
    t.check('Epoch V plague, God: the patch was on F; after step 4 it never is', !r.none && r.before.some((a) => /med patch/.test(a ?? '')) && r.self.includes('self:4') && !r.after.some((a) => /med patch/.test(a ?? '')) && r.v === 100 && r.route === 'god', r);
  },
};
