import * as THREE from 'three';
import { horizon } from '../stream/horizon.js';
import { InstanceThin } from './instance-thin.js';
import { ShadowBodies } from './shadow-bodies.js';

// Door handles, number plates and shop signs keep their own draw calls all the way
// to the horizon. Skip a mesh for one render when it covers less than a pixel of
// the full canvas. Visibility is restored afterwards, so game code never sees it.
const MIN_PIXELS = .7, COARSE = 2;   // a thing smaller than this isn't drawn; the second for the 120 FPS preset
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

const IDENTITY = new THREE.Matrix4(), PERSON = 2.4;   // metres from the feet, arms and what is carried included
// A bus fits. What reaches further from its own origin is a piece of the city, often filled anew around the player.
const BODY = 12;
const ball = new THREE.Sphere(), local = new THREE.Vector3();
function spread(root, mesh) {
  const { geometry } = mesh;
  if (!geometry.attributes.position) return 0;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  const m = mesh.matrixWorld, r = root.matrixWorld.elements;
  return local.copy(geometry.boundingSphere.center).applyMatrix4(m).distanceTo(ball.center.set(r[12], r[13], r[14])) + geometry.boundingSphere.radius * m.getMaxScaleOnAxis() + .3;
}
// Whether a caster can reach the sun's map as it is drawn this time. Without a new map nothing casts.
function inSun(sun, box, x, y, z, r) {
  if (!sun) return false;
  return box ? sun.intersectsBox(box) : sun.intersectsSphere(ball.set(local.set(x, y, z), r));
}

// These sit inside the head or flat on it, so the skin already casts their shadow.
const INNER = /^(Eyes|Lashes|Hairline)/;

// A skeleton has nothing to draw, yet the renderer walks all its bones for the picture and again for the shadows. Bones
// that carry nothing are hidden from it, which leaves their poses alone. One that is given something to hold shows again.
function restBones(bone) {
  let carries = false;
  for (const child of bone.children) if (!child.isBone || restBones(child)) carries = true;
  return bone.visible = carries;
}
const add = THREE.Object3D.prototype.add;
THREE.Bone.prototype.add = function (...given) {
  if (given.some((o) => o && (!o.isBone || o.visible))) for (let bone = this; bone?.isBone && !bone.visible; bone = bone.parent) bone.visible = true;
  return add.apply(this, given);
};

// Three sends a pose to the graphics card when it comes to draw the person, in the middle of the picture. A card that
// works tile by tile (every Mac and phone) then has to put the unfinished picture away and fetch it back, once for each
// person. So all of them go before the first stroke. With shadows due it would also work every pose out a second time.
const sent = new Set(), posed = [], still = () => {};
function sendPoses(renderer, scene, casters) {
  sent.clear();
  const send = (skeleton) => {
    sent.add(skeleton);
    if (skeleton.boneTexture === null) skeleton.computeBoneTexture();
    renderer.initTexture(skeleton.boneTexture);
    if (!casters) return;
    posed.push([skeleton, Object.hasOwn(skeleton, 'update') ? skeleton.update : null]);
    skeleton.update = still;
  };
  const list = renderer.renderLists.get(scene, 0);
  for (const items of [list.opaque, list.transparent, list.transmissive])
    for (const { object } of items) if (object.isSkinnedMesh && !sent.has(object.skeleton)) send(object.skeleton);
  // Outside the picture, but their shadow may fall into it. Three has not come to their pose yet.
  if (casters) for (const [root, meshes] of casters) if (root.visible) for (const mesh of meshes) {
    if (!mesh.castShadow || !mesh.visible || sent.has(mesh.skeleton)) continue;
    mesh.skeleton.update(); send(mesh.skeleton);
  }
}

export class DetailCull {
  constructor(tiles, coarse = false) {
    this.least = coarse ? COARSE : MIN_PIXELS; this.coarse = coarse; this.kept = []; this.turn = 0;
    this.tiles = tiles;
    this.thin = new InstanceThin();
    if (tiles) tiles.thin = this.thin;
    this.roots = new Map();
    this.casters = new Set();
    this.inner = new Map();
    this.bodies = new ShadowBodies();
    this.hidden = [];
    this.cursor = 0;
    this.size = new THREE.Vector2();
    this.enabled = true;
  }

  // Shadow silhouettes write neither colour nor depth in the main pass.
  // Three replaces its shadow map object when a lost context comes back.
  watchShadows(renderer) {
    const { shadowMap } = renderer;
    if (this.shadowMap === shadowMap) return;
    this.shadowMap = shadowMap;
    const render = shadowMap.render;
    shadowMap.render = (...args) => {
      const due = shadowMap.needsUpdate || shadowMap.autoUpdate;
      sendPoses(renderer, args[1], due ? this.bodies.people : null);
      if (!due) return;
      const muted = [];
      for (const material of this.casters) material.visible = true;
      if (this.enabled) for (const parts of this.inner.values()) for (const mesh of parts)
        if (mesh.castShadow) { mesh.castShadow = false; muted.push(mesh); }
      if (this.enabled) this.bodies.begin();
      try { render.apply(shadowMap, args); }
      finally {
        this.bodies.end();
        for (const [skeleton, own] of posed) if (own) skeleton.update = own; else delete skeleton.update;
        posed.length = 0;
        for (const mesh of muted) mesh.castShadow = true;
        if (this.enabled) for (const material of this.casters) material.visible = false;
      }
    };
  }

