/** Sovereign's human form (src/sovereignform.ts, art/build_people.py `sovereign`), placed in one age. 85-sovereign-body2..5 run the others. */
export const body = (query) => ({
  about: `Sovereign's human form placed by a member of the tribe at dawn${query ? ` (${query})` : ' (Epoch I)'}. Expect: his own model is loaded
(the woven clothes in Epoch V), with the seam of metal at his neck; the same face each time he is made; he stands dead still while the
person by him moves; they breathe fog at dawn and he does not; and his shift plays and closes again.`,
  query,
  async run(t) {
    const set = await t.page(async (pt) => {
      if (pt.G.mode === 'title' || !pt.G.npcs.length && !pt.G.villagers.length) pt.newGame();
      const G = pt.G; G.askT = 1e9; G.hp = 1e6; G.seen = G.met = G.contacted = true;
      pt.setPhase(0.02);
      const who = [...G.npcs, ...G.villagers].find((n) => n.rig.root.parent && n.rig.root.visible);
      const p = who.pos, side = who.rig.root.rotation.y + Math.PI / 2;
      const x = p.x + Math.sin(side) * 1.1, z = p.z + Math.cos(side) * 1.1;
      const S = G.sovereignForm, fetched = () => performance.getEntriesByType('resource').some((e) => /sovereign\.glb/.test(e.name));
      const atStart = fetched(), firstT = performance.now();
      const rig = await S.place(x, pt.ground(x, z), z, who.rig.root.rotation.y);
      pt.teleport(p.x + 4, p.z + 3);
      pt.step(0.2);
      const face = (r) => JSON.stringify(['jaw', 'nose', 'browL', 'browR', 'lidL'].map((k) => r.face[k] && [r.face[k].scale.toArray(), r.face[k].rotation.toArray().slice(0, 3)].flat().map((v) => +(+v).toFixed(4))));
      const first = face(rig), loadMs = performance.now() - firstT;
      S.remove();
      const again = await S.place(x, pt.ground(x, z), z, who.rig.root.rotation.y), after = fetched();
      const parts = [];
      again.root.traverse((o) => { if (o.isMesh) parts.push(o.name); });
      return { model: again.root.userData.lod?.model, parts, first, second: face(again),
        tribeFace: face(who.rig), name: who.name ?? 'villager', epoch: G.epoch, atStart, after, loadMs };
    });
    t.note(set);
    t.check('his own model is loaded, in this age\'s clothes', /^sovereign5?$/.test(set.model) && (set.epoch === 5) === (set.model === 'sovereign5') && set.parts.includes('body'), set);
    t.check('sovereign.glb is not fetched at startup, only on his first place', set.atStart === false && set.after === true, { atStart: set.atStart, after: set.after });
    t.check('the seam of 2879 gear is on him', set.parts.includes('seam') && set.parts.includes('seamglow'), set.parts);
    t.check('the same face each time he is made, and not a tribe face', set.first === set.second && set.first !== set.tribeFace, set);
    // One face in every age: the same numbers the other ages print (85-sovereign-body2..5 check against this too).
    t.check('the same face as in every other age', set.first === FACE, { got: set.first, want: FACE });

    const still = await t.page((pt) => {
      const G = pt.G, rig = G.sovereignForm.rig, who = [...G.npcs, ...G.villagers].find((n) => n.rig.root.parent && n.rig.root.visible);
      const at = (o) => o.getWorldPosition(new pt.THREE.Vector3()), bone = (r) => r.root.getObjectByName('head');
      const h0 = at(bone(rig)), c0 = rig.chest.quaternion.clone(), n0 = at(bone(who.rig));
      let his = 0, theirs = 0, chest = 0;
      for (let i = 0; i < 40; i++) {
        pt.step(0.25);
        his = Math.max(his, at(bone(rig)).distanceTo(h0)); theirs = Math.max(theirs, at(bone(who.rig)).distanceTo(n0));
        chest = Math.max(chest, rig.chest.quaternion.angleTo(c0));
      }
      const B = G.breath;
      return { his, theirs, chest, cold: G.dawnCold(), theirBreath: B.count.get(who.rig.root) ?? 0, hisBreath: B.count.get(rig.root) ?? 0,
        anyBreath: [...G.npcs, ...G.villagers].reduce((s, n) => s + (B.count.get(n.rig.root) ?? 0), 0) };
    });
    t.note(still);
    t.check('he stands dead still for ten seconds while the person by him moves', still.his < 1e-4 && still.chest < 1e-4 && still.theirs > 0.002, still);
    t.check('at dawn the tribe breathes fog, and he never does', still.cold > 0.5 && still.theirBreath > 0 && still.hisBreath === 0, still);
    await t.shot('side-by-side', 'Sovereign (centre) beside a person of the tribe, at dawn: their breath shows, his does not', { focus: 'sovereign', angle: 0.25, dist: 3.0, height: 1.6, aim: 1.2 });
    await t.shot('face', 'His face and the seam at his neck', { focus: 'sovereign', angle: 0.95, dist: 0.95, height: 1.72, aim: 1.62, fov: 35 });

    const shift = await t.page((pt) => {
      const S = pt.G.sovereignForm; let whole = null;
      S.rig.root.traverse((o) => { if (o.name === 'whole') whole = o; });
      S.shift(1.6); pt.step(0.5);
      return { mat: !!whole?.material?.userData?.shift, mid: pt.SHIFT.uShift.value, shifting: S.shifting };
    });
    await t.shot('shift', 'His human form breaking: the shift', { focus: 'sovereign', angle: 0.3, dist: 2.8, height: 1.4, aim: 1.0 });
    const after = await t.page((pt) => { pt.step(2); return { end: pt.SHIFT.uShift.value, shifting: pt.G.sovereignForm.shifting }; });
    t.note({ shift, after });
    t.check('the shift plays on his body and closes again', shift.mat && shift.mid > 0.5 && shift.shifting && after.end === 0 && !after.shifting, { shift, after });
  },
});
/** His face, as `face()` above prints it: filled in from the first run. */
const FACE = '[[0.9667,0.9667,0.9667,0,0,0],[1.022,1.022,1.022,0,0,0],[0.9968,0.9968,0.9968,0,0,0],[0.9968,0.9968,0.9968,0,0,0],[1,1,1,0,0,0]]';
export default body(undefined);
