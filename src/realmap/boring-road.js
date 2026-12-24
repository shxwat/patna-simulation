// Boring Road (J.P.N. Path) dressing: the landmark models on their plots (boring-road-plots.js), the street kit along
// the road (unipole hoardings, stacked shop signs, traffic police booths, food carts at the chauraha), shop boards and
// coaching banners on the buildings that front the road, and the Lohia Path Chakra gantries and monument at Hartali
// Mor. Every piece comes from assets/models/boring-road/boring-road.glb (tools/assets/build-boring-road.mjs).
import * as THREE from 'three';
import { gltfLoader } from '../core/asset-cache.js';
import { STREET_WIDTHS, FOOTPATH } from './network.js';
import { SpatialGrid } from './city.js';
import { BORING_PLOTS } from './boring-road-plots.js';
import { renameKitSigns } from './sign-art.js';
import { boringChauraha } from './boring-chauraha.js';

const URL_GLB = new URL('../../assets/models/boring-road/boring-road.glb', import.meta.url).href;
const ROAD = /^boring road$/i;
// Other bazaar streets carry the same kind of flex boards, limited to the ordinary (invented) shops.
const BAZAAR = /^(fraser|dak ?bung|east |west |boring|bailey|ashok|kankarbagh|exhibition|rajendra|station road|nala road|bhootnath|buddha)/i;
const VSIGNS = ['vsign_a', 'vsign_b', 'vsign_c', 'vsign_d', 'vsign_e'];
const UNIPOLES = ['unipole_khan', 'unipole_pw', 'unipole_cc', 'unipole_planet', 'unipole_realty', 'unipole_hospital', 'unipole_mobile', 'unipole_jewel'];
// emissive response at night: backlit flex and lit rooms; daytime stays unlit so the paint reads as printed
const GLOW = { sign_lit: [0, 1.5, 0xffffff], window_lit: [0, .85, 0xffd9a0], lamp: [.1, 2.2, 0xffe2a8] };

function corridor(streets, name = ROAD) {
  const segs = [];
  for (const s of streets || []) {
    if (!name.test(s.name || '') || s.br || (name !== ROAD && (s.cls > 2 || /flyover|underpass/i.test(s.name)))) continue;
    const cls = Math.min(s.cls ?? 1, STREET_WIDTHS.length - 1);
    for (let i = 1; i < s.pts.length; i++) {
      const [ax, az] = s.pts[i - 1], [bx, bz] = s.pts[i], len = Math.hypot(bx - ax, bz - az);
      if (len > .5) segs.push({ ax, az, bx, bz, len, tx: (bx - ax) / len, tz: (bz - az) / len, cls, own: ROAD.test(s.name) });
    }
  }
  return segs;
}

// Sign and booth queries only visit the corridor and its footpaths. Filter
// once, retaining the 40 m search margin used by the exact segment test.
function crossingSegments(streets, segs) {
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const s of segs) {
    const pad = 41 + STREET_WIDTHS[s.cls] / 2 + FOOTPATH[s.cls];
    left = Math.min(left, Math.min(s.ax, s.bx) - pad);
    right = Math.max(right, Math.max(s.ax, s.bx) + pad);
    bottom = Math.min(bottom, Math.min(s.az, s.bz) - pad);
    top = Math.max(top, Math.max(s.az, s.bz) + pad);
  }
  const nearby = [];
  for (const s of streets) {
    if (s.br || (s.cls ?? 9) > 3 || ROAD.test(s.name || '')) continue;
    for (let i = 1; i < s.pts.length; i++) {
      const [ax, az] = s.pts[i - 1], [bx, bz] = s.pts[i];
      if (Math.min(ax, bx) > right || Math.max(ax, bx) < left ||
          Math.min(az, bz) > top || Math.max(az, bz) < bottom) continue;
      nearby.push({ ax, az, bx, bz });
    }
  }
  return nearby;
}

function crossDistance(crossings, x, z) {
  let best = Infinity;
  for (const {ax, az, bx, bz} of crossings) {
    if (Math.min(ax, bx) - 40 > x || Math.max(ax, bx) + 40 < x || Math.min(az, bz) - 40 > z || Math.max(az, bz) + 40 < z) continue;
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
  }
  return best;
}

