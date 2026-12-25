// What stands and hangs on the street side of the near houses: the fascia board of every shop, tarpaulin awnings,
// the goods set out in front, hanging packets, projecting signs, coaching hoardings, wall paintings and posters.
// Everything goes into the buffers of the house tile (houses.js), so a whole street of it is one more draw call.
import * as THREE from 'three';
import { PLINTH, FH } from '../world/city-houses.js';
import { BOARD_TRADES, SIGN } from './sign-art.js';

const C = (h) => new THREE.Color(h);
const WHITE = C(0xffffff), PAINT = C(0xe6e2d8), PAPER = C(0xd9d4c8);
const STEEL = C(0x55585a), IRON = C(0x2e3032), JUTE = C(0xb39a6b), WOOD = C(0x7a5636), CRATE = C(0x9b7444), BLACK = C(0x1b1b1c), SILVER = C(0xa9adad);
const GRAIN = [0xe8dcc0, 0xc98f3c, 0xd9b04a, 0x7d4a2a, 0xa8382c, 0xe2d8c8].map(C);
const VEG = [0x3f7d2e, 0xc8352a, 0xd98a1f, 0x6d3f78, 0xb9a96b, 0xe0c341].map(C);
const VINYL = [0x2458a6, 0xc22f35, 0x2c8a4b, 0xe0a326, 0x1c8a96, 0xd35a9a].map(C);
const TARP = [0x2a5f9e, 0x2f7f8f, 0x9b3a30, 0xc27a2a, 0x3f7a49, 0x6f7376].map(C);
const CLOTH = [0xb3204d, 0xe08a1e, 0x1f6f8b, 0x7a2a8a, 0xe6d8ae, 0x2f7d4f].map(C);
const STRIPE = C(0xe7e0cf);
const frac = (v) => v - Math.floor(v);
const hash = (a, b) => frac(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453);
const byTrade = {};
BOARD_TRADES.forEach((t, i) => (byTrade[t] ||= []).push(i));
const LOCAL = { medical: ['medical'], books: ['books'], tuition: ['books'], furniture: ['furniture', 'hardware'], travel: ['travel', 'food', 'paan'], mobile: ['mobile'] };

// The standing board in front names something the shop deals in (SIGN.poster): no typing class before a chemist's.
const STANDING = { medical: [11, 15], books: [1, 2], travel: [0, 14], mobile: [3, 10], plain: [9, 14] };

// A board for this bay. Neighbouring bays walk the list with a stride, so no name comes twice in a row of shops.
export function boardFor(seed, bay, x, z, local, fabric) {
  if (fabric && hash(x, z) < .7) return byTrade.cloth[Math.floor(hash(z, x) * byTrade.cloth.length)];
  const kinds = local && hash(x, z) < .42 ? LOCAL[local] : null;
  if (kinds) { const list = kinds.flatMap((k) => byTrade[k] || []); return list[Math.floor(hash(z, x + 3) * list.length)]; }
  return (Math.abs(seed) + bay * 23) % BOARD_TRADES.length;
}

// A sign on the wall plane: centre (x, z) on the wall, `out` metres proud, L -> R as read from the street.
export function sign(K, S, f, x, z, out, w, y0, y1, r, tint) {
  const a = [x + f.nx * out + f.ux * w / 2, z + f.nz * out + f.uz * w / 2], b = [x + f.nx * out - f.ux * w / 2, z + f.nz * out - f.uz * w / 2];
  K.quad(S, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [f.nx, 0, f.nz], [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]], tint);
}

// f: { ux, uz (along the wall), nx, nz (out of it) }; ground = terrain height under the front, in kit metres.
// Light falling out of an open shop: a half pool from the foot of the wall over the pavement.
const TUBE = C(0xfff0d2), BULB = C(0xffc070);
export function shopLight(K, T, f, x, z, bay, y, warm) {
  const at = (u, v) => [x + f.ux * u + f.nx * v, y, z + f.uz * u + f.nz * v], w = bay * .95;
  K.quad(T.L, [at(w, 4.6), at(-w, 4.6), at(-w, .02), at(w, .02)], [0, 1, 0], [0, 0, 1, 0, 1, .55, 0, .55], warm ? BULB : TUBE);
}

