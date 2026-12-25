// The metro viaduct of Patna: the open Blue Line from the tunnel ramp east of Malahi Pakri to the depot, and the Red Line
// that is still being finished. The two tracks of a line lie 4.4 to 6 m apart in OpenStreetMap (25 Dec 2026), so both run
// on one deck and the line below is the middle between them. bridges-real.js lays it out with its own concrete.
// Estimates: 12 m from the ground to the rails (by eye, from pictures), the piers' spacing, the station fittings.
import * as THREE from 'three';
import { box, merge, paint } from '../core/geo.js';
import { printSheet } from './kurji-kit.js';

// The ways of the older map extract that this file replaces.
export const METRO_WAYS = new Set([1442310557, 1442310561, 1442330706, 1442330707, 1442330712, 1442330713]);

const BLUE = [[-2506.3, 1773.1], [-2602.4, 1760.2], [-2745.8, 1740.2], [-2872.7, 1724], [-2946.1, 1716.5], [-3012.6, 1714.7], [-3121.7, 1716.5], [-3185, 1715.3], [-3270.9, 1710.4], [-3329, 1709.4], [-3448, 1714.2], [-3487.3, 1717.5], [-3522.6, 1724.5], [-3556.9, 1735.1], [-3655.6, 1773.4], [-3764.8, 1806], [-3853, 1831.9], [-3878.2, 1839.1], [-3914.9, 1856.1], [-3934.3, 1880.1], [-3949.6, 1904.9], [-3961.7, 1939.4], [-3964.1, 1968.5], [-3962.1, 2006.5], [-3952.7, 2100.3], [-3940.4, 2246.2], [-3929.6, 2366.1], [-3913.9, 2532.8], [-3889.8, 2784.5], [-3884.8, 2839], [-3880.1, 2866.3], [-3857.2, 2967], [-3840.6, 3060.7], [-3839.2, 3366.4], [-3832.9, 4077.4], [-3831.5, 4106], [-3827, 4155.9], [-3820.3, 4225.9], [-3818.4, 4264.2], [-3818.1, 4620], [-3817.8, 4687.5], [-3817, 4759.2], [-3814.5, 4978.9], [-3821.7, 5027.3], [-3852.8, 5086.1], [-3880.5, 5111.5], [-3920.6, 5130.1], [-3989.4, 5135.7], [-4060.3, 5129.4], [-4108.4, 5119.7], [-4169.5, 5109.6], [-4459.7, 5063], [-4616.1, 5037.5], [-4753.6, 5016], [-4789.2, 5006.8], [-4857, 4988.6], [-4916.8, 4971.3], [-4991.4, 4948.6], [-5069.3, 4931], [-5110.1, 4933.3], [-5138, 4940], [-5156.5, 4948.2], [-5172.5, 4958], [-5187.9, 4970.2]];
const RED = [[-3908, -231.1], [-3914.2, -202.5], [-3919.6, -174.7], [-3927, -121.2], [-3962.3, 157.3], [-3988.5, 371.1], [-4012.5, 562.6], [-4029, 700.8], [-4032.1, 732.7], [-4032.6, 762.3], [-4031.9, 793.5], [-4020.9, 923.5], [-4015.8, 1168.3], [-4001.5, 1330.9], [-3975.3, 1617.6], [-3965.6, 1729.5], [-3951, 1894.4], [-3948.4, 1921.9], [-3921.2, 2220.1], [-3917.3, 2267.8], [-3892.7, 2530.5], [-3874, 2728.1], [-3869.4, 2775.1], [-3861.9, 2865.2]];
// The stations in service; Khemnichak is having its last fittings done.
const STATIONS = [['malahi', -2940.6, 1717, 'मलाही पकड़ी', 'MALAHI PAKRI'], ['khemni', -3929.6, 2366, 'खेमनीचक', 'KHEMNICHAK'], ['bhootnath', -3839.2, 3370, 'भूतनाथ', 'BHOOTNATH'], ['zero', -3817.8, 4693, 'जीरो माइल', 'ZERO MILE'], ['isbt', -4830, 4995.8, 'पाटलिपुत्र बस टर्मिनल', 'PATLIPUTRA BUS TERMINAL']];

