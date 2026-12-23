/** Everything about the city that a save has to bring back, read from the game and from what is standing in the world. */
const read = (pt) => {
  const G = pt.G, c = G.siege.city, shown = [];
  G.scene.traverse((o) => { if (o.name && /well|archive/i.test(o.name) && o.visible) shown.push(o.name); });
  return {
    might: Math.round(G.might), house: G.house, fired: G.fired, well: G.well, refugees: G.refugees, letters: G.letters, command: G.command, lineLost: G.lineLost,
    raided: G.raided, archive: G.archive, trust: Math.round(G.trust), envy: Math.round(G.envy), block: G.saveBlock(),
    npcs: G.npcs.map((n) => `${n.name}/${n.role}/${n.drilled ?? '-'}`), burning: c.burning(), shown: [...new Set(shown)].sort(),
    goals: document.getElementById('objectives').innerText,
  };
};

/** Where everything stands, to the centimetre. From the world itself, not from the record a save keeps of it. */
const town = (pt) => {
  const G = pt.G, w = G.world, n = (v) => +v.toFixed(2), at = (p) => p && [n(p.x), n(p.z)];
  const c = G.siege?.city, stakes = (im) => im && { n: im.count, sum: n(im.instanceMatrix.array.reduce((a, v) => a + v, 0)) };
  const solid = G.outdoor.children.filter((o) => o.visible && (o.isGroup || o.isMesh) && G.world.statics.entries.has(o) && !G.fields.some((f) => f.rig.root === o)); // fields have a list of their own
  return {
    huts: G.huts.map((h) => [...at(h.pos), h.obj.visible]),
    // Every building in the batcher (houses, granaries, furnaces, racks, carts, pots, the monument): place, turn and size.
    buildings: solid.map((o) => [n(o.position.x), n(o.position.z), n(o.rotation.y), n(o.scale.x)].join()).sort(),
    fields: G.fields.map((f) => [...at(f.pos), f.sown]),
    hearths: G.extraFires.map((f) => at(f.root.position)),
    carts: G.carts.map((o) => at(o.position)),
    pots: G.pots, villagers: G.villagers.length,
    store: at(G.store?.pos), kiln: at(G.kiln?.pos), monument: at(G.monument?.pos),
    palisade: stakes(G.palisade?.shafts), wall: stakes(G.cityWall?.meshes[0]), roads: stakes(G.roads?.mesh),
    tablets: c?.site && [...at(c.site.pos), n(c.site.yaw), c.site.scale], well: c && at(c.wellPos),
    breach: at(G.siege?.breach), bloomery: at(G.siege?.site),
    ground: [w.colliders, w.soft].map((l) => l.map((o) => `${n(o.x)},${n(o.z)},${n(o.r)}`).sort()),
  };
};
/** What two towns disagree on, briefly. */
const differ = (a, b) => Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
  .map((k) => {
    if (!Array.isArray(a[k])) return `${k}: ${JSON.stringify(a[k])?.slice(0, 120)} -> ${JSON.stringify(b[k])?.slice(0, 120)}`;
    const [p, q] = [a[k], b[k]].map((l) => l.flat().map(String));
    return `${k}: gone ${p.filter((v) => !q.includes(v)).slice(0, 5).join(' ')}; new ${q.filter((v) => !p.includes(v)).slice(0, 5).join(' ')}`;
  });

/** Really reload the page: back at the title, with nothing left of the game that was. */
async function refresh(t, also = '') {
  await t.page((pt, also) => { window.__old = true; location.href = location.pathname + '?playtest' + also; }, also);
  await t.back();
}
/** Reload, and load `snap` (or, without one, the quicksave) as the menu would. */
async function reload(t, snap) {
  await refresh(t);
  await t.page((pt, snap) => {
    document.getElementById('title')?.classList.add('hidden');
    pt.G.loadSnapshot(snap ?? JSON.parse(localStorage.getItem('epoch.slot.quick')));
    pt.step(0.5);
  }, snap ?? null);
}

