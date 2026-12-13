/** Two soldiers in the line, and a bot who stands with them and fights the way a decent player would. */
const prep = (pt, soldiers, drilled) => {
  const G = pt.G;
  G.met = G.contacted = G.seen = G.bloomBuilt = G.bloomed = G.armed = true;
  G.trust = 70;
  const free = G.npcs.filter((n) => n.role === 'none');
  free[0].role = 'ironsmith';
  [...free.slice(1), ...G.npcs.filter((n) => n.role === 'farmer')].slice(0, soldiers).forEach((n) => { n.role = 'soldier'; n.drilled = drilled; });
  G.siege.restore();
  G.refreshHeld();
  const b = G.siege.breach, o = G.siege.out;
  pt.teleport(b.x - o.x * 3, b.z - o.z * 3, Math.atan2(o.x, o.z));
  pt.setPhase(0.64);
  pt.step(1);
};
/** One decision a frame: face the nearest raider, close in, block while they wind up, strike otherwise. */
const fight = (pt, max) => {
  const G = pt.G, s = G.siege, inp = G.input;
  let t = 0;
  while (s.alarm && t < max && !G.dead) {
    const live = s.raiders.filter((r) => !['down', 'ship', 'hop'].includes(r.state)).sort((a, b) => a.pos.distanceTo(G.ppos) - b.pos.distanceTo(G.ppos));
    const r = live[0];
    inp.down.delete('w'); inp.down.delete('r');
    if (r) {
      const d = r.pos.distanceTo(G.ppos);
      G.yaw = Math.atan2(r.pos.x - G.ppos.x, r.pos.z - G.ppos.z);
      const post = s.breach.distanceTo(G.ppos);
      if (d > 2.1 && (d < 6 || s.dist(r.pos) < 57) && post < 60) inp.down.add('w');
      else if (d <= 2.6 && r.swing > 0 && r.swing < 0.75) inp.down.add('r');
      else if (d <= 2.5 && G.throwT <= 0 && Math.random() < 0.06) G.attackQueued = true;
    }
    pt.tick(); t += 1 / 60;
  }
  inp.down.delete('w'); inp.down.delete('r');
  return t;
};

export default {
  about: `The night raid: three ships cross the lake, raiders in feathered helmets come up to the breach, and two soldiers
hold it with you. Expect: ships gliding in and beaching, raiders climbing out and running (not sliding), the line standing
shoulder to shoulder with shields up, thrusts and sword strokes that land, people falling flat, everyone else indoors, the
survivors running back, the ships leaving; then the town at the hearth. Enough light at the breach to see all of it.`,
  query: 'epoch=4',
  async run(t) {
    await t.page(prep, 2, 'clean');
    await t.shot('dusk', 'At the breach, dusk: game camera');
    const began = await t.page((pt) => pt.until(() => pt.G.siege.alarm, 40));
    t.check('the raid comes after dark', began >= 0, `after ${began} s`);
    await t.page((pt) => pt.step(4));
    await t.shot('ships', 'A ship on the lake', { focus: await t.page((pt) => pt.G.siege.ships[0].obj.position.toArray()), dist: 17, height: 5, angle: 2.2 });
    await t.shot('line-waiting', 'The line waiting: game camera');
    await t.page((pt) => pt.until(() => pt.G.siege.raiders.some((r) => r.state === 'hop'), 20));
    await t.film('landing', 'Over the side and up the beach', { focus: await t.page((pt) => pt.G.siege.landing(0).toArray()), frames: 8, every: 0.35, dist: 12, height: 4, angle: 1.4 });
    const run = await t.page((pt) => { const i = pt.G.siege.raiders.findIndex((r) => r.state === 'run'); return i < 0 ? null : 'raider:' + i; });
    if (run) await t.film('running', 'A raider running, side on', { focus: run, frames: 8, every: 0.08, dist: 4.5, height: 1.4, angle: 1.5 });
    const indoors = await t.page((pt) => pt.G.npcs.filter((n) => n.role !== 'soldier').map((n) => `${n.name}:${n.task}:${!!n.inside}`));
    t.note(indoors);
    const met = await t.page((pt) => pt.until(() => pt.G.siege.raiders.some((r) => r.state === 'fight'), 30));
    t.check('raiders reach the breach and fight', met >= 0, `after ${met} s`);
    await t.page((pt) => pt.step(1.2));
    await t.shot('fight', 'The fight in the breach: game camera');
    await t.film('line', 'The line fighting, from the side', { focus: await t.page((pt) => 'npc:' + pt.G.siege.soldiers()[0].name), frames: 8, every: 0.15, dist: 6, height: 2.2, angle: 1.2 });
    t.check('townspeople are indoors', indoors.filter((x) => x.endsWith('true')).length >= indoors.length - 2, indoors.join(', '));
    const len = await t.page(fight, 150);
    const r = await t.page((pt) => { const G = pt.G; return { alarm: G.siege.alarm, stats: G.siege.stats, broke: G.siege.broke, total: G.siege.total, hp: Math.round(G.hp), dead: G.dead, granary: G.granary, left: G.siege.raiders.map((q) => `${q.state}@${q.pos.x.toFixed(0)},${q.pos.z.toFixed(0)}`), soldiers: G.siege.soldiers().map((n) => `${n.name}:${n.task}:hp${Math.round(n.hp)}:nerve${Math.round(n.nerve)}`) }; });
    t.check('the raid ends', !r.alarm && !r.dead, { len: Math.round(len), ...r });
    t.check('a drilled line with a decent player wins', !r.broke && r.stats.killed >= 4, r.stats);
    await t.shot('after', 'Just after: game camera');
    const goal = await t.page((pt) => { pt.step(1); return document.getElementById('objectives').innerText; });
    t.check('the goal moves on to the tablets once the raid is over', /tablets/.test(goal) && !/Raiders left/.test(goal), goal);
    t.note(await t.page((pt) => ({ house: pt.G.house, might: pt.G.might })));
    const home = await t.page((pt) => {
      const G = pt.G;
      pt.step(12);
      pt.teleport(G.world.firePos.x + 2, G.world.firePos.z + 1, -2);
      pt.until(() => /hearth/.test(pt.prompt()), 10); // someone may be standing closer than the fire
      const said = G.dialogueNpc?.name; // a conversation someone started: end it, as a player would
      G.closeDialogue(); pt.step(0.1);
      const p = pt.interact(); pt.step(6);
      return { p, said, feasted: G.feasted };
    });
    t.check('the town can be called to the hearth', home.feasted, home);
    await t.shot('hearth', 'The town at the hearth', { focus: 'fire', dist: 9, height: 4, angle: 0.6 });
    await t.page((pt) => { pt.setPhase(0.1); pt.step(3); });
    const day = await t.page((pt) => ({ raiders: pt.G.siege.raiders.length, ships: pt.G.siege.ships.length, hidden: pt.G.villagers.filter((v) => !v.rig.root.visible).length }));
    t.check('by daylight the field is clear and people are back out', day.raiders === 0 && day.ships === 0 && day.hidden === 0, day);

    // Save and load.
    const snap = await t.page((pt) => { const G = pt.G; G.closeDialogue(); if (G.siege.city.burning()) pt.until(() => !G.siege.city.burning(), 100); G.closeDialogue(); const s = G.snapshot(); return { epoch: s.epoch, flags: s.flags, soldiers: s.npcs.filter((n) => n.role === 'soldier').length, block: G.saveBlock() }; });
    t.check('the epoch can be saved', !snap.block && snap.flags.raided && snap.soldiers === 2, snap);
  },
};
