// Digha Golambar, where Atal Path, the Ganga Path and the way to JP Setu meet, and the riverside walk beside it. The sand
// below, the bridge yard and the slopes between the ramps are setu-ghat.js, setu-yard.js and setu-bank.js.
//
// verified: a round island 52 m across with grass, four bright green beds of 8 to 9 m and a kerb in black and white, a
//   high mast in the middle, grass triangles at the mouths (aerial of 3 Mar 2026, drone pictures of May and Nov 2026);
//   large grey-white letters JP GANGA PATH on a low dark base by the river rail, seen from the road, with small palms
//   (ride of 25 Aug 2026); the pink toilet block with its maroon band just east of the bridge, a coconut stand, an
//   ice-cream cart and autos beside it (ride of 1 Aug 2026).
// approx: sizes of the letters and of the block; what grows in the beds; the ring is 4 m smaller here than in the aerial,
//   it follows the game's own road. The portrait boards beside the letters and the hoarding are left out.
//
// The walk, its rail and its stalls are promenade.js and chowpati.js, both built later. They leave an opening wherever
// W.ghatZones names a landing: two such places are named here, and rail and ledge are put back where nobody goes down.
import { parkedVehicle } from '../vehicles/vehicle.js';
import * as THREE from 'three';
import { A } from '../core/assets.js';
import { rng } from '../core/geo.js';
import { roundaboutIslands } from './links.js';
import { bushMesh } from './planted-median.js';
import { LandmarkKit, frame, printSheet } from './kurji-kit.js';
import { LEDGE, PU0, PU1, PY, RoadFrame } from './promenade.js';
import { GAP, cartRows, ghatBoats, sandParking, sandRamp } from './setu-ghat.js';
import { setuBank } from './setu-bank.js';
import { setuYard } from './setu-yard.js';
import { blend, lettering, nearGroup, palms, patches, printMesh, setDown, skin, solidMesh, tone, turfMaterial } from './setu-kit.js';

const CX = 3497, CZ = -4329, RADIUS = 26;            // the island as measured from above
const BEDS = [[12, -5], [4, 13], [-6, -14], [-14, 7]];
const PINK = 0xd98f98, MAROON = 0x6d2433, CREAM = 0xe2dcc8, GRANITE = 0x9d968a;
const EAST_OF_BRIDGE = 1148.5, LETTERS = 1280;       // metres along the eastbound carriageway

const upward = (g) => { let up = 0; const n = g.attributes.normal; for (let i = 0; i < n.count; i += 7) up += n.getY(i); if (up < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]]; g.computeVertexNormals(); } return g; };

