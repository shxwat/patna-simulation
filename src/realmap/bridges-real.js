import { easeRampFeet, roundRampBends } from './ramp-curves.js';
// Drivable bridges and flyovers of the real map, at their OpenStreetMap geometry (assets/osm/bridges.json).
//  - J.P. Setu (Digha–Sonpur): the road inside one steel truss and over a second one that carries the railway
//    (setu-truss.js), the concrete approach from the Digha loop climbing over the Ganga Path, and a train on the line.
//  - Mahatma Gandhi Setu (Gai Ghat–Hajipur): two carriageways, concrete approaches with wall piers, the rebuilt steel
//    through-trusses over the river. The nearby Gai Ghat ramp joins the Ganga Path and local roads.
//  - AIIMS–Digha Elevated Road, Atal Path flyovers and other mapped crossings.
// Every deck is a polyline with a height per vertex and a half width, the same shape as a decoded junction link
// (links.js), so the world's LinkIndex answers heightAt / bounds for them: what you see is what you drive.
// Frame: x = metres north, z = metres east, y up; deck/Ganga Path level y = 0, city ground y = -10.
import * as THREE from 'three';
import { A, pbrTop } from '../core/assets.js';
import { Tiles } from './batch.js';
import { GROUND, WATER_Y, CW_IN, CW_OUT, PARAPET } from './data.js';
import { promenadeAt, PY } from './promenade.js';
import { OpenLane, polyPoints } from './lanes.js';
import { decodeLinks, LinkIndex, vehicleLink } from './links.js';
import { atalCarriagewayWidth, roadFrame, roadNetwork, sharesRoadNode } from './network.js';
import { mappedTrack, trainPose } from './jp-rail.js';
import * as RX from './road-look.js';   // [rx-road]
import { buildHighwaySigns } from './highway-signs.js';
import { junctionAprons, openWalls } from './abutments.js';
import { bar, drum, farBank, heightFrame, pipeRail, SETU_LENGTH, setuCage, setuRoad, SetuSigns, setuSteel, SHORT, SPAN as SETU_SPAN, spanSteel } from './setu-truss.js';
import { pier } from './road.js';
import { FLYOVER_AO } from './structure-ao.js';   // [rx-road]
import { barrierSpan, jerseyBarrierMeshes } from '../world/jersey-barrier.js';
import { landmarkMaterials } from './kurji-kit.js';
import { kurjiRailSpan, kurjiRails, nearKurjiBridge } from './kurji-rail.js';
import { METRO_WAYS, metroViaduct } from './city-metro.js';

export const JP_H = 16.5;     // J.P. Setu road deck (the rail deck inside the truss clears the Ganga Path by 6 m)
export const GS_H = 9.5;      // Gandhi Setu deck over the Ganga Path and the river
const CROSS = 8.8;            // any flyover passing over the Ganga Path
const FLY = 7.5;              // city flyover deck above the ground
// Mapped spans matching the four covered tubular footbridges documented by the fabricator.
const ATAL_FOOTBRIDGES = new Set([1272593829, 1272593853, 1102803862, 1102803845]);
const BAR = 0.45;             // crash barrier base
const JP_FOOT = 7.4;          // J.P. Setu where its deck starts: an even 1.6 % from the overbridge (6.15 m) to the steel
const BLUE = '#0b4f9c';       // every road board seen at Digha and on the Ganga Path is blue
const STEP = 5;               // deck vertex spacing (m)
const UP = [0, 1, 0], DOWN = [0, -1, 0];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// The mapped road line of J.P. Setu bends 45 m after the steel starts and turns in straight pieces on the far bank. The
// steel is one straight line, as its two mapped railway tracks are: put the bend at its first pier and round the others.
const SETU_START = [3574.5, -4457.8], SETU_END = [7345.4, -1744.2];
function setuLine(p) {
  const near = (q, [x, z]) => Math.hypot(q[0] - x, q[1] - z) < 1, k = p.findIndex((q) => near(q, [3620.2, -4422.3]));
  return k < 0 ? p : p.map((q, i) => i === k ? SETU_START : q);
}
function roundBends(p) {
  const at = (x, z) => p.reduce((best, q, i) => Math.hypot(q[0] - x, q[1] - z) < Math.hypot(p[best][0] - x, p[best][1] - z) ? i : best, 0);
  const a = at(...SETU_START), b = at(...SETU_END) - 9, last = p.length - 1;
  for (let pass = 0; pass < 2; pass++) {
    const src = p.map((q) => q.slice());
    for (let i = 1; i < last; i++) {
      const w = Math.min(7, i < a ? Math.min(i, a - i) : i > b ? Math.min(i - b, last - i) : 0);
      if (w < 1) continue;
      let x = 0, z = 0; for (let k = -w; k <= w; k++) { x += src[i + k][0]; z += src[i + k][1]; }
      p[i] = [x / (2 * w + 1), z / (2 * w + 1)];
    }
  }
  return p;
}

const poly = (flat) => { const p = []; for (let i = 0; i < flat.length; i += 2) p.push([flat[i], flat[i + 1]]); return p; };
function cumul(p) { const s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return s; }
function resample(p, step) {
  const cum = cumul(p), L = cum[cum.length - 1], n = Math.max(1, Math.round(L / step)), out = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = L * k / n;
    while (j < p.length - 2 && cum[j + 1] < s) j++;
    const t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    out.push([p[j][0] + (p[j + 1][0] - p[j][0]) * t, p[j][1] + (p[j + 1][1] - p[j][1]) * t]);
  }
  return out;
}
// point + unit tangent at arc length s of a deck
function pointAt(d, s) {
  s = clamp(s, 0, d.len);
  let i = Math.min(d.p.length - 2, Math.max(0, Math.floor(s / d.step)));
  while (i < d.p.length - 2 && d.s[i + 1] < s) i++;
  while (i > 0 && d.s[i] > s) i--;
  const t = (s - d.s[i]) / (d.s[i + 1] - d.s[i] || 1), a = d.p[i], b = d.p[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: d.y ? d.y[i] + (d.y[i + 1] - d.y[i]) * t : 0, tx: (b[0] - a[0]) / L, tz: (b[1] - a[1]) / L };
}
// The segments of a line as plain numbers, with a box round every sixteen of them.
const RUN = 16, runsOf = new WeakMap();
function runs(p) {
  let r = runsOf.get(p);
  if (r) return r;
  const n = Math.max(0, p.length - 1), seg = new Float64Array(n * 5), box = new Float64Array(Math.ceil(n / RUN) * 4);
  for (let i = 0; i < n; i++) {
    const ax = p[i][0], az = p[i][1], bx = p[i + 1][0], bz = p[i + 1][1], dx = bx - ax, dz = bz - az, o = i * 5, b = (i / RUN | 0) * 4;
    seg[o] = ax; seg[o + 1] = az; seg[o + 2] = dx; seg[o + 3] = dz; seg[o + 4] = dx * dx + dz * dz || 1;
    if (i % RUN === 0) { box[b] = box[b + 1] = Infinity; box[b + 2] = box[b + 3] = -Infinity; }
    box[b] = Math.min(box[b], ax, bx); box[b + 1] = Math.min(box[b + 1], az, bz); box[b + 2] = Math.max(box[b + 2], ax, bx); box[b + 3] = Math.max(box[b + 3], az, bz);
  }
  runsOf.set(p, r = { n, seg, box });
  return r;
}
// nearest arc length on a deck to (x, z); past `most` metres the answer only says that it is further. The line of a deck
// does not change once it has its arc lengths. Whole boxes that lie further off than a segment already seen are passed over.
export function deckNearest(d, x, z, most = Infinity) {
  const { n, seg, box } = runs(d.p), blocks = box.length / 4;
  let first = 0, least = Infinity;
  for (let b = 0; b < blocks; b++) { const away = boxAway(box, b * 4, x, z); if (away < least) { least = away; first = b; } }
  if (least > most * most + 1e-3) return { s: 0, d: Infinity };
  let reach = Infinity;
  for (let i = first * RUN, e = Math.min(n, i + RUN); i < e; i++) {
    const o = i * 5, px = x - seg[o], pz = z - seg[o + 1], dx = seg[o + 2], dz = seg[o + 3], t = Math.max(0, Math.min(1, (px * dx + pz * dz) / seg[o + 4]));
    const ex = px - dx * t, ez = pz - dz * t, dd = ex * ex + ez * ez;
    if (dd < reach) reach = dd;
  }
  reach += 1e-3 + reach * 1e-9;
  let bi = -1, bt = 0, bd = Infinity;
  for (let b = 0; b < blocks; b++) {
    if (boxAway(box, b * 4, x, z) > reach) continue;
    for (let i = b * RUN, e = Math.min(n, i + RUN); i < e; i++) {
      const o = i * 5, px = x - seg[o], pz = z - seg[o + 1], dx = seg[o + 2], dz = seg[o + 3], t = Math.max(0, Math.min(1, (px * dx + pz * dz) / seg[o + 4]));
      const ex = px - dx * t, ez = pz - dz * t, dd = ex * ex + ez * ez;
      if (dd < bd) { bd = dd; bi = i; bt = t; }
    }
  }
  return { s: bi < 0 ? 0 : d.s[bi] + bt * (d.s[bi + 1] - d.s[bi]), d: Math.sqrt(bd) };
}
// squared distance from (x, z) to box o
function boxAway(box, o, x, z) {
  const dx = x < box[o] ? box[o] - x : x > box[o + 2] ? x - box[o + 2] : 0, dz = z < box[o + 1] ? box[o + 1] - z : z > box[o + 3] ? z - box[o + 3] : 0;
  return dx * dx + dz * dz;
}

// join bridge pieces that continue each other into chains
function chains(list) {
  const pcs = list.map((b, k) => ({ k, b, p: poly(b.p), used: false })).filter((q) => q.b.k === 'road' && q.p.length > 1);
  const span = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
  for (const q of pcs) q.len = span(q.p);
  // OSM splits a flyover where its layer tag changes (the Bailey Road Flyover: 123 m at layer 1, then 158 m at layer
  // 2). Pieces that meet node to node are one deck whatever their layers; only the long river bridges keep apart.
  // A record of tools/osm/flyovers.mjs is a whole deck already.
  const sameDeck = (q, r) => !q.b.whole && !r.b.whole && (q.b.layer === r.b.layer || (q.len < 1000 && r.len < 1000 && q.b.ends && r.b.ends));
  const near = (a, b, previous, next) => {
    if (!previous || !next) return Math.hypot(a[0]-b[0],a[1]-b[1])<.35;
    return previous===next;
  };
  const dir = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
  const out = [];
  for (const q of pcs) {
    if (q.used) continue;
    q.used = true;
    let p = q.p.slice(), ends=q.b.ends||[]; const mem = [q];
    for (let grown = true; grown;) {
      grown = false;
      for (const r of pcs) {
        if (r.used) continue;
        if(!sameDeck(q, r) || r.b.foot || q.b.foot)continue;
        const nodes=r.b.ends||[];
        const cands = r.b.oneway ? [[r.p,nodes]] : [[r.p,nodes],[r.p.slice().reverse(),nodes.slice().reverse()]];
        for (const [rp,re] of cands) {
          const e = p.length - 1;
          if (near(p[e], rp[0], ends[1], re[0])) {
            const a = dir(p[e - 1], p[e]), b = dir(rp[0], rp[1]);
            if (a[0] * b[0] + a[1] * b[1] < 0.5) continue;
            p = p.concat(rp.slice(1)); ends=[ends[0],re[1]]; r.used = true; mem.push(r); grown = true; break;
          }
          if (near(rp[rp.length - 1], p[0], re[1], ends[0])) {
            const a = dir(rp[rp.length - 2], rp[rp.length - 1]), b = dir(p[0], p[1]);
            if (a[0] * b[0] + a[1] * b[1] < 0.5) continue;
            p = rp.concat(p.slice(1)); ends=[re[0],ends[1]]; r.used = true; mem.push(r); grown = true; break;
          }
        }
      }
    }
    out.push({
      p, ends, tier:q.b.tier, foot:q.b.foot, width:q.b.width, whole:q.b.whole, wide:q.b.wide, rise:q.b.rise, slope:q.b.slope, depth:q.b.depth, raised:q.b.raised, ids:mem.map(m=>m.b.id), nodes:new Set(mem.flatMap(m=>m.b.nodes||[])),
      grade:ends.map(id=>mem.map(m=>m.b.atGrade?.[m.b.ends?.indexOf(id)]).find(Boolean)||null), members: mem.map((m) => m.k), name: mem.map((m) => m.b.n).find((n) => n) || '',
      lanes: Math.max(...mem.map((m) => m.b.lanes || 2)), oneway: mem.every((m) => m.b.oneway), layer: Math.max(...mem.map((m) => m.b.layer || 1)),
    });
  }
  return out;
}

// =====================================================================
// geometry helpers (all into Tiles batches: one draw call per tile and material)
// =====================================================================
// square-section member from a to b ([x, y, z])
function beam(B, a, b, w, col, h = w) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz); if (L < 1e-3) return;
  const d = [dx / L, dy / L, dz / L];
  let ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  let sx = d[1] * ref[2] - d[2] * ref[1], sy = d[2] * ref[0] - d[0] * ref[2], sz = d[0] * ref[1] - d[1] * ref[0];
  const sl = Math.hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
  const ux = sy * d[2] - sz * d[1], uy = sz * d[0] - sx * d[2], uz = sx * d[1] - sy * d[0];
  const hw = w / 2, hh = h / 2;
  const c = (p, a1, a2) => [p[0] + sx * a1 + ux * a2, p[1] + sy * a1 + uy * a2, p[2] + sz * a1 + uz * a2];
  const quads = [[hw, -hh, hw, hh, [sx, sy, sz]], [-hw, hh, -hw, -hh, [-sx, -sy, -sz]], [-hw, hh, hw, hh, [ux, uy, uz]], [hw, -hh, -hw, -hh, [-ux, -uy, -uz]]];
  for (const [a1, a2, b1, b2, n] of quads) B.quad(c(a, a1, a2), c(b, a1, a2), c(b, b1, b2), c(a, b1, b2), n, null, col);
}
// vertical prism (sides only + top) centred at (x, z)
function prism(B, x, z, r, y0, y1, col, sides = 8, rot = Math.PI / 8) {
  for (let k = 0; k < sides; k++) {
    const a0 = rot + k / sides * Math.PI * 2, a1 = rot + (k + 1) / sides * Math.PI * 2, am = (a0 + a1) / 2;
    B.quad([x + Math.cos(a0) * r, y0, z + Math.sin(a0) * r], [x + Math.cos(a1) * r, y0, z + Math.sin(a1) * r], [x + Math.cos(a1) * r, y1, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, y1, z + Math.sin(a0) * r], [Math.cos(am), 0, Math.sin(am)], null, col);
  }
}
// oriented box: centre, along-axis (tx, tz), half sizes (along, across, y range)
function obox(B, x, z, tx, tz, ha, hc, y0, y1, col, taperBottom = 1) {
  const lx = -tz, lz = tx;
  const P = (a, c, y, k = 1) => [x + tx * a * k + lx * c * k, y, z + tz * a * k + lz * c * k];
  const kb = taperBottom;
  const fc = [[ha, -hc, ha, hc, [tx, 0, tz]], [-ha, hc, -ha, -hc, [-tx, 0, -tz]], [-ha, hc, ha, hc, [lx, 0, lz]], [ha, -hc, -ha, -hc, [-lx, 0, -lz]]];
  for (const [a0, c0, a1, c1, n] of fc) B.quad([x + tx * a0 + lx * c0 * kb, y0, z + tz * a0 + lz * c0 * kb], [x + tx * a1 + lx * c1 * kb, y0, z + tz * a1 + lz * c1 * kb], P(a1, c1, y1), P(a0, c0, y1), n, null, col);
  B.quad(P(-ha, -hc, y1), P(ha, -hc, y1), P(ha, hc, y1), P(-ha, hc, y1), UP, null, col);
  B.quad([x - tx * ha - lx * hc * kb, y0, z - tz * ha - lz * hc * kb], [x + tx * ha - lx * hc * kb, y0, z + tz * ha - lz * hc * kb], [x + tx * ha + lx * hc * kb, y0, z + tz * ha + lz * hc * kb], [x - tx * ha + lx * hc * kb, y0, z - tz * ha + lz * hc * kb], DOWN, null, col);
}

