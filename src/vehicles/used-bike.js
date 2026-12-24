import * as THREE from 'three';
import { roadPaint } from './finish.js';

// The traffic pack's cruiser has no paint: its panels all point at bare metal patches of a shared atlas.
// Sort the body into panels by shape (metres, vehicle frame) and give each the finish it has on the street.
const flat = (name, color, roughness, metalness) => new THREE.MeshStandardMaterial({ name, color, roughness, metalness });
let finishes;
function makeFinishes() {
  const paint = new THREE.MeshPhysicalMaterial({
    name: 'carpaint', color: 0x5f0d12, roughness: .36, metalness: .12, clearcoat: .9, clearcoatRoughness: .1,
    side: THREE.DoubleSide, userData: { paint: true, real: true },
  });
  return {
    paint: roadPaint(paint),
    chrome: flat('chrome', 0xb4b8bc, .2, .92), alloy: flat('engine_alloy', 0x84878a, .42, .7),
    frame: flat('frame_black', 0x101113, .4, .15), seat: flat('seat_vinyl', 0x17130f, .62, 0),
    tyre: flat('tyre_rubber', 0x111112, .9, 0),
  };
}

// box: component bounds. x, y, z: centre of one triangle.
function panel({ min, max }, x, y, z) {
  const long = max.z - min.z, wide = max.x - min.x, tall = max.y - min.y;
  if (long > .85 && tall > .6) {   // frame, tank, seat and side covers are one piece
    if (y > .7 && z > -.02) return z < .36 ? 'paint' : 'frame';
    if (y > .66 && z < -.02) return 'seat';
    return Math.abs(x) > .07 && z < -.1 && y > .34 ? 'paint' : 'frame';
  }
  if (wide < .18 && long > .48 && tall < .46 && min.y > .2) return 'paint';   // both mudguards
  if (min.y > .75 && min.z > .45) return 'chrome';                            // headlamp bowl
  if (min.y > 1) return 'frame';                                              // grips, levers and mirrors
  if (max.z < -.8) return 'chrome';                                           // tail lamp shell
  if (min.y > .24 && min.z > -.25 && max.z < .3 && wide > .12) return 'alloy';// engine cases and barrel
  if (long > .9 || (min.y < .35 && long < .3 && tall > .3)) return 'chrome';  // exhaust, forks and dampers
  return 'frame';
}

export function dressUsedBike(root) {
  finishes ||= makeFinishes();
  root.updateMatrixWorld(true);
  const toRoot = root.matrixWorld.clone().invert(), meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push(o); });
  for (const mesh of meshes) {
    const wheel = /^wheel\d/.test(mesh.name) || /^wheel\d/.test(mesh.parent?.name || '');
    if (!wheel && !/_body/.test(mesh.material.name)) continue;
    const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const pos = source.attributes.position, matrix = toRoot.clone().multiply(mesh.matrixWorld), points = [];
    for (let i = 0; i < pos.count; i++) points.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(matrix));
    const sorted = new Map(), put = (key, i) => (sorted.get(key) || sorted.set(key, []).get(key)).push(i, i + 1, i + 2);
    if (wheel) {
      const box = new THREE.Box3().setFromPoints(points), hub = box.getCenter(new THREE.Vector3()), r = (box.max.y - box.min.y) / 2;
      const far = (p) => Math.hypot(p.y - hub.y, p.z - hub.z) / r;
      for (let i = 0; i < points.length; i += 3) put((far(points[i]) + far(points[i + 1]) + far(points[i + 2])) / 3 > .72 ? 'tyre' : 'rim', i);
    } else {
      // corners that share a position belong to the same panel
      const parent = points.map((_, i) => i - i % 3), seen = new Map();
      const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
      points.forEach((p, i) => {
        const key = p.toArray().map((v) => Math.round(v * 2000)).join();
        if (seen.has(key)) parent[find(i)] = find(seen.get(key)); else seen.set(key, i);
      });
      const boxes = new Map();
      points.forEach((p, i) => { const k = find(i); (boxes.get(k) || boxes.set(k, new THREE.Box3()).get(k)).expandByPoint(p); });
      for (let i = 0; i < points.length; i += 3) {
        const [a, b, c] = points.slice(i, i + 3);
        put(panel(boxes.get(find(i)), (a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3), i);
      }
    }
    for (const [key, index] of sorted) {
      const part = mesh.clone(false);
      part.geometry = source.clone().setIndex(index).toNonIndexed();
      part.material = finishes[key] || mesh.material;
      mesh.parent.add(part);
    }
    mesh.removeFromParent();
  }
}
