// node tools/vehicles/plain-livery.mjs get|set <in.glb> <material> <dir> [out.glb]
// Writes a material's texture images to a folder (get), or puts edited ones back (set): used to take maker names off a livery.
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import draco from 'draco3dgltf';
const [mode, src, name, dir, out] = process.argv.slice(2);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco.createDecoderModule(), 'draco3d.encoder': await draco.createEncoderModule() });
const doc = await io.read(src);
const mat = doc.getRoot().listMaterials().find((m) => m.getName() === name);
const slots = { color: mat.getBaseColorTexture(), normal: mat.getNormalTexture(), rough: mat.getMetallicRoughnessTexture() };
for (const [slot, tex] of Object.entries(slots)) {
  if (!tex) continue;
  const file = `${dir}/${slot}.${tex.getMimeType().split('/')[1]}`;
  if (mode === 'get') { fs.writeFileSync(file, tex.getImage()); console.log(file, tex.getSize()); }
  else tex.setImage(fs.readFileSync(file));
}
if (mode === 'set') await io.write(out, doc);
