import { golgharSlots } from './golghar-life.js';
import { trade } from './localities.js';
// Nehru Path traffic follows the baked OSM centerlines and the renderer's deck elevations.
// Some through lanes and surface connectors have missing or inconsistent OSM names.
import { rng } from '../core/geo.js';
import { pick, roadOf, shares } from '../vehicles/traffic-mix.js';
import { neighbourhoodTraffic } from './neighbourhood.js';
import { inBazaar, solidIn, spotBlocked } from './market.js';
import { SpatialGrid } from './city.js';
import { OpenLane, polyPoints } from './lanes.js';
import { pavedStreets, roadFrame, settleStreet, streetFootpath, streetLanes, streetWidth } from './network.js';
import { person } from '../people/person.js';

const joins = [
  [[-1017.2, -998.5], [-1180.8, -1724.5]], // westbound through carriageway past the High Court
  [[-1180.8, -1724.5], [-1330.1, -2037.6]],
  [[-1330.1, -2037.6], [-1347.8, -2073.3]],
  [[-1573.3, -2509.7], [-1484.5, -2368.5]], // west approach to Lohia Path Chakra
  [[-1484.5, -2368.5], [-1480.7, -2362.2]],
  [[-1496.6, -2356.3], [-1501.1, -2363.8]],
  [[-1501.1, -2363.8], [-1585.2, -2499.8]],
];
const service = [
  [[-1347.8, -2073.3], [-1374.3, -2243.8]], // surface exit toward the canal underpass
  [[-1374.3, -2243.8], [-1342.9, -2267.2]],
  [[-1480.7, -2362.2], [-1436.8, -2220.4]], // turn toward Serpentine Road below the deck
  [[-1436.8, -2220.4], [-1605.9, -1781.3]],
];
const pointKey = ([x, z]) => `${Math.round(x * 10)}:${Math.round(z * 10)}`;
const wayKey = ([a, b]) => pointKey(a) + '/' + pointKey(b);

// Keep lane chains on mapped endpoints and separate at changes in elevation. An offset is metres to the left of the
// middle, or a function of the width of the road at each point (points: x, z, y, width).
function appendRuns(routes, pieces, name, localSpeed, offsets, ramps = []) {
  const used = new Set();
  const byStart = new Map(pieces.map(piece => [pointKey(piece.ends[0]), piece]));
  const next = piece => {
    const following = byStart.get(pointKey(piece.ends[1]));
    if (!following || Math.abs(piece.points.at(-1)[2] - following.points[0][2]) > .75) return;
    const [x, z] = piece.points.at(-1), [ax, az] = piece.points.at(-2), [bx, bz] = following.points[1];
    const turn = (x - ax) * (bx - x) + (z - az) * (bz - z);
    if (turn > -0.35 * Math.hypot(x - ax, z - az) * Math.hypot(bx - x, bz - z)) return following;
  };
  const incoming = new Set(pieces.map(next));
  for (const first of [...pieces.filter(p => !incoming.has(p)), ...pieces]) {
    if (used.has(first)) continue;
    const points = [];
    for (let piece = first; piece && !used.has(piece); piece = next(piece)) {
      used.add(piece);
      // One name can cover a wide stretch and a narrow one. Where they meet the narrow one counts.
      const joint = points.at(-1), width = piece.points[0][3];
      if (joint?.[3] > width) joint[3] = width;
      points.push(...piece.points.slice(points.length ? 1 : 0).map(p => [...p]));
    }
    if (points.length < 2) continue;
    const frame = roadFrame(points);
    for (const offset of offsets) {
      const side = typeof offset === 'number' ? () => offset : offset;
      const line = points.map(([x, z, y, width], i) => [x - frame[i][0] * side(width), z - frame[i][1] * side(width), y]);
      const lane = new OpenLane(line, name, false);
      // the last metres of street below a slip road are short, but the traffic coming down needs them
      if (lane.len < 65 && !(lane.len > 40 && ramps.some(([x, z]) => Math.hypot(points[0][0] - x, points[0][1] - z) < 3))) continue;
      lane.localSpeed = localSpeed;
      lane.parallel = first;
      lane.curbLane = side(points[0][3]) > 0;
      routes.push(lane);
    }
  }
}

// Lanes of one direction as functions of the width at each point: as many as fit the narrowest stretch, against the
// divider on a one-way carriageway, on the left half of a two-way street (streetLanes, the painted lines agree).
const lanesFor = (width, oneWay) => streetLanes(width, oneWay).map((_, i, all) => w => {
  const here = streetLanes(w, oneWay);
  return here[Math.min(here.length - 1, Math.round(i * (here.length - 1) / Math.max(1, all.length - 1)))];
});
const typical = pieces => { let sum = 0, len = 0; for (const { points } of pieces) for (let i = 1; i < points.length; i++) { const d = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]); sum += d * points[i][3]; len += d; } return sum / (len || 1); };

export function baileyRoad(world, decks) {
  const roads = [], footways = [], keyMap = new Map();
  // the ends above are as mapped; the ways may have been moved onto their real carriageways
  const settled = list => list.map(ends => { const p = ends.map(e => [...e]); settleStreet(p, world.osm?.streetWidths); return p; });
  const joined = settled(joins), below = settled(service);
  const connections = new Set([...joined, ...below].map(wayKey));
  for (const st of world.streets) {
    if (st.br || st.cls > 1 || st.pts.length < 2) continue;
    const ends = [st.pts[0], st.pts.at(-1)];
    if (pointKey(ends[0]) === pointKey(ends[1])) continue;
    const named = /^Bailey Road/i.test(st.name || ''), key = wayKey(ends);
    if (!named && !connections.has(key)) continue;
    const way = { ...st, ends, points: st.pts.map(([x, z]) => [x, z, world.terrainAt(x, z) + .045, streetWidth(st)]) };
    keyMap.set(key, way);
    if (named) {
      roads.push(way);
      if (!/flyover/i.test(st.name)) footways.push(way);
    }
  }
  if (!roads.length) return null;
  for (const ends of joined) {
    const road = keyMap.get(wayKey(ends));
    if (road) { roads.push(road); footways.push(road); }
  }
  const spurs = below.map(ends => keyMap.get(wayKey(ends))).filter(Boolean);
  for (const road of spurs) footways.push(road);
  for (const deck of decks) if (/^Bailey Road Flyover$/i.test(deck.name) && deck.oneway) {
    roads.push({ ends: [deck.p[0], deck.p.at(-1)], points: polyPoints(deck, 0, deck.len).map(p => [p[0], p[1], p[2], 7.4]) });
  }

  const routes = [];
  // Two through lanes on every stretch, decks included, always the two beside the divider.
  appendRuns(routes, roads, 'Bailey Road through', 9.7, [1, 0].map(i => w => streetLanes(w, true)[i] ?? 0));
  appendRuns(routes, spurs, 'Bailey Road surface', 7.2, [1.1]);
  return { routes, footways };
}

