// What tells a resident where he is on the roads of central Patna, outsides only: the General Post Office, the corner block
// at Dak Bungalow, the Income Tax roundabout with its plinth and the fruit sellers beside it, the gate and lattice wall of
// the High Court, and the wide blue and yellow boards over Ashok Rajpath and Bailey Road.
// Seen in pictures of 2017 to 2026: colours, storeys, order of the names. Estimates: bay widths, heights, the fruit stalls'
// number. The footprints are the mapped ones (OpenStreetMap, ODbL). Shop boards name a trade, never a firm.
import * as THREE from 'three';
import { LandmarkKit, frame, holdFrontage, landmarkMaterials, placeLandmark, placeParts, printSheet, quadFace, takeGround } from './kurji-kit.js';
import { plantTree } from './kurji-ground.js';
import { bushMesh } from './planted-median.js';
import { CITY_BLOCKS } from './landmark-patch.js';

const DARK = 0x23272a, HINDI = '"Kohinoor Devanagari", sans-serif';
const ISLAND = { x: -1006.2, z: -971.5 };

// ---------------------------------------------------------------- the printed boards
const NAMES = {   // three groups of three; the yellow parts stand between them
  kargil: [[['बी.एन. कॉलेज', 'B.N. College'], ['सिविल कोर्ट', 'Civil Court'], ['पी.एम.सी.एच.', 'P.M.C.H.']], [['पटना विश्वविद्यालय', 'Patna University'], ['एन.आई.टी.', 'N.I.T.'], ['गुरुद्वारा साहिब', 'Gurudwara Sahib']], [['सब्जीबाग', 'Sabzibagh'], ['जी.एम. रोड', 'G.M. Road'], ['मखनियाँ कुआँ', 'Makhania Kuan']]],
  bailey: [[['पटना उच्च न्यायालय', 'Patna High Court'], ['इनकम टैक्स गोलंबर', 'Income Tax Golambar']], [['तारामंडल', 'Taramandal'], ['कोतवाली थाना', 'Kotwali Thana']], [['एग्जीबिशन रोड', 'Exhibition Road'], ['गांधी मैदान', 'Gandhi Maidan']]],
};
const SHOPS = [['किताब घर', 'BOOKS & STATIONERY', '#f2c230', '#7a1414'], ['मोबाइल रिपेयर', 'MOBILE REPAIR', '#1f4aa8', '#ffffff'], ['रेडीमेड वस्त्र', 'READYMADE GARMENTS', '#b3191c', '#fff4d0'], ['चश्मा घर', 'SPECTACLES', '#f4f2ea', '#1d4e2a'], ['भोजनालय', 'VEG MEALS & TEA', '#1d6b3a', '#ffe9a0'], ['दवा दुकान', 'MEDICINES', '#f3f5f5', '#b01e22'], ['फोटो स्टेट', 'PHOTOCOPY & PRINT', '#ffd23c', '#1a1a1a'], ['जूता घर', 'SHOES', '#5a1f5e', '#ffffff']];

