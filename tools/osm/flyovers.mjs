// The main road flyovers that the map bakes left out, as decks of the game (src/realmap/bridges-real.js).
//   node tools/osm/flyovers.mjs <overpass.json>        Overpass, way[highway][bridge] of the map area with "out tags geom"
// Writes the decks into assets/osm/city/osm-additions.json (records with `made`) and marks the earth ramps that lead up to
// them, which the map has as ordinary streets, as part of the bridge (second field of the street row). Running it again
// replaces its own work. The street tiles have to be baked again afterwards (streetmesh.mjs --city).
//
// Plan lines are OpenStreetMap's. OSM has no heights: `rise` (deck over the ground, m) and `slope` are assumptions, 5.5 m
// free over a street and 7 m over a railway below a girder of 1.7 m, on ramps of at most 5 %.
import fs from 'node:fs';
import { cityFrame } from '../../src/locations/geography.js';
import { settleStreet } from '../../src/realmap/network.js';
import { ring } from '../../src/realmap/data.js';

const DIR = 'assets/osm/', OVER_ROAD = 7.8, OVER_RAIL = 9.2, BESIDE = 7.5;   // BESIDE: the level of the decks that were there already
const read = (f) => JSON.parse(fs.readFileSync(DIR + f + '.json'));
const files = { 'city/osm-additions': read('city/osm-additions'), 'city/patna-streets': read('city/patna-streets'), 'city/extra-streets': read('city/extra-streets') };
const additions = files['city/osm-additions'], widths = read('city/street-widths').widths;
const rows = [...additions.streets, ...files['city/patna-streets'].streets, ...files['city/extra-streets']];
const osm = new Map(JSON.parse(fs.readFileSync(process.argv[2])).elements.map((e) => [e.id, e]));

// ways: the bridge ways in the order of travel, negative ones against their mapped direction. before, after: ramps mapped
// as streets, [way id or the end points of the row, metres to take (all of it without)]. pair: the other carriageway;
// closer than APART the two are moved until they share one barrier. onto, from: the deck it ends on or leaves.
// nudge: [x, z, dx, dz, reach], where the mapped line lies on the lane beside it.
const DECKS = [
  { name: 'Bailey Road Flyover', ways: [875385464], before: [[875385468]], after: [[[-1741, -4480.2, -1748, -4283]]], oneway: 1, wide: 9.45, pair: 1 },
  { name: 'Bailey Road Flyover', ways: [875385467], before: [[[-1758, -4283, -1750.1, -4481.3]]], after: [[875385466]], oneway: 1, wide: 9.45, pair: 0 },
  { name: 'Chitkohara Flyover', ways: [97955350, 315435196, -388306538], rise: OVER_RAIL, wide: 8.8 },
  { name: 'Rajendra Nagar Flyover', ways: [146351042, 146351047], rise: OVER_RAIL, oneway: 1, wide: 9.45, pair: 4, nudge: [-1561, 1883, 0, -2.4, 90] },
  { name: 'Rajendra Nagar Flyover', ways: [449239477, 146351043], rise: OVER_RAIL, oneway: 1, wide: 9.45, pair: 3, nudge: [-1561, 1875, 0, -2.4, 90] },
  { name: 'Kumrahar Flyover', ways: [697755730], rise: OVER_RAIL, wide: 8.8 },
  // the last 160 m of the Dhanush Setu, which stopped in the air
  { name: 'Dhanush Setu Flyover', ways: [388210929, 367478661], rise: BESIDE, wide: 8.8 },
  // Mithapur to R Block. The small round junction on the deck is the bare meeting of the three roads.
  { name: 'Flyover', ways: [1196340655, 388210962, 388216805, 1304376077], rise: BESIDE, wide: 8.8 },
  { name: 'GauriyaMath Flyover', ways: [1304402058], rise: BESIDE, wide: 8.8, onto: 7 },
  { name: 'Flyover', ways: [388219543], rise: OVER_RAIL, wide: 8.8 },
  { name: 'Flyover', ways: [314688674], rise: OVER_RAIL, wide: 8.8, onto: 9 },
  // Agam Kuan, and the way down to the older flyover beside it
  { name: 'Flyover', ways: [461575855], rise: BESIDE, wide: 8.8, nudge: [-2755, 5733, 0, 1.2, 60] },
  { name: 'Flyover', ways: [998385922], rise: BESIDE, wide: 6.4, onto: 11 },
  // New Bypass: over the crossing east of Kumrahar, and the interchange with the road from the station
  { name: 'Bypass Flyover', ways: [568891717], before: [[28736849], [746891841, 140]], after: [[568891718], [974767445, 150]], oneway: 1, wide: 9.45, pair: 14 },
  { name: 'Bypass Flyover', ways: [746891834], before: [[746891833], [974767446, 150]], after: [[746891835], [746891836, 140]], oneway: 1, wide: 9.45, pair: 13 },
  { name: 'Bypass Flyover', ways: [96992659, 96982905, 1011484261], oneway: 1, wide: 9.45 },
  { name: 'Bypass Flyover', ways: [1316072626, 1011484256], before: [[1316072629]], oneway: 1, wide: 9.45 },
  { name: 'Flyover', ways: [691681574], oneway: 1, wide: 7.6, from: 15 },
];
const APART = 9;   // two decks of 9.45 m with one barrier between them

