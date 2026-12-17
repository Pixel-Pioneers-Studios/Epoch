export const land = (query, id) => ({
  query,
  about: `The land of ${id}: the ground, its trees and water, its finds and its enemy camps. Expect: a place of its own, nothing
floating, no tree in the water, every find reachable on foot from the camp and looking like what its text says.`,
  async run(t) {
    await t.page((pt, q) => {
      if (!q) pt.newGame();
      const st = document.createElement('style');
      st.textContent = 'body > *:not(#app), #app > *:not(canvas) { visibility: hidden !important; }';
      document.head.append(st);
      pt.setPhase(0.3); pt.step(2); pt.G.hp = 1e6;
    }, query);
    await t.shot('arrive', 'Game camera');
    const c = 'camp';
    for (const [n, a] of [['a', 0.8], ['b', 2.6], ['c', 4.6]]) await t.shot(`vista-${n}`, `From above, ${n}`, { focus: c, dist: 62, height: 16, angle: a, aim: 4, fov: 58 });
    for (const [n, x, z] of [['n', 0, -70], ['e', 70, 0], ['s', 0, 70], ['w', -70, 10]]) {
      await t.page((pt, [x, z]) => { pt.teleport(x, z, Math.atan2(-x, -z)); pt.step(1); }, [x, z]);
      await t.shot(`eye-${n}`, `Standing out to the ${n}, game camera`);
    }
    const lake = await t.page((pt) => { const l = pt.G.world.lake; return [l.x, l.y, l.z]; });
    await t.shot('water', 'The water', { focus: lake, dist: 40, height: 5, angle: 0.5, aim: 1, fov: 55 });
    // The land's own plan: each named spot on dry, walkable ground, reachable from the camp.
    const plan = await t.page((pt) => {
      const w = pt.G.world, f = w.firePos;
      return ['meadow', 'flintArea', 'oreArea', 'steppe'].map((k) => {
        const p = w[k], way = w.nav.path(f.x, f.z, p.x, p.z);
        return { k, x: +p.x.toFixed(1), z: +p.z.toFixed(1), y: +p.y.toFixed(1), end: way.way.length ? +Math.hypot(way.way.at(-2) - p.x, way.way.at(-1) - p.z).toFixed(1) : (w.nav.open(p.x, p.z) ? 0 : -1) };
      });
    });
    t.note(plan);
    for (const s of plan) {
      t.check(`${s.k} is on dry ground`, s.y > -0.85 && s.y < 9, s);
      t.check(`${s.k} can be walked to`, s.end >= 0 && s.end < 9, s);
    }
    const fog = await t.page((pt) => { const f = pt.G.scene.fog, was = [f.near, f.far]; f.near = 1e4; f.far = 2e4; return was; });
    await t.shot('plan', 'The plan from high above, without the haze (north is up)', { focus: [0, 0, 0], dist: 1, height: 200, angle: 0, aim: 0, fov: 70 });
    await t.page((pt, [n, f]) => { pt.G.scene.fog.near = n; pt.G.scene.fog.far = f; }, fog);
    const tour = await t.page((pt) => {
      const G = pt.G, f = G.world.firePos;
      return G.finds.spots.map((x) => {
        const p = x.pos, w = G.world.nav.path(f.x, f.z, p.x, p.z);
        const y = +p.y.toFixed(1);
        return { y, id: x.find?.id ?? `camp-${x.camp.id}`, ring: x.ring ? +x.ring.r.toFixed(1) : 0, x: +p.x.toFixed(1), z: +p.z.toFixed(1), end: w.way.length ? +Math.hypot(w.way.at(-2) - p.x, w.way.at(-1) - p.z).toFixed(1) : -1 };
      });
    });
    t.note(tour);
    t.check('four finds (one shut in) and two camps', tour.length === 6, tour.map((s) => s.id).join());
    for (const s of tour) {
      // A find shut in a ring (finds.ts, Gate) can be walked up to its ring, not into it, until it is opened.
      t.check(s.ring ? `${s.id} can be walked to its ring` : `${s.id} can be walked to`, s.end >= 0 && s.end < (s.ring ? s.ring + 3 : 9), s);
      await t.page((pt, s) => { pt.teleport(s.x + 8, s.z + 8, Math.atan2(-1, -1)); pt.step(1.5); }, s);
      await t.shot(`find-${s.id}`, s.id, { focus: [s.x, s.y, s.z], dist: 11, height: 3.5, angle: 0.7, aim: 1, fov: 50 });
    }
    await t.page((pt) => { pt.G.hp = 100; });
  },
});
export default land('', 'the valley');
