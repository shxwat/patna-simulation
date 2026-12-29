// Digha under the Atal Path flyover: the paved apron beneath the twin decks on the north side of Ashok Rajpath and what
// waits in their shade. The decks, piers and barriers are bridges-real.js; people come from other modules.
//
// verified: autos, battery rickshaws and two-wheelers standing in the shade under the decks, a broad brick-paved apron
//   between the road and the shops, a white and a teal round water tank beside a cabinet under dark tarpaulin, flat
//   handcarts on four cycle wheels, goods sold off cloths on the ground, black cattle (rides and stills of 2021 to 2025).
// approx: every place and count, chosen here by free ground; sizes; the blue shop's build, its orange board has invented
//   words. The ramps with their precast panels come down more than 500 m from here, so there is none in this file.
//
// W.streetCls also counts the flyover itself (bridge ways are in W.streets), so under a deck it always says "street":
// what it reports is checked again against the streets that lie on the ground.
import * as THREE from 'three';
import { A } from '../core/assets.js';
import { merge, rng } from '../core/geo.js';
import { contactMaterial } from '../vehicles/vehicle-shadows.js';
import { pavedStreets, streetWidth } from './network.js';
import { LandmarkKit, frame, printSheet, takeGround } from './kurji-kit.js';

const X0 = 2893, Z0 = -4788, LEAN = -.08;   // the crossing, and how far the decks drift west per metre north
const WAY = 1.6;                            // free ground left round every group
const GIRDER = 3.2, ABOVE = 1;              // deck surface to the foot of a pier's crosshead; headroom over a thing
const BLUE = 0x2a68ad, WOOD = 0x7c5a3a, BAMBOO = 0x9c7f4e, JUTE = 0xb59b6c, STEEL = 0xa9adad, IRON = 0x2f3133;

const PAVER = 1.92;                         // one tile of the paving picture, metres

// ---- shapes
// a tube through [x, y, z, half width, half height], closed at both ends; always wound outwards
function tube(path, sides = 8) {
  const P = path.map(([x, y, z]) => new THREE.Vector3(x, y, z)), pos = [], idx = [], t = new THREE.Vector3(), s = new THREE.Vector3(), u = new THREE.Vector3();
  P.forEach((p, i) => {
    t.copy(P[Math.min(P.length - 1, i + 1)]).sub(P[Math.max(0, i - 1)]).normalize();
    s.set(1, 0, 0).addScaledVector(t, -t.x);
    if (s.lengthSq() < .05) s.set(0, 0, 1).addScaledVector(t, -t.z);
    s.normalize(); u.crossVectors(t, s);
    for (let k = 0; k < sides; k++) { const a = k / sides * Math.PI * 2, c = Math.cos(a) * path[i][3], d = Math.sin(a) * (path[i][4] ?? path[i][3]); pos.push(p.x + s.x * c + u.x * d, p.y + s.y * c + u.y * d, p.z + s.z * c + u.z * d); }
  });
  for (let i = 0; i + 1 < P.length; i++) for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + (k + 1) % sides; idx.push(a, b, a + sides, b, b + sides, a + sides); }
  const last = (P.length - 1) * sides;
  for (let k = 1; k + 1 < sides; k++) idx.push(0, k + 1, k, last, last + k, last + k + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.setIndex(idx);
  if (volume(g) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); }
  g.computeVertexNormals();
  return g;
}
function volume(g) {
  const p = g.attributes.position, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); let v = 0;
  for (let i = 0; i < g.index.count; i += 3) { a.fromBufferAttribute(p, g.index.getX(i)); b.fromBufferAttribute(p, g.index.getX(i + 1)); c.fromBufferAttribute(p, g.index.getX(i + 2)); v += a.dot(b.cross(c)); }
  return v;
}
// a sheet over a grid of heights, h(u, v) in 0..1; cloth hanging in the air has two faces
function sheet(w, d, n, m, h, both = true) {
  const at = (i, j) => [(i / n - .5) * w, h(i / n, j / m), (j / m - .5) * d], pos = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = at(i, j), b = at(i, j + 1), c = at(i + 1, j + 1), e = at(i + 1, j);
    pos.push(...a, ...b, ...c, ...a, ...c, ...e);
    if (both) pos.push(...a, ...c, ...b, ...a, ...e, ...c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); g.computeVertexNormals();
  return g;
}
const ball = (r, x, y, z, sy = 1) => new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z);
const sack = (k, x, y, z, turn, color) => k.add(new THREE.SphereGeometry(.24, 7, 5).scale(1, .62, 1.55).rotateY(turn).translate(x, y + .14, z), color);

// a flat handcart: planks on two beams, four cycle wheels, shafts at the front
function handcart(k, load, R) {
  for (let i = 0; i < 6; i++) k.box(.17, .035, 1.9, -.475 + i * .19, .74 + (i % 2) * .006, 0, i % 3 ? WOOD : 0x8a6a48);
  for (const s of [-1, 1]) {
    k.box(.07, .1, 2.1, s * .4, .632, 0, 0x5e4229).box(.05, .13, 1.96, s * .605, .735, 0, 0x6b4c2e).box(.05, .05, .75, s * .4, .66, 1.42, 0x6b4c2e);
    for (const z of [-.62, .62]) {
      const x = s * .54;
      k.add(new THREE.TorusGeometry(.3, .021, 4, 14).rotateY(Math.PI / 2).translate(x, .32, z), IRON).add(new THREE.CylinderGeometry(.035, .035, .09, 6).rotateZ(Math.PI / 2).translate(x, .32, z), STEEL);
      for (let i = 0; i < 4; i++) k.add(new THREE.BoxGeometry(.008, .58, .008).rotateX(i * Math.PI / 4 + .2).translate(x, .32, z), STEEL);
      k.box(.04, .33, .04, s * .4, .3, z, IRON);
    }
  }
  k.box(.92, .074, .05, 0, .648, 1.815, 0x6b4c2e);
  for (const z of [-.62, .62]) k.box(1.02, .03, .025, 0, .315, z, IRON);
  if (load === 0) { for (let i = 0; i < 5; i++) sack(k, i > 3 ? -.02 : -.28 + (i % 2) * .54, i > 3 ? 1.0 : .78, i > 3 ? -.33 : -.62 + Math.floor(i / 2) * .62, R() * .3, [JUTE, 0xd9d3c2, 0xc2ab7d][i % 3]); }
  else if (load === 1) for (let i = 0; i < 35; i++) { const row = i < 25 ? 0 : 1, n = i - row * 25, m = 5 - row; k.add(ball(.105, -.42 + (n % m) * .21 + row * .1, .87 + row * .155, -.72 + Math.floor(n / m) * .25 + row * .12 + R() * .04, 1.12), [0x5f9a3c, 0x74a845, 0x4f8433][i % 3]); }
  else { k.add(sheet(.8, .9, 3, 3, (u, v) => .79 + Math.sin(u * 9) * Math.sin(v * 7) * .018 + .01, false).translate(.05, 0, -.3), 0x4a6d92); k.cyl(.17, .2, .785, 1.02, .22, .55, 0x8d99a0, 10); }
}

