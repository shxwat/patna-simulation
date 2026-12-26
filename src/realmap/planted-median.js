// The planted divider of the town's one-way pairs (Boring Road and its like): a kerbed bed of soil with kaner and
// bougainvillea between two low grille rails, and an ashoka every few bushes. The mapped carriageways fix where it
// runs and how wide the strip is; the planting and the rail are the common Patna pattern, not a survey.
import { underJunctionSpan } from './junction-spans.js';
import * as THREE from 'three';
import { Tiles } from './batch.js';
import { hedgeGeometry, cardFoliageMaterial, cardDepthMaterial, soilBedMaterial } from './trees.js';

const KERB = .3, WALL = .13, RAIL = .84, TILE = 220;
const YELLOW = new THREE.Color(0xc79a1e), BLACK = new THREE.Color(0x2b2a28), STONE = new THREE.Color(0x9b958a), GREEN = new THREE.Color(0x2f5a3a);
const SOIL = new THREE.Color(.8, .78, .74);
let seed = 4177;
const R = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;

// Below the low foot of a ramp: too low for a divider, and world.overheadAt sees decks from 3.2 m up only.
export function underRamp(world, x, y, z) {
  const index = world.bridges?.linkIndex;
  return (index?.candidates(x, z) || []).some((seg) => index.sample(seg, x, z, at) && at.d < at.hw + 1 && at.y > y + .3 && at.y < y + 4);
}
const at = {};

// Half the width of the bed: at least 70 cm of paving stays on each side of it.
export function bedHalf(run) {
  let gap = Infinity;
  for (const p of run) gap = Math.min(gap, p[3]);
  return THREE.MathUtils.clamp((gap - 1.4) / 2, .3, .85);
}

// The pair search works one street segment at a time, so a bed breaks at every bend. Carry it on to the next piece
// when that lies straight ahead and nothing but paving is between them; mouths that cars cross stay open.
export function joinRuns(world, beds) {
  const taken = new Set();
  const heading = (p, q) => { const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1; return [(q[0] - p[0]) / l, (q[2] - p[2]) / l]; };
  const paved = (p, q, d) => {
    for (let t = .5; t < d; t += .5) {
      const x = p[0] + (q[0] - p[0]) * t / d, z = p[2] + (q[2] - p[2]) * t / d;
      if (world.streetCls(x, z, .45) >= 0 || world.trafficSurfaceAt(x, z, p[1], .8) || world.containsBuilding?.(x, z, .55) || underRamp(world, x, p[1], z)) return false;
    }
    return true;
  };
  for (const bed of beds) {
    if (taken.has(bed)) continue;
    for (let more = true; more;) {
      more = false;
      const run = bed.run, end = run.at(-1), [tx, tz] = heading(run.at(-3), end);
      let next = null, best = 9;
      for (const other of beds) {
        if (other === bed || taken.has(other)) continue;
        const start = other.run[0], d = Math.hypot(start[0] - end[0], start[2] - end[2]);
        if (d >= best) continue;
        const [ux, uz] = heading(start, other.run[2]);
        if (tx * ux + tz * uz < .8 || d > 1 && (start[0] - end[0]) * tx + (start[2] - end[2]) * tz < d * .8) continue;
        if (paved(end, start, d)) { best = d; next = other; }
      }
      if (!next) break;
      const steps = Math.ceil(best / 1.4), start = next.run[0];
      for (let i = 1; i < steps; i++) run.push(end.map((v, k) => v + (start[k] - v) * i / steps));
      run.push(...(best < .5 ? next.run.slice(1) : next.run));
      taken.add(next); more = true;
    }
  }
  for (let i = beds.length - 1; i >= 0; i--) if (taken.has(beds[i])) beds.splice(i, 1);
  return beds;
}

export function bushMesh(rows, name) {
  const geometry = hedgeGeometry(), cell = new Float32Array(rows.length), o = new THREE.Object3D(), tint = new THREE.Color();
  const mesh = new THREE.InstancedMesh(geometry, bushMaterials().leaf, rows.length);
  rows.forEach(([x, y, z, w, h, yaw, kind], i) => {
    o.position.set(x, y, z); o.rotation.set(0, yaw, 0); o.scale.set(w, h, w); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix);
    tint.setRGB(.82, .83, .76).multiplyScalar(.76 + R() * .28); mesh.setColorAt(i, tint);
    cell[i] = kind;
  });
  geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 1));
  mesh.customDepthMaterial = bushMaterials().depth;
  mesh.receiveShadow = true; mesh.name = name; mesh.computeBoundingSphere();
  return mesh;
}
let shared = null;
const bushMaterials = () => shared ||= { leaf: cardFoliageMaterial('hedge', { wind: .6, alphaTest: .45 }), depth: cardDepthMaterial(.45) };

