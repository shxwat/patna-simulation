import * as THREE from 'three';

// Barriers, lamp posts, studs and planting are laid out as long batches: one draw call, but a batch can reach over
// kilometres, and one block in view then draws all of it, twice with the sun's shadow. This keeps the batch and its
// single draw call and sends only the pieces that can be seen. The pieces are sorted into squares once; for a picture
// the squares in view, large enough to show and not behind houses are copied into a buffer of their own.
// Pieces the sun needs come first in it, so the shadow pass simply draws fewer.
// The batch itself stays as its owner made it: the swap lasts for one render, like the visibility in detail-cull.js.
const CELL = 48;            // metres
const FEWEST = 48;          // pieces: smaller batches are not worth the look,
const HEAVY = 20000;        // unless they have this many triangles all together
const SPREAD = 90;          // metres of radius: a batch that is close together is seen whole anyway
const FAINT = .1;            // of a pixel: a square whose pieces cover less than this all together leaves no mark
const LAMP = 9;             // a lit piece counts as this much larger, it can bloom
const MARGIN = 14;          // metres a square may lie outside the picture when the buffer is filled anew
const SUN = 330;            // metres from the eye: the far edge of the sun's box, the station's wide one included
const RESTLESS = 40;        // rewrites by its owner after which a batch is left alone

const matrix = new THREE.Matrix4(), ball = new THREE.Sphere(), size = new THREE.Vector3();
const planes = Array.from({ length: 6 }, () => new THREE.Plane());