// goods on a cloth on the ground; h = height of the ground under a point of it
function floorSeller(k, kind, R, h) {
  const w = 1.7, d = 1.25;
  k.add(sheet(w, d, 6, 5, (u, v) => h((u - .5) * w, (v - .5) * d) + .037 + Math.abs(Math.sin(u * 11 + v * 5)) * .012, false), [0x31589a, 0xb8a888, 0x7c2f3a, 0xc9c2b2][kind % 4]);
  const goods = [[0xc23a28, .045, .85], [0x5d9738, .055, .8], [0xd99a30, .05, .9], [0x6a3a62, .055, 1], [0xcdbb93, .045, .9], [0x3f7a35, .06, 1.2]];
  for (let i = 0; i < 4; i++) {
    const x = [-.52, .05, .6, -.2][i], z = [.2, .3, .16, -.3][i], y = h(x, z) + .05, [c, r, sy] = goods[(i + kind * 2) % goods.length], q = .2 + (i % 2) * .03;
    k.add(new THREE.ConeGeometry(q, .17, 9).translate(x, y + .085, z), c);
    for (let ring = 0; ring < 3; ring++) for (let j = 0, n = [6, 3, 1][ring]; j < n; j++) { const a = j / n * 6.283 + ring; k.add(ball(r, x + Math.cos(a) * q * (.86 - ring * .4), y + .035 + ring * .075, z + Math.sin(a) * q * (.86 - ring * .4), sy), new THREE.Color(c).multiplyScalar(.78 + R() * .4).getHex()); }
  }
  const y = h(.62, -.95);
  k.box(.34, .035, .26, -.1, h(-.1, -.95) + .11, -.95, WOOD).box(.04, .12, .24, -.22, h(-.1, -.95), -.95, WOOD).box(.04, .12, .24, .02, h(-.1, -.95), -.95, WOOD);   // the seller's low stool
  k.cyl(.2, .26, y, y + .24, .62, -.95, 0xa3814d, 10).add(new THREE.SphereGeometry(.21, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, .5, 1).translate(.62, y + .225, -.95), 0x5d9738);
}

function waterTank(k, x, z, color) {
  const pts = [[.001, 0], [.55, 0], [.57, .03]];
  for (let i = 0; i < 5; i++) pts.push([.57, .15 + i * .2], [.545, .185 + i * .2], [.57, .22 + i * .2]);
  pts.push([.57, 1.14], [.53, 1.23], [.4, 1.33], [.25, 1.38], [.25, 1.44], [.2, 1.47], [.001, 1.475]);
  k.add(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 16).translate(x, .01, z), color);
  k.add(new THREE.CylinderGeometry(.022, .022, .16, 6).rotateX(Math.PI / 2).translate(x, .13, z + .62), 0x8b9094).box(.066, .09, .03, x, .09, z + .7, 0x2f6fb0);
}

// tea under a tarpaulin, the cabinet wrapped in a second one, and the two tanks at its side
function teaKiosk(k) {
  const posts = [[-1.25, -.95, 2.5], [1.25, -.95, 2.44], [-1.25, .85, 2.16], [1.25, .85, 2.1]];
  for (const [x, z, y] of posts) k.cyl(.033, .026, -.25, y, x, z, BAMBOO, 6);
  const roof = (u, v) => 2.5 - v * .4 - Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * .2 - (v === 1 ? .07 * Math.abs(Math.sin(u * 14)) : 0);
  k.add(sheet(2.9, 2.2, 10, 6, roof).translate(0, 0, -.05), 0x27568f);
  k.add(new THREE.CylinderGeometry(.02, .02, 2.8, 5).rotateZ(Math.PI / 2).translate(0, 2.43, -.95), BAMBOO);
  k.add(sheet(2.5, 1.9, 9, 5, (u, v) => Math.sin(u * 23 + v * 2) * .03).rotateX(Math.PI / 2).translate(0, 1.4, -1.0), 0x2b3a4b);
  // cabinet: boards, dark sheet over the top and half way down
  k.box(1.1, 1.2, .62, -.62, .02, -.52, 0x5b4a39);
  k.box(1.2, .5, .72, -.62, .92, -.52, 0x20262c);
  // clay stove with the kettle and a pan, counter with jars and cups
  k.box(.62, .56, .55, .02 + .55, .0, -.1, 0x8c5a3f).cyl(.16, .15, .56, .63, .57, -.1, IRON, 10).cyl(.15, .17, .635, .82, .57, -.1, STEEL, 12).cyl(.05, .02, .82, .88, .57, -.1, STEEL, 8);
  k.add(new THREE.CylinderGeometry(.014, .024, .2, 6).rotateZ(-.8).translate(.77, .76, -.1), STEEL).add(new THREE.TorusGeometry(.11, .01, 4, 10, Math.PI).translate(.57, .86, -.1), IRON);
  k.box(1.5, .05, .42, -.42, .72, .42, WOOD);
  for (const x of [-1.1, .26]) k.box(.05, .72, .36, x, 0, .42, 0x65482d);
  k.box(1.36, .5, .03, -.42, .2, .6, 0x9b7444);
  [[-1, 0xc98f3c], [-.8, 0xe2d2a4], [-.6, 0xa8582c], [-.4, 0xd9b04a]].forEach(([x, c]) => k.cyl(.075, .075, .77, .95, x, .36, c, 10).cyl(.08, .08, .952, .985, x, .36, 0xb02c2c, 10));
  for (let i = 0; i < 9; i++) k.cyl(.028, .038, .77 + Math.floor(i / 5) * .072, .84 + Math.floor(i / 5) * .072, -.12 + (i % 5) * .085, .46, 0xa9643e, 6);
  // two benches in front
  for (const [x, z] of [[-.75, 1.12], [.75, 1.16]]) { k.box(1.25, .045, .26, x, .42, z, 0x8a6a48); for (const s of [-.52, .52]) k.box(.05, .42, .22, x + s, 0, z, 0x65482d); }
  waterTank(k, 2.02, -.35, 0xd6d9d6); waterTank(k, 3.28, -.2, 0x2a93a0);
}

