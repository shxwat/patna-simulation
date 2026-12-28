// What stands at the foot of a Patna house: a cement apron with its open drain, pots and a water drum by the wall, bricks
// kept for the next storey, a string cot, a hand pump, dung cakes drying on a bare brick side; and where the plot is
// deeper, a low compound wall with a banana clump behind it. Built with the near house tiles (houses.js) in the same
// materials: the walls into the tile's own mesh, all the small things into one more that is only drawn close by.
import * as THREE from 'three';
import { CELL } from '../world/city-atlas.js';
import { onSprayLot } from '../gameplay/spray-lots.js';
import { lump, pavingAt } from './street-clutter.js';

const C = (h) => new THREE.Color(h), WHITE = C(0xffffff);
const APRON = [0x8b857a, 0x7c776d, 0x96907f].map(C), SLIME = C(0x2c2b26), LIP = C(0x857f74);
const CLAY = C(0xa4553a), PUMP = C(0x4d6b52), DUNG = [0x6e5b3c, 0x7a6644, 0x625033].map(C), WOOD = C(0x6d5138), WEB = C(0xc9bd9d), SACK = C(0x9b9a94), CANE = C(0xa68a55), RUBBER = C(0x1b1b1c), DARK = C(0x26282a);
const BRICK = [0xb06a4a, 0xa85f42, 0xb87a5a].map(C), DRUM = [0x1f5c9e, 0x20639f, 0x33363a, 0x8b9290].map(C), CHAIR = [0xa3262a, 0xd9d5ca, 0x2a5f9a, 0x2f7a4a].map(C);
const LEAF = [0x5d7f33, 0x4c6f2c, 0x6f8c3c, 0x56752f].map(C), WEED = [0x6d7a38, 0x7f8444, 0x57682f].map(C);
const hash = (a, b) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };
const of = (list, q) => list[Math.floor(q * 97) % list.length];

// A leaf or blade is one sheet: drawn for both sides.
function sheet(K, D, a, b, c, d, n, paint) {
  K.quad(D, [a, b, c, d], n, null, paint);
  K.quad(D, [d, c, b, a], n, null, paint);
}
// leaves or blades from one root, each a long lozenge
function tuft(K, D, x, z, y, r, h, q, paint, n = 6) {
  for (let k = 0; k < n; k++) {
    const a = q * 50 + k * 2.4, e = hash(q * 31 + k, x), dx = Math.cos(a), dz = Math.sin(a), w = r * (.13 + e * .12), out = r * (.5 + e * .6), top = h * (.6 + e * .5);
    sheet(K, D, [x, y, z], [x + dx * out * .5 + dz * w, y + top * .62, z + dz * out * .5 - dx * w], [x + dx * out, y + top, z + dz * out], [x + dx * out * .5 - dz * w, y + top * .62, z + dz * out * .5 + dx * w], [dx * .3, .9, dz * .3], paint[k % paint.length]);
  }
}
function banana(K, D, x, z, y, q) {
  const h = 1.5 + q * .9;
  K.cyl(D, x, y - .05, z, .11, h, 6, C(0x7d7f45), false);
  for (let k = 0; k < 8; k++) {
    const a = q * 40 + k * 2.4, e = hash(q * 17, k), dx = Math.cos(a), dz = Math.sin(a), len = 1 + e * .6, up = .75 - k * .09, w = .2 + e * .07, c = LEAF[k & 3];
    const P = (t, v, r) => [x + dx * len * t - dz * w * r, y + h - .08 + v, z + dz * len * t + dx * w * r];
    sheet(K, D, P(.05, 0, -.25), P(.05, 0, .25), P(.5, up * .62, 1), P(.5, up * .62, -1), [dx * -.35, .9, dz * -.35], c);
    sheet(K, D, P(.5, up * .62, -1), P(.5, up * .62, 1), P(1, up * .2 - e * .3, .35), P(1, up * .2 - e * .3, -.35), [dx * .4, .88, dz * .4], c);
  }
}

