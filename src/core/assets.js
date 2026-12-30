import { localTrim, faceBenches } from '../vehicles/local-trim.js';
import { trafficCabin, fortunerTrafficCabin, tuckBoards } from '../vehicles/car-interior.js';
import { shellDoorProfile } from '../vehicles/shell-doors.js';
import { debadge } from '../vehicles/debadge.js';
import { A } from './asset-registry.js';
import { loadMotion } from './motion-loader.js';
import { bikeRider } from './occupants.js';
import { AVATARS, HERO } from './avatar-roster.js';
import { isUnifiedCity } from '../locations/geography.js';
import { delivery } from './delivery.js';
import { loadModels } from './model-pack.js';
import { retryLoad } from './net.js';
import { CARS } from './car-roster.js';
import { applyPortrait } from '../pedestrians/portraits.js';
import { bikes } from '../vehicles/bike-specs.js';
import { INDIAN_CARS, dressIndianCar, fitIndianCabin } from '../vehicles/indian-cars.js';
import { roadBike } from '../vehicles/road-bike.js';
import { commuterBike } from '../vehicles/commuter.js';
import { dressUsedBike } from '../vehicles/used-bike.js';
import { roadPaint, crackedGlass, streetCoat, streetGloss, machineWheel } from '../vehicles/finish.js';
import { tyreSurface, mendTyres } from '../vehicles/tyre-surface.js';
import * as THREE from 'three';
import { gltfLoader, initAssetCache, texture as sharedTexture } from './asset-cache.js';
import { startOrder } from './start-order.js';
import { weldVehicle } from './weld-vehicle.js';
import { mergeGeometries } from '../../lib/addons/BufferGeometryUtils.js';
import { fallbackMotion } from '../people/rig.js';
import { checkpointOfficer } from '../pedestrians/constable.js';
import { loadPedestrianCast } from '../pedestrians/cast.js';
import { secondSaree } from '../pedestrians/suits.js';
import { loadScanReview } from '../pedestrians/scan-review.js';
import { waterNormal } from './tex.js';
import { SCORPIO_S11, Z_BLACK } from '../vehicles/scorpio-s11.js';
import { printTrafficPlate, uprightPlates, glazeTrafficCar } from '../vehicles/traffic-car-detail.js';
import { fitRegistrations, repaintModelPlate } from '../vehicles/plates.js';
import { loadFacadePBR } from '../render/house-pbr.js';   // rx-houses: PBR facade scans (texture arrays)
import { initPBRTextures } from '../realmap/pbr-textures.js';
import { lampKind, movingPart, fitLamps, lampPatches } from '../vehicles/vehicle-lamps.js';   // lights4

// Real assets: Indian traffic pack (traffic.glb), scanned/modelled Indian people (skinned),
// Mixamo clips (Xbot) retargeted onto them, Poly Haven PBR textures + HDRIs.

// Default tyre clearance above a lane centreline before fitting to rendered asphalt.
export const TYRE_LIFT = .027;

// Ambient Bihar fleet. Player-selectable models are listed separately.
export const VARIANTS = {
  hatch: ['Swift', 'M800', 'Alto', 'Omni', 'Baleno', 'Swift', 'Omni', 'M800', 'Alto', 'Eeco', 'Nano'],
  sedan: ['Creta', 'AmbyTaxi', 'Ertiga', 'Eeco', 'City', 'Swift', 'Innova', 'Ambassador', 'Creta', 'Ertiga', 'AmbyTaxi', 'Eeco', 'City', 'Brezza'],
  suv: ['Scorpio', 'Bolero', 'Scorpio', 'Bolero', 'ScorpioS11', 'Roxx', 'Scorpio', 'Innova', 'Brezza', 'ScorpioS11', 'Roxx', 'Scorpio'],
  auto: ['Auto', 'Erick', 'Auto', 'Erick', 'Auto'],
  bus: ['Bus'],
  truck: ['Ace'],   // the big truck stays off the roads (user's call): garage only
  bike: ['Motorbike_02', 'Motorbike_03', ...Object.keys(bikes)],
};
export { A, bikeRider };
export { occupants, seatedPerson, statueFigure, wearHelmet } from './occupants.js';
export { AVATARS, HERO };

const ROOT = new URL('../../', import.meta.url).href;
// every model is Draco-compressed (tools/assets/optimize.mjs); geometry is decoded off the main thread.
// One shared GLTFLoader (src/core/asset-cache.js) that also reads Meshopt geometry and KTX2 textures.
export const loader = gltfLoader;
const generated = loader;
const tl = new THREE.TextureLoader();

function progress(msg) {
  const stage = document.getElementById('loadStage');
  if (stage) stage.textContent = msg;
}

// ---------- vehicles ----------
// Per variant: geometry grouped by material (body + wheels merged, vehicle space), head/tail light geos,
// wheel list for the drivable copy, dims.
const _cv = document.createElement('canvas'); _cv.width = _cv.height = 64;
const _cx = _cv.getContext('2d', { willReadFrequently: true });
// average colour of a (tiny, flat) texture image
const averages = new WeakMap();   // the models of a pack share their pictures
function avgColor(img) {
  if (!averages.has(img)) averages.set(img, average(img));
  return averages.get(img);
}
function average(img) {
  // Shrinking straight to 1×1 samples a handful of texels (a tyre could come out white from its lettering):
  // shrink to 64×64 and average every pixel instead.
  try {
    _cx.imageSmoothingQuality = 'high'; _cx.clearRect(0, 0, 64, 64); _cx.drawImage(img, 0, 0, 64, 64);
    const d = _cx.getImageData(0, 0, 64, 64).data; let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const n = d.length / 4 * 255; return new THREE.Color().setRGB(r / n, g / n, b / n, THREE.SRGBColorSpace);
  }
  catch (e) { return new THREE.Color(0.5, 0.5, 0.5); }
}
// Flat-coloured parts collapse into one vertex-coloured material. Each vertex keeps its source
// material's roughness + metalness (attribute rm), so rubber stays matte and chrome stays chrome
// instead of every trim, tyre and seat sharing one half-metallic sheen.
export function solidPatch(sh) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 rm; varying vec2 vRM;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = rm;');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRM;')
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;');
  streetCoat(sh);
}
// Wheel parts carry their hub (wc.xyz) and outer radius (tyre). Everything past ~0.69 r from the hub
// is the tyre (rims end at ~0.6 r): rubber black and matte whatever the source atlas painted there
// (several models ship light-grey 'toy' tyres).
export function tyrePatch(sh) {
  tyreSurface(sh, 'attribute float tyre; attribute vec4 wc;', 'vec4(position.x - wc.x, (position.yz - wc.yz) / max(tyre, 1e-3), tyre > 0. ? normal.x : 9.)',
    'abs(vWheel.w)<2.?smoothstep(.67,.71,tyreR):0.');
}
// Static (parked) wheel material: tyre band only, no spin.
const _tyreMats = new Map();
export function tyreMat(src) {
  if (!_tyreMats.has(src)) {
    const m = src.clone();
    m.onBeforeCompile = (sh, renderer) => { src.onBeforeCompile(sh, renderer); tyrePatch(sh); };
    m.customProgramCacheKey = () => 'tyre-' + (src.customProgramCacheKey?.() || '');
    _tyreMats.set(src, m);
  }
  return _tyreMats.get(src);
}
const SOLID = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 1, userData: { solid: true } });
SOLID.onBeforeCompile = solidPatch;
SOLID.customProgramCacheKey = () => 'solid-rm-street';
// Car glass: dark smoked tint. Real glass transmits most light head-on and turns into a mirror at
// grazing angles (Fresnel), so the opacity rises toward the silhouette of every pane.
const glassOptions = { color: 0x151b1f, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.6, depthWrite: false, envMapIntensity: 1.45, forceSinglePass: true };
function glassPatch(sh) {
  streetCoat(sh);
  // Laminated glass mirrors a little more than one bare surface would: both faces and the film count.
  sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_begin>', `material.specularColor = max(material.specularColor, vec3(.075));
#include <lights_fragment_begin>`).replace('#include <opaque_fragment>', `float gF = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
// Slight blue-green laminated edges, with stronger grazing reflections.
float edgeGlass = gF * gF * gF;
outgoingLight *= mix(vec3(.98,1.,1.),vec3(.79,.94,.97),edgeGlass);
// The sky is only up there: a pane that mirrors downwards or along the street shows road, walls and trees,
// and its cabin side mirrors a dark cabin.
float upGlass = (vec4(reflect(-normalize(vViewPosition), normalize(normal)), 0.) * viewMatrix).y;
float skyGlass = mix(.1, 1., smoothstep(-.06, .55, upGlass)) * (gl_FrontFacing ? 1. : .3);
outgoingLight *= skyGlass; totalSpecular *= skyGlass;
// The tint hides what is behind it, the reflection lies on top at full strength whatever the tint.
float tintGlass = diffuseColor.a, mirrorGlass = clamp(dot(totalSpecular, vec3(.3333)) * .9, 0., .6);
diffuseColor.a = max(mix(tintGlass, .93, edgeGlass), 1. - (1. - tintGlass) * (1. - mirrorGlass));
outgoingLight = min(outgoingLight / max(diffuseColor.a, .2), vec3(1.5));
#include <opaque_fragment>`);
  crackedGlass(sh);
}
const GLASS = new THREE.MeshStandardMaterial({ ...glassOptions, name: 'Vehicle glazing' });
GLASS.onBeforeCompile = glassPatch; GLASS.customProgramCacheKey = () => 'car-glass-3';
// Source models (mostly Sketchfab exports) carry nonsense PBR values: half-metallic tyres, leather and
// trims, and lamp lenses with roughness 1. Put each surface back to what it is physically.
const RUBBER = /(tire|tyre|rubber|sidewall|tread)/i, INTERIOR_NAME = /(^|_)int(_|\d|$)|interior|seat|lether|leather/i;
const METALLIC = /chrome|metal|steel|silver|alloy|rim|gold|alu|mirror|pedal/i;
const LENS = /light|lamp|indicator|reflector|lens|amber|foglight|revlight|breaklight/i;
function realMaterial(m) {
  if (!m || m.userData.real || m.userData.paint || m.isMeshBasicMaterial || m.metalness === undefined) return;
  m.userData.real = true;
  if (RUBBER.test(m.name) && !INTERIOR_NAME.test(m.name)) {
    if (m.map) m.color.multiplyScalar(0.45);
    else if (m.color.getHSL({}).l > 0.075) m.color.setRGB(0.016, 0.016, 0.017);   // ~#232324 sRGB: rubber, not grey plastic
    m.roughness = 0.86; m.metalness = 0; m.metalnessMap = null;
    if (m.clearcoat) m.clearcoat = 0;
    m.needsUpdate = true; return;
  }
  if (METALLIC.test(m.name) || m.metalnessMap) return;
  // lamp lenses are smooth moulded polycarbonate
  if (LENS.test(m.name)) { if (!m.roughnessMap && m.roughness > 0.4) m.roughness = 0.14; if (m.metalness > 0.3) m.metalness = 0.1; return; }
  // painted/plastic/leather parts exported half-metallic: dielectric
  if (m.metalness > 0.2 && m.metalness < 0.95) m.metalness = 0;
  // nothing on a car is a perfect diffuser: give flat 'roughness 1' atlases a satin sheen
  if (!m.roughnessMap && m.roughness > 0.9) m.roughness = 0.62;
}
// These Fortuner pane slots have supplier-assigned names. The front two
// panes live in the door assemblies and keep their hinge transforms.
const fortunerGlazing = /(?:^2020_Toyota_Fortuner_Legender_)(?:parts10SG|tailgate_window_rear9SG)$/;
const isGlass = (m) => fortunerGlazing.test(m.name) || !/tail|headlight|fog|lamp|mirror|cluster|compactor|windshield_text/i.test(m.name)
  && (!m.color || m.color.r < Math.max(m.color.g, m.color.b) * 1.6 + 0.10)
  && (/glass|windscreen|windshield|window/i.test(m.name) || m.transmission > 0.55 || m.name === 'aiStandardSurface41SG');
