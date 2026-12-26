import * as THREE from 'three';
import { streetGloss } from './finish.js';
import { LAMP_PLAN } from './lamp-plan.js';

// Vehicle lamps. Every light a vehicle gives comes from its own lens: a patch cut out of the model's lamp
// surface (or laid over the lens the texture paints), never a card in front of the body. lamp-plan.js says
// where the lenses of each model are; a model without a plan lights the lenses it names by material.
//
// One "aux" geometry per vehicle carries those patches:
//   lkind 0 indicator, 1 fog, 2 reverse, 3 low beam, 4 tail + brake;  + 8 for a round lens
//   lside +1 / -1 the vehicle's left (+x) / right;  * 2 at the rear;  luv = place on the lens, -1..1
// The material lights a lens from per-instance state (traffic, see packLamps) or uniforms (one drivable
// vehicle). A lens that is off is collapsed in the vertex shader, so dark lenses cost no fill and the
// model's own lens shows.

const IND = /indicator|(^|[^a-z])amber|bulbind|blinker|turn_?sig|orange_glass/i, NOT_IND = /rocker|reflect|mirror/i;
const REV = /revlight|revsf|reverse|backup_?l/i, FOG = /foglight_[lr]|foglight_lens/i;
export function lampKind(name = '') {
  if (IND.test(name) && !NOT_IND.test(name)) return 0;
  if (FOG.test(name)) return 1;
  if (REV.test(name)) return 2;
  return -1;
}
// meshes that move on their own (doors, wheels) cannot carry a lens fixed in vehicle space
export const movingPart = (o, root) => { for (let n = o; n && n !== root; n = n.parent) if (/door|^wheel\d/i.test(n.name)) return true; return false; };

const KIND = { i: 0, f: 1, r: 2, h: 3, t: 4 }, END = 0.3;   // END: lamps sit at least this far from the middle
const planOf = (id) => {
  const text = LAMP_PLAN[id];
  if (typeof text !== 'string') return text || null;
  return LAMP_PLAN[id] = text.split(';').map((line) => {
    const [kind, end, shape, ...rest] = line.trim().split(/\s+/), from = rest.at(-1)?.startsWith('@') ? rest.pop().slice(1) : null, n = rest.map(Number);
    let box = shape === 'o' ? [n[0] - n[2], n[0] + n[2], n[1] - n[3], n[1] + n[3]] : n;
    if (shape === 'p') { const xs = n.filter((_, i) => i % 2 === 0), ys = n.filter((_, i) => i % 2); box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; }
    return { kind, front: end === 'F', round: shape === 'o', box, edges: shape === 'p' ? n : null, from: from && (/^(head|tail)$/.test(from) ? from : new RegExp(from, 'i')) };
  });
};

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _p = new THREE.Vector3(), _box = new THREE.Box3();
// Vertices in vehicle space, and the triangle list of a mesh.
function soup(o) {
  const a = o.geometry.attributes.position, out = new Float32Array(a.count * 3);
  _m.multiplyMatrices(_inv, o.matrixWorld);
  for (let i = 0; i < a.count; i++) _p.fromBufferAttribute(a, i).applyMatrix4(_m).toArray(out, i * 3);
  return out;
}
const corners = (o) => o.geometry.index?.array || null;
const lampBounds = (o) => { o.geometry.boundingBox || o.geometry.computeBoundingBox(); return _box.copy(o.geometry.boundingBox).applyMatrix4(_m.multiplyMatrices(_inv, o.matrixWorld)); };

