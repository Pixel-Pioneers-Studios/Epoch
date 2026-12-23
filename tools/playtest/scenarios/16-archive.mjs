/** After the raid, with the house of tablets alight (the raid itself is 12-raid's business). */
const setup = (pt, lit) => {
  const G = pt.G;
  G.met = G.contacted = G.seen = G.bloomBuilt = G.bloomed = G.armed = true;
  G.trust = 60; G.askT = 1e9; G.archive = 14;
  G.npcs.filter((n) => n.role === 'none').slice(0, 3).forEach((n, i) => { n.role = i ? 'soldier' : 'ironsmith'; });
  G.siege.restore();
  const h = G.siege.city.site;
  if (!h) return null;
  pt.setPhase(0.2);
  if (lit) { G.siege.city.ignite(); G.raided = true; G.siege.city.afterRaid(); G.wasNight = false; }
  // Where the ground in front of the door is, looking at it.
  pt.teleport(h.front.x, h.front.z, h.yaw + Math.PI);
  return { r: h.r, scale: h.scale };
};

export default {
  about: `The house of tablets. One raider runs past the fight with a torch and sets it alight. Afterwards people come
running; put it out (half the soft clay turns to mud), or hold them back, let it burn, and rake the tablets out baked hard.
Expect: a torch-bearer making for the house by the streets, flames on the roof and colonnade, a crowd in a half-ring in
front of it (the scribe on their knees if you let it burn), a black roofless ruin with red tablets in grey ash.`,
  query: 'epoch=4',
  async run(t) {
    const h = await t.page(setup, true);
    t.check('the city has a house of tablets', !!h, h);
    if (!h) return;
    // Some of them have the whole town to cross.
    await t.page((pt) => { const G = pt.G, s = G.siege.city.site; pt.step(8); pt.until(() => G.npcs.filter((n) => n.task === 'errand' && n.pos.distanceTo(s.pos) - s.r < 6).length >= 3, 25); pt.step(1); });
    await t.shot('burning', 'The house alight, people running to it: game camera');
    const focus = await t.page((pt) => { const s = pt.G.siege.city.site; return [s.pos.x, s.pos.y, s.pos.z]; });
    const angle = await t.page((pt) => pt.G.siege.city.site.yaw);
    await t.shot('burning-wide', 'The same from outside the crowd', { focus, dist: 17, height: 8, angle: 0.5 });
    await t.film('crowd', 'The crowd at the fire', { focus, frames: 8, every: 0.25, dist: 13, height: 5, angle: -0.5 });
    const c = await t.page((pt) => {
      const G = pt.G, s = G.siege.city.site;
      const crew = G.npcs.filter((n) => n.task === 'errand');
      return { n: crew.length, d: crew.map((n) => +(n.pos.distanceTo(s.pos) - s.r).toFixed(1)), there: crew.filter((n) => n.pos.distanceTo(s.pos) - s.r < 6).map((n) => n.role), prompt: pt.prompt(), goal: document.getElementById('objectives').innerText, block: G.saveBlock(), scribe: G.has('scribe') };
    });
    t.check('people come running and stand back from it', c.d.filter((d) => d < 6).length >= 3 && c.d.every((d) => d > 0.3), c);
    t.check('the scribe is in the crowd, as the toast says', !c.scribe || c.there.includes('scribe'), c.there);
    t.check('you are offered the choice, and the goal says so', /put the fire out/i.test(c.prompt) && /burning/.test(c.goal), c);
    t.check('no saving in the middle of it', /burning/.test(c.block ?? ''), c.block);

    // Let it burn.
    const burn = await t.page((pt) => {
      const G = pt.G, trust = G.trust;
      pt.press('f'); pt.step(5);
      return { trust: [trust, G.trust], kneel: G.npcs.filter((n) => n.role === 'scribe').map((n) => +n.kneel.toFixed(2)), house: G.house };
    });
    t.check('letting it burn costs you', burn.trust[1] < burn.trust[0] && burn.house === 1, burn);
    await t.shot('let-burn', 'Holding them back: game camera');
    const fell = await t.page((pt) => pt.until(() => pt.G.house === 3, 25));
    t.check('the roof goes', fell >= 0, fell);
    await t.page((pt) => pt.step(7));
    await t.shot('ash', 'The ruin, red tablets in the ash', { focus, dist: 13, height: 6, angle: 0.4 });
    const raked = await t.page((pt) => {
      const G = pt.G, p = pt.prompt();
      pt.interact(); pt.step(1);
      return { p, house: G.house, archive: G.archive, fired: G.fired, trust: G.trust };
    });
    t.check('every record comes out of the ash', raked.house === 4 && raked.archive === 14 && raked.fired && raked.trust > 60, raked);
    await t.page((pt) => pt.until(() => pt.G.dialogueNpc, 20));
    await t.shot('scribe', 'The scribe comes over, having worked it out: game camera');
    const said = await t.page((pt) => { const s = document.getElementById('dialogue')?.innerText ?? ''; pt.G.closeDialogue(); return s; });
    t.check('the scribe has something to say about it', /knew/.test(said), said.slice(0, 200));

    // The other two ways: water, and a slow fire on purpose.
    const other = await t.page((pt) => {
      const G = pt.G, city = G.siege.city, s = city.site;
      G.npcs.forEach((n) => { if (n.task === 'approach' || n.task === 'errand') { n.task = 'wander'; n.errand = null; } });
      s.whole.visible = true; s.ruin.visible = false; G.house = 0; G.fired = false; G.archive = 14;
      city.heat = 0;
      const out = {};
      city.ignite(); city.afterRaid();
      pt.teleport(s.front.x, s.front.z, s.yaw + Math.PI);
      pt.step(6);
      out.p = pt.prompt(); pt.interact(); pt.step(3);
      out.doused = { house: G.house, archive: G.archive, heat: +city.heat.toFixed(2) };
      G.inv.stick = 3;
      pt.step(0.2);
      out.p2 = pt.prompt(); pt.interact(); pt.step(1);
      out.baked = { fired: G.fired, stick: G.inv.stick, archive: G.archive };
      return out;
    });
    t.check('water saves the house and half the clay', other.doused.house === 2 && other.doused.archive === 7 && other.doused.heat < 0.05, other);
    t.check('what is left can be baked on purpose', other.baked.fired && other.baked.archive === 7, other);
    void angle;
  },
};
