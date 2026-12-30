// Ashok Rajpath at Digha between Gate No. 88 and Gate No. 96.
// The parts are the flood wall, Gate No. 88A, the open forecourt opposite, Shah Arcade and the clothes store opposite Gate No. 93,
// the overhead tank by the gate, and what stands and lies along the kerbs: dust, waiting tempos with their board,
// transformers on twin poles.
//
// verified: ghat traffic turns in at Gates 88 and 93, where autos wait (traffic orders for Chhath); overhead wires, dust
//   from the edge line to the shops on this road (rides of 2020, 2023 and 2025, as in kurji-ground.js).
// approx: the places of the stands and of the transformers, how many tempos wait.
// Parked motorcycles, handcarts, the pole line, its wires and the moving traffic belong to the city's own street life.
import * as THREE from 'three';
import { A, tyreMat } from '../core/assets.js';
import { plateBatch } from '../vehicles/registration.js';
import { contactMaterial, vehicleCaster } from '../vehicles/vehicle-shadows.js';
import { pavedStreets, streetWidth } from './network.js';
import { roadDust } from './kurji-ground.js';
import { LandmarkKit, frame, holdFrontage, placeParts, printSheet, roadside } from './kurji-kit.js';
import { FLOOD_WALL, dighaFloodWall } from './digha-flood-wall.js';
import { ARCADE, dighaGate93 } from './digha-gate93.js';
import { dighaPlots } from './digha-plots.js';
import { dighaStore } from './digha-store.js';
import { FORECOURT, dighaForecourt, dighaFronts } from './digha-forecourt.js';
import { dighaGate88A } from './digha-gate88a.js';

const { z0: Z0, z1: Z1 } = FLOOD_WALL, STEEL = 0x8d9294, POLE = 0x96918a, TANK = 0x6c757a, PORCELAIN = 0x6e3b2a;
// [gate, river side?, where the first one stands (z), what waits there]. They stand nose to tail in the driving direction.
const STANDS = [[93, true, -4405, ['Auto', 'Erick', 'Auto']], [93, false, -4358, ['Auto', 'Auto', 'Erick']], [88, false, -4090, ['Erick', 'Auto']]];
const TRANSFORMERS = [-4266, -4478];
// motorcycles left before Shah Arcade: [metres from the middle of its front, model, paint, small turn]. The way in stays free.
const BIKES = [[-7.6, 'SplendorPlus', 0x2a2a2e, .05], [-6.5, 'Motorbike_02', 0x9a9ea2, -.04], [-5.35, 'SplendorPlus', 0xb02020, .02], [-4.25, 'Pulsar150', 0x2a2a2e, -.07], [-2.1, 'Motorbike_02', 0xf4f4f0, .06], [-1, 'SplendorPlus', 0x2a50b0, -.02], [8.7, 'Pulsar150', 0xb02020, .04], [9.85, 'Motorbike_02', 0x7a1a2a, -.05]];

function transformer() {
  const k = new LandmarkKit();
  for (const a of [-1.2, 1.2]) k.box(.2, 9.3, .2, a, -.9, 0, POLE).box(.34, .3, .34, a, -.2, 0, 0x8a8478);
  for (const [y, w] of [[8.1, 3.3], [7.2, 3], [5.6, 2.8]]) k.box(w, .11, .09, 0, y, .14, STEEL);
  for (const s of [-1, 1]) k.box(2.8, .14, .1, 0, 3.2, s * .24, STEEL);
  k.box(1.15, 1, .62, 0, 3.34, 0, TANK).box(1.25, .08, .72, 0, 4.34, 0, TANK).add(new THREE.CylinderGeometry(.13, .13, .8, 12).rotateZ(Math.PI / 2).translate(0, 4.86, -.2), TANK).box(.06, .4, .06, .3, 4.4, -.2, TANK);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) k.box(.03, .78, .16, (i - 3) * .15, 3.44, s * .39, 0x5f686d);
  for (const a of [-.34, 0, .34]) k.cyl(.05, .035, 4.42, 4.76, a, .12, PORCELAIN, 8).cyl(.045, .045, 7.31, 7.5, a * 2.6, .14, PORCELAIN, 8).cyl(.045, .045, 8.21, 8.42, a * 3.4, .14, PORCELAIN, 8).box(.012, 2.6, .012, a * 1.3, 4.72, .13, 0x24282a).box(.012, .9, .012, a * 2.8, 7.4, .15, 0x24282a);
  k.box(.62, .85, .34, -1.2, 1.25, .28, 0x7d8588).box(.05, 1.7, .05, -1.05, 2.1, .16, 0x24282a);   // the fuse box
  k.box(.34, .24, .015, 1.2, 2.2, .115, 0xc9b22e);
  return k;
}

