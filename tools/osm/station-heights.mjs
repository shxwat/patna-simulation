// Heights of the station flyovers where two of them share ground.
//   node tools/osm/station-heights.mjs      after build-location.mjs and mithapur-ramp.mjs
// The bake gives a slip road a straight line from the street to the deck it joins. Beside that deck it then ran for up to
// seventy metres below the deck's own edge, and cars drove through the slab. A slip road is on the deck's level for as
// long as it lies within the deck's width, and goes down from there. The new flyover to Mithapur joins neither of the two
// ramps it runs over: it goes over them with room for a bus. Changes assets/locations/patna-junction/map.json,
// once: it works from the heights of the bake.
import fs from 'node:fs';
import { STREET_WIDTHS } from '../../src/realmap/network.js';

const FILE = process.argv[2] || 'assets/locations/patna-junction/map.json', map = JSON.parse(fs.readFileSync(FILE));
if (map.meta.heights) throw Error('The heights in ' + FILE + ' are done. Start from build-location.mjs and mithapur-ramp.mjs.');
map.meta.heights = 'station-heights.mjs';
const GRADE = .07, STEEP = .1, GIRDER = 1.46, CAR = 2.45, BUS = 4.5, STEP = 6;
const OVER = [1499227493, 1499227494, 1499227501], BELOW = [691681571, 746876492];
// OSM has no width for any of them. By its class a one-way deck of two lanes came out 13.6 m wide, five metres more than
// two lanes with their kerbs and parapets need, and lay over the slip roads and streets that run beside it.
const ONE = 8.4, TWO = 9.4;
map.streets.forEach((row, k) => {
  if (!map.streetY[k] || row[5] || row[0] > 2 || !(row[1] || map.oneway[k])) return;
  row[3] ||= ''; row[4] ??= null; row[5] = [map.oneway[k] ? ONE : TWO, 'estimated:link', ...(map.oneway[k] ? [1] : [])];
});

const nodes = new Map(), ways = [];
const vertex = (x, z, y) => { const k = x + ':' + z; if (!nodes.has(k)) nodes.set(k, { x, z, y, was: y, to: [] }); return nodes.get(k); };
map.streets.forEach((row, k) => {
  if (!map.streetY[k]) return;
  let x = 0, z = 0; const pts = [], flat = row[2];
  for (let i = 0; i < flat.length; i += 2) pts.push([x += flat[i], z += flat[i + 1], map.streetY[k][i / 2] / 100]);
  const v = [vertex(...pts[0])];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az, ay] = pts[i - 1], [bx, bz, by] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 10 / STEP));
    for (let j = 1; j <= n; j++) { const t = j / n, last = j === n; const q = vertex(last ? bx : Math.round(ax + (bx - ax) * t), last ? bz : Math.round(az + (bz - az) * t), ay + (by - ay) * t); if (!last) q.extra = true; v.push(q); }
  }
  for (let i = 1; i < v.length; i++) { const d = Math.hypot(v[i].x - v[i - 1].x, v[i].z - v[i - 1].z) / 10; if (d) { v[i].to.push([v[i - 1], d]); v[i - 1].to.push([v[i], d]); } }
  ways.push({ k, id: map.streetIds[k], br: row[1], v, hw: row[5] ? row[5][0] / 2 : STREET_WIDTHS[row[0]] / 2 * (map.oneway[k] ? .8 : 1) });
});
// The road of way o beside (x, z): its height there, or null outside its width and `more`.
const deck = (o, q, more) => {
  let best = o.hw + more, h = null;
  for (let i = 1; i < o.v.length; i++) {
    const a = o.v[i - 1], b = o.v[i], dx = b.x - a.x, dz = b.z - a.z, t = ((q.x - a.x) * dx + (q.z - a.z) * dz) / (dx * dx + dz * dz || 1);
    if (t < 0 || t > 1) continue;
    const d = Math.hypot(q.x - a.x - dx * t, q.z - a.z - dz * t) / 10;
    if (d < best) { best = d; h = a.y + (b.y - a.y) * t; }
  }
  return h;
};
// Lifts a place to a height, and the road on both sides of it as far as the slope needs. The street stays where it is.
const ground = new Map();
{ const queue = [...nodes.values()].filter((q) => q.was < .02); for (const q of queue) ground.set(q, 0);
  while (queue.length) { const q = queue.shift(), d = ground.get(q); for (const [n, L] of q.to) if (d + L < (ground.get(n) ?? Infinity) - 1e-6) { ground.set(n, d + L); queue.push(n); } } }
