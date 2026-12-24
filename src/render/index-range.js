import * as THREE from 'three';

// A merged street block holds tens of thousands of small triangles, and one bounding box decides for all of them.
// Order its triangles along a curve that keeps neighbours together, then draw only the stretch of the index that
// reaches from the first cell in view to the last. Same triangles, same draw call; nothing in view is left out.
const SIDE = 8;   // cells along each edge of a block

// position of cell (x, y) on the Hilbert curve
function along(x, y) {
  let d = 0;
  for (let s = SIDE / 2; s > 0; s /= 2) {
    const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0;
    d += s * s * ((3 * rx) ^ ry);
    if (!ry) { if (rx) { x = SIDE - 1 - x; y = SIDE - 1 - y; } [x, y] = [y, x]; }
  }
  return d;
}
const ORDER = Array.from({ length: SIDE * SIDE }, (_, i) => along(i % SIDE, Math.floor(i / SIDE)));

// Reorders the triangle list `index` in place and returns its cells: { start, end, box }.
// A generator: it pauses every few thousand steps, so that the caller can go on with it in the next frame.
const SLICE = 4096;
export function* sortByCell(position, index) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const vertices = position.length / 3;
  for (let i = 0; i < vertices; i++) {
    const x = position[i * 3], z = position[i * 3 + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    if ((i + 1) % (SLICE * 4) === 0) yield;
  }
  const kx = SIDE / Math.max(x1 - x0, 1e-3) / 3, kz = SIDE / Math.max(z1 - z0, 1e-3) / 3, last = SIDE - 1;
  const triangles = index.length / 3, cellOf = new Uint8Array(triangles), source = new Uint32Array(index.length);
  const byCell = new Array(SIDE * SIDE), counts = new Uint32Array(SIDE * SIDE), next = new Uint32Array(SIDE * SIDE);
  for (let t = 0; t < triangles; t++) {
    const a = (source[t * 3] = index[t * 3]) * 3, b = (source[t * 3 + 1] = index[t * 3 + 1]) * 3, c = (source[t * 3 + 2] = index[t * 3 + 2]) * 3;
    const ax = position[a], bx = position[b], cx = position[c], ay = position[a + 1], by = position[b + 1], cy = position[c + 1];
    const az = position[a + 2], bz = position[b + 2], cz = position[c + 2];
    const i = Math.min(last, (ax + bx + cx - 3 * x0) * kx | 0), j = Math.min(last, (az + bz + cz - 3 * z0) * kz | 0);
    const k = cellOf[t] = ORDER[j * SIDE + i];
    const { min, max } = (byCell[k] ||= { start: 0, end: 0, box: new THREE.Box3() }).box;
    counts[k]++;
    min.x = Math.min(min.x, ax, bx, cx); min.y = Math.min(min.y, ay, by, cy); min.z = Math.min(min.z, az, bz, cz);
    max.x = Math.max(max.x, ax, bx, cx); max.y = Math.max(max.y, ay, by, cy); max.z = Math.max(max.z, az, bz, cz);
    if ((t + 1) % SLICE === 0) yield;
  }
  let start = 0;
  counts.forEach((n, k) => {
    next[k] = start;
    if (n) { byCell[k].start = start; byCell[k].end = start + n * 3; }
    start += n * 3;
  });
  for (let t = 0; t < triangles; t++) {
    const k = cellOf[t];
    index[next[k]++] = source[t * 3]; index[next[k]++] = source[t * 3 + 1]; index[next[k]++] = source[t * 3 + 2];
    if ((t + 1) % (SLICE * 4) === 0) yield;
  }
  return byCell.filter(Boolean);
}

const view = new THREE.Frustum(), matrix = new THREE.Matrix4();
function range(geometry, cells, camera) {
  view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
  let first = 0, last = cells.length - 1;
  while (first <= last && !view.intersectsBox(cells[first].box)) first++;
  while (last > first && !view.intersectsBox(cells[last].box)) last--;
  if (first > last) geometry.setDrawRange(0, 0);
  else geometry.setDrawRange(cells[first].start, cells[last].end - cells[first].start);
}
const whole = (geometry) => geometry.setDrawRange(0, Infinity);

// For fixed batches in world space only: the cells are tested without the mesh's own transform.
export function drawInView(mesh, cells) {
  for (const { box } of cells) box.expandByScalar(.5);   // room for depth offsets and rounding, as in TileBounds
  mesh.onBeforeRender = (renderer, scene, camera, geometry) => range(geometry, cells, camera);
  mesh.onAfterRender = (renderer, scene, camera, geometry) => whole(geometry);
  mesh.onBeforeShadow = (renderer, object, camera, shadowCamera, geometry) => range(geometry, cells, shadowCamera);
  mesh.onAfterShadow = (renderer, object, camera, shadowCamera, geometry) => whole(geometry);
}