// autos and battery rickshaws waiting for fares, one instanced mesh per part of the model
function stands(scene, W, terrain, line, solid) {
  const paved = pavedStreets(W), P = printSheet(512, 256, (g, cell) => cell('tempo', 0, 0, 512, 256, (w, h) => {
    const deva = '"Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif', text = (s, y, px, color) => { g.font = `800 ${px}px ${deva}`; g.fillStyle = color; g.fillText(s, w / 2, y, w - 50); };
    g.fillStyle = '#e8bf2f'; g.fillRect(0, 0, w, h); g.strokeStyle = '#26231c'; g.lineWidth = 9; g.strokeRect(10, 10, w - 20, h - 20);
    text('टेम्पो पड़ाव', 88, 92, '#26231c'); text('TEMPO STOP', 184, 58, '#26231c');
  })), out = [];
  for (const [gate, river, from, list] of STANDS) {
    const row = line[river ? 'river' : 'city'], dir = river ? 1 : -1, kinds = {}, all = [];
    let s = row.findIndex((p) => p.z > from), first = null; if (s < 0) continue;
    for (const name of list) {
      const vd = A.veh?.[name]; if (!vd) continue;
      s += dir * Math.round((vd.L / 2 + .5) / .5);
      const p = row[s]; if (!p) break;
      const back = 1.12 + vd.W / 2, x = p.x - p.nx * back, z = p.z - p.nz * back;
      s += dir * Math.round((vd.L / 2 + .5) / .5);
      if (W.streetCls(x, z, .7) >= 0 || W.houses?.poleNear?.(x, z, 1.6)) continue;
      const y = terrain.at(x, z) + (paved(x, z, .3) ? .15 : 0), yaw = Math.atan2(p.tx * dir, p.tz * dir) + ((s * 7) % 5 - 2) * .012;
      (kinds[name] ||= []).push([x, y, z, yaw]); all.push([x, y, z, yaw, vd]); first ||= [x, z, p];
      W.addOBB(x, z, vd.W / 2, vd.L / 2, yaw, y, vd.H);
      for (const q of [-1.6, 0, 1.6]) holdFrontage(W, x + p.tx * q, z + p.tz * q);
      out.push([gate, name, Math.round(x), Math.round(z)]);
    }
    if (!first) continue;
    tempos(scene, kinds, all);
    // the stop's board, just behind the first of them
    const [x0, z0, p] = first, x = x0 - p.tx * dir * 2.6 + p.nx * .3, z = z0 - p.tz * dir * 2.6 + p.nz * .3, F = frame(x, z, -p.tx * dir, -p.tz * dir), k = new LandmarkKit();
    if (W.streetCls(x, z, .3) >= 0) continue;
    k.cyl(.035, .035, -.5, 2.95, 0, -.04, STEEL, 8).box(.98, .5, .03, 0, 2.4, 0, STEEL).face(P.regions.tempo, .94, .46, 0, 2.42, .018).face(P.regions.tempo, .94, .46, 0, 2.42, -.018, { ry: Math.PI });
    placeParts(scene, { name: 'tempo stop', F, y: terrain.at(x, z) + (paved(x, z, .1) ? .15 : 0), groups: [[k.solid, solid], [k.print, P.material]], range: 200 });
    W.addOBB(x, z, .06, .06, 0, terrain.at(x, z), 3);
  }
  return out;
}

