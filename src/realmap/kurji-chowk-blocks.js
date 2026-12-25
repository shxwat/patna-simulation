// The houses of Kurji Chowk and of the road to the Kurji bridge that a passer-by remembers (kurji-chowk.js puts them up).
// Each one stands on its mapped footprint; what is seen from where, and how sure it is, is written in kurji-chowk.js.
import * as THREE from 'three';
import { LandmarkKit, frame } from './kurji-kit.js';
import { acUnit, cables, meters, posters, washing, weather } from './kurji-chowk-wear.js';

// How much light a printed or glowing piece gets, at its corners: a number, a colour, or either as a function of the place.
export function tone(g, light = 1) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = typeof light === 'function' ? light(p.getX(i), p.getY(i), p.getZ(i), i) : light; c.set(typeof v === 'number' ? [v, v, v] : v, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const tint = new THREE.Color();

// The kit with more layers: `flat` for boards that are not lit, `wear` for the dirt that is laid over a wall or the ground,
// and pieces that can also be lifted.
export class ChowkKit extends LandmarkKit {
  constructor() { super(); this.flat = []; this.wear = []; }
  face(region, w, h, x, y0, z, options = {}) { super.face(region, w, h, x, y0, z, options); tone(this.print.at(-1), options.light ?? 1); return this; }
  stain(region, w, h, x, y0, z, options) { const lit = this.print; this.print = this.wear; this.face(region, w, h, x, y0, z, options); this.print = lit; return this; }
  // a thing in the light of a shop: coloured, shaded by the way it looks, as bright as `glow` after dark
  glow(g, color, glow, R) {
    const [u0, v0, u1, v1] = R.blank, uv = g.attributes.uv, n = g.attributes.normal; for (let i = 0; i < uv.count; i++) uv.setXY(i, (u0 + u1) / 2, (v0 + v1) / 2);
    tint.set(color); const { r, g: e, b } = tint;
    this.print.push(tone(g, (x, y, z, i) => { const k = glow * 2.2 * (.5 + .5 * Math.max(0, n.getY(i) * .55 + n.getZ(i) * .6 + n.getX(i) * .25)); return [r * k, e * k, b * k]; })); return this;
  }
  lump(w, h, d, x, y0, z, color, glow, R) { return this.glow(new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z), color, glow, R); }
  sign(region, w, h, x, y0, z, options) { const lit = this.print; this.print = this.flat; this.face(region, w, h, x, y0, z, options); this.print = lit; return this; }
  bar(a, b, r, color, sides = 5) {   // a round rod between two points
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length();
    return this.add(new THREE.CylinderGeometry(r, r, l, sides).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), color);
  }
  // everything of `from`, built round its own frame F, into this kit whose origin is O
  mount(from, F, O, y = 0) { for (const key of ['solid', 'print', 'flat', 'wear', 'glass']) for (const g of from[key]) this[key].push(g.rotateY(F.yaw).translate(F.x - O.x, y, F.z - O.z)); return this; }
}

const inside = (pts, x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, az] = pts[i], [bx, bz] = pts[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; };
export { inside };
// one wall of a footprint: its frame looks outwards, L is its length
export function wall(pts, i) {
  const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, bz - az), mx = (ax + bx) / 2, mz = (az + bz) / 2;
  let nx = (bz - az) / L, nz = -(bx - ax) / L;
  if (inside(pts, mx + nx * .2, mz + nz * .2)) { nx = -nx; nz = -nz; }
  return { ...frame(mx, mz, nx, nz), nx, nz, L };
}
// the footprint from y0 to y1
export function prism(k, pts, O, y0, y1, color) {
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x - O.x, -(z - O.z))));
  return k.add(new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, y0, 0), color);
}
export const hash = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