export function boringRoad(scene, W, terrain, { low = false } = {}) {
  const segs = corridor(W.streets);
  if (!segs.length) return 0;
  boringChauraha(scene, W, terrain, { low });
  const crossings = crossingSegments(W.streets, segs);
  const groundAt = (x, z) => terrain.at(x, z);
  const nearPlot = (x, z, pad) => BORING_PLOTS.some(P => Math.hypot(x - P.x, z - P.z) < Math.max(P.w, P.d) / 2 + pad);
  // Register collisions only after the corresponding asset has loaded.
  const solids = [];
  const solid = (...args) => solids.push(args);
  for (const P of BORING_PLOTS) {
    if (P.id.endsWith('_gate')) {
      // Closed railings, pillars and the two 30 m boundary wings.
      const base = groundAt(P.x, P.z) - .05;
      solid(P.x, P.z, 4.5, .06, P.yaw, base, 2.8);
      for (const side of [-1, 1]) {
        const segment = (d, hw, hl, h) => solid(P.x + Math.cos(P.yaw)*side*d,
          P.z - Math.sin(P.yaw)*side*d, hw, hl, P.yaw, base, h);
        segment(5.1, .8, .8, 7.6);
        segment(6.9, .35, .4, 3.4);
        segment(18.625, 11.375, .25, 2.6);
      }
    } else if (P.clear) solid(P.x, P.z, P.w / 2, P.d / 2, P.yaw, groundAt(P.x, P.z), P.h);
  }
  // street kit placements: [node, x, z, yaw]
  const kit = [];
  let walked = 0, n = 0;
  for (const sg of segs) {
    const kerb = STREET_WIDTHS[sg.cls] / 2, back = kerb + FOOTPATH[sg.cls] - .4;
    for (let s = (38 - walked % 38) % 38; s < sg.len; s += 38) {
      const side = n % 2 ? 1 : -1, cx = sg.ax + sg.tx * s, cz = sg.az + sg.tz * s;
      const nx = sg.tz * side, nz = -sg.tx * side;   // normal pointing to this side's footpath
      const x = cx + nx * back, z = cz + nz * back, yaw = Math.atan2(-nx, -nz);   // boards face the road
      n++;
      if (nearPlot(x, z, 6) || crossDistance(crossings, x, z) < 12) continue;
      if (n % 3 === 0) {
        // unipoles stand a little further back, square to the traffic so both faces read
        kit.push([UNIPOLES[(n / 3 | 0) % UNIPOLES.length], cx + nx * (back + 1.2), cz + nz * (back + 1.2), Math.atan2(sg.tx, sg.tz) + (side > 0 ? 0 : Math.PI)]);
        solid(cx + nx * (back + 1.2), cz + nz * (back + 1.2), .45, .45, 0);
      } else kit.push([VSIGNS[n % VSIGNS.length], x, z, yaw]);
    }
    walked += sg.len;
  }
  // traffic booths at the crossings of Boring Road with the main cross streets (one per crossing, on a corner)
  const booths = [];
  for (const sg of segs) {
    for (let s = 0; s < sg.len; s += 6) {
      const x = sg.ax + sg.tx * s, z = sg.az + sg.tz * s;
      if (crossDistance(crossings, x, z) > 2.5 || booths.some(b => Math.hypot(b[0] - x, b[1] - z) < 120)) continue;
      booths.push([x, z, sg]);
    }
  }
  for (const [x, z, sg] of booths) {
    const off = STREET_WIDTHS[sg.cls] / 2 + 1.4, bx = x + sg.tz * off + sg.tx * 9, bz = z - sg.tx * off + sg.tz * 9;
    kit.push(['police_booth', bx, bz, Math.atan2(-sg.tz, sg.tx)]);
    solid(bx, bz, .9, .9, 0);
  }
  // food carts on the kerb in front of Harilal's and G V Mall
  for (const id of ['harilals', 'gv_mall', 'nath_tower']) {
    const P = BORING_PLOTS.find(p => p.id === id);
    let best = null, bd = Infinity;
    for (const sg of segs) {
      const t = Math.max(0, Math.min(sg.len, (P.x - sg.ax) * sg.tx + (P.z - sg.az) * sg.tz));
      const x = sg.ax + sg.tx * t, z = sg.az + sg.tz * t, d = Math.hypot(P.x - x, P.z - z);
      if (d < bd) { bd = d; best = { x, z, sg }; }
    }
    if (!best || bd > 60) continue;
    const { sg } = best, side = Math.sign((P.x - best.x) * sg.tz - (P.z - best.z) * sg.tx) || 1;
    const nx = sg.tz * side, nz = -sg.tx * side, off = STREET_WIDTHS[sg.cls] / 2 + 1.3;
    ['cart_momo', 'cart_litti', 'cart_chai'].forEach((cart, i) => {
      const x = best.x + nx * off + sg.tx * (i - 1) * 3.4, z = best.z + nz * off + sg.tz * (i - 1) * 3.4;
      kit.push([cart, x, z, Math.atan2(-nx, -nz)]);
      solid(x, z, 1.1, .7, Math.atan2(-nx, -nz));
    });
  }

  lohiaPathChakra(W, kit, solid);
  const frontage = frontageBoards(scene, W, terrain, corridor(W.streets, BAZAAR), W.nightSet);

  gltfLoader.loadAsync(URL_GLB).then(({ scene: root }) => {
    for (const args of solids) W.addOBB(...args);
    const glowing = new Set();
    let signs = null;
    root.traverse(o => { if (o.isMesh && o.material.name === 'sign_lit') o.material.map = signs ||= renameKitSigns(o.material.map, root.userData.signRects || {}); });
    root.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material, g = GLOW[m.name];
      o.castShadow = !/^(sign_lit|glass|lamp)/.test(m.name);
      o.receiveShadow = true;
      if (m.map) m.map.anisotropy = low ? 2 : 8;
      if (m.envMapIntensity !== undefined) m.envMapIntensity = .78;
      if (g && !glowing.has(m)) {
        glowing.add(m);
        m.emissive = new THREE.Color(g[2]);
        if (m.name === 'sign_lit') m.emissiveMap = m.map;   // window_lit brings its own pane-only glow map
        m.emissiveIntensity = g[0];
        W.nightSet.push(night => { m.emissiveIntensity = g[0] + (g[1] - g[0]) * night; });
      }
    });
    const node = (id) => root.getObjectByName(id);
    // landmarks: one copy each
    for (const P of BORING_PLOTS) {
      const src = node(P.id);
      if (!src) continue;
      const model = src.clone();
      model.position.set(P.x, groundAt(P.x, P.z) - .05, P.z);
      model.rotation.set(0, P.yaw, 0);
      model.name = P.n;
      scene.add(model);
    }
    // kit: InstancedMesh per item mesh per 400 m block
    const blocks = new Map(), o = new THREE.Object3D();
    for (const [id, x, z, yaw, sx = 1] of kit) {
      const key = id + '|' + Math.floor(x / 400) + ':' + Math.floor(z / 400);
      if (!blocks.has(key)) blocks.set(key, { id, list: [] });
      blocks.get(key).list.push([x, groundAt(x, z), z, yaw, sx]);
    }
    for (const { id, list } of blocks.values()) {
      const src = node(id);
      if (!src) continue;
      src.updateMatrixWorld(true);
      src.traverse(mesh => {
        if (!mesh.isMesh) return;
        const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length);
        list.forEach(([x, y, z, yaw, sx], i) => {
          o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.set(sx, 1, 1); o.updateMatrix();
          im.setMatrixAt(i, o.matrix.multiply(mesh.matrixWorld));
        });
        im.castShadow = mesh.castShadow; im.receiveShadow = true;
        im.computeBoundingSphere();
        im.name = 'Boring Road ' + id;
        scene.add(im);
      });
    }
    frontage.ready(node('flex_board'), root.userData.signRects || {});
  }).catch(error => console.warn('[Boring Road] dressing unavailable', error));
  return kit.length + BORING_PLOTS.length;
}