const tiny = (m) => !m.map || !m.map.image || (m.map.image.width || 0) <= 128;

// Per variant: geometry grouped by material (body + wheels merged, vehicle space), head/tail light geos,
// wheel list for the drivable copy, dims. Flat-coloured materials collapse into one vertex-coloured
// material so a car with 40 materials still draws in a few calls.
export function vehiclePartName(mesh, root) {
  for (let node = mesh; node && node !== root; node = node.parent) {
    const prefix = node.name.split('_')[0];
    if (/^(wheel\d+|head|tail|rider)$/.test(prefix)) return prefix;
  }
  return mesh.name.split('_')[0];
}

// Sorts out what is a lamp on a loaded model, once (vehicle-lamps.js, lamp-plan.js).
const vehicleId = (node) => node.name.replace(/^veh_/, '');
function prepVehicle(node, fix = {}) {
  fitLamps(node, vehicleId(node), vehiclePartName);
  node.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(node.matrixWorld).invert();
  const byMat = new Map(), head = [], tail = [], wheels = [];
  const bike = /Motorbike|Activa|Bullet/.test(node.name) || Object.hasOwn(bikes, node.name.replace(/^veh_/, ''));
  const box = new THREE.Box3();
  // traffic draws every material as its own instanced mesh: keep only the biggest textured ones,
  // the rest collapse to flat average colours (they are small: badges, lamps, trims, interior)
  const triN = new Map();
  node.traverse((o) => {
    if (!o.isMesh) return;
    if (fix[o.material.name]) Object.assign(o.material, fix[o.material.name]), o.material.needsUpdate = o.material.userData.real = true;
    if (!isGlass(o.material)) realMaterial(o.material);
    triN.set(o.material, (triN.get(o.material) || 0) + (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3);
  });
  const keepTex = new Set([...triN.entries()].filter(([m]) => m.map && !isGlass(m)).sort((x, y) => y[1] - x[1]).slice(0, 4).map(([m]) => m));
  node.traverse((o) => {
    if (!o.isMesh) return;
    const m = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(m);
    const baked = o.material.vertexColors ? g.attributes.color : null;
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const ids = o.geometry.index && g.attributes.normal && g.attributes.uv ? o.geometry.index.array : null;   // what is made up below differs between the faces at a vertex
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) ensureBoxUV(g);
    const nm = vehiclePartName(o, node);
    // indicator / fog / reverse lenses keep their own material; the rest of a head / tail cluster is the lamp
    if ((nm === 'head' || nm === 'tail') && (movingPart(o, node) || lampKind(o.material.name) < 0)) { (nm === 'head' ? head : tail).push(g); return; }
    g.computeBoundingBox(); box.union(g.boundingBox);
    // only wheel<N> nodes are wheels (some exports name their whole body node 'wheel_rf_...')
    const isWheel = /^wheel\d/.test(nm);
    if (isWheel) {   // one wheel may be several meshes (one per material): union them by prefix
      const w = wheels.find((q) => q.key === nm);
      if (w) w.bb.union(g.boundingBox); else wheels.push({ key: nm, bb: g.boundingBox.clone(), node: nm });
    }
    let mat = o.material;
    if (mat === GLASS || mat === HI_GLASS || mat === FORTUNER_GLASS || isGlass(mat)) mat = GLASS;
    else if (!mat.userData.registration && (tiny(mat) || !keepTex.has(mat)) && !mat.userData.paint && !mat.transparent && !mat.alphaTest) {
      const c = mat.color.clone(); if (mat.map?.image) c.multiply(avgColor(mat.map.image));
      const n = g.attributes.position.count, col = new Float32Array(n * 3), rm = new Float32Array(n * 2);
      const rough = THREE.MathUtils.clamp(mat.roughness ?? 0.6, 0.04, 1), metal = mat.metalnessMap ? 0.3 : (mat.metalness ?? 0);
      for (let i = 0; i < n; i++) { if (baked) col.set([c.r * baked.getX(i), c.g * baked.getY(i), c.b * baked.getZ(i)], i * 3); else col.set([c.r, c.g, c.b], i * 3); rm[i * 2] = rough; rm[i * 2 + 1] = metal; }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('rm', new THREE.BufferAttribute(rm, 2));
      mat = SOLID;
    }
    // wheels get their own parts so stripping a bike's rider never strips its tyres
    const isW = isWheel, isRider = bike && nm === 'rider';
    const key = mat.uuid + (isW ? ':w' : isRider ? ':r' : '');
    if (!byMat.has(key)) byMat.set(key, { mat, gs: [], wheel: isW, isRider });
    byMat.get(key).gs.push({ g, nm, ids });
  });
  const parts = [...byMat.values()].map(({ mat, gs, wheel, isRider }) => ({
    mat, wheel, gs, rider: isRider || (bike && !wheel && /component|^Motor/.test(mat.name)),
  })).filter((part) => !part.rider);   // the people on the bikes are drawn by two-up.js; theirs only counted for the size of the box
  const s = box.getSize(new THREE.Vector3());
  const mergeOr = (gs) => gs.length ? mergeGeometries(gs) : null;
  // A true wheel: round side profile and centre at about its radius above the road.
  for (const w of wheels) { const c = w.bb.getCenter(new THREE.Vector3()), sz = w.bb.getSize(new THREE.Vector3()); Object.assign(w, { x: c.x, y: c.y, z: c.z, r: Math.max(sz.y, sz.z) / 2, sy: sz.y, sz: sz.z }); }
  const real = wheels.filter((w) => Math.abs(w.sy - w.sz) / Math.max(w.sy, w.sz) < 0.3 && w.y < w.r * 1.5);
  const front = Math.max(...real.map((w) => w.z));
  real.forEach((w) => { w.front = w.z > front - 0.3 && w.z > 0; });
  // Every primitive from the same wheel uses the same hub, including lettering and brake trim.
  const hubs = new Map(real.map((w) => [w.key, w]));
  for (const pt of parts) {
    if (pt.wheel && real.length) {
      for (const { g, nm } of pt.gs) {
        const w = hubs.get(nm), count = g.attributes.position.count;
        // tyre = the wheel's outer radius (0: not part of a real wheel). The traffic shader treats
        // everything beyond ~0.69 r from the hub (rims end at ~0.6 r) as rubber.
        const wc = new Float32Array(count * 4), tyre = new Float32Array(count).fill(w ? w.r : 0);
        const hub = w ? [w.x, w.y, w.z, w.front ? 1 : 0] : [0, 0, 0, -1];
        for (let i = 0; i < count; i++) wc.set(hub, i * 4);
        g.setAttribute('wc', new THREE.BufferAttribute(wc, 4));
        g.setAttribute('tyre', new THREE.BufferAttribute(tyre, 1));
      }
      pt.r = real.reduce((a, w) => a + w.r, 0) / real.length;
    }
    // the parts were flattened to triangle soup above; weld them back into an indexed mesh (identical
    // position, normal, uv, colour and wheel attributes only): 3-4x fewer vertices on the GPU for every variant
    pt.geo = weldVehicle(mergeGeometries(pt.gs.map(({ g }) => g)), pt.gs.map(({ g, ids }) => ({ count: g.attributes.position.count, ids })));
    delete pt.gs;
  }
  for (const g of [...head, ...tail]) for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const tireBase = real.length ? Math.min(...real.map((w) => w.bb.min.y)) : box.min.y, lift = TYRE_LIFT - tireBase;
  // the lit patches (indicators, bulbs, painted lamps) all lie on the model's own lens surface
  const aux = lampPatches(node, vehicleId(node), vehiclePartName, lift);
  return { parts, head: mergeOr(head), tail: mergeOr(tail), aux, wheels: real, lift, L: s.z, W: s.x, H: s.y, node };
}

