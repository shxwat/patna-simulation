// Three landmarks the survey left as plain blocks, or left out: the clock tower of the Old Secretariat (1917), the
// Patna Museum on Buddha Marg, and Takht Sri Harmandir Ji in Patna City.
//  Secretariat: OSM footprint 113 m long; tower 184 ft (56 m) to the lightning conductor (en.wikipedia.org/wiki/Patna_Secretariat).
//  Museum: 25.6125 N 85.1331 E, two storeys, a chhatri over the centre, domes over the four corners, jharokha windows
//          (en.wikipedia.org/wiki/Patna_Museum); cream walls, dark red domes and window hoods, a square tower of red brick
//          and a cannon on a round white base (Commons photograph, 2013); its length is an estimate.
//  Harmandir: the mapped footprint beside the shrine's OSM point; white marble with ribbed domes; heights are estimates.
import * as THREE from 'three';
import { box, cyl, merge, paint } from '../core/geo.js';
import { citySights } from './city-sights.js';
import { frame, takeGround } from './kurji-kit.js';
import { policeStations } from './police-stations.js';

const HERITAGE = {
  tower: { x: -2364, z: -2309, yaw: Math.PI / 2 - .1 },
  museum: { x: -824, z: -702, yaw: -.232 },
  harmandir: { x: -2668, z: 9028, yaw: Math.atan2(-64.2, -20.7) + Math.PI / 2 },
};
const DARK = 0x2a2622, GOLD = 0xd9a531, WHITE = 0xf3f1ea;

function dome(r, h, y, { drum = 0, ribs = 0, bulge = .1, seg = 24 } = {}) {
  const line = [];
  if (drum) line.push(new THREE.Vector2(r * .92, -drum), new THREE.Vector2(r * .92, 0));
  for (let i = 0; i <= 14; i++) {
    const t = i / 14, a = t * Math.PI / 2;
    line.push(new THREE.Vector2(Math.max(.001, r * (Math.cos(a) ** .82 + bulge * Math.sin(t * Math.PI) * (1 - t))), h * (Math.sin(a) * .86 + .14 * t ** 3)));
  }
  const g = new THREE.LatheGeometry(line, ribs ? ribs * 3 : seg);
  if (ribs) {   // melon ribs
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), y0 = p.getY(i), k = y0 > 0 ? 1 - .07 * Math.abs(Math.sin(Math.atan2(z, x) * ribs / 2)) : 1; p.setX(i, x * k); p.setZ(i, z * k); }
    g.computeVertexNormals();
  }
  return g.translate(0, y, 0);
}

function kit() {
  const parts = [], add = (g, c) => { parts.push(paint(g, c)); };
  // Everything is described on the front face (local +z) and turned by quarter turns about the centre.
  const face = (g, quarter, c) => add(quarter ? g.rotateY(quarter * Math.PI / 2) : g, c);
  const arch = (x, y, z, w, h, q, trim, depth = .16) => {
    face(box(w + .5, h + w / 2 + .3, depth, x, y + (h + w / 2) / 2, z), q, trim);
    face(box(w, h, .06, x, y + h / 2, z + depth / 2 + .02), q, DARK);
    face(cyl(w / 2, w / 2, .06, 14, 0, 0, 0, 'z').translate(x, y + h, z + depth / 2 + .02), q, DARK);
  };
  const chhatri = (x, z, y, r, stone, cap, ribs = 0) => {
    add(cyl(r * 1.25, r * 1.25, .25, 8, x, y + .12, z), stone);
    for (let k = 0; k < 8; k++) { const a = (k + .5) / 8 * Math.PI * 2; add(cyl(r * .1, r * .1, r * 1.5, 6, x + Math.cos(a) * r, y + .25 + r * .75, z + Math.sin(a) * r), stone); }
    add(cyl(r * 1.5, r * 1.28, r * .22, 16, x, y + .25 + r * 1.6, z), stone);
    add(dome(r * 1.02, r * 1.1, y + .25 + r * 1.95, { drum: r * .26, ribs, seg: 18 }).translate(x, 0, z), cap);
    add(cyl(.02, r * .1, r * .75, 6, x, y + .25 + r * 3.35, z), GOLD);
  };
  return { parts, add, face, arch, chhatri };
}

