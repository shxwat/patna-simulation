import { circleOBB, sameLevel, vehicleBox } from '../core/collision.js';

// Somebody flat on their back takes up more room than somebody standing: the head comes to lie half a metre behind the
// hips, the feet three quarters in front (the knock and fall clips). Next to a shop front that half went into the wall.
const REACH = [[-.55, .2], [.74, .14], [0, .2]], hit = {};
/** The walls and posts round a spot. A long building's middle can be far away: it is its box that counts. */
export function wallsBy(world, x, z) {
  if (world.walkerWalls) return world.walkerWalls(x, z);
  return (world.near?.(z) || []).filter((o) => Math.abs(o.x - x) < 6 + o.hw + o.hl);
}
/** Moves `p` (x, y, z, yaw) off walls and posts its lying body reaches into, a little each tick. True if it moved. */
export function lieClear(world, p, dt, slack = 2.4) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw), most = slack * dt, walls = wallsBy(world, p.x, p.z);
  let mx = 0, mz = 0;
  for (const [along, r] of REACH) {
    const x = p.x + s * along + mx, z = p.z + c * along + mz, b = world.bounds?.(x, z, r, true, p.x, p.y);
    if (b) { mx += b.x; mz += b.z; }
    for (const o of walls) {
      if (!circleOBB(x, z, r, o, hit, p.y + .12, .3)) continue;
      mx += hit.x; mz += hit.z;
    }
  }
  const d = Math.hypot(mx, mz);
  if (d < 1e-4) return false;
  const k = Math.min(1, most / d);
  p.x += mx * k; p.z += mz * k;
  return true;
}

const box = {}, AWAY = [.12, .25, .4, .6, .8, 1.05, 1.3, 1.6, 1.9, 2.3, 2.8, 3.4];
/** For somebody lying or getting up (`p.fall`) with a vehicle or a wall in them: to the nearest place clear of both, at
 *  `pace` metres a second. Pushed off the vehicle alone they went into the wall beside it. */
export function lieFree(world, p, dt, cars, room, pace = 1.5) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw), f = p.fall, walls = wallsBy(world, p.x, p.z);
  const near = cars.filter((v) => v.dims && Math.hypot(v.x - p.x, v.z - p.z) < v.dims.L / 2 + 5 && sameLevel(p.y, .5, v));
  const taken = (px, pz, slack) => REACH.some(([along, r]) => {
    const x = px + s * along * f, z = pz + c * along * f, wide = r * f + room * (1 - f) - slack;
    if (near.some((v) => circleOBB(x, z, wide, vehicleBox(v, box), hit))) return true;
    if (walls.some((o) => circleOBB(x, z, wide, o, hit, p.y + .12, .3))) return true;
    const b = world.bounds?.(x, z, wide, true, p.x, p.y);
    return !!b && Math.hypot(b.x, b.z) > .02;
  });
  if (!taken(p.x, p.z, .03)) { p.wayOut = null; return false; }
  let to = p.wayOut;
  if (!to || Math.hypot(to.x - p.x, to.z - p.z) < .01 || taken(to.x, to.z, .02)) {
    to = null;
    for (const d of AWAY) {
      for (let i = 0; i < 16 && !to; i++) {
        const x = p.x + Math.sin(i * Math.PI / 8) * d, z = p.z + Math.cos(i * Math.PI / 8) * d;
        if (!taken(x, z, 0) && !world.wallBetween?.(p.x, p.z, x, z, p.y)) to = { x, z };
      }
      if (to) break;
    }
    p.wayOut = to;
  }
  if (!to) return false;
  const dx = to.x - p.x, dz = to.z - p.z, k = Math.min(1, pace * dt / Math.hypot(dx, dz));
  p.x += dx * k; p.z += dz * k;
  return true;
}
