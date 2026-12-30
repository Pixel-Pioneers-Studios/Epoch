/** Shared by the crossing scenarios (70, 71): the end of Epoch IV, down to the pier, and out on the ship. */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Over the summary and into the old land again, with the ship waiting. `iron`: the years after the raid built a harbour. */
export async function leave(t, { iron, path, dressed }) {
  return t.page((pt, o) => {
    const G = pt.G;
    pt.step(1);
    G.divergence = o.path === 'ascendant' ? 100 : 0; G.setDressed(o.dressed); G.met = G.raided = true; G.foes.clear();
    const smith = G.npcs.find((n) => n.role === 'ironsmith');
    if (o.iron && !smith) G.npcs.find((n) => n.role === 'none' || n.role === 'smith' || n.role === 'baker').role = 'ironsmith';
    if (!o.iron && smith) smith.role = 'none';
    if (o.iron) for (const [, f] of G.siege.city.plan()) f();
    G.phase = 0.3;
    G.endEpoch(); pt.until(() => G.finale?.shown, 60); pt.step(1);
    window.__old = G; window.landState = '';
    // The button goes no further than the last finished epoch, so while V is being built this goes round it.
    G.nextEpoch();
    if (!G.leaving) { G.ui.hide('summary'); G.finale = null; G.migrate(5); }
    pt.step(1.5);
    return { mode: G.mode, leaving: G.leaving, goals: G.objectives().map((x) => x.text), compass: G.goal()?.label, ship: !!G.crossing, side: G.jetty?.side, held: G.player.hand.children.length };
  }, { iron, path, dressed });
}

/** Down through the gap in the wall and out along the pier, on foot, to where she is boarded. */
export async function toShip(t) {
  await t.page((pt) => { const G = pt.G, s = G.siege; pt.teleport(s.breach.x - s.out.x * 8, s.breach.z - s.out.z * 8, Math.atan2(s.out.x, s.out.z)); pt.step(0.5); });
  return t.page((pt) => {
    const G = pt.G, s = G.siege, j = G.jetty, go = (p, reach = 0.8) => pt.walkTo([p.x, 0, p.z], { reach, max: 25 });
    go({ x: s.breach.x + s.out.x * 5, z: s.breach.z + s.out.z * 5 });
    go(j.spot(0, -3)); go(j.spot(0, 1), 0.5);
    const foot = +G.ppos.y.toFixed(2);
    go(j.spot(-0.1, 6), 0.5); go(j.spot(0.1, 8.4), 0.5);
    pt.step(0.3);
    return { on: j.on, foot, y: +G.ppos.y.toFixed(2), prompt: pt.prompt() };
  });
}

/** Hold E till she has you, and she casts off. */
export const board = (t) => t.page((pt) => { pt.hold('e', 0.9); pt.until(() => pt.G.crossing.aboard, 4); return { aboard: pt.G.crossing.aboard, stage: pt.G.crossing.stage, y: +pt.G.ppos.y.toFixed(2) }; });

export async function until(t, f, max = 25000) { const t0 = Date.now(); while (!(await t.page(f).catch(() => false))) { if (Date.now() - t0 > max) return false; await sleep(100); } return true; }

/** Where you are on her, and what the light is doing. */
export const aboard = (pt, old) => {
  const G = old ? window.__old : pt.G, c = pt.G.crossing, dx = G.ppos.x - c.x, dz = G.ppos.z - c.z, a = c.yaw, w = (v) => Math.atan2(Math.sin(v), Math.cos(v));
  return { epoch: G.epoch, stage: c.stage, x: +(dx * Math.cos(a) - dz * Math.sin(a)).toFixed(3), z: +(dx * Math.sin(a) + dz * Math.cos(a)).toFixed(3), y: +G.ppos.y.toFixed(2), yaw: +w(G.yaw - a).toFixed(3), face: +w(G.pface - a).toFixed(3), phase: +G.phase.toFixed(4), mist: +c.mist.toFixed(3), speed: +c.speed.toFixed(2), sun: +G.sun.intensity.toFixed(2), hemi: +G.hemi.intensity.toFixed(2) };
};

/** Really reload the page with `session` storage set, so that main.ts picks the save up on its own, as it does for a player. */
export async function comeBack(t, session) {
  await t.page((pt, session) => {
    window.__old = true;
    pt.G.skipExitSave = true;
    for (const [k, v] of Object.entries(session)) sessionStorage.setItem(k, v);
    location.href = location.pathname + '?playtest';
  }, session);
  await t.back((pt) => pt.G.mode !== 'title', 90000);
}

/** Into the thick of the fog, with the new land built, the night gone by, and the bank not yet over the deck. */
export async function toFog(t) {
  if (!(await until(t, () => window.landState === 'built', 40000))) throw new Error('the next land was not built');
  return t.page((pt) => { const G = pt.G, c = G.crossing; for (let i = 0; i < 900 && !(c.t > 23.6 && c.mist >= 1 && c.dawn); i++) pt.step(0.05); return { t: +c.t.toFixed(1), phase: G.phase, stage: c.stage }; });
}

/** On through the bank, and the new land has taken over. */
export async function through(t) {
  await t.page((pt) => { const c = pt.G.crossing; for (let i = 0; i < 300 && !c.ready(); i++) pt.step(0.02); });
  return until(t, () => window.landState === 'switched' && window.playtest.G !== window.__old);
}

/** Ashore from the ship tied up at the new harbour, up the pier to its gate, and spoken to there. */
export const toGate = (pt, fromShip) => {
  const G = pt.G, j = G.jetty, s = G.siege, go = (p, o = {}) => pt.walkTo([p.x, 0, p.z], { reach: 0.7, max: 25, ...o });
  if (fromShip) { const r = j.spot(j.side * 2.2, 8.4); go(r, { reach: 0.6, max: 6 }); pt.hold('e', 0.9); pt.until(() => !G.crossing.holds, 4); pt.step(0.2); go(j.spot(0, 1)); go(j.spot(0, -3)); }
  go({ x: s.breach.x + s.out.x * 4, z: s.breach.z + s.out.z * 4 });
  pt.until(() => G.talking(), 15);
  const k = G.city5.keeper.n;
  return { talking: G.talking(), who: k && k.role, line: document.querySelector('#dialogue')?.innerText.slice(0, 200), phase: +G.phase.toFixed(2) };
};
