// Getting out of a car that lies on its side or its roof. The way out follows the attitude of the body:
// on its side the door that faces the sky is pushed open, he climbs out through it, sits on the sill and
// drops to the road; on its roof he comes down onto the lining and crawls out of a side door on hands and
// knees, then stands up. Every hand, knee and shoe is placed in the world on the real ground height.
import * as THREE from 'three';
import { reach } from '../people/rig.js';
import { poseHand } from '../people/hand-pose.js';
import { cabinAperture } from '../vehicles/cabin-entry.js';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const V = () => new THREE.Vector3();
const pole = V(), hand = V(), foot = V(), hip = V(), knee = V();
const seatQ = new THREE.Quaternion(), wayQ = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ');
const tmp = V(), axisX = V(), axisY = V(), axisZ = V();
const NAMES = ['Left', 'Right'], SIGN = [1, -1];
// seconds at which each part of the climb ends: door up, head out, on the sill, at the edge, on the road, standing
const SIDE = { door: .5, rise: 1.15, sill: 1.95, edge: 2.45, land: 2.9, end: 3.65 };
const ROOF = { drop: .75, stand: 1.0 };
const CRAWL_SPEED = 1.15, STRIDE = .46;

const frameOf = (v) => {
  v.body.updateWorldMatrix(true, false);
  v.body.matrixWorld.extractBasis(axisX, axisY, axisZ);
  axisX.normalize(); axisY.normalize(); axisZ.normalize();
};
const flat = (from) => { const d = Math.hypot(from.x, from.z); return d > .25 ? { x: from.x / d, z: from.z / d } : null; };

// Which way out? Returns the plan of the exit, or null when nothing beside the wreck is free.
// clear(x, z, y): ground height where a person can stand, or null.
export function planWreckExit(v, clear) {
  frameOf(v);
  const a = cabinAperture(v), seat = v.driver.position, H = v.dims.H, L = v.dims.L;
  const zP = v.doors?.size ? clamp(seat.z + .12, a.rear + .29, a.front - .32) : seat.z;
  const floor = v.rigid?.floor ?? v.y;
  const spot = (o, d, gaps) => {
    for (const gap of gaps) {
      const x = o.x + d.x * gap, z = o.z + d.z * gap, y = clear(x, z, floor);
      if (y !== null) return { x, y, z, gap };
    }
    return null;
  };
  const roofDown = axisY.y < -.55, dirs = [];
  if (!roofDown && Math.abs(axisX.y) > .5) {
    const side = Math.sign(axisX.y), yO = lerp(a.sill, H * .92, .5);
    const O = v.body.localToWorld(V().set(side * a.body, yO, zP));
    const over = flat(axisY), along = flat(axisZ);
    // over the roof edge first (the short way), over the underside, then past the nose or the tail
    if (over) dirs.push([over, H * .95 - yO], [{ x: -over.x, z: -over.z }, yO + .06]);
    if (along) dirs.push([along, L / 2 - zP], [{ x: -along.x, z: -along.z }, L / 2 + zP]);
    for (const [d, reachOut] of dirs) {
      const land = spot(O, d, [reachOut + .62, reachOut + .9, reachOut + 1.3]);
      if (land) return { kind: 'side', side, dir: d, land, edge: reachOut, yO, zP, body: a.body, sill: a.sill, end: SIDE.end + Math.max(0, reachOut - .7) * .45 };
    }
    return null;
  }
  for (const side of [-1, 1]) {
    const d = flat(tmp.copy(axisX).multiplyScalar(side));
    if (d) dirs.push([d, side, V().set(side * a.body, lerp(a.sill, H * .92, .5), v.doors?.size ? Math.min(zP, a.rear + .33) : zP)]);
  }
  // both sides blocked: out of the windscreen, or the back window
  for (const end of [1, -1]) {
    const d = flat(tmp.copy(axisZ).multiplyScalar(end));
    if (d) dirs.push([d, 0, V().set(0, H * .72, end * L * (end > 0 ? .22 : .36)), L / 2 - L * (end > 0 ? .22 : .36)]);
  }
  for (const [d, side, local, extra = 0] of dirs) {
    const O = v.body.localToWorld(local.clone());
    const land = spot(O, d, [1.45 + extra, 1.15 + extra, 1.8 + extra]);
    if (land && clear(O.x + d.x * (.6 + extra), O.z + d.z * (.6 + extra), floor, .22) !== null)
      return { kind: 'roof', side, dir: d, land, local, end: ROOF.drop + (land.gap + .55) / CRAWL_SPEED + ROOF.stand };
  }
  return null;
}

