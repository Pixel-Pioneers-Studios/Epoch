/** Seconds each person or beast spends pushing at something instead of getting anywhere, per minute of walking. */
export const watch = (pt, secs) => {
  const G = pt.G, rec = new Map(), out = { walked: 0, pushed: 0, worst: [] };
  const each = (k, key, pos, want) => {
    const r = rec.get(key) ?? { name: k, x: pos.x, z: pos.z, n: 0, want: 0, bad: 0, walk: 0, at: null };
    rec.set(key, r);
    r.n++; r.want += want;
    if (r.n < 30) return;
    const got = Math.hypot(pos.x - r.x, pos.z - r.z);
    if (r.want > 0.6) { r.walk += 0.5; if (got < r.want * 0.3) { r.bad += 0.5; r.at = [+pos.x.toFixed(1), +pos.z.toFixed(1)]; } }
    r.x = pos.x; r.z = pos.z; r.n = 0; r.want = 0;
  };
  out.talked = 0;
  for (let i = 0; i < secs * 60; i++) {
    pt.step(1 / 60);
    if (G.dialogueNpc) { out.talked++; out.with = G.dialogueNpc.name; }
    for (const n of G.npcs) if (n.rig.root.visible && !n.inside && n.task !== 'down') each(`${n.name}/${n.task}`, n, n.pos, n.gait / 60);
    G.villagers.forEach((v, k) => { if (v.rig.root.visible && v.target) each(`villager${k}`, v, v.pos, 1.2 / 60); });
    for (const p of G.preds) if (p.state !== 'off' && p.state !== 'dead' && p.moving && p.state !== 'recover') each(`${p.kind}/${p.state}`, p, p.pos, p.speed / 60);
  }
  for (const r of rec.values()) { out.walked += r.walk; out.pushed += r.bad; if (r.bad > 2) out.worst.push([r.name, r.bad, r.at]); }
  out.worst.sort((a, b) => b[1] - a[1]); out.worst.length = Math.min(8, out.worst.length);
  out.share = +(out.pushed / Math.max(1, out.walked)).toFixed(3);
  return out;
};
export const epochs = (query, name) => ({
  query,
  about: `Everybody walks round things, not into them (${name}): two minutes by day and one by night, counting every half second spent pushing at
something. Expect: hardly any; nobody marching on the spot against a wall, a trunk or a rock.`,
  async run(t) {
    if (!query) await t.page((pt) => pt.newGame());
    else await t.step(2);
    // Nobody has met you yet, so a stranger walks over and the talk would stay open the whole test: meet them first,
    // send back anyone already on the way, and close any talk (as in 45-doctor).
    await t.page((pt) => {
      const G = pt.G;
      G.met = G.contacted = true; G.askT = 1e9; // and nobody walks over later to ask for something
      G.npcs.forEach((n) => { if (n.task === 'approach') { n.task = 'wander'; n.ask = null; n.target = null; n.wait = 2; } });
      if (G.dialogueNpc) G.closeDialogue();
    });
    for (const [label, phase, secs, at] of [['day', 0.1, 100, null], ['dusk and night', 0.6, 60, null]]) {
      await t.page((pt, [p]) => { pt.setPhase(p); pt.G.hp = 1e6; }, [phase, at]);
      const r = await t.page(watch, secs);
      t.note({ label, ...r });
      t.check(`${label}: walking, not pushing`, r.share < 0.04, r);
      t.check(`${label}: nobody comes over to talk`, r.talked === 0, { frames: r.talked, with: r.with });
    }
    await t.page((pt) => { pt.G.hp = 100; });
  },
});
export default epochs('', 'Epoch I');