function clockTower() {
  const k = kit(), { add, face, arch } = k, CREAM = 0xe4d6b4, TRIM = 0xf2e8cf, S = 4.6;
  add(box(S * 2 + 1.2, 15, S * 2 + 1.2, 0, 7.5, 0), CREAM);
  add(box(S * 2, 24, S * 2, 0, 26, 0), CREAM);
  for (const [y, o, h] of [[15, 1.1, .7], [22.6, .55, .5], [30, .9, .8], [38, 1.2, .9]]) add(box(S * 2 + o, h, S * 2 + o, 0, y, 0), TRIM);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(box(1.5, 22, 1.5, sx * (S - .5), 26.6, sz * (S - .5)), TRIM);
  for (let q = 0; q < 4; q++) {
    arch(0, 1.2, S + .62, 3, 4.6, q, TRIM, .3); arch(0, 9.4, S + .62, 1.7, 2.8, q, TRIM);
    for (const x of [-1.6, 1.6]) { arch(x, 16.6, S, 1.1, 3.6, q, TRIM); arch(x, 24, S, 1.1, 3.6, q, TRIM); }
    // the clock: 1924 dial on every side
    face(cyl(2.35, 2.35, .22, 32, 0, 0, 0, 'z').translate(0, 34, S + .1), q, TRIM);
    face(cyl(2, 2, .1, 32, 0, 0, 0, 'z').translate(0, 34, S + .24), q, 0xfaf8ef);
    for (let n = 0; n < 12; n++) { const a = n / 12 * Math.PI * 2; face(box(.1, .34, .04, Math.sin(a) * 1.68, 34 + Math.cos(a) * 1.68, S + .31), q, DARK); }
    face(box(.14, 1.1, .04).translate(0, .5, 0).rotateZ(1.05).translate(0, 34, S + .33), q, DARK);
    face(box(.09, 1.6, .04).translate(0, .75, 0).rotateZ(-.95).translate(0, 34, S + .35), q, DARK);
    for (const x of [-1.9, 0, 1.9]) arch(x, 39.3, 3.55, 1.1, 2.6, q, TRIM);
  }
  add(box(7.1, 5.6, 7.1, 0, 41.2, 0), CREAM); add(box(8.1, .6, 8.1, 0, 44.2, 0), TRIM);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { add(cyl(.5, .6, 2, 8, sx * 4.2, 39.4, sz * 4.2), TRIM); add(dome(.62, .9, 40.4).translate(sx * 4.2, 0, sz * 4.2), CREAM); add(cyl(.3, .4, 1.4, 8, sx * 3.5, 45.2, sz * 3.5), TRIM); }
  add(cyl(2.8, 3, 2.4, 8, 0, 45.7, 0), CREAM); add(dome(2.9, 4.2, 47, { seg: 24 }), TRIM); add(cyl(.05, .3, 5, 8, 0, 53.5, 0), 0x6d675c);
  // the carriage porch the tower stands behind
  add(box(15, 6, 6, 0, 3, S + 3.4), CREAM); add(box(16, .6, 7, 0, 6.2, S + 3.4), TRIM);
  for (const x of [-5, 0, 5]) arch(x, .2, S + 6.4, 3, 3, 0, TRIM, .2);
  return k.parts;
}

