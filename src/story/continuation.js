// Act 1 resumes at any of these marks without replaying the train or awarding another introduction bonus.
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
  openKerb,
  kerbPath,
  vehicle,
  ride,
  company,
  receiveOrder,
} from './act-one-kit.js';
import { buildFoodCounter } from './sets/food-counter.js';
import { cityTransform } from '../locations/patna-junction/geo.js';
import { earnings } from './progress.js';
import { nightScenes } from './raat-ka-haadsa.js';

const family = ['raghu', 'mamaji'];

async function convoy(ctx) {
  const s = ctx.set.anchors;
  const r = person(ctx, 'raghu', s.raghuStand, 'idle'),
    m = person(ctx, 'mamaji', s.mamaStand);
  if (!ctx.vehicles.has('Bullet')) ctx.vehicle('Bullet', ctx.places.chaiStall.park);
  const seller = person(ctx, 'hawker', s.hawker, 'interact');
  ctx.clearPeople(s.counter, 5, 0.4);
  face(m, r);
  m.attach('chaiCup');
  const phone = r.attach('phone');
  const minutes = Math.round(ctx.scene.hour * 60);
  const time = (Math.floor(minutes / 60) % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0');
  phone.userData.notify({ time, notify: false });
  // Use the actual screen normal so a change to the grip cannot turn the
  // close-up into a side view of the casing.
  const centre = phone.position.clone(),
    normal = centre.clone();
  const screen = {
    frame() {
      phone.getWorldPosition(centre);
      phone.getWorldDirection(normal);
      centre.yaw = Math.atan2(normal.x, normal.z);
      return centre;
    },
  };
  await ctx.parallel(
    ctx.fade('clear', 0.3),
    ctx.shot({
      anchor: screen,
      pose: [
        [-0.52, 0.49, 0.99],
        [-0.37, 0.31, 0.66],
      ],
      look: [0, 0, 0],
      lens: 49,
      duration: 2.25,
    })
  );
  await ctx.fade('black', 0.32);
  drop(r, 'phone');
  r.play('idle');
  const fleet = ['Fortuner', 'Bolero', 'Bolero', 'Bolero', 'Scorpio', 'Innova', 'Thar', 'ScorpioS11'];
  const cars = fleet.map((model, i) =>
    vehicle(
      ctx,
      model,
      'convoy' + i,
      river(ctx, -42 - 11 * i),
      i === 0 ? 0x090a0b : i % 2 || i < 4 ? 0xe3e6e6 : 0x282a31,
      i > 0 && i < 4
    )
  );
  const lead = cars[0];
  face(r, river(ctx, -12));
  seller.lookAt(lead);
  r.lookAt(lead);
  ctx.cue('enginePass');
  const run = Promise.all(
    cars.map((v, i) => {
      v.pv.speed = 19;
      return v.drive(path(ctx, -36 - 11 * i, 174 - 11 * i), { speed: 19, stop: false, follow: false });
    })
  );
  // Keep skip cancellation attached even when the cut changes before the cars leave.
  await ctx.parallel(
    run,
    (async () => {
      await ctx.parallel(
        ctx.fade('clear', 0.25),
        ctx.shot({ pose: [riverEye(ctx, 8, 6.6, 0.94)], look: lead, duration: 3.15, lens: 37 }),
        ctx.wait(0.85).then(() => ctx.cue('patrolPass'))
      );
      await shot(ctx, riverEye(ctx, -6, 7.6, 2.4), riverEye(ctx, 20, 1.85, 1.2), 1.5, 42);
      r.pose('shock', 0.55);
      await ctx.parallel(
        shot(ctx, s.camPair, r, 1.25),
        ctx.say('raghu', 'Bahen****! Gazab bhaukal hai! Kaun hai ye?')
      );
      m.body.sip?.(0.1);
      await shot(ctx, s.camRiver, m, 0.55, 47);
      // Constituency is deliberately unnamed in the working story.
      await ctx.say('mamaji', 'Arey, ye Abhishek Rajput hai. Yahin ka Vidhayak.');
    })()
  );
  for (const v of cars) v.dispose();
  r.pose('shock', 0).pose('warm', 0.5);
  await shot(ctx, s.camCounter, r, 0.36, 44);
  await ctx.say('raghu', 'Patna mein toh kya hi izzat hogi inki!');
  m.pose('frown', 0.85);
  await shot(ctx, s.camRiver, m, .32, 48);
  await ctx.say(
    'mamaji',
    'Arey, mera ghanta izzat! Ek road toh inse banti nahi hai. Aur banti bhi hai toh do mahine baad phir toot jaati hai.'
  );
  r.lookAt(river(ctx, 70));
  await shot(ctx, s.camRiver, m, 0.5);
  await ctx.say(
    'mamaji',
    'Election ka time shuru hota nahi ki rangdaari dikhane aa jaate hain ye MLA aur neta log.'
  );
  await shot(ctx, s.camPair, m, 0.4, 37);
  await ctx.say('mamaji', 'Kahe? Kya dekh raha hai itna?');
  face(r, m);
  await shot(ctx, s.camCounter, r, .25, 45);
  await ctx.say('raghu', 'Kuch nahi Mama ji... bas aise hi.');
  await shot(ctx, s.camRiver, m, .25, 46);
  await ctx.say('mamaji', 'Chalo bhanje, ghar chalein.');
  r.lookAt(river(ctx, 80));
  ctx.clearPeople(s.counter, 6.5);
  await ctx.parallel(
    ctx.shot({ pose: [s.camPair, s.camWide], look: s.pairFocus, duration: 4, lens: 29 }),
    ctx.title({
      kicker: 'CHAPTER 1',
      text: 'Naya Shehar',
      sub: 'Apna Shehar, Apna Raaj',
      hindi: 'अध्याय १ पूर्ण',
      duration: 3.8,
      place: 'low',
    })
  );
}

function riverEye(ctx, d, side, height) {
  return offset(river(ctx, d, side), 0, 0, height);
}

async function twoWeeks(ctx) {
  const s = ctx.set.anchors;
  const courtyard = offset(s.hugSpot, 1.88, -0.9, 1.5);
  const r = person(ctx, 'raghu', offset(s.hugSpot, -2, -0.25), 'carry');
  const m = person(ctx, 'mamaji', s.mamaStart, 'interact');
  r.attach('duffel', 'Spine2', { mount: 'shoulder' });
  await ctx.parallel(
    into(ctx, courtyard, offset(s.hugSpot, 0, -0.12, 1.36), 3.4, 28),
    r.moveTo(s.hugSpot, { speed: 1.1 }),
    ctx.title({ kicker: 'ACT 1  /  CHAPTER 2', text: 'Apni Kamai', sub: 'Digha · Mama ji ka ghar', duration: 3.2, place: 'low' })
  );
  await ctx.fade('black', 0.35);
  drop(r, 'duffel');
  ctx.time(16.5);
  ctx.exposure(1.55);
  const news = offset(s.hugSpot, -1.68, -0.82);
  r.place(news).play('phone');
  face(r, s.hugSpot);
  ctx.cue('phoneChime');
  r.attach('phone').userData.notify({
    from: company,
    text: 'Delivery partner application approved',
    time: '4:30',
  });
  await ctx.parallel(
    into(ctx, offset(s.hugSpot, 0.38, -0.32, 1.49), offset(news, 0.16, 0.62, 1.36), 2),
    ctx.title({ kicker: 'DO HAFTE BAAD', text: 'Digha', sub: '4:30 PM', duration: 2.5, place: 'low' })
  );
  r.pose('warm', 1);
  drop(r, 'phone');
  await ctx.parallel(
    r.moveTo(s.hugSpot, { run: true, face: m }),
    shot(ctx, courtyard, offset(s.hugSpot, 0, -0.16, 1.36), 1.2),
    ctx.say('raghu', 'MAMA JI! Kahan ho! Bhanje ki job lag gayi! Mahavir Mandir chalo!')
  );
  await m.moveTo(offset(s.hugSpot, 0, -1.65), { face: r });
  face(m, r);
  face(r, m);
  await shot(ctx, offset(s.hugSpot, 1.23, -1.28, 1.49), r, .38, 39);
  await ctx.say('raghu', 'MealMile mein delivery ka kaam mila hai. Pehli shift se pehle darshan kar lein?');
  m.pose('warm', 0.9);
  await shot(ctx, offset(s.hugSpot, 1.34, -.26, 1.49), m, .36, 42);
  await ctx.say('mamaji', 'Bilkul! Aur kaam ke liye meri bike le jaana.');
}

async function mandir(ctx) {
  await ctx.world.prepareStationSpawn?.();
  const plaza = (x, z) => {
    const p = cityTransform.toCity(x, z);
    return { ...p, y: ctx.world.walkAt(p.x, p.z, -10) };
  };
  const gate = plaza(99, -10),
    temple = plaza(114.71, -39.07);
  const r = person(ctx, 'raghu', gate),
    m = person(ctx, 'mamaji', plaza(97.8, -10));
  for (const a of [r, m, person(ctx, 'customer', plaza(104, -13)), person(ctx, 'hawker', plaza(96, -14))]) {
    face(a, temple);
    a.pose('prayer', 1).pose('lookDown', 0.38);
  }
  ctx.cue('mandirBell');
  await ctx.parallel(
    into(ctx, offset(plaza(94, 1), 0, 0, 4.6), offset(temple, 0, 0, 10), 3, 28),
    ctx.title({ text: 'Mahavir Mandir', kicker: 'PATNA JUNCTION', duration: 2.8, place: 'low' })
  );
  await shot(ctx, offset(gate, 1.45, -1.85, 1.45), offset(gate, -0.4, 0, 1.28), 0.65, 37);
  await ctx.say('raghu', 'Bas itni taaqat dena ki mehnat kar sakein. Ghar waalon ka sahara banna hai.', {
    kind: 'think',
  });
  for (const actor of [r, m]) actor.pose('prayer', 0).pose('lookDown', 0);
  ctx.cue('phoneChime');
  await ctx.parallel(r.moveTo(plaza(99, -6), { speed: 1.6 }), shot(ctx, offset(gate, -3, 4, 1.6), r, 2.8));
}

// Two different days on the riverfront. Orders require a stopped bike and a hand-off on foot.
function shift(id, hour, start, finish, label, board, who) {
  return scene(
    id,
    hour,
    ['raghu', who, 'hawker'],
    async (ctx) => {
      const end = openKerb(ctx, finish);
      const stall = river(ctx, start, 7.8);
      stall.y = ctx.world.walkAt(stall.x, stall.z, stall.y);
      const destination = river(ctx, end, 7.9);
      destination.y = ctx.world.walkAt(destination.x, destination.z, destination.y);
      // the counter's front looks at the road
      const counter = buildFoodCounter({ own: ctx.owned, scene: ctx.stage, world: ctx.world, at: { ...stall, yaw: stall.yaw - Math.PI / 2 }, ...board, company, night: hour > 17 });
      ctx.cleanup(counter.dispose);
      const flicker = ctx.tick;
      ctx.tick = (dt, time) => { flicker(dt, time); counter.tick(time); };
      const up = (p, height) => ({ ...p, y: stall.y + height });
      const pickup = { ...counter.spot(0.1, 0.98, Math.PI), y: stall.y };
      const r = person(ctx, 'raghu', offset(stall, -2.3, -3.6));
      const vendor = person(ctx, 'hawker', counter.spot(0.06, -0.62));
      const customer = person(ctx, who, destination);
      face(vendor, pickup);
      r.face(vendor, { instant: true });
      face(customer, river(ctx, end, 4));
      ctx.clearPeople(stall, 6.5, 0.6);
      await ctx.wait(0.5);
      await ctx.parallel(
        into(ctx, up(counter.spot(-1.7, 3.9), 1.62), up(counter.spot(0.02, -0.1), 1.02), 2.6, 38),
        ctx.title({
          kicker: hour < 12 ? '10:00 AM · PEHLA ORDER' : 'KUCH DIN BAAD · 6:15 PM',
          text: label,
          sub: company + ' · Pickup',
          duration: 2.5,
          place: 'low',
        })
      );
      await ctx.playable({
        mode: 'foot',
        marker: pickup,
        objective: label + ' se order lo',
        action: { label: 'F  ·  Order lo', radius: 2.1 },
      });
      // Across the counter: the vendor slides the bag over and Raghu lifts it by its handles.
      r.place(pickup);
      face(r, vendor);
      face(vendor, r);
      ctx.clearPeople(stall, 6.5);
      vendor.play('interact');
      const counterEye = up(counter.spot(-2.1, 1.95), 1.56), across = up(counter.spot(0.1, 0.26), 1.3);
      await shot(ctx, counterEye, across, 0.85, 42);
      counter.order.visible = false;
      const putAway = receiveOrder(ctx, r);
      vendor.play('idle');
      vendor.pose('warm', 0.6);
      r.pose('warm', 0.6);
      await shot(ctx, counterEye, across, 1.15, 42);
      await ctx.fade('black', 0.35);
      putAway();
      r.pose('warm', 0);
      const route = kerbPath(ctx, openKerb(ctx, start), end);
      const bike = await ride(ctx, route, 'Order pahunchao · marker par bike roko');
      await ctx.playable({
        mode: 'foot',
        marker: destination,
        objective: 'Customer ko order do',
        action: { label: 'F  ·  Deliver', radius: 2.1 },
      });
      face(r, customer);
      face(customer, r);
      ctx.clearPeople(customer, 7);
      if (Math.hypot(r.x - customer.x, r.z - customer.z) > 0.97)
        await r.moveTo(offset(customer, 0, 0.94), { face: customer });
      customer.play('interact');
      r.play('interact');
      receiveOrder(ctx, customer);
      customer.pose('warm', 0.6);
      await shot(ctx, offset(customer, 2.3, 1.8, 1.5), offset(customer, 0, 0.42, 1.27), 1.25, 38);
      ctx.cue('phoneChime');
      r.pose('warm', 0.7).play('idle');
      customer.play('idle');
      await ctx.title({
        kicker: 'ORDER DELIVERED',
        text: '₹' + earnings[id].amount,
        sub: 'Aaj ki kamai',
        duration: 2.2,
        place: 'low',
      });
      await shot(ctx, offset(bike, -2, 3, 1.4), r, 1.3);
    },
    { skippable: false }
  );
}

export const continuation = [
  scene('convoy', 8.55, [...family, 'hawker'], convoy, { set: 'chaiStall' }),
  scene('twoWeeks', 10, family, twoWeeks, { set: 'mamaHouse', exposure: 1.2 }),
  scene('mandir', 17, family.concat('customer', 'hawker'), mandir),
  shift('firstShift', 10, 28, 245, 'Digha · Nashta Ghar', { hindi: 'दीघा नाश्ता घर', latin: 'Digha Nashta Ghar' }, 'customer'),
  shift('eveningShift', 18.25, 315, 628, 'Ganga Path · Rasoi', { hindi: 'गंगा पथ रसोई', latin: 'Ganga Path Rasoi' }, 'customer2'),
  ...nightScenes,
];
