export default {
  about: `Epoch I's score: four themes, one piece. Day in camp plays the camp theme, night by the fire the night theme, a wolf on
you the hunt (which comes in on a beat of what was playing and falls away when the wolf gives up), and the time skip the years
theme, which grows busier as the years run. Nothing is audible here: this reads the sound log and the score's notes.`,
  async run(t) {
    const themes = (from) => t.page((pt, from) => pt.heard.filter((h) => h.t >= from && h.name.startsWith('theme:')).map((h) => `${h.t} ${h.name}`), from);
    const now = () => t.page((pt) => pt.t);

    // Day in camp.
    await t.page((pt) => {
      pt.newGame();
      const G = pt.G;
      G.met = G.contacted = G.seen = true; G.askT = 1e9;
      const f = G.world.firePos; pt.teleport(f.x + 6, f.z + 4); pt.setPhase(0.3);
      pt.step(4);
    });
    t.check('by day in camp, the camp theme', (await themes(0)).at(-1)?.endsWith('theme:camp'), await themes(0));

    // ~120 s of camp: the notes never repeat exactly within 40 s (12 notes in a row, same players, pitches and gaps).
    const rep = await t.page((pt) => {
      const t0 = pt.G.sound.clock;
      for (let i = 0; i < 24; i++) { pt.setPhase(0.3); pt.step(5); }
      const ns = pt.notes.filter((n) => n.theme === 'camp' && n.at >= t0);
      const sig = (i) => ns.slice(i, i + 12).map((n, k, a) => `${n.name}${n.rate}@${k ? (n.at - a[k - 1].at).toFixed(1) : ''}`).join(' ');
      const seen = new Map();
      let soonest = Infinity;
      for (let i = 0; i + 12 <= ns.length; i++) {
        const s = sig(i);
        if (seen.has(s)) soonest = Math.min(soonest, ns[i].at - seen.get(s));
        seen.set(s, ns[i].at);
      }
      return { notes: ns.length, sec: +(pt.G.sound.clock - t0).toFixed(0), soonest: soonest === Infinity ? null : +soonest.toFixed(1) };
    });
    t.check('camp plays for real over two minutes and does not repeat itself inside 40 s', rep.notes > 40 && (rep.soonest === null || rep.soonest >= 40), rep);

    // Night at the fire.
    let t0 = await now();
    const night = await t.page((pt) => {
      const G = pt.G, f = G.world.firePos;
      G.fireBuilt = G.fireLit = G.everLit = true; G.fuel = 80;
      pt.teleport(f.x + 2, f.z + 1.5); pt.setPhase(0.82); pt.step(30);
      return { dark: G.isNight(), theme: G.sound.theme };
    });
    t.check('at night by the fire, the night theme', night.theme === 'night' && (await themes(t0)).some((x) => x.endsWith('theme:night')), { night, themes: await themes(t0) });

    // The wolves: the hunt comes in on a beat line of the night theme, and goes once they leave.
    t0 = await now();
    const hunt = await t.page((pt) => {
      const G = pt.G, S = G.sound;
      G.fireLit = false; G.fuel = 0; pt.teleport(40, 60); pt.setPhase(0.71);
      pt.until(() => G.preds.some((p) => p.kind === 'wolf' && p.state !== 'off'), 20); pt.step(2);
      const w = G.preds.find((p) => p.kind === 'wolf' && p.state !== 'off');
      const r = Math.hypot(w.pos.x, w.pos.z), k = (r - 14) / r;
      pt.teleport(w.pos.x * k, w.pos.z * k);
      const before = S.theme, prev = S.streams.get(before);
      let line = null;
      const hp = G.hp;
      const t1 = pt.until(() => {
        if (S.theme !== 'hunt') { const p = S.streams.get(S.theme); line = p && { start: p.start, bar: 240 / p.f.bpm, rest: p.f.rest, w: p.w }; }
        return S.theme === 'hunt';
      }, 40);
      const h = S.streams.get('hunt');
      const off = line && !line.rest && line.w > 0.05 ? ((h.start - line.start) / (line.bar / 4)) : null;
      pt.until(() => G.hp < hp, 20);
      const peak = Math.max(...pt.notes.filter((n) => n.theme === 'hunt').map((n) => n.vol));
      return { before, had: !!prev, t1, line, huntStart: h?.start, beats: off === null ? null : +off.toFixed(3), peak };
    });
    t.check('a wolf on you brings in the hunt', hunt.t1 >= 0, hunt);
    t.check('the hunt comes in on a beat of what was playing (or out of silence)', hunt.beats === null || Math.abs(hunt.beats - Math.round(hunt.beats)) < 0.01, hunt);
    const calm = await t.page((pt) => {
      const G = pt.G, S = G.sound;
      G.hp = 100; pt.setPhase(0.2);
      const t1 = pt.until(() => S.theme !== 'hunt', 30);
      const at = S.clock; pt.step(6);
      const tail = pt.notes.filter((n) => n.theme === 'hunt' && n.at > at);
      return { t1, theme: S.theme, tailNotes: tail.length, lastVol: tail.at(-1)?.vol ?? 0, firstVol: tail[0]?.vol ?? 0, gone: !S.streams.has('hunt') };
    });
    t.check('the hunt falls away (fading, not cut) once they give up', calm.t1 >= 0 && calm.tailNotes > 0 && calm.lastVol < calm.firstVol && calm.gone, calm);

    // Sovereign on the ridge at dusk: his hint comes in over the camp, and goes with him.
    t0 = await now();
    const hint = await t.page(async (pt) => {
      const G = pt.G, S = G.sound;
      G.preds.forEach((p) => G.predOff(p));
      const preds = G.updatePredators; G.updatePredators = () => {};
      pt.until(() => !S.tense && S.theme !== 'hunt', 20);
      G.hp = 100; pt.setPhase(0.66);
      const f = G.world.firePos; pt.teleport(f.x + 6, f.z + 4);
      await G.signs1.stand();
      const t1 = pt.until(() => S.theme === 'sovereign-hint', 15);
      pt.step(8);
      const ns = pt.notes.filter((n) => n.theme === 'sovereign-hint'), players = [...new Set(ns.map((n) => n.name))];
      const standing = G.signs1.standing;
      G.signs1.go(); G.sovereignForm.quietT = 0; G.sovereignForm.quietOver = null;
      const t2 = pt.until(() => S.theme !== 'sovereign-hint', 15);
      const back = S.theme;
      G.updatePredators = preds;
      return { t1, standing, notes: ns.length, players, t2, back };
    });
    t.check('Sovereign standing at dusk brings in his hint, in his own sounds', hint.t1 >= 0 && hint.standing && hint.notes > 0 && hint.players.every((p) => ['tone', 'glass', 'sub', 'tick', 'pulse', 'hum'].includes(p)), hint);
    t.check('and when he is gone it hands back to the camp or the night', hint.t2 >= 0 && (hint.back === 'camp' || hint.back === 'night'), hint);

    // A meeting with him: his whole theme, once, then back to the land's own.
    t0 = await now();
    const full = await t.page((pt) => {
      const G = pt.G, S = G.sound;
      pt.setPhase(0.3);
      G.chase3.met++;
      const t1 = pt.until(() => S.theme === 'sovereign', 10);
      const start = S.streams.get('sovereign')?.start;
      let t2 = -1;
      for (let i = 0; i < 30 && t2 < 0; i++) { pt.setPhase(0.3); t2 = pt.until(() => S.theme !== 'sovereign', 5); }
      const end = S.clock, ns = pt.notes.filter((n) => n.theme === 'sovereign');
      return { t1, t2, back: S.theme, ran: start === undefined ? null : +(end - start).toFixed(1), notes: ns.length, last: ns.length ? +(ns.at(-1).at - start).toFixed(1) : null };
    });
    t.check('a meeting plays his whole theme once (about two minutes), then back to camp', full.t1 >= 0 && full.t2 >= 0 && full.back === 'camp' && full.ran >= 115 && full.notes > 100, full);

    // The years.
    t0 = await now();
    const years = await t.page((pt) => {
      const G = pt.G, S = G.sound;
      pt.until(() => !S.tense, 20); pt.step(1);
      G.beginTimeSkip();
      pt.until(() => G.mode === 'skip', 5);
      const c0 = S.clock;
      pt.until(() => G.mode !== 'skip', 40);
      const ns = pt.notes.filter((n) => n.theme === 'years' && n.at >= c0), span = ns.length ? ns.at(-1).at - ns[0].at : 0;
      const third = (k) => ns.filter((n) => n.at >= ns[0].at + (span * k) / 3 && n.at < ns[0].at + (span * (k + 1)) / 3).length;
      return { notes: ns.length, span: +span.toFixed(1), early: third(0), mid: third(1), late: third(2), players: [...new Set(ns.map((n) => n.name))] };
    });
    t.check('the time skip plays the years theme', (await themes(t0)).some((x) => x.endsWith('theme:years')), await themes(t0));
    t.check('and it builds: the last years are busier than the first', years.late > years.early * 2 && years.players.length >= 5, years);
    t.note({ themes: await themes(0) });
  },
};