// Real Indian cars (Sketchfab CC-BY, re-exported with assets/models/cars/<Name>.glb)
// Motorbike_02 is the 110 cc automatic scooter (Activa / Jupiter class) built by tools/blender/build_scooter.py,
// its modelled rider stays hidden: the people on the bikes come from the city's own cast (two-up.js).
export { CARS };
function ensureBoxUV(g, matrix = null) {
  if (g.attributes.uv) return;
  if (!g.attributes.normal) g.computeVertexNormals();
  const pos = g.attributes.position, nor = g.attributes.normal, n = pos.count, uv = new Float32Array(n * 2);
  const p = new THREE.Vector3(), nm = new THREE.Vector3();
  const normM = matrix ? new THREE.Matrix3().getNormalMatrix(matrix) : null;
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i); nm.fromBufferAttribute(nor, i);
    if (matrix) { p.applyMatrix4(matrix); nm.applyMatrix3(normM); }
    const ax = Math.abs(nm.x), ay = Math.abs(nm.y), az = Math.abs(nm.z);
    if (ax >= ay && ax >= az) { uv[i * 2] = p.z; uv[i * 2 + 1] = p.y; }
    else if (ay >= az) { uv[i * 2] = p.x; uv[i * 2 + 1] = p.z; }
    else { uv[i * 2] = p.x; uv[i * 2 + 1] = p.y; }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

let _twTex = null;
function threeWheelerTex() {
  if (_twTex) return _twTex;
  const make = (size, repeat, srgb, draw) => {
    const c = document.createElement('canvas'); c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 4;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const hRand = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
  const canvasMap = (baseRgb) => make(256, 3.2, true, (g, s) => {
    g.fillStyle = baseRgb; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) {
      for (let x = 0; x < s; x += 2) {
        const warp = ((x >> 1) + (y >> 1)) & 1;
        const n = hRand(x * 13 + y * 57) * 16 - 8;
        const gr = hRand(((x >> 4) * 31) ^ ((y >> 4) * 17)) * 18 - 9;
        const d = warp ? 7 + n + gr : -7 + n + gr;
        g.fillStyle = d >= 0 ? `rgba(255,245,215,${(d / 255).toFixed(3)})` : `rgba(28,22,12,${(-d / 255).toFixed(3)})`;
        g.fillRect(x, y, 2, 2);
      }
    }
    // subtle sun-fade & dust marbling across rexine fabric panels
    for (let k = 0; k < 28; k++) {
      const gx = hRand(k * 7) * s, gy = hRand(k * 19) * s, r = 18 + hRand(k * 23) * 36;
      const grd = g.createRadialGradient(gx, gy, 0, gx, gy, r);
      grd.addColorStop(0, k % 2 ? 'rgba(65,52,28,0.08)' : 'rgba(245,220,165,0.06)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
    }
  });
  const canvasBump = make(256, 3.2, false, (g, s) => {
    g.fillStyle = '#808080'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 2) for (let x = 0; x < s; x += 2) {
      const w = ((x >> 1) + (y >> 1)) & 1 ? 148 : 108;
      const v = Math.round(w + (hRand(x * 7 + y * 29) - 0.5) * 28);
      g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, 2, 2);
    }
  });
  const enamelMap = (baseHex, flakeHex) => make(256, 1.8, true, (g, s) => {
    g.fillStyle = baseHex; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 1800; k++) {
      g.fillStyle = k % 3 ? flakeHex : 'rgba(0,0,0,0.08)';
      g.fillRect(hRand(k * 3) * s, hRand(k * 11) * s, 2, 2);
    }
    for (let k = 0; k < 20; k++) {
      const gx = hRand(k * 13) * s, gy = hRand(k * 29) * s, r = 24 + hRand(k * 5) * 44;
      const grd = g.createRadialGradient(gx, gy, 0, gx, gy, r);
      grd.addColorStop(0, 'rgba(130,115,92,0.07)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd; g.fillRect(0, 0, s, s);
    }
  });
  const seatMap = make(256, 3.5, true, (g, s) => {
    g.fillStyle = '#26201c'; g.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 32) {
      g.fillStyle = 'rgba(0,0,0,0.34)'; g.fillRect(x, 0, 3, s);
      g.fillStyle = 'rgba(255,240,220,0.05)'; g.fillRect(x + 3, 0, 2, s);
    }
    for (let k = 0; k < 1400; k++) {
      g.fillStyle = k % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
      g.fillRect(hRand(k * 5) * s, hRand(k * 9) * s, 2, 2);
    }
  });
  const floorMap = make(128, 6.0, true, (g, s) => {
    g.fillStyle = '#1b1c1e'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 8) {
      g.fillStyle = '#252629'; g.fillRect(0, y, s, 4);
      g.fillStyle = 'rgba(130,118,98,0.10)'; g.fillRect(0, y + 4, s, 2);
    }
  });
  return (_twTex = {
    autoCanvas: canvasMap('#c7922c'),
    erkRoof: canvasMap('#aba393'),
    canvasBump,
    autoBody: enamelMap('#124420', 'rgba(85,155,105,0.07)'),
    seatMap,
    floorMap,
  });
}

// Patna's battery rickshaws come in red, dark red, blue, navy and green. A moving one gets its colour from `paint`, asked for
// once per vehicle; a parked one has no colour of its own in the batch and takes it from the spot where it stands.
const RICKSHAWS = [0x17479c, 0xa8161a, 0x640f14, 0x14244a, 0x155c33, 0xa8161a, 0x17479c, 0x640f14];
let rickshawCount = 0;
const rickshawPaint = { clone: () => new THREE.Color(RICKSHAWS[rickshawCount++ * 5 % RICKSHAWS.length]) };
function paintParkedRickshaws(material) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer);
    shader.uniforms.uRickshaws = { value: RICKSHAWS.map((c) => new THREE.Color(c)) };
    const parked = '#if defined(USE_INSTANCING) && !defined(USE_INSTANCING_COLOR)\n';
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + parked + 'uniform vec3 uRickshaws[8];\n#endif\nvarying vec3 vRickshaw;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${parked}vec2 stand = floor(instanceMatrix[3].xz * 2.);
        vRickshaw = uRickshaws[int(mod(stand.x * 3. + stand.y * 5., 8.))];
        #else
        vRickshaw = vec3(-1.);
        #endif`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRickshaw;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vRickshaw.x >= 0.) diffuseColor.rgb = vRickshaw;');
  };
  material.customProgramCacheKey = () => key + '|rickshaw';
}

