export default {
  about: `Night, alone in the dark away from the fire and cave, 20 m from the wolf pack.
Expect: the nearest wolf stalks low, then charges and bites, the others circle; you take damage; the animation reads as
a hunt (crouch, gallop, lunge), not sliding or popping.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.G.seen = pt.G.met = true; pt.setPhase(0.72); });
    const out = await t.page((pt) => pt.until(() => pt.G.preds.some((p) => p.kind === 'wolf' && p.state !== 'off'), 60));
    t.check('wolves come out after dark', out >= 0, `after ${out} s`);
    await t.page((pt) => {
      const w = pt.G.preds.find((p) => p.kind === 'wolf' && p.state !== 'off');
      const a = Math.atan2(w.pos.z, w.pos.x); // step out from the camp side, toward the pack
      pt.teleport(w.pos.x - Math.cos(a) * 20, w.pos.z - Math.sin(a) * 20, Math.atan2(Math.cos(a), Math.sin(a)));
    });
    const found = await t.page((pt) => pt.until(() => pt.G.preds.some((p) => p.kind === 'wolf' && (p.state === 'stalk' || p.state === 'charge')), 30));
    t.check('the pack comes for you', found >= 0, found < 0 ? 'no wolf stalked you within 30 s' : `stalking after ${found} s`);
    t.note((await t.state()).preds);
    await t.film('hunt', 'The pack hunting you over 4 s (game camera): stalk, circle, charge', { focus: 'player', frames: 8, every: 0.5, caption: 'wolf:0', dist: 9, height: 5, angle: Math.PI });
    const hit = await t.page((pt) => { const hp = pt.G.hp; return pt.until(() => pt.G.hp < hp, 40); });
    t.check('a wolf bites (you take damage)', hit >= 0, hit < 0 ? 'never bitten' : `bitten after ${hit} s more`);
    await t.film('charge', 'Close on the wolf nearest you, 0.1 s apart (lunge and recovery)', { focus: 'wolf', frames: 8, every: 0.1, caption: 'wolf:0', dist: 4, height: 1.2 });
    await t.shot('bitten', 'Under attack: game camera');
    // Fighting back with a spear: thrust, heavy thrust, and out of the way of a bite.
    const duel = await t.page((pt) => {
      const G = pt.G, out = {};
      G.inv.spear = 1; G.refreshHeld();
      const wolves = G.preds.filter((p) => p.kind === 'wolf');
      window.wolf = (far, hp = 100) => {
        wolves.slice(1).forEach((w) => { w.state = 'off'; w.rig.root.visible = false; });
        const w = wolves[0];
        pt.setPhase(0.75); pt.teleport(30, 24, 0); G.hp = 100; G.stamina = 100; G.winded = false; G.throwT = 0; G.dodge = null;
        Object.assign(w, { state: 'stalk', hp, cool: 99, t: 0, dead: 0 }); w.rig.root.visible = true; w.shove.set(0, 0, 0);
        w.pos.set(30, 0, 24 + far); w.face = Math.PI; G.packBiteT = 99;
        return w;
      };
      const go = (held) => {
        const w = window.wolf(2); pt.step(0.05);
        if (held) G.input.down.add('mouse0');
        G.attackQueued = true; pt.step(held ? 1 : 0.3); G.input.down.delete('mouse0');
        const left = w.hp; pt.step(0.6);
        return { took: 100 - left, spear: G.inv.spear };
      };
      const rnd = Math.random; Math.random = () => 0.9; // it does not see them coming
      out.light = go(false); out.heavy = go(true);
      Math.random = rnd;
      const bite = (spring) => {
        const w = window.wolf(2.8); w.cool = 0; G.packBiteT = 0;
        pt.until(() => w.state === 'charge', 2); pt.step(0.06);
        if (spring) { G.input.down.add('a'); pt.press(' '); G.input.down.delete('a'); }
        pt.step(0.6);
        return Math.round(G.hp);
      };
      out.bitten = bite(false); out.sprung = bite(true);
      return out;
    });
    t.check('a thrust and a heavy thrust land, and the spear stays in your hands', duel.light.took === 45 && duel.heavy.took === 85 && duel.heavy.spear === 1, duel);
    t.check('you can spring out of the way of a bite', duel.bitten < 100 && duel.sprung === 100, duel);
    await t.page((pt) => { window.wolf(2, 200); pt.step(0.1); pt.G.input.down.add('mouse0'); pt.G.attackQueued = true; });
    await t.film('thrust', 'A heavy thrust, 0.09 s apart', { focus: 'player', frames: 12, every: 0.09, dist: 5, height: 1.5, aim: 0.9, angle: 1.45 });
    await t.page((pt) => { pt.G.input.down.delete('mouse0'); pt.G.preds.forEach((p) => { if (p.kind === 'wolf') { p.hp = p.maxHp; p.rig.root.visible = true; p.state = 'roam'; } }); });
    // Rocks, trees and the cave must not hold them up: put them behind those and see that they still come.
    const round = await t.page((pt) => {
      const G = pt.G, out = [];
      for (let i = 0; i < 8; i++) {
        pt.setPhase(0.75); G.hp = 100;
        pt.teleport([-3, 3, 0, 26][i % 4], [-10, -10, -10, -26][i % 4]);
        G.preds.filter((p) => p.kind === 'wolf').forEach((w, k) => { w.state = 'roam'; w.cool = 0; w.pos.set(G.ppos.x + (k - 1) * 3 + Math.cos(i) * 2, 0, G.ppos.z - 18); });
        G.packBiteT = 0;
        const took = pt.until(() => G.hp < 100, 30);
        out.push(took < 0 ? G.preds.filter((p) => p.kind === 'wolf').map((w) => `${w.state} ${w.turn} ${(w.pos.x - G.ppos.x).toFixed(1)},${(w.pos.z - G.ppos.z).toFixed(1)}`).join(' | ') : took);
      }
      return out;
    });
    t.check('they find their way round the cave and the trees', round.every((x) => x >= 0), round);
  },
};
