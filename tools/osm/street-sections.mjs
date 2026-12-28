// The real cross-section of the main roads, and the shift their mapped lines need so that it fits.
//   node tools/osm/street-sections.mjs [--dry]
// Reads tools/osm/street-widths-mapped.json (tools/osm/street-widths.py and the first aerial readings), writes
// assets/osm/city/street-widths.json (rows, and moves). Running it twice gives the same file.
// Then bake the surface again: node tools/osm/streetmesh.mjs --city
//
// Width is what a driver has: divider to kerb, with the flush edge where autos stop and people park. Read from public
// aerial pictures (Esri World Imagery, zoom 19, .27 m a pixel, mostly the clear one of November 2021), each road pulled
// straight with a metre scale on it; `cuts` are the single readings of one side in metres. The rows before this counted
// only the smooth lanes in the middle and came out 1.5 - 3 m short. Reading noise is about .7 m.
// OpenStreetMap maps a divided road as two lines, often closer together than the real carriageways. Where the two widths
// and the divider need more room than there is between the lines, both move apart by the same amount (moves, see
// settleStreet in src/realmap/network.js). Nothing moves where a bridge, a ramp or a link takes over.
// A road without a divider that runs too close along one row of houses moves away from it (`aside`). What still stands in
// it afterwards goes back with tools/osm/set-back-houses.mjs.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { ring, streetKey, linkStreetKey } from '../../src/realmap/data.js';
import { cityStreetProfile, streetWidthKey } from '../../src/realmap/network.js';

const osm = fileURLToPath(new URL('../../assets/osm/', import.meta.url)), file = osm + 'city/street-widths.json';
const read = (name) => JSON.parse(fs.readFileSync(osm + name + '.json'));