// blue painted shop, shutter and an open counter, orange board above, a tin awning
function blueShop(k, P) {
  const R = P.regions, w = 4.6, d = 3.2;
  k.box(w + .24, .62, d + .5, 0, -.45, -d / 2 + .1, 0x99907f);
  k.box(w, 2.75, d - .4, 0, .17, -d / 2 - .2, BLUE).box(.3, 2.13, .4, -w / 2 + .15, .17, -.2, BLUE).box(.3, 2.13, .4, w / 2 - .15, .17, -.2, BLUE).box(.24, 2.13, .4, -.05, .17, -.2, BLUE).box(w, .62, .4, 0, 2.3, -.2, BLUE);
  k.box(w + .5, .13, d + .24, 0, 2.93, -d / 2 - .1, 0xc4c0b4);
  for (const z of [0, -d + .12]) k.box(w + .1, .36, .12, 0, 3.06, z - .1, BLUE);
  for (const s of [-1, 1]) k.box(.12, .36, d - .34, s * (w / 2 - .01), 3.06, -d / 2 - .04, BLUE);
  k.face(R.shutter, 1.76, 2.1, -1.09, .19, -.33).face(R.shelves, 1.9, 2.1, 1.05, .19, -.33);
  k.box(1.86, .82, .3, 1.05, .17, -.12, 0xb8c4c8).box(1.96, .05, .4, 1.05, .99, -.12, 0xd9d6cc);
  [[.35, 0xc98f3c], [.55, 0xb23a34], [.75, 0xe2d2a4], [1.4, 0x3b7f4d], [1.6, 0xd9b04a]].forEach(([x, c]) => k.cyl(.075, .075, 1.04, 1.24, x, -.1, c, 10).cyl(.08, .08, 1.242, 1.28, x, -.1, 0x7c2f3a, 10));
  k.box(4.5, .84, .07, 0, 2.36, .075, 0x3f4447).face(R.board, 4.4, .76, 0, 2.4, .122);
  // awning below the board, on two struts
  k.add(new THREE.BoxGeometry(4.3, .03, .95).rotateX(.3).translate(0, 2.16, .5), 0x8c979c);
  for (let i = 0; i < 14; i++) k.add(new THREE.BoxGeometry(.06, .03, .95).rotateX(.3).translate(-2.05 + i * .315, 2.187, .505), 0x9da8ac);
  for (const s of [-2, 2]) k.add(tube([[s, 1.55, .02, .014], [s, 2.02, .82, .014]], 5), IRON);
  k.box(1.5, .3, .42, 1.05, -.12, .55, 0x8f8778);
  for (let i = 0; i < 2; i++) k.box(.44, .27, .34, -1.75 + i * .5, .17, .16, i ? 0xb23a34 : 0x2f7f55);   // crates by the shutter
}

// a black cow, 1.3 m at the shoulder; lying: legs folded under
function cow(k, lying, tone = 0x1d1a19) {
  const dy = lying ? -.58 : 0, dark = 0x100e0e, nose = 0x4a4340;
  const body = [[-.82, 1.1, .08, .1], [-.74, 1.07, .2, .22], [-.52, 1.02, .28, .32], [-.15, .95, .33, .38], [.2, .96, .31, .36], [.46, 1.0, .26, .36], [.64, 1.07, .19, .31], [.8, 1.16, .15, .25], [.95, 1.28, .12, .19], [1.08, 1.39, .1, .14]];
  k.add(tube(body.map(([z, y, a, b]) => [0, y + dy, z, a * (lying ? 1.08 : 1), b * (lying ? .92 : 1)]), 11), tone);
  k.add(tube([[0, 1.48, 1.01, .075, .065], [0, 1.44, 1.09, .115, .12], [0, 1.35, 1.19, .108, .125], [0, 1.24, 1.29, .082, .095], [0, 1.15, 1.37, .078, .08]].map((p) => [p[0], p[1] + dy, ...p.slice(2)]), 9), tone);
  k.add(tube([[0, 1.16, 1.362, .083, .085], [0, 1.09, 1.425, .08, .072], [0, 1.06, 1.45, .052, .048]].map((p) => [p[0], p[1] + dy, ...p.slice(2)]), 9), nose);
  k.add(new THREE.SphereGeometry(1, 8, 6).scale(.1, .15, .3).translate(0, 1.27 + dy, .48), tone).add(new THREE.SphereGeometry(1, 7, 6).scale(.035, .2, .2).translate(0, .93 + dy, .82), tone);
  for (const s of [-1, 1]) {
    k.add(tube([[s * .08, 1.44, 1.05, .02, .03], [s * .17, 1.42, 1.02, .022, .06], [s * .25, 1.38, 1.0, .01, .03]].map((p) => [p[0], p[1] + dy, ...p.slice(2)]), 6), tone);
    k.add(tube([[s * .07, 1.5, 1.05, .026], [s * .14, 1.55, 1.05, .022], [s * .175, 1.62, 1.08, .014], [s * .16, 1.67, 1.12, .004]].map((p) => [p[0], p[1] + dy, ...p.slice(2)]), 6), 0x6d655a);
    k.add(new THREE.SphereGeometry(.016, 5, 4).translate(s * .108, 1.385 + dy, 1.165), dark);
    if (lying) {
      // folded legs: one tube a bone, a tube cannot turn back on itself
      for (const bone of [[[s * .17, .36, .5, .1, .12], [s * .2, .2, .72, .065], [s * .2, .1, .87, .055]], [[s * .2, .075, .89, .05], [s * .19, .06, .68, .042], [s * .18, .055, .5, .046]],
        [[s * .22, .36, -.52, .13, .2], [s * .31, .2, -.2, .11, .14], [s * .34, .1, -.05, .07]], [[s * .34, .095, -.04, .06], [s * .35, .075, -.36, .05]], [[s * .385, .056, -.39, .048], [s * .405, .048, -.12, .042], [s * .4, .05, .06, .046]]]) k.add(tube(bone, 7), tone);
    } else {
      const stride = s * .07;
      k.add(tube([[s * .14, .92, .5, .1, .14], [s * .16, .68, .52, .075, .085], [s * .16, .46, .53 + stride * .5, .052, .056], [s * .16, .26, .52 + stride, .037, .04], [s * .16, .1, .52 + stride, .044, .046], [s * .16, .06, .54 + stride, .048, .055]], 7), tone);
      k.add(tube([[s * .16, .061, .54 + stride, .05, .058], [s * .16, 0, .56 + stride, .058, .07]], 7), dark);
      k.add(tube([[s * .15, .98, -.56, .13, .2], [s * .18, .72, -.56, .1, .13], [s * .17, .5, -.7 - stride, .055, .066], [s * .165, .27, -.67 - stride, .038, .042], [s * .165, .1, -.64 - stride, .045, .048], [s * .165, .06, -.62 - stride, .048, .055]], 7), tone);
      k.add(tube([[s * .165, .061, -.62 - stride, .05, .058], [s * .165, 0, -.6 - stride, .058, .07]], 7), dark);
    }
  }
  k.add(tube(lying ? [[0, .56, -.83, .03], [.06, .3, -.93, .022], [.2, .09, -.92, .02], [.34, .05, -.8, .035], [.42, .045, -.72, .01]] : [[0, 1.15, -.82, .03], [0, 1.02, -.92, .024], [.02, .7, -.93, .018], [.03, .5, -.92, .045], [.03, .32, -.92, .012]], 6), dark);
}

