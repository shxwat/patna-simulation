import * as THREE from 'three';
import { merge, paint } from '../core/geo.js';
import { circleOBB, vehicleBox } from '../core/collision.js';
import { poseHand } from '../people/hand-pose.js';
import { RECOVERY_SECONDS } from './player.js';

// Falling from height, and the parachute. While the player is in the air here, this module owns the body,
// its pose and the camera; the ordinary walker takes over again on contact.
const G = 9.81, TERMINAL = 54;
const INFLATE = 1.05, SPAN = 10, CHORD = 3.5, LINE = 5.8, CELLS = 9;
const TRIM = 9.2, SINK = 4.6;      // m/s, hands up
const LAID = 0.79;                 // s into the clip of a knock-out he is down on his back
const WADE = 1.05, FLOAT = 1.3;    // m of water a walker stands in, and over the soles of a swimmer
const clamp = THREE.MathUtils.clamp, damp = THREE.MathUtils.damp, lerp = THREE.MathUtils.lerp, smooth = THREE.MathUtils.smoothstep;

/** Health lost by hitting the ground at `v` m/s on foot. Jumps (4.6) and low walls cost nothing. */
export const fallDamage = (v) => (v <= 9.4 ? 0 : (v - 9.4) * 8.2);

export function createSkydive(scene, world, { walker, reducedMotion = false, wind, vehicles }) {
  const canopy = buildCanopy(scene), pack = buildPack();
  scene.add(pack);
  const v = new THREE.Vector3(), offset = new THREE.Vector3(), look = new THREE.Vector3(), probe = new THREE.Vector3();
  const hipAt = new THREE.Vector3();
  const near = [], box = {}, push = {};
  let phase = '', wearing = false, onBack = false;
  let heading = 0, pitch = 0, roll = 0, swing = 0, swingV = 0, sway = 0, swayV = 0;
  let inflate = 0, brake = 0, turn = 0, forward = 0, clock = 0, scrape = 0, airtime = 0, toggles = 0;
  let dropped = 0, blend = 0, noise = null, call = null, leaping = false, takeoff = 0;
  let perch = null, skip = null, tilt = 0, bank = 0, run = null, view = 0, shed = 0, limp = false, out = 0, lain = 0;
  // altitude is what the feet have under them, height the number for the player
  const air = { altitude: 0, speed: 0, height: 0 };

  // ---------- what is underneath and beside the body ----------
  // Coming down, a pole, a trunk or the top of a garden wall is no floor: the body slides off beside it.
  const narrow = (o) => Math.min(o.hw, o.hl) < 0.35;
  function solidTop(x, z, y, landing = false) {
    let floor = world.walkAt(x, z, y);
    if (landing) perch = null;
    for (const o of world.near(z)) {
      if (!(o.top > floor) || o.top > y + 0.5 || o.broken || landing && (o === skip || narrow(o))) continue;
      if (circleOBB(x, z, 0.05, o, push)) { floor = o.top; if (landing) perch = o; }
    }
    // deep water takes him to the chest, not down to the river bed
    return landing ? Math.max(floor, floor + (world.waterDepth?.(x, z, floor) || 0) - WADE) : floor;
  }
  /** What a dropped thing comes to lie on: a surface, or the water over it. */
  const restOn = (x, z, y) => { const floor = solidTop(x, z, y); return floor + (world.waterDepth?.(x, z, floor) || 0); };
  function sidePush(x, z, y, r, out) {
    out.x = out.z = 0;
    const ground = world.terrainAt?.(x, z) ?? world.walkAt(x, z, y);
    for (const o of world.near(z)) {
      if (o === skip || o.top === undefined && y > ground + 4) continue;
      const p = circleOBB(x + out.x, z + out.z, r, o, push, y + 0.35, 1.2);
      if (p) { out.x += p.x; out.z += p.z; }
    }
    // the parapets and house walls; open water only holds back someone who is standing in it
    if (!(world.waterDepth?.(x, z) > 0)) {
      const b = world.bounds?.(x + out.x, z + out.z, r, true, x, y);
      // A block whose streets are not loaded yet is a box without a height, which would be a wall in the open sky.
      if (b && !(y > ground + 3 && world.bounds(x + out.x, z + out.z, r, true, x, 1e4))) { out.x += b.x; out.z += b.z; }
    }
    return out.x || out.z ? out : null;
  }
  // A vehicle at the body: a roof when he comes down on it, otherwise a side that pushes him away.
  function vehicleAt(x, z, y, from) {
    for (const o of vehicles(x, z, near)) {
      if (!o.dims || o === skip?.vehicle || y > o.y + o.dims.H + 0.1 || y + 1.6 < o.y) continue;
      const roof = from > o.y + o.dims.H - 0.45, p = circleOBB(x, z, roof ? 0.2 : 0.42, vehicleBox(o, box), push);
      if (p) { struck.o = o; struck.roof = roof; struck.x = p.x; struck.z = p.z; return struck; }
    }
    return null;
  }
  const struck = { o: null, roof: false, x: 0, z: 0 };

  // ---------- pack ----------
  let fitted = null;
  function wear(on) {
    wearing = on; shed = 0;
    pack.visible = on; pack.lid.visible = true;
    if (!on) { scene.add(pack); onBack = false; }
  }
  // Out of the harness: the empty pack slips off the back, drops behind him and lies there with the cloth.
  const middle = new THREE.Vector3(0, 1.24, -0.2), packFrom = new THREE.Vector3(), packTo = new THREE.Vector3(), turnFrom = new THREE.Quaternion(), turnTo = new THREE.Quaternion();
  function dropPack(floor) {
    if (!wearing) return;
    const drawn = pack.visible && onBack;
    if (drawn) { pack.updateWorldMatrix(true, false); scene.attach(pack); }
    wearing = onBack = false; shed = drawn ? 1e-4 : 0; pack.visible = drawn;
    if (!drawn) { scene.add(pack); return; }
    turnFrom.copy(pack.quaternion);
    turnTo.setFromEuler(new THREE.Euler(Math.PI / 2, heading + 0.5, 0, 'YXZ'));
    packFrom.copy(middle).multiply(pack.scale).applyQuaternion(turnFrom).add(pack.position);
    const back = limp ? 1.5 : 0.45, x = packFrom.x - Math.sin(heading) * back, z = packFrom.z - Math.cos(heading) * back;   // clear of a man who falls on his back
    packTo.set(x, (bed(x, z, floor) ?? floor) + 0.13, z);
  }
  function layPack(dt) {
    if (!shed || shed > 1) return;
    shed += dt;
    const k = Math.min(1, shed / 0.5);
    pack.quaternion.slerpQuaternions(turnFrom, turnTo, smooth(k, 0.1, 1));
    pack.position.copy(middle).multiply(pack.scale).applyQuaternion(pack.quaternion).negate();
    pack.position.x += lerp(packFrom.x, packTo.x, k); pack.position.y += lerp(packFrom.y, packTo.y, k * k); pack.position.z += lerp(packFrom.z, packTo.z, k);
  }
  // The pack rides on the spine, fitted to the body's rest pose: the pose of the moment (a stride, a dive)
  // must not decide where the harness sits. The rest pose shares the player's axes; a thigh gives its scale.
  function fitPack() {
    const spine = walker.av.bones.Spine2 || walker.av.bones.Spine1 || walker.av.bones.Spine;
    if (onBack || !wearing || !spine) return;
    const foot = walker.av.feet[0], rig = walker.av.meshes.find((m) => m.skeleton?.bones.includes(spine))?.skeleton;
    const rest = (bone) => rig?.boneInverses[rig.bones.indexOf(bone)];
    const spineRest = rest(spine), hip = rest(foot.thigh), knee = rest(foot.shin);
    if (!spineRest || !hip || !knee) return;
    walker.group.updateMatrixWorld(true);
    const at = (m) => new THREE.Vector3().setFromMatrixPosition(m), origin = (m) => at(m.clone().invert());
    const scale = at(foot.thigh.matrixWorld).distanceTo(at(foot.shin.matrixWorld)) / origin(hip).distanceTo(origin(knee));
    pack.matrix.makeScale(1 / scale, 1 / scale, 1 / scale).premultiply(spineRest);
    pack.matrix.decompose(pack.position, pack.quaternion, pack.scale);
    spine.add(pack);
    if (fitted !== walker.av) {
      fitted = walker.av;
      const body = torso(walker.av.meshes.filter((m) => m.isSkinnedMesh && m.skeleton.bones.includes(spine)), scale);
      const back = [1.1, 1.2, 1.3, 1.38].map((y) => body.back(0.08, y)).filter((z) => z !== null);
      if (back.length) body.shift = Math.min(...back) + 0.135 + 0.004;
      pack.fit(body);
    }
    onBack = true;
  }

  // ---------- phases ----------
  function begin(on) {
    phase = 'fall'; clock = 0; airtime = 0; scrape = 0;
    v.set(walker.vx, Math.min(0, walker.vy), walker.vz);
    // Stepping off is a push away from the edge, at a brisk walk at least, so the heels clear it.
    const push = 2.5 - (v.x * Math.sin(walker.yaw) + v.z * Math.cos(walker.yaw));
    if (push > 0 && push < 2.5) { v.x += Math.sin(walker.yaw) * push; v.z += Math.cos(walker.yaw) * push; }
    heading = walker.yaw; pitch = roll = swing = swingV = sway = swayV = 0;
    brake = turn = inflate = 0;
    blend = 0; call = on;
    offset.set(0, 0, 0);
    walker.gesture = null;
    walker.group.rotation.order = 'YXZ';
    leaping = false; skip = run = null; air.height = NaN; under = 0;
    // thrown off a bridge by a car, or still rolling down a slope: he goes on as he is
    limp = walker.tumble > 0; out = limp ? RECOVERY_SECONDS - walker.tumble : 0; lain = limp ? walker.tumbleFor - RECOVERY_SECONDS : 0;
    bodyAt.set(walker.x, walker.y, walker.z); keepPose(0.3);
  }
  // Going over an edge on purpose is a jump: up and out off the last step, one knee leading, so the legs pass
  // over the edge. Simply walking on would draw them through whatever the body had been standing on.
  function leap(on, dx, dz) {
    const run = Math.max(3, Math.hypot(walker.vx, walker.vz));
    begin(on);
    leaping = true; takeoff = walker.y;
    v.set(dx * run, 3.3, dz * run);
  }
  // Whatever comes next, a leap, the pull of the canopy, the ground: the pose he is in is kept here, and he moves on
  // from it. The hips are kept where they were in the world, because each phase turns the body about another point.
  const kept = new Map(), hips = new THREE.Vector3(), hipsNow = new THREE.Vector3();
  let ease = 1, easeTime = 0.3;
  // bodyAt: where he was when the pose on screen was made, which at a touchdown is a tick ago
  const bodyAt = new THREE.Vector3(), rolled = new THREE.Quaternion();
  const gone = { k: 0, legs: 0 };
  let rolling = false;
  const hipPlace = (to) => (walker.av.bones.Hips ? walker.av.bones.Hips.getWorldPosition(to) : to.copy(bodyAt)).sub(bodyAt);
  /** `roll`: the body turns over from belly to back, along its own length, instead of standing up in between. */
  function keepPose(seconds, roll = false) {
    for (const bone of Object.values(walker.av.bones)) if (bone) kept.set(bone, (kept.get(bone) || new THREE.Quaternion()).copy(bone.quaternion));
    hipPlace(hips);
    rolling = roll && !!walker.av.bones.Hips; gone.k = gone.legs = 0;
    if (rolling) walker.av.bones.Hips.getWorldQuaternion(rolled);
    ease = 0; easeTime = seconds;
  }
  /**
   * From the limbs kept above to those of this tick, k 0 .. 1. Step by step from the last one shown: where the two lie
   * nearly half a turn apart, a limb must not change its mind about the way round.
   */
  function easeLimbs(k, legs = k) {
    const part = (k - gone.k) / (1 - gone.k), legPart = (legs - gone.legs) / (1 - gone.legs);
    for (const [name, bone] of Object.entries(walker.av.bones)) {
      const from = kept.get(bone), leg = /Leg|Foot|Toe/.test(name);
      if (from && (leg ? legs : k) < 1 && !(rolling && name === 'Hips')) bone.quaternion.copy(from.slerp(bone.quaternion, leg ? legPart : part));
    }
    if (rolling && k < 1) {
      const bone = walker.av.bones.Hips;
      walker.group.updateMatrixWorld(true);
      bone.getWorldQuaternion(qa); bone.parent.getWorldQuaternion(qb);
      bone.quaternion.copy(qb.invert().multiply(rolled.slerp(qa, part)));
    }
    gone.k = Math.min(k, 0.999); gone.legs = Math.min(legs, 0.999);
  }
  /** The same for the place of the hips, once the body has been put where this tick wants it. */
  function easeHips(k) {
    if (k >= 1) return;
    walker.group.updateMatrixWorld(true);
    bodyAt.set(walker.x, walker.y, walker.z);
    walker.group.position.addScaledVector(hipsNow.subVectors(hips, hipPlace(hipsNow)), 1 - k);
  }
  function open() {
    if (phase !== 'fall' || !wearing) return false;
    phase = 'canopy'; clock = 0; inflate = 0.02; dropped = 0; toggles = 0;
    forward = Math.max(1, v.x * Math.sin(heading) + v.z * Math.cos(heading));
    keepPose(0.4); limp = false;
    canopy.show(true);
    pack.lid.visible = false;
    call?.sound('canopy', 1.25);
    return true;
  }
  // The cloth needs somewhere to lie: the height of the ground there, or null inside a wall or past a roof's edge.
  function bed(x, z, y) {
    if (sidePushFast(x, z, y + 1.3)) return null;
    for (const o of vehicles(x, z, near)) {
      if (!o.dims || Math.abs(o.speed || 0) > 0.5 || Math.abs(o.y - y) > 2 || !circleOBB(x, z, 0.1, vehicleBox(o, box), push)) continue;
      // a car that only waits in the traffic (it has a speed it wants) would drive away from under the cloth
      return o.dims.H < 1.9 && o.des === undefined ? o.y + o.dims.H : null;
    }
    const floor = restOn(x, z, y + 0.6);
    return floor < y - 1.5 ? null : floor;
  }
  function release(floor, bank = sway || turn, way = null) {
    canopy.letGo(walker, floor, heading, bank, bed, way || { x: v.x * 0.25, z: v.z * 0.25 }, way ? [hand.from, { x: way.x - Math.sin(aside) * 5.4, z: way.z - Math.cos(aside) * 5.4 }] : [hand.from]);
    dropped = 1e-4;
    dropPack(floor);
  }
  function finish() {
    phase = ''; skip = null;
    noise?.stop(); noise = null;
    const g = walker.group;
    g.position.set(walker.x, walker.y, walker.z);
    g.rotation.set(tilt, walker.yaw, bank);
    walker.airTime = 0; walker.yawRate = 0;
  }

  function touchDown(floor, o, input) {
    const fell = -v.y, level = Math.hypot(v.x, v.z), under = phase === 'canopy' && inflate > 0.75, hopped = phase === 'hop';
    walker.y = floor; walker.vy = 0; walker.ground = true;
    walker.yaw = heading;
    // carry some of the glide into a few running steps
    let keep = under ? Math.min(1, 3.6 / Math.max(level, 0.01)) : hopped ? 0.6 : 0.15, room = 9;
    // but not over the edge of the roof they have just come down on, nor into a wall
    for (let d = 0.6; d < 3.7 && level > 0.2; d += 0.6) {
      const x = walker.x + v.x / level * d, z = walker.z + v.z / level * d;
      if (floor - solidTop(x, z, floor + 0.3) > 1.5) { keep = 0; break; }
      if (sidePushFast(x, z, floor + 0.7)) { keep *= d > 1.5 ? 0.6 : 0; room = d; break; }
    }
    walker.vx = v.x * keep; walker.vz = v.z * keep; walker.speed = Math.hypot(walker.vx, walker.vz);
    const depth = world.waterDepth?.(walker.x, walker.z, floor) || 0;
    let hurt, soft = false;
    if (under) {
      // Hands up it stings and fast across the ground it stings more; only arriving in a dive does real harm.
      const hit = Math.hypot(Math.max(0, fell - 2.9), Math.max(0, level - 9.2) * 0.7);
      soft = hit < 0.35;
      hurt = soft ? 0 : 3 + hit * 5 + Math.max(0, hit - 2.4) * 3.5;
    } else hurt = fallDamage(Math.hypot(fell, hopped ? 0 : level * 0.4));
    if (depth > 0.4) hurt *= 0.45;
    walker.landTime = 0;
    walker.landWeight = clamp(fell / 7, 0.4, 1);
    if (!soft && !hopped) walker.stumble = 0.9;
    const canopyUsed = phase === 'canopy', at = { x: walker.x, z: walker.z, heading };
    // the blow comes first: a man it has knocked out does not jump down from the roof he fell on
    const fatal = !!call?.landed({ soft, hurt, fell, vehicle: o?.vehicle || null, water: depth > 0.4, canopy: canopyUsed, airtime, hop: hopped }) && !limp;
    if (fatal) { limp = true; out = input.recovery > 0 ? RECOVERY_SECONDS - input.recovery : 0; lain = 0; }
    // Out of a dive he comes down flat and rolls over on his back, head first as he fell.
    const over = fatal && pitch > 0.8;
    if (over) {
      lain = LAID; heading += Math.PI; walker.yaw = heading; pitch = roll = 0;
      if (walker._was) walker._was.yaw = heading;   // nothing to blend between the two ticks: only the frame of reference turned
    }
    const stays = o && !hopped && limp && lieOn(o, over), jumps = o && !hopped && !stays && hop(o, over);
    if (canopyUsed) {
      // From the roof of a car or a stall the cloth goes on down to the street, on the side he does not jump to.
      const keep = skip, away = Math.sin(heading - aside);
      skip = null;
      release(o ? Math.min(floor, world.walkAt(walker.x, walker.z, o.vehicle?.y ?? floor)) : floor, jumps && Math.abs(away) > 0.3 ? away : undefined, jumps ? { x: Math.sin(aside) * reach, z: Math.cos(aside) * reach } : null);
      skip = keep;
    }
    if (jumps || stays) { noise?.stop(); noise = null; return; }
    v.set(0, 0, 0);
    if (depth > 0.4 && world.waterDepth(walker.x, walker.z) > WADE + 0.05) { swim(); noise?.stop(); noise = null; return; }
    // the pose in the air runs over into the first step
    keepPose(0.34, over); tilt = pitch; bank = roll;
    if (limp) { walker.tumbleFor = RECOVERY_SECONDS + lain; walker.tumble = Math.max(0.01, RECOVERY_SECONDS + 0.01 - out); limp = false; run = null; }
    else if (canopyUsed || hopped) run = { t: 0, time: walker.speed > 1 && room > 3 ? clamp(level / 7, 0.4, 1) : 0, heading: at.heading, mx: Math.sign(input.mx), mz: Math.sign(input.mz) };
    finish();
  }
  // Nobody can stand on a car or a stall's awning in this city: he drops onto it and jumps down on the free side.
  function hop(o, over) {
    const dx = walker.x - o.x, dz = walker.z - o.z, u = dx * o.c - dz * o.s, w = dx * o.s + dz * o.c;
    let best = null, cost = Infinity;
    for (const [i, k, left] of [[1, 0, o.hw - u], [-1, 0, o.hw + u], [0, 1, o.hl - w], [0, -1, o.hl + w]]) {
      const nx = i * o.c + k * o.s, nz = -i * o.s + k * o.c, reach = Math.max(0, left) + 0.8, x = walker.x + nx * reach, z = walker.z + nz * reach;
      const y = world.walkAt(x, z, walker.y);
      let c = reach - (nx * Math.sin(heading) + nz * Math.cos(heading)) * 0.7;
      skip = o;
      if (sidePush(x, z, y, 0.4, probe) || vehicleAt(x, z, y, y)) c += 6;
      skip = null;
      if (c < cost) { cost = c; best = { nx, nz, reach, y }; }
    }
    if (best.reach > 5.5) return false;
    const up = limp ? 1.5 : 3.1, time = (up + Math.sqrt(up * up + 2 * G * Math.max(0, walker.y - best.y))) / G, speed = clamp(best.reach / Math.min(time * 0.9, 0.9), 1.6, 6);
    phase = 'hop'; skip = o; airtime = clock = 0; leaping = true; takeoff = walker.y;
    v.set(best.nx * speed + (o.vx || 0) * 0.5, up, best.nz * speed + (o.vz || 0) * 0.5);
    aside = Math.atan2(best.nx, best.nz); reach = best.reach;
    walker.ground = false;
    keepPose(over ? 0.34 : 0.22, over);
    return true;
  }
  let aside = 0, reach = 0;
  // Knocked out on a roof: he lies there lengthwise, and is carried along with it, until he comes round and jumps down.
  // From something too small to hold him he rolls off.
  const slab = { o: null, u: 0, w: 0 };
  function lieOn(o, over) {
    if (Math.min(o.hw, o.hl) < 0.6 || Math.max(o.hw, o.hl) < 1.2) return false;
    const dx = walker.x - o.x, dz = walker.z - o.z;
    slab.o = o; slab.u = dx * o.c - dz * o.s; slab.w = dx * o.s + dz * o.c;
    phase = 'out'; leaping = false; run = null; v.set(0, 0, 0);
    keepPose(0.34, over);
    return true;
  }
  function lie(dt) {
    const o = slab.o, car = o.vehicle, { x, z } = o;
    if (car?.dims) { vehicleBox(car, o); o.vx = car.vx ?? Math.sin(car.yaw) * (car.speed || 0); o.vz = car.vz ?? Math.cos(car.yaw) * (car.speed || 0); }
    // the car has been taken away from under him
    if (car && (!car.dims || Math.hypot(o.x - x, o.z - z) > 3)) { phase = 'fall'; airtime = 1; return; }
    const long = o.hl >= o.hw, axis = Math.atan2(o.s, o.c) + (long ? 0 : Math.PI / 2), off = Math.atan2(Math.sin(axis - heading), Math.cos(axis - heading));
    heading += (Math.abs(off) > Math.PI / 2 ? off - Math.sign(off) * Math.PI : off) * (1 - Math.exp(-dt * 6));
    // the roof of a car is its cabin, a little behind the middle
    const mid = car && o.hl < 2.8 ? -0.25 * o.hl : 0, room = mid ? 0.15 : Math.max(0, Math.max(o.hl, o.hw) - 1.1);
    slab.u = damp(slab.u, long ? 0 : clamp(slab.u, -room, room), 5, dt);
    slab.w = damp(slab.w, long ? clamp(slab.w, mid - room, mid + room) : 0, 5, dt);
    walker.x = o.x + slab.u * o.c + slab.w * o.s; walker.z = o.z - slab.u * o.s + slab.w * o.c;
    if (car) walker.y = car.y + car.dims.H;
    walker.yaw = heading; walker.ground = false; walker.vx = walker.vz = walker.vy = walker.speed = 0;
    pitch = damp(pitch, 0, 9, dt); roll = damp(roll, 0, 9, dt);
    if (out >= RECOVERY_SECONDS) { limp = false; blend = 0; if (!hop(o)) { keepPose(0.34); tilt = bank = 0; finish(); return; } }
    pose(dt);
  }
  /** The clip of somebody knocked out, the same one the walker plays on the street. */
  function outcold(dt) {
    const { getup } = walker.av.tpl.clips, left = RECOVERY_SECONDS - out, rise = Math.min(1.6, getup?.duration ?? 1.6, RECOVERY_SECONDS * 0.55), up = left <= rise;
    const time = up ? (1 - Math.max(0, left) / rise) * (getup?.duration ?? 1) : Math.min(LAID, out + lain);
    walker.av.move(0, dt, 'idle', 'walk2', 0, { down: [up ? 'getup' : 'knock', time], groundAt: () => walker.y, reaction: phase === 'out' ? { time, recovering: up, vx: 0, vz: 0 } : null });
  }
  /** The river has risen round somebody standing in it, or the bed fell away: he swims instead of drowning on his feet. */
  function floatOff() {
    if (phase || walker.ground === false || !(world.waterDepth?.(walker.x, walker.z, walker.y) > WADE + 0.35)) return false;
    heading = walker.yaw; pitch = roll = 0; v.set(walker.vx || 0, 0, walker.vz || 0);
    swim();
    return true;
  }
  // Out of his depth: he keeps his head up and makes for the bank, or where the player wants to go.
  const shore = { x: 0, z: 0 };
  function swim() {
    phase = 'swim'; run = null; leaping = limp = false; airtime = clock = 0;
    keepPose(0.4);
    shore.x = walker.x; shore.z = walker.z;
    for (let d = 4; d < 500; d *= 1.18) for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, x = walker.x + Math.cos(a) * d, z = walker.z + Math.sin(a) * d;
      if (world.waterDepth(x, z) < WADE * 0.7 && !world.buildingAt?.(x, z)) { shore.x = x; shore.z = z; return; }
    }
  }
  function paddle(dt, input) {
    const own = Math.hypot(input.mx, input.mz) > 0.2, far = Math.hypot(shore.x - walker.x, shore.z - walker.z);
    const want = own ? view + Math.atan2(-input.mx, input.mz) : Math.atan2(shore.x - walker.x, shore.z - walker.z);
    if (own || far > 0.5) heading += Math.atan2(Math.sin(want - heading), Math.cos(want - heading)) * (1 - Math.exp(-dt * 4));
    const pace = own ? (input.run ? 3.4 : 2.6) : far > 0.5 ? clamp(far / 20, 1.8, 6) : 0, k = 1 - Math.exp(-dt * 2.5);
    v.x += (Math.sin(heading) * pace - v.x) * k; v.z += (Math.cos(heading) * pace - v.z) * k; v.y = 0;
    walker.x += v.x * dt; walker.z += v.z * dt;
    const side = sidePush(walker.x, walker.z, walker.y, 0.4, probe);
    if (side) { walker.x += side.x; walker.z += side.z; }
    const bed = world.walkAt(walker.x, walker.z, walker.y + 0.4), depth = world.waterDepth(walker.x, walker.z, bed);
    walker.y = damp(walker.y, Math.max(bed, bed + depth - FLOAT + (reducedMotion ? 0 : Math.sin(clock * 2.6) * 0.035)), 5, dt);
    walker.yaw = heading;
    pitch = damp(pitch, 0.12, 4, dt); roll = damp(roll, 0, 4, dt);
    if (depth <= WADE) { walker.y = bed; keepPose(0.34); tilt = pitch; bank = 0; walker.ground = true; walker.vx = v.x; walker.vz = v.z; walker.vy = 0; walker.speed = Math.hypot(v.x, v.z); phase = ''; walker.airTime = 0; walker.yawRate = 0; return; }
    walker.ground = false; walker.vx = v.x; walker.vz = v.z; walker.vy = 0; walker.speed = 0;
    pose(dt);
  }
  /**
   * On the ground again: the walker has the body, and any key the player presses now counts at once. A brake or a
   * turn still held from the flare is not a wish to walk backwards; until it changes, the glide runs out in steps.
   */
  function runOut(dt, input) {
    if (!run) return;
    run.t += dt;
    const mx = Math.sign(input.mx), mz = Math.sign(input.mz);
    if (!mx && !mz) run.mx = run.mz = 0;   // let go: from here on every key is a new one
    if (mx !== run.mx || mz !== run.mz || run.mz > 0 || input.jump || run.t > ((run.mx || run.mz) ? 1.8 : run.time)) { run = null; return; }
    const go = run.t < run.time ? 1 - 0.75 * run.t / run.time : 0, off = run.heading - view;
    if (go && Math.cos(off) > 0.2) { input.mx = -Math.sin(off) * go; input.mz = Math.cos(off) * go; input.jog = true; }
    else input.mx = input.mz = 0;
  }
  /** After the walker's own pose: ease out of the one in the air. */
  function settleBody(dt) {
    if (ease >= 1 || phase) return;
    ease = Math.min(1, ease + dt / easeTime);
    const legs = smooth(ease, 0, 0.55), k = 1 - smooth(ease, 0, 0.8), g = walker.group;
    easeLimbs(smooth(ease, 0, 1), legs);
    g.rotation.x = tilt * k; g.rotation.z = bank * k;
    easeHips(legs);
    // half way between two poses the legs may be longer than either
    if (!walker.av.sole || !walker.ground) return;
    g.updateMatrixWorld(true);
    g.position.y += clamp(walker.y - Math.min(walker.av.soleY(0), walker.av.soleY(1)), 0, 0.15);
  }

  // ---------- flight ----------
  function fall(dt, input) {
    const grip = clamp(-v.y / 28, 0, 1), lean = input.mz, bank = input.mx;
    heading -= bank * grip * 1.7 * dt;
    // belly to earth; leaning forward tracks, leaning back stops the drift
    pitch = damp(pitch, limp ? 0 : lerp(0.1, 1.42, smooth(airtime, 0.32, 1.1)) + lean * 0.18 * grip, 4, dt);
    roll = damp(roll, bank * 0.42 * grip, 5, dt);
    const track = (lean > 0 ? 17 : 7) * lean * grip;
    const fx = Math.sin(heading), fz = Math.cos(heading), k = 1 - Math.exp(-dt * (0.25 + grip * 0.85));
    if (grip > 0.05) {
      v.x += (fx * track + wind()[0] * 0.5 - v.x) * k;
      v.z += (fz * track + wind()[1] * 0.5 - v.z) * k;
    }
    v.y -= G * (1 - (v.y / TERMINAL) ** 2 * (lean > 0 ? 0.9 : 1)) * dt;
    if (wearing && input.jump) open();
  }

  function glide(dt, input) {
    const before = inflate;
    inflate = Math.min(1, inflate + dt / INFLATE);
    scrape = Math.max(0, scrape - dt);
    const bite = inflate * inflate * (scrape > 0 ? 0.9 : 1);
    // both toggles down brake and flare; hands up and forward on the front risers dives
    // one press of the jump button pulls both toggles for the length of a flare
    if (input.jump && inflate > 0.95) toggles = air.altitude < 10 ? 6 : 3.2;
    toggles = Math.max(0, toggles - dt);
    // a thumb pushed sideways on the stick is never quite level
    const lean = Math.abs(input.mz) < 0.22 ? 0 : input.mz;
    const down = toggles > 0 ? 1 : clamp(-lean, 0, 1), dive = toggles > 0 ? 0 : clamp(lean, 0, 1);
    const pulled = brake;
    brake = damp(brake, down, down > brake ? 5.5 : 3.6, dt);
    turn = damp(turn, input.mx, 6.5, dt);
    heading -= turn * (lerp(1.55, 1.35, brake) + dive * 0.2) * bite * dt;
    const target = lerp(TRIM + dive * 4.6, 3.1, brake) * (scrape > 0 ? 0.3 : 1);
    forward = damp(forward, target, (down > 0 ? 0.42 : 0.95) + (1 - bite) * 1.5, dt);
    // Speed above what the brakes hold turns into lift for a moment: that is the flare. Brakes held long after it
    // is spent let him down slowly but no longer softly.
    const spent = smooth(brake, 0.75, 1) * smooth(5.6 - forward, 0, 2.2);
    let sink = SINK + dive * 4.6 - brake * 1.1 + spent * 0.9 + Math.abs(turn) * 1.5 - Math.max(0, forward - target) * 0.66;
    sink = Math.max(0.5, sink) + (scrape > 0 ? 0.6 : 0);
    const w = wind(), fx = Math.sin(heading), fz = Math.cos(heading);
    const k = 1 - Math.exp(-dt * (0.15 + 5.4 * bite)), previous = v.y;
    v.x += (fx * forward + w[0] * 0.55 - v.x) * k;
    v.z += (fz * forward + w[1] * 0.55 - v.z) * k;
    v.y -= G * (1 - bite) * dt;
    v.y += (-sink - v.y) * k;
    if (before < 0.4 && inflate >= 0.4) { swingV += reducedMotion ? 0.4 : 1.5; call?.sound('flap', 0.8); }
    // The body hangs like a pendulum: it is thrown forward by braking and outward by a turn.
    const load = clamp((v.y - previous) / dt, -8, 26);
    swingV += (-swing * 7.5 + (brake - pulled) / dt * 0.55 + load * 0.012 * (1 - inflate)) * dt; swingV *= Math.exp(-dt * 1.5);
    swayV += ((turn * 0.5 - sway) * 11) * dt; swayV *= Math.exp(-dt * 2.1);
    swing += swingV * dt; sway += swayV * dt;
    // the harness takes a moment to pull him upright out of the fall
    pitch = damp(pitch, -0.05 - swing * 0.9, lerp(1.5, 9, smooth(clock, 0, 0.5)), dt);
    roll = damp(roll, sway * 0.55, 8, dt);
  }

  function update(dt, input) {
    if (!phase) return false;
    clock += dt; airtime += dt;
    if (limp && (out += dt) >= RECOVERY_SECONDS && phase !== 'out') { limp = false; keepPose(0.3); }
    if (phase === 'out') { lie(dt); return true; }
    if (phase === 'swim') { paddle(dt, input); return true; }
    if (phase === 'canopy') glide(dt, input); else if (phase === 'fall') fall(dt, input);
    else {
      v.y -= G * dt;
      heading += Math.atan2(Math.sin(aside - heading), Math.cos(aside - heading)) * (1 - Math.exp(-dt * 7));
      pitch = damp(pitch, 0.08, 9, dt); roll = damp(roll, 0, 9, dt);
    }
    walker.x += v.x * dt; walker.z += v.z * dt;
    const wall = sidePush(walker.x, walker.z, walker.y, 0.5, probe);
    if (wall) {
      const d = Math.hypot(wall.x, wall.z) || 1, nx = wall.x / d, nz = wall.z / d, into = -(v.x * nx + v.z * nz);
      const shift = Math.min(d, 1.2);
      walker.x += nx * shift; walker.z += nz * shift;
      if (into > 0) {
        v.x += nx * into * 1.35; v.z += nz * into * 1.35;
        if (into > 3.2 && scrape <= 0) call?.bump(into);
        if (phase === 'canopy') {
          scrape = 1.1; forward *= 0.35;
          // swing round to follow the wall instead of hanging against it
          const along = Math.atan2(nx, nz);
          heading += Math.atan2(Math.sin(along - heading), Math.cos(along - heading)) * 0.35;
        }
      }
    }
    if (phase === 'canopy' && inflate > 0.7) clearTips(dt, input);
    // walk the last step so a fast fall cannot pass through a thin roof
    const step = (leaping && phase !== 'canopy' ? v.y : Math.min(0, v.y)) * dt, floor = solidTop(walker.x, walker.z, walker.y + 0.35, true), ledge = perch;
    air.altitude = Math.max(0, walker.y - floor);
    air.speed = v.length();
    {
      // Still over the roof he leaps from, the player wants to know how high that is.
      const high = leaping && airtime < 3 && phase !== 'hop' && floor > takeoff - 2.5 ? walker.y - world.terrainAt(walker.x, walker.z) : air.altitude;
      air.height = Number.isFinite(air.height) ? damp(air.height, high, 16, dt) : high;
    }
    const met = vehicleAt(walker.x, walker.z, walker.y + step, walker.y);
    walker.y += step;
    walker.yaw = heading;
    if (met && !met.roof) brush(met);
    if (met?.roof && v.y <= 0) { const o = met.o; touchDown(o.y + o.dims.H, Object.assign(vehicleBox(o, {}), { vehicle: o, vx: o.vx ?? Math.sin(o.yaw) * (o.speed || 0), vz: o.vz ?? Math.cos(o.yaw) * (o.speed || 0) }), input); }
    else if (walker.y <= floor) touchDown(floor, ledge && world.walkAt(walker.x, walker.z, floor + 0.3) < floor - 0.55 ? ledge : null, input);
    if (!phase) return true;
    walker.ground = false; walker.vx = v.x; walker.vz = v.z; walker.vy = v.y; walker.speed = 0;
    pose(dt);
    roar();
    return true;
  }

  /** The flank of a bus or a car: it shoves him aside, harder when it is moving. */
  function brush({ o, x, z }) {
    const d = Math.hypot(x, z) || 1, nx = x / d, nz = z / d;
    const into = -((v.x - Math.sin(o.yaw) * (o.speed || 0)) * nx + (v.z - Math.cos(o.yaw) * (o.speed || 0)) * nz);
    walker.x += x; walker.z += z;
    if (into <= 0) return;
    v.x += nx * into * 1.2; v.z += nz * into * 1.2;
    if (phase !== 'canopy' || scrape > 0) return;
    scrape = 1.1; forward *= 0.35;
    if (into > 3.2) call?.bump(into);
  }
  /** The wing is far wider than the man: it drifts and turns off before a tip reaches a wall. */
  function clearTips(dt, input) {
    const rx = -Math.cos(heading), rz = Math.sin(heading), y = walker.y + LINE + 0.4;
    const right = sidePushFast(walker.x + rx * 4.6, walker.z + rz * 4.6, y, 1), left = sidePushFast(walker.x - rx * 4.6, walker.z - rz * 4.6, y, 1);
    if (right === left) return;
    const away = right ? -1 : 1;
    walker.x += rx * away * 3 * dt; walker.z += rz * away * 3 * dt;
    if (Math.abs(input.mx) < 0.2) heading -= away * 0.75 * dt;
  }

  // ---------- body ----------
  const boneDir = new THREE.Vector3(), wantDir = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qr = new THREE.Quaternion();
  function aim(bone, tip, x, y, z) {
    const from = walker.av.bones[bone], to = walker.av.bones[tip];
    if (!from || !to) return;
    from.updateWorldMatrix(true, false); to.updateWorldMatrix(false, false);
    boneDir.subVectors(to.getWorldPosition(b), from.getWorldPosition(a)).normalize();
    wantDir.set(x, y, z).normalize().applyQuaternion(walker.group.quaternion);
    qr.setFromUnitVectors(boneDir, wantDir);
    from.getWorldQuaternion(qa).premultiply(qr);
    from.parent.getWorldQuaternion(qb);
    from.quaternion.copy(qb.invert().multiply(qa));
    from.updateMatrixWorld(true);
  }
  function pose(dt) {
    const g = walker.group, av = walker.av;
    g.position.set(walker.x, walker.y, walker.z);
    g.rotation.set(pitch, walker.yaw, roll);
    if (limp) outcold(dt); else av.move(0, dt, 'idle', 'walk2', 0, { lockFeet: false });
    const flutter = reducedMotion ? 0 : Math.sin(clock * 21) * 0.045 * clamp(-v.y / 30, 0, 1);
    if (limp) { /* the clip has all of him */ } else if (phase === 'swim') {
      // hands sculling just under the surface, legs treading
      for (const s of [1, -1]) {
        const n = s > 0 ? 'Left' : 'Right', sweep = Math.sin(clock * 3.4 + (s > 0 ? 0 : 0.5)), tread = Math.sin(clock * 4.2 + s * 1.57);
        aim(n + 'Arm', n + 'ForeArm', s * (0.75 + sweep * 0.2), -0.55, 0.5 - sweep * 0.25);
        aim(n + 'ForeArm', n + 'Hand', s * (0.2 + sweep * 0.5), 0.05, 0.9);
        aim(n + 'UpLeg', n + 'Leg', s * 0.2, -0.95, 0.25 + tread * 0.25);
        aim(n + 'Leg', n + 'Foot', s * 0.05, -0.9, -0.35 + tread * 0.3);
      }
    } else if (phase !== 'canopy') {
      const falling = phase === 'fall' ? 1 : 0;
      const lead = leaping ? 1 - smooth(airtime, 0.34, 0.85) : 0;
      const spread = smooth(airtime, 0.05, 0.75), trail = smooth(airtime, 0.42, 1) * falling, loose = wearing || !falling ? 0 : Math.sin(clock * 6.5) * 0.45;
      for (const s of [1, -1]) {
        const n = s > 0 ? 'Left' : 'Right', f = flutter * s, flail = loose * s;
        if (falling) {
          aim(n + 'Arm', n + 'ForeArm', s, lerp(0.75, 0.18, spread) + f + flail, -0.22);
          aim(n + 'ForeArm', n + 'Hand', s * 0.42, 0.9, lerp(0.2, -0.16, spread) + f);
        } else {   // a short hop: arms out for balance
          aim(n + 'Arm', n + 'ForeArm', s, -0.45, 0.1);
          aim(n + 'ForeArm', n + 'Hand', s * 0.55, -0.1, 0.8);
        }
        // straight down until they have dropped past what was jumped from, then trailing
        aim(n + 'UpLeg', n + 'Leg', s * lerp(0.14, 0.36, trail), -0.95 + lead * (s > 0 ? 0.35 : 0.05), lerp(s * 0.16 + 0.06, -0.3, trail) + flail * 0.6 + lead * (s > 0 ? 0.62 : -0.42));
        aim(n + 'Leg', n + 'Foot', s * lerp(0.04, 0.12, trail), lerp(-0.98, -0.55, trail), lerp(-0.16, -0.8, trail) + f + flail * 0.4 + lead * (s > 0 ? 0 : -0.5));
      }
      av.bones.Head?.rotateX(-0.5 * spread * falling);
    } else {
      const reach = smooth(clock, 0, 0.35);
      for (const s of [1, -1]) {
        const n = s > 0 ? 'Left' : 'Right';
        // turning right pulls the right toggle
        const pull = clamp(brake + Math.max(0, -s * turn) * 0.7, 0, 1);
        aim(n + 'Arm', n + 'ForeArm', s * lerp(0.55, 0.8, pull), lerp(0.8, -0.55, pull) * reach, 0.18);
        aim(n + 'ForeArm', n + 'Hand', -s * lerp(0.28, 0.1, pull), lerp(1, 0.25, pull), lerp(0.12, 0.75, pull));
        poseHand(av.bones, n, 'bar', reach);
        const kick = Math.sin(clock * 1.9 + s) * 0.05, flare = brake * 0.25;
        aim(n + 'UpLeg', n + 'Leg', s * 0.13, -0.95, 0.3 + kick + flare);
        aim(n + 'Leg', n + 'Foot', s * 0.05, -0.97, -0.24 + kick - flare * 0.6);
      }
    }
    ease = Math.min(1, ease + dt / easeTime);
    const k = smooth(ease, 0, 1);
    if (k < 1) easeLimbs(k);
    bodyAt.set(walker.x, walker.y, walker.z);
    // rotate about the middle of the body, not the soles
    const pivot = phase === 'canopy' ? 1.45 : 0.98;
    hipAt.set(0, pivot, 0).applyQuaternion(g.quaternion);
    g.position.set(walker.x - hipAt.x, walker.y + pivot - hipAt.y, walker.z - hipAt.z);
    easeHips(k);
    // pushing off: the soles leave the edge, they never sink into it
    if (leaping && airtime < 0.3 && av.sole) {
      g.updateMatrixWorld(true);
      g.position.y += Math.max(0, takeoff + 0.004 - Math.min(av.soleY(0), av.soleY(1)));
    }
  }

  // ---------- sound ----------
  function roar() {
    noise ??= call?.wind?.() || null;
    const slow = phase === 'canopy' ? 0.35 : 1;
    noise?.set(clamp((air.speed - 4) / 40, 0, 1) * slow, air.speed);
  }

  // ---------- camera ----------
  function hidden(x, y, z) {
    const r = sidePushFast(x, z, y);
    return r || y < world.walkAt(x, z, y) + 0.35;
  }
  function sidePushFast(x, z, y, wide = 0) {
    for (const o of world.near(z)) if (o.top > y - 0.2 && o !== skip && Math.min(o.hw, o.hl) >= wide && circleOBB(x, z, 0.3, o, push, y - 0.2, 0.4)) return true;
    const house = world.buildingAt?.(x, z);
    return !!house && y < world.terrainAt(x, z) + house.h + 0.3;
  }
  /** The dropped cloth and pack, also while the player has moved on in a car. */
  function tidy(dt) {
    if (!dropped) return;
    // soaked cloth soon goes under
    canopy.settle(dropped += dt * (phase === 'swim' && dropped > 2.4 ? 3 : 1)); layPack(dt);
    if (dropped > canopy.life) { dropped = 0; canopy.show(false); if (!wearing) pack.visible = false; shed = 0; }
  }
  /** Called once per drawn frame after the ordinary rig. */
  function frame(camera, camS, dt, shake) {
    view = camS.yaw + camS.uYaw;
    if (!phase || phase === 'swim' || phase === 'out') { handOver(camera, dt); return false; }
    turned.copy(camera.quaternion);
    const heading = walker.yaw;   // blended between ticks like the body
    if (phase === 'canopy') canopy.follow(walker, sway, swing, inflate, brake, turn, clock);
    under = phase === 'canopy' ? smooth(clock, 0, 1) : damp(under, 0, 5, dt);
    // the lens swings behind the flight path, unless the player is looking around
    if (camS.idle > 1.1) {
      camS.uYaw *= Math.exp(-dt * 2.4); camS.uPitch *= Math.exp(-dt * 1.4);
      camS.yaw += Math.atan2(Math.sin(heading - camS.yaw), Math.cos(heading - camS.yaw)) * (1 - Math.exp(-dt * 2.6));
    }
    const yaw = camS.yaw + camS.uYaw, zoom = clamp(camS.zoom, 0.75, 1.6);
    const dist = lerp(5.4, 12.4, under) * zoom, rise = lerp(3.1, 1.7, under) + camS.uPitch * dist * 0.85;
    const cx = walker.x, cy = walker.y + lerp(0.95, 1.6, under), cz = walker.z;
    probe.set(-Math.sin(yaw) * dist, rise, -Math.cos(yaw) * dist);
    // hold the boom clear of walls
    let free = 1;
    for (let i = 3; i <= 8; i++) {
      const k = i / 8;
      if (hidden(cx + probe.x * k, cy + probe.y * k, cz + probe.z * k)) { free = Math.max(0.24, (i - 1.4) / 8); break; }
    }
    probe.multiplyScalar(free);
    if (!blend) { blend = 1e-3; offset.set(camera.position.x - cx, camera.position.y - cy, camera.position.z - cz); }
    blend = Math.min(1, blend + dt * 1.4);
    offset.lerp(probe, 1 - Math.exp(-dt * lerp(2.5, 9, blend)));
    camera.position.set(cx + offset.x, cy + offset.y, cz + offset.z);
    // sweeping round a corner the lens may still be behind the wall the boom has already left
    for (let i = 0; i < 5 && hidden(camera.position.x, camera.position.y, camera.position.z); i++) {
      offset.multiplyScalar(0.8); camera.position.set(cx + offset.x, cy + offset.y, cz + offset.z);
    }
    const rush = clamp((air.speed - 8) / 40, 0, 1);
    if (!reducedMotion && phase === 'fall') {
      const j = rush * 0.05 * shake;
      camera.position.x += Math.sin(clock * 31) * j; camera.position.y += Math.sin(clock * 37 + 1) * j;
    }
    camera.up.set(0, 1, 0);
    // The aim rises towards the cloth only as far as the lens has backed away, so his legs stay in the picture and
    // clear of the line of help below them.
    const lift = Math.min(under, clamp((offset.length() / zoom - 5.4) / 7, 0, 1));
    look.set(cx + Math.sin(yaw) * lerp(1.6, 3, under), cy + lerp(-0.7, 1.7, lift), cz + Math.cos(yaw) * lerp(1.6, 3, under));
    camera.lookAt(look);
    if (blend < 1) camera.quaternion.slerp(turned, 1 - smooth(blend, 0, 1));   // from the aim of the rig on foot
    const fov = lerp(60 + (reducedMotion ? 2 : 14) * rush, 62, under);
    camera.fov = damp(camera.fov, fov, 5, dt);
    camera.updateProjectionMatrix();
    walker.group.visible = outside(camera);   // also when first person is chosen
    // hand the ordinary rig a pose to ease away from after landing
    camS.pos.copy(camera.position); camS.init = true; camS.py = walker.y;
    camS.followX = walker.x; camS.followZ = walker.z; camS.gh = undefined; camS.pushX = camS.pushZ = 0; camS.arm = 1;
    hand.t = 0; hand.from.copy(camera.position).sub(look.set(walker.x, walker.y, walker.z)); hand.turn.copy(camera.quaternion); hand.fov = camera.fov;
    return true;
  }
  // The rig on foot aims elsewhere and stands closer: after touchdown the lens glides over to it instead of cutting.
  const hand = { t: 9, from: new THREE.Vector3(), turn: new THREE.Quaternion(), fov: 60 };
  const turned = new THREE.Quaternion();
  let under = 0;
  function handOver(camera, dt) {
    if (hand.t > 0.9) return;
    hand.t += dt;
    const k = 1 - smooth(hand.t, 0, 0.9);
    look.set(walker.x, walker.y, walker.z).add(hand.from);
    camera.position.lerp(look, k); camera.quaternion.slerp(hand.turn, k);
    camera.fov = lerp(camera.fov, hand.fov, k); camera.updateProjectionMatrix();
    walker.group.visible = outside(camera);
  }
  /** In first person the lens has a way to go from his eyes and back to them; meanwhile he is to be seen. */
  const outside = (camera) => !walker.av.bones.Head || walker.av.bones.Head.getWorldPosition(look).distanceTo(camera.position) > 0.7;

  const DROP = 5.2;
  return {
    air, begin, leap, open, update, frame, tidy, runOut, settleBody, wear, fitPack, solidTop,
    get phase() { return phase; },
    get wearing() { return wearing; },
    get inflated() { return inflate; },
    get velocity() { return v; },
    get canopyVisible() { return canopy.visible; },
    // An ordinary jump or a step off a kerb stays with the walker.
    floatOff,
    shouldTake() {
      if (phase || walker.ground || walker.vy > -2.2) return false;
      return walker.y - solidTop(walker.x, walker.z, walker.y + 0.3) > DROP;
    },
    /** The way over the edge ahead of a walker on a high place, or null. */
    edgeAhead() {
      if (phase || !walker.ground) return null;
      const speed = Math.hypot(walker.vx, walker.vz);
      if (speed < 0.6) return null;
      const dx = walker.vx / speed, dz = walker.vz / speed;
      return walker.y - solidTop(walker.x + dx * 0.42, walker.z + dz * 0.42, walker.y + 0.3) > DROP ? probe.set(dx, 0, dz) : null;
    },
    /** Puts the player back on a surface at once (arrest, story, a menu reset). */
    abort() {
      if (!phase) return;
      if (phase === 'canopy') release(solidTop(walker.x, walker.z, walker.y));
      v.set(0, 0, 0); skip = run = null; ease = 1; limp = false; hand.t = 9;
      walker.vx = walker.vz = walker.vy = walker.speed = 0;
      walker.y = solidTop(walker.x, walker.z, walker.y); walker.ground = true;
      phase = '';
      noise?.stop(); noise = null;
      walker.group.rotation.set(0, walker.yaw, 0);
    },
    setNight(n) { canopy.setNight(n); },
    setPackVisible(on) { if (wearing) pack.visible = on; },
  };
}

