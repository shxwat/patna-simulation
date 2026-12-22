import * as THREE from 'three';
import { encounterCar } from './encounter-car.js';
import { roadsideAction } from './roadside-action.js';
import { earnings } from './progress.js';
import {
  scene,
  offset,
  person,
  face,
  shot,
  into,
  drop,
  river,
  path,
  vehicle,
  ride,
  block,
  sign,
  attachBag,
  receiveOrder,
} from './act-one-kit.js';

const group = ['youth1', 'youth2', 'youth3', 'youth4'];
const family = ['raghu', 'mamaji'];
const speak = (ctx, n, text) => ctx.say(group[n - 1], text, { name: 'Ladka ' + n });
function lamp(ctx, at, intensity = 12, color = 0xffdbac) {
  const light = new THREE.PointLight(color, intensity, 10);
  light.position.set(at.x, at.y, at.z);
  ctx.stage.add(light);
}
async function lastOrder(ctx) {
  const s = ctx.set.anchors;
  const r = person(ctx, 'raghu', s.gateInside, 'interact');
  const customer = person(ctx, 'customer', s.hugSpot, 'interact');
  face(r, customer);
  face(customer, r);
  lamp(ctx, offset(s.gate, 0, 0, 3));
  const bike = ctx.vehicle('Bullet', s.cigaretteSpot, { paint: 0x161618 });
  attachBag(ctx, bike);
  const guys = group.map((id, i) =>
    person(ctx, id, offset(s.gate, -2.5 - 0.82 * i, -1.6 + 0.5 * (i % 2)), i % 2 ? 'foldArms' : 'talkIdle')
  );
  for (const a of guys) face(a, r);
  const gateCam = offset(s.gate, 0.85, -1.55, 1.44);
  const interiorCam = offset(s.hugSpot, 1.24, -0.55, 1.42);
  receiveOrder(ctx, customer);
  await ctx.parallel(
    into(ctx, interiorCam, offset(s.hugSpot, 0, 0.34, 1.3), 2.6),
    ctx.title({ kicker: 'CHAPTER 3 · 11:00 PM', text: 'Raat Ka Haadsa', sub: 'Aakhri delivery', duration: 2.5 })
  );
  await ctx.say('raghu', 'Shukriya. Good night!', { duration: 1.9 });
  await ctx.parallel(r.moveTo(s.gate), shot(ctx, gateCam, r, 1.45));
  r.attach('phone').userData.notify({
    time: '11:04',
    from: 'Zomato',
    text: 'Aaj ki kamai · ₹' + earnings.lastOrder.amount,
  });
  r.play('idle');
  r.pose('warm', 0.8);
  ctx.cue('phoneChime');
  await ctx.parallel(
    shot(ctx, gateCam, offset(s.gate, 0, 0, 1.4), 2.5, 39),
    ctx.title({ kicker: 'AAJ KI KAMAI', text: '₹' + earnings.lastOrder.amount, duration: 2.35 })
  );
  await shot(ctx, offset(s.gate, -1, -3, 1.52), guys[1], 0.7, 34);
  await speak(ctx, 1, 'Bullet leke delivery boy ka kaam kar raha hai chutiya.');
  drop(r, 'phone');
  r.pose('warm', 0);
  await shot(ctx, gateCam, offset(s.gate, 0, 0, 1.43), 0.62);
  await speak(ctx, 2, 'Oye, Bullet wale!');
  await ctx.parallel(
    r.moveTo(offset(s.cigaretteSpot, 0.97, 0)),
    shot(ctx, offset(s.gate, 0.18, -3.65, 1.44), r, 1.7, 27)
  );
  r.attach('helmet');
  r.seat(bike, 'driver');
  ctx.cue('bulletStart');
  await shot(ctx, offset(s.gate, 0.15, -3.58, 1.44), bike, 1.3, 29);
}
const encounter = 92;
async function rideHome(ctx) {
  const r = person(ctx, 'raghu', ctx.places.bulletGuide[0]);
  const route = [...ctx.places.bulletGuide, ...path(ctx, 8, encounter, 3.6)];
  const bike = await ride(ctx, route, 'Marine Drive se ghar ki taraf jaao · nishaan par dheere ruko', {
    staySeated: true,
  });
  ctx.cue('enginePass');
  await shot(ctx, offset(bike, -2, 2, 1.38), r, 0.82);
}

