export default {
  about: `The ox team in Epoch 3. Expect: once there is a cart the pair is yoked to it, goes to a field, loads, brings the sacks to the store
and goes again, wheels turning and the driver beside them; at night they are out of the yoke, lying down.`,
  async run(t) {
    /** The angle nearest 'want' from which nothing stands between the camera and the subject. */
    const clear = (focus, want, dist) => t.page((pt, f, w, d) => {
      const s = pt.subject(f), c = pt.where(f), face = s.face();
      for (let i = 0; i < 24; i++) {
        const a = w + Math.ceil(i / 2) * 0.26 * (i % 2 ? 1 : -1); let ok = true;
        for (let k = 1.6; k <= d + 0.5; k += 0.4) if (!pt.G.world.isClear(c.x + Math.sin(face + a) * k, c.z + Math.cos(face + a) * k, 0.35)) ok = false;
        if (ok) return a;
      }
      return w;
    }, focus, want, dist);
    const look = async (name, caption, o) => t.shot(name, caption, { ...o, angle: await clear(o.focus, o.angle, o.dist) });
    /* ------------------------------------------------ Epoch 3: the ox team */
    const team = await t.page((pt) => {
      pt.resume(3); const G = pt.G, b = G.beasts, f = G.world.firePos;
      pt.setPhase(0.1); pt.step(3); G.npcSpeaksFirst = () => {}; for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(1); }
      pt.setPhase(0.1);
      if (!G.fieldSpots().length) return { noFields: true };
      if (!G.carts.length) { const p = G.openSpot(G.store.pos, 5, 12) ?? G.store.pos; G.placeCart(p.x, p.z); }
      pt.teleport(f.x + 3, f.z + 3); pt.step(1);
      const T = b.team, seen = [T.state], at = {}; let s = 0;
      window.__team = { T, b };
      for (; s < 60 && T.state !== 'toField'; s += 0.1) { pt.step(0.1); if (seen.at(-1) !== T.state) seen.push(T.state); }
      return { seen, s: +s.toFixed(0), driver: !!b.driver, wagon: !!T.wagon, hidden: !G.carts[0].visible, fields: G.fieldSpots().length, off: b.oxen.map((o) => +Math.hypot(o.pos.x - T.pos.x, o.pos.z - T.pos.z).toFixed(2)) };
    });
    t.check('with a cart, the pair is yoked and sets off', team.seen?.at(-1) === 'toField' && team.driver && team.hidden, team);
    await look('yoked-side', 'The yoke on their necks', { focus: 'ox:0', dist: 5.5, height: 2, angle: 1.3, aim: 0.9 });
    await look('yoked-front', 'The pair from the front', { focus: 'ox:0', dist: 6, height: 2.2, angle: 0.3, aim: 0.9 });
    const trip = await t.page((pt) => {
      const G = pt.G, { T, b } = window.__team, log = [], n0 = T.trips /* a cart already standing by a field has done one by now */, w0 = T.wagon.wheels[0].rotation.x; let s = 0, was = T.state, beside = [], lane = [], ghost = 0, went = 0, side = 0, p = T.pos.clone(); /* the wheels turn with the ground covered along the cart, not with its swinging sideways as it is turned */
      const mark = () => log.push({ to: T.state, s: +s.toFixed(0), left: +Math.hypot(T.goal.x - T.pos.x, T.goal.z - T.pos.z).toFixed(1), load: T.wagon.load.visible });
      for (; s < 150 && T.trips < n0 + 1; s += 0.1) {
        if (G.phase > 0.5) pt.setPhase(0.2);
        pt.step(0.1); { const dx = T.pos.x - p.x, dz = T.pos.z - p.z, sn = Math.sin(T.face), c = Math.cos(T.face); went += dx * sn + dz * c; side += Math.abs(dx * c - dz * sn); } p.copy(T.pos); if (T.ghost > 0) ghost += 0.1;
        if (T.state !== was) { was = T.state; mark(); }
        if (T.lead > 0 && T.sp > 0.3) lane.push(Math.min(...b.oxen.map((o) => Math.hypot(o.pos.x - b.driver.pos.x, o.pos.z - b.driver.pos.z))));
        if (T.sp > 0.9) beside.push(Math.min(...b.oxen.map((o) => Math.hypot(o.pos.x - b.driver.pos.x, o.pos.z - b.driver.pos.z))));
        /* a cart that starts by a field is still waiting for the driver and turning round 5 s into the way home: on until it has rolled a while */
        if (T.state === 'toStore' && T.t > 5 && (beside.length >= 20 || T.t > 20) && !window.__paused) { window.__paused = true; break; }
      }
      beside.sort((a, c) => a - c); lane.sort((a, c) => a - c);
      return { lane: lane.length, laneFar: lane.length ? +lane.at(-1).toFixed(1) : null, log, s: +s.toFixed(0), went: +went.toFixed(1), side: +side.toFixed(1), ghost: +ghost.toFixed(1), wheel: +(T.wagon.wheels[0].rotation.x - w0).toFixed(1), beside: beside.length ? +beside[Math.floor(beside.length * 0.9)].toFixed(1) : null, state: T.state };
    });
    t.check('it reaches a field and loads there', trip.state === 'toStore' && trip.log.some((l) => l.to === 'load'), trip);
    t.check('the wheels turn as far as the ground goes by', Math.abs(trip.wheel * 0.48 - trip.went) < Math.max(0.3, Math.abs(trip.went) * 0.2), trip);
    // Narrow lanes (the driver is leading from in front, `T.lead` > 0): they must stay up at the oxen's heads. Before 7ec9cdf a
    // wall pushed them back past the cart and they trailed 4 m behind. Measured to the nearer ox (observed worst 2.2 m).
    // No lane samples at all means the trip never met one, so the check says so rather than passing empty.
    t.check('in narrow lanes the driver stays at the oxen\'s heads', trip.lane >= 20 && trip.laneFar < 3.2, { lane: trip.lane, laneFar: trip.laneFar, note: trip.lane < 20 ? 'the trip met no narrow lane' : undefined });
    t.check('the driver walks beside them', trip.beside !== null && trip.beside < 3, trip);
    await t.film('hauling', 'The loaded cart on its way', { focus: 'ox:0', frames: 8, every: 0.25, cols: 4, angle: await clear('ox:0', 1.4, 7), dist: 7, height: 2.6 });
    await look('hauling-back', 'The load from behind', { focus: 'ox:0', dist: 9.5, height: 3, angle: 2.7 });
    const home = await t.page((pt) => {
      const G = pt.G, { T, b } = window.__team; let s = 0;
      const door = G.store.door;
      for (; s < 200 && T.state !== 'unload'; s += 0.1) { if (G.phase > 0.5) pt.setPhase(0.2); pt.step(0.1); }
      const at = Math.min(...b.oxen.map((o) => Math.hypot(o.pos.x - door.x, o.pos.z - door.z)));
      pt.step(6); return { s: +s.toFixed(0), state: T.state, door: +at.toFixed(1), trips: T.trips, t: T.t };
    });
    t.check('it brings the sacks to the store door', home.state === 'unload' && home.door < 8, home);
    await look('unloading', 'Unloading at the store', { focus: 'ox:0', dist: 9, height: 3.5, angle: 2.2 });
    const more = await t.page((pt) => {
      const G = pt.G, { T } = window.__team, n0 = T.trips, q = T.pos.clone(); let s = 0, n = 0, hit = 0, deep = 0, ghost = 0;
      for (; s < 240 && T.trips < n0 + 2; s += 0.2) {
        if (G.phase > 0.5) pt.setPhase(0.2);
        pt.step(0.2); if (T.sp < 0.3) continue;
        n++; if (T.ghost > 0) ghost++;
        q.copy(T.pos); G.world.resolve(q, 0.6); const d = Math.hypot(q.x - T.pos.x, q.z - T.pos.z); if (d > 0.25) hit++; deep = Math.max(deep, d);
      }
      return { stuckAt: T.trips - n0 < 2 ? [T.state, T.pos.toArray().map((x) => +x.toFixed(1)), T.goal.toArray().map((x) => +x.toFixed(1)), T.tight] : null, trips: T.trips - n0, s: +s.toFixed(0), inWalls: +(hit / n).toFixed(3), deep: +deep.toFixed(2), ghost: +(ghost / n).toFixed(3) };
    });
    t.check('trip after trip', more.trips >= 1 /* a palisade can make one round trip two minutes */, more);
    t.check('and the cart does not cut through houses', more.inWalls < 0.06 && more.ghost < 0.05, more);
    const night = await t.page((pt) => {
      const G = pt.G, { T, b } = window.__team; pt.step(0.1); if (T.state !== 'unload') pt.until(() => T.state === 'unload', 150); pt.until(() => T.t > 10, 12); const load = T.wagon.load.visible; pt.setPhase(0.6);
      const s = pt.until(() => T.state === 'loose' && b.oxen.every((o) => o.lie > 0.98), 90);
      return { load, s, room: b.oxen.map((o) => G.world.isClear(o.pos.x, o.pos.z, 1)), doorway: b.oxen.map((o) => G.inDoorway(o.pos.x, o.pos.z, 1)), state: T.state, lie: b.oxen.map((o) => +o.lie.toFixed(2)), tip: +T.tip.toFixed(2) };
    });
    t.check('the cart is empty again after unloading', !night.load, night);
    t.check('for the night they are out of the yoke and lying down', night.state === 'loose' && night.lie.every((x) => x > 0.85) && night.tip > 0.9, night);
    t.check('on open ground, not on somebody\'s steps', night.room.every(Boolean), night);
    t.check('and not lying in a hut doorway, where people go in and out', night.doorway.every((x) => !x), night);
    await t.page((pt) => pt.setPhase(0.62));
    await look('oxen-night', 'Out of the yoke: the pole on the ground', { focus: 'ox:0', dist: 9, height: 3, angle: 1.8 });
    // Morning after morning, from the driver going out to the oxen to the cart rolling. Grazing places behind the store, or
    // a driver sent round the whole team, made some mornings a minute.
    const mornings = await t.page((pt) => {
      const G = pt.G, { T, b } = window.__team, waits = [], starts = [], parts = [];
      for (let m = 0; m < 3; m++) {
        pt.setPhase(0.5); pt.until(() => T.state === 'loose', 300); pt.setPhase(0.62); pt.until(() => b.oxen.every((o) => o.lie > 0.9), 60); pt.step(5);
        const start = T.state; // the morning only counts if the team was loose at dawn
        pt.setPhase(0.065); let s = 0, y = null, led = null, lay = null, walk = null;
        for (; s < 120; s += 0.1) {
          pt.step(0.1);
          if (y === null && T.state === 'yoking') { y = s; const v = b.driver; walk = v ? +Math.min(...b.oxen.map((o) => Math.hypot(o.pos.x - v.pos.x, o.pos.z - v.pos.z))).toFixed(1) : null; }
          if (y !== null && led === null && T.led) led = +(s - y).toFixed(1);
          if (y !== null && lay === null && T.lay > 0) lay = +(s - y).toFixed(1);
          if (T.state === 'toField' && T.sp > 0.3) break;
        }
        waits.push(y === null ? null : +(s - y).toFixed(1)); starts.push(start);
        // Where the time went: the driver's walk out to the oxen (metres, and seconds until they were there), and the pair in the yoke.
        parts.push({ walk, led, lay });
      }
      return { waits, starts, parts };
    });
    // A morning whose team was never loose (no 'yoking' state seen) used to be timed from zero and could read as a long yoking.
    t.check('every morning starts with the oxen loose and sees the yoking', mornings.starts.every((x) => x === 'loose') && mornings.waits.every((w) => w !== null), { ...mornings, note: mornings.waits.some((w) => w === null) ? 'oxen never loose this morning (no yoking seen)' : undefined });
    // Timed in two parts. The driver's walk out depends on where they slept (up to 26 m in some towns, 12 s of a 26 s
    // morning), so that part is held to 1 m/s from where they stood plus 8 s: a walk round the whole team, or the 25 s
    // give-up, fails it. (A shorter detour, 8 m in 12 s, still happens about one morning in twenty.) From their hands on
    // the oxen to the cart rolling (graze places behind the store made that a minute) is held to 25 s, against 12-19 s seen.
    t.check('every morning the driver walks out to the oxen without going round them', mornings.parts.every((p) => p.led !== null && p.walk !== null && p.led <= p.walk + 8), mornings);
    t.check('and from there they are yoked and away within 25 s', mornings.waits.every((w, i) => w !== null && mornings.parts[i].led !== null && w - mornings.parts[i].led < 25), mornings);
  },
};
