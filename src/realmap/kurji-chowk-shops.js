// The shops of the Patliputra road at Kurji Chowk (kurji-chowk.js): six fronts and a plain house, no two alike.
// Each glass front is a room one can look into: back wall, side walls, ceiling with its tubes, counters, dummies, a pane.
//
// verified (stills of September 2024 and July 2023): black, magenta and blue fronts side by side, glass on two floors, a
//   curtain of small lights, outside stairs with steel rails, plain shops and dark houses between them, dresses on dummies.
// guessed: the order of the fronts, their widths, every word on a board.
import * as THREE from 'three';
import { ChowkKit, storeys, tone, wall } from './kurji-chowk-blocks.js';
import { acUnit, cables, dish, meters, posters, washing, weather } from './kurji-chowk-wear.js';

const DEEP = 3, STEEL = 0x9ba1a3, DRESS = [0xb8406e, 0x3f86a0, 0xd0a048, 0x7a55a0, 0xb03c38, 0x4f8c6c, 0xd8c8a8, 0x46506e, 0xc87848];
const pick = (n) => { const v = Math.sin(n * 12.9898 + 7.7) * 43758.5453; return v - Math.floor(v); };

// a dress or shirt as a turned body, flat from front to back, with sleeves; y is the height of the shoulder
function garment(k, R, x, y, z, kind, color, glow, turn = 0) {
  const line = kind === 'shirt' ? [[.165, -.62], [.155, -.4], [.17, -.18], [.165, -.07], [.09, 0], [.05, .02]] : kind === 'sari' ? [[.235, -1.36], [.2, -1], [.175, -.55], [.12, -.38], [.155, -.17], [.14, -.05], [.08, 0], [.045, .02]] : [[.25, -1.02], [.2, -.72], [.172, -.52], [.122, -.35], [.155, -.16], [.14, -.05], [.08, 0], [.045, .02]];
  const put = (g, c, b = glow) => k.glow(g.rotateY(turn).translate(x, y, z), c, b, R);
  const body = new THREE.LatheGeometry(line.map(([r, h]) => new THREE.Vector2(r, h)), 12), p = body.attributes.position;
  for (let i = 0; i < p.count; i++) { const h = p.getY(i), a = Math.atan2(p.getX(i), p.getZ(i)), f = kind === 'shirt' ? 0 : Math.max(0, -.45 - h) * .07 * Math.sin(a * 6); p.setXYZ(i, p.getX(i) * (1 + f), h, p.getZ(i) * (.66 + f)); }
  body.computeVertexNormals(); put(body, color);
  for (const e of [-1, 1]) put(new THREE.CylinderGeometry(.042, .058, .34, 7).translate(0, -.17, 0).rotateZ(e * .3).translate(e * .135, -.035, 0), color);
  if (kind === 'sari') put(new THREE.BoxGeometry(.15, .78, .02).rotateZ(-.42).rotateX(.06).translate(-.01, -.3, .125), 0xc2a052);   // the loose end over the shoulder
  if (kind === 'kurti') put(new THREE.BoxGeometry(.045, .34, .012).rotateX(-.1).translate(0, -.19, .108), 0xcbb27a);
}
// a shop dummy: garment, legs, arms, neck and an egg of a head on a round foot
function dummy(k, R, x, y, z, kind, color, glow, turn = 0) {
  const skin = pick(x * 3 + color) < .5 ? 0xc9bfae : 0x35322f, put = (g, c = skin) => k.glow(g.rotateY(turn).translate(x, y, z), c, glow, R), top = 1.42;
  garment(k, R, x, y + top, z, kind, color, glow, turn);
  put(new THREE.SphereGeometry(1, 9, 8).scale(.075, .108, .09).translate(0, 1.6, .012)); put(new THREE.CylinderGeometry(.036, .046, .12, 7).translate(0, 1.47, 0));
  put(new THREE.CylinderGeometry(.17, .18, .025, 14).translate(0, .012, 0), 0x8f9495);
  for (const e of [-1, 1]) {
    const bend = e > 0 ? -.55 : .08;
    put(new THREE.CylinderGeometry(.027, .034, .27, 6).translate(0, -.135, 0).rotateX(bend).translate(e * .232, 1.075, 0));
    if (kind !== 'sari') put(new THREE.CylinderGeometry(kind === 'shirt' ? .085 : .05, .045, kind === 'shirt' ? .84 : .5, 7).translate(e * .08, kind === 'shirt' ? .45 : .27, 0), kind === 'shirt' ? 0x2c3038 : 0xb7aa92);
  }
}