/** Save, reload, load, and compare. Leaves a picture from the same spot on either side. */
async function roundTrip(t, name, label) {
  await t.page((pt) => { pt.G.closeDialogue(); pt.setPhase(0.3); pt.step(1.5); });
  const before = await t.page(town);
  const err = await t.page((pt) => { pt.G.closeDialogue(); return pt.G.saveTo('quick'); });
  t.check(`${label}: it saves`, err === null, String(err));
  const view = { focus: 'fire', dist: 62, height: 48, angle: 0.8 };
  await t.shot(`${name}-before`, `${label}: before the reload`, view);
  await reload(t);
  await t.page((pt) => pt.step(1.5));
  const after = await t.page(town), diff = differ(before, after);
  t.check(`${label}: everything stands where it did`, !diff.length && before.fields.length > 0 && before.buildings.length > 0,
    diff.length ? diff : `${before.huts.length} huts, ${before.buildings.length} buildings, ${before.fields.length} fields`);
  await t.shot(`${name}-after`, `${label}: after the reload`, view);
}

/** Live through the years for real (the timelapse, frame by frame) and walk back in. */
const liveOn = (pt) => {
  const G = pt.G, from = G.epoch;
  G.closeDialogue();
  G.beginTimeSkip();
  const skip = pt.until(() => G.mode === 'skip', 5), end = pt.until(() => G.mode === 'end', 60);
  return { from, skip, end };
};
/** Where a spot in a pass is (the same sums as noise.ts: passWind, passPoint, PASS). */
const OUT = -150, IN = -150 + 255 * (540 / 336), L = 110, MID = 55;
const wind = (s) => 7 * Math.sin(s * 0.055) + 4 * Math.sin(s * 0.13 + 1);
const at = (way, s) => [wind(s), (way === 'out' ? OUT : IN) - s];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** On to the next land, on foot: into the crack, past the bend (where the next land, built as you walk, takes over) and out. */
async function walkOn(t) {
  const on = await t.page(liveOn);
  await t.page((pt, p) => { window.__old = pt.G; window.landState = ''; pt.G.nextEpoch(); pt.step(1.2); pt.teleport(p[0], p[1], Math.PI); pt.step(0.5); }, at('out', 8));
  for (const s of [20, 32, 44]) await t.page((pt, p) => { pt.walkTo([p[0], 0, p[1]], { reach: 1.2, max: 20 }); }, at('out', s));
  const t0 = Date.now();
  while ((await t.page(() => window.landState)) !== 'built') {
    if (Date.now() - t0 > 60000) throw new Error('the next land was not built');
    await sleep(100);
  }
  await t.page((pt, p) => { pt.walkTo([p[0], 0, p[1]], { reach: 1.2, max: 20 }); }, at('out', MID + 3));
  while (!(await t.page((pt) => window.landState === 'switched' && pt.G !== window.__old))) {
    if (Date.now() - t0 > 60000) throw new Error('no new land took over at the bend');
    await sleep(100);
  }
  for (const s of [80, L + 12]) await t.page((pt, p) => { pt.walkTo([p[0], 0, p[1]], { reach: 1.2, max: 30 }); }, at('in', s));
  on.now = await t.page((pt, from) => {
    pt.step(1);
    const G = pt.G, f = G.world.firePos;
    G.foes.clear(); pt.teleport(f.x + 4, f.z + 4, 0);
    return G.epoch === from + 1 ? 1 : -1;
  }, on.from);
  return on;
}

/** You, well out of a raider's way: on the far side of the town from the ships. Beside the house of tablets, some towns had the
 * man with the torch run right into you, and he fought you for ever, because the raid here keeps you from dying. */
const aside = (pt) => {
  const G = pt.G, s = G.siege, h = s.city.site.pos, f = G.world.firePos, sea = s.ships[0].obj.position;
  const a = Math.atan2(f.x - sea.x, f.z - sea.z);
  pt.teleport(f.x + Math.sin(a) * 40, f.z + Math.cos(a) * 40, Math.atan2(h.x - f.x, h.z - f.z));
};

