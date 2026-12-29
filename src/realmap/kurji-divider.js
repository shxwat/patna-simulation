// The low concrete divider of the Kurji - Digha road (Ashok Rajpath west of the Kurji bridge).
//
// verified: a plain straight-sided block painted in black and yellow panels past St. Michael's (rides of 2020, 2022, 2023
//   and 2025), bare grey concrete from Gate No. 93 (ride of 2025) through the Digha market (late 2025) and on to z -5660 (seen from above, March 2026), black and off-white at Digha Thana (photograph);
//   none between the Kurji bridge and Kurji More; between Gate No. 88 and 93 long stretches without blocks, only a level dusty
//   strip about 1 m wide with a broken white line on either side (rides of 2025 and 2026); an end is a plain square block.
// approx: panels .55 m long and .5 m high, scaled from the cars beside them; where each paint and each level strip begins; where the cuts are.
//   A cut is left at every mapped cross-over between the two carriageways.
// The two mapped centre lines stand 5 - 8 m apart, too close for city-medians.js, which wants a clear strip between them;
// from the Atal Path flyover on they are the closest, 5.1 - 6.5 m.
import * as THREE from 'three';
import { paint, merge } from '../core/geo.js';
import { SpatialGrid } from './city.js';

export const DIVIDER = { half: .19, height: .5, panel: .55, minGap: 6.2, haatGap: 4.9, maxGap: 9.4, zMin: -5990, zMax: -3525 };
const LEVEL = [[-4180, -4100], [-4330, -4240]];   // no blocks here, only the strip
const ROAD = /^ashok rajpath$/i, TILE = 180;

const segmentsOf = (streets, keep) => {
  const out = [];
  for (const road of streets) {
    if (!keep(road)) continue;
    const pts = road.ow === -1 ? road.pts.slice().reverse() : road.pts;
    for (let i = 1; i < pts.length; i++) {
      const [x, z] = pts[i - 1], [u, v] = pts[i], len = Math.hypot(u - x, v - z);
      if (len > .1) out.push({ x, z, tx: (u - x) / len, tz: (v - z) / len, len, road });
    }
  }
  return out;
};
const foot = (s, x, z) => {
  const t = Math.max(0, Math.min(s.len, (x - s.x) * s.tx + (z - s.z) * s.tz)), px = s.x + s.tx * t, pz = s.z + s.tz * t;
  return { t, px, pz, d: Math.hypot(px - x, pz - z) };
};
// its distance alone, or Infinity when that is surely more than `most`
const apart = (s, x, z, most) => {
  const t = Math.max(0, Math.min(s.len, (x - s.x) * s.tx + (z - s.z) * s.tz)), dx = s.x + s.tx * t - x, dz = s.z + s.tz * t - z;
  return dx * dx + dz * dz > (most + 1e-3) ** 2 ? Infinity : Math.hypot(dx, dz);
};

// Unbroken stretches of the line midway between the two carriageways, as [x, z] every 1.1 m (two panels).
export function dividerRuns(W, D = DIVIDER) {
  const inside = (road) => road.pts.some(([x, z]) => x > 2380 && x < 3080 && z < D.zMax + 30 && z > D.zMin - 60);
  const main = segmentsOf(W.streets, (r) => !r.br && ROAD.test(r.name || '') && r.ow && inside(r));
  const others = segmentsOf(W.streets, (r) => !r.br && !(ROAD.test(r.name || '') && r.ow) && inside(r));
  // the westbound carriageway leads, the other one is its partner
  const lead = main.filter((s) => s.tz < 0), partner = main.filter((s) => s.tz > 0);
  lead.sort((a, b) => b.z - a.z);
  const runs = [], step = D.panel * 2;
  let run = [], lastX = 0, lastZ = 0, have = false;
  const finish = () => { if (run.length >= 8) runs.push(run); run = []; have = false; };
  const midAt = (s, t) => {
    const x = s.x + s.tx * t, z = s.z + s.tz * t;
    if (z > D.zMax || z < D.zMin) return null;
    let best = null;
    for (const p of partner) {
      if (s.tx * p.tx + s.tz * p.tz > -.94) continue;
      if (best && apart(p, x, z, best.d) >= best.d) continue;
      best = foot(p, x, z);
    }
    if (!best || best.d < (z < -4790 ? D.haatGap : D.minGap) || best.d > (z > -3560 ? 11.5 : D.maxGap)) return null;   // they spread towards the Kurji bridge
    return [(x + best.px) / 2, (z + best.pz) / 2];
  };
  const open = (x, z) => {
    // only a way that reaches the divider cuts it; a lane that ends at the near carriageway does not
    for (const s of others) { const d = apart(s, x, z, 5.5); if (d < 5.5 && Math.abs(s.tx * lead[0].tx + s.tz * lead[0].tz) < .98) { if (d < 1.2) return true; if (reaches(s, x, z)) return true; } }
    const y = W.terrainAt(x, z);
    return W.dividerAt?.(x, z) || W.trafficSurfaceAt?.(x, z, y, .5) || W.containsBuilding?.(x, z, .3);
  };
  const least = (list, x, z) => { let d = Infinity; for (const m of list) d = Math.min(d, apart(m, x, z, d)); return d; };
  const reaches = (s, x, z) => {
    // the way passes through the strip between the two centre lines close to this point: keep 5 m on either side clear for
    // the turn. Where the lines are close, a lane that ends at the near one is within reach too, but outside the strip.
    let gap = 0;
    for (let t = 0; t <= s.len; t += .5) {
      const px = s.x + s.tx * t, pz = s.z + s.tz * t;
      if (Math.hypot(px - x, pz - z) > 5.5) continue;
      gap ||= least(lead, x, z) + least(partner, x, z);
      const a = least(lead, px, pz), b = least(partner, px, pz);
      if (a > 1 && b > 1 && a + b < gap + .5) return true;
    }
    return false;
  };
  for (const s of lead) {
    for (let t = 0; t <= s.len; t += .55) {
      const p = midAt(s, t);
      if (!p) { finish(); continue; }
      if (have) {
        const d = Math.hypot(p[0] - lastX, p[1] - lastZ);
        if (d < step) continue;
        if (d > step + 1.4) finish();
      }
      if (open(p[0], p[1])) { finish(); continue; }
      run.push(p); [lastX, lastZ] = p; have = true;
    }
  }
  finish();
  return runs;
}