// `spans`: the width of each board over its road in metres, so that the letters are drawn in the shape they hang in.
const BOARD_H = 2.15;
function sheet(spans) {
  return printSheet(2048, 1536, (g, cell) => {
    const fit = (text, x, y, w, size, family, color, weight = 'bold') => { g.fillStyle = color; g.font = `${weight} ${size}px ${family}`; g.fillText(text, x, y, w); };
    const arrow = (u, y0, y1, s) => { g.strokeStyle = '#fff'; g.lineWidth = s * .42; g.beginPath(); g.moveTo(u, y1); g.lineTo(u, y0 + 2); g.moveTo(u - s, y0 + s); g.lineTo(u, y0); g.lineTo(u + s, y0 + s); g.stroke(); };
    Object.entries(NAMES).forEach(([id, groups], row) => groups.forEach((group, k) => cell(id + k, (row * 3 + k) % 2 * 1024, (row * 3 + k >> 1) * 300, 1024, 300, (cw, h) => {
      const w = h * (spans[id] || 14) / 3 / BOARD_H, side = Math.min(72, w * .1), strip = 44, inner = w - side * 2; g.scale(cw / w, 1);
      g.fillStyle = '#f0b01e'; g.fillRect(0, 0, w, h); fit(id === 'bailey' ? 'बेली रोड   •   BAILEY ROAD' : 'टेक फ्लाईओवर   •   TAKE FLYOVER', w / 2, 23, inner, 32, HINDI, '#20242c');
      g.fillStyle = '#1550b4'; g.fillRect(side, strip, inner, h - strip); g.strokeStyle = '#eef3f8'; g.lineWidth = 4; g.strokeRect(side + 6, strip + 6, inner - 12, h - strip - 12);
      if (inner / group.length < 330) group.forEach(([hi, en], i) => {   // a narrow board: one place to a line
        const lh = (h - strip - 16) / group.length, y = strip + 8 + lh * (i + .5); if (i) { g.fillStyle = '#eef3f8'; g.fillRect(side + 8, y - lh / 2 - 1, inner - 16, 3); }
        fit(hi, side + inner * .25, y + 3, inner * .4, 46, HINDI, '#fff'); fit(en, side + inner * .67, y + 2, inner * .37, 38, 'Arial', '#fff'); arrow(side + inner * .925, y - 24, y + 24, 14);
      });
      else group.forEach(([hi, en], i) => {
        const span = inner / group.length, x = side + span * i; if (i) { g.fillStyle = '#eef3f8'; g.fillRect(x - 2, strip + 8, 4, h - strip - 16); }
        fit(hi, x + span * .43, strip + 76, span * .74, 92, HINDI, '#fff'); fit(en, x + span * .43, strip + 184, span * .74, 72, 'Arial', '#fff'); arrow(x + span * .905, strip + 48, h - 44, 30);
      });
      for (const x of [side / 2, w - side / 2]) { g.save(); g.translate(x, (h + strip) / 2); g.rotate(-Math.PI / 2); fit('पटना  PATNA', 0, 2, h - strip - 30, 36, HINDI, '#20242c'); g.restore(); }
    })));
    const plain = (id, x, y, w, h, bg, lines) => cell(id, x, y, w, h, () => { g.fillStyle = bg; g.fillRect(0, 0, w, h); for (const [text, v, size, color, family] of lines) fit(text, w / 2, h * v, w * .92, size, family || HINDI, color); });
    plain('court', 0, 900, 1024, 128, '#f1efe8', [['पटना उच्च न्यायालय', .54, 78, '#a3221d']]);
    plain('gpo', 1024, 900, 1024, 128, '#f1efe8', [['पटना जी.पी.ओ.  •  PATNA G.P.O.', .54, 60, '#8f1622']]);
    plain('tax', 0, 1028, 1024, 160, '#f3f1ea', [['इनकम टैक्स गोलंबर', .34, 66, '#8f1622'], ['INCOME TAX GOLAMBAR', .76, 46, '#20242c', 'Arial']]);
    plain('dak', 1024, 1028, 1024, 160, '#1550b4', [['डाकबंगला चौराहा', .34, 70, '#fff'], ['DAK BUNGALOW CHAURAHA', .77, 48, '#fff', 'Arial']]);
    SHOPS.forEach(([hi, en, bg, ink], i) => plain('shop' + i, i % 4 * 512, 1188 + Math.floor(i / 4) * 128, 512, 128, bg, [[hi, .36, 56, ink], [en, .78, 32, ink, 'Arial']]));
    plain('curtain', 1024, 1444, 256, 92, '#b9a377', []);
    // What is seen through the arches of the post office, after dark by its own light: rooms upstairs, doors below.
    const wash = (w, h, stops) => { const l = g.createLinearGradient(0, 0, 0, h); stops.forEach(([at, c]) => l.addColorStop(at, c)); g.fillStyle = l; g.fillRect(0, 0, w, h); };
    const folds = (w, h, dark) => { for (let x = 0, i = 0; x < w; x += 5 + i * 3 % 4, i++) { g.fillStyle = `rgba(58,34,12,${dark * (i % 2 ? 1 : .35)})`; g.fillRect(x, 0, 2.5, h); } };
    const leaves = (w, h, fan) => {   // two teak leaves under a fanlight
      wash(w, h, fan); g.fillStyle = '#2c1c12'; g.fillRect(w / 2 - 1, 0, 2, 30); g.fillRect(0, 28, w, 4);
      for (const x of [0, w / 2]) { g.fillStyle = '#5a3823'; g.fillRect(x + 1, 32, w / 2 - 2, h - 32); g.fillStyle = '#432817'; for (const [y, k] of [[36, 20], [60, 26]]) g.fillRect(x + 6, y, w / 2 - 12, k); }
      g.fillStyle = '#c9a24c'; g.fillRect(w / 2 - 5, 62, 2.5, 4); g.fillRect(w / 2 + 2.5, 62, 2.5, 4);
    };
    [
      ['roomWarm', (w, h) => { wash(w, h, [[0, '#ffdf9e'], [.35, '#e9ba70'], [1, '#93683a']]); folds(w, h, .2); }],
      ['roomDim', (w, h) => { wash(w, h, [[0, '#5d482e'], [1, '#33281d']]); folds(w, h, .3); }],
      ['roomTube', (w, h) => { wash(w, h, [[0, '#8fa39b'], [.3, '#b9c9bd'], [1, '#6d7b72']]); g.fillStyle = '#ffffff'; g.fillRect(10, 24, w - 26, 3); g.fillStyle = '#3f4b47'; g.fillRect(4, 58, 22, h - 58); g.fillRect(34, 68, w - 38, h - 68); g.fillStyle = '#7d6a4a'; for (let y = 62; y < h; y += 9) g.fillRect(6, y, 18, 5); }],
      ['hall', (w, h) => { wash(w, h, [[0, '#8a6334'], [.3, '#ffd892'], [.62, '#c08a4c'], [1, '#6b4727']]); g.fillStyle = '#3a2415'; g.fillRect(0, 66, w, h - 66); g.fillStyle = '#59381f'; g.fillRect(0, 64, w, 4); g.fillStyle = '#2c2118'; for (let x = 4; x < w; x += 8) g.fillRect(x, 30, 1.6, h - 30); g.fillRect(0, 28, w, 3); }],
      ['doorLit', (w, h) => leaves(w, h, [[0, '#a87a40'], [.3, '#e3b468'], [1, '#e3b468']])],
      ['doorShut', (w, h) => leaves(w, h, [[0, '#26323a'], [1, '#1c262d']])],
      ['lampGlass', (w, h) => wash(w, h, [[0, '#fffaf0'], [1, '#fffaf0']])],
    ].forEach(([id, paint], i) => cell(id, 1290 + i * 70, 1444, 64, 92, paint));
    plain('fruit', 0, 1444, 1024, 92, '#f0b01e', [['ताज़ा फल  •  FRESH FRUIT', .54, 54, '#8f1622']]);
  });
}

