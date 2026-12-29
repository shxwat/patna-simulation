// Boundary walls round the vacant plots along Patna's main roads. Between the buildings of a mapped street the real
// city has a brick wall on the plot line, not open lawn: bare or plastered, stained by the monsoon, painted with
// advertisements and warnings, with builders' sand and bricks heaped against it. Openings are left every few bays, so
// a plot can still be entered. Placed once from the mapped streets and footprints; merged per 220 m block.
import { underJunctionSpan } from './junction-spans.js';
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { pavedStreets, streetFootpath, streetReach, streetWidth } from './network.js';
import { frontageBlocked } from './market.js';
import { BORING_PLOTS } from './boring-road-plots.js';
import { edges } from './maidan-gates.js';
import { onSprayLot, SPRAY_LOTS } from '../gameplay/spray-lots.js';

const BAY = 3, BLOCK = 220, THICK = .23;
const DESIGNS = 16, COLS = 4, ROWS = 5, PLAIN = 7;   // the first PLAIN cells carry no lettering
const SOUND = 16, WORN = [18, 4, 19, 6];   // the unbroken plaster of cells 4 and 6; broken plaster in the colours of cells 3 to 6
const whole = (id) => id === 4 ? SOUND : id === 6 ? SOUND + 1 : id;
const EXPRESS = /ganga path$|marine drive|atal path|expressway|flyover|underpass|setu|bridge/i;   // roads without plots along them