// name (or `at`: the end points of single ways), w: metres kerb to divider, or kerb to kerb without one; gap: divider;
// aside: may move off the houses; cuts: readings. A twin carriageway without a name takes the row of the one beside it.
export const SECTIONS = [
  { at: ['2411.2,-3519.9/3035.2,-5989.3', '3043.5,-5984.4/2958.5,-5035.7'], w: 6.6, gap: .9, cuts: [5.7, 5.5, 6, 6.8] },   // Digha: the narrowest part, stalls on both sides
  { at: ['2958.5,-5035.7/2419.2,-3515.0'], w: 7.4, gap: .9, cuts: [7.5, 6.8, 13.5, 6.5] },
  { at: ['2076.2,-3054.2/1178.3,-2130.7', '1174.9,-2137.9/2071.0,-3058.0'], w: 8, gap: 1.2, cuts: [9.5, 7.5, 9, 8.5, 6.5, 6.5] },
  { at: ['94.5,-159.0/30.1,213.0', '3047.9,-6308.6/3047.5,-6019.7'], w: 8, gap: 1, cuts: [8] },
  { name: /^Ashok Rajpath$/, two: true, below: 9, w: 9, cuts: [8.5, 15, 7.3] },
  { name: /^Patliputra Kurji Road$/, two: true, w: 10, cuts: [9.5, 11] },
  { name: /^Patliputra Kurji Road$/, w: 8, gap: .8, cuts: [8, 9.5, 5.5, 9.5] },
  { name: /^Boring Patliputra Road$|^Mall Road$/, w: 7.2, gap: .7, cuts: [7.5, 6, 5.8, 5.5, 7.5] },
  { name: /^Boring Road$/, w: 7.9, gap: .7, cuts: [10, 8, 8, 6.7, 8, 7, 7.5, 7.5, 7, 8.5, 7.5] },
  { name: /^(East|West) Boring Canal Road$/, w: 9.6, gap: 3, cuts: [10, 11, 9.5] },
  { at: ['-1748.1,-4262.2/-1573.3,-2509.7'], w: 11.2, gap: 1.6, cuts: [8.5, 13, 10.5, 16, 12] },   // Bailey Road, the zoo side
  { at: ['-1802.4,-3336.3/-1758.7,-4259.4'], w: 11.2, gap: 1.6, cuts: [15.5, 8.5, 10] },
  { at: ['-1585.2,-2499.8/-1802.4,-3327.4'], w: 9.8, gap: 1.2, cuts: [9, 10, 10] },
  { at: ['-1384.2,-7291.0/-1493.3,-6990.8'], w: 10, gap: 1.6, cuts: [10, 11] },
  { at: ['-1168.1,-1735.3/-997.7,-999.0'], w: 11.2, gap: 1.6, cuts: [13, 9.5, 11, 9.5] },
  { name: /^Bailey Road$/, w: 8.8, gap: 1, below: 10, cuts: [8.5, 9, 8.5, 9.5, 7.5, 8.2] },
  { name: /^Birchand Patel Path \(Gardner Road\)$/, w: 8.6, gap: 2, cuts: [10, 9, 9, 7.5, 7, 6, 7.5] },
  { name: /^Buddha Marg$/, w: 9.5, gap: 1.6, cuts: [9.5, 10, 10, 9.5, 8, 9, 9.5, 9.5] },
  { name: /^Fraser Road$/, w: 9.6, gap: 1.2, cuts: [10, 11, 9, 8, 8, 8] },
  { name: /^Fraser Road \(Mazrul/, two: true, w: 10, cuts: [] },
  { name: /^Fraser Road \(Mazrul/, w: 9.8, gap: 1.2, cuts: [10, 10, 11.5, 9, 9] },
  { name: /^Exhibition Road$/, w: 9.5, gap: 1, cuts: [9.5] },
  { name: /^Dak Bunglow Road$/, w: 6.9, gap: .8, cuts: [6.5, 5, 6.5, 4.5, 9.5, 8] },
  { name: /Gandhi Maidan Marg$/, w: 8.4, gap: 1, cuts: [8, 9, 6, 6.5] },
  { at: ['-798.1,1131.6/-1156.4,1003.6'], w: 6.4, gap: .6, cuts: [6, 5.7, 5.5] },   // Rajendra Path between the houses
  { at: ['-1160.2,997.9/-801.6,1126.0'], w: 6.4, gap: .6, cuts: [6, 5.7, 5.5] },
  { name: /^Rajendra Path$/, w: 8.4, gap: .8, cuts: [8, 9, 7.5, 9] },
  { name: /^Nala Road$/, two: true, w: 12, cuts: [12, 14, 11] },
  { name: /^Kankarbagh Main Road$/, w: 11, gap: 1, above: 8, narrow: 13, cuts: [12, 9, 8.5, 12, 13, 11, 8, 12, 11.5, 10, 9, 12] },
  { name: /^Kankarbagh Main Road$/, w: 9, gap: 1, cuts: [8.5, 9] },   // the ends, and the stretch under the deck
  { name: /^RK AVE$/, two: true, w: 11, cuts: [12, 15] },
  { name: /^RK AVE$/, w: 5.6, gap: .7, cuts: [] },
  { name: /^Bhootnath Road$/, w: 6.2, gap: .7, one: true, cuts: [6, 6] },
  { name: /^90 Feet Road$/, w: 8.4, gap: .9, cuts: [8.5, 7.5, 8, 8.5] },
  { name: /^Malahi Pakdi Road$/, w: 8.8, gap: .9, one: true, cuts: [9, 7.5] },
  { at: ['-3121.0,2775.9'], start: true, w: 10, cuts: [10.5, 9] },   // Kanti Factory Road, the wide half
  { name: /^Jagdeo Path$/, two: true, above: 2000, long: true, w: 9, cuts: [8.5, 10.5] },
  { name: /^Jagdeo Path$/, two: true, w: 6.5, aside: true, cuts: [6.5] },   // houses 2.6 m from the line on its right, 5 m and more on its left
  { name: /^Nehru Nagar$/, two: true, w: 7.6, cuts: [12, 7.5, 7] },
  { name: /^Ashok Raj Path$/, two: true, below: 7, w: 6.9, cuts: [7, 6, 6.5, 7, 6, 8] },   // the old city, from shop front to shop front
  { name: /^Sudarshan Path$/, two: true, w: 8, cuts: [9.5, 7] },
  { name: /^Serpentine Road$/, one: true, below: 7, cls: 1, w: 7.6, gap: 1, cuts: [7, 6.5, 9] },
  { name: /^Sahdeo Mahta Marg$/, one: true, w: 7.8, gap: 1.2, cuts: [7.5, 8, 7, 8, 7.5] },
  { name: /^AIIMS - DIGHA Service road$/i, w: 7.8, cuts: [8, 7.5] },
  { name: /^Chapra - Patna Highway$/, w: 8.6, gap: 1.2, cuts: [8, 8.5] },
];
// Divided roads without a row of their own. Class 0: the bypass and its like, two lanes of 3.5 m and a hard edge of 1.5 m on
// which lorries stand (7 - 7.5 m of lanes in ten cuts, the beaten edge beyond them 1.5 - 6 m wide). Class 1 and 2: the
// usual two lanes with the edge; 6.5 - 8.5 m in the eight cuts there are.
const OTHERS = [[8.8, 1.2], [8, 1], [7.2, .8]];
const MOST = 1.5;   // m: how far one carriageway may move
const SLOPE = 18;   // m of road for every metre of shift
const GENTLE = 60;   // the same for a road that moves by itself: nothing beside it hides the bend

const table = JSON.parse(fs.readFileSync(new URL('./street-widths-mapped.json', import.meta.url))), widths = table.widths;
const road = read('road'), links = road.links, linkKeys = new Set(links.map(linkStreetKey));
const rows = Object.assign(read('streets').s, read('city/street-replacements'))
  .concat(read('city/extra-streets'), read('city/osm-additions').streets, read('city/patna-streets').streets);
const ways = [], spot = (x, z) => Math.round(x * 10) + ':' + Math.round(z * 10);
const pins = new Set([spot(2071, -3058)]);   // Kurji Chowk is built round this node
for (const [cls, br, flat, name, , profile] of rows) {
  const pts = ring(flat);
  if (br || linkKeys.has(streetKey(flat))) { for (const p of pts) pins.add(spot(...p)); continue; }
  if (cls > 2 || pts.length < 2) continue;
  const key = streetWidthKey(pts), now = cityStreetProfile({ cls, pts, name }, widths, profile), s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  ways.push({ cls, pts, name: name || '', key, w: now[0], src: now[1], ow: now[2] || 0, fixed: !!now[3], s, len: s.at(-1) });
}
for (const l of links) for (let i = 0; i < l.p.length; i += 2) pins.add(spot(l.p[i], l.p[i + 1]));

// who runs beside whom: the nearest opposite carriageway at (x, z), as signed metres to the right of `way`
const C = 30, grid = new Map();
for (const w of ways) if (w.ow) for (let i = 1; i < w.pts.length; i++) {
  const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i], L = w.s[i] - w.s[i - 1];
  if (L < .1) continue;
  const row = { w, ax, az, tx: (bx - ax) / L, tz: (bz - az) / L, L };
  for (let gx = Math.floor((Math.min(ax, bx) - 26) / C); gx <= Math.floor((Math.max(ax, bx) + 26) / C); gx++)
    for (let gz = Math.floor((Math.min(az, bz) - 26) / C); gz <= Math.floor((Math.max(az, bz) + 26) / C); gz++) {
      const k = gx + ':' + gz; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(row);
    }
}
function beside(way, x, z, tx, tz) {
  let best = null;
  for (const o of grid.get(Math.floor(x / C) + ':' + Math.floor(z / C)) || []) {
    if (o.w === way || o.w.cls !== way.cls || (way.name && o.w.name && way.name !== o.w.name)) continue;
    if ((o.tx * tx + o.tz * tz) * way.ow * o.w.ow > -.94) continue;
    const along = (x - o.ax) * o.tx + (z - o.az) * o.tz;
    if (along < -.5 || along > o.L + .5) continue;
    const off = -tz * (o.ax + o.tx * along - x) + tx * (o.az + o.tz * along - z);
    // the other carriageway of a road with left-hand traffic is on the right of travel
    if (off * way.ow > 0 && (!best || Math.abs(off) < Math.abs(best.off))) best = { off, way: o.w };
  }
  return best;
}
const tangent = (w, i) => {
  const a = w.pts[Math.max(0, i - 1)], b = w.pts[Math.min(w.pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
};
for (const w of ways) {
  if (!w.ow) continue;
  const seen = new Map(), gaps = [];
  for (let i = 1; i < w.pts.length; i++) for (const f of [.25, .75]) {
    const L = w.s[i] - w.s[i - 1]; if (L < 2) continue;
    const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i], p = beside(w, ax + (bx - ax) * f, az + (bz - az) * f, (bx - ax) / L, (bz - az) / L);
    if (p) { seen.set(p.way, (seen.get(p.way) || 0) + L); gaps.push(Math.abs(p.off)); }
  }
  w.twin = [...seen].sort((a, b) => b[1] - a[1])[0]?.[0];
  w.apart = gaps.sort((a, b) => a - b)[gaps.length >> 1];
}

// ---------------------------------------------------------------- houses
// Wall lines of the mapped footprints. A width that was only assumed, and any shift, stops short of them.
const CLEAR = .5, walls = new Map();
{
  const raw = gunzipSync(fs.readFileSync(new URL('../../assets/osm/city/map-footprints.bin.gz', import.meta.url))), d = new Int16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  for (let i = 0; i < d.length;) {
    const x0 = d[i] * 500, z0 = d[i + 1] * 500; let left = d[i + 2]; i += 3;
    for (; left--;) {
      const n = d[i++], p = Array.from({ length: n }, (_, k) => [x0 + d[i + 2 * k] / 10, z0 + d[i + 2 * k + 1] / 10]); i += 2 * n;
      p.forEach((a, k) => {
        const b = p[(k + 1) % n], len = Math.hypot(b[0] - a[0], b[1] - a[1]), seen = new Set();
        for (let t = 0; t <= len; t += 5) { const u = t / (len || 1), key = Math.floor((a[0] + (b[0] - a[0]) * u) / 10) + ':' + Math.floor((a[1] + (b[1] - a[1]) * u) / 10); if (!seen.has(key)) { seen.add(key); if (!walls.has(key)) walls.set(key, []); walls.get(key).push([...a, ...b]); } }
      });
    }
  }
}
// metres to the first wall from (x, z) towards (dx, dz), up to 9
function wallAt(x, z, dx, dz) {
  let best = 9;
  for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const [ax, az, bx, bz] of walls.get((Math.floor(x / 10) + i) + ':' + (Math.floor(z / 10) + j)) || []) {
    const ex = bx - ax, ez = bz - az, D = dx * ez - dz * ex; if (Math.abs(D) < 1e-6) continue;
    const t = ((ax - x) * ez - (az - z) * ex) / D, u = ((ax - x) * dz - (az - z) * dx) / D;
    if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
  }
  return best;
}
// every 4 m of a way: [metres along, room on the left of the line, room on the right]
const roomOf = (w, step = 4) => {
  const out = [];
  for (let i = 1; i < w.pts.length; i++) {
    const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i], L = w.s[i] - w.s[i - 1]; if (L < .5) continue;
    const tx = (bx - ax) / L, tz = (bz - az) / L;
    for (let t = Math.min(step / 2, L / 2); t < L; t += step) { const x = ax + tx * t, z = az + tz * t; out.push([w.s[i - 1] + t, wallAt(x, z, tz, -tx), wallAt(x, z, -tz, tx)]); }
  }
  return out;
};