const CAR_FIX = {
  // 'plastic' carries a baked seat-AO atlas whose UVs land on the roof and pillars as zebra stripes:
  // the real Creta has a gloss-black roof and pillars.
  Creta: { material_20: { map: null, color: new THREE.Color(0xd6dadc) }, plastic: { map: null, color: new THREE.Color(0x060607), roughness: 0.2, metalness: 0 } },
  // LOD wheel rubber exported metal 1 (the hi model is already fixed)
  // 11-14SG are the fog / indicator / repeater lamps: flat white diffuse reads as lit bulbs by day.
  Thar: { aiStandardSurface37SG: { color: new THREE.Color(0x6a0a08), roughness: 0.15 }, aiStandardSurface38SG: { metalness: 0, roughness: 0.85, metalnessMap: null, roughnessMap: null },
    ...Object.fromEntries([11, 12, 13, 14].map((n) => [`aiStandardSurface${n}SG`, { color: new THREE.Color(0xaeb2b4), roughness: 0.1, metalness: 0.65 }])) },
  // three-wheelers: authentic Patna forest-green & navy enamelled steel with heavy woven rexine canvas,
  // ribbed rubber mats, faux-leather seats and tarnished painted rims (no toy lime/yellow plastic)
  get Erick() {
    const t = threeWheelerTex();
    return {
      erk_body: { color: new THREE.Color(RICKSHAWS[0]), map: null, roughness: 0.26, metalness: 0.20, envMapIntensity: 0.88 },
      erk_roof: { color: new THREE.Color(0xffffff), map: t.erkRoof, bumpMap: t.canvasBump, bumpScale: 0.014, roughness: 0.88, metalness: 0, envMapIntensity: 0.30 },
      erk_seat: { color: new THREE.Color(0xffffff), map: t.seatMap, bumpMap: t.canvasBump, bumpScale: 0.008, roughness: 0.66, metalness: 0, envMapIntensity: 0.35 },
      erk_floor: { color: new THREE.Color(0xffffff), map: t.floorMap, roughness: 0.90, metalness: 0, envMapIntensity: 0.28 },
      erk_black: { color: new THREE.Color(0x171819), roughness: 0.86, metalness: 0, envMapIntensity: 0.30 },
      erk_tyre: { color: new THREE.Color(0x161617), roughness: 0.88, metalness: 0, envMapIntensity: 0.28 },
      erk_rim: { color: new THREE.Color(0x7c8084), roughness: 0.46, metalness: 0.52, envMapIntensity: 0.68 },
      erk_chrome: { color: new THREE.Color(0xb2b6ba), roughness: 0.24, metalness: 0.82, envMapIntensity: 0.92 },
    };
  },
};

