// The three box underpasses that take the earth lanes of Kurji and Digha below the Ganga Path to the river.
//
// verified: their places (OSM tunnel=yes tracks at 25.6454 N 85.1047 E, 25.6476 N 85.1018 E and 25.6503 N 85.0983 E);
//   the box, the sloping painted wing wall, the raised footway with its rough steps, the white height frame and the green,
//   cream and red wave mural (video of the Gate No. 88 underpass, October 2025); the orange, yellow and blue walls with
//   flood silt on them (Digha Ghat underpass, 2026); that vehicles use them to the Gate 88 and 83 ghats (Amar Ujala, 2026).
// approx: inside width 7 m and height 4.4 m, judged from a motorcycle and people inside; which mural belongs to which
//   underpass apart from Gate 88; which underpass belongs to Gates 83 and 93 (by position only).
import * as THREE from 'three';
import { paint } from '../core/geo.js';
import { EMB, PARAPET } from './data.js';
import { overgrow } from './kurji-ground.js';
import { SHEET, LandmarkKit, frame, placeParts } from './kurji-kit.js';

export const UNDERPASSES = [
  { id: 'gate-83', x: 2825.4, z: -3540.2, mural: 0 },
  { id: 'gate-88', x: 3065.6, z: -3829, mural: 1 },
  { id: 'gate-93', x: 3367, z: -4178, mural: 2 },
];
const IN = 3.5, OUT = 3.85, SPLAY = 1.6, ROOF = -5.55, TOP = -5.1, WALK = 2.2, HALF = 2;   // HALF: samples cut on each side
// the embankment's two faces: offset and height at the shoulder and at the toe
const CITY = { u0: PARAPET + .15, y0: -.4, u1: PARAPET + .15 + EMB * 2, y1: -EMB - .3 };
const RIVER = { u0: PARAPET + .15 + 6.6, y0: -.2, u1: PARAPET + .15 + EMB * 2, y1: -EMB - .3 };
const portalAt = (F) => (F.y0 - TOP) / (F.y0 - F.y1);
const mix = (a, b, t) => a + (b - a) * t;

// Filled by openUnderpasses(). A map that does not call it keeps its bank whole.
const cuts = new WeakMap(), NONE = [];
const cutsOf = (c) => cuts.get(c) ?? NONE;
function findCuts(c) {
  const list = [];
  for (const U of UNDERPASSES) {
    let best = 90, at = -1;
    for (let i = 0; i < c.n; i++) { const d = Math.hypot(c.x[i] - U.x, c.z[i] - U.z); if (d < best) { best = d; at = i; } }
    // only through a bank: never beside a viaduct, never on a map without this road
    if (at < HALF + 2 || at > c.n - HALF - 3) continue;
    let bank = true;
    for (let i = at - HALF - 1; i <= at + HALF + 1; i++) if (c.b[i] === 1 || (c.y && Math.abs(c.elevation(i)) > .05)) bank = false;
    if (bank) list.push({ U, at, from: at - HALF, to: at + HALF });
  }
  return list;
}
// Is segment i..i+1 of this carriageway opened by an underpass? Its slope is then drawn by slopeAround().
export const underpassCut = (c, i) => cutsOf(c).some((k) => i >= k.from && i < k.to);
export const nearUnderpass = (c, i, reach = 4) => cutsOf(c).some((k) => Math.abs(i - k.at) <= reach);

