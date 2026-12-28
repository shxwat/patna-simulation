// The way up from the Mithapur road onto the station flyover, which the station's bake cuts off at its frame.
//   node tools/osm/mithapur-ramp.mjs <overpass.json>      Overpass, way(id:1499227497,1499227498) with "out tags geom"
// Adds the two ways to assets/locations/patna-junction/map.json, in front of 1499227493, which they lead onto, and gives
// both directions their own width. Running it again replaces its own rows. src/locations/patna-junction/flyovers.js
// brings the open end down to the street.
//
// Plan lines are OpenStreetMap's. The deck height is the bake's (7 m on layer 1). OSM has no width: 6.3 m is the widest at
// which the two directions, 6.4 m apart at the closest, stay two decks and their ramps stay off the road on either side.
import fs from 'node:fs';
import { districtTransform, geographicFrame } from '../../src/locations/geography.js';

const FILE = 'assets/locations/patna-junction/map.json', UP = [1499227497, 1499227498], ON = 1499227493, DOWN = 1499227494, WIDE = 6.3;
const map = JSON.parse(fs.readFileSync(FILE)), osm = new Map(JSON.parse(fs.readFileSync(process.argv[2])).elements.map((e) => [e.id, e]));
const frame = geographicFrame(map.meta.lat0, map.meta.lon0), { fromCity } = districtTransform(frame);
const dm = (v) => Math.round(v * 10), index = (id) => map.streetIds.indexOf(id);
const lists = [map.streetIds, map.streets, map.streetY, map.oneway];
for (const id of UP) if (index(id) >= 0) { const k = index(id); for (const list of lists) list.splice(k, 1); }

// City metres. The two directions come together at the foot, closer than their walls allow: a vertex keeps this one to its
// side. The next mapped vertex moves .7 m towards the other direction, off the kerb line of the road below.
const FOOT = [-3026, -395.8], NEXT = [-2958.55, -379.4];
for (const id of UP) {
  const pts = osm.get(id).geometry.map((g) => { const p = frame.project(g.lat, g.lon); return [dm(p.x), dm(p.z)]; });
  if (id === UP[0]) pts.splice(1, 1, ...[FOOT, NEXT].map((q) => fromCity(...q)).map((p) => [dm(p.x), dm(p.z)]));
  let x = 0, z = 0;
  const flat = pts.flatMap(([a, b]) => { const d = [a - x, b - z]; x = a; z = b; return d; });
  // OSM has no oneway on the short piece in the middle; it lies between two one-way ways.
  [id, [0, 1, flat], pts.map(() => 700), 1].forEach((v, i) => lists[i].push(v));
}
const ends = (id) => { let x = 0, z = 0; const f = map.streets[index(id)][2], p = []; for (let i = 0; i < f.length; i += 2) p.push([x += f[i], z += f[i + 1]].join()); return [p[0], p.at(-1)]; };
if (ends(UP[0])[1] !== ends(UP[1])[0] || ends(UP[1])[1] !== ends(ON)[0]) throw Error('The ways do not meet');
for (const id of [...UP, ON, DOWN]) { const row = map.streets[index(id)]; row[3] ||= ''; row[4] = null; row[5] = [WIDE, 'estimated:link', 1]; }
fs.writeFileSync(FILE, JSON.stringify(map));
console.log(UP.map((id) => id + ' ' + JSON.stringify(map.streets[index(id)])).join('\n'));
