// Gate No. 88A on the river side of Ashok Rajpath, just east of the lane of Gate No. 88.
//
// verified (ride of 2026): from west to east a front of grey stone cladding with a white perforated screen on top and thin
//   plants in ochre pots before it, a pale blue wall with "88A" in blue letters, a blue steel gate of bars with silver
//   slats at the top between white posts with yellow caps, and a wall of rough ochre plaster; broken slabs before it.
// approx: that this is the place (it comes just before Gate No. 88 on the ride), every size, the red letter box' shape.
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { LandmarkKit, frame, holdFrontage, placeParts, printSheet, quadFace, roadside } from './kurji-kit.js';

export const GATE88A = { z0: -4052, z1: -4024.5, off: 6.05 };
const WHITE = 0xc4c5c0, YELLOW = 0xd9b32a, BLUE = 0x1f4f9c, SILVER = 0xb9c0c4, OCHRE = 0x94703c, POT = 0xb07f3c, STONE = 0x7f7d78;

function sheet() {
  return printSheet(1024, 512, (g, cell) => {
    const R = rng(881);
    cell('ochre', 0, 0, 512, 256, (w, h) => {   // a rough coat thrown on with the trowel
      g.fillStyle = '#94703c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 5200; i++) { g.fillStyle = ['rgba(92,62,26,.2)', 'rgba(196,154,92,.2)', 'rgba(140,98,46,.24)'][i % 3]; g.fillRect(R() * w, R() * h, 1 + R() * 5, 1 + R() * 2.4); }
      const f = g.createLinearGradient(0, h, 0, h * .7); f.addColorStop(0, 'rgba(86,74,44,.7)'); f.addColorStop(1, 'rgba(86,74,44,0)'); g.fillStyle = f; g.fillRect(0, h * .7, w, h * .3);
    });
    cell('name', 512, 0, 384, 256, (w, h) => {
      g.fillStyle = '#a9bccb'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) { g.fillStyle = `rgba(96,104,104,${.04 + R() * .08})`; g.fillRect(R() * w, 0, 2 + R() * 12, 20 + R() * 120); }
      g.font = '800 84px Arial,sans-serif'; g.fillStyle = '#1d4690'; g.fillText('88A', w * .72, 84);
      const f = g.createLinearGradient(0, h, 0, h * .72); f.addColorStop(0, 'rgba(96,84,62,.6)'); f.addColorStop(1, 'rgba(96,84,62,0)'); g.fillStyle = f; g.fillRect(0, h * .7, w, h * .3);
    });
    cell('stone', 0, 256, 512, 256, (w, h) => {
      g.fillStyle = '#57554f'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) for (let x = -R() * 40; x < w;) { const l = 26 + R() * 54, t = 104 + R() * 62; g.fillStyle = `rgb(${t},${t - 3},${t - 9})`; g.fillRect(x, y + 1, l - 2, 14); x += l; }
    });
    cell('screen', 512, 256, 384, 256, (w, h) => {   // pressed blocks with a round opening each
      g.fillStyle = '#c6c7c2'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) { g.fillStyle = '#7f858a'; g.beginPath(); g.arc(x * 32 + 16, y * 32 + 16, 10.5, 0, 7); g.fill(); g.strokeStyle = '#aaaca8'; g.lineWidth = 2; g.strokeRect(x * 32, y * 32, 32, 32); }
    });
  });
}

