// The buildings a Patna driver knows the Kurji - Digha road by, seen from outside: Kurji Holy Family Hospital's blue
// gate and the Queen of the Apostles Church.
//
// verified: the hospital gate's place (OSM gate node beside Ashok Rajpath), shape, colours and lettering (photograph on
//   its place page); the church's footprint (OSM), its front (Patna Jesuits' photograph) and the sea-green
//   and maroon it has been painted since (video stills, November 2025; it was still white in August 2023).
// approx: heights and depths scaled from people and doors in those photographs; the sides the photographs do not show.
import * as THREE from 'three';
import { SHEET, LandmarkKit, frame, landmarkMaterials, placeLandmark } from './kurji-kit.js';

const MINT = 0xa2d9cd, MAROON = 0x7f2a33, JALI = 0x86c0b4, STONE = 0xbdb5a6, GREEN = 0x3f8f66;
const BLUE = 0x2f74b4, RED = 0x8f2f25, OCHRE = 0xdcbb78;

// ---- printed faces: one 1024 px sheet
const REGIONS = {};
function sheet() {
  const S = 1024, canvas = document.createElement('canvas'); canvas.width = canvas.height = S * SHEET.k;
  const g = canvas.getContext('2d');
  g.scale(SHEET.k, SHEET.k);
  const cell = (name, x, y, w, h, draw) => {
    const e = 1.5; REGIONS[name] = [(x + e) / S, 1 - (y + h - e) / S, (x + w - e) / S, 1 - (y + e) / S];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore();
  };
  const text = (s, x, y, size, color, max, font = 'Arial, sans-serif', weight = 'bold') => { g.font = `${weight} ${size}px ${font}`; g.fillStyle = color; g.fillText(s, x, y, max); };
  const deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  cell('hospital', 0, 0, 1024, 250, (w, h) => {
    g.fillStyle = '#2a69a8'; g.fillRect(0, 0, w, h);
    text('KURJI HOLY FAMILY HOSPITAL', w / 2, 78, 66, '#f3f5f4', w - 50);
    text('कुर्जी होली फैमिली अस्पताल', w / 2, 178, 82, '#f3f5f4', w - 120, deva);
  });
  // stained glass: coloured panes in dark leading round a medallion
  cell('stained', 0, 320, 170, 330, (w, h) => {
    g.fillStyle = '#231d1a'; g.fillRect(0, 0, w, h);
    const tones = ['#c98a2c', '#3f7fa8', '#d6b24a', '#2f6d6a', '#a8472c', '#dcc98a', '#58749c'];
    for (let j = 0, n = 0; j < 11; j++) for (let i = 0; i < 6; i++, n++) { g.fillStyle = tones[(i * 3 + j * 5 + (i * j) % 4) % 7]; g.fillRect(i * w / 6 + 2, j * h / 11 + 2, w / 6 - 4, h / 11 - 4); }
    g.fillStyle = '#231d1a'; g.beginPath(); g.arc(w / 2, h * .6, w * .36, 0, 7); g.fill();
    for (let k = 0; k < 10; k++) { g.fillStyle = tones[(k * 2) % 7]; g.beginPath(); g.moveTo(w / 2, h * .6); g.arc(w / 2, h * .6, w * .33, k * .6283 + .05, (k + 1) * .6283 - .05); g.fill(); }
  });
  cell('door', 180, 320, 300, 370, (w, h) => {
    const wood = g.createLinearGradient(0, 0, 0, h); wood.addColorStop(0, '#5d3a22'); wood.addColorStop(1, '#6f4729'); g.fillStyle = wood; g.fillRect(0, 0, w, h);
    g.fillStyle = '#2d1b10';
    for (let k = 0; k <= 12; k++) { g.save(); g.translate(w / 2, h * .37); g.rotate(-Math.PI / 2 + (k - 6) * .26); g.fillRect(18, -2, w * .44, 4); g.restore(); }
    g.fillRect(0, h * .37, w, 8); g.fillRect(w / 2 - 3, h * .37, 6, h);
    for (const x of [.06, .29, .56, .79]) for (const y of [.42, .61, .8]) { g.strokeStyle = '#3a2314'; g.lineWidth = 5; g.strokeRect(x * w, y * h, w * .15, h * .15); g.fillStyle = 'rgba(255,214,160,.09)'; g.fillRect(x * w + 5, y * h + 5, w * .15 - 10, h * .15 - 10); }
  });
  // pierced screen: a diagonal lattice in the wall's own colour
  cell('louvre', 490, 320, 120, 200, (w, h) => {
    g.fillStyle = '#4b7f76'; g.fillRect(0, 0, w, h); g.strokeStyle = '#a9ddd2'; g.lineWidth = 3.4;
    for (let k = -h; k < w + h; k += 11) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h, h); g.moveTo(k, 0); g.lineTo(k - h, h); g.stroke(); }
  });
  cell('church', 0, 252, 620, 60, (w, h) => { g.fillStyle = '#a2d9cd'; g.fillRect(0, 0, w, h); text('प्रेरितों की रानी ईश मंदिर', w / 2 + 2, h / 2 + 4, 41, '#4d857b', w - 20, deva); text('प्रेरितों की रानी ईश मंदिर', w / 2, h / 2 + 2, 41, '#f6f8f4', w - 20, deva); });
  // window with grille and pale curtains, in the side bays
  cell('window', 830, 320, 190, 190, (w, h) => {
    g.fillStyle = '#2a3133'; g.fillRect(0, 0, w, h);
    for (let x = 6; x < w; x += 23) { g.fillStyle = x / 23 % 2 < 1 ? 'rgba(150,160,158,.36)' : 'rgba(120,132,132,.22)'; g.fillRect(x, 6, 19, h - 12); }
    g.fillStyle = '#4a4d4a'; for (let x = 0; x <= w; x += w / 3) g.fillRect(x - 3, 0, 6, h); g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6); g.fillRect(0, h * .3, w, 5);
    g.fillStyle = 'rgba(215,215,205,.55)'; for (let x = 8; x < w; x += 12) g.fillRect(x, 0, 1.6, h);
  });
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = SHEET.anisotropy;
  return t;
}