// The big truck was modelled without any rear lamps: give it the usual steel box under each end of the deck,
// red outside and amber inside.
function hangTruckLamps(root) {
  const steel = new THREE.MeshStandardMaterial({ name: 'truck_lamp_box', color: 0x16181a, roughness: 0.6 }), amber = new THREE.MeshStandardMaterial({ name: 'truck_amber', color: 0xb35a10, roughness: 0.2 });
  const add = (name, material, w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y, z), material); m.name = name; root.add(m); };
  for (const s of [-1, 1]) {
    add('body_lamp_box', steel, 0.36, 0.13, 0.07, s * 1.05, 1.13, -4.13);
    add('body_lamp_hanger', steel, 0.05, 0.14, 0.03, s * 1.05, 1.24, -4.12);
    add('tail_truck_lamp', steel, 0.18, 0.1, 0.012, s * 1.125, 1.13, -4.168);
    add('body_truck_amber', amber, 0.12, 0.1, 0.012, s * 0.955, 1.13, -4.168);
  }
}

// Some exports file things under "head" / "tail" that are not that lamp: the white reverse lenses of the
// traffic pack, bumper reflectors, a red grab rail. They go back to being body, so they never glow.
const COLD = new THREE.MeshStandardMaterial({ name: 'Unlit lens', color: 0xa9adaf, roughness: 0.2 });
export function fitLamps(root, id, partName, lift = 0.027) {
  if (root.userData.lampsFitted) return;
  root.userData.lampsFitted = true;
  if (id === 'Truck') hangTruckLamps(root);
  root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  const drop = (planOf(id) || []).filter((r) => r.kind === '-'), far = /^(Hatchback_0[13]|SUV_0[12]|Rickshaw_|Bus_|Truck_0)/.test(id), list = [];
  root.traverse((o) => { if (o.isMesh && /^(head|tail)$/.test(partName(o, root))) list.push(o); });
  for (const o of list) {
    const front = partName(o, root) === 'head', p = soup(o), idx = corners(o), n = idx ? idx.length : p.length / 3, keep = [], body = [];
    for (let i = 0; i < n; i += 3) {
      const a = idx ? idx[i] : i, b = idx ? idx[i + 1] : i + 1, c = idx ? idx[i + 2] : i + 2;
      const x = Math.abs(p[a * 3] + p[b * 3] + p[c * 3]) / 3, y = (p[a * 3 + 1] + p[b * 3 + 1] + p[c * 3 + 1]) / 3 + lift, z = (p[a * 3 + 2] + p[b * 3 + 2] + p[c * 3 + 2]) / 3;
      const wrong = (front ? z < -END : z > END) || drop.some((r) => r.front === front && x >= r.box[0] && x <= r.box[1] && y >= r.box[2] && y <= r.box[3]);
      (wrong ? body : keep).push(a, b, c);
    }
    if (!body.length) continue;
    const part = (index) => { const g = new THREE.BufferGeometry(); for (const [k, v] of Object.entries(o.geometry.attributes)) g.setAttribute(k, v); g.setIndex(index); return g; };
    const cold = new THREE.Mesh(part(body), far ? COLD : o.material);
    cold.name = 'body_unlit_lens'; cold.applyMatrix4(_m.multiplyMatrices(_inv, o.matrixWorld)); root.add(cold);
    if (keep.length) o.geometry = part(keep); else o.removeFromParent();
  }
}

// Sutherland-Hodgman against the plane nx x + ny y + nz z >= d; poly = flat [x, y, z, ...]
function clip(poly, nx, ny, nz, d) {
  const out = [], n = poly.length / 3;
  for (let i = 0; i < n; i++) {
    const a = i * 3, b = (i + 1) % n * 3, da = poly[a] * nx + poly[a + 1] * ny + poly[a + 2] * nz - d, db = poly[b] * nx + poly[b + 1] * ny + poly[b + 2] * nz - d;
    if (da >= 0) out.push(poly[a], poly[a + 1], poly[a + 2]);
    if (da >= 0 !== db >= 0) { const t = da / (da - db); for (let k = 0; k < 3; k++) out.push(poly[a + k] + (poly[b + k] - poly[a + k]) * t); }
  }
  return out;
}

