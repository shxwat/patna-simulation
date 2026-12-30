// Digha ghat below JP Setu: the earth ramp from the Ganga Path down to the sand, the two rows of carts along the lane,
// cars and motorcycles on the sand, the boats at the waterline.
//
// verified (rides of 22 Dec and 16 Oct 2026, aerial of 3 Mar 2026): the gap in the rail just east of the bridge where cars
//   turn onto the sand; two rows of carts along a dirt lane parallel to the bank; tea, momo and kabab carts with stacked
//   chairs; trampolines; cars and motorcycles parked near the piers; white, red and orange speedboats full of orange life
//   jackets, long wooden boats blue and green inside, some with a flat canopy; rough stones at the edge.
// approx: the ramp's slope (here the bank is 10 m high), every single place, counts and sizes. In the aerial the
//   rows run along the bank; there this map has its winter fields, so here they lead from the ramp to the boats.
import { parkedVehicle } from '../vehicles/vehicle.js';
import * as THREE from 'three';
import { A } from '../core/assets.js';
import { rng } from '../core/geo.js';
import { ENV } from '../env/env.js';
import { buildChowpati, stallLocal } from './chowpati.js';
import { bakeVehicle, recoat, soup, thin } from './digha-atal.js';
import { haatCrowd } from './kurji-haat-crowd.js';
import { LandmarkKit, frame, takeGround } from './kurji-kit.js';
import { CW_OUT } from './data.js';
import { PU0, PU1, PY } from './promenade.js';
import { blend, fadedTurf, nearGroup, patches, skin, solidMesh, tone, turfMaterial } from './setu-kit.js';

const LONG = 56, CREST = 4.6, SIDE = 1.35;           // the ramp: length, half width at the top, run per metre of fall
export const GAP = 6.3;                              // half width of the gap in the rail

