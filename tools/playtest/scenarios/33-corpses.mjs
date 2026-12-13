/** Put one animal in front of you and kill it for real (through the game's own damage), then measure what is left lying there. */
const kill = (pt, what) => {
  const G = pt.G;
  pt.prevPos.clear();
  G.preds.forEach((p) => G.predOff(p));
  G.hp = 100;
  pt.teleport(30, 24, 0);
  const fwd = [30 + Math.sin(G.yaw) * 2.4, 24 + Math.cos(G.yaw) * 2.4];
  let a;
  if (what === 'deer') {
    a = G.deer.find((d) => d.alive);
    a.pos.set(fwd[0], 0, fwd[1]);
    G.killDeer(a, 'you');
  } else {
    a = G.preds.find((p) => p.kind === what);
    Object.assign(a, { state: 'stalk', hp: 5, dead: 0, deadT: 0, beaten: false, turn: false, wind: 0, open: 0, cool: 99, target: null, prey: null });
    a.shove.set(0, 0, 0);
    a.pos.set(fwd[0], 0, fwd[1]);
    a.rig.root.visible = true;
    pt.step(0.1);
    G.damagePred(a, 30);
  }
  window.__corpse = a;
};
/** How the body lies: highest and lowest point over the ground under it, and the share of it above ground. */
const lie = (pt) => {
  const a = window.__corpse, root = a.rig.root;
  root.updateMatrixWorld(true);
  let hi = -9, lo = 9, up = 0, n = 0;
  root.traverse((o) => {
    if (!o.isSkinnedMesh || o.name.endsWith('_lo')) return;
    o.skeleton.update();
    const v = root.position.clone(), c = o.geometry.attributes.position.count;
    for (let i = 0; i < c; i += 5) {
      o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld);
      const h = v.y - pt.ground(v.x, v.z);
      hi = Math.max(hi, h); lo = Math.min(lo, h); n++; if (h > 0) up++;
    }
  });
  return { visible: root.visible, hi: +hi.toFixed(2), lo: +lo.toFixed(2), above: +(up / n).toFixed(2), prompt: pt.prompt() };
};
export default {
  about: `What you kill stays where it fell. Expect: a wolf, a sabre-tooth and a deer each lying on their side ON the ground, whole,
not sunk into it and not floating; the prompt to skin or butcher it is there while the body is; once you have skinned it, both are gone.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.G.seen = pt.G.met = true; pt.setPhase(0.4); pt.step(1); });
    for (const what of ['wolf', 'cat', 'deer']) {
      await t.page(kill, what);
      await t.page((pt) => pt.step(2.5));
      // The last blow throws it back: walk up to it.
      await t.page((pt) => { const G = pt.G, p = window.__corpse.pos; pt.teleport(p.x - Math.sin(G.yaw) * 1.9, p.z - Math.cos(G.yaw) * 1.9); pt.step(0.3); });
      const s = await t.page(lie);
      t.check(`the ${what}'s body lies on the ground`, s.visible && s.hi > 0.25 && s.above > 0.85 && s.lo > -0.2, s);
      await t.shot(`${what}-game`, `A dead ${what}, game camera`);
      await t.shot(`${what}-close`, `A dead ${what}, close`, { focus: await t.page(() => window.__corpse.pos.toArray()), dist: 4, height: 1.8, aim: 0.2, angle: 0.8 });
      t.check(`and you can work on it (${what})`, /skin|butcher/i.test(JSON.stringify(s.prompt)), s.prompt);
      await t.page((pt, w) => { const G = pt.G, a = window.__corpse; w === 'deer' ? G.butcher(a) : G.skinPred(a); pt.step(0.5); }, what);
      const after = await t.page((pt) => ({ visible: window.__corpse.rig.root.visible, prompt: pt.prompt() }));
      t.check(`skinned, the ${what} is gone and so is the prompt`, !after.visible && !/skin|butcher/i.test(JSON.stringify(after.prompt)), after);
    }
  },
};
