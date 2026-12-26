// What years of living do to the near houses (houses.js), so that a street stops reading as one block repeated:
//  - streetFronts: a long footprint is a row of separate houses under one outline. Its street wall is parted into plots
//    of two or three bays, each with its own paint, windows, door, parapet and often an upper floor built out over the
//    pavement;
//  - flatBalconies: a balcony to every flat, and every family has closed, glazed or hung its own differently;
//  - wallCables, coil: the telephone and television cable that runs from house to house over the shop boards;
//  - livedSurface: black monsoon growth under the slab edges and on every ledge, and lamps of different colours behind
//    the windows after dark.
// All of it goes into the buffers and the materials of the house tile: no draw call of its own.
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { FH, PLINTH, paintForZone } from '../world/city-houses.js';
import { CELL } from '../world/city-atlas.js';

const C = (h) => new THREE.Color(h);
const WHITE = C(0xffffff), ALU = C(0x9a9d9c), CABLE = C(0x15161a), PIPES = [0xb9b6ac, 0x8f9088, 0x6b4a38, 0x4f5453].map(C);
const ACCENT = [0xa85a3c, 0x4f6580, 0xb98a3a, 0x7a3f38, 0x80837f, 0x64785c, 0x8a5a48, 0x3f6f74].map(C);
const WASHING = [0xb3204d, 0xe0dccf, 0x1f6f8b, 0xd08a2e, 0x6b3a80, 0x8fb0c4, 0x2f7d4f, 0xc9b8a0].map(C);
const TIN = [0x5b7f9c, 0x8a8c86, 0x4d7a5e].map(C);
const frac = (v) => v - Math.floor(v);
const hash = (a, b) => frac(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453);

export const accentOf = (seed) => ACCENT[Math.abs(seed | 0) % ACCENT.length];

// The plots of one wall, as runs of bays [k0, k1). `base` is what the house itself would show; the first plot keeps it.
// jut(k0, k1, out): whether an upper floor may stand `out` metres proud of the wall there.
export function streetFronts(base, { s, nb, apt, single, whole, street, cls, floors, x, z, jut }) {
  const least = apt ? 4 : 2;
  const fronts = [];
  const R = rng((Math.floor(x * 10) * 83492791) ^ (Math.floor(z * 10) * 29986577) ^ s.seed);
  for (let k = 0; k < nb;) {
    let n = single ? nb : least + (R() < .55 ? 1 : 0);
    if (nb - k - n < least) n = nb - k;
    const f = { ...base, k0: k, k1: k + n, out: 0, id: fronts.length, ph: base.ph };
    if (k > 0) {
      const r = R();
      f.brick = !apt && r < (base.brick ? .4 : .13); f.cement = !apt && !f.brick && r > .84;
      f.wall = C(paintForZone(s.zone, R)).multiplyScalar(.92 + R() * .12);
      f.dark = f.wall.clone().multiplyScalar(.8);
      f.winA = CELL.win[R() * CELL.win.length | 0]; f.winB = R() < .7 ? f.winA : CELL.win[R() * CELL.win.length | 0];
      f.door = k + (R() * n | 0); f.balc = street && !apt && !f.brick && floors > 1 && n > 1 && R() < .5; f.cage = R() < .45;
      f.ph = s.parapet ? s.parapet * (.8 + R() * .55) : 0;
      if (street) f.shops = base.shops ? R() < .92 : cls <= 2 && R() < .5;
    }
    if (street && !whole && !apt && floors > 1 && !f.balc && R() < .62) {
      const out = .55 + R() * .4;
      if (jut(f.k0, f.k1, out)) f.out = out;
    }
    fronts.push(f); k += n;
  }
  return fronts;
}

// A drain pipe down the joint between two plots, with its bend at the foot.
export function drainPipe(K, D, x, z, ux, uz, nx, nz, y0, y1, seed) {
  const c = PIPES[Math.floor(seed * 97) % PIPES.length], px = x + nx * .075 + ux * .1, pz = z + nz * .075 + uz * .1;
  K.obox(D, px, (y0 + y1) / 2, pz, ux, uz, .05, (y1 - y0) / 2, .05, c);
  for (let y = y0 + 1.1; y < y1 - .3; y += 2.05) K.obox(D, px, y, pz, ux, uz, .068, .05, .068, c);
}