const CITY_CORRIDORS = [
  [/^ashok raj\s*path/i, 'Ashok Rajpath', 6.1],
  [/^fraser road/i, 'Fraser Road', 6.8],
  [/^(east |west )?boring (canal road|road$|patliputra road)/i, 'Boring Road', 7.2],
  [/^exhibition road/i, 'Exhibition Road', 6.5],
  [/^dak bung/i, 'Dak Bunglow Road', 6.4],
  [/^buddha marg/i, 'Buddha Marg', 7.3],
  [/^rajendra path/i, 'Rajendra Path', 6.1],
  [/^station road/i, 'Station Road', 5.3],
  [/^kankarbagh( main)? road/i, 'Kankarbagh Main Road', 7],
];

export function cityStreetActivity(world) {
  const routes = [], footways = [];
  const atal = new Map();
  const addAtal = (points, lanes) => {
    if (!atal.has(lanes)) atal.set(lanes, []);
    atal.get(lanes).push({ ends: [points[0], points.at(-1)], points });
  };
  for (const deck of world.bridges.decks) {
    if (deck.kind === 'fly' && !deck.foot && !deck.slip && deck.len > 120 &&
        !/^Bailey Road Flyover$/i.test(deck.name)) {
      const begin = routes.length;
      const points = polyPoints(deck, 0, deck.len);
      const name = deck.tier ? 'Ashok Rajpath ' + (deck.tier === 2 ? 'Science College' : 'BN College') : deck.name || 'Flyover';
      const directions = deck.oneway ? [points] : [points, points.slice().reverse()];
      for (const line of directions) {
        const offsets = deck.oneway && deck.lanes > 1 ? [1.55,-1.55] : [deck.oneway ? 0 : 1.55];
        appendRuns(routes, [{ends:[line[0],line.at(-1)],points:line}], name, 9.5, offsets);
      }
      for (let i=begin;i<routes.length;i++) routes[i].general=true;
    }
    if (deck.kind === 'atal' && deck.oneway && !deck.foot) addAtal(deck.p.map(([x, z], i) => [x, z, deck.y[i]]), deck.lanes);
  }
  for (const link of world.bridges.links) {
    if (link.embankment && link.ow && /^Atal Path\b/i.test(link.n)) addAtal(link.p.map(([x, z], i) => [x, z, link.y[i]]), link.lanes);
  }
  for (const [pattern, name, speed] of CITY_CORRIDORS) {
    const one = [], two = [];
    for (const street of world.streets) {
      if (street.br || street.cls > 2 || street.pts.length < 2 || !pattern.test(street.name || '')) continue;
      const [first, last] = [street.pts[0], street.pts.at(-1)];
      if (pointKey(first) === pointKey(last)) continue;
      const points = street.pts.map(([x, z]) => [x, z, world.terrainAt(x, z) + 0.045, streetWidth(street)]);
      const ahead = { ends: [first, last], points }, back = { ends: [last, first], points: points.slice().reverse() };
      // a one-way carriageway drawn against its traffic is driven the mapped way
      if (street.ow) one.push(street.ow === -1 ? back : ahead); else two.push(ahead, back);
      footways.push(street);
    }
    // Packed streets retain source way order. Follow that order and stay left of the centreline.
    if (one.length) appendRuns(routes, one, name, speed, lanesFor(typical(one), true));
    if (two.length) appendRuns(routes, two, name, speed, lanesFor(typical(two), false));
  }
  // Every other main street (trunk, primary, secondary) carries borrowed local traffic too, on its real carriageway:
  // a two-way street both ways on the left half, the one-way carriageway of a divided road (OSM oneway, s.ow) its
  // mapped way only, in two lanes when it is wide enough. Without these the city off the named corridors had no
  // moving traffic at all. Stretches that other routes already drive are cut out later (trimCovered).
  const named = new Set(footways), groups = new Map();
  const ramps = world.bridges.links.filter((l) => l.ow === 1 && !l.foot).map((l) => l.p.at(-1));
  for (const street of world.streets) {
    if (street.br || street.cls > 2 || street.pts.length < 2 || named.has(street)) continue;
    if (Bailey.test(street.name || '')) continue;
    const [first, last] = [street.pts[0], street.pts.at(-1)];
    if (pointKey(first) === pointKey(last)) continue;
    const key = street.cls + '|' + (street.name || '') + '|' + (street.ow ? 'one' : 'two');
    const points = street.pts.map(([x, z]) => [x, z, world.terrainAt(x, z) + 0.045, streetWidth(street)]);
    if (street.crossSection?.kind === 'atal-main') {
      addAtal(street.ow === -1 ? points.reverse() : points, street.crossSection.lanes);
      continue;
    }
    if (street.crossSection?.kind === 'atal-service') footways.push(street);
    if (!groups.has(key)) groups.set(key, { cls: street.cls, name: street.name || '', one: !!street.ow, width: [], fwd: [], back: [] });
    const g = groups.get(key);
    const fwd = { ends: [first, last], points }, back = { ends: [last, first], points: points.slice().reverse() };
    g.width.push(streetWidth(street));
    if (street.ow === 1) g.fwd.push(fwd);
    else if (street.ow === -1) g.fwd.push(back);
    else { g.fwd.push(fwd); g.back.push(back); }
  }
  for (const g of groups.values()) {
    const width = g.width.reduce((a, b) => a + b, 0) / g.width.length, speed = [8.5, 7.2, 6.2][g.cls];
    const label = g.name || ['City arterial', 'City street', 'City street'][g.cls];
    const offsets = lanesFor(width, g.one);
    const before = routes.length;
    appendRuns(routes, g.fwd, label, speed, offsets, ramps);
    if (g.back.length) appendRuns(routes, g.back, label, speed, offsets);
    for (let i = before; i < routes.length; i++) routes[i].general = true;
  }
  for (const [lanes, pieces] of atal) {
    const offsets = Array.from({ length: lanes }, (_, i) => (lanes / 2 - i - .5) * 3.3);
    const before = routes.length;
    appendRuns(routes, pieces, 'Atal Path', 13, offsets);
    for (let i = before; i < routes.length; i++) routes[i].general = true;
  }
  return { routes: clearOfRamps(routes, world.bridges.decks), footways };
}