function equipment(ctx, actor, gun) {
  const prop = new THREE.Group();
  prop.name = gun ? 'sidearm' : 'stick';
  if (gun) {
    block(ctx, prop, 0x292729, 0.038, 0.061, 0.208, 0, 0, 0.06);
    block(ctx, prop, 0x352c27, 0.038, 0.108, 0.057, 0, -0.062, -0.015);
  } else block(ctx, prop, 0x8b552e, 0.034, 0.8, 0.034, 0, -0.25, 0);
  actor.attach(prop, 'RightHand', { position: [0, 0.079, 0], rotation: [0, 0, gun ? 0.2 : 1.12] });
}

function roadside(ctx, armed) {
  const at = armed ? encounter + 62 : encounter;
  const park = river(ctx, at, 3.6);
  const bike = ctx.vehicle('Bullet', park, { paint: 0x161618 });
  attachBag(ctx, bike);
  const r = person(ctx, 'raghu', park);
  r.seat(bike, 'driver');
  r.attach('helmet');
  const car = encounterCar(ctx, river(ctx, at - (armed ? 18 : 29), 1.62));
  const men = group.map((id, i) => {
    const actor = person(ctx, id, car);
    if (car.seats[['driver', 'passenger', 'rearRight', 'rearLeft'][i]])
      actor.seat(car, ['driver', 'passenger', 'rearRight', 'rearLeft'][i]);
    else actor.hide();
    return actor;
  });
  const tick = ctx.tick;
  // Reserve the single section of carriageway occupied by actors. Keep the
  // other lanes, opposing traffic, parked vehicles and other decks intact.
  const traffic = ctx.story.traffic,
    nearby = [];
  let check = 0;
  ctx.tick = (dt, t) => {
    tick(dt, t);
    for (const door of car.pv.doors.values()) door.step(dt);
    if ((check -= dt) > 0) return;
    check = 0.18;
    const c = Math.cos(park.yaw),
      s = Math.sin(park.yaw);
    for (const v of traffic.near(park.x, park.z, 42, nearby)) {
      if (v.parked || !v.active || Math.abs(v.y - park.y) > 2) continue;
      const dx = v.x - park.x,
        dz = v.z - park.z,
        along = dx * s + dz * c,
        side = dx * c - dz * s;
      if (along > -38 && along < 16 && side > -3.7 && side < 1.9) traffic.hide(v);
    }
  };
  lamp(ctx, offset(park, -2, 4, 4), 26, 0xffdea9);
  return { bike, r, car, men, park, at };
}
async function approach(ctx, cast, armed) {
  const { car, men, r, park } = cast;
  for (const d of car.pv.doors.values()) d.request(ctx, true);
  await shot(ctx, offset(car, 4, -4, 1.46), car, 0.78, 32);
  const targets = [
    [-1.5, 1.7],
    [-0.32, 2.26],
    [-2.58, 2.6],
    [0.97, 2.02],
  ];
  await ctx.parallel(
    ...men.map(async (a, i) => {
      await ctx.wait(0.14 * i);
      const side = i % 2 ? 1 : -1;
      const at = offset(car, side * 1.94, i < 2 ? -0.15 : -1.25);
      a.unseat(at);
      a.show(true).place(at);
      if (armed && i >= 2) equipment(ctx, a, i === 3);
      await a.moveTo([offset(car, side * 2, -2.9), offset(park, ...targets[i])], {
        speed: armed ? 2.65 : 1.52,
        face: r,
      });
      a.lookAt(r);
    }),
    shot(ctx, offset(park, 1.76, -1.4, 1.65), men[0], 2.6, 30)
  );
  for (const d of car.pv.doors.values()) d.request(ctx, false);
  r.lookAt(men[0]);
}
async function confrontation(ctx) {
  const cast = roadside(ctx, false);
  const { r, car, men, park } = cast;
  car.pv.speed = 17;
  ctx.cue('enginePass');
  await ctx.parallel(
    into(ctx, offset(park, 2.6, 4, 1.22), car, 2.4, 30),
    car.drive(path(ctx, cast.at - 22, cast.at + 9, 1.62), { speed: 17, brake: 6.3, follow: false })
  );
  r.pose('shock', 0.8);
  await ctx.say('raghu', 'Andha hai kya!');
  await approach(ctx, cast, false);
  // The default seated target is at car-window height. The Bullet's
  // higher saddle put the rider's helmet above the top cinematic bar.
  const rider = offset(park, 0, 0, 1.42);
  await shot(ctx, offset(park, -1.4, 2.8, 1.47), rider, 0.65);
  await ctx.say('raghu', 'Bhai, dekh ke chala lo. Raat ho rahi, andhera hai bahut.');
  await shot(ctx, offset(park, 1.28, 0.4, 1.48), men[0], 0.5, 39);
  await speak(ctx, 1, 'Arey, ye toh wahi chutiya hai jo thodi der pehle mila tha.');
  men[1].play('talk');
  await shot(ctx, offset(park, -1.05, -0.82, 1.52), men[1], 0.6);
  await speak(ctx, 2, 'Main toh ye soch raha hoon, is pe Bullet lene ke paise kahan se aaye?');
  await speak(ctx, 2, 'Bata, chori ki toh nahi hai?');
  r.pose('shock', 0).pose('frown', 0.7);
  await shot(ctx, offset(park, 1.07, 1.95, 1.47), rider, 0.55, 40);
  await ctx.say(
    'raghu',
    'Kisi ki bhi ho, tujhe kya matlab? Aur main apne kaam se kaam rakhna chahta hoon. Mujhe shauk nahi hai tumse munh lagne ka.'
  );
  ctx.cue('bulletStart');
  await ctx.parallel(
    ...men.map((a, i) => a.moveTo(offset(car, i % 2 ? 1.75 : -1.75, i < 2 ? 0 : -1.35))),
    shot(ctx, offset(park, 2, -3, 1.5), car, 2)
  );
}
async function assault(ctx) {
  const cast = roadside(ctx, true);
  const { r, car, men, park } = cast;
  ctx.cue('enginePass');
  car.pv.speed = 11;
  await ctx.parallel(
    into(ctx, offset(park, 1.8, -2.7, 1.5), car, 1.5, 34),
    car.drive(path(ctx, cast.at - 11, cast.at + 7, 1.62), { speed: 14, accel: 7, brake: 7, follow: false })
  );
  await ctx.say('raghu', 'Bahen****! Andha hai kya!');
  r.unseat(offset(park, -0.82, 0));
  await approach(ctx, cast, true);
  face(r, men[0]);
  r.pose('shock', 0.85);
  await shot(ctx, offset(park, 1.74, -1, 1.4), men[3], 0.9);
  await roadsideAction(ctx, cast);
  for (const d of car.pv.doors.values()) d.request(ctx, true);
  ctx.cue('patrolPass');
  const jeep = vehicle(ctx, 'Bolero', 'patrol', river(ctx, cast.at - 47, -1.8), 0xe3e6e6, true);
  await ctx.parallel(
    jeep.drive(path(ctx, cast.at - 40, cast.at - 4, -1.8), { speed: 15, accel: 6, follow: false }),
    shot(ctx, offset(park, 0.9, 3, 1.5), jeep, 2),
    ...men.map(async (a, i) => {
      const side = i % 2 ? 1 : -1;
      await a.moveTo([offset(car, side * 1.8, -3), offset(car, side * 1.74, i < 2 ? 0 : -1.1)], { run: true });
      for (const key of [...a.props.keys()]) drop(a, key);
      a.seat(car, ['driver', 'passenger', 'rearRight', 'rearLeft'][i]);
    })
  );
  for (const d of car.pv.doors.values()) d.request(ctx, false);
  await ctx.wait(0.38);
  await ctx.parallel(
    car.drive(path(ctx, cast.at + 15, cast.at + 47, 1.62), { speed: 17, accel: 5, follow: false, stop: false }),
    shot(ctx, offset(park, 1.46, -3, 1.6), car, 3, 32)
  );
}
// This material belongs only to Raghu. Restore it even when skipping a scene.
function afterInjury(ctx, actor) {
  const expression = actor.body.avatar?.acting;
  if (!expression?.bruise) return;
  expression.bruise.value = 1;
  ctx.cleanup(() => {
    expression.bruise.value = 0;
  });
}
async function morning(ctx) {
  const s = ctx.set.anchors;
  // A low bench keeps both actors in the frame and supports Raghu as he drinks.
  const bench = new THREE.Group();
  ctx.stage.add(bench);
  bench.position.copy(offset(s.hugSpot, 0, 0.12));
  bench.rotation.y = s.hugSpot.yaw;
  block(ctx, bench, 0x72462d, 2, 0.09, 0.53, 0, 0.39, 0);
  for (const side of [-1, 1]) block(ctx, bench, 0x392c22, 0.11, 0.35, 0.45, side * 0.87, 0.175, 0);
  const r = person(ctx, 'raghu', s.hugSpot);
  r.seat(ctx.stage, { ...offset(s.hugSpot, 0, 0, 0.54), yaw: s.hugSpot.yaw + Math.PI });
  afterInjury(ctx, r);
  r.pose('frown', 0.8).pose('lookDown', 0.7);
  const m = person(ctx, 'mamaji', s.mamaStart, 'carry');
  const cup = m.attach('chaiCup');
  cup.userData.setSteam(false);
  // Same grip diameter as the kulhad, but a steel water tumbler.
  const [steel, water] = cup.children;
  steel.material.map?.dispose();
  steel.material.map = null;
  steel.material.color.setHex(0xd3d6db);
  steel.material.metalness = 0.82;
  steel.material.roughness = 0.26;
  water.material.color.setHex(0x89a9c1);
  // A steel thali with roti and a katori beside him.
  function dish(x, z, y, top, bottom, h, color) {
    const item = new THREE.Mesh(
      ctx.owned.geo(new THREE.CylinderGeometry(top, bottom, h, 32)),
      ctx.owned.std({ color, roughness: color === 0xc2c6ca ? 0.29 : 0.86 })
    );
    item.position.set(x, y, z);
    bench.add(item);
  }
  dish(0.6, 0, 0.454, 0.184, 0.144, 0.036, 0xc2c6ca);
  for (let i = 0; i < 3; i++) dish(0.55, 0.025, 0.476 + i * 0.006, 0.095, 0.096, 0.006, 0xd69752);
  dish(0.69, -0.04, 0.508, 0.052, 0.041, 0.07, 0xc2c6ca);
  dish(0.69, -0.04, 0.544, 0.048, 0.048, 0.003, 0xde9129);
  const courtyard = offset(s.hugSpot, 2.65, -0.58, 1.26);
  const pair = offset(s.hugSpot, 0, -0.54, 1.18);
  lamp(ctx, offset(s.hugSpot, 0.9, -0.6, 2.55), 6);
  await ctx.parallel(
    into(ctx, courtyard, pair, 3.1, 25),
    ctx.title({ kicker: 'AGLI SUBAH · 9:00 AM', text: 'Digha', duration: 2.7 }),
    m.moveTo(offset(s.hugSpot, 0.16, -0.91), { face: r, then: 'idle' })
  );
  r.lookAt(m);
  await shot(ctx, offset(s.hugSpot,1.32,.26,1.45), m, .36, 38);
  await ctx.say('mamaji', 'Uth gaya? Le, pehle paani pee.');
  const transfer = (cup.userData.transfer = {
    at: new THREE.Vector3().copy(offset(s.hugSpot, 0.09, -0.47, 1.01)),
    weight: 0,
  });
  await shot(ctx, courtyard, pair, .22, 32);
  const give = ctx.clock;
  r.pose('lookDown', 0.12);
  ctx.afterPose = () => {
    transfer.weight = THREE.MathUtils.smoothstep(ctx.clock - give, 0, 0.65);
  };
  await ctx.wait(0.72);
  m.detach('chaiCup');
  cup.name = 'chaiCup';
  r.attach(cup);
  const take = ctx.clock;
  ctx.afterPose = () => {
    transfer.weight = 1 - THREE.MathUtils.smoothstep(ctx.clock - take, 0, 0.65);
  };
  r.body.sip?.(0.76);
  await shot(ctx, offset(s.hugSpot, 1.17, -0.77, 1.18), offset(s.hugSpot, 0, -0.08, 1.14), 3.72, 41);
  ctx.afterPose = null;
  // Cut to Mamaji while the tumbler is put down. Keep it in subsequent angles.
  await shot(ctx, offset(s.hugSpot, 1.12, 0.2, 1.4), m, 0.48, 40);
  r.detach('chaiCup');
  bench.add(cup);
  cup.position.set(-0.45, 0.467, 0);
  cup.rotation.set(0, 0, 0);
  ctx.cleanup(() => cup.userData.dispose());
  await m.moveTo(offset(s.hugSpot, 0, -1.28), { face: r, keepFacing: true, speed: 0.79 });
  r.unseat({ ...offset(s.hugSpot, 0, -0.35), yaw: s.hugSpot.yaw + Math.PI });
  const uncle = () => shot(ctx, offset(s.hugSpot, 1.36, .15, 1.49), m, .26, 42);
  const nephew = () => shot(ctx, offset(s.hugSpot, 1.34, -1.58, 1.5), r, .26, 43);
  await uncle();
  await ctx.say('mamaji', 'Beta, hua kya tha kal raat? Ye chot kaise lagi?');
  await nephew();
  await ctx.say(
    'raghu',
    'Kal aakhri delivery ke baad chaar ladke mile. Pehle Bullet par taana maara, phir Marine Drive pe gaadi se raasta roka. Bahut maara, Mama ji.'
  );
  await uncle();
  await ctx.say('mamaji', 'Police ko bataya?');
  await nephew();
  await ctx.say('raghu', 'Police aayi thi. Tab tak sab bhaag gaye.');
  await uncle();
  await ctx.say('mamaji', 'Chal, Digha thana chalte hain.');
  await nephew();
  await ctx.say('raghu', 'Mama ji, rehne dijiye na. Chhodiye...');
  await uncle();
  await ctx.say('mamaji', 'Chup! Galti teri nahi hai. Police mein report likhwaenge.');
}

