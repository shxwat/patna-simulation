// The police stations of the city, outsides only, each where the maps have one (police-plots.js).
// approx: the building itself. All of them share one plan in three widths: two storeys in cream with the red and blue band of
// an Indian police station, a verandah with the entrance, a paved yard behind a wall with an arched name board over the gate.
// The force on the boards is the game's own City Police; the names are those of the quarters.
import { parkedVehicle } from '../vehicles/vehicle.js';
import * as THREE from 'three';
import { A, pbrTop } from '../core/assets.js';
import { merge, paint } from '../core/geo.js';
import { parkedCars } from './digha-parked.js';
import { LandmarkKit, frame, landmarkMaterials, placeParts, printSheet, takeGround } from './kurji-kit.js';
import { POLICE_PLOTS } from './police-plots.js';

const CREAM = 0xe9dcb8, WHITE = 0xf1ede2, RED = 0xa3201f, BLUE = 0x1c3f7e, GREY = 0x9a9891, DARK = 0x2b3136, STEEL = 0x6f777c;
const HINDI = '"Kohinoor Devanagari","Noto Sans Devanagari",sans-serif';
export const GATE = 2.6;          // half the width of the gateway
const DEEP = 8.4, TOP = 6.9;      // the building: depth, height of its roof
const VERANDAH = 2.3;             // depth of the verandah before it
const COLS = 2, CELL = [1024, 136];
const CELL_M = 40, cellOf = (x, z) => Math.floor(x / CELL_M) * 1e5 + Math.floor(z / CELL_M);

function boards() {
  const rows = Math.ceil(POLICE_PLOTS.length / COLS), extra = 260;
  return printSheet(COLS * CELL[0], rows * CELL[1] + extra, (g, cell) => {
    const write = (text, x, y, w, size, family, color) => { g.fillStyle = color; g.font = `bold ${size}px ${family}`; g.fillText(text, x, y, w); };
    POLICE_PLOTS.forEach((P, i) => cell(P.id, i % COLS * CELL[0], Math.floor(i / COLS) * CELL[1], ...CELL, (w, h) => {
      g.fillStyle = '#143a78'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#b3201f'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
      write(P.hi + ' थाना', w / 2, 46, w - 60, 58, HINDI, '#ffffff');
      write(P.n.toUpperCase() + ' POLICE STATION', w / 2, 101, w - 60, 42, 'Arial', '#ffe08a');
    }));
    const y = rows * CELL[1], plain = (id, x, w, h, bg, lines) => cell(id, x, y, w, h, () => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      for (const [text, v, size, color, family] of lines) write(text, w / 2, h * v, w * .92, size, family || HINDI, color);
    });
    plain('force', 0, 760, 120, '#f3efe2', [['नगर पुलिस   •   CITY POLICE', .54, 62, '#143a78']]);
    plain('help', 770, 300, 200, '#143a78', [['सहायता केंद्र', .28, 46, '#fff'], ['HELP DESK', .6, 44, '#ffe08a', 'Arial'], ['24 HOURS', .85, 30, '#fff', 'Arial']]);
    // the notice board: sheets of paper, too small to be read
    cell('notice', 1080, y, 300, 200, (w, h) => {
      g.fillStyle = '#5b4327'; g.fillRect(0, 0, w, h); g.fillStyle = '#2f5a45'; g.fillRect(9, 9, w - 18, h - 18);
      for (let i = 0; i < 10; i++) {
        const x = 20 + i % 5 * 53, v = 20 + Math.floor(i / 5) * 84; g.fillStyle = i % 4 === 1 ? '#f2e39a' : '#efece2'; g.fillRect(x, v, 44, 66);
        g.fillStyle = '#6a6a68'; for (let k = 0; k < 7; k++) g.fillRect(x + 6, v + 9 + k * 7, k % 3 === 2 ? 20 : 32, 2);
      }
    });
    cell('roomLit', 1390, y, 100, 130, (w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#dfe9e2'); l.addColorStop(1, '#93a097'); g.fillStyle = l; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.fillRect(16, 26, 64, 5); g.fillStyle = '#54605b'; g.fillRect(8, 74, 34, 56); g.fillRect(54, 90, 40, 40); });
    cell('stripes', 1500, y, 256, 64, (w, h) => { g.fillStyle = '#f2f0e8'; g.fillRect(0, 0, w, h); g.fillStyle = '#b3201f'; for (let x = -h; x < w; x += 64) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 32, h); g.lineTo(x + 32 + h, 0); g.lineTo(x + h, 0); g.fill(); } });
  });
}

