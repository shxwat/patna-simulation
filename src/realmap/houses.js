import { frameBudget } from '../core/frame-budget.js';
import { nearGate } from './maidan-gates.js';
import { frontageIndex } from './localities.js';
// Real OSM / Microsoft footprints dressed as Patna houses (the same facade atlas, paints and roof clutter
// as the compact world's mohalla, src/world/city-houses.js), streamed by distance:
//  - far LOD (all footprints, built once in city.js): one quad per wall with a repeating facade, inset a
//    little so the near version covers it without any swap;
//  - near detail (tiles of TILE m around the camera, built on demand and disposed again): every real wall
//    split into whole bays fitted to its length, one atlas cell per bay and storey (windows with parallax
//    rooms behind the glass, shops on street fronts, blank party walls where houses touch), chhajjas, sills,
//    slab bands, corner piers, balconies, parapets, stair rooms, water tanks, rebar, clothes lines and a
//    soft contact shadow on the ground.
import * as THREE from 'three';
import { inBazaar } from './market.js';
import { rng } from '../core/geo.js';
import { streetWidth } from './network.js';
import { HouseKit, FH, PLINTH, houseMaterials, paintForZone } from '../world/city-houses.js';
import { CELL, cellUV } from '../world/city-atlas.js';
import { GROUND } from './data.js';
import { facadePatch } from '../render/house-pbr.js';
import { onSprayLot } from '../gameplay/spray-lots.js';
import { BOARD_SHELF, BOARD_TRADES, SIGN, signMaterial } from './sign-art.js';
import { glowTexture, lightPool } from '../core/tex.js';
import { boardFor, hoarding, posterRow, projectingSign, shopFront, shopLight, sign, wallPainting } from './shop-front.js';
import { pavingAt, streetClutter, roadside } from './street-clutter.js';
import { mast, plotScrub, yardLife } from './house-yard.js';
import { underJunctionSpan } from './junction-spans.js';
import { accentOf, cable, coil, drainPipe, flatBalcony, livedSurface, streetFronts, wallCables } from './facade-life.js';
import { treadTown } from '../render/ground-pbr.js';
import { drawInView, sortByCell } from '../render/index-range.js';
import { Grow } from '../stream/grow.js';

export const TILE = 160;

// signed area in (x, z); footprints from tools/osm/build.mjs are counter-clockwise (positive)
export function areaOf(pts) { let a = 0; for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
export function centroid(pts) { let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; } return [x / pts.length, z / pts.length]; }
export function pointIn(pts, x, z) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, zi] = pts[i], [xj, zj] = pts[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; }
  return c;
}
const hash2 = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return s - Math.floor(s); };

function patnaZone(cx, cz) {
  if (cx >= -480 && cx <= 380 && cz >= 650 && cz <= 3400) return 'ashok-bazaar';
  if (cx >= -1950 && cx <= -520 && cz >= -550 && cz <= 450) return 'commercial-core';
  if (cx >= -1450 && cx <= -120 && cz >= -2850 && cz <= -1250) return 'boring-patliputra';
  if (cx >= -1650 && cx <= -520 && cz >= -1250 && cz < -550) return 'bailey-secretariat';
  if (cx <= -1550 && cz >= 250 && cz <= 2700) return 'kankarbagh-rajendra';
  return null;
}

// Building spec, decided once per footprint (deterministic from its position) so the far LOD and the
// near detail agree: storeys, kind, paint, parapet. Heights snap to whole storeys.
export function specFor(b, landmark) {
  if (b.spec) return b.spec;
  const [cx, cz] = centroid(b.pts);
  const zone = patnaZone(cx, cz);
  const R = rng((Math.floor(cx * 10) * 73856093) ^ (Math.floor(cz * 10) * 19349663));
  const area = Math.abs(areaOf(b.pts));
  let floors = Math.max(1, Math.min(18, Math.round((b.h - 0.9) / FH)));
  // Microsoft heights are estimates: break up runs of equal heights a little (Patna: 2-5 storeys, mostly 3-4)
  if (b.hsrc ? b.hsrc === 'estimated' : (!b.osm || !b.tagged)) { const r = R(); if (area < 40) floors = Math.min(floors, 2); else if (r < 0.18) floors = Math.max(1, floors - 1); else if (r > 0.86 && floors < 6) floors++; }
  let kind = 'plaster';
  const kr = R();
  const brickCut = zone === 'ashok-bazaar' ? 0.24 : zone === 'bailey-secretariat' ? 0.08 : zone === 'commercial-core' ? 0.07 : 0.14;
  const cementCut = brickCut + (zone === 'commercial-core' ? 0.14 : zone === 'bailey-secretariat' ? 0.12 : 0.08);
  const aptMinFloors = zone === 'commercial-core' ? 5 : 6;
  if (b.type === 4 || b.type === 7 || (area < 22 && floors === 1)) kind = 'shed';
  else if (b.type === 5) kind = 'temple';
  else if (b.type === 6 || landmark) kind = 'inst';
  else if (b.type === 2 || (floors >= aptMinFloors && area > 170)) kind = 'apt';
  else if (kr < brickCut) kind = 'brick';
  else if (kr < cementCut) kind = 'cement';
  if (kind === 'shed') floors = 1;
  const unfinChance = zone === 'bailey-secretariat' || zone === 'commercial-core' ? 0.07 : zone === 'ashok-bazaar' ? 0.22 : 0.15;
  const SHED_PAINT = [0xc8c2b6, 0xbab4a8, 0xa8a39a, 0xd1cbc0];
  const s = {
    floors, kind, zone, paint: landmark?.paint ?? (kind === 'temple' ? (R() < 0.5 ? 0xf0e6d2 : 0xe9b26a) : kind === 'shed' ? SHED_PAINT[(R() * SHED_PAINT.length) | 0] : paintForZone(zone, R)),
    parapet: kind === 'shed' ? 0 : kind === 'apt' || kind === 'inst' ? 1.0 : R() < 0.85 ? 0.85 + R() * 0.25 : 0,
    unfinished: kind !== 'apt' && kind !== 'inst' && kind !== 'temple' && R() < (kind === 'brick' ? 0.58 : kind === 'cement' ? 0.30 : unfinChance),
    seed: (R() * 1e9) | 0, area,
  };
  if (s.unfinished) s.parapet = 0;
  s.top = PLINTH + floors * FH;
  b.h = s.top;
  b.spec = s;
  return s;
}

// ---------------------------------------------------------------- polygon house kit
class PolyKit extends HouseKit {
  constructor() { super({ ground: GROUND }); this.at(0, 0, 0); this.cx = 0; this.tiles = new Map(); }
  tile() {
    if (!this.T) this.T = { W: new KBuf(true), D: new KBuf(false, true), Y: new KBuf(false), G: new KBuf(true), S: new KBuf(true), L: new KBuf(true), E: new KBuf(true), O: new AOBuf(), solids: [], treads: [], pads: [], heaps: [], boards: [], yards: [] };
    return this.T;
  }
}
class KBuf { constructor(uv, sorted) { this.P = new Grow(); this.N = new Grow(); this.C = new Grow(); this.U = uv ? new Grow() : null; this.I = new Grow(Uint32Array); this.sorted = sorted; }
  get empty() { return this.I.length === 0; }
  // One attribute at a time: a dressed street tile is too much to convert in a single frame.
  prepare(until) {
    if (this.sorted && !this.cells) {
      this.sorting ||= sortByCell(this.P.view(), this.I.view());
      let step;
      do { step = this.sorting.next(); if (!step.done && performance.now() > until) return false; } while (!step.done);
      this.cells = step.value; this.sorting = null;
      if (performance.now() > until) return false;
    }
    const g = this.g ||= new THREE.BufferGeometry();
    for (const [name, list, size] of [['position', this.P, 3], ['normal', this.N, 3], ['color', this.C, 3], ['uv', this.U, 2]]) {
      if (!list || g.attributes[name]) continue;
      g.setAttribute(name, new THREE.BufferAttribute(list.copy(), size));
      if (performance.now() > until) return false;   // always one step further, however late the call
    }
    return true;
  }
  free() { for (const list of [this.P, this.N, this.C, this.U, this.I]) if (list?.a) list.free(); }
  geometry() {
    this.prepare(Infinity);
    const g = this.g;
    g.setIndex(new THREE.BufferAttribute(this.I.copy(this.P.length / 3 > 65535 ? Uint32Array : Uint16Array), 1));
    this.free();
    g.computeBoundingSphere();
    return g;
  }
}
// contact shadow strips on the ground (black, vertex alpha)
class AOBuf { constructor() { this.P = []; this.C = []; this.I = []; }
  get empty() { return this.I.length === 0; }
  quad(a, b, c, d, aIn, aOut) {
    const i = this.P.length / 3;
    this.P.push(...a, ...b, ...c, ...d);
    this.C.push(0, 0, 0, aIn, 0, 0, 0, aIn, 0, 0, 0, aOut, 0, 0, 0, aOut);
    this.I.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.C, 4));
    g.setIndex(this.I); g.computeBoundingSphere();
    return g;
  }
}

const LOOSE = { '0.11': 1.86, '-0.13': 2.11, '0.16': 2.4, '-0.19': 1.6, '0.07': 2.75 };   // how far under the power lines each cable hangs
const wireDark = new THREE.Color(0x20282c), WHITEWASH = new THREE.Color(0xa8a49a), WIRE_HALF = .24;
const col = new THREE.Color(), WHITE = new THREE.Color(1, 1, 1);
// The skirting of a painted house: red oxide, black, chocolate or the bare cement.
const SKIRT = [[1, 1, 1], [1, 1, 1], [.42, .21, .17], [.30, .30, .31], [.36, .27, .22], [.62, .72, .74]].map((c) => new THREE.Color(...c));
const RUST = new THREE.Color(0x6b4430), LOUVRE = new THREE.Color(0x4a4d4c);
const pick = (R, a) => a[(R() * a.length) | 0];