// What is left of the embankment's face round one opening, as quads [a, b, c, d] of [x, y, z, t, f] with t the chainage
// and f the way down the face (0 shoulder, 1 toe). `apron` adds the strip below the toe, down to depth y at offset u.
export function slopeAround(c, i, side, emit, apron = null) {
  const k = cutsOf(c).find((q) => q.from === i);
  if (!k) return;
  const F = side === 'river' ? RIVER : CITY, fp = portalAt(F), A = k.from, B = k.to, axis = axisOf(k.U, c);
  if (!axis) return;
  const ax = c.x[A], az = c.z[A], len = Math.hypot(c.x[B] - ax, c.z[B] - az), tx = (c.x[B] - ax) / len, tz = (c.z[B] - az) / len;
  // where the underpass line meets this carriageway, measured along it
  const det = tx * -axis.nz + tz * axis.nx, w0 = Math.abs(det) < .2 ? len / 2 : ((axis.x - ax) * -axis.nz + (axis.z - az) * axis.nx) / det;
  const at = (w, f, u, y) => {
    const t = w / len, nx = mix(c.nx[A], c.nx[B], t), nz = mix(c.nz[A], c.nz[B], t);
    const o = u ?? mix(F.u0, F.u1, f);
    return [ax + tx * w + nx * o, y ?? mix(F.y0, F.y1, f), az + tz * w + nz * o, mix(c.s[A], c.s[B], t), f];
  };
  const l = w0 - OUT + .05, r = w0 + OUT - .05;
  emit(at(l, 0), at(r, 0), at(r, fp), at(l, fp));
  emit(at(0, 0), at(l, 0), at(l, fp), at(0, fp)); emit(at(0, fp), at(l, fp), at(l - SPLAY, 1), at(0, 1));
  emit(at(r, 0), at(len, 0), at(len, fp), at(r, fp)); emit(at(r, fp), at(len, fp), at(len, 1), at(r + SPLAY, 1));
  if (apron) for (const [a, b] of [[0, l - SPLAY], [r + SPLAY, len]]) emit(at(a, 1), at(b, 1), at(b, 1, apron.u, apron.y), at(a, 1, apron.u, apron.y));
}

const axes = new Map();
function axisOf(U, c) {
  if (c?.dir === 1 && !axes.has(U)) {
    const k = cutsOf(c).find((q) => q.U === U);
    axes.set(U, k ? { x: c.x[k.at], z: c.z[k.at], nx: c.nx[k.at], nz: c.nz[k.at], g: c.gap[k.at] } : null);
  }
  return axes.get(U) ?? null;
}

// The openings of the loaded map. Install before the slopes are drawn: road.js and riverside.js ask for them.
export function openUnderpasses(cws) {
  const eb = cws.find((c) => c.dir === 1), wb = cws.find((c) => c.dir !== 1);
  axes.clear();
  if (!eb || !wb) return { list: [], roofed: () => null, open: () => null };
  for (const c of cws) cuts.set(c, findCuts(c));
  const list = [];
  for (const U of UNDERPASSES) {
    const a = axisOf(U, eb);
    if (!a || !cutsOf(wb).some((k) => k.U === U)) { axes.set(U, null); for (const c of cws) { const l = cutsOf(c), n = l.findIndex((k) => k.U === U); if (n >= 0) l.splice(n, 1); } continue; }
    // u runs along the underpass, + to the river, from the eastbound centre line; w across it
    const river = mix(RIVER.u0, RIVER.u1, portalAt(RIVER)), city = -(a.g * 2 + mix(CITY.u0, CITY.u1, portalAt(CITY)));
    list.push({ ...U, ...a, river, city, riverToe: RIVER.u1, cityToe: -(a.g * 2 + CITY.u1) });
  }
  const local = (o, x, z) => [(x - o.x) * o.nz - (z - o.z) * o.nx, (x - o.x) * o.nx + (z - o.z) * o.nz];
  const find = (x, z, hit) => {
    for (const o of list) {
      if (Math.abs(x - o.x) > 70 || Math.abs(z - o.z) > 70) continue;
      const [w, u] = local(o, x, z);
      if (hit(o, Math.abs(w), u)) return o;
    }
    return null;
  };
  return {
    list,
    // below the road, between the two mouths
    roofed: (x, z) => find(x, z, (o, w, u) => w <= OUT && u > o.city && u < o.river),
    // in the open cutting between a mouth and the foot of the bank
    open: (x, z) => find(x, z, (o, w, u) => {
      const t = u >= o.river ? (u - o.river) / (o.riverToe - o.river) : u <= o.city ? (u - o.city) / (o.cityToe - o.city) : -1;
      return t >= 0 && t <= 1 && w <= IN + SPLAY * t;
    }),
  };
}