// One plan for a plot `w` wide and `d` deep. The middle of the gate is the origin, the street lies on +z.
function plan(w, d, S) {
  const k = new LandmarkKit(), bw = w - 2.4, back = -d + .5, front = back + DEEP, cz = back + DEEP / 2, half = bw / 2;
  // ---- the building
  k.box(bw + .5, .45, DEEP + .5, 0, 0, cz, GREY).box(bw, TOP - .45, DEEP, 0, .45, cz, CREAM);
  for (const [y, h, out, c] of [[.45, .55, .06, RED], [3.42, .22, .1, WHITE], [3.64, .26, .07, RED], [3.9, .26, .07, BLUE], [TOP - .02, .16, .5, WHITE]]) k.box(bw + out * 2, h, DEEP + out * 2, 0, y, cz, c);
  for (const [bx, z, a, b] of [[0, front - .07, bw, .14], [0, back + .07, bw, .14], [half - .07, cz, .14, DEEP], [-half + .07, cz, .14, DEEP]]) k.box(a, .85, b, bx, TOP + .14, z, CREAM).box(a + .1, .1, b + .1, bx, TOP + .98, z, RED);
  // the verandah
  const vw = Math.min(8.4, bw * .56), vd = VERANDAH, vz = front + vd / 2;
  k.box(vw, .42, vd, 0, 0, vz, GREY).box(vw * .5, .28, .42, 0, 0, front + vd + .2, GREY).box(vw * .5, .14, .42, 0, 0, front + vd + .6, GREY);
  k.box(vw + .5, .26, vd + .35, 0, 3.4, vz + .1, WHITE).box(vw + .56, .62, .12, 0, 3.3, front + vd + .3, CREAM);
  for (const x of [-vw / 2 + .22, -vw / 6 - .1, vw / 6 + .1, vw / 2 - .22]) k.box(.32, 2.98, .32, x, .42, front + vd - .22, CREAM).box(.42, .5, .42, x, .42, front + vd - .22, RED);
  k.face(S.regions.force, vw * .66, .52, 0, 3.35, front + vd + .37);
  // the entrance: two leaves standing open in front of a lit room
  k.face(S.regions.roomLit, 1.7, 2.35, 0, .45, front + .02);
  for (const s of [-1, 1]) k.box(.07, 2.35, .8, s * .92, .45, front + .42, 0x5a3823);
  // the boards hang in the middle between two pillars of the verandah
  k.box(2, .14, .16, 0, 2.8, front + .08, WHITE).face(S.regions.help, 1.15, .76, vw / 3 - .06, 1.5, front + .06).face(S.regions.notice, 1.35, .9, .06 - vw / 3, 1.35, front + .06);
  // windows with their bars; the shade over each of them
  const window = (x, y, z, ry, lit) => {
    const t = new LandmarkKit();
    if (lit) t.face(S.regions.roomLit, 1.3, 1.25, 0, 0, .03); else t.pane(1.3, 1.25, 0, 0, .03);
    t.box(1.5, .1, .16, 0, -.1, .06, WHITE).box(1.62, .1, .62, 0, 1.42, .3, WHITE).box(.06, 1.25, .06, -.66, 0, .04, WHITE).box(.06, 1.25, .06, .66, 0, .04, WHITE);
    for (let i = -2; i <= 2; i++) t.box(.03, 1.25, .03, i * .24, 0, .1, DARK);
    for (const h of [.4, .85]) t.box(1.3, .03, .03, 0, h, .1, DARK);
    for (const key of ['solid', 'print', 'glass']) for (const g of t[key]) k[key].push(g.rotateY(ry).translate(x, y, z));
  };
  const n = Math.max(3, Math.round(bw / 3.1)), step = bw / n;
  for (let i = 0; i < n; i++) {
    const x = (i + .5) * step - half;
    window(x, 4.95, front, 0, i % 3 === 1);
    if (Math.abs(x) > vw / 2 + .7) window(x, 1.45, front, 0, i % 2 === 0);
    window(x, 4.95, back, Math.PI, false);
  }
  for (const s of [-1, 1]) for (const z of [cz - 2, cz + 2]) for (const y of [1.45, 4.95]) window(s * half, y, z, s * Math.PI / 2, y > 2 && z > cz && s > 0);
  // on the roof: the stair head, two tanks, the wireless mast
  k.box(3, 2.3, 3, -half + 2.2, TOP + .1, back + 2.2, CREAM).box(3.3, .14, 3.3, -half + 2.2, TOP + 2.4, back + 2.2, WHITE);
  for (const x of [half - 1.6, half - 3.2]) k.cyl(.62, .62, TOP + .4, TOP + 1.7, x, back + 1.6, 0x23282c, 14).cyl(.3, .2, TOP + 1.7, TOP + 1.85, x, back + 1.6, 0x23282c, 10).box(1.4, .28, 1.4, x, TOP + .12, back + 1.6, GREY);
  const mx = half - 4.6; k.cyl(.05, .035, TOP + .1, TOP + 7.2, mx, back + 1.4, STEEL, 6);
  for (const [y, l] of [[6.9, 1.1], [6.3, 1.5], [5.7, 1.9]]) k.box(l, .035, .035, mx, TOP + y, back + 1.4, STEEL);
  for (const x of [half - .7, -half + 1.1]) k.box(.86, .6, .34, x, 3.98, front + .3, 0xd9d9d3).add(new THREE.CylinderGeometry(.2, .2, .02, 12).rotateX(Math.PI / 2).translate(x, 4.28, front + .48), DARK);
  // ---- wall, gate and the arch with the name
  const side = (w / 2 - GATE - .5), wall = (len, x, z, along) => {
    const [a, b] = along ? [.2, len] : [len, .2];
    k.box(a, 1.75, b, x, 0, z, CREAM).box(a + .03, .3, b + .03, x, 0, z, RED).box(a + .1, .09, b + .1, x, 1.75, z, WHITE);
    for (let t = -len / 2 + .15; t < len / 2; t += .3) k.box(.025, .42, .025, x + (along ? 0 : t), 1.8, z + (along ? t : 0), DARK);
    k.box(along ? .03 : len, .03, along ? len : .03, x, 2.12, z, DARK);
  };
  for (const s of [-1, 1]) {
    wall(side, s * (GATE + .5 + side / 2), -.1, false); wall(d - .2, s * (w / 2 - .1), -d / 2, true);
    const x = s * (GATE + .27);
    k.box(.62, 3.65, .62, x, 0, -.1, CREAM).box(.68, .5, .68, x, 0, -.1, RED).box(.66, .2, .66, x, 2.7, -.1, RED).box(.66, .2, .66, x, 2.9, -.1, BLUE);
    // the leaf of the gate, folded back into the yard
    const lx = s * (GATE - .08); k.box(.05, .08, 2.3, lx, .16, -1.6, BLUE).box(.05, .08, 2.3, lx, 1.95, -1.6, BLUE);
    for (let t = 0; t < 12; t++) k.box(.03, 1.85, .03, lx, .16, -.5 - t * .2, BLUE);
    k.box(.2, .1, .2, x, 3.65 + 1.3, -.1, GREY).ball(.17, x, 3.65 + 1.55, -.1, 0xf6f0d8);
  }
  wall(w, 0, -d + .1, false);
  k.box(GATE * 2 + 1.3, 1.1, .3, 0, 3.6, -.1, BLUE).box(GATE * 2 + 1.5, .12, .5, 0, 4.7, -.1, WHITE).box(GATE * 2 + 1.5, .1, .5, 0, 3.52, -.1, WHITE);
  // ---- in the yard: the flag, the sentry's box, two barriers against the wall
  const fx = -w / 2 + 2.1, fz = -3; k.box(1.3, .22, 1.3, fx, 0, fz, WHITE).box(.8, .22, .8, fx, .22, fz, RED).cyl(.05, .035, .44, 8.6, fx, fz, 0xd9dcdd, 8);
  for (const [y, c] of [[8.1, 0xe8892b], [7.75, 0xf4f2ea], [7.4, 0x1d7a3a]]) k.box(1.5, .35, .02, fx + .79, y, fz, c);
  const sx = GATE + 1.35; k.box(1.15, .12, 1.15, sx, 0, -1.1, GREY).box(1.25, .12, 1.25, sx, 2.3, -1.1, BLUE);
  for (const [a, b, h, l, dx] of [[.08, 1.1, 2.2, 0, .52], [1.1, .08, 2.2, -.52, 0], [1.1, .08, 1, .52, 0]]) k.box(a, h, b, sx + dx, .12, -1.1 + l, WHITE);
  for (const [i, z] of [-5.2, -7].entries()) {
    const x = -w / 2 + .62; k.box(.05, 1.02, .05, x, 0, z - .75, STEEL).box(.05, 1.02, .05, x, 0, z + .75, STEEL).box(.5, .05, .05, x, 0, z - .75, STEEL).box(.5, .05, .05, x, 0, z + .75, STEEL);
    k.box(.04, .42, 1.6, x, .58, z, i ? 0xe9e6da : 0xd9c12c).face(S.regions.stripes, 1.6, .4, -z, .59, x + .03, { ry: Math.PI / 2 });
  }
  return k;
}