// ctx: { R, role(ax, az, bx, bz, nx, nz) -> { role: 'party'|'street'|'open', cls, near } , groundAt }
function polyHouse(K, b, ctx) {
  const s = specFor(b), R = rng(s.seed);
  const { W, D, G, O } = K.tile();
  let pts = b.pts;
  if (areaOf(pts) < 0) pts = pts.slice().reverse();
  const n = pts.length;
  const [cx, cz] = centroid(pts);
  const wall = new THREE.Color(s.paint), dark = wall.clone().multiplyScalar(0.8);
  const concrete = new THREE.Color(0x9a958b).multiplyScalar(0.85 + R() * 0.25);
  const kind = s.kind, gallery = kind === 'gallery', apt = kind === 'apt' || kind === 'inst' || gallery, brick = kind === 'brick', cement = kind === 'cement', shed = kind === 'shed';
  const tint = brick || cement ? WHITE : wall;
  const floors = s.floors, topY = s.top;
  const winA = pick(R, CELL.win), winB = R() < 0.6 ? winA : pick(R, CELL.win);
  const sideA = pick(R, CELL.side), sideB = pick(R, CELL.side), plain = CELL.side[(R() * 4) | 0];
  const aptCell = kind === 'inst' ? CELL.apt[R() < 0.5 ? 0 : 2] : CELL.apt[(R() * 4) | 0];
  const halfBrick = kind === 'plaster' && floors > 1 && R() < 0.18;
  const balcony = !shed && !brick && floors > 1 && R() < 0.45, cage = balcony && R() < 0.45;
  const fabricMarket = inBazaar(cx,cz);
  const shopHouse = b.type === 3 || b.shop || fabricMarket;
  // lowest ground under the footprint: the plinth reaches down to it
  let base = 0; for (const [x, z] of pts) base = Math.min(base, ctx.groundAt(x, z) - K.ground);
  base -= 0.35;
  const exposedEdges = [];
  const skirt = brick || cement || shed ? WHITE : SKIRT[Math.abs(s.seed >> 6) % SKIRT.length];
  // Flats away from the shopping streets stand on columns with the cars beneath.
  const stilts = kind === 'apt' && !shopHouse && s.zone !== 'commercial-core' && Math.abs(s.seed >> 9) % 4 < 3;
  for (let i = 0; i < n; i++) {
    const A_ = pts[i], B_ = pts[(i + 1) % n];
    const L = Math.hypot(B_[0] - A_[0], B_[1] - A_[1]); if (L < 0.25) continue;
    const ux = (B_[0] - A_[0]) / L, uz = (B_[1] - A_[1]) / L, nx = uz, nz = -ux;   // outward (CCW)
    const ex = ctx.role(A_[0], A_[1], B_[0], B_[1], nx, nz, L);
    const role = ex.role;
    const local = ctx.frontage(...(role === 'street' && L > 8 ? [(A_[0] + B_[0]) / 2, (A_[1] + B_[1]) / 2] : [cx, cz]));
    // viewer-left / right ends of the wall seen from outside
    const Lp = B_, Rp = A_, lane = ex.lane;   // lane: a neighbour close in front (gali): darker, fewer windows
    const nb = L < 1.7 ? 1 : Math.max(1, Math.round(L / 3.2));
    const door0 = (R() * nb) | 0;
    const comm = s.zone === 'commercial-core' || s.zone === 'ashok-bazaar' || s.zone === 'boring-patliputra';
    const shops = role === 'street' && (!apt || (kind === 'apt' && L > 6)) && (!brick || ex.cls <= 2) && !shed && (shopHouse || (local && hash2(cx, cz) < .95) || (ex.cls <= 2 ? R() < (comm ? 0.93 : 0.86) : ex.cls <= 3 ? R() < (comm ? 0.56 : 0.38) : R() < 0.10));
    // The wall of a long outline is a row of houses: plot by plot, each with its own face (facade-life.js).
    const along = (k, out = 0) => [Lp[0] + (Rp[0] - Lp[0]) * k / nb + nx * out, Lp[1] + (Rp[1] - Lp[1]) * k / nb + nz * out];
    const whole = shed || gallery || kind === 'inst' || kind === 'temple' || role === 'party' || L / nb < 2.4;
    const fronts = streetFronts({ wall, dark, brick, cement, winA, winB, door: door0, shops, cage, balc: balcony && kind !== 'apt' && role === 'street' && nb >= 2, ph: s.parapet },
      { s, nb, apt, street: role === 'street', cls: ex.cls, floors, x: (A_[0] + B_[0]) / 2, z: (A_[1] + B_[1]) / 2,
        whole, single: whole || nb < (apt ? 8 : 4),
        jut: (k0, k1, out) => !lane && !ctx.low && [k0, (k0 + k1) / 2, k1].every((k) => { const [x, z] = along(k, out); return ctx.streetCls(x, z, .25) < 0 && !ctx.party(x, z) && !ctx.pole(x, z, 1.5); }) });
    const frontAt = []; for (const fr of fronts) for (let k = fr.k0; k < fr.k1; k++) frontAt[k] = fr;
    // A flat's balcony hangs in the same bays of every storey.
    const flats = kind === 'apt' && floors > 1 && !lane && (role === 'street' || (role === 'open' && hash2(cx + i, cz) < .5)) && L / nb > 2.5 && ![0, .5, 1].some((t) => { const [x, z] = along(t * nb, 1.05); return ctx.party(x, z) || ctx.streetCls(x, z, .15) >= 0; });
    const accent = accentOf(s.seed + i), pattern = 2 + (Math.abs(s.seed) >> 3) % 2, first = (Math.abs(s.seed) >> 5) % pattern;
    if (role !== 'party') exposedEdges.push({ A: A_, B: B_, L, ux, uz, nx, nz, role });
    // plinth band down to the ground
    K.face(W, Lp, Rp, base, PLINTH, CELL.cement, skirt, 0, (PLINTH - base) / 3.2);
    let lastShop = null;
    const front = [];
    for (let f = 0; f < floors; f++) {
      const y0 = PLINTH + f * FH, y1 = PLINTH + (f + 1) * FH;
      for (let k = 0; k < nb; k++) {
        const fr = frontAt[k], { wall, dark, cement, winA, winB, door, shops, balc } = fr, isBrick = fr.brick || (halfBrick && fr.id === 0 && f === floors - 1);
        const out = f ? fr.out : 0, bl = along(k, out), br = along(k + 1, out);
        let cell, win = false, mirrored = false, c = isBrick || cement ? WHITE : wall;
        if (gallery) cell = CELL.aptBlank;   // a museum's closed panelled walls (Bihar Museum's corten)
        else if (nb === 1 && L < 1.7) cell = isBrick ? CELL.brickPlain : apt ? CELL.aptBlank : plain;
        else if (shed) {
          if (role === 'street') cell = k === door ? (R() < 0.65 ? CELL.door : pick(R, CELL.shopOpen)) : R() < 0.58 ? pick(R, CELL.shopShut) : R() < 0.8 ? CELL.groundWin : CELL.cementWin;
          else if (role === 'party') cell = R() < 0.65 ? CELL.cement : CELL.brickPlain;
          else cell = R() < 0.45 ? CELL.cementWin : (R() < 0.65 ? CELL.cement : (R() < 0.5 ? CELL.tin : CELL.brickPlain));
          c = cell === CELL.cement || cell === CELL.brickPlain || cell === CELL.tin ? WHITE : wall;
        } else if (role === 'party') cell = isBrick ? CELL.brickPlain : cement ? CELL.cement : apt ? CELL.aptBlank : (R() < 0.6 ? sideA : sideB);
        else if (role === 'street') {
          if (apt) { cell = f === 0 ? (shops && k !== door ? (hash2(cx + k, cz - i) < .68 ? pick(R, CELL.shopOpen) : pick(R, CELL.shopShut)) : shops || R() < 0.3 ? CELL.aptShop : CELL.aptStair) : (k === door && kind === 'apt' ? CELL.aptStair : aptCell); win = f > 0 && cell === aptCell; }
          else if (isBrick) { const shop = shops && f === 0 && k !== door; cell = f === 0 ? (k === door ? CELL.brickDoor : shop ? pick(R, hash2(cx + k, cz - i) < .6 ? CELL.shopOpen : CELL.shopShut) : CELL.brickGrill) : (R(), CELL.brickGrill); win = !shop; }
          else if (cement) { cell = f === 0 && k === door ? CELL.door : CELL.cementWin; win = true; }
          else if (f === 0) {
            if (shops && k !== door) cell = R() < 0.55 ? pick(R, CELL.shopOpen) : pick(R, CELL.shopShut);
            else if (k === door) cell = R() < 0.7 ? CELL.door : CELL.stairOpen;
            else { cell = R() < 0.7 ? CELL.groundWin : CELL.posters; win = cell === CELL.groundWin; }
          } else if (balc) { cell = k === door ? CELL.balconyDoor : (k % 2 ? winA : winB); win = cell !== CELL.balconyDoor; }
          else { cell = k % 2 ? winA : winB; win = true; }
        } else {   // open side / back
          const r = R();
          if (apt) { cell = r < 0.75 ? aptCell : CELL.aptSide; win = cell === aptCell; }
          else if (isBrick) { cell = r < 0.5 ? CELL.brickGrill : CELL.brick; }
          else if (cement) cell = r < 0.5 ? CELL.cementWin : CELL.cement;
          else if (f === 0 && lane) cell = r < 0.2 ? CELL.door : r < 0.5 ? CELL.posters : sideA;
          else { cell = r < (lane ? 0.25 : 0.4) ? pick(R, CELL.sideWin) : r < 0.55 ? CELL.bathroom : r < (lane ? 0.62 : 0.8) ? winA : sideA; win = cell === winA; }
        }
        if (fabricMarket && role === 'street' && f === 0 && k !== door &&
            !gallery && !isBrick && L/nb > 2 && hash2(cx+k,cz+i) < .8) {
          cell = CELL.textiles[(s.seed + i + k) & 3];
          win = false;
        }
        if (!fabricMarket && local && role==='street' && f===0 && !isBrick && !gallery &&
            k!==door && L/nb>2 && (Math.abs(s.seed|0)+i+k)%5===0) {
          cell = CELL.local[local];
          win = false;
        }
        if (stilts && !shops && f === 0 && k !== door && L / nb > 2) { const kept = hash2(cx + k * 2.3, cz + i); cell = kept < .2 ? CELL.aptBlank : CELL.frameOpen; mirrored = kept > .6; if (kept >= .2) c = WHITE; win = false; }   // here and there a bay is walled in for the guard
        // No two shops of the same name side by side (the choice moves on without another draw from R).
        if (f===0 && cell===lastShop) {
          const range = [CELL.shopOpen, CELL.shopShut, CELL.textiles].find((list) => list.includes(cell));
          if (range) cell = range[(range.indexOf(cell) + 1 + (k & 1)) % range.length];
        }
        if (f===0) lastShop = cell;
        // Keep notices at pedestrian height. Avoid identical runs of posters
        // across the same wall without changing the building's random sequence.
        if (cell===CELL.side[5] || cell===CELL.posters) {
          const variant=hash2(cx+i*3.7,cz+1.8);
          if (f>0 || k!==Math.floor(variant*nb)) cell=CELL.side[(Math.abs(s.seed|0)+i+k)%5];
          else if (variant<.38) cell=CELL.side[5];
        }
        // Not every block has a pierced stair shaft: on half of them the toilets lie there, small ventilators and the pipe.
        if (apt && kind === 'apt' && f > 0 && cell === CELL.aptStair && (s.seed >> 4) & 1) cell = CELL.bathroom;
        const flat = flats && f > 0 && k !== door && k % pattern === first;
        if (flat) { cell = CELL.balconyDoor; win = false; }
        // the stair shaft and the odd column of flats in the block's second colour
        if (apt && kind === 'apt' && f > 0 && !flat && (cell === CELL.aptStair || cell === CELL.bathroom || (flats && k % 5 === 4))) c = accent;
        if (f === 0 && role !== 'party') {
          const x = (bl[0] + br[0]) / 2, z = (bl[1] + br[1]) / 2; let board = -1;   // -1: a shutter with no board yet
          if (SHOP_CELLS.has(cell) && L / nb > 2 && (ex.cls <= 1 || hash2(x + 1.3, z) <= .9)) [cell, board] = stockShop(K.tile().boards, cell, boardFor(s.seed, k, x, z, local, fabricMarket), x, z);
          front.push([k, cell, bl, br, fr.out, board]);
        }
        K.face(W, bl, br, y0, y1, cell, c, 0, 1);
        if (mirrored) { const n = W.U.length - 8, [ua, , ub] = cellUV(cell); for (let q = 0; q < 8; q += 2) W.U.a[n + q] = ua + ub - W.U.a[n + q]; }
        if (flat) flatBalcony(K, K.tile(), { x: (bl[0] + br[0]) / 2, z: (bl[1] + br[1]) / 2, ux, uz, nx, nz, half: L / nb * .47, y: y0, wall, accent: (Math.abs(s.seed) & 3) ? accent : wall, low: ctx.low });
        if (f === 0 && fr.out) for (let q = 6; q < 12; q++) W.C.a[W.C.length - 12 + q] *= .62;   // under the floor built out above
        // contact AO: darken the plaster tint toward the foot of the ground floor (lanes darker)
        if (f === 0) { const k0 = W.C.length - 12, a = lane || role === 'party' ? 0.62 : 0.78; for (let q = 0; q < 6; q++) W.C.a[k0 + q] *= a; }
        // Door reveal, recessed threshold and service hardware. Reuse the
        // tile detail batch and keep every step outside the carriageway.
        if (!ctx.low && f===0 && role==='street' && (cell===CELL.door || cell===CELL.stairOpen || cell===CELL.brickDoor) && L/nb>2.2) {
          const x=(bl[0]+br[0])/2, z=(bl[1]+br[1])/2, bay=L/nb;
          const box=(u,v,h,half,depth,rise,paint)=>K.obox(D,x+ux*u+nx*v,h,z+uz*u+nz*v,ux,uz,half,rise,depth,paint,true);
          const edge=bay*.23;
          const frame=(isBrick ? concrete : wall).clone().multiplyScalar(.78);
          for (const side of [-1,1]) box(side*edge,.047,1.63,.055,.062,1.12,frame);
          box(0,.086,2.8,edge+.11,.12,.065,frame);
          if (!lane && ctx.streetCls(x+nx*.63,z+nz*.63,edge+.15)<0) {
            for (let j=0;j<3;j++) {
              const depth=.30-j*.09;
              box(0,depth-.01,.114+j*.168,edge+.14-j*.035,depth,.084,concrete);
            }
            K.tile().treads.push([x,z,ux,uz,nx,nz,edge+.14,K.ground+.03]);
          }
          if (hash2(x,z)>.42) {
            const u=edge+.29, metal=col.setHex(0x545957).clone();
            box(u,.075,1.61,.15,.09,.22,metal);
            box(u,.17,1.65,.098,.018,.065,wireDark);
            box(u,.047,2.58,.017,.019,.76,metal);
          }
        }
        if (!win) continue;
        const mx = (bl[0] + br[0]) / 2, mz = (bl[1] + br[1]) / 2, bw = L / nb;
        const sun = isBrick || cement ? concrete : dark;
        const lint = y0 + 2.32;
        if (!(apt && R() < 0.4)) K.obox(D, mx + nx * 0.3, lint, mz + nz * 0.3, ux, uz, Math.min(bw * 0.38, 1.0), 0.05, 0.3, sun, true);
        if (f > 0 && R() < 0.09) {   // desert cooler hung in the window
          const cc = col.setHex([0x9c9a8e, 0x7d8a8c, 0x8b6d4e, 0xb9b3a2][(R() * 4) | 0]).clone();
          K.obox(D, mx + nx * 0.36, y0 + 1.45, mz + nz * 0.36, ux, uz, 0.42, 0.45, 0.34, cc, true);
          if (!ctx.low) {   // wet pads behind louvres on the front, and the angle-iron stand it rests on
            const face = nx * .705, side = nz * .705, slat = cc.clone().multiplyScalar(.55);
            for (let q = 0; q < 4; q++) K.obox(K.tile().Y, mx + face, y0 + 1.17 + q * .19, mz + side, ux, uz, .34, .06, .008, slat);
            for (const u of [-.36, .36]) K.obox(K.tile().Y, mx + ux * u + nx * .36, y0 + .96, mz + uz * u + nz * .36, nx, nz, .36, .02, .02, LOUVRE, true);
          }
        } else if (f > 0 && R() < (s.zone ? .15 : .08)) {   // split AC outdoor unit
          K.obox(D, mx + ux * bw * 0.32 + nx * 0.22, y0 + 0.55, mz + uz * bw * 0.32 + nz * 0.22, ux, uz, 0.4, 0.28, 0.16, col.setHex(0xd9d6cc).clone(), true);
          if (!ctx.low) {   // the fan behind its guard
            const x = mx + ux * (bw * .32 - .1) + nx * .384, z = mz + uz * (bw * .32 - .1) + nz * .384, r = .215, v = [0, 1, 2, 3, 4, 5].map((i) => [x - ux * Math.cos(i * 1.0472) * r, y0 + .55 + Math.sin(i * 1.0472) * r, z - uz * Math.cos(i * 1.0472) * r]);
            for (const w of [[0, 1, 2, 3], [0, 3, 4, 5]]) K.quad(K.tile().Y, w.map((i) => v[i]), [nx, 0, nz], null, LOUVRE);
          }
        }
      }
      for (const fr of fronts) {
        const { wall, dark, out, balc, cage } = fr, bare = fr.brick ? concrete : dark, a = along(fr.k0, f ? out : 0), b = along(fr.k1, f ? out : 0), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, w = L * (fr.k1 - fr.k0) / nb;
        if (f > 0 && role !== 'party' && !shed) {   // floor slab band
          K.obox(D, mx + nx * 0.04, PLINTH + f * FH - 0.04, mz + nz * 0.04, ux, uz, w / 2 + 0.04, 0.08, 0.06, bare, true);
        }
        if (f === 0 && out) {   // the upper floors built out over the pavement: the slab under them and their two sides
          K.obox(D, mx + nx * out / 2, PLINTH + FH - .1, mz + nz * out / 2, ux, uz, w / 2, .11, out / 2, fr.brick ? concrete : WHITEWASH, true);
          const side = fr.brick ? CELL.brickPlain : fr.cement ? CELL.cement : plain, tone = fr.brick || fr.cement ? WHITE : wall;
          const al = along(fr.k0), ar = along(fr.k1), bl = along(fr.k0, out), br = along(fr.k1, out);
          for (let g = 1; g < floors; g++) { const y = PLINTH + g * FH; K.face(W, al, bl, y, y + FH, side, tone); K.face(W, br, ar, y, y + FH, side, tone); }
        }
        // shop sunshade & corrugated tin bazaar awnings along commercial street fronts
        if (f === 0 && fr.shops && !out) K.obox(D, mx + nx * 0.5, 3.46, mz + nz * 0.5, ux, uz, w / 2, 0.06, 0.5, dark, true);
        // balcony slab, parapet and grill cage
        if (balc && f >= 1) {
          const half = Math.min(w / 2 - 0.2, 3.2 + hash2(mx, mz) * 2), dep = 1.05;
          const y = PLINTH + f * FH;
          K.obox(D, mx + nx * dep / 2, y - 0.07, mz + nz * dep / 2, ux, uz, half, 0.09, dep / 2, dark, true);
          K.obox(D, mx + nx * (dep - 0.06), y + 0.47, mz + nz * (dep - 0.06), ux, uz, half, 0.47, 0.06, wall, true);
          K.obox(D, mx + nx * (dep - 0.06), y + 0.97, mz + nz * (dep - 0.06), ux, uz, half + 0.02, 0.03, 0.09, dark);
          for (const sg of [-1, 1]) K.obox(D, mx + ux * sg * half + nx * dep / 2, y + 0.47, mz + uz * sg * half + nz * dep / 2, nx, nz, dep / 2, 0.47, 0.06, wall);
          if (cage) {
            const pl = [mx + ux * half + nx * dep, mz + uz * half + nz * dep], pr = [mx - ux * half + nx * dep, mz - uz * half + nz * dep];
            const yA = y + 1.0, yB = y + FH - 0.12, u1 = half * 2;
            K.quad(G, [[pl[0], yA, pl[1]], [pr[0], yA, pr[1]], [pr[0], yB, pr[1]], [pl[0], yB, pl[1]]], [nx, 0, nz], [0, 0, u1, 0, u1, yB - yA, 0, yB - yA], WHITE);
          }
        }
      }
    }
    const jutMax = Math.max(...fronts.map((fr) => fr.out)), anyShops = fronts.some((fr) => fr.shops);
    if (!ctx.low && role !== 'party' && !shed) {
      for (const fr of fronts) if (fr.id && (fr.id + s.seed) % 3) { const [x, z] = along(fr.k0, Math.max(fr.out, fronts[fr.id - 1].out)); drainPipe(K, D, x, z, ux, uz, nx, nz, fr.out || fronts[fr.id - 1].out ? PLINTH + FH : .25, topY, hash2(x, z)); }
      if (role === 'street' && floors > 1 && L > 5 && !gallery && kind !== 'temple' && (ex.cls <= 3 || lane)) wallCables(K, K.tile().E, fronts, (k) => along(k), nx, nz, WIRE_HALF, cx + i * 3.7 + cz);
    }
    if (front.length) dressFront(K, ctx, s, { L, nb, ux: -ux, uz: -uz, nx, nz, role, lane, cls: ex.cls, front, fronts, along, jut: jutMax, shops: anyShops, floors, balc: flats || fronts.some((fr) => fr.balc), apt: kind === 'apt', inst: kind === 'inst' || gallery || kind === 'temple', topY, cx, cz });
    // on a one-storey shop the meter would hang over the signboard
    if (!ctx.low && !shed && L > 3 && (role === 'street' || !lane) && role !== 'party' && !(anyShops && topY < PLINTH + FH * 1.5) && hash2(cx + i, cz) < .75) {
      const pier = Math.max(.25, Math.round(nb * .22) * L / nb), out = frontAt[Math.max(0, nb - 1 - Math.floor(pier * nb / L))].out;   // on the pier between two bays, or at the corner: never across a window
      ctx.serviceLine(K, A_[0] + ux * pier + nx * out, Math.min(topY - .5, PLINTH + FH * 1.55), A_[1] + uz * pier + nz * out, nx, nz);
    }
    if (!ctx.low && role !== 'party' && kind !== 'inst' && !gallery && kind !== 'temple') {
      const busy = front.filter(([, cell]) => cell === CELL.door || cell === CELL.stairOpen || cell === CELL.brickDoor || SHOP_CELLS.has(cell)).map(([, , l, r]) => [(l[0] + r[0]) / 2, (l[1] + r[1]) / 2, L / nb * .45]);
      K.tile().yards.push([K.ground, ctx, s, { A: A_, B: B_, L, ux, uz, nx, nz, role, lane, busy, forecourt: anyShops && ex.cls <= 2 }]);
      if (stilts && !anyShops && L > 4) for (let k = 0; k <= nb; k++) {   // the columns stand proud, their feet painted for the cars
        const [x, z] = along(k, .06), u = k === 0 ? -.16 : k === nb ? .16 : 0;
        K.obox(D, x + ux * u, PLINTH + FH / 2 - .2, z + uz * u, ux, uz, .17, FH / 2 + .15, .13, WHITEWASH);
      }
    }
    // roof slab lip, parapet (outer band, inner face, cap)
    for (const fr of fronts) {
      const { out, dark } = fr, a = along(fr.k0), b = along(fr.k1), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, w = L * (fr.k1 - fr.k0) / nb, bare = fr.brick ? concrete : dark;
      if (role !== 'party' && !shed) K.obox(D, mx + nx * (out / 2 + 0.07), topY - 0.07, mz + nz * (out / 2 + 0.07), ux, uz, w / 2 + 0.07, 0.08, out / 2 + 0.08, bare, true);
      const ph = fr.ph;
      if (!ph) continue;
      const tone = fr.brick || fr.cement ? WHITE : fr.wall, cell = fr.brick ? CELL.brickPlain : fr.cement ? CELL.cement : apt ? CELL.aptBlank : plain;
      K.faceS(W, along(fr.k0, out), along(fr.k1, out), topY, topY + ph, cell, tone, 0, ph / 3.2);
      K.faceS(W, along(fr.k1, out - .18), along(fr.k0, out - .18), topY, topY + ph, CELL.parapetIn, tone, 0, ph / 3.2);
      K.obox(D, mx + nx * (out - 0.09), topY + ph + 0.03, mz + nz * (out - 0.09), ux, uz, w / 2 + 0.05, 0.03, 0.12, dark);
      if (fronts.length > 1) for (const [p, sg] of [[a, 1], [b, -1]]) {   // each terrace ends in a pier, so that two parapets of different height meet on something
        K.obox(D, p[0] + nx * (out - .09) - ux * sg * .09, topY + ph / 2 + .06, p[1] + nz * (out - .09) - uz * sg * .09, ux, uz, .1, ph / 2 + .06, .11, dark);
      }
    }
    // ground contact shadow
    if (role !== 'party') {
      const ga = ctx.groundAt(A_[0], A_[1]) + 0.05, gb = ctx.groundAt(B_[0], B_[1]) + 0.05, w = lane ? 1.0 : 1.7;
      O.quad([A_[0], ga, A_[1]], [B_[0], gb, B_[1]], [B_[0] + nx * w, gb, B_[1] + nz * w], [A_[0] + nx * w, ga, A_[1] + nz * w], lane ? 0.5 : 0.42, 0);
    }
  }
  // corner piers (RCC columns standing slightly proud) on exposed corners
  if (!shed && !apt) for (let i = 0; i < n; i++) {
    const p = pts[i], prev = pts[(i + n - 1) % n], next = pts[(i + 1) % n];
    const ax = p[0] - prev[0], az = p[1] - prev[1], bx = next[0] - p[0], bz = next[1] - p[1];
    if (ax * bz - az * bx < 0) continue;   // reflex corner
    const L = Math.hypot(bx, bz); if (L < 1.5) continue;
    if (ctx.party(p[0] + (bz / L - ax / Math.hypot(ax, az)) * 0.6, p[1] + (-bx / L - az / Math.hypot(ax, az)) * 0.6)) continue;
    K.obox(D, p[0], topY / 2 + 0.1, p[1], bx / L, bz / L, 0.12, topY / 2 - 0.1, 0.12, brick ? concrete : wall.clone().multiplyScalar(0.93));
  }
  // roof slab (triangulated footprint)
  const rt = 0.42 + R() * 0.33, roofTone = R() < 0.05 ? wall.clone().lerp(new THREE.Color(0.6, 0.6, 0.6), 0.5).multiplyScalar(0.8) : new THREE.Color(rt * 0.9, rt * (0.93 + R() * 0.03), rt * (0.97 + R() * 0.05));
  roof(K, W, pts, topY, shed, roofTone);
  if (shed) return;
  if (kind === 'temple') { shikhara(K, D, cx, cz, Math.sqrt(s.area) * 0.32, topY, wall); return; }
  // roof clutter: stair room (mumty), water tanks, rebar on unfinished houses, clothes line
  const ed = exposedEdges.length ? exposedEdges : [{ ux: 1, uz: 0 }];
  let lon = ed[0]; for (const e of ed) if (e.L > (lon.L || 0)) lon = e;
  const ux = lon.ux ?? 1, uz = lon.uz ?? 0, wx = -uz, wz = ux;
  const fits = (x, z, hu, hw) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([a, c]) => pointIn(pts, x + ux * hu * a + wx * hw * c, z + uz * hu * a + wz * hw * c));
  const spot = (hu, hw) => {
    for (let k = 0; k < n; k++) { const t = 0.5 + R() * 0.15, x = cx + (pts[k][0] - cx) * t, z = cz + (pts[k][1] - cz) * t; if (fits(x, z, hu + 0.3, hw + 0.3)) return [x, z]; }
    return fits(cx, cz, hu + 0.3, hw + 0.3) ? [cx, cz] : null;
  };
  let tankAt = null, tankY = topY;
  // barsati: a set-back room built later on part of the terrace (one storey, windows, its own slab)
  if (!s.unfinished && !apt && kind !== 'inst' && floors >= 2 && s.area > 70 && R() < 0.32) {
    const hu = Math.min(4.2, 1.8 + R() * 2.6), hw = Math.min(3.2, 1.6 + R() * 1.8), p = spot(hu, hw);
    if (p) {
      const [mx, mz] = p, P = (a, c) => [mx + ux * hu * a + wx * hw * c, mz + uz * hu * a + wz * hw * c];
      const y0 = topY, y1 = topY + FH - PLINTH;
      const wc = brick ? CELL.brickGrill : cement ? CELL.cementWin : winA, pc = brick ? CELL.brickPlain : cement ? CELL.cement : plain;
      const side = (L, Rr, cellA, cellB) => {
        const len = Math.hypot(Rr[0] - L[0], Rr[1] - L[1]), nb = Math.max(1, Math.round(len / 3.2));
        for (let k = 0; k < nb; k++) {
          const a = k / nb, e = (k + 1) / nb;
          K.face(W, [L[0] + (Rr[0] - L[0]) * a, L[1] + (Rr[1] - L[1]) * a], [L[0] + (Rr[0] - L[0]) * e, L[1] + (Rr[1] - L[1]) * e], y0, y1, (k + nb) % 2 ? cellA : cellB, tint, 0, (y1 - y0) / FH);
        }
      };
      side(P(-1, 1), P(1, 1), wc, pc); side(P(1, -1), P(-1, -1), pc, wc);
      side(P(1, 1), P(1, -1), brick ? CELL.brickDoor : CELL.door, wc); side(P(-1, -1), P(-1, 1), pc, pc);
      K.obox(D, mx, y1 + 0.05, mz, ux, uz, hu + 0.15, 0.07, hw + 0.15, concrete, true);
      if (R() < 0.6) {   // chhajja over the door side
        const q = P(1, 0); K.obox(D, q[0] + ux * 0.35, y1 - 0.75, q[1] + uz * 0.35, ux, uz, 0.35, 0.04, hw * 0.6, concrete, true);
      }
      tankAt = [mx, mz]; tankY = y1 + 0.12;
    }
  }
  if (!tankAt && !s.unfinished && floors > 1 && s.area > 30 && R() < (apt ? 0.9 : 0.62)) {
    const hu = 1.5, hw = 1.35, mh = 2.5, p = spot(hu, hw);
    if (p) {
      const [mx, mz] = p, P = (a, c) => [mx + ux * hu * a + wx * hw * c, mz + uz * hu * a + wz * hw * c];
      const mc = brick ? CELL.brickPlain : plain;
      K.face(W, P(-1, 1), P(1, 1), topY, topY + mh, mc, tint, 0, mh / 3.2);
      K.face(W, P(1, -1), P(-1, -1), topY, topY + mh, mc, tint, 0, mh / 3.2);
      K.face(W, P(1, 1), P(1, -1), topY, topY + mh, brick ? CELL.brickDoor : CELL.stairOpen, tint, 0, mh / 3.2);
      K.face(W, P(-1, -1), P(-1, 1), topY, topY + mh, mc, tint, 0, mh / 3.2);
      K.obox(D, mx, topY + mh + 0.05, mz, ux, uz, hu + 0.12, 0.06, hw + 0.12, concrete, true);
      tankAt = [mx, mz]; tankY = topY + mh + 0.11;
    }
  }
  const tanks = s.unfinished ? (R() < 0.3 ? 1 : 0) : apt ? 2 + ((R() * 3) | 0) : R() < 0.82 ? (R() < 0.25 ? 2 : 1) : 0;
  const black = col.setHex(0x171716).clone();
  for (let k = 0; k < tanks; k++) {
    let p = tankAt && k < 2 ? [tankAt[0] + wx * (k ? 1.2 : -0.1) * (k ? 1 : 0), tankAt[1] + wz * (k ? 1.2 : 0)] : spot(0.8, 0.8);
    if (!p) continue;
    let y = tankAt && k < 2 ? tankY : topY;
    const r = 0.5 + R() * 0.2, th = 0.95 + R() * 0.35;
    if (!(tankAt && k < 2) && R() < 0.4) { for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.box(D, p[0] + a * r * 0.7, y + 0.6, p[1] + c * r * 0.7, 0.03, 0.6, 0.03, col.setHex(0x3a3d3b)); y += 1.2; }
    K.cyl(D, p[0], y, p[1], r, th, 9, R() < 0.12 ? col.setHex(0xd8d4c8).clone() : black);
    K.cyl(D, p[0], y + th, p[1], r * 0.35, 0.12, 6, black);
  }
  // Big footprints are usually a row of separate houses (or a large block) under one outline: split the
  // terrace into plots with low dividing walls, each plot with its own tanks, sometimes a stair room.
  if (!s.unfinished && kind !== 'temple' && s.area > 150) plots(K, D, W, R, pts, { ux, uz, wx, wz, topY, apt, tint, wall, dark, concrete, plain, brick, black, parapet: s.parapet });
  if (s.unfinished) {   // the next storey begun: bare RCC columns (sometimes a full open frame) with rusty rebar
    col.setHex(0x5b3d2a);
    const frame = floors >= 1 && s.area < 400 && R() < 0.42;
    const colH = frame ? FH - 0.1 : 0.3, cps = [];
    for (let i = 0; i < n; i++) {
      const p = pts[i], q = pts[(i + 1) % n], x = p[0] + (cx - p[0]) * 0.04, z = p[1] + (cz - p[1]) * 0.04;
      cps.push([x, z]);
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);   // long walls get columns in between too
      if (frame) for (let k = 1, m = Math.round(L / 3.6); k < m; k++) { const t = k / m; cps.push([p[0] + (q[0] - p[0]) * t + (cx - p[0]) * 0.04, p[1] + (q[1] - p[1]) * t + (cz - p[1]) * 0.04]); }
    }
    for (const [x, z] of cps) {
      K.box(D, x, topY + colH / 2, z, 0.125, colH / 2, 0.125, concrete);
      // the bars left long for the storey after this one, bent a little by the wind and by hands
      if (!ctx.low) for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.cyl(D, x + a * .085, topY + colH - .02, z + c * .085, .014, .62 + hash2(x + a, z + c) * .5, 3, RUST, false);
    }
    if (frame) {   // brick walls half way up between the columns on some sides, a few courses on others
      for (const e of exposedEdges) {
        const r = R(); if (r < 0.3) continue;
        const h = r < 0.65 ? 0.5 + R() * 0.5 : 1.2 + R() * 0.8;
        const iL = [e.B[0] - e.nx * 0.05, e.B[1] - e.nz * 0.05], iR = [e.A[0] - e.nx * 0.05, e.A[1] - e.nz * 0.05];
        K.faceS(W, iL, iR, topY, topY + h, CELL.brickPlain, WHITE, 0, h / 3.2);
        K.faceS(W, [iR[0] - e.nx * 0.2, iR[1] - e.nz * 0.2], [iL[0] - e.nx * 0.2, iL[1] - e.nz * 0.2], topY, topY + h, CELL.brickPlain, WHITE, 0, h / 3.2);
      }
    }
  }
  if (R() < 0.3 && s.area > 40) {   // clothes line with washing
    const p = spot(2.2, 0.3);
    if (p) {
      const pole = col.setHex(0x55575a).clone(), a = [p[0] - ux * 2.2, p[1] - uz * 2.2], b2 = [p[0] + ux * 2.2, p[1] + uz * 2.2];
      for (const q of [a, b2]) K.box(D, q[0], topY + 0.9, q[1], 0.025, 0.9, 0.025, pole);
      K.obox(D, p[0], topY + 1.75, p[1], ux, uz, 2.2, 0.008, 0.008, pole);
      for (let k = 0; k < 5; k++) {
        if (R() < 0.3) continue;
        const t = -1.8 + k * 0.9, h = 0.5 + R() * 0.5;
        K.obox(D, p[0] + ux * t, topY + 1.75 - h / 2, p[1] + uz * t, ux, uz, 0.3 + R() * 0.15, h / 2, 0.01, col.setHSL(R(), 0.35 + R() * 0.4, 0.35 + R() * 0.35).clone());
      }
    }
  }
  if (!ctx.low && !s.unfinished && floors > 2 && s.area > 90 && kind !== 'inst' && hash2(cx * 1.7, cz) < .022) { const p = spot(.9, .9); if (p) mast(K, D, p[0], p[1], topY, 9 + hash2(cz, cx) * 4); }
  if (R() < 0.3) {   // dish antenna on a short mast
    const p = spot(0.4, 0.4);
    if (p) { K.box(D, p[0], topY + 0.5, p[1], 0.03, 0.5, 0.03, col.setHex(0x444444)); K.cyl(D, p[0], topY + 0.95, p[1], 0.32, 0.05, 8, col.setHex(0xd6d3cc)); }
  }
}

