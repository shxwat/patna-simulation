// The Golghar as it stands: a tapering beehive of dark weathered plaster, two flights that both climb clockwise, each
// behind its own thick ochre wall, a round parapet on the crown, arched doors, a plinth with stub posts.
// READ: 29 m high, 145 steps, walls 3.6 m thick at the foot. MEASURED: the mapped footprint is 131 m round (plinth
// 21 to 22 m in radius); the profile, the sweep of the stairs and the height of their walls come from photographs of
// 2016 to 2026 taken from the ground and one from the air. The bearing of the flights is read off that air picture
// against the mapped park wall, to about 5 degrees.
import * as THREE from 'three';
import { NOISE_GLSL } from '../render/ground-pbr.js';

const TAU = Math.PI * 2;
export const PLINTH_R = 22.4, PLINTH = .85, FLOOR = 27.7, STEPS = 145;
export const START = 2.98;                                   // where the south flight begins; the other is opposite
const SWEEP = 3.5, WIDE = 1.5, THICK = .36, BATTER = .1, OVER = 1.16, BLOCK = .15, BLOCK_TOP = PLINTH + 3.5;
export const DOORS = [START + .47, START + 2.1, START + .47 + Math.PI, START + 2.1 + Math.PI];
const DOOR = { half: .62, spring: 1.72, deep: 2.4 };
const SHAPE = [[20.45, 0], [20.2, .85], [19.4, 3.9], [18.35, 7.5], [17, 11.7], [15.2, 15.8], [12.75, 19.9], [9.7, 23.6], [6.5, 26.1], [3.3, FLOOR]];

const LINE = new THREE.CatmullRomCurve3(SHAPE.map(([r, y]) => new THREE.Vector3(r, y, 0)), false, 'centripetal').getPoints(80).map((v) => [v.x, v.y]);
export function radiusAt(y) {
  for (let i = 1; i < LINE.length; i++) if (y <= LINE[i][1]) { const [a, b] = [LINE[i - 1], LINE[i]]; return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); }
  return LINE[LINE.length - 1][0];
}
// Height of the flight along its sweep: one even slope on a circle that narrows as it climbs.
const CLIMB = (() => {
  const run = (k) => { const out = [PLINTH]; let y = PLINTH; for (let i = 0; i < 700; i++) { y += k * (radiusAt(Math.min(y, FLOOR)) + .8) * SWEEP / 700; out.push(y); } return out; };
  let lo = .2, hi = 1.4;
  for (let i = 0; i < 40; i++) { const k = (lo + hi) / 2; if (run(k)[700] > FLOOR) hi = k; else lo = k; }
  return run((lo + hi) / 2);
})();
export function stairAt(u) { const f = Math.max(0, Math.min(1, u / SWEEP)) * 700, i = Math.min(699, Math.floor(f)); return CLIMB[i] + (CLIMB[i + 1] - CLIMB[i]) * (f - i); }
function turnAt(y) { let i = 1; while (i < 700 && CLIMB[i] < y) i++; return (i - 1 + (y - CLIMB[i - 1]) / (CLIMB[i] - CLIMB[i - 1])) / 700 * SWEEP; }

const polar = (r, a, y) => [r * Math.cos(a), y, r * Math.sin(a)];
const colour = (hex) => new THREE.Color(hex);
const cWall = colour(0xcb9a76), cCap = colour(0xb9ab98), cStep = colour(0x9a938a), cInner = colour(0xb3a08a), cBase = colour(0x8d8276), cPost = colour(0xc0a184), cDark = colour(0x2a211b), cIron = colour(0x35302c), cGrille = colour(0x8f4b45), cFrame = colour(0x6d6257);

