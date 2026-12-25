// The slip roads between Ashok Rajpath at Digha Thana and the embankment roads to JP Setu and Marine Drive:
//   node tools/osm/digha-links.mjs [--dry]      (run it after topology.mjs and patna-streets.py; running it twice changes nothing)
// Writes assets/osm/road.json (links) and assets/osm/city/patna-streets.json (the two street rows, cut where the ramps begin).
//
// verified: the ways, their one-way directions and the nodes at their ends (OSM 1013473987, ..88, ..89, ..92, 1255162767, ..68,
//   748845458, data of 25 Dec 2026); the line and the 6 - 7 m of asphalt of the way up and the 8 m of the Patli Path bridge
//   (aerial picture of 3 March 2026, good to about 1 m along this road); both slip roads and the four AIIMS roads they
//   join stand on earth here, the decks on piers begin at x 3223; the Patli Path bridge crosses over the road to the Setu;
//   no divider on Ashok Rajpath at the foot of the way up.
// approx: every height. No survey is open, so the ramps run evenly from the street to the embankment (5 % up, 4 % down) and keep
//   the level of the road they leave until they are clear of its kerb. The way down is 6.5 m wide like the way up.
//   The small bridge over the canal (..88) is part of the ramp: the game has no canal there.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OSM = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/osm');
const read = (f) => JSON.parse(fs.readFileSync(path.join(OSM, f), 'utf8'));
const road = read('road.json'), city = read('city/patna-streets.json');
const STREET = -10;                                       // the plain at Digha in the game, metres below Marine Drive
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100;

const chain = (p) => { const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return s; };
// a smooth line through the mapped points, a vertex every `step` metres and one on every kept point
function smooth(p, step, keep = () => false) {
  const out = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    const L = Math.hypot(c[0] - b[0], c[1] - b[1]), n = Math.max(1, Math.round(L / step));
    const la = Math.hypot(b[0] - a[0], b[1] - a[1]) || L, ld = Math.hypot(d[0] - c[0], d[1] - c[1]) || L;
    // tangents by the lengths of the neighbours, so a short piece beside a long one does not swing out
    const m = (q, k, r, u, v) => (((r[k] - q[k]) / (u + v)) || 0) * L;
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => (2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m(a, k, c, la, L) + (3 * t2 - 2 * t3) * c[k] + (t3 - t2) * m(b, k, d, L, ld)).concat(j === 0 ? i : -1));
    }
  }
  out.push([...p.at(-1), p.length - 1]);
  return out.filter((q, i) => i === 0 || i === out.length - 1 || q[2] < 0 || keep(q[2]) || Math.hypot(q[0] - out[i - 1][0], q[1] - out[i - 1][1]) > 1.5);
}
// straight grades between [s, y] points with a parabola of length `ease` over every break
function grades(points, ease) {
  const straight = (s) => { let i = 1; while (i < points.length - 1 && points[i][0] < s) i++; const [a, ya] = points[i - 1], [b, yb] = points[i]; return ya + (yb - ya) * Math.min(1, Math.max(0, (s - a) / (b - a))); };
  return (s) => { let sum = 0; for (let k = -10; k <= 10; k++) sum += straight(s + k / 20 * ease); return sum / 21; };
}
const lineOf = (id) => { const l = road.links.find((l) => l.id === id), p = []; for (let i = 0; i < l.p.length; i += 2) p.push([l.p[i], l.p[i + 1]]); return p; };
const away = (p, line) => Math.min(...line.slice(1).map((b, i) => {
  const a = line[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t);
}));
const put = (link) => { const i = road.links.findIndex((l) => l.id === link.id); if (i < 0) road.links.push(link); else road.links[i] = link; };
const report = (id, p, y) => { const s = chain(p); let g = 0; for (let i = 1; i < p.length; i++) g = Math.max(g, Math.abs((y[i] - y[i - 1]) / (s[i] - s[i - 1]))); console.log(id, Math.round(s.at(-1)) + ' m', p.length, 'points, y', r2(y[0]), '..', r2(y.at(-1)), 'steepest', (g * 100).toFixed(2) + ' %'); };

// a slip road from the street (first point) up to the node it shares with the embankment road beside it (last point)
function slip(id, points, node, top, beside, down) {
  const q = smooth(points, 6), p = q.map((v) => [v[0], v[1]]), s = chain(p), W = 6.5;
  const others = beside.map(lineOf), clear = (W / 2 + 3.5) * 1.06 + .2;
  let level = p.length - 1; while (level > 0 && others.some((l) => away(p[level], l) < clear)) level--;
  const at = grades([[0, STREET], [8, STREET], [s[level] - 7, top], [s.at(-1), top]], 22), y = s.map((v) => at(v));
  let nodes = p.map((_, i) => i === p.length - 1 ? node : id + ':' + i), pins = p.map((_, i) => [i, r2(y[i])]).slice(1, -1), joins = [[0, 'ground']], line = p;
  report(id, p, y);
  if (down) { const n = p.length - 1; line = p.slice().reverse(); nodes = nodes.reverse(); pins = pins.map(([i, v]) => [n - i, v]).reverse(); joins = [[n, 'ground']]; }
  put({ id, n: '', br: 0, layer: 0, ow: 1, lanes: 1, w: W, p: line.flatMap(([x, z]) => [r1(x), r1(z)]), nodes, joins, pins });
}
slip(1013473987, [[3183.7, -6019.3], [3196, -6014.8], [3210.7, -6006.3], [3227.5, -5995.1], [3243.5, -5982.8], [3261, -5972.2], [3280.2, -5964.7], [3293.7, -5959.2],
  [3312, -5951.1], [3329.8, -5942.8], [3343.8, -5934.6], [3356.5, -5925], [3368.5, -5915.5], [3380.9, -5907.6]], 9350331919, -.75, [1013473990], false);