const SHOP_CELLS = new Set([...CELL.shopOpen, ...CELL.shopShut, ...CELL.textiles, ...Object.values(CELL.local)]);
// The painted shelves by what stands on them (BOARD_SHELF); one trade's shelves stay what the street is known for.
const SHELVES = { jars: CELL.shopOpen.slice(0, 2), sattu: [CELL.shopOpen[2]], litti: [CELL.shopOpen[3]], khaja: [CELL.shopOpen[4]], chai: [CELL.shopOpen[5]], cloth: CELL.textiles, ...Object.fromEntries(Object.entries(CELL.local).map(([k, c]) => [k, [c]])) };
const OWN_SHELF = new Map([...CELL.textiles.map((c) => [c, 'cloth']), ...Object.entries(CELL.local).map(([k, c]) => [c, k])]);
const ALL_BOARDS = BOARD_TRADES.map((_, i) => i), STOCKED = ALL_BOARDS.filter((i) => BOARD_SHELF[i]), UPSTAIRS = ALL_BOARDS.filter((i) => ['books', 'cloth', 'medical', 'plain', 'travel'].includes(BOARD_TRADES[i]));
// The same shop does not stand twice in one stretch of street: the choice walks on from `at` until no such board hangs
// within 45 m, or gives -1.
function freshBoard(hung, x, z, from, at) {
  const near = new Set(); for (const [bx, bz, b] of hung) if (Math.abs(bx - x) < 45 && Math.abs(bz - z) < 45) near.add(b);
  const step = from.length > 46 ? 23 : 1;
  for (let n = 0; n < from.length; n++) { const b = from[(at + n * step) % from.length]; if (!near.has(b)) { hung.push([x, z, b]); return b; } }
  return -1;
}
// Shelves and board of one shop are chosen together, so nobody sells milk from a chemist's shelves. When every shop of
// the shelves' own trade already hangs near by, another trade takes the bay with its own shelves.
function stockShop(hung, cell, wish, x, z) {
  if (CELL.shopShut.includes(cell)) return [cell, freshBoard(hung, x, z, ALL_BOARDS, wish)];
  const own = OWN_SHELF.get(cell), roll = Math.floor(hash2(z, x + 3) * 97);
  const from = (list) => freshBoard(hung, x, z, list, list.includes(wish) ? list.indexOf(wish) : roll % list.length);
  const same = own ? from(STOCKED.filter((i) => BOARD_SHELF[i] === own)) : -1;
  if (same >= 0) return [cell, same];
  const b = from(STOCKED), cells = b < 0 ? CELL.shopShut : SHELVES[BOARD_SHELF[b]];
  return [cells[roll % cells.length], b];
}
const BARE_CELLS = new Set([...CELL.side, CELL.posters, CELL.aptBlank, CELL.aptSide, CELL.cement]);