// ---- Queen of the Apostles Church. Origin: middle of the front; +z looks to Ashok Rajpath.
const RAIL = 6.0, EAVE = 9.4, HALF = 12.15;
function church() {
  const k = new LandmarkKit();
  // foundations reach 1.5 m down, so sloping ground shows no gap; nothing raised lies where people walk
  k.box(24.9, 1.95, 6.4, 0, -1.5, -2.9, STONE).box(21.8, 1.95, 76, 0, -1.5, -42.5, STONE).box(6.4, .3, 1.1, 0, 0, .75, 0xa9a294).box(5.6, .45, .6, 0, 0, .5, 0xa9a294);
  // side bays: porch arches below, windows above, a ball on every pier
  const bays = 18, step = 72 / bays;
  k.box(20.6, 8.2, 72, 0, .45, -41.5, MINT).box(21.2, .28, 72.4, 0, 8.55, -41.5, MAROON).box(20.9, .55, 72.2, 0, 8.8, -41.5, MINT).box(21.5, .22, 72.4, 0, 4.72, -41.5, MINT);
  for (const side of [-1, 1]) for (let i = 0; i < bays; i++) {
    const z = -5.5 - (i + .5) * step, bay = new LandmarkKit();
    bay.archPanel(2.3, 1.75, 0, .45, 10.33, i % 3 === 1 ? 0x6b4326 : 0x47504f, .72).arch(2.3, 1.75, .17, 0, .45, 10.3, .2, MINT, { rise: .72 });
    bay.face(REGIONS.window, 1.7, 1.75, 0, 5.75, 10.345).box(2.1, .1, .5, 0, 7.58, 10.5, MINT).box(1.95, .12, .16, 0, 5.62, 10.38, JALI);
    bay.box(.42, 8.1, .36, -step / 2, .45, 10.45, MINT).ball(.17, -step / 2, 9.55, 10.4, MAROON);
    k.stamp(bay, side * Math.PI / 2, 0, z);
  }
  k.cyl(10.2, 10.2, .45, 8.75, 0, -77.5, MINT, 8).cyl(10.6, 10.6, 8.55, 8.85, 0, -77.5, MAROON, 8);
  // front: a tower at each end, a taller middle
  k.box(24.3, EAVE - .45, 5.6, 0, .45, -2.8, MINT).box(8.6, 11.7 - .45, 6.2, 0, .45, -2.7, MINT).face(REGIONS.louvre, 2.7, 4.5, -1.35, RAIL + .78, .425).face(REGIONS.louvre, 2.7, 4.5, 1.35, RAIL + .78, .425).face(REGIONS.louvre, .95, 4.5, -3.6, RAIL + .78, .425).face(REGIONS.louvre, .95, 4.5, 3.6, RAIL + .78, .425);
  for (const s of [-1, 1]) {
    for (const x of [HALF - .17, 9.55, 7.05, 4.42]) k.box(.34, (x === 4.42 ? 8.9 : x === 9.55 ? RAIL : EAVE) - .45, .22, s * x, .45, .1 + (x === 4.42 ? .35 : 0), MAROON);
    k.box(.22, EAVE - .45, .34, s * (HALF + .04), .45, -5.4, MAROON).box(.22, EAVE - .45, .34, s * (HALF + .04), .45, -.3, MAROON);
    k.arch(.62, 1.05, .17, s * 9.55 + s * 1.2, 2.55, -.02, .16, MAROON).archPanel(.62, 1.05, s * 10.75, 2.55, .02, MINT);
    // the upper storey: leaded window in the tower, a lobed one beside it
    const tower = new LandmarkKit();
    tower.arch(1.15, 1.05, .13, 0, 7.05, 0, .16, MAROON, { rise: .72 }).face(REGIONS.stained, 1.15, 1.88, 0, 7.05, .03, { spring: 1.05, rise: .72 });
    k.stamp(tower, 0, s * 9.6, .0).stamp(tower, s * Math.PI / 2, s * (HALF + .01), -2.8);
    for (const [r, x, y] of [[.42, 0, 8], [.27, -.42, 7.92], [.27, .42, 7.92]]) k.add(new THREE.CylinderGeometry(r + .07, r + .07, .1, 14).rotateX(Math.PI / 2).translate(s * 5.75 + x, y, .04), MAROON).add(new THREE.CylinderGeometry(r, r, .1, 14).rotateX(Math.PI / 2).translate(s * 5.75 + x, y, .07), 0x6f7d80);
    k.box(1.7, .08, .1, s * 5.75, 7.5, .06, MAROON);
    // aedicule on the parapet between tower and middle
    k.box(1.9, .2, 1.2, s * 5.75, EAVE, -.9, MINT).box(1.3, 1.5, .8, s * 5.75, EAVE + .2, -1.2, JALI).figure(1.15, s * 5.75, EAVE + .25, -.62);
    for (const d of [-.75, .75]) k.box(.16, 1.5, .16, s * 5.75 + d, EAVE + .2, -.5, MAROON).ball(.12, s * 5.75 + d, EAVE + 2.02, -.5, MAROON);
    k.box(1.95, .14, 1.1, s * 5.75, EAVE + 1.7, -.85, MINT).add(new THREE.CylinderGeometry(.62, .62, .7, 16, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(s * 5.75, EAVE + 1.84, -.85), MINT);
    k.add(new THREE.TorusGeometry(.6, .06, 5, 14, Math.PI).translate(s * 5.75, EAVE + 1.84, -.47), MAROON);
    // belfry: slab and railing, eight open sides, flared eave, dome, ringed spire
    const x = s * 9.55, z = -2.8;
    k.box(6.1, .22, 6.1, x, EAVE, z, MINT).box(6.2, .1, 6.2, x, EAVE + .22, z, MAROON); railing(k, x, EAVE + .32, z, 5.9, 5.9);
    k.cyl(2.05, 2.05, EAVE + .3, EAVE + 3.2, x, z, MINT, 8);
    for (let i = 0; i < 8; i++) {
      const one = new LandmarkKit(), a = i * Math.PI / 4;
      one.face(REGIONS.louvre, .86, 2.2, 0, EAVE + .75, 1.925, { spring: 1.75 }).arch(.86, 1.75, .07, 0, EAVE + .75, 1.88, .1, MINT);
      k.stamp(one, a, x, z).cyl(.13, .13, EAVE + .3, EAVE + 3.1, x + Math.sin(a + Math.PI / 8) * 2.1, z + Math.cos(a + Math.PI / 8) * 2.1, MINT, 6);
    }
    k.cyl(2.15, 2.85, EAVE + 3.1, EAVE + 3.42, x, z, MINT, 8).cyl(2.88, 2.88, EAVE + 3.42, EAVE + 3.5, x, z, MAROON, 8).cyl(2.1, 1.95, EAVE + 3.5, EAVE + 3.75, x, z, MINT, 20);
    k.dome(1.92, 1.75, x, EAVE + 3.75, z, MINT).cyl(.42, .3, EAVE + 5.42, EAVE + 5.55, x, z, 0x55504c, 10);
    for (let i = 0; i < 5; i++) k.cyl(.33 - i * .055, .27 - i * .05, EAVE + 5.55 + i * .2, EAVE + 5.75 + i * .2, x, z, i % 2 ? 0x4a4643 : 0x5f5a55, 10);
    k.cross(.85, x, EAVE + 6.5, z, 0x7a3b31, .1);
  }
  // the balustrade that runs across the front over the porch
  k.box(24.5, .16, .42, 0, RAIL - .02, .14, MAROON).box(24.5, .14, .36, 0, RAIL + .6, .14, MAROON);
  for (let i = 0; i < 74; i++) { const x = -11.9 + i * .326; k.box(.13, .46, .14, x, RAIL + .14, .17 + (Math.abs(x) < 4.3 ? .3 : 0), MINT); }
  k.box(8.7, .16, .3, 0, RAIL - .02, .5, MAROON).box(8.7, .14, .3, 0, RAIL + .6, .5, MAROON);
  // middle: two pointed bands, the niche and its figure
  k.arch(5.3, .9, .2, 0, RAIL + .74, .45, .17, MAROON, { rise: .52 }).arch(3.2, .6, .17, 0, RAIL + .74, .45, .22, MAROON, { rise: .72 });
  k.archPanel(1.75, 1.55, 0, RAIL + .78, .5, 0x4f8a57, .55).arch(1.75, 1.55, .1, 0, RAIL + .78, .48, .16, MINT, { rise: .55 }).box(1.3, .25, .7, 0, RAIL + .74, .8, MINT).figure(1.95, 0, RAIL + .99, .85);
  k.box(9, .2, 6.7, 0, 11.7, -2.6, MINT).box(9.1, .1, 6.8, 0, 11.9, -2.6, MAROON); railing(k, 0, 12, -2.6, 8.7, 6.4);
  k.box(4.7, 2.9, 4.3, 0, 12, -2.6, MINT).box(1.7, 2.2, .1, 0, 12.25, -.43, 0x5c8f85).figure(1.7, 0, 12.2, -.1);
  for (const s of [-1, 1]) { k.box(.2, 2.75, .2, s * 1.05, 12.05, -.36, MAROON).cyl(.2, .2, 12, 14.75, s * 2.3, -.45, MINT, 8).ball(.17, s * 2.55, 15.35, -.25, MAROON).ball(.17, s * 2.55, 15.35, -4.9, MAROON); }
  k.box(5.4, .22, 5, 0, 14.85, -2.6, MINT).box(5.5, .1, 5.1, 0, 15.07, -2.6, MAROON);
  k.cyl(1.85, 1.85, 15.1, 16.75, 0, -2.6, MINT, 8);
  for (let i = 0; i < 8; i++) { const one = new LandmarkKit(); one.face(REGIONS.louvre, .9, 1.15, 0, 15.35, 1.74); k.stamp(one, i * Math.PI / 4, 0, -2.6); }
  k.cyl(1.95, 2.5, 16.75, 17, 0, -2.6, MINT, 8).cyl(2.52, 2.52, 17, 17.08, 0, -2.6, MAROON, 8).dome(1.6, 1.35, 0, 17.08, -2.6, MINT).cross(1.6, 0, 18.35, -2.6, 0x7a3b31, .17);
  // carriage porch on four columns, tiered finials on its two front corners
  k.box(9.4, .75, 7.6, 0, 4.9, 4.2, MINT).box(9.55, .09, 7.75, 0, 5.65, 4.2, MAROON).face(REGIONS.church, 5.4, .52, 0, 5.02, 8.012).box(9.2, .06, 7.4, 0, 4.86, 4.2, 0xc3d6d0);
  for (const s of [-1, 1]) for (const z of [1.1, 7.3]) {
    const x = s * 4.05;
    k.cyl(.5, .42, .45, .8, x, z, MINT, 14).cyl(.38, .35, .8, 4.35, x, z, MINT, 14).cyl(.34, .47, 4.35, 4.72, x, z, GREEN, 8).box(1, .3, 1, x, 4.72, z, MINT);
    if (z > 5) { for (const [r, y, h] of [[.62, 5.74, .45], [.5, 6.2, .42], [.38, 6.65, .38], [.24, 7.05, .36]]) k.cyl(r, r * .92, y, y + h, x, z, MINT, 8).cyl(r * 1.22, r * 1.22, y + h, y + h + .06, x, z, MINT, 8); k.ball(.15, x, 7.6, z, MAROON); }
  }
  k.box(10.6, .54, 7.2, 0, -.5, 4.6, 0xa49d90).box(4, 4.05, .1, 0, .45, .42, 0x55352a).face(REGIONS.door, 3.3, 4, 0, .45, .5, { spring: 2.35, rise: .5 }).arch(3.3, 2.35, .24, 0, .45, .44, .16, 0x6a2a25);
  // pots along the foot of the wall
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) if (i < 9) k.cyl(.13, .17, .45, .75, s * (5.2 + i * .74), .62, 0x9a4a35, 7).ball(.26, s * (5.2 + i * .74), .98, .62, i % 3 ? 0x3c5a2e : 0x55703a);
  return k;
}
function railing(k, x, y, z, w, d) {
  for (const h of [.42, .78]) for (const s of [-1, 1]) k.box(w, .05, .05, x, y + h, z + s * d / 2, MINT).box(.05, .05, d, x + s * w / 2, y + h, z, MINT);
  const n = Math.round(w / .6), m = Math.round(d / .6);
  for (const s of [-1, 1]) { for (let i = 0; i <= n; i++) k.box(.045, .8, .045, x - w / 2 + w * i / n, y, z + s * d / 2, MINT); for (let i = 1; i < m; i++) k.box(.045, .8, .045, x + s * w / 2, y, z - d / 2 + d * i / m, MINT); }
}
function churchFar() {
  const k = new LandmarkKit();
  k.box(20.6, 8.9, 78, 0, 0, -44, MINT).box(24.3, EAVE, 5.6, 0, 0, -2.8, MINT).box(24.5, .75, .5, 0, RAIL, 0, 0x8f6a66).box(8.7, 11.9, 6.2, 0, 0, -2.6, MINT).box(4.7, 3.2, 4.3, 0, 11.9, -2.6, 0x8ec9bd).cyl(1.95, 1.95, 15, 17, 0, -2.6, MINT, 8).dome(1.6, 1.35, 0, 17, -2.6, MINT, 8).cross(1.6, 0, 18.3, -2.6, 0x7a3b31, .2).box(9.6, .7, 7.8, 0, 5, 4.2, 0x9dcfc4);
  for (const s of [-1, 1]) k.cyl(2.1, 2.1, EAVE, EAVE + 3.2, s * 9.55, -2.8, 0x86bfb3, 8).cyl(2.2, 2.85, EAVE + 3.1, EAVE + 3.5, s * 9.55, -2.8, 0x93b9ae, 8).dome(1.95, 1.8, s * 9.55, EAVE + 3.6, -2.8, MINT, 8).cyl(.35, .06, EAVE + 5.4, EAVE + 7.2, s * 9.55, -2.8, 0x5a5550, 5).cyl(.4, .35, 0, 5, s * 4.05, 7.3, MINT, 6);
  return k;
}

