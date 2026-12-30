// The two lanes over the Mithapur flyover, up from the Mithapur road to the station and back down. No street of the city
// carries them (cityStreetActivity leaves bridges out), and the deck arrives with the station district, long after the
// lanes of the city were joined: they stay closed until then, are laid on the deck as it stands, and are joined to the
// lanes at both ends (traffic-bridge.js). Plan lines are OpenStreetMap's (1499227497, 498, 493 and 494 with the
// two-way piece 501 between the carriageways, on the left half of it); city metres.
import { OpenLane } from './lanes.js';

const LINES = [
  // from the northbound lane beside the divider, left of the island, to the northbound carriageway on the station side
  { name: 'Mithapur flyover up', from: 0, line: [[-3060.5, -405.1], [-3052, -404.3], [-3046, -401.9], [-3040, -398.9], [-3034, -396.9], [-3026, -395.6],
    [-2958.5, -379.4], [-2832.6, -348.6], [-2754.2, -328.1], [-2702.5, -314.6], [-2671.3, -308.3], [-2573.2, -291.7], [-2504, -283.2], [-2462.9, -279.1],
    [-2395.8, -275.1], [-2354.1, -274.7], [-2341.7, -276.6], [-2332.8, -280.8], [-2323, -287.6], [-2307.8, -298.7], [-2295.2, -303], [-2278, -303.5],
    [-2232.4, -305.1], [-2182.5, -307.8], [-2145, -310.6], [-2133.5, -309.2], [-2120.9, -306.1], [-2116.6, -303], [-2110.3, -297.2], [-2097, -282.2],
    [-2093.8, -279.2], [-2090.8, -278.6], [-2088, -278.2], [-2086, -276.2], [-2083.7, -271], [-2081.8, -265.3], [-2080.1, -259.6]] },
  // from the end of the street that comes up beside the railway, left at the deck, and into the southbound lane
  { name: 'Mithapur flyover down', from: 7, line: [[-2071.6, -76], [-2070.9, -83.3], [-2071.3, -89], [-2075, -129.8], [-2082.9, -218.4], [-2087.3, -256],
    [-2091.6, -268], [-2095.1, -274.7], [-2113, -294.8], [-2119.1, -300.3], [-2122.3, -302.7], [-2133.4, -305.7], [-2138.6, -303.7], [-2217.2, -298.7],
    [-2282.7, -296], [-2296.1, -294.9], [-2304.5, -291.2], [-2314.4, -285], [-2329.3, -274.1], [-2340.3, -269], [-2355.4, -266.9], [-2378.2, -267],
    [-2455.9, -270.8], [-2504, -275.3], [-2555.3, -281.4], [-2618.3, -291.2], [-2670.5, -300.4], [-2697.6, -306.3], [-2719.6, -312.2], [-2793.6, -331.8],
    [-2875.5, -351.9], [-2971, -375.4], [-3029, -389.7], [-3040.4, -391.9], [-3049, -391.3], [-3057.8, -392.8], [-3063.3, -395.1]] },
];

export function stationLanes(world) {
  return LINES.map(({ name, from, line }) => {
    const lane = new OpenLane(line.map(([x, z]) => [x, z, world.terrainAt(x, z) + from]), name, false);
    return Object.assign(lane, { localSpeed: 8.5, general: true, deck: true, blind: true, from });
  });
}

// Puts a lane on the road that is there now, followed from its first metre so that it stays on its own level.
export function settleLane(lane, world) {
  const { n, x, z, y, pitch, spacing } = lane, run = new Float32Array(n);
  let level = world.terrainAt(x[0], z[0]) + lane.from;
  for (let i = 0; i < n; i++) run[i] = level = world.driveSurfaceAt(x[i], z[i], level + .1);
  // over about one wheelbase, as in fitLane
  for (let i = 0; i < n; i++) {
    let sum = 0, count = 0;
    for (let k = Math.max(0, i - 3); k <= Math.min(n - 1, i + 3); k++) { sum += run[k]; count++; }
    y[i] = sum / count;
  }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2); pitch[i] = -Math.atan2(y[b] - y[a], (b - a) * spacing); }
}

