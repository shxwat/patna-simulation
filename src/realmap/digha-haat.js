// Digha Haat: the vegetable and fruit market on both edges of Ashok Rajpath just west of the Atal Path flyover.
//
// verified: rows of big umbrellas in coloured segments and of blue, red and yellow tarpaulins on bamboo, with vegetables
//   and fruit heaped in cloth-lined baskets on the ground and on low planks, on both sides of the road west of the
//   flyover (market still, rides of 2021 and late 2025).
// approx: the number and exact places of the stalls. They keep off the asphalt here, so that traffic can pass.
// Each stall packs up some time after 22:35 and opens again around 06:00; in between a tarpaulin is tied over the goods.
import * as THREE from 'three';
import { merge, paint, rng } from '../core/geo.js';
import { LIGHT } from '../env/city-life.js';
import { ENV } from '../env/env.js';
import { pavedStreets, streetWidth } from './network.js';
import { roadDust } from './kurji-ground.js';
import { frame, roadside, takeGround } from './kurji-kit.js';
import { haatCrowd } from './kurji-haat-crowd.js';
import { STALLS } from './digha-forecourt.js';

const Z0 = -5080, Z1 = -4838;
const SETS = [[0x2f8f4e, 0xe2c53a, 0x2f58a8, 0xc23a32], [0xc8403a, 0xe8e2d2, 0xc8403a, 0xe8e2d2], [0x2b61b0, 0xe6b92e, 0x2b61b0, 0x3a9a57], [0xd9782c, 0x36884f, 0xe7dcc2, 0x36538f]];
const TARPS = [0x2c5fb3, 0xd8a62c, 0xb23a34, 0x2f7f8f];
// what lies in the baskets: [colour, second colour, half width, half height, half length, shape]
const FOOD = [
  [0x4f8a2c, 0x7aa63a, .017, .017, .075, 'pod'], [0xd8d2b4, 0xc9bf92, .1, .085, .1, 'cauliflower'], [0xb32a1a, 0xc9471f, .047, .042, .047], [0x3f1f49, 0x54285a, .046, .046, .085],
  [0xd08a24, 0xc9a02e, .052, .05, .058], [0x2f6426, 0x4c8436, .045, .018, .11, 'leaf'], [0x9f8250, 0x8a6f45, .046, .04, .056], [0xc7631c, 0xd4781f, .05, .048, .05]];

