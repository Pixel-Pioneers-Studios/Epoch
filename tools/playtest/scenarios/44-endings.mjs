/**
 * The end of each epoch, acted out (src/finale.ts). One path per page, so one town: 44-endings-a and 44-endings2..4(-a) are the rest.
 */
export const ending = (epoch, query, paths = ['wanderer', 'ascendant']) => ({
  about: `The end of Epoch ${['', 'I', 'II', 'III', 'IV', 'V'][epoch]}, on both paths: before the summary, the people act out its epilogue
while its lines come up over them, and they hold it behind the summary.
Expect, Wanderer: ${[, 'the tribe picks up spears and meat and walks off north in a file while you stand by the fire',
    'farmers reap, carry sheaves to the granary, someone squats at its door marking a tablet; you stand among them',
    'scribes squat writing in front of the house of tablets, others carry tablets in; you squat writing with them',
    'everyone in the breach, soldiers with spears in front, looking out over the water at the ships',
    'a line for water at the fountain house, everyone with a jar and you among them; a physician washes their hands beside it'][epoch]}.
Ascendant: ${[, 'a teller speaks by the fire to the tribe sitting round it, then they all kneel to you',
    'a priest speaks to rows of kneeling people in front of you, farmers lay sheaves at his feet, then he goes to the granary door',
    'at the foot of the temple: rows kneel to you, scribes write at your sides, a priest speaks to them',
    'a carver works at the temple wall, someone kneels to you asking, soldiers stand off at the edge',
    'rows of the sick kneel in front of the stone ward and you, a priest speaks to them, a physician washes their hands off at the side'][epoch]}.
Nobody stands about idle, nobody walks through a wall or the fire, and the camera sees the people doing it.`,
  query,
  async run(t) {
    for (const path of paths) {
      const r = await t.page((pt, e, p) => {
        if (e === 1) {
          pt.newGame();
          const G = pt.G;
          G.met = G.contacted = G.seen = G.everLit = G.fireLit = G.fireBuilt = true;
          ['firekeeper', 'hunter', 'hunter', 'hideworker', 'builder'].forEach((r, i) => { if (G.npcs[i]) { G.npcs[i].role = r; G.npcs[i].knowsFire = true; } });
          G.divergence = p === 'ascendant' ? 100 : 0;
        } else pt.resume(e, p);
        const G = pt.G;
        // Epoch III's ending is about writing: two scribes, so there is a house of tablets (or a temple) to stage it at.
        if (e === 3) G.npcs.filter((n) => n.role === 'none' || n.role === 'hunter').slice(0, 2).forEach((n) => { n.role = 'scribe'; });
        // Epoch V's is about clean water and nursing: a physician, and the cistern covered.
        if (e === 5) { G.npcs.find((n) => n.role === 'none' || n.role === 'farmer').role = 'physician'; Object.assign(G.city5, { ward: 1, led: 4, found: 1, shut: 1, cistern: 1, vote: 1, war: 1, broken: 1 }); }
        G.foes?.clear?.();
        pt.setPhase(0.3);
        G.beginTimeSkip();
        pt.until(() => G.mode === 'skip', 5);
        const t0 = performance.now();
        G.finishSkip();
        const ms = Math.round(performance.now() - t0);
        pt.step(0.2);
        return { ms, mode: G.mode, finale: !!G.finale, lines: G.finale?.lines.length, npcs: G.npcs.length, villagers: G.villagers.length,
          summaryUp: !document.getElementById('summary').classList.contains('hidden') };
      }, epoch, path);
      t.check(`${path}: the ending plays before the summary`, r.mode === 'end' && r.finale && !r.summaryUp, r);
      for (const [at, name] of [[3.5, 'a'], [8, 'b'], [12.5, 'c']]) {
        const s = await t.page((pt, until) => {
          const G = pt.G; pt.until(() => G.finale.t >= until, 20);
          const busy = G.npcs.filter((n) => n.task === 'errand').length;
          return { t: +G.finale.t.toFixed(1), line: document.getElementById('ts-line').innerText, busy, of: G.npcs.length,
            poses: G.npcs.map((n) => `${n.name}:${n.role}:${n.errand ? (n.errand.kneel ? 'kneel' : n.errand.squat ? 'squat' : n.errand.act ?? 'stand') : n.task}@${n.pos.distanceTo(n.errand?.to ?? n.pos).toFixed(1)}`) };
        }, at);
        t.note(s);
        await t.shot(`${path}-${name}`, `${path}, ${s.t}s: ${s.line}`);
      }
      const end = await t.page((pt) => { const G = pt.G; pt.until(() => G.finale.shown, 10); pt.step(2); return { shown: G.finale.shown, summaryUp: !document.getElementById('summary').classList.contains('hidden'), busy: G.npcs.filter((n) => n.task === 'errand').length }; });
      t.check(`${path}: the summary comes up over the scene, which holds`, end.shown && end.summaryUp && end.busy > 0, end);
      await t.shot(`${path}-summary`, `${path}: the summary over the scene`);
      await t.page(() => document.getElementById('summary').classList.add('hidden'));
      await t.shot(`${path}-held`, `${path}: the scene held behind the summary`);
    }
  },
});
export default ending(1, '', ['wanderer']);