// ---- the ramp. (l, w): metres out from the promenade's edge and along the road.
export function sandRamp(scene, W, terrain, P) {
  const foot = terrain.at(P.x + P.nx * LONG, P.z + P.nz * LONG) - .1, drop = PY - foot;
  // even fall, eased at both ends
  const ease = (t) => (t < .12 ? t * t / .24 : t > .88 ? .88 - (1 - t) ** 2 / .24 : t - .06) / .88;
  const top = (l) => PY - drop * ease(Math.max(0, Math.min(1, l / LONG)));
  const half = (l) => CREST + 1.7 * Math.max(0, 1 - Math.max(0, l) / 9);
  const local = (x, z) => [(x - P.x) * P.nx + (z - P.z) * P.nz, (x - P.x) * P.tx + (z - P.z) * P.tz];
  const height = (l, w) => top(l) - Math.max(0, Math.abs(w) - half(l)) / SIDE;
  const inside = (l, w) => l >= 0 && l <= LONG && Math.abs(w) < half(l) + SIDE * (top(l) + 10.6);
  const points = [], index = [], rows = 38, across = [-1, -.72, -.5, -.33, -.13, .13, .33, .5, .72, 1], cols = across.length + 4;
  // two worn tracks between the edges; f is the share of the half width
  const worn = (f) => Math.exp(-(((Math.abs(f) - .33) / .11) ** 2));
  for (let i = 0; i <= rows; i++) {
    const l = i / rows * LONG, h = half(l), t = top(l), out = SIDE * (t + 10.9);
    for (const w of [-h - out, -h - out * .5, ...across.map((a) => a * h), h + out * .5, h + out]) {
      const x = P.x + P.nx * l + P.tx * w, z = P.z + P.nz * l + P.tz * w, over = Math.abs(w) - h, n = patches(x * 2.1, z * 2.1);
      const track = worn(w / h);
      points.push([x, height(l, w) + (over > .1 ? 0 : (n - .5) * .05 - track * .04), z, over > .1 ? blend(tone('earth', .62), tone('grass', .9), n) : blend(tone('sand', .95 + .3 * Math.max(0, l / LONG - .55) / .45), tone('earth', .55), Math.min(1, track * (.62 + n * .5) + n * .16))]);
    }
    if (i) for (let j = 0; j + 1 < cols; j++) { const a = (i - 1) * cols + j, b = i * cols + j; index.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  // the way over the kerb and across the walk
  const base = points.length, depth = PU1 - CW_OUT;
  // earth heaped against the painted kerb, well over its edge
  for (const [l, y] of [[.02, PY + .02], [PU0 - PU1, PY + .025], [-depth - .07, PY + .025], [-depth - 1.05, .02]]) for (const a of across) { const w = a * (GAP - .3), x = P.x + P.nx * l + P.tx * w, z = P.z + P.nz * l + P.tz * w; points.push([x, y, z, blend(tone('sand', .85), tone('earth', .8), Math.min(1, patches(x * 3, z * 3) * .5 + worn(a) * .7))]); }
  for (let i = 0; i < 3; i++) for (let j = 0; j + 1 < across.length; j++) { const a = base + i * across.length + j, b = a + across.length; index.push(a, b, a + 1, a + 1, b, b + 1); }
  const g = skin(points, index);
  if (g.attributes.normal.getY(Math.floor(cols / 2)) < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]]; g.computeVertexNormals(); }
  const mesh = new THREE.Mesh(g, turfMaterial()); mesh.name = 'Digha ghat ramp'; mesh.receiveShadow = true; mesh.castShadow = false;
  // painted stones along both edges as far down as one is kept on the ramp
  const k = new LandmarkKit(); let last = 0;
  for (let l = 1.4; top(l) > -5.4; l += 2.6) { last = l; for (const s of [-1, 1]) { const w = s * (half(l) + .12), x = P.x + P.nx * l + P.tx * w, z = P.z + P.nz * l + P.tz * w; for (let n = 0; n < 3; n++) k.add(new THREE.CylinderGeometry(.13 - n * .008, .14 - n * .008, .24, 7).translate(x, top(l) - .02 + n * .24, z), n % 2 ? 0x232322 : 0xd6d3c8); W.addOBB(x, z, .13, .13, 0, top(l) - .3, 1); } }
  nearGroup(scene, 'Digha ghat ramp', P.x, P.z, 900, [mesh, solidMesh(k.solid, 'Digha ghat ramp stones')]);

  // ---- what stands and drives there
  const gate = W.river.gateAt; W.river.gateAt = (x, z) => { const [l, w] = local(x, z); return l > -9 && l < LONG && Math.abs(w) < GAP + (l > 0 ? SIDE * 11 : 0) ? true : gate(x, z); };
  const ground = W.groundAt; W.groundAt = (x, z) => { const [l, w] = local(x, z); if (l < 0 || !inside(l, w)) return ground(x, z); return Math.max(ground(x, z), height(l, w)); };
  const bounds = W.bounds;
  W.bounds = (x, z, r, onFoot, prevX, y = 0) => {
    const [l, w] = local(x, z);
    if (l > -depth - 1.5 && l < LONG + 1 && Math.abs(w) < 26) {
      const limit = (l < 0 ? GAP : half(l)) - r - .05, over = Math.abs(w) - limit, back = { x: -P.tx * Math.sign(w) * over, z: -P.tz * Math.sign(w) * over };
      if (l < 0) { if (y > -1.2 && over <= 0) return null; if (y > -1.2 && over < 1.6 && l > -depth + .4) return back; }
      else if (y > -5 && Math.abs(y - top(l)) < 1.6 && over < 2.2) return over <= 0 ? null : back;
      else if (inside(l, w) && Math.abs(y - height(l, w)) < 1.6) return null;
    }
    return bounds(x, z, r, onFoot, prevX, y);
  };
  for (let l = 14; l < LONG; l += 8) takeGround(W, frame(P.x + P.nx * l, P.z + P.nz * l, P.nx, P.nz), 0, 0, 5, 4, .5);
  return { way: [P.x + P.nx * LONG, P.z + P.nz * LONG, P.nx, P.nz], foot: [Math.round(P.x + P.nx * LONG), Math.round(P.z + P.nz * LONG)], drop: +drop.toFixed(1), stones: last };
}

