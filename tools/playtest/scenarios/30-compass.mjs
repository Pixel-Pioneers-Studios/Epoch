export default {
  about: `The compass, turning on the spot in several places.
Expect: no two labels ever printed over each other, and the mission marker always there and never cut off.`,
  async run(t) {
    const r = await t.page((pt) => {
      pt.newGame();
      const el = document.getElementById('compass'), bad = [], cut = [];
      let missing = 0, most = 0;
      for (const [x, z] of [[34, 40], [-30, 60], [60, -50], [-80, -20], [48, 83]]) {
        pt.teleport(x, z, 0); pt.step(0.1);
        for (let i = 0; i < 72; i++) {
          pt.G.yaw = (i / 72) * Math.PI * 2;
          pt.G.updateCompass();
          const box = el.getBoundingClientRect();
          const s = [...el.children].map((e) => ({ t: e.textContent, goal: e.classList.contains('goal'), b: e.getBoundingClientRect() })).sort((a, b) => a.b.left - b.b.left);
          most = Math.max(most, s.length);
          for (let k = 1; k < s.length; k++) if (s[k].b.left < s[k - 1].b.right) bad.push(`${s[k - 1].t} / ${s[k].t}`);
          const g = s.find((o) => o.goal);
          if (!g) missing++; else if (g.b.left < box.left - 0.5 || g.b.right > box.right + 0.5) cut.push(g.t);
        }
      }
      return { bad: [...new Set(bad)].slice(0, 8), cut: [...new Set(cut)].slice(0, 8), missing, most };
    });
    t.check('no labels overlap', !r.bad.length, r.bad);
    t.check('the mission is always shown', r.missing === 0, r.missing);
    t.check('the mission is never cut off', !r.cut.length, r.cut);
    t.check('places still show beside it', r.most >= 3, r.most);
    for (const yaw of [0, 2, 4]) {
      await t.page((pt, y) => { pt.teleport(48, 83, y); pt.step(0.5); }, yaw);
      await t.shot(`yaw${yaw}`, 'The compass from a hilltop');
    }
  },
};
