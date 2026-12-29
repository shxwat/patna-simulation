// The numbered gates of Digha and the earth lanes that lead from them below the Ganga Path to the river.
//
// verified: the gates are the numbered openings of the 1976 Patna Town Protection flood wall (Amar Ujala; ETV Bharat on
//   the wall "at 93 gate"); numbers fall going east: 93, 88, 83, then Kurji (district inspection list); Gate 93 opposite
//   25.6451 N 85.0962 E; vehicles for the Gate 83, 88 and 93 ghats pass below the Ganga Path; the ghat boards with their
//   wording and colours (video, October 2025); lane 88: a grey concrete lane between a white wall and brick houses, then
//   bare earth.
// approx: no photograph of the wall at Gates 83 to 87 was found, so the piers here are plain cement
//   ones and the painted number is ours (Gates 83 to 87; from Gate 88 west the wall itself stands, digha-flood-wall.js); which lane carries which number, apart from 93, follows the order of the lanes between the fixed points.
import * as THREE from 'three';
import { soilMaterial } from '../render/ground-pbr.js';
import { streetWidth } from './network.js';
import { SHEET, LandmarkKit, frame, placeParts } from './kurji-kit.js';

// number, where its lane leaves the road
export const GATES = [[83, 2518, -3710], [86, 2677, -3979], [87, 2698, -4021], [88, 2709, -4067], [89, 2728, -4109], [90, 2754, -4190],
  [92, 2790, -4302], [93, 2806, -4383], [94, 2829, -4453], [95, 2837, -4494], [96, 2847, -4570]];
// earth tracks: from the end of a mapped lane to the city mouth of an underpass; the rest is laid out from the underpass
const TRACKS = [
  { to: 'gate-83', width: 5.6, pts: [[2641, -3642], [2668, -3639], [2696, -3622], [2712, -3607], [2768, -3580]], more: [{ width: 4.6, pts: [[2712, -3482], [2723, -3495], [2731, -3511], [2768, -3551]] }] },
  { to: 'gate-88', width: 6, pts: [[2951, -3935], [2972, -3915], [3006, -3884]], more: [] },
  { to: 'gate-93', width: 6, pts: [[3185, -4275], [3212, -4262], [3262, -4238], [3308, -4215]], more: [{ width: 4.2, pts: [[3207, -4316], [3214, -4304], [3257, -4282], [3290, -4240]] }] },
];

function smooth(points, step = 2) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  return curve.getSpacedPoints(Math.max(4, Math.round(curve.getLength() / step))).map((p) => [p.x, p.z]);
}