// windows, balconies, slab lines and rain pipes of one wall; H = storey height, first upper floor at y0
export function storeys(R, L, { y0, floors, H = 3.05, bay = 3.1, color, slab, balcony = () => false, seed = 1, win = 'window', rail = null, blank = false }) {
  const k = new ChowkKit(), n = Math.max(1, Math.round((L - .6) / bay)), step = (L - .4) / n;
  for (let f = 0; f <= floors; f++) k.box(L + .1, .16, .2, 0, y0 + f * H - .08, .02, slab);
  if (blank) return k;
  for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
    const x = (i + .5 - n / 2) * step, y = y0 + f * H, w = Math.min(1.7, step - .7);
    if (w < .5) continue;
    if (balcony(i, f, n)) {
      const b = step - .25;
      k.box(b, .13, 1.1, x, y - .06, .55, slab).box(b, .9, .08, x, y + .07, 1.06, rail ?? color).box(b + .06, .07, .14, x, y + .97, 1.06, slab);
      for (const s of [-1, 1]) k.box(.08, .9, 1.02, x + s * (b / 2 - .04), y + .07, .52, rail ?? color);
      k.sign(R.door, Math.min(1.35, w), 2.3, x, y + .08, .02);
      if (hash(seed + i, f) < .45) for (let q = 0; q < 3; q++) k.box(.42, .62, .02, x - .55 + q * .5, y + .42, 1.13, [0xb84a5a, 0xe3dcc8, 0x3f6f9e, 0xd9a23a, 0x5c8a5a][Math.floor(hash(seed + q + i, f + 3) * 5)]);
    } else {
      const lit = hash(seed + i * 3, f * 7 + 1) < .34;
      (lit ? k.face(R.windowLit, w, 1.35, x, y + .95, .03, { light: .5 }) : k.sign(R[win], w, 1.35, x, y + .95, .03));
      k.box(w + .3, .07, .42, x, y + 2.36, .2, slab);
      if (hash(seed * 3 + i, f) < .24) k.box(.8, .55, .32, x + .1, y + .28, .2, 0xd9dad4).box(.44, .4, .02, x + .02, y + .35, .37, 0x4b4f50);
    }
  }
  for (const s of [-1, 1]) k.box(.1, floors * H + .6, .1, s * (L / 2 - .3), y0 - .4, .08, 0x8e9490);
  return k;
}
// an open or shut shop with its board and awning, 0..h high
function shop(k, R, x, w, { goods, board, awning = null, h = 2.5, z = 0, y = .2 }) {
  if (goods) k.face(R[goods], w - .3, h, x, y, z + .03, { light: (u, v) => (v - y > h * .5 ? .62 : .34) }); else k.sign(R.shutter, w - .3, h, x, y, z + .03);
  if (board) k.box(w - .1, .74, .16, x, y + h + .06, z + .1, 0x4a4d4e).face(R[board], w - .16, .68, x, y + h + .09, z + .19);
  if (awning) { const g = new THREE.BoxGeometry(w - .06, .035, 1.5).rotateX(.36).translate(x, y + h - .12, z + .72); k.add(g, awning).box(w - .06, .16, .03, x, y + h - .52, z + 1.42, awning); for (const s of [-1, 1]) k.bar([x + s * (w / 2 - .1), y + h - .75, z + .02], [x + s * (w / 2 - .1), y + h - .4, z + 1.38], .015, 0x55585a); }
}
const roofThings = (k, x, y, z, seed) => { k.cyl(.62, .62, y, y + 1.25, x, z, 0x1c1d1e, 12).cyl(.62, .2, y + 1.25, y + 1.5, x, z, 0x1c1d1e, 12); if (seed % 2) k.box(2.4, 2.3, 2.6, x + 2.6, y, z - .4, 0xb9b8ae).box(2.7, .12, 2.9, x + 2.6, y + 2.3, z - .4, 0x9f9e94); };

