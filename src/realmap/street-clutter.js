// What collects along the edge of a Patna street: the covered drain, rubbish waiting for the tractor, a heap of sand
// and bricks before every second house under repair, painted speed breakers in the lanes, and the flex and paper
// flags strung across them. Built with the near house tiles (houses.js) into the same buffers; what is
// low and full of small parts goes into the one that is only drawn close by.
import * as THREE from 'three';
import { SpatialGrid } from './city.js';
import { streetFootpath, streetReach, streetWidth } from './network.js';
import { SIGN } from './sign-art.js';
import { onSprayLot } from '../gameplay/spray-lots.js';
import { boxesOverlap } from '../core/collision.js';

const C = (h) => new THREE.Color(h);
const SLAB = C(0xd6d2c8), DRAIN = C(0xb2aea4), CLOTH = C(0xe9e4da), BRICK = C(0x9c4a32), SAND = C(0xb49a6c), GRIT = C(0x77746d), MUCK = C(0x4b4436), YELLOW = C(0xd9a91c), TAR = C(0x2b2b2a), ROPE = C(0x3c3a34);
const LITTER = [0x3f6fb0, 0xd8d6cf, 0xb8352f, 0xe2b733, 0x5d8f4a, 0x9a9488, 0x26262a, 0xc9b28a].map(C);
const BAG = [0x1f2022, 0x23262b, 0xb9bcb8, 0x2f5a86, 0x8f9a6a].map(C);
const FLAG = [0xe65a12, 0xd8272c, 0xf0b81a, 0x2f8f4a, 0x2a62b0, 0xe8e4da].map(C);
const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };
const frac = (v) => v - Math.floor(v);
const STEP = 4;

// What the world can say once it is complete (life.js sets it): the height of the paving over the bare ground, the same
// under four feet (null where a kerb runs between them), and whether a box is clear of walls, posts, ramps and stalls.
let ground = { lift: () => 0, level: () => 0, clear: () => true };
export const clutterGround = (world) => { ground = world; };
// Room between the tar and the houses for poles, bins and stalls: the footpath, or on a lane without one the bare strip.
export const roadside = (st) => streetFootpath(st) || (st.crossSection ? 0 : Math.max(0, streetReach(st) - streetWidth(st) / 2));
export const pavingAt = (x, z) => ground.lift(x, z);

// Outline of a mound from the ground up, [share of the radius, share of the height]: loose sand lies at its own slope, a
// tied bag narrows to its neck, a full cement sack is a pillow.
const PROFILE = [[[1, 0], [.62, .4], [.24, .84]], [[.72, 0], [1, .3], [.78, .68], [.16, .92]], [[.84, 0], [1, .38], [.93, .74], [.6, .97]]];
// A soft closed shape standing on the ground: a swept mound, or a polythene bag tied at the neck. Each corner has its
// own normal, so it is rounded under any light.
export function lump(K, b, x, y, z, rx, h, rz, yaw, seed, c, neck = 0) {
  const N = 7, c0 = Math.cos(yaw), s0 = Math.sin(yaw), ring = PROFILE[neck];
  const first = b.P.length / 3, shade = [.62, .92, 1.05, 1.1];
  const put = (px, py, pz, nx, ny, nz, k) => {
    const l = Math.hypot(nx, ny, nz) || 1;
    K._p(b, x + px * c0 - pz * s0, y + py, z + px * s0 + pz * c0); K._n(b, (nx * c0 - nz * s0) / l, ny / l, (nx * s0 + nz * c0) / l);
    b.C.push(c.r * k, c.g * k, c.b * k); if (b.U) b.U.push(0, 0);
  };
  ring.forEach(([w, v], j) => {
    for (let i = 0; i <= N; i++) {
      const q = hash(seed + (i % N) * 1.7, j * 2.3 + seed), a = i / N * 6.2832, d = w * (neck === 2 ? .94 + q * .12 : .8 + q * .36);
      put(Math.cos(a) * d * rx, h * v * (.86 + q * .24), Math.sin(a) * d * rz, Math.cos(a) / rx, (.25 + v * 1.5) / h * (neck ? .6 : 1.7), Math.sin(a) / rz, shade[j] * (.9 + q * .2));
    }
  });
  put(0, h * (neck === 1 ? 1.16 : 1), 0, 0, 1, 0, 1.08);
  for (let j = 0; j < ring.length - 1; j++) for (let i = 0; i < N; i++) { const p = first + j * (N + 1) + i, q = p + N + 1; b.I.push(p + 1, p, q, p + 1, q, q + 1); }
  const top = first + ring.length * (N + 1), last = top - N - 1;
  for (let i = 0; i < N; i++) b.I.push(last + i + 1, last + i, top);
}

