export default {
  about: `What Sovereign does follows the route (sovereign.ts, sovereigntalk.ts). On No technology he never spoils or hunts: he
comes at night, alone with you, standing behind you, to ask about the people, once in each of Epochs I to III (Epoch I only
after the ridge). The night after the first seen use he comes once more only to talk, and says it is the last time; only
after that do the sabotage and the chase start. Neutral: he comes after a seen use, the higher Divergence the fewer days
between. God: the same day, every day, with no new use needed, and he passes up no kill. Caught, the town forgets only a
skill put in through the link, never one taught by hand.`,
  query: 'epoch=3',
  async run(t) {
    /* ------------------------------------------------ No technology: never a chase, a talk instead */
    const none = await t.page((pt) => {
      const G = pt.G, C = G.chase3;
      G.arrival = null; G.askT = 1e9; G.hp = 1e6;
      G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
      G.foes.update = () => {};
      for (let i = 0; i < 5 && G.talking(); i++) { pt.say('escape'); pt.step(0.5); }
      G.divergence = 0;
      const nav = G.world.nav;
      const people = () => [...G.npcs.filter((n) => !n.inside && n.rig.root.visible), ...G.villagers.filter((v) => v.rig.root.visible && v.rig.root.parent)];
      const c = G.huts[0]?.pos ?? G.world.firePos;
      let spot = null;
      for (let r = 30; r < 120 && !spot; r += 5) for (let a = 0; a < 6.28 && !spot; a += 0.3) {
        const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
        if (nav.open(x, z) && !people().some((p) => Math.hypot(p.pos.x - x, p.pos.z - z) < 40)) spot = [x, z];
      }
      window.__spot = spot;
      const due = [];
      for (let d = 2; d <= 8; d++) { G.day = d; pt.setPhase(0.8); due.push(C.due()); }
      return { spot, route: G.route, due, next: G.sovereign.nextComing('none', 0, 3, -1, 1), owed: G.sovTalk.owed() };
    });
    t.note(none);
    t.check('No technology: no night of the chase is ever due, and a talk is owed', none.route === 'none' && none.due.every((d) => !d) && none.next === -1 && none.owed === 'talk' && !!none.spot, none);

    const talk = await t.page(async (pt) => {
      const G = pt.G, [x, z] = window.__spot;
      await G.sovereignForm.place(x, 0, z); G.sovereignForm.remove(); // fetch his models first (the page's timers are game time)
      G.day = 2; pt.setPhase(0.8); pt.teleport(x, z, 0.4); pt.step(1);
      const early = { on: G.sovTalk.on, why: G.sovTalk.blocked() };
      pt.step(22);
      for (let i = 0; i < 20 && !(G.sovTalk.on && G.modal); i++) await Promise.resolve(); // his models are loaded: placing him is a microtask
      const at = G.sovereignForm.rig?.root.position;
      const toHim = at ? Math.atan2(at.x - G.ppos.x, at.z - G.ppos.z) : 0;
      const off = Math.abs(((toHim - G.pface + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      return { early, on: G.sovTalk.on, modal: G.modal, title: document.getElementById('dlg-title').textContent, text: document.getElementById('dlg-text').textContent,
        dist: at ? +Math.hypot(at.x - G.ppos.x, at.z - G.ppos.z).toFixed(1) : null, behind: +off.toFixed(2), chase: G.chase3.on };
    });
    t.note(talk);
    t.check('he waits for the dark to settle, then stands about 5 m behind you and the talk opens', talk.early.on === null && talk.early.why === 'light' && talk.on === 'talk' && talk.modal && talk.dist > 3 && talk.dist < 7 && talk.behind > 2 && !talk.chase, talk);
    t.check('in Epoch III he asks about the town arguing over the clay and firing the kiln', talk.title === 'The still man' && /argue all day/.test(talk.text), talk);
    await t.shot('talk', 'No technology, Epoch III: the still man comes to talk', { game: true });

    const after = await t.page((pt) => {
      const G = pt.G;
      pt.say(1);
      const reply = document.getElementById('dlg-text').textContent;
      pt.say(1);
      const r = { reply, talked: [...G.sovereign.rec.talked], modal: G.modal, form: !!G.sovereignForm.rig };
      G.day = 3; pt.setPhase(0.8); pt.step(30);
      return { ...r, again: G.sovTalk.on, owed: G.sovTalk.owed() };
    });
    t.note(after);
    t.check('he answers what you said; on leaving he is gone and the talk is had for this epoch', /noise is part of the work/.test(after.reply) && after.talked.includes(3) && !after.modal && !after.form && after.again === null && after.owed === null, after);

    /* ------------------------------------------------ the first seen use: one night only to talk, then the chase */
    const mark = await t.page(async (pt) => {
      const G = pt.G, C = G.chase3, [x, z] = window.__spot;
      G.divergence = 50;
      G.sovereign.seen(3, 3);
      G.day = 3; pt.setPhase(0.8);
      const sameDay = { owed: G.sovTalk.owed(), due: C.due() };
      G.day = 4; pt.setPhase(0.8); pt.teleport(x, z, 0.4); pt.step(1);
      const owed = G.sovTalk.owed(), dueBefore = C.due();
      pt.step(22);
      for (let i = 0; i < 20 && !(G.sovTalk.on && G.modal); i++) await Promise.resolve(); // his models are loaded: placing him is a microtask
      const text = document.getElementById('dlg-text').textContent, on = G.sovTalk.on;
      pt.say(2);
      const reply = document.getElementById('dlg-text').textContent;
      pt.say(1);
      pt.step(40);
      return { sameDay, owed, dueBefore, on, text, reply, marked: G.sovereign.rec.marked, chase: C.on, dueAfter: C.due(), next: C.due() || G.sovereign.nextComing(G.route, G.divergence, 3, C.lastNight(), 2) };
    });
    t.note(mark);
    t.check('the night after the first seen use he comes only to talk, and says it is the last time', mark.sameDay.owed === null && mark.owed === 'mark' && !mark.dueBefore && mark.on === 'mark' && /last time I come only for that/.test(mark.text) && /you chose for them/.test(mark.reply) && mark.marked, mark);
    t.check('no chase follows that same night; the next comes after it', !mark.chase && !mark.dueAfter && mark.next === 6, mark);

    /* ------------------------------------------------ Neutral by Divergence, God */
    const cad = await t.page((pt) => {
      const G = pt.G, S = G.sovereign;
      S.seen(3, 4);
      const neutral = [20, 50, 90].map((v) => S.nextComing('neutral', v, 3, 5, 2));
      const god = S.nextComing('god', 100, 3, 5, 1);
      S.answer();
      return { neutral, god, neutralAnswered: S.nextComing('neutral', 50, 3, 5, 2), godAnswered: S.nextComing('god', 100, 3, 5, 1), none: S.nextComing('none', 0, 3, 5, 2) };
    });
    t.note(cad);
    t.check('Neutral: the higher Divergence, the fewer days between (3, 2, 1); none once answered', cad.neutral.join() === '8,7,6' && cad.neutralAnswered === -1 && cad.none === -1, cad);
    t.check('God: as soon as the next night, and no new use needed', cad.god === 6 && cad.godAnswered === 6, cad);

    /* ------------------------------------------------ God passes up no kill; caught, only the linked skill goes */
    const god = await t.page(async (pt) => {
      const G = pt.G, C = G.chase3, [x, z] = window.__spot;
      G.divergence = 100;
      G.met = true; G.wrote = true; G.smelted = true;
      const free = G.npcs.filter((n) => n.role === 'none');
      const smith = free[0], scribe = free[1];
      G.learn(smith, 'smelt'); G.done.add(`linked:3:${smith.name}:smelt`); // through the link
      G.learn(scribe, 'write'); // by hand, and the latest
      G.done.delete('sov3-spared');
      G.day = 7; pt.setPhase(0.8); pt.teleport(x, z); pt.step(0.5);
      G.hp = 1;
      C.start();
      if (C.stage && !G.sovereignForm.at) await G.sovereignForm.place(C.pos.x, C.pos.y, C.pos.z, C.face);
      C.stage = 'hunt'; C.best = Infinity;
      const took = pt.until(() => G.dead, 25);
      return { god: G.god, took, dead: G.dead, spared: G.done.has('sov3-spared'), forgot: G.forgot?.n.name ?? null, skill: G.forgot?.skill ?? null, smith: smith.name, scribeRole: scribe.role };
    });
    t.note(god);
    t.check('God: the blow that kills you comes down, no sparing', god.god && god.dead && !god.spared, god);
    t.check('caught: the skill put in through the link is forgotten, the later one taught by hand is kept', god.forgot === god.smith && god.skill === 'smelt' && god.scribeRole === 'scribe', god);
  },
};