const pt = (g) => { const p = cityFrame.project(g.lat, g.lon); return [p.x, p.z]; };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sums = (p) => p.reduce((s, q, i) => (s.push(i ? s[i - 1] + far(q, p[i - 1]) : 0), s), []);
const flat = (pts) => { let x = 0, z = 0; return pts.flatMap(([a, b]) => { const X = Math.round(a * 10), Z = Math.round(b * 10), d = [X - x, Z - z]; x = X; z = Z; return d; }); };
const settled = (pts) => { const p = pts.map((q) => [...q]); settleStreet(p, widths); return p; };
const findRow = (key) => rows.find((r) => {
  if (typeof key === 'number') return r[4] === key;
  const p = ring(r[2]); return far(p[0], key.slice(0, 2)) < 1.5 && far(p.at(-1), key.slice(2)) < 1.5;
});

// rows this script changed before go back to what they were
for (const list of [additions.streets, files['city/patna-streets'].streets, files['city/extra-streets']]) for (const r of list) if (r[6]?.ramp) { if (r[6].was) r[2] = r[6].was; r[1] = 0; r.length = r[6].length; }
additions.bridges = additions.bridges.filter((b) => !b.made && !b.whole);

// [points of the ramp] and the row marked; cut: the metres nearest the bridge that become ramp
const takeRamp = ([key, metres], after) => {
  const row = findRow(key);
  if (!row) throw Error('No street row for ramp ' + JSON.stringify(key));
  const pts = ring(row[2]), s = sums(pts), length = row.length, all = !metres || metres > s.at(-1) - 15;
  if (all) { const p = settled(pts); while (row.length < 6) row.push(null); row[1] = 1; row[6] = { ramp: 1, length }; return p; }
  const cut = after ? metres : s.at(-1) - metres, i = s.findIndex((v) => v > cut), t = (cut - s[i - 1]) / (s[i] - s[i - 1]);
  const mid = [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t].map((v) => Math.round(v * 10) / 10);
  const near = after ? [...pts.slice(0, i), mid] : [mid, ...pts.slice(i)], rest = after ? [mid, ...pts.slice(i)] : [...pts.slice(0, i), mid];
  if (settled(pts).some((q, k) => far(q, pts[k]) > .3)) throw Error('Ramp to be cut has been moved: ' + key);
  while (row.length < 6) row.push(null);
  row[6] = { ramp: 1, length, was: row[2] }; row[2] = flat(rest);
  return near;
};
// a bend in the mapped line becomes a curve
const rounded = (p) => p.flatMap((q, i) => {
  if (!i || i === p.length - 1) return [q];
  const a = p[i - 1], b = p[i + 1], la = far(a, q), lb = far(b, q), r = Math.min(14, la * .45, lb * .45);
  const u = [(a[0] - q[0]) / la, (a[1] - q[1]) / la], v = [(b[0] - q[0]) / lb, (b[1] - q[1]) / lb];
  if (u[0] * v[0] + u[1] * v[1] < -.9995) return [q];
  return [0, .25, .5, .75, 1].map((t) => { const A = (1 - t) ** 2 * r, B = t * t * r; return [q[0] + u[0] * A + v[0] * B, q[1] + u[1] * A + v[1] * B]; });
});
const resample = (p, step) => {
  const s = sums(p), n = Math.max(2, Math.round(s.at(-1) / step)), out = []; let j = 0;
  for (let k = 0; k <= n; k++) { const v = s.at(-1) * k / n; while (j < p.length - 2 && s[j + 1] < v) j++; const t = (v - s[j]) / (s[j + 1] - s[j] || 1); out.push([p[j][0] + (p[j + 1][0] - p[j][0]) * t, p[j][1] + (p[j + 1][1] - p[j][1]) * t]); }
  return out;
};
const nearest = (p, [x, z]) => { let best = [1e9]; for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], dx = p[i][0] - ax, dz = p[i][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), q = [ax + dx * t, az + dz * t], d = Math.hypot(x - q[0], z - q[1]); if (d < best[0]) best = [d, q]; } return best; };