// ---- the carts. chowpati.js draws them with its own shapes, boards and bulbs.
const FRONT = ['chai', 'momos', 'litti', 'chai', 'golgappa', 'chowmein', 'chai', 'chaat', 'momos', 'kulfi', 'bhutta', 'chai', 'coconut', 'litti', 'icecream', 'chowmein'];
export function cartRows(scene, W, terrain, extra, { low = false, way = null } = {}) {
  const R = rng(2231), A0 = [3641, -4350], dir = [.86, .51], out = [.51, -.86], stalls = [...extra], chairs = [], extras = [], people = [], blocked = [];
  const free = (x, z, r) => Math.abs(W.groundAt(x, z) - terrain.at(x, z)) < .05 && !W.bounds(x, z, r, true, x, terrain.at(x, z)) && !W.containsBuilding(x, z, r) && !W.near(z).some((o) => Math.hypot(o.x - x, o.z - z) < r + Math.hypot(Math.min(o.hw, 3), Math.min(o.hl, 3)));
  const spot = (a, d) => [A0[0] + dir[0] * a + out[0] * d, A0[1] + dir[1] * a + out[1] * d];
  let n = 0;
  for (const side of [-1, 1]) for (let a = side > 0 ? 0 : 2.5; a < 84; ) {
    const [x, z] = spot(a, side * (4.5 + R() * .5)), model = FRONT[n++ % FRONT.length], back = [out[0] * side, out[1] * side], y = terrain.at(x, z);
    if (!free(x, z, 1.7)) { a += 2; blocked.push([Math.round(x), Math.round(z)]); continue; }
    const st = { x, z, y, th: Math.atan2(-back[1], back[0]) + (R() - .5) * .12, model, half: 1.3 };
    stalls.push(st);
    const o = stallLocal(st, -.35, 0); W.addOBB(o.x, o.z, .5, 1.28, st.th, y, 2.5);
    takeGround(W, frame(x, z, -back[0], -back[1]), 0, 0, 1.4, 1.3, .2);
    people.push({ x, z, y, nx: -back[0], nz: -back[1], yaw: Math.atan2(-back[0], -back[1]), seed: n, open: true });
    // tables behind the seated ones, chairs stacked beside the others
    const put = (da, dd, turn, more = {}) => { const [cx, cz] = spot(a + da, side * (4.7 + dd)); chairs.push({ x: cx, y: terrain.at(cx, cz) + (more.up || 0), z: cz, yaw: turn, ...more }); return [cx, cz]; };
    const color = [0xc8201c, 0xe07a1c, 0x2a8a3a][Math.floor(R() * 3)];
    if (/chai|momos|litti|chowmein/.test(model)) {
      const [tx, tz] = put(.2, 3.4, Math.atan2(dir[0], dir[1]), { table: true });
      for (const [da, dd] of [[-.85, 0], [.85, 0], [0, .85], [0, -.8]]) if (R() < .8) put(.2 + da, 3.4 + dd, 0, { col: color });
      for (const c of chairs.slice(-4)) if (!c.table && Math.hypot(c.x - tx, c.z - tz) < 1.4) c.yaw = Math.atan2(tx - c.x, tz - c.z);
      W.addOBB(tx, tz, .95, .95, Math.atan2(dir[0], dir[1]), y, .9);
      const [sx, sz] = put(1.75, .9, R() * 6, { col: color }), many = 4 + Math.floor(R() * 5);
      for (let i = 1; i < many; i++) chairs.push({ ...chairs.at(-1), up: 0, y: terrain.at(sx, sz) + i * .085 });
      W.addOBB(sx, sz, .26, .26, 0, y, 1.3);
    }
    a += 3.9 + (R() < .22 ? 3.5 : 0) + R() * .9;
  }
  // the children's corner past the end of the rows
  for (const [kind, a, d, r, more] of [['trampoline', 91, -8, 1.75, {}], ['trampoline', 96, -8.5, 1.75, {}], ['swing', 93, 8, 1.9, { label: 'rides', bo: [-1.9, 2.4, 0] }]]) {
    const [x, z] = spot(a, d), y = terrain.at(x, z); if (!free(x, z, r)) continue;
    extras.push({ kind, x, y, z, yaw: Math.atan2(out[1], -out[0]) * -1, ...more }); W.addOBB(x, z, r, r, 0, y, 2.5);
  }
  // The rows' keepers and customers, like those of the Digha Haat.
  const crowd = haatCrowd(W, people, { low }), before = W.haatCrowd;
  W.haatCrowd = { stream(...a) { before?.stream(...a); const h = ENV.driven ? ENV.time.ist.hour : 16, open = h > 7.5 && h < 23.2; for (const p of people) p.open = open; crowd.stream(...a); } };
  // chowpati.js hangs its streaming on the promenade's: that exists only once the roadside life has been laid out
  let night = 0, built = false; W.nightSet.push((v) => { night = v; });
  const city = W.cityUpdate;
  W.cityUpdate = (camera) => {
    city?.(camera);
    if (built || !W._chowStream) return;
    built = true; const lit = W.nightSet.length;
    buildChowpati(scene, W, { stalls, chairs, extras }, { low });
    for (const f of W.nightSet.slice(lit)) f(night);
  };
  // the lane between the rows, worn dark by feet and tyres
  const points = [], index = [], steps = 40, width = [-3.1, -1.6, 0, 1.6, 3.1];
  for (let i = 0; i <= steps; i++) width.forEach((d, j) => {
    const [x, z] = spot(-9 + i / steps * 106, d + Math.sin(i * .5) * .5), n = patches(x * 3, z * 3), q = i * 5 + j;
    points.push([x, terrain.at(x, z) + .035, z, [...blend(tone('sand', .82), tone('earth', .85), .3 + n * .5), i && i < steps && Math.abs(d) < 3 ? .85 : 0]]);
    if (i && j) index.push(q - 6, q - 5, q - 1, q - 5, q, q - 1);
    if (!(i % 2) && !d) takeGround(W, frame(x, z, ...dir), 0, 0, 2.6, 2.6, .2);
  });
  // two wheel tracks from the foot of the ramp over to the lane
  if (way) {
    const [ex, ez] = spot(-3, 0), [ax, az, nx, nz] = way, from = [ax - nx * 5, az - nz * 5], bend = [ax + nx * 6, az + nz * 6], n = 18, base = points.length, wide = [-2.7, -2.05, -1.5, -.95, 0, .95, 1.5, 2.05, 2.7], m = wide.length;
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = 1 - t, px = q * q * from[0] + 2 * q * t * bend[0] + t * t * ex, pz = q * q * from[1] + 2 * q * t * bend[1] + t * t * ez;
      let dx = q * (bend[0] - from[0]) + t * (ex - bend[0]), dz = q * (bend[1] - from[1]) + t * (ez - bend[1]); const L = Math.hypot(dx, dz); dx /= L; dz /= L;
      wide.forEach((d, j) => {
        const x = px + dz * d, z = pz - dx * d, f = patches(x * 3, z * 3), wheel = j === 2 || j === 6;
        points.push([x, W.groundAt(x, z) + .04, z, [...blend(tone('sand', .85), tone('earth', .55), wheel ? .55 + f * .45 : .3), i && i < n && j && j < m - 1 ? (wheel ? .8 : .22) : 0]]);
        if (i && j) { const a = base + i * m + j; index.push(a - m - 1, a - m, a - 1, a - m, a, a - 1); }
      });
    }
  }
  const g = skin(points, index);
  if (g.attributes.normal.getY(12) < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]]; g.computeVertexNormals(); }
  const lane = new THREE.Mesh(g, fadedTurf()); lane.renderOrder = 1; lane.name = 'Digha ghat lane'; lane.receiveShadow = true;
  nearGroup(scene, 'Digha ghat lane', ...spot(44, 0), 520, [lane]);
  return { stalls: stalls.length, chairs: chairs.length, blocked: blocked.length };
}

