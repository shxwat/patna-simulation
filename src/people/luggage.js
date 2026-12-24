// What travellers bring to a station: trolley cases, air bags, tied-up sacks and the sheet a family sits on.
// Four instanced meshes for everyone's things. A bag stands by its owner's place, a trolley rolls behind
// whoever pulls it, and a dropped one stays where it fell until they come back for it.
import * as THREE from 'three';
import { merge } from '../core/geo.js';

const REACH = 90;           // m: beyond this nobody can make out a suitcase
const PULL = 0.70;          // m from the hand to the wheels
const LEAN = 0.80;          // rad a trolley tips back while it is pulled
const CASES = [0x1d2f55, 0x7a1f28, 0x222326, 0x2f5d50, 0x6b4a86, 0xb5542a, 0x54606e, 0x9a2f5b];
const BAGS = [0x23324f, 0x3b3f35, 0x7b2b26, 0x20605f, 0x4a4a52, 0x8a6a2c];
const SACKS = [0xc9b48a, 0xd8d2c4, 0xb0573d, 0x4f7a8f, 0xa9894f];
const SHEETS = [0x9c3444, 0x2f5e86, 0xb98a35, 0x4d7a4a, 0x8c8f98];

function shade(geo, r, g = r, b = r) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  const n = geo.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { c[i * 3] = r; c[i * 3 + 1] = g; c[i * 3 + 2] = b; }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.deleteAttribute('uv');
  return geo;
}
const box = (w, h, d, x, y, z, ...c) => shade(new THREE.BoxGeometry(w, h, d).translate(x, y, z), ...c);
function soft(w, h, d, r) {
  const s = new THREE.Shape(), x = w / 2 - r, y = h / 2 - r;
  s.absarc(x, y, r, 0, Math.PI / 2); s.absarc(-x, y, r, Math.PI / 2, Math.PI); s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5); s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
  const e = Math.min(r, d * 0.22);
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * e, bevelThickness: e, bevelSize: e * 0.6, bevelOffset: -e * 0.6, bevelSegments: 2, curveSegments: 3 }).translate(0, 0, -d / 2 + e);
}

// Origin on the ground between the wheels, the handle on the +z side.
function trolley() {
  const list = [shade(soft(0.40, 0.56, 0.24, 0.05).translate(0, 0.33, 0), 1)];
  for (const x of [-0.12, -0.04, 0.04, 0.12]) list.push(box(0.012, 0.44, 0.012, x, 0.33, -0.121, 0.62));
  for (const x of [-0.09, 0.09]) {
    list.push(box(0.014, 0.40, 0.014, x, 0.80, 0.085, 0.55));
    list.push(shade(new THREE.CylinderGeometry(0.035, 0.035, 0.03, 8).rotateZ(Math.PI / 2).translate(x * 1.7, 0.035, 0.07), 0.05));
    list.push(box(0.03, 0.05, 0.03, x * 1.7, 0.025, -0.07, 0.05));
  }
  list.push(box(0.21, 0.03, 0.028, 0, 1.0, 0.085, 0.06), box(0.14, 0.022, 0.03, 0, 0.625, 0, 0.08));
  return merge(list);
}
function airbag() {
  const body = shade(soft(0.62, 0.32, 0.29, 0.11).translate(0, 0.16, 0), 1), list = [body];
  for (const x of [-0.14, 0.14]) list.push(box(0.035, 0.325, 0.296, x, 0.162, 0, 0.3));
  for (const z of [-0.05, 0.05]) list.push(shade(new THREE.TorusGeometry(0.14, 0.012, 4, 9, Math.PI).translate(0, 0.30, z), 0.3));
  list.push(box(0.50, 0.012, 0.012, 0, 0.322, 0, 0.75));
  return merge(list);
}
function sack() {
  const g = new THREE.SphereGeometry(0.27, 11, 8), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.07 * Math.sin(a * 3 + y * 9) + 0.05 * Math.sin(a * 5 - y * 14);
    p.setXYZ(i, x * k * 1.08, Math.max(-0.19, y * 0.86) + 0.19, z * k);
  }
  g.computeVertexNormals();
  const list = [shade(g, 1), shade(new THREE.CylinderGeometry(0.05, 0.075, 0.07, 7).translate(0, 0.44, 0), 0.72)];
  for (const s of [-1, 1]) list.push(shade(new THREE.ConeGeometry(0.055, 0.17, 5).rotateZ(s * 1.05).translate(-s * 0.09, 0.49, 0.01 * s), 0.92));
  return merge(list);
}
function sheet() {
  const list = [];
  for (let k = 0; k < 9; k++) list.push(shade(new THREE.PlaneGeometry(2.1, 0.2).rotateX(-Math.PI / 2).translate(0, 0.014, (k - 4) * 0.2), ...(k % 4 === 0 ? [1.5, 1.4, 1.15] : k % 2 ? [1, 1, 1] : [0.72, 0.72, 0.78])));
  return merge(list);
}
const KINDS = { trolley: [trolley, CASES], airbag: [airbag, BAGS], sack: [sack, SACKS], sheet: [sheet, SHEETS] };