// The foot of a flyover comes down in the middle of its road, and its walls stand in the lane of the street that starts
// beside it. Such a lane ends before the wall and goes on after it.
function clearOfRamps(routes, decks) {
  const C = 12, feet = new Map(), key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C);
  for (const d of decks) if (!d.foot && d.y) d.p.forEach(([x, z], i) => { const k = key(x, z); if (!feet.has(k)) feet.set(k, []); feet.get(k).push(x, z, d.y[i], d.hwV + 1.15); });
  // a lane asks for the same nine cells again and again: they are gathered into one list
  const round = new Map(); let last = NaN, a = [];
  const barred = (x, z, y) => {
    const here = key(x, z);
    if (here !== last) {
      last = here; a = round.get(here);
      if (!a) {
        a = [];
        for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const of = feet.get(key(x + i * C, z + j * C)); if (of) for (const v of of) a.push(v); }
        round.set(here, a);
      }
    }
    for (let k = 0; k < a.length; k += 4) { const up = a[k + 2] - y; if (up > .35 && up < 3.4 && Math.hypot(a[k] - x, a[k + 1] - z) < a[k + 3]) return true; }
    return false;
  };
  return routes.flatMap((lane) => {
    const free = [];
    for (let i = 0; i < lane.n; i += 2) free.push(!barred(lane.x[i], lane.z[i], lane.y[i]));
    if (free.every(Boolean)) return [lane];
    const out = [];
    for (let a = 0; a < free.length; a++) {
      if (!free[a]) continue;
      let b = a; while (free[b + 1]) b++;
      if ((b - a) * 2 * lane.spacing >= 65) {
        const points = [];
        for (let i = a * 2; i <= b * 2; i += 2) points.push([lane.x[i], lane.z[i], lane.y[i]]);
        out.push(Object.assign(new OpenLane(points, lane.name, false), { localSpeed: lane.localSpeed, parallel: lane.parallel, curbLane: lane.curbLane, general: lane.general }));
      }
      a = b;
    }
    return out;
  });
}

// A shoulder-side lane is a poor fixed-heading start where the road curves.
export function atalDriveLane(world) {
  return world.cityStreetActivity?.routes.filter(lane =>
    lane.name === 'Atal Path' && lane.len > 4000 && lane.x[0] < lane.x.at(-1)).at(-1) ?? null;
}

export function sampleAtalDrive(lane, s, out = {}) {
  const pose = lane.sample(s, out);
  const back = lane.sample(s - 4, {}), front = lane.sample(s + 4, {});
  pose.yaw = Math.atan2(front.x - back.x, front.z - back.z);
  return pose;
}

const Bailey = /^Bailey Road/i;

// A general city-street lane laid over a road another route already drives (the Bailey Road joins, the station
// drive routes on Atal Path, a corridor) would put two streams of cars in one lane. Keep only the stretches of
// each general lane that run clear of every other route: none in the same direction within 4.5 m, none at all
// within 2 m. Pieces shorter than a lane needs are dropped.
export function trimCovered(lanes, others) {
  const C = 8, cells = new Map(), key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C);
  const groups = new Map(), group = (lane) => {   // lanes of one carriageway (side by side) never cover each other
    if (!lane.parallel) return -1;
    if (!groups.has(lane.parallel)) groups.set(lane.parallel, groups.size);
    return groups.get(lane.parallel);
  };
  const add = (lane) => {
    const g = group(lane);
    for (let i = 0; i < lane.n; i += 4) {
      const k = key(lane.x[i], lane.z[i]); let a = cells.get(k); if (!a) cells.set(k, a = []);
      a.push(lane.x[i], lane.z[i], lane.y ? lane.y[i] : 0, lane.yaw[i], g);
    }
  };
  for (const lane of others) add(lane);
  const covered = (x, z, y, yaw, g) => {
    const cx = Math.floor(x / C), cz = Math.floor(z / C);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const a = cells.get((cx + dx) * 100003 + cz + dz); if (!a) continue;
      for (let i = 0; i < a.length; i += 5) {
        if ((g >= 0 && a[i + 4] === g) || Math.abs(a[i + 2] - y) > 2) continue;
        const d2 = (a[i] - x) ** 2 + (a[i + 1] - z) ** 2;
        const c = Math.cos(a[i + 3] - yaw);   // crossing streets (junctions) never cover
        if ((d2 < 2 * 2 && Math.abs(c) > .8) || (d2 < 4.5 * 4.5 && c > .8)) return true;
      }
    }
    return false;
  };
  const out = [];
  let dropped = 0;
  for (const lane of lanes) {
    if (!lane.general) { out.push(lane); continue; }
    const free = [], g = group(lane);
    for (let i = 0; i < lane.n; i += 4) free.push(!covered(lane.x[i], lane.z[i], lane.y[i], lane.yaw[i], g));
    if (free.every(Boolean)) { out.push(lane); add(lane); continue; }
    dropped++;
    // the stretches clear of other routes, ending where they meet one
    for (let a = 0; a < free.length;) {
      if (!free[a]) { a++; continue; }
      let b = a; while (b + 1 < free.length && free[b + 1]) b++;
      const i0 = a * 4, i1 = (b === free.length - 1 ? lane.n - 1 : b * 4);
      if ((i1 - i0) * lane.spacing >= 65) {
        const pts = [];
        for (let i = i0; i <= i1; i += 4) pts.push([lane.x[i], lane.z[i], lane.y[i]]);
        if ((i1 - i0) % 4) pts.push([lane.x[i1], lane.z[i1], lane.y[i1]]);
        const piece = new OpenLane(pts, lane.name, false);
        Object.assign(piece, { localSpeed: lane.localSpeed, parallel: lane.parallel, curbLane: lane.curbLane, general: true });
        out.push(piece); add(piece);
      }
      a = b + 1;
    }
  }
  return { lanes: out, trimmed: dropped };
}

