// Modelling kit for the landmarks of the Kurji - Digha road (kurji-landmarks.js): outsides only, nothing indoors.
// Everything solid of one landmark is one mesh, everything printed one mesh, every pane one mesh. The far stand-in
// keeps the outline and the main colours, so a landmark never pops out of the skyline.
import * as THREE from 'three';
import { merge, paint } from '../core/geo.js';
import { stoneLook } from './road-look.js';
import { plainBox } from './plain-loops.js';

export class LandmarkKit {
  constructor() { this.solid = []; this.print = []; this.glass = []; }

  add(geometry, color) { this.solid.push(paint(geometry, color)); return this; }
  // y0 is the foot of the piece
  box(w, h, d, x, y0, z, color, ry = 0) {
    const g = plainBox(w, h, d);
    if (ry) g.rotateY(ry);
    return this.add(g.translate(x, y0 + h / 2, z), color);
  }
  cyl(r0, r1, y0, y1, x, z, color, sides = 16) {
    const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, sides);
    if (sides === 8) g.rotateY(Math.PI / 8);
    return this.add(g.translate(x, (y0 + y1) / 2, z), color);
  }
  dome(r, h, x, y0, z, color, seg = 20) {
    const pts = [];
    for (let i = 0; i <= 9; i++) { const a = i / 9 * Math.PI / 2; pts.push(new THREE.Vector2(Math.max(.001, Math.cos(a) * r * (1 + .05 * Math.sin(2 * a))), Math.sin(a) * h)); }
    return this.add(new THREE.LatheGeometry(pts, seg).translate(x, y0, z), color);
  }
  ball(r, x, y, z, color) { return this.add(new THREE.SphereGeometry(r, 8, 6).translate(x, y, z), color); }
  cross(h, x, y0, z, color, t = .12) { this.box(t, h, t, x, y0, z, color); return this.box(h * .58, t, t, x, y0 + h * .62, z, color); }
  // a draped standing figure for a niche
  figure(h, x, y0, z, color = 0xe4dfd2, turn = 0) {
    const s = h / 1.75, robe = [[.27, 0], [.25, .3], [.2, .8], [.21, 1.1], [.23, 1.32], [.12, 1.46], [.001, 1.5]].map(([r, y]) => new THREE.Vector2(r * s, y * s));
    this.add(new THREE.LatheGeometry(robe, 10).translate(x, y0, z), color);
    this.add(new THREE.SphereGeometry(.125 * s, 9, 7).translate(x, y0 + 1.6 * s, z + .02 * s), color);
    for (const side of [-1, 1]) this.add(new THREE.CylinderGeometry(.05 * s, .06 * s, .5 * s, 6).rotateX(-.95).rotateY(-side * .45 + turn).translate(x + side * .19 * s, y0 + 1.17 * s, z + .16 * s), color);
    return this;
  }
  // the band round an arched opening that faces +z: pointed (rise > .5) or round (rise = .5)
  arch(w, spring, band, x, y0, z, depth, color, { rise = .5, feet = true } = {}) {
    const inner = archLine(w, spring, rise), outer = archLine(w + band * 2, spring, rise);
    if (!feet) { inner.shift(); inner.pop(); outer.shift(); outer.pop(); }
    const shape = new THREE.Shape([...outer, ...inner.reverse()].map(([a, b]) => new THREE.Vector2(a, b)));
    return this.add(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(x, y0, z), color);
  }
  // the filled opening itself, as a flat panel facing +z
  archPanel(w, spring, x, y0, z, color, rise = .5) {
    const shape = new THREE.Shape(archLine(w, spring, rise).map(([a, b]) => new THREE.Vector2(a, b)));
    return this.add(new THREE.ShapeGeometry(shape).translate(x, y0, z), color);
  }
  pane(w, h, x, y0, z, ry = 0) { this.glass.push(new THREE.PlaneGeometry(w, h).translate(0, 0, z).rotateY(ry).translate(ry ? 0 : x, y0 + h / 2, 0)); return this; }
  // a printed face; region = [u0, v0, u1, v1] on the atlas, optional pointed or round head
  face(region, w, h, x, y0, z, { ry = 0, spring = 0, rise = .5 } = {}) {
    const [u0, v0, u1, v1] = region;
    const g = spring ? new THREE.ShapeGeometry(new THREE.Shape(archLine(w, spring, rise).map(([a, b]) => new THREE.Vector2(a, b)))) : new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, u0 + (u1 - u0) * (p.getX(i) / w + .5), v0 + (v1 - v0) * p.getY(i) / h);
    this.print.push((ry ? g.rotateY(ry) : g).translate(x, y0, z));
    return this;
  }
  // everything already in `from` once more, turned about the vertical axis and moved
  stamp(from, ry, x, z) {
    for (const key of ['solid', 'print', 'glass']) for (const g of from[key]) this[key].push(g.clone().rotateY(ry).translate(x, 0, z));
    return this;
  }
  get triangles() { let n = 0; for (const g of [...this.solid, ...this.print, ...this.glass]) n += (g.index ? g.index.count : g.attributes.position.count) / 3; return n; }
}

