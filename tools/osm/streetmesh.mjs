// Bakes the city streets into one clean surface: node tools/osm/streetmesh.mjs
//
// The game used to draw every OSM way as its own ribbon, so streets overlapped at each junction with
// corner spikes and stacked shades. Here every way is buffered to its class width and all of them are
// unioned, so a junction is simply where the shapes merge. The result is split into disjoint layers
// (three asphalt grades, a dusty edge band, centre-line paint, paved footpaths along the main roads) that
// share exact boundaries, cut into
// 500 m tiles and triangulated. Heights are not baked: the game drapes the mesh on its own terrain.
//
// Reads assets/osm/streets.json and road.json, writes assets/osm/streetmesh.bin.gz. Needs `npm install`
// in tools/ (clipper-lib, earcut).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import ClipperLib from 'clipper-lib';
import earcut from 'earcut';
import { roadFrame, streetFootpath, streetLanes, streetShoulder, streetWidth, cityStreetProfile, STREET_WIDTHS as WIDTH, FOOTPATH } from '../../src/realmap/network.js';
import { linkStreetKey } from '../../src/realmap/data.js';

// node tools/osm/streetmesh.mjs --loc <id>: a playable location's streets (assets/locations/<id>/map.json,
// flyovers and their ramps left out) into assets/locations/<id>/streetmesh.bin.gz
const LOC = process.argv.includes('--loc') ? process.argv[process.argv.indexOf('--loc') + 1] : null;
const candidate = process.argv.indexOf('--scale-dir');
// the same shapes in a fraction of the time (scale-clipper-check.mjs)
(await import('./scale-clipper.mjs')).batchMinima(ClipperLib);
if (candidate >= 0 && (!process.argv.includes('--city') || LOC)) throw Error('Use --scale-dir with --city only');
const OSM = candidate >= 0 ? path.resolve(process.argv[candidate+1]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets', LOC ? 'locations/' + LOC : 'osm');
const LOC_MAP = LOC ? JSON.parse(fs.readFileSync(path.join(OSM, 'map.json'), 'utf8')) : null;
const unified = process.argv.includes('--city');
function read(name) {
  if (LOC_MAP) {
    if (name === 'road.json') return {links:[]};
    return {s:LOC_MAP.streets.map((r,k)=>LOC_MAP.streetY[k] ? [r[0],1,r[2]] : r)};
  }
  const dataset=JSON.parse(fs.readFileSync(path.join(OSM,name),'utf8'));
  if(unified && name==='streets.json'){
    Object.assign(dataset.s,JSON.parse(fs.readFileSync(path.join(OSM,'city/street-replacements.json'))));
    dataset.s.push(...JSON.parse(fs.readFileSync(path.join(OSM,'city/extra-streets.json'))));
    dataset.s.push(...JSON.parse(fs.readFileSync(path.join(OSM,'city/patna-streets.json'))).streets);
    const added=path.join(OSM,'city/osm-additions.json');
    if(fs.existsSync(added))dataset.s.push(...JSON.parse(fs.readFileSync(added)).streets);
  }
  return dataset;
}
// --out <dir>: bake beside the live tiles, to look at or compare before they are taken over
const elsewhere = process.argv.includes('--out') ? path.resolve(process.argv[process.argv.indexOf('--out') + 1]) : null;
const outputDir = elsewhere || (unified ? path.join(OSM,'city') : OSM);
const S = 100;                                  // clipper works in integer centimetres
const LAYER_OF = [0, 0, 1, 1, 2, 2];            // class -> asphalt grade (0 arterial, 1 street, 2 lane)
const BAND = 0.35, PAINT = 0.07, TILE = 500;
const LAYERS = { arterial: 0, street: 1, lane: 2, edge: 3, paint: 4, footpath: 5, edgePaint: 6 };
const { ClipType, PolyType, PolyFillType, JoinType, EndType } = ClipperLib;

const ring = (flat) => { const out = []; let x = 0, z = 0; for (let i = 0; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; out.push([x / 10, z / 10]); } return out; };
const streetKey = (flat) => { let x = 0, z = 0; for (let i = 0; i < flat.length; i += 2) { x += flat[i]; z += flat[i + 1]; } return [flat.slice(0, 2).join(','), [x, z].join(',')].sort().join('/'); };
const toPath = (pts) => pts.map(([x, z]) => ({ X: Math.round(x * S), Y: Math.round(z * S) }));

function offset(paths, delta, end, rough = 0.12) {
  const co = new ClipperLib.ClipperOffset(2, rough * S);
  co.AddPaths(paths, JoinType.jtRound, end);
  const out = new ClipperLib.Paths(); co.Execute(out, delta * S);
  return out;
}
function clip(type, subject, clipper) {
  const c = new ClipperLib.Clipper();
  c.AddPaths(subject, PolyType.ptSubject, true);
  if (clipper) c.AddPaths(clipper, PolyType.ptClip, true);
  const out = new ClipperLib.Paths();
  c.Execute(type, out, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
  return out;
}
const union = (a, b) => clip(ClipType.ctUnion, a, b);
const minus = (a, b) => (b.length ? clip(ClipType.ctDifference, a, b) : a);
const within = (a, b) => clip(ClipType.ctIntersection, a, b);
const area = (paths) => Math.abs(ClipperLib.JS.AreaOfPolygons(paths)) / S / S;

// ---------------------------------------------------------------- ways
// Some streets are carried by the junction link graph (road.json) because they climb onto a bridge or the
// Ganga Path. Where such a link runs along the ground it is still a street: those stretches join the union
// here, and the game leaves that part of the link's own ribbon out (groundSpans in src/realmap/links.js).
const links = read('road.json').links;
const linkStreets = new Set(links.map(linkStreetKey));
const ways = read('streets.json').s.filter(([, br, flat]) => !br && !linkStreets.has(streetKey(flat)))
  .map(([cls, , flat, name, , profile]) => ({ cls, pts: ring(flat), name, profile })).filter((w) => w.pts.length > 1);
// a main street's real carriageway (street-widths.py, from its mapped lanes or width), as src/realmap/network.js
// streetWidth; the footpath still reaches the class building line, so it takes up what the carriageway gave back
const widths = unified && fs.existsSync(path.join(OSM, 'city/street-widths.json')) ? JSON.parse(fs.readFileSync(path.join(OSM, 'city/street-widths.json'))).widths : {};
for (const w of ways) {
  const mapped = cityStreetProfile(w, unified ? widths : null, w.profile);
  w.w = mapped?.[0] || WIDTH[w.cls];
  w.crossSection = mapped?.[3];
  // the lanes the traffic keeps to, and the flush edge beside them (network.js)
  w.ow = unified && !w.crossSection && w.cls <= 2 && mapped?.[2] || 0;
  w.lanes = unified && !w.crossSection && w.cls <= 2 ? streetLanes(w.w, !!w.ow) : [];
  w.shoulder = w.ow ? streetShoulder(w.w, true) : 0;
}
function groundSpans(joins) {
  const spans = []; let from = -1;
  for (const [i, type] of [...joins].sort((a, b) => a[0] - b[0])) {
    if (type !== 'ground') { from = -1; continue; }
    if (from >= 0) { if (spans.length && spans.at(-1)[1] === from) spans.at(-1)[1] = i; else spans.push([from, i]); }
    from = i;
  }
  return spans;
}
for (const l of links) {
  if (!l.streetKey || l.streetClass == null || l.br) continue;
  for (const [a, b] of groundSpans(l.joins || [])) {
    const pts = []; for (let i = a; i <= b; i++) pts.push([l.p[i * 2], l.p[i * 2 + 1]]);
    if (pts.length > 1) ways.push({ cls: l.streetClass, pts, w: WIDTH[l.streetClass] });
  }
}

// how many ways touch each vertex position: a way end met by exactly one other end is a continuation,
// anything else is a junction (or a dead end) where the centre line stops short
const touch = new Map(), ends = new Map(), spot = ([x, z]) => Math.round(x / 0.3) + ':' + Math.round(z / 0.3);
for (const w of ways) w.pts.forEach((p, i) => {
  const k = spot(p); touch.set(k, (touch.get(k) || 0) + 1);
  if (i === 0 || i === w.pts.length - 1) ends.set(k, (ends.get(k) || 0) + 1);
});
const cutBack = (p) => { const k = spot(p); return touch.get(k) === 2 && ends.get(k) === 2 ? 0 : touch.get(k) === 1 ? 4 : 9; };
function trimmed(pts, a, b, min = 12) {
  const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = s.at(-1); if (len - a - b < min) return null;
  const at = (d) => { let i = 1; while (i < s.length - 1 && s[i] < d) i++; const t = (d - s[i - 1]) / (s[i] - s[i - 1] || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
  const out = [at(a)];
  for (let i = 1; i < pts.length - 1; i++) if (s[i] > a + 0.5 && s[i] < len - b - 0.5) out.push(pts[i]);
  out.push(at(len - b));
  return out;
}
function offsetLine(pts, amount) {
  const frames = roadFrame(pts);
  return pts.map(([x, z], i) => [x + frames[i][0] * amount, z + frames[i][1] * amount]);
}

// ---------------------------------------------------------------- lines
// Everything is worked out as lines along the whole way first; the shapes are then made block by block.
const left = (w, amount) => offsetLine(w.pts, -w.ow * amount);   // metres to the left of travel
// A wide road that ends in a narrower one stops with a round head as wide as itself, which stood out over the far kerb.
// Such a way ends flat, with a head that fits the road it meets.
const broadest = new Map();   // node -> half widths of the two broadest ways there
if (unified) for (const w of ways) for (const k of new Set(w.pts.map(spot))) broadest.set(k, [...(broadest.get(k) || []), w.w / 2].sort((a, b) => b - a).slice(0, 2));
const tar = ways.flatMap((w) => {
  const layer = LAYER_OF[w.cls], r = w.w / 2, whole = { pts: w.pts, r, layer };
  const heads = [w.pts[0], w.pts.at(-1)].map((p) => { const [a, b] = broadest.get(spot(p)) || []; return b === undefined ? r : Math.min(r, a > r ? a : b); });
  if (heads.every((h) => h > r - .15)) return [whole];
  return [{ ...whole, flat: true }, ...[w.pts[0], w.pts.at(-1)].map(([x, z], i) => ({ pts: [[x, z], [x + .02, z]], r: heads[i], layer }))];
});
const paving = [], core = [], edgeStrip = [];
for (const w of ways) {
  // footpaths: the main roads buffered by their footpath, less every carriageway and the at-grade junction links
  if (FOOTPATH[w.cls] && !w.crossSection) paving.push({ pts: w.pts, r: Math.round((streetWidth(w) / 2 + streetFootpath(w)) * 100) / 100 });
  const side = w.crossSection?.outside;
  if (side) paving.push({ pts: offsetLine(w.pts, side * (streetWidth(w) + streetFootpath(w)) / 2), r: streetFootpath(w) / 2 });
  // The edge outside the lanes, where autos stop: tar under silt, level with the lanes. Not across the mouths of side streets.
  if (!(w.shoulder > .6)) { core.push({ pts: w.pts, r: w.w / 2 }); continue; }
  core.push({ pts: left(w, -w.shoulder / 2), r: (w.w - w.shoulder) / 2 });
  edgeStrip.push({ pts: left(w, (w.w - w.shoulder) / 2), r: w.shoulder / 2 });
}
// Where the two carriageways of Ashok Rajpath meet the canal bridges at Digha Thana they leave a strip under a metre wide
// between them. As footpath it was a loose island with a kerb end in the middle of the road: it is paved, the divider stands on it.
const infill = unified ? [[[3039.2, -5902], [3039.3, -5929], [3038.9, -5967], [3039.2, -5985.5]], [[3043.3, -6018], [3044.6, -6033], [3047.2, -6059]]].map((pts) => ({ pts, r: 1.6 })) : [];
const mouths = ways.filter((w) => w.cls <= 2 && !w.crossSection).map((w) => ({ pts: w.pts, r: w.w / 2 + 4 }));
const linkLines = links.filter((l) => !l.br).map((l) => { const pts = []; for (let i = 0; i < l.p.length; i += 2) pts.push([l.p[i], l.p[i + 1]]); return { pts, r: Math.max(1, l.lanes || 1) * 1.75 + 1 }; }).filter((l) => l.pts.length > 1);
// The feet of the flyovers that flyovers.mjs made: the footpath of the street they leave does not run on into their mouth.
const rampFeet = !unified ? [] : JSON.parse(fs.readFileSync(path.join(OSM, 'city/osm-additions.json'))).bridges.filter((b) => b.made && b.wide).flatMap((b) => {
  const pts = []; for (let i = 0; i < b.p.length; i += 2) pts.push([b.p[i], b.p[i + 1]]);
  return [pts, [...pts].reverse()].filter((_, e) => b.atGrade?.[e] === 'ground').map((run) => {
    const foot = [run[0]]; for (let i = 1, m = 0; i < run.length && m < 45; i++) { m += Math.hypot(run[i][0] - run[i - 1][0], run[i][1] - run[i - 1][1]); foot.push(run[i]); }
    return { pts: foot, r: Math.round((b.wide / 2 + .3) * 100) / 100 };
  });
});
const line = (pts) => ({ pts, r: PAINT });
const centre = ways.filter((w) => w.cls <= 2 && !w.ow && w.crossSection?.kind !== 'atal-main').map((w) => trimmed(w.pts, cutBack(w.pts[0]), cutBack(w.pts.at(-1)))).filter(Boolean).map(line);
const dashed = [], edges = [];
for (const w of ways) {
  if (w.lanes?.length > 1) {
    // Broken lines between the lanes, a whole one along the flush edge. Break them at side-road mouths as well as at the way ends.
    const between = w.lanes.slice(1).map((l, i) => (l + w.lanes[i]) / 2), sides = w.ow ? [-w.ow] : [-1, 1];
    let from=0;
    for(let i=1;i<w.pts.length;i++) {
      if(i<w.pts.length-1 && (touch.get(spot(w.pts[i]))||0)<2) continue;
      const run=w.pts.slice(from,i+1);
      from=i;
      const length=run.slice(1).reduce((sum,[x,z],j)=>sum+Math.hypot(x-run[j][0],z-run[j][1]),0);
      const end=length-cutBack(run.at(-1));
      for(let start=cutBack(run[0]);start+2<=end;start+=9) {
        const dash=trimmed(run,start,length-Math.min(end,start+3.5),1);
        if(dash) for(const side of sides) for(const by of between) dashed.push(line(offsetLine(dash,side*by)));
      }
      if(w.shoulder>.9) {
        const whole=trimmed(run,cutBack(run[0]),cutBack(run.at(-1)),6);
        if(whole) dashed.push(line(offsetLine(whole,sides[0]*(w.w/2-w.shoulder-.1))));
      }
    }
    continue;
  }
  if (w.crossSection?.kind !== 'atal-main') continue;
  const pts = trimmed(w.pts, cutBack(w.pts[0]), cutBack(w.pts.at(-1)));
  if (!pts) continue;
  const half = w.w / 2, lanes = w.crossSection.lanes, spacing = (w.w - 1) / lanes;
  for (const side of [-1, 1]) edges.push(line(offsetLine(pts, side * (half - .55))));
  for (let lane = 1; lane < lanes; lane++) {
    const run = offsetLine(pts, (lane - lanes / 2) * spacing);
    const length = run.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - run[i][0], z - run[i][1]), 0);
    for (let start = 0; start + 2 < length; start += 9) {
      const dash = trimmed(run, start, Math.max(0, length - start - 3.5), 1);
      if (dash) dashed.push(line(dash));
    }
  }
}

// ---------------------------------------------------------------- layers
// Kerbs run round a corner in a bow. Two buffered lines meet in a point, and a car had to swing over the far lane to get
// round it. Fill the inner corners: `closed` less what is there, but neither the strip between two carriageways (long) nor
// a traffic island (road on every side of it).
function corners(paths, r) {
  const closed = minus(offset(offset(paths, r, EndType.etClosedPolygon, .15), -r, EndType.etClosedPolygon, .15), paths);
  // hairs along the kerbs, from the rounding of the two offsets, tie the corners together: they go first
  const filled = ClipperLib.Clipper.CleanPolygons(offset(offset(closed, -.06, EndType.etClosedPolygon), .09, EndType.etClosedPolygon), .05 * S);
  const small = filled.filter((ring) => {
    if (!ClipperLib.Clipper.Orientation(ring) || area([ring]) < .25 || area([ring]) > r * r * 1.3) return false;
    const b = ClipperLib.JS.BoundsOfPaths([ring], 1);
    return Math.hypot(b.right - b.left, b.bottom - b.top) < 3.2 * r * S;
  });
  // open ground along part of its rim: the bow of a corner
  const cell = 5 * S, open = new Map(), at = (x, y) => Math.floor(x / cell) + ':' + Math.floor(y / cell);
  for (const ring of minus(offset(small, .3, EndType.etClosedPolygon), union(paths, small))) if (area([ring]) > .15) for (const p of ring) {
    const k = at(p.X, p.Y); if (!open.has(k)) open.set(k, []); open.get(k).push(p);
  }
  const touches = (p, ring) => ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length], dx = b.X - a.X, dy = b.Y - a.Y, t = Math.max(0, Math.min(1, ((p.X - a.X) * dx + (p.Y - a.Y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p.X - a.X - dx * t, p.Y - a.Y - dy * t) < .33 * S;
  });
  return small.filter((ring) => {
    const b = ClipperLib.JS.BoundsOfPaths([ring], 1), pad = .4 * S;
    for (let x = Math.floor((b.left - pad) / cell); x <= Math.floor((b.right + pad) / cell); x++) for (let y = Math.floor((b.top - pad) / cell); y <= Math.floor((b.bottom + pad) / cell); y++)
      if ((open.get(x + ':' + y) || []).some((p) => touches(p, ring))) return true;
    return false;
  });
}
const { etOpenRound: ROUND, etOpenButt: BUTT, etClosedPolygon: CLOSED } = EndType;
const SCRAP = 60;   // m2 of bare ground inside a paving that are paved over
// The layers of one block of tiles, from the lines that come near it: [x0, z0, x1, z1] in metres, or null for all.
function layersOf(box) {
  // the stretches of a line that come within 60 m of the block; where one is cut lies outside it, out of sight
  const near = ({ pts }) => {
    if (!box) return [pts];
    const out = []; let run = null;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
      if (Math.max(ax, bx) < box[0] - 60 || Math.min(ax, bx) > box[2] + 60 || Math.max(az, bz) < box[1] - 60 || Math.min(az, bz) > box[3] + 60) { run = null; continue; }
      if (run) run.push(pts[i]); else out.push(run = [pts[i - 1], pts[i]]);
    }
    return out;
  };
  const shape = (rows, end) => {
    const byRadius = new Map();
    for (const row of rows) for (const pts of near(row)) { if (!byRadius.has(row.r)) byRadius.set(row.r, []); byRadius.get(row.r).push(toPath(pts)); }
    return [...byRadius].flatMap(([r, paths]) => offset(paths, r, end));
  };
  const raw = [0, 1, 2].map((layer) => shape(tar.filter((t) => t.layer === layer && !t.flat), ROUND).concat(shape(tar.filter((t) => t.layer === layer && t.flat), BUTT)));
  if (!raw.some((r) => r.length)) return null;
  raw[0].push(...shape(infill, BUTT));
  let bows = [];
  if (unified) {
    // side streets into a main road 4 m, main roads into one another 8 m
    const mouth = union(shape(mouths, ROUND));
    if (mouth.length) {
      // only the streets near a main road matter, and a cut that far out makes no corner inside the mouth
      const close = offset(mouth, 12, CLOSED), main = union([...raw[0], ...raw[1]]), all = within(union(main, raw[2]), close);
      raw[1].push(...bows = within([...corners(all, 4), ...corners(main, 8)], mouth));
      // the pinholes where the tip of a bow meets both kerbs
      for (const hole of union(raw.flat())) if (!ClipperLib.Clipper.Orientation(hole) && area([hole]) < 1.5) raw[1].push(...offset([hole.slice().reverse()], .06, CLOSED));
    }
  }
  const grade = raw.map((paths) => union(paths));
  const whole = union([...grade[0], ...grade[1], ...grade[2]]);
  const linked = union(shape(linkLines, ROUND), shape(rampFeet, BUTT));
  let footpath = minus(minus(union(shape(paving, BUTT)), whole), linked);
  // A footpath is as wide as its street wants it. On a traffic island a little wider than two of them a scrap of bare
  // ground stayed open in the middle of the paving: islands are paved right across.
  if (unified) {
    const scraps = union(footpath, whole).filter((ring) => !ClipperLib.Clipper.Orientation(ring) && area([ring]) > .02 && area([ring]) < SCRAP).map((ring) => ring.slice().reverse());
    if (scraps.length) footpath = union(footpath, minus(minus(scraps, whole), linked));
    if (process.env.SCRAPS) for (const ring of scraps) { const b = ClipperLib.JS.BoundsOfPaths([ring], S); process.stderr.write(`scrap ${((b.left + b.right) / 2).toFixed(1)} ${((b.top + b.bottom) / 2).toFixed(1)} ${area([ring]).toFixed(1)}\n`); }
  }
  const strip = shape(edgeStrip, BUTT), silt = strip.length ? minus(union(strip), union(shape(core, ROUND), bows.length ? offset(bows, 2.6, CLOSED) : [])) : [];
  const inner = minus(offset(whole, -BAND, CLOSED), silt);
  let paint = within(shape(centre, BUTT), offset(grade[0].concat(grade[1]), -1.2, CLOSED));
  const edgePaint = within(shape(edges, BUTT), inner);
  paint = minus(union(paint, within(shape(dashed, BUTT), inner)), edgePaint);
  const layers = [];
  layers[LAYERS.paint] = paint;
  if (unified) layers[LAYERS.edgePaint] = edgePaint;
  layers[LAYERS.edge] = minus(whole, inner);
  layers[LAYERS.arterial] = minus(minus(within(grade[0], inner), paint), edgePaint);
  layers[LAYERS.street] = minus(minus(within(grade[1], inner), grade[0]), paint);
  layers[LAYERS.lane] = minus(within(grade[2], inner), union(grade[0], grade[1]));
  layers[LAYERS.footpath] = footpath;
  const summed = layers.reduce((sum, l) => sum + area(l), 0);
  if (Math.abs(summed - area(whole) - area(footpath)) > area(whole) * 1e-3 + .5) throw new Error('Layers overlap or leave gaps: their areas do not sum to the union (' + box + ')');
  return layers;
}

// ---------------------------------------------------------------- tiles
const T = TILE * S;
function tilesOf(layers, box) {
  const tiles = new Map();
  layers.forEach((layer, k) => {
    if (!layer.length) return;
    const boxes = layer.map((r) => ClipperLib.JS.BoundsOfPaths([r], 1)), all = ClipperLib.JS.BoundsOfPaths(layer, 1);
    const from = (v, limit) => (box ? limit / TILE : Math.floor(v / T)), to = (v, limit) => (box ? limit / TILE - 1 : Math.floor(v / T));
    for (let tx = from(all.left, box?.[0]); tx <= to(all.right, box?.[2]); tx++) for (let tz = from(all.top, box?.[1]); tz <= to(all.bottom, box?.[3]); tz++) {
      // Keep containing outer rings and holes even if no vertex falls inside the tile.
      const nearby = layer.filter((_, i) => boxes[i].right >= tx * T && boxes[i].left <= (tx + 1) * T && boxes[i].top <= (tz + 1) * T && boxes[i].bottom >= tz * T);
      if (!nearby.length) continue;
      const c = new ClipperLib.Clipper();
      c.AddPaths(nearby, PolyType.ptSubject, true);
      c.AddPath([{ X: tx * T, Y: tz * T }, { X: (tx + 1) * T, Y: tz * T }, { X: (tx + 1) * T, Y: (tz + 1) * T }, { X: tx * T, Y: (tz + 1) * T }], PolyType.ptClip, true);
      const tree = new ClipperLib.PolyTree();
      c.Execute(ClipType.ctIntersection, tree, PolyFillType.pftNonZero, PolyFillType.pftNonZero);
      const shapes = ClipperLib.JS.PolyTreeToExPolygons(tree);
      if (!shapes.length) continue;
      const key = tx + ':' + tz;
      let tile = tiles.get(key); if (!tile) tiles.set(key, tile = { tx, tz, verts: [], tris: [] });
      for (const { outer, holes } of shapes) {
        const flat = [], holeAt = [], base = tile.verts.length / 3;
        for (const p of outer) flat.push(p.X, p.Y);
        for (const hole of holes) { holeAt.push(flat.length / 2); for (const p of hole) flat.push(p.X, p.Y); }
        const index = earcut(flat, holeAt);
        // decimetres from the tile corner; the 2 dm skirt keeps rounding inside the unsigned range
        for (let i = 0; i < flat.length; i += 2) tile.verts.push(Math.round((flat[i] - tx * T) / 10) + 2, Math.round((flat[i + 1] - tz * T) / 10) + 2, k);
        for (const i of index) tile.tris.push(base + i);
      }
    }
  });
  return [...tiles.values()];
}
// A city block is 1.5 km square. The shapes are local, so each block can be made by itself: one union of the whole city
// took minutes, and four workers share the blocks.
const SPAN = 3 * TILE, blocks = [];
if (unified) {
  const seen = new Set();
  for (const w of ways) for (let i = 1; i < w.pts.length; i++) {
    const [ax, az] = w.pts[i - 1], [bx, bz] = w.pts[i], reach = streetWidth(w) / 2 + 8;
    for (let x = Math.floor((Math.min(ax, bx) - reach) / SPAN); x <= Math.floor((Math.max(ax, bx) + reach) / SPAN); x++)
      for (let z = Math.floor((Math.min(az, bz) - reach) / SPAN); z <= Math.floor((Math.max(az, bz) + reach) / SPAN); z++) seen.add(x + ':' + z);
  }
  for (const k of [...seen].sort()) { const [x, z] = k.split(':').map(Number); blocks.push([x * SPAN, z * SPAN, (x + 1) * SPAN, (z + 1) * SPAN]); }
} else blocks.push(null);
const bake = (box) => { const layers = layersOf(box); return layers ? tilesOf(layers, box) : []; };
if (!isMainThread) {
  parentPort.on('message', (i) => (i === null ? process.exit(0) : parentPort.postMessage([i, bake(blocks[i])])));
  await new Promise(() => {});
}
console.time('surface');
let made;
if (blocks.length === 1) made = [bake(blocks[0])];
else {
  made = []; let next = 0;
  await Promise.all(Array.from({ length: 4 }, () => new Promise((done, fail) => {
    const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) });
    const more = () => { if (next < blocks.length) worker.postMessage(next++); else { worker.postMessage(null); done(); } };
    worker.on('message', ([i, tiles]) => { made[i] = tiles; more(); });
    worker.on('error', fail);
    more();
  })));
}
const tiles = new Map(made.flat().map((t) => [t.tx + ':' + t.tz, t]));
console.timeEnd('surface');

