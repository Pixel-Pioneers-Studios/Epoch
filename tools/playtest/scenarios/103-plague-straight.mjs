export default {
  about: `Epoch V played straight through, no reload: the ship comes in, you kneel by the sailor, and the sickness moves on into the city.
(a3 saw it stay at the quay in a scripted run that never reloaded; 65-plague reloads at that point. The cause was the script: a townsman
opened a conversation on the way to the quay, which stops walkTo, so the kneel never happened. Here the walk closes such talk and goes on,
as a player would.)`,
  query: 'epoch=5',
  async run(t) {
    const r = await t.page((pt) => {
      const G = pt.G, c = G.city5; G.askT = 1e9; G.met = G.contacted = true; G.trust = 60;
      for (const n of G.npcs) n.talked = true;
      const came = pt.until(() => c.ship === 2, 60);
      pt.teleport(c.quay.x - c.seaward.x * 5, c.quay.z - c.seaward.z * 5); pt.step(11);
      let walk = -1;
      for (let k = 0; k < 4 && walk < 0; k++) { if (G.talking()) G.closeDialogue(); walk = pt.walkTo([c.quay.x, 0, c.quay.z], { reach: 1.2, max: 12 }); }
      const what = pt.interact(), seen = c.ship;
      let waited = 0;
      for (; waited < 600 && c.ship !== 4; waited += 1) { if (G.talking()) G.closeDialogue(); pt.step(1); }
      return { came, walk, what, seen, waited, ship: c.ship, sick: c.plague.sick().length, goal: G.objectives().find((o) => !o.done)?.id };
    });
    t.check('kneel, and with no reload the sailor dies and it is loose in the city', /sailor/.test(r.what) && r.seen === 3 && r.ship === 4 && r.goal === 'physician', r);
    t.check('it moves on within a minute of daylight', r.waited <= 120, r);
  },
};
