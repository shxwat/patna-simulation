// What a Patna driver counts off between Kurji More and Digha: the police help booth, the overhead water tank, the red
// Kali temple and the green board at Balupar, the yellow building at Digha.
//
// verified: the booth with "MAY I HELP YOU" on the north-east side of Kurji More, the white and pale blue tank on
//   columns north of the road by the Kurji bridge, the board (rides of 2020, 2021 and 2023); the temple's red front,
//   its balcony letters and open lower hall (August 2025); the yellow single-storey building with a frieze of maroon and
//   white pointed arches, on the south side west of the haat (2025).
// approx: every size; the tank's place, worked out from its bearing in two frames of a ride (within some 40 m); the
//   temple's and the yellow building's place along the south side; what the photographs do not show.
import * as THREE from 'three';
import { pavedStreets } from './network.js';
import { plantTree } from './kurji-ground.js';
import { LandmarkKit, frame, placeLandmark, placeParts, printSheet, roundMaterial, takeGround } from './kurji-kit.js';

const RED = 0xb81f2d, DEEP = 0x553234, PANEL = 0xd9303c, WHITE = 0xdfe2de, BLUEBAND = 0x9fc3d8, STONE = 0x9c9384, YELLOW = 0xe0ae35, OCHRE = 0xc98f2a;

