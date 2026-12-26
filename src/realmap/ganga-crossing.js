// The two roads that pass below the Ganga Path between its four ramps: at LCT Ghat and at the Gandhi Maidan ramps.
// road.js, links.js and the street tiles draw the roads themselves. This file joins them: flared corners at the ramps, the
// paved mouth on the river side with its way down to the sand, and below the decks the pitched slope in front of each
// abutment, the covered drain and its toe wall, lights, a height gauge and the signs.
//
// verified: the plan. A road of two lanes below two short spans, ramps to both sides at about 30 to 40 m, wide corners, a
//   sandy track on to the river, a small roundabout on the town side of the second one (aerials of 2025 and 2026).
// approx: everything with a height. No measured clearance was found; the decks of this map leave 7.3 m, so the gauge at
//   5.5 m warns and is not the limit of the bridge. The slope, drain, wall, lights and signs follow common practice.
import * as THREE from 'three';
import { paint } from '../core/geo.js';
import { CW_IN, CW_OUT, EMB } from './data.js';
import { frame, holdFrontage, LandmarkKit, placeParts, printSheet } from './kurji-kit.js';
import { quad } from './kurji-underpass.js';
import { asphaltLook } from './road-look.js';
import { pitchingMaterial } from '../render/ground-pbr.js';

// city, river: the nodes where the ramps meet the road. flare: the city node is a crossing with square corners.
// signs: [arrow, Hindi, English] as read when driving to the river.
const CROSSINGS = [
  { id: 'LCT Ghat', city: [1416.9, -2040.9], river: [1467.9, -1990.1], flare: true, signs: [['←', 'दीघा', 'DIGHA'], ['↑', 'गांधी मैदान', 'GANDHI MAIDAN'], ['↑', 'एल.सी.टी. घाट', 'LCT GHAT']] },
  { id: 'Gandhi Maidan', city: [428, -130.4], river: [496.1, -117.2], flare: false, signs: [['↑', 'पटना घाट', 'PATNA GHAT'], ['↑', 'गाय घाट', 'GAI GHAT']] },
];
const HALF = 4, R = 6.6;               // the road's half width; radius of a flared corner, as wide as the footpath
const KERBED = .75;                   // the tiles' kerb and the pale strip at its foot
const DRAIN = 10.7, TOE = 11.55, WALL = .95, BATTER = .5, REACH = 24;   // from the road's middle outwards; the slope's ends along the road
const SOFFIT = -2.7 + EMB, GAUGE = 5.5, GAUGE_AT = 21;
const mix = (a, b, t) => a + (b - a) * t;