// ---------------------------------------------------------------- walls round a mapped footprint
// Edges with the outside on local +z; ring points are relative to the frame.
function edgesOf(ring) {
  let area = 0; ring.forEach(([x, z], i) => { const [a, b] = ring.at(i - 1); area += a * z - x * b; });
  const R = area > 0 ? ring : ring.slice().reverse();
  return R.map(([ax, az], i) => {
    const [bx, bz] = R[(i + 1) % R.length], L = Math.hypot(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L, yaw = Math.atan2(nx, nz), mx = (ax + bx) / 2, mz = (az + bz) / 2;
    return { L, yaw, mx, mz, nx, nz, to: (g) => g.rotateY(yaw).translate(mx, 0, mz) };
  });
}
const plane = (w, h, x, y0, z) => new THREE.PlaneGeometry(w, h).translate(x, y0 + h / 2, z);
const block = (w, h, d, x, y0, z) => new THREE.BoxGeometry(w, h, d).translate(x, y0 + h / 2, z);
const lid = (ring, y) => new THREE.ShapeGeometry(new THREE.Shape(ring.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2).translate(0, y, 0);
function local(ring) {
  let x = 0, z = 0; for (const p of ring) { x += p[0] / ring.length; z += p[1] / ring.length; }
  return { F: frame(x, z, 0, 1), ring: ring.map((p) => [p[0] - x, p[1] - z]) };
}
function shell(kit, ring, y0, y1, color, roof) {
  for (const e of edgesOf(ring)) kit.add(e.to(plane(e.L, y1 - y0, 0, y0, 0)), color);
  kit.add(lid(ring, y1), roof);
}
function solids(W, F, ring, y, h) {
  for (const e of edgesOf(ring)) W.addOBB(F.x + e.mx - e.nx * .4, F.z + e.mz - e.nz * .4, e.L / 2, .4, e.yaw, y - .5, h);
  // the generic roadside keeps out of the whole footprint
  const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]), inside = (x, z) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, zi] = ring[i], [xj, zj] = ring[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; } return c; };
  // and neither a tree of the survey nor grass grows inside it
  for (let x = Math.min(...xs); x < Math.max(...xs); x += 3) for (let z = Math.min(...zs); z < Math.max(...zs); z += 3) if (inside(x, z)) (W.kurjiGround ||= []).push([F.x + x, F.z + z, 1.8]);
  for (let x = Math.min(...xs) - 1; x < Math.max(...xs) + 1; x += 1.4) for (let z = Math.min(...zs) - 1; z < Math.max(...zs) + 1; z += 1.4) if (inside(x, z)) holdFrontage(W, F.x + x, F.z + z);
}

// The General Post Office: two tall storeys in white, crimson bands and arch rims, an arcade below, a tiled porch.
function postOffice(scene, W, M, S, terrain) {
  const { F, ring } = local(CITY_BLOCKS.gpo), y = terrain.at(F.x, F.z) - .05, near = new LandmarkKit(), far = new LandmarkKit(), WHITE = 0xf0eee7, RED = 0x8f1a26, H = 11;
  shell(near, ring, 0, H, WHITE, 0x9a948a); shell(far, ring, 0, H, WHITE, 0x9a948a);
  const P = edgesOf(ring).find((e) => Math.hypot(e.mx + F.x + 1870.35, e.mz + F.z + 779.7) < 1), chance = (a, b) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
  edgesOf(ring).forEach((e, side) => {
    for (const [y0, h, d] of [[0, .6, .16], [5.15, .45, .3], [9.7, .4, .36], [H - .12, .34, .2]]) { near.add(e.to(block(e.L + d, h, d, 0, y0, d / 2)), RED); if (d > .2) far.add(e.to(plane(e.L, h, 0, y0, .12)), RED); }
    const n = Math.floor(e.L / 3.9); if (!n) return;
    const step = e.L / n;
    far.add(e.to(plane(e.L - 1.2, 2.6, 0, 1, .1)), 0x6f6764);
    for (let i = 0; i < n; i++) {
      const x = (i + .5) * step - e.L / 2, k = new LandmarkKit(), q = chance(side + 1, i), r = chance(i + 3, side + 7);
      // Most rooms are dark at night. Somebody still sorts the post: a lamp behind a curtain, a tube light over the files.
      const room = q < .2 ? 'roomWarm' : q < .32 ? 'roomTube' : q < .46 ? 'roomDim' : null, door = e.mx === P.mx && e.mz === P.mz ? 'hall' : r < .1 ? 'hall' : r < .3 ? 'doorLit' : 'doorShut';
      k.face(S.regions[door], 2.3, 3.65, x, .6, .07, { spring: 2.5 }).arch(2.3, 2.5, .3, x, .6, .02, .2, RED).arch(1.35, 1.75, .22, x, 6.3, .02, .16, RED);
      if (room) k.face(S.regions[room], 1.35, 2.425, x, 6.3, .07, { spring: 1.75 }); else k.archPanel(1.35, 1.75, x, 6.3, .07, 0x33424a);
      k.box(1.9, .16, .4, x, 6.1, .2, WHITE); k.box(.07, 2.36, .05, x, 6.3, .1, WHITE); k.box(1.3, .07, .05, x, 7.2, .1, WHITE).box(1.3, .07, .05, x, 8.02, .1, WHITE);
      near.solid.push(...k.solid.map((g) => e.to(g))); near.print.push(...k.print.map((g) => e.to(g.toNonIndexed())));
      // the lit ones are still seen from far off
      const f = new LandmarkKit(); if (room && room !== 'roomDim') f.face(S.regions[room], 1.35, 2.2, x, 6.3, .1); if (door !== 'doorShut') f.face(S.regions[door], 2.3, 3.2, x, .6, .13);
      far.print.push(...f.print.map((g) => e.to(g.toNonIndexed())));
    }
  });
  const porch = new LandmarkKit();
  for (const x of [-3.7, -1.3, 1.3, 3.7]) porch.cyl(.24, .2, 0, 4, x, 1.7, WHITE, 10).box(.6, .4, .6, x, 0, 1.7, RED);
  porch.box(8.6, .45, 2.2, 0, 4, 1.05, WHITE); porch.add(new THREE.BoxGeometry(8.9, .16, 2.75).rotateX(.42).translate(0, 5.25, 1.2), 0xa8472f);
  for (let x = -4.2; x <= 4.3; x += .6) porch.add(new THREE.BoxGeometry(.12, .1, 2.75).rotateX(.42).translate(x, 5.35, 1.22), 0x8d3825);
  porch.face(S.regions.gpo, 7.4, .9, 0, 9.98, .42);   // over the upper windows
  // a round lamp hangs under the porch
  porch.box(.05, .3, .05, 0, 3.7, 1.05, 0x3a3a3c); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; porch.face(S.regions.lampGlass, .19, .26, Math.sin(a) * .16, 3.46, 1.05 + Math.cos(a) * .16, { ry: a }); }
  for (const g of porch.solid) near.solid.push(P.to(g)); for (const g of porch.print) near.print.push(P.to(g.toNonIndexed()));
  placeLandmark(scene, M, 'Patna General Post Office', near, far, F, y, { swap: 260 });
  solids(W, F, ring, y, H);
  const [lx, lz] = frame(F.x + P.mx, F.z + P.mz, P.nx, P.nz).at(0, 1.4); W.lampPos?.push([lx, y + 3.4, lz, .6, y]);
}