// The tempos of one stand: the full models near by, further off the light one that moving traffic uses at a distance.
function tempos(scene, kinds, all) {
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), [ox, , oz] = all[0], near = new THREE.Group(), far = new THREE.Group();
  const add = (group, mesh, list, lift, scale) => { list.forEach((t, i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(t[0] - ox, t[1] + (typeof lift === 'number' ? lift : lift(t)), t[2] - oz), q.setFromAxisAngle(up, t[3]), scale?.(t) ?? one))); mesh.computeBoundingSphere(); mesh.name = 'waiting tempos'; group.add(mesh); return mesh; };
  for (const [name, list] of Object.entries(kinds)) {
    const shadow = A.shadows?.get(name), vd = A.veh[name];
    if (shadow) { const caster = vehicleCaster(shadow, list.length); caster.count = list.length; caster.frustumCulled = true; add(near, caster, list, .02); }
    for (const part of vd.parts) {
      if (part.rider) continue;
      const mesh = add(near, new THREE.InstancedMesh(part.geo, part.wheel && part.geo.attributes.wc ? tyreMat(part.mat) : part.mat, list.length), list, .02);
      mesh.receiveShadow = true; mesh.castShadow = !shadow && !part.wheel && !part.mat.transparent;
    }
  }
  const light = A.veh.Rickshaw_01, fit = ([, , , , vd]) => new THREE.Vector3(vd.W / light?.W, vd.H / light?.H, vd.L / light?.L);
  for (const part of light?.parts || []) if (!part.rider) add(far, new THREE.InstancedMesh(part.geo, part.mat, all.length), all, (t) => light.lift * t[4].H / light.H, fit).receiveShadow = true;
  for (const group of [near, far]) {
    const patch = add(group, new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), contactMaterial(), all.length), all, .012, ([, , , , vd]) => new THREE.Vector3(vd.W * 1.7, 1, vd.L * 1.15));
    patch.renderOrder = 5; patch.userData.noReflect = true;
  }
  const lod = new THREE.LOD(); lod.name = 'waiting tempos';
  lod.addLevel(near, 0); if (light) lod.addLevel(far, 60, .06); lod.addLevel(new THREE.Group(), 190, .04);
  lod.position.set(ox, 0, oz); scene.add(lod);
}

// They stand with the front wheel to the shops, the whole machine on one level: on the footway or behind it.
function arcadeBikes(scene, W, terrain) {
  const F = ARCADE, paved = pavedStreets(W), kinds = {}, all = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), flat = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
  for (const [a, variant, paint, turn] of BIKES) {
    const vd = A.veh?.[variant]; if (!vd) continue;
    const d = [3.1, 2.95, 3.3, 3.5, 3.7, 3.9].find((v) => new Set([-1, -.7, 0, .7, 1].map((u) => paved(...F.at(a, v + u), .05))).size === 1 && W.streetCls(...F.at(a, v), 1.15) < 0); if (!d) continue;
    const [x, z] = F.at(a, d), v = { variant, x, z, y: terrain.at(x, z) + (paved(x, z, .05) ? .15 : 0), yaw: F.yaw + Math.PI + turn, paint: new THREE.Color(paint), key: 'arcade bike ' + a };
    if (W.bounds(x, z, .5, true, x, v.y)) continue;
    (kinds[variant] ||= []).push(v); all.push(v); W.addOBB(x, z, .42, 1.05, v.yaw, v.y, 1.4); for (const u of [-.8, .8]) holdFrontage(W, ...F.at(a, d + u));
  }
  if (!all.length) return 0;
  const near = new THREE.Group(), far = new THREE.Group(), { x: ox, z: oz } = all[0];
  const add = (group, mesh, list, lean = -.08, lift = 0, size) => { list.forEach((v, i) => mesh.setMatrixAt(i, m.compose(at.set(v.x - ox, v.y + lift, v.z - oz), q.setFromEuler(e.set(0, v.yaw, lean)), size || flat))); mesh.computeBoundingSphere(); mesh.name = 'arcade bikes'; group.add(mesh); return mesh; };
  const count = (part) => (part.geo.index || part.geo.attributes.position).count;
  for (const [variant, list] of Object.entries(kinds)) {
    const shadow = A.shadows?.get(variant), parts = A.veh[variant].parts.filter((part) => !part.rider), body = [...parts].sort((a, b) => count(b) - count(a)).slice(0, 2);
    if (shadow) { const caster = vehicleCaster(shadow, list.length); caster.count = list.length; caster.frustumCulled = true; add(near, caster, list); }
    for (const part of parts) for (const group of body.includes(part) || part.wheel ? [near, far] : [near]) {   // from afar the engine and fittings are not seen
      const mesh = add(group, new THREE.InstancedMesh(part.geo, part.wheel && part.geo.attributes.wc ? tyreMat(part.mat) : part.mat, list.length), list);
      if (!plateBatch(mesh, list) && /body/i.test(part.mat.name) && !part.wheel) list.forEach((v, i) => mesh.setColorAt(i, v.paint));
      mesh.receiveShadow = true; mesh.castShadow = !shadow && group === near && body.includes(part);
    }
  }
  const patch = add(near, new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), contactMaterial(), all.length), all, 0, .012, new THREE.Vector3(.95, 1, 2.35)); patch.renderOrder = 5; patch.userData.noReflect = true;
  const lod = new THREE.LOD(); lod.name = 'arcade bikes'; lod.addLevel(near, 0); lod.addLevel(far, 60, .06); lod.addLevel(new THREE.Group(), 130, .04); lod.position.set(ox, 0, oz); scene.add(lod);
  return all.map((v) => [v.variant, Math.round(v.x * 10) / 10, Math.round(v.z * 10) / 10, Math.round((v.y - terrain.at(v.x, v.z)) * 100) / 100]);
}

