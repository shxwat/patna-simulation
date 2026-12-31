// The steel of J.P. Setu above and below the road, its paint, small signs, height frames and the far bank.
// SEEN (ride videos Aug 2024 to Dec 2026, a side view of July 2025, aerial of Mar 2026): the first span over the Ganga
//   Path is open above; from its river pier to the far bank the road runs inside a pale grey truss: sloped end posts, no
//   verticals but one under each first top node, flat cross beams with tubes in a V between them, portals with a flat
//   gable and a king post, an open gap over every pier. The truss below has verticals and big gusset plates and its top nodes
//   meet the bottom nodes of the upper one. Black span numbers on the end posts (19, 24, 30, 37 read), twin round piers
//   with a railed gallery on one well cap, worn black and white barriers with a rust-brown pipe on top, solid white
//   centre line inside the steel, broken on the approach, six white rumble bars before the steel. Black and white height
//   frames with a red "5.5m" disc over both carriageways of the Ganga Path, two in a row on each side of the bridge.
// READ: 36 spans of 123 m and 4556 m in all, which leaves 64 m at each end.
// GUESS (scaled from the pictures): upper truss 8.9 m, clear height 6.6 m under a portal, members 0.6 to 0.8 m, piers
//   4.6 m across, exact places of the frames, the fields and the hamlet on the far bank.
import * as THREE from 'three';
import { Batch, lampSurface } from './batch.js';
import { RX_NOISE } from './road-look.js';
import { rng } from '../core/geo.js';
import { treeCards } from './tree-impostor.js';
import { pickSpecies, speciesTint, treeMatrix } from './trees.js';
import { FONT_HWY } from './highway-signs.js';

export const SPAN = 123, SHORT = 64, FULL = 36;
export const SETU_LENGTH = SHORT * 2 + SPAN * FULL;
const GAP = .5;                    // half the joint over a pier
const TRUSS = 5.75;                // truss lines from the centre line, just outside the barriers
const DECK = -.9, FLOOR = -10.5;   // chords of the lower truss, from the road
const TOP = 8.9;
const colour = (hex) => new THREE.Color(hex);
const cSteel = colour(0xc6c5bf), cShade = colour(0xaeaea9), cPlate = colour(0x55595c), cPipe = colour(0x5c4032), cRail = colour(0xb0b3b1);
const cWhite = colour(0xd8d5cb), cBlack = colour(0x1b1b1c), cRed = colour(0x9c241d);

// Closed bar from a to b, w across and h high.
export function bar(B, a, b, w, col, h = w, caps = false) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d);
  if (l < 1e-3) return;
  for (let k = 0; k < 3; k++) d[k] /= l;
  const ref = Math.abs(d[1]) > .97 ? [1, 0, 0] : [0, 1, 0];
  let s = [d[1] * ref[2] - d[2] * ref[1], d[2] * ref[0] - d[0] * ref[2], d[0] * ref[1] - d[1] * ref[0]];
  const m = Math.hypot(...s); s = s.map((v) => v / m);
  const u = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]];
  const at = (p, i, j) => [p[0] + s[0] * i * w / 2 + u[0] * j * h / 2, p[1] + s[1] * i * w / 2 + u[1] * j * h / 2, p[2] + s[2] * i * w / 2 + u[2] * j * h / 2];
  for (const [i, j, p, q, n] of [[1, -1, 1, 1, s], [-1, 1, -1, -1, s.map((v) => -v)], [-1, 1, 1, 1, u], [1, -1, -1, -1, u.map((v) => -v)]])
    B.quad(at(a, i, j), at(b, i, j), at(b, p, q), at(a, p, q), n, null, col);
  if (caps) for (const [p, n] of [[a, d.map((v) => -v)], [b, d]]) B.quad(at(p, -1, -1), at(p, 1, -1), at(p, 1, 1), at(p, -1, 1), n, null, col);
}

