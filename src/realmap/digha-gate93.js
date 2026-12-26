// Shah Arcade, the building opposite Gate No. 93: small shops on the ground floor, offices above.
//
// verified (a street picture and the owner, who works there, December 2026): shops with rolling shutters under pale green
//   walls; a pale green first floor; above it the storeys that were bare concrete, by now painted white and one more than
//   in the picture; slabs that stand out round the corners; a flat roof slab with a pipe rail; the entrance with the name
//   over it between the medicine shop and the restaurant at the right end; a large old fig with a red cloth round its trunk
//   before it; between the arcade and the clothes store a drive, closed by a new gate. Codebucket Solutions on the first
//   floor (the company's own contact page).
// approx: sizes, the windows (the tree hides them in the picture), the look of the new gate, which no picture shows.
// Left out: the trade names of the shops; their boards only say what is sold.
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { LandmarkKit, frame, holdFrontage, placeLandmark, placeParts, printSheet, roundMaterial, takeGround } from './kurji-kit.js';
import { plantTree } from './kurji-ground.js';

// What the board on the first floor says. The one place to change it: any text, it is fitted to the board.
export const OFFICE_SIGN = 'CODEBUCKET SOLUTIONS';
export const BUILDING_NAME = 'SHAH ARCADE';

// middle of the front, and which way it looks
const AT = { x: 2794.35, z: -4386.27, ox: .9738, oz: .2274 };
export const ARCADE = frame(AT.x, AT.z, AT.ox, AT.oz);
const HW = 12.1, D = 18.1, GROUND_TOP = 4.25, FLOOR = 3.2, UP = 4, MINT_TOP = GROUND_TOP + FLOOR, ROOF = GROUND_TOP + FLOOR * UP, SILL = .36, T0 = 3.6, T1 = 7.45, DOOR = (T0 + T1) / 2;
const MINT = 0xa9cfba, MINT_SHADE = 0x93b9a5, WHITE = 0xeeece6, SHADE = 0xdcdad3, CONCRETE = 0xa39c8e, LIME = 0xb7c93c, TRIM = 0xb9bdbd, FRAME = 0x30363a, TILE = 0xa88f78, STEP = 0x8d8a86, PINK = 0xb98176, RAIL = 0x24282b;
const BAYS = [-11.85, -8, -4.15, -.3, T0, T1, 11.85];   // the columns of the ground floor
const SHOPS = [['tyre', -9.93], ['mobile', -6.08], ['glass', -2.23, 'shut'], ['medicine', 1.65], ['mughlai', 9.65]];
// the drive beside it, in the same frame: from the arcade's wall to the clothes store
const GATE = { a0: HW + .05, a1: 16.72, d: -.5 }, FIG = { a: 3.5, d: 6.1 };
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
    // the name over the way in
    cell('name', 0, 104, 484, 118, (w, h) => {
      const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#c9a45e'); f.addColorStop(1, '#a97f3c'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.strokeStyle = '#6c4d1e'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
      for (const [d, c] of [[4, 'rgba(50,30,6,.6)'], [0, '#fffaf0']]) { g.font = '800 62px Arial,sans-serif'; g.fillStyle = c; g.fillText(BUILDING_NAME, w / 2 + d, h / 2 + 4 + d, w - 44); } grime(w, h, .6);
    });
    // the gate: a leaf of upright bars before cut metal leaves, the stone of its pillars, its light
    cell('leaf', 490, 104, 230, 118, (w, h) => {
      g.fillStyle = '#17191c'; g.fillRect(0, 0, w, h); g.beginPath(); g.rect(9, 8, w - 18, h - 16); g.clip();
      // fans of brass lines, one row standing in the gaps of the other
      for (let row = 0; row < 3; row++) for (let i = -1; i < 6; i++) { const x = (i + (row % 2) * .5) * (w - 18) / 4 + 9, y = 8 + (row + 1) * (h - 16) / 3; g.fillStyle = '#17191c'; g.beginPath(); g.arc(x, y, 27, Math.PI, 0); g.fill(); for (const r of [26, 19, 12, 5]) { g.strokeStyle = r > 20 ? '#d2a558' : '#9a783f'; g.lineWidth = r > 20 ? 2.6 : 1.7; g.beginPath(); g.arc(x, y, r, Math.PI, 0); g.stroke(); } }
      g.fillStyle = 'rgba(255,240,206,.13)'; g.fillRect(0, 0, w, 3); g.fillRect(0, 0, 3, h);
    });
    cell('stone', 724, 104, 230, 118, (w, h) => { g.fillStyle = '#3b3d40'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 14.75) for (let x = -R() * 40; x < w;) { const b = 24 + R() * 42, v = 50 + R() * 38; g.fillStyle = `rgb(${v + 6},${v + 3},${v})`; g.fillRect(x + 1, y + 1, b - 2, 12.75); g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(x + 1, y + 1, b - 2, 1.5); x += b; } });
    cell('glow', 958, 104, 100, 118, (w, h) => { g.fillStyle = '#ffdf9e'; g.fillRect(0, 0, w, h); });
    const board = (name, x, y, hindi, english, back, ink, second) => cell(name, x, y, 484, 126, (w, h) => {
      g.fillStyle = back; g.fillRect(0, 0, w, h); g.fillStyle = second; g.fillRect(0, h * .69, w, h * .31); text(hindi, w / 2, h * .37, 64, ink, w - 44); text(english, w / 2, h * .85, 27, back === '#f4f1e6' ? '#ffffff' : ink, w - 40, 700);
      g.strokeStyle = 'rgba(30,30,30,.45)'; g.lineWidth = 4; g.strokeRect(1, 1, w - 2, h - 2); grime(w, h, .8);
    });
    board('mobile', 1066, 0, 'मोबाइल रिपेयर', 'MOBILE REPAIR • RECHARGE • COVER', '#1d4f9c', '#ffffff', '#c2272d'); board('medicine', 1556, 0, 'दवा घर', 'MEDICINES • SURGICAL • BABY FOOD', '#f4f1e6', '#127a45', '#127a45');
    board('glass', 1066, 130, 'डोर एंड ग्लास', 'DOORS • GLASS • PLYWOOD', '#e9c23c', '#8e1f1c', '#f4dc8c'); board('tyre', 1556, 130, 'टायर • बैटरी', 'TYRE • BATTERY • LUBRICANT', '#f4f1e6', '#2a4a8c', '#2a4a8c');
    board('mughlai', 1066, 260, 'मुग़लई रसोई', 'BIRYANI • KABAB • ROLL', '#16223f', '#f3d9a0', '#0e1730');
    // what is seen in each open shop: shelves to the ceiling, a tube light, the goods of the trade
    const shop = (name, x, y, wall, goods) => cell(name, x, y, 340, 270, (w, h) => {
      const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, wall[0]); f.addColorStop(1, wall[1]); g.fillStyle = f; g.fillRect(0, 0, w, h); goods(w, h);
      const s = g.createLinearGradient(0, 0, w, 0); s.addColorStop(0, 'rgba(0,0,0,.4)'); s.addColorStop(.12, 'rgba(0,0,0,0)'); s.addColorStop(.88, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.4)'); g.fillStyle = s; g.fillRect(0, 0, w, h); g.fillStyle = '#fffef4'; g.fillRect(w * .28, 7, w * .44, 6);
    });
    const shelves = (w, rows, y0, step, fill, depth = '#5b5146') => { for (let r = 0; r < rows; r++) { const y = y0 + r * step; g.fillStyle = 'rgba(24,20,16,.42)'; g.fillRect(8, y - step + 5, w - 16, step - 5); for (let x = 12; x < w - 18;) x += fill(x, y, step - 8, r) + 1.5; g.fillStyle = depth; g.fillRect(6, y, w - 12, 5); } };
    const mix = ['#c63a34', '#e0b13c', '#2d6aa8', '#e8e4d8', '#2f8a58', '#d9803a', '#7d4a94', '#444a50', '#d7d2c2', '#5fa3bd'], any = () => mix[Math.floor(R() * mix.length)];
    shop('inMobile', 0, 226, ['#dfe6ea', '#8c979e'], (w) => { for (let r = 0; r < 5; r++) for (let i = 0; i < 17; i++) { g.fillStyle = any(); g.fillRect(14 + i * 18.6, 24 + r * 37, 14, 29); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(16 + i * 18.6, 28 + r * 37, 10, 9); g.fillStyle = '#26282b'; g.fillRect(16 + i * 18.6, 40 + r * 37, 3, 3); } g.fillStyle = '#2c3e55'; g.fillRect(0, 214, w, 56); });
    shop('inMedicine', 344, 226, ['#f0efe6', '#a9aba2'], (w) => { shelves(w, 6, 52, 34, (x, y, h) => { const b = 7 + R() * 13, t = h * (.45 + R() * .45); g.fillStyle = R() < .5 ? '#f1efe8' : any(); g.fillRect(x, y - t, b, t); g.fillStyle = any(); g.fillRect(x, y - t * .5, b, 4); return b; }, '#d8d8d0'); });
    // tyres on rails, batteries and oil cans below
    shop('inTyre', 688, 226, ['#d6d3c8', '#7f7a6e'], (w, h) => {
      for (let r = 0; r < 3; r++) { for (let i = 0; i < 9; i++) { const x = 24 + i * 37, y = 48 + r * 56; g.fillStyle = '#17181a'; g.beginPath(); g.ellipse(x, y, 19, 26, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(160,164,168,.45)'; g.lineWidth = 1.6; g.stroke(); g.fillStyle = '#57544c'; g.beginPath(); g.ellipse(x, y, 10, 15, 0, 0, 7); g.fill(); } g.fillStyle = '#8c2f28'; g.fillRect(4, 74 + r * 56, w - 8, 4); }
      for (let i = 0; i < 9; i++) { g.fillStyle = ['#22262b', '#b8302b', '#23558c'][i % 3]; g.fillRect(14 + i * 36, h - 58, 29, 30); g.fillStyle = '#e8e6dc'; g.fillRect(18 + i * 36, h - 48, 21, 9); g.fillStyle = '#c9ccd0'; g.fillRect(19 + i * 36, h - 62, 5, 5); g.fillRect(33 + i * 36, h - 62, 5, 5); }
    });
    // the restaurant: tables, a price board without a word one could read, lamps
    shop('inMughlai', 1556, 260, ['#8a4a2c', '#4a2718'], (w, h) => {
      g.fillStyle = '#e8d2a4'; g.fillRect(0, h * .5, w, 5); for (let i = 0; i < 4; i++) { g.fillStyle = '#1f1a18'; g.fillRect(18 + i * 80, 40, 66, 64); g.fillStyle = 'rgba(240,226,190,.75)'; for (let k = 0; k < 6; k++) g.fillRect(24 + i * 80, 47 + k * 9, 26 + R() * 24, 2.4); }
      for (let i = 0; i < 5; i++) { const x = 34 + i * 68, f = g.createRadialGradient(x, 26, 0, x, 26, 40); f.addColorStop(0, 'rgba(255,214,130,.95)'); f.addColorStop(1, 'rgba(255,190,90,0)'); g.fillStyle = f; g.fillRect(x - 40, 0, 80, 66); }
      for (let i = 0; i < 3; i++) { const x = 20 + i * 110; g.fillStyle = '#b58a58'; g.fillRect(x, h * .7, 92, 8); g.fillStyle = '#3a2418'; g.fillRect(x + 8, h * .73, 5, 60); g.fillRect(x + 78, h * .73, 5, 60); g.fillStyle = '#a3231f'; g.fillRect(x - 6, h * .62, 12, 66); g.fillRect(x + 86, h * .62, 12, 66); g.fillStyle = '#e9e7df'; g.fillRect(x + 28, h * .68, 16, 5); g.fillStyle = '#c0c6ca'; g.fillRect(x + 54, h * .63, 6, 13); }
    });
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
    cell('floors', 424, 500, 330, 250, (w, h) => { g.fillStyle = '#23333b'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c9b06a'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10); [['4', 'OFFICES'], ['3', 'OFFICES'], ['2', 'OFFICES'], ['1', OFFICE_SIGN], ['G', 'SHOPS']].forEach(([a, b], i) => { text(a, 36, 36 + i * 45, 34, '#ffd873', 40); g.textAlign = 'left'; text(b, 72, 36 + i * 45, 25, '#eef1ee', w - 90, 700); g.textAlign = 'center'; }); });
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
    // the paint of the walls the passer-by walks along: pale green with years of dust, and the new white
    const paint = (name, x, base, old) => cell(name, x, 536, 316, 486, (w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 46; i++) { const x = R() * w, y = R() * h, r = 20 + R() * 70, tone = R() < .55 ? '92,90,72' : '246,248,240', f = g.createRadialGradient(x, y, 0, x, y, r); f.addColorStop(0, `rgba(${tone},${(.04 + R() * .09) * old})`); f.addColorStop(1, `rgba(${tone},0)`); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2); }
      grime(w, h, 1.5 * old); if (old < .8) return;
      const f = g.createLinearGradient(0, h, 0, h * .8); f.addColorStop(0, 'rgba(84,66,44,.6)'); f.addColorStop(1, 'rgba(84,66,44,0)'); g.fillStyle = f; g.fillRect(0, h * .8, w, h * .2);
      for (let i = 0; i < 4; i++) { g.strokeStyle = 'rgba(58,56,40,.35)'; g.lineWidth = 1; g.beginPath(); let x = R() * w, y = R() * h * .7; g.moveTo(x, y); for (let k = 0; k < 9; k++) g.lineTo(x += (R() - .5) * 22, y += R() * 20); g.stroke(); }
    });
    paint('mint', 1410, '#a9cfba', 1); paint('white', 1730, '#eeece6', .42);
  });
}

