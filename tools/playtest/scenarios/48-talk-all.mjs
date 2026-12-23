export default {
  about: `After first contact (hide clothes, by day), walk up to each of the six in turn and talk: press E, read, pick the first
option a few times, leave. Expect: everyone can be talked to, each opens with something of their own (not the same line six
times), the camera finds their face every time, nobody walks off mid-sentence, and the conversation always closes cleanly
back to play. No dead air: they gesture while they speak.`,
  async run(t) {
    const first = await t.page((pt) => {
      pt.newGame(); const G = pt.G; G.setDressed('hide'); pt.setPhase(0.25);
      G.input.down.add('w');
      pt.until(() => { const c = pt.where('cave'); G.yaw = Math.atan2(c.x - G.ppos.x, c.z - G.ppos.z); return G.seen; }, 90);
      G.input.down.delete('w');
      const took = pt.until(() => G.talking(), 30);
      for (let i = 0; i < 4 && G.talking(); i++) { pt.say(1); pt.step(1.5); }
      if (G.talking()) pt.say('escape');
      pt.step(1);
      return { took, met: G.met, talking: G.talking() };
    });
    t.check('first contact done', first.took >= 0 && first.met, first);
    const names = await t.page((pt) => pt.G.npcs.filter((n) => n.rig.root.visible && !n.inside).map((n) => n.name));
    const all = [];
    for (const name of names) {
      const r = await t.page((pt, name) => {
        const G = pt.G, n = G.npcs.find((x) => x.name === name);
        const nearFire = +n.pos.distanceTo(G.world.firePos).toFixed(1);
        const walk = pt.walkTo('npc:' + name, { reach: 2.0, max: 40 });
        // Look at them, as a player walking up to someone does.
        G.yaw = Math.atan2(n.pos.x - G.ppos.x, n.pos.z - G.ppos.z);
        pt.step(0.3);
        const prompt = pt.prompt();
        // Somebody standing squarely between you and them gets the E, and should: that is not a wrong pick.
        const other = G.npcs.find((o) => o !== n && prompt.includes(`Talk to ${o.name}`)), far = (o) => o.pos.distanceTo(G.ppos);
        const way = other && { who: other.name, nearer: +(far(n) - far(other)).toFixed(2), off: +G.offFacing(other.pos).toFixed(2), them: +G.offFacing(n.pos).toFixed(2) };
        const between = !!way && way.nearer > 0.3 && way.off < 0.3;
        let opened = G.talking();
        if (!opened && /talk/i.test(prompt)) { pt.interact(); pt.step(1.2); opened = G.talking(); }
        // Blocked (by the fire pit, or someone nearer): step round to their far side from the fire and try again.
        let retried = false;
        if (!opened || G.dialogueNpc !== n) {
          if (G.talking()) { pt.say('escape'); pt.step(0.8); }
          const f = G.world.firePos, a = Math.atan2(n.pos.z - f.z, n.pos.x - f.x);
          pt.teleport(n.pos.x + Math.cos(a) * 1.6, n.pos.z + Math.sin(a) * 1.6); pt.step(0.2);
          retried = pt.prompt();
          if (/talk/i.test(retried)) { pt.interact(); pt.step(1.2); }
          opened = G.talking();
        }
        const who = G.dialogueNpc?.name ?? null;
        const text = opened ? document.getElementById('dlg-text').innerText.slice(0, 220) : null;
        const opts = opened ? [...document.querySelectorAll('#dlg-opts > *')].map((o) => o.innerText.replace(/\s+/g, ' ').slice(0, 60)) : [];
        // Camera on their face?
        let face = null;
        if (opened && G.dialogueNpc) {
          const h = G.dialogueNpc.rig.helm.getWorldPosition(G.ppos.clone()); G.camera.updateMatrixWorld();
          const p = h.clone().project(G.camera); face = { x: +((p.x + 1) / 2).toFixed(2), y: +((1 - p.y) / 2).toFixed(2), far: +h.distanceTo(G.camera.position).toFixed(1) };
        }
        // Gestures: how much do their arms move while talking?
        let move = 0;
        if (opened) {
          const sp = G.dialogueNpc, rel = () => { const h = sp.rig.hand.getWorldPosition(G.ppos.clone()); return sp.rig.root.worldToLocal(h); };
          const p0 = rel();
          for (let k = 0; k < 15; k++) { pt.step(0.1); move = Math.max(move, rel().distanceTo(p0)); }
          move = +move.toFixed(3);
        }
        const replies = [];
        for (let i = 0; i < 3 && G.talking(); i++) { pt.say(1); pt.step(1.2); replies.push(G.talking() ? document.getElementById('dlg-text').innerText.slice(0, 120) : '(closed)'); }
        const distAfter = +n.pos.distanceTo(G.ppos).toFixed(1);
        if (G.talking()) pt.say('escape');
        pt.step(1.2);
        return { name, nearFire, walk, prompt, retried, way, between, opened, who, text, opts, face, move, replies, distAfter, closed: !G.talking(), mode: G.mode, busy: !!G.busy, task: n.task };
      }, name);
      all.push(r);
      if (r.opened) await t.shot('talk-' + name, `Talking to ${name}: right after their first line`);
    }
    t.note(all);
    t.check('walking up to each and pressing E talks to them (not the fire pit, not a neighbour)', all.every((r) => !r.retried || r.between), all.map((r) => `${r.name}: E said "${r.prompt}" (${r.nearFire} m from the pit)${r.way ? ` ${JSON.stringify(r.way)}` : ''}`));
    t.check('everyone can be talked to', all.every((r) => r.opened && r.who === r.name), all.map((r) => `${r.name}: ${r.opened ? 'ok' : 'NO (' + r.prompt + ', walk ' + r.walk + ', ' + r.task + ')'}`));
    const lines = all.filter((r) => r.text).map((r) => r.text.replace(new RegExp(r.name, 'g'), 'X'));
    t.check('each opens with something of their own', new Set(lines).size >= Math.min(4, lines.length), lines);
    t.check('the camera finds each face', all.filter((r) => r.face).every((r) => r.face.x > 0.15 && r.face.x < 0.85 && r.face.y > 0.05 && r.face.y < 0.7 && r.face.far < 4.5), all.map((r) => [r.name, r.face]));
    t.check('every conversation closes back to play', all.every((r) => r.closed && r.mode === 'play' && !r.busy), all.map((r) => [r.name, r.closed, r.mode, r.busy]));
    t.check('they gesture while speaking (forearm moves > 3 cm in 1.5 s)', all.filter((r) => r.opened).every((r) => r.move > 0.03), all.map((r) => [r.name, r.move]));
    await t.page((pt) => { const n = pt.G.npcs.find((x) => x.rig.root.visible && !x.inside); pt.walkTo('npc:' + n.name, { reach: 2 }); pt.interact(); pt.step(0.8); });
    await t.film('speaking', 'The last one, speaking (game camera), 0.3 s apart', { game: true, frames: 8, every: 0.3 });
  },
};
