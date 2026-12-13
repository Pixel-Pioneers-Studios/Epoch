const meet = (pt, wear) => {
  pt.newGame(); pt.G.setDressed(wear);
  const G = pt.G; pt.setPhase(0.3);
  G.input.down.add('w');
  pt.until(() => { const c = pt.where('cave'); G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z); return G.seen; }, 90);
  G.input.down.delete('w');
  return pt.until(() => G.talking(), 60);
};
/** Where the speaker's face and the words are on the screen, 0..1 from the top left. */
const frame = (pt) => {
  const G = pt.G, n = G.dialogueNpc, h = n.rig.helm.getWorldPosition(G.ppos.clone());
  G.camera.updateMatrixWorld();
  const far = h.distanceTo(G.camera.position), p = h.project(G.camera), box = document.getElementById('dialogue').getBoundingClientRect();
  return { x: +((p.x + 1) / 2).toFixed(2), y: +((1 - p.y) / 2).toFixed(2), words: +(document.getElementById('dlg-title').getBoundingClientRect().top / innerHeight).toFixed(2), box: +(box.top / innerHeight).toFixed(2), far: +far.toFixed(2) };
};
const good = (f) => f.x > 0.2 && f.x < 0.8 && f.y > 0.08 && f.y < f.words - 0.12 && f.far < 4;

export default {
  about: `Talking to people. Expect: the camera moves in over your shoulder onto the face of whoever is speaking, with the words in a
strip along the bottom that never covers either of you, and nothing else on the screen. They move their hands and head as
they speak. Crouching to show your empty hands is something you see yourself do; if the words say they kneel, they kneel.
Afterwards the camera eases back behind you, looking at them.`,
  async run(t) {
    const took = await t.page(meet, 'hide');
    t.check('someone comes over and speaks', took >= 0, took);
    await t.film('in', 'The camera moving in as they speak, 0.15 s apart', { game: true, frames: 8, every: 0.15 });
    await t.page((pt) => pt.step(0.6));
    const f = await t.page(frame);
    t.check('their face is in the clear above the words', good(f), f);
    await t.shot('first', 'The first words');
    const shown = await t.page(() => ['objectives', 'clock', 'help', 'compass', 'toasts', 'feed', 'inventory'].filter((id) => +getComputedStyle(document.getElementById(id)).opacity > 0.05));
    t.check('nothing else is on the screen', shown.length === 0, shown);
    await t.page((pt) => { pt.say(1); pt.step(1.1); });
    await t.shot('hands', 'You crouch and show your empty hands');
    const low = await t.page((pt) => pt.G.openAmt);
    t.check('you really hold your hands out', low > 0.8, low);
    await t.page((pt) => { pt.step(3); pt.say(1); pt.step(0.5); });
    await t.film('speaking', 'Them speaking, 0.3 s apart', { game: true, frames: 8, every: 0.3 });
    await t.page((pt) => { pt.say('escape'); });
    await t.film('out', 'Back out to play, 0.1 s apart', { game: true, frames: 8, every: 0.1 });
    // The coat, and the light: down on their knees, with the camera following the face.
    await t.page((pt) => { const G = pt.G, n = G.npcs.find((x) => x.rig.root.visible && !x.inside); pt.step(1); G.setDressed('coat'); G.contacted = false; pt.teleport(n.pos.x + 1.8, n.pos.z + 1.2); pt.step(0.1); G.openNpc(n); pt.step(1.4); });
    await t.shot('coat', 'In the coat: afraid of you');
    const bow = await t.page((pt) => { pt.say(2); pt.step(2.2); return { kneel: pt.G.dialogueNpc.kneel }; });
    t.check('told they throw themselves down, they do', bow.kneel > 0.9, bow);
    t.check('and the camera keeps their face', good(await t.page(frame)), await t.page(frame));
    await t.shot('kneel', 'They throw themselves down');
    // Everybody in camp, wherever they happen to stand, including at night.
    const all = await t.page((pt, src) => {
      const frame = eval(src), G = pt.G, out = [];
      pt.say('escape'); pt.step(1);
      for (const ph of [0.35, 0.6]) for (const n of G.npcs) {
        if (n.inside || !n.rig.root.visible) continue;
        pt.setPhase(ph);
        const a = out.length * 1.7;
        pt.teleport(n.pos.x + Math.cos(a) * 1.8, n.pos.z + Math.sin(a) * 1.8); pt.step(0.1);
        n.inside = false; G.openNpc(n); pt.step(1.5);
        out.push({ who: n.name, ...frame(pt) });
        pt.say('escape'); pt.step(0.8);
      }
      return out;
    }, frame.toString());
    t.check('everyone in camp is framed', all.length > 4 && all.every(good), all.filter((f) => !good(f)).concat({ n: all.length }));
  },
};