function sheet() {
  const deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif';
  return printSheet(1024, 1024, (g, cell) => {
    const text = (s, x, y, px, color, max, font = deva) => { g.font = `800 ${px}px ${font}`; g.fillStyle = color; g.fillText(s, x, y, max); };
    cell('kali', 0, 0, 1024, 90, (w, h) => { g.clearRect(0, 0, w, h); g.letterSpacing = '10px'; text('JAY  MAA  KALI  BALUPAR', w / 2, h / 2 + 3, 64, '#efe6e0', w - 30, 'Arial,sans-serif'); g.letterSpacing = '0px'; });
    cell('shrine', 0, 94, 400, 200, (w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#160c0c'); f.addColorStop(1, '#3a1c1a'); g.fillStyle = f; g.fillRect(0, 0, w, h); g.fillStyle = '#3d2424'; for (const x of [0, w * .33, w * .66, w - 12]) g.fillRect(x, 0, 12, h); });
    cell('help', 410, 94, 610, 96, (w, h) => { g.fillStyle = '#1d2c72'; g.fillRect(0, 0, w, h); text('MAY I HELP YOU', w / 2, h / 2 + 3, 66, '#f1f2f0', w - 40, 'Arial,sans-serif'); });
    cell('police', 430, 660, 590, 200, (w, h) => { g.fillStyle = '#b92a2c'; g.fillRect(0, 0, w, h); text('यातायात पुलिस', w / 2, 56, 76, '#f6f1df', w - 40); text('सहायता केंद्र', w / 2, 146, 76, '#f6f1df', w - 40); });
    cell('board', 0, 300, 420, 560, (w, h) => {
      g.fillStyle = '#0d6b4a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#eef1ec'; g.lineWidth = 7; g.strokeRect(12, 12, w - 24, h - 24);
      [['↑', 'जे.पी. सेतु'], ['↑', 'दीघा'], ['↑', 'दानापुर'], ['←', 'पाटलिपुत्र'], ['→', 'जे.पी. गंगा पथ'], ['↓', 'कुर्जी मोड़']].forEach(([a, s], i) => { g.textAlign = 'left'; text(a, 36, 66 + i * 84, 52, '#eef1ec', 60); text(s, 106, 66 + i * 84, 50, '#eef1ec', w - 140); });
      g.textAlign = 'center';
    });
    // the frieze: maroon and white pointed arches on yellow
    cell('arches', 430, 300, 590, 118, (w, h) => { g.fillStyle = '#7d2430'; g.fillRect(0, 0, w, h); for (let i = 0; i < 10; i++) { const x = (i + .5) * w / 10; for (const [r, c] of [[24, '#ece6da'], [15, '#8c2a35'], [8, '#e4b33d']]) { g.fillStyle = c; g.beginPath(); g.moveTo(x - r, h); g.lineTo(x - r, h * .48 + (24 - r)); g.quadraticCurveTo(x - r, h * .24 + (24 - r), x, h * .1 + (24 - r) * 1.3); g.quadraticCurveTo(x + r, h * .24 + (24 - r), x + r, h * .48 + (24 - r)); g.lineTo(x + r, h); g.fill(); } } });
    cell('shutter', 430, 424, 290, 230, (w, h) => { g.fillStyle = '#6d7f86'; g.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 9) { g.fillStyle = 'rgba(28,38,42,.45)'; g.fillRect(0, y, w, 3); } g.fillStyle = 'rgba(96,78,54,.35)'; g.fillRect(0, h * .8, w, h * .2); });

  });
}

// overhead tank: eight columns with three rings of ties, a cone, a drum with a gallery round it
function tank() {
  const k = new LandmarkKit(), legs = 8, r0 = 3.9, r1 = 3.35, H = 16;
  k.cyl(4.6, 4.6, -.8, .4, 0, 0, STONE, 20);
  for (let i = 0; i < legs; i++) {
    const a = i / legs * Math.PI * 2, tilt = Math.atan2(r0 - r1, H);
    k.add(new THREE.CylinderGeometry(.23, .27, H + .3, 8).rotateX(-tilt).translate(0, H / 2, (r0 + r1) / 2).rotateY(a), WHITE);
    for (const y of [4.2, 8.4, 12.6]) { const r = r0 + (r1 - r0) * y / H, c = 2 * r * Math.sin(Math.PI / legs); k.add(new THREE.BoxGeometry(c, .34, .24).translate(0, y, r * Math.cos(Math.PI / legs)).rotateY(a + Math.PI / legs), y === 8.4 ? BLUEBAND : WHITE); }
  }
  k.cyl(.55, .55, 0, H + 1, 0, 0, 0xb9bfbd, 12);
  k.cyl(3.7, 6.1, H, H + 1.9, 0, 0, WHITE, 28).cyl(6.75, 6.75, H + 1.9, H + 2.05, 0, 0, BLUEBAND, 28).cyl(6.1, 6.1, H + 2.05, H + 6.1, 0, 0, WHITE, 28);
  k.cyl(6.14, 6.14, H + 2.5, H + 3, 0, 0, BLUEBAND, 28).cyl(6.14, 6.14, H + 5.2, H + 5.6, 0, 0, BLUEBAND, 28).cyl(6.35, 6.35, H + 6.1, H + 6.3, 0, 0, BLUEBAND, 28).cyl(6.2, .7, H + 6.3, H + 7.5, 0, 0, WHITE, 28).cyl(.7, .7, H + 7.5, H + 7.9, 0, 0, BLUEBAND, 12);
  for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, c = 2 * 6.65 * Math.sin(Math.PI / 24); k.box(.05, 1, .05, Math.sin(a) * 6.65, H + 2.05, Math.cos(a) * 6.65, 0x7e9aa8); for (const y of [.5, 1]) k.add(new THREE.BoxGeometry(c, .04, .04).translate(0, H + 2.05 + y, 6.65 * Math.cos(Math.PI / 24)).rotateY(a + Math.PI / 24), 0x7e9aa8); }
  for (const s of [-.22, .22]) k.box(.05, H + 2, .05, s, 0, r0 + .32, 0x59666c);
  for (let y = .5; y < H + 2; y += .42) k.box(.44, .035, .035, 0, y, r0 + .32, 0x59666c);
  return k;
}
const tankFar = () => { const k = new LandmarkKit(); for (let i = 0; i < 8; i++) k.box(.5, 16, .5, Math.sin(i * Math.PI / 4) * 3.6, 0, Math.cos(i * Math.PI / 4) * 3.6, WHITE); return k.cyl(3.7, 6.1, 16, 17.9, 0, 0, WHITE, 10).cyl(6.2, 6.2, 17.9, 22.1, 0, 0, WHITE, 10).cyl(6.25, 6.25, 18.4, 19, 0, 0, BLUEBAND, 10).cyl(6.2, .7, 22.3, 23.5, 0, 0, WHITE, 10); };

