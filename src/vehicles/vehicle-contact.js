// Oriented body contacts. The traffic controller owns lane cars until a
// substantial impulse puts one into its existing free-moving wreck state.
import { Vector3, Quaternion } from 'three';
import { queueDent } from './damage.js';
import { panelDepth } from '../physics/impact-response.js';
import { hitPole } from '../world/streetlight-impact.js';
import { dynamicsFor } from './vehicle-dynamics.js';
import { promoteCrash, pushAt, spinOf } from './rigid-body.js';
import { TYPES } from './vehicles.js';

const axes = () => [new Vector3(), new Vector3(), new Vector3()];
const box = () => ({ center: new Vector3(), com: new Vector3(), axes: axes(), size: [0, 0, 0] });
export { box as contactBox, orient as orientBox, extent as boxExtent };
const a = box(),
  b = box(),
  delta = new Vector3(),
  cross = new Vector3(),
  normal = new Vector3();
const va = new Vector3(),
  vb = new Vector3(),
  ra = new Vector3(),
  rb = new Vector3();
const pt = new Vector3(),
  impulse = new Vector3(),
  tangent = new Vector3(),
  moment = new Vector3();
const spin = new Vector3(),
  yaw = new Quaternion(),
  vertical = new Vector3(0, 1, 0);
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// Overall width includes the mirrors. Contacts use the body sides instead,
// which are about level with the outer face of the tyres.
export function shellWidth(c) {
  if (!c.shellHalf) {
    const track = c.type !== 'bike' && c.wheels ? Math.max(0, ...c.wheels.map((w) => Math.abs(w.base.x))) : 0;
    c.shellHalf = track ? Math.min(c.dims.W * 0.49, track + 0.13) : c.dims.W * 0.46;
  }
  return c.shellHalf;
}
function orient(out, c) {
  const { H, L } = c.dims,
    body = c.rigid,
    crush = c.crush;
  const q = body?.q ?? yaw.setFromAxisAngle(vertical, c.yaw);
  out.axes[0].set(1, 0, 0).applyQuaternion(q);
  out.axes[1].set(0, 1, 0).applyQuaternion(q);
  out.axes[2].set(0, 0, 1).applyQuaternion(q);
  out.size[0] = shellWidth(c) - (crush ? (crush.left + crush.right) * 0.5 : 0);
  out.size[1] = H * 0.45;
  out.size[2] = L * 0.5 - (crush ? (crush.front + crush.rear) * 0.5 : 0);
  const h = body?.h ?? H * 0.41;
  out.com.set(c.x, c.y + h, c.z);
  out.center.copy(out.com).addScaledVector(out.axes[1], H * 0.53 - h);
  if (crush) {
    out.center
      .addScaledVector(out.axes[0], (crush.right - crush.left) * 0.5)
      .addScaledVector(out.axes[2], (crush.rear - crush.front) * 0.5);
  }
}
function extent(o, axis) {
  let sum = 0;
  for (let i = 0; i < 3; i++) sum += o.size[i] * Math.abs(axis.dot(o.axes[i]));
  return sum;
}

// `gap` collects the widest separation seen. With a margin, boxes closer than
// that still pass, so the caller can tell a near miss from a contact.
let depth, gap, margin = 0;
function test(axis) {
  const dist = axis.dot(delta);
  const overlap = extent(a, axis) + extent(b, axis) - Math.abs(dist);
  if (-overlap > gap) gap = -overlap;
  if (overlap <= -margin) return false;
  if (overlap < depth) {
    depth = overlap;
    normal.copy(axis).multiplyScalar(dist < 0 ? -1 : 1);
  }
  return true;
}