// Whether a deck or the flank of a ramp hangs too low for a car over a place at height y: a slab is up to 1.46 m deep.
export const lowOver = (world, x, z, y) => { const over = world.heightAt(x, z, y + 2.4) - y; return over > .6 && over < 3.8; };

// Metres of a station deck to one side (left 1, right -1) of a point on it, to its parapet or its edge. Null off the decks.
export function deckRoom(world, x, z, y, yaw, side, most) {
  const deck = (x, z) => { const h = world.stationHome ? world.deckAt(x, z, y + .3) : null; return h !== null && Math.abs(h - y) < .7; };
  if (!deck(x, z)) return null;
  const dx = Math.cos(yaw) * side, dz = -Math.sin(yaw) * side;
  let d = 0;
  while (d < most && deck(x + dx * (d + .2), z + dz * (d + .2)) && !world.bounds(x + dx * (d + .2), z + dz * (d + .2), .05, false, x, y)) d += .2;
  return Math.min(d, most);
}

// The lanes were drawn for the street below. Where one runs closer to the parapet of its deck than a car can, move it over.
export function clearParapet(lane, world, keep = 1.4) {
  const { n, x, z, y, yaw, spacing } = lane, off = new Float32Array(n);
  let any = false;
  for (let i = 0; i < n; i += 4) {
    if (y[i] - world.terrainAt(x[i], z[i]) < .6) continue;
    let left = deckRoom(world, x[i], z[i], y[i], yaw[i], 1, keep * 2), right = left === null ? null : deckRoom(world, x[i], z[i], y[i], yaw[i], -1, keep * 2);
    if (left === null) continue;
    // nor under the edge of the deck the slip road leaves, which lies higher than it for its first metres
    const slab = (side) => { for (let d = 0; d <= keep; d += .2) if (lowOver(world, x[i] + Math.cos(yaw[i]) * side * d, z[i] - Math.sin(yaw[i]) * side * d, y[i])) return d; return Infinity; };
    const under = [slab(1), slab(-1)];
    if (under[0] === 0) {
      // the line itself is under it: out on the side where it ends first
      let d = .2, side = 0;
      for (; d < 4 && !side; d += .2) for (const k of [1, -1]) if (!side && !lowOver(world, x[i] + Math.cos(yaw[i]) * k * d, z[i] - Math.sin(yaw[i]) * k * d, y[i])) side = k;
      if (side > 0) right = -d; else if (side < 0) left = -d;
    } else { left = Math.min(left, under[0]); right = Math.min(right, under[1]); }
    if (Math.min(left, right) >= keep) continue;
    const move = left + right < keep * 2 ? (left - right) / 2 : left < keep ? left - keep : keep - right;
    for (let k = i; k < Math.min(n, i + 4); k++) off[k] = move;
    any = true;
  }
  if (!any) return false;
  // spread each shift over some 12 m on either side of it
  const reach = Math.round(12 / spacing), px = x.slice(), pz = z.slice();
  const wide = off.map((_, i) => { let best = 0; for (let k = Math.max(0, i - 8); k <= Math.min(n - 1, i + 8); k++) if (Math.abs(off[k]) > Math.abs(best)) best = off[k]; return best; });
  for (let i = 0; i < n; i++) {
    let sum = 0, weight = 0;
    for (let k = Math.max(0, i - reach); k <= Math.min(n - 1, i + reach); k += 2) { const w = 1 - Math.abs(k - i) / (reach + 1), f = wide[k] ? 3 : 1; sum += wide[k] * w * f; weight += w * f; }
    x[i] = px[i] + Math.cos(yaw[i]) * sum / weight; z[i] = pz[i] - Math.sin(yaw[i]) * sum / weight;
  }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); yaw[i] = Math.atan2(x[b] - x[a], z[b] - z[a]); }
  return true;
}

