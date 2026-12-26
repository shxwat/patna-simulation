// The real JP Ganga Path: both carriageways along their OSM polylines, median, parapets,
// embankment (west, at grade on the bund) or viaduct (east, bridge=yes), and median lamps.
import * as THREE from 'three';
import { Tiles } from './batch.js';
import { FLYOVER_AO } from './structure-ao.js';
import { EMB, CW_IN, CW_OUT, PARAPET, ROAD_TEXTURE } from './data.js';
import { promenadeAt, PY } from './promenade.js';
import { underpassCut, slopeAround } from './kurji-underpass.js';
import { rng } from '../core/geo.js';
import { hedgeGeometry, cardFoliageMaterial, cardDepthMaterial, soilBedMaterial } from './trees.js';   // median planting

const MEDIAN_MAX = 14;      // wider gaps get a kerb strip on each side and open ground between
const UP = [0, 1, 0];
const KERB = 0.3;           // top of the painted median kerb; the bed behind it lies at BED, where the queries stand a car
const BED = 0.22;

// Along this road the kerbs, the concrete blocks and the edge lines are black and white. The city's streets and
// flyovers keep black and yellow, so the change is made to these two materials only and not in road-look.js.
// Concrete uv.x: 2 and 3 a painted kerb, -6..-5.5 a painted block (0..1 m above the road), -3 galvanised rail, -2 the strip between
// the walls of the divider; uv.y = s.
export function gangaPathPaint(road, concrete = null) {
  const patch = (mat, key, edits) => {
    const prev = mat.onBeforeCompile, k0 = mat.customProgramCacheKey?.bind(mat);
    mat.onBeforeCompile = (sh, r) => {
      prev?.call(mat, sh, r);
      for (const [from, to] of edits) sh.fragmentShader = sh.fragmentShader.replace(from, to);
    };
    mat.customProgramCacheKey = () => (k0 ? k0() : '') + '|' + key;
  };
  for (const mat of road) patch(mat, 'gangaEdge2', [
    ['vec3 ypaint = vec3(.72, .48, .04);', 'vec3 ypaint = mix(vec3(.54, .54, .52), vec3(.78, .79, .77), wearF);'],
    // one line at the edge of the lanes; the shoulder runs unmarked to the kerb
    ['rxCov(A - 10.62 + en, .075, fa) * vColor.g', '0.'],
  ]);
  if (concrete) patch(concrete, 'gangaKerb3', [
    ['if (rxUV.x > 1.5 && rxUV.x < 3.5) {', 'bool block = rxUV.x < -4.5;\n      if (block || (rxUV.x > 1.5 && rxUV.x < 3.5)) {'],
    ['float stripePhase = rxUV.y - (rxUV.x > 2.5 ? rxPW.y * .6 : 0.);', 'float stripePhase = rxUV.y;'],
    ['float period = rxUV.x > 2.5 ? 1.6 : 2.;', 'float period = block ? 1.6 : 1.2;'],
    ['vec3 pc = vec3(.72, .48, .04);', 'vec3 pc = vec3(.66, .65, .61);'],
    ['float cWet = uWetW', `if (paintK > .5) {
        // paint two or three years old: chipped to the concrete here and there, dust thrown up by the wheels over the rest
        float chips = smoothstep(.66, .76, rxN(cu * 13.) * .55 + rxN(cu * 41.) * .25 + rxN(cu * 1.1 + 5.) * .2) * (1. - smoothstep(20., 60., rxDist));
        col = mix(col, baseGray * castTone, chips * .55);
        float splash = block ? 1. - smoothstep(.05, .5, (rxUV.x + 6.) * 2.) : .25;
        col = mix(col, vec3(.23, .195, .15), .10 + .34 * splash * (.5 + rxN(cu * 1.7)));
      }
      bool rail = rxUV.x < -2.5 && rxUV.x > -3.5;
      if (rail) col = vec3(.40, .415, .42) * mix(.8, 1.08, rxN(vec2(hz * 1.3, rxPW.y * 9.))) * mix(.85, 1., castTone);
      if (rxUV.x < -1.5 && rxUV.x > -2.5) {   // the strip between the walls: nobody sweeps it
        float dirt = .55 + .45 * smoothstep(.25, .7, rxN(cu * .7) * .6 + rxN(cu * 2.9) * .4);
        col = mix(col, vec3(.155, .135, .105) * mix(.8, 1.15, castTone), .82 * dirt);
      }
      float cWet = uWetW`],
    ['#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n if (rxUV.x < -2.5 && rxUV.x > -3.5) { metalnessFactor = .5; roughnessFactor = .5; }'],
  ]);
}

// Sample the same mapped road envelopes used for driving. A ramp can open the
// outside parapet or the median only where it meets that edge at the same level.
// `reach` is how far the ground beside the inner kerb goes: to the middle of the median, or only to the edge of a ramp that runs
// there. The bed used to be drawn on over the ramp's asphalt, as a strip of earth with the ramp's wall standing in it.
export function mainRoadOpenings(cws, links) {
  const connects = way => way.mainConnection || way.grade?.includes('main'), lane = way => !way.foot;
  const openings = new Map(cws.map(c => {
    const outer = new Uint8Array(c.n), inner = new Uint8Array(c.n), median = new Uint8Array(c.n);
    for (let i = 0; i < c.n - 1; i++) {
      const x = (c.x[i] + c.x[i + 1]) * 0.5, z = (c.z[i] + c.z[i + 1]) * 0.5;
      const nx = (c.nx[i] + c.nx[i + 1]) * 0.5, nz = (c.nz[i] + c.nz[i + 1]) * 0.5;
      const y = (c.elevation(i) + c.elevation(i + 1)) * 0.5;
      const reaches = (offset, clearance) =>
        links.levelAt(x + nx * offset, z + nz * offset, y, clearance, null, 0.55, connects);
      outer[i] = reaches(CW_OUT + 0.15, 0.55);
      inner[i] = reaches(CW_IN - 0.15, 0.45);
      // a ramp whose asphalt runs over this half of the median (the Digha loop connector) paves it too: the raised
      // kerb drawn through the ramp's ribbon stood 0.22 m above the car driving on it
      if (c.gap[i] <= MEDIAN_MAX && ((inner[i] && reaches(-c.gap[i], 0.45)) || reaches((CW_IN - c.gap[i]) / 2, -0.6))) median[i] = 1;
    }
    const reach = new Float32Array(c.n), { bare } = viaductDivider(c);
    for (let i = 0; i < c.n; i++) {
      const sep = c.gap[i] > MEDIAN_MAX, end = sep ? CW_IN - STRIP : -c.gap[i], mid = (CW_IN + end) / 2, y = c.elevation(i);
      const covers = (u, margin) => links.levelAt(c.x[i] + c.nx[i] * u, c.z[i] + c.nz[i] * u, y, margin, null, .5, lane);
      reach[i] = Math.min(end, CW_IN);
      if (bare[i] || !covers(mid, Math.max(0, CW_IN - end) / 2 + .4)) continue;
      for (let u = CW_IN; u > end; u -= .2) if (covers(u, 0)) { reach[i] = u; break; }
      if (!sep && reach[i] > end && CW_IN - reach[i] < NARROW) { median[i] = 1; if (i) median[i - 1] = 1; }
    }
    return [c, { outer, inner, median, reach, back: new Uint8Array(c.n) }];
  }));
  // Where only the other half of the median is paved, this half ends in a kerb of its own; a narrow one is paved as well.
  for (const c of cws) {
    const own = openings.get(c), o = cws.find((w) => w !== c), far = o && openings.get(o); if (!far) continue;
    let j = -1; const facing = (i) => { let best = Infinity, k = j; const a = j < 0 ? 0 : Math.max(0, j - 30), b = j < 0 ? o.n : Math.min(o.n, j + 31); for (let m = a; m < b; m++) { const d = (o.x[m] - c.x[i]) ** 2 + (o.z[m] - c.z[i]) ** 2; if (d < best) { best = d; k = m; } } return j = k; };
    const was = Uint8Array.from(own.median), other = far.was ?? far.median; own.was = was;
    for (let i = 0; i < c.n; i++) {
      const k = facing(i); if (was[i] || c.gap[i] > MEDIAN_MAX || viaductDivider(c).bare[i]) continue;
      if (own.reach[i] > -c.gap[i] + .05) own.back[i] = 1;
      else if (other[k] && o.gap[k] <= MEDIAN_MAX) { if (CW_IN + c.gap[i] < NARROW + .8) own.median[i] = 1; else own.back[i] = 1; }
    }
  }
  return openings;
}
const STRIP = 2.6;     // a ramp this close beside a road of its own level: concrete between the two, not a slope
const NARROW = 2.2;    // no planted bed is narrower
// The height of the planted bed over the road at offset u, 0 beside it.
export const bedRise = (c, open, i, u) => u < CW_IN && c.gap[i] <= MEDIAN_MAX && !open.median[i] && u >= open.reach[i] - (open.back[i] ? 0 : 1) ? BED : 0;

