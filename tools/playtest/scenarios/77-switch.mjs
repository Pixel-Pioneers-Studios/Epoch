/** Click a language in the settings, the way a player does, and wait for the page to come back in it. */
const click = async (t, menu, to) => {
  const had = await t.page((pt, { menu, to }) => {
    window.__old = true;
    if (menu === 'pause') pt.G.onPauseRequest();
    document.getElementById(menu + '-settings').click();
    const b = document.querySelector(`.seg button[lang="${to}"]`); const block = pt.G.mode === 'play' ? pt.G.saveBlock() : null; b?.click(); return { b: !!b, block, mode: pt.G.mode };
  }, { menu, to });
  if (!had.b || had.block) throw new Error('not switched: ' + JSON.stringify(had));
  await t.page((pt) => { pt.step(1); }).catch(() => {}); // the harness has the clock, and the page starts again on a timer
};
const now = (pt) => {
  const G = pt.G, S = G.snapshot(), first = document.getElementById('objectives').innerText.split('\n').pop();
  pt.step(0.1); // the list is drawn as the game runs
  return {
    page: document.documentElement.lang, first, met: G.met, contacted: G.contacted, goal: G.objectives().find((o) => !o.done)?.id, goals: document.getElementById('objectives').innerText.split('\n').pop(),
    same: JSON.stringify({ epoch: G.epoch, mode: G.mode, day: G.day, trust: Math.round(G.trust), inv: G.inv, folk: G.npcs.map((n) => n.name + n.role), ship: G.city5?.ship, goal: G.objectives().find((o) => !o.done)?.id, at: [G.ppos.x, G.ppos.z].map(Math.round) }),
    saved: JSON.stringify(S).length,
  };
};

export default {
  about: `The language is changed in the settings in the middle of a game, to Spanish and back. Expect the same moment of play each time, in the other language,
and the choice kept for the next visit.`,
  query: 'epoch=5',
  async run(t) {
    await t.page((pt) => { const G = pt.G; G.askT = 1e9; G.met = G.contacted = true; G.trust = 41; G.inv.stick = 3; for (const n of G.npcs) n.talked = true; pt.until(() => G.city5.ship >= 2, 60); if (G.talking()) G.closeDialogue(); pt.step(0.5); });
    const en = await t.page(now);
    await click(t, 'pause', 'es');
    await t.back((pt) => pt.G.mode !== 'title');
    const es = await t.page(now);
    t.check('in play: Spanish, at the same moment', en.page === 'en' && es.page === 'es' && es.same === en.same && es.goals !== en.goals, { en, es });
    await t.page((pt) => { pt.step(2.5); }); // past the fade
    await t.shot('es', 'The same moment in Spanish');
    const kept = await t.page(() => JSON.parse(localStorage.getItem('epoch.settings') ?? '{}').language);
    t.check('the choice is kept', kept === 'es', kept);
    await click(t, 'pause', 'en');
    await t.back((pt) => pt.G.mode !== 'title');
    const back = await t.page(now);
    t.check('and back to English, at the same moment', back.page === 'en' && back.same === en.same && back.goals === en.goals, back);
    // The title page, where there is no game to come back to.
    await t.page(() => { window.__old = true; location.href = location.pathname + '?playtest'; });
    await t.back((pt) => pt.G.mode === 'title' && document.querySelectorAll('#title-menu button').length > 3);
    await t.page(() => { window.__old = true; [...document.querySelectorAll('#title-menu button')].find((b) => /^Settings/.test(b.textContent)).click(); document.querySelector('.seg button[lang="es"]').click(); });
    await t.page((pt) => { pt.step(1); }).catch(() => {});
    await t.back((pt) => pt.G.mode === 'title' && document.querySelectorAll('#title-menu button').length > 3);
    const title = await t.page(() => ({ page: document.documentElement.lang, menu: [...document.querySelectorAll('#title-menu button')].map((b) => b.textContent) }));
    t.check('at the title: Spanish, still at the title', title.page === 'es' && title.menu.some((m) => /Ajustes|Opciones|Configuración/.test(m)) && !title.menu.some((m) => /Settings/.test(m)), title);
    await t.shot('title-es', 'The title page in Spanish');
  },
};
