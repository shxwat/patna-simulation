// Low level car bodies, reduced again from the high level ones: node tools/assets/thin-cars.mjs <out dir> Swift Alto ... [--error=1.5] [--mend]
//
//   Reads assets/models/cars/hi/<id>.glb for the shape and assets/models/cars/<id>.glb for everything else: nodes,
//   hinges, materials, small textures, wheels and the plain cabin boards stay as they are. Each primitive's triangles
//   are sorted by what can be seen of them. Outer skin is thinned within a small error in millimetres, so panels stay
//   smooth and shut lines meet; what shows only through glass, an open door or from below is thinned harder; the rest
//   goes. The sources are full of loose edges (parts that only touch), so edges may move, but never past the error:
//   a joint can open by that much and no more, less than a pixel from three metres.
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { draco, prune } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import draco3d from 'draco3dgltf';

await MeshoptSimplifier.ready;
const flags = Object.fromEntries(process.argv.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const [out, ...ids] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const FINE = (+flags.error || 1.5) / 1000, COARSE = (+flags.coarse || 6) / 1000, PIXEL = .004;
const cars = path.resolve(import.meta.dirname, '../../assets/models/cars');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() });

// Faults of the high level sources, mended on the way (and in the sources themselves with --mend).
// gaps: the shut lines of the doors, [z at the sill, z at the roof], where the sill and the roof are. The paint's normals
// lean towards the folded edge there and smear light over the panel: they follow the flat of the panel again.
// over: trim lying on paint of the same shape, closer than the compressed positions can tell apart: it is lifted.
const FAULTS = {
  Alto: { paint: 'primary', gaps: [[-.3, -.36], [.71, .3]], height: [.31, 1.0] },
  Ertiga: { paint: 'primary', gaps: [[.02, 0], [1.02, 1.02]], height: [.32, 1.06] },
  Scorpio: { over: 'wheel_rf.2', on: 'primary', above: 1.2, by: .0035 },
};
function mend(id, list) {
  const fault = FAULTS[id];
  if (!fault) return 0;
  let changed = 0;
  if (fault.over) for (const p of list) {
    if (p.primitive.getMaterial()?.getName() !== fault.over || !/^(body|door)/.test(p.node.getName())) continue;
    const position = p.primitive.getAttribute('POSITION'), normal = p.primitive.getAttribute('NORMAL'), n = [], v = [];
    for (let i = 0; i < position.getCount(); i++) {
      const x = p.at[i * 3], side = Math.sign(x); normal.getElement(i, n);
      if (p.at[i * 3 + 1] < fault.above || Math.abs(x) < .62 || n[0] * side < .6) continue;
      position.getElement(i, v); position.setElement(i, [v[0] + side * fault.by, v[1], v[2]]); p.at[i * 3] += side * fault.by; changed++;
    }
  }
  if (fault.gaps) {
    // the flat faces of the skin near a shut line, joined over body and door: their mean direction at each height
    const [low, high] = fault.height, near = (y, z) => fault.gaps.some(([a, b]) => Math.abs(z - a - (b - a) * (y - low) / (high - low)) < .075);
    const faces = [];
    for (const p of list) if (p.primitive.getMaterial()?.getName() === fault.paint) for (let t = 0; t < p.index.length; t += 3) {
      const q = [0, 1, 2].map((k) => p.index[t + k] * 3), c = (k, a) => p.at[q[k] + a], y = (c(0, 1) + c(1, 1) + c(2, 1)) / 3;
      if (y < low || y > high || Math.abs(c(0, 0)) < .5 || ![0, 1, 2].some((k) => near(c(k, 1), c(k, 2)))) continue;
      const u = [0, 1, 2].map((a) => c(1, a) - c(0, a)), w = [0, 1, 2].map((a) => c(2, a) - c(0, a)), g = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], area = Math.hypot(...g), side = Math.sign(c(0, 0));
      if (area < 1e-9) continue;
      const flip = Math.sign(g[0]) === side ? 1 : -1;
      if (Math.abs(g[0]) / area < .9) continue;
      faces.push({ p, t, y, side, area, g: g.map((e) => e * flip / area), q, z: (c(0, 2) + c(1, 2) + c(2, 2)) / 3 });
    }
    for (const f of faces) {
      const normal = f.p.primitive.getAttribute('NORMAL'), n = [];
      for (const q of f.q) {
        const i = q / 3, y = f.p.at[q + 1], z = f.p.at[q + 2]; normal.getElement(i, n);
        if (n[0] * f.side < .35 || !near(y, z)) continue;   // the inner sheet and the fold keep theirs
        const sum = [0, 0, 0];
        for (const o of faces) { if (o.side !== f.side) continue; const d = Math.hypot(o.y - y, (o.z - z) * .5); if (d > .09) continue; const w = o.area * (1 - d / .09); for (let a = 0; a < 3; a++) sum[a] += o.g[a] * w; }
        const l = Math.hypot(...sum); if (l < 1e-12) continue;
        (f.p.fresh ||= new Map()).set(i, sum.map((e) => e / l)); changed++;
      }
    }
    for (const p of list) if (p.fresh) for (const [i, n] of p.fresh) p.primitive.getAttribute('NORMAL').setElement(i, n);
  }
  return changed;
}