const RAIL = 12, STEP = 12, HALF = 4.75, GIRDER = 2.05, WALL = 1.15, SPAN = 27;
const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
// Height of the rails over the ground at (x, z): the ramp down to the tunnel, and the Red Line lifted over the Blue one.
const blueRise = (x) => RAIL * Math.max(0, Math.min(1, (-2518 - x) / 262));
const redRise = (x, z) => 12.6 + 6.9 * smooth(1420, 1740, z) * (1 - smooth(2070, 2390, z));

function line(points) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
  curve.arcLengthDivisions = 1600;
  const n = Math.round(curve.getLength() / STEP), P = curve.getSpacedPoints(n);
  return P.map((p, i) => {
    const a = P[Math.max(0, i - 1)], b = P[Math.min(n, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z);
    return { x: p.x, z: p.z, tx: (b.x - a.x) / l, tz: (b.z - a.z) / l };
  });
}

export function metroViaduct({ T, obox, tAt, network, column, inMap, onNight, meshes, colors: { slab, girder, pier, dark } }) {
  const UP = [0, 1, 0], DOWN = [0, -1, 0], rail = new THREE.Color(0x6b6660), stats = { length: 0, piers: 0, portals: 0, missing: [] }, masts = [], stations = [], over = line(RED), under = line(BLUE);
  // The Red Line crosses the Blue one at a flat angle: none of its legs may come down on the lower deck or in a ticket hall,
  // and none of its frames may lie across the Blue Line's trains.
  const free = (points, x, z, room) => points !== RED || !under.some((p) => Math.hypot(p.x - x, p.z - z) < room) && !STATIONS.some(([, a, b]) => Math.hypot(a - x, b - z) < 38 && under.some((p) => Math.hypot(p.x - x, p.z - z) < 10.6 + room - HALF));
  const clear = (x, z, r, bottom, top) => network.check(x, z, r, bottom, top);
  const stand = (x, z, r, bottom, top) => network.support(x, z, r, bottom, top);
  for (const [points, rise] of [[BLUE, blueRise], [RED, redRise]]) {
    const L = line(points).map((p) => { const ground = tAt(p.x, p.z); return { ...p, ground, y: ground + rise(p.x, p.z) }; });
    let since = SPAN;
    for (let i = 0; i + 1 < L.length; i++) {
      const a = L[i], b = L[i + 1]; if (!inMap(a.x, a.z) || !inMap(b.x, b.z)) continue;
      const C = T.get(a.x, a.z, 'conc'), high = a.y - a.ground;
      const at = (q, u, v) => [q.x - q.tz * u, q.y + v, q.z + q.tx * u];
      const strip = (u0, v0, u1, v1, n, col) => { const N = n === UP || n === DOWN ? n : [-a.tz * n, 0, a.tx * n]; C.quad(at(a, u0, v0), at(a, u1, v1), at(b, u1, v1), at(b, u0, v0), N, null, col); };
      stats.length += Math.hypot(b.x - a.x, b.z - a.z);
      strip(-HALF, 0, HALF, 0, UP, slab);
      for (const track of [-2.4, 2.4]) for (const u of [-.75, .75]) strip(track + u - .16, .12, track + u + .16, .12, UP, rail);
      for (const s of [-1, 1]) {
        strip(s * HALF, -.35, s * HALF, WALL, s, girder); strip(s * (HALF - .22), 0, s * (HALF - .22), WALL, -s, girder); strip(s * (HALF - .22), WALL, s * HALF, WALL, UP, slab);
        if (high > 3.2) { strip(s * HALF, -.35, s * 2.9, -.6, DOWN, dark); strip(s * 2.9, -.6, s * 2.1, -GIRDER, s, girder); }
        else { const foot = a.ground - .3 - a.y; strip(s * HALF, foot, s * HALF, -.35, s, girder); }   // the ramp's retaining walls
      }
      if (high > 3.2) strip(-2.1, -GIRDER, 2.1, -GIRDER, DOWN, dark);
      const first = i === 0 || !inMap(L[i - 1].x, L[i - 1].z), last = i + 2 === L.length || !inMap(L[i + 2].x, L[i + 2].z);
      for (const [on, q, s] of [[first, a, -1], [last, b, 1]]) if (on) obox(C, q.x + q.tx * s * .1, q.z + q.tz * s * .1, q.tx, q.tz, .12, HALF, q.y - GIRDER, q.y + WALL, girder);
      if (high <= 3.2) { column(a.x + a.tx * STEP / 2, a.z + a.tz * STEP / 2, STEP / 2 + .1, HALF, a.tx, a.tz, a.ground - .3, a.y + WALL); continue; }
      if (i % 4 === 0) masts.push([a, HALF - .5], [a, .5 - HALF]);
      since += STEP;
      if (since < SPAN) continue;
      // One pier under the middle of the deck; where a carriageway runs there, beside it, and else a frame across the road.
      const top = a.y - GIRDER, foot = a.ground - .4, spot = (s, u) => [a.x + a.tx * s - a.tz * u, a.z + a.tz * s + a.tx * u];
      let done = false;
      for (const u of [0, 1.1, -1.1, 2.2, -2.2, 3.2, -3.2]) {
        for (const s of [0, 3, -3, 6]) {
          const [x, z] = spot(s, u); if (!clear(x, z, 1.35, foot, top - 1.7) || !free(points, x, z, HALF + 1.9)) continue;
          stand(x, z, 1.35, foot, top - 1.7);
          const [cx, cz] = spot(s, u / 2), half = 2.7 + Math.abs(u) / 2;
          obox(C, x, z, a.tx, a.tz, .95, 1.15, foot, top - 1.6, pier); obox(C, cx, cz, a.tx, a.tz, 1.05, half, top - 1.7, top, pier, u ? 1 : .55);
          column(x, z, .95, 1.15, a.tx, a.tz, foot, top - 1.6); stats.piers++; done = true; break;
        }
        if (done) break;
      }
      for (const s of done ? [] : [0, 4, -4, 8]) {
        const leg = (sign) => { for (let u = 4; u <= 15; u += .5) if (clear(...spot(s, u * sign), 1.05, foot, top) && free(points, ...spot(s, u * sign), HALF + 1.5)) return u * sign; return null; };
        const l = leg(-1), r = leg(1); if (l === null || r === null || !free(points, ...spot(s, l / 2), HALF + 1.2) || !free(points, ...spot(s, r / 2), HALF + 1.2) || !free(points, ...spot(s, 0), HALF + 1.2)) continue;
        for (const u of [l, r]) { const [x, z] = spot(s, u); stand(x, z, 1.05, foot, top - 1.6); obox(C, x, z, a.tx, a.tz, .85, .85, foot, top - 1.5, pier); column(x, z, .85, .85, a.tx, a.tz, foot, top - 1.5); }
        const [x, z] = spot(s, (l + r) / 2); obox(C, x, z, a.tx, a.tz, 1, (r - l) / 2 + .9, top - 1.6, top, pier);
        stats.portals++; done = true; break;
      }
      if (done) since = 0; else if (since > SPAN * 2.4) { stats.missing.push([Math.round(a.x), Math.round(a.z), Math.round(since)]); }
    }
    if (points === BLUE) for (const S of STATIONS) {
      const q = L.reduce((m, p) => Math.hypot(p.x - S[1], p.z - S[2]) < Math.hypot(m.x - S[1], m.z - S[2]) ? p : m);
      if (inMap(q.x, q.z)) stations.push([S, q]);
    }
  }
  // Twin rows of masts with a cantilever over each track.
  const m = new THREE.Matrix4(), mast = merge([paint(box(.2, 6.2, .2, 0, 3.1, 0), 0x8d9397), paint(box(2.5, .09, .09, -1.25, 5.5, 0), 0x7b8185), paint(box(2.2, .06, .06, -1.1, 4.75, 0), 0x7b8185), paint(box(.5, .12, .12, -.3, 5.1, 0), 0x6d4a36)]);
  const iron = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, metalness: .3 });
  // none inside a station, and none under the Red Line's deck, which passes lower than a mast is tall
  const mounted = masts.filter(([q]) => !over.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 11 && redRise(p.x, p.z) - (q.y - q.ground) > 3) && !stations.some(([, s]) => Math.hypot(s.x - q.x, s.z - q.z) < 78));
  // one mesh per kilometre, so the camera's view can leave most of them out
  const rows = new Map(); for (const e of mounted) { const k = Math.round(e[0].x / 900) + ':' + Math.round(e[0].z / 900); if (!rows.has(k)) rows.set(k, []); rows.get(k).push(e); }
  for (const list of rows.values()) {
    const mesh = new THREE.InstancedMesh(mast, iron, list.length); mesh.name = 'Metro overhead masts';
    list.forEach(([q, u], i) => mesh.setMatrixAt(i, m.makeRotationY(Math.atan2(q.tx, q.tz) + (u > 0 ? Math.PI : 0)).setPosition(q.x - q.tz * u, q.y, q.z + q.tx * u)));
    mesh.computeBoundingSphere(); meshes.push(mesh);
  }
  if (stations.length) meshes.push(...stationMeshes(stations, { clear, stand, column, onNight }));
  stats.masts = mounted.length; stats.stations = stations.length;
  return stats;
}

