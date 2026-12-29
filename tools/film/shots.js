// Every shot of the film: S.name = { t: seconds, set: async () => {...}, take: {...} }
(() => {
  const F = window.F, THREE = F.THREE, G = window.__game, $ = window.__in, S = F.S = {};
  const HERO = 0x07080a;   // the hero car is one colour in the garage, on the road and in the chase
  const { lerp, smooth, ease, path, V } = F;
  // move(points, looks, seconds): a camera path with eased or linear progress
  const move = (p, l, T, o = {}) => { const a = path(p), b = path(l.length > 1 ? l : [l[0], l[0].map((v, i) => v + (i === 1 ? .001 : 0))]); return (t) => { const u = o.ease ? smooth(t / T) : t / T; return { p: a(u), look: b(u), ...o, mm: Array.isArray(o.mm) ? lerp(o.mm[0], o.mm[1], u) : o.mm, focus: Array.isArray(o.focus) ? lerp(o.focus[0], o.focus[1], u) : o.focus }; }; };
  F.move = move;
  const at = (look, hour, sky, expo = 1) => { F.wipe(); F.low = null; F.undo?.(); F.undo = null; F.partR = 0; F.clearOf = 3; F.spillGain = 0; F.fire = null; F.sparkList = []; F.look = { ...F.looks[look] }; F.clearSky(hour, sky); window.__expo = expo; F.t = 0; F.keys = []; F.lampGain = 1; };
  F.at = at;

  const lane = (name, i = 0, min = 300) => F.lanes(name, min)[i];
  const off = (l, s, side, up) => { const p = l.sample(s, {}); return [p.x + Math.cos(p.yaw) * side, p.y + up, p.z - Math.sin(p.yaw) * side]; };
  F.off = off;
  // cars that simply drive down a lane: [variant, type, colour, start metre, side, speed]
  const street = (l, list) => {
    const cars = list.map(([variant, type, hex, s, side, speed]) => Object.assign(F.car(variant, type, hex), { l, s0: s, side, v0: speed }));
    F.act = (t) => { for (const c of cars) c.set({ ...F.on(c.l, c.s0 + c.v0 * t, c.side + Math.sin(t * .9 + c.s0) * .1, c.dims.L * .6), speed: Math.abs(c.v0), distance: c.s0 + c.v0 * t, steer: 0, accel: .4, braking: false }); };
    F.act(0); return cars;
  };
  F.street = street;

  // the city's name, standing in the picture itself: what is in front of it hides it
  F.word = async (text, height, shade = 'rgba(14,34,64,.6)', ink = '#fff') => {
    if (!F.font) { F.font = await new FontFace('FilmTeko', 'url(/.captures/film/fonts/Teko.ttf)', { weight: '300 700' }).load(); document.fonts.add(F.font); }
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 2048; c.height = 900; g.font = '700 760px FilmTeko'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = shade; g.shadowBlur = 70; g.fillStyle = ink; g.fillText(text, 1024, 500); g.shadowBlur = 24; g.fillText(text, 1024, 500);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(height * 2048 / 900, height), new THREE.MeshBasicMaterial({ map: t, transparent: true, fog: false, toneMapped: false, depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 3; G.scene.add(m); return m;
  };
  S.boat = { t: 5, settle: 3, set: async (named = true) => {
    at('dawn', 5.62, { cloud: .3, fog: .06, wind: 1.6 }, 1.25);
    F.focus(2432, -1150); G.world.river?.cinemaLantern?.(true);
    F.lens = (t) => { const b = G.world.river.cinematicBoat(), u = smooth(t / 5), w = G.world.waterline?.() ?? -13, side = 11.5 - 5 * u, along = -5 + 3.2 * u, S0 = F.boatSide || 1;
      return { p: [b.x + S0 * side * b.dz + along * b.dx, w + .75 + .35 * u, b.z - S0 * side * b.dx + along * b.dz], look: [b.x + (1.2 - 2.6 * u) * b.dx, w + 1.5 + .25 * u, b.z + (1.2 - 2.6 * u) * b.dz], mm: 32, focus: 10, shake: .2 }; };
    if (!named) return;
    // far across the water, behind the boat and the man: it comes up out of the river and the boat passes before it
    const w = await F.word('पटना', F.wordH || 32, 'rgba(74,28,46,.55)', '#fff6e6'); w.material.opacity = 0;
    F.undo = () => { w.removeFromParent(); w.geometry.dispose(); w.material.map.dispose(); w.material.dispose(); };
    F.act = (t) => { const e = F.lens(t), dx = e.look[0] - e.p[0], dz = e.look[2] - e.p[2], d = Math.hypot(dx, dz), far = F.wordD || 70, up = smooth(t, .5, 2.3);
      w.position.set(e.p[0] + dx / d * far, (G.world.waterline?.() ?? -13) + (F.wordY ?? 11.6) - 7 * (1 - up) + t * .12, e.p[2] + dz / d * far); w.lookAt(e.p[0], w.position.y, e.p[2]); w.material.opacity = smooth(t, .5, 1.7); };
  } };
  S.sunrise = { t: 4, set: async () => {
    at('dawn', 6.02, { cloud: .3 }, 1.1);
    F.focus(2503, -3160);
    F.lens = move([[2690, 4, -3310], [2625, 26, -3285], [2520, 50, -3262]], [[2360, 4, -3015], [2200, 10, -2790]], 4, { mm: 19 });
    F.act = (t) => F.sky({ hour: 5.98 + t * .035 });
  } };
  // ---------- the city wakes up ----------
  // The lens looks back at the flow: the carriageway is one-way and its asphalt runs from 2.3 m left of the lane (the kerb,
  // side +) to 5.4 m right of it (the median, side -), so a car stays within -4.4 and +1.3.
  S.boring = { t: 2.8, settle: 6, set: async () => {
    at('gold', 16.3, { cloud: .25 }, 1.2);
    const l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[4], s = 700; F.partR = 30; F.focus(...[0, 2].map((k) => off(l, s - 20, 0, 0)[k]));
    street(l, [['Erick', 'auto', 0xd02020, s - 25, .6, 6], ['AmbyTaxi', 'car', 0xf2b20c, s - 37, -2.9, 8.5], ['Auto', 'auto', 0x2d8a3a, s - 44, .4, 8.5], ['M800', 'car', 0xb01818, s - 58, -2.9, 9], ['Bus', 'bus', 0x2060a0, s - 66, .1, 8], ['Auto', 'auto', 0x2d8a3a, s - 78, -2.8, 9], ['Scorpio', 'suv', 0x16324a, s - 90, .2, 8.5]]);
    F.lens = (t) => ({ p: off(l, s - 7.4 + t * .2, -2.3, 1.25), look: off(l, s - 46, -2.9, 2.6), mm: 56, focus: 30, shake: .5 });
  } };
  S.auto = { t: 1.6, set: async () => {
    at('gold', 16.2, { cloud: .25 }, 1.2);
    const l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[4], s = 660, v = 11; F.partR = 30; F.focus(...[0, 2].map((k) => off(l, s + 14, 0, 0)[k]));
    street(l, [['Auto', 'auto', 0x2d8a3a, s, 0, v], ['Auto', 'auto', 0x2d8a3a, s - 14, .6, v], ['AmbyTaxi', 'car', 0xf2b20c, s - 24, -.4, v]]);
    F.lens = (t) => ({ p: off(l, s + v * t + 6.2 - t * .8, 2.5, .5), look: off(l, s + v * t - 1, -.35, 1.05), mm: 27, focus: 6, shake: .8 });
  } };
  S.taxi = { t: 1.6, set: async () => {
    at('gold', 16.0, { cloud: .25 }, 1.15);
    const l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[4], s = 480, v = 12; F.partR = 30; F.focus(...[0, 2].map((k) => off(l, s + 14, 0, 0)[k]));
    street(l, [['AmbyTaxi', 'car', 0xf2b20c, s, 0, v], ['Auto', 'auto', 0x2d8a3a, s - 13, .3, v]]);
    F.lens = (t) => ({ p: off(l, s + v * t + 3.6, -2.7, .55), look: off(l, s + v * t - .4, .3, .85), mm: 30, focus: 5, shake: .8 });
  } };
  S.station = { t: 3, settle: 6, set: async () => {
    at('gold', 16.4, { cloud: .3 }, 1.2);
    F.focus(-1845, -330);
    F.lens = move([[-1779, 5, -368], [-1786, 13, -361], [-1795, 19, -352]], [[-1845, 1, -317], [-1846, 3, -318]], 3, { mm: 24, ease: true });
  } };
  // Platform 2: the timetable train is called in, and the engine comes past the people waiting for it
  S.train = { t: 2.8, settle: 10, set: async () => {
    at('gold', 8.0, { cloud: .3 }, 1.35); F.focus(-1836, -90, -8.88); F.clearOf = 0;
    // the track where the engine starts, 90 m before it stops; platform 2 begins 2 m to the right of its centre line
    const w = (f, c, y) => [-1851.69 + f * .369 + c * .929, -8.88 + y, -130.26 + f * .929 - c * .369], track = Math.atan2(-.929, .369), crowd = Array.from({ length: 26 }, (_, i) => [30.5 - i * 1.6, i % 3 === 1 ? 7.6 + (i * 7 % 5) * .45 : (i < 6 ? 5 : 4) + (i * 5 % 4) * .4]);   // most of them wait along the yellow line
    const E = F.extras(crowd.map(([f, c], i) => { const [x, y, z] = w(f, c, 0); return { x, y, z, tpl: i * 5 % 7, yaw: track + [.5, -.3, .9, .2, -.6][i % 5], act: ['idle', 'phone', 'idle', 'phoneI'][i % 4] }; })); F.undo = E.drop;
    F.act = (t, dt) => { E.hold(); const T = window.__trains, tr = T?.list.find((q) => q.moving); if (tr && !dt) T.restore({ phase: 'arrive', timer: 0, honked: true, head: tr.stopHead - 90, speed: 9.4 }); };
    F.lens = (t) => ({ p: w(40.5 - t * .5, 3.05, 1.45 + t * .06), look: w(-6 + t * 3, 2.6 - t * .1, 1.75), mm: 30, shake: .35 + 1.1 * smooth(t, 1.4, 2.6) });
  } };
  S.food = { t: 1.6, settle: 5, set: async () => {
    at('night', 17.95, { cloud: .3 }, 1.25);
    const l = lane(/Ganga Path eastbound/), s = 660; F.focus(...[0, 2].map((k) => off(l, s, 7, 0)[k]));
    F.lens = (t) => ({ p: off(l, s + 6 + t * 2.4, 9.2, 1.5), look: off(l, s + 22 + t, 12.4, 1.45), mm: 40, focus: 9, shake: .4 });
  } };
  S.maidan = { t: 2.4, set: async () => {
    at('gold', 6.9, { cloud: .25, fog: .05 }, 1.15);
    F.focus(-240, 420);
    F.lens = move([[-80, 120, 250], [-150, 112, 300]], [[-300, -10, 470], [-330, -10, 500]], 2.4, { mm: 22 });
  } };
  // ---------- the new roads ----------
  // the lane that passes a place, and how far along: near(x, z, name, facing)
  const near = (x, z, name = /./, yaw) => { let best = null; for (const l of G.traffic.paths) { if (!(l.name || '').match(name) || l.len < 60) continue; for (let i = 0; i < l.n; i += 2) { const d = Math.hypot(l.x[i] - x, l.z[i] - z) + (yaw === undefined ? 0 : 6 * (1 - Math.cos(l.yaw[i] - yaw))); if (!best || d < best.d) best = { l, s: i * l.spacing, d }; } } return best; };
  // Boring Road Chauraha: the steel cobra fountain, traffic round it
  S.chauraha = { t: 2.8, settle: 7, set: async () => {
    at('rain', 19.3, { cloud: .95, rain: 1, wet: 1, puddle: .9, fog: .06, wind: 5 }, 1.7); F.look.con = .46; F.focus(-828, -2121); F.lampGain = 1.8; F.partR = 26;
    const y = G.world.heightAt(-828, -2121), c = Math.cos(-.439), n = Math.sin(-.439), w = (a, b, h) => [-828 + a * c + b * n, y + h, -2121 - a * n + b * c]; F.w = w;
    const l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[5];
    street(l, [['Auto', 'auto', 0x2d8a3a, 301, -2.7, 9], ['AmbyTaxi', 'car', 0xf2b20c, 288, -2.5, 9.5], ['Auto', 'auto', 0x2d8a3a, 274, -2.7, 9]]);
    F.lens = move([w(11, -15.4, .55), w(9.6, -15.2, .95)], [w(-1.5, 0, 2.5), w(-1.2, 0, 2.7)], 2.8, { mm: 30, shake: .3 });
  } };
  // rubber and road: the tread of the black Scorpio
  S.tyre = { t: 1.8, take: { sub: 14 }, set: async () => {
    at('gold', 16.2, { cloud: .25 }, 1.2); const l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[4], s = 560, v = 1.1; F.partR = 40; F.focus(...[0, 2].map((k) => off(l, s + 8, 0, 0)[k]));
    const c = F.car('ScorpioS11', 'suv', HERO, { hero: true, lamps: false }); F.clearOf = 5;
    F.act = (t) => { const g = Math.max(0, t - .35), u = v * g * g * g; c.set({ ...F.on(l, s + u, 0, c.dims.L * .6), speed: 3 * v * g * g, distance: s + u, steer: -.2 + t * .1, accel: 1, braking: false }); }; F.act(0);
    F.lens = (t) => { const f = Math.sin(c.yaw), g = Math.cos(c.yaw), a = c.v.frontAxle, p = (fw, sd, h) => [c.x + f * fw + g * sd, c.y + h, c.z + g * fw - f * sd]; return { p: p(a + 1.5 - t * .25, -1.62, .34 + t * .05), look: p(a - .06, -.78, .40), mm: 34, focus: 1.6, shake: .4 }; };
  } };
  // Kurji: the green church above the road
  S.kurji = { t: 3, settle: 7, set: async () => {
    at('gold', 16.1, { cloud: .3 }, 1.15); const X = 2463.95, Z = -3912.05, o = [.909, .416], y = G.world.heightAt(X + o[0] * 14, Z + o[1] * 14), w = (f, a, h) => [X + o[0] * f - o[1] * a, y + h, Z + o[1] * f + o[0] * a]; F.w = w; F.focus(X, Z);
    F.lens = move([w(31, -13, 1.5), w(30, -10, 3.2), w(29, -6, 6)], [w(0, 1, 8.6), w(0, 0, 8.4)], 3, { mm: 21, ease: true });
  } };
  // Kurji - Digha road past the hospital gate
  S.hospital = { t: 1.8, settle: 7, set: async () => {
    at('gold', 16.4, { cloud: .3 }, 1.2); const X = 1773, Z = -2738, o = [.69, .724], q = near(X + o[0] * 9, Z + o[1] * 9, /Ashok Rajpath|Kurji/), l = q.l, v = 11; F.partR = 22; F.q = q; F.focus(X, Z);
    const y = G.world.heightAt(X, Z), w = (f, a, h) => [X + o[0] * f - o[1] * a, y + h, Z + o[1] * f + o[0] * a]; F.w = w;
    street(l, [['ScorpioS11', 'suv', HERO, q.s - 13, 0, v], ['Auto', 'auto', 0x2d8a3a, q.s - 25, .2, v]]);
    F.lens = (t) => ({ p: w(19 - t * .8, -7 + t * 1.2, 1.15), look: w(0, 0 - t * .3, 3.0), mm: 23, shake: .5 });
  } };
  // Digha Haat: umbrellas, vegetables, people
  S.haat = { t: 3, settle: 8, set: async () => {
    at('gold', 8.1, { cloud: .25 }, 1.2); const q = near(3160, -4960, /Ashok Rajpath/), l = q.l; F.q = q; F.clearOf = 2.4; const a = l.sample(q.s, {}); F.focus(a.x, a.z, a.y);
    const cars = street(l, [['Auto', 'auto', 0x2d8a3a, q.s + 16, 0, 6], ['AmbyTaxi', 'car', 0xf2b20c, q.s + 30, .1, 6], ['Erick', 'auto', 0xd02020, q.s + 44, 0, 6]]); void cars;
    F.lens = (t) => ({ p: off(l, q.s - 8 + t * 2.6, 2.6, 1.75 + t * .1), look: off(l, q.s + 3 + t * 2.6, 6.3, 1.0), mm: 25, focus: 7, shake: .5 });
  } };
  // Digha Ghat, the last sun: people sit on the steps and look at the river
  S.ghat = { t: 3, settle: 7, set: async () => {
    at('gold', 16.6, { cloud: .3, fog: .05, wind: 1.6 }, 1.2); const g = G.world.river.zones.find((z) => z.n === 'Digha Ghat'), w = (u, a, h) => [g.ox + g.nx * u + g.tx * a, h, g.oz + g.nz * u + g.tz * a]; F.w = w; F.g = g; F.clearOf = 1.2;
    const river = Math.atan2(g.nx, g.nz), step = (k) => g.top + (k + .6) * g.run, stand = (k) => g.top + (k + .5) * g.run;
    F.focus(...[0, 2].map((k) => w(g.top + 6, 0, 0)[k]), g.y0);
    const E = F.extras([[11, -3.5, 1], [11, -4.3, 1], [14, -5.4, 1], [7, -6.3, 0], [17, -4.0, 1], [17, -4.8, 1], [20, -6.2, 0], [13, -6.6, 1], [5, -5.2, 1]].map(([k, a, sit], n) => { const [x, , z] = w(sit ? step(k) : stand(k), a, 0); return { x, z, y: G.world.walkAt(x, z, g.y0 - k * g.rise) - (sit ? .04 : 0), yaw: river + a * .06, sit: !!sit, tpl: [0, 3, 1, 2, 4, 5, 6, 1, 3][n], act: sit ? (k % 2 ? 'sitC' : 'sitI') : 'idle' }; })); F.undo = E.drop; F.act = () => E.hold();
    F.lens = move([w(g.top + 3.4, -.7, g.y0 - .8), w(g.top + 4.2, -1.2, g.y0 - 1.15)], [w(g.top + 3.2, -20, g.y0 - 1.0), w(g.top + 4.6, -20, g.y0 - 1.6)], 3, { mm: 28, shake: .2 });
  } };
  // along the flank of a city bus, past its nose and into the low sun
  S.bus = { t: 1.8, settle: 6, take: { sub: 14 }, set: async () => {
    at('gold', 16.5, { cloud: .25 }, 1.25); const l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[0], s = 1040, v = 9; F.partR = 40; F.focus(...[0, 2].map((k) => off(l, s + 14, 0, 0)[k]));
    street(l, [['Bus', 'bus', 0x2060a0, s, .35, v], ['Auto', 'auto', 0x2d8a3a, s + 17, -2.2, v], ['AmbyTaxi', 'car', 0xf2b20c, s + 27, .3, v], ['Auto', 'auto', 0x2d8a3a, s + 38, -2.6, v]]);
    F.lens = (t) => { const a = s + v * t - 2 + 7.6 * smooth(t / 1.8); return { p: off(l, a, -2.35 + .5 * smooth(t / 1.8), 1.2), look: off(l, a + 9, -.3, 1.9), mm: 22, shake: .9 }; };
  } };
  // Gate No. 88 on the Kurji - Digha road
  S.gate = { t: 2.4, settle: 7, set: async () => {
    at('gold', 16.4, { cloud: .3 }, 1.2); const q = near(2709, -4067, /Ashok Rajpath/, -.4), l = q.l; F.q = q; F.partR = 24; const a = l.sample(q.s, {}); F.focus(a.x, a.z, a.y);
    street(l, [['Auto', 'auto', 0x2d8a3a, q.s - 17, .1, 9], ['ScorpioS11', 'suv', HERO, q.s - 31, .1, 10]]);
    F.lens = (t) => ({ p: off(l, q.s - 6 + t * 1.2, -3.2, 1.4), look: off(l, q.s + 3 + t * .4, 11, 1.9), mm: 28, shake: .4 });
  } };
  // in the shade below the Atal Path
  S.atal = { t: 1.8, settle: 7, set: async () => {
    at('gold', 15.6, { cloud: .3 }, 1.3); const q = near(2888, -4787, /Ashok Rajpath/), l = q.l, v = 11; F.partR = 22; F.q = q; const a = l.sample(q.s, {}); F.focus(a.x, a.z, a.y);
    street(l, [['Thar', 'suv', 0xa81216, q.s - 5, 0, v], ['Erick', 'auto', 0xd02020, q.s - 17, .2, v], ['AmbyTaxi', 'car', 0xf2b20c, q.s - 29, 0, v]]);
    F.lens = (t) => ({ p: off(l, q.s + 19 - t * 1.2, 2.9, .8), look: off(l, q.s - 6, -.6, 4.6 - t * .5), mm: 20, shake: .5 });
  } };
  // Gate 88: out of the painted box underpass towards the river
  S.under = { t: 1.8, offRoad: 'the box underpass', settle: 7, set: async () => {
    at('gold', 16.5, { cloud: .3 }, 1.5); const X = 3065.6, Z = -3829, d = [.8, .6], w = (f, a, h) => { const x = X + d[0] * f - d[1] * a, z = Z + d[1] * f + d[0] * a; return [x, G.world.heightAt(x, z, -20) + h, z]; }; F.w = w; F.focus(X, Z);
    const c = F.car('Fortuner', 'suv', 0xf1f1ee), v = 8.5;
    const clear = () => { for (const p of G.crowd.people) { const f = (p.x - X) * d[0] + (p.z - Z) * d[1], a = (p.z - Z) * d[0] - (p.x - X) * d[1]; if (f > 4 && f < 40 && a > -1 && a < 3.2) { p.x += 90; p.z += 90; } } };   // nobody walks in the car's way
    F.act = (t, dt) => { if (!dt) clear(); const p = w(12 + v * t, 1.15, 0), q = w(14 + v * t, 1.15, 0); c.set({ x: p[0], y: p[1], z: p[2], yaw: Math.atan2(d[0], d[1]), pitch: -Math.atan2(q[1] - p[1], 2), speed: v, distance: v * t, steer: 0, accel: .5, braking: false }); }; c.floor = F.floor(() => { let o = null; G.scene.traverse((q) => { if (q.name === 'Ganga Path underpass gate-88') o ||= q; }); return o; }); F.act(0);
    F.lens = (t) => ({ p: w(33 - t * .8, 2.9, .9), look: w(8, .6, 2.1), mm: 24, shake: .6 });
  } };
  // Kurji Chowk as the shops light up: the hero comes out of the crossing, past the red row with its barrows and the waiting autos
  S.chowk = { t: 2.4, settle: 9, set: async () => {
    at('night', 17.78, { cloud: .4, fog: .03, wet: .1 }, 1.1); Object.assign(F.look, { shade: [.80, .95, 1.2], light: [1.05, 1, .95], sat: 1.22, con: .36 }); F.lampGain = 1.2; F.partR = 14;
    const X = 2106.9, Z = -3096.2, y = G.world.terrainAt(X, Z), v = 8.5;
    // The mapped lane towards the lens ends at the chowk: carry it on beside the lane that leaves on the same road.
    const L = G.traffic.paths.filter((l) => l.x && !l.connector), at2 = (l, x, z) => { let b = 1e9, k = 0; for (let i = 0; i < l.n; i++) { const d = Math.hypot(l.x[i] - x, l.z[i] - z); if (d < b) { b = d; k = i; } } return { l, d: b, i: k, s: k * l.spacing }; };
    const pick = (yaw) => L.map((l) => at2(l, 2087, -3071)).filter((q) => q.d < 8 && Math.cos(q.l.yaw[q.i] - yaw) > .7).sort((a, b) => a.d - b.d)[0];
    const come = pick(2), go = pick(-.6), pts = [];
    for (let s = 70; s >= 14; s -= 4) { const p = come.l.sample(come.s - s, {}); pts.push([p.x, p.z, p.y]); }
    for (let s = 4; s < 60; s += 4) { const p = go.l.sample(go.s - s, {}); pts.push([p.x - Math.cos(p.yaw) * 3.4, p.z + Math.sin(p.yaw) * 3.4, p.y]); }
    const l = new come.l.constructor(pts, 'chowk film'), end = at2(l, X, Z).s; F.q = { l, s: end, d: 0 }; F.focus(X - 12, Z + 12, y);
    street(l, [['ScorpioS11', 'suv', HERO, end - 28.5, 0, v], ['Auto', 'auto', 0x2d8a3a, end - 39, .2, v]]);
    F.lens = (t) => ({ p: [X - t * .7, y + 1.15 + t * .1, Z + t * .8], look: [2060, y + 3.2, -3048], mm: 27, shake: .45 });
  } };
  // Gate No. 93: past the arcade on the other side of the road
  S.arcade = { t: 1.8, settle: 8, set: async () => {
    at('gold', 16.3, { cloud: .3 }, 1.2); const X = 2794.35, Z = -4386.27, ox = .9738, oz = .2274, q = near(X + ox * 14, Z + oz * 14, /Ashok Rajpath|Digha/), l = q.l, v = 10; F.q = q; F.partR = 24;
    const y = l.sample(q.s, {}).y, w = (f, a, h) => [X + ox * f - oz * a, y + h, Z + oz * f + ox * a]; F.w = w; F.focus(X + ox * 12, Z + oz * 12, y);
    street(l, [['ScorpioS11', 'suv', HERO, q.s - 13, 0, v], ['Auto', 'auto', 0x2d8a3a, q.s - 27, .2, v]]);
    F.lens = (t) => ({ p: w(21.5, -7 + t * 2.2, 1.35), look: w(0, .5 + t * .4, 6.4), mm: 20, shake: .4 });
  } };
  // J.P. Setu: inside the steel, the low sun flickering between the members
  S.setu = { t: 3, settle: 8, take: { sub: 12 }, set: async () => {
    at('gold', 16.95, { cloud: .3, fog: .04 }, 1.35); const l = F.lanes(/^jp/i, 2000)[F.setuLane || 0], s = l.len * .5, v = 21; F.l = l; F.partR = 34; const a = l.sample(s, {}); F.focus(a.x, a.z, a.y);
    street(l, [['ScorpioS11', 'suv', HERO, s, 0, v], ['Fortuner', 'suv', 0xf1f1ee, s - 22, .1, v], ['Innova', 'suv', 0x9aa0a4, s - 40, -.1, v]]);
    F.lens = (t) => { const c = s + v * t; return { p: off(l, c + 8.5 - t * .9, 1.15, .75), look: off(l, c - 8, -.2, 2.9 - t * .25), mm: 19, shake: .8 }; };
  } };
  // ---------- the kafila ----------
  const convoy = (s0, hour, expo, o = {}) => {
    at(o.look || 'gold', hour, { cloud: .3, fog: o.fog || .03 }, expo);
    const E = F.lanes(/Ganga Path eastbound/), K = F.kafila(E[0], E[1], s0, o.speed || 20), b = K.cars[o.on ?? 5];
    F.focus(b.x, b.z, b.y); F.lampGain = o.lamps ?? 1.2;
    const go = F.act; F.act = (t) => { go(t); const c = K.cars[o.on ?? 5]; if (t - (F.moved || 0) > .1 || t < .01) { F.moved = t; F.focus(c.x, c.z, c.y); F.part(40); } };
    return K;
  };
  F.convoy = convoy;
  // An empty road through a long lens, then lamps in the dust. After 2.6 s the take jumps six seconds on, with the lens
  // where it was: the cut puts the slam on black between the two halves, and they are suddenly there.
  S.k_far = { t: 5.2, set: async () => { const K = convoy(6900, 17.0, 1.35, { speed: 21, fog: .10, lamps: 1.6, on: 0 }), f = 330, go = F.act, skip = (t) => (t < 2.6 ? t : t + 8.5);
    F.act = (t) => { go(skip(t)); const e = K.pt(0, f - 75, 0, 0); for (const v of G.traffic.near(e.x, e.z, 110, [])) G.traffic.hide(v); };
    F.lens = (t) => ({ p: K.pt(0, f, 1.8, .9), look: K.pt(0, f - 60, 1.7, 1.75), mm: 120, shake: .08 }); } };
  // they thunder over a lens lying on the road
  S.k_over = { t: 2, take: { sub: 24 }, set: async () => { const K = convoy(7000, 16.9, 1.35, { speed: 23, on: 4 });
    F.lens = (t) => ({ p: K.pt(0, 13.5, 1.85, .22), look: K.pt(0, -20, 1.85, 2.3), mm: 20, shake: .1 + .5 * Math.exp(-(((t - .75) / .35) ** 2)) }); } };
  // black grilles filling the frame, two abreast
  S.k_front = { t: 2.4, take: { sub: 14 }, set: async () => { const K = convoy(7060, 16.8, 1.35, { on: 4 });
    F.lens = (t) => ({ p: K.pt(t, -5.6 + t * .7, 1.9, .62), look: K.pt(t, -34, 1.8, 1.5), mm: 38, shake: .08, focus: 11 }); } };
  // drone: from the lead car back over the whole line, the Ganga beside it
  S.k_drone = { t: 4, set: async () => { const K = convoy(7075, 16.75, 1.3, { on: 6 });
    F.lens = (t) => { const u = ease(t / 4); return { p: K.pt(t, lerp(6, 46, u), lerp(-5, 24, u), lerp(3.4, 27, u)), look: K.pt(t, lerp(-22, -40, u), lerp(1.8, 1.8, u), lerp(1, 0, u)), mm: lerp(26, 23, u) }; }; } };
  // straight down
  S.k_top = { t: 1.8, set: async () => { const K = convoy(7060, 16.4, 1.25, { on: 6 });
    F.lens = (t) => ({ p: K.pt(t, -34 - t * 6, 2.2, 32), look: K.pt(t, -33.9 - t * 6, 2.2, 0), mm: 26, roll: Math.PI / 2 + .12 - t * .1 }); } };
  // wheel height along the boss's white Fortuner
  S.k_boss = { t: 2.4, set: async () => { const K = convoy(7100, 16.7, 1.35, { on: 6 });
    F.lens = (t) => { const b = K.boss, d = lerp(6.4, 2.7, smooth(t / 2.4)), c = Math.cos(K.yaw(b)), n = Math.sin(K.yaw(b)), sd = -1.95; return { p: [b.x + n * d + c * sd, b.y + .55, b.z + c * d - n * sd], look: [b.x - n * .8, b.y + .95, b.z - c * .8], mm: 32, shake: .08, focus: 5.2 }; }; } };
  // beacon in the foreground, the line behind it
  S.k_beacon = { t: 1.4, set: async () => { const K = convoy(6500, 17.25, 1.5, { look: 'night', on: 1, lamps: 1.5 });
    F.lens = (t) => { const b = K.cars[1], c = Math.cos(K.yaw(b)), n = Math.sin(K.yaw(b)), d = 3.4 - t * .5, sd = 1.7; return { p: [b.x + n * d + c * sd, b.y + 2.25, b.z + c * d - n * sd], look: [b.x - n * 9 - c * 1.7, b.y + 1.5, b.z - c * 9 + n * 1.7], mm: 32, shake: .08, focus: 5 }; }; } };
  // the last word: the whole line against the river and the low sun
  S.k_wide = { t: 3.6, set: async () => { const K = convoy(7000, 16.95, 1.35, { on: 8, fog: .06 });
    F.lens = (t) => ({ p: K.pt(t * .7, 30, 62 - t * 4, 7 + t * 2.2), look: K.pt(t * .85, -58, 0, 3), mm: 32 }); } };
  // through the line against its run: two rows of black cars tear past on either hand
  S.k_through = { t: 3.6, take: { sub: 28 }, set: async () => { const K = convoy(7150, 16.8, 1.35, { on: 6, speed: 22 });
    F.lens = (t) => { const u = t / 3.6, d = lerp(9, -92, u * u * (1.6 - .6 * u)); return { p: K.pt(t, d, 1.85, 1.25 + .5 * u), look: K.pt(t, d - 16, 1.85, 1.25), mm: 22, shake: .08 }; }; } };
  // a wheel in the ear of the lens, the road a blur below it
  S.k_wheel = { t: 1.8, take: { sub: 20 }, set: async () => { const K = convoy(7060, 16.7, 1.35, { on: 6, speed: 23 });
    F.lens = (t) => { const b = K.cars[4], c = Math.cos(K.yaw(b)), n = Math.sin(K.yaw(b)), d = -2.7 + t * .5, sd = -1.6; return { p: [b.x + n * d + c * sd, b.y + .5, b.z + c * d - n * sd], look: [b.x + n * 5 - c * .95, b.y + .62, b.z + c * 5 + n * .95], mm: 22, shake: .08 }; }; } };
  // standing at the kerb, the head whips round with the boss's car
  S.k_whip = { t: 2.4, take: { sub: 24 }, set: async () => { const K = convoy(7060, 16.85, 1.35, { on: 6, speed: 26 });
    F.lens = (t) => { const b = K.boss, l = K.pt(1.2, -33, 5.5, .85); return { p: l, look: [b.x, b.y + .95, b.z], mm: 30, shake: .1 }; }; } };
  // round the boss from the tail lamps to the grille
  S.k_orbit = { t: 3.6, take: { sub: 12 }, set: async () => { const K = convoy(7100, 16.9, 1.35, { on: 6 });
    F.lens = (t) => { const b = K.boss, a = K.yaw(b) + lerp(Math.PI * 1.12, Math.PI * 1.9, ease(t / 3.6)), r = 6.2; return { p: [b.x + Math.sin(a) * r, b.y + 2.6 + .6 * Math.sin(Math.PI * t / 3.6) - .8 * t / 3.6, b.z + Math.cos(a) * r], look: [b.x, b.y + .95, b.z], mm: 24, shake: .08 }; }; } };
  // the whole force stacked up through a very long lens, the low sun behind it
  S.k_stack = { t: 3, set: async () => { const K = convoy(7000, 17.05, 1.3, { speed: 21, fog: .07, lamps: 1.6, on: 2 });
    F.lens = (t) => ({ p: K.pt(t * .55, 92, 1.85, 4.2 - t * .5), look: K.pt(t, -34, 1.85, 1.6), mm: 150, shake: .08 }); } };
  // blue hour: only lamps, beacons and wet road
  const blue = (s0, o = {}) => { const K = convoy(s0, 18.05, 1.75, { look: 'night', lamps: 1.7, ...o }); F.sky({ hour: 18.05, cloud: .45, fog: .05, wet: .9, puddle: .3 }); return K; };
  S.k_blue = { t: 3, set: async () => { const K = blue(7060, { on: 2 });
    F.lens = (t) => ({ p: K.pt(t, 11 - t * 1.1, 1.85, .42), look: K.pt(t, -20, 1.85, 1.5), mm: 32, shake: .08 }); } };
  S.k_bluetop = { t: 2.4, set: async () => { const K = blue(7060, { on: 6 });
    F.lens = (t) => ({ p: K.pt(t, -30 + t * 9, 2.2, 30 - t * 2), look: K.pt(t, -29.9 + t * 9, 2.2, 0), mm: 24, roll: Math.PI / 2 - .15 + t * .12 }); } };
  S.k_blueboss = { t: 2.4, set: async () => { const K = blue(7100, { on: 6 });
    F.lens = (t) => { const b = K.boss, c = Math.cos(K.yaw(b)), n = Math.sin(K.yaw(b)), d = lerp(4.6, 6.4, t / 2.4), sd = -.9; return { p: [b.x + n * d + c * sd, b.y + .5, b.z + c * d - n * sd], look: [b.x, b.y + 1.0, b.z], mm: 34, shake: .08, focus: 4.4 }; }; } };
  S.k_bluewide = { t: 3.6, set: async () => { const K = blue(7000, { on: 8 });
    F.lens = (t) => { const u = ease(t / 3.6); return { p: K.pt(t, lerp(2, 40, u), lerp(1.8, -20, u), lerp(1.6, 22, u)), look: K.pt(t, lerp(-24, -46, u), 1.8, lerp(1.2, 0, u)), mm: 24, shake: .08 }; }; } };
  // over the river on the Setu, the truss flying past overhead
  S.k_setu = { t: 3, settle: 8, take: { sub: 14 }, set: async () => {
    at('gold', 16.95, { cloud: .3, fog: .05 }, 1.35); const l = F.lanes(/^jp/i, 2000), a = l[F.setuLane || 0], q = a.sample(a.len * .5, {}), b = l.filter((x) => x !== a).map((x) => { const n = F.near(x, q.x, q.z), y = x.sample(n[1], {}); return [x, n[0], Math.cos(y.yaw - q.yaw)]; }).filter((x) => x[2] > .9).sort((x, y) => x[1] - y[1])[0];
    F.focus(q.x, q.z, q.y); F.lampGain = 1.4; F.partR = 40; const K = F.kafila(a, b && b[1] < 6 ? b[0] : a, a.len * .5, 21, b && b[1] < 6 ? undefined : [['P', 0, 0], ['ScorpioS11', 0, -13, 0x07080a], ['Fortuner', 0, -26, 0x07080a], ['Fortuner', 0, -39, 0xf1f1ee, 'boss'], ['Scorpio', 0, -52, 0x07080a], ['ScorpioS11', 0, -65, 0x07080a], ['P', 0, -78]]);
    F.setuPair = b && [b[1], b[2]]; const side = b && b[1] < 6 ? 1.8 : 0;
    F.lens = (t) => ({ p: K.pt(t, 9 - t, side + 1.1, .7), look: K.pt(t, -12, side - .2, 3), mm: 19, shake: .8 }); } };
  // ---------- night falls ----------
  // one long move: from above the roofs at blue hour down into Boring Road, to the lamps of the black Scorpio
  S.dusk = { t: 5, settle: 8, set: async () => {
    at('night', 17.8, { cloud: .4, fog: .06, wet: .3 }, 1.9); Object.assign(F.look, { shade: [.74, .95, 1.27], light: [1.02, .99, .99], sat: 1.2, con: .38 }); F.lampGain = 1.3; F.partR = 18;
    const l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[4], s = 968, v = 8.5; F.focus(...[0, 2].map((k) => off(l, s - 45, 0, 0)[k]));
    street(l, [['ScorpioS11', 'suv', HERO, s - 9 - v * 5, -.6, v], ['Auto', 'auto', 0x2d8a3a, s - 32 - v * 5, .5, v], ['AmbyTaxi', 'car', 0xf2b20c, s - 40 - v * 5, -2.8, v], ['Auto', 'auto', 0x2d8a3a, s - 58 - v * 5, .4, v]]);
    const p = path([off(l, s + 34, -4, 40), off(l, s + 22, -2.6, 24), off(l, s + 9, -2.4, 8), off(l, s, -3.4, 1.1)]), q = path([off(l, s - 170, 0, 22), off(l, s - 110, 0, 8), off(l, s - 60, -.4, 3), off(l, s - 22, -.9, 1.7)]);
    F.lens = (t) => { const u = ease(F.clamp(t / 5, 0, 1)) * .6 + smooth(t / 5) * .4; return { p: p(u), look: q(u), mm: lerp(24, 32, u), shake: .25 }; };
  } };
  // ---------- the garage ----------
  const damage = 'http://game.local/src/vehicles/damage.js';
  const garage = async (from, colour, wreck) => {
    at('night', 19.2, { cloud: .4, wet: .75, puddle: .5, fog: .04 }, 1.35);
    const SG = G.world.sprayGarages, g = SG.list.find((o) => o.id === 'boring'), old = SG.update; F.focus(g.x, g.z, g.y); g.root.visible = true;
    const pic = F.car('ScorpioS11', 'suv', colour, { hero: true, lamps: true }), v = pic.v; pic.floor = F.floor(() => g.root); F.lampsOf(pic); pic.heads.forEach((h) => (h.size = 1.2));
    const set = (vv, speed, turn = Math.PI) => { const [x, z] = g.toWorld(0, vv); pic.set({ x, z, y: G.world.heightAt(x, z, g.y), yaw: g.yaw + turn, speed, distance: vv, steer: 0, accel: 0, braking: speed < 2 }); };
    set(from, 0); pic.show(0);
    if (wreck) { const D = await import(damage), n = Math.sin(v.yaw), c = Math.cos(v.yaw), L = v.dims.L / 2, W2 = v.dims.W / 2;
      for (const [f, r, h, nx, nr, k] of [[1, -.35, .75, -1, .15, 15], [1, .5, .8, -1, -.1, 13], [.62, 1, .8, -.2, -1, 13], [.1, 1, .9, 0, -1, 12], [.7, -1, .8, -.3, 1, 12], [-.5, -1, .85, 0, 1, 11]])
        D.queueDent(v, { x: v.x + n * L * f + c * W2 * r, y: v.y + h, z: v.z + c * L * f - n * W2 * r }, { x: n * nx + c * nr, z: c * nx - n * nr }, k);
      D.syncDents(v); for (let i = 0; i < 40; i++) D.flushDents(null, Infinity); }
    old.call(SG, 0, null, null); const on = { ready: false, sound() {}, hint() {}, renew() {}, done() {}, left() {} };
    SG.update = (dt) => old.call(SG, dt, v, on); F.undo = () => { SG.update = old; SG.abort(); g.setDoor(1); };
    return { g, pic, v, on, set, w: (u, vv, y) => { const [x, z] = g.toWorld(u, vv); return [x, g.y + y, z]; } };
  };
  S.g_in = { t: 1.8, offRoad: 'the garage and its apron', set: async () => { const k = await garage(10, HERO, true), plume = $('plume');
    F.act = (t, dt) => { const vv = lerp(11, 1.5, smooth(t / 2.4)); k.set(vv, 4); if (dt) plume.source(k.v, 'heavy', dt * 2); };
    F.lens = (t) => ({ p: k.w(-3.3, 12.6 - t * .8, .7), look: k.w(.35, 4 - t, 1.5), mm: 26, shake: .5, focus: 7 }); } };
  S.g_shut = { t: 1.2, offRoad: 'the garage and its apron', set: async () => { const k = await garage(0, HERO, true); F.act = (t) => { k.set(0, 0); if (t > 0) k.on.ready = true; };
    F.lens = (t) => ({ p: k.w(-.6, 10.2 - t * .5, .8), look: k.w(0, 4, 2.2), mm: 30, shake: .4 }); } };
  S.g_gas = { t: 2.4, offRoad: 'the garage and its apron', set: async () => { const k = await garage(0, HERO, true); let on = false; F.act = (t) => { k.set(0, 0); if (t > 0 && !on) { on = k.on.ready = true; for (let i = 0; i < 48; i++) G.world.sprayGarages.update(1 / 24); } };
    F.lens = (t) => ({ p: k.w(-6.8 + t * .9, 12.4 - t * .5, 1.0 + t * .15), look: k.w(0, 3, 3.1), mm: 25, shake: .3 }); }, settle: 2.6 };
  S.g_out = { t: 2.6, offRoad: 'the garage and its apron', set: async () => { const k = await garage(-.6, HERO, false); k.on.ready = true; F.garage = k; F.act = (t) => { const u = Math.max(0, t - .9), vv = -.6 + 2.6 * u * u; k.set(vv, 5.2 * u, 0); F.fire = { at: k.w(3.2, 12.5, 2.4), k: 34 * smooth(t, .3, 1.2), hex: 0xffe6cc }; };
    F.low = k.v;   // low beam, not full, into a lens at road height
    F.lens = (t) => ({ p: k.w(1.9, 12.4 - t * .5, .55), look: k.w(-.2, 5, 1.35), mm: 30, shake: .3 + 1.2 * smooth(t, 1.6, 2.4), focus: 8 }); }, settle: 5.2 };
  // ---------- the chase ----------
  const chase = (s, v, n = 3, o = {}) => {
    at('rain', o.hour || 19.6, { cloud: .95, rain: o.rain ?? 1, wet: 1, puddle: .8, fog: .08, wind: 6 }, o.expo || 1.95); F.partR = 60; F.spillGain = 45;
    const l = G.traffic.paths.filter((p) => p.name === 'Boring Road')[o.lane ?? 4], C = { l };
    C.hero = F.car('ScorpioS11', 'suv', HERO); C.pol = Array.from({ length: n }, (_, i) => F.car('Bolero', 'suv', 0xf1f1ee, { police: true, phase: i * 4 }));
    F.lampGain = 2.2; const hs = o.weave || ((t) => Math.sin(t * 2.1) - 1.5);   // asphalt under a car: side -4.4 to +1.3
    const put = (c, ss, side, slip = 0) => { const p = F.on(l, ss, side, c.dims.L * .6); c.set({ ...p, yaw: p.yaw + slip, speed: v, distance: ss, steer: -slip * 1.4, accel: 1, roll: slip * .35 }); };
    C.put = put; C.at = (t) => { const k = (f) => (f(t + .05) - f(t - .05)) / .1 / v; put(C.hero, s + v * t, hs(t), k(hs) * 1.5); C.pol.forEach((c, i) => { const f = (q) => hs(q - .35 - i * .25) * .25 + (i % 2 ? 1.1 : -2.85); put(c, s + v * t - (o.gap || 9) - i * 7.5 + Math.sin(t * 1.7 + i) * .7, f(t), k(f) * 1.4); }); };
    C.pt = (t, a, side, up) => V(off(l, s + v * t + a, side, up));
    F.act = (t) => { C.at(t); const h = C.hero; if (Math.abs(t - (F.moved ?? -1)) > .1) { F.moved = t; F.focus(h.x, h.z, h.y); F.part(60, true); } if (o.flash) F.sky({ flash: o.flash(t) }); if (o.key !== 0) { const p = C.pt(t, 8, 3.2, 2.6); F.fire = { at: [p.x, p.y, p.z], k: o.key || 36, hex: 0xcfe0ff }; } };
    F.moved = -1; F.act(0); return C;
  };
  F.chase = chase;
  // a patrol waits with its lamps off; the black Scorpio goes by; the beacons come on
  S.c_wait = { t: 2.8, settle: 6, take: { sub: 16 }, set: async () => { const C = chase(760, 22, 1, { hour: 19.5, key: 0, expo: 1.45 }), p = C.pol[0], l = C.l;
    p.silent = true;
    F.act = (t) => { const w = Math.max(0, t - 2.1); C.put(p, 800 + 2.6 * w * w, .9 - .5 * smooth(t, 2.1, 3)); p.set({ speed: 5.2 * w, accel: w ? 5 : 0, parked: t < 1.65 }); p.silent = t < 1.4; p.lampK = t < 1.65 ? 0 : .7; C.put(C.hero, 800 - 27 + 24 * t, -2.9);
      if (Math.abs(t - (F.moved ?? -1)) > .1) { F.moved = t; F.focus(p.x, p.z, p.y); F.part(60, true); } };
    F.moved = -1; F.act(0);
    F.lens = (t) => ({ p: off(l, 800 + 6.4 - t * .2, -1.1, .7), look: off(l, 800 - 8, -.1, 1.75), mm: 30, shake: .4 + 2.2 * Math.exp(-(((t - 1.3) / .22) ** 2)), focus: 5 }); } };
  // after the name: something waits in the dark; its lamps come on, then the ones behind it
  S.sting = { t: 3.2, settle: 6, take: { sub: 14 }, set: async () => { const C = chase(760, 22, 2, { hour: 19.6, key: 0, expo: 1.1 }), h = C.hero, l = C.l;
    F.act = (t) => { const w = Math.max(0, t - 1.75), s = 800 + 5.5 * w * w; C.put(h, s, -.9); h.set({ speed: 11 * w, accel: w ? 9 : 0, parked: t < .55 }); h.lampK = t < .55 || (t > .63 && t < .72) ? 0 : 1 + 1.6 * Math.exp(-(t - .55) * 7);
      C.pol.forEach((p, i) => { const g = Math.max(0, t - 2.1); C.put(p, 789 - i * 4 + 4 * g * g, i ? -2.8 : .8); p.set({ speed: 8 * g, accel: g ? 6 : 0, parked: t < 1.2 + i * .12 }); p.silent = t < 1.2 + i * .12; p.lampK = p.silent ? 0 : .8; });
      if (Math.abs(t - (F.moved ?? -1)) > .1) { F.moved = t; F.focus(h.x, h.z, h.y); F.part(60, true); } };
    F.moved = -1; F.act(0);
    F.lens = (t) => ({ p: off(l, 800 + 8.2 - t * .35, -.5, .62), look: off(l, 800 - 4, -.85, 1.05), mm: 32, focus: 8, shake: .25 + 3 * smooth(t, 2.0, 3) }); } };
  S.c_low = { t: 2.4, settle: 5, set: async () => { const C = chase(870, 24, 3, { gap: 8 });
    F.lens = (t) => ({ p: C.pt(t, 7.4 + t * .5, .9 + t * .4, .55 + smooth(t, .3, 2.2) * 2.5), look: C.pt(t, -8, -.3, 1.3), mm: 28, shake: 1.5, roll: Math.sin(t * 2) * .02 }); } };
  S.c_air = { t: 2.4, settle: 5, set: async () => { const C = chase(330, 25, 4, { gap: 10, expo: 3, flash: (t) => (t > 1.1 && t < 1.18) || (t > 1.26 && t < 1.4) ? .8 : 0 });
    F.lens = (t) => ({ p: C.pt(t, -52 + t * 6, -8 + t * 3.5, 17 - t * 1.6), look: C.pt(t, -4, 1, 0), mm: 30, shake: .9, roll: -.06 + t * .04 }); } };
  S.c_side = { t: 1.6, settle: 5, set: async () => { const C = chase(900, 25, 3, { gap: 9, weave: (t) => -1.3 + .25 * Math.sin(t * 3) }), base = F.act;
    F.act = (t) => { base(t); const hit = Math.exp(-(((t - .8) / .18) ** 2)); C.put(C.pol[0], 900 + 25 * t - 1.8 + t * 1.2, 1.22 - .5 * hit, -.10 * hit + .03); C.put(C.hero, 900 + 25 * t, -1.32 - .35 * smooth(t, .8, 1.2), hit * .07); if (t > .62 && t < 1.0) { const h = C.hero, p = C.pol[0]; F.sparks((h.x + p.x) / 2, h.y + .75, (h.z + p.z) / 2, Math.sin(h.yaw) * 12, Math.cos(h.yaw) * 12, 5, 4); } };
    F.lens = (t) => ({ p: C.pt(t, 4.6, -3.7 + t * .5, .62), look: C.pt(t, -1.6, -.2, 1.0), mm: 25, shake: 1.6 + 3 * Math.exp(-(((t - .85) / .2) ** 2)) }); } };
  // a patrol car goes over, in slow motion
  S.c_flip = { t: 3, settle: 5, take: { speed: .46, sub: 12 }, set: async () => { const C = chase(1000, 21, 3, { gap: 15, rain: .7 }); F.clearOf = 15; const base = F.act, T0 = .12;
    F.act = (t) => { base(t); const c = C.pol[0], u = Math.max(0, t - T0), y = Math.max(0, 6.4 * u - 4.9 * u * u);
      C.put(c, 1000 - 8 + 21 * T0 * 0 + (t < T0 ? 21 * t : 21 * T0 + 15 * u), .1 + .5 * u, 0); c.y += y; c.tumble = [-u * .9, u * .9, u * 5.2];
      C.put(C.hero, 1000 + 4 + 24 * t, -2.2, .02); if (u > .05 && u < 1.35 && y < .5) F.sparks(c.x, c.y + .3, c.z, Math.sin(c.yaw) * 10, Math.cos(c.yaw) * 10, 4, 5); C.pol[1] && C.put(C.pol[1], 1000 - 26 + 15 * t, -2.4, Math.sin(t * 3) * .10); C.pol[2] && C.put(C.pol[2], 1000 - 36 + 15 * t, .8, -.03); };
    // out on the open road: along the kerb the lens stood inside a parked auto
    F.lens = (t) => ({ p: off(C.l, 1021 + t, 1.7, .7), look: off(C.l, 1000 + 8 * t, -.3, 1.7 + .9 * smooth(t, 0, .7)), mm: 34, shake: .8 }); } };
  // the fireball behind, the red Scorpio in front
  S.c_boom = { t: 3.2, settle: 5, take: { speed: (t) => (t < .5 ? .9 : .4), sub: 8 }, set: async () => { const C = chase(980, 20, 3, { gap: 26, rain: .35 }), plume = $('plume'); let blown = false; const after = C.pol.slice();
    const wreck = F.car('Bolero', 'suv', 0xf1f1ee, { police: true }); wreck.parked = true;
    F.blaze = .16; F.dim = .15; F.undo = () => { F.blaze = F.dim = 1; $('unchar')(wreck.v); };
    F.act = (t, dt) => { C.put(C.hero, 980 + 17 * t, -2.0 + .3 * Math.sin(t * 3), .05 * Math.cos(t * 3)); C.put(wreck, 975, .1, .4); after.forEach((c, i) => { const s = 951 - i * 11.5 + (16.5 - i * .5) * t, f = (q) => lerp(.9 - i * .5, -3.3, smooth(q, 953, 966)); C.put(c, s, f(s), (f(s + .6) - f(s - .6)) / 1.2 * .8); }); wreck.set({ speed: 0, accel: 0, roll: 0, steer: .45 }); const h = C.hero; if (Math.abs(t - (F.moved ?? -1)) > .1) { F.moved = t; F.focus(h.x, h.z, h.y); F.part(60, true); }
      const u = t - .42, hop = 3.3 / 4.9, up = u < 0 ? 0 : u < hop ? 3.3 * u - 4.9 * u * u : Math.max(0, .9 * (u - hop) - 4.9 * (u - hop) ** 2), lean = Math.sin(Math.min(1, u / hop) * Math.PI);   // down on its wheels, a small bounce, well before the cut
      F.fire = u < 0 ? null : { at: [wreck.x, wreck.y + 5.5, wreck.z], k: Math.exp(-u * 2.6) * 150 + 5 * (1 + .25 * Math.sin(t * 31) + .15 * Math.sin(t * 53)) };
      stand ||= { x: wreck.x, y: wreck.y, z: wreck.z, yaw: wreck.yaw, dims: wreck.dims, type: 'suv', speed: 0, variant: 'Bolero', debrisTint: 0xb9b8b2 };
      if (u >= 0) { wreck.y += up; wreck.tumble = [-.12 * lean, 0, .2 * lean]; stand.y = wreck.y; if (dt) { plume.source(stand, 'wreck', dt); plume.source(stand, 'wreck', dt); } }
      if (u >= 0 && !blown && dt) { blown = true; plume.burst(stand, 1.95); $('char')(wreck.v); for (const b of wreck.beacons || []) b.visible = false; for (const b of wreck.heads || []) b.visible = false; wreck.heads = wreck.beacons = null; G.crowd.panic(wreck.x, wreck.z, 40, wreck.v); } };
    let stand = null;
    F.lens = (t) => ({ p: off(C.l, 996 + t * 1.6, .3, 2.5), look: off(C.l, 976, 1.4 - .2 * t, 1.1), mm: 31, shake: .6 + 5 * Math.exp(-Math.max(0, t - .42) * 5) * (t > .42 ? 1 : 0) }); } };
  // ---------- Biscomaun ----------
  const roof = async (hour, expo, spot) => {
    at('gold', hour, { cloud: .3, wind: 4 }, expo); const T = G.world.tower, w = G.walker;
    G.setSceneryFocus(null); T.dive.abort(); G.hp = 100;
    const f = T.launch.foot(-1.1 - (spot?.back || 0), 0), [x, z] = T.toWorld(f.u, f.v), [a, b] = T.toWorld(0, 0), [c, d] = T.toWorld(T.launch.out.nu, T.launch.out.nv), out = [c - a, d - b], yaw = Math.atan2(...out);
    Object.assign(w, { x, z, y: G.world.walkAt(x, z, T.deck + 1.2), vx: 0, vz: 0, vy: 0, speed: 0, ground: true, yaw }); G.camS.yaw = yaw; T.dive.wear(true);
    const R = { T, w, x, z, yaw, out, p: (f, s, y) => [x + out[0] * f + out[1] * s, y, z + out[1] * f - out[0] * s], deck: T.deck };
    for (const m of T.markers) m.model.root.removeFromParent();   // the player's signpost, not the film's
    F.undo = () => { T.dive.abort(); T.dive.wear(false); F.keys = []; for (const m of T.markers) G.scene.add(m.model.root); };
    R.jump = (t0) => { let gone = false; F.act = (t) => { G.hp = 100; G.camS.yaw = yaw; G.camS.uYaw = 0; F.keys = t >= t0 && !T.dive.phase && !gone ? ['KeyW'] : []; if (T.dive.phase) gone = true; R.more?.(t); }; };
    R.jump(1e9); if (spot?.warm !== 0) await F.settle(5); F.t = 0; F.roof = R; return R;
  };
  // the breath: one small man on the highest roof, and the sun
  S.t_far = { t: 3, settle: 5, set: async () => { const R = await roof(16.7, 1.2), d = G.sun.position.clone().sub(G.sun.target.position).normalize(), h = Math.hypot(d.x, d.z), far = 95; F.clearOf = 0;
    F.lens = (t) => ({ p: [R.w.x - d.x / h * far, R.w.y + 1.9 - d.y / h * far + t * .12, R.w.z - d.z / h * far], look: [R.w.x, R.w.y + 1.7, R.w.z], mm: lerp(135, 150, t / 3), shake: .1 }); } };
  S.t_edge = { t: 3.8, settle: 5, set: async () => { const R = await roof(16.75, 1.3);
    F.lens = (t) => ({ p: R.p(-4.6 + t * .35, 1.5 - t * .5, R.deck + 1.25 + t * .35), look: R.p(6, .2, R.deck + 1.6 - t * .15), mm: 24, focus: 5, shake: .3 }); } };
  S.t_jump = { t: 2.2, settle: 5, take: { speed: .6 }, set: async () => { const R = await roof(16.75, 1.3); R.jump(.05);
    F.lens = (t) => ({ p: R.p(4.2, 3.4, R.deck + 2.2), look: [R.w.x, Math.max(R.w.y + 1, R.deck - 8), R.w.z], mm: 24, shake: .3 }); } };
  S.t_fall = { t: 3.2, settle: 0, take: { speed: .3, sub: 16 }, set: async () => { const R = await roof(16.75, 1.3); R.jump(-1); for (let i = 0; i < 90 && R.T.dive.phase !== 'fall'; i++) F.tick(1 / 60, false); for (let i = 0; i < 34; i++) F.tick(1 / 60, false); F.t = 0;
    F.lens = (t) => { const w = R.w, d = 2.5 - t * .15, k = .7 - t * .35; return { p: [w.x + R.out[0] * d + R.out[1] * k, w.y - 1.0 - t * .15, w.z + R.out[1] * d - R.out[0] * k], look: [w.x - R.out[0] * .4, w.y + .9, w.z - R.out[1] * .4], mm: 19 + t * 5, roll: .10 - t * .12, shake: 1.2 }; }; } };
  S.t_open = { t: 3, settle: 0, set: async () => { const R = await roof(16.75, 1.3); R.jump(-1); for (let i = 0; i < 90 && R.T.dive.phase !== 'fall'; i++) F.tick(1 / 60, false); for (let i = 0; i < 66; i++) F.tick(1 / 60, false); F.t = 0; let open = false;
    R.more = (t) => { if (t > .25 && !open) { open = true; window.__press('Space'); } };
    F.lens = (t) => { const w = R.w, u = smooth(t / 3), r = 7.5 + 6 * u, a = Math.PI / 2 + .1 + 1.35 * u; const f = Math.cos(a) * r, s = Math.sin(a) * r; return { p: [w.x + R.out[0] * f + R.out[1] * s, w.y + .6 + 1.6 * u, w.z + R.out[1] * f - R.out[0] * s], look: [w.x, w.y + 3.0, w.z], mm: 21, shake: .5 }; }; } };
  S.title = { t: 8.4, settle: 7, set: async () => {
    at('night', 18.35, { cloud: .35, fog: .04 }, 2.5);
    F.focus(400, 250); F.lens = move([[534, 74, 82], [560, 84, 92], [590, 96, 104]], [[325, -8, 512], [359, -8, 581]], 8.4, { mm: 24 });
  } };
  S.glide = { t: 3.4, settle: 0, set: async () => { const R = await roof(16.95, 1.35); R.jump(-1); const T = R.T; for (let i = 0; i < 90 && T.dive.phase !== 'fall'; i++) F.tick(1 / 60, false); for (let i = 0; i < 14; i++) F.tick(1 / 60, false); window.__press('Space'); for (let i = 0; i < 170; i++) F.tick(1 / 60, false); F.t = 0;
    F.lens = (t) => { const w = R.w, h = w.yaw, u = t / 3.4, r = 15 + 3 * u, a = h + Math.PI + .9 - 1.0 * u; return { p: [w.x + Math.sin(a) * r, w.y + 5.5 - 2 * u, w.z + Math.cos(a) * r], look: [w.x, w.y + 3.6, w.z], mm: 21, shake: .4 }; }; } };
  F.peek = async (name, times = [0, .5, 1], settle = 3) => {
    await F.cast();
    const s = S[name]; await s.set(); F.t = 0; await F.settle(s.settle ?? settle);
    const out = []; for (const k of times) out.push(await F.still(name + '-' + Math.round(k * 100), k * s.t * .98));
    return out;
  };
  // The near houses are built a few milliseconds a frame. Shooting before the last one stands films it without its
  // shops, or halfway through its cross-fade.
  F.built = async (most = 30) => {
    const count = () => { let n = 0; G.scene.traverse((o) => { if (o.name.startsWith('houses ')) n++; }); return n; };
    let last = -1, still = 0; const from = performance.now();
    while (still < 3 && performance.now() - from < most * 1000) { await F.settle(1); const n = count(); still = n && n === last ? still + 1 : 0; last = n; }
    return last;
  };
  F.shoot = async (name, o = {}) => { const s = S[name]; await F.cast(); await s.set(); F.t = 0; await F.settle(s.settle ?? 4); if (s.settle !== 0) await F.built(); return F.take(name, s.t, { ...s.take, ...o }); };
})();
