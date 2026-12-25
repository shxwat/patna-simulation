// What stands on the ground at Kurji Chowk (kurji-chowk.js): dividers, signals, zebra, barrows, bamboo, signs, palms.
import * as THREE from 'three';
import { A, tyreMat } from '../core/assets.js';
import { rng } from '../core/geo.js';
import { contactMaterial, vehicleCaster } from '../vehicles/vehicle-shadows.js';
import { ChowkKit } from './kurji-chowk-blocks.js';
import { phaseAt } from './signals.js';

const YELLOW = 0xd6a21c, BLACK = 0x232220, STEEL = 0x858b8e;

// ---- palmyra palm: a bare grey trunk, a round head of stiff fans and a skirt of dead ones
export function palmyra(k, x, z, h, seed) {
  const R = rng(seed), rings = 9;
  for (let i = 0; i < rings; i++) { const y = -.4 + (h + .4) * i / rings, r = .27 + .1 * Math.max(0, 1 - i / 2.2); k.cyl(r, r * .965, y, -.4 + (h + .4) * (i + 1) / rings, x + Math.sin(i * .5 + seed) * .04, z, i % 2 ? 0x6b6359 : 0x75695c, 9); }
  const fan = (yaw, pitch, reach, r, color) => {
    const pts = [], n = 11, spread = 2.5;
    for (let i = 0; i < n; i++) {   // folded like paper, slit at the edge
      const a = (i / n - .5) * spread, b = ((i + 1) / n - .5) * spread, m = (a + b) / 2, f = (t) => (Math.abs(t) / spread) ** 2 * -.9 * r;
      const p0 = [0, 0, 0], p1 = [Math.sin(a) * r * .8, .05 * r + f(a), Math.cos(a) * r * .8], p2 = [Math.sin(m) * r, -.04 * r + f(m), Math.cos(m) * r], p3 = [Math.sin(b) * r * .8, .05 * r + f(b), Math.cos(b) * r * .8];
      pts.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3, ...p0, ...p2, ...p1, ...p0, ...p3, ...p2);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pts.length / 3 * 2), 2)); g.computeVertexNormals();
    k.add(g.translate(0, 0, reach).rotateX(-pitch).rotateY(yaw).translate(x, h, z), color);
    const c = Math.cos(pitch), s = Math.sin(pitch); k.bar([x, h, z], [x + Math.sin(yaw) * reach * c, h + reach * s, z + Math.cos(yaw) * reach * c], .03, color, 3);
  };
  for (let i = 0; i < 30; i++) { const t = i / 30; fan(i * 2.4 + R() * .3, 1.35 - t * 1.75, 1.05 + R() * .35, 1.15 + R() * .25, [0x4c6a31, 0x5b7838, 0x3f5b2b][i % 3]); }
  for (let i = 0; i < 11; i++) fan(i * 2.4 + 1, -.85 - R() * .55, .75, .95, [0x8a7448, 0x7a6640][i % 2]);
}

