/** Really reload the page with `session` storage set, so that main.ts picks the save up on its own, as it does for a player. */
async function comeBack(t, session) {
  await t.page((pt, session) => {
    window.__old = true;
    pt.G.skipExitSave = true;
    for (const [k, v] of Object.entries(session)) sessionStorage.setItem(k, v);
    location.href = location.pathname + '?playtest';
  }, session);
  await t.back((pt) => pt.G.mode !== 'title');
}

export default {
  about: `Epoch V from the start, on its own land: outside the country gate of the white city, with what Epoch IV left standing and none of
its raid. Expect: a walled city with the temple's rock and the voting hill rising flat-topped inside it, the temple on the one and the speaker's stone on the other and no houses on either, both gates open,
the sea and no canyon, no torn wall ends or watch-fires, burnt fields outside the country gate and green ones elsewhere; and the same town, to the metre, after a reload.`,
  query: 'epoch=5',
  async run(t) {
    await t.page((pt) => pt.step(1));
    await t.shot('arrival', 'Arrival: outside the country gate (game camera, HUD)');
    const s = await t.page((pt) => {
      const G = pt.G, S = G.siege, w = G.world, f = w.firePos;
      G.askT = 1e9;
      G.seen = true; // nobody comes over to talk in the middle of the walk; the gatekeeper is 68-country-gate's
      for (const n of G.npcs) if (n.task === 'approach') { n.task = 'wander'; n.target = null; }
      const walk = (a, b) => { pt.teleport(a.x, a.z); return pt.walkTo([b.x, 0, b.z], { max: 14 }); };
      const at = (p, k) => ({ x: f.x + (p.x - f.x) * k, z: f.z + (p.z - f.z) * k });
      const c = G.city5.country, h = G.city5.harbour;
      const mounds = [[-27, -28, 9], [-41, 6, 6]].map(([x, z, top]) => ({
        up: +(w.firePos.y * -1 + pt.ground(x, z)).toFixed(2),
        built: [...G.huts.map((o) => o.pos), ...G.layout].filter((b) => Math.hypot(b.x - x, b.z - z) < top).length,
        trees: w.trees.filter((o) => Math.hypot(o.x - x, o.z - z) < top).length,
      }));
      const inC = walk(at(c, 1.15), at(c, 0.85)), inH = walk(at(h, 1.12), at(h, 0.85));
      pt.teleport(h.x, h.z); G.yaw = Math.atan2(S.out.x, S.out.z); pt.step(0.5); // the compass shows what is ahead of you
      return {
        epoch: G.epoch, mode: G.mode, people: G.npcs.length, roles: G.npcs.map((n) => n.role), town: G.layout.length, made: G.layout.filter((b) => b.k === 'made').map((b) => b.m),
        inC, inH, mounds,
        raid: { torn: S.torn.some((o) => o.visible), braziers: S.braziers.some((o) => o.visible), ring: S.siteRing.visible, ready: S.ready(), bog: w.pickups.filter((p) => p.kind === 'bogiron' && p.active).length, dry: w.parched, waiting: S.city.refugees.length },
        goals: document.getElementById('objectives').innerText.trim(), compass: document.getElementById('compass').innerText,
      };
    });
    t.check('it is Epoch V, with people in it who have trades', s.epoch === 5 && s.mode === 'play' && s.people >= 11 && ['soldier', 'farmer', 'scribe', 'builder'].every((r) => s.roles.includes(r)), s.roles);
    t.check('Epoch IV\'s closing years stand in it', s.made.length >= 3 && s.town > 40, { made: s.made, town: s.town });
    t.check('both gates can be walked through', s.inC >= 0 && s.inH >= 0, { country: s.inC, harbour: s.inH });
    t.check('nothing stands on the temple\'s rock or the voting hill', s.mounds.every((m) => !m.built && !m.trees), s.mounds);
    t.check('nothing is left of the raid', !s.raid.torn && !s.raid.braziers && !s.raid.ring && !s.raid.ready && !s.raid.bog && !s.raid.dry && !s.raid.waiting, s.raid);
    t.check('there is a goal, and the sea is on the compass', s.goals.length > 10 && /Sea/.test(s.compass), { goals: s.goals, compass: s.compass });
    await t.shot('city', 'The city from above', { focus: 'fire', dist: 80, height: 52, angle: 0.8 });
    await t.shot('rock', 'The temple on its rock', { focus: [-27, 7, -28], dist: 34, height: 12, angle: 0.4 });

    // A night: no raid comes, and nobody waits for one.
    const night = await t.page((pt) => { const G = pt.G; pt.teleport(4, 6); G.phase = 0.63; pt.step(25); return { night: G.isNight(), alarm: G.siege.alarm, hp: G.hp, toasts: pt.toasts.slice(-4).map((x) => x.text) }; });
    t.check('night falls without a raid', night.night && !night.alarm && night.hp > 0 && !/fires along the coast|closer than/.test(night.toasts.join()), night);

    // Saved and loaded by a real page load: the same city.
    const told = (pt) => { const G = pt.G, S = pt.G.snapshot(); return { snap: S, layout: JSON.stringify(S.base.layout), past: JSON.stringify(S.base.past4), roles: S.npcs.map((n) => n.role), land: S.base.place, well: G.well, up: G.siege.city.wellObj.visible, torn: G.siege.torn.some((o) => o.visible), dry: G.world.parched, city5: !!G.city5, blocks: G.world.colliders.length }; };
    const was = await t.page(told);
    await comeBack(t, { 'epoch.pendingLoad': JSON.stringify(was.snap) });
    const now = await t.page(told);
    t.check('a reload puts the same city back', now.snap.epoch === 5 && ['layout', 'past', 'land', 'well', 'up', 'torn', 'dry', 'city5'].every((k) => was[k] === now[k]) && JSON.stringify(was.roles) === JSON.stringify(now.roles),
      Object.fromEntries(['past', 'land', 'well', 'up', 'torn', 'dry', 'city5', 'blocks'].map((k) => [k, [was[k], now[k]]]).concat([['layout', was.layout === now.layout || [JSON.parse(was.layout).length, JSON.parse(now.layout).length]]])));
    await t.page((pt) => pt.step(3));
    await t.page(() => { for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish(); }); // the opening fade runs on the browser's clock, not the playtest's
    await t.shot('reloaded', 'The city from above, after the reload', { focus: 'fire', dist: 80, height: 52, angle: 0.8 });
    const on = await t.page((pt) => { pt.step(6); return { mode: pt.G.mode, hp: pt.G.hp }; });
    t.check('and it plays on', on.mode === 'play' && on.hp > 0, on);
  },
};