export class Luggage {
  constructor(scene, R) {
    this.scene = scene; this.R = R;
    this.bags = []; this.meshes = null; this.cool = 0; this.moving = false;
    this.o = new THREE.Object3D(); this.o.rotation.order = 'YXZ';
  }

  add(kind, x, y, z, yaw, owner) {
    const colors = KINDS[kind][1];
    const bag = { kind, x, y, z, yaw, owner, lean: 0, down: false, pulled: false, slot: -1, tries: 0, color: new THREE.Color(colors[(this.R() * colors.length) | 0]) };
    this.bags.push(bag); this.cool = 0;
    return bag;
  }

  drop(area) {
    this.bags = this.bags.filter((b) => b.owner.area !== area);
    this.cool = 0;
  }

  build() {
    this.meshes = {};
    for (const kind in KINDS) {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'trolley' ? 0.45 : 0.88 });
      const m = new THREE.InstancedMesh(KINDS[kind][0](), mat, kind === 'sheet' ? 40 : 96);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, new THREE.Color(1, 1, 1));   // the program is compiled with instance colours from the first frame
      m.boundingSphere = new THREE.Sphere();
      m.castShadow = kind !== 'sheet'; m.receiveShadow = true; m.count = 0; m.visible = false;
      m.name = 'luggage-' + kind;
      this.scene.add(m); this.meshes[kind] = m;
    }
  }

  // Called every frame; only trolleys on the move cost anything between two sweeps.
  update(street, focus, dt) {
    if (!this.bags.length && !this.meshes) return;
    this.cool -= dt;
    const sweep = this.cool <= 0;
    if (sweep) {
      this.cool = 0.4;
      if (!this.meshes) this.build();
      for (const kind in this.meshes) this.meshes[kind].count = 0;
    }
    for (const b of this.bags) {
      const p = b.owner, rolls = b.wheeled && !p.away;
      if (rolls) this.roll(b, p, street, dt);
      if (sweep) {
        const m = this.meshes[b.kind];
        const seen = !p.away && Math.abs(b.x - focus.x) < REACH && Math.abs(b.z - focus.z) < REACH && m.count < m.instanceMatrix.count;
        b.slot = seen ? m.count++ : -1;
        if (seen) { m.setColorAt(b.slot, b.color); m.instanceColor.needsUpdate = true; }
      }
      if (b.slot >= 0 && (sweep || b.pulled || b.stir)) this.draw(b);
      b.stir = false;
    }
    if (sweep) for (const kind in this.meshes) {
      const m = this.meshes[kind];
      m.visible = m.count > 0;
      m.boundingSphere.center.set(focus.x, focus.y || 0, focus.z); m.boundingSphere.radius = REACH * 1.5;
    }
  }

  draw(b) {
    const o = this.o, m = this.meshes[b.kind];
    o.position.set(b.x, b.y + (b.down ? 0.13 : 0), b.z);
    o.rotation.set(b.down ? Math.PI / 2 : b.lean, b.yaw, 0);
    o.updateMatrix();
    m.setMatrixAt(b.slot, o.matrix);
    m.instanceMatrix.needsUpdate = true;
  }

  roll(b, p, street, dt) {
    if (b.down) {
      if (p.mode === 'walk' && !p.deed && Math.hypot(p.x - b.x, p.z - b.z) < 1) { b.down = false; b.tries = 0; }
      else return;
    }
    if (p.mode === 'walk' && !p.deed) {
      const sx = Math.cos(p.yaw), sz = -Math.sin(p.yaw), hx = p.x + sx * 0.24 - Math.sin(p.yaw) * 0.16, hz = p.z + sz * 0.24 - Math.cos(p.yaw) * 0.16;
      let dx = hx - b.x, dz = hz - b.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.05) { dx = Math.sin(p.yaw); dz = Math.cos(p.yaw); } else { dx /= d; dz /= d; }
      b.x = hx - dx * PULL; b.z = hz - dz * PULL; b.y = p.y; b.yaw = Math.atan2(dx, dz);
      b.lean += (LEAN - b.lean) * Math.min(1, dt * 7);
      b.pulled = true;
      if (!p.gesture?.kind) street.gesture(p, 'pull', 1e9);
      return;
    }
    if (p.gesture?.kind === 'pull') p.gesture.kind = null;
    if (!b.pulled && b.lean < 0.01) return;
    b.stir = true;
    if (p.mode === 'flee' || p.mode === 'down' || p.body || p.deed === 'cower') { b.down = true; b.pulled = false; b.lean = 0; return; }
    b.lean = Math.max(0, b.lean - dt * 4);
    if (!b.lean) b.pulled = false;
  }
}
