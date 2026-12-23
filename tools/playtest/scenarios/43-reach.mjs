/** Sets the game up for this land's gate (`teach`) or favor (`ready`); the lessons themselves are other scenarios. */
const setUp = (pt, [q, what]) => {
  const G = pt.G, free = () => G.npcs.find((n) => n.role === 'none' || n.role === 'soldier');
  if (what === 'ready') G.met = G.contacted = true;
  if (q === '') G.everLit = true;
  else if (q === 'epoch=2' && !G.has('farmer')) free().role = 'farmer';
  else if (q === 'epoch=3' && what === 'teach') free().role = 'smith';
  else if ((q === 'epoch=4' || q === 'epoch=5') && what === 'teach') free().role = 'ironsmith';
};

export const reach = (query, id) => ({
  query,
  about: `The shut-in find and the favor of ${id}. Expect: a find ringed by thicket, reeds or fallen stone you can see into but
not walk through, with one way in facing the camp that says what you would need to teach first; once taught, it opens (burns, is
cut, is levered aside) and you can walk in and take the find. Separately, somebody comes to ask a favor, it goes on the compass,
what they asked for is out in the land and looks like what the text says, and you bring it back to them.`,
  async run(t) {
    await t.page((pt, q) => {
      if (!q) pt.newGame();
      if (q === 'epoch=5') for (const n of pt.G.npcs) if (n.role === 'ironsmith') n.role = 'none'; // it may come with one from Epoch IV
      pt.setPhase(0.3); pt.step(1); pt.G.hp = 1e6; pt.G.foes.clear?.();
    }, query);

    // The ring, shut.
    const ring = await t.page((pt) => {
      const G = pt.G, s = G.finds.spots.find((x) => x.ring);
      if (!s) return null;
      const R = s.ring, out = Math.atan2(R.door.z - s.pos.z, R.door.x - s.pos.x);
      pt.teleport(R.door.x + Math.cos(out) * 2.4, R.door.z + Math.sin(out) * 2.4, Math.atan2(-Math.cos(out), -Math.sin(out)));
      pt.step(1);
      const it = G.findInteraction();
      return { id: s.find.id, solid: s.find.solid ?? 0, x: s.pos.x, y: s.pos.y, z: s.pos.z, r: R.r, door: [R.door.x, R.door.y, R.door.z], label: it?.label ?? '', disabled: it?.disabled ?? '' };
    });
    t.check('this land has a shut-in find', !!ring, ring);
    if (!ring) return;
    t.note(ring);
    t.check('the way in says what to teach first', /teach|train|fire/i.test(ring.disabled), ring);
    await t.shot('shut-eye', 'At the way in, shut, game camera');
    await t.shot('shut-above', 'The ring from above, shut', { focus: [ring.x, ring.y, ring.z], dist: 16, height: 14, angle: 0.6, aim: 0, fov: 55 });
    const pushed = await t.page((pt, c) => {
      const G = pt.G; G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z); G.input.down.add('w'); pt.step(4); G.input.down.delete('w');
      return +Math.hypot(G.ppos.x - c.x, G.ppos.z - c.z).toFixed(1);
    }, ring);
    t.check('you cannot push through it shut', pushed > ring.r - 0.5, { pushed, r: ring.r });

    // Taught: open it, walk in, take it.
    await t.page(setUp, [query, 'teach']);
    const opened = await t.page((pt, c) => {
      const G = pt.G; pt.teleport(c.door[0] + (c.door[0] - c.x) * 0.15, c.door[2] + (c.door[2] - c.z) * 0.15, Math.atan2(c.x - c.door[0], c.z - c.door[2])); pt.step(0.5);
      const it = G.findInteraction();
      const before = { label: it?.label, disabled: it?.disabled };
      pt.interact(); pt.step(1);
      return before;
    }, ring);
    t.note(opened);
    t.check('once taught, the way in can be used', !!opened.label && !opened.disabled, opened);
    await t.shot('opening', 'It opens, a second in, game camera');
    await t.page((pt) => pt.step(3));
    await t.shot('open-above', 'The ring from above, open', { focus: [ring.x, ring.y, ring.z], dist: 16, height: 14, angle: 0.6, aim: 0, fov: 55 });
    const took = await t.page((pt, c) => {
      const G = pt.G, w = pt.walkTo([c.x, c.y, c.z], { reach: 1.8 + c.solid, max: 20 });
      const it = G.findInteraction(); const label = it?.label ?? ''; pt.interact(); pt.step(0.5);
      return { walked: w, label, done: G.done.has(`find:${c.id}`) };
    }, ring);
    t.check('you can walk in once it is open', took.walked >= 0, took);
    t.check('and take what is inside', took.done, took);
    await t.shot('inside', 'Inside, game camera');

    // The favor.
    await t.page(setUp, [query, 'ready']);
    const ask = await t.page((pt) => {
      const G = pt.G, F = G.favors; pt.teleport(G.world.firePos.x + 4, G.world.firePos.z + 4); pt.step(1);
      const p = F.pitch(G.npcs);
      if (!p) return null;
      G.openNpc(p.n, p.text);
      return { who: p.n.name, text: p.text };
    });
    t.check('somebody has a favor to ask', !!ask, ask);
    if (!ask) return;
    t.note(ask);
    await t.shot('ask', 'They ask, game camera');
    const fav = await t.page((pt) => {
      const G = pt.G, F = G.favors, n = G.npcs.find((x) => x === G.dialogueNpc), o = [];
      F.options(n, o, (s) => G.openNpc(n, s));
      o[0]?.fn();
      G.closeDialogue();
      const l = F.live[0];
      return { yes: o[0]?.label, id: l.f.id, pos: [l.pos.x, l.pos.y, l.pos.z], mark: F.marks()[0]?.[0], rows: F.rows(), picks: !!l.f.build };
    });
    t.note(fav);
    t.check('saying yes puts it on the compass and the goals', !!fav.mark && fav.rows.length === 1, fav);
    const got = await t.page((pt, f) => {
      const G = pt.G;
      pt.teleport(f.pos[0] + 5, f.pos[2] + 5, Math.atan2(-1, -1)); pt.step(1.5);
      if (f.picks) { pt.walkTo(f.pos, { reach: 2, max: 10 }); pt.interact(); }
      pt.step(0.5);
      return G.done.has(`favor:${f.id}:got`);
    }, fav);
    t.check('what they asked for is out there, and you have it', got, fav);
    await t.shot('found', 'What they asked for, out in the land', { focus: fav.pos, dist: 8, height: 3, angle: 0.8, aim: 0.5, fov: 50 });
    const back = await t.page((pt, f) => {
      const G = pt.G, F = G.favors, n = G.npcs.find((x) => x.name === f.who), o = [];
      // Back with them, the way a player comes back: stand in front of them and talk.
      pt.teleport(n.pos.x + 2, n.pos.z + 2, Math.atan2(-1, -1)); pt.step(0.5); G.openNpc(n);
      F.options(n, o, (s) => G.openNpc(n, s));
      const labels = o.map((x) => x.label + (x.disabled ? ` [${x.disabled}]` : ''));
      o[0]?.fn();
      return { labels, done: G.done.has(`favor:${f.id}`), rows: F.rows() };
    }, { ...fav, who: ask.who });
    t.note(back);
    t.check('you can bring it back and it is over', back.done && !back.rows.length, back);
    await t.shot('thanks', 'Their answer, game camera');
    await t.page((pt) => pt.G.closeDialogue());
    await t.film('after', 'What they do after your answer (the text says they act on it)', { game: true, frames: 8, every: 0.5, caption: `npc:${ask.who}` });
    await t.page((pt) => { pt.G.hp = 100; });
  },
});
export default reach('', 'the valley');
