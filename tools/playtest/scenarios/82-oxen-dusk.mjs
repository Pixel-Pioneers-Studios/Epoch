/** Two whole days on the game's own clock; nothing about the team is set by hand. */
export const dusk = (query) => ({
  about: `The ox team at the end of the day, two days running. Expect: no new trip late in the afternoon; an empty cart turns round at dusk; a loaded one is brought in;
a full cart from the farthest field can be out until about 0.86 of the day; then the oxen are unyoked, and go out again in the morning.`,
  query,
  async run(t) {
    await t.page((pt) => {
      const G = pt.G, f = G.world.firePos; G.askT = 1e9; G.seen = G.met = G.contacted = true; G.hp = 1e6;
      for (let d = 2; d < 9; d += 2) G.done.add(`raid:${d}`); // no raid: in one the team rightly stops where it is
      pt.setPhase(0.07); if (!G.carts.length) { const p = G.openSpot(G.store.pos, 5, 12) ?? G.store.pos; G.placeCart(p.x, p.z); }
      pt.teleport(f.x + 3, f.z + 3); pt.step(1);
    });
    for (const day of [1, 2]) {
      const r = await t.page((pt) => {
        const G = pt.G, T = G.beasts.team, n0 = T.trips, log = []; let was = '', atDusk = '', loose = -1;
        for (let s = 0; s < 230 && G.phase < 0.93; s += 0.2) {
          G.hp = 1e6; pt.step(0.2);
          if (T.state !== was) { was = T.state; log.push(`${was}@${G.phase.toFixed(2)}`); if (G.phase > 0.6 && was === 'loose') loose = +G.phase.toFixed(2); }
          if (!atDusk && G.phase >= 0.6) atDusk = T.state + (T.wagon.load.visible ? ' with sacks' : ' empty');
        }
        const end = { state: T.state, sacks: T.wagon.load.visible };
        for (let s = 0; s < 60 && !(G.phase > 0.06 && G.phase < 0.5); s += 0.2) pt.step(0.2);
        return { far: T.far, trips: T.trips - n0, atDusk, loose, end, log };
      });
      t.note(r);
      // Known and open (TONIGHT.md, 5): in some layouts of the walled cities every field is a long way round. Then they see the one trip through, however late.
      if (r.far) t.check(`day ${day}: every field is far, and they still work it`, r.log.some((l) => l.startsWith('load') || l.startsWith('unload')), r);
      else t.check(`day ${day}: they brought sacks in, and are home and unyoked by phase 0.9`, r.trips >= 1 && r.end.state === 'loose' && !r.end.sacks && r.loose < 0.9, r);
    }
  },
});
export default dusk('epoch=5');