function wallTexture(low) {
  const cw = low ? 256 : 512, ch = cw * .72 | 0, canvas = document.createElement('canvas');
  canvas.width = cw * COLS; canvas.height = ch * ROWS;
  const g = canvas.getContext('2d'), R = rng(8841), S = cw / 512, H = ch / S;
  const deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif';
  // soft clouds of tone: coarse random greys stretched smooth over the bay
  const cloud = (cols, rows, dark, light, alpha) => {
    const small = document.createElement('canvas'); small.width = cols; small.height = rows;
    const c = small.getContext('2d'), d = c.createImageData(cols, rows);
    for (let i = 0; i < cols * rows; i++) { const v = R(), k = v < .5 ? dark : light; d.data.set([...k, Math.abs(v - .5) * 510 * alpha], i * 4); }
    c.putImageData(d, 0, 0); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(small, 0, 0, cols, rows, -512 / cols, -H / rows, 512 * (1 + 2 / cols), H * (1 + 2 / rows));
  };
  const speck = (n, a) => { for (let i = 0; i < n; i++) { const r = .35 + R() * R() * 1.7; g.fillStyle = `rgba(${R() < .6 ? '40,34,28' : '236,226,206'},${a * R()})`; g.beginPath(); g.arc(R() * 512, R() * H, r, 0, 6.3); g.fill(); } };
  const courses = (x0, y0, w, h) => {
    g.fillStyle = '#8d8274'; g.fillRect(x0, y0, w, h);
    for (let y = Math.floor(y0 / 13) * 13; y < y0 + h; y += 13) for (let x = Math.floor(x0 / 39) * 39 - (Math.round(y / 13) % 2) * 19; x < x0 + w; x += 39) {
      const v = R(), l = 29 + R() * 12, e = () => (R() - .5) * 1.4;
      g.fillStyle = `hsl(${11 + v * 9},${30 + v * 15}%,${l}%)`;
      g.beginPath(); g.moveTo(x + 1.6 + e(), y + 1.8 + e()); g.lineTo(x + 37.4 + e(), y + 1.8 + e()); g.lineTo(x + 37.4 + e(), y + 11.4 + e()); g.lineTo(x + 1.6 + e(), y + 11.4 + e()); g.fill();
      g.fillStyle = `rgba(255,226,196,${.05 + R() * .08})`; g.fillRect(x + 3, y + 2, 32, 1.4); g.fillStyle = 'rgba(20,12,8,.22)'; g.fillRect(x + 3, y + 10.2, 33, 1.3);
    }
  };
  // plaster fallen away from the bricks: a ragged edge with the thickness of the coat showing
  const bare = (cx, cy, rx, ry) => {
    const n = 34, w = [1, 2, 3, 5, 8].map((k) => [k, R() * 6.3, .3 / Math.sqrt(k) * (.5 + R())]), pts = [];
    for (let i = 0; i < n; i++) { const a = i / n * 6.2832, k = 1 + w.reduce((t, [q, p, m]) => t + Math.sin(a * q + p) * m * .55, 0) + (R() - .5) * .12; pts.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
    const trace = (dx, dy) => { g.beginPath(); pts.forEach(([x, y], i) => i ? g.lineTo(x + dx, y + dy) : g.moveTo(x + dx, y + dy)); g.closePath(); };
    g.lineJoin = 'round';
    trace(0, 0); g.strokeStyle = 'rgba(214,202,180,.6)'; g.lineWidth = 5; g.stroke(); g.strokeStyle = 'rgba(120,104,84,.55)'; g.lineWidth = 2.4; g.stroke();
    g.save(); trace(0, 0); g.clip(); courses(cx - rx * 2, cy - ry * 2, rx * 4, ry * 4);
    trace(1.5, 2.5); g.strokeStyle = 'rgba(16,10,6,.5)'; g.lineWidth = 4; g.stroke();   // the coat's shadow on the brick
    g.restore();
  };
  const crack = (x, y, steps) => {
    g.beginPath(); g.moveTo(x, y); let a = 1.2 + R() * .8;
    for (let i = 0; i < steps; i++) { a += (R() - .5) * 1.1; x += Math.cos(a) * 9; y += Math.abs(Math.sin(a)) * 9; g.lineTo(x, y); }
    g.strokeStyle = 'rgba(38,30,24,.5)'; g.lineWidth = .9; g.stroke();
  };
  const stains = (k) => {
    for (let i = 0; i < 9 * k; i++) {   // runs from the coping, blackened by algae: many fine threads under one drip
      const x = R() * 512, wide = 4 + R() * 17, long = (45 + R() * R() * 210) * (.6 + .4 * k), dark = .05 + R() * .09;
      for (let q = 0; q < 26; q++) {
        const u = (R() + R() + R()) / 1.5 - 1, w = .8 + R() * 2.6, h = long * (1 - Math.abs(u) * .75) * (.45 + R() * .55), px = x + u * wide;
        const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, `rgba(34,35,29,${dark})`); f.addColorStop(.6, `rgba(34,35,29,${dark * .6})`); f.addColorStop(1, 'rgba(34,35,29,0)');
        g.strokeStyle = f; g.lineWidth = w; g.beginPath(); g.moveTo(px, 0); g.quadraticCurveTo(px + (R() - .5) * 5, h * .5, px + (R() - .5) * 7, h); g.stroke();
      }
    }
    for (let i = 0; i < 60; i++) {   // splashed mud and damp creeping up from the foot
      const x = R() * 512, r = 14 + R() * 46, y = H + 6 - R() * 10, f = g.createRadialGradient(x, y, 0, x, y, r);
      f.addColorStop(0, `rgba(74,58,42,${.1 + R() * .22})`); f.addColorStop(1, 'rgba(84,68,50,0)'); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const f = g.createLinearGradient(0, 0, 0, 16); f.addColorStop(0, 'rgba(30,30,26,.4)'); f.addColorStop(1, 'rgba(30,30,26,0)'); g.fillStyle = f; g.fillRect(0, 0, 512, 16);
  };
  const plaster = (c) => {
    g.fillStyle = c; g.fillRect(0, 0, 512, H);
    cloud(7, 5, [70, 60, 48], [240, 230, 208], .2); cloud(19, 14, [74, 64, 50], [236, 226, 204], .16); cloud(90, 64, [60, 52, 42], [240, 232, 214], .12);
    speck(1500, .16); if (R() < .7) crack(60 + R() * 380, 20 + R() * 60, 7 + R() * 9 | 0);
  };
  const text = (s, y, size, c, font = deva, max = 416) => { g.font = `bold ${size}px ${font}`; g.fillStyle = c; g.fillText(s, 256, y, max); };
  // [ground, lines...]; the wording is generic, no real business or party
  const ads = [
    ['#d9c24a', ['कोचिंग सेंटर', 84, 76, '#a3181c'], ['IIT-JEE • NEET • SSC • BPSC', 160, 34, '#16306e'], ['नया बैच शुरू • ADMISSION OPEN', 228, 32, '#1b1b1b']],
    ['#e2dccb', ['यहाँ पेशाब करना मना है', 120, 52, '#b3171b'], ['पकड़े जाने पर ₹500 जुर्माना', 208, 38, '#1c1c1c']],
    ['#2c62a8', ['मज़बूत सीमेंट', 96, 74, '#ffffff'], ['घर बनाएँ, भरोसे से', 186, 44, '#ffe14d']],
    ['#d7d2c4', ['STICK NO BILLS', 110, 58, '#22314f'], ['पोस्टर चिपकाना मना है', 198, 44, '#22314f']],
    ['#b8342c', ['छड़ • सीमेंट • बालू • गिट्टी', 100, 48, '#fff3c8'], ['उचित मूल्य पर उपलब्ध', 190, 42, '#ffffff']],
    ['#3f7f56', ['स्वच्छ पटना', 96, 78, '#ffffff'], ['सुंदर पटना • कचरा कूड़ेदान में डालें', 192, 36, '#f7f2c4']],
    ['#ded6c0', ['यह ज़मीन बिकाऊ नहीं है', 110, 54, '#a3181c'], ['THIS LAND IS NOT FOR SALE', 198, 36, '#1c1c1c']],
    ['#e6cf62', ['टाइल्स • मार्बल • सैनिटरी', 100, 50, '#1b4a2c'], ['थोक एवं खुदरा विक्रेता', 190, 42, '#a3181c']],
    ['#c9d3d2', ['स्पोकन इंग्लिश • कंप्यूटर', 100, 50, '#16306e'], ['3 महीने में सीखें', 190, 44, '#a3181c']],
  ];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let id = 0; id < COLS * ROWS; id++) {
    g.save(); g.translate(id % COLS * cw, Math.floor(id / COLS) * ch); g.scale(S, S);
    g.beginPath(); g.rect(0, 0, 512, H); g.clip();
    if (id < 3) { courses(0, 0, 512, H); cloud(9, 7, [40, 32, 26], [220, 204, 180], .22); cloud(60, 43, [40, 32, 26], [214, 200, 180], .14); speck(900, .2); }
    else if (id < PLAIN || id >= DESIGNS) plaster({ 3: '#b3aa98', 4: '#c7b793', 5: '#a9a79d', 6: '#bfa58c', 16: '#c7b793', 17: '#bfa58c', 18: '#b3aa98', 19: '#a9a79d' }[id]);
    else {
      const [ground, ...lines] = ads[id - PLAIN];
      plaster('#b7ad99'); g.fillStyle = ground; g.globalAlpha = .9; g.fillRect(8, 18, 496, H - 74); g.globalAlpha = 1;
      for (const [s, y, size, c] of lines) text(s, y, size, c);
      cloud(110, 80, [92, 84, 72], [186, 176, 156], .3); cloud(12, 9, [80, 70, 56], [226, 218, 200], .16); speck(1500, .22);   // chalked, worn paint
    }
    // fallen plaster: one plain panel in four has lost a patch, a few have rotted along the foot
    if (id === 4) bare(330, 150, 62, 38);
    if (id === 6) { bare(120, H - 18, 74, 34); bare(410, H - 6, 46, 24); }
    if (id === 18) { bare(400, 96, 34, 46); bare(180, H - 12, 62, 26); }
    if (id === 19) bare(210, H - 30, 90, 46);
    if (id > PLAIN && id < DESIGNS && id % 4 === 1) bare(60 + R() * 380, H - 10, 52, 22);
    stains(id < 3 ? .8 : .6 + R() * .7);
    g.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = low ? 2 : 8;
  return t;
}

// One merged buffer per block: textured faces (uv into the atlas) and plain coloured props share a white-keyed material.
class Buf {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; }
  quad(a, b, c, d, nx, ny, nz, uv, tint) {
    const k = this.p.length / 3;
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]);
    this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.c.push(tint, tint, tint, tint, tint, tint, tint, tint, tint, tint, tint, tint);
    this.u.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeBoundingSphere();
    return g;
  }
}
const rectOf = (id) => { const e = .004, x = id % COLS, y = Math.floor(id / COLS); return [x / COLS + e, 1 - (y + 1) / ROWS + e, (x + 1) / COLS - e, 1 - y / ROWS - e]; };