function ribbon(W, terrain, points, width, skip, out) {
  let previous = null;
  for (let i = 0; i < points.length; i++) {
    const [x, z] = points[i], [ax, az] = points[Math.max(0, i - 1)], [bx, bz] = points[Math.min(points.length - 1, i + 1)];
    if (skip(x, z)) { previous = null; continue; }
    const l = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / l, nz = (ax - bx) / l, base = out.p.length / 3;
    const wl = width / 2 * (1 + .11 * Math.sin(i * .31) + .05 * Math.sin(i * .83)), wr = width / 2 * (1 + .11 * Math.sin(i * .27 + 2) + .05 * Math.sin(i * .71));
    for (let j = 0; j <= 6; j++) {
      const t = [0, .16, .3, .5, .7, .84, 1][j], w = -wl + (wl + wr) * t, px = x + nx * w, pz = z + nz * w;
      // two shallow wheel ruts, the rim let into the ground
      const rut = j === 2 || j === 4 ? .012 : 0, rim = j === 0 || j === 6 ? .03 : 0;
      out.p.push(px, terrain.at(px, pz) + .045 - rut - rim, pz); out.uv.push(t, i * .4);
      out.c.push(1, 1, 1, (j === 0 || j === 6 ? 0 : 1) * (i === 0 || i === points.length - 1 ? 0 : 1));   // trodden edges run out into the ground
      if (previous !== null && j) { const a = previous + j - 1, b = base + j - 1; out.i.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    previous = base;
  }
}

function signSheet() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1024 * SHEET.k;
  const g = canvas.getContext('2d'), R = {}, deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif';
  g.scale(SHEET.k, SHEET.k);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const cell = (key, x, y, w, h, draw) => { R[key] = [(x + 1) / 1024, 1 - (y + h - 1) / 1024, (x + w - 1) / 1024, 1 - (y + 1) / 1024]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore(); };
  const text = (s, x, y, px, color, max, font = deva) => { g.font = `800 ${px}px ${font}`; g.fillStyle = color; g.fillText(s, x, y, max); };
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wear = (w, h, n) => { for (let k = 0; k < n; k++) { g.fillStyle = `rgba(120,108,88,${.1 + rnd() * .3})`; g.beginPath(); g.ellipse(rnd() * w, h * (.3 + rnd() * .7), 1 + rnd() * 7, 1 + rnd() * 3, rnd() * 3, 0, 7); g.fill(); } };
  GATES.forEach(([n], i) => cell('g' + n, i % 6 * 170, Math.floor(i / 6) * 170, 170, 170, (w, h) => {
    g.fillStyle = '#d9d4c4'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a32c22'; g.lineWidth = 5; g.strokeRect(7, 7, w - 14, h - 14);
    text('गेट नं०', w / 2, 42, 34, '#a32c22', w - 24); text(String(n), w / 2, 104, 82, '#1e2b4d', w - 24, 'Arial, sans-serif'); wear(w, h, 46);
  }));
  const palm = (x, y, s) => { g.strokeStyle = '#8a6a3a'; g.lineWidth = 4 * s; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 5 * s, y - 20 * s, x, y - 38 * s); g.stroke(); g.strokeStyle = '#3f9a47'; g.lineWidth = 5 * s; for (let k = 0; k < 6; k++) { const a = Math.PI * (1.02 + k * .19); g.beginPath(); g.moveTo(x, y - 38 * s); g.quadraticCurveTo(x + Math.cos(a) * 15 * s, y - 56 * s, x + Math.cos(a) * 28 * s, y - 40 * s + Math.sin(a) * 9 * s); g.stroke(); } };
  [83, 88, 93].forEach((n, i) => {
    cell('b' + n, i * 340, 344, 340, 170, (w, h) => {
      if (n === 83) {
        g.fillStyle = '#e8e38e'; g.fillRect(0, 0, w, h); for (let x = 30; x < w; x += 46) palm(x, h - 10, .62);
        g.fillStyle = '#c93a2b'; for (let x = 0; x < w; x += 12) g.fillRect(x, h - 8, 6, 8); g.fillStyle = '#3d8a48'; for (let x = 6; x < w; x += 12) g.fillRect(x, h - 8, 6, 8);
        text('पटना नगर निगम', w / 2, 30, 24, '#273a80', w - 90); text('गेट नं० - 83 घाट', w / 2, 84, 52, '#c0282b', w - 40);
      } else {
        g.fillStyle = '#eceae2'; g.fillRect(0, 0, w, h); text(`गेट नं० - ${n} घाट`, w / 2, 58, 54, '#b8272f', w - 26);
        g.fillStyle = '#232a63'; g.beginPath(); g.roundRect(20, 104, w - 40, 50, 8); g.fill(); text('पटना नगर निगम', w / 2, 131, 37, '#f1f1ee', w - 70);
      }
      wear(w, h, 14);
    });
    cell('d' + n, i * 340, 516, 340, 130, (w, h) => {
      g.fillStyle = '#1c3f77'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e8ebee'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
      text(`गेट नं० ${n} घाट`, w / 2 + 28, 44, 42, '#f3f5f7', w - 110); text(`GATE NO. ${n} GHAT`, w / 2 + 28, 93, 27, '#f3f5f7', w - 110, 'Arial, sans-serif');
      g.strokeStyle = '#f3f5f7'; g.lineWidth = 9; g.beginPath(); g.moveTo(42, 104); g.lineTo(42, 34); g.moveTo(24, 54); g.lineTo(42, 30); g.lineTo(60, 54); g.stroke();
    });
  });
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = SHEET.anisotropy;
  return { map: t, R };
}

