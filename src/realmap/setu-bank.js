// The slopes between the ramps west of JP Setu. The banks are built by links.js and road.js; this lays the green over them.
//
// verified: thick dark shrubs and trees on the banks along every ramp, grass in the hollows with bare tracks through it,
//   stone pitching showing between (aerial of 3 Mar 2026, drone picture of 27 Nov 2026).
// approx: where each patch and plant is.
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { CW_IN, PARAPET } from './data.js';
import { plantTree } from './kurji-ground.js';
import { shrubGeometry, foliageMaterial } from './trees.js';
import { blend, fadedTurf, nearGroup, patches, skin, tone } from './setu-kit.js';

const X0 = 3440, X1 = 3640, Z0 = -5120, Z1 = -4640, CELL = 2.5, NX = (X1 - X0) / CELL + 1, NZ = (Z1 - Z0) / CELL + 1;

// The height of what is drawn as a bank at every grid point: the banks' own triangles, laid out on the grid.
function drawnBanks(scene) {
  const H = new Float32Array(NX * NZ).fill(NaN), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  scene.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !/^tile \S+ (slope|pitch)$/.test(o.name)) return;
    const p = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 3) {
      a.fromBufferAttribute(p, ix ? ix.getX(i) : i); b.fromBufferAttribute(p, ix ? ix.getX(i + 1) : i + 1); c.fromBufferAttribute(p, ix ? ix.getX(i + 2) : i + 2);
      const x0 = Math.min(a.x, b.x, c.x), x1 = Math.max(a.x, b.x, c.x), z0 = Math.min(a.z, b.z, c.z), z1 = Math.max(a.z, b.z, c.z);
      if (x1 < X0 || x0 > X1 || z1 < Z0 || z0 > Z1) continue;
      const det = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z); if (Math.abs(det) < 1e-5) continue;
      for (let s = Math.max(0, Math.ceil((x0 - X0) / CELL)); s <= Math.min(NX - 1, (x1 - X0) / CELL); s++) for (let t = Math.max(0, Math.ceil((z0 - Z0) / CELL)); t <= Math.min(NZ - 1, (z1 - Z0) / CELL); t++) {
        const x = X0 + s * CELL - a.x, z = Z0 + t * CELL - a.z, u = (x * (c.z - a.z) - (c.x - a.x) * z) / det, v = ((b.x - a.x) * z - x * (b.z - a.z)) / det;
        if (u < -1e-3 || v < -1e-3 || u + v > 1.001) continue;
        const y = a.y + u * (b.y - a.y) + v * (c.y - a.y), k = s * NZ + t; if (!(H[k] >= y)) H[k] = y;
      }
    }
  });
  return H;
}