// ---- a lit room, w by h, its floor at y, open to the street at z = 0
function room(k, R, x, w, y, h, { deep = DEEP - .15, rack = 'rackCloth', glow = .3, on = true, floor = 0xb7b1a2, ceiling = 0xc4c4ba, tubes = 2, cool = false, glass = 4, frame = 0x24272a, transom = .74 } = {}) {
  const g = (on ? glow : glow * .07) * 2.6, tintOf = (b) => (cool ? [b * .9, b * .98, b * 1.08] : [b * 1.06, b, b * .86]);
  // bright near the tubes, dim at the floor and in the corners
  k.face(R[rack], w, h, x, y, -deep, { light: (u, v) => tintOf(g * (.34 + .72 * (v - y) / h)) });
  for (const e of [-1, 1]) { k.face(R[rack], deep, h, x + e * w / 2, y, -deep / 2, { ry: -e * Math.PI / 2, light: (u, v, q) => tintOf(g * (.26 + .5 * (v - y) / h) * (q > -.1 ? .75 : 1)) }); }
  k.lump(w, .05, deep, x, y, -deep / 2, floor, g * .8, R);
  const top = new THREE.PlaneGeometry(w, deep).rotateX(Math.PI / 2).translate(x, y + h - .02, -deep / 2); { const [u0, v0, u1, v1] = R.blank, uv = top.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, (u0 + u1) / 2, (v0 + v1) / 2); }
  k.print.push(tone(top, new THREE.Color(ceiling).multiplyScalar(g * 1.15).toArray()));
  k.lump(w, .16, .12, x, y + h - .18, -deep * .55, ceiling, g * .8, R);   // the beam across
  for (let i = 0; i < tubes; i++) { const u = x + ((i + .5) / tubes - .5) * w; k.lump(1.15, .035, .05, u, y + h - .13, -deep * .3, 0xffffff, on ? 2 : .02, R).lump(1.2, .05, .09, u, y + h - .09, -deep * .3, 0xd8d8d2, g, R).lump(1.15, .035, .05, u, y + h - .13, -deep * .8, 0xffffff, on ? 1.5 : .03, R); }
  if (!glass) return;
  k.glass.push(new THREE.PlaneGeometry(w, h).translate(x, y + h / 2, .015));
  for (let i = 0; i <= glass; i++) k.box(.065, h, .13, x + (i / glass - .5) * (w - .065), y, .03, frame);
  k.box(w, .09, .15, x, y, .03, frame).box(w, .07, .13, x, y + h * transom, .03, frame).box(w, .1, .15, x, y + h - .1, .03, frame);
}
// racks and counters standing in a room
const counter = (k, R, x, w, y, z, glow, top = 0x9fa8aa, face = 0x57483c) => k.lump(w, .82, .5, x, y, z, face, glow, R).lump(w + .06, .05, .56, x, y + .82, z, top, glow * 1.3, R);
function rail(k, R, x, y, z, w, glow, seed) { k.lump(w, .03, .03, x, y + 1.42, z, 0xa5a8a6, glow, R); for (const e of [-1, 1]) k.lump(.03, 1.42, .03, x + e * w / 2, y, z, 0xa5a8a6, glow, R); for (let u = -w / 2 + .1, i = 0; u < w / 2 - .06; u += .075, i++) k.lump(.05, .62 + pick(seed + i) * .3, .4, x + u, y + .48 - pick(seed + i) * .3, z, DRESS[Math.floor(pick(seed * 3 + i) * 9)], glow * .8, R); }
// a rolling shutter, `open` of its height drawn up; its box, its guides and the hasp
function shutter(k, R, x, w, y, h, open, z = 0) {
  const low = y + h * open; k.sign(R.shutter, w, h * (1 - open), x, low, z - .09).box(w, .06, .05, x, low - .04, z - .08, 0x4b5356).box(w + .12, .3, .32, x, y + h - .06, z - .02, 0x68757a);
  for (const e of [-1, 1]) k.box(.07, h, .1, x + e * (w / 2 + .01), y, z - .05, 0x59646a); if (!open) for (const e of [-1, 1]) k.box(.12, .07, .05, x + e * w * .36, y + .12, z - .05, 0x2f3436);
}
function stairs(k, x0, x1, y0, y1, z, wide = .92) {   // steel steps along the wall, from (x0, y0) up to (x1, y1), and the rail
  const n = Math.round((y1 - y0) / .19), dir = Math.sign(x1 - x0);
  for (let i = 0; i < n; i++) k.box(Math.abs(x1 - x0) / n + .05, .05, wide, x0 + (x1 - x0) * (i + .5) / n, y0 + (y1 - y0) * (i + 1) / n - .05, z, 0x80868a);
  for (const e of [-1, 1]) k.bar([x0, y0 + .03, z + e * wide / 2], [x1, y1 - .04, z + e * wide / 2], .055, 0x34383b, 4);
  for (const h of [.5, .95]) k.bar([x0, y0 + h, z + wide / 2], [x1, y1 + h, z + wide / 2], .02, STEEL);
  for (let i = 0; i <= 5; i++) { const t = i / 5; k.bar([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, z + wide / 2], [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t + .95, z + wide / 2], .018, STEEL); }
  const a = x1 + dir * .7; k.box(1.4, .1, wide + .1, a, y1 - .1, z, 0x80868a); for (const h of [.5, .95]) k.bar([x1, y1 + h, z + wide / 2], [x1 + dir * 1.4, y1 + h, z + wide / 2], .02, STEEL); k.bar([x1 + dir * 1.4, y1, z + wide / 2], [x1 + dir * 1.4, y1 + .95, z + wide / 2], .018, STEEL).bar([x1 + dir * 1.3, 0, z + wide / 2 - .06], [x1 + dir * 1.3, y1, z + wide / 2 - .06], .045, 0x34383b);
}
const handrail = (k, u) => k.bar([u, .3, .25], [u, 1.2, .25], .02, STEEL).bar([u, 0, 1.36], [u, .9, 1.36], .02, STEEL).bar([u, 1.2, .25], [u, .9, 1.36], .02, STEEL);
const board = (k, R, cell, x, y, w, h, z, back, light = .75) => k.box(w + .1, h + .1, .14, x, y - .05, z - .08, back).face(R[cell], w, h, x, y, z, { light });
const water = (k, x, z, y) => k.cyl(.55, .55, y, y + 1.1, x, z, 0x26292a, 12).cyl(.55, .18, y + 1.1, y + 1.32, x, z, 0x26292a, 12);