// ---- one fruit barrow with its umbrella; the front is +z, 2 m by 1.05 m
export function barrow(seed, sheet = null) {
  const k = new ChowkKit(), R = rng(seed), W = 0x7a5633;
  k.box(2, .07, 1.05, 0, .8, 0, W); for (const s of [-1, 1]) k.box(2.04, .13, .04, 0, .85, s * .53, 0x8a6238).box(.04, .13, 1.05, s * 1.01, .85, 0, 0x8a6238);
  for (const x of [-.62, .62]) for (const s of [-1, 1]) { k.add(new THREE.TorusGeometry(.27, .03, 5, 14).rotateY(0).translate(x, .3, s * .45), 0x1d1d1d); for (let q = 0; q < 3; q++) k.add(new THREE.BoxGeometry(.52, .018, .018).rotateZ(q * Math.PI / 3).translate(x, .3, s * .45), 0x9aa0a2); k.box(.05, .5, .05, x, .32, s * .4, W); }
  for (const x of [-.62, .62]) k.bar([x, .3, -.45], [x, .3, .45], .02, 0x55585a);
  const heaps = [[0xe08a1e, .05], [0xc4301f, .047], [0xd8bf3a, .046], [0x7f9f3a, .055], [0xb8792a, .052], [0x4e2348, .034]];
  for (let j = 0, q = Math.floor(R() * 6); j < 4; j++, q++) {
    const [c, r] = heaps[q % 6], x = -.74 + j * .49, tone = new THREE.Color();
    k.cyl(.21, .235, .87, .93, x, .1, 0x9a7a4a, 9).add(new THREE.SphereGeometry(.2, 8, 4, 0, 6.3, 0, 1.57).scale(1, .8, 1).translate(x, .92, .1), tone.set(c).multiplyScalar(.5).getHex());
    for (let i = 0; i < 26; i++) { const t = Math.sqrt((i + .3) / 26), a = i * 2.4; const g = new THREE.IcosahedronGeometry(1, 0); g.attributes.normal.array.set(g.attributes.position.array); k.add(g.scale(r, r, r).translate(x + Math.cos(a) * t * .2, .95 + .17 * (1 - t * t), .1 + Math.sin(a) * t * .2), tone.set(c).multiplyScalar(.8 + R() * .4).getHex()); }
  }
  k.box(.3, .12, .2, .8, .87, -.33, 0x33393d).box(1.1, .2, .26, -.3, .87, -.36, 0x8f7446);
  const cloth = [[0x2f8f4e, 0xe2c53a, 0x2f58a8, 0xc23a32], [0xc8403a, 0xe8e2d2], [0x2b61b0, 0xe6b92e], [0x2f7f8f, 0xe7dcc2]][Math.floor(R() * 4)];
  if (sheet) {   // a plastic sheet on four bamboos
    for (const x of [-1.05, 1.05]) for (const z of [-.75, .8]) k.bar([x, 0, z], [x * 1.02, z < 0 ? 2.35 : 2.05, z], .022, 0x9c7f4e);
    for (const y of [0, .02]) k.add(new THREE.PlaneGeometry(2.6, 1.95, 4, 2).rotateX(-Math.PI / 2 + (y ? Math.PI : 0)).rotateX(.19).translate(0, 2.2 - y, .02), sheet);
    k.box(2.6, .14, .012, 0, 1.92, .97, sheet);
  } else {
    k.bar([0, .8, -.1], [0, 2.6, -.1], .02, 0xa8adb0);
    for (let i = 0; i < 8; i++) { const p = (t, r, y) => [Math.sin(t) * r, y, Math.cos(t) * r - .1], a = i * Math.PI / 4, b = a + Math.PI / 4, q = [[0, 2.56, -.1], p(a, 1.25, 2.1), p(b, 1.25, 2.1), p(a, 1.26, 1.97), p(b, 1.26, 1.97)], f = [0, 1, 2, 1, 3, 4, 1, 4, 2], g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([...f, ...f.slice().reverse()].flatMap((n) => q[n]), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(36), 2)); g.computeVertexNormals(); k.add(g, cloth[i % cloth.length]); }
  }
  return k;
}