// The corner block at Dak Bungalow: seven storeys of pink-brown stone behind deep ribs, shops and boards at its foot.
function cornerBlock(scene, W, M, S, terrain) {
  const { F, ring } = local(CITY_BLOCKS.dak), y = terrain.at(F.x, F.z) - .05, near = new LandmarkKit(), far = new LandmarkKit(), STONE = 0xb3917f, RIB = 0xc4a593, BAND = 0x8d5f52, G = 4.4, FH = 3.35, N = 6, H = G + N * FH;
  shell(near, ring, 0, H, STONE, 0x8f887e); shell(far, ring, 0, H, STONE, 0x8f887e);
  const inner = ring.map(([x, z]) => [x * .74 - 1.5, z * .6 - 1]); shell(near, inner, H, H + 3.4, RIB, 0x8f887e); shell(far, inner, H, H + 3.4, RIB, 0x8f887e);
  let shop = 0;
  for (const e of edgesOf(ring)) {
    for (const [y0, h, d] of [[G - .5, .5, .9], [H - .2, 1.1, .5]]) near.add(e.to(block(e.L + d * .9, h, d, 0, y0, d / 2)), RIB);
    // a paved strip before the shops, where the road leaves room
    if ([-.45, 0, .45].every((k) => W.streetCls(F.x + e.mx + e.nx * 3 + e.nz * e.L * k, F.z + e.mz + e.nz * 3 - e.nx * e.L * k, .4) < 0)) { near.add(e.to(block(e.L + 5.2, .16, 2.6, 0, 0, 1.3)), 0x9a9389); takeGround(W, frame(F.x + e.mx, F.z + e.mz, e.nx, e.nz), 0, 1.3, e.L / 2 + 2.4, 1.2, .3); }
    const n = Math.max(1, Math.round(e.L / 3.5)), step = e.L / n;
    for (let f = 0; f < N; f++) {
      const y0 = G + f * FH;
      near.add(e.to(plane(e.L, .8, 0, y0 + .05, .06)), BAND); far.add(e.to(plane(e.L - .6, 1.6, 0, y0 + 1.1, .12)), 0x4d4744);
      for (let i = 0; i < n; i++) {
        const x = (i + .5) * step - e.L / 2, w = step - .85;
        if ((i * 7 + f * 3) % 5) near.add(e.to(plane(w, 1.75, x, y0 + 1.05, .07)), DARK);
        else { const k = new LandmarkKit(); k.face(S.regions.curtain, w, 1.75, x, y0 + 1.05, .07); near.print.push(...k.print.map((g) => e.to(g.toNonIndexed()))); }   // a drawn curtain, lit after dark
        near.add(e.to(block(w + .2, .12, .7, x, y0 + 2.86, .35)), RIB);
        if ((i * 5 + f * 11) % 6 === 0) near.add(e.to(block(.85, .55, .45, x + .3, y0 + .35, .35)), 0xd3d2cb);   // an air cooler here and there
      }
    }
    for (let i = 0; i <= n; i++) near.add(e.to(block(.42, H - G + .4, .85, i * step - e.L / 2 + (i ? i === n ? -.21 : 0 : .21), G, .42)), RIB);
    for (let i = 0; i < n; i++) {
      const x = (i + .5) * step - e.L / 2; if (step < 2) continue;
      near.add(e.to(plane(step - .5, 2.7, x, .15, .08)), [0x5c6a72, 0x31363a, 0x4a6b86, 0x7a7f80][(shop * 3) % 4]);
      const k = new LandmarkKit(); k.face(S.regions['shop' + shop++ % 8], step - .3, (step - .3) / 4, x, 3, .95); near.print.push(...k.print.map((g) => e.to(g.toNonIndexed())));
    }
  }
  placeLandmark(scene, M, 'Dak Bungalow corner block', near, far, F, y, { swap: 330 });
  solids(W, F, ring, y, H);
}