// The lamp patches of a model, in vehicle space. Built once per loaded model and shared by its copies.
const built = new WeakMap();
export function lampPatches(root, id, partName, lift = 0.027, again = false) {
  if (built.has(root) && !again) return built.get(root);
  root.updateMatrixWorld(true); _inv.copy(root.matrixWorld).invert();
  const pos = [], kind = [], side = [], uv = [], heads = [];
  const point = (x, y, z, k, s, u, v) => { pos.push(x, y, z); kind.push(k); side.push(s); uv.push(u, v); };
  const meshes = [];
  root.traverse((o) => { if (o.isMesh) meshes.push([o, partName(o, root)]); });
  const plan = planOf(id)?.filter((r) => r.kind !== '-')
    || ['i', 'f', 'r'].flatMap((kind) => [true, false].map((front) => ({ kind, front, box: [0, 9, 0, 9], from: 'signal' })));
  const cut = [], laid = [];
  for (const r of plan) for (const sx of r.box[0] === 0 && !r.from ? [0] : [-1, 1]) {
    const [x0, x1] = r.round && r.box[0] < 0 ? [r.box[0], r.box[1]] : sx ? [Math.max(0, r.box[0]), r.box[1]] : [-r.box[1], r.box[1]];
    if (r.round && r.box[0] < 0 && sx > 0) continue;
    const lens = { ...r, sx: r.round && r.box[0] < 0 ? 0 : sx, k: KIND[r.kind], x0: sx < 0 && r.box[0] >= 0 ? -x1 : x0, x1: sx < 0 && r.box[0] >= 0 ? -x0 : x1, y0: r.box[2] - lift, y1: r.box[3] - lift, s: r.front ? 1 : -1 };
    (r.from ? cut : laid).push(lens);
  }
  // 1. lenses the model has as geometry: its own triangles, cut to the lens outline
  for (const [o, part] of meshes) {
    const mine = cut.filter((r) => typeof r.from === 'string' ? r.from === 'signal' ? !movingPart(o, root) && lampKind(o.material.name) === r.k : r.from === part : r.from.test(o.material.name || '') && !movingPart(o, root));
    if (!mine.length) continue;
    const p = soup(o), idx = corners(o), n = idx ? idx.length : p.length / 3;
    for (const r of mine) {
      const polys = []; let bx0 = 9, bx1 = -9, by0 = 9, by1 = -9;
      for (let i = 0; i < n; i += 3) {
        let poly = [];
        for (let c = 0; c < 3; c++) { const v = (idx ? idx[i + c] : i + c) * 3; poly.push(p[v], p[v + 1], p[v + 2]); }
        poly = clip(poly, 0, 0, r.s, END);
        for (const [nx, ny, d] of [[1, 0, r.x0], [-1, 0, -r.x1], [0, 1, r.y0], [0, -1, -r.y1]]) if (poly.length) poly = clip(poly, nx, ny, 0, d);
        if (poly.length < 9) continue;
        polys.push(poly);
        for (let q = 0; q < poly.length; q += 3) { bx0 = Math.min(bx0, poly[q]); bx1 = Math.max(bx1, poly[q]); by0 = Math.min(by0, poly[q + 1]); by1 = Math.max(by1, poly[q + 1]); }
      }
      const at = (poly, q) => point(poly[q], poly[q + 1], poly[q + 2] + r.s * 0.0015, r.k, (r.sx || 1) * (r.front ? 1 : 2), ((poly[q] - bx0) / Math.max(1e-4, bx1 - bx0) - 0.5) * 1.5, ((poly[q + 1] - by0) / Math.max(1e-4, by1 - by0) - 0.5) * 1.5);
      for (const poly of polys) for (let q = 3; q + 3 < poly.length; q += 3) { at(poly, 0); at(poly, q); at(poly, q + 3); }
    }
  }
  // 2. lenses that are painted, or sit behind a cover: a fine patch laid on the outermost surface there
  if (laid.length) {
    for (const r of laid) {
      const w = r.x1 - r.x0, h = r.y1 - r.y0;
      const step = r.round && w < 0.09 ? 0.006 : 0.015;   // small round lenses fall away fast at the rim
      r.nx = Math.min(12, Math.max(4, Math.ceil(w / step))); r.ny = Math.min(12, Math.max(4, Math.ceil(h / step)));
      r.z = new Float32Array((r.nx + 1) * (r.ny + 1)).fill(-1e3);
    }
    for (const [o, part] of meshes) {
      if (/^(wheel\d+|rider)$/.test(part) || /^plate_/.test(o.name)) continue;
      const bb = lampBounds(o), mine = laid.filter((r) => bb.min.x < r.x1 && bb.max.x > r.x0 && bb.min.y < r.y1 && bb.max.y > r.y0 && (r.s > 0 ? bb.max.z > END : bb.min.z < -END));
      if (!mine.length) continue;
      const p = soup(o), idx = corners(o), n = idx ? idx.length : p.length / 3;
      for (let i = 0; i < n; i += 3) {
        const a = (idx ? idx[i] : i) * 3, b = (idx ? idx[i + 1] : i + 1) * 3, c = (idx ? idx[i + 2] : i + 2) * 3;
        const ax = p[a], ay = p[a + 1], bx = p[b], by = p[b + 1], cx = p[c], cy = p[c + 1];
        const lx = Math.min(ax, bx, cx), hx = Math.max(ax, bx, cx), ly = Math.min(ay, by, cy), hy = Math.max(ay, by, cy);
        for (const r of mine) {
          if (hx < r.x0 || lx > r.x1 || hy < r.y0 || ly > r.y1) continue;
          const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
          if (Math.abs(area) < 1e-10) continue;
          const dx = (r.x1 - r.x0) / r.nx, dy = (r.y1 - r.y0) / r.ny;
          const i0 = Math.max(0, Math.ceil((lx - r.x0) / dx - 1e-4)), i1 = Math.min(r.nx, Math.floor((hx - r.x0) / dx + 1e-4)), j0 = Math.max(0, Math.ceil((ly - r.y0) / dy - 1e-4)), j1 = Math.min(r.ny, Math.floor((hy - r.y0) / dy + 1e-4));
          for (let j = j0; j <= j1; j++) for (let q = i0; q <= i1; q++) {
            const x = r.x0 + q * dx, y = r.y0 + j * dy;
            const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
            if (u < -1e-4 || v < -1e-4 || u + v > 1.0002) continue;
            const z = (p[a + 2] + u * (p[b + 2] - p[a + 2]) + v * (p[c + 2] - p[a + 2])) * r.s, at = j * (r.nx + 1) + q;
            if (z > r.z[at]) r.z[at] = z;
          }
        }
      }
    }
    for (const r of laid) {
      const { nx, ny, z } = r, dx = (r.x1 - r.x0) / nx, dy = (r.y1 - r.y0) / ny, mid = [...z].sort((a, b) => a - b)[z.length >> 1];
      if (mid < END) continue;   // nothing there: no lens, no light
      const ok = (v) => Math.abs(v - mid) < 0.24, k = r.k + (r.round ? 8 : 0), sd = (r.sx || 1) * (r.front ? 1 : 2);
      const slope = (a, b, d) => ok(a) && ok(b) ? Math.max(-2, Math.min(2, (b - a) / d)) : 0;
      const at = (q, j) => {
        const c = j * (nx + 1) + q, q0 = Math.max(0, q - 1), q1 = Math.min(nx, q + 1), j0 = Math.max(0, j - 1), j1 = Math.min(ny, j + 1);
        const zx = slope(z[j * (nx + 1) + q0], z[j * (nx + 1) + q1], (q1 - q0) * dx), zy = slope(z[j0 * (nx + 1) + q], z[j1 * (nx + 1) + q], (j1 - j0) * dy), l = 0.0025 / Math.hypot(1, zx, zy);
        return [r.x0 + q * dx - zx * l, r.y0 + j * dy - zy * l, (z[c] + l + 0.001) * r.s];
      };
      const w = r.x1 - r.x0, h = r.y1 - r.y0, put = (x, y, zz) => point(x, y, zz, k, sd, (x - r.x0) / w * 2 - 1, (y - r.y0) / h * 2 - 1);
      const tri = (a, b, c) => {
        const e = [a, b, c].map(([q, j]) => z[j * (nx + 1) + q]);
        if (!e.every(ok) || Math.max(...e) - Math.min(...e) > 0.02 + 2.5 * Math.max(dx, dy)) return;   // an edge of the body, not the lens
        let poly = [...at(...a), ...at(...b), ...at(...c)];
        if (r.edges) {
          const p = r.edges, m = p.length / 2, sx = r.sx || 1; let area = 0;
          for (let i = 0; i < m; i++) { const n = (i + 1) % m; area += p[i * 2] * p[n * 2 + 1] - p[n * 2] * p[i * 2 + 1]; }
          for (let i = 0; i < m && poly.length; i++) {
            const n = (i + 1) % m, ny = (p[n * 2] - p[i * 2]) * Math.sign(area), nx = -(p[n * 2 + 1] - p[i * 2 + 1]) * Math.sign(area);
            poly = clip(poly, nx * sx, ny, 0, nx * p[i * 2] + ny * (p[i * 2 + 1] - lift));
          }
        }
        for (let q = 3; q + 5 < poly.length; q += 3) { put(poly[0], poly[1], poly[2]); put(poly[q], poly[q + 1], poly[q + 2]); put(poly[q + 3], poly[q + 4], poly[q + 5]); }
      };
      for (let j = 0; j < ny; j++) for (let q = 0; q < nx; q++) { tri([q, j], [q + 1, j], [q, j + 1]); tri([q + 1, j], [q + 1, j + 1], [q, j + 1]); }
      if (r.kind === 'h') heads.push([(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, mid * r.s, (r.x1 - r.x0) * (r.y1 - r.y0)]);
    }
  }
  let g = null;
  if (pos.length) {
    g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('lkind', new THREE.Float32BufferAttribute(kind, 1));
    g.setAttribute('lside', new THREE.Float32BufferAttribute(side, 1));
    g.setAttribute('luv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeBoundingSphere();
    // where the low beams shine from: the biggest lens of each side, in vehicle space
    const best = {};
    for (const h of heads) { const s = Math.sign(Math.round(h[0] * 20)); if (!best[s] || h[3] > best[s][3]) best[s] = h; }
    g.userData.heads = Object.values(best).map((h) => h.slice(0, 3));
  }
  built.set(root, g);
  return g;
}

// How hard the lamps burn. Kept low enough that red stays red and amber stays amber after tone mapping.
export const INDICATOR = 1;
export function lampLevels(night, braking, out = {}) {
  out.head = night * 2.6;                              // reflector bowl behind the bright bulb patch
  out.tail = night * 0.5 + (braking ? 0.95 : 0);
  out.low = night;                                     // bulb patch
  return out;
}
// Traffic: the state of every patch of one vehicle in its instance colour.
export function packLamps(color, left, right, fog, low, tail) {
  return color.setRGB((left ? 1 : 0) + (right ? 2 : 0), low, tail + 16 * Math.floor(fog * 8 + 0.5));
}

const AMBER = '1.0, 0.135, 0.002', FOGC = '1.0, 0.86, 0.6', REVC = '1.0, 0.95, 0.88', LOWC = '1.0, 0.86, 0.64', REDC = '1.0, 0.012, 0.006';
// The emission is laid over the lens it comes from (premultiplied: the lens darkens a little under it), so a
// lit lens keeps its colour over white plastic, dark tint and red plastic alike.
export function auxLampMat(instanced) {
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, fog: true });
  m.userData.state = { value: new THREE.Vector4() };          // left, right, fog, reverse
  m.userData.main = { value: new THREE.Vector4(0, 0, 1, 1) }; // low beam, tail + brake, front lamps whole, rear lamps whole
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLampState = m.userData.state; sh.uniforms.uLampMain = m.userData.main;
    sh.vertexShader = 'attribute float lkind;\nattribute float lside;\nattribute vec2 luv;\nuniform vec4 uLampState, uLampMain;\nvarying vec4 vLamp;\nvarying vec3 vLens;\nvarying float vCover;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      ${instanced ? `vec4 lampState = vec4(0.), lampMain = vec4(0., 0., 1., 1.);
      #ifdef USE_INSTANCING_COLOR
      lampState = vec4(mod(instanceColor.r, 2.), floor(instanceColor.r * .5), floor(instanceColor.b / 16.) * .125, 0.);
      lampMain.xy = vec2(instanceColor.g, mod(instanceColor.b, 16.));
      #endif` : 'vec4 lampState = uLampState, lampMain = uLampMain;'}
      float lampK = mod(lkind, 8.);
      float lampOn = lampK < .5 ? (lside > 0. ? lampState.x : lampState.y) : lampK < 1.5 ? lampState.z : lampK < 2.5 ? lampState.w : lampK < 3.5 ? lampMain.x : lampMain.y;
      lampOn *= abs(lside) > 1.5 ? lampMain.w : lampMain.z;
      // rgb = colour at the rim of the lens, a = how much brighter its middle is
      vLamp = lampK < .5 ? vec4(vec3(${AMBER}) * 1.05, .8) : lampK < 1.5 ? vec4(vec3(${FOGC}) * 1.2, 2.) : lampK < 2.5 ? vec4(vec3(${REVC}) * 1.5, 1.2) : lampK < 3.5 ? vec4(vec3(${LOWC}) * 1.6, 5.) : vec4(vec3(${REDC}), .7);
      vLamp.rgb *= lampOn;
      vLens = vec3(luv, step(8., lkind));
      vCover = lampK < .5 ? .97 : .8;
      if (lampOn < .01) gl_Position = vec4(0., 0., -2., 1.);`);
    sh.fragmentShader = 'varying vec4 vLamp;\nvarying vec3 vLens;\nvarying float vCover;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `float lensR = length(vLens.xy), lensD = mix(max(abs(vLens.x), abs(vLens.y)), lensR, vLens.z), lensE = max(fwidth(lensD), .02);
      float lensIn = 1. - smoothstep(1. - max(.16, lensE * 2.), 1., lensD);
      diffuseColor.rgb = vLamp.rgb * (1. + vLamp.a * exp(-lensR * lensR * 3.2));`)
      .replace('#include <opaque_fragment>', 'gl_FragColor = vec4(outgoingLight, lensIn * vCover);')
      .replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor.rgb *= lensIn;');
  };
  m.customProgramCacheKey = () => 'aux-lamp3-' + instanced;
  return m;
}

// Lamp lens by day: clear polycarbonate over a chrome reflector (head) / deep red lens (tail). The light it
// gives is emissive: per instance from instanceColor in traffic (a negative level = burnt out, sooty), from
// emissiveIntensity on a drivable car.
export function lampLensMat(tail, instanced) {
  const m = new THREE.MeshStandardMaterial(tail
    ? { color: 0x801014, roughness: 0.21, metalness: 0.22, emissive: 0xf20a03, emissiveIntensity: 0 }
    : { color: 0x9ea5a8, roughness: 0.1, metalness: 0.72, emissive: 0xffe7c8, emissiveIntensity: 0 });
  if (instanced) {
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <color_fragment>', '#ifdef USE_COLOR\nif (vColor.r < 0.) diffuseColor.rgb = vec3(.012);\n#endif')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_COLOR\ntotalEmissiveRadiance = emissive * max(vColor.rgb, 0.);\n#else\ntotalEmissiveRadiance = vec3(0.);\n#endif');
    };
    m.emissiveIntensity = 1;
    m.customProgramCacheKey = () => 'lamp-lens2-' + tail;
  }
  return streetGloss(m);
}

// A lit tail lens is moulded in small prisms, each brightest in its middle. Seen from further off they blend into
// an even glow of the same strength.
export function prismLens(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPrism;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPrism = vec2(position.x + position.z * .7, position.y) * 74.;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vPrism;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec2 cell = 1. - abs(fract(vPrism) - .5) * 2.;
        float near = 1. - smoothstep(.12, .5, max(fwidth(vPrism.x), fwidth(vPrism.y)));
        totalEmissiveRadiance *= mix(1., .42 + 1.3 * sqrt(cell.x * cell.y), near);`);
  };
  m.customProgramCacheKey = () => 'prism-lens';
  return streetGloss(m);
}