// outline of an arched opening from the left foot to the right foot; rise is the height of the head over its width
export function archLine(w, spring, rise = .5, steps = 7) {
  const r = w / 2, out = [[-r, 0], [-r, spring]];
  if (rise <= .5) for (let i = 1; i < steps * 2; i++) { const a = Math.PI * (1 - i / (steps * 2)); out.push([Math.cos(a) * r, spring + Math.sin(a) * w * rise]); }
  else {
    const H = w * rise, R = (r * r + H * H) / (2 * r), top = Math.asin(Math.min(1, H / R));   // two arcs that meet in a point
    for (let i = 1; i <= steps; i++) { const a = top * i / steps; out.push([-r + R - Math.cos(a) * R, spring + Math.sin(a) * R]); }
    for (let i = steps - 1; i >= 1; i--) { const a = top * i / steps; out.push([r - R + Math.cos(a) * R, spring + Math.sin(a) * R]); }
  }
  out.push([r, spring], [r, 0]);
  return out;
}

// Printed sheets are drawn at half size on the low setting. kurji-digha.js sets this before anything is built.
export const SHEET = { k: 1, anisotropy: 8 };

let shared = null;
// Without an atlas: the materials made earlier by the landmarks, or plain ones.
export function landmarkMaterials(atlas = null) {
  if (shared && (!atlas || shared.print.map === atlas)) return shared;
  shared = {
    solid: shared?.solid ?? stoneLook({ roughness: .84 }, { ashlar: 0, grain: .34 }),
    print: new THREE.MeshStandardMaterial({ map: atlas, roughness: .62, emissive: 0xffffff, emissiveMap: atlas, emissiveIntensity: 0 }),
    glass: shared?.glass ?? new THREE.MeshStandardMaterial({ color: 0x27302f, roughness: .16, metalness: .3, emissive: 0xffc983, emissiveIntensity: 0 }),
  };
  return shared;
}

// For round things: the look of `solid` reads its plaster along the axes and lights a drum as if it had four flat sides.
let round = null;
export const roundMaterial = () => round ||= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .84, envMapIntensity: .45 });

function meshes(kit, M, name) {
  const group = new THREE.Group();
  for (const key of ['solid', 'print', 'glass']) {
    if (!kit[key].length) continue;
    const list = kit[key].map((g) => { const n = g.index ? g.toNonIndexed() : g; if (key === 'glass') n.deleteAttribute('uv'); return n; });
    const g = merge(list); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, M[key]); m.name = name; m.castShadow = key === 'solid'; m.receiveShadow = true;
    group.add(m);
    for (const p of [...kit[key], ...list]) p.dispose();
  }
  return group;
}

// Front of the model (+z) turned to (ox, oz). Returns the turn and a local-to-world function.
export function frame(x, z, ox, oz) {
  const yaw = Math.atan2(ox, oz), c = Math.cos(yaw), s = Math.sin(yaw);
  return { x, z, yaw, at: (a, d = 0) => [x + a * c + d * s, z - a * s + d * c] };
}

export function placeLandmark(scene, M, name, near, far, F, y, { swap = 420, range = 2600 } = {}) {
  const lod = new THREE.LOD(); lod.name = name;
  lod.addLevel(meshes(near, M, name), 0);
  lod.addLevel(meshes(far, M, name + ' (far)'), swap, .06);
  lod.addLevel(new THREE.Group(), range, .04);
  lod.position.set(F.x, y, F.z); lod.rotation.y = F.yaw;
  scene.add(lod);
  return lod;
}

// Parts already in metres of the frame F, one mesh per material, drawn within `range` of the camera.
// A printed face lies on a solid that already casts the shadow; castPrint is for sheets that stand alone.
export function placeParts(scene, { name, F, y, groups, range = 600, castPrint = false }) {
  const group = new THREE.Group();
  for (const [list, material] of groups) {
    if (!list.length) continue;
    const flat = list.map((g) => g.index ? g.toNonIndexed() : g), g = merge(flat); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, material); m.name = name; m.receiveShadow = true; m.castShadow = !material.map || castPrint;
    group.add(m);
    for (const p of new Set([...list, ...flat])) p.dispose();
  }
  const lod = new THREE.LOD(); lod.name = name;
  lod.addLevel(group, 0); lod.addLevel(new THREE.Group(), range, .04);
  lod.position.set(F.x, y, F.z); lod.rotation.y = F.yaw;
  scene.add(lod);
  return lod;
}

