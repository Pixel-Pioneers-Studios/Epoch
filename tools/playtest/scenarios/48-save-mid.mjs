/** Really reload the page: back at the title, with nothing left of the game that was. */
async function refresh(t) {
  await t.page(() => { window.__old = true; location.href = location.pathname + '?playtest'; });
  const t0 = Date.now();
  while (!(await t.page((pt) => !window.__old && !!pt).catch(() => false))) {
    if (Date.now() - t0 > 60000) throw new Error('the page did not come back');
    await new Promise((r) => setTimeout(r, 250));
  }
}
/** Load a slot as the menu's Load would, on the fresh page. */
async function load(t, slot) {
  await refresh(t);
  return t.page((pt, slot) => {
    const raw = localStorage.getItem('epoch.slot.' + slot);
    if (!raw) return { none: true, keys: Object.keys(localStorage) };
    document.getElementById('title')?.classList.add('hidden');
    pt.G.loadSnapshot(JSON.parse(raw));
    pt.step(0.5);
    return { loaded: true };
  }, slot);
}
const read = (pt) => {
  const G = pt.G;
  return {
    mode: G.mode, seen: G.seen, met: G.met, contacted: G.contacted, talking: G.talking(), hp: Math.round(G.hp), trust: Math.round(G.trust),
    hunt: G.days.hunt, done: [...G.done].slice(0, 12), pos: [+G.ppos.x.toFixed(1), +G.ppos.z.toFixed(1)],
    npcs: G.npcs.map((n) => `${n.name}:${n.task}${n.inside ? '(in)' : ''}${n.rig.root.visible ? '' : '(hidden)'}`),
    mission: (document.getElementById('objectives')?.innerText ?? '').replace(/\s+/g, ' ').slice(0, 120),
  };
};
export default {
  about: `Saving and reloading in the middle of things in Epoch I: (a) in the coat, the moment the tribe has scattered into the
cave and two stand guard; (b) with a conversation open; (c) on the slope while the black wolf is on Mira; and (d) closing
the tab mid-conversation (the exit autosave). Expect: a save either works or says clearly why not; after a reload the scene
is in a state the game can carry on from (the tribe comes back out, the guards can be talked down, the story still moves),
never a frozen half-scene; and nothing is silently lost.`,
  async run(t) {
    // (a) Mid first contact, in the coat.
    const a = await t.page((pt, src) => {
      pt.newGame(); const G = pt.G; pt.setPhase(0.3);
      G.input.down.add('w');
      pt.until(() => { const c = pt.where('cave'); G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z); return G.seen; }, 90);
      G.input.down.delete('w');
      pt.step(2);
      const err = G.saveTo('quick');
      return { err, at: eval('(' + src + ')')(pt) };
    }, read.toString());
    t.note({ a });
    t.check('(a) saving mid first contact works or says why', a.err === null || typeof a.err === 'string', a.err);
    if (a.err === null) {
      await load(t, 'quick');
      const r = await t.page((pt, src) => eval('(' + src + ')')(pt), read.toString());
      t.note({ aLoaded: r });
      await t.shot('a-loaded', '(a) Just after loading the save made mid first contact (game camera)');
      const on = await t.page((pt, src) => {
        const G = pt.G; pt.setPhase(0.3);
        const w = pt.walkTo('fire', { reach: 4, max: 60 });
        const talk = pt.until(() => G.talking(), 40);
        if (!G.talking()) { const n = G.npcs.find((x) => x.rig.root.visible && !x.inside); if (n) { pt.walkTo('npc:' + n.name, { reach: 2 }); pt.interact(); pt.step(1); } }
        return { w, talk, now: eval('(' + src + ')')(pt), dialogue: G.talking() ? document.getElementById('dlg-text').innerText.slice(0, 160) : null };
      }, read.toString());
      t.note({ aOn: on });
      t.check('(a) after the load, someone comes out or speaks within a minute', on.now.talking || on.now.met || on.now.npcs.some((s) => !/hidden/.test(s)), on);
      await t.shot('a-on', '(a) Walking in after the load');
      // The way out of it, if there is one: into the cave after them.
      const cave = await t.page((pt, src) => {
        const G = pt.G; if (G.talking()) pt.say('escape');
        { const m = G.world.caveMouth ?? G.world.cavePos; const mp = m.isVector3 ? [m.x, 0, m.z] : [m.x, 0, m.z]; pt.walkTo(mp, { reach: 1.5, max: 30 }); }
        const p1 = pt.prompt(); if (/enter/i.test(p1)) { pt.interact(); pt.until(() => !G.busy, 4); }
        pt.step(1);
        const inside = !!G.interior; let p2 = pt.prompt(), talk = false;
        const there = G.npcs.filter((n) => G.interior && n.rig.root.parent === G.interior.root);
        const tgt = there[0]?.rig.root.getWorldPosition(G.ppos.clone());
        for (let i = 0; tgt && i < 40 && !/talk/i.test(p2); i++) { G.yaw = Math.atan2(tgt.x - G.ppos.x, tgt.z - G.ppos.z); G.input.down.add('w'); pt.step(0.15); G.input.down.delete('w'); p2 = pt.prompt(); }
        const huddled = there.length;
        if (/talk/i.test(p2)) { pt.interact(); pt.step(1); talk = G.talking(); }
        return { p1, inside, huddled, p2, talk, dialogue: talk ? document.getElementById('dlg-text').innerText.slice(0, 200) : null };
      }, read.toString());
      t.note({ aCave: cave });
      // Only a way out if they stayed hidden: once they come back out there is nobody in the cave to talk to.
      const out = on.now.talking || on.now.met || on.now.npcs.some((s) => !/hidden/.test(s));
      t.check('(a) if they stay hidden, going into the cave after them gets you a conversation', out || cave.talk, { out, cave });
      await t.shot('a-cave', '(a) In the cave, after the load');
      await t.page((pt) => { const G = pt.G; if (G.talking()) pt.say('escape'); pt.step(0.5); if (G.interior) pt.leave(); G.met = G.seen = G.contacted = true; pt.step(20); });
    }

    // (b) A conversation open.
    const b = await t.page((pt) => {
      const G = pt.G; if (G.talking()) pt.say('escape'); pt.step(0.5);
      G.met = G.seen = G.contacted = true;
      pt.until(() => G.npcs.some((x) => x.rig.root.visible && !x.inside), 30);
      const n = G.npcs.find((x) => x.rig.root.visible && !x.inside) ?? G.npcs[0];
      n.inside = null; n.rig.root.visible = true;
      pt.teleport(n.pos.x + 1.8, n.pos.z + 1.2); pt.step(0.1); G.openNpc(n); pt.step(1);
      return { talking: G.talking(), err: G.saveTo('quick'), block: G.saveBlock() };
    });
    t.note({ b });
    t.check('(b) saving with a conversation open is refused with a reason', b.talking && typeof b.err === 'string', b);
    // What the pause menu shows when you try it.
    const pm = await t.page((pt) => {
      const G = pt.G; pt.press('escape'); pt.step(0.2);
      const talking = G.talking();
      pt.press('escape'); pt.step(0.2);
      const pause = !document.getElementById('pause').classList.contains('hidden');
      const save = document.getElementById('pause-save'); const dis = save?.disabled; const note = document.getElementById('pause-note')?.innerText;
      return { talkingAfterEsc: talking, pause, saveDisabled: dis, note };
    });
    t.note({ pauseMenu: pm });
    await t.grab('b-pause', '(b) The pause menu after closing a conversation with Escape');
    await t.page(() => { document.getElementById('pause-resume')?.click(); });

    // (d) Closing the tab mid-conversation: the exit autosave.
    const d = await t.page((pt) => {
      const G = pt.G; pt.step(0.3); if (G.paused) G.paused = false;
      G.inv.stick = 3; G.trust = 44;
      const n = G.npcs.find((x) => x.rig.root.visible && !x.inside);
      pt.teleport(n.pos.x + 1.8, n.pos.z + 1.2); pt.step(0.1); G.openNpc(n); pt.step(1);
      const before = localStorage.getItem('epoch.slot.auto');
      dispatchEvent(new Event('pagehide'));
      const after = localStorage.getItem('epoch.slot.auto');
      return { talking: G.talking(), wrote: before !== after, had: !!before };
    });
    t.note({ d });
    t.check('(d) closing the tab mid-conversation still keeps your progress', d.wrote, d);

    // (c) On the slope, the black wolf on Mira.
    await refresh(t);
    const c = await t.page((pt, src) => {
      pt.newGame(true); const G = pt.G, D = G.days;
      G.input.down.add('w');
      pt.until(() => { const v = D.victim.pos; G.yaw = Math.atan2(v.x - G.ppos.x, v.z - G.ppos.z); return D.hunt === 'attack'; }, 30);
      G.input.down.delete('w');
      pt.step(1);
      return { err: G.saveTo('quick'), at: eval('(' + src + ')')(pt) };
    }, read.toString());
    t.note({ c });
    if (c.err === null) {
      await load(t, 'quick');
      const r = await t.page((pt, src) => { pt.step(5); return eval('(' + src + ')')(pt); }, read.toString());
      t.note({ cLoaded: r });
      await t.shot('c-loaded', '(c) After loading a save made during the wolf attack on the slope');
      t.check('(c) a save made mid wolf-attack loads into a state that makes sense (the attack replays, or it is over and the victim is home)', r.hunt !== 'out' || r.npcs.some((s) => /prey/.test(s)), r);
      const stuck = r.npcs.filter((s) => /prey/.test(s));
      t.check('(c) nobody is left frozen as the wolf\'s prey with no wolf', !stuck.length || r.hunt === 'attack', { stuck, hunt: r.hunt });
    } else t.check('(c) saving mid wolf-attack is refused with a reason', typeof c.err === 'string', c.err);
  },
};
