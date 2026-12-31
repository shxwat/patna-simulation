// [rx-ground] Near-camera ground detail for the real map:
//  - a 128 m "near field" around the camera (1 m cells, toroidally addressed half-float texture):
//    ground height, grass density, debris density and how urban the spot is, filled a few hundred
//    cells per frame from the game's own queries (groundAt, land class, footprints, road corridor)
//  - 3D dry grass: instanced blade clumps with wind, dense to ~25 m and thinning out by ~60 m,
//    only where the ground splat paints grass or weeds (yellow-green to straw, Bihar dry season)
//  - small detail: stones, broken brick pieces, dry leaves and litter near paths and house bases
// Everything is placed on the GPU from the near-field texture, one draw call each.
import * as THREE from 'three';
import { groundSet } from '../render/ground-pbr.js';
const toHalfFloat = THREE.DataUtils.toHalfFloat;

const N = 128, CELL = 1, WIN = N * CELL;
const rings = new Int8Array((N-1)*(N-1)*2);
let ringIndex=0;
for (let r = 0; r < N / 2; r++) for (let x = -r; x <= r; x++) {
  const step = Math.abs(x) === r ? 1 : 2 * r;
  for (let z = -r; z <= r; z += step) { rings[ringIndex++]=x; rings[ringIndex++]=z; }
}

export class NearField {
  constructor(sample) {
    this.sample = sample;
    this.data = new Uint16Array(N * N * 4);
    this.key = new Int32Array(N * N).fill(0x7fffffff);
    this.tex = new THREE.DataTexture(this.data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
    this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping;
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.cx = Infinity; this.cz = Infinity; this.cursor = 0;
  }
  invalidate(x0, z0, x1, z1) {
    // Resample just the cached cells affected by a road tile publishing or
    // unloading. Clear their density until the normal update fills them.
    const reach = N / 2 - 1;
    let dirty = false;
    for (let i = Math.max(this.cx - reach, Math.floor(x0 / CELL)); i <= Math.min(this.cx + reach, Math.ceil(x1 / CELL)); i++) {
      for (let j = Math.max(this.cz - reach, Math.floor(z0 / CELL)); j <= Math.min(this.cz + reach, Math.ceil(z1 / CELL)); j++) {
        const slot = (i & (N - 1)) * N + (j & (N - 1));
        if (this.key[slot] !== i * 65537 + j) continue;
        this.key[slot] = 0x7fffffff;
        this.data.fill(0, slot * 4 + 1, slot * 4 + 4);
        this.bounds?.touch(i & (N - 1), j & (N - 1));
        dirty = true;
      }
    }
    if (dirty) {
      this.cursor = 0;
      this.tex.needsUpdate = true;
    }
  }
  // texel (a, b) holds world cell (i, j) with i = a mod N (x), j = b mod N (z); texture u = z, v = x
  update(x, z, budget = 900) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    if (ci !== this.cx || cj !== this.cz) {
      // A completed square remains valid in the overlap after translation.
      // Invalidation or an incomplete fill always restarts from the centre.
      const shift=Math.max(Math.abs(ci-this.cx),Math.abs(cj-this.cz));
      const side=this.cursor===rings.length ? Math.max(0,N-1-2*shift) : 0;
      this.cx = ci; this.cz = cj; this.cursor = 2*side*side;
    }
    let n = 0;
    // Resume at the next ring cell while the camera stays in the same metre.
    while (this.cursor < rings.length && n < budget) {
      const dx = rings[this.cursor++], dz = rings[this.cursor++];
      const i = ci + dx, j = cj + dz;
      const a = i & (N - 1), b = j & (N - 1), slot = a * N + b, key = i * 65537 + j;
      if (this.key[slot] === key) continue;
      const sample = this.sample((i + 0.5) * CELL, (j + 0.5) * CELL);
      this.key[slot] = key;
      for (let c = 0; c < 4; c++) this.data[slot * 4 + c] = toHalfFloat(sample[c]);
      this.bounds?.touch(a, b);
      n++;
    }
    if (n) this.tex.needsUpdate = true;
    return n;
  }
}

