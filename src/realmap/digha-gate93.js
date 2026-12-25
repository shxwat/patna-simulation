// Shah Arcade, the building opposite Gate No. 93: small shops on the ground floor, offices above.
//
// verified: the name, and that it stands "opposite Gate No. 93" beside the overhead tank (public business listings); that
//   its first floor holds offices, Codebucket Solutions among them (the company's own contact page); the plot, a mapped
//   footprint (Microsoft / OpenStreetMap) that faces the mouth of the gate's lane; a flat pink roof on it (aerial picture).
// approx: the building itself. No photograph of its front was found, so the storeys, windows, colours, stair tower and
//   roof are ours, and so are the trades of the shops. It comes 3.9 m further out than the mapped footprint.
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { LandmarkKit, frame, holdFrontage, placeLandmark, placeParts, printSheet, takeGround } from './kurji-kit.js';

// What the board on the first floor says. The one place to change it: any text, it is fitted to the board.
export const OFFICE_SIGN = 'CODEBUCKET SOLUTIONS';
export const BUILDING_NAME = 'SHAH ARCADE';

// middle of the front, and which way it looks
const AT = { x: 2794.35, z: -4386.27, ox: .9738, oz: .2274 };
export const ARCADE = frame(AT.x, AT.z, AT.ox, AT.oz);
const HW = 12.1, D = 18.1, GROUND_TOP = 4.25, FLOOR = 3.2, ROOF = GROUND_TOP + FLOOR * 3, SILL = .36, T0 = 3.6, T1 = 7.45, DOOR = (T0 + T1) / 2;
const WALL = 0xd9cdb4, SIDE = 0xc9bda5, CONCRETE = 0xa39c8e, RUST = 0x7a5344, TRIM = 0xb9bdbd, FRAME = 0x30363a, TILE = 0xa88f78, STEP = 0x8d8a86, PINK = 0xb98176;
const BAYS = [-11.85, -8, -4.15, -.3, T0, T1, 11.85];   // the columns of the ground floor
const SHOPS = [['mobile', -9.93], ['medicine', -6.08], ['kirana', -2.23, 'shut'], ['copy', 1.65], ['shoes', 9.65]];
const OFFICE = [10.6, 1];   // the board of the first floor, width and height