// ---- standing vehicles: the models of the traffic, all their materials baked into the colour of each triangle, so that
// a whole rank is one mesh (and one more for the panes)
const texels = new Map();
function texel(map, uv, out) {
  let d = texels.get(map);
  if (d === undefined) {
    d = null;
    try {
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(map.image, 0, 0, 128, 128); d = g.getImageData(0, 0, 128, 128).data;
    } catch { /* unreadable picture: plain grey below */ }
    texels.set(map, d);
  }
  if (!d) return out.setRGB(.3, .3, .3);
  map.transformUv(uv);
  const i = (Math.min(127, Math.max(0, Math.floor(uv.y * 128))) * 128 + Math.min(127, Math.max(0, Math.floor(uv.x * 128)))) * 4;
  linear ||= Float64Array.from({ length: 256 }, (_, v) => out.setRGB(v / 255, 0, 0, THREE.SRGBColorSpace).r);
  out.r = linear[d[i]]; out.g = linear[d[i + 1]]; out.b = linear[d[i + 2]];
  return out;
}
let linear = null;   // the 256 steps of a picture's colours as three.js reads them
const PROBES = [[.34, .33, .33], [.8, .1, .1], [.1, .8, .1], [.1, .1, .8], [.48, .48, .04], [.04, .48, .48], [.48, .04, .48], [.6, .2, .2], [.2, .6, .2], [.2, .2, .6]];
export function bakeVehicle(name) {
  const vd = A.veh?.[name];
  if (!vd?.parts?.length) return null;
  const body = { p: [], n: [], c: [] }, pane = { p: [], n: [], c: [] }, printed = new Map(), panels = new Map(), box = new THREE.Box3(), col = new THREE.Color(), tex = new THREE.Color(), uv = new THREE.Vector2(), v = new THREE.Vector3();
  const ids = [0, 0, 0], corner = new Float64Array(6), min = [1, 1, 1], max = [0, 0, 0], mean = [0, 0, 0];   // of the triangle at hand
  const take = (geo, mat, flat) => {
    const at = geo.attributes, count = geo.index ? geo.index.count : at.position.count, glass = !!mat?.transparent, to = glass ? pane : body;
    if (!at.normal) geo.computeVertexNormals();
    for (let t = 0; t + 2 < count; t += 3) {
      for (let k = 0; k < 3; k++) ids[k] = geo.index ? geo.index.getX(t + k) : t + k;
      if (flat) col.set(flat); else col.copy(mat.color);
      if (!flat && at.color) col.multiply(tex.setRGB(at.color.getX(ids[0]), at.color.getY(ids[0]), at.color.getZ(ids[0])));
      if (!flat && mat.map?.image && at.uv) { uv.set(0, 0); for (const i of ids) { uv.x += at.uv.getX(i) / 3; uv.y += at.uv.getY(i) / 3; } col.multiply(texel(mat.map, uv, tex)); }
      // print that changes within one triangle (grille, side band, back board): a plain tone here, the picture itself over it
      let panel = null;
      if (!flat && !glass && mat.map?.image && at.uv) {
        for (let k = 0; k < 3; k++) { min[k] = 1; max[k] = mean[k] = 0; corner[k * 2] = at.uv.getX(ids[k]); corner[k * 2 + 1] = at.uv.getY(ids[k]); }
        for (const w of PROBES) {
          uv.x = 0 + corner[0] * w[0] + corner[2] * w[1] + corner[4] * w[2]; uv.y = 0 + corner[1] * w[0] + corner[3] * w[1] + corner[5] * w[2];
          const { r, g, b } = texel(mat.map, uv, tex);
          if (r < min[0]) min[0] = r; if (r > max[0]) max[0] = r; mean[0] += r / 10;
          if (g < min[1]) min[1] = g; if (g > max[1]) max[1] = g; mean[1] += g / 10;
          if (b < min[2]) min[2] = b; if (b > max[2]) max[2] = b; mean[2] += b / 10;
        }
        if (max[0] - min[0] > .22 || max[1] - min[1] > .22 || max[2] - min[2] > .22) {
          const [a, b, c] = ids.map((i) => new THREE.Vector3().fromBufferAttribute(at.position, i)), n = b.clone().sub(a).cross(c.clone().sub(a)), size = n.length() / 2;
          if (size > .0004) {
            n.normalize(); const key = [n.x, n.y, n.z].map((q) => Math.round(q * 8)).join() + ':' + Math.round(n.dot(a) * 12) + ':' + mat.map.uuid;
            if (!panels.has(key)) panels.set(key, { size: 0, sum: [0, 0, 0], at: [], tone: mat.color.clone() });
            panel = panels.get(key); panel.size += size; mean.forEach((q, k) => { panel.sum[k] += q * size; }); panel.at.push(body.c.length);
            if (!printed.has(mat.map)) printed.set(mat.map, { p: [], n: [], uv: [], c: [] });
            const to = printed.get(mat.map);
            for (const i of ids) { to.p.push(at.position.getX(i), at.position.getY(i), at.position.getZ(i)); to.n.push(at.normal.getX(i), at.normal.getY(i), at.normal.getZ(i)); to.uv.push(at.uv.getX(i), at.uv.getY(i)); to.c.push(mat.color.r, mat.color.g, mat.color.b); }
          }
        }
      }
      // the tread the wheel shader paints black (assets.js tyrePatch)
      if (at.tyre && at.wc && ids.every((i) => at.tyre.getX(i) > 0 && Math.hypot(at.position.getY(i) - at.wc.getY(i), at.position.getZ(i) - at.wc.getZ(i)) > at.tyre.getX(i) * .68)) col.setRGB(.014, .013, .012);
      for (const i of ids) {
        v.fromBufferAttribute(at.position, i); if (!glass) box.expandByPoint(v);
        to.p.push(v.x, v.y, v.z); to.n.push(at.normal.getX(i), at.normal.getY(i), at.normal.getZ(i)); to.c.push(col.r, col.g, col.b);
      }
    }
  };
  for (const part of vd.parts) if (!part.rider) take(part.geo, part.mat);
  if (vd.head) take(vd.head, null, 0xb9c0c2);
  if (vd.tail) take(vd.tail, null, 0x5c0c0e);
  for (const { size, sum, at, tone } of panels.values()) for (const i of at) for (let k = 0; k < 9; k++) body.c[i + k] = sum[k % 3] / size * [tone.r, tone.g, tone.b][k % 3];
  return { body, pane, box, printed };
}
// Fewer triangles: a piece smaller than `drop` goes, and the vertices of a small or rounded piece that share a cell
// become one. A long piece of up to `keep` triangles stays as it is, or posts and rails would vanish.
export function thin({ p, n, c }, cell, keep = 120, drop = .075) {
  const count = p.length / 3, parent = new Int32Array(count);
  // which vertices share a cell of size s (and a piece r): each cell is known by the number of its first vertex
  const bits = 32 - Math.clz32(count * 2 | 15), table = new Int32Array(1 << bits), at = new Float64Array(count * 4);
  const spot = (i, s, r) => {
    const o = i * 4, x = at[o] = Math.round(p[i * 3] / s) + 0, y = at[o + 1] = Math.round(p[i * 3 + 1] / s) + 0, z = at[o + 2] = Math.round(p[i * 3 + 2] / s) + 0; at[o + 3] = r;
    let h = Math.imul(Math.imul(Math.imul(x | 0, 73856093) ^ y, 19349663) ^ z, 83492791) ^ Math.imul(r, 40503); h = (h ^ h >>> 15) & table.length - 1;
    for (let k; (k = table[h] - 1) >= 0; h = h + 1 & table.length - 1) if (at[k * 4] === x && at[k * 4 + 1] === y && at[k * 4 + 2] === z && at[k * 4 + 3] === r) return k;
    table[h] = i + 1; return i;
  };
  const root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  for (let i = 0; i < count; i++) { parent[i] = i; const k = spot(i, .0004, 0); if (k !== i) parent[i] = root(k); }
  for (let i = 0; i < count; i += 3) { const a = root(i); parent[root(i + 1)] = a; parent[root(i + 2)] = a; }
  const pieces = new Map(), v = new THREE.Vector3();
  for (let i = 0; i < count; i++) { const r = root(i); if (!pieces.has(r)) pieces.set(r, { box: new THREE.Box3(), n: 0 }); const o = pieces.get(r); o.box.expandByPoint(v.fromArray(p, i * 3)); o.n += 1 / 3; }
  for (const o of pieces.values()) { const size = o.box.getSize(v).length(); o.gone = size < drop; o.cell = size < .25 ? Math.max(cell, size * .22) : o.n > keep ? cell : 0; }
  const mean = new Float64Array(count * 4), id = new Int32Array(count).fill(-1); table.fill(0);
  for (let i = 0; i < count; i++) {
    const r = root(i), o = pieces.get(r); if (!o.cell || o.gone) continue;
    const k = id[i] = spot(i, o.cell, r), m = k * 4;
    mean[m] += p[i * 3]; mean[m + 1] += p[i * 3 + 1]; mean[m + 2] += p[i * 3 + 2]; mean[m + 3]++;
  }
  const out = { p: [], n: [], c: [] }, seen = new Set();
  for (let i = 0; i < count; i += 3) {
    if (pieces.get(root(i)).gone) continue;
    if (id[i] >= 0) {
      const a = id[i], b = id[i + 1], c = id[i + 2];
      if (a === b || b === c || a === c) continue;
      const name = a < b && a < c ? a + ':' + b + ':' + c : b < c ? b + ':' + c + ':' + a : c + ':' + a + ':' + b;   // from its lowest corner on
      if (seen.has(name)) continue;
      seen.add(name);
    }
    for (let j = i; j < i + 3; j++) { const m = id[j] * 4; for (let a = 0; a < 3; a++) { out.p.push(m >= 0 ? mean[m + a] / mean[m + 3] : p[j * 3 + a]); out.n.push(n[j * 3 + a]); out.c.push(c[j * 3 + a]); } }
  }
  return out;
}
// another colour of enamel: whatever is as strongly red or blue as the paint of the model
export function recoat({ p, n, c }, color) {
  const to = new THREE.Color(color), out = c.slice();
  for (let i = 0; i < c.length; i += 3) {
    const hi = Math.max(c[i], c[i + 1], c[i + 2]), scooter = c[i] === hi && c[i + 1] < hi * .12 && c[i + 2] < hi * .12, blue = c[i + 2] === hi && c[i] < hi * .45;
    if (hi > .08 && (scooter || blue)) { const k = hi / .43; out[i] = to.r * k; out[i + 1] = to.g * k; out[i + 2] = to.b * k; }
  }
  return { p, n, c: out };
}
export function soup({ p, n, c }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  return g;
}