// ---- South corner: shops below, four floors of flats, turquoise with grey-white slab lines and white window frames
export function turquoise(k, R, pts, O) {
  const T = 0x54897e, S = 0xb4b8ae, G = 3.3, H = 3.05, top = G + 4 * H;
  prism(k, pts, O, -.4, top, T); prism(k, pts, O, top, top + .14, S);
  for (let i = 0; i < pts.length; i++) {
    const F = wall(pts, i); if (F.L < 2.2) continue;
    k.mount(storeys(R, F.L, { y0: G, floors: 4, H, color: T, slab: S, seed: i * 5 + 3, balcony: (b, f, n) => F.L > 8 && (b === 0 || b === n - 1) && n > 2, rail: 0xd5d9d2 }), F, O);
    k.mount(new ChowkKit().box(F.L + .1, .85, .14, 0, top + .1, -.05, T).box(F.L + .2, .09, .24, 0, top + .95, -.05, S).box(F.L, .5, .04, 0, -.1, .02, 0x8b8f86), F, O);
    const s = new ChowkKit(); weather(s, R, F.L, 0, top + .9, .075, i * 7 + 2, { runs: 4.6, bands: [G + H, G + 2 * H, G + 3 * H], foot: .4 });
    if (F.L > 6) { cables(s, F.L, G + .55, .16, i); cables(s, F.L, G + H + .3, .14, i + 5, 3); acUnit(s, R, F.L * .1, G + 2.05 * H, .1); acUnit(s, R, -F.L * .24, G + 1.05 * H, .1); washing(s, F.L * .27, G + 2 * H + 2.1, .55, 2.6, i); meters(s, F.L / 2 - 1.1, 3.5, .08, i); }
    k.mount(s, F, O);
  }
  // The shops come forward from the flats, along the Patliputra road (walls 7 and 11) and round the corner (wall 0).
  const solids = [];
  for (const [i, trades] of [[7, [['eye', 'bWhite', 0xc93a34], ['phone', 'bRed', 0x2458a6], [null, 'bGreen', null]]], [11, [['phone', 'bRed', null], ['hosiery', 'bBlue', 0x2f7f8f], ['eye', 'bWhite', null], ['sweets', 'bPurple', 0xc27a2a]]], [0, [['hosiery', 'bPink', 0x2f8f4e], ['phone', 'bBlue', null], ['kitchen', 'bRed', 0x2a5f9e]]]]) {
    const F = wall(pts, i), s = new ChowkKit(), w = F.L / trades.length;
    s.box(F.L + .3, 3.45, 2.2, 0, -.25, 1.1, 0xb9bdb4).box(F.L + .5, .14, 2.6, 0, 3.2, 1.25, S);
    trades.forEach(([goods, board, awning], j) => shop(s, R, (j + .5) * w - F.L / 2, w, { goods, board, awning, h: 2.25, z: 2.2, y: .22 }));
    for (let j = 0; j <= trades.length; j++) s.box(.22, 3.1, .14, Math.max(-F.L / 2 + .1, Math.min(F.L / 2 - .1, j * w - F.L / 2)), 0, 2.22, 0xd5d8d0);
    s.box(F.L, .3, .5, 0, -.12, 2.45, 0x9b968a);
    k.mount(s, F, O); const [x, z] = F.at(0, 1.1); solids.push([x, z, F.L / 2 + .15, 1.12, F.yaw, 3.3]);
  }
  for (const [i, d] of [[1, -4], [6, -4]]) { const s = new ChowkKit(); roofThings(s, 0, top + .1, d, i); k.mount(s, wall(pts, i), O); }
  return solids;
}