// ---- cars and motorcycles on the sand
const CARS = [['Swift', 'hatch'], ['Bolero', 'suv'], ['Alto', 'hatch'], ['Ertiga', 'sedan'], ['Auto', 'auto'], ['Scorpio', 'suv'], ['Baleno', 'hatch'], ['Erick', 'auto'], ['Creta', 'sedan'], ['Swift', 'hatch'], ['Eeco', 'hatch']];
export function sandParking(scene, W, terrain, { low = false } = {}) {
  const R = rng(905), stats = { cars: 0, bikes: 0, left: 0 };
  const free = (x, z, r) => !W.bounds(x, z, r, true, x, terrain.at(x, z)) && Math.abs(W.groundAt(x, z) - terrain.at(x, z)) < .05 && !W.near(z).some((o) => Math.hypot(o.x - x, o.z - z) < r + Math.hypot(Math.min(o.hw, 3), Math.min(o.hl, 3)));
  CARS.forEach(([variant, type], i) => {
    const vd = A.veh?.[variant], row = i < 7 ? 0 : 1, n = row ? i - 7 : i, x = 3647 + n * 2.6 - row * 9, z = -4369 + n * 1.75 - row * 9, yaw = Math.atan2(-.58, .82) + (R() - .5) * .22 + (R() < .3 ? Math.PI : 0), key = 'parked:ghat:' + i;
    if (!vd || !free(x, z, 1.4)) { stats.left++; return; }
    takeGround(W, frame(x, z, Math.sin(yaw), Math.cos(yaw)), 0, 0, 1, 2, .3);
    stats.cars++; if (W.state?.get(key)?.gone) return;
    const v = parkedVehicle({ variant, type, parked: true, x, y: terrain.at(x, z) + .02, z, yaw, speed: 0, dims: { W: vd.W, H: vd.H, L: vd.L }, key });
    W.parked.push(v); v.obb = W.addOBB(x, z, vd.W / 2, vd.L / 2, yaw, v.y, vd.H);
  });
  // scooters in the usual colours and a commuter motorcycle, dealt out along the rows
  const KINDS = [['Motorbike_02', 0xb9bcc0], ['Motorbike_03'], ['Motorbike_02', 0x24272b], ['Motorbike_02'], ['Motorbike_02', 0x27456f]], baked = new Map();
  for (const [name] of KINDS) if (!baked.has(name)) baked.set(name, bakeVehicle(name));
  const kinds = KINDS.filter(([name]) => baked.get(name)); if (!kinds.length) return stats;
  const o = new THREE.Object3D(), c = new THREE.Color(), rows = [[], [], []];
  for (const [r, x0, z0, dx, dz, n] of [[0, 3630, -4338, .86, .51, 9], [1, 3688, -4302, .86, .51, 7], [2, 3727, -4329, .1, .99, 7]]) for (let i = 0; i < n; i++) {
    const x = x0 + dx * i * .95, z = z0 + dz * i * .95; if (!free(x, z, .5)) { stats.left++; continue; }
    const yaw = Math.atan2(dz, -dx) + (R() - .5) * .3; rows[r].push([x, terrain.at(x, z) + .005, z, yaw, Math.floor(R() * kinds.length)]); W.addOBB(x, z, .36, .95, yaw, terrain.at(x, z), 1.2);
  }
  const enamel = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  const shapes = new Map(), shape = (kind, cell, drop) => {
    const [name, coat] = kinds[kind], key = kind + ':' + cell; if (shapes.has(key)) return shapes.get(key);
    const body = thin(baked.get(name).body, cell, 120, drop), g = soup(coat === undefined ? body : recoat(body, coat)); shapes.set(key, g); return g;
  };
  const mesh = (row, kind, cell, drop) => {
    const bike = baked.get(kinds[kind][0]), mine = row.filter((r) => r[4] === kind); if (!mine.length) return null;
    const m = new THREE.InstancedMesh(shape(kind, cell, drop), enamel, mine.length);
    mine.forEach(([x, y, z, yaw], i) => { o.position.set(x, y - bike.box.min.y, z); o.rotation.set(0, yaw, .12, 'YXZ'); o.updateMatrix(); m.setMatrixAt(i, o.matrix); m.setColorAt(i, c.setScalar(.8 + R() * .35)); });
    m.castShadow = cell <= .1; m.receiveShadow = true; m.computeBoundingSphere(); return m;
  };
  // Each row by itself, so that the one at hand is the fine one: with a coarser grid the mirrors lose their stalks.
  for (const row of rows) {
    if (!row.length) continue;
    const at = row[row.length >> 1], level = (cell, drop) => kinds.map((_, i) => mesh(row, i, cell, drop)).filter(Boolean);
    nearGroup(scene, 'Digha ghat motorcycles', at[0], at[2], 220, low ? level(.1, .09) : level(.035, .04), level(.13, .16), low ? 14 : 20);
  }
  stats.bikes = rows.flat().length;
  return stats;
}