// `windows`, `walls` collect printed faces that must not glow like the boards do
function building(R, windows, walls) {
  const k = new LandmarkKit(), win = new LandmarkKit(), wall = new LandmarkKit();
  // the shell: pale green to the first floor, white above; the ground floor stands back 1.6 m behind its columns
  k.box(HW * 2, FLOOR, D - .1, 0, GROUND_TOP, -D / 2 - .05, MINT).box(HW * 2, ROOF - MINT_TOP, D - .1, 0, MINT_TOP, -D / 2 - .05, WHITE).box(HW * 2, GROUND_TOP + .5, D - 1.7, 0, -.5, -D / 2 - .85, MINT_SHADE);
  k.box(HW * 2, SILL + .5, 1.9, 0, -.5, -.8, STEP).box(HW * 2, SILL / 2 + .5, .34, 0, -.5, .31, STEP).box(HW * 2, .53, 1.35, 0, -.5, 1.12, TILE);
  k.box(HW * 2, .42, 1.7, 0, GROUND_TOP - .42, -.8, MINT_SHADE);
  for (const a of BAYS) k.box(.5, GROUND_TOP - SILL, .56, a, SILL, -.28, a > 11 ? LIME : MINT).box(.56, .55, .62, a, SILL, -.28, 0x6b5a4c).box(.12, GROUND_TOP - SILL, 1.3, a, SILL, -1.1, MINT_SHADE);
  // the shops: goods behind, the raised shutter's box, side rails, a counter at the kerb of the step
  SHOPS.forEach(([name, a, shut], i) => {
    const w = i === 4 ? 3.9 : 3.35, print = { mobile: 'inMobile', medicine: 'inMedicine', tyre: 'inTyre', mughlai: 'inMughlai' }[name], head = 3.15, half = i === 3 ? w * .62 : 1.7, x = a - w / 2 + half / 2 + .12;
    k.box(w + .1, .3, .3, a, head - .22, -.2, 0x6d7878);
    if (shut) k.face(R.shutter, w, head - .2 - SILL, a, SILL, -.18).box(w, head - SILL, .08, a, SILL, -.24, 0x68736f);
    else k.face(R[print], w + .1, head - SILL, a, SILL, -1.62).box(w, .1, .5, a, SILL, -.2, STEP);
    if (i === 1 || i === 3) k.box(half, .92, .5, x, SILL, -.42, i === 1 ? 0x3b5878 : 0xe6e6de).box(half + .06, .05, .56, x, SILL + .92, -.42, 0xc9d3d6).face(R[print], half - .1, .6, x, SILL + .22, -.165);
    if (i === 3) k.box(.5, .75, .5, a + 1.2, SILL, -.3, 0xb7c9d6);
    // tyres piled at the kerb of the step, a jack and an air tank
    if (i === 0) { for (const [u, d, n] of [[-1.15, -.45, 5], [-.42, -.5, 3], [1.25, -.45, 4]]) for (let q = 0; q < n; q++) k.add(new THREE.TorusGeometry(.24, .1, 7, 16).rotateX(Math.PI / 2).translate(a + u + (q % 2) * .02, SILL + .1 + q * .19, d), 0x1b1c1e); k.add(new THREE.CylinderGeometry(.2, .2, .8, 12).rotateZ(Math.PI / 2).translate(a + .45, SILL + .38, -.7), 0xb0342c).box(.5, .18, .1, a + .45, SILL, -.7, FRAME); }
    // the kitchen's front: a steel counter, three pots on it, skewers over the coal tray
    if (i === 4) { k.box(2.1, .9, .6, a - .75, SILL, -.42, 0xb9bfc2).box(2.16, .05, .66, a - .75, SILL + .9, -.42, 0xdadfe1); for (const [u, r, h] of [[-1.5, .24, .3], [-.92, .2, .26], [-.42, .17, .22]]) k.cyl(r * .86, r, SILL + .95, SILL + .95 + h, a + u, -.42, 0xc8a765, 14).cyl(r + .02, r + .02, SILL + .95 + h, SILL + .97 + h, a + u, -.42, 0x8f7a4a, 14); k.box(.5, .16, .4, a + .02, SILL + .95, -.42, 0x2b2724); for (let q = 0; q < 6; q++) k.box(.02, .02, .56, a - .16 + q * .07, SILL + 1.13, -.42, q % 2 ? 0x9a4a2a : 0xb8bcbe); }
    for (const s of [-1, 1]) k.box(.07, head - SILL, .1, a + s * (w / 2 - .02), SILL, -.16, 0x59605f);
    k.box(w + .22, .98, .2, a, 3.2, .06, FRAME).face(R[name], w + .1, .88, a, 3.25, .165);
    if (!shut) k.box(1.1, .05, .06, a, 4.24, .42, 0xe9e9e4).box(.03, .03, .4, a, 4.24, .22, FRAME);   // a tube over the board
  });
  // a cloth awning over the tyre shop's step, sagging between its poles
  for (let i = 0; i < 6; i++) k.add(new THREE.BoxGeometry(.56, .03, 1.5).rotateX(.3).translate(-9.93 + (i - 2.5) * .56, 2.92, .72), i & 1 ? 0xe7e2d2 : 0x2f6aa3);
  for (const s of [-1, 1]) k.cyl(.02, .02, 0, 2.72, -9.93 + s * 1.62, 1.4, 0x6f7678, 6);
  // the way in under the name
  k.face(R.lobby, T1 - T0 - .3, 2.85, DOOR, SILL, -1.62).box(T1 - T0 + .1, .98, .24, DOOR, 3.2, .1, FRAME).face(R.name, T1 - T0, .9, DOOR, 3.24, .225);
  k.face(R.floors, 1.05, .8, T1 - .78, 1.5, -1.5).box(1.12, .87, .05, T1 - .78, 1.465, -1.53, FRAME);
  k.box(.42, .05, .42, T0 + .75, .8, -.5, 0x7a3130).box(.42, .5, .05, T0 + .75, .82, -.72, 0x7a3130);   // the guard's chair
  for (const [s, t] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(.04, .45, .04, T0 + .75 + s * .18, SILL, -.5 + t * .18, 0x54585a);
  // slabs: a thin one over the shops, then one under every white storey that stands out on the front and round the corners
  k.box(HW * 2 + .3, .16, .7, 0, GROUND_TOP - .02, .25, MINT_SHADE);
  for (let f = 1; f <= UP; f++) {
    const y = GROUND_TOP + f * FLOOR, out = f === UP ? .95 : .62, side = f === UP ? .5 : .32, h = f === UP ? .24 : .3;
    k.box(HW * 2 + side * 2, h, D + out, 0, y - h / 2, (out - D) / 2, f === 1 ? SHADE : WHITE).box(HW * 2 + side * 2 + .02, .05, .02, 0, y - h / 2, out + .005, 0xbdbab2);
  }
  // windows. First floor: three leaves behind bars. White storeys: wide glass in dark frames between white piers
  const groups = [[-9.55, 4.35], [-4.15, 4.35], [1.05, 2.9], [DOOR, 2.9], [9.95, 3.6]], piers = [-11.85, -6.85, -1.45, 3.05, 7.6, 11.85];
  for (const a of piers) k.box(.5, FLOOR - .1, .24, a, GROUND_TOP + .1, .1, MINT_SHADE).box(.5, ROOF - MINT_TOP - .2, .34, a, MINT_TOP + .1, .15, WHITE);
  for (let f = 0; f < UP; f++) {
    const y = GROUND_TOP + f * FLOOR, y0 = y + (f ? .82 : 1.42), h = f ? 1.95 : 1.36;
    groups.forEach(([a, w], q) => {
      const n = Math.round(w / 1.45);
      k.box(w + .16, .09, .26, a, y0 - .09, .1, f ? SHADE : CONCRETE).box(w + .16, .09, .2, a, y0 + h, .06, f ? FRAME : CONCRETE);
      if (!f) k.box(w + .5, .1, .62, a, y0 + h + .12, .24, MINT_SHADE);
      for (const s of [-1, 1]) k.box(.09, h, .2, a + s * (w / 2 + .04), y0, .06, f ? FRAME : MINT);
      for (let i = 0; i < n; i++) win.face(R['win' + (i * 3 + f * 5 + q * 7) % 4], w / n - .03, h, a + (i - (n - 1) / 2) * w / n, y0, .02);
      if (f) for (let i = 1; i < n; i++) k.box(.07, h, .1, a + (i - n / 2) * w / n, y0, .06, FRAME);
      else { for (let i = 0; i <= w / .16; i++) k.box(.018, h, .018, a - w / 2 + i * .16, y0, .14, 0x4b5653); for (const v of [.02, .5, .98]) k.box(w, .025, .025, a, y0 + h * v - .01, .14, 0x4b5653); }
      if (!f && q > 2) wall.face([R.mint[0], R.mint[1] + .1, R.mint[2], R.mint[3]], w + .4, 1.2, a, y + .1, .012);
    });
  }
  // boards: the company of the first floor, two smaller ones above
  k.box(OFFICE[0] + .16, OFFICE[1] + .14, .16, -4.6, GROUND_TOP + .16, .42, TRIM).face(R.office, OFFICE[0], OFFICE[1], -4.6, GROUND_TOP + .23, .51);
  k.box(3.3, .72, .1, -4.15, MINT_TOP + .16, .36, FRAME).face(R.tax, 3.2, .64, -4.15, MINT_TOP + .2, .42);
  k.box(2.6, .62, .06, 9.95, MINT_TOP + FLOOR + .17, .34, FRAME).face(R.let, 2.52, .56, 9.95, MINT_TOP + FLOOR + .2, .38);
  // outdoor units on brackets with their pipes, the supply cables down the wall, a drain
  for (const [a, y] of [[-6.85, 8.1], [-1.45, 8.1], [-6.85, 11.35], [7.6, 11.35], [-1.45, 14.5]]) k.box(.84, .57, .32, a, y, .52, 0xdcdad2).add(new THREE.CylinderGeometry(.21, .21, .02, 14).rotateX(Math.PI / 2).translate(a - .1, y + .28, .685), 0x4a4e50).box(.04, .06, .3, a - .3, y - .06, .48, FRAME).box(.04, .06, .3, a + .3, y - .06, .48, FRAME);
  for (const [a, h] of [[3.05, 3.1], [2.95, 3.1]]) k.box(.035, h, .035, a, GROUND_TOP, .24, 0x24282a);
  k.box(.5, .7, .2, 3.35, 2.2, .1, 0x7d8588).cyl(.055, .055, 0, ROOF - .2, HW + .08, -1.9, 0x8b8f90, 8).cyl(.055, .055, 0, ROOF - .2, -HW - .08, -1.9, 0x8b8f90, 8);
  // flanks: the paint in two lengths, small windows under hoods
  for (const s of [-1, 1]) for (const d of [-D * .25, -D * .75]) { const o = { ry: s * Math.PI / 2 }, x = s * (HW + .012); wall.face(R.mint, D / 2 - .1, MINT_TOP - .15, x, .02, d - .05, o); for (let f = 1; f < UP; f++) wall.face(R.white, D / 2 - .1, FLOOR - .3, x, GROUND_TOP + f * FLOOR + .15, d - .05, o); }
  for (let f = 0; f < UP; f++) for (const s of [-1, 1]) for (const d of [-5, -10, -15]) {
    const y = GROUND_TOP + f * FLOOR + 1;
    k.box(.1, 1.3, 1.4, s * (HW + .01), y, d, FRAME); if (!f) k.box(.5, .07, 1.7, s * (HW + .22), y + 1.36, d, CONCRETE);
    win.face(R['win' + (f + 3 + (d < -8 ? 2 : 0)) % 4], 1.28, 1.18, s * (HW + .07), y + .06, d, { ry: s * Math.PI / 2 });
  }
  // roof: a pink wash, a pipe rail between low piers, stair room, tanks, starter bars nobody cut
  k.box(HW * 2 - .3, .05, D - .4, 0, ROOF + .12, -D / 2 - .05, PINK);
  const top = ROOF + .12, L = HW - .2, back = -D + .3, front = .45;
  for (let i = 0; i <= 6; i++) for (const d of [front, back]) k.box(.3, i % 2 ? .3 : .62, .3, -L + i * L / 3, top, d, WHITE).box(.045, 1.1, .045, -L + i * L / 3, top, d, RAIL);
  for (const s of [-1, 1]) for (let i = 1; i < 5; i++) k.box(.045, 1.1, .045, s * L, top, front + (back - front) * i / 5, RAIL);
  for (const v of [.45, .78, 1.1]) { for (const d of [front, back]) k.box(L * 2, .045, .045, 0, top + v, d, RAIL); for (const s of [-1, 1]) k.box(.045, .045, front - back, s * L, top + v, (front + back) / 2, RAIL); }
  k.box(3.4, 2.6, 4.2, DOOR, ROOF, -5.4, WHITE).box(3.8, .14, 4.6, DOOR, ROOF + 2.6, -5.4, SHADE).box(.06, 2, .9, DOOR - 1.72, ROOF + .1, -5, 0x5b4636);
  for (const [a, d] of [[-8.6, -13.6], [-6.8, -13.7], [DOOR, -5.4]]) { const y = a > 0 ? ROOF + 2.74 : ROOF + .6; if (a < 0) k.box(1.5, .6, 1.5, a, ROOF, d, SHADE); k.cyl(.68, .68, y, y + 1.35, a, d, 0x1c1d1e, 16).cyl(.68, .3, y + 1.35, y + 1.6, a, d, 0x1c1d1e, 16); }
  for (const [a, h] of [[-10.6, .5], [-9.8, .42], [8.8, .46]]) { k.cyl(.17, .22, top, top + .3, a, -.35, 0x9a5638, 10); for (let q = 0; q < 7; q++) k.ball(.14, a + Math.sin(q * 2.4) * .16, top + .36 + h * (q / 7), -.35 + Math.cos(q * 2.4) * .16, q % 2 ? 0x3f6b35 : 0x557f3e); }   // pots
  // the generator in its box at the west end of the forecourt
  k.box(.8, .16, 1.0, 11.45, 0, 1.4, FRAME).box(.8, 1.05, 1, 11.45, .14, 1.4, 0x3e6b4a).box(.6, .5, .02, 11.45, .5, 1.91, 0x2b2f2e).cyl(.035, .035, 1.1, 2.5, 11.7, 1.1, 0x4a4e50, 8);
  windows.push(...win.print); walls.push(...wall.print);
  return k;
}
function farView(R) {
  const k = new LandmarkKit().box(HW * 2, MINT_TOP, D - .1, 0, 0, -D / 2 - .05, MINT).box(HW * 2, ROOF - MINT_TOP, D - .1, 0, MINT_TOP, -D / 2 - .05, WHITE).box(HW * 2 - .4, .06, D - .5, 0, ROOF + .1, -D / 2, PINK)
    .box(3.4, 2.7, 4.2, DOOR, ROOF, -5.4, WHITE).box(24, 2.8, .1, 0, .36, .02, 0x4b463e).box(HW * 2, 1.1, .05, 0, ROOF + .1, .45, 0xb9bcbc);
  for (let f = 1; f <= UP; f++) k.box(HW * 2 + .8, .28, D + .7, 0, GROUND_TOP + f * FLOOR - .14, (.7 - D) / 2, WHITE);
  for (const [name, a] of SHOPS) k.face(R[name], 3.5, .9, a, 3.22, .1);
  for (let f = 0; f < UP; f++) for (const [a, w] of [[-9.55, 4.35], [-4.15, 4.35], [1.05, 2.9], [DOOR, 2.9], [9.95, 3.6]]) k.face(R.win2, w, f ? 1.95 : 1.36, a, GROUND_TOP + f * FLOOR + (f ? .82 : 1.42), .03);
  return k.face(R.office, ...OFFICE, -4.6, GROUND_TOP + .23, .3).face(R.name, T1 - T0, .9, DOOR, 3.24, .2);
}

// The gate of the drive between the arcade and the clothes store: a dark portal with a line of light under its beam,
// stone pillars, two leaves of upright bars over cut metal, a small door in the right one. Returns [solid, printed].
function gateway(R) {
  const k = new LandmarkKit(), { a0, a1, d } = GATE, DARK = 0x232529, BRASS = 0xb98c45, P = .62, w0 = a0 + P, w1 = a1 - P, mid = (a0 + a1) / 2, H = 2.75;
  for (const [a, s] of [[a0 + P / 2, 1], [a1 - P / 2, -1]]) {
    k.box(P, 3.55, .7, a, -.3, d, DARK).face(R.stone, P - .06, 2.9, a, .12, d + .356).face(R.stone, .64, 2.9, a + s * (P / 2 + .006), .12, d, { ry: s * Math.PI / 2 }).box(P + .06, .12, .78, a, -.02, d, 0x55585b);
    k.box(.12, .5, .1, a, 1.75, d + .4, DARK).face(R.glow, .07, .42, a, 1.79, d + .455);   // the lamp on the pillar
  }
  k.box(a1 - a0 + .1, .5, .95, mid, 3.25, d + .06, DARK).box(a1 - a0 + .14, .05, 1, mid, 3.75, d + .06, BRASS).face(R.glow, w1 - w0, .05, mid, 3.2, d + .5).box(w1 - w0, .06, .5, mid, 3.19, d + .2, DARK);
  for (let i = 0; i < 9; i++) k.box(.05, .34, .05, w0 + .2 + i * (w1 - w0 - .4) / 8, 3.33, d + .55, BRASS);
  const lw = (w1 - w0) / 2;
  for (const s of [-1, 1]) {
    const a = mid + s * lw / 2, w = lw - .05;
    for (const [y, h] of [[.08, .09], [1.02, .06], [H - .08, .08]]) k.box(w, h, .07, a, y, d, DARK);
    for (const e of [-1, 1]) k.box(.07, H - .08, .08, a + e * (w / 2 - .035), .08, d, DARK);
    k.face(R.leaf, w - .14, .85, a, .17, d + .015).box(w - .14, .85, .02, a, .17, d - .005, DARK);
    for (let i = 1; i < 15; i++) k.box(.035, H - 1.16, .05, a - w / 2 + i * w / 15, 1.08, d, i % 5 ? DARK : BRASS);
    k.box(.05, .9, .06, mid + s * .14, 1.2, d + .1, BRASS); for (const y of [1.25, 2.02]) k.box(.03, .03, .1, mid + s * .14, y, d + .05, BRASS);
  }
  // the drive: pavers, a low bed on either side, a white wall at the far end
  k.box(a1 - a0 - .02, .5, 17.6, mid, -.44, -7.6, 0x9a948a).box(a1 - a0 - .02, .52, .12, mid, -.44, 1.2, 0x7d786f);
  for (let i = 0; i < 16; i++) k.box(a1 - a0 - .1, .012, .03, mid, .055, 1 - i * 1.05, 0x6f6a62);
  for (const [a, s] of [[a0 + .3, 1], [a1 - .3, -1]]) { k.box(.5, .32, 13.4, a, 0, -8.6, 0xd8d5cc); for (let i = 0; i < 26; i++) k.ball(.24 + (i * 7 % 5) * .03, a + s * ((i % 3) - 1) * .07, .5 + (i * 5 % 4) * .06, -2.2 - i * .5, [0x3d6a34, 0x4c7a3b, 0x35602f][i % 3]); }
  k.box(a1 - a0, 2.4, .2, mid, 0, -16.2, WHITE).box(a1 - a0, .1, .3, mid, 2.4, -16.2, SHADE);
  return [k.solid, k.print];
}
// strips of red and orange cloth with a gold edge, wound round the trunk
function cloth() {
  const k = new LandmarkKit();
  for (let i = 0; i < 7; i++) k.add(new THREE.CylinderGeometry(.335 - i * .006, .35 - i * .006, .15, 14, 1, true).rotateZ((i % 3 - 1) * .05).translate(FIG.a, .75 + i * .12, FIG.d), [0x8e1b22, 0xa8351f, 0x861828][i % 3]).add(new THREE.CylinderGeometry(.345 - i * .006, .345 - i * .006, .014, 14, 1, true).translate(FIG.a, .81 + i * .12, FIG.d), 0xb98a35);
  return k.solid;
}

export function dighaGate93(scene, W, terrain, solid) {
  const F = ARCADE, y = terrain.at(F.x, F.z), P = sheet(), R = P.regions, windows = [], walls = [];
  const print = P.material; print.emissive.set(0xffffff); print.emissiveMap = P.map; print.emissiveIntensity = 0;
  const plaster = new THREE.MeshStandardMaterial({ map: P.map, roughness: .9 });
  const glass = new THREE.MeshStandardMaterial({ map: P.map, roughness: .16, metalness: .25, envMapIntensity: 1.1, emissive: 0xffe2b0, emissiveMap: P.map, emissiveIntensity: 0 });
  W.nightSet?.push((n) => { print.emissiveIntensity = .7 * n; glass.emissiveIntensity = .5 * n; });
  placeLandmark(scene, { solid, print, glass }, 'Opposite Gate No. 93', building(R, windows, walls), farView(R), F, y, { swap: 330, range: 2600 });
  placeParts(scene, { name: 'Opposite Gate No. 93, windows', F, y, groups: [[windows, glass], [walls, plaster]], range: 330 });
  placeParts(scene, { name: 'The gate beside Shah Arcade', F, y, groups: gateway(R).map((list, i) => [list, [solid, print][i]]), range: 420 });
  const box = (a, d, hw, hl, h) => { const [x, z] = F.at(a, d); W.addOBB(x, z, hw, hl, F.yaw, y - .3, h + .3); };
  box(0, -D / 2 - .05, HW, D / 2 + .1, ROOF); box(11.45, 1.4, .4, .5, 1.2);
  for (const s of [-1, 1]) box(-9.93 + s * 1.62, 1.4, .05, .05, 2.7);
  const mid = (GATE.a0 + GATE.a1) / 2, half = (GATE.a1 - GATE.a0) / 2;
  box(mid, GATE.d, half, .3, 4); box(mid, -16.2, half, .2, 2.6);
  takeGround(W, F, mid, -8, half - .2, 8.6, .1); for (let d = 1; d < 5; d += 1.3) for (const a of [-1.4, 0, 1.4]) holdFrontage(W, ...F.at(mid + a, d));
  // the old fig before the entrance, its trunk wrapped in red cloth, and the green behind the gate
  if (W.streetCls(...F.at(FIG.a, FIG.d), 1) < 0) { plantTree(W, terrain, ...F.at(FIG.a, FIG.d), .92, 0, [.7, .84, .62]); placeParts(scene, { name: 'cloth round the fig', F, y, groups: [[cloth(), roundMaterial()]], range: 160 }); }
  for (const [a, d, size] of [[mid - 1.3, -12.6, .42], [mid + 1.2, -14.2, .5]]) plantTree(W, terrain, ...F.at(a, d), size, 1);
  takeGround(W, F, 0, -D / 2 + .6, HW, D / 2 + .7, .1);
  for (let a = T0 - .6; a <= T1 + .6; a += 1.4) for (const d of [3, 4.6, 6]) holdFrontage(W, ...F.at(a, d));   // no handcart before the way in
  const door = F.at(DOOR, 1.5), round = (v) => Math.round(v * 100) / 100;
  return { office: door.map(round), y, faces: round(F.yaw) };
}