// Dust over the gap between the two lanes, and the broken line on either side of it.
// The asphalt is drawn 5 cm above the ground.
function levelStrips(scene, terrain, runs, material) {
  const dust = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const line = material.clone(); line.polygonOffset = true; line.polygonOffsetFactor = -3; line.polygonOffsetUnits = -3;
  const across = [[-.85, 0], [-.5, .7], [-.15, .95], [.2, .85], [.5, .72], [.85, 0]], row = across.length;
  for (const run of runs) {
    const [x0, z0] = run[run.length >> 1], y0 = terrain.at(x0, z0), P = [], C = [], I = [], marks = [];
    run.forEach(([x, z], i) => {
      const [ax, az] = run[Math.max(0, i - 1)], [bx, bz] = run[Math.min(run.length - 1, i + 1)], len = Math.hypot(bx - ax, bz - az), nx = (bz - az) / len, nz = (ax - bx) / len;
      const end = Math.min(1, i / 3, (run.length - 1 - i) / 3);
      across.forEach(([u, cover], j) => {
        const px = x + nx * u, pz = z + nz * u;
        P.push(px - x0, terrain.at(px, pz) + .058 - y0, pz - z0);
        const t = .9 + .1 * Math.sin(px * 3.1 + pz * 1.7) * Math.cos(pz * .8);
        C.push(.34 * t, .27 * t, .185 * t, cover * end * (.68 + .22 * Math.sin(px * .9 + Math.sin(pz * .6) * 1.7) * Math.cos(pz * .23)));
        if (i && j) { const a = (i - 1) * row + j - 1, c = a + row; I.push(a, c, a + 1, a + 1, c, c + 1); }
      });
      // every third dash is half worn away
      for (const u of [-.62, .62]) {
        const g = new THREE.PlaneGeometry(.12, i % 3 ? .5 : .34).rotateX(-Math.PI / 2).rotateY(Math.atan2(bx - ax, bz - az)), px = x + nx * u, pz = z + nz * u;
        marks.push(paint(g.translate(px - x0, terrain.at(px, pz) + .064 - y0, pz - z0), i % 3 ? 0xc4c0b2 : 0x9d998d));
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setIndex(I);
    g.computeVertexNormals();
    if (g.attributes.normal.getY(row) < 0) { for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; g.setIndex(I); g.computeVertexNormals(); }
    const strip = new THREE.Group(), lod = new THREE.LOD(), a = new THREE.Mesh(g, dust), b = new THREE.Mesh(merge(marks), line);
    for (const m of marks) m.dispose();
    a.renderOrder = 1; b.renderOrder = 2; a.receiveShadow = b.receiveShadow = true; strip.add(a, b);
    lod.name = 'Kurji - Digha level strip'; lod.position.set(x0, y0, z0); lod.addLevel(strip, 0); lod.addLevel(new THREE.Group(), 320, .04); scene.add(lod);
  }
}

// The runs cut into blocks and level strips.
function parts(runs) {
  const blocks = [], strips = [];
  for (const run of runs) {
    let part = [], was = null;
    const close = () => { if (part.length >= 6) (was ? strips : blocks).push(part); part = []; };
    for (const p of run) {
      const level = LEVEL.some(([a, b]) => p[1] > a && p[1] < b);
      if (was !== null && level !== was) close();
      part.push(p); was = level;
    }
    close();
  }
  return { blocks, strips };
}

export function kurjiDivider(scene, W, terrain, material) {
  const { blocks: runs, strips } = parts(dividerRuns(W)), tiles = new Map(), grid = new SpatialGrid(15);
  const { half, height } = DIVIDER;
  levelStrips(scene, terrain, strips, material);
  const paintAt = (z) => z > -4365 ? [0x2d2b28, 0xc99a24] : z > -5690 ? [0x8f897d, 0x99927f] : [0x2c2b2a, 0xcfc8b6];
  // The shadow map holds the sunlit faces here. With the far ones, as elsewhere, the shadow of a block this low starts a
  // hand's breadth beside its foot, as a wavy dark line.
  material = material.clone(); material.shadowSide = THREE.FrontSide;
  // They stand 4 cm lower in it than they do in the picture, or they would shade themselves in stripes.
  const inShadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  inShadow.onBeforeCompile = (shader) => { shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y -= .04;'); };
  inShadow.customProgramCacheKey = () => 'divider shadow';
  let length = 0;
  for (const run of runs) {
    for (let i = 1; i < run.length; i++) {
      const [ax, az] = run[i - 1], [bx, bz] = run[i], [black, white] = paintAt(az), len = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az);
      length += len;
      const key = Math.floor(((ax + bx) / 2) / TILE) + ':' + Math.floor(((az + bz) / 2) / TILE);
      if (!tiles.has(key)) tiles.set(key, []);
      const ya = terrain.at(ax, az), yb = terrain.at(bx, bz), pitch = -Math.atan2(yb - ya, len);
      for (const [n, color] of [[.25, black], [.75, white]]) {
        // ends overlap 2 cm, so a bend shows no slit; the foot goes 12 cm under the road
        const g = new THREE.BoxGeometry(half * 2, height + .12, len / 2 + .02);
        const p = g.attributes.position;
        for (let k = 0; k < p.count; k++) if (p.getY(k) > 0) p.setX(k, p.getX(k) * .9);
        g.rotateX(pitch).rotateY(yaw).translate(ax + (bx - ax) * n, ya + (yb - ya) * n + (height - .12) / 2, az + (bz - az) * n);
        g.computeVertexNormals();
        tiles.get(key).push(paint(g, color));
      }
    }
    for (let i = 0; i < run.length - 1; i += 5) {
      const [ax, az] = run[i], [bx, bz] = run[Math.min(i + 5, run.length - 1)];
      const o = W.addOBB((ax + bx) / 2, (az + bz) / 2, half, Math.hypot(bx - ax, bz - az) / 2, Math.atan2(bx - ax, bz - az));
      o.divider = true; o.top = Math.max(terrain.at(ax, az), terrain.at(bx, bz)) + height;
      grid.addBox(o.x - 6, o.z - 6, o.x + 6, o.z + 6, o);
    }
  }
  for (const list of tiles.values()) {
    const g = merge(list); g.computeBoundingSphere();
    for (const p of list) p.dispose();
    const center = g.boundingSphere.center.clone(), { radius } = g.boundingSphere, m = new THREE.Mesh(g.translate(-center.x, -center.y, -center.z), material);
    m.name = 'Kurji - Digha divider'; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = inShadow;
    const lod = new THREE.LOD(); lod.name = m.name; lod.position.copy(center);
    lod.addLevel(m, 0); lod.addLevel(new THREE.Group(), 520 + radius, .04);
    scene.add(lod);
  }
  // stalls, parked bikes and walkers stay off it
  const before = W.dividerAt, found = new Set();
  W.dividerAt = (x, z) => {
    if (before?.(x, z)) return true;
    if (x < 2380 || x > 3090 || z < DIVIDER.zMin - 20 || z > DIVIDER.zMax + 20) return false;
    found.clear();
    for (const o of grid.around(x, z, 0, found)) {
      const dx = x - o.x, dz = z - o.z;
      if (Math.abs(dx * o.c - dz * o.s) < 2.3 && Math.abs(dx * o.s + dz * o.c) < o.hl + .5) return true;
    }
    return false;
  };
  return { runs: runs.length, strips: strips.length, length: Math.round(length), tiles: tiles.size };
}
