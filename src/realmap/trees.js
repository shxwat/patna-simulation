// [rx-ground] Trees of the real map: neem, peepal, false ashoka, eucalyptus and palm.
//  - near (the nearest dozen or two): real trunk, limbs and leaf-spray crowns (botany.js)
//  - far: one camera-facing card per tree, baked from those same meshes as plain colour + normals and lit by the
//    same shader, so a tree keeps its colour and shape when the near mesh takes over (tree-impostor.js)
// Shrubs use leaf-cluster cards as small domes.
import { delivery } from '../core/delivery.js';
import { PictureLoader } from '../core/picture-loader.js';
import * as THREE from 'three';
import { WU } from '../env/wet.js';
import { GROUND } from './data.js';
import { streetWidth } from './network.js';
import { leafLight } from './leaf-light.js';
import { TREE_KINDS, treeCards, treeImpostor, treeTransition } from './tree-impostor.js';
import { BOTANY, barkMaterial } from './botany.js';

const ROOT = new URL('../../', import.meta.url).href;
const CHUNK = 2600;   // most far cards in one culled draw
let texCache = null;
export function treeTextures() {
  if (texCache) return texCache;
  const tl = new PictureLoader();
  const T = f => {
    const original = ROOT + 'assets/tex/trees/' + f;
    const packed = delivery.cards?.['trees/' + f];
    const t = packed ? tl.load(ROOT + 'assets/tex/' + packed, undefined, undefined, () => {
      // Existing materials keep the original handle on a failed pack fetch.
      tl.load(original, src => { t.image = src.image; t.needsUpdate = true; });
    }) : tl.load(original);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  texCache = { cards: T('neem_cards.png') };
  return texCache;
}
// species: [share, xz scale, y scale, tint]
const SPECIES = [
  [0.58, 1, 1, new THREE.Color(0.78, 0.87, 0.72)],        // neem
  [0.27, 1.22, 0.92, new THREE.Color(0.81, 0.89, 0.71)],  // peepal
  [0.15, 0.82, 0.95, new THREE.Color(0.76, 0.85, 0.70)],  // young neem (the real eucalyptus is its own tree now, botany.js)
];
export function pickSpecies(r) { return r < SPECIES[0][0] ? 0 : r < SPECIES[0][0] + SPECIES[1][0] ? 1 : 2; }
export const speciesTint = (k) => SPECIES[k][3];

// matrix for a tree at (x, y, z), size s, species k (impostor and near model share it)
const _o = new THREE.Object3D();
export function treeMatrix(x, y, z, s, k, yaw) {
  const [, sxz, sy] = SPECIES[k];
  _o.position.set(x, y, z); _o.rotation.set(0, yaw, 0); _o.scale.set(s * sxz, s * sy, s * sxz); _o.updateMatrix();
  return _o.matrix.clone();
}

// canopy: two crossed cards per leaf cluster, facing out of the crown, normals bent round the crown
function canopyGeometry(clusters, scale, cardMin) {
  const P = [], N = [], U = [], I = [];
  let cx = 0, cy = 0, cz = 0; for (const c of clusters) { cx += c[0]; cy += c[1]; cz += c[2]; } cx /= clusters.length; cy /= clusters.length; cz /= clusters.length;
  const up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), sn = new THREE.Vector3();
  clusters.forEach((c, k) => {
    const [x, y, z, r, nx, ny, nz] = c, sz = Math.max(cardMin, r * 2.5) * scale;
    n.set(nx, ny, nz).normalize();
    for (let q = 0; q < 2; q++) {
      a.crossVectors(up, n); if (a.lengthSq() < 1e-3) a.set(1, 0, 0); a.normalize();
      // Cross the second spray through the crown instead of rotating it
      // in the same plane, which leaves a paper-thin profile edge-on.
      if (q) a.lerp(n, .78).normalize();
      b.crossVectors(n, a).normalize();
      if (q) b.applyAxisAngle(a, .32 * Math.sin(k * 2.4));
      const base = P.length / 3, u0 = (k + q) % 2 ? 0.5 : 0;
      for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        v.set(x, y, z).multiplyScalar(scale).addScaledVector(a, s * sz / 2).addScaledVector(b, t * sz / 2);
        P.push(v.x, v.y, v.z);
        sn.set(v.x - cx * scale, (v.y - cy * scale) * 1.3, v.z - cz * scale).normalize().lerp(n, 0.35).normalize();
        N.push(sn.x, sn.y, sn.z);
        U.push(u0 + (s + 1) / 4, (t + 1) / 2);
      }
      I.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}
// World-space wind is projected back into each plant's rotated frame.
// Colour and depth use the same displacement so leaf shadows follow gusts.
function leafMotion(sh, wind, fade) {
  sh.uniforms.plantWind = WU.uWetWind;
  sh.uniforms.plantTime = WU.uWetT;
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>
      uniform vec3 plantWind;
      uniform float plantTime;
      ${fade ? 'attribute float fade; varying float vFade;' : ''}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec2 anchor = instanceMatrix[3].xz;
        vec2 along = vec2(dot(plantWind.xy, normalize(instanceMatrix[0].xz)),
                          dot(plantWind.xy, normalize(instanceMatrix[2].xz)));
      #else
        vec2 anchor = modelMatrix[3].xz;
        vec2 along = plantWind.xy;
      #endif
      float height = max(0., position.y);
      float phase = dot(anchor, vec2(.21, .17));
      float gust = .58 + .36 * sin(plantTime * 1.56 + phase + height * .14);
      float flutter = sin(plantTime * 4.21 + phase + dot(position, vec3(2.7,1.3,2.1)));
      float flex = min(plantWind.z, 12.) * .004 * ${wind.toFixed(2)};
      transformed.xz += along * flex * height * (gust + .17 * flutter);
      ${fade ? 'vFade = fade;' : ''}`);
  if (fade) treeTransition(sh, false);
}

export function foliageMaterial(key, wind = 1, fade = false) {
  const m = new THREE.MeshStandardMaterial({ map: treeTextures().cards, alphaTest: .45, alphaToCoverage: true, side: THREE.DoubleSide, roughness: .92 });
  m.onBeforeCompile = sh => {
    leafMotion(sh, wind, fade);
    leafLight(sh);
  };
  m.customProgramCacheKey = () => 'neemLeaf' + key + wind + (fade ? 'F' : '');
  return m;
}
// The trunk and limbs dissolve in with their leaves: at once, they stood bare in front of the far card for half a second.
function nearBark(low) {
  const m = barkMaterial(low);
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float fade; varying float vFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = fade;');
    treeTransition(sh, false);
  };
  m.customProgramCacheKey = () => 'nearBark' + low;
  return m;
}
export function shrubGeometry(R) {
  // a small dome of leaf-cluster cards (about 1 m across before instance scaling)
  const cl = [];
  for (let k = 0; k < 6; k++) {
    const a = k / 6 * Math.PI * 2 + R() * 0.6, e = k === 5 ? 1.2 : 0.35 + R() * 0.4;
    cl.push([Math.cos(a) * 0.32 * Math.cos(e), 0.3 + Math.sin(e) * 0.25, Math.sin(a) * 0.32 * Math.cos(e), 0.25, Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  }
  return canopyGeometry(cl, 1, 0.75);
}


export function preloadTrees() {
  treeImpostor(); plantCards(); neemSpray();
}

// extra: [x, z, scale, y?] spots from the city side (slope, slope-foot row, gaps between houses);
// built(x, z): footprint occupancy so no tree grows out of a house
function treeSpots({ land, streets, index, R, quality, extra, built }) {
  const spots = [];
  const max = quality.low ? 9000 : 26000;
  const ok = (x, z) => { const q = index.query(x, z, 26); return !q && !(built && built(x, z)); };
  // land classes: parks and wild scrub get trees on a jittered grid; maidans (pitch) only round the edge
  const step = 22;
  for (let x = land.x0; x < land.x1; x += step) for (let z = land.z0; z < land.z1; z += step) {
    const jx = x + R() * step, jz = z + R() * step, c = land.classAt(jx, jz);
    const p = c === 4 ? 0.55 : c === 3 ? 0.18 : c === 6 ? 0.05 : c === 7 ? 0.22 : c === 8 ? 0.35 : c === 5 ? (land.classAt(jx + 30, jz) !== 5 || land.classAt(jx - 30, jz) !== 5 || land.classAt(jx, jz + 30) !== 5 || land.classAt(jx, jz - 30) !== 5 ? 0.5 : 0) : 0;
    if (p && R() < p && ok(jx, jz)) spots.push([jx, jz, 0.8 + R() * 0.6]);
  }
  // street trees (neem, peepal, ashoka lines) on bigger roads
  for (const s of streets) {
    if (s.cls > 3) continue;
    const off = streetWidth(s) / 2 + 0.6;
    for (let i = 0; i + 1 < s.pts.length; i++) {
      const [ax, az] = s.pts[i], [bx, bz] = s.pts[i + 1], L = Math.hypot(bx - ax, bz - az);
      if (index.about((ax + bx) / 2, (az + bz) / 2) > 1500) continue;
      for (let t = R() * 20; t < L; t += 14 + R() * 26) {
        if (R() < 0.45) continue;
        const side = R() < 0.5 ? 1 : -1, x = ax + (bx - ax) * t / L - (bz - az) / L * off * side, z = az + (bz - az) * t / L + (bx - ax) / L * off * side;
        if (ok(x, z) && land.classAt(x, z) !== 1) spots.push([x, z, 0.75 + R() * 0.5, undefined, 0, 1]);
      }
    }
  }
  for (const e of extra) spots.push(e);
  // trim (keep the nearest-to-road first so the corridor is always dressed)
  const cap = max + extra.length * (quality.low ? 0.5 : 1);
  if (spots.length > cap) {
    for (const s of spots) s[4] = index.about(s[0], s[1]);
    spots.sort((a, b) => a[4] - b[4]); spots.length = cap | 0;
  }
  return spots;
}

export function buildTrees({ land, streets, index, R, quality, extra = [], built = null, groundAt = null, streamed = false, fit = (row) => row }) {
  const spots = streamed ? [] : treeSpots({ land, streets, index, R, quality, extra, built });
  // ---------- species ----------
  // kind 0 = neem (jacaranda-derived impostor + real limbs and leaf-cluster canopy); 1.. = procedural botany.js
  // trees (peepal, ashoka, eucalyptus, palm) with impostors rendered from the same meshes. Street lines lean to
  // ashoka and neem like Patna's avenues; palms are few, mostly in parks and gardens.
  const pickKind = (street, park) => {
    const r = R();
    if (street) return r < 0.4 ? 2 : r < 0.75 ? 0 : 1;
    if (park) return r < 0.34 ? 0 : r < 0.58 ? 1 : r < 0.74 ? 2 : r < 0.82 ? 3 : 4;
    return r < 0.46 ? 0 : r < 0.72 ? 1 : r < 0.86 ? 2 : r < 0.94 ? 3 : 4;
  };
  const n = spots.length;
  const K = quality.low ? 4 : quality.limited ? 7 : quality.ultra ? 20 : 14, NEAR = 90;
  const group = new THREE.Group(); group.name = 'near trees';
  const zero = new THREE.Matrix4().makeScale(0, 0, 0), cc = new THREE.Color();
  const kinds = TREE_KINDS.map((name, k) => ({ name, k, list: [], M: [], tint: [] }));
  const kindOf = new Uint8Array(n), slotOf = new Int32Array(n), cardOf = new Int32Array(n), meshOf = new Array(n);
  spots.forEach(([x, z, s, y, , street], i) => {
    const k = pickKind(street, land.classAt(x, z) === 4), K_ = kinds[k];
    const gy = y ?? (groundAt ? groundAt(x, z) - 0.05 : GROUND - 0.2);
    let m, t;
    if (k === 0) {
      const v = pickSpecies(R());
      m = treeMatrix(x, gy, z, s, v, R() * 6.283);
      t = cc.copy(SPECIES[v][3]).multiplyScalar(0.86 + R() * 0.22).clone();
    } else {
      const sc = s * (0.85 + R() * 0.25) * (k === 4 ? 0.9 : 1);
      _o.position.set(x, gy, z); _o.rotation.set(0, R() * 6.283, 0); _o.scale.setScalar(sc); _o.updateMatrix(); m = _o.matrix.clone();
      t = cc.setRGB(1, 1, 1).multiplyScalar(0.84 + R() * 0.2).clone(); t.r *= 0.96 + R() * 0.08;
    }
    { // clear of every road and deck (foliage-clearance.js); a tree with no room keeps its slot and is not drawn
      const row = fit([k, ...m.elements]); if (row) m.fromArray(row, 1); else m.makeScale(0, 0, 0).setPosition(x, gy, z);
    }
    kindOf[i] = k; slotOf[i] = K_.list.length; K_.list.push(i); K_.M.push(m); K_.tint.push(t);
  });
  const meshes = [];
  for (const kd of kinds) {
    if (!streamed && !kd.list.length) continue;
    // Far cards in spatial chunks, each its own instanced draw with a bounding sphere, so the renderer
    // skips the chunks behind and beside the camera instead of drawing all of the map's trees every frame.
    // balanced chunks (median splits along the longer side): few enough draws that the culling pays
    const cells = [], split = (js) => {
      if (js.length <= CHUNK) { cells.push(js); return; }
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (const j of js) { const e = kd.M[j].elements; x0 = Math.min(x0, e[12]); x1 = Math.max(x1, e[12]); z0 = Math.min(z0, e[14]); z1 = Math.max(z1, e[14]); }
      const c = x1 - x0 > z1 - z0 ? 12 : 14;
      js.sort((a, b) => kd.M[a].elements[c] - kd.M[b].elements[c]);
      const h = js.length >> 1; split(js.slice(0, h)); split(js.slice(h));
    };
    if (kd.list.length) split(kd.list.map((_, j) => j));
    for (const js of cells) {
      const mesh = treeCards(js.map((j) => [kd.k, kd.M[j], kd.tint[j]]), 'tree impostors ' + kd.name);
      js.forEach((j, n) => { meshOf[kd.list[j]] = mesh; cardOf[kd.list[j]] = n; });
      meshes.push(mesh);
    }
    // near LOD: K slots of real geometry with a dissolve-in fade attribute on the leaves
    kd.fade = new THREE.InstancedBufferAttribute(new Float32Array(K).fill(1), 1); kd.fade.setUsage(THREE.DynamicDrawUsage);
    kd.near = []; kd.leaf = null;
    {
      const geo = BOTANY[kd.name].build(BOTANY[kd.name].seed);
      kd.leaf = new THREE.InstancedMesh(geo.leaves, cardFoliageMaterial('tree', { vertexColors: true, fade: true, wind: kd.k === 4 ? 1.4 : 1, alphaTest: 0.45, neem: kd.k === 0 }), K);
      kd.leaf.customDepthMaterial = cardDepthMaterial(.45, kd.k === 4 ? 1.4 : 1, true, kd.k === 0);
      geo.wood.setAttribute('fade', kd.fade);
      const w = new THREE.InstancedMesh(geo.wood, nearBark(quality.low), K); w.count = 0; w.visible = false; w.castShadow = true; w.receiveShadow = true; w.userData.species = kd.name; group.add(w); kd.near.push(w);
    }
    // Empty near slots otherwise first link their colour and wind-specific
    // depth programs as the player approaches this species at driving speed.
    // Include them in the existing 4px warm-up. No instances are added.
    kd.leaf.userData.warmOnLoad = true;
    for (const wood of kd.near) wood.userData.warmOnLoad = true;
    kd.leaf.userData.species = kd.name;
    kd.leaf.geometry.setAttribute('fade', kd.fade);
    // The per-instance tint must exist before the first frame. If setColorAt() first creates it between a
    // shadow pass and the next render, three r170 skips that frame's upload (the shadow pass already marked
    // the mesh as updated for the frame number), binds the vertex array without the colour buffer and caches
    // it: the instanceColor attribute then reads its default (0,0,0) forever and the canopies draw black.
    kd.leaf.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(K * 3).fill(1), 3);
    kd.leaf.count = 0; kd.leaf.castShadow = true; kd.leaf.receiveShadow = false; kd.leaf.visible = false;
    group.add(kd.leaf);
  }
  const mesh = new THREE.Group(); mesh.name = 'tree impostors'; meshes.forEach((m) => mesh.add(m));
  // 50 m buckets for the nearest search
  const B = new Map(), bk = (x, z) => Math.floor(x / 50) * 100003 + Math.floor(z / 50);
  const register = tree => {
    const e = tree.matrix.elements, cell = bk(e[12], e[14]);
    let bucket = B.get(cell);
    if (!bucket) B.set(cell, bucket = new Set());
    bucket.add(tree); tree.cell = cell;
  };
  spots.forEach((_, i) => {
    const kd = kinds[kindOf[i]], slot = slotOf[i];
    register({ kd, matrix: kd.M[slot], tint: kd.tint[slot], mesh: meshOf[i], slot: cardOf[i] });
  });
  const born = new Map(), carded = new Set();
  const coverage = (tree, weight) => {
    const attr = tree.mesh.geometry.attributes.nearWeight;
    if (attr.array[tree.slot] === weight) return;
    attr.setX(tree.slot, weight);
    attr.addUpdateRange(tree.slot, 1);
    attr.needsUpdate = true;
  };
  const card = (tree, matrix) => {
    tree.mesh.setMatrixAt(tree.slot, matrix);
    tree.mesh.instanceMatrix.addUpdateRange(tree.slot * 16, 16);
    tree.mesh.instanceMatrix.needsUpdate = true;
  };
  let last = null, lastF = [1e9, 1e9], cellsChanged = false;
  const place = () => {
    const now = performance.now() / 1000, used = kinds.map(() => 0);
    for (const i of last) {
      const kd = i.kd, j = used[kd.k]++;
      kd.leaf.setMatrixAt(j, i.matrix); kd.leaf.setColorAt(j, i.tint);
      kd.fade.array[j] = Math.min(1, (now - born.get(i)) / 0.5); kd.slot = kd.slot || []; kd.slot[j] = i;
      for (const w of kd.near) w.setMatrixAt(j, i.matrix);
    }
    for (const kd of kinds) {
      if (!kd.leaf) continue;
      const c = used[kd.k]; kd.used = c;
      kd.leaf.count = c; kd.leaf.instanceMatrix.needsUpdate = true; if (kd.leaf.instanceColor) kd.leaf.instanceColor.needsUpdate = true; kd.fade.needsUpdate = true;
      for (const w of kd.near) { w.count = c; w.instanceMatrix.needsUpdate = true; }
      // The instance set changes only after a move or a streamed tree
      // arrives. Rebuild bounds then and leave room for wind displacement.
      for (const mesh of [kd.leaf, ...kd.near]) {
        mesh.visible = c > 0;
        if (!c) continue;
        mesh.computeBoundingSphere();
        mesh.boundingSphere.radius += 2;
      }
      kd.dirty = false;
    }
  };
  const focus = (fx, fz) => {
    const now = performance.now() / 1000;

    if (last) {
      for (const kd of kinds) {
        if (!kd.leaf || !kd.used) continue;
        let changed = false;
        for (let j = 0; j < kd.used; j++) {
          const i = kd.slot[j], f = Math.min(1, (now - born.get(i)) / 0.5);
          if (kd.fade.array[j] !== f) { kd.fade.array[j] = f; changed = true; }
          if (!carded.has(i)) coverage(i, f);
          if (f >= 1 && !carded.has(i)) { carded.add(i); card(i, zero); }
        }
        if (changed) kd.fade.needsUpdate = true;
      }
      if (kinds.some((kd) => kd.dirty)) place();
    }
    const moved = Math.hypot(fx - lastF[0], fz - lastF[1]);
    // Loading a tile requires reselection, but is not a camera teleport.
    if (moved < 5 && !cellsChanged) return;
    cellsChanged = false;
    const arrived = !last || moved > 120;   // the start, a respawn, fast travel: nothing to dissolve from
    lastF = [fx, fz];
    const cand = [];
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const i of B.get(bk(fx + a * 50, fz + b * 50)) || []) {
      const e = i.matrix.elements, d = Math.hypot(e[12] - fx, e[14] - fz); if (d < NEAR) cand.push([d - (born.has(i) ? 8 : 0), i]);
    }
    cand.sort((p, q) => p[0] - q[0]);
    // at most K per species (each species has K near slots), K overall
    const per = kinds.map(() => 0), next = [];
    for (const [, i] of cand) { if (next.length >= K) break; if (per[i.kd.k] < K) { per[i.kd.k]++; next.push(i); } }
    for (const i of last || []) if (!next.includes(i)) { born.delete(i); coverage(i, 0); if (carded.delete(i)) card(i, i.matrix); }
    for (const i of next) if (!born.has(i)) born.set(i, arrived ? -1e9 : now);
    last = next;
    place();
  };
  // Half the width of each species' trunk at chest height, in metres at scale 1 (botany.js). Every trunk is as solid as a
  // wall, for people and for cars; the roots that flare round it are not. world.js sets the two hooks.
  const GIRTH = [.24, .4, .2, .25, .23];
  const solid = { add: null, remove: null };
  function trunks(rows) {
    if (!solid.add) return [];
    return rows.filter(row => row[0] < GIRTH.length).map((row) => {
      const across = Math.hypot(row[1], row[2], row[3]), r = GIRTH[row[0]] * across;
      return solid.add(row[13], row[15], r, r, Math.atan2(row[3], row[1]), row[14] - .3, 3.2 * Math.hypot(row[5], row[6], row[7]));
    });
  }
  const fitted = (data) => data.filter(row => row[0] < kinds.length).map(row => fit(row)).filter(Boolean);
  function mount(data, ready = false) {
    const rows = ready ? data : fitted(data);
    if (!rows.length) return () => {};
    const boxes = trunks(rows);
    const rowsIn = rows.map((row) => [row[0], new THREE.Matrix4().fromArray(row, 1), new THREE.Color().fromArray(row, 17)]);
    const draw = treeCards(rowsIn, 'District tree impostors');
    draw.castShadow = !quality.low;   // or a tree's shade would jump onto the ground when its near mesh arrives
    const members = rowsIn.map(([kind, matrix, tint], slot) => {
      const tree = { kd: kinds[kind], matrix, tint, mesh: draw, slot };
      register(tree);
      return tree;
    });
    mesh.add(draw);
    cellsChanged = true;
    return () => {
      if (boxes.length) solid.remove?.(boxes);
      for (const tree of members) {
        const bucket = B.get(tree.cell); bucket.delete(tree);
        if (!bucket.size) B.delete(tree.cell);
        born.delete(tree); carded.delete(tree);
      }
      last = (last || []).filter(tree => born.has(tree));
      place(); cellsChanged = true;
      draw.removeFromParent(); draw.dispose(); draw.geometry.dispose();
    };
  }
  const bake = () => kinds.flatMap(kd => kd.M.map((m,i) => [kd.k, ...m.elements, ...kd.tint[i].toArray()]));
  return { mesh, group, count: n, focus, mount, fitted, bake, solid };
}
// ---------------------------------------------------------------- plant cards (tools/blender/plant_cards.py)
// 4 x 2 atlas of 1 m sprays, stem base at the bottom centre: 0 oleander, 1 oleander in flower, 2 bougainvillea,
// 3 peepal, 4 ashoka, 5 eucalyptus, 6 palm frond, 7 dense small-leaf filler.
export const CARD = { OLEANDER: 0, OLEANDER_FLOWER: 1, BOUGAINVILLEA: 2, PEEPAL: 3, ASHOKA: 4, EUCALYPTUS: 5, PALM: 6, FILLER: 7 };
let plantTex = null;
export function plantCards() {
  if (!plantTex) {
    plantTex = new PictureLoader().load(ROOT + 'assets/tex/trees/plant_cards.webp');
    plantTex.colorSpace = THREE.SRGBColorSpace; plantTex.anisotropy = 8;
  }
  return plantTex;
}
// neem sprays (tools/trees/neem_spray.py): 2 x 1 cells of pinnate leaf
let neemTex = null;
export function neemSpray() {
  if (!neemTex) {
    neemTex = new PictureLoader().load(ROOT + 'assets/tex/trees/neem_spray.webp');
    neemTex.colorSpace = THREE.SRGBColorSpace; neemTex.anisotropy = 8;
  }
  return neemTex;
}
// card uv: local (u, v) in 0..1 of cell `c` (cell from the instance attribute `aCell` when the vertex's `cellFix` < 0)
const CELL_UV = (cols, rows) => /* glsl */`
  float cellK = cellFix < 0. ? aCell : cellFix;
  vec2 cellUv = vec2((mod(cellK, ${cols}.) + clamp(uv.x, .012, .988)) / ${cols}., (clamp(uv.y, .01, .99) - floor(cellK / ${cols}.)) / ${rows}. + ${(1 - 1 / rows).toFixed(3)});`;

// thin leaves vanish in the small mips: raise alpha with the mip level so far sprays keep their coverage
const KEEP_ALPHA = `
  { vec2 tsz = vec2(textureSize(map, 0)), tdx = dFdx(vMapUv) * tsz, tdy = dFdy(vMapUv) * tsz;
    float lod = max(0., .5 * log2(max(dot(tdx, tdx), dot(tdy, tdy))));
    diffuseColor.a = min(1., diffuseColor.a * (1. + min(lod, 4.) * .29)); }`;
// One median bush: three crossed spray cards of the instance's species round a core of dense filler cards,
// stems entering the soil at y = 0 (the base is sunk 6 cm). About 1 m tall and wide before instance scaling.
// Normals are bent round the crown so the whole bush shades as one mass.
export function hedgeGeometry() {
  const P = [], N = [], U = [], F = [], I = [];
  const C = new THREE.Vector3(0, 0.45, 0), v = new THREE.Vector3();
  const card = (yaw, w, h, y0, tilt, cell, cx = 0, cz = 0) => {
    const ax = Math.cos(yaw), az = Math.sin(yaw), base = P.length / 3;
    // tilt leans the top of the card away from the centre along its normal (−az, ax)
    for (const [s, t] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      v.set(cx + ax * s * w / 2 - az * tilt * t, y0 + t * h, cz + az * s * w / 2 + ax * tilt * t);
      P.push(v.x, v.y, v.z);
      const n = v.clone().sub(C); n.y = n.y * 1.2 + 0.35; n.normalize();
      N.push(n.x, n.y, n.z); U.push((s + 1) / 2, t); F.push(cell);
    }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let k = 0; k < 4; k++) card(k * Math.PI / 4 + 0.2, 1.2, 1.1, -0.06, (k % 2 ? 0.22 : -0.22), -1);
  card(1.4, 0.9, 0.8, -0.06, 0.3, -1, 0.15, -0.1);
  card(0.9, 1.25, 0.9, -0.04, 0, CARD.FILLER); card(0.9 + Math.PI / 2, 1.25, 0.9, -0.04, 0, CARD.FILLER);
  // a slanted filler cap so the top reads full from a car seat
  { const base = P.length / 3, h = 0.86;
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      v.set(s * 0.42, h + t * 0.08, t * 0.42); P.push(v.x, v.y, v.z);
      const n = v.clone().sub(C).normalize(); n.y += 0.6; n.normalize(); N.push(n.x, n.y, n.z); U.push((s + 1) / 2, (t + 1) / 2); F.push(CARD.FILLER);
    }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('cellFix', new THREE.Float32BufferAttribute(F, 1));
  g.setIndex(I); g.computeBoundingSphere();
  return g;
}
// card foliage with per-instance atlas cell (`aCell`), wind, darker at the foot of the plant
export function cardFoliageMaterial(key, { wind = 1, alphaTest = 0.5, foot = 0.7, vertexColors = false, fade = false, neem = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: neem ? neemSpray() : plantCards(), alphaTest, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.88, vertexColors });
  m.onBeforeCompile = (sh) => {
    leafMotion(sh, wind, fade);
    leafLight(sh);
    cardUV(sh, neem);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vFoot;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vFoot = clamp(position.y / ${foot.toFixed(2)}, 0., 1.);`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFoot;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(.42, 1., smoothstep(0., 1., vFoot));')
      .replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= mix(.35, 1., vFoot);');
  };
  m.customProgramCacheKey = () => 'cardLeaf' + key + wind + ':' + foot + (fade ? 'F' : '') + (vertexColors ? 'V' : '') + (neem ? 'N' : '');
  return m;
}
function cardUV(sh, neem) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float cellFix;\nattribute float aCell;')
    .replace('#include <uv_vertex>', '#include <uv_vertex>\n' + (neem ? CELL_UV(2, 1) : CELL_UV(4, 2)) + '\nvMapUv = cellUv;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n' + KEEP_ALPHA);
}
export function cardDepthMaterial(alphaTest = .5, wind = .6, fade = false, neem = false) {
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: neem ? neemSpray() : plantCards(), alphaTest });
  d.onBeforeCompile = sh => {
    leafMotion(sh, wind, fade);
    cardUV(sh, neem);
  };
  d.customProgramCacheKey = () => 'cardDepth' + wind + (fade ? 'F' : '') + (neem ? 'N' : '');
  return d;
}
// planted soil bed: dark, crumbly, damp toward the plants (vertex colour carries the contact shade)
export function soilBedMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.97 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSoilW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSoilW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSoilW;
      float sH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float sN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(sH(i), sH(i + vec2(1, 0)), f.x), mix(sH(i + vec2(0, 1)), sH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        { vec2 p = vSoilW.xz; float n = sN(p * 3.1) * .5 + sN(p * 11.) * .3 + sN(p * 37.) * .2;
          float clod = smoothstep(.62, .8, sN(p * 23. + 7.));
          vec3 soil = mix(vec3(.17, .12, .08), vec3(.30, .23, .16), n);
          soil = mix(soil, vec3(.36, .30, .22), clod * .5);
          soil = mix(soil, vec3(.22, .2, .1), smoothstep(.7, .9, sN(p * 1.7 + 3.)) * .5);   // fallen leaves, weeds
          diffuseColor.rgb = soil * vColor; }`);
  };
  m.customProgramCacheKey = () => 'soilBed';
  return m;
}
