// The Digha police station: one room, built in metres around the officer's desk. The officer sits at (0, -0.92) facing +Z,
// visitors come in through the door in the +Z wall. Cameras stand inside the room, so nothing tall may be put within
// 3 m of the desk on the visitors' side.
import * as THREE from 'three';
import { StageLight } from '../lights.js';
import { Batch, box, cyl, rod, rbox, place, metreUV, canvasTex, tint, rng, DEVA, LATIN } from './kit.js';
import { surfaces, SCALE, grimeMaterial, grime, kit, paper } from './dressing.js';

const PI = Math.PI, W = 8.76, D = 9.46, H = 3.45;

export function buildThana(own, parent) {
  const B = new Batch(), S = surfaces(own), R = rng(1907);
  const cream = S.plaster(0xe9ddbd, 1.42), dado = S.plaster(0x4f7f7c, 1.25), white = S.plaster(0xf3f0e6, 1.5);
  const wood = own.std({ color: 0x6a4226, roughness: .5 }), darkWood = own.std({ color: 0x3f2717, roughness: .45 });
  const iron = own.std({ color: 0x262b2e, metalness: .6, roughness: .45 }), steel = own.std({ color: 0xc6cacd, metalness: .85, roughness: .27 });
  const almirah = own.std({ color: 0x77837c, metalness: .35, roughness: .48 }), dark = own.std({ color: 0x0f1010, roughness: 1 });
  const plastic = own.std({ color: 0xeae7dd, roughness: .42 }), brass = own.std({ color: 0xb98a3a, metalness: .85, roughness: .3 });
  const glassTop = own.std({ color: 0x8fb0a6, roughness: .06, metalness: 0, transparent: true, opacity: .3, envMapIntensity: 1.5 });
  const curtain = own.std({ color: 0x37698a, roughness: .95, side: THREE.DoubleSide });
  const things = own.std({ vertexColors: true, roughness: .8, side: THREE.DoubleSide });
  const black = own.std({ color: 0x141618, roughness: .38 });
  const dirty = grimeMaterial(own, .34);
  // The yard outside in the glare of the morning: pale sky, a tree, the whitewashed boundary wall, swept earth.
  const day = own.basic({ map: own.tex(canvasTex(1024, 768, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * .6); sky.addColorStop(0, '#cfe2ec'); sky.addColorStop(1, '#f3efe2'); g.fillStyle = sky; g.fillRect(0, 0, w, h);
    const leaves = (cx, cy, rx, ry, n) => { for (let i = 0; i < n; i++) { const a = R() * PI * 2, r = Math.sqrt(R()), x = cx + Math.cos(a) * r * rx, y = cy + Math.sin(a) * r * ry, up = (cy - y) / ry, l = 62 + up * 26 + R() * 34; g.fillStyle = `rgba(${l * .86 | 0},${l * 1.28 | 0},${l * .5 | 0},.85)`; g.save(); g.translate(x, y); g.rotate(R() * 3); g.fillRect(-5, -2, 7 + R() * 7, 3 + R() * 3); g.restore(); } };
    g.fillStyle = '#b7a48c'; g.fillRect(0, h * .30, w * .44, h * .3); g.fillStyle = '#9b8a76'; for (let i = 0; i < 4; i++) g.fillRect(40 + i * 104, h * .36, 46, 62);
    g.strokeStyle = '#6d5a45'; g.lineCap = 'round';
    for (const [x, rx] of [[690, 190], [160, 130]]) { for (const [dx, wd] of [[0, 20], [-50, 10], [56, 11]]) { g.lineWidth = wd; g.beginPath(); g.moveTo(x, h * .7); g.quadraticCurveTo(x + dx * .2, h * .45, x + dx, h * .26); g.stroke(); } leaves(x, h * .21, rx, 138, 5200); }
    g.fillStyle = '#efe6d2'; g.fillRect(0, h * .55, w, h * .15); g.fillStyle = '#a5402f'; g.fillRect(0, h * .655, w, h * .045); g.fillStyle = '#d8ccb4'; g.fillRect(0, h * .545, w, 9);
    const soil = g.createLinearGradient(0, h * .7, 0, h); soil.addColorStop(0, '#c9b08a'); soil.addColorStop(1, '#ab9069'); g.fillStyle = soil; g.fillRect(0, h * .7, w, h * .3);
    for (let i = 0; i < 2600; i++) { const y = h * (.7 + R() * .3); g.fillStyle = `rgba(${R() < .5 ? '120,98,70' : '224,204,168'},.3)`; g.fillRect(R() * w, y, 2 + R() * 6, 1.5); }
    for (let i = 0; i < 60; i++) { g.fillStyle = 'rgba(84,68,48,.16)'; g.beginPath(); g.ellipse(690 + (R() - .5) * 360, h * (.76 + R() * .07), 12 + R() * 40, 5 + R() * 8, 0, 0, 7); g.fill(); }
  })), color: new THREE.Color(1.2, 1.17, 1.1) });
  const M = { wood, door: dado, trim: white, glass: black, dark, iron, curtain, cloth: things, brass, cream: plastic, rope: wood };
  const K = kit(B, M);
  const wall = (mat, w, h, d, x, y, z, k = SCALE.plaster) => B.add(mat, metreUV(box(w, h, d, x, y, z), k));
  const put = (hex, ...gs) => B.add(things, ...gs.map((g) => tint(g, hex)));

  // ---- floor: cast terrazzo in squares with thin dividing strips, worn to a shine along the way to the desk
  const floor = own.std({ color: 0xb9b3a8, roughness: .5, envMapIntensity: .6, map: own.tex(canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#b3aa9b'; g.fillRect(0, 0, w, h);
    const chips = ['#8d8478', '#d9d2c4', '#6f665c', '#c8b79c', '#a0705a', '#efe9dc'];
    for (let i = 0; i < 15000; i++) { g.fillStyle = chips[R() * 6 | 0]; const s = 1 + R() * 4.2; g.save(); g.translate(R() * w, R() * h); g.rotate(R() * 3); g.fillRect(-s / 2, -s / 3, s, s * .66); g.restore(); }
    for (let i = 0; i < 26; i++) { const x = R() * w, y = R() * h, r = 40 + R() * 150, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(64,52,40,${.05 + R() * .1})`); q.addColorStop(1, 'rgba(64,52,40,0)'); g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
    g.fillStyle = '#5d564c'; g.fillRect(0, 0, w, 5); g.fillRect(0, 0, 5, h);
  }, { repeat: true, aniso: 8 })) });
  B.add(floor, metreUV(box(W + .3, .1, D + .3, 0, -.05, 0), 1 / 1.2));
  wall(white, W + .3, .1, D + .3, 0, H + .05, 0);
  for (const z of [-2.5, 2.3]) wall(white, W, .26, .3, 0, H - .13, z);

  // ---- walls. Back: whole. Left: a lock-up. Right: two windows. Front: the double door.
  const DADO = 1.22;
  const run = (w, x, z, ry, from = 0, to = H) => {   // a stretch of wall, its painted foot and the line between the colours
    const f = K.frame(x, 0, z, ry), slab = (mat, y0, y1, depth, out) => { if (y1 > y0) { const g = metreUV(new THREE.BoxGeometry(w, y1 - y0, depth), SCALE.plaster, SCALE.plaster, x * .3 + z * .7, y0 * .5); f.add(mat, g, 0, (y0 + y1) / 2, out - depth / 2); } };
    slab(cream, Math.max(DADO, from), to, .16, 0); slab(dado, from, Math.min(DADO, to), .17, .008);
    if (from < DADO && to > DADO) f.box(darkWood, w, .035, .012, 0, DADO, .01);
    if (!from) f.box(darkWood, w, .11, .016, 0, .055, .014);
  };
  const X = W / 2, Z = D / 2;
  run(W, 0, -Z, 0); B.add(dirty, grime(W, H, 0, H / 2, -Z + .016));
  // right wall with windows at z = -1.6 and 1.5
  const WIN = [-1.75, 1.45], ww = 1.5, sill = 1.0, head = 2.45;
  for (const [a, b] of [[-Z, WIN[0] - ww / 2], [WIN[0] + ww / 2, WIN[1] - ww / 2], [WIN[1] + ww / 2, Z]]) run(b - a, X, (a + b) / 2, -PI / 2);
  for (const z of WIN) {
    run(ww, X, z, -PI / 2, 0, sill); run(ww, X, z, -PI / 2, head, H);
    const f = K.frame(X, (sill + head) / 2, z, -PI / 2), h = head - sill;
    f.add(day, new THREE.PlaneGeometry(ww + .5, h + .4), 0, 0, -.42);
    for (const s of [-1, 1]) { f.box(white, .03, h, .22, s * ww / 2, 0, -.1); f.box(wood, .07, h, .09, s * (ww / 2 - .03), 0, -.03); f.box(wood, ww, .07, .09, 0, s * (h / 2 - .03), -.03); }
    f.box(wood, .05, h, .06, 0, 0, -.03); f.box(white, ww + .2, .05, .3, 0, -h / 2 - .02, .0);
    for (let i = 1; i < 12; i++) f.cyl(iron, .008, .008, h, 6, -ww / 2 + ww * i / 12, 0, -.1);
    for (const y of [-.36, 0, .36]) f.box(iron, ww, .026, .009, 0, y, -.1);
    f.cyl(brass, .013, .013, ww + .36, 8, 0, h / 2 + .1, .09, 0, PI / 2);
    for (const s of [-1, 1]) {
      const wide = .42, g = new THREE.PlaneGeometry(wide, h + .3, 20, 1), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, .03 * Math.sin((p.getX(i) / wide + .5) * 27));
      g.computeVertexNormals(); f.add(curtain, g, s * (ww / 2 - .04), -.05, .09);
    }
  }
  // left wall: the lock-up, z from -3.2 to -0.7
  const cell = [-3.35, -.95], mid = (cell[0] + cell[1]) / 2, span = cell[1] - cell[0], top = 2.5;
  run(cell[0] + Z, -X, (cell[0] - Z) / 2, PI / 2); run(Z - cell[1], -X, (cell[1] + Z) / 2, PI / 2); run(span, -X, mid, PI / 2, top, H);
  B.add(dirty, grime(Z - cell[1], H, -X + .016, H / 2, (cell[1] + Z) / 2, PI / 2));
  {
    const f = K.frame(-X, 0, mid, PI / 2), cellWall = S.plaster(0x9a9482, .8);
    const inner = (w, h, d, x, y, z) => { const g = metreUV(new THREE.BoxGeometry(w, h, d), SCALE.plaster); f.add(cellWall, g, x, y, z); };
    inner(span + .1, top, .1, 0, top / 2, -1.95); inner(.1, top, 1.9, -span / 2 - .05, top / 2, -1); inner(.1, top, 1.9, span / 2 + .05, top / 2, -1); inner(span, .1, 1.9, 0, top + .05, -1); inner(span, .04, 1.9, 0, -.01, -1);
    inner(span - .3, .42, .55, 0, .21, -1.6);   // a masonry bench
    f.add(day, new THREE.PlaneGeometry(.55, .3), .4, 2.1, -1.89); for (let i = -2; i <= 2; i++) f.cyl(iron, .009, .009, .32, 6, .4 + i * .09, 2.1, -1.87);
    for (const s of [-1, 1]) f.box(iron, .07, top, .09, s * (span / 2 - .035), top / 2, -.02);
    f.box(iron, span, .08, .09, 0, top - .04, -.02); f.box(iron, span, .05, .07, 0, .03, -.02);
    for (const y of [.62, 1.3, 1.95]) f.box(iron, span, .045, .016, 0, y, -.02);
    const n = Math.round(span / .115); for (let i = 1; i < n; i++) f.cyl(iron, .0115, .0115, top, 8, -span / 2 + span * i / n, top / 2, -.02);
    for (const s of [-1, 1]) f.box(iron, .055, top - .1, .05, .1 + s * .46, top / 2, .01);   // the gate's stiles
    f.box(iron, .2, .1, .035, -.27, 1.3, .035); f.add(brass, rbox(.065, .07, .03, .008, 2), -.27, 1.18, .05); f.add(steel, new THREE.TorusGeometry(.022, .005, 6, 14, PI), -.27, 1.215, .05);
    f.box(darkWood, 1.0, .22, .03, 0, top + .24, .02); f.add(label('हवालात', 1.0, .22, '#54231b', '#f7ecd0'), new THREE.PlaneGeometry(.96, .185), 0, top + .24, .037);
  }
  // front wall: double door standing open on the bright veranda
  const dw = 1.9, dh = 2.35;
  for (const s of [-1, 1]) run(X - dw / 2, s * (X + dw / 2) / 2, Z, PI); run(dw, 0, Z, PI, dh, H);
  {
    const f = K.frame(0, 0, Z, PI);
    f.add(day, new THREE.PlaneGeometry(5, 3.4), 0, 1.45, -2.6); f.add(floor, metreUV(new THREE.BoxGeometry(4.6, .08, 2.6), 1 / 1.2), 0, -.045, -1.35);
    for (const s of [-1, 1]) {
      f.box(wood, .11, dh + .05, .22, s * (dw / 2 + .03), dh / 2, -.06);
      wall(white, .3, 3, .3, s * 1.75, 1.5, Z + 2.2);
      // each leaf folded back against the wall outside
      f.add(dado, new THREE.BoxGeometry(.05, dh - .04, dw / 2 - .03), s * (dw / 2 - .02), dh / 2, -.6, 0, 0, -s * .09);
      for (const y of [.55, 1.35, 2]) f.box(wood, .02, .4, .6, s * (dw / 2 - .07), y, -.62);
    }
    f.box(wood, dw + .28, .12, .22, 0, dh + .05, -.06); f.box(white, dw, .03, .3, 0, .005, -.05);
  }

  // ---- what hangs on the walls
  function label(text, w, h, bg, ink, small) {
    return own.std({ roughness: .55, map: own.tex(canvasTex(1024, Math.round(1024 * h / w), (g, cw, ch) => {
      g.fillStyle = bg; g.fillRect(0, 0, cw, ch); g.strokeStyle = ink; g.lineWidth = Math.max(3, ch * .018); g.strokeRect(ch * .06, ch * .06, cw - ch * .12, ch * .88);
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${ch * (small ? .42 : .56)}px ${DEVA}`; g.fillText(text, cw / 2, ch * (small ? .37 : .5), cw * .92);
      if (small) { g.font = `bold ${ch * .2}px ${LATIN}`; g.letterSpacing = '6px'; g.fillText(small, cw / 2, ch * .76, cw * .9); }
    })) });
  }
  const hang = (mat, w, h, x, y, z, ry, edge = darkWood) => { const f = K.frame(x, y, z, ry); f.box(edge, w + .06, h + .06, .03, 0, 0, .02); f.add(mat, new THREE.PlaneGeometry(w, h), 0, 0, .037); };
  hang(label('दीघा थाना  •  पटना', 3.5, .72, '#173a5c', '#fff6dc', 'DIGHA POLICE STATION'), 3.5, .72, 0, 2.86, -Z, 0);
  hang(label('CITY POLICE', 1.5, .24, '#8b2b20', '#fff6dc'), 1.5, .24, 0, 2.28, -Z, 0);
  // the ward's map: river, embankment road, lanes
  hang(paper(own, 1024, 720, { bg: '#eee5cb', lines: [['थाना क्षेत्र का मानचित्र', 42, '#3a2b20', .075]], draw: (g, w, h) => {
    g.fillStyle = '#a9c9d4'; g.beginPath(); g.moveTo(40, 110); g.bezierCurveTo(330, 150, 600, 92, w - 40, 190); g.lineTo(w - 40, 290); g.bezierCurveTo(640, 210, 380, 290, 40, 220); g.fill();
    g.strokeStyle = '#b8482e'; g.lineWidth = 9; g.beginPath(); g.moveTo(40, 262); g.bezierCurveTo(380, 330, 640, 250, w - 40, 330); g.stroke();
    g.strokeStyle = '#70604e'; g.lineWidth = 3; for (let i = 0; i < 13; i++) { const x = 70 + i * 74; g.beginPath(); g.moveTo(x, 300); g.quadraticCurveTo(x + R() * 60 - 30, 480, x + R() * 90 - 45, h - 45); g.stroke(); }
    for (let i = 0; i < 7; i++) { const y = 350 + i * 48; g.beginPath(); g.moveTo(45, y + R() * 20); g.bezierCurveTo(300, y + R() * 50 - 25, 700, y + R() * 50 - 25, w - 45, y + R() * 20); g.stroke(); }
    g.fillStyle = '#26506b'; g.font = `bold 30px ${DEVA}`; g.fillText('गंगा', 300, 198); g.fillStyle = '#7d2c1c'; g.fillText('मरीन ड्राइव', 700, 268);
    for (let i = 0; i < 9; i++) { g.fillStyle = ['#c0392b', '#1f5fa8', '#2e7d46'][i % 3]; g.beginPath(); g.arc(120 + R() * 780, 340 + R() * 310, 8, 0, 7); g.fill(); }
  } }), 1.3, .92, -1.72, 1.8, -Z, 0);
  // board of staff duties and crime figures, without names
  hang(paper(own, 720, 900, { bg: '#14342d', draw: (g, w, h) => {
    g.fillStyle = '#f5f0dc'; g.font = `bold 50px ${DEVA}`; g.fillText('ड्यूटी तालिका', w / 2, 76); g.strokeStyle = 'rgba(245,240,220,.8)'; g.lineWidth = 3;
    const rows = ['दिवस गश्ती', 'रात्रि गश्ती', 'यातायात', 'मालखाना', 'वायरलेस', 'महिला डेस्क', 'पहरा', 'अनुसंधान'];
    rows.forEach((row, i) => { const y = 158 + i * 88; g.strokeRect(40, y - 52, w - 80, 88); g.textAlign = 'left'; g.font = `34px ${DEVA}`; g.fillText(row, 62, y + 4); g.textAlign = 'center'; g.fillText('०' + '१२३४५६७८९'[(i * 5) % 9], w * .68, y + 4); g.fillText('०' + '१२३४५६७८९'[(i * 7 + 2) % 9], w * .87, y + 4); });
    for (const x of [.58, .78]) { g.beginPath(); g.moveTo(w * x, 106); g.lineTo(w * x, 810); g.stroke(); }
  } }), .78, .98, 1.72, 1.8, -Z, 0);
  const clockX = 2.75; B.add(own.std({ roughness: .3, map: own.tex(canvasTex(256, 256, (g) => {
    g.fillStyle = '#f8f5ea'; g.fillRect(0, 0, 256, 256); g.translate(128, 128); g.fillStyle = '#1b1b1b'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold 26px ${LATIN}`;
    for (let i = 1; i <= 12; i++) g.fillText(i, Math.sin(i * PI / 6) * 94, -Math.cos(i * PI / 6) * 94);
    const hand = (a, l, wd, c) => { g.save(); g.rotate(a); g.fillStyle = c; g.fillRect(-wd / 2, -l, wd, l + 12); g.restore(); };
    hand((9.75 / 12) * 2 * PI, 54, 8, '#1b1b1b'); hand(.75 * 2 * PI, 80, 5, '#1b1b1b'); hand(.3, 84, 2, '#b3261e');
  })) }), place(new THREE.CircleGeometry(.15, 32), clockX, 2.72, -Z + .045));
  B.add(black, place(new THREE.TorusGeometry(.157, .018, 8, 36), clockX, 2.72, -Z + .035), cyl(.155, .155, .03, 32, clockX, 2.72, -Z + .02, PI / 2));
  // notice board by the door, crowded with papers pinned at every angle; calendar; emergency numbers
  {
    const f = K.frame(2.55, 1.72, Z, PI); f.box(wood, 1.5, 1.05, .03, 0, 0, .02); f.box(own.std({ color: 0x2f5b45, roughness: 1 }), 1.42, .97, .01, 0, 0, .037);
    const sheets = [
      paper(own, 256, 340, { lines: [['सूचना', 50, '#8b1e17', .17]], rule: 17 }), paper(own, 256, 340, { bg: '#fbf6ea', lines: [['आदेश', 46, '#1f2f5a', .17]], rule: 14 }),
      paper(own, 256, 340, { bg: '#f6d977', lines: [['हेलमेट पहनें', 40, '#7a1b12', .2], ['सुरक्षित रहें', 38, '#1f2f5a', .84]], draw: (g) => { g.fillStyle = '#1f2f5a'; g.beginPath(); g.arc(128, 190, 62, PI, 0); g.lineTo(196, 206); g.lineTo(60, 206); g.fill(); } }),
    ];
    for (const [i, x, y, a] of [[0, -.5, .2, .04], [1, -.2, .17, -.05], [2, .17, .2, .02], [1, .5, .15, .07], [0, -.35, -.24, -.06], [1, .02, -.26, .05], [0, .38, -.25, -.03]]) { f.add(sheets[i], new THREE.PlaneGeometry(.25, .33), x, y, .048 + (x + 1) * .002, 0, a); const [PX, PY, PZ] = f.at(x, y + .145, .056); put(0xc62828, new THREE.SphereGeometry(.009, 8, 6).translate(PX, PY, PZ)); }
  }
  hang(paper(own, 512, 720, { bg: '#fdfbf4', lines: [['जनवरी', 74, '#b3261e', .44]], draw: (g, w) => {
    const s = g.createLinearGradient(0, 0, 0, 240); s.addColorStop(0, '#f2a65a'); s.addColorStop(1, '#7fa7b8'); g.fillStyle = s; g.fillRect(20, 20, w - 40, 230); g.fillStyle = '#53402f'; for (let i = 0; i < 7; i++) g.fillRect(40 + i * 64, 150 - (i % 3) * 26, 42, 100 + (i % 3) * 26);
    g.fillStyle = '#222'; g.font = `bold 30px ${LATIN}`; for (let i = 0; i < 31; i++) { g.fillStyle = (i + 5) % 7 === 2 ? '#b3261e' : '#222'; g.fillText(i + 1, 62 + ((i + 5) % 7) * 65, 392 + ((i + 5) / 7 | 0) * 54); }
  } }), .42, .59, -2.1, 1.75, Z, PI, plastic);
  hang(label('आपातकाल  112', .9, .34, '#a3261c', '#fff4d6', 'EMERGENCY'), .9, .34, -3.35, 1.95, Z, PI);
  // switchboard, conduits and a bundle of wires
  { const f = K.frame(-1.45, 1.38, Z, PI); f.add(darkWood, rbox(.3, .22, .05, .01, 2), 0, 0, .03); for (let i = 0; i < 4; i++) f.add(plastic, rbox(.034, .055, .02, .005, 2), -.1 + i * .05, .03, .06); f.cyl(plastic, .026, .026, .015, 14, .1, -.04, .06, PI / 2); f.cyl(plastic, .012, .012, H - 1.5, 8, 0, (H - 1.5) / 2 + .1, .018); }
  B.add(plastic, rod([-X + .03, H - .32, -Z + .03], [X - .03, H - .32, -Z + .03], .011), rod([X - .025, H - .32, -Z + .03], [X - .025, H - .32, Z - .03], .011));

  // ---- furniture. Steel almirahs, files tied up in red cloth on top of them
  const bundle = (x, y, z, n, ry = 0) => {
    for (let i = 0; i < n; i++) {
      const h = .055 + R() * .05, a = ry + (R() - .5) * .22, w = .31 + R() * .05;
      put([0xb59a66, 0xa88350, 0xc7b384, 0x8f3326][R() * 4 | 0], box(w, h, .25, x + (R() - .5) * .03, y + h / 2, z, a));
      put(0xe9dfc6, box(w - .02, h * .7, .256, x, y + h / 2, z, a));
      put(0x9c2b22, box(.018, h + .006, .262, x + .05, y + h / 2, z, a)); y += h + .002;
    }
  };
  for (const [x, s] of [[-3.72, -1], [3.72, 1], [-2.72, -1]]) {
    const f = K.frame(x, 0, -Z + .03, 0);
    f.box(almirah, .96, 1.98, .5, 0, 1.03, .25); f.box(iron, .92, .05, .46, 0, .02, .25);
    for (const q of [-1, 1]) { f.add(almirah, rbox(.455, 1.86, .03, .01, 2), q * .235, 1.03, .51); f.box(iron, .006, 1.86, .004, 0, 1.03, .527); for (let i = 0; i < 4; i++) f.box(iron, .22, .008, .004, q * .235, 1.72 + i * .035, .527); }
    f.cyl(steel, .013, .013, .15, 8, .05, 1.05, .55); f.cyl(steel, .017, .017, .02, 12, .05, 1.19, .535, PI / 2);
    f.add(paper(own, 128, 64, { bg: '#f1e7c9', lines: [[s > 0 ? 'अभिलेख' : 'मालखाना', 30, '#5a1a14', .64]] }), new THREE.PlaneGeometry(.2, .1), -.24, 1.5, .529);
    for (const q of [-.28, .1, .33]) bundle(x + q * .9, 2.02, -Z + .3, 2 + (R() * 3 | 0));
  }
  // an open rack of registers under the duty board
  { const f = K.frame(1.72, 0, -Z + .02, 0); for (const q of [-.62, .62]) f.box(iron, .035, 1.16, .34, q, .58, .19);
    for (let r = 0; r < 3; r++) { f.box(wood, 1.24, .025, .36, 0, .1 + r * .44, .19); let x = -.57; while (r < 2 && x < .52) { const w = .03 + R() * .045, h = .27 + R() * .1, lean = R() < .12 ? .16 : 0, [A, Y, C] = f.at(x + w / 2, .115 + r * .44 + h / 2, .2); put([0x7d2a22, 0x2c4f6e, 0x3e5f3d, 0xb69355, 0x4b3528][R() * 5 | 0], box(w * .94, h, .25, A, Y, C, 0, 0, lean)); x += w + lean * .2; } }
    bundle(1.3, 1, -Z + .2, 3); bundle(1.75, 1, -Z + .2, 2, .1); }
  // benches and chairs along the walls
  const bench = (x, z, ry, long) => { const f = K.frame(x, 0, z, ry); for (const q of [-.13, 0, .13]) f.add(wood, rbox(long, .035, .115, .01, 2), 0, .45, q); for (const q of [-1, 1]) { f.box(darkWood, .07, .43, .36, q * (long / 2 - .18), .215, 0); } f.box(darkWood, long - .4, .05, .04, 0, .18, 0); for (const y of [.68, .84]) f.add(wood, rbox(long, .09, .025, .01, 2), 0, y, -.2, -.1); for (const q of [-1, 1]) f.box(darkWood, .05, .5, .03, q * (long / 2 - .18), .66, -.215, -.1); };
  bench(-X + .32, 1.55, PI / 2, 2.1);
  for (const [z, a] of [[.35, -1.5], [1.05, -1.62], [1.75, -1.54]]) K.plasticChair(plastic, X - .42, 0, z, a);
  // steel water cooler with its tumbler on a chain, waste bin, a lathi stand
  { const f = K.frame(-X + .32, 0, 3.55, PI / 2); f.add(steel, rbox(.46, .88, .42, .015, 2), 0, .58, 0); f.box(iron, .42, .14, .38, 0, .07, 0); f.add(steel, rbox(.48, .05, .44, .012, 2), 0, 1.04, 0); for (const q of [-.1, .1]) { f.cyl(brass, .012, .012, .07, 8, q, .8, .24, PI / 2); f.cyl(brass, .009, .009, .05, 8, q, .775, .27); } f.box(steel, .34, .02, .12, 0, .6, .26); f.cyl(steel, .035, .028, .09, 16, .16, 1.11, .05); }
  B.add(iron, cyl(.15, .12, .32, 18, 3.9, .16, -2.9, 0, 0, 0, true)); put(0xefe8d4, ...[0, 1, 2].map((i) => new THREE.IcosahedronGeometry(.055, 0).translate(3.86 + i * .05, .27 + (i % 2) * .03, -2.92 + i * .03)));
  for (let i = 0; i < 4; i++) B.add(wood, rod([-2.02 + i * .07, .02, -Z + .3], [-2.03 + i * .066, 1.45, -Z + .07], .014, 7));

  // ---- the desk
  B.add(wood, rbox(2.5, .05, 1.12, .012, 3).translate(0, .79, 0)); B.add(darkWood, box(2.36, .07, 1, 0, .735, 0));
  B.add(glassTop, box(2.2, .008, .94, 0, .819, 0));
  B.add(wood, box(2.34, .6, .03, 0, .4, .44)); for (const x of [-.78, 0, .78]) B.add(wood, rbox(.66, .44, .02, .008, 2).translate(x, .41, .462));
  for (const s of [-1, 1]) {
    B.add(wood, box(.5, .68, .9, s * .96, .36, 0));
    for (let i = 0; i < 3; i++) { B.add(darkWood, box(.44, .19, .02, s * .96, .15 + i * .215, -.455)); B.add(brass, box(.1, .016, .025, s * .96, .15 + i * .215, -.475)); }
  }
  // the officer's high-backed chair, towel over its back; its seat is at .56
  const rexine = own.std({ color: 0x3a1d14, roughness: .42 });
  B.add(rexine, rbox(.56, .1, .54, .035, 4).translate(0, .445, -.95), place(rbox(.54, .72, .085, .035, 4), 0, .9, -1.26, -.09));
  B.add(iron, cyl(.035, .035, .3, 12, 0, .25, -.95)); for (let k = 0; k < 5; k++) { const a = k * PI * .4; B.add(iron, rod([0, .1, -.95], [Math.sin(a) * .29, .06, -.95 + Math.cos(a) * .29], .019), new THREE.SphereGeometry(.028, 10, 8).translate(Math.sin(a) * .29, .03, -.95 + Math.cos(a) * .29)); }
  for (const s of [-1, 1]) { B.add(iron, rod([s * .3, .44, -1.1], [s * .31, .66, -1.1], .014), rod([s * .3, .44, -.82], [s * .31, .66, -.82], .014)); B.add(rexine, rbox(.055, .035, .36, .014, 2).translate(s * .31, .675, -.95)); }
  put(0xf2eee2, place(rbox(.46, .34, .115, .03, 3), 0, 1.13, -1.28, -.09)); put(0x3b6ea5, place(box(.462, .018, .118, 0, 0, 0), 0, 1.0, -1.268, -.09), place(box(.462, .008, .118, 0, 0, 0), 0, 1.03, -1.27, -.09));
  // on it: blotter and open register, files, pen stand, stamp pad, bell, paperweight, tea, the landline, a name plate
  put(0x24402f, box(.62, .008, .44, 0, .828, -.16));
  const page = paper(own, 512, 360, { bg: '#f4eeda', draw: (g, w, h) => { g.strokeStyle = 'rgba(70,90,150,.5)'; g.lineWidth = 1.5; for (let y = 44; y < h; y += 19) { g.beginPath(); g.moveTo(14, y); g.lineTo(w - 14, y); g.stroke(); } g.strokeStyle = '#b5443a'; for (const x of [70, w / 2 + 56]) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x, h - 10); g.stroke(); } g.fillStyle = '#26336e'; for (let y = 50; y < 210; y += 19) for (let x = 78; x < 236;) { const q = 6 + R() * 20; g.fillRect(x, y + R() * 2, q, 3.4); x += q + 6; } g.fillStyle = 'rgba(60,40,20,.28)'; g.fillRect(w / 2 - 6, 0, 12, h); } });
  put(0x7a2a20, box(.5, .012, .34, .02, .838, -.17, .04)); B.add(page, place(new THREE.BoxGeometry(.47, .016, .32), .02, .85, -.17, 0, .04 + PI));
  put(0x1c2f7a, rod([.16, .862, -.1], [.27, .864, -.2], .0045));
  for (let i = 0, y = .823; i < 6; i++) { const h = .024 + R() * .022, a = (R() - .5) * .2; put([0xc2a46d, 0x9e3a2a, 0xb89159, 0x52708a][i % 4], box(.35, h, .25, .88, y + h / 2, -.16, a)); put(0xeee5cf, box(.33, h * .6, .254, .885, y + h / 2, -.16, a)); y += h; }
  for (let i = 0, y = .823; i < 3; i++) { const h = .03 + R() * .02; put([0xb89159, 0x4b6b4c, 0xc2a46d][i], box(.34, h, .25, -.95, y + h / 2, -.2, .12 - i * .1)); y += h; }
  B.add(black, cyl(.04, .038, .1, 18, -.5, .873, .1, 0, 0, 0, true)); for (let i = 0; i < 5; i++) put([0x1f3f9a, 0xb3261e, 0x151515, 0x1f3f9a, 0xe0b23c][i], rod([-.5 + (i - 2) * .008, .83, .1], [-.5 + (i - 2) * .022, .985 + (i % 3) * .012, .1 + (i % 2 ? .025 : -.025)], .0042));
  put(0x1e3e7e, rbox(.12, .022, .085, .006, 2).translate(.52, .834, .14)); for (let i = 0; i < 3; i++) { B.add(wood, cyl(.012, .017, .065, 12, .66 + i * .05, .872, .2)); put(0x7b1d17, box(.036, .014, .024, .66 + i * .05, .83, .2)); }
  B.add(steel, new THREE.SphereGeometry(.04, 20, 10, 0, PI * 2, 0, PI / 2).translate(-.28, .833, .22)); B.add(black, cyl(.044, .046, .012, 20, -.28, .828, .22)); B.add(brass, cyl(.006, .006, .014, 8, -.28, .878, .22));
  B.add(own.std({ color: 0x9fd0c5, roughness: .04, transparent: true, opacity: .75, envMapIntensity: 1.6 }), new THREE.SphereGeometry(.036, 20, 14).scale(1, .72, 1).translate(.27, .848, .17));
  put(0xa75320, cyl(.029, .024, .06, 18, .37, .856, .33)); B.add(own.std({ color: 0xe5eef0, roughness: .05, transparent: true, opacity: .38, envMapIntensity: 1.4 }), cyl(.034, .027, .088, 20, .37, .868, .33, 0, 0, 0, true)); put(0xdcd8cc, cyl(.062, .05, .01, 22, .37, .826, .33));
  { const f = K.frame(-.78, .823, -.08, .35); f.add(black, rbox(.19, .055, .2, .02, 3), 0, .03, 0, -.14); for (let i = 0; i < 12; i++) f.box(plastic, .018, .006, .014, -.026 + (i % 3) * .026, .062 + (i / 3 | 0) * .003, .05 - (i / 3 | 0) * .022, -.14); f.add(black, rbox(.055, .032, .22, .014, 3), -.065, .078, 0, -.14); let q = null; for (let i = 0; i <= 40; i++) { const u = i / 40, p = [-.11 - .04 * Math.sin(u * PI), .02 + .008 * Math.cos(i * 1.57), -.09 + u * .2]; if (q) f.rod(black, q, p, .0035, 4); q = p; } }
  B.add(darkWood, place(rbox(.42, .12, .055, .012, 2), -.57, .885, .4, -.16)); B.add(label('थाना प्रभारी', .39, .1, '#171310', '#f3cf73'), place(new THREE.PlaneGeometry(.39, .095), -.57, .886, .43, -.16));

  // ---- lights: two tubes, two turning fans, the day coming in
  const tubeMat = own.basic({ color: new THREE.Color(1.7, 1.75, 1.7) });
  for (const [x, z, ry] of [[0, -1.9, 0], [0, 1.3, 0]]) {
    const f = K.frame(x, H, z, ry); f.box(plastic, 1.3, .05, .06, 0, -.04, 0); f.cyl(tubeMat, .014, .014, 1.2, 10, 0, -.085, 0, 0, PI / 2); for (const s of [-1, 1]) f.box(plastic, .03, .06, .04, s * .61, -.075, 0);
  }
  B.build(parent, own, { name: 'thana' });
  const fans = [K.fan(parent, own, 0, H, -.35, .5), K.fan(parent, own, 0, H, 3.3, .5)];
  B.build(parent, own, { name: 'thana fans' });
  const light = (color, power, reach, x, y, z) => { const l = new StageLight(color, power, reach); l.position.set(x, y, z); parent.add(l); };
  light(0xf4f6ea, 22, 9, .5, 3.05, -1.6); light(0xf4f6ea, 20, 9, .4, 3.05, 1.5); light(0xffe9c8, 9, 7, 3.3, 1.9, .2); light(0xffeed2, 10, 7, 0, 1.7, 4.2);
  // his mobile lies on the blotter until he takes a call
  const deskPhone = new THREE.Mesh(own.geo(rbox(.074, .145, .009, .004, 3)), black);
  deskPhone.rotation.set(-PI / 2, 0, .25); deskPhone.position.set(.36, .838, -.3); parent.add(deskPhone);
  return { deskPhone, tick(dt) { fans[0].rotation.y += dt * 11; fans[1].rotation.y += dt * 9.4; } };
}