function temple(R) {
  const k = new LandmarkKit(), W = 9.4, D = 6.4;
  k.box(W + .6, 1.35, D + 1.6, 0, -1, -D / 2 + .5, 0xa09788);
  // open hall: maroon piers with brackets, the shrine in the dark behind
  for (const a of [-W / 2 + .25, 0, W / 2 - .25]) { k.box(.46, 3, .46, a, .35, -.3, DEEP); for (const s of [-1, 1]) if (Math.abs(a + s * .4) < W / 2) k.box(.42, .32, .4, a + s * .4, 2.95, -.3, DEEP); }
  k.box(W, 3, .25, 0, .35, -D + .12, DEEP).box(.25, 3, D - .5, -W / 2 + .12, .35, -D / 2, DEEP).box(.25, 3, D - .5, W / 2 - .12, .35, -D / 2, DEEP);
  k.face(R.shrine, W - .8, 2.6, 0, .5, -D + .27);
  k.box(W + .3, .42, D + .5, 0, 3.32, -D / 2 + .15, 0x4a3032);
  // balcony with its letters
  k.box(W + .6, .16, 1.5, 0, 3.74, .15, PANEL).box(W + .6, .1, .1, 0, 3.92, .84, PANEL).box(W + .7, .11, .2, 0, 4.82, .84, RED);
  for (let i = 0; i <= 4; i++) k.box(.22, 1.06, .2, (i / 4 - .5) * (W + .4), 3.9, .84, PANEL);
  for (let a = -W / 2 - .1; a < W / 2 + .1; a += .15) k.box(.03, .82, .03, a, 4, .84, RED);
  for (const s of [-1, 1]) { k.box(.1, .11, 1.4, s * (W / 2 + .24), 4.82, .15, RED); for (let d = -.5; d < .8; d += .15) k.box(.03, .9, .03, s * (W / 2 + .24), 3.9, d, RED); }
  for (const s of [-1, 1]) k.box(1.15, .88, .02, s * (W / 2 - .37), 3.94, .8, RED);   // the end letters would stand before the sky
  k.face(R.kali, W - .4, .62, 0, 4.08, .95);
  // upper storey set back, with pillars and an open middle
  k.box(W - .4, 3.1, D - 1.4, 0, 3.74, -D / 2 - .5, RED).box(2.6, 2.56, .08, 0, 3.74, -1.17, 0x2a1416);
  for (const a of [-W / 2 + .5, -1.6, 1.6, W / 2 - .5]) k.box(.42, 3.1, .42, a, 3.74, -.62, PANEL);
  for (const a of [-3, 3]) k.box(1.3, 1.5, .08, a, 4.5, -1.17, 0x54313a);
  k.box(W + .3, .24, D, 0, 6.84, -D / 2 - .1, PANEL).box(W + .2, .6, .16, 0, 7.08, -.2, RED).box(.16, .6, D - .3, -W / 2, 7.08, -D / 2 - .1, RED).box(.16, .6, D - .3, W / 2, 7.08, -D / 2 - .1, RED);
  // the spire over the shrine, in steps, and saffron flags
  for (let i = 0; i < 7; i++) k.box(2.7 - i * .34, .56, 2.7 - i * .34, 0, 7.08 + i * .55, -D / 2 - .9, i % 2 ? PANEL : RED);
  k.ball(.26, 0, 11.1, -D / 2 - .9, 0xd9a93a).cyl(.05, .015, 11.2, 12.1, 0, -D / 2 - .9, 0xd9a93a, 6);
  for (const a of [-W / 2 + .3, W / 2 - .3]) k.cyl(.025, .025, 7, 10.1, a, -.4, 0x6b5a3a, 5).box(.7, .42, .015, a + .37, 9.6, -.4, 0xe57a1f);
  // side way in with its low arch
  k.box(.4, 3.3, .4, -W / 2 - 2.4, -.5, .5, RED).box(.3, 3.1, .3, -W / 2 - .1, -.5, .5, RED).box(2.9, .45, .3, -W / 2 - 1.25, 2.75, .5, PANEL).arch(2.2, .02, .16, -W / 2 - 1.25, 3.2, .42, .16, RED, { rise: .32, feet: false }).box(2.6, 2.1, .16, -W / 2 - 1.3, -.4, -.4, RED);
  // round planter at the right-hand corner, tiled in blue and white
  k.cyl(1.5, 1.5, -.4, .5, W / 2 + 2.4, -.5, 0xe4e6e0, 22).cyl(1.52, 1.52, .16, .34, W / 2 + 2.4, -.5, 0x7fb3c4, 22).cyl(1.36, 1.36, .5, .53, W / 2 + 2.4, -.5, 0x5a4a38, 22);
  return k;
}
function booth(R) {
  const k = new LandmarkKit();
  k.box(3.4, .73, 2.8, 0, -.45, 0, 0x8d877a).box(3, 1.1, 2.4, 0, .15, 0, 0x1f3079).box(3, .5, 2.4, 0, 1.25, 0, 0x1f3079).box(2.9, .9, 2.3, 0, 1.75, 0, 0x2b3438).box(3.2, .12, 2.6, 0, 2.65, 0, 0xb4292c);
  for (const [a, d] of [[-1.45, -1.15], [1.45, -1.15], [-1.45, 1.15], [1.45, 1.15], [0, 1.17]]) k.box(.12, .95, .12, a, 1.75, d, 0xb4292c);
  // the slanting red field on the blue walls
  for (const [ry, z, w] of [[0, 1.21, 3], [Math.PI, 1.21, 3], [Math.PI / 2, 1.51, 2.4], [-Math.PI / 2, 1.51, 2.4]]) k.add(new THREE.ShapeGeometry(new THREE.Shape([[-w / 2, .15], [w / 2, .15], [w / 2, 1.7], [-w / 2, .7]].map(([a, b]) => new THREE.Vector2(a, b)))).translate(0, 0, z).rotateY(ry), 0xb4292c);
  // "may I help you" and the tall red hoarding, round two sides
  k.box(3.3, 2.55, .1, 0, 2.77, 1.2, 0x8d9294).face(R.help, 3.2, .56, 0, 2.8, 1.26).box(3.24, 1.9, .02, 0, 3.4, 1.255, 0xb92a2c).face(R.police, 3.1, 1.05, 0, 3.85, 1.275);
  k.box(.1, 2.55, 2.5, 1.62, 2.77, 0, 0x8d9294).face(R.help, 2.4, .46, 1.68, 2.85, 0, { ry: Math.PI / 2 }).box(.02, 1.9, 2.46, 1.675, 3.4, 0, 0xb92a2c).face(R.police, 2.4, .85, 1.695, 3.95, 0, { ry: Math.PI / 2 });
  return k;
}
function yellow(R) {
  const k = new LandmarkKit(), W = 13, D = 8;
  k.box(W, 5.1, D, 0, -.8, -D / 2, YELLOW).box(W + .3, .14, D + .3, 0, 4.3, -D / 2, OCHRE);
  k.box(W + .2, 1.18, .16, 0, 4.44, -.06, YELLOW);
  for (let i = 0; i < 4; i++) k.face(R.arches, (W + .1) / 4, .98, -W / 2 + (i + .5) * W / 4, 4.52, .03);
  k.box(W + .3, .12, .3, 0, 5.6, -.06, 0x7d2430);
  for (let i = 0; i < 4; i++) { const a = -W / 2 + (i + .5) * W / 4; k.archPanel(2.3, 1.9, a, .2, .012, i === 1 ? 0x2d2320 : 0x6d3a24, .62).arch(2.3, 1.9, .16, a, .2, 0, .12, 0xf0e4c4, { rise: .62 }); if (i !== 1) k.face(R.shutter, 1.9, 1.85, a, .2, .03); }
  for (let i = 0; i <= 4; i++) k.box(.3, 4.2, .16, Math.max(-W / 2 + .15, Math.min(W / 2 - .15, -W / 2 + i * W / 4)), .1, .06, 0xf0c550);
  return k;
}