// The long viaduct has no planted median. Each deck ends at its own low concrete wall, with a bare strip between the two,
// and one wall down the middle where the decks nearly touch. The short bridges on the bund carry the planting across.
// bare: on the viaduct. face: the foot of the wall on the traffic side as an offset from the centreline, 0 where there
// is no wall because the two decks run into each other (the junctions towards the east end).
const LONG_BRIDGE = 100, SLIM = .3, dividers = new WeakMap();
export const DIVIDER_H = .85;
export function viaductDivider(c) {
  let d = dividers.get(c); if (d) return d;
  dividers.set(c, d = { bare: new Uint8Array(c.n), face: new Float32Array(c.n) });
  for (let a = 0; a < c.n; a++) {
    if (c.b[a] !== 1) continue;
    let z = a; while (z + 1 < c.n && c.b[z + 1] === 1) z++;
    if (c.s[z] - c.s[a] > LONG_BRIDGE) for (let i = a; i <= z; i++) {
      d.bare[i] = 1;
      if (c.gap[i] > -CW_IN - SLIM && c.gap[i] <= MEDIAN_MAX) d.face[i] = Math.max(CW_IN, SLIM - c.gap[i]);
    }
    a = z;
  }
  return d;
}

// One carriageway's half of the divider between two samples. The profile runs from the foot up and over to the strip in
// the middle, which lies low between two walls and at the top of the wall where there is no room for it.
function dividerHalf(T, c, i, j, face, ends) {
  const P = (k, off, y) => [c.x[k] + c.nx[k] * off, y + c.elevation(k), c.z[k] + c.nz[k] * off];
  const con = T.get((c.x[i] + c.x[j]) / 2, (c.z[i] + c.z[j]) / 2, 'conc'), out = [c.nx[i], 0, c.nz[i]], inn = [-out[0], 0, -out[2]];
  const wall = new THREE.Color(0xb9b4aa), floor = new THREE.Color(0x8d8a84), mid = [i, j].map((k) => -c.gap[k] - (c.dir > 0 ? .02 : 0));
  const f = [face[i], face[j]], solid = Math.max(f[0] - mid[0], f[1] - mid[1]) < .62, slope = solid ? .11 : .15;
  // [distance in from the face, height]
  const prof = [[0, 0], [0, .075], [slope, .30], [slope + .05, DIVIDER_H]], low = [0, 1].map((e) => ends.some(([k]) => k === e) ? LOW : 1);
  const at = (e, u, y) => P(e ? j : i, f[e] - (solid && u > slope + .06 ? u : u * low[e]), y * low[e]);   // a wall that begins or stops in the open slopes down there
  for (let k = 0; k + 1 < prof.length; k++) {
    const [u0, y0] = prof[k], [u1, y1] = prof[k + 1];
    con.quad(at(0, u0, y0), at(1, u0, y0), at(1, u1, y1), at(0, u1, y1), [out[0], (u1 - u0) * 1.5, out[2]], [[1, y0], [1, y0], [1, y1], [1, y1]], wall);
  }
  const top = slope + .05, back = top + .2;
  if (solid) con.quad(at(0, top, DIVIDER_H), at(1, top, DIVIDER_H), P(j, mid[1], DIVIDER_H * low[1]), P(i, mid[0], DIVIDER_H * low[0]), UP, null, wall);
  else {
    con.quad(at(0, top, DIVIDER_H), at(1, top, DIVIDER_H), at(1, back, DIVIDER_H), at(0, back, DIVIDER_H), UP, null, wall);
    con.quad(at(0, back, DIVIDER_H), at(1, back, DIVIDER_H), at(1, back, .04), at(0, back, .04), inn, null, floor);
    con.quad(at(0, back, .04), at(1, back, .04), P(j, mid[1], .04), P(i, mid[0], .04), UP, [[-2, 0], [-2, 0], [-2, 0], [-2, 0]], floor);
  }
  for (const [e, dir] of ends) {
    const k = e ? j : i, want = [c.tx[k] * dir, 0, c.tz[k] * dir], w = solid ? f[e] - mid[e] : back;
    con.quad(at(e, 0, 0), at(e, 0, .075), at(e, slope, .30), at(e, w, 0), want, null, wall);
    con.quad(at(e, slope, .30), at(e, top, DIVIDER_H), at(e, w, DIVIDER_H), at(e, w, 0), want, null, wall);
  }
}

