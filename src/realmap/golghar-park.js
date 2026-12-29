// The ground round the Golghar: the paved court, the red planter walls with their clipped hedges, the lamps, the
// banyan, the lawns and the name cut in hedge. READ off an air photograph and ground photographs of 2016 to 2026; the
// air picture is laid on the map with the mapped park wall, so places are good to about 2 m. The court's way out to
// the east is cut short at the mapped wall, the one to the south-west at the mapped fountain.
import * as THREE from 'three';
import { fbm2, NOISE_GLSL } from '../render/ground-pbr.js';
import { inGolgharPark, GOLGHAR_PARK } from './landmark-patch.js';
import { lettering, skin, tone, blend, fadedTurf, nearGroup } from './setu-kit.js';
import { bushMesh } from './planted-median.js';
import { Skin, plaster } from './golghar-build.js';

const C = { x: 33, z: -53 };
// The edges of the lawns, each with the court on its right hand.
const EDGES = [
  [[72.4, -108], [70.4, -98], [67.6, -82], [65, -71.5], [62, -63], [60.9, -55.7], [60.6, -49.8], [59.6, -44], [56.4, -37.8], [51.4, -31.6], [46.3, -27], [40.9, -24], [35.2, -21], [31.5, -17], [30.2, -13.6]],
  [[20.4, -15], [19.9, -18.4], [15.9, -20.2], [10.2, -22.3], [3, -27.2], [-3.1, -35.1], [-7.6, -44], [-10.8, -52.4], [-16, -57.4], [-28, -60.2]],
  [[-28, -65], [-16, -62.9], [-9.2, -62.6], [-7.6, -65], [-10.7, -68.2], [-16, -71.6], [-22, -74]],
  [[-22.4, -86.4], [-20.2, -80.7], [-16, -76.3], [-10.3, -73.8], [-4.3, -73.5], [1.9, -73.8], [7.4, -75.8], [13.1, -79.6], [18.8, -83.2], [26.2, -85.2], [33.3, -85.2], [40.1, -83.6], [45.4, -81], [51, -76.6], [54.6, -73], [57.4, -73], [59.6, -77], [61.8, -86], [64.4, -100], [66.6, -111]],
].map((p) => new THREE.CatmullRomCurve3(p.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal').getSpacedPoints(p.length * 6).map((v) => [v.x, v.z]));
const COURT = [...EDGES[0], ...EDGES[1], ...EDGES[2], [-24, -78], ...EDGES[3], [69, -119.4], [75.6, -120.4], [76.6, -114.6], [74.6, -109]];
// The whole city's ground asks this for every point: anything outside the box round the court leaves at once.
const BOX = COURT.reduce((b, [x, z]) => [Math.min(b[0], x), Math.max(b[1], x), Math.min(b[2], z), Math.max(b[3], z)], [Infinity, -Infinity, Infinity, -Infinity]);
const LINES = Float64Array.from(COURT.flatMap(([ax, az], i) => { const [bx, bz] = COURT[(i || COURT.length) - 1]; return [ax, az, bx - ax, bz - az, bz, (bx - ax) * (bx - ax) + (bz - az) * (bz - az) || 1]; }));
export function onCourt(x, z, margin = 0) {
  if (x < BOX[0] - margin || x > BOX[1] + margin || z < BOX[2] - margin || z > BOX[3] + margin) return false;
  let inside = false;
  for (let o = 0; o < LINES.length; o += 6) {
    const ax = LINES[o], az = LINES[o + 1], dx = LINES[o + 2], dz = LINES[o + 3];
    if ((az > z) !== (LINES[o + 4] > z) && x < dx * (z - az) / dz + ax) inside = !inside;
    if (margin > 0) {
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / LINES[o + 5])), u = x - ax - dx * t, v = z - az - dz * t;
      if (u < margin && u > -margin && v < margin && v > -margin && Math.hypot(u, v) < margin) return true;
    }
  }
  return inside;
}
export const BANYAN = [-6.2, -34.6];
const NAME = { x: 63.6, z: -49, turn: -.17 };   // on the lawn between the court and the road wall, read from the court
export const keepClear = (x, z) => onCourt(x, z, 2.6) || Math.hypot(x - BANYAN[0], z - BANYAN[1]) < 13 || Math.hypot(x - NAME.x, z - NAME.z) < 8;

