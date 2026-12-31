import * as THREE from 'three';
import { groundShoes } from '../people/shoe-contact.js';
import { reach } from '../people/rig.js';
import { bounds } from './player.js';
import { circleOBB, vehicleBox } from '../core/collision.js';
import { cabinAperture } from '../vehicles/cabin-entry.js';
import { planWreckExit, stepWreckExit } from './wreck-exit.js';


const { clamp, lerp, smoothstep } = THREE.MathUtils;
const angle = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const ease = (p) => smoothstep(p, 0, 1);
const profiles = {
  car: { transfer: 1.08, pause: .29 },
  auto: { transfer: .88, pause: .24 },
  tall: { transfer: 1.31, pause: .33 },
  bike: { transfer: 1.03, pause: .26 },
  scooter: { transfer: .88, pause: .24 },
};
export const EXIT_SPEED = 6;   // m/s: asked to get out below this, the driver brakes to a stop first
export const AI_TAKE_SPEED = 4.5;   // m/s: traffic slower than this pulls up when you go for its door
export const supportsInteraction = (vehicle) => Boolean(vehicle?.dims && vehicle.variant);
// On its side or roof the doors are out of reach.
export const overturned = (vehicle) => (vehicle.rigid?.up ?? 1) < .6;
const profileFor = (v) => v.type === 'bike' ? (v.variant === 'Motorbike_02' || /Activa/i.test(v.variant) ? profiles.scooter : profiles.bike)
  : v.type === 'auto' ? profiles.auto : /^(bus|truck)$/.test(v.type) ? profiles.tall : profiles.car;

const toLocal = (v, x, z) => {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return { x: (x - v.x) * c - (z - v.z) * s, z: (x - v.x) * s + (z - v.z) * c };
};
const toWorld = (v, x, z) => {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return { x: v.x + x * c + z * s, z: v.z - x * s + z * c };
};
const grip = new THREE.Vector3(), hip = new THREE.Vector3(), foot = new THREE.Vector3();
const localSeat = new THREE.Vector3(), target = new THREE.Vector3();
const normal = new THREE.Vector3(), doorPoint = new THREE.Vector3(), shoulder = new THREE.Vector3();
const elbow = new THREE.Vector3(), wrist = new THREE.Vector3();
const standingFeet = [new THREE.Vector3(),new THREE.Vector3()];
const leanAxis = new THREE.Vector3(), leanQ = new THREE.Quaternion(), leanParent = new THREE.Quaternion(), leanTmp = new THREE.Quaternion();
const cabinKeys = [0,1,2,3,4].map(()=>new THREE.Vector3()), footKey = new THREE.Vector3();
const cabinWorld = new THREE.Vector3(), cabinTo = new THREE.Vector3(), cabinFoot = new THREE.Vector3(), cabinPlant = new THREE.Vector3(), cabinPlant2 = new THREE.Vector3();

const gripDirection = new THREE.Vector3(), gripSpan = new THREE.Vector3();
const shoeFrom = new THREE.Vector3(), shoeToe = new THREE.Vector3(), shoeQ = new THREE.Quaternion(), shoeWas = new THREE.Quaternion(), shoeUp = new THREE.Vector3();
const swing = new THREE.CatmullRomCurve3([0,1,2,3,4].map(() => new THREE.Vector3())), kneeWay = new THREE.Vector3();
swing.arcLengthDivisions = 24;
// Quickly up to one speed and down from it again.
const evenly = (u) => .5 - Math.sin(Math.asin(1 - 2 * u) / 3);   // the time in a smoothstep: u is eased already
const steady = (t) => t < .25 ? t * t / .375 : t > .75 ? 1 - (1 - t) * (1 - t) / .375 : (t - .125) / .75;
// Which way the knee points while the far leg goes over (out from the machine, up, ahead): forward, out to the side
// behind him, up over the saddle, forward again. Straight through from back to front it would flip over in one tick.
const legDown = new THREE.Vector3(0,-1,0), legDir = new THREE.Vector3(), shinDir = new THREE.Vector3(), upright = new THREE.Vector3(0,1,0);
const legTurn = new THREE.Quaternion(), legHeading = new THREE.Quaternion(), legHold = new THREE.Quaternion(), legParent = new THREE.Quaternion();
// How a leg pointing this way is turned when nothing twists it in the hip: from hanging straight down by the shortest way.
const hang = (out, dir, heading) => out.setFromUnitVectors(legDown, dir).multiply(legHeading.setFromAxisAngle(upright, heading));
// The bones of a leg against that: the same two values hold from standing to sitting, so the thigh never spins about itself.
function legSet(f, heading, out = {}) {
  f.thigh.getWorldPosition(legDir); f.shin.getWorldPosition(shinDir); f.ankle.getWorldPosition(kneeWay);
  kneeWay.sub(shinDir).normalize(); shinDir.sub(legDir).normalize(); legDir.copy(shinDir); shinDir.copy(kneeWay);
  hang(legTurn, legDir, heading).invert();
  (out.thigh ||= new THREE.Quaternion()).copy(legTurn).multiply(f.thigh.getWorldQuaternion(legHold));
  hang(legTurn, legDir, heading).premultiply(legHold.setFromUnitVectors(legDir, shinDir)).invert();
  (out.shin ||= new THREE.Quaternion()).copy(legTurn).multiply(f.shin.getWorldQuaternion(legHold));
  (out.ankle ||= new THREE.Quaternion()).copy(f.ankle.quaternion);
  return out;
}
const turnTo = (bone, world) => { bone.quaternion.copy(bone.parent.getWorldQuaternion(legParent).invert().multiply(world)); bone.updateMatrixWorld(true); };
const legLower = new THREE.Quaternion(), legWas = [0,1,2].map(() => new THREE.Quaternion());
const seatedFoot = [0,1].map(() => ({ at: new THREE.Vector3(), turn: new THREE.Quaternion(), leg: [0,1,2].map(() => new THREE.Quaternion()), set: {} }));
export class VehicleInteractions {
  constructor(services) {
    Object.assign(this, services);
    this.active = null;
    this.seatLook = 0;
    this.driverClock = 0;
    this.last = 'idle';
    this.wreckJobs = {
      walker: this.walker,
      ground: (x, z, y) => this.world.heightAt(x, z, y),
      prepare: (pos, yaw, dt, scale) => this.prepareWalker(pos, yaw, dt, scale),
      sound: (...of) => this.sound(...of),
      solid: (x, z, y, v) => y < this.world.heightAt(x, z, y + .6) - .04 || this.world.near(z).some(wall => circleOBB(x, z, .05, wall, undefined, y))
        || this.obstacles(v, x, z).some(o => circleOBB(x, z, .05, vehicleBox(o))),
    };
  }

  // Where feet stand: the asphalt lies a few centimetres over the surface the wheels are held on.
  footing(x, z, y) { return (this.world.walkAt || this.world.heightAt)(x, z, y); }

  pointClear(vehicle, x, z, radius, height, crowds = false) {
    const ground = this.world.heightAt(x, z, vehicle.y);
    if (Math.abs(ground - vehicle.y) > .56 || bounds(x, z, radius, this.world, true, vehicle.x, ground)) return false;
    if (this.world.near(z).some(wall => wall !== vehicle.obb && !(this.row || this.active?.row)?.includes(wall) && circleOBB(x, z, radius, wall, undefined, vehicle.y + height))) return false;
    if (this.obstacles(vehicle, x, z).some(v => circleOBB(x, z, radius, vehicleBox(v)))) return false;
    return !crowds || !this.crowd.nearby(x, z, ground, radius + .29).some(p => p.mode !== 'flee');
  }

