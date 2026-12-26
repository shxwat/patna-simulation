// Shapes shared by the places round JP Setu (setu-golambar.js, setu-ghat.js, setu-yard.js, setu-bank.js): letters, palms,
// a grass skin laid over the ground, merged groups that are drawn only from near.
import * as THREE from 'three';
import { A } from '../core/assets.js';
import { merge, paint, rng } from '../core/geo.js';
import { roundMaterial } from './kurji-kit.js';

// ---- letters built from bars and rings, facing +z, height 1, foot at y = 0; returns [pieces, width]
const T = .23;                                       // stroke
const bar = (w, h, x, y, turn = 0) => new THREE.BoxGeometry(w, h, .22).rotateZ(turn).translate(x, y, 0);
function ring(r, a0, a1, x, y, stretch = 1) {        // part of a ring from angle a0 to a1
  const s = new THREE.Shape(); s.absarc(0, 0, r, a0, a1, false); s.absarc(0, 0, r - T, a1, a0, true);
  return new THREE.ExtrudeGeometry(s, { depth: .22, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -.11).scale(1, stretch, 1).translate(x, y, 0);
}
const slant = (x0, y0, x1, y1, w = T) => bar(w, Math.hypot(x1 - x0, y1 - y0), (x0 + x1) / 2, (y0 + y1) / 2, -Math.atan2(x1 - x0, y1 - y0));
const LETTER = {
  J: () => [[bar(T, .7, .52, .65), ring(.315, Math.PI, Math.PI * 2, .32, .315)], .64],
  P: () => [[bar(T, 1, T / 2, .5), ring(.29, -Math.PI / 2, Math.PI / 2, .33, .71), bar(.24, T, .24, .885), bar(.24, T, .24, .535)], .62],
  G: () => [[ring(.34, 0, Math.PI, .34, .66), ring(.34, Math.PI, Math.PI * 2, .34, .34), bar(T, .34, T / 2, .5), bar(T, .2, .68 - T / 2, .39), bar(.3, .19, .53, .43)], .68],
  A: () => [[slant(.1, 0, .37, 1), slant(.68, 0, .41, 1), bar(.36, .17, .39, .3)], .78],
  N: () => [[bar(T, 1, T / 2, .5), bar(T, 1, .72 - T / 2, .5), slant(.14, .97, .58, .03, .22)], .72],
  O: () => [[ring(.34, 0, Math.PI, .34, .66), ring(.34, Math.PI, Math.PI * 2, .34, .34), bar(T, .34, T / 2, .5), bar(T, .34, .68 - T / 2, .5)], .68],
  L: () => [[bar(T, 1, T / 2, .5), bar(.56, T, .28, T / 2)], .56],
  R: () => [[bar(T, 1, T / 2, .5), ring(.29, -Math.PI / 2, Math.PI / 2, .33, .71), bar(.24, T, .24, .885), bar(.24, T, .24, .535), slant(.3, .5, .56, .02)], .64],
  T: () => [[bar(T, 1, .34, .5), bar(.68, T, .34, 1 - T / 2)], .68],
  H: () => [[bar(T, 1, T / 2, .5), bar(T, 1, .7 - T / 2, .5), bar(.4, T, .35, .5)], .7],
};
// the word centred on x = 0, `size` metres high; [geometries, whole width]
export function lettering(text, size) {
  let x = 0; const out = [];
  for (const c of text) {
    if (c === ' ') { x += .42; continue; }
    const [list, w] = LETTER[c]();
    for (const g of list) out.push(g.translate(x, 0, 0));
    x += w + .16;
  }
  x -= .16;
  for (const g of out) g.translate(-x / 2, 0, 0).scale(size, size, size);
  return [out, x * size];
}

// ---- a young palm, 3.6 m to the crown at scale 1: ringed trunk and arching fronds with leaflets
function frond(yaw, lift, reach) {
  const pos = [], at = (t) => [reach * t, 3.55 + lift * t - 1.75 * t * t], side = (x, y, z) => pos.push(x, y, z);
  for (let i = 0; i < 11; i++) {
    const t = .08 + i * .085, [x0, y0] = at(t), [x1, y1] = at(t + .05), w = .56 * Math.sin(Math.PI * Math.min(1, t * .9 + .14)) + .08;
    for (const s of [-1, 1]) { side(x0, y0, 0); side(x1, y1, 0); side(x1 + .24, y1 - .16 - w * .25, s * w); }
  }
  for (let i = 0; i < 4; i++) { const [x0, y0] = at(i / 4), [x1, y1] = at((i + 1) / 4); for (const s of [-1, 1]) { side(x0, y0 - .02, -.03 * s); side(x1, y1 - .02, 0); side(x0, y0 + .02, .03 * s); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  // leaves lit from above whichever side one sees
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) { const s = n.getY(i) < 0 ? -1 : 1; n.setXYZ(i, n.getX(i) * s * .6, n.getY(i) * s + .5, n.getZ(i) * s * .6); } g.normalizeNormals();
  return g.rotateY(yaw);
}
function palmGeometry() {
  const R = rng(61), parts = [];
  for (let i = 0; i < 7; i++) parts.push(paint(new THREE.CylinderGeometry(.095 - i * .004, .125 - i * .004, .54, 7).translate(Math.sin(i * .35) * .05, .24 + i * .5, 0).toNonIndexed(), i % 2 ? 0x77684f : 0x857660));
  for (let i = 0; i < 13; i++) parts.push(paint(frond(i * 2.4 + R() * .3, .5 + (i % 3) * .55, 1.5 + R() * .5), [0x4d7a34, 0x5c8a3a, 0x456f33][i % 3]));
  for (const g of parts) g.deleteAttribute('uv');
  return merge(parts);
}
let leaf = null;
// palms at [x, y, z, scale], one draw
export function palms(rows, name) {
  leaf ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side: THREE.DoubleSide });
  const g = palmGeometry(), m = new THREE.InstancedMesh(g, leaf, rows.length), o = new THREE.Object3D();
  rows.forEach(([x, y, z, s], i) => { o.position.set(x, y, z); o.rotation.set(0, x * 3 + z, 0); o.scale.setScalar(s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
  m.name = name; m.castShadow = m.receiveShadow = true; m.computeBoundingSphere();
  return m;
}

// ---- grass over the ground. The picture is dark straw, so a colour is given as the share of it: tone(r, g, b).
let turf = null;
export function turfMaterial() {
  return turf ||= new THREE.MeshStandardMaterial({ map: A.tex.grass.map, normalMap: A.tex.grass.nor, vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
}
let faded = null;
// the same with soft edges, for ground that shows through
export function fadedTurf() {
  if (!faded) { faded = turfMaterial().clone(); faded.transparent = true; faded.depthWrite = false; }
  return faded;
}
const TONES = { grass: [.62, 1.08, .75], bright: [.72, 1.9, .75], dry: [1.35, 1.32, 1.3], dark: [.3, .6, .5], earth: [1.8, 1.95, 3.2], sand: [2.6, 3.1, 5.6] };
export const tone = (name, k = 1) => TONES[name].map((v) => v * k);
export const blend = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// patchy ground: 0..1, no grid to be seen
export const patches = (x, z) => .5 + .27 * Math.sin(x * .19 + Math.sin(z * .13) * 2.1) + .23 * Math.sin(z * .23 + Math.sin(x * .17 + 1.3) * 1.7);
// triangles from { p: [[x, y, z, colour]...], index }, uv from the ground plan
// A colour with a fourth number fades the skin out there.
export function skin(points, index) {
  const size = points[0][3].length, pos = new Float32Array(points.length * 3), uv = new Float32Array(points.length * 2), c = new Float32Array(points.length * size);
  points.forEach(([x, y, z, col], i) => { pos.set([x, y, z], i * 3); uv.set([(x - 3500) / 1.6, (z + 4600) / 1.6], i * 2); c.set(col, i * size); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(c, size));
  g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

// ---- meshes gathered round (x, z), gone past `range`
export function nearGroup(scene, name, x, z, range, near, far = null, swap = 0) {
  const lod = new THREE.LOD(), box = (list) => { const g = new THREE.Group(); for (const m of list) { m.position.x -= x; m.position.z -= z; m.name ||= name; g.add(m); } return g; };
  lod.name = name; lod.position.set(x, 0, z);
  lod.addLevel(box(near), 0); if (far) lod.addLevel(box(far), swap, .06); lod.addLevel(new THREE.Group(), range, .04);
  scene.add(lod);
  return lod;
}
export function solidMesh(list, name, material = null, cast = true) {
  const flat = list.map((g) => { const n = g.index ? g.toNonIndexed() : g; n.deleteAttribute('uv'); return n; }), g = merge(flat); g.computeBoundingSphere();
  for (const p of new Set([...list, ...flat])) p.dispose();
  const m = new THREE.Mesh(g, material || roundMaterial()); m.name = name; m.castShadow = cast; m.receiveShadow = true;
  return m;
}
export function printMesh(list, name, material) {
  const flat = list.map((g) => g.index ? g.toNonIndexed() : g), g = merge(flat); g.computeBoundingSphere();
  for (const p of new Set([...list, ...flat])) p.dispose();
  const m = new THREE.Mesh(g, material); m.name = name; m.receiveShadow = true;
  return m;
}
// the pieces of a LandmarkKit turned to a frame and set down in the world
export function setDown(kit, F, y, to) {
  for (const key of ['solid', 'print']) for (const g of kit[key]) to[key].push(g.rotateY(F.yaw).translate(F.x, y, F.z));
  return to;
}
