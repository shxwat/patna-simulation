// The clothes store beside Shah Arcade, opposite Gate No. 93.
//
// verified (one photograph of its front, on the store's own page): three storeys; dark grey cladding in bands that stand out over ribbon
//   windows; both upper windows full of clothes on two rows of hangers, with posters between; a tall bright green mesh
//   panel over the whole height at the right end with a square sign on it; wide dark steps with a rail up to a glass door
//   between bright green boards; a wide steel shutter below the window on the left, dummies in the window on the right.
// approx: which plot it is (the lead's map pin is some 20 m off; the free side is on the right in the photograph, and that
//   fits this plot east of the lane), every size, which is read off the photograph, and what the photograph does not show.
// The real shop's name and mark are left out: the letters only say what is sold.
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { LandmarkKit, frame, holdFrontage, placeLandmark, placeParts, printSheet, takeGround } from './kurji-kit.js';

// `narrow`: the model is 19.5 m wide, the plot between the drive and the lane takes a little less
export const STORE = { narrow: .92, x: 2800.24, z: -4411.35, ox: .9738, oz: .2274, hw: 9.75 };   // middle of the front, the way it looks
const HW = STORE.hw, D = 36.4, FLOOR = 1.53, TOP = 13.35, STEPS = 9, RISE = FLOOR / STEPS, RUN = .29, FOOT = 2.2;
const BANDS = [[4.2, 1.2], [8.1, 1.1], [11.9, 1.45]], RIBBONS = [[5.4, 2.7], [9.2, 2.7]], WIN0 = -9.1, WIN1 = 7.05;
const DARK = 0x4a4d53, DEEP = 0x34373b, SEAM = 0x2e3135, STEP = 0x3b3d42, GREEN = 0x79bf2e, ALU = 0xb8bcbd, SIDE = 0xa9a79f, BASE = 0x8f9ba4;
const CLOTH = ['#e9e4da', '#c9d6df', '#3b4a63', '#b7323c', '#d9a23a', '#2f7f76', '#7b3f78', '#d88fa0', '#5f7f4f', '#28282c', '#c96a3d', '#8fb7c9', '#efe9d2', '#8c7a63', '#e2c7d1', '#5a6f9c'];

// one piece on its hanger; (x, y) is the hook, w the width over the sleeves
function garment(g, R, x, y, w, h, kind) {
  const c = CLOTH[Math.floor(R() * CLOTH.length)], half = w / 2, long = kind === 'dress', sleeve = R() < .7;
  g.strokeStyle = '#6b6f70'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 5); g.moveTo(x - half * .6, y + 11); g.lineTo(x, y + 5); g.lineTo(x + half * .6, y + 11); g.stroke();
  const t = y + 7, b = y + h;
  g.save(); g.beginPath();
  g.moveTo(x - half * .22, t);
  if (sleeve) { g.lineTo(x - half * .72, t + 5); g.lineTo(x - half, t + h * (long ? .3 : .5)); g.lineTo(x - half * .72, t + h * (long ? .33 : .55)); g.lineTo(x - half * .56, t + h * .22); } else g.lineTo(x - half * .55, t + 6);
  if (long) { g.lineTo(x - half * .46, t + h * .4); g.lineTo(x - half * .85, b); g.quadraticCurveTo(x, b + 4, x + half * .85, b); g.lineTo(x + half * .46, t + h * .4); } else { g.lineTo(x - half * .58, b); g.quadraticCurveTo(x, b + 3, x + half * .58, b); }
  if (sleeve) { g.lineTo(x + half * .56, t + h * .22); g.lineTo(x + half * .72, t + h * (long ? .33 : .55)); g.lineTo(x + half, t + h * (long ? .3 : .5)); g.lineTo(x + half * .72, t + 5); } else g.lineTo(x + half * .55, t + 6);
  g.lineTo(x + half * .22, t); g.quadraticCurveTo(x, t + h * .13, x - half * .22, t); g.closePath();
  g.fillStyle = c; g.fill(); g.clip();
  const mark = CLOTH[Math.floor(R() * CLOTH.length)], p = R(); g.fillStyle = mark; g.strokeStyle = mark; g.globalAlpha = .65;
  if (p < .3) for (let i = 0; i < 46; i++) { g.beginPath(); g.arc(x + (R() - .5) * w, t + R() * h, .8 + R() * 1.7, 0, 7); g.fill(); }
  else if (p < .42) for (let i = -half; i < half; i += 4.5) g.fillRect(x + i, t, 1.6, h);
  else if (p < .54) { g.lineWidth = .9; for (let i = -half; i < half; i += 6) { g.strokeRect(x + i, t - 2, 6, h + 6); } for (let i = 0; i < h; i += 6) g.fillRect(x - half, t + i, w, .9); }
  else if (p < .64) g.fillRect(x - half * .34, t + h * .24, half * .68, h * .2);
  g.globalAlpha = 1;
  // folds, and the light from above
  for (let i = 0; i < 4; i++) { const u = x + (i - 1.5) * w * .19 + (R() - .5) * 4, f = g.createLinearGradient(u - 3, 0, u + 4, 0); f.addColorStop(0, 'rgba(0,0,0,0)'); f.addColorStop(.5, 'rgba(0,0,0,.2)'); f.addColorStop(1, 'rgba(255,255,255,.1)'); g.fillStyle = f; g.fillRect(u - 3, t, 7, h); }
  const f = g.createLinearGradient(0, t, 0, b); f.addColorStop(0, 'rgba(255,250,236,.16)'); f.addColorStop(1, 'rgba(0,0,0,.26)'); g.fillStyle = f; g.fillRect(x - half, t, w, h + 6);
  if (!long && R() < .5) { g.fillStyle = 'rgba(20,20,24,.35)'; g.fillRect(x - .7, t + 3, 1.4, h); }
  g.restore();
}

