// The loading slides: one still each, straight from the game, no filter and nothing cut out (tools/film/slides.sh).
// F.slide(name) sets the scene of a shot in shots.js, looks at it through a lens of its own and sends the still.
(() => {
  const F = window.F, S = F.S, G = window.__game, { off } = F;
  const SLIDES = {
    // name: [set up, seconds into it, the look of the picture]
    kafila: [async () => { await S.k_boss.set(); const K = F.K = F.cars; const b = K.find((c) => c.role === 'boss');
      F.lens = () => { const y = b.yaw, c = Math.cos(y), n = Math.sin(y); return { p: [b.x + n * 6.3 - c * 1.75, b.y + .55, b.z + c * 6.3 + n * 1.75], look: [b.x - n * 1.4 + c * .35, b.y + 1.2, b.z - c * 1.4 - n * .35], mm: 25, focus: 5.6 }; }; }, .7, {}],
    golghar: [async () => { F.at('gold', 7.6, { cloud: .25 }, 1.42); F.focus(6, -60);
      F.lens = () => ({ p: [-15, -8.2, -73.4], look: [33, 7, -53.6], mm: 20 }); }, .5, { sat: 1.12 }],
    dwar: [async () => { F.at('gold', 16.5, { cloud: .3 }, 1.55); F.focus(214.3, 389.1);
      const f = [.2645, -.9644], r = [.9644, .2645], y = G.world.heightAt(220.9, 365), w = (a, c, h) => [214.3 + f[0] * a + r[0] * c, y + h, 389.1 + f[1] * a + r[1] * c];
      F.lens = () => ({ p: w(8, -30, 1.7), look: w(-1, 0, 12.6), mm: 16 }); }, .5, { sat: 1.12 }],
    marine: [async () => { await S.sunrise.set(); }, 1.6, { sat: 1.12 }],
    setu: [async () => { F.at('gold', 16.95, { cloud: .3, fog: .03 }, 1.3); const l = F.lanes(/^jp/i, 2000)[0], s = l.len * .5, a = l.sample(s, {}); F.focus(a.x, a.z, a.y);
      F.lens = () => ({ p: off(l, s - 90, -60, 30), look: off(l, s + 120, 0, 4), mm: 24 }); }, .5, { sat: 1.15 }],
    ganga: [async () => { await S.boat.set(false); window.__expo = 1.2; }, 3.3, { sat: 1.3 }],
  };
  // many small steps of a short shutter: every edge is averaged, the ground still runs under the wheels
  F.slide = async (name, { sub = 32, shutter = 1 / 110, file = name } = {}) => {
    const [set, t, look] = SLIDES[name], s = { kafila: 5, golghar: 6, dwar: 7, marine: 5, setu: 6, ganga: 4 }[name];
    await F.cast(); await set(); Object.assign(F.look, { grain: 0, vig: .22, ...look }); F.t = 0; if (s) { await F.settle(s); await F.built(); }
    for (let i = 0, n = Math.ceil(t * 60); i < n; i++) F.tick(t / n, false);
    F.clear();
    for (let i = 0; i < sub; i++) { F.jitter = [(i + .5) / sub - .5, (i * .618) % 1 - .5]; F.tick(shutter / sub, true); F.draw(); F.add(1 / sub); }
    F.jitter = [0, 0]; F.finish();
    const picture = await new Promise((r) => F.acc.toBlob(r, 'image/jpeg', .98));
    await fetch('http://game.local/__film/still?name=' + file, { method: 'POST', body: picture }); return file;
  };
})();
