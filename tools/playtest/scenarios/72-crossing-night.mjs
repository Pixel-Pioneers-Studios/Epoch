import { leave, toShip, board, toFog, through, comeBack, toGate } from '../crossing.mjs';

export default {
  about: `The crossing the other way round: no ironsmith (so the harbour has to be built for the leaving), the Ascendant in the 2879 coat, boarding in the dark. Expect: a pier
all the same; dark on the water, then early morning by the time the fog lifts; the people at the harbour gate know the coat from the statue on the temple. Reloading while she is
still sailing in: you are on the quay, ashore, not in the sea and not back in Epoch IV.`,
  query: 'epoch=4&path=ascendant',
  async run(t) {
    const l = await leave(t, { iron: false, path: 'ascendant', dressed: 'coat' });
    t.check('a ship and a pier without an ironsmith', l.ship && l.leaving === 'aegean' && l.compass === 'Ship', l);
    await t.page((pt) => { pt.G.phase = 0.72; pt.step(0.5); });
    const pier = await toShip(t);
    t.check('you can walk out to her and board', pier.on && /aboard/i.test(pier.prompt), pier);
    await t.shot('night-pier', 'The pier in the dark, game camera');
    t.check('aboard', (await board(t)).aboard);
    await t.page((pt) => pt.step(8));
    await t.shot('night-sail', 'Sailing in the dark, game camera');
    const fog = await toFog(t);
    t.check('it comes to early morning in the fog', Math.abs(fog.phase - 0.15) < 0.01 && fog.t < 40, fog);
    t.check('the new land takes over', await through(t));
    const on = await t.page((pt) => { const G = pt.G; pt.step(18); return { stage: G.crossing.stage, left: +G.crossing.left.toFixed(0), aboard: G.crossing.aboard, dressed: G.dressed, path: G.path, phase: +G.phase.toFixed(2), day: G.day }; });
    t.check('sailing in, in the coat, by daylight', on.stage === 'in' && on.aboard && on.dressed === 'coat' && on.path === 'ascendant' && on.phase < 0.35, on);
    await t.shot('coat', 'Sailing in, in the coat, game camera');
    // As Continue does it: the save made when the page closes.
    const snap = await t.page((pt) => { const s = pt.G.snapshot(), q = pt.G.city5.quay; return { s: JSON.stringify(s), block: pt.G.saveBlock(false, true), off: +Math.hypot(s.player.x - q.x, s.player.z - q.z).toFixed(1) }; });
    t.check('a save made aboard has you on the quay', snap.off < 1 && !snap.block, [snap.off, snap.block]);
    await comeBack(t, { 'epoch.pendingLoad': snap.s });
    const back = await t.page((pt) => { const G = pt.G; pt.step(1); const q = G.city5?.quay; return { epoch: G.epoch, sea: G.city5?.sea, off: q && +Math.hypot(G.ppos.x - q.x, G.ppos.z - q.z).toFixed(1), y: +G.ppos.y.toFixed(2), goals: G.objectives().map((o) => o.text), ills: G.doctor.diagnose().map((i) => i.id), walkers: G.city5?.walkers.length, dressed: G.dressed }; });
    t.check('a reload while she sails in puts you on the quay', back.epoch === 5 && back.sea === 1 && back.off < 3 && back.dressed === 'coat' && /harbour gate/.test(back.goals[0]) && !back.ills.length, back);
    const gate = await t.page(toGate, false);
    t.check('they know the coat from the temple', gate.talking && /coat like that on the temple/.test(gate.line ?? ''), gate);
    // Dying in this land and starting it again: from the quay too, not from the country gate you never came in by.
    await comeBack(t, { 'epoch.retry': 'continue' });
    const again = await t.page((pt) => { const G = pt.G; pt.until(() => !G.arrival, 40); pt.step(1); const q = G.city5.quay; return { epoch: G.epoch, sea: G.city5.sea, met: G.met, off: +Math.hypot(G.ppos.x - q.x, G.ppos.z - q.z).toFixed(1), ship: !!G.crossing }; });
    t.check('starting the epoch again starts at the quay', again.epoch === 5 && again.sea === 1 && !again.met && again.off < 6, again);
    await t.page(toGate, false);
    await t.shot('greeting', 'The greeting at the harbour gate, in the coat, game camera');
  },
};
