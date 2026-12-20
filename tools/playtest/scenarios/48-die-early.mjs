export default {
  about: `Dying early: the first night, before any fire, after meeting the tribe and doing a little (sticks gathered), you stand
out in the dark and let the pack have you. Expect: a death you understand (you were warned, you saw them come), a short
beat on the body, a death screen that says what happened, and a quick way back to somewhere sensible (the plan: the last
fire lit or sat at; before any fire, near the tribe), without replaying the gate and the whole first day.`,
  async run(t) {
    const before = await t.page((pt) => {
      pt.newGame(true); const G = pt.G;
      G.met = G.seen = G.contacted = true; G.inv.stick = 2; G.trust = 30; G.done.add('hunted1');
      G.days.skip();
      pt.setPhase(0.74); pt.teleport(-40, 40, 0); pt.step(0.5);
      return { pos: [G.ppos.x, G.ppos.z], t: pt.t };
    });
    const died = await t.page((pt) => {
      const G = pt.G;
      const at = pt.until(() => { if (!G.preds.some((p) => p.kind === 'wolf' && /stalk|charge/.test(p.state))) { const w = G.preds.find((p) => p.kind === 'wolf' && p.state !== 'off'); if (w && w.pos.distanceTo(G.ppos) > 25) pt.teleport(w.pos.x + 15, w.pos.z + 15); } return G.dead; }, 240);
      return { at, hp: G.hp, toasts: pt.toasts.slice(-5).map((x) => x.text.slice(0, 100)) };
    });
    t.check('the pack can kill you', died.at >= 0, died);
    if (died.at < 0) {
      // Not killed by them in time: finish it so the rest can be judged.
      await t.page((pt) => { pt.G.hurt(999, 'Torn apart by wolves'); });
    }
    await t.film('fall', 'The death, from the game camera, 0.4 s apart', { game: true, frames: 8, every: 0.4 });
    const screen = await t.page((pt) => { const t0 = pt.t; const at = pt.until(() => !document.getElementById('death').classList.contains('hidden'), 10); return { at, text: document.getElementById('death-text').innerText, load: !document.getElementById('load-last').classList.contains('hidden'), retry: document.getElementById('retry').innerText, wake: !document.getElementById('wake').classList.contains('hidden'), hud: getComputedStyle(document.getElementById('stats')).opacity };  });
    t.check('a death screen comes up within ~3 s', screen.at >= 0 && screen.at < 3.5, screen);
    await t.grab('screen', 'The death screen');
    t.check('the death screen offers to wake up', screen.wake, screen);
    t.check('the HUD is gone under the death screen', screen.hud === '0', screen);
    // Wake up, as the button does: no reload.
    const back = await t.page((pt) => {
      const G = pt.G, t0 = performance.now();
      document.getElementById('wake').click();
      pt.step(1.5);
      return { ms: Math.round(performance.now() - t0), dead: G.dead, mode: G.mode, hp: Math.round(G.hp), pos: [+G.ppos.x.toFixed(1), +G.ppos.z.toFixed(1)], camp: [+G.world.camp.x.toFixed(1), +G.world.camp.z.toFixed(1)], cave: [+G.world.cavePos.x.toFixed(1), +G.world.cavePos.z.toFixed(1)], met: G.met, sticks: G.inv.stick, trust: Math.round(G.trust),
        hunting: G.preds.filter((p) => /stalk|charge/.test(p.state)).length, toasts: pt.toasts.slice(-2).map((x) => x.text.slice(0, 100)) };
    });
    t.note({ back });
    t.check('back on your feet, alive', !back.dead && back.mode === 'play' && back.hp >= 50, back);
    t.check('you wake by their camp or cave (met them, no fire yet), not at the gate', Math.min(Math.hypot(back.pos[0] - back.camp[0], back.pos[1] - back.camp[1]), Math.hypot(back.pos[0] - back.cave[0], back.pos[1] - back.cave[1])) < 6, back);
    t.check('what you did before dying is kept (met the tribe, sticks)', back.met && back.sticks >= 2, back);
    t.check('nothing is hunting you the moment you wake', back.hunting === 0, back);
    await t.shot('back', 'Where you come back (game camera)');
  },
};