// Boards, goods, hoardings and wall paintings of one wall. The wall runs along -u here: u is left to right as read
// from the street. Nothing solid comes nearer than a metre and a half to the carriageway.
function dressFront(K, ctx, s, w) {
  const T = K.tile(), f = { ux: -w.ux, uz: -w.uz, nx: w.nx, nz: w.nz }, bay = w.L / w.nb, wallHash = hash2(w.front[0][2][0], w.front[0][2][1]);
  const road = (x, z, out, r) => ctx.streetCls(x + w.nx * out, z + w.nz * out, r) >= 0;
  const tarp = w.shops && !w.lane && wallHash < .6 ? (wallHash < .3 ? -1 : Math.floor(wallHash * 20) - 6) : null;
  const a = w.front[0][2], b = w.front[w.front.length - 1][3], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, hh = hash2(mx, mz - 4);
  const flex = w.role === 'street' && !w.inst && w.cls <= 3 && !w.lane, flexW = Math.min(w.L * .74, 7.5);
  const wallFlex = flex && w.floors >= 3 && w.L >= 7 && hh < (w.cls <= 2 ? .3 : .14) && !road(mx, mz, 1.3, .3);
  let shopBays = 0;
  for (const [, cell, bl, br, out, board] of w.front) {
    const x = (bl[0] + br[0]) / 2, z = (bl[1] + br[1]) / 2, h = hash2(x + 1.3, z), ground = ctx.groundAt(x + w.nx * .5, z + w.nz * .5) - K.ground;
    if (SHOP_CELLS.has(cell) && bay > 2) {
      if (board < 0) continue;
      const open = !w.lane && !road(x, z, .7, 1.3) && !onSprayLot(x, z, 3);
      const goods = open && !CELL.shopShut.includes(cell) && hash2(z, x + 2) < .8;
      shopFront(K, T, f, x, z, { bay, board, ground, lane: w.lane, goods, tarp: road(x, z, 1.1, .1) ? null : tarp, low: ctx.low });
      if (!CELL.shopShut.includes(cell)) shopLight(K, T, f, x, z, bay, ground + .17, h < .4);
      if (goods && !ctx.low) T.solids.push([x + w.nx * .38, z + w.nz * .38, .3, bay / 2 - .15, Math.atan2(f.ux, f.uz), ground + K.ground, .8]);
      if (!ctx.low && !w.lane && w.floors > 1 && shopBays++ % 3 === 1 && !w.balc && !road(x, z, 1.1, .15) && !(wallFlex && Math.hypot(bl[0] - mx, bl[1] - mz) < flexW / 2 + .2)) projectingSign(K, T, f, bl[0] + w.nx * out, bl[1] + w.nz * out, Math.floor(h * 64));
    } else if (BARE_CELLS.has(cell) && bay > 1.8 && !w.inst && (w.role === 'street' || w.lane)) {
      if (h < .34 && w.role === 'street' && bay > 2.4) wallPainting(K, T, f, x, z, Math.min(bay - .3, 3), ground, Math.floor(h * 97));
      else if (h < .72) posterRow(K, T, f, x, z, bay - .5, ground, Math.floor(h * 97));
    }
  }
  // The tailor, the tuition class and the clinic upstairs: a long board between the shops and the first-floor windows.
  if (flex && w.shops && w.floors > 1 && w.cls <= 2 && !w.balc) for (const fr of w.fronts) {
    if (hash2(mx + fr.k0 * 3.1, mz) > .62) continue;
    const a = w.along(fr.k0, fr.out), b = w.along(fr.k1, fr.out), x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, wide = Math.min((fr.k1 - fr.k0) * bay - .5, 5.4), y = PLINTH + FH + .02;
    if (wallFlex && Math.hypot(x - mx, z - mz) < flexW / 2 + wide / 2) continue;
    const board = freshBoard(T.boards, x, z, UPSTAIRS, Math.floor(hash2(x, z) * UPSTAIRS.length));
    if (board < 0) continue;
    K.obox(T.D, x + w.nx * .06, y + wide * .078, z + w.nz * .06, f.ux, f.uz, wide / 2, wide * .078, .045, wireDark, true);
    sign(K, T.S, f, x, z, .112, wide - .06, y + .02, y + wide * .156 - .02, SIGN.board[board], WHITE);
  }
  if (!flex) return;
  const i = Math.floor(hh * 997);
  if (wallFlex) hoarding(K, T, f, mx, mz, (w.balc ? 1.2 : .78) + w.jut, flexW, PLINTH + FH * (1.12 + (i % 2)), i);
  else if (w.cls <= 2 && w.floors >= 2 && w.floors < 7 && w.L >= 8 && hh > .86 && !s.unfinished) hoarding(K, T, f, mx, mz, -.5, Math.min(w.L * .85, 9), w.topY + s.parapet + .35, i, w.topY);
}

