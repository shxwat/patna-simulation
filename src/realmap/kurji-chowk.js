// Kurji Chowk and the road from there to the Kurji bridge, as a passer-by sees them.
//
// verified (public rides and walks of 2023 - 2026, footprints of OpenStreetMap, a picture from above of March 2026):
//   three arms, no island; the turquoise five-storey block on the south corner (building 1482243434) over a row of shops,
//   two palmyra palms behind it; the low row under one red fascia on the west corner, two hoardings on its roof, the dark
//   grey block behind it; glass shop fronts lit after dark along the Patliputra road (kurji-chowk-shops.js); yellow and black dividers with square
//   ends on both divided arms, lamp poles in the one towards the hospital, a zebra at its mouth; signals on posts and on
//   long thin arms; autos in a line on the river side; barrows with umbrellas; bamboo heaps on the kerb; the tyre shop, the
//   "30" disc by a heap of rubbish, the painter's hut, the yellow market block behind a red wall, the green board
//   "Kurji Pul" and the pink house at the bridge; the medical tower with its gold band and pierced panels.
// guessed: which footprint the tower, the tyre shop, the yellow block and the pink house stand on (within some 40 m); all
//   heights, counted in storeys; every word on a shop board (plain words for the trade, no real firm); places of barrows.
import * as THREE from 'three';
import { A } from '../core/assets.js';
import { soilMaterial } from '../render/ground-pbr.js';
import { person } from '../people/person.js';
import { specFor } from './houses.js';
import { frame, holdFrontage, placeParts, takeGround } from './kurji-kit.js';
import { haatCrowd } from './kurji-haat-crowd.js';
import { plantTree } from './kurji-ground.js';
import { pavedStreets, streetWidth } from './network.js';
import { chowkSheet } from './kurji-chowk-sheet.js';
import { ChowkKit, inside, medicalTower, pinkHouse, redRow, tone, turquoise, tyreShop, wall, yellowMarket } from './kurji-chowk-blocks.js';
import { shopRow } from './kurji-chowk-shops.js';
import { BIKES, HEAPS, bamboo, barrow, cityService, discPost, divider, overhead, palmyra, parkedBikes, pipeRail, post, railPole, rubbish, signalLenses, signalPost, transformer, waitingRow } from './kurji-chowk-street.js';

const O = { x: 2064, z: -3063, yaw: 0 };
// The mapped footprints that get a house of their own here, each found by a point inside it.
const TURQUOISE = [[2044.9, -3058.3], [2038.1, -3048.7], [2025.3, -3057], [2027, -3060], [2025.1, -3061.4], [2022.8, -3058.7], [2013, -3065.2], [2020.8, -3076.8], [2030.5, -3070.2], [2026.3, -3064.1], [2029.4, -3061.6], [2033.3, -3067.4], [2045.3, -3059.7]];
const ROW = [[2066.9, -3112.1], [2077.4, -3105], [2079.3, -3107.7], [2092.3, -3099], [2084.9, -3087.1], [2078.5, -3077], [2072.3, -3074.2], [2050.9, -3088.3]];   // the notch behind the shops is roofed over
const SHOPS1 = [[2013.9, -3112.5], [2020, -3123.8], [2052.6, -3106.2], [2046.1, -3094]];
const SHOPS2 = [[1997.8, -3138.3], [2015.9, -3129], [2013, -3123.5], [2016.7, -3121.6], [2013.1, -3114.6], [1991.3, -3125.7]];
const TOWER = [[1937.1, -2968.5], [1942.3, -2974.8], [1966.4, -2955], [1956.2, -2942.6], [1930.6, -2963.7], [1935.6, -2969.8]];
const MARKET = [[2353.6, -3386.2], [2351, -3381.6], [2366.5, -3372.6], [2361.4, -3363.7], [2350.1, -3370.3], [2348.2, -3367], [2343.8, -3369.6], [2341.9, -3366.4], [2335.4, -3370.1], [2347, -3390.1]];
const PINK = [[2375, -3422.3], [2384, -3416.1], [2376.7, -3401.7], [2372.7, -3403.7], [2370.8, -3400.1], [2362.6, -3404.2], [2366.4, -3413]];
const OWN = [[2035, -3056, TURQUOISE], [2065, -3095, ROW], [2033, -3109, SHOPS1], [2003, -3126, SHOPS2], [1950, -2960, TOWER], [2349, -3377, MARKET], [2372, -3412, PINK]];
// Neighbours that keep the house the tiles give them, with the storeys and the colour they have in the pictures: tin huts on
// the river corner, the white estate behind the turquoise block, the lime-green house before the tyre shop.
const CHANGED = [
  [2093, -3043, { floors: 1, kind: 'shed', paint: 0xa8a39a }], [2099, -3050, { floors: 1, kind: 'shed', paint: 0xbab4a8 }], [2101, -3053, { floors: 1, kind: 'shed', paint: 0x8fa3a8 }],
  [2027, -3034, { paint: 0xdcdcd4 }], [2006, -3052, { paint: 0xd7d8d2 }], [2000, -3022, { paint: 0xdcdcd4 }], [1986, -3080, { paint: 0xcfd0ca }], [2099, -3123, { floors: 2, paint: 0x9dbb4a }],
];
const STOREY = 3.1, PLINTH = .45;

// Before a tile goes in: the ready-made walls of our own footprints sink under the ground, the changed ones to their height.
function correct(W, terrain) {
  const tiles = W.streetTiles, install = tiles?.onInstall;
  if (!install) return;
  tiles.onInstall = (tile, list, foliage) => {
    const jobs = [];
    for (const [x, z, own] of OWN) { const b = list.find((r) => inside(r.pts, x, z)); if (b) jobs.push([b, b.pts, terrain.at(x, z) - .8, own]); }
    for (const [x, z, change] of CHANGED) {
      const b = list.find((r) => inside(r.pts, x, z)); if (!b) continue;
      const s = Object.assign(specFor(b), change, { unfinished: false });
      if (change.floors) { s.top = b.h = PLINTH + s.floors * STOREY; if (s.kind === 'shed') s.parapet = 0; jobs.push([b, b.pts, terrain.at(x, z) + s.top - .3, null]); }
    }
    if (jobs.length) for (const mesh of tile.mesh?.children || []) {
      if (!mesh.castShadow) continue;   // the walls; the street does not cast
      const p = mesh.geometry.attributes.position, boxes = jobs.map(([, pts]) => [Math.min(...pts.map((q) => q[0])), Math.max(...pts.map((q) => q[0])), Math.min(...pts.map((q) => q[1])), Math.max(...pts.map((q) => q[1]))]); let touched = false;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), z = p.getZ(i);
        for (let j = 0; j < jobs.length; j++) { const [x0, x1, z0, z1] = boxes[j]; if (x > x0 && x < x1 && z > z0 && z < z1 && p.getY(i) > jobs[j][2] && inside(jobs[j][1], x, z)) { p.setY(i, jobs[j][2]); touched = true; break; } }
      }
      if (touched) p.needsUpdate = true;
    }
    for (const [b, , , own] of jobs) if (own) { b.noDetail = true; b.pts = own.map((q) => q.slice()); Object.assign(specFor(b), { kind: 'inst', floors: 1 }); }   // one floor: the shop boards of the bazaar streets hang on anything of three
    install(tile, list, foliage);
  };
}