// ---- boats, bow to +z, keel at y = 0
function hull(k, L, beam, depth, outside, inside, stripe = null, transom = false) {
  const n = 10, ring = (t) => { const s = transom ? Math.min(1, .82 + t * .6) : Math.sin(Math.PI * Math.min(1, t * .96 + .04)) ** .5, w = beam / 2 * s * (t > .55 ? Math.max(.03, 1 - ((t - .55) / .45) ** 2.2) : 1), rise = .35 * Math.max(0, t - .6) ** 1.5 * 3 + (transom ? 0 : .3 * Math.max(0, .25 - t) * 2); return [w, rise, (t - .5) * L]; };
  const quad = (list, a, b, c, d) => list.push(...a, ...b, ...c, ...a, ...c, ...d), sides = { out: [], in: [], mark: [] };
  for (let i = 0; i < n; i++) {
    const [w0, r0, z0] = ring(i / n), [w1, r1, z1] = ring((i + 1) / n);
    for (const s of [-1, 1]) {
      const p = (w, r, z, f, y) => [s * w * f, r * (y > .5 ? 1 : .55) + y * depth, z], flip = s < 0;
      const add = (list, a, b, c, d) => (flip ? quad(list, d, c, b, a) : quad(list, a, b, c, d));
      add(sides.out, p(w0, r0, z0, .3, 0), p(w0, r0, z0, .86, .5), p(w1, r1, z1, .86, .5), p(w1, r1, z1, .3, 0));
      add(stripe ? sides.mark : sides.out, p(w0, r0, z0, .86, .5), p(w0, r0, z0, .94, .72), p(w1, r1, z1, .94, .72), p(w1, r1, z1, .86, .5));
      add(sides.out, p(w0, r0, z0, .94, .72), p(w0, r0, z0, 1, 1), p(w1, r1, z1, 1, 1), p(w1, r1, z1, .94, .72));
      add(sides.in, p(w0, r0, z0, .92, 1), p(w0, r0, z0, .7, .34), p(w1, r1, z1, .7, .34), p(w1, r1, z1, .92, 1));
      add(sides.out, p(w0, r0, z0, 1, 1), p(w0, r0, z0, .92, 1), p(w1, r1, z1, .92, 1), p(w1, r1, z1, 1, 1));
    }
    quad(sides.in, [-w0 * .72, depth * .34 + r0 * .55, z0], [-w1 * .72, depth * .34 + r1 * .55, z1], [w1 * .72, depth * .34 + r1 * .55, z1], [w0 * .72, depth * .34 + r0 * .55, z0]);
    quad(sides.out, [-w0 * .3, r0 * .55, z0], [w0 * .3, r0 * .55, z0], [w1 * .3, r1 * .55, z1], [-w1 * .3, r1 * .55, z1]);
  }
  for (const [list, color] of [[sides.out, outside], [sides.in, inside], [sides.mark, stripe]]) if (list.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list, 3)); g.computeVertexNormals(); k.add(g, color); }
  if (transom) { const [w] = ring(0); k.box(w * 1.9, depth * .94, .06, 0, .04, -L / 2, outside); }
}
function speedboat(k, color, stripe, R) {
  hull(k, 5.4, 2, .82, color, 0xd9d9d3, stripe, true);
  k.box(1.35, .1, 1.3, 0, .8, 1.35, color).add(new THREE.BoxGeometry(1.3, .42, .03).rotateX(-.75).translate(0, 1.08, .72), 0x2b3a42).box(.5, .5, .3, -.35, .3, .5, 0x3a3f42);
  for (const z of [-1.5, -.7, .1]) k.box(1.5, .14, .42, 0, .5, z, 0x23456a).box(1.5, .4, .1, 0, .6, z - .24, 0x23456a);
  // life jackets on the seats
  for (let i = 0; i < 7; i++) k.add(new THREE.BoxGeometry(.4, .16, .36).rotateY(R() * 3).rotateX((R() - .5) * .6).translate(-.5 + (i % 3) * .5, .74 + (i > 4 ? .1 : 0), [-1.5, -.7, .1][Math.floor(i / 3)] + R() * .1), i % 4 ? 0xe2551a : 0xe8701f);
  k.box(.34, .52, .4, 0, .72, -2.86, 0x1b1c1e).box(.14, .8, .16, 0, -.05, -2.84, 0x2b2d30).box(.36, .06, .42, 0, 1.24, -2.86, 0xb52a22);
}
function longboat(k, canopy, i) {
  hull(k, 8.6, 1.9, .78, [0x2c6fa6, 0x1f5b8a, 0x2f7d79][i % 3], [0x2f8a4c, 0x3c9a5a][i % 2], 0xd8d2c0);
  for (const z of [-2.4, -1.2, 0, 1.2, 2.4]) k.box(1.6, .05, .26, 0, .6, z, i % 2 ? 0x2c6fa6 : 0x7c5a3a);
  if (!canopy) return;
  for (const s of [-1, 1]) for (const z of [-2.1, 1.7]) k.cyl(.025, .025, .7, 2.32, s * .82, z, 0xb06a2a, 6);
  k.add(new THREE.BoxGeometry(2, .05, 4.3).translate(0, 2.34, -.2), 0xcfc9b8); for (const s of [-1, 1]) k.box(.03, .16, 4.3, s, 2.2, -.2, [0xc8402c, 0xd8a62c][i % 2]);
}
export function ghatBoats(scene, W, terrain) {
  const R = rng(77), k = new LandmarkKit(), stones = new LandmarkKit(), X = 3745, Z = -4312, sea = W.waterline?.() ?? -10.7, stats = { boats: 0 };
  const shore = (z) => { for (let x = 3700; x < 3790; x += .5) if (terrain.at(x, z) < sea - .12) return x; return null; };
  const LIST = [['speed', 0xe8e6e0, 0xc22c24], ['speed', 0xc7341f, 0xeae4d8], ['long', true], ['speed', 0xe06a1c, 0xf0ece2], ['speed', 0xe8e6e0, 0xe06a1c], ['long', false], ['speed', 0xc7341f, 0xeae4d8], ['speed', 0xe8e6e0, 0x2a5fa8], ['long', true], ['long', false], ['speed', 0xe06a1c, 0xf0ece2]];
  let z = -4327;
  LIST.forEach(([kind, a, b], i) => {
    const one = new LandmarkKit(), size = kind === 'speed' ? 2.75 : 2.6, x = shore(z); if (x === null) return;
    if (kind === 'speed') speedboat(one, a, b, R); else longboat(one, a, i);
    // bow on the sand, stern afloat
    const L = kind === 'speed' ? 5.4 : 8.6, F = frame(x + L * .36, z, -1, (R() - .5) * .4), y = sea - .24;
    for (const g of one.solid) k.solid.push(g.rotateX(-.035).rotateY(F.yaw).translate(F.x, y, F.z));
    W.addOBB(F.x, F.z, .95, L / 2, F.yaw, y, 1); stats.boats++; z += size + R() * .5;
  });
  for (let i = 0; i < 90; i++) { const v = -4350 + R() * 62, x = shore(v); if (x === null) continue; const u = x - 1.5 - R() * R() * 9, s = .12 + R() * R() * .4; stones.add(new THREE.IcosahedronGeometry(s, 0).scale(1, .6, .8).rotateY(R() * 6).translate(u, terrain.at(u, v) + s * .15, v), [0x8d8578, 0x9b9182, 0x7a7266, 0x86796a][i % 4]); }
  const boats = solidMesh(k.solid, 'Digha ghat boats'), rough = solidMesh(stones.solid, 'Digha ghat stones', null, false);
  nearGroup(scene, 'Digha ghat boats', X, Z, 620, [boats, rough]);
  // they ride on the river's level through the year, and a little on its swell
  const before = W.cityUpdate; let n = 0;
  W.cityUpdate = (camera) => { before?.(camera); if (Math.abs(camera.position.z - Z) < 700) boats.position.y = Math.max(0, (W.waterline?.() ?? sea) - sea) + Math.sin(++n * .021) * .012; };
  return stats;
}