// ---------------------------------------------------------------- widths
const rule = (w) => SECTIONS.find((r) => {
  if (r.at) return r.at.some((k) => (r.start ? w.key.startsWith(k) : w.key === k));
  return r.name.test(w.name) && (!r.two || !w.ow) && (!r.one || w.ow) && (r.cls === undefined || r.cls === w.cls) && (r.below === undefined || w.w < r.below)
    && (r.above === undefined || (r.long ? w.len : w.w) > r.above) && (r.narrow === undefined || (w.apart || 0) < r.narrow);
});
for (const w of ways) if (!w.fixed) w.rule = rule(w);
for (const w of ways) if (!w.fixed && !w.rule && !w.name && w.ow && w.twin?.rule && w.twin.ow) w.rule = w.twin.rule;
const report = [];
for (const w of ways) {
  if (w.fixed || /flyover|bridge|underpass|roundabout|setu|chowk/i.test(w.name)) continue;
  let to = w.rule?.w, src = w.rule?.cuts?.length ? 'measured:aerial' : 'section';
  if (!w.rule && w.ow && w.len > 40 && w.src !== 'measured:aerial' && !/^NH/.test(w.name)) { const near = Math.min(...roomOf(w).map(([, l, r]) => Math.min(l, r))); to = Math.max(w.w, Math.min(OTHERS[w.cls][0], Math.floor((near - .3) * 20) / 10)); src = 'section'; }
  if (!to || to === w.w && w.src === src) continue;
  report.push([w.name || '(no name)', w.cls, Math.round(w.len), w.w, to]);
  w.w = to; w.src = src;
  widths[w.key] = [to, src, w.ow, ...(widths[w.key]?.slice(3) || [])];
}

