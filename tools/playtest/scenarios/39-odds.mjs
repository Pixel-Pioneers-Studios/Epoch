import { fight } from './38-fights.mjs';
export default {
  about: `How hard the fights are, alone, over many tries. Expect on Survivor: standing still kills you; a careless player usually loses;
a careful one usually wins but bleeds for it. Story is kinder, Brutal is worse.`,
  query: 'epoch=2',
  async run(t) {
    const out = {};
    for (const mode of ['story', 'survivor', 'brutal']) for (const skill of [-1, 0, 1]) {
      const runs = [];
      // About half of the careless ones die on Survivor. Eight tries of that come out at two or fewer one time in seven, so it gets more.
      for (let i = 0; i < (mode === 'survivor' && skill === 0 ? 32 : 8); i++) {
        await t.page(async (pt, mode) => {
          const G = pt.G, { settings } = await import('/Epoch/src/settings.ts');
          settings.difficulty = mode;
          G.foes.clear(); G.dead = false; G.hp = 100; G.inv.spear = 3; G.inv.salve = 1; G.inv.cooked = 0; G.day = 1; G.arrival = null; G.mode = 'play';
          G.refreshHeld(); pt.setPhase(0.2);
          G.__die ??= G.die.bind(G); G.die = () => { G.dead = true; };
          pt.teleport(0, 70, 0); pt.step(0.5);
          const b = G.foes.spawn('road', ['fighter', 'fighter', 'thrower'], 0, 52, 'wait');
          G.foes.wake(b);
        }, mode);
        runs.push(skill < 0
          ? await t.page((pt) => { const G = pt.G, s = pt.until(() => G.dead, 60); return { dead: s >= 0, secs: s, hp: G.hp }; })
          : await t.page(fight, [60, skill]));
      }
      out[`${mode}/${['still', 'careless', 'careful'][skill + 1]}`] = { died: runs.filter((r) => r.dead).length, of: runs.length, lows: runs.map((r) => r.low ?? Math.round(r.secs)), hp: runs.map((r) => Math.round(r.hp)), secs: runs.map((r) => Math.round(r.secs)) };
    }
    for (const [k, v] of Object.entries(out)) t.note(`${k}: ${JSON.stringify(v)}`);
    t.check('standing still kills you on Survivor', out['survivor/still'].died >= 7, out['survivor/still']);
    t.check('careful usually lives on Survivor', out['survivor/careful'].died <= 3, out['survivor/careful']);
    t.check('and bleeds for it', out['survivor/careful'].lows.filter((x) => x < 70).length >= 4, out['survivor/careful']);
    const careless = out['survivor/careless'], careful = out['survivor/careful'], mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
    t.check('careless is worse off: at least a quarter die, and they end up lower than the careful', careless.died >= careless.of / 4 && mean(careless.lows) < mean(careful.lows), { careless, careful });
  },
};