// ---- the bamboo seller: heaps as long as the poles, end to end along the kerb, the poles bent by their own weight and
// lying as they were thrown; sheaves of cut pieces stand behind. `heaps` are [along, across, poles, length].
export const HEAPS = [[-11, .1, 88, 8.6], [-2.6, .3, 70, 7.4], [5.4, 0, 96, 8.8], [13.6, .25, 60, 6.6]];
export function bamboo(k, F, O, heaps = HEAPS) {
  const s = new ChowkKit(), R = rng(77), tone = [0xa3935c, 0x94804f, 0x83814f, 0xb09d66, 0x74693f, 0x8d8a5c];
  for (const [a, d, n, l] of heaps) for (let i = 0; i < n; i++) {
    const t = i / n, layer = Math.floor(t * 7), half = 1.05 - layer * .13, z = d + (R() * 2 - 1) * half, x = a + (R() - .5) * 1.3, y = .05 + layer * .08 + R() * .04, turn = (R() - .5) * (.05 + layer * .03), r = .028 + R() * .017, L = l * (.86 + R() * .2), c = tone[Math.floor(R() * 6)];
    // the thin end hangs over the heap and droops, now and then towards the road
    const p = (u, h) => [x + u * L, Math.max(.035, y + h), z + u * L * turn + (u > .3 ? (u - .3) * .5 * Math.sin(i * 7) : 0)];
    s.bar(p(-.5, 0), p(0, .03), r, c, 5).bar(p(0, .03), p(.32, .04 - layer * .02), r * .88, c, 5).bar(p(.32, .04 - layer * .02), p(.5, -.05 - layer * .05), r * .66, c, 4);
  }
  for (const x of [-14, -6.6, 1.3, 9.2, 16]) s.bar([x, .02, -.95], [x + .1, .02, 1], .045, 0x6d5a3a, 5);   // cross pieces that keep the heaps off the wet
  // sheaves of cut pieces lean on a rail of bamboo behind the heaps, close together
  for (const x of [-9.6, -5.4]) s.bar([x, -.3, -2.35], [x, 2, -2.35], .05, 0x6d5a3a, 6);
  s.bar([-10, 1.7, -2.3], [-5, 1.74, -2.3], .045, 0x7d6a45, 6);
  for (let q = 0; q < 8; q++) { const x = -9.2 + q * .5 + R() * .12, z = -1.55 - R() * .15, h = 1.7 + R() * 1.2, lean = -.38 - R() * .06, n = 7 + Math.floor(R() * 6), side = (R() - .5) * .5; for (let i = 0; i < n; i++) { const a = i * 2.4, r = Math.sqrt(i / n) * .15, l = h * (.86 + R() * .2); s.bar([x + Math.cos(a) * r, 0, z + Math.sin(a) * r], [x + Math.cos(a) * r + side * l * .2, l, z + Math.sin(a) * r + lean * l], .026, tone[i % 6], 4); } }
  k.mount(s, F, O);
}

// ---- signs on a pole; local +z is the printed side
export function post(R, name, w, h, y, { yellow = false, legs = 1, color = 0x9aa0a0 } = {}) {
  const s = new ChowkKit();
  for (let i = 0; i < legs; i++) { const x = legs > 1 ? (i - .5) * (w - .3) : 0; s.cyl(.04, .04, -.35, y + h - .05, x, -.05, color, 7); if (yellow) s.cyl(.075, .075, -.1, .95, x, -.05, 0xe0b020, 8); }
  return s.sign(R[name], w, h, 0, y, .02).box(w * .98, h * .96, .02, 0, y + h * .02, 0, 0x8d9294);
}
export function discPost(R, name, y, d = .62) { const s = new ChowkKit(); s.cyl(.032, .032, -.35, y + d, 0, -.04, 0xd4d4cc, 7); s.sign(R[name], d, d, 0, y, .02); s.add(new THREE.CylinderGeometry(d * .48, d * .48, .015, 18).rotateX(Math.PI / 2).translate(0, y + d / 2, 0), 0x8a8f90); return s; }
export function pipeRail(L) { const s = new ChowkKit(); for (let i = 0; i <= Math.round(L / 1.8); i++) s.cyl(.03, .03, -.3, .95, -L / 2 + i * L / Math.round(L / 1.8), 0, STEEL, 6); for (const y of [.5, .92]) s.bar([-L / 2, y, 0], [L / 2, y, 0], .027, STEEL, 6); return s; }