// ---------------------------------------------------------------- boards over the road
// From (x, z) on the carriageway of travel t: where a post can stand, looking along (lx, lz) from `from` to `to` metres.
function footing(W, x, z, lx, lz, from, to, margin = .9) {
  for (let u = from; u <= to; u += .4) { const a = x + lx * u, b = z + lz * u; if (W.streetCls(a, b, margin) < 0 && !W.containsBuilding?.(a, b, .8) && !W.near(b).some((o) => Math.abs(o.x - a) < .9 && Math.abs(o.z - b) < .9 && Math.min(o.hw, o.hl) < 1.2)) return u; }
  return null;
}
// Where its posts stand and how wide it is; the lettering needs the width before the board is built.
function gantryPlan(W, x, z, tx, tz) {
  // three posts: the near verge, the median, the far verge beyond the other carriageway
  const lx = tz, lz = -tx, left = footing(W, x, z, lx, lz, 3, 14), mid = footing(W, x, z, -lx, -lz, 3, 14); if (left === null || mid === null) return null;
  let road = null; for (let u = mid + 1; u < mid + 14 && road === null; u += .5) if (W.streetCls(x - lx * u, z - lz * u, 0) >= 0) road = u;
  const right = road === null ? null : footing(W, x, z, -lx, -lz, road + 4, road + 20), a0 = -left, a1 = right ?? mid, c = (a0 + a1) / 2, half = (a1 - a0) / 2 + .5;
  return { x, z, tx, tz, lx, lz, c, half, posts: [a0, mid, ...(right === null ? [] : [right])].map((u) => u - c) };
}
function gantry(scene, W, M, S, terrain, id, plan) {
  if (!plan) return null;
  const { x, z, tx, tz, lx, lz, c, half, posts } = plan;
  // front (+z of the frame) towards the traffic that reads it; local a grows to the reader's right
  const F = frame(x - lx * c, z - lz * c, -tx, -tz), y = terrain.at(F.x, F.z) - .05, kit = new LandmarkKit(), STEEL = 0x5f7d98, top = (a) => 6.3 + 1.2 * (1 - (a / half) ** 2);
  for (const a of posts) {
    const inner = Math.abs(a) < half - 2, h = top(a);
    kit.cyl(.21, .19, 0, h + .1, a, -.35, STEEL, 12).box(.8, .3, .8, a, 0, -.35, 0x9a968c);
    if (inner) kit.add(new THREE.CylinderGeometry(.15, .17, 3.1, 10).rotateZ(.42).translate(a - .6, h - 1.2, -.35), STEEL).add(new THREE.CylinderGeometry(.15, .17, 3.1, 10).rotateZ(-.42).translate(a + .6, h - 1.2, -.35), STEEL);
    W.addOBB(...F.at(a, -.35), .4, .4, F.yaw, y, h); holdFrontage(W, ...F.at(a, -.35));
  }
  const n = 18, BH = BOARD_H;
  for (let i = 0; i < n; i++) {
    const p = -half + 2 * half * i / n, q = -half + 2 * half * (i + 1) / n, l = Math.hypot(q - p, top(q) - top(p)), tilt = Math.atan2(top(q) - top(p), q - p), k = Math.floor(i / 6), [u0, v0, u1, v1] = S.regions[id + k], s = (u1 - u0) / 6;
    kit.add(new THREE.BoxGeometry(l + .04, BH, .2).rotateZ(tilt).translate((p + q) / 2, (top(p) + top(q)) / 2 + BH / 2, -.12), 0x8a959d);
    kit.print.push(quadFace([u0 + s * (i % 6), v0, u0 + s * (i % 6 + 1), v1], [p, top(p), .02], [q, top(q), .02], [q, top(q) + BH, .02], [p, top(p) + BH, .02]));
  }
  placeParts(scene, { name: 'Direction boards ' + id, F, y, range: 900, groups: [[kit.solid, M.solid], [kit.print, M.print]] });
  return { posts: posts.map((a) => F.at(a, -.35).map((v) => +v.toFixed(1))), span: +(half * 2).toFixed(1) };
}

