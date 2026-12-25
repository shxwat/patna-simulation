// The flood wall along the river side of Ashok Rajpath from Gate No. 88 to Gate No. 96, with an opening at every lane.
//
// verified: the wall belongs to the Patna Town Protection works built after the flood of 1975; its openings are the
//   numbered gates; land and houses lie between it and the Ganga Path (reports on the riverfront and the 2019 flood); at
//   Gate No. 93 its top stands .77 m over the highest flood level, and timber .6 m high is kept to go on top (ETV Bharat);
//   gate numbers and lanes as in kurji-gates.js.
//   Seen by Gate No. 93 (ride of 2025): 1.5 to 1.7 m high over the footway, smooth, painted white, one run without posts;
//   the gate's number and lines of adverts in small blue-violet hand lettering; bare earth and a low kerb before it.
// approx: the paint further from Gate No. 93 and the wall paintings there, the ends at the lanes, and the exact line, just
//   behind the footway.
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { streetWidth } from './network.js';
import { LandmarkKit, frame, holdFrontage, placeParts, printSheet, quadFace, roadside } from './kurji-kit.js';
import { GATES } from './kurji-gates.js';

export const FLOOD_WALL = { z0: -4636, z1: -4046, wall1: -4052, off: 6.05, height: 1.62 };   // off: metres from the kerb to its middle
const BAY = 4, T = .125, FOOT = .45, BLOCK = 100, WHITE93 = [-4446, -4322];   // the stretch that is painted white
const CEMENT = 0x9a958a, POST = 0xa29d92, PALE = 0xb4afa3, WHITE = 0xb6bcc0, STEEL = 0x4d4a44, TIMBER = 0x6f5638;
// panels: plain ones, paintings, white ones with and without lettering
const GREY = [0, 1, 2, 11, 0, 2], ADS = [5, 6, 7, 8, 9, 10], PALES = [3, 4, 3, 13], LETTERED = [12, 14];

