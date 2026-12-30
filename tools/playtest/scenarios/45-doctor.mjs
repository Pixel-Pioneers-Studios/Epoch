/** Saves that could softlock, the save doctor that mends them, the C craft menu, and sprinting with no stamina. */
const opts = () => [...document.querySelectorAll('#dlg-opts button')].map((b) => ({ text: b.innerText.replace(/\s+/g, ' ').trim(), off: b.disabled }));
const click = (re) => { const b = [...document.querySelectorAll('#dlg-opts button')].find((x) => re.test(x.innerText) && !x.disabled); b?.click(); return !!b; };

export default {
  query: 'epoch=3',
  about: `Epoch III with everyone already holding a job and no scribe (the save that trapped a player). Expect: you can
still teach someone to keep records (they leave their old job), busy people can be asked to stop; if the town is ever
truly stuck, a figure of light appears a few steps beside you (warm, glowing, not a 2879 thing), you face it, it says
what is wrong in plain words and mends it, then fades. C opens a craft menu where you pick what to make. No stamina bar;
you can sprint as long as you like.`,
  async run(t) {
    // Everyone working, nobody writing.
    const town = await t.page((pt) => {
      const G = pt.G;
      pt.setPhase(0.3); pt.step(1); G.hp = 1e6; G.foes.clear?.();
      G.met = G.contacted = G.wrote = true; G.askT = 1e9; G.trust = 100; G.inv.clay = 3; G.inv.stylus = 1; G.inv.stick = 4; G.inv.flint = 2;
      const jobs = ['farmer', 'baker', 'potter', 'builder', 'hideworker', 'firekeeper', 'smith', 'wheelwright', 'farmer', 'farmer'];
      G.npcs.forEach((n, i) => { n.role = jobs[i % jobs.length]; });
      // A stranger may already be walking over from before `met` was set: send them back, or they talk mid-test.
      G.npcs.forEach((n) => { if (n.task === 'approach') { n.task = 'wander'; n.ask = null; n.target = null; n.wait = 2; } });
      pt.step(0.5);
      return { roles: G.npcs.map((n) => n.role), goal: G.goalNow() };
    });
    t.note(town);
    t.check('the goal is to make a scribe', town.goal === 'scribe', town.goal);

    const lesson = await t.page((pt, o) => {
      const G = pt.G, n = G.npcs.find((x) => x.role === 'potter');
      n.task = 'wander';
      G.openNpc(n);
      const list = (0, eval)(o)();
      return { name: n.name, list };
    }, `(${opts})`);
    t.note(lesson.list);
    const rec = lesson.list.filter((o) => /keeping records/i.test(o.text));
    t.check('a worker with a job can still be taught to keep records', rec.length && rec.some((o) => !o.off), rec);
    t.check('it says they leave their old job', rec.some((o) => /stops being a Potter/i.test(o.text)), rec);
    t.check('a worker can be asked to set down their job', lesson.list.some((o) => /set down their work/i.test(o.text)), lesson.list);

    const taught = await t.page((pt, c) => {
      const G = pt.G, ok = (0, eval)(c)(/wrist link/i);
      pt.step(0.5); G.closeDialogue(); pt.step(0.5);
      return { ok, scribes: G.npcs.filter((n) => n.role === 'scribe').map((n) => n.name), potters: G.npcs.filter((n) => n.role === 'potter').length, goal: G.goalNow() };
    }, `(${click})`);
    t.check('the potter becomes the scribe', taught.ok && taught.scribes.length === 1 && taught.potters === 0, taught);

    // Truly stuck: nobody may leave their job. The doctor should come.
    const stuck = await t.page((pt) => {
      const G = pt.G;
      G.npcs.forEach((n) => { if (n.role === 'scribe') n.role = 'potter'; });
      G.recorded = false;
      G.__spare = G.spare; G.spare = () => false;
      const n0 = pt.toasts.length;
      // Villagers walk up and start talking; the presence waits until you are free. Wave them off.
      for (let i = 0; i < 20 && !G.doctor.want; i++) { if (G.talking()) G.closeDialogue(); pt.step(1); }
      return { want: G.doctor.want, said: pt.toasts.slice(n0).map((x) => x.text), ills: G.doctor.diagnose().map((a) => a.id) };
    });
    t.check('a stuck town brings the presence', stuck.want && stuck.ills.includes('stuck'), stuck);
    const at = await t.page((pt) => { const G = pt.G; G.closeDialogue(); pt.step(2.5); const p = G.doctor.pos; return [p.x, p.y, p.z]; });
    await t.shot('presence-eye', 'The presence beside you, game camera');
    await t.shot('presence-near', 'The presence, three-quarter view', { focus: at, dist: 4, height: 1.5, angle: 0.9, aim: 1.1 });
    await t.shot('presence-far', 'The presence from across the town', { focus: at, dist: 16, height: 4, angle: 2.2, aim: 2 });
    const face = await t.page((pt, o) => {
      const G = pt.G, p = G.doctor.pos;
      if (G.talking()) G.closeDialogue();
      // Walk up from a side with room to stand: a spot picked blind can be inside a hut, and being pushed out of its wall
      // can leave you past arm's reach of the presence, with the hut door the nearest thing.
      let spot = null;
      for (let i = 0; i < 16 && !spot; i++) {
        const a = (i / 16) * Math.PI * 2, q = p.clone().set(p.x + Math.sin(a) * 1.8, 0, p.z + Math.cos(a) * 1.8), x = q.x, z = q.z;
        G.world.resolve(q, 0.45);
        if (Math.hypot(q.x - x, q.z - z) < 0.05) spot = [x, z, a + Math.PI];
      }
      spot ??= [p.x - 1.8, p.z - 1.8, Math.atan2(1.8, 1.8)];
      pt.teleport(...spot); pt.step(0.5);
      const it = G.findInteraction();
      const D = G.doctor, why = { want: D.want, fig: !!D.fig, fade: +D.fade.toFixed(2), interior: !!G.interior, d: +p.distanceTo(G.ppos).toFixed(2), ills: D.diagnose().map((a) => a.id), talking: G.talking() };
      it?.action(); pt.step(0.3);
      return { why, label: it?.label, text: document.getElementById('dlg-text')?.innerText, list: (0, eval)(o)(), at: [p.x, p.y, p.z] };
    }, `(${opts})`);
    t.note(face);
    t.check('walking up to it offers "Face the presence"', /presence/i.test(face.label ?? ''), face.label);
    t.check('it says what is wrong in plain words', /nobody is free to become a Scribe/i.test(face.text ?? ''), face.text);
    await t.shot('presence-talk', 'Talking to the presence, game camera');
    const mended = await t.page((pt, c) => {
      const G = pt.G;
      (0, eval)(c)(/mend/i); pt.step(0.3);
      const text = document.getElementById('dlg-text')?.innerText;
      G.spare = G.__spare;
      (0, eval)(c)(/leave/i); pt.step(4);
      return { text, scribe: G.has('scribe'), want: G.doctor.want, gone: !G.doctor.fig };
    }, `(${click})`);
    t.check('it mends it: someone is a scribe again', mended.scribe, mended);
    t.check('then it fades away', !mended.want && mended.gone, mended);

    // Bad numbers in what you carry.
    const nums = await t.page((pt) => {
      const G = pt.G;
      G.inv.stick = NaN; G.inv.flint = -3;
      pt.step(8);
      const want = G.doctor.want;
      for (const a of G.doctor.diagnose()) a.mend();
      return { want, stick: G.inv.stick, flint: G.inv.flint };
    });
    t.check('garbled inventory brings it, and it counts true again', nums.want && nums.stick === 0 && nums.flint === 0, nums);
    await t.page((pt) => { pt.G.doctor.want = false; pt.step(4); });

    // A healthy game never sees it.
    const calm = await t.page((pt) => { pt.step(20); return { want: pt.G.doctor.want, ills: pt.G.doctor.diagnose().map((a) => a.sign) }; });
    t.check('with nothing wrong it does not come', !calm.want && !calm.ills.length, calm);

    // C: pick what to make.
    const craft = await t.page((pt, o, c) => {
      const G = pt.G;
      G.inv.stick = 3; G.inv.flint = 1; G.inv.stylus = 0; G.inv.digstick = 0; G.inv.spear = 0;
      const before = G.talking() ? document.getElementById('dlg-title')?.innerText : null;
      pt.press('c'); pt.step(0.2);
      const title = document.getElementById('dlg-title')?.innerText, list = (0, eval)(o)();
      (0, eval)(c)(/stylus/i); pt.step(1.2);
      const after = { stylus: G.inv.stylus, spear: G.inv.spear, stick: G.inv.stick, open: G.talking() };
      pt.press('c'); pt.step(0.2);
      return { before, title, list, after, closed: !G.talking() };
    }, `(${opts})`, `(${click})`);
    t.note(craft);
    t.check('nobody walked up and started talking before the craft menu', !craft.before, craft.before);
    t.check('C opens a craft menu listing what can be made', craft.title === 'Craft' && craft.list.length >= 4, craft.list);
    t.check('picking the stylus makes a stylus, not a spear', craft.after.stylus === 1 && craft.after.spear === 0 && craft.after.stick === 2, craft.after);
    t.check('the menu stays open for more, and C closes it', craft.after.open && craft.closed, craft);

    // Sprint as long as you like.
    const run = await t.page((pt) => {
      const G = pt.G, at = G.ppos.clone();
      pt.teleport(G.world.firePos.x + 20, G.world.firePos.z + 20, 0.4);
      G.input.down.add('w'); G.input.down.add('shift'); pt.step(15);
      const running = G.running;
      G.input.down.delete('w'); G.input.down.delete('shift'); pt.step(1);
      return { running, bar: !!document.getElementById('stamina'), moved: +G.ppos.distanceTo(at).toFixed(1) };
    });
    t.check('still sprinting after 15 s, and no stamina bar', run.running && !run.bar, run);
  },
};
