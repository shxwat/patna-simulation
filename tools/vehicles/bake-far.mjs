// Bakes the far version of every traffic car from the model that is seen close by: the same outline and the
// same painted panels in about 1500 triangles, so a car keeps its shape and its colour as it drives up.
// Output: assets/models/cars/far.glb, one node per vehicle with a painted and a plain mesh (vertex colours).
// Usage: node tools/vehicles/bake-far.mjs [Swift Brezza ...]   (then look at the car sheet it writes)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { launch, openPage, ROOT } from '../headless.mjs';
const require = createRequire(import.meta.url);
const { Document, NodeIO } = require('@gltf-transform/core');
const { EXTMeshoptCompression, KHRMeshQuantization } = require('@gltf-transform/extensions');
const { reorder, quantize } = require('@gltf-transform/functions');
const { MeshoptSimplifier, MeshoptEncoder } = require('meshoptimizer');
const PAINT_TRIS = 720, REST_TRIS = 560, WHEEL_TRIS = 360;

const { browser, context } = await launch({ width: 320, height: 240 });
const cars = [];
try {
  const { page } = await openPage(context, 'index.html?capture&debug&intro=0&mode=custom&q=balanced&live=0&map=compact&start=drive&traffic=0');
  await page.waitForFunction(() => window.__step && window.__game, null, { timeout: 90000 });
  await page.evaluate(async (only) => {
    const THREE = await import('three'), { A, VARIANTS } = await import('/src/core/assets.js');
    const names = only.length ? only : [...new Set(['hatch', 'sedan', 'suv', 'auto', 'bus', 'truck'].flatMap((k) => VARIANTS[k]))];
    const r = __game.renderer, S = 256, rt = new THREE.WebGLRenderTarget(S, S), cam = new THREE.Camera(), texels = new Map();
    // a compressed texture can only be read back through the GPU
    const read = (map) => {
      if (texels.has(map)) return texels.get(map);
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { m: { value: map } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D m;void main(){gl_FragColor=vec4(sqrt(texture2D(m,u).rgb),1.);}' })), s = new THREE.Scene();
      quad.frustumCulled = false; s.add(quad); r.setRenderTarget(rt); r.render(s, cam);
      const px = new Uint8Array(S * S * 4); r.readRenderTargetPixels(rt, 0, 0, S, S, px); r.setRenderTarget(null); texels.set(map, px); return px;
    };
    // Seats, dashboard and everything else that cannot be seen from the outside would eat the budget: every
    // triangle is drawn in its own colour from twenty sides, and only those that show up are kept.
    const V = 700, eye = new THREE.WebGLRenderTarget(V, V, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }), ids = new Uint8Array(V * V * 4);
    const flat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'attribute vec3 tag;varying vec3 t;void main(){t=tag;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 t;void main(){gl_FragColor=vec4(t,1.);}' });
    const outside = (parts) => {
      const total = parts.reduce((a, q) => a + q.p.length / 9, 0), pos = new Float32Array(total * 9), tag = new Uint8Array(total * 9); let k = 0;
      for (const q of parts) { q.from = k; pos.set(q.p, k * 9); k += q.p.length / 9; }
      for (let i = 0; i < total; i++) for (let j = 0; j < 3; j++) { const n = i + 1; tag[i * 9 + j * 3] = n & 255; tag[i * 9 + j * 3 + 1] = n >> 8 & 255; tag[i * 9 + j * 3 + 2] = n >> 16; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('tag', new THREE.BufferAttribute(tag, 3, true)); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, flat), s = new THREE.Scene(), b = g.boundingSphere, R = b.radius * 1.02, look = new THREE.OrthographicCamera(-R, R, R, -R, .1, R * 4), seen = new Uint8Array(total + 1);
      mesh.frustumCulled = false; s.add(mesh); const old = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(); r.setClearColor(0, 1);
      for (const lift of [.12, .55]) for (let a = 0; a < 10; a++) {
        const w = a / 10 * Math.PI * 2 + lift; look.position.set(b.center.x + Math.sin(w) * R * 2, b.center.y + lift * R * 2, b.center.z + Math.cos(w) * R * 2); look.lookAt(b.center);
        r.setRenderTarget(eye); r.clear(); r.render(s, look); r.readRenderTargetPixels(eye, 0, 0, V, V, ids); r.setRenderTarget(null);
        for (let i = 0; i < ids.length; i += 4) seen[ids[i] | ids[i + 1] << 8 | ids[i + 2] << 16] = 1;
      }
      r.setClearColor(old, alpha); g.dispose();
      for (const q of parts) {
        const keep = (list) => { const out = []; for (let i = 0; i < q.p.length / 9; i++) if (seen[q.from + i + 1]) for (let j = 0; j < 9; j++) out.push(list[i * 9 + j]); return out; };
        const c = q.c && keep(q.c), n = keep(q.n); q.p = keep(q.p); q.n = n; if (c) q.c = c;
      }
    };
    window.__names = names.filter((n) => A.veh[n]);
    window.__car = (name) => {
      const paint = { p: [], n: [] }, rest = { p: [], n: [], c: [] }, wheel = { p: [], n: [], c: [] }, vd = A.veh[name];
      const whole = [...vd.parts.map((q) => ({ geo: q.geo, mat: q.mat, wheel: q.wheel }))];
      for (const { geo, mat, wheel: turning } of whole) {
        if (/plate|cabin/i.test(mat.name) || mat.userData.registration) continue;
        const g = geo.index ? geo.toNonIndexed() : geo, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color, T = g.attributes.tyre, W = g.attributes.wc;
        const painted = mat.userData.paint && !mat.map, px = mat.map && U ? read(mat.map) : null, glass = mat.transparent;
        for (let i = 0; i < P.count; i++) {
          const to = painted ? paint : turning ? wheel : rest; to.p.push(P.getX(i), P.getY(i), P.getZ(i)); to.n.push(N.getX(i), N.getY(i), N.getZ(i)); if (painted) continue;
          let c = [mat.color?.r ?? .5, mat.color?.g ?? .5, mat.color?.b ?? .5];
          if (glass) c = [.018, .022, .026];
          else {
            if (mat.vertexColors && C) c = [c[0] * C.getX(i), c[1] * C.getY(i), c[2] * C.getZ(i)];
            if (px) { const u = ((U.getX(i) % 1) + 1) % 1, v = ((U.getY(i) % 1) + 1) % 1, k = (Math.min(S - 1, v * S | 0) * S + Math.min(S - 1, u * S | 0)) * 4; for (let q = 0; q < 3; q++) c[q] *= (px[k + q] / 255) ** 2; }
            // the traffic shader blackens the tyre beyond the rim; here it is written into the vertex
            if (T && W && T.getX(i) > 0 && Math.hypot(P.getY(i) - W.getY(i), P.getZ(i) - W.getZ(i)) > T.getX(i) * .69) c = [.017, .017, .018];
          }
          to.c.push(...c);
        }
      }
      outside([paint, rest, wheel]);
      // binary strings: a car is up to a million numbers before it is thinned
      const pack = (list) => { const b = new Uint8Array(Float32Array.from(list).buffer); let out = ''; for (let i = 0; i < b.length; i += 32768) out += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(out); };
      return { name, paint: { p: pack(paint.p), n: pack(paint.n) }, rest: { p: pack(rest.p), n: pack(rest.n), c: pack(rest.c) }, wheel: { p: pack(wheel.p), n: pack(wheel.n), c: pack(wheel.c) } };
    };
  }, process.argv.slice(2));
  await MeshoptSimplifier.ready;
  const unpack = (text) => { const b = Buffer.from(text, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  for (const name of await page.evaluate(() => window.__names)) {
    const car = await page.evaluate((n) => window.__car(n), name), thinned = { name };
    for (const [kind, budget] of [['paint', PAINT_TRIS], ['rest', REST_TRIS], ['wheel', WHEEL_TRIS]]) {
      const part = Object.fromEntries(Object.entries(car[kind]).map(([k, v]) => [k, unpack(v)]));
      if (part.p.length) thinned[kind] = thin(part, budget);
    }
    if (thinned.wheel) {   // one plain mesh: body trim and wheels together
      const a = thinned.rest ||= { pos: [], nor: [], col: [], idx: [], before: 0 }, w = thinned.wheel, k = a.pos.length / 3;
      for (const list of ['pos', 'nor', 'col']) a[list].push(...w[list]);
      a.idx.push(...w.idx.map((v) => v + k)); a.before += w.before;
    }
    cars.push(thinned);
  }
} finally { await browser.close(); }

await MeshoptEncoder.ready;
// Weld by place (and colour), simplify to the budget, then smooth the normals over the new faces.
function thin(part, budget) {
  const n = part.p.length / 3, seen = new Map(), idx = new Uint32Array(n), pos = [], nor = [], col = [];
  for (let i = 0; i < n; i++) {
    const c = part.c ? [...part.c.subarray(i * 3, i * 3 + 3)] : [], k = [part.p[i * 3], part.p[i * 3 + 1], part.p[i * 3 + 2]].map((v) => Math.round(v * 250)).join() + '|' + c.map((v) => Math.round(v * 12)).join();
    let j = seen.get(k);
    if (j === undefined) { seen.set(k, j = pos.length / 3); pos.push(...part.p.subarray(i * 3, i * 3 + 3)); nor.push(0, 0, 0); col.push(...c); }
    idx[i] = j; for (let q = 0; q < 3; q++) nor[j * 3 + q] += part.n[i * 3 + q];
  }
  const P = Float32Array.from(pos); let I = idx.filter((_, i) => { const a = i - (i % 3); return idx[a] !== idx[a + 1] && idx[a + 1] !== idx[a + 2] && idx[a] !== idx[a + 2]; });
  const before = I.length / 3, target = Math.min(I.length, budget * 3), C = part.c ? Float32Array.from(col) : new Float32Array(P.length);
  // the error allowed grows until the budget is met; the last resort may join separate pieces
  for (const error of [.01, .02, .035, .06]) if (I.length > target * 1.15) [I] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, C, 3, [.35, .35, .35], null, target, error, error > .02 ? ['Permissive'] : []);
  if (I.length > target * 1.8) [I] = MeshoptSimplifier.simplifySloppy(I, P, 3, null, Math.round(target * 1.2 / 3) * 3, .04);
  // hard edges stay hard: a corner shares its normal only with faces within 40 degrees of its own
  const face = [], around = new Map(), out = { pos: [], nor: [], col: [], idx: [] }, made = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(...n) || 1e-9; n = n.map((x) => x / l);
    face.push({ n, area: l }); for (const k of [I[i], I[i + 1], I[i + 2]]) { if (!around.has(k)) around.set(k, []); around.get(k).push(face.length - 1); }
  }
  for (let i = 0; i < I.length; i++) {
    const v = I[i], own = face[(i / 3) | 0], sum = [0, 0, 0];
    for (const f of around.get(v)) { const o = face[f]; if (o.n[0] * own.n[0] + o.n[1] * own.n[1] + o.n[2] * own.n[2] > .766) for (let q = 0; q < 3; q++) sum[q] += o.n[q] * o.area; }
    const l = Math.hypot(...sum) || 1, n = sum.map((x) => x / l), key = v + '|' + n.map((x) => Math.round(x * 14)).join();
    if (!made.has(key)) { made.set(key, out.pos.length / 3); out.pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); out.nor.push(...n); if (part.c) out.col.push(col[v * 3], col[v * 3 + 1], col[v * 3 + 2], 1); }
    out.idx.push(made.get(key));
  }
  return { ...out, before };
}
const doc = new Document(), buffer = doc.createBuffer(), scene = doc.createScene(), table = [];
for (const car of cars) {
  const node = doc.createNode('far_' + car.name); scene.addChild(node);
  for (const kind of ['paint', 'rest']) {
    const t = car[kind];
    if (!t) continue;
    const acc = (type, data) => doc.createAccessor().setType(type).setArray(data).setBuffer(buffer);
    const prim = doc.createPrimitive().setAttribute('POSITION', acc('VEC3', Float32Array.from(t.pos))).setAttribute('NORMAL', acc('VEC3', Float32Array.from(t.nor))).setIndices(acc('SCALAR', Uint16Array.from(t.idx)));
    if (t.col.length) prim.setAttribute('COLOR_0', acc('VEC4', Uint8Array.from(t.col, (v) => Math.round(Math.min(1, Math.max(0, v)) * 255))).setNormalized(true));
    prim.setMaterial(doc.createMaterial(kind));
    node.addChild(doc.createNode(`${car.name}_${kind}`).setMesh(doc.createMesh(kind).addPrimitive(prim)));
    table.push(`${car.name} ${kind} ${t.before} -> ${t.idx.length / 3}`);
  }
}
await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 13, quantizeNormal: 8 }));
doc.createExtension(KHRMeshQuantization).setRequired(true);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const file = path.join(ROOT, 'assets/models/cars/far.glb');
await io.write(file, doc);
console.log(table.join('\n'), '\n', (fs.statSync(file).size / 1024).toFixed(0), 'KB');
