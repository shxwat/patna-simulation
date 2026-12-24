// Garage pictures, rendered from the game's own vehicles: node tools/assets/garage-thumbs.mjs [id ...]
// Writes assets/ui/garage/<id>.webp, 480x270 on a clear background, the same three-quarter view for all.
import fs from 'node:fs';
import sharp from 'sharp';
import { launch, openPage } from '../headless.mjs';

const out = new URL('../../assets/ui/garage/', import.meta.url);
fs.mkdirSync(out, { recursive: true });
const { browser, context } = await launch({ width: 960, height: 540 });
try {
  const { page, errors } = await openPage(context, '?debug', {
    shellOnly: true,
  });
  const ids = await page.evaluate(async (wanted) => {
    const T = await import('three');
    const { loadAll, loadHi } = await import('/src/core/assets.js');
    const { PlayerVehicle } = await import('/src/gameplay/player.js');
    const { garageIds, garageType } = await import('/src/vehicles/catalog.js');
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(1440, 810, false);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    await loadAll(renderer, { high: true }, 'Fortuner');

    // studio: a soft box overhead, two long strip lights and a dim surround
    const studio = new T.Scene();
    studio.background = new T.Color(0x23262b);
    const panel = (w, h, power, x, y, z) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(power, power, power * 1.03), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, .6, 0); studio.add(m);
    };
    panel(9, 5, 5.5, 0, 9, 1); panel(12, 1.5, 7, 9, 4, 4); panel(12, 1.3, 4.5, -9, 3, 3); panel(7, 2.4, 3, 0, 3.4, 10); panel(8, 1.4, 3, 1, 4, -10);
    const floor = new T.Mesh(new T.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0x15171a }));
    floor.position.y = -.6; studio.add(floor);
    const scene = new T.Scene();
    scene.environment = new T.PMREMGenerator(renderer).fromScene(studio, .015).texture;
    scene.environmentIntensity = .95;
    const key = new T.DirectionalLight(0xfff4e6, 2.1);
    key.position.set(4.5, 7, 5); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 7; key.shadow.normalBias = .03;
    scene.add(key, key.target);
    const ground = new T.Mesh(new T.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new T.ShadowMaterial({ opacity: .5 }));
    ground.receiveShadow = true; scene.add(ground);
    const camera = new T.PerspectiveCamera(20, 16 / 9, .1, 80), list = wanted.length ? wanted : garageIds;

    window.shoot = async (id) => {
      await loadHi(id);
      const v = new PlayerVehicle(scene, garageType(id), id, { detailed: true });
      v.setDriven?.(false);
      if (v.driver) v.driver.visible = false;
      for (const m of v.riderMeshes || []) m.visible = false;
      v.groundVisuals({ driveSurfaceAt: () => 0, heightAt: () => 0 }, true);
      v.render(0, 0);
      v.model.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = !o.material.transparent; o.receiveShadow = false;
        // mirror the studio instead of the street the paint normally draws for itself
        if (o.material.isMeshPhysicalMaterial) { o.material.defines = { ...o.material.defines, STREET_PROBE: '' }; o.material.needsUpdate = true; }
      });
      scene.updateMatrixWorld(true);
      const box = new T.Box3(), part = new T.Box3();
      v.model.traverseVisible((o) => { if (o.isMesh) box.union(part.copy(o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox)).applyMatrix4(o.matrixWorld)); });
      const size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
      const half = Math.max(size.x, size.z) * .75;
      Object.assign(key.shadow.camera, { left: -half, right: half, top: half, bottom: -half, far: 30 });
      key.shadow.camera.updateProjectionMatrix();
      key.position.set(mid.x + half * .1, half * 2.4, mid.z + half * .8); key.target.position.copy(mid);
      // back off until every corner of the body is inside the frame
      const dir = new T.Vector3(-.74, .15, .85).normalize(), corner = new T.Vector3();
      let far = 3;
      for (; far < 70; far += .1) {
        camera.position.copy(mid).addScaledVector(dir, far); camera.lookAt(mid); camera.updateMatrixWorld(true);
        let edge = 0;
        for (let i = 0; i < 8; i++) {
          corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
          edge = Math.max(edge, Math.abs(corner.x), Math.abs(corner.y));
        }
        if (edge < .97) break;
      }
      renderer.render(scene, camera);
      const image = renderer.domElement.toDataURL('image/png');
      scene.remove(v.group);
      return image;
    };
    return list;
  }, process.argv.slice(2));
  for (const id of ids) {
    const png = Buffer.from((await page.evaluate((id) => window.shoot(id), id)).split(',')[1], 'base64');
    const file = new URL(id + '.webp', out);
    await sharp(png).resize(480, 270, { kernel: 'lanczos3' }).webp({ quality: 82, alphaQuality: 85 }).toFile(file.pathname);
    console.log(id, fs.statSync(file).size, Math.round(performance.now() / 1000) + 's');
  }
  if (errors.length) throw new Error(errors.join('\n'));
} finally {
  await browser.close();
}
