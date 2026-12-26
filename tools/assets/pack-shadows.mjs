// Puts the silhouettes from tools/blender/build_indian_shadows.py into the shared shadow pack, replacing the old ones:
//   node tools/assets/pack-shadows.mjs <shadows.glb>      (then raise the ?v= of traffic-shadows.glb in src/core/assets.js)
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco, prune } from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

const file = new URL('../../assets/models/traffic-shadows.glb', import.meta.url).pathname;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });
const pack = await io.read(file), root = pack.getRoot(), buffer = root.listBuffers()[0];
const kept = root.listMeshes()[0].listPrimitives()[0].listSemantics();
for (const node of (await io.read(process.argv[2])).getRoot().listNodes()) {
  const name = node.getName(), from = node.getMesh()?.listPrimitives()[0];
  if (!from || !name.startsWith('shadow_')) continue;
  const old = root.listNodes().find((n) => n.getName() === name), scene = root.listScenes()[0];
  const parent = old?.getParentNode() ?? scene;
  if (old) { old.getMesh()?.dispose(); old.dispose(); }
  const copy = (accessor) => pack.createAccessor().setType(accessor.getType()).setArray(accessor.getArray().slice()).setBuffer(buffer);
  const part = pack.createPrimitive().setIndices(copy(from.getIndices()));
  for (const semantic of kept) if (from.getAttribute(semantic)) part.setAttribute(semantic, copy(from.getAttribute(semantic)));
  parent.addChild(pack.createNode(name).setMesh(pack.createMesh(name).addPrimitive(part)).setMatrix(node.getMatrix()));
  console.log(name, from.getIndices().getCount() / 3, 'triangles', old ? 'replaced' : 'added');
}
await pack.transform(prune(), draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10 }));
await io.write(file, pack);
