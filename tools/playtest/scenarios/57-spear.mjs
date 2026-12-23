/** Open ground by day, a spear in hand, and one raider put where you want him. */
const setup = (pt) => {
  const G = pt.G;
  pt.newGame(); G.setDressed('hide'); G.seen = G.met = G.contacted = true; G.askT = 1e9; G.arrival = null;
  G.inv.spear = 1; G.inv.flint = 0; G.refreshHeld(); pt.setPhase(0.25);
  G.npcs.forEach((n) => { n.pos.set(-60, 0, -60); });
  window.man = (far, kind = 'fighter', hp = 200) => {
    G.foes.clear(); G.hp = 100; G.dead = false; G.throwT = 0; G.dodge = null; G.heavy = false; G.input.down.clear();
    pt.teleport(12, 62, 0); G.yaw = G.pface = 0; G.pitch = 0.12;
    const b = G.foes.spawn('t', [kind], 12, 62 + far, 'wait');
    G.foes.wake(b);
    const f = b.foes[0];
    Object.assign(f, { state: 'circle', target: 'you', cool: 99, t: 0, hp }); f.pos.set(12, 0, 62 + far); f.face = Math.PI; f.shove.set(0, 0, 0);
    f.walkHold = true;
    return f;
  };
  /** Hold the crosshair on something for a while, as a hand on a mouse would. True once the game says it will hit. */
  window.track = (at, up, secs, full) => {
    let hot = false;
    for (let i = 0; i < secs * 30 && !hot; i++) {
      const c = G.camera.position; G.yaw = Math.atan2(at.x - c.x, at.z - c.z); G.pitch = Math.atan2(c.y - at.y - up, Math.hypot(at.x - c.x, at.z - c.z)); pt.step(1 / 30);
      hot = (!full || G.aimK === 1) && document.getElementById('crosshair').classList.contains('on');
    }
    return hot;
  };
  pt.step(0.3);
};
const SIDE = { focus: 'player', dist: 4.6, height: 1.5, aim: 1, angle: 1.45 };

