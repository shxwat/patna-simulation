import * as THREE from 'three';

// Door handles, number plates and shop signs keep their own draw calls all the way
// to the horizon. Skip a mesh for one render when it covers less than a pixel of
// the full canvas. Visibility is restored afterwards, so game code never sees it.
const MIN_PIXELS = .7;
const GLOW = 3;             // lamps can bloom while smaller than a pixel
const SHADOW_REACH = 220;   // no caster this far away can reach the sun's shadow map
const PER_FRAME = 48;       // scene children examined per frame for new or replaced parts

// Three shares one depth material between every opaque caster and looks its program
// up again whenever a skinned, instanced or plain mesh follows another kind. Give
// each kind its own copy. They resolve to the same compiled programs.
const depths = new Map();
function depthMaterial(mesh) {
  const own = mesh.customDepthMaterial;
  if (own && !own.userData.byKind) return;
  mesh.customDepthMaterial = undefined;
  if (Array.isArray(mesh.material)) return;
  // Cut-outs already get a depth material each.
  const { alphaTest, displacementMap, side, map } = mesh.material;
  if (alphaTest > 0 || displacementMap) return;
  const morphs = mesh.geometry.morphAttributes, morph = morphs.position || morphs.normal || morphs.color;
  if (!mesh.isSkinnedMesh && !mesh.isInstancedMesh && !morph) return;
  const key = [mesh.isSkinnedMesh, mesh.isInstancedMesh, !!mesh.instanceColor, !!morphs.position, !!morphs.normal, morph?.length, side, !!map].join();
  if (!depths.has(key)) {
    const material = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    material.userData.byKind = true;
    depths.set(key, material);
  }
  mesh.customDepthMaterial = depths.get(key);
}

// These sit inside the head or flat on it, so the skin already casts their shadow.
const INNER = /^(Eyes|Lashes|Hairline)/;

export class DetailCull {
  constructor(tiles) {
    this.tiles = tiles;
    this.roots = new Map();
    this.casters = new Set();
    this.inner = new Map();
    this.hidden = [];
    this.cursor = 0;
    this.size = new THREE.Vector2();
    this.enabled = true;
  }

  // Shadow silhouettes write neither colour nor depth in the main pass.
  // Three replaces its shadow map object when a lost context comes back.
  watchShadows(shadowMap) {
    if (this.shadowMap === shadowMap) return;
    this.shadowMap = shadowMap;
    const render = shadowMap.render;
    shadowMap.render = (...args) => {
      if (!shadowMap.needsUpdate && !shadowMap.autoUpdate) return;
      const muted = [];
      for (const material of this.casters) material.visible = true;
      if (this.enabled) for (const parts of this.inner.values()) for (const mesh of parts)
        if (mesh.castShadow) { mesh.castShadow = false; muted.push(mesh); }
      try { render.apply(shadowMap, args); }
      finally {
        for (const mesh of muted) mesh.castShadow = true;
        if (this.enabled) for (const material of this.casters) material.visible = false;
      }
    };
  }

  sweep(scene) {
    const list = scene.children;
    if (!list.length) return;
    for (let i = 0; i < PER_FRAME && i < list.length; i++) {
      if (this.cursor >= list.length) {
        this.cursor = 0;
        for (const root of this.roots.keys()) if (root.parent !== scene) this.roots.delete(root);
        for (const root of this.inner.keys()) if (root.parent !== scene) this.inner.delete(root);
      }
      const root = list[this.cursor++];
      if (!root.isLight && !this.tiles?.meshes.has(root)) this.register(root);
    }
  }

