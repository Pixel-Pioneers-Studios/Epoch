/** What is on screen and in the ears during the first minute, read from the page. */
const hud = () => {
  // Fades run on real time, and a minute of game time passes here in an instant: judge where they end, not their first frame.
  getComputedStyle(document.body).opacity;
  for (const a of document.getAnimations()) if (a instanceof CSSTransition) a.finish();
  const vis = (id) => { const e = document.getElementById(id); return !!e && +getComputedStyle(e).opacity > 0.05 && e.offsetParent !== null; };
  const txt = (id) => (document.getElementById(id)?.innerText ?? '').replace(/\s+/g, ' ').trim();
  return { objectives: vis('objectives') ? txt('objectives') : '', help: vis('help') ? txt('help') : '', stats: txt('stats') || txt('bars') };
};
export default {
  about: `The arrival, as a first-time player gets it after the intro: the gate tears open on the hillside, throws you onto the
grass, closes, and you are in control. Expect: a composed first frame (the valley and the way to the tribe in view, nothing
popping in), the gate heard, a thump as you land, wind and birds around you. In the first minute: one clear thing to do,
not a wall of text; the HUD should not be a cockpit.`,
  async run(t) {
    await t.page((pt) => {
      localStorage.setItem('epoch.introSeen', '1');
      document.getElementById('title')?.classList.add('hidden');
      window.__heard = [];
      const S = pt.G.sound, play = S.play.bind(S);
      S.play = (name, o) => { window.__heard.push([+pt.t.toFixed(2), name]); return play(name, o); };
      window.__under = [];
      const G = pt.G, frame = G.frame.bind(G);
      G.frame = (...a) => { const r = frame(...a); if (G.arrival) { const c = G.camera.position, gr = pt.ground(c.x, c.z); if (c.y < gr + 0.1) window.__under.push(+(gr - c.y).toFixed(2)); } return r; };
      pt.G.start();
    });
    await t.grab('frame0', 'The very first frame after New Game (game camera, as drawn)');
    await t.film('gate', 'The gate sequence from the game camera, 0.8 s apart: open, thrown out, close, control', { game: true, frames: 8, every: 0.8 });
    await t.page((pt) => pt.step(0.6));
    const under = await t.page(() => ({ frames: window.__under.length, deepest: Math.max(0, ...window.__under) }));
    t.check('the camera stays above the ground through the gate sequence', under.frames === 0, `${under.frames} frames with the camera inside the hill, up to ${under.deepest} m deep`);
    await t.shot('control', 'First frame in control');
    const ui0 = await t.page(hud);
    t.note({ firstHud: ui0 });
    // Stand still for a minute, as a player reading the screen might, and see what arrives.
    const minute = await t.page((pt) => {
      const out = []; const G = pt.G;
      for (let i = 0; i < 6; i++) { pt.step(10); out.push({ t: +pt.t.toFixed(0), toasts: pt.toasts.length, hunt: G.days.hunt }); }
      return { out, toasts: pt.toasts.map((x) => `${x.t}s ${x.text.length}ch: ${x.text.slice(0, 80)}`), heard: window.__heard, phase: G.phase };
    });
    t.note(minute);
    const words = await t.page((pt) => pt.toasts.filter((x) => x.t < 66).reduce((n, x) => n + x.text.split(/\s+/).length, 0));
    t.check('the first minute is not a wall of text (under ~120 words of toasts)', words < 120, `${words} words in toasts in the first minute`);
    const heard = minute.heard.map((h) => h[1]);
    t.check('the gate is heard, then a landing thump', heard.includes('gate') && heard.includes('land'), heard.slice(0, 20));
    t.check('ambient birds or wind in the first minute', heard.some((h) => /chirp|caw|bird|wind/.test(h)), [...new Set(heard)]);
    // If the minute ends inside a scene (the wolf's victim being carried off, someone talking to you), the HUD is down: wait it out.
    await t.page((pt, hudSrc) => { const h = eval(hudSrc); for (let i = 0; i < 20 && !h().objectives; i++) pt.step(1); }, `(${hud})`);
    const ui = await t.page(hud);
    t.check('one clear objective on screen', /approach|tribe|cave/i.test(ui.objectives), ui.objectives.slice(0, 200));
    await t.shot('minute', 'A minute in, standing at the landing (game camera)');
    // Controls: jump, crouch, and the camera never inside the hill while you walk the slope down to the camp.
    const ctl = await t.page((pt) => {
      const G = pt.G, y0 = G.ppos.y; let top = y0;
      G.input.pressed.add(' '); G.input.down.add(' ');
      for (let i = 0; i < 40; i++) { pt.step(1 / 60); top = Math.max(top, G.ppos.y); if (i === 2) G.input.down.delete(' '); }
      pt.step(1);
      pt.press('q'); pt.step(0.6); const crouch = !!G.crouching; pt.press('q'); pt.step(0.6);
      let under = 0, worst = 0;
      const inp = G.input; inp.down.add('w'); inp.down.add('shift');
      for (let i = 0; i < 600; i++) {
        const c = pt.where('cave'); G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z);
        pt.step(1 / 60);
        const cp = G.camera.position, gr = pt.ground(cp.x, cp.z);
        if (cp.y < gr + 0.15) { under++; worst = Math.max(worst, gr - cp.y); }
      }
      inp.down.delete('w'); inp.down.delete('shift');
      return { jump: +(top - y0).toFixed(2), crouch, under, worst: +worst.toFixed(2) };
    });
    t.check('Space jumps (rises > 0.3 m)', ctl.jump > 0.3, ctl);
    t.check('Q crouches', ctl.crouch, ctl);
    t.check('running down to the camp, the camera never dips into the ground', ctl.under === 0, ctl);
  },
};