// ---- transformer on two rusty poles with its nest of cables, and a leaning stay pole
export function transformer(R) {
  const s = new ChowkKit(), rust = 0x6d5747;
  for (const x of [-1.15, 1.15]) s.cyl(.11, .09, -.5, 8.8, x, 0, rust, 8);
  for (const y of [3.1, 6.6, 7.6, 8.3]) s.box(2.9, .1, .1, 0, y, .1, rust);
  s.box(2.6, .1, .9, 0, 3.2, 0, rust).box(1.25, 1.15, .78, 0, 3.32, 0, 0x7b8686).box(1.35, .08, .86, 0, 4.47, 0, 0x5f6a6b);
  for (let i = 0; i < 7; i++) for (const e of [-1, 1]) s.box(.05, .85, .16, -.5 + i * .167, 3.45, e * .46, 0x69746f);
  for (let i = -1; i <= 1; i++) { s.cyl(.05, .03, 4.55, 4.85, i * .36, .15, 0x7a3a26, 7); s.bar([i * .36, 4.85, .15], [i * .9, 6.6, .12], .012, 0x1a1a1a, 3); s.bar([i * .9, 6.7, .12], [i * .9, 8.3, .12], .012, 0x1a1a1a, 3); s.cyl(.045, .045, 6.7, 6.85, i * .9, .1, 0xe0ddd2, 7); }
  s.box(.62, .82, .3, -.55, 1.55, .15, 0x6f7a78).box(.5, .62, .24, .62, 1.7, .15, 0x7f6d5a);
  for (let i = 0; i < 9; i++) s.bar([-.8 + i * .2, 2.3, .22], [-.4 + ((i * 7) % 5) * .22, 3.3, .3], .016, 0x161616, 3);
  for (const [x, y] of [[-1.05, 5.3], [1.1, 5.8], [1.1, 4.9]]) s.add(new THREE.TorusGeometry(.26, .035, 4, 12).translate(x, y, .16), 0x151515).add(new THREE.TorusGeometry(.2, .03, 4, 12).translate(x + .05, y - .04, .22), 0x1b1b1b);
  s.cyl(.09, .08, -.4, 8.6, 3.4, .4, 0x8b8880, 8); s.bar([5.6, -.2, .4], [3.5, 7.4, .4], .075, 0x7c7a72, 7);
  for (const x of [1.15, 3.4]) s.bar([x - .6, 7.9, .1], [x + .6, 7.9, .1], .04, rust);
  for (let i = 0; i < 6; i++) s.bar([1.15, 7.2 - i * .28, .12], [3.4, 7 - i * .22, .42], .014, 0x141414, 3);
  return s;
}

// ---- a divider of yellow and black blocks with plain square ends: pts are its middle every half metre
export function divider(k, run, O, lamps) {
  const N = run.length;
  for (let i = 1; i < N; i++) {
    const [ax, az] = run[i - 1], [bx, bz] = run[i], l = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), end = i === 1 || i === N - 1, g = new THREE.BoxGeometry(.52, .74, l + .012), p = g.attributes.position;
    for (let v = 0; v < p.count; v++) if (p.getY(v) > 0) p.setX(v, p.getX(v) * .88);
    g.computeVertexNormals();
    k.add(g.rotateY(yaw).translate((ax + bx) / 2 - O.x, .27, (az + bz) / 2 - O.z), end ? YELLOW : i % 2 ? YELLOW : BLACK);
  }
  if (!lamps) return [];
  const out = [];
  for (let i = 12; i < N - 6; i += 56) {
    const [x, z] = run[i], [u, v] = run[i + 1], yaw = Math.atan2(u - x, v - z), s = new ChowkKit();
    s.box(.7, .8, .7, 0, 0, 0, YELLOW).box(.34, .05, .34, 0, .8, 0, STEEL).cyl(.095, .055, .8, 8.9, 0, 0, STEEL, 8);
    for (const e of [-1, 1]) { s.bar([0, 8.6, 0], [e * 1.5, 9.05, 0], .035, STEEL); s.box(.62, .08, .24, e * 1.7, 9.02, 0, 0x6a7072); out.push([x + e * 1.7 * Math.cos(yaw), 9, z - e * 1.7 * Math.sin(yaw)]); }
    k.mount(s, { x, z, yaw }, O);
  }
  return out;
}