function limb(av, name, parts, point, bend, weight) {
  const b = av.bones;
  reach(b[name + parts[0]], b[name + parts[1]], b[name + parts[2]], point, bend, weight);
}
const ARM = ['Arm', 'ForeArm', 'Hand'];
const legOf = (av, i, point, bend, weight = 1) => {
  const f = av.feet[i];
  if (f?.ankle) reach(f.thigh, f.shin, f.ankle, point, bend, weight);
};

// The shoe comes down flat, its sole on the road and not through it.
function flatten(av, i, point, bend, floor, weight) {
  const f = av.feet[i];
  if (!f?.ankle || !av.sole) return;
  for (let pass = 0; pass < 3; pass++) {
    av.levelShoe(f, weight);
    const under = floor + .004 - av.soleY(i);
    if (under <= .001 || pass > 1) return;
    f.ankle.getWorldPosition(point); point.y += under; legOf(av, i, point, bend);
  }
}

// Arms that hang while he is still low are bent enough to keep the fingers off the road.
function clearHand(av, name, floor, svc, weight) {
  const wristBone = av.bones[name + 'Hand'], tipBone = av.bones[name + 'HandMiddle3'];
  if (!wristBone || !tipBone) return;
  for (let pass = 0; pass < 2; pass++) {
    tipBone.getWorldPosition(tmp); wristBone.getWorldPosition(hand);
    const under = svc.ground(tmp.x, tmp.z, floor + .6) + .03 - Math.min(tmp.y, hand.y - .02);
    if (under <= 0) return;
    hand.y += under * weight;
    av.bones[name + 'ForeArm'].getWorldPosition(pole).sub(hand); pole.y = Math.abs(pole.y) * .3;
    limb(av, name, ARM, hand, pole, 1);
  }
}

// One tick. svc: { walker, ground(x, z, y), prepare(pos, yaw, dt, scale), sound(name, x, y, z) }.
// Returns true once he stands beside the wreck.
export function stepWreckExit(j, dt, svc) {
  const { plan, pv: v } = j, w = svc.walker, av = w.av, t = j.elapsed;
  frameOf(v);
  const door = plan.side ? v.getDoor?.(plan.side) : null;
  if (door && !j.doorAsked && door.request(j, true)) { j.doorAsked = true; door.openAngle = plan.kind === 'side' ? 1.12 : 1.32; }
  if (door && j.doorAsked) {
    const was = door.angle;
    if (t > .12) door.step(dt, (angle) => plan.kind === 'side' || doorFree(door, angle, svc, v));
    if (!was && door.angle) svc.sound('hinge', v.x, v.y + 1, v.z);
  }
  const yaw = Math.atan2(plan.dir.x, plan.dir.z), scale = lerp(v.driver.scale.x, 1, smoothstep(t, .1, .9));
  v.driver.getWorldPosition(hip);
  v.body.getWorldQuaternion(seatQ);
  const done = plan.kind === 'side' ? climb(j, t, dt, svc, av, yaw, scale, door) : crawl(j, t, dt, svc, av, yaw, scale);
  // the walker stands on the ground under his hips from now on, never at the height of the wreck
  av.root.updateMatrixWorld(true);
  return done;
}

// An inverted or tilted door is stopped by the road, a kerb or a wall like any other thing.
const probe = V();
function doorFree(door, angle, svc, v) {
  for (const k of [.5, 1]) {
    door.sample(angle, k, probe);
    if (svc.solid(probe.x, probe.z, probe.y, v)) return false;
  }
  return true;
}

// Stand the rig at `at` (feet) with its axes turned by the seat's attitude, easing upright by k.
function stage(svc, av, at, yaw, scale, pitch, k) {
  svc.prepare(at, yaw, 0, scale);
  euler.set(pitch, yaw, 0);
  wayQ.setFromEuler(euler);
  av.root.quaternion.copy(seatQ).slerp(wayQ, k);
  av.root.updateMatrixWorld(true);
}