// a poster: someone in the season's clothes before a plain wall, no words and no mark
function poster(g, R, x, y, w, h) {
  const tone = [['#e3c06e', '#a65e2f'], ['#dfe6ea', '#8ea2b4'], ['#e7b79c', '#a4513f']][Math.floor(R() * 3)], f = g.createLinearGradient(x, y, x + w * .4, y + h); f.addColorStop(0, tone[0]); f.addColorStop(1, tone[1]);
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = f; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(70,50,36,.3)'; g.fillRect(x, y + h * .86, w, h * .14);
  const n = w > h * .7 ? 2 : 1, skin = ['#9a6844', '#b37f58', '#7c5236'];
  for (let i = 0; i < n; i++) {
    const s = h * .92, u = x + w * (n > 1 ? .3 + i * .38 : .5), v = y + h * .97, c = CLOTH[Math.floor(R() * CLOTH.length)], sk = skin[Math.floor(R() * 3)], lean = (R() - .5) * .1;
    const glow = g.createRadialGradient(u, v - s * .55, s * .05, u, v - s * .5, s * .6); glow.addColorStop(0, 'rgba(255,248,230,.4)'); glow.addColorStop(1, 'rgba(255,248,230,0)'); g.fillStyle = glow; g.fillRect(x, y, w, h);
    g.save(); g.translate(u, v); g.rotate(lean); g.shadowColor = 'rgba(40,26,18,.45)'; g.shadowBlur = 9; g.shadowOffsetX = 5;
    g.strokeStyle = sk; g.lineCap = 'round'; g.lineWidth = s * .03; g.beginPath(); g.moveTo(-s * .035, 0); g.lineTo(-s * .035, -s * .4); g.moveTo(s * .045, 0); g.lineTo(s * .03, -s * .4); g.stroke();
    g.beginPath(); g.moveTo(-s * .09, -s * .77); g.quadraticCurveTo(-s * .16, -s * .6, -s * .1, -s * .44); g.moveTo(s * .09, -s * .77); g.quadraticCurveTo(s * .2, -s * .66, s * .07, -s * .55); g.stroke();
    g.fillStyle = c; g.beginPath(); g.moveTo(-s * .05, -s * .82); g.lineTo(-s * .1, -s * .78); g.lineTo(-s * .06, -s * .56); g.lineTo(-s * .13, -s * .2); g.quadraticCurveTo(0, -s * .17, s * .13, -s * .2); g.lineTo(s * .06, -s * .56); g.lineTo(s * .1, -s * .78); g.lineTo(s * .05, -s * .82); g.closePath(); g.fill();
    g.shadowColor = 'transparent'; for (let q = -3; q <= 3; q++) { const m = q * s * .03; g.strokeStyle = q & 1 ? 'rgba(0,0,0,.2)' : 'rgba(255,255,255,.16)'; g.lineWidth = s * .012; g.beginPath(); g.moveTo(m * .5, -s * .56); g.lineTo(m * 1.25, -s * .2); g.stroke(); }
    // the hair falls behind the neck
    g.fillStyle = sk; g.fillRect(-s * .018, -s * .87, s * .036, s * .07); g.fillStyle = '#231a17'; g.beginPath(); g.ellipse(0, -s * .915, s * .046, s * .052, 0, 0, 7); g.fill(); for (const e of [-1, 1]) { g.beginPath(); g.ellipse(e * s * .036, -s * .875, s * .013, s * (i ? .03 : .065), e * .12, 0, 7); g.fill(); }
    g.fillStyle = sk; g.beginPath(); g.ellipse(0, -s * .9, s * .032, s * .044, 0, 0, 7); g.fill();
    g.restore();
  }
  g.restore();
}