// Who comes when the pool has none of the kind that is wanted: the nearest to it first, then a bike, then anybody.
const INSTEAD = {
  bike: ['bike'], auto: ['auto', 'erick', 'bike'], erick: ['erick', 'auto', 'bike'], truck: ['truck', 'hatch', 'bike'],
  hatch: ['hatch', 'sedan', 'suv', 'bike'], sedan: ['sedan', 'hatch', 'suv', 'bike'], suv: ['suv', 'sedan', 'hatch', 'bike'],
};
const COMPACT = /^(Swift|Baleno|Alto|Creta|Brezza|Omni|Eeco|M800|Nano|City|Ambassador|AmbyTaxi|Ace)$/;
const REACH = 170, BEHIND = 150, AHEAD = 200;

// Borrow from the existing simulations and render batches only while the player is on this corridor.
// more: lanes with ids of their own, which may be closed for now (station-lanes.js).
export function localStreetTraffic(traffic, W, routes, firstLane, more = []) {
  const index = new SpatialGrid(110), nearby = new Set(), borrowed = new Map(), windows = new Map();
  const R = rng(19241), cap = traffic.quality.low ? 30 : traffic.quality.limited ? 52 : 72;
  for (const id of [...routes.map((_, i) => firstLane + i), ...more]) {
    const lane = traffic.paths[id];
    for (let j = 0; j < lane.n; j += 40) index.addBox(lane.x[j], lane.z[j], lane.x[j], lane.z[j], id);
  }
  const neighbourhood = W.unifiedCity && neighbourhoodTraffic(traffic,W);
  const eligible = traffic.vehicles.filter(v => !v.parked && v.lane < traffic.bubble.lanes &&
    (v.type === 'bike' || v.type === 'auto' || COMPACT.test(v.variant)));
  let due = 0, mix = 0, lastX, lastZ;
  const sample = {};
  const idle = [], spare = [];
  const available = v => !borrowed.has(v);
  const take = (wanted, strict = false) => {
    for (const kind of strict ? [wanted] : INSTEAD[wanted]) {
      const match = v => (v.variant === 'Erick' ? 'erick' : v.type) === kind && available(v);
      const v = idle.find(match) || spare.find(match);
      if (v) return v;
    }
    return !strict && (idle.find(available) || spare.find(available));
  };
  // Each street's shares, worked out once. Golden-ratio steps through them keep even a dozen vehicles near the shares.
  const kerbs = new Set(routes.filter(r => r.curbLane).map(r => r.parallel)), fasts = new Set(routes.filter(r => !r.curbLane).map(r => r.parallel));
  const wanted = lane => pick(lane.shares ||= shares(roadOf(lane.name, lane.x[lane.n >> 1], lane.z[lane.n >> 1]),
    !lane.parallel ? '' : lane.curbLane ? fasts.has(lane.parallel) && 'kerb' : kerbs.has(lane.parallel) && 'fast'), (mix++ * .6180339887) % 1);

  const release = (v, home) => {
    traffic.hide(v);
    v.lane = home.lane; v.latOff = home.offset; v.latBase = home.base;
    v.respawn = 0.3 + R();
    borrowed.delete(v);
  };
  return {
    windows,
    clearAt: (v) => {
      // Check the footprint at the nose, centre and tail, keeping lower and elevated lanes separate.
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      for (const axle of [-0.43, 0, 0.43]) {
        const x = v.x + fx * axle * v.dims.L, z = v.z + fz * axle * v.dims.L;
        if (W.audioBlockedAt(x, v.y + .65, z) || W.bounds(x, z, v.dims.W * .48, false, x, v.y)) return false;
      }
      return true;
    },
    update(focus, obstacles) {
      if (traffic.age < due) return;
      due = traffic.age + .28;
      const jumped = lastX !== undefined && Math.hypot(focus.x - lastX, focus.z - lastZ) > 135;
      lastX = focus.x; lastZ = focus.z;
      nearby.clear();
      windows.clear();
      index.around(focus.x, focus.z, REACH + 20, nearby);
      if (neighbourhood) neighbourhood(focus, borrowed, nearby);
      for (const id of nearby) {
        const lane = traffic.paths[id];
        if (lane.deck && lane.blind) continue;
        const s = lane.nearest(focus.x, focus.z, lane.len * .5, lane.n);
        const point = lane.sample(s, sample);
        const dist = Math.hypot(point.x - focus.x, point.z - focus.z);
        if (dist > REACH) continue;
        const lo = Math.max(5, s - BEHIND), hi = Math.min(lane.len - 8, s + AHEAD);
        if (hi - lo < 44) continue;
        if (lane.autoStand) {
          if (dist < 135) windows.set(id, { s, lo:0, hi:lane.len, rank:dist-15, busy:false,
            target:Math.max(2,Math.round((traffic.quality.low ? 7 : 12)*traffic.dens)), count:0, filling:false });
          continue;
        }
        if (lane.residential) {
          if (Math.abs(point.y - focus.y) > 3 || dist > 98) continue;
          windows.set(id, { s, lo, hi, rank:dist+24, busy:false, target:traffic.dens>.55 && !lane.bikesOnly?2:1, count:0, filling:false });
          continue;
        }
        // Where decks overlap, fill the player's own level before the parallel road below.
        const levelPenalty = Math.min(36, Math.max(0, Math.abs(point.y - focus.y) - 2) * 4);
        const rank = dist + levelPenalty + (lane.curbLane ? 0 : 9);
        const spacing = traffic.quality.low ? 32 : lane.general ? 29 : lane.curbLane ? 21 : 24;
        // Concentrate autos and two-wheelers on the nearest busy streets.
        // Retain the pool cap and back off when the renderer is under pressure.
        const busy = !traffic.quality.low && !traffic.quality.budget && dist < 95 && traffic.dens > .55;
        const target = Math.min(busy ? 16 : 12, Math.round((hi - lo) / (busy ? spacing * .74 : spacing)));
        windows.set(id, { s, lo, hi, rank, busy, target: Math.max(2, Math.round(target * traffic.dens)), count: 0, filling: false });
      }
      for (const [v, home] of borrowed) {
        const win = windows.get(v.lane);
        const ahead = win && v.s < win.hi + 50 && v.s > win.lo - 65;
        if (ahead || (!jumped && v.mind?.pursuit && win) || v.wreck || v.jacked || (v.active && !jumped && traffic.inView(v))) {
          if (win) win.count++;
          continue;
        }
        release(v, home);
      }
      if (!windows.size || borrowed.size >= cap) return;
      // Classify once per refresh instead of repeating visibility tests for every vacancy.
      idle.length = spare.length = 0;
      for (const v of eligible) {
        if (borrowed.has(v) || v.mind?.pursuit || v.wreck || v.jacked || v.rank > traffic.densFor(v)) continue;
        if (!v.active) idle.push(v);
        else if ((v.x - focus.x) ** 2 + (v.z - focus.z) ** 2 > 90000 && !traffic.inView(v)) spare.push(v);
      }
      const ordered = [...windows].sort(([, a], [, b]) => a.rank - b.rank);
      // Seed a little traffic on both approaches first. Otherwise the closest
      // lanes take the entire pool, leaving an empty street one block away.
      for (const fill of [false, true]) for (const [id, win] of ordered) {
        // Seed the first view as a platoon. Once underway, new vehicles feed in behind it.
        win.filling = win.count === 0;
        // A closed stand has no upstream feed. Seed the whole loop while
        // dressing the scene, before the visibility check for live arrivals.
        const limit = fill || traffic.paths[id].autoStand ? win.target : Math.min(2, win.target);
        while (win.count < limit && borrowed.size < cap) {
          // Take cars that are not being simulated first; a running one only from well away from the player, so
          // the corridor the player drives along (the Ganga Path beside a side street) keeps its own traffic.
          const residential = traffic.paths[id].residential;
          const v = traffic.paths[id].bikesOnly ? take('bike',true) : take(traffic.paths[id].autoStand && win.count%3 !== 2 ? 'auto' : residential ? (win.count ? 'auto' : 'bike') : wanted(traffic.paths[id]));
          if (!v) break;
          const home = { lane: v.lane, offset: v.latOff, base: v.latBase };
          borrowed.set(v, home);
          traffic.hide(v);
          v.lane = id; v.latOff = v.latBase = (R() - .5) * (traffic.paths[id].bikesOnly ? .28 : v.type === 'bike' ? 1.15 : .56) + (v.variant === 'Erick' ? .35 : 0);   // e-rickshaws crawl along the edge
          traffic.tryRespawn(v, focus, obstacles);
          if (!v.active) {
            release(v, home);
            break;
          }
          win.count++;
        }
        win.filling = false;
      }
    },
  };
}