export function shopFront(K, T, f, x, z, { bay, board, ground, lane, goods, tarp, low }) {
  const { S, D } = T, { ux, uz, nx, nz } = f, q = hash(x, z), q2 = hash(z, x), trade = BOARD_TRADES[board];
  const at = (u, v) => [x + ux * u + nx * v, z + uz * u + nz * v];
  const box = (u, v, y, hu, hy, hv, c, bottom) => { const p = at(u, v); K.obox(D, p[0], y, p[1], ux, uz, hu, hy, hv, c, bottom); };
  const w = bay - .14, tall = .58 + q * .1, y0 = PLINTH + 2.27;
  box(0, .1, y0 + tall / 2, w / 2, tall / 2 + .015, .045, STEEL, true);
  sign(K, S, f, x, z, .152, w - .04, y0, y0 + tall, SIGN.board[board], WHITE);
  if (tarp != null && !low) {   // sheet on two bamboo props' worth of rope: high at the wall, sagging at the lip
    const c = tarp < 0 ? TARP[Math.floor(q2 * TARP.length)] : TARP[tarp], reach = .82 + q * .2, ya = y0 - .03, yb = ya - .36 - q2 * .1;
    const strips = 4;
    for (let k = 0; k < strips; k++) {
      const u0 = bay * (.5 - k / strips), u1 = bay * (.5 - (k + 1) / strips), tone = (board & 1) && k % 2 ? STRIPE : c;
      const a = at(u0, .1), b = at(u1, .1), d = at(u1, reach), e = at(u0, reach), sag = (n) => yb - Math.sin(n / strips * Math.PI) * .05;
      const lo = [[a[0], ya, a[1]], [b[0], ya, b[1]], [d[0], sag(k + 1), d[1]], [e[0], sag(k), e[1]]];
      K.quad(D, [lo[3], lo[2], lo[1], lo[0]], [nx * .35, .93, nz * .35], null, tone);
      K.quad(D, lo.map(([px, py, pz]) => [px, py - .012, pz]), [nx * -.35, -.93, nz * -.35], null, tone);
      K.quad(D, [[e[0], sag(k) - .13, e[1]], [d[0], sag(k + 1) - .13, d[1]], [d[0], sag(k + 1), d[1]], [e[0], sag(k), e[1]]], [nx, 0, nz], null, tone);
    }
    if (goods && /kirana|paan|food|mobile|plastic|puja/.test(trade)) for (let k = 0; k < 7; k++) if (hash(k + q * 9, q2) < .75) {
      box(bay * (.4 - k * .133), reach - .16, yb - .16 - (k % 3) * .05, .045, .15 + (k % 2) * .05, .012, trade === 'puja' ? VEG[2] : VINYL[(k + board) % 6]);
    }
  }
  if (!goods || low) return;
  const g = ground, on = (y) => g + y;
  const cyl = (u, v, y, r, h, c, seg = 7) => { const p = at(u, v); K.cyl(D, p[0], y, p[1], r, h, seg, c); };
  const side = q < .5 ? 1 : -1, edge = bay / 2 - .32;
  if (trade === 'kirana') {
    for (let k = 0; k < 4; k++) { const u = side * (edge - k * .5), c = GRAIN[(k + board) % 6]; cyl(u, .36, g, .22, .5, JUTE); cyl(u, .36, on(.5), .19, .05, c); }
    for (let k = 0; k < 3; k++) box(side * (edge - 2.1 + (k & 1) * .03), .3, on(.17 + k * .33), .2, .16, .2, k & 1 ? CRATE : VINYL[board % 6]);
  } else if (trade === 'veg') {
    for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) {
      const u = (k - 1.5) * (bay - .5) / 4, v = .22 + r * .4, y = on(.62 - r * .3);
      box(u, v, y - .14, .27, .1, .19, CRATE); box(u, v, y - .01, .235, .04, .16, VEG[(k + r * 3 + board) % 6]);
      box(u, v, g + (y - .24 - g) / 2, .22, (y - .24 - g) / 2, .16, WOOD);
    }
  } else if (trade === 'food') {
    const u = side * (edge - .45);
    box(u, .36, on(.42), .5, .42, .27, SILVER); box(u, .36, on(.86), .54, .025, .3, STEEL);
    cyl(u + .22, .36, on(.88), .17, .13, BLACK, 9); cyl(u - .2, .34, on(.88), .12, .22, SILVER, 9); cyl(u - .2, .34, on(1.1), .05, .04, STEEL, 6);
    box(u - side * 1.35, .4, on(.4), .55, .03, .15, WOOD); for (const s of [-.45, .45]) box(u - side * 1.35 + s, .4, on(.19), .03, .19, .12, WOOD);
    cyl(u + side * .02, .16, g, .14, .55, VINYL[1], 8);
  } else if (trade === 'hardware') {
    for (let k = 0; k < 3; k++) { const u = side * (edge - k * .36); for (let n = 0; n < 2 + (k + board) % 3; n++) cyl(u, .34, on(n * .21), .13, .2, [SILVER, VINYL[0], VINYL[3]][(n + k) % 3], 8); }
    for (let k = 0; k < 5; k++) { const p = at(side * (-edge + .1 + k * .07), .2); K.obox(D, p[0], on(1.02), p[1], ux, uz, .022, 1.02, .022, k & 1 ? SILVER : C(0xd8dcdc)); }
  } else if (trade === 'tyre') {
    for (let k = 0; k < 2; k++) for (let n = 0; n < 3 + k; n++) cyl(side * (edge - k * .68), .38, on(n * .17), .3 - (n % 2) * .02, .16, BLACK, 10);
    box(side * -.5, .3, on(.2), .28, .2, .18, VINYL[1]); cyl(side * -1, .32, g, .2, .32, VINYL[0], 9);
  } else if (trade === 'cloth') {
    for (let k = 0; k < 5; k++) { const u = (k - 2) * (bay - .7) / 5; if (Math.abs(u) < .3) continue; box(u, .5, y0 - .92, .2, .5, .03, CLOTH[(k + board) % 6], true); box(u, .53, y0 - 1.38, .2, .05, .006, GRAIN[2]); }
    box(side * edge * .8, .34, on(.38), .3, .38, .24, WOOD); for (let n = 0; n < 3; n++) box(side * edge * .8, .34, on(.8 + n * .08), .27, .035, .2, CLOTH[(n + board) % 6]);
  } else if (trade === 'utensil') {
    for (let k = 0; k < 4; k++) { const u = side * (edge - k * .42); for (let n = 0; n < 3; n++) cyl(u, .34, on(n * .2), .19 - n * .035, .19, k & 1 ? C(0xb8893a) : SILVER, 9); }
  } else if (trade === 'furniture') {
    box(side * (edge - .2), .34, on(.95), .45, .95, .24, WOOD); box(side * (edge - .2), .585, on(.95), .43, .92, .008, CRATE);
    for (let n = 0; n < 4; n++) { box(side * (edge - 1.25), .36, on(.42 + n * .1), .22, .02, .21, VINYL[1]); } box(side * (edge - 1.25), .17, on(.82), .22, .4, .02, VINYL[1]); box(side * (edge - 1.25), .36, on(.2), .2, .2, .19, BLACK);
  } else if (trade === 'plastic') {
    for (let k = 0; k < 4; k++) { const u = side * (edge - k * .46), c = VINYL[(k + board) % 6]; for (let n = 0; n < 3 + (k % 2); n++) cyl(u, .34, on(n * .16), .2 - (k % 2) * .05, .15, c, 9); }
    cyl(side * -.8, .36, g, .3, .72, BLACK, 10);
  } else if (trade === 'puja') {
    for (let k = 0; k < 4; k++) { cyl((k - 1.5) * .55, .4, on(.34), .22, .1, CRATE, 9); cyl((k - 1.5) * .55, .4, on(.44), .17, .05, [VEG[2], VEG[1], GRAIN[2], VEG[5]][k], 8); }
    box(0, .4, on(.17), bay * .4, .17, .24, WOOD);
  } else if (trade === 'paan') {
    box(side * .5, .34, on(.52), .62, .52, .28, VINYL[2]); box(side * .5, .34, on(1.06), .66, .03, .32, SILVER);
    box(-side * .8, .32, on(.62), .3, .62, .27, VINYL[1]); box(-side * .8, .6, on(.7), .24, .42, .008, C(0x1e3a48));
  } else {   // a shop with nothing to sell outside: a standing board and the owner's chair
    const p = at(side * (edge - .2), .42);
    K.obox(D, p[0], on(.62), p[1], ux, uz, .33, .56, .03, STEEL);
    sign(K, S, f, p[0], p[1], .036, .62, on(.1), on(1.16), SIGN.poster[(STANDING[trade] || STANDING.plain)[board % 2]], PAPER);
    box(-side * .7, .36, on(.4), .21, .025, .2, VINYL[board % 6]); box(-side * .7, .17, on(.62), .21, .24, .02, VINYL[board % 6]); box(-side * .7, .36, on(.19), .18, .19, .17, VINYL[board % 6]);
  }
}