// Things kept against the wall. (x, y, z) is on the ground, u runs along the wall, n away from it. Each gives the half
// length and half depth it needs, and the height at which it stops a walker (0: stepped over).
const THINGS = {
  pots: { u: .75, v: .17, h: 0, make(K, T, p, q) {
    for (let k = 0; k < 4; k++) { const [x, z] = p.at((k - 1.5) * .38, 0), e = hash(q * 9, k); if (e < .15) continue; K.cyl(T.Y, x, p.y, z, .1 + e * .04, .17 + e * .08, 7, k % 3 ? CLAY : of(CHAIR, e)); tuft(K, T.Y, x, z, p.y + .18 + e * .07, .22, .26 + e * .25, e, LEAF); }
  } },
  drum: { u: .32, v: .32, h: .9, make(K, T, p, q) { K.cyl(T.Y, p.x, p.y, p.z, .28, .88, 10, of(DRUM, q)); K.cyl(T.Y, p.x, p.y + .88, p.z, .24, .03, 10, DARK); } },
  bricks: { u: .7, v: .26, h: .7, make(K, T, p, q) {
    const n = 4 + Math.floor(q * 5);
    for (let k = 0; k < n; k++) K.obox(T.Y, p.x + p.ux * (k & 1) * .02, p.y + .045 + k * .083, p.z + p.uz * (k & 1) * .02, p.ux, p.uz, .68 - (k === n - 1 ? .25 : 0), .038, .23, BRICK[(k + n) % 3]);
  } },
  heap: { u: .8, v: .42, h: 0, make(K, T, p, q) { lump(K, T.Y, p.x, p.y - .16, p.z, .86, .54 + q * .14, .56, Math.atan2(p.uz, p.ux), q * 91, q < .5 ? C(0xa8946c) : C(0x9a8a78)); } },
  sacks: { u: .62, v: .32, h: .4, make(K, T, p, q) { for (let k = 0; k < 5; k++) { const [x, z] = p.at((k < 3 ? k - 1 : k - 3.5) * .4, 0); lump(K, T.Y, x, p.y + (k < 3 ? 0 : .17), z, .21, .19, .32, Math.atan2(p.uz, p.ux), q * 60 + k, SACK, 2); } } },
  chairs: { u: .55, v: .27, h: .85, make(K, T, p, q) {
    for (const s of [-.3, .3]) {
      const c = of(CHAIR, q), at = (u, v) => p.at(s + u, v), [x, z] = at(0, 0), b = at(0, -.2);
      K.obox(T.Y, x, p.y + .42, z, p.ux, p.uz, .22, .018, .21, c, true); K.obox(T.Y, b[0], p.y + .65, b[1], p.ux, p.uz, .21, .2, .015, c);
      for (const u of [-.19, .19]) for (const v of [-.18, .18]) { const l = at(u, v); K.box(T.Y, l[0], p.y + .21, l[1], .018, .21, .018, c); }
    }
  } },
  cot: { u: .98, v: .44, h: .45, make(K, T, p) {
    K.obox(T.Y, p.x, p.y + .41, p.z, p.ux, p.uz, .9, .012, .38, WEB, true);
    for (const v of [-.4, .4]) { const [x, z] = p.at(0, v); K.obox(T.Y, x, p.y + .41, z, p.ux, p.uz, .95, .032, .032, WOOD, true); }
    for (const u of [-.95, .95]) { const [x, z] = p.at(u, 0); K.obox(T.Y, x, p.y + .41, z, p.nx, p.nz, .4, .032, .032, WOOD, true); for (const v of [-.4, .4]) { const l = p.at(u, v); K.box(T.Y, l[0], p.y + .25, l[1], .035, .25, .035, WOOD); } }
  } },
  pump: { u: .55, v: .45, h: 1.1, make(K, T, p) {   // the chapakal on its wet slab
    K.obox(T.Y, p.x, p.y + .04, p.z, p.ux, p.uz, .55, .06, .45, LIP); K.cyl(T.Y, p.x, p.y + .1, p.z, .055, .85, 8, PUMP); K.cyl(T.Y, p.x, p.y + .9, p.z, .085, .26, 8, PUMP);
    const s = p.at(.16, 0), h = p.at(-.3, 0); K.obox(T.Y, s[0], p.y + .86, s[1], p.ux, p.uz, .13, .028, .028, PUMP, true); K.obox(T.Y, h[0], p.y + 1.08, h[1], p.ux, p.uz, .33, .02, .016, DARK, true);
    const b = p.at(.3, 0); K.cyl(T.Y, b[0], p.y + .1, b[1], .13, .24, 8, CHAIR[2]);
  } },
  cane: { u: 1.4, v: .16, h: 0, make(K, T, p, q) { for (let k = 0; k < 6; k++) { const [x, z] = p.at(hash(q, k) * .3, (k % 3 - 1) * .08); K.obox(T.Y, x, p.y + .035 + Math.floor(k / 3) * .065, z, p.ux, p.uz, 1.25, .032, .034, CANE); } } },
  tyres: { u: .34, v: .34, h: .4, make(K, T, p) { for (let k = 0; k < 2; k++) K.cyl(T.Y, p.x, p.y + k * .18, p.z, .31, .17, 12, RUBBER); K.cyl(T.Y, p.x, p.y + .345, p.z, .19, .012, 10, SLIME); } },
  weeds: { u: .8, v: .2, h: 0, make(K, T, p, q) { for (let k = 0; k < 4; k++) { const [x, z] = p.at((k - 1.5) * .42, (hash(q, k) - .5) * .2); tuft(K, T.Y, x, z, p.y - .02, .2, .2 + hash(k, q) * .3, hash(q * 3, k), WEED, 4); } } },
};
// by a front door on a street, and along a side or a back
const FRONT = ['pots', 'pots', 'chairs', 'drum', 'cot', 'pots', 'bricks', 'weeds'];
const SIDE = ['weeds', 'bricks', 'heap', 'weeds', 'cane', 'drum', 'sacks', 'cot', 'pots', 'weeds', 'bricks', 'weeds', 'cane', 'tyres', 'weeds', 'pump', 'heap', 'pots', 'weeds'];