// ---------------------------------------------------------------- Income Tax roundabout
function taxIsland(scene, W, M, S, terrain) {
  const F = frame(ISLAND.x, ISLAND.z, .35, 1), y = terrain.at(F.x, F.z), kit = new LandmarkKit(), WHITE = 0xf0eee6, RED = 0x9d2a26, R = 15.6;
  // red paving with a white edge, a step above the lawn, and the white plinth on its north-west side
  kit.box(13.4, .2, 9.4, 2.5, -.02, 2, 0xe6e2d8); kit.box(13, .2, 9, 2.5, .02, 2, 0xa9523f);
  for (let a = -3; a <= 8; a += 1.6) kit.box(.05, .02, 9, a, .215, 2, 0x8c4334);
  for (const [w, h, y0] of [[6, .3, .2], [5, .3, .5], [4, .3, .8]]) kit.box(w, h, w, 2.5, y0, 2, WHITE);
  kit.box(2.9, .35, 2.9, 2.5, 1.1, 2, RED).box(2.5, 2.3, 2.5, 2.5, 1.45, 2, WHITE).box(3, .28, 3, 2.5, 3.75, 2, WHITE).box(2.7, .12, 2.7, 2.5, 4.03, 2, RED);
  for (const [ry, dx, dz] of [[0, 0, 1.27], [Math.PI, 0, -1.27]]) kit.face(S.regions.tax, 2.4, .72, 2.5 + dx, 2.2, 2 + dz, { ry });
  // the name on the lawn stands high enough to be read over the railing
  kit.box(5.6, 1.2, .3, -6.4, 0, 9, RED).box(5.4, 1.1, .16, -6.4, 1.2, 9, WHITE); for (const [ry, dz] of [[0, .1], [Math.PI, -.1]]) kit.face(S.regions.tax, 5.2, .95, -6.4, 1.27, 9 + dz, { ry });
  // the railing round the lawn: white posts with red caps
  const n = 44, rail = 2 * Math.PI * R / n;
  for (let i = 0; i < n; i++) {
    const t = i / n * Math.PI * 2, u = t + Math.PI / n, x = Math.cos(t) * R, z = Math.sin(t) * R;
    kit.box(.2, 1, .2, x, 0, z, WHITE, -t).box(.26, .14, .26, x, 1, z, RED, -t);
    for (const h of [.1, .5, .85]) kit.box(.05, h === .1 ? .22 : .05, rail - .1, Math.cos(u) * R, h, Math.sin(u) * R, h === .1 ? RED : WHITE, -u);
  }
  placeParts(scene, { name: 'Income Tax Golambar', F, y, range: 700, groups: [[kit.solid, M.solid], [kit.print, M.print]] });
  W.addOBB(...F.at(2.5, 2), 3, 3, F.yaw, y, 4.2);
  for (let i = 0; i < 12; i++) { const t = (i + .5) / 12 * Math.PI; W.addOBB(F.x, F.z, R * Math.cos(Math.PI / 24), R * Math.sin(Math.PI / 24), t, y, 1.05); }
  const rows = [], R1 = (i) => (Math.sin(i * 91.7) * 4375.5) % 1 * .5 + .5;
  for (let i = 0; i < 46; i++) { const t = i / 46 * Math.PI * 2, r = 13.3 + .7 * R1(i), [x, z] = [F.x + Math.cos(t) * r, F.z + Math.sin(t) * r], h = .7 + .35 * R1(i + 9); rows.push([x, terrain.at(x, z) - .05, z, 1.5, h, t * 3, i % 4]); }
  const hedge = bushMesh(rows, 'Income Tax Golambar hedge'); scene.add(hedge);
  for (const [a, d, s, kind] of [[-8.5, -4, 1, 0], [-3, -9.5, .9, 1], [6, -8.5, 1.05, 0], [-9.5, 3.5, .8, 0], [10.5, -2.5, .8, 2]]) { const [x, z] = F.at(a, d); plantTree(W, terrain, x, z, s, kind); }
}

