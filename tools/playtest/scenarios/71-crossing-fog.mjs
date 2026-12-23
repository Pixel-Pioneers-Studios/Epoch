import { until, leave, toShip, board, toFog, comeBack, toGate } from '../crossing.mjs';

export default {
  about: `Reloading the page in the middle of the fog, before the new land has taken over. Expect: you do not go back to Epoch IV; the way over the sea is told on the map,
and you are put down on the quay of the White City with the harbour gate ahead, where somebody speaks to you about the ship. The farm people wait at the country gate until you come.`,
  query: 'epoch=4',
  async run(t) {
    await leave(t, { iron: true, path: 'wanderer', dressed: 'hides' });
    await toShip(t);
    t.check('aboard', (await board(t)).aboard);
    const fog = await toFog(t);
    const kept = await t.page(() => [sessionStorage.getItem('epoch.retry'), sessionStorage.length]);
    t.check('in the fog a reload is set to go on, not back', fog.stage === 'out' && kept[0] === 'continue' && kept[1] >= 2, { fog, kept });
    await comeBack(t, {});
    await t.shot('map', 'The way over the sea, told on the map');
    // The map keeps time by performance.now(), which here is the playtest's own clock: move that, and leave the game behind the map alone.
    const go = await until(t, async (pt) => { pt.t += 0.25; await new Promise((r) => requestAnimationFrame(r)); const b = document.querySelector('#journey .j-go'); return !!b && !b.disabled; }, 25000);
    const told = await t.page(() => { const b = document.querySelector('#journey .j-go'), text = b?.textContent; b?.click(); return { text, years: document.querySelector('#journey .j-years')?.textContent }; });
    t.check('the map lets you go', go && told.text === 'Go ashore' && await until(t, () => window.playtest.G.city5?.sea === 1 && !window.playtest.G.paused, 25000), told);
    await t.page((pt) => { pt.until(() => !pt.G.arrival, 40); pt.step(1); });
    const on = await t.page((pt) => { const G = pt.G, q = G.city5?.quay; return { epoch: G.epoch, sea: G.city5?.sea, off: q && +Math.hypot(G.ppos.x - q.x, G.ppos.z - q.z).toFixed(1), spear: G.inv.spear, salve: G.inv.salve, met: G.met, walkers: G.city5?.walkers.length, goals: G.objectives().map((o) => o.text), compass: G.goal()?.label, ship: !!G.crossing, ills: G.doctor.diagnose().map((i) => i.id) }; });
    t.check('you are on the quay of the new city, with what you took', on.epoch === 5 && on.sea === 1 && on.off < 6 && on.spear >= 1 && on.salve >= 1 && !on.met && !on.ship && /harbour gate/.test(on.goals[0]) && on.compass === 'Harbour gate' && !on.ills.length, on);
    await t.shot('quay', 'On the quay after the reload, game camera');
    const gate = await t.page(toGate, false);
    t.check('somebody at the harbour gate speaks to you, about the ship', gate.talking && /ship/.test(gate.line ?? '') && !/hide on your/.test(gate.line), gate);
    const left = await t.page(() => [sessionStorage.getItem('epoch.retry'), Object.keys(sessionStorage)]);
    t.check('nothing is left to redo', left[0] === null, left);
  },
};
