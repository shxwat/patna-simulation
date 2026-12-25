// The printed sheet of Kurji Chowk (kurji-chowk.js): windows, shop fronts, boards and road signs, one texture for all.
// Every shop word on it is a plain word for the trade (sweets, cloth, tyres): no real shop, firm or person is named.
import * as THREE from 'three';
import { printSheet } from './kurji-kit.js';

const DEVA = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif', LATIN = 'Arial,sans-serif';

export function chowkSheet() {
  const W = 2048, H = 3120;
  const P = printSheet(W, H, (g, cell) => {
    let cx = 0, cy = 0, row = 0;
    // left to right, shelf by shelf
    const put = (name, w, h, draw) => { if (cx + w > W) { cx = 0; cy += row + 4; row = 0; } cell(name, cx, cy, w, h, draw); cx += w + 4; row = Math.max(row, h); };
    const fill = (c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const text = (s, x, y, px, color, max, font = DEVA, weight = 800) => { g.font = `${weight} ${px}px ${font}`; g.fillStyle = color; g.fillText(s, x, y, max); };
    const rnd = (n) => { const v = Math.sin(n * 91.7) * 43758.5; return v - Math.floor(v); };
    const grime = (w, h, k = .25) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, `rgba(40,34,26,${k})`); f.addColorStop(.25, 'rgba(40,34,26,0)'); f.addColorStop(.8, 'rgba(70,58,40,0)'); f.addColorStop(1, `rgba(80,66,46,${k})`); g.fillStyle = f; g.fillRect(0, 0, w, h); };
    // Lit goods behind glass. Cloth: folded stacks, a rail of hanging garments, dummies; else rows of small boxes.
    const DYE = ['#7d2436', '#a8572f', '#c39a4e', '#38566e', '#5b6f4a', '#8d8577', '#d8cfbd', '#4a3a55', '#b98a86', '#2e4a48', '#96323c', '#c9bda6', '#6d7f92', '#3a332f', '#b6783a', '#e4ddce'], dye = (n) => DYE[Math.floor(rnd(n) * DYE.length)];
    const shelves = (x, y, w, h, back, seed, cloth) => {
      fill(back, x, y, w, h);
      const rows = cloth ? 2 : Math.max(3, Math.round(h / 34)), tall = h / rows;
      for (let j = 0; j < rows; j++) {
        const foot = y + tall * (j + 1) - 3;
        if (cloth && (j + seed) % 2) { fill('#8d8f8c', x + 4, foot - tall * .84, w - 8, 2); for (let u = x + 5, i = 0; u < x + w - 6; i++) { const a = 2.5 + rnd(seed + i) * 3.5, b = tall * (.55 + .22 * rnd(seed + i * 5)); fill(dye(seed + Math.floor(i / 4) * 3 + (i % 4 ? 0 : 1)), u, foot - tall * .82, a, b); fill('rgba(0,0,0,.22)', u + a - 1, foot - tall * .82, 1, b); u += a + .4; } }
        else if (cloth) for (let u = x + 5, i = 0; u < x + w - 16; u += 19, i++) for (let k = 0, n = 5 + Math.floor(rnd(seed + i) * 6); k < n; k++) { fill(dye(seed + i * 7 + k), u, foot - 4 - k * 4.4, 16, 3.8); }
        else for (let u = x + 3, i = 0; u < x + w - 7; i++) { const a = 5 + rnd(seed + i + j * 17) * 7, b = tall * (.42 + .36 * rnd(seed + i * 3 + j)); fill(dye(seed + Math.floor(i / 3) * 5 + j), u, foot - b, a, b); fill('rgba(255,255,255,.35)', u + 1.5, foot - b * .7, a - 3, b * .22); u += a + 1.4; }
        fill('rgba(236,234,224,.9)', x, foot, w, 2.4); fill('rgba(0,0,0,.25)', x, foot + 2.4, w, 3);
      }
      if (cloth) for (let u = x + 30, i = 0; u < x + w - 20; u += 58, i++) { const t = y + h * .3, c = dye(seed * 3 + i * 5); g.fillStyle = '#d9c4ac'; g.beginPath(); g.ellipse(u, t - 6, 4.5, 6, 0, 0, 7); g.fill(); g.fillStyle = c; g.beginPath(); g.moveTo(u - 5, t); g.quadraticCurveTo(u - 13, t + 4, u - 12, t + h * .16); g.lineTo(u - 9, t + h * .26); g.lineTo(u - 12, y + h - 6); g.lineTo(u + 12, y + h - 6); g.lineTo(u + 9, t + h * .26); g.lineTo(u + 12, t + h * .16); g.quadraticCurveTo(u + 13, t + 4, u + 5, t); g.fill(); fill('rgba(0,0,0,.18)', u + 3, t + 6, 5, y + h - t - 14); }
      const glow = g.createLinearGradient(0, y, 0, y + h); glow.addColorStop(0, 'rgba(255,250,232,.42)'); glow.addColorStop(.4, 'rgba(255,250,232,0)'); glow.addColorStop(1, 'rgba(24,20,16,.5)'); g.fillStyle = glow; g.fillRect(x, y, w, h);
      for (let u = x + 14; u < x + w - 16; u += 38) fill('rgba(255,253,242,.95)', u, y + 3, 18, 3.5);
    };
    const window = (frame, wall) => (w, h) => {
      fill(frame, 0, 0, w, h); fill('#232b2e', 9, 9, w - 18, h - 18);
      for (let i = 0; i < 3; i++) { const x = 9 + i * (w - 18) / 3; fill(i === 1 ? '#39474b' : '#2c383c', x + 3, 12, (w - 18) / 3 - 6, h - 24); fill('rgba(190,205,205,.16)', x + 7, 14, 12, h * .6); }
      fill(frame, 9 + (w - 18) / 3 - 3, 9, 6, h - 18); fill(frame, 9 + (w - 18) * 2 / 3 - 3, 9, 6, h - 18); fill(frame, 9, h * .3, w - 18, 5);
      g.fillStyle = wall; for (let x = 14; x < w - 10; x += 11) g.fillRect(x, 9, 1.7, h - 18);
    };
    put('window', 190, 170, window('#e8e8e0', 'rgba(225,225,215,.6)'));
    put('windowBlue', 190, 170, window('#cfd2cc', 'rgba(70,80,90,.8)'));
    put('windowLit', 190, 170, (w, h) => { window('#e8e8e0', 'rgba(60,60,60,.5)')(w, h); fill('rgba(226,196,146,.62)', 12, 12, w - 24, h - 24); fill('rgba(200,90,70,.55)', 12, 12, 34, h - 24); fill('rgba(200,90,70,.55)', w - 46, 12, 34, h - 24); g.fillStyle = '#5a4a38'; for (let x = 14; x < w - 10; x += 11) g.fillRect(x, 9, 1.7, h - 18); });
    put('door', 130, 230, (w, h) => { fill('#1f2224', 0, 0, w, h); fill('#6b4a2e', w * .12, h * .06, w * .42, h * .94); fill('#5a3d26', w * .16, h * .12, w * .34, h * .36); fill('#5a3d26', w * .16, h * .54, w * .34, h * .4); fill('#39464a', w * .6, h * .12, w * .32, h * .5); g.fillStyle = 'rgba(210,210,200,.5)'; for (let x = w * .6; x < w * .92; x += 8) g.fillRect(x, h * .12, 1.6, h * .5); });
    put('shutter', 200, 200, (w, h) => { fill('#72838a', 0, 0, w, h); for (let y = 0; y < h; y += 8) { fill('rgba(26,34,38,.42)', 0, y, w, 2.5); fill('rgba(230,238,240,.12)', 0, y + 3, w, 2); } fill('#3b4346', w * .45, h - 16, w * .1, 8); grime(w, h, .3); });
    // open shops of the corner block and the low row
    put('phone', 300, 200, (w, h) => { shelves(0, 0, w, h, '#b4bbbd', 3, false); fill('#dfe6ea', 0, h * .66, w, h * .34); fill('#2b6fb0', 0, h * .66, w, 9); });
    put('eye', 300, 200, (w, h) => { shelves(0, 0, w, h, '#c3bdac', 11, false); fill('#efe9d8', 0, h * .7, w, h * .3); fill('#b4362e', 0, h * .7, w, 7); });
    put('hosiery', 300, 200, (w, h) => shelves(0, 0, w, h, '#c6c0b2', 23, true));
    put('sweets', 300, 200, (w, h) => { fill('#3a2418', 0, 0, w, h); shelves(0, 0, w, h * .42, '#4b2c1c', 31, false); fill('#ddd6c4', 0, h * .5, w, h * .5); fill('#f6ecd0', 6, h * .54, w - 12, h * .24); for (let j = 0; j < 2; j++) for (let x = 14; x < w - 14; x += 21) { g.fillStyle = ['#e8a02c', '#f1e2b8', '#c8642a', '#efd28a', '#d9861f'][Math.floor(x / 21 + j) % 5]; g.beginPath(); g.arc(x + j * 8, h * (.61 + j * .1), 8, 0, 7); g.fill(); } fill('#b9b2a2', 0, h * .84, w, h * .16); });
    put('kitchen', 300, 200, (w, h) => {
      fill('#8d7a5c', 0, 0, w, h); g.fillStyle = 'rgba(60,44,28,.35)'; for (let x = 0; x < w; x += 22) g.fillRect(x, 0, 1.4, h); for (let y = 0; y < h; y += 16) g.fillRect(0, y, w, 1.4);
      fill('#5a1f1c', 14, 14, 96, 70); for (let i = 0; i < 6; i++) { fill('#ecd9a0', 20, 21 + i * 10, 40 + rnd(i) * 20, 3.4); fill('#ecd9a0', 90, 21 + i * 10, 13, 3.4); }
      for (const [x, c] of [[150, '#4a3b30'], [212, '#394650'], [262, '#5b3a32']]) { fill(c, x - 11, h * .32, 22, h * .4); g.fillStyle = '#8a5f43'; g.beginPath(); g.ellipse(x, h * .26, 7, 9, 0, 0, 7); g.fill(); }
      fill('#b9b6ab', 0, h * .58, w, 7); fill('#6e6a60', 0, h * .61, w, h * .39); fill('rgba(240,226,190,.85)', 10, h * .64, w * .52, h * .2);
      for (let j = 0; j < 2; j++) for (let x = 18; x < w * .54; x += 13) { g.fillStyle = ['#c98a34', '#e6cf96', '#a8602c', '#dcb25c'][Math.floor(x / 13 + j) % 4]; g.beginPath(); g.arc(x + j * 5, h * (.71 + j * .09), 5, 0, 7); g.fill(); }
      g.fillStyle = '#33302c'; g.beginPath(); g.ellipse(w * .78, h * .585, 36, 9, 0, 0, 7); g.fill(); g.fillStyle = '#c4923e'; g.beginPath(); g.ellipse(w * .78, h * .58, 28, 5, 0, 0, 7); g.fill();
      const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, 'rgba(20,12,8,.45)'); f.addColorStop(.3, 'rgba(20,12,8,.05)'); f.addColorStop(1, 'rgba(20,12,8,.5)'); g.fillStyle = f; g.fillRect(0, 0, w, h); for (const x of [70, 180, 250]) { g.fillStyle = '#fff4cf'; g.beginPath(); g.arc(x, 9, 5, 0, 7); g.fill(); } });
    // The Patliputra road. What hangs and lies on the back and side walls of the shops, drawn dark: the light of the tubes
    // is in the colour of the corners (kurji-chowk-shops.js), so that a wall is bright under the ceiling and dim at the floor.
    const goods = (back, wood, seed, kind) => (w, h) => {
      fill(back, 0, 0, w, h);
      const rows = kind === 'cloth' ? 3 : kind === 'shoe' ? 5 : 6, tall = h / rows, bays = 5;
      for (let j = 0; j < rows; j++) for (let b = 0; b < bays; b++) {
        const x0 = b * w / bays + 4, x1 = (b + 1) * w / bays - 4, foot = (j + 1) * tall - 4, n = seed + j * 31 + b * 7;
        fill('rgba(0,0,0,.34)', x0, foot - tall + 6, x1 - x0, tall * .3);
        if (kind === 'cloth' && (j + b) % 3 !== 2) { fill('#777a78', x0, foot - tall * .86, x1 - x0, 1.6); for (let u = x0 + 2, i = 0; u < x1 - 5; i++) { const a = 3 + rnd(n + i) * 3, l = tall * (.5 + .22 * rnd(n + i * 3)); fill(dye(n + Math.floor(i / 3)), u, foot - tall * .84, a, l); fill('rgba(0,0,0,.35)', u + a - 1.2, foot - tall * .84, 1.2, l); u += a + .5; } }
        else if (kind === 'cloth') for (let u = x0 + 2, i = 0; u < x1 - 14; u += 19, i++) for (let k = 0, m = 5 + Math.floor(rnd(n + i) * 6); k < m; k++) { fill(dye(n + i * 5 + k), u, foot - 4 - k * 4, 16, 3.4); fill('rgba(0,0,0,.3)', u, foot - 1.4 - k * 4, 16, .9); }
        else if (kind === 'shoe') for (let u = x0 + 3, i = 0; u < x1 - 13; u += 17, i++) { g.fillStyle = dye(n + i * 3); g.beginPath(); g.moveTo(u, foot); g.lineTo(u, foot - 8); g.quadraticCurveTo(u + 4, foot - 9, u + 6, foot - 5); g.quadraticCurveTo(u + 13, foot - 4, u + 13, foot); g.fill(); fill('#d8d4c8', u, foot - 1.4, 13, 1.4); }
        else if (kind === 'pots') for (let u = x0 + 9, i = 0; u < x1 - 6; i++) { const q = 5 + rnd(n + i) * 6; if ((i + j) % 3) { g.fillStyle = ['#a9adae', '#8f9496', '#a5834a', '#9a9ea0'][(i + b) % 4]; g.beginPath(); g.ellipse(u, foot - q, q, q * .92, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(20,20,20,.5)'; g.lineWidth = 1.2; g.stroke(); g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(u - q * .4, foot - q * 1.5, q * .3, q * .7); } else for (let e = 0; e < 4; e++) { fill(['#9b9fa0', '#3f6f97', '#8d3f38', '#b5b8b8'][(i + b) % 4], u - q, foot - 5 - e * 5, q * 2, 4); fill('rgba(0,0,0,.35)', u - q, foot - 1.6 - e * 5, q * 2, 1.2); } u += q * 2 + 2; }
        else for (let u = x0 + 2, i = 0; u < x1 - 9; i++) { const a = Math.min(x1 - u, 9 + rnd(n + i) * 15), l = tall * (.3 + .42 * rnd(n + i * 3)); fill(dye(n + i * 3), u, foot - l, a, l); fill('rgba(240,238,228,.55)', u + a * .16, foot - l * .74, a * .68, l * .34); fill(dye(n + i * 7), u + a * .25, foot - l * .64, a * .5, 2); fill('rgba(0,0,0,.3)', u + a - .8, foot - l, .8, l); u += a + 1; }
        fill(wood, x0 - 4, foot, x1 - x0 + 8, 2.6); fill('rgba(0,0,0,.45)', x0 - 4, foot + 2.6, x1 - x0 + 8, 3); fill(wood, x0 - 5, foot - tall, 2.4, tall);
      }
    };
    put('rackPots', 500, 230, goods('#4a4338', '#7d6b52', 61, 'pots')); put('rackCloth', 500, 230, goods('#5a5148', '#8c7a60', 41, 'cloth')); put('rackBox', 500, 230, goods('#4c555a', '#a9aeb0', 73, 'box')); put('rackShoe', 500, 230, goods('#5c4a42', '#b29a7c', 89, 'shoe')); put('rackDrug', 500, 230, goods('#56604f', '#b8b4a2', 107, 'box'));
    const name = (bg, fg, s, sub, edge = null, font = DEVA) => (w, h) => { fill(bg, 0, 0, w, h); if (edge) { g.strokeStyle = edge; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12); } text(s, w / 2, h * (sub ? .4 : .54), h * (sub ? .5 : .6), fg, w - 60, font); if (sub) text(sub, w / 2, h * .8, h * .2, fg, w - 80); };
    put('sVastra', 640, 100, name('#131418', '#f4f1e6', 'वस्त्र भंडार', 'साड़ी · सूट · लहंगा')); put('sFamily', 640, 100, name('#a8175f', '#fbf3f4', 'फैमिली शॉप', '')); put('sMobile', 640, 100, name('#123f86', '#eef3f8', 'मोबाइल गैलरी', 'मोबाइल · लैपटॉप · रिपेयर'));
    put('sShoe', 640, 100, name('#8d1a1c', '#f5dfae', 'जूता घर', 'चप्पल · बैग · बेल्ट', '#c9a25a')); put('sPots', 640, 100, (w, h) => { name('#c9bf9f', '#7a2620', 'बर्तन भंडार', 'स्टील · पीतल · बाल्टी')(w, h); grime(w, h, .5); g.fillStyle = 'rgba(104,66,34,.5)'; for (let i = 0; i < 26; i++) g.fillRect(rnd(i) * w, rnd(i + 40) * h, 3 + rnd(i + 80) * 12, 2 + rnd(i + 9) * 7); });
    put('sDrug', 640, 100, (w, h) => { name('#1c6b45', '#eceadb', 'दवा दुकान · किराना', '')(w, h); grime(w, h, .4); });
    put('blade', 90, 420, (w, h) => { fill('#0f3672', 0, 0, w, h); g.strokeStyle = '#dfe7ef'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10); 'MOBILE'.split('').forEach((c, i) => text(c, w / 2, 44 + i * 66, 58, '#f0f4f8', w, LATIN, 900)); });
    // printed cloths over the first floor of the family shop: a sari on its hanger, folded cloth, no face
    // two of them, a woman's kurta and a man's shirt on their hangers
    const flex = (c0, c1, cloth, trim, one, two, three, shirt) => (w, h) => {
      const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, c0); f.addColorStop(1, c1); g.fillStyle = f; g.fillRect(0, 0, w, h); g.strokeStyle = '#cfcabd'; g.lineWidth = 4; g.beginPath(); g.moveTo(102, 26); g.lineTo(102, 40); g.lineTo(62, 58); g.moveTo(102, 40); g.lineTo(142, 58); g.stroke();
      const foot = shirt ? 214 : 280, hem = shirt ? 50 : 66; g.fillStyle = cloth; g.beginPath(); g.moveTo(84, 48); g.lineTo(60, 58); g.lineTo(18, 132); g.lineTo(42, 146); g.lineTo(62, 112); g.lineTo(102 - hem, foot); g.lineTo(102 + hem, foot); g.lineTo(142, 112); g.lineTo(162, 146); g.lineTo(186, 132); g.lineTo(144, 58); g.lineTo(120, 48); g.quadraticCurveTo(102, 74, 84, 48); g.fill();
      g.strokeStyle = trim; g.lineWidth = 5; g.beginPath(); g.moveTo(102, 62); g.lineTo(102, shirt ? foot : 142); g.moveTo(104 - hem, foot - 6); g.lineTo(100 + hem, foot - 6); g.stroke(); g.fillStyle = 'rgba(0,0,0,.14)'; for (let i = 0; i < 5; i++) g.fillRect(70 + i * 15, 118 + i * 5, 3, foot - 130 - i * 5);
      text(one, w * .72, 70, 48, '#f3e6cc', w * .48); text(two, w * .72, 150, 70, '#f1d48c', w * .46); text(three, w * .72, 232, 36, '#f1ece0', w * .46); grime(w, h, .35); };
    put('flex', 420, 300, flex('#4d1c38', '#8e4a66', '#c9a77a', '#6d2230', 'नई', 'कुर्ती', 'हर नाप में', false)); put('flex2', 420, 300, flex('#22384a', '#5a7c8c', '#d5d2c6', '#3c4a60', 'शादी', 'सेल', 'नया स्टॉक', true));
    put('fairy', 256, 256, (w, h) => { g.clearRect(0, 0, w, h); for (let x = 4; x < w; x += 16) for (let y = 3 + (x % 5) * 3; y < h; y += 14) fill('#fff6da', x, y, 3, 3); });
    // bills pasted one over the other, the edges torn
    put('bills', 330, 170, (w, h) => { g.clearRect(0, 0, w, h); const paper = ['#d8cfae', '#c9bb4c', '#b8c4cc', '#d3b2a4', '#cfd0c4', '#a9b98c']; for (let i = 0; i < 15; i++) { const x = rnd(i) * (w - 78) + 6, y = rnd(i + 30) * (h - 84) + 8, a = 46 + rnd(i + 7) * 26, b = 56 + rnd(i + 5) * 20; g.save(); g.translate(x + a / 2, y + b / 2); g.rotate((rnd(i + 60) - .5) * .16); g.fillStyle = paper[i % 6]; g.beginPath(); g.moveTo(-a / 2, -b / 2 + 3); for (let q = 1; q <= 6; q++) g.lineTo(-a / 2 + q * a / 6, -b / 2 + rnd(i * 7 + q) * 6); g.lineTo(a / 2 - rnd(i) * 5, b / 2 - rnd(i + 3) * 12); g.lineTo(-a / 2 + rnd(i + 9) * 6, b / 2); g.fill(); g.fillStyle = ['#8a2a26', '#2b3f73', '#2b2b28'][i % 3]; g.fillRect(-a * .38, -b * .34, a * .76, b * .17); g.fillStyle = 'rgba(40,40,40,.6)'; for (let q = 0; q < 5; q++) g.fillRect(-a * .36, -b * .06 + q * 6, a * (.4 + .32 * rnd(q + i)), 2); g.restore(); } });
    put('brick', 256, 180, (w, h) => { fill('#7b756a', 0, 0, w, h); for (let y = 0, j = 0; y < h; y += 10, j++) for (let x = -(j % 2) * 14; x < w; x += 28) { g.fillStyle = ['#8a4a34', '#96553c', '#7d4230', '#9a5f45', '#874b38'][Math.floor(rnd(x * 3 + j * 17) * 5)]; g.fillRect(x + 1, y + 1, 26, 8); } grime(w, h, .35); });
    put('blank', 24, 24, (w, h) => fill('#ffffff', 0, 0, w, h));
    // What age does to a wall and to the ground, seen through: rain runs from an edge, splashed mud at the foot, black mould
    // round a leak, lost paving with earth in the hole.
    put('runs', 512, 300, (w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 150; i++) { const x = rnd(i + 200) * w, l = h * (.12 + .86 * rnd(i + 300) ** 2.2), a = 2 + rnd(i + 400) * 13, f = g.createLinearGradient(0, 0, 0, l), k = .1 + .2 * rnd(i + 500); f.addColorStop(0, `rgba(30,28,24,${k})`); f.addColorStop(.35, `rgba(38,35,29,${k * .7})`); f.addColorStop(1, 'rgba(48,44,36,0)'); g.fillStyle = f; g.fillRect(x, 0, a, l); g.fillStyle = f; g.fillRect(x + a * .3, 0, a * .4, l * .8); } const f = g.createLinearGradient(0, 0, 0, 50); f.addColorStop(0, 'rgba(28,27,24,.6)'); f.addColorStop(1, 'rgba(28,27,24,0)'); g.fillStyle = f; g.fillRect(0, 0, w, 50); });
    put('splash', 512, 110, (w, h) => { g.clearRect(0, 0, w, h); for (let x = 0; x < w; x += 4) { const l = h * (.42 + .3 * Math.sin(x * .021) * Math.sin(x * .053 + 1) + .26 * rnd(x)), f = g.createLinearGradient(0, h, 0, h - l); f.addColorStop(0, 'rgba(98,80,56,.85)'); f.addColorStop(.45, 'rgba(104,88,64,.45)'); f.addColorStop(1, 'rgba(110,96,74,0)'); g.fillStyle = f; g.fillRect(x, h - l, 4, l); } });
    put('mould', 200, 200, (w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const a = rnd(i) * 6.3, r = rnd(i + 70) ** .7 * 62, x = w / 2 + Math.cos(a) * r, y = h * .4 + Math.sin(a) * r * .75, q = 8 + rnd(i + 30) * 24, f = g.createRadialGradient(x, y, 0, x, y, q); f.addColorStop(0, `rgba(34,36,28,${.1 + .16 * rnd(i + 11)})`); f.addColorStop(1, 'rgba(34,36,28,0)'); g.fillStyle = f; g.fillRect(x - q, y - q, q * 2, q * 2); } g.fillStyle = 'rgba(176,164,142,.75)'; for (let i = 0; i < 9; i++) { g.beginPath(); g.ellipse(w * (.3 + .4 * rnd(i + 3)), h * (.25 + .35 * rnd(i + 13)), 3 + rnd(i) * 11, 2 + rnd(i + 5) * 8, rnd(i) * 3, 0, 7); g.fill(); } });
    for (const [q, name] of [[0, 'hole0'], [1, 'hole1']]) put(name, 256, 256, (w, h) => {
      g.clearRect(0, 0, w, h); const gone = []; for (let j = -5; j < 5; j++) for (let i = -4; i < 4; i++) { const x = w / 2 + i * 26 + (j % 2) * 13, y = h / 2 + j * 13; if (Math.hypot(x - w / 2 + 13, (y - h / 2) * 1.2) < 34 + rnd(i * 9 + j * 3 + q * 50) * 46) gone.push([x, y]); }
      for (let i = 0; i < 60; i++) { const a = rnd(i + q * 99) * 6.3, r = rnd(i + 70 + q) * 92, x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r, s = 14 + rnd(i + 5) * 22, f = g.createRadialGradient(x, y, 0, x, y, s); f.addColorStop(0, 'rgba(98,84,62,.34)'); f.addColorStop(1, 'rgba(98,84,62,0)'); g.fillStyle = f; g.fillRect(x - s, y - s, 2 * s, 2 * s); }
      for (const [x, y] of gone) fill('#1d1812', x - 1, y - 1, 28, 15); for (const [x, y] of gone) fill('#5a4c39', x + 3, y + 3, 26, 13);
      for (let i = 0; i < 130; i++) { const [x, y] = gone[Math.floor(rnd(i + 3) * gone.length)]; fill(['#3f3527', '#75664e', '#8a7a60'][i % 3], x + 4 + rnd(i) * 18, y + 4 + rnd(i + 9) * 7, 2 + rnd(i + 5) * 4, 2 + rnd(i + 6) * 2); } });
    put('dust', 256, 256, (w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 110; i++) { const a = rnd(i + 900) * 6.3, r = rnd(i + 970) ** .6 * 88, x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r, s = 14 + rnd(i + 5) * 26, f = g.createRadialGradient(x, y, 0, x, y, s); f.addColorStop(0, `rgba(${i % 4 ? '136,118,92' : '92,82,66'},.24)`); f.addColorStop(1, 'rgba(136,118,92,0)'); g.fillStyle = f; g.fillRect(x - s, y - s, 2 * s, 2 * s); } });
    // red fascia of the low row, sweets and food, with its bulbs
    const fascia = (words) => (w, h) => { fill('#c3201f', 0, 0, w, h); fill('#a01715', 0, h - 9, w, 9); fill('#f0c22c', 0, 0, w, 6); words.forEach(([s, c, px], i) => text(s, (i + .5) * w / words.length, h * .52, px, c, w / words.length - 24)); g.fillStyle = '#fff3c8'; for (let x = 8; x < w; x += 26) { g.beginPath(); g.arc(x, h - 5, 3.4, 0, 7); g.fill(); } grime(w, h, .14); };
    put('fascia0', 1010, 100, fascia([['शुद्ध घी की मिठाई', '#ffe14a', 58], ['समोसा · कचौड़ी', '#ffffff', 54], ['लस्सी', '#ffe14a', 60]]));
    put('fascia1', 1010, 100, fascia([['भोजनालय', '#ffffff', 62], ['लिट्टी चोखा · चाट', '#ffe14a', 54], ['चाय नाश्ता', '#ffffff', 58]]));
    const board = (bg, fg, s, px = 46, sub = '') => (w, h) => { fill(bg, 0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.65)'; g.lineWidth = 4; g.strokeRect(5, 5, w - 10, h - 10); text(s, w / 2, h * (sub ? .38 : .53), px, fg, w - 26); if (sub) text(sub, w / 2, h * .76, px * .5, fg, w - 30); grime(w, h, .2); };
    put('bRed', 300, 74, board('#c62828', '#fff', 'मोबाइल रिपेयर')); put('bWhite', 300, 74, board('#eef0ea', '#b3202a', 'चश्मा घर')); put('bBlue', 300, 74, board('#1c4f9c', '#fff', 'होजियरी'));
    put('bPink', 300, 74, board('#d6418e', '#fff', 'शृंगार')); put('bPurple', 300, 74, board('#6b3796', '#ffe94a', 'किराना')); put('bGreen', 300, 74, board('#187a48', '#fff', 'दवा दुकान')); put('bTyre', 420, 74, board('#e08a1e', '#1b1b1b', 'टायर · ट्यूब · पंचर', 44)); put('painter', 230, 130, (w, h) => { fill('#e9e6da', 0, 0, w, h); text('पेंटर', w / 2, h * .4, 58, '#23211e', w - 20); text('बोर्ड · दीवार लेखन', w / 2, h * .8, 26, '#b2262a', w - 16); });
    put('hoard0', 460, 230, (w, h) => { const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, '#1d2533'); f.addColorStop(1, '#3b4a60'); g.fillStyle = f; g.fillRect(0, 0, w, h); text('अपना घर', w / 2, h * .3, 64, '#f2c14a', w - 40); text('छड़ · सीमेंट · बालू', w / 2, h * .62, 46, '#f1f1ec', w - 40); text('कुर्जी मोड़', w / 2, h * .86, 30, '#d5dbe2', w - 40); });
    put('hoard1', 460, 230, (w, h) => { fill('#e8eef4', 0, 0, w, h); fill('#1c4b9b', 0, 0, w, h * .4); text('कोचिंग', w / 2, h * .21, 66, '#fff', w - 40); text('नया बैच प्रारंभ', w / 2, h * .6, 46, '#c2262b', w - 40); text('कक्षा 9 से 12', w / 2, h * .85, 36, '#1c2f58', w - 40); });
    put('hoard2', 460, 230, (w, h) => { fill('#1f8a4c', 0, 0, w, h); fill('#f4f4ec', 14, h * .5, w - 28, h * .42); text('स्वच्छ पटना', w / 2, h * .25, 66, '#fff', w - 40); text('कूड़ा कूड़ेदान में डालें', w / 2, h * .71, 40, '#1b6a3c', w - 50); });
    put('pul', 330, 150, (w, h) => { fill('#0d6b45', 0, 0, w, h); g.strokeStyle = '#eef1ec'; g.lineWidth = 6; g.strokeRect(9, 9, w - 18, h - 18); text('कुर्जी पुल', w / 2, h * .54, 80, '#f2f4ef', w - 44); });
    const disc = (ring, face, s, c) => (w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = ring; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 2, 0, 7); g.fill(); g.fillStyle = face; g.beginPath(); g.arc(w / 2, h / 2, w * .37, 0, 7); g.fill(); if (s) text(s, w / 2, h * .54, w * .42, c, w, LATIN, 900); };
    put('thirty', 110, 110, disc('#c4262a', '#f2f1ea', '30', '#1c1c1c'));
    put('noPark', 110, 110, (w, h) => { disc('#c4262a', '#1f4f9e')(w, h); g.strokeStyle = '#c4262a'; g.lineWidth = 11; g.beginPath(); g.moveTo(24, 24); g.lineTo(w - 24, h - 24); g.stroke(); });
    put('stop', 110, 110, (w, h) => { g.clearRect(0, 0, w, h); for (const [r, c] of [[54, '#f1efe8'], [49, '#bf2126']]) { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 8; i++) { const a = (i + .5) * Math.PI / 4; g.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); } g.fill(); } text('STOP', w / 2, h * .53, 34, '#fff', w, LATIN, 900); });
    put('walk', 100, 130, (w, h) => { fill('#1d55a8', 0, 0, w, h); g.fillStyle = '#f2f2ec'; g.beginPath(); g.moveTo(w / 2, 16); g.lineTo(w - 14, h - 28); g.lineTo(14, h - 28); g.fill(); g.fillStyle = '#16181a'; g.beginPath(); g.arc(w / 2, 48, 6, 0, 7); g.fill(); fill('#16181a', w / 2 - 5, 55, 10, 22); fill('#16181a', w / 2 - 12, 76, 8, 20); fill('#16181a', w / 2 + 4, 76, 8, 20); });
    put('net', 260, 70, (w, h) => { fill('#e6dcae', 0, 0, w, h); g.strokeStyle = '#a9915a'; g.lineWidth = 3; for (let x = -h; x < w + h; x += 17) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke(); } });
    put('redwall', 760, 70, (w, h) => { fill('#b3282a', 0, 0, w, h); text('बैंक मित्र केंद्र', w * .15, h * .54, 44, '#f4efe2', w * .26); text('ट्यूशन', w * .4, h * .54, 40, '#ffe35a', w * .15); text('कक्षा 6 से 10', w * .6, h * .54, 36, '#ffe35a', w * .16); text('यहाँ पोस्टर न चिपकायें', w * .845, h * .54, 32, '#f4efe2', w * .27); grime(w, h, .35); });
    // medical tower
    put('band', 760, 170, (w, h) => { const f = g.createLinearGradient(0, 0, w, h); f.addColorStop(0, '#8b8a5c'); f.addColorStop(.5, '#b09a55'); f.addColorStop(1, '#7f8560'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(40,40,26,.5)'; g.lineWidth = 2; for (let x = 0; x < w; x += w / 14) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (let y = h / 3; y < h; y += h / 3) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } text('MEDICAL  CENTRE', w / 2, h * .56, 64, '#f4f3ea', w - 90, LATIN); });
    put('perf', 120, 330, (w, h) => { fill('#cfd3d1', 0, 0, w, h); g.fillStyle = '#5d6668'; for (let y = 10, j = 0; y < h; y += 15, j++) for (let x = 8 + (j % 2) * 8; x < w; x += 16) { g.beginPath(); g.arc(x, y, 4.4, 0, 7); g.fill(); } });
    put('frameName', 420, 74, (w, h) => { fill('#cfd6d8', 0, 0, w, h); fill('#e9eceb', 6, 6, w - 12, h - 12); text('MEDICAL TOWER', w / 2, h * .54, 46, '#b0282c', w - 40, LATIN); });
    put('clinic', 420, 190, (w, h) => { fill('#20262a', 0, 0, w, h); for (let i = 0; i < 4; i++) { shelves(8 + i * w / 4, 34, w / 4 - 12, h - 44, ['#c9c0aa', '#bcc4c8', '#cbbd9e', '#b9c2ba'][i], 101 + i * 9, false); fill(['#12803f', '#c0392b', '#1d5fae', '#e0a020'][i], 8 + i * w / 4, 6, w / 4 - 12, 26); text(['दवाखाना', 'जाँच घर', 'पैथोलॉजी', 'कैफे'][i], (i + .5) * w / 4, 20, 20, '#fff', w / 4 - 20); } });
    put('bulb', 16, 16, (w, h) => fill('#fff6dc', 0, 0, w, h));
    put('coil', 60, 60, (w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#161616'; g.lineWidth = 3; for (let r = 14; r < 28; r += 4) { g.beginPath(); g.arc(w / 2 + (r % 3), h / 2, r, 0, 7); g.stroke(); } });
    P0.bottom = cy + row;
  });
  // After dark what is drawn bright on the shop fronts is bright: `lit` for these, `flat` for boards nobody lights. The colour
  // of the corners is how much light a thing gets, .3 for a wall in a shop, 2 for a tube.
  const lit = new THREE.MeshStandardMaterial({ map: P.map, roughness: .5, emissive: 0xffffff, emissiveMap: P.map, emissiveIntensity: .1, alphaTest: .4, vertexColors: true });
  lit.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', 'diffuseColor.rgb *= min(vColor, vec3(1.));').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= vColor;'); };
  lit.customProgramCacheKey = () => 'chowk-lit';
  const flat = new THREE.MeshStandardMaterial({ map: P.map, roughness: .8, alphaTest: .4 });
  const wear = new THREE.MeshStandardMaterial({ map: P.map, roughness: .95, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const pane = new THREE.MeshStandardMaterial({ color: 0x1c2628, roughness: .06, metalness: .1, transparent: true, opacity: .2, depthWrite: false });
  return { regions: P.regions, lit, flat, wear, pane, used: P0.bottom, height: H };
}
const P0 = { bottom: 0 };