export function buildRoad(cws, mats, tileSize = 500, opts = {}) {
  const withParapets = opts.parapets !== false;   // real-roads: parapets can be built later with openings (buildParapets)
  const T = new Tiles(tileSize);
  const lamps = [];
  const cDeck = new THREE.Color(0x9e9a92);
  const cKerb = new THREE.Color(0xb9b4aa), cGrass = new THREE.Color(0x9aa078);   // [rx-road] kerb paint is in the shader
  const P = (c, i, off, y) => [c.x[i] + c.nx[i] * off, y + c.elevation(i), c.z[i] + c.nz[i] * off];
  for (const c of cws) {
    const open = opts.openings.get(c), { bare, face } = viaductDivider(c);
    const walled = (i) => i >= 0 && i + 1 < c.n && face[i] && face[i + 1] && !open.median[i];
    const raised = (i) => i >= 0 && i + 1 < c.n && c.gap[i] > -CW_IN + 0.25 && c.gap[i] <= MEDIAN_MAX && !open.median[i];
    // Store the next junction's chainage once per segment. Both carriageways
    // are sampled in travel order. No extra decal surfaces above the asphalt.
    const approach = new Float32Array(c.n);
    let next = Infinity;
    for (let k = c.n - 2; k >= 0; k--) {
      if ((open.outer[k] && !open.outer[k-1]) || (open.inner[k] && !open.inner[k-1])) next = c.s[k];
      if (next - c.s[k] < 65) approach[k] = next;
    }
    for (let i = 0; i + 1 < c.n; i++) {
      const j = i + 1, mx = (c.x[i] + c.x[j]) / 2, mz = (c.z[i] + c.z[j]) / 2;
      const v0 = c.s[i] / 24, v1 = c.s[j] / 24;
      const bridge = c.b[i] === 1;
      const out = [c.nx[i], 0, c.nz[i]], inn = [-c.nx[i], 0, -c.nz[i]];
      // asphalt
      // (where the two carriageways run into each other each stops at the line half way between them)
      const in0 = Math.max(CW_IN, -c.gap[i]), in1 = Math.max(CW_IN, -c.gap[j]), u0 = (in0 - CW_IN) / ROAD_TEXTURE, u1 = (in1 - CW_IN) / ROAD_TEXTURE, edge = (CW_OUT - CW_IN) / ROAD_TEXTURE;
      T.get(mx, mz, 'road').quad(P(c, i, in0, 0.02), P(c, i, CW_OUT, 0.02), P(c, j, CW_OUT, 0.02), P(c, j, in1, 0.02), UP,
        [[u0, v0], [edge, v0], [edge, v1], [u1, v1]],
        {r: open.inner[i] || open.median[i] ? 0 : 1, g: open.outer[i] ? 0 : 1, b: approach[i]});
      // where a ramp or a side deck joins, asphalt runs on over the edge of the slab instead of a pale strip across the way
      if (open.outer[i]) T.get(mx, mz, 'junction').quad(P(c, i, CW_OUT, .02), P(c, i, PARAPET + .15, .01), P(c, j, PARAPET + .15, .01), P(c, j, CW_OUT, .02), UP);
      // outer parapet (New Jersey style block, 1.0 m); [real-river] opts.gap opens it at the at-grade ghats
      if (withParapets && !(opts.gap && opts.gap(c, i))) parapet(T, c, i, j, 1);
      // median side
      const g0 = Math.min(c.gap[i], MEDIAN_MAX), g1 = Math.min(c.gap[j], MEDIAN_MAX);
      if (walled(i)) dividerHalf(T, c, i, j, face, [[0, -1], [1, 1]].filter(([, dir]) => !walled(i + dir)));
      else if (bare[i] && (!open.median[i] || c.gap[i] <= -CW_IN + .25)) {
        // no wall: the asphalt of the two decks meets, or leaves this sliver at the end of a wall
        if (c.gap[i] > -CW_IN || c.gap[j] > -CW_IN) T.get(mx, mz, 'junction').quad(P(c, i, CW_IN, .02), P(c, i, Math.min(CW_IN, -g0), .02), P(c, j, Math.min(CW_IN, -g1), .02), P(c, j, CW_IN, .02), UP);
      } else if (c.gap[i] > -CW_IN + 0.25) {
        const med = T.get(mx, mz, 'median');
        if (c.gap[i] <= MEDIAN_MAX) {
          // raised median up to the halfway line (the other carriageway draws the other half)
          // [rx-road] earth behind a painted black-and-white kerb (face + 18 cm top), uv.x = 2 → blocks, uv.y = s
          const paved = open.median[i];
          const my = paved ? 0.012 : c.dir > 0 ? BED : BED - .003;   // [rx-road] the two halves meet at the middle: no z-fighting
          const surface = paved ? T.get(mx, mz, 'junction') : med;
          // An opening has no 18 cm kerb. Join the carriageway vertices directly.
          const start = paved ? CW_IN : CW_IN - .18, lip = paved ? .02 : my;
          const cut = !paved && open.back[i], r0 = cut ? open.reach[i] : -g0 - .2, r1 = cut && open.back[j] ? open.reach[j] : cut ? r0 : -g1 - .2;
          surface.quad(P(c, i, start, lip), P(c, i, r0, my), P(c, j, r1, my), P(c, j, start, lip), UP, null, paved ? null : cGrass);
          if (cut) {   // the kerb towards the ramp, and asphalt from there to the middle
            const K = T.get(mx, mz, 'conc'), buv = [[2, c.s[i]], [2, c.s[j]], [2, c.s[j]], [2, c.s[i]]];
            K.quad(P(c, i, r0, 0), P(c, j, r1, 0), P(c, j, r1, KERB), P(c, i, r0, KERB), inn, buv, cKerb);
            K.quad(P(c, i, r0, KERB), P(c, j, r1, KERB), P(c, j, r1 + .18, KERB), P(c, i, r0 + .18, KERB), UP, buv, cKerb);
            T.get(mx, mz, 'junction').quad(P(c, i, r0, .004), P(c, i, -g0 - .2, .004), P(c, j, -g1 - .2, .004), P(c, j, r1, .004), UP);
          }
          if (!paved) {
          const kuv = [[2, c.s[i]], [2, c.s[j]], [2, c.s[j]], [2, c.s[i]]], K = T.get(mx, mz, 'conc');
          K.quad(P(c, i, CW_IN, 0), P(c, j, CW_IN, 0), P(c, j, CW_IN, KERB), P(c, i, CW_IN, KERB), out, kuv, cKerb);
          K.quad(P(c, i, CW_IN, KERB), P(c, j, CW_IN, KERB), P(c, j, CW_IN - 0.18, KERB), P(c, i, CW_IN - 0.18, KERB), UP, kuv, cKerb);
          K.quad(P(c, i, CW_IN - 0.18, BED - .01), P(c, j, CW_IN - 0.18, BED - .01), P(c, j, CW_IN - 0.18, KERB), P(c, i, CW_IN - 0.18, KERB), inn, kuv, cKerb);
          // the nose of the median at a turning, up to the middle; the other carriageway closes its own half
          for (const [k, g, dir] of [[i, cut ? -r0 : g0, -1], [j, cut ? -r1 : g1, 1]]) if (!raised(i + dir)) {
            const nose = [[2, 0], [2, g + CW_IN], [2, g + CW_IN], [2, 0]];
            K.quad(P(c, k, CW_IN, 0), P(c, k, -g, 0), P(c, k, -g, KERB), P(c, k, CW_IN, KERB), [c.tx[k] * dir, 0, c.tz[k] * dir], nose, cKerb);
            // its top, and the side towards the middle: the other half can end a few metres earlier or later
            const b = k === i ? j : i, back = (u) => { const p = P(c, k, u, KERB), q = P(c, b, u, KERB), f = .3 / (Math.hypot(q[0] - p[0], q[2] - p[2]) || 1); return p.map((v, n) => v + (q[n] - v) * f); };
            K.quad(P(c, k, CW_IN, KERB), P(c, k, -g, KERB), back(-g), back(CW_IN), UP, nose, cKerb);
            if (!cut) K.quad(P(c, i, -g0, 0), P(c, j, -g1, 0), P(c, j, -g1, KERB), P(c, i, -g0, KERB), inn, kuv, cKerb);
          }
          }
        } else {
          // separated carriageways: inner parapet, then open air (viaduct) or an embankment slope
          const a = CW_IN;
          if (withParapets) parapet(T, c, i, j, -1);
          if (beside(open, i)) T.get(mx, mz, 'conc').quad(P(c, i, CW_IN, .02), P(c, i, open.reach[i] - .3, .004), P(c, j, open.reach[j] - .3, .004), P(c, j, CW_IN, .02), UP, [[-2, 0], [-2, 0], [-2, 0], [-2, 0]], cDeck);
          else if (!bridge) {
            const w = Math.min(EMB * 2, c.gap[i] - 0.5 + CW_IN);
            T.get(mx, mz, 'slope').quad(P(c, i, a - 0.5, -0.4), P(c, j, a - 0.5, -0.4), P(c, j, a - 0.5 - w, -EMB - 0.3 - c.elevation(j)), P(c, i, a - 0.5 - w, -EMB - 0.3 - c.elevation(i)), [inn[0], 1, inn[2]]);
          }
        }
      }
      if (bridge) {
        // deck soffit, then a trapezoidal box girder under each carriageway (real-roads)
        const lo = c.gap[i] > MEDIAN_MAX ? CW_IN - 0.5 : -g0, lo1 = c.gap[j] > MEDIAN_MAX ? CW_IN - 0.5 : -g1;
        const con = T.get(mx, mz, 'conc');
        con.quad(P(c, i, lo, -1.0), P(c, i, PARAPET + 0.15, -1.0), P(c, j, PARAPET + 0.15, -1.0), P(c, j, lo1, -1.0), [0, -1, 0], null, cDeck);
        const gc = (CW_IN + CW_OUT) / 2;
        for (const sg of [-1, 1]) con.quad(P(c, i, gc + sg * 4.6, -1.0), P(c, j, gc + sg * 4.6, -1.0), P(c, j, gc + sg * 2.7, GIRDER), P(c, i, gc + sg * 2.7, GIRDER), [c.nx[i] * sg, -0.7, c.nz[i] * sg], null, cDeck);
        con.quad(P(c, i, gc - 2.7, GIRDER), P(c, i, gc + 2.7, GIRDER), P(c, j, gc + 2.7, GIRDER), P(c, j, gc - 2.7, GIRDER), [0, -1, 0], null, cDeck);
      } else if (!(opts.noRiverSlope && c.dir === 1)) {   // [real-river] river side: stone pitching in riverside.js
        // embankment slope on the outside, 1:2 down to the ground, open where a lane passes below the road
        if (underpassCut(c, i)) slopeAround(c, i, 'city', (...p) => T.get(mx, mz, 'slope').quad(...p.map((v) => v.slice(0, 3)), [out[0], 1, out[2]]));
        else T.get(mx, mz, 'slope').quad(P(c, i, PARAPET + 0.15, -0.4), P(c, j, PARAPET + 0.15, -0.4), P(c, j, PARAPET + 0.15 + EMB * 2, -EMB - 0.3 - c.elevation(j)), P(c, i, PARAPET + 0.15 + EMB * 2, -EMB - 0.3 - c.elevation(i)), [out[0], 1, out[2]]);
      }
    }
  }
  // median lamps: on the eastbound side every 36 m, at the median middle (or the inner edge when separated)
  const cw = cws[0];
  for (let i = 3; i < cw.n; i += 9) {
    const divider = viaductDivider(cw); if (divider.bare[i] && !divider.face[i]) continue;   // the two decks are one here
    const sep = cw.gap[i] > MEDIAN_MAX;
    const off = sep ? CW_IN - 0.3 : -cw.gap[i];
    const x = cw.x[i] + cw.nx[i] * off, z = cw.z[i] + cw.nz[i] * off;
    lamps.push({ x, z, yaw: Math.atan2(cw.tx[i], cw.tz[i]), nx: cw.nx[i], nz: cw.nz[i], double: !sep, deckY: cw.elevation(i), y: cw.elevation(i) + (sep ? 0.95 : lampFoot(cw, i)), road: cw, sample: i });
    if (sep) { const o = cws[1], j = (o.n * i / cw.n) | 0; const k = Math.max(0, Math.min(o.n - 1, j)); lamps.push({ x: o.x[k] + o.nx[k] * (CW_IN - 0.3), z: o.z[k] + o.nz[k] * (CW_IN - 0.3), yaw: 0, nx: o.nx[k], nz: o.nz[k], double: false, deckY: o.elevation(k), y: o.elevation(k) + 0.95, road: o, sample: k }); }
  }
  return { tiles: T, lamps };
}
// On the viaduct a lamp stands on the strip between the walls, or on top where they are one.
function lampFoot(c, i) {
  const { bare, face } = viaductDivider(c);
  return !bare[i] ? BED : face[i] + c.gap[i] < .62 ? DIVIDER_H - .02 : .04;
}