// ---- Kurji Holy Family Hospital: the blue portal across the approach, cream piers and wall on both sides
function hospitalGate() {
  const k = new LandmarkKit();
  for (const s of [-1, 1]) {
    k.box(.95, 5.7, .8, s * 2.95, 0, 0, BLUE).box(1.05, .35, .9, s * 2.95, 0, 0, 0x255a8c);
    for (const f of [-1, 1]) k.box(.17, 1.5, .06, s * 2.95, 2, f * .42, RED).box(.62, .17, .06, s * 2.95, 2.9, f * .42, RED);
    // cream pier and boundary wall
    k.box(.8, 2.7, .75, s * 4.05, 0, 0, OCHRE).box(1, .22, .95, s * 4.05, 2.7, 0, RED).box(.12, .95, .05, s * 4.05, 1.1, .39, RED).box(.42, .12, .05, s * 4.05, 1.66, .39, RED);
  }
  k.box(7, 1.45, .85, 0, 4.55, 0, BLUE).box(7.15, .1, 1, 0, 6, 0, 0x255a8c);
  k.face(REGIONS.hospital, 6.5, 1.3, 0, 4.63, .432).face(REGIONS.hospital, 6.5, 1.3, 0, 4.63, -.432, { ry: Math.PI });
  // one leaf of the steel gate stands open on each side
  for (const s of [-1, 1]) { for (let i = 0; i <= 12; i++) k.box(.04, 1.9, .04, s * 2.42, .1, -.5 - i * .17, 0x2f3a44); for (const y of [.2, 1.1, 1.95]) k.box(.05, .06, 2.1, s * 2.42, y, -1.52, 0x2f3a44); }
  return k;
}
function hospitalFar() {
  const k = new LandmarkKit();
  for (const s of [-1, 1]) k.box(.95, 5.7, .8, s * 2.95, 0, 0, BLUE).box(.8, 2.9, .75, s * 4.05, 0, 0, OCHRE);
  return k.box(7, 1.5, .85, 0, 4.5, 0, BLUE).face(REGIONS.hospital, 6.5, 1.3, 0, 4.6, .44);
}