// ---------------------------------------------------------------- shifts
for (const w of ways) {
  w.v = w.pts.map(() => 0);
  if (!w.ow || w.fixed) continue;
  const gap = (w.rule || w.twin?.rule)?.gap ?? OTHERS[w.cls][1], need = w.pts.map(() => null);
  const ask = (i, x, z, tx, tz) => {
    const p = beside(w, x, z, tx, tz); if (!p || p.way.fixed) return;
    const room = (w.w + p.way.w) / 2 + gap, d = Math.abs(p.off);
    // where the two run together into one road there is nothing to part
    need[i] = Math.max(need[i] ?? 0, d < room * .5 ? 0 : Math.min(MOST, Math.max(0, (room - d) / 2)));
  };
  for (let i = 0; i < w.pts.length; i++) ask(i, ...w.pts[i], ...tangent(w, i));
  for (let i = 1; i < w.pts.length; i++) {
    const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i], L = w.s[i] - w.s[i - 1];
    if (L < 8) continue;
    for (const f of [.3, .7]) ask(f < .5 ? i - 1 : i, ax + (bx - ax) * f, az + (bz - az) * f, (bx - ax) / L, (bz - az) / L);
  }
  w.need = need;
  w.free = roomOf(w).map(([d, l, r]) => [d, Math.max(0, (w.ow > 0 ? l : r) - w.w / 2 - CLEAR)]);   // on the outside, where it moves to
  w.v = need.map((n, i) => n ?? Math.max(0, ...need.map((m, k) => (m ? m - Math.abs(w.s[i] - w.s[k]) / SLOPE : 0))));
}
// away from the houses on one side: metres to the left of the line's own direction, the larger need of a stretch wins
for (const w of ways) if (w.rule?.aside && !w.ow && !w.fixed) {
  const need = w.pts.map(() => 0), more = (i, by) => { if (Math.abs(by) > Math.abs(need[i])) need[i] = by; };
  for (const [d, l, r] of roomOf(w, 1)) {
    const by = Math.min(MOST, Math.max(0, w.w / 2 + CLEAR - Math.min(l, r))) * (r < l ? 1 : -1);
    let i = 1; while (i < w.s.length - 1 && w.s[i] < d) i++;
    more(i - 1, by); more(i, by);
  }
  const reach = (sign) => need.map((_, i) => Math.max(0, ...need.map((m, k) => m * sign - Math.abs(w.s[i] - w.s[k]) / GENTLE)));
  const left = reach(1), right = reach(-1);
  w.aside = need.map((_, i) => left[i] - right[i]);
}
const at = new Map();
for (const w of ways) w.pts.forEach((p, i) => { if (w.ow && !w.fixed) { const k = spot(...p); if (!at.has(k)) at.set(k, []); at.get(k).push([w, i]); } });
for (let round = 0; round < 6; round++) {
  // carriageways that go on into one another agree on the shift where they meet; at a pin there is none
  for (const [k, list] of at) {
    const v = pins.has(k) ? 0 : list.reduce((m, [w, i]) => m + w.v[i], 0) / list.length;
    for (const [w, i] of list) w.v[i] = v;
  }
  for (const w of ways) {
    for (const [d, free] of w.free || []) if (free < MOST) { let i = 1; while (i < w.s.length - 1 && w.s[i] < d) i++; w.v[i] = Math.min(w.v[i], free); w.v[i - 1] = Math.min(w.v[i - 1], free); }
    for (let i = 1; i < w.v.length; i++) w.v[i] = Math.min(w.v[i], w.v[i - 1] + (w.s[i] - w.s[i - 1]) / SLOPE);
    for (let i = w.v.length - 2; i >= 0; i--) w.v[i] = Math.min(w.v[i], w.v[i + 1] + (w.s[i + 1] - w.s[i]) / SLOPE);
  }
}
const moves = [];
for (const [k, list] of at) {
  if (pins.has(k)) continue;
  let dx = 0, dz = 0;
  for (const [w, i] of list) { const [tx, tz] = tangent(w, i), out = -w.ow * w.v[i]; dx += -tz * out; dz += tx * out; }   // to the left of travel
  dx = Math.round(dx / list.length * 10); dz = Math.round(dz / list.length * 10);
  if (dx || dz) { const [x, z] = k.split(':').map(Number); moves.push(x, z, dx, dz); }
}
for (const w of ways) if (w.aside) w.pts.forEach((p, i) => {
  const k = spot(...p), [tx, tz] = tangent(w, i), dx = Math.round(tz * w.aside[i] * 10), dz = Math.round(-tx * w.aside[i] * 10);
  if (!pins.has(k) && !at.has(k) && (dx || dz)) moves.push(...k.split(':').map(Number), dx, dz);
});
widths.moves = moves;
const total = {};
for (const [n, c, len, a, b] of report) { const o = total[n + ' c' + c] ??= { len: 0, from: new Set(), to: new Set() }; o.len += len; o.from.add(a); o.to.add(b); }
for (const [n, o] of Object.entries(total).sort((a, b) => b[1].len - a[1].len)) console.log(n, o.len + ' m', [...o.from].join('/'), '->', [...o.to].join('/'));
const shift = ways.flatMap((w) => w.v.filter((v) => v > .05)).sort((a, b) => a - b);
console.log(report.length, 'ways changed;', moves.length / 4, 'vertices moved, median', shift[shift.length >> 1]?.toFixed(2), 'most', shift.at(-1)?.toFixed(2), 'm');
if (!process.argv.includes('--dry')) {
  table.src = 'OpenStreetMap contributors, ODbL 1.0 (lanes / width tags); measured:aerial and section rows and moves: tools/osm/street-sections.mjs, read from public aerial pictures, +/- 1 m';
  fs.writeFileSync(file, JSON.stringify(table));
}