// ---- the murals, one 2048 x 1024 sheet, two walls each
const ROW = 1024 / 6;
function murals() {
  const canvas = document.createElement('canvas'); canvas.width = 2048 * SHEET.k; canvas.height = 1024 * SHEET.k;
  const g = canvas.getContext('2d'), W = 2048, deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif';
  g.scale(SHEET.k, SHEET.k);
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wave = (y, amp, len, phase, fill, to) => { g.fillStyle = fill; g.beginPath(); g.moveTo(0, to); for (let x = 0; x <= W; x += 8) g.lineTo(x, y + Math.sin(x / len + phase) * amp + Math.sin(x / len * 2.3) * amp * .35); g.lineTo(W, to); g.fill(); };
  const line = (y, amp, len, phase, color, w) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); for (let x = 0; x <= W; x += 8) g.lineTo(x, y + Math.sin(x / len + phase) * amp + Math.sin(x / len * 2.3) * amp * .35); g.stroke(); };
  const text = (s, x, y, px, color) => { g.font = `800 ${px}px ${deva}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y); };
  const oval = (x, y) => { g.lineWidth = 8; g.strokeStyle = '#2d6f9f'; g.fillStyle = '#dfe9e0'; g.beginPath(); g.ellipse(x, y, 25, 41, 0, 0, 7); g.fill(); g.stroke(); text('स्वच्छ', x, y - 10, 17, '#275f86'); text('घाट', x, y + 13, 19, '#2b7d5d'); };
  const fish = (x, y, s, flip) => { g.save(); g.translate(x, y); g.scale(flip ? -s : s, s); g.fillStyle = '#6e7f88'; g.beginPath(); g.moveTo(-34, 14); g.quadraticCurveTo(-8, -28, 30, -4); g.lineTo(46, -4); g.lineTo(31, 4); g.quadraticCurveTo(-4, -2, -34, 14); g.fill(); g.beginPath(); g.moveTo(-34, 14); g.lineTo(-52, 6); g.lineTo(-42, 26); g.fill(); g.beginPath(); g.moveTo(-4, -14); g.lineTo(-12, -27); g.lineTo(8, -14); g.fill(); g.fillStyle = '#c9d1d1'; g.beginPath(); g.ellipse(4, 1, 22, 4, -.18, 0, 7); g.fill(); g.restore(); };
  const boat = (x, y) => { g.fillStyle = '#4b3324'; g.beginPath(); g.moveTo(x - 54, y - 8); g.quadraticCurveTo(x, y + 26, x + 54, y - 8); g.lineTo(x + 40, y + 3); g.lineTo(x - 40, y + 3); g.fill(); g.fillStyle = '#c0532f'; g.beginPath(); g.moveTo(x, y - 74); g.lineTo(x + 40, y - 14); g.lineTo(x, y - 14); g.fill(); g.fillRect(x - 3, y - 76, 4, 76); };
  const plant = (x, y, h) => { g.strokeStyle = '#5d7f34'; g.lineWidth = 7; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y - h * .5); g.stroke(); for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k - 3) * .42; g.fillStyle = k % 2 ? '#4f8a3c' : '#3f7634'; g.beginPath(); const X = x + Math.cos(a) * h * .55, Y = y - h * .5 + Math.sin(a) * h * .5; g.moveTo(x, y - h * .5); g.quadraticCurveTo(X * .6 + x * .4 + 9, Y - 12, X, Y); g.quadraticCurveTo(X * .5 + x * .5, Y + 13, x, y - h * .5); g.fill(); } };
  const basket = (x, y) => { g.fillStyle = '#b9863a'; g.beginPath(); g.moveTo(x - 36, y - 13); g.lineTo(x + 36, y - 13); g.lineTo(x + 25, y + 13); g.lineTo(x - 25, y + 13); g.fill(); for (let k = 0; k < 7; k++) { g.fillStyle = ['#d86a26', '#e0b13a', '#a8352b', '#6b8f3a'][k % 4]; g.beginPath(); g.arc(x - 27 + k * 9, y - 18 - (k % 3) * 5, 9, 0, 7); g.fill(); } };
  for (let row = 0; row < 6; row++) {
    g.save(); g.beginPath(); g.rect(0, row * ROW, W, ROW); g.clip(); g.translate(0, row * ROW);
    const kind = row >> 1, H = ROW, side = row & 1;
    if (kind === 1) {
      g.fillStyle = '#5fae8c'; g.fillRect(0, 0, W, H);
      wave(H * .3, 9, 78, side, '#d9d0b4', H); line(H * .62, 9, 60, side * 2, '#b9443a', 5); line(H * .65, 9, 60, side * 2, '#ebe4d2', 4); wave(H * .68, 9, 60, side * 2, '#62b08f', H);
      // the outer fifths are the wing walls: an emblem only where they are still high, no lettering
      for (const x of [345, 500, 1025, 1550, 1675]) oval(x + side * 30, H * .5);
      for (const x of [760, 1290]) text(side ? 'स्वच्छ गंगा, स्वच्छ पटना' : 'हर हर गंगे', x + side * 30, H * .47, 30, '#4d6f62');
    } else if (kind === 0) {
      const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#4e97bd'); sky.addColorStop(.55, '#a9cfd8'); g.fillStyle = sky; g.fillRect(0, 0, W, H);
      wave(H * .56, 5, 40, side, '#3f86a8', H); wave(H * .72, 6, 55, 1, '#2f6f93', H); line(H * .56, 5, 40, side, '#dcebec', 3);
      for (let x = 150 + side * 160; x < W; x += 420) { fish(x, H * .5, 1.05, side); boat(x + 215, H * .57); }
      text('छठ महापर्व की हार्दिक शुभकामनाएँ', W * .5, H * .16, 27, '#f2d23c');
    } else {
      g.fillStyle = side ? '#5fa9c4' : '#cf6331'; g.fillRect(0, 0, W, H); wave(H * .34, 7, 120, 0, side ? '#cdb58d' : '#d8b45a', H); wave(H * .66, 7, 90, 2, '#5f9dba', H);
      for (let x = 120 + side * 90; x < W; x += 400) { plant(x, H * .82, 100); basket(x + 150, H * .66); g.fillStyle = '#d8742c'; g.beginPath(); g.arc(x + 270, H * .4, 24, 0, 7); g.fill(); for (let q = 0; q < 12; q++) { g.save(); g.translate(x + 270, H * .4); g.rotate(q * Math.PI / 6); g.fillRect(28, -2, 11, 4); g.restore(); } }
    }
    // flood silt: tide marks, runs from the joints, chipped paint
    for (const [y, a] of [[.52, .16], [.68, .2], [.8, .26]]) { wave(H * y, 3, 210, y * 9, `rgba(141,122,94,${a})`, H); line(H * y, 3, 210, y * 9, `rgba(98,82,60,${a})`, 2); }
    for (let k = 0; k < 150; k++) { const x = R() * W, h = 20 + R() * 90; g.fillStyle = `rgba(70,60,46,${.03 + R() * .07})`; g.fillRect(x, 0, 2 + R() * 7, h); }
    for (let k = 0; k < 130; k++) { g.fillStyle = `rgba(150,143,128,${.25 + R() * .5})`; g.beginPath(); g.ellipse(R() * W, H * (.35 + R() * .65), 2 + R() * 11, 1 + R() * 5, R(), 0, 7); g.fill(); }
    for (let x = 0; x < W; x += 170) { g.fillStyle = 'rgba(50,46,38,.4)'; g.fillRect(x, 0, 2, H); }
    g.restore();
  }
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = SHEET.anisotropy;
  return t;
}

// daylight falls off from the mouths inwards
const daylight = (o, u) => { const d = Math.min(u - o.city, o.river - u); return d <= 0 ? 1 : mix(1, .3, Math.min(1, d / 13) ** .7); };
const tint = (g, shade) => {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(shade(p.getZ(i)), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
};
export const quad = (P, uv, n) => {
  const g = new THREE.BufferGeometry(), up = new THREE.Vector3().subVectors(new THREE.Vector3(...P[1]), new THREE.Vector3(...P[0])).cross(new THREE.Vector3().subVectors(new THREE.Vector3(...P[2]), new THREE.Vector3(...P[0])));
  const order = up.dot(new THREE.Vector3(...n)) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  g.setAttribute('position', new THREE.Float32BufferAttribute(order.flatMap((k) => P[k]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(order.flatMap((k) => uv?.[k] ?? [0, 0]), 2));
  g.computeVertexNormals();
  return g;
};
// a wall in the y-z plane, `thick` wide from x0 outwards (dir -1 or +1), with four corners of its own
function wall(k, dir, [x0, z0, y0], [x1, z1, y1], foot, thick, color) {
  const a = [[x0, foot, z0], [x1, foot, z1], [x1, y1, z1], [x0, y0, z0]], b = a.map(([x, y, z]) => [x + dir * thick, y, z]);
  for (const [P, n] of [[a, [-dir, 0, 0]], [b, [dir, 0, 0]], [[a[3], a[2], b[2], b[3]], [0, 1, 0]], [[a[1], a[2], b[2], b[1]], [0, 0, z1 - z0]], [[a[0], a[3], b[3], b[0]], [0, 0, z0 - z1]]]) k.push(paint(quad(P, null, n), color));
}

export function kurjiUnderpasses(scene, W, terrain, material, { low = false } = {}) {
  const under = W.underpass;
  if (!under?.list.length) return { count: 0 };
  const map = murals();
  const painted = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: .88, emissive: 0xffd9a0, emissiveMap: map, emissiveIntensity: 0 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xe9ebe6, roughness: .5, emissive: 0xfff0d2, emissiveIntensity: 0 });
  const CONCRETE = 0xa39d90, WORN = 0x8d877a, DUST = 0xb3a78f;
  for (const o of under.list) {
    const F = frame(o.x, o.z, o.nx, o.nz), y = -EMB, k = new LandmarkKit(), lamps = [], art = [], L = o.river - o.city, mid = (o.river + o.city) / 2;
    // from here on heights are above the city ground (y = -10)
    const roof = ROOF + EMB, top = TOP + EMB, foot = -.75, steps = Math.ceil(L / 3);
    const part = (g) => { k.solid.push(g); return g; };
    for (let n = 0; n < steps; n++) {
      const a = o.city + L * n / steps, b = o.city + L * (n + 1) / steps;
      for (const s of [-1, 1]) {
        const row = 1 - (o.mural * 2 + (s > 0 ? 1 : 0)) / 6, uv = (u, v) => [s < 0 ? 1 - (u - o.city) / L : (u - o.city) / L, row - 1 / 6 + v / 6 + (v ? -.002 : .002)];
        art.push(tint(quad([[s * IN, 0, a], [s * IN, 0, b], [s * IN, roof, b], [s * IN, roof, a]], [uv(a, 0), uv(b, 0), uv(b, 1), uv(a, 1)], [-s, 0, 0]), (u) => daylight(o, u)));
      }
      const shade = (g, color) => { const c = new THREE.Color(color), p = g.attributes.position, m = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const d = daylight(o, p.getZ(i)); m.set([c.r * d, c.g * d, c.b * d], i * 3); } g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(m, 3)); return part(g); };
      shade(quad([[-IN, roof, a], [IN, roof, a], [IN, roof, b], [-IN, roof, b]], null, [0, -1, 0]), 0x9c988c);
      // dusty concrete floor over the terrain, and the raised footway on the river-bound right
      const ground = (w, u) => { const [x, z] = F.at(w, u); return terrain.at(x, z) + EMB + .05; };
      shade(quad([[-IN, ground(-IN, a), a], [WALK, ground(WALK, a), a], [WALK, ground(WALK, b), b], [-IN, ground(-IN, b), b]], null, [0, 1, 0]), DUST);
      shade(quad([[WALK, .85, a], [IN, .85, a], [IN, .85, b], [WALK, .85, b]], null, [0, 1, 0]), 0xaaa08c);
      shade(quad([[WALK, foot, a], [WALK, .85, a], [WALK, .85, b], [WALK, foot, b]], null, [-1, 0, 0]), WORN);
    }
    for (const u of [o.city, o.river]) {
      const out = u === o.river ? 1 : -1, toe = u === o.river ? o.riverToe : o.cityToe;
      // head wall, its worn edge, and the wing walls down the cut
      k.box(OUT * 2 + .1, .95, .4, 0, roof, u + out * .02, CONCRETE).box(OUT * 2 + .3, .1, .52, 0, roof + .95, u + out * .02, 0xb5afa1);
      for (const s of [-1, 1]) {
        wall(k.solid, s, [s * IN, u, top + .4], [s * (IN + SPLAY), toe, .25], foot, .35, CONCRETE);
        const row = 1 - (o.mural * 2 + (s > 0 ? 1 : 0)) / 6, v = (h) => row - 1 / 6 + Math.min(1, h / roof) / 6 * .985 + .001, flip = (s < 0) === (out > 0), U = (t) => flip ? .2 - t * .2 : .8 + t * .2;
        art.push(tint(quad([[s * (IN - .012), 0, u], [s * (IN + SPLAY - .012), 0, toe], [s * (IN + SPLAY - .012), .25, toe], [s * (IN - .012), top + .38, u]], [[U(0), v(0)], [U(1), v(0)], [U(1), v(.25)], [U(0), v(top + .38)]], [-s, 0, 0]), () => 1));
      }
      // rough steps up to the footway
      for (let n = 0; n < 5; n++) k.box(IN - WALK - .1, .17 * (5 - n) + .5, .34, (IN + WALK) / 2 + .02, -.5, u + out * (.17 + n * .34), n % 2 ? 0x9f9889 : 0xaaa394);
    }
    // the white height frame, a third of the way in from the river
    const h = o.river - L / 3;
    for (const x of [-IN + .12, WALK - .1]) k.box(.12, 3.7, .12, x, -.3, h, 0xe4e2da);
    k.box(IN + WALK, .14, .14, (WALK - IN) / 2, 3.4, h, 0xe4e2da);
    for (let u = o.city + 6; u < o.river - 3; u += 9) lamps.push(new THREE.BoxGeometry(.12, .07, 1.25).translate(-.6, roof - .06, u));
    placeParts(scene, { name: 'Ganga Path underpass ' + o.id, F, y, groups: [[k.solid, material], [art, painted], [lamps, lamp]], range: 1500, castPrint: true });
    // the bank round the river mouth has gone wild
    overgrow(scene, 'underpass creeper ' + o.id, F, { u0: RIVER.u0 + .3, u1: RIVER.u1 - .4, y0: RIVER.y0 + EMB, y1: RIVER.y1 + EMB, reach: 44, seed: 900 + o.mural * 7, low,
      top: { u: o.river - .5, y: top + .5 }, free: (w, u) => Math.abs(w) > OUT + 1.1 + (u > o.river ? SPLAY * (u - o.river) / (o.riverToe - o.river) : 0) });
    // walls keep cars and people in; everything above road level passes over them
    const block = (w, u, hw, hl, height, turn = 0) => { const [x, z] = F.at(w, u); W.addOBB(x, z, hw, hl, F.yaw + turn, -EMB - .8, height + .8); };
    for (const s of [-1, 1]) {
      block(s * (IN + .18), mid, .18, L / 2, roof);
      for (const [u, toe] of [[o.city, o.cityToe], [o.river, o.riverToe]]) for (let n = 0; n < 3; n++) {
        const a = (n + .5) / 3, turn = Math.atan2(s * SPLAY, toe - u);
        block(s * (IN + .18 + SPLAY * a), mix(u, toe, a), .18, Math.abs(toe - u) / 6 + .05, mix(top + .4, .25, (n + .15) / 3), Math.abs(turn) > Math.PI / 2 ? turn + Math.PI : turn);
      }
    }
    block((IN + WALK) / 2 + .02, mid, (IN - WALK) / 2, L / 2 + 1.7, .85);
  }
  W.nightSet.push((n) => { lamp.emissiveIntensity = 2.2 * n; painted.emissiveIntensity = .16 * n; });
  return { count: under.list.length, at: under.list.map((o) => ({ id: o.id, length: +(o.river - o.city).toFixed(1) })) };
}