export function kurjiGates(scene, W, terrain, material) {
  const { map, R } = signSheet(), print = new THREE.MeshStandardMaterial({ map, roughness: .7 });
  const stats = { gates: [], tracks: 0, boards: 0 }, reach = [];
  // ---- earth tracks
  const soil = soilMaterial({ grass: .05, damp: .3, paths: 1, color: 0xeed2ae, key: 'bankTrack', polygonOffset: true });
  soil.color.setRGB(1.4, 1.36, 1.08); soil.transparent = true; soil.depthWrite = false; soil.vertexColors = true;   // light, sun-dried river soil
  const onStreet = (x, z) => W.streetCls(x, z, -.3) >= 0;
  for (const T of TRACKS) {
    const o = W.underpass?.list.find((u) => u.id === T.to);
    if (!o) continue;
    const at = (u, w = 0) => [o.x + o.nx * u + o.nz * w, o.z + o.nz * u - o.nx * w], out = { p: [], uv: [], c: [], i: [] };
    const inside = (x, z) => { const u = (x - o.x) * o.nx + (z - o.z) * o.nz; return u > o.city + .5 && u < o.river - .5 && Math.abs((x - o.x) * o.nz - (z - o.z) * o.nx) < 9; };
    const lay = (pts, width) => {
      const line = smooth(pts);
      ribbon(W, terrain, line, width, (x, z) => inside(x, z) || onStreet(x, z) || W.containsBuilding(x, z, .4), out);
      for (const [x, z] of line) reach.push([x, z, width / 2 + .7]);
    };
    lay([...T.pts, at(o.cityToe - 9), at(o.cityToe - 1), at(o.city + 2.2)], T.width);
    for (const m of T.more) lay([...m.pts, at(o.cityToe - 7, m.pts[0][1] > T.pts[0][1] ? -3 : 3), at(o.cityToe + 1)], m.width);
    // river side: over the bank road, then fanning out on the sand
    lay([at(o.river - 2.2), at(o.riverToe + 2), at(o.riverToe + 40), at(o.riverToe + 95, 8), at(o.riverToe + 150, 4)], T.width + .6);
    lay([at(o.riverToe + 16), at(o.riverToe + 42, -14), at(o.riverToe + 88, -46)], 4.4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(out.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(out.c, 4)); g.setIndex(out.i);
    g.computeVertexNormals(); g.computeBoundingSphere();
    const c = g.boundingSphere.center.clone(), m = new THREE.Mesh(g.translate(-c.x, -c.y, -c.z), soil), lod = new THREE.LOD();
    m.name = lod.name = 'earth lane ' + T.to; m.receiveShadow = true;
    lod.addLevel(m, 0); lod.addLevel(new THREE.Group(), 1100, .04); lod.position.copy(c); scene.add(lod);
    stats.tracks++;
    // the ghat's board on two rough poles where the track reaches the sand
    const n = +T.to.slice(5), [bx, bz] = at(o.riverToe + 104, -7), F = frame(bx, bz, -o.nx, -o.nz), k = new LandmarkKit();
    for (const s of [-1, 1]) k.cyl(.055, .045, -.5, 4.6, s * 1.42, 0, 0x6b4f35, 7);
    k.box(2.9, .05, .05, 0, 2.55, .03, 0x7a5b3c).box(2.9, .05, .05, 0, 4.1, .03, 0x7a5b3c);
    k.face(R['b' + n], 2.8, 1.45, 0, 2.62, .075).face(R['b' + n], 2.8, 1.45, 0, 2.62, -.03, { ry: Math.PI });
    placeParts(scene, { name: 'ghat board ' + n, F, y: terrain.at(bx, bz), groups: [[k.solid, material], [k.print, print]], range: 420, castPrint: true });
    for (const s of [-1, 1]) { const [x, z] = F.at(s * 1.42); W.addOBB(x, z, .07, .07, 0, terrain.at(x, z) - .3, 4.8); }
    stats.boards++;
  }
  reach.push(...W.kurjiGround || []);
  const cells = new Map(), cellOf = (x, z) => Math.floor(x / 8) * 100003 + Math.floor(z / 8);
  for (const p of reach) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const key = cellOf(p[0] + a * 8, p[1] + b * 8); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(p); }
  // bare earth: no grass, trees or parked things
  W.kucchaAt = (x, z, margin = 0) => { const list = cells.get(cellOf(x, z)); return !!list && list.some(([a, b, r]) => (a - x) ** 2 + (b - z) ** 2 < (r + Math.min(3, margin)) ** 2); };

  // ---- the gates on the main road
  const main = W.streets.filter((s) => !s.br && /^ashok rajpath$/i.test(s.name || ''));
  const kerb = (x, z) => {   // metres to its asphalt
    let best = Infinity;
    for (const s of main) for (let i = 1; i < s.pts.length; i++) {
      const [ax, az] = s.pts[i - 1], dx = s.pts[i][0] - ax, dz = s.pts[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z) - streetWidth(s) / 2);
    }
    return best;
  };
  for (const [n, gx, gz] of GATES) {
    let lane = null;
    for (const s of W.streets) {
      if (s.br || s.pts.length < 2) continue;
      for (const back of [false, true]) {
        const p = back ? s.pts[s.pts.length - 1] : s.pts[0]; if (Math.abs(p[0] - gx) > 14 || Math.abs(p[1] - gz) > 14 || /^ashok rajpath$/i.test(s.name || '')) continue;
        const q = back ? s.pts.at(-2) : s.pts[1], d = Math.hypot(p[0] - gx, p[1] - gz);
        if (d < 14 && q[0] > p[0] && (!lane || d < lane.d)) lane = { d, p, q, half: streetWidth(s) / 2 };
      }
    }
    if (!lane) { stats.gates.push([n, 'no lane']); continue; }
    const l = Math.hypot(lane.q[0] - lane.p[0], lane.q[1] - lane.p[1]), tx = (lane.q[0] - lane.p[0]) / l, tz = (lane.q[1] - lane.p[1]) / l;
    const free = (x, z, r) => !W.containsBuilding(x, z, r) && W.streetCls(x, z, r * .6) < 0 && !W.bounds(x, z, r, true, x, terrain.at(x, z));
    let made = 0;
    for (const side of [1, -1]) {
      // the first free place beside the lane, going in from the road; from Gate 88 west the flood wall has piers of its own
      for (let s = 6; s < 22 && made < 2 && !W.floodGates?.has(n); s += .5) {
        const off = side * (lane.half + .75), x = lane.p[0] + tx * s + tz * off, z = lane.p[1] + tz * s - tx * off;
        // clear of the kerb and of the line people walk along the main road
        if (!free(x, z, .42) || kerb(x, z) < 2) continue;
        // the front of the pier looks back to the road
        const F = frame(x, z, -tx, -tz), k = new LandmarkKit(), y = terrain.at(x, z);
        k.box(.52, 2.75, .46, 0, -.5, 0, 0x9f998c).box(.62, .12, .56, 0, 2.25, 0, 0xb1ab9d).box(.6, .62, .54, 0, -.5, 0, 0x8b8579);
        // the slot that takes the flood planks, on the lane's side
        k.box(.03, 2.05, .12, -side * -.262, .1, 0, 0x4d4a44);
        k.face(R['g' + n], .46, .46, 0, 1.45, .236).face(R['g' + n], .46, .46, 0, 1.45, -.236, { ry: Math.PI });
        placeParts(scene, { name: 'Gate No. ' + n, F, y, groups: [[k.solid, material], [k.print, print]], range: 260 });
        W.addOBB(x, z, .27, .25, F.yaw, y - .3, 2.7);
        made++;
        break;
      }
    }
    // a blue direction board where the lane goes through to the river
    if (R['d' + n]) for (const side of [1, -1]) {
      let done = false;
      for (let s = 5; s < 16 && !done; s += .5) {
        const off = side * (lane.half + 2.1), x = lane.p[0] + tx * s + tz * off, z = lane.p[1] + tz * s - tx * off;
        if (![[-.9, 0], [0, 0], [.9, 0]].every(([a]) => free(x + tz * a, z - tx * a, .3))) continue;
        const F = frame(x, z, -tx, -tz), k = new LandmarkKit(), y = terrain.at(x, z);
        for (const a of [-1, 1]) k.cyl(.035, .035, -.4, 2.9, a * .82, -.05, 0x7d8286, 7);
        k.box(1.86, .74, .03, 0, 2.12, -.02, 0x8b9094).face(R['d' + n], 1.8, .69, 0, 2.145, .002);
        placeParts(scene, { name: 'ghat direction ' + n, F, y, groups: [[k.solid, material], [k.print, print]], range: 240 });
        for (const a of [-1, 1]) { const [px, pz] = F.at(a * .82); W.addOBB(px, pz, .05, .05, 0, y - .3, 3.2); }
        done = true; stats.boards++;
      }
      if (done) break;
    }
    stats.gates.push([n, W.floodGates?.has(n) ? 'wall' : made]);
  }
  return stats;
}