  // Is there a walkable straight line, and is a vehicle standing or passing on the next step of it?
  lineClear(a, b) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .6);
    for (let i = 1; i < n; i++) {
      const x = a.x + (b.x - a.x) * i / n, z = a.z + (b.z - a.z) * i / n;
      if (bounds(x, z, .3, this.world, true, a.x, a.y) || this.world.near(z).some(wall => circleOBB(x, z, .3, wall, undefined, a.y + .25)) || this.busyAt({ x, y: a.y, z }, b)) return false;
    }
    return true;
  }
  busyAt(at, to) {
    const d = Math.hypot(to.x - at.x, to.z - at.z) || 1, x = at.x + (to.x - at.x) / d * .5, z = at.z + (to.z - at.z) / d * .5;
    return this.obstacles(at, x, z).some(v => circleOBB(x, z, .32, vehicleBox(v)) && !circleOBB(at.x, at.z, .3, vehicleBox(v)));
  }

  route(v, end, w = this.walker, patrol = null) {
    const start = toLocal(v, w.x, w.z), half = v.dims.L / 2;
    const edge = v.dims.W / 2 + w.r + .11;
    const clearSegment = (a, b) => {
      const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / .22);
      const box = vehicleBox(v);
      for (let i = 1; i <= n; i++) {
        const p = toWorld(v, lerp(a.x, b.x, i / n), lerp(a.z, b.z, i / n));
        if (circleOBB(p.x, p.z, w.r + .035, box) || !this.pointClear(v, p.x, p.z, w.r, .25)) return false;
      }
      return true;
    };
    if (clearSegment(start, end)) return [end];
    // With bumpers touching, the direct path to a narrow bike cuts
    // through the patrol. Walk parallel to its flank before turning in.
    if (patrol) {
      const local = toLocal(patrol, w.x, w.z);
      const direction = Math.sign(toLocal(patrol, v.x, v.z).z) || 1;
      const corner = toWorld(patrol, local.x, direction * (patrol.dims.L / 2 + w.r + .18));
      const turn = toLocal(v, corner.x, corner.z);
      if (clearSegment(start, turn) && clearSegment(turn, end)) return [turn, end];
    }
    const side = Math.sign(start.x) || -end.side;
    const around = [-1, 1].flatMap(sign => {
      const z = sign * (half + w.r + .24);
      // round the nose or the tail; from a cramped side (against the median) straight to the corner
      return [[{ x: side * edge, z }, { x: end.side * edge, z }, end], [{ x: end.side * edge, z }, end]];
    }).filter(path => path.every((p, i) => clearSegment(i ? path[i - 1] : start, p)));
    return around.sort((a, b) => Math.abs(a[0].z - start.z) - Math.abs(b[0].z - start.z))[0];
  }

  // Between two parked bikes there is no room to walk upright past them, but enough to squeeze in sideways, and in
  // a tight row one leg goes over from the gap.
  access(v, side, exiting, pv = null) {
    const found = this.accessWith(v, side, exiting, pv, this.walker.r) || (v.type === 'bike' ? this.accessWith(v, side, exiting, pv, .24) : null);
    if (found || exiting || v.type !== 'bike') return found;
    this.row = (this.world.parkedBikes || []).filter((b) => b !== v && !b.gone && Math.hypot(b.x - v.x, b.z - v.z) < 4).map((b) => b.obb);
    try { return this.accessWith(v, side, false, pv, .08); } finally { this.row = null; }
  }

  approachHint({ kind, v }) {
    if (kind !== 'own' || v.type === 'bike' || v.type === 'auto') return '';
    const p = toLocal(v, this.walker.x, this.walker.z);
    return p.z < -v.dims.L / 2 && Math.abs(p.x) < v.dims.W / 2 ? 'Walk around to a front door' : '';
  }

  accessWith(v, side, exiting, pv, room) {
    const profile = profileFor(v);
    const door = pv?.getDoor(side);
    if (pv && !door && !['auto','bike'].includes(v.type)) return null;
    const seat = pv?.driver.position || v.seats?.[0];
    const baseZ = seat?.z ?? (v.type === 'bike' ? -.20 : v.type === 'auto' ? .37 : -.12);
    const swingZ = door?.pivot.position.z ?? baseZ + .60;
    const length = door?.length ?? Math.min(1.25, v.dims.L * .25);
    const z = door ? clamp(baseZ, swingZ-length+.14, swingZ-.27) : baseZ;
    const clearSide = side * (v.dims.W / 2 + room + .07);
    const stand = { x: clearSide, z: z + (door ? -.18 : -.11), side };
    const at = toWorld(v, stand.x, stand.z);
    if (!this.pointClear(v, at.x, at.z, room, .25, true)) {
      // A stopped patrol can overlap the front corner of a narrow auto.
      // Step back along its open side, checking the new landing and route.
      if (!exiting || door || v.type !== 'auto') return null;
      const offset = [.25,.45,.65].find(back => {
        const spot = toWorld(v, stand.x, stand.z-back);
        return this.pointClear(v,spot.x,spot.z,Math.max(this.walker.r,.29),.25,true);
      });
      if (!offset) return null;
      stand.z -= offset;
    }
    if (door) {
      for (const opening of [.15,.36,.58,.80,1.01]) {
        if (!this.sweepClear(v,door,opening)) return null;
      }
    }
    const route = exiting ? [stand] : this.route(v, stand, room === this.walker.r ? this.walker : { x: this.walker.x, z: this.walker.z, r: room });
    return route && { stand, side, route, profile, door, z, ...(room < this.walker.r && { room: room + .02, row: this.row }) };
  }

  frontPassenger(v, pv, baseZ) {
    if (pv) return pv.passengers?.find(p => p.position.x > 0 && Math.abs(p.position.z-baseZ) < .56) || null;
    return v.seats?.slice(1).find(p => p.x > 0 && Math.abs(p.z-baseZ) < .56) || null;
  }

  // Ground height where someone climbing out of the wreck `v` can stand, or null: off the road's edge,
  // inside a wall or another vehicle, or a step too high.
  wreckGround(v, x, z, floor, r = .4) {
    const y = this.footing(x, z, floor + .6);
    if (Math.abs(y - floor) > .9 || bounds(x, z, r, this.world, true, x, y)) return null;
    if (this.world.near(z).some(wall => circleOBB(x, z, r, wall, undefined, y + .25))) return null;
    return this.obstacles(v, x, z).some(o => circleOBB(x, z, r, vehicleBox(o))) ? null : y;
  }

  // Where someone put out of the vehicle stands: beside the door the player uses, clear of the body,
  // walls, other vehicles and (if possible) the crowd. Returns body-frame {x, z} or null.
  exitSpot(v, j, taken = []) {
    const spots = [];
    for (const dx of [.42,.24,.66,0]) for (const dz of [.96,-1.05,.55,-.62,1.38,-1.45]) spots.push({x:j.stand.x+j.side*dx,z:j.stand.z+dz});
    const free = (p, crowds) => {
      if (taken.some(q => Math.hypot(q.x-p.x,q.z-p.z) < .7)) return false;
      const spot = toWorld(v,p.x,p.z);
      return this.pointClear(v,spot.x,spot.z,.38,.18,crowds);
    };
    return spots.find(p => free(p,true)) || spots.find(p => free(p,false)) || null;
  }

  // Where a driver dragged out by the collar ends up: straight out from the opening, in front of the
  // player (who has stepped back along the body) and past the free edge of the open door.
  throwSpot(v, j) {
    const spots = [];
    // out through the opening as far as the road allows (the driver's side is often the median kerb),
    // then behind the player along the body
    for (const dx of [1.0,.8,.62,.48]) for (const dz of [0,-.15]) spots.push({ x:j.stand.x + j.side*dx, z:j.stand.z + dz });
    for (const dz of [-1.9,-1.6,-2.2,-1.35]) for (const dx of [.25,0,.5]) spots.push({ x:j.stand.x + j.side*dx, z:j.stand.z + dz });
    const free = (p, crowds, r = .34) => { const w = toWorld(v,p.x,p.z); return this.pointClear(v,w.x,w.z,r,.18,crowds); };
    return spots.find(p => free(p,true)) || spots.find(p => free(p,false)) || spots.find(p => free(p,false,.22)) || null;
  }

  // The carjack itself, once the door stands open: the player leans in and takes the driver by the
  // collar (both hands on his chest and neck), steps back hauling him out over the sill, and throws him
  // down behind him on the road; the driver is handed to the crowd still falling (same rig, same
  // person) and gets up and runs. Then the player steps back to the door and gets in.
  pullOut(j, v, dt, y) {
    const w = this.walker, av = w.av;
    // in by the passenger door with someone in the front passenger seat: he is put out first, through
    // the same door, while the player stands back; then the driver is dragged across and out
    if (!j.preFlee) {
      j.preFlee = true;
      const rider = j.side > 0 && v.npc && this.frontPassenger(v, v, j.z);
      const spot = rider && this.throwSpot(v, j);
      if (rider && spot) j.flee = { side:j.side, door:j.door, spot, queue:[rider], cur:null, t:0, done:false, own:false };
    }
    if (j.flee && !j.flee.done && !j.released) {
      // Step out of the passenger's path and return as they clear the sill.
      const move = smoothstep(j.flee.t,0,.37) * (1-smoothstep(j.flee.t,.78,1.15));
      const aside = toWorld(v, j.stand.x + j.side * .15 * move,
        j.stand.z + (j.flee.spot.z < j.stand.z - .5 ? .5 : -.7) * move);
      this.prepareWalker(target.set(aside.x, this.footing(aside.x, aside.z, v.y), aside.z), v.yaw - j.side * Math.PI * .49, dt, 1);
      groundShoes(av,this.world,v.y);
      if (v.npc) this.seated(v, dt);
      j.elapsed = 0;
      return;
    }
    const T = j.elapsed, npc = v.npc;
    const REACH = .56, HAUL = 1.42, SETTLE = .45;
    const heading = v.yaw - j.side * Math.PI * .49;
    if (!j.startled) { j.startled = true; this.sound('startle', w.x, y + 1, w.z); }
    // the driver: seated and flinching while the hands come in, then hauled out along the cabin path
    if (npc && !j.released) {
      if (T < REACH) this.seated(v, dt);
      else {
        // out over the sill in the first 55% of the haul, then the readable part: dragged clear and thrown
        const t = clamp((T - REACH) / HAUL, 0, 1);
        const u = 1 - ease(t);
        // Preserve the final wheel grip at the seated-to-pulled handoff,
        // then relax the wrists as the driver's arms leave the rim.
        const hands = npc.avatar.bones;
        const release = smoothstep(T - REACH, 0, .24);
        if (release < 1) {
          j.lastGrip ||= [hands.LeftHand.quaternion.clone(), hands.RightHand.quaternion.clone()];
        }
        this.transfer(j, npc.avatar, u, dt, npc);
        if (release < 1) {
          hands.LeftHand.quaternion.slerp(j.lastGrip[0], 1 - release);
          hands.RightHand.quaternion.slerp(j.lastGrip[1], 1 - release);
        }
        // stumbling as he comes: the body pitches toward the player and twists
        const s = smoothstep(1 - u, .55, 1);
        npc.avatar.bones.Spine?.rotateX(-.35 * s);
        npc.avatar.bones.Spine?.rotateZ(j.side * .25 * Math.sin(Math.PI * (1 - u)));
        npc.avatar.root.updateMatrixWorld(true);
      }
    }
    // the player: lean in and grab, then step back along the body as he hauls, then back to the door
    const haul = smoothstep(T, REACH + HAUL * .18, REACH + HAUL * .79) * (1 - smoothstep(T, REACH + HAUL, REACH + HAUL + SETTLE));
    // he steps back along the body (out of the driver's way) and swings him out past the door
    const behind = j.npcStand && j.npcStand.z < j.stand.z - .5;   // no room out from the body: he goes behind
    // (tight against the median he steps forward into the door's mouth and drags the driver out past
    // his back toward the rear of the car instead)
    const back = toWorld(v, j.stand.x + j.side * (behind ? -.05 : .10) * haul, j.stand.z + (behind ? .48 : -.62) * haul);
    this.prepareWalker(target.set(back.x, this.footing(back.x, back.z, v.y), back.z), heading + j.side * (behind ? -.55 : .55) * haul, dt, 1);
    const lean = smoothstep(T, 0, REACH * .8) * (1 - smoothstep(T, REACH + HAUL * .38, REACH + HAUL * .72));
    av.bones.Spine?.rotateX(.5 * lean);
    av.root.position.x += Math.sin(heading) * .24 * lean; av.root.position.z += Math.cos(heading) * .24 * lean;
    groundShoes(av,this.world,v.y);
    if (npc && !j.released) {
      const grabW = smoothstep(T, .05, REACH) * (1 - smoothstep(T, REACH + HAUL * .60, REACH + HAUL * .94));
      const chest = npc.avatar.bones.Spine2 || npc.avatar.bones.Spine1 || npc.avatar.bones.Spine;
      // Keep the two grips on their respective sides of the jacket
      // even as the driver's shoulders turn through the opening.
      if (chest && grabW > 0) {
        npc.avatar.root.updateMatrixWorld(true);
        const yaw = av.root.rotation.y, dx = .145*Math.cos(yaw), dz = -.145*Math.sin(yaw);
        chest.getWorldPosition(grip);
        wrist.copy(grip);
        grip.x -= dx; grip.z -= dz;
        wrist.x += dx; wrist.z += dz;
        wrist.y += .065;
        av.handTo('Right', grip, grabW);
        av.handTo('Left', wrist, grabW);
      }
    }
    w.x = back.x; w.z = back.z; w.y = this.footing(back.x, back.z, v.y);
    if (npc && !j.released && T >= REACH + HAUL) {
      j.released = true;
      const pos = npc.avatar.root.position;
      this.release(v, pos, j.side, null, true);
      this.sound('land', pos.x, y, pos.z);
      this.startFlee(j);
    }
    // passengers leaving by this same door (the far one is blocked) go before the player gets in
    if (T >= REACH + HAUL + SETTLE && !(j.flee && !j.flee.done && j.flee.door === j.door)) this.beginTransfer(j);
  }

  // The passengers get out and run once the driver has been thrown out: by the far front door (opened,
  // then pushed shut behind the last of them), or by the player's door when the far side is blocked.
  // Rear-seat passengers come forward through the front door; every one is the seated person as a full rig.
  startFlee(j) {
    const v = j.pv, groups = (v.passengers || []).slice();
    if (!groups.length || j.flee && !j.flee.done) return;
    const a = j.aperture ||= cabinAperture(v);
    const spotFor = (side) => {
      for (const dz of [-.1,-.7,.4,-1.2]) for (const dx of [.55,.35,.8]) {
        const p = { x:side * (v.dims.W / 2 + dx), z:clamp((a.rear + a.front) / 2, a.rear, a.front) + dz }, w = toWorld(v,p.x,p.z);
        if (this.pointClear(v,w.x,w.z,.32,.18,false)) return p;
      }
      return null;
    };
    let side = -j.side, door = v.getDoor?.(side), spot = spotFor(side);
    if (!door || door.owner || !spot || !this.sweepClear(v,door,1.01)) { side = j.side; door = j.door; spot = j.npcStand && { x:j.npcStand.x, z:j.npcStand.z - .3 }; }
    if (!door || !spot) return;
    j.flee = { side, door, spot, queue:groups, cur:null, t:0, done:false, own:door !== j.door };
    if (j.flee.own) door.request(j.flee,true);
  }

  stepFlee(j, dt) {
    const f = j.flee, v = j.pv;
    if (!f || f.done) return;
    if (f.own && f.door.state === 'opening') { f.door.step(dt); return; }
    if (!f.cur && f.queue.length) {
      const group = f.queue.shift();
      f.cur = { group, ...this.unseat(v, group), position:group.position.clone() };
      group.visible = false; f.t = 0;
    }
    if (f.cur) {
      const r = f.cur, fj = { pv:v, side:f.side, npcStand:f.spot, aperture:j.aperture ||= cabinAperture(v) };
      f.t += dt;
      const u = 1 - ease(clamp(f.t / 1.15, 0, 1));
      this.cabinTransfer(fj, r.avatar, u, dt, r);
      if (u <= 0) {
        v.body.remove(r.group);
        v.passengers = v.passengers.filter(p => p !== r.group);
        this.release(v, r.avatar.root.position, f.side, r);
        f.cur = null;
      }
      return;
    }
    if (f.own) {
      if (f.door.state === 'open') f.door.request(f,false);
      f.door.step(dt);
      if (f.door.state !== 'closed') return;
      f.door.release(f);
    }
    f.done = true;
  }

  // A door that something stood in the way of was left open: it falls shut as the car drives off.
  shutDoors(v, dt) {
    if (!v.doors?.size || Math.abs(v.speed || 0) < 1.2 && !v.shutting) return;
    v.shutting = false;
    for (const door of v.doors.values()) {
      if (door.angle === 0 || door.owner && door.owner !== this || !door.request(this,false)) continue;
      door.step(dt,amount=>this.sweepClear(v,door,amount));
      if (door.state !== 'closed') { v.shutting = true; continue; }
      door.release(this);
      door.pivot.getWorldPosition(doorPoint);
      this.sound('close',doorPoint.x,doorPoint.y,doorPoint.z);
    }
  }

  sweepClear(v, door, opening) {
    for (const fraction of [.23,.50,.76,1]) {
      const p=door.sample(opening,fraction,doorPoint);
      if (!this.pointClear(v,p.x,p.z,.095,p.y-v.y)) return false;
    }
    return true;
  }

  start(target, exiting = false, arrest = null) {
    if (this.active || !target?.v?.dims || target.v.interaction) return false;
    if (this.walker.tumble > 0) return false;
    if (target.v.locked) { this.message('Handle is locked. Try one at the roadside'); return false; }
    if (overturned(target.v)) {
      if (exiting && (target.v.speed > 1.2 || target.v.rigid?.omega.lengthSq() > .5 || Math.abs(target.v.rigid?.vy || 0) > 1)) { this.message('Still sliding'); return false; }
      const plan = exiting && planWreckExit(target.v, (x, z, floor, r) => this.wreckGround(target.v, x, z, floor, r));
      if (!plan) { this.message(exiting ? 'No room to climb out' : 'Vehicle is overturned'); return false; }
      const { v } = target;
      this.active = v.interaction = { target, v, pv: v, exiting, plan, phase: 'transfer', elapsed: 0, age: 0, progress: 1, support: 0, side: plan.side || -1, origin: new THREE.Vector3(v.x, v.y, v.z) };
      this.sound('handle', v.x, v.y + .8, v.z);
      return true;
    }
    if (target.kind === 'parked') {
      // an empty parked car: make sure a door can be reached before it becomes a drivable vehicle
      if (![-1,1].some(side => this.access(target.v, side, false, null))) { this.message('No room to use the door or mount'); return false; }
      target = { kind:'own', v:this.adopt(target.v) };
    }
    const { v } = target;
    if (exiting && Math.abs(v.speed || 0) > .9 && Math.abs(v.speed) < EXIT_SPEED) {
      // still rolling: the interaction holds the handbrake (PlayerVehicle.update), the door follows
      this.active = v.interaction = { target, v, pv: v, exiting, phase: 'halt', elapsed: 0, age: 0, progress: 1, support: 1, side: -1, origin: new THREE.Vector3(v.x, v.y, v.z) };
      return true;
    }
    if (Math.abs(v.speed || 0) > (exiting ? .9 : target.kind === 'ai' ? AI_TAKE_SPEED : 2.2) || Math.abs(v.spin || 0) > .3 || Math.abs(v.lean || 0) > .65 && exiting) return false;
    const pv = target.kind === 'own' ? v : null;
    const position = toLocal(v, this.walker.x, this.walker.z);
    const occupied = !exiting && (target.kind === 'ai' || pv?.npc);
    const nearSide = Math.sign(position.x) || -1;
    // a driver is pulled out of the driver's door; when that side is blocked (the median, a car alongside)
    // the passenger door is used instead and whoever sits in front of it gets out first
    const sides = occupied && v.type !== 'bike' ? [-1, 1] : v.type === 'bike' || v.type === 'auto' ? [nearSide, -nearSide] : [-1, 1];
    let chosen=arrest;
    for (const side of sides) {
      if (chosen) break;
      chosen = this.access(v,side,exiting,pv);
      if (chosen) break;
    }
    if (!chosen) {
      this.message((!exiting && this.approachHint(target)) || 'No room to use the door or mount');
      return false;
    }
    const j = { target, v, pv, occupied, exiting, ...chosen, phase: pv ? (exiting ? 'reach' : 'approach') : 'stop', elapsed: 0, age: 0, progress: exiting ? 1 : 0, support: exiting ? 1 : 0, origin: new THREE.Vector3(v.x, v.y, v.z) };
    if (arrest) {
      j.arrest=true;
      j.phase='transfer';
      j.progress=1;
      j.door?.request(j,true);
    }
    this.active = j;
    v.interaction = j;
    if (!pv) v.jacked = true;
    return true;
  }

  next(j, phase) {
    j.phase = phase; j.elapsed = 0;
    this.last = phase;
  }

  beginTransfer(j) {
    this.next(j,!j.exiting && j.pv.type === 'bike' && Math.abs(j.pv.lean) > .40 ? 'righting' : 'transfer');
  }

  cancel(quiet = false) {
    const j = this.active;
    if (!j) return false;
    if (!['stop','halt','approach','align','reach','open'].includes(j.phase)) {
      if (!quiet) this.message('Finishing the current movement');
      return false;
    }
    if (j.door && j.door.state !== 'closed') this.close(j,false);
    else this.finish(j,false);
    return true;
  }

  finish(j, completed) {
    const f = j.flee;
    if (f && !f.done) {
      // cut short: whoever is half out is let go where he is; the far door is left to the next user
      if (f.cur) { j.pv.body.remove(f.cur.group); j.pv.passengers = j.pv.passengers.filter(p => p !== f.cur.group); this.release(j.pv, f.cur.avatar.root.position, f.side, f.cur); }
      if (f.own) f.door.release(f);
      f.done = true;
    }
    j.door?.release(j);
    if (j.plan?.side) j.pv.getDoor?.(j.plan.side)?.release(j);
    if (j.target.kind === 'ai') {
      j.target.v.jacked = false;
      j.target.v.interaction = null;
    }
    if (j.pv) j.pv.interaction = null;
    this.walker.av.doorContact = null;
    this.active = null;
    this.last = completed ? 'complete' : 'cancelled';
    if (completed) this.complete(j.pv, j.exiting);
  }

  prepareWalker(pos, yaw, dt, slot, planted = false) {
    const w = this.walker;
    w.x = pos.x; w.y = pos.y; w.z = pos.z; w.yaw = yaw;
    w.vx = w.vz = w.vy = w.speed = 0; w.ground = true; w._px = w.x;
    w.group.position.copy(pos); w.group.rotation.set(0,yaw,0,'YXZ');
    w.group.scale.setScalar(slot || 1);
    // Planted, the feet stay where he stopped, soles on the paving. Otherwise the caller places them.
    w.av.move(0, dt, 'idle', 'walk', 0, planted ? {phase:w.phase, groundAt:(x,z,y)=>this.footing(x,z,y), standing:true, alignFeet:true, flatIdle:true, poise:1} : {lockFeet:false, poise:1});
  }

  // Sets one shoe down at (x, z), toes along `yaw`: level, or along a slope, and by its sole rather than its ankle.
  // Where the leg is too short for that he stands on the toes.
  shoeTo(av, index, x, z, yaw, level, weight = 1, lift = 0) {
    const f = av.feet[index];
    if (!f?.ankle || !f.toe || !av.sole) return;
    const s = Math.sin(yaw), c = Math.cos(yaw), heel = this.footing(x - s*.07, z - c*.07, level), ball = this.footing(x + s*.17, z + c*.17, level);
    // a kerb's edge is no slope: the shoe rests on the higher of the two
    const slope = Math.abs(ball - heel) < .06, ground = slope ? this.footing(x, z, level) : Math.max(heel, ball), pitch = slope ? Math.atan2(heel - ball, .24) : 0;
    f.ankle.getWorldPosition(shoeFrom); f.ankle.getWorldQuaternion(shoeWas);
    const turn = (angle, x, y, z) => {
      f.ankle.getWorldQuaternion(shoeQ).premultiply(leanQ.setFromAxisAngle(leanAxis.set(x,y,z),angle));
      f.ankle.parent.getWorldQuaternion(leanParent);
      f.ankle.quaternion.copy(leanParent.invert().multiply(shoeQ));
      f.ankle.updateMatrixWorld(true);
    };
    let height = ground + lift + .11;
    for (let pass = 0; pass < 3; pass++) {
      av.footTo(index, foot.set(x, height, z));
      av.levelShoe(f, 1);
      f.ankle.getWorldPosition(shoeUp); f.toe.getWorldPosition(shoeToe).sub(shoeUp);
      turn(angle(Math.atan2(shoeToe.x, shoeToe.z), yaw), 0, 1, 0);
      if (pitch) turn(pitch, c, 0, -s);
      const gap = av.soleY(index) - ground - lift - (slope ? -Math.abs(ball - heel)*.35 : 0);
      if (Math.abs(gap) < .003) break;
      if (pass === 2) { if (gap > .004) turn(Math.min(.7, Math.asin(Math.min(.65, gap / .19))), c, 0, -s); break; }
      height -= gap;
    }
    if (weight >= 1) return;
    // part of the way only: from where the foot was
    f.ankle.getWorldPosition(foot); f.ankle.getWorldQuaternion(shoeQ);
    av.footTo(index, foot.lerp(shoeFrom, 1 - weight));
    f.ankle.parent.getWorldQuaternion(leanParent);
    f.ankle.quaternion.copy(leanParent.invert().multiply(shoeWas.slerp(shoeQ, weight)));
    f.ankle.updateMatrixWorld(true);
  }

  // Where a foot is put to the ground beside the machine, astride it or stepping up to it.
  besideBike(v, side) {
    const at = toWorld(v, side * ((v.bikeFit?.ankle[0] ?? v.dims.W * .23) + .074), .02);
    at.yaw = v.yaw + side * .16;
    return at;
  }

  // The two feet of somebody astride: on the pegs, the left boot down at a stop.
  ridingFeet(v, av) {
    if (v.bootDown > .02) {
      const at = this.besideBike(v, 1);
      this.shoeTo(av, 0, at.x, at.z, at.yaw, v.y, v.bootDown);
    }
  }

  handle(j, av, amount, inside = false, adjust = false) {
    if (!j.door) return Infinity;
    const door = j.door;
    door.grip(grip, inside);
    door.outward(normal);
    if (inside) normal.negate();
    const side = j.side < 0 ? 'Right' : 'Left';
    if (adjust) {
      const arm = av.bones[side+'Arm'];
      const fore = av.bones[side+'ForeArm'], hand = av.bones[side+'Hand'];
      if (arm && fore && hand) {
        if (!inside) av.feet.forEach((f,i)=>f.ankle?.getWorldPosition(standingFeet[i]));
        arm.getWorldPosition(shoulder);
        fore.getWorldPosition(elbow);
        hand.getWorldPosition(wrist);
        const reach=shoulder.distanceTo(elbow)+elbow.distanceTo(wrist);
        target.subVectors(grip,shoulder);
        const dist = target.length();
        // seated: the hips only shuffle to the seat edge; the rest of the reach is the torso leaning
        // toward the handle, so the body never slides off the seat into the dash or the door
        const budget = inside ? .10 : .31;
        const need = Math.max(0,dist-reach+.095);
        target.setY(0).clampLength(0,Math.min(budget,need)*amount);
        const shuffled = target.length();
        av.root.position.add(target);
        av.bones.Spine?.rotateX(-.07*amount);
        av.root.updateMatrixWorld(true);
        const spine = av.bones.Spine;
        if (spine && need > shuffled && (inside || j.pv.shellDoors)) {
          leanAxis.set(0,1,0).cross(target.subVectors(grip,shoulder).setY(0)).normalize();
          const tilt = Math.min(.75, Math.asin(Math.min(1,(need-shuffled+.03)/.50))) * amount;
          spine.parent.getWorldQuaternion(leanParent);
          leanQ.setFromAxisAngle(leanAxis, tilt);
          spine.quaternion.premultiply(leanTmp.copy(leanParent).invert().multiply(leanQ).multiply(leanParent));
          av.root.updateMatrixWorld(true);
        }
        if (!inside) {
          // The player stands above the door on a cross slope: bend the knees for a low handle.
          arm.getWorldPosition(shoulder);
          target.subVectors(grip,shoulder);
          const short = target.length() - reach + .05;
          if (short > 0 && target.y < -.1) {
            av.root.position.y -= Math.min(.22, short * target.length() / -target.y) * amount;
            av.root.updateMatrixWorld(true);
          }
          av.feet.forEach((f,i)=>{ if (f.ankle) av.footTo(i,standingFeet[i],.92); });
        }
      }
    }
    if (!inside) groundShoes(av,this.world,j.pv.y);
    return av.contactHand(side,grip,normal,amount);
  }

  close(j, completed) {
    j.completed=completed;
    this.next(j,'close');
  }

  drivePose(v, dt) {
    const w = this.walker, av = w.av, bike = v.type === 'bike';
    v.driver.getWorldPosition(hip);
    const steering = v.steerAngle || 0;
    this.driverClock += dt;
    this.seatLook = THREE.MathUtils.damp(this.seatLook, v.vf < -.4 ? -.82 : clamp(steering * 1.05, -.4, .4), 5, dt);
    this.prepareWalker(hip, v.yaw, dt, v.driver.scale.x);
    const breath = Math.sin(this.driverClock * 2.9) * .012;
    // The handlebar is attached to the frame mesh. Carry the rider
    // through the same bank and pitch before solving both arms.
    v.body.getWorldQuaternion(w.group.quaternion);
    if (bike) {
      // Ease the left boot down at a stop. Keep the other foot over the brake.
      const planted = 1 - THREE.MathUtils.smoothstep(Math.abs(v.speed), .18, 1.35);
      v.bootDown = THREE.MathUtils.damp(v.bootDown ?? planted, planted, 11, dt);
      const load = clamp((v.accelLong || 0) * .009, -.045, .07);
      v.tuck = THREE.MathUtils.damp(v.tuck || 0, load + .085 * THREE.MathUtils.smoothstep(Math.abs(v.speed), 7, 23), 6, dt);
    }
    const pitch = bike
      ? (v.bikeFit?.pitch ?? .14) + v.tuck * (1 - smoothstep(Math.abs(steering), .28, .62))
      : (v.fit?.pitch || 0) + clamp(-(v.accelLong || 0) * .008, -.035, .075);
    av.seatPose(bike ? 'bike' : 'car', 1, hip, pitch + breath, bike ? 0 : -v.body.rotation.z * .28, this.seatLook);
    av.seatedGaze(this.driverClock, v.vf < -.4 ? this.seatLook : steering);
    if (v.bars || v.handlebar) {
      // Rotate the shoulder line into a tight turn so the outside arm
      // can still reach the grip at full steering lock.
      av.riderTurn(v.handlebar ? v.handlebar.rotation.y : steering, v.body.rotation.z, v.tuck);
    }
    this.drivingHands(v, av);
    if (bike) this.ridingFeet(v, av);
    if (!v.interaction && ['Thar','Roxx','ScorpioS11'].includes(v.variant) && v.vf > 0) {
      const gear = [3.8,8.9,14,21,31].filter(speed=>v.vf>speed).length;
      if (gear !== this.gear && this.gear !== undefined && !this.shifting) this.shifting=.44;
      this.gear=gear;
      if (this.shifting) {
        this.shifting=Math.max(0,this.shifting-dt);
        grip.set(v.driver.position.x+v.dims.W*.19,v.driver.position.y-.05,v.driver.position.z+.18);
        v.body.localToWorld(grip);
        av.handTo('Left',grip,Math.sin(this.shifting/.44*Math.PI)*.92);
      }
    }
  }

  drivingHands(v, av, influence = 1, releasing = false) {
    const bike = v.type === 'bike', wheel = v.steerWheel;
    if (bike && v.bikeFit) return av.bikeContacts(v, influence);
    for (const [name, side] of [['Left',1],['Right',-1]]) {
      if (!bike && v.fit && !releasing && influence > 0) {
        const fit = v.fit, bars = !!v.handlebar;
        const frame = wheel || v.handlebar || v.body;
        // Slide palms around the rim instead of crossing wrists at full lock.
        const limit = fit.slide ?? (wheel ? .72 : .38);
        const turn = bars ? 0 : clamp(-v.steerAngle * 14, -limit, limit);
        const angle = turn - (wheel?.rotation.z || 0) + side * (bars ? 0 : fit.hold || 0);
        const radius = wheel ? wheel.userData.rimRadius - .016 : fit.span;
        const rake = frame === v.body && fit.rake || 0, over = bars ? 0 : Math.sin(fit.over || 0);
        grip.set(side * radius * Math.cos(angle), side * radius * Math.sin(angle), -.028 * over);
        if (rake) grip.applyAxisAngle(leanAxis.set(1,0,0),rake);
        if (frame === v.body) grip.add(localSeat.set(fit.controlX, fit.controlY, fit.controlZ));
        frame.localToWorld(grip);
        gripDirection.set(side * Math.cos(angle) * over,(bars ? -.36 : .12) + side * Math.sin(angle) * over,Math.sqrt(1 - over * over));
        if (bars) gripSpan.set(side,0,0);
        else gripSpan.set(Math.sin(angle),-Math.cos(angle),0);
        // Through the rim and along it, however flat the wheel lies.
        if (rake) { gripDirection.applyAxisAngle(leanAxis,rake); gripSpan.applyAxisAngle(leanAxis,rake); }
        gripDirection.transformDirection(frame.matrixWorld);
        gripSpan.transformDirection(frame.matrixWorld);
        av.gripControl(name, grip, gripDirection, gripSpan, influence);
        foot.set(fit.x + side * (bars ? .19 : .115), fit.floor + .085*av.root.scale.x, fit.ankleZ);
        v.body.localToWorld(foot);
        av.footTo(side > 0 ? 0 : 1, foot, influence);
        continue;
      }
      if (!bike && wheel) {
        const r = wheel.userData.rimRadius * .93;
        // Riders regrip as the rim passes the bottom of the wheel.
        const regrip = v.steerAngle * 14 - clamp(v.steerAngle * 14, -1.9, 1.9);
        grip.set(side * r * Math.cos(regrip), side * r * Math.sin(regrip), -.022);
        wheel.localToWorld(grip);
      } else {
        const width = bike ? v.dims.W * .31 : .17;
        localSeat.copy(v.driver.position);
        grip.set(localSeat.x + side * width, localSeat.y + (bike ? .24 : .25), localSeat.z + (bike ? .53 : .42));
        grip.x += (v.steerAngle || 0) * .12;
        grip.z -= side * (v.steerAngle || 0) * .12;
        v.body.localToWorld(grip);
      }
      // During extraction the shoulder turns past the wheel. Interpolate
      // the wrist target instead of blending across opposing elbow rotations.
      if (!bike && !releasing && wheel) av.reachControl(name, grip, influence, true);
      else if (releasing && influence > 0 && influence < 1) {
        av.bones[name+'Hand'].getWorldPosition(wrist);
        av.handTo(name, wrist.lerp(grip,influence), 1);
      } else av.handTo(name, grip, influence);
      if (bike) {
        const scooter = profileFor(v) === profiles.scooter;
        foot.set(side * v.dims.W * .23, scooter ? .43 : .35, v.driver.position.z + (scooter ? .39 : -.09));
        v.body.localToWorld(foot);
        av.footTo(side > 0 ? 0 : 1, foot, influence);
      }
    }
  }

  // Into and out of an auto, which has no doors.
  transfer(j, av, u, dt, npc = null) {
    if (j.door) return this.cabinTransfer(j, av, u, dt, npc);
    const v = j.pv, stand = npc ? j.npcStand : j.stand;
    if (v.type === 'bike') return this.bikeTransfer(j, av, u, dt, npc, stand);
    const base = toWorld(v, stand.x, stand.z);
    const ground = this.footing(base.x, base.z, v.y);
    const scale = npc?.scale ?? v.driver.scale.x;
    const start = smoothstep(u, .04, .47), slide = smoothstep(u, .28, .89), legs = smoothstep(u, .24, .98);
    const entryHeading = v.yaw - j.side * Math.PI * .49;
    const facing = entryHeading + angle(entryHeading, v.yaw) * smoothstep(u, .20, .90);
    if (npc) {
      av.root.scale.setScalar(scale);
      av.root.rotation.set(0,facing,0,'YXZ');
      av.root.position.set(base.x,ground,base.z);
      av.move(0,dt);
    } else this.prepareWalker(target.set(base.x, ground, base.z), facing, dt, lerp(1,scale,start));
    if (!av.bones.Hips) return;
    av.bones.Hips.getWorldPosition(hip);
    localSeat.copy(npc?.position || v.driver.position);
    v.body.localToWorld(localSeat);
    // the idle clip carries its soles a little under the root: stand on them
    if (!npc && av.sole) { av.feet.forEach((f) => av.levelShoe(f,1)); hip.y += clamp(ground + .003 - Math.min(av.soleY(0), av.soleY(1)), 0, .08); }
    const portal = toWorld(v, j.side * (v.dims.W * .5 + .03), j.z);
    const middle = smoothstep(u, .07, .48);
    hip.x = lerp(lerp(base.x, portal.x, middle), localSeat.x, slide);
    hip.z = lerp(lerp(base.z, portal.z, middle), localSeat.z, slide);
    hip.y = lerp(hip.y, localSeat.y, start) - .17 * Math.sin(Math.PI * slide);
    av.seatPose('car', legs, hip, .51 * Math.sin(Math.PI * start), j.side * .15 * Math.sin(Math.PI * slide), 0, 1);
    if (npc) return;
    const outer = j.side < 0 ? 1 : 0, weight = 1 - smoothstep(u,.23,.68);
    foot.set(base.x + Math.cos(v.yaw) * j.side * .06, ground + .085, base.z - Math.sin(v.yaw) * j.side * .06);
    av.footTo(outer, foot, weight * smoothstep(u,0,.15));
    // neither shoe goes through the road on the way
    if (av.sole) for (const i of [0,1]) {
      const { ankle } = av.feet[i];
      if (!ankle) continue;
      for (let pass = 0; pass < 2; pass++) {
        ankle.getWorldPosition(foot);
        const under = this.footing(foot.x, foot.z, v.y) + .004 - av.soleY(i);
        if (under <= 0) break;
        foot.y += under; av.footTo(i, foot);
      }
    }
    if (j.arrest) groundShoes(av,this.world,v.y);
    this.walker.x = av.root.position.x; this.walker.z = av.root.position.z;
    this.walker.y = Math.max(ground, av.root.position.y);
  }

  // Onto a two-wheeler and off it: one step up beside it, the weight on that foot while the far leg goes over the
  // pillion seat, then down on the saddle. u = 0 is standing beside it, 1 is astride.
  bikeTransfer(j, av, u, dt, npc, stand) {
    const v = j.pv, base = toWorld(v, stand.x, stand.z), ground = this.footing(base.x, base.z, v.y);
    const scale = npc?.scale ?? v.driver.scale.x, entryHeading = v.yaw - j.side * Math.PI * .49;
    const near = j.side < 0 ? 1 : 0, far = 1 - near;
    v.bootDown ??= 1;
    const key = npc ? 'npcStance' : 'stance';
    // Getting on, he starts from the very stance he stopped in.
    const read = () => ({ hip: av.bones.Hips.getWorldPosition(new THREE.Vector3()), feet: av.feet.map((f) => {
      const at = f.ankle.getWorldPosition(new THREE.Vector3()), toe = f.toe.getWorldPosition(shoeToe);
      return { x:at.x, z:at.z, yaw:Math.atan2(toe.x-at.x,toe.z-at.z), up:0, set:legSet(f, av.root.rotation.y) };
    }) });
    if (!j[key] && !npc && !j.exiting) {
      av.root.updateMatrixWorld(true); j[key] = read();
      // a foot still coming down from the last step finishes that first
      if (av.sole) j[key].feet.forEach((f,i) => { f.up = clamp(av.soleY(i) - this.footing(f.x,f.z,v.y), 0, .2); });
    }
    const facing = entryHeading + angle(entryHeading, v.yaw) * smoothstep(u, .20, .90);
    const pose = (yaw) => {
      if (npc) {
        av.root.scale.setScalar(scale);
        av.root.rotation.set(0,yaw,0,'YXZ');
        av.root.position.set(base.x,ground,base.z);
        av.move(0,dt,'idle','walk',0,{lockFeet:false});
      } else this.prepareWalker(target.set(base.x, ground, base.z), yaw, dt, lerp(1,scale,smoothstep(u,.04,.47)));
      av.root.updateMatrixWorld(true);
    };
    if (!j[key]) {
      // where he will stand: the idle stance beside the machine, raised until its soles are on the ground
      pose(entryHeading);
      av.feet.forEach((f) => av.levelShoe(f,1));
      const sunk = ground + .003 - Math.min(av.soleY(0), av.soleY(1));
      j[key] = read(); j[key].hip.y += sunk;
    }
    pose(facing);
    const from = j[key], slide = smoothstep(u, .28, .89), middle = smoothstep(u, .03, .38), start = smoothstep(u, .04, .47);
    localSeat.copy(npc?.position || v.driver.position); v.body.localToWorld(localSeat);
    const portal = toWorld(v, j.side * (v.dims.W * .5 - .02), j.z);
    hip.set(lerp(lerp(from.hip.x, portal.x, middle), localSeat.x, slide), lerp(from.hip.y, localSeat.y, start) + .055 * Math.sin(Math.PI * slide),
      lerp(lerp(from.hip.z, portal.z, middle), localSeat.z, slide));
    av.seatPose('bike', smoothstep(u, .24, .98), hip, .25 * Math.sin(Math.PI * start) + .20 * Math.sin(Math.PI * smoothstep(u, .26, .82)) + (v.bikeFit?.pitch ?? .14) * slide, j.side * .15 * Math.sin(Math.PI * slide), 0, 1);
    this.drivingHands(v, av, smoothstep(u, .33, .88));
    this.mountFeet(j, av, u, from, near, far);
    if (npc) return;
    this.walker.x = av.root.position.x; this.walker.z = av.root.position.z;
    this.walker.y = Math.max(ground, av.root.position.y);
  }

  mountFeet(j, av, u, from, near, far) {
    const v = j.pv, s = j.side, astride = smoothstep(u, .96, 1);
    if (astride) this.ridingFeet(v, av);
    // Both feet as they will be astride, to arrive exactly there.
    av.feet.forEach((f, i) => {
      const end = seatedFoot[i], sign = i ? -1 : 1, fit = v.bikeFit;
      [f.thigh, f.shin, f.ankle].forEach((bone, k) => end.leg[k].copy(bone.quaternion));
      if (fit) foot.set(sign * fit.ankle[0], fit.ankle[1], fit.ankle[2]);
      else foot.set(sign * v.dims.W * .23, .35, v.driver.position.z - .09);
      av.footTo(i, v.body.localToWorld(foot)); av.restFoot(i, v.body);
      if (!i) this.ridingFeet(v, av);
      f.ankle.getWorldPosition(end.at); f.ankle.getWorldQuaternion(end.turn);
      if (i === far) legSet(f, v.yaw, end.set);
    });
    const settle = (i, amount) => {
      const { ankle } = av.feet[i];
      ankle.getWorldQuaternion(shoeQ).slerp(seatedFoot[i].turn, amount);
      ankle.parent.getWorldQuaternion(leanParent);
      ankle.quaternion.copy(leanParent.invert().multiply(shoeQ));
      ankle.updateMatrixWorld(true);
    };
    // the near foot: a step in, there it stands, and up to its peg once he sits (the left one stays down at a stop)
    const spot = this.besideBike(v, s), rest = from.feet[near], step = smoothstep(u, .02, .175), landing = 1 - smoothstep(u, 0, .05);
    this.shoeTo(av, near, lerp(rest.x, spot.x, step), lerp(rest.z, spot.z, step), rest.yaw + angle(rest.yaw, spot.yaw) * step, v.y, 1, rest.up * landing + .09 * Math.sin(Math.PI * step));
    const peg = smoothstep(u, .85, .97);
    if (near === 1 && peg) {
      av.feet[near].ankle.getWorldPosition(foot).lerp(seatedFoot[near].at, peg);
      foot.y += .04 * Math.sin(Math.PI * peg);
      av.footTo(near, foot); settle(near, peg);
    }
    // the far one: up behind him, over the tail and down on the other side
    const away = from.feet[far], over = steady(clamp((evenly(u) - .27) / .57, 0, 1)), seat = v.driver.position;
    this.shoeTo(av, far, away.x, away.z, away.yaw, v.y, 1, away.up * landing);
    if (over) {
      const [a, b, c, d, e] = swing.points;
      v.body.worldToLocal(av.feet[far].ankle.getWorldPosition(a));
      b.set(s * .52, seat.y - .28, seat.z - .58); c.set(s * .02, seat.y + .17, seat.z - .80); d.set(-s * .38, seat.y - .14, seat.z - .36);
      v.body.worldToLocal(e.copy(seatedFoot[far].at));
      const { thigh, shin, ankle } = av.feet[far];
      swing.updateArcLengths();
      const along = swing.getUtoTmapping(over);   // at an even pace however the points lie
      const heading = av.root.rotation.y, stood = away.set, sat = seatedFoot[far].set, mix = smoothstep(over, .1, .95);
      const leave = smoothstep(over, 0, .12), own = [thigh, shin, ankle].map((bone, k) => legWas[k].copy(bone.quaternion));
      const swingTo = () => {
        // the knee faces the way the leg turns in the hip, as it does standing and sitting
        thigh.getWorldPosition(legDir).sub(foot).negate().normalize();
        kneeWay.set(0, 0, 1).applyQuaternion(hang(legTurn, legDir, heading));
        reach(thigh, shin, ankle, foot, kneeWay);
        thigh.getWorldPosition(legDir); shin.getWorldPosition(shinDir); ankle.getWorldPosition(kneeWay);
        kneeWay.sub(shinDir).normalize(); legDir.subVectors(shinDir, legDir).normalize(); shinDir.copy(kneeWay);
        hang(legTurn, legDir, heading);
        const lower = legLower.copy(legTurn).premultiply(legHold.setFromUnitVectors(legDir, shinDir));
        turnTo(thigh, legTurn.multiply(legHold.copy(stood.thigh).slerp(sat.thigh, mix)));
        turnTo(shin, lower.multiply(legHold.copy(stood.shin).slerp(sat.shin, mix)));
        ankle.quaternion.copy(stood.ankle);
        if (leave < 1) [thigh, shin, ankle].forEach((bone, k) => bone.quaternion.slerp(own[k], 1 - leave));
        thigh.updateMatrixWorld(true);
        settle(far, smoothstep(along, .55, 1));
      };
      v.body.localToWorld(swing.getPoint(along, foot)); swingTo();
      // the toes do not trail through the road as the foot leaves it and comes down
      const under = av.sole ? this.footing(foot.x, foot.z, v.y) + .004 - av.soleY(far) : 0;
      if (under > 0) { foot.y += under; swingTo(); }
    }
    if (astride) av.feet.forEach((f, i) => { [f.thigh, f.shin, f.ankle].forEach((bone, k) => bone.quaternion.slerp(seatedFoot[i].leg[k], astride)); f.thigh.updateMatrixWorld(true); });
  }

  // Getting through a real door aperture: swivel and slide forward off the B-pillar, legs out
  // over the sill, sit on the seat edge with the head ducked, stand up clear of the body, then
  // step back to the closing spot. u = 0 is standing outside, 1 is seated.
  cabinTransfer(j, av, u, dt, npc) {
    const v = j.pv, s = j.side, stand = npc ? j.npcStand : j.stand;
    const base = toWorld(v, stand.x, stand.z);
    const ground = this.footing(base.x, base.z, v.y);
    const scale = npc?.scale ?? v.driver.scale.x;
    const seat = npc?.position || v.driver.position;
    const a = j.aperture ||= cabinAperture(v);
    // Shoulders are ~0.22 m either side of the hip once turned to the door: keep them off the B-pillar.
    const zP = clamp(seat.z + .12, a.rear + .29, a.front - .32);
    const keys = cabinKeys;
    keys[1].set(s * (a.body + .20), 0, zP - .03);
    keys[2].set(s * (a.body - .13), Math.max(seat.y + .02, a.sill + .30), zP);
    keys[3].set(seat.x + s * .10, seat.y + .02, zP);
    keys[4].set(seat.x, seat.y, seat.z);
    const turn = [0, .17, .33, .16, 0];
    // segment index along u (keys at u = 0, .30, .56, .80, 1 -> reversed list: stand, rise, edge, swivel, seat)
    const knots = [0, .30, .56, .80, 1];
    let k = 0; while (k < 3 && u > knots[k + 1]) k++;
    const t0 = (u - knots[k]) / (knots[k + 1] - knots[k]), t = lerp(t0, ease(t0), .6);
    const outward = lerp(turn[k], turn[k + 1], t);
    // Evicted occupants keep turning outwards, rather than spinning
    // back towards the seat in the last step of a forced exit.
    const towardCar = (npc || j.pulled ? s : -s) * Math.PI * .49;
    const facing = v.yaw + (k === 0 ? lerp(towardCar, s * Math.PI * outward, ease(t0)) : s * Math.PI * outward);
    const grow = smoothstep(u, .25, .7);
    if (npc) {
      av.root.scale.setScalar(scale);
      av.root.rotation.set(0,facing,0,'YXZ');
      av.root.position.set(base.x,ground,base.z);
      av.move(0,dt);
    } else this.prepareWalker(target.set(base.x, ground, base.z), facing, dt, lerp(1,scale,grow));
    if (!av.bones.Hips) return;
    // where this body stands at rest: the first key, and the feet to return to
    av.root.updateMatrixWorld(true);
    av.bones.Hips.getWorldPosition(hip);
    av.feet.forEach((f,i)=>f.ankle?.getWorldPosition(standingFeet[i]));
    const standHip = hip.y - ground;
    keys[1].y = lerp(seat.y, standHip, .55);
    const from = k === 0 ? cabinWorld.copy(hip) : this.bodyPoint(v, keys[k], cabinWorld);
    const to = this.bodyPoint(v, keys[k + 1], cabinTo);
    hip.lerpVectors(from, to, t);
    const sitting = smoothstep(u, .22, .62);
    const duck = .46 * smoothstep(u, .18, .5) * (1 - smoothstep(u, .78, .98));
    av.seatPose('car', sitting, hip, duck, s * .10 * Math.sin(Math.PI * smoothstep(u,.3,.8)), 0, 1);
    // Feet: the door-side foot leads out and plants on the road beside the sill; the other follows.
    const outer = s < 0 ? 1 : 0, inner = 1 - outer;
    const well = this.bodyPoint(v, footKey.set(seat.x + s * .12, a.floor + .10, seat.z + .52), cabinFoot);
    const plantOuter = this.bodyPoint(v, footKey.set(s * (a.body + .30), 0, zP + .12), cabinPlant);
    plantOuter.y = ground + .085;
    const plantInner = this.bodyPoint(v, footKey.set(s * (a.body + .26), 0, zP - .16), cabinPlant2);
    plantInner.y = ground + .085;
    const sillTop = v.body.localToWorld(footKey.set(s * a.body, a.sill + .16, zP)).y;
    this.stepFoot(av, outer, standingFeet[outer], plantOuter, well, u, j.pulled ? [0,.24] : [.0, .14], j.pulled ? [.53,.94] : [.60, .84], sillTop);
    this.bodyPoint(v, footKey.set(seat.x - s * .12, a.floor + .10, seat.z + .55), well);
    this.stepFoot(av, inner, standingFeet[inner], plantInner, well, u, j.pulled ? [.06,.31] : [.14, .28], j.pulled ? [.35,.77] : [.44, .70], sillTop);
    // Match the seated pose at the handoff to driving. Passengers have
    // their own seated animation and never reach for the steering wheel.
    if (!npc || npc === v.npc) this.drivingHands(v,av,smoothstep(u,j.pulled || npc ? .58 : .62,.99),j.pulled || !!npc);
    if (u < .75) groundShoes(av,this.world,v.y);
    if (!npc) {
      this.walker.x = av.root.position.x; this.walker.z = av.root.position.z;
      this.walker.y = Math.max(ground, av.root.position.y);
    }
  }

  bodyPoint(v, local, out) {
    return v.body.localToWorld(out.copy(local));
  }

  // One foot's trip: rest -> road plant (between `ground` u-range) -> over the sill -> footwell.
  stepFoot(av, index, rest, plant, well, u, ground, sill, sillTop) {
    if (!av.feet[index]?.ankle) return;
    let weight = 1;
    if (u <= ground[1]) {
      const t = smoothstep(u, ground[0], ground[1]);
      foot.lerpVectors(rest, plant, t);
      foot.y += Math.sin(Math.PI * t) * .10;
      weight = smoothstep(u, ground[0], ground[0] + .07);
    } else if (u <= sill[0]) foot.copy(plant);
    else {
      const phase = clamp((u - sill[0]) / (sill[1] - sill[0]), 0, 1);
      // Raise the shoe outside the door, carry it over the rocker, then lower it inside.
      foot.lerpVectors(plant, well, smoothstep(phase, .20, .84));
      const clearance = Math.max(sillTop + .04, well.y);
      foot.y = lerp(plant.y, clearance, smoothstep(phase, 0, .30));
      foot.y = lerp(foot.y, well.y, smoothstep(phase, .78, 1));
      weight = 1 - smoothstep(u, sill[1], 1);
    }
    av.footTo(index, foot, weight);
  }

  update(dt, mode, car, input, cameraYaw, solids) {
    const j = this.active;
    if (!j) {
      if (mode === 'car') { this.drivePose(car,dt); this.shutDoors(car,dt); }
      return false;
    }
    const w = this.walker;
    j.age += dt; j.elapsed += dt;
    if (j.phase === 'stop') {
      if (!j.v.active || j.age > 3.6) { this.finish(j,false); return false; }
      this.walk(j, dt, input, cameraYaw, solids);
      if (this.active !== j) return false;
      if (j.v.speed <= .20) {
        const zone = this.access(j.v, j.side, false, null);
        if (!zone) { this.finish(j,false); return false; }
        j.pv = this.promote(j.target.v);
        const live = this.access(j.pv, j.side, false, j.pv);
        if (!live) { this.finish(j,false); return false; }
        Object.assign(j, live);
        j.pv.interaction = j;
        j.origin.set(j.pv.x,j.pv.y,j.pv.z);
        this.next(j,'approach');
      }
      return true;
    }
    const v = j.pv;
    if (!v.group.parent) { this.finish(j,false); return false; }
    if (j.phase === 'halt') {
      this.drivePose(v, dt);
      if (Math.abs(v.speed) > .3 && j.age < 3) return true;
      this.finish(j, false);
      return Math.abs(v.speed) < .9 && this.start(j.target, true);
    }
    if (j.plan) { if (stepWreckExit(j, dt, this.wreckJobs)) this.finish(j, true); return true; }
    if (j.flee) this.stepFlee(j, dt);
    w.av.doorContact=null;
    const drift = Math.hypot(v.x-j.origin.x,v.z-j.origin.z);
    if (drift > .35 && ['stop','approach','align','reach','open'].includes(j.phase) && this.cancel()) {
      this.message('Vehicle moved'); return false;
    }
    if (j.phase === 'approach' || j.phase === 'align') {
      this.walk(j, dt, input, cameraYaw, solids);
      if (this.active !== j) return false;
      if (j.stalled > 3.5) { this.finish(j,false); this.message('Path to vehicle blocked'); }
      return true;
    }
    const at = toWorld(v, j.stand.x, j.stand.z), y = this.footing(at.x, at.z, v.y);
    const heading = v.yaw - j.side * Math.PI * .49;
    if (j.phase === 'reach' && j.elapsed < .055 && !this.pointClear(v,at.x,at.z,Math.min(.38, j.room || 1),.24,true)) {
      this.finish(j,false); this.message('The way is blocked'); return false;
    }
    if (j.phase === 'transfer' && (drift > .55 || j.elapsed > .12 && !this.pointClear(v,at.x,at.z,Math.min(.29, j.room || 1),.23))) {
      const toSeat = j.exiting || j.progress > .35;
      j.recovery = { from:j.progress, to:toSeat ? 1 : 0, completed:toSeat !== j.exiting };
      this.next(j,'recover');
    }
    if (['reach','open','vacate','righting'].includes(j.phase)) {
      if (j.exiting) this.drivePose(v,dt);
      else this.prepareWalker(target.set(w.x, y, w.z), heading, dt, 1, !j.door);
    }
    if (j.phase === 'reach' && j.door && j.door.angle > .9 && j.door.request(j,true)) {
      // the door is already standing open: nothing to reach for, just go through it
      w.av.doorContact=null;
      if (j.occupied) this.next(j,'vacate'); else this.beginTransfer(j);
    } else if (j.phase === 'reach') {
      const amount=ease(j.elapsed / j.profile.pause);
      const error=this.handle(j,w.av,amount,j.exiting,true);
      if (j.door) {
        // from the seat the hand finds the inner pull by feel; the body stays seated rather than sliding to it
        // against a wall there is no room to shift the feet, so the fingertips do the last centimetres, as they do for a low handle from a kerb
        if (amount>.97 && (error<(j.elapsed>1 ? .075 : .034) || j.exiting && j.elapsed>j.profile.pause+.12)) {
          this.sound('handle',at.x,y+.9,at.z);
          // yanked open for a carjack: swung wide so the driver can be thrown out past its edge
          j.door.openAngle = j.occupied && j.target.kind === 'ai' && this.sweepClear(v,j.door,1.30) ? 1.30 : 1.01;
          j.door.request(j,true);
          this.next(j,'open');
        } else if (j.elapsed>1.15) {
          this.message('Could not reach the door handle');
          this.finish(j,false);
        }
      } else if (j.elapsed>j.profile.pause) {
        if (j.occupied) this.next(j,'vacate'); else this.beginTransfer(j);
      }
    } else if (j.phase === 'open') {
      const door=j.door;
      const angleBefore=door.angle;
      if (!door.step(dt,amount=>this.sweepClear(v,door,amount))) {
        this.message('Door swing blocked');
        this.close(j,false);
      } else {
        // let go as the door swings wide so the body eases back to its stance before stepping in
        const contact=j.exiting ? 1-smoothstep(door.angle,.19,.83) : 1-smoothstep(door.angle,.40,1.01);
        this.handle(j,w.av,contact,j.exiting,true);
        if (angleBefore===0 && door.angle>0) this.sound('hinge',at.x,y+.75,at.z);
        if (door.state==='open') {
          w.av.doorContact=null;
          if (j.occupied) this.next(j,'vacate'); else this.beginTransfer(j);
        }
      }
    } else if (j.phase === 'vacate') {
      if (!j.npcStand) {
        // pulled out through a real door: he lands behind the player, clear of the door's swing
        j.npcStand = v.npc ? (j.door && this.throwSpot(v, j)) || this.exitSpot(v, j) : null;
        if (!j.npcStand || !v.npc) {
          if (!v.npc) this.beginTransfer(j);
          else { this.message('No room for the driver to get out'); this.finish(j,false); }
          return true;
        }
      }
      if (j.door) { this.pullOut(j, v, dt, y); return true; }
      const amount = clamp(j.elapsed / (j.profile.transfer + .24), 0, 1);
      this.transfer(j,v.npc.avatar,1 - ease(amount),dt,v.npc);
      if (amount >= 1) {
        const pos = v.npc.avatar.root.position;
        this.release(v, pos, j.side);
        this.sound('land',pos.x,y,pos.z);
        this.beginTransfer(j);
      }
    } else if (j.phase === 'righting') {
      const lift = smoothstep(j.elapsed,.04,.70);
      j.support = lift;
      const hold = smoothstep(j.elapsed,0,.16) * (1-smoothstep(lift,.78,1));
      w.av.bones.Spine?.rotateX(hold * (.46 - .28*lift));
      if (v.bikeFit && hold > 0) {
        const [x,y,z] = v.bikeFit.bar;
        grip.set(j.side*x,y,z);
        if (v.bars) grip.sub(v.bars.position);
        w.av.handTo(j.side > 0 ? 'Left' : 'Right', (v.bars || v.body).localToWorld(grip), hold);
        grip.set(j.side*.14,v.driver.position.y,-.36);
        w.av.handTo(j.side > 0 ? 'Right' : 'Left', v.body.localToWorld(grip), hold);
      }
      if (j.elapsed>.74 && Math.abs(v.lean)<.20) this.next(j,'transfer');
      else if (j.elapsed>1.8) this.finish(j,false);
    } else if (j.phase === 'transfer') {
      const dismount = j.arrest && (v.type === 'bike' || v.type === 'auto');
      const duration = v.type === 'bus' || v.type === 'truck' ? 2.05 : j.pulled ? 1.16 : dismount ? 1.26 : j.profile.transfer;
      // Crossing the centre console from the opposite door adds roughly
      // twice the lateral seat offset to the driver's path.
      const across = j.door && !j.arrest && j.side * v.driver.position.x < 0;
      const crossing = across ? Math.min(.8, Math.abs(v.driver.position.x) * 2) : 0;
      const fraction = clamp(j.elapsed / (duration + crossing), 0, 1);
      j.support = j.exiting ? 1 - smoothstep(fraction,.3,1) : Math.max(j.support,smoothstep(fraction,0,.65));
      // Each sill crossing already has its own easing. Avoid speeding
      // through the centre of the pull with a second smoothstep.
      const progress = j.pulled || dismount ? lerp(fraction,ease(fraction),.15) : ease(fraction);
      j.progress = j.exiting ? 1-progress : progress;
      this.transfer(j,w.av,j.progress,dt);
      if (!j.contactSound && fraction > .70) {
        j.contactSound=true;
        this.sound(j.exiting ? 'land' : v.type === 'bike' ? 'mount' : 'seat',at.x,y+.3,at.z);
      }
      if (fraction >= 1) {
        if (j.door && !j.arrest) this.close(j,true); else this.finish(j,true);
      }
    } else if (j.phase === 'recover') {
      const recovery = j.recovery;
      const u = smoothstep(j.elapsed,0,.61);
      j.progress = lerp(recovery.from,recovery.to,u);
      this.transfer(j,w.av,j.progress,dt);
      if (u >= 1) { if (j.door) this.close(j,recovery.completed); else this.finish(j,recovery.completed); }
    } else if (j.phase === 'close') {
      const door=j.door, seated=j.completed ? !j.exiting : j.exiting;
      if (seated) this.drivePose(v,dt);
      else this.prepareWalker(target.set(w.x,y,w.z),heading,dt,1);
      // pushed shut from outside, the hand lets go over the last part of the swing (no snap back to the stance)
      // pulled shut from the seat, the arm reaches toward a wide-open door without the body sliding out to
      // it; the grip only engages fully once the door has swung within reach
      const closing = door.state==='closing';
      if (closing && !door.step(dt,amount=>this.sweepClear(v,door,amount))) {
        door.request(j,true);
        this.next(j,'unblock');
        return true;
      }
      const release = seated ? smoothstep(door.angle,0,.65) * (1 - .12 * smoothstep(door.angle,.30,.62))
        : door.state!=='closing' && door.state!=='closed' ? 1 : smoothstep(door.angle,.025,.67);
      const contact=ease(j.elapsed / .24) * release;
      const error=this.handle(j,w.av,contact,seated,true);
      if (door.state==='closed' && j.flee && !j.flee.done) {
        // shut: wait in the seat until the passengers are out and the far door is closed
        if (!j.closeSound) { j.closeSound = true; this.sound('close',at.x,y+.65,at.z); }
      } else if (door.state==='closed') {
        if (!j.closeSound) this.sound('close',at.x,y+.65,at.z);
        this.finish(j,j.completed);
      } else if (door.state==='open' || door.state==='opening') {
        // from the seat the arm swings it shut without the body following it out
        if (seated ? j.elapsed>.24 : contact>.94 && (error<.065 || !j.completed)) door.request(j,false);   // from a kerb a low handle is 5 cm out of reach
        else if (j.elapsed>1.3) { this.message('Door remains open'); this.finish(j,j.completed); }
      }
    } else if (j.phase === 'unblock') {
      if (j.door.step(dt,amount=>this.sweepClear(v,j.door,amount)) && j.door.state==='open') this.finish(j,j.completed);
      else if (j.elapsed>1.1) { this.message('Door obstructed'); this.finish(j,j.completed); }
    }
    return true;
  }

  walk(j, dt, input, cameraYaw, solids) {
    const w = this.walker, v = j.pv || j.v;
    // knocked down on the way to the door: that is the end of it
    if (w.tumble > 0) { this.finish(j, false); return; }
    const waypoint = j.route[0] || j.stand;
    const pos = toWorld(v,waypoint.x,waypoint.z), yaw = v.yaw - j.side * Math.PI * .49;
    const distance = Math.hypot(w.x-pos.x,w.z-pos.z);
    // Walking round a bus takes longer than any fixed limit. Give up only
    // when the walker has stopped getting closer to the next corner.
    if (j.waypoint !== waypoint || distance < j.closest - .02) { j.waypoint = waypoint; j.closest = distance; j.stalled = 0; }
    else j.stalled += dt;
    if (distance < (j.jog ? .2 : .13) && j.route.length > 1) j.route.shift();
    // The driver's door is on the far side of a bus: he jogs round, and walks the last steps to the handle.
    let left = distance;
    for (let i = 1; i < j.route.length; i++) left += Math.hypot(j.route[i].x - j.route[i-1].x, j.route[i].z - j.route[i-1].z);
    j.jog = left > (j.jog ? 1.3 : 3.2);
    this.walker.update(dt, {...input, mx:0,mz:0,run:false,crouch:false,guarding:false,jump:false,goal:{...pos,yaw,pace:j.jog?2.75:0,pass:j.route.length>1,room:j.room,row:j.row}}, cameraYaw, this.world, this.traffic, solids, this.crowd.nearby(w.x,w.z,w.y,1.65));
    // the last shuffle turns him on the spot: keep the soles on the road through it
    if (j.phase === 'align') groundShoes(w.av,this.world,v.y);
    if (j.phase === 'approach' && j.route.length === 1 && distance < .16) this.next(j,'align');
    // Some handles are only just in reach, so use up the last few centimetres
    // before stopping. A crowd in the way may hold the walker slightly off.
    if (j.phase === 'align' && distance < (j.stalled < .4 ? .045 : .095) && Math.abs(angle(w.yaw,yaw)) < .12 && j.elapsed > .08) { groundShoes(w.av,this.world,v.y); this.next(j,'reach'); }
  }
}
