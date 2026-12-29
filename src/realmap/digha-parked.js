// The cars left on the forecourt. They are ordinary parked cars of the game (W.parked): solid, and the player can take one.
// Traffic draws parked cars in full detail up to 400 m, which is too dear for a row along an open road. So they join
// W.parked after Traffic has made its batches, and are drawn here: the full model close by, a light one further off.
import * as THREE from 'three';
import { A, tyreMat } from '../core/assets.js';
import { copyFinish } from '../vehicles/finish.js';
import { plateBatch, vehiclePlate } from '../vehicles/registration.js';
import { contactMaterial, vehicleCaster } from '../vehicles/vehicle-shadows.js';

const NEAR = 42, FAR = 260, LIFT = .03;
const LIGHT = { truck: 'Truck_01', auto: 'Rickshaw_01', suv: 'SUV_02' }, PAINT = [0xf1f1ee, 0xe9e9e6, 0xb9bcbe, 0x8f9498, 0x2a2c30, 0x7d1f22, 0x24407c, 0x6a4a34];

export function parkedCars(scene, W, cars) {
  if (!cars.length) return;
  const o = new THREE.Object3D(), finish = new Map(), white = new THREE.Color(0xffffff);
  const pose = (v, sx = 1, sy = 1, sz = 1, y = LIFT) => { o.position.set(v.x, v.y + y, v.z); o.rotation.set(0, v.yaw, 0); o.scale.set(sx, sy, sz); o.updateMatrix(); return o.matrix; };
  // a painted panel takes the colour of its car, as in traffic
  const painted = (part) => { const m = part.mat; if (!m.userData.paint || m.map) return null; if (!finish.has(m)) { const c = copyFinish(m); c.color.copy(white); finish.set(m, c); } return finish.get(m); };
  const add = (geo, mat, n, parent) => { const mesh = new THREE.InstancedMesh(geo, mat, n); mesh.name = 'forecourt car'; mesh.frustumCulled = n === 1; parent.add(mesh); return mesh; };

  for (const [i, v] of cars.entries()) {
    v.pcol ??= A.veh[v.variant].paint?.clone() ?? new THREE.Color(PAINT[(i * 5 + 1) % PAINT.length]);
    v.view = null;
    vehiclePlate(v);
    v.row = { draw() { if (v.view) place(v); move(); } };   // knocked aside by another car
  }
  // the full model, made when somebody first comes near
  const open = (v) => {
    const vd = A.veh[v.variant], group = new THREE.Group(), shade = A.shadows?.get(v.variant); group.name = 'forecourt car';
    if (shade) { const c = vehicleCaster(shade, 1); c.count = 1; c.frustumCulled = true; group.add(c); }
    for (const part of vd.parts) {
      if (part.rider) continue;
      const paint = painted(part), mesh = add(part.geo, paint || (part.wheel && part.geo.attributes.wc ? tyreMat(part.mat) : part.mat), 1, group);
      if (!plateBatch(mesh, [v]) && paint) mesh.setColorAt(0, v.pcol);
      mesh.receiveShadow = true; mesh.castShadow = !shade && !part.wheel && !part.mat.transparent;
    }
    if (v.dress) add(v.dress.geometry, v.dress.material, 1, group);
    scene.add(group); v.view = group; place(v);
  };
  const place = (v) => { const m = pose(v); for (const mesh of v.view.children) { mesh.setMatrixAt(0, m); mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); } };

  // the light models, one batch for each of them, and the soft dark patch under every car
  const kinds = new Map(), patch = add(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), contactMaterial(), cars.length, scene);
  patch.renderOrder = 5; patch.userData.noReflect = true; patch.frustumCulled = false;
  for (const v of cars) { const name = LIGHT[v.type] || 'Hatchback_01', vd = A.veh[name]; if (!vd) continue; if (!kinds.has(name)) kinds.set(name, { vd, list: [], meshes: [] }); kinds.get(name).list.push(v); }
  for (const k of kinds.values()) for (const part of k.vd.parts) if (!part.rider) { const paint = painted(part), mesh = add(part.geo, paint || part.mat, k.list.length, scene); mesh.userData.tint = !!paint; if (paint) mesh.setColorAt(0, white); mesh.receiveShadow = true; k.meshes.push(mesh); }
  const move = () => {
    for (const { vd, list, meshes } of kinds.values()) {
      const on = list.filter((v) => !v.gone && v.far);
      on.forEach((v, i) => { const h = v.dims.H / vd.H, m = pose(v, v.dims.W / vd.W, h, v.dims.L / vd.L, (vd.lift ?? 0) * h); for (const mesh of meshes) { mesh.setMatrixAt(i, m); if (mesh.userData.tint) mesh.setColorAt(i, v.pcol); } });
      for (const mesh of meshes) { mesh.count = on.length; mesh.visible = on.length > 0; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    }
    const under = cars.filter((v) => !v.gone && (v.far || v.near));
    under.forEach((v, i) => patch.setMatrixAt(i, pose(v, v.dims.W * 1.7, 1, v.dims.L * 1.15, .034)));
    patch.count = under.length; patch.visible = under.length > 0; patch.instanceMatrix.needsUpdate = true;
  };
  move();

  const before = W.cityUpdate; let wait = 0, joined = false, idle = false;
  W.cityUpdate = (camera) => {
    before?.(camera);
    if (--wait > 0) return;
    wait = 8;   // frames
    // the street life is laid out last of all, long after the traffic's batches
    if (!joined && W.parkedBikes) { joined = true; W.parked.push(...cars.filter((v) => !v.gone)); }
    const { x, z } = camera.position; let changed = false;
    if (cars.every((v) => Math.abs(v.x - x) > 1200 || Math.abs(v.z - z) > 1200)) { if (idle) return; idle = true; } else idle = false;
    for (const v of cars) {
      const d = v.gone ? Infinity : Math.hypot(v.x - x, v.z - z), near = d < NEAR + (v.near ? 4 : 0), far = !near && d < FAR;
      if (near === !!v.near && far === !!v.far) continue;
      v.near = near; v.far = far; changed = true;
      if (near && !v.view) open(v);
      if (v.view) v.view.visible = near;
    }
    if (changed) move();
  };
}
