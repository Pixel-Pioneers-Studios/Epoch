/**
 * Shared by the talking-near-walls scenarios (106, 107): you talk to someone with a wall at your side, and the
 * wall must stay whole; then the camera is put behind that wall, and the wall must fade so you both still show.
 *
 * In the page: a hut or house (a collider at least 1.4 m across), you just outside it, the wall at your shoulder and
 * someone in front of you. Each picture is drawn twice, with the fade and without it, and the pixels compared in a
 * box round a point: changed pixels there are what the fade cut away. `old` draws it as the fade did before the fix
 * (uTalk off, one 4.5 m column), so the scenario shows the fault it guards against.
 */
export async function talkBesideWall(t, tag, label) {
  const r = await t.page((pt) => {
    const G = pt.G, T = pt.THREE, AIR = pt.AIR;
    if (G.mode !== 'play') pt.newGame(); // Epoch I opens on the title; later epochs are already in play
    G.arrival = null; G.askT = 1e9; G.hp = 1e6;
    G.preds?.forEach((p) => G.predOff(p)); G.updatePredators = () => {};
    if (G.foes) G.foes.update = () => {};
    for (let i = 0; i < 6 && G.talking(); i++) { pt.say('escape'); pt.step(0.4); }
    pt.setPhase(0.3);
    const who = G.npcs.find((n) => n.rig?.root);
    if (!who) return { err: 'nobody to talk to' };
    const ray = new T.Raycaster(); ray.layers.enableAll(); ray.camera = G.camera; // statics.ts keeps the buildings' originals on a hidden layer
    if (!G.huts.length) { const p = G.hutPlot(); G.placeHut(p[0], p[1]); pt.step(0.2); } // Epoch I: one is built by hand
    const f = G.world.firePos;
    const huts = [...G.huts].sort((a, b) => Math.hypot(a.pos.x - f.x, a.pos.z - f.z) - Math.hypot(b.pos.x - f.x, b.pos.z - f.z));
    const model = (h) => (h.obj.visible ? h.obj : G.outdoor.children.find((o) => o !== h.obj && Math.abs(o.position.x - h.pos.x) < 0.01 && Math.abs(o.position.z - h.pos.z) < 0.01) ?? h.obj);
    const tried = [];
    window.__tw = null;
    for (const h of huts.slice(0, 8)) {
      const m = model(h); m.updateMatrixWorld(true);
      const door = Math.atan2(h.door.x - h.pos.x, h.door.z - h.pos.z);
      // Round the back and sides (the door has its own business), out from the wall until you have room to stand.
      for (let i = 2; i <= 6 && !window.__tw; i++) for (const sg of [1, -1]) {
        if (window.__tw) break;
        const a = door + sg * (i / 8) * Math.PI;
        for (let rr = 2.2; rr <= 6.5 && !window.__tw; rr += 0.3) {
          const x = h.pos.x + Math.sin(a) * rr, z = h.pos.z + Math.cos(a) * rr;
          const tx = Math.cos(a) * sg, tz = -Math.sin(a) * sg, nx = x + tx * 1.7, nz = z + tz * 1.7; // along the wall
          if (!G.world.nav.open(x, z) || !G.world.nav.open(nx, nz)) continue;
          pt.teleport(x, z); const me = new T.Vector3(x, G.ppos.y + 0.6, z); // waist height: a hut's cone is narrow higher up
          ray.set(me, new T.Vector3(h.pos.x - x, 0, h.pos.z - z).normalize()); ray.far = 3;
          const hit = ray.intersectObject(m, true)[0];
          if (!hit || hit.distance < 0.3 || hit.distance > 1.6) { tried.push([+h.pos.x.toFixed(1), +h.pos.z.toFixed(1), i * sg, +rr.toFixed(1), hit ? +hit.distance.toFixed(2) : null]); continue; }
          window.__tw = { c: { x: h.pos.x, z: h.pos.z, r: Math.hypot(h.pos.x - x, h.pos.z - z) - hit.distance }, x, z, nx, nz, wall: hit.point.toArray(), wd: hit.distance, wname: m.name, m };
        }
      }
    }
    if (!window.__tw) return { err: 'no wall to stand by', huts: huts.length, tried: tried.slice(-12) };
    const s = window.__tw;
    pt.teleport(s.x, s.z, Math.atan2(s.nx - s.x, s.nz - s.z));
    who.pos.set(s.nx, G.ppos.y, s.nz); who.rig.root.position.copy(who.pos);
    pt.step(0.2);
    G.openNpc(who, '"Stay a moment. Tell me where you have been."');
    for (let i = 0; i < 12; i++) pt.step(0.15);
    who.pos.set(s.nx, who.pos.y, s.nz);
    const cam = G.camera.position;
    G.draw(true); // uTalk is set as a frame is drawn
    return { ok: true, talking: G.talking(), uTalk: AIR.uTalk.value.toArray(), cam: cam.toArray().map((v) => +v.toFixed(2)), wall: s.wall.map((v) => +v.toFixed(2)), wd: +s.wd.toFixed(2), house: [s.c.x, s.c.z, s.c.r].map((v) => +v.toFixed(1)), wname: s.wname };
  });
  if (r.err) { t.check(`${label}: a wall to talk beside`, false, r); return null; }
  t.check(`${label}: talking, the talk camera on (uTalk set)`, r.talking && r.uTalk[3] === 1, r);

  // `mode`: 'now' the fade as it is, 'old' as it was before the fix, 'none' no fade at all. `at`: world point to look round.
  const measure = (o) => t.page((pt, o) => {
    const G = pt.G, T = pt.THREE, AIR = pt.AIR, gl = G.renderer.getContext();
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const grab = (mode) => {
      const y = AIR.uYou.value, k = AIR.uTalk.value, ys = y.set, ks = k.set;
      if (mode === 'none') y.set = (a, b, c) => ys.call(y, a, b, c, 0);
      if (mode === 'old') k.set = (a, b, c) => ks.call(k, a, b, c, 0);
      try { G.draw(true); } finally { delete y.set; delete k.set; }
      const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px;
    };
    const P = new T.Vector3(...o.at).project(G.camera);
    const sx = Math.round((P.x * 0.5 + 0.5) * W), sy = Math.round((P.y * 0.5 + 0.5) * H); // readPixels rows run from the bottom
    const onScreen = P.z < 1 && sx > 30 && sx < W - 30 && sy > 30 && sy < H - 30;
    const box = Math.round(H * 0.06);
    const diff = (A, B) => {
      let n = 0, d = 0;
      for (let yy = Math.max(0, sy - box); yy < Math.min(H, sy + box); yy++) for (let xx = Math.max(0, sx - box); xx < Math.min(W, sx + box); xx++) {
        const i = (yy * W + xx) * 4; n++;
        if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 40) d++;
      }
      return n ? +(d / n).toFixed(3) : 0;
    };
    const none = grab('none'), now = grab('now'), old = grab('old'), again = grab('none');
    return { onScreen, screen: [sx, H - sy], noise: diff(none, again), now: diff(none, now), old: diff(none, old) };
  }, o);

  // 1. The talk camera's own shot, for the eye.
  await t.shot(`${tag}-talkcam`, `${label}: talking beside a wall, from the game's own talk camera`);
  // Then a talking shot with the house beside its line: the camera 4 m from you, the house's middle three quarters of
  // the way along, off to the side. The old fade (a 4.5 m column) cut whatever stood there; the house's wall is about
  // 1.5 m from the line, so it is beside it, not in the way.
  const along = await t.page((pt) => {
    const G = pt.G, T = pt.THREE, s = window.__tw, who = G.dialogueNpc;
    // You and they step out to 3 m from the house's wall, so it can stand off the line and not against the lens.
    const out = new T.Vector3(s.x - s.c.x, 0, s.z - s.c.z).normalize(), v = new T.Vector3(s.nx - s.x, 0, s.nz - s.z).normalize();
    const dc = s.c.r + 3, px = s.c.x + out.x * dc, pz = s.c.z + out.z * dc;
    pt.teleport(px, pz, Math.atan2(v.x, v.z)); if (who) who.pos.set(px + v.x * 1.7, G.ppos.y, pz + v.z * 1.7);
    pt.step(0.05);
    const me = G.ppos.clone().setY(G.ppos.y + 1.2), u = out.clone().negate(), L = s.c.r + 2, l = 3 + s.c.r;
    const k = -Math.sqrt(1 - (L / dc) ** 2), d = u.clone().multiplyScalar(k).addScaledVector(v, -L / dc); // camera to you; the house's middle L off the line
    G.camera.position.copy(me).addScaledVector(d, -l).setY(me.y + 0.35);
    G.camera.lookAt(me.clone().lerp(new T.Vector3(s.c.x, me.y - 0.2, s.c.z), 0.6)); G.camera.updateMatrixWorld();
    // The wall nearest the line: from the point of the line beside the house's middle, in toward it.
    const C = G.camera.position.clone(), mid = new T.Vector3(s.c.x, me.y - 0.3, s.c.z);
    const foot = C.clone().addScaledVector(d, mid.clone().sub(C).dot(d)).setY(mid.y);
    const ray = new T.Raycaster(); ray.layers.enableAll(); ray.camera = G.camera;
    ray.set(foot, mid.clone().sub(foot).normalize()); ray.far = 5;
    const hit = ray.intersectObject(s.m, true)[0];
    const off = hit ? hit.point.clone().sub(C).cross(d).length() : null; // how far the wall stands from the line
    return { wall: hit ? hit.point.toArray() : null, off: off && +off.toFixed(2), cam: C.toArray().map((x) => +x.toFixed(2)), toHouse: +C.distanceTo(mid).toFixed(2) };
  });
  t.check(`${label}: the house stands beside the line from the camera to you, 1.2 m or more from it`, !!along.wall && along.off >= 1.2, along);
  if (!along.wall) return null;
  // How much of the house the fade cuts away: its pixels are those that change when it is hidden.
  const side = await t.page((pt) => {
    const G = pt.G, AIR = pt.AIR, gl = G.renderer.getContext(), s = window.__tw;
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    const grab = (mode, hut = true) => {
      if (s.m.visible !== hut) { s.m.visible = hut; settle(); }
      const y = AIR.uYou.value, k = AIR.uTalk.value, ys = y.set, ks = k.set;
      if (mode === 'none') y.set = (a, b, c) => ys.call(y, a, b, c, 0);
      if (mode === 'old') k.set = (a, b, c) => ks.call(k, a, b, c, 0);
      try { G.draw(true); } finally { delete y.set; delete k.set; }
      const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return px;
    };
    // statics.ts looks for changes every 0.25 s and rebuilds a tile in slices: let it take the house out of (or back into) its merge.
    function settle() { for (let i = 0; i < 400; i++) G.world.statics.update(0.3, G.camera.position); }
    const differs = (A, B, i) => Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 40;
    const bare = grab('none', false), none = grab('none'), now = grab('now'), old = grab('old'), again = grab('none');
    s.m.visible = true; settle();
    let n = 0, cutNow = 0, cutOld = 0, noise = 0;
    for (let i = 0; i < none.length; i += 4) {
      if (!differs(bare, none, i)) continue;
      n++;
      if (differs(none, now, i)) cutNow++;
      if (differs(none, old, i)) cutOld++;
      if (differs(none, again, i)) noise++;
    }
    const f = (x) => (n ? +(x / n).toFixed(3) : 0);
    return { onScreen: n > W * H * 0.01, share: +(n / (W * H)).toFixed(3), noise: f(noise), now: f(cutNow), old: f(cutOld) };
  });
  t.note({ [`${tag} beside`]: side, along });
  await t.page((pt) => { const k = pt.AIR.uTalk.value, ks = k.set; k.set = (a, b, c) => ks.call(k, a, b, c, 0); });
  await t.shot(`${tag}-beside-old`, `${label}: the house beside the line, the fade as it was before (uTalk off): the wall beside you speckled`);
  await t.page((pt) => { delete pt.AIR.uTalk.value.set; });
  await t.shot(`${tag}-beside-now`, `${label}: the house beside the line, the fade now: the wall beside you whole`);
  t.check(`${label}: the house is in the picture (1% of it or more)`, side.onScreen, side);
  if (side.onScreen) {
    t.check(`${label}: two draws with no fade match (the comparison is fair)`, side.noise < 0.02, side);
    t.check(`${label}: the old fade cut away most of the house beside you (what this guards against)`, side.old > 0.5, side);
    t.check(`${label}: the house beside you stays (nearly) whole now`, side.now < 0.15, side);
  }

  // 2. The camera behind the same wall, looking at you through the house: the wall is between, so it must go.
  const through = await t.page((pt) => {
    const G = pt.G, T = pt.THREE, s = window.__tw;
    const me = G.ppos.clone().setY(G.ppos.y + 1.2), d = new T.Vector3(s.c.x - me.x, 0, s.c.z - me.z).normalize();
    const back = Math.hypot(s.c.x - me.x, s.c.z - me.z) + s.c.r + 1.4; // out past the far wall
    G.camera.position.set(me.x + d.x * back, me.y + 0.5, me.z + d.z * back);
    G.camera.lookAt(me); G.camera.updateMatrixWorld();
    return { me: me.toArray(), cam: G.camera.position.toArray().map((v) => +v.toFixed(2)) };
  });
  const between = await measure({ at: through.me });
  t.note({ [`${tag} between`]: between, cam: through.cam });
  await t.shot(`${tag}-between-now`, `${label}: the camera behind the wall: it fades and you show through it`);
  t.check(`${label}: with the camera behind the wall, the wall fades round you (you are not hidden)`, between.onScreen && between.now > 0.2, between);
  await t.page((pt) => { for (let i = 0; i < 4 && pt.G.talking(); i++) { pt.say('escape'); pt.step(0.3); } });
  return { side, between };
}
