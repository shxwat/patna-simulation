// Set the houses along one road back to its kerb, after the road got wider or moved (street-sections.mjs).
//   node tools/osm/set-back-houses.mjs "<street name>" [--dry]     then: node tools/osm/map-footprints.mjs --map-only
// tidy-city-buildings.mjs does this for the whole city and rewrites every district. This one touches the named road only:
//   - a footprint within .4 m of the carriageway moves straight back off it, up to 3 m, and keeps its shape; where another
//     house or a street is in the way its front is cut instead
//   - its far boxes move with it; far boxes and clusters that reach onto the carriageway are drawn in or split
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ring } from '../../src/realmap/data.js';
import { cityStreetProfile, streetWidth } from '../../src/realmap/network.js';
import { areaOf, boxOf, cellsOf, clipHalfPlane, inside } from './city-geometry.js';

const NAME = process.argv[2], dry = process.argv.includes('--dry');
if (!NAME || NAME.startsWith('--')) throw Error('Name the street');
const CLEAR = .4, MOST = 3, NEAR = 30;
const osm = fileURLToPath(new URL('../../assets/osm/', import.meta.url)), out = osm + 'city/buildings/';
const read = (name) => JSON.parse(fs.readFileSync(osm + name + '.json')), unpack = (file) => gunzipSync(fs.readFileSync(file));
const pack = (stem, bytes) => {
  const bin = gzipSync(bytes, { level: 9 }), name = stem + '_' + createHash('sha256').update(bin).digest('hex').slice(0, 12) + '.gz';
  if (!dry) fs.writeFileSync(out + name, bin);
  return name;
};

// the streets as the game decodes them
const widths = read('city/street-widths').widths, streets = [];
for (const [cls, br, flat, name, , profile] of Object.assign(read('streets').s, read('city/street-replacements'))
  .concat(read('city/extra-streets'), read('city/osm-additions').streets, read('city/patna-streets').streets)) {
  if (br) continue;
  const s = { cls, name, pts: ring(flat) }; s.w = cityStreetProfile(s, widths, profile)?.[0]; s.half = streetWidth(s) / 2;
  if (s.pts.length > 1) streets.push(s);
}
const road = streets.filter((s) => s.name === NAME);
if (!road.length) throw Error('No street of that name: ' + NAME);
const segments = (list) => list.flatMap((s) => s.pts.slice(1).map((b, i) => ({ s, ax: s.pts[i][0], az: s.pts[i][1], bx: b[0], bz: b[1], half: s.half })));
const own = segments(road), reach = NEAR + Math.max(...road.map((s) => s.half));
const beside = (b, pad) => own.some((g) => b[2] > Math.min(g.ax, g.bx) - pad && b[0] < Math.max(g.ax, g.bx) + pad && b[3] > Math.min(g.az, g.bz) - pad && b[1] < Math.max(g.az, g.bz) + pad);
const around = segments(streets).filter((g) => beside([Math.min(g.ax, g.bx), Math.min(g.az, g.bz), Math.max(g.ax, g.bx), Math.max(g.az, g.bz)], reach));

const segToSeg = (a, b, c, d) => {
  const X = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  if (X(a, b, c) * X(a, b, d) < 0 && X(c, d, a) * X(c, d, b) < 0) return 0;
  const from = (p, q, r) => { const dx = r[0] - q[0], dz = r[1] - q[1], t = Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - q[0] - dx * t, p[1] - q[1] - dz * t); };
  return Math.min(from(a, c, d), from(b, c, d), from(c, a, b), from(d, a, b));
};
// metres between a carriageway segment's kerb and an outline (negative: on the carriageway)
const gap = (pts, g) => {
  const a = [g.ax, g.az], b = [g.bx, g.bz];
  if (inside(pts, ...a) || inside(pts, ...b)) return -g.half;
  return Math.min(...pts.map((p, i) => segToSeg(p, pts[(i + 1) % pts.length], a, b))) - g.half;
};
const worst = (pts, list) => { const q = boxOf(pts); let m = 99, at = null; for (const g of list) { if (Math.min(g.ax, g.bx) > q[2] + 8 || Math.max(g.ax, g.bx) < q[0] - 8 || Math.min(g.az, g.bz) > q[3] + 8 || Math.max(g.az, g.bz) < q[1] - 8) continue; const d = gap(pts, g); if (d < m) { m = d; at = g; } } return [m, at]; };
const shared = (pts, other) => { const c = cellsOf(pts); let n = 0; for (let k = 0; k < c.length; k += 2) if (inside(other, (c[k] + .5) * .5, (c[k + 1] + .5) * .5)) n++; return n * .25; };

