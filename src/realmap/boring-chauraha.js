// Boring Road Chauraha as rebuilt in March 2026: the paved island between the two carriageways of Boring Canal Road
// with the coiled stainless-steel "cobra" fountain, the 15 ft solar palm light, brick planters, the slogan board, and the
// Shiva temple whose rear wall carries the green wall; and the Hanuman temple on its own small island.
//
// verified: the island and the crossing (OSM Boring Road / East and West Boring Canal Road), the Hanuman temple (OSM
//   node 11698706814), the list of pieces, the 15 ft light, about 500 sq ft of green wall and 3,500 sq ft of work (Patna
//   Press, 24 March 2026), the shapes of the coil and of the solar palm (its photograph), the brick planters with a
//   painted foot (the published design drawing).
// approx: where each piece stands on the island, the size of the coil, and both temple buildings.
import * as THREE from 'three';
import { WU } from '../env/wet.js';
import { CARD, cardFoliageMaterial } from './trees.js';
import { bushMesh } from './planted-median.js';

// local frame: +x along the island (toward Rajapur bridge side), +z across it toward East Boring Canal Road
const AT = { x: -828, z: -2121, yaw: -.439 }, LEVEL = .21;   // paving above the terrain: 4 cm over the city footpath
const PLAZA = [-23, 30.5, -5.5, 5.5], HANUMAN = { x: -802.5, z: -2132, yaw: -.439 };
const cos = Math.cos(AT.yaw), sin = Math.sin(AT.yaw);
const toWorld = (a, c) => [AT.x + a * cos + c * sin, AT.z - a * sin + c * cos];
const inside = (x, z, [a0, a1, c0, c1]) => {
  const dx = x - AT.x, dz = z - AT.z, a = dx * cos - dz * sin, c = dx * sin + dz * cos;
  return a > a0 && a < a1 && c > c0 && c < c1;
};
const onChauraha = (x, z) => inside(x, z, PLAZA), onIsland = (x, z) => inside(x, z, [-31, 34, -7.2, 7.2]);

const STONE = 0xc9b48c, BRICK = 0xb98a52, CAP = 0x4a4a4c, YELLOW = 0xc79a1e, BLACK = 0x2b2a28, CREAM = 0xe9dcc0, SAFFRON = 0xd9731d, MAROON = 0x8d2f26, GOLD = 0xc9982f, WHITE = 0xe6e3da, PALM = 0xa4a6a2, POST = 0xbcbcb6;