function sheet() {
  const deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif';
  return printSheet(2048, 1024, (g, cell) => {
    const R = rng(9393), text = (s, x, y, px, color, max, weight = 800) => { g.font = `${weight} ${px}px ${deva}`; g.fillStyle = color; g.fillText(s, x, y, max); };
    // the sales floor behind the clothes: ceiling lights, dark racks, a pale floor
    const room = (w, h, warm = '#6b675f') => {
      const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#8d897f'); f.addColorStop(.16, '#57544d'); f.addColorStop(.75, '#33322f'); f.addColorStop(1, warm); g.fillStyle = f; g.fillRect(0, 0, w, h);
      for (let i = 0; i < w / 50; i++) { g.fillStyle = `rgba(255,248,226,${.5 + R() * .5})`; g.fillRect(R() * w, 4 + R() * h * .13, 14 + R() * 30, 2.4); }
      for (let i = 0; i < w / 16; i++) { g.globalAlpha = .4; g.fillStyle = CLOTH[Math.floor(R() * CLOTH.length)]; g.fillRect(R() * w, h * (.3 + R() * .4), 6 + R() * 16, h * (.1 + R() * .16)); g.globalAlpha = 1; }
    };
    const ribbon = (name, y) => cell(name, 0, y, 2048, 334, (w, h) => {
      room(w, h);
      const bays = 12, b = w / bays, posters = name === 'f1' ? [2, 9] : [2, 6, 10];
      for (let i = 0; i < bays; i++) {
        if (posters.includes(i)) { poster(g, R, i * b + 4, 6, b * (name === 'f1' && i === 2 ? 1.62 : 1.05), h - 12); continue; }
        if (name === 'f1' && i === 3) continue;
        g.strokeStyle = '#c9c8c0'; g.lineWidth = 2.5; g.strokeRect(i * b + 5, 16, b - 10, h - 30); g.beginPath(); g.moveTo(i * b + 5, h * .52); g.lineTo(i * b + b - 5, h * .52); g.stroke();
        const dresses = R() < .3, n = dresses ? 3 : 4;
        for (const row of [0, 1]) for (let k = 0; k < n; k++) garment(g, R, i * b + (k + .5) * b / n, 20 + row * h * .5, b / n * 1.16, h * (dresses ? .43 : .32 + R() * .07), dresses ? 'dress' : 'shirt');
      }
    });
    ribbon('f1', 0); ribbon('f2', 338);
    // through the door: till, racks, stairs, white columns
    cell('door', 0, 676, 620, 344, (w, h) => {
      room(w, h, '#b9b3a4'); g.fillStyle = '#c9c4b7'; g.fillRect(0, h * .8, w, h * .2);
      for (let i = 0; i < 5; i++) { g.fillStyle = '#d9d6cc'; g.fillRect(30 + i * 128, h * .22, 14, h * .6); }
      for (let i = 0; i < 13; i++) garment(g, R, 34 + i * 45, h * .42, 40, h * .28, i % 3 ? 'shirt' : 'dress');
      g.fillStyle = '#e8e5db'; g.fillRect(w * .36, h * .66, w * .3, h * .2); g.fillStyle = '#79bf2e'; g.fillRect(w * .36, h * .66, w * .3, 8); g.fillStyle = '#2b2d30'; g.fillRect(w * .46, h * .57, 34, 26); g.fillRect(w * .57, h * .57, 34, 26);
      for (let i = 0; i < 6; i++) { g.fillStyle = '#fffaf0'; g.fillRect(20 + i * 104, 18 + (i % 2) * 20, 74, 5); }
    });
    cell('side', 624, 676, 330, 344, (w, h) => { room(w, h); for (let i = 0; i < 6; i++) garment(g, R, 30 + i * 54, h * .2, 54, h * .34, i % 2 ? 'shirt' : 'dress'); });
    // bolts of cloth stood on end, as large as a man, seen through a lightly printed pane
    cell('poster', 958, 676, 250, 344, (w, h) => {
      g.fillStyle = '#3c3f47'; g.fillRect(0, 0, w, h);
      for (let i = 0, x = -14; x < w; i++) {
        const b = 34 + R() * 26, c = CLOTH[(i * 5 + 3) % CLOTH.length], top = 14 + R() * 60; g.fillStyle = c; g.beginPath(); g.ellipse(x + b / 2, top + 7, b / 2, 8, 0, Math.PI, 0); g.rect(x, top + 6, b, h); g.fill();
        for (let k = 0; k < 24; k++) { g.globalAlpha = .3; g.fillStyle = CLOTH[(i * 7 + 1) % CLOTH.length]; g.beginPath(); g.arc(x + (k % 4 + .5) * b / 4, top + 26 + Math.floor(k / 4) * 52 + (k % 2) * 22, 3.2, 0, 7); g.fill(); g.globalAlpha = 1; }
        const f = g.createLinearGradient(x, 0, x + b, 0); f.addColorStop(0, 'rgba(8,8,14,.62)'); f.addColorStop(.35, 'rgba(255,255,255,.2)'); f.addColorStop(.6, 'rgba(0,0,0,.1)'); f.addColorStop(1, 'rgba(8,8,14,.7)'); g.fillStyle = f; g.fillRect(x, top - 2, b, h); x += b - 3;
      }
      const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, 'rgba(190,206,220,.3)'); f.addColorStop(.5, 'rgba(190,206,220,.04)'); f.addColorStop(1, 'rgba(20,24,34,.4)'); g.fillStyle = f; g.fillRect(0, 0, w, h);
    });
    cell('floors', 1212, 676, 120, 300, (w, h) => { g.fillStyle = '#26292c'; g.fillRect(0, 0, w, h); [['2', 'KIDS'], ['1', 'LADIES'], ['G', 'GENTS']].forEach(([a, b], i) => { g.fillStyle = i & 1 ? '#e9ece6' : '#79bf2e'; g.fillRect(6, 8 + i * 98, w - 12, 88); text(a, w / 2, 42 + i * 98, 54, '#1c2114', 80); text(b, w / 2, 80 + i * 98, 22, '#1c2114', 100, 700); }); });
    // letters that stand free on the front
    const letters = (name, s, y, h, px) => cell(name, 1336, y, 710, h, (w) => { g.clearRect(0, 0, w, h); g.transform(1, 0, -.14, 1, h * .07, 0); g.lineJoin = 'round'; g.font = `800 ${px}px ${deva}`; g.strokeStyle = '#4f8f17'; g.lineWidth = 7; g.strokeText(s, w / 2, h / 2 + 5, w - 60); text(s, w / 2, h / 2 + 2, px, '#93e035', w - 60); });
    letters('hindi', 'कपड़ों की दुकान', 676, 130, 100); letters('english', 'CLOTHES STORE', 810, 100, 88);
    // expanded metal, one square metre or so, with the frame behind it showing through
    cell('mesh', 1336, 914, 106, 106, (w, h) => { g.fillStyle = '#5b9626'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a5dd55'; g.lineWidth = 2.1; for (let i = -h; i < w; i += 10.6) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.moveTo(i + h, 0); g.lineTo(i, h); g.stroke(); } });
    cell('sign', 1446, 914, 106, 106, (w, h) => {   // a clothes hanger
      g.fillStyle = '#4fae22'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f7faf2'; g.lineWidth = 7; g.lineCap = g.lineJoin = 'round';
      g.beginPath(); g.arc(w / 2, 32, 10, Math.PI, Math.PI * 2.35); g.quadraticCurveTo(w / 2, 46, w / 2, 52); g.lineTo(17, 77); g.lineTo(w - 17, 77); g.lineTo(w / 2, 52); g.stroke();
    });
    cell('offer', 1556, 914, 106, 106, (w, h) => { g.fillStyle = '#f4f3ea'; g.fillRect(0, 0, w, h); g.fillStyle = '#79bf2e'; g.fillRect(0, 0, w, 26); text('नया माल', w / 2, 46, 24, '#a6242c', 94); text('NEW', w / 2, 74, 30, '#26292c', 94); text('ARRIVALS', w / 2, 95, 16, '#26292c', 94); });
    // the roller shutter of the store room, scuffed at the foot
    cell('shutter', 1666, 914, 380, 106, (w, h) => {
      g.fillStyle = '#4c5057'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 4.6) { g.fillStyle = 'rgba(14,16,20,.5)'; g.fillRect(0, y, w, 1.5); g.fillStyle = 'rgba(210,216,222,.12)'; g.fillRect(0, y + 1.7, w, 1); }
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(150,128,96,${.05 + R() * .16})`; g.fillRect(R() * w, h - R() * R() * 60, 6 + R() * 30, 1 + R() * 4); }
      g.fillStyle = 'rgba(16,18,22,.8)'; g.fillRect(w / 2 - 2, 0, 4, h);
    });
  });
}

// a white shop dummy: bare head, shirt or dress, jeans
function dummy(k, a, y, d, top, legs, turn = 0) {
  const at = (geo, color) => k.add(geo.rotateY(turn).translate(a, y, d), color), limb = (r0, r1, x0, y0, x1, y1, z1 = 0) => { const l = Math.hypot(x1 - x0, y1 - y0, z1), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3((x1 - x0) / l, (y1 - y0) / l, z1 / l)); return new THREE.CylinderGeometry(r1, r0, l, 8).applyQuaternion(q).translate((x0 + x1) / 2, (y0 + y1) / 2, z1 / 2); };
  k.box(.5, .12, .4, a, y - .12, d, 0xe6e5df);
  for (const s of [-1, 1]) { at(limb(.055, .085, s * .1, .04, s * .085, .86), legs); at(new THREE.BoxGeometry(.09, .06, .22).translate(s * .1, .03, .04), 0xe8e6e0); }
  const body = [[.001, .8], [.165, .82], [.15, 1.02], [.18, 1.26], [.15, 1.41], [.06, 1.46], [.001, 1.47]].map(([r, h]) => new THREE.Vector2(r, h));
  at(new THREE.LatheGeometry(body, 12).scale(1.08, 1, .72), top);
  for (const s of [-1, 1]) { at(limb(.05, .06, s * .25, 1.12, s * .185, 1.38), top); at(limb(.036, .042, s * .24, .84, s * .25, 1.13, .07), 0xe8e6e0); }
  at(new THREE.CylinderGeometry(.05, .055, .12, 8).translate(0, 1.5, 0), 0xe8e6e0); at(new THREE.SphereGeometry(.105, 10, 8).scale(.86, 1.2, 1).translate(0, 1.65, .01), 0xe8e6e0);
}

function building(R) {
  const k = new LandmarkKit(), H = TOP - .5, mid = (WIN0 + WIN1) / 2, wide = WIN1 - WIN0;
  // the shell behind the shop windows, the deep entrance cut into it
  k.box(HW * 2, H - 4.2, D - 1.3, 0, 4.2, -(D + 1.3) / 2, SIDE).box(HW * 2, 4.7, D - 3.6, 0, -.5, -(D + 3.6) / 2, SIDE);
  k.box(HW * 2 + .02, FLOOR + .5, D - .3, 0, -.5, -(D + .3) / 2 + .1, BASE);
  for (const s of [-1, 1]) k.box(.35, TOP, 3.7, s * (HW - .145), 0, -1.85, DARK);
  // wide steps, with a strip of worn green matting on the lowest
  for (let i = 0; i < STEPS; i++) { const f = FOOT - i * RUN; k.box(8.65, RISE * (i + 1) + (i ? 0 : .5), RUN + .02, -.98, i ? 0 : -.5, f - RUN / 2, STEP).box(8.65, .025, .05, -.98, RISE * (i + 1) - .005, f - .02, 0x5b5e64); }
  k.box(8.65, FLOOR + .5, 2.6, -.98, -.5, FOOT - STEPS * RUN - 1.29, STEP).box(6, .012, .7, -.4, 0, FOOT + .42, 0x4c6b3a);
  for (const a of [-5.2, 3.24]) {
    for (let i = 0; i <= 4; i++) { const d = FOOT - .2 - i * .58; k.cyl(.022, .022, RISE * Math.min(STEPS, Math.floor(i * 2 + 1)) - .02, RISE * (i * 2 + 1) + .92, a, d, 0x24262a, 6); }
    k.add(new THREE.BoxGeometry(.05, .05, 2.78).rotateX(Math.atan2(RISE, RUN)).translate(a, 2.24, FOOT - 1.36), 0x24262a);
  }
  // cladding bands over the windows, their panel joints, the soffits
  for (const [y, h] of BANDS) {
    k.box(HW + WIN1 + .1, h, 1.85, (WIN1 - HW - .1) / 2, y, -.375, DARK);
    for (let i = 1; i < 7; i++) k.box(.022, h - .02, .02, -HW + i * 2.4, y + .01, .551, SEAM);
    k.box(HW + WIN1 + .1, .04, .02, (WIN1 - HW - .1) / 2, y + .02, .556, SEAM);
  }
  for (const [y, h] of RIBBONS) {
    k.box(.7, h, 1.35, -HW + .35, y, -.65, DARK);
    for (let i = 0; i <= 12; i++) k.box(.045, h, .06, WIN0 + wide * i / 12, y, .02, ALU);
    k.box(wide, .07, .08, mid, y, .02, DEEP).box(wide, .06, .08, mid, y + h - .06, .02, DEEP);
    for (let i = 0; i < 12; i++) k.box(.07, .1, .13, WIN0 + (i + .5) * wide / 12, y + h - .17, -.3, 0xe8e8e2);
  }
  k.face(R.f1, wide, 2.6, mid, 5.45, -.62).face(R.f2, wide, 2.6, mid, 9.25, -.62);
  // ground floor, from the left: window over the shutter, dark pier, poster window, green boards and door, dummies
  k.box(4, .32, .5, -7.4, 1.72, -.05, 0x8ea39b).face(R.shutter, 3.5, 1.72, -7.1, 0, -.1).box(3.7, 1.76, .1, -7.1, 0, -.16, DEEP);
  k.box(.85, 4.2, .5, -9.2, 0, -.05, 0x6d7d88);
  k.face(R.side, 3.2, 2.15, -7.05, 2.04, -1.25).box(1.05, 4.2, 1.3, -4.88, 0, -.5, DARK);
  k.face(R.poster, 2.4, 2.35, -3.1, FLOOR + .2, -1.02).box(2.5, .2, .2, -3.1, FLOOR, -1.05, DEEP);
  k.box(1.05, 2.67, .16, -1.35, FLOOR, -1.0, 0x86cf2c).box(1.15, 2.67, .16, 3.65, FLOOR, -1.0, 0x86cf2c);
  for (let i = 1; i < 11; i++) for (const [a, w] of [[-1.35, 1.05], [3.65, 1.15]]) k.box(w, .012, .01, a, FLOOR + i * .245, -.917, 0x5f9c1c);
  k.face(R.door, 4.0, 2.62, 1.12, FLOOR + .02, -3.55).box(.1, 2.67, 2.5, -.88, FLOOR, -2.3, 0xe3e2da).box(.1, 2.67, 2.5, 3.12, FLOOR, -2.3, 0xe3e2da);
  k.face(R.floors, .82, 2.05, -.35, FLOOR + .32, -1.0).box(.9, 2.15, .06, -.35, FLOOR + .27, -1.05, DEEP);
  for (const a of [.12, 1.1, 2.08, 3.06]) k.box(.05, 2.6, .06, a, FLOOR, -1.2, ALU);
  k.box(3, .08, .08, 1.6, FLOOR + 2.2, -1.2, ALU); for (const s of [-1, 1]) k.box(.03, .6, .05, 1.6 + s * .4, FLOOR + .8, -1.13, 0xe6e8e8);
  k.box(2.95, .1, 1.5, 5.6, FLOOR - .02, -.72, 0xd8d7d0).face(R.side, 2.9, 2.55, 5.6, FLOOR + .1, -1.3);
  dummy(k, 4.75, FLOOR + .2, -.6, 0x5c84a8, 0x3a4a66, .2); dummy(k, 5.65, FLOOR + .2, -.75, 0xb3263a, 0x6f8fae, -.1); dummy(k, 6.5, FLOOR + .2, -.6, 0x26282c, 0x7f98ae, -.3);
  dummy(k, -8.2, 2.16, -.7, 0x4f5b44, 0x4a4238, .25); dummy(k, -7.1, 2.16, -.75, 0x9c2230, 0x7a2430, 0); dummy(k, -6, 2.16, -.7, 0xb98c4a, 0x44566e, -.2);
  for (const [a0, a1, y, h] of [[-8.75, -5.4, 2.04, 2.16], [-4.35, -1.88, FLOOR, 2.67], [4.23, 7.05, FLOOR, 2.67]]) for (let i = 0; i <= 2; i++) k.box(.05, h, .06, a0 + (a1 - a0) * i / 2, y, -.02 - (a0 === -4.35 ? .85 : 0), ALU);
  // the easel by the door
  for (const s of [-1, 1]) k.box(.03, 1.1, .03, 3.65 + s * .3, FLOOR, -.55, 0x9a7a4a);
  k.face(R.offer, .72, .72, 3.65, FLOOR + .5, -.5).box(.76, .76, .03, 3.65, FLOOR + .48, -.53, 0xd9d6ca);
  // the green panel: mesh on a frame that stands off the wall
  const g0 = WIN1 + .02, gw = HW + .12 - g0, gm = (g0 + HW + .12) / 2, gh = TOP + .45, cells = 6;
  k.box(gw - .1, gh - .1, 1.2, gm, .02, -.12, 0x5a8f28);
  for (let i = 0; i < cells; i++) for (let j = 0; j < 2; j++) k.face(R.mesh, gw / 2, gh / cells, g0 + (j + .5) * gw / 2, i * gh / cells, .62);
  for (let i = 0; i < cells; i++) k.face(R.mesh, 1.3, gh / cells, HW + .13, i * gh / cells, -.03, { ry: Math.PI / 2 }).face(R.mesh, 1.3, gh / cells, g0 - .01, i * gh / cells, -.03, { ry: -Math.PI / 2 });
  for (let i = 0; i <= cells; i++) k.box(gw + .04, .05, .05, gm, Math.min(gh - .05, i * gh / cells), .63, 0x8fd23c);
  for (const a of [g0, gm, g0 + gw]) k.box(.05, gh, .05, a, 0, .63, 0x8fd23c);
  k.box(2.06, 2.06, .16, gm, 10.15, .72, 0x4fae22).face(R.sign, 1.98, 1.98, gm, 10.19, .806);
  // letters: the big ones sit on a dark panel that hangs before the window, else the clothes behind swallow them
  k.box(6.1, 1.34, .05, 1.3, 6.06, .44, DARK).face(R.hindi, 5.7, 1.05, 1.3, 6.2, .5).face(R.english, 5.9, .84, 1.4, 4.38, .6);
  for (const a of [-1, 1.3, 3.6]) k.box(.03, 2.7, .03, a, 5.4, .4, 0x3a3d40);
  // floodlight on the lower band, a split unit's outdoor boxes and a pipe on the side to the lane
  k.box(.34, .22, .16, -7.2, 4.75, .68, 0x26282b);
  for (const [d, y] of [[-6, 5.1], [-8.2, 5.1], [-6, 9], [-14, 5.1]]) k.box(.34, .62, .9, HW + .18, y, d, 0xdcdad2).box(.4, .05, .8, HW + .2, y - .06, d, DEEP);
  k.cyl(.06, .06, 0, TOP - .6, HW + .07, -10.4, 0x8b8f90, 8);
  for (const s of [-1, 1]) for (let f = 0; f < 3; f++) for (const d of [-13, -19, -25, -31]) k.box(.08, 1.2, 1.5, s * (HW + .01), 2 + f * 3.6, d, 0x30363a).box(.42, .07, 1.8, s * (HW + .2), 3.3 + f * 3.6, d, 0x9d978b);
  // roof: parapet behind the top band, stair room, two tanks, the air-handling box
  k.box(HW * 2 - .3, .05, D - 1.8, 0, H, -D / 2 - .7, 0x8f887a);
  for (const s of [-1, 1]) k.box(.18, .85, D - 1.4, s * (HW - .09), H, -D / 2 - .7, SIDE);
  k.box(HW * 2, .85, .18, 0, H, -D + .09, SIDE).box(3.4, 2.5, 4, -5, H, -22, SIDE).box(3.7, .14, 4.3, -5, H + 2.5, -22, 0x9d978b).box(2.6, 1.4, 1.8, 3.5, H + .12, -9, 0xc9ccc9);
  for (const a of [3, 4.7]) k.cyl(.66, .66, H + .1, H + 1.4, a, -24, 0x1c1d1e, 14).cyl(.66, .28, H + 1.4, H + 1.62, a, -24, 0x1c1d1e, 14);
  return k;
}

function farView(R) {
  const k = new LandmarkKit(), mid = (WIN0 + WIN1) / 2;
  k.box(HW * 2, TOP - .5, D - .4, 0, 0, -D / 2 - .2, SIDE).box(2.75, TOP + .45, 1.5, 8.5, 0, -.12, GREEN).box(8.6, 1, 2.2, -1, 0, 1, STEP);
  for (const [y, h] of BANDS) k.box(HW + WIN1, h, .7, (WIN1 - HW) / 2, y, .2, DARK);
  return k.box(16.6, 4.2, .1, -1.4, 0, 0, DEEP).face(R.f1, WIN1 - WIN0, 2.7, mid, 5.4, .06).face(R.f2, WIN1 - WIN0, 2.7, mid, 9.2, .06).face(R.english, 5.9, .84, 1.4, 4.38, .6).face(R.sign, 1.98, 1.98, 8.46, 10.19, .68);
}

export function dighaStore(scene, W, terrain, solid) {
  const plain = frame(STORE.x, STORE.z, STORE.ox, STORE.oz), K = STORE.narrow, F = { ...plain, at: (a, d = 0) => plain.at(a * K, d) }, y = terrain.at(F.x, F.z), P = sheet(), print = P.material;
  // the shop is lit inside by day too; the letters stand free
  print.alphaTest = .5; print.emissive.set(0xffffff); print.emissiveMap = P.map; print.emissiveIntensity = .22;
  W.nightSet?.push((n) => { print.emissiveIntensity = .22 + .46 * n; });
  const slim = (lod) => { lod.scale.x = K; };
  slim(placeLandmark(scene, { solid, print, glass: solid }, 'Clothes store, Gate No. 93', building(P.regions), farView(P.regions), F, y, { swap: 260, range: 2600 }));
  const clear = new THREE.MeshStandardMaterial({ color: 0xbfd3d8, roughness: .05, metalness: .1, transparent: true, opacity: .16, depthWrite: false, envMapIntensity: 1.4 });
  const pane = (a0, a1, y0, h, d) => new THREE.PlaneGeometry(a1 - a0, h).translate((a0 + a1) / 2, y0 + h / 2, d);
  slim(placeParts(scene, { name: 'Clothes store, glass', F, y, groups: [[[...RIBBONS.map(([b, h]) => pane(WIN0, WIN1, b, h, .01)), pane(-8.75, -5.4, 2.04, 2.16, -.03), pane(-4.35, -1.88, FLOOR, 2.67, -.88), pane(.12, 3.06, FLOOR, 2.6, -1.21), pane(4.23, 7.05, FLOOR, 2.67, -.03)], clear]], range: 140 }));

  const box = (a, d, hw, hl, h) => { const [x, z] = F.at(a, d); W.addOBB(x, z, hw * K, hl, F.yaw, y - .3, h + .3); };
  box(0, -(D + 1.15) / 2, HW, (D - 1.15) / 2, TOP);
  box(-7.55, -.55, 2.2, .62, 4.2); box(6.63, -.55, 3.2, .62, 4.2); box(8.5, -.1, 1.3, .75, TOP); box(-4.85, -.5, .55, .66, 4.2);
  for (const a of [-5.26, 3.3]) box(a, 1, .05, 1.2, 2.6);
  // the steps carry a walker: the city's ground asks this hook for made ground
  const s = Math.sin(F.yaw), c = Math.cos(F.yaw), before = W.chaurahaGround;
  W.chaurahaGround = (x, z) => {
    const dx = x - F.x, dz = z - F.z;
    if (dx * dx + dz * dz < 60) { const a = (dx * c - dz * s) / K, d = dx * s + dz * c; if (a > -5.3 && a < 3.35 && d < FOOT && d > -1.5) return y + RISE * Math.min(STEPS, Math.floor((FOOT - d) / RUN) + 1); }
    return before?.(x, z) ?? null;
  };
  takeGround(W, plain, 0, -D / 2 + .6, HW * K, D / 2 + .7, .1);
  for (let a = -5; a <= 3.4; a += 1.2) for (const d of [2.6, 4]) holdFrontage(W, ...F.at(a, d));   // the way to the steps stays free
  return { at: F.at(1.1, FOOT + 1).map((v) => Math.round(v * 100) / 100), y };
}
