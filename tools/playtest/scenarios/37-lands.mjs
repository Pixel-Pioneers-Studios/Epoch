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
    await t.shot('water', 'The water', { focus: [-104, -1.2, 92], dist: 40, height: 5, angle: 0.5, aim: 1, fov: 55 });
    const tour = await t.page((pt) => {
      const G = pt.G, f = G.world.firePos;
      return G.finds.spots.map((x) => {
        const p = x.pos, w = G.world.nav.path(f.x, f.z, p.x, p.z);
        const y = +p.y.toFixed(1);
        return { y, id: x.find?.id ?? `camp-${x.camp.id}`, x: +p.x.toFixed(1), z: +p.z.toFixed(1), end: w.way.length ? +Math.hypot(w.way.at(-2) - p.x, w.way.at(-1) - p.z).toFixed(1) : -1 };
      });
    });
    t.note(tour);
    t.check('three finds and two camps', tour.length === 5, tour.map((s) => s.id).join());
    for (const s of tour) {
      t.check(`${s.id} can be walked to`, s.end >= 0 && s.end < 9, s);
      await t.page((pt, s) => { pt.teleport(s.x + 8, s.z + 8, Math.atan2(-1, -1)); pt.step(1.5); }, s);
      await t.shot(`find-${s.id}`, s.id, { focus: [s.x, s.y, s.z], dist: 11, height: 3.5, angle: 0.7, aim: 1, fov: 50 });
    }
    await t.page((pt) => { pt.G.hp = 100; });
  },
});
export default land('', 'the valley');