function prints() {
  const deva = '"RXDeva","Noto Sans Devanagari","Kohinoor Devanagari",Arial,sans-serif';
  return printSheet(1024, 512, (g, cell) => {
    cell('board', 0, 0, 1024, 176, (w, h) => {
      g.fillStyle = '#e8741c'; g.fillRect(0, 0, w, h); g.fillStyle = '#f7d9a8'; g.fillRect(0, h - 40, w, 6); g.fillRect(0, 8, w, 5);
      g.fillStyle = '#fbf6ea'; g.font = `800 92px ${deva}`; g.fillText('संगम किराना भंडार', w / 2, 72, w - 80);
      g.fillStyle = '#4a1d0a'; g.font = `700 25px ${deva}`; g.fillText('राशन  ·  ठंडा पानी  ·  बिस्कुट  ·  दीघा, पटना', w / 2, h - 16, w - 60);
      g.fillStyle = 'rgba(70,45,20,.16)'; for (let i = 0; i < 40; i++) g.fillRect(i * 137 % w, 0, 2 + i % 4, 30 + i * 53 % 130);
    });
    cell('shutter', 0, 180, 420, 332, (w, h) => {
      g.fillStyle = '#5b87a6'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 13) { g.fillStyle = 'rgba(18,34,46,.5)'; g.fillRect(0, y, w, 3); g.fillStyle = 'rgba(220,235,240,.16)'; g.fillRect(0, y + 5, w, 2); }
      g.fillStyle = 'rgba(92,70,44,.4)'; g.fillRect(0, h * .84, w, h * .16); g.fillStyle = '#2a2f33'; g.fillRect(w * .44, h * .86, w * .12, 12);
    });
    cell('shelves', 424, 180, 600, 332, (w, h) => {
      g.fillStyle = '#19191a'; g.fillRect(0, 0, w, h);
      const tones = ['#b03028', '#d79a2c', '#2f7a48', '#d9d2c0', '#2e5e9c', '#8a4f2a', '#c65a88'];
      for (let r = 0; r < 4; r++) { const y = 22 + r * 62; for (let i = 0; i < 24; i++) { const s = 17 + (i * 7 + r * 5) % 11; g.fillStyle = tones[(i * 5 + r * 3) % 7]; g.globalAlpha = .72 - r * .07; g.fillRect(10 + i * 24, y + 46 - s * 1.5, 19, s * 1.5); } g.globalAlpha = 1; g.fillStyle = '#6b4c2e'; g.fillRect(0, y + 46, w, 6); }
      for (let i = 0; i < 9; i++) { g.fillStyle = tones[(i * 3) % 7]; g.fillRect(24 + i * 64, 0, 9, 34 + i * 13 % 22); }
    });
  });
}
// interlocking pavers in running bond, faded red and grey with silt in the joints
function pavingMap() {
  const c = document.createElement('canvas'), S = 512, R = rng(771), g = c.getContext('2d'), w = S / 8, h = S / 16;
  c.width = c.height = S; g.fillStyle = '#6d6353'; g.fillRect(0, 0, S, S);
  for (let j = 0; j < 16; j++) for (let i = -1; i < 9; i++) {
    const row = R(), v = .82 + row * .3, tone = ((i + 8) % 8 * 5 + j * 3) % 7 < 3 ? [150, 116, 98] : [146, 138, 124], x = i * w + (j % 2) * w / 2;
    g.fillStyle = `rgb(${tone.map((t) => Math.round(t * (i < 0 || i > 6 ? .95 : v))).join(',')})`; g.fillRect(x + 1.4, j * h + 1.4, w - 2.8, h - 2.8);
  }
  g.fillStyle = 'rgba(178,160,128,.25)'; for (let i = 0; i < 260; i++) g.fillRect(R() * S, R() * S, 2 + R() * 9, 1 + R() * 5);
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return map;
}

