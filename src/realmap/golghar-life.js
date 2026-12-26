// People and vendors of Golghar Park: visitors strolling round the granary and along the mapped garden paths, and
// the row of thelas that waits outside the ticket gate on Golghar Road.
import { inGolgharPark } from './landmark-patch.js';
import { spotBlocked } from './market.js';
import { pavedStreets } from './network.js';

const DOME = { x: 33, z: -53 }, GATE = { x: 84.4, z: -119.2 };

export function golgharSlots(W) {
  const slots = [];
  const add = (x, z, dx, dz) => {
    if (!inGolgharPark(x, z) || W.bounds?.(x, z, .6, true, x, W.terrainAt(x, z)) || slots.some((s) => Math.hypot(s.x - x, s.z - z) < 4)) return;
    slots.push({ x, z, dx, dz, side: 1, yaw: Math.atan2(dx, dz), busy: .96 });
  };
  for (const [r, n] of [[24.4, 16], [27.8, 14], [33, 9]]) for (let k = 0; k < n; k++) {
    const a = (k + r % 2 * .5) / n * Math.PI * 2;
    add(DOME.x + Math.cos(a) * r, DOME.z + Math.sin(a) * r, -Math.sin(a), Math.cos(a));
  }
  for (const road of W.streets) {
    if (road.br || road.cls < 4) continue;
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i], len = Math.hypot(bx - ax, bz - az);
      if (!inGolgharPark((ax + bx) / 2, (az + bz) / 2)) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      for (let s = 3, side = 1; s < len - 2; s += 9, side = -side) add(ax + dx * s + dz * side * 2.9, az + dz * s - dx * side * 2.9, dx, dz);
    }
  }
  return slots;
}

export function golgharStalls(W, spots) {
  // Either side of the gate. The wall stands right on the carriageway there, so most of them line the far kerb of
  // Golghar Road, facing the gate across it.
  const dx = -.172, dz = .985, labels = ['GOLGAPPA', 'CHAI', 'FRUITS', 'SAMOSA', 'LITTI CHOKHA', 'CHANA', 'PAAN'];
  let n = 0;
  for (const along of [-6.5, 6.5, -11, 11, -15.5, 15.5, -20, 20]) for (const out of [2.4, 3.4, 4.6, 19.5, 21, 22.5]) {
    const x = GATE.x + dx * along + dz * out, z = GATE.z + dz * along - dx * out, y = W.terrainAt(x, z);
    if (inGolgharPark(x, z) || W.dividerAt?.(x, z) || W.streetCls(x, z, 1.35) >= 0 || W.trafficSurfaceAt(x, z, y + .15, .55) || spotBlocked(W, x, z, 1.35)
      || W.overheadAt(x, z) != null || W.bounds?.(x, z, 1.1, true, x, y) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 4)) continue;
    spots.push({ x, z, y: y + (pavedStreets(W)(x, z) ? .15 : .01), th: Math.atan2(dx, dz), side: 1, dx, dz, trade: 'food', kind: 'street', label: labels[n++ % labels.length] });
    break;
  }
  W.golgharStallCount = n;
}