// Every front: ground floor at .3 over a plinth, w wide, its own height; the solid part of the storeys above.
const mass = (k, w, y0, y1, color) => k.box(w, y1 - y0, DEEP, 0, y0, -DEEP / 2, color);
const FRONTS = {
  // the big cloth store: black boards, glass on three floors behind a curtain of small lights, an outside stair
  cloth(k, R, w) {
    const H = 11.7, half = w / 2;
    room(k, R, 1.04, w - 2.6, .3, 2.75, { tubes: 4, glass: 5, floor: 0xa9a392 });
    k.box(2.2, 3, DEEP, -half + 1.1, .1, -DEEP / 2, 0x1b1c20); shutter(k, R, -half + 1.15, 1.7, .3, 2.2, 0, .12);
    for (let i = 0; i < 5; i++) { if (i === 2) continue; dummy(k, R, -half + 3.1 + i * (w - 4) / 5, .4, -.7 - .25 * (i % 2), ['sari', 'kurti', 'sari', 'kurti', 'shirt'][i], DRESS[(i * 4) % 9], .3, (i - 2) * -.18); }
    rail(k, R, 2.6, .35, -1.9, 2.2, .24, 5); rail(k, R, -1.6, .35, -2, 1.8, .24, 9); counter(k, R, .4, 1.5, .35, -2.1, .24);
    k.box(w, 1.05, DEEP, 0, 3.05, -DEEP / 2, 0x17181c); board(k, R, 'sVastra', .9, 3.14, 6, .84, .16, 0x101114);
    room(k, R, 0, w - .58, 4.1, 2.7, { tubes: 4, glass: 6, glow: .34, transom: .8 }); for (let i = 0; i < 7; i++) if (i !== 3) dummy(k, R, (i - 3) * (w - 1.4) / 7, 4.2, -.62, ['kurti', 'sari', 'shirt'][i % 3], DRESS[(i * 5 + 2) % 9], .32, .2 * Math.sin(i * 3)); rail(k, R, 0, 4.15, -2, 5, .24, 31);
    k.box(w, .7, DEEP, 0, 6.8, -DEEP / 2, 0x17181c);
    room(k, R, -half * .45, w * .46, 7.5, 2.2, { rack: 'rackBox', tubes: 2, glass: 3, glow: .2 }); room(k, R, half * .53, w * .4, 7.5, 2.2, { rack: 'rackCloth', on: false, glass: 3 });
    for (const [x, a] of [[-half + .15, .3], [.38, .5], [half - .15, .3]]) k.box(a, 2.2, DEEP, x, 7.5, -DEEP / 2, 0x17181c);
    k.box(w, H - 9.7, DEEP, 0, 9.7, -DEEP / 2, 0x1c1d21); for (let i = 1; i < 6; i++) k.box(.03, 1.8, .02, -half + i * w / 6, 9.75, .01, 0x3a3c42);
    for (const e of [-1, 1]) k.box(.25, H - .1, DEEP, e * (half - .125), .1, -DEEP / 2 + .06, 0x17181c);
    for (let x = -half + .1; x < half - .2; x += 2.6) { const a = Math.min(2.6, half - .1 - x); k.face([R.fairy[0], R.fairy[1], R.fairy[0] + (R.fairy[2] - R.fairy[0]) * a / 2.6, R.fairy[3]], a, 2.6, x + a / 2, 6.95, .2, { light: 1.5 }).face([R.fairy[0], R.fairy[1], R.fairy[0] + (R.fairy[2] - R.fairy[0]) * a / 2.6, R.fairy[3]], a, 1.9, x + a / 2, 9.6, .2, { light: 1.5 }); }
    stairs(k, -half + 4.3, -half + 1.75, .35, 4.1, .62); handrail(k, half - .5); handrail(k, half - 3.4);
    weather(k, R, w, 9.7, H, .03, 4, { runs: 1.8, foot: .4 }); acUnit(k, R, half - 1.1, 10, .02); acUnit(k, R, half - 2.3, 10.1, .02);
    return H;
  },
  // two rolling shutters under a painted board, two floors of flats above
  pots(k, R, w) {
    const H = 9.5, P = 0xa89a78, b = w / 2 - .54;
    room(k, R, -w / 4, b, .3, 2.45, { deep: 2, rack: 'rackPots', glow: .17, tubes: 1, glass: 0, ceiling: 0x8b8676, floor: 0x7d776a }); shutter(k, R, -w / 4, b - .12, .3, 2.45, .86, .05); shutter(k, R, w / 4, b - .12, .3, 2.45, 0, .05);
    k.box(w, 3, 1, 0, .1, -DEEP + .4, P); for (const x of [-w / 2 + .12, 0, w / 2 - .12]) k.box(.26, 3, DEEP, x, .1, -DEEP / 2 + .05, P);
    for (const [x, z, r, c, n] of [[-1.05, .72, .19, 0x3f6f97, 6], [-1.6, .66, .21, 0x9a3c34, 5], [-2.75, .7, .23, 0xa7adb0, 4], [-2.2, .95, .16, 0x5a8a56, 4]]) for (let i = 0; i < n; i++) k.cyl(r * .78, r, .33 + i * .075, .33 + i * .075 + .2, x, z, c, 11);
    for (let i = 0; i < 8; i++) { const x = -w / 2 + .5 + i * .36, r = .09 + pick(i) * .07; k.add(new THREE.SphereGeometry(r, 8, 5, 0, 6.3, 1.2, 2).translate(x, 2.42 - pick(i + 4) * .35, .06), [0xb7bcbd, 0xb08a4a, 0x9da3a5][i % 3]); }
    k.box(w, .62, DEEP, 0, 2.75, -DEEP / 2, P); board(k, R, 'sPots', 0, 2.8, 4.7, .66, .2, 0x6d6656, .3);
    { const g = new THREE.BoxGeometry(w - .2, .03, 1.3).rotateX(.3).translate(0, 2.62, .72); k.add(g, 0x77756b); for (const e of [-1, 1]) k.bar([e * (w / 2 - .3), 2.1, .05], [e * (w / 2 - .3), 2.44, 1.3], .016, 0x5a5955); }
    mass(k, w, 3.37, H, P); k.mount(storeys(R, w, { y0: 3.45, floors: 2, H: 3, color: P, slab: 0x8b8370, seed: 12, bay: 2.3, balcony: (i, f) => f === 0 ? i > 0 : i === 0, rail: 0x7e8d86, win: 'windowBlue' }), { x: 0, z: 0, yaw: 0 }, { x: 0, z: 0 });
    weather(k, R, w, 3.5, H, .075, 21, { runs: 3.4, bands: [6.45], foot: .4 }); cables(k, w, 3.7, .13, 3); washing(k, w / 4, 8.3, .8, 2.3, 4); meters(k, -w / 2 + .9, 3.7, .08, 1); posters(k, R, w / 4 + .3, 1, -.03, 1.5);
    k.box(w, .7, .12, 0, H, -.06, P); water(k, -1.4, -4, H); dish(k, 1.8, H + .7, -.1);
    return H;
  },
  // the family shop: one wide magenta board, printed cloths over a blind first floor, a strip of windows
  family(k, R, w) {
    const H = 10.3, half = w / 2, C = 0xb9b7ae, M = 0x8f1450;
    for (const [x, a] of [[-w * .277, w * .42], [w * .277, w * .42]]) { room(k, R, x, a - .24, .3, 2.7, { tubes: 2, glass: 2, frame: M, floor: 0xb3a89a, transom: .82 }); for (const e of [-1, 1]) dummy(k, R, x + e * a * .25, .42, -.62, e < 0 ? 'kurti' : 'sari', DRESS[Math.floor(pick(x + e) * 9)], .3, -e * .2); rail(k, R, x, .35, -1.8, 2.2, .22, x + 40); }
    room(k, R, 0, w * .115, .3, 2.7, { rack: 'rackCloth', glass: 0, tubes: 1, glow: .34 }); counter(k, R, 0, .9, .35, -2.2, .28); for (const e of [-1, 1]) k.box(.17, 2.9, DEEP, e * w * .07, .1, -DEEP / 2 + .08, M).box(.18, 2.9, DEEP, e * (half - .09), .1, -DEEP / 2 + .08, M);
    for (let i = 0; i < 4; i++) garment(k, R, (i < 2 ? -1 : 1) * (w * .11 + (i % 2) * .62), 2.85, .34, i % 2 ? 'kurti' : 'shirt', DRESS[(i * 3 + 1) % 9], .3, .3 * Math.sin(i * 5)); k.bar([-half + .3, 2.92, .34], [half - .3, 2.92, .34], .014, STEEL);
    mass(k, w, 3, H, C); k.box(w + .1, 1.5, .5, 0, 3.05, .24, M); board(k, R, 'sFamily', 0, 3.22, w * .74, 1.12, .52, M, .7);
    for (const y of [3.1, 4.5]) k.lump(w - .3, .035, .035, 0, y, .53, 0xff5fa6, 1.1, R);
    for (const e of [-1, 1]) k.box(w * .42, 2.95, .1, e * w * .235, 4.85, .05, 0x4d4f50).sign(R[e < 0 ? 'flex' : 'flex2'], w * .41, 2.85, e * w * .235, 4.9, .11);
    k.box(w + .1, .14, .5, 0, 8, .1, 0x8f8d84); for (let i = 0; i < 5; i++) { const x = (i - 2) * w / 5; (i === 1 || i === 2 ? k.face(R.windowLit, 1.4, 1.15, x, 8.55, .02, { light: .4 }) : k.sign(R.window, 1.4, 1.15, x, 8.55, .02)); k.box(1.7, .06, .3, x, 9.74, .14, 0x8f8d84); }
    acUnit(k, R, w * .3, 8.3, .02); acUnit(k, R, -w * .3, 8.3, .02); weather(k, R, w, 8, H + .5, .035, 33, { runs: 2.2, foot: .3 }); k.box(w, .55, .12, 0, H, -.06, C); handrail(k, w * .1); handrail(k, -w * .1);
    return H;
  },
  // a plain house between the shops: a grille gate, a barred window, a balcony with washing
  house(k, R, w) {
    const H = 7, P = 0x9aa384, S = 0xa9a596;
    k.box(w * .46, 3.2, DEEP, -w * .27, -.2, -DEEP / 2, P).box(w * .16, 3.2, DEEP, w * .42, -.2, -DEEP / 2, P).box(w * .4, 3.2, .3, w * .15, -.2, -1.9, 0x8d957a).box(w * .4, .5, DEEP, w * .15, 2.6, -DEEP / 2, P).box(w * .4, .2, 2, w * .15, .1, -.9, 0x8b857a);
    k.sign(R.door, 1.1, 2.1, w * .15 - .5, .3, -1.74); for (let i = 0; i < 17; i++) k.box(.022, 2.2, .022, w * .15 + (i / 16 - .5) * w * .38, .32, -.12, 0x3f5a4c); for (const y of [.35, 1.35, 2.45]) k.box(w * .39, .05, .04, w * .15, y, -.12, 0x3f5a4c);
    k.sign(R.windowBlue, 1.5, 1.25, -w * .27, 1.1, .02).box(1.8, .07, .4, -w * .27, 2.42, .2, S); for (let i = 0; i < 9; i++) k.box(.02, 1.3, .02, -w * .27 + (i - 4) * .18, 1.08, .14, 0x4a5150); for (const y of [1.08, 1.7, 2.36]) k.box(1.5, .025, .025, -w * .27, y, .14, 0x4a5150);
    mass(k, w, 3, H, P); k.mount(storeys(R, w, { y0: 3.1, floors: 1, H: 3.2, color: P, slab: S, seed: 44, bay: 2.5, balcony: (i) => i !== 1, rail: 0x8b9490 }), { x: 0, z: 0, yaw: 0 }, { x: 0, z: 0 });
    k.box(w + .2, .12, .5, 0, H, .1, S).box(w, .7, .12, 0, H + .1, -.06, P); water(k, 1.6, -4.5, H); dish(k, -2.4, H + .75, -.08); k.box(2.6, 2.4, 2.8, -1.6, H, -6, 0x8b8c80);
    for (let i = 0; i < 5; i++) k.cyl(.1, .13, H + .8, H + 1.02, -w / 2 + .8 + i * 1.2, -.06, 0x8c5238, 7).add(new THREE.IcosahedronGeometry(.2, 0).scale(1, 1.1, 1).translate(-w / 2 + .8 + i * 1.2, H + 1.18, -.06), [0x47613a, 0x587043][i % 2]);
    weather(k, R, w, -.1, H + .7, .075, 51, { runs: 3.6, bands: [3], foot: 1.3 }); washing(k, -w * .3, 5.5, 1.2, 2.2, 8); meters(k, w * .4, 1.1, .03, 2); cables(k, w, 3.4, .14, 7, 6); posters(k, R, -w * .27, .2, .085, 1.4); k.lump(.11, .13, .11, w * .15, 2.42, -.05, 0xffe9bd, 1.8, R);
    return H;
  },
  // medicine and groceries under a tin shed: three shutters, one of them up; bare brick and stubs of pillars above
  drug(k, R, w) {
    const H = 6.5, n = 3, b = w / n, B = 0x7a6e60;
    room(k, R, -b, b - .52, .3, 2.4, { deep: 2.3, rack: 'rackDrug', glow: .24, tubes: 1, glass: 0, cool: true }); counter(k, R, -b + .1, b - .95, .3, -.35, .26, 0xb9c0c0, 0x6d7a72); shutter(k, R, -b, b - .3, .3, 2.4, .88, .04); for (const i of [0, 1]) { shutter(k, R, i * b, b - .3, .3, 2.4, 0, .04); posters(k, R, i * b + (i ? .1 : -.15), .9 + i * .3, -.035, 1.5); }
    for (let i = 0; i <= n; i++) k.box(.24, 2.9, DEEP, (i - n / 2) * (w - .24) / n, .1, -DEEP / 2 + .04, B); k.box(w, 2.6, .5, 0, .1, -DEEP + .25, B).box(w, .7, DEEP, 0, 2.7, -DEEP / 2, B); board(k, R, 'sDrug', -b * .55, 2.75, 3.9, .6, .13, 0x4d5450, .42);
    { k.add(new THREE.BoxGeometry(w + .3, .03, 2.1).rotateX(.2).translate(0, 2.58, 1.02), 0x7b7d78); for (let i = 0; i < 24; i++) k.add(new THREE.BoxGeometry(.05, .035, 2.1).rotateX(.2).translate((i / 23 - .5) * w, 2.6, 1.02), i % 5 === 2 ? 0x7a5238 : 0x8b8d87); for (const x of [-w / 2 + .1, w / 2 - .1]) k.bar([x, 0, 1.92], [x, 2.4, 1.92], .03, 0x6f5a48, 6); }
    k.box(w + .1, .2, DEEP + .1, 0, 3.4, -DEEP / 2, 0x86837a);   // the floor above, raw brick with holes for windows
    for (const [x, a, y0, y1] of [[-w / 2 + .6, 1.2, 3.6, H], [0, 1.6, 3.6, H], [w / 2 - .6, 1.2, 3.6, H], [-w * .25, w * .3, 3.6, 4.5], [w * .25, w * .3, 3.6, 4.5], [-w * .25, w * .3, 5.7, H], [w * .25, w * .3, 5.7, H]]) { k.box(a, y1 - y0, .24, x, y0, -.2, 0x7d4b38); const [u0, v0, u1, v1] = R.brick; k.sign([u0, v0, u0 + (u1 - u0) * Math.min(1, a / 2.6), v0 + (v1 - v0) * Math.min(1, (y1 - y0) / 2.9)], a, y1 - y0, x, y0, -.07); }
    k.box(w, .3, .3, 0, H - .04, -.2, 0x86837a).box(w, 3, .2, 0, 3.5, -DEEP + .1, 0x34302b); for (let i = 0; i <= n; i++) { const x = (i - n / 2) * (w - .3) / n; k.box(.26, 1.1 + pick(i) * .5, .26, x, H + .2, -.2, 0x8c887e); for (const [a, c] of [[-.08, -.08], [.08, .08], [.08, -.08]]) k.bar([x + a, H + 1, -.2 + c], [x + a * 1.6, H + 2.2 + pick(i + 5) * .5, -.2 + c * 1.5], .012, 0x6b4a36, 4); }
    k.box(1.5, .7, .5, 1, 3.6, .1, 0x7d4b38); cables(k, w, 3.7, .05, 13, 6); weather(k, R, w, 2.7, 3.6, .03, 71, { runs: .8, foot: .2 }); weather(k, R, w, 3.6, H, -.04, 75, { runs: 2, foot: .5 });
    return H;
  },
  // shoes: a red portal round a glass front two floors high, slats above it
  shoe(k, R, w) {
    const H = 10.9, half = w / 2, C = 0x7f1b1d;
    room(k, R, 0, w - 1.2, .3, 4.7, { rack: 'rackShoe', tubes: 3, glass: 4, glow: .28, frame: 0x8f8a80, transom: .56, floor: 0xa08a70 });
    for (const [x, z, n] of [[-1.9, -.9, 3], [1.9, -.9, 3], [0, -1.8, 4]]) for (let i = 0; i < n; i++) { const a = 1.5 - i * .3; k.lump(a, .05, .6, x, .75 + i * .42, z, 0xb79a72, .3, R).lump(.06, .42, .5, x, .35 + i * .42, z, 0x5f4a38, .2, R); for (let q = 0; q < Math.floor(a / .24); q++) k.lump(.1, .09, .27, x - a / 2 + .14 + q * .24, .8 + i * .42, z + .06, [0x3c2a20, 0x1f2226, 0x8b5a34, 0xa9a294, 0x6e2425][(q * 3 + i) % 5], .3, R); }
    for (let i = 0; i < 6; i++) { const x = (i - 2.5) * 1.1, y = 3.7 + .4 * Math.sin(i * 4); k.lump(.012, 5 - y, .012, x, y, -.8, 0x222222, .1, R).glow(new THREE.SphereGeometry(.1, 8, 6).translate(x, y, -.8), 0xffd9a0, 1.9, R); }
    k.box(w, .7, .12, 0, 2.85, -.95, 0x4b2a22);   // the edge of the gallery
    for (const e of [-1, 1]) k.box(.55, 6.4, DEEP + .5, e * (half - .275), -.1, -DEEP / 2 + .25, C); k.box(w, 1.35, DEEP + .5, 0, 5, -DEEP / 2 + .25, C); board(k, R, 'sShoe', 0, 5.16, 6, .98, .57, 0x5c1213, .75);
    mass(k, w, 6.35, H, 0x9b948a); for (let i = 0; i < 13; i++) k.box(w - .6, .13, .16, 0, 6.6 + i * .27, .06, i % 4 === 2 ? 0x6b4038 : 0x74443b); for (const e of [-1, 0, 1]) k.box(.12, 3.6, .1, e * (half - .5), 6.5, .02, 0x4a4b4b);
    weather(k, R, w, 6.4, H + .5, .15, 81, { runs: 3, foot: .3 }); k.box(w, .5, .12, 0, H, -.06, 0x9b948a); handrail(k, -half + 1); handrail(k, half - 1); acUnit(k, R, half - 1.2, 10.15, .1);
    return H;
  },
  // phones: a lit counter hall in blue sheet metal with upright fins, offices above, a board on edge over the footpath
  phone(k, R, w) {
    const H = 12.5, half = w / 2, C = 0x274a7c;
    room(k, R, 0, w - .6, .3, 2.8, { rack: 'rackBox', tubes: 4, glass: 4, cool: true, glow: .36, floor: 0xa9b0b3, frame: 0x9aa2a6 }); for (const x of [-2.4, 0, 2.4]) { counter(k, R, x, 1.9, .35, -1.05 - (x ? 0 : .8), .34, 0xc3d0d8, 0x7f8c96); for (let i = 0; i < 6; i++) k.lump(.09, .015, .17, x - .75 + i * .3, 1.22, -1.05 - (x ? 0 : .8), 0x1b2430, .5, R); }
    for (const e of [-1, 1]) k.box(.26, 3.2, DEEP + .2, e * (half - .13), .1, -DEEP / 2 + .1, C);
    mass(k, w, 3.1, 4.3, C); board(k, R, 'sMobile', 0, 3.2, 6.6, 1, .16, 0x0f2f63, .7);
    for (let f = 0; f < 2; f++) { const y = 4.3 + f * 3, m = 5, b = (w - .6) / m; for (let i = 0; i < m; i++) room(k, R, (i + .5 - m / 2) * b, b - .12, y + .7, 1.7, { deep: 2.4, rack: 'rackBox', tubes: 1, glass: 1, cool: true, glow: .2, on: [[1, 0, 1, 0, 0], [0, 0, 0, 1, 0]][f][i] === 1, transom: .5 }); k.box(w, .7, DEEP, 0, y, -DEEP / 2, C).box(w, .62, DEEP, 0, y + 2.4, -DEEP / 2, C); for (let i = 0; i <= m; i++) k.box(.14, 1.72, DEEP, (i / m - .5) * (w - .16), y + .69, -DEEP / 2, C); }
    mass(k, w, 10.3, H, C); for (let i = 0; i < 15; i++) if (i % 3 !== 1 || i === 7) k.box(.09, H - 4.5, .28, (i / 14 - .5) * (w - .1), 4.4, .12, 0x3c639a);
    { const s = new ChowkKit().box(1.05, 4.5, .16, 0, 0, 0, 0x0c2a56).face(R.blade, 1, 4.4, 0, .05, .085, { light: .7 }).face(R.blade, 1, 4.4, 0, .05, -.085, { ry: Math.PI, light: .7 }); k.mount(s, { x: -half + .2, z: .85, yaw: Math.PI / 2 }, { x: 0, z: 0 }, 5); for (const y of [5.4, 9]) k.bar([-half + .2, y, 0], [-half + .2, y, .5], .03, 0x55595c); }
    weather(k, R, w, 10.3, H, .03, 91, { runs: 2, foot: .2 }); weather(k, R, w, 3.1, 3.2, .1, 93, { runs: .1, foot: .1 }); acUnit(k, R, 1.3, 10.6, .02); acUnit(k, R, 2.4, 10.6, .02); acUnit(k, R, -1.4, 10.6, .02); handrail(k, .8); handrail(k, -.8);
    return H;
  },
};
// light on the footpath before each front: how much, and its colour
const SPILL = { cloth: [2.6, 1, .94, .8], pots: [.9, 1, .82, .55], family: [2.2, 1, .78, .84], house: [.25, 1, .8, .5], drug: [1, .92, 1, .96], shoe: [1.9, 1, .82, .62], phone: [2.3, .82, .93, 1.1] };
const BACK = { cloth: 0x8f8a80, pots: 0xa89a78, family: 0xa6a49a, house: 0x9aa384, drug: 0x7d4b38, shoe: 0x9b948a, phone: 0x8d9298 };