function museum() {
  const k = kit(), { add, face, arch, chhatri } = k, BUFF = 0xe6cda6, TRIM = 0xf1e4c8, RED = 0x8a3328, DOME = 0x7a211d, BRICK = 0x9a4a38;
  const block = (w, h, d, x, z) => { add(box(w, h, d, x, h / 2, z), BUFF); add(box(w + .5, .8, d + .5, x, .4, z), RED); for (const y of [5.4, h]) add(box(w + .9, .35, d + .9, x, y, z), TRIM); add(box(w + .2, .9, d + .2, x, h + .6, z), BUFF); };
  block(74, 10.6, 17, 0, 0);
  for (const s of [-1, 1]) block(12, 11.6, 22, s * 33, 0);
  block(19, 13.2, 23, 0, 0);
  for (const q of [0, 2]) {
    for (const s of [-1, 1]) for (let n = 0; n < 5; n++) for (const y of [1.3, 6.3]) arch(s * (11.8 + n * 3.6), y, 8.55, 1.7, 2.3, q, y < 3 ? TRIM : RED);
    for (const s of [-1, 1]) for (const x of [-3, 0, 3]) for (const y of [1.3, 6.6]) arch(s * 33 + x, y, 11.05, 1.5, 2.4, q, TRIM);
    for (const x of [-6.2, 0, 6.2]) { arch(x, .8, 11.55, 3, 2.7, q, TRIM, .3); arch(x, 7, 11.55, 2.2, 2.9, q, RED); }
    for (const s of [-1, 1]) {   // jharokhas
      for (const x of [s * 33]) { face(box(3.4, .4, 1.4, x, 6.1, 11.6), q, RED); face(box(3.6, .25, 1.6, x, 9.9, 11.6), q, RED); }
      face(box(.7, 13.2, .7, s * 9.4, 6.6, 11.5), q, RED);
    }
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) chhatri(sx * 36.4, sz * 8.4, 12.6, 1.9, DOME, DOME);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) chhatri(sx * 7.6, sz * 9.4, 14.2, 1.3, DOME, DOME);
  add(box(7.6, 9.4, 7.6, 0, 18.6, 0), BRICK); for (const y of [16.6, 20.2, 23.3]) add(box(8.3, .4, 8.3, 0, y, 0), DOME);
  for (let q = 0; q < 4; q++) for (const x of [-1.9, 1.9]) arch(x, 17, 3.8, 1.5, 1.7, q, TRIM);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { add(cyl(.42, .5, 1.5, 8, sx * 3.6, 24.2, sz * 3.6), BRICK); add(dome(.55, .8, 25).translate(sx * 3.6, 0, sz * 3.6), DOME); }
  chhatri(0, 0, 23.4, 2.3, BRICK, DOME);
  // the cannon on its round base in the garden
  add(cyl(3.4, 3.5, .7, 28, -13, .35, 27), 0xe9e6dd); add(cyl(.16, .26, 3.4, 10, 0, 0, 0, 'x').rotateZ(.2).translate(-13, 2.05, 27), 0x3c3f3a);
  for (const s of [-1, 1]) { add(new THREE.TorusGeometry(.85, .07, 5, 18).translate(-13, 1.6, 27 + s * .55), 0x5b4a3a); for (let n = 0; n < 5; n++) add(box(.06, 1.7, .05).rotateZ(n * Math.PI / 5).translate(-13, 1.6, 27 + s * .55), 0x5b4a3a); }
  add(box(2, .18, .3).rotateZ(.45).translate(-12, 1.15, 27), 0x5b4a3a);
  add(box(12, 4.8, 5, 0, 2.4, 14), BUFF); add(box(13, .4, 6, 0, 5, 14), RED);
  for (const x of [-3.8, 0, 3.8]) arch(x, .2, 16.5, 2.6, 2.6, 0, TRIM, .2);
  for (let n = 0; n < 4; n++) add(box(14 + n * .7, .17, 1.2 + n * .7, 0, .6 - n * .17, 17 + n * .35), TRIM);
  return k.parts;
}