// A service lane that ran through a ramp ends in front of it.
for (const [id, x, z, clear] of [[1304604479, -3425, -3763, 7]]) {
  const row = findRow(id), pts = ring(row[2]), kept = []; let stop = null;
  for (let i = 0; i < pts.length && !stop; i++) {
    const a = pts[i - 1], q = pts[i];
    if (a) for (let t = 0, L = far(a, q); t < L; t += .5) { const o = [a[0] + (q[0] - a[0]) * t / L, a[1] + (q[1] - a[1]) * t / L]; if (far(o, [x, z]) < clear) { stop = o; break; } }
    kept.push(stop || q);
  }
  const length = row.length; while (row.length < 6) row.push(null);
  if (stop) { row[6] = { ramp: 1, length, was: row[2] }; row[2] = flat(kept); }
}

const lines = DECKS.map((d) => {
  let p = [];
  for (const id of d.ways) { const way = osm.get(Math.abs(id)).geometry.map(pt); if (id < 0) way.reverse(); p.push(...(p.length && far(p.at(-1), way[0]) < 1 ? way.slice(1) : way)); }
  for (const ramp of d.before || []) { const r = takeRamp(ramp, false); if (far(r.at(-1), p[0]) > 2) throw Error('Ramp does not meet ' + d.ways); p = [...r, ...p.slice(1)]; }
  for (const ramp of d.after || []) { const r = takeRamp(ramp, true); if (far(r[0], p.at(-1)) > 2) throw Error('Ramp does not meet ' + d.ways); p = [...p.slice(0, -1), ...r]; }
  return p;
});
// An end on a street stands exactly on the end of that street, as moved onto its real carriageway.
const ends = []; for (const r of rows) if (!r[1]) { const p = settled(ring(r[2])); ends.push(p[0], p.at(-1)); }
const onStreet = (q) => ends.map((e) => [far(e, q), e]).filter(([d]) => d < 1.6).sort((a, b) => a[0] - b[0])[0]?.[1];
const grade = lines.map((p) => [0, p.length - 1].map((i) => { const e = onStreet(p[i]); if (e) p[i] = [...e]; return e ? 'ground' : null; }));
let done = lines.map((p) => resample(rounded(p), 10));
done = done.map((p, k) => {
  const other = DECKS[k].pair === undefined ? null : done[DECKS[k].pair]; if (!other) return p;
  const s = sums(p);
  return p.map((q, i) => {
    const [d, o] = nearest(other, q), edge = Math.min(s[i], s.at(-1) - s[i]), t = Math.min(1, edge / 50);
    if (d > APART + .8 || d < 1 || !t) return q;
    const m = (APART - d) / 2 / d * t * t * (3 - 2 * t);
    return [q[0] + (q[0] - o[0]) * m, q[1] + (q[1] - o[1]) * m];
  });
});
// A deck that starts on another one shares its node there, so that the barrier between them stays open.
const known = [...read('bridges').bridges, ...read('city/bridges').bridges, ...additions.bridges].filter((b) => b.k === 'road' && !b.foot && b.nodes)
  .flatMap((b) => b.nodes.map((n, i) => [n, [b.p[i * 2], b.p[i * 2 + 1]]]));
