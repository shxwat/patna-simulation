// Ground and green of the Kurji - Digha road: the dust over the pavement at the market and at the school wall, the trees
// behind the school walls, the creeper round the mouths of the underpasses.
//
// verified: grey-brown dust and bare earth from the white edge line to the stalls and to St. Michael's wall (rides of 2020,
//   2023 and 2025); the dense dark trees behind both school walls (2021 and 2023); green creeper over the bank round the
//   Gate No. 88 underpass (October 2025).
// approx: how thick the dust lies, every single tree and shrub.
import * as THREE from 'three';
import { rng } from '../core/geo.js';
import { soilMaterial } from '../render/ground-pbr.js';
import { pavedStreets, streetWidth } from './network.js';
import { roadside } from './kurji-kit.js';
import { foliageMaterial, shrubGeometry } from './trees.js';

const ROAD = /^ashok rajpath$/i;
const ACROSS = [[.14, 0], [.5, .5], [1.2, .82], [2.2, .74], [3.2, .86], [4.2, .8], [4.75, .62], [5.8, .5], [6.8, 0]];   // metres from the kerb, cover

// stretches: [z0, z1, river side?, how far in from the kerb, cover at that far edge where the dust lies against a wall]
// further in than the footway: an open forecourt of bare earth, up to the houses
const OPEN = [[3.2, .88], [4.2, .84], [5.2, .86], [5.85, .84], [6.7, .9], [8.6, .94], [10.6, .9], [12.6, .94], [14.6, .84], [16.8, .56]];

export function roadDust(scene, W, terrain, stretches) {
  const paved = pavedStreets(W), material = soilMaterial({ grass: 0, damp: .3, paths: 1, color: 0xffffff, key: 'kurjiDust', polygonOffset: true });
  material.color.setRGB(1.2, 1.15, 1.0); material.transparent = true; material.depthWrite = false; material.vertexColors = true;
  let area = 0;
  for (const [z0, z1, river, reach, against] of stretches) {
    const road = W.streets.find((s) => ROAD.test(s.name || '') && s.ow && !s.br && s.pts.some(([, z]) => z > z0 - 60 && z < z1 + 60));
    if (!road) continue;
    const line = roadside(W, z0, z1, river, streetWidth(road) / 2, 1.5), columns = reach > 8 ? [...ACROSS.filter(([d]) => d < 3), ...OPEN.filter(([d]) => d < reach), [reach, 0]] : ACROSS.filter(([d]) => d <= reach);
    if (against) columns.push([reach, against]);
    const P = [], C = [], UV = [], I = [], row = columns.length;
    line.forEach((p, i) => {
      const end = Math.min(1, i / 5, (line.length - 1 - i) / 5);
      // a side lane is lower than the footpath: the dust ends a good step before it
      const lane = columns.some(([d]) => d > 1.6 && d < 2.6 && W.streetCls(p.x - p.nx * d, p.z - p.nz * d, 1.5) >= 0);
      columns.forEach(([d, cover], j) => {
        const x = p.x - p.nx * d, z = p.z - p.nz * d;
        const shut = d < 2.6 ? lane || W.streetCls(x, z, .12) >= 0 : W.streetCls(x, z, d > 7 ? .3 : 1.5) >= 0;
        const closed = shut || W.containsBuilding(x, z, .1) || !!W.trafficSurfaceAt?.(x, z, terrain.at(x, z), .3);
        const patch = .82 + .18 * Math.sin(x * .53 + Math.sin(z * .31) * 1.7) * Math.cos(z * .47 + x * .19);
        // the footpath stands .15 above the ground; the dust runs off its back edge as a small ramp
        P.push(x, terrain.at(x, z) + (paved(x, z, .3) ? .162 : .02), z); UV.push(d, i * 1.5); C.push(1, 1, 1, closed ? 0 : cover * patch * end);
        if (!i || !j) return;
        const last = line[i - 1]; if (Math.hypot(last.x - p.x, last.z - p.z) > 3.2) return;
        const a = (i - 1) * row + j - 1, b = a + 1, c = a + row, e = c + 1;
        if ([a, b, c, e].every((n) => C[n * 4 + 3] === 0)) return;
        I.push(...(river ? [a, b, c, b, e, c] : [a, c, b, b, c, e]));
        area += 1.5 * (d - columns[j - 1][0]);
      });
    });
    if (!I.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(I[0]) < 0) { for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; g.setIndex(I); g.computeVertexNormals(); }
    g.computeBoundingSphere();
    const c = g.boundingSphere.center.clone(), m = new THREE.Mesh(g.translate(-c.x, -c.y, -c.z), material), lod = new THREE.LOD();
    m.name = lod.name = 'Kurji road dust'; m.receiveShadow = true; m.renderOrder = 1;
    lod.addLevel(m, 0); lod.addLevel(new THREE.Group(), 520, .04); lod.position.copy(c); scene.add(lod);
  }
  return Math.round(area);
}

