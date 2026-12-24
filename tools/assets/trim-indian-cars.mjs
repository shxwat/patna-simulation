// Takes the source models' own rear-view mirrors out of the cars from tools/blender/build_indian_cars.py: the game's
// cabin (src/vehicles/car-interior.js) brings one, and the old ones hung in the driver's view. Run it after a
// rebuild, then optimise: node tools/assets/trim-indian-cars.mjs && node tools/assets/optimize.mjs --only=<file>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';

const root = new URL('../../assets/models/cars/', import.meta.url).pathname;
// metres, vehicle frame: [least x, y, z], [most x, y, z]; only triangles wholly inside go
const amby = [[-.15, 1.36, .54], [.15, 1.51, .6]];
// loose chrome chips of a broken dash part, lying at the foot of the Ambassador's windscreen
const chips = [[-.2, 1.04, .8], [.3, 1.16, 1.11]];
const boxes = { M800: [[-.16, 1.22, .07], [.16, 1.41, .17]], Nano: [[-.17, 1.37, .27], [.14, 1.47, .32]], Ambassador: amby, AmbyTaxi: amby };
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
for (const [name, box] of Object.entries(boxes)) for (const dir of ['', 'hi/']) {
  const file = root + dir + name + '.glb', doc = await io.read(file);
  let cut = 0;
  for (const node of doc.getRoot().listNodes()) for (const part of node.getMesh()?.listPrimitives() || []) {
    const w = node.getWorldMatrix(), position = part.getAttribute('POSITION'), index = part.getIndices(), kept = [], e = [],
      areas = box === amby && part.getMaterial().getName() === 'chrome' ? [box, chips] : [box];
    const inside = ([low, high]) => (i) => {
      position.getElement(i, e);
      return [0, 1, 2].every((k) => { const v = w[k] * e[0] + w[4 + k] * e[1] + w[8 + k] * e[2] + w[12 + k]; return v >= low[k] && v <= high[k]; });
    };
    for (let i = 0; i < index.getCount(); i += 3) {
      const t = [0, 1, 2].map((k) => index.getScalar(i + k));
      if (areas.some((area) => t.every(inside(area)))) cut++; else kept.push(...t);
    }
    if (!kept.length) part.dispose();
    else if (kept.length < index.getCount()) index.setArray(new (index.getArray().constructor)(kept));
  }
  if (!cut) { console.log(dir + name, 'already trimmed'); continue; }
  doc.getRoot().listExtensionsUsed().find((x) => x.extensionName === 'KHR_draco_mesh_compression')?.dispose();
  await io.write(file, doc);
  console.log(dir + name, cut, 'triangles removed');
}
