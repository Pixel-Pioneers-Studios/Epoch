/** The tutorial, played by someone who does what it says and by someone who already knows. */
const shown = (pt) => document.getElementById('tutor').innerText.replace(/\s+/g, ' ').trim();

export default {
  about: `The tutorial (src/tutor.ts). Expect: one control on screen at a time, never a list; look, walk and run on the slope; at the first wolf
"spring aside" with the world slowed, and the dodge works if you press it then; guard only once you are armed; crouch and throw at the first deer.
Each goes once you have done it and never comes back, T turns it off, and doing nothing does not leave a hint up for ever.`,
  async run(t) {
    /* ---- the slope */
    await t.page((pt) => { pt.newGame(); pt.G.setDressed('hide'); pt.setPhase(0.25); pt.tutorial(true); pt.G.deer.forEach((d) => { d.home = pt.G.world.steppe; d.pos.set(80, 0, 0); }); pt.step(1); });
    const first = await t.page(shown);
    t.check('it starts with looking round', /look around/.test(first), first);
    // Until the mouse is the game's, moving it turns nothing: after the intro (no click for a minute) a stranger moves the mouse,
    // nothing happens, and "Mouse: look around" sits there. The harness never has pointer lock, so this is that player.
    t.check('with the mouse not yet captured, it says to click first', /^Click\b.*look around/.test(first), first);
    const caught = await t.page((pt) => {
      const c = pt.G.renderer.domElement;
      Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => c });
      pt.step(0.1);
      const s = document.getElementById('tutor').innerText.replace(/\s+/g, ' ').trim();
      delete document.pointerLockElement;
      pt.step(0.1);
      return s;
    });
    t.check('once it is captured, just the mouse', /^Mouse look around/.test(caught), caught);
    await t.shot('look', 'The first hint, after landing');
    const walk = await t.page((pt) => {
      const G = pt.G, out = {}, txt = () => document.getElementById('tutor').innerText.replace(/\s+/g, ' ').trim();
      for (let i = 0; i < 50; i++) { G.yaw += 0.03; pt.step(1 / 60); }
      out.tick = txt(); pt.step(2); out.walk = txt();
      G.input.down.add('w'); pt.step(3); out.run = txt();
      G.input.down.add('shift'); pt.step(2.5); out.after = txt(); G.input.down.clear();
      out.help = getComputedStyle(document.getElementById('help')).opacity;
      return out;
    });
    t.check('looking is ticked off, then walking', /✓/.test(walk.tick) && /walk/.test(walk.walk), walk);
    t.check('running comes once you walk, and then nothing', /run/.test(walk.run) && !/run|walk/.test(walk.after), walk);

    /* ---- the first wolf: do nothing until it says so */
    const wolf = (obey) => t.page((pt, obey) => {
      const G = pt.G, p = G.preds[0], out = { slow: 0, seen: [], hp0: 100 };
      G.inv.spear = G.inv.club = 0; G.refreshHeld(); G.hp = 100; G.dead = false; G.input.down.clear(); pt.setPhase(0.8);
      G.fireLit = false; pt.teleport(12, 62, 0); G.yaw = G.pface = 0;
      G.npcs.forEach((n) => { n.pos.set(-60, 0, -60); });
      G.preds.forEach((o) => G.predOff(o)); G.wolfNight = G.day;
      Object.assign(p, { state: 'stalk', hp: 62, dead: 0, wind: 0, open: 0, cool: 0, turn: true, turnT: 0, hop: 0, shove: p.shove.set(0, 0, 0) });
      p.pos.set(12, G.ppos.y, 66); p.rig.root.visible = true; G.packBiteT = 9;
      for (let i = 0; i < 60 * 20; i++) {
        const e = G.elapsed; pt.step(1 / 60);
        const rate = (G.elapsed - e) * 60, s = G.tutor.step;
        if (s && out.seen.at(-1) !== s) out.seen.push(s);
        if (rate < 0.5 && s === 'dodge') { out.slow++; if (obey && out.slow === 20) { pt.press(' '); pt.step(0.7); out.pressed = true; break; } }
        if (p.state === 'recover') break;
      }
      out.hp = G.hp; out.state = p.state; out.knows = G.tutor.knows('dodge');
      return out;
    }, obey);
    await t.page((pt) => { pt.tutorial(true); });
    const frozen = await wolf(false);
    t.check('the first spring comes slowly', frozen.slow >= 20, frozen);
    t.check('ignoring it still hurts', frozen.hp < 100, frozen);
    const did = await wolf(true);
    t.check('pressing Space when told gets you clear', did.pressed && did.hp === 100 && did.knows, did);
    const later = await wolf(false);
    t.check('once known, it comes at full speed', later.slow === 0, later);

    /* ---- the picture of it */
    await t.page((pt) => {
      pt.tutorial(true); const G = pt.G, p = G.preds[0];
      G.hp = 100; G.dead = false; Object.assign(p, { state: 'stalk', wind: 0, open: 0, cool: 0, turn: true, turnT: 0, t: 0 }); pt.setPhase(0.5); G.days.hunt = 'attack'; G.days.onYou = true; G.days.victim = G.npcs[0];
      pt.teleport(12, 62, 0); p.pos.set(10.9, G.ppos.y, 65); /* to the right: straight ahead your own back hides it */ p.rig.root.visible = true; G.yaw = G.pface = 0;
      pt.until(() => G.tutor.step === 'dodge', 6); pt.step(0.3);
    });
    await t.shot('wolf', 'The first spring, slowed');
    await t.page((pt) => { pt.G.days.skip(); pt.G.predOff(pt.G.preds[0]); pt.G.hp = 100; pt.G.dead = false; pt.setPhase(0.3); });

    /* ---- armed: the guard. Then the deer. */
    const guard = await t.page((pt) => {
      const G = pt.G; pt.tutorial(true); ['dodge', 'strike', 'heavy', 'look', 'move', 'run'].forEach((k) => G.tutor.learn(k));
      G.inv.spear = 1; G.refreshHeld(); G.foes.clear(); pt.teleport(12, 62, 0); G.yaw = G.pface = 0;
      const b = G.foes.spawn('t', ['fighter'], 12, 65, 'wait'); G.foes.wake(b); const f = b.foes[0];
      Object.assign(f, { state: 'circle', target: 'you', cool: 0, hp: 300 }); f.pos.set(12, G.ppos.y, 64.4);
      const at = pt.until(() => G.tutor.step === 'guard', 12); let slow = 0;
      for (let i = 0; i < 12; i++) { const e = G.elapsed; pt.step(1 / 60); if ((G.elapsed - e) * 60 < 0.5) slow++; }
      G.input.down.add('r'); pt.step(1.2); G.input.down.clear();
      const out = { at, slow, knows: G.tutor.knows('guard'), hp: G.hp }; G.foes.clear(); return out;
    });
    t.check('the guard is taught once you hold something', guard.at >= 0 && guard.slow > 6 && guard.knows, guard);
    t.check('and it holds the blow off', guard.hp > 85, guard);
    const deer = await t.page((pt) => {
      const G = pt.G, d = G.deer[0], out = {}; pt.teleport(12, 62, 0); G.hp = 100; pt.step(2);
      d.alive = true; d.pos.set(12, 0, 76); d.home = G.ppos.clone(); d.flee = 0; pt.step(1); out.crouch = G.tutor.step;
      pt.press('q'); pt.step(2.5); d.pos.set(12, 0, 74); pt.step(0.5); out.throw = G.tutor.step; return out;
    });
    t.check('crouch, then throw, at the first deer', deer.crouch === 'crouch' && deer.throw === 'throw', deer);
    await t.shot('throw', 'Crouched near a deer');

    /* ---- off, and patience */
    const off = await t.page((pt) => {
      const G = pt.G, out = {}; pt.tutorial(true); G.deer.forEach((d) => d.pos.set(90, 0, 0)); G.crouching = false; G.inv.spear = 0; G.inv.flint = 0;
      out.look = pt.until(() => G.tutor.step === 'look', 4); out.gone = pt.until(() => G.tutor.step !== 'look', 40);
      pt.step(3); out.next = G.tutor.step; pt.press('t'); pt.step(1); out.off = document.getElementById('tutor').innerText; return out;
    });
    t.check('a hint nobody follows goes away by itself', off.gone > 10 && off.gone < 30, off);
    t.check('T turns them off', off.next === 'move' && off.off === '', off);
    await t.page((pt) => { pt.G.die('A wolf'); pt.step(6); });
    await t.shot('death', 'The death screen, with the feedback link');
  },
};