// ---- which ground is free
function ground(W, terrain) {
  const segs = [], q = 150;
  for (const s of W.streets || []) if (!s.br) for (let i = 1; i < s.pts.length; i++) {
    const [ax, az] = s.pts[i - 1], [bx, bz] = s.pts[i];
    if (Math.min(ax, bx) < X0 + q && Math.max(ax, bx) > X0 - q && Math.min(az, bz) < Z0 + q && Math.max(az, bz) > Z0 - q) segs.push([ax, az, bx - ax, bz - az, streetWidth(s) / 2]);
  }
  const onStreet = (x, z, r) => {
    if (!((W.streetCls?.(x, z, r) ?? (segs.length ? 0 : -1)) >= 0)) return false;
    if (!segs.length) return true;
    return segs.some(([ax, az, dx, dz, half]) => { const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(x - ax - dx * t, z - az - dz * t) < half + r; });
  };
  const paved = W.streets?.length ? pavedStreets(W) : () => false, taken = [...W.kurjiGround || []];
  // never part of the open ground, whatever stands on it
  const shut = (x, z, r) => onStreet(x, z, r) || !!W.containsBuilding?.(x, z, r) || !!W.trafficSurfaceAt?.(x, z, terrain.at(x, z), r) || !!W.dividerAt?.(x, z) || W.landClassAt?.(x, z) === 1 || !!W.kucchaAt?.(x, z, r);
  // a height h over (x, z) stays a metre clear of the girders and crossheads; a deck too low to walk under is no roof
  const room = (x, z, h) => {
    const y = terrain.at(x, z);
    for (const [a, b] of [[0, 0], [.8, 0], [-.8, 0], [0, .8], [0, -.8]]) { const o = W.overheadAt?.(x + a, z + b); if (o != null && y + h + ABOVE > o - GIRDER) return false; }
    for (let u = .8; u < h + ABOVE + GIRDER; u += .8) if (W.trafficSurfaceAt?.(x, z, y + u, .6)) return false;
    return true;
  };
  const solids = (z, reach) => { const all = new Set(); if (W.near) for (let v = z - reach; v < z + reach + 20; v += 20) for (const o of W.near(Math.min(v, z + reach))) all.add(o); else for (const o of W.obbs || []) all.add(o); return all; };
  return { shut, paved, room, solids, taken };
}
// two rectangles { x, z, hw, hl, c, s } at least `gap` apart
function apart(a, b, gap) {
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const o of [a, b]) for (const [ux, uz] of [[o.c, -o.s], [o.s, o.c]]) {
    const reach = [a, b].reduce((t, r) => t + r.hw * Math.abs(ux * r.c - uz * r.s) + r.hl * Math.abs(ux * r.s + uz * r.c), 0);
    if (Math.abs(dx * ux + dz * uz) > reach + gap) return true;
  }
  return false;
}

