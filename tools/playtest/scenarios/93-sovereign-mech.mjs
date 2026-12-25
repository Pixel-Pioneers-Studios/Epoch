/** Sovereign's mech (src/sovereignmech.ts, art/build_sovereign.py -> public/models/sovereign-mech.glb), placed beside the player. */
export default {
  about: `Sovereign's base form, the mech, placed beside the player by day. Expect: sovereign-mech.glb is not fetched at startup, only
when it is first placed, and sovereign.glb (his human form) is still its own model; it stands 2.2 m, a head taller than the player; it has
the five clips, and each one moves it the way its name says (stand holds still but for the hood, walk swings the legs in turn, turn ends a
quarter turn round, reach lifts the right hand above the head, stagger rocks it back); and from 20 m it reads at once as a tall dark
machine with a lit chest.`,
  async run(t) {
    const set = await t.page(async (pt) => {
      if (pt.G.mode === 'title' || !pt.G.npcs.length && !pt.G.villagers.length) pt.newGame();
      const G = pt.G; G.askT = 1e9; G.hp = 1e6; G.seen = G.met = G.contacted = true;
      pt.setPhase(0.3);
      const got = (re) => performance.getEntriesByType('resource').some((e) => re.test(e.name));
      const atStart = got(/sovereign-mech\.glb/);
      const p = G.ppos, side = G.yaw + Math.PI / 2;
      const x = p.x + Math.sin(side) * 1.4, z = p.z + Math.cos(side) * 1.4;
      const rig = await G.sovereignMech.place(x, pt.ground(x, z), z, G.yaw + Math.PI);
      pt.step(0.5);
      const box = new pt.THREE.Box3().setFromObject(rig.root, true);
      const meshes = [], mats = new Set();
      rig.root.traverse((o) => { if (o.isMesh) { meshes.push({ name: o.name, skinned: !!o.isSkinnedMesh }); (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => mats.add(m.type + ':' + (m.name || ''))); } });
      return { atStart, after: got(/sovereign-mech\.glb/), human: got(/sovereign\.glb/), height: box.max.y - box.min.y, feet: box.min.y - rig.root.position.y,
        clips: rig.mixer._actions.map((a) => a.getClip().name), meshes, mats: [...mats], playing: G.sovereignMech.clip };
    });
    t.note(set);
    t.check('sovereign-mech.glb is not fetched at startup, only when it is first placed', set.atStart === false && set.after === true, set);
    t.check('placing the mech does not fetch his human form', set.human === false, set);
    t.check('it stands 2.2 m tall, feet on the ground', set.height > 2.05 && set.height < 2.35 && Math.abs(set.feet) < 0.12, { height: set.height, feet: set.feet });
    t.check('it has the five clips: stand, walk, turn, reach, stagger', ['stand', 'walk', 'turn', 'reach', 'stagger'].every((c) => set.clips.includes(c)), set.clips);
    t.check('one skinned mesh, steel lit by the scene and an unlit glow', set.meshes.some((m) => m.skinned) && set.mats.some((m) => /Basic/.test(m)) && set.mats.some((m) => /Lambert/.test(m)), set);
    await t.shot('beside-player', 'The mech beside the player for scale, standing', { focus: 'mech', angle: 0.5, dist: 5.5, height: 1.4, aim: 1.1 });
    await t.shot('back', 'The mech from behind and to its left', { focus: 'mech', angle: 2.6, dist: 5, height: 1.6, aim: 1.1 });
    await t.shot('cage', 'The man in the cage, under the hood', { focus: 'mech', angle: 0.15, dist: 1.8, height: 1.8, aim: 1.72, fov: 35 });

    // Each clip, measured in the mech's own frame (it faces +Z at yaw 0, its right hand is -X, bone handL).
    const clips = await t.page((pt) => {
      const S = pt.G.sovereignMech, root = S.rig.root, V = pt.THREE.Vector3;
      const local = (n) => root.worldToLocal(root.getObjectByName(n).getWorldPosition(new V()));
      const yawOf = (n) => { const q = root.getObjectByName(n).getWorldQuaternion(new pt.THREE.Quaternion()); const f = new V(0, 0, 1).applyQuaternion(q); const r = new V(0, 0, 1).applyQuaternion(root.quaternion); return Math.atan2(f.x * r.z - f.z * r.x, f.x * r.x + f.z * r.z); };
      const out = {};
      // stand: nothing but the hood moves
      S.play('stand', 0); pt.step(0.05);
      const h0 = local('handL'), c0 = local('chest');
      let hand = 0, chest = 0;
      for (let i = 0; i < 20; i++) { pt.step(0.1); hand = Math.max(hand, local('handL').distanceTo(h0)); chest = Math.max(chest, local('chest').distanceTo(c0)); }
      out.stand = { hand, chest };
      // walk: each foot comes in front of the other in turn
      S.play('walk');
      let lead = new Set(), drop = [];
      for (let i = 0; i < 24; i++) { pt.step(0.05); lead.add(Math.sign(local('footL').z - local('footR').z)); drop.push(local('hips').y); }
      out.walk = { lead: [...lead], bob: Math.max(...drop) - Math.min(...drop), loops: S.rig.actions.walk.isRunning() };
      // turn: ends with the hips a quarter turn round, and holds there
      S.play('turn'); pt.step(1.2);
      out.turn = { hips: yawOf('hips'), busy: S.busy };
      // reach: the right hand goes above the head
      S.play('reach'); // cross-faded, as the game will: a snap from the end of a turn is a 90 degree pop
      let top = -1;
      const head = local('head').y;
      for (let i = 0; i < 12; i++) { pt.step(0.05); top = Math.max(top, local('handL').y); }
      out.reach = { top, head, fwd: local('handL').z };
      return out;
    });
    await t.shot('reach', 'The mech reaching out with its right hand', { focus: 'mech', angle: 0.9, dist: 5, height: 1.5, aim: 1.3 });
    const stag = await t.page((pt) => {
      const S = pt.G.sovereignMech, root = S.rig.root, V = pt.THREE.Vector3;
      const local = (n) => root.worldToLocal(root.getObjectByName(n).getWorldPosition(new V()));
      pt.step(1.2);
      S.play('stagger', 0);
      const z0 = local('hips').z;
      let back = 0;
      for (let i = 0; i < 12; i++) { pt.step(0.05); back = Math.max(back, z0 - local('hips').z); }
      return { back, busy: S.busy };
    });
    await t.shot('stagger', 'The mech rocked back by a blow', { focus: 'mech', angle: 0.9, dist: 5, height: 1.5, aim: 1.1 });
    const end = await t.page((pt) => { pt.step(1.5); const S = pt.G.sovereignMech; S.play('walk'); pt.step(0.5); return { busy: S.busy, clip: S.clip }; });
    t.note({ clips, stag, end });
    t.check('stand: the arms and chest hold still', clips.stand.hand < 0.01 && clips.stand.chest < 0.01, clips.stand);
    t.check('walk: the feet pass each other in turn and the body drops on each step, looping', clips.walk.lead.includes(1) && clips.walk.lead.includes(-1) && clips.walk.bob > 0.02 && clips.walk.loops, clips.walk);
    t.check('turn: it ends a quarter turn round and holds', Math.abs(Math.abs(clips.turn.hips) - Math.PI / 2) < 0.25 && !clips.turn.busy, clips.turn);
    t.check('reach: the right hand rises above the head, out in front', clips.reach.top > clips.reach.head && clips.reach.fwd > 0.4, clips.reach);
    t.check('stagger: it rocks back', stag.back > 0.15, stag);
    t.check('after a one-shot clip it can walk again', end.clip === 'walk' && !end.busy, end);

    // From 20 m, as the player would see it: a 60 degree view from eye height.
    await t.shot('20m', 'The mech from 20 m, by day: it must read in half a second', { focus: 'mech', angle: 0.2, dist: 20, height: 1.7, aim: 1.2, fov: 60 });
    await t.page((pt) => { pt.setPhase(0.66); pt.step(0.1); });
    await t.shot('20m-dusk', 'The mech from 20 m at dusk', { focus: 'mech', angle: 0.2, dist: 20, height: 1.7, aim: 1.2, fov: 60 });
    await t.page((pt) => pt.G.sovereignMech.remove());
  },
};
