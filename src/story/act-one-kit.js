import * as THREE from 'three';
import { circleOBB, separatePedestrian } from '../core/collision.js';
import { poseHand } from '../people/hand-pose.js';
import { Owned, rbox } from './sets/kit.js';

// Raghu's employer. A made-up name: no real delivery company appears in the story.
export const company = 'MealMile';
const livery = 0x0d6b64;

export function offset(p, side, forward, up = 0) {
  const yaw = p.yaw || 0,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return { x: p.x + side * c + forward * s, y: p.y + up, z: p.z - side * s + forward * c, yaw };
}
export function face(a, b) {
  a.lookAt(b);
  a.face(b, { instant: true });
  return a;
}
export function person(ctx, id, p, clip = 'idle') {
  const a = ctx.actor(id, p);
  a.lookAt(null).pose('warm', 0).pose('shock', 0).pose('frown', 0).pose('pranam', 0).pose('prayer', 0).pose('lookDown', 0);
  a.play(clip);
  return a;
}
export function shot(ctx, from, look, duration = 1, lens = 40) {
  return ctx.shot({ pose: [from], look, duration, lens, blend: 0 });
}
export function into(ctx, from, look, duration = 1.5, lens = 40) {
  return ctx.parallel(shot(ctx, from, look, duration, lens), ctx.fade('clear', 0.55));
}
export function drop(actor, key) {
  actor.detach(key)?.userData.dispose?.();
}
export function scene(id, hour, cast, run, options = {}) {
  return {
    id,
    hour,
    cast,
    set: null,
    weather: 'clear',
    grade: 'day',
    independent: true,
    fadeIn: false,
    ...options,
    async run(ctx) {
      const owned = new Owned();
      const root = new THREE.Group();
      ctx.game.scene.add(root);
      ctx.stage = root;
      ctx.owned = owned;
      const lamps = [];
      ctx.tick = (_, time) => {
        for (const [i, m] of lamps.entries()) m.emissiveIntensity = (Math.floor(time * 7) + i) % 2 ? 3 : 0.07;
      };
      ctx.lamps = lamps;
      ctx.cleanup(() => {
        ctx.tick = null;
        ctx.afterPose = null;
        ctx.actors.get('customer')?.body.reach?.('Right', null);
        for (const a of ctx.actors.values()) {
          if (a.seated) a.leaveSeat();
          for (const name of [...a.props.keys()]) drop(a, name);
          a.pose('pranam', 0).pose('prayer', 0).pose('lookDown', 0);
        }
        for (const v of [...ctx.vehicles.values()]) if (!v.controlled) v.dispose();
        if (ctx.exitPoint) person(ctx, 'raghu', ctx.exitPoint);
        root.removeFromParent();
        owned.dispose();
        ctx.prefetch([]);
      });
      await run(ctx);
      await ctx.fade('black', 0.5);
    },
  };
}

// Sample the eastbound carriageway itself, including the curved approach to the stall.
export function river(ctx, metres = 0, lateral = 1.85) {
  const { world, places } = ctx,
    c = world.cws[0],
    p = places.chaiStall.park;
  const i = THREE.MathUtils.clamp(
    world.index.nearestOn(c, p.x, p.z) + Math.round((metres * c.n) / c.len),
    1,
    c.n - 2
  );
  return {
    x: c.x[i] + lateral * c.nx[i],
    z: c.z[i] + lateral * c.nz[i],
    y: c.elevation(i),
    yaw: Math.atan2(c.tx[i], c.tz[i]),
  };
}
export function path(ctx, start, end, lane) {
  const marks = [];
  // Several metre offsets can round to the same carriageway vertex. A
  // zero-length segment makes the minimap project onto the end immediately.
  for (let m = start; ; m = Math.min(m + 6, end)) {
    const p = river(ctx, m, lane),
      last = marks.at(-1);
    if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 0.05) marks.push(p);
    if (m === end) break;
  }
  return marks;
}