const isWheel = (node) => /^wheel\d/.test(node.getName());
const parts = (document) => document.getRoot().listNodes().filter((n) => n.getMesh() && !isWheel(n)).flatMap((node) =>
  node.getMesh().listPrimitives().map((primitive) => ({ node, primitive, key: `${node.getName()}|${primitive.getMaterial()?.getName()}` })));

// World positions, indices and one running number per triangle.
function shape({ node, primitive }) {
  const m = node.getWorldMatrix(), a = primitive.getAttribute('POSITION'), at = new Float32Array(a.getCount() * 3), v = [];
  for (let i = 0; i < a.getCount(); i++) { a.getElement(i, v); for (let k = 0; k < 3; k++) at[i * 3 + k] = m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k]; }
  return { at, index: Uint32Array.from(primitive.getIndices().getArray()) };
}

// Which triangles does an orthographic look along (yaw, pitch) reach?
const SIZE = 1500, depth = new Float32Array(SIZE * SIZE);
function look(list, yaw, pitch, blocks, mark) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), h = SIZE / 2;
  depth.fill(-1e9);
  for (const p of list) {
    const s = p.screen ||= new Float32Array(p.at.length);
    for (let i = 0; i < p.at.length; i += 3) {
      const x = p.at[i], y = p.at[i + 1] - .8, z = p.at[i + 2], f = x * sy + z * cy;
      s[i] = (x * cy - z * sy) / PIXEL + h; s[i + 1] = (y * cp - f * sp) / PIXEL + h; s[i + 2] = f * cp + y * sp;
    }
    if (!blocks(p)) continue;
    for (let t = 0; t < p.index.length; t += 3) {
      const a = p.index[t] * 3, b = p.index[t + 1] * 3, c = p.index[t + 2] * 3;
      const ax = s[a], ay = s[a + 1], bx = s[b], by = s[b + 1], dx = s[c], dy = s[c + 1], area = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
      if (Math.abs(area) < 1e-6) continue;
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, dx))), x1 = Math.min(SIZE - 1, Math.floor(Math.max(ax, bx, dx)));
      const y0 = Math.max(0, Math.ceil(Math.min(ay, by, dy))), y1 = Math.min(SIZE - 1, Math.floor(Math.max(ay, by, dy)));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const u = ((x - ax) * (dy - ay) - (y - ay) * (dx - ax)) / area, w = ((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / area;
        if (u < 0 || w < 0 || u + w > 1) continue;
        const d = s[a + 2] + u * (s[b + 2] - s[a + 2]) + w * (s[c + 2] - s[a + 2]), at = y * SIZE + x;
        if (d > depth[at]) depth[at] = d;
      }
    }
  }
  for (const p of list) {
    const s = p.screen;
    for (let t = 0, n = 0; t < p.index.length; t += 3, n++) {
      if (p.seen[n] & mark) continue;
      const a = p.index[t] * 3, b = p.index[t + 1] * 3, c = p.index[t + 2] * 3;
      for (let k = 0; k < 4; k++) {
        const u = k === 0 ? 1 / 3 : k === 1 ? .8 : .1, w = k === 0 ? 1 / 3 : k === 2 ? .8 : .1, q = 1 - u - w;
        const x = Math.round(s[a] * u + s[b] * w + s[c] * q), y = Math.round(s[a + 1] * u + s[b + 1] * w + s[c + 1] * q), d = s[a + 2] * u + s[b + 2] * w + s[c + 2] * q;
        if (x >= 0 && y >= 0 && x < SIZE && y < SIZE && d > depth[y * SIZE + x] - .012) { p.seen[n] |= mark; break; }
      }
    }
  }
}
const around = (n, pitch) => Array.from({ length: n }, (_, i) => [i / n * Math.PI * 2 + .13, pitch]);

function sort(list) {
  const glass = (p) => p.primitive.getMaterial()?.getAlphaMode() === 'BLEND', door = (p) => /^door_|^door |^front_door/.test(p.node.getName());
  for (const [yaw, pitch] of [...around(14, -.08), ...around(16, .14), ...around(14, .45), ...around(8, .9), [0, 1.57]]) look(list, yaw, pitch, () => true, 1);
  for (const [yaw, pitch] of [...around(16, .1), ...around(12, .5), ...around(6, -.6), [0, -1.57]]) look(list, yaw, pitch, (p) => !glass(p), 2);
  for (const [yaw, pitch] of [...around(10, .1), ...around(8, .5)]) look(list, yaw, pitch, (p) => !glass(p) && !door(p), 2);
  let front = -9, back = 9;
  for (const p of list) for (let i = 2; i < p.at.length; i += 3) { front = Math.max(front, p.at[i]); back = Math.min(back, p.at[i]); }
  for (const p of list) {
    // lamp bowls and grille behind their lens count as skin, a neighbour of the skin goes with it
    for (let n = 0; n < p.seen.length; n++) { const z = p.at[p.index[n * 3] * 3 + 2]; if (glass(p) || p.seen[n] && (z > front - .75 || z < back + .3)) p.seen[n] |= 1; }
    const weld = MeshoptSimplifier.generatePositionRemap(p.at, 3);
    for (const mark of [1, 2]) {
      const near = new Uint8Array(weld.length);
      for (let i = 0; i < p.index.length; i++) if (p.seen[i / 3 | 0] & mark) near[weld[p.index[i]]] = 1;
      for (let i = 0; i < p.index.length; i++) if (near[weld[p.index[i]]]) p.seen[i / 3 | 0] |= mark;
    }
  }
}