export function kurjiSights(scene, W, terrain, solid) {
  const P = sheet(), R = P.regions; P.material.alphaTest = .5;   // the letters on the balcony stand free
  const M = { solid, print: P.material, glass: solid }, stats = {};
  const paved = pavedStreets(W);
  // the first free spot, going out from the wanted one
  const find = (x, z, r, reach, extra = () => true) => {
    for (let d = 0; d <= reach; d += 1.5) for (let i = 0; i < (d ? 16 : 1); i++) {
      const a = i / 16 * Math.PI * 2, u = x + Math.cos(a) * d, v = z + Math.sin(a) * d;
      if (!W.containsBuilding(u, v, r) && W.streetCls(u, v, r) < 0 && !W.trafficSurfaceAt?.(u, v, terrain.at(u, v), r) && extra(u, v)) return [u, v];
    }
    return null;
  };
  const stand = (name, F, build, { solids, ground, far = null, range = 900, material = solid }) => {
    const y = terrain.at(F.x, F.z), k = build(R);
    if (far) placeLandmark(scene, { ...M, solid: material }, name, k, far(), F, y, { swap: 450, range: 2600 });
    else placeParts(scene, { name, F, y, groups: [[k.solid, solid], [k.print, P.material]], range });
    for (const [a, d, hw, hl, h] of solids) { const [x, z] = F.at(a, d); W.addOBB(x, z, hw, hl, F.yaw, y - .3, h + .3); }
    takeGround(W, F, ...ground);
    stats[name] = [Math.round(F.x), Math.round(F.z)];
  };
  // whole rectangle free of footprints and streets
  const freeBox = (F, a, d, hw, hl, pad = .4) => { for (let u = -1; u <= 1; u += .25) for (let v = -1; v <= 1; v += .25) { const [x, z] = F.at(a + u * hw, d + v * hl); if (W.containsBuilding(x, z, pad) || W.streetCls(x, z, pad) >= 0) return false; } return true; };
  const slide = (x, z, tx, tz, ox, oz, a, d, hw, hl, reach) => { for (let s = 0; s <= reach; s += 1) for (const q of s ? [s, -s] : [0]) for (const back of [0, 1.5, 3]) { const F = frame(x + tx * q - ox * back, z + tz * q - oz * back, ox, oz); if (freeBox(F, a, d, hw, hl)) return F; } return null; };

  const t = find(2455, -3556, 5.2, 60, (u, v) => !paved(u, v, 4.8));
  if (t) stand('Kurji water tank', frame(...t, -.879, -.477), tank, { far: tankFar, material: roundMaterial(), solids: [[0, 0, 4.1, 4.1, 17]], ground: [0, 0, 4.6, 4.6] });
  // Balupar: road direction (-.477, .879); the south side looks to (.879, .477)
  const T = slide(2506, -3700, -.477, .879, .879, .477, 0, -2.6, 5, 4.2, 26);
  if (T) stand('Kali temple, Balupar', T, temple, { solids: [[0, -3.6, 4.7, 2.8, 7], [-4.45, -.3, .24, .24, 3.4], [0, -.3, .24, .24, 3.4], [4.45, -.3, .24, .24, 3.4], [-7.1, .5, .2, .2, 3], [7.1, -.5, 1.4, 1.4, .5]], ground: [.5, -2, 8.2, 4.8] });
  if (T) plantTree(W, terrain, ...T.at(7.1, -.5), .5);
  const b = find(2547, -3757.5, 1.2, 9);
  if (b) {
    const F = frame(...b, -.477, .879);
    stand('Balupar board', F, () => { const k = new LandmarkKit(); for (const a of [-.75, .75]) k.cyl(.05, .05, -.5, 4.9, a, -.07, 0x8b9094, 8); return k.box(2.06, 2.74, .05, 0, 2.28, -.02, 0x8b9094).face(R.board, 2, 2.67, 0, 2.315, .025); }, { solids: [[-.75, -.07, .06, .06, 5], [.75, -.07, .06, .06, 5]], ground: [0, 0, 1.1, .4], range: 420 });
  }
  const h = find(2085, -3047, 3.2, 16);
  if (h) stand('Kurji More help booth', frame(...h, -.75, -.66), booth, { solids: [[0, 0, 1.65, 1.35, 4]], ground: [0, 0, 2, 1.8], range: 520 });
  const Y = slide(2961.5, -5190, .1, .995, .995, -.1, 0, -4, 6.6, 4.2, 30);
  if (Y) stand('Digha yellow building', Y, yellow, { solids: [[0, -4, 6.55, 4.05, 5.6]], ground: [0, -3.4, 7, 5] });
  return stats;
}