// GLSL shared by the instanced detail: world-lattice placement around quantized uCenter and near-field lookups.
const PLACE = `
  uniform sampler2D uNear; uniform vec2 uCenter; uniform float uTime, uWin, uFar, uNearR;
  attribute vec2 aCell;
  varying float vTint; varying float vAO;
  float dHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  vec4 nearAt(vec2 xz) { return texture2D(uNear, vec2(xz.y, xz.x) / ${WIN.toFixed(1)}); }
  vec2 placeXZ(float spacing) {
    vec2 c = uCenter + aCell;
    vec2 j = vec2(dHash(c), dHash(c + 17.31)) - .5;
    return c + j * spacing;
  }`;

function makeMat(opts, { vertexBody, fragColor = '', key }) {
  const m = new THREE.MeshStandardMaterial(opts);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, m.userData.u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\n' + PLACE)
      .replace('#include <begin_vertex>', vertexBody)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
      .replace('#include <project_vertex>', `#include <project_vertex>
        if (_gSkip > .5) { gl_Position = vec4(2., 2., 2., 1.); }`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTint; varying float vAO;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + fragColor);
    // thin blades and flakes: light them like the ground they lie on (no dark back faces)
    if (!opts.flatShading) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  m.customProgramCacheKey = () => 'gdetail:' + key + ':q';
  return m;
}