// Frames of the crossings this map has. Call once the ramps are known; everything that plants or parks asks W.crossingAt.
export function gangaCrossings(W, index, linkIndex, terrain) {
  const list = [], q = {};
  for (const spec of CROSSINGS) {
    const [cx, cz] = spec.city, [rx, rz] = spec.river, L = Math.hypot(rx - cx, rz - cz), ox = (rx - cx) / L, oz = (rz - cz) / L, mid = [];
    for (let ci = 0; ci < 2; ci++) {
      let best = 1e9, at = null;
      for (let d = 0; d <= L; d += .5) { const r = index.query(cx + ox * d, cz + oz * d, 40, ci, q); if (r && r.c.b[r.i] === 1 && Math.abs(r.u) < best) { best = Math.abs(r.u); at = d; } }
      if (at !== null) mid.push(at);
    }
    const ramp = (x, z) => { const r = linkIndex.query(x, z, -EMB, {}); return r && r.d < 6 && r.y < -EMB + 1.5 ? r : null; }, a = ramp(cx, cz), b = ramp(rx, rz);
    if (mid.length < 2 || !b || spec.flare && !a) continue;   // another map, or the ramps are not there
    const d0 = (mid[0] + mid[1]) / 2, F = frame(cx + ox * d0, cz + oz * d0, ox, oz);
    const C = { ...spec, F, ox, oz, from: -d0, to: L - d0, decks: mid.map((d) => d - d0), hw: { city: a?.hw ?? 4, river: b.hw } };
    C.local = (x, z) => [(x - F.x) * oz - (z - F.z) * ox, (x - F.x) * ox + (z - F.z) * oz];
    // ground and ramp heights over the city level
    C.ground = (u, d) => terrain.at(...F.at(u, d)) + EMB;
    const s = {}; C.ramp = (u, d) => { const p = F.at(u, d), r = linkIndex.query(p[0], p[1], C.ground(u, d) - EMB, s); return r && r.d < r.hw + .5 ? r.y + EMB : null; };
    // the ramps' first metres, from the node outwards: [link, first end?, node's place along the road]
    C.feet = []; for (const [p, node] of [[spec.river, C.to], ...spec.flare ? [[spec.city, C.from]] : []]) for (const l of new Set((linkIndex.candidates(...p) || []).map((seg) => seg.l))) {
      if (l.foot) continue; for (const e of [0, l.p.length - 1]) if (Math.hypot(l.p[e][0] - p[0], l.p[e][1] - p[1]) < 2) C.feet.push([l, !e, node]);
    }
    // flared corners: [side, node, towards the street (-1 or +1), half width of the ramp]
    C.corners = [-1, 1].flatMap((side) => [[side, C.to, -1, C.hw.river], ...spec.flare ? [[side, C.from, 1, C.hw.city], [side, C.from, -1, C.hw.city]] : []]);
    list.push(C);
  }
  // Height of the asphalt in a corner: the ramp's at its edge, the ground's where the corner runs out into the street.
  for (const C of list) C.corner = ([side, node, e, hw], u, d) => {
    const g = C.ground(u, d), r = C.ramp(u, node + e * (hw - .15)), t = Math.min(1, Math.max(0, ((d - node) * e - hw) / R));
    return r === null ? g : mix(Math.max(r, g), g, t * t * (3 - 2 * t));
  };
  const find = (x, z, hit) => { for (const C of list) { if (Math.abs(x - C.F.x) > 64 || Math.abs(z - C.F.z) > 64) continue; const [u, d] = C.local(x, z), v = hit(C, u, d); if (v !== null && v !== false) return v; } return null; };
  W.crossingAt = (x, z, pad = 0) => find(x, z, (C, u, d) => Math.abs(u) < 21 + pad && d > C.from - (C.flare ? 11 : 0) - pad && d < C.to + 9 + pad || null) !== null;
  // what a car stands on in a flared corner; null elsewhere
  W.crossingGround = (x, z) => list.length ? find(x, z, (C, u, d) => { for (const c of C.corners) { const v = (d - c[1]) * c[2] - c[3], w = u * c[0] - HALF; if (v >= 0 && v <= R && w >= -KERBED && w <= R) return C.corner(c, u, d) - EMB; } return null; }) : null;
  // the street tiles leave the corners and the river mouth to this file
  const holes = list.flatMap((C) => [...C.corners.map(([s, n, e, hw]) => [[s * (HALF - KERBED), n + e * (hw - .8)], [s * (HALF + R + 3), n + e * (hw - .8)], [s * (HALF + R + 3), n + e * (hw + R)], [s * (HALF - KERBED), n + e * (hw + R)]]),
    [[-15, C.to - C.hw.river - .6], [15, C.to - C.hw.river - .6], [15, C.to + 9], [-15, C.to + 9]]].map((p) => p.map(([u, d]) => C.F.at(u, d))));
  const tiles = W.streetTiles, install = tiles?.install;
  if (install && holes.length) tiles.install = function (tile, data) {
    for (const part of data.parts) if (part.kind === 'street') {
      const near = holes.filter((h) => Math.hypot(h[0][0] - part.center[0], h[0][1] - part.center[2]) < part.radius + 16);
      if (near.length) part.arrays = cutHoles(part.arrays, near);
    }
    return install.call(this, tile, data);
  };
  return W.crossings = list;
}

