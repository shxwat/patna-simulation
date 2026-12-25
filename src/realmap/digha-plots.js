// The plots round Gate No. 93 whose mapped footprint does not agree with what stands on them, and the overhead water tank.
//
// verified (aerial picture, laid over the mapped footprints by the two roofs south of the road): a round white
//   overhead tank, 10.5 m across, some 4 m behind the river-side edge of the road and just east of the gate's lane, with
//   trees on both sides; the long hall with the pink roof stands behind it. The footprint map draws tank and hall as one.
// approx: the tank's middle (within some 4 m), its height, its legs and rings, which the picture from above does not show.
import * as THREE from 'three';
import { LandmarkKit, frame, placeLandmark, roundMaterial, takeGround } from './kurji-kit.js';
import { centroid } from './houses.js';
import { plantTree } from './kurji-ground.js';
import { STORE } from './digha-store.js';

const TANK = { x: 2823.6, z: -4348.6 }, WHITE = 0xe3e1d8, STAIN = 0xc9c5b8, RAIL = 0x8c9aa0, STONE = 0x9c9384;
// [a point in the footprint, what becomes of it]
const PLOTS = [
  { x: 2828, z: -4344, trim: [[2872, -4337], [2869.4, -4326.6], [2836.2, -4334.8], [2838.7, -4345.2]] },   // the hall without the tank
  { x: 2782, z: -4414, inside: 12.7 }, { x: 2785, z: -4388, inside: 3.6 },                                      // taken in by the store and the arcade
];

function tank() {
  const k = new LandmarkKit(), H = 15.5, legs = 10, r = 4.25;
  k.cyl(4.75, 4.75, -.8, .35, 0, 0, STONE, 24);
  for (let i = 0; i < legs; i++) {
    const a = i / legs * Math.PI * 2, c = 2 * r * Math.sin(Math.PI / legs);
    k.cyl(.26, .24, -.2, H + .1, Math.sin(a) * r, Math.cos(a) * r, STAIN, 10);
    for (const y of [3.9, 7.7, 11.5]) k.add(new THREE.BoxGeometry(c, .4, .26).translate(0, y, r * Math.cos(Math.PI / legs)).rotateY(a + Math.PI / legs), WHITE);
  }
  // the shaft with the pipes, a ring beam, the coned floor and the drum under a flat dome
  k.cyl(.8, .8, 0, H + 1, 0, 0, STAIN, 14).cyl(.14, .14, 0, H + 1, 1.05, .3, 0x55707e, 8).cyl(.14, .14, 0, H + 1, -1, .5, 0x55707e, 8);
  k.cyl(4.6, 4.6, H, H + .5, 0, 0, WHITE, 32).cyl(4.5, 5.25, H + .5, H + 1.7, 0, 0, STAIN, 32).cyl(5.25, 5.25, H + 1.7, H + 6, 0, 0, WHITE, 36);
  k.cyl(5.75, 5.75, H + 1.55, H + 1.72, 0, 0, STAIN, 36).cyl(5.42, 5.42, H + 6, H + 6.22, 0, 0, STAIN, 36).cyl(5.3, .8, H + 6.22, H + 7.3, 0, 0, WHITE, 36).cyl(.55, .55, H + 7.2, H + 7.75, 0, 0, STAIN, 12).cyl(.7, .15, H + 7.75, H + 7.95, 0, 0, WHITE, 12);
  // green-black damp under the rim, the gallery's rail, the ladder
  for (let i = 0; i < 64; i++) { const a = i * 2.399, l = .3 + (i * 7 % 13) ** 2 * .012; k.add(new THREE.PlaneGeometry(.05 + (i % 5) * .035, l).translate(0, H + 6 - l / 2, 5.256).rotateY(a), i % 3 ? 0xc3bfb1 : 0xa9a697); }
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, c = 2 * 5.68 * Math.sin(Math.PI / 28); k.box(.045, 1, .045, Math.sin(a) * 5.68, H + 1.72, Math.cos(a) * 5.68, RAIL); for (const y of [.5, 1]) k.add(new THREE.BoxGeometry(c, .04, .04).translate(0, H + 1.72 + y, 5.68 * Math.cos(Math.PI / 28)).rotateY(a + Math.PI / 28), RAIL); }
  for (const s of [-.22, .22]) k.box(.05, H + 2.4, .05, s, 0, -5.9, RAIL);
  for (let y = .4; y < H + 2.3; y += .4) k.box(.44, .035, .035, 0, y, -5.9, RAIL);
  for (const y of [3.9, 7.7, 11.5]) for (const s of [-.22, .22]) k.box(.05, .05, 1.8, s, y + .1, -5.05, RAIL);
  return k;
}
const tankFar = () => { const k = new LandmarkKit(); for (let i = 0; i < 10; i++) k.box(.48, 15.6, .48, Math.sin(i * Math.PI / 5) * 4.25, 0, Math.cos(i * Math.PI / 5) * 4.25, STAIN); return k.cyl(4.6, 5.25, 15.5, 17.2, 0, 0, STAIN, 14).cyl(5.35, 5.35, 17.2, 21.6, 0, 0, WHITE, 14).cyl(5.3, .8, 21.7, 22.8, 0, 0, WHITE, 14); };