// Joins lanes that were laid after the junctions of the city were worked out: the same tables for them and for whatever
// runs beside them, added to the big ones.
export function joinLanes(traffic, added) {
  const C = 8, key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C), cells = new Set();
  for (const p of added) for (let i = 0; i < p.n; i += 4) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) cells.add(key(p.x[i], p.z[i]) + a * 100003 + b);
  const near = (p) => { for (let i = 0; i < p.n; i += 8) if (cells.has(key(p.x[i], p.z[i]))) return true; return false; };
  const ids = traffic.paths.flatMap((p, i) => (p?.open && !p.residential && (added.includes(p) || near(p)) ? [i] : []));
  // Only the stretch of a street beside them is looked at, and enough on either side that no lane seems to end there.
  const from = new Map(), part = (p) => {
    if (added.includes(p)) return p;
    let a = p.n, b = 0;
    for (let i = 0; i < p.n; i += 8) if (cells.has(key(p.x[i], p.z[i]))) { a = Math.min(a, i); b = i; }
    const margin = Math.round(60 / p.spacing); a = Math.max(0, a - margin); b = Math.min(p.n, b + margin);
    const cut = Object.assign(Object.create(Object.getPrototypeOf(p)), p, { n: b - a, len: (b - a - 1) * p.spacing });
    for (const k of ['x', 'y', 'z', 'yaw']) cut[k] = p[k]?.subarray(a, b);
    from.set(cut, a * p.spacing);
    return cut;
  };
  // buildZones makes portals only where the first path is a mapped carriageway: one that is nowhere.
  const none = { mainline: true, open: true, bikesOnly: true, n: 1, len: 0, spacing: .5, x: [9e5], z: [9e5], y: [0], yaw: [0] };
  const all = { paths: [none, ...ids.map((i) => part(traffic.paths[i]))], stats: { zones: 0 } };
  traffic.buildZones.call(all);
  const mine = new Set(added.map((p) => all.paths.indexOf(p))), id = (i) => ids[i - 1], start = (i) => from.get(all.paths[i]) || 0;
  all.zones.forEach((list, k) => { for (const z of list) if (z.i === k && (mine.has(z.i) || mine.has(z.j))) {
    z.sI += start(z.i); z.sJ += start(z.j); z.i = id(z.i); z.j = id(z.j);
    traffic.zones[z.i].push(z); traffic.zones[z.j].push(z); traffic.stats.zones++;
  } });
  all.portals.forEach((list, k) => { for (const e of list) if (mine.has(k) || mine.has(e.j)) (traffic.portals[id(k)] ||= []).push({ ...e, j: id(e.j), s: e.s + start(k), next: e.next + start(e.j) }); });
}

// A driver leaves a street half way along only for a planned way. Give one to about every third of those who come up to
// the foot of the ramp in the lane beside it; the others stay on the street.
export function rampDrivers(traffic, up) {
  const id = traffic.paths.indexOf(up);
  let ways = null;
  return () => {
    const nav = traffic.living?.dispatch.nav;
    if (!nav || up.blind) return;
    ways ||= traffic.paths.flatMap((path, lane) => (traffic.portals[lane]?.some((e) => e.j === id && e.next < 2) ? nav.exits(path).filter((e) => e.dest === up && e.to < 20).map((edge) => ({ lane, edge })) : []));
    for (const { lane, edge } of ways) for (const v of traffic.byLane[lane]) {
      const left = edge.from - v.s;
      if (left < 45 || left > 60 || !v.mind || v.mind.route || v.plan || v.mind.pursuit || v.wreck || v.jacked) continue;
      if ((v.id * .618 + Math.floor(traffic.age / 7) * .37) % 1 < .34) v.mind.route = { turns: [{ ...edge }], dest: null, goal: 0, cost: 0 };
    }
    for (const v of traffic.byLane[id]) if (v.mind?.route?.dest === null && !v.mind.route.turns.length) v.mind.route = null;
  };
}
