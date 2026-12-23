import { comeBack } from '../crossing.mjs';

export default {
  about: `Epoch V, the way in: farm people coming through the country gate with two hand carts and two goats, a guard standing in the gate who
speaks to you first, smoke over three burning farms, and doors and shutters that close near the sick. Expect: the carts are pulled by the shafts (hands on them,
wheels turning), end up inside the wall with their shafts on the ground, and are there after a reload; the goats walk in behind somebody and join the others.`,
  query: 'epoch=5',
  async run(t) {
    const turn = (a) => t.page((pt, a) => a - pt.G.yaw - Math.PI, a); // a shot of a place counts its angle from the player's back
    const see = (pt) => { const G = pt.G, c = G.city5; return {
      carts: c.carts.map((o) => ({ by: !!o.by, parked: o.parked, tip: +o.tip.toFixed(2), off: +Math.hypot(o.pos.x - o.home.x, o.pos.z - o.home.z).toFixed(2), in: Math.hypot(o.pos.x - G.world.firePos.x, o.pos.z - G.world.firePos.z) < 58,
        hold: o.by ? +Math.hypot(o.by.pos.x - o.pos.x, o.by.pos.z - o.pos.z).toFixed(2) : 0 })),
      led: G.beasts.goats.filter((o) => o.led).length, goats: G.beasts.goats.map((o) => Math.round(Math.hypot(o.pos.x - G.world.firePos.x, o.pos.z - G.world.firePos.z))), walkers: c.walkers.length,
      keeper: c.keeper.n ? { role: c.keeper.n.role, off: +Math.hypot(c.keeper.n.pos.x - c.country.x, c.keeper.n.pos.z - c.country.z).toFixed(1), task: c.keeper.n.task } : null }; };
    await t.page((pt) => pt.step(0.6));
    const a = await t.page(see);
    t.check('two carts are being pulled, by the shafts', a.carts.length === 2 && a.carts.every((c) => c.by && Math.abs(c.hold - 1.7) < 0.15), a.carts);
    t.check('two goats are being led in', a.led === 2, a);
    t.check('a guard stands in the gate', a.keeper?.role === 'soldier' && a.keeper.off < 5, a.keeper);
    await t.shot('arrival', 'What you see on arrival: people, carts and goats going in, smoke behind (game camera)');
    const p = await t.page((pt) => { const c = pt.G.city5.carts[0]; return [c.pos.x, c.pos.y + 0.8, c.pos.z]; });
    await t.shot('cart', 'A hand cart being pulled: hands on the shafts', { focus: p, dist: 5, height: 1.8, angle: 0.4 });
    const g = await t.page((pt) => { const o = pt.G.beasts.goats.find((q) => q.led); return [o.pos.x, o.pos.y + 0.5, o.pos.z]; });
    await t.shot('goats', 'The goats at somebody\'s heel', { focus: g, dist: 6, height: 2, angle: 1.2 });
    const f = await t.page((pt) => { const q = pt.G.city5.fires[0]; return [q.x, q.y + 12, q.z]; });
    await t.shot('smoke', 'Smoke over a burning farm', { focus: f, dist: 38, height: 4, angle: 0.8 });

    // The guard comes over, and speaks to you as one of the guard would.
    const met = await t.page((pt) => { const G = pt.G; for (let i = 0; i < 40 && !G.dialogueNpc; i++) { pt.step(0.5); const n = G.npcs.find((o) => o.task === 'approach'); if (i > 24 && n) G.openTalk?.(n); } return { who: G.dialogueNpc?.role ?? null, seen: G.seen, near: G.npcs.filter((o) => o.task === 'approach').map((o) => [o.role, +o.pos.distanceTo(G.ppos).toFixed(1)]) }; });
    t.check('the guard is the one who comes to you', met.who === 'soldier' || met.near.some((n) => n[0] === 'soldier'), met);
    const text = await t.page((pt) => document.getElementById('dialogue')?.innerText ?? '');
    t.note('First words: ' + text.slice(0, 600));
    const b = await t.page((pt) => { const G = pt.G; G.closeDialogue?.(); G.askT = 1e9; pt.step(75); return null; }).then(() => t.page(see));
    t.check('the carts are left inside the wall, shafts down', b.carts.every((c) => c.parked && !c.by && c.tip === 1 && c.off < 0.1 && c.in), b.carts);
    t.check('everybody has got in, and the goats are with the others', !b.walkers && !b.led && b.goats.every((d) => d < 58), b);
    const h = await t.page((pt) => { const c = pt.G.city5.carts[0]; return [c.pos.x, c.pos.y + 0.6, c.pos.z]; });
    await t.shot('parked', 'A cart where it was left', { focus: h, dist: 6, height: 2.4, angle: 0.9 });

    // Somebody sick against a wall: the houses near them close, and open again when they have gone.
    const doors = await t.page((pt) => { const G = pt.G, c = G.city5, P = c.plague; G.met = true;
      const before = c.shutters.shut(); P.begin(); for (const q of P.people()) { const o = P.of(q); if (o.s === 1) o.t = 99; } pt.step(12);
      const during = c.shutters.shut(), one = c.shutters.fronts.find((o) => o.k > 0.9); return { n: c.shutters.fronts.length, before, during, sick: P.sick().length, at: one ? [one.x, one.y + 1.2, one.z] : null, yaw: one?.yaw }; });
    t.check('houses near the sick are shut up, the rest are open', doors.before === 0 && doors.during > 0 && doors.during < doors.n, doors);
    if (doors.at) await t.shot('shut', 'A house shut up near somebody sick', { focus: doors.at, dist: 7, height: 1.6, angle: await turn(doors.yaw + 0.4) });
    const o = await t.page((pt) => { const q = pt.G.city5.shutters.fronts.find((x) => x.k === 0); return { at: [q.x, q.y + 1.2, q.z], yaw: q.yaw }; });
    await t.shot('open', 'A house with its door and shutter open', { focus: o.at, dist: 7, height: 1.6, angle: await turn(o.yaw + 0.4) });

    const snap = await t.page((pt) => pt.G.snapshot());
    await comeBack(t, { 'epoch.pendingLoad': JSON.stringify(snap) });
    await t.page((pt) => pt.step(2));
    const c = await t.page(see);
    t.check('a reload finds the carts where they were left', c.carts.length === 2 && c.carts.every((q) => q.parked && q.tip === 1 && q.off < 0.01) && !c.walkers && !c.led && !c.keeper, c);
  },
};