export const KURJI_LANDMARKS = [
  { id: 'kurji-hospital', n: 'Kurji Holy Family Hospital gate', x: 1773, z: -2738, out: [.69, .724], build: hospitalGate, far: hospitalFar, solid: [[-2.95, 0, .48, .4, 5.7], [2.95, 0, .48, .4, 5.7], [-4.05, 0, .4, .38, 2.9], [4.05, 0, .4, .38, 2.9]] },
  { id: 'kurji-church', n: 'Queen of the Apostles Church', x: 2463.95, z: -3912.05, out: [.909, .416], build: church, far: churchFar, floor: [5.3, -.2, 8.2], solid: [[0, -44, 10.9, 39, 9], [0, -2.4, 12.45, 3.7, 12], [-4.05, 7.3, .5, .5, 5], [4.05, 7.3, .5, .5, 5], [-4.05, 1.1, .5, .5, 5], [4.05, 1.1, .5, .5, 5]] },
];

export function kurjiLandmarks(scene, W, terrain) {
  const M = landmarkMaterials(sheet()), built = [];
  for (const L of KURJI_LANDMARKS) {
    const F = frame(L.x, L.z, ...L.out), y = terrain.at(L.x, L.z);
    const near = L.build(), far = L.far();
    const row = { id: L.id, y, near: near.triangles, far: far.triangles };
    placeLandmark(scene, M, L.n, near, far, F, y);
    for (const [a, d, hw, hl, top] of L.solid) { const [x, z] = F.at(a, d); W.addOBB(x, z, hw, hl, F.yaw, y - .3, top); }
    // a stone floor out in the open, half its width and from where to where: nothing grows through it
    if (L.floor) {
      const [half, from, to] = L.floor, [ox, oz] = F.at(0, 0), [ax, az] = F.at(1, 0), [dx, dz] = F.at(0, 1), edge = .7;
      W.kurjiPaved = (px, pz) => {
        const u = (px - ox) * (ax - ox) + (pz - oz) * (az - oz), v = (px - ox) * (dx - ox) + (pz - oz) * (dz - oz);
        return Math.abs(u) < half + edge && v > from - edge && v < to + edge;
      };
    }
    built.push(row);
  }
  W.nightSet.push((n) => { M.glass.emissiveIntensity = .5 * n; M.print.emissiveIntensity = .5 * n; });
  return built;
}