function sheet() {
  const deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif';
  return printSheet(2048, 1024, (g, cell) => {
    const R = rng(931), text = (s, x, y, px, color, max, weight = 800) => { g.font = `${weight} ${px}px ${deva}`; g.fillStyle = color; g.fillText(s, x, y, max); };
    const grime = (w, h, a = 1) => { for (let i = 0; i < w / 14; i++) { const x = R() * w, l = h * (.1 + R() * .5), f = g.createLinearGradient(0, 0, 0, l); f.addColorStop(0, `rgba(50,44,34,${a * (.05 + R() * .13)})`); f.addColorStop(1, 'rgba(50,44,34,0)'); g.fillStyle = f; g.fillRect(x, 0, 2 + R() * 9, l); } };
    // the slot of the office: a clean white board, the text as large as it fits
    cell('office', 0, 0, 1060, 100, (w, h) => {
      g.fillStyle = '#f3f3ef'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8f9698'; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, h - 4);
      let px = 76; do g.font = `800 ${px}px Arial,sans-serif`; while (g.measureText(OFFICE_SIGN).width > w - 70 && (px -= 2) > 20);
      g.fillStyle = '#1d3a5f'; g.fillText(OFFICE_SIGN, w / 2, h / 2 + 3, w - 60);
    });
    // the name in raised letters: a lit edge above, a shadow below
    cell('name', 0, 104, 1060, 118, (w, h) => {
      g.fillStyle = '#7c3a2c'; g.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 118) { g.fillStyle = 'rgba(30,12,8,.5)'; g.fillRect(x, 0, 2, h); }
      g.letterSpacing = '14px'; for (const [d, c] of [[5, 'rgba(24,8,4,.55)'], [2, '#9c8a62'], [0, '#f6ecd2']]) { g.font = '800 92px Georgia,serif'; g.fillStyle = c; g.fillText(BUILDING_NAME, w / 2 + 7 + d, h / 2 + 5 + d, w - 120); } g.letterSpacing = '0px'; grime(w, h);
    });
    const board = (name, x, y, hindi, english, back, ink, second) => cell(name, x, y, 484, 126, (w, h) => {
      g.fillStyle = back; g.fillRect(0, 0, w, h); g.fillStyle = second; g.fillRect(0, h * .69, w, h * .31); text(hindi, w / 2, h * .37, 64, ink, w - 44); text(english, w / 2, h * .85, 27, back === '#f4f1e6' ? '#ffffff' : ink, w - 40, 700);
      g.strokeStyle = 'rgba(30,30,30,.45)'; g.lineWidth = 4; g.strokeRect(1, 1, w - 2, h - 2); grime(w, h, .8);
    });
    board('mobile', 1066, 0, 'मोबाइल रिपेयर', 'MOBILE REPAIR • RECHARGE • COVER', '#1d4f9c', '#ffffff', '#c2272d'); board('medicine', 1556, 0, 'दवा घर', 'MEDICINES • SURGICAL • BABY FOOD', '#f4f1e6', '#127a45', '#127a45');
    board('kirana', 1066, 130, 'किराना स्टोर', 'RICE • FLOUR • SPICES • OIL', '#eab72c', '#8e1f1c', '#f4dc8c'); board('copy', 1556, 130, 'फोटोकॉपी • स्टेशनरी', 'PRINT • SCAN • LAMINATION • FORMS', '#f4f1e6', '#b3202a', '#b3202a');
    board('shoes', 1066, 260, 'जूता चप्पल', 'SHOES • SANDALS • SCHOOL BAGS', '#6d1f4d', '#ffe9b0', '#4d1236');
    // what is seen in each open shop: shelves to the ceiling, a tube light, the goods of the trade
    const shop = (name, x, y, wall, goods) => cell(name, x, y, 340, 270, (w, h) => {
      const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, wall[0]); f.addColorStop(1, wall[1]); g.fillStyle = f; g.fillRect(0, 0, w, h); goods(w, h);
      const s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(0,0,0,.4)'); s.addColorStop(.12, 'rgba(0,0,0,0)'); s.addColorStop(.88, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.4)'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.fillStyle = '#fffef4'; g.fillRect(w * .28, 7, w * .44, 6);
    });
    const shelves = (w, rows, y0, step, fill, depth = '#5b5146') => { for (let r = 0; r < rows; r++) { const y = y0 + r * step; g.fillStyle = 'rgba(24,20,16,.42)'; g.fillRect(8, y - step + 5, w - 16, step - 5); for (let x = 12; x < w - 18;) x += fill(x, y, step - 8, r) + 1.5; g.fillStyle = depth; g.fillRect(6, y, w - 12, 5); } };
    const mix = ['#c63a34', '#e0b13c', '#2d6aa8', '#e8e4d8', '#2f8a58', '#d9803a', '#7d4a94', '#444a50', '#d7d2c2', '#5fa3bd'], any = () => mix[Math.floor(R() * mix.length)];
    shop('inMobile', 0, 226, ['#dfe6ea', '#8c979e'], (w) => { for (let r = 0; r < 5; r++) for (let i = 0; i < 17; i++) { g.fillStyle = any(); g.fillRect(14 + i * 18.6, 24 + r * 37, 14, 29); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(16 + i * 18.6, 28 + r * 37, 10, 9); g.fillStyle = '#26282b'; g.fillRect(16 + i * 18.6, 40 + r * 37, 3, 3); } g.fillStyle = '#2c3e55'; g.fillRect(0, 214, w, 56); });
    shop('inMedicine', 344, 226, ['#f0efe6', '#a9aba2'], (w) => { shelves(w, 6, 52, 34, (x, y, h) => { const b = 7 + R() * 13, t = h * (.45 + R() * .45); g.fillStyle = R() < .5 ? '#f1efe8' : any(); g.fillRect(x, y - t, b, t); g.fillStyle = any(); g.fillRect(x, y - t * .5, b, 4); return b; }, '#d8d8d0'); });
    shop('inCopy', 688, 226, ['#e9e3d2', '#97907f'], (w) => { shelves(w, 4, 58, 40, (x, y, h) => { const b = 4 + R() * 8, t = h * (.6 + R() * .35); g.fillStyle = any(); g.fillRect(x, y - t, b, t); return b; }, '#6d5437'); g.fillStyle = '#d9d8d2'; g.fillRect(30, 178, 96, 86); g.fillStyle = '#3a3f45'; g.fillRect(26, 170, 104, 14); g.fillRect(40, 200, 76, 6); g.fillRect(40, 222, 76, 6); g.fillStyle = '#4a5b74'; g.fillRect(176, 196, 140, 74); g.fillStyle = '#1c2126'; g.fillRect(212, 156, 60, 40); g.fillStyle = '#7fb4d8'; g.fillRect(216, 160, 52, 31); });
    shop('inShoes', 1556, 260, ['#ead9b8', '#8f7756'], (w) => { shelves(w, 6, 50, 35, (x, y) => { const c = any(); g.fillStyle = c; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 1, y - 13); g.lineTo(x + 8, y - 14); g.quadraticCurveTo(x + 13, y - 7, x + 24, y - 6); g.lineTo(x + 25, y); g.fill(); g.fillStyle = '#efece4'; g.fillRect(x, y - 2.5, 25, 2.5); return 26; }, '#c9b48c'); });
    cell('shutter', 1066, 390, 340, 270, (w, h) => {
      g.fillStyle = '#7d8b8c'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 8.4) { g.fillStyle = 'rgba(24,32,34,.5)'; g.fillRect(0, y, w, 2.6); g.fillStyle = 'rgba(232,240,240,.22)'; g.fillRect(0, y + 3, w, 1.6); }
      grime(w, h, 1.6); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(120,84,52,${.08 + R() * .22})`; g.fillRect(R() * w, h - R() * R() * 110, 4 + R() * 26, 1 + R() * 4); }
      for (let i = 0; i < 3; i++) { g.fillStyle = ['#e8d38a', '#d9e6ee', '#efc9c4'][i]; g.fillRect(34 + i * 96 + R() * 20, 96 + R() * 50, 42, 54); g.fillStyle = '#4a4640'; for (let k = 0; k < 4; k++) g.fillRect(42 + i * 96, 160 + k * 8, 26, 2); }
      g.fillStyle = '#4a5254'; g.fillRect(w / 2 - 22, h - 20, 44, 8);
    });
    // the way in: stair with a rail, lift door, notice board, meters
    cell('lobby', 0, 500, 420, 330, (w, h) => {
      const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#d9d2bf'); f.addColorStop(1, '#857c6b'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.fillStyle = '#6e6a62'; g.fillRect(0, h - 40, w, 40); g.fillStyle = '#7d3b2e'; g.fillRect(0, h - 124, w, 5);
      for (let k = 0; k < 11; k++) { g.fillStyle = k & 1 ? '#a39c8d' : '#7f796d'; g.fillRect(16 + k * 17, h - 52 - k * 21, 200 - k * 17, 21); } g.strokeStyle = '#2f3336'; g.lineWidth = 6; g.beginPath(); g.moveTo(14, h - 104); g.lineTo(198, 36); g.stroke();
      g.fillStyle = '#a9aeb0'; g.fillRect(250, 96, 116, h - 136); g.fillStyle = '#5d6366'; g.fillRect(306, 96, 4, h - 136); g.strokeStyle = '#6f7578'; g.strokeRect(250, 96, 116, h - 136); g.fillStyle = '#d3392e'; g.fillRect(298, 76, 20, 11);
      g.fillStyle = '#fffbe8'; g.fillRect(150, 10, 130, 8);
    });
    cell('floors', 424, 500, 330, 250, (w, h) => { g.fillStyle = '#23333b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9b06a'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10); [['3', 'OFFICES'], ['2', 'OFFICES'], ['1', OFFICE_SIGN], ['G', 'SHOPS']].forEach(([a, b], i) => { text(a, 36, 42 + i * 56, 40, '#ffd873', 40); g.textAlign = 'left'; text(b, 72, 42 + i * 56, 28, '#eef1ee', w - 90, 700); g.textAlign = 'center'; }); });
    const small = (name, x, y, w0, s, sub, back, ink) => cell(name, x, y, w0, 76, (w, h) => { g.fillStyle = back; g.fillRect(0, 0, w, h); text(s, w / 2, sub ? 28 : h / 2 + 2, sub ? 38 : 46, ink, w - 30); if (sub) text(sub, w / 2, 60, 20, ink, w - 30, 700); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2); grime(w, h, .8); });
    small('tax', 424, 754, 330, 'ACCOUNTS & TAX OFFICE', 'लेखा एवं कर कार्यालय', '#e9e4d2', '#23333b'); small('let', 758, 754, 300, 'OFFICE SPACE', 'TO LET • किराये पर', '#f0c63a', '#26231c');
    // aluminium sliding windows, two leaves: sky on the glass, and behind it blinds, a curtain, a tube light
    for (let v = 0; v < 4; v++) cell('win' + v, 758 + v % 2 * 154, 500 + Math.floor(v / 2) * 126, 150, 122, (w, h) => {
      const f = g.createLinearGradient(0, 0, w * .5, h); f.addColorStop(0, '#5f7f8f'); f.addColorStop(.45, '#33505e'); f.addColorStop(1, '#1b2d36'); g.fillStyle = f; g.fillRect(0, 0, w, h);
      if (v === 0) for (let x = 5; x < w * .5; x += 6) { g.fillStyle = 'rgba(214,208,188,.62)'; g.fillRect(x, 5, 4.6, h - 12); }
      if (v === 1) { for (let y = 5; y < h * .6; y += 4) { g.fillStyle = 'rgba(206,212,212,.55)'; g.fillRect(4, y, w - 8, 2.6); } }
      if (v === 2) { g.fillStyle = 'rgba(255,250,226,.85)'; g.fillRect(w * .2, 20, w * .5, 3.4); g.fillStyle = 'rgba(16,20,24,.5)'; g.fillRect(w * .1, h * .7, w * .8, h * .3); g.fillStyle = 'rgba(190,198,200,.35)'; g.fillRect(w * .56, h * .52, 30, 22); }
      if (v === 3) { g.fillStyle = 'rgba(132,74,60,.55)'; g.fillRect(4, 4, w * .3, h - 8); g.fillStyle = 'rgba(0,0,0,.2)'; for (let x = 8; x < w * .3; x += 8) g.fillRect(x, 4, 3, h - 8); }
      g.fillStyle = 'rgba(226,238,244,.16)'; g.beginPath(); g.moveTo(w * .52, 0); g.lineTo(w * .78, 0); g.lineTo(w * .5, h); g.lineTo(w * .24, h); g.fill();
      g.strokeStyle = '#a9afb0'; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, h - 4); g.fillStyle = '#a9afb0'; g.fillRect(w / 2 - 3, 0, 6, h); g.fillStyle = 'rgba(20,24,26,.6)'; g.fillRect(w / 2 + 3, 4, 2, h - 8); g.fillStyle = '#3a3f41'; g.fillRect(w / 2 - 9, h * .5, 3, 14);
    });
    // weathered plaster for the walls the passer-by walks along
    cell('plaster', 1410, 536, 636, 486, (w, h) => {
      g.fillStyle = '#cbbfa7'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 70; i++) { const x = R() * w, y = R() * h, r = 20 + R() * 90, tone = R() < .55 ? '92,80,60' : '232,224,204', f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, `rgba(${tone},${.05 + R() * .1})`); f.addColorStop(1, `rgba(${tone},0)`); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); }
      grime(w, h, 2); grime(w, h, 1.4);
      g.fillStyle = 'rgba(70,58,42,.4)'; for (const y of [h * .33, h * .66]) g.fillRect(0, y, w, 2);
      const f = g.createLinearGradient(0, h, 0, h * .8); f.addColorStop(0, 'rgba(84,66,44,.62)'); f.addColorStop(1, 'rgba(84,66,44,0)'); g.fillStyle = f; g.fillRect(0, h * .8, w, h * .2);
      for (let i = 0; i < 5; i++) { g.strokeStyle = 'rgba(58,48,36,.4)'; g.lineWidth = 1; g.beginPath(); let x = R() * w, y = R() * h * .7; g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += (R() - .5) * 22, y += R() * 20); g.stroke(); }
    });
  });
}

// `windows` and `walls` collect printed faces that must not glow like the boards do
function building(R, windows, walls) {
  const k = new LandmarkKit(), up = ROOF - GROUND_TOP, win = new LandmarkKit(), wall = new LandmarkKit();
  // the shell; the ground floor stands back 1.6 m behind its columns
  k.box(HW * 2, up, D - .1, 0, GROUND_TOP, -D / 2 - .05, WALL).box(HW * 2, GROUND_TOP + .5, D - 1.7, 0, -.5, -D / 2 - .85, SIDE);
  k.box(HW * 2, SILL + .5, 1.9, 0, -.5, -.8, STEP).box(HW * 2, SILL / 2 + .5, .34, 0, -.5, .31, STEP).box(HW * 2, .53, 1.35, 0, -.5, 1.12, TILE);
  k.box(HW * 2, .42, 1.7, 0, GROUND_TOP - .42, -.8, CONCRETE);
  for (const a of BAYS) k.box(.5, GROUND_TOP - SILL, .56, a, SILL, -.28, WALL).box(.56, .55, .62, a, SILL, -.28, 0x6b5a4c).box(.12, GROUND_TOP - SILL, 1.3, a, SILL, -1.1, SIDE);
  // the shops: goods behind, the raised shutter's box, side rails, a counter at the kerb of the step
  SHOPS.forEach(([name, a, shut], i) => {
    const w = i === 4 ? 3.9 : 3.35, print = { mobile: 'inMobile', medicine: 'inMedicine', copy: 'inCopy', shoes: 'inShoes' }[name], head = 3.15;
    k.box(w + .1, .3, .3, a, head - .22, -.2, 0x6d7878);
    if (shut) k.face(R.shutter, w, head - .2 - SILL, a, SILL, -.18).box(w, head - SILL, .08, a, SILL, -.24, 0x68736f);
    else {
      k.face(R[print], w + .1, head - SILL, a, SILL, -1.62).box(w, .1, .5, a, SILL, -.2, STEP);
      const half = i === 3 ? 1.5 : w * .62, x = a - w / 2 + half / 2 + .12;
      k.box(half, .92, .5, x, SILL, -.42, [0x3b5878, 0xe6e6de, 0, 0x7a5c3c, 0x8c6a48][i]).box(half + .06, .05, .56, x, SILL + .92, -.42, 0xc9d3d6);
      if (i === 0 || i === 1) k.face(R[print], half - .1, .6, x, SILL + .22, -.165);
      // a rack of the trade on the open side
      if (i === 4) for (let r = 0; r < 4; r++) k.box(1.1, .04, .34, a + 1.25, SILL + .3 + r * .42, -.35, 0x8f9498).box(1.0, .12, .24, a + 1.25, SILL + .34 + r * .42, -.33, [0x3c4147, 0xa23a33, 0x5b6f86, 0x7a5a3a][r]);
      if (i === 3) k.box(.62, .95, .6, a + 1.1, SILL, -.6, 0xd6d6d0).box(.66, .1, .64, a + 1.1, SILL + .95, -.6, 0x3a3f45);
      if (i === 1) k.box(.5, .75, .5, a + 1.2, SILL, -.3, 0xb7c9d6);
    }
    for (const s of [-1, 1]) k.box(.07, head - SILL, .1, a + s * (w / 2 - .02), SILL, -.16, 0x59605f);
    k.box(w + .22, .98, .2, a, 3.2, .06, FRAME).face(R[name], w + .1, .88, a, 3.25, .165);
    if (i !== 2) k.box(1.1, .05, .06, a, 4.24, .42, 0xe9e9e4).box(.03, .03, .4, a, 4.24, .22, FRAME);   // a tube over the board
  });
  // a cloth awning over the mobile shop's step, sagging between its poles
  for (let i = 0; i < 6; i++) k.add(new THREE.BoxGeometry(.56, .03, 1.5).rotateX(.3).translate(-9.93 + (i - 2.5) * .56, 2.92, .72), i & 1 ? 0xe7e2d2 : 0x2f6aa3);
  for (const s of [-1, 1]) k.cyl(.02, .02, 0, 2.72, -9.93 + s * 1.62, 1.4, 0x6f7678, 6);
  // the stair tower over the entrance
  const tw = T1 - T0 + .5;
  k.face(R.lobby, T1 - T0 - .3, 2.85, DOOR, SILL, -1.62).box(T1 - T0 - .4, .5, .16, DOOR, 3.2, -.1, RUST);
  k.face(R.floors, 1.05, .8, T1 - .78, 1.5, -1.5).box(1.12, .87, .05, T1 - .78, 1.465, -1.53, FRAME);
  k.box(.42, .05, .42, T0 + .75, .8, -.5, 0x7a3130).box(.42, .5, .05, T0 + .75, .82, -.72, 0x7a3130);   // the guard's chair
  for (const [s, t] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(.04, .45, .04, T0 + .75 + s * .18, SILL, -.5 + t * .18, 0x54585a);
  for (const s of [-1, 1]) k.box(.72, up + 1.7, .5, DOOR + s * (tw / 2 - .36), GROUND_TOP - .1, .17, RUST);
  k.box(tw - 1.2, up + .3, .24, DOOR, GROUND_TOP - .1, .04, 0x5f4236).box(tw, 1.4, .56, DOOR, ROOF + .2, .15, RUST).box(tw + .2, .12, .8, DOOR, ROOF + 1.6, .15, CONCRETE);
  for (let f = 0; f < 3; f++) { for (const s of [-1, 1]) win.face(R['win' + (f + (s > 0 ? 2 : 0)) % 4], 1.42, 2.3, DOOR + s * .74, GROUND_TOP + f * FLOOR + .55, .175); k.box(tw - 1.3, .3, .36, DOOR, GROUND_TOP + f * FLOOR + .15, .1, CONCRETE); }
  // windows in the wall on both sides of the tower: reveal, sill, hood, stained plaster between
  const groups = [[-9.55, 3], [-4.15, 3], [1.05, 2], [9.95, 2]], W1 = 1.45;
  for (const a of [-11.85, -6.85, -1.45]) k.box(.5, up - .1, .3, a, GROUND_TOP, .12, SIDE);
  for (let f = 0; f < 3; f++) {
    const y = GROUND_TOP + f * FLOOR, y0 = y + (f ? .98 : 1.42), h = f ? 1.6 : 1.42;
    k.box(HW * 2, .16, .5, 0, y - .06, .16, CONCRETE);
    groups.forEach(([a, n], q) => {
      const balcony = q === 3 && f > 0, w = n * W1;
      if (balcony) {
        k.box(4, .14, 1.15, 9.85, y, .55, CONCRETE);
        for (let i = 0; i <= 16; i++) k.box(.025, .86, .025, 7.95 + i * .2375, y + .14, 1.08, 0x3b4043);
        k.box(3.86, .05, .05, 9.85, y + 1, 1.08, 0x3b4043); for (const s of [7.95, 11.75]) { k.box(.05, .05, 1, s, y + 1, .58, 0x3b4043); for (let i = 1; i < 5; i++) k.box(.025, .86, .025, s, y + .14, .1 + i * .2, 0x3b4043); }
        win.face(R['win' + (f + 1)], 1.5, 2.3, 9, y + .16, .02); win.face(R.win0, 1.5, 1.5, 10.9, y + .96, .02); return;
      }
      k.box(w + .2, .1, .3, a, y0 - .1, .1, CONCRETE).box(w + .5, .1, .62, a, y0 + h + .1, .24, CONCRETE);
      for (const s of [-1, 1]) k.box(.14, h + .1, .2, a + s * (w / 2 + .07), y0, .05, WALL);
      for (let i = 0; i < n; i++) win.face(R['win' + (i * 3 + f * 5 + q * 7) % 4], W1 - .03, h, a + (i - (n - 1) / 2) * W1, y0, .02);
      if (f) wall.face([R.plaster[0], R.plaster[1] + .1, R.plaster[0] + (R.plaster[2] - R.plaster[0]) * .5, R.plaster[3]], w + .4, .78, a, y + .1, .012);
    });
  }
  // boards: the company of the first floor, two smaller ones above, the building's name along the top
  k.box(OFFICE[0] + .16, OFFICE[1] + .14, .16, -4.6, GROUND_TOP + .16, .42, TRIM).face(R.office, OFFICE[0], OFFICE[1], -4.6, GROUND_TOP + .23, .51);
  k.box(3.7, .82, .1, -4.15, GROUND_TOP + FLOOR + .12, .3, FRAME).face(R.tax, 3.6, .74, -4.15, GROUND_TOP + FLOOR + .16, .36);
  k.box(2.6, .7, .06, 1.05, GROUND_TOP + FLOOR * 2 + .16, .3, FRAME).face(R.let, 2.52, .64, 1.05, GROUND_TOP + FLOOR * 2 + .19, .34);
  k.box(13.4, 1.5, .2, -4.6, ROOF + .02, .14, 0x6f3426).face(R.name, 13.2, 1.38, -4.6, ROOF + .08, .245);
  for (const a of [-10, -7.3, -4.6, -1.9, .8]) k.box(.04, .04, .5, a, ROOF + 1.6, .42, FRAME).box(.3, .07, .13, a, ROOF + 1.55, .68, FRAME);
  // outdoor units on brackets with their pipes, the supply cables down the wall, a drain
  for (const [a, y] of [[-7.35, 8.1], [-1.72, 8.05], [-11.2, 11.3], [2.84, 11.2]]) k.box(.84, .57, .32, a, y, .42, 0xdcdad2).add(new THREE.CylinderGeometry(.21, .21, .02, 14).rotateX(Math.PI / 2).translate(a - .1, y + .28, .585), 0x4a4e50).box(.04, .06, .42, a - .3, y - .06, .36, FRAME).box(.04, .06, .42, a + .3, y - .06, .36, FRAME).box(.05, 1.1, .05, a + .5, y + .2, .1, 0xe6e4dc);
  for (const [a, y0, h] of [[-1.12, GROUND_TOP, 9.4], [-1.05, GROUND_TOP, 6.2], [3.34, GROUND_TOP, 9.4]]) k.box(.035, h, .035, a, y0, .06, 0x24282a);
  k.box(.5, .7, .2, 3.35, 2.2, .1, 0x7d8588).cyl(.055, .055, 0, ROOF, HW + .08, -1.9, 0x8b8f90, 8).cyl(.055, .055, 0, ROOF, -HW - .08, -1.9, 0x8b8f90, 8);
  // flanks: stained plaster in two lengths, small windows under hoods
  for (const s of [-1, 1]) for (const d of [-D * .25, -D * .75]) wall.face(R.plaster, D / 2 - .1, ROOF - .02, s * (HW + .012), .02, d - .05, { ry: s * Math.PI / 2 });
  for (let f = 0; f < 3; f++) for (const s of [-1, 1]) for (const d of [-5, -10, -15]) {
    const y = GROUND_TOP + f * FLOOR + 1;
    k.box(.1, 1.3, 1.4, s * (HW + .01), y, d, FRAME).box(.5, .07, 1.7, s * (HW + .22), y + 1.36, d, CONCRETE);
    win.face(R['win' + (f + 3 + (d < -8 ? 2 : 0)) % 4], 1.28, 1.18, s * (HW + .07), y + .06, d, { ry: s * Math.PI / 2 });
  }
  // roof: a pink wash, parapet, stair room, tanks, the lift's machine room, starter bars nobody cut
  const p = (w, d, x, z) => k.box(w, .95, d, x, ROOF, z, WALL).box(w + .1, .08, d + .1, x, ROOF + .95, z, CONCRETE);
  k.box(HW * 2 - .3, .05, D - .4, 0, ROOF, -D / 2 - .05, PINK);
  p(HW * 2, .18, 0, -.13); p(HW * 2, .18, 0, -D + .05); p(.18, D - .2, -HW + .09, -D / 2 - .05); p(.18, D - .2, HW - .09, -D / 2 - .05);
  k.box(3.4, 2.6, 4.2, DOOR, ROOF, -4.4, SIDE).box(3.8, .14, 4.6, DOOR, ROOF + 2.6, -4.4, CONCRETE).box(.06, 2, .9, DOOR - 1.72, ROOF, -4, 0x5b4636);
  for (const [a, d] of [[-8.6, -13.6], [-6.8, -13.7], [DOOR, -4.4]]) { const y = a > 0 ? ROOF + 2.74 : ROOF + .5; if (a < 0) k.box(1.5, .5, 1.5, a, ROOF, d, 0x8d4c37); k.cyl(.68, .68, y, y + 1.35, a, d, 0x1c1d1e, 16).cyl(.68, .3, y + 1.35, y + 1.6, a, d, 0x1c1d1e, 16); }
  for (const a of [-11.7, 11.7]) for (const s of [-1, 1]) for (const t of [-1, 1]) k.cyl(.009, .009, ROOF + .9, ROOF + 1.9, a + s * .08, -D + .3 + t * .08, 0x7a4a34, 4);
  // the generator in its box at the west end of the forecourt
  k.box(.8, .16, 1.0, 11.45, 0, 1.4, FRAME).box(.8, 1.05, 1, 11.45, .14, 1.4, 0x3e6b4a).box(.6, .5, .02, 11.45, .5, 1.91, 0x2b2f2e).cyl(.035, .035, 1.1, 2.5, 11.7, 1.1, 0x4a4e50, 8);
  windows.push(...win.print); walls.push(...wall.print);
  return k;
}
function farView(R) {
  const k = new LandmarkKit().box(HW * 2, ROOF + .95, D - .1, 0, 0, -D / 2 - .05, WALL).box(T1 - T0 + .5, 11, .4, DOOR, GROUND_TOP, .1, RUST).box(T1 - T0 + .5, 1.4, .56, DOOR, ROOF + .2, .15, RUST).box(HW * 2 - .4, .06, D - .5, 0, ROOF + .95, -D / 2, PINK)
    .box(3.4, 3.6, 4.2, DOOR, ROOF, -4.4, SIDE).box(24, 2.8, .1, 0, .36, .02, 0x4b463e);
  for (const [name, a] of SHOPS) k.face(R[name], 3.5, .9, a, 3.22, .1);
  for (let f = 0; f < 3; f++) for (const [a, w] of [[-9.55, 4.35], [-4.15, 4.35], [1.05, 2.9], [9.95, 3.6]]) k.face(R.win2, w, 1.5, a, GROUND_TOP + f * FLOOR + (f ? 1 : 1.42), .03);
  return k.face(R.office, ...OFFICE, -4.6, GROUND_TOP + .23, .3).box(13.4, 1.5, .2, -4.6, ROOF + .02, .14, 0x6f3426).face(R.name, 13.2, 1.38, -4.6, ROOF + .08, .27);
}

export function dighaGate93(scene, W, terrain, solid) {
  const F = ARCADE, y = terrain.at(F.x, F.z), P = sheet(), R = P.regions, windows = [], walls = [];
  const print = P.material; print.emissive.set(0xffffff); print.emissiveMap = P.map; print.emissiveIntensity = 0;
  const plaster = new THREE.MeshStandardMaterial({ map: P.map, roughness: .9 });
  const glass = new THREE.MeshStandardMaterial({ map: P.map, roughness: .16, metalness: .25, envMapIntensity: 1.1, emissive: 0xffe2b0, emissiveMap: P.map, emissiveIntensity: 0 });
  W.nightSet?.push((n) => { print.emissiveIntensity = .7 * n; glass.emissiveIntensity = .5 * n; });
  placeLandmark(scene, { solid, print, glass }, 'Opposite Gate No. 93', building(R, windows, walls), farView(R), F, y, { swap: 330, range: 2600 });
  placeParts(scene, { name: 'Opposite Gate No. 93, windows', F, y, groups: [[windows, glass], [walls, plaster]], range: 330 });
  const box = (a, d, hw, hl, h) => { const [x, z] = F.at(a, d); W.addOBB(x, z, hw, hl, F.yaw, y - .3, h + .3); };
  box(0, -D / 2 - .05, HW, D / 2 + .1, ROOF); box(11.45, 1.4, .4, .5, 1.2);
  for (const s of [-1, 1]) box(-9.93 + s * 1.62, 1.4, .05, .05, 2.7);
  takeGround(W, F, 0, -D / 2 + .6, HW, D / 2 + .7, .1);
  for (let a = T0 - .6; a <= T1 + .6; a += 1.4) for (const d of [3, 4.6, 6]) holdFrontage(W, ...F.at(a, d));   // no handcart before the way in
  const door = F.at(DOOR, 1.5), round = (v) => Math.round(v * 100) / 100;
  return { office: door.map(round), y, faces: round(F.yaw) };
}