// A face contact uses the middle of the overlapping patch. On a glancing
// hit this moves the lever arm toward the bumper rather than the centre.
function closest(o, target, out) {
  cross.subVectors(target, o.center);
  out.copy(o.center);
  for (let i = 0; i < 3; i++) out.addScaledVector(o.axes[i], clamp(cross.dot(o.axes[i]), -o.size[i], o.size[i]));
}
function velocity(c, r, out) {
  const w = c.wreck;
  out.set(
    w?.vx ?? c.vx ?? Math.sin(c.yaw) * (c.speed || 0),
    c.rigid?.vy || 0,
    w?.vz ?? c.vz ?? Math.cos(c.yaw) * (c.speed || 0),
  );
  if (c.rigid) out.add(cross.crossVectors(c.rigid.omega, r));
  else if (w) out.add(cross.set(w.w * r.z, 0, -w.w * r.x));
}
// Three kinds of body. A rigid car has full inertia. A wreck, lane car or
// parked car knocked loose slides flat and turns only about the vertical. A lane
// car still under its driver moves only along its heading: the tyres hold it
// across the lane.
const planar = (c) => 12 / (c.dims.L ** 2 + c.dims.W ** 2);
export function inverseMass(c, r, axis, mass) {
  if (!c.rigid && !c.wreck) {
    const along = axis.x * Math.sin(c.yaw) + axis.z * Math.cos(c.yaw);
    return (along * along) / mass;
  }
  moment.crossVectors(r, axis);
  if (!c.rigid) return (1 + moment.y ** 2 * planar(c)) / mass;
  return (1 + moment.dot(spinOf(c.rigid, moment, spin))) / mass;
}
function apply(c, r, scale) {
  if (c.rigid) {
    pushAt(c, r, impulse, scale);
  } else if (c.wreck) {
    c.wreck.vx += impulse.x * scale;
    c.wreck.vz += impulse.z * scale;
    c.wreck.w += moment.crossVectors(r, impulse).y * scale * planar(c);
    c.wreck.t = 0;
  } else {
    c.speed = Math.max(0, (c.speed || 0) + scale * (impulse.x * Math.sin(c.yaw) + impulse.z * Math.cos(c.yaw)));
  }
}
// Kinetic energy, so each contact can report what it absorbed.
export function kinetic(c, m = massOf(c)) {
  const w = c.wreck,
    body = c.rigid;
  if (body) return 0.5 * m * (c.vx ** 2 + body.vy ** 2 + c.vz ** 2 + body.omega.dot(body.momentum));
  if (w) return 0.5 * m * (w.vx ** 2 + w.vz ** 2 + w.w ** 2 / planar(c));
  return 0.5 * m * (c.speed || 0) ** 2;
}
// Impacts recorded during one physics tick survive the struck car's own
// update later in the same tick (`t` is PhysicsEvents.t).
function record(c, other, speed, sign, t) {
  if (c.impactT !== t) {
    c.impactT = t;
    if (t !== undefined) c.impact = 0;
  }
  if (!(speed > (c.impact || 0))) return;
  c.impact = speed;
  c.impactVehicle = other;
  c.impactN = { x: normal.x * sign, y: normal.y * sign, z: normal.z * sign };
  c.impactContact = { x: pt.x, y: pt.y, z: pt.z };
}
// Parked records and some props have no machine behind them: they never move.
export const massOf = (c) =>
  c.dyn?.mass ?? (c.type && TYPES[c.type] ? dynamicsFor(c.type, c.variant).mass : Infinity);
// Parked street cars knocked loose. Traffic slides them until they rest.
export const loose = new Set();
function knock(c, v) {
  if (c.rigid || c.wreck) return;
  c.wreck = { vx: v.x, vz: v.z, w: 0, t: 0 };
  if (c.parked) loose.add(c);
}