// how much of the picture one piece fills: a quarter of its surface, the mean seen from all sides
function surface(geometry) {
  const p = geometry.attributes.position, index = geometry.index, n = index ? index.count : p.count;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let sum = 0;
  for (let i = 0; i < n; i += 3) {
    a.fromBufferAttribute(p, index ? index.getX(i) : i); b.fromBufferAttribute(p, index ? index.getX(i + 1) : i + 1); c.fromBufferAttribute(p, index ? index.getX(i + 2) : i + 2);
    sum += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return sum / 4;
}

// asked each time: the lamps come on at dusk. Road studs throw headlights back in their own shader, which cannot be read here.
function lit(materials) {
  for (const m of materials) if (m.isMeshBasicMaterial || m.blending === THREE.AdditiveBlending || (m.emissive && m.emissiveIntensity > 0 && m.emissive.r + m.emissive.g + m.emissive.b > 0)) return true;
  return false;
}

function outside(box, frustum, margin) {
  for (const plane of frustum) {
    const n = plane.normal;
    const x = n.x > 0 ? box.max.x : box.min.x, y = n.y > 0 ? box.max.y : box.min.y, z = n.z > 0 ? box.max.z : box.min.z;
    if (n.x * x + n.y * y + n.z * z + plane.constant < -margin) return true;
  }
  return false;
}

const few = ({ count, geometry }) => count < FEWEST && (count < 6 || count * (geometry.index || geometry.attributes.position).count < HEAVY * 3);

export class InstanceThin {
  constructor() {
    this.enabled = new URLSearchParams(location.search).get('thin') !== '0';   // off to compare
    this.batches = new Map();
    this.refused = new WeakSet();
    this.swapped = [];
    this.front = new THREE.Vector3();
    this.stats = { batches: 0, pieces: 0, sent: 0, fills: 0 };
  }

  // Only plain, fixed batches. What a shader places by itself, or an owner moves, cannot be read here.
  consider(mesh) {
    if (!mesh.isInstancedMesh || mesh.children.length || this.batches.has(mesh) || this.refused.has(mesh)) return;
    if (few(mesh) || !mesh.boundingSphere) return;   // may still be filled
    const own = (name) => Object.hasOwn(mesh, name);
    let plain = mesh.instanceMatrix.usage === THREE.StaticDrawUsage && !mesh.morphTexture && mesh.frustumCulled && !mesh.customDepthMaterial?.userData.keep &&
      !own('onBeforeRender') && !own('onAfterRender') && !own('onBeforeShadow') && !own('onAfterShadow');
    for (const name in mesh.geometry.attributes) if (mesh.geometry.attributes[name].isInstancedBufferAttribute) plain = false;
    if (!plain) { this.refused.add(mesh); return; }
    const batch = this.sort(mesh);
    if (!batch) { this.refused.add(mesh); return; }
    this.batches.set(mesh, batch);
    // The shadow pass takes the first pieces only. Set once: adding and deleting them each render would slow the mesh down.
    const current = () => { const now = this.batches.get(mesh); return now?.on ? now : null; };
    mesh.onBeforeShadow = () => { const now = current(); if (now) mesh.count = now.shade; };
    mesh.onAfterShadow = () => { const now = current(); if (now) mesh.count = now.sent; };
    mesh.addEventListener('dispose', () => { this.batches.delete(mesh); });
  }

  sort(mesh) {
    mesh.updateWorldMatrix(true, false);
    const { count, geometry, instanceMatrix, matrixWorld } = mesh, squares = new Map();
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    let largest = 0; const reach = new THREE.Box3();
    for (let i = 0; i < count; i++) {
      matrix.fromArray(instanceMatrix.array, i * 16).premultiply(matrixWorld);
      const scale = matrix.getMaxScaleOnAxis();
      ball.copy(geometry.boundingSphere).applyMatrix4(matrix);
      if (!(scale > 0)) ball.radius = 0;   // a piece taken away by its owner
      largest = Math.max(largest, scale);
      const { x, y, z } = ball.center, r = ball.radius, key = Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);
      let square = squares.get(key); if (!square) squares.set(key, square = { box: new THREE.Box3(), pieces: [], state: 0 });
      square.pieces.push(i);
      const { min, max } = square.box;
      min.set(Math.min(min.x, x - r), Math.min(min.y, y - r), Math.min(min.z, z - r)); max.set(Math.max(max.x, x + r), Math.max(max.y, y + r), Math.max(max.z, z + r));
      reach.min.min(min); reach.max.max(max);
    }
    if (reach.getSize(size).length() / 2 < SPREAD) return null;
    const matrices = new THREE.InstancedBufferAttribute(new Float32Array(count * 16), 16).setUsage(THREE.DynamicDrawUsage);
    const from = mesh.instanceColor, colors = from && new THREE.InstancedBufferAttribute(new from.array.constructor(count * from.itemSize), from.itemSize, from.normalized).setUsage(THREE.DynamicDrawUsage);
    const batch = { mesh, count, squares: [...squares.values()], reach, area: surface(geometry) * largest * largest, scale: largest, parts: [], materials: [mesh.material].flat(), shines: /stud|reflect/i.test(mesh.name), matrices, colors,
      version: instanceMatrix.version, colorVersion: from?.version, rewrites: 0, filled: false, on: false, sent: 0, shade: 0 };
    batch.world = matrixWorld.clone();
    reach.getCenter(size); batch.x = size.x; batch.y = size.y; batch.z = size.z; batch.r = reach.getSize(size).length() / 2;
    return batch;
  }

  // light: the sun camera's frustum when its map is drawn this time, else null
  begin(camera, pixels, light, horizon) {
    if (!this.enabled || !this.batches.size) return;
    const start = performance.now();
    const e = camera.matrixWorld.elements, ex = e[12], ey = e[13], ez = e[14];
    this.front.set(-e[8], -e[9], -e[10]);
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const view = this.view ||= new THREE.Frustum();
    view.setFromProjectionMatrix(matrix, camera.coordinateSystem);
    view.planes.forEach((plane, i) => planes[i].copy(plane));
    this.stats.sent = this.stats.pieces = 0;
    for (const [mesh, batch] of this.batches) {
      if (!mesh.visible || !mesh.parent) continue;
      if (mesh.count !== batch.count || mesh.instanceMatrix.version !== batch.version || mesh.instanceColor?.version !== batch.colorVersion || !batch.world.equals(mesh.matrixWorld)) {
        const next = batch.rewrites < RESTLESS && !few(mesh) && !!mesh.instanceColor === !!batch.colors ? this.sort(mesh) : null;
        if (!next) { this.batches.delete(mesh); this.refused.add(mesh); continue; }
        next.rewrites = batch.rewrites + 1;
        if (next.count === batch.count) { next.matrices = batch.matrices; next.colors = batch.colors; }
        this.batches.set(mesh, next); this.fill(mesh, next, pixels, light, horizon, ex, ey, ez);
      } else this.fill(mesh, batch, pixels, light, horizon, ex, ey, ez);
    }
    this.stats.batches = this.batches.size; this.stats.ms = performance.now() - start;
  }

  fill(mesh, batch, pixels, light, horizon, ex, ey, ez) {
    this.stats.pieces += batch.count;
    // most lie behind the player: one distance settles those (the sun's map reaches no further than SUN)
    const { front } = this, dx = batch.x - ex, dy = batch.y - ey, dz = batch.z - ez;
    if (dx * front.x + dy * front.y + dz * front.z < -batch.r && dx * dx + dy * dy + dz * dz > (batch.r + SUN) ** 2) { this.swapped.push(batch); batch.on = false; mesh.visible = false; return; }
    const casts = light && mesh.castShadow, seen = !outside(batch.reach, planes, 0), shaded = casts && !outside(batch.reach, light.planes, 0);
    if (!seen && !shaded) { this.swapped.push(batch); batch.on = false; mesh.visible = false; return; }
    // square of the distance at which one piece becomes too faint; a square of n pieces shows n times as much
    const last = batch.area * (batch.shines || lit(batch.materials) ? LAMP : 1) * pixels * pixels / FAINT, all = batch.squares;
    // Far pieces can do with fewer triangles (slim.js). They are laid behind the near ones, by weight; the squares then keep
    // the weight they were laid with until one of them needs a finer one.
    const levels = seen && this.slim?.levels(mesh.geometry), limit = levels && this.slim.limit(batch.materials[0]) / (pixels * batch.scale);
    const weight = (gap) => { let level = 0; while (level + 1 < levels.length && levels[level + 1].error < limit * gap) level++; return level; };
    let fresh = !batch.filled || batch.levels !== levels && seen, wanted = 0;
    for (const s of all) {
      s.need = 0;
      if (shaded && !outside(s.box, light.planes, 0)) s.need = 2;
      if (seen && !s.need && !outside(s.box, planes, 0)) {
        const { min, max } = s.box, gx = Math.max(min.x - ex, ex - max.x, 0), gy = Math.max(min.y - ey, ey - max.y, 0), gz = Math.max(min.z - ez, ez - max.z, 0);
        if (gx * gx + gy * gy + gz * gz < last * s.pieces.length && !horizon?.hidesBox(s.box)) s.need = 1;
      }
      if (levels) {
        const { min, max } = s.box, gx = Math.max(min.x - ex, ex - max.x, 0), gy = Math.max(min.y - ey, ey - max.y, 0), gz = Math.max(min.z - ez, ez - max.z, 0);
        s.gap = Math.sqrt(gx * gx + gy * gy + gz * gz);
        if (s.need && s.state && s.weight > 0 && weight(s.gap) < s.weight) fresh = true;
      } else s.weight = 0;
      if (s.need > s.state) fresh = true;
      if (s.need) wanted += s.pieces.length;
    }
    // keep the last filling while it holds everything needed and little else
    if (fresh || batch.sent > wanted * 1.5 + 96) {
      this.stats.fills++;
      const to = batch.matrices.array, from = mesh.instanceMatrix.array, cTo = batch.colors?.array, cFrom = mesh.instanceColor?.array, cn = batch.colors?.itemSize;
      let n = 0; const { parts } = batch; batch.levels = levels; parts.length = 0;
      if (levels) for (const s of all) s.weight = weight(s.gap * .85);   // some way to go before it has to be done again
      const lay = (list) => { if (levels) list.sort((a, b) => a.weight - b.weight); for (const s of list) { const first = n; put(s); const part = parts.at(-1); if (part?.level === s.weight) part.count += n - first; else parts.push({ level: s.weight, first, count: n - first }); } };
      const put = (s) => { for (const i of s.pieces) {
        for (let k = 0, a = n * 16, b = i * 16; k < 16; k++) to[a + k] = from[b + k];
        if (cTo) for (let k = 0; k < cn; k++) cTo[n * cn + k] = cFrom[i * cn + k];
        n++;
      } };
      const laid = [];
      for (const s of all) if ((s.state = s.need === 2 || (casts && !outside(s.box, light.planes, MARGIN)) ? 2 : 0)) laid.push(s);
      lay(laid); batch.shade = n; laid.length = 0;
      for (const s of all) if (!s.state && (s.need || !outside(s.box, planes, MARGIN))) {
        if (!s.need) {
          const { min, max } = s.box, gx = Math.max(min.x - ex, ex - max.x, 0), gz = Math.max(min.z - ez, ez - max.z, 0);
          if (gx * gx + gz * gz >= last * s.pieces.length || horizon?.hidesBox(s.box)) continue;
        }
        s.state = 1; laid.push(s);
      }
      lay(laid);
      batch.sent = n; batch.filled = true;
      batch.matrices.clearUpdateRanges(); batch.matrices.addUpdateRange(0, n * 16); batch.matrices.needsUpdate = true;
      if (cTo) { batch.colors.clearUpdateRanges(); batch.colors.addUpdateRange(0, n * cn); batch.colors.needsUpdate = true; }
    }
    this.stats.sent += wanted ? batch.sent : 0;
    this.swapped.push(batch); batch.on = false;
    if (!wanted) { mesh.visible = false; return; }
    batch.on = true;
    batch.wasCast = mesh.castShadow; batch.ownMatrix = mesh.instanceMatrix; batch.ownColor = mesh.instanceColor;
    mesh.instanceMatrix = batch.matrices; if (batch.colors) mesh.instanceColor = batch.colors;
    mesh.count = batch.sent; mesh.frustumCulled = false; mesh.slimParts = levels && batch.levels === levels ? batch.parts : null;
    if (!(shaded && batch.shade)) mesh.castShadow = false;
  }

  end() {
    for (const batch of this.swapped) {
      const { mesh } = batch;
      mesh.visible = true;
      if (!batch.on) continue;
      batch.on = false;
      mesh.castShadow = batch.wasCast; mesh.count = batch.count; mesh.frustumCulled = true; mesh.slimParts = null;
      mesh.instanceMatrix = batch.ownMatrix; mesh.instanceColor = batch.ownColor;
    }
    this.swapped.length = 0;
  }
}
