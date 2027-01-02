import * as THREE from 'three';

// Scene-only, unbadged City-style saloon. Keep the donor's articulated cabin,
// glass, tyres, handles, door pivots and registration. Never edit cached meshes.
export function encounterCar(ctx, at) {
  const car = ctx.vehicle('Baleno', at, { id: 'nightSedan', paint: 0x1d4583 });
  const pv = car.pv;
  ctx.story.encounterPlate ??= pv.plateId;
  pv.plateId = ctx.story.encounterPlate;
  pv.registration.set(pv.plateId);
  const local = new THREE.Vector3(),
    matrix = new THREE.Matrix4(),
    inverse = new THREE.Matrix4();
  pv.model.updateWorldMatrix(true, true);
  const frame = pv.body.matrixWorld.clone().invert();
  const { smoothstep } = THREE.MathUtils;
  pv.model.traverse((mesh) => {
    if (!mesh.isMesh || mesh.isSkinnedMesh) return;
    matrix.multiplyMatrices(frame, mesh.matrixWorld);
    inverse.copy(matrix).invert();
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    if (g.boundingBox.clone().applyMatrix4(matrix).min.z > -1.5) return;
    const geo = ctx.owned.geo(g.clone());
    mesh.geometry = geo;
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      local.fromBufferAttribute(p, i).applyMatrix4(matrix);
      // Extend the rear overhang beyond the wheel arch and flatten the deck
      // just below the backlight. The backlight stays with the cabin.
      const rear = smoothstep(-local.z, 1.51, 1.88);
      const deck = 1 - smoothstep(local.y, 0.98, 1.135);
      local.z -= 0.48 * rear * deck;
      local.y -= 0.055 * rear * smoothstep(local.y, 0.84, 1.08);
      local.applyMatrix4(inverse);
      p.setXYZ(i, local.x, local.y, local.z);
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    if (geo.attributes.normal) geo.computeVertexNormals();
  });
  pv.dims.L += 0.48;
  const chrome = ctx.owned.std({ color: 0xdde1eb, metalness: 0.78, roughness: 0.23, envMapIntensity: 1.2 });
  const trim = ctx.owned.std({ color: 0x121620, roughness: 0.25, metalness: 0.28 });
  const led = ctx.owned.basic({ color: new THREE.Color(2.8, 3.1, 3.4) });
  const rear = ctx.owned.basic({ color: new THREE.Color(1.95, 0.018, 0.012) });
  // Swept chrome brow, split grille and continuous light signatures.
  function strip(material, points, radius) {
    const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
    const g = ctx.owned.geo(new THREE.TubeGeometry(path, 16, radius, 6, false));
    pv.body.add(new THREE.Mesh(g, material));
  }
  for (const side of [-1, 1]) {
    const sideStrip = (m, p, r) =>
      strip(
        m,
        p.map(([x, y, z]) => [side * x, y, z]),
        r
      );
    sideStrip(
      trim,
      [
        [0, 0.731, 1.981],
        [0.33, 0.754, 1.96],
        [0.56, 0.797, 1.895],
        [0.75, 0.846, 1.674],
      ],
      0.05
    );
    sideStrip(
      chrome,
      [
        [0, 0.758, 2.024],
        [0.33, 0.786, 1.996],
        [0.56, 0.826, 1.932],
        [0.75, 0.875, 1.693],
      ],
      0.019
    );
    sideStrip(
      led,
      [
        [0.43, 0.714, 1.964],
        [0.58, 0.739, 1.918],
        [0.71, 0.794, 1.798],
      ],
      0.013
    );
    sideStrip(
      rear,
      [
        [0.34, 0.853, -2.447],
        [0.53, 0.851, -2.403],
        [0.68, 0.818, -2.298],
        [0.746, 0.779, -2.07],
      ],
      0.023
    );
  }
  return car;
}
