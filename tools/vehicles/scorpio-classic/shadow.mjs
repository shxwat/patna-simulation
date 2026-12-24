// node shadow.mjs <parts dir> <traffic-shadows.glb>: adds or replaces shadow_ScorpioS11 in the shared shadow pack.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const req = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../package.json'));
const load = async (name) => import(pathToFileURL(req.resolve(name)).href);
const { NodeIO } = await load('@gltf-transform/core');
const { ALL_EXTENSIONS } = await load('@gltf-transform/extensions');
const draco = req('draco3dgltf');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco.createDecoderModule(), 'draco3d.encoder': await draco.createEncoderModule() });
const [dir, file] = process.argv.slice(2), doc = await io.read(file), root = doc.getRoot();
const { vertices, triangles } = JSON.parse(fs.readFileSync(path.join(dir, 'shadow.json'))), b = fs.readFileSync(path.join(dir, 'shadow.bin'));
const raw = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), v = new Float32Array(raw, 0, vertices * 3), t = new Uint32Array(raw, vertices * 12, triangles * 3);
const old = root.listNodes().find((n) => n.getName() === 'shadow_ScorpioS11'), model = root.listNodes().find((n) => n.getName() === 'shadow_Scorpio');
if (old) { old.getMesh()?.dispose(); old.dispose(); }
const semantics = model.getMesh().listPrimitives()[0].listSemantics(), buffer = root.listBuffers()[0];
const prim = doc.createPrimitive().setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(v).setBuffer(buffer)).setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(t)).setBuffer(buffer));
if (semantics.includes('NORMAL')) {
  const n = new Float32Array(v.length);
  for (let i = 0; i < t.length; i += 3) {
    const [a, c, d] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3], e = [0, 1, 2].map((k) => v[c + k] - v[a + k]), f = [0, 1, 2].map((k) => v[d + k] - v[a + k]);
    const m = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    for (const o of [a, c, d]) for (let k = 0; k < 3; k++) n[o + k] += m[k];
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(n).setBuffer(buffer));
}
(model.getParentNode() ?? root.listScenes()[0]).addChild(doc.createNode('shadow_ScorpioS11').setMesh(doc.createMesh('shadow_ScorpioS11').addPrimitive(prim)));
await io.write(file, doc);
console.log('shadow pack', fs.statSync(file).size, 'bytes', root.listNodes().length, 'nodes; attributes', semantics.join());