// ---- West corner: one long low row, ground floor and one above, under an unbroken red fascia; a dark grey block behind
export function redRow(k, R, pts, O) {
  const top = 6.9, tones = { 3: 0x94705a, 4: 0xa38d64, 5: 0x94705a, 6: 0xa6926a };
  prism(k, pts, O, -.4, top, 0xb9a06a);
  // walls 6 (along the Patliputra road), 5 (the cut corner), 4 and 3 (towards the bridge)
  for (let i = 0; i < pts.length; i++) {
    const F = wall(pts, i), s = new ChowkKit(); if (F.L < 1) continue;
    if (!tones[i]) { k.mount(storeys(R, F.L, { y0: 3.4, floors: 1, color: 0xb9a06a, slab: 0x9d9684, seed: i, win: 'windowBlue' }), F, O); continue; }
    s.box(F.L + .02, 2.6, .1, 0, 4.35, .02, tones[i]);
    s.box(F.L + .9, 1.32, .5, 0, 3.02, .42, 0x8f1816).box(F.L + 1, .08, .7, 0, 4.34, .42, 0x6d6a62);   // the fascia stands on iron brackets over the shop fronts
    for (let x = -F.L / 2, q = i; x < F.L / 2 - .2; x += 12, q++) { const w = Math.min(12, F.L / 2 - x), [u0, v0, u1, v1] = R[q % 2 ? 'fascia1' : 'fascia0']; s.face([u0, v0, u0 + (u1 - u0) * Math.min(1, w / 12), v1], w, 1.26, x + w / 2, 3.05, .685, { light: .62 }); }
    const n = Math.max(1, Math.round(F.L / 3.3)), w = F.L / n;
    for (let j = 0; j < n; j++) {
      const x = (j + .5) * w - F.L / 2;
      shop(s, R, x, w, { goods: ['sweets', 'kitchen', 'sweets', null, 'kitchen'][(j + i) % 5], h: 2.6, y: .2 });
      s.box(.16, 3, .2, x - w / 2 + .05, 0, .06, 0xc8b48a);
      if (w > 1.4) { s.sign(R.windowBlue, 1.35, 1.2, x, 4.95, .09).box(1.7, .07, .5, x, 6.2, .25, 0x9d9684); if ((j + i) % 3 === 1) s.box(w - .3, .1, .9, x, 4.5, .45, 0x9d9684).box(w - .3, .7, .05, x, 4.6, .88, 0x8a5a45); }
      if (j % 2) s.face(R.bulb, .1, .1, x, 2.85, 1.0);
    }
    s.box(F.L, .3, .5, 0, -.12, .3, 0x9b968a).box(F.L + .1, .5, .14, 0, top - .05, -.04, tones[i]);
    // twenty rains on the upper floor: runs from the parapet and the sills, mould, the cables of every shop, meters, washing
    weather(s, R, F.L, 4.4, top + .4, .075, i * 5 + 1, { runs: 2.4, foot: .5 });
    cables(s, F.L, 4.62, .2, i + 3, 6); cables(s, F.L, 6.5, .16, i + 9, 3);
    if (F.L > 5) { meters(s, -F.L / 2 + 1.4, 4.75, .08, i); acUnit(s, R, F.L * .16, 5.05, .1); washing(s, -F.L * .2, 6.35, .6, 2.8, i + 2); posters(s, R, F.L / 2 - .9, 4.7, .085, 1.5); }
    k.mount(s, F, O);
  }
  // the grey block, blank to the crossing, painted blue low on its corner
  const B = [[2091.6, -3098.5], [2084.8, -3087.8], [2075.4, -3093.6], [2082.4, -3104.6]], high = 18.6;
  prism(k, B, O, top - .2, high, 0x54565a); prism(k, B, O, high, high + .12, 0x3f4144);
  for (let i = 0; i < 4; i++) { const F = wall(B, i); k.mount(storeys(R, F.L, { y0: 6.9, floors: 4, H: 2.92, color: 0x54565a, slab: 0x5f6165, blank: i === 1 || i === 2, seed: 40 + i, win: 'windowBlue' }), F, O); }
  { const F = wall(B, 0), s = new ChowkKit(); s.box(4.6, 5.4, .06, 3.6, 6.9, .03, 0x2c6ea6); k.mount(s, F, O); const E = wall(B, 1), t = new ChowkKit(); t.box(3.2, 5.4, .06, -3.6, 6.9, .03, 0x2c6ea6); k.mount(t, E, O); for (const q of [0, 1, 2, 3]) { const f = wall(B, q), u = new ChowkKit(); weather(u, R, f.L, 6.9, high, .075, 60 + q, { runs: 6, bands: [9.8, 12.7, 15.6] }); k.mount(u, f, O); } }
  // two hoardings, one over the other, on a frame of angle iron on the roof, looking across the crossing
  { const F = frame(2070.5, -3080.5, .30, .954), s = new ChowkKit();
    for (const x of [-3.6, -1.2, 1.2, 3.6]) { s.box(.1, 9, .1, x, top - .2, 0, 0x55534e).bar([x, top, -2.2], [x, top + 6.6, -.05], .04, 0x55534e); }
    for (const y of [1.2, 4.9, 8.7]) s.box(7.6, .1, .1, 0, top + y, -.06, 0x55534e);
    s.box(7.5, 3.55, .06, 0, top + 1.3, .06, 0x6f7474).box(7.5, 3.55, .06, 0, top + 5.05, .06, 0x6f7474).sign(R.hoard1, 7.4, 3.45, 0, top + 1.35, .1).sign(R.hoard0, 7.4, 3.45, 0, top + 5.1, .1);
    k.mount(s, F, O); }
}

