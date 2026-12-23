/**
 * Where you rest to let the years pass, behind the camp: the cave only in the valley, which has the hill for it. The later lands
 * have a house of their own age (Place.shelter): a round house in the hills, a whitewashed brick hall between the rivers, a stone
 * house on the coast. Nothing of the valley's cave, its hill or its echo follows you.
 */
export const shelter = (query, id, name) => ({
  query,
  about: `The ${name} in ${id}, behind the camp to the north, where the elders sleep and where you rest to let the years pass.
Expect: ${name === 'cave' ? 'a cave mouth in a rocky hill' : `a ${name} standing on the ground, of its time, with a doorway facing the fire; NO rocky hill and NO cave mouth anywhere behind the camp`};
nothing floating or sunk to the windows, no other building overlapping it. Inside: a room of the same kind (${name === 'cave' ? 'rock walls' : 'built walls, a hearth, furs to rest on, paintings on the wall'}), lit by its fire.
The prompts and the goals call it "${name}", never anything else.`,
  async run(t) {
    await t.page((pt, q) => {
      if (!q) pt.newGame();
      pt.G.met = pt.G.contacted = pt.G.seen = true; pt.G.askT = 1e9; // or somebody may come over to greet you at the door, and you stand there talking
      pt.setPhase(0.32); pt.step(1); pt.G.hp = 1e6; pt.G.foes.clear?.();
    }, query);
    const c = await t.page(() => { const p = window.playtest.G.world.cavePos; return [p.x, p.y, p.z]; });
    await t.shot('front', `The ${name} from in front, by the fire`, { focus: [c[0], c[1] + 2, c[2] - 2], dist: 18, height: 4, angle: 0, aim: 1.5, fov: 55 });
    await t.shot('side', `The ${name} from the side`, { focus: [c[0], c[1] + 2, c[2] - 3], dist: 22, height: 7, angle: 1.1, aim: 1.5, fov: 55 });
    await t.shot('above', 'The camp from above', { focus: 'camp', dist: 45, height: 30, angle: 0.3, aim: 0, fov: 55 });
    const door = await t.page((pt) => {
      const G = pt.G, p = G.world.cavePos;
      for (const n of G.npcs) if (Math.hypot(n.pos.x - p.x, n.pos.z - p.z) < 9) n.pos.set(p.x + 12, n.pos.y, p.z + 14); // out of the way of the prompt
      pt.teleport(p.x, p.z + 6, Math.PI); pt.step(0.5);
      pt.walkTo([p.x, 0, p.z + 2.6], { reach: 0.6, max: 10 });
      pt.step(0.5);
      return { at: [+G.ppos.x.toFixed(1), +G.ppos.z.toFixed(1)], prompt: pt.prompt() };
    });
    t.note(door);
    t.check(`by the door, the prompt says to enter the ${name}`, door.prompt === `Enter the ${name}`, door);
    await t.shot('door', 'At the door, game camera');
    const inside = await t.page((pt) => { const G = pt.G; G.enter('cave'); pt.step(2); return { kind: G.interior?.kind, spots: G.interior?.spots.map((s) => s.id) }; });
    const art = await t.page((pt) => ({ epoch: pt.G.epoch, shown: pt.G.paintings() }));
    t.check('what is painted on the wall belongs to the age', art.shown.length >= (art.epoch > 1 ? 3 : 1) && (art.epoch < 3 || !art.shown.some((k) => ['hands', 'hunt', 'cloaks'].includes(k)) && (art.epoch > 4 || !art.shown.includes('huts'))), art);
    t.check('inside, there is a way out, furs to rest on and paintings', ['exit', 'rest', 'paintings'].every((s) => inside.spots?.includes(s)), inside);
    await t.shot('inside', `Inside the ${name}, game camera`);
    if (name === 'cave') {
      await t.page((pt) => { const G = pt.G, s = G.interior.spots.find((x) => x.id === 'paintings'); pt.teleport(s.pos.x, s.pos.z + 0.6, Math.PI); pt.step(1); });
      await t.shot('paintings', 'At the painted wall, game camera: the story should be painted on the rock itself, not on a board');
    }
    await t.page((pt) => { const G = pt.G; const r = G.interior.spots.find((s) => s.id === 'rest'); pt.teleport(r.pos.x, r.pos.z + 0.5, Math.PI); pt.step(1); });
    await t.shot('inside-rest', 'By the furs, game camera');
    // Back to the way out (from the furs it may be behind the hearth), and out.
    const out = await t.page((pt) => {
      const G = pt.G, e = G.interior.spots.find((s) => s.id === 'exit');
      pt.teleport(e.pos.x, e.pos.z - 1.2, 0); pt.step(0.3); pt.leave(); pt.step(2);
      return { outside: !G.interior, words: [...document.querySelectorAll('#objectives, #toasts')].map((e) => e.innerText).join(' | ') };
    });
    t.check(`you can step back out of the ${name}`, out.outside, out.words.slice(0, 200));
    const words = out.words;
    if (name !== 'cave') t.check('no word of a cave on screen', !/\bcave\b/i.test(words), words.slice(0, 400));
  },
});
export default shelter('', 'the valley', 'cave');
