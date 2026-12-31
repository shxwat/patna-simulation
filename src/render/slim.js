import * as THREE from 'three';
// Shapes as light as the picture allows. A person across the road has 16,000 triangles, most of them smaller than half a
// pixel, and the card works out every point of them all the same: on a Mac that took more time than all the pixels.
// For the shapes that are drawn most, a worker (slim-worker.js) makes lists with fewer triangles over the same points and says
// how far each moves the surface. Every draw takes the lightest list whose shift stays below a fraction of a pixel,
// for the picture as for the map of the sun's shadows. The meshes and their shapes stay as their owners made them.
const SHIFT = .35;          // of a pixel
const MIRROR = .05;         // of a pixel, for paint, glass and metal: what is reflected in them shows the smallest turn of the surface
const SHADOW = .3;          // of a point of the shadow map
const FEWEST = 120;         // triangles worth the work
const PATIENCE = 45;        // draws after which a shape is looked at: what only passes by is left alone
const AT_ONCE = 2;          // shapes in the worker
const WIDE = 45;            // metres of radius from which a shape is handled in squares
const SWAY = .6;            // metres a shader may move a point: wind, and offsets against flicker

const finest = (material) => material.roughness < .5 || material.clearcoat > 0 || material.metalness > .4 ? MIRROR : SHIFT;

