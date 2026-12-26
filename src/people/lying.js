import { circleOBB } from '../core/collision.js';

// Somebody flat on their back takes up more room than somebody standing: the head comes to lie half a metre behind the
// hips, the feet three quarters in front (the knock and fall clips). Next to a shop front that half went into the wall.
const REACH = [[-.55, .2], [.74, .14], [0, .2]], hit = {};
/** Moves `p` (x, y, z, yaw) off walls and posts its lying body reaches into, a little each tick. True if it moved. */
export function lieClear(world, p, dt, slack = 2.4) {
  const s = Math.sin(p.yaw), c = Math.cos(p.yaw), most = slack * dt, walls = world.near?.(p.z) || [];
  let mx = 0, mz = 0;
  for (const [along, r] of REACH) {
    const x = p.x + s * along + mx, z = p.z + c * along + mz, b = world.bounds?.(x, z, r, true, p.x, p.y);
    if (b) { mx += b.x; mz += b.z; }
    for (const o of walls) {
      if (Math.abs(o.x - x) > 14 || !circleOBB(x, z, r, o, hit, p.y + .12, .3)) continue;
      mx += hit.x; mz += hit.z;
    }
  }
  const d = Math.hypot(mx, mz);
  if (d < 1e-4) return false;
  const k = Math.min(1, most / d);
  p.x += mx * k; p.z += mz * k;
  return true;
}
