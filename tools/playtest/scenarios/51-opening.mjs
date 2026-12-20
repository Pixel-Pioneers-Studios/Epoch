/** The opening cutscene, filmed close: the leap out of the gate and setting the pack down. */
export default {
  about: `The opening: the gate opens, you leap out onto the slope, straighten, take the pack off your back and set it on
the grass at your side, look out to the valley, and control starts. Expect: the pack ON YOUR BACK until you take it off
(not floating, not inside you), hands at the straps, the pack hanging from the right hand, set down beside the right foot
while crouching, then lying on the grass; the camera never in the hill; the prompt to open the pack once you have control.`,
  async run(t) {
    await t.page((pt) => {
      localStorage.setItem('epoch.introSeen', '1');
      document.getElementById('title')?.classList.add('hidden');
      pt.G.start();
    });
    for (const [at, n, label, angle] of [[2.0, 'back', 'Just landed, from behind: the pack on the back', Math.PI], [3.1, 'straps', 'Hands to the straps, from the back three-quarter', 2.3],
      [4.3, 'hand', 'The pack hanging from the right hand, from the side', -1.4], [5.0, 'down', 'Crouched, setting it down, from the side', -1.4]]) {
      await t.page((pt, at) => { const G = pt.G; while (G.arrival && G.arrival.t < at) pt.step(0.1); }, at);
      await t.shot(n, label, { focus: 'player', dist: 2.6, height: 1.3, angle, aim: 1.0, fov: 50 });
    }
    const end = await t.page((pt) => {
      const G = pt.G;
      for (let i = 0; i < 10 && G.arrival; i++) pt.step(0.5);
      pt.step(0.5);
      const p = G.pack;
      return { landed: !G.arrival, pack: p ? [+p.pos.x.toFixed(2), +p.pos.y.toFixed(2), +p.pos.z.toFixed(2)] : null,
        ground: p ? +pt.ground(p.pos.x, p.pos.z).toFixed(2) : null, dist: p ? +Math.hypot(p.pos.x - G.ppos.x, p.pos.z - G.ppos.z).toFixed(2) : null,
        prompt: pt.prompt() };
    });
    t.note(end);
    t.check('the cutscene ends with you in control', end.landed, end);
    t.check('the pack lies on the grass within a step of you', end.pack && Math.abs(end.pack[1] - end.ground) < 0.05 && end.dist < 1.2, end);
    t.check('standing by it, you are offered the pack', /pack/i.test(end.prompt ?? ''), end.prompt);
    await t.shot('control', 'First frame in control, pack at your feet (game camera)');
    await t.shot('pack', 'You and the pack, from the side', { focus: 'player', dist: 3, height: 1.2, angle: 1.4, aim: 0.6, fov: 50 });
  },
};
