// The Ambassador's front side windows came out of tools/blender/build_indian_cars.py in two: the top strip stayed on
// the body and hung in the air when the door opened. This gives the strip to its door. Run it after a rebuild, before
// optimising: node tools/assets/join-amby-glass.mjs && node tools/assets/optimize.mjs --only=<file>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const root = new URL('../../assets/models/cars/', import.meta.url).pathname;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const glass = (node) => node.getMesh().listPrimitives().find((part) => part.getMaterial().getName() === 'glass');
for (const name of ['Ambassador', 'AmbyTaxi']) for (const dir of ['', 'hi/']) {
  const file = root + dir + name + '.glb', doc = await io.read(file), nodes = doc.getRoot().listNodes();
  const body = glass(nodes.find((n) => n.getName() === 'body_' + name)), index = body.getIndices(), at = body.getAttribute('POSITION');
  const kept = [], moved = { driver: [], passenger: [] }, e = [];
  for (let i = 0; i < index.getCount(); i += 3) {
    const t = [0, 1, 2].map((k) => index.getScalar(i + k)), p = t.map((k) => [...at.getElement(k, e)]);
    const strip = p.every(([x, , z]) => Math.abs(x) > .645 && z > -.02 && z < .73);
    (strip ? moved[p[0][0] < 0 ? 'driver' : 'passenger'] : kept).push(...t);
  }
  if (!moved.driver.length && !moved.passenger.length) { console.log(dir + name, 'already joined'); continue; }
  for (const [side, list] of Object.entries(moved)) {
    const node = nodes.find((n) => n.getName() === `door_${side}_body`), pane = glass(node), off = node.getWorldTranslation(), first = pane.getAttribute('POSITION').getCount();
    for (const key of pane.listSemantics()) {
      const to = pane.getAttribute(key), from = body.getAttribute(key), size = to.getElementSize(), old = to.getArray(), all = new (old.constructor)(old.length + list.length * size);
      if (!from) throw new Error(`${name}: the body glass has no ${key}`);
      all.set(old); to.setArray(all);
      list.forEach((v, i) => { from.getElement(v, e); to.setElement(first + i, key === 'POSITION' ? e.slice(0, 3).map((q, k) => q - off[k]) : e.slice(0, size)); });
    }
    const was = pane.getIndices().getArray();
    pane.getIndices().setArray(Uint16Array.from([...was, ...list.map((_, i) => first + i)]));
  }
  index.setArray(new (index.getArray().constructor)(kept));
  doc.getRoot().listExtensionsUsed().find((x) => x.extensionName === 'KHR_draco_mesh_compression')?.dispose();
  await io.write(file, doc);
  console.log(dir + name, moved.driver.length / 3, moved.passenger.length / 3, 'triangles given to the doors');
}