const inside = (pts, x, z) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [ax, az] = pts[i], [bx, bz] = pts[j]; if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c; } return c; };
// the nearest point of a ring, or the point itself when it lies in it
function into(pts, x, z) {
  if (inside(pts, x, z)) return [x, z];
  let best = Infinity, at = [x, z];
  pts.forEach(([ax, az], i) => {
    const [bx, bz] = pts[(i + 1) % pts.length], t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2))), u = ax + (bx - ax) * t, v = az + (bz - az) * t, d = (u - x) ** 2 + (v - z) ** 2;
    if (d < best) { best = d; at = [u, v]; }
  });
  return at;
}

// The tiles carry the walls of every footprint ready made: before a tile goes in, its records and those walls are put right.
function correct(W, terrain) {
  const tiles = W.streetTiles, install = tiles?.onInstall;
  if (!install) return;
  tiles.onInstall = (tile, list, foliage) => {
    for (const plot of PLOTS) {
      const b = list.find((r) => !r.estimated && inside(r.pts, plot.x, plot.z));
      if (!b) continue;
      const old = b.pts, ground = terrain.at(plot.x, plot.z), [cx, cz] = plot.trim ? centroid(plot.trim) : [];
      // a hand inside the dressed walls, as everywhere in the tiles
      const ring = plot.trim?.map(([x, z]) => { const l = Math.hypot(cx - x, cz - z); return [x + (cx - x) / l * .8, z + (cz - z) / l * .8]; });
      for (const mesh of tile.mesh?.children || []) {
        if (!mesh.castShadow) continue;   // the walls; the street does not cast
        const p = mesh.geometry.attributes.position; let touched = false;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), z = p.getZ(i);
          if (Math.abs(x - plot.x) > 60 || Math.abs(z - plot.z) > 60 || !inside(old, x, z)) continue;
          if (plot.trim) { const [u, v] = into(ring, x, z); p.setX(i, u); p.setZ(i, v); } else p.setY(i, Math.min(p.getY(i), ground + plot.inside));
          touched = true;
        }
        if (touched) p.needsUpdate = true;
      }
      if (plot.trim) b.pts = plot.trim.map((q) => q.slice()); else { b.noDetail = true; b.h = Math.min(b.h, plot.inside); }
    }
    install(tile, list, foliage);
  };
}

export function dighaPlots(scene, W, terrain) {
  correct(W, terrain);
  const solid = roundMaterial();
  const F = frame(TANK.x, TANK.z, -.9738, -.2274), y = terrain.at(F.x, F.z);
  placeLandmark(scene, { solid, print: solid, glass: solid }, 'Overhead tank, Gate No. 93', tank(), tankFar(), F, y, { swap: 380, range: 2600 });
  W.addOBB(F.x, F.z, 3.4, 4.5, F.yaw, y - .3, 17); W.addOBB(F.x, F.z, 4.5, 3.4, F.yaw, y - .3, 17);
  takeGround(W, F, 0, 0, 4.9, 4.9);
  for (const [x, z, s, kind] of [[2821.5, -4334.5, .62, 0], [2829.5, -4339.8, .5, 1], [2832.5, -4350.5, .55, 0]]) if (W.streetCls(x, z, 1) < 0) plantTree(W, terrain, x, z, s, kind);
  return { tank: [TANK.x, TANK.z], store: [STORE.x, STORE.z] };
}