// ---- Medical tower on the south-east arm: lit two-storey front, a wide greenish gold band, brick-red wings, pierced panels
export function medicalTower(k, R, pts, i, O) {
  const F = wall(pts, i), s = new ChowkKit(), L = F.L, B = 0x9c4c3a, S = 0xc6cac8, y2 = 7.2, y3 = 11.6, y4 = 21.2;
  prism(k, pts, O, -.4, y3, 0xb8b9b2); prism(k, pts, O, y3, y4, B); prism(k, pts, O, y4, y4 + .15, S);
  for (let j = 0; j < pts.length; j++) { const E = wall(pts, j); if (j !== i && E.L > 2.4) k.mount(storeys(R, E.L, { y0: 3.6, floors: 5, H: 3.5, color: B, slab: S, seed: j + 70, bay: 3.6 }), E, O); }
  s.box(L + .4, .3, 1.6, 0, -.1, .8, 0xa8a297).box(L + .3, .4, .5, 0, y2 - .4, .3, 0x2a2e30).face(R.clinic, L - .2, 3.3, 0, .2, .06, { light: .6 }).face(R.clinic, L - .2, 3.1, 0, 3.6, .06, { light: .5 });
  s.box(L + .7, y3 - y2, .5, 0, y2, .32, 0x777a58).face(R.band, L + .6, y3 - y2 - .1, 0, y2 + .05, .585);
  const mid = L * .32;
  s.box(mid, y4 - y3, .12, 0, y3, .06, 0x2b3032);
  for (const e of [-1, 1]) {
    const x = e * mid / 2; s.box(mid * .36, y4 - y3 + .9, .5, x, y3, .3, S).sign(R.perf, mid * .34, y4 - y3 + .7, x, y3 + .1, .56);
    for (let f = 0; f < 3; f++) { const y = y3 + .1 + f * 3.2; s.sign(R.window, 1.6, 1.5, e * (mid * .5 + mid * .22 + 2.3), y + .9, .04).box(2, .1, .5, e * (mid * .72 + 2.3), y + 2.5, .24, S).box(1.7, .12, .8, e * (mid * .72 + .5), y, .4, S).box(1.7, .85, .06, e * (mid * .72 + .5), y + .1, .78, 0x8d9698); }
  }
  for (let f = 0; f < 3; f++) s.box(mid * .7, .35, .5, 0, y3 + 2.9 + f * 3.2, .3, S);
  s.box(L + .5, .5, .5, 0, y4 - .1, .1, S);
  // the curved name frame stands on the roof
  for (let q = -3; q <= 3; q++) { const a = q * .115; s.add(new THREE.BoxGeometry(1.08, 1.5, .16).translate(Math.sin(a) * 9, y4 + 2.35 + (q * q) * .06, Math.cos(a) * 9 - 9), 0x9ba3a6); const [u0, v0, u1, v1] = R.frameName, du = (u1 - u0) / 7; s.face([u0 + (q + 3) * du, v0, u0 + (q + 4) * du, v1], 1.08, 1.4, Math.sin(a) * 9, y4 + 1.65 + (q * q) * .06, Math.cos(a) * 9 - 8.9); }
  for (const x of [-2.6, 0, 2.6]) s.box(.12, 2, .12, x, y4, -.25, 0x6f777a);
  k.mount(s, F, O);
}