// ---- signals: a head on a post at the kerb and one lying along a thin arm over the road
const LIT = [0xff2a1c, 0xffb31a, 0x1fff8c];
export function signalPost(reach) {
  const s = new ChowkKit();
  s.box(.34, .3, .34, 0, -.1, 0, 0x8d897f).cyl(.075, .06, .2, 6.2, 0, 0, 0xb9bdbc, 8).box(.34, .98, .24, 0, 2.55, .12, 0x1c1e1e);
  // +x is to the right of the approaching driver, who looks at +z
  s.bar([0, 5.4, 0], [reach, 6.15, 0], .042, 0xb9bdbc, 6).bar([0, 6.1, 0], [reach * .5, 5.78, 0], .02, 0xb9bdbc, 4).box(1.06, .34, .22, reach - .55, 5.8, .06, 0x1c1e1e);
  for (let i = 0; i < 3; i++) { s.box(.28, .025, .16, 0, 3.4 - i * .3, .31, 0x141515); s.box(.025, .28, .14, reach - .9 + i * .34 - .15, 5.83, .24, 0x141515); }
  return s;
}
const LENS = (reach) => [...[0, 1, 2].map((i) => [0, 3.27 - i * .3, .245, i]), ...[0, 1, 2].map((i) => [reach - .9 + i * .34, 5.97, .175, i])];
// posts: [{ F, y, reach, stop }] where stop() gives the phase source of that approach. Returns update(now).
export function signalLenses(scene, posts) {
  const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(.115, 14), new THREE.MeshBasicMaterial({ toneMapped: false }), posts.length * 6), m = new THREE.Matrix4(), c = new THREE.Color(), shown = [];
  let n = 0;
  for (const p of posts) for (const [a, h, d] of LENS(p.reach)) { const [x, z] = p.F.at(a, d); m.makeRotationY(p.F.yaw).setPosition(x, p.y + h, z); mesh.setMatrixAt(n, m); mesh.setColorAt(n++, c.setHex(0x101010)); }
  mesh.name = 'Kurji Chowk signals'; mesh.computeBoundingSphere(); scene.add(mesh);
  return (now) => {
    let dirty = false;
    posts.forEach((p, i) => {
      const stop = p.stop?.(), phase = stop ? stop.phase : phaseAt(now, p.offset);
      if (shown[i] === phase) return;
      shown[i] = phase; dirty = true;
      LENS(p.reach).forEach(([, , , k], j) => mesh.setColorAt(i * 6 + j, c.setHex(LIT[k]).multiplyScalar(k === phase ? 1.7 : .035)));
    });
    if (dirty) mesh.instanceColor.needsUpdate = true;
  };
}

// ---- autos and e-rickshaws that wait: [x, y, z, yaw, model, name]. The full models near by, further off the light one.
export function waitingRow(scene, all, { stand = 'Rickshaw_01', near = 55, range = 200, skip = /^$/, repaint = (m) => m } = {}) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3(), [ox, , oz] = all[0], close = new THREE.Group(), far = new THREE.Group();
  const add = (group, mesh, list, lift, scale = () => one) => { list.forEach((t, i) => mesh.setMatrixAt(i, m.compose(at.set(t[0] - ox, t[1] + lift(t), t[2] - oz), q.setFromAxisAngle(up, t[3]), scale(t)))); mesh.computeBoundingSphere(); mesh.name = 'waiting autos'; mesh.receiveShadow = true; group.add(mesh); return mesh; };
  for (const name of new Set(all.map((t) => t[5]))) {
    const list = all.filter((t) => t[5] === name), shadow = A.shadows?.get(name);
    if (shadow) { const caster = vehicleCaster(shadow, list.length); caster.count = list.length; caster.frustumCulled = true; add(close, caster, list, () => .02); }
    for (const part of A.veh[name].parts) if (!part.rider && !skip.test(part.mat.name)) add(close, new THREE.InstancedMesh(part.geo, part.wheel && part.geo.attributes.wc ? tyreMat(part.mat) : repaint(part.mat), list.length), list, () => .02).castShadow = !shadow && !part.wheel && !part.mat.transparent;
  }
  const light = A.veh[stand];
  for (const part of light?.parts || []) if (!part.rider) add(far, new THREE.InstancedMesh(part.geo, part.mat, all.length), all, (t) => light.lift * t[4].H / light.H, (t) => new THREE.Vector3(t[4].W / light.W, t[4].H / light.H, t[4].L / light.L));
  for (const group of [close, far]) { const patch = add(group, new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), contactMaterial(), all.length), all, () => .012, (t) => new THREE.Vector3(t[4].W * 1.7, 1, t[4].L * 1.15)); patch.renderOrder = 5; patch.userData.noReflect = true; }
  const lod = new THREE.LOD(); lod.name = 'waiting autos'; lod.addLevel(close, 0); if (light) lod.addLevel(far, near, .06); lod.addLevel(new THREE.Group(), range, .04);
  lod.position.set(ox, 0, oz); scene.add(lod);
}

