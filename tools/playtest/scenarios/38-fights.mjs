/** A plain, decent player: guards when a blow is coming if he can, springs aside from the big ones, hits when there is an opening, eats when hurt. */
const fight = (pt, [secs, skill]) => {
  const G = pt.G, I = G.input, log = { low: G.hp, blows: 0, tends: 0 };
  let next = 0, dodge = 0;
  const t0 = pt.t;
  const near = () => G.foes.live().filter((f) => f.state !== 'flee').sort((a, b) => a.pos.distanceTo(G.ppos) - b.pos.distanceTo(G.ppos))[0];
  while (pt.t - t0 < secs && !G.dead) {
    const f = near();
    if (!f) { if (!G.foes.bands.some((b) => b.awake && b.foes.some((x) => x.up && x.state !== 'flee'))) break; pt.step(0.1); continue; }
    const dx = f.pos.x - G.ppos.x, dz = f.pos.z - G.ppos.z, d = Math.hypot(dx, dz);
    G.yaw = Math.atan2(dx, dz); G.pface = Math.atan2(dx, dz);
    I.down.delete('w'); I.down.delete('mouse2');
    const coming = G.foes.live().some((x) => x.state === 'wind' && x.target === 'you' && x.pos.distanceTo(G.ppos) < 4);
    if (d > 2.1) I.down.add('w');
    else if (!coming && pt.t > next) { G.attackQueued = true; next = pt.t + 0.45; log.blows++; }
    if (skill && coming && pt.t > dodge) { if (f.kind === 'brute') { pt.press(' '); dodge = pt.t + 1.2; } else I.down.add('mouse2'); }
    if (skill && G.hp < 45 && !coming && (G.inv.salve || G.inv.cooked) && G.throwT <= 0) { pt.press('v'); log.tends++; }
    pt.step(1 / 20);
    log.low = Math.min(log.low, G.hp);
  }
  I.down.delete('w'); I.down.delete('mouse2');
  return { ...log, low: Math.round(log.low), hp: Math.round(G.hp), dead: !!G.dead, secs: +(pt.t - t0).toFixed(1), left: G.foes.live().filter((f) => f.state !== 'flee').length };
};
export { fight };
const setup = (pt, hunters) => {
  const G = pt.G;
  if (G.epoch === 1) pt.newGame();
  G.met = G.contacted = G.seen = G.everLit = G.fireLit = true; G.fuel = 80; G.food = 60; G.arrival = null;
  G.day = 2; G.inv.spear = 3; G.hp = 100; G.refreshHeld();
  G.npcs.forEach((n, i) => { if (i < hunters) n.role = 'hunter'; });
  pt.teleport(0.5, 9, Math.PI); pt.step(0.5);
};
export const raids = (query, name, hunters) => ({
  query,
  about: `A raid in ${name}. Expect: a warning before it; people running in from outside, not appearing; a few coming at you at a time while
the others circle; your hunters standing with you; blows that knock people back; those who have had enough running off. Standing there and
doing nothing must hurt badly. A player who guards, dodges and treats wounds should usually live, and be hurt.`,
  async run(t) {
    await t.page(setup, hunters);
    await t.page((pt) => { pt.setPhase(0.33); pt.step(1); });
    const warned = await t.page((pt) => pt.toasts.some((x) => /ridge/i.test(x.text)));
    t.check('warned first', warned);
    const came = await t.page((pt) => { pt.setPhase(0.425); return pt.until(() => !!pt.G.foes.raid, 9); });
    t.check('they come', came >= 0, came);
    const who = await t.page((pt) => (pt.G.foes.raid?.foes ?? []).map((f) => f.kind));
    const reach = await t.page((pt) => pt.until(() => pt.G.foes.live().some((f) => f.pos.distanceTo(pt.G.ppos) < 14), 40));
    t.check('they get to the camp', reach >= 0, { reach, who });
    await t.shot('coming', 'They come, game camera');
    await t.page((pt) => { if (!pt.G.foes.live().length) return; const f = pt.G.foes.live().sort((a, b) => a.pos.distanceTo(pt.G.ppos) - b.pos.distanceTo(pt.G.ppos))[0], G = pt.G; G.yaw = Math.atan2(f.pos.x - G.ppos.x, f.pos.z - G.ppos.z); });
    await t.page((pt) => { pt.G.foes.live().forEach((f, i) => { const m = f.rig.root; window['foe' + i] = m; }); });
    const at = await t.page((pt) => { const f = pt.G.foes.raid?.foes.find((x) => x.up && x.kind !== 'thrower'); return f ? [f.pos.x, f.pos.y, f.pos.z] : null; });
    if (at) await t.shot('raider', 'One of them close up', { focus: at, dist: 2.6, height: 1.5, aim: 1.1, angle: 0.5, fov: 45 });
    for (let i = 0; i < 4; i++) { await t.page(fight, [2, 1]); await t.shot(`fight-${i}`, `${(i + 1) * 2} s into it, game camera`); }
    t.note(await t.page((pt) => pt.G.npcs.filter((n) => n.rig.root.visible && !n.inside).map((n) => `${n.name}/${n.role}/${n.task}/${n.phase}`)));
    const r = await t.page(fight, [80, 1]);
    t.note({ name, who, ...r });
    await t.page((pt) => pt.step(4));
    await t.shot('after', 'After');
    const over = await t.page((pt) => { pt.G.hp = Math.max(pt.G.hp, 50); pt.until(() => !pt.G.foes.raid, 40); pt.step(30); return { raid: !!pt.G.foes.raid, down: pt.G.npcs.filter((n) => n.task === 'down' || n.task === 'defend').map((n) => `${n.name}/${n.task}`), toasts: pt.toasts.slice(-4).map((x) => x.text) }; });
    t.check('it ends, and everybody goes back to work', !over.raid && !over.down.length, over);
  },
});
export default raids('', 'Epoch I', 2);
