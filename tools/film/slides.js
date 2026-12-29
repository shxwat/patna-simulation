// The loading slides: one still each, straight from the game, no filter and nothing cut out (tools/film/slides.sh).
// F.slide(name) sets the scene of a shot in shots.js, looks at it through a lens of its own and sends the still.
(() => {
  const F = window.F, S = F.S, G = window.__game, { off } = F;
  const SLIDES = {
    // name: [set up, seconds into it, the look of the picture]
    kafila: [async () => { await S.k_boss.set(); const K = F.K = F.cars; const b = K.find((c) => c.role === 'boss');
      F.lens = () => { const y = b.yaw, c = Math.cos(y), n = Math.sin(y); return { p: [b.x + n * 6.3 - c * 1.75, b.y + .55, b.z + c * 6.3 + n * 1.75], look: [b.x - n * 1.4 + c * .35, b.y + 1.2, b.z - c * 1.4 - n * .35], mm: 25, focus: 5.6 }; }; }, .7, {}],
    chase: [async () => { const C = F.chase(500, 25, 3, { lane: 0, gap: 7.4, hour: 19.3, rain: .6, expo: 1.18, key: 9, weave: () => -1.7 });
      F.lens = (t) => ({ p: C.pt(t, 6.5, -3.7, .5), look: C.pt(t, -6, -1.05, 1.5), mm: 24, focus: 6 }); }, .5, {}],
    leap: [async () => { await S.glide.set(); const w = window.__game.walker;
      const r = 14, a = 2.4, up = .9, look = 4.1, mm = 20;
      F.lens = () => { const h = w.yaw + a; return { p: [w.x + Math.sin(h) * r, w.y + up, w.z + Math.cos(h) * r], look: [w.x, w.y + look, w.z], mm }; }; }, .4, {}],
    ganga: [async () => { await S.boat.set(false); window.__expo = 1.2; }, 3.3, { sat: 1.3 }],
    taxi: [async () => { await S.taxi.set(); const s = 700, l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[1], v = 12; F.wipe(); F.sky({ hour: 16.35, cloud: .3 }); window.__expo = 1.35; F.focus(off(l, s, 0, 0)[0], off(l, s, 0, 0)[2]);
      F.street(l, [['AmbyTaxi', 'car', 0xf2b20c, s, 0, v], ['Auto', 'auto', 0x2d8a3a, s - 13, .3, v]]);
      F.lens = (t) => ({ p: off(l, s + v * t + 4.1, -2.85, .5), look: off(l, s + v * t + .1, .1, 1), mm: 26, focus: 5.4 }); }, .7, {}],
  };
  // many small steps of a short shutter: every edge is averaged, the ground still runs under the wheels
  F.slide = async (name, { sub = 32, shutter = 1 / 110, file = name } = {}) => {
    const [set, t, look] = SLIDES[name], s = { kafila: 5, chase: 6, leap: 0, ganga: 4, taxi: 6 }[name];
    await F.cast(); await set(); Object.assign(F.look, { grain: 0, vig: .22, ...look }); F.t = 0; if (s) { await F.settle(s); await F.built(); }
    for (let i = 0, n = Math.ceil(t * 60); i < n; i++) F.tick(t / n, false);
    F.clear();
    for (let i = 0; i < sub; i++) { F.jitter = [(i + .5) / sub - .5, (i * .618) % 1 - .5]; F.tick(shutter / sub, true); F.draw(); F.add(1 / sub); }
    F.jitter = [0, 0]; F.finish();
    const picture = await new Promise((r) => F.acc.toBlob(r, 'image/jpeg', .98));
    await fetch('http://game.local/__film/still?name=' + file, { method: 'POST', body: picture }); return file;
  };
})();
