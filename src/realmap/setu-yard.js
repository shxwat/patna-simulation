// The site of the new Ganga bridge west of JP Setu: the casting yard on the bank with its two gantry cranes and rows of
// girders, the T piers between the ramps with the deck they carry so far, and the first piers in the river with a crane on its barge.
//
// verified: the yard and its two yellow gantries at x 3650..3685, z -4690..-4470, girders in rows, long low sheds and
//   containers on its land side (aerial of 3 Mar 2026); single T piers between the ramps and along the viaduct, some
//   with the girders already on (drone picture of 27 Nov 2026); blue-green hoarding by the road, a pier with its bars
//   standing out of the concrete, lattice cranes (ride of 1 Aug 2026); cranes on barges in the river west of the bridge.
// approx: all sizes and heights; the piers' places to some 8 m; how far the work has come. No company mark, no emblem:
//   the words on the hoarding are neutral ones.
import * as THREE from 'three';
import { LandmarkKit, frame, printSheet, takeGround } from './kurji-kit.js';
import { nearGroup, printMesh, setDown, solidMesh } from './setu-kit.js';

const CONC = 0xb9b4a8, NEW = 0xc6c2b7, YELLOW = 0xe0a81f, STEEL = 0x6f777b, RUST = 0x7b4a30, TEAL = 0x1f7f8c, DARK = 0x3b3f42;

// lattice between two points, square section
function lattice(k, a, b, w, color, step = 1.6) {
  const A = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(A), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()), n = Math.max(2, Math.round(L / step));
  const put = (g) => k.add(g.applyQuaternion(q).translate(A.x, A.y, A.z), color);
  for (const x of [-1, 1]) for (const z of [-1, 1]) put(new THREE.BoxGeometry(.09, L, .09).translate(x * w / 2, L / 2, z * w / 2));
  for (let i = 0; i < n; i++) for (let s = 0; s < 4; s++) {
    const h = L / n, t = Math.atan2(w, h) * (i % 2 ? 1 : -1);
    put(new THREE.BoxGeometry(.05, Math.hypot(w, h), .05).rotateZ(t).translate(0, (i + .5) * h, w / 2).rotateY(s * Math.PI / 2));
  }
}
function gantry(k, span, H) {     // legs at x = -span/2 and span/2, runs along z
  for (const s of [-1, 1]) {
    for (const z of [-3.2, 3.2]) k.add(new THREE.BoxGeometry(.55, H + .2, .55).rotateX(-Math.sign(z) * .13).translate(s * span / 2, H / 2, z), YELLOW);
    k.box(.7, .7, 9.4, s * span / 2, .25, 0, YELLOW).box(.4, .4, 5, s * span / 2, H * .55, 0, YELLOW);
    for (const z of [-4, 4]) k.box(.4, .5, .9, s * span / 2, 0, z, DARK);
  }
  for (const z of [-1.1, 1.1]) { k.box(span + 7, .3, .5, 0, H, z, YELLOW).box(span + 7, .3, .5, 0, H + 2, z, YELLOW); for (let i = 0; i < 16; i++) k.add(new THREE.BoxGeometry(.16, 2.6, .16).rotateZ(i % 2 ? .75 : -.75).translate(-span / 2 - 2.4 + (i + .5) * (span + 4.8) / 16, H + 1.15, z), YELLOW); }
  k.box(3, 1.3, 3, span * .18, H + 2.2, 0, 0xc9c9c2).box(1.6, 1.9, 1.6, -span / 2 + 1.6, H - 2, -2, 0xdfe2de).box(1.62, .8, 1.62, -span / 2 + 1.6, H - 1.3, -2, 0x26343b);
  for (const z of [-.5, .5]) k.box(.05, H * .55, .05, span * .18, H * .45, z, DARK); k.box(1, .8, 1, span * .18, H * .4, 0, RUST);
}
const girder = (k, L, x, y, z) => k.box(1.05, .22, L, x, y, z, CONC).box(.26, 1.7, L, x, y + .22, z, NEW).box(1.3, .24, L, x, y + 1.92, z, CONC);
function tpier(k, H) {
  k.box(4.6, 1.3, 4.6, 0, -.7, 0, 0xa59f92);
  k.add(new THREE.CylinderGeometry(1.05, 1.05, H - 1.2, 14).scale(1.25, 1, .85).translate(0, (H - 1.2) / 2 + .5, 0), NEW);
  // hammerhead, narrower below
  const s = new THREE.Shape([[-4.6, 1.7], [4.6, 1.7], [4.6, .9], [1.3, -.5], [-1.3, -.5], [-4.6, .9]].map(([a, b]) => new THREE.Vector2(a, b)));
  k.add(new THREE.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false }).translate(0, H - 1.2, -1), CONC);
  for (const x of [-3.6, -1.2, 1.2, 3.6]) k.box(.7, .22, .7, x, H + .5, 0, DARK);
}
function stump(k, H) {            // a pier under way, its bars standing free
  k.cyl(2.1, 2.1, -1, H, 0, 0, NEW, 18).cyl(3.2, 3.2, -1, .8, 0, 0, 0x9a9486, 18);
  for (let i = 0; i < 30; i++) { const a = i / 30 * Math.PI * 2; k.cyl(.035, .035, H, H + 3.6 + (i % 3) * .3, Math.cos(a) * 1.85, Math.sin(a) * 1.85, RUST, 4); }
  for (const y of [.9, 2.1]) k.add(new THREE.TorusGeometry(1.86, .04, 4, 22).rotateX(Math.PI / 2).translate(0, H + y, 0), RUST);
}
function crawler(k, reach, H) {   // lattice boom over +z
  k.box(1, 1.1, 6.4, -2, 0, 0, DARK).box(1, 1.1, 6.4, 2, 0, 0, DARK).box(3.4, 2.3, 6, 0, 1.2, -1, 0xc23a22).box(1.3, 1.7, 1.7, -1.6, 1.4, 2.2, 0xd9dcd8).box(3.6, 1.6, 1.2, 0, 1.5, -4.4, DARK);
  lattice(k, [0, 2.4, 1.6], [0, H, reach], 1.1, 0xc7a53a, 2.2);
  k.box(.05, H * .55, .05, 0, H * .45, reach, DARK).box(.5, .9, .5, 0, H * .42, reach, RUST);
}