// Fruit sellers on the verge round the roundabout: barrows under a sheet, purple cloth, fruit in rising rows.
function fruitMarket(scene, W, M, S, terrain) {
  const spots = [];
  for (let k = 0; k < 160 && spots.length < 10; k++) {
    const t = 2.2 + k * .038, r = 38.2, x = ISLAND.x + Math.cos(t) * r, z = ISLAND.z + Math.sin(t) * r;
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 3.3)) continue;
    const yaw = Math.atan2(ISLAND.x - x, ISLAND.z - z), F = frame(x, z, ISLAND.x - x, ISLAND.z - z);
    if ([[-1.5, -1.2], [1.5, -1.2], [-1.5, 1.9], [1.5, 1.9], [0, 0]].some(([a, d]) => { const p = F.at(a, d); return W.streetCls(...p, .5) >= 0 || W.containsBuilding?.(...p, .4) || Math.abs(terrain.at(...p) - terrain.at(x, z)) > .1; })) continue;
    if (W.near(z).some((o) => Math.hypot(o.x - x, o.z - z) < 1.6 + Math.min(3, Math.max(o.hw, o.hl)))) continue;
    spots.push({ x, z, yaw, F });
  }
  if (!spots.length) return 0;
  const O = frame(ISLAND.x, ISLAND.z, 0, 1), y0 = terrain.at(ISLAND.x, ISLAND.z), kit = new LandmarkKit(), fruit = [], c = new THREE.Color(), FRUIT = [0xf08a1c, 0xb3202a, 0xe9c23a, 0x6aa336, 0xf0a23a, 0x8c1f2c], SHEETS = [0x2b62ad, 0xd8b23a, 0x3c7f58, 0xc9c4b6];
  spots.forEach(({ x, z, yaw, F }, i) => {
    const y = terrain.at(x, z) - y0 + (W.paved?.(x, z, .05) ? .15 : 0), k = new LandmarkKit(), CLOTH = i % 3 === 1 ? 0x7d2a5c : 0x5b2c83;
    k.box(2.6, .06, 1.5, 0, .72, 0, 0x7a5a3a).box(2.64, .68, .04, 0, .06, .76, CLOTH).box(.04, .68, 1.5, -1.31, .06, 0, CLOTH).box(.04, .68, 1.5, 1.31, .06, 0, CLOTH);
    for (let s = 0; s < 4; s++) k.box(2.56, .14 + s * .15, .36, 0, .78, .55 - s * .36, CLOTH);
    for (const [a, d] of [[-1.35, .8], [1.35, .8], [-1.35, -.85], [1.35, -.85]]) k.cyl(.03, .03, 0, d > 0 ? 2.35 : 2.05, a, d, 0x8a7350, 6);
    k.add(new THREE.BoxGeometry(3, .03, 2.1).rotateX(.17).translate(0, 2.24, 0), SHEETS[i % 4]); k.box(3, .16, .02, 0, 2.27, 1.04, SHEETS[i % 4]);
    k.box(2.7, .04, .04, 0, 2.05, .7, 0x8a7350);
    for (let b = 0; b < 6; b++) for (let j = 0; j < 7; j++) k.add(new THREE.CylinderGeometry(.018, .022, .17, 5).rotateZ(.5 * Math.cos(j * 2.1)).rotateX(.5 * Math.sin(j * 2.1)).translate(-1.1 + b * .44 + .05 * Math.cos(j * 2.1), 1.9 - j * .05, .7 + .05 * Math.sin(j * 2.1)), j % 4 ? 0xe2bd33 : 0xa6a53a);
    if (i % 3 === 0) k.face(S.regions.fruit, 2.6, .23, 0, 2.2, 1.06);
    const turn = (g) => g.rotateY(yaw).translate(x - ISLAND.x, y, z - ISLAND.z);
    kit.solid.push(...k.solid.map(turn)); kit.print.push(...k.print.map(turn));
    for (let s = 0; s < 4; s++) for (let u = 0; u < 15; u++) { const kind = FRUIT[(i * 2 + s + Math.floor(u / 5)) % 6]; for (const lift of [0, 1]) if (!lift || u % 5 && u < 14) { const [a, b] = F.at(-1.19 + u * .17 - lift * .085, .57 - s * .36); fruit.push([a, y + y0 + .78 + s * .15 + .14 + .075 + lift * .115, b, kind]); } }
    W.addOBB(x, z, 1.35, .85, yaw, y + y0, 1.5); for (const a of [-1.2, 0, 1.2]) for (const d of [-1, 0, 1, 2]) holdFrontage(W, ...F.at(a, d));
  });
  placeParts(scene, { name: 'Fruit market', F: O, y: y0, range: 420, groups: [[kit.solid, M.solid], [kit.print, M.print]] });
  const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(.082, 7, 5), new THREE.MeshStandardMaterial({ roughness: .5 }), fruit.length), m = new THREE.Matrix4();
  fruit.forEach(([x, y, z, col], i) => { balls.setMatrixAt(i, m.makeTranslation(x - O.x, y - y0, z - O.z)); balls.setColorAt(i, c.setHex(col).multiplyScalar(.82 + .3 * ((i * .618) % 1))); });
  balls.computeBoundingSphere(); balls.name = 'Fruit'; const lod = new THREE.LOD(); lod.addLevel(balls, 0); lod.addLevel(new THREE.Group(), 130, .05); lod.position.set(O.x, y0, O.z); scene.add(lod);
  return spots.length;
}