// Autos wait for fares along the kerb of Marine Drive, where the riding line of an order runs.
const standing = (ctx, p, reach) =>
  ctx.world.parked?.some((v) => Math.abs((v.y ?? p.y) - p.y) < 2 && Math.hypot(v.x - p.x, v.z - p.z) < reach);
// The nearest stretch of kerb with room to stop a motorcycle and get off it.
export function openKerb(ctx, metres, lane = 3.45) {
  for (let k = 0; k < 24; k++) {
    const at = metres + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 4;
    if (!standing(ctx, river(ctx, at, lane), 9)) return at;
  }
  return metres;
}
// The line along the kerb, moved out into the lane in time to pass whatever is parked there.
export function kerbPath(ctx, start, end, lane = 3.45, passing = 1.5) {
  const marks = [];
  for (let m = start; ; m = Math.min(m + 6, end)) {
    const blocked = [0, 7, 14].some((ahead) => standing(ctx, river(ctx, Math.min(end, m + ahead), lane), 4.5)) ||
      standing(ctx, river(ctx, Math.max(start, m - 6), lane), 4.5);
    const p = river(ctx, m, blocked ? passing : lane), last = marks.at(-1);
    if (!last || Math.hypot(last.x - p.x, last.z - p.z) > 0.05) marks.push(p);
    if (m === end) break;
  }
  return marks;
}

