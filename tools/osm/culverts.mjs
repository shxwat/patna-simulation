// Short bridges over drains that no file has. The street bakes leave out every way tagged bridge and most of them come back
// as small decks (bridges.json and its like), but some did not, and there a road stopped at one bank and went on 5 - 60 m
// further. The city has no ditch there: the missing piece is an ordinary stretch of street at the width of its
// neighbours. Input: Overpass, way[highway][bridge] of the map area with "out tags geom". Run after the scripts that make
// the street files; running it again replaces its own rows. node tools/osm/culverts.mjs <overpass.json>
import fs from 'node:fs';
import { cityFrame } from '../../src/locations/geography.js';
import { cityStreetProfile, streetWidth } from '../../src/realmap/network.js';
import { ring } from '../../src/realmap/data.js';

const DIR = 'assets/osm/', OUT = DIR + 'city/patna-streets.json', MARK = 'culvert';
const LONGEST = 30, LONG = new Set([97094717, 97094753, 1499246688, 998112005, 998098799]);   // the longer ones were looked at one by one
const NARROW = new Map([[1499802990, 4.8]]);   // a house stands 2.4 m from this line
const SNAP = 2;   // metres from a bridge end to the road that stops there
const read = (f) => JSON.parse(fs.readFileSync(DIR + f + '.json'));
const file = JSON.parse(fs.readFileSync(OUT));
file.streets = file.streets.filter((row) => row[5]?.[1] !== MARK);
const widths = read('city/street-widths').widths;
const rows = Object.assign(read('streets').s, read('city/street-replacements')).concat(read('city/extra-streets'), read('city/osm-additions').streets, file.streets);
const at = new Map(), spot = (x, z) => Math.floor(x / 4) + ':' + Math.floor(z / 4), mids = new Map();
for (const [cls, br, flat, name, , profile] of rows) {
  if (br || cls > 5) continue;
  const pts = ring(flat), found = cityStreetProfile({ cls, pts: pts.map((p) => [...p]), name }, widths, profile), way = { cls, pts, w: streetWidth({ cls, w: found?.[0] }), ow: found?.[2] || 0 };
  for (const p of pts) { const k = spot(...p); if (!at.has(k)) at.set(k, []); at.get(k).push([p, way]); }
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
    for (let j = 0; j <= n; j++) { const x = ax + (bx - ax) * j / n, z = az + (bz - az) * j / n, k = spot(x, z); if (!mids.has(k)) mids.set(k, []); mids.get(k).push([x, z, (bx - ax), (bz - az)]); }
  }
}
const decks = new Set([...read('bridges').bridges, ...read('city/bridges').bridges, ...read('city/osm-additions').bridges].map((b) => b.id));
const around = (map, x, z) => [-4, 0, 4].flatMap((i) => [-4, 0, 4].flatMap((j) => map.get(spot(x + i, z + j)) || []));
const stop = ([x, z]) => around(at, x, z).map(([p, way]) => [Math.hypot(p[0] - x, p[1] - z), p, way]).filter(([d]) => d <= SNAP).sort((a, b) => a[0] - b[0] || a[2].cls - b[2].cls)[0];
const counts = {}; let metres = 0, added = 0;
for (const { id, tags, geometry } of JSON.parse(fs.readFileSync(process.argv[2])).elements) {
  if (/footway|steps|path|cycleway|construction|proposed/.test(tags.highway) || +(tags.layer || 1) > 1 || decks.has(id)) continue;
  const pts = geometry.map((g) => { const p = cityFrame.project(g.lat, g.lon); return [p.x, p.z]; });
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  if (len > LONGEST && !LONG.has(id)) continue;
  const a = stop(pts[0]), b = stop(pts.at(-1));
  if (!a || !b || a[1] === b[1] || /flyover|overbridge/i.test(tags.name || '')) continue;
  // drawn already: a road runs along its middle
  const m = pts.length > 2 ? pts[pts.length >> 1] : [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2], ux = (b[1][0] - a[1][0]) / len, uz = (b[1][1] - a[1][1]) / len;
  if (around(mids, ...m).some(([x, z, dx, dz]) => Math.hypot(x - m[0], z - m[1]) < Math.min(2, len / 4) && Math.abs(dx * ux + dz * uz) > .9 * Math.hypot(dx, dz))) continue;
  const line = [a[1], ...pts.slice(1, -1), b[1]].map((p) => p.map((v) => Math.round(v * 10)));
  const flat = line.flatMap(([x, z], i) => (i ? [x - line[i - 1][0], z - line[i - 1][1]] : [x, z]));
  const cls = Math.max(a[2].cls, b[2].cls), oneway = tags.oneway === 'yes' ? 1 : 0;
  file.streets.push([cls, 0, flat, tags.name || '', id, [NARROW.get(id) ?? Math.min(a[2].w, b[2].w), MARK, oneway]]);
  counts[cls] = (counts[cls] || 0) + 1; metres += len; added++;
}
fs.writeFileSync(OUT, JSON.stringify(file));
console.log(added, 'bridges over drains joined,', Math.round(metres), 'm, by class', counts);