export function streetClutter({ streets, groundAt, streetCls, blocked: built, reserved = () => false, clearRoadVolume, occupied, tile, ground: base }) {
  const blocked = (x, z, r) => built(x, z, r) || reserved(x, z, r);
  const grid = new SpatialGrid(tile), found = new Set(), length = new Map();
  for (const st of streets || []) {
    if (st.br || st.y || st.cls < 1 || st.cls > 5) continue;
    let s0 = 0;
    for (let i = 1; i < st.pts.length; i++) {
      const [ax, az] = st.pts[i - 1], [bx, bz] = st.pts[i], len = Math.hypot(bx - ax, bz - az);
      if (len > .1) grid.addBox(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), { st, ax, az, len, s0, ux: (bx - ax) / len, uz: (bz - az) / len });
      s0 += len;
    }
    length.set(st, s0);
  }
  // something long, set down along the street, may reach into the mouth of a side street
  const ends = (x, z, ux, uz, d) => streetCls(x + ux * d, z + uz * d, .3) < 0 && streetCls(x - ux * d, z - uz * d, .3) < 0;
  const free = (x, z, r) => streetCls(x, z, r) < 0 && !blocked(x, z, r) && !onSprayLot(x, z, r + 1.5);

  // Waste put out for the morning tractor: sweepings, a few tied bags, and the paper and polythene that blew off them.
  function heap(K, D, x, z, y, r) {
    const q0 = hash(x, z), low = r < .45;
    lump(K, D, x, y - .02, z, r * 1.25, r * .24, r * .85, q0 * 6.3, q0 * 91, MUCK);
    lump(K, D, x + r * .5, y - .02, z + r * .3, r * .7, r * .2, r * .6, q0 * 9, q0 * 57, C(0x5c5343));
    for (let k = 0, n = low ? 2 : 3 + Math.floor(q0 * 3); k < n; k++) {
      const a = q0 * 40 + k * 2.1, d = r * (.25 + .16 * k), q = hash(x + k * 2.7, z - k), w = (low ? .11 : .15) + q * .09;
      lump(K, D, x + Math.cos(a) * d, y + r * .1 * (1 - k * .2), z + Math.sin(a) * d, w, w * (1.25 + q * .5), w * (.8 + q * .25), a * 3, q * 77 + k, BAG[Math.floor(q * 97) % 5], 1);
    }
    for (let k = 0; k < 14; k++) {   // each scrap is one bent sheet lying on what is under it
      const a = hash(x + k * 3.1, z) * 6.283, d = Math.sqrt(hash(z + k * 1.9, x)) * r * 1.5, q = hash(x - k, z + k), t = a * 2.3;
      const w = .035 + q * .06, l = .05 + (1 - q) * .07, cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d, cy = y + .012 + Math.max(0, r - d) * .2, ux = Math.cos(t), uz = Math.sin(t), up = .01 + q * .035;
      const P = (u, v, e) => [cx + ux * u - uz * v, cy + e, cz + uz * u + ux * v], c = LITTER[k & 7];
      K.quad(D, [P(-l, w, up), P(0, w, 0), P(0, -w, 0), P(-l, -w * .8, up * .6)], [ux * .3, .95, uz * .3], null, c);
      K.quad(D, [P(0, w, 0), P(l, w * .7, up), P(l, -w, up * 1.2), P(0, -w, 0)], [-ux * .3, .95, -uz * .3], null, c);
    }
  }
  function material(K, T, x, z, y, ux, uz) {   // sand heap and a stack of new bricks
    const D = T.Y, r = .85, q = hash(x, z), c = q < .6 ? SAND : GRIT;
    lump(K, D, x, y - .02, z, r * 1.08, .52, r, q * 6.3, q * 91, c);
    lump(K, D, x + Math.cos(q * 40) * r * .75, y - .02, z + Math.sin(q * 40) * r * .75, r * .62, .2, r * .5, q * 9, q * 57, c);
    const bx = x + ux * 1.65, bz = z + uz * 1.65;
    for (let n = 0; n < 5; n++) K.obox(D, bx, y + .06 + n * .125, bz, ux, uz, .55 - (n > 3 ? .2 : 0), .055, .3, n & 1 ? BRICK : C(0x87402c));
    T.solids.push([bx, bz, .3, .55, Math.atan2(ux, uz), y + base, .65]);
  }
  function breaker(K, D, x, z, y, ux, uz, half) {
    const px = -uz, pz = ux, n = Math.round(half * 2 / .55), at = (u, v) => [x + ux * u + px * v, z + uz * u + pz * v];
    for (let k = 0; k < n; k++) {
      const v0 = -half + k / n * half * 2, v1 = -half + (k + 1) / n * half * 2, c = k & 1 ? YELLOW : TAR;
      const rise = [[-.42, 0], [-.16, .062], [.16, .062], [.42, 0]];
      for (let s = 0; s < 3; s++) {
        const [u0, h0] = rise[s], [u1, h1] = rise[s + 1], a = at(u0, v0), b = at(u0, v1), d = at(u1, v1), e = at(u1, v0);
        K.quad(D, [[a[0], y + h0, a[1]], [b[0], y + h0, b[1]], [d[0], y + h1, d[1]], [e[0], y + h1, e[1]]], [ux * (s - 1) * .24, .97, uz * (s - 1) * .24], null, c);
      }
    }
  }
  const DARK = C(0x1d1e20), STEEL = C(0x80868a), CANE = C(0xa07a48), SHEET = [0x2b62a8, 0xd9c23a, 0x9a9f9c, 0x2f8b7a].map(C), BIN = [0x1f5fa8, 0x2b8a45].map(C);
  const VEG = [0x3f7d2e, 0xc8352a, 0xd98a1f, 0x6d3f78, 0xd9cfae, 0xe0c341, 0x8fae3a].map(C), CANOPY = [[0xc62f2f, 0xf1eee4], [0x2358a5, 0xf0c22e], [0x1f7d4a, 0xf1eee4], [0xe07a1a, 0x2b2b6a]].map((a) => a.map(C));
  // Each of these stands at (x, z) with the street along u and its front toward -n (the footpath side).
  function vendor(K, T, x, z, y, ux, uz, nx, nz, q) {   // a sheet on the ground, baskets, the big umbrella
    const { D } = T, at = (u, v) => [x + ux * u + nx * v, z + uz * u + nz * v];
    K.obox(D, x, y + .012, z, ux, uz, 1, .012, .52, SHEET[Math.floor(q * 91) % 4]);
    for (let k = 0; k < 8; k++) {   // cane baskets, the back row a hand higher, each heaped with one crop
      const p = at((k % 4 - 1.5) * .46, k < 4 ? -.24 : .2), h = k > 3 ? .21 : .13;
      K.cyl(D, p[0], y + .02, p[1], .2, h, 12, CANE);
      lump(K, D, p[0], y + h, p[1], .165, .14, .165, k * 1.3, q * 31 + k, VEG[(k + Math.floor(q * 70)) % 7]);
    }
    const m = at(.1, .3), top = y + 2.25, rad = 1.12, c = CANOPY[Math.floor(q * 53) % 4], N = 8;
    K.box(D, m[0], y + 1.1, m[1], .018, 1.12, .018, STEEL);
    for (let k = 0; k < N; k++) {
      const a = k / N * 6.2832, b = (k + 1) / N * 6.2832, A = [m[0] + Math.cos(a) * rad, top - .36, m[1] + Math.sin(a) * rad], B = [m[0] + Math.cos(b) * rad, top - .36, m[1] + Math.sin(b) * rad], P = [m[0], top, m[1]], w = (a + b) / 2;
      K.quad(D, [B, A, P, P], [Math.cos(w) * .3, .95, Math.sin(w) * .3], null, c[k & 1]);
      K.quad(D, [A, B, P, P], [-Math.cos(w) * .3, -.95, -Math.sin(w) * .3], null, c[k & 1]);
    }
    T.solids.push([x, z, .5, 1, Math.atan2(ux, uz), y + base, .5]);
  }
  function cycles(K, T, x, z, y, ux, uz, nx, nz, q) {   // two or three bicycles leaning together
    const D = T.Y, n = 2 + Math.floor(q * 40) % 2, rim = 18;
    const bar = (a, b, w, c) => {   // a thin square tube between two points
      const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), hx = -dz, hz = dx, hl = Math.hypot(hx, hz) || 1, sx = hx / hl * w, sz = hz / hl * w, vx = -(dy * hz / hl) / L * w, vy = (dz * hx / hl - dx * hz / hl) / L * -w, vz = (dy * hx / hl) / L * w;
      for (const [px, py, pz, qx, qy, qz] of [[sx, 0, sz, vx, vy, vz], [-sx, 0, -sz, vx, vy, vz]]) {
        const f = [[a[0] + px - qx, a[1] + py - qy, a[2] + pz - qz], [b[0] + px - qx, b[1] + py - qy, b[2] + pz - qz], [b[0] + px + qx, b[1] + py + qy, b[2] + pz + qz], [a[0] + px + qx, a[1] + py + qy, a[2] + pz + qz]], N = [px / w, .3, pz / w];
        K.quad(D, f, N, null, c); K.quad(D, [f[3], f[2], f[1], f[0]], N, null, c);
      }
    };
    for (let k = 0; k < n; k++) {
      const v = (k - (n - 1) / 2) * .56, ox = x + nx * v + ux * (k % 2) * .12, oz = z + nz * v + uz * (k % 2) * .12, lean = .1, paint = [DARK, C(0x7a1f1f), C(0x1f3f6e)][(k + Math.floor(q * 31)) % 3];
      const P = (u, h) => [ox + ux * u + nx * h * lean, y + h, oz + uz * u + nz * h * lean];
      for (const wu of [-.53, .53]) {
        for (let j = 0; j < rim; j++) { const a = j / rim * 6.2832, b = (j + 1) / rim * 6.2832; bar(P(wu + Math.cos(a) * .33, .34 + Math.sin(a) * .33), P(wu + Math.cos(b) * .33, .34 + Math.sin(b) * .33), .014, DARK); }
        for (let j = 0; j < 3; j++) { const a = j * 1.047; bar(P(wu + Math.cos(a) * .32, .34 + Math.sin(a) * .32), P(wu - Math.cos(a) * .32, .34 - Math.sin(a) * .32), .004, STEEL); }
      }
      bar(P(-.53, .34), P(-.05, .3), .013, paint); bar(P(-.05, .3), P(-.18, .86), .015, paint); bar(P(-.53, .34), P(-.17, .8), .011, paint);
      bar(P(-.17, .8), P(.38, .82), .015, paint); bar(P(-.05, .3), P(.4, .72), .015, paint); bar(P(.53, .34), P(.37, .95), .014, STEEL);
      const g = P(.35, .98), st = P(-.19, .91), rk = P(-.5, .74); K.obox(D, g[0], g[1], g[2], nx, nz, .26, .012, .012, STEEL); K.obox(D, st[0], st[1], st[2], ux, uz, .13, .03, .07, DARK, true); K.obox(D, rk[0], rk[1], rk[2], ux, uz, .19, .01, .07, DARK, true);
    }
    T.solids.push([x + nx * .1 + ux * .06, z + nz * .1 + uz * .06, .28 * n - .02, .94, Math.atan2(ux, uz), y + base, .95]);   // from handlebar to wall side, wheel to wheel
  }
  function bins(K, T, x, z, y, ux, uz) {   // the corporation's pair, one always overflowing
    const D = T.Y;
    for (const k of [0, 1]) { const bx = x + ux * (k - .5) * .62, bz = z + uz * (k - .5) * .62; K.cyl(D, bx, y + .22, bz, .22, .62, 9, BIN[k]); K.cyl(D, bx, y + .8, bz, .24, .05, 9, BIN[k]); K.cyl(D, bx, y + .84, bz, .17, .07, 6, LITTER[k * 2 + 1]); }
    for (const u of [-.65, 0, .65]) K.box(D, x + ux * u, y + .5, z + uz * u, .02, .5, .02, STEEL);
    K.obox(D, x, y + .98, z, ux, uz, .66, .018, .018, STEEL);
    heap(K, D, x + ux * 1.15, z + uz * 1.15, y - .04, .34);
    T.solids.push([x, z, .26, .66, Math.atan2(ux, uz), y + base, 1]);
  }
  function transformer(K, T, x, z, y, ux, uz, nx, nz) {   // 100 kVA on two poles, fuse box at chest height, all of it tangled
    const { D } = T, POLE = C(0x8e8a82), TANK = C(0x6b716c);
    for (const u of [-1.05, 1.05]) K.box(D, x + ux * u, y + 3.9, z + uz * u, .11, 3.9, .11, POLE);
    for (const h of [3.1, 5.9, 7.3]) K.obox(D, x, y + h, z, ux, uz, 1.25, .06, .07, DARK);
    K.obox(D, x, y + 3.75, z, ux, uz, .52, .56, .3, TANK, true); K.obox(D, x, y + 4.36, z, ux, uz, .56, .04, .34, TANK);
    for (let k = 0; k < 7; k++) for (const s of [-1, 1]) K.obox(D, x + ux * (k - 3) * .14 + nx * s * .4, y + 3.72, z + uz * (k - 3) * .14 + nz * s * .4, ux, uz, .014, .42, .1, TANK);
    for (let k = -1; k < 2; k++) { K.cyl(D, x + ux * k * .28, y + 4.4, z + uz * k * .28, .045, .3, 6, C(0x7a3b26)); K.box(D, x + ux * k * .4, y + 6.35, z + uz * k * .4, .012, 1, .012, DARK); K.cyl(D, x + ux * k * .5, y + 5.95, z + uz * k * .5, .05, .22, 6, C(0x7a3b26)); }
    K.obox(D, x + ux * .8, y + 1.45, z + uz * .8, ux, uz, .27, .42, .16, C(0x59615c), true);
    for (let k = 0; k < 7; k++) { const u = .62 + k * .05; K.obox(D, x + ux * u - nx * (k % 3) * .03, y + 2.5 + (k % 2) * .1, z + uz * u - nz * (k % 3) * .03, ux, uz, .009, .68, .009, DARK); }
    for (let k = 0; k < 5; k++) K.obox(D, x + ux * .2, y + 2.86 + k * .06, z + uz * .2, ux, uz, .85, .01, .05 + k * .02, DARK);
    T.solids.push([x, z, .22, 1.2, Math.atan2(ux, uz), y + base, 3]);
  }
  function shrine(K, T, x, z, y, ux, uz, nx, nz, q) {   // a whitewashed than at the roadside: Bajrangbali in sindoor, bell, red threads, flag
    const { D } = T, W = C(0xeae4d6), S = C(0xe06a1c), R = C(0xb3201c), at = (u, v) => [x + ux * u + nx * v, z + uz * u + nz * v];
    K.obox(D, x, y + .2, z, ux, uz, .85, .2, .75, C(0xb8b0a0)); K.obox(D, x, y + .43, z, ux, uz, .75, .03, .66, R);
    for (const u of [-.52, .52]) { const p = at(u, 0); K.obox(D, p[0], y + 1.05, p[1], ux, uz, .09, .6, .45, W); }
    const back = at(0, .42), idol = at(0, .1), bell = at(0, -.42), mast = at(.72, .5);
    K.obox(D, back[0], y + 1.05, back[1], ux, uz, .6, .6, .05, q < .5 ? S : C(0x2f7fa8)); K.obox(D, x, y + 1.7, z, ux, uz, .72, .07, .58, S, true);
    for (let k = 0; k < 5; k++) K.obox(D, x, y + 1.85 + k * .17, z, ux, uz, .46 - k * .09, .09, .4 - k * .08, k & 1 ? S : W);
    K.cyl(D, x, y + 2.68, z, .05, .22, 6, YELLOW);
    K.cyl(D, idol[0], y + .46, idol[1], .19, .5, 9, S); K.cyl(D, idol[0], y + .96, idol[1], .12, .2, 9, S); K.cyl(D, idol[0], y + .62, idol[1], .21, .1, 9, FLAG[2]);
    K.cyl(D, bell[0], y + 1.46, bell[1], .06, .12, 7, YELLOW); for (let k = 0; k < 6; k++) { const p = at(-.5 + k * .2, -.47); K.obox(D, p[0], y + 1.5, p[1], ux, uz, .012, .12 + (k & 1) * .05, .012, k & 1 ? R : FLAG[2]); }
    K.box(D, mast[0], y + 2, mast[1], .018, 2, .018, CANE);
    for (const s of [1, -1]) { const a = [mast[0], y + 3.95, mast[1]], b = [mast[0], y + 3.4, mast[1]], e = [mast[0] + ux * .75, y + 3.6, mast[1] + uz * .75]; K.quad(D, s > 0 ? [b, e, a, a] : [e, b, a, a], [nx * -s, 0, nz * -s], null, S); }
    T.solids.push([x, z, .75, .85, Math.atan2(ux, uz), y + base, 1.7]);
  }
  // Metro works on the median of the big divided roads: a line of printed sheet between two carriageways.
  function barricade(K, T, x, z, y, ux, uz, n) {
    const { D, S } = T, r = SIGN.barricade, nx = -uz, nz = ux, y0 = y + .12, y1 = y + 1.98;
    for (let k = 0; k < 2; k++) for (const s of [1, -1]) {
      const c = (k - .5) * 2, a = [x + ux * (c + s * .985) - nx * s * .02, z + uz * (c + s * .985) - nz * s * .02], b = [x + ux * (c - s * .985) - nx * s * .02, z + uz * (c - s * .985) - nz * s * .02];
      K.quad(S, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [nx * -s, 0, nz * -s], [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]], SLAB);
    }
    for (const u of [-1.98, 0]) { const px = x + ux * u, pz = z + uz * u; K.box(D, px, y + 1.05, pz, .035, 1.05, .035, STEEL); K.obox(D, px, y + .06, pz, nx, nz, .42, .06, .07, STEEL); }
    if (n % 3 === 0) { K.cyl(D, x, y + 2, z, .07, .16, 7, C(0xd8301e)); K.obox(D, x, y + .3, z, ux, uz, 1.96, .09, .045, YELLOW); }
    T.solids.push([x, z, .12, 2, Math.atan2(ux, uz), y + base, 2]);
  }
  const METRO = /^(bailey road|nehru path|station road|fraser road|old bypass|kankarbagh)/i;
  // half its length along the street and half its depth
  const FEET = new Map([[vendor, [1, .52]], [cycles, [.86, .7]], [bins, [.7, .28]], [transformer, [1.2, .22]], [shrine, [.85, .75]]]);
  const KIND = [[.17, vendor], [.33, cycles], [.4, bins], [.43, transformer], [.448, shrine]];
  // Vendors, bicycles and bins keep to where people live; an open plot has none. One transformer feeds many houses:
  // each stands in the middle part of its own 100 m square of the city, so two are never side by side.
  const belongs = (kind, x, z, nx, nz) => {
    if (kind === shrine) return true;
    if (kind === transformer) { const u = frac(x / 100), v = frac(z / 100); return u > .25 && u < .75 && v > .25 && v < .75; }
    return [3, 8, 13].some((d) => built(x + nx * d, z + nz * d, 2));
  };
  // Flags on a rope, or a flex sheet, between the houses either side of a lane.
  function strung(K, T, x, z, y, ux, uz, half, pick) {
    const { D, S } = T, px = -uz, pz = ux, N = 22, top = 6.4, sag = (t) => top - .75 * 4 * t * (1 - t);
    if (!clearRoadVolume(x, z, half, y + base + 4.9, y + base + 6.6)) return;
    for (let k = 0; k < N; k++) {
      const t0 = k / N, t1 = (k + 1) / N, v0 = (t0 - .5) * 2 * half, v1 = (t1 - .5) * 2 * half, y0 = y + sag(t0), y1 = y + sag(t1);
      K.quad(D, [[x + px * v0, y0 - .012, z + pz * v0], [x + px * v1, y1 - .012, z + pz * v1], [x + px * v1, y1 + .012, z + pz * v1], [x + px * v0, y0 + .012, z + pz * v0]], [ux, 0, uz], null, ROPE);
      K.quad(D, [[x + px * v1, y1 - .012, z + pz * v1], [x + px * v0, y0 - .012, z + pz * v0], [x + px * v0, y0 + .012, z + pz * v0], [x + px * v1, y1 + .012, z + pz * v1]], [-ux, 0, -uz], null, ROPE);
      if (pick < .62) {
        const c = FLAG[(k * 5 + Math.floor(pick * 60)) % 6], m = (v0 + v1) / 2, d = .05 * Math.sin(k * 2.3), f = [[x + px * v0, y0, z + pz * v0], [x + px * m + ux * d, y0 - .3, z + pz * m + uz * d], [x + px * m + ux * d, y0 - .3, z + pz * m + uz * d], [x + px * v1, y1, z + pz * v1]];
        K.quad(D, f, [ux, 0, uz], null, c); K.quad(D, [f[3], f[2], f[1], f[0]], [-ux, 0, -uz], null, c);
      }
    }
    if (pick < .62) return;
    const w = Math.min(half * 1.1, 3), r = SIGN.flex[Math.floor(pick * 97) % 6], y1 = y + sag(.5) + .1, y0 = y1 - w * .5;
    for (const s of [1, -1]) {
      const o = s * .015, a = [x + px * w / 2 * s + ux * o, z + pz * w / 2 * s + uz * o], b = [x - px * w / 2 * s + ux * o, z - pz * w / 2 * s + uz * o];
      K.quad(S, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [ux * s, 0, uz * s], [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]], CLOTH);
    }
  }

  // What has been set down so far, by the tile that built it: two streets that meet, or two tiles, would otherwise put a
  // rubbish heap over somebody's ground sheet. A tile that is built again starts its own list anew.
  const down = new Map();
  let own = null, beside = [];
  // Takes the place if it is free: hu along the street and hv across, and a second box for what lies beside it.
  const take = (x, z, ux, uz, hu, hv, more) => {
    const spots = [[x, z, hu, hv], ...(more ? [more] : [])].map(([px, pz, l, w]) => ({ x: px, z: pz, hw: w, hl: l, c: uz, s: ux }));
    if (spots.some((a) => beside.some((list) => list.some((b) => Math.abs(a.x - b.x) < 4 && Math.abs(a.z - b.z) < 4 && boxesOverlap(a, b))))) return false;
    own.push(...spots);
    return true;
  };

  // Yields after every stretch of street, so the tile's builder can stop when its frame time is spent.
  return function* (K, tx, tz) {
    const x0 = tx * tile, z0 = tz * tile, x1 = x0 + tile, z1 = z0 + tile, T = K.tile(), { D, S } = T, mine = (x, z) => x >= x0 && x < x1 && z >= z0 && z < z1;
    found.clear();
    down.set(tx + ':' + tz, own = []); beside = [];   // one tile is built at a time
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const list = down.get((tx + i) + ':' + (tz + j)); if (list) beside.push(list); }
    let worked = 0;
    for (const g of [...grid.around(x0 + tile / 2, z0 + tile / 2, tile / 2 - .01, found)]) {
      const { st, ax, az, ux, uz, len } = g, half = streetWidth(st) / 2, path = streetFootpath(st), strip = roadside(st), lane = st.cls >= 3;
      const at = (s, v) => [ax + ux * s - uz * v, az + uz * s + ux * v];
      for (let n = Math.ceil(g.s0 / STEP); n * STEP < g.s0 + len; n++) {
        const s = n * STEP - g.s0, [cx, cz] = at(s, 0);
        if (!mine(cx, cz)) continue;
        if (++worked % 6 === 0) yield;
        const roll = hash(cx, cz), y = groundAt(cx, cz) - base;
        if (st.ow && st.cls <= 1 && !st.crossSection && METRO.test(st.name || '') && s + STEP < len && hash(Math.floor((cx + 40) / 90), Math.floor((cz + 40) / 90)) < .5) {
          const v = (st.ow === -1 ? -1 : 1) * (half + 1), [x, z] = at(s + 2, v), sign = Math.sign(v);
          // four metres of sheet, with its feet on one level and clear of a ramp's wall or a pier
          const lift = ground.level(x, z, Math.atan2(ux, uz), .3, 2);
          if (lift !== null && [4, 7, 10, 13].some((d) => streetCls(...at(s + 2, v + sign * d), 0) >= 0) && streetCls(x, z, .5) < 0 && ends(x, z, ux, uz, 2) && !blocked(x, z, .5)
            && [-1.6, 0, 1.6].every((d) => !occupied(x + ux * d, z + uz * d, .6)) && ground.clear(x, z, Math.atan2(ux, uz), .4, 1.95, groundAt(x, z) + lift)) barricade(K, T, x, z, groundAt(x, z) - base + lift, ux, uz, n);
        }
        for (const side of [-1, 1]) {
          const h = hash(cx + side * 7, cz), edge = side * (half + (path ? path * .5 : .34));
          if (!path && s + STEP <= len) {   // the drain runs just outside the carriageway of an unkerbed street
            const m = at(s + STEP / 2, side * (half + .36));
            if (streetCls(m[0], m[1], .06) < 0 && !blocked(m[0], m[1], .3) && !onSprayLot(m[0], m[1], 1)) {
              const near = side * (half + .1), far = side * (half + .62), level = (q) => { const a = at(q, near), d = at(q, far); return [a, d, Math.max(groundAt(a[0], a[1]), groundAt(d[0], d[1])) - base + .035]; };
              let [a, d, ya] = level(s);
              for (let e = 1; e <= 2; e++) {   // two metres to a sheet of three slabs
                const [b, c, yb] = level(s + STEP * e / 2), r = SIGN.drain[hash(b[0], b[1] + side) < .07 ? 1 : 0];
                const pts = [[a[0], ya, a[1]], [b[0], yb, b[1]], [c[0], yb, c[1]], [d[0], ya, d[1]]], uv = [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]];
                K.quad(S, side < 0 ? pts : pts.reverse(), [0, 1, 0], side < 0 ? uv : [uv[6], uv[7], uv[4], uv[5], uv[2], uv[3], uv[0], uv[1]], DRAIN);
                [a, d, ya] = [b, c, yb];
              }
            }
          }
          // Between the footpath and the building line: never nearer the walking line than the paved width.
          const near = strip && !st.crossSection && n % 2 === 0 && s + g.s0 > 14 && s + g.s0 < length.get(st) - 14 ? hash(cz + side * 3, cx) : 1, kind = KIND.find(([p]) => near < p);
          if (kind && belongs(kind[1], ...at(s, side * (half + strip + .95)), -uz * side, ux * side)) {
            const [x, z] = at(s, side * (half + strip + .95)), nx = -uz * side, nz = ux * side, r = kind[1] === transformer || kind[1] === vendor ? 1.1 : .9;
            // its feet on one level, and nothing already there: walls, posts and stalls keep their own boxes
            const [hu, hv] = FEET.get(kind[1]), lift = ground.level(x, z, Math.atan2(ux, uz), hv, hu), y0 = groundAt(x, z) + lift;
            // a transformer frame never stands before a house front, where it would bar the gate
            if (lift !== null && free(x, z, .55) && (r < 1 || ends(x, z, ux, uz, 1.3)) && !blocked(x, z, 1.05) && (kind[1] !== transformer || !blocked(x + nx * 3, z + nz * 3, 1.9)) && !occupied(x, z, r)
              && ground.clear(x, z, Math.atan2(ux, uz), hv + .08, hu + .08, y0) && clearRoadVolume(x, z, 1.3, y0 + .3, y0 + 8)
              && take(x, z, ux, uz, kind[1] === bins ? 1.6 : hu + .1, hv + .1)) kind[1](K, T, x, z, y0 - base, ux, uz, nx, nz, frac(near * 977));
          }
          for (let k = 0; k < 3; k++) {   // what the wind leaves along the kerb and the wall foot
            const q = hash(cx + k * 5.3, cz + side); if (q > .5) continue;
            const [x, z] = at(s + q * 8 - 2, side * (half + (path ? .25 + q * path * 1.7 : .7 + q))), y0 = groundAt(x, z) - base + Math.max(.04, ground.lift(x, z));
            K.obox(T.Y, x, y0 + .006, z, Math.cos(q * 40), Math.sin(q * 40), .035 + q * .09, .006, .03 + q * .06, LITTER[Math.floor(q * 113) & 7]);
          }
          const spotV = path ? edge : side * (half + 1.25);
          if (h < (lane ? .055 : .028)) { const [x, z] = at(s, spotV); const r = .5 + h * 6; if (free(x, z, .75) && !occupied(x, z, Math.max(.6, r * 1.2)) && take(x, z, ux, uz, r * 1.35, r * 1.35)) heap(K, T.Y, x, z, groundAt(x, z) - base + Math.max(.02, ground.lift(x, z)), r); }
          else if (h > .982 && !path) { const [x, z] = at(s, side * (half + 1.7)); if (free(x, z, 1) && free(x + ux * 1.65, z + uz * 1.65, .7) && !occupied(x, z, .9) && !occupied(x + ux * 1.65, z + uz * 1.65, .6)
            && take(x, z, ux, uz, 1.05, 1.05, [x + ux * 1.65, z + uz * 1.65, .6, .35])) material(K, T, x, z, groundAt(x, z) - base, ux, uz); }
        }
        if (st.cls >= 3 && st.cls <= 4 && s > 14 && s < len - 14 && roll < .035) breaker(K, D, cx, cz, y + .05, ux, uz, half - .15);
        else if (st.cls >= 3 && roll > .955 && !reserved(cx, cz, half + 8) && built(...at(s, half + 5), 2) && built(...at(s, -half - 5), 2)) strung(K, T, cx, cz, y, ux, uz, half + 2, (roll - .955) / .045);
      }
    }
  };
}