// One balcony per flat. (x, z) is the middle of the bay on the wall, (ux, uz) runs along it, y is the floor.
export function flatBalcony(K, T, { x, z, ux, uz, nx, nz, half, y, wall, accent, low }) {
  const { D, G, W } = T, dep = .95, h = hash(x + y * 3.1, z), h2 = hash(z - y, x + 7), at = (u, v) => [x + ux * u + nx * v, z + uz * u + nz * v];
  const box = (u, v, cy, hu, hy, hv, c, bottom) => { const p = at(u, v); K.obox(D, p[0], cy, p[1], ux, uz, hu, hy, hv, c, bottom); };
  box(0, dep / 2, y - .07, half, .08, dep / 2, wall, true);
  box(0, dep - .05, y + .47, half, .46, .05, accent, true);
  if (low) return;
  for (const s of [-1, 1]) box(s * (half - .05), dep / 2, y + .47, .05, .46, dep / 2, accent);
  const y0 = y + .94, y1 = y + FH - .16, l = at(half, dep), r = at(-half, dep), li = at(half, 0), ri = at(-half, 0);
  const cage = (a, b, n) => { const w = Math.hypot(a[0] - b[0], a[1] - b[1]); K.quad(G, [[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], n, [0, 0, w, 0, w, y1 - y0, 0, y1 - y0], WHITE); };
  if (h < .26) { cage(l, r, [nx, 0, nz]); cage(li, l, [ux, 0, uz]); cage(r, ri, [-ux, 0, -uz]); }
  else if (h < .44) {   // glazed in with aluminium sliders to make a room of it
    K.face(W, l, r, y0, y1, CELL.apt[2], wall, .2, .82);
    for (const [a, b] of [[li, l], [r, ri]]) K.face(W, a, b, y0, y1, CELL.aptBlank, wall, 0, .6);
    box(0, dep, y0, half, .03, .03, ALU); box(0, dep, y1, half + .04, .05, .06, ALU, true);
  } else if (h < .8) {   // washing over the rail or on the line above it
    for (let k = 0; k < 4; k++) {
      const q = hash(x + k * 5.3, y + z); if (q < .3) continue;
      const u = (k - 1.5) * half * .46, drop = .3 + q * .45, line = h2 < .5;
      box(u, line ? dep * .55 : dep + .012, (line ? y + 2.3 : y + .97) - drop / 2, half * (.12 + q * .1), drop / 2, .012, WASHING[Math.floor(q * 61 + k * 3) % WASHING.length]);
    }
  } else if (h < .9) {   // a sheet of tin against the sun
    const a = at(half, dep - .1), b = at(-half, dep - .1), c = at(-half - .05, dep + .5), d = at(half + .05, dep + .5), t = TIN[Math.floor(h2 * 3)];
    K.quad(D, [[d[0], y1 - .3, d[1]], [c[0], y1 - .3, c[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], [nx * .45, .89, nz * .45], null, t);
    K.quad(D, [[a[0], y1 - .01, a[1]], [b[0], y1 - .01, b[1]], [c[0], y1 - .31, c[1]], [d[0], y1 - .31, d[1]]], [-nx * .45, -.89, -nz * .45], null, t);
  }
}

// A cable between two points: a ribbon `half` metres to each side, thinned to a wire by the shader (houses.js).
export function cable(K, E, at, spans, half, n, c = CABLE) {
  let a = at(0);
  for (let q = 1; q <= spans; q++) {
    const b = at(q / spans);
    K.quad(E, [[a[0], a[1] - half, a[2]], [b[0], b[1] - half, b[2]], [b[0], b[1] + half, b[2]], [a[0], a[1] + half, a[2]]], n, [0, 0, 0, 1, 1, 1, 1, 0], c);
    a = b;
  }
}

// Cables tacked along the front over the boards: they climb and sag from plot to plot, and a few ends hang loose.
export function wallCables(K, E, fronts, point, nx, nz, half, seed) {
  for (let c = 0; c < 3; c++) {
    if (hash(seed, c + 3) < .2) continue;
    for (const f of fronts) {
      const a = point(f.k0), b = point(f.k1), out = f.out + .07 + c * .02, h = (k) => PLINTH + FH + .1 + c * .13 + hash(seed + k, c) * .24;
      const y0 = h(f.k0), y1 = h(f.k1), sag = .08 + hash(seed + f.k0, c + 9) * .34;
      cable(K, E, (t) => [a[0] + (b[0] - a[0]) * t + nx * out, y0 + (y1 - y0) * t - sag * 4 * t * (1 - t), a[1] + (b[1] - a[1]) * t + nz * out], 3, half, [nx, 0, nz]);
    }
  }
}

// Spare cable wound up and hung on a pole. The wind of the ring is drawn as bands of the ribbon, inner edge to outer.
export function coil(K, E, x, y, z, ux, uz, r, n) {
  const w = .2;
  for (let c = 0; c < 2; c++) {
    const R0 = r + c * .035, cy = y - c * .06;
    for (let q = 0; q < 10; q++) {
      const a = q / 10 * Math.PI * 2, b = (q + 1) / 10 * Math.PI * 2, P = (t, k) => [x + ux * Math.cos(t) * k, cy + Math.sin(t) * k * 1.12, z + uz * Math.cos(t) * k];
      K.quad(E, [P(a, R0 - w), P(b, R0 - w), P(b, R0 + w), P(a, R0 + w)], n, [0, 0, 0, 1, 1, 1, 1, 0], CABLE);
    }
  }
}

// Weather and lamp light on top of the facade surface (src/render/house-pbr.js, city-houses.js patchWalls).
export function livedSurface(mat, { walls = false, low = false } = {}) {
  const before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    const swap = (from, to) => { if (!sh.fragmentShader.includes(from)) console.warn('[facade] no such line to change:', from); sh.fragmentShader = sh.fragmentShader.replace(from, to); };
    if (!low) swap('fCol *= mix(1., fAO, .7);', `
        // Black growth where the monsoon stands or runs: a ragged curtain from every slab edge, longer on the houses that
        // have not been painted for years, and a dark crust on top of each ledge, cap and balcony.
        if (fHz > .5) {
          float crust = .55 * fN2 + .45 * fN3;
          ${walls ? `// A terrace in the sun: bleached cement, black where the rain stands, pale rings where it dried.
          float slab = fNoise(vPW.xz * .23 + 3.) * .6 + fNoise(vPW.xz * .87 + 11.) * .4, mould = smoothstep(.44, .68, slab);
          float tide = smoothstep(.05, .0, abs(slab - .43)) * .16;
          float top = smoothstep(2.72, 3.1, fHy) * step(0., fNw.y);
          fCol = mix(fCol, mix(fCol, vec3(dot(fCol, vec3(.33))) * vec3(1.04, 1., .93), .6) * (mix(1.75, .60, mould) + tide) * (.86 + .28 * fNoise(vPW.xz * 6.1)), top);`
    : 'fCol *= mix(1., mix(.62, .30, crust), smoothstep(2.72, 3.1, fHy) * step(0., fNw.y));'}
        } else if (fHy > 2.9) {
          float age = .3 + .9 * fNoise(vPW.xz * .061 + 23.7);
          float comb = fNoise(vec2(fAx * 6.1, fHy * .5 + fNF.x * 3.)) * .6 + fN1 * .4;
          float reach = (.10 + 2.3 * fN2 * fN3) * age * (.35 + 1.3 * comb);
          float grown = smoothstep(reach, reach * .35, fBelow) * smoothstep(.02, .3, reach);
          fCol = mix(fCol, fCol * vec3(.27, .275, .25) + vec3(.004), grown * (.42 + .4 * age) * fG);
        }
        fCol *= mix(1., fAO, .7);`);
    if (!walls) return;
    // The scan is a dark northern brick. The kilns along the Ganga burn a pale orange one, dusty and uneven from load to
    // load, laid in wide grey mortar that nobody points.
    swap('fCol += a.rgb * mix(1.05, .82, fArea) * wB;', `
          vec3 kiln = a.rgb / uFMean[2]; kiln = mix(vec3(dot(kiln, vec3(.33))), kiln, .3);
          vec3 clay = mix(vec3(.315, .142, .092), vec3(.325, .190, .135), fNoise(fW * vec2(.33, .6) + fNF.xz * 13.) * .6 + fArea * .5);
          fCol += kiln * clay * mix(1.12, .9, fArea) * wB;`);
    // One colour of bulb in every window gives the street away at night: tubes, LED lamps, old bulbs and a television.
    swap('vec3 bulb = lk < .62 ? vec3(1., .47, .20) : vec3(1., .81, .64);', `
        vec3 bulb = lk < .62 ? vec3(1., .47, .20) : vec3(1., .81, .64);
        float inRoom = step(.02, roomM), lamp = fract(lk * 7.31);
        lit *= mix(1., step(.24, fract(lk * 13.7)), inRoom);
        emC.rgb = mix(emC.rgb, vec3(.62), inRoom);
        // What stands before a lit pane does not glow itself: bars, shutters and door leaves are dark against the room
        // and only pale curtain cloth lets the lamp through, in folds. (The shops of rows 1, 6 and 7 are lit from within.)
        vec2 bay = vMapUv * 8.; float row = floor(bay.y);
        float window = row == 1. ? step(3., bay.x) * step(bay.x, 4.) : step(row, 5.5);
        float cloth = smoothstep(.16, .34, dot(diffuseColor.rgb, vec3(.3, .59, .11))) * (.52 + .2 * sin(bay.x * 97.)) * mix(1.1, .6, fract(bay.y));
        cloth = mix(1., cloth, window);
        bulb = mix(bulb, lamp < .34 ? vec3(.80, .93, 1.) : lamp < .62 ? vec3(1., .90, .72) : lamp < .93 ? vec3(1., .56, .25) : vec3(.34, .5, 1.), inRoom);`);
    swap('mix(1., .4 + 1.4 * dot(roomCol, vec3(.33)), roomM)', 'mix(cloth, (.06 + 2. * dot(roomCol, vec3(.33))) * mix(1.25, .45, smoothstep(.3, .72, fract(vMapUv.y * 8.))), roomM)');
  };
  mat.customProgramCacheKey = () => key + '|lived2' + (walls ? 'w' : '') + (low ? 'l' : '');
  return mat;
}