// interval(s) of the line p + d t inside the polygon
function clipLine(pts, px, pz, dx, dz) {
  const ts = [];
  for (let i = 0, n = pts.length; i < n; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % n], ex = bx - ax, ez = bz - az;
    const den = dx * ez - dz * ex; if (Math.abs(den) < 1e-9) continue;
    const t = ((ax - px) * ez - (az - pz) * ex) / den, u = ((ax - px) * dz - (az - pz) * dx) / den;
    if (u >= 0 && u < 1) ts.push(t);
  }
  ts.sort((a, b) => a - b);
  const out = []; for (let i = 0; i + 1 < ts.length; i += 2) out.push([ts[i], ts[i + 1]]);
  return out;
}

function plots(K, D, W, R, pts, o) {
  const { ux, uz, wx, wz, topY, apt } = o;
  let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9;
  for (const [x, z] of pts) { const u = x * ux + z * uz, w = x * wx + z * wz; u0 = Math.min(u0, u); u1 = Math.max(u1, u); w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
  const at = (u, w) => [ux * u + wx * w, uz * u + wz * w];
  const tank = (x, z, y) => {
    const r = 0.45 + R() * 0.25, th = 0.9 + R() * 0.4;
    if (R() < 0.3) { for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) K.box(D, x + a * r * 0.7, y + 0.5, z + c * r * 0.7, 0.03, 0.5, 0.03, col.setHex(0x3a3d3b)); y += 1.0; }
    K.cyl(D, x, y, z, r, th, 8, R() < 0.1 ? col.setHex(0xd8d4c8).clone() : o.black);
    K.cyl(D, x, y + th, z, r * 0.35, 0.1, 6, o.black);
  };
  const inside = (x, z, m) => pointIn(pts, x, z) && pointIn(pts, x + ux * m, z + uz * m) && pointIn(pts, x - ux * m, z - uz * m) && pointIn(pts, x + wx * m, z + wz * m) && pointIn(pts, x - wx * m, z - wz * m);
  // plot widths along the long axis: houses 5-9 m wide, apartment blocks keep one terrace with many tanks
  const cuts = [];
  if (!apt) for (let u = u0 + 5 + R() * 4; u < u1 - 4; u += 5 + R() * 4) cuts.push(u);
  const wallC = o.dark.clone().multiplyScalar(0.95);
  for (const u of cuts) {
    const [px, pz] = at(u, 0);
    const h = o.parapet ? 0.75 + R() * 0.4 : 0.2 + R() * 0.5;
    for (const [t0, t1] of clipLine(pts, px, pz, wx, wz)) {
      if (t1 - t0 < 1.5) continue;
      const a = t0 + 0.15, b = t1 - 0.15, m = (a + b) / 2;
      K.obox(D, px + wx * m, topY + h / 2, pz + wz * m, wx, wz, (b - a) / 2, h / 2, 0.1, R() < 0.5 ? wallC : o.concrete);
    }
  }
  // per plot: tanks near the back, sometimes a stair room, clothes line, dish
  const edges = [u0, ...cuts, u1];
  for (let i = 0; i + 1 < edges.length; i++) {
    const ua = edges[i], ub = edges[i + 1], um = (ua + ub) / 2;
    const [px, pz] = at(um, 0);
    for (const [t0, t1] of clipLine(pts, px, pz, wx, wz)) {
      if (t1 - t0 < 4) continue;
      const nT = apt ? Math.max(1, Math.round((t1 - t0) / 6)) : 1 + (R() < 0.3 ? 1 : 0);
      if (R() < (apt ? 0.95 : 0.8)) for (let k = 0; k < nT; k++) {
        const t = apt ? t0 + (t1 - t0) * (k + 0.5) / nT : (R() < 0.5 ? t0 + 1.4 + k * 1.3 : t1 - 1.4 - k * 1.3);
        const x = px + wx * t + ux * (R() - 0.5) * (ub - ua) * 0.4, z = pz + wz * t + uz * (R() - 0.5) * (ub - ua) * 0.4;
        if (inside(x, z, 0.9)) tank(x, z, topY);
      }
      if (!apt && R() < 0.35 && ub - ua > 4.5 && t1 - t0 > 7) {   // stair room
        const hu = Math.min(1.4, (ub - ua) / 2 - 0.4), hw = 1.3, mh = 2.5, t = t0 + (t1 - t0) * (0.3 + R() * 0.4);
        const mx = px + wx * t, mz = pz + wz * t;
        if (inside(mx, mz, 2.0)) {
          const P = (a, c) => [mx + ux * hu * a + wx * hw * c, mz + uz * hu * a + wz * hw * c], mc = o.brick ? CELL.brickPlain : o.plain;
          K.face(W, P(-1, 1), P(1, 1), topY, topY + mh, mc, o.tint, 0, mh / 3.2);
          K.face(W, P(1, -1), P(-1, -1), topY, topY + mh, R() < 0.5 ? CELL.stairOpen : mc, o.tint, 0, mh / 3.2);
          K.face(W, P(1, 1), P(1, -1), topY, topY + mh, mc, o.tint, 0, mh / 3.2);
          K.face(W, P(-1, -1), P(-1, 1), topY, topY + mh, mc, o.tint, 0, mh / 3.2);
          K.obox(D, mx, topY + mh + 0.05, mz, ux, uz, hu + 0.12, 0.06, hw + 0.12, o.concrete, true);
          if (R() < 0.6) tank(mx, mz, topY + mh + 0.11);
        }
      }
      if (R() < 0.18 && t1 - t0 > 6) {   // clothes line across the plot
        const t = t0 + (t1 - t0) * (0.3 + R() * 0.4), x = px + wx * t, z = pz + wz * t, hl = Math.min(2, (ub - ua) / 2 - 0.5);
        if (hl > 1 && inside(x, z, hl)) {
          const pole = col.setHex(0x55575a).clone();
          for (const sg of [-1, 1]) K.box(D, x + ux * hl * sg, topY + 0.9, z + uz * hl * sg, 0.025, 0.9, 0.025, pole);
          K.obox(D, x, topY + 1.75, z, ux, uz, hl, 0.008, 0.008, pole);
          for (let q = -hl + 0.4; q < hl - 0.3; q += 0.75) if (R() < 0.7) { const hh = 0.4 + R() * 0.5; K.obox(D, x + ux * q, topY + 1.75 - hh / 2, z + uz * q, ux, uz, 0.25 + R() * 0.12, hh / 2, 0.01, col.setHSL(R(), 0.35 + R() * 0.4, 0.35 + R() * 0.35).clone()); }
        }
      }
    }
  }
}

function roof(K, W, pts, y, shed, tone = WHITE) {
  const contour = pts.map((p) => new THREE.Vector2(p[0], p[1]));
  let tris; try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { return; }
  const [u0, vb, u1, vt] = cellUV(shed ? CELL.tin : CELL.roof);
  const i0 = W.P.length / 3;
  for (const p of pts) {
    K._p(W, p[0], y + 0.01, p[1]); K._n(W, 0, 1, 0); W.C.push(tone.r, tone.g, tone.b);
    // one texel of the plain concrete cell: the scan detail is world-space in the shader (folding world
    // metres into the cell per vertex smeared the cell across big triangles)
    W.U.push((u0 + u1) / 2, (vb + vt) / 2);
  }
  for (const [a, b, c] of tris) {
    const A_ = pts[a], B_ = pts[b], C_ = pts[c];
    const ny = (B_[1] - A_[1]) * (C_[0] - A_[0]) - (B_[0] - A_[0]) * (C_[1] - A_[1]);
    if (ny > 0) W.I.push(i0 + a, i0 + b, i0 + c); else W.I.push(i0 + a, i0 + c, i0 + b);
  }
}

function shikhara(K, D, x, z, r, y, c) {
  r = Math.max(1.2, Math.min(r, 4)); const h = r * 2.6, top = new THREE.Color(0xe8902a);
  const P = [[x - r, z - r], [x + r, z - r], [x + r, z + r], [x - r, z + r]];
  for (let i = 0; i < 4; i++) {
    const a = P[i], b = P[(i + 1) % 4], mx = (a[0] + b[0]) / 2 - x, mz = (a[1] + b[1]) / 2 - z, L = Math.hypot(mx, mz);
    K.quad(D, [[a[0], y, a[1]], [b[0], y, b[1]], [x, y + h, z], [x, y + h, z]], [mx / L, 0.4, mz / L], null, i % 2 ? c : c.clone().multiplyScalar(0.9));
  }
  K.cyl(D, x, y + h - 0.2, z, 0.35, 0.6, 8, top);
  K.box(D, x, y + h + 1.2, z, 0.03, 0.9, 0.03, col.setHex(0x555555));
  K.obox(D, x + 0.4, y + h + 1.7, z, 1, 0, 0.4, 0.25, 0.01, top);
}

// ---------------------------------------------------------------- streaming manager
// A pool of lamp light 26 m along the road and twice `half` across it, cut into strips where the road surface begins and ends.
// Neighbouring strips with the same edges become one.
function poolRows(half, onRoad) {
  const rows = [], N = 12;
  for (let i = 0; i < N; i++) {
    const v0 = -13 + i * 26 / N, v1 = v0 + 26 / N, v = (v0 + v1) / 2, cuts = [-half], road = [onRoad(-half, v)];
    for (let u = -half; u < half; u += 1) {
      let a = u, b = Math.min(half, u + 1);
      const was = road[road.length - 1];
      if (onRoad(b, v) === was) continue;
      for (let k = 0; k < 5; k++) { const m = (a + b) / 2; if (onRoad(m, v) === was) a = m; else b = m; }
      cuts.push(b); road.push(!was);
    }
    cuts.push(half);
    const last = rows[rows.length - 1];
    if (last && last.road[0] === road[0] && last.cuts.length === cuts.length && cuts.every((c, n) => Math.abs(c - last.cuts[n]) < .12)) last.v1 = v1;
    else rows.push({ v0, v1, cuts, road });
  }
  return rows;
}