// The concrete of the yard and of the drive before the gate, laid over the ground as it falls.
function paving(F, P, terrain, W) {
  const at = [], color = [], index = [], w = P.w - .2, nx = 8, nz = 9, z0 = -P.d + .2, z1 = 1.6;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const a = (i / nx - .5) * w, v = z0 + (z1 - z0) * j / nz, [x, z] = F.at(a, v);
    at.push(a, terrain.at(x, z) - F.y + .022, v);
    const c = .92 + .06 * Math.sin(i * 2.1 + j * 1.3) + .04 * Math.sin(i * 5.3 - j * 3.7); color.push(c, c * .97, c * .91);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    if (j === nz - 1) {   // out of the gate only, and never on the road
      const v = z0 + (z1 - z0) * (j + .5) / nz, a = ((i + .5) / nx - .5) * w; if (Math.abs(a) > GATE + .4 || W.streetCls(...F.at(a, v), 0) >= 0) continue;
    }
    const p = j * (nx + 1) + i, q = p + nx + 1; index.push(p, q, p + 1, p + 1, q, q + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

export function policeStations(scene, W, terrain) {
  const S = boards(), M = { ...landmarkMaterials(), print: S.material }, plans = new Map(), cars = [];
  Object.assign(S.material, { emissive: new THREE.Color(0xffffff), emissiveMap: S.map, emissiveIntensity: 0 });
  W.nightSet?.push((n) => { S.material.emissiveIntensity = n * .42; });
  const floor = new THREE.MeshStandardMaterial({ color: 0x9d9990, vertexColors: true, roughness: .93, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  if (A.tex.concrete) pbrTop(floor, A.tex.concrete, 2.4, { k: .6, nor: .4 });
  // the light bar on the roof of a patrol jeep, in the car's own metres
  const vd = A.veh.Bolero, bar = vd && { geometry: merge([[1.2, .05, .26, 0, 0, 0x22252a], [.5, .12, .22, -.3, .05, 0xc01c1c], [.5, .12, .22, .3, .05, 0x2348c8]].map(([w, h, d, x, y, c]) => paint(new THREE.BoxGeometry(w, h, d).translate(x, vd.H + .02 + y + h / 2, -.1), c))),
    material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35 }) };
  W.policeBar = bar;   // stays on the jeep when it is driven away (main.js)
  const porches = new Map();
  // What a foot stands on at the entrance (world.js walkAt). The wheels keep to the yard.
  W.stationStepAt = (x, z) => {
    const near = porches.get(cellOf(x, z));
    if (near) for (const porch of near) { const h = porch(x, z); if (h !== null) return h; }
    return null;
  };
  const board = POLICE_PLOTS.map((P) => new LandmarkKit().face(S.regions[P.id], GATE * 2 + 1.2, 1, 0, 3.65, .06));
  W.policeStations = POLICE_PLOTS.map((P, i) => {
    const F = frame(P.x, P.z, Math.sin(P.yaw), Math.cos(P.yaw)), y = F.y = terrain.at(P.x, P.z);
    const key = P.w + ':' + P.d;
    if (!plans.has(key)) {   // the three plans are merged once and shared
      const k = plan(P.w, P.d, S), lod = placeParts(new THREE.Group(), { name: 'police station', F: { x: 0, z: 0, yaw: 0 }, y: 0, groups: [[k.solid, M.solid], [k.print, M.print], [k.glass, M.glass]] });
      plans.set(key, lod.levels[0].object);
    }
    const near = plans.get(key).clone(), lod = placeParts(scene, { name: P.n + ' Police Station', F, y, range: 700, groups: [[board[i].print, M.print], [[paving(F, P, terrain, W)], floor]] });
    lod.levels[0].object.add(...near.children);
    lod.traverse((m) => { if (m.material === floor) m.castShadow = false; });
    takeGround(W, F, 0, -P.d / 2, P.w / 2, P.d / 2, .6);
    const solid = (a, v, hw, hl, h, foot = 0) => W.addOBB(...F.at(a, v), hw, hl, F.yaw, y + foot - (foot ? 0 : .5), h + (foot ? 0 : .5));
    const side = (P.w / 2 - GATE) / 2, bw = P.w - 2.4, vw = Math.min(8.4, bw * .56), front = -P.d + .5 + DEEP;
    for (const s of [-1, 1]) { solid(s * (GATE + side), -.1, side, .15, 2.1); solid(s * (GATE + .27), -.1, .31, .31, 3.6); solid(s * (P.w / 2 - .1), -P.d / 2, .15, P.d / 2, 2.1); solid(s * (GATE - .08), -1.6, .06, 1.15, 2); }
    solid(0, -P.d + .1, P.w / 2, .15, 2.1); solid(0, -P.d + .5 + DEEP / 2, bw / 2, DEEP / 2, 9);
    for (const x of [-vw / 2 + .22, -vw / 6 - .1, vw / 6 + .1, vw / 2 - .22]) solid(x, front + 2.08, .2, .2, 3.4);
    solid(0, -.1, GATE, .2, 1.2, 3.5); solid(-P.w / 2 + 2.1, -3, .4, .4, 8); solid(GATE + 1.35, -1.1, .6, .6, 2.4);
    W.lampPos?.push(...[-1, 1].map((s) => { const [x, z] = F.at(s * (GATE + .27), .3); return [x, y + 5, z, .8, y]; }));
    // the jeep of the station waits in the yard, its nose to the gate
    const id = 'parked:police:' + P.id;
    if (vd && !W.state?.get(id)?.gone) {
      const [x, z] = F.at(P.w / 2 - 2.2, Math.min(-4.6, front + vd.L / 2 + .5)), v = parkedVehicle({ variant: 'Bolero', type: 'suv', parked: true, pcol: new THREE.Color(0xe3e6e6), dress: bar, x, y: terrain.at(x, z), z, yaw: F.yaw, speed: 0, dims: { W: vd.W, H: vd.H, L: vd.L }, key: id });
      cars.push(v); v.obb = W.addOBB(x, z, vd.W / 2, vd.L / 2, v.yaw, v.y - .2, vd.H + .2); v.obb.parkedCar = true;
    }
    const [gx, gz] = F.at(-1.75, -1.15), nx = -Math.sin(F.yaw), nz = -Math.cos(F.yaw);
    // the verandah with its two steps, and the sill of the entrance: [half width, how far out from the front, height]
    const floors = [[vw / 2, VERANDAH + .01, .42], [vw / 4, VERANDAH + .41, .28], [vw / 4, VERANDAH + .81, .14], [bw / 2 + .25, .25, .45]];
    const c = Math.cos(F.yaw), s = Math.sin(F.yaw), local = (x, z) => [(x - P.x) * c - (z - P.z) * s, (x - P.x) * s + (z - P.z) * c];
    const porch = (x, z) => {
      const [a, v] = local(x, z); let top = null;
      if (v > front) for (const [half, out, h] of floors) if (Math.abs(a) < half && v < front + out && h > (top ?? 0)) top = h;
      return top === null ? null : y + top;
    };
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const key = cellOf(P.x + i * CELL_M, P.z + j * CELL_M); if (!porches.has(key)) porches.set(key, []); porches.get(key).push(porch);
    }
    return { id: P.id, name: P.n + ' Police Station', x: P.x, y, z: P.z, yaw: F.yaw, at: F.at, w: P.w, d: P.d,
      // within its walls, up to the gate
      holds: (p) => { const [a, v] = local(p.x, p.z); return Math.abs(p.y - y) < 3 && Math.abs(a) < P.w / 2 && v > -P.d && v < .3; },
      // in the form of a check post (checkpoints.js): the constable at the gate is one of the city's posted officers
      post: { x: P.x, z: P.z, y: y + .045, tx: nz, tz: -nx, nx, nz, half: 0, name: P.n + ' Police Station', city: true, station: true, lanes: 0, officer: { x: gx, z: gz } } };
  });
  parkedCars(scene, W, cars);
  return W.policeStations.length;
}