// Cars that have a separate full-detail model in assets/models/cars/hi/
const HI = [...INDIAN_CARS, SCORPIO_S11, 'Thar', 'Roxx', 'Fortuner', 'Creta', 'Scorpio', 'Baleno', 'Swift', 'Innova', 'Alto', 'Ertiga', 'Brezza', 'Truck', 'Bus', 'Motorbike_02'];
// Real car materials: clear-coated paint on the biggest painted surface, proper tinted glass, env reflections.
const HI_GLASS = new THREE.MeshPhysicalMaterial({
  ...glassOptions, name: 'Vehicle glazing', clearcoat: 0.46, clearcoatRoughness: 0.06,
});
HI_GLASS.onBeforeCompile = glassPatch; HI_GLASS.customProgramCacheKey = () => 'car-glass-hi-3';
// Front panes are often a single outward-facing surface. The open leaf also
// exposes the cabin side of that same surface.
const DOOR_GLASS = GLASS.clone();
DOOR_GLASS.name = 'Front door glazing'; DOOR_GLASS.side = THREE.DoubleSide;
DOOR_GLASS.onBeforeCompile = glassPatch; DOOR_GLASS.customProgramCacheKey = GLASS.customProgramCacheKey;
const HI_DOOR_GLASS = HI_GLASS.clone();
HI_DOOR_GLASS.name = DOOR_GLASS.name; HI_DOOR_GLASS.side = THREE.DoubleSide;
HI_DOOR_GLASS.onBeforeCompile = glassPatch; HI_DOOR_GLASS.customProgramCacheKey = HI_GLASS.customProgramCacheKey;
const FORTUNER_GLASS = new THREE.MeshPhysicalMaterial({
  ...glassOptions, name: 'Fortuner laminated glass', color: 0x141b20, opacity: .42,
  roughness: .11, envMapIntensity: 1.2, clearcoat: .55, clearcoatRoughness: .09,
  side: THREE.DoubleSide,
});
FORTUNER_GLASS.onBeforeCompile = glassPatch;
FORTUNER_GLASS.customProgramCacheKey = () => 'fortuner-glazing-3';
const S11_GLASS = new THREE.MeshPhysicalMaterial({
  ...glassOptions, name: 'glass_tint', color: 0x0f1419, opacity: .92, roughness: .06, specularIntensity: .55,
  envMapIntensity: 1.6, clearcoat: .2, clearcoatRoughness: .04,
});
// Dark film from the street, an easy view out from the seats.
const filmPatch = (sh) => {
  glassPatch(sh);
  sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'if (!gl_FrontFacing) diffuseColor.a *= .5;\n#include <opaque_fragment>');
};
S11_GLASS.onBeforeCompile = filmPatch; S11_GLASS.customProgramCacheKey = () => 'car-glass-s11-3';
// Keep both sides of the hinged windows visible while matching the fixed panes.
const S11_DOOR_GLASS = S11_GLASS.clone();
S11_DOOR_GLASS.side = THREE.DoubleSide;
S11_DOOR_GLASS.onBeforeCompile = filmPatch;
S11_DOOR_GLASS.customProgramCacheKey = S11_GLASS.customProgramCacheKey;
// With the post chain on, a pane leaves in the alpha channel how much of the cabin shows through it, so the
// occlusion found on the seats and people behind is not laid over the reflection. Without the chain the
// canvas itself would turn see-through, so the usual blending stays. Call it before any car is built.
export function glassMarksAlpha() {
  for (const m of [GLASS, HI_GLASS, DOOR_GLASS, HI_DOOR_GLASS, FORTUNER_GLASS, S11_GLASS, S11_DOOR_GLASS])
    Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
}
// Some exports leave tread blocks in the body's rubber mesh along with
// the spare. Split by hub in model space before either LOD builds its batches.
function separateTread(root) {
  root.updateMatrixWorld(true);
  const hubs = new Map(), rubber = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    const key = vehiclePartName(o,root);
    if (/^wheel\d+$/.test(key)) {
      if (!hubs.has(key)) hubs.set(key,new THREE.Box3());
      hubs.get(key).expandByObject(o,true);
    } else if (/^(aiStandardSurface38SG|2020_Toyota_Fortuner_Legender_lambert9SG|Tire)$/.test(o.material.name)) rubber.push(o);
  });
  const wheels = [...hubs].map(([key,box]) => ({
    key, center:box.getCenter(new THREE.Vector3()),
    radius:(box.max.y-box.min.y)*.55, width:(box.max.x-box.min.x)*.5+.055,
  }));
  const p = new THREE.Vector3(), avg = new THREE.Vector3();
  for (const mesh of rubber) {
    const g = mesh.geometry, pos = g.attributes.position, index = g.index?.array;
    const groups = new Map();
    for (let i=0; i<(index?.length ?? pos.count); i+=3) {
      const a=index?.[i] ?? i, b=index?.[i+1] ?? i+1, c=index?.[i+2] ?? i+2;
      avg.fromBufferAttribute(pos,a).add(p.fromBufferAttribute(pos,b)).add(p.fromBufferAttribute(pos,c))
        .multiplyScalar(1/3).applyMatrix4(mesh.matrixWorld);
      const wheel = wheels.find(({center,width,radius}) => Math.abs(avg.x-center.x)<width &&
        Math.hypot(avg.y-center.y,avg.z-center.z)<radius);
      const key = wheel?.key || 'body';
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(a,b,c);
    }
    if (groups.size === 1 && groups.has('body')) continue;
    const part = g.clone();
    for (const [key,indices] of groups) {
      part.setIndex(indices);
      const copy = mesh.clone(false);
      copy.name = key+'_rubber';
      copy.geometry = part.toNonIndexed();
      mesh.parent.add(copy);
    }
    mesh.removeFromParent();
  }
}
// Two-tone alloys: the outermost plane of each wheel is the machined face.
function machineWheels(node, faces, swap) {
  if (!faces.length) return;
  node.updateMatrixWorld(true);
  const back = new THREE.Matrix4().copy(node.matrixWorld).invert(), edge = new Map(), box = new THREE.Box3();
  const place = faces.map(([o, wheel]) => {
    const m = new THREE.Matrix4().multiplyMatrices(back, o.matrixWorld);
    o.geometry.computeBoundingBox(); box.copy(o.geometry.boundingBox).applyMatrix4(m);
    edge.set(wheel, Math.max(edge.get(wheel) || 0, Math.abs(box.min.x), Math.abs(box.max.x)));
    return m;
  });
  faces.forEach(([o, wheel], i) => {
    const m = o.material, steel = /steel/i.test(m.name);
    if (!swap.has(m)) {
      const alloy = m.clone();
      alloy.color.setScalar(1); alloy.vertexColors = true; alloy.metalness = steel ? .7 : .92; alloy.roughness = steel ? .36 : .24;
      alloy.userData = { ...m.userData, real: true, alloy: true };
      swap.set(m, streetGloss(alloy));
    }
    o.geometry = machineWheel(o.geometry, place[i], edge.get(wheel), steel ? .7 : 1);
    o.material = swap.get(m);
  });
}
function polishCar(node, hi = false) {
  if (/^veh_(Thar|Roxx)$/.test(node.name) || (!hi && /^veh_(Fortuner|Truck)$/.test(node.name))) separateTread(node);
  const noPaint = /veh_(Auto|Erick|Truck|Bus)/.test(node.name);   // these keep their own livery
  // Known paint slots in the authored GLBs. Avoid scanning every triangle when a car streams in.
  const bodyPaint = /^(primary(?:\.\d+)?|carpaint|body_paint)$/i;
  const tharPaint = /^aiStandardSurface(?:1|2|3|21|33|37|43|44)SG$/;
  const importedPaint = /Legender_parts16SG$/;   // the Innova stays black: its only other lacquer is the strip in the shut lines
  const classic = node.name === 'veh_' + SCORPIO_S11;
  const thar = node.name === 'veh_Thar' || node.name === 'veh_Roxx';
  const swap = new Map(), faces = [], iron = {};
  node.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    repaintModelPlate(m);   // the scooter's and bus's authored plates carried fixed numbers
    for (const tex of [m.map, m.normalMap, m.roughnessMap]) {
      if (tex?.image?.width >= 256) tex.anisotropy = hi ? 8 : 4;
    }
    if (fortunerGlazing.test(m.name)) { o.material = FORTUNER_GLASS; return; }
    if (/^door_(driver|passenger)_glass_/.test(o.name) || (isGlass(m) && movingPart(o, node))) {
      o.material = classic ? S11_DOOR_GLASS : hi ? HI_DOOR_GLASS : DOOR_GLASS;
      return;
    }
    if (isGlass(m)) { o.material = classic ? S11_GLASS : hi ? HI_GLASS : GLASS; return; }
    if (classic) {
      m.userData.real = true;
      if (m.name === 'carpaint') {
        if (!m.userData.paint) roadPaint(m);   // the same lacquer as the other cars: it mirrors a street, not an open white sky
        m.userData.paint = true;
        m.envMapIntensity = 1.05;
      }
      if (m.transparent) { m.depthWrite = false; m.forceSinglePass = true; }
      return;
    }
    // The Dzire's sidewall texture is a white lettering mask: tyres read as toy wheels. Darken it to rubber.
    if (/^sidewall/i.test(m.name) && !m.userData.rubber) { m.userData.rubber = m.userData.real = true; m.color.setScalar(.11); m.roughness = .9; m.metalness = 0; }
    realMaterial(m);
    // Bare wheel faces came through as chalky white paint, brake discs as grey card.
    const wheel = vehiclePartName(o, node);
    if (/^wheel\d/.test(wheel) && !RUBBER.test(m.name) && !m.transparent) {
      // a caliper in body colour would go round with the wheel as a coloured patch
      if (bodyPaint.test(m.name)) { if (!swap.has(iron)) swap.set(iron, Object.assign(m.clone(), { color: new THREE.Color(.05, .05, .052), roughness: .5, metalness: .4 })); o.material = swap.get(iron); return; }
      if (m.map) streetGloss(m, true);
      else if (/brake|disk|disc/i.test(m.name)) { if (!swap.has(m)) swap.set(m, streetGloss(Object.assign(m.clone(), { metalness: .85, roughness: .34, color: new THREE.Color(.24, .235, .23) }))); o.material = swap.get(m); return; }
      else if ((Math.max(m.color.r, m.color.g, m.color.b) > .28 || /^veh_Innova$/.test(node.name) && /shader59$/.test(m.name) || /Legender_group43_polySurface1379SG$/.test(m.name)) && !/brake|cal/i.test(m.name)) { faces.push([o, wheel]); return; }
    }
    // The bowl behind a lens is vapour-coated, not beige card.
    if (/reflectorSG$|^reflector$/i.test(m.name) && !m.map && !/^wheel/.test(wheel) && m.metalness < .5) { m.metalness = .92; m.roughness = .16; m.color.setRGB(.78, .79, .81); }
    // Real-time transmission redraws the entire opaque world. Coloured lenses and
    // trim use their alpha, roughness and environment reflections in the driving view.
    if (m.transmission > 0) { m.transmission = 0; m.needsUpdate = true; }
    if (m.transparent) { m.depthWrite = false; m.forceSinglePass = true; }
    const threeWheelerPaint = /^(auto|erk)_body$/i.test(m.name);
    if ((!noPaint && (bodyPaint.test(m.name) || importedPaint.test(m.name) || (thar && tharPaint.test(m.name)))) || threeWheelerPaint) {
      if (!swap.has(m)) {
        const p = new THREE.MeshPhysicalMaterial({
          userData: { paint: true }, name: m.name, color: m.color, map: m.map,
          normalMap: m.normalMap, roughness: thar ? .38 : threeWheelerPaint ? .26 : THREE.MathUtils.clamp(m.roughness, .3, .42),
          // automotive paint: a dielectric base coat (light metallic flake) under a full, glass-smooth clear coat
          roughnessMap: m.roughnessMap, metalness: thar ? .03 : threeWheelerPaint ? .18 : .12, clearcoat: thar ? .81 : threeWheelerPaint ? .72 : 1,
          clearcoatRoughness: thar ? .115 : threeWheelerPaint ? .18 : .045, specularIntensity: thar ? .39 : .5, envMapIntensity: thar ? .81 : threeWheelerPaint ? .88 : 1, side: m.side,
        });
        if (/Legender_parts16SG$/.test(m.name)) p.color.setRGB(.86, .865, .87);
        if (thar && m.map) p.color.setRGB(.63, .73, .77);
        if (/^erk_body$/i.test(m.name)) paintParkedRickshaws(p);
        swap.set(m, threeWheelerPaint ? p : roadPaint(p));
      }
      o.material = swap.get(m);
    } else if (m.envMapIntensity !== undefined && !/^(auto|erk)_(canvas|roof|seat|floor|black|tyre)/i.test(m.name)) m.envMapIntensity = Math.max(m.envMapIntensity, 1);
    if (!m.transparent && !m.userData.paint && !INTERIOR_NAME.test(m.name + ' ' + o.name)) streetGloss(m);
  });
  machineWheels(node, faces, swap);
}
// Share original full-detail assets between player cars and nearby traffic.
const _hiLoading = {};
const highSource = (name) => ROOT + `assets/models/cars/hi/${name}.glb` + ({ Auto: '?v=7', ScorpioS11: '?v=3', M800: '?v=2', Omni: '?v=2', Eeco: '?v=2', Alto: '?v=2', Ertiga: '?v=2', Scorpio: '?v=2' }[name] || '');
export const hasHighModel = (name) => HI.includes(name);
export function loadHi(name) {
  if (!hasHighModel(name) || !A.veh[name]) return Promise.resolve();
  return _hiLoading[name] ||= finishHighModel(name, loader.loadAsync(highSource(name)));
}
async function finishHighModel(name, pending) {
  try {
    const g = await pending;
    const h = g.scene.getObjectByName('veh_' + name) || g.scene, fx = CAR_FIX[name] || {};
    h.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(h.matrixWorld).invert();
    h.traverse((o) => {
      if (!o.isMesh) return;
      if (fx[o.material.name]) Object.assign(o.material, fx[o.material.name]).userData.real = true;
      if (/^(Auto|Erick)$/.test(name) && !o.geometry.attributes.uv) {
        ensureBoxUV(o.geometry, new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      }
    });
    h.updateMatrixWorld(true);
    debadge(h, name, true);
    polishCar(h, true);
    fitRegistrations(h, name);
    dressIndianCar(h, name);
    mendTyres(h, name, vehiclePartName);
    if (name === 'Erick') { faceBenches(h); h.add(localTrim(name)); }
    fitLamps(h, name, vehiclePartName, A.veh[name].lift);
    lampPatches(h, name, vehiclePartName, A.veh[name].lift);
    A.veh[name].hi = h;
  } catch (e) { delete _hiLoading[name]; console.warn('hi', name, e); }
}
// The far version of each traffic car (tools/vehicles/bake-far.mjs): its own outline, painted in the same paint
// as the model seen close by, so a car does not change shape and colour as it drives up.
const FAR_TRIM = new THREE.MeshStandardMaterial({ name: 'Far vehicle trim', vertexColors: true, roughness: .5, metalness: .08 });
function fitFarModels(gltf) {
  for (const node of gltf.scene.children) {
    const vd = A.veh[node.name.replace(/^far_/, '')];
    if (!vd) continue;
    const parts = [];
    node.updateMatrixWorld(true);
    node.traverse((o) => {
      if (!o.isMesh) return;
      const painted = /_paint/.test(o.name), mat = painted ? vd.parts.find((part) => part.mat.userData.paint && !part.mat.map)?.mat : FAR_TRIM;
      if (!mat) return;
      // stored as small integers in a scaled node: plain metres from here on
      const geo = o.geometry.clone(), { position, normal } = geo.attributes, p = new THREE.Vector3(), count = position.count;
      const metres = new Float32Array(count * 3), facing = new Float32Array(count * 3), turn = new THREE.Matrix3().getNormalMatrix(o.matrixWorld);
      for (let i = 0; i < count; i++) {
        p.fromBufferAttribute(position, i).applyMatrix4(o.matrixWorld).toArray(metres, i * 3);
        p.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize().toArray(facing, i * 3);
      }
      geo.setAttribute('position', new THREE.BufferAttribute(metres, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(facing, 3));
      geo.boundingBox = geo.boundingSphere = null;
      parts.push({ geo, mat });
    });
    // the painted panels carry the instance colour: they come first, as in the near model
    parts.sort((a, b) => (b.mat !== FAR_TRIM) - (a.mat !== FAR_TRIM));
    vd.far = { parts, head: vd.head, tail: vd.tail, node: vd.node, lift: vd.lift, W: vd.W, H: vd.H, L: vd.L };
  }
}
async function loadVehicles(quality, requested) {
  const hero = requested && (CARS.includes(requested) || Object.values(VARIANTS).some(list => list.includes(requested))) ? requested : 'Fortuner';
  // Start the original player model alongside the base traffic pack. Its materials
  // are registered after the base model so both LODs still share the same variant.
  const pendingHero = !quality.low && hasHighModel(hero) ? loader.loadAsync(highSource(hero)) : null;
  pendingHero?.catch(() => {}); // The loader below owns fallback and reporting.
  const far = loader.loadAsync(ROOT + 'assets/models/cars/far.glb').catch((e) => console.warn('[vehicles] far models', e.message));

  const [g, carGroups] = await Promise.all([
    delivery.traffic ? loadModels(new URL('assets/models/', ROOT), ['traffic'], loader, delivery.traffic, true)
      .then(([traffic]) => traffic) : loader.loadAsync(ROOT + 'assets/models/traffic.glb'),
    Promise.all((delivery.cars || [{ ids: CARS }]).map(({ ids, pack }) =>
      loadModels(new URL('assets/models/cars/', ROOT), ids, loader, pack, true))),
  ]);
  startOrder.modelsIn();   // where they did not come packed
  for (const ch of g.scene.children) {
    const name = ch.name.replace(/^veh_/, '');
    // The bundled Defender is excluded from the playable fleet.
    if (name === 'SUV_03') continue;
    ch.traverse(o => { if (o.isMesh) printTrafficPlate(o.material); });
    uprightPlates(ch);
    if (name === 'Motorbike_03') dressUsedBike(ch);
    const clearCabin = /^(Hatchback_0[12]|Luxury_0[12]|EV_0[12]|SUV_04)$/.test(name) && glazeTrafficCar(ch);
    A.veh[name] = prepVehicle(ch);
    if (clearCabin) {
      const vehicle = A.veh[name];
      vehicle.clearCabin = trafficCabin(shellDoorProfile(name), vehicle.L, name === 'EV_01');
      vehicle.parts.push({ geo: vehicle.clearCabin.geometry, mat: vehicle.clearCabin.material });
    }

    A.veh[name].exteriorOnly = !clearCabin && /^(EV|Hatchback|Luxury|SUV)_/.test(name);
  }
  carGroups.flat().forEach((g, i) => {
    const node = g.scene.getObjectByName('veh_' + CARS[i]) || g.scene;
    debadge(node, CARS[i]);
    polishCar(node);
    fitRegistrations(node, CARS[i]);
    dressIndianCar(node, CARS[i]);
    tuckBoards(node);
    if (CARS[i] === 'Erick') faceBenches(node);
    mendTyres(node, CARS[i], vehiclePartName);
    const bolero = CARS[i] === 'Bolero' && glazeTrafficCar(node, true);
    if (bolero) {
      // Retain the authored hinges, grip anchors and wheel geometry.
      const placeholders = [];
      node.traverse(o => {
        if (o.isMesh && /^Bolero_(lining|seat|door_card)/.test(o.name)) placeholders.push(o);
      });
      for (const mesh of placeholders) mesh.removeFromParent();
    }
    const car = A.veh[CARS[i]] = prepVehicle(node, CAR_FIX[CARS[i]]);
    if (bolero || CARS[i] === 'Erick') {
      const trim = localTrim(CARS[i]);
      node.add(trim);
      car.parts.push({geo:trim.geometry,mat:trim.material});
      car.aux = lampPatches(node, CARS[i], vehiclePartName, car.lift, true);   // the trim carries lamps of its own
    }
    if (bolero) {
      car.cabinProfile = { body:.814, rear:-.145, front:.665, sill:.55, belt:1.18, roof:1.724, seat:.13 };
      car.clearCabin = trafficCabin(car.cabinProfile, car.L, false);
      car.parts.push({geo:car.clearCabin.geometry,mat:car.clearCabin.material});
    }
    fitIndianCabin(car, CARS[i]);
    if (CARS[i] === 'Fortuner') {
      car.trafficCabin = fortunerTrafficCabin();
      car.parts.push({geo:car.trafficCabin.geometry,mat:car.trafficCabin.material});
    }
    if (CARS[i] === SCORPIO_S11) A.veh[SCORPIO_S11].paint = Z_BLACK;
    if (CARS[i] === 'Erick') car.paint = rickshawPaint;
  });
  const distant = await far;
  if (distant) fitFarModels(distant);
  // Traffic and parking request the original meshes as they approach the camera.
  if (pendingHero) await (_hiLoading[hero] ||= finishHighModel(hero, pendingHero));
}

// ---------- people ----------
let castDownload = null, castPromise = null;
// The detailed people may take the link: called when nothing the start waits for is left to fetch.
export let releaseCast;
const linkFree = new Promise((go) => { releaseCast = go; });
// Adds the default pedestrian cast once its download finishes. Resolves with the number of rigs added (0 when
// the cast is unavailable or already part of the boot load).
// ready(list): called with the cast before anybody can be given one of its bodies; they join when it resolves.
export function streamPedestrians(ready = null) {
  if (castPromise) return castPromise;
  if (!castDownload || !A.templates) return (castPromise = Promise.resolve(0));
  return (castPromise = castDownload.then(async (list) => {
    if (!list.length) return 0;
    await ready?.(list);
    A.castBase = A.templates.length;   // after any district rigs registered meanwhile
    A.templates.push(...list);
    A.pedestrians = list;
    return list.length;
  }));
}

async function loadPeople() {
  const npcMode = new URLSearchParams(location.search).get('npc');
  const scans = npcMode === 'scans' ? loadScanReview(ROOT, loader, loadMotion) : [];
  const adults = npcMode === 'adults' ? loadPedestrianCast(ROOT, loader, loadMotion, { adults: true }) : [];
  const portraits = new THREE.TextureLoader().loadAsync(ROOT+'assets/pedestrians/faces.webp').then(map=>{
    map.colorSpace=THREE.SRGBColorSpace;
    map.flipY=false;
    map.anisotropy=4;
    return map;
  }).catch(()=>null);
  const group = !npcMode && isUnifiedCity(new URLSearchParams(location.search)) && delivery.adults?.patrol && delivery.pedestrians?.patrol ? 'street' : 'all';
  const fetchCast = () => Promise.all([
    loadPedestrianCast(ROOT, loader, loadMotion, { adults: true, group }),
    loadPedestrianCast(ROOT, loader, loadMotion, { group }),
    new THREE.TextureLoader().loadAsync(ROOT+'assets/pedestrians/adults/constable-face.webp').catch(()=>null),
    portraits,
  ]).then(([ad, ped, faceMap, atlas]) => {
    const cast = [...ad, ...ped];
    const source = ad.find(model => model.name === 'patna-clerk');
    if (source && faceMap) {
      faceMap.colorSpace=THREE.SRGBColorSpace;
      faceMap.flipY=false;
      faceMap.anisotropy=4;
      try { cast.push(checkpointOfficer(source, faceMap)); }
      catch (error) { console.warn('[pedestrians] checkpoint officer unavailable', error.message); }
    }
    for (const model of cast) applyPortrait(model,atlas);
    return cast;
  }).catch(error => {
    console.warn('[pedestrians] using the bundled base cast', error.message);
    return [];
  });
  // The default cast downloads alongside scene construction without holding it up; streamPedestrians()
  // adds it once it arrives. The review modes keep it in the boot load, ahead of their own casts.
  const later = !npcMode;
  const cast = npcMode === 'legacy' || later ? [] : fetchCast();
  // Give the starter vehicle, base actors, houses and map first use of the link: these twenty megabytes took it from files
  // the start stands waiting for. Detailed pedestrians download while the road and scenery are built.
  castDownload = later ? linkFree.then(() => startOrder.models).then(fetchCast) : null;
  const [motion, list, pedestrians, scanReview, adultReview, atlas] = await Promise.all([
    (delivery.crowd ? loadMotion(ROOT + 'assets/anims/' + delivery.crowd) : loadMotion())
      .catch(() => loadMotion()).catch(() => ({})),
    delivery.avatars ? loadModels(new URL('assets/models/crowd/', ROOT), [...AVATARS, HERO.name], loader, delivery.avatars, true) :
    Promise.all([...AVATARS, HERO.name].map(name => {
      const url=ROOT+`assets/models/crowd/${name}.glb` + (name === HERO.name ? "?v=atlas2" : "");
      return loader.loadAsync(url).catch(() => loader.loadAsync(url));
    })),
    cast,
    scans,
    adults, portraits,
  ]);
  if (group === 'street') {
    let pending, retryAt = 0;
    A.loadPatrol = () => {
      if (pending || performance.now() < retryAt) return pending;
      pending = Promise.all([
        streamPedestrians(),
        loadPedestrianCast(ROOT, loader, loadMotion, { adults: true, group:'patrol' }),
        loadPedestrianCast(ROOT, loader, loadMotion, { group:'patrol' }),
      ]).then(([, adults, others]) => {
        const rigs = [...adults, ...others];
        if (rigs.length !== delivery.adults.patrol.count + delivery.pedestrians.patrol.count) throw Error('Incomplete patrol roster');
        for (const rig of rigs) applyPortrait(rig, atlas);
        for (const rig of rigs) {
          // Districts can append rigs between the base cast and this group.
          rig.templateIndex = A.templates.length;
          A.templates.push(rig);
          A.pedestrians.push(rig);
        }
        A.patrolReady = true;
        return rigs.length;
      }).catch(error => {
        pending = null;
        retryAt = performance.now() + 15000;
        console.warn('[pedestrians] patrol streaming failed', error);
        return 0;
      });
      return pending;
    };
  }
  A.people = list.map(({scene: root}, i) => {
    const name = AVATARS[i] || HERO.name, own = motion[AVATARS[i] ? name : HERO.body];
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      mesh.castShadow = true; mesh.frustumCulled = false;
      if (mesh.material.map) mesh.material.map.anisotropy = 4;
      if (mesh.material.alphaTest > 0) mesh.material.alphaToCoverage = true;
      mesh.material.envMapIntensity = .7;
    });
    return { name, root, ...(own?.clips?.idle && own?.clips?.walk ? own : fallbackMotion(root)) };
  });
  secondSaree(A.people);
  for (const model of [...A.people,...adultReview]) applyPortrait(model,atlas);
  // the player: his own model on man_pattern's body and rig, so he moves with that template's baked clips
  A.hero = A.people.pop();
  A.pedestrians = pedestrians;
  A.scanReview = scanReview;
  A.adultReview = adultReview;
  // One registry for every rig the crowd pool can draw. Legacy indices come first, the pedestrian cast
  // starts at castBase, and districts append their own templates (the station coolie) at the end.
  A.castBase = A.people.length;
  A.templates = [...A.people, ...pedestrians, ...scanReview, ...adultReview];
}