// a: start, t: along the wall, n: towards the road
function bay(buf, x, z, y0, y1, tx, tz, nx, nz, len, h, id, tint) {
  const cut = (r) => [r[0], r[1], r[0] + (r[2] - r[0]) * Math.min(1, len / BAY), r[3]];   // a short bay keeps the size of its bricks
  const T = THICK / 2, ex = x + tx * len, ez = z + tz * len, uv = cut(rectOf(id)), foot = .5;
  const P = (px, pz, side, y) => [px + nx * T * side, y, pz + nz * T * side];
  // winding is chosen from the actual handedness, so both faces look outwards
  const right = tx * nz - tz * nx > 0;
  const face = (side, rect) => {
    const s0 = P(x, z, side, y0 - foot), e0 = P(ex, ez, side, y1 - foot), e1 = P(ex, ez, side, y1 + h), s1 = P(x, z, side, y0 + h);
    if (right !== side > 0) buf.quad(e0, s0, s1, e1, nx * side, 0, nz * side, rect, tint);
    else buf.quad(s0, e0, e1, s1, nx * side, 0, nz * side, rect, tint);
  };
  face(1, uv); face(-1, cut(rectOf(id % 3)));
  const cap = rectOf(3), sx = P(x, z, 1, y0 + h), sy = P(ex, ez, 1, y1 + h), sz = P(ex, ez, -1, y1 + h), sw = P(x, z, -1, y0 + h);
  if (!right) buf.quad(sx, sw, sz, sy, 0, 1, 0, [cap[0], cap[1] + .1, cap[2], cap[1] + .12], tint);
  else buf.quad(sx, sy, sz, sw, 0, 1, 0, [cap[0], cap[1] + .1, cap[2], cap[1] + .12], tint);
}
function pillar(buf, x, z, y, tx, tz, nx, nz, h, id, tint) {
  const r = .19, uv = rectOf(id), w = [uv[0], uv[1], uv[0] + (uv[2] - uv[0]) * .13, uv[3]];
  const c = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => [x + tx * a + nx * b, z + tz * a + nz * b]);
  const flip = tx * nz - tz * nx < 0;
  for (let k = 0; k < 4; k++) {
    let a = c[k], b = c[(k + 1) % 4]; const mx = (a[0] + b[0]) / 2 - x, mz = (a[1] + b[1]) / 2 - z, l = Math.hypot(mx, mz);
    if (flip) [a, b] = [b, a];
    buf.quad([b[0], y - .5, b[1]], [a[0], y - .5, a[1]], [a[0], y + h, a[1]], [b[0], y + h, b[1]], mx / l, 0, mz / l, w, tint);
  }
  const top = c.map(([a, b]) => [a, y + h, b]); if (!flip) top.reverse();
  buf.quad(...top, 0, 1, 0, [w[0], w[1] + .1, w[2], w[1] + .12], tint * 1.05);
}

