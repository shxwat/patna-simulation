// node assemble.mjs <parts dir> <donor cars dir> <out cars dir>   (the installed assets/models/cars can be its own donor)
// Builds ScorpioS11.glb (traffic) and hi/ScorpioS11.glb (player) from build.py's panels. The tyres and
// the brakes come from the project's earlier S11 model (donor); node names are the ones the game hinges, steers and lights.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const req = createRequire(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../package.json'));
const load = async (name) => import(pathToFileURL(req.resolve(name)).href);
const { Document, NodeIO } = await load('@gltf-transform/core');
const { ALL_EXTENSIONS, KHRDracoMeshCompression, KHRMaterialsClearcoat } = await load('@gltf-transform/extensions');
const { weld, prune, dedup } = await load('@gltf-transform/functions');
const draco = req('draco3dgltf');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco.createDecoderModule(), 'draco3d.encoder': await draco.createEncoderModule() });

const [partsDir, donorDir, outDir] = process.argv.slice(2);
const manifest = JSON.parse(fs.readFileSync(path.join(partsDir, 'parts.json')));
const blob = fs.readFileSync(path.join(partsDir, 'parts.bin'));

// colour (linear), roughness, metalness, [clearcoat, its roughness], extras
const FINISH = {
  carpaint: { c: [.0043, .00475, .0053], r: .30, m: .1, coat: [1, .035] },
  gloss_black: { c: [.0055, .0055, .0062], r: .20, m: 0, coat: [.8, .05] },
  black_plastic: { c: [.0145, .0145, .0152], r: .58, m: 0 },
  grille_black: { c: [.0065, .0065, .007], r: .36, m: 0 },
  black_matte: { c: [.0075, .0075, .008], r: .88, m: 0 },
  chassis: { c: [.012, .012, .012], r: .85, m: .1 },
  lamp_housing: { c: [.0065, .0068, .0072], r: .30, m: .2 },
  glass_tint: { c: [.021, .027, .031], a: .72, r: .06, m: 0, coat: [.6, .03] },
  lamp_lens: { c: [.006, .007, .008], a: .14, r: .04, m: 0, coat: [1, .02] },
  foglight_lens: { c: [.70, .73, .76], r: .16, m: .35, coat: [.6, .05] },
  reflector: { c: [.86, .87, .89], r: .13, m: 1 },
  chrome: { c: [.80, .81, .83], r: .11, m: 1 },
  silver_trim: { c: [.58, .59, .61], r: .33, m: .70 },
  satin_silver_skid_plate: { c: [.60, .61, .63], r: .36, m: .60 },
  led_white: { c: [.80, .83, .87], r: .16, m: 0, e: [.30, .31, .33] },
  projector: { c: [.045, .05, .06], r: .03, m: .1, coat: [1, .01] },
  bonnet_shutline_rubber: { c: [.004, .004, .004], r: .8, m: 0 },
  amber_lens: { c: [.42, .105, .012], r: .16, m: 0 },
  mirror_amber: { c: [.30, .085, .012], r: .18, m: 0 },
  mirror: { c: [.75, .78, .80], r: .03, m: 1 },
  rear_red_optics: { c: [.46, .010, .014], r: .14, m: .05, coat: [1, .03] },
  rear_clear_optics: { c: [.72, .73, .74], r: .15, m: .45, coat: [.8, .05] },
  rear_center_stop_lens: { c: [.30, .009, .014], r: .27, m: .1 },
  rear_reflector_prisms: { c: [.26, .008, .010], r: .28, m: .2 },
  rear_mudflap: { c: [.013, .014, .015], r: .92, m: 0 },
  brake: { c: [.32, .32, .33], r: .42, m: .9 },
  rim_black: { c: [.010, .010, .011], r: .24, m: .2, coat: [.6, .08] },
  rim_cut: { c: [.80, .81, .83], r: .27, m: .82 },
  dark_chrome: { c: [.30, .31, .33], r: .22, m: 1 },
  int_headliner: { c: [.300, .270, .225], r: .95, m: 0 },
  int_beige: { c: [.330, .262, .180], r: .72, m: 0 },
  int_leather: { c: [.330, .258, .175], r: .60, m: 0 },
  int_leather_black: { c: [.0125, .0120, .0118], r: .55, m: 0 },
  int_black: { c: [.0110, .0110, .0115], r: .68, m: 0 },
  int_gloss: { c: [.0045, .0045, .005], r: .16, m: 0 },
  int_carpet: { c: [.0140, .0130, .0120], r: 1, m: 0 },
  int_screen: { c: [.0030, .0032, .0036], r: .16, m: 0 },
  int_silver: { c: [.46, .46, .47], r: .34, m: .85 },
};
const HINGE = [.868, .86, .758];