export function plantedMedians(world, runs, { low = false } = {}) {
  const tiles = new Tiles(TILE), bushes = new Map(), trees = [], matrix = new THREE.Matrix4(), scale = new THREE.Vector3();
  const bush = (x, z, row) => { const k = Math.floor(x / TILE) + ':' + Math.floor(z / TILE); if (!bushes.has(k)) bushes.set(k, []); bushes.get(k).push(row); };
  // no bed under the flyovers round the station: its trees stood up through the deck, and it ran into the ramps
  const clear = runs.flatMap((run) => {
    const parts = [[]];
    for (const p of run) if (!underJunctionSpan(p[0], p[2], 1)) parts.at(-1).push(p); else if (parts.at(-1).length) parts.push([]);
    return parts.filter((part) => part.length > 3);
  });
  for (const run of clear) {
    const half = bedHalf(run), at = [0];
    for (let i = 1; i < run.length; i++) at.push(at[i - 1] + Math.hypot(run[i][0] - run[i - 1][0], run[i][2] - run[i - 1][2]));
    const total = at.at(-1);
    // the normal at each point, from its neighbours, so consecutive pieces share an edge
    const normal = run.map((_, i) => {
      const a = run[Math.max(0, i - 1)], b = run[Math.min(run.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      return [(b[2] - a[2]) / l, (a[0] - b[0]) / l];
    });
    const P = (i, off, h) => [run[i][0] + normal[i][0] * off, run[i][1] + h, run[i][2] + normal[i][1] * off];
    // Two spans at a time: 2.5 m of kerb is one painted block.
    for (let i = 0; i < run.length - 1; i += 2) {
      const j = Math.min(i + 2, run.length - 1), [nx, nz] = normal[i], paint = (i / 2) % 2 ? YELLOW : BLACK;
      const wall = tiles.get(run[i][0], run[i][2], 'Planted divider kerb'), soil = tiles.get(run[i][0], run[i][2], 'Planted divider soil');
      const inner = half - WALL;
      soil.quad(P(i, -inner, KERB - .05), P(i, inner, KERB - .05), P(j, inner, KERB - .05), P(j, -inner, KERB - .05), [0, 1, 0], null, SOIL);
      for (const side of [-1, 1]) {
        const o = half * side, q = inner * side, want = [nx * side, 0, nz * side];
        wall.quad(P(i, o, -.12), P(j, o, -.12), P(j, o, KERB), P(i, o, KERB), want, null, paint);
        wall.quad(P(i, q, KERB), P(j, q, KERB), P(j, o, KERB), P(i, o, KERB), [0, 1, 0], null, STONE);
        // the grille: a post and two flat rails, drawn from both sides
        const r = (half - WALL / 2) * side, tx = -nz * .025, tz = nx * .025, foot = P(i, r, KERB), head = P(i, r, RAIL + .05);
        wall.quad([foot[0] - tx, foot[1], foot[2] - tz], [foot[0] + tx, foot[1], foot[2] + tz], [head[0] + tx, head[1], head[2] + tz], [head[0] - tx, head[1], head[2] - tz], want, null, GREEN);
        for (const h of [.5, RAIL]) wall.quad(P(i, r, h - .025), P(j, r, h - .025), P(j, r, h + .025), P(i, r, h + .025), want, null, GREEN);
      }
    }
    // the ends of the bed
    for (const [i, dir] of [[0, -1], [run.length - 1, 1]]) {
      const [nx, nz] = normal[i];
      const wall = tiles.get(run[i][0], run[i][2], 'Planted divider kerb'), want = [-nz * dir, 0, nx * dir], q = half - WALL / 2;
      wall.quad(P(i, -half, -.12), P(i, half, -.12), P(i, half, KERB), P(i, -half, KERB), want, null, YELLOW);
      for (const h of [.5, RAIL]) wall.quad(P(i, -q, h - .025), P(i, q, h - .025), P(i, q, h + .025), P(i, -q, h + .025), want, null, GREEN);
      for (const o of [-q, q]) wall.quad(P(i, o - .025, KERB), P(i, o + .025, KERB), P(i, o + .025, RAIL + .05), P(i, o - .025, RAIL + .05), want, null, GREEN);
    }
    let i = 0, next = 5 + R() * 6;
    for (let s = .6; s < total - .5; s += 1.1 + R() * .5) {
      while (i < run.length - 2 && at[i + 1] < s) i++;
      const t = (s - at[i]) / (at[i + 1] - at[i] || 1), a = run[i], b = run[i + 1], off = (R() - .5) * half * .5;
      const x = a[0] + (b[0] - a[0]) * t + normal[i][0] * off, z = a[2] + (b[2] - a[2]) * t + normal[i][1] * off, y = a[1] + (b[1] - a[1]) * t + KERB - .05;
      if (s > next && total > 14) {
        next = s + 13 + R() * 9;
        if (world.overheadAt(x, z) == null) {
          const size = .5 + R() * .22;
          matrix.makeRotationY(R() * 6.283).scale(scale.setScalar(size)).setPosition(x, y - .05, z);
          trees.push([2, ...matrix.elements, .84 + R() * .12, .88 + R() * .1, .8]);
          continue;
        }
      }
      if (R() < (low ? .3 : .07)) continue;   // the gap where a plant died
      const r = R(), kind = r < .2 ? 2 : r < .38 ? 1 : 0;
      bush(x, z, [x, y, z, (.85 + R() * .35) * (.6 + half * .55), .62 + R() * .36, R() * 6.283, kind]);
    }
  }
  const kerb = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88, side: THREE.DoubleSide });
  const meshes = tiles.meshes({ 'Planted divider kerb': kerb, 'Planted divider soil': soilBedMaterial() });
  for (const mesh of meshes) { mesh.boundingSphere = mesh.geometry.boundingSphere; mesh.userData.range = 380; }
  for (const rows of bushes.values()) { const mesh = bushMesh(rows, 'Planted divider bushes'); mesh.userData.range = 260; meshes.push(mesh); }
  return { meshes, trees };
}