export class Skin {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; }
  // Corners anticlockwise from outside. `n`: one normal or four. `t`: [metres below the top edge, metres along] a corner.
  quad(a, b, c, d, n, col, t = null) {
    const N = Array.isArray(n[0]) ? n : [n, n, n, n], Q = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) { this.p.push(...Q[i]); this.n.push(...N[i]); this.c.push(col.r, col.g, col.b); this.uv.push(...(t ? t[i] : [9, 0])); }
  }
  flat(a, b, c, d, col, t) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    this.quad(a, b, c, d, n.map((k) => k / l), col, t);
  }
  // A bar of w by h between two points.
  bar(a, b, w, h, col) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A).normalize();
    const s = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > .95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(s, d);
    const at = (o, i, j) => o.clone().addScaledVector(s, i * w / 2).addScaledVector(u, j * h / 2).toArray();
    for (const [i, j, k, l] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]]) this.flat(at(A, k, l), at(A, i, j), at(B, i, j), at(B, k, l), col);
    this.flat(at(A, -1, -1), at(A, -1, 1), at(A, 1, 1), at(A, 1, -1), col); this.flat(at(B, 1, -1), at(B, 1, 1), at(B, -1, 1), at(B, -1, -1), col);
  }
  mesh(mat, name) {
    const g = new THREE.BufferGeometry();
    for (const [k, v, n] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    const m = new THREE.Mesh(g, mat); m.name = name; m.castShadow = m.receiveShadow = true; return m;
  }
}