export default {
  about: `The spear, up close and thrown. Expect: carried in one hand walking, in both with the point forward once someone means you harm; a click
thrusts, and never throws it away; it reaches further than a club and is slower to come back; inside its reach only the shaft hits. Holding
the right button draws it back over the shoulder with dots showing where it will fly, further the longer you hold; let go and it goes there.
It stays in what it hits, falls out of the living, is marked on screen, and you pick it up by walking over it. A guard raised just as a blow
lands turns it aside: time slows and he is left open.`,
  async run(t) {
    await t.page(setup);

    /* ---- the stance and the thrust */
    const hands = () => t.page((pt) => {
      const G = pt.G, r = G.player, V = r.root.position.constructor; let hand;
      r.root.traverse((o) => { if (o.isBone && o.name === 'handR') hand ??= o; }); // the rig names sides from in front
      r.root.updateMatrixWorld(true);
      const h = hand.localToWorld(new V(0, 0, 0)); h.add(new V(0, -0.09, 0).applyQuaternion(hand.getWorldQuaternion(r.root.quaternion.clone())));
      const it = r.hand.children[0], a = it.localToWorld(new V(0, 0, 0)), b = it.localToWorld(new V(0, 1, 0)), ab = b.clone().sub(a);
      const u = Math.max(0, Math.min(1, h.clone().sub(a).dot(ab) / ab.lengthSq()));
      const face = new V(Math.sin(G.pface), 0, Math.cos(G.pface));
      return { off: +a.clone().addScaledVector(ab, u).distanceTo(h).toFixed(2), ahead: +ab.normalize().dot(face).toFixed(2) };
    });
    const calm = await hands();
    await t.shot('walk', 'Nobody about: the spear in one hand', SIDE);
    await t.page((pt) => { window.man(6); pt.step(1.2); });
    const ready = await hands();
    t.check('in a fight both hands are on it and the point is toward them', ready.off < 0.17 && ready.ahead > 0.9 && calm.off > 0.25, { calm, ready });
    await t.shot('ready', 'Someone in front: both hands, the point forward', SIDE);
    await t.shot('ready-front', 'The same from in front', { ...SIDE, angle: 0.5 });
    await t.page((pt) => pt.step(0.05));
    await t.shot('ready-game', 'The same, game camera');
    await t.page((pt) => { window.man(2.8); pt.step(0.5); pt.G.attackQueued = true; });
    await t.film('thrust', 'A click: a thrust, 0.05 s apart', { ...SIDE, frames: 12, every: 0.05 });
    await t.page((pt) => { window.man(2.8); pt.step(0.5); pt.G.input.down.add('mouse0'); pt.G.attackQueued = true; });
    await t.film('heavy', 'Held: a heavy thrust, 0.1 s apart', { ...SIDE, frames: 12, every: 0.1 });

    const blows = await t.page((pt) => {
      const G = pt.G, out = {}, rnd = Math.random; Math.random = () => 0.9; // he does not get his club in the way
      const go = (far, held) => {
        const f = window.man(far); pt.step(0.02); f.pos.set(12, f.pos.y, 62 + far);
        if (held) G.input.down.add('mouse0');
        G.attackQueued = true; const t0 = pt.t;
        pt.until(() => { if (far < 1.5) f.pos.set(G.ppos.x, f.pos.y, G.ppos.z + far); return f.hp < 200; }, 1.4); const took = Math.round(200 - f.hp);
        G.input.down.delete('mouse0');
        pt.until(() => G.throwT <= 0, 2);
        return { took, secs: +(pt.t - t0).toFixed(2), spear: G.inv.spear, flying: G.spears.length };
      };
      out.far = go(3.1); out.mid = go(2.4); out.close = go(1); out.heavy = go(2.4, true);
      G.inv.club = 1; pt.press('x'); out.held = G.armName;
      out.club = go(2.2); out.clubFar = go(3.4); out.clubClose = go(1); pt.press('x'); out.back = G.armName;
      G.foes.clear(); pt.step(0.3); G.attackQueued = true; pt.step(0.8); out.air = { spear: G.inv.spear, flying: G.spears.length, ground: G.groundSpears.length };
      Math.random = rnd;
      return out;
    });
    t.note(blows);
    t.check('a thrust reaches further than a club', blows.far.took === 45 && blows.clubFar.took === 0, blows);
    t.check('inside its reach only the shaft hits, and there the club is better', blows.close.took <= 20 && blows.clubClose.took === 38, blows);
    t.check('the club is quicker to come back', blows.club.secs < blows.mid.secs, blows);
    t.check('held, it is a heavy one', blows.heavy.took === 85, blows.heavy);
    t.check('X changes between them', blows.held === 'club' && blows.back === 'spear', blows);
    t.check('a click at nothing does not throw it away', blows.air.spear === 1 && !blows.air.flying && !blows.air.ground, blows.air);
    const turn = await t.page((pt) => { const G = pt.G, f = window.man(2.6); pt.step(0.02); f.pos.x += 1.3; const y = G.yaw; G.attackQueued = true; pt.step(0.2); return { view: G.yaw - y, body: +Math.abs(G.pface - G.yaw).toFixed(2) }; });
    t.check('the body turns onto him, and your view does not', turn.view === 0 && turn.body > 0.2, turn);

    /* ---- throwing */
    await t.page((pt) => { const G = pt.G; G.foes.clear(); G.inv.spear = 1; G.inv.club = 0; G.refreshHeld(); pt.teleport(12, 62, 0); G.yaw = G.pface = 0; G.pitch = 0.1; pt.step(0.5); G.input.down.add('mouse2'); pt.step(0.35); });
    await t.shot('aim-early', 'Right button held 0.35 s: the dots, not far yet (game camera)');
    await t.page((pt) => pt.step(0.6));
    await t.shot('aim-full', 'Drawn right back: further (game camera)');
    await t.shot('aim-side', 'The same from the side', SIDE);
    await t.page((pt) => { pt.G.input.down.delete('mouse2'); });
    await t.film('throw', 'Let go, 0.06 s apart', { ...SIDE, frames: 8, every: 0.06 });
    const flown = await t.page((pt) => {
      const G = pt.G, out = {};
      const go = (secs, what) => {
        G.groundSpears.slice().forEach((g) => G.takeDropped(g, true)); G.foes.clear();
        G.inv.spear = what === 'spear' ? 1 : 0; G.inv.flint = 2; pt.teleport(12, 62, 0); G.yaw = G.pface = 0; G.pitch = 0.02; pt.step(0.6);
        G.input.down.add('mouse2'); pt.step(secs);
        const ring = G.arc?.ring.visible ? G.arc.ring.position.clone() : null;
        G.input.down.delete('mouse2');
        pt.until(() => G.groundSpears.length > 0, 6);
        const g = G.groundSpears[0];
        return g ? { far: +g.pos.distanceTo(G.ppos).toFixed(1), miss: ring ? +Math.hypot(ring.x - g.pos.x, ring.z - g.pos.z).toFixed(2) : null, what: g.what } : null;
      };
      out.tap = go(0.05, 'spear'); out.half = go(0.45, 'spear'); out.full = go(1, 'spear'); out.rock = go(1, 'rock');
      return out;
    });
    t.check('the longer you hold, the further it goes', flown.tap && flown.full && flown.tap.far < flown.half.far && flown.half.far < flown.full.far, flown);
    t.check('it lands where the ring said', flown.half.miss !== null && flown.half.miss < 1.2 && flown.full.miss < 1.6, flown);
    t.check('with no spear you throw a flint', flown.rock?.what === 'rock', flown.rock);

    const cancel = await t.page((pt) => {
      const G = pt.G; G.inv.spear = 1; pt.step(0.6); G.input.down.add('mouse2'); pt.step(0.5); G.attackQueued = true; pt.step(0.3);
      const a = { spear: G.inv.spear, aim: !!G.aim }; G.input.down.delete('mouse2'); pt.step(0.3); a.after = G.inv.spear; a.flying = G.spears.length; return a;
    });
    t.check('a click while aiming puts it down again', cancel.spear === 1 && !cancel.aim && cancel.after === 1 && !cancel.flying, cancel);

    const stuck = await t.page((pt) => {
      const G = pt.G; G.groundSpears.slice().forEach((g) => G.takeDropped(g, true)); G.inv.spear = 1; G.inv.flint = 0;
      const f = window.man(11, 'brute', 400); G.yaw = G.pface = 0; pt.step(0.3); f.cool = 99;
      const a = Math.atan2(f.pos.x - G.ppos.x, f.pos.z - G.ppos.z); G.yaw = G.pface = a; pt.step(0.1);
      G.input.down.add('mouse2'); const hot = window.track(f.pos, 1, 3, true);
      window.f = f; return { hot };
    });
    await t.shot('on-him', 'Aimed at him: the dots go warm (game camera)');
    Object.assign(stuck, await t.page((pt) => { const G = pt.G, f = window.f; G.input.down.delete('mouse2'); const r = pt.until(() => f.hp < 400, 2); return { r, took: Math.round(400 - f.hp), stuck: !!G.groundSpears[0]?.stuck, t: G.groundSpears[0]?.t }; }));
    await t.page((pt) => pt.step(0.1));
    const at = await t.page(() => [window.f.pos.x, window.f.pos.y, window.f.pos.z]);
    await t.shot('stuck', 'It stays in him', { focus: at, dist: 4, height: 1.6, aim: 1, angle: 1.2 });
    Object.assign(stuck, await t.page((pt) => { pt.step(2); const g = pt.G.groundSpears[0]; return { fell: !!g && !g.stuck, there: g && +g.pos.distanceTo(pt.G.ppos).toFixed(1), mark: g?.el.style.display !== 'none' && g?.el.textContent }; }));
    t.check('the crosshair says when it will hit', stuck.hot, stuck);
    t.check('it sticks in him, then falls out', stuck.stuck && stuck.fell && stuck.took > 30, stuck);
    await t.shot('mark', 'The mark over a spear on the ground (game camera)');
    const got = await t.page((pt) => { const G = pt.G; window.f.hp = 1; G.foes.clear(); const g = G.groundSpears[0]; if (!g) return null; G.yaw = Math.atan2(g.pos.x - G.ppos.x, g.pos.z - G.ppos.z); G.input.down.add('w'); const s = pt.until(() => G.inv.spear > 0, 8); G.input.down.delete('w'); return { s, marks: document.querySelectorAll('.drop').length }; });
    t.check('walking over it picks it up', got && got.s >= 0 && got.marks === 0, got);

    const deer = await t.page((pt) => {
      const G = pt.G, d = G.deer.find((o) => o.alive); G.inv.spear = 1; G.refreshHeld();
      G.deer.forEach((o, i) => { if (o !== d) { o.home = o.pos.clone().set(90, 0, i * 3); o.pos.copy(o.home); o.target = null; } }); // no other one to walk into the throw
      d.held = true; d.flee = 0; pt.teleport(d.pos.x, d.pos.z - 9, 0); G.crouching = true; G.pitch = 0.12; pt.step(0.3);
      G.input.down.add('mouse2'); const hot = window.track(d.pos, 0.9, 4, true);
      G.input.down.delete('mouse2'); const r = pt.until(() => !d.alive, 3); pt.step(1.2);
      window.d = d; return { hot, r, spearIn: d.spearIn, hands: G.inv.spear };
    });
    const dat = await t.page(() => [window.d.pos.x, window.d.pos.y, window.d.pos.z]);
    await t.shot('deer', 'The deer down with the spear in it', { focus: dat, dist: 4, height: 1.8, aim: 0.4, angle: 1.2 });
    Object.assign(deer, await t.page((pt) => { const G = pt.G; G.crouching = false; pt.walkTo([window.d.pos.x, 0, window.d.pos.z], { reach: 1.5 }); const kept = G.inv.spear; pt.step(0.3); const says = pt.prompt(); pt.hold('e', 2); return { kept, says, spear: G.inv.spear, raw: G.inv.raw }; }));
    t.check('a deer keeps it until it is butchered', deer.spearIn && deer.kept === 0 && deer.spear === 1 && deer.raw >= 2, deer);

    /* ---- turning a blow */
    const parry = await t.page((pt) => {
      const G = pt.G, out = {};
      const go = (early, kind = 'fighter') => {
        G.inv.spear = 1; const f = window.man(1.7, kind); pt.step(0.6); f.state = 'circle'; f.pos.set(12, f.pos.y, 63.7); G.ppos.set(12, G.ppos.y, 62); G.yaw = G.pface = 0;
        f.state = 'wind'; f.t = 0; f.landed = false; f.combo = 0;
        pt.until(() => f.t > f.s.wind - early, 2); G.input.down.add('r');
        pt.until(() => f.landed, 1); const t0 = G.elapsed, x = pt.t; pt.step(0.3); const slow = (G.elapsed - t0) / (pt.t - x);
        const r = { hp: Math.round(G.hp), slow: +slow.toFixed(2), state: f.state };
        G.input.down.delete('r'); pt.step(0.6); return r;
      };
      out.late = go(0.1); out.early = go(0.45); out.brute = go(0.1, 'brute');
      return out;
    });
    t.check('raised just in time it takes nothing, slows the world and leaves him reeling', parry.late.hp === 100 && parry.late.slow < 0.6 && parry.late.state === 'reel', parry);
    t.check('raised too soon it is only a block', parry.early.hp < 100 && parry.early.hp > 85 && parry.early.state !== 'reel', parry);
    t.check('it stops even a brute', parry.brute.hp === 100 && parry.brute.state === 'reel', parry);
    await t.page((pt) => { const G = pt.G, f = window.man(1.7); pt.step(0.6); f.pos.set(12, f.pos.y, 63.7); G.ppos.set(12, G.ppos.y, 62); f.state = 'wind'; f.t = 0; f.landed = false; f.combo = 0; pt.until(() => f.t > f.s.wind - 0.1, 2); G.input.down.add('r'); });
    await t.film('parry', 'A blow turned aside, 0.08 s apart', { ...SIDE, dist: 5.4, frames: 12, every: 0.08 });
    await t.page((pt) => { pt.G.input.down.clear(); pt.G.foes.clear(); });
  },
};