done = done.map((p, k) => {
  const n = DECKS[k].nudge; if (!n) return p;
  const s = sums(p);
  return p.map((q, i) => { const w = Math.max(0, 1 - far(q, n) / n[4]) ** .7 * Math.min(1, Math.min(s[i], s.at(-1) - s[i]) / 22); return [q[0] + n[2] * w, q[1] + n[3] * w]; });
});
const vertex = (deck, q) => done[deck].reduce((best, o) => far(o, q) < far(best, q) ? o : best);
DECKS.forEach((d, k) => { if (d.onto !== undefined) done[k][done[k].length - 1] = vertex(d.onto, done[k].at(-1)); if (d.from !== undefined) done[k][0] = vertex(d.from, done[k][0]); });
// The mapped line turns in a few corners of 20 to 30 m radius, and a ramp leaves its deck at an angle:
// eased to as wide a curve, up to 75 m, as stays within 6 m of the map.
const radius = (a, b, c) => { const k = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); return far(a, b) * far(b, c) * far(a, c) / (2 * k + 1e-6); };
const ease = (was, EASY) => {
  let p = was.map((q) => [...q]);
  for (let round = 0; round < 400; round++) {
    const tight = p.map((q, i) => i && i < p.length - 1 && radius(p[i - 1], q, p[i + 1]) < EASY), near = tight.map((v, i) => v || tight[i - 1] || tight[i + 1]);
    if (!tight.includes(true)) break;
    p = p.map((q, i) => near[i] && i && i < p.length - 1 ? [0, 1].map((j) => q[j] + ((p[i - 1][j] + p[i + 1][j]) / 2 - q[j]) * .5) : q);
  }
  return [p, Math.max(...p.map((q) => nearest(was, q)[0]))];
};
done = done.map((was, k) => {
  const [p, moved] = [75, 60, 50, 45, 40, 35, 30, 1].map((r) => ease(was, r)).find(([, m]) => m < 6);
  const min = Math.min(...p.slice(1, -1).map((q, i) => radius(p[i], q, p[i + 2])));
  console.log(DECKS[k].name, DECKS[k].ways[0], 'smallest radius', Math.round(min), 'line moved', moved.toFixed(1), 'm');
  return p;
});
let fresh = 9300000000;
DECKS.forEach((d, k) => {
  const p = done[k], names = [p[0], p.at(-1)].map((q) => known.find(([, o]) => far(o, q) < .6)?.[0] || ++fresh);
  const nodes = p.map((q, i) => i === 0 ? names[0] : i === p.length - 1 ? names[1] : ++fresh);
  p.forEach((q, i) => known.push([nodes[i], q]));
  additions.bridges.push({ id: Math.abs(d.ways[0]), n: d.name, k: 'road', lanes: 2, oneway: !!d.oneway, layer: 1, made: 1, whole: 1, wide: d.wide, depth: 1.7, rise: d.rise || OVER_ROAD, slope: d.slope || (d.rise === BESIDE ? .05 : .045),
    p: p.flat().map((v) => Math.round(v * 100) / 100), ends: names, nodes, atGrade: grade[k] });
  console.log(d.name, d.ways.join(), Math.round(sums(p).at(-1)) + ' m', 'rise', d.rise || OVER_ROAD, grade[k].join(), p[0].map(Math.round) + ' > ' + p.at(-1).map(Math.round));
});
if (!process.argv.includes('--dry')) for (const [name, data] of Object.entries(files)) fs.writeFileSync(DIR + name + '.json', JSON.stringify(data));