// The city bus in the colours of the city service: what is blue on the model turns white above the belt, green below it.
const service = new Map();
export function cityService(m) {
  if (m.transparent) return m;
  if (service.has(m)) return service.get(m);
  const mine = m.clone(), before = m.onBeforeCompile; service.set(m, mine);
  mine.onBeforeCompile = (sh, r) => {
    before?.call(mine, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBelt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBelt = position.y;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBelt;').replace('#include <alphatest_fragment>', `{ float blue = smoothstep(.03, .09, diffuseColor.b - diffuseColor.r), l = .55 + .9 * diffuseColor.b;
        vec3 coat = vBelt > 1.42 ? vec3(.62, .62, .58) : vBelt > 1.34 ? vec3(.62, .36, .03) : vec3(.12, .4, .09);
        diffuseColor.rgb = mix(diffuseColor.rgb, coat * min(1.1, l), blue); }
      #include <alphatest_fragment>`);
  };
  const key = m.customProgramCacheKey(); mine.customProgramCacheKey = () => key + '|service';
  return mine;
}

// ---- motorcycles left along the kerb: [x, y, z, yaw]. Three models for all, culled one by one by the scenery rows.
const PAINT = [0x2a2a2e, 0x8a1c1c, 0x24407e, 0x39393c, 0x6a1a26, 0x8a8e92, 0x1f2022, 0x54585c];
export const BIKES = ['SplendorPlus', 'Motorbike_02', 'Motorbike_03'];
export function parkedBikes(scene, W, list) {
  const names = BIKES.filter((n) => A.veh?.[n]), o = new THREE.Object3D(), c = new THREE.Color(); if (!names.length) return;
  o.rotation.order = 'YXZ';
  names.forEach((name, i) => {
    const mine = list.filter((_, j) => [0, 1, 0, 2, 1, 0, 2, 0, 1][j % 9] % names.length === i), meshes = [], small = [], shadow = A.shadows?.get(name); if (!mine.length) return;
    const add = (mesh, lean = true) => { mine.forEach((b, j) => { o.position.set(b[0], b[1], b[2]); o.rotation.set(0, b[3], lean ? -.1 : 0); o.updateMatrix(); mesh.setMatrixAt(j, o.matrix); }); mesh.name = 'parked motorcycles'; mesh.receiveShadow = true; scene.add(mesh); return mesh; };
    if (shadow) meshes.push(add(vehicleCaster(shadow, mine.length)));
    for (const part of A.veh[name].parts) {
      if (part.rider) continue;
      const mesh = add(new THREE.InstancedMesh(part.geo, part.wheel && part.geo.attributes.wc ? tyreMat(part.mat) : part.mat, mine.length)), tris = (part.geo.index || part.geo.attributes.position).count / 3;
      if (/body|paint/i.test(part.mat.name) && !part.wheel && !part.mat.map) mine.forEach((_, j) => mesh.setColorAt(j, c.setHex(PAINT[(j * 5 + i) % 8])));
      mesh.castShadow = !shadow && tris > 400; (tris < 90 ? small : meshes).push(mesh);
    }
    const at = mine.map((b) => new THREE.Vector3(b[0], b[1] + 1, b[2]));
    W.sceneryRow(meshes, at, name === 'SplendorPlus' ? 95 : 130); if (small.length) W.sceneryRow(small, at, 45);
  });
  const patch = new THREE.InstancedMesh(new THREE.PlaneGeometry(.95, 2.2).rotateX(-Math.PI / 2), contactMaterial(), list.length);
  list.forEach((b, j) => { o.position.set(b[0], b[1] + .014, b[2]); o.rotation.set(0, b[3], 0); o.updateMatrix(); patch.setMatrixAt(j, o.matrix); });
  patch.name = 'parked motorcycles'; patch.renderOrder = 5; patch.userData.noReflect = true; scene.add(patch); W.sceneryRow([patch], list.map((b) => new THREE.Vector3(b[0], b[1], b[2])), 70);
}

