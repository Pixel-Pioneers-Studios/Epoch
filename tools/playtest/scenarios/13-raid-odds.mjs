export default {
  about: `How the raid goes without you in the line, to judge the balance: soldiers drilled by hand should usually put up a
fight on their own and lose some grain; soldiers drilled through the wrist link should break without you beside them; four
hand-drilled soldiers with iron spearheads should hold. Nobody may get stuck: every raid has to end.`,
  query: 'epoch=4',
  async run(t) {
    const one = (pt, count, how, heads) => {
      const G = pt.G, s = G.siege;
      s.clearField();
      G.closeDialogue();
      G.met = G.contacted = G.seen = G.armed = G.bloomBuilt = true; G.raided = false; G.granary = 16; G.ironheads = heads; G.askT = 1e9;
      const pool = G.npcs.filter((n) => ['none', 'farmer', 'soldier'].includes(n.role));
      pool.forEach((n, i) => { n.role = i < count ? 'soldier' : 'none'; n.drilled = how; n.task = 'wander'; n.hp = 100; if (i < count) s.outfit(n); });
      pt.teleport(G.world.firePos.x, G.world.firePos.z - 12);
      pt.setPhase(0.75);
      s.soldiers().forEach((n) => { n.was = `${n.pos.x.toFixed(1)},${n.pos.z.toFixed(1)}`; });
      s.begin();
      pt.until(() => s.raiders.some((r) => r.state !== 'ship' && r.pos.distanceTo(s.breach) < 10), 60);
      const posted = s.soldiers().filter((n) => n.pos.distanceTo(s.breach) < 6).length;
      const late = s.soldiers().filter((n) => n.pos.distanceTo(s.breach) >= 6).map((n) => `${n.task} ${n.was} -> ${n.pos.x.toFixed(1)},${n.pos.z.toFixed(1)}${n.inside ? ' inside' : ''}`);
      const t = pt.until(() => !s.alarm, 240);
      return { count, how, heads, posted, late, t, ...s.stats, broke: s.broke, states: t < 0 ? s.raiders.map((r) => `${r.state}@${r.pos.x | 0},${r.pos.z | 0}`) : '' };
    };
    const out = [];
    for (const [c, h, i] of [[2, 'hand', 0], [2, 'hand', 0], [2, 'link', 0], [2, 'link', 0], [4, 'clean', 4], [4, 'clean', 4]]) out.push(await t.page(one, c, h, i));
    out.forEach((o) => t.note(o));
    const boxed = await t.page((pt) => {
      const G = pt.G, s = G.siege, f = G.world.firePos, n = s.soldiers()[0];
      s.clearField(); G.raided = false;
      n.pos.set(f.x + 9, 0, f.z + 9); pt.prevPos.clear(); n.task = 'wander';
      for (let i = 0; i < 16; i++) G.world.block(n.pos.x + Math.cos(i / 8 * Math.PI) * 2.2, n.pos.z + Math.sin(i / 8 * Math.PI) * 2.2, 0.6);
      s.begin();
      return { out: pt.until(() => n.pos.distanceTo(s.breach) < 6, 30), at: n.pos.toArray().map(Math.round) };
    });
    t.check('a soldier shut in between houses still gets out', boxed.out >= 0, boxed);
    t.check('every raid ends', out.every((o) => o.t >= 0), out.filter((o) => o.t < 0));
    t.check('every soldier is at the breach when the first raider gets there', out.every((o) => o.posted === o.count), out.map((o) => `${o.posted}/${o.count} ${o.late.join(' ')}`));
    t.check('a vision\'s drill breaks without you', out.filter((o) => o.how === 'link').every((o) => o.broke));
    t.check('once the line is gone they find the storehouse', out.filter((o) => o.how === 'link').every((o) => o.lost >= 8), out.map((o) => o.lost));
    t.check('four good soldiers with iron hold', out.slice(4).some((o) => !o.broke));
  },
};