// --------------------------------------------------------------------------------------------------------------
// Lohia Path Chakra at Hartali Mor. The interchange decks are the mapped flyovers (assets/osm/city/bridges.json:
// Serpentine Road Flyover 1198565248, Bailey Road Flyover 1272593831-33, link 1304383459); this adds what names it:
// green direction gantries over the ground approaches and the chakra monument on open ground by the junction.
const HARTALI = { x: -1460, z: -2200 };
const APPROACHES = [
  [/^bailey road$/i, ['gantry_bailey', 'gantry_boring']],
  [/^serpentine road$/i, ['gantry_court']],
  [/^(kautilya marg|patna high court road|high court road)$/i, ['gantry_court']],
];
function lohiaPathChakra(W, kit, solid) {
  const used = new Map(), placed = [];
  for (const s of W.streets || []) {
    if (s.br || /flyover/i.test(s.name || '')) continue;
    const rule = APPROACHES.find(([re]) => re.test(s.name || ''));
    if (!rule) continue;
    const ids = rule[1], k = used.get(rule) || 0;
    if (k >= ids.length) continue;
    const p = s.pts;
    for (let i = 1; i < p.length; i++) {
      const [ax, az] = p[i - 1], [bx, bz] = p[i], L = Math.hypot(bx - ax, bz - az);
      if (L < 4) continue;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, d = Math.hypot(mx - HARTALI.x, mz - HARTALI.z);
      if (d < 110 || d > 340 || placed.some(q => Math.hypot(q[0] - mx, q[1] - mz) < 120)) continue;
      // face traffic heading into the junction: the drawn direction may point either way along the street
      let tx = (bx - ax) / L, tz = (bz - az) / L;
      if (tx * (HARTALI.x - mx) + tz * (HARTALI.z - mz) < 0) { tx = -tx; tz = -tz; }
      if (W.overheadAt?.(mx, mz) != null) continue;
      const cls = Math.min(s.cls ?? 1, STREET_WIDTHS.length - 1), w = STREET_WIDTHS[cls];
      // a one-way carriageway is spanned whole; a two-way road only on its inbound (left-hand) side
      const span = (s.ow ? w : w / 2) + 2, shift = s.ow ? 0 : w / 4 + .5;
      const lx = -tz, lz = tx;   // left of travel
      const cx = mx + lx * shift, cz = mz + lz * shift;
      kit.push([ids[k], cx, cz, Math.atan2(-tx, -tz), span / 14]);
      for (const sgn of [-1, 1]) solid(cx + lx * sgn * span / 2, cz + lz * sgn * span / 2, .4, .4, 0);
      placed.push([mx, mz]); used.set(rule, k + 1);
      break;
    }
  }
  // the monument: the nearest open, road-free spot to the junction centre, clear of the decks above
  for (let r = 20; r < 140; r += 8) {
    let found = null;
    for (let a = 0; a < Math.PI * 2 && !found; a += Math.PI / 12) {
      const x = HARTALI.x + Math.cos(a) * r, z = HARTALI.z + Math.sin(a) * r;
      const clear = [[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([dx, dz]) => W.offRoad?.(x + dx, z + dz) !== false && W.overheadAt?.(x + dx, z + dz) == null);
      if (clear) found = [x, z];
    }
    if (found) {
      const [x, z] = found;
      kit.push(['chakra_monument', x, z, Math.atan2(HARTALI.x - x, HARTALI.z - z)]);
      solid(x, z, 3, 2, Math.atan2(HARTALI.x - x, HARTALI.z - z));
      break;
    }
  }
  return placed.length;
}

// --------------------------------------------------------------------------------------------------------------
// Coaching banners across the first floors of the taller blocks that front the bazaar streets (the shop boards below
// them belong to the near house tiles, shop-front.js). Streamed tiles hand over their footprints. One InstancedMesh per tile: a per-instance atlas rect picks each board's artwork.
const PLINTH = .45, FH = 3.1;
const BANNERS = ['h_khan', 'h_pw', 'h_cc', 'h_planet', 'h_mobile', 'h_jewel', 'h_hospital'];
// The upper floors of Boring Road and its chauraha are let to coaching rooms, clinics and tailors, each with its own flex.
const TENANTS = ['s_stationery', 's_pw', 's_medical', 's_khan', 's_tailor', 's_cc', 's_mobile', 's_planet', 's_eduteria', 's_union', 's_vimal', 's_hdfc', 's_jyoti', 's_sevika', 's_quality', 's_underground'];
const nearChauraha = (x, z) => Math.hypot(x + 828, z + 2121) < 150;
const COMMON_BANNERS = ['h_mobile', 'h_jewel', 'h_hospital'];
const hash = (x, z) => { const h = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return h - Math.floor(h); };

function frontageBoards(scene, W, terrain, segs, nightSet) {
  let source = null, rects = null, faceMat = null, frameMat = null, faceGeo = null, frameGeo = null;
  const pending = new Map();
  const grid = new SpatialGrid(60), found = new Set();
  for (const sg of segs) grid.addBox(Math.min(sg.ax, sg.bx) - 30, Math.min(sg.az, sg.bz) - 30, Math.max(sg.ax, sg.bx) + 30, Math.max(sg.az, sg.bz) + 30, sg);
  const near = (x, z) => {
    let best = null, bd = Infinity;
    found.clear();
    for (const sg of grid.around(x, z, 0, found)) {
      const t = Math.max(0, Math.min(sg.len, (x - sg.ax) * sg.tx + (z - sg.az) * sg.tz));
      const px = sg.ax + sg.tx * t, pz = sg.az + sg.tz * t, d = Math.hypot(x - px, z - pz);
      if (d < bd) { bd = d; best = { sg, d, px, pz }; }
    }
    return best;
  };

  function build(tile, records) {
    const boards = [], arms = [];   // [x, y, z, yaw, w, h, rect]
    for (const b of records || []) {
      const p = b.pts;
      if (!p?.length || !near(p[0][0], p[0][1])) continue;
      const floors = b.spec?.floors ?? Math.max(1, Math.round(((b.h || 4) - PLINTH) / FH));
      if (BORING_PLOTS.some(P => P.clear && Math.hypot(p[0][0] - P.x, p[0][1] - P.z) < P.clear + 6)) continue;
      for (let i = 0; i < p.length; i++) {
        const [ax, az] = p[i], [bx, bz] = p[(i + 1) % p.length], L = Math.hypot(bx - ax, bz - az);
        if (L < 3.4) continue;
        const ex = (bx - ax) / L, ez = (bz - az) / L, mx = (ax + bx) / 2, mz = (az + bz) / 2;
        const r = near(mx, mz);
        if (!r) continue;
        const busy = r.sg.own || nearChauraha(mx, mz);
        if (Math.abs(ex * r.sg.tx + ez * r.sg.tz) < (busy ? .86 : .93)) continue;   // parallel to the road
        const reach = STREET_WIDTHS[r.sg.cls] / 2 + FOOTPATH[r.sg.cls] + (busy ? 11 : 4.5);
        if (r.d > reach) continue;
        let nx = -ez, nz = ex;   // outward normal: toward the road
        if (nx * (r.px - mx) + nz * (r.pz - mz) < 0) { nx = -nx; nz = -nz; }
        const yaw = Math.atan2(nx, nz), ground = terrain.at(mx, mz);
        const out = 1.14;
        // Hung clear of the window shades, coolers and balconies on steel arms back to the wall.
        const hang = (u, y, w, h, id, rows) => {
          const x = mx + ex * u, z = mz + ez * u;
          boards.push([x + nx * out, y, z + nz * out, yaw, w, h, rects[id]]);
          for (const a of rows ? [-.42, 0, .42] : [-.4, .4]) for (const v of rows ? [-.2, .2] : [0])
            arms.push([x + ex * w * a + nx * out / 2, y + w * v, z + ez * w * a + nz * out / 2, yaw + Math.PI / 2, out, .07]);
        };
        let banner = 0;
        if (floors >= 3 && L >= 7 && hash(mx, mz) < (busy ? .6 : .35)) {
          banner = Math.min(L * .8, 9);
          const banners = r.sg.own ? BANNERS : COMMON_BANNERS;
          hang(0, ground + PLINTH + FH + banner / 4 + .4, banner, banner / 2, banners[Math.floor(hash(mz, mx) * banners.length)], true);
        }
        if (busy && L >= 5) for (let f = 1; f < Math.min(floors, 5); f++) {
          const bays = Math.floor(L / 4.3), y = ground + PLINTH + f * FH + .3;
          for (let k = 0; k < bays; k++) {
            const u = (k + .5 - bays / 2) * L / bays, q = hash(mx + k * 3.1, mz + f * 7.7), w = 2.7 + q * 2.4;
            if (q > .62 - f * .09 || banner && Math.abs(u) < (banner + w) / 2 + .2 && y - .7 < ground + PLINTH + FH + banner / 2 + .5) continue;
            hang(u, y, w, w / 4, TENANTS[Math.floor(hash(mz + k * 5.3, mx + f * 2.9) * TENANTS.length)], false);
          }
        }
      }
    }
    tile.boringBoards = mount(boards, arms);
  }
  // [x, y, z, yaw, w, h, rect] boards and their steel arms as two draws
  function mount(boards, arms) {
    if (!boards.length) return null;
    const face = new THREE.InstancedMesh(faceGeo, faceMat, boards.length);
    const frame = new THREE.InstancedMesh(frameGeo, frameMat, boards.length + arms.length);
    const rect = new Float32Array(boards.length * 4), o = new THREE.Object3D();
    boards.forEach(([x, y, z, yaw, w, h, r], i) => {
      o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.set(w, h, 1); o.updateMatrix();
      frame.setMatrixAt(i, o.matrix);
      // the printed face and the steel sheet behind it are modelled in one plane: stand the face 3 cm proud of the sheet
      o.position.x += Math.sin(yaw) * .03; o.position.z += Math.cos(yaw) * .03; o.updateMatrix(); face.setMatrixAt(i, o.matrix);
      rect.set(r || [0, 0, 0, 0], i * 4);
    });
    arms.forEach(([x, y, z, yaw, w, h], i) => {
      o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.set(w, h, 1); o.updateMatrix();
      frame.setMatrixAt(boards.length + i, o.matrix);
    });
    face.geometry = faceGeo.clone();   // the rect attribute is per tile; positions/uv stay shared in memory terms
    face.geometry.setAttribute('aRect', new THREE.InstancedBufferAttribute(rect, 4));
    for (const m of [face, frame]) { m.computeBoundingSphere(); m.receiveShadow = true; m.name = 'Boring Road shop boards'; scene.add(m); }
    frame.castShadow = true;
    return [face, frame];
  }
  function drop(tile) {
    for (const m of tile.boringBoards || []) { m.removeFromParent(); if (m.geometry !== frameGeo) m.geometry.dispose(); m.dispose(); }
    tile.boringBoards = null;
  }
  const tiles = W.streetTiles;
  if (tiles) {
    const install = tiles.onInstall, dropTile = tiles.onDrop;
    tiles.onInstall = (tile, records, trees) => {
      install?.(tile, records, trees);
      if (source) build(tile, records); else pending.set(tile, records);
    };
    tiles.onDrop = (tile, records) => {
      dropTile?.(tile, records);
      pending.delete(tile); drop(tile);
    };
  }
  return {
    ready(node, signRects) {
      if (!node) return;
      source = node; rects = signRects;
      node.traverse(m => {
        if (!m.isMesh) return;
        if (m.material.name === 'sign_lit') { faceGeo = m.geometry; faceMat = m.material.clone(); } else { frameGeo = m.geometry; frameMat = m.material; }
      });
      if (!faceMat || !frameGeo) { source = null; return; }
      // Map the unit board UVs into this instance's atlas rect, for both the colour and the night glow.
      faceMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nattribute vec4 aRect;')
          .replace('#include <uv_vertex>', `#include <uv_vertex>
            vec2 boardUv = vec2(mix(aRect.x, aRect.z, uv.x), mix(aRect.y, aRect.w, uv.y));
            #ifdef USE_MAP
              vMapUv = boardUv;
            #endif
            #ifdef USE_EMISSIVEMAP
              vEmissiveMapUv = boardUv;
            #endif`);
      };
      faceMat.customProgramCacheKey = () => 'boring-road-board';
      nightSet.push(night => { faceMat.emissiveIntensity = 1.5 * night; });
      // The landmark models have plain party walls: each carries a painted hoarding, as such walls do.
      const walls = [];
      BORING_PLOTS.filter((P) => P.clear).forEach((P, i) => {
        for (const side of [-1, 1]) {
          const nx = Math.cos(P.yaw) * side, nz = -Math.sin(P.yaw) * side, w = Math.min(P.d * .72, 12), out = P.w / 2 + .14;
          walls.push([P.x + nx * out, terrain.at(P.x, P.z) + P.h * .56, P.z + nz * out, Math.atan2(nx, nz), w, w / 2, rects[BANNERS[(i * 2 + (side > 0 ? 1 : 0)) % BANNERS.length]]]);
        }
      });
      mount(walls, []);
      for (const [tile, records] of pending) build(tile, records);
      pending.clear();
    },
  };
}