// The walls laid so far, as straight lines in 16 m cells.
const cellKey = (i, j) => i * 100003 + j;
function lineIndex() {
  const cells = new Map(), C = 16;
  const each = (x0, z0, x1, z1, pad, f) => {
    for (let i = Math.floor((Math.min(x0, x1) - pad) / C); i <= Math.floor((Math.max(x0, x1) + pad) / C); i++)
      for (let j = Math.floor((Math.min(z0, z1) - pad) / C); j <= Math.floor((Math.max(z0, z1) + pad) / C); j++) f(cellKey(i, j));
  };
  return {
    add(x0, z0, x1, z1, wall) {
      const line = { x0, z0, x1, z1, wall };
      each(x0, z0, x1, z1, 1, (key) => { if (!cells.has(key)) cells.set(key, []); cells.get(key).push(line); });
    },
    near(x, z, r) {
      const lines = cells.get(cellKey(Math.floor(x / C), Math.floor(z / C)));
      if (lines) for (const { x0, z0, x1, z1 } of lines) {
        if (x < Math.min(x0, x1) - r || x > Math.max(x0, x1) + r || z < Math.min(z0, z1) - r || z > Math.max(z0, z1) + r) continue;
        const dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((x - x0) * dx + (z - z0) * dz) / (dx * dx + dz * dz || 1)));
        if (Math.hypot(x - x0 - dx * t, z - z0 - dz * t) < r) return true;
      }
      return false;
    },
    around(x, z, r) {
      const found = new Set();
      each(x, z, x, z, r, (key) => { for (const { wall } of cells.get(key) || []) if (wall) found.add(wall); });
      return found;
    },
  };
}
// Two walls round one plot share a corner. The end of `wall` is carried on, or cut back, to the line of the wall it
// meets there, so that neither runs past the other. Both work from the original ends and so agree on the point.
const REACH = 3.4, TAIL = 6.5;
function meet(wall, end, laid, clear) {
  const { at, tx, tz, ends } = wall, s0 = ends[end], out = end ? 1 : -1, [x, z] = at(s0);
  let best = null;
  for (const other of laid.around(x, z, TAIL + REACH)) {
    if (other === wall) continue;
    const [ox, oz] = other.at(0), rx = ox - x, rz = oz - z, sin = tx * other.tz - tz * other.tx;
    let past, u;   // how far beyond this end, and where along the other wall
    if (Math.abs(sin) < .09) {   // one line: the two ends meet half way
      const same = tx * other.tx + tz * other.tz > 0, far = other.ends[same === (end === 1) ? 0 : 1], [fx, fz] = other.at(far);
      past = ((fx - x) * tx + (fz - z) * tz) * out;
      if (past < 0 || past > REACH || Math.abs((fx - x) * tz - (fz - z) * tx) > .3) continue;
      past /= 2; u = far;
    } else {
      past = (rx * other.tz - rz * other.tx) / sin * out;
      u = (rx * tz - rz * tx) / sin;
    }
    if (past > REACH || past < -TAIL || u < other.ends[0] - REACH || u > other.ends[1] + REACH || ends[1] - ends[0] + past < 1) continue;
    if (best !== null && (best < 0 ? past > best : past > 0 && past > best)) continue;
    // whatever has to be added to either wall must stand on open ground
    const [cx, cz] = at(s0 + past * out), gap = u < other.ends[0] ? other.ends[0] : u > other.ends[1] ? other.ends[1] : u, [gx, gz] = other.at(gap);
    if (past > 0 && ![.35, .7, 1].every((t) => clear(x + (cx - x) * t, z + (cz - z) * t))) continue;
    if (gap !== u && ![.3, .65].every((t) => clear(cx + (gx - cx) * t, cz + (gz - cz) * t))) continue;
    best = past;
  }
  if (best === null) return;
  wall[end ? 'to' : 'from'] = s0 + best * out; wall.met[end] = true;
}