// ---------- models ----------
const SAFFRON = 0xf47b20, GREEN = 0x12803a, NAVY = 0x16233d;

// The printed cloth: upper surface in the top half of the sheet, lower one in the bottom half, a white strip between
// them for the parts without print. Left on the sheet is the jumper's left; the letters stand upright for him on both.
const SHEET_W = 2048, SHEET_H = 1024, HALF = 500;
function print(w, h, draw) {
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  const map = new THREE.CanvasTexture(el), paintIt = () => { const g = el.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); draw(g, w, h); map.needsUpdate = true; };
  paintIt();
  document.fonts?.load?.('700 200px Teko').then(paintIt, () => {});
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return map;
}
function lettering(g, text, x, y, size, width, tall, ink, edge) {
  g.save(); g.translate(x, y); g.scale(1, tall);
  g.font = `700 ${size}px Teko, "Arial Narrow", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
  const m = g.measureText(text), k = width / m.width, drop = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  g.scale(k, 1);
  g.strokeStyle = edge; g.lineWidth = size * 0.11; g.strokeText(text, 0, drop);
  g.fillStyle = ink; g.fillText(text, 0, drop);
  g.restore();
}
function canopyArt(g, w, h) {
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
  for (const top of [true, false]) {
    g.save(); g.translate(0, top ? 0 : h - HALF);
    g.beginPath(); g.rect(0, 0, w, HALF); g.clip();
    ['#f47b20', '#f6f4ee', '#12803a'].forEach((c, i) => { g.fillStyle = c; g.fillRect((w / 3) * i, 0, w / 3 + 1, HALF); });
    // navy along the nose and the tail with a gold line
    for (const [y, d] of [[0, 1], [HALF, -1]]) {
      g.fillStyle = '#14213d'; g.fillRect(0, d > 0 ? 0 : y - 50, w, 50);
      g.fillStyle = '#ffc21c'; g.fillRect(0, d > 0 ? 50 : y - 60, w, 10);
    }
    lettering(g, 'PATNA SIMULATION', w / 2, HALF / 2, 300, w * 0.9, 1.55, '#14213d', '#ffffff');
    g.restore();
  }
}
function labelArt(g, w, h) {
  g.fillStyle = '#f47b20'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#14213d'; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14);
  lettering(g, 'PATNA', w / 2, h * 0.33, 92, w * 0.8, 1, '#14213d', '#ffffff');
  lettering(g, 'SIMULATION', w / 2, h * 0.68, 78, w * 0.86, 1, '#14213d', '#ffffff');
}

/** A nine-cell ram-air canopy printed with the name of the game, its lines, slider and pilot chute. */
function buildCanopy(scene) {
  const rig = new THREE.Group();
  rig.name = 'Parachute';
  const cloth = new THREE.MeshStandardMaterial({ map: print(SHEET_W, SHEET_H, canopyArt), vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, transparent: true, emissive: 0xffffff, emissiveIntensity: 0 });
  // Sunlit nylon glows through: a share of the cloth's own colour is added to both faces.
  cloth.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uGlow;')
      .replace('void main() {', 'uniform float uGlow;\nvoid main() {');
    shader.uniforms.uGlow = glow;
  };
  const glow = { value: 0.16 };
  const half = 0.62, arc = SPAN / 2 / half;
  // span u -1..1, chord t 0 (nose) .. 1 (tail), side +1 top / -1 bottom, s 0..1 across the cell
  const point = (u, t, side, s, tail = 0) => {
    const angle = u * half, chord = CHORD * (1 - 0.2 * u ** 4), puff = Math.sin(Math.PI * s);
    const thick = side > 0 ? 0.86 * Math.sqrt(t + 0.004) * (1 - t) ** 0.95 + puff * 0.085 * (1 - t * 0.55) : -0.1 * Math.sin(Math.PI * Math.min(1, t * 1.05)) - puff * 0.04 * (1 - t);
    const h = thick * chord * 0.36 - tail * smooth(t, 0.55, 1) * 0.55;
    const radius = arc + h;
    return [Math.sin(angle) * radius, LINE - arc + Math.cos(angle) * radius, (0.42 - t) * chord];
  };
  const parts = [], left = [], right = [];
  const T_TOP = [0, 0.03, 0.08, 0.16, 0.28, 0.42, 0.58, 0.74, 0.88, 1], T_LOW = [0.075, 0.2, 0.4, 0.6, 0.8, 1], S = [0, 0.25, 0.5, 0.75, 1];
  const BLANK = [0.5, 1 - (HALF + 12) / SHEET_H], printed = HALF / SHEET_H;
  const strip = (u0, u1, ts, side, tint) => {
    const pos = [], l = [], r = [], index = [], col = [], uv = [];
    for (const t of ts) for (const s of S) {
      const u = u0 + (u1 - u0) * s, p = point(u, t, side, s);
      pos.push(...p);
      for (const [out, w] of [[l, smooth(u, -0.15, 0.85)], [r, smooth(-u, -0.15, 0.85)]]) {
        const q = point(u, t, side, s, w);
        out.push(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
      }
      const shade = tint * (s === 0 || s === 1 ? 0.8 : 1);
      col.push(shade, shade, shade);
      // the nose is the top of the sheet above, the tail is the top of it below
      uv.push((1 - u) / 2, side > 0 ? 1 - t * printed : printed * t);
    }
    for (let i = 0; i + 1 < ts.length; i++) for (let j = 0; j + 1 < S.length; j++) {
      const k = i * S.length + j;
      if (side > 0) index.push(k, k + S.length, k + 1, k + 1, k + S.length, k + S.length + 1);
      else index.push(k, k + 1, k + S.length, k + 1, k + S.length + 1, k + S.length);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index); g.computeVertexNormals();
    parts.push(g); left.push(...l); right.push(...r);
  };
  for (let i = 0; i < CELLS; i++) {
    const u0 = (i / CELLS) * 2 - 1, u1 = ((i + 1) / CELLS) * 2 - 1;
    strip(u0, u1, T_TOP, 1, 1);
    strip(u0, u1, T_LOW, -1, 0.92);
  }
  // the open noses are dark inside; the tips are closed
  const quads = [], quad = (p, color) => {
    const g = new THREE.BufferGeometry(), c = new THREE.Color(color);
    g.setAttribute('position', new THREE.Float32BufferAttribute(p.flat(), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(p.flatMap(() => [c.r, c.g, c.b]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(p.flatMap(() => BLANK), 2));
    g.setIndex(p.length === 4 ? [0, 1, 2, 2, 1, 3] : [0, 1, 2]); g.computeVertexNormals();
    quads.push(g);
  };
  for (let i = 0; i < CELLS; i++) {
    const u0 = (i / CELLS) * 2 - 1, u1 = ((i + 1) / CELLS) * 2 - 1;
    quad([point(u0, 0.05, 1, 0), point(u1, 0.05, 1, 1), point(u0, 0.1, -1, 0), point(u1, 0.1, -1, 1)], 0x1b1d22);
  }
  for (const u of [-1, 1]) for (let i = 0; i + 1 < T_TOP.length; i++)
    quad([point(u, T_TOP[i], 1, 0), point(u, T_TOP[i + 1], 1, 0), point(u, T_TOP[i], -1, 0), point(u, T_TOP[i + 1], -1, 0)], u < 0 ? GREEN : SAFFRON);
  for (const g of quads) { parts.push(g); for (let i = 0; i < g.attributes.position.count * 3; i++) { left.push(0); right.push(0); } }
  const geometry = merge(parts);
  geometry.morphAttributes.position = [new THREE.Float32BufferAttribute(left, 3), new THREE.Float32BufferAttribute(right, 3)];
  geometry.morphTargetsRelative = true;
  const wing = new THREE.Mesh(geometry, cloth);
  wing.castShadow = true; wing.name = 'Parachute canopy';

  const threads = [];
  for (let i = 0; i <= CELLS; i++) {
    const u = (i / CELLS) * 2 - 1, side = u < 0 ? -1 : 1;
    for (const [t, z] of [[0.09, 0.07], [0.35, 0.03], [0.63, -0.03], [0.9, -0.07]])
      threads.push(...point(u, t, -1, 0), side * 0.23, 0.52, z);
  }
  // The steering lines: from the tail through a ring on the rear riser to the toggle in the hand.
  const steer = [];
  for (const side of [1, -1]) {
    for (const u of [0.95, 0.72, 0.5]) threads.push(...point(side * u, 1, -1, 0), side * 0.23, 0.5, -0.09);
    threads.push(side * 0.23, 0.5, -0.09); steer.push(threads.length / 3); threads.push(side * 0.23, 0.3, 0);
  }
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', new THREE.Float32BufferAttribute(threads, 3));
  const lines = new THREE.LineSegments(lineGeometry, new THREE.LineBasicMaterial({ color: 0xd9d6cc, transparent: true, opacity: 0.85 }));
  lines.name = 'Parachute lines';
  const day = lines.material.color.clone();

  const straps = [];
  const bar = (w, h, d, x, y, z, color) => straps.push(paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color));
  for (const s of [-1, 1]) { bar(0.045, 0.56, 0.018, s * 0.22, 0.25, 0.05, NAVY); bar(0.045, 0.56, 0.018, s * 0.22, 0.25, -0.06, NAVY); bar(0.05, 0.04, 0.13, s * 0.22, 0.52, 0, 0x9aa1a6); }
  const painted = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide });
  const risers = new THREE.Mesh(merge(straps), painted);
  risers.name = 'Parachute risers';
  const slider = new THREE.Mesh(paint(new THREE.PlaneGeometry(1, 0.7).rotateX(-Math.PI / 2), SAFFRON), painted);
  slider.name = 'Parachute slider';
  // Its work done, the little pilot chute trails half collapsed on its bridle behind the top of the wing.
  const crown = point(0, 0.5, 1, 0.5), trail = [0, 0.5, -1.9], drogue = [];
  drogue.push(paint(new THREE.CylinderGeometry(0.009, 0.009, Math.hypot(...trail), 5).rotateX(-Math.atan2(-trail[2], trail[1])).translate(trail[0] / 2, trail[1] / 2, trail[2] / 2), 0xf1efe8));
  {
    const cap = new THREE.SphereGeometry(0.21, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.52).toNonIndexed(), p = cap.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.13 * (0.5 + 0.5 * Math.cos(a * 7)) * (1 - p.getY(i) / 0.21); p.setXYZ(i, p.getX(i) * k, p.getY(i) * 0.7 + 0.16, p.getZ(i) * k * 0.8); }
    cap.computeVertexNormals();
    drogue.push(paint(cap.rotateX(-1.32).translate(...trail), SAFFRON));
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, x = Math.cos(a) * 0.19, z = Math.sin(a) * 0.15, long = Math.hypot(x, 0.16, z);
      const cord = new THREE.CylinderGeometry(0.004, 0.004, long, 4).translate(0, long / 2, 0);
      cord.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(x, 0.16, z).normalize()));
      drogue.push(paint(cord.rotateX(-1.32).translate(...trail), 0xf1efe8));
    }
  }
  const pilot = new THREE.Mesh(merge(drogue), painted);
  pilot.name = 'Parachute pilot chute';
  // yellow loops that sit in the fists
  const grips = steer.map(() => new THREE.Mesh(paint(new THREE.TorusGeometry(0.034, 0.011, 6, 14).scale(0.8, 1.5, 1), 0xffc21c), painted));
  for (const o of grips) o.name = 'Parachute toggle';
  rig.add(wing, lines, risers, slider, pilot, ...grips);
  rig.traverse((o) => { o.frustumCulled = false; o.userData.warmOnLoad = true; });
  rig.visible = false;
  rig.rotation.order = 'YXZ';
  scene.add(rig);
  // Everything the cloth does after landing is worked out point by point: the wing first, then the ends of its lines.
  const flat = geometry.attributes.position, fine = geometry.attributes.normal.array.slice(), cords = lineGeometry.attributes.position;
  const shape = flat.array.slice(), cordShape = cords.array.slice(), WING = flat.count, TOPS = cords.count / 2, N = WING + TOPS;
  const spanAt = new Float32Array(N), chordAt = new Float32Array(N), upper = new Uint8Array(N), begun = new Float32Array(N * 3), lie = new Float32Array(N * 3), late = new Float32Array(N), fold = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const a = i < WING ? shape : cordShape, k = i < WING ? i * 3 : (i - WING) * 6, dy = a[k + 1] - LINE + arc;
    spanAt[i] = clamp(Math.atan2(a[k], dy) / half, -1, 1); chordAt[i] = a[k + 2];
    upper[i] = i < WING && Math.hypot(a[k], dy) > arc + 0.01 ? 1 : 0;
    const u = spanAt[i], z = chordAt[i];
    fold[i] = 0.2 * Math.abs(Math.sin(u * 8.7 + z * 1.3) * Math.sin(z * 2.9 - u * 2.1)) + 0.05 * Math.abs(Math.sin(u * 23 + z * 5));
  }
  flat.setUsage(THREE.DynamicDrawUsage); geometry.attributes.normal.setUsage(THREE.DynamicDrawUsage); cords.setUsage(THREE.DynamicDrawUsage);
  const knot = { from: new THREE.Vector3(), to: new THREE.Vector3(), now: new THREE.Vector3() }, spot = new THREE.Vector3(), hand = new THREE.Vector3(), elbow = new THREE.Vector3();
  const life = 9, DOWN = 1.5, STILL = 3.4;
  let middle = 0;   // the point of the upper cloth the pilot chute hangs on
  for (let i = 0, near = Infinity; i < WING; i++) { const d = Math.hypot(shape[i * 3] - crown[0], shape[i * 3 + 1] - crown[1], shape[i * 3 + 2] - crown[2]); if (d < near) { near = d; middle = i; } }
  let draped = false, still = false;
  return {
    life,
    get visible() { return rig.visible; },
    glow,
    setNight(n) { lines.material.color.copy(day).multiplyScalar(1 - n * 0.72); },
    show(on) {
      rig.visible = on;
      cloth.opacity = 1;
      lines.visible = risers.visible = slider.visible = pilot.visible = on;
      for (const o of grips) o.visible = on;
      wing.castShadow = true;
      if (!draped) return;
      draped = false;
      flat.array.set(shape); geometry.attributes.normal.array.set(fine); cords.array.set(cordShape);
      flat.needsUpdate = geometry.attributes.normal.needsUpdate = cords.needsUpdate = true;
      for (const o of [wing, risers, slider, pilot]) { o.position.set(0, 0, 0); o.rotation.set(0, 0, 0); }
    },
    follow(body, sway, swing, inflate, brake, turn, clock) {
      const g = body.group;
      // A snatch, a bundle of cloth, then the cells fill from the middle outwards.
      const grow = smooth(inflate, 0.05, 0.9), pop = Math.sin(Math.min(1, inflate) * Math.PI) * 0.06;
      const breathe = Math.sin(clock * 5.3) * 0.006 * (1 - brake * 0.5);
      rig.position.set(body.x, body.y + 1.42, body.z);
      rig.rotation.set(0.03 - swing * 0.55, body.yaw, sway * 0.62);
      wing.scale.set(lerp(0.1, 1, grow) + pop + breathe, lerp(0.35, 1, smooth(inflate, 0, 0.45)), lerp(0.42, 1, smooth(inflate, 0.1, 0.8)));
      if (inflate < 1) wing.rotation.z = Math.sin(clock * 24) * 0.1 * (1 - inflate); else wing.rotation.z = 0;
      lines.scale.copy(wing.scale);
      pilot.position.set(crown[0], crown[1] * wing.scale.y, crown[2] * wing.scale.z);
      pilot.rotation.x = Math.sin(clock * 3.1) * 0.05 - (1 - grow) * 0.9; pilot.rotation.y = Math.sin(clock * 2.3) * 0.07;
      wing.morphTargetInfluences[0] = clamp(brake * 0.9 + Math.max(0, -turn) * 0.7, 0, 1);
      wing.morphTargetInfluences[1] = clamp(brake * 0.9 + Math.max(0, turn) * 0.7, 0, 1);
      const slide = smooth(inflate, 0.35, 1);
      slider.position.y = lerp(LINE - 0.8, 0.62, slide); slider.scale.set(lerp(1.5, 0.52, slide), 1, lerp(1.2, 0.5, slide));
      // the toggles follow the hands, once those have reached up for them
      g.updateMatrixWorld(true); rig.updateMatrixWorld(true);
      grips.forEach((grip, i) => {
        const side = i ? 'Right' : 'Left', bone = body.av.bones[side + 'Hand'], arm = body.av.bones[side + 'ForeArm'];
        if (!bone || !arm) { grip.visible = false; return; }
        bone.getWorldPosition(hand);
        hand.addScaledVector(elbow.subVectors(hand, arm.getWorldPosition(elbow)).normalize(), 0.085);
        rig.worldToLocal(grip.position.copy(hand));
        lines.worldToLocal(hand); cords.setXYZ(steer[i], hand.x, hand.y, hand.z);
      });
      cords.needsUpdate = true;
    },
    /**
     * Let go of the wing over (body.x, floor, body.z). It comes down beside him, on the side with room, turned so
     * that neither he, on his `way` for the next steps, nor the camera, now or once it has swung behind him (`eyes`), is under it. `bed` gives the ground at a place, or null in a wall.
     */
    letGo(body, floor, heading, bank, bed, way, eyes) {
      rig.updateMatrixWorld(true);
      const [left, right] = wing.morphTargetInfluences, sway = geometry.morphAttributes.position, ox = body.x, oz = body.z;
      const Fx = Math.sin(heading), Fz = Math.cos(heading), Rx = -Fz, Rz = Fx;
      for (let i = 0; i < N; i++) {
        if (i < WING) spot.fromArray(shape, i * 3).addScaledVector(hand.fromBufferAttribute(sway[0], i), left).addScaledVector(hand.fromBufferAttribute(sway[1], i), right).applyMatrix4(wing.matrixWorld);
        else spot.fromArray(cords.array, (i - WING) * 6).applyMatrix4(lines.matrixWorld);
        begun[i * 3] = spot.x - ox; begun[i * 3 + 1] = spot.y - floor; begun[i * 3 + 2] = spot.z - oz;
      }
      // a coarse net of the patch it will cover, for each way it could fall
      const side = bank > 0 ? -1 : 1, U = 8, T = 3;
      let best = null, fewest = Infinity;
      for (const [s, out, back, turn, cost] of [[side, 4.3, 1.6, 0.9, 0], [-side, 4.3, 1.6, 0.9, 0.5], [side, 4.3, -2.5, 0.5, 1], [-side, 4.3, -2.5, 0.5, 1.5], [side, 2.6, 3.8, 0.5, 3], [-side, 2.6, 3.8, 0.5, 3], [side, 0, 4.2, 0, 5]]) {
        const Ax = -Rx * Math.cos(turn) + s * Fx * Math.sin(turn), Az = -Rz * Math.cos(turn) + s * Fz * Math.sin(turn);
        const Bx = Fx * Math.cos(turn) + s * Rx * Math.sin(turn), Bz = Fz * Math.cos(turn) + s * Rz * Math.sin(turn);
        const cx = Rx * s * out - Fx * back, cz = Rz * s * out - Fz * back, net = [];
        let bad = 0;
        for (let i = 0; i <= U; i++) for (let j = 0; j <= T; j++) {
          const u = (i / U * 2 - 1) * 2.7, z = (0.45 - j / T) * CHORD * 0.76;
          let x = cx + Ax * u + Bx * z, y = null, w = cz + Az * u + Bz * z;
          // against a wall it bunches up towards the jumper
          for (let k = 1; k > 0.15; k -= 0.2) {
            const px = lerp(cx + Ax * s * 2.3, x, k), pz = lerp(cz + Az * s * 2.3, w, k);
            y = bed(ox + px, oz + pz, floor);
            if (y !== null) { x = px; w = pz; break; }
            bad++;
          }
          if (Math.hypot(x - way.x, w - way.z) < 1.7) bad += 2;
          // the lens comes in from the end of its long boom to a few steps behind him
          for (const eye of eyes) if ([0.45, 0.7, 1].some((k) => Math.hypot(x - eye.x * k, w - eye.z * k) < 2)) { bad++; break; }
          net.push(x, y === null ? 0 : y - floor, w);
        }
        if (bad + cost < fewest) { fewest = bad + cost; best = { net, s }; }
        if (bad + cost < 1) break;
      }
      for (let i = 0; i < N; i++) {
        const u = clamp((spanAt[i] + 1) / 2, 0, 0.9999) * U, t = clamp(0.45 - chordAt[i] / CHORD, 0, 0.9999) * T, a = Math.floor(u), b = Math.floor(t), p = u - a, q = t - b;
        for (let k = 0; k < 3; k++) {
          const at = (m, n) => best.net[(m * (T + 1) + n) * 3 + k];
          lie[i * 3 + k] = lerp(lerp(at(a, b), at(a + 1, b), p), lerp(at(a, b + 1), at(a + 1, b + 1), p), q);
        }
        // crumpled, not laid out: every fold also draws the cloth in a little
        lie[i * 3] += 0.13 * Math.sin(spanAt[i] * 11 + chordAt[i] * 4); lie[i * 3 + 2] += 0.13 * Math.sin(spanAt[i] * 7 - chordAt[i] * 5 + 1);
        lie[i * 3 + 1] += i < WING ? 0.03 + fold[i] + (upper[i] ? 0.035 : 0) : 0.04;
        late[i] = 0.28 * (1 + spanAt[i] * best.s) / 2;
      }
      const kx = Rx * best.s * 1.25 - Fx * 0.7, kz = Rz * best.s * 1.25 - Fz * 0.7;
      knot.from.set(0, rig.position.y + 0.5 - floor, 0); knot.to.set(kx, (bed(ox + kx, oz + kz, floor) ?? floor) - floor + 0.05, kz);
      rig.position.set(ox, floor, oz); rig.rotation.set(0, 0, 0);
      wing.position.set(0, 0, 0); wing.rotation.set(0, 0, 0); wing.scale.setScalar(1); lines.scale.setScalar(1);
      wing.morphTargetInfluences[0] = wing.morphTargetInfluences[1] = 0;
      risers.rotation.set(0, heading, 0, 'YXZ'); slider.rotation.set(0, heading, 0, 'YXZ'); pilot.rotation.set(0, heading, 0, 'YXZ');
      for (const o of grips) o.visible = false;
      draped = true; still = false;
      this.settle(1e-4);
    },
    // The air goes out of it from the far tip inwards; it swings aside first and then sinks, crumples and lies there.
    settle(t) {
      const fade = 1 - smooth(t, life - 1.6, life);
      cloth.opacity = fade; lines.material.opacity = 0.85 * fade;
      if (fade < 0.5) wing.castShadow = risers.visible = slider.visible = pilot.visible = false;
      if (still || !draped) return;
      still = t > STILL;
      const p = flat.array, c = cords.array, drop = Math.min(1, t / 0.5), air = Math.exp(-Math.max(0, t - DOWN) * 2.2), shake = Math.min(1, t * 5) * 0.16;
      knot.now.lerpVectors(knot.from, knot.to, drop); knot.now.y = lerp(knot.from.y, knot.to.y, drop * drop);
      for (let i = 0; i < N; i++) {
        const k = clamp((t - late[i]) / DOWN, 0, 1), across = 1 - (1 - k) ** 2, down = k * k * (1.6 - 0.6 * k), left = 1 - k, n = i * 3;
        const wave = left > 0 ? Math.sin(spanAt[i] * 6 + t * 10 + chordAt[i]) * shake * left : 0;
        const x = lerp(begun[n], lie[n], across) + wave, z = lerp(begun[n + 2], lie[n + 2], across) - wave;
        // some air stays under the upper cloth for a second and leaks out
        const y = Math.max(lie[n + 1], lerp(begun[n + 1], lie[n + 1], down) + wave) + (upper[i] ? 0.3 * air * k * (1 - Math.abs(spanAt[i])) : 0);
        if (i < WING) { p[n] = x; p[n + 1] = y; p[n + 2] = z; }
        else {
          const m = (i - WING) * 6, spread = drop * 0.12;
          c[m] = x; c[m + 1] = y; c[m + 2] = z;
          c[m + 3] = knot.now.x + Math.sin(i * 2.4) * spread; c[m + 4] = knot.now.y; c[m + 5] = knot.now.z + Math.cos(i * 2.4) * spread;
        }
      }
      // the short pieces from the rings to the hands have nothing to hold any more
      for (const i of steer) { const m = (i - 1) * 3; c[m] = c[m + 3]; c[m + 1] = c[m + 4]; c[m + 2] = c[m + 5]; }
      flat.needsUpdate = cords.needsUpdate = true;
      geometry.computeVertexNormals();
      risers.position.copy(knot.now); slider.position.copy(knot.now); slider.position.y += 0.02;
      risers.rotation.x = -1.5 * drop; slider.rotation.z = 0.2 * drop;
      { // the pilot chute comes down on the middle of the wing
        const k = clamp((t - 0.14) / DOWN, 0, 1), m = middle * 3;
        pilot.position.set(p[m], p[m + 1] + 0.02, p[m + 2]); pilot.rotation.x = -0.22 * k;
      }
    },
  };
}

// The shape a harness is cut to when nobody wears it.
const DUMMY = {
  front: (x) => 0.115 * Math.sqrt(Math.max(0, 1 - (x / 0.2) ** 2)), back: (x) => -0.12 * Math.sqrt(Math.max(0, 1 - (x / 0.2) ** 2)),
  top: (x, z) => 1.47 - Math.abs(x) * 0.16 - (z + 0.02) ** 2 * 3.2, side: (y, z) => 0.175 * Math.sqrt(Math.max(0, 1 - (z / 0.13) ** 2)),
};
/** The torso of a rest pose as a set of probes, in metres on the player's axes. */
function torso(meshes, scale) {
  const tri = [], v = new THREE.Vector3();
  for (const m of meshes) {
    const p = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const t = [];
      for (let k = 0; k < 3; k++) { v.fromBufferAttribute(p, ix ? ix.getX(i + k) : i + k).applyMatrix4(m.bindMatrix).multiplyScalar(scale); t.push(v.x, v.y, v.z); }
      if (t[1] > 0.98 && t[1] < 1.62 && Math.abs(t[0]) < 0.24 && Math.abs(t[2]) < 0.25) tri.push(t);
    }
  }
  // the furthest crossing of an axis-aligned line with the body: along `a`, at (b, c)
  const probe = (a, sign) => {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    return (B, C, limit = 9) => {
      let best = null;
      for (const t of tri) {
        const x0 = t[b] - B, y0 = t[c] - C, x1 = t[3 + b] - B, y1 = t[3 + c] - C, x2 = t[6 + b] - B, y2 = t[6 + c] - C;
        const w0 = x1 * y2 - x2 * y1, w1 = x2 * y0 - x0 * y2, w2 = x0 * y1 - x1 * y0, w = w0 + w1 + w2;
        if (!w || (w0 < 0) !== (w < 0) && w0 || (w1 < 0) !== (w < 0) && w1 || (w2 < 0) !== (w < 0) && w2) continue;
        const h = (w0 * t[a] + w1 * t[3 + a] + w2 * t[6 + a]) / w;
        if (Math.abs(h) < limit && (best === null || h * sign > best * sign)) best = h;
      }
      return best;
    };
  };
  const zf = probe(2, 1), zb = probe(2, -1), up = probe(1, 1), xp = probe(0, 1);
  return { front: (x, y) => zf(x, y), back: (x, y) => zb(x, y), top: (x, z) => up(z, x), side: (y, z) => xp(y, z, 0.215) };
}
// Webbing laid on a body: over the shoulders, down the chest, round the ribs back to the pack, and a chest strap.
function harness(body) {
  const list = [], GAP = 0.007;
  const webbing = (path, facing, width, color = 0x24272d) => {
    if (path.some((p) => p.some((n) => !Number.isFinite(n)))) return false;
    for (let k = 0; k < 2; k++) path = path.map((p, i) => i && i < path.length - 1 ? p.map((n, a) => (path[i - 1][a] + n * 2 + path[i + 1][a]) / 4) : p);
    const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))), N = 26, pos = [], idx = [];
    const p = new THREE.Vector3(), t = new THREE.Vector3(), n = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i <= N; i++) {
      curve.getPoint(i / N, p); curve.getTangent(i / N, t); facing(p, n);
      n.addScaledVector(t, -n.dot(t)).normalize(); w.crossVectors(t, n).multiplyScalar(width / 2);
      for (const [a, b] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) pos.push(p.x + w.x * a + n.x * b * 0.007, p.y + w.y * a + n.y * b * 0.007, p.z + w.z * a + n.z * b * 0.007);
      if (i) for (let k = 0; k < 4; k++) { const a = (i - 1) * 4 + k, b = (i - 1) * 4 + (k + 1) % 4; idx.push(a, a + 4, b, b, a + 4, b + 4); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
    const flat = g.toNonIndexed(); flat.computeVertexNormals(); flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(flat.attributes.position.count * 2), 2));
    list.push(paint(flat, color)); return true;
  };
  const round = (p, n) => n.set(p.x * 0.55, Math.max(0, p.y - 1.36) * 1.7, p.z + 0.01);
  const fz = (x, y) => (body.front(x, y) ?? NaN) + GAP;
  for (const s of [-1, 1]) {
    const over = [];
    for (const z of [-0.13, -0.09, -0.05, -0.01, 0.03]) over.push([s * 0.112, (body.top(s * 0.112, z) ?? NaN) + GAP, z]);
    for (const y of [1.4, 1.35, 1.3, 1.25, 1.2]) { const x = s * (0.114 + (1.4 - y) * 0.05); over.push([x, y, fz(x, y)]); }
    const low = over.at(-1), side = (z, y) => { const x = body.side(y, z); return [s * ((x ?? NaN) + GAP), y, z]; };
    const rib = [low, [s * 0.145, 1.165, fz(s * 0.145, 1.165)], side(0.045, 1.14), side(0, 1.125), side(-0.05, 1.12), [s * 0.14, 1.12, -0.125]];
    if (!webbing(over, round, 0.044) || !webbing(rib, (p, n) => n.set(p.x, 0, p.z * 0.9), 0.036)) return null;
    list.push(paint(new THREE.TorusGeometry(0.024, 0.0055, 6, 16).toNonIndexed().rotateX(-0.12).translate(low[0], low[1], low[2] + 0.012), 0xb9bec2));
    list.push(paint(new THREE.BoxGeometry(0.05, 0.022, 0.012).toNonIndexed().translate(over[6][0], 1.36, fz(over[6][0], 1.36) + 0.008), 0x8f969b));
  }
  const chest = [-0.115, -0.07, -0.03, 0, 0.03, 0.07, 0.115].map((x) => [x, 1.315, fz(x, 1.315) + 0.002]);
  if (!webbing(chest, (p, n) => n.set(p.x * 0.4, 0, 1), 0.026)) return null;
  list.push(paint(new THREE.BoxGeometry(0.05, 0.036, 0.014).toNonIndexed().translate(0, 1.315, chest[3][2] + 0.01), 0xb9bec2));
  return merge(list);
}
function buildPack() {
  const list = [], add = (g, color) => list.push(paint(g, color));
  const box = (w, h, d, x, y, z, color, rx = 0) => add(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z), color);
  // cloth over a soft container: every edge rounded
  const soft = (w, h, d, r, x, y, z, color) => {
    const shape = new THREE.Shape(), a = w / 2 - r, b = h / 2 - r, c = r * 0.9;
    shape.moveTo(-a + c, -b); shape.lineTo(a - c, -b); shape.quadraticCurveTo(a, -b, a, -b + c); shape.lineTo(a, b - c); shape.quadraticCurveTo(a, b, a - c, b);
    shape.lineTo(-a + c, b); shape.quadraticCurveTo(-a, b, -a, b - c); shape.lineTo(-a, -b + c); shape.quadraticCurveTo(-a, -b, -a + c, -b);
    const g = new THREE.ExtrudeGeometry(shape, { depth: d - r * 2, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 3, curveSegments: 3 });
    list.push(paint(g.translate(x, y, z - d / 2 + r), color));
  };
  soft(0.31, 0.46, 0.13, 0.03, 0, 1.24, -0.2, NAVY);
  soft(0.25, 0.4, 0.07, 0.024, 0, 1.24, -0.27, 0x22345a);
  box(0.316, 0.03, 0.136, 0, 1.12, -0.2, SAFFRON);
  box(0.316, 0.03, 0.136, 0, 1.36, -0.2, SAFFRON);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  const pack = new THREE.Group();
  pack.name = 'Parachute pack';
  const shell = new THREE.Mesh(merge(list), material);
  const lid = new THREE.Mesh(paint(new THREE.BoxGeometry(0.2, 0.2, 0.03).translate(0, 1.26, -0.31), SAFFRON), material);
  for (const o of [shell, lid]) { o.castShadow = true; o.frustumCulled = false; o.userData.warmOnLoad = true; o.name = 'Parachute pack'; pack.add(o); }
  const label = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 0.17).rotateY(Math.PI).translate(0, 1.26, -0.3265), new THREE.MeshStandardMaterial({ map: print(256, 228, labelArt), roughness: 0.75 }));
  label.name = 'Parachute pack label'; label.frustumCulled = false; label.userData.warmOnLoad = true; lid.add(label);
  pack.lid = lid;
  const straps = new THREE.Mesh(harness(DUMMY), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
  straps.castShadow = true; straps.frustumCulled = false; straps.userData.warmOnLoad = true; straps.name = 'Parachute harness'; pack.add(straps);
  /** Tighten the straps round a body, and bring the container up against its back. */
  pack.fit = (body) => {
    const next = harness(body);
    if (!next) return;
    straps.geometry.dispose(); straps.geometry = next;
    shell.position.z = lid.position.z = body.shift || 0;
  };
  pack.visible = false;
  return pack;
}
export { buildPack };
