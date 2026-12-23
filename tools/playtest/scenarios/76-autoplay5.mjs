/** The bot loose in Epoch V at three points of its story, then the ending. */
export default {
  about: `A bot plays Epoch V on its own: a game-minute and a half on arrival, again with the sickness loose in the city, and again after the
siege is settled, answering whoever talks to it and pressing E on whatever it finds. Then the years pass, to the summary.
Expect: no errors, never stuck, still in play each time (or dead of something fair), and the ending still comes.`,
  query: 'epoch=5',
  async run(t) {
    const slice = async (name, seed, set) => {
      await t.page(set);
      await t.page((pt, seed) => pt.autoplay(90, seed), seed);
      const s = await t.page((pt) => {
        const G = pt.G, was = { mode: G.mode, dead: !!G.dead, last: pt.toasts.at(-1)?.text };
        G.closeDialogue(); if (G.dead) pt.until(() => !G.dead, 60);
        return { ...was, now: G.mode, up: !G.dead, goal: G.objectives().find((o) => !o.done)?.id, down: G.city5.plague.down().length, dead5: G.city5.plague.dead.length };
      });
      t.check(`${name}: still in play afterwards`, s.now === 'play' && s.up, s);
      // The bot walks in straight lines, so a wall in front of it means nothing. No way out in any direction does.
      const out = await t.page((pt) => {
        const G = pt.G, from = G.ppos.clone(), far = [];
        G.closeDialogue(); G.askT = 1e9;
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6; pt.teleport(from.x, from.z); pt.step(0.05);
          pt.walkTo([from.x + Math.cos(a) * 6, 0, from.z + Math.sin(a) * 6], { reach: 1, max: 4 }); G.closeDialogue();
          far.push(+Math.hypot(G.ppos.x - from.x, G.ppos.z - from.z).toFixed(1));
        }
        pt.teleport(from.x, from.z); pt.step(0.05);
        const near = G.world.colliders.filter((c) => Math.hypot(c.x - from.x, c.z - from.z) < 5).slice(0, 12).map((c) => Object.fromEntries(Object.entries(c).filter(([, v]) => typeof v === 'number').map(([k, v]) => [k, +v.toFixed(2)])));
        return { at: [+from.x.toFixed(2), +from.z.toFixed(2)], mode: G.mode, paused: G.paused, interior: !!G.interior, far, near };
      });
      t.check(`${name}: you can walk away from where the bot ended up`, Math.max(...out.far) > 3.5, out);
      await t.shot(name.replace(/\W+/g, '-'), `The bot, ${name}`);
    };
    await slice('on arrival', 7, (pt) => { pt.step(1); });
    await slice('with the sickness loose', 11, (pt) => {
      const G = pt.G, c = G.city5; G.closeDialogue(); G.cancelLesson?.(true);
      G.met = G.contacted = true; pt.setPhase(0.25);
      if (c.ship < 4) { pt.until(() => c.ship >= 2, 60); pt.teleport(c.quay.x - c.seaward.x * 5, c.quay.z - c.seaward.z * 5); pt.step(11); pt.walkTo([c.quay.x, 0, c.quay.z], { reach: 1.2, max: 12 }); pt.interact(); pt.until(() => c.ship === 4, 60); }
      pt.until(() => c.plague.sick().length >= 3, 40);
    });
    await slice('after the siege', 23, (pt) => {
      const G = pt.G; G.closeDialogue(); G.cancelLesson?.(true);
      const n = G.npcs.find((o) => o.role === 'none' || o.role === 'farmer'); if (n && !G.has('physician')) n.role = 'physician';
      Object.assign(G.city5, { ward: 1, led: 4, found: 1, shut: 1, cistern: 1, vote: 1, war: 1 }); pt.setPhase(0.25); pt.step(1);
    });
    const end = await t.page((pt) => {
      const G = pt.G; G.closeDialogue(); G.cancelLesson?.(true); G.city5.broken = 1; G.feasted = true; pt.setPhase(0.3); pt.step(1);
      G.beginTimeSkip(); pt.until(() => G.mode === 'skip', 5); pt.until(() => G.mode === 'end', 40); pt.until(() => G.finale?.shown, 60); pt.step(1);
      return { mode: G.mode, title: document.getElementById('sum-title').innerText, button: document.getElementById('next-epoch').innerText, text: document.getElementById('summary-body').innerText };
    });
    t.check('the ending comes, on its own summary', end.mode === 'end' && /Plague/i.test(end.title) && /Epoch VI/i.test(end.button) && !/undefined|NaN/.test(end.text), end);
    await t.shot('end', 'The summary');
  },
};
