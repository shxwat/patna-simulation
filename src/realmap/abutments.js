// Abutment walls where the Ganga Path viaduct meets its embankment.
// road.js draws the embankment as an open shell (asphalt on top, side slopes, river-side pitching in
// riverside.js) and the viaduct as deck + soffit + box girders. At each bridge end nothing closed the
// earth fill, so from a street passing under the span one looked up into the hollow embankment and saw
// the carriageway from below: cars, buses, the median hedge and the parapets hanging upside down.
// A vertical concrete wall at every bridge/embankment change closes the fill's whole cross-section.
import * as THREE from 'three';
import { Tiles } from './batch.js';
import { EMB, CW_IN, PARAPET } from './data.js';
import { concreteLook } from './road-look.js';

const MEDIAN_MAX = 14;   // as road.js: wider gaps are separated carriageways with their own inner slope

export function buildAbutments(cws, { noRiverSlope = true, lowerAt = () => Infinity } = {}) {
  const T = new Tiles(500), cWall = new THREE.Color(0xa8a398);
  let walls = 0;
  for (const c of cws) {
    const P = (k, off, y) => [c.x[k] + c.nx[k] * off, y + c.elevation(k), c.z[k] + c.nz[k] * off];
    for (let k = 1; k < c.n - 1; k++) {
      if (c.b[k - 1] === c.b[k]) continue;
      // segment k-1 is embankment and k the span (wall faces forward), or the other way round
      const L = Math.hypot(c.x[k + 1] - c.x[k - 1], c.z[k + 1] - c.z[k - 1]) || 1, sgn = c.b[k] === 1 ? 1 : -1;
      const face = [(c.x[k + 1] - c.x[k - 1]) / L * sgn, 0, (c.z[k + 1] - c.z[k - 1]) / L * sgn];
      const B = T.get(c.x[k], c.z[k], 'conc'), top = -0.4, foot = -EMB - 1.6;
      const sep = c.gap[k] > MEDIAN_MAX, lo = sep ? CW_IN - 0.5 : -c.gap[k], out = PARAPET + 0.15;
      // under the carriageway, from the median line (or the inner parapet) to the outer parapet
      B.quad(P(k, lo, top), P(k, out, top), P(k, out, foot), P(k, lo, foot), face, null, cWall);
      // the outer slope's wedge: road.js' 1:2 earth slope, or on the river side the stone pitching
      const river = noRiverSlope && c.dir === 1;
      const toe = river ? out + 22.6 : out + EMB * 2, toeY = river ? -11.6 : -EMB - 0.3;
      // (in steps, each no higher than the pitching beside it where a ramp cuts through the bank: riverside.js buildPitching)
      const lip = (f) => { const p = P(k, out + (toe - out) * f, top + (toeY - top) * f); p[1] = Math.max(foot, Math.min(p[1], river ? lowerAt(p[0], p[2]) : Infinity)); return p; };
      for (let n = 0; n < 12; n++) { const a = n / 12, b = (n + 1) / 12; B.quad(lip(a), lip(b), P(k, out + (toe - out) * b, foot), P(k, out + (toe - out) * a, foot), face, null, cWall); }
      if (sep) {
        const w = Math.min(EMB * 2, c.gap[k] - 0.5 + CW_IN);
        B.quad(P(k, lo, top), P(k, lo - w, -EMB - 0.3), P(k, lo - w, foot), P(k, lo, foot), face, null, cWall);
      }
      walls++;
    }
  }
  // The two carriageways' spans rarely start at the same place. Between the two abutments one side is still
  // embankment while the other is already open underneath: close the fill along the median line there too.
  const ends = cws.flatMap((c) => { const e = []; for (let k = 1; k < c.n - 1; k++) if (c.b[k - 1] !== c.b[k]) e.push([c.x[k], c.z[k]]); return e; });
  for (const c of cws) {
    const o = cws.find((d) => d !== c);
    if (!o) break;
    const P = (k, off, y) => [c.x[k] + c.nx[k] * off, y + c.elevation(k), c.z[k] + c.nz[k] * off];
    for (let i = 0; i + 1 < c.n; i++) {
      if (c.b[i] === 1 || c.gap[i] > MEDIAN_MAX) continue;   // the piece up to the abutment itself is bank too
      if (!ends.some(([x, z]) => Math.hypot(c.x[i] - x, c.z[i] - z) < 90)) continue;
      // the partner's samples facing this piece, across the median: open below at either end is enough
      const facing = (k) => {
        const mx = c.x[k] - c.nx[k] * c.gap[k] * 2, mz = c.z[k] - c.nz[k] * c.gap[k] * 2;
        let best = 30 * 30, at = -1;
        for (let n = 0; n < o.n; n++) { const d = (o.x[n] - mx) ** 2 + (o.z[n] - mz) ** 2; if (d < best) { best = d; at = n; } }
        return at >= 0 && (o.b[at] === 1 || o.b[Math.max(0, at - 1)] === 1);
      };
      if (!facing(i) && !facing(i + 1)) continue;
      const j = i + 1, B = T.get(c.x[i], c.z[i], 'conc'), foot = -EMB - 1.6;
      B.quad(P(i, -c.gap[i], -0.4), P(j, -c.gap[j], -0.4), P(j, -c.gap[j], foot), P(i, -c.gap[i], foot), [-c.nx[i], 0, -c.nz[i]], null, cWall);
      walls++;
    }
  }
  const mat = concreteLook();
  return { meshes: T.meshes({ conc: mat }, { shadow: { conc: true } }), walls };
}