export function setuBank(scene, W, terrain, { low = false } = {}) {
  const R = rng(5150), H = drawnBanks(scene), S = new Float32Array(NX * NZ).fill(NaN), stats = { cells: 0, shrubs: 0, trees: 0 };
  // Free ground: no road at any height near the surface, no deck close above it, none of the river side beyond the road.
  for (let s = 0; s < NX; s++) for (let t = 0; t < NZ; t++) {
    const k = s * NZ + t, x = X0 + s * CELL, z = Z0 + t * CELL, g = terrain.at(x, z), y = Number.isNaN(H[k]) ? g : Math.max(g, H[k]);
    if (y > .3 || W.containsBuilding(x, z, .5) || W.landClassAt?.(x, z) === 1) continue;
    if (W.trafficSurfaceAt(x, z, y, .7) || W.trafficSurfaceAt(x, z, y + 1.5, .7) || W.trafficSurfaceAt(x, z, y + 3, .5) || W.streetCls(x, z, .5) >= 0 && y < g + .3) continue;
    const road = W.index?.query(x, z, 170, 0); if (road && road.u > 5) continue;   // the pitching towards the river stays as it is
    // Below the Ganga Path itself no bank is drawn: that ground is inside the fill, and what grew there came up through the asphalt.
    if ([0, 1].some((ci) => { const m = W.index?.query(x, z, 40, ci), gap = m?.c.gap[m.i]; return m && m.c.b[m.i] !== 1 && m.u < PARAPET + 1.4 && m.u > (gap > 14 ? CW_IN - 1.7 : -gap - 1); })) continue;
    S[k] = y;
  }
  const points = [], index = [], at = new Map(), plants = [];
  const corner = (s, t) => {
    const k = s * NZ + t; if (at.has(k)) return at.get(k);
    const x = X0 + s * CELL, z = Z0 + t * CELL, y = S[k], n = patches(x, z), slope = Math.abs((S[k + NZ] || y) - y) + Math.abs((S[k + 1] || y) - y);
    let c = blend(tone('dry', .95), tone('grass', 1.05), Math.min(1, Math.max(0, n * 1.7 - .25))); if (n > .7) c = blend(c, tone('bright', .8), (n - .7) * 2.2); if (n < .2 && slope < .6) c = blend(c, tone('earth', .9), (.2 - n) * 4);
    // thin where the stones of a steep bank show through, and out to nothing at the edge
    const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([i, j]) => !(S[(s + i) * NZ + t + j] > -99)), bare = Math.min(1, Math.max(0, (patches(x * 1.9 + 40, z * 1.9) - .16) * 5));
    points.push([x, y + .1, z, [...c.map((v) => v * (.88 + R() * .24)), edge ? .12 : slope > .7 ? .25 + .75 * bare : 1]]); at.set(k, points.length - 1); return points.length - 1;
  };
  for (let s = 0; s + 1 < NX; s++) for (let t = 0; t + 1 < NZ; t++) {
    const k = s * NZ + t, q = [S[k], S[k + 1], S[k + NZ], S[k + NZ + 1]]; if (q.some(Number.isNaN)) continue;
    const lo = Math.min(...q), hi = Math.max(...q); if (hi - lo > 4.5) continue;
    const x = X0 + (s + .5) * CELL, z = Z0 + (t + .5) * CELL, n = patches(x, z), steep = (hi - lo) / CELL;
    const a = corner(s, t), b = corner(s, t + 1), c = corner(s + 1, t), d = corner(s + 1, t + 1); index.push(a, b, c, b, d, c); stats.cells++;
    const wood = patches(x * .8 + 9, z * .8 + 31), thick = steep > .25 ? .28 + .7 * wood : wood > .55 ? .3 : .07;   // the banks are overgrown, the hollows open
    if (R() < thick * (low ? .5 : 1)) plants.push([x + (R() - .5) * 2, (lo + hi) / 2 - .15, z + (R() - .5) * 2, 1.15 + R() * R() * 2.9, steep]);
    else if (steep < .12 && n > .4 && lo < -7 && R() < .024 && stats.trees < 60 && !W.kucchaAt?.(x, z, 2) && !W.near(z).some((o) => Math.hypot(o.x - x, o.z - z) < 6) && ![[4, 0], [-4, 0], [0, 4], [0, -4]].some(([u, v]) => W.trafficSurfaceAt(x + u, z + v, -9, 1))) { plantTree(W, terrain, x, z, .5 + R() * .45, R() < .75 ? 0 : 1, [.62, .74, .52], R() * 6); stats.trees++; }
  }
  if (!index.length) return stats;
  const g = skin(points, index), mesh = new THREE.Mesh(g, fadedTurf()); mesh.renderOrder = 1; mesh.name = 'Setu slopes grass'; mesh.receiveShadow = true;
  if (g.attributes.normal.getY(0) < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [a[i + 1], a[i]]; g.computeVertexNormals(); }
  nearGroup(scene, 'Setu slopes grass', (X0 + X1) / 2, (Z0 + Z1) / 2, 1500, [mesh]);
  // A bush keeps off every lane, and its top below the girders of a ramp over it. Too wide for the place: a smaller one, or none.
  const roomy = ([x, y, z, size]) => { for (let h = 0; h < size * .82 + 1.6; h += .7) if (W.trafficSurfaceAt(x, z, y + h, size * 1.05 + .3)) return false; return W.streetCls(x, z, size + .2) < 0; };
  // shrubs in stretches, so that only those ahead are drawn
  const parts = new Map(); for (const p of plants) { while (p[3] > .8 && !roomy(p)) p[3] *= .7; if (!roomy(p)) continue; const k = Math.floor(p[2] / 120); if (!parts.has(k)) parts.set(k, []); parts.get(k).push(p); }
  const shape = shrubGeometry(rng(18)), o = new THREE.Object3D(), c = new THREE.Color();
  for (const list of parts.values()) {
    const m = new THREE.InstancedMesh(shape, foliageMaterial('shrub', .6), list.length), x = list.reduce((v, p) => v + p[0], 0) / list.length, z = list.reduce((v, p) => v + p[2], 0) / list.length;
    list.forEach(([a, y, b, s], i) => { o.position.set(a, y, b); o.rotation.set(0, R() * 6.28, 0); o.scale.set(s, s * .82, s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); const t = .75 + R() * .5; m.setColorAt(i, c.setRGB(.34 * t, .47 * t, .2 * t)); });
    m.receiveShadow = true; m.computeBoundingSphere(); m.name = 'Setu slopes shrubs'; nearGroup(scene, 'Setu slopes shrubs', x, z, low ? 260 : 480, [m]); stats.shrubs += list.length;
  }
  return stats;
}