  register(root) {
    // Batches are fixed once built. Groups gain parts as models arrive.
    if (root.isMesh && this.roots.has(root)) return;
    const parts = [], inner = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      if (o.castShadow) depthMaterial(o);
      if (o.isSkinnedMesh && INNER.test(o.name)) inner.push(o);
      if (o.material.colorWrite === false && o.material.depthWrite === false) this.casters.add(o.material);
      if (o.isSkinnedMesh || o.children.length || !o.frustumCulled || !o.geometry.attributes.position) return;
      const geometry = o.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const center = geometry.boundingSphere.center;
      let radius = geometry.boundingSphere.radius;
      if (!(radius > 0)) return;
      for (const material of Array.isArray(o.material) ? o.material : [o.material])
        if (material.blending === THREE.AdditiveBlending || material.emissive?.getHex()) { radius *= GLOW; break; }
      // Headlight pools and flares stay in the scene by day with nothing to add to it.
      const light = o.material.isMeshBasicMaterial && o.material.blending === THREE.AdditiveBlending ? o.material : null;
      if (!o.isInstancedMesh) {
        parts.push({ mesh: o, center, radius, reach: geometry.boundingSphere.radius, light });
        return;
      }
      // Shader-placed instances don't have a size that can be read here.
      if (!o.boundingSphere || o.count > 64 || o.instanceMatrix.usage !== THREE.StaticDrawUsage) return;
      for (const name in geometry.attributes) if (geometry.attributes[name].isInstancedBufferAttribute) return;
      let scale = 0;
      const e = o.instanceMatrix.array;
      for (let i = 0; i < o.count * 16; i += 16)
        scale = Math.max(scale, Math.hypot(e[i], e[i+1], e[i+2]), Math.hypot(e[i+4], e[i+5], e[i+6]), Math.hypot(e[i+8], e[i+9], e[i+10]));
      parts.push({ mesh: o, center: o.boundingSphere.center, radius: radius * scale, reach: o.boundingSphere.radius, light });
    });
    if (inner.length) this.inner.set(root, inner);
    if (parts.length) this.roots.set(root, parts);
    else this.roots.delete(root);
  }

  begin(renderer, scene, camera) {
    for (const material of this.casters) material.visible = !this.enabled;
    this.watchShadows(renderer.shadowMap);
    if (!this.enabled || camera.isArrayCamera || !camera.isPerspectiveCamera) return;
    this.sweep(scene);
    // Scene targets never exceed the canvas, and a reflection face is smaller still.
    const pixels = renderer.getDrawingBufferSize(this.size).y * camera.projectionMatrix.elements[5] / MIN_PIXELS;
    const eye = camera.matrixWorld.elements, ex = eye[12], ey = eye[13], ez = eye[14];
    for (const [root, parts] of this.roots) {
      if (!root.visible) continue;
      for (const { mesh, center, radius, reach, light } of parts) {
        if (!mesh.visible || !mesh.frustumCulled) continue;
        if (light && (light.opacity === 0 || (light.color.r === 0 && light.color.g === 0 && light.color.b === 0))) {
          mesh.visible = false;
          this.hidden.push(mesh);
          continue;
        }
        const m = mesh.matrixWorld.elements, { x, y, z } = center;
        const dx = m[0]*x + m[4]*y + m[8]*z + m[12] - ex;
        const dy = m[1]*x + m[5]*y + m[9]*z + m[13] - ey;
        const dz = m[2]*x + m[6]*y + m[10]*z + m[14] - ez;
        const scale = Math.max(m[0]*m[0] + m[1]*m[1] + m[2]*m[2], m[4]*m[4] + m[5]*m[5] + m[6]*m[6], m[8]*m[8] + m[9]*m[9] + m[10]*m[10]);
        const limit = radius * pixels + reach;
        const d = dx*dx + dy*dy + dz*dz;
        if (d < limit * limit * scale || (mesh.castShadow && d < SHADOW_REACH * SHADOW_REACH)) continue;
        mesh.visible = false;
        this.hidden.push(mesh);
      }
    }
  }

  end() {
    for (const mesh of this.hidden) mesh.visible = true;
    this.hidden.length = 0;
  }
}