export default {
  about: `Two things the other Epoch IV scenarios take for granted. First a raid that nobody stops: one of the raiders with a
torch has to find his own way through the gap to the house of tablets and set it alight. Then a real save, a real page
reload and a real load: the raked-out house, the well, the two refugees, the letters and the command all have to be there,
and the town has to stand exactly where it stood. 19-reload2 does the same for a town grown by live timelapses.`,
  query: 'epoch=4',
  async run(t) {
    await t.page((pt) => {
      const G = pt.G, s = G.siege, f = G.world.firePos;
      G.met = G.contacted = G.seen = G.armed = G.bloomBuilt = G.bloomed = true; G.granary = 16; G.askT = 1e9; G.trust = 70;
      G.hp = 100; pt.setPhase(0.75); pt.step(0.5);
      s.begin();
    });
    await t.page(aside);
    // Nobody in his way, and you out of reach.
    const seen = await t.page((pt) => { const G = pt.G, s = G.siege; const at = pt.until(() => { G.hp = 100; return s.raiders.some((r) => r.arson && r.state === 'loot'); }, 90); const i = s.raiders.findIndex((r) => r.arson); const xz = (v) => `${v.x | 0},${v.z | 0}`; return { at, i, alarm: s.alarm, you: xz(G.ppos), front: xz(s.city.site.front), foe: i < 0 ? null : s.raiders[i].foe === 'you' ? 'you' : s.raiders[i].foe?.name ?? null, state: s.raiders.filter((r) => r.torch).map((r) => `${r.state}@${r.pos.x | 0},${r.pos.z | 0}`) }; });
    t.check('the raider with the torch finds the house of tablets on his own', seen.at >= 0, seen);
    if (seen.at >= 0) await t.film('torch', 'The torch going under the eaves', { focus: 'raider:' + seen.i, frames: 8, every: 0.3, dist: 6, height: 2.5, angle: 2.4 });
    const lit = await t.page((pt) => pt.until(() => { pt.G.hp = 100; return pt.G.house === 1; }, 6));
    t.check('he sets it alight', lit >= 0, lit);
    // Back to the house for the picture; a raider must not kill you between two looks.
    await t.page((pt) => {
      const G = pt.G, h = G.siege.city.site.pos, e = G.siege.city.site.front;
      pt.until(() => { G.hp = 100; return false; }, 3);
      pt.teleport(e.x + (e.x - h.x) * 1.6 + 3, e.z + (e.z - h.z) * 1.6 + 3, Math.atan2(h.x - e.x, h.z - e.z));
      pt.until(() => { G.hp = 100; return false; }, 1);
    });
    await t.shot('burning', 'The house alight in the raid: game camera');
    await t.page(aside);
    const over = await t.page((pt) => { const G = pt.G; const a = pt.until(() => { G.hp = 100; return !G.siege.alarm && !G.siege.city.burning(); }, 240); return { a, house: G.house, broke: G.siege.broke, toasts: pt.toasts.slice(-8).map((x) => x.text) }; });
    t.check('the raid and the fire both end', over.a >= 0 && over.house >= 2, over);

    // A town with all of it, saved to a slot.
    await t.page((pt) => {
      const G = pt.G, c = G.siege.city;
      G.closeDialogue(); G.siege.clearField();
      G.house = 4; G.well = 3; G.refugees = 2; G.letters = 2; G.command = 1; G.might = 55;
      c.admitted();
      const free = G.npcs.filter((n) => n.role === 'none');
      free.slice(0, 2).forEach((n) => { n.role = 'soldier'; n.drilled = 'hand'; });
      G.siege.restore(); G.refreshHeld();
      pt.setPhase(0.2); pt.teleport(G.world.firePos.x + 4, G.world.firePos.z + 4, 0); pt.step(1); G.closeDialogue();
    });
    const { before, err } = await t.page((pt, src) => { const before = eval('(' + src + ')')(pt); return { before, err: pt.G.saveTo('quick') }; }, read.toString());
    t.check('it saves', err === null, { err, block: before.block });
    await t.shot('before', 'Before the reload: game camera');
    const stood = await t.page(town);
    await reload(t);
    const after = await t.page((pt, src) => eval('(' + src + ')')(pt), read.toString());
    const diff = Object.keys(before).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k])).map((k) => `${k}: ${JSON.stringify(before[k])} -> ${JSON.stringify(after[k])}`);
    t.check('after a real reload it is the same town', !diff.length, diff.length ? diff : after);
    await t.page((pt) => pt.step(2));
    await t.shot('after', 'After the reload: game camera');
    const moved = differ(stood, await t.page(town));
    t.check('and it stands where it did: houses, fields, the well, the house of tablets', !moved.length, moved.length ? moved : `${stood.buildings.length} buildings, ${stood.fields.length} fields`);
  },
};