for (const level of ['lo', 'hi']) {
  const donor = await io.read(path.join(donorDir, level === 'hi' ? 'hi' : '', 'ScorpioS11.glb'));
  const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene('Scene');
  const coat = doc.createExtension(KHRMaterialsClearcoat), mats = new Map();
  const material = (name) => {
    if (mats.has(name)) return mats.get(name);
    const f = FINISH[name]; if (!f) throw new Error('no finish for ' + name);
    const m = doc.createMaterial(name).setBaseColorFactor([...f.c, f.a ?? 1]).setRoughnessFactor(f.r).setMetallicFactor(f.m)
      .setDoubleSided(/glass|lens|int_headliner|int_beige|carpaint|matte/.test(name));
    if (f.a) m.setAlphaMode('BLEND');
    if (f.e) m.setEmissiveFactor(f.e);
    if (f.coat) m.setExtension('KHR_materials_clearcoat', coat.createClearcoat().setClearcoatFactor(f.coat[0]).setClearcoatRoughnessFactor(f.coat[1]));
    mats.set(name, m); return m;
  };
  // donor materials, by name, for the tyres that are carried over
  const carried = (src) => {
    const name = src.getName();
    if (FINISH[name]) return material(name);
    if (mats.has('d:' + name)) return mats.get('d:' + name);
    const m = doc.createMaterial(name).setBaseColorFactor(src.getBaseColorFactor()).setRoughnessFactor(src.getRoughnessFactor()).setMetallicFactor(src.getMetallicFactor()).setDoubleSided(true);
    if (/^rubber/.test(name)) m.setBaseColorFactor(name === 'rubber' ? [.017, .017, .018, 1] : [.021, .021, .022, 1]).setRoughnessFactor(.9);
    mats.set('d:' + name, m); return m;
  };
  const accessor = (array, type) => doc.createAccessor().setArray(array).setType(type).setBuffer(buffer);
  const node = (name, parent, at) => { const n = doc.createNode(name); if (at) n.setTranslation(at); (parent ? parent : scene).addChild(n); return n; };
  const mesh = (n, groups) => {
    const m = doc.createMesh(n.getName());
    for (const [mat, list] of groups) {
      const count = list.reduce((s, g) => s + g.p.length, 0), p = new Float32Array(count), q = new Float32Array(count); let o = 0;
      for (const g of list) { p.set(g.p, o); q.set(g.n, o); o += g.p.length; }
      const uv = new Float32Array(count / 3 * 2);
      const cloth = mat.getName().startsWith('int_');
      for (let t = 0; t < count / 9; t++) {
        const k = t * 9, a = [0, 1, 2].map((c) => Math.abs(q[k + c] + q[k + 3 + c] + q[k + 6 + c]));
        // cabin cloth is mapped along the face it lies on; everything else along the side of the car
        const [u, v] = !cloth || a[0] >= a[1] && a[0] >= a[2] ? [2, 1] : a[1] >= a[2] ? [0, 2] : [0, 1];
        for (let c = 0; c < 3; c++) { uv[t * 6 + c * 2] = p[k + c * 3 + u]; uv[t * 6 + c * 2 + 1] = p[k + c * 3 + v]; }
      }
      m.addPrimitive(doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', accessor(p, 'VEC3')).setAttribute('NORMAL', accessor(q, 'VEC3')).setAttribute('TEXCOORD_0', accessor(uv, 'VEC2')));
    }
    n.setMesh(m); return n;
  };
  const add = (groups, mat, g) => { if (!groups.has(mat)) groups.set(mat, []); groups.get(mat).push(g); };
  const flip = ({ p, n }) => {   // mirror to the other side, keeping faces outward
    const P = new Float32Array(p.length), N = new Float32Array(p.length);
    for (let t = 0; t < p.length; t += 9) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) {
      const s = k === 0 ? -1 : 1; P[t + c * 3 + k] = s * p[t + (2 - c) * 3 + k]; N[t + c * 3 + k] = s * n[t + (2 - c) * 3 + k]; }
    return { p: P, n: N };
  };
  const read = (m) => { const n = m.triangles * 9, at = (o) => new Float32Array(blob.buffer.slice(blob.byteOffset + o, blob.byteOffset + o + n * 4)); return { p: at(m.offset), n: at(m.offset + n * 4) }; };
  const parts = manifest.filter((m) => m.level === level);
  const group = (where, map = (g) => g) => { const g = new Map(); for (const m of parts) if (m.node === where) add(g, material(m.material), map(read(m))); return g; };
  const fromDonor = (name, keep = () => true) => {
    const n = donor.getRoot().listNodes().find((o) => o.getName() === name), out = new Map(); if (!n) throw new Error('donor has no ' + name);
    for (const pr of n.getMesh().listPrimitives()) {
      if (!keep(pr.getMaterial().getName())) continue;
      const P = pr.getAttribute('POSITION'), N = pr.getAttribute('NORMAL'), I = pr.getIndices(), c = I ? I.getCount() : P.getCount(), p = new Float32Array(c * 3), q = new Float32Array(c * 3), v = [];
      for (let i = 0; i < c; i++) { const j = I ? I.getScalar(i) : i; p.set(P.getElement(j, v), i * 3); q.set(N.getElement(j, v), i * 3); }
      add(out, carried(pr.getMaterial()), { p, n: q });
    }
    return [out, n.getTranslation()];
  };

  const veh = node('veh_ScorpioS11');
  const body = group('body'); mesh(node('body_ScorpioS11', veh), body);
  mesh(node('head_ScorpioS11', veh), group('head'));
  mesh(node('tail_ScorpioS11', veh), group('tail'));
  // The game never dents a mesh called int_*: that holds what the driver sits in and reads. The rest of the cabin lies
  // close to the shell and has to fold with it, or seats and dash ends would show through a crushed door or tailgate.
  const fixed = new Map(), folds = new Map();
  for (const m of parts) if (m.node === 'int_cabin') {
    const g = read(m), stays = [], goes = [];
    for (let t = 0; t < g.p.length; t += 9) {
      const [x, y, z] = [0, 1, 2].map((k) => (g.p[t + k] + g.p[t + 3 + k] + g.p[t + 6 + k]) / 3);
      (/^(seat_front|armrest)/.test(m.part) || Math.abs(x) < .62 && y < 1.3 && z > -.25 && z < .85 ? stays : goes).push(t);
    }
    for (const [to, list] of [[fixed, stays], [folds, goes]]) if (list.length) {
      const pick = (a) => { const o = new Float32Array(list.length * 9); list.forEach((t, i) => o.set(a.subarray(t, t + 9), i * 9)); return o; };
      add(to, material(m.material), { p: pick(g.p), n: pick(g.n) });
    }
  }
  mesh(node('int_cabin', veh), fixed); mesh(node('cabin_ScorpioS11', veh), folds);
  for (const name of ['int_wheel_rim', 'int_wheel_hub']) mesh(node(name, veh), group(name));
  for (const [side, s] of [['driver', -1], ['passenger', 1]]) {
    const at = [s * HINGE[0], HINGE[1], HINGE[2]], pivot = node('s11_door_' + side, veh, at);
    const g = group('door', s > 0 ? undefined : flip);
    mesh(node('s11_door_assembly_' + side, pivot, at.map((v) => -v)), g);
    const local = (name, x, y, z) => node(`s11_${name}_${side}`, pivot, [s * x - at[0], y - at[1], z - at[2]]);
    local('door_back', .862, .94, -.176); local('grip_inner', .735, .985, .30); local('grip_outer', .905, 1.122, -.04);
  }
  const AX = [[-.775, 1.428], [.775, 1.428], [-.775, -1.252], [.775, -1.252]];
  AX.forEach(([x, z], i) => {
    const [tyre] = fromDonor(`wheel${i}_ScorpioS11.001`, (m) => /^rubber|^brake|^chassis/.test(m));
    for (const [mat, list] of group('wheel', x > 0 ? undefined : flip)) for (const g of list) add(tyre, mat, g);
    mesh(node(`wheel${i}_ScorpioS11.001`, veh, [x, .372, z]), tyre);
  });
  // meshes stay separate: the game tells the wheels apart by their mesh names
  await doc.transform(weld({ overwrite: false }), dedup({ propertyTypes: ['Accessor', 'Material', 'Texture'] }), prune({ keepAttributes: true, keepLeaves: true }));
  doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({ method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER, encodeSpeed: 3, decodeSpeed: 5,
    quantizationBits: { POSITION: 14, NORMAL: 10, TEX_COORD: 8, COLOR: 8, GENERIC: 8 } });
  const file = path.join(outDir, level === 'hi' ? 'hi' : '', 'ScorpioS11.glb'); fs.mkdirSync(path.dirname(file), { recursive: true });
  await io.write(file, doc);
  let tris = 0; for (const n of doc.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() ?? []) tris += p.getIndices().getCount() / 3;
  console.log(level, Math.round(tris), 'triangles', fs.statSync(file).size, 'bytes', doc.getRoot().listMaterials().length, 'materials');
}