const GIRDER = -2.6;   // box girder soffit under the viaduct deck
export function buildRoadPiers(cws, network, terrainAt, tileSize = 500) {
  const tiles = new Tiles(tileSize);
  tiles.columns = [];
  const concrete = new THREE.Color(0xb9b4aa), dark = new THREE.Color(0x8d8a84);
  for (const c of cws) for (let i = 4; i < c.n - 4; i += 8) {
    if (c.b[i] !== 1) continue;
    const nx = c.nx[i], nz = c.nz[i];
    const x = c.x[i] + nx * (CW_IN + CW_OUT) / 2, z = c.z[i] + nz * (CW_IN + CW_OUT) / 2;
    const base = terrainAt(x, z) - 0.4, top = GIRDER + c.elevation(i);
    const cap = [-2.9, 0, 2.9].map(u => ({ x: x + nx * u, z: z + nz * u, r: 1.38, bottom: top - 1.3, top: top + 0.2 }));
    if (base >= top - 1.3 || !network.support(x, z, 0.95, base, top - 1.3, null, cap)) continue;
    tiles.columns.push(pier(tiles.get(x, z, 'conc'), x, z, Math.atan2(nx, nz), base, top, concrete, dark));
  }
  return tiles;
}

export function pier(b, x, z, yaw, bot, top, c1, c2, size = {}) {
  // a rounded column (12 sides) under each carriageway with a hammerhead cap that tapers under the girder
  // local frame: a along the normal (across the road), w along the road
  const nx = Math.sin(yaw), nz = Math.cos(yaw), tx = nz, tz = -nx;
  const pt = (a, w, y) => [x + nx * a + tx * w, y, z + nz * a + tz * w];
  const capH = size.height ?? 1.3, r = size.r ?? 0.95, SIDES = 12;
  for (let k = 0; k < SIDES; k++) {
    const a0 = k / SIDES * Math.PI * 2, a1 = (k + 1) / SIDES * Math.PI * 2, am = (a0 + a1) / 2;
    const n = [nx * Math.cos(am) + tx * Math.sin(am), 0, nz * Math.cos(am) + tz * Math.sin(am)];
    const column = size.mural ?? b;
    // One complete panel spans each quarter of the column.
    const u = (k % 3) / 3, nextU = u + 1 / 3;
    const height = top - capH - bot;
    const uv = size.mural ? [[u, 0], [nextU, 0], [nextU, 1], [u, 1]] : [[-1, 0], [-1, 0], [-1, height], [-1, height]];
    column.quad(pt(Math.cos(a0) * r, Math.sin(a0) * r, bot), pt(Math.cos(a1) * r, Math.sin(a1) * r, bot), pt(Math.cos(a1) * r, Math.sin(a1) * r, top - capH), pt(Math.cos(a0) * r, Math.sin(a0) * r, top - capH), n, uv, c2);
  }
  // hammerhead: wide at the top (bearings for the girder), narrowing to the column
  const cw = size.cap ?? 3.8, cb = size.neck ?? 1.25, cd = size.depth ?? 0.95;
  for (const s of [-1, 1]) {
    b.quad(pt(-cb, s * cd, top - capH), pt(cb, s * cd, top - capH), pt(cw, s * cd, top), pt(-cw, s * cd, top), [tx * s, 0, tz * s], null, c1);
    b.quad(pt(s * cb, -cd, top - capH), pt(s * cb, cd, top - capH), pt(s * cw, cd, top), pt(s * cw, -cd, top), [nx * s, -0.6, nz * s], null, c1);
  }
  b.quad(pt(-cb, -cd, top - capH), pt(cb, -cd, top - capH), pt(cb, cd, top - capH), pt(-cb, cd, top - capH), [0, -1, 0], null, c1.clone().multiplyScalar(FLYOVER_AO));
  // bearing pads
  const pad = size.pads ?? 2.1;
  for (const a of [-pad, pad]) for (const s of [-1, 1]) b.quad(pt(a - 0.35, s * 0.35, top + 0.02), pt(a + 0.35, s * 0.35, top + 0.02), pt(a + 0.35, s * 0.35, top + 0.2), pt(a - 0.35, s * 0.35, top + 0.2), [tx * s, 0, tz * s], null, c2);
  // the solid column, as a box for the collision grid
  return { x, z, hw: r * .9, hl: r * .9, yaw, bottom: bot, top: top - capH };
}