export function setuYard(scene, W, terrain, { low = false } = {}) {
  const stats = { piers: 0, left: [] };
  const P = printSheet(1024, 160, (g, cell) => cell('board', 0, 0, 1024, 160, (w, h) => {
    g.fillStyle = '#1f7f8c'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2f4ef'; g.fillRect(0, 10, w, 5); g.fillRect(0, h - 15, w, 5);
    g.font = '800 54px "RXDeva","Noto Sans Devanagari","Kohinoor Devanagari",Arial,sans-serif'; g.fillText('नया गंगा पुल  ·  कार्य प्रगति पर है', w / 2, 58, w - 60);
    g.font = '700 40px Arial,sans-serif'; g.fillText('NEW 6 LANE GANGA BRIDGE  ·  WORK IN PROGRESS', w / 2, 116, w - 60);
    g.fillStyle = 'rgba(120,96,62,.16)'; for (let i = 0; i < 90; i++) g.fillRect(i * 197 % w, h * .5 + i * 31 % 70, 3 + i % 7, 40);
  }));
  const yard = { solid: [], print: [] }, X = 3664, Z = -4580, G = terrain.at(X, Z);
  const lay = (build, x, z, ox = 0, oz = 1, y = terrain.at(x, z)) => { const k = new LandmarkKit(); build(k); setDown(k, frame(x, z, ox, oz), y, yard); return y; };
  const solidBox = (x, z, hx, hz, h) => { W.addOBB(x, z, hx, hz, 0, terrain.at(x, z) - .3, h + .3); takeGround(W, frame(x, z, 0, 1), 0, 0, hx, hz, .3); };
  // ---- the casting yard. Rails, gantries, girders on their beds, containers, sheds, heaps.
  const rail = (x) => { for (let z = -4688; z < -4478; z += 14) lay((k) => k.box(.5, .24, 14, 0, -.06, 0, 0x8d877a).box(.09, .16, 14, 0, .18, 0, RUST), x, z + 7); };
  rail(3649); rail(3681);
  for (const z of [-4552, -4520]) { lay((k) => gantry(k, 32, 13.5), 3665, z); for (const x of [3649, 3681]) solidBox(x, z, .5, 4.7, 13); }
  for (const [x, z, n, L, up] of [[3656, -4500, 5, 30, 1], [3671, -4487, 6, 32, 0], [3672, -4576, 5, 30, 1], [3657, -4592, 5, 32, 0], [3670, -4648, 7, 32, 0], [3656, -4655, 4, 28, 0]]) {
    lay((k) => { for (let i = 0; i < n; i++) for (let j = 0; j <= up; j++) girder(k, L, (i - (n - 1) / 2) * 1.62, .3 + j * 2.45, 0); for (const z of [-L * .4, 0, L * .4]) { k.box(n * 1.62, .32, .5, 0, 0, z, 0x7c5a3a); if (up) k.box(n * 1.62, .28, .4, 0, 2.47, z, 0x7c5a3a); } }, x, z);
    solidBox(x, z, n * .81, L / 2, 2.4 + up * 2.4);
  }
  [[3643, -4662, 0xdfe2de], [3643, -4654.5, 0x2f6fa6], [3643, -4647, 0xdfe2de], [3643.5, -4612, 0xc8762a], [3643.5, -4604, 0x2f6fa6]].forEach(([x, z, c]) => { lay((k) => { k.box(2.5, 2.6, 6.1, 0, .1, 0, c); for (let i = 0; i < 14; i++) k.box(2.56, 2.3, .07, 0, .25, -2.85 + i * .44, c); k.box(.04, 1.9, .9, -1.29, .2, .6, 0x5a6064).box(.04, .8, 1, -1.29, 1.2, -1.4, 0x20292d); }, x, z); solidBox(x, z, 1.3, 3.1, 2.6); });
  for (const [r, h, x, z, c] of [[4.6, 2.6, 3690, -4668, 0xb59f73], [3.8, 2.1, 3691, -4658, 0x8b8880], [2.8, 1.5, 3692, -4622, 0xb59f73]]) { lay((k) => k.add(new THREE.ConeGeometry(r, h + .3, 13, 3).scale(1, 1, .85).translate(0, h / 2 - .15, 0), c), x, z); solidBox(x, z, r * .7, r * .6, h * .7); }
  for (let i = 0; i < 5; i++) lay((k) => { for (let j = 0; j < 9; j++) k.add(new THREE.CylinderGeometry(.05, .05, 11, 5).rotateX(Math.PI / 2).translate(-.45 + j * .11, .16 + (j % 3) * .09, 0), RUST); }, 3690, -4600 + i * 13);
  lay((k) => stump(k, 9.6), 3642, -4631); solidBox(3642, -4631, 2.4, 2.4, 13);
  lay((k) => crawler(k, 13, 24), 3690, -4540, -.9, .4); solidBox(3690, -4540, 2.8, 3.6, 3.4);
  // tower crane at the head of the site
  lay((k) => { k.box(5, 1, 5, 0, -.3, 0, 0xa59f92); lattice(k, [0, .6, 0], [0, 33, 0], 1.7, YELLOW); lattice(k, [0, 33.6, -11], [0, 33.6, 31], 1.2, YELLOW, 1.9); k.box(1.5, 1.7, 1.5, 1.4, 31.8, 1, 0xdfe2de).box(1.8, 2.4, 3, 0, 32.2, -10, CONC).cyl(.12, .05, 33.5, 39, 0, 0, YELLOW, 6).box(.05, 16, .05, 0, 17.6, 22, DARK).box(1.2, .8, .6, 0, 17, 22, RUST); }, 3687, -4690, .5, .86); solidBox(3687, -4690, 2.5, 2.5, 33);
  // hoarding on the land side, in sheets on posts, with a way in
  for (let z = -4694; z < -4478; z += 4.05) {
    if (Math.abs(z + 4568) < 4.5) continue;
    lay((k) => { k.box(.05, 2.45, 4, 0, .1, 0, (Math.round(z / 4) % 5) ? TEAL : 0x2b8f98); for (const v of [-1.9, 1.9]) k.box(.08, 2.7, .08, .07, -.2, v, STEEL); for (let v = -1.8; v < 2; v += .4) k.box(.07, 2.36, .05, 0, .14, v, 0x1b727e); }, 3636, z + 2);
    W.addOBB(3636, z + 2, .1, 2.03, 0, G - .4, 3);
  }
  for (const z of [-4660, -4600, -4515]) { const k = new LandmarkKit(); k.face(P.regions.board, 14, 2.18, 0, .24, .06); setDown(k, frame(3636, z, -1, 0), terrain.at(3636, z), yard); }
  // plain blocks from afar
  const plain = { solid: [], print: [] }, keep = yard; {
    const k = new LandmarkKit(); for (const z of [-4552, -4520]) { for (const s of [-1, 1]) k.box(.6, 13.5, 6, X + 1 + s * 16, 0, z, YELLOW); k.box(39, 2.2, 2.4, X + 1, 13.5, z, YELLOW); }
    for (const [x, z, w, h, l] of [[3656, -4500, 8, 4.8, 30], [3671, -4487, 9.6, 2.4, 32], [3672, -4576, 8, 4.8, 30], [3657, -4592, 8, 2.4, 32], [3670, -4648, 11, 2.4, 32]]) k.box(w, h, l, x, 0, z, CONC);
    k.box(.1, 2.5, 214, 3636, 0, -4586, TEAL).cyl(2.1, 2.1, 0, 9.6, 3642, -4631, NEW, 10).cyl(1.7, 1.7, 9.6, 13, 3642, -4631, RUST, 8).box(1.4, 33, 1.4, 3687, 0, -4690, YELLOW).box(1, 1, 42, 3692, 33, -4681, YELLOW);
    for (const g of k.solid) plain.solid.push(g.translate(0, G, 0));
  }
  nearGroup(scene, 'Ganga bridge yard', X, Z, 1900, [solidMesh(keep.solid, 'Ganga bridge yard'), printMesh(keep.print, 'Ganga bridge yard hoarding', P.material)], [solidMesh(plain.solid, 'Ganga bridge yard (far)', null, false)], low ? 170 : 300);

  // ---- T piers between the ramps. A pier goes where the ground is free and nothing passes over or beside it.
  const open = (x, z, r) => { const y = terrain.at(x, z); for (let i = 0; i < 9; i++) { const a = i * Math.PI / 4, q = i ? r : 0, u = x + Math.cos(a) * q, v = z + Math.sin(a) * q; if (Math.abs(W.groundAt(u, v) - y) > (i ? 5 : 2.5) || W.trafficSurfaceAt(u, v, 0, 1.2) || W.containsBuilding(u, v, 1) || W.overheadAt?.(u, v) != null) return false; for (let h = -8; h < 12; h += 2) if (W.trafficSurfaceAt(u, v, h, 1.2)) return false; } return true; };
  const piers = { solid: [], print: [] }, WIDE = 4.7;
  // Rows of piers, each row in the order of the new bridge. A pier only stands where it carries deck: a span is laid between two
  // neighbours if the air is free all the way, and a pier left without a span is not built.
  for (const row of [[[3466, -4676], [3479, -4703], [3489, -4731], [3500, -4757], [3513, -4780]], [[3541, -5018], [3527, -4995]], [[3531, -4886], [3543, -4862]]]) {
    const spots = row.map(([x, z]) => { for (let d = 0; d <= 9; d += 3) for (let i = 0; i < (d ? 8 : 1); i++) { const u = x + Math.cos(i * .785) * d, v = z + Math.sin(i * .785) * d; if (open(u, v, 5.4)) return [u, v]; } stats.left.push([x, z]); return null; });
    const foot = spots.map((p) => p && terrain.at(...p)), top = Math.max(...foot.filter((y) => y != null)) + 11.9, soffit = top + .72;
    const freeAir = (p, q) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]), tx = (q[0] - p[0]) / L, tz = (q[1] - p[1]) / L; if (L > 36) return false;
      for (let d = 0; d <= L; d += 2) for (const w of [-WIDE, 0, WIDE]) { const x = p[0] + tx * d + tz * w, z = p[1] + tz * d - tx * w; if (W.overheadAt?.(x, z) != null || terrain.at(x, z) > soffit - 3) return false; for (let y = soffit - 5.2; y < soffit + 6; y += 1.2) if (W.trafficSurfaceAt(x, z, y, .8)) return false; } return true; };
    const spans = spots.slice(1).map((q, i) => spots[i] && q && freeAir(spots[i], q));
    spots.forEach((p, i) => {
      if (!p || !spans[i - 1] && !spans[i]) return;
      const a = spans[i - 1] ? spots[i - 1] : p, c = spans[i] ? spots[i + 1] : p, k = new LandmarkKit(), F = frame(...p, c[0] - a[0], c[1] - a[1]), y = foot[i];
      tpier(k, top - y); setDown(k, F, y, piers); W.addOBB(...p, 1.5, 1.1, F.yaw, y - .5, top - y + 1); takeGround(W, F, 0, 0, 2.6, 2.6, .6); stats.piers++;
      if (!spans[i]) return;
      const L = Math.hypot(c[0] - p[0], c[1] - p[1]), D = frame((p[0] + c[0]) / 2, (p[1] + c[1]) / 2, c[0] - p[0], c[1] - p[1]), d = new LandmarkKit(), first = !spans[i - 1], last = !spans[i + 1];
      for (const x of [-3.6, -1.2, 1.2, 3.6]) girder(d, L - .1, x, 0, 0);
      for (const z of [-L / 2 + .5, 0, L / 2 - .5]) d.box(7.4, 1.5, .3, 0, .3, z, CONC);
      const from = -L / 2 - (first ? .9 : 0), to = L / 2 + (last ? .9 : 0), mid = (from + to) / 2, len = to - from;
      d.box(WIDE * 2, .24, len, 0, 2.16, mid, NEW);
      for (const e of [-1, 1]) { d.box(.24, .95, len, e * (WIDE - .14), 2.4, mid, CONC); for (let z = from + .4; z < to; z += 1.6) d.cyl(.015, .015, 3.35, 3.9, e * (WIDE - .14), z, RUST, 3); }
      // the open ends: bars of the next slab, and a barrier across
      for (const [e, z] of [[-1, from], [1, to]]) if (e < 0 ? first : last) { for (let x = -4.2; x <= 4.3; x += .6) d.box(.04, .04, .9, x, 2.26, z + e * .45, RUST); d.box(8.8, .3, .08, 0, 3.1, z - e * .5, YELLOW).box(8.8, .3, .08, 0, 2.6, z - e * .5, YELLOW); for (const x of [-4, 0, 4]) d.box(.1, 1.1, .1, x, 2.4, z - e * .58, STEEL); }
      setDown(d, D, soffit, piers); stats.spans = (stats.spans || 0) + 1;
      // for the trees (foliage-clearance.js): no crown comes up through these
      (W.newDecks ||= []).push({ x: D.x, z: D.z, tx: (c[0] - p[0]) / L, tz: (c[1] - p[1]) / L, half: L / 2 + 1, wide: WIDE, low: soffit });
    });
  }
  if (piers.solid.length) nearGroup(scene, 'Ganga bridge T piers', 3510, -4870, 1300, [solidMesh(piers.solid, 'Ganga bridge T piers')]);

  // ---- in the river: two piers in their steel rings and a crane on a barge
  const river = { solid: [], print: [] }, sea = -10.7;
  for (const [x, z, H] of [[3806, -4668, 9], [3925, -4648, 5], [4046, -4628, 2.4]]) { const k = new LandmarkKit(); k.cyl(7.5, 7.5, -4, 2.2, 0, 0, RUST, 24).cyl(6.9, 6.9, 2.1, 2.3, 0, 0, 0xb9b4a8, 24); if (H > 3) stump(k, H); setDown(k, frame(x, z, 0, 1), sea, river); W.addOBB(x, z, 6.6, 6.6, 0, sea - 6, H + 9); }
  { const k = new LandmarkKit(); k.box(13, 2, 30, 0, -.9, 0, 0x5c3a2a).box(13.2, .3, 30.2, 0, .9, 0, 0x7d7a70); const c = new LandmarkKit(); crawler(c, 15, 27); for (const g of c.solid) k.solid.push(g.translate(0, 1.2, 2)); k.box(3, 2.6, 5, 3, 1.2, -11, 0xdfe2de).box(3.1, .9, 3.6, 3, 2.3, -11, 0x26343b); setDown(k, frame(3842, -4690, .85, .5), sea, river); W.addOBB(3842, -4690, 6.5, 15, Math.atan2(.85, .5), sea - 2, 6); }
  nearGroup(scene, 'Ganga bridge river piers', 3900, -4650, 2300, [solidMesh(river.solid, 'Ganga bridge river piers')]);
  return stats;
}