// A small backlit panel standing out from the wall between two shops, read by people walking along the street.
export function projectingSign(K, T, f, x, z, i) {
  const { S, D } = T, r = SIGN.poster[i % 16], y0 = PLINTH + FH + .35, y1 = y0 + 1.05, p = (v) => [x + f.nx * v, z + f.nz * v];
  const a = p(.18), b = p(.98), m = p(.58);
  K.obox(D, m[0], (y0 + y1) / 2, m[1], f.nx, f.nz, .42, .55, .045, STEEL, true);
  for (const s of [1, -1]) {
    const o = s * .052, L = s > 0 ? a : b, R = s > 0 ? b : a, wx = -f.nz * o, wz = f.nx * o;
    K.quad(S, [[L[0] + wx, y0, L[1] + wz], [R[0] + wx, y0, R[1] + wz], [R[0] + wx, y1, R[1] + wz], [L[0] + wx, y1, L[1] + wz]], [-f.nz * s, 0, f.nx * s], [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]], WHITE);
  }
}

// Coaching and wedding-hall flex on an angle-iron frame, on the wall or standing on the roof.
export function hoarding(K, T, f, x, z, out, w, y, i, roof = 0) {
  const { S, D } = T, h = w / 2;
  sign(K, S, f, x, z, out, w, y, y + h, SIGN.hoarding[i % 8], WHITE);
  const post = (u, y0, y1) => { const px = x + f.ux * u + f.nx * (out - .06), pz = z + f.uz * u + f.nz * (out - .06); K.obox(D, px, (y0 + y1) / 2, pz, f.ux, f.uz, .035, (y1 - y0) / 2, .035, IRON); };
  for (const u of [-.46, -.15, .15, .46]) post(w * u, roof || y, y + h);
  for (const v of [.04, .5, .96]) K.obox(D, x + f.nx * (out - .06), y + h * v, z + f.nz * (out - .06), f.ux, f.uz, w / 2, .03, .03, IRON);
  if (roof) for (const u of [-.46, .46]) {   // back stays
    const px = x + f.ux * w * u, pz = z + f.uz * w * u;
    for (let k = 0; k < 5; k++) K.box(D, px + f.nx * (out - .2 - k * .32), y + h * (.72 - k * .15) - .25, pz + f.nz * (out - .2 - k * .32), .03, h * .09, .03, IRON);
  } else for (const u of [-.46, .46]) for (const v of [.1, .9]) K.obox(D, x + f.ux * w * u + f.nx * out / 2, y + h * v, z + f.uz * w * u + f.nz * out / 2, f.nx, f.nz, out / 2, .025, .025, IRON);
}

export function wallPainting(K, T, f, x, z, w, ground, i) {
  sign(K, T.S, f, x, z, .035, w, Math.max(ground, 0) + .55, Math.max(ground, 0) + .55 + w * .3125, SIGN.wallAd[i % 8], PAINT);
}
export function posterRow(K, T, f, x, z, w, ground, i) {
  const n = Math.max(1, Math.floor(w / .56));
  for (let k = 0; k < n; k++) {
    const h = hash(x + k * 1.7, z); if (h < .22) continue;
    const u = (k - (n - 1) / 2) * .56 + (h - .5) * .1, y = Math.max(ground, 0) + 1.05 + hash(z, x + k) * .5, big = h > .8 ? 1.25 : 1;
    sign(K, T.S, f, x + f.ux * u, z + f.uz * u, .03 + (k & 1) * .006, .5 * big, y, y + .64 * big, SIGN.poster[(i + k * (h > .6 ? 3 : 0)) % 16], PAPER);
  }
}