// =====================================================================
export function buildRealBridges({ osm, index, cws, terrain, land, quality = {}, concMat, onNight, streets, wet, reserved = () => false }) {
  const T = new Tiles(500);
  const barrierPlacements = [], whiteBarriers = [], kurjiSpans = [];   // the Kurji nala bridges have a railing of their own
  const tAt = (x, z) => terrain.at(x, z);
  const lamps = [];                       // { x, y, z, nx, nz } arm toward (nx, nz)
  const signs = [];                       // { lines, x, y, z, yaw, w, h, bg }
  const ticks = [];
  const L = land, inMap = (x, z) => x > L.x0 + 60 && x < L.x1 - 120 && z > L.z0 + 60 && z < L.z1 - 60;
  const water = (x, z) => tAt(x, z) < GROUND - 1.0;
  const gpq = {};
  // over the Ganga Path corridor (either carriageway, the median between them, or the parapet)?
  const overGP = (x, z, pad = 2) => {
    const r = index.query(x, z, 30, -1, gpq);
    return !!r && r.u < PARAPET + pad && r.u > -r.c.gap[r.i] - 1;
  };
  // ---------------------------------------------------------------- decks
  // The city bake marked both ends of every bridge way 'ground'. An end that only meets other deck pieces (no street
  // vertex there) is a joint in the deck, not a landing: forcing it to the ground dipped flyovers to the road mid-span.
  const streetAt = new Set();
  const metre = (x, z) => x * 1000003 + z;
  for (const s of streets || []) if (!s.br) for (const [x, z] of s.pts) streetAt.add(metre(Math.round(x), Math.round(z)));
  const nearStreet = ([x, z]) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (streetAt.has(metre(Math.round(x) + a, Math.round(z) + b))) return true; return false; };
  const deckNodes = new Map();
  for (const b of osm.bridges) if (b.k === 'road' && !b.foot) for (const n of b.nodes || []) deckNodes.set(n, (deckNodes.get(n) || 0) + 1);
  // The station builds its own footbridges and stairs over the platforms.
  const inStation = (b) => { const pts = poly(b.p); return pts.filter(([x, z]) => reserved(x, z, 2)).length * 2 > pts.length; };
  const bridgeList = osm.bridges.filter((b) => !b.foot || !inStation(b)).map((b) => {
    if (b.k !== 'road' || b.foot || !b.atGrade || !b.ends) return b;
    const pts = poly(b.p), atGrade = b.atGrade.map((g, e) => g === 'ground' && deckNodes.get(b.ends[e]) > 1 && !nearStreet(e ? pts.at(-1) : pts[0]) ? null : g);
    return atGrade.some((g, e) => g !== b.atGrade[e]) ? { ...b, atGrade } : b;
  });
  const raw = chains(bridgeList);
  const decks = [], carriagewayNodes = new Set();
  const eb = cws[0];
  const ebS = (x, z) => { const r = index.query(x, z, 60, 0, {}); return r ? eb.s[r.i] : null; };
  for (const ch of raw) {
    let p = resample(setuLine(ch.p), STEP);
    // keep the longest run inside the built map
    let best = [0, -1];
    for (let i = 0, a = -1; i <= p.length; i++) {
      const ok = i < p.length && inMap(p[i][0], p[i][1]);
      if (ok && a < 0) a = i;
      if (!ok && a >= 0) { if (i - 1 - a > best[1] - best[0]) best = [a, i - 1]; a = -1; }
    }
    if (best[1] <= best[0]) continue;
    const open = [best[0] > 0, best[1] < p.length - 1];
    p = p.slice(best[0], best[1] + 1);
    const len = cumul(p).at(-1);
    // a long layer-2 bridge crossing the Ganga Path is one of the two river bridges
    let kind = 'fly', crossS = null;
    for (const [x, z] of p) if (overGP(x, z, 0)) { crossS = ebS(x, z); break; }
    if (ch.layer >= 2 && len > 1200 && crossS !== null) kind = crossS < 4000 ? 'jp' : 'gs';
    else if (/^Atal Path\b/i.test(ch.name)) kind = 'atal';
    else if (/^AIIMS.Digha/i.test(ch.name)) kind = 'patli';
    // OSM also maps stretches of the Ganga Path's own viaduct as bridge ways. Those are the carriageway,
    // which is already built: they are not decks, and whatever joins them joins the carriageway.
    // A way that leaves the carriageway and returns to it without straying far is a slip road beside it.
    let onMain = 0, beside = 0;
    for (const [x, z] of p) { if (overGP(x, z, 0)) onMain++; if (index.query(x, z, 34, -1, gpq)) beside++; }
    if (kind === 'fly' && ch.layer < 2 && onMain > p.length * 0.8) { for (const node of ch.nodes) carriagewayNodes.add(node); continue; }
    const slip = kind === 'fly' && ch.layer < 2 && beside === p.length && ch.grade[0] === 'main' && ch.grade[1] === 'main';
    // OSM tags each one-way deck of the Kacchi Dargah–Bidupur bridge lanes=6: the six lanes are the pair (3 + 3).
    // At 6 a deck was 24 m wide and swallowed the slip ramps that run beside it at Didarganj.
    const lanes = /Kacchi|Bidupur/i.test(ch.name || '') && ch.oneway && ch.lanes > 3 ? Math.ceil(ch.lanes / 2) : ch.lanes;
    const d = { tier:ch.tier, foot:ch.foot, raised:ch.raised, slip, p, kind, name: ch.name, layer: ch.layer, lanes, oneway: ch.oneway, open, members: ch.members, ids:ch.ids, nodes:ch.nodes, ends:ch.ends, grade:ch.grade, br: 1, ow: ch.oneway ? 1 : 0, id: 'osm-bridge-' + ch.members.join('-') };
    // the Kacchi Dargah-Bidupur bridge is a river bridge like the two over the Ganga Path: over the water its deck stands
    // at the Gandhi Setu's height (navigation clearance on National Waterway 1), not 7.5 m over the riverbed
    d.river = kind === 'fly' && !ch.foot && /Kacchi|Bidupur/i.test(ch.name || '') && len > 1200;
    d.hwV = ch.foot ? Math.max(.8,ch.width/2) : Math.max(1, lanes) * 1.75 + (ch.oneway ? 1.75 : 2.25);
    if (ch.wide) d.hwV = ch.wide / 2;
    d.whole = ch.whole; d.rise = ch.rise; d.slope = ch.slope; d.depth = ch.depth || 2.2;   // depth: underside of the girder below the road
    if (kind === 'atal' && ch.oneway) d.hwV = atalCarriagewayWidth(lanes) / 2 + BAR;
    // 9.1 m between the barriers, of which sand leaves about 7.5 m (aerial, and one report of 9.075 m)
    if (kind === 'jp') { d.hwV = 5; roundBends(p); }
    decks.push(d);
  }
  const jp = decks.find((d) => d.kind === 'jp');
  const gsList = decks.filter((d) => d.kind === 'gs');
  // northbound / southbound Gandhi Setu by which end is in the city (south)
  for (const d of gsList) d.tag = d.p[0][0] < d.p.at(-1)[0] ? 'gsN' : 'gsS';
  // Patli Path's elevated pair carries through traffic from Digha toward AIIMS.
  for (const d of decks) if (d.kind === 'patli' && d.layer >= 2 && cumul(d.p).at(-1) > 2000) d.tag = d.p[0][0] > d.p.at(-1)[0] ? 'patliS' : 'patliN';
  if (jp) jp.tag = 'jp';
  // The two mapped lines of the Gandhi Setu lie 8 m apart, less than the width of one deck: the steel of each stood in
  // the lane of the other. Over the river each moves 2.05 m outward, eased in over 90 m of the approach.
  if (gsList.length === 2) {
    const was = gsList.map((d) => ({ p: d.p.map((q) => q.slice()), s: cumul(d.p) }));
    gsList.forEach((d, k) => {
      const own = was[k], other = was[1 - k], wetAt = own.p.map(([x, z]) => water(x, z)), a = own.s[wetAt.indexOf(true)] - 45, b = own.s[wetAt.lastIndexOf(true)] + 45;
      if (!(b > a)) return;
      other.len = other.s.at(-1); other.step = other.len / (other.p.length - 1);
      d.p = own.p.map(([x, z], i) => {
        const t = clamp(1 - Math.max(a - own.s[i], own.s[i] - b, 0) / 90, 0, 1), n = deckNearest(other, x, z), q = pointAt(other, n.s);
        if (!t || n.d < .5 || n.d > 12) return [x, z];
        const m = 2.05 * t * t * (3 - 2 * t) / n.d;
        return [x + (x - q.x) * m, z + (z - q.z) * m];
      });
    });
  }

  for(const d of decks){
    d.s=cumul(d.p);d.len=d.s.at(-1);d.step=d.len/(d.p.length-1);
  }

  // ---------------------------------------------------------------- height profiles
  const mainHeight = (x, z) => {
    const q = index.query(x, z, 25, -1, {});
    return q ? q.c.elevation(q.i, q.along) : 0;
  };
  const rampNodes = new Set((osm.road.links || []).filter(l => l.embankment).flatMap(l => l.nodes || []).filter(n => n != null));
  const endY = (d, e) => {
    if (d.open[e]) return null;
    const [x, z] = e ? d.p.at(-1) : d.p[0];
    if (d.kind === 'jp' && !e) return JP_FOOT;
    if (d.grade[e]==='main') return mainHeight(x, z);
    const c = land.classAt(x, z);
    if (d.kind === 'jp' || d.kind === 'gs') { if (c === 1 || c === 2 || water(x, z)) return null; }
    // a bridge that starts at a junction beside the Ganga Path (JP Setu at Digha) starts on the raised ground of
    // that junction, not down on the floodplain: otherwise the ramps meeting it fall 10 m in 40 m
    const raised=()=>{
      const q=index.query(x,z,90,-1,{});
      if(!q)return tAt(x,z);
      const off=Math.max(0,Math.abs(q.u)-PARAPET-12);
      return Math.max(tAt(x,z),q.c.elevation(q.i,q.along)-0.06*off);
    };
    // a deck that runs on into an earth-bank ramp (the Digha Flyover into its roundabout) keeps its flyover height
    // there; the ramp takes the climb
    if(rampNodes.has(d.ends?.[e]))return null;
    if(d.grade[e]==='ground'){
      // A surface-street node below the viaduct stays at street elevation.
      // Only an actual earth embankment can raise a ground approach.
      const near=index.query(x,z,36,-1,{});
      if(!near || near.c.b[near.i]===1)return tAt(x,z);
      const edge=PARAPET+.15, distance=Math.abs(near.u);
      const level=near.c.elevation(near.i,near.along);
      return Math.max(tAt(x,z),level-Math.max(0,distance-edge)*.5);
    }
    return (d.kind==='jp'||d.kind==='gs')&&d.p.length>250?raised():null;
  };
  // Two decks that cross without sharing a node must stack with a 5.5 m clearance (IRC SP:90) under the upper
  // deck's slab. The upper one is whichever can stand higher at the crossing within its grades. That is not always
  // the OSM layer: the Bailey Road Flyover (layer 2) comes down to grade 50 m past Atal Path (layer 1) and merges
  // with an at-grade slip there, so it cannot pass 13 m above it. Wikipedia describes the Bailey Road elevated
  // section as running "from Bihar Museum to Atal Path", which agrees with OSM's topology but not with the layer tag.
  // The lower deck is capped beneath the upper; if it cannot go low enough, the upper rises as far as its own
  // ends allow. Over the crossing the upper deck is a solid slab (d.overDeck), with no box girder below it.
  function separateCrossings(list) {
    const SEP = 5.5 + 1.0 + 1.6;     // clearance + slab depth + room the vertical curves take back
    const box = d => { let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const [x, z] of d.p) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); e = Math.max(e, z); } return [a, b, c, e]; };
    const B = list.map(box), at = (d, s) => { const i = Math.min(d.p.length - 2, Math.max(0, d.s.findIndex(v => v > s) - 1)); const t = (s - d.s[i]) / ((d.s[i + 1] - d.s[i]) || 1); return d.y[i] + (d.y[i + 1] - d.y[i]) * clamp(t, 0, 1); };
    const hits = [];
    for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const A = list[a], C = list[b], ba = B[a], bb = B[b];
      if (A.tier && C.tier) continue; // fixed separation along the common alignment
      if (ba[1] < bb[0] || bb[1] < ba[0] || ba[3] < bb[2] || bb[3] < ba[2]) continue;
      const shared = new Set(A.nodes || []); if ([...(C.nodes || [])].some(n => shared.has(n))) continue;
      const { n, seg, box } = runs(C.p);
      for (let i = 0; i + 1 < A.p.length; i++) {
        const [ax, az] = A.p[i], [bx, bz] = A.p[i + 1], rx = bx - ax, rz = bz - az;
        const x0 = Math.min(ax, bx) - 1, x1 = Math.max(ax, bx) + 1, z0 = Math.min(az, bz) - 1, z1 = Math.max(az, bz) + 1;
        if (x1 < bb[0] || x0 > bb[1] || z1 < bb[2] || z0 > bb[3]) continue;
        for (let o = 0; o < box.length; o += 4) {   // sixteen segments of the other deck at a time
          if (x1 < box[o] || x0 > box[o + 2] || z1 < box[o + 1] || z0 > box[o + 3]) continue;
          for (let j = o / 4 * RUN, e = Math.min(n, j + RUN); j < e; j++) {
            const cx = seg[j * 5], cz = seg[j * 5 + 1], qx = seg[j * 5 + 2], qz = seg[j * 5 + 3], den = rx * qz - rz * qx;
            if (Math.abs(den) < 1e-9) continue;
            const t = ((cx - ax) * qz - (cz - az) * qx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
            if (t < 0 || t > 1 || u < 0 || u > 1) continue;
            hits.push([A, A.s[i] + (A.s[i + 1] - A.s[i]) * t, C, C.s[j] + (C.s[j + 1] - C.s[j]) * u, ax + rx * t, az + rz * t]);
          }
        }
      }
    }
    for (const [A, sa, C, sc, x, z] of hits) {
      const ya = at(A, sa), yc = at(C, sc);
      if (Math.abs(ya - yc) >= SEP) continue;
      const [U, su, L, sl] = ya >= yc ? [A, sa, C, sc] : [C, sc, A, sa];
      const g = tAt(x, z), cap = Math.max(g, at(U, su) - SEP);
      for (let i = 0; i < L.p.length; i++) L.y[i] = Math.max(tAt(...L.p[i]), Math.min(L.y[i], cap + L.G * Math.abs(L.s[i] - sl)));
      const need = at(L, sl) + SEP;
      // a short interchange ramp may steepen to 7.5% to clear the deck it crosses (urban flyover ramps in India run
      // 1 in 15 to 1 in 30); the extra grade is spent only on this deck
      let G = U.G;
      for (const [e, dist] of [[U.e[0], su], [U.e[1], U.len - su]]) if (e !== null && dist > 1) G = Math.max(G, Math.min(0.075, (need - e) / dist));
      for (let i = 0; i < U.p.length; i++) {
        let v = Math.max(U.y[i], need - G * Math.abs(U.s[i] - su));
        if (U.e[0] !== null) v = Math.min(v, U.e[0] + G * U.s[i]);
        if (U.e[1] !== null) v = Math.min(v, U.e[1] + G * (U.len - U.s[i]));
        U.y[i] = v;
      }
      (U.overDeck ||= []).push(su);
    }
  }
  for (const d of decks) {
    const n = d.p.length, y = new Float64Array(n), G = d.kind === 'jp' || d.kind === 'gs' || d.river ? 0.04 : d.slope || 0.06;
    // the climb spreads over the whole approach
    const rise = d.kind === 'jp' ? (JP_H - JP_FOOT) / (deckNearest(d, ...SETU_START).s - 25) : G;
    if (d.foot && d.raised?.some(Boolean)){
      const end=(e)=>tAt(...(e?d.p.at(-1):d.p[0]))+(d.raised[e]?FLY:0);
      const a=end(0),b=end(1);
      d.y=Float64Array.from(d.s,s=>a+(b-a)*s/d.len);
      continue;
    }
    if (d.slip) { d.y = Float64Array.from(d.p, ([x, z]) => mainHeight(x, z)); continue; }
    for (let i = 0; i < n; i++) {
      const [x, z] = d.p[i];
      let t = d.kind === 'jp' ? JP_H : d.kind === 'gs' ? GS_H : tAt(x, z) + (d.rise || (d.tier === 2 ? 15.8 : d.layer >= 2 ? 9 : FLY));
      if (overGP(x, z, 4)) t = Math.max(t, d.kind === 'jp' ? JP_H : CROSS);
      if (d.river && (water(x, z) || land.classAt(x, z) === 1 || land.classAt(x, z) === 2)) t = Math.max(t, GS_H);
      y[i] = t;
    }
    // humps over the Ganga Path get approach grades
    for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] - G * (d.s[i] - d.s[i - 1]));
    for (let i = n - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - G * (d.s[i + 1] - d.s[i]));
    const e0 = endY(d, 0), e1 = endY(d, 1);
    for (let i = 0; i < n; i++) {
      if (e0 !== null) y[i] = clamp(y[i], e0 - G * d.s[i], e0 + rise * d.s[i]);
      if (e1 !== null) y[i] = clamp(y[i], e1 - G * (d.len - d.s[i]), e1 + G * (d.len - d.s[i]));
    }
    d.y = y; d.G = G; d.e = [e0, e1];
  }
  separateCrossings(decks.filter(d => !d.foot && !d.slip && d.G));
  for (const d of decks) {
    if (!d.G) continue;
    const n = d.p.length, y = d.y;
    // vertical curves
    for (let pass = 0; pass < 2; pass++) {
      const src = Float64Array.from(y);
      for (let i = 1; i < n - 1; i++) { const w = Math.min(7, i, n - 1 - i); let s = 0; for (let k = -w; k <= w; k++) s += src[i + k]; y[i] = s / (2 * w + 1); }
    }
    d.y = y;
  }
  for (const d of decks) {
    d.hw = d.hwV - (d.foot ? .08 : BAR + .05);
    d.endConnected=d.grade.map(Boolean);
  }
  const byNode=new Map();
  for(const d of decks)for(const node of d.nodes){
    if(!byNode.has(node))byNode.set(node,[]);
    byNode.get(node).push(d);
  }
  const bridgeHeight=(x,z,node)=>{
    if(carriagewayNodes.has(node))return mainHeight(x,z);
    let best=5,y=null;
    for(const d of byNode.get(node)||[]){
      const q=deckNearest(d,x,z);
      if(q.d<best){best=q.d;y=pointAt(d,q.s).y;}
    }
    return y;
  };
  // A slip road that leaves a deck (the Kacchi Dargah bridge ramps at Didarganj) runs beside it as an extra lane at
  // deck level until it is clear of the deck's edge, and only then climbs or falls. OSM puts one vertex 50-100 m
  // along it, so the straight fall from the deck started at the fork and the ramp sank up to 1.9 m under the
  // deck's crash barrier while still beside it: add vertices along that stretch and pin them to the deck.
  const besideDeck=(r)=>{
    if(!r.br||r.streetKey||!r.joins?.length)return r;
    let pts=[];for(let i=0;i<r.p.length;i+=2)pts.push({x:r.p[i],z:r.p[i+1],node:r.nodes?.[i/2],old:i/2});
    const last=pts.length-1, linkHw=Math.max(1,r.lanes)*1.75+1.75, pins=[];
    let changed=false;
    for(const e of [0,last]){
      if(!r.joins.some(([i,t])=>i===e&&t==='bridge'))continue;
      const ds=byNode.get(r.nodes?.[e])||[];
      if(!ds.length)continue;
      const end=pts[e===0?0:pts.length-1], d=ds.reduce((a,b)=>deckNearest(a,end.x,end.z).d<=deckNearest(b,end.x,end.z).d?a:b);
      if(e===last)pts.reverse();
      const clear=(x,z)=>deckNearest(d,x,z).d-d.hwV-linkHw;
      const out=[pts[0]];let done=false;
      for(let i=0;i+1<pts.length;i++){
        const a=pts[i],b=pts[i+1],L=Math.hypot(b.x-a.x,b.z-a.z);
        if(!done)for(let t=6;t<L-3;t+=6){
          const x=a.x+(b.x-a.x)*t/L,z=a.z+(b.z-a.z)*t/L;
          out.push({x,z,node:`${r.id}:${e}:${out.length}`,old:-1,pin:true});
          if(clear(x,z)>1){done=true;break;}
        }
        if(!done&&clear(b.x,b.z)>1)done=true;
        out.push(done?b:{...b,pin:true});
      }
      if(out.some(q=>q.pin&&q.old<0))changed=true;
      pts=out;
      if(e===last)pts.reverse();
      // the end itself is the join; the last pinned point before the fall keeps the deck height too
      for(const q of pts)if(q.pin){const n=deckNearest(d,q.x,q.z);q.pinY=pointAt(d,n.s).y;}
    }
    if(!changed)return r;
    const map=new Map();pts.forEach((q,k)=>{if(q.old>=0)map.set(q.old,k);});
    pts.forEach((q,k)=>{if(q.pinY!==undefined)pins.push([k,q.pinY]);});
    return {...r,p:pts.flatMap(q=>[q.x,q.z]),nodes:pts.map(q=>q.node),joins:r.joins.map(([i,t])=>[map.get(i),t]),pins};
  };
  // The same for a ramp that leaves the Ganga Path itself: OSM's first vertex after the join can be 40-60 m on, so the
  // fall started at the gore and the ramp was up to 1.6 m under the carriageway it still overlapped (a step where the
  // car came off the asphalt). It stays at carriageway level until its centre is clear of the carriageway edge.
  const besideMain=(r)=>{
    // (a bridge link too: the Gai Ghat flyover ramp 1393755915 met the carriageway 0.6 m low and the parapet stayed shut)
    if(r.marked||!r.joins?.some(([,t])=>t==="main"))return r;
    let pts=[];for(let i=0;i<r.p.length;i+=2)pts.push({x:r.p[i],z:r.p[i+1],node:r.nodes?.[i/2],old:i/2});
    const last=pts.length-1,q={};
    // It stays level as long as its nearer edge still reaches the carriageway. Let go when only its centre was clear, the
    // merge had a step of up to 0.65 m down the middle of the asphalt (Golghar): cars stopped at it as at a wall.
    const beside=(r.w?r.w/2:Math.max(1,r.lanes)*1.75+1.75)+.5;
    const onMain=(x,z)=>{const m=index.query(x,z,40,-1,q);if(!m)return false;const g=m.c.gap[m.i];return m.u<=CW_OUT+beside&&m.u>=(g>14?CW_IN-beside:-g);};
    let changed=false;
    for(const e of [0,last]){
      if(!r.joins.some(([i,t])=>i===e&&t==='main'))continue;
      if(e===last)pts.reverse();
      const out=[pts[0]];let done=false,run=0;
      for(let i=0;i+1<pts.length;i++){
        const a=pts[i],b=pts[i+1],L=Math.hypot(b.x-a.x,b.z-a.z);
        if(!done)for(let t=5;t<L-2.5;t+=5){
          const x=a.x+(b.x-a.x)*t/L,z=a.z+(b.z-a.z)*t/L;
          if(!onMain(x,z)||run+t>120){done=true;break;}
          out.push({x,z,node:`${r.id}:m${e}:${out.length}`,old:-1,pin:true});
        }
        run+=L;
        if(!done&&(!onMain(b.x,b.z)||run>120))done=true;
        out.push(done?b:{...b,pin:true});
      }
      if(out.some(p=>p.pin))changed=true;
      pts=out;
      if(e===last)pts.reverse();
    }
    if(!changed)return r;
    const map=new Map();pts.forEach((p,k)=>{if(p.old>=0)map.set(p.old,k);});
    const pins=[...(r.pins||[])];
    pts.forEach((p,k)=>{if(p.pin&&!(p.old>=0&&r.joins.some(([i])=>i===p.old)))pins.push([k,mainHeight(p.x,p.z)]);});
    return {...r,p:pts.flatMap(p=>[p.x,p.z]),nodes:pts.map(p=>p.node),joins:r.joins.map(([i,t])=>[map.get(i),t]),pins};
  };
  const decode=(records)=>decodeLinks(records,tAt,bridgeHeight,mainHeight,(x,z)=>overGP(x,z,0)?mainHeight(x,z):null);
  // the last piece of fill before J.P. Setu's deck gets an end wall (links.js)
  let records=(osm.road.links||[]).map(r=>r.id===1541265343?{...r,fill:true}:r).map(besideMain).map(besideDeck), links=decode(records);
  // A short joinless way between the bends of two ramps (the Kangan Ghat down and up ramps, where they turn back on
  // themselves beside each other): the three ribbons overlap there, and the fitted profiles left them up to 0.3 m
  // apart, so a car on one sank under another. The connector and both bends within 14 m of it are held at one level.
  {
    const at=new Map();
    links.forEach((l,li)=>l.nodeIds.forEach((id,k)=>{if(id!=null&&k>0&&k<l.p.length-1)at.set(id,[li,k]);}));
    const extra=new Map();
    links.forEach((c,ci)=>{
      if(c.joins.length||c.br||c.s.at(-1)>30)return;
      const ends=[c.nodeIds[0],c.nodeIds.at(-1)].map(id=>at.get(id));
      if(ends.some(e=>!e||e[0]===ci)||ends[0][0]===ends[1][0])return;
      const y=(links[ends[0][0]].y[ends[0][1]]+links[ends[1][0]].y[ends[1][1]])/2;
      const pin=(li,k)=>{if(!extra.has(li))extra.set(li,[]);extra.get(li).push([k,y]);};
      pin(ci,0);pin(ci,c.p.length-1);
      for(const [li,k] of ends){const l=links[li];l.s.forEach((s,j)=>{if(Math.abs(s-l.s[k])<=14&&!l.joins.some(([i])=>i===j))pin(li,j);});}
    });
    if(extra.size){records=records.map((r,i)=>extra.has(i)?{...r,pins:[...(r.pins||[]),...extra.get(i)]}:r);links=decode(records);}
  }
  roundRampBends(links); easeRampFeet(links);
  const linkIndex=new LinkIndex([...links,...decks]);
  const embankmentEnds = new Set(links.filter(link => link.embankment)
    .flatMap(link => [link.nodeIds[0], link.nodeIds.at(-1)]));
  const network=roadNetwork(index,linkIndex,streets,tAt);
  // Two places where ramps meet at a sharp angle: the fork at the foot of J.P. Setu and the turn back to the city.
  // The three roads of the fork enclose a wedge, paved round a small green island (SEEN from the air at (3470, -5068)). The
  // two short ways between it and the deck stand in walls: a bank would end open at the deck's first pier.
  const meets = [{ x: 3464, z: -5058, r: 34, gap: 5, wedge: [[3480.3, -5068.4], [3456.6, -5070], [3456.3, -5043.2]], walled: [1541265343, 1095704502], island: [3464.4, -5060.8, 2.5] },
    { x: 3478, z: -5514, r: 30, gap: 5 }].map((a) => ({ ...a, index, links: linkIndex }));
  openWalls(network, meets);
  const footSupports = [], portalSupports = [], columns = [];   // columns: solid piers for the collision grid
  const column = (x, z, along, across, tx, tz, bottom, top) => columns.push({ x, z, hw: across, hl: along, yaw: Math.atan2(tx, tz), bottom, top });
  const landingHeight = new Map(), roadSample = {};
  for (const d of decks) {
    if (!d.foot || d.foot === 'steps' || !d.raised?.every(Boolean)) continue;
    let floor = Math.max(...d.y);
    for (const [x, z] of d.p) {
      const main = index.query(x, z, 28, -1, roadSample);
      if (main && main.u >= CW_IN - .5 && main.u <= CW_OUT + .5) floor = Math.max(floor, main.c.elevation(main.i, main.along) + 5.7);
      for (const segment of linkIndex.candidates(x, z) || []) {
        if (vehicleLink(segment.l) && linkIndex.sample(segment, x, z, roadSample) && roadSample.d < roadSample.hw + .5) {
          floor = Math.max(floor, roadSample.y + 5.7);
        }
      }
    }
    d.y.fill(floor);
    for (const node of d.ends) if (node != null) landingHeight.set(node, floor);
  }
  for (const d of decks) if (d.foot === 'steps') {
    const a = landingHeight.get(d.ends[0]) ?? d.y[0], b = landingHeight.get(d.ends[1]) ?? d.y.at(-1);
    d.y = Float64Array.from(d.s, s => a + (b - a) * s / d.len);
  }

  // ---------------------------------------------------------------- materials
  const deckMat = RX.asphaltLook({ mode: 'deck', wet, low: quality.low });   // [rx-road] markings drawn in the shader from uv + vertex colour
  const setuMat = setuSteel(), setuBoards = new SetuSigns((x, z) => T.get(x, z, 'setu'));
  let setuDeck = null;
  const steelMat = pbrTop(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.45 }), A.tex.concrete, 4, { k: 0.18, wall: true });
  const cBar = new THREE.Color(0xc9c4b8), cSlab = new THREE.Color(0xb4afa4), cGird = new THREE.Color(0xa9a397), cPier = new THREE.Color(0xa29c90), cDark = new THREE.Color(0x8a857b), cFoot = new THREE.Color(0x837d70), cWalk = new THREE.Color(0x6f695c), cRailing = new THREE.Color(0x8b9087);
  const cSteel = new THREE.Color(0x6a7177), cSteelGS = new THREE.Color(0x9aa2a7), cRail = new THREE.Color(0x3a3836), cPlate = new THREE.Color(0x55595c), cWire = new THREE.Color(0x3c3a36);

  // ---------------------------------------------------------------- frames
  const frames = (d) => d.p.map(([x, z], i) => {
    const a = d.p[Math.max(0, i - 1)], b = d.p[Math.min(d.p.length - 1, i + 1)], Lt = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / Lt, tz = (b[1] - a[1]) / Lt;
    return { x, z, y: d.y[i], s: d.s[i], tx, tz, lx: -tz, lz: tx };
  });
  const at = (f, u, v) => [f.x + f.lx * u, f.y + v, f.z + f.lz * u];
  const atY = (f, u, y) => [f.x + f.lx * u, y, f.z + f.lz * u];
  const latN = (f, sg) => [f.lx * sg, 0, f.lz * sg];

  // river sections (steel trusses) per deck: s range over water, extended to the banks
  const riverRange = (d) => {
    let a = null, b = null;
    for (let i = 0; i < d.p.length; i++) if (water(d.p[i][0], d.p[i][1])) { if (a === null) a = d.s[i]; b = d.s[i]; }
    return a === null ? null : [a, b];
  };

  // ---------------------------------------------------------------- deck sweep
  const barGap = (d,s,side) => {
    if ((s < 5 && d.endConnected[0] && !embankmentEnds.has(d.ends[0]))
      || (d.len - s < 5 && d.endConnected[1] && !embankmentEnds.has(d.ends[1]))) return true;
    const q=pointAt(d,s), x=q.x-q.tz*side*d.hwV,z=q.z+q.tx*side*d.hwV;
    if (d.slip && overGP(x, z, 0)) return true;
    // the two decks of the Station Road Flyover run into this ring (src/locations/patna-junction/flyovers.js, MOUTHS)
    if (/^R Block/.test(d.name) && Math.hypot(x + 2203, z + 1390) < 14.5 && Math.hypot(x + 2198, z + 1405) > 19) return true;
    return linkIndex.levelAt(x,z,q.y,-.1,d,.55,l=>sharesRoadNode(l,d));
  };
  // Both river bridges and the Ashok Rajpath double decker have white and black barriers; J.P. Setu turns yellow on the
  // Sonpur side.
  const whiteAndBlack = (d, s) => d.tier || d.kind === 'gs' || (d.kind === 'jp' && s < d.truss[1]);
  const underDeckLamps = [], ceilingLights = [];
  const returnDeck = decks.find(d=>d.tier===1);
  const bearingColor = cPier.clone().multiplyScalar(FLYOVER_AO);
  const footSteel = new THREE.Color(0xd6d7d4), footRoof = new THREE.Color(0xe9e9e3);
  function dressFootbridge(d, F) {
    if (d.foot === 'steps' || !d.raised?.every(Boolean) || d.len < 5) return;
    const covered = d.ids.some(id => ATAL_FOOTBRIDGES.has(id));
    const hw = d.hwV;
    for (const end of [0, 1]) {
      for (const inset of [.5, 2.5, 5, 7.5, 10]) {
        if (inset >= d.len / 2) break;
        const q = pointAt(d, end ? d.len - inset : inset), ground = tAt(q.x, q.z), top = q.y - .2;
        const r = .48;
        if (top - ground < 1.2 || !network.support(q.x, q.z, r, ground - .25, top, d, [], vehicleLink)) continue;
        const C = T.get(q.x, q.z, 'conc');
        const steel = T.get(q.x, q.z, 'steel');
        obox(C, q.x, q.z, q.tx, q.tz, .31, .33, ground - .25, ground + .3, cPier);
        obox(steel, q.x, q.z, q.tx, q.tz, .22, .24, ground + .3, top, footSteel);
        obox(steel, q.x, q.z, q.tx, q.tz, .25, hw + .08, top - .24, top + .04, footSteel);
        footSupports.push({ x: q.x, z: q.z, top, r: .33 });
        break;
      }
    }
    if (covered) {
      // The construction photographs show a short concrete median pier that
      // fans out into dark steel braces below the circular truss.
      for (const share of [.5, .46, .54, .42, .58]) {
        const q = pointAt(d, d.len * share), ground = tAt(q.x, q.z), top = q.y - .32;
        if (top - ground < 4 || !network.support(q.x, q.z, .86, ground - .2, top, d, [], vehicleLink)) continue;
        const C = T.get(q.x, q.z, 'conc'), steel = T.get(q.x, q.z, 'steel');
        const cap = ground + Math.min(2.25, (top - ground) * .42);
        obox(C, q.x, q.z, q.tx, q.tz, .57, .63, ground - .2, cap, cPier);
        for (const along of [-1, 1]) for (const side of [-1, 1]) {
          beam(steel, [q.x + q.tx * along * .24 - q.tz * side * .29, cap, q.z + q.tz * along * .24 + q.tx * side * .29],
            [q.x + q.tx * along * .9 - q.tz * side * (hw - .16), top, q.z + q.tz * along * .9 + q.tx * side * (hw - .16)], .19, cSteel);
        }
        footSupports.push({ x:q.x, z:q.z, top:cap, r:.63 });
        break;
      }
    }
    for (let i = 1; i < F.length; i++) {
      const a = F[i - 1], b = F[i], steel = T.get((a.x + b.x) / 2, (a.z + b.z) / 2, 'steel');
      for (const side of [-1, 1]) beam(steel, at(a, side * hw, -.27), at(b, side * hw, -.27), .11, footSteel, .22);
      if (!covered) continue;
      // The photographed spans have a shallow white canopy and an exposed tubular spiral.
      for (let part = 0; part < 6; part++) {
        const u0 = (part / 3 - 1) * (hw + .13), u1 = ((part + 1) / 3 - 1) * (hw + .13);
        const rise = u => 2.34 + .58 * Math.sqrt(Math.max(0, 1 - (u / (hw + .13)) ** 2));
        steel.quad(at(a, u0, rise(u0)), at(a, u1, rise(u1)), at(b, u1, rise(u1)), at(b, u0, rise(u0)), UP, null, footRoof);
        steel.quad(at(a, u1, rise(u1) - .045), at(a, u0, rise(u0) - .045), at(b, u0, rise(u0) - .045), at(b, u1, rise(u1) - .045), DOWN, null, footRoof);
      }
    }
    if (!covered) return;
    const spiral = s => {
      const q = pointAt(d, s), phase = s * Math.PI * 2 / 2.85;
      const u = Math.sin(phase) * (hw + .12);
      return [q.x - q.tz * u, q.y + 1.12 + Math.cos(phase) * 1.78, q.z + q.tx * u];
    };
    const count = Math.ceil(d.len / .34);
    let a = spiral(0);
    for (let i = 1; i <= count; i++) {
      const b = spiral(d.len * i / count);
      beam(T.get((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 'steel'), a, b, .15, footSteel);
      a = b;
    }
  }
  function portalPier(d, f, top) {
    const ground = tAt(f.x, f.z), half = d.hwV;
    if (top - ground < 5.05 || water(f.x, f.z)) return false;
    // When a service road occupies the space below a flyover, put the
    // supports outside both carriageways and span them above traffic.
    for (const extra of [1.4, 3.1, 5.0]) {
      const reach = half + extra;
      const from = side => ({ x: f.x + f.lx * side * reach, z: f.z + f.lz * side * reach });
      const posts = [-1, 1].map(side => {
        const p = from(side);
        return { ...p, bottom: tAt(p.x, p.z) - .35, top, r: .68 };
      });
      if (posts.some(p => !network.check(p.x, p.z, p.r, p.bottom, p.top, d))) continue;
      const count = Math.ceil(reach / .75);
      const cap = Array.from({ length: count * 2 + 1 }, (_, i) => ({
        ...from((i - count) / count), r: .72, bottom: top - .45, top
      }));
      if (!network.support(posts[0].x, posts[0].z, posts[0].r, posts[0].bottom, top, d, [...posts.slice(1), ...cap])) continue;
      const C = T.get(f.x, f.z, 'conc');
      for (const p of posts) {
        obox(C, p.x, p.z, f.tx, f.tz, .47, .49, p.bottom, top - .22, cPier);
        portalSupports.push({ x:p.x, z:p.z, r:.5, top });
      }
      obox(C, f.x, f.z, f.tx, f.tz, .62, reach + .49, top - .45, top, cGird);
      return true;
    }
    return false;
  }
  // Where two decks run at one level (parallel flyovers that merge, a fork, a ramp beside its deck) both would draw
  // asphalt in the same plane and flicker. The longer deck keeps its height; the other lies 4 cm lower under it, only
  // along that stretch.
  const SINK = .04, sinks = new Map(), beside = new Map();   // beside: the longer decks whose edge may run along this one
  {
    const box = (d) => { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of d.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } return { x0, z0, x1, z1 }; };
    const drawn = [];
    for (const d of decks.filter((d) => !d.foot).sort((a, b) => b.len - a.len)) {
      const F = frames(d), e = d.hwV - .1, sink = new Float32Array(F.length), own = box(d);
      for (const o of drawn) {
        const reach = d.hwV + o.d.hwV + 6;
        if (own.x0 - reach > o.x1 || own.x1 + reach < o.x0 || own.z0 - reach > o.z1 || own.z1 + reach < o.z0) continue;
        if (!beside.has(d)) beside.set(d, []);
        beside.get(d).push(o.d);
        F.forEach((f, i) => {
          if (f.x + reach < o.x0 || f.x - reach > o.x1 || f.z + reach < o.z0 || f.z - reach > o.z1) return;
          for (const u of [-e, -e / 2, 0, e / 2, e]) {
            const near = deckNearest(o.d, f.x + f.lx * u, f.z + f.lz * u, o.d.hwV + .2);
            if (near.d > o.d.hwV + .2 || Math.abs(pointAt(o.d, near.s).y - f.y) > .5) continue;
            let j = 0; while (j < o.sink.length - 1 && o.d.s[j] < near.s) j++;
            sink[i] = Math.max(sink[i], Math.max(o.sink[j], o.sink[Math.max(0, j - 1)]) + SINK);
          }
        });
      }
      const wide = sink.map((v, i) => Math.max(v, sink[i - 1] || 0, sink[i + 1] || 0));
      if (wide.some(Boolean)) sinks.set(d, wide);
      drawn.push({ d, sink: wide, ...own });
    }
  }
  // Twin carriageways that touch share one crash barrier. The longer deck builds it.
  const barrierShared = (d, [x0, y, z0], [x1, , z1]) => (beside.get(d) || []).some((o) => {
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2, near = deckNearest(o, x, z, o.hwV + BAR);
    // the Kurji decks overlap at one end: the shorter one's railing would stand on the longer one's asphalt
    if (nearKurjiBridge(x, z) && o.len > d.len && near.d < o.hwV - BAR / 2 && near.s > 1 && near.s < o.len - 1 && Math.abs(pointAt(o, near.s).y - y) < .3) return true;
    return Math.abs(near.d - (o.hwV - BAR / 2)) < BAR * .7 && near.s > 1 && near.s < o.len - 1 && Math.abs(pointAt(o, near.s).y - y) < .3;
  });
  function sweep(d) {
    const F = frames(d), hw = d.hwV, n = F.length;
    sinks.get(d)?.forEach((v, i) => { F[i].y -= v; });
    if (d.foot) dressFootbridge(d, F);
    const two = !d.oneway, lanesN = Math.max(1, d.lanes || 2);
    const bailey = /Bailey Road/i.test(d.name);
    const truss = d.truss || null;     // [s0, s1] of a steel truss span section (no concrete girder there)
    let wasFilled = false;
    // The box girder keeps a passage of 4.6 m over the ground while it can: where the deck comes down it gets shallower.
    const girder = (f) => Math.min(d.kind === 'jp' ? 2.4 : d.depth, Math.max(.95, f.y - tAt(f.x, f.z) - 4.6));
    for (let i = 0; i + 1 < n; i++) {
      const a = F[i], b = F[i + 1], mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2, sm = (a.s + b.s) / 2;
      const D = T.get(mx, mz, d.kind === 'jp' ? 'setuDeck' : 'deck'), C = T.get(mx, mz, 'conc');
      if(d.foot){
        // Walk physics uses the continuous stair pitch. Draw individual treads
        // on that pitch and keep all of the carriageway below the span clear.
        const count=d.foot==='steps'?Math.max(1,Math.round(Math.abs(b.y-a.y)/.16)):1;
        const frame=t=>({...a,x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,y:a.y+(b.y-a.y)*t});
        for(let j=0;j<count;j++){
          const p=frame(j/count),q=frame((j+1)/count);
          const y=d.foot==='steps'?(p.y+q.y)/2:p.y;
          const h=d.foot==='steps'?y:q.y;
          C.quad(atY(p,-hw,y),atY(p,hw,y),atY(q,hw,h),atY(q,-hw,h),UP,null,cWalk);
          if(count>1)C.quad(atY(q,-hw,y),atY(q,hw,y),atY(q,hw,y+(b.y-a.y)/count),atY(q,-hw,y+(b.y-a.y)/count),[a.tx,0,a.tz],null,cSlab);
        }
        for(const side of [-1,1]){
          const u=side*hw;
          C.quad(at(a,u,-.18),at(b,u,-.18),at(b,u,.03),at(a,u,.03),latN(a,side),null,cSlab);
          // painted pipe rails in closed bars: a flat strip had no back and vanished from the deck side
          const S=T.get(mx,mz,'steel'), r=u-side*.05;
          beam(S,at(a,r,1),at(b,r,1),.055,cRailing); beam(S,at(a,r,.52),at(b,r,.52),.035,cRailing);
          const posts=Math.max(1,Math.round((b.s-a.s)/2.2));
          for(let j=0;j<posts+(i+2===n);j++){const p=frame(j/posts);beam(S,at(p,r,-.05),at(p,r,1),.05,cRailing);}
        }
        C.quad(at(a,-hw,-.18),at(b,-hw,-.18),at(b,hw,-.18),at(a,hw,-.18),DOWN,null,cSlab);
        continue;
      }
      const e = hw - BAR;
      // [rx-road] uv = (lateral m, s m), colour = (half width / 16, two-way, lanes / 8): edge lines, the double yellow
      // centre line and lane dashes are drawn (worn) by asphaltLook instead of as separate quads
      // a slip road shares the carriageway's surface where the two overlap
      if (!(d.slip && overGP(mx, mz, -1.5))) D.quad(at(a, -e, 0.03), at(a, e, 0.03), at(b, e, 0.03), at(b, -e, 0.03), UP, [[-e, a.s], [e, a.s], [e, b.s], [-e, b.s]], new THREE.Color(e / 16, two ? 1 : 0, lanesN / 8));
      // New Jersey barriers
      for (const sg of [-1, 1]) {
        // Share the asphalt edge exactly, both in plan and in height. Previously
        // the barrier started 3 cm outboard and 3 cm below the wearing course.
        if (barGap(d, sm, sg)) {
          // the open strip is roadway, dusty and without lines (flags 2 and 4): in concrete it lay on the asphalt as a pale sheet
          D.quad(at(a,sg*e,.03),at(b,sg*e,.03),at(b,sg*hw,0),at(a,sg*hw,0),UP,[[sg*e,a.s],[sg*e,b.s],[sg*hw,b.s],[sg*hw,a.s]],new THREE.Color(e/16,6,.125));
          C.quad(at(a,sg*hw,0),at(b,sg*hw,0),at(b,sg*hw,-.62),at(a,sg*hw,-.62),latN(a,sg),null,cSlab);
          continue;
        }
        const offset = sg * (hw - BAR / 2);
        const from = at(a, offset, .03), to = at(b, offset, .03);
        // Without a barrier of its own the strip it would cover is closed with concrete.
        if (barrierShared(d, from, to)) C.quad(at(a, sg * e, .03), at(b, sg * e, .03), at(b, sg * hw, 0), at(a, sg * hw, 0), UP, null, cDark);
        else if (kurjiRailSpan(kurjiSpans, from, to, d.p)) {
          // solid: these decks are too low for the rule that keeps vehicles on a flyover
          const [dx, dz] = [to[0] - from[0], to[2] - from[2]], l = Math.hypot(dx, dz);
          if (l > .05) columns.push({ x: (from[0] + to[0]) / 2, z: (from[2] + to[2]) / 2, hw: .14, hl: l / 2, yaw: Math.atan2(dx, dz), bottom: Math.min(from[1], to[1]) - .3, top: Math.max(from[1], to[1]) + .9 });
        } else {
          barrierSpan(whiteAndBlack(d, sm) ? whiteBarriers : barrierPlacements, from, to, BAR);
          // Near its ends a deck is too low for the rule that keeps vehicles on a flyover: there the blocks are solid themselves.
          const [dx, dz] = [to[0] - from[0], to[2] - from[2]], l = Math.hypot(dx, dz);
          if (l > .05 && Math.min(a.y - tAt(a.x, a.z), b.y - tAt(b.x, b.z)) < 1.6) columns.push({ x: (from[0] + to[0]) / 2, z: (from[2] + to[2]) / 2, hw: BAR / 2, hl: l / 2, yaw: Math.atan2(dx, dz), bottom: Math.min(from[1], to[1]) - .3, top: Math.max(from[1], to[1]) + .85 });
        }
        // The instanced GLB supplies the visible Jersey profile. Keep the deck fascia underneath it.
        C.quad(at(a, sg * hw, 0), at(b, sg * hw, 0), at(b, sg * hw, -0.62), at(a, sg * hw, -0.62), latN(a, sg), null, cSlab);
      }
      // slab underside; over another deck a solid 1 m slab with no girder below (separateCrossings)
      const overD = d.overDeck && d.overDeck.some(s => Math.abs(sm - s) < 16);
      if (overD) {
        for (const sg of [-1, 1]) C.quad(at(a, sg * hw, -0.62), at(b, sg * hw, -0.62), at(b, sg * hw, -1.0), at(a, sg * hw, -1.0), latN(a, sg), null, cSlab);
        C.quad(at(a, -hw, -1.0), at(a, hw, -1.0), at(b, hw, -1.0), at(b, -hw, -1.0), DOWN, null, cSlab);
        continue;
      }
      C.quad(at(a, -hw, -0.62), at(a, hw, -0.62), at(b, hw, -0.62), at(b, -hw, -0.62), DOWN, null, cSlab);
      // below the slab: ramp walls near the ground, a box girder on the approaches, nothing under a steel truss
      const ga = tAt(a.x, a.z), gb = tAt(b.x, b.z), clear = Math.min(a.y - ga, b.y - gb);
      const inTruss = truss && sm > truss[0] && sm < truss[1];
      // The ramps of the main road flyovers run close beside their surface roads: only a road through the middle keeps one open.
      const filled = clear < 3.2 && network.check(mx, mz, d.whole ? hw * .4 : hw, (ga + gb) / 2 + 0.1, (a.y + b.y) / 2 - 0.62, d);
      // the abutment: an end wall where the fill stops and the open span begins
      if (d.whole && i && filled !== wasFilled) {
        const way = filled ? -1 : 1;
        C.quad(at(a, -hw, -.62), at(a, hw, -.62), atY(a, hw, ga - .4), atY(a, -hw, ga - .4), [a.tx * way, 0, a.tz * way], null, cGird);
      }
      wasFilled = filled;
      if (filled) {
        for (const sg of [-1, 1]) C.quad(at(a, sg * hw, -0.62), at(b, sg * hw, -0.62), atY(b, sg * hw, gb - 0.4), atY(a, sg * hw, ga - 0.4), latN(a, sg), null, cGird);
        // The drawn walls close the ramp to the ground, so its fill is solid below the deck.
        const top = Math.min(a.y, b.y) - 0.3, floor = Math.min(ga, gb);
        if (top - floor > 0.4) column(mx, mz, (b.s - a.s) / 2, hw, a.tx, a.tz, floor - 0.4, top);
      } else if (!inTruss) {
        const gw = d.kind === 'jp' || d.kind === 'gs' ? 0.72 : 0.66, gb2 = d.kind === 'jp' ? 0.42 : 0.4, da = -girder(a), db = -girder(b);
        for (const sg of [-1, 1]) C.quad(at(a, sg * hw * gw, -0.62), at(b, sg * hw * gw, -0.62), at(b, sg * hw * gb2, db), at(a, sg * hw * gb2, da), [a.lx * sg, -0.6, a.lz * sg], null, cGird);
        C.quad(at(a, -hw * gb2, da), at(a, hw * gb2, da), at(b, hw * gb2, db), at(b, -hw * gb2, db), DOWN, null, cGird);
      }
    }
    if(d.foot)return;
    // piers every ~30 m on the approaches and flyovers
    const span = d.kind === 'jp' || d.kind === 'gs' ? 34 : 30;
    let next = span * 0.6;
    for (let i = 0; i < n; i++) {
      const f = F[i]; if (f.s < next) continue;
      next = f.s + span;
      if (truss && f.s > truss[0] - 8 && f.s < truss[1] + 8) continue;
      if (d.overDeck && d.overDeck.some(s => Math.abs(f.s - s) < 18)) continue;   // the deck below is in the way
      const g = tAt(f.x, f.z), top = f.y - girder(f);
      if (top - g < 2.2) continue;
      // Paired side columns bear on the lower deck edge beams. Keep the
      // middle of both carriageways clear and put lights beneath the crosshead.
      if(d.tier===2 && returnDeck && f.z>1320 && f.z<2380){
        const q=deckNearest(returnDeck,f.x,f.z);
        const floor=pointAt(returnDeck,q.s).y;
        const C=T.get(f.x,f.z,'conc');
        for(const sign of [-1,1]){
          const u=sign*(hw+.18);
          column(f.x+u*f.lx,f.z+u*f.lz,.62,.4,f.tx,f.tz,floor-.58,top);
          obox(C,f.x+u*f.lx,f.z+u*f.lz,f.tx,f.tz,.62,.4,floor-.58,top,cPier);
          obox(C,f.x+u*f.lx,f.z+u*f.lz,f.tx,f.tz,.8,.57,floor-.58,floor+.26,cGird);
        }
        obox(C,f.x,f.z,f.tx,f.tz,.68,hw+.58,top-.44,top+.22,cGird);
        ceilingLights.push(f);
        underDeckLamps.push([f.x,top-.55,f.z,.55,floor]);
        continue;
      }
      const capWidth = hw * (d.kind === 'gs' ? 0.95 : 0.82);
      const cap = [-1, -0.5, 0, 0.5, 1].map(side => ({
        x: f.x + f.lx * side * capWidth, z: f.z + f.lz * side * capWidth,
        r: Math.hypot(1.4, capWidth * 0.25), bottom: top - (bailey ? 1.7 : 1), top,
      }));
      if (!network.support(f.x, f.z, d.kind === 'gs' ? Math.hypot(1.1, hw * .78) : 1.5, g - .5, top - 1, d, cap)) {
        if (d.kind === 'fly') portalPier(d, f, top);
        continue;
      }
      const C = T.get(f.x, f.z, 'conc');
      if (d.kind === 'gs') {   // the old Setu: wall piers
        obox(C, f.x, f.z, f.tx, f.tz, 1.1, hw * 0.78, g - 0.5, top - 0.9, cPier);
        column(f.x, f.z, 1.1, hw * .78, f.tx, f.tz, g - .5, top - .9);
        obox(C, f.x, f.z, f.tx, f.tz, 1.4, hw * 0.95, top - 0.9, top, cPier);
      } else if (bailey) {
        const yaw = Math.atan2(f.lx, f.lz);
        // Under-deck lights borrow the existing scene light slots and the road shader.
        if (top - g > 4.1) underDeckLamps.push([f.x + f.lx * 2.1, top - .17, f.z + f.lz * 2.1, .32, g]);
        columns.push(pier(C, f.x, f.z, yaw, g - .5, top - .2, cGird, cPier,
          { height: 1.5, cap: capWidth, neck: .97, r: .93, depth: 1, pads: capWidth * .65 }));
      } else {                 // round column + hammerhead cap
        const r = d.kind === 'jp' ? 1.35 : 0.95;
        prism(C, f.x, f.z, r, g - 0.5, top - 1.0, cPier, 10);
        column(f.x, f.z, r * .9, r * .9, f.tx, f.tz, g - .5, top - 1);
        obox(C, f.x, f.z, f.tx, f.tz, 1.0, hw * 0.82, top - 1.0, top, bearingColor, 0.35);
      }
      if (water(f.x, f.z)) prism(C, f.x, f.z, 2.4, WATER_Y - 1.5, WATER_Y + 0.7, cFoot, 12);
    }
    // lamps on the barriers, alternating sides
    // Inside the steel four to a span, half way between two cross beams and just under them.
    const steelFrom = d.kind === 'jp' ? d.truss[0] + SHORT : Infinity, steelTo = d.kind === 'jp' ? d.truss[1] - SHORT : Infinity;
    const lampAt = [];
    for (let s = 18; s < d.len - 10; s += 38) if (s < steelFrom - 8 || s > steelTo + 8) lampAt.push([s, 1]);
    for (let s = steelFrom + 2.5 * SETU_SPAN / 16; s < steelTo; s += SETU_SPAN / 4) lampAt.push([s, .76]);
    for (const [k, [s, tall]] of lampAt.entries()) {
      const q = pointAt(d, s), sg = k % 2 ? 1 : -1;
      if (q.y - tAt(q.x, q.z) < 1.5 && d.kind !== 'jp') continue;
      if (barGap(d, s, sg)) continue;
      const x = q.x - q.tz * sg * (hw - 0.2), z = q.z + q.tx * sg * (hw - 0.2);
      if (network.check(x, z, 0.2, q.y + 1.0, q.y + 10.1, d)) {
        lamps.push({ x, y: q.y + 1.0, deckY: q.y, z, nx: q.tz * sg, nz: -q.tx * sg, tall });
      }
    }
    // barricade where the deck runs off the built map (and at a dead end in the air)
    for (const e of [0, 1]) if (d.open[e] || (d.kind === 'gs' && e === (d.tag === 'gsN' ? 1 : 0))) {
      const q = pointAt(d, e ? d.len - 1.2 : 1.2), B = T.get(q.x, q.z, 'conc');
      for (let u = -hw + 0.8; u < hw; u += 1.6) obox(B, q.x - q.tz * u, q.z + q.tx * u, q.tx, q.tz, 0.25, 0.7, q.y, q.y + 0.9, (Math.round(u / 1.6) & 1) ? new THREE.Color(0xf0f0f0) : new THREE.Color(0xc02020));
    }
    return F;
  }

  // ---------------------------------------------------------------- J.P. Setu: steel truss + railway
  const rail = { tracks: [], length: 0 }, cageMeshes = [], TRUSS_LINE = 5.75;
  // What stands along the concrete approach and on the barriers outside the steel.
  function dressSetu(X0, X1) {
    const cPost = new THREE.Color(0xd3d0c6), brown = new THREE.Color(0x5c4032), step = 5;
    for (let s = 0; s < jp.len - 4; s += step) {
      const e = Math.min(jp.len - 1, s + step), m = pointAt(jp, (s + e) / 2);
      if (s + step > X0 + SHORT && s < X1 - SHORT) continue;
      const S = T.get(m.x, m.z, 'setu'), C = T.get(m.x, m.z, 'conc');
      const at = (u, y, k) => { const q = pointAt(jp, k); return [q.x - q.tz * u, q.y + y, q.z + q.tx * u]; };
      for (const side of [-1, 1]) {
        if (barGap(jp, (s + e) / 2, side)) continue;
        pipeRail(S, at, side, s, e, jp.hwV - BAR / 2);
        const edge = at(side * (jp.hwV + 1.6), 0, (s + e) / 2);
        if (s + step > X0 || linkIndex.levelAt(edge[0], edge[2], edge[1], .2, jp, 2.2)) continue;
        // a raised walk outside the barrier, white posts and two thin pipes
        const a = side * jp.hwV, b = side * (jp.hwV + 1.25);
        C.quad(at(a, .18, s), at(a, .18, e), at(b, .18, e), at(b, .18, s), UP, null, cSlab);
        C.quad(at(b, .18, s), at(b, .18, e), at(b, -.4, e), at(b, -.4, s), [-m.tz * side, 0, m.tx * side], null, cSlab);
        C.quad(at(a, -.4, s), at(a, -.4, e), at(b, -.4, e), at(b, -.4, s), DOWN, null, cSlab);
        const u = side * (jp.hwV + 1.13);
        for (const h of [.55, .95]) bar(S, at(u, h, s), at(u, h, e), .06, brown);
        for (const k of [s + .6, s + 3.9]) if (k < X0 - 1) bar(S, at(u, .15, k), at(u, 1.22, k), .2, cPost, .2, true);
      }
    }
    // The height bar at the foot spans both lanes just before the deck.
    const foot = linkIndex.query(3454.8, -5024, undefined, {});
    if (foot) {
      const [ax, az] = foot.l.p[foot.i], [bx, bz] = foot.l.p[foot.i + 1], l = Math.hypot(bx - ax, bz - az), q = { x: foot.px, y: foot.y, z: foot.pz, tx: (bx - ax) / l, tz: (bz - az) / l }, w = foot.hw * 1.06 + .42;
      heightFrame(T.get(q.x, q.z, 'setu'), setuBoards, columns, q, -w, w, { sink: 3, props: false, tall: .25 });
    }
    // Over the Ganga Path: two frames in a row on each side of the bridge, on both carriageways. The disc faces the traffic.
    for (const c of cws) {
      let i = 0, best = 1e9;
      for (let k = 0; k < c.n; k++) { const p = c.at(k, 1.6), n = deckNearest(jp, p.x, p.z, best); if (n.d < best && n.s < jp.truss[0] + 200) { best = n.d; i = k; } }
      if (best > 15) continue;
      for (const [off, first] of [[-37, true], [-24, false], [24, false], [37, false]]) {
        let k = i; while (k > 1 && k < c.n - 2 && Math.abs(c.s[k] - c.s[i]) < Math.abs(off)) k += Math.sign(off);
        const m = c.at(k, 0), y = c.elevation(k);
        if (!network.check(...[PARAPET + .55].flatMap((u) => { const p = c.at(k, u); return [p.x, p.z]; }), .25, y + .3, y + 5, null)) continue;
        // the carriageway's own normal points to its outer side: +u is the left of the traffic
        const side = -c.nx[k] * c.tz[k] + c.nz[k] * c.tx[k] > 0 ? 1 : -1, u = [CW_IN - .55, PARAPET + .5].map((v) => v * side).sort((a, b) => a - b);
        heightFrame(T.get(m.x, m.z, 'setu'), setuBoards, columns, { x: m.x, y, z: m.z, tx: c.tx[k], tz: c.tz[k] }, u[0], u[1], { sink: 1.6, disc: first || off === -24 });
      }
    }
    // Small signs. +u is the right of a driver bound for Sonpur, and traffic keeps left.
    const stand = (kind, s, side, back, opt) => { const q = pointAt(jp, s), u = side * (jp.hwV + .16), k = back ? -1 : 1; setuBoards.post(kind, q.x - q.tz * u, q.y + .1, q.z + q.tx * u, q.tx * k, q.tz * k, opt); };
    stand('overtake', 40, -1, false, { high: 3 }); stand('twoWay', 95, -1, false, { high: 3 }); stand('overtake', X0 - 60, 1, true, { high: 3 });
    // The approach turns left on its way up: SEEN, yellow chevrons on that side; the other side carries them for the way down.
    for (let s = 330; s < X0 - 50; s += 22) { stand('left', s, -1, false, { high: 3, size: .8, banded: false }); stand('right', s + 9, 1, true, { high: 3, size: .8, banded: false }); }
    for (let k = 0; k * 4 * SETU_SPAN < X1 - X0 - 2 * SHORT; k++) { stand('stop', X0 + SHORT + k * 4 * SETU_SPAN - 1, -1, false, { high: 2.6, size: .6 }); stand('stop', X0 + SHORT + (k * 4 + 2) * SETU_SPAN + 1, 1, true, { high: 2.6, size: .6 }); }
    // The road is closed at the edge of the map: boards from 700 m on, then drums that narrow it to one lane.
    const E = jp.len;
    for (const left of [700, 400, 200]) { const q = pointAt(jp, E - left), u = -(jp.hwV - .2);
      signs.push({ lines: ['आगे रास्ता बंद है', `ROAD CLOSED · ${left} m`], x: q.x - q.tz * u, y: q.y + 1, z: q.z + q.tx * u, yaw: Math.atan2(-q.tx, -q.tz), w: 3, h: 1.25, bg: '#a3271d', post: true }); }
    for (let k = 0; k < 9; k++) { const q = pointAt(jp, E - 62 + k * 6.5), u = -4.2 + k * .5; drum(T.get(q.x, q.z, 'setu'), columns, q.x - q.tz * u, q.y, q.z + q.tx * u); }
    const bankClear = (x, z, r) => deckNearest(jp, x, z, r + 6).d > r + 6 && !rail.tracks.some((track) => track.points.some(([a, b], i) => i % 2 === 0 && Math.abs(a - x) < 60 && Math.hypot(a - x, b - z) < r + 9));
    farGround = () => farBank((x, z) => T.get(x, z, 'setu'), tAt, (x, z) => !water(x, z) && land.classAt(x, z) !== 1, bankClear);
  }
  let farGround = null;
  let trainGroup = null;
  if (jp) {
    const cr = (() => { for (let i = 0; i < jp.p.length; i++) if (overGP(jp.p[i][0], jp.p[i][1], 0)) return jp.s[i]; return 600; })();
    jp.crossS = cr;
    const YB = JP_H - 10.5, RAIL_Y = YB + 0.55;
    const mapped = osm.jpRail?.map(ways => mappedTrack(ways, tAt, RAIL_Y, land.x1 - 35)).filter(Boolean) || [];
    // 64 m, 36 spans of 123 m, 64 m from the first pier on the city side of the Ganga Path
    const X0 = deckNearest(jp, ...SETU_START).s, X1 = Math.min(jp.len - 60, X0 + SETU_LENGTH), LAST = Math.round((X1 - X0 - 2 * SHORT) / SETU_SPAN);
    jp.truss = [X0, X1];
    jp.railY = RAIL_Y;
    setuDeck = setuRoad(RX.asphaltLook({ mode: 'deck', wet, low: quality.low }), jp.truss, [14, X0 - 12, X1 + 30, jp.len - 330, jp.len - 160]);
    sweep(jp);
    const steel = (p) => T.get(p.x, p.z, 'setu'), along = pointAt(jp, X0 + 1000), yaw = Math.atan2(along.tx, along.tz);
    // The two short spans carry the road on top, under open sky.
    for (const s of [X0, X1 - SHORT]) {
      const o = pointAt(jp, s);
      spanSteel(T.get(o.x, o.z, 'setu'), SHORT, 4, { upper: false, at: (u, y, z) => [o.x - along.tz * u + along.tx * z, JP_H + y, o.z + along.tx * u + along.tz * z] });
    }
    const joints = Array.from({ length: LAST }, (_, k) => pointAt(jp, X0 + SHORT + k * SETU_SPAN)), origins = joints.map((q) => [q.x, JP_H, q.z]);
    const cage = setuCage(origins, yaw, setuMat);
    origins.forEach((o, k) => setuBoards.number(k + 2, o, yaw));
    // The lens of a bus or an orbiting view stays inside the steel: a thin plane along each truss, above the barriers.
    for (const q of joints) for (const n of [-1, 1]) columns.push({ x: q.x - along.tz * n * 5.6 + along.tx * SETU_SPAN / 2, z: q.z + along.tx * n * 5.6 + along.tz * SETU_SPAN / 2, hw: .2, hl: SETU_SPAN / 2, yaw, bottom: JP_H + 1.35, top: JP_H + 9.3 });
    ticks.push(() => cage.update());
    cageMeshes.push(...cage.meshes);
    // Twin round piers on one well cap with a railed gallery under the bearings.
    for (const s of [X0, ...Array.from({ length: LAST + 1 }, (_, k) => X0 + SHORT + k * SETU_SPAN), X1]) {
      const q = pointAt(jp, s), g = tAt(q.x, q.z), top = YB - 1.9, C = T.get(q.x, q.z, 'conc'), S = steel(q), r = 2.2, side = 3.75;
      const cap = [-1, 1].map((n) => ({ x: q.x - q.tz * n * side, z: q.z + q.tx * n * side, r, bottom: g - .5, top }));
      if (!network.support(q.x, q.z, 1.8, top, top + 1.4, jp, cap)) continue;
      for (const { x, z } of cap) { prism(C, x, z, r, g - .5, top, cPier, 18); column(x, z, r * .88, r * .88, q.tx, q.tz, g - .5, top); }
      obox(C, q.x, q.z, q.tx, q.tz, 2.1, side + r + .1, top, top + .55, cPier);
      for (const n of [-1, 1]) for (const a of [-1.1, 1.1]) obox(C, q.x - q.tz * n * TRUSS_LINE + q.tx * a, q.z + q.tx * n * TRUSS_LINE + q.tz * a, q.tx, q.tz, .5, .5, top + .55, top + 1.42, cDark);
      if (water(q.x, q.z)) obox(C, q.x, q.z, q.tx, q.tz, 3.6, side + r + 1.6, WATER_Y - 2, WATER_Y + 2.6, cFoot);
      else obox(C, q.x, q.z, q.tx, q.tz, 3.6, side + r + 1.6, g - .5, g + .35, cFoot);
      const P = (a, u, y) => [q.x + q.tx * a - q.tz * u, top + y, q.z + q.tz * a + q.tx * u], ha = 3.1, hu = side + r + 1.2;
      for (const [a0, u0, a1, u1] of [[-ha, -hu, ha, -hu], [ha, -hu, ha, hu], [ha, hu, -ha, hu], [-ha, hu, -ha, -hu]]) {
        for (const y of [.15, .65, 1.15]) bar(S, P(a0, u0, y), P(a1, u1, y), y < .2 ? .16 : .06, cRailing);
        const n = Math.round(Math.hypot(a1 - a0, u1 - u0) / 1.55); for (let k = 0; k < n; k++) bar(S, P(a0 + (a1 - a0) * k / n, u0 + (u1 - u0) * k / n, .1), P(a0 + (a1 - a0) * k / n, u0 + (u1 - u0) * k / n, 1.17), .06, cRailing);
      }
      S.quad(P(-ha, -hu, .14), P(ha, -hu, .14), P(ha, hu, .14), P(-ha, hu, .14), UP, null, cPlate); S.quad(P(-ha, -hu, .06), P(ha, -hu, .06), P(ha, hu, .06), P(-ha, hu, .06), DOWN, null, cPlate);
    }
    // Past the last mapped pier the rail map still says truss: plain girders carry the tracks on to the bank.
    if (mapped[0]) for (let s = X0 + SETU_LENGTH; s < X0 + mapped[0].trussEnd - mapped[0].trussStart; s += 22) {
      const l = Math.min(22, X0 + mapped[0].trussEnd - mapped[0].trussStart - s), m = joints[0], t = s + l / 2 - X0 - SHORT, x = m.x + along.tx * t, z = m.z + along.tz * t, C = T.get(x, z, 'conc');
      obox(C, x, z, along.tx, along.tz, l / 2, 4.5, RAIL_Y - .9, RAIL_Y - .16, cSlab); obox(C, x, z, along.tx, along.tz, l / 2, 3, RAIL_Y - 2.3, RAIL_Y - .9, cGird, 1);
      const e = [x + along.tx * l / 2, z + along.tz * l / 2], g = tAt(...e);
      if (RAIL_Y - 2.3 - g > 2 && network.support(...e, 1.4, g - .4, RAIL_Y - 2.3, jp)) { prism(C, ...e, 1.2, g - .4, RAIL_Y - 2.3, cPier, 12); column(...e, 1.05, 1.05, along.tx, along.tz, g - .4, RAIL_Y - 2.3); }
    }
    dressSetu(X0, X1);
    rail.tracks = mapped;
    rail.length = mapped[0]?.length || 0;
    cageMeshes.push(...farGround().meshes);
    const ballast = new THREE.Color(0x666051);
    for (const track of rail.tracks) {
      const { points, heights, distance, kinds } = track;
      const frames = roadFrame(points);
      const at = (i, offset, y) => [points[i][0] + frames[i][0] * offset,
        heights[i] + y, points[i][1] + frames[i][1] * offset];
      // Adjacent ballast strips share a cross-section. Taper to the
      // retaining wall before a street instead of leaving the slope open.
      const hw = 1.98;
      const terrain = points.map(([x,z]) => tAt(x,z));
      const fills = new Uint8Array(kinds.length);
      const flare = k => Math.max(0, Math.min(8, 1.5 * (heights[k] - terrain[k])));
      for (let i = 0; i < kinds.length; i++) {
        if (kinds[i] === 'truss' || kinds[i] === 'viaduct' || heights[i] - terrain[i] <= .45) continue;
        const j = i + 1, [ax, az] = points[i], [bx, bz] = points[j];
        const x = (ax + bx) / 2, z = (az + bz) / 2;
        if (!network.check(x,z,hw + .7,(terrain[i]+terrain[j])/2,(heights[i]+heights[j])/2 - .2)) continue;
        const radius = Math.hypot(hw + Math.max(flare(i),flare(j)), (distance[j]-distance[i])/2);
        fills[i] = network.check(x,z,radius,Math.min(terrain[i],terrain[j]),Math.max(heights[i],heights[j])) ? 2 : 1;
      }
      const width = k => hw + (fills[k-1] === 2 && fills[k] === 2 ? flare(k) : 0);
      let nextPier = 18, nextWire = 0;
      for (let i = 0; i < kinds.length; i++) {
        const j = i + 1, [ax, az] = points[i], [bx, bz] = points[j];
        const length = distance[j] - distance[i], s = distance[i], kind = kinds[i];
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const S = T.get(mx, mz, 'steel'), C = T.get(mx, mz, 'conc');
        const ga = terrain[i], clearance = heights[i] - ga;
        const elevated = kind === 'viaduct';
        if (kind !== 'truss') {
          const bottom = elevated ? -1.28 : -0.18;
          const foot = (k, side) => at(k, side * width(k), fills[i] ? terrain[k] - heights[k] - .15 : bottom);
          // Close the exposed abutment at a change from fill to open deck.
          if (fills[i]) for (const k of [i,j]) {
            if (fills[k === i ? i-1 : j] || heights[k] <= terrain[k]) continue;
            const sign = k === i ? -1 : 1;
            C.quad(at(k,-hw,-.15), at(k,hw,-.15), foot(k,1), foot(k,-1),
              [sign*(bx-ax),0,sign*(bz-az)], null, ballast);
          }
          C.quad(at(i, -hw, -0.16), at(i, hw, -0.16), at(j, hw, -0.16), at(j, -hw, -0.16),
            UP, null, elevated ? cSlab : ballast);
          for (const side of [-1, 1]) {
            const top = elevated ? 0.64 : -0.15;
            C.quad(at(i, side * hw, top), at(j, side * hw, top), foot(j, side), foot(i, side),
              [frames[i][0] * side, 0, frames[i][1] * side], null, elevated ? cGird : ballast);
            if (elevated) C.quad(at(i, side * hw, top), at(j, side * hw, top),
              at(j, side * (hw - 0.16), top), at(i, side * (hw - 0.16), top), UP, null, cBar);
          }
          if (elevated) {
            C.quad(at(i, -hw, bottom), at(i, hw, bottom), at(j, hw, bottom), at(j, -hw, bottom), DOWN, null, cDark);
            if (s >= nextPier && clearance > 2.6) {
              nextPier = s + 28;
              if (network.support(ax, az, 1.55, ga - 0.4, heights[i] + bottom)) {
                obox(C, ax, az, (bx - ax) / length, (bz - az) / length, 0.75, 1.3, ga - 0.4, heights[i] + bottom, cPier);
                column(ax, az, .75, 1.3, bx - ax, bz - az, ga - .4, heights[i] + bottom);
              }
            }
          }
        }
        for (const offset of [-0.838, 0.838]) beam(S, at(i, offset, 0), at(j, offset, 0), 0.09, cRail, 0.15);
        beam(S, at(i, 0, 5.2), at(j, 0, 5.2), 0.035, cWire);
        if (kind !== 'truss' && s >= nextWire) {
          nextWire = s + 40;
          const q = at(i, 1.78, 0);
          if (network.check(q[0], q[2], 0.15, q[1], q[1] + 6.15)) {
            beam(S, q, at(i, 1.78, 6.1), 0.17, cSteelGS);
            beam(S, at(i, 1.78, 6.1), at(i, 0, 5.5), 0.08, cSteelGS);
          }
        }
      }
    }
    if (rail.tracks.length) {
      const train = buildTrain(rail.tracks, onNight);
      ticks.push(train.tick); trainGroup = train.group;
    }

  }

  // ---------------------------------------------------------------- Mahatma Gandhi Setu: through trusses over the river
  for (const d of gsList) {
    const rr = riverRange(d);
    if (rr) {
      // the steel spans cover the river; the Gai Ghat ramp joins on the concrete approach, clear of them
      const SSP = 121;
      let a0 = rr[0] - 40, a1 = rr[1] + 40;
      const NS = Math.max(1, Math.round((a1 - a0) / SSP));
      d.truss = d.tag === 'gsS' ? [Math.max(2, a1 - NS * SSP), a1] : [a0, Math.min(d.len - 2, a0 + NS * SSP)];
    }
    sweep(d);
    if (!d.truss) continue;
    const yb = GS_H - 1.0, yt = yb + 9.2, zo = d.hwV + 0.3, SSP = 121;
    const NS = Math.floor((d.truss[1] - d.truss[0]) / SSP);
    for (let k = 0; k < NS; k++) {
      const qa = pointAt(d, d.truss[0] + k * SSP + 0.6), qb = pointAt(d, d.truss[0] + (k + 1) * SSP - 0.6);
      const S = T.get((qa.x + qb.x) / 2, (qa.z + qb.z) / 2, 'steel');
      const dx = qb.x - qa.x, dz = qb.z - qa.z, Ls = Math.hypot(dx, dz), tx = dx / Ls, tz = dz / Ls, lx = -tz, lz = tx, P = 12, pl = Ls / P;
      const pt = (t, u, y) => [qa.x + tx * t + lx * u, y, qa.z + tz * t + lz * u];
      for (const u of [-zo, zo]) {
        beam(S, pt(0, u, yb), pt(Ls, u, yb), 0.9, cSteelGS, 0.75);
        beam(S, pt(pl, u, yt), pt(Ls - pl, u, yt), 0.9, cSteelGS, 0.8);
        beam(S, pt(0, u, yb), pt(pl, u, yt), 0.85, cSteelGS);
        beam(S, pt(Ls, u, yb), pt(Ls - pl, u, yt), 0.85, cSteelGS);
        for (let i = 1; i < P - 1; i++) {
          const ta = i * pl, tb = ta + pl;
          if (i % 2) beam(S, pt(ta, u, yt), pt(tb, u, yb), 0.5, cSteelGS); else beam(S, pt(ta, u, yb), pt(tb, u, yt), 0.5, cSteelGS);
          beam(S, pt(ta, u, yb), pt(ta, u, yt), 0.32, cSteelGS);
        }
        beam(S, pt(Ls - pl, u, yb), pt(Ls - pl, u, yt), 0.32, cSteelGS);
      }
      for (let i = 1; i < P; i++) {
        const t = i * pl;
        beam(S, pt(t, -zo, yb - 0.3), pt(t, zo, yb - 0.3), 0.7, cSteelGS, 0.4);
        beam(S, pt(t, -zo, yt), pt(t, zo, yt), 0.45, cSteelGS);
        if (i < P - 1) beam(S, pt(t, -zo, yt), pt(t + pl, zo, yt), 0.22, cSteelGS);
      }
      for (const t of [pl, Ls - pl]) { beam(S, pt(t, -zo, yt - 0.9), pt(t, zo, yt - 0.9), 0.35, cSteelGS, 1.5); for (const sg of [-1, 1]) beam(S, pt(t, sg * zo, yt - 1.6), pt(t, sg * (zo - 1.8), yt - 0.2), 0.3, cSteelGS); }
    }
    // the old hollow concrete river piers with cutwaters
    for (let k = 0; k <= NS; k++) {
      const q = pointAt(d, d.truss[0] + k * SSP), g = tAt(q.x, q.z), top = GS_H - 2.6, C = T.get(q.x, q.z, 'conc');
      if(!network.support(q.x,q.z,zo+2.2,g-.5,top+1.4,d))continue;
      obox(C, q.x, q.z, q.tx, q.tz, 2.1, zo + 0.6, g - 0.5, top, cPier);
      column(q.x, q.z, 2.1, zo + 1.8, q.tx, q.tz, g - .5, top);
      for (const sg of [-1, 1]) prism(C, q.x - q.tz * sg * (zo + 0.6), q.z + q.tx * sg * (zo + 0.6), 2.1, g - 0.5, top, cPier, 10);
      obox(C, q.x, q.z, q.tx, q.tz, 2.7, zo + 2.2, top, top + 1.4, cDark);
      if (water(q.x, q.z)) obox(C, q.x, q.z, q.tx, q.tz, 3.1, zo + 3.0, WATER_Y - 1.5, WATER_Y + 0.8, cFoot);
    }
  }
  // ---------------------------------------------------------------- everything else
  for (const d of decks) if (d !== jp && !gsList.includes(d)) sweep(d);

  // ---------------------------------------------------------------- rail bridges that are not part of J.P. Setu (visual)
  const metroMeshes = [];
  {
    const jpRailIds = new Set(rail.tracks.flatMap(track => track.ids));
    for (const b of osm.bridges) {
      if (b.k !== 'rail' || jpRailIds.has(b.id) || METRO_WAYS.has(b.id)) continue;
      const p = resample(poly(b.p), 6);
      const crosses = p.some(([x, z]) => overGP(x, z, 0));
      for (let i = 0; i + 1 < p.length; i++) {
        const [ax, az] = p[i], [bx, bz] = p[i + 1], Lg = Math.hypot(bx - ax, bz - az); if (Lg < 1 || !inMap(ax, az)) continue;
        const ga = tAt(ax, az), y = crosses ? CROSS : Math.max(ga + (b.layer >= 3 ? 11 : 6), GROUND + 5);
        const lx = -(bz - az) / Lg * 3.4, lz = (bx - ax) / Lg * 3.4, C = T.get(ax, az, 'conc');
        C.quad([ax + lx, y, az + lz], [ax - lx, y, az - lz], [bx - lx, y, bz - lz], [bx + lx, y, bz + lz], UP, null, cSlab);
        for (const s of [1, -1]) C.quad([ax + lx * s, y + 1.0, az + lz * s], [bx + lx * s, y + 1.0, bz + lz * s], [bx + lx * s, y - 1.8, bz + lz * s], [ax + lx * s, y - 1.8, az + lz * s], [lx * s, 0, lz * s], null, cGird);
        C.quad([ax + lx, y - 1.8, az + lz], [ax - lx, y - 1.8, az - lz], [bx - lx, y - 1.8, bz - lz], [bx + lx, y - 1.8, bz + lz], DOWN, null, cDark);
        if(i%5===0&&network.support(ax,az,2.4,ga-.4,y-1.8)) {
          obox(C, ax, az, (bx - ax) / Lg, (bz - az) / Lg, 0.8, 2.2, ga - 0.4, y - 1.8, cPier);
          column(ax, az, .8, 2.2, bx - ax, bz - az, ga - .4, y - 1.8);
        }
      }
    }
    const metro = metroViaduct({ T, obox, tAt, network, column, inMap, onNight, meshes: metroMeshes, colors: { slab: cSlab, girder: cGird, pier: cPier, dark: cDark } });
    console.info('[metro]', JSON.stringify(metro));
  }

  // ---------------------------------------------------------------- signs with the real names
  {
    const lq = {};
    const gpPoint = (c, s, u) => { const i = clamp(Math.round(s / (c.len / (c.n - 1))), 0, c.n - 1); return { x: c.x[i] + c.nx[i] * u, z: c.z[i] + c.nz[i] * u, tx: c.tx[i], tz: c.tz[i], i }; };
    // On top of the parapet, or in the kerb where the promenade begins: the legs close together, or they would hang
    // over the lane on one side and in the air on the other.
    const post = (lines, c, s, bg, w, h) => {
      const q = gpPoint(c, s, PARAPET + .02);
      signs.push({ lines, x: q.x, y: promenadeAt(c, q.i) ? PY : 1, z: q.z, yaw: Math.atan2(-q.tx, -q.tz), w, h, bg, post: true, legs: .09 });
    };
    // [rx-road] junction direction signs on a cantilever gantry over the slow lanes, post beyond the parapet
    const gantry = (lines, c, s, bg = BLUE) => {
      const i = clamp(Math.round(s / (c.len / (c.n - 1))), 0, c.n - 1), ub = 2.9, onDeck = c.b[i] === 1, up = onDeck ? PARAPET - 0.05 : PARAPET + 0.9;
      const yaw = Math.atan2(-c.tx[i], -c.tz[i]);
      signs.push({ lines, x: c.x[i] + c.nx[i] * ub, y: 0, z: c.z[i] + c.nz[i] * ub, yaw, w: 5.6, h: 2.5, bg, kind: 'cantilever', onDeck, reach: (up - ub) * (c.nx[i] * Math.cos(yaw) - c.nz[i] * Math.sin(yaw)) });
    };
    const sAt = (c, x, z) => { const r = index.query(x, z, 80, cws.indexOf(c), lq); return r ? c.s[r.i] : null; };
    const wb = cws[1];
    if (jp) {
      // The way up leaves the westbound carriageway on the right at (3558.9, -4728.2): one board before the bridge, one 150 m before the turn.
      const s = sAt(wb, 3558.9, -4728.2), ring = sAt(wb, 3497, -4329);
      if (s !== null) { gantry(['जेपी सेतु · सोनपुर ↗', 'J.P. SETU · SONPUR ↗'], wb, s - 430); gantry(['जेपी सेतु · सोनपुर →', 'J.P. SETU · SONPUR →'], wb, s - 150); }
      // SEEN: "J.P. Ganga Path" about (3441, -4246), "A.I.I.M.S" straight on before the golambar
      const start = sAt(eb, 3441, -4246);
      if (start !== null) gantry(['जे॰ पी॰ गंगा पथ', 'J.P. Ganga Path'], eb, start);
      // SEEN on a ride of Sep 2026: the same board comes again every minute or two, on both carriageways. It keeps clear of the
      // other boards and its post off the mouths of ramps.
      const clear = (c, at) => !signs.some((o) => o.kind === 'cantilever' && Math.hypot(o.x - c.x[at], o.z - c.z[at]) < 260) &&
        [-18, -9, 0, 9, 18].every((k) => { const q = gpPoint(c, c.s[at] + k, PARAPET + 1.2); return !linkIndex.query(q.x, q.z, undefined, {}); });
      for (const c of [eb, wb]) for (let at = 900; at < c.len - 700; at += 1500) {
        const spot = [0, 90, -90, 180, -180].map((k) => clamp(Math.round((at + k) / (c.len / (c.n - 1))), 0, c.n - 1)).find((i) => clear(c, i));
        if (spot !== undefined) gantry(['जे॰ पी॰ गंगा पथ', 'J.P. Ganga Path'], c, c.s[spot]);
      }
      if (ring !== null) post(['एम्स ↑', 'AIIMS ↑'], wb, ring - 130, BLUE, 2.6, 1.5);
      // Coming down from the bridge, before the split (wording SEEN; the arrows follow the roads of the map).
      for (const [z, hi, en] of [[-5330, 'दीघा · गांधी मैदान ↗', 'DIGHA · GANDHI MAIDAN ↗'], [-5385, 'एम्स ↖', 'AIIMS ↖']]) {
        const q = linkIndex.query(3462, z, undefined, {}); if (!q) continue;
        const [ax, az] = q.l.p[q.i], [bx, bz] = q.l.p[q.i + 1], l = Math.hypot(bx - ax, bz - az), k = bz < az ? 1 : -1, tx = (bx - ax) / l * k, tz = (bz - az) / l * k, u = -q.hw * 1.03;
        signs.push({ lines: [hi, en], x: q.px - tz * u, y: q.y + .86, z: q.pz + tx * u, yaw: Math.atan2(-tx, -tz), w: 3.4, h: 1.5, bg: BLUE, post: true });
      }
      const q = pointAt(jp, 24); signs.push({ lines: ['जेपी सेतु', 'J.P. SETU · DIGHA – SONPUR'], x: q.x + q.tz * (jp.hwV + 1.3), y: q.y, z: q.z - q.tx * (jp.hwV + 1.3), yaw: Math.atan2(-q.tx, -q.tz), w: 3.6, h: 1.5, bg: BLUE, post: true });
    }
    if (jp) {
      // The map stops here, short of the Sonpur approach: the road is closed off instead of running out into bare sand.
      const q = pointAt(jp, jp.s[jp.s.length - 1]), x = q.x + q.tx * 2.5, z = q.z + q.tz * 2.5, w = jp.hwV, yaw = Math.atan2(-q.tx, -q.tz);
      const edge = (u) => { const a = x - q.tz * u, b = z + q.tx * u; return [a, tAt(a, b) - .02, b]; };
      barrierSpan(barrierPlacements, edge(-w), edge(w), BAR);
      columns.push({ x, z, hw: w, hl: BAR / 2, yaw, bottom: tAt(x, z) - .2, top: tAt(x, z) + .85 });
      signs.push({ lines: ['आगे रास्ता बंद है', 'ROAD CLOSED AHEAD'], x: x + q.tx * 1.1, y: tAt(x, z), z: z + q.tz * 1.1, yaw, w: 3.6, h: 1.5, bg: '#a3271d', post: true });
    }
    for (const d of gsList) if (d.truss) { const q = pointAt(d, d.truss[0] + 10.6); signs.push({ lines: ['महात्मा गांधी सेतु', 'MAHATMA GANDHI SETU'], x: q.x, y: q.y + 4.6, z: q.z, yaw: Math.atan2(-q.tx, -q.tz), w: 4.2, h: 1.6, bg: BLUE }); }
    const patli = (osm.road.links || []).find((l) => l.id === 748845458);
    if (patli) { const s = sAt(wb, patli.p[0], patli.p[1]); if (s !== null) gantry(['पाटलि पथ · एम्स ←', 'PATLI PATH · AIIMS ←'], wb, s - 300, '#0b4f9c'); }
    // distance boards along both carriageways
    const named = [['Digha', 'दीघा'], ['Gandhi Maidan', 'गांधी मैदान'], ['Patna Medical College and Hospital', 'पी.एम.सी.एच.', 'PMCH'], ['Gaighat', 'गायघाट']];
    const pts = named.map(([n, hi, short]) => {
      const p = [...osm.poi.ghats, ...osm.poi.places, ...osm.poi.pois].find((q) => q.n === n); if (!p) return null;
      const s = sAt(eb, p.x, p.z) ?? (index.query(p.x, p.z, 3000, 0, lq) ? eb.s[lq.i] : null);
      return s === null ? null : { s, hi, en: (short || n).toUpperCase() };
    }).filter(Boolean);
    for (let s = 1800; s < eb.len - 800; s += 3600) {
      const ahead = pts.filter((p) => p.s > s + 600).slice(0, 2);
      if (ahead.length) post([ahead.map((p) => p.hi + ' ' + Math.round((p.s - s) / 1000)).join(' · '), ahead.map((p) => p.en + ' ' + Math.round((p.s - s) / 1000) + ' km').join(' · ')], eb, s, BLUE, 3.6, 1.6);
      const back = pts.filter((p) => p.s < s - 600).slice(-2).reverse();
      const sw = wb.len - s;   // westbound carriageway runs the other way
      if (back.length) post([back.map((p) => p.hi + ' ' + Math.round((s - p.s) / 1000)).join(' · '), back.map((p) => p.en + ' ' + Math.round((s - p.s) / 1000) + ' km').join(' · ')], wb, sw, BLUE, 3.6, 1.6);
    }
  }

  // ---------------------------------------------------------------- meshes
  const apronAt = junctionAprons(meets, T, tAt);
  const apron = RX.asphaltLook({ mode: 'deck', wet, low: quality.low, base: { polygonOffsetFactor: -1, polygonOffsetUnits: -2 } });   // over the other asphalts
  const meshes = T.meshes({ deck: deckMat, apron, setuDeck, setu: setuMat, conc: concMat, steel: steelMat }, { shadow: { conc: true, steel: true, setu: true } });
  meshes.push(...cageMeshes, setuBoards.mesh(onNight), ...jerseyBarrierMeshes(whiteBarriers, 'whiteBlack'), ...jerseyBarrierMeshes(barrierPlacements, 'yellowBlack'), ...kurjiRails(kurjiSpans, landmarkMaterials().solid));
  // lamps: pole + single arm + head, instanced
  const lampPos = [...underDeckLamps];
  let streetlights;
  if(ceilingLights.length){
    const mat=new THREE.MeshStandardMaterial({color:0x969690,emissive:0xfff1d4});
    onNight(n=>{mat.emissiveIntensity=.25+n*7;});
    const panels=new THREE.InstancedMesh(new THREE.BoxGeometry(1.7,.1,.29),mat,ceilingLights.length);
    const m=new THREE.Matrix4();
    ceilingLights.forEach((f,i)=>panels.setMatrixAt(i,m.makeRotationY(Math.atan2(f.tx,f.tz)).setPosition(f.x,f.y-2.7,f.z)));
    meshes.push(panels);
  }
  if (lamps.length) {
    const pole = new THREE.CylinderGeometry(0.08, 0.13, 9, 6); pole.translate(0, 4.5, 0);
    const arm = new THREE.BoxGeometry(0.07, 0.07, 2.0); arm.translate(0, 8.95, 0.95);
    const head = new THREE.BoxGeometry(0.3, 0.12, 0.62); head.translate(0, 8.88, 1.9);
    const metal = new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.55, metalness: 0.6 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0x333333, emissive: 0xfff0dc, emissiveIntensity: 0 });
    onNight((n) => { headMat.emissiveIntensity = 0.2 + n * 15; });
    const mp = new THREE.InstancedMesh(mergeGeo([pole, arm]), metal, lamps.length), mh = new THREE.InstancedMesh(head, headMat, lamps.length), o = new THREE.Object3D();
    lamps.forEach((l, i) => { o.position.set(l.x, l.y, l.z); o.rotation.set(0, Math.atan2(l.nx, l.nz), 0); o.scale.y = l.tall; o.updateMatrix(); mp.setMatrixAt(i, o.matrix); mh.setMatrixAt(i, o.matrix); lampPos.push([l.x + l.nx * 1.9, l.y + 8.8 * l.tall, l.z + l.nz * 1.9, 1, l.deckY]); });
    mp.castShadow = true;
    streetlights = [mp, mh];
    mp.name = 'Flyover streetlight poles';
    mh.name = 'Flyover streetlight heads';
    meshes.push(mp, mh);
  }
  // [rx-road] NHAI-style boards: shared atlases, galvanised posts / gantries (src/realmap/highway-signs.js)
  if (signs.length) meshes.push(...buildHighwaySigns(signs, { onNight }));

  if (trainGroup) meshes.push(trainGroup);
  meshes.push(...metroMeshes);
  for (const d of decks) { let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of d.p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } d.box = [x0, z0, x1, z1]; }
  const R = {
    decks, links, linkIndex, network, apronAt, jp, gsList, meshes, lampPos, streetlights, rail, deckMat, footSupports, portalSupports, columns,
    update: (t, dt) => { for (const f of ticks) f(t, dt); },
    routes() {
      const out=[];
      for(const d of decks.filter(d=>d.tag)){
        const left=d.oneway?0:1.85;
        out.push(new OpenLane(polyPoints(d,0,d.len,left),d.tag));
        if(!d.oneway)out.push(new OpenLane(polyPoints(d,d.len,0,left),d.tag+' reverse'));
      }
      return out;
    },

  };
  return R;
}