export function dighaRoad(scene, W, terrain, solid, { low = false } = {}) {
  const stats = {}, part = (name, build) => { try { stats[name] = build(); } catch (error) { stats[name] = null; console.warn('Digha road: ' + name + ' left out', error); } };
  const half = (river) => { const s = W.streets.find((r) => /^ashok rajpath$/i.test(r.name || '') && r.ow && !r.br && r.pts.some((p, i) => i && p[1] > Z0 && p[1] < Z1 && (p[1] > r.pts[i - 1][1]) === (river === (r.ow === 1)))); return s ? streetWidth(s) / 2 : 4; };
  const kerb = { river: half(true), city: half(false) }, line = { river: roadside(W, Z0, Z1, true, kerb.river, .5), city: roadside(W, Z0, Z1, false, kerb.city, .5) };
  // metres outward from the kerb on one side
  const out = (side, x, z) => { let best = Infinity, off = 0; for (let i = 0; i < line[side].length; i += 4) { const p = line[side][i], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; off = (p.x - x) * p.nx + (p.z - z) * p.nz; } } return best < 900 ? off : Infinity; };
  const behindWall = (pts) => {
    const near = (side) => Math.min(...pts.map(([x, z]) => { const d = out(side, x, z); return d < 0 ? Infinity : d; }));
    return near('river') < FLOOD_WALL.off + 2.6 ? 1 : near('city') < FORECOURT.depth + 2 ? -1 : 0;
  };
  part('gate93', () => dighaGate93(scene, W, terrain, solid));
  part('bikes', () => arcadeBikes(scene, W, terrain));
  part('store', () => dighaStore(scene, W, terrain, solid));
  part('plots', () => dighaPlots(scene, W, terrain));
  part('wall', () => dighaFloodWall(scene, W, terrain, solid));
  part('gate 88A', () => dighaGate88A(scene, W, terrain, solid, kerb.river));
  part('forecourt', () => { dighaFronts(W, behindWall, line.city); return dighaForecourt(scene, W, terrain, solid, line.city); });
  part('stands', () => stands(scene, W, terrain, line, solid));
  part('transformers', () => TRANSFORMERS.map((want) => {
    for (let d = 0; d < 26; d++) for (const s of d ? [d, -d] : [0]) {
      const p = line.city.find((q) => q.z > want + s); if (!p) continue;
      const x = p.x - p.nx * 5.2, z = p.z - p.nz * 5.2, F = frame(x, z, p.nx, p.nz);
      if ([-3.2, -1.2, 0, 1.2, 3.2].some((a) => { const [u, v] = F.at(a); return W.streetCls(u, v, 1) >= 0 || W.houses?.poleNear?.(u, v, 2.4) || W.overheadAt?.(u, v) != null; })) continue;
      const y = terrain.at(x, z);
      placeParts(scene, { name: 'transformer', F, y, groups: [[transformer().solid, solid]], range: 420 });
      for (const a of [-1.2, 1.2]) { const [u, v] = F.at(a); W.addOBB(u, v, .17, .17, F.yaw, y - .3, 9); holdFrontage(W, u, v); }
      return [Math.round(x), Math.round(z)];
    }
    return null;
  }));
  // The cold footprint boxes reach over the footway where a house stands askew; under a house the earth is hidden anyway.
  part('dust', () => (low ? 0 : roadDust(scene, { streets: W.streets, paved: W.paved, streetCls: (...at) => W.streetCls(...at), trafficSurfaceAt: (...at) => W.trafficSurfaceAt?.(...at), containsBuilding: () => false }, terrain, [[Z0, Z1, false, FORECOURT.depth], [Z0, Z1, true, 5.95, .95]])));
  return stats;
}