// Leave a full pedestrian strip between a cart and the kerb. Use mapped vacant
// frontages and keep nearby stalls together so the busy areas read as streets.
export function streetThelaSpots(W, roads, quality) {
  const labels = ['CHAI', 'LITTI CHOKHA', 'PAAN', 'GOLGAPPA', 'SATTU SHARBAT', 'FRUITS', 'SAMOSA', 'CHANA'];
  const cells = new Set(), spots = [], paved = pavedStreets(W);
  for (const road of roads) {
    if (/flyover|underpass|overbridge|setu|bridge/i.test(road.name || '')) continue;
    const market = /^(fraser|dak ?bung|east |west |boring|bailey|ashok|kankarbagh|exhibition|rajendra)/i.test(road.name || '');
    const step = quality.low ? 65 : market ? 26 : 48;
    // A cart's wheels reach 1.5 m to its right and .7 m to its left: it stands whole on a broad walk, and on the open ground beyond a narrow one.
    const walk = streetFootpath(road), padOn = (side) => walk > 2.4 ? Math.max(1.42, walk - (side > 0 ? 1.65 : 1.15)) : Math.max(3.15, walk + 1.1);
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < 18) continue;
      const dx = (bx - ax) / length, dz = (bz - az) / length;
      for (let along = 8; along < length - 8; along += step) {
        for (const side of road.crossSection?.outside ? [-road.crossSection.outside] : [1, -1]) {
          const distance = streetWidth(road) / 2 + padOn(side);
          const x = ax + dx * along + dz * side * distance, z = az + dz * along - dx * side * distance;
          const key = Math.floor(x / (market ? 20 : 30)) + ':' + Math.floor(z / (market ? 20 : 30));
          const y = W.terrainAt(x, z) + (paved(x, z) ? .15 : .01);
          if (cells.has(key) || W.dividerAt?.(x, z) || W.streetCls(x, z, 1.35) >= 0
              || [-6.5, -3.6, 3.6, 6.5].some((d) => W.streetCls(x + dx * d, z + dz * d, 1.35) >= 0)   // the bow of a side street's corner
              || W.trafficSurfaceAt(x, z, y, .55) || spotBlocked(W, x, z, 1.35)
              || W.landClassAt(x, z) === 1 || W.overheadAt(x, z) != null) continue;
          const th = Math.atan2(dx, dz);
          if (solidIn(W, x + dz * .3, z - dx * .3, th, 1.25, 1.05, y)) continue;   // the whole cart, off the park wall
          spots.push({ x, z, y, th, side, dx, dz, trade:trade(road.name,x,z), kind: 'street', label: labels[spots.length % labels.length] });
          cells.add(key);
          break;
        }
      }
    }
  }
  return spots;
}