// One span in its own frame: x across, y from the road, z along from its south joint. `at` places a point.
export function spanSteel(B, length, panels, { upper = true, near = true, at = (x, y, z) => [x, y, z] } = {}) {
  const L = length - 2 * GAP, step = L / panels, half = step / 2;
  const P = (x, y, z) => at(x, y, z + GAP), put = (a, b, w, col = cSteel, h = w, caps = false) => bar(B, P(...a), P(...b), w, col, h, caps);
  for (const x of [-TRUSS, TRUSS]) {
    put([x, DECK, 0], [x, DECK, L], .72, cSteel, .8);
    put([x, FLOOR, 0], [x, FLOOR, L], .72, cSteel, .95);
    for (let i = 0; i <= 2 * panels; i++) put([x, FLOOR, i * half], [x, DECK, i * half], i && i < 2 * panels ? .34 : .62, i % 2 ? cSteel : cShade);
    for (let i = 0; i < panels; i++) {
      const mid = (i + .5) * step;
      put([x, DECK, i * step], [x, FLOOR, mid], .55); put([x, FLOOR, mid], [x, DECK, (i + 1) * step], .55);
      if (upper) { put([x, DECK, i * step], [x, TOP, mid], i ? .62 : .8, cSteel, i ? .86 : 1.05); put([x, TOP, mid], [x, DECK, (i + 1) * step], i === panels - 1 ? .8 : .62, cSteel, i === panels - 1 ? 1.05 : .86); }
    }
    if (upper) {
      put([x, TOP, half - .4], [x, TOP, L - half + .4], .78, cSteel, .8, true);
      for (const z of [half, L - half]) put([x, DECK, z], [x, TOP, z], .42, cShade);
    }
    if (!near) continue;
    // Gusset plates on both faces of the nodes.
    const plate = (y, z, high, long, y0 = y - high / 2) => { for (const side of [-1, 1]) { const u = x + side * .42; B.quad(P(u, y0, z - long / 2), P(u, y0, z + long / 2), P(u, y0 + high, z + long * .36), P(u, y0 + high, z - long * .36), [side, 0, 0], null, cSteel); } };
    for (let i = 0; i < panels; i++) { plate(FLOOR + .4, (i + .5) * step, 2.1, 2.7); if (upper) plate(TOP - .45, (i + .5) * step, 1.5, 2.3); }
    for (let i = 1; i < panels; i++) { plate(DECK - .45, i * step, 1.7, 2.4); if (upper) plate(DECK + .7, i * step, 1.3, 2.2); }
  }
  for (let i = 0; i <= 2 * panels; i++) {
    put([-TRUSS, DECK, i * half], [TRUSS, DECK, i * half], .5, cShade, .85);
    put([-TRUSS, FLOOR, i * half], [TRUSS, FLOOR, i * half], .5, cShade, .9);
  }
  // Rail deck between the lower chords.
  B.quad(P(-4.7, FLOOR + .42, 0), P(4.7, FLOOR + .42, 0), P(4.7, FLOOR + .42, L), P(-4.7, FLOOR + .42, L), [0, 1, 0], null, cPlate);
  B.quad(P(-4.7, FLOOR + .05, 0), P(4.7, FLOOR + .05, 0), P(4.7, FLOOR + .05, L), P(-4.7, FLOOR + .05, L), [0, -1, 0], null, cPlate);
  if (upper) for (let i = 1; i < 2 * panels; i++) {
    const z = i * half, node = i % 2 === 1;
    if (near) {   // rolled beams: web, two flanges and stiffeners
      put([-TRUSS + .3, TOP - .1, z], [TRUSS - .3, TOP - .1, z], .06, cShade, .7);
      for (const y of [TOP + .24, TOP - .45]) put([-TRUSS + .3, y, z], [TRUSS - .3, y, z], .46, cSteel, .05);
      for (let u = -4.4; u < 4.5; u += 1.1) put([u, TOP - .43, z], [u, TOP + .22, z], .36, cSteel, .035);
    } else put([-TRUSS, TOP - .1, z], [TRUSS, TOP - .1, z], .42, cSteel, .7);
    // Tubes from the middle of a node beam to the ends of the beams beside it.
    if (node) for (const next of [i - 1, i + 1]) if (next > 0 && next < 2 * panels) for (const side of [-1, 1])
      put([side * .25, TOP - .1, z], [side * (TRUSS - .45), TOP - .1, next * half], near ? .2 : .24, cShade);
  }
  if (upper) for (const end of [0, 1]) {
    // The portal lies in the slope of the end posts.
    const slope = (y) => { const k = (y - DECK) / (TOP - DECK) * half; return end ? L - k : k; };
    const low = TOP - 2, z0 = slope(low), z1 = slope(TOP - .25);
    // SEEN (first portal, 2022): a plate girder over a lower beam, a flat gable between them with a king post and two short struts.
    const high = TOP - .55, z2 = slope(high), M = (x, k) => [x, low + (high - low) * k, z0 + (z2 - z0) * k], R = TRUSS - .4;
    put([-TRUSS + .3, low, z0], [TRUSS - .3, low, z0], .4, cSteel, .5);
    put([-TRUSS + .3, TOP - .15, z1], [TRUSS - .3, TOP - .15, z1], .34, cSteel, .85);
    put(M(0, 0), M(0, 1), .34, cSteel);
    for (const side of [-1, 1]) { put(M(side * R, .06), M(side * .2, .98), .26, cSteel, .34); put(M(side * .25, .04), M(side * R * .5, .5), .18, cShade, .22); }
  }
  if (!near) return;
  // Inspection walk with its light rail outside the trusses.
  for (const side of [-1, 1]) {
    const a = side * (TRUSS + .42), b = side * (TRUSS + 1.25);
    B.quad(P(a, -.3, 0), P(b, -.3, 0), P(b, -.3, L), P(a, -.3, L), [0, 1, 0], null, cPlate);
    B.quad(P(a, -.36, 0), P(b, -.36, 0), P(b, -.36, L), P(a, -.36, L), [0, -1, 0], null, cPlate);
    for (const y of [.75, .4, .05]) put([b, y, 0], [b, y, L], .045, cRail);
    for (let z = 0; z <= L + .01; z += L / (panels * 6)) put([b, -.36, z], [b, .77, z], .06, cRail);
    for (let i = 0; i <= 2 * panels; i++) put([side * TRUSS, -1.1, i * half], [b, -.4, i * half], .12, cShade);
    pipeRail(B, (u, y, z) => P(u, y, z), side, 0, L);
  }
}