const RED = new THREE.Color(0x9c4334), CAP = new THREE.Color(0xb8aa98), LINE = new THREE.Color(0x8f4a42), PINK = new THREE.Color(0xa8655a);
const HIGH = .52, THICK = .34;

// Grey interlocking blocks laid in bands, moss in the joints, worn pale where people walk.
function paving() {
  const S = 1024, side = 3.2, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  let seed = 31; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  g.fillStyle = '#57544c'; g.fillRect(0, 0, S, S);
  const w = S / 16, h = S / 32;
  for (let j = 0; j < 32; j++) for (let i = -1; i < 17; i++) {
    const band = j % 8 === 0, k = (band ? 172 : 148) + (R() - .5) * 34, x = i * w + (j % 2) * w / 2, warm = R() * 9;
    g.fillStyle = `rgb(${k + warm | 0},${k + 1 | 0},${k - 9 | 0})`; g.fillRect(x + 1.6, j * h + 1.6, w - 3.2, h - 3.2);
    g.fillStyle = 'rgba(255,255,255,.10)'; g.fillRect(x + 1.6, j * h + 1.6, w - 3.2, 2); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + 1.6, j * h + h - 4, w - 3.2, 2.4);
    for (let q = 0; q < 16; q++) { g.fillStyle = R() < .5 ? 'rgba(40,36,30,.16)' : 'rgba(255,250,235,.12)'; g.fillRect(x + 2 + R() * (w - 6), j * h + 2 + R() * (h - 6), 1 + R() * 3, 1 + R() * 2); }
  }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8; map.repeat.setScalar(1 / side);
  const m = new THREE.MeshStandardMaterial({ map, color: 0xb9ab96, vertexColors: true, roughness: .92, envMapIntensity: .6, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -8 });   // over the mapped footways below, from any distance m.name = 'golghar_paving';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;\n' + NOISE_GLSL).replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      {
        float r = length(vAt), wide = gFbm(vAt * .21), fine = gFbm(vAt * 1.3 + 9.);
        diffuseColor.rgb *= .74 + .5 * wide;
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.16, 1.06, .88), smoothstep(.5, .72, fine) * .5);
        float joint = 1. - smoothstep(.16, .30, dot(texture2D(map, vMapUv).rgb, vec3(.33)));
        float moss = smoothstep(.50, .74, gFbm(vAt * .37 + 3.) + .22 * (1. - smoothstep(22.4, 24.2, r)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.075, .098, .032) * (.7 + .7 * fine), moss * (joint * .85 + .30 * smoothstep(.52, .68, fine)));
        diffuseColor.rgb *= 1. - .38 * (1. - smoothstep(22.4, 23.3, r));
      }`);
  };
  m.customProgramCacheKey = () => 'golghar-paving';
  return m;
}
function court(terrain, y) {
  const shape = new THREE.Shape(COURT.map(([x, z]) => new THREE.Vector2(x - C.x, -(z - C.z)))), g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2);
  const p = g.attributes.position, uv = g.attributes.uv, turn = .3;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); uv.setXY(i, x * Math.cos(turn) + z * Math.sin(turn), z * Math.cos(turn) - x * Math.sin(turn)); }
  g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(1), 3));
  const mat = paving(), m = new THREE.Mesh(g, mat); m.position.set(C.x, y, C.z); m.name = 'Golghar court'; m.receiveShadow = true;
  // the red lines laid through the paving, and the pink diamonds beside them
  const S = { p: [], n: [], c: [], uv: [] }, tri = (q, col) => { const up = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) < 0; for (const i of up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { S.p.push(q[i][0], .006, q[i][1]); S.n.push(0, 1, 0); S.c.push(col.r, col.g, col.b); S.uv.push(q[i][0], q[i][1]); } };
  const strip = (pts, w = .34) => { let run = 0;
    for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l * w / 2, nz = (b[0] - a[0]) / l * w / 2;
      tri([[a[0] + nx, a[1] + nz], [b[0] + nx, b[1] + nz], [b[0] - nx, b[1] - nz], [a[0] - nx, a[1] - nz]], LINE); run += l;
      if (run > 3.6) { run = 0; for (const s of [-1, 1]) { const x = b[0] + nx / w * 2 * 1.5 * s, z = b[1] + nz / w * 2 * 1.5 * s, d = .36; if ((i >> 1) % 2 === (s > 0 ? 1 : 0) && onCourt(x + C.x, z + C.z)) tri([[x + d, z], [x, z + d], [x - d, z], [x, z - d]], PINK); } } } };
  const arc = (a, b, r) => Array.from({ length: 41 }, (_, i) => { const t = a + (b - a) * i / 40; return [Math.cos(t) * r, Math.sin(t) * r]; }), local = (l) => l.map(([x, z]) => [x - C.x, z - C.z]);
  strip(arc(.75, 1.72, 27.2)); strip(arc(2.5, 5.7, 26.6));
  strip(local([[24.6, -14.4], [25.4, -20], [26.4, -25.6]]));
  strip(local([[-22.6, -78.4], [-15, -74], [-8.6, -69.6], [-2, -66]])); strip(local([[-22, -80.6], [-15.6, -75.4], [-8, -72], [0, -70]]));
  strip(local([[69.4, -108], [66.4, -92], [63, -76], [58, -67]]));
  const lg = new THREE.BufferGeometry(); for (const [k, v, n] of [['position', S.p, 3], ['normal', S.n, 3], ['color', S.c, 3], ['uv', S.uv, 2]]) lg.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
  const lm = new THREE.MeshStandardMaterial({ map: mat.map, vertexColors: true, roughness: .92, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -10 }); lm.color.setScalar(1.7);
  const lines = new THREE.Mesh(lg, lm); lines.position.copy(m.position); lines.receiveShadow = true; lines.name = 'Golghar court lines';
  return [m, lines];
}

// The planter wall along an edge, on the lawn's side of it, open where a mapped path goes through.
function planters(W, y, S, bushes) {
  const d = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]), ways = [];   // the pieces of street round the court
  for (const { pts } of W.streets) for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (Math.max(a[0], b[0]) > BOX[0] - 5 && Math.min(a[0], b[0]) < BOX[1] + 5 && Math.max(a[1], b[1]) > BOX[2] - 5 && Math.min(a[1], b[1]) < BOX[3] + 5) ways.push([a, b]);
  }
  const cross = (p, q) => ways.some(([a, b]) => d(a, b, p) * d(a, b, q) < 0 && d(p, q, a) * d(p, q, b) < 0);
  const paths = [];
  for (const E of EDGES) for (let i = 1; i < E.length; i++) if (cross(E[i - 1], E[i])) paths.push(E[i]);
  let k = 0;
  for (const E of EDGES) {
    const N = E.map((_, i) => { const a = E[Math.max(0, i - 1)], b = E[Math.min(E.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; });   // towards the lawn
    const open = (i) => paths.some(([x, z]) => Math.hypot(E[i][0] - x, E[i][1] - z) < 1.7);
    const P = (i, off, h) => [E[i][0] + N[i][0] * off - C.x, h, E[i][1] + N[i][1] * off - C.z], face = (i, s) => [N[i][0] * s, 0, N[i][1] * s];
    let along = 0, from = null;
    for (let i = 1; i < E.length; i++) {
      const shut = !open(i) && !open(i - 1), l = Math.hypot(E[i][0] - E[i - 1][0], E[i][1] - E[i - 1][1]), t0 = [0, -200 - along], t1 = [0, -200 - along - l], b0 = [HIGH, t0[1]], b1 = [HIGH, t1[1]];
      if (shut) {
        S.quad(P(i, 0, -.12), P(i - 1, 0, -.12), P(i - 1, 0, HIGH), P(i, 0, HIGH), [face(i, -1), face(i - 1, -1), face(i - 1, -1), face(i, -1)], RED, [b1, b0, t0, t1]);
        S.quad(P(i - 1, THICK, -.12), P(i, THICK, -.12), P(i, THICK, HIGH), P(i - 1, THICK, HIGH), [face(i - 1, 1), face(i, 1), face(i, 1), face(i - 1, 1)], RED, [b0, b1, t1, t0]);
        S.quad(P(i, -.05, HIGH + .07), P(i - 1, -.05, HIGH + .07), P(i - 1, THICK + .05, HIGH + .07), P(i, THICK + .05, HIGH + .07), [0, 1, 0], CAP, [[9, t1[1]], [9, t0[1]], [9, t0[1]], [9, t1[1]]]);
        for (const [o, s] of [[-.05, -1], [THICK + .05, 1]]) { const q = [P(i, o, HIGH), P(i - 1, o, HIGH), P(i - 1, o, HIGH + .07), P(i, o, HIGH + .07)]; S.quad(...q, face(i, s), CAP, [[9, t1[1]], [9, t0[1]], [9, t0[1]], [9, t1[1]]]); }
        from ??= i - 1;
        for (let d = (k * .62 - along % .62 + .62) % .62; d < l; d += .62) { const t = d / l, x = E[i - 1][0] + (E[i][0] - E[i - 1][0]) * t, z = E[i - 1][1] + (E[i][1] - E[i - 1][1]) * t, n = Math.sin(x * 12.9 + z * 78.2) * 43758.5, r = n - Math.floor(n);
          for (const [off, h] of [[.72, 1], [1.2, .94]]) bushes.push([x + N[i][0] * off, y + .1, z + N[i][1] * off, .86 + r * .1, h * (.88 + r * .1), r * 6.28 + off, 0]); }
      }
      if (from != null && (!shut || i === E.length - 1 || i - from >= 3)) {   // one box for up to three spans
        const j = shut ? i : i - 1, a = E[from], b = E[j], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len > .2) W.addOBB((a[0] + b[0]) / 2 + N[j][0] * .35, (a[1] + b[1]) / 2 + N[j][1] * .35, .5, len / 2 + .05, Math.atan2(b[0] - a[0], b[1] - a[1]), y - .3, 1);
        from = shut ? j : null;
      }
      if (shut !== (!open(Math.max(0, i - 2)) && !open(i - 1)) || i === 1 || i === E.length - 1) {   // the cut ends
        const q = shut && i === E.length - 1 ? i : i - 1, e = [P(q, -.07, -.1), P(q, THICK + .07, -.1)], dx = (E[i][0] - E[i - 1][0]) / l * .2, dz = (E[i][1] - E[i - 1][1]) / l * .2;
        const box = (h0, h1, col) => { const A = [e[0][0] - dx, h0, e[0][2] - dz], B = [e[1][0] - dx, h0, e[1][2] - dz], D = [e[1][0] + dx, h0, e[1][2] + dz], F = [e[0][0] + dx, h0, e[0][2] + dz], up = (v) => [v[0], h1, v[2]];
          for (const [a, b] of [[B, A], [D, B], [F, D], [A, F]]) S.flat(a, b, up(b), up(a), col, [[9, -200], [9, -200], [9, -200], [9, -200]]); S.quad(up(A), up(B), up(D), up(F), [0, 1, 0], col, [[9, -200], [9, -200], [9, -200], [9, -200]]); };
        box(-.1, HIGH + .16, RED); box(HIGH + .16, HIGH + .24, CAP);
      }
      along += l;
    }
    k++;
  }
}

// Black cast posts with a six-sided lantern, standing in the hedges.
function lamps(scene, W, y) {
  const at = [];
  for (const E of EDGES) for (let i = 5; i < E.length - 2; i += 21) { const a = E[i], b = E[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); at.push([a[0] + (b[1] - a[1]) / l * .95, a[1] - (b[0] - a[0]) / l * .95]); }
  const post = [[.17, .13, .5, .25], [.12, .055, .22, .6], [.05, .04, 2.6, 2], [.09, .05, .1, 3.32], [.06, .14, .12, 3.42], [.27, .24, .04, 4], [.02, .27, .2, 4.12], [.012, .03, .16, 4.28]].map(([t, b, h, c], i) => new THREE.CylinderGeometry(t, b, h, i < 4 ? 10 : 6).translate(0, c, 0));
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; post.push(new THREE.CylinderGeometry(.012, .012, .53, 4).rotateX(.0).translate(Math.sin(a) * .2, 3.73, Math.cos(a) * .2)); }
  const glow = new THREE.CylinderGeometry(.225, .135, .5, 6).translate(0, 3.73, 0), iron = new THREE.MeshStandardMaterial({ color: 0x14161a, roughness: .5, metalness: .5 }), glass = new THREE.MeshStandardMaterial({ color: 0xe9e2d0, roughness: .25, emissive: 0xffd9a0, emissiveIntensity: .1 });
  const g = mergeAll(post), o = new THREE.Object3D();
  for (const [geo, mat, name] of [[g, iron, 'Golghar lamps'], [glow, glass, 'Golghar lanterns']]) {
    const m = new THREE.InstancedMesh(geo, mat, at.length); at.forEach(([x, z], i) => { o.position.set(x, y, z); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.name = name; m.castShadow = geo === g; m.computeBoundingSphere(); scene.add(m);
  }
  for (const [x, z] of at) { W.lampPos.push([x, y + 3.8, z, 1, y]); W.addOBB(x, z, .12, .12, 0, y - .2, 3.5); }
  W.nightSet.push((n) => { glass.emissiveIntensity = .1 + n * 2.6; });
  return at.length;
}
function mergeAll(list) {
  const P = [], N = []; for (const q of list) { const f = q.toNonIndexed(); P.push(...f.attributes.position.array); N.push(...f.attributes.normal.array); q.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g;
}

// Watered lawns over the park's bare ground, thin and brown in places, faded out at the walls and the court.
function lawns(terrain, W) {
  const STEP = 2, pts = [], index = [], id = new Map(), X0 = -90, Z0 = -186;
  const vertex = (i, j) => { const key = i * 1000 + j; if (id.has(key)) return id.get(key);
    const x = X0 + i * STEP, z = Z0 + j * STEP, worn = fbm2(x * .07 + 5, z * .07), rich = fbm2(x * .21, z * .21 + 9), alpha = inGolgharPark(x, z) && !onCourt(x, z) && !(W.streetCls(x, z, .2) >= 0) ? Math.min(1, Math.max(0, 1.75 - worn * 2.1)) : 0;
    const n = pts.push([x, terrain.at(x, z) + .03, z, [...blend(tone('bright', .82), tone('grass'), Math.min(1, rich * 1.2)), alpha]]) - 1; id.set(key, n); return n; };
  for (let i = 0; i < 90; i++) for (let j = 0; j < 90; j++) {
    const x = X0 + (i + .5) * STEP, z = Z0 + (j + .5) * STEP; if (!inGolgharPark(x, z) || onCourt(x, z, 0) && !onCourt(x, z, .01)) continue;
    const q = [vertex(i, j), vertex(i + 1, j), vertex(i + 1, j + 1), vertex(i, j + 1)]; if (q.every((n) => pts[n][3][3] === 0)) continue;
    index.push(q[0], q[3], q[1], q[1], q[3], q[2]);
  }
  const m = new THREE.Mesh(skin(pts, index), fadedTurf()); m.name = 'Golghar lawns'; m.receiveShadow = true; m.renderOrder = 1; return m;
}

// The boundary: a white wall with a red foot, red piers and a blind arch in every bay.
let bay = null;
export function arcade() {
  if (bay) return bay;
  const c = document.createElement('canvas'); c.width = 512; c.height = 320; const g = c.getContext('2d'); let s = 5; const R = () => (s = s * 16807 % 2147483647) / 2147483647;
  g.fillStyle = '#d9cfbf'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#8e3d30'; g.fillRect(0, 0, 512, 26); g.fillRect(0, 262, 512, 58); g.fillRect(0, 0, 46, 320); g.fillRect(466, 0, 46, 320);
  const arch = (r) => { g.beginPath(); g.moveTo(256 - r, 262); g.lineTo(256 - r, 158); g.arc(256, 158, r, Math.PI, 0); g.lineTo(256 + r, 262); g.closePath(); g.fill(); };
  g.fillStyle = '#93402f'; arch(116); g.fillStyle = '#b9ac9a'; arch(98); g.fillStyle = '#d3c8b7'; g.save(); g.translate(7, 9); arch(94); g.restore();
  for (let i = 0; i < 900; i++) { const y = R() * 320, x = R() * 512; g.fillStyle = `rgba(48,36,26,${R() * .07})`; g.fillRect(x, y, 2 + R() * 26, 1 + R() * 6); }
  for (let i = 0; i < 70; i++) { const x = R() * 512, l = 20 + R() * 120, q = g.createLinearGradient(0, 0, 0, l); q.addColorStop(0, 'rgba(26,20,16,.34)'); q.addColorStop(1, 'rgba(26,20,16,0)'); g.fillStyle = q; g.fillRect(x, 0, 3 + R() * 9, l); }
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = THREE.RepeatWrapping; map.anisotropy = 8;
  return bay = new THREE.MeshStandardMaterial({ map, roughness: .9 });
}

export function golgharCourt(scene, W, terrain, { low = false } = {}) {
  const y = terrain.at(C.x, C.z) + .08, S = new Skin(), bushes = [];
  for (const m of court(terrain, y)) scene.add(m);
  planters(W, y, S, bushes);
  const walls = S.mesh(plaster(), 'Golghar planter walls'); walls.position.set(C.x, y, C.z); scene.add(walls);
  const rows = low ? bushes.filter((_, i) => i % 4 < 2) : bushes;
  scene.add(lawns(terrain, W));
  // GOL GHAR, clipped out of a hedge: letters of leaves a little under two metres high, leaning back on the grass
  const [parts] = lettering('GOL GHAR', 1.9), leaves = [], v = new THREE.Vector3(), step = low ? .3 : .2;
  const ray = new THREE.Raycaster(), solid = new THREE.Group(); for (const g of parts) solid.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })));
  solid.updateMatrixWorld(true);
  for (let x = -7; x < 7; x += step) for (let h = .06; h < 1.9; h += step) { ray.set(v.set(x, h, 5), new THREE.Vector3(0, 0, -1)); if (ray.intersectObject(solid, true).length) leaves.push([x, h]); }
  for (const g of parts) g.dispose();
  const face = Math.atan2(C.x - NAME.x, C.z - NAME.z) , cs = Math.cos(face), sn = Math.sin(face), ny = terrain.at(NAME.x, NAME.z), names = [];
  leaves.forEach(([x, h], i) => { const back = -h * .35; names.push([NAME.x + x * cs + back * sn, ny + h * .94 - .1, NAME.z - x * sn + back * cs, .3, .32, i * 2.4, 0]); });
  const hedge = bushMesh(rows, 'Golghar hedges'), name = bushMesh(names, 'Golghar hedge name'); const c = new THREE.Color();
  rows.forEach((_, i) => { hedge.getColorAt(i, c); hedge.setColorAt(i, c.multiply(TINT)); }); names.forEach((_, i) => { name.getColorAt(i, c); name.setColorAt(i, c.multiply(TINT).multiplyScalar(1.1)); });
  hedge.castShadow = !low;
  nearGroup(scene, 'Golghar planting', C.x, C.z, low ? 160 : 300, [hedge, name]);
  return { bushes: rows.length + names.length, lamps: lamps(scene, W, y) };
}
const TINT = new THREE.Color(1.35, 1.3, .82);
export { GOLGHAR_PARK };
