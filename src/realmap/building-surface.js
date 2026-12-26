import * as THREE from '../../lib/three.module.min.js';
import { GROUND } from './data.js';
const V_PER_M = 1 / (8 * 3.2);
const BAY_WIDTHS = [3.15, 3.55, 3.9, 4.25];
const plainUV = Array.from({ length: 4 }, () => [0.007, 0.99]);

function terraceLip(batch, ax, az, bx, bz, top, parapet, normal, color) {
  const x = normal[0] * .16, z = normal[2] * .16, y = top + parapet;
  const a = [ax, y, az], b = [bx, y, bz], c = [bx - x, y, bz - z], d = [ax - x, y, az - z];
  batch.quad(a, b, c, d, [0, 1, 0], plainUV, color);
  batch.quad(d, c, [c[0], top, c[2]], [d[0], top, d[2]], [-normal[0], 0, -normal[2]], plainUV, color);
}
// Which way a house looks. A tile's streets are laid before its houses (street-worker.js), in the same batches: their
// triangles are read once into a grid of 1.5 m, tar and footpath apart, and a wall looks for them straight ahead.
export const SHOP_BAYS = 10, HOME_BAYS = [4, 8];   // bays in the shop strip (shopTextures), and where its two pairs of gate and window stand
const LANE = 1, MAIN = 2, CELL = 1.5, FOOTPATH_U = 6;   // street-surface.js writes layer + 1 into u
const plans = new WeakMap();
function streetPlan(T) {
  if (plans.has(T)) return plans.get(T);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity; const laid = [];
  for (const groups of T.map.values()) { const s = groups.get('street'); if (s?.count) laid.push(s); }
  for (const { pos: p } of laid) for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 2]); z1 = Math.max(z1, p[i + 2]); }
  const w = Math.ceil((x1 - x0) / CELL) + 1, h = Math.ceil((z1 - z0) / CELL) + 1;
  if (!laid.length || w * h > 4e6) { plans.set(T, null); return null; }
  const cells = new Uint8Array(w * h);
  for (const { pos: p, uv, idx } of laid) for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], kind = Math.round(uv[idx[t] * 2]) === FOOTPATH_U ? MAIN : LANE;
    const ax = (p[a] - x0) / CELL, az = (p[a + 2] - z0) / CELL, bx = (p[b] - x0) / CELL, bz = (p[b + 2] - z0) / CELL, cx = (p[c] - x0) / CELL, cz = (p[c + 2] - z0) / CELL;
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az); if (Math.abs(area) < 1e-4) continue;
    for (let i = Math.floor(Math.min(ax, bx, cx)); i <= Math.max(ax, bx, cx); i++) for (let j = Math.floor(Math.min(az, bz, cz)); j <= Math.max(az, bz, cz); j++) {
      const x = i + .5, z = j + .5, u = ((bx - x) * (cz - z) - (cx - x) * (bz - z)) / area, v = ((cx - x) * (az - z) - (ax - x) * (cz - z)) / area;
      if (u >= -.05 && v >= -.05 && u + v <= 1.05 && cells[i * h + j] < kind) cells[i * h + j] = kind;
    }
  }
  const plan = { x0, z0, w, h, cells }; plans.set(T, plan); return plan;
}
function frontOf(T, ax, az, bx, bz) {
  const plan = streetPlan(T), L = Math.hypot(bx - ax, bz - az); if (!plan || L < 3) return 0;
  const nx = (bz - az) / L, nz = -(bx - ax) / L;
  for (let d = .1; d < 9; d += d < 3 ? .5 : 1.2) {   // a narrow footpath may begin right at the wall
    const i = Math.floor(((ax + bx) / 2 + nx * d - plan.x0) / CELL), j = Math.floor(((az + bz) / 2 + nz * d - plan.z0) / CELL);
    const kind = i >= 0 && j >= 0 && i < plan.w && j < plan.h ? plan.cells[i * plan.h + j] : 0;
    if (kind) return kind === LANE && d > 6 ? 0 : kind;
  }
  return 0;
}
// ---------------------------------------------------------------- buildings
// rec: { pts (CCW), h, type, name, osm }
// far LOD: one quad per wall, whole bays per wall (no stretching), inset `inset` m so the near detail
// (src/realmap/houses.js, built at the true footprint) covers it without a swap
export function insetRing(pts, d) {
  // Satellite and OSM rings arrive in both winding orders. With a clockwise
  // ring the coarse wall otherwise expands in front of the detailed facade.
  const n = pts.length;
  let area = 0;
  for (let i=0,j=n-1; i<n; j=i++) area += pts[j][0]*pts[i][1] - pts[i][0]*pts[j][1];
  if (area < 0) pts = pts.slice().reverse();
  if (!d) return pts;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], c = pts[i], q = pts[(i + 1) % n];
    const l1 = Math.hypot(c[0] - p[0], c[1] - p[1]) || 1, l2 = Math.hypot(q[0] - c[0], q[1] - c[1]) || 1;
    // outward normals of the two edges (CCW): (dz, -dx)
    const n1x = (c[1] - p[1]) / l1, n1z = -(c[0] - p[0]) / l1, n2x = (q[1] - c[1]) / l2, n2z = -(q[0] - c[0]) / l2;
    let mx = n1x + n2x, mz = n1z + n2z; const ml = Math.hypot(mx, mz);
    if (ml < 1e-3) { out.push(c); continue; }
    mx /= ml; mz /= ml; const k = Math.min(3, 1 / Math.max(0.35, mx * n1x + mz * n1z));
    out.push([c[0] - mx * d * k, c[1] - mz * d * k]);
  }
  return out;
}
export function extrude(T, b, col, base = GROUND - 0.4, inset = 0) {
  const pts = insetRing(b.pts, inset), n = pts.length, top = GROUND + b.h - (inset ? 0.06 : 0);
  let cx = 0, cz = 0; for (const p of pts) { cx += p[0]; cz += p[1]; } cx /= n; cz /= n;
  const B = T.get(cx, cz, 'bld');
  const parapet = b.spec ? Math.max(0, b.spec.parapet - 0.08) : b.type === 4 || b.type === 7 ? 0 : 0.9;
  const seed = (Math.imul(Math.floor(cx * 2), 73856093) ^ Math.imul(Math.floor(cz * 2), 19349663)) >>> 0;
  const bayWidth = BAY_WIDTHS[(seed >>> 7) & 3], rowOffset = ((seed >>> 12) & 7) / 8;
  const terrace = parapet >= .35 && b.h >= 5.5 &&
    ((cx - 33) ** 2 + (cz + 53) ** 2 < 190 ** 2 || (cx + 1780) ** 2 + (cz + 340) ** 2 < 210 ** 2);
  const coping = terrace ? col.clone().multiplyScalar(.68) : null;
  for (let i = 0; i < n; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % n], L = Math.hypot(bx - ax, bz - az);
    if (L < 0.05) continue;
    const bays = Math.max(1, Math.round(L / bayWidth)), u0 = ((seed + i * 3) & 7) / 8, u1 = u0 + bays / 8;
    const want = [(bz - az) / L, 0, -(bx - ax) / L];     // outward for CCW (x, z)
    const v0 = rowOffset + (base - GROUND) * V_PER_M, v1 = rowOffset + (top + parapet - GROUND) * V_PER_M;
    const wallTop = terrace ? top : top + parapet;
    const vTop = terrace ? v1 - parapet * V_PER_M : v1;
    B.quad([ax, base, az], [bx, base, bz], [bx, wallTop, bz], [ax, wallTop, az], want, [[u0, v0], [u1, v0], [u1, vTop], [u0, vTop]], col);
    if (terrace) {
      B.quad([ax, top, az], [bx, top, bz], [bx, top + parapet, bz], [ax, top + parapet, az], want, plainUV, coping);
      terraceLip(B, ax, az, bx, bz, top, parapet, want, coping);
    }
  }
  // Ground floor towards the street: shops and gates on a road with a footpath, a gate and a barred window on a lane. The
  // near house replaces it; from afar, and until that is built, the wall would show windows down to the ground.
  const trade = b.type === 3 || b.shop, sides = pts.map(([ax, az], i) => frontOf(T, ax, az, ...pts[(i + 1) % n]));
  const closed = /^(shed|temple|inst)$/.test(b.spec?.kind) || b.noDetail || b.type === 4 || b.type === 7 || b.h < 3.4;
  if (trade || (!closed && sides.some(Boolean))) {
    const S = T.get(cx, cz, 'shop'), all = trade && !sides.some(Boolean), y0 = Math.max(base + .4, GROUND - 6), y1 = y0 + 3;
    // Keep signs intact at corners, including buildings with fractional seeds.
    let u = seed % SHOP_BAYS;
    for (let i = 0; i < n; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % n], dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
      if (L < 3 || !(all || sides[i])) continue;
      const ox = dz / L * 0.06, oz = -dx / L * 0.06, bays = Math.max(1, Math.round(L / 3.6)), home = !trade && sides[i] === LANE;
      const run = home ? 2 : bays;   // a lane repeats the gate and its window; a shopping street walks through all bays
      for (let k = 0; k < bays; k += run) {
        const m = Math.min(run, bays - k), f0 = k / bays, f1 = (k + m) / bays, from = home ? HOME_BAYS[(seed >>> 5) & 1] : u;
        const lx = ax + dx * f0 + ox, lz = az + dz * f0 + oz, rx = ax + dx * f1 + ox, rz = az + dz * f1 + oz, u0 = from / SHOP_BAYS, u1 = (from + m) / SHOP_BAYS;
        // From outside a CCW footprint, B is screen-left.
        S.quad([lx, y0, lz], [rx, y0, rz], [rx, y1, rz], [lx, y1, lz], [ox, 0, oz], [[u1, 0], [u0, 0], [u0, 1], [u1, 1]]);
      }
      u += bays;
    }
  }
  // flat roof (slightly darker; uv points at a window-free texel)
  const contour = pts.map((p) => new THREE.Vector2(p[0], p[1]));
  let tris;
  try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { tris = []; }
  const rc = col.clone().multiplyScalar(b.type === 4 ? 0.7 : 0.82);
  const i0 = B.count;
  for (const p of pts) B.vert(p[0], top, p[1], 0, 1, 0, 0.004, 0.992, rc);
  for (const [a, bb, c] of tris) {
    const A = pts[a], Bp = pts[bb], Cp = pts[c];
    const ny = (Bp[1] - A[1]) * (Cp[0] - A[0]) - (Bp[0] - A[0]) * (Cp[1] - A[1]);
    if (ny > 0) B.idx.push(i0 + a, i0 + bb, i0 + c); else B.idx.push(i0 + a, i0 + c, i0 + bb);
  }
  return [cx, cz];
}