// A closed interior set, independent of the streamed road and building meshes.
// Its coordinates must never become a free-roam spawn.
function station(ctx) {
  const base = { ...ctx.places.mamaHouse.autoDrop, y: 55, yaw: 0 };
  const interior = ctx.stage;
  interior.position.set(base.x, base.y, base.z);
  const box = (...args) => block(ctx, interior, ...args);
  const paint = 0xd6d1b3,
    blue = 0x38545a,
    wood = 0x603925,
    iron = 0x3a4344;
  box(0x97928a, 9, 0.12, 10, 0, -0.06, 0);
  box(paint, 9, 0.12, 10, 0, 3.52, 0);
  for (const side of [-1, 1]) {
    for (const [color, h, y] of [
      [paint, 2.35, 2.325],
      [blue, 1.15, 0.575],
    ]) {
      box(color, 9, h, 0.14, 0, y, 4.8 * side);
      box(color, 0.14, h, 9.6, 4.45 * side, y, 0);
    }
    box(iron, 1.25, 2.14, 0.68, 3.33 * side, 1.07, -4.3);
    for (let i = 0; i < 5; i++) {
      box(0x6a7875, 1.18, 0.39, 0.04, 3.33 * side, 0.23 + i * 0.41, -3.94);
      box(0xc9c3aa, 0.23, 0.055, 0.07, 3.33 * side, 0.29 + i * 0.41, -3.9);
    }
    box(wood, 0.46, 0.085, 3.3, side * 3.72, 0.46, 0.85);
    for (const z of [-0.45, 2.15]) box(iron, 0.35, 0.45, 0.075, side * 3.72, 0.22, z);
    box(wood, 0.075, 1.33, 2.56, side * 4.33, 2.17, 0.75);
    for (let i = -3; i <= 3; i++) box(0x839c9d, 0.085, 1.22, 0.32, side * 4.3, 2.17, 0.75 + i * 0.35);
    for (const y of [1.85, 2.2, 2.55]) box(iron, 0.056, 0.025, 2.57, side * 4.22, y, 0.75);
  }
  sign(ctx, interior, 'दीघा थाना  •  पटना', 3.6, 0.6, 0, 2.42, -4.7);
  sign(ctx, interior, 'BIHAR POLICE', 2.25, 0.31, 0, 1.91, -4.69, '#8f3025');
  box(wood, 2.45, 0.09, 1.08, 0, 0.79, 0);
  box(0x704733, 2.34, 0.73, 0.08, 0, 0.37, 0.43);
  for (const x of [-1.12, 1.12]) box(wood, 0.09, 0.76, 1, x, 0.38, 0);
  box(iron, 0.55, 0.09, 0.57, 0, 0.435, -0.9);
  box(iron, 0.55, 0.88, 0.08, 0, 0.83, -1.16);
  for (let i = 0; i < 6; i++)
    box(i % 2 ? 0xb7945a : 0x953923, 0.38, 0.049, 0.25, 0.8 + 0.018 * (i % 2), 0.861 + 0.05 * i, -0.14);
  box(0xeee7cc, 0.45, 0.012, 0.32, 0.02, 0.843, 0);
  box(0x1e2734, 0.41, 0.14, 0.09, -0.57, 0.91, 0.35);
  sign(ctx, interior, 'थाना प्रभारी', 0.39, 0.113, -0.57, 0.91, 0.399);
  ctx.deskPhone = box(0x111517, 0.076, 0.015, 0.145, 0.4, 0.85, -0.28);
  for (const z of [-1.8, 1.5]) {
    const light = new THREE.PointLight(0xfff5df, 27, 8);
    light.position.set(0.6, 3.15, z);
    interior.add(light);
    const tube = box(0xffffff, 1.45, 0.06, 0.1, 0, 3.39, z);
    tube.material.emissive.setHex(0xffffff);
  }
  return (x, z, y = 0) => offset(base, x, z, y);
}