export function createSlim(renderer, coarse = false) {
  const limitOf = coarse ? (material) => finest(material) * 2.4 : finest;
  const many = renderer.getContext().getExtension('WEBGL_multi_draw');
  const known = new WeakMap(), queue = [], busy = new Map(), here = new THREE.Vector3(), here2 = new THREE.Vector3(), stats = { made: 0, refused: 0, points: 0, lists: 0, error: null };
  let worker = null, number = 0, eye = null, scale = 0, on = new URLSearchParams(location.search).get('slim') !== '0';

  const source = (attribute) => { const inside = attribute.isInterleavedBufferAttribute, { array } = inside ? attribute.data : attribute; return { array, size: attribute.itemSize, stride: inside ? attribute.data.stride : attribute.itemSize, offset: inside ? attribute.offset : 0, normalized: attribute.normalized }; };
  function send() {
    while (queue.length && busy.size < AT_ONCE) {
      let best = 0; for (let i = 1; i < queue.length; i++) if (queue[i].weight > queue[best].weight) best = i;
      const entry = queue.splice(best, 1)[0], geometry = entry.geometry.deref(); if (!geometry?.attributes.position) continue;
      const { position, ...rest } = geometry.attributes, others = [];
      for (const name in rest) { const attribute = rest[name]; if (attribute.isInstancedBufferAttribute || attribute.data?.isInstancedInterleavedBuffer || /^(tangent|skin)/.test(name)) continue; others.push({ ...source(attribute), soft: name === 'normal' || name === 'color' }); }
      entry.position = position; entry.version = position.isInterleavedBufferAttribute ? position.data.version : position.version; entry.own = geometry.index;
      const id = ++number; busy.set(id, entry);
      worker.postMessage({ id, count: position.count, index: geometry.index?.array, position: source(position), others, blended: entry.blended, wide: entry.wide });
    }
  }
  function start() {
    try { worker = new Worker(new URL('./slim-worker.js', import.meta.url), { type: 'module' }); } catch { on = false; return; }
    worker.onerror = (event) => { event.preventDefault?.(); on = false; stats.error = event.message || 'worker'; };
    worker.onmessage = ({ data }) => {
      const entry = busy.get(data.id); busy.delete(data.id);
      if (data.index && (data.cells || data.levels.length > 1 || !entry.blended)) { entry.index = new THREE.BufferAttribute(data.index, 1); entry.levels = data.levels; entry.cells = data.cells; entry.state = 2; stats.made++; stats.lists += data.index.length; }
      else { entry.state = 3; stats.refused++; if (data.failed) stats.error = data.failed; }
      send();
    };
  }
  function meet(geometry, pieces) {
    const count = (geometry.index || geometry.attributes.position)?.count / 3, { drawRange } = geometry;
    const fits = count * pieces >= FEWEST && count >= 12 && drawRange.start === 0 && drawRange.count === Infinity && !geometry.isInstancedBufferGeometry && count < 400000;
    const entry = { state: fits ? 0 : 3, seen: 0, weight: 0, triangles: count, blended: false, wide: false, again: 0 }; known.set(geometry, entry);
    return entry;
  }
  // pixels a metre takes up where this object is nearest to the eye
  function size(object, geometry, camera) {
    if (camera.isOrthographicCamera) return 0;
    const m = object.matrixWorld, stretch = m.getMaxScaleOnAxis(), e = eye;
    let away;
    if (object.isInstancedMesh) {
      const { array } = object.instanceMatrix, w = m.elements;
      if (object.count > 200) return Infinity;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const { center, radius } = geometry.boundingSphere, reach = center.length() + radius; let most = 0;
      for (let i = 0, at = 0; i < object.count; i++, at += 16) {
        const x = array[at + 12], y = array[at + 13], z = array[at + 14], big = Math.sqrt(Math.max(array[at] ** 2 + array[at + 1] ** 2 + array[at + 2] ** 2, array[at + 4] ** 2 + array[at + 5] ** 2 + array[at + 6] ** 2, array[at + 8] ** 2 + array[at + 9] ** 2 + array[at + 10] ** 2)) * stretch;
        const d = Math.sqrt((w[0] * x + w[4] * y + w[8] * z + w[12] - e.x) ** 2 + (w[1] * x + w[5] * y + w[9] * z + w[13] - e.y) ** 2 + (w[2] * x + w[6] * y + w[10] * z + w[14] - e.z) ** 2) - reach * big;
        most = Math.max(most, d > .1 ? big / d : Infinity);
      }
      return most * scale;
    }
    if (object.isSkinnedMesh) away = here.setFromMatrixPosition(m).distanceTo(e) - 2.2;   // arms and head reach this far from the feet
    else {
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      away = here.copy(geometry.boundingSphere.center).applyMatrix4(m).distanceTo(e) - geometry.boundingSphere.radius * stretch;
    }
    return away > .1 ? scale * stretch / away : Infinity;
  }

  // the squares of a wide shape that this camera sees, each as light as its distance allows; what lies together in the list is one draw
  const starts = [], counts = [], planes = new THREE.Frustum(), into = new THREE.Matrix4(), local = new THREE.Vector3(); let draws = 0, stretch = 1;
  function look(object, camera) {
    into.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(object.matrixWorld); planes.setFromProjectionMatrix(into, camera.coordinateSystem);
    local.copy(here2).applyMatrix4(into.copy(object.matrixWorld).invert()); stretch = object.matrixWorld.getMaxScaleOnAxis(); draws = 0;
  }
  function see(cell, pixels, limit) {
    const [x0, y0, z0, x1, y1, z1] = cell.box;
    for (const { normal: n, constant } of planes.planes) if (n.x * (n.x > 0 ? x1 : x0) + n.y * (n.y > 0 ? y1 : y0) + n.z * (n.z > 0 ? z1 : z0) + constant < -SWAY) return;
    if (pixels === undefined) {
      const dx = Math.max(x0 - local.x, local.x - x1, 0), dy = Math.max(y0 - local.y, local.y - y1, 0), dz = Math.max(z0 - local.z, local.z - z1, 0), away = Math.sqrt(dx * dx + dy * dy + dz * dz) * stretch;
      pixels = away > .1 ? scale * stretch / away : Infinity;
    }
    const { levels } = cell; let level = 0;
    while (level + 1 < levels.length && levels[level + 1].error * pixels < limit) level++;
    const { start, count } = levels[level]; if (!count) return;
    if (draws && starts[draws - 1] + counts[draws - 1] === start) counts[draws - 1] += count;
    else { starts[draws] = start; counts[draws++] = count; }
  }
  // A thinned batch (instance-thin.js) has its pieces sorted by distance: `parts` says from which on they take a lighter list.
  function drawParts(object, material, entry, parts) {
    const gl = renderer.getContext(), wide = entry.index.array.BYTES_PER_ELEMENT === 4, type = wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, bytes = wide ? 4 : 2;
    const { instanceMatrix, instanceColor } = renderer.properties.get(material).currentProgram.getAttributes(), color = object.instanceColor;
    const place = (attribute, buffer, size, kind, normalized, stride, first) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); for (let k = 0; k < attribute.locationSize; k++) gl.vertexAttribPointer(attribute.location + k, size, kind, normalized, stride, first * stride + 16 * k); };
    const held = (attribute) => gl.getVertexAttrib(attribute.location, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING), matrices = held(instanceMatrix), colors = color && instanceColor && held(instanceColor);
    const from = (first) => {
      place(instanceMatrix, matrices, 4, gl.FLOAT, false, 64, first);
      if (colors) place(instanceColor, colors, color.itemSize, color.array instanceof Uint8Array ? gl.UNSIGNED_BYTE : gl.FLOAT, color.normalized, color.itemSize * color.array.BYTES_PER_ELEMENT, first);
    };
    for (let i = 1; i < parts.length; i++) {
      const { level, first, count } = parts[i], list = entry.levels[level];
      from(first); gl.drawElementsInstanced(gl.TRIANGLES, list.count, type, list.start * bytes, count);
      renderer.info.render.calls++; renderer.info.render.triangles += count * list.count / 3;
    }
    from(0);
  }
  const draw = renderer.renderBufferDirect;
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    // What a shader places by itself, the sky for one, isn't where its points say; its owner keeps it from being culled as well.
    const placed = material.isShaderMaterial || !object.frustumCulled && !object.isInstancedMesh && !object.isSkinnedMesh;
    if (!on || group || placed || !object.isMesh || object.isBatchedMesh || material.wireframe) return draw.call(this, camera, scene, geometry, material, object, group);
    const entry = known.get(geometry) || meet(geometry, object.isInstancedMesh ? object.count : 1);
    if (entry.state === 0) {
      if (material.transparent && !material.depthWrite) entry.blended = true;
      if (!object.isInstancedMesh && !object.isSkinnedMesh && !entry.wide) { if (!geometry.boundingSphere) geometry.computeBoundingSphere(); entry.wide = geometry.boundingSphere.radius > WIDE; }
      if (object.isInstancedMesh || object.isSkinnedMesh) entry.apart = true;
      if (++entry.seen >= PATIENCE) {
        if (entry.apart) entry.wide = false; entry.state = 1; entry.weight = entry.triangles * (object.isInstancedMesh ? object.count : 1); entry.geometry = new WeakRef(geometry); queue.push(entry); if (!worker) start(); send(); }
    }
    if (entry.state !== 2) return draw.call(this, camera, scene, geometry, material, object, group);
    const { position } = geometry.attributes, { drawRange, index } = geometry;
    if (position !== entry.position || index !== entry.own || (position.isInterleavedBufferAttribute ? position.data.version : position.version) !== entry.version) {   // its owner gave it another shape
      entry.state = ++entry.again > 3 ? 3 : 0; entry.seen = 0; entry.index = entry.levels = null;
      return draw.call(this, camera, scene, geometry, material, object, group);
    }
    if (drawRange.count !== Infinity || drawRange.start) return draw.call(this, camera, scene, geometry, material, object, group);
    const { levels, cells } = entry, target = this.getRenderTarget(); let level = 0, pixels, limit;
    if (camera.isOrthographicCamera) { pixels = (target?.width || 1024) / (camera.right - camera.left) * camera.zoom * object.matrixWorld.getMaxScaleOnAxis(); limit = SHADOW; }
    else {
      eye = here2.setFromMatrixPosition(camera.matrixWorld); scale = (target?.height || renderer.domElement.height) * camera.projectionMatrix.elements[5] / 2;
      limit = limitOf(material);
    }
    const parts = !camera.isOrthographicCamera && object.slimParts, all = object.count;
    if (parts) { level = parts[0].level; starts[0] = levels[level].start; counts[0] = levels[level].count; draws = 1; }
    else if (cells) { look(object, camera); for (const cell of cells) see(cell, pixels, limit); if (!draws) return; }
    else {
      if (levels.length > 1) { pixels ??= size(object, geometry, camera); while (level + 1 < levels.length && levels[level + 1].error * pixels < limit) level++; }
      starts[0] = levels[level].start; counts[0] = levels[level].count; draws = 1;
    }
    geometry.index = entry.index; drawRange.start = starts[0]; drawRange.count = counts[0];
    if (parts) object.count = parts[0].count;
    try {
      draw.call(this, camera, scene, geometry, material, object, group);
      if (parts?.length > 1) drawParts(object, material, entry, parts);
      // everything is set for this shape: the other squares only need their part of the list
      if (draws > 1) {
        const gl = this.getContext(), wide = entry.index.array.BYTES_PER_ELEMENT === 4, type = wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, bytes = wide ? 4 : 2;
        for (let i = 1; i < draws; i++) { this.info.render.triangles += counts[i] / 3; starts[i] *= bytes; if (!many) gl.drawElements(gl.TRIANGLES, counts[i], type, starts[i]); }
        if (many) many.multiDrawElementsWEBGL(gl.TRIANGLES, counts, 1, type, starts, 1, draws - 1);
        this.info.render.calls += many ? 1 : draws - 1;
      }
    }
    finally { if (parts) object.count = all; geometry.index = index; drawRange.start = 0; drawRange.count = Infinity; }
  };
  return {
    // the weights of a shape and what each moves its surface by, once they are made
    levels(geometry) { const entry = on && known.get(geometry); return entry?.state === 2 && entry.position === geometry.attributes.position && entry.levels.length > 1 ? entry.levels : null; },
    limit: limitOf,
    stats, get on() { return on; }, set on(value) { on = value; }, get waiting() { return queue.length + busy.size; } };
}