// ---------------------------------------------------------------- houses
const city = JSON.parse(fs.readFileSync(out + 'index.json')), tiles = new Map();
for (const t of read('chunks/index').tiles) if (t.buildings) tiles.set(t.x + ':' + t.z, { x: t.x, z: t.z, file: osm + 'chunks/' + t.buildings });
for (const t of city.tiles) tiles.set(t.x + ':' + t.z, t.buildings ? { x: t.x, z: t.z, file: out + t.buildings, own: t } : null);
const houses = [];
for (const [key, t] of tiles) {
  if (!t || !beside([t.x * 500, t.z * 500, t.x * 500 + 500, t.z * 500 + 500], reach)) { tiles.delete(key); continue; }
  t.rows = JSON.parse(unpack(t.file));
  t.rows.forEach((b, i) => { if (beside(boxOf(b.pts), reach)) houses.push({ b, t, i }); });
}
const moved = [], round = (v) => Math.round(v * 100) / 100;
for (const h of houses) {
  const from = h.b.pts, [d, g] = worst(from, own);
  if (d >= CLEAR - .05) continue;
  if (h.b.name || h.b.landmark) { console.log('left alone:', h.b.name || h.b.landmark, 'at', from[0], 'gap', d.toFixed(2)); continue; }
  const L = Math.hypot(g.bx - g.ax, g.bz - g.az), c = from.reduce(([x, z], p) => [x + p[0] / from.length, z + p[1] / from.length], [0, 0]);
  let nx = -(g.bz - g.az) / L, nz = (g.bx - g.ax) / L;
  if ((c[0] - g.ax) * nx + (c[1] - g.az) * nz < 0) { nx = -nx; nz = -nz; }
  const others = houses.filter((o) => o !== h), before = others.map((o) => shared(from, o.b.pts)), streetsNear = around.filter((q) => q.s.name !== NAME), room = worst(from, streetsNear)[0];
  let to = null, how = 'moved';
  for (let m = .1; m <= MOST && !to; m += .05) {
    const pts = from.map(([x, z]) => [round(x + nx * m), round(z + nz * m)]);
    if (worst(pts, own)[0] < CLEAR) continue;
    // no worse than it was for the neighbours and the lanes
    if (worst(pts, streetsNear)[0] >= Math.min(room, CLEAR) - .05 && others.every((o, k) => shared(pts, o.b.pts) <= before[k] + .5)) to = { pts, dx: nx * m, dz: nz * m };
    else break;
  }
  if (!to) {
    let pts = from; how = 'cut';
    for (let k = 0; k < 4 && pts.length > 2; k++) {
      const [e, q] = worst(pts, own); if (e >= CLEAR - .05) break;
      const l = Math.hypot(q.bx - q.ax, q.bz - q.az); let ux = -(q.bz - q.az) / l, uz = (q.bx - q.ax) / l;
      if ((c[0] - q.ax) * ux + (c[1] - q.az) * uz < 0) { ux = -ux; uz = -uz; }
      pts = clipHalfPlane(pts, q.ax + ux * (q.half + CLEAR), q.az + uz * (q.half + CLEAR), ux, uz);
    }
    if (pts.length < 3 || areaOf(pts) < areaOf(from) * .5) { console.log('no room for the house at', from[0]); process.exitCode = 1; continue; }
    to = { pts, dx: 0, dz: 0 };
  }
  h.b.pts = to.pts; if (h.b.spec) h.b.spec.area = round(areaOf(to.pts));
  h.t.dirty = true; moved.push({ ...h, from: boxOf(from), ...to });
  console.log(how, h.t.x + ':' + h.t.z, '#' + h.i, 'gap', d.toFixed(2), '->', worst(to.pts, own)[0].toFixed(2), 'by', to.dx.toFixed(2), to.dz.toFixed(2), 'area', areaOf(from).toFixed(0), '->', areaOf(to.pts).toFixed(0));
}
const info = JSON.parse(unpack(out + city.city));
for (const m of moved) for (const [x, z] of [...info.signs.map((s) => [s.x, s.z]), ...info.tanks.map((t) => [t[0], t[2]])])
  if (x > m.from[0] - .5 && x < m.from[2] + .5 && z > m.from[1] - .5 && z < m.from[3] + .5) { console.log('a sign or a tank stands at the old place', x, z); process.exitCode = 1; }

