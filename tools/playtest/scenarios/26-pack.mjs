/** One whole fight, alone in the dark with three wolves, played by a hand with `skill` (how often it gets out of the way) and a style. */
const fight = (pt, skill, style, seed) => {
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const G = pt.G, wolves = G.preds.filter((p) => p.kind === 'wolf');
  G.dead = false; G.hp = 100; G.stamina = 100; G.winded = false; G.hurtT = 0; G.throwT = 0; G.dodge = null; G.packBiteT = 1; G.packLost = 0; G.phase = 0.74; G.wasNight = true; G.wolfNight = G.day;
  G.inv.spear = style === 'fists' ? 0 : 1; G.refreshHeld();
  pt.teleport(30, 24, 0);
  wolves.forEach((w, k) => { Object.assign(w, { state: 'roam', hp: w.maxHp, dead: 0, cool: 0, turn: false, wind: 0, open: 0, beaten: false, missed: false, target: null, prey: null }); w.rig.root.visible = true; w.shove.set(0, 0, 0); w.pos.set(30 + (k - 1) * 3, 0, 42); });
  let bites = 0, hp = 100, springs = 0, said = null, kills = 0, hits = 0, was = wolves.map((w) => w.hp), next = 0;
  const t0 = pt.t;
  while (pt.t - t0 < 120) {
    G.phase = 0.74;
    const foe = wolves.filter((w) => w.state === 'stalk' || w.state === 'charge' || w.state === 'recover').sort((a, b) => (b.wind > 0 || b.state === 'charge') - (a.wind > 0 || a.state === 'charge') || a.pos.distanceTo(G.ppos) - b.pos.distanceTo(G.ppos))[0];
    if (G.dead || G.packLost >= 2) break;
    if (foe && style !== 'stand') {
      G.yaw = Math.atan2(foe.pos.x - G.ppos.x, foe.pos.z - G.ppos.z);
      const d = foe.pos.distanceTo(G.ppos);
      if ((foe.wind > 0.38 || foe.state === 'charge') && said !== foe) { said = foe; next = pt.t + 0.5; if (rnd() < skill) { G.input.down.delete('mouse0'); G.input.down.add(rnd() < 0.5 ? 'a' : 'd'); pt.press(' '); G.input.down.delete('a'); G.input.down.delete('d'); springs++; } }
      if (foe.wind === 0 && foe.state !== 'charge') said = null;
      if (d < 2.6 && pt.t > next && G.throwT <= 0 && !G.dodge && G.beastAhead()) { next = pt.t + 0.35 + rnd() * 0.5; G.attackQueued = true; if (style === 'heavy') G.input.down.add('mouse0'); }
      if (G.heavy || G.throwT <= 0.1) G.input.down.delete('mouse0');
      if ((foe.open > 0 || style === 'fists') && d > 2) G.input.down.add('w'); else G.input.down.delete('w');
    }
    pt.step(1 / 30);
    if (G.hp < hp - 3) bites++;
    hp = G.hp;
    wolves.forEach((w, i) => { if (w.hp < was[i]) hits++; was[i] = w.hp; });
  }
  ['mouse0', 'w', 'a', 'd'].forEach((k) => G.input.down.delete(k));
  const out = { won: !G.dead && G.packLost >= 2, dead: G.dead, sec: Math.round(pt.t - t0), hp: Math.round(G.hp), bites, springs, hits };
  return out;
};
export default {
  about: `A whole fight with the pack. Expect: they ring you out of reach and come in one at a time; the one whose turn it is crouches and
snarls before it springs (an arrow points at it if it is behind you), and is left sprawling if you are not there. One thrust
does not finish a wolf. One wolf down does not finish the pack: two must be dead or driven off.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(); pt.G.seen = pt.G.met = true; pt.G.die = function () { this.dead = true; }; pt.setPhase(0.74); pt.step(1); });
    const run = (skill, style, n = 8) => t.page((pt, src, skill, style, n) => { const f = eval(src); return Array.from({ length: n }, (_, i) => f(pt, skill, style, 11 + i * 7)); }, fight.toString(), skill, style, n);
    const sum = (a) => ({ won: a.filter((x) => x.won).length + '/' + a.length, sec: Math.round(a.reduce((s, x) => s + x.sec, 0) / a.length), hp: Math.round(a.reduce((s, x) => s + x.hp, 0) / a.length), bites: +(a.reduce((s, x) => s + x.bites, 0) / a.length).toFixed(1), hits: +(a.reduce((s, x) => s + x.hits, 0) / a.length).toFixed(1) });
    const good = await run(0.85, 'quick'), poor = await run(0.25, 'quick'), heavy = await run(0.7, 'heavy'), fists = await run(0.6, 'fists'), stand = await run(0, 'stand', 4);
    const res = { good: sum(good), poor: sum(poor), heavy: sum(heavy), fists: sum(fists), stand: sum(stand) };
    t.note(res);
    const won = (a) => a.filter((x) => x.won).length;
    t.check('someone who reads them well wins with a spear', won(good) >= 6, res.good);
    t.check('but it is a fight: longer than a few blows', good.every((x) => x.sec >= 8 && x.hits >= 2), good);
    t.check('getting out of the way matters', res.good.bites < res.poor.bites, res);
    t.check('standing there is death, though not at once', stand.every((x) => x.dead && x.sec > 15 && x.sec < 70), stand);
    // Pictures of the one that comes.
    await t.page((pt) => { const G = pt.G; G.dead = false; G.hp = 100; G.packLost = 0; G.inv.spear = 1; G.refreshHeld(); pt.teleport(30, 24, 0);
      G.preds.filter((p) => p.kind === 'wolf').forEach((w, k) => { Object.assign(w, { state: 'stalk', hp: 80, dead: 0, cool: k ? 99 : 0, turn: false, wind: 0, open: 0, beaten: false }); w.rig.root.visible = true; w.pos.set(30 + Math.cos(k * 2.1 + 1.2) * 5, 0, 24 + Math.sin(k * 2.1 + 1.2) * 5); });
      G.packBiteT = 0; pt.until(() => G.preds.some((p) => p.wind > 0.1), 10); });
    await t.film('spring', 'Crouch, snarl, spring, from the side (0.12 s apart)', { focus: 'player', frames: 12, every: 0.12, dist: 8, height: 2.2, aim: 0.7, angle: 1.4 });
    await t.page((pt) => { const G = pt.G, w = G.preds.filter((p) => p.kind === 'wolf'); G.hp = 100; w.forEach((x, k) => { x.cool = 99; x.state = 'stalk'; x.open = 0; x.hp = 80; }); pt.teleport(30, 24, 0); w[0].pos.set(30.5, 0, 20.5); w[0].cool = 0; w[0].turn = true; G.packBiteT = 99; pt.until(() => w[0].wind > 0.25, 5); G.yaw = 0; });
    await t.shot('behind', 'One about to spring from behind you (game camera): the arrow');
    const arrow = await t.page(() => document.getElementById('threat').classList.contains('on'));
    t.check('an arrow warns of the one behind you', arrow);
    await t.page((pt) => { pt.prevPos.clear(); const G = pt.G, w = G.preds.filter((p) => p.kind === 'wolf'); w.forEach((x, k) => { x.state = 'stalk'; x.turn = false; x.wind = 0; x.cool = 99; x.pos.set(30 + (k - 1) * 4, 0, 29 + (k % 2)); }); G.yaw = G.pface = 0; G.hp = 100; pt.step(1.2); });
    await t.shot('ring', 'The pack round you (game camera)');
  },
};