// e: { A, B, L, ux, uz, nx, nz, role, lane, busy: [[x, z, half]] } one wall from A to B, n outward.
export function yardLife(K, ctx, s, e) {
  const { A, L, ux, uz, nx, nz, role, lane, busy, forecourt } = e, T = K.tile(), { D, W, Y } = T, street = role === 'street';
  const at = (t, v) => [A[0] + ux * t + nx * v, A[1] + uz * t + nz * v], ground = (x, z) => ctx.groundAt(x, z) - K.ground + pavingAt(x, z);
  const h0 = hash(A[0], A[1]);
  const open = (x, z, r, road) => !ctx.party(x, z) && ctx.streetCls(x, z, r + road) < 0 && !ctx.reserved(x, z, r);
  const clear = (x, z, r, road = .5) => open(x, z, r, road) && !ctx.pole(x, z, r + .25) && !onSprayLot(x, z, r + .8) && !ctx.occupied(x, z, r);

  // The apron, and past it the open drain that carries the kitchen water to the street.
  // Both bear whoever stands on them (houses.js, stepAt): the pad from t0 to t1 along the wall and v0 to v1 out from it.
  // Its height is that of its four corners: y0 and y1 at the wall, y3 and y2 on the far side.
  const bear = (t0, t1, v0, v1, y0, y1, y2 = y1, y3 = y0) => { const [x, z] = at((t0 + t1) / 2, (v0 + v1) / 2), g = K.ground; T.pads.push({ pad: true, x, z, ux, uz, nx, nz, hu: (t1 - t0) / 2, hv: (v1 - v0) / 2, y0: y0 + g, y1: y1 + g, y2: y2 + g, y3: y3 + g }); };
  const n = Math.max(1, Math.round(L / 6)), wide = lane ? .32 : .5;
  if (L > 2) for (let k = 0; k < n; k++) {
    const t0 = L * k / n, t1 = L * (k + 1) / n, m = at((t0 + t1) / 2, wide), far = at((t0 + t1) / 2, wide + .3);
    if (ctx.streetCls(m[0], m[1], .15) >= 0 || ctx.party(far[0], far[1]) || ctx.reserved(m[0], m[1], .2)) continue;
    const strip = (v0, v1, up, c) => {
      const p = [at(t0, v0), at(t1, v0), at(t1, v1), at(t0, v1)], y0 = Math.max(ground(...at(t0, .1)), ground(...at(t0, v1))) + up, y1 = Math.max(ground(...at(t1, .1)), ground(...at(t1, v1))) + up;
      K.quad(Y, [[p[0][0], y0, p[0][1]], [p[1][0], y1, p[1][1]], [p[2][0], y1, p[2][1]], [p[3][0], y0, p[3][1]]], [0, 1, 0], null, c);
      bear(t0, t1, v0, v1, y0, y1);
    };
    strip(0, wide, .045, of(APRON, h0));
    if (street || h0 < .35) continue;
    strip(wide, wide + .17, .032, SLIME); strip(wide + .17, wide + .25, .055, LIP);
  }
  // Before the shops of a main road the owner has cemented the ground out to the footpath: goods and motorcycles stand on it.
  if (forecourt && L > 2.6) for (let k = 0; k < n; k++) {
    const t0 = L * k / n, t1 = L * (k + 1) / n, tm = (t0 + t1) / 2; let v = 0;
    for (let d = .6; d < 5.6 && !v; d += .3) { const [x, z] = at(tm, d); if (pavingAt(x, z) > .02) v = d; else if (ctx.party(x, z) || ctx.streetCls(x, z, 0) >= 0 || ctx.reserved(x, z, .2)) break; }
    if (v < 1 || pavingAt(...at(t0 + .3, v - .8)) > .02 || pavingAt(...at(t1 - .3, v - .8)) > .02) continue;
    const p = [at(t0, .02), at(t1, .02), at(t1, v), at(t0, v)].map(([x, z]) => [x, ctx.groundAt(x, z) - K.ground + .05, z]);
    K.quad(D, p, [0, 1, 0], null, of(APRON, h0));
    bear(t0, t1, .02, v, ...p.map((q) => q[1]));
  }
  if (L < 2.6) return;

  // A plot deeper than the house: a wall round what is left of it, as wide as stays clear of the neighbours' way.
  let yard = 0;
  if (!street && !lane && L > 5.5 && h0 < .62) for (const d of [4.2, 3.3, 2.5]) {
    const spots = []; for (let k = 0; k <= 4; k++) for (const v of [d + 1.7, d, d * .5]) spots.push(at(L * k / 4, v));
    if (spots.every(([x, z]) => open(x, z, .3, 1.1)) && spots.every(([x, z], i) => i % 3 === 0 || clear(x, z, .3, 1.1))) { yard = d; break; }
  }
  if (yard) {
    const brick = h0 < .4, cell = brick ? CELL.brickPlain : CELL.bwall, c = brick ? WHITE : new THREE.Color(s.paint), H = 1.35 + h0 * .7, gate = 1.1 + (h0 * 7 % 1) * 1.2, g0 = .8 + (h0 * 13 % 1) * (L - gate - 1.6), t = .11;
    const run = (p, q, ox, oz) => {   // one stretch of wall from p to q, (ox, oz) pointing out of the yard
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < .25) return;
      const dx = (q[0] - p[0]) / len, dz = (q[1] - p[1]) / len, ga = ground(...p), gb = ground(...q), y0 = Math.min(ga, gb) - .25, y1 = Math.max(ga, gb) + H, mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
      const [l, r] = -(q[1] - p[1]) * ox + (q[0] - p[0]) * oz > 0 ? [p, q] : [q, p], o = (a, m) => [a[0] + ox * m, a[1] + oz * m];
      K.faceS(W, o(l, t), o(r, t), y0, y1, cell, c, 0, (y1 - y0) / 3.2); K.faceS(W, o(r, -t), o(l, -t), y0, y1, cell, c, 0, (y1 - y0) / 3.2);
      K.obox(D, mx, y1 + .03, mz, dx, dz, len / 2 + .05, .04, t + .05, LIP);
      T.solids.push([mx, mz, t + .02, len / 2, Math.atan2(dx, dz), y0 + K.ground, y1 - y0]);
    };
    run(at(0, yard), at(g0, yard), nx, nz); run(at(g0 + gate, yard), at(L, yard), nx, nz);
    run(at(.12, 0), at(.12, yard), -ux, -uz); run(at(L - .12, 0), at(L - .12, yard), ux, uz);
    for (const g of [g0, g0 + gate]) { const [x, z] = at(g, yard), y = ground(x, z); K.obox(D, x, y + H / 2 + .05, z, ux, uz, .16, H / 2 + .15, .16, brick ? LIP : c); }
    const green = Math.floor(yard * 1.1);
    for (let k = 0; k < green; k++) {
      const q = hash(A[0] + k * 3.7, A[1]), [x, z] = at(1 + q * (L - 2), yard - .7 - hash(q * 11, k) * .6);
      if (Math.abs((x - A[0]) * ux + (z - A[1]) * uz - g0 - gate / 2) < gate / 2 + .5) continue;
      if (q < .55) banana(K, Y, x, z, ground(x, z), q); else for (let j = 0; j < 3; j++) tuft(K, Y, x + (j - 1) * .3, z, ground(x, z), .5, .7 + q * .5, hash(q, j), LEAF, 6);
    }
  }

  // Dung cakes on a bare brick side, slapped on in rows to dry.
  if (!street && (s.kind === 'brick' || (s.kind === 'shed' && h0 > .5)) && L > 4 && h0 > .45) {
    const t0 = 1 + h0 * (L - 4);
    for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) {
      const q = hash(t0 + k * 3.3, r + A[0]); if (q < .16) continue;
      const u = t0 + k * .29 + (r & 1) * .1, y = ground(...at(u, .1)) + .75 + r * .27 + q * .04, R = .105 + q * .025, p = (a) => { const w = at(u + Math.cos(a) * R, .035); return [w[0], y + Math.sin(a) * R, w[1]]; }, v = [0, 1, 2, 3, 4, 5].map((i) => p(-i * 1.0472));
      K.quad(Y, [v[0], v[1], v[2], v[3]], [nx, 0, nz], null, of(DUNG, q)); K.quad(Y, [v[0], v[3], v[4], v[5]], [nx, 0, nz], null, of(DUNG, q));
    }
  }

  // and what is kept along the wall, clear of doors and shops
  const list = street ? FRONT : SIDE;
  for (let t = 1.3; t < L - 1.1; t += 2.5) {
    const q = hash(A[0] + t * 1.7, A[1] - t); if (q > (street ? .42 : .5)) continue;
    const thing = THINGS[of(list, q * 1.61)], u = t + (q - .3) * .6, v = thing.v + (street || lane ? .1 : .16);
    if (u - thing.u < .2 || u + thing.u > L - .2 || (lane && thing.v > .3)) continue;
    const [x, z] = at(u, v);
    if (busy.some(([bx, bz, half]) => Math.hypot(bx - x, bz - z) < half + thing.u + .15)) continue;
    // the road edge and the footpath's walking line stay open
    if (ctx.streetCls(x + nx * thing.v, z + nz * thing.v, street ? 1.3 : .8) >= 0 || !clear(x, z, thing.v * .9)) continue;
    const ends = [-1, 1].map((k) => at(u + k * thing.u, v)); if (ends.some(([a, b]) => ctx.party(a, b) || ctx.reserved(a, b, .2) || Math.abs(ground(a, b) - ground(x, z)) > .1)) continue;
    const y = ground(x, z);
    thing.make(K, T, { x, z, y, ux, uz, nx, nz, at: (a, b) => [x + ux * a + nx * b, z + uz * a + nz * b] }, hash(q, t));
    if (thing === THINGS.heap) T.heaps.push([x, z, .34, .56, Math.atan2(ux, uz), y + K.ground, .5]);   // walked round, not into
    if (thing.h) T.solids.push([x, z, thing.v, thing.u, Math.atan2(ux, uz), y + K.ground, thing.h]);
  }
}