function harmandir() {
  const k = kit(), { add, face, arch, chhatri } = k, SHADE = 0xe2dfd4;
  const w = 38, d = 24, floors = 4, fh = 4.1, h = floors * fh + .8;
  add(box(w + 3, .8, d + 3, 0, .4, 0), 0xd9d2c4); add(box(w, h, d, 0, h / 2, 0), WHITE);
  for (const s of [-1, 1]) { add(box(6, h + 1.2, d + 2.4, s * 16, (h + 1.2) / 2, 0), WHITE); }
  add(box(11, h + 2.4, d + 3.4, 0, h / 2 + 1.2, 0), WHITE);
  for (let f = 1; f <= floors; f++) add(box(w + .9, .3, d + .9, 0, .8 + f * fh, 0), SHADE);
  for (const q of [0, 2]) {
    const wings = [[-16, d / 2 + 1.2], [16, d / 2 + 1.2]];
    for (let f = 0; f < floors; f++) {
      const y = 1.4 + f * fh;
      for (const s of [-1, 1]) for (const x of [7.4, 10.6]) arch(s * x, y, d / 2, 1.7, 1.9, q, SHADE);
      for (const [x, z] of wings) { arch(x, y, z, 2.3, 1.8, q, SHADE); face(box(3.6, .22, 1.3, x, y - .15, z + .6), q, WHITE); face(box(3.9, .18, 1.5, x, y + 3.1, z + .6), q, SHADE); }
      for (const x of f ? [-3.4, 0, 3.4] : []) arch(x, y, d / 2 + 1.7, 1.8, 1.9, q, SHADE);
    }
    arch(0, .8, d / 2 + 1.7, 4.6, 2.6, q, GOLD, .3);
    face(box(9, .9, .12, 0, 5.4, d / 2 + 1.8), q, 0x1e4c9a);
  }
  for (const q of [1, 3]) for (let f = 0; f < floors; f++) for (const x of [-7.5, -2.5, 2.5, 7.5]) arch(x, 1.4 + f * fh, 19, 1.7, 1.9, q, SHADE);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) chhatri(sx * 16, sz * 10.4, h + 1.2, 1.9, WHITE, WHITE, 16);
  for (const x of [-3.9, 3.9]) for (const s of [-1, 1]) chhatri(x, s * 12, h + 2.4, 1.1, WHITE, GOLD, 12);
  add(cyl(5.6, 5.9, 3.4, 16, 0, h + 4, 0), WHITE); add(cyl(6.2, 5.7, .4, 24, 0, h + 5.9, 0), SHADE);
  add(dome(5.2, 6.6, h + 6.6, { drum: .6, ribs: 24, bulge: .28 }), WHITE); add(cyl(.9, 1.5, .5, 12, 0, h + 13.2, 0), GOLD); add(dome(.75, 1.1, h + 13.4), GOLD); add(cyl(.03, .16, 2, 8, 0, h + 15.4, 0), GOLD);
  // the Nishan Sahib, its mast wrapped in saffron cloth
  add(cyl(.17, .24, 27, 10, 13, 13.5, 21), 0xe98a1c); add(cyl(1.6, 1.8, .8, 12, 13, .4, 21), WHITE); add(dome(.3, .5, 27).translate(13, 0, 21), GOLD);
  const flag = new THREE.BufferGeometry(); flag.setAttribute('position', new THREE.Float32BufferAttribute([13.2, 26.6, 21, 13.2, 23.6, 21, 17.4, 24.6, 21.5, 13.2, 23.6, 21, 13.2, 26.6, 21, 17.4, 24.6, 21.5], 3));
  flag.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); flag.computeVertexNormals(); add(flag, 0xf08a1a);
  return k.parts;
}