async function thana(ctx) {
  const at = station(ctx);
  ctx.exitPoint = ctx.places.mamaHouse.autoDrop;
  const officer = person(ctx, 'inspector', at(0, -0.92));
  officer.seat(ctx.stage, at(0, -0.92, 0.56));
  const r = person(ctx, 'raghu', at(0.62, 3.69)),
    m = person(ctx, 'mamaji', at(-0.62, 3.44));
  afterInjury(ctx, r);
  r.pose('frown', 0.74).pose('lookDown', 0.5);
  await ctx.parallel(
    into(ctx, at(2.85, 2.8, 1.72), at(0, 0.35, 1.32), 3.2, 29),
    ctx.title({ kicker: 'PATNA · 9:45 AM', text: 'Digha Police Station', duration: 2.8 }),
    r.moveTo(at(0.63, 1.46), { face: officer }),
    m.moveTo(at(-0.62, 1.3), { face: officer })
  );
  face(r, officer);
  face(m, officer);
  officer.lookAt(m);
  const reverse = (speaker = m) => shot(ctx, at(-.32, -.62, 1.54), speaker, .33, 43);
  const desk = () => shot(ctx, at(1.32, 1.2, 1.52), at(0, -0.91, 1.18), 0.55, 44);
  const police = (text) => ctx.say('inspector', text, { name: 'Daroga ji' });
  await reverse();
  await ctx.say('mamaji', 'Namaste, daroga ji.');
  await desk();
  await police('Haan, boliye. Kya hua?');
  await reverse();
  await ctx.say('mamaji', 'Kal raat Marine Drive pe chaar ladkon ne mere bhanje ko maara hai.');
  await desk();
  await police('Kaun the?');
  await reverse(r);
  await ctx.say('raghu', 'Sir, chaar ladke the. Ek Honda car thi. Gaadi ka number bhi...');
  await desk();
  officer.lookAt(r);
  await police('Naam jaante ho unka?');
  await reverse(r);
  await ctx.say('raghu', 'Nahi sir, pehli baar dekha tha.');
  await desk();
  await police('Toh bina naam-pata jaane hum kya karein?');
  await reverse();
  m.pose('frown', 1).play('talk');
  await ctx.say(
    'mamaji',
    'Daroga ji, naam-pata pata karna toh aapka kaam hai na? Maar-peet hui hai, ladke ke haath-pair dekhiye!'
  );
  m.play('idle');
  await reverse(r);
  await ctx.say('raghu', 'Ek ne rang-birangi shirt pehni thi. Ek ke haath mein bandook thi, sir.');
  await desk();
  await police('Kahan pe hua? Dhyan se dekha tha kisi ko?');
  await reverse(r);
  await ctx.say('raghu', 'Digha ki taraf. Wahi ladke delivery ke waqt bhi mile the.');
  await shot(ctx, at(1.13, -0.22, 1.41), at(0.03, -0.89, 1.12), 0.7, 44);
  officer.lookAt(null).play('phoneTalk');
  ctx.deskPhone.visible = false;
  await ctx.wait(2.3);
  officer.lookAt(m).play('sitIdle');
  ctx.deskPhone.visible = true;
  await desk();
  await police('Aap log ghar jaiye. Hum dekh lenge.');
  await reverse();
  await ctx.say('mamaji', 'Matlab? FIR nahi likhenge aap?');
  await desk();
  await police('Arey, samajhiye baat ko. Aap log apna kaam kariye. Hum dekh lenge.');
  await reverse();
  await ctx.say('mamaji', 'Humko FIR likhwani hai, daroga ji.');
  await desk();
  await police(
    'Samajh nahi aa raha hai kya? Jinke baare mein bata rahe hain, woh Vidhayak Abhishek Rajput ke bhai ke ladke hain.'
  );
  await police('Aap logon ke liye achha hai ki yahin baat khatam kar dijiye.');
  r.pose('shock', 0.88).lookAt(m);
  await reverse(r);
  await ctx.say('raghu', 'Mama ji...?');
  m.lookAt(r);
  await ctx.wait(1.1);
  await reverse();
  await ctx.say('mamaji', 'Chaliye Raghu.');
  await ctx.parallel(
    m.moveTo(at(-0.65, 4.15)),
    r.moveTo(at(0.65, 4.08)),
    shot(ctx, at(-2.92, -1.16, 1.51), at(0, 1, 1.33), 2.55, 32)
  );
  await desk();
  officer.lookAt(null).play('phoneTalk');
  ctx.deskPhone.visible = false;
  await ctx.say('inspector', 'Haan bhaiya, ho gaya. Bhej diya unko.', { name: 'Daroga ji' });
  await ctx.fade('black', 0.3);
  await ctx.title({
    kicker: 'ACT 1',
    text: 'A New Beginning',
    sub: 'A Harsh Reality',
    hindi: 'प्रथम अंक समाप्त',
    duration: 3.6,
  });
}
export const nightScenes = [
  scene('lastOrder', 23, ['raghu', 'customer', ...group], lastOrder, { set: 'mamaHouse' }),
  scene('rideHome', 23.45, ['raghu'], rideHome, { skippable: false }),
  scene('confrontation', 23.5, ['raghu', ...group], confrontation),
  scene('assault', 23.55, ['raghu', ...group], assault),
  scene('morningAfter', 9, family, morning, { set: 'mamaHouse' }),
  scene('thana', 9.75, family, thana, {
    end(ctx) {
      const p = ctx.places.mamaHouse.autoDrop;
      person(ctx, 'raghu', p);
    },
  }),
];