// Triangles of a mesh without what lies inside the convex outlines (in x and z).
export function cutHoles(arrays, holes) {
  const { index, position } = arrays, names = Object.keys(arrays).filter((n) => n !== 'index'), size = Object.fromEntries(names.map((n) => [n, n === 'uv' ? 2 : 3]));
  const more = Object.fromEntries(names.map((n) => [n, []])), keep = [], boxes = holes.map((h) => [Math.min(...h.map((p) => p[0])), Math.max(...h.map((p) => p[0])), Math.min(...h.map((p) => p[1])), Math.max(...h.map((p) => p[1]))]);
  const turn = holes.map((h) => Math.sign(h.reduce((s, p, i) => { const n = h[(i + 1) % h.length]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)));
  const at = (i) => names.map((n) => Array.from(arrays[n].subarray(i * size[n], (i + 1) * size[n]))), P = names.indexOf('position');
  let count = position.length / 3, cut = false;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]], xs = [a, b, c].map((i) => position[i * 3]), zs = [a, b, c].map((i) => position[i * 3 + 2]);
    const hit = boxes.map((o, i) => Math.max(...xs) > o[0] && Math.min(...xs) < o[1] && Math.max(...zs) > o[2] && Math.min(...zs) < o[3] ? i : -1).filter((i) => i >= 0);
    if (!hit.length) { keep.push(a, b, c); continue; }
    let pieces = [[at(a), at(b), at(c)]], touched = false;
    for (const h of hit) {
      const next = [];
      for (let rest of pieces) {
        const whole = rest, out = [];
        for (let e = 0; e < holes[h].length && rest.length > 2; e++) {
          const [x0, z0] = holes[h][e], [x1, z1] = holes[h][(e + 1) % holes[h].length], side = (v) => ((x1 - x0) * (v[P][2] - z0) - (z1 - z0) * (v[P][0] - x0)) * turn[h];
          const inside = [], outside = [];
          rest.forEach((v, i) => { const w = rest[(i + 1) % rest.length], s = side(v), r = side(w); (s >= 0 ? inside : outside).push(v); if (s >= 0 !== r >= 0) { const k = s / (s - r), m = v.map((l, n) => l.map((q, j) => mix(q, w[n][j], k))); inside.push(m); outside.push(m); } });
          if (outside.length > 2) out.push(outside);
          rest = inside;
        }
        if (rest.length > 2) { next.push(...out); touched = true; } else next.push(whole);   // it only lay beside the hole
      }
      pieces = next;
    }
    if (!touched) { keep.push(a, b, c); continue; }
    cut = true;
    for (const p of pieces) { const first = count; for (const v of p) { names.forEach((n, i) => more[n].push(...v[i])); count++; } for (let i = 1; i + 1 < p.length; i++) keep.push(first, first + i, first + i + 1); }
  }
  if (!cut) return arrays;
  const out = { index: new Uint32Array(keep) };
  for (const n of names) { const A = arrays[n], B = new A.constructor(A.length + more[n].length); B.set(A); B.set(more[n], A.length); out[n] = B; }
  return out;
}

// silt, damp and the track to the river: soft patches laid over the asphalt
function stainSheet() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d'), d = g.createImageData(256, 128);
  let seed = 11; const N = Array.from({ length: 33 * 17 }, () => (seed = seed * 16807 % 2147483647) / 2147483647), noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, n = (a, b) => N[(b % 17) * 33 + a % 33]; return mix(mix(n(i, j), n(i + 1, j), u), mix(n(i, j + 1), n(i + 1, j + 1), u), v); };
  for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
    const track = x >= 128, u = (x % 128) / 128, v = y / 128, n = noise(x / 9, y / 9) * .6 + noise(x / 3.7, y / 3.7) * .4;
    // left half: a blot, solid in the middle; right half: a lane with two ruts, open at both ends
    const a = track ? Math.min(1, Math.sin(Math.PI * u) * 1.5) * (.3 + .5 * n) + .3 * (Math.exp(-(((u - .3) / .07) ** 2)) + Math.exp(-(((u - .7) / .07) ** 2))) : Math.max(0, Math.min(1, (1 - Math.hypot(u - .5, v - .5) * 2.1) * 2.4 + (n - .5) * 1.6)) * Math.min(1, 12 * Math.min(u, 1 - u, v, 1 - v));
    d.data.set([255, 255, 255, Math.min(1, a) * 255], (y * 256 + x) * 4);
  }
  g.putImageData(d, 0, 0);
  return new THREE.CanvasTexture(c);
}