function island(scene, W, { low }) {
  const ring = roundaboutIslands(W.bridges?.links || []).map((o) => ({ o, d: Math.hypot(o.x - CX, o.z - CZ) })).sort((a, b) => a.d - b.d)[0];
  if (!ring || ring.d > 15) return null;
  const { x, z, y, edge, radius } = ring.o, k = radius / RADIUS, R = rng(331), top = y + .235, points = [[x, top + .3, z, tone('grass')]], index = [], n = edge.length, steps = [.22, .45, .68, .88, .985];
  // grass, a little raised in the middle, so that the ground is not seen as one flat disc
  steps.forEach((f, r) => edge.forEach(([ex, ez], i) => {
    for (const h of [0, .5]) {
      const [bx, bz] = edge[(i + 1) % n], px = x + ((ex + (bx - ex) * h) - x) * f, pz = z + ((ez + (bz - ez) * h) - z) * f, p = patches(px * 2.3, pz * 2.3);
      points.push([px, top + .3 * (1 - f * f), pz, blend(tone('grass', .95), p > .5 ? tone('bright', .72) : tone('dry', .9), Math.abs(p - .5) * 1.5)]);
    }
    const m = n * 2, a = 1 + r * m + i * 2;
    for (const q of [a, a + 1]) { const nx = q + 1 >= 1 + (r + 1) * m ? 1 + r * m : q + 1; if (!r) index.push(0, q, nx); else index.push(q - m, q, nx, q - m, nx, nx - m); }
  }));
  const lawn = new THREE.Mesh(upward(skin(points, index)), turfMaterial()); lawn.receiveShadow = true; lawn.name = 'Digha Golambar grass';
  // the kerb, a block a metre, black and white, just outside the plain one
  const kerb = new LandmarkKit(); let s = 0;
  for (let i = 0; i < n; i++) {
    const [ax, az] = edge[i], [bx, bz] = edge[(i + 1) % n], L = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), m = Math.max(1, Math.round(L));
    for (let j = 0; j < m; j++, s++) { const t = (j + .5) / m, px = ax + (bx - ax) * t, pz = az + (bz - az) * t, d = Math.hypot(px - x, pz - z); kerb.box(.2, .3, L / m + .02, px + (px - x) / d * -.06, y - .02, pz + (pz - z) / d * -.06, s % 2 ? 0x262625 : 0xd8d5ca, yaw); }
  }
  // the beds: close-planted, clipped low and a much brighter green than the grass
  const rows = [], weeds = [], bright = [], fans = [];
  BEDS.forEach(([dx, dz], b) => {
    const a = Math.atan2(dz, dx), at = Math.hypot(dx, dz) * k, half = 4.3 * k;
    const place = (p, q) => { const px = x + Math.cos(a) * p - Math.sin(a) * q, pz = z + Math.sin(a) * p + Math.cos(a) * q; return [px, top + .3 * (1 - (p * p + q * q) / radius / radius) + .03, pz, tone('bright', 1.5 + R() * .3)]; };
    const first = bright.length; for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) { const u = (i / 2 - 1) * (half + .25); bright.push(place(u + at, (j / 2 - 1) * (half + .25) * (.72 + .14 * (i / 2)))); if (i && j) { const q = first + i * 5 + j; fans.push(q - 6, q - 5, q - 1, q - 5, q, q - 1); } }
    for (let u = -half; u <= half; u += low ? 1.2 : .82) for (let v = -half; v <= half; v += low ? 1.2 : .82) {
      if (Math.abs(v) > half * (.72 + .28 * (u + half) / (2 * half))) continue;       // wider outwards, like a fan
      const p = u + at + (R() - .5) * .3, q = v + (R() - .5) * .3, px = x + Math.cos(a) * p - Math.sin(a) * q, pz = z + Math.sin(a) * p + Math.cos(a) * q;
      rows.push([px, top + .3 * (1 - ((p * p + q * q) / radius / radius)) - .02, pz, 1.05, .42 + R() * .14, R() * 6.28, b % 2 ? 0 : 3]);
    }
  });
  for (let i = 0; i < (low ? 40 : 110); i++) { const a = R() * 6.28, r = Math.sqrt(R()) * (radius - 1.6), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (r < 1.8 || rows.some((q) => Math.hypot(q[0] - px, q[2] - pz) < 1.1)) continue; weeds.push([px, top + .3 * (1 - r * r / radius / radius) - .05, pz, .5 + R() * .4, .2 + R() * .22, R() * 6.28, 3]); }
  const green = bushMesh([...rows, ...weeds], 'Digha Golambar beds'), c = new THREE.Color();
  for (let i = 0; i < green.count; i++) { const t = .85 + R() * .35; green.setColorAt(i, i < rows.length ? c.setRGB(1.5 * t, 2.7 * t, .8 * t) : c.setRGB(.8 * t, .9 * t, .62 * t)); }
  const beds = new THREE.Mesh(upward(skin(bright, fans)), turfMaterial()); beds.receiveShadow = true; beds.name = 'Digha Golambar beds ground';
  nearGroup(scene, 'Digha Golambar', x, z, 700, [lawn, beds, solidMesh(kerb.solid, 'Digha Golambar kerb', null, false), green]);
  return { x, z, y, radius };
}