// One terrace on a mapped footprint: wall i looks at the road; `list` of [front, share of the width, depth], from the crossing on.
export function shopRow(k, R, pts, i, list, O) {
  const F = wall(pts, i), s = new ChowkKit(), towards = Math.hypot(...[0, 1].map((q) => F.at(F.L / 2)[q] - [O.x, O.z][q])) < Math.hypot(...[0, 1].map((q) => F.at(-F.L / 2)[q] - [O.x, O.z][q])), sign = towards ? -1 : 1, out = [];
  const all = list.reduce((n, [, share]) => n + share, 0); let along = -F.L / 2;
  s.box(F.L, .4, 1.15, 0, -.1, .56, 0x7a756a).box(F.L, .2, .4, 0, -.1, 1.3, 0x736e64); s.stain(R.splash, F.L / 2, .4, -F.L / 4, -.1, 1.505).stain(R.splash, F.L / 2, .4, F.L / 4, -.1, 1.505);
  list.forEach(([name, share, deep], j) => {
    const w = F.L * share / all, x = sign * (along + w / 2), t = new ChowkKit(); along += w;
    const H = FRONTS[name](t, R, w); t.box(w, H + .4, deep - DEEP, 0, -.4, -(deep + DEEP) / 2, BACK[name]);
    const rear = { x: 0, z: -deep, yaw: Math.PI }, none = { x: 0, z: 0 };
    t.mount(storeys(R, w, { y0: 3.3, floors: Math.max(1, Math.floor((H - 3.3) / 3)), H: 3, color: BACK[name], slab: 0x8d8a80, seed: j + 7, win: 'windowBlue' }), rear, none);
    for (const e of [-1, 1]) if (e * sign < 0 ? j === 0 : j === list.length - 1) { const u = new ChowkKit(); u.mount(storeys(R, deep, { y0: 3.3, floors: Math.max(1, Math.floor((H - 3.3) / 3)), H: 3, bay: 4.4, color: BACK[name], slab: 0x8d8a80, seed: j + 17, win: 'windowBlue' }), { x: 0, z: 0, yaw: 0 }, none); weather(u, R, deep, 0, H, .075, 100 + j, { runs: 5, bands: [6.2], foot: 1.4 }); posters(u, R, deep / 2 - 2, 1, .085, 2); t.mount(u, { x: e * w / 2, z: -deep / 2, yaw: e * Math.PI / 2 }, none); }
    s.mount(t, { x, z: 0, yaw: 0 }, none); out.push({ name, x, w, H, spill: SPILL[name] });
  });
  k.mount(s, F, O);
  return { F, shops: out };
}
