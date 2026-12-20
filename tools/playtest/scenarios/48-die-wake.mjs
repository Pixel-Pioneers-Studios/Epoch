export default {
  about: `Where you wake after dying, in the two cases 48-die-early does not cover. (a) You lit the fire, walked off and were
killed far away: you wake beside the fire, facing it. (b) You die to the black wolf on the slope before meeting anyone:
you come to where you fell, the wolf gone, and the tribe took the bitten one home without you (the opening goes on). (c) Killed in sight of the tribe: they
run to you, one kneels at your side, and is still beside you when you wake.`,
  async run(t) {
    // The slope first: newGame() on the same page does not undo a lit fire.
    const b = await t.page((pt) => {
      pt.newGame(true); const G = pt.G;
      const at = pt.until(() => G.days.hunt === 'attack', 60);
      const n = G.days.victim; const where = [G.ppos.x, G.ppos.z];
      G.hurt(999, 'Torn by the black wolf'); pt.step(3);
      document.getElementById('wake').click(); pt.step(2);
      const black = G.preds.find((p) => G.days.lone(p) || p.black) ?? null;
      return { at, dead: G.dead, moved: +Math.hypot(G.ppos.x - where[0], G.ppos.z - where[1]).toFixed(1), hunt: G.days.hunt, hunted1: G.done.has('hunted1'), victim: n?.name, wolf: black?.state, trust: Math.round(G.trust),
        toasts: pt.toasts.slice(-3).map((x) => x.text.slice(0, 120)) };
    });
    t.check('(b) the slope attack started', b.at >= 0, b);
    t.check('(b) you come to where you fell, alive', !b.dead && b.moved < 3, b);
    t.check('(b) the opening goes on without you (the wolf driven off, hunted1 done)', b.hunted1 && b.hunt !== 'attack', b);
    await t.shot('b-slope', '(b) Coming to on the slope (game camera)');
    const a = await t.page((pt) => {
      pt.newGame(); const G = pt.G;
      G.met = G.seen = G.contacted = true; G.done.add('hunted1'); G.days.skip();
      G.fireBuilt = true; G.inv.flint = 1; G.lightFire('you', 'flint'); pt.step(0.5);
      const f = G.world.firePos;
      pt.teleport(f.x + 60, f.z + 40); pt.step(0.5);
      G.hurt(999, 'Gored'); pt.step(3);
      document.getElementById('wake').click(); pt.step(1.5);
      return { label: document.getElementById('wake').textContent, dead: G.dead, d: +G.ppos.distanceTo(f).toFixed(1), facing: Math.abs(((Math.atan2(f.x - G.ppos.x, f.z - G.ppos.z) - G.pface + 3 * Math.PI) % (2 * Math.PI)) - Math.PI).toFixed(2), sat: G.fireSat };
    });
    t.check('(a) the button says you wake by the fire', a.label === 'Wake by the fire', a);
    t.check('(a) you wake beside the fire (under 3.5 m), facing it', !a.dead && a.d < 3.5 && a.facing < 0.3, a);
    await t.shot('a-fire', '(a) Waking by the fire (game camera)');
    // (c) Struck down in sight of the tribe, by day: they come running, one kneels by you, and is there when you wake.
    const c = await t.page((pt) => {
      pt.newGame(); const G = pt.G; pt.setPhase(0.3);
      G.met = G.seen = G.contacted = true; G.done.add('hunted1'); G.days.skip(); pt.step(1);
      const n0 = G.npcs.filter((n) => n.rig.root.visible && !n.inside).sort((a, b) => a.pos.distanceTo(G.ppos) - b.pos.distanceTo(G.ppos))[0];
      pt.teleport(n0.pos.x + 9, n0.pos.z + 6); pt.step(0.5);
      G.hurt(999, 'Gored'); pt.step(4.6); // the panel waits 4.2 s when someone comes: hide it after it is up, or it pops up after you wake
      document.getElementById('death')?.classList.add('hidden');
      const by = G.npcs.filter((n) => n.rig.root.visible && !n.inside && n.pos.distanceTo(G.ppos) < 2.2).map((n) => n.name);
      return { by };
    });
    t.note({ c });
    t.check('(c) someone of the tribe reaches you as you lie there', c.by.length >= 1, c);
    await t.shot('c-down', '(c) Down in sight of the tribe: they come running (death camera, panel hidden)');
    const c2 = await t.page((pt) => {
      const G = pt.G;
      document.getElementById('death')?.classList.remove('hidden');
      document.getElementById('wake').click(); pt.step(1.2);
      const by = G.npcs.filter((n) => n.rig.root.visible && !n.inside && n.pos.distanceTo(G.ppos) < 1.8).map((n) => `${n.name}:${n.task}`);
      pt.step(5);
      const after = G.npcs.filter((n) => n.task === 'errand' && n.errand?.t > 30).map((n) => n.name);
      return { dead: G.dead, by, stuck: after, text: pt.toasts.slice(-1)[0]?.text.slice(0, 100) };
    });
    t.note({ c2 });
    t.check('(c) you wake with one of them beside you', !c2.dead && c2.by.length >= 1, c2);
    t.check('(c) and they go back to their day afterwards', c2.stuck.length === 0, c2);
    await t.shot('c-wake', '(c) Waking with someone beside you (game camera)');
  },
};