export function streetWalls(scene, W, quality) {
  if (!W.streets || !W.osm?.land) return null;
  const R = rng(50917), blocks = new Map(), used = new Set(), runs = [], laid = lineIndex();
  const stats = { bays: 0, runs: 0, blocks: 0 };
  // Gandhi Maidan has its own surveyed railing, which must stay in view from the road round it.
  const railing = (x, z) => x > -650 && x < 50 && z > 80 && z < 935 ? edges.reduce((d, e) => {
    const t = Math.max(0, Math.min(e.length, (x - e.x) * e.u + (z - e.z) * e.v));
    return Math.min(d, Math.hypot(x - e.x - e.u * t, z - e.z - e.v * t));
  }, 1e9) : 1e9;
  const byMaidan = (x, z) => railing(x, z) < 9;
  // nor does a wall stand between the road and the railing where the road swings wide of it
  const hidesMaidan = (x, z, nx, nz) => { const d = railing(x, z); return d < 32 && railing(x - nx * 3, z - nz * 3) < d - 1; };
  const inPark = (x, z) => byMaidan(x, z) || W.maidanTrail?.(x, z) || (x > -92 && x < 88 && z > -190 && z < -5)   // Golghar Park has its own wall
    || W.inYard?.(x, z, 1);   // so have the station and its forecourt
  const paved = pavedStreets(W);   // a side street's footpath stays open where the wall of the main road comes to it
  const free = (x, z, pad) => !(frontageBlocked(W, x, z, pad) || W.streetCls(x, z, 1.1) >= 0 || W.dividerAt?.(x, z)
    || W.landClassAt(x, z) === 1 || W.overheadAt(x, z) != null || underJunctionSpan(x, z, 1) || W.buildingWaterAt?.(x, z));
  const plots = BORING_PLOTS.map((P) => ({ x: P.x, z: P.z, r: Math.hypot(P.w, P.d) / 2 + 3 }));
  const plot = (x, z) => plots.some((P) => Math.abs(x - P.x) < P.r && Math.abs(z - P.z) < P.r && Math.hypot(x - P.x, z - P.z) < P.r);
  // the drive-in garages are built later: neither the wall nor its return, six metres back, may cross their plots
  const garage = (x, z, nx, nz) => {
    if (!SPRAY_LOTS.some((g) => Math.abs(x - g.x) < 33 && Math.abs(z - g.z) < 33)) return false;   // a lot reaches 26 m
    for (let d = 0; d <= 6; d += 2) if (onSprayLot(x - nx * d, z - nz * d, 1.5)) return true;
    return false;
  };
  const open = (x, z, nx, nz) => {
    if (garage(x, z, nx, nz) || hidesMaidan(x, z, nx, nz)) return false;
    const y = W.terrainAt(x, z);
    // open ground must continue behind the wall: a building set back a few metres keeps its forecourt and shutters
    return !plot(x, z) && !laid.near(x, z, .7) && free(x, z, .45) && free(x - nx * 3.5, z - nz * 3.5, 1.4) && free(x - nx * 8, z - nz * 8, 1.2) && !inPark(x, z) && !paved(x, z, .25)
      && !W.trafficSurfaceAt?.(x, z, y, .7) && !W.bounds(x, z, .55, true, x, y) && Math.abs(W.terrainAt(x - nx * 2, z - nz * 2) - y) < .5;
  };
  for (const road of W.streets) {
    if (road.br || road.cls > 2 || EXPRESS.test(road.name || '')) continue;
    // on the old building line: a walk has a natural width, the ground between it and the wall is the frontage
    const off = Math.max(streetReach(road) + .5, streetWidth(road) / 2 + Math.max(streetFootpath(road) + .5, 4.75));
    for (let k = 1; k < road.pts.length; k++) {
      const [ax, az] = road.pts[k - 1], [bx, bz] = road.pts[k], L = Math.hypot(bx - ax, bz - az), n = Math.floor(L / BAY);
      if (n < 3) continue;
      const tx = (bx - ax) / L, tz = (bz - az) / L;
      for (const side of [-1, 1]) {
        if (road.crossSection?.outside && side !== -road.crossSection.outside) continue;
        const nx = -tz * side, nz = tx * side;   // towards the road from this side
        const at = (s) => [ax + tx * s - nx * off, az + tz * s - nz * off];
        let run = [];
        const finish = () => {
          const list = run; run = [];
          if (list.length < 3) return;
          stats.runs++;
          const h = 1.75 + R() * .55, base = whole(R() < .4 ? (R() * 3) | 0 : 3 + ((R() * (PLAIN - 3)) | 0)), tint = .8 + R() * .2, gate = 4 + ((R() * 5) | 0);
          // a wall loses its plaster here and there: the same hole in every bay read as wallpaper
          const broken = base < 3 ? null : WORN[base >= SOUND ? base === SOUND ? 1 : 3 : base - 3], seed = Math.abs(Math.round(list[0] * 7 + ax + az));
          const bays = list.map((s, i) => (i % 9 === gate ? { s, gate: true } : { s, post: i % 3 === 0, id: R() < .34 ? PLAIN + ((R() * (DESIGNS - PLAIN)) | 0) : broken && (i * 7 + seed) % 11 < 2 ? broken : base, heap: R() < .09 ? R() : -1 }));
          const wall = { at, tx, tz, nx, nz, h, base, tint, bays, from: list[0], to: list.at(-1) + BAY, met: [false, false] };
          wall.ends = [wall.from, wall.to];
          runs.push(wall); laid.add(...at(wall.from), ...at(wall.to), wall);
        };
        const lead = (L - n * BAY) / 2;
        let clear = null;   // whether the last bay's far end, where this one begins, stood on open ground
        for (let i = 0; i < n; i++) {
          const s = lead + i * BAY, [x, z] = at(s), [ex, ez] = at(s + BAY), [mx, mz] = at(s + BAY / 2);
          const cell = cellKey(Math.round(mx / 2.4), Math.round(mz / 2.4));
          const from = clear; clear = null;
          if (!used.has(cell) && (from ?? open(x, z, nx, nz)) && open(mx, mz, nx, nz) && (clear = open(ex, ez, nx, nz))) { used.add(cell); run.push(s); } else finish();
        }
        finish();
      }
    }
  }
  for (const wall of runs) for (const end of [0, 1]) meet(wall, end, laid, (x, z) => free(x, z, .2) && !inPark(x, z) && !paved(x, z, .25) && !plot(x, z) && !W.trafficSurfaceAt?.(x, z, W.terrainAt(x, z), .3));
  const posts = new Map();   // one pillar to a corner, and none crowded against it: the ends go up first
  const crowded = (x, z) => {
    const key = cellKey(Math.floor(x), Math.floor(z));
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const near = posts.get(key + cellKey(i, j));
      if (near) for (const p of near) if (Math.hypot(p[0] - x, p[1] - z) < .95) return true;
    }
    return false;
  };
  const block = (x, z) => {
    const key = cellKey(Math.floor(x / BLOCK), Math.floor(z / BLOCK));
    if (!blocks.has(key)) blocks.set(key, { buf: new Buf(), props: [] });
    return blocks.get(key);
  };
  const post = ({ at, tx, tz, nx, nz, h, base, tint }, s, extra) => {
    const [x, z] = at(s), key = cellKey(Math.floor(x), Math.floor(z));
    if (crowded(x, z)) return;
    if (!posts.has(key)) posts.set(key, []);
    posts.get(key).push([x, z]); pillar(block(x, z).buf, x, z, W.terrainAt(x, z), tx, tz, nx, nz, h + extra, base, tint);
  };
  const standing = runs.filter((wall) => wall.to - wall.from > .6);
  for (const wall of standing) for (const s of [wall.from, wall.to]) post(wall, s, .06);
  for (const wall of standing) for (const b of wall.bays) for (const s of b.gate ? [b.s, b.s + BAY] : b.post ? [b.s] : []) if (s > wall.from && s < wall.to) post(wall, s, b.gate ? .3 : .06);
  stats.corners = standing.reduce((n, wall) => n + wall.met[0] + wall.met[1], 0);
  for (const wall of standing) raise(wall);
  function raise({ at, tx, tz, nx, nz, h, base, tint, bays, from, to, met, ends }) {
    let solid = null;
    const close = () => {
      if (!solid) return;
      const [x0, z0] = at(solid[0]), [x1, z1] = at(solid[1]), y0 = W.terrainAt(x0, z0), y1 = W.terrainAt(x1, z1);
      W.addOBB((x0 + x1) / 2, (z0 + z1) / 2, THICK / 2 + .04, (solid[1] - solid[0]) / 2, Math.atan2(tx, tz), Math.min(y0, y1) - .3, h + Math.abs(y1 - y0) + .3);
      solid = null;
    };
    const span = (s0, s1, id) => {
      const a = Math.max(from, s0), b = Math.min(to, s1);
      if (b - a < .02) return false;
      const [x, z] = at(a), [ex, ez] = at(b);
      bay(block(x, z).buf, x, z, W.terrainAt(x, z), W.terrainAt(ex, ez), tx, tz, nx, nz, b - a, h, id, tint);
      solid = [solid ? solid[0] : a, b]; stats.bays++;
      return b - a > BAY - .1;
    };
    span(from, ends[0], base);   // the wall carried on to the corner it shares with its neighbour
    for (const b of bays) {
      if (b.gate) { close(); continue; }
      const whole = b.s >= from - .1 && b.s + BAY <= to + .1;
      const drawn = span(b.s, b.s + BAY, whole ? b.id : base);
      if (drawn && b.heap >= 0) { const [x, z] = at(b.s + 1.5), hx = x + nx * .85, hz = z + nz * .85; if (!W.standingAt?.(hx, hz, 1.2)) block(x, z).props.push([hx, hz, Math.atan2(tx, tz), b.heap]); }
    }
    span(ends[1], to, base); close();
    // Where no other wall meets it, the wall turns the corner of the plot (open() has cleared 8 m behind it), as far as
    // the next wall stands clear of it.
    for (const [s, dir, joined] of [[from, 1, met[0]], [to, -1, met[1]]]) {
      if (joined) continue;
      const [x, z] = at(s), y0 = W.terrainAt(x, z);
      let deep = 0;
      const shut = (px, pz) => laid.near(px, pz, .8) || inPark(px, pz) || paved(px, pz, .25);
      while (deep < 6 && !shut(x - nx * (deep + 1), z - nz * (deep + 1))) deep += .5;
      const x1 = x - nx * deep, z1 = z - nz * deep, y1 = W.terrainAt(x1, z1);
      if (deep < 1.5 || Math.abs(y1 - y0) > .5) continue;
      const { buf } = block(x, z), y = (d) => y0 + (y1 - y0) * d / deep;
      for (let d = 0; d < deep; d += BAY) { const len = Math.min(BAY, deep - d); bay(buf, x - nx * d, z - nz * d, y(d), y(d + len), -nx, -nz, -tx * dir, -tz * dir, len, h, base, tint); }
      W.addOBB((x + x1) / 2, (z + z1) / 2, THICK / 2 + .04, deep / 2, Math.atan2(nx, nz), Math.min(y0, y1) - .3, h + Math.abs(y1 - y0) + .3);
      laid.add(x - nx * .9, z - nz * .9, x1, z1, null);
    }
  }
  if (!blocks.size) return stats;
  const wallMat = new THREE.MeshStandardMaterial({ map: wallTexture(quality.low), vertexColors: true, roughness: .95 });
  const propMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  // Two thousand blocks cover the city and a handful are ever in reach. Only those stay in the scene,
  // so that the rest don't have to be walked past on every frame. All of them are in it until the first view.
  const near = new THREE.Group(), list = [];
  near.name = 'Patna roadside'; near.matrixAutoUpdate = false; scene.add(near);
  const place = (mesh, reach) => { mesh.matrixAutoUpdate = false; near.add(mesh); list.push({ mesh, reach, shown: true }); };
  for (const { buf, props } of blocks.values()) {
    const wall = new THREE.Mesh(buf.geometry(), wallMat);
    wall.castShadow = wall.receiveShadow = true; wall.name = 'Patna boundary walls';
    place(wall, 330);
    const parts = props.flatMap((p) => heap(W, ...p));
    if (parts.length) {
      const m = new THREE.Mesh(heaped(parts), propMat);
      m.geometry.computeBoundingSphere(); m.receiveShadow = m.castShadow = true; m.name = 'Patna roadside heaps';
      place(m, 130);
    }
  }
  stats.blocks = blocks.size;
  const update = W.updateScenery, checked = new THREE.Vector3(Infinity, 0, 0);
  W.updateScenery = (camera, dt, actor) => {
    update(camera, dt, actor);
    if (checked.distanceToSquared(camera.position) < 9) return;   // same blocks in reach until the view has moved
    checked.copy(camera.position);
    let changed = false;
    for (const block of list) {
      const s = block.mesh.geometry.boundingSphere, shown = s.center.distanceTo(camera.position) < block.reach + s.radius;
      if (shown !== block.shown) { block.shown = shown; changed = true; }
    }
    if (!changed) return;
    near.clear();
    for (const { mesh, shown } of list) if (shown) near.add(mesh);
  };
  W.streetWallStats = stats;
  return stats;
}