function umbrella(colors, seed) {
  const R = rng(seed), parts = [], r = 1.45, y0 = 2.02, y1 = 2.5, n = 8;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, b = (i + 1) / n * Math.PI * 2, sag = .05 + R() * .07, m = (a + b) / 2;
    const p = (t, q, y) => [Math.sin(t) * q, y, Math.cos(t) * q], g = new THREE.BufferGeometry();
    // two rings and a hanging edge; both faces, since you look up into it
    const tri = [[0, y1, 0], p(a, r * .55, y1 - .13), p(b, r * .55, y1 - .13), p(a, r, y0), p(b, r, y0), p(m, r * .97, y0 - sag), p(a, r * 1.005, y0 - .14), p(b, r * 1.005, y0 - .14), p(m, r * .99, y0 - .2)];
    const f = [0, 1, 2, 1, 3, 5, 1, 5, 2, 2, 5, 4, 3, 6, 5, 6, 8, 5, 5, 8, 7, 5, 7, 4], all = [...f, ...f.slice().reverse()];
    g.setAttribute('position', new THREE.Float32BufferAttribute(all.flatMap((q) => tri[q]), 3)); g.computeVertexNormals();
    parts.push(paint(g, colors[i % colors.length]));
  }
  parts.push(paint(new THREE.CylinderGeometry(.022, .026, 2.6, 6).toNonIndexed().translate(0, 1.25, 0), 0x9a7a4c));
  parts.push(paint(new THREE.CylinderGeometry(.16, .2, .16, 8).toNonIndexed().translate(0, .08, 0), 0x77706a));
  return merge(parts);
}
function tarpaulin(color, seed) {
  const R = rng(seed), parts = [], W = 3.2, D = 2.5, N = 8, M = 5, h = [];
  for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) { const u = i / N, v = j / M; h.push([(u - .5) * W, 2.42 - v * .42 - Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * .2 + (R() - .5) * .05 - (v === 1 ? .1 * (i % 2) : 0), (v - .5) * D]); }
  const pos = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; for (const q of [a, c, b, b, c, d, a, b, c, b, d, c]) pos.push(...h[q]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); parts.push(paint(g, color));
  for (const [x, z, y] of [[-W / 2, -D / 2, 2.55], [W / 2, -D / 2, 2.5], [-W / 2, D / 2, 2.15], [W / 2, D / 2, 2.1]]) parts.push(paint(new THREE.CylinderGeometry(.025, .032, y + .3, 6).toNonIndexed().translate(x * .98, y / 2 - .15, z * .97), 0x9c7f4e));
  parts.push(paint(new THREE.CylinderGeometry(.02, .02, W, 5).rotateZ(Math.PI / 2).toNonIndexed().translate(0, 2.4, -D / 2), 0x8d7146));
  return merge(parts);
}
// goods of one stall: baskets lined with cloth, heaped; a plank with crates behind. `near`: for the few stalls in reach.
function goods(seed, { low = false, near = false } = {}) {
  const R = rng(seed), parts = [], add = (g, c) => parts.push(paint(g.index ? g.toNonIndexed() : g, c)), tone = new THREE.Color(), other = new THREE.Color();
  // a ball's own normals instead of flat faces, but not on leaves
  const ball = (detail, leaf) => { const g = detail < 0 ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, detail); if (!leaf) g.attributes.normal.array.set(g.attributes.position.array); return g; };
  const curd = () => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], t = .94 + .09 * Math.sin(x * 9 + 1) * Math.sin(y * 9 + z * 4) + .05 * Math.sin(z * 11 - x * 5); p.setXYZ(i, x * t, y * t, z * t); } g.computeVertexNormals(); return g; };
  const heap = (x, z, r, base, kind) => {
    const [c, ripe, a, b, l, shape] = FOOD[kind], grow = near ? 1 : low ? 1.8 : 1.6, high = r * .62, wide = shape === 'pod' ? (a + l) * .42 : (a + l) / 2;
    const n = Math.max(4, Math.round((shape === 'leaf' ? 3.4 : 1.3) * (r / (wide * grow)) ** 2));
    for (let i = 0; i < n; i++) {
      const q = Math.sqrt((i + .3) / n), t = i * 2.4 + R() * .3, d = q * (r - wide * .4), h = base + high * (1 - q * q) + (R() - .5) * b * .5, turn = shape === 'leaf' ? Math.PI / 2 - t + (R() - .5) * .9 : R() * 6.28;
      const put = (g, k) => g.scale(a * k * grow, b * k * grow, l * k * grow).rotateX(shape === 'leaf' || shape === 'pod' ? q * .6 * (shape === 'leaf' ? 1 : R() - .5) : (R() - .5) * .8).rotateY(turn).translate(x + Math.cos(t) * d, h, z + Math.sin(t) * d);
      tone.set(c).lerp(other.set(ripe), R()).multiplyScalar(.8 + R() * .35);
      add(put(near && shape === 'cauliflower' ? curd() : ball(near ? 0 : -1, shape === 'leaf'), .92 + R() * .2), tone.getHex());
      if (shape === 'cauliflower') for (const twist of [0, .8]) add(put(ball(-1, true).rotateY(twist), 1.2).translate(0, -.05, 0), twist ? 0x5d8a3f : 0x476f30);
    }
    add(new THREE.SphereGeometry(r * .93, near ? 12 : 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, high / r, 1).translate(x, base - .01, z), tone.set(c).multiplyScalar(.45).getHex());
  };
  let k = Math.floor(R() * FOOD.length);
  for (const [x, z, r] of [[-1.1, .72, .36], [-.32, .78, .4], [.5, .74, .37], [1.22, .7, .33]]) {
    const cloth = [0xb7ac94, 0x9c8a66, 0xc4bba8][Math.floor(R() * 3)], cane = [0x8a6538, 0x7a5a34, 0x96703f][Math.floor(R() * 3)], sides = near ? 18 : 11;
    if (near) for (let i = 0; i < 4; i++) add(new THREE.CylinderGeometry(r * (.83 + i * .05), r * (.79 + i * .05), .056, sides).translate(x, .03 + i * .054, z), tone.set(cane).multiplyScalar(i % 2 ? 1.12 : .85).getHex());
    else add(new THREE.CylinderGeometry(r * .97, r * .79, .215, sides).translate(x, .108, z), cane);
    add(new THREE.CylinderGeometry(r * 1.02, r * .98, .06, sides).translate(x, .24, z), cloth);
    heap(x, z, r * .92, .265, k++ % FOOD.length);
  }
  add(new THREE.BoxGeometry(2.7, .06, .75).translate(0, .42, -.12), 0x6a4e32);
  for (const x of [-1.15, 1.15]) add(new THREE.BoxGeometry(.12, .4, .6).translate(x, .2, -.12), 0x5b4128);
  for (let i = 0; i < 4; i++) {
    const x = -1.09 + i * .64, kind = (k + i) % FOOD.length, crate = [0x27548f, 0x7a5c39, 0x33693f][i % 3];
    if (near) for (let e = 0; e < 3; e++) { for (const e2 of [-1, 1]) { add(new THREE.BoxGeometry(.54, .045, .02).translate(x, .475 + e * .06, -.12 + e2 * .25), crate); add(new THREE.BoxGeometry(.02, .045, .5).translate(x + e2 * .26, .475 + e * .06, -.12), crate); } }
    add(new THREE.BoxGeometry(near ? .5 : .54, .15, near ? .48 : .52).translate(x, .525, -.12), near ? tone.set(crate).multiplyScalar(.35).getHex() : crate);
    heap(x, -.12, .23, .6, kind);
  }
  // sacks behind, and the scale with its steel pan
  for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(.27, near ? 10 : 7, 6).scale(1, 1.25, .85).translate(-.8 + i * .75, .28, -.86), [0xa79a7a, 0xbdb7a2, 0x94794d][i]);
  add(new THREE.BoxGeometry(.24, .1, .26).translate(1.24, .5, -.15), 0x30363a); add(new THREE.CylinderGeometry(.13, .11, .02, near ? 14 : 8).translate(1.24, .575, -.15), 0x9aa0a2);
  return merge(parts);
}