export function block(ctx, parent, color, w, h, d, x, y, z) {
  const mesh = new THREE.Mesh(
    ctx.owned.geo(new THREE.BoxGeometry(w, h, d)),
    ctx.owned.std({ color, roughness: 0.74 })
  );
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}
export function sign(ctx, parent, text, width, height, x, y, z, bg = '#163958') {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = Math.round((768 * height) / width);
  const g = canvas.getContext('2d');
  g.fillStyle = bg;
  g.fillRect(0, 0, 768, canvas.height);
  g.fillStyle = '#fffbdf';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = 'bold ' + Math.floor(canvas.height * 0.58) + 'px sans-serif';
  g.fillText(text, 384, canvas.height / 2, 724);
  const map = ctx.owned.tex(new THREE.CanvasTexture(canvas));
  map.colorSpace = THREE.SRGBColorSpace;
  const plate = new THREE.Mesh(ctx.owned.geo(new THREE.PlaneGeometry(width, height)), ctx.owned.basic({ map }));
  plate.position.set(x, y, z);
  parent.add(plate);
  return plate;
}
export function vehicle(ctx, model, id, at, paint, patrol = false) {
  const v = ctx.vehicle(model, at, { id, paint });
  ctx.game.police?.seatDriver?.(v.pv);
  if (patrol) {
    ctx.game.police?.markBolero?.(v.pv);
    const roof = v.pv.dims.H;
    block(ctx, v.pv.body, 0x171d21, 1.14, 0.08, 0.22, 0, roof + 0.025, -0.25);
    for (const side of [-1, 1]) {
      const color = side < 0 ? 0xee1122 : 0x113bff;
      const { material } = block(ctx, v.pv.body, color, 0.49, 0.12, 0.2, side * 0.27, roof + 0.12, -0.25);
      material.emissive.setHex(color);
      ctx.lamps.push(material);
    }
  }
  return v;
}
// Hang the parcel vertically from the receiving hand. A rigid mount on the
// wrist turns the package upside down as the customer rotates their hand.
export function receiveOrder(ctx, customer) {
  const hand = customer.body.bone('RightHandMiddle1') || customer.body.bone('RightHand');
  if (!hand) return;
  const bag = new THREE.Group();
  ctx.stage.add(bag);
  block(ctx, bag, 0xbd8047, 0.226, 0.267, 0.16, 0, -0.238, 0);
  block(ctx, bag, 0xd8a063, 0.233, 0.035, 0.162, 0, -0.12, 0);
  for (const side of [-1, 1]) {
    block(ctx, bag, 0x654835, 0.012, 0.116, 0.009, side * 0.051, -0.053, 0);
  }
  block(ctx, bag, 0x654835, 0.114, 0.012, 0.01, 0, 0.002, 0);
  sign(ctx, bag, company, 0.17, 0.048, 0, -0.228, 0.082, '#0d6b64');
  const p = offset(customer, -0.17, 0.33, 1.1);
  customer.body.reach?.('Right', new THREE.Vector3(p.x, p.y, p.z));
  ctx.afterPose = () => {
    if (customer.body.bones) poseHand(customer.body.bones, 'Right', 'handle');
    hand.getWorldPosition(bag.position);
    bag.rotation.y = customer.yaw;
  };
}
export function attachBag(ctx, bike) {
  const bag = new THREE.Group();
  bike.pv.body.add(bag);
  bag.position.set(0, 0.83, -0.55);
  // A padded insulated box: soft corners, a lid that overhangs, webbing straps with buckles and a reflective band.
  const pad = (color, w, h, d, r, x, y, z, more) => {
    const mesh = new THREE.Mesh(ctx.owned.geo(rbox(w, h, d, r, 4)), ctx.owned.std({ color, roughness: 0.82, ...more }));
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    bag.add(mesh);
  };
  pad(livery, 0.46, 0.41, 0.42, 0.035, 0, 0.205, 0);
  pad(0x0a544f, 0.482, 0.085, 0.442, 0.032, 0, 0.418, 0);
  pad(0x15191b, 0.468, 0.03, 0.428, 0.012, 0, 0.018, 0);
  pad(0xc9d3d4, 0.464, 0.026, 0.424, 0.006, 0, 0.1, 0, { roughness: 0.35, metalness: 0.35 });
  for (const side of [-1, 1]) {
    pad(0x1b1f20, 0.032, 0.452, 0.45, 0.01, 0.172 * side, 0.236, 0);
    pad(0x2b3032, 0.046, 0.05, 0.016, 0.006, 0.172 * side, 0.3, -0.228);
  }
  sign(ctx, bag, company, 0.29, 0.1, 0, 0.245, -0.2145, '#0d6b64').rotation.y = Math.PI;
  for (const side of [-1, 1]) sign(ctx, bag, company, 0.3, 0.1, 0.2345 * side, 0.245, 0, '#0d6b64').rotation.y = (side * Math.PI) / 2;
}
// Prefer the kerb. If a passing auto blocks it, check beside the front and
// rear wheels, then the opposite side. Do not dismount into live traffic.
function dismount(ctx, bike) {
  const radius = ctx.game.walker.r || 0.32;
  const cars = [...ctx.story.traffic.near(bike.x, bike.z, 10), bike.pv];
  for (const side of [1, -1])
    for (const forward of [0, 0.85, -0.85]) {
      const p = offset(bike, side * 1.15, forward);
      if (separatePedestrian(p, cars, radius + 0.09)) continue;
      if (ctx.world.near(p.z).some((o) => circleOBB(p.x, p.z, radius, o, undefined, p.y))) continue;
      return p;
    }
  return null;
}
export async function ride(ctx, route, objective, { staySeated = false } = {}) {
  const start = route[0],
    next = route[1],
    goal = route.at(-1);
  const bike = ctx.vehicle(
    'Bullet',
    { ...start, yaw: Math.atan2(next.x - start.x, next.z - start.z) },
    { paint: 0x161618 }
  );
  attachBag(ctx, bike);
  const hero = ctx.actor('raghu');
  hero.lookAt(null).seat(bike, 'driver', { clip: 'ride' });
  hero.attach('helmet');
  ctx.cue('bulletStart');
  await into(ctx, offset(bike, 2.85, 3.6, 1.5), bike, 1.1);
  let exit;
  await ctx.playable({
    mode: 'drive',
    vehicle: bike,
    marker: goal,
    route,
    objective,
    radius: 5,
    until: ({ near, car }) =>
      near(goal, 5) &&
      Math.abs(car.y - goal.y) < 2 &&
      Math.abs(car.speed) < 1 &&
      (staySeated || (exit = dismount(ctx, bike))),
  });
  bike.halt();
  if (staySeated) return bike;
  hero.unseat(exit);
  drop(hero, 'helmet');
  hero.play('idle');
  return bike;
}