// Everything of one material in one buffer. Brick faces carry their size in metres as uv; plain ones a uv below zero.
class Kit {
  constructor() { this.position = []; this.normal = []; this.uv = []; this.color = []; }
  add(geometry, color, matrix = null, brick = false) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry, c = new THREE.Color(color);
    if (matrix) g.applyMatrix4(matrix);
    const { position: p, normal: n } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      this.position.push(p.getX(i), p.getY(i), p.getZ(i)); this.normal.push(n.getX(i), n.getY(i), n.getZ(i)); this.color.push(c.r, c.g, c.b);
      if (brick && Math.abs(n.getY(i)) < .5) this.uv.push(Math.abs(n.getX(i)) > Math.abs(n.getZ(i)) ? p.getZ(i) + 100 : p.getX(i) + 100, p.getY(i) + 10);
      else this.uv.push(-9, -9);
    }
    g.dispose(); geometry.dispose();
  }
  box(w, h, d, x, y, z, color, { yaw = 0, brick = false } = {}) {
    this.add(new THREE.BoxGeometry(w, h, d), color, new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), brick);
  }
  cyl(r0, r1, h, x, y, z, color, sides = 16) { this.add(new THREE.CylinderGeometry(r0, r1, h, sides), color, new THREE.Matrix4().makeTranslation(x, y, z)); }
  mesh(material, name) {
    const g = new THREE.BufferGeometry();
    for (const [key, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) g.setAttribute(key, new THREE.Float32BufferAttribute(this[key], size));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

const NOISE = `float cqH(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
  float cqN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(cqH(i),cqH(i+vec2(1,0)),f.x),mix(cqH(i+vec2(0,1)),cqH(i+vec2(1,1)),f.x),f.y);}`;
// After dark: the palm lamp over the plaza and warm uplights along the temple, added to the lit surface itself.
const NIGHT = { value: 0 };
const GLOW = (at) => `#include <emissivemap_fragment>
        { vec3 q = ${at} - vec3(-13.9, 3.9, .5); float pool = 1. / (1. + dot(q, q) * .045);
          float wash = smoothstep(12.6, 13.4, ${at}.x) * exp(-max(0., ${at}.y - .5) * .16);
          totalEmissiveRadiance += uNight * diffuseColor.rgb * (vec3(1., .90, .72) * .62 * pool * pool + vec3(1., .72, .42) * .34 * wash); }`;
function masonry() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .86 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = NIGHT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vBrick; varying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBrick = uv; vAt = position;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vBrick; varying vec3 vAt; uniform float uNight;\n' + NOISE)
      .replace('#include <emissivemap_fragment>', GLOW('vAt'))
      .replace('#include <color_fragment>', `#include <color_fragment>
        { float worn = cqN(vAt.xz * 2.1 + vAt.y) * .5 + cqN(vAt.xz * 9. + vAt.y * 7.) * .5;
          diffuseColor.rgb *= .84 + .26 * worn;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.25, .2, .14), (1. - smoothstep(0., .4, vAt.y)) * .22 * step(-.5, vAt.y));
          if (vBrick.x > 0.) {
            vec2 b = vBrick / vec2(.235, .078); float row = floor(b.y); b.x += mod(row, 2.) * .5;
            vec2 f = fract(b), w = fwidth(b), joint = vec2(.05, .13);
            vec2 e = smoothstep(joint, joint + w + .02, f) * smoothstep(joint, joint + w + .02, 1. - f);
            float far = smoothstep(.35, .9, max(w.x, w.y));
            diffuseColor.rgb *= mix(.75 + .45 * cqH(floor(b) + 3.), .95, far);
            diffuseColor.rgb = mix(vec3(.16, .14, .12), diffuseColor.rgb, mix(e.x * e.y, .82, far)); } }`);
  };
  m.customProgramCacheKey = () => 'chauraha-masonry';
  return m;
}
// Irregular Rajasthan limestone slabs in dark joints.
function paving() {
  const m = new THREE.MeshStandardMaterial({ roughness: .8 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = NIGHT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSlab;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlab = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vSlab; uniform float uNight;\n' + NOISE)
      .replace('#include <emissivemap_fragment>', GLOW('vec3(vSlab.x, 0., vSlab.y)'))
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 p = vSlab * 2.9, id = floor(p); float d1 = 9., d2 = 9.; vec2 cell = id;
          for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
            vec2 c = id + vec2(i, j), s = c + .5 + .42 * (vec2(cqH(c), cqH(c + 17.)) * 2. - 1.) - p; float d = length(s);
            if (d < d1) { d2 = d1; d1 = d; cell = c; } else d2 = min(d2, d); }
          float w = length(fwidth(p)), joint = smoothstep(.04, .09 + w, d2 - d1), tone = cqH(cell + 5.);
          vec3 slab = mix(vec3(.27, .225, .16), vec3(.38, .335, .26), tone) * (.86 + .28 * cqN(vSlab * 13.));
          slab = mix(slab, vec3(.29, .19, .13), step(.86, cqH(cell + 31.)) * .6);
          float far = smoothstep(.3, .9, w);
          diffuseColor.rgb = mix(mix(vec3(.10, .085, .07), slab, joint), vec3(.28, .245, .185), far);
          diffuseColor.rgb *= .88 + .2 * cqN(vSlab * .6); }`);
  };
  m.customProgramCacheKey = () => 'chauraha-paving';
  return m;
}

// A bent bar of rectangular section with cut ends, in the xy plane: the coil is three of them.
function arcBar(radius, from, to, width, depth) {
  const n = Math.ceil(Math.abs(to - from) / .16), P = [], I = [];
  const quad = (a, b, c, d) => { const k = P.length / 3; P.push(...a, ...b, ...c, ...d); I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  const at = (i, r, z) => { const t = from + (to - from) * i / n; return [Math.cos(t) * r, Math.sin(t) * r, z]; };
  const a = radius - width / 2, b = radius + width / 2, z = depth / 2;
  for (let i = 0; i < n; i++) {
    const j = i + 1;
    quad(at(i, b, -z), at(j, b, -z), at(j, b, z), at(i, b, z));
    quad(at(i, a, z), at(j, a, z), at(j, a, -z), at(i, a, -z));
    quad(at(i, a, z), at(i, b, z), at(j, b, z), at(j, a, z));
    quad(at(i, b, -z), at(i, a, -z), at(j, a, -z), at(j, b, -z));
  }
  quad(at(0, a, -z), at(0, b, -z), at(0, b, z), at(0, a, z));
  quad(at(n, a, z), at(n, b, z), at(n, b, -z), at(n, a, -z));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I);
  g.computeVertexNormals();
  return g;
}

const BOARD = { slogan: [0, 0, 1024, 224], shiva: [0, 224, 640, 128], hanuman: [0, 352, 640, 128] };
function boards() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  const font = (px) => `800 ${px}px "Kohinoor Devanagari","Noto Sans Devanagari","Nirmala UI",sans-serif`;
  const line = (text, [x, y, w, h], back, ink, px, dy = 0) => { g.fillStyle = back; if (back) g.fillRect(x, y, w, h); g.fillStyle = ink; g.font = font(px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x + w / 2, y + h / 2 + dy, w * .94); };
  line('मेरा पटना, मेरी जवाबदेही', BOARD.slogan, '#1d4d35', '#fff', 92, -26);
  line('MERA PATNA, MERI JAWABDEHI', BOARD.slogan, '', '#ffd76a', 40, 68);
  line('ॐ नमः शिवाय', BOARD.shiva, '#7d1f1a', '#ffd45a', 74);
  line('श्री हनुमान मंदिर', BOARD.hanuman, '#c4480f', '#fff3c4', 72);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function boardFace(id, w, h, x, y, z, yaw) {
  const [u, v, du, dv] = BOARD[id], g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
  for (let i = 0; i < 4; i++) uv.setXY(i, (u + uv.getX(i) * du) / 1024, 1 - (v + (1 - uv.getY(i)) * dv) / 512);
  return g.applyMatrix4(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z));
}
function join(list) {
  const g = new THREE.BufferGeometry(), flat = list.map((x) => x.index ? x.toNonIndexed() : x);
  for (const [key, size] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(key, new THREE.Float32BufferAttribute(flat.flatMap((x) => Array.from(x.attributes[key].array)), size));
  g.computeBoundingSphere();
  return g;
}

// Curvilinear Nagara spire on a square plan: a stack of shrinking courses, amalaka, kalash and flag.
function spire(kit, x, y, z, half, height, wall, trim) {
  const n = 11;
  for (let i = 0; i < n; i++) {
    const t = i / n, r = half * (1 - .78 * t ** 1.7), h = height / n;
    kit.box(r * 2, h * .82, r * 2, x, y + h * (i + .41), z, i % 4 === 3 ? trim : wall);
    kit.box(r * 1.1, h * .82, r * 2 + .22, x, y + h * (i + .41), z, wall); kit.box(r * 2 + .22, h * .82, r * 1.1, x, y + h * (i + .41), z, wall);
    kit.box(r * 1.9, h * .2, r * 1.9, x, y + h * (i + .91), z, trim);
  }
  const top = y + height;
  kit.cyl(half * .4, half * .4, .26, x, top + .1, z, trim, 14); kit.cyl(.1, .2, .3, x, top + .36, z, GOLD, 10); kit.cyl(.17, .1, .2, x, top + .58, z, GOLD, 10); kit.cyl(.01, .07, .3, x, top + .8, z, GOLD, 8);
  kit.cyl(.025, .025, 1.7, x + .3, top + .75, z, 0x6b6b68, 6);
  const flag = new THREE.BufferGeometry(); flag.setAttribute('position', new THREE.Float32BufferAttribute([.32, 1.55, 0, 1.15, 1.32, .12, .32, 1.02, 0, .32, 1.02, 0, 1.15, 1.32, .12, .32, 1.55, 0], 3)); flag.computeVertexNormals();
  kit.add(flag, SAFFRON, new THREE.Matrix4().makeTranslation(x, top, z));
}

export function boringChauraha(scene, W, terrain, { low = false } = {}) {
  const base = terrain.at(AT.x, AT.z) + LEVEL, group = new THREE.Group();
  const kit = new Kit(), steel = new Kit(), lampKit = new Kit(), signs = [], plants = [];
  const solid = (a, c, hw, hl, h, yaw = 0) => { const [x, z] = toWorld(a, c); W.addOBB(x, z, hw, hl, AT.yaw + yaw, base - .2, h + .2); };

  // ---- paving with a stone edge
  const [a0, a1, c0, c1] = PLAZA, floor = new THREE.PlaneGeometry(a1 - a0, c1 - c0).rotateX(-Math.PI / 2).translate((a0 + a1) / 2, 0, (c0 + c1) / 2);
  const slab = new THREE.Mesh(floor, paving()); slab.receiveShadow = true; slab.name = 'Boring Road Chauraha paving'; group.add(slab);
  for (const c of [c0, c1]) kit.box(a1 - a0 + .24, .3, .12, (a0 + a1) / 2, -.14, c, STONE);
  for (const a of [a0, a1]) kit.box(.12, .3, c1 - c0, a, -.14, 0, STONE);

  // ---- planters: brick-faced troughs with a dark coping and a yellow and black foot on the traffic side
  const planter = (x0, x1, c, along = true) => {
    const L = x1 - x0, m = (x0 + x1) / 2, H = .62, D = 1.05, put = (w, h, d, a, y, b, color, brick) => along ? kit.box(w, h, d, a, y, b, color, { brick }) : kit.box(d, h, w, b, y, a, color, { brick });
    put(L, H, D, m, H / 2, c, BRICK, true);
    for (const s of [-1, 1]) { put(L + .08, .07, .16, m, H + .03, c + s * (D / 2 - .05), CAP); put(.16, .07, D, m + s * (L / 2 - .05), H + .03, c, CAP); }
    put(L - .24, .04, D - .24, m, H + .005, c, 0x4b3726);
    const out = c + Math.sign(c || -1) * (D / 2 + .012);
    for (let i = 0, n = Math.round(L / .5); i < n; i++) put(L / n, .13, .025, x0 + (i + .5) * L / n, .065, out, i % 2 ? YELLOW : BLACK);
    for (let t = .45, i = 0; t < L - .3; t += .62, i++) {
      const tall = along && i % 5 === 2, a = x0 + t, jitter = Math.sin(a * 7.3 + c) * .16, kind = tall ? CARD.ASHOKA : [CARD.OLEANDER, CARD.PALM, CARD.BOUGAINVILLEA, CARD.OLEANDER_FLOWER][(i + (c > 0 ? 1 : 0)) % 4];
      plants.push([...(along ? [a, H, c + jitter] : [c + jitter, H, a]), tall ? .85 : .8, tall ? 1.75 : along ? .66 + Math.abs(jitter) : .5, a * 3.1, kind]);
    }
    if (along) solid(m, c, L / 2, D / 2, H); else solid(c, m, D / 2, L / 2, H);
  };
  for (const c of [-4.75, 4.75]) { planter(-20.6, -9.2, c); planter(-5.6, 8.6, c); }
  planter(-3.3, 3.3, -21.6, false);

  // ---- the slogan board over the nose of the island, facing the crossing
  for (const c of [-2.3, 2.3]) kit.box(.12, 2.4, .12, -21.6, 1.5, c, CAP);
  kit.box(.1, 1.12, 5, -21.6, 2.15, 0, 0x2c2f31);
  signs.push(boardFace('slogan', 4.86, 1.02, -21.665, 2.15, 0, -Math.PI / 2), boardFace('slogan', 4.86, 1.02, -21.535, 2.15, 0, Math.PI / 2));

  // ---- solar palm: 15 ft, a bent box post, a drum with the lamp in it and eight panelled petals
  const palm = new THREE.Matrix4().makeRotationY(-.5).setPosition(-15, 0, 0), path = [[0, .3], [.05, 1.6], [.12, 2.8], [.24, 3.5], [.5, 4.05], [.9, 4.36]];
  for (let i = 1; i < path.length; i++) {
    const [x, y] = path[i - 1], [u, v] = path[i], l = Math.hypot(u - x, v - y), w = .46 - i * .035;
    kit.add(new THREE.BoxGeometry(w, l + .06, .34), POST, new THREE.Matrix4().makeRotationZ(-Math.atan2(u - x, v - y)).setPosition((x + u) / 2, (y + v) / 2, 0).premultiply(palm));
  }
  kit.cyl(1.45, 1.15, .55, -15, .275, 0, 0x3d4046, 24); kit.cyl(1.3, 1.3, .04, -15, .55, 0, 0x4b3726, 24);
  for (let k = 0; k < 9; k++) { const t = k / 9 * 6.283; plants.push([-15 + Math.cos(t) * .85, .55, Math.sin(t) * .85, .6, .5, t, k % 3 ? CARD.OLEANDER : CARD.OLEANDER_FLOWER]); }
  solid(-15, 0, 1.3, 1.3, .6); solid(-15, 0, .3, .3, 4.3);
  const head = new THREE.Matrix4().makeRotationZ(.98).setPosition(1.02, 4.3, 0).premultiply(palm), local = (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z).premultiply(head);
  kit.add(new THREE.CylinderGeometry(.44, .44, .3, 24), POST, local(0, 0, 0)); kit.add(new THREE.CylinderGeometry(.3, .34, .2, 24), PALM, local(0, -.24, 0));
  lampKit.add(new THREE.CylinderGeometry(.24, .24, .03, 20), 0xffffff, local(0, -.35, 0));
  for (let k = 0; k < 8; k++) {
    const shape = new THREE.Shape([[.36, -.11], [1.35, -.33], [1.86, 0], [1.35, .33], [.36, .11]].map(([x, y]) => new THREE.Vector2(x, y)));
    const petal = new THREE.ExtrudeGeometry(shape, { depth: .035, bevelEnabled: false }).rotateX(-Math.PI / 2);
    const turn = new THREE.Matrix4().makeRotationY(k * Math.PI / 4 + .39).multiply(new THREE.Matrix4().makeRotationZ(.1)).premultiply(head);
    kit.add(petal, PALM, turn.clone());
    // solar cells on the upper face, chevron ribs below
    kit.add(new THREE.ShapeGeometry(new THREE.Shape([[.5, -.1], [1.33, -.28], [1.72, 0], [1.33, .28], [.5, .1]].map(([x, y]) => new THREE.Vector2(x, y)))).rotateX(-Math.PI / 2).translate(0, .042, 0), 0x18233c, turn.clone());
    for (const x of [.75, 1, 1.25]) for (const s of [-1, 1]) kit.add(new THREE.BoxGeometry(.03, .012, .24), 0x7b7d7a, new THREE.Matrix4().makeRotationY(s * .7).setPosition(x, -.008, s * .1).premultiply(turn));
  }

  // ---- the cobra: a coil of box-section stainless steel rising from a round pool
  const pool = { a: 1.2, r: 2.7 };
  for (const [r, h, y, color] of [[pool.r, .46, .23, STONE], [pool.r + .08, .08, .5, CAP]]) {
    const ring = new THREE.LatheGeometry([[r - .32, y - h / 2], [r, y - h / 2], [r, y + h / 2], [r - .32, y + h / 2], [r - .32, y - h / 2]].map(([x, v]) => new THREE.Vector2(x, v)), 40);
    kit.add(ring, color, new THREE.Matrix4().makeTranslation(pool.a, 0, 0));
  }
  kit.cyl(1.05, 1.2, .62, pool.a, .31, 0, CAP, 24);
  const coil = new THREE.Matrix4().makeRotationY(-1.07).setPosition(pool.a, .6, 0);
  for (const [r, from, to, x, y, z, yaw] of [[.95, 200, 508, .3, 1.2, 0, 0], [.95, 158, 338, -.6, 2.72, .3, .3], [.98, -52, 168, .3, 3.12, -.18, -.28]])
    steel.add(arcBar(r, from * Math.PI / 180, to * Math.PI / 180, .5, .82), 0xffffff, new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z).premultiply(coil));
  solid(pool.a, 0, pool.r * .92, pool.r * .92, .55); solid(pool.a, 0, 1.1, .8, 4.6);
  const water = new THREE.Mesh(new THREE.CircleGeometry(pool.r - .3, 36).rotateX(-Math.PI / 2).translate(pool.a, .38, 0), new THREE.MeshStandardMaterial({ color: 0x2f5f63, roughness: .07, metalness: .1 }));
  water.name = 'Boring Road Chauraha pool'; group.add(water);
  const jets = [];
  for (let k = 0; k < 10; k++) {
    const t = k / 10 * 6.283, from = pool.r - .5, to = 1.25, arc = [];
    for (let i = 0; i <= 8; i++) { const q = i / 8, r = from + (to - from) * q; arc.push(new THREE.Vector3(pool.a + Math.cos(t) * r, .4 + 4.4 * q * (1 - q) + .22 * q, Math.sin(t) * r)); }
    jets.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arc), 12, .022, 5));
  }
  const spray = new THREE.MeshStandardMaterial({ color: 0xeaf4f6, transparent: true, opacity: .55, roughness: .25, depthWrite: false });
  spray.onBeforeCompile = (sh) => {
    sh.uniforms.uJet = WU.uWetT;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRun;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRun = uv.x;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRun; uniform float uJet;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= .55 + .45 * sin(vRun * 46. - uJet * 15.) * sin(vRun * 17. - uJet * 15.);');
  };
  spray.customProgramCacheKey = () => 'chauraha-jets';
  const jet = new THREE.Mesh(join(jets), spray); jet.name = 'Boring Road Chauraha jets'; group.add(jet);
  for (const c of [-2.9, 2.9]) for (const a of [-11.5, 6.3]) { kit.box(1.7, .1, .48, a, .45, c, STONE); for (const s of [-.6, .6]) kit.box(.2, .4, .4, a + s, .2, c, CAP); solid(a, c, .85, .24, .5); }

  // ---- Shiva temple: a hall on a plinth, open porch to East Boring Canal Road, the green wall on its rear
  const T = 21.4;
  kit.box(16, .55, 7.6, T, .275, .5, STONE); kit.box(4.4, .36, .5, T, .18, 4.55, STONE); kit.box(4, .18, .9, T, .09, 4.9, STONE);
  kit.box(14.4, 3.5, 4, T, 2.3, -1.15, CREAM); kit.box(14.9, .22, 7.1, T, 4.15, .45, MAROON); kit.box(14.6, .32, 6.8, T, 4.4, .45, CREAM);
  for (let k = 0; k < 6; k++) { const a = T - 6.9 + k * 2.76; kit.cyl(.19, .23, 3.05, a, 2.08, 3.45, SAFFRON, 12); kit.box(.6, .2, .6, a, .64, 3.45, CREAM); kit.box(.6, .22, .6, a, 3.72, 3.45, CREAM); }
  kit.box(14.3, .22, .3, T, 3.94, 3.45, CREAM);
  for (const [a, w, h, color] of [[T, 1.9, 2.5, 0x2a1712], [T - 4.4, 1.3, 1.5, 0x3a2a20], [T + 4.4, 1.3, 1.5, 0x3a2a20]]) { const y = w > 1.5 ? .55 + h / 2 : 2.2; kit.box(w + .36, h + .3, .1, a, y + .08, .89, GOLD); kit.box(w, h, .12, a, y, .91, color); }
  kit.cyl(.02, .02, .7, T, 3.45, 2.4, 0x6b6b68, 6); kit.cyl(.08, .19, .26, T, 3, 2.4, GOLD, 12);
  spire(kit, T, 4.55, -1.1, 1.75, 6, WHITE, SAFFRON);
  for (const s of [-1, 1]) spire(kit, T + s * 5.1, 4.55, -1.1, .9, 2.5, WHITE, SAFFRON);
  kit.box(5.2, 1.06, .12, T, 4.98, 3.8, MAROON); signs.push(boardFace('shiva', 5, .96, T, 4.98, 3.87, 0));
  solid(T, -1.15, 7.2, 2, 11); solid(T, .5, 8, 3.8, .55);
  const wall = { w: 13.6, h: 3.4, z: -3.2 };
  kit.box(wall.w + .3, wall.h + .3, .14, T, .65 + wall.h / 2, wall.z, 0x24291f);
  const leafP = [], leafN = [], leafU = [], leafC = [], leafF = [], leafI = [], tint = new THREE.Color();
  for (let i = 0; i * .34 < wall.w - .2; i++) for (let j = 0; j * .31 < wall.h - .1; j++) {
    const h = Math.abs(Math.sin(i * 12.99 + j * 78.23) * 43758.5) % 1, g = Math.abs(Math.sin(i * 39.3 + j * 11.1) * 24634.6) % 1;
    const x = T - wall.w / 2 + .25 + i * .34 + (h - .5) * .12, y = .78 + j * .31, size = .27 + .1 * g, roll = (h - .5) * 1.4, out = .1 + .13 * g, k = leafP.length / 3;
    // broad diagonal drifts of three plants, as living walls are planted
    const drift = Math.sin(i * .16 + j * .33) + .35 * Math.sin(i * .47 - j * .2), kind = drift > .5 ? CARD.PEEPAL : drift < -.75 ? CARD.OLEANDER_FLOWER : drift < -.1 ? CARD.OLEANDER : CARD.FILLER;
    tint.setRGB(.95, 1, .8).multiplyScalar(.72 + .4 * h);
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const u = s * Math.cos(roll) - t * Math.sin(roll), v = s * Math.sin(roll) + t * Math.cos(roll);
      leafP.push(x - u * size, y + v * size, wall.z - .08 - out - t * .06); leafN.push(-u * .3, .25 + v * .3, -1); leafU.push((s + 1) / 2, (t + 1) / 2); leafC.push(tint.r, tint.g, tint.b); leafF.push(kind);
    }
    leafI.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const leaves = new THREE.BufferGeometry();
  for (const [key, data, size] of [['position', leafP, 3], ['normal', leafN, 3], ['uv', leafU, 2], ['color', leafC, 3], ['cellFix', leafF, 1]]) leaves.setAttribute(key, new THREE.Float32BufferAttribute(data, size));
  leaves.setIndex(leafI); leaves.normalizeNormals(); leaves.computeBoundingSphere();
  const green = new THREE.Mesh(leaves, cardFoliageMaterial('green-wall', { wind: .06, alphaTest: .4, foot: .1, vertexColors: true })); green.receiveShadow = true; green.name = 'Boring Road Chauraha green wall'; group.add(green);

  // ---- the parts
  const opaque = kit.mesh(masonry(), 'Boring Road Chauraha'); group.add(opaque);
  const cobra = steel.mesh(new THREE.MeshStandardMaterial({ color: 0x9b9c9b, metalness: .88, roughness: .34, envMapIntensity: 1.15 }), 'Boring Road Chauraha cobra'); group.add(cobra);
  cobra.material.emissive = new THREE.Color(0x8a7a62); cobra.material.emissiveIntensity = 0;
  const lamp = lampKit.mesh(new THREE.MeshStandardMaterial({ color: 0xf4efe2, emissive: 0xfff0d0, emissiveIntensity: .05 }), 'Boring Road Chauraha lamp'); lamp.castShadow = false; group.add(lamp);
  const print = new THREE.MeshStandardMaterial({ map: boards(), roughness: .6 }), faces = new THREE.Mesh(join(signs), print);
  print.emissive = new THREE.Color(0xffffff); print.emissiveMap = print.map; print.emissiveIntensity = 0; faces.name = 'Boring Road Chauraha boards'; group.add(faces);
  const bushes = bushMesh(plants, 'Boring Road Chauraha plants'); bushes.castShadow = !low; group.add(bushes);
  W.nightSet.push((n) => { NIGHT.value = n; lamp.material.emissiveIntensity = .05 + 6 * n; print.emissiveIntensity = .55 * n; cobra.material.emissiveIntensity = .09 * n; });
  const lampAt = new THREE.Vector3(0, -.35, 0).applyMatrix4(head), [lx, lz] = toWorld(lampAt.x, lampAt.z);
  W.lampPos.push([lx, base + lampAt.y, lz, 1, base]);
  place(scene, group, AT.x, base, AT.z, AT.yaw, 520);

  // ---- Hanuman temple on the small island by the slip road
  const shrine = new Kit(), name = [], ground = terrain.at(HANUMAN.x, HANUMAN.z) + .15;
  shrine.box(3.6, .5, 3.6, 0, .25, 0, STONE); shrine.box(2, .25, .5, 0, .125, 2, STONE); shrine.box(2.8, 2.5, 2.5, 0, 1.75, -.35, SAFFRON);
  for (const s of [-1, 1]) { shrine.cyl(.1, .12, 2.5, s * 1.3, 1.75, 1.45, MAROON, 10); shrine.box(.14, 2.5, .14, s * .72, 1.75, .93, GOLD); }
  shrine.box(1.3, 2, .08, 0, 1.5, .92, 0x2a1712); shrine.box(3.5, .2, 3.6, 0, 3.1, .05, MAROON); shrine.box(2.7, .66, .1, 0, 3.55, 1.7, MAROON);
  spire(shrine, 0, 3.2, -.35, 1.1, 2.9, SAFFRON, GOLD); name.push(boardFace('hanuman', 2.6, .56, 0, 3.55, 1.76, 0));
  const small = new THREE.Group(); small.add(shrine.mesh(opaque.material, 'Hanuman temple'), Object.assign(new THREE.Mesh(name[0], print), { name: 'Hanuman temple board' }));
  W.addOBB(HANUMAN.x, HANUMAN.z, 1.8, 1.8, HANUMAN.yaw, ground - .2, 6.5);
  place(scene, small, HANUMAN.x, ground, HANUMAN.z, HANUMAN.yaw, 420);

  // Stalls, parked bikes and walkers keep off; feet and wheels stand on the paving.
  const divider = W.dividerAt;
  W.dividerAt = (x, z) => onIsland(x, z) || Math.hypot(x - HANUMAN.x, z - HANUMAN.z) < 3.4 || !!divider?.(x, z);
  W.chaurahaGround = (x, z) => onChauraha(x, z) ? base : null;
  return group;
}

// Drawn only within `range` of the camera.
function place(scene, group, x, y, z, yaw, range) {
  const lod = new THREE.LOD(); lod.name = 'Boring Road Chauraha';
  lod.addLevel(group, 0); lod.addLevel(new THREE.Group(), range, .05);
  lod.position.set(x, y, z); lod.rotation.y = yaw; scene.add(lod);
}
