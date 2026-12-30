/** The 2879 kit (src/powers.ts): Med patch, Stun bolt, Cutter, offered on F beside the hand way. */
export default {
  about: `Epoch I's valley. The pack holds the kit; taking it puts each power on F next to the slow way on E. The cutter on
a stick gives a bundle of three. A use someone sees raises Divergence and that person won't learn the craft from you this
epoch; a use nobody sees changes nothing. The stun bolt is offered on a wolf within reach, last in line, and drops it.
In Epoch III each power drives Sovereign off once ever, then fails.`,
  async run(t) {
    const pack = await t.page((pt) => {
      pt.newGame(false); const G = pt.G;
      G.hp = 1e6; G.preds?.forEach((p) => G.predOff(p));
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      const before = { kit: G.kitOn, alt: null };
      G.openPack(); pt.step(0.5);
      const btns = [...document.querySelectorAll('#dlg-opts button')];
      const take = btns.find((b) => /Take the 2879 kit/.test(b.textContent));
      take?.click(); pt.step(0.5);
      return { before: before.kit, offered: !!take, after: G.kitOn, open: G.talking() };
    });
    t.note(pack);
    t.check('the pack offers the kit, and taking it puts it on you', !pack.before && pack.offered && pack.after && !pack.open, pack);

    const cut = await t.page((pt) => {
      const G = pt.G, W = G.world;
      const sticks = W.pickups.filter((p) => p.kind === 'stick' && p.active);
      const a = sticks[0], b = sticks.find((p) => p.pos.distanceTo(a.pos) > 80) ?? sticks[sticks.length - 1];
      const n = G.npcs.find((x) => x.hp > 0 && x.task === 'wander') ?? G.npcs[0];
      // Seen: someone at your side.
      n.pos.copy(a.pos).add(a.pos.clone().sub(a.pos).setX(3));
      const it = G.pickupInteraction(a, W.pickups.indexOf(a));
      const label = it.alt?.label ?? null, eLabel = it.label;
      const s0 = G.inv.stick, d0 = G.divergence;
      it.alt.action();
      const seen = { got: G.inv.stick - s0, rise: +(G.divergence - d0).toFixed(2), blocks: G.powers.blocks(n, 'spear') ?? null, heal: G.powers.blocks(n, 'heal') ?? null };
      // The witness's teach option says why.
      G.inv.spear = Math.max(1, G.inv.spear); G.renderDialogue(n, '');
      const opts = [...document.querySelectorAll('#dlg-opts button')].map((x) => x.textContent);
      G.closeDialogue();
      // Unseen: everyone far away.
      const far = G.npcs.map((x) => x.pos.clone());
      G.npcs.forEach((x, i) => x.pos.set(b.pos.x + 400 + i, x.pos.y, b.pos.z + 400));
      const d1 = G.divergence, s1 = G.inv.stick;
      G.pickupInteraction(b, W.pickups.indexOf(b)).alt.action();
      const unseen = { got: G.inv.stick - s1, rise: +(G.divergence - d1).toFixed(2) };
      G.npcs.forEach((x, i) => x.pos.copy(far[i]));
      return { label, eLabel, seen, unseen, witness: n.name, taught: opts.filter((o) => /saw your cutter/.test(o)) };
    });
    t.note(cut);
    t.check('the cutter is on F beside gathering, and cuts a bundle of three', /cutter/.test(cut.label) && /they will see/.test(cut.label) && /Gather/.test(cut.eLabel) && cut.seen.got === 3 && cut.unseen.got === 3, cut);
    t.check('seen, it raises Divergence; unseen, nothing', cut.seen.rise > 0 && cut.unseen.rise === 0, cut);
    t.check('the one who saw it won\'t learn the spear from you, and the teach option says so; healing still open', /saw your cutter/.test(cut.seen.blocks ?? '') && cut.seen.heal === null && cut.taught.length > 0, cut);

    const bolt = await t.page((pt) => {
      const G = pt.G;
      const p = G.preds[0];
      if (!p) return { none: true };
      p.state = 'stalk'; p.hp = Math.max(p.hp, 50);
      p.pos.copy(G.ppos).add(G.ppos.clone().sub(G.ppos).setX(6));
      const got = [];
      G.powers.interactions((d, max, make, id, rank) => got.push({ id, rank, it: make() }));
      const c = got.find((x) => x.id === 'bolt');
      const out = { rank: c?.rank, label: c?.it.label, alt: c?.it.alt?.label ?? null, disabled: c?.it.disabled ?? null };
      c?.it.alt?.action();
      pt.step(0.5);
      return { ...out, state: p.state };
    });
    t.note(bolt);
    t.check('a wolf within reach: the stun bolt is on F, last in line, and drops it', !bolt.none && bolt.rank > 1.9 && /Stun bolt the wolf/.test(bolt.alt ?? '') && /spear/.test(bolt.disabled ?? '') && bolt.state === 'dead', bolt);

    const sov = await t.page((pt) => {
      pt.resume(3, 50); const G = pt.G, C = G.chase3;
      G.kitOn = true;
      const r = G.sovereign.rec; r.used = [];
      return { bolt1: C.power('bolt'), bolt2: C.power('bolt'), cutter1: C.power('cutter'), cutter2: C.power('cutter'), used: [...r.used] };
    });
    t.note(sov);
    t.check('on Sovereign each power works once ever, then fails', sov.bolt1 === true && sov.bolt2 === false && sov.cutter1 === true && sov.cutter2 === false, sov);
  },
};