// The spire of the Karuna Stupa: a thick shaft of stacked rings on a flared foot (photograph of May 2025). The model file has
// a thin mast with loose discs, which this encloses; it ends at the same published 61 m.
function stupaSpire(scene, terrain, material) {
  const x = -1482, z = -401, STONE = 0x86807a, EDGE = 0x9b958d, parts = [], add = (g, c) => parts.push(paint(g, c)), turn = Math.PI / 8;
  add(new THREE.CylinderGeometry(4.35, 6.1, 4.2, 4).rotateY(Math.PI / 4).translate(0, 44.6, 0), STONE); add(box(6.9, .5, 6.9, 0, 46.9, 0), EDGE);
  for (let k = 0; k < 8; k++) {
    const r = 3.02 - k * .12, y = 47 + k * 1.5;
    add(new THREE.CylinderGeometry(r - .14, r, 1.2, 8).rotateY(turn).translate(0, y + .6, 0), STONE); add(new THREE.CylinderGeometry(r + .2, r + .06, .34, 8).rotateY(turn).translate(0, y + 1.33, 0), EDGE);
  }
  add(new THREE.CylinderGeometry(.5, 1.95, 2.3, 8).rotateY(turn).translate(0, 60.1, 0), STONE);
  const m = new THREE.Mesh(merge(parts), material); for (const p of parts) p.dispose();
  m.name = 'Karuna Stupa spire'; m.position.set(x, terrain.at(x, z), z); m.castShadow = m.receiveShadow = true; scene.add(m);
}

// Kurji's list of bare ground is closed before these places are built, so theirs is asked for beside it: no tree of the
// survey and no grass on the given [x, z, radius] spots.
function keepBare(W, spots) {
  const cells = new Map(), key = (x, z) => Math.floor(x / 8) * 100003 + Math.floor(z / 8), before = W.kucchaAt;
  for (const p of spots) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = key(p[0] + a * 8, p[1] + b * 8); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); }
  W.kucchaAt = (x, z, margin = 0) => !!cells.get(key(x, z))?.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < (r + Math.min(3, margin)) ** 2) || !!before?.(x, z, margin);
}

export function heritage(scene, W, terrain, material) {
  const taken = (W.kurjiGround ||= []).length;
  stupaSpire(scene, terrain, material); citySights(scene, W, terrain); policeStations(scene, W, terrain);
  const solid = { tower: [[0, 0, 5.2, 5.2], [0, 8, 7.5, 3]], museum: [[0, 0, 37, 8.5], [-33, 0, 6, 11], [33, 0, 6, 11], [0, 2, 9.6, 14.5]], harmandir: [[0, 0, 19.5, 13.4], [13, 21, .9, .9]] };
  // no tree of the survey inside the museum or through the cannon's base
  const F = frame(HERITAGE.museum.x, HERITAGE.museum.z, Math.sin(HERITAGE.museum.yaw), Math.cos(HERITAGE.museum.yaw));
  takeGround(W, F, 0, 0, 39, 11, 1); takeGround(W, F, 0, 14.5, 7, 4, .5); takeGround(W, F, -13, 27, 3.6, 3.6, 1.5);
  keepBare(W, W.kurjiGround.slice(taken));
  const names = { tower: 'Patna Secretariat clock tower', museum: 'Patna Museum', harmandir: 'Takht Sri Harmandir Ji Patna Sahib' };
  for (const [id, build] of [['tower', clockTower], ['museum', museum], ['harmandir', harmandir]]) {
    const { x, z, yaw } = HERITAGE[id], parts = build(), g = merge(parts), y = terrain.at(x, z) - .05;
    for (const p of parts) p.dispose();
    const m = new THREE.Mesh(g, material), c = Math.cos(yaw), s = Math.sin(yaw);
    m.position.set(x, y, z); m.rotation.y = yaw; m.name = names[id]; m.castShadow = m.receiveShadow = true;
    m.updateMatrixWorld(true); scene.add(m);
    for (const [u, v, hw, hl] of solid[id]) W.addOBB(x + u * c + v * s, z - u * s + v * c, hw, hl, yaw, y - .5, 14);
  }
}