// ---- Yellow market block by the bridge: two storeys, a balcony with a pale net pattern, pink and purple boards
export function yellowMarket(k, R, pts, i, O) {
  const F = wall(pts, i), s = new ChowkKit(), Y = 0xe2b52e, L = F.L, n = Math.round(L / 3.2), w = L / n, solids = [];
  prism(k, pts, O, -.4, 6.7, Y); prism(k, pts, O, 6.7, 7.5, 0xcf9f28);
  for (let j = 0; j < pts.length; j++) { const E = wall(pts, j); if (j !== i && E.L > 2.4) k.mount(storeys(R, E.L, { y0: 3.4, floors: 1, color: Y, slab: 0xd8cfae, seed: j + 20 }), E, O); }
  s.box(L + .1, .16, 1.5, 0, 3.4, .74, 0xd8cfae).box(L + .1, .9, .08, 0, 3.5, 1.46, 0xe6dcae).box(L + .16, .1, .18, 0, 4.38, 1.46, Y).box(L + .3, .12, 1.7, 0, 6.6, .8, 0xd8cfae);
  for (let j = 0; j < n; j++) {
    const x = (j + .5) * w - L / 2; s.sign(R.net, w - .12, .84, x, 3.52, 1.51);
    shop(s, R, x, w, { goods: ['sweets', null, 'eye', 'phone', null, 'hosiery'][j % 6], h: 2.35 }); s.box(w - .3, .7, .12, x, 2.62, 1.4, 0x55575a).face(R[['bPink', 'bPurple', 'bPink', 'bBlue', 'bPurple', 'bGreen'][j % 6]], w - .36, .64, x, 2.65, 1.47);
    s.box(.26, 6.6, .26, x - w / 2 + .1, 0, 1.3, Y); if (j % 2) s.sign(R.door, 1.2, 2.3, x, 3.56, .03); else s.sign(R.window, 1.5, 1.3, x, 4.4, .03);
  }
  s.box(.26, 6.6, .26, L / 2 - .1, 0, 1.3, Y).box(L, .3, 1.7, 0, -.12, .8, 0x9b968a);
  // the red painted wall before it, open in the middle and at both ends
  for (const e of [-1, 1]) { const x = e * (L / 4 + .5), W = L / 2 - 3; s.box(W, 1.3, .22, x, -.25, 3.3, 0xb3282a).box(W + .08, .1, .3, x, 1.02, 3.3, 0x8e1f20); const [u0, v0, u1, v1] = R.redwall; s.sign([e < 0 ? u0 : (u0 + u1) / 2, v0, e < 0 ? (u0 + u1) / 2 : u1, v1], W - .06, .82, x, .16, 3.415); const [X, Z] = F.at(x, 3.3); solids.push([X, Z, W / 2, .13, F.yaw, 1.1]); }
  for (let j = 0; j <= n; j++) { const [X, Z] = F.at(Math.max(-L / 2 + .1, Math.min(L / 2 - .1, j * w - L / 2 + .1)), 1.3); solids.push([X, Z, .14, .14, F.yaw, 6]); }
  k.mount(s, F, O);
  return solids;
}
export function pinkHouse(k, R, pts, O) {
  const P = 0xd98a9c, S = 0xece2dc, top = 3.3 + 3 * 3.1;
  prism(k, pts, O, -.4, top, P); prism(k, pts, O, top, top + .14, S);
  for (let i = 0; i < pts.length; i++) {
    const F = wall(pts, i); if (F.L < 2) continue;
    k.mount(storeys(R, F.L, { y0: 3.3, floors: 3, H: 3.1, color: P, slab: S, seed: i + 90, balcony: (b, f, n) => F.L > 6 && (b + i) % 2 === 0, rail: 0xe7a9b6 }), F, O);
    const s = new ChowkKit().box(F.L + .1, .9, .14, 0, top + .1, -.05, P).box(F.L + .2, .09, .24, 0, top + 1, -.05, S).box(F.L, .5, .04, 0, -.1, .02, 0x8f827c), n = Math.max(1, Math.round(F.L / 3.4));
    for (let j = 0; j < n; j++) { const x = (j + .5 - n / 2) * F.L / n; if (F.L / n > 2) j % 2 ? s.sign(R.shutter, 2, 2.3, x, .15, .03) : s.sign(R.windowBlue, 1.4, 1.2, x, 1.05, .03); }
    k.mount(s, F, O);
  }
  const s = new ChowkKit(); roofThings(s, 0, top + .1, -4, 1); k.mount(s, wall(pts, 0), O);
}
// ---- Tyre shop: turquoise front with an orange band, before the house behind it
export function tyreShop(k, R, F, L, O) {
  const s = new ChowkKit(), D = 2.7;
  s.box(L, 3.5, D, 0, -.3, D / 2, 0x3fb3a4).box(L + .4, .1, D + 1.1, 0, 3.2, D / 2 + .4, 0x8d9294).box(L + .1, .72, .12, 0, 2.5, D + .06, 0xe08a1e).sign(R.bTyre, 4.2, .68, 0, 2.52, D + .13);
  s.box(3, 2.35, .04, -1, .05, D + .02, 0x23211f).sign(R.shutter, 1.9, 2.3, L / 2 - 1.25, .05, D + .03);
  const tyre = (x, y, z, r = .31, flat = true) => { const g = new THREE.TorusGeometry(r - .09, .095, 6, 14); if (flat) g.rotateX(Math.PI / 2); else g.rotateX(-.16); s.add(g.translate(x, y, z), 0x1b1b1b); };
  for (const [x, z, n] of [[-L / 2 + .55, D + .7, 6], [-L / 2 + 1.3, D + .55, 4], [L / 2 - .5, D + .6, 5]]) for (let q = 0; q < n; q++) tyre(x + (q % 2) * .03, .1 + q * .185, z);
  for (const x of [-1.6, -.9, -.2]) tyre(x, 2.1, D + .1, .3, false);
  tyre(.55, .3, D + .32, .31, false); tyre(-1.9, .09, D + 1.5);
  // tubes on a hook, the red compressor on its two wheels, a tin of water
  for (let q = 0; q < 3; q++) s.add(new THREE.TorusGeometry(.24, .035, 5, 12).scale(1, 1.5, 1).translate(1.55 + q * .06, 1.6, D + .12 + q * .05), [0x222222, 0xb24a34, 0x2c2c2c][q]);
  s.add(new THREE.CylinderGeometry(.2, .2, .95, 10).rotateZ(Math.PI / 2).translate(.6, .42, D - .05 + .75), 0xb5281f).box(.34, .28, .24, .6, .62, D + .7, 0x3a3d3f); for (const e of [-1, 1]) s.add(new THREE.CylinderGeometry(.13, .13, .05, 9).rotateZ(Math.PI / 2).translate(.6 + e * .35, .13, D + .9), 0x1b1b1b);
  k.mount(s, F, O);
}