// A flat piece with corners a, b, c, d (left foot, right foot, right head, left head seen from its front) and a print.
export function quadFace([u0, v0, u1, v1], a, b, c, d) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
  g.computeVertexNormals();
  return g;
}

// One sheet of printed regions. cell(name, x, y, w, h, draw) reserves and draws one.
export function printSheet(width, height, paintCells) {
  const canvas = document.createElement('canvas'); canvas.width = width * SHEET.k; canvas.height = height * SHEET.k;
  const g = canvas.getContext('2d'), regions = {}, e = 1.5;
  g.scale(SHEET.k, SHEET.k);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  paintCells(g, (name, x, y, w, h, draw) => {
    regions[name] = [(x + e) / width, 1 - (y + h - e) / height, (x + w - e) / width, 1 - (y + e) / height];
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); draw(w, h); g.restore();
  });
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = SHEET.anisotropy;
  return { map, regions, material: new THREE.MeshStandardMaterial({ map, roughness: .82 }) };
}

// ---- where things stand on Ashok Rajpath
const ROAD = /^ashok rajpath$/i;
// The outer edge of the road between two chainages z0 < z1, `out` metres from the centre line of the carriageway on that
// side: river = true for the eastbound one. Points every `step` metres with n towards the road and t along it (+z).
export function roadside(W, z0, z1, river, out, step = 3) {
  const segs = [];
  for (const s of W.streets) {
    if (s.br || !s.ow || !ROAD.test(s.name || '')) continue;
    const pts = s.ow === -1 ? s.pts.slice().reverse() : s.pts;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az);
      if (l > .1 && (bz > az) === river && ax > 2050 && ax < 3100) segs.push(river ? { ax, az, bx, bz, l } : { ax: bx, az: bz, bx: ax, bz: az, l });
    }
  }
  segs.sort((a, b) => a.az - b.az);
  const line = [];
  for (const s of segs) {
    const tx = (s.bx - s.ax) / s.l, tz = (s.bz - s.az) / s.l, sign = river ? 1 : -1, nx = tz * sign, nz = -tx * sign;   // away from the road
    for (let d = 0; d < s.l; d += .5) {
      const x = s.ax + tx * d + nx * out, z = s.az + tz * d + nz * out;
      if (z < z0 || z > z1) continue;
      const last = line.at(-1);
      if (last && Math.hypot(last.x - x, last.z - z) < step - .01) continue;
      line.push({ x, z, tx, tz, nx: -nx, nz: -nz });
    }
  }
  return line;
}

// Ground taken by something built here: no parked bikes, stalls or walls of the generic roadside, no trees, no grass.
export function takeGround(W, F, a, d, hw, hl, pad = .5) {
  const spots = W.kurjiGround ||= [], r = Math.min(4, Math.max(1.2, Math.min(hw, hl) + pad)), step = r * 1.2;
  const n = Math.max(1, Math.ceil(hw * 2 / step)), m = Math.max(1, Math.ceil(hl * 2 / step));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) spots.push([...F.at(a - hw + (i + .5) * 2 * hw / n, d - hl + (j + .5) * 2 * hl / m), r]);
  const bit = (W.osm?.land?.cell || 8) / 4;
  for (let u = -hw - pad; u <= hw + pad; u += bit * .7) for (let v = -hl - pad; v <= hl + pad; v += bit * .7) holdFrontage(W, ...F.at(a + u, d + v));
}

// One spot of the roadside that the generic walls, stalls and parked bikes leave alone. Unlike takeGround it stays paved
// and keeps its electric poles.
export function holdFrontage(W, x, z) {
  const { frontage, land } = W.osm || {};
  if (!frontage) return;
  if (!W.kurjiFrontage) { W.kurjiFrontage = true; W.osm.frontage = frontage.slice(); }
  const width = land.w * 4, size = land.cell / 4, i = Math.floor((land.x1 - x) / size), j = Math.floor((z - land.z0) / size);
  if (i >= 0 && j >= 0 && i < land.h * 4 && j < width) { const k = i * width + j; W.osm.frontage[k >>> 3] |= 1 << (k & 7); }
}