// Keep a body that has left its lane on its own side of parapets, dividers and houses: nose, middle and tail.
// Moves it, takes the speed into the wall away and leaves the move in `walls`. False when it stood clear.
export const walls = { x: 0, z: 0 };
export function offWalls(v, world) {
  const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw), r = v.dims.W * .5, reach = Math.max(0, v.dims.L * .5 - r);
  walls.x = walls.z = 0;
  for (let pass = 0; pass < 2; pass++) {
    let hit = false;
    for (const k of [0, reach, -reach]) {
      // Spun round, its nose can already be through: draw the body back until it is on the side its middle is on.
      for (let n = 0; k && n < 10 && world.wallBetween?.(v.x, v.z, v.x + sin * k, v.z + cos * k, v.y); n++) {
        const back = -.12 * Math.sign(k);
        v.x += sin * back; v.z += cos * back; walls.x += sin * back; walls.z += cos * back; hit = true;
      }
      const x = v.x + sin * k, z = v.z + cos * k, push = world.bounds(x, z, r, false, x, v.y);
      // a kerb is ridden over, not stood off from; a metre and more is no nudge but another road's edge
      if (!push || push.kerb !== undefined || Math.hypot(push.x, push.z) > 1.6) continue;
      v.x += push.x; v.z += push.z; walls.x += push.x; walls.z += push.z; hit = true;
    }
    if (!hit) break;
  }
  const d = Math.hypot(walls.x, walls.z);
  if (d < 1e-4) return false;
  const nx = walls.x / d, nz = walls.z / d;
  for (const body of v.rigid ? [v, v.wreck] : [v.wreck]) if (body) {
    const into = body.vx * nx + body.vz * nz;
    if (into < 0) { body.vx -= into * nx; body.vz -= into * nz; }
  }
  return true;
}

// A blast throws a vehicle by its own mass. Lane traffic leaves its controller like any other wreck.
export function shove(c, ix, iz) {
  const m = massOf(c), x = ix / m, z = iz / m;
  if (!Number.isFinite(m) || Math.hypot(x, z) < .4) return;
  if (c.rigid || c.vx !== undefined && c.lane === undefined && !c.parked) { c.vx = (c.vx || 0) + x; c.vz = (c.vz || 0) + z; }
  else if (c.wreck) { c.wreck.vx += x; c.wreck.vz += z; }
  else knock(c, { x: (c.vx || 0) + x, z: (c.vz || 0) + z });
}

// The normal impulse that leaves the contact point separating at `e` times the
// closing speed, then Coulomb friction from the velocity that remains. Applying
// them one after the other means neither can add energy.
function stop(c, closing, e, part, mu, m) {
  const j = ((1 + e) * closing * part) / inverseMass(c, ra, normal, m);
  impulse.copy(normal).multiplyScalar(j);
  apply(c, ra, 1 / m);
  velocity(c, ra, va);
  tangent.copy(va).addScaledVector(normal, -va.dot(normal));
  const slip = tangent.length();
  if (slip > 0.001 && mu > 0) {
    tangent.divideScalar(slip);
    impulse.copy(tangent).multiplyScalar(-Math.min(mu * j, slip / inverseMass(c, ra, tangent, m)));
    apply(c, ra, 1 / m);
  }
  return j;
}
const smooth = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Rebound from a fixed surface: none from a push, at most 0.3 from a knock,
// less once panels fold.
export const wallBounce = (hit) => (0.3 - 0.18 * smooth(hit, 3, 16)) * smooth(hit, 0.6, 2.2);

// Use the same work-to-crush curve for the planar and rigid solvers.
// Only displace the collision shell by the amount the panel actually gave.
export function foldPanel(v, point, n, speed, mass, opposingMass, work, previous, sign = 1, kind = 'blunt') {
  if (v.type === 'bike' || work <= previous || !Number.isFinite(mass)) return 0;
  const delta = panelDepth(work, mass, opposingMass) - panelDepth(previous, mass, opposingMass);
  if (delta < .001) return 0;
  const amount = kind === 'pole' ? Math.min(.48, delta * 1.25) : delta;
  const moved = queueDent(v, point, n, speed, sign, kind, amount);
  return kind === 'pole' ? amount : moved;
}