// ---------------------------------------------------------------- ramps that meet at a sharp angle
// links.js walls every ramp by itself. Where two leave one node at a sharp angle their walls end square on each other's
// asphalt and the wedge between them stays open to the street below. meets: [{ x, z, r, gap, index, links }]
const levels = (a, x, z, reach, y, own) => {
  const out = [], q = {}, seen = new Map();
  for (const seg of a.links.candidates(x, z) || []) {
    if (seg.l === own || seg.l.foot || !a.links.sample(seg, x, z, q) || q.d > q.hw + reach) continue;
    if (y !== undefined && Math.abs(q.y - y) > 1.3) continue;
    const old = seen.get(seg.l); if (!old || q.d < old.d) seen.set(seg.l, { d: q.d, y: q.y, on: q.d <= q.hw + .35, deep: q.d <= q.hw - .05, l: seg.l });
  }
  out.push(...seen.values());
  for (let ci = 0; ci < 2; ci++) {
    const m = a.index.query(x, z, 24, ci, {}); if (!m || m.u < CW_IN - reach || m.u > PARAPET + reach) continue;
    const e = m.c.elevation(m.i, m.along); if (y !== undefined && Math.abs(e - y) > 1.3) continue;
    out.push({ d: 0, y: e, on: m.u >= CW_IN && m.u <= PARAPET, main: true });
  }
  return out;
};
// No wall, and no bank, on a side that faces another road at this level across less than `gap`, or the wedge itself.
const inWedge = (a, x, z) => {
  if (!a.wedge) return false;
  let sign = 0;
  for (let i = 0; i < a.wedge.length; i++) {
    const [ax, az] = a.wedge[i], [bx, bz] = a.wedge[(i + 1) % a.wedge.length], s = Math.sign((bx - ax) * (z - az) - (bz - az) * (x - ax));
    if (s && sign && s !== sign) return false;
    sign ||= s;
  }
  return true;
};
export function openWalls(network, meets) {
  const { surfaceAt, check } = network, q = {}, best = {};
  network.inFork = (x, z) => meets.some((m) => Math.hypot(x - m.x, z - m.z) < m.r);
  network.surfaceAt = (x, z, y, own, margin = 0) => {
    if (surfaceAt(x, z, y, own, margin)) return true;
    const a = meets.find((m) => Math.hypot(x - m.x, z - m.z) < m.r); if (!a) return false;
    best.d = 1e9;
    for (const seg of a.links.candidates(x, z) || []) if (seg.l === own && a.links.sample(seg, x, z, q) && q.d < best.d) Object.assign(best, q);
    if (best.d > 1e8 || best.d < .1) return false;
    const ex = (x - best.px) / best.d, ez = (z - best.pz) / best.d;
    if (inWedge(a, x + ex * .4, z + ez * .4)) return true;
    for (let r = .6; r <= a.gap; r += 1.1) if (levels(a, x + ex * r, z + ez * r, 0, y, own).some((s) => s.on)) return true;
    return false;
  };
  // links.js asks about the ground beside a road before it lays a bank there
  network.check = (x, z, r, bottom, top, own, allow) => {
    if (own && meets.some((a) => a.walled?.includes(own.id))) {
      best.d = 1e9;
      for (const seg of meets[0].links.candidates(x, z) || []) if (seg.l === own && meets[0].links.sample(seg, x, z, q) && q.d < best.d) best.d = q.d;
      if (best.d > own.hw) return false;
    }
    return check(x, z, r, bottom, top, own, allow);
  };
}
// One sheet of asphalt over the overlap and the wedge, without lines, and the kerbed island in it.
// Returns the height of the sheet at a place, or null beside it: cars drive on what is drawn.
export function junctionAprons(meets, tiles, tAt) {
  const plain = new THREE.Color(.62, 6, .125), up = [0, 1, 0], white = new THREE.Color(0xc9c5ba), black = new THREE.Color(0x222222), grass = new THREE.Color(0x3f5a1c), wall = new THREE.Color(0xb3afa5);
  const sheets = [];
  for (const a of meets) {
    const n = Math.ceil(a.r), at = new Map(), laid = new Map();
    sheets.push({ a, laid });
    const corner = (i, j) => {
      const k = i * 1000 + j; if (at.has(k)) return at.get(k);
      const x = a.x + i, z = a.z + j, inside = inWedge(a, x, z), all = levels(a, x, z, inside ? 14 : a.gap), top = Math.max(...all.map((s) => s.y));
      const list = all.filter((s) => top - s.y < 1.3), on = list.filter((s) => s.on);
      const y = on.length ? Math.max(...on.map((s) => s.y)) : list.length > 1 ? list.reduce((v, s) => v + s.y / (s.d + .1), 0) / list.reduce((v, s) => v + 1 / (s.d + .1), 0) : null;
      const c = { x, z, y, on: on.length, l: on[0]?.l, deep: !!on[0]?.main || !!on[0]?.deep }; at.set(k, c); return c;
    };
    for (let i = -n; i < n; i++) for (let j = -n; j < n; j++) {
      if (Math.hypot(i + .5, j + .5) > a.r) continue;
      const q = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)];
      if (q.some((c) => c.y === null) || !q.some((c) => c.on !== 1 || !c.deep || c.l !== q[0].l)) continue;
      const y = q.map((c) => c.y); if (Math.max(...y) - Math.min(...y) > .5) continue;
      laid.set(i * 1000 + j, y);
      tiles.get(q[0].x, q[0].z, 'apron').quad(...q.map((c) => [c.x, c.y + .03, c.z]), up, q.map((c) => [0, c.z]), plain);
    }
    if (!a.island) continue;
    // Outside the bend the walls of two ways end a step apart: close the corner, wall and parapet.
    // Each wall starts again 5 m from the node, so the closing piece runs from there to there, by way of the point where
    // the two edges meet, or straight where they are nearly parallel and only the width changes.
    const node = a.wedge[2], edges = [], away = 5.6;
    for (const l of new Set((a.links.candidates(...node) || []).map((seg) => seg.l))) for (const e of [0, l.p.length - 1]) {
      if (l.foot || Math.hypot(l.p[e][0] - node[0], l.p[e][1] - node[1]) > .5) continue;
      const step = e ? -1 : 1; let k = e, left = away;
      const length = () => Math.hypot(l.p[k + step][0] - l.p[k][0], l.p[k + step][1] - l.p[k][1]);
      while (left > length() && l.p[k + 2 * step]) { left -= length(); k += step; }
      const d = length(), t = Math.min(1, left / d), [x0, z0] = l.p[k], tx = (l.p[k + step][0] - x0) / d, tz = (l.p[k + step][1] - z0) / d;
      for (const side of [-1, 1]) edges.push({ l, tx, tz, x: x0 + tx * t * d - tz * side * l.hw * 1.03, z: z0 + tz * t * d + tx * side * l.hw * 1.03, y: l.y[k] + (l.y[k + step] - l.y[k]) * t });
    }
    for (const b of edges.filter((e) => e.l.id === a.walled[0])) {
      const c = edges.filter((e) => e.l !== b.l && !inWedge(a, e.x, e.z)).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0];
      if (!c) continue;
      const cross = b.tx * c.tz - b.tz * c.tx, t = Math.abs(cross) > .25 ? ((c.x - b.x) * c.tz - (c.z - b.z) * c.tx) / cross : 1, line = [b];
      if (t < 0 && t > -12) line.push({ x: b.x + b.tx * t, z: b.z + b.tz * t, y: (b.y + c.y) / 2 });
      line.push(c);
      for (let i = 1; i < line.length; i++) {
        const f = line[i - 1], h = line[i], L = Math.hypot(h.x - f.x, h.z - f.z) || 1, nx = -(h.z - f.z) / L, nz = (h.x - f.x) / L, C = tiles.get(f.x, f.z, 'conc'), g = tAt((f.x + h.x) / 2, (f.z + h.z) / 2) - .4;
        const P = (q, y, o) => [q.x + nx * o, y, q.z + nz * o];
        for (const o of [-.14, .14]) C.quad(P(f, g, o), P(h, g, o), P(h, h.y + .87, o), P(f, f.y + .87, o), [nx * o, 0, nz * o], null, wall);
        C.quad(P(f, f.y + .87, -.14), P(h, h.y + .87, -.14), P(h, h.y + .87, .14), P(f, f.y + .87, .14), up, null, wall);
      }
    }
    const [x, z, r] = a.island, S = tiles.get(x, z, 'setu'), y = corner(Math.round(x - a.x), Math.round(z - a.z)).y;
    for (let k = 0; k < 20; k++) {
      const t0 = k / 20 * Math.PI * 2, t1 = (k + 1) / 20 * Math.PI * 2, p = (t, m, h) => [x + Math.cos(t) * m, y + h, z + Math.sin(t) * m], c = k % 2 ? white : black;
      S.quad(p(t0, r, -.2), p(t1, r, -.2), p(t1, r, .19), p(t0, r, .19), [Math.cos(t0), 0, Math.sin(t0)], null, c);
      S.quad(p(t0, r, .19), p(t1, r, .19), p(t1, r - .2, .19), p(t0, r - .2, .19), up, null, c);
      S.quad([x, y + .24, z], p(t0, r - .2, .16), p(t1, r - .2, .16), p(t1, r - .2, .16), up, null, grass);
    }
  }
  return (x, z) => {
    for (const { a, laid } of sheets) {
      const u = x - a.x, v = z - a.z; if (Math.abs(u) > a.r + 1 || Math.abs(v) > a.r + 1) continue;
      const i = Math.floor(u), j = Math.floor(v), y = laid.get(i * 1000 + j); if (!y) continue;
      const f = u - i, g = v - j;
      return (y[0] * (1 - f) + y[1] * f) * (1 - g) + (y[3] * (1 - f) + y[2] * f) * g;
    }
    return null;
  };
}
