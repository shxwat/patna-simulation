// The loading film: one car, one unbroken camera move, and the city changes round it from dawn to night.
// The lens is tied to the car and its path is one closed curve over the whole film, so the car stays put on every cut,
// the last frame runs into the first, and the film may stop at any moment. Shoot at 16:9: FILM_SIZE=1600x900.
(() => {
  const F = window.F, G = window.__game, S = F.S, { off, at } = F;
  const CAR = 0x07080a, LEN = F.LOAD_SHOT = 2.5, TAU = Math.PI * 2;
  const road = (name, i = 0) => G.traffic.paths.filter((p) => p.name === name)[i] ?? F.lanes(new RegExp(name, 'i'), 300)[0];
  const long = (rx) => G.traffic.paths.filter((p) => rx.test(p.name || '')).sort((a, b) => b.len - a.len)[0];
  // the lane nearest a place, of those heading the way of (hx, hz) if given
  const near = (x, z, rx, hx = 0, hz = 0) => { let best = null; for (const l of G.traffic.paths) if (rx.test(l.name || '') && l.len > 150) { const [d, s] = F.near(l, x, z), y = l.sample(s, {}).yaw; if (Math.sin(y) * hx + Math.cos(y) * hz < 0) continue; if (!best || d < best.d) best = { d, l, s }; } return best; };
  // the same lane, going straight on where it ends at a junction
  const on = ({ l, s }) => { const e = l.sample(l.len - .5, {}), long = Object.create(l, { len: { value: l.len + 40 }, sample: { value: (m, o = {}) => { l.sample(Math.min(m, l.len - .5), o); const f = Math.max(0, m - l.len + .5); if (f) { o.x = e.x + Math.sin(e.yaw) * f; o.z = e.z + Math.cos(e.yaw) * f; } return o; } } }); return { l: long, s }; };
  // [name, look, hour, sky, exposure, speed, () => lane and metre, what else is on the road behind: [variant, type, colour, metres back, side], extra look]
  const PLACES = [
    ['l_dawn', 'dawn', 6.35, { cloud: .35, fog: .03, wind: 2 }, 1.25, 21, () => ({ l: F.lanes(/Ganga Path eastbound/)[1], s: 6900 }), [['Creta', 'suv', 0xe9e9e6, 34, 3.4]]],
    ['l_golghar', 'day', 8.4, { cloud: .3 }, 1.15, 11, () => on(near(95, -142, /./, 0, -1)), [['Auto', 'auto', 0x2d8a3a, 19, .2], ['Swift', 'hatch', 0xa3121a, 33, .1]]],
    ['l_boring', 'day', 11, { cloud: .3 }, 1.1, 12, () => ({ l: road('Boring Road', 4), s: 700 }), [['Erick', 'auto', 0xd02020, 17, .2], ['AmbyTaxi', 'car', 0xf2b20c, 29, -.2], ['Bus', 'bus', 0x2060a0, 45, .1]]],
    ['l_station', 'day', 14, { cloud: .35 }, 1.15, 12, () => ({ l: road('Patna Junction back'), s: 185 }), [['Auto', 'auto', 0x2d8a3a, 18, .3], ['Omni', 'van', 0xe8e8e4, 32, 0]]],
    ['l_setu', 'gold', 15.9, { cloud: .3, fog: .03 }, 1.25, 20, () => { const l = F.lanes(/^jp/i, 2000)[0]; return { l, s: l.len * .5 }; }, [['Innova', 'suv', 0x9aa0a4, 26, .1], ['Truck', 'truck', 0xd8a020, 48, 0]]],
    ['l_haat', 'gold', 16.5, { cloud: .3 }, 1.5, 12, () => near(2888, -4787, /Ashok Rajpath/), [['Auto', 'auto', 0x2d8a3a, 18, .2], ['Thar', 'suv', 0xa81216, 32, 0]]],
    ['l_dusk', 'gold', 17.15, { cloud: .4, fog: .04, wind: 3 }, 1.45, 21, () => ({ l: F.lanes(/Ganga Path eastbound/)[1], s: 7100 }), [['Scorpio', 'suv', 0x16324a, 30, 3.4], ['AmbyTaxi', 'car', 0xf2b20c, 52, 0]]],
    ['l_night', 'rain', 19.6, { cloud: .95, rain: .5, wet: 1, puddle: .6, fog: .05, wind: 5 }, 1.75, 13, () => ({ l: road('Boring Road', 4), s: 960 }), [['Auto', 'auto', 0x2d8a3a, 18, .2], ['AmbyTaxi', 'car', 0xf2b20c, 31, -.2]]],
  ];
  F.LOADING = PLACES.map((p) => p[0]);
  const TOTAL = PLACES.length * LEN;
  // where the lens sits, seen from the car: angle off its nose towards the middle of the road, distance, height
  F.loadCam = (T) => { const a = T / TOTAL * TAU; return { az: (37 + 13 * Math.sin(a)) * Math.PI / 180, r: 7.6 - .9 * Math.cos(a), up: 1.12 + .3 * Math.sin(a + 1), aim: 2.45 + .2 * Math.cos(a) }; };
  PLACES.forEach(([name, look, hour, sky, expo, v, where, others], i) => {
    S[name] = { t: LEN, settle: 7, take: { sub: 12 }, set: async () => {
      // no patrol car of the city's own drives through the picture
      const duty = window.__in('living')?.dispatch; if (duty) { duty.spawn = () => {}; for (const u of duty.pool) { u.active = false; u.model.group.visible = false; } }
      at(look, hour, sky, expo); const { l, s } = where(), a = l.sample(s, {}); F.q = { l, s }; F.focus(a.x, a.z, a.y); F.partR = 16; F.clearOf = 5;
      if (hour > 17) F.lampGain = 1.3; if (look === 'rain') F.spillGain = 9;
      const hero = F.car('Fortuner', 'suv', CAR), rest = others.map(([n, type, hex, back, side]) => Object.assign(F.car(n, type, hex), { back, side }));
      const put = (c, m, side) => { const p = F.on(l, m, side, c.dims.L * .6); c.set({ ...p, speed: v, distance: m, steer: 0, accel: .2, braking: false }); };
      F.act = (t) => { put(hero, s + v * t, 0); for (const c of rest) put(c, s + v * t - c.back + Math.sin(t * .8 + c.back) * .4, c.side); if (Math.abs(t - (F.moved ?? -9)) > .1) { F.moved = t; F.focus(hero.x, hero.z, hero.y); } };
      F.moved = -9; F.act(0);
      // the road's heading evened out over 24 m, so the lens glides where the lane has corners
      const even = (m) => { let x = 0, z = 0; for (let k = -12; k <= 12; k += 3) { const y = l.sample(m + k, {}).yaw; x += Math.cos(y); z += Math.sin(y); } return Math.atan2(z, x); };
      F.lens = (t) => {
        const c = F.loadCam(i * LEN + t), m = s + v * t, yaw = even(m), y0 = hero.y;
        // forward is (sin yaw, cos yaw), the middle of the road (-cos yaw, sin yaw)
        const f = Math.cos(c.az) * c.r, r = Math.sin(c.az) * c.r, p = [hero.x + Math.sin(yaw) * f - Math.cos(yaw) * r, y0 + c.up, hero.z + Math.cos(yaw) * f + Math.sin(yaw) * r];
        const vx = hero.x - p[0], vz = hero.z - p[2], n = Math.hypot(vx, vz);   // aim past the car, so that it stands in the right of the frame
        return { p, look: [hero.x + vz / n * c.aim, y0 + 1.28, hero.z - vx / n * c.aim], mm: 21, shake: .35 };
      };
    } };
  });
})();