/** 19-reload2: by itself, so that Chrome starts with nothing left over from the raid. */
export const live = {
  about: `A town grown by live timelapses, in Epochs II, III and IV: saved, really reloaded and loaded, it has to stand exactly where
it stood. Then the start of the epoch after a death, and a save from before layouts were kept.`,
  query: 'epoch=4',
  async run(t) {
    // The same for a town nobody faked: Epoch I played with people of these trades, then every timelapse lived through.
    // A new story starts in the first land, as the title's New Game makes sure (main.ts, begin); the page would otherwise
    // come back in the land of the last save, the coast, which has no way on.
    await refresh(t, '&place=valley');
    await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      // Not the trades a faked run has: no hide-worker, so a load that faked Epoch I would put up racks this town never had.
      ['firekeeper', 'hunter', 'hunter', 'builder'].forEach((r, i) => { G.npcs[i].role = r; G.npcs[i].knowsFire = true; });
      G.met = G.contacted = G.seen = G.fireBuilt = G.fireLit = G.everLit = G.feasted = true; G.askT = 1e9; G.food = 80;
      const p = G.hutPlot(); G.placeHut(p[0], p[1]);
    });
    const trades = [null, null, ['farmer', 'farmer', 'baker', 'potter', 'builder'], ['farmer', 'scribe', 'smith', 'wheelwright', 'builder', 'baker']];
    for (const epoch of [2, 3, 4]) {
      const on = await walkOn(t);
      t.check(`Epoch ${epoch}: reached through a live timelapse`, on.skip >= 0 && on.end >= 0 && on.now >= 0, on);
      // Some of it built since the epoch began, by the people in it.
      await t.page((pt, roles) => {
        const G = pt.G;
        G.met = G.contacted = G.seen = true; G.askT = 1e9; G.hp = 100;
        roles?.forEach((r, i) => { if (G.npcs[i]) G.npcs[i].role = r; });
        for (let i = 0; i < 4; i++) { const sp = G.fieldSpot(G.epoch < 4); if (sp) G.sowField(G.addField(sp.x, sp.z)); }
        if (G.epoch === 2) { G.addQuern(); G.addPot(); }
        if (G.epoch === 3) G.addCart();
        pt.step(1.5);
      }, trades[epoch] ?? null);
      await roundTrip(t, `live${epoch}`, `Epoch ${epoch}, grown live`);
      if (epoch === 3) await roundTrip(t, 'twice', 'Epoch 3, loaded a second time');
    }

    // Dying sends you back to the checkpoint from the start of the epoch: the same town, without the fields dug since.
    const lived = await t.page(town);
    const quick = await t.page(() => { sessionStorage.setItem('epoch.retry', 'continue'); return localStorage.getItem('epoch.slot.quick'); });
    await refresh(t);
    await t.page((pt) => { pt.setPhase(0.3); pt.step(2); });
    const again = await t.page(town);
    const same = (o) => { const { fields, ground, ...rest } = o; void ground; return { ...rest, fields: fields.slice(0, lived.fields.length - 4).map((f) => f.slice(0, 2)) }; };
    const off = differ(same(lived), same(again));
    t.check('after a death, the start of the epoch is in the same town', !off.length && again.fields.length === lived.fields.length - 4, off.length ? off : `${lived.fields.length} -> ${again.fields.length} fields`);

    // A save from before layouts were kept: the town is laid out afresh, but it loads, with as many fields as it had.
    const old = await t.page((pt, quick) => {
      const s = JSON.parse(quick);
      delete s.base.layout;
      s.fields = s.fields.slice(0, 5);
      return s;
    }, quick);
    await reload(t, old);
    const o = await t.page((pt) => {
      const G = pt.G, rigs = G.fields.map((f) => f.rig.root), soil = G.world.soft.filter((c) => c.r === 1.7).length;
      return { mode: G.mode, epoch: G.epoch, fields: G.fields.length, drawn: rigs.every((r) => r.parent === G.outdoor), soil, logged: G.layout.reduce((n, b) => n + (b.k === 'field') - (b.k === 'fallow'), 0) };
    });
    t.check('a save from before layouts were kept still loads, and leaves no ghost fields', o.mode === 'play' && o.epoch === 4 && o.fields === 5 && o.drawn && o.soil === o.logged, o);
    await roundTrip(t, 'old', 'An old save, saved again');
  },
};