function mergeGeo(list) {
  const pos = [], nor = [], idx = []; let base = 0;
  for (const s of list) {
    const ni = s.index ? s.index.array : [...Array(s.attributes.position.count).keys()];
    pos.push(...s.attributes.position.array); nor.push(...s.attributes.normal.array);
    for (const k of ni) idx.push(k + base);
    base += s.attributes.position.count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  return g;
}

// ---------------------------------------------------------------- the train
function buildTrain(tracks, onNight) {
  const group = new THREE.Group();
  group.name = 'J.P. Setu passenger train';
  const mkTex = (draw, w = 1024, h = 128) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  const coachSide = (lit) => (g, w, h) => {
    g.fillStyle = lit ? '#000' : '#8a1f1f'; g.fillRect(0, 0, w, h);
    if (!lit) { g.fillStyle = '#b9b9b2'; g.fillRect(0, 34, w, 4); g.fillRect(0, 74, w, 4); g.fillStyle = '#5e1414'; g.fillRect(0, h - 10, w, 10); }
    for (let x = 70; x < w - 70; x += 52) { g.fillStyle = lit ? '#ffd796' : '#1a2026'; g.fillRect(x, 42, 36, 27); }
    if (!lit) { g.fillStyle = '#4a1010'; for (const x of [14, w - 50]) g.fillRect(x, 26, 36, 92); }
  };
  const locoSide = (g, w, h) => {
    g.fillStyle = '#ece4cf'; g.fillRect(0, 0, w, h); g.fillStyle = '#b3261e'; g.fillRect(0, 70, w, 58);
    g.fillStyle = '#1f3f8a'; g.fillRect(0, 62, w, 8); g.fillStyle = '#1a2026'; g.fillRect(24, 22, 70, 34); g.fillRect(w - 94, 22, 70, 34);
    g.fillStyle = '#7a7a76'; for (let x = 180; x < w - 180; x += 40) g.fillRect(x, 18, 24, 36);
  };
  const flatUV = (geo, u, v) => { const uv = geo.attributes.uv; for (let i = 8; i < 24; i++) uv.setXY(i, u, v); return geo; };
  const body = (L) => { const g = new THREE.BoxGeometry(3.1, 3.3, L); g.translate(0, 2.75, 0); return flatUV(g, 0.5, 0.97); };
  const cMat = new THREE.MeshStandardMaterial({ map: mkTex(coachSide(false)), emissiveMap: mkTex(coachSide(true)), emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.5, metalness: 0.2 });
  const lMat = new THREE.MeshStandardMaterial({ map: mkTex(locoSide), roughness: 0.5, metalness: 0.2 });
  onNight((n) => { cMat.emissiveIntensity = n * 1.2; });
  const NC = 18, CL = 22.3, GAP = 1.0, LL = 20.5;
  const roof = (L, col) => { const g = new THREE.CylinderGeometry(1.75, 1.75, L, 12, 1, false, Math.PI - 0.9, 1.8); g.rotateX(Math.PI / 2); g.scale(1.13, 0.55, 1); g.translate(0, 3.8, 0); return g; };
  const fMat = new THREE.MeshStandardMaterial({ color: 0x7c8186, roughness: 0.6, metalness: 0.3 });
  const under = new THREE.MeshStandardMaterial({ color: 0x252729, roughness: 0.8 });
  const bogie = (L) => { const g = new THREE.BoxGeometry(2.4, 0.9, L - 2); g.translate(0, 0.85, 0); return g; };
  const coachB = new THREE.InstancedMesh(body(CL), cMat, NC), coachR = new THREE.InstancedMesh(roof(CL), fMat, NC), coachU = new THREE.InstancedMesh(bogie(CL), under, NC);
  const locoB = new THREE.InstancedMesh(body(LL), lMat, 1), locoR = new THREE.InstancedMesh(roof(LL), fMat, 1), locoU = new THREE.InstancedMesh(bogie(LL), under, 1);
  const all = [coachB, coachR, coachU, locoB, locoR, locoU];
  for (const m of all) { m.castShadow = true; group.add(m); }
  const state = { route: 0, forward: true, head: tracks[0].trussStart + 260, wait: 0 };
  const transform = new THREE.Object3D(), pose = {};
  const wholeTrain = LL + NC * (CL + GAP);
  // Enclose all active coach centres in one box, padded by the diagonal
  // of the longest carriage about its pivot, even on curves and slopes.
  const centres = new THREE.Box3(), trainBounds = new THREE.Sphere();
  for (const mesh of all) mesh.boundingSphere = trainBounds;
  const put = (meshes, index, offset, length) => {
    const track = tracks[state.route], center = state.head - offset;
    if (center - length / 2 < 0 || center + length / 2 > track.length) return false;
    const forward = state.forward;
    trainPose(track, forward ? center : track.length - center, pose);
    transform.position.set(pose.x, pose.y + 0.08, pose.z);
    transform.rotation.set(forward ? pose.pitch : -pose.pitch, pose.yaw + (forward ? 0 : Math.PI), 0, 'YXZ');
    transform.updateMatrix();
    centres.expandByPoint(transform.position);
    for (const mesh of meshes) mesh.setMatrixAt(index, transform.matrix);
    return true;
  };
  const cab = [locoB, locoR, locoU], coaches = [coachB, coachR, coachU];
  const tick = (t, dt) => {
    if (state.wait > 0) { state.wait -= dt; return; }
    state.head += 22 * dt;
    if (state.head > tracks[state.route].length + wholeTrain) {
      state.route = (state.route + 1) % tracks.length;
      state.forward = !state.forward;
      state.head = 0;
      state.wait = 20 + Math.random() * 25;
    }
    centres.makeEmpty();
    const locoCount = Number(put(cab, 0, LL / 2, LL));
    let coachCount = 0;
    for (let i = 0; i < NC; i++) {
      const offset = LL + GAP + CL / 2 + i * (CL + GAP);
      if (put(coaches, coachCount, offset, CL)) coachCount++;
    }
    for (const mesh of cab) mesh.count = locoCount;
    for (const mesh of coaches) mesh.count = coachCount;
    centres.getBoundingSphere(trainBounds);
    trainBounds.radius += Math.hypot(CL / 2, 5, 2);
    for (const mesh of all) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
  };
  tick(0, 0);
  return { group, tick };
}
