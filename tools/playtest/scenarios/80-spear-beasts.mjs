/** A thrown spear that passes through a dog, a goat or an ox is a blow: it stops in the animal, the animal cries out, and the spear can be picked up again. */
export default {
  about: `A spear thrown at animals, close up. Expect: a spear thrown through a dog, a goat or an ox stops at it, the same as a blow would: the
animal cries out and runs, and the spear falls at its feet to be picked up again. A throw that passes 2 m to the side of a dog touches nothing.`,
  async run(t) {
    const r = await t.page((pt) => {
      const G = pt.G, b = G.beasts, out = {};
      pt.resume(3); pt.setPhase(0.2); const m = b.flock.pasture; pt.teleport(m.x, m.z); pt.step(1);
      G.inv.spear = 3; G.refreshHeld(); G.throwT = 0;
      // A spot 8 m from the animal with nothing solid, alive or steep between (a tree, a rise in the ground or a cart would stop the spear short).
      const spot = (a) => {
        const line = (x, z, p) => { const ex = a.pos.x - x, ez = a.pos.z - z, L2 = ex * ex + ez * ez, u = Math.max(0, Math.min(1, ((p.x - x) * ex + (p.z - z) * ez) / L2)); return Math.hypot(x + ex * u - p.x, z + ez * u - p.z); };
        const ground = (gx, gz) => { pt.teleport(gx, gz); pt.step(0.1); return G.ppos.y; };
        for (const [dist, k] of [8, 6, 10].flatMap((d) => Array.from({ length: 16 }, (_, i) => [d, i]))) {
          const ux = Math.round(Math.cos((k * Math.PI) / 8) * 100) / 100, uz = Math.round(Math.sin((k * Math.PI) / 8) * 100) / 100;
          const x = a.pos.x + ux * dist, z = a.pos.z + uz * dist;
          const clear = G.world.colliders.every((o) => line(x, z, o) > o.r + 0.5) && b.all().every((o) => o === a || line(x, z, o.pos) > 1.5) && line(x, z, b.team.pos) > 2.5;
          const y0 = ground(a.pos.x, a.pos.z); let flat = true;
          for (let u = 0; u <= 1; u += 0.2) if (Math.abs(ground(x + (a.pos.x - x) * u, z + (a.pos.z - z) * u) - y0) > 0.4) flat = false;
          if (clear && flat) return { x, z, px: -uz, pz: ux };
        }
        return null;
      };
      // Throw from there at the point `side` m across from the animal: straight through it, or past it. The throw is launched as a throw is: the same speed and drop as the game's spear.
      const throwAt = (a, up, side) => {
        const q = spot(a); if (!q) return { landed: -1, at: 'no clear spot to throw from' };
        pt.teleport(q.x, q.z); pt.step(0.3);
        const V = G.ppos.constructor, from = new V(G.ppos.x, G.ppos.y + 1.6, G.ppos.z);
        const to = new V(a.pos.x + q.px * side, a.pos.y + up, a.pos.z + q.pz * side).sub(from);
        const T = to.length() / 32, vel = to.divideScalar(T); vel.y += 0.5 * 6 * T; // fight.ts: spear fast 32, fall 6
        const n = G.spears.length, said0 = pt.toasts.length;
        G.inv.spear--; G.refreshHeld(); G.launch(from, vel, 'you', undefined, false, 'spear', 1); const sp = G.spears[n];
        const landed = pt.until(() => !G.spears.includes(sp), 3);
        const hurt = a.hurt > 0, g = G.groundSpears[G.groundSpears.length - 1];
        const res = { landed, hurt, at: g ? +Math.hypot(g.pos.x - a.pos.x, g.pos.z - a.pos.z).toFixed(2) : null, said: pt.toasts.slice(said0).some((x) => JSON.stringify(x).includes('Nobody here hits')) };
        if (g && landed >= 0) {
          // Walk up to it, stopping short of the animal: it is yours again within reach.
          const inv = G.inv.spear, dx = G.ppos.x - g.pos.x, dz = G.ppos.z - g.pos.z, L = Math.hypot(dx, dz) || 1;
          pt.teleport(g.pos.x + (dx / L) * 0.8, g.pos.z + (dz / L) * 0.8); pt.step(1);
          res.back = G.inv.spear - inv;
        }
        return res;
      };
      // The one that is standing still, so it is where the spear is aimed when the spear gets there.
      const still = (list) => list.slice().sort((p, q) => p.going + p.run - (q.going + q.run))[0];
      const dog = still(b.dogs);
      out.dog = throwAt(dog, 0.3, 0);
      out.goat = throwAt(still(b.goats.filter((o) => !o.kid)), 0.3, 0);
      out.ox = throwAt(still(b.oxen), 0.9, 0);
      // A miss: the same dog, 2 m to the side of the line it is thrown along.
      const before = b.all().map((o) => o.hurt), toasts = pt.toasts.length;
      const miss = throwAt(dog, 0.3, 2);
      out.miss = { ...miss, touched: b.all().some((o, i) => o.hurt > 0 && !before[i]) || pt.toasts.slice(toasts).some((x) => JSON.stringify(x).includes('Nobody here hits')) };
      return out;
    });
    t.check('a dog: the spear stops in it, it cries out and runs, and the spear is picked up again', r.dog.landed >= 0 && r.dog.hurt && r.dog.at < 1.5 && r.dog.back === 1, r.dog);
    t.check('a goat: the spear stops in it, it cries out and runs, and the spear is picked up again', r.goat.landed >= 0 && r.goat.hurt && r.goat.at < 1.5 && r.goat.back === 1, r.goat);
    t.check('an ox: the spear stops in it, it throws its head up, and the spear is picked up again', r.ox.landed >= 0 && r.ox.hurt && r.ox.at < 2 && r.ox.back === 1, r.ox);
    t.check('a throw that misses a dog by 2 m touches nothing and lands past it', r.miss.landed >= 0 && !r.miss.hurt && !r.miss.touched && !r.miss.said && r.miss.at > 1, r.miss);
  },
};