function dome() {
  const around = 160, position = [], normal = [], uv = [], index = [];
  LINE.forEach(([r, y], j) => {
    const [r0, y0] = LINE[Math.max(0, j - 1)], [r1, y1] = LINE[Math.min(LINE.length - 1, j + 1)], len = Math.hypot(r1 - r0, y1 - y0);
    for (let i = 0; i <= around; i++) {
      const a = i / around * TAU, c = Math.cos(a), s = Math.sin(a), out = (y1 - y0) / len;
      position.push(c * r, y, s * r); normal.push(c * out, (r0 - r1) / len, s * out); uv.push(i / around, y / 29);
      if (j && i) { const k = j * (around + 1) + i, b = k - around - 1; index.push(b - 1, k - 1, k, b - 1, k, b); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

// One flight with its wall. `a0` is where it starts.
function flight(S, I, a0) {
  const outer = (u) => radiusAt(Math.min(stairAt(u), FLOOR)) + WIDE + THICK;
  const top = (u) => u < BLOCK ? BLOCK_TOP : Math.max(BLOCK_TOP - (u - BLOCK) * 6, stairAt(u) + OVER);
  const foot = (u) => { const R = outer(u), T = top(u); for (let y = T - .4; y > PLINTH; y -= .1) if (R + BATTER * (T - y) < radiusAt(y) - .06) return y; return PLINTH; };
  const n = 168, cols = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n * SWEEP, a = a0 + u, R = outer(u), T = top(u), F = foot(u), rows = [];
    for (let j = 0; j <= 7; j++) { const y = T + (F - T) * j / 7; rows.push([polar(R + BATTER * (T - y), a, y), [T - y, u * 17]]); }
    cols.push({ a, u, R, T, rows, step: Math.min(FLOOR, stairAt(u)), nrm: [Math.cos(a) * .995, .099, Math.sin(a) * .995], inn: [-Math.cos(a), 0, -Math.sin(a)] });
  }
  for (let i = 1; i <= n; i++) {
    const A = cols[i - 1], B = cols[i];
    for (let j = 1; j <= 7; j++) S.quad(B.rows[j][0], A.rows[j][0], A.rows[j - 1][0], B.rows[j - 1][0], [B.nrm, A.nrm, A.nrm, B.nrm], cWall, [B.rows[j][1], A.rows[j][1], A.rows[j - 1][1], B.rows[j - 1][1]]);
    // the coping, a little proud of the wall on both sides, and the inner face down to the steps
    const lip = (C, r, y) => polar(C.R + r, C.a, C.T + y);
    S.quad(lip(B, .05, 0), lip(A, .05, 0), lip(A, .05, .1), lip(B, .05, .1), [B.nrm, A.nrm, A.nrm, B.nrm], cCap);
    S.quad(lip(A, .05, .1), lip(A, -THICK - .04, .1), lip(B, -THICK - .04, .1), lip(B, .05, .1), [0, 1, 0], cCap);
    S.quad(lip(A, .05, 0), lip(B, .05, 0), lip(B, -.02, 0), lip(A, -.02, 0), [0, -1, 0], cCap);
    S.quad(polar(A.R - THICK, A.a, A.step - .3), polar(B.R - THICK, B.a, B.step - .3), lip(B, -THICK, .1), lip(A, -THICK, .1), [A.inn, B.inn, B.inn, A.inn], cInner, [[2, A.u * 17], [2, B.u * 17], [0, B.u * 17], [0, A.u * 17]]);
  }
  // the end of the block: the cut face of the wall and an iron gate across the steps
  const E = cols[0], r0 = radiusAt(PLINTH), end = (r, y) => polar(r, a0, y), out = [Math.sin(a0), 0, -Math.cos(a0)];
  S.quad(end(E.R - THICK, PLINTH), end(E.R - THICK, E.T + .1), end(E.R, E.T + .1), end(E.R + BATTER * (E.T - PLINTH), PLINTH), out, cWall, [[3.5, 0], [0, 0], [0, .4], [3.5, .4]]);
  for (let r = r0 + .05; r < E.R - THICK; r += .14) I.bar(end(r, PLINTH), end(r, PLINTH + 2.15), .022, .022, cGrille);
  for (const y of [.12, 1.1, 2.12]) I.bar(end(r0, PLINTH + y), end(E.R - THICK, PLINTH + y), .04, .05, cGrille);
  // 145 steps
  const rise = (FLOOR - PLINTH) / STEPS;
  let ua = 0;
  for (let i = 0; i < STEPS; i++) {
    const y0 = PLINTH + i * rise, y1 = y0 + rise, ub = turnAt(y1), inner = (y) => radiusAt(y) - .12, ro = outer((ua + ub) / 2) - THICK + .03;
    S.quad(polar(inner(y0), a0 + ua, y0), polar(ro, a0 + ua, y0), polar(ro, a0 + ua, y1), polar(inner(y1), a0 + ua, y1), [Math.sin(a0 + ua), 0, -Math.cos(a0 + ua)], cStep);
    S.quad(polar(inner(y1), a0 + ua, y1), polar(ro, a0 + ua, y1), polar(ro, a0 + ub, y1), polar(inner(y1), a0 + ub, y1), [0, 1, 0], cStep);
    ua = ub;
  }
  // the pipe rail on the dome's side of the steps
  let last = null;
  for (let u = .12; u < SWEEP - .05; u += .07) {
    const y = stairAt(u), p = polar(radiusAt(y) - .02, a0 + u, y + .98);
    if (last) I.bar(last, p, .055, .055, cFrame);
    last = p;
  }
  for (let u = .12; u < SWEEP - .1; u += .21) { const y = stairAt(u), r = radiusAt(y) - .02; I.bar(polar(r, a0 + u, y - .1), polar(r, a0 + u, y + .98), .045, .045, cFrame); }
  // concrete frames on the wall that carry the floodlights
  let along = 2.6;
  for (let i = 1, s = 0; i <= n; i++) {
    const C = cols[i]; s += C.R * SWEEP / n; if (s < along) continue; along += 3.7;
    const y = C.T - .2, half = .62 / C.R, at = (k, r) => polar(C.R + r, C.a + k * half, y);
    for (const k of [-1, 0, 1]) I.bar(at(k, -.1), at(k, .82), .1, .13, cFrame);
    for (const r of [.4, .82]) I.bar(at(-1.08, r), at(1.08, r), .1, .13, cFrame);
    if (i % 2) I.bar(polar(C.R + .55, C.a - half * .5, y + .2), polar(C.R + .55, C.a + half * .5, y + .2), .2, .26, cIron);
  }
  // the parapet goes on round the crown to where the other flight arrives
  const from = SWEEP, to = SWEEP + Math.PI - .5, T = FLOOR + OVER, w = 40, spiral = (u) => { const k = Math.min(1, (u - from) / (to - from) * 1.25); return 3.3 + THICK + WIDE * (1 - k * k * (3 - 2 * k)); };
  for (let i = 1; i <= w; i++) {
    const [ua1, ub1] = [from + (to - from) * (i - 1) / w, from + (to - from) * i / w], [ra, rb] = [spiral(ua1), spiral(ub1)], a = a0 + ua1, b = a0 + ub1;
    const na = [Math.cos(a), 0, Math.sin(a)], nb = [Math.cos(b), 0, Math.sin(b)], low = (r) => { let y = FLOOR; while (y > 20 && radiusAt(y) < r + .1) y -= .1; return y; };
    S.quad(polar(rb, b, low(rb)), polar(ra, a, low(ra)), polar(ra, a, T), polar(rb, b, T), [nb, na, na, nb], cWall, [[T - low(rb), ub1 * 5], [T - low(ra), ua1 * 5], [0, ua1 * 5], [0, ub1 * 5]]);
    S.quad(polar(ra - THICK, a, FLOOR - .05), polar(rb - THICK, b, FLOOR - .05), polar(rb - THICK, b, T), polar(ra - THICK, a, T), [na.map((k) => -k), nb.map((k) => -k), nb.map((k) => -k), na.map((k) => -k)], cInner, [[1.2, 0], [1.2, 1], [0, 1], [0, 0]]);
    if (ra > 3.8) S.quad(polar(3.3, a, FLOOR), polar(3.3, b, FLOOR), polar(rb - .1, b, FLOOR), polar(ra - .1, a, FLOOR), [0, 1, 0], cStep);
    S.quad(polar(ra + .05, a, T + .1), polar(ra - THICK - .04, a, T + .1), polar(rb - THICK - .04, b, T + .1), polar(rb + .05, b, T + .1), [0, 1, 0], cCap);
    S.quad(polar(rb + .05, b, T), polar(ra + .05, a, T), polar(ra + .05, a, T + .1), polar(rb + .05, b, T + .1), [nb, na, na, nb], cCap);
  }
  for (const [u, flip] of [[to, 1]]) { const a = a0 + u, r = spiral(u); S.quad(polar(r, a, FLOOR - .4), polar(r, a, T + .1), polar(r - THICK, a, T + .1), polar(r - THICK, a, FLOOR - .4), [-Math.sin(a) * flip, 0, Math.cos(a) * flip], cWall); }
}

// The face the arch is cut through: the stair's wall where one stands before the dome.
function faceAt(bearing, y) {
  for (const a0 of [START, START + Math.PI]) {
    const u = ((bearing - a0) % TAU + TAU) % TAU;
    if (u < 1) { const s = stairAt(u), t = Math.max(BLOCK_TOP - (u - BLOCK) * 6, s + OVER); return radiusAt(s) + WIDE + THICK + BATTER * (t - y); }
  }
  return radiusAt(y);
}
function doorway(S, I, bearing) {
  const { half, spring, deep } = DOOR, R = faceAt(bearing, PLINTH + 1), c = Math.cos(bearing), s = Math.sin(bearing);
  const at = (x, y, r) => [c * r - s * x, PLINTH + y, s * r + c * x], arch = [[-half, 0]];
  for (let i = 0; i <= 12; i++) { const t = Math.PI * (1 - i / 12); arch.push([Math.cos(t) * half, spring + Math.sin(t) * half]); }
  arch.push([half, 0]);
  const back = R - deep, front = (y) => faceAt(bearing, PLINTH + y) + .02, dim = cInner.clone().multiplyScalar(.5);
  for (let i = 1; i < arch.length; i++) {
    const [x0, y0] = arch[i - 1], [x1, y1] = arch[i], l = Math.hypot(x1 - x0, y1 - y0), nx = (y1 - y0) / l, ny = -(x1 - x0) / l;
    S.quad(at(x0, y0, front(y0)), at(x1, y1, front(y1)), at(x1, y1, back), at(x0, y0, back), [-s * nx, ny, c * nx], dim);
    S.quad(at(0, 1, back), at(x1, y1, back), at(x0, y0, back), at(0, 1, back), [c, 0, s], cDark);
  }
  S.quad(at(-half, .01, back), at(half, .01, back), at(half, .01, front(0)), at(-half, .01, front(0)), [0, 1, 0], cStep);
  const g = R - .28;
  for (let k = -4; k <= 4; k++) { const x = k * half / 4.6; I.bar(at(x, 0, g), at(x, spring + Math.sqrt(half * half - x * x), g), .024, .024, cGrille); }
  for (const y of [.08, .75, 1.7]) I.bar(at(-half, y, g), at(half, y, g), .05, .03, cGrille);
  steps(S, bearing);
}
// Three steps from the paving to the top of the plinth.
const DRY = Array(4).fill([9, -200]);   // no rain marks and no damp
function steps(S, bearing) {
  const c = Math.cos(bearing), s = Math.sin(bearing), at = (x, y, r) => [c * r - s * x, y, s * r + c * x];
  for (let i = 0; i < 4; i++) {
    const y = PLINTH * (1 - i / 4), r = PLINTH_R + .32 * i, r1 = r + .32, w = .95;
    S.quad(at(w, y, r - .4), at(-w, y, r - .4), at(-w, y, r1), at(w, y, r1), [0, 1, 0], cBase, DRY);
    S.quad(at(w, 0, r1), at(w, y, r1), at(-w, y, r1), at(-w, 0, r1), [c, 0, s], cBase, DRY);
    for (const k of [-1, 1]) { const q = [at(k * w, 0, r), at(k * w, y, r), at(k * w, y, r1), at(k * w, 0, r1)]; S.quad(...(k > 0 ? q : q.reverse()), [-s * k, 0, c * k], cBase, DRY); }
  }
}

// Weathered lime plaster for the walls, the steps and the plinth: `uv.x` is the distance below the top edge.
export function plaster() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .93, envMapIntensity: .78, side: THREE.DoubleSide });
  m.name = 'golghar_plaster';
  m.shadowSide = THREE.BackSide;   // the wall is thick: its far face throws the shadow, and the lit face stays clean
  m.defines = { ...m.defines, USE_UV: '' };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDoors = { value: DOORS.map((d) => Math.atan2(Math.sin(d), Math.cos(d))) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDome;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDome = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDome;\n' + NOISE_GLSL + CUT)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        {
          float r = length(vDome.xz), turn = atan(vDome.z, vDome.x), h = vDome.y, arc = turn * 19.;
          if (r > 16. && vUv.x < 8.5 && inDoor(turn, r, h)) discard;
          float near = 1. - smoothstep(.02, .09, length(fwidth(vDome))), edge = vUv.x, soft = gRock(vDome * vec3(.55, .9, .55)), fine = gRock(vDome * 3.1 + 7.);
          vec3 col = diffuseColor.rgb;
          col *= .80 + .40 * gRock(vDome * vec3(.17, .30, .17) + 3.);
          col = mix(col, col * vec3(1.20, 1.25, 1.30), smoothstep(.46, .70, soft) * .55);                          // paler skim coats
          col = mix(col, col * vec3(.84, .70, .60), smoothstep(.50, .76, gRock(vDome * vec3(.9, 1.5, .9) + 41.)) * .55);   // the red undercoat
          col *= .93 + .14 * fine;
          col *= 1. - .16 * near * smoothstep(.62, .8, gRock(vDome * 13.));
          if (edge < 8.5) {   // rain brings black growth down from the coping
            float strand = gRock(vec3(vDome.x * 2.3, h * .12, vDome.z * 2.3)) * .6 + gRock(vec3(vDome.x * 6., h * .3, vDome.z * 6.)) * .4;
            float reach = .3 + 3. * pow(gRock(vec3(vDome.x * .5, 5., vDome.z * .5)), 2.);
            float run = (1. - smoothstep(0., reach, edge)) * smoothstep(.34, .62, strand);
            col = mix(col, vec3(.050, .042, .034), clamp(run * .72, 0., .72));
          }
          float damp = vUv.y < -100. ? .35 * (1. - smoothstep(.0, .22 + .2 * soft, h)) : 1. - smoothstep(.85, 1.5 + 1.5 * soft, h);
          col = mix(col, col * vec3(.52, .47, .42), damp * .6);
          diffuseColor.rgb = col;
        }`);
  };
  m.customProgramCacheKey = () => 'golghar-plaster-2';
  return m;
}
const CUT = /* glsl */`
  // value noise in space, so that nothing stretches or breaks on the round wall
  float gSolid(vec3 p) { float k = floor(p.z), f = fract(p.z); f = f * f * (3. - 2. * f); return mix(gNoise(p.xy + k * vec2(37.3, 17.7)), gNoise(p.xy + (k + 1.) * vec2(37.3, 17.7)), f); }
  float gRock(vec3 p) { return gSolid(p) * .52 + gSolid(p * 2.07 + 5.3) * .30 + gSolid(p * 4.3 + 11.) * .18; }
  uniform float uDoors[4];
  bool inDoor(float turn, float r, float h) {
    for (int i = 0; i < 4; i++) {
      float d = turn - uDoors[i]; float x = abs(atan(sin(d), cos(d))) * r, y = h - ${PLINTH.toFixed(2)};
      if (x < ${DOOR.half} && y < ${DOOR.spring} || length(vec2(x, max(0., y - ${DOOR.spring}))) < ${DOOR.half}) return y > 0.;
    }
    return false;
  }`;

// The dome: old plaster gone dark brown, paler along the joints of each day's lift, worn through near the foot.
export function weatherDome(material) {
  const prev = material.onBeforeCompile, key = material.customProgramCacheKey?.() || '';
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    sh.uniforms.uDoors = { value: DOORS.map((d) => Math.atan2(Math.sin(d), Math.cos(d))) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDome;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDome = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDome;\n' + NOISE_GLSL + CUT)
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        {
          float turn = atan(vDome.z, vDome.x), h = vDome.y, r = length(vDome.xz);
          if (inDoor(turn, r, h)) discard;
          float near = 1. - smoothstep(.02, .09, length(fwidth(vDome)));
          float grain = clamp(dot(diffuseColor.rgb, vec3(.3, .59, .11)) * 4.2, .7, 1.3);
          float broad = gRock(vDome * vec3(.11, .16, .11)), mid = gRock(vDome * vec3(.55, 1.5, .55) + 9.), fine = gRock(vDome * 3.4 + 21.);
          vec3 dark = vec3(.040, .031, .025), warm = vec3(.098, .070, .051), pale = vec3(.26, .178, .125);
          vec3 col = mix(dark, warm, smoothstep(.25, .80, broad * .75 + mid * .35)) * mix(1., grain, .4) * (.86 + .28 * fine);
          // the plaster was laid in courses about 1.5 m high: each dried a little different, their joints are frayed
          float wander = h + (gSolid(vDome * .35) - .5) * .22 + (fine - .5) * .10, lift = floor(wander / 1.5), f = fract(wander / 1.5);
          col *= .86 + .28 * gHash(vec2(lift, 3.));
          float joint = 1. - smoothstep(.0, .035, min(f, 1. - f));
          col *= 1. - .22 * joint;
          // the skin has flaked off along some of the joints, more near the crown and on the weather side
          float flake = gRock(vec3(vDome.x * .42, h * 1.9, vDome.z * .42) + 31.), by = 1. - smoothstep(.02, .30, min(f, 1. - f));
          col = mix(col, pale * (.7 + .5 * fine), smoothstep(.60, .80, flake + by * .12 + .05 * smoothstep(14., 26., h)) * smoothstep(.36, .66, fine) * .5);
          // black growth runs down under the crown
          float fall = gRock(vec3(vDome.x * 1.5, h * .10, vDome.z * 1.5));
          col = mix(col, col * vec3(.50, .49, .48), smoothstep(.5, .72, fall) * (.2 + .35 * smoothstep(18., 27., h)));
          // the foot has lost its skin
          float foot = 1. - smoothstep(2.1, 3.3 + 1.1 * gSolid(vDome * .8), h);
          col = mix(col, vec3(.24, .152, .098) * (.65 + .6 * mid), foot * smoothstep(.36, .60, gRock(vDome * vec3(1.6, 1.1, 1.6) + 3.)) * .85);
          col = mix(col, col * vec3(.5, .48, .44), (1. - smoothstep(.85, 1.6, h)) * .55);
          diffuseColor.rgb = col * (1. - .12 * near * gRock(vDome * 24.));
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = .95;');
  };
  material.customProgramCacheKey = () => key + '|golghar-dome-4';
  material.needsUpdate = true;
}

// Rebuild the loaded model: only its plaster scan stays. The ground round it is in golghar-park.js.
export function rebuildGolghar(model) {
  let skin = null;
  const drop = [];
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (!o.isMesh) return;
    const name = o.material.name;
    if (name === 'weathered_lime') { skin = o; return; }
    if (/^(pink_stone|tread|dark_opening|entrance_grille|brick_walk|planter_wall|sandstone_trim|wrought_iron|park_lamp_glow|park_grass)$/.test(name)) { drop.push(o); return; }
  });
  for (const o of drop) { o.removeFromParent(); o.geometry.dispose(); }
  const host = skin?.parent ?? model, S = new Skin(), I = new Skin();
  flight(S, I, START); flight(S, I, START + Math.PI);
  for (const d of DOORS) doorway(S, I, d);
  for (const a of [START - .1, START - .1 + Math.PI]) steps(S, a);
  for (let i = 0; i < 48; i++) { const a = i / 48 * TAU, b = (i + 1) / 48 * TAU, r = 3.3 + WIDE; S.quad(polar(0, 0, FLOOR), polar(r, b, FLOOR), polar(r, a, FLOOR), polar(0, 0, FLOOR), [0, 1, 0], cStep); }
  I.bar([.8, FLOOR, .3], [.8, FLOOR + 5, .3], .05, .05, cGrille);
  for (const a of [START + 2.35, START + 2.35 + Math.PI]) for (let y = PLINTH + .1, last = null; y < FLOOR - 1.2; y += .9) { const p = polar(radiusAt(y) + .03, a + Math.sin(y * .7) * .006, y); if (last) I.bar(last, p, .05, .05, cPost); last = p; }
  // plinth and its stub posts
  const n = 128;
  for (let i = 0; i < n; i++) {
    const a = i / n * TAU, b = (i + 1) / n * TAU, na = [Math.cos(a), 0, Math.sin(a)], nb = [Math.cos(b), 0, Math.sin(b)];
    S.quad(polar(PLINTH_R, b, -.1), polar(PLINTH_R, a, -.1), polar(PLINTH_R, a, PLINTH), polar(PLINTH_R, b, PLINTH), [nb, na, na, nb], cBase, [[.95, b * 22], [.95, a * 22], [0, a * 22], [0, b * 22]]);
    S.quad(polar(PLINTH_R, b, PLINTH), polar(PLINTH_R, a, PLINTH), polar(19.6, a, PLINTH), polar(19.6, b, PLINTH), [0, 1, 0], cStep);
  }
  for (let i = 0; i < 40; i++) {
    const a = i / 40 * TAU, near = [...DOORS, START - .1, START - .1 + Math.PI].some((d) => Math.abs(Math.atan2(Math.sin(a - d), Math.cos(a - d))) < .07);
    if (near) continue;
    const [x, , z] = polar(PLINTH_R + .12, a, 0);
    for (let k = 0; k < 10; k++) {
      const b = k / 10 * TAU, c = (k + 1) / 10 * TAU, at = (t, y, r = .2) => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
      S.quad(at(c, -.05), at(b, -.05), at(b, 1), at(c, 1), [[Math.cos(c), 0, Math.sin(c)], [Math.cos(b), 0, Math.sin(b)], [Math.cos(b), 0, Math.sin(b)], [Math.cos(c), 0, Math.sin(c)]], cPost);
      S.quad(at(0, 1, 0), at(c, 1), at(b, 1), at(0, 1, 0), [0, 1, 0], cPost);
    }
  }
  host.add(S.mesh(plaster(), 'Golghar stairs and plinth'));
  const iron = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, metalness: .15 }); iron.name = 'golghar_iron';
  host.add(I.mesh(iron, 'Golghar rails and frames'));
  if (skin) { skin.geometry.dispose(); skin.geometry = dome(); }
  else { skin = new THREE.Mesh(dome(), new THREE.MeshStandardMaterial({ color: 0x8a8a8a })); skin.castShadow = skin.receiveShadow = true; host.add(skin); }   // without the model's plaster scan
  skin.material.vertexColors = false; weatherDome(skin.material);
  return model;
}
