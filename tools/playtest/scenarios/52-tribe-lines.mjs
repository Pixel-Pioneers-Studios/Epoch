export default {
  about: `The tribe's own lines (src/tribelines.ts) come up when they are true and never otherwise: the coat is only "shiny
skin" while you wear it, nobody talks of the red light before there is fire, of the herd when there is none, or of the
black wolf once it is dead. One real first talk in the coat: the words, the speaker's face and the coat agree.`,
  async run(t) {
    const r = await t.page((pt) => {
      pt.newGame(); const G = pt.G;
      const by = (name) => G.npcs.find((n) => n.name === name);
      // Everything someone might say as things stand.
      const all = (name, f = 'line') => { const n = by(name), out = new Set(); for (let i = 0; i < 120; i++) out.add(G[f](n)); return [...out].join(' | '); };
      const everyone = () => G.npcs.map((n) => all(n.name)).join(' | ');
      pt.setPhase(0.25); G.met = true; G.food = 60;
      G.done.delete('hunted1'); // newGame() skips the first hunt by marking it done
      const out = {};
      G.setDressed('coat'); out.coat = { ena: all('Ena', 'greeting'), mira: all('Mira', 'greeting'), ka: all('Ka', 'greeting'), arms: all('Ena') };
      G.setDressed('hide'); out.hide = { ena: all('Ena', 'greeting'), mira: all('Mira', 'greeting'), ka: all('Ka', 'greeting'), arms: all('Ena') };
      out.day = everyone();
      G.done.add('hunted1'); out.wolf = all('Lio');
      G.done.add('blackdead'); out.wolfDead = all('Lio');
      G.done.delete('hunted1'); G.done.delete('blackdead');
      G.food = 5; out.hungry = all('Tor');
      const role = by('Ka').role; by('Ka').role = 'hunter'; out.hungryHunter = all('Tor'); by('Ka').role = role; G.food = 60;
      const herd = G.days.herd;
      G.days.herd = [{ pos: by('Bru').pos.clone() }]; out.herd = ['Ka', 'Tor', 'Bru'].map((x) => all(x)).join(' | ');
      G.days.herd = herd;
      pt.setPhase(0.8); out.isNight = G.isNight(); out.night = everyone(); pt.setPhase(0.25);
      const was = [G.everLit, G.fireLit];
      G.everLit = true; G.fireLit = true; out.lit = ['Ena', 'Bru'].map((x) => all(x)).join(' | '); out.litGreeting = all('Ena', 'greeting');
      G.fireLit = false; out.wentOut = ['Ena', 'Bru'].map((x) => all(x)).join(' | ');
      [G.everLit, G.fireLit] = was;
      return out;
    });
    const has = (s, re) => re.test(s);
    t.check('coat: they ask about the shining skin', has(r.coat.ena, /shiny skin/) && has(r.coat.mira, /beetle shell/) && has(r.coat.ka, /no mud on feet/), r.coat);
    t.check('hide wrap: nobody mentions shining skin, Ka still asks', !has(r.hide.ena + r.hide.mira, /shiny|beetle/) && has(r.hide.ka, /no mud on feet/), r.hide);
    t.check('bare arms are only noticed in the hide wrap', has(r.hide.arms, /marks on your arms/) && !has(r.coat.arms, /marks on your arms/), [r.hide.arms, r.coat.arms]);
    t.check('an ordinary day: no red light, herd, or night talk', !has(r.day, /red light|crush|big ones go|very big tonight|teeth in the grass|wet wolf|eat it first/), r.day);
    t.check('the black wolf: only while it lives', has(r.wolf, /eat it first/) && !has(r.wolfDead, /eat it first/), [r.wolf, r.wolfDead]);
    t.check('sticks are too slow: only until someone hunts with a spear', has(r.hungry, /Sticks are too slow/) && !has(r.hungryHunter, /Sticks are too slow/), [r.hungry, r.hungryHunter]);
    t.check('the herd, while it is near', has(r.herd, /crush our bones/) && has(r.herd, /big ones go/) && has(r.herd, /like a nut/), r.herd);
    t.check('the dark, before there is fire', r.isNight && has(r.night, /wet wolf/) && has(r.night, /cannot sleep/) && has(r.night, /teeth in the grass/) && has(r.night, /very big tonight/), r.night);
    t.check('the red light, only while it burns', has(r.lit, /stop crying/) && has(r.lit, /from nothing/) && !has(r.wentOut, /red light/) && r.litGreeting === '', [r.lit, r.wentOut, r.litGreeting]);

    const talk = await t.page((pt) => {
      pt.newGame(); const G = pt.G; G.setDressed('coat'); pt.setPhase(0.25);
      const n = G.npcs.find((x) => x.name === 'Ena');
      G.seen = G.met = G.contacted = true;
      for (const o of G.npcs) { o.task = 'wander'; o.inside = null; o.rig.root.visible = true; }
      pt.step(0.5);
      pt.teleport(n.pos.x + 1.8, n.pos.z); pt.step(0.2);
      G.openNpc(n); pt.step(1.4);
      return { who: G.dialogueNpc?.name, text: document.getElementById('dlg-text').innerText };
    });
    await t.shot('ena-coat', 'Ena, first talk, you in the coat: "You wear shiny skin. Are you cold?"', { game: true });
    t.check('a real first talk opens with it', talk.who === 'Ena' && /shiny skin/.test(talk.text), talk);
  },
};
