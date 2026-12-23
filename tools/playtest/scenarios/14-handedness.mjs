export default {
  about: `Everyone is right-handed: the traveler standing, walking, sprinting and throwing a spear.
Expect: the weapon or tool in the character's own right hand (on the left of the picture when they face you), the wrist
device on the left wrist, a throw that winds the right shoulder back and steps onto the left foot, the spear leaving
from the right hand, and each arm swinging against the leg on its own side.`,
  async run(t) {
    // Where things are from the character's own point of view: characters face +Z, so their right is -X.
    await t.page((pt) => {
      pt.newGame(); pt.teleport(20, 30, 0.3); pt.step(0.5);
      pt.G.inv.spear = 3; pt.G.refreshHeld(); pt.step(0.5);
      window.__x = (rig, o) => { rig.root.updateWorldMatrix(true, true); return rig.root.worldToLocal(o.getWorldPosition(rig.root.position.clone())).x; };
    });
    const held = await t.page((pt) => {
      const r = pt.G.player;
      let wrist = null;
      r.root.traverse((o) => { if (o.name === 'screen') {
        const p = r.root.position.clone(), n = o.geometry.attributes.position.count; let x = 0;
        for (let i = 0; i < n; i++) x += r.root.worldToLocal(o.localToWorld(o.getVertexPosition(i, p))).x / n;
        wrist = x;
      } });
      return { items: r.hand.children.length, hand: window.__x(r, r.hand), shield: window.__x(r, r.shield), wrist };
    });
    t.check('the spear is in the right hand', held.items > 0 && held.hand < -0.1, held);
    t.check('the shield arm and the wrist device are on the left', held.shield > 0.1 && held.wrist > 0.1, held);

    for (const run of [false, true]) {
      const gait = await t.page((pt, run) => {
        const G = pt.G, r = G.player, inp = G.input, bones = {};
        r.root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
        inp.down.add('w'); if (run) inp.down.add('shift');
        pt.step(1);
        const z = (o) => r.root.worldToLocal(o.getWorldPosition(r.root.position.clone())).z;
        let same = 0;
        for (let i = 0; i < 60; i++) {
          pt.step(1 / 60); r.root.updateWorldMatrix(true, true);
          same += (z(bones.handL) - z(bones.handR)) * (z(bones.footL) - z(bones.footR));
        }
        inp.down.delete('w'); inp.down.delete('shift'); pt.step(1);
        return same;
      }, run);
      t.check(`each arm swings against its own leg (${run ? 'sprint' : 'walk'})`, gait < 0, gait);
    }

    const aim = { focus: 'player', frames: 8, cols: 4, dist: 4, height: 1.6 };
    for (const [name, angle] of [['front', 0.5], ['right', -1.6]]) {
      await t.page((pt) => { pt.G.inv.spear = 3; pt.G.refreshHeld(); pt.step(1); pt.G.input.down.add('mouse2'); pt.step(0.9); pt.G.input.down.delete('mouse2'); pt.step(1 / 60); });
      const kind = await t.page((pt) => pt.G.throwKind);
      t.check(`it is a throw (${name})`, kind === 'throw', kind);
      await t.film(`throw-${name}`, `A spear throw, seen from the ${name}`, { ...aim, every: 0.06, angle });
    }
    const from = await t.page((pt) => {
      const G = pt.G; G.inv.spear = 3; G.refreshHeld(); pt.step(1);
      const n = G.spears.length; G.throwSpear();
      const s = G.spears[n]; return G.player.root.worldToLocal(s.obj.position.clone()).x;
    });
    t.check('a thrown spear leaves from the right', from < -0.1, from);
  },
};