// ---- the bulb
const BULB = [.35, 1.72, .3];   // low and in front, where it shows under the edge of the cover
const bulb = () => merge([
  paint(new THREE.SphereGeometry(.042, 9, 7).toNonIndexed().translate(...BULB), 0xffffff),
  paint(new THREE.CylinderGeometry(.022, .03, .07, 6).toNonIndexed().translate(BULB[0], BULB[1] + .065, BULB[2]), 0x2b2b2a),
  paint(new THREE.CylinderGeometry(.005, .005, .56, 3).toNonIndexed().translate(BULB[0], BULB[1] + .37, BULB[2]), 0x1f1f1f),
]);
// What the bulb throws on every corner of the stall is worked out once, here: 92 bulbs are too many for lights.
// `through`: cloth, which also glows on the side away from the bulb.
function lit(g, through = false) {
  const p = g.attributes.position, n = g.attributes.normal, glow = new Float32Array(p.count), way = new THREE.Vector3(), face = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    way.set(...BULB).sub(face.fromBufferAttribute(p, i));
    const d = way.length();
    if (through && d < .045) { glow[i] = 14; continue; }   // the glass itself
    const facing = way.dot(face.fromBufferAttribute(n, i)) / Math.max(d, .01);
    glow[i] = (Math.max(0, facing) * .85 + (through ? Math.max(0, -facing) * .5 : 0) + .15) / (d * d + .45);
  }
  g.setAttribute('glow', new THREE.BufferAttribute(glow, 1));
  return g;
}
// The bulbs come on stall by stall at dusk and go out with the other stalls of the city. Most are white LEDs, some warm.
const BULB_GLSL = /* glsl */`
  uniform float uLampLevel, uThelaOpen;
  vec3 bulbLight(vec2 at) {
    float h = fract(sin(dot(floor(at), vec2(12.9898, 78.233))) * 43758.5453);
    return mix(vec3(1., .70, .40), vec3(.93, .96, 1.), step(.3, fract(h * 7.))) * smoothstep(.04 + .5 * h, .12 + .5 * h, uLampLevel) * uThelaOpen;
  }`;
