/** The first wolf as a lesson: someone who has never played, standing still, then doing what the hints say. */
export default {
  about: `The black wolf on the slope, the first fight of the game (Days.lesson). Expect: someone who stands there and does
nothing for 20 s is bitten but not badly hurt; each hint stays up long enough to read (no flipping every second) and
names its key; its first springs come with a longer crouch and a longer breath between; after its first four it fights
like any wolf; a grey wolf at night is not gentle at all.`,
  async run(t) {
    const fight = (obey) => t.page((pt, obey) => {
      pt.newGame(true); pt.tutorial(true); const G = pt.G; G.hp = 100; G.dead = false;
      const at = pt.until(() => G.days.hunt === 'attack', 60);
      const p = G.preds.find((o) => G.days.lone(o));
      // Down the slope, about where you would be by the time you got there.
      const v = G.days.victim.pos;
      pt.teleport(v.x + 5, v.z + 2, Math.atan2(-5, -2)); G.yaw = G.pface;
      const out = { at, hp: [], spans: [], keys: [], springs: [], gentle: [], acted: 0 };
      // Hints are counted from the first one about the fight: the walk hint giving way to it as the wolf arrives is right.
      let cur = null, since = 0, wasWind = false, frames = 0, fought = false, crouched = 0;
      for (let i = 0; i < 60 * 20; i++) {
        pt.step(1 / 60); frames++;
        const s = G.tutor.step;
        fought ||= ['strike', 'dodge', 'heavy', 'guard'].includes(s);
        if (fought && s !== cur) {
          if (cur) out.spans.push([cur, +((frames - since) / 60).toFixed(2)]);
          cur = s; since = frames;
          if (s) out.keys.push(document.querySelector('#tutor kbd')?.innerText ?? '');
        }
        // Someone who reads it and does it, a beat late.
        if (obey && s && frames - since === 40) {
          if (s === 'dodge') { pt.press(' '); out.acted++; }
          if (s === 'strike' || s === 'heavy') { G.yaw = G.pface = Math.atan2(p.pos.x - G.ppos.x, p.pos.z - G.ppos.z); G.attackQueued = true; out.acted++; }
        }
        // And, once shown, does it again when it crouches the next time.
        crouched = p.wind > 0 ? crouched + 1 : 0;
        if (obey && crouched === 30 && G.tutor.knows('dodge')) pt.press(' ');
        const w = p.wind > 0;
        if (w && !wasWind) { out.springs.push(+(frames / 60).toFixed(2)); out.gentle.push(G.days.lesson(p)); }
        wasWind = w;
        if (i % 60 === 0) out.hp.push(Math.round(G.hp));
        if (G.days.hunt !== 'attack') break;
      }
      if (cur) out.spans.push([cur, +((frames - since) / 60).toFixed(2), 'last']);
      out.end = Math.round(G.hp); out.dead = G.dead; out.hunt = G.days.hunt;
      return out;
    }, obey);

    const still = await fight(false);
    t.check('the slope attack starts', still.at >= 0, still);
    t.check('the wolf comes for you while you stand there', still.springs.length >= 2 && still.end < 100, still);
    t.check('standing still for 20 s leaves you hurt, not badly hurt', still.end > 50 && !still.dead, still);
    const short = still.spans.filter(([s, d, last]) => !last && d < 1.5);
    t.check('no hint is gone again within 1.5 s', short.length === 0, { short, spans: still.spans });
    t.check('every hint names its key or button', still.keys.length > 0 && still.keys.every((k) => k.trim().length > 0), still.keys);
    const gaps = still.springs.slice(1).map((s, i) => s - still.springs[i]);
    t.check('its first springs have a breath between them', gaps.slice(0, 2).every((g) => g > 3), { springs: still.springs, gaps });

    const doing = await fight(true);
    t.check('doing what the hints say, you act on them', doing.acted >= 2, doing);
    t.check('and come out of it better than standing still', doing.end >= still.end || doing.hunt !== 'attack', { doing: doing.end, still: still.end });
    await t.shot('lesson', 'The first wolf, a hint on screen');

    // After the lesson, and any other wolf: as before.
    const after = await t.page((pt) => {
      const G = pt.G, p = G.preds.find((o) => G.days.lone(o)) ?? G.preds[0];
      const lesson = G.days.lesson(p); // the fight above sprang at you more than four times, or is over
      G.days.skip();
      const grey = G.preds.find((o) => !o.black && o !== p) ?? G.preds[1];
      return { lesson, grey: grey ? G.days.lesson(grey) : null, wind: grey ? G.windFor(grey) : null };
    });
    t.check('later wolves are not gentle, and crouch as before (0.6 s)', after.grey === false && after.wind === 0.6, after);
  },
};
