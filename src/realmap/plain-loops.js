// The city is thousands of small geometries, moved, unrolled and given normals by three.js one Vector3 at a time.
// The same sums over the plain Float32Array, number for number: whatever is not such an array goes the old way.
import * as THREE from 'three';

const { BufferGeometry, BufferAttribute, Box3 } = THREE, G = BufferGeometry.prototype, B = BufferAttribute.prototype;
const plain = (a) => a?.isBufferAttribute === true && a.itemSize === 3 && !a.normalized && a.array instanceof Float32Array;
const still = (g) => { for (const key in g.morphAttributes) if (g.morphAttributes[key]) return false; return true; };

const point = B.applyMatrix4;
B.applyMatrix4 = function applyMatrix4(m) {
  if (!plain(this)) return point.call(this, m);
  const p = this.array, [a, b, c, d, e, f, g, h, i, j, k, l, tx, ty, tz, tw] = m.elements;
  for (let o = 0, end = this.count * 3; o < end; o += 3) {
    const x = p[o], y = p[o + 1], z = p[o + 2], w = 1 / (d * x + h * y + l * z + tw);
    p[o] = (a * x + e * y + i * z + tx) * w; p[o + 1] = (b * x + f * y + j * z + ty) * w; p[o + 2] = (c * x + g * y + k * z + tz) * w;
  }
  return this;
};
const normal = B.applyNormalMatrix;
B.applyNormalMatrix = function applyNormalMatrix(m) {
  if (!plain(this)) return normal.call(this, m);
  const p = this.array, [a, b, c, d, e, f, g, h, i] = m.elements;
  for (let o = 0, end = this.count * 3; o < end; o += 3) {
    const u = p[o], v = p[o + 1], w = p[o + 2], x = a * u + d * v + g * w, y = b * u + e * v + h * w, z = c * u + f * v + i * w;
    const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    p[o] = x * s; p[o + 1] = y * s; p[o + 2] = z * s;
  }
  return this;
};
const boxOf = Box3.prototype.setFromBufferAttribute;
Box3.prototype.setFromBufferAttribute = function setFromBufferAttribute(a) {
  if (!plain(a)) return boxOf.call(this, a);
  const p = a.array, { min, max } = this;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let o = 0, end = a.count * 3; o < end; o += 3) {
    const x = p[o], y = p[o + 1], z = p[o + 2];
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
  }
  min.x = x0; min.y = y0; min.z = z0; max.x = x1; max.y = y1; max.z = z1;
  return this;
};
const sphere = G.computeBoundingSphere, box = new Box3();
G.computeBoundingSphere = function computeBoundingSphere() {
  const a = this.attributes.position;
  if (!plain(a) || !still(this)) return sphere.call(this);
  this.boundingSphere ??= new THREE.Sphere();
  const { center } = this.boundingSphere, p = a.array;
  box.setFromBufferAttribute(a).getCenter(center);
  const { x, y, z } = center; let far = 0;
  for (let o = 0, end = a.count * 3; o < end; o += 3) { const dx = x - p[o], dy = y - p[o + 1], dz = z - p[o + 2]; far = Math.max(far, dx * dx + dy * dy + dz * dz); }
  this.boundingSphere.radius = Math.sqrt(far);
  if (Number.isNaN(far)) sphere.call(this);   // it says what is wrong with the geometry
};
const unit = G.normalizeNormals;
G.normalizeNormals = function normalizeNormals() {
  const a = this.attributes.normal;
  if (!plain(a)) return unit.call(this);
  const p = a.array;
  for (let o = 0, end = a.count * 3; o < end; o += 3) {
    const x = p[o], y = p[o + 1], z = p[o + 2], s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
    p[o] = x * s; p[o + 1] = y * s; p[o + 2] = z * s;
  }
};
const normals = G.computeVertexNormals;
G.computeVertexNormals = function computeVertexNormals() {
  const { index, attributes: { position, normal } } = this;
  if (!plain(position) || normal && !plain(normal) || index && (index.normalized || !index.isBufferAttribute || index.count % 3) || !index && position.count % 3) return normals.call(this);
  const p = position.array, to = normal || new BufferAttribute(new Float32Array(3 * position.count), 3), n = to.array;
  if (normal) n.fill(0, 0, normal.count * 3); else this.setAttribute('normal', to);
  const ids = index?.array;
  for (let t = 0, end = index ? index.count : position.count; t < end; t += 3) {
    const a = (ids ? ids[t] : t) * 3, b = (ids ? ids[t + 1] : t + 1) * 3, c = (ids ? ids[t + 2] : t + 2) * 3, x = p[b], y = p[b + 1], z = p[b + 2];
    const ux = p[c] - x, uy = p[c + 1] - y, uz = p[c + 2] - z, vx = p[a] - x, vy = p[a + 1] - y, vz = p[a + 2] - z;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (!ids) { n[a] = n[b] = n[c] = nx; n[a + 1] = n[b + 1] = n[c + 1] = ny; n[a + 2] = n[b + 2] = n[c + 2] = nz; continue; }
    // a triangle with one corner twice counts once there, as before
    const ax = n[a] + nx, ay = n[a + 1] + ny, az = n[a + 2] + nz, bx = n[b] + nx, by = n[b + 1] + ny, bz = n[b + 2] + nz, cx = n[c] + nx, cy = n[c + 1] + ny, cz = n[c + 2] + nz;
    n[a] = ax; n[a + 1] = ay; n[a + 2] = az; n[b] = bx; n[b + 1] = by; n[b + 2] = bz; n[c] = cx; n[c + 1] = cy; n[c + 2] = cz;
  }
  this.normalizeNormals(); to.needsUpdate = true;
};
const unroll = G.toNonIndexed;
G.toNonIndexed = function toNonIndexed() {
  if (!this.index || !still(this)) return unroll.call(this);
  for (const key in this.attributes) { const a = this.attributes[key]; if (!a.isBufferAttribute || !(a.array instanceof Float32Array)) return unroll.call(this); }
  const out = new BufferGeometry(), ids = this.index.array, count = ids.length;
  for (const key in this.attributes) {
    const { array: from, itemSize: size, normalized } = this.attributes[key], to = new Float32Array(count * size);
    if (size === 3) for (let i = 0, o = 0; i < count; i++, o += 3) { const a = ids[i] * 3; to[o] = from[a]; to[o + 1] = from[a + 1]; to[o + 2] = from[a + 2]; }
    else for (let i = 0, o = 0; i < count; i++) for (let k = 0, a = ids[i] * size; k < size; k++) to[o++] = from[a++];
    out.setAttribute(key, new BufferAttribute(to, size, normalized));
  }
  out.morphTargetsRelative = this.morphTargetsRelative;
  for (const { start, count: n, materialIndex } of this.groups) out.addGroup(start, n, materialIndex);
  return out;
};

// new BoxGeometry(w, h, d) already unrolled and without its uv, for pieces that are only painted and merged
let cube = null;
export function plainBox(w, h, d) {
  if (!(w > 0 && h > 0 && d > 0)) { const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.deleteAttribute('uv'); return g; }   // a side of nothing turns its faces about
  cube ||= new THREE.BoxGeometry(2, 2, 2).toNonIndexed();
  const g = new BufferGeometry(), from = cube.attributes.position.array, p = new Float32Array(from.length), half = [w / 2, h / 2, d / 2];
  for (let o = 0; o < p.length; o++) p[o] = from[o] * half[o % 3];
  g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('normal', new BufferAttribute(cube.attributes.normal.array.slice(), 3));
  return g;
}