// ---------------------------------------------------------------- pack
// header: "STM1", tile size (m, u16), layer count (u16), tile count (u32)
// tile:   tx, tz (i16), vertex count (u32), index count (u32), vertices (u16 x dm, u16 z dm, u8 layer, u8 0), indices (u16 or u32)
let bytes = 12, vertices = 0, triangles = 0;
for (const t of tiles.values()) { const n = t.verts.length / 3; bytes += 12 + n * 6 + t.tris.length * (n > 65535 ? 4 : 2); bytes += bytes % 4 ? 4 - bytes % 4 : 0; vertices += n; triangles += t.tris.length / 3; }
const buffer = Buffer.alloc(bytes); let o = 0;
buffer.write('STM1', o); o += 4; buffer.writeUInt16LE(TILE, o); o += 2; buffer.writeUInt16LE(unified ? 7 : 6, o); o += 2; buffer.writeUInt32LE(tiles.size, o); o += 4;
for (const t of tiles.values()) {
  const n = t.verts.length / 3, wide = n > 65535;
  buffer.writeInt16LE(t.tx, o); buffer.writeInt16LE(t.tz, o + 2); buffer.writeUInt32LE(n, o + 4); buffer.writeUInt32LE(t.tris.length, o + 8); o += 12;
  for (let i = 0; i < n; i++) { buffer.writeUInt16LE(t.verts[i * 3], o); buffer.writeUInt16LE(t.verts[i * 3 + 1], o + 2); buffer.writeUInt8(t.verts[i * 3 + 2], o + 4); o += 6; }
  for (const i of t.tris) { if (wide) { buffer.writeUInt32LE(i, o); o += 4; } else { buffer.writeUInt16LE(i, o); o += 2; } }
  if (o % 4) o += 4 - o % 4;
}
const packed = zlib.gzipSync(buffer, { level: 9 });
if (!unified && !elsewhere) fs.writeFileSync(path.join(OSM, 'streetmesh.bin.gz'), packed);
console.log(`${ways.length} ways -> ${tiles.size} tiles, ${vertices} vertices, ${triangles} triangles, ${(bytes / 1e6).toFixed(2)} MB (${(packed.length / 1e6).toFixed(2)} MB gzipped)`);

const { partitionStreets } = await import('./partition-streets.mjs');
const partition = partitionStreets(buffer, path.join(outputDir,'chunks'));
if (unified) {
  const original = candidate >= 0 ? new Set() : new Set(JSON.parse(fs.readFileSync(path.join(OSM,'chunks/index.json'))).tiles.map(t=>t.file));
  for(const t of partition.tiles) if(original.has(t.file)){
    fs.unlinkSync(path.join(outputDir,'chunks',t.file));
    t.file='../'+t.file;
  }
  fs.writeFileSync(path.join(outputDir,'streets-index.json'),JSON.stringify(partition));
}