function sheet() {
  const deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif';
  return printSheet(2048, 1024, (g, cell) => {
    const R = rng(1976), text = (s, x, y, px, color, max) => { g.font = `800 ${px}px ${deva}`; g.fillStyle = color; g.fillText(s, x, y, max); };
    const plaster = (w, h, base, cracks = 4) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {   // soft patches where it has dried unevenly
        const x = R() * w, y = R() * h, r = 24 + R() * 80, tone = R() < .55 ? '66,60,50' : '222,214,196', f = g.createRadialGradient(x, y, 0, x, y, r);
        f.addColorStop(0, `rgba(${tone},${.05 + R() * .1})`); f.addColorStop(1, `rgba(${tone},0)`); g.fillStyle = f; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      for (let i = 0; i < 1400; i++) { g.fillStyle = R() < .5 ? 'rgba(60,54,44,.12)' : 'rgba(230,222,204,.12)'; g.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2); }
      for (let i = 0; i < cracks; i++) { g.strokeStyle = 'rgba(48,42,34,.35)'; g.lineWidth = 1; g.beginPath(); let x = R() * w, y = R() * h * .4; g.moveTo(x, y); for (let k = 0; k < 7; k++) g.lineTo(x += (R() - .5) * 26, y += R() * 26); g.stroke(); }
    };
    // black algae running down from the coping, rising damp and splashed mud along the foot
    const weather = (w, h, k = 1) => {
      g.globalAlpha = k;
      for (let i = 0; i < 46; i++) { const x = R() * w, l = 14 + R() * R() * 150, f = g.createLinearGradient(0, 0, 0, l); f.addColorStop(0, `rgba(28,28,24,${.18 + R() * .3})`); f.addColorStop(1, 'rgba(28,28,24,0)'); g.fillStyle = f; g.fillRect(x, 0, 3 + R() * 16, l); }
      const f = g.createLinearGradient(0, h, 0, h * .62); f.addColorStop(0, 'rgba(88,70,48,.72)'); f.addColorStop(.4, 'rgba(104,86,62,.34)'); f.addColorStop(1, 'rgba(104,86,62,0)'); g.fillStyle = f; g.fillRect(0, h * .6, w, h * .4);
      for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(82,62,40,${.12 + R() * .25})`; g.beginPath(); g.ellipse(R() * w, h - R() * R() * 90, 1 + R() * 2.5, 1 + R() * 2, 0, 0, 7); g.fill(); }
      g.globalAlpha = 1;
    };
    const bricks = (x, y, rx, ry) => {
      g.save(); g.beginPath(); for (let k = 0; k <= 18; k++) { const a = k / 18 * 6.283, q = .78 + R() * .34; g[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * rx * q, y + Math.sin(a) * ry * q); } g.clip();
      g.fillStyle = '#8a7a68'; g.fillRect(x - rx * 1.3, y - ry * 1.3, rx * 2.6, ry * 2.6);
      for (let j = -9; j < 10; j++) for (let i = -9; i < 10; i++) { g.fillStyle = ['#8d4c37', '#9a563d', '#7e4433'][(i * 7 + j * 3 + 99) % 3]; g.fillRect(x + i * 29 + (j & 1) * 14, y + j * 10, 27, 8.4); }
      g.restore();
    };
    const W = 512, H = 202, at = (i) => [i % 4 * W, Math.floor(i / 4) * (H + 2)], K = .74;
    // a painting keeps its proportions on the low wall
    const panel = (i, base, draw, worn = 1) => cell('p' + i, ...at(i), W, H, (w, h) => { plaster(w, h, base, worn < 1 ? 1 : 4); if (i > 4 && i < 11) { g.save(); g.translate(w * (1 - K) / 2, 0); g.scale(K, K); draw(w, h / K); g.restore(); } else draw?.(w, h); weather(w, h, worn); });
    panel(0, '#a7a195'); panel(1, '#b0a897', (w, h) => bricks(120, h - 30, 70, 34)); panel(2, '#9f998d', () => bricks(400, 60, 46, 26)); panel(11, '#a39a88', (w, h) => { bricks(300, h - 16, 100, 24); });
    // white, with small blue-violet writing by hand here and there
    const hand = (s, x, y, px, max) => text(s, x, y, px, '#4a4590', max);
    panel(3, '#bcc3c8', null, .34); panel(4, '#b4bbbf', null, .46); panel(13, '#c0c5c7', (w) => { g.globalAlpha = .6; hand('किराये पर मकान', w * .3, 58, 26, 200); g.globalAlpha = 1; }, .4);
    panel(12, '#bcc3c8', (w) => { hand('नल एवं बिजली मिस्त्री', w * .46, 56, 34, 330); hand('बोरिंग का काम होता है', w * .5, 96, 27, 330); }, .34);
    panel(14, '#b9c0c4', (w) => { hand('कोचिंग • कक्षा 6 से 10', w * .5, 54, 33, 340); hand('गेट नं० 93 के सामने', w * .55, 94, 27, 300); }, .4);
    const paintOn = (color) => { g.globalAlpha = .82; g.fillStyle = color; g.fillRect(20, 26, W - 40, 184); g.globalAlpha = 1; };
    panel(5, '#a7a195', (w) => { paintOn('#dcd6c4'); text('दीवार पर पेशाब करना', w / 2, 82, 50, '#a3241f', w - 70); text('सख़्त मना है', w / 2, 148, 50, '#a3241f', w - 70); });
    panel(6, '#b0a897', (w) => { paintOn('#2f6f4d'); text('स्वच्छ दीघा, सुंदर पटना', w / 2, 84, 50, '#f3f0df', w - 70); text('कचरा कूड़ेदान में डालें', w / 2, 146, 38, '#f0d86a', w - 70); });
    panel(7, '#a39e92', (w) => { paintOn('#d8bd45'); text('टाइल्स • मार्बल • सेनेटरी', w / 2, 82, 46, '#7d1c1c', w - 70); text('थोक एवं खुदरा', w / 2, 146, 42, '#1f2f56', w - 70); });
    panel(8, '#a7a195', (w) => { paintOn('#2b5b93'); text('सरिया • सीमेंट • बालू', w / 2, 82, 48, '#f5f2e6', w - 70); text('घर बनाने का सामान', w / 2, 146, 42, '#f3da58', w - 70); });
    panel(9, '#aca598', (w) => { paintOn('#d9d3c6'); text('गंगा को निर्मल रखें', w / 2, 84, 54, '#1d4d86', w - 70); text('नाले में प्लास्टिक न फेंकें', w / 2, 148, 38, '#2c6a43', w - 70); });
    panel(10, '#a39e92', () => {   // layers of torn handbills
      for (let i = 0; i < 13; i++) { const x = 24 + i * 36 + R() * 14, y = 46 + R() * 50, w = 32 + R() * 26, h = 44 + R() * 28; g.save(); g.translate(x, y); g.rotate((R() - .5) * .16); g.fillStyle = ['#d8d2bf', '#c9b34a', '#b9cbd0', '#cf8a86', '#a9c295'][i % 5]; g.fillRect(0, 0, w, h * (.6 + R() * .4)); g.fillStyle = 'rgba(40,36,40,.55)'; for (let k = 0; k < 4; k++) g.fillRect(4, 6 + k * 9, w * (.4 + R() * .4), 4); g.restore(); }
    });
    // the gate's number, written straight on the white
    GATES.filter(([n]) => n >= 88).forEach(([n], i) => cell('n' + n, i * 224, 820, 220, 200, (w, h) => {
      g.fillStyle = '#bcc3c8'; g.fillRect(0, 0, w, h); hand('गेट नं०', w * .44, 62, 50, w - 60); g.font = 'italic 700 82px Arial,sans-serif'; g.fillStyle = '#433e8c'; g.fillText(String(n), w * .56, 136);
      for (let k = 0; k < 16; k++) { g.fillStyle = `rgba(150,146,136,${.06 + R() * .12})`; g.fillRect(R() * w, R() * h, 2 + R() * 26, 1 + R() * 3); }
    }));
  });
}

export function dighaFloodWall(scene, W, terrain, solid) {
  const { z0, z1, wall1, off, height } = FLOOD_WALL;
  const road = W.streets.find((s) => /^ashok rajpath$/i.test(s.name || '') && s.ow && !s.br && s.pts.some((p, i) => i && p[1] > z0 && p[1] < z1 && (p[1] > s.pts[i - 1][1]) === (s.ow === 1)));
  if (!road) return null;
  const line = roadside(W, z0, wall1, true, streetWidth(road) / 2 + off, .5);
  // a lane that crosses the wall opens it: half its width and a hand to spare
  const lanes = W.streets.filter((s) => !s.br && !/^ashok rajpath$/i.test(s.name || '') && s.pts.some(([x, z]) => z > z0 - 60 && z < z1 + 60 && x > 2660 && x < 2900));
  const inLane = (x, z) => lanes.some((s) => s.pts.some((q, i) => {
    if (!i) return false;
    const [ax, az] = s.pts[i - 1], dx = q[0] - ax, dz = q[1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(ax + dx * t - x, az + dz * t - z) < streetWidth(s) / 2 + .5;
  }));
  const runs = []; let run = [];
  for (const p of line) if (inLane(p.x, p.z) || W.trafficSurfaceAt?.(p.x, p.z, terrain.at(p.x, p.z), .4)) { if (run.length > 4) runs.push(run); run = []; } else run.push(p);
  if (run.length > 4) runs.push(run);

  const P = sheet(), R = rng(4093), blocks = new Map(), stats = { length: 0, bays: 0, gates: [] };
  const blockAt = (x, z) => {
    const key = Math.floor(z / BLOCK);
    if (!blocks.has(key)) blocks.set(key, { F: frame(x, z, 0, 1), y: terrain.at(x, z), k: new LandmarkKit() });
    return blocks.get(key);
  };
  const block = (B, x, z, w, h, d, y0, yaw, color) => B.k.add(new THREE.BoxGeometry(w, h, d).rotateY(yaw).translate(x - B.F.x, y0 + h / 2 - B.y, z - B.F.z), color);
  W.floodGates = new Set();
  const numbered = (p) => GATES.reduce((best, [n, x, z]) => { const d = Math.hypot(x - p.x, z - p.z); return d < 24 && (!best || d < best.d) ? { n, d } : best; }, null)?.n;
  runs.forEach((points, ri) => {
    const n = Math.max(1, Math.round(points.length * .5 / BAY)), pick = (i) => points[Math.round(i / n * (points.length - 1))];
    let last = -1, bright = false;
    for (let i = 0; i < n; i++) {
      const a = pick(i), b = pick(i + 1), len = Math.hypot(b.x - a.x, b.z - a.z), tx = (b.x - a.x) / len, tz = (b.z - a.z) / len, yaw = Math.atan2(tx, tz);
      const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, B = blockAt(mx, mz), ya = terrain.at(a.x, a.z), yb = terrain.at(b.x, b.z), y = (ya + yb) / 2;
      // n towards the road
      const nx = -tz, nz = tx, L = (p, s, h) => [p.x + nx * T * s - B.F.x, h - B.y, p.z + nz * T * s - B.F.z];
      // white by Gate No. 93 and beside every numbered gate, elsewhere bare plaster with a painting now and then
      const beside = GATES.some(([g, x, z]) => g >= 88 && Math.hypot(x - mx, z - mz) < 23); bright = beside || mz > WHITE93[0] && mz < WHITE93[1];
      const from = bright ? R() < .3 && !beside ? LETTERED : PALES : R() < .24 ? ADS : GREY; let id = from[Math.floor(R() * from.length)];
      if (id === last) id = from[(from.indexOf(id) + 1) % from.length]; last = id;
      const [u0, v0, u1, v1] = P.regions['p' + id], cut = [u0, v0, u0 + (u1 - u0) * Math.min(1, len / BAY), v1], back = P.regions['p' + (i % 2 ? 0 : 2)];
      B.k.print.push(quadFace(cut, L(a, 1, ya), L(b, 1, yb), L(b, 1, yb + height - .1), L(a, 1, ya + height - .1)), quadFace(back, L(b, -1, yb), L(a, -1, ya), L(a, -1, ya + height - .1), L(b, -1, yb + height - .1)));
      block(B, mx, mz, T * 2 + .1, FOOT + .26, len, y - FOOT, yaw, CEMENT);                        // concrete toe, let into the ground
      block(B, mx, mz, T * 2 + .02, .1, len + .02, y + height - .1, yaw, bright ? WHITE : PALE);   // a smooth top, flush with the faces
      W.addOBB(mx, mz, T + .05, len / 2, yaw, y - .3, height + .3);
      for (const s of [.25, .75]) holdFrontage(W, a.x + (b.x - a.x) * s - nx * 1.3, a.z + (b.z - a.z) * s - nz * 1.3);   // no second wall behind it
      stats.length += len; stats.bays++;
    }
    for (const [p, out] of [[points[0], -1], [points.at(-1), 1]]) {
      const yaw = Math.atan2(p.tx, p.tz), y = terrain.at(p.x, p.z), B = blockAt(p.x, p.z), first = !ri && out < 0, end = ri === runs.length - 1 && out > 0;
      const x = p.x + p.tx * out * .12, z = p.z + p.tz * out * .12;
      block(B, x, z, .36, height + .02 + FOOT, .5, y - FOOT, yaw, numbered(p) ? WHITE : POST);
      W.addOBB(x, z, .2, .26, yaw, y - .3, height + .3);
      if (first || end) continue;
      // the steel channel that takes the flood planks, on the side of the opening
      for (const s of [-1, 1]) block(B, x + p.tx * out * .26 + p.nx * s * .1, z + p.tz * out * .26 + p.nz * s * .1, .03, height, .06, y, yaw, STEEL);
      const g = numbered(p); if (!g) continue;
      W.floodGates.add(g); stats.gates.push([g, Math.round(x * 10) / 10, Math.round(z * 10) / 10]);
      const face = (cx, cz, w, h, y0, d) => {   // seen from the road: left is towards -z
        const A = [cx - p.tx * w / 2 + p.nx * d - B.F.x, y0 - B.y, cz - p.tz * w / 2 + p.nz * d - B.F.z], C = [cx + p.tx * w / 2 + p.nx * d - B.F.x, y0 - B.y, cz + p.tz * w / 2 + p.nz * d - B.F.z];
        B.k.print.push(quadFace(P.regions['n' + g], A, C, [C[0], C[1] + h, C[2]], [A[0], A[1] + h, A[2]]));
      };
      if (points.length > 8) { const m = points[out < 0 ? 4 : points.length - 5]; face(m.x, m.z, 1.05, .95, y + .52, T + .012); }
      // timber for the slots, kept on edge behind the wall beside it
      if (g === 93 || g === 88) { const m = points[out < 0 ? 5 : points.length - 6]; if (out < 0 && m) for (let k = 0; k < 4; k++) block(B, m.x - m.nx * (.24 + k * .07), m.z - m.nz * (.24 + k * .07), .055, .28, 3.1, y + .16, yaw, k & 1 ? TIMBER : 0x7d6241); }
    }
  });
  for (const { F, y, k } of blocks.values()) placeParts(scene, { name: 'Digha flood wall', F, y, groups: [[k.solid, solid], [k.print, P.material]], range: 900 });
  stats.length = Math.round(stats.length);
  return stats;
}