// The rust-brown pipe over the barrier: `at(u, y, along)`.
export function pipeRail(B, at, side, a, b, inset = 4.78) {
  const u = side * inset, y = 1.24;
  bar(B, at(u, y, a), at(u, y, b), .13, cPipe);
  for (let s = a + .9; s < b; s += 1.92) bar(B, at(u, .92, s), at(u + side * .02, y, s), .07, cPipe, .16);
}

function steelLook() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: .12, envMapIntensity: .6 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 stP; varying vec3 stN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        #ifdef USE_INSTANCING
          stP = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz; stN = mat3(instanceMatrix) * objectNormal;
        #else
          stP = (modelMatrix * vec4(transformed, 1.)).xyz; stN = objectNormal;
        #endif`);
    // Old grey paint: dust on whatever lies flat, dirt running down, a little rust from the joints.
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 stP; varying vec3 stN;\n' + RX_NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 n = abs(normalize(stN)); vec2 at = n.y > .7 ? stP.xz : vec2(stP.x + stP.z, stP.y);
          float near = 1. - smoothstep(50., 170., length(vViewPosition));
          float broad = rxN(at * vec2(.45, .3)), runs = rxN(vec2(at.x * 5.3, at.y * .42)), rust = rxN(vec2(at.x * 9.1, at.y * 1.1) + 31.);
          diffuseColor.rgb *= mix(1., .84 + .3 * broad, .5 + .5 * near) * (1. - near * .24 * smoothstep(.55, .85, runs));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.20, .105, .055), near * .55 * smoothstep(.80, .93, rust * .7 + broad * .3));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33, .30, .25), step(.7, stN.y) * .35); }`);
  };
  mat.customProgramCacheKey = () => 'setu-steel';
  return lampSurface(mat, 'stP');
}
export const setuSteel = steelLook;

// 36 equal spans as two instanced meshes: the full steel around the player, plain bars for the rest. Only the near one
// casts shadows; the far list leaves out what is behind the lens. `origin(k)` gives the south joint of span k.
export function setuCage(origins, yaw, material) {
  const make = (near) => { const B = new Batch(); spanSteel(B, SPAN, 8, { near }); return B.geometry(); };
  const full = new THREE.InstancedMesh(make(true), material, 8), plain = new THREE.InstancedMesh(make(false), material, origins.length);
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), one = new THREE.Vector3(1, 1, 1);
  const matrices = origins.map(([x, y, z]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), turn, one));
  const middles = origins.map(([x, , z]) => [x + Math.sin(yaw) * SPAN / 2, z + Math.cos(yaw) * SPAN / 2]);
  full.name = 'J.P. Setu steel'; plain.name = 'J.P. Setu steel (far)';
  full.castShadow = full.receiveShadow = plain.receiveShadow = true;
  full.frustumCulled = plain.frustumCulled = false;
  let side = 1.2, wasSide = 0;   // from the middle of the picture to its corner, in radians
  const eye = new THREE.Vector3(1e9, 0, 0), look = new THREE.Vector3(), was = new THREE.Vector3(), wasLook = new THREE.Vector3(9, 0, 0), dir = new THREE.Vector3();
  // The lens of the picture just drawn decides the lists of the next one.
  plain.onBeforeRender = (renderer, scene, camera) => {
    if (!camera.isPerspectiveCamera || renderer.getRenderTarget()?.isWebGLCubeRenderTarget) return;
    eye.setFromMatrixPosition(camera.matrixWorld); look.set(0, 0, -1).transformDirection(camera.matrixWorld);
    side = Math.atan(Math.hypot(1 / camera.projectionMatrix.elements[0], 1 / camera.projectionMatrix.elements[5]));
  };
  const update = (force = false) => {
    if (!force && eye.distanceToSquared(was) < 9 && look.distanceToSquared(wasLook) < .002 && Math.abs(side - wasSide) < .03) return;
    was.copy(eye); wasLook.copy(look); wasSide = side;
    const order = middles.map(([x, z], k) => [Math.hypot(x - eye.x, z - eye.z), k]).sort((a, b) => a[0] - b[0]);
    let a = 0, b = 0;
    for (const [d, k] of order) {
      if (a < 8 && d < 330) { full.setMatrixAt(a++, matrices[k]); continue; }
      dir.set(middles[k][0] - eye.x, 0, middles[k][1] - eye.z).normalize();
      if (d > 5200 || (d > 200 && dir.dot(look) < Math.cos(Math.min(3, side + .12 + Math.asin(Math.min(1, SPAN / d)))))) continue;
      plain.setMatrixAt(b++, matrices[k]);
    }
    // A list that is empty would never be drawn, and then never learn where the lens has gone.
    if (!b) plain.setMatrixAt(b++, HIDDEN);
    full.count = a; full.visible = a > 0; plain.count = b;
    full.instanceMatrix.needsUpdate = plain.instanceMatrix.needsUpdate = true;
  };
  update(true);
  return { meshes: [full, plain], update };
}
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

// The deck shader paints yellow lines. This bridge has one worn white centre line (solid inside the steel), pale joints,
// white rumble bars in front of the steel and sand along both barriers.
export function setuRoad(material, [start, end], bars) {
  const n = (v) => v.toFixed(2), previous = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (sh, r) => {
    previous.call(material, sh, r);
    sh.fragmentShader = sh.fragmentShader
      .replace('ao = mix(.58, 1., smoothstep(0., .45, edge));', `ao = mix(.7, 1., smoothstep(0., .45, edge));
          sandA = (1. - smoothstep(.1, 1.05, edge + (rxN(vec2(edge * 3., S * .23)) - .5) * .8)) * .8;`)
      .replace('wearF = mix(rxN(', `paintY = 0.;
        float inSteel = step(${n(start + SHORT)}, S) * step(S, ${n(end - SHORT)});
        paintW = rxCov(A - Wd * .5 + en, .06, fa) * mix(rxBand(S, 9., 3.6, fs), 1., inSteel);
        ${bars.map((s) => `paintW = max(paintW, step(${n(s)}, S) * step(S, ${n(s + 5.7)}) * rxBand(S - ${n(s)}, 1.05, .32, fs) * step(.75, A) * step(A, Wd - .75));`).join('\n')}
        deckJoint = step(${n(start - 1)}, S) * step(S, ${n(end + 1)}) > .5 ? max(rxBand(S - ${n(start + SHORT)} + .14, ${n(SPAN)}, .28, fs), max(rxCov(S - ${n(start)}, .14, fs), rxCov(S - ${n(end)}, .14, fs))) : rxBand(S + .1, 34., .2, fs);
        wearF = mix(rxN(`)
      .replace('col *= mix(.76, 1., ao) * (1. - deckJoint * .36);', 'col *= mix(.76, 1., ao); col = mix(col, vec3(.40, .39, .36), deckJoint * .6);');
  };
  material.customProgramCacheKey = () => key + '|setu';
  return material;
}

// ---------------------------------------------------------------- small signs and span numbers: one atlas, one mesh
const CELLS = 8, SIGN = { left: 56, right: 57, stop: 58, overtake: 59, height: 60, danger: 61, twoWay: 62, back: 63 };
function signAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'), S = 1024 / CELLS;
  const cell = (k, draw) => { g.save(); g.translate(k % CELLS * S, Math.floor(k / CELLS) * S); g.beginPath(); g.rect(0, 0, S, S); g.clip(); draw(); g.restore(); };
  const disc = (fill, ring) => { g.fillStyle = ring; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = fill; g.beginPath(); g.arc(64, 64, 50, 0, 7); g.fill(); };
  const line = (w, col, ...p) => { g.lineWidth = w; g.strokeStyle = col; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = 2; k <= FULL + 1; k++) cell(k, () => { g.fillStyle = '#161616'; g.font = `700 84px ${FONT_HWY}`; g.fillText(String(k), 64, 70); });
  for (const [k, s] of [[SIGN.left, 1], [SIGN.right, -1]]) cell(k, () => { g.fillStyle = '#e0a313'; g.fillRect(0, 0, 128, 128); g.translate(64, 0); g.scale(s, 1); line(30, '#17171a', [22, 8], [-26, 64], [22, 120]); });
  cell(SIGN.stop, () => { disc('#1d4f9e', '#b3221c'); line(12, '#b3221c', [28, 28], [100, 100]); line(12, '#b3221c', [100, 28], [28, 100]); });
  cell(SIGN.overtake, () => { disc('#e8e6de', '#b3221c'); line(9, '#17171a', [44, 98], [44, 34]); line(9, '#17171a', [32, 48], [44, 32], [56, 48]); line(9, '#17171a', [74, 98], [74, 74], [90, 58], [90, 36]); line(9, '#17171a', [78, 48], [90, 32], [102, 48]); line(10, '#b3221c', [26, 102], [102, 26]); });
  cell(SIGN.height, () => { disc('#e8e6de', '#b3221c'); g.fillStyle = '#17171a'; g.font = `700 38px ${FONT_HWY}`; g.fillText('5.5m', 64, 67, 88); });
  const triangle = () => { g.fillStyle = '#b3221c'; g.beginPath(); g.moveTo(64, 4); g.lineTo(125, 118); g.lineTo(3, 118); g.fill(); g.fillStyle = '#e8e6de'; g.beginPath(); g.moveTo(64, 30); g.lineTo(104, 106); g.lineTo(24, 106); g.fill(); };
  cell(SIGN.danger, () => { triangle(); g.fillStyle = '#17171a'; g.font = `700 66px ${FONT_HWY}`; g.fillText('!', 64, 80); });
  cell(SIGN.twoWay, () => { triangle(); for (const [x, s] of [[54, 1], [75, -1]]) { line(7, '#17171a', [x, 98], [x, 56]); const y = s > 0 ? 54 : 100; line(6, '#17171a', [x - 8, y + s * 10], [x, y], [x + 8, y + s * 10]); } });
  cell(SIGN.back, () => { g.fillStyle = '#7d8180'; g.fillRect(0, 0, 128, 128); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
export class SetuSigns {
  constructor(steel) { this.steel = steel; this.B = new Batch(); }
  face(corners, normal, k) {   // corners: top left, top right, bottom right, bottom left as read
    const u = k % CELLS / CELLS, v = 1 - Math.floor(k / CELLS) / CELLS, d = 1 / CELLS, e = .003;
    this.B.quad(...corners, normal, [[u + e, v - e], [u + d - e, v - e], [u + d - e, v - d + e], [u + e, v - d + e]]);
  }
  // A flat sign centred at (x, y, z) for someone travelling along (tx, tz).
  board(kind, x, y, z, tx, tz, size) {
    const h = size / 2, rx = -tz * h, rz = tx * h, at = (o) => [[x - rx - tx * o, y + h, z - rz - tz * o], [x + rx - tx * o, y + h, z + rz - tz * o], [x + rx - tx * o, y - h, z + rz - tz * o], [x - rx - tx * o, y - h, z - rz - tz * o]];
    this.face(at(.03), [-tx, 0, -tz], SIGN[kind]);
    if (kind === 'left' || kind === 'right') this.face(at(-.01), [tx, 0, tz], SIGN.back);
  }
  post(kind, x, y, z, tx, tz, { size = .75, high = 2.5, banded = true } = {}) {
    this.board(kind, x, y + high, z, tx, tz, size);
    const S = this.steel(x, z), top = high + size * .4;
    for (let a = 0, k = 0; a < top; a += .35, k++) bar(S, [x, y + a, z], [x, y + Math.min(top, a + .35), z], .075, banded ? k % 2 ? cWhite : cBlack : cSteel);
  }
  number(k, [ox, oy, oz], yaw) {   // on the left end post, for both directions
    const len = Math.hypot(TOP - DECK, (SPAN - 2 * GAP) / 16), dy = (TOP - DECK) / len, dz = (SPAN - 2 * GAP) / 16 / len, s = Math.sin(yaw), c = Math.cos(yaw);
    for (const flip of [1, -1]) {
      const at = (x, y, z) => { const lx = flip * x, lz = flip > 0 ? z : SPAN - z; return [ox + c * lx + s * lz, oy + y, oz - s * lx + c * lz]; };
      const m = 3.4, w = .29, y = DECK + dy * m + dz * .37, z = GAP + dz * m - dy * .37;
      const p = (side, up) => at(TRUSS - side * w, y + dy * up * w, z + dz * up * w), a = at(0, 0, 0), b = at(0, dz, -dy);
      this.face([p(-1, 1), p(1, 1), p(1, -1), p(-1, -1)], [b[0] - a[0], b[1] - a[1], b[2] - a[2]], k);
    }
  }
  mesh(onNight) {
    const map = signAtlas(), mat = new THREE.MeshStandardMaterial({ map, alphaTest: .4, roughness: .5, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    onNight?.((n) => { mat.emissiveIntensity = n * .3; });
    const m = new THREE.Mesh(this.B.geometry(), mat); m.name = 'J.P. Setu signs'; m.receiveShadow = true;
    return m;
  }
}

// ---------------------------------------------------------------- height frames, 5.5 m clear
// `at` is the centre line point { x, y, z, tx, tz }; the posts stand u0 and u1 to its right, both beside the lanes.
export function heightFrame(S, signs, columns, at, u0, u1, { sink = 1.2, props = true, tall = 1.1, disc = true } = {}) {
  const { x, y, z, tx, tz } = at, P = (u, h, along = 0) => [x - tz * u + tx * along, y + h, z + tx * u + tz * along], CLEAR = 5.5, high = .46;
  const yaw = Math.atan2(tx, tz);
  for (const u of [u0, u1]) {
    bar(S, P(u, -sink), P(u, 0), .36, cBlack);
    for (let a = 0, k = 0; a < CLEAR + high + tall; a += .5, k++) bar(S, P(u, a), P(u, Math.min(CLEAR + high + tall, a + .5)), .36, k % 2 ? cWhite : cBlack, .36, a + .5 >= CLEAR + high + tall);
    if (props) bar(S, P(u, 4.3), P(u, -sink * .5, 2.1), .16, cBlack);
    const p = P(u, 0); columns.push({ x: p[0], z: p[2], hw: .2, hl: .2, yaw, bottom: y - sink, top: y + CLEAR + high });
  }
  const from = u0 - .5, span = u1 - u0 + 1, count = Math.round(span / .55);
  for (let k = 0; k < count; k++) bar(S, P(from + span * k / count, CLEAR + high / 2), P(from + span * (k + 1) / count, CLEAR + high / 2), .2, k % 2 ? cBlack : cWhite, high, k === 0 || k === count - 1);
  if (disc) { const m = P((u0 + u1) / 2, CLEAR + high / 2, -.12), q = P(u0, 2.3, -.2); signs.board('height', ...m, tx, tz, .8); signs.board('danger', ...q, tx, tz, .7); }
}

export function drum(S, columns, x, y, z) {
  for (let k = 0; k < 3; k++) for (let j = 0; j < 8; j++) {
    const a = j / 8 * Math.PI * 2, b = (j + 1) / 8 * Math.PI * 2, r = .29, h = .3;
    const p = (q, v) => [x + Math.cos(q) * r, y + v, z + Math.sin(q) * r];
    S.quad(p(a, k * h), p(b, k * h), p(b, (k + 1) * h), p(a, (k + 1) * h), [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)], null, k === 1 ? cWhite : cRed);
    if (k === 2) S.quad([x, y + .9, z], p(a, .9), p(b, .9), p(b, .9), [0, 1, 0], null, cRed);
  }
  columns.push({ x, z, hw: .25, hl: .25, yaw: 0, bottom: y - .1, top: y + .85 });
}

// ---------------------------------------------------------------- the far bank: fields, groves, a hamlet
// The land map has no fields north of the river here, only bare ground. A sheet of small plots lies just over it, with
// tree cards along the bunds. `clear(x, z, r)` is false on the road and the railway.
export function farBank(S, tAt, dry, clear, { x0 = 6900, x1 = 8290, z0 = -2950, z1 = 100 } = {}) {
  const R = rng(3107), B = new Batch(), cell = 30, green = colour(0xffffff);
  for (let x = x0; x < x1; x += cell) for (let z = z0; z < z1; z += cell) {
    const b = Math.min(x1, x + cell), d = z + cell;
    if (![[x, z], [b, z], [b, d], [x, d]].every(([p, q]) => dry(p, q))) continue;
    B.quad([x, tAt(x, z) + .07, z], [b, tAt(b, z) + .07, z], [b, tAt(b, d) + .07, d], [x, tAt(x, d) + .07, d], [0, 1, 0], null, green);
  }
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 fbP;').replace('#include <project_vertex>', '#include <project_vertex>\nfbP = transformed;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 fbP;\n' + RX_NOISE).replace('#include <color_fragment>', `
      vec2 fp = fbP.xz; float turn = floor(rxH(floor(fp / 420.)) * 2.);
      vec2 q = mat2(.94, -.34, .34, .94) * fp; if (turn > .5) q = q.yx;
      q += (rxN(fp * .02) - .5) * 9.; vec2 id = floor(q / vec2(34., 78.)), in_ = fract(q / vec2(34., 78.));
      float kind = rxH(id + 3.1), tone = rxH(id + 9.7), far = smoothstep(250., 900., length(vViewPosition));
      vec3 crop = kind < .52 ? mix(vec3(.085, .135, .035), vec3(.12, .17, .05), tone) : kind < .64 ? vec3(.26, .24, .05) : kind < .8 ? mix(vec3(.17, .125, .08), vec3(.13, .095, .06), tone) : mix(vec3(.27, .22, .125), vec3(.20, .19, .09), tone);
      float row = kind < .8 ? sin(q.x * 9.) * .12 * (1. - smoothstep(30., 110., length(vViewPosition))) : 0.;
      crop *= .62 + .5 * rxF(fp * .16) + .3 * rxN(fp * 2.3) * (1. - far) + row;
      float edge = min(min(in_.x, 1. - in_.x) * 34., min(in_.y, 1. - in_.y) * 78.);
      crop = mix(vec3(.16, .15, .075), crop, smoothstep(.3, .9 + far * 3., edge));
      float waste = smoothstep(.68, .8, rxN(fp * .006 + 5.)); crop = mix(crop, mix(vec3(.25, .205, .14), vec3(.15, .155, .07), rxF(fp * .05)), waste);
      float brim = min(fbP.x - ${x0.toFixed(0)}., min(fbP.z - ${z0.toFixed(0)}., ${z1.toFixed(0)}. - fbP.z)) + (rxF(fp * .012) - .5) * 190.;
      if (brim < 28. * rxH(floor(fp * 1.7))) discard;
      diffuseColor.rgb = crop;`);
  };
  mat.customProgramCacheKey = () => 'setu-far-bank';
  const meshes = [];
  const fields = new THREE.Mesh(B.geometry(), mat); fields.name = 'Far bank fields'; fields.receiveShadow = true; meshes.push(fields);
  // Houses first, then trees round them and along the bunds.
  const hamlets = [[7790, -1840, 34], [7660, -1560, 15], [8030, -1330, 22]], homes = [];
  const walls = [0xb8a58a, 0x9d6a4d, 0xc8c2b2, 0x86a3b0, 0xb98f86, 0xa9a596, 0x8f5a42].map(colour), tin = colour(0x8d8f8e), tile = colour(0x74452f), dark = colour(0x2a2622);
  for (const [cx, cz, count] of hamlets) for (let tries = 0, k = 0; k < count && tries < count * 9; tries++) {
    const a = R() * 6.28, r = Math.sqrt(R()) * (30 + count * 2.1), x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r * 1.5;
    if (!clear(x, z, 13) || homes.some((h) => Math.hypot(h[0] - x, h[1] - z) < 12.5)) continue;
    homes.push([x, z]); k++;
    const yaw = R() * 6.28, c = Math.cos(yaw), s = Math.sin(yaw), w = 2.7 + R() * 2, l = 3.2 + R() * 2.6, h = R() < .3 ? 6.3 : 3.1 + R() * .4, y = tAt(x, z), col = walls[(R() * walls.length) | 0];
    const P = (u, v, t) => [x + c * u + s * v, y + t, z - s * u + c * v];
    for (const [u0, v0, u1, v1, n] of [[-w, -l, w, -l, [-s, 0, -c]], [w, l, -w, l, [s, 0, c]], [w, -l, w, l, [c, 0, -s]], [-w, l, -w, -l, [-c, 0, s]]]) {
      S(x, z).quad(P(u0, v0, -.5), P(u1, v1, -.5), P(u1, v1, h), P(u0, v0, h), n, null, col);
      const len = Math.hypot(u1 - u0, v1 - v0);
      for (let t = 1.1, i = 0; t < len - .8; t += 2.1, i++) for (let f = 0; f < h - 2.5; f += 3.1) {
        const door = i === 1 && f === 0, a0 = (t - (door ? .45 : .4)) / len, a1 = (t + (door ? .45 : .4)) / len, o = .03, lo = f + (door ? 0 : 1), hi = f + 2.05;
        const q = (m, v) => { const p = P(u0 + (u1 - u0) * m, v0 + (v1 - v0) * m, v); return [p[0] + n[0] * o, p[1], p[2] + n[2] * o]; };
        S(x, z).quad(q(a0, lo), q(a1, lo), q(a1, hi), q(a0, hi), n, null, dark);
      }
    }
    if (R() < .45 && h < 4) for (const side of [-1, 1]) S(x, z).quad(P(side * (w + .5), -l - .4, h - .25), P(side * (w + .5), l + .4, h - .25), P(0, l + .4, h + 1.3), P(0, -l - .4, h + 1.3), [c * side, 2, -s * side], null, R() < .5 ? tin : tile);
    else { S(x, z).quad(P(-w, -l, h), P(w, -l, h), P(w, l, h), P(-w, l, h), [0, 1, 0], null, col); for (const [u0, v0, u1, v1] of [[-w, -l, w, -l], [w, -l, w, l], [w, l, -w, l], [-w, l, -w, -l]]) bar(S(x, z), P(u0, v0, h + .3), P(u1, v1, h + .3), .14, col, .6); }
  }
  const rows = [], tree = (x, z, size) => {
    if (x > x1 - 4 || x < x0 || z < z0 || z > z1 || !dry(x, z) || !clear(x, z, 7) || homes.some((h) => Math.hypot(h[0] - x, h[1] - z) < 7)) return;
    const k = pickSpecies(R()), palm = R() < .13; rows.push([palm ? 4 : k === 1 ? 1 : 0, treeMatrix(x, tAt(x, z) - .2, z, size, palm ? 0 : k, R() * 6.28), speciesTint(k)]);
  };
  for (const [x, z] of homes) for (let k = 0; k < 2; k++) { const a = R() * 6.28, r = 8 + R() * 16; tree(x + Math.cos(a) * r, z + Math.sin(a) * r, .8 + R() * .7); }
  for (let k = 0; k < 230; k++) tree(x1 - 12 - R() * R() * 190, z0 + 60 + R() * (z1 - z0 - 120), .9 + R() * .9);
  for (let g = 0; g < 46; g++) { const cx = x0 + 160 + R() * (x1 - x0 - 200), cz = z0 + 140 + R() * (z1 - z0 - 280), a = R() * 3.14, n = 3 + R() * 9;
    for (let k = 0; k < n; k++) tree(cx + Math.cos(a) * k * 11 + R() * 7, cz + Math.sin(a) * k * 11 + R() * 7, .75 + R() * .8); }
  if (rows.length) meshes.push(treeCards(rows, 'Far bank groves'));
  return { meshes, homes: homes.length, trees: rows.length };
}
