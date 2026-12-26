import * as THREE from 'three';
import { horizon } from '../stream/horizon.js';

// Three tests a bounding sphere per mesh. A flat block's sphere often
// reaches well past the edge of the street and into the sun's shadow map.
// Only register fixed, world-space batches. Their boxes are valid across
// camera moves and don't need to be rebuilt when the time of day changes.
export class TileBounds {
  constructor(sun) {
    this.sun = sun;
    this.meshes = new Map();
    this.hidden = [];
    this.skippedShadows = [];
    this.matrix = new THREE.Matrix4();
    this.view = new THREE.Frustum();
    this.enabled = true;
    this.light = null;   // the sun camera's frustum while its map is drawn in this render, for detail-cull.js too
    this.thin = null;    // batches it looks after are left to it (instance-thin.js)
  }

  add(mesh) {
    const source = mesh.isInstancedMesh ? mesh : mesh.geometry;
    if (!source.boundingBox) source.computeBoundingBox();
    // Leave room for surface depth offsets and world-coordinate rounding.
    this.meshes.set(mesh, source.boundingBox.clone().expandByScalar(.5));
  }

  remove(mesh) {
    this.meshes.delete(mesh);
  }

  begin(renderer, camera) {
    this.light = null;
    horizon.begin(camera);
    if (!this.enabled || camera.isArrayCamera) return;
    this.view.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const shadow = renderer.shadowMap;
    let light = null;
    if (shadow.enabled && (shadow.autoUpdate || shadow.needsUpdate) && this.sun.castShadow) {
      // Scene and camera transforms are current in Scene.onBeforeRender.
      // Use the same snapped light camera that Three will use this frame.
      this.sun.shadow.updateMatrices(this.sun);
      light = this.light = this.sun.shadow.getFrustum();
    }
    this.meshes.forEach((box, mesh) => {
      if (!mesh.visible || !mesh.frustumCulled || (mesh.isInstancedMesh && this.thin?.enabled && this.thin.batches.has(mesh))) return;
      const caster = light && mesh.castShadow;
      if (caster && light.intersectsBox(box)) return;
      if (!this.view.intersectsBox(box) || horizon.hidesBox(box)) {
        mesh.visible = false;
        this.hidden.push(mesh);
      } else if (caster) {
        mesh.castShadow = false;
        this.skippedShadows.push(mesh);
      }
    });
  }

  end() {
    for (const mesh of this.hidden) mesh.visible = true;
    for (const mesh of this.skippedShadows) mesh.castShadow = true;
    this.hidden.length = this.skippedShadows.length = 0;
  }
}
