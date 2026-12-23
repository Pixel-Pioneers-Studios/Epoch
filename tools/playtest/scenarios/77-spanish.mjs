/**
 * The game in Spanish: everything that comes up on the page, in play, in talk and in every menu, is collected as it appears.
 * Then: no English left in it, no {0} showing, and nothing cut off or running out of its box.
 */
const gather = () => {
  const seen = window.__seen = new Map();
  const add = (n) => {
    const p = n.nodeType === 3 ? n.parentElement : n;
    if (!p || p.closest('script, style, .changelog, #loading')) return;
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
    for (let x = n.nodeType === 3 ? n : w.nextNode(); x; x = n.nodeType === 3 ? null : w.nextNode()) {
      const t = x.nodeValue.trim(), e = x.parentElement;
      if (/\p{L}{2}/u.test(t) && e && !e.closest('script, style, .changelog, #loading') && !seen.has(t)) seen.set(t, e.closest('[id]')?.id ?? '');
    }
  };
  add(document.body);
  new MutationObserver((l) => { for (const m of l) { if (m.type === 'characterData') add(m.target); else m.addedNodes.forEach(add); } })
    .observe(document.body, { subtree: true, childList: true, characterData: true });
};
/** What sticks out of its own box, or is wider than the window, right now. */
const cut = () => [...document.querySelectorAll('#hud *, .panel, .panel *')].filter((e) => {
  if (!e.offsetParent || !e.innerText?.trim() || e.closest('.changelog, .hidden, #compass')) return false; // the compass is a strip its marks slide off, in any language
  const r = e.getBoundingClientRect(), s = getComputedStyle(e);
  return (s.overflowX !== 'visible' && s.overflowX !== 'auto' && s.overflowX !== 'scroll' && e.scrollWidth > e.clientWidth + 2)
    || (e.matches('button, h1, h2, kbd, output') && e.scrollWidth > e.clientWidth + 2) || r.right > innerWidth + 1 || r.left < -1;
}).map((e) => `${e.id || e.className || e.tagName}: ${e.innerText.trim().slice(0, 60)}`);

/** Words that are English and not also Spanish ("has" is both). Whole words, counting accented letters: \b would find "an" in "acercarían". */
const ENGLISH = /(?<!\p{L})(the|and|you|your|with|of|to|is|are|was|for|from|they|them|their|this|that|it|its|not|at|in|on|an|day|epoch|have|will|who|what|when|there|here|one|of|by|be|but|out|up|more|need|needs|press|hold|click)(?!\p{L})/iu;

export const spanish = (epoch) => ({
  about: `Epoch ${epoch} in Spanish: first the menus, then a day of play and a talk with everybody. Everything that shows on the page is
collected as it appears: no English left over, no bare {0}, nothing cut off.`,
  query: `lang=es${epoch > 1 ? `&epoch=${epoch}` : ''}`,
  async run(t) {
    await t.page(gather);
    const cuts = new Set(), look = async () => { for (const c of await t.page(cut)) cuts.add(c); };
    const lang = await t.page((pt, epoch) => {
      const G = pt.G; if (epoch === 1) pt.newGame();
      G.setDressed?.('hide'); G.askT = 1e9; pt.setPhase(0.3); pt.step(2);
      return { page: document.documentElement.lang, epoch: G.epoch, mode: G.mode };
    }, epoch);
    t.check('the page is in Spanish, in the right epoch', lang.page === 'es' && lang.epoch === epoch && lang.mode === 'play', lang);
    await t.shot('play', 'In play: goals, bars, key hints');
    await look();
    // A day goes by, with whatever it has to say.
    for (const phase of [0.45, 0.7, 0.9, 0.2]) { await t.page((pt, phase) => { pt.G.hp = 100; pt.setPhase(phase); pt.until(() => { pt.G.hp = 100; return false; }, 12); }, phase); await look(); }
    const names = await t.page((pt) => pt.G.npcs.filter((n) => n.rig.root.visible && !n.inside).map((n) => n.name));
    let talked = 0;
    for (const [i, name] of names.entries()) {
      const ok = await t.page((pt, name) => {
        const G = pt.G, n = G.npcs.find((x) => x.name === name);
        G.hp = 100; if (G.talking()) { pt.say('escape'); pt.step(0.8); }
        const f = G.world.firePos, a = Math.atan2(n.pos.z - f.z, n.pos.x - f.x);
        pt.teleport(n.pos.x + Math.cos(a) * 1.6, n.pos.z + Math.sin(a) * 1.6);
        G.yaw = Math.atan2(n.pos.x - G.ppos.x, n.pos.z - G.ppos.z); pt.step(0.3);
        pt.interact(); pt.step(1.2);
        return G.talking();
      }, name);
      if (ok) { talked++; await look(); if (talked === 1) await t.shot('talk', 'A conversation'); }
      for (let k = 0; k < 3 && ok; k++) { await t.page((pt, k) => { if (pt.G.talking()) { pt.say(1 + k % 2); pt.step(1.2); } }, i + k); await look(); }
      await t.page((pt) => { if (pt.G.talking()) pt.say('escape'); pt.step(0.8); });
    }
    t.check('people talk', talked > 0, `${talked} of ${names.length}`);
    // Every menu, from the pause screen.
    const menus = await t.page((pt) => { const G = pt.G; G.hp = 100; G.foes?.clear?.(); G.onPauseRequest(); return !document.getElementById('pause').classList.contains('hidden'); });
    t.check('the pause menu opens', menus, menus);
    await look(); await t.shot('pause', 'The pause menu');
    for (const m of ['save', 'load', 'settings', 'controls', 'about']) {
      await t.page((pt, m) => document.getElementById('pause-' + m).click(), m);
      await look(); await t.shot('menu-' + m, 'Menu: ' + m);
      await t.page(() => [...document.querySelectorAll('.sheet-foot button')].at(-1).click());
    }
    // Nothing translated goes into a save: a save has to work in either language.
    const saved = await t.page((pt) => JSON.stringify(pt.G.snapshot()).match(/"[^"]*[áéíóúñ¿¡][^"]*"/g) ?? []);
    t.check('a save has no Spanish in it', !saved.length, saved.slice(0, 5));
    const seen = await t.page(() => [...window.__seen]);
    const names2 = new Set(names), left = seen.filter(([x]) => ENGLISH.test(x) && !names2.has(x) && !/^(English|Language \/ Idioma|EPOCH)$/.test(x));
    t.check('no English left', !left.length, left.length ? left.slice(0, 40).map(([x, at]) => `${at}: ${x.slice(0, 140)}`) : `${seen.length} texts read`);
    const bare = seen.filter(([x]) => /\{\d|undefined|NaN|\[object/.test(x));
    t.check('nothing half put together', !bare.length, bare.slice(0, 10));
    t.check('nothing cut off or outside its box', !cuts.size, [...cuts].slice(0, 20));
  },
});
export default spanish(1);
