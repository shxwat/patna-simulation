import * as THREE from 'three';

// A person is skin, hair, shirt, shoes and more, each its own mesh on one skeleton. In colour they need their own
// materials. In the sun's shadow map they are one dark shape, so there one part is drawn with the surfaces of all of them.
// The parts stay as they are: the swap lasts for one shadow map.
const KEEP = 30000;         // ms an outfit nobody wears any more is kept
const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
depth.userData.byKind = true;

const facing = (m) => m.shadowSide ?? (m.side === THREE.FrontSide ? THREE.BackSide : m.side === THREE.BackSide ? THREE.FrontSide : THREE.DoubleSide);
const plain = (mesh) => {
  const { material: m, geometry: g } = mesh;
  return m.visible && !(m.alphaTest > 0) && !m.displacementMap && !m.wireframe && !m.clippingPlanes?.length && (!mesh.customDepthMaterial || mesh.customDepthMaterial.userData.byKind) && mesh.bindMode === THREE.AttachedBindMode &&
    (!mesh.frustumCulled || mesh.boundingSphere) && g.attributes.position && g.attributes.skinIndex && g.attributes.skinWeight && g.drawRange.start === 0 && g.drawRange.count === Infinity;
};

function join(meshes) {
  let points = 0, corners = 0;
  for (const { geometry: g } of meshes) { points += g.attributes.position.count; corners += g.index ? g.index.count : g.attributes.position.count; }
  const position = new Float32Array(points * 3), bones = new Uint16Array(points * 4), weights = new Float32Array(points * 4);
  const index = points > 65535 ? new Uint32Array(corners) : new Uint16Array(corners), v = new THREE.Vector4();
  let at = 0, n = 0;
  for (const { geometry: g } of meshes) {
    const { position: p, skinIndex, skinWeight } = g.attributes;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); position.set([v.x, v.y, v.z], (at + i) * 3);
      v.fromBufferAttribute(skinIndex, i).toArray(bones, (at + i) * 4);
      v.fromBufferAttribute(skinWeight, i).toArray(weights, (at + i) * 4);
    }
    const count = g.index ? g.index.count : p.count;
    for (let i = 0; i < count; i++) index[n++] = at + (g.index ? g.index.getX(i) : i);
    at += p.count;
  }
  const whole = new THREE.BufferGeometry();
  whole.setAttribute('position', new THREE.BufferAttribute(position, 3));
  whole.setAttribute('skinIndex', new THREE.BufferAttribute(bones, 4));
  whole.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  whole.setIndex(new THREE.BufferAttribute(index, 1));
  return whole;
}

export class ShadowBodies {
  constructor() {
    this.people = new Map();   // root in the scene -> its skinned meshes
    this.outfits = new Map();
    this.swapped = [];
    this.swept = 0;
  }

  begin() {
    const now = performance.now();
    let build = 1;             // the rest wait for the next map and are drawn part by part until then
    for (const [root, meshes] of this.people) {
      if (!root.visible) continue;
      const groups = [];
      for (const mesh of meshes) {
        if (!mesh.castShadow || !mesh.visible || Array.isArray(mesh.material) || !plain(mesh)) continue;
        let up = mesh.parent;
        while (up && up !== root && up.visible) up = up.parent;
        if (up !== root) continue;
        const side = facing(mesh.material), group = groups.find((g) => g.side === side && g[0].skeleton === mesh.skeleton && g[0].layers.mask === mesh.layers.mask && g[0].bindMatrix.equals(mesh.bindMatrix));
        if (group) group.push(mesh); else { groups.push([mesh]); groups.at(-1).side = side; }
      }
      for (const group of groups) {
        if (group.length < 2) continue;
        let key = '';
        for (const { geometry } of group) key += geometry.id + '.' + geometry.attributes.position.version + ' ';
        let outfit = this.outfits.get(key);
        if (!outfit) {
          if (!build) continue;
          build--; this.outfits.set(key, outfit = { geometry: join(group), used: 0 });
        }
        outfit.used = now;
        const [first] = group;
        this.swapped.push({ group, geometry: first.geometry, material: first.customDepthMaterial });
        first.geometry = outfit.geometry; first.customDepthMaterial = depth;
        for (let i = 1; i < group.length; i++) group[i].castShadow = false;
      }
    }
    if (now - this.swept < 5000) return;
    this.swept = now;
    for (const [key, outfit] of this.outfits) if (now - outfit.used > KEEP) { outfit.geometry.dispose(); this.outfits.delete(key); }
  }

  end() {
    for (const { group, geometry, material } of this.swapped) {
      group[0].geometry = geometry; group[0].customDepthMaterial = material;
      for (let i = 1; i < group.length; i++) group[i].castShadow = true;
    }
    this.swapped.length = 0;
  }
}