// Low beam on the road: the light of both lamps, dark right under the bumper, brightest a few metres ahead,
// thinning out with distance and toward the sides with no edge anywhere. The kerb (left) side reaches
// further, as on a left-hand-traffic car. v = 0 at the bumper, v = 1 at the far end.
let _beamTex;
export function lowBeamTexture() {
  if (_beamTex) return _beamTex;
  const c = document.createElement('canvas'); c.width = 128; c.height = 256;
  const g = c.getContext('2d'), img = g.createImageData(128, 256), ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  for (let y = 0; y < 256; y++) for (let x = 0; x < 128; x++) {
    const v = y / 255, u = (x + 0.5) / 64 - 1;   // u -1..1 across; canvas row 0 is the bumper
    let a = 0;
    for (const lx of [-0.2, 0.2]) { const d = (u - lx) / (0.27 + v * 0.3); a += Math.exp(-d * d * 1.6) * 0.5; }
    const reach = u > 0 ? 1 : 1 - 0.28 * ease(-u * 3);
    a *= ease((v - 0.012) / 0.17) * Math.pow(Math.max(0, 1 - v / reach), 2) * 1.5 * ease((1 - Math.abs(u)) / 0.45);
    // a trace of noise in the alpha hides the 8-bit steps of so faint a gradient
    const i = (y * 128 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = Math.max(0, Math.min(255, Math.floor(Math.min(1, a) * 255 + (a > 0.004 ? (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453 % 1 + 1) % 1 : 0))));
  }
  g.putImageData(img, 0, 0);
  _beamTex = new THREE.CanvasTexture(c); _beamTex.colorSpace = THREE.NoColorSpace; _beamTex.flipY = false;   // row 0 is v 0, the bumper (flipped, the pool shone brightest 20 m ahead of the car)
  return _beamTex;
}
// Red light a tail lamp leaves on the road: rises from nothing under the bumper and dies away behind it, so it has
// no edge anywhere. Row 0 (v 0) is the end under the vehicle.
let _tailTex = null;
export function tailPoolTexture() {
  if (_tailTex) return _tailTex;
  const c = document.createElement('canvas'); c.width = 32; c.height = 64;
  const g = c.getContext('2d'), img = g.createImageData(32, 64), ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) {
    const v = (y + 0.5) / 64, u = (x + 0.5) / 16 - 1, i = (y * 32 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
    img.data[i + 3] = y && y < 63 ? Math.round(255 * ease(v / 0.24) * Math.pow(1 - ease((v - 0.12) / 0.88), 1.3) * Math.pow(Math.max(0, 1 - u * u), 1.6)) : 0;
  }
  g.putImageData(img, 0, 0);
  _tailTex = new THREE.CanvasTexture(c); _tailTex.colorSpace = THREE.NoColorSpace; _tailTex.flipY = false;
  return _tailTex;
}
export const BEAM = 0.13;
// Width and length of the pool (metres) for a vehicle class.
export const beamSize = (type) => type === 'bike' ? [3.6, 13] : type === 'auto' ? [4.2, 13] : type === 'bus' || type === 'truck' ? [7.4, 22] : [6.4, 20];
// Additive warm light on the road. (A multiply pool keeps the asphalt grain but on moonlit asphalt, which is
// close to black, it barely shows.)
export const beamMaterial = (extra = {}) => new THREE.MeshBasicMaterial({ map: lowBeamTexture(), color: new THREE.Color(0xffdcae).multiplyScalar(BEAM),
  transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, opacity: 0,
  polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, ...extra });
// unit beam quad on the road: v = 0 at the bumper (z = 0) to v = 1 at z = 1, u > 0 toward +x (the car's left)
export const beamGeometry = () => new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