// ---------------------------------------------------------------- High Court: gate and wall along the road
function courtGate(scene, W, M, S, terrain) {
  const WHITE = 0xf0eee7, RED = 0xa3372c, BRICK = 0x9c5240, kits = [], out = 8.6;
  // the carriageway's middle line past the court, from north to south
  for (const [[ax, az], [bx, bz], gate] of [[[-1062, -1438.9], [-1075.2, -1481.6], false], [[-1075.2, -1481.6], [-1096.9, -1537], true]]) {
    const L = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / L, tz = (bz - az) / L, F = frame((ax + bx) / 2 + tz * out, (az + bz) / 2 - tx * out, -tz, tx), y = terrain.at(F.x, F.z) - .04, kit = new LandmarkKit(), G = gate ? 5.6 : 0;
    const wall = (a0, a1) => {
      const n = Math.max(1, Math.round((a1 - a0) / 2.7)), step = (a1 - a0) / n, mid = (a0 + a1) / 2, len = a1 - a0;
      kit.box(len, 1.15, .28, mid, 0, 0, WHITE).box(len, .12, .36, mid, 1.15, 0, RED).box(len, .06, .08, mid, 2.05, 0, WHITE).box(len, .5, .2, mid, 0, 1.35, BRICK).box(len, .4, 1.1, mid, 0, .75, 0x5a4636);
      for (let i = 0; i <= n; i++) kit.box(.22, 2.25, .3, a0 + i * step, 0, 0, i % 2 ? RED : WHITE);
      for (let i = 0; i < n; i++) {
        const x = a0 + (i + .5) * step, w = step / 2 - .12;
        for (const s of [-1, 1]) { kit.add(new THREE.TorusGeometry(.3, .028, 4, 10).translate(x + s * w * .52, 1.66, 0), WHITE); for (const q of [-1, 1]) kit.add(new THREE.BoxGeometry(.04, .95, .05).rotateZ(q * .72).translate(x + s * w * .52, 1.66, 0), WHITE); kit.box(.04, .8, .05, x + s * w, 1.27, 0, WHITE); }
        kit.box(.05, .8, .05, x, 1.27, 0, WHITE);
      }
      W.addOBB(...F.at(mid, .3), len / 2, .5, F.yaw, y, 2.2); W.addOBB(...F.at(mid, 1.1), len / 2, .42, F.yaw, y, .6);
      const rows = []; for (let a = a0 + .7; a < a1 - .4; a += 1.05) { const [x, z] = F.at(a, .78); rows.push([x, y + .3, z, 1.25, .72 + .12 * Math.sin(a * 3.1), a, Math.abs(Math.round(a * 1.7)) % 4]); }
      kits.push(...rows);
    };
    wall(-L / 2, -G); wall(G, L / 2);
    for (let a = -L / 2; a <= L / 2; a += 1.2) for (const d of [-1, 0, 1, 2.2]) holdFrontage(W, ...F.at(a, d));
    if (gate) {
      for (const s of [-1, 1]) {
        const x = s * 5;
        kit.box(1.5, .5, 1.5, x, 0, 0, RED).box(1.25, 4, 1.25, x, .5, 0, WHITE).box(1.6, .3, 1.6, x, 4.5, 0, RED).box(1.35, .5, 1.35, x, 4.8, 0, WHITE).box(1.0, .3, 1.0, x, 5.3, 0, WHITE).box(.7, .2, .7, x, 5.6, 0, RED).box(.12, .45, .12, x, 5.8, 0, 0x55585a).box(.34, .32, .34, x, 6.25, 0, 0xf2efe0);
        kit.box(.7, 3.2, .06, x, .95, .63, 0xe2dfd5);
        W.addOBB(...F.at(x, 0), .8, .8, F.yaw, y, 6);
      }
      kit.box(8.8, .95, .4, 0, 4, 0, WHITE); for (const [ry, d] of [[0, .215], [Math.PI, -.215]]) kit.face(S.regions.court, 7.4, .9, 0, 4.02, d, { ry });
      for (let x = -4.25; x <= 4.26; x += .17) kit.box(.045, 3.1, .045, x, .12, 0, 0xe9e9e5);
      for (const h of [.25, 1.7, 3.1]) kit.box(8.6, .1, .07, 0, h, 0, 0xe9e9e5); for (const x of [-4.3, -2.6, 0, 2.6, 4.3]) kit.box(.13, 3.25, .13, x, .05, 0, RED);
      W.addOBB(...F.at(0, 0), 4.4, .15, F.yaw, y, 3.3);
      W.lampPos?.push([...((p) => [p[0], y + 6.4, p[1]])(F.at(-5, 0)), 1, y], [...((p) => [p[0], y + 6.4, p[1]])(F.at(5, 0)), 1, y]);
    }
    placeParts(scene, { name: 'Patna High Court wall', F, y, range: 650, groups: [[kit.solid, M.solid], [kit.print, M.print]] });
  }
  scene.add(bushMesh(kits, 'Patna High Court hedge'));
}

// The name of the crossing on two posts, on the corner in front of the block.
function crossingBoard(scene, W, M, S, terrain) {
  // the verge of the slip road from Bailey Road, as near the kerb as both posts can stand
  let F = null; for (let d = 4; d < 9 && !F; d += .3) { const Q = frame(-1127 - .81 * d, -255.8 - .59 * d, .81, .59); if ([-1.9, 0, 1.9].every((a) => W.streetCls(...Q.at(a), .7) < 0)) F = Q; }
  if (!F) return null;
  const y = terrain.at(F.x, F.z) - .03, kit = new LandmarkKit();
  for (const s of [-1, 1]) kit.cyl(.06, .06, 0, 3.6, s * 1.7, 0, 0x8d9499, 8);
  kit.box(4.4, .78, .06, 0, 2.8, 0, 0x9aa1a6); for (const [ry, d] of [[0, .04], [Math.PI, -.04]]) kit.face(S.regions.dak, 4.3, .7, 0, 2.84, d, { ry });
  placeParts(scene, { name: 'Dak Bungalow name board', F, y, range: 420, groups: [[kit.solid, M.solid], [kit.print, M.print]], castPrint: true });
  for (const s of [-1, 1]) W.addOBB(...F.at(s * 1.7, 0), .12, .12, F.yaw, y, 3.6);
  return F.at(0).map((v) => +v.toFixed(1));
}

export function citySights(scene, W, terrain) {
  const boards = { kargil: gantryPlan(W, -127.15, 877, 0, 1), bailey: gantryPlan(W, -1235, -1880, .39, .92) };
  const S = sheet({ kargil: boards.kargil?.half * 2, bailey: boards.bailey?.half * 2 }), M = { ...landmarkMaterials(), print: S.material }, stats = {};
  Object.assign(S.material, { emissive: new THREE.Color(0xffffff), emissiveMap: S.map, emissiveIntensity: 0 }); W.nightSet?.push((n) => { S.material.emissiveIntensity = n * .3; });
  const jobs = {
    gpo: () => postOffice(scene, W, M, S, terrain), dak: () => cornerBlock(scene, W, M, S, terrain), board: () => crossingBoard(scene, W, M, S, terrain),
    island: () => taxIsland(scene, W, M, S, terrain), fruit: () => fruitMarket(scene, W, M, S, terrain), court: () => courtGate(scene, W, M, S, terrain),
    kargil: () => gantry(scene, W, M, S, terrain, 'kargil', boards.kargil),
    bailey: () => gantry(scene, W, M, S, terrain, 'bailey', boards.bailey),
  };
  for (const [name, build] of Object.entries(jobs)) try { stats[name] = build() ?? true; } catch (error) { console.warn('[city sights] ' + name, error); }
  console.info('[city-sights]', JSON.stringify(stats));
  return stats;
}
