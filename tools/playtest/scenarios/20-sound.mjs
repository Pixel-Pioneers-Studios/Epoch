export default {
  about: `Epoch I can be heard: footsteps in time with the legs, the fire catching and the tribe gasping at it, howls at
nightfall, growls before a wolf attacks, drums while it hunts you and silence once it stops. Nothing is audible here; this
checks what the game would have played, when, and that each sound is a sane recording (no clicks, no clipping, no silence).`,
  async run(t) {
    const heard = (from, names) => t.page((pt, from, names) => pt.heard.filter((h) => h.t >= from && names.includes(h.name)).length, from, names);
    const now = () => t.page((pt) => pt.t);

    const takes = await t.page((pt) => {
      const out = [];
      for (const [name, all] of pt.G.sound.bufs) all.forEach((b, k) => {
        const x = b.getChannelData(0);
        let peak = 0, sum = 0, dc = 0, bad = 0, jump = 0;
        for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (!(a <= 1)) bad++; peak = Math.max(peak, a); sum += a * a; dc += x[i]; if (i) jump = Math.max(jump, Math.abs(x[i] - x[i - 1])); }
        out.push({ name, k, sec: +b.duration.toFixed(2), peak, rms: Math.sqrt(sum / x.length), dc: dc / x.length, bad, seam: Math.abs(x[0] - x[x.length - 1]), jump, end: Math.abs(x[x.length - 1]) });
      });
      return out;
    });
    const loops = ['rain', 'wind', 'water', 'fire', 'crickets', 'drone', 'cicadas', 'murmur'];
    t.check('every sound is made and can be heard', takes.length > 100 && takes.every((s) => s.bad === 0 && s.peak > 0.2 && s.rms > 0.004), takes.filter((s) => s.bad || s.peak <= 0.2 || s.rms <= 0.004));
    t.check('no sound is lopsided or cut off', takes.every((s) => Math.abs(s.dc) < 0.01 && (loops.includes(s.name) || s.end < 0.002)), takes.filter((s) => Math.abs(s.dc) >= 0.01 || (!loops.includes(s.name) && s.end >= 0.002)));
    t.check('the loops join up', takes.filter((s) => loops.includes(s.name)).every((s) => s.seam <= s.jump), takes.filter((s) => loops.includes(s.name)));

    await t.page((pt) => pt.newGame());
    t.check('the gate is heard', await heard(0, ['gate']) === 1);
    const thumps = await t.page((pt) => pt.heard.filter((h) => h.name === 'land').map((h) => h.vol));
    t.check('you land with a thump, and the pack goes down with a softer one', thumps.length === 2 && thumps[1] < thumps[0], thumps);

    // Feet: one step for every half stride the legs make, on the right ground.
    for (const run of [false, true]) {
      const r = await t.page((pt, run) => {
        const G = pt.G, inp = G.input;
        pt.teleport(20, 60, 0.5); pt.step(1);
        inp.down.add('w'); if (run) inp.down.add('shift');
        pt.step(0.5);
        const t0 = pt.t, w0 = G.pwalk;
        pt.step(3);
        const steps = pt.heard.filter((h) => h.t >= t0 && /^step/.test(h.name) && h.vol > 0.3);
        inp.down.delete('w'); inp.down.delete('shift');
        return { steps: steps.length, legs: (G.pwalk - w0) / Math.PI, on: [...new Set(steps.map((s) => s.name))] };
      }, run);
      t.check(`${run ? 'running' : 'walking'} steps keep time with the legs`, Math.abs(r.steps - r.legs) <= 1.1, r);
    }
    let t0 = await now();
    await t.page((pt) => pt.step(3));
    t.check('standing still is quiet underfoot', await t.page((pt, t0) => !pt.heard.some((h) => h.t > t0 + 0.1 && /^step/.test(h.name) && h.vol > 0.3), t0));

    // The first fire.
    t0 = await now();
    await t.page((pt) => {
      const G = pt.G;
      G.met = G.contacted = G.seen = true; G.fireBuilt = true; G.inv.flint = 2;
      G.askT = 1e9;
      G.npcs.forEach((n, i) => { n.task = 'wander'; n.pos.set(Math.cos(i) * 5, 0, 2 + Math.sin(i) * 5); });
      pt.teleport(G.world.firePos.x + 1.5, G.world.firePos.z, -Math.PI / 2);
      pt.setPhase(0.4); pt.step(0.3);
      G.closeDialogue();
      pt.hold('e', 2.8); pt.step(1);
    });
    const fire = { lit: await t.page((pt) => pt.G.fireLit), flint: await heard(t0, ['flint']), ignite: await heard(t0, ['ignite']), gasp: await heard(t0, ['gasp']) };
    t.check('flint strikes, then the fire catches, and people gasp', fire.lit && fire.flint >= 3 && fire.ignite === 1 && fire.gasp >= 3, fire);

    // Night, and the wolves.
    t0 = await now();
    await t.page((pt) => { const G = pt.G; G.fireLit = false; G.fuel = 0; pt.teleport(40, 60); pt.setPhase(0.71); pt.step(8); });
    t.check('the pack howls as it comes out', await heard(t0, ['howl']) >= 3, await heard(t0, ['howl']));
    t0 = await now();
    const hunt = await t.page((pt) => {
      const G = pt.G, w = G.preds.find((p) => p.kind === 'wolf' && p.state !== 'off');
      const r = Math.hypot(w.pos.x, w.pos.z), k = (r - 14) / r; // 14 m nearer the camp than it is: open ground
      pt.teleport(w.pos.x * k, w.pos.z * k);
      G.sound.beasts = new WeakMap(); // it may have growled a moment ago
      const hp = G.hp, bit = pt.until(() => G.hp < hp, 40);
      return { bit, tense: G.sound.tense, wolves: G.preds.map((p) => `${p.kind} ${p.state} ${p.pos.distanceTo(G.ppos).toFixed(0)} m`), at: G.ppos.toArray().map(Math.round) };
    });
    const order = await t.page((pt, t0) => ['growl', 'snarl', 'bite', 'hurt'].map((n) => pt.heard.find((h) => h.t >= t0 && h.name === n)?.t ?? null), t0);
    t.check('a growl, then a snarl, then the bite', order.every((x) => x !== null) && order[0] < order[1] && order[1] < order[2], { order, hunt });
    t.check('the drums are going while they hunt you', hunt.tense, hunt);
    const calm = await t.page((pt) => { const G = pt.G; G.hp = 100; pt.setPhase(0.2); return pt.until(() => !G.sound.tense, 25); });
    t.check('and stop once they leave', calm >= 0, calm);

    const rate = await t.page((pt) => ({ sounds: pt.heard.length, sec: Math.round(pt.t), most: Object.entries(pt.heard.reduce((o, h) => ({ ...o, [h.name]: (o[h.name] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 12) }));
    t.note(rate);
  },
};
