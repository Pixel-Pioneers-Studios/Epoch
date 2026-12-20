/** A plain reading of where the game stands, for a timeline. */
const read = (pt) => {
  const G = pt.G, D = G.days, v = D.victim;
  const txt = (id) => (document.getElementById(id)?.innerText ?? '').replace(/\s+/g, ' ').trim();
  return {
    t: +pt.t.toFixed(0), day: G.day, phase: +G.phase.toFixed(2), hp: Math.round(G.hp), dead: G.dead,
    hunt: D.hunt, snatch: D.snatch, victim: v ? `${v.name}:${v.task}/${v.phase} ${v.pos.distanceTo(G.ppos).toFixed(0)}m` : null,
    wolf: G.preds[0] ? `${G.preds[0].state} ${G.preds[0].pos.distanceTo(G.ppos).toFixed(0)}m` : null,
    seen: G.seen, met: G.met, mission: txt('objectives').slice(0, 140), compass: txt('compass').slice(0, 80),
  };
};
export default {
  about: `A player who never goes near the tribe: lands, turns round and stays on the hillside, south of the ridge, for most of a
day and into the night. Expect: the game keeps nudging (a scream over the ridge, the compass, the mission line, maybe someone
coming to look for you), nothing hangs half-done (the wolf on the slope does not freeze in place forever), and night is
dangerous but readable. No stuck state: walking over later still starts the story.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(true); pt.teleport(pt.G.ppos.x, pt.G.ppos.z + 14, 0); });
    const line = [];
    line.push(await t.page(read));
    await t.shot('away', 'Turned away from the valley, just after landing (game camera)');
    for (let i = 0; i < 10; i++) line.push(await t.page((pt, src) => { pt.step(20); return eval('(' + src + ')')(pt); }, read.toString()));
    await t.shot('later', 'Three minutes on the hillside (game camera)');
    t.note(line);
    const mid = line[3];
    t.check('the slope does not freeze: the hunt has played out or moved on within 2 min', line[6].hunt !== 'out' && line[6].hunt !== 'attack', line.map((l) => `${l.t}s ${l.hunt} ${l.victim}`));
    t.check('the game still points at the tribe', /tribe|cave|approach|Mira|Ka|Tor|Ena|Bru|Lio/i.test(mid.mission + mid.compass), mid);
    // Dusk and night, still alone up here.
    const night = [];
    for (let i = 0; i < 8; i++) {
      night.push(await t.page((pt, src, i) => { const G = pt.G; if (i === 0) pt.setPhase(0.68); pt.step(i === 0 ? 1 : 12); return eval('(' + src + ')')(pt); }, read.toString(), i));
      if (night.at(-1).dead) break;
    }
    t.note(night);
    await t.shot('night', 'Night, alone on the hillside (game camera)');
    t.check('night alone is a threat you can see coming (wolves out, hurt or warned)', night.some((n) => n.hp < 100 || /stalk|charge/.test(n.wolf ?? '')) || (await t.page((pt) => pt.toasts.some((x) => /wolves|howl|eyes/i.test(x.text)))), night.map((n) => `${n.phase} hp${n.hp} ${n.wolf}`));
    // Then go over after all: the story still starts.
    const late = await t.page((pt) => {
      const G = pt.G; G.hp = 100; if (G.dead) return { dead: true };
      pt.setPhase(0.25); pt.step(1);
      G.setDressed('hide');
      const w = pt.walkTo('cave', { reach: 8, max: 120 });
      const talk = pt.until(() => G.talking(), 40);
      return { w, talk, seen: G.seen, met: G.met, dialogue: G.talking() ? document.getElementById('dialogue').innerText.slice(0, 200) : null };
    });
    t.check('walking over later still starts first contact', !late.dead && late.talk >= 0, late);
    await t.shot('late', 'Going over at last');
  },
};
