// What years of rain, dust and tenants leave on the houses of Kurji Chowk: runs under every edge, mud at the foot, mould,
// cables, electric meters, cooling boxes, washing, bills. Everything goes into the kit of the wall it hangs on.
import * as THREE from 'three';

const pick = (n) => { const v = Math.sin(n * 37.719 + 4.1) * 43758.5453; return v - Math.floor(v); };

// The dirt of one wall, L wide, from y0 to y1; `bands` are more edges (slabs) that shed water, `foot` how high the mud goes.
export function weather(k, R, L, y0, y1, z, seed, { runs = 3, bands = [], foot = 1.1 } = {}) {
  const part = ([u0, v0, u1, v1], a, b) => [u0 + (u1 - u0) * a, v0, u0 + (u1 - u0) * b, v1];
  const strip = (region, y, h, high) => { for (let x = -L / 2, i = 0; x < L / 2 - .1; i++) { const w = Math.min(6, L / 2 - x), a = pick(seed + i * 3 + y) * (1 - w / 6.001); k.stain(part(region, a, a + w / 6.001), w, h, x + w / 2, high ? y - h : y, z); x += w; } };
  strip(R.runs, y1, Math.min(runs, y1 - y0), true);
  for (const y of bands) strip(R.runs, y - .1, 1.3 + pick(seed + y) * .9, true);
  strip(R.splash, y0, foot, false);
  for (let i = 0, n = Math.max(1, Math.round(L * (y1 - y0) / 34)); i < n; i++) { const s = 1.1 + pick(seed + i * 7) * 1.8; k.stain(R.mould, s, s, (pick(seed + i * 5) - .5) * Math.max(0, L - s), y0 + pick(seed + i * 11) * Math.max(0, y1 - y0 - s), z); }
  return k;
}
// slack black cables from clamp to clamp
export function cables(k, L, y, z, seed, n = 5) {
  for (let i = 0; i < n; i++) {
    let last = null; const step = 1.7 + pick(seed + i) * 2.2, h = y + (pick(seed * 3 + i) - .5) * .34;
    for (let x = -L / 2; x <= L / 2 + .01; x += step / 4) { const t = ((x + L / 2) % step) / step, p = [x, h - .5 * t * (1 - t) * (1 + pick(seed + i * 7)), z + i * .011]; if (last) k.bar(last, p, i % 3 ? .009 : .014, i % 4 === 3 ? 0x4a4c4d : 0x171818, 3); last = p; }
  }
  k.add(new THREE.TorusGeometry(.17, .028, 4, 11).translate(L * (pick(seed) - .5) * .7, y - .3, z + .05), 0x161616);
  return k;
}
export function meters(k, x, y, z, seed = 0) {
  k.box(1.3, .82, .04, x, y, z + .02, 0x6b563f);
  for (let i = 0; i < 5; i++) { const u = x - .5 + (i % 3) * .5, v = y + (i < 3 ? .45 : .07); k.box(.23, .29, .12, u, v, z + .09, [0xa9aca6, 0x8f9490, 0xb9b4a2][(i + seed) % 3]).box(.14, .09, .01, u, v + .15, z + .155, 0x2a2f30); }
  for (let i = 0; i < 3; i++) k.bar([x - .5 + i * .5, y + .08, z + .06], [x - .6 + i * .45, y - 1.1, z + .05], .014, 0x1b1c1c, 4);
  return k;
}
// a cooling box on its two brackets, the pipe and the stain of its drip below
export function acUnit(k, R, x, y, z) {
  k.box(.82, .56, .3, x, y, z + .2, 0xb5b3a6).box(.86, .03, .34, x, y + .56, z + .2, 0x97968b);
  k.add(new THREE.CylinderGeometry(.21, .21, .02, 14).rotateX(Math.PI / 2).translate(x - .13, y + .28, z + .357), 0x3b3f40).box(.44, .02, .015, x - .13, y + .27, z + .37, 0x8c8e88).box(.02, .44, .015, x - .13, y + .06, z + .37, 0x8c8e88);
  for (const e of [-.3, .3]) k.box(.035, .035, .42, x + e, y - .04, z + .2, 0x55504a);
  k.bar([x + .42, y + .2, z + .1], [x + .52, y - .1, z + .03], .02, 0xcfccc0, 5).bar([x + .52, y - .1, z + .03], [x + .52, y - 1.2, z + .03], .013, 0x8d8a80, 4);
  return k.stain(R.runs.map((v, i) => (i === 2 ? R.runs[0] + (R.runs[2] - R.runs[0]) * .16 : v)), .9, 1.5, x, y - 1.55, z + .004);
}
const CLOTHES = [0x8d3f4b, 0xb9b3a2, 0x3f5f7e, 0xa8843e, 0x4f7360, 0xc9c4b8, 0x5b4868, 0x7a2f2a];
export function washing(k, x, y, z, w, seed) {
  k.bar([x - w / 2, y, z], [x + w / 2, y, z], .008, 0x9a9a92, 3); for (const e of [-1, 1]) k.bar([x + e * w / 2, y, z], [x + e * w / 2, y - .05, 0], .018, 0x6b6d6b, 4);
  for (let u = x - w / 2 + .12, i = 0; u < x + w / 2 - .3; i++) {
    const a = .28 + pick(seed + i) * .42, h = .45 + pick(seed + i * 3) * .65, c = CLOTHES[Math.floor(pick(seed * 5 + i) * 8)], g = new THREE.BoxGeometry(a, h, .025, 3, 2, 1), p = g.attributes.position;
    for (let q = 0; q < p.count; q++) if (p.getY(q) < h * .4) p.setZ(q, p.getZ(q) + Math.sin(p.getX(q) * 16 + i) * .035);
    g.computeVertexNormals(); k.add(g.translate(u + a / 2, y - h / 2, z), c); u += a + .07;
  }
  return k;
}
export const posters = (k, R, x, y, z, w = 1.6) => k.sign(R.bills, w, w * .515, x, y, z);
export function dish(k, x, y, z) { k.cyl(.022, .022, y, y + .6, x, z, 0x7d8182, 5).add(new THREE.SphereGeometry(.42, 10, 4, 0, 6.29, 0, .85).scale(1, .55, 1).rotateX(-2.1).translate(x, y + .78, z + .22), 0x9b9d99); return k.bar([x, y + .6, z + .05], [x, y + .95, z + .42], .012, 0x6f7374, 3); }