  sweep(scene) {
    const list = scene.children;
    if (!list.length) return;
    // Whoever has just come stands at the end of the list and is looked at straight away.
    for (let i = list.length - 1, n = PER_FRAME; i >= 0 && n && list[i] !== this.latest; i--, n--) this.look(list[i]);
    this.latest = list[list.length - 1];
    for (let i = 0; i < PER_FRAME && i < list.length; i++) {
      if (this.cursor >= list.length) {
        this.cursor = 0;
        for (const root of this.roots.keys()) if (root.parent !== scene) this.roots.delete(root);
        for (const root of this.inner.keys()) if (root.parent !== scene) this.inner.delete(root);
        for (const root of this.bodies.people.keys()) if (root.parent !== scene) this.bodies.people.delete(root);
      }
      this.look(list[this.cursor++]);
    }
  }

  look(root) {
    if (root.isLight) return;
    if (this.tiles?.meshes.has(root)) this.thin.consider(root);
    else this.register(root);
  }

  register(root) {
    // Batches are fixed once built. Groups gain parts as models arrive.
    if (root.isMesh && this.roots.has(root)) return;
    const parts = [], inner = [], skinned = [];
    // how far the whole of a person or a vehicle reaches from its own origin
    let body = root.isMesh ? 0 : .01;
    root.traverse(o => {
      // hiding a lamp would rebuild every lit shader
      if (o.isLight || o.isSprite || o.isPoints || o.isLine) body = 0;
      if (o.isBone && !o.parent.isBone) restBones(o);
      if (!o.isMesh) return;
      this.thin.consider(o);
      if (o.isInstancedMesh || !o.frustumCulled) body = 0;
      else if (body > 0) body = o.isSkinnedMesh ? Math.max(body, PERSON) : Math.max(body, spread(root, o));
      if (o.castShadow) depthMaterial(o);
      if (o.isSkinnedMesh && INNER.test(o.name)) inner.push(o); else if (o.isSkinnedMesh) skinned.push(o);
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
        // a batch laid out in world space can be told by its box, tighter than its ball
        const box = o === root && !o.matrixAutoUpdate && geometry.boundingBox && o.matrixWorld.equals(IDENTITY) ? geometry.boundingBox : null;
        parts.push({ mesh: o, center, radius, reach: geometry.boundingSphere.radius, light, box, geometry, version: geometry.attributes.position.version });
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
    if (skinned.length) this.bodies.people.set(root, skinned); else this.bodies.people.delete(root);
    // an empty group has no size yet
    if (body < .1 || body > BODY) body = 0;
    if (parts.length || body) { this.roots.set(root, parts); parts.body = body; parts.children = root.children.length; }
    else this.roots.delete(root);
  }

  begin(renderer, scene, camera) {
    for (const material of this.casters) material.visible = !this.enabled;
    this.watchShadows(renderer);
    if (!this.enabled || camera.isArrayCamera || !camera.isPerspectiveCamera) return;
    this.sweep(scene);
    // Scene targets never exceed the canvas, and a reflection face is smaller still.
    const pixels = renderer.getDrawingBufferSize(this.size).y * camera.projectionMatrix.elements[5] / this.least;
    const eye = camera.matrixWorld.elements, ex = eye[12], ey = eye[13], ez = eye[14];
    const sun = this.tiles?.light;
    this.thin.begin(camera, pixels * this.least / 2, sun, horizon);
    // At 120 pictures a second what was too small or behind a house a moment ago still is: only every second one looks again.
    const again = this.coarse && (this.turn ^= 1) && this.kept.length && Math.hypot(ex - this.fromX, ez - this.fromZ) < 1;
    if (again) { for (const mesh of this.kept) if (mesh.visible) { mesh.visible = false; this.hidden.push(mesh); } return; }
    this.fromX = ex; this.fromZ = ez;
    this.roots.forEach((parts, root) => {
      if (!root.visible) return;
      // a person or a vehicle behind the houses, all of it at once, unless its shadow can be seen
      if (parts.body && horizon.on && root.children.length === parts.children) {
        const w = root.matrixWorld.elements;
        ball.center.set(w[12], w[13], w[14]); ball.radius = parts.body * Math.max(1, root.matrixWorld.getMaxScaleOnAxis());
        if (horizon.hidesBall(w[12], w[13], w[14], ball.radius) && !sun?.intersectsSphere(ball)) {
          root.visible = false; this.hidden.push(root);
          return;
        }
      }
      for (const { mesh, center, radius, reach, light, box, geometry, version } of parts) {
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
        if (mesh.castShadow && d < (SHADOW_REACH + reach) ** 2 && inSun(sun, box, ex + dx, ey + dy, ez + dz, reach * Math.sqrt(scale))) continue;
        if (d < limit * limit * scale) {
          if (!root.isMesh || !(box ? horizon.hidesBox(box) : horizon.hidesBall(ex + dx, ey + dy, ez + dz, reach * Math.sqrt(scale)))) continue;
          // Its owner gave it another shape since it was measured: measure again, and draw it meanwhile.
          if (geometry && (geometry !== mesh.geometry || geometry.attributes.position?.version !== version)) { this.roots.delete(root); continue; }
        }
        mesh.visible = false;
        this.hidden.push(mesh);
      }
    });
    if (this.coarse) { this.kept.length = 0; for (const mesh of this.hidden) this.kept.push(mesh); }
  }

  end() {
    this.thin.end();
    for (const mesh of this.hidden) mesh.visible = true;
    this.hidden.length = 0;
  }
}
