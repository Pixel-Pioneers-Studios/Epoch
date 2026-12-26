/** Automatic quality (src/quality.ts) on a machine with room to spare, and its rules on made-up frame times. */
const stat = (a) => { const s = [...a].sort((x, y) => x - y); return { med: s[s.length >> 1], p95: s[Math.floor(s.length * 0.95)], mean: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) }; };
export default {
  about: `Automatic quality is the default. Expect: playtests never feed it, so every picture is drawn at full quality; in Epoch I with
no CPU throttle, ten seconds of real frames fed to it as the game's loop does leave it at full quality; on made-up frame times it
steps down after about 4 s of slow frames, back up only after a minute with room to spare, and once a step up has to be taken back it
never steps up again; with it turned off the player's own choices are drawn exactly.`,
  async run(t) {
    await t.page((pt) => { pt.newGame(false); pt.step(3); });
    const look = (pt) => ({ auto: pt.settings.autoQuality, level: pt.quality.level, log: pt.quality.log.length,
      px: pt.G.renderer.getPixelRatio(), shadows: pt.G.sun.castShadow, map: pt.G.sun.shadow.mapSize.x, full: pt.G.post.full, scale: pt.G.post.scale });
    const before = await t.page(look);
    t.check('On by default, and in a playtest never fed: full quality (shadows 2048, effects on, full sharpness)', before.auto === true && before.level === 0 && before.log === 0 && before.shadows && before.map === 2048 && before.full && before.scale === 1, before);
    await t.shot('full', 'Epoch I as every playtest draws it: full quality');

    // Ten seconds of real frames, unthrottled, fed to it.
    const r = await t.page((pt) => { pt.bench(30); return pt.bench(600, true); });
    const after = await t.page(look);
    t.note({ unthrottled: stat(r.total), step: stat(r.step), draw: stat(r.draw) });
    t.check('Unthrottled, 600 real frames fed to it leave it at full quality', after.level === 0 && after.shadows && after.full, { ...after, ...stat(r.total) });
    await t.page((pt) => { pt.G.post.scale = 1; }); // what Post.pace may have trimmed under the other lane's load

    // The menu: a row of its own, and a quality chosen by hand turns it off.
    const seg = (label) => [...document.querySelectorAll('.set-row')].find((r) => r.querySelector('span').firstChild.textContent === label)?.querySelector('.seg');
    const menu = await t.page((pt, src) => {
      const seg = eval(src);
      pt.G.onPauseRequest();
      document.getElementById('pause-settings').click();
      const on = (l) => [...(seg(l)?.querySelectorAll('button.on') ?? [])].map((b) => b.textContent).join();
      const out = { row: !!seg('Automatic quality'), first: on('Automatic quality') };
      [...seg('Shadows').querySelectorAll('button')].find((b) => b.textContent === 'Low').click();
      out.afterShadows = { shown: on('Automatic quality'), auto: pt.settings.autoQuality, shadows: pt.settings.shadows, map: pt.G.sun.shadow.mapSize.x };
      return out;
    }, seg.toString());
    await t.grab('menu', 'Settings: Automatic quality, turned off by choosing Shadows by hand');
    const restored = await t.page((pt, src) => {
      const seg = eval(src), on = (l) => [...seg(l).querySelectorAll('button.on')].map((b) => b.textContent).join();
      [...seg('Shadows').querySelectorAll('button')].find((b) => b.textContent === 'High').click();
      [...seg('Automatic quality').querySelectorAll('button')].find((b) => b.textContent === 'On').click();
      const out = { shown: on('Automatic quality'), auto: pt.settings.autoQuality, shadows: pt.settings.shadows, saved: JSON.parse(localStorage.getItem('epoch.settings')).autoQuality };
      return out;
    }, seg.toString());
    t.check('The settings have an Automatic quality row, On by default', menu.row && menu.first === 'On', menu);
    t.check('Choosing Shadows by hand turns it off, and the row shows Off', menu.afterShadows.shown === 'Off' && menu.afterShadows.auto === false && menu.afterShadows.shadows === 'low' && menu.afterShadows.map === 1024, menu.afterShadows);
    t.check('Turned back on, it stays on and is saved', restored.shown === 'On' && restored.auto === true && restored.saved === true && restored.shadows === 'high', restored);

    // Its rules, on a fresh one fed made-up frame times.
    const rules = await t.page((pt) => {
      const q = new pt.quality.constructor(), s = { ...pt.settings, resolution: 2, shadows: 'high', effects: 'high', autoQuality: true };
      const feed = (ms, sec, sharp = true) => { for (let i = 0; i < (sec * 1000) / ms; i++) q.feed(ms, s, sharp); return q.level; };
      const out = {};
      out.ladder1 = q.ladder(s, 1).map((l) => `${l.resolution}/${l.shadows}/${l.effects}`);
      out.ladder2 = q.ladder(s, 2).length;
      out.slow2s = feed(25, 2.1);
      out.slow4s = feed(25, 2);
      out.notYet = feed(9, 50);
      out.minute = feed(9, 12);
      out.upThenDown = feed(25, 6.1); // the first window still holds easy frames
      out.settled = q.settled;
      out.never = feed(9, 300);
      out.down = feed(30, 60);
      out.floor = q.level;
      out.depth = q.ladder(s).length;
      out.notSharp = (() => { const q2 = new pt.quality.constructor(); for (let i = 0; i < 200; i++) q2.feed(25, s, true); for (let i = 0; i < 9000; i++) q2.feed(9, s, false); return q2.level; })();
      out.offLook = (() => { const q3 = new pt.quality.constructor(); q3.level = 3; return q3.look({ ...s, autoQuality: false }); })();
      out.hitches = (() => { const q4 = new pt.quality.constructor(); for (let i = 0; i < 400; i++) q4.feed(i % 20 ? 10 : 400, s, true); return q4.level; })();
      return out;
    });
    t.note(rules);
    t.check('One slow 2 s window is not enough', rules.slow2s === 0, rules);
    t.check('Two in a row step down one level', rules.slow4s === 1, rules);
    t.check('At 1x it gives up shadows (to low), effects, then shadows, then pixels below 1', rules.ladder1.join(' ') === '1/low/high 1/low/low 1/off/low 0.75/off/low', rules.ladder1);
    t.check('At 2x it gives up pixels first (2 to 1.5 to 1, then the rest)', rules.ladder2 === 6, rules.ladder2);
    t.check('Fifty easy seconds are not yet enough to step back up; a minute is', rules.notYet === 1 && rules.minute === 0, rules);
    t.check('A step up taken back within 30 s settles it: no more steps up', rules.upThenDown === 1 && rules.settled && rules.never === 1, rules);
    t.check('Slow for long, it goes all the way down and stays at the bottom', rules.floor === rules.depth, rules);
    t.check('It never steps up while Post.pace is still trimming sharpness', rules.notSharp === 1, rules);
    t.check('Turned off, the player\'s choices are drawn exactly, whatever level it was at', rules.offLook.resolution === 1 && rules.offLook.shadows === 'high' && rules.offLook.effects === 'high', rules.offLook);
    t.check('Hitches past 120 ms (a load, a hidden tab) are not counted', rules.hitches === 0, rules);
  },
};