// ---------- textures ----------
function pbrSet(name, anisotropy) {
  const set = {};
  for (const [k, suf] of [['map', 'diff'], ['nor', 'nor'], ['rough', 'rough']]) {
    // shared + reference counted; the GPU-compressed KTX2 twin when tools/assets/ktx2.mjs kept one
    // Some shaders bind only the colour or normal channels of a set.
    // Start the texture request when a material actually binds that channel.
    let handle;
    Object.defineProperty(set, k, { enumerable: true, get() {
      return handle ??= sharedTexture(ROOT + `assets/tex/${name}_${suf}.jpg`, { srgb: k === 'map', repeat: true, anisotropy });
    }});
  }
  return set;
}
function loadTextures(anisotropy, real) {
  A.tex.asphalt = pbrSet('asphalt_02', anisotropy);
  A.tex.pavers = pbrSet('concrete_pavers_02', anisotropy);
  if (!real) A.tex.brick = pbrSet('brick_pavement_02', anisotropy);
  A.tex.concrete = pbrSet('brushed_concrete', anisotropy);
  A.tex.sand = pbrSet('coast_sand_01', anisotropy);
  A.tex.grass = pbrSet('grass_ground', anisotropy);
  A.tex.wall = pbrSet('concrete_wall_001', anisotropy);
  A.tex.roadside = { waterNormal: waterNormal() };
  // [rx-road] photo-real road kit (Poly Haven CC0, assets/tex/road/): asphalt, macro wear, barrier concrete, median earth
  {
    const one = (f, srgb) => sharedTexture(ROOT + 'assets/tex/road/' + f + '.jpg', { srgb, repeat: true, anisotropy });
    A.tex.rx = {
      asphalt: pbrSet('road/asphalt_pit_lane', anisotropy),
      macro: { map: one('aerial_asphalt_01_diff', true), nor: one('aerial_asphalt_01_nor') },
      concrete: pbrSet('road/concrete_wall_008', anisotropy),
      soil: pbrSet('road/dry_ground_01', anisotropy),
    };
  }
  // [/rx-road]
  if (real) return;
  return Promise.all(['roadTexture', 'asphaltTexture', 'groundTexture', 'grassTexture', 'stoneTexture', 'map', 'emissive'].map(async name => {
    const texture = await tl.loadAsync(ROOT + 'assets/tex/roadside/' + name + '.png');
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, anisotropy);
    if (name !== 'waterNormal') texture.colorSpace = THREE.SRGBColorSpace;
    A.tex.roadside[name] = texture;
  }));
}
async function loadImpostor(name) {
  const key = 'impostors/' + name + '.png';
  const original = () => tl.loadAsync(ROOT + 'assets/tex/' + key);
  const packed = delivery.cards?.[key];
  const texture = await (packed ? tl.loadAsync(ROOT + 'assets/tex/' + packed).catch(original) : original());
  // The bake stores linear radiance, like the original render target.
  texture.colorSpace = THREE.LinearSRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 4;
  return texture;
}