const from = V(), rim = V(), stand = V(), edge = V(), toe = [V(), V()], inside = V();
function climb(j, t, dt, svc, av, yaw, scale, door) {
  const { plan, pv: v } = j, { dir, land } = plan, extra = plan.end - SIDE.end;
  const T = { ...SIDE, edge: SIDE.edge + extra, land: SIDE.land + extra, end: plan.end };
  const lx = Math.cos(yaw), lz = -Math.sin(yaw);   // his left
  rim.copy(v.body.localToWorld(tmp.set(plan.side * plan.body, plan.yO, plan.zP)));
  const top = rim.y;
  from.copy(hip);
  // what his hips do: seat, standing in the doorway, up on straight arms, sitting on the sill, over the edge, down
  const up = smoothstep(t, .1, T.rise), push = smoothstep(t, T.rise - .1, T.sill - .3), sit = smoothstep(t, T.sill - .5, T.sill);
  const scoot = smoothstep(t, T.sill, T.edge), fall = clamp((t - T.edge) / (T.land - T.edge), 0, 1), rise = smoothstep(t, T.land + .06, T.end);
  const upright = smoothstep(t, .05, T.rise * .85);
  svc.prepare(stand.set(land.x, land.y, land.z), yaw, dt, 1);
  av.root.updateMatrixWorld(true);
  const standHip = av.bones.Hips.getWorldPosition(tmp).y - land.y;
  toe.forEach((p, i) => av.feet[i]?.ankle?.getWorldPosition(p));
  const ankle = toe[0].y - land.y;
  // standing on the pillar and the lower door inside the cabin
  hip.lerp(tmp.set(rim.x, Math.max(top - .62, v.rigid.floor + standHip * .82), rim.z), up);
  hip.y = lerp(hip.y, top + .10, push);
  hip.x += dir.x * .24 * sit; hip.z += dir.z * .24 * sit; hip.y += .04 * Math.sin(Math.PI * sit);
  edge.set(rim.x + dir.x * (plan.edge - .04), top + .06, rim.z + dir.z * (plan.edge - .04));
  hip.lerp(edge, scoot);
  if (fall > 0) {
    // off the edge: forwards at an even pace, downwards as anything falls
    const crouch = land.y + standHip * .60;
    hip.set(lerp(edge.x, land.x - dir.x * .05, fall), lerp(edge.y, crouch, fall * fall), lerp(edge.z, land.z - dir.z * .05, fall));
    hip.y = lerp(hip.y, land.y + standHip, rise);
    hip.x = lerp(hip.x, land.x, rise); hip.z = lerp(hip.z, land.z, rise);
  }
  const sitting = Math.max(1 - up, sit * (1 - smoothstep(fall, 0, .8)));
  const pitch = .34 * Math.sin(Math.PI * push) + .30 * sit * (1 - fall) + .52 * smoothstep(fall, .55, 1) * (1 - rise);
  stage(svc, av, stand, yaw, scale, 0, upright);
  av.seatPose('car', sitting, hip, pitch, 0, 0, 1);
  // feet: together on the lower side, up through the doorway one after the other, hanging, then flat on the road
  inside.set(rim.x, Math.max(v.rigid.floor + .16, hip.y - .84), rim.z);
  for (const i of [0, 1]) {
    const s = SIGN[i] * .11, lead = i ? .10 : 0;
    foot.set(inside.x + lx * s, inside.y, inside.z + lz * s);
    const lift = smoothstep(t, T.rise + .15 + lead, T.sill - .22 + lead), over = smoothstep(t, T.sill - .38 + lead, T.sill + .02 + lead);
    foot.y = lerp(foot.y, top + .22, lift);
    tmp.set(hip.x + dir.x * .52 + lx * s, hip.y - lerp(.02, .34, scoot), hip.z + dir.z * .52 + lz * s);
    foot.lerp(tmp, over);
    if (fall > 0) {
      tmp.set(toe[i].x, land.y + ankle, toe[i].z);
      // legs straighten on the way down and meet the road before the hips stop
      foot.lerp(tmp, smoothstep(fall, .1, .86));
      if (fall < 1) foot.y = Math.max(foot.y, hip.y - .86, land.y + ankle);
    }
    pole.set(dir.x, .3, dir.z);
    legOf(av, i, foot, pole, smoothstep(t, .2, .6));
    flatten(av, i, foot, pole, fall > 0 ? land.y : svc.ground(foot.x, foot.z, v.rigid.floor + .6), smoothstep(fall, .4, .9));
  }
  // hands: on both rims of the doorway, then beside him on the car's side, out for balance as he drops
  const hold = smoothstep(t, T.rise - .55, T.rise - .1) * (1 - smoothstep(t, T.sill - .15, T.sill + .1));
  const prop = smoothstep(t, T.sill - .1, T.sill + .15) * (1 - smoothstep(t, T.edge, T.edge + .18));
  for (const i of [0, 1]) {
    const s = SIGN[i], name = NAMES[i];
    pole.set(lx * s * .8 - dir.x * .5, -.2, lz * s * .8 - dir.z * .5);
    if (hold > 0) limb(av, name, ARM, hand.set(rim.x + lx * s * .33 + dir.x * .1, top + .05, rim.z + lz * s * .33 + dir.z * .1), pole, hold);
    if (prop > 0) limb(av, name, ARM, hand.set(hip.x + lx * s * .30 - dir.x * .16, top + .05, hip.z + lz * s * .30 - dir.z * .16), pole, prop);
    const air = Math.sin(Math.PI * clamp(fall * .8 + rise * .2, 0, 1)) * (t > T.edge ? 1 : 0);
    if (air > .02) {
      av.bones[name + 'Arm']?.getWorldPosition(tmp);
      limb(av, name, ARM, hand.set(tmp.x + lx * s * .34 + dir.x * .22, tmp.y - .22, tmp.z + lz * s * .34 + dir.z * .22), pole, air * .8);
    }
    if (hold + prop > .02) poseHand(av.bones, name, 'open', Math.max(hold, prop));
  }
  if (!j.landed && fall >= .98) { j.landed = true; svc.sound('land', land.x, land.y, land.z); }
  // nothing holds a door that stands on edge: it drops shut behind him
  if (door && j.doorAsked && t > T.edge) {
    door.request(j, false);
    if (door.state === 'closed' && !j.shut) { j.shut = true; svc.sound('close', rim.x, rim.y, rim.z); }
  }
  settle(svc.walker, land, yaw, hip, t >= T.land ? 1 : 0);
  return t >= T.end;
}