// a road as a line one can walk along: s metres from its start, `off` to the left of the way it goes
const line = (pts) => (s, off = 0) => {
  let i = 1, l = 0;
  for (; ; i++) { l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (s <= l || i === pts.length - 1) break; s -= l; }
  const tx = (pts[i][0] - pts[i - 1][0]) / l, tz = (pts[i][1] - pts[i - 1][1]) / l;
  return { x: pts[i - 1][0] + tx * s + tz * off, z: pts[i - 1][1] + tz * s - tx * off, tx, tz };
};
const near = (a, x, z) => Math.hypot(a[0] - x, a[1] - z);

export function kurjiChowk(scene, W, terrain, solid, { low = false } = {}) {
  const S = chowkSheet(), R = S.regions, paved = pavedStreets(W), y0 = terrain.at(O.x, O.z), stats = { sheet: S.used };
  W.nightSet.push((n) => { S.lit.emissiveIntensity = .06 + .6 * n; S.lit.color.setScalar(.68 + .32 * n); });
  const groups = (k) => [[k.solid, solid], [k.print, S.lit], [k.flat, S.flat], [k.wear, S.wear], [k.glass, S.pane]];
  const place = (name, k, at, range) => { stats[name] = Math.round([...k.solid, ...k.print, ...k.flat, ...k.wear].reduce((n, g) => n + (g.index ? g.index.count : g.attributes.position.count) / 3, 0)); return placeParts(scene, { name, F: { x: at.x, z: at.z, yaw: 0 }, y: y0, groups: groups(k), range }); };
  const lift = (x, z) => (paved(x, z) ? .15 : 0);
  const box = (x, z, hw, hl, yaw, h, from = -.3) => W.addOBB(x, z, hw, hl, yaw, y0 + from, h - from);
  const clear = (x, z, r) => W.streetCls(x, z, r) < 0 && !W.containsBuilding(x, z, r) && !W.trafficSurfaceAt?.(x, z, y0, r) && !W.bounds?.(x, z, r, true, x, y0) && !W.dividerAt?.(x, z);
  // the first free place for a box hw by hl looking the way of F, a step at a time along `ways`
  const room = (F, hw, hl) => [-1, 0, 1].every((u) => [-1, 0, 1].every((v) => clear(...F.at(u * hw, v * hl), .15)));
  const seek = (make, tries, hw, hl) => { for (const t of tries) { const F = make(t); if (room(F, hw, hl)) return F; } return null; };
  const LAMPS = W.lampPos || [];
  correct(W, terrain);

  // ---- the three arms
  const roads = W.streets.filter((r) => !r.br && r.pts.some((p) => near(p, O.x, O.z) < 40)), way = (from, keep) => { const r = roads.filter(keep).sort((a, b) => b.pts.length - a.pts.length)[0]; if (!r) throw new Error('an arm of the crossing is missing'); const pts = r.pts.map((p) => p.slice()); if (near(pts[0], ...from) > near(pts.at(-1), ...from)) pts.reverse(); return { pts, half: streetWidth(r) / 2, at: line(pts) }; };
  const rajpath = /^ashok rajpath$/i, NW = way([2086, -3068], (r) => rajpath.test(r.name || '') && !r.ow);
  const SEin = way([2071, -3058], (r) => rajpath.test(r.name || '') && r.ow && r.pts.length > 8 && r.pts.some((p) => near(p, 2071, -3058) < 1)), SEout = way([2076.2, -3054.2], (r) => rajpath.test(r.name || '') && r.ow && r.pts.length > 8 && r.pts.some((p) => near(p, 2076.2, -3054.2) < 1));
  const SWout = way([2071, -3058], (r) => r.cls === 2 && r.pts.length > 8 && r.pts.some((p) => near(p, 2071, -3058) < 1)), SWin = way([2075.8, -3063.5], (r) => r.cls === 2 && r.pts.length > 8 && r.pts.some((p) => near(p, 2075.8, -3063.5) < 1));

  // ---- the houses
  const blocks = new ChowkKit(), shut = (list) => { for (const [x, z, hw, hl, yaw, h] of list) box(x, z, hw, hl, yaw, h); };
  shut(turquoise(blocks, R, TURQUOISE, O)); redRow(blocks, R, ROW, O);
  const kerbside = [];
  { const shops = new ChowkKit();
    for (const [pts, i, list] of [[SHOPS1, 3, [['cloth', 12, 12.8], ['pots', 7.2, 12.8], ['family', 10.2, 12.8], ['house', 7.7, 12.8]]], [SHOPS2, 4, [['drug', 7.3, 7.8], ['shoe', 8.6, 13.8], ['phone', 8.6, 13.8]]]]) {
      const row = shopRow(shops, R, pts, i, list, O), { F } = row; kerbside.push(row);
      const [x, z] = F.at(0, .75); box(x, z, F.L / 2, .75, F.yaw, .42); takeGround(W, F, 0, .8, F.L / 2, .9, .1);
      { const [u, v] = F.at(0, -.2); box(u, v, F.L / 2, .2, F.yaw, 6); }   // the panes and shutters: nobody walks into the rooms
      // low before the door: the light falls out of the shop on the footpath and leaves the wall above it dark
      for (const one of row.shops) if (one.spill[0] > .5) { const [u, v] = F.at(one.x, 2.3); LAMPS.push([u, y0 + 2.7, v, .1 + .07 * one.spill[0], y0]); }
    }
    const lod = place('Patliputra road shops, Kurji', shops, O, 900); lod.traverse((o) => { if (o.material === S.pane || o.material === S.wear) { o.castShadow = false; o.renderOrder = o.material === S.pane ? 2 : 1; } }); }
  for (const [i, d] of [[4, 2.1], [6, 2.1], [3, 2.1]]) { const F = wall(ROW, i); for (let a = -F.L / 2 + 3; a < F.L / 2; a += 7) { const [u, v] = F.at(a, d); LAMPS.push([u, y0 + 2.6, v, .16, y0]); } }   // low: the five barrows before it bring bulbs of their own, together they burned the walls out
  { const F = wall(ROW, 4); box(...F.at(0, .45), F.L / 2, .4, F.yaw, .3); }
  // the palms rise where the turquoise block and the white estate meet, a little back from the arm to the hospital
  let palms = 0;
  for (const [s, off, h] of [[28, -14.4, 19.5], [33.5, -15.6, 17.5]]) { const p = SEin.at(s, off), F = seek(([u, v]) => frame(p.x + u, p.z + v, 0, 1), [[0, 0], [1, 1], [-1, -1], [1, -1], [-1, 1], [2, 0], [0, 2], [-2, 0], [0, -2], [3, 1], [-3, -1]], .5, .5); if (F) { palmyra(blocks, F.x - O.x, F.z - O.z, h, 5 + palms++); box(F.x, F.z, .33, .33, 0, h); } }
  stats.palms = palms;
  place('Kurji Chowk', blocks, O, 1500);
  const T0 = { x: 1950, z: -2958 }, tower = new ChowkKit(); medicalTower(tower, R, TOWER, 2, T0); place('Medical tower, Kurji', tower, T0, 1700);
  { const F = wall(TOWER, 2); takeGround(W, F, 0, 2, F.L / 2, 2.4, .2); for (const a of [-5, 0, 5]) { const [u, v] = F.at(a, 3.5); LAMPS.push([u, y0 + 4.5, v, .9, y0]); } }
  const B0 = { x: 2358, z: -3395 }, bridgeEnd = new ChowkKit(); shut(yellowMarket(bridgeEnd, R, MARKET, 8, B0)); pinkHouse(bridgeEnd, R, PINK, B0); place('Yellow market and pink house, Kurji bridge', bridgeEnd, B0, 1400);
  { const F = wall(MARKET, 8); takeGround(W, F, 0, 1.7, F.L / 2, 1.8, .2); }

  // ---- dividers on both divided arms: a line midway between the carriageways, open where a way or a lane crosses
  const middle = (a, b, s0, s1) => {
    // the lanes that can cross it: every point of the line lies between the two arms
    const ends = [a.at(s0), a.at(s1)], xs = [...a.pts, ...b.pts, ...ends.map((p) => [p.x, p.z])], [x0, x1, z0, z1] = [0, 1].flatMap((i) => [Math.min(...xs.map((p) => p[i])) - 6, Math.max(...xs.map((p) => p[i])) + 6]);
    const lanes = W.streets.filter((r) => !r.br && !(r.ow && r.pts.length > 4) && r.pts.some(([x, z]) => x > x0 && x < x1 && z > z0 && z < z1));
    const runs = []; let run = [], last = null;
    for (let s = s0; s < s1; s += .1) {
      const p = a.at(s); let best = null, d = 99;
      for (let i = 1; i < b.pts.length; i++) { const [ax, az] = b.pts[i - 1], [bx, bz] = b.pts[i], l2 = (bx - ax) ** 2 + (bz - az) ** 2, t = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.z - az) * (bz - az)) / l2)), u = ax + (bx - ax) * t, v = az + (bz - az) * t, e = Math.hypot(u - p.x, v - p.z); if (e < d) { d = e; best = [u, v]; } }
      const x = (p.x + best[0]) / 2, z = (p.z + best[1]) / 2;
      if (last && Math.hypot(x - last[0], z - last[1]) < .5) continue;
      last = [x, z];
      const cut = d < 5.2 || d > 11 || W.dividerAt?.(x, z) || W.overheadAt?.(x, z) != null || lanes.some((r) => { if (!r.pts.some((q) => near(q, x, z) < 5.2)) return false; for (let i = 1; i < r.pts.length; i++) { const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1, t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2)); if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < 4.6 && Math.min(near([ax, az], x, z), near([bx, bz], x, z)) < 9) return true; } return false; });
      if (cut) { if (run.length > 12) runs.push(run); run = []; } else run.push([x, z]);
    }
    if (run.length > 12) runs.push(run);
    return runs;
  };
  const walls = [], chunks = new Map(), lampHeads = [];
  for (const [a, b, s0, s1, lamps] of [[SEin, SEout, 15.5, 430, true], [SWin, SWout, 13, 175, false]]) for (const run of middle(a, b, s0, s1)) for (let i = 0; i < run.length - 1; i += 280) {
    const part = run.slice(i, i + 281); if (part.length < 3) continue;
    const at = { x: part[part.length >> 1][0], z: part[part.length >> 1][1] }, k = new ChowkKit();
    for (const head of divider(k, part, at, lamps)) { lampHeads.push(head); LAMPS.push([head[0], y0 + 8.9, head[2], 1.05, y0]); const g = new THREE.PlaneGeometry(.52, .2).rotateX(Math.PI / 2), uv = g.attributes.uv, [u0, v0, u1, v1] = R.bulb; for (let q = 0; q < uv.count; q++) uv.setXY(q, (u0 + u1) / 2, (v0 + v1) / 2); k.print.push(tone(g.translate(head[0] - at.x, 9.015, head[2] - at.z), 1.6)); }
    chunks.set(chunks.size, [k, at]);
    for (let j = 0; j < part.length - 1; j += 8) { const p = part[j], q = part[Math.min(j + 8, part.length - 1)], w = W.addOBB((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, .26, Math.hypot(q[0] - p[0], q[1] - p[1]) / 2, Math.atan2(q[0] - p[0], q[1] - p[1])); w.divider = true; w.top = y0 + .64; walls.push(w); }
    stats.divider = (stats.divider || 0) + Math.round(part.length / 2);
  }
  for (const [k, at] of chunks.values()) place('Kurji Chowk divider', k, at, 620);
  const before = W.dividerAt;
  W.dividerAt = (x, z) => before?.(x, z) || x > 1640 && x < 2090 && z > -3170 && z < -2640 && walls.some((o) => { const dx = x - o.x, dz = z - o.z; return Math.abs(dx * o.c - dz * o.s) < 1.6 && Math.abs(dx * o.s + dz * o.c) < o.hl + .5; });

  // ---- signals, each approach with its post at the near kerb on the left; the lamps follow the lights the traffic obeys
  const street = new ChowkKit(), posts = [];
  let traffic = null;   // the crowd's owner brings it
  const approach = (arm, s, reach, offset, { back = 0, same = null } = {}) => {
    const make = (t) => { const p = arm.at(s + t[0], (arm.half + .75 + t[1]) * arm.kerb); return frame(p.x, p.z, p.tx, p.tz); }, F = seek(make, [[0, 0], [1.5, 0], [0, .6], [3, 0], [3, .8], [4.5, 0], [6, .5], [-1.5, .3], [8, .5]], .2, .2);
    if (!F) return;
    street.mount(signalPost(reach), F, O, lift(F.x, F.z));
    box(F.x, F.z, .17, .17, F.yaw, 6); holdFrontage(W, F.x, F.z);
    const one = { F, y: y0 + lift(F.x, F.z), reach, offset, back, found: null, stop: () => (same === null ? one.found : posts[same]?.found) }; posts.push(one);
  };
  // The lines run away from the crossing: what comes in along them has its left on their right, `off` below nought.
  approach(Object.assign(SEin, { kerb: -1 }), 16.4, 6.6, 0, { back: 11.4 }); approach(Object.assign(SWin, { kerb: -1 }), 16, 5.4, 18); approach(Object.assign(NW, { kerb: -1 }), 9, 6.4, 0, { same: 0 });
  stats.signals = posts.length;
  // Our posts take the place of the plain ones in the road; the stop line towards the hospital moves back behind the zebra.
  const join = () => {
    const all = traffic?.signals?.approaches; if (!all) return false;
    for (const one of posts) {
      const { F } = one, hx = -Math.sin(F.yaw), hz = -Math.cos(F.yaw), mine = all.filter((q) => near([q.x, q.z], F.x, F.z) < 24 && Math.sin(q.yaw) * hx + Math.cos(q.yaw) * hz > .85);
      for (const q of mine) {
        q.head = false; one.found = q;
        const path = one.back && traffic.paths.find((p) => p.signals?.includes(q)); if (!path || q.s < one.back + 6) continue;
        const { s, y } = q, at = path.sample(s - one.back, {}); Object.assign(q, { s: s - one.back, x: at.x, z: at.z, y: at.y ?? y, yaw: at.yaw, sn: Math.sin(at.yaw), cs: Math.cos(at.yaw) });
      }
    }
    return true;
  };
  let joined = false;

  // ---- barrows, each with a man behind it: before the red row, at the south corner and on the river side
  const spots = [], stand = (arm, s, off, sheet = null) => {
    const make = (t) => { const p = arm.at(s + t, off), sign = Math.sign(off); return frame(p.x, p.z, -p.tz * sign, p.tx * sign); };   // it looks at the road
    const F = seek(make, [0, .8, -.8, 1.6, -1.6], 1.15, .75); if (!F) return;
    const nx = Math.sin(F.yaw), nz = Math.cos(F.yaw), up = lift(F.x, F.z);
    street.mount(barrow(spots.length * 7 + 3, sheet), F, O, up);
    box(F.x, F.z, 1.05, .55, F.yaw, 1.1); takeGround(W, F, 0, 0, 1.2, .7, .1);
    spots.push({ x: F.x, z: F.z, y: y0 + up, nx, nz, tx: nz, tz: -nx, yaw: F.yaw, open: true }); LAMPS.push(Object.assign([F.x, y0 + 2.1, F.z, .2], { stall: true }));
  };
  for (const [s, sheet] of [[14, null], [18.4, 0x2b62ad], [22.6, null], [27, null], [31.6, 0x2f7d55]]) stand(NW, s, NW.half + 2.6, sheet);
  for (const [s, sheet] of [[17, 0x2f8a5c], [21.5, null], [26, 0x2b62ad], [44, null]]) stand(SWout, s, SWout.half + 2.7, sheet);
  for (const [s, sheet] of [[66, null], [70.5, 0xd88a2c], [150, null]]) stand(SEout, s, SEout.half + 2.7, sheet);
  stats.barrows = spots.length;

  // ---- autos and e-rickshaws waiting for fares: a line on the river side with its nose to the crossing, some nose out opposite
  const waiting = [], wait = (variant, p, yaw) => { const F = frame(p.x, p.z, Math.sin(yaw), Math.cos(yaw)), vd = A.veh?.[variant]; if (!vd || !room(F, .75, 1.5)) return; waiting.push([p.x, y0 + lift(p.x, p.z), p.z, yaw, vd, variant]); box(p.x, p.z, vd.W / 2, vd.L / 2, yaw, vd.H, 0); takeGround(W, F, 0, 0, .7, 1.4, .1); };
  for (let i = 0; i < 12; i++) { const p = NW.at(21 + i * 3.7, -(NW.half + 1.35)); wait(i % 4 === 2 ? 'Erick' : 'Auto', p, Math.atan2(-p.tx, -p.tz) + .05 * Math.sin(i * 5)); }
  for (let i = 0; i < 4; i++) { const p = NW.at(38 + i * 2.2, NW.half + 2.1); wait(i % 2 ? 'Auto' : 'Erick', p, Math.atan2(-p.tz, p.tx) + .12 * Math.sin(i * 3)); }
  for (let i = 0; i < waiting.length; i += 4) waitingRow(scene, waiting.slice(i, i + 4));
  stats.stand = waiting.length;
  // city buses waiting in a line on the arm to the hospital, before the trees of the city side; six metres stay free to
  // the mouth of a lane, so that who comes out of it sees the road
  // Far off the light model that is green and white by itself stands for them; Bus_01 is blue.
  { const buses = [], vd = A.veh?.Bus;
    if (vd) for (let s = 52; s < 150 && buses.length < 3; s += 1.5) { const p = SEin.at(s, -(SEin.half + 1.75)), yaw = Math.atan2(-p.tx, -p.tz), F = frame(p.x, p.z, Math.sin(yaw), Math.cos(yaw)); if (!room(F, 1.35, vd.L / 2 + .3) || [-.5, -.35, -.2, .2, .35, .5].some((v) => !paved(...F.at(0, v * vd.L + v * 2)) || !clear(...F.at(0, v * vd.L + v * 2), .4)) || [2.5, 4, 5.5].some((d) => [-1, 1].some((e) => W.streetCls(...F.at(0, e * (vd.L / 2 + d)), .2) >= 0))) continue; buses.push([p.x, y0 + lift(p.x, p.z), p.z, yaw + .012 * Math.sin(s), vd, 'Bus']); box(p.x, p.z, 1.35, vd.L / 2, yaw, 3.1, 0); takeGround(W, F, 0, 0, 1.5, vd.L / 2, .1); s += vd.L + 1; }
    if (buses.length) waitingRow(scene, buses, { stand: 'Bus_02', near: 120, range: 320, skip: /^(Decal|Horn|Front_Badge|Cluster|Shift|Tyre_Text)/, repaint: cityService }); stats.buses = buses.map((b) => [Math.round(b[0]), Math.round(b[2])].join()); }

  // ---- signs, rail, transformer, hoarding, bamboo
  const set = (k, at, piece, F, solids = [[0, 0, .06, .06, 2.4]]) => { if (!F) return false; k.mount(piece, F, at, lift(F.x, F.z)); for (const [a, d, hw, hl, h] of solids) box(...F.at(a, d), hw, hl, F.yaw, h); holdFrontage(W, F.x, F.z); return true; };
  const facing = (arm, s, off, way = 1) => (t = 0) => { const p = arm.at(s + t, off); return frame(p.x, p.z, p.tx * way, p.tz * way); }, few = [0, 1, -1, 2, -2, 3, 4];
  set(street, O, discPost(R, 'stop', 2.1, .75), seek(facing(SWin, 19.5, -(SWin.half + .5)), few, .1, .1));
  set(street, O, post(R, 'walk', .62, .8, 2.15), seek(facing(NW, 17, -(NW.half + .45)), few, .1, .1));
  set(street, O, discPost(R, 'noPark', 2.15), seek(facing(SEin, 34, -(SEin.half + .6), 1), few, .1, .1));
  { const F = facing(NW, 13.2, -(NW.half + .32))(), rail = { ...frame(F.x, F.z, Math.cos(F.yaw), -Math.sin(F.yaw)) }; if (room(rail, 2.6, .1)) set(street, O, pipeRail(5.4), rail, [[0, 0, 2.7, .05, .95]]); }
  { const F = seek((t) => { const p = NW.at(14 + t, -(NW.half + 7.4)); return frame(p.x, p.z, p.tx * .8 - p.tz * -.6, p.tz * .8 + p.tx * -.6); }, few, 2.4, .2); if (F) { const s = post(R, 'hoard2', 4.8, 2.4, 2.3, { legs: 2, color: 0x55534e }); set(street, O, s, F, [[-2.25, -.05, .06, .06, 4.6], [2.25, -.05, .06, .06, 4.6]]); } }
  set(street, O, transformer(R), seek((t) => { const p = NW.at(50 + t, NW.half + 5.5); return frame(p.x, p.z, -p.tz, p.tx); }, [0, 2, -2, 4, -4, 6, 8], 1.4, .4), [[-1.15, 0, .13, .13, 8], [1.15, 0, .13, .13, 8], [3.4, .4, .1, .1, 8], [-.55, .15, .32, .17, 2.4], [.62, .15, .26, .14, 2.4]]);
  // trees before the turquoise block and on the river corner, as in the pictures
  for (const [arm, s, off, size, kind] of [[SWout, 33, 9.2, .55, 0], [SWout, 52, 8.6, .6, 1], [SEin, 44, -13.5, .5, 0], [SEout, 34, 9.5, .62, 1], [SEout, 48, 10.5, .7, 0], [NW, 6, -10.8, .5, 0]]) { const p = arm.at(s, off); if (clear(p.x, p.z, 1.2)) plantTree(W, terrain, p.x, p.z, size, kind); }

  // ---- zebra at the mouth of the arm to the hospital, kerb to kerb, in front of the divider's end
  // The five bars that every stop line of the city brings lie in it as well, .64 m apart about the middle of the lane.
  { const from = 12.4, a = SEin.at(from, .3 - SEin.half), b = SEout.at(from + .56, SEout.half - .3), l = Math.hypot(b.x - a.x, b.z - a.z), ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, t = SEin.at(from), lane = SEin.half - .3 - 1.52, P = [], C = [];
    for (let i = Math.ceil((.18 - lane) / .64); lane + i * .64 + .18 < l; i++) { if (Math.abs(i) < 3) continue; const u = lane + i * .64 - .18, x = a.x + ux * u - O.x, z = a.z + uz * u - O.z, worn = .82 + .18 * Math.abs(Math.sin(i * 3.1)); const q = [[x, z], [x + ux * .36, z + uz * .36], [x + ux * .36 + t.tx * 2.55, z + uz * .36 + t.tz * 2.55], [x + t.tx * 2.55, z + t.tz * 2.55]].map(([X, Z]) => [X, .072, Z]); const up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) - (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) > 0; for (const k of up ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { P.push(...q[k]); C.push(worn * .645, worn * .61, worn * .51); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.name = 'Kurji Chowk zebra'; m.position.set(O.x, y0, O.z); m.receiveShadow = true; scene.add(m); }
  // broken paving with earth in the holes, loose bricks, rubbish swept to the kerb
  { let n = 0; const arms = [[SWin, -1, 20, 112], [SWout, 1, 12, 112], [NW, 1, 10, 120], [NW, -1, 12, 80], [SEin, -1, 14, 120], [SEout, 1, 14, 120]];
    for (const [arm, side, from, to] of arms) for (let s = from, i = 0; s < to; s += 3.1 + 2.3 * Math.abs(Math.sin(i * 3.7)), i++) {
      const p = arm.at(s, side * (arm.half + .9 + 2 * Math.abs(Math.sin(i * 2.3 + from)))); if (!clear(p.x, p.z, .5) || !paved(p.x, p.z, .6)) continue;
      const size = 1.1 + 1.3 * Math.abs(Math.sin(i * 5.1)), g = new THREE.PlaneGeometry(size, size), [u0, v0, u1, v1] = R[i % 2 ? 'hole0' : 'hole1'], uv = g.attributes.uv; for (let q = 0; q < 4; q++) uv.setXY(q, u0 + (u1 - u0) * uv.getX(q), v0 + (v1 - v0) * uv.getY(q));
      street.wear.push(tone(g.rotateX(-Math.PI / 2).rotateY(i * 1.7).translate(p.x - O.x, .164, p.z - O.z))); n++;
      for (let q = 0; q < i % 4; q++) street.add(new THREE.BoxGeometry(.2, .06, .1).rotateY(q * 2.1 + i).rotateZ(.12 * q).translate(p.x - O.x + Math.sin(i + q * 2) * .5, .185, p.z - O.z + Math.cos(i * 2 + q) * .5), [0x7d4b3a, 0x8a5a44, 0x82796a][q]);
      if (i % 5 === 1) { const e = arm.at(s + 1.2, side * (arm.half + .42)); if (clear(e.x, e.z, .1)) { const heap = new ChowkKit(); rubbish(heap, 0, 0, .5, 1 + (i % 3) * .3, i + 3); street.mount(heap, frame(e.x, e.z, e.tx, e.tz), O, lift(e.x, e.z)); } }
    }
    // dust in blots over everything, the corners of the crossing too
    for (let i = 0; i < 150; i++) { const a = i * 2.4, q = 9 + 62 * Math.sqrt(i / 150), x = O.x + 8 + Math.cos(a) * q, z = O.z + Math.sin(a) * q, size = 3 + 3.4 * ((i * .37) % 1), half = size * .36; if (![[0, 0], [half, 0], [-half, 0], [0, half], [0, -half]].every(([u, v]) => paved(x + u, z + v) && W.streetCls(x + u, z + v, 0) < 0 && !W.containsBuilding(x + u, z + v, .1))) continue; const g = new THREE.PlaneGeometry(size, size), [u0, v0, u1, v1] = R.dust, uv = g.attributes.uv; for (let e = 0; e < 4; e++) uv.setXY(e, u0 + (u1 - u0) * uv.getX(e), v0 + (v1 - v0) * uv.getY(e)); street.wear.push(tone(g.rotateX(-Math.PI / 2).rotateY(i).translate(x - O.x, .16, z - O.z))); }
    for (let i = 0; i < 260; i++) { const [arm, side] = arms[i % 6], p = arm.at(9 + (i * 37.7) % 95, side * (arm.half - .5 + ((i * .618) % 1) ** 2 * 4.4)); if (W.containsBuilding(p.x, p.z, .2)) continue; const road = W.streetCls(p.x, p.z, 0) >= 0, s = .05 + .09 * ((i * .37) % 1); street.add(new THREE.PlaneGeometry(s * 1.5, s).rotateX(-Math.PI / 2 + .12 * Math.sin(i)).rotateY(i).translate(p.x - O.x, (road ? .075 : lift(p.x, p.z) + .035), p.z - O.z), [0xb5b0a2, 0x7a93a3, 0xa8a080, 0x8d6a4a, 0xc2beb2, 0x9a4a3a][i % 6]); }
    stats.holes = n; }
  // three rail poles and the cables from them over the crossing, to the roofs, the signals and the transformer
  { const holds = [], pole = (arm, s, off, options) => { const F = seek((t) => { const p = arm.at(s + t, off); return frame(p.x, p.z, p.tx, p.tz); }, [0, 1, -1, 2, -2, 3, 4, 5, 6, 8], .3, .3); if (!F) return null; box(F.x, F.z, .14, .14, F.yaw, 9); holdFrontage(W, F.x, F.z); const ends = railPole(street, F, O, options); holds.push(ends); return ends; };
    const west = pole(NW, 9.5, NW.half + 4.4, { stay: 1 }), south = pole(SWout, 12, SWout.half + 4.6, { stay: -1 }), river = pole(NW, 23, -(NW.half + 4.9), { stay: 0 }), east = pole(SEout, 24, SEout.half + 4.4, { stay: 0 }), road = pole(SWin, 58, -(SWin.half + 1.1), { stay: 0 }), up = pole(SWin, 25, -(SWin.half + 2.4), { stay: 0 }), hospital = pole(SEin, 34, -(SEin.half + 5), { stay: 1 });
    const spans = [], string = (a, b, sag, many = 13) => { if (!a || !b) return; const l = Math.hypot(a[0][0] - b[0][0], a[0][2] - b[0][2]); for (let i = 0; i < Math.min(many, a.length, b.length); i++) { const e = i < 8 ? i : i, slack = sag * l / 30 * (i < 8 ? .7 : 1.25 + .5 * Math.sin(i * 5)); spans.push([a[e], b[e], slack, i < 8 ? .011 : .016 + .008 * (i % 2)]); } };
    string(west, south, .9); string(west, river, .8); string(south, east, .9); string(river, east, 1, 9); string(west, up, .8); string(up, road, .8); string(south, hospital, .9); string(east, hospital, .7, 8);
    // to the houses: a fan of thin lines from every pole to a roof edge
    const fan = (from, x, z, h, n) => { if (from) for (let i = 0; i < n; i++) spans.push([from[(i * 3) % from.length], [x + Math.sin(i * 2) * 2.4, h - .35 * (i % 3), z + Math.cos(i * 3) * 1.4], .5 + .3 * (i % 3), .008 + .004 * (i % 2)]); };
    fan(west, 2078, -3077.5, 6.8, 6); fan(west, 2051.5, -3088, 6.9, 4); fan(south, 2045, -3059, 9.2, 5); fan(south, 2032, -3066, 6.3, 4); fan(up, 2046, -3094, 9.3, 5); fan(road, 2014, -3112, 6.6, 5); fan(river, 2099, -3050, 3.4, 4); fan(hospital, 2038, -3049, 6.2, 4);
    overhead(scene, spans, O, y0); stats.cables = [holds.length, spans.length]; }
  place('Kurji Chowk street', street, O, 420);

  // ---- the bamboo seller, on the river side of the arm to the hospital: his heaps lie along the kerb
  { const make = (t) => { const p = SEout.at(96 + t, SEout.half + 1.75); return frame(p.x, p.z, -p.tz, p.tx); }, fits = (F, [a, d, , l]) => [-.5, -.25, 0, .25, .5].every((u) => clear(...F.at(a + u * l, d), .5)); let best = null, most = 0;
    for (let t = 0; t <= 60; t += 3) { const F = make(t), n = HEAPS.filter((h) => fits(F, h)).length; if (n > most) { most = n; best = F; } }
    if (best) { const F = best, k = new ChowkKit(), at = { x: F.x, z: F.z }; bamboo(k, F, at, HEAPS.filter((h) => fits(F, h))); place('Bamboo seller, Kurji', k, at, 420); for (const [a, d, , l] of HEAPS) if (fits(F, [a, d, 0, l])) box(...F.at(a, d), l / 2, .8, F.yaw, .42); takeGround(W, F, 1, -.6, 15, 1.6, .2); stats.bamboo = [Math.round(F.x), Math.round(F.z), most]; } }

  // ---- on the way to the bridge
  const M0 = { x: 2160, z: -3172 }, road = new ChowkKit(), tyreWall = wall([[2145.8, -3177.5], [2154.7, -3169], [2150, -3163.5], [2140.8, -3172.3]], 1);
  tyreShop(road, R, tyreWall, tyreWall.L, M0); box(...tyreWall.at(0, 1.35), tyreWall.L / 2, 1.35, tyreWall.yaw, 3.3); box(...tyreWall.at(-tyreWall.L / 2 + .9, 3.35), .8, .35, tyreWall.yaw, 1.2); box(...tyreWall.at(tyreWall.L / 2 - .5, 3.3), .32, .32, tyreWall.yaw, 1); box(...tyreWall.at(.6, 3.5), .5, .25, tyreWall.yaw, .9); takeGround(W, tyreWall, 0, 2.2, tyreWall.L / 2, 2.2, .1);
  { const [u, v] = tyreWall.at(0, 3.6); LAMPS.push([u, y0 + 2.6, v, .4, y0]); }
  place('Tyre shop, Kurji', road, M0, 450);
  const far = new ChowkKit(), M1 = { x: 2250, z: -3270 };
  { const F = seek(facing(NW, 246, -(NW.half + .6), 1), few, .1, .1);
    if (set(far, M1, discPost(R, 'thirty', 2.05, .66), F)) { const s = new ChowkKit(), tone = [0xb9b4a6, 0x8f8a7c, 0x6a7f92, 0xcfcbbe, 0xa8986a, 0x6a6458, 0x8d6a5c, 0x77806c]; for (let i = 0; i < 130; i++) { const a = i * 2.4, r = Math.sqrt(i / 130), h = .3 * (1 - r * r), g = new THREE.IcosahedronGeometry(.045 + .065 * Math.abs(Math.sin(i * 7.7)), 0).scale(1.5, .45, 1).rotateY(i).rotateZ(Math.sin(i * 3) * .4).translate(1.1 + Math.sin(a) * r * .8 + .4, h + .02, -2.4 + Math.cos(a) * r * 1.9); s.add(g, tone[i % 8]); } far.mount(s, F, M1, lift(F.x, F.z)); } }
  { const F = seek((t) => { const p = NW.at(292 + t, -(NW.half + 5.2)); return frame(p.x, p.z, p.tz, -p.tx); }, [0, 3, -3, 6, 9, -6, -9, 12, 15], 1.5, 1.2);
    if (F) { const s = new ChowkKit().box(2.6, 2.2, 1.9, 0, -.2, 0, 0x7e8c8c).box(3, .06, 2.7, 0, 2.05, .3, 0x9aa3a2).box(1.1, 1.5, .03, .55, .3, .955, 0x2a2826).sign(R.painter, 1.9, 1.05, -.1, 2.15, 1.1).box(1.94, 1.08, .03, -.1, 2.14, 1.07, 0x5f5a50).sign(R.painter, .9, .55, -.8, .1, 1.35).box(.9, .55, .03, -.8, .1, 1.32, 0x5f5a50); set(far, M1, s, F, [[0, 0, 1.3, .95, 2.2], [-.8, 1.33, .45, .05, .6]]); takeGround(W, F, 0, 0, 1.4, 1.2, .1); stats.painter = [Math.round(F.x), Math.round(F.z)]; } }
  { const all = NW.pts.slice(1).reduce((n, p, i) => n + near(p, ...NW.pts[i]), 0); set(far, M1, post(R, 'pul', 2.2, 1, 2.35, { legs: 2, yellow: true }), seek(facing(NW, all - 16, NW.half + 1.6, -1), [0, 1.5, -1.5, 3, -3, 5, -5, -8, -11, -14, -18, -22], 1.1, .1), [[-.95, -.05, .08, .08, 3.3], [.95, -.05, .08, .08, 3.3]]); }
  place('Kurji road signs', far, M1, 420);

  // ---- dust from the kerb to the shops, thin on the paving
  const soil = soilMaterial({ grass: 0, damp: .3, paths: 1, color: 0xffffff, key: 'kurjiDust', polygonOffset: true }); soil.color.setRGB(1.2, 1.15, 1); soil.transparent = true; soil.depthWrite = false; soil.vertexColors = true;
  { const across = [[.08, .3], [.4, .92], [1.1, .8], [2.1, .58], [3.2, .74], [4.4, .82], [5.6, .5], [6.6, 0]], P = [], C = [], UV = [], I = [], row = across.length;
    for (const [arm, side, from, to] of [[NW, 1, 5, 340], [NW, -1, 5, 340], [SWin, -1, 9, 150], [SWout, 1, 9, 120], [SEin, -1, 9, 170], [SEout, 1, 9, 170]]) for (let i = 0; from + i * 2 < to; i++) across.forEach(([d, cover], j) => {
      const p = arm.at(from + i * 2, side * (arm.half + d)), shutOff = W.streetCls(p.x, p.z, d < 2 ? .05 : 1.2) >= 0 || W.containsBuilding(p.x, p.z, .1), patch = .78 + .22 * Math.sin(p.x * .53 + Math.sin(p.z * .31) * 1.7) * Math.cos(p.z * .47), end = Math.min(1, i / 3);
      P.push(p.x - O.x, lift(p.x, p.z) + .012, p.z - O.z); C.push(1, 1, 1, shutOff ? 0 : cover * patch * end); UV.push(d, i * 2);
      if (i && j) { const a = P.length / 3 - 2 - row, b = a + 1, c = a + row, e = c + 1; if ([a, b, c, e].some((q) => C[q * 4 + 3] > 0) && Math.abs(P[a * 3 + 1] - P[e * 3 + 1]) + Math.abs(P[b * 3 + 1] - P[c * 3 + 1]) < .01) { const turn = (P[b * 3] - P[a * 3]) * (P[c * 3 + 2] - P[a * 3 + 2]) - (P[b * 3 + 2] - P[a * 3 + 2]) * (P[c * 3] - P[a * 3]) > 0; I.push(...(turn ? [a, c, b, b, c, e] : [a, b, c, b, e, c])); } }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I); g.computeVertexNormals();
    g.computeBoundingSphere(); const m = new THREE.Mesh(g, soil); m.name = 'Kurji Chowk dust'; m.position.set(O.x, y0, O.z); m.receiveShadow = true; m.renderOrder = 1; scene.add(m);
  }

  // ---- what the shops throw on the footpath after dark: it multiplies what lies there, so that every slab still shows
  { const P = [], C = [], I = [], rows = 9;
    for (const { F, shops } of kerbside) for (const { x, w, spill: [k, ...tint] } of shops) for (let i = 0, n = Math.round(w / .8); i <= n; i++) for (let j = 0; j < rows; j++) {
      const d = 1.52 + j * .62, a = x + (i / n - .5) * (w + .6), [u, v] = F.at(a, d), gain = k * Math.exp(-(d - 1.5) / 1.9) * Math.min(1, (rows - 1 - j) / 3) * Math.min(1, i / 2, (n - i) / 2);
      const high = [d - .62, d, d + .62].some((e) => { const [p, q] = F.at(a, e); return W.streetCls(p, q, 0) < 0; });   // no dip under the edge of the footpath
      P.push(u - O.x, high ? .172 : .075, v - O.z); C.push(...tint.map((c) => c * gain));
      if (i && j) { const e = P.length / 3 - 1; I.push(e, e - 1, e - rows, e - rows, e - 1, e - rows - 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeBoundingSphere();
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.OneFactor, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }); m.forceSinglePass = true;
    const mesh = new THREE.Mesh(g, m); mesh.name = 'Kurji Chowk shop light'; mesh.position.set(O.x, y0, O.z); mesh.renderOrder = 4; mesh.visible = false; mesh.userData.noReflect = true; scene.add(mesh); W.nightSet.push((n) => { mesh.visible = n > .03; m.color.setScalar(n); }); }

  // ---- motorcycles packed along the kerb before the shops, and some before the red row and the turquoise block
  { const bikes = [], tilt = .84;
    const line = (arm, side, from, to, gap) => { for (let s = from, i = 0; s < to; i++, s += i % 9 === 8 ? 2.6 : 1.02 + .1 * Math.sin(i * 7)) { if (gap && Math.sin(i * 1.3) > .55) continue; const p = arm.at(s, side * (arm.half + .86 + .08 * Math.sin(i * 5))), yaw = Math.atan2(p.tz * side, -p.tx * side) + tilt + .1 * Math.sin(i * 11); if (!clear(p.x, p.z, .3) || LAMPS.some((l) => l.stall && Math.hypot(l[0] - p.x, l[2] - p.z) < 1.9)) continue; bikes.push([p.x, y0 + lift(p.x, p.z), p.z, yaw]); box(p.x, p.z, .36, .92, yaw, 1.15, 0); } };
    line(SWin, -1, 24, 104, false); line(SWout, 1, 50, 104, true);
    stats.bikes = bikes.length;
    // their models come down after the start, some later than others
    let calls = 0; const was = W.cityUpdate; W.cityUpdate = (camera) => { was?.(camera); if (calls < 0 || ++calls % 30) return; if (BIKES.every((n) => A.veh?.[n]) || calls > 3600 && BIKES.some((n) => A.veh?.[n])) { calls = -1; parkedBikes(scene, W, bikes); } }; }

  // ---- people: the barrow men and their buyers, two constables of the traffic police
  const duty = [[SEin, 17.5, -(SEin.half + 1.4)], [NW, 7, -(NW.half + 1.4)]].map(([arm, s, off]) => seek((t) => { const p = arm.at(s + t, off); return frame(p.x, p.z, -p.tx, -p.tz); }, few, .35, .35)).filter(Boolean);
  const crowdOf = [W.haatCrowd, haatCrowd(W, spots, { low }), constables(W, duty)];
  W.haatCrowd = { stream(crowd, focus, t) { traffic ||= crowd.layout?.traffic; if (traffic && !joined) joined = join(); for (const one of crowdOf) one?.stream(crowd, focus, t); } };

  const turn = signalLenses(scene, posts), was = W.cityUpdate; let wait2 = 0;
  W.cityUpdate = (camera) => { was?.(camera); if (--wait2 > 0) return; wait2 = 6; if (Math.abs(camera.position.x - O.x) < 420 && Math.abs(camera.position.z - O.z) < 420) turn(performance.now() / 1000); };
  return stats;
}

// They stand where they are and look over the crossing.
function constables(W, places) {
  let next = 0; const here = new Map();
  const layout = {
    stream(crowd, focus, t) {
      if (t < next) return;
      next = t + .9;
      // White shirt and navy trousers: only this one of the cast wears them, and it comes down after the start.
      const rig = A.templates?.findIndex((q) => q.name === 'patna-traffic-officer') ?? -1;
      if (rig < 0 || !crowd.cards.isReady(rig)) return;
      for (const F of places) {
        const d = Math.hypot(F.x - focus.x, F.z - focus.z), p = here.get(F);
        if (p && d > 260) { for (const list of ['people', 'away']) if (crowd[list].includes(p)) crowd[list] = crowd[list].filter((q) => q !== p); here.delete(F); }
        if (p || d > 220 || crowd.people.length >= crowd.layout.capacity - 8) continue;
        const one = person({ districtLayout: layout, sidewalk: {}, home: { x: F.x, z: F.z }, x: F.x, z: F.z, y: W.walkAt(F.x, F.z, W.terrainAt(F.x, F.z)), yaw: F.yaw, look: F.yaw, role: 'police', zone: 'pass', ar: 'sidewalk', mode: 'stand', act: 'idle2', spd: 0, v: 1.25, timer: 2, hp: 3, path: [], keep: 0, busy: 1, fixedSpot: true, visualTpl: rig, palette: null, appearance: 'patna-traffic-officer-1', dressed: true });
        crowd.initPerson(one); here.set(F, one);
        if (crowd.shouldDefer?.(one)) { one.away = one.envSeen = true; crowd.away.push(one); } else crowd.people.push(one);
        crowd.envFresh = true;
      }
    },
    areaOf: (p) => p, toRail() {}, clamp() {}, standY: (p) => W.walkAt(p.x, p.z, p.y),
    decide(p, { go, stand }) { if (Math.hypot(p.home.x - p.x, p.home.z - p.z) > .6) { go([{ x: p.home.x, z: p.home.z }]); return true; } stand(5, 14, p.yaw + Math.sin(p.x * 7 + performance.now()) * .5); p.act = 'idle2'; return true; },
  };
  return layout;
}