export function buildCrossings(scene, W, terrain, material, { low = false, wet = null } = {}) {
  const list = W.crossings || []; if (!list.length) return { count: 0 };
  const asphalt = asphaltLook({ mode: 'deck', wet, low, base: { polygonOffsetFactor: -1, polygonOffsetUnits: -2 } }), stone = pitchingMaterial({ waterY: -EMB - 6 });
  const stains = new THREE.MeshStandardMaterial({ map: stainSheet(), vertexColors: true, transparent: true, depthWrite: false, roughness: .95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -4 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xe9ebe6, roughness: .5, emissive: 0xfff0d2, emissiveIntensity: 0 });
  const S = printSheet(1024, 640, (g, cell) => {
    const deva = '"RXDeva","Noto Sans Devanagari","Kohinoor Devanagari",Arial,sans-serif';
    list.forEach((C, i) => cell('way' + i, i * 512, 0, 512, 400, (w, h) => {
      g.fillStyle = '#0c5b3c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f3f4ee'; g.lineWidth = 7; g.strokeRect(13, 13, w - 26, h - 26); g.fillStyle = '#f3f4ee';
      C.signs.forEach(([arrow, hi, en], n) => { const y = h * (n + .5) / C.signs.length; g.font = '800 84px Arial,sans-serif'; g.fillText(arrow, 72, y); g.font = `700 46px ${deva}`; g.fillText(hi, 300, y - 24, 370); g.font = '700 32px Arial,sans-serif'; g.fillText(en, 300, y + 26, 370); });
      g.fillStyle = 'rgba(96,82,58,.12)'; for (let k = 0; k < 40; k++) g.fillRect(k * 97 % w, k * 61 % h, 3 + k % 5, 60);
    }));
    cell('gauge', 0, 400, 1024, 110, (w, h) => { for (let x = -h; x < w; x += 92) { g.fillStyle = '#d8b421'; g.fillRect(x, 0, 92, h); g.fillStyle = '#1e1e1c'; g.beginPath(); g.moveTo(x, h); g.lineTo(x + 46, h); g.lineTo(x + 46 + h * .5, 0); g.lineTo(x + h * .5, 0); g.fill(); }
      g.fillStyle = '#f4f3ec'; g.fillRect(w / 2 - 210, 8, 420, h - 16); g.fillStyle = '#b3221c'; g.font = `800 50px ${deva}`; g.fillText('ऊँचाई 5.5 m HEIGHT', w / 2, h / 2 + 4, 390); });
    cell('turn', 0, 510, 640, 130, (w, h) => { g.fillStyle = '#d8b421'; g.fillRect(0, 0, w, h); g.fillStyle = '#1e1e1c'; for (const s of [-1, 1]) for (let k = 0; k < 4; k++) { const x = w / 2 + s * (40 + k * 74); g.beginPath(); g.moveTo(x, 8); g.lineTo(x + s * 32, 8); g.lineTo(x + s * 68, h / 2); g.lineTo(x + s * 32, h - 8); g.lineTo(x, h - 8); g.lineTo(x + s * 36, h / 2); g.fill(); } });
  });
  const CONC = 0xa7a194, SLAB = 0x928d80, PAD = 0x7d776a, WHITE = 0xd9d6cc, BLACK = 0x2a2a28, YELLOW = 0xc49a2c, STEEL = 0x767d80, up = [0, 1, 0];
  list.forEach((C, no) => {
    const { F, ground } = C, k = new LandmarkKit(), roads = [], pitch = [], marks = [], lamps = [], plain = new THREE.Color(.62, 6, .125);
    const solid = (P, n, color) => k.solid.push(paint(quad(P, null, n), color));
    const road = (P) => { const g = quad(P, P.map(([u, , d]) => [0, F.at(u, d)[1]]), up), n = g.attributes.position.count; g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => plain.toArray()[i % 3]), 3)); roads.push(g); };
    // tone r g b and an opacity for each corner
    const mark = (P, half, tone, alpha) => { const u0 = half ? .505 : .005, u1 = half ? .995 : .495, uv = [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], g = quad(P, uv, up), p = g.attributes.position, c = new Float32Array(p.count * 4);
      for (let i = 0; i < p.count; i++) { let n = 0; for (let j = 1; j < 4; j++) if (Math.hypot(P[j][0] - p.getX(i), P[j][2] - p.getZ(i)) < Math.hypot(P[n][0] - p.getX(i), P[n][2] - p.getZ(i))) n = j; c.set([...tone, alpha[n]], i * 4); } g.setAttribute('color', new THREE.BufferAttribute(c, 4)); marks.push(g); };
    const wall = (u, d, hw, hl, h) => { const [x, z] = F.at(u, d); W.addOBB(x, z, hw, hl, F.yaw, ground(u, d) - EMB - .5, h + .5); };

    // ---- flared corners: asphalt inside the arc, kerb on it, a concrete pad behind
    for (const c of C.corners) {
      const [s, node, e, hw] = c, STEPS = 9, arc = (r, t) => { const a = t * Math.PI / 2; return [s * (HALF + R - Math.cos(a) * r), node + e * (hw + R - Math.sin(a) * r)]; };
      const lift = ([u, d], h) => [u, C.corner(c, u, d) + h, d], far = [s * (HALF + R), node + e * (hw + R)], heart = lift([s * (HALF - KERBED - .2), node + e * (hw - 1)], .05);
      for (let i = 0; i < STEPS; i++) {
        const t0 = i / STEPS, t1 = (i + 1) / STEPS, a = arc(R, t0), b = arc(R, t1), a1 = arc(R - .18, t0), b1 = arc(R - .18, t1), tone = i % 2 ? YELLOW : BLACK, back = [far[0] - a[0], 0, far[1] - a[1]];
        road([heart, lift(a, .05), lift(b, .05), heart]);
        solid([lift(a, .03), lift(b, .03), lift(b, .17), lift(a, .17)], back.map((v) => -v), tone); solid([lift(a, .17), lift(b, .17), lift(b1, .17), lift(a1, .17)], up, tone);
        solid([lift(a1, .165), lift(b1, .165), lift(far, .165), lift(far, .165)], up, PAD);
      }
      const end = [s * (HALF - KERBED - .2), node + e * (hw + R)], tip = [s * (HALF + R), node + e * (hw - .8)];
      road([heart, lift(end, .05), lift(arc(R, 0), .05), heart]); road([heart, lift(arc(R, 1), .05), lift(tip, .05), heart]);
      solid([lift(arc(R, 1), -.4), lift(far, -.4), lift(far, .165), lift(arc(R, 1), .165)], [s, 0, 0], SLAB);
    }
    // ---- the mouth on the river side: one sheet over the ramps' ends, its lines, the way down to the sand, guard stones
    const n = C.to, h = C.hw.river, top = (u, d) => Math.max(C.ramp(u, Math.min(n + h - .2, Math.max(n - h + .2, d))) ?? -9, ground(u, d)), flat = (u, d, r = .045) => [u, top(u, d) + r, d];
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const u0 = -5.4 + i * 1.8, d0 = n - h - .8 + j * (2 * h + .8) / 4, u1 = u0 + 1.8, d1 = d0 + (2 * h + .8) / 4; road([flat(u0, d0), flat(u1, d0), flat(u1, d1), flat(u0, d1)]); }
    for (let u = -5.4; u < 5.3; u += 1.8) solid([flat(u, n + h - .42, .07), flat(u + 1.8, n + h - .42, .07), flat(u + 1.8, n + h - .3, .07), flat(u, n + h - .3, .07)], up, WHITE);
    for (let u = .8; u < HALF - .8; u += 1.05) for (const d of [n - h - .95, n - h - 1.4]) solid([[u, ground(u, d) + .068, d], [u + .6, ground(u, d) + .068, d], [u + .6, ground(u, d + .25) + .068, d + .25], [u, ground(u, d + .25) + .068, d + .25]], up, WHITE);
    for (let u = -3.3; u < 3.2; u += 1.65) { const a = n + h - .02, b = n + h + 2.8; solid([flat(u, a, .04), flat(u + 1.65, a, .04), [u + 1.65, ground(u + 1.65, b) + .05, b], [u, ground(u, b) + .05, b]], up, u < -2 || u > 1 ? 0x8b8169 : 0x958b75); }
    for (let i = 0; i < 24; i++) { const d0 = n + h + 1.6 + i * 2, d1 = d0 + 2, bend = (d) => ((d - n - h) / 48) ** 2 * 7, wide = 2.5, a0 = Math.min(1, i / 2) * (1 - i / 24) * .75, a1 = Math.min(1, (i + 1) / 2) * (1 - (i + 1) / 24) * .75;
      const P = [[-wide + bend(d0), d0], [wide + bend(d0), d0], [wide + bend(d1), d1], [-wide + bend(d1), d1]].map(([u, d]) => [u, ground(u, d) + .06, d]); mark(P, 1, [.17, .12, .07], [a0, a0, a1, a1]); }
    // The ramps leave the crossing level with the ground, where the ribbon of links.js lies in the sand: a sheet over their
    // first 18 m, thinner and thinner until the ribbon stands clear, with the lines that belong there.
    for (const [l, first, node] of C.feet) {
      const end = l.p.length - 1, at = (s, w) => { let i = 0; const t = first ? s : l.s[end] - s; while (i < end - 1 && l.s[i + 1] < t) i++; const f = (t - l.s[i]) / (l.s[i + 1] - l.s[i]), [ax, az] = l.p[i], [bx, bz] = l.p[i + 1], m = Math.hypot(bx - ax, bz - az) * (first ? 1 : -1), x = mix(ax, bx, f) - (bz - az) / m * w, z = mix(az, bz, f) + (bx - ax) / m * w;
        const [u, d] = C.local(x, z); return [u, Math.max(l.y[i] + (l.y[i + 1] - l.y[i]) * f + EMB, ground(u, d)) + mix(.045, .012, Math.min(1, Math.max(0, (s - 9) / 9))), d]; };
      const up2 = (p, h) => [p[0], p[1] + h, p[2]], W4 = [-l.hw, -l.hw / 3, l.hw / 3, l.hw];
      for (let s = 3; s < 17.9; s += 1.5) for (let j = 0; j < 3; j++) road([at(s, W4[j]), at(s, W4[j + 1]), at(s + 1.5, W4[j + 1]), at(s + 1.5, W4[j])]);
      const line = (s0, s1, w) => { for (let s = s0; s < s1 - .01; s += 1.5) { const b = Math.min(s1, s + 1.5); solid([up2(at(s, w - .06), .022), up2(at(s, w + .06), .022), up2(at(b, w + .06), .022), up2(at(b, w - .06), .022)], up, WHITE); } };
      for (const w of [-1, 1]) { const outer = node === C.to && at(8, w * l.hw)[2] > at(8, 0)[2]; line(outer ? 5.4 : HALF + R + .3, 18, w * (l.hw - .36)); }
      line(9, 12, 0);
    }
    for (const s of [-1, 1]) {
      let last = null;
      for (let i = 0; i < 9; i++) { const u = s * (4.4 + i * 2.3), d = n + h + .85, y = ground(u, d), r = C.ramp(u, n + h - .2); if (r === null || r - y > .8) break;
        k.cyl(.17, .15, y - .3, y + .5, u, d, WHITE, 8).cyl(.15, .15, y + .5, y + .68, u, d, BLACK, 8); last = u; }
      if (last !== null) wall((s * 4.4 + last) / 2, n + h + .85, Math.abs(last - s * 4.4) / 2 + .2, .16, .7);
      if (s < 0) continue;
      // the board with the two arrows, seen from the road below the bridge
      const u = -6.6, d = n + h + 1.7, y = ground(u, d); for (const v of [-1, 1]) k.box(.08, 2, .08, u + v, y - .3, d, STEEL); k.box(2.64, .56, .05, u, y + 1.1, d, STEEL).face(S.regions.turn, 2.6, .52, u, y + 1.12, d - .035, { ry: Math.PI });
    }

    // ---- below the decks: covered drain, toe wall and the pitched slope up to the abutment
    const face = (s, d) => { let best = 20.5; const deck = C.decks[d > 0 ? C.decks.indexOf(Math.max(...C.decks)) : C.decks.indexOf(Math.min(...C.decks))]; for (let u = 12; u < 34; u += .5) { const [x, z] = F.at(s * u, deck), r = W.index.query(x, z, 30, d > 0 ? 0 : 1, {}); if (!r || r.c.b[r.i] !== 1) { best = u + .6; break; } } return best; };
    for (const s of [-1, 1]) {
      // Two planes that meet in a hip: up from the toe wall to the abutment, and down to the ground at either end. Each quad
      // keeps the normal of its plane, because the stones are laid out along it.
      const out = [face(s, -1), face(s, 1)], rows = [-.05, .05]; for (let d = 1.6; d < REACH + .1; d += 1.6) { rows.push(d); rows.unshift(-d); }
      const foot = WALL - .12, end = (d) => (REACH - Math.abs(d)) * BATTER, hip = (d, far) => Math.max(0, Math.min(far, (end(d) - foot) / BATTER));
      const p = (w, d) => [s * (TOE + w), ground(s * (TOE + w), d) + Math.min(foot + w * BATTER, end(d)), d], lay = (P, n) => { const g = quad(P, null, up), v = new THREE.Vector3(...n).normalize(), N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, v.x, v.y, v.z); pitch.push(g); };
      for (let i = 0; i + 1 < rows.length; i++) { const d0 = rows[i], d1 = rows[i + 1], far = out[d1 > 0 ? 1 : 0] - TOE, h0 = hip(d0, far), h1 = hip(d1, far);
        for (let j = 0; j < 4; j++) {
          if (h0 + h1 > .01) lay([p(h0 * j / 4, d0), p(h0 * (j + 1) / 4, d0), p(h1 * (j + 1) / 4, d1), p(h1 * j / 4, d1)], [-s * BATTER, 1, 0]);
          if (h0 < far || h1 < far) lay([p(mix(h0, far, j / 4), d0), p(mix(h0, far, (j + 1) / 4), d0), p(mix(h1, far, (j + 1) / 4), d1), p(mix(h1, far, j / 4), d1)], [0, 1, Math.sign(d1 + d0) * BATTER]);
        } }
      for (let d = -REACH; d < REACH - .1; d += 2) {
        const y = ground(s * TOE, d + 1), g = Math.round(d / 2);
        k.box(.24, WALL + .5, 1.98, s * (TOE - .1), y - .5, d + 1, g % 5 ? CONC : 0x9c9689).box(.3, .07, 2, s * (TOE - .1), y + WALL, d + 1, 0xb4afa2);
        if (g % 2) k.box(.02, .1, .1, s * (TOE - .225), y + .3, d + 1, BLACK).box(.012, .26, .12, s * (TOE - .225), y + .04, d + 1, 0x5e594e);   // weep hole and its run
        k.box(.86, .3, 1.98, s * (DRAIN + .28), y - .28, d + 1, BLACK);
        for (let v = 0; v < 3; v++) if ((g * 3 + v + no * 5 + (s > 0 ? 7 : 0)) % 17 !== 3) k.box(.8, .09, .62, s * (DRAIN + .28), y + .06 + (g * 7 + v * 5) % 4 * .008, d + .33 + v * .666, (g + v) % 4 ? SLAB : 0x857f72);
      }
      wall(s * (TOE + .1), 0, .3, REACH + .4, WALL + .4);
      // silt along the kerb, damp where the joints of the deck drip
      for (let d = C.from + (C.flare ? 11 : 8), i = 0; d < C.to - 18; d += 5, i++) if ((i * 7 + (s > 0 ? 3 : 0)) % 5) mark([[s * (3 - i % 3 * .25), d], [s * 4.3, d], [s * 4.3, d + 7], [s * (3 - i % 3 * .25), d + 7]].map(([u, v]) => [u, ground(u, v) + .062, v]), 0, [.2, .165, .115], [.55, .55, .55, .55]);
    }
    for (const [u, d, w, l, a] of [[-1.6, 0, 5, 3.4, .6], [2.2, .6, 3.4, 2.4, .5], [1.4, C.decks[0] - 5.5, 4, 2, .4], [-2, C.decks[1] + 5.5, 4, 2.2, .4]]) mark([[u - w / 2, d - l / 2], [u + w / 2, d - l / 2], [u + w / 2, d + l / 2], [u - w / 2, d + l / 2]].map(([p, q]) => [p, ground(p, q) + .064, q]), 0, [.05, .05, .055], [a, a, a, a]);

    // ---- lights on the undersides, a height gauge on either side, the direction board
    for (const d of C.decks) { const mid = d + Math.sign(d) * (CW_IN + CW_OUT) / 2; for (const u of [-8, 0, 8]) { k.box(1.5, .09, .2, u, SOFFIT - .1, mid, STEEL); lamps.push(new THREE.BoxGeometry(1.36, .05, .12).translate(u, SOFFIT - .13, mid)); const [x, z] = F.at(u, mid); W.lampPos.push([x, SOFFIT - EMB - .2, z, .4, ground(u, mid) - EMB]); } }
    for (const s of [-1, 1]) {
      const d = s * GAUGE_AT, y = ground(0, d), u = HALF + .75;
      for (const v of [-u, u]) { k.box(.5, .5, .5, v, y - .15, d, CONC).cyl(.09, .09, y, y + GAUGE + .75, v, d, YELLOW, 8); for (let i = 0; i < 4; i++) k.cyl(.095, .095, y + .5 + i * .8, y + .9 + i * .8, v, d, BLACK, 8); wall(v, d, .2, .2, 2.4); }
      k.box(u * 2 + .3, .62, .1, 0, y + GAUGE, d, STEEL); for (const f of [-1, 1]) k.face(S.regions.gauge, u * 2, .6, 0, y + GAUGE + .01, d + f * .056, { ry: f < 0 ? Math.PI : 0 });
    }
    { const u = HALF + 3.1, d = C.flare ? C.from - 17 : C.from + 9, y = ground(u, d) + .1; for (const v of [-1.2, 1.2]) { k.cyl(.07, .07, y - .4, y + 4.7, u + v, d + .1, STEEL, 8); wall(u + v, d, .12, .12, 2.4); } k.box(3.1, 2.42, .06, u, y + 2.3, d, STEEL).face(S.regions['way' + no], 3.04, 2.36, u, y + 2.33, d - .04, { ry: Math.PI }); }

    placeParts(scene, { name: 'Ganga Path crossing ' + C.id, F, y: -EMB, groups: [[k.solid, material], [roads, asphalt], [pitch, stone], [k.print, S.material], [lamps, lamp], [marks, stains]], range: low ? 700 : 1100 });
    // no plot walls, stalls or parked bikes between the ramps
    for (let u = -24; u <= 24; u += 1.4) for (let d = C.from + 3; d <= C.to + 6; d += 1.4) holdFrontage(W, ...F.at(u, d));
  });
  W.nightSet.push((v) => { lamp.emissiveIntensity = 2.4 * v; });
  return { count: list.length, at: list.map((C) => [C.id, +C.from.toFixed(1), +C.to.toFixed(1), C.decks.map((d) => +d.toFixed(1))]) };
}