// The triangles at the mouths: the ground between the ring and the arms lies up to seven metres down. They are filled level
// with the road and planted.
function mouths(scene, W, O) {
  const C = .8, HALF = 64, N = Math.round(HALF * 2 / C), kind = new Uint8Array(N * N), bed = [], at = (i) => i * C - HALF, area = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = O.x + at(i), z = O.z + at(j), r = Math.hypot(at(i), at(j));
    if (r < O.radius + 5 || r > HALF - 1 || W.trafficSurfaceAt(x, z, O.y, .1) || W.groundAt(x, z) > O.y - .06) kind[i * N + j] = 1;
    // where the divider of the Ganga Path widens towards the ring: bare earth on a level with its kerb
    if (r > O.radius + 5 && r < HALF - 1 && kind[i * N + j] && W.groundAt(x, z) > O.y + .15 && W.groundAt(x, z) < O.y + .3 && !W.trafficSurfaceAt(x, z, O.y, .1)) bed.push(i * N + j);
  }
  const cells = new Set(), groups = [];
  for (let k = 0; k < N * N; k++) {
    if (kind[k]) continue;
    const list = [k]; kind[k] = 2; let open = false;
    for (let h = 0; h < list.length; h++) { const i = Math.floor(list[h] / N), j = list[h] % N; if (Math.hypot(at(i), at(j)) > HALF - 3) open = true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const q = (i + a) * N + j + b; if (i + a >= 0 && j + b >= 0 && i + a < N && j + b < N && !kind[q]) { kind[q] = 2; list.push(q); } } }
    const size = list.length * C * C; area.push([Math.round(size), open]);
    if (size > 12 && size < (open ? 420 : 1100)) { groups.push(list); for (const q of list) cells.add(q); }
  }
  const raised = new Set(bed); if (bed.length) groups.push(bed);
  if (!cells.size && !bed.length) return area;
  const points = [], index = [], seen = new Map(), rows = [], tall = [], R = rng(97), y = O.y + .1;
  const corner = (i, j, y) => { const k = i * (N + 1) + j + y * 1e7; if (!seen.has(k)) { const x = O.x + at(i) - C / 2, z = O.z + at(j) - C / 2, p = patches(x * 2.1, z * 2.1); points.push([x, y, z, blend(tone('grass'), p > .55 ? tone('bright', .8) : tone('dry', .8), Math.abs(p - .55))]); seen.set(k, points.length - 1); } return seen.get(k); };
  for (const q of [...cells, ...bed]) { const i = Math.floor(q / N), j = q % N, h = raised.has(q) ? O.y + .25 : y, a = corner(i, j, h), b = corner(i, j + 1, h), c = corner(i + 1, j, h), d = corner(i + 1, j + 1, h); index.push(a, b, c, b, d, c); }
  for (const list of groups) for (const q of list) {
    const i = Math.floor(q / N), j = q % N, x = O.x + at(i), z = O.z + at(j), inner = [[2, 0], [-2, 0], [0, 2], [0, -2]].every(([a, b]) => (raised.has(q) ? raised : cells).has((i + a) * N + j + b)); if (!inner) continue;
    if (tall.length < 11 && tall.every((p) => Math.hypot(p[0] - x, p[2] - z) > 7.5) && R() < .5) tall.push([x, y - .05, z, .8 + R() * .4]);
    else if (R() < .16) rows.push([x, y - .03, z, .7 + R() * .5, .35 + R() * .45, R() * 6.28, R() < .3 ? 2 : 3]);
  }
  const ground = new THREE.Mesh(upward(skin(points, index)), turfMaterial()); ground.receiveShadow = true; ground.name = 'Digha Golambar mouths';
  const list = [ground]; if (rows.length) list.push(bushMesh(rows, 'Digha Golambar mouths shrubs')); if (tall.length) list.push(palms(tall, 'Digha Golambar palms'));
  for (const [x, , z, s] of tall) W.addOBB(x, z, .14 * s, .14 * s, 0, y - .3, 4);
  nearGroup(scene, 'Digha Golambar mouths', O.x, O.z, 700, list);
  const before = W.groundAt; W.groundAt = (x, z) => { const i = Math.round((x - O.x + HALF) / C), j = Math.round((z - O.z + HALF) / C); return i >= 0 && j >= 0 && i < N && j < N && cells.has(i * N + j) ? y : before(x, z); };
  return area;
}