// ---------- trees (Poly Haven tree_small_02, thinned) + impostor card ----------
async function loadTrees() {
  const [g, imp, bush] = await Promise.all([loader.loadAsync(ROOT + 'assets/models/tree-roadside.glb'), loadImpostor('tree'), loadImpostor('shrub')]);
  const tx = {};
  await Promise.all(['leaves_diff', 'leaves_alpha', 'branch_diff', 'diff'].map(async (f) => { tx[f] = await tl.loadAsync(ROOT + `assets/tex/trees/tree_a_${f}.jpg`); }));
  const T = (f, srgb = true) => { const t = tx[f]; t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
  const mats = {
    leaves: new THREE.MeshStandardMaterial({ map: T('leaves_diff'), alphaMap: T('leaves_alpha', false), alphaTest: .32, alphaToCoverage: true, side: THREE.DoubleSide, roughness: .94, color: 0xe1e1c8 }),
    branch: new THREE.MeshStandardMaterial({ map: T('branch_diff'), roughness: 0.95 }),
    trunk: new THREE.MeshStandardMaterial({ map: T('diff'), roughness: 0.95 }),
  };
  mats.branch.map.repeat.set(3, 0.6);
  const parts = [];
  g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    if (!o.isMesh) return;
    const key = /leaves/.test(o.material.name) ? 'leaves' : /branch/.test(o.material.name) ? 'branch' : 'trunk';
    const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
    parts.push({ geo, mat: mats[key], key });
  });
  const box = new THREE.Box3(); for (const p of parts) { p.geo.computeBoundingBox(); box.union(p.geo.boundingBox); }
  const size = box.getSize(new THREE.Vector3());
  const half = Math.max(size.x, size.z, size.y) / 2 * 1.02;
  A.tree = { parts, size, half, cy: size.y / 2, imp, bush };
}

export function loadPatnaModule(name) {
  return generated.loadAsync(ROOT + `assets/generated/${name}.glb`).then((asset) => asset.scene);
}