// A wall, barrier or footing at `point`, against a rigid car or a sliding
// wreck. `n` points out of the surface toward the body. Returns the closing
// speed at the point, 0 if it was separating.
// `part` scales the stop for a mount that gives way.
export function resolveStatic(c, point, n, events, against = 'static', part = 1, response = null) {
  const m = massOf(c),
    body = c.rigid;
  pt.set(point.x, point.y, point.z);
  normal.set(n.x, n.y || 0, n.z);
  ra.set(pt.x - c.x, pt.y - c.y - (body ? body.h : c.dims.H * 0.41), pt.z - c.z);
  velocity(c, ra, va);
  const closing = -va.dot(normal);
  if (closing <= 0) return 0;
  const before = kinetic(c, m),
    e = against === 'pole' ? 0.04 : wallBounce(closing),
    slip = Math.sqrt(Math.max(0, va.lengthSq() - closing * closing)),
    meff = 1 / inverseMass(c, ra, normal, m);
  const j = stop(c, closing, e, part, 0.3, m);
  if (body) record(c, null, closing, 1, events?.t);
  const previous = events?.previousWork?.(c, against, closing) || 0;
  const crush = foldPanel(c, pt, normal, closing, m, Infinity, .5 * j * closing * (1 - e), previous, 1, against === 'pole' ? 'pole' : 'blunt');
  if (response) response.gave = crush;
  events?.contact(c, null, pt, normal, closing, j, m, Infinity, slip, crush, 0, e, against, meff, before - kinetic(c, m));
  return closing;
}

// Reports what the tyres, rims and sills did at a kerb in this tick (kerb-contact.js). Only a folded rim or
// the body reaching the stone is an impact.
export function reportKerb(c, events) {
  const s = c.rigid.strike,
    m = massOf(c);
  if (!(s.closing > 0) || !s.j) return;
  pt.set(s.x / s.j, s.y / s.j, s.z / s.j);
  normal.set(s.jx, s.jy, s.jz).normalize();
  record(c, null, s.closing, 1, events?.t);
  events?.contact(c, null, pt, normal, s.closing, s.j * m, m, Infinity, 0, 0, 0, 0, 'static', (s.j * m) / s.closing);
}
const own = new Vector3();

function overlapping(within = 0) {
  delta.subVectors(a.center, b.center);
  depth = Infinity;
  gap = -Infinity;
  margin = within;
  for (let i = 0; i < 3; i++) if (!test(a.axes[i]) || !test(b.axes[i])) return false;
  for (const u of a.axes)
    for (const v of b.axes) {
      cross.crossVectors(u, v);
      if (cross.lengthSq() > 1e-8 && !test(cross.normalize())) return false;
    }
  return true;
}

// A streetlight against the real attitude of the body, so a car on its side or
// roof strikes the mast with whichever panel reaches it.
export function resolvePole(c, world, pole, events) {
  const o = pole.obstacle,
    reach = c.dims.L * 0.5 + c.dims.H;
  if (o.broken || Math.abs(c.x - o.x) > reach || Math.abs(c.z - o.z) > reach) return;
  if (c.y > o.top || c.y + c.dims.L < o.bottom) return;
  orient(a, c);
  b.axes[0].set(1, 0, 0);
  b.axes[1].set(0, 1, 0);
  b.axes[2].set(0, 0, 1);
  b.size[0] = b.size[2] = 0.13;
  b.size[1] = (o.top - o.bottom) / 2;
  b.center.set(o.x, o.bottom + b.size[1], o.z);
  if (!overlapping()) return;
  // Height of the contact: the part of the mast inside the body.
  let low = o.bottom,
    high = o.top;
  cross.set(o.x, 0, o.z).sub(a.center);
  for (let i = 0; i < 3; i++) {
    const rate = a.axes[i].y,
      start = cross.dot(a.axes[i]),
      half = a.size[i] + 0.2;
    if (Math.abs(rate) < 1e-4) continue;
    const s = (-half - start) / rate,
      e = (half - start) / rate;
    low = Math.max(low, Math.min(s, e));
    high = Math.min(high, Math.max(s, e));
  }
  pt.set(o.x, a.axes[1].y > 0.85 ? Math.max(o.bottom + 0.1, c.y + 0.55) : (low + Math.max(low, high)) / 2, o.z);
  pt.addScaledVector(normal, 0.13 - depth);
  ra.subVectors(pt, a.com);
  velocity(c, ra, va);
  const closing = -va.dot(normal),
    level = Math.hypot(normal.x, normal.z);
  if (closing > 0) {
    // A mast that gives way delivers only part of a rigid stop.
    const part = level > 0.3 ? hitPole(world, pole, c, normal.x / level, normal.z / level, closing * level) : 1;
    const m = c.dyn.mass,
      before = kinetic(c, m),
      slip = Math.sqrt(Math.max(0, va.lengthSq() - closing * closing)),
      meff = 1 / inverseMass(c, ra, normal, m);
    const j = stop(c, closing, 0.04, part, 0.3, m);
    const previous = events?.previousWork?.(c, 'pole', closing) || 0;
    const crush = foldPanel(c, pt, normal, closing, m, Infinity, .48 * j * closing, previous, 1, 'pole');
    record(c, null, closing, 1, events?.t);
    events?.contact(c, null, pt, normal, closing, j, m, Infinity, slip, crush, 0, 0.04, 'pole', meff, before - kinetic(c, m));
  }
  if (o.broken) return;
  c.x += normal.x * depth;
  c.y += Math.max(0, normal.y) * depth;
  c.z += normal.z * depth;
}