// a: along the road, to the right as seen from it; the front faces +z
export function dighaGate88A(scene, W, terrain, solid, half) {
  const { z0, z1, off } = GATE88A, line = roadside(W, z0, z1, true, half + off, .5); if (line.length < 12) return null;
  const a = line[0], b = line.at(-1), len = Math.hypot(b.x - a.x, b.z - a.z), mid = line[line.length >> 1], F = frame((a.x + b.x) / 2, (a.z + b.z) / 2, mid.nx, mid.nz), y = terrain.at(F.x, F.z);
  // which way +a runs along the road: the pieces are laid from the west end
  const [ex, ez] = F.at(1), dir = (ex - F.x) * (b.x - a.x) + (ez - F.z) * (b.z - a.z) > 0 ? 1 : -1, at = (s) => dir * (s - len / 2);
  const k = new LandmarkKit(), P = sheet(), wall = (s0, s1, h, t, color, d = 0) => { k.box(s1 - s0, h + .45, t, at((s0 + s1) / 2), -.45, d, color); const [x, z] = F.at(at((s0 + s1) / 2), d); W.addOBB(x, z, (s1 - s0) / 2, t / 2 + .04, F.yaw, y - .3, h + .3); };
  const face = (id, s0, s1, y0, h, d) => k.print.push(quadFace(P.regions[id], [Math.min(at(s0), at(s1)), y0, d], [Math.max(at(s0), at(s1)), y0, d], [Math.max(at(s0), at(s1)), y0 + h, d], [Math.min(at(s0), at(s1)), y0 + h, d]));
  // stone front with the screen and five pots
  wall(0, 5.2, 1.25, .24, STONE); face('stone', 0, 5.2, 0, 1.25, .123); k.box(5.3, .08, .34, at(2.6), 1.25, 0, WHITE);
  k.box(5.2, 1.5, .1, at(2.6), 1.33, 0, WHITE); face('screen', 0, 2.6, 1.36, 1.44, .054); face('screen', 2.6, 5.2, 1.36, 1.44, .054);
  for (let i = 0; i < 5; i++) {
    const p = at(.6 + i); k.cyl(.13, .17, 1.33, 1.6, p, .02, POT, 10);
    for (let j = 0; j < 9; j++) k.add(new THREE.ConeGeometry(.035, .62 + j % 3 * .12, 4).translate(0, .3, 0).rotateZ(.25 + j % 3 * .16).rotateY(j * 2.4).translate(p, 1.58, .02), j % 2 ? 0x55702f : 0x6b8238);
  }
  // pale blue wall with the letters, white post, gate, white post, ochre wall
  wall(5.2, 8, 2, .24, 0xa9bccb); face('name', 5.2, 8, 0, 2, .123); k.box(2.8, .09, .32, at(6.6), 2, 0, YELLOW);
  for (const s of [8.2, 11.6]) { k.box(.42, 2.95, .42, at(s), -.45, 0, WHITE).box(.56, .16, .56, at(s), 2.5, 0, YELLOW).box(.5, .08, .5, at(s), 2.42, 0, YELLOW); const [x, z] = F.at(at(s)); W.addOBB(x, z, .22, .22, F.yaw, y - .3, 2.9); }
  { const [x, z] = F.at(at(9.9)); W.addOBB(x, z, 1.5, .08, F.yaw, y - .3, 2.7); }
  for (const [s0, s1] of [[8.45, 9.87], [9.93, 11.35]]) {
    const c = at((s0 + s1) / 2), w = s1 - s0;
    for (const h of [.1, 1.2, 1.72, 2.26]) k.box(w, .06, .05, c, h, 0, BLUE);
    for (const e of [-1, 1]) k.box(.06, 2.22, .06, c + e * (w / 2 - .03), .1, 0, BLUE);
    k.box(w - .1, 1.6, .012, c, .14, -.02, 0x1a4488);
    for (let i = 1; i < 12; i++) k.box(.028, 1.62, .03, c + (i / 12 - .5) * w, .12, .012, BLUE);
    for (let i = 0; i < 4; i++) k.box(w - .1, .055, .02, c, 1.83 + i * .11, 0, SILVER);
  }
  k.box(.34, .74, .05, at(11.05), .72, .05, 0xb3241c);
  wall(11.85, len, 1.75, .24, OCHRE);
  for (let s = 11.85; s < len - .1; s += 4) face('ochre', s, Math.min(len, s + 4), 0, 1.75, .123);
  for (const s of [11.85, len]) k.box(.1, 1.8, .3, at(s), 0, 0, OCHRE);
  // slabs of the footway, lifted and broken, with weeds along the foot of the ochre wall
  const R = rng(88);
  for (let i = 0; i < 9; i++) k.add(new THREE.BoxGeometry(.7 + R() * .5, .06, .5 + R() * .3).rotateX((R() - .5) * .07).rotateZ((R() - .5) * .07).rotateY((R() - .5) * .5).translate(at(12.4 + i * 1.45), .165, .75 + R() * .25), [0x9b968a, 0x8c877b, 0xa6a193][i % 3]);
  for (let i = 0; i < 70; i++) { const s = 12 + R() * (len - 12.2); k.add(new THREE.ConeGeometry(.02, .1 + R() * .14, 3).rotateZ((R() - .5) * .9).translate(at(s), .2, .16 + R() * .14), i % 2 ? 0x5f7a36 : 0x748a45); }
  placeParts(scene, { name: 'Gate No. 88A', F, y, groups: [[k.solid, solid], [k.print, P.material]], range: 420 });
  for (let s = 0; s <= len; s += .8) for (const d of [-1, .8, 1.6]) holdFrontage(W, ...F.at(at(s), d));
  return { len: Math.round(len * 10) / 10, dir };
}