// ---- a rail pole with three cross-arms, insulators, a stay and coils of spare cable. Returns where the cables hold on.
export function railPole(k, F, O, { h = 9.6, stay = 1 } = {}) {
  const s = new ChowkKit(), rust = 0x5f544a, ends = [];
  s.box(.13, h + .5, .06, 0, -.5, 0, rust).box(.05, h + .5, .16, 0, -.5, 0, rust).box(.5, .35, .5, 0, -.2, 0, 0x8b877c);
  if (stay) s.bar([stay * 2.7, -.2, .15], [stay * .1, h * .78, .05], .06, rust, 5);
  [[h - .15, 1.1], [h - 1.05, .95], [h - 1.95, .75]].forEach(([y, a], j) => { s.box(a * 2, .08, .07, 0, y, .08, rust); for (const e of j === 1 ? [-1, 1] : [-1, 0, 1]) { s.cyl(.045, .035, y + .08, y + .22, e * (a - .08), .08, 0xb9b4a6, 6); ends.push([e * (a - .08), y + .2, .08]); } });
  for (const [x, y, q] of [[.11, 5.45, .17], [.05, 5.35, .2], [-.09, 5.9, .15]]) s.add(new THREE.TorusGeometry(q, .022, 4, 11).scale(.8, 1.15, 1).rotateY(q * 9).translate(x, y, .12), 0x1d1d1d);
  s.box(.34, .46, .2, .08, 1.7, .14, 0x6c7674); for (let i = 0; i < 4; i++) s.bar([.02 + i * .04, 2.15, .14], [.03 * i, 5 + i * .2, .1], .012, 0x171717, 3);
  k.mount(s, F, O, 0);
  const low = [5.9, 6.15, 5.6, 6.35, 5.75].map((y, i) => [(i - 2) * .05, y, .1]);
  return [...ends, ...low].map(([a, y, d]) => { const [x, z] = F.at(a, d); return [x, y, z]; });
}
// ---- cables overhead: upright ribbons whose width is worked out per pixel, so that they thin out and never flicker
export function overhead(scene, spans, O, y0) {
  const P = [], U = [], I = [], half = .22;
  for (const [a, b, sag, r = .012] of spans) {
    const n = 14, dx = b[0] - a[0], dz = b[2] - a[2], w = r / half;
    for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + dx * t - O.x, y = a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), z = a[2] + dz * t - O.z; P.push(x, y - half, z, x, y + half, z); U.push(-1, w, 1, w); if (i) { const q = P.length / 3 - 4; I.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeBoundingSphere();
  const m = new THREE.MeshBasicMaterial({ color: 0x0c0d0d, transparent: true, depthWrite: false, side: THREE.DoubleSide }); m.forceSinglePass = true;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWire;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWire = uv;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWire;').replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
      float px = max(fwidth(vWire.x), .0005), lo = max(vWire.x - px * .5, -vWire.y), hi = min(vWire.x + px * .5, vWire.y);
      diffuseColor.a *= max(hi - lo, 0.) / px;`);
  };
  m.customProgramCacheKey = () => 'chowk-wire';
  const mesh = new THREE.Mesh(g, m); mesh.name = 'Kurji Chowk cables'; mesh.position.set(O.x, y0, O.z); mesh.renderOrder = 3; mesh.userData.noReflect = true; scene.add(mesh); return mesh;
}

// ---- rubbish swept to the kerb: paper, polythene, husks, a broken carton; r across, `long` along
export function rubbish(k, x, z, r, long, seed) {
  const R = rng(seed), tone = [0xb9b4a6, 0x8f8a7c, 0x5f7486, 0xcfcbbe, 0x9c8a5e, 0x5f584c, 0x7d5a4c, 0x6f7a5e, 0x3c3a36, 0x9a7a3c], n = Math.round(95 * r * long);
  for (let i = 0; i < n; i++) { const a = R() * 6.3, q = Math.sqrt(R()), h = .2 * Math.min(1, r) * (1 - q * q), g = new THREE.IcosahedronGeometry(.035 + .06 * R(), 0).scale(1.6, .35 + R() * .4, 1).rotateY(a * 3).rotateZ((R() - .5) * .8); k.add(g.translate(x + Math.cos(a) * q * r, h + .02, z + Math.sin(a) * q * long), tone[Math.floor(R() * 10)]); }
  k.add(new THREE.BoxGeometry(.4, .24, .3).rotateY(seed).rotateZ(.25).translate(x + r * .3, .14, z - long * .3), 0x8f7446);
}