// A pass closer than this, with no contact, is a near miss.
const NEAR = 0.5;

// Two vehicles in either order. `events` is the PhysicsEvents instance
// (traffic.physics). Returns true when the bodies touched while closing.
export function resolveVehicles(c, other, events) {
  if (c === other || !other.dims) return false;
  const range = (c.dims.L + other.dims.L) * 0.7 + NEAR;
  if (Math.abs(c.x - other.x) > range || Math.abs(c.z - other.z) > range) return false;
  orient(a, c);
  orient(b, other);
  if (!overlapping(NEAR)) return false;
  if (gap > 0) {
    // Close, not touching. Report it while the two are still closing fast.
    if (events) {
      velocity(c, ra.set(0, 0, 0), va);
      velocity(other, rb.set(0, 0, 0), vb);
      va.sub(vb);
      delta.subVectors(a.center, b.center);
      if (va.lengthSq() > 9 && va.dot(delta) < 0) events.nearMiss(c, other, gap);
    }
    return false;
  }
  closest(a, b.center, ra);
  closest(b, a.center, rb);
  pt.lerpVectors(ra, rb, 0.5);
  const plane = (a.center.dot(normal) - extent(a, normal) + b.center.dot(normal) + extent(b, normal)) * 0.5;
  pt.addScaledVector(normal, plane - pt.dot(normal));
  // Upright cars exchange horizontal loads through the bumper beams.
  // The geometric midpoint of two cabins can be well above a hatchback's CG.
  if (Math.abs(normal.y) < 0.12 && a.axes[1].y > 0.85 && b.axes[1].y > 0.85) {
    pt.y = Math.max(c.y, other.y) + Math.min(0.64, Math.min(c.dims.H, other.dims.H) * 0.39);
  }
  ra.subVectors(pt, a.com);
  rb.subVectors(pt, b.com);
  velocity(c, ra, va);
  velocity(other, rb, vb);
  va.sub(vb);
  const closing = -va.dot(normal);
  // A lane car or wreck stepped by traffic acts only on what it is closing on.
  // Its own lane controller places it otherwise.
  if (!c.rigid && closing <= 0) return false;
  const ma = massOf(c),
    mb = massOf(other);
  // A hard knock puts a lane car into its free-sliding wreck state. A parked
  // car takes any knock: it slides on locked wheels and comes to rest.
  if (!c.rigid && !c.wreck && closing > 3.5) {
    velocity(c, ra, own);
    knock(c, own);
  }
  if (closing > 0 && mb < Infinity && (other.parked || (other.lane !== undefined && closing > 3.5))) knock(other, vb);
  const world = events?.mind ?? events;
  // Nearby multi-wheel traffic uses the same tensor, angular impulse and
  // tyre solver as the player. Distant crashes keep the planar approximation.
  const ground=world?.dispatch?.police?.world;
  if (closing>3.5 && ground?.heightAt && world.focus) {
    for(const v of [c,other]) {
      if (!v.wreck || v.rigid || v.lane===undefined || v.type==='bike' || v.type==='auto' ||
          Math.hypot(v.x-world.focus.x,v.z-world.focus.z)>160) continue;
      v.dyn=v.laneDynamics ||= dynamicsFor(v.type,v.variant);
      promoteCrash(v);
      const arm=v===c?ra:rb;
      arm.y+=v.dims.H*.41-v.rigid.h;
    }
  }
  const free = (v) => v.rigid || v.wreck;
  const movable = free(other);
  const share = movable ? mb / (ma + mb) : 1;
  const restitution = Math.min(0.08, closing * 0.04, 0.55 / closing);
  const kb = mb < Infinity ? inverseMass(other, rb, normal, mb) : 0;
  const k = inverseMass(c, ra, normal, ma) + kb;
  if (!(k > 0)) return false;
  const j = ((1 + restitution) * closing) / k;
  // Match the event stream's contact lifetime, including reversed pair order.
  // A harder peak only adds the extra permanent displacement.
  const previous = events?.previousWork?.(c, other, closing) || 0;
  const work = closing > 0 ? .5 * j * closing * (1 - restitution) : 0;
  const crushA = foldPanel(c, cross.copy(pt).addScaledVector(normal, -depth / 2), normal, closing, ma, mb, work, previous);
  const crushB = foldPanel(other, cross.copy(pt).addScaledVector(normal, depth / 2), normal, closing, mb, ma, work, previous, -1);
  const gave = crushA + crushB;
  // A fast hit also travels on through the fold, up to about a frame's motion.
  const correction = Math.max(-closing / 50, depth - gave) + 0.001;
  c.x += normal.x * correction * share;
  if (c.rigid) c.y += normal.y * correction * share;
  c.z += normal.z * correction * share;
  if (movable) {
    other.x -= normal.x * correction * (1 - share);
    other.z -= normal.z * correction * (1 - share);
    if (other.rigid) other.y -= normal.y * correction * (1 - share);
  }
  // A wall behind the one being shoved holds both of them: it stays on its side and the push comes back.
  if (ground?.bounds) for (const [v, by] of [[other, c], [c, other]]) {
    if (!v.wreck || v.parked || !offWalls(v, ground)) continue;
    if (free(by) && !by.parked) { by.x += walls.x; by.z += walls.z; }
  }
  if (closing <= 0) return false;
  velocity(c, ra, va);
  velocity(other, rb, vb);
  va.sub(vb);
  const slip = Math.sqrt(Math.max(0, va.lengthSq() - closing * closing));
  const before = kinetic(c, ma) + (mb < Infinity ? kinetic(other, mb) : 0);
  impulse.copy(normal).multiplyScalar(j);
  apply(c, ra, 1 / ma);
  if (kb) apply(other, rb, -1 / mb);
  // Friction from the sliding that is left after the normal impulse.
  velocity(c, ra, va);
  velocity(other, rb, vb);
  va.sub(vb);
  tangent.copy(va).addScaledVector(normal, -va.dot(normal));
  const left = tangent.length();
  if (left > 0.001) {
    tangent.divideScalar(left);
    const kt = inverseMass(c, ra, tangent, ma) + (mb < Infinity ? inverseMass(other, rb, tangent, mb) : 0);
    impulse.copy(tangent).multiplyScalar(-Math.min(0.34 * j, left / kt));
    apply(c, ra, 1 / ma);
    if (mb < Infinity) apply(other, rb, -1 / mb);
  }
  for (const v of [c,other]) if (v.rigid && v.wreck) {
    v.wreck.vx=v.vx; v.wreck.vz=v.vz; v.wreck.w=v.rigid.omega.y; v.wreck.t=0;
  }
  if (c.rigid) record(c, other, closing, 1, events?.t);
  if (other.rigid) record(other, c, closing, -1, events?.t);
  if (events) {
    const after = kinetic(c, ma) + (mb < Infinity ? kinetic(other, mb) : 0);
    events.contact(c, other, pt, normal, closing, j, ma, mb, slip, crushA, crushB, restitution, 'vehicle', 1 / k, before - after);
  }
  return true;
}