function thin(p) {
  const { primitive, at } = p, normal = primitive.getAttribute('NORMAL'), uv = primitive.getAttribute('TEXCOORD_0'), n = at.length / 3, extra = new Float32Array(n * 5), v = [];
  const textured = !!primitive.getMaterial()?.getBaseColorTexture();
  for (let i = 0; i < n; i++) { normal.getElement(i, v); extra.set(v, i * 5); if (uv) { uv.getElement(i, v); extra[i * 5 + 3] = v[0]; extra[i * 5 + 4] = v[1]; } }
  const result = [];
  for (const [skin, error, weight] of [[true, FINE, .05], [false, COARSE, .01]]) {
    const index = [];
    for (let t = 0; t < p.seen.length; t++) if (skin ? p.seen[t] & 1 : p.seen[t] === 2) index.push(p.index[t * 3], p.index[t * 3 + 1], p.index[t * 3 + 2]);
    if (!index.length) continue;
    // Weights are metres per unit: turning a normal by 0.1 costs as much as moving the surface 5 mm.
    const [kept] = MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(index), at, 3, extra, 5, [weight, weight, weight, textured ? .3 : 0, textured ? .3 : 0], null, 0, error, ['ErrorAbsolute', ...(textured ? [] : ['Permissive']), ...(skin ? [] : ['Prune'])]);
    for (const i of kept) result.push(i);
    p[skin ? 'skin' : 'inner'] = [index.length / 3, kept.length / 3];
  }
  return Uint32Array.from(result);
}

for (const id of ids) {
  const [low, high] = await Promise.all([io.read(`${cars}/${id}.glb`), io.read(`${cars}/hi/${id}.glb`)]), buffer = low.getRoot().listBuffers()[0];
  const list = parts(high).map((p) => ({ ...p, ...shape(p) }));
  for (const p of list) p.seen = new Uint8Array(p.index.length / 3);
  const mended = mend(id, list);
  if (mended) console.log(`${id}: ${mended} corners mended`);
  if (process.argv.includes('--mend')) {
    if (mended) { await high.transform(prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }), draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeColor: 8, quantizeGeneric: 12 })); fs.writeFileSync(path.join(out, `${id}.glb`), await io.writeBinary(high)); }
    continue;
  }
  sort(list);
  let was = 0, now = 0;
  const top = getBounds(low.getRoot().listScenes()[0]).max[1];   // a longer aerial must not make the car taller: seats and clearances use its height
  const rows = [];
  for (const { primitive, key } of parts(low)) {
    const old = primitive.getIndices().getCount() / 3; was += old;
    const from = list.find((p) => p.key === key && !p.used);
    if (!from) { now += old; continue; }
    from.used = true;
    const index = thin(from), [order, count] = index.length ? MeshoptSimplifier.compactMesh(index) : [null, 0];
    if (!count) { primitive.dispose(); continue; }
    for (const name of primitive.listSemantics()) {
      const source = from.primitive.getAttribute(name), size = source.getElementSize(), data = new Float32Array(count * size), v = [];
      for (let i = 0; i < order.length; i++) if (order[i] !== 0xffffffff) { source.getElement(i, v); if (name === 'POSITION' && from.at[i * 3 + 1] > top) v[1] -= from.at[i * 3 + 1] - top; data.set(v, order[i] * size); }
      primitive.setAttribute(name, low.createAccessor().setType(source.getType()).setArray(data).setBuffer(buffer));
    }
    primitive.setIndices(low.createAccessor().setType('SCALAR').setArray(index).setBuffer(buffer));
    now += index.length / 3;
    rows.push([index.length / 3, `${key} ${old} -> ${index.length / 3} (skin ${from.skin || '-'}, inner ${from.inner || '-'}, of ${from.seen.length})`]);
  }
  await low.transform(prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }), draco({ method: 'edgebreaker', quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeColor: 8, quantizeGeneric: 12 }));
  const bytes = await io.writeBinary(low);
  fs.writeFileSync(path.join(out, `${id}.glb`), bytes);
  console.log(`${id}: body ${was} -> ${now} triangles, ${(bytes.length / 1024) | 0} KB`);
  if (process.argv.includes('--verbose')) for (const [, row] of rows.sort((a, b) => b[0] - a[0]).slice(0, 14)) console.log('   ', row);
}