// The empty plot between houses is nobody's garden: castor and congress grass in clumps, broken brick, a stack left from
// the last wall. The clumps follow a slow noise, so trodden ways stay open, and they keep off the frontage of a street,
// which is swept and walked on. Yields, like the street's own clutter.
export function* plotScrub(K, ctx, x0, z0, side) {
  const T = K.tile(), soft = (x, z) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j; return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
  for (let i = 0, n = 0; i < side / 7; i++) for (let j = 0; j < side / 7; j++) {
    if (++n % 24 === 0) yield;
    const q = hash(x0 + i * 7, z0 - j * 7), x = x0 + (i + q) * 7, z = z0 + (j + hash(q * 9, j)) * 7;
    if (soft(x / 13, z / 13) < .52 || ctx.party(x, z) || pavingAt(x, z) > 0 || ctx.streetCls(x, z, 9) >= 0 || ctx.reserved(x, z, 1)) continue;
    if (![[16, 0], [-16, 0], [0, 16], [0, -16]].some(([a, b]) => ctx.party(x + a, z + b)) || [[1.4, 0], [-1.4, 0], [0, 1.4], [0, -1.4]].some(([a, b]) => ctx.party(x + a, z + b))) continue;
    if (ctx.pole(x, z, 1.4) || onSprayLot(x, z, 2) || ctx.occupied(x, z, 1.1)) continue;
    const y = ctx.groundAt(x, z) - K.ground + pavingAt(x, z), kind = hash(z, q);
    if (kind < .74) for (let k = 0, m = 3 + Math.floor(q * 4); k < m; k++) {
      const e = hash(q * 21, k), a = e * 40, r = .2 + e * .9, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      tuft(K, T.Y, px, pz, ctx.groundAt(px, pz) - K.ground + pavingAt(px, pz) - .03, .34 + e * .3, .3 + hash(k, q) * .75, e, kind < .3 ? LEAF : WEED, 7);
    } else if (kind < .9) {
      lump(K, T.Y, x, y - .03, z, .85 + q * .3, .42 + q * .3, .65, q * 6.3, q * 91, C(0x8b6f5c));
      T.heaps.push([x, z, .62, .62, 0, y + K.ground, .5]);
      for (let k = 0; k < 7; k++) { const e = hash(q * 5, k), a = k * 2.4; K.obox(T.Y, x + Math.cos(a) * (.4 + e), y + .04 + (e < .4 ? .12 : 0), z + Math.sin(a) * (.3 + e * .8), Math.cos(e * 9), Math.sin(e * 9), .11, .036, .055, BRICK[k % 3]); }
    } else THINGS.bricks.make(K, T, { x, y, z, ux: Math.cos(q * 6), uz: Math.sin(q * 6) }, q);
  }
}