// One clump of grass (each card = two quads, cut into thin stems by the fragment shader); colour gradient root ->
// tip in `color`, place across the card and its own number in `aCut`.
function grassClump(R, blades, wide) {
  const P = [], C = [], H = [], K = [], I = [];
  for (let b = 0; b < blades; b++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 0.26, x0 = Math.cos(a) * r, z0 = Math.sin(a) * r;
    const h = 0.12 + R() * R() * 0.4, w = (0.034 + R() * 0.03) * wide, yaw = R() * Math.PI * 2, bend = 0.05 + R() * 0.25 * h / 0.3;
    const dx = Math.cos(yaw), dz = Math.sin(yaw), lx = -dz, lz = dx;   // blade faces (dx, dz), leans along it
    const base = P.length / 3;
    const pt = (t, side) => {
      const lean = bend * t * t, ww = w * (0.7 + t * 0.7) * side;   // stems spread upwards
      P.push(x0 + lx * ww + dx * lean, h * t, z0 + lz * ww + dz * lean);
      H.push(t); K.push(side * .5 + .5, b);
    };
    pt(0, -1); pt(0, 1); pt(0.55, -1); pt(0.55, 1); pt(1, -1); pt(1, 1);
    const straw = R();   // per-blade colour: yellow-green, olive or straw
    // linear colours: dusty yellow-green, olive and bleached straw tips over dark roots
    const tip = straw < 0.4 ? [0.24, 0.23, 0.075] : straw < 0.7 ? [0.17, 0.19, 0.06] : [0.36, 0.3, 0.15];
    const root = [0.085, 0.08, 0.034];
    for (const t of [0, 0, 0.55, 0.55, 1, 1]) C.push(root[0] + (tip[0] - root[0]) * t, root[1] + (tip[1] - root[1]) * t, root[2] + (tip[2] - root[2]) * t);
    I.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4, base + 3, base + 5, base + 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aH', new THREE.Float32BufferAttribute(H, 1));
  g.setAttribute('aCut', new THREE.Float32BufferAttribute(K, 2));
  g.setIndex(I);
  return g;
}
// Where anything can stand: the most grass and debris in every square of BLOCK metres of the near field, and its lowest and
// highest ground. A shader that finds nothing to place has already worked out every point of the clump; so squares that
// are bare, out of sight or too far away are not sent at all. What is sent looks the same, the shader still decides.
const BLOCK = 4, SIDE = N / BLOCK, EDGE = 2;   // EDGE: a clump may stand this far outside the square its place belongs to
class Bounds {
  constructor(field) { this.field = field; this.most = new Float32Array(SIDE * SIDE * 4); this.dirty = new Uint8Array(SIDE * SIDE).fill(1); this.version = 0; }
  // texel (a, b) has changed
  touch(a, b) { for (const da of [-EDGE, EDGE]) for (const db of [-EDGE, EDGE]) this.dirty[(((a + da) & (N - 1)) >> 2) * SIDE + (((b + db) & (N - 1)) >> 2)] = 1; }
  refresh() {
    const { data } = this.field, read = THREE.DataUtils.fromHalfFloat; let any = false;
    for (let k = 0; k < this.dirty.length; k++) if (this.dirty[k]) {
      this.dirty[k] = 0; any = true;
      const a0 = Math.floor(k / SIDE) * BLOCK, b0 = k % SIDE * BLOCK; let grass = 0, debris = 0, low = Infinity, high = -Infinity;
      for (let a = a0 - EDGE; a < a0 + BLOCK + EDGE; a++) for (let b = b0 - EDGE; b < b0 + BLOCK + EDGE; b++) {
        const at = ((a & (N - 1)) * N + (b & (N - 1))) * 4, y = read(data[at]);
        grass = Math.max(grass, read(data[at + 1])); debris = Math.max(debris, read(data[at + 2])); low = Math.min(low, y); high = Math.max(high, y);
      }
      this.most.set([grass, debris, low, high], k * 4);
    }
    if (any) this.version++;
  }
}
const cone = new THREE.Frustum(), into = new THREE.Matrix4();
class Layer {
  constructor(geometry, spacing, win, uCenter, far, channel, least) {
    const n = Math.round(win / spacing), half = Math.floor(n / 2);
    Object.assign(this, { spacing, uCenter, far, channel, least, first: -half, last: n - half - 1, count: n * n, geometry });
    this.places = new THREE.InstancedBufferAttribute(new Float32Array(n * n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aCell', this.places); geometry.instanceCount = 0;
  }
  // the places round (cx, cz) that can carry something this camera sees
  fill(cx, cz, x, z, bounds) {
    const { spacing: sp, places: { array }, channel, least, first, last } = this, { most } = bounds, reach = this.far + 2; let n = 0;
    for (let bx = Math.floor((cx + (first + .5) * sp) / BLOCK); bx * BLOCK <= cx + (last + .5) * sp; bx++) for (let bz = Math.floor((cz + (first + .5) * sp) / BLOCK); bz * BLOCK <= cz + (last + .5) * sp; bz++) {
      const at = ((bx & (SIDE - 1)) * SIDE + (bz & (SIDE - 1))) * 4; if (most[at + channel] <= least) continue;
      const x0 = bx * BLOCK - EDGE, x1 = x0 + BLOCK + EDGE * 2, z0 = bz * BLOCK - EDGE, z1 = z0 + BLOCK + EDGE * 2;
      const dx = Math.max(x0 - x, x - x1, 0), dz = Math.max(z0 - z, z - z1, 0); if (dx * dx + dz * dz > reach * reach) continue;
      let seen = true;
      for (const { normal: p, constant } of cone.planes) if (p.x * (p.x > 0 ? x1 : x0) + p.y * (p.y > 0 ? most[at + 3] + 1.5 : most[at + 2] - .5) + p.z * (p.z > 0 ? z1 : z0) + constant < -2) { seen = false; break; }
      if (!seen) continue;
      const i0 = Math.max(first, Math.ceil((bx * BLOCK - cx) / sp - .5)), i1 = Math.min(last, Math.ceil(((bx + 1) * BLOCK - cx) / sp - .5) - 1);
      const j0 = Math.max(first, Math.ceil((bz * BLOCK - cz) / sp - .5)), j1 = Math.min(last, Math.ceil(((bz + 1) * BLOCK - cz) / sp - .5) - 1);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { array[n++] = (i + .5) * sp; array[n++] = (j + .5) * sp; }
    }
    this.geometry.instanceCount = n / 2;
    if (n) { this.places.clearUpdateRanges(); this.places.addUpdateRange(0, n); this.places.needsUpdate = true; }
    return n / 2;
  }
}

export function buildGroundDetail(scene, { sample, quality = {}, R }) {
  const low = !!quality.low;
  const field = new NearField(sample);
  // the ground splat reads the same near field (litter / brick dust round houses, see gNearAt)
  { const S = groundSet(); S.near.tex = field.tex; S.near.size.value = WIN; S.near.on.value = 1; }
  const U = { uNear: { value: field.tex }, uTime: { value: 0 } };
  const meshes = [], layers = [];
  const mk = (geo, spacing, win, mat, name, nearR, far, channel, least) => {
    const uCenter = new THREE.Vector2();
    mat.userData.u = { ...U, uCenter: { value: uCenter }, uWin: { value: win }, uFar: { value: far }, uNearR: { value: nearR } };
    const layer = new Layer(geo.clone(), spacing, win, uCenter, far, channel, least), m = layer.mesh = new THREE.Mesh(layer.geometry, mat);
    m.frustumCulled = false; m.receiveShadow = true; m.userData.noReflect = true; m.name = name;
    scene.add(m); meshes.push(m); layers.push(layer);
    return layer.count;
  };

  // ---------- grass: a dense inner patch and a sparse outer ring ----------
  const grassVS = (spacing, inner) => `
    vec2 c = placeXZ(${spacing.toFixed(2)});
    vec4 nf = nearAt(c);
    float d = distance(c, cameraPosition.xz);
    float r = dHash(c + 3.7);
    // density from the splat, thinned with distance; the outer ring leaves the inner patch to the dense mesh
    float dens = smoothstep(.3, .65, nf.g);   // the splat shows grass once it is a near-equal share
    float keep = dens * (1. - smoothstep(uFar * .55, uFar, d));
    ${inner ? '' : 'keep *= smoothstep(uNearR - 4., uNearR, d);'}
    float _gSkip = r < keep ? 0. : 1.;
    vec3 transformed = position;
    if (_gSkip < .5) {
      float s = (.75 + .6 * dHash(c + 9.1)) * (.55 + .45 * dens) * (1. - smoothstep(uFar * .8, uFar, d));
      if (s <= .002) { _gSkip = 1.; }
      else {
        float a = dHash(c + 1.3) * 6.2832, ca = cos(a), sa = sin(a);
        transformed = vec3(position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca) * s;
        transformed.y *= (.8 + .5 * dHash(c + 5.5)) * (.6 + .9 * dens);
        // wind: slow sway plus gusts travelling across the field
        float gust = sin(uTime * .9 + c.x * .05 + c.y * .03) * .5 + .5;
        float sway = sin(uTime * 2.1 + c.x * .7 + c.y * .4) * (.05 + .1 * gust) * aH * aH;
        transformed.xz += vec2(.8, .6) * sway * s;
        transformed += vec3(c.x, nf.r - .02, c.y);
        vTint = dHash(c + 11.) * .4 + gust * .1; vAO = aH; vCut = vec3(aCut, dHash(c + 13.));
      }
    }`;
  const grassFS = `
    { // six stems per card, each its own height and taper; a stem thinner than a pixel is drawn a pixel wide
      float along = vCut.x * 6., stem = min(floor(along), 5.), px = fwidth(along);
      float own = fract(sin(dot(vec3(stem, vCut.yz), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
      float tall = .5 + .5 * own, wide = .34 * (1. - vAO / tall);
      if (vAO > tall || abs(along - stem - .5 - (own - .5) * .4 * vAO) > max(wide, min(.5, px * .45))) discard;
      diffuseColor.rgb *= .82 + .36 * fract(own * 7.); }
    diffuseColor.rgb *= mix(vec3(1.06, 1.0, .86), vec3(.92, .95, .82), vTint) * (.55 + .45 * vAO);`;
  const grassMat = (spacing, inner) => {
    const m = makeMat({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.92 }, {
      key: 'grass-stems' + inner,
      vertexBody: grassVS(spacing, inner),
      fragColor: grassFS,
    });
    const prev = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => { prev(sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aH; attribute vec2 aCut; varying vec3 vCut;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCut;'); };
    return m;
  };
  const innerSp = low ? 0.65 : 0.5, innerWin = low ? 32 : 40, outerSp = 1.8;
  let grassN = mk(grassClump(R, low ? 6 : 7, 1), innerSp, innerWin, grassMat(innerSp, true), 'grass near', 0, innerWin / 2, 0, .3);
  if (!low) grassN += mk(grassClump(R, 6, 1.9), outerSp, WIN, grassMat(outerSp, false), 'grass far', innerWin / 2 - 2, 62, 0, .3);

  // ---------- debris: stones, brick bits, dry leaves, litter ----------
  const debrisVS = (spacing, thr, sink, kind) => `
    vec2 c = placeXZ(${spacing.toFixed(2)});
    vec4 nf = nearAt(c);
    float d = distance(c, cameraPosition.xz);
    float r = dHash(c + ${(kind * 7.7 + 2.1).toFixed(1)});
    float want = nf.b * ${thr.toFixed(2)} * ${kind === 0 ? '1.' : kind === 3 ? 'nf.a' : '(.35 + .65 * nf.a)'};
    float _gSkip = r < want ? 0. : 1.;
    vec3 transformed = position;
    if (_gSkip < .5) {
      float s = (1. - smoothstep(uFar * .7, uFar, d)) * (.6 + .8 * dHash(c + 4.4));
      if (s <= .002) { _gSkip = 1.; }
      else {
        float a = dHash(c + 1.9) * 6.2832, ca = cos(a), sa = sin(a);
        vec3 p = position * s;
        float tilt = (dHash(c + 6.6) - .5) * ${kind < 2 ? '.5' : '0.'};   // a tilted group of leaves would be half in the ground
        p.yz = vec2(p.y * cos(tilt) - p.z * sin(tilt), p.y * sin(tilt) + p.z * cos(tilt));
        transformed = vec3(p.x * ca - p.z * sa, p.y, p.x * sa + p.z * ca);
        transformed += vec3(c.x, nf.r - ${sink.toFixed(3)}, c.y);
        vTint = dHash(c + 8.8); vAO = 1.;
      }
    }`;
  const dMat = (spacing, thr, sink, kind, fs, opts = {}) => makeMat({ vertexColors: true, roughness: 0.9, ...opts }, { key: 'debris' + kind, vertexBody: debrisVS(spacing, thr, sink, kind), fragColor: fs });
  const dwin = low ? 32 : 44;
  // stones: jittered octahedra in grey / buff / brown
  const stoneGeo = (() => {
    const g = new THREE.IcosahedronGeometry(0.042, 0); const p = g.attributes.position;
    const sx = 0.8 + R() * 0.6, sy = 0.5 + R() * 0.25, sz = 0.8 + R() * 0.5;
    for (let i = 0; i < p.count; i++) {   // every corner worn by its own amount, the same for each face that meets there
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 911 + y * 577 + z * 1301) * 43758.5, wear = 0.78 + 0.34 * (n - Math.floor(n));
      p.setXYZ(i, x * sx * wear, y * sy * wear, z * sz * wear);
    }
    g.deleteAttribute('uv'); g.computeVertexNormals();
    const col = []; for (let i = 0; i < g.attributes.position.count; i++) col.push(0.27, 0.245, 0.21);
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const ig = new THREE.InstancedBufferGeometry(); ig.copy(g); return ig;
  })();
  const stoneFS = 'diffuseColor.rgb *= mix(vec3(.72, .7, .66), vec3(1.05, .92, .74), vTint);';
  // brick pieces (Bihar red-orange kiln bricks, broken)
  const brickGeo = (() => {
    const b = new THREE.BoxGeometry(0.2, 0.065, 0.1).toNonIndexed(); const p = b.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getX(i) > 0) p.setX(i, p.getX(i) * (p.getY(i) > 0 ? 0.35 : 0.75) * (p.getZ(i) > 0 ? 0.8 : 1));   // broken end
    b.computeVertexNormals();
    const col = []; for (let i = 0; i < p.count; i++) col.push(0.34, 0.13, 0.075);
    b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    b.deleteAttribute('uv');
    const ig = new THREE.InstancedBufferGeometry(); ig.copy(b); return ig;
  })();
  const brickFS = 'diffuseColor.rgb *= mix(vec3(.78, .74, .7), vec3(1.08, 1.0, .9), vTint);';
  // dry leaves: small curled quads, brown / ochre
  const leafGeo = (() => {
    const P = [], C = [], I = [];
    for (let k = 0; k < 3; k++) {
      const x = (R() - 0.5) * 0.5, z = (R() - 0.5) * 0.5, a = R() * 6.28, L = 0.032 + R() * 0.026, W = L * (0.34 + R() * 0.16), ca = Math.cos(a), sa = Math.sin(a), b = P.length / 3;
      // stalk end, two shoulders, the drawn-out tip; the edges curl up from the midrib
      for (const [u, v, y] of [[-L, 0, 0.007], [-L * 0.45, -W, 0.014], [L * 0.3, -W * 0.8, 0.012], [L, 0, 0.018], [L * 0.3, W * 0.8, 0.013], [-L * 0.45, W, 0.015], [0, 0, 0.005]]) P.push(x + u * ca - v * sa, y, z + u * sa + v * ca);
      const t = R(); const c = t < 0.4 ? [0.19, 0.115, 0.055] : t < 0.75 ? [0.24, 0.17, 0.07] : [0.13, 0.095, 0.06];
      for (let q = 0; q < 7; q++) C.push(...c.map((v) => v * (q === 6 ? 0.7 : 1)));
      for (let q = 0; q < 6; q++) I.push(b + 6, b + q, b + (q + 1) % 6);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    return g;
  })();
  const leafFS = 'diffuseColor.rgb *= .8 + .4 * vTint;';
  // litter: crumpled paper, polythene and snack wrappers (a few colours), flat on the ground
  const litterGeo = (() => {
    const P = [], C = [], I = [];
    const cols = [[0.3, 0.285, 0.25], [0.035, 0.07, 0.16], [0.24, 0.04, 0.045], [0.22, 0.22, 0.225], [0.27, 0.19, 0.035], [0.03, 0.03, 0.035], [0.16, 0.135, 0.1]];
    for (let k = 0; k < 2; k++) {
      const x = (R() - 0.5) * 0.6, z = (R() - 0.5) * 0.6, a = R() * 6.28, L = 0.035 + R() * 0.045, ca = Math.cos(a), sa = Math.sin(a), b = P.length / 3;
      // a creased sheet: eight points round an uneven edge, alternately lifted, folded about an off-centre peak
      const c = cols[(R() * cols.length) | 0];
      for (let q = 0; q < 8; q++) {
        const t = q / 8 * 6.283, r = L * (q & 1 ? 1.15 : 0.82) * (0.8 + R() * 0.4), shade = 0.72 + R() * 0.4;
        P.push(x + Math.cos(t + a) * r, 0.006 + (q & 1 ? 0.004 : 0.012 + R() * 0.012), z + Math.sin(t + a) * r * 0.8); C.push(...c.map((v) => v * shade));
      }
      P.push(x + ca * L * 0.2, 0.012 + L * 0.35, z + sa * L * 0.2); C.push(...c);
      for (let q = 0; q < 8; q++) I.push(b + 8, b + q, b + (q + 1) % 8);
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I);
    return g;
  })();
  let debrisN = 0;
  debrisN += mk(stoneGeo, 0.7, dwin, dMat(0.7, 0.55, 0.025, 0, stoneFS, { flatShading: true }), 'ground stones', 0, dwin / 2, 1, 0);
  debrisN += mk(brickGeo, 1.5, dwin, dMat(1.5, 0.7, 0.03, 1, brickFS, { flatShading: true }), 'brick bits', 0, dwin / 2, 1, 0);
  debrisN += mk(leafGeo, 0.9, dwin, dMat(0.9, 0.8, 0.0, 2, leafFS, { side: THREE.DoubleSide }), 'dry leaves', 0, dwin / 2, 1, 0);
  debrisN += mk(litterGeo, 2.2, dwin, dMat(2.2, 0.35, 0.0, 3, '', { side: THREE.DoubleSide, roughness: 0.6 }), 'litter', 0, dwin / 2, 1, 0);

  const camPos = new THREE.Vector3(), bounds = field.bounds = new Bounds(field);
  let first = true, last = [];
  return {
    field, meshes, stats: { grass: grassN, debris: debrisN },
    update(camera, t) {
      camera.getWorldPosition(camPos);
      field.update(camPos.x, camPos.z, first ? N * N : low ? 400 : 900); first = false;
      U.uTime.value = t;
      bounds.refresh();
      const e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements;
      const moved = Math.abs(e[12] - last[0]) + Math.abs(e[13] - last[1]) + Math.abs(e[14] - last[2]) > .5 || Math.abs(e[8] - last[3]) + Math.abs(e[9] - last[4]) + Math.abs(e[10] - last[5]) > .01 || p[0] !== last[6] || bounds.version !== last[7];
      if (moved) {
        last = [e[12], e[13], e[14], e[8], e[9], e[10], p[0], bounds.version];
        cone.setFromProjectionMatrix(into.multiplyMatrices(camera.projectionMatrix, into.copy(camera.matrixWorld).invert()), camera.coordinateSystem);
      }
      for (const layer of layers) {
        const sp = layer.spacing, cx = Math.round(camPos.x / sp) * sp, cz = Math.round(camPos.z / sp) * sp;
        if (!moved && cx === layer.uCenter.x && cz === layer.uCenter.y) continue;
        layer.uCenter.set(cx, cz);
        layer.mesh.visible = layer.fill(cx, cz, camPos.x, camPos.z, bounds) > 0;
      }
    },
  };
}