const lift = (q, y, only) => {
  const queue = [[q, y]];
  while (queue.length) {
    const [n, h] = queue.shift(), top = Math.min(h, (ground.get(n) ?? Infinity) * STEEP, roof.get(n) ?? Infinity);
    if (top <= n.y + .005 || (only && !only.has(n))) continue;
    n.y = top;
    for (const [m, L] of n.to) queue.push([m, top - L * GRADE]);
  }
};
// Two ways that cross with room for a car keep it: the lower one may not be lifted into the girders.
const roof = new Map();
for (const s of ways) for (const o of ways) {
  if (o === s || !o.br) continue;
  const under = s.v.map((q) => [q, deck(o, q, .9)]).filter(([q, h]) => h !== null && q.y > .02 && h - q.y > .3);
  if (under.length && under.every(([q, h]) => h - q.y > CAR + GIRDER)) for (const [q, h] of under) roof.set(q, Math.min(roof.get(q) ?? Infinity, h - CAR - GIRDER - .02));
}
for (const queue = [...roof.keys()]; queue.length;) { const q = queue.shift(), h = roof.get(q); for (const [n, L] of q.to) if (h + L * STEEP < (roof.get(n) ?? 9) - 1e-6 && n.was < h + L * STEEP) { roof.set(n, h + L * STEEP); queue.push(n); } }
const byId = (id) => ways.find((w) => w.id === id);
for (let pass = 0; pass < 3; pass++) for (const o of OVER.map(byId)) for (const s of BELOW.map(byId)) for (const q of s.v) {
  if (deck(o, q, 3.4) === null) continue;
  const near = o.v.reduce((a, b) => (Math.hypot(a.x - q.x, a.z - q.z) < Math.hypot(b.x - q.x, b.z - q.z) ? a : b));
  if (Math.hypot(near.x - q.x, near.z - q.z) / 10 < o.hw + 6) lift(near, q.y + BUS + GIRDER + .06);
}
const pinned = new Set([...OVER, ...BELOW]);
let left = [];
for (let pass = 0; pass < 40; pass++) {
  let moved = 0; left = [];
  for (const s of ways) for (const q of s.v) {
    if (q.y < .15) continue;
    for (const o of ways) {
      if (o === s || (pinned.has(s.id) && pinned.has(o.id))) continue;
      const h = deck(o, q, .9);
      if (h === null || h - q.y < .3 || h - q.y > CAR + (o.br ? GIRDER : 0)) continue;
      const before = q.y; lift(q, h);
      if (q.y > before + .01) moved++;
      if (h - q.y > .5) left.push([s.id, 'under', o.id, 'by', (h - q.y).toFixed(2), 'at', q.x / 10, q.z / 10].join(' '));
    }
  }
  if (!moved) break;
}
let changed = 0, most = 0;
for (const w of ways) {
  // Only what is needed to draw the new profile is added to the way.
  const keep = w.v.filter((q, i) => {
    if (!q.extra) return true;
    const a = w.v[i - 1], b = w.v[i + 1], L = Math.hypot(q.x - a.x, q.z - a.z), R = Math.hypot(b.x - q.x, b.z - q.z);
    return Math.abs(q.y - (a.y * R + b.y * L) / (L + R)) > .02;
  });
  if (w.v.every((q) => Math.abs(q.y - q.was) < .02)) continue;
  changed++;
  let x = 0, z = 0;
  map.streets[w.k][2] = keep.flatMap((q) => { const d = [q.x - x, q.z - z]; x = q.x; z = q.z; return d; });
  map.streetY[w.k] = keep.map((q) => Math.round(q.y * 100));
  most = Math.max(most, ...w.v.map((q) => q.y - q.was));
  if (process.env.LIST) console.log(w.id, 'raised up to', Math.max(...w.v.map((q) => q.y - q.was)).toFixed(2), 'top', Math.max(...w.v.map((q) => q.y)).toFixed(2), 'steepest', Math.max(...w.v.slice(1).map((q, i) => Math.abs(q.y - w.v[i].y) / (Math.hypot(q.x - w.v[i].x, q.z - w.v[i].z) / 10 || 1))).toFixed(3));
}
fs.writeFileSync(FILE, JSON.stringify(map));
console.log(changed, 'ways changed, up to', most.toFixed(2), 'm; left:', left.length); for (const l of new Set(left)) console.log(' ', l);