function bulbLit(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLampLevel = LIGHT.lamp; shader.uniforms.uThelaOpen = LIGHT.open;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute float glow; varying vec3 vGlow;
      #ifndef USE_INSTANCING
        attribute vec2 stall;
      #endif` + BULB_GLSL).replace('#include <project_vertex>', `#include <project_vertex>
      #ifdef USE_INSTANCING
        vec2 stall = (modelMatrix * instanceMatrix * vec4(0., 0., 0., 1.)).xz;
      #endif
      vGlow = glow * bulbLight(stall);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 1.05;');
  };
  material.customProgramCacheKey = () => 'haat bulb';
  return material;
}
const POOL = 3.6;
// The pool under the bulb: it multiplies what is already drawn, so paving, dust and kerb keep their own colours.
const poolMaterial = () => new THREE.ShaderMaterial({
  uniforms: { uLampLevel: LIGHT.lamp, uThelaOpen: LIGHT.open, direct: { value: false } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  vertexShader: `attribute vec2 stall; varying vec3 vGlow; varying vec2 vAt; ${BULB_GLSL}
    void main() { vAt = uv; vGlow = bulbLight(stall); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: `uniform bool direct; varying vec3 vGlow; varying vec2 vAt;
    void main() { float r = dot(vAt, vAt); vec3 more = vGlow * 2.2 * pow(1. + r / 3.6, -1.5) * smoothstep(${(POOL * POOL).toFixed(1)}, ${(POOL * POOL * .2).toFixed(1)}, r);
      if (direct) more = pow(1. + more, vec3(.4)) - 1.;   // drawn straight to the screen the picture is already encoded
      gl_FragColor = vec4(more, 1.); }`,
});
const pool = () => { const g = new THREE.PlaneGeometry(POOL * 2, POOL * 2).rotateX(-Math.PI / 2).toNonIndexed(), p = g.attributes.position; for (let i = 0; i < p.count; i++) g.attributes.uv.setXY(i, p.getX(i), p.getZ(i)); return g.translate(BULB[0], .05, BULB[2]); };

// ---- packed up for the night
const DRAPE = [[-1.2, .02], [-1.13, .2], [-1.04, .4], [-.86, .6], [-.6, .64], [-.38, .7], [-.12, .78], [.14, .74], [.38, .57], [.58, .55], [.78, .58], [.98, .43], [1.1, .2], [1.24, .02]];
const HEAPS = [-1.1, -.32, .5, 1.22];
// a tarpaulin over the heaps, roped, with stones on its corners: it sags between them and lies in folds at the edge
function bundle(color, seed) {
  const R = rng(seed), parts = [], N = 26, row = DRAPE.length, tall = .82 + R() * .3, wave = R() * 6, fold = Array.from({ length: N + 1 }, () => R() - .5);
  const grid = Array.from({ length: N + 1 }, (_, i) => DRAPE.map(([z, h], k) => {
    const x = (i / N - .5) * 3.36, end = Math.min(1, Math.max(0, (1.67 - Math.abs(x)) / .3)) ** .6, near = Math.min(...HEAPS.map((q) => Math.abs(q - x))), edge = k < 3 || k > row - 4;
    const sag = (z > .1 ? .26 : .1) * Math.min(1, near / .4) ** 2, crease = edge ? fold[i] * .14 : Math.sin(x * 9 + z * 5 + wave) * .012 + (R() - .5) * .03;
    return [x + (R() - .5) * .03, .015 + h * tall * end * (1 - sag) + (h > .1 ? crease * .25 : 0), z + (edge ? Math.sign(z) * (fold[i] * .09 - .02) : 0)];
  })), I = [];
  for (let i = 0; i < N; i++) for (let k = 0; k < row - 1; k++) { const a = i * row + k, b = a + row; I.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(grid.flat(2), 3)); g.setIndex(I); g.computeVertexNormals();
  const sheet = paint(g, color), dirt = sheet.attributes.color, at = sheet.attributes.position;   // faded on top, dusty at the foot
  for (let v = 0; v < dirt.count; v++) { const y = at.getY(v), x = at.getX(v), t = Math.max(0, 1 - y / .22) * .6 + .1 + .1 * Math.sin(x * 4.1 + seed) * Math.sin(at.getZ(v) * 5 + seed); dirt.setXYZ(v, ...[[dirt.getX(v), .16], [dirt.getY(v), .12], [dirt.getZ(v), .08]].map(([c, d]) => (c * .62 + .015) * (1 - t) + d * t)); }
  parts.push(sheet);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), turn = new THREE.Quaternion(), y = new THREE.Vector3(0, 1, 0), rope = (points) => {
    for (let i = 1; i < points.length; i++) { a.set(...points[i - 1]); b.set(...points[i]).sub(a); const l = b.length(); parts.push(paint(new THREE.CylinderGeometry(.011, .011, l, 4, 1, true).applyQuaternion(turn.setFromUnitVectors(y, b.normalize())).translate(a.x + b.x * l / 2, a.y + b.y * l / 2 + .012, a.z + b.z * l / 2).toNonIndexed(), 0xb9a77c)); }
  };
  rope(grid[5]); rope(grid[N - 6]); rope(grid.map((c) => c[6]));
  for (const x of [-1.6, -.4, .7, 1.62]) parts.push(paint(new THREE.IcosahedronGeometry(.1, 0).scale(1.2, .7, .9).rotateY(R() * 6).translate(x + R() * .1, .07, 1.2), 0x7d766c));
  return merge(parts);
}
// sold out: a bare plank, the baskets stacked upside down on it
function bare(seed) {
  const R = rng(seed), parts = [paint(new THREE.BoxGeometry(2.7, .06, .75).translate(0, .42, -.12), 0x7a5a38)];
  for (const x of [-1.15, 1.15]) parts.push(paint(new THREE.BoxGeometry(.12, .4, .6).translate(x, .2, -.12), 0x6b4c2e));
  for (const [x, z, y, n] of [[-.75, -.1, .45, 3], [.15, -.14, .45, 2], [.95, .72, 0, 2]]) for (let i = 0; i < n; i++) parts.push(paint(new THREE.CylinderGeometry(.27, .35, .25, 11).translate(x + (R() - .5) * .04, y + .125 + i * .09, z), [0xb9a67e, 0xa98f62, 0xc2b28c][i]));
  for (let i = 0; i < 3; i++) parts.push(paint(new THREE.SphereGeometry(.3, 8, 5).scale(1.1, .3, .8).toNonIndexed().translate(-.7 + i * .6, .1, -.86), 0xb5a88c));
  return merge(parts);
}
function foldedUmbrella(colors) {
  const parts = [paint(new THREE.CylinderGeometry(.022, .026, 2.6, 6).toNonIndexed().translate(0, 1.25, 0), 0x9a7a4c), paint(new THREE.CylinderGeometry(.16, .2, .16, 8).toNonIndexed().translate(0, .08, 0), 0x77706a)];
  const at = (i, y, r) => { const a = i / 16 * Math.PI * 2, q = r * (i % 2 ? .55 : 1); return [Math.sin(a) * q, y, Math.cos(a) * q]; }, rings = [[2.52, .02], [2.0, .085], [1.72, .065], [1.18, .13]];   // tied in at 1.72
  for (let i = 0; i < 16; i++) {
    const p = [];
    for (let k = 1; k < rings.length; k++) { const a = at(i, ...rings[k - 1]), b = at(i + 1, ...rings[k - 1]), c = at(i, ...rings[k]), d = at(i + 1, ...rings[k]); p.push(...a, ...c, ...b, ...b, ...c, ...d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); parts.push(paint(g, colors[(i >> 1) % colors.length]));
  }
  return merge(parts);
}
const REACH = 15, NEAR = 10;   // metres to a stall whose goods are drawn in full, and how many of one kind
function bareFrame() {
  const parts = [paint(new THREE.CylinderGeometry(.02, .02, 3.2, 5).rotateZ(Math.PI / 2).toNonIndexed().translate(0, 2.4, -1.25), 0x8d7146)];
  for (const [x, z, y] of [[-1.6, -1.25, 2.55], [1.6, -1.25, 2.5], [-1.6, 1.25, 2.15], [1.6, 1.25, 2.1]]) parts.push(paint(new THREE.CylinderGeometry(.025, .032, y + .3, 6).toNonIndexed().translate(x * .98, y / 2 - .15, z * .97), 0x9c7f4e));
  return merge(parts);
}

// One mesh for many stalls. show(stalls) draws only these: the triangles stay where they are, the index is rewritten.
function rowOf(pieces, material, name) {
  const g = merge(pieces), at = []; let n = 0;
  for (const p of pieces) { at.push(n); n += p.attributes.position.count; p.dispose(); }
  at.push(n); g.setIndex(new THREE.BufferAttribute(new Uint32Array(n), 1)); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material); mesh.name = name; mesh.receiveShadow = true;
  mesh.show = (on) => { let k = 0; on.forEach((yes, i) => { if (yes) for (let v = at[i]; v < at[i + 1]; v++) g.index.array[k++] = v; }); g.index.needsUpdate = true; g.setDrawRange(0, k); };
  return mesh;
}

export function dighaHaat(scene, W, terrain, { low = false } = {}) {
  const R = rng(8101), spots = [];
  const road = W.streets.find((s) => /^ashok rajpath$/i.test(s.name || '') && s.ow && !s.br && s.pts.some(([, z]) => z > Z0 && z < Z1));
  if (!road) return null;
  const half = streetWidth(road) / 2, paved = pavedStreets(W), clear = (x, z, r) => W.streetCls(x, z, r) < 0 && !W.containsBuilding(x, z, r) && !W.trafficSurfaceAt?.(x, z, terrain.at(x, z), r + .1)
    && !W.dividerAt?.(x, z) && !W.standingAt?.(x, z, r) && W.overheadAt?.(x, z) == null;
  for (const river of [true, false]) {
    const line = roadside(W, Z0, Z1, river, half + 3.2, .5);   // people walk between the stalls and the kerb
    let next = 0, bunch = 0;
    line.forEach((p, i) => {
      if (i < next) return;
      // the stall's whole footprint, and a way through behind it
      const ok = [-1.55, 0, 1.55].every((t) => [-1.1, 1.05].every((d) => clear(p.x + p.tx * t - p.nx * d, p.z + p.tz * t - p.nz * d, .3)));
      if (!ok || [-5, 5].some((t) => W.streetCls(p.x + p.tx * t, p.z + p.tz * t, .3) >= 0)) return;   // nor on the rounded corner of a side street
      spots.push({ ...p, y: terrain.at(p.x, p.z) + (paved(p.x, p.z) ? .15 : 0) });
      next = i + (++bunch % 5 ? 8 : 15 + Math.floor(R() * 9));   // 4 m from stall to stall, a gap after five
    });
  }
  // the few under sheets on the forecourt further east, between Gates 88 and 96
  for (const [z, off] of STALLS) {
    const p = roadside(W, z - 6, z + 6, false, half + off, .5).reduce((best, q) => (!best || Math.abs(q.z - z) < Math.abs(best.z - z) ? q : best), null);
    if (p && [-1.55, 0, 1.55].every((t) => [-1.1, 1.05].every((d) => clear(p.x + p.tx * t - p.nx * d, p.z + p.tz * t - p.nz * d, .3)))) spots.push({ ...p, y: terrain.at(p.x, p.z) + (paved(p.x, p.z) ? .15 : 0), sheet: true });
  }
  if (!spots.length) return { stalls: 0 };
  const cloth = bulbLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 })), wares = bulbLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78 }));
  const night = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72 }), glow = poolMaterial(), lamp = bulb();
  const covers = [...SETS.map((c, i) => umbrella(c, 31 + i)), ...TARPS.map((c, i) => tarpaulin(c, 71 + i))].map((g) => lit(merge([g, lamp]), true)), loads = [11, 12, 13, 14].map((s) => lit(goods(s, { low })));
  const closeUp = [11, 12, 13, 14].map((s) => { const g = lit(goods(s, { near: true })), mesh = new THREE.InstancedMesh(g, wares, NEAR); mesh.name = 'Digha Haat'; mesh.receiveShadow = true; mesh.count = 0; mesh.visible = mesh.frustumCulled = false; scene.add(mesh); return mesh; });
  const stands = [...SETS.map(foldedUmbrella), ...TARPS.map(bareFrame)], sheets = [0x2c5fb3, 0xd8a62c, 0x2f7f8f, 0x4a4f55, 0xc06a2c];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
  // a few stretches, each drawn only from near
  const parts = new Map();
  spots.forEach((s, i) => {
    const key = Math.floor((s.z - Z0) / (low ? 41 : 82));   // on low the goods show from near only, so the stretches are short
    if (!parts.has(key)) parts.set(key, []);
    parts.get(key).push(s);
    s.yaw = Math.atan2(s.nx, s.nz); s.pick = R() < .58 && !s.sheet ? Math.floor(R() * SETS.length) : SETS.length + Math.floor(R() * TARPS.length); s.tilt = s.yaw + (R() - .5) * .3;
    s.load = i % loads.length; s.shutAt = 22.6 + R() * .8; s.openAt = 5.4 + R() * .9; s.open = true; s.seed = i;
    if (i % 2 === 0) W.lampPos?.push(s.lamp = Object.assign([s.x + Math.cos(s.yaw) * BULB[0], s.y + BULB[1], s.z - Math.sin(s.yaw) * BULB[0], .3], { stall: true }));
    // customers walk round it and cars stop at it
    W.addOBB(s.x, s.z, 1.5, .95, s.yaw, s.y - .2, 1.1);
    takeGround(W, frame(s.x, s.z, s.nx, s.nz), 0, 0, 1.6, 1.15, .2);
  });
  const rows = [];
  for (const list of parts.values()) {
    const cx = list.reduce((t, s) => t + s.x, 0) / list.length, cz = list.reduce((t, s) => t + s.z, 0) / list.length, group = new THREE.Group(), at = new THREE.Vector3();
    const place = (s, yaw) => m.compose(at.set(s.x - cx, s.y, s.z - cz), q.setFromAxisAngle(up, yaw), one);
    const own = (g, s, yaw, mark) => { g = g.clone().applyMatrix4(place(s, yaw)); if (mark) { const a = new Float32Array(g.attributes.position.count * 2); for (let i = 0; i < a.length; i += 2) { a[i] = s.x; a[i + 1] = s.z; } g.setAttribute('stall', new THREE.BufferAttribute(a, 2)); } return g; };
    const cover = rowOf(list.map((s) => own(covers[s.pick], s, s.tilt, true)), cloth, 'Digha Haat'), pools = rowOf(list.map((s) => own(pool(), s, s.yaw, true)), glow, 'Digha Haat light');
    const packed = rowOf(list.map((s) => merge([own(stands[s.pick], s, s.tilt), own(s.seed % 6 === 4 ? bare(s.seed) : bundle(s.pick < SETS.length ? sheets[s.seed % sheets.length] : TARPS[s.pick - SETS.length], s.seed), s, s.yaw)])), night, 'Digha Haat packed');
    cover.castShadow = packed.castShadow = true; pools.receiveShadow = false; pools.renderOrder = 2;
    pools.onBeforeRender = (renderer) => { const direct = renderer.getRenderTarget() === null; if (glow.uniforms.direct.value !== direct) { glow.uniforms.direct.value = direct; glow.uniformsNeedUpdate = true; } };
    group.add(cover, pools, packed);
    const wide = new THREE.Group(), wares4 = []; wide.add(...group.children.map((c) => Object.assign(c.clone(), { onBeforeRender: c.onBeforeRender })));
    loads.forEach((g, k) => {
      const its = list.filter((s) => s.load === k); if (!its.length) return;
      const mesh = new THREE.InstancedMesh(g, wares, its.length);
      its.forEach((s, i) => mesh.setMatrixAt(i, place(s, s.yaw)));
      mesh.name = 'Digha Haat'; mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh); wares4.push([mesh, its]);
    });
    const lod = new THREE.LOD(); lod.name = 'Digha Haat';
    lod.addLevel(group, 0); lod.addLevel(wide, low ? 75 : 95, .05); lod.addLevel(new THREE.Group(), 520, .05);
    lod.position.set(cx, 0, cz); scene.add(lod);
    const show = () => {
      const open = list.map((s) => s.open);
      cover.show(open); pools.show(open); packed.show(open.map((o) => !o));
      for (const [mesh, its] of wares4) { let n = 0; for (const s of its) if (s.open && !s.near) mesh.setMatrixAt(n++, place(s, s.yaw)); mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; }
      for (const s of list) if (s.lamp) s.lamp[3] = s.open ? .3 : 0;
    };
    show();
    rows.push({ list, show });
  }
  // A stall opens and packs up while nobody looks at it: behind the camera or far away.
  const look = new THREE.Vector3(), last = new THREE.Vector3(Infinity, 0, 0), before = W.cityUpdate; let wait = 0, clock = -9;
  W.cityUpdate = (camera) => {
    before?.(camera);
    glow.visible = LIGHT.lamp.value * LIGHT.open.value > .03;
    if (--wait > 0) return;
    wait = 12;   // frames
    const { x, z } = camera.position, hour = ENV.driven ? ENV.time.ist.hour : 16, jumped = Math.abs(hour - clock) > .4 || (x - last.x) ** 2 + (z - last.z) ** 2 > 60 ** 2;
    last.copy(camera.position); clock = hour;
    if (z < Z0 - 780 || z > -4040 + 780) return;
    camera.getWorldDirection(look);
    let moved = false;
    for (const row of rows) {
      let changed = false;
      for (const s of row.list) {
        const open = hour >= s.openAt && hour < s.shutAt, dx = s.x - x, dz = s.z - z, d = Math.hypot(dx, dz), near = d < (low ? 10 : REACH) + (s.near ? 2 : 0);
        if (near !== !!s.near) { s.near = near; changed = true; }
        if (open === s.open || !jumped && d < 160 && (d < 8 || dx * look.x + dz * look.z > -2)) continue;
        s.open = open; changed = true;
      }
      if (changed) { row.show(); moved = true; }
    }
    if (moved) closeUp.forEach((mesh, k) => {
      let n = 0;
      for (const s of spots) if (s.near && s.open && s.load === k && n < NEAR) mesh.setMatrixAt(n++, m.compose(look.set(s.x, s.y, s.z), q.setFromAxisAngle(up, s.yaw), one));
      mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
    });
  };
  W.haatCrowd = haatCrowd(W, spots, { low });
  const dust = roadDust(scene, W, terrain, [[Z0 - 6, Z1 + 6, true, 7], [Z0 - 6, Z1 + 6, false, 7]]);
  return { dust, stalls: spots.length, parts: parts.size, goods: loads.map((g) => g.attributes.position.count / 3), near: closeUp.map((c) => c.geometry.attributes.position.count / 3) };
}