// One station: two side platforms over a ticket hall that hangs under the deck, and the arched blue roof with its two white
// strips. All stations share one shape (local z along the track, y = 0 at the rails).
function stationMeshes(stations, { clear, stand, column, onNight }) {
  const HL = 69, W0 = HALF, W1 = 10.4, CREAM = 0xd9d6cc, GREY = 0xa9a69d, SKY = 0x2f86bd, RIB = 0x2a5f8d, WHITE = 0xeef0ee, parts = [], roof = [];
  const add = (g, c) => parts.push(paint(g, c));
  for (const s of [-1, 1]) {
    const mid = s * (W0 + W1) / 2, w = W1 - W0;
    add(box(w, .5, HL * 2, mid, .85, 0), GREY); add(box(.35, .06, HL * 2 - 2, s * (W0 + .45), 1.13, 0), 0xe3b52c);
    add(box(.25, 2.1, HL * 2, s * W1, 1.9, 0), CREAM); add(box(.3, .5, HL * 2, s * (W1 + .03), 2.7, 0), SKY);
    for (let z = -HL + 6; z < HL; z += 9) { add(box(.32, 3.6, .32, s * (W1 - .3), 4.3, z), RIB); add(box(2.6, .1, .45, mid, 1.55, z + 4), 0x4d6675); }
    // the ticket hall's glazed long side
    add(box(.2, 3.3, 64, s * (W1 - .2), -3.55, 0), 0x3d5563); for (let z = -32; z <= 32; z += 4) add(box(.3, 3.4, .22, s * (W1 - .2), -3.55, z), WHITE);
    add(box(.4, .9, 66, s * W1, -1.45, 0), CREAM); add(box(.4, .7, 66, s * W1, -5.45, 0), CREAM);
  }
  add(box(W1 * 2, .5, 66, 0, -5.6, 0), GREY); add(box(W1 * 2, .4, 66, 0, -1.0 - GIRDER, 0), GREY);
  for (const s of [-1, 1]) add(box(W1 * 2, 4.2, .3, 0, -3.5, s * 33), CREAM);
  const N = 14, R0 = 12.1, base = 5.6, rise = 5.4, arc = (k) => { const a = Math.PI * (1 - k / N); return [Math.cos(a) * R0, base + Math.sin(a) ** .8 * rise]; };
  for (let k = 0; k < N; k++) {
    const [x0, y0] = arc(k), [x1, y1] = arc(k + 1), g = new THREE.BufferGeometry(), z0 = -HL - 1.5, z1 = HL + 1.5;
    g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y0, z0, x0, y0, z1, x1, y1, z1, x0, y0, z0, x1, y1, z1, x1, y1, z0], 3)); g.computeVertexNormals();
    roof.push(paint(g, k === 5 || k === 8 ? WHITE : SKY));
    for (let z = -HL; z <= HL; z += 11.5) { const l = Math.hypot(x1 - x0, y1 - y0); add(box(l + .1, .34, .26).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2 - .24, z), RIB); }
  }
  const m = new THREE.Matrix4(), place = (mesh) => { stations.forEach(([, q], i) => mesh.setMatrixAt(i, m.makeRotationY(Math.atan2(q.tx, q.tz)).setPosition(q.x, q.y, q.z))); mesh.computeBoundingSphere(); mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'Metro stations'; return mesh; };
  const body = place(new THREE.InstancedMesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), stations.length));
  const sheet = place(new THREE.InstancedMesh(merge(roof), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, metalness: .15, side: THREE.DoubleSide }), stations.length));
  // legs of the hall, wherever the road leaves room for one
  const legs = [], leg = paint(box(1.1, 1, 1.1, 0, .5, 0), 0xa29c90);
  for (const [, q] of stations) for (const s of [-1, 1]) for (let z = -30; z <= 30; z += 12) {
    const u = s * (W1 - 1.2), x = q.x - q.tz * u + q.tx * z, w = q.z + q.tx * u + q.tz * z, top = q.y - 5.8;
    if (!clear(x, w, .9, q.ground - .4, top)) continue;
    stand(x, w, .9, q.ground - .4, top); column(x, w, .55, .55, q.tx, q.tz, q.ground - .4, top); legs.push([x, w, q, top]);
  }
  const posts = new THREE.InstancedMesh(leg, body.material, Math.max(1, legs.length)); posts.count = legs.length; posts.name = 'Metro station legs'; posts.castShadow = true;
  legs.forEach(([x, z, q, top], i) => posts.setMatrixAt(i, m.makeRotationY(Math.atan2(q.tx, q.tz)).scale(new THREE.Vector3(1, top - q.ground + .4, 1)).setPosition(x, q.ground - .4, z))); posts.computeBoundingSphere();
  // the names, on both long sides and over both ends
  const S = printSheet(1024, 768, (g, cell) => { cell('glass', 0, 640, 512, 128, (w, h) => { g.fillStyle = '#6d858f'; g.fillRect(0, 0, w, h); }); cell('tube', 512, 640, 512, 128, (w, h) => { g.fillStyle = '#eef2f0'; g.fillRect(0, 0, w, h); }); stations.forEach(([[id, , , hi, en]], i) => cell(id, 0, i * 128, 1024, 128, (w, h) => {
    g.fillStyle = '#1d4f86'; g.fillRect(0, 0, w, h); g.fillStyle = '#f4f5f1'; g.font = 'bold 58px "Kohinoor Devanagari", sans-serif'; g.fillText(hi, w * .27, h * .54, w * .48); g.font = 'bold 46px Arial'; g.fillText(en, w * .75, h * .53, w * .46);
  })); });
  const names = [];
  for (const [[id], q] of stations) {
    const yaw = Math.atan2(q.tx, q.tz), [u0, v0, u1, v1] = S.regions[id];
    // the hall's panes and the tubes under the roof share the names' sheet, so they light up after dark with them
    const lit = (g, region) => { const [a, b, c, d] = S.regions[region], uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (a + c) / 2, (b + d) / 2); names.push(g.toNonIndexed().rotateY(yaw).translate(q.x, q.y, q.z)); };
    for (const s of [-1, 1]) {
      for (let z = -30; z <= 30; z += 4) if (Math.abs(z) > 9) lit(new THREE.PlaneGeometry(3.5, 2.5).rotateY(s * Math.PI / 2).translate(s * (W1 - .06), -3.55, z), 'glass');
      for (let z = -HL + 5; z < HL; z += 9) lit(new THREE.PlaneGeometry(.16, 4).rotateX(Math.PI / 2).translate(s * 7.4, 8.1, z), 'tube');
    }
    for (const [turn, out, w, h, y] of [[Math.PI / 2, W1 + .28, 17, 2.1, -3.5], [-Math.PI / 2, W1 + .28, 17, 2.1, -3.5], [0, 33.25, 13, 1.6, -3.4], [Math.PI, 33.25, 13, 1.6, -3.4]]) {
      const g = new THREE.PlaneGeometry(w, h).toNonIndexed(), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
      names.push(g.translate(0, y, out).rotateY(turn + yaw).translate(q.x, q.y, q.z));
    }
  }
  Object.assign(S.material, { emissive: new THREE.Color(0xffffff), emissiveMap: S.map, emissiveIntensity: 0 }); onNight((n) => { S.material.emissiveIntensity = n * .55; });
  const boards = new THREE.Mesh(merge(names), S.material); boards.name = 'Metro station names'; boards.geometry.computeBoundingSphere();
  return [body, sheet, posts, boards];
}