export function realHouses(scene, { buildings, groundAt, streets, pois, streetCls, reserved, clearRoadVolume = () => true, onNight, quality, extraShadow = true }) {
  const low = !!quality.low;
  const RANGE = low ? 230 : 330, DROP = RANGE + 160;
  // materials (one set for every tile)
  const { wallMat, detailMat, grillMat, night } = houseMaterials(GROUND, { low });
  // Slabs, awnings, chairs and trunks have no brick behind their paint: the plaster loss of the walls stays off them.
  const trimMat = facadePatch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), 'detail', { ground: GROUND, storey: FH, plinth: PLINTH, low }), wear = trimMat.onBeforeCompile, wearKey = trimMat.customProgramCacheKey();
  trimMat.onBeforeCompile = (sh, r) => { wear.call(trimMat, sh, r); sh.fragmentShader = sh.fragmentShader.replace('float fTh = 1.02', 'float fTh = 9.'); };
  trimMat.customProgramCacheKey = () => wearKey + '|trim';
  const aoMat = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  // Rasterize a wider strip, then integrate the actual wire across the pixel footprint.
  const wireHalfWidth = WIRE_HALF;
  // Matt: with a sheen the ribbons caught the low sun edge on and hung there as white strings.
  const wireMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  // These are single planar ribbons. A second transparent pass for the
  // back faces cannot contribute to a pixel covered by the front face.
  wireMat.forceSinglePass = true;
  wireMat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWireAcross;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWireAcross = uv.x;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWireAcross;')
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        float footprint = max(fwidth(vWireAcross), .001);
        float lo = max(vWireAcross - footprint * .5, .465);
        float hi = min(vWireAcross + footprint * .5, .535);
        diffuseColor.a *= max(hi - lo, 0.) / footprint * (1. - smoothstep(110., 185., length(vViewPosition)));`);
  };
  livedSurface(wallMat, { walls: true, low }); livedSurface(trimMat, { low });
  const signMat = signMaterial({ low });
  // A board is printed on one side. Seen from behind (its lettering runs backwards on the screen) it is bare tin.
  const printed = signMat.onBeforeCompile;
  signMat.onBeforeCompile = (sh, r) => {
    printed.call(signMat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      float signTurn = dFdx(vMapUv.x) * dFdy(vMapUv.y) - dFdx(vMapUv.y) * dFdy(vMapUv.x);
      #include <map_fragment>
      if (signTurn < 0.) diffuseColor.rgb = vec3(.23, .235, .23);`)
      .replace('step(.97, vColor.b)', 'step(.97, vColor.b) * step(0., signTurn)');
  };
  signMat.customProgramCacheKey = () => 'street-signs-back';
  const poolMat = lightPool(glowTexture(), 0xffffff, 13, { vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  onNight((n) => { night(n); signMat.emissiveIntensity = n * .85; poolMat.opacity = n; poolMat.visible = n > .02; });
  // bucket footprints into tiles; spatial grid for party-wall tests
  const tiles = new Map(), grid = new Map(), G = 24;
  const gk = (i, j) => i * 100003 + j;
  const insert = (b) => {
    if (b.noDetail) return;
    const [cx, cz] = centroid(b.pts);
    const k = Math.floor(cx / TILE) + ':' + Math.floor(cz / TILE);
    let t = tiles.get(k); if (!t) tiles.set(k, t = { k, x: (Math.floor(cx / TILE) + 0.5) * TILE, z: (Math.floor(cz / TILE) + 0.5) * TILE, list: [], meshes: null });
    t.list.push(b);
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const [x, z] of b.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    b.bb = [x0, z0, x1, z1];
    for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++) for (let j = Math.floor(z0 / G); j <= Math.floor(z1 / G); j++) { const q = gk(i, j); let a = grid.get(q); if (!a) grid.set(q, a = []); a.push(b); }
    return t;
  };
  buildings.forEach(insert);
  const houseAt = (x, z, self) => {
    for (const b of grid.get(gk(Math.floor(x / G), Math.floor(z / G))) || []) {
      if (b === self) continue; const bb = b.bb;
      if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3]) continue;
      if (pointIn(b.pts, x, z)) return b;
    }
    return null;
  };
  const party = (x, z, self) => !!houseAt(x, z, self);
  const role = (self) => (ax, az, bx, bz, nx, nz, L) => {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2;
    // touching neighbour: probe 0.8 m out at three points along the wall
    let hits = 0;
    for (const t of [0.2, 0.5, 0.8]) if (party(ax + (bx - ax) * t + nx * 0.8, az + (bz - az) * t + nz * 0.8, self)) hits++;
    if (hits >= 2) return { role: 'party' };
    const lane = party(mx + nx * 3.2, mz + nz * 3.2, self);
    // fronts: a house that looks onto its road over an open yard (digha-forecourt.js)
    const st = self?.fronts?.(mx, mz, nx, nz) ?? streetCls(mx + nx * 2, mz + nz * 2, 9);
    if (st >= 0 && L > 2.5) return { role: 'street', cls: st, lane };
    return { role: 'open', lane };
  };

  // Sample each way continuously so short survey segments do not leave gaps in the pole line.
  const frontage = frontageIndex(streets, pois);
  const poleRows = new Map(), poleSpots = new Map(), spotKey = (x, z) => Math.floor(x / 6) * 100003 + Math.floor(z / 6);
  // The pole of another street close by carries this street's wires as well, so that no two stand side by side.
  const poleBeside = (x, z, r = 6) => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of poleSpots.get(spotKey(x + i * 6, z + j * 6)) || []) if (Math.hypot(p.x - x, p.z - z) < r) return p;
    return null;
  };
  for (const st of streets || []) {
    if (st.cls < 1 || st.cls > 4 || st.y || st.br) continue;
    // The poles keep to one side of the street. On a divided road that side can be the other carriageway: take the free one.
    // A lane has no footpath: there they stand in the strip between the tar and the houses.
    const strip = roadside(st);
    const reach = streetWidth(st) / 2 + strip * .7 + .7, blockedOn = (side) => {
      let bad = 0, all = 0;
      for (let i = 1; i < st.pts.length; i++) { const [ax, az] = st.pts[i - 1], [bx, bz] = st.pts[i], L = Math.hypot(bx - ax, bz - az); if (L < 4) continue; all++; const x = (ax + bx) / 2 - (bz - az) / L * reach * side, z = (az + bz) / 2 + (bx - ax) / L * reach * side; if (streetCls(x, z, .56) !== -1 || (side < 0 && reserved?.(x, z, 1))) bad++; }
      return all ? bad / all : 1;
    };
    const off = (st.crossSection?.outside || (st.cls <= 3 && blockedOn(1) > .6 && blockedOn(-1) < .4 ? -1 : 1)) * reach;
    let next = 8, prev = null, index = 0;
    for (let i = 0; i + 1 < st.pts.length; i++) {
      const [ax, az] = st.pts[i], [bx, bz] = st.pts[i + 1];
      const length = Math.hypot(bx - ax, bz - az);
      if (length < .05) continue;
      const ux = (bx - ax) / length, uz = (bz - az) / length;
      for (; next < length; next += 30) {
        const x = ax + ux * next - uz * off, z = az + uz * next + ux * off;
        if (streetCls(x, z, .56) !== -1 || Math.hypot(x + 1815, z + 325) < 165) { prev = null; continue; }
        const beside = poleBeside(x, z), at = beside || { x, z };
        const side = Math.sign(off), pole = { bare: !!beside, x: at.x, z: at.z, ux, uz, index: index++, prev, rx: uz * side, rz: -ux * side, lamp: st.cls <= 3 || index % 2 === 0, reach: strip * .7 + 2.4, half: Math.min(11, streetWidth(st) / 2 + 5) };
        const key = Math.floor(at.x / TILE) + ':' + Math.floor(at.z / TILE);
        if (!poleRows.has(key)) poleRows.set(key, []);
        poleRows.get(key).push(pole);
        pole.key = key;
        if (prev) (prev.next ||= []).push(key);
        const spot = spotKey(at.x, at.z);
        if (!poleSpots.has(spot)) poleSpots.set(spot, []);
        poleSpots.get(spot).push(pole);
        prev = pole;
      }
      next -= length;
    }
  }
  // A stretch without houses has its poles too: the wires of the next one end on them.
  const bareTile = (k) => {
    if (tiles.has(k)) return;
    const [i, j] = k.split(':').map(Number);
    tiles.set(k, { k, x: (i + 0.5) * TILE, z: (j + 0.5) * TILE, list: [], meshes: null });
  };
  for (const k of poleRows.keys()) bareTile(k);
  // A house over a pole takes the pole away, in the pole's own tile and in the one that hangs its wires on it.
  const polesUnder = (b, touched) => {
    if (!b.bb) return;
    const [x0, z0, x1, z1] = b.bb;
    for (let i = Math.floor(x0 / 6); i <= Math.floor(x1 / 6); i++) for (let j = Math.floor(z0 / 6); j <= Math.floor(z1 / 6); j++)
      for (const p of poleSpots.get(i * 100003 + j) || []) if (pointIn(b.pts, p.x, p.z)) for (const k of [p.key, ...p.next || []]) touched.add(tiles.get(k));
  };
  const poleC = new THREE.Color(0x8e8a82), wireC = new THREE.Color(0x1a1a1a), LED = new THREE.Color(0xfff3dc), tfC = new THREE.Color(0x5d625e);
  const poleClear = (x, z) => {
    if (nearGate(x,z) || api.laneAt?.(x, z, .9)) return false;
    const ground = groundAt(x, z);
    return !party(x, z, null) && !underJunctionSpan(x, z, 1) && clearRoadVolume(x, z, .73, ground + .1, ground + 8.45);
  };
  // Lines are not strung under a flyover: its piers and their heads, which the road network does not report, stand there.
  const airClear = (px, py, pz, r) => !underJunctionSpan(px, pz, r) && clearRoadVolume(px, pz, r, py + GROUND - .1, py + GROUND + 7);
  // From a pole to the houses over the road: every shop there has its own line, slack and at its own height.
  const overhead = (K, x, z, g, rx, rz, ux, uz, service) => {
    const { D, E } = K.tile(), h0 = hash2(x + 3, z);
    if (service && h0 < .5) { const a = [1, -1][h0 * 40 & 1]; coil(K, E, x + rx * .2 + ux * a * .3, g + 5.3 + h0, z + rz * .2 + uz * a * .3, ux, uz, .3, [rx, 0, rz]); }
    for (let n = 0; n < 4; n++) {
      const h = hash2(x + n * 7.1, z - n), turn = (n - 1.5) * .42 + (h - .5) * .3, dx = rx + ux * turn, dz = rz + uz * turn, L0 = Math.hypot(dx, dz);
      if (h < .22) continue;
      let far = 5, b = null;
      for (; far < 30 && !b; far += .8) b = houseAt(x + dx / L0 * far, z + dz / L0 * far, null);
      if (!b) continue;
      far -= .8; for (let q = 0; q < 4; q++) if (houseAt(x + dx / L0 * (far - .2), z + dz / L0 * (far - .2), null)) far -= .2;
      const tx = x + dx / L0 * far, tz = z + dz / L0 * far, top = specFor(b).top + groundAt(tx, tz) - GROUND;
      if (top < 5.6) continue;
      const y0 = g + 6.9 + n * .3, y1 = Math.min(top - .35, g + 6.1 + h * 2.4), sag = .5 + h * .9;
      const line = (t) => [x + (tx - x) * t, y0 + (y1 - y0) * t - sag * 4 * t * (1 - t), z + (tz - z) * t];
      let free = true;
      for (let q = 1; q < 10 && free; q++) { const [px, py, pz] = line(q / 10); free = airClear(px, py, pz, .9); }
      if (!free) continue;
      cable(K, E, line, 6, wireHalfWidth, [-dz / L0, 0, dx / L0], wireC);
      K.box(D, tx, y1, tz, .05, .07, .05, poleC);
    }
  };
  const poles = (K, k) => {
    const rows = poleRows.get(k);
    if (!rows) return;
    const { D, E, S, L } = K.tile();
    const wires = [-.58, 0, .58];
    for (const { x, z, ux, uz, index, prev, rx, rz, lamp, reach, half, bare } of rows) {
      if (!poleClear(x, z)) continue;
      const g = groundAt(x, z) - GROUND;
      if (!bare) {
        K.box(D, x, g + 4.16, z, .12, 4.28, .12, poleC);
        K.tile().solids.push([x, z, .13, .13, 0, g + GROUND - .1, 8.4]);   // people and cars went straight through it
      }
      K.obox(D, x, g + 8.1, z, -uz, ux, .72, .06, .055, tfC);
      for (const w of wires) K.box(D, x - uz * w, g + 8.22, z + ux * w, .06, .095, .06, poleC);
      if (!bare && index % 5 === 2) K.obox(D, x + ux * .24, g + 5.9, z + uz * .24, ux, uz, .15, .28, .23, tfC);
      if (lamp && !bare) {   // the corporation's LED head on the electric pole
        K.obox(D, x + rx * .95, g + 7.02, z + rz * .95, rx, rz, .95, .03, .03, tfC);
        K.obox(D, x + rx * 2.05, g + 7.05, z + rz * 2.05, rx, rz, .3, .045, .12, tfC, true);
        const [u0, v0, u1, v1] = SIGN.lamp, sx = -rz * .1, sz = rx * .1, a = 1.8, b = 2.3, y = g + 6.99, py = Math.max(g, groundAt(x + rx * 5, z + rz * 5) - GROUND) + .17;
        K.quad(S, [[x + rx * a - sx, y, z + rz * a - sz], [x + rx * b - sx, y, z + rz * b - sz], [x + rx * b + sx, y, z + rz * b + sz], [x + rx * a + sx, y, z + rz * a + sz]], [0, -1, 0], [u0, v0, u1, v0, u1, v1, u0, v1], WHITE);
        // the pool lies on the road edge, however wide the footpath behind it is
        const P = (u, v, y) => [x + rx * (reach + u) - rz * v, y, z + rz * (reach + u) + rx * v];
        // Footpaths stand a kerb above the road. The light lies on whichever is there, or it would hang over the tarmac
        // and wash across the foot of every tyre, or be buried under the pavement at a corner.
        for (const { v0, v1, cuts, road } of poolRows(half, (u, v) => { const p = P(u, v, 0); return streetCls(p[0], p[2], 0) >= 0; }))
          for (let n = 0; n + 1 < cuts.length; n++) {
            const a = cuts[n], b = cuts[n + 1], y = road[n] ? py - .095 : py, [ua, ub, va, vb] = [(a + half) / (half * 2), (b + half) / (half * 2), .5 - v1 / 26, .5 - v0 / 26];
            K.quad(L, [P(a, v1, y), P(b, v1, y), P(b, v0, y), P(a, v0, y)], [0, 1, 0], [ua, va, ub, va, ub, vb, ua, vb], LED);
          }
      }
      const service = !low && (!!frontage(x,z) || hash2(x,z)<.58);
      if (service && !bare) {
        K.obox(D,x,g+6.36,z,ux,uz,.22,.29,.19,tfC);
        for (let k=0;k<3;k++) K.obox(D,x+ux*.23,g+6.2+k*.11,z+uz*.23,ux,uz,.04,.023,.14,wireC);
      }
      if (!low && !bare) overhead(K, x, z, g, rx, rz, ux, uz, service);
      if (!prev || !poleClear(prev.x, prev.z)) continue;
      const fromY = groundAt(prev.x, prev.z) - GROUND + 8.31;
      const point = (t, offset = 0, drop = 0) => [
        THREE.MathUtils.lerp(prev.x - prev.uz * offset, x - uz * offset, t),
        THREE.MathUtils.lerp(fromY, g + 8.31, t) - drop - (3.6 + drop*.85) * t * (1 - t),
        THREE.MathUtils.lerp(prev.z + prev.ux * offset, z + ux * offset, t),
      ];
      const steps = Math.max(1, Math.ceil(Math.hypot(x - prev.x, z - prev.z) / 2));
      let wireClear = true;
      for (let i = 0; i <= steps && wireClear; i++) {
        const [px, py, pz] = point(i / steps);
        wireClear = airClear(px, py, pz, .9);
      }
      if (!wireClear) continue;
      // Lower communication cables follow the kerb, with separate sag and bridge clearance.
      const bundle = !low && (service || !!frontage(prev.x,prev.z));
      // the cable operators' lines are strung as each came along: no two hang alike
      for (const w of bundle ? [...wires, .11, -.13, .16, -.19, .07] : wires) {
        const drop = LOOSE[w] ? LOOSE[w] + (hash2(x + w * 9, z) - .5) * (Math.abs(w) > .15 || w === .07 ? .7 : 0) : 0;
        if (drop) {
          let free=true;
          for(let j=0;j<=steps && free;j++){
            const [px,py,pz]=point(j/steps,w,drop);
            free=airClear(px,py,pz,.9);
          }
          if(!free)continue;
        }
        const spans = low ? 4 : 8;
        for (let q = 0; q < spans; q++) {
          const [ax, ay, az] = point(q / spans, w, drop), [bx, by, bz] = point((q + 1) / spans, w, drop);
          const a = [ax, ay - wireHalfWidth, az], b = [bx, by - wireHalfWidth, bz];
          const c = [bx, by + wireHalfWidth, bz], d = [ax, ay + wireHalfWidth, az];
          K.quad(E, [a, b, c, d], [-uz, 0, ux], [0, 0, 0, 1, 1, 1, 1, 0], wireC);
        }
      }
    }
  };
  const near = [], poleAt = (x, z, reach) => {
    let best = null, bd = reach * reach;
    const i = Math.floor(x / TILE), j = Math.floor(z / TILE);
    near.length = 0;
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      if (Math.abs(x - (i + a + .5) * TILE) > TILE / 2 + reach || Math.abs(z - (j + c + .5) * TILE) > TILE / 2 + reach) continue;
      for (const p of poleRows.get((i + a) + ':' + (j + c)) || []) { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd && !party(p.x, p.z, null) && !nearGate(p.x, p.z)) { bd = d; best = p; } }
    }
    return best;
  };
  // The service line of a house: twisted cable from the nearest pole to the meter on the wall, never over the road.
  const serviceLine = (K, x, y, z, nx, nz) => {
    const p = poleAt(x + nx * 4, z + nz * 4, 13);
    if (!p || !poleClear(p.x, p.z) || (p.x - x) * nx + (p.z - z) * nz < .8 || streetCls((p.x + x) / 2, (p.z + z) / 2, .1) >= 0) return;
    const { D, E } = K.tile(), top = groundAt(p.x, p.z) - GROUND + 7.2, L = Math.hypot(p.x - x, p.z - z), px = (p.z - z) / L, pz = -(p.x - x) / L;
    if ([.2, .5, .8].some((t) => !airClear(x + (p.x - x) * t, y + (top - y) * t - .8, z + (p.z - z) * t, .9))) return;
    K.obox(D, x + nx * .09, y - .1, z + nz * .09, -nz, nx, .13, .19, .07, tfC);
    K.obox(D, x + nx * .05, y - 1.3, z + nz * .05, -nz, nx, .014, 1.05, .02, wireC);
    for (let c = 0; c < 2 + (hash2(x, z) > .5 ? 1 : 0); c++) for (let q = 0; q < 4; q++) {
      const at = (t) => [x + (p.x - x) * t + nx * .1 * (1 - t), y + (top - c * .22 - y) * t - (.5 + c * .38) * 4 * t * (1 - t) * .5, z + (p.z - z) * t + nz * .1 * (1 - t)];
      const a = at(q / 4), b = at((q + 1) / 4);
      K.quad(E, [[a[0], a[1] - wireHalfWidth, a[2]], [b[0], b[1] - wireHalfWidth, b[2]], [b[0], b[1] + wireHalfWidth, b[2]], [a[0], a[1] + wireHalfWidth, a[2]]], [px, 0, pz], [0, 0, 0, 1, 1, 1, 1, 0], wireC);
    }
  };
  const blocked = (x, z, r) => party(x, z, null) || party(x + r, z, null) || party(x - r, z, null) || party(x, z + r, null) || party(x, z - r, null);
  const clutter = low ? null : streetClutter({ streets, groundAt, streetCls, blocked, reserved, clearRoadVolume, occupied: (x, z, r) => !!poleBeside(x, z, r + .15) || !!api.occupied?.(x, z, r), tile: TILE, ground: GROUND });
  // A tile is built as a job that can stop after any house and carry on next frame: the houses, then the
  // poles, then one geometry per step. Prepare the completed meshes offscreen and publish
  // the whole tile together so a moving camera never sees walls or roofs partially drawn.
  const K = new PolyKit();
  const PARTS = ['W', 'D', 'Y', 'G', 'S', 'E', 'O', 'L'], CLOSE = 55;   // how far from its quarter of a tile the small stuff of the yards is drawn
  const last = new THREE.Vector3(Infinity, 0, Infinity);   // where the camera was when the tiles were last looked through
  const closeBy = ({ x, z }) => Math.hypot(Math.max(0, Math.abs(x - last.x) - TILE / 4), Math.max(0, Math.abs(z - last.z) - TILE / 4)) < CLOSE;
  // Pots, weeds and litter are many triangles and nothing from afar: one mesh for each quarter of the tile, over the
  // same vertices.
  const yardsFor = (T, t) => {
    if (T.Y.empty) return [];
    const all = T.Y.geometry(), P = all.attributes.position.array, index = all.index.array, parts = [[], [], [], []];
    for (let i = 0; i < index.length; i += 3) { const v = index[i] * 3; parts[(P[v] > t.x ? 2 : 0) + (P[v + 2] > t.z ? 1 : 0)].push(index[i], index[i + 1], index[i + 2]); }
    return parts.map((list, k) => {
      if (!list.length) return null;
      const g = new THREE.BufferGeometry(), box = g.boundingBox = new THREE.Box3(), p = new THREE.Vector3();
      for (const name in all.attributes) g.setAttribute(name, all.attributes[name]);
      g.setIndex(new THREE.BufferAttribute(new index.constructor(list), 1));
      for (const v of list) box.expandByPoint(p.fromArray(P, v * 3));   // of its own triangles, not of the shared vertices
      g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, trimMat);
      m.receiveShadow = true; m.castShadow = !low; m.matrixAutoUpdate = false; m.name = 'houses ' + t.k;
      m.userData.yard = { x: t.x + (k & 2 ? 1 : -1) * TILE / 4, z: t.z + (k & 1 ? 1 : -1) * TILE / 4 };
      m.visible = closeBy(m.userData.yard);
      return m;
    }).filter(Boolean);
  };
  const meshFor = (T, part) => {
    const B = T[part];
    if (B.empty || (part === 'G' && low)) return null;
    const m = new THREE.Mesh(B.geometry(), part === 'W' ? wallMat : part === 'D' ? trimMat : part === 'G' ? grillMat : part === 'S' ? signMat : part === 'L' ? poolMat : part === 'E' ? wireMat : aoMat);
    if (part === 'W') { m.receiveShadow = true; m.castShadow = !low && extraShadow; }
    else if (part === 'D') { m.receiveShadow = true; m.castShadow = !low; }
    else if (part === 'S') m.receiveShadow = true;
    else if (part === 'O') m.renderOrder = 1;
    else if (part === 'L') m.renderOrder = 2;
    if (B.cells) drawInView(m, B.cells);
    m.geometry.computeBoundingBox();
    m.matrixAutoUpdate = false; m.name = 'houses ' + K.job.t.k;
    return m;
  };
  // works on the current job until `until` (ms timestamp); true once the tile's meshes all exist
  const work = (until) => {
    const J = K.job, t = J.t;
    K.T = J.T;
    while (J.i < t.list.length) {
      const b = t.list[J.i++];
      K.ground = GROUND + (b.groundRise || 0);
      polyHouse(K, b, { low, streetCls, reserved: (x, z, r) => !!reserved?.(x, z, r), occupied: (x, z, r) => !!api.occupied?.(x, z, r), serviceLine, frontage, pole: poleBeside, role: role(b), party: (x, z) => party(x, z, b), groundAt });
      K.ground = GROUND;
      if (performance.now() > until) { J.T = K.T; K.T = null; return false; }
    }
    // The yards after the walls, one side of a house at a time: each asks the world what already stands there.
    for (const list = K.T?.yards || []; J.y < list.length;) {
      const [ground, ...yard] = list[J.y++];
      K.ground = ground; yardLife(K, ...yard); K.ground = GROUND;
      if (performance.now() > until) { J.T = K.T; K.T = null; return false; }
    }
    if (!low && !J.scrubbed) {
      J.scrub ||= plotScrub(K, { streetCls, groundAt, party: (x, z) => party(x, z, null), pole: poleBeside, reserved: (x, z, r) => !!reserved?.(x, z, r), occupied: (x, z, r) => !!api.occupied?.(x, z, r) }, t.x - TILE / 2, t.z - TILE / 2, TILE);
      do { J.scrubbed = J.scrub.next().done; if (performance.now() > until) { J.T = K.T; K.T = null; return false; } } while (!J.scrubbed);
    }
    if (!J.poles) { poles(K, t.k); J.poles = true; J.T = K.T; if (performance.now() > until) { K.T = null; return false; } }
    if (clutter && !J.cluttered) {
      J.clutter ||= clutter(K, Math.floor(t.x / TILE), Math.floor(t.z / TILE));
      J.from ??= K.tile().Y.P.length;
      do { J.cluttered = J.clutter.next().done; J.T = K.T; J.from = heapsIn(K.T, J.from); if (performance.now() > until) { K.T = null; return false; } } while (!J.cluttered);
    }
    J.T = K.T; K.T = null;
    while (J.p < PARTS.length) {
      const B = J.T?.[PARTS[J.p]];
      if (B?.prepare && !B.empty && !B.prepare(until)) return false;
      if (J.T && PARTS[J.p] === 'Y') J.out.push(...t.yard = yardsFor(J.T, t));
      else if (J.T) { const m = meshFor(J.T, PARTS[J.p]); if (m) J.out.push(m); }
      J.p++;
      if (J.p < PARTS.length && performance.now() > until) return false;
    }
    return true;
  };
  // Sweepings, tied bags and sand lie low and stop no wheel. People on foot go round them, or their shoes are in the
  // heap: a box for each of them out of the points that the last stretch of street has just added. Returns where it ends.
  const heapsIn = (T, from) => {
    const { a, length } = T.Y.P, groups = [], floors = new Map();
    for (let i = from; i < length; i += 3) {
      const x = a[i], z = a[i + 2], cell = Math.round(x * 2) * 1e5 + Math.round(z * 2);
      if (!floors.has(cell)) floors.set(cell, groundAt(x, z) + pavingAt(x, z));
      const h = a[i + 1] - floors.get(cell); if (h < .05) continue;
      let g = groups.find((o) => x > o.x0 - .6 && x < o.x1 + .6 && z > o.z0 - .6 && z < o.z1 + .6);
      if (!g) groups.push(g = { x0: x, x1: x, z0: z, z1: z, top: h, y: floors.get(cell) });
      g.x0 = Math.min(g.x0, x); g.x1 = Math.max(g.x1, x); g.z0 = Math.min(g.z0, z); g.z1 = Math.max(g.z1, z); g.top = Math.max(g.top, h);
    }
    // what stands higher (a bin, a post, a stall) has a wall of its own
    for (const g of groups) if (g.top < .75 && Math.max(g.x1 - g.x0, g.z1 - g.z0) < 3.2 && Math.min(g.x1 - g.x0, g.z1 - g.z0) > .25)
      T.heaps.push([(g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2, (g.x1 - g.x0) / 2, (g.z1 - g.z0) / 2, 0, g.y, g.top]);
    return length;
  };
  const show = [];   // completed tiles awaiting their offscreen uploads
  // Goods and brick stacks are solid only while their tile is on show.
  // Within a few steps of a house or a busy street the ground is trodden bare (ground-pbr.js draws it).
  const tread = (t) => {
    const own = [];
    for (let i = Math.floor((t.x - TILE / 2 - 14) / G); i <= Math.floor((t.x + TILE / 2 + 14) / G); i++) for (let j = Math.floor((t.z - TILE / 2 - 14) / G); j <= Math.floor((t.z + TILE / 2 + 14) / G); j++) own.push(...grid.get(gk(i, j)) || []);
    const near = [...new Set(own)].filter((b) => b.bb);
    treadTown(t.x - TILE / 2, t.z - TILE / 2, TILE, (x, z) => {
      let d = 14;
      for (const { bb } of near) d = Math.min(d, Math.hypot(Math.max(bb[0] - x, x - bb[2], 0), Math.max(bb[1] - z, z - bb[3], 0)));
      const byHouse = 1 - Math.max(0, d - 4) / 10, cls = streetCls(x, z, 5);
      return Math.max(byHouse, cls >= 0 && cls <= 3 ? .85 : cls === 4 ? .6 : 0) * (reserved?.(x, z, 0) ? 0 : 1);
    });
  };
  // The steps drawn before a front door bear whoever goes up them. Shoes sank into them while they were only a picture.
  // The cement round a house (house-yard.js) is a few centimetres of the same: a pad { pad, x, z, ux, uz, nx, nz, hu, hv, y0, y1, y2, y3 }.
  const steps = new Map(), STEP_CELL = 4, stepKey = (x, z) => Math.floor(x / STEP_CELL) * 1e5 + Math.floor(z / STEP_CELL);
  const eachStepCell = (s, fn) => {
    if (!s.pad) { for (const a of [-1, 1]) for (const b of [-1, 1]) fn(stepKey(s[0] + a * 1.6, s[1] + b * 1.6)); return; }
    const rx = Math.abs(s.ux) * s.hu + Math.abs(s.uz) * s.hv, rz = Math.abs(s.uz) * s.hu + Math.abs(s.ux) * s.hv;
    for (let i = Math.floor((s.x - rx) / STEP_CELL); i <= Math.floor((s.x + rx) / STEP_CELL); i++) for (let j = Math.floor((s.z - rz) / STEP_CELL); j <= Math.floor((s.z + rz) / STEP_CELL); j++) fn(i * 1e5 + j);
  };
  const layStep = (s) => eachStepCell(s, (k) => { const list = steps.get(k); if (!list) steps.set(k, [s]); else if (!list.includes(s)) list.push(s); });
  const liftStep = (s) => eachStepCell(s, (k) => { const list = steps.get(k)?.filter((o) => o !== s); if (list?.length) steps.set(k, list); else steps.delete(k); });
  const stepAt = (x, z) => {
    let top = null;
    for (const s of steps.get(stepKey(x, z)) || []) {
      if (s.pad) {
        const dx = x - s.x, dz = z - s.z, u = ((dx * s.ux + dz * s.uz) / s.hu + 1) / 2, v = ((dx * s.nx + dz * s.nz) / s.hv + 1) / 2;
        // the two triangles it is drawn with
        if (u >= 0 && u <= 1 && v >= 0 && v <= 1) top = Math.max(top ?? -1e9, u > v ? s.y0 + (s.y1 - s.y0) * u + (s.y2 - s.y1) * v : s.y0 + (s.y3 - s.y0) * v + (s.y2 - s.y3) * u);
        continue;
      }
      const [sx, sz, ux, uz, nx, nz, half, base] = s;
      const u = Math.abs((x - sx) * ux + (z - sz) * uz), v = (x - sx) * nx + (z - sz) * nz;
      if (v < -.05) continue;
      for (let j = 2; j >= 0; j--) if (v < .59 - j * .18 && u < half - j * .035) { top = Math.max(top ?? -1e9, base + .168 * (j + 1)); break; }
    }
    return top;
  };
  const solidify = (t) => { tread(t); t.treads?.forEach(layStep); t.pads?.forEach(layStep); t.solid = (t.solids || []).map((o) => api.addSolid?.(...o)).filter(Boolean); t.heaped = (t.heaps || []).map((o) => api.addHeap?.(...o)).filter(Boolean); };
  const begin = (t) => { K.job = { t, i: 0, y: 0, poles: false, p: 0, T: null, out: [] }; };
  const publish = mesh => {
    scene.tileBounds?.add(mesh);
    scene.add(mesh);
  };
  const drop = (t) => {
    for (const m of t.meshes) { scene.tileBounds?.remove(m); scene.remove(m); m.geometry.dispose(); }
    t.meshes = t.yard = null;
    if (t.solid?.length) api.removeSolids?.(t.solid);
    if (t.heaped?.length) api.removeHeaps?.(t.heaped);
    t.heaped = null;
    if (t.solid) { t.treads?.forEach(liftStep); t.pads?.forEach(liftStep); }
    treadTown(t.x - TILE / 2, t.z - TILE / 2, TILE, null);
    t.solid = null;
    for (let i = show.length - 1; i >= 0; i--) if (show[i].tile === t) show.splice(i, 1);
  };
  const list = [...tiles.values()];
  const pending = [];
  let cursor = 0;
  const stats = { built: 0, live: 0 };
  const BUDGET = 2.5;   // ms of house building per frame
  // One speck in every material: the first houses are only built later, their shaders can be translated before that.
  const examples = new THREE.Group();
  for (const material of [wallMat, detailMat, trimMat, grillMat, signMat, wireMat, aoMat, poolMat]) {
    const speck = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', material === aoMat ? 4 : 3]]) speck.setAttribute(name, new THREE.BufferAttribute(new Float32Array(size * 3), size));
    const mesh = new THREE.Mesh(speck, material); mesh.receiveShadow = material !== aoMat && material !== wireMat && material !== poolMat; examples.add(mesh);
  }
  const api = {
    stats, examples, tiles: list, plaster: detailMat, poleNear: poleBeside,
    stepAt,
    rush: 0,   // behind the loading screen or the travel shade: ms of building per frame
    // metres to the nearest block whose houses are still to come (from the last update)
    get missing() {
      const at = (tile) => (tile ? Math.hypot(tile.x - last.x, tile.z - last.z) - TILE * .5 : Infinity);
      return Math.min(at(K.job?.t), at(pending[cursor]?.[1]), at(show[0]?.tile));
    },
    addBuildings(records) {
      const touched = new Set(records.map(insert));
      for (const b of records) polesUnder(b, touched);
      for (const tile of touched) {
        if (!tile) continue;
        if (tile.meshes) { drop(tile); stats.live--; }
        if (K.job?.t === tile) { for (const m of K.job.out) m.geometry.dispose(); K.job = null; }
      }
      list.length = 0;
      for (const tile of tiles.values()) list.push(tile);
      last.x = Infinity;
    },
    removeBuildings(records) {
      const removed = new Set(records), affected = new Set();
      for (const b of records) {
        if (!b.bb) continue;
        const [cx, cz] = centroid(b.pts);
        affected.add(Math.floor(cx / TILE) + ':' + Math.floor(cz / TILE));
        const [x0,z0,x1,z1] = b.bb;
        for (let i = Math.floor(x0/G); i <= Math.floor(x1/G); i++) for (let j = Math.floor(z0/G); j <= Math.floor(z1/G); j++) {
          const k = gk(i,j), cell = grid.get(k);
          if (!cell) continue;
          const at = cell.indexOf(b);
          if (at >= 0) cell.splice(at,1);
          if (!cell.length) grid.delete(k);
        }
      }
      for (const key of affected) {
        const tile = tiles.get(key);
        if (tile.meshes) { drop(tile); stats.live--; }
        if (K.job?.t === tile) { for (const m of K.job.out) m.geometry.dispose(); K.job = null; }
        tile.list = tile.list.filter(b => !removed.has(b));
        if (!tile.list.length && !poleRows.has(key)) tiles.delete(key);
      }
      list.length = 0;
      for (const tile of tiles.values()) list.push(tile);
      last.x = Infinity;
    },
    update(cam, force = false) {
      if (force || (cam.x - last.x) ** 2 + (cam.z - last.z) ** 2 > 9) {
        last.copy(cam); pending.length = 0; cursor = 0;
        for (const tile of list) {
          const distance = Math.hypot(tile.x - cam.x, tile.z - cam.z);
          for (const m of tile.yard || []) m.visible = closeBy(m.userData.yard);
          if (tile.meshes && distance > DROP) { drop(tile); stats.live--; }
          else if (!tile.meshes && distance < RANGE + TILE * 0.7 && tile !== K.job?.t) pending.push([distance, tile]);
        }
        pending.sort((a, b) => a[0] - b[0]);
        // a half-built tile that has fallen out of range is abandoned
        if (K.job && Math.hypot(K.job.t.x - cam.x, K.job.t.z - cam.z) > DROP) K.job = null;
      }
      const start = performance.now();
      if (force) {
        for (const entry of show) { solidify(entry.tile); for (const mesh of entry.tile.meshes) publish(mesh); }
        show.length = 0;
      } else while (show.length) {
        const entry = show[0], meshes = entry.tile.meshes;
        if (this.prewarm && entry.uploaded < meshes.length) {
          const mesh = meshes[entry.uploaded++], shown = mesh.material.visible;
          mesh.material.visible = true;   // by day the lamp pools are off, but their shader must be ready for dusk
          this.prewarm(mesh); mesh.material.visible = shown;
        }
        if (!this.prewarm || entry.uploaded === meshes.length) {
          show.shift(); solidify(entry.tile);
          for (const mesh of meshes) publish(mesh);
        }
        if (!this.rush || performance.now() - start > 12) break;
      }
      // A house missing next to the player (after a jump, or at speed) is worth more of the frame than one at the horizon.
      const next = K.job?.t || pending[cursor]?.[1], beside = next && Math.hypot(next.x - cam.x, next.z - cam.z) < TILE * 1.6;
      // A district or a street tile has just taken its share of this very frame: only a little on top of it.
      const share = stats.live < 5 || beside ? 6.0 : BUDGET;
      const until = force ? Infinity : start + (this.rush || (frameBudget.busy ? Math.min(1.5, share) : share));
      while (K.job || cursor < pending.length) {
        if (!K.job) begin(pending[cursor++][1]);
        if (!work(until)) break;
        const t = K.job.t, out = K.job.out; t.solids = K.job.T?.solids; t.treads = K.job.T?.treads; t.pads = K.job.T?.pads; t.heaps = K.job.T?.heaps; K.job = null;
        t.meshes = out; stats.built++; stats.live++;
        if (force) { solidify(t); for (const m of out) publish(m); }
        else show.push({ tile: t, uploaded: 0 });
        if (performance.now() > until) break;
      }
      if (!force) stats.maxMs = Math.max(stats.maxMs || 0, Math.round(performance.now() - start));
    },
  };
  return api;
}