// One tree of the shared set (near mesh, far card): kind 0 neem, 1 peepal, 2 ashoka. Its trunk is solid.
export function plantTree(W, terrain, x, z, scale, kind = 0, tint = [.8, .87, .72], yaw = x + z) {
  const m = new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, terrain.at(x, z), z);
  (W.dwarTrees ||= []).push([kind, ...m.elements, ...tint]);
  W.addOBB(x, z, .3 * scale, .3 * scale, 0, terrain.at(x, z) - .3, 6 * scale);
}

// A row behind a wall: line of roadside points, `back` metres behind it, wherever the ground is free.
export function treeRow(W, terrain, line, { every, back, scale, keep = () => true, seed = 5 }) {
  const R = rng(seed); let count = 0, next = 0;
  line.forEach((p, i) => {
    if (i < next) return;
    for (const d of [back[0] + R() * (back[1] - back[0]), back[0], back[1]]) {
      const x = p.x - p.nx * d, z = p.z - p.nz * d;
      if (!keep(x, z) || W.containsBuilding(x, z, 1.8) || W.streetCls(x, z, 1.6) >= 0 || W.trafficSurfaceAt?.(x, z, terrain.at(x, z), 1.5) || W.near(z).some((o) => Math.hypot(o.x - x, o.z - z) < 1 + Math.max(Math.min(o.hw, 9), 0) * .2)) continue;
      const t = .9 + R() * .2;
      plantTree(W, terrain, x, z, scale[0] + R() * (scale[1] - scale[0]), R() < .72 ? 0 : 1, [.8 * t, .87 * t, .7 * t], R() * 6.28);
      count++; next = i + Math.round((every[0] + R() * (every[1] - every[0])) / 1.5);
      return;
    }
  });
  return count;
}

// Creeper and weeds over the river face round one mouth, and a few plants over the head wall. `face(u)` gives the height
// of the bank at offset u; `free(w, u)` keeps the opening clear.
export function overgrow(scene, name, F, { u0, u1, y0, y1, reach, top, free, low, seed }) {
  const R = rng(seed), n = low ? 220 : 520, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), rows = [], c = new THREE.Color();
  for (let i = 0; i < n * 3 && rows.length < n; i++) {
    const w = (R() * 2 - 1) * reach, u = u0 + (u1 - u0) * R(), near = 1 - Math.abs(w) / reach;
    if (R() > .12 + near * near * .88 || !free(w, u)) continue;
    rows.push([w, u, y0 + (y1 - y0) * (u - u0) / (u1 - u0) - .12, 1 + R() * 1.5]);
  }
  for (let i = 0; i < 9; i++) rows.push([(i - 4) * .85 + R() * .3, top.u + R() * .5, top.y - .15, .7 + R() * .6]);
  const geometry = shrubGeometry(rng(seed + 3)), mesh = new THREE.InstancedMesh(geometry, foliageMaterial('shrub', .6), rows.length);
  rows.forEach(([w, u, y, s], i) => {
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(w, y, u), q.setFromAxisAngle(up, R() * 6.28), new THREE.Vector3(s, s * .75, s)));
    const t = .8 + R() * .4; mesh.setColorAt(i, c.setRGB(.36 * t, .5 * t, .2 * t));
  });
  mesh.name = name; mesh.castShadow = false; mesh.receiveShadow = true; mesh.computeBoundingSphere();
  const lod = new THREE.LOD(); lod.name = name;
  lod.addLevel(mesh, 0); lod.addLevel(new THREE.Group(), 520, .04);
  lod.position.set(F.x, -10, F.z); lod.rotation.y = F.yaw; scene.add(lod);
  return rows.length;
}