// Walkers use the shared character pool. Each strip is a short, clear part of the outer sidewalk.
export function streetCrowdLayout(W, roads, quality, stalls) {
  const grid = new SpatialGrid(100), near = new Set(), slots = new Set(), active = new Set();
  const R = rng(4352), cap = quality.low ? 65 : quality.limited ? 96 : 130;
  const frontages = new Set(roads);
  const streets = new Set([...frontages, ...(W.streets || [])]);
  for (const road of streets) {
    const local = !frontages.has(road);
    if (local && (road.br || road.cls < 3 || road.cls > 4)) continue;
    const curb = streetWidth(road) / 2;
    const market = /^(fraser|dak ?bung|east |west |boring|bailey|ashok|kankarbagh|station|rajendra|exhibition)/i.test(road.name || '');
    const bazaar = road.pts.some(([x,z]) => inBazaar(x,z));
    const busy = market || bazaar ? 0.96 : road.cls <= 2 ? 0.78 : 0.48;
    const spacing = local ? (quality.low ? 66 : 40)
      : bazaar ? (quality.low ? 9 : 5.5)
      : market ? (quality.low ? 15 : 10) : (quality.low ? 18 : 13);
    // Carry spacing across bends so extra OSM vertices don't increase crowd density.
    let remaining = 10, localSide = 1;
    for (let i = 1; i < road.pts.length; i++) {
      const [ax, az] = road.pts[i - 1], [bx, bz] = road.pts[i];
      const len = Math.hypot(bx - ax, bz - az);
      if (local && len < remaining + 4.2) {
        remaining = Math.max(4.2, remaining - len);
        continue;
      }
      if (len < 9) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      // Stagger the starting points on opposite sides of the road.
      const sides = road.crossSection?.outside ? [-road.crossSection.outside] : local ? [1] : [-1, 1];
      for (const edge of sides) for (let s = local ? remaining : edge > 0 ? 4.2 : 8.5; s < len - 4.2; s += spacing) {
        const side = local && !road.crossSection?.outside ? localSide : edge;
        if (local) {
          remaining = Math.max(4.2, s + spacing - len);
          localSide *= -1;
        }
        const offset = side * (curb + 1.18);
        const x = ax + dx * s + dz * offset, z = az + dz * s - dx * offset;
        const key = Math.round(x / 5) + ':' + Math.round(z / 5);
        if (slots.has(key)) continue;
        slots.add(key);
        grid.addBox(x, z, x, z, { x, z, dx, dz, side, yaw: Math.atan2(dx, dz), busy });
      }
    }
  }
  for (const st of stalls) {
    // Leave room for the seller's body and clearance checks outside the cart collider.
    const x = st.x - st.dz * st.side * 1.6, z = st.z + st.dx * st.side * 1.6;
    grid.addBox(x, z, x, z, { x, z, dx: st.dx, dz: st.dz,
      yaw: Math.atan2(-st.dz * st.side, st.dx * st.side), vendor: true, stall: st, busy: 0.96 });
  }
  for (const slot of golgharSlots(W)) grid.addBox(slot.x, slot.z, slot.x, slot.z, slot);
  for(const post of W.cityPosts || []) {
    const {x,z}=post.officer;
    grid.addBox(x,z,x,z,{x,z,dx:post.tx,dz:post.tz,post,
      yaw:Math.atan2(-post.nx-post.tx*.45,-post.nz-post.tz*.45)});
  }
  // A slot offset from one street's kerb can land on the asphalt of another (a parallel service road, a junction
  // mouth, a road whose drawn width differs): the drawn street surface says which it is (footpath or carriageway).
  // Until a streamed tile is published its surface is unknown, so no slot opens there yet.
  const onCarriageway = (x, z) => W.pedestrianRoadAt(x, z, W.walkAt(x, z, W.terrainAt(x, z)));
  const known = (x, z) => !W.streetTiles?.readyAt || W.streetTiles.readyAt(x, z);
  let tests = 0;   // surface questions asked by this call
  const clear = (x, z) => {
    tests++;
    const y = W.terrainAt(x, z);
    return known(x, z) && !onCarriageway(x, z) && !W.containsBuilding?.(x, z, .55) && !W.bounds(x, z, .45, true, x, y);
  };
  // Both feet on the same paving: nobody stands for minutes with one shoe on the kerb.
  const level = (x, z, y) => {
    const h = W.walkAt(x, z, y);
    return [[.24, 0], [-.24, 0], [0, .24], [0, -.24], [.17, .17], [-.17, .17], [.17, -.17], [-.17, -.17]].every(([a, b]) => Math.abs(W.walkAt(x + a, z + b, y) - h) < .06);
  };
  let next = 0, lastX, lastZ, arrivalUntil = 0, arriving = false;
  const layout = {
    stream(crowd, focus, t) {
      if (t < next) return;
      next = t + .45;
      // Refill the immediate vicinity after a map jump as pavement tiles appear.
      // Otherwise the no-pop-in rule keeps every nearby vendor hidden indefinitely.
      // The arrival lasts until the pavement under the player exists, however long the tile takes.
      if (lastX === undefined || Math.hypot(focus.x-lastX,focus.z-lastZ)>180) arriving=true;
      if (arriving) { arrivalUntil=t+4; arriving=!known(focus.x,focus.z); }
      lastX=focus.x; lastZ=focus.z;
      const distance = ({ x, z }) => Math.hypot(x - focus.x, z - focus.z);
      const count = active.size;
      // a slot that turns out to be on asphalt once its tile streams in (a teleport, a fast drive) closes too
      for (const slot of active) if (distance(slot) > 305 || (!slot.vendor && onCarriageway(slot.x, slot.z))) {
        if(slot.post) slot.post.agent=null;
        active.delete(slot);
      }
      if (active.size !== count) {
        const keep = p => p.districtLayout !== layout || active.has(p.sidewalk);
        crowd.people = crowd.people.filter(keep);
        crowd.away = crowd.away.filter(keep);
      }
      if (active.size >= cap) return;
      near.clear();
      const candidates = [];
      tests = 0;
      for (const slot of grid.around(focus.x, focus.z, 265, near)) {
        if (active.has(slot) || slot.retry > t) continue;
        const d = distance(slot);
        if (d >= 265) continue;
        slot.priority = d - (slot.post ? 400 : 0) - (slot.vendor ? 28 : 0);
        candidates.push(slot);
      }
      candidates.sort((a,b) => a.priority - b.priority);
      const addPerson = (person) => {
        // half a step aside from a kerb's edge, where there is room for it
        if (person.mode === 'stand' && !level(person.x, person.z, person.y)) for (const [a, b] of [[.25, 0], [-.25, 0], [0, .25], [0, -.25], [.4, 0], [-.4, 0], [0, .4], [0, -.4], [.4, .4], [-.4, .4], [.4, -.4], [-.4, -.4]]) {
          const px = person.x + a, pz = person.z + b, py = W.walkAt(px, pz, person.y);
          if (level(px, pz, py) && clear(px, pz)) { person.x = px; person.z = pz; person.y = py; break; }
        }
        crowd.initPerson(person);
        if ((t > arrivalUntil || distance(person) > 60) && crowd.shouldDefer?.(person)) { person.away = true; person.envSeen = true; crowd.away.push(person); }
        else crowd.people.push(person);
        crowd.envFresh = true;
      };
      for (const slot of candidates) {
        if (active.size >= cap || crowd.people.length >= crowd.layout.capacity - 10) break;
        // One free footpath takes some two hundred questions: a few slots per tick, except where the player has just arrived.
        if (t > arrivalUntil && tests > 500) { next = t + .05; break; }
        const { x, z, dx, dz, yaw } = slot;
        slot.retry = t + (known(x, z) ? 4 : 0);   // what is blocked now is still blocked at the next tick
        const clearStrip = (px, pz) => clear(px, pz) && clear(px + dz * .38, pz - dx * .38) && clear(px - dz * .38, pz + dx * .38);
        if (slot.post) {
          if (!clear(x,z)) continue;
          const officer=person({districtLayout:layout,sidewalk:slot,x,z,y:W.walkAt(x,z,W.terrainAt(x,z)),
            yaw,look:yaw,role:'police',zone:'pass',ar:'sidewalk',mode:'stand',act:'idle2',
            spd:0,v:1.25,timer:2,hp:3,path:[],keep:0,busy:1,fixedSpot:true});
          active.add(slot); addPerson(officer); slot.post.agent=officer;
          continue;
        }
        if (slot.vendor) {
          const st = slot.stall;
          const kTry = [
            // a thela has two stools on one of its long sides: he stands in the gap before them
            ...(st.side > 0 && (!st.model || st.model === 'thela') ? [[st.x + st.dz * 1.3 - st.dx * .3, st.z - st.dx * 1.3 - st.dz * .3]] : []),
            [st.x + st.dz * st.side * 1.38, st.z - st.dx * st.side * 1.38],
            [x, z],
            [st.x + st.dx * 1.75, st.z + st.dz * 1.75],
            [st.x - st.dx * 1.75, st.z - st.dz * 1.75],
          ];
          const kPos = kTry.find(([kx, kz]) => clear(kx, kz));
          if (!kPos) continue;
          active.add(slot);
          const [kx, kz] = kPos;
          const ky = W.walkAt(kx, kz, W.terrainAt(kx, kz));
          const kYaw = Math.atan2(st.x - kx, st.z - kz);
          const keeper = person({
            districtLayout: layout, sidewalk: slot, x: kx, z: kz, y: ky, yaw: kYaw, look: kYaw,
            zone: 'keeper', ar: 'sidewalk', mode: 'stand', act: 'serve', spd: 0, v: 1.05, timer: 2 + R() * 5,
            hp: 3, path: [], keep: R() * 0.25, busy: 0.96, tpl: 1,
          });
          addPerson(keeper);
          // Keep shoppers facing merchandise and leave the seller room to work.
          const shopping = !!st.model && st.model !== 'thela';
          const custCount = shopping && !quality.low ? (quality.limited ? 2 : 3) : R() < .68 ? 2 : 1;
          for (let ci = 0, added = 0; ci < 4 && added < custCount; ci++) {
            const side = shopping ? -1 : 1;
            const offset = side * (1.38 + (ci % 2) * .22);
            const cx = st.x + st.dz * st.side * offset + st.dx * ((ci - 1.5) * .86);
            const cz = st.z - st.dx * st.side * offset + st.dz * ((ci - 1.5) * .86);
            if (Math.hypot(cx-kx,cz-kz) < .72 || !shopping && st.side > 0 && ci === 2 || !clear(cx, cz)) continue;   // the third place is where the stools are
            const cy = W.walkAt(cx, cz, W.terrainAt(cx, cz));
            added++;
            addPerson(person({
              districtLayout: layout, sidewalk: slot, x: cx, z: cz, y: cy,
              yaw: Math.atan2(st.x - cx, st.z - cz), look: Math.atan2(st.x - cx, st.z - cz),
              zone: 'stall', ar: 'sidewalk', mode: 'stand', act: shopping ? (added === 1 ? 'idle2' : 'talk') : added === 1 ? 'eat' : 'talk', spd: 0,
              v: 1.05 + R() * .3, timer: 3 + R() * 9, hp: 3, path: [], keep: R() * .65, busy: 0.96, tpl: (R() * 7) | 0, keeper,
            }));
          }
          continue;
        }
        if (!clearStrip(x, z)) continue;
        // Sample more closely than a narrow gali, so a route cannot step across a traffic lane.
        let minD = 0, maxD = 0;
        for (let step = 1; step <= 48 && clearStrip(x + dx * step, z + dz * step); step++) maxD = step;
        for (let step = 1; step <= 48 && clearStrip(x - dx * step, z - dz * step); step++) minD = -step;
        if (maxD - minD < 6) continue;
        slot.minD = minD; slot.maxD = maxD;
        active.add(slot);
        const y = W.walkAt(x, z, W.terrainAt(x, z));
        const social = R() < 0.22;
        if (social && maxD - minD >= 10) {
          // Stationary conversational pair or commuter waiting for an auto along the kerb
          const roadYaw = Math.atan2(-dz * (slot.side || 1), dx * (slot.side || 1));
          const a = person({
            districtLayout: layout, sidewalk: slot, x, z, y, yaw: roadYaw + (R() - .5) * .5,
            zone: 'pass', ar: 'sidewalk', mode: 'stand', act: R() < .5 ? 'talk' : 'idle2', spd: 0,
            v: 1.02 + R() * .35, timer: 4 + R() * 10, hp: 3, path: [], keep: R() * .85, busy: slot.busy, tpl: (R() * 7) | 0, fixedSpot: true,
          });
          addPerson(a);
          const mx = x + dx * .9, mz = z + dz * .9;
          if (clear(mx, mz)) {
            const b = person({
              districtLayout: layout, sidewalk: slot, x: mx, z: mz, y: W.walkAt(mx, mz, W.terrainAt(mx, mz)),
              yaw: Math.atan2(x - mx, z - mz), look: Math.atan2(x - mx, z - mz),
              zone: 'pass', ar: 'sidewalk', mode: 'stand', act: 'talkI', spd: 0,
              v: 1.02 + R() * .35, timer: 4 + R() * 10, hp: 3, path: [], keep: R() * .85, busy: slot.busy, tpl: (R() * 7) | 0, fixedSpot: true, mate: a,
            });
            a.mate = b; a.look = Math.atan2(mx - x, mz - z); a.yaw = a.look;
            addPerson(b);
          }
        } else {
          const dir = R() < .5 ? 1 : -1;
          const passer = person({
            districtLayout: layout, sidewalk: slot, x, z, y, yaw: dir > 0 ? yaw : yaw + Math.PI,
            zone: 'pass', ar: 'sidewalk', mode: 'walk', spd: 0, v: 1.05 + R() * .42, timer: 2 + R() * 5,
            hp: 3, path: [{ x: x + dx * (dir > 0 ? maxD : minD), z: z + dz * (dir > 0 ? maxD : minD) }],
            keep: R() * .85, busy: slot.busy, tpl: (R() * 7) | 0,
          });
          addPerson(passer);
        }
      }
    },
    areaOf: p => p,
    toRail() {},
    standY: p => W.walkAt(p.x, p.z, p.y),
    decide(p, { go, stand }) {
      const { x, z, dx, dz, yaw, vendor, stall, minD = -8, maxD = 8 } = p.sidewalk;
      if (vendor && p.zone === 'keeper') {
        stand(4, 12, Math.atan2(stall.x-p.x,stall.z-p.z)); p.act = 'serve'; return true;
      }
      if (p.zone === 'stall' && stall) {
        stand(4, 14, Math.atan2(stall.x - p.x, stall.z - p.z) + (R() - .5) * .6);
        p.act = p.mate || R() < .55 ? 'talk' : stall.model ? 'idle2' : 'eat';
        return true;
      }
      if(p.sidewalk.post) {
        stand(2,5,yaw+(R()-.5)*.8);
        p.act=R()<.35?'agree':'idle2';
        return true;
      }
      if (p.fixedSpot) {
        const lookYaw = p.mate ? Math.atan2(p.mate.x - p.x, p.mate.z - p.z) : yaw + Math.PI * .5;
        stand(4, 14, lookYaw);
        p.act = p.mate ? (R() < .55 ? 'talk' : 'talkI') : R() < .35 ? 'phoneI' : 'idle2';
        return true;
      }
      if (R() < .24) {
        stand(3, 9, p.yaw + (R() - .5) * 1.1);
        p.act = R() < .35 ? 'phoneI' : 'idle2';
        return true;
      }
      const curD = (p.x - x) * dx + (p.z - z) * dz;
      const forward = curD < (minD + maxD) * .5 ? 1 : -1;
      const goalD = forward > 0 ? Math.min(maxD, curD + 16 + R() * 28) : Math.max(minD, curD - 16 - R() * 28);
      go([{ x: x + dx * goalD, z: z + dz * goalD }]);
      return true;
    },
    clamp(p) {
      if (p.zone === 'stall' || p.zone === 'keeper' || p.fixedSpot) return;
      const { x, z, dx, dz, minD = -8, maxD = 8 } = p.sidewalk;
      const rx = p.x - x, rz = p.z - z;
      const along = rx * dx + rz * dz, lat = rx * dz - rz * dx;
      if (along >= minD - 1.5 && along <= maxD + 1.5 && Math.abs(lat) < .75) { p.astray = false; return; }
      const ca = Math.max(minD, Math.min(maxD, along));
      const cl = Math.max(-.45, Math.min(.45, lat));
      const tx = x + dx * ca + dz * cl, tz = z + dz * ca - dx * cl;
      if (p.astray && Math.hypot(tx - p.x, tz - p.z) > .45) {
        // Ran off the pavement: walks back to it.
        if (p.mode === 'walk' && !p.path[0]?.round) p.path = [{ x: tx, z: tz }];
        return;
      }
      p.astray = false;
      p.x = tx; p.z = tz;
      p.path.length = 0;
    },
  };
  return layout;
}