slip(1013473992, [[3094, -5962], [3109.5, -5956.5], [3127, -5949.7], [3144.6, -5941.4], [3163.3, -5930.2], [3181.5, -5920.6], [3195.5, -5915.7], [3215.2, -5912.4],
  [3241.4, -5910], [3262, -5909.1], [3283.3, -5910.7], [3308.3, -5910.9], [3328, -5909.3], [3354.3, -5905.6]], 9350331938, -.78, [1013473993], true);

// the four roads they meet stand on earth, whatever "elevated road" in their name says of the decks further on
for (const id of [863270511, 863270512, 1013473990, 1013473993]) road.links.find((l) => l.id === id).fill = 1;

// The Patli Path bridge leaves the embankment level with the road beside it, passes over both cross links and over the road
// to the Setu with 5.5 m of headroom, and comes down again over Ashok Rajpath.
{
  const l = road.links.find((l) => l.id === 748845458), old = lineOf(748845458);
  const ids = l.nodes.filter((n) => typeof n === 'number'), base = old.filter((_, i) => typeof l.nodes[i] === 'number');
  const q = smooth(base, 12, () => true), p = q.map((v) => [v[0], v[1]]), s = chain(p);
  const over = 6.15, foot = -8.95, end = s.at(-1);
  const at = grades([[0, 0], [30, 0], [72, -.14], [322, over], [418, over], [800, -3], [end, foot]], 36);
  const y = s.map((v, i) => i === 0 ? 0 : i === s.length - 1 ? foot : at(v));
  report(l.id, p, y);
  l.p = p.flatMap(([x, z]) => [r1(x), r1(z)]); l.w = 8.2;
  l.nodes = q.map((v, i) => v[2] >= 0 ? ids[v[2]] : l.id + ':' + i);
  l.pins = y.map((v, i) => [i, r2(v)]).slice(1, -1);
}
// The loop from the road to the Setu up to the overpass: level where four roads meet at its foot, or the car takes a step of
// 25 cm from one to the other there.
{
  const l = road.links.find((l) => l.id === 1222478358), old = lineOf(1222478358).reverse(), foot = 9896588120, head = 9896588125;
  if (l.nodes.length === 8) {
    const p = smooth(old, 6).map((v) => [v[0], v[1]]), s = chain(p), top = 6.17, at = grades([[0, .02], [17, .02], [s.at(-1) - 9, top], [s.at(-1), top]], 18), y = s.map((v) => at(v));
    report(l.id, p, y);
    l.p = p.reverse().flatMap(([x, z]) => [r1(x), r1(z)]); y.reverse();
    l.nodes = p.map((_, i) => i === 0 ? head : i === p.length - 1 ? foot : l.id + ':' + i);
    l.pins = y.map((v, i) => [i, r2(v)]).slice(1);
  }
}
// Below the Setu a lane (OSM 1206596822) stops at the foot of Marine Drive's bank; the game lets one drive up there over the
// earth. `track` tells the route guide that this is no way to send anybody.
road.links.find((l) => l.id === 1206596822).track = 1;
// two short cross links below it, level with the roads they tie together
for (const [id, nodes, p] of [
  [1255162767, [11668359390, 11668359398, 11668359399, 11668359391, 11668359392, 11668359393], [3433.2, -5869.2, 3428.8, -5865.1, 3426.1, -5862.9, 3420.8, -5860.5, 3415.7, -5859.6, 3410, -5859]],
  [1255162768, [11668359394, 11668359395, 11668359396, 11668359397], [3443.1, -5854.9, 3426.9, -5849, 3422.9, -5846.1, 3419.6, -5842.2]],
]) put({ id, n: '', br: 0, layer: 0, ow: 0, lanes: 1, w: 5, p, nodes, joins: [] });

// The street rows end where the ramps begin.
const cut = (id, from, to) => {
  const row = city.streets.find((r) => r[4] === id), p = []; let x = 0, z = 0;
  for (let i = 0; i < row[2].length; i += 2) p.push([x += row[2][i], z += row[2][i + 1]]);
  const find = (q) => q ? p.findIndex(([a, b]) => Math.hypot(a - q[0] * 10, b - q[1] * 10) < 3) : -1;
  const a = from ? find(from) : 0, b = to ? find(to) : p.length - 1;
  if (a < 0 || b < 0) throw Error('row ' + id + ' has no such point');
  x = z = 0; row[2] = p.slice(a, b + 1).flatMap(([u, v]) => { const o = [u - x, v - z]; x = u; z = v; return o; });
  console.log('street', id, p.length, '->', b - a + 1, 'points');
};
cut(1013473989, null, [3183.7, -6019.3]);
cut(1013473992, [3094, -5962], null);
// The turn from Ashok Rajpath (coming from Kurji) across the other carriageway into the way up. OSM draws none and a strict
// driver would go on 218 m and turn round; from above the road has no divider here.
if (!city.streets.some((r) => r[4] === 9100000021)) city.streets.push([0, 0, [30406, -60336, 82, 0], '', 9100000021, [7, 'aerial:gap', 0]]);
// The feet of the Setu's two decks: the road runs through between them, without a strip of footpath across the way up.
if (!city.streets.some((r) => r[4] === 9100000022)) city.streets.push([0, 0, [30350, -59875, 110, 20], '', 9100000022, [12, 'aerial:gap', 0]]);

if (!process.argv.includes('--dry')) for (const [f, v] of [['road.json', road], ['city/patna-streets.json', city]]) {
  const file = path.join(OSM, f), temp = file + '.new'; fs.writeFileSync(temp, JSON.stringify(v)); fs.renameSync(temp, file);
}