// The mast on a roof: four legs in red and white bands, cross braces, three sector aerials and a dish.
export function mast(K, D, x, z, y, h) {
  const RED = C(0xb5342a), PALE = C(0xd9d6cd), n = Math.round(h / 1.7), at = (k) => .55 - .33 * k / n;
  for (let k = 0; k < n; k++) {
    const y0 = y + h * k / n, y1 = y + h * (k + 1) / n, r = (at(k) + at(k + 1)) / 2, c = k & 1 ? PALE : RED;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.box(D, x + a * r, (y0 + y1) / 2, z + b * r, .035, (y1 - y0) / 2, .035, c);
    for (const [ax, az] of [[1, 0], [0, 1]]) for (const s of [-1, 1]) {
      const P = (e, v) => [x + ax * e * r + az * s * r, v, z + az * e * r + ax * s * r], w = .035, N = [az * s, 0, ax * s];
      sheet(K, D, P(k & 1 ? -1 : 1, y0), P(k & 1 ? 1 : -1, y1), P(k & 1 ? 1 : -1, y1 - w * 2), P(k & 1 ? -1 : 1, y0 - w * 2), N, c);
    }
  }
  for (let k = 0; k < 3; k++) { const a = k * 2.094; K.obox(D, x + Math.cos(a) * .5, y + h - .7, z + Math.sin(a) * .5, -Math.sin(a), Math.cos(a), .14, .85, .07, PALE); }
  K.cyl(D, x + .4, y + h * .62, z, .3, .16, 10, PALE); K.box(D, x, y + h + .8, z, .015, .8, .015, C(0x555a5c));
}