function sheet() {
  return printSheet(512, 256, (g, cell) => {
    const deva = '"RXDeva","Noto Sans Devanagari","Kohinoor Devanagari",Arial,sans-serif';
    cell('name', 0, 0, 512, 62, (w, h) => { g.fillStyle = '#6d2433'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3e6e2'; g.font = `800 40px ${deva}`; g.fillText('शौचालय', w * .27, h / 2 + 2); g.font = '800 38px Arial,sans-serif'; g.fillText('TOILET', w * .72, h / 2 + 2); });
    for (const [name, x, hi, en] of [['men', 0, 'पुरुष', 'GENTS'], ['women', 130, 'महिला', 'LADIES']]) cell(name, x, 66, 126, 62, (w, h) => { g.fillStyle = '#f0ece0'; g.fillRect(0, 0, w, h); g.fillStyle = '#6d2433'; g.font = `800 25px ${deva}`; g.fillText(hi, w / 2, 20); g.font = '800 19px Arial,sans-serif'; g.fillText(en, w / 2, 46); });
    cell('clean', 262, 66, 250, 62, (w, h) => { g.fillStyle = '#2f7d4c'; g.fillRect(0, 0, w, h); g.fillStyle = '#f2f4ea'; g.font = `800 29px ${deva}`; g.fillText('स्वच्छ घाट, सुंदर घाट', w / 2, h / 2 + 2, w - 16); });
    cell('door', 0, 132, 80, 124, (w, h) => { g.fillStyle = '#7e93a0'; g.fillRect(0, 0, w, h); g.fillStyle = '#5f7481'; g.fillRect(8, 8, w - 16, h * .4); g.fillRect(8, h * .54, w - 16, h * .4); g.fillStyle = '#22282b'; g.fillRect(w - 16, h * .5, 8, 4); });
  });
}
// front to +z, foot at y = 0
function toilet(k, P) {
  const w = 6.4, d = 2.5, h = 2.75;
  k.box(w + .5, 6, d + .4, 0, -5.98, -.05, 0x99907f).box(w, h, d, 0, 0, 0, PINK).box(w + .5, .13, d + .5, 0, h, 0, 0xc9c3b4).box(w + .06, .62, .07, 0, h - .64, d / 2 + .02, MAROON);
  for (const s of [-1, 1]) k.box(.07, .62, d + .1, s * (w / 2 + .02), h - .64, 0, MAROON);
  k.box(w + .04, .4, .05, 0, 0, d / 2 + .01, 0xb9707b).face(P.regions.name, 5.2, .56, 0, h - .61, d / 2 + .062);
  // a screen wall before each door, louvres under the roof, a tap at the side
  for (const [a, name] of [[-2.1, 'men'], [2.1, 'women']]) k.face(P.regions.door, .85, 1.85, a, .02, d / 2 + .045).box(1.05, .1, .06, a, 1.88, d / 2 + .02, MAROON).face(P.regions[name], .62, .3, a - Math.sign(a) * .95, 1.42, d / 2 + .045);
  k.face(P.regions.clean, 1.7, .42, 0, 1.36, d / 2 + .045);
  for (const s of [-1, 1]) for (const z of [-.6, .5]) { k.box(.05, .4, .6, s * (w / 2 + .01), 1.55, z, 0x3a3436); for (let i = 0; i < 4; i++) k.box(.09, .03, .6, s * (w / 2 + .01), 1.58 + i * .1, z, 0xd6cfc0); }
  k.cyl(.62, .62, h + .13, h + 1.1, 1.7, -.3, 0x1c1d1f, 14).cyl(.62, .2, h + 1.1, h + 1.32, 1.7, -.3, 0x1c1d1f, 14).cyl(.03, .03, 0, h + .2, w / 2 + .1, -.9, 0xb9bdb9, 6);
}

function walk(scene, W, terrain) {
  const F = new RoadFrame(W.cws[0], W.index, 0), eb = F.c, R = rng(415), stats = {}, P = sheet();
  const zone = (s, width) => { const i = F.idx(s); W.ghatZones = [...W.ghatZones, { n: 'Digha Golambar', kind: 'grade', prom: true, i, W: width }]; return { s: eb.s[i], half: width / 2 + .7 }; };
  const parts = { solid: [], print: [] };
  // ledge, posts and cream pipes where the opening is not a way down
  const rail = (s0, s1) => {
    const n = Math.max(1, Math.round((s1 - s0) / 1.9));
    for (let i = 0; i < n; i++) {
      const a = F.at(s0 + (s1 - s0) * i / n, PU1 - LEDGE / 2, {}), b = F.at(s0 + (s1 - s0) * (i + 1) / n, PU1 - LEDGE / 2, {}), L = Math.hypot(b.x - a.x, b.z - a.z), k = new LandmarkKit();
      k.box(LEDGE, 2, L + .03, 0, PY + .3 - 2, 0, GRANITE);
      for (const h of [.42, .74, 1.12]) k.add(new THREE.CylinderGeometry(h > 1 ? .035 : .022, h > 1 ? .035 : .022, L, 6).rotateX(Math.PI / 2).translate(.04, PY + h + .1, 0), h > 1 ? 0x2d5196 : CREAM);
      for (let q = 0; q < 7; q++) k.box(.02, .84, .02, .04, PY + .34, (q / 7 - .5) * L + .1, CREAM);
      k.box(.1, 1.1, .1, .04, PY + .28, -L / 2, CREAM);
      setDown(k, frame((a.x + b.x) / 2, (a.z + b.z) / 2, b.x - a.x, b.z - a.z), 0, parts);
    }
  };
  // ---- beside the bridge: the pink block, the carts, the way down to the sand
  const B = zone(EAST_OF_BRIDGE, 30), gap = B.s + B.half - GAP - .2;
  rail(B.s - B.half, gap - GAP);
  const block = F.at(B.s - B.half + 4.6, PU1 - .75, {}), T = frame(block.x, block.z, -block.nx, -block.nz), k = new LandmarkKit(); toilet(k, P); setDown(k, T, PY, parts); W.addOBB(block.x, block.z, 3.3, 1.35, T.yaw, PY - .2, 3.2);
  const g = F.at(gap, PU1, {}); stats.ramp = sandRamp(scene, W, terrain, { x: g.x, z: g.z, nx: g.nx, nz: g.nz, tx: g.tx, tz: g.tz }); stats.gap = [Math.round(g.x), Math.round(g.z)];
  // Nobody leaves a car across the way down. The shoulder's parked cars are dealt out later and only near the player.
  const city = W.cityUpdate; let turn = 0;
  W.cityUpdate = (camera) => {
    city?.(camera);
    if (turn++ % 5 || Math.abs(camera.position.x - g.x) > 600 || Math.abs(camera.position.z - g.z) > 600) return;
    for (let i = W.parked.length - 1; i >= 0; i--) {
      const v = W.parked[i], dx = v.x - g.x, dz = v.z - g.z, out = dx * g.nx + dz * g.nz;
      if (v.rl && out > -13 && out < 2 && Math.abs(dx * g.tx + dz * g.tz) < GAP + 2) {
        v.gone = true; W.parked.splice(i, 1);
        if (v.loc) { v.loc.set(0, -1e6, 0); W.refreshScenery?.(); }   // its picture is drawn from a row of its own (life.js)
      }
    }
  };
  const carts = [['coconut', 10.4], ['icecream', 13.6], ['chaat', 16.7]].map(([model, ds]) => { const p = F.at(B.s - B.half + ds, PU1 - LEDGE - 1.02, {}), th = Math.atan2(-p.nz, p.nx); W.addOBB(p.x, p.z, .5, 1.1, th, PY, 2.5); return { x: p.x, y: PY, z: p.z, th, model, half: 1.2 }; });
  // ---- the letters
  const Q = zone(LETTERS, 27), c = F.at(Q.s, PU1 - 1.35, {}), L = frame(c.x, c.z, -c.nx, -c.nz), sign = new LandmarkKit(), [letters, wide] = lettering('JP GANGA PATH', 1.42);
  rail(Q.s - Q.half, Q.s + Q.half);
  for (const l of letters) sign.add(l.scale(1, 1, 1.3).translate(0, .68, 0), 0xd9dad6);
  sign.box(wide + 1.1, .5, .95, 0, 0, 0, 0x3a3436).box(wide + 1.1, .18, .95, 0, .5, 0, 0x7d3a30);
  setDown(sign, L, PY, parts); W.addOBB(c.x, c.z, wide / 2 + .55, .5, L.yaw, PY - .2, 2.4);
  // small palms in round pots on either side
  const tall = [], pots = new LandmarkKit();
  for (const [s, u] of [[Q.s - 8.6, PU1 - 1.2], [Q.s + 8.6, PU1 - 1.2], [Q.s - 12.4, PU1 - 1.1], [Q.s + 12.4, PU1 - 1.1], [B.s - B.half + .75, PU1 - 3.3]]) { const p = F.at(s, u, {}); pots.cyl(.42, .55, PY, PY + .5, p.x, p.z, 0x2b2c2d, 14).cyl(.48, .48, PY + .46, PY + .5, p.x, p.z, 0x5a4a38, 12); tall.push([p.x, PY + .4, p.z, .78 + R() * .2]); W.addOBB(p.x, p.z, .5, .5, 0, PY, 1.5); }
  parts.solid.push(...pots.solid);
  const near = [solidMesh(parts.solid, 'Digha walk'), printMesh(parts.print, 'Digha walk', P.material), palms(tall, 'Digha walk palms')];
  nearGroup(scene, 'Digha walk', c.x, c.z, 900, near);
  // ---- autos and battery rickshaws waiting along the kerb of the walk
  stats.waiting = 0;
  for (const [variant, s] of [['Auto', B.s - B.half + 2.2], ['Erick', B.s - B.half + 5.8], ['Auto', B.s - B.half + 9.3], ['Erick', Q.s - 11.2], ['Erick', Q.s + 10.6]]) {
    const vd = A.veh?.[variant], p = F.at(s, PU0 + 1.05, {}); if (!vd) continue;
    const yaw = Math.atan2(p.tx, p.tz) + (R() - .5) * .07, key = 'parked:golambar:' + Math.round(s); stats.waiting++; if (W.state?.get(key)?.gone) continue;
    const v = parkedVehicle({ variant, type: 'auto', parked: true, x: p.x, y: PY + .01, z: p.z, yaw, speed: 0, dims: { W: vd.W, H: vd.H, L: vd.L }, key });
    W.parked.push(v); v.obb = W.addOBB(p.x, p.z, vd.W / 2, vd.L / 2, yaw, v.y, vd.H);
  }
  return { stats, carts };
}

export function setuGolambar(scene, W, terrain, _solid, { low = false } = {}) {
  const stats = {}, part = (name, build) => { const t = performance.now(); try { stats[name] = build(); } catch (error) { stats[name] = null; console.warn('Digha Golambar: ' + name + ' left out', error); } stats.ms = { ...stats.ms, [name]: Math.round(performance.now() - t) }; };
  let O = null, carts = [], way = null;
  part('island', () => (O = island(scene, W, { low })));
  if (O) part('mouths', () => mouths(scene, W, O));
  if (W.cws?.[0] && W.index && W.river) {
    part('walk', () => { const w = walk(scene, W, terrain); carts = w.carts; way = w.stats.ramp?.way; return w.stats; });
    part('rows', () => cartRows(scene, W, terrain, carts, { low, way }));
    part('parking', () => sandParking(scene, W, terrain, { low }));
    part('boats', () => ghatBoats(scene, W, terrain));
  }
  part('yard', () => setuYard(scene, W, terrain, { low }));
  part('bank', () => setuBank(scene, W, terrain, { low }));
  return stats;
}