// A heap is put together from parts { p, n, u, index, hex }: two thousand of them are the same few boxes and one ball, so
// each part takes what it can from a pattern, and only the rest is moved as three.js would.
const step = new THREE.Matrix4(), lean = new THREE.Matrix3();
const moved = (part, m) => { part.p.applyMatrix4(m); part.n.applyNormalMatrix(lean.getNormalMatrix(m)); return part; };
const plain = ({ p, n, u, index, hex }) => ({ p: p.array, n: n.array, u, index, hex });
const patterns = new Map();
const pattern = (key, make) => {
  if (!patterns.has(key)) { const g = make(); patterns.set(key, { p: g.attributes.position, n: g.attributes.normal, u: g.attributes.uv.array, index: g.index.array }); }
  return patterns.get(key);
};
function brick(w, h, d, x, y, z, turn, hex) {
  const shape = pattern(w + ':' + h + ':' + d, () => new THREE.BoxGeometry(w, h, d));
  if (shape.turn !== turn) {   // all the bricks of a stack lie the same way
    const part = { p: shape.p.clone(), n: shape.n.clone() };
    if (turn) moved(part, step.makeRotationY(turn));
    part.n.applyNormalMatrix(lean.getNormalMatrix(step.makeTranslation(x, y, z)));
    shape.turn = turn; shape.turned = plain(part);
  }
  const from = shape.turned.p, p = new Float32Array(from.length);
  for (let o = 0; o < p.length; o += 3) { p[o] = from[o] + x; p[o + 1] = from[o + 1] + y; p[o + 2] = from[o + 2] + z; }
  return { p, n: shape.turned.n, u: shape.u, index: shape.index, hex };
}
// a ball pushed out of shape, the noise in it shifted by its place
let ball = null;
function lump(px, py, pz, rx, h, rz, turn, hex) {
  const { p: round, u, index } = pattern('ball', () => new THREE.SphereGeometry(1, 9, 6)), from = round.array;
  if (!ball) {
    ball = { g: new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(index, 1)), phase: new Float64Array(round.count) };
    for (let k = 0; k < round.count; k++) ball.phase[k] = Math.round(Math.atan2(from[k * 3 + 2], from[k * 3]) / .7) * 2.4 + Math.round(from[k * 3 + 1] * 3) * 1.9;
  }
  const { g, phase } = ball, p = round.clone(), to = p.array;
  for (let k = 0, o = 0; k < p.count; k++, o += 3) {
    const v = from[o + 1], n = .84 + .28 * Math.abs(Math.sin(phase[k] + px)), neck = v > .8 ? .55 : 1;
    to[o] = from[o] * n * neck; to[o + 2] = from[o + 2] * n * neck;
  }
  g.setAttribute('position', p).deleteAttribute('normal').computeVertexNormals();
  const part = moved({ p, n: g.attributes.normal, u, index, hex }, step.makeScale(rx, h, rz));
  return plain(moved(moved(part, step.makeRotationY(turn)), step.makeTranslation(px, py, pz)));
}
const colours = new Map(), colour = (hex) => { if (!colours.has(hex)) colours.set(hex, new THREE.Color(hex).toArray()); return colours.get(hex); };
function heaped(parts) {
  let count = 0, corners = 0, at = 0, k = 0;
  for (const part of parts) { count += part.p.length / 3; corners += part.index.length; }
  const g = new THREE.BufferGeometry(), index = new Uint32Array(corners);
  const p = new Float32Array(count * 3), n = new Float32Array(count * 3), u = new Float32Array(count * 2), c = new Float32Array(count * 3);
  for (const part of parts) {
    p.set(part.p, at * 3); n.set(part.n, at * 3); u.set(part.u, at * 2);
    const [r, green, b] = colour(part.hex), end = at + part.p.length / 3, own = part.index;
    for (let i = 0; i < own.length; i++) index[k++] = own[i] + at;
    for (; at < end; at++) { c[at * 3] = r; c[at * 3 + 1] = green; c[at * 3 + 2] = b; }
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)).setAttribute('normal', new THREE.BufferAttribute(n, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(u, 2)).setAttribute('color', new THREE.BufferAttribute(c, 3));
  g.setIndex(new THREE.BufferAttribute(count > 65535 && index.some((i) => i >= 65535) ? index : new Uint16Array(index), 1));
  return g;
}
// builders' material left against a wall: a heap of sand, a stack of bricks, or swept rubbish
function heap(W, x, z, yaw, r) {
  const y = W.terrainAt(x, z), out = [];
  if (r < .4) {
    // tipped from a cart: straight slopes, a blunt top, an uneven foot, and shovel bites near the road
    const N = 15, rings = [[0, 1], [.16, .93], [.42, .62], [.7, .27], [.92, .06], [1.08, 0]], pos = [], index = [];
    rings.forEach(([w, h], j) => { for (let k = 0; k <= N; k++) {
      const q = Math.abs(Math.sin((k % N) * 12.9 + j * 7.7 + x) * 43758.5) % 1, a = k / N * Math.PI * 2, d = w * (.88 + q * .24);
      pos.push(Math.cos(a) * d * .8, h * (.92 + q * .16), Math.sin(a) * d * 1.3);
      if (j && k < N) { const b = j * (N + 1) + k, c = b - N - 1; index.push(b, c, b + 1, c, c + 1, b + 1); }
    } });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index); g.computeVertexNormals();
    g.scale(1, .5 + r * .5, 1).rotateY(yaw).translate(x, y - .03, z);
    out.push({ p: g.attributes.position.array, n: g.attributes.normal.array, u: new Float32Array(pos.length / 3 * 2), index: g.index.array, hex: r < .2 ? 0x8a7348 : 0x66625b });
  } else if (r < .75) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 3 - (i > 2); j++) out.push(brick(.44, .2, .5, x + Math.sin(yaw) * (j - 1) * .54, y + .1 + i * .205, z + Math.cos(yaw) * (j - 1) * .54, yaw, [0x8c4a34, 0x7d4230, 0x98553c][(i + j) % 3]));
  } else {
    // swept waste: a low mound, bags tied at the neck, scraps of paper and polythene lying flat
    out.push(lump(x, y, z, .62, .15, .5, yaw, 0x4f483b));
    const bags = [0x202124, 0x2a2d31, 0xb4b7b2, 0x2f5a86];
    for (let k = 0; k < 4; k++) { const a = yaw + k * 1.9, d = .16 + k * .09, w = .16 + (k % 3) * .035; out.push(lump(x + Math.cos(a) * d, y + .15, z + Math.sin(a) * d, w, w * 1.05, w * .85, a * 2, bags[k])); }
    const cols = [0xd0ccc0, 0x2f5f8c, 0x8a3a34, 0xc9b28a, 0x5d7f4a, 0xe0dccf];
    for (let k = 0; k < 9; k++) { const a = k * 2.4 + yaw, d = .5 + (k % 4) * .13; out.push(brick(.07 + (k % 3) * .04, .012, .06 + (k % 2) * .05, x + Math.cos(a) * d, y + .03, z + Math.sin(a) * d, a, cols[k % 6])); }
  }
  return out;
}