// ---------------------------------------------------------------- far boxes
const boxRing = ([x0, z0, x1, z1]) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], EDGE = .1;
const onRoad = (q) => beside(q, 6) && worst(boxRing(q), own)[0] < EDGE;
const rowsOf = (bytes) => Array.from({ length: bytes.length / 24 }, (_, i) => Array.from({ length: 6 }, (_, k) => bytes.readInt32LE(i * 24 + k * 4)));
const metres = (r) => r.slice(0, 4).map((v) => v / 10), idOf = (t) => (t.x << 16) | (t.z & 65535);
const overview = rowsOf(unpack(out + city.overview)), counts = { boxesMoved: 0, boxesDrawnIn: 0, boxesGone: 0, clustersSplit: 0 };
const touched = [];   // boxes as they were, to find their clusters
for (const m of moved) for (const r of overview) {
  const q = metres(r); if (r[5] !== idOf(m.t) || Math.abs(r[4] - m.b.h * 10) > .6 || q[0] < m.from[0] - .1 || q[1] < m.from[1] - .1 || q[2] > m.from[2] + .1 || q[3] > m.from[3] + .1) continue;
  touched.push([r[5], ...q]);
  if (m.dx || m.dz) { [m.dx, m.dz, m.dx, m.dz].forEach((v, k) => { r[k] = Math.round((q[k] + v) * 10); }); counts.boxesMoved++; }
}
for (const r of overview) {
  const q = metres(r); if (!onRoad(q)) continue;
  const cx = (q[0] + q[2]) / 2, cz = (q[1] + q[3]) / 2; touched.push([r[5], ...q]);
  // the least that can come off one side, else drawn in all round
  let best = null;
  for (let k = 0; k < 4; k++) for (let by = .1; by < Math.min(4, (q[(k + 2) % 4] - q[k]) * (k < 2 ? 1 : -1) * .5); by += .1) {
    const p = q.slice(); p[k] += k < 2 ? by : -by;
    if (!onRoad(p)) { const left = (p[2] - p[0]) * (p[3] - p[1]); if (!best || left > best.left) best = { p, left }; break; }
  }
  for (const s of best ? [] : [.85, .7, .55, .4, .25]) { const p = [cx - (cx - q[0]) * s, cz - (cz - q[1]) * s, cx + (q[2] - cx) * s, cz + (q[3] - cz) * s]; if (!onRoad(p)) { best = { p }; break; } }
  if (best) { best.p.forEach((v, k) => { r[k] = Math.round(v * 10); }); counts.boxesDrawnIn++; } else { r[4] = -1; counts.boxesGone++; }
}
const boxes = overview.filter((r) => r[4] !== -1), clusters = [];
for (const c of rowsOf(unpack(out + city.clusters))) {
  const q = metres(c), had = touched.some(([id, x0, z0, x1, z1]) => id === c[5] && x0 > q[0] - .15 && z0 > q[1] - .15 && x1 < q[2] + .15 && z1 < q[3] + .15);
  if (!had && !onRoad(q)) { clusters.push(c); continue; }
  // the boxes it stood for, put together again as far as the road lets them
  const cx = (r) => [(r[0] + r[2]) / 20, (r[1] + r[3]) / 20], members = boxes.filter((r) => { const [x, z] = cx(r); return r[5] === c[5] && r[4] <= c[4] && x > q[0] && x < q[2] && z > q[1] && z < q[3]; });
  const merged = [];
  for (const b of members.sort((p, r) => p[0] - r[0] || p[1] - r[1])) {
    const into = merged.find((m) => !onRoad(metres([Math.min(m[0], b[0]), Math.min(m[1], b[1]), Math.max(m[2], b[2]), Math.max(m[3], b[3])])));
    if (into) { into[0] = Math.min(into[0], b[0]); into[1] = Math.min(into[1], b[1]); into[2] = Math.max(into[2], b[2]); into[3] = Math.max(into[3], b[3]); into[4] = Math.max(into[4], b[4]); } else merged.push(b.slice());
  }
  clusters.push(...merged); counts.clustersSplit++;
}
const bytesOf = (rows) => Buffer.from(Int32Array.from(rows.flat()).buffer), old = [];
for (const t of tiles.values()) if (t.dirty) {
  const name = pack('city_' + t.x + '_' + t.z, JSON.stringify(t.rows));
  if (t.own) { old.push(t.own.buildings); t.own.buildings = name; } else city.tiles.push({ x: t.x, z: t.z, buildings: name, error: 8 });
}
if (Object.values(counts).some(Boolean)) {
  old.push(city.overview, city.clusters);
  city.overview = pack('overview', bytesOf(boxes)); city.clusters = pack('clusters', bytesOf(clusters));
  if (!dry) fs.writeFileSync(out + 'index.json.tmp', JSON.stringify(city));
  if (!dry) fs.renameSync(out + 'index.json.tmp', out + 'index.json');
  const live = new Set([city.overview, city.clusters, ...city.tiles.map((t) => t.buildings)]);
  if (!dry) for (const f of old) if (!live.has(f)) fs.rmSync(path.join(out, f), { force: true });
}
console.log(moved.length, 'houses set back', JSON.stringify(counts), dry ? '(dry)' : '');