export function dighaAtal(scene, W, terrain, solid, { low = false } = {}) {
  const R = rng(4790), G = ground(W, terrain), placed = [], stats = { objects: {}, places: [], left: [] };
  // Free place for a group hw x hl (half sizes) of height h with its front to (ox, oz): the nearest to where it is wanted.
  // The whole footprint is tested, on bare ground only: the footpaths stand on a kerb of their own and stay free.
  const fits = (F, hw, hl, h) => {
    const box = { x: F.x, z: F.z, hw, hl, c: Math.cos(F.yaw), s: Math.sin(F.yaw) }, n = Math.ceil(hw / .3), m = Math.ceil(hl / .3), y = terrain.at(F.x, F.z);
    if (!placed.every((o) => apart(box, o, WAY))) return false;
    for (const o of G.solids(F.z, Math.hypot(hw, hl) + WAY)) if (!apart(box, o, WAY)) return false;
    for (let i = -n; i <= n; i++) for (let j = -m; j <= m; j++) {
      const [x, z] = F.at(hw * i / n, hl * j / m), edge = Math.abs(i) === n || Math.abs(j) === m;
      if (G.shut(x, z, .4) || G.paved(x, z, .15) || Math.abs(terrain.at(x, z) - y) > .12 || !G.room(x, z, h) || W.standingAt?.(x, z, .4)) return false;
      if (edge && (W.containsBuilding?.(x, z, WAY) || G.taken.some(([a, b, r]) => Math.hypot(a - x, b - z) < r + .4))) return false;
    }
    return true;
  };
  const place = (name, [x, z, ox, oz], hw, hl, h, reach = 12) => {
    for (let d = 0; d <= reach; d += .7) for (let i = 0, n = d ? 14 : 1; i < n; i++) {
      const a = i / n * Math.PI * 2 + d, F = frame(x + Math.cos(a) * d, z + Math.sin(a) * d, ox, oz);
      if (!fits(F, hw, hl, h)) continue;
      const y = terrain.at(F.x, F.z);
      placed.push({ x: F.x, z: F.z, hw, hl, c: Math.cos(F.yaw), s: Math.sin(F.yaw), name, h });
      takeGround(W, F, 0, 0, hw, hl, .4);
      stats.objects[name] = (stats.objects[name] || 0) + 1; stats.places.push([name, +F.x.toFixed(1), +F.z.toFixed(1), +F.yaw.toFixed(2)]);
      return Object.assign(F, { y });
    }
    stats.left.push(name);
    return null;
  };
  const block = (F, a, d, hw, hl, h) => { const [x, z] = F.at(a, d); W.addOBB?.(x, z, hw, hl, F.yaw, F.y - .2, h + .2); };

  // Everything is built in metres round one centre, near and far.
  const near = { solid: [], props: [], print: [], body: [], pane: [], shade: [] }, far = { solid: [], print: [], body: [] };
  const move = (g, F, a = 0, d = 0, turn = 0, lift = 0) => { const [x, z] = F.at(a, d); return g.rotateY(F.yaw + turn).translate(x - X0, F.y + lift, z - Z0); };
  const put = (kit, F, to = near, key = 'props') => { for (const g of kit.solid) to[key].push(move(g, F)); for (const g of kit.print) to.print.push(move(g, F)); };
  const shade = (F, a, d, w, l) => near.shade.push(move(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), F, a, d, 0, .036));
  const model = (build, ...rest) => { const k = new LandmarkKit(); build(k, ...rest); return k; };
  const ROAD = [-1, LEAN], EAST = [.08, 1];   // fronts: to Ashok Rajpath, and across the decks

  const P = prints();
  // the shop closes the apron on the east, the tea kiosk stands out at its road end
  let F = place('blue shop', [2921, -4771.5, ...ROAD], 2.6, 2.3, 3.5, 16);
  if (F) {
    // its front is .7 m behind the middle of the footprint's front edge
    const S = Object.assign(frame(...F.at(0, 1.05), ...ROAD), { y: F.y });
    put(model(blueShop, P), S, near, 'solid'); block(S, 0, -1.6, 2.4, 1.72, 3.4); block(S, 1.05, .55, .75, .21, .2); shade(S, 0, -1.4, 7, 5.4);
    put(model((k) => { k.box(4.6, 3.3, 3.2, 0, 0, -1.6, BLUE).box(5.1, .13, 3.44, 0, 2.93, -1.7, 0xc4c0b4).box(4.3, .05, .9, 0, 2.1, .45, 0x8c979c).face(P.regions.board, 4.4, .76, 0, 2.4, .15); }), S, far, 'solid');
  }
  F = place('tea kiosk with two water tanks', [2909, -4776.5, ...ROAD], 2.7, 1.35, 2.6);
  if (F) {
    const S = Object.assign(frame(...F.at(-1.2, .0), ...ROAD), { y: F.y }), k = model(teaKiosk);
    put(k, S); block(S, -.1, -.2, 1.25, .85, 2.4); for (const x of [-.75, .75]) block(S, x, 1.14, .62, .13, .46); for (const [x, z] of [[2.02, -.35], [3.28, -.2]]) { block(S, x, z, .52, .52, 1.45); shade(S, x, z, 1.7, 1.7); }
    shade(S, 0, 0, 3.4, 2.8);
    put(model((f) => { f.box(2.9, .1, 2.2, 0, 2.25, -.05, 0x27568f).box(2.5, 1.9, .06, 0, .4, -1, 0x2b3a4b).box(2, .8, 1, 0, 0, 0, WOOD).cyl(.57, .57, 0, 1.4, 2.02, -.35, 0xd6d9d6, 8).cyl(.57, .57, 0, 1.4, 3.28, -.2, 0x2a93a0, 8); }), S, far, 'solid');
  }
  // two ranks in the shade, noses to the road
  const fleet = new Map(), pictures = new Map(); let parked = 0;
  const veh = (name) => { if (!fleet.has(name)) { const v = bakeVehicle(name); if (v) { v.near = thin(v.body, low ? .06 : .045); v.far = thin(v.body, .11, 12, .16); } fleet.set(name, v); } return fleet.get(name); };
  const rank = (name, want, list) => {
    // no more than the ground here can bear: 41,000 triangles in standing vehicles
    const row = list.map(([n, coat]) => [n, veh(n), coat]).filter(([, v]) => v && (parked += v.near.p.length / 9) < 41000);
    if (!row.length) { stats.left.push(name + ' (no vehicle models loaded)'); return; }
    const size = row.map(([, v]) => [v.box.max.x - v.box.min.x, v.box.max.z - v.box.min.z, v.box.max.y - v.box.min.y]), gap = .55, w = size.reduce((t, s) => t + s[0], (row.length - 1) * gap), l = Math.max(...size.map((s) => s[1]));
    const T = place(name, want, w / 2 + .08, l / 2 + .25, Math.max(...size.map((s) => s[2])), 14);
    if (!T) return;
    let a = -w / 2;
    row.forEach(([n, v, coat], i) => {
      const at = a + size[i][0] / 2, back = (R() - .5) * .4, turn = (R() - .5) * .05, cx = (v.box.min.x + v.box.max.x) / 2, cz = (v.box.min.z + v.box.max.z) / 2, lift = .024 - v.box.min.y;
      const lay = (data) => move(soup(coat && data !== v.pane ? recoat(data, coat) : data).translate(-cx, 0, -cz), T, at, back, turn, lift);
      near.body.push(lay(v.near)); if (v.pane.p.length) near.pane.push(lay(v.pane));
      if (!coat) for (const [map, data] of v.printed) { if (data.p.length < 180) continue; const g = lay(data); g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2)); if (!pictures.has(map)) pictures.set(map, []); pictures.get(map).push(g); }
      far.body.push(lay(v.far));
      shade(T, at, back, size[i][0] * 1.6, size[i][1] * 1.15); block(T, at, back, size[i][0] / 2, size[i][1] / 2, size[i][2]);
      stats.objects[n] = (stats.objects[n] || 0) + 1; a += size[i][0] + gap;
    });
  };
  rank('three-wheeler rank', [2917, -4785, ...ROAD], [['Auto'], ['Erick'], ['Auto']]);
  rank('two-wheeler rank', [2916, -4793.5, ...ROAD], [['Motorbike_02'], ['Motorbike_02', 0x2b3036]]);
  rank('battery rickshaw', [2866, -4788, ...EAST], [['Erick', 0x9c2a26]]);

  [[2913, -4769, .3, 1], [2928, -4782, ...ROAD], [2912, -4799, ...EAST]].forEach(([x, z, ox, oz], i) => {
    const T = place('handcart', [x, z, ox, oz], .68, 1.49, 1.35);
    if (!T) return;
    const S = Object.assign(frame(...T.at(0, -.36), ox, oz), { y: T.y });
    put(model(handcart, i, R), S); block(S, 0, .3, .64, 1.36, 1); shade(S, 0, 0, 1.8, 2.4);
    put(model((k) => { k.box(1.25, .14, 2, 0, .66, 0, WOOD).box(1.1, .5, 1.6, 0, .1, 0, IRON); if (i < 2) k.box(.9, .24, 1.4, 0, .8, 0, i ? 0x5f9a3c : JUTE); }), S, far, 'solid');
  });
  [[2907, -4786, ...ROAD], [2907.5, -4791, ...ROAD], [2908, -4796, ...ROAD], [2873, -4788, 1, -LEAN]].forEach((want, i) => {
    const T = place('cloth on the ground', want, .92, 1.1, .5);
    if (!T) return;
    const S = Object.assign(frame(...T.at(0, .38), want[2], want[3]), { y: T.y }), h = (a, d) => { const [x, z] = S.at(a, d); return terrain.at(x, z) - T.y; };
    put(model(floorSeller, i, R, h), S); block(T, 0, .1, .85, .9, .4);
    put(model((k) => k.box(1.6, .14, 1.1, 0, .03, 0, [0x31589a, 0xb8a888, 0x7c2f3a, 0xc9c2b2][i])), S, far, 'solid');
  });
  [[2933, -4778, .5, -1, 0], [2936, -4794, -.9, .5, 0], [2858, -4788, .2, 1, 1]].forEach(([x, z, ox, oz, lying]) => {
    const T = place(lying ? 'black cow, lying' : 'black cow', [x, z, ox, oz], .5, 1.25, lying ? 1.15 : 1.75);
    if (!T) return;
    const S = Object.assign(frame(...T.at(0, -.3), ox, oz), { y: T.y + .02 }), k = model(cow, lying, lying ? 0x231d1a : 0x191717);
    put(k, S); block(S, 0, .12, .34, 1.02, lying ? .8 : 1.45); shade(S, 0, 0, 1.2, 2.3);
    put(model((f) => f.box(.56, .66, 1.5, 0, lying ? .05 : .62, -.05, 0x191717).box(.2, .24, .45, 0, lying ? .62 : 1.2, 1.2, 0x191717).box(.4, lying ? .1 : .64, 1.2, 0, 0, -.05, 0x191717)), S, far, 'solid');
  });

  // the paving, over the open ground beneath and beside the decks and a little way in under the raised footpaths
  const wide = { x0: X0 - 45, x1: X0 + 50, z0: Z0 - 26, z1: Z0 + 26 }, nx = wide.x1 - wide.x0 + 1, nz = wide.z1 - wide.z0 + 1, open = new Uint8Array(nx * nz);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = wide.x0 + i, z = wide.z0 + j, across = z - Z0 - LEAN * (x - X0), wave = Math.sin(x * .41) * 1.1 + Math.sin(z * .63 + x * .17) * .9;
    const zone = x > X0 ? x < X0 + 40 + wave && Math.abs(across - 1) < 20 + wave * .6 : Math.abs(across) < 9 && x > X0 - 41 + wave;
    if (zone && !G.shut(x, z, .3) && !G.paved(x, z, -1.6)) open[i * nz + j] = 1;
  }
  const tone = (x, z) => .86 + .14 * Math.sin(x * .37 + Math.sin(z * .23) * 2) * Math.cos(z * .31 + x * .11), depth = (i, j) => { for (let r = 1; r <= 2; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) if (!open[(i + a) * nz + j + b] || i + a < 0 || j + b < 0 || i + a >= nx || j + b >= nz) return r - 1; return 2; };
  const ap = { p: [], c: [], uv: [], idx: [], of: new Map() }, corner = (i, j) => {
    const k = i * nz + j; if (ap.of.has(k)) return ap.of.get(k);
    const x = wide.x0 + i, z = wide.z0 + j, t = tone(x, z), n = ap.of.size;
    ap.p.push(x - X0, terrain.at(x, z) + .02, z - Z0); ap.uv.push(x / PAVER, z / PAVER); ap.c.push(t, t * .985, t * .95, [0, .72, 1][depth(i, j)]); ap.of.set(k, n);
    return n;
  };
  for (let i = 0; i + 1 < nx; i++) for (let j = 0; j + 1 < nz; j++) {
    if (!open[i * nz + j] || !open[i * nz + j + 1] || !open[(i + 1) * nz + j] || !open[(i + 1) * nz + j + 1]) continue;
    const a = corner(i, j), b = corner(i, j + 1), c = corner(i + 1, j + 1), d = corner(i + 1, j); ap.idx.push(a, b, c, a, c, d);
    if (!(i % 4) && !(j % 4)) takeGround(W, frame(wide.x0 + i + 2, wide.z0 + j + 2, 0, 1), 0, 0, 2, 2, 0);
  }
  let paving = null;
  if (ap.idx.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(ap.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(ap.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(ap.c, 4)); g.setIndex(ap.idx); g.computeVertexNormals();
    paving = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: pavingMap(), vertexColors: true, roughness: .93, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    paving.renderOrder = 1; paving.receiveShadow = true;
  }
  stats.paving = ap.idx.length / 6;   // square metres

  // ---- one mesh for each material; past `swap` metres the plain shapes, past 470 nothing
  const M = {
    solid: solid || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .84 }), props: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 }), print: P.material,
    body: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .05, side: THREE.DoubleSide, shadowSide: THREE.BackSide }), pane: new THREE.MeshStandardMaterial({ color: 0x1a2124, roughness: .08, transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), shade: contactMaterial(),
  };
  let sheet = 0;
  for (const [map, list] of pictures) { const key = 'picture' + sheet++; near[key] = list; M[key] = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .55, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }); }
  stats.pictures = [...pictures.values()].map((l) => l.reduce((t, g) => t + g.attributes.position.count / 3, 0));
  const level = (lists, name, cast) => {
    const group = new THREE.Group();
    for (const key in lists) {
      if (!lists[key].length) continue;
      const flat = lists[key].map((g) => { const n = g.index ? g.toNonIndexed() : g; if (key === 'pane') n.deleteAttribute('color'); return n; }), g = merge(flat); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, M[key]); m.castShadow = cast && !['print', 'pane', 'shade'].includes(key) && !key.startsWith('picture'); m.receiveShadow = key !== 'shade';
      if (key === 'shade') { m.renderOrder = 5; m.userData.noReflect = true; }
      m.name = name + ' ' + key; group.add(m);
      for (const p of new Set([...lists[key], ...flat])) p.dispose();
    }
    if (paving) { const m = paving.clone(); m.name = name + ' paving'; group.add(m); }
    return group;
  };
  const lod = new THREE.LOD(); lod.name = 'Digha, Atal Path crossing';
  lod.addLevel(level(near, lod.name, true), 0); lod.addLevel(level(far, lod.name + ' (far)', false), low ? 80 : 130, .06); lod.addLevel(new THREE.Group(), 470, .04);
  lod.position.set(X0, 0, Z0); scene.add(lod);
  const sum = (o) => { let t = 0, d = 0; o.traverse((m) => { if (m.isMesh) { d++; t += (m.geometry.index || m.geometry.attributes.position).count / 3; } }); return { triangles: t, draws: d }; };
  stats.near = sum(lod.levels[0].object); stats.far = sum(lod.levels[1].object);
  return stats;
}