// Parapets share the same per-edge opening data as the raised median and lamps.
// blocks(c, i): keep the concrete there although the road lies on the bund.
export function buildParapets(cws, openings, ghatGap, { tileSize = 500, blocks = () => false } = {}) {
  const tiles = new Tiles(tileSize), concrete = new THREE.Color(0x8d8a84);
  for (const c of cws) {
    const open = openings.get(c), stands = (i) => i >= 0 && i + 1 < c.n && !open.outer[i] && (!ghatGap(c, i) || promenadeAt(c, i)), inside = (i) => i >= 0 && i + 1 < c.n && c.gap[i] > MEDIAN_MAX && !open.inner[i] && !beside(open, i);
    // a wall that stops in the open slopes down over its last piece
    const ends = (on, i) => [on(i - 1) ? 1 : LOW, on(i + 1) ? 1 : LOW];
    // The town side of the bund has a steel rail; the bridges and 40 m before and after them have the concrete blocks.
    const steel = (i) => {
      if (c.dir === 1 || blocks(c, i)) return false;
      for (let k = Math.max(0, i - 10); k <= Math.min(c.n - 1, i + 10); k++) if (c.b[k] === 1) return false;
      return true;
    };
    for (let i = 0; i + 1 < c.n; i++) {
      const ghat = ghatGap(c, i);
      if (!open.outer[i] && (!ghat || promenadeAt(c, i))) (steel(i) ? guardRail : parapet)(tiles, c, i, i + 1, 1, ends(stands, i));
      else {
        // A gap in the rail is not a gap in the shoulder. The bank starts
        // below the deck lip even on non-bridge portions of Ganga Path.
        const edge = (j, y) => [c.x[j] + c.nx[j] * (PARAPET + 0.15),
          c.elevation(j) + y, c.z[j] + c.nz[j] * (PARAPET + 0.15)];
        const inner = j => [c.x[j]+c.nx[j]*CW_OUT,c.elevation(j)+.02,c.z[j]+c.nz[j]*CW_OUT];
        const slab = tiles.get(c.x[i], c.z[i], 'conc');
        if (!open.outer[i]) slab.quad(inner(i),inner(i+1),edge(i+1,.01),edge(i,.01),UP,null,concrete);
        slab.quad(edge(i, 0.01), edge(i + 1, 0.01),
          edge(i + 1, c.b[i] ? -1 : -.4), edge(i, c.b[i] ? -1 : -.4), [c.nx[i], 0, c.nz[i]], null, concrete);
      }
      if (c.gap[i] > MEDIAN_MAX) {
        if (inside(i)) parapet(tiles,c,i,i+1,-1,ends(inside, i));
        else if (beside(open, i)) continue;   // the ramp's own wall stands between the two
        else {
          const rim=(j,u,y)=>[c.x[j]+c.nx[j]*u,c.elevation(j)+y,c.z[j]+c.nz[j]*u];
          tiles.get(c.x[i],c.z[i],'conc').quad(rim(i,CW_IN,.02),rim(i+1,CW_IN,.02),
            rim(i+1,CW_IN-.5,.01),rim(i,CW_IN-.5,.01),UP,null,concrete);
          const bottom = c.b[i] ? -1 : -.4;
          tiles.get(c.x[i],c.z[i],'conc').quad(rim(i,CW_IN-.5,.01),rim(i+1,CW_IN-.5,.01),
            rim(i+1,CW_IN-.5,bottom),rim(i,CW_IN-.5,bottom),[-c.nx[i],0,-c.nz[i]],null,concrete);
        }
      }
    }
  }
  return tiles;
}
// W-beam rail on short steel posts, two to a segment, on the bare edge of the bund.
const BEAM = [[.06, .42], [0, .46], [0, .52], [.07, .57], [.07, .60], [0, .65], [0, .71], [.06, .75]];
function guardRail(T, c, i, j) {
  const P = (k, off, y) => [c.x[k] + c.nx[k] * off, y + c.elevation(k), c.z[k] + c.nz[k] * off];
  const con = T.get((c.x[i] + c.x[j]) / 2, (c.z[i] + c.z[j]) / 2, 'conc'), edge = PARAPET + 0.15, a = CW_OUT + .06;
  const out = [c.nx[i], 0, c.nz[i]], inn = [-out[0], 0, -out[2]], uv = [[-3, 0], [-3, 0], [-3, 0], [-3, 0]];
  const ground = new THREE.Color(0x8d8a84), white = new THREE.Color(1, 1, 1);
  con.quad(P(i, CW_OUT, .02), P(j, CW_OUT, .02), P(j, edge, .01), P(i, edge, .01), UP, null, ground);
  con.quad(P(i, edge, .01), P(j, edge, .01), P(j, edge, -.4), P(i, edge, -.4), out, null, ground);
  for (let k = 0; k + 1 < BEAM.length; k++) {
    const [u0, y0] = BEAM[k], [u1, y1] = BEAM[k + 1];
    con.quad(P(i, a + u0, y0), P(j, a + u0, y0), P(j, a + u1, y1), P(i, a + u1, y1), [inn[0], (u1 - u0) * 8, inn[2]], uv, white);
  }
  con.quad(P(i, a + .075, .42), P(j, a + .075, .42), P(j, a + .075, .75), P(i, a + .075, .75), out, uv, white);
  const tx = c.tx[i], tz = c.tz[i];
  for (const t of [.25, .75]) {
    const at = (u, w, y) => { const p = P(i, a + u, y), q = P(j, a + u, y); return [p[0] + (q[0] - p[0]) * t + tx * w, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t + tz * w]; };
    for (const w of [-.05, .05]) con.quad(at(.08, w, -.02), at(.22, w, -.02), at(.22, w, .72), at(.08, w, .72), [tx * w, 0, tz * w], uv, white);
    for (const u of [.08, .22]) con.quad(at(u, -.05, -.02), at(u, .05, -.02), at(u, .05, .72), at(u, -.05, .72), u > .1 ? out : inn, uv, white);
    con.quad(at(.08, -.05, .72), at(.08, .05, .72), at(.22, .05, .72), at(.22, -.05, .72), UP, uv, white);
  }
}
const LOW = .3;   // of its height, where a wall runs out
const beside = (open, i) => open.reach[i] > CW_IN - STRIP + .05 && open.reach[Math.min(open.reach.length - 1, i + 1)] > CW_IN - STRIP + .05 && !open.inner[i];
function parapet(T, c, i, j, side, [e0, e1] = [1, 1]) {
  const P = (k, off, y) => [c.x[k] + c.nx[k] * off, y + c.elevation(k), c.z[k] + c.nz[k] * off];
  const mx = (c.x[i] + c.x[j]) / 2, mz = (c.z[i] + c.z[j]) / 2, con = T.get(mx, mz, 'conc'), bridge = c.b[i] === 1, h = 1.0;
  const out = [c.nx[i] * side, 0, c.nz[i] * side], inn = [-out[0], 0, -out[2]];
  const cConc = new THREE.Color(0xb9b4aa), cDark = new THREE.Color(0x8d8a84), bot = bridge ? -1.0 : -0.4;
  const a = side > 0 ? CW_OUT : CW_IN, b = side > 0 ? PARAPET + 0.15 : CW_IN - 0.5, s = side;
  if (side > 0 && promenadeAt(c, i)) {   // real-life: low kerb up to the promenade paving (src/realmap/promenade.js)
    // [rx-road] black-and-white painted kerb face (uv.x = 3, uv.y = s)
    con.quad(P(i, a, 0), P(j, a, 0), P(j, a, PY), P(i, a, PY), inn, [[3, c.s[i]], [3, c.s[j]], [3, c.s[j]], [3, c.s[i]]], cConc);
    con.quad(P(i, a, PY), P(j, a, PY), P(j, b, PY), P(i, b, PY), UP, null, cDark);
    return;
  }
  // [rx-road] New Jersey profile on the traffic side: 7.5 cm upstand, 55° lower slope to 33 cm, steep face to the top.
  // uv = (-6 + half the height above the road, s): painted in blocks, the shader dirties the foot.
  const prof = [[0, 0], [0, 0.075], [0.17, 0.33], [0.23, h]];
  for (let k = 0; k + 1 < prof.length; k++) {
    const [u0, v0] = prof[k], [u1, v1] = prof[k + 1];
    con.quad(P(i, a + u0 * s * e0, v0 * e0), P(j, a + u0 * s * e1, v0 * e1), P(j, a + u1 * s * e1, v1 * e1), P(i, a + u1 * s * e0, v1 * e0), [inn[0], (u1 - u0) * 1.5, inn[2]], [[-6 + v0 / 2, c.s[i]], [-6 + v0 / 2, c.s[j]], [-6 + v1 / 2, c.s[j]], [-6 + v1 / 2, c.s[i]]], cConc);
  }
  for (const [k, e, dir] of [[i, e0, -1], [j, e1, 1]]) if (e < 1) con.quad(P(k, a, 0), P(k, a + .23 * s * e, h * e), P(k, b, h * e), P(k, b, 0), [c.tx[k] * dir, 0, c.tz[k] * dir], null, cConc);
  con.quad(P(i, a + 0.23 * s * e0, h * e0), P(j, a + 0.23 * s * e1, h * e1), P(j, b, h * e1), P(i, b, h * e0), UP, [[-5.5, c.s[i]], [-5.5, c.s[j]], [-5.5, c.s[j]], [-5.5, c.s[i]]], cConc);
  con.quad(P(i, b, h * e0), P(j, b, h * e1), P(j, b, bot), P(i, b, bot), out, null, cDark);
}

// Instanced median lamp posts. Returns { meshes, lampPos }.
export function buildLamps(lamps, headMat) {
  const pole = new THREE.CylinderGeometry(0.09, 0.14, 10, 6); pole.translate(0, 5, 0);
  const arm = new THREE.BoxGeometry(0.08, 0.08, 2.4); arm.translate(0, 10, 1.1);
  const arm2 = arm.clone(); arm2.rotateY(Math.PI);
  const head = new THREE.BoxGeometry(0.34, 0.12, 0.7); head.translate(0, 9.94, 2.2);
  const head2 = head.clone(); head2.rotateY(Math.PI);
  const metal = new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.55, metalness: 0.6 });
  const n = lamps.length;
  const mPole = new THREE.InstancedMesh(mergeAll([pole, arm, arm2]), metal, n);
  const mHead = new THREE.InstancedMesh(mergeAll([head, head2]), headMat, n);
  const o = new THREE.Object3D(), lampPos = [];
  lamps.forEach((l, i) => {
    // arms point across the road (along the outward normal)
    o.position.set(l.x, l.y, l.z); o.rotation.set(0, Math.atan2(l.nx, l.nz), 0); o.updateMatrix();
    mPole.setMatrixAt(i, o.matrix); mHead.setMatrixAt(i, o.matrix);
    lampPos.push([l.x + l.nx * 2.2, l.y + 9.8, l.z + l.nz * 2.2, 1, l.deckY]);
  });
  mPole.castShadow = true;
  mPole.name = 'Ganga Path streetlight poles';
  mHead.name = 'Ganga Path streetlight heads';
  return { meshes: [mPole, mHead], lampPos };
}

