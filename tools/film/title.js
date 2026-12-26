// The title's picture: the convoy stands on Marine Drive with its lamps on, the lens breathes on a closed path (tools/film/title.sh).
// Post this file to the studio (FILM_SIZE=1920x1080 FILM_Q=ultra node tools/film/studio.mjs 8912), then: return F.take('living', 17, { sub: 7 })
F.wipe();
F.at('night', 18.05, { cloud: .45, fog: .05 }, 1.75);
const K0 = 0x07080a, Wh = 0xf1f1ee, E = F.lanes(/Ganga Path eastbound/);
const K = F.kafila(E[0], E[1], 7060, 0, [['ScorpioS11', 0, 0, K0], ['Fortuner', 1, -3.2, Wh, 'boss'], ['Scorpio', 0, -9, K0], ['Fortuner', 1, -12.5, K0], ['P', 0, -18], ['ScorpioS11', 1, -21, K0], ['ScorpioS11', 0, -27, K0], ['P', 1, -30.5], ['Scorpio', 0, -37, K0], ['ScorpioS11', 1, -40, K0], ['Fortuner', 0, -48, K0], ['Scorpio', 1, -51, K0], ['P', 0, -60], ['P', 1, -63]]);
F.K = K; F.sky({ hour: 18.05, cloud: .45, fog: .05, wet: .9, puddle: .3 });
const b = K.cars[0]; F.focus(b.x, b.z, b.y); F.lampGain = 1.7; F.partR = 90;
// standing, engines running: the cars do not drift, only the beacons turn
const poses = K.cars.map((c) => ({ x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch }));
F.act = () => K.cars.forEach((c, i) => c.set({ ...poses[i], speed: 0, steer: 0, distance: 0, accel: 0, braking: false }));
F.poses = poses;
window.__expo = 1.45; F.lampGain = 2.3; Object.assign(F.look, { shade: [.76, .97, 1.26], light: [1.05, 1, .95], sat: 1.12, con: .5 });
F.sky({ hour: 18.0, cloud: .7, fog: .07, wet: 1, puddle: .6, wind: .2 }); await F.settle(8);
F.T = 16; F.lens = (t) => { const a = 2 * Math.PI * t / F.T, u = .5 - .5 * Math.cos(a), q = Math.sin(a); return { p: F.K.pt(0, 10.4 - 1.9 * u, 3.5 - .8 * u + .25 * q, 1.25 - .25 * u + .1 * q), look: F.K.pt(0, -16, -6.2 + .5 * u, 2.15 + .1 * q), mm: 27, focus: 11 }; };