// The city's builder needs these long before the vehicles are unpacked.
let roadBarriers;
export const loadRoadBarriers = () => roadBarriers ||= loader.loadAsync(ROOT + 'assets/models/road/JerseyBarrier.glb').then(({ scene }) => {
  A.roadBarriers = {
    yellowBlack: scene.getObjectByName('JerseyBarrier_YellowBlack'),
    whiteBlack: scene.getObjectByName('JerseyBarrier_WhiteBlack'),
  };
  if (!A.roadBarriers.yellowBlack || !A.roadBarriers.whiteBlack) throw new Error('JerseyBarrier.glb is missing a paint variant');
});
const NOBODY = new THREE.MeshBasicMaterial({ name: 'rider room', visible: false });
async function loadStreetKit(people) {
  const sources = new Map();
  for (const {model} of Object.values(bikes)) {
    if (!model || sources.has(model)) continue;
    sources.set(model, loader.loadAsync(ROOT + 'assets/models/bikes/' + model + '.glb')
      .then(g => g.scene).catch(error => { console.warn('Bike fallback', model, error); return null; }));
  }
  const codes = [];   // the procedural Nexon/Activa/Bullet looked like toys: traffic uses the real models
  const [meshes] = await Promise.all([
    Promise.all(['thela', ...codes].map(name => loadPatnaModule('runtime/' + name))),
    loadRoadBarriers(),
    people,
  ]);
  const maps = new Map();
  const unused = new Set();
  for (const root of meshes) root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    for (const slot of ['map','roughnessMap','normalMap','metalnessMap']) {
      const tex = mesh.material[slot];
      if (!tex?.name?.startsWith('GangaPath_')) continue;
      const key = tex.name + ':' + tex.colorSpace;
      const shared = maps.get(key);
      if (!shared) maps.set(key, tex);
      else if (shared !== tex) { unused.add(tex); mesh.material[slot] = shared; }
    }
  });
  for (const tex of unused) tex.dispose();
  A.thela = meshes[0];
  const { bakePose } = await import('../people/people.js');
  for (const [id, fit] of Object.entries(bikes)) {
    // An unseen block as tall as somebody in the saddle: a bike takes up the room it takes with its rider.
    const rider = [{ geo: new THREE.BoxGeometry(.4, fit.top - .8, .4).translate(0, (fit.top + .8) / 2 - fit.hip, 0), mat: NOBODY }];
    const source = await sources.get(fit.model);
    const make = far => source ? roadBike(source, rider, id, far) : commuterBike(rider, id, far);
    const vehicle = prepVehicle(make(true));
    vehicle.closeBike = () => {
      if (!vehicle.bikeNode) { vehicle.bikeNode = make(false); fitLamps(vehicle.bikeNode, id, vehiclePartName, vehicle.lift); }
      return vehicle.bikeNode;
    };
    A.veh[id] = vehicle;
  }
  for (const [i, name] of codes.entries()) {
    const node = meshes[i + 1].getObjectByName('veh_' + name);
    if (name !== 'Nexon') {
      for (const { geo, mat } of bakePose(A.people[i + 2], 'ride')) {
        geo.scale(0.88, 0.88, 0.88).translate(0, name === 'Activa' ? 0.84 : 0.935, -0.25);
        const rider = new THREE.Mesh(geo, mat);
        rider.name = 'rider_' + name; node.add(rider);
      }
    }
    A.veh[name] = prepVehicle(node);
  }
}

const RIDER_ROOM = new THREE.Box3(new THREE.Vector3(-.327, .305, -.385), new THREE.Vector3(.327, 1.66, .295));
function withoutRider(geometry) {
  const { position } = geometry.attributes, index = geometry.index?.array || Array.from({ length: position.count }, (_, i) => i);
  const spots = new Map(), parent = [], p = new THREE.Vector3(), boxes = new Map(), keep = [];
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const spot = Array.from(index, (i) => {
    const key = p.fromBufferAttribute(position, i).toArray().map((v) => Math.round(v * 1000)).join();
    if (!spots.has(key)) { spots.set(key, parent.length); parent.push(parent.length); }
    return spots.get(key);
  });
  for (let i = 0; i < spot.length; i += 3) for (const j of [1, 2]) parent[find(spot[i])] = find(spot[i + j]);
  spot.forEach((s, i) => { const k = find(s); (boxes.get(k) || boxes.set(k, new THREE.Box3()).get(k)).expandByPoint(p.fromBufferAttribute(position, index[i])); });
  for (let i = 0; i < spot.length; i += 3) if (!RIDER_ROOM.containsBox(boxes.get(find(spot[i])))) keep.push(index[i], index[i + 1], index[i + 2]);
  const bare = geometry.clone().setIndex(keep);
  bare.boundingBox = bare.boundingSphere = null;
  return bare;
}

export async function loadAll(renderer, quality = { high: true }, hero, real = false) {
  initAssetCache(renderer);
  A.renderer = renderer;
  initPBRTextures(renderer, quality);
  const roadside = loadTextures(Math.min(renderer.capabilities.getMaxAnisotropy(), quality.high ? 16 : quality.low ? 4 : 8), real);
  progress('Loading Patna');
  const people = loadPeople();
  const shadows = loader.loadAsync(ROOT + 'assets/models/traffic-shadows.glb?v=10').then(({ scene }) => {
    A.shadows = new Map();
    scene.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const nm = mesh.name.startsWith('shadow_') ? mesh.name : mesh.parent?.name?.startsWith('shadow_') ? mesh.parent.name : '';
      if (nm) A.shadows.set(nm.slice(7), mesh.geometry);
    });
    // Two of these outlines had the old modelled riders in them. The scooter's comes off in whole pieces; the other
    // bike is one skin with its rider and casts the shadow of its own panels, like the road bikes.
    if (A.shadows.has('Motorbike_02')) A.shadows.set('Motorbike_02', withoutRider(A.shadows.get('Motorbike_02')));
    A.shadows.delete('Motorbike_03');
    if (!A.shadows.has('Motorbike_02') && A.shadows.has('Activa')) A.shadows.set('Motorbike_02', A.shadows.get('Activa'));
    if (!A.shadows.has('Roxx') && A.shadows.has('Thar')) A.shadows.set('Roxx', A.shadows.get('Thar'));
    if (!A.shadows.has(SCORPIO_S11) && A.shadows.has('Scorpio')) A.shadows.set(SCORPIO_S11, A.shadows.get('Scorpio'));
  });
  await Promise.all([roadside, loadVehicles(quality, hero), loadTrees(), loadStreetKit(people), shadows, loadRoadFonts() /* rx-road */, retryLoad(() => loadFacadePBR(quality)) /* rx-houses */]);
  progress('Unpacking models');
  return A;
}

// [rx-road] highway sign typefaces (OFL): Noto Sans Devanagari and Overpass (a Highway Gothic revival)
let roadFonts;
export const loadRoadFonts = () => roadFonts ||= fetchRoadFonts();
async function fetchRoadFonts() {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return;
  const faces = [['RXDeva', 'NotoSansDevanagari.ttf'], ['RXHwy', 'Overpass.ttf']];
  await Promise.all(faces.map(async ([family, file]) => {
    // Use the same idle timeout and alternate host as the road data.
    const packed = delivery.fonts?.[file];
    for (const name of packed ? [packed, file] : [file]) {
      try {
        const response = await fetch(ROOT + 'assets/fonts/' + name);
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const face = new FontFace(family, await response.arrayBuffer(), { weight: '100 900' });
        document.fonts.add(await face.load());
        return;
      } catch (error) {
        if (name === file) console.warn('font', file, error.message);
      }
    }
  }));
}

// ---------- helpers ----------
// Pick a variant name for a vehicle type.
export function variantFor(type, r) { const l = VARIANTS[type]; return l[(r * l.length) | 0]; }

// Project a PBR texture set onto a material in world XZ (top-down), multiplying the existing colour.
// Works for any mostly-horizontal surface without needing UVs at the right scale.
// k: how strongly the detail colour replaces the base (0 keep base, 1 detail only).
export function pbrTop(mat, set, scale, { k = 0.6, nor = 1, rough = 1, tint = 1, wall = false, asphalt = false, last = '' } = {}) {
  const u = { uPD: { value: set.map }, uPN: { value: set.nor }, uPR: { value: set.rough }, uPS: { value: 1 / scale }, uPK: { value: k }, uPNs: { value: nor }, uPRs: { value: rough }, uPT: { value: tint } };
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPW; varying vec3 vWN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal); vPW = (modelMatrix * vec4(transformed, 1.0)).xyz;\n#ifdef USE_INSTANCING\nvPW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n#endif');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPW; varying vec3 vWN; uniform sampler2D uPD, uPN, uPR; uniform float uPS, uPK, uPNs, uPRs, uPT;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 pUV = ${wall ? '(abs(vWN.x) > abs(vWN.z) ? vPW.zy : vPW.xy) * uPS' : 'vPW.xz * uPS'};
        // two scales blended to hide tiling
        vec3 pd = mix(texture2D(uPD, pUV).rgb, texture2D(uPD, pUV * 0.27 + 0.31).rgb, 0.35);
        ${asphalt ? `
        float paint = smoothstep(.13,.48,max(diffuseColor.r, diffuseColor.g));
        float wear = clamp(dot(diffuseColor.rgb,vec3(.27,.58,.15)) * 8.5 + .43,.58,1.04);
        float broad = .97 + .045 * sin(vPW.z * .083 + vPW.x * .9) * sin(vPW.z * .027);
        vec3 surface = mix(pd * .58,vec3(.046,.045,.042),.42) * wear * broad;
        diffuseColor.rgb = mix(surface, diffuseColor.rgb * (.62 + .28 * pd.g), paint);`
        : 'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * pd * uPT * 2.2, uPK);'}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, texture2D(uPR, pUV).g, uPRs);`)
      .replace('#include <normal_fragment_maps>', wall ? '#include <normal_fragment_maps>' : `#include <normal_fragment_maps>
        { vec3 tn = texture2D(uPN, pUV).xyz * 2.0 - 1.0;
          vec3 wn = normalize(vec3(tn.x * uPNs, 1.0, -tn.y * uPNs));
          vec3 vn = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
          normal = normalize(normal + (vn - normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz))); }`);
    if (last) sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n' + last);
  };
  const key = mat.customProgramCacheKey?.() || '';
  mat.customProgramCacheKey = () => key + '|pbrTop' + (wall ? 'W' : asphalt ? 'road' : '') + (last ? '|' + last : '');
  return mat;
}