function mergeAll(list) {
  const g = new THREE.BufferGeometry();
  const pos = [], nor = [], idx = []; let base = 0;
  for (const s of list) {
    const ni = s.index ? s.index.array : [...Array(s.attributes.position.count).keys()];
    pos.push(...s.attributes.position.array); nor.push(...s.attributes.normal.array);
    for (const k of ni) idx.push(k + base);
    base += s.attributes.position.count;
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// Median planting: a planted soil bed down the raised median with a dense row of kaner (oleander) and
// bougainvillea bushes, like the real Ganga Path median. Bushes and bed are built from the carriageway samples,
// so they sit on the median at its own height everywhere (embankment, viaduct deck, end ramps), with their
// stems in the soil. Narrow medians get one row of smaller bushes, wide ones a row along each kerb.
// Returns ~600 m chunks (soil bed mesh, one instanced bush mesh and the rail each) for streaming, the places of the
// palms for the shared tree renderer (trees.js mount) and rail.press, which lays the rail down under a car.
// laneGap(x, z, y): metres from there to the nearest asphalt of any road at that level.
export function buildMedianShrubs(cws, R = Math.random, quality = {}, openings, laneGap = () => 9) {
  const cw = cws[0], ow = cws[1], own = rng(52711);
  const step = quality.low ? 1.5 : 0.95, CH = 600, TOP = BED;
  const chunks = new Map(), chunk = (s) => { const k = Math.floor(s / CH); let c = chunks.get(k); if (!c) chunks.set(k, c = { bush: [], P: [], C: [], I: [], rail: { P: [], N: [], U: [], I: [] } }); return c; };
  // the other carriageway's sample nearest each of ours (30 m grid)
  const facing = (c, o) => {
    const near = new Int32Array(c.n), G = new Map(), key = (x, z) => Math.floor(x / 30) * 100003 + Math.floor(z / 30);
    for (let k = 0; k < o.n; k++) { const q = key(o.x[k], o.z[k]); let a = G.get(q); if (!a) G.set(q, a = []); a.push(k); }
    for (let i = 0; i < c.n; i++) {
      let best = Infinity, bk = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const k of G.get(key(c.x[i] + a * 30, c.z[i] + b * 30)) || []) {
        const e = (o.x[k] - c.x[i]) ** 2 + (o.z[k] - c.z[i]) ** 2; if (e < best) { best = e; bk = k; }
      }
      near[i] = bk;
    }
    return near;
  };
  // soil width between the kerb tops at one sample, 0 where the median is open
  const room = (c, o, near) => (i) => {
    const g = c.gap[i], median = openings.get(c).median;
    if (g > MEDIAN_MAX || g < CW_IN * -1 + 0.25 || median[i] || median[Math.max(0, i - 1)]) return 0;
    if (openings.get(c).back[i]) return 0;
    if (o) { const oj = near[i]; if (openings.get(o).median[oj] || openings.get(o).back[oj] || Math.abs(o.elevation(oj) - c.elevation(i)) > 0.35) return 0; }
    return 2 * (g + CW_IN) - 0.36;
  };
  const bedOf = (c, o, near) => { const { bare } = viaductDivider(c), width = room(c, o, near); return (i) => bare[i] ? 0 : width(i); };
  const other = ow ? facing(cw, ow) : null, planted = bedOf(cw, ow, other), space = room(cw, ow, other), { bare } = viaductDivider(cw);
  const level = (i) => ow ? Math.max(cw.elevation(i), ow.elevation(other[i])) : cw.elevation(i);
  const rowsOf = (W) => W > 3.4 ? [-(W / 2 - 0.85), W / 2 - 0.85] : [0];
  const bedW = (W) => Math.min(W > 3.4 ? 1.3 : W - 0.1, 1.5);
  // soil bed ribbons: one quad strip per row between consecutive planted samples, a low mound (3 cm) in the middle
  for (let i = 0; i + 1 < cw.n; i++) {
    const W0 = planted(i), W1 = planted(i + 1);
    if (W0 <= 0.25 || W1 <= 0.25 || rowsOf(W0).length !== rowsOf(W1).length) continue;
    const c = chunk(cw.s[i]), r0 = rowsOf(W0), r1 = rowsOf(W1);
    for (let r = 0; r < r0.length; r++) {
      const base = c.P.length / 3;
      for (const [k, W, ro] of [[i, W0, r0[r]], [i + 1, W1, r1[r]]]) {
        const b = bedW(W), y = level(k) + TOP;
        for (const [a, dy, sh] of [[-0.5, 0.004, 0.85], [-0.22, 0.03, 0.55], [0.22, 0.03, 0.55], [0.5, 0.004, 0.85]]) {
          const off = -cw.gap[k] + ro + a * b;
          c.P.push(cw.x[k] + cw.nx[k] * off, y + dy, cw.z[k] + cw.nz[k] * off); c.C.push(sh, sh, sh);
        }
      }
      for (let q = 0; q < 3; q++) c.I.push(base + q, base + 4 + q + 1, base + q + 1, base + q, base + 4 + q, base + 4 + q + 1);
    }
  }
  // bushes, clear of the median lamps (every 9th sample from 3, in the middle of the median)
  // (the viaduct draws its random numbers too and plants nothing: what is scattered after this must not move)
  let i = 0, unplanted = 0;
  for (let s = 1 + R() * step; s < cw.len - 1; s += step * (0.8 + R() * 0.4)) {
    while (i < cw.n - 2 && cw.s[i + 1] < s) i++;
    const W = space(i); if (W <= 0.25 || space(i + 1) <= 0.25) continue;
    const t = (s - cw.s[i]) / (cw.s[i + 1] - cw.s[i] || 1), lerp = (A) => A[i] + (A[i + 1] - A[i]) * t;
    const rows = rowsOf(W);
    for (const ro of rows) {
      if (ro === 0) { const lampS = cw.s[Math.max(0, Math.round((i - 3) / 9) * 9 + 3)]; if (lampS !== undefined && Math.abs(s - lampS) < 0.75) continue; }
      if (R() < 0.04) continue;   // the odd gap where a plant died
      const across = (R() - 0.5) * Math.min(0.25, bedW(W) * 0.2), off = -lerp(cw.gap) + ro + across;
      const x = lerp(cw.x) + lerp(cw.nx) * off, z = lerp(cw.z) + lerp(cw.nz) * off;
      const y = level(i) + (level(i + 1) - level(i)) * t + TOP;
      const r = R(), kind = r < 0.07 ? 2 : r < 0.16 ? 1 : 0;   // bougainvillea, oleander in flower, oleander
      const narrow = Math.min(1, bedW(W) / 1.1);
      // grown well over the rail, and no wider than the bed lets them
      const h = (kind === 2 ? 0.8 + R() * 0.3 : 0.85 + R() * 0.45) * (0.98 + 0.22 * narrow);
      // and its twigs stop at the kerb
      const w = Math.min((1.15 + R() * 0.4) * (0.62 + 0.38 * narrow), Math.max(.5, (W / 2 + .16 - Math.abs(ro + across)) / .72));
      const yaw = R() * 6.283;
      const free = bare[i] || bare[i + 1] ? 0 : laneGap(x, z, y);
      if (bare[i] || bare[i + 1]) unplanted++; else if (free > .4) chunk(s).bush.push([x, y, z, Math.min(w, free / .82), h, yaw, kind]);
    }
  }
  const rail = medianRail(cws, (c) => c === cw ? planted : bedOf(ow, cw, facing(ow, cw)), (c, i) => chunk(c === cw ? cw.s[i] : cw.len - c.s[i]).rail);
  const palms = medianPalms(cw, planted, level, own);
  const geo = hedgeGeometry(), mat = cardFoliageMaterial('hedge', { wind: 0.6, alphaTest: 0.45 }), depth = cardDepthMaterial(0.45), soil = soilBedMaterial();
  { // [polish3] the hedge's shadow on the inner lane: a screen-door share of each bush (35-100 %, varying per bush
    // and in 40 cm patches), which the soft shadow filter turns into lighter, dappled, irregular shade
    const prev = depth.onBeforeCompile;
    depth.onBeforeCompile = (sh, r) => {
      prev.call(depth, sh, r);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMedW; varying float vMedI;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n#ifdef USE_INSTANCING\nvMedI = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);\nvMedW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;\n#else\nvMedI = .5; vMedW = (modelMatrix * vec4(transformed, 1.)).xyz;\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vMedW; varying float vMedI;')
        .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
          { float n = fract(sin(dot(floor(vMedW.xz * 2.5 + vMedW.y), vec2(41.3, 289.1))) * 15731.7);
            float keep = .3 + .4 * vMedI + .3 * n;
            if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > keep) discard; }`);
    };
    depth.customProgramCacheKey = () => 'cardDepthMedian';
  }
  const meshes = [], o = new THREE.Object3D(), col = new THREE.Color();
  let count = 0;
  for (let k = 0; k < unplanted * 3; k++) R();
  for (const c of chunks.values()) {
    if (c.I.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(c.P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c.C, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(c.P.length).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(c.I); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, soil); m.receiveShadow = true; m.name = 'median soil bed'; meshes.push(m);
    }
    if (c.rail.I.length) {
      const g = new THREE.BufferGeometry();
      for (const [name, list, size] of [['position', c.rail.P, 3], ['normal', c.rail.N, 3], ['uv', c.rail.U, 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
      g.setIndex(c.rail.I); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, rail.material); m.customDepthMaterial = rail.depth; m.castShadow = m.receiveShadow = true; m.name = 'median rail'; meshes.push(m);
    }
    if (!c.bush.length) continue;
    const im = new THREE.InstancedMesh(geo, mat, c.bush.length), cell = new Float32Array(c.bush.length);
    c.bush.forEach(([x, y, z, w, h, yaw, kind], j) => {
      o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.set(w, h, w); o.updateMatrix(); im.setMatrixAt(j, o.matrix);
      cell[j] = kind;
      col.setRGB(0.8, 0.8, 0.74).multiplyScalar(0.72 + R() * 0.3); col.g *= 0.95 + R() * 0.08; col.b *= 0.85 + R() * 0.2;   // dusty
      im.setColorAt(j, col);
    });
    im.geometry = geo.clone(); im.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1));
    im.customDepthMaterial = depth; im.castShadow = true; im.receiveShadow = true; im.name = 'median bushes';
    im.computeBoundingSphere(); meshes.push(im); count += c.bush.length;
  }
  return { meshes, count, palms, rail };
}

// Royal and foxtail palms in the median: one row down a narrow bed, one inside each row of bushes in a wide one, in
// long stretches with gaps, clear of the lamps. Rows are [x, y, z, size, yaw, tint].
function medianPalms(cw, planted, level, R) {
  const rows = [];
  let i = 0, run = 0, on = true;
  for (let s = 6; s < cw.len - 6; s += 5.6 + R() * 2.2) {
    while (i < cw.n - 2 && cw.s[i + 1] < s) i++;
    if (s > run) { on = !on || R() < .35; run = s + (on ? 150 + R() * 260 : 16 + R() * 26); }
    const W = planted(i);
    // room for a trunk, and none within a crown's reach of a turning, where it would hide the traffic
    if (!on || W < .4 || !planted(Math.max(0, i - 2)) || !planted(Math.min(cw.n - 1, i + 3))) continue;
    const lamp = cw.s[Math.min(cw.n - 1, Math.max(0, Math.round((i - 3) / 9) * 9 + 3))], t = (s - cw.s[i]) / (cw.s[i + 1] - cw.s[i] || 1);
    for (const side of W > 4.4 ? [-1, 1] : [0]) {
      if (R() < .08 || (!side && Math.abs(s - lamp) < 1.6)) continue;
      const off = -cw.gap[i] + side * (W / 2 - 1.7) + (R() - .5) * Math.min(.3, W * .2);
      rows.push([cw.x[i] + (cw.x[i + 1] - cw.x[i]) * t + cw.nx[i] * off, level(i) + BED - .05, cw.z[i] + (cw.z[i + 1] - cw.z[i]) * t + cw.nz[i] * off,
        .36 + R() * .13, R() * 6.283, .86 + R() * .2, W / 2 - Math.abs(off + cw.gap[i]) + .1]);
      if (rows.at(-1)[6] < 1.3) rows.pop();   // the bed is too narrow for a crown
    }
  }
  return rows;
}

// The dark grey-green steel rail behind both kerbs: upright bars between two flats, a post every 2 m. One strip per
// carriageway; the shader cuts the bars out, with the depth of a square bar, so that along the road they close up to a
// solid band as they do to the eye. uv = (metres along, metres above the soil).
const RAIL_H = .86, RAIL_U = CW_IN - .26, PRESSED = 12;
const RAIL_BEND = `#include <begin_vertex>
  { float lie = 0.; vec2 way = vec2(0.);
    for (int k = 0; k < ${PRESSED}; k++) {
      float w = (1. - smoothstep(.7, 2.9, distance(position.xz, pressed[k].xy))) * step(.5, dot(pressed[k].zw, pressed[k].zw));
      if (w > lie) { lie = w; way = pressed[k].zw; }
    }
    float a = lie * 1.4;
    transformed.y -= uv.y * (1. - cos(a)); transformed.xz += way * uv.y * sin(a); }`;
function medianRail(cws, bedOf, target) {
  const pressed = { value: Array.from({ length: PRESSED }, () => new THREE.Vector4(0, 0, 0, 0)) }, stands = new Map();
  for (const c of cws) {
    const bed = bedOf(c), up = new Uint8Array(c.n); stands.set(c, up);
    for (let i = 0; i + 1 < c.n; i++) up[i] = bed(i) > .3 && bed(i + 1) > .3 ? 1 : 0;
  }
  // where the rail of the other carriageway ends beside this end, so that one piece closes the bed
  const across = (c, x, z) => {
    const o = cws.find((w) => w !== c), up = o && stands.get(o); let best = 18, at = null;
    for (let i = 0; up && i + 1 < o.n; i++) for (const [open, k] of [[!up[i - 1], i], [!up[i + 1], i + 1]]) {
      if (!up[i] || !open) continue;
      const ex = o.x[k] + o.nx[k] * RAIL_U, ez = o.z[k] + o.nz[k] * RAIL_U, d = Math.hypot(ex - x, ez - z);
      if (d < best) { best = d; at = [ex, o.elevation(k) + BED, ez]; }
    }
    return at;
  };
  for (const c of cws) {
    const up = stands.get(c);
    const quad = (b, p, q, n, u0, u1, h0, h1, q0 = p, q1 = q) => {
      const k = b.P.length / 3;
      b.P.push(p[0], p[1] + h0, p[2], q[0], q[1] + h0, q[2], q1[0], q1[1] + h1, q1[2], q0[0], q0[1] + h1, q0[2]);
      b.U.push(u0, h0, u1, h0, u1, h1, u0, h1);
      for (let m = 0; m < 4; m++) b.N.push(...n);
      // wound to face its normal: both sides are drawn, and the renderer turns the normal by the winding
      const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [q0[0] - p[0], q0[1] + h1 - p[1] - h0, q0[2] - p[2]];
      const facing = (e[1] * v[2] - e[2] * v[1]) * n[0] + (e[2] * v[0] - e[0] * v[2]) * n[1] + (e[0] * v[1] - e[1] * v[0]) * n[2];
      if (facing > 0) b.I.push(k, k + 1, k + 2, k, k + 2, k + 3); else b.I.push(k, k + 2, k + 1, k, k + 3, k + 2);
    };
    const at = (i, t, u) => [c.x[i] + (c.x[i + 1] - c.x[i]) * t + (c.nx[i] + (c.nx[i + 1] - c.nx[i]) * t) * u, c.elevation(i) + (c.elevation(i + 1) - c.elevation(i)) * t + BED,
      c.z[i] + (c.z[i + 1] - c.z[i]) * t + (c.nz[i] + (c.nz[i + 1] - c.nz[i]) * t) * u];
    for (let i = 0; i + 1 < c.n; i++) {
      if (!up[i]) continue;
      const b = target(c, i), n = [c.nx[i], 0, c.nz[i]];
      for (const t of [0, .5]) {   // two pieces to a segment, so that a pressed place is short
        const s0 = c.s[i] + (c.s[i + 1] - c.s[i]) * t, s1 = s0 + (c.s[i + 1] - c.s[i]) / 2;
        quad(b, at(i, t, RAIL_U), at(i, t + .5, RAIL_U), n, s0, s1, 0, RAIL_H);
        quad(b, at(i, t, RAIL_U - .022), at(i, t + .5, RAIL_U - .022), UP, s0, s1, RAIL_H, RAIL_H, at(i, t, RAIL_U + .022), at(i, t + .5, RAIL_U + .022));
      }
      // across the nose of the bed
      if (c === cws[0]) for (const [on, t] of [[up[i - 1], 0], [up[i + 1], 1]]) if (!on) {
        const p = at(i, t, RAIL_U), q = across(c, p[0], p[2]); if (!q) continue;
        const l = Math.hypot(q[0] - p[0], q[2] - p[2]);
        quad(b, p, q, [(q[2] - p[2]) / l, 0, (p[0] - q[0]) / l], 0, l, 0, RAIL_H);
      }
    }
  }
  const material = new THREE.MeshStandardMaterial({ color: 0x5d6d66, roughness: .6, metalness: .25, side: THREE.DoubleSide });
  material.onBeforeCompile = (sh) => {
    sh.uniforms.pressed = pressed;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      uniform vec4 pressed[${PRESSED}]; varying vec2 vRail; varying vec3 vRailN, vRailP;`)
      .replace('#include <begin_vertex>', RAIL_BEND + '\n vRail = uv; vRailN = normal; vRailP = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vRail; varying vec3 vRailN, vRailP;
      float railCov(float d, float r, float fw) { return clamp((min(d + fw * .5, r) - max(d - fw * .5, -r)) / fw, 0., 1.); }
      float railRow(float s, float p, float r, float fw) { return mix(railCov(abs(mod(s + .5 * p, p) - .5 * p), r, fw), min(1., 2. * r / p), smoothstep(.45, 1., fw / p)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (vRailN.y < .5) {
        // how much of a square bar's side is seen beside its face from here
        vec2 sight = normalize(cameraPosition.xz - vRailP.xz), face = normalize(vRailN.xz);
        float side = abs(sight.x * face.y - sight.y * face.x) / max(.06, abs(dot(sight, face)));
        float fs = max(1e-4, fwidth(vRail.x)), fh = max(1e-4, fwidth(vRail.y));
        float bars = railRow(vRail.x, .118, .0105 * (1. + side), fs) * smoothstep(.06, .08, vRail.y);
        float posts = railRow(vRail.x, 2., .03 * (1. + side), fs);
        float flats = max(railCov(vRail.y - ${(RAIL_H - .025).toFixed(3)}, .025, fh), railCov(vRail.y - .11, .02, fh));
        float steel = max(max(posts, flats), bars);
        // bars thinner than a pixel become a screen-door share instead of flickering in and out
        float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        if (steel < mix(.5, .04 + .92 * grain, smoothstep(.008, .03, fs))) discard;
        diffuseColor.rgb *= mix(.74, 1., max(flats, 1. / (1. + .5 * side)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.17, .145, .11), .30 * (1. - smoothstep(0., .45, vRail.y)));   // road dust
      }`);
  };
  material.customProgramCacheKey = () => 'medianRail1';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (sh) => {
    sh.uniforms.pressed = pressed;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\nuniform vec4 pressed[${PRESSED}]; varying float vRailH;`).replace('#include <begin_vertex>', RAIL_BEND + '\n vRailH = uv.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vRailH;').replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
      if (vRailH < ${(RAIL_H - .05).toFixed(2)} && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) > .4) discard;`);
  };
  depth.customProgramCacheKey = () => 'medianRailDepth1';

  // The rail holds a car (deckBounds in marine-drive/world.js asks holds()). Only one that comes down on top of it, after
  // a jump, presses it flat, away from the car, and it stays down until twelve newer places have been pressed.
  const q = {}; let slot = 0;
  const press = (index, car) => {
    if (!car?.dims || car.vx === undefined) return;
    const r = index.query(car.x, car.z, 20, -1, q);
    if (!r || !stands.get(r.c)?.[r.i] || Math.abs(car.y - r.c.elevation(r.i)) > 1.5) return;
    const c = r.c, i = r.i, lateral = car.vx * c.nx[i] + car.vz * c.nz[i];
    if (Math.abs(lateral) < .25) return;
    const turn = car.yaw - Math.atan2(c.tx[i], c.tz[i]);
    const reach = Math.abs(Math.cos(turn)) * car.dims.W / 2 + Math.abs(Math.sin(turn)) * car.dims.L / 2 - .45;
    if (Math.abs(r.u - RAIL_U) > reach) return;
    const x = car.x - c.nx[i] * (r.u - RAIL_U), z = car.z - c.nz[i] * (r.u - RAIL_U);
    if (pressed.value.some((p) => (p.z || p.w) && Math.hypot(p.x - x, p.y - z) < 1.1)) return;
    const way = Math.sign(lateral);
    pressed.value[slot].set(x, z, c.nx[i] * way, c.nz[i] * way);
    slot = (slot + 1) % PRESSED;
  };
  const holds = (c, i) => !!stands.get(c)?.[i];
  return { holds, u: RAIL_U, material, depth, press, pressed: pressed.value };
}

// [rx-road] road studs (cat's eyes) every 9 m, in the gaps of the dashes: amber on the median edge line,
// red on the left (outer) edge line, white on the lane line. Returns [{ x, y, z, yaw, col, s, ci }].
export function roadStudPoints(cws, skip = () => false) {
  const pts = [];
  cws.forEach((c, ci) => {
    let i = 0;
    for (let s = 6; s < c.len - 4; s += 9) {
      while (i < c.n - 2 && c.s[i + 1] < s) i++;
      const t = (s - c.s[i]) / (c.s[i + 1] - c.s[i] || 1);
      const x = c.x[i] + (c.x[i + 1] - c.x[i]) * t, z = c.z[i] + (c.z[i + 1] - c.z[i]) * t;
      if (skip(c, i)) continue;
      const yaw = Math.atan2(c.tx[i], c.tz[i]);
      for (const [a, col] of [[0.27, 0xffb000], [3.9, 0xf4f4ee], [7.68, 0xe01810]]) {
        const u = CW_IN + a;
        pts.push({ x: x + c.nx[i] * u, y: 0.02 + c.elevation(i, s - c.s[i]), z: z + c.nz[i] * u, yaw, col, s, ci });
      }
    }
  });
  return pts;
}

// Golambar islands: a ring of flowering bougainvillea and kaner inside the painted kerb, and a high-mast
// light at the centre of the larger rings. Returns { meshes, lampPos }.
export function buildIslandDressing(islands, headMat, R = Math.random) {
  const bush = [], masts = [];
  for (const { x, z, y, radius } of islands) {
    if (radius < 5) continue;
    const top = y + 0.2, rr = radius - 0.9, n = Math.floor((2 * Math.PI * rr) / 1.5);
    for (let k = 0; k < n; k++) {
      if (R() < 0.05) continue;
      const a = (k + R() * 0.3) / n * 2 * Math.PI, r = rr - R() * 0.25;
      const kind = R() < 0.55 ? 2 : 1;
      bush.push([x + Math.cos(a) * r, top, z + Math.sin(a) * r, 1.1 + R() * 0.35, 0.75 + R() * 0.35, R() * 6.283, kind]);
    }
    if (radius > 9) masts.push([x, top, z]);
  }
  const meshes = [], lampPos = [], o = new THREE.Object3D(), col = new THREE.Color();
  if (bush.length) {
    const geo = hedgeGeometry(), mat = cardFoliageMaterial('hedge', { wind: 0.6, alphaTest: 0.45 });
    const im = new THREE.InstancedMesh(geo.clone(), mat, bush.length), cell = new Float32Array(bush.length);
    bush.forEach(([bx, by, bz, w, h, yaw, kind], j) => {
      o.position.set(bx, by, bz); o.rotation.set(0, yaw, 0); o.scale.set(w, h, w); o.updateMatrix(); im.setMatrixAt(j, o.matrix);
      cell[j] = kind; col.setRGB(0.85, 0.85, 0.8).multiplyScalar(0.8 + R() * 0.25); im.setColorAt(j, col);
    });
    im.geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1));
    im.customDepthMaterial = cardDepthMaterial(0.45); im.castShadow = true; im.receiveShadow = true; im.name = 'golambar bushes';
    im.computeBoundingSphere(); meshes.push(im);
  }
  if (masts.length) {
    // a 20 m tapered octagonal mast on a plinth, with a ring of six flood heads
    const plinth = new THREE.CylinderGeometry(0.75, 0.85, 0.6, 8); plinth.translate(0, 0.3, 0);
    const pole = new THREE.CylinderGeometry(0.16, 0.36, 20, 8); pole.translate(0, 10.6, 0);
    const ringG = new THREE.TorusGeometry(0.9, 0.07, 4, 12); ringG.rotateX(Math.PI / 2); ringG.translate(0, 20.3, 0);
    const heads = [];
    for (let k = 0; k < 6; k++) { const h = new THREE.BoxGeometry(0.42, 0.24, 0.55); h.rotateX(-0.5); h.translate(0, 20.15, 1.05); h.rotateY(k * Math.PI / 3); heads.push(h); }
    const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.5, metalness: 0.6 });
    const mPole = new THREE.InstancedMesh(mergeAll([plinth, pole, ringG]), metal, masts.length);
    const mHead = new THREE.InstancedMesh(mergeAll(heads), headMat, masts.length);
    masts.forEach(([mx, my, mz], i) => {
      o.position.set(mx, my, mz); o.rotation.set(0, 0, 0); o.scale.set(1, 1, 1); o.updateMatrix();
      mPole.setMatrixAt(i, o.matrix); mHead.setMatrixAt(i, o.matrix);
      for (let k = 0; k < 3; k++) lampPos.push([mx + Math.sin(k * 2.094) * 1.1, my + 20.1, mz + Math.cos(k * 2.094) * 1.1, 1]);
    });
    mPole.castShadow = true; mPole.computeBoundingSphere(); mHead.computeBoundingSphere();
    mPole.name = 'golambar masts'; meshes.push(mPole, mHead);
  }
  return { meshes, lampPos, masts };
}