const start = V(), end = V();
function crawl(j, t, dt, svc, av, yaw, scale) {
  const { plan, pv: v } = j, { dir, land } = plan, lx = Math.cos(yaw), lz = -Math.sin(yaw);
  const floor = v.rigid.floor, out = plan.end - ROOF.stand;
  start.copy(v.body.localToWorld(tmp.copy(plan.local)));
  start.x -= dir.x * .55; start.z -= dir.z * .55;
  end.set(land.x - dir.x * .20, 0, land.z - dir.z * .20);
  const length = Math.hypot(end.x - start.x, end.z - start.z) || 1;
  const down = smoothstep(t, .05, ROOF.drop), rise = clamp((t - out) / ROOF.stand, 0, 1);
  // eased start and stop, a steady pace between
  const run = clamp((t - ROOF.drop * .8) / (out - ROOF.drop * .8), 0, 1), k = lerp(run, smoothstep(run, 0, 1), .45), gone = k * length;
  svc.prepare(stand.set(land.x, land.y, land.z), yaw, dt, 1);
  av.root.updateMatrixWorld(true);
  const standHip = av.bones.Hips.getWorldPosition(tmp).y - land.y;
  toe.forEach((p, i) => av.feet[i]?.ankle?.getWorldPosition(p));
  const ankle = toe[0].y - land.y, scaleHip = standHip / .93;
  const at = (d, x) => tmp.set(start.x + dir.x * d + lx * x, 0, start.z + dir.z * d + lz * x);
  const lie = (p) => { p.y = svc.ground(p.x, p.z, floor + .6); return p; };
  // a kerb in the way: the hips rise over it evenly, hands and shoes are lifted before they get there
  const over = (d, x, back, front) => { let y = -1e9; for (const o of [back, 0, front / 2, front]) y = Math.max(y, lie(at(d + o, x)).y); return y; };
  const held = (key, y) => { const was = (j.held ??= {})[key] ?? y; return j.held[key] = was + clamp(y - was, -3 * dt, 3 * dt); };
  let mean = 0;
  for (const o of [-.1, 0, .1, .2, .3, .4]) mean += lie(at(gone + o, 0)).y / 6;
  lie(at(gone, 0)).y = mean;
  const crawlHip = tmp.y + .45 * scaleHip + .015 * Math.sin(gone / STRIDE * Math.PI * 4);
  from.copy(hip);
  hip.lerp(inside.set(tmp.x, crawlHip, tmp.z), down);
  const up1 = smoothstep(rise, .18, .95);
  hip.x = lerp(hip.x, land.x, smoothstep(rise, .1, .8)); hip.z = lerp(hip.z, land.z, smoothstep(rise, .1, .8));
  hip.y = lerp(hip.y, land.y + standHip, up1);
  const pitch = 1.36 * down * (1 - smoothstep(rise, .05, .85));
  // hanging in the belt head down, he turns over as he comes off the seat
  stage(svc, av, stand, yaw, scale, pitch, down);
  av.seatPose('car', 1 - down, hip, 0, 0, 0, 1);
  av.bones.Neck?.rotateX(-.38 * down * (1 - rise)); av.bones.Head?.rotateX(-.42 * down * (1 - rise));
  av.root.updateMatrixWorld(true);
  const ground = down * (1 - smoothstep(rise, .1, .4));
  for (const i of [0, 1]) {
    const s = SIGN[i], name = NAMES[i];
    // opposite hand and knee travel together
    const step = (phase) => { const u = gone / STRIDE + phase, n = Math.floor(u), f = clamp((u - n) / .45, 0, 1); return { d: (n - phase + smoothstep(f, 0, 1)) * STRIDE, up: run < 1 && run > 0 ? Math.sin(Math.PI * f) : 0 }; };
    const h = step(i ? .5 : 0), l = step(i ? 0 : .5);
    const reachTo = Math.min(h.d, gone + STRIDE * .5) + .52 * scaleHip, high = held(name, over(reachTo, s * .19, -.05, .3));
    hand.copy(at(reachTo, s * .19)); hand.y = high + .12 + .06 * h.up;
    if (ground > 0) { limb(av, name, ARM, hand, pole.set(lx * s * .7 - dir.x * .4, .15, lz * s * .7 - dir.z * .4), ground); poseHand(av.bones, name, 'open', ground); }
    const drag = Math.min(l.d, gone + STRIDE * .5) - STRIDE * .5 - .36 * scaleHip, sole = held(i, over(drag, s * .12, -.05, .2));
    foot.copy(at(drag, s * .12)); foot.y = sole + .09 + .05 * l.up;
    // up again: one foot comes forward under him, then the other
    const plant = smoothstep(rise, i ? .02 : .22, i ? .34 : .58);
    knee.set(toe[i].x, land.y + ankle, toe[i].z);
    foot.lerp(knee, plant); foot.y += .16 * Math.sin(Math.PI * plant);
    legOf(av, i, foot, pole.set(dir.x * lerp(.25, 1, plant), lerp(-1, .3, plant), dir.z * lerp(.25, 1, plant)), down);
    flatten(av, i, foot, pole, plant > .5 ? land.y : svc.ground(foot.x, foot.z, floor + .6), smoothstep(plant, .5, 1));
    clearHand(av, name, floor, svc, down);
  }
  if (!j.landed && t > ROOF.drop * .7) { j.landed = true; svc.sound('land', v.x, v.y, v.z); }
  settle(svc.walker, land, yaw, hip, rise);
  return t >= plan.end;
}

// Camera, crowd and police read the walker's own position: under his hips while he climbs, on the road at the end.
function settle(w, land, yaw, at, k) {
  w.x = lerp(at.x, land.x, k); w.z = lerp(at.z, land.z, k); w.y = land.y; w._px = w.x; w.yaw = yaw;
  w.vx = w.vz = w.vy = w.speed = 0; w.ground = true;
}
