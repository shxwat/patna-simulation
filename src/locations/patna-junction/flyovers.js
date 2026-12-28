import * as THREE from 'three';
import { SpatialGrid } from '../../realmap/city.js';
import { pier } from '../../realmap/road.js';
import { GROUND } from '../../realmap/data.js';
import { STREET_WIDTHS, roadFrame } from '../../realmap/network.js';
import { segDist } from './contacts.js';
import { cityTransform } from './geo.js';
import { galvanisedLook } from '../../realmap/road-look.js';
import { waveMaterial } from '../../env/city-life.js';
import { barrierSpan, jerseyBarrierMeshes } from '../../world/jersey-barrier.js';

function mergeGeos(list) {
  const pos = [], nor = [], idx = [];
  let base = 0;
  for (const s of list) {
    const ni = s.index ? s.index.array : [...Array(s.attributes.position.count).keys()];
    pos.push(...s.attributes.position.array);
    nor.push(...s.attributes.normal.array);
    for (const k of ni) idx.push(k + base);
    base += s.attributes.position.count;
    s.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// The decks as one surface. Every way is a chain of strips between its vertices, with a rounded end where it runs into
// another way. Where strips of about one height lie over each other the surface goes over from one to the other in
// proportion to how deep inside each strip a point is. On their own they met in ledges of up to half a metre, because
// each strip is level across its width while the road beside it climbs.
const LIFT = 0.06, MEET = 1.3, FOOT = 0.002;
// Where a way is still level it lies under the asphalt of the city's own street, which carries the lines there: drawn over it,
// its end cut across them. It comes up to its full height over the first hand's breadth of the climb.
const liftAt = (h) => .012 + (LIFT - .012) * Math.min(1, Math.max(0, h) / .15);
function deckSurface(raised) {
  const grid = new SpatialGrid(40), ways = [], node = (p) => Math.round(p[0] * 5) + ':' + Math.round(p[1] * 5), uses = new Map();
  for (const s of raised) s.pts.forEach((p) => uses.set(node(p), (uses.get(node(p)) || 0) + 1));
  raised.forEach((s, order) => {
    const hw = s.w ? s.w / 2 : STREET_WIDTHS[s.cls] / 2 * (s.oneway ? 0.8 : 1), frame = roadFrame(s.pts), strips = [], ends = [];
    let length = 0;
    for (let i = 0; i + 1 < s.pts.length; i++) {
      const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
      if (L < 0.05) continue;
      strips.push({ order, i, ax, az, bx, bz, dx: bx - ax, dz: bz - az, L, from: length, na: frame[i], nb: frame[i + 1], ya: s.y[i], yb: s.y[i + 1], hw, cls: s.cls, br: s.br });
      length += L;
    }
    // A roundabout closes on itself: it has no ends.
    const last = node(s.pts[0]) === node(s.pts.at(-1)) ? null : strips.at(-1);
    for (const [q, x, z, y, dir] of last ? [[s.pts[0], strips[0].ax, strips[0].az, strips[0].ya, -1], [s.pts.at(-1), last.bx, last.bz, last.yb, 1]] : []) {
      const e = dir > 0 ? last : strips[0];
      if (uses.get(node(q)) > 1 && y > FOOT) ends.push({ order, end: true, x, z, y, ux: e.dx / e.L * dir, uz: e.dz / e.L * dir, hw, br: s.br });
    }
    for (const e of strips) {
      e.total = length;
      const m = hw * 1.3;
      grid.addBox(Math.min(e.ax, e.bx) - m, Math.min(e.az, e.bz) - m, Math.max(e.ax, e.bx) + m, Math.max(e.az, e.bz) + m, e);
    }
    for (const e of ends) grid.addBox(e.x - hw, e.z - hw, e.x + hw, e.z + hw, e);
    ways.push({ s, hw, frame, strips, ends });
  });
  // Height and weight of one piece at a point, or false outside it.
  const at = { h: 0, w: 0, side: 0 };
  const on = (e, x, z) => {
    if (e.end) {
      const dx = x - e.x, dz = z - e.z, r = Math.hypot(dx, dz);
      if (r > e.hw || dx * e.ux + dz * e.uz < -0.02) return false;
      at.h = e.y; at.w = 1e-7; at.side = 0;
      return true;
    }
    const px = x - e.ax, pz = z - e.az, m = e.hw * 1.3;
    let t = (px * e.dx + pz * e.dz) / (e.L * e.L);
    if (t * e.L < -m || (t - 1) * e.L > m || Math.abs(px * e.dz - pz * e.dx) > m * e.L) return false;
    // The strip is mitred at both ends: find the cross line through the point.
    const kx = e.nb[0] - e.na[0], kz = e.nb[1] - e.na[1];
    let nx = 0, nz = 0, qx = 0, qz = 0;
    for (let k = 0; k < 4; k++) {
      nx = e.na[0] + kx * t; nz = e.na[1] + kz * t; qx = px - e.dx * t; qz = pz - e.dz * t;
      const slope = -e.dx * nz + e.dz * nx + qx * kz - qz * kx;
      if (Math.abs(slope) < 1e-6) break;
      t -= (qx * nz - qz * nx) / slope;
    }
    if (!(t > -1e-3 && t < 1.001)) return false;
    nx = e.na[0] + kx * t; nz = e.na[1] + kz * t;
    const side = ((px - e.dx * t) * nx + (pz - e.dz * t) * nz) / (nx * nx + nz * nz);
    if (Math.abs(side) > e.hw + 1e-3) return false;
    const along = e.from + t * e.L;
    at.h = e.ya + (e.yb - e.ya) * t; at.side = side;
    at.w = Math.max(0, e.hw - Math.abs(side)) * Math.min(1, Math.max(0, Math.min(along, e.total - along)) / 8) + 1e-5;
    return true;
  };
  const found = new Set(), hs = [], ws = [];
  // The surface at a point: the deck nearest to height y, or the highest one. Null where there is none.
  // among: the pieces that can be under this point, when they are known.
  const height = (x, z, y, among) => {
    let base = null, least = 1e9, n = 0;
    if (!among) found.clear();
    for (const e of among || grid.around(x, z, 0, found)) {
      if (!on(e, x, z) || at.h < FOOT) continue;
      hs[n] = at.h; ws[n++] = at.w;
      const k = y === undefined ? -at.h : Math.abs(at.h - y) + Math.abs(at.side) * .12;
      if (k < least) { least = k; base = at.h; }
    }
    if (base === null) return null;
    let sum = 0, weight = 0;
    for (let i = 0; i < n; i++) {
      const w = ws[i] * Math.min(1, Math.max(0, (MEET - Math.abs(hs[i] - base)) / .8));
      sum += hs[i] * w; weight += w;
    }
    return sum / weight;
  };
  // How far another piece of deck under this point is off height h, or -1 where there is none at about that height.
  const other = (e, x, z, h) => {
    let off = -1;
    for (const o of e.near) if (o.order !== e.order && on(o, x, z) && at.h >= FOOT && Math.abs(at.h - h) < MEET) off = Math.max(off, Math.abs(at.h - h));
    return off;
  };
  // Whether the road of another piece runs through a parapet that would stand here.
  const buries = (e, x, z, h) => e.near.some((o) => o.order !== e.order && on(o, x, z) && at.h > h + .12 && at.h < h + 1.05);
  // The pieces drawn before this one that already show the surface here. Where the two are not at one height after all,
  // both are drawn.
  const shown = (e, x, z, h) => {
    let list = null;
    for (const o of e.near) {
      if (o.end ? !e.end || o.order >= e.order : !e.end && o.order > e.order) continue;
      if (!on(o, x, z) || at.h < FOOT || Math.abs(at.h - h) >= MEET) continue;
      const y = height(x, z, at.h);
      if (Math.abs(y - (height(x, z, h) ?? h)) < .02) (list ||= []).push(o);
    }
    return list;
  };
  // Some deck with its surface between two heights here.
  const between = (x, z, lo, hi) => {
    found.clear();
    for (const o of grid.around(x, z, 0, found)) if (on(o, x, z) && at.h > lo && at.h < hi) return true;
    return false;
  };
  // What lies over a piece at about its height.
  const line = (e) => e.end ? [e.x, e.z, e.x + e.ux * .1, e.z + e.uz * .1, e.y, e.y] : [e.ax, e.az, e.bx, e.bz, e.ya, e.yb];
  for (const { strips, ends } of ways) for (const e of [...strips, ...ends]) {
    const [ax, az, bx, bz, ya, yb] = line(e), y0 = Math.max(FOOT, Math.min(ya, yb) - MEET), y1 = Math.max(ya, yb) + MEET;
    e.near = [];
    if (Math.max(ya, yb) <= FOOT) continue;
    for (const o of grid.around((ax + bx) / 2, (az + bz) / 2, Math.hypot(bx - ax, bz - az) / 2 + e.hw, new Set())) {
      if (o === e || (o.order === e.order && !e.end)) continue;
      const [cx, cz, dx, dz, yc, yd] = line(o);
      if (Math.max(yc, yd) <= y0 || Math.min(yc, yd) >= y1) continue;
      const gap = crossing(ax, az, bx, bz, cx, cz, dx, dz) ? 0 : Math.min(segDist(cx, cz, ax, az, bx, bz)[0], segDist(dx, dz, ax, az, bx, bz)[0], segDist(ax, az, cx, cz, dx, dz)[0], segDist(bx, bz, cx, cz, dx, dz)[0]);
      if (gap < (e.hw + o.hw) * 1.1) e.near.push(o);
    }
    e.all = [e, ...e.near];
  }
  return { ways, height, other, buries, shown, between };
}
const crossing = (ax, az, bx, bz, cx, cz, dx, dz) => {
  const side = (x0, z0, x1, z1, x, z) => (x - x0) * (z1 - z0) - (z - z0) * (x1 - x0);
  return side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0;
};

// Where a bridge of the city itself (src/realmap/bridges-real.js) goes on from one of these decks at its height, the edge
// stays open: city metres and a radius.
const MOUTHS = [[-2203, -1388, 12]].map(([x, z, r]) => [x - cityTransform.origin.x, (z - cityTransform.origin.z) / cityTransform.scaleZ, r]);
const joined = (x, z) => MOUTHS.some(([mx, mz, r]) => Math.hypot(x - mx, z - mz) < r);

// The map of the station ends at a frame, and the decks that ran out over it stopped 7 m up in the air; so did the feet of
// some lanes, a metre or two up. Such an end comes down to the street on a ramp of its own, walled down to the ground.
// Two ends meet a deck of the city instead (the ring of the R Block flyover) and climb to its height.
const GRADE = .065, RING = 7.47 - .06;
// The lane up from (-2038, 73) reached the deck it joins 1.35 m too low, against that deck's wall.
const RAISED = [[-2075, -62, 5.95]].map(([x, z, y]) => [x - cityTransform.origin.x, (z - cityTransform.origin.z) / cityTransform.scaleZ, y]);
function landEnds(raised) {
  const node = (p) => Math.round(p[0] * 5) + ':' + Math.round(p[1] * 5), uses = new Map(), out = [];
  for (const s of raised) s.pts.forEach((p) => uses.set(node(p), (uses.get(node(p)) || 0) + 1));
  for (const way of raised) {
    let s = { ...way, y: way.y.map((h, i) => RAISED.find(([x, z, y]) => h > 5 && h < y && Math.hypot(way.pts[i][0] - x, way.pts[i][1] - z) < 2)?.[2] ?? h) };
    for (const last of [false, true]) {
      let pts = last ? s.pts.slice().reverse() : s.pts, y = last ? s.y.slice().reverse() : s.y;
      if (y[0] < .05 || uses.get(node(pts[0])) > 1) continue;
      const along = [0];
      for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const whole = along.at(-1);
      let wish;
      if (joined(...pts[0])) wish = (d, h) => Math.max(h, RING - d * .02);
      else {
        // The other carriageway of the same flyover starts beside this one: go on into it.
        const twin = raised.filter((o) => o !== way).flatMap((o) => o.pts.map((q, i) => [Math.hypot(q[0] - pts[0][0], q[1] - pts[0][1]), q, o.y[i], (i && i < o.pts.length - 1) || uses.get(node(q)) > 1])).filter((q) => q[3] && q[0] < 12 && Math.abs(q[2] - y[0]) < .3).sort((a, b) => a[0] - b[0])[0];
        if (twin) { pts = [twin[1], ...pts]; y = [twin[2], ...y]; s = { ...s, pts: last ? pts.slice().reverse() : pts, y: last ? y.slice().reverse() : y }; continue; }
        const steep = Math.max(GRADE, y.at(-1) / Math.max(1, whole - 1));
        wish = (d, h) => Math.min(h, d * steep);
      }
      const P = [], Y = [];
      let foot = -1;   // the first point from here at which the way is as it was
      for (let i = 0; i < pts.length; i++) {
        const n = i ? Math.ceil((along[i] - along[i - 1]) / 4) : 1;
        for (let k = i && foot < 0 ? 1 : n; k <= n; k++) {
          const t = k / n, d = i ? along[i - 1] + (along[i] - along[i - 1]) * t : 0, h = i ? y[i - 1] + (y[i] - y[i - 1]) * t : y[0], to = wish(d, h);
          P.push(i ? [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t] : pts[0]); Y.push(to);
          if (foot < 0 && Math.abs(to - h) < 1e-6) foot = P.length - 1;
        }
      }
      if (foot < 0) foot = P.length - 1;
      // Under four metres there is no room below: walls instead of a girder.
      const low = s.br && Y[0] < 1 ? Y.findIndex((h) => h > 4) : 0;
      const turn = (a) => last ? a.slice().reverse() : a;
      if (low > 0) { out.push({ ...s, br: 0, pts: turn(P.slice(0, low + 1)), y: turn(Y.slice(0, low + 1)) }); P.splice(0, low); Y.splice(0, low); }
      s = { ...s, pts: turn(P), y: turn(Y) };
    }
    out.push(s);
  }
  return out;
}

// The blocks on the edges, built once and kept: the switch between near and far blocks (src/world/jersey-barrier.js)
// remembers every mesh it has been given, and the district comes and goes with the player. That switch measures from the
// mesh's box to the eye, so the box is moved to where the district stands in the city.
let blocks = null;
const BLOCKS_SEEN = 600;   // a block is under a pixel high beyond this
function parapetBlocks(placements, [ox, oz]) {
  if (blocks || !placements.length) return blocks;
  // Neighbours into one mesh, so that only the few round the player are drawn with every corner.
  const cell = (p) => { const x = Math.floor(p.x / 100), z = Math.floor(p.z / 100); return x * 1000 + (x & 1 ? 500 - z : z); };
  placements.sort((a, b) => cell(a) - cell(b));
  const meshes = jerseyBarrierMeshes(placements, 'yellowBlack');
  if (!meshes.length) return null;
  blocks = new THREE.Group(); blocks.name = 'station flyover parapets';
  for (const mesh of meshes) {
    const lod = new THREE.LOD(), { center, radius } = mesh.boundingSphere;
    mesh.userData.sharedParts = true;   // the model belongs to every road in the city
    lod.position.copy(center); mesh.position.copy(center).negate();
    lod.addLevel(mesh, 0).addLevel(new THREE.Object3D(), BLOCKS_SEEN + radius);
    mesh.boundingBox.translate(new THREE.Vector3(ox, 0, oz));
    blocks.add(lod);
  }
  return blocks;
}

// columns: everything solid here, the piers and the parapets with the ramp walls under them.
export function buildFlyovers(raised, T, onNight = null, place = [cityTransform.origin.x, cityTransform.origin.z]) {
  const muralMaterials = {};
  const textureLoader = new THREE.TextureLoader();
  let muralIndex = 0;
  const columns = [];
  const decks = new SpatialGrid(40), deckSegs = [];
  const lamps = [];
  const barrierPlacements = [];
  raised = landEnds(raised);
  const surface = deckSurface(raised);
  const wallC = new THREE.Color(0x9ca0a6), pierC = new THREE.Color(0x92969c);
  const hidden = (four) => !!four[0].under?.some((o) => four.every((v) => v.under?.includes(o)));   // by one and the same piece
  // The parapet from a to b ([x, height, z] on the edge line), the wall or fascia under it, and what a car runs into.
  const parapet = (a, b, inA, inB, br, out) => {
    const top = (p) => [p[0], GROUND + p[1] + LIFT, p[2]], foot = (p) => [p[0], br ? GROUND + p[1] - 1.4 : GROUND, p[2]];
    T.get((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 'conc').quad(top(a), top(b), foot(b), foot(a), out, null, wallC);
    if (Math.max(a[1], b[1]) < 0.3) return;
    barrierSpan(barrierPlacements, [inA[0], GROUND + a[1] + LIFT, inA[1]], [inB[0], GROUND + b[1] + LIFT, inB[1]], .62);
    const deep = [2 * (inA[0] - a[0]), 2 * (inA[1] - a[2]), 2 * (inB[0] - b[0]), 2 * (inB[1] - b[2])];
    columns.push({ pts: [[a[0], a[2]], [b[0], b[2]], [b[0] + deep[2], b[2] + deep[3]], [a[0] + deep[0], a[2] + deep[1]]],
      y0: br ? Math.min(a[1], b[1]) - .2 : -1, top: GROUND + Math.max(a[1], b[1]) + .9, name: 'parapet' });
  };
  for (const { s, hw, strips, ends } of surface.ways) {
    const lanes = Math.max(1, Math.round(hw * 2 / 3.7)) / 8, plain = new THREE.Color(hw / 16, s.oneway ? 0 : 1, lanes);
    let run = 0, lampRun = 15;
    for (const e of strips) {
      const { ax, az, bx, bz, L, ya, yb, from } = e;
      const seg = { ax, az, bx, bz, ya, yb, hw, cls: s.cls, br: s.br };
      deckSegs.push(seg); decks.addBox(Math.min(ax, bx) - hw, Math.min(az, bz) - hw, Math.max(ax, bx) + hw, Math.max(az, bz) + hw, seg);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, meets = e.near.length > 0;
      const spot = (t, side) => [ax + e.dx * t + (e.na[0] + (e.nb[0] - e.na[0]) * t) * side, az + e.dz * t + (e.na[1] + (e.nb[1] - e.na[1]) * t) * side];
      const own = (t) => ya + (yb - ya) * t, level = (x, z, t) => meets && own(t) > FOOT ? surface.height(x, z, own(t), e.all) ?? own(t) : own(t);
      const open = (t, side) => {
        const [x, z] = spot(t, side * (hw + .05)), h = own(t);
        return (meets && h > FOOT && (surface.other(e, x, z, h) >= 0 || surface.buries(e, ...spot(t, side * (hw - .31)), h))) || joined(x, z);
      };
      const n0 = meets ? Math.ceil(L / 1.6) : 1, nw = Math.ceil(hw / 1.05), B = T.get(mx, mz, 'deck');
      // Cells only where another deck lies over this one. The rest of the strip stays one piece.
      const over = Array.from({ length: n0 + 1 }, (_, i) => !meets || own(i / n0) <= FOOT ? -1 : Math.max(
        ...[-1.007, -.5, 0, .5, 1.007].map((k) => surface.other(e, ...spot(i / n0, hw * k), own(i / n0)))));
      // Rows close together only where the two differ in height.
      const rows = over.map((_, i) => i).filter((i) => i === 0 || i === n0 || Math.max(over[i - 1] ?? -1, over[i], over[i + 1] ?? -1) > (i % 4 ? .02 : -.5));
      let rowA = null, fineA = false, was = 0;
      for (const i of rows) {
        const t = i / n0, row = [], fine = over[i] >= 0 || over[i + 1] >= 0;
        for (let k = 0; k <= nw; k++) {
          const side = hw - 2 * hw * k / nw, [x, z] = spot(t, side), h = level(x, z, t), under = over[i] >= 0 ? surface.shown(e, x, z, own(t)) : null;
          row.push({ p: [x, GROUND + h + liftAt(h), z], q: [x, GROUND + h + liftAt(h) - .015, z], uv: [side, from + t * L], under });
        }
        if (rowA && !fineA) B.quad(rowA[0].p, rowA[nw].p, row[nw].p, row[0].p, [0, 1, 0], [rowA[0].uv, rowA[nw].uv, row[nw].uv, row[0].uv], plain);
        else if (rowA) {
          // No edge line or shadow of an edge where the asphalt goes on into the next deck.
          const mid = (was + t) / 2, left = meets && open(mid, -1), right = meets && open(mid, 1), flags = (s.oneway ? 0 : 1) + (left ? 2 : 0) + (right ? 4 : 0);
          for (let k = 0; k < nw; k++) {
            const four = [rowA[k], rowA[k + 1], row[k + 1], row[k]];
            if (hidden(four)) continue;
            const mouth = (right && k === 0) || (left && k === nw - 1);
            const color = flags < 2 ? plain : new THREE.Color((hw + (mouth ? 1 : 0)) / 16, flags, mouth ? 0 : lanes);
            B.quad(...four.map((v) => v.under ? v.q : v.p), [0, 1, 0], four.map((v) => v.uv), color);
          }
        }
        rowA = row; fineA = fine; was = t;
      }
      if (Math.max(ya, yb) < .02) continue;
      const shut = [[], []];
      for (const side of [1, -1]) {
        // Where the edge of this deck lies inside another one, traffic passes: no wall and no barrier.
        const cuts = [], n = meets || joined(ax, az) || joined(bx, bz) || joined(mx, mz) ? Math.ceil(L / 2.2) : 1;
        let was = open(1e-3, side), start = was ? -1 : 0;
        for (let i = 1; i <= n; i++) {
          const t = Math.min(.999, i / n), is = n > 1 ? open(t, side) : was;
          if (is !== was) {
            let lo = Math.max(1e-3, (i - 1) / n), hi = t;
            for (let k = 0; k < 6; k++) { const m = (lo + hi) / 2; if (open(m, side) === was) lo = m; else hi = m; }
            if (was) start = hi; else { cuts.push([start, lo]); start = -1; }
            was = is;
          }
        }
        if (start >= 0) cuts.push([start, 1]);
        for (const [t0, t1] of cuts) {
          if ((t1 - t0) * L < .15) continue;
          shut[side > 0 ? 0 : 1].push([t0, t1]);
          const pieces = Math.max(1, Math.round((t1 - t0) * L / (meets ? 2 : 6)));
          for (let i = 0; i < pieces; i++) {
            const ta = t0 + (t1 - t0) * i / pieces, tb = t0 + (t1 - t0) * (i + 1) / pieces, a = spot(ta, side * hw), b = spot(tb, side * hw);
            parapet([a[0], level(...spot(ta, side * (hw - .02)), ta), a[1]], [b[0], level(...spot(tb, side * (hw - .02)), tb), b[1]], spot(ta, side * (hw - .31)), spot(tb, side * (hw - .31)), s.br, [e.na[0] * side, 0, e.na[1] * side]);
          }
        }
      }
      // The earth inside a walled ramp, for those on foot: the walls alone left people standing in it.
      if (!s.br && Math.max(ya, yb) > .8) for (let k = 0, n = Math.max(1, Math.round(L / 4)); k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n, top = Math.min(own(t0), own(t1)) - .4;
        if (top < .3 || (meets && [[t0, 0], [t0, 1], [t0, -1], [t1, 1], [t1, -1]].some(([t, u]) => surface.other(e, ...spot(t, u * hw), own(t)) >= 0))) continue;
        columns.push({ pts: [spot(t0, hw), spot(t1, hw), spot(t1, -hw), spot(t0, -hw)], y0: -1, top: GROUND + top, car: false, name: 'ramp' });
      }
      if (Math.max(ya, yb) < 0.3) continue;
      // Galvanized streetlamp pole every ~30m along elevated flyovers (alternating / outer side)
      for (lampRun += L; lampRun >= 30; lampRun -= 30) {
        const t = 1 - (lampRun - 30) / L, y = own(t);
        if (y < 1.0) continue;
        const first = lamps.length % 2 === 0 ? 1 : -1;
        for (const side of [first, -first]) {
          const [px, pz] = spot(t, side * (hw - .31)), nx = e.na[0], nz = e.na[1];
          // On a parapet, never in the mouth of the next deck, and not up through a deck overhead.
          if (!shut[side > 0 ? 0 : 1].some(([a, b]) => (t - a) * L > .4 && (b - t) * L > .4)) continue;
          if (surface.other(e, px, pz, y) >= 0 || surface.between(px, pz, y + 1, y + 9.5)) continue;
          lamps.push({ x: px, y: GROUND + y + 1.0, z: pz, nx: -nx * side, nz: -nz * side, deckY: y });
          break;
        }
      }
      if (s.br) {
        // soffit and a pier every ~30 m
        const P = (t, side) => { const [x, z] = spot(t, side * hw); return [x, GROUND + own(t) - 1.4, z]; };
        T.get(mx, mz, 'conc').quad(P(0, 1), P(0, -1), P(1, -1), P(1, 1), [0, -1, 0], null, wallC);
        for (run += L; run > 30; run -= 30) {
          const x0 = 1 - (run - 30) / L, yaw = Math.atan2(az - bz, bx - ax);
          // A column that would come down on a ramp below moves along the girder, or is left out.
          const free = (t) => { const [x, z] = spot(t, 0); return [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]].every(([u, v]) => !surface.between(x + u, z + v, .02, own(t) - 1.5)); };
          const t = [0, 4, -4, 8, -8, 12, -12].map((d) => x0 + d / L).find((v) => v >= 0 && v <= 1 && free(v));
          if (t === undefined) continue;
          const [x, z] = spot(t, 0), y = own(t);
          // Set the bearings against the soffit. Shallow ramp ends have no room for a column.
          const capTop = GROUND + y - 1.6;
          if (capTop <= GROUND + 1.2) continue;
          let mural;
          if (capTop - GROUND > 3.8) {
            const variant = muralIndex++ % 4 + 1, key = 'mural' + variant;
            if (!muralMaterials[key]) {
              const url = new URL(`../../../assets/tex/city/madhubani_pillar_${variant}.png`, import.meta.url);
              const map = textureLoader.load(url.href);
              map.colorSpace = THREE.SRGBColorSpace;
              map.anisotropy = 4;
              muralMaterials[key] = new THREE.MeshStandardMaterial({ map, roughness: .9 });
            }
            mural = T.get(x, z, key);
          }
          columns.push(pier(T.get(x, z, 'conc'), x, z, yaw, GROUND, capTop, wallC, pierC,
            { height: 1.2, cap: hw * 0.8, pads: hw * 0.55, r: 0.9, mural }));
        }
      }
    }
    // The rounded ends close the wedge on the outside of a bend between two ways.
    for (const e of ends) {
      const N = 12, base = Math.atan2(e.uz, e.ux) - Math.PI / 2, color = new THREE.Color((hw + 2) / 16, 6, 0);
      const ray = (k, r) => { const a = base + Math.PI * k / N; return [e.x + Math.cos(a) * r, e.z + Math.sin(a) * r]; };
      const vert = (k, r) => {
        const [x, z] = ray(k, r), under = surface.shown(e, x, z, e.y), h = surface.height(x, z, e.y, e.all) ?? e.y;
        return { p: [x, GROUND + h + LIFT - (under ? .015 : 0), z], uv: [r * Math.cos(Math.PI * k / N), r * Math.sin(Math.PI * k / N)], under };
      };
      for (let k = 0; k < N; k++) {
        for (let j = 0; j < 4; j++) {
          const four = [vert(k, hw * (j + 1) / 4), vert(k + 1, hw * (j + 1) / 4), vert(k + 1, hw * j / 4), vert(k, hw * j / 4)];
          if (!hidden(four)) T.get(e.x, e.z, 'deck').quad(...four.map((v) => v.p), [0, 1, 0], four.map((v) => v.uv), color);
        }
        const [mx, mz] = ray(k + .5, hw + .05), past = (x, z) => surface.other(e, x, z, e.y) >= 0 || joined?.(x, z, e.y);
        if (past(mx, mz)) continue;
        const a = ray(k, hw), b = ray(k + 1, hw), h = (p) => surface.height(e.x + (p[0] - e.x) * .997, e.z + (p[1] - e.z) * .997, e.y) ?? e.y;
        parapet([a[0], h(a), a[1]], [b[0], h(b), b[1]], ray(k, hw - .31), ray(k + 1, hw - .31), s.br, [mx - e.x, 0, mz - e.z]);
      }
    }
  }
  const deckAt = (x, z, y) => {
    const h = surface.height(x, z, y);
    return h === null ? null : h + liftAt(h);
  };
  const lampMeshes = [], lampPos = [];
  if (lamps.length) {
    const pole = new THREE.CylinderGeometry(0.075, 0.115, 7.6, 6); pole.translate(0, 3.8, 0);
    const arm = new THREE.BoxGeometry(0.07, 0.07, 1.85); arm.translate(0, 7.6, 0.9);
    const head = new THREE.BoxGeometry(0.32, 0.11, 0.65); head.translate(0, 7.54, 1.82);
    const poleMat = galvanisedLook({ color: 0x9fa5ab, metalness: 0.65, roughness: 0.38 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x2d3034, emissive: 0xfff0d4, emissiveIntensity: 0 });
    onNight?.((n) => { headMat.emissiveIntensity = 0.2 + n * 14; });
    waveMaterial(headMat);
    const mPole = new THREE.InstancedMesh(mergeGeos([pole, arm]), poleMat, lamps.length);
    const mHead = new THREE.InstancedMesh(head, headMat, lamps.length);
    const o = new THREE.Object3D();
    lamps.forEach((l, idx) => {
      o.position.set(l.x, l.y, l.z);
      o.rotation.set(0, Math.atan2(l.nx, l.nz), 0);
      o.updateMatrix();
      mPole.setMatrixAt(idx, o.matrix);
      mHead.setMatrixAt(idx, o.matrix);
      lampPos.push([l.x + l.nx * 1.8, l.y + 7.4 - GROUND, l.z + l.nz * 1.8, 1.15, l.deckY]);
    });
    mPole.castShadow = true;
    mPole.computeBoundingSphere(); mHead.computeBoundingSphere();
    mPole.name = 'flyover lamp poles'; mHead.name = 'flyover lamp heads';
    lampMeshes.push(mPole, mHead);
    // The poles stand on the parapets, and the parapets come and go with them.
    const parapets = parapetBlocks(barrierPlacements, place);
    if (parapets) mPole.add(parapets);
  }
  return { decks, deckSegs, deckAt, muralMaterials, lampMeshes, lampPos, columns };
}
