import { plateBatch, vehiclePlate } from './registration.js';
import { LanePath, bridgeRoutes } from './lane-paths.js';
import { stepWreck } from './wreck-motion.js';
import { lyingAt, standUp } from './fallen-bike.js';
import { ObstacleGrid } from '../core/obstacle-grid.js';
import { releaseCrash } from './rigid-body.js';
import { repair, syncDents } from './damage.js';
import { limitAcceleration, suspension } from '../sim/handling.js';
import { lanePortals } from '../sim/portals.js';
import { resolveVehicles, loose } from './vehicle-contact.js';
import { copyFinish } from '../vehicles/finish.js';
import * as THREE from 'three';
import { WET } from '../env/wet.js';
import { turn } from '../core/interp.js';
import * as C from '../core/config.js';
import { TYPES } from './vehicles.js';
import { rng } from '../core/geo.js';
import { A, TYRE_LIFT, variantFor, occupants, loadHi, hasHighModel, tyrePatch } from '../core/assets.js';
import { PlayerVehicle } from '../gameplay/player.js';
import { boxesOverlap, circleOBB, sameLevel, vehicleBox } from '../core/collision.js';
import { vehicle } from './vehicle.js';
import { contactMaterial, vehicleCaster } from './vehicle-shadows.js';
import { SeatCrew } from './seat-crew.js';
import { lampLensMat, auxLampMat, beamMaterial, beamGeometry, beamSize, lampLevels, packLamps, tailPoolTexture, INDICATOR } from './vehicle-lamps.js';

const R = rng(77 ^ (Number(new URLSearchParams(globalThis.location?.search).get('simSeed')) >>> 0));
const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const CELL = 24;
const CELL_STRIDE = 4096;
const DISTANT = {
  hatch: 'Hatchback_01', sedan: 'Hatchback_03', suv: 'SUV_02',
  auto: 'Rickshaw_01', bus: 'Bus_01', truck: 'Truck_01',
};
// ---- traffic behaviour tuning ----
const SIM_MID = 120, SIM_FAR = 300;   // sim14: m from the player past which out-of-view cars run every 2nd / 4th frame
const LOOK = 45;            // how far ahead (m) a driver watches junction conflicts
const ZONE_D = 2.8;         // two lane paths closer than this share a merge / crossing zone
const ENTRY_YIELD = 8;      // entering the chowk: give way unless this far (m) ahead of ring traffic
const STUCK_GHOST = 9;      // s stopped behind a junction conflict (not a lane queue) in view -> nudge through
const BLINK_HZ = 1.5;
// Metres of precedence somebody has gained by waiting. After a while it is simply whoever has stood there longest:
// a stream that never broke off kept the side street standing for minutes.
const patience = (v) => Math.min(12, v.wait * 2.5) + Math.min(45, Math.max(0, v.wait - 12) * .6);
const keyAt = (x, z) => Math.floor(x / CELL) * CELL_STRIDE + Math.floor(z / CELL);

const ZONE_CELL = 4, cellKey = (x, z) => Math.floor(x / ZONE_CELL) * 100003 + Math.floor(z / ZONE_CELL);
// Which stretches of which lanes lie in which 4 m cell, for buildZones. The mapped lanes have two million samples, but
// they pass through a cell eight or so at a time: a stretch is `lane`, its samples `a` to `b` and the box round them.
// Cells are numbered as they come. inCell lists the stretches of one from from[cell] up to end[cell], by lane, then sample.
function laneCells(P) {
  const first = new Int32Array(P.length + 1), lane = [], a = [], b = [], keys = [], box = [];
  P.forEach(({ x, z, n }, i) => {
    first[i] = a.length;
    let key = NaN, x0 = 0, x1 = 0, z0 = 0, z1 = 0;
    for (let k = 0; k < n; k++) {
      const u = x[k], v = z[k], at = cellKey(u, v);
      if (at !== key) {
        if (k) { b.push(k - 1); box.push(x0, x1, z0, z1); }
        key = at; keys.push(at); lane.push(i); a.push(k); x0 = x1 = u; z0 = z1 = v;
      } else { if (u < x0) x0 = u; else if (u > x1) x1 = u; if (v < z0) z0 = v; else if (v > z1) z1 = v; }
    }
    if (n) { b.push(n - 1); box.push(x0, x1, z0, z1); }
  });
  const count = first[P.length] = a.length, cellOf = new Int32Array(count), names = [];
  // key -> cell in a flat hash table: a Map answers for the neighbours of every cell several times slower
  const size = 1 << Math.ceil(Math.log2(count + 1)) + 1, slots = new Int32Array(size).fill(-1);
  const slotOf = (key) => { let s = key & size - 1; while (slots[s] >= 0 && names[slots[s]] !== key) s = s + 1 & size - 1; return s; };
  for (let s = 0; s < count; s++) { const slot = slotOf(keys[s]); if (slots[slot] < 0) { slots[slot] = names.length; names.push(keys[s]); } cellOf[s] = slots[slot]; }
  const cells = names.length, from = new Int32Array(cells), end = new Int32Array(cells), inCell = new Int32Array(count), around = new Int32Array(cells * 9);
  for (let s = 0; s < count; s++) end[cellOf[s]]++;
  for (let c = 0, sum = 0; c < cells; c++) { from[c] = sum; sum += end[c]; end[c] = from[c]; }
  for (let s = 0; s < count; s++) inCell[end[cellOf[s]]++] = s;
  for (let c = 0, q = 0; c < cells; c++) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) around[q++] = dx || dz ? slots[slotOf(names[c] + dx * 100003 + dz)] : c;
  // the same as maps, for the few questions of lanePortals
  const stretches = (key) => { const c = slots[slotOf(key)]; return c < 0 ? [] : [...inCell.subarray(from[c], end[c])]; };
  const owners = { get: (key) => [...new Set(stretches(key).map((s) => lane[s]))] };
  const hashes = P.map((_, i) => ({ get: (key) => stretches(key).flatMap((s) => lane[s] === i ? Array.from({ length: b[s] - a[s] + 1 }, (_, k) => a[s] + k) : []) }));
  return { first, lane, a, b, box, cellOf, from, end, inCell, around, owners, hashes };
}

// Weights per lane in percent (0 = fast lane, 2 = the bridges); no buses or heavy trucks (user's call), 'truck' is the
// Tata Ace loader. The city's streets borrow from this pool and are half autos and e-rickshaws, so it holds more of
// them than the river road shows: see densFor. Counted shares per road: traffic-mix.js.
const MIX = [
  { hatch: 17, sedan: 18, suv: 16, bike: 42, auto: 3, erick: 1, truck: 3 },
  { hatch: 5, sedan: 4, suv: 2, bike: 40, auto: 25, erick: 21, truck: 3 },
  { hatch: 12, sedan: 14, suv: 12, bike: 46, auto: 8, erick: 3, truck: 5 },
];
const THREE_POOL = .26, THREE_RIVER = .11;   // three-wheelers: share of the pool, share on the river road
function pickType(lane) {
  const m = MIX[lane]; let tot = 0; for (const k in m) tot += m[k];
  let r = R() * tot; for (const k in m) { r -= m[k]; if (r <= 0) return k; } return 'hatch';
}
const DES = { hatch: [13, 18], sedan: [14, 19], suv: [14, 19], bike: [12, 17], auto: [8, 10.5], erick: [5, 6.4], bus: [10, 12.5], truck: [9, 12] };

// Indian road colour mix: mostly white and silver, then grey, black, red, blue, brown
const PAINTS = [[0xf4f4f2, 34], [0xe9e7e0, 8], [0xb9bcbf, 16], [0x7b7f84, 10], [0x15161a, 9], [0x9e1414, 8], [0x1c3f8a, 6], [0x5a4535, 4], [0x8a7a5e, 3], [0x2f4a3a, 2]];
const PAINT_SUM = PAINTS.reduce((a, p) => a + p[1], 0);
function paintColor(list = PAINTS, sum = PAINT_SUM) { let r = R() * sum; for (const [c, w] of list) { if ((r -= w) <= 0) return new THREE.Color(c); } return new THREE.Color(0xffffff); }
// Scooter colours seen in Patna traffic: pearl white, matte grey, black, red, blue, then wine red and silver
const SCOOTER_PAINTS = [[0xe9e8e3, 22], [0x5d6064, 18], [0x121315, 16], [0xb3121a, 14], [0x1d3f8f, 12], [0x5e1220, 8], [0xa7abaf, 10]];
const SCOOTER_SUM = SCOOTER_PAINTS.reduce((a, p) => a + p[1], 0);

// Wheel material for instanced traffic: each vertex knows its hub (wc.xyz, wc.w = front flag, -1 = static);
// per instance wspin = (roll angle, steer angle, dive, lean). Rolls about the axle, then front wheels steer about Y.
// Dive and lean are what the springs do to the body: taken back out here, so the tyres stay on the road.
const _wheelMats = new Map();
function wheelMat(src) {
  if (_wheelMats.has(src)) return _wheelMats.get(src);
  const m = src.clone();
  m.onBeforeCompile = (sh, renderer) => {
    src.onBeforeCompile(sh, renderer);
    tyrePatch(sh);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 wspin;
mat3 wrX(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 wrY(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 wrZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
mat3 wR = mat3(1.); if (wc.w >= 0.) wR = (wc.w > .5 ? wrY(wspin.y) : mat3(1.)) * wrX(wspin.x);
mat3 wB = wc.w >= 0. ? wrZ(-wspin.w) * wrX(-wspin.z) : mat3(1.);
objectNormal = wB * wR * objectNormal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
if (wc.w >= 0.) transformed = wR * (transformed - wc.xyz) + wc.xyz;
transformed = wB * transformed;`);
  };
  m.customProgramCacheKey = () => 'wheel-' + (src.customProgramCacheKey?.() || '');
  _wheelMats.set(src, m); return m;
}

const BEAMS = {};

export class Traffic {
  constructor(scene, perLane = 34, quality = {}, parking = [], mapped = false) {
    this.quality = quality;
    this.scene = scene;
    this.parking = parking.filter((v) => v.variant);
    this.details = new Map();
    this.detailPool = new Map();
    this.detailLoads = new Set();
    this.nextDetailScan = 0; this.age = 0;

    this.cells = new Map();
    this.paths = C.LANE_X.map((lx, i) => new LanePath(lx, C.RING_R[i]));
    const nRing = this.paths.length;
    this.paths.push(...bridgeRoutes());
    this.vehicles = [];
    this.smoking = new Set();
    const byVar = {};
    for (let lane = 0; lane < this.paths.length; lane++) {
      const p = this.paths[lane], br = lane >= nRing, n = br ? Math.round(p.len / 105 * Math.min(1, perLane / 48)) : perLane + (perLane ? lane * 8 : 0);
      // Real traffic comes in bunches behind slow vehicles and signals with empty road between:
      // most cars join a random platoon, the rest are spread out.
      const platoons = Array.from({ length: Math.max(1, Math.round(n / 7)) }, () => [R() * p.len, 18 + R() * 70]);
      const spawnS = () => {
        if (R() < 0.3) return R() * p.len;
        const [c, w] = platoons[(R() * platoons.length) | 0];
        return p.wrap(c + (R() + R() + R() - 1.5) * w);
      };
      for (let i = 0; i < n; i++) {
        const kind = pickType(br ? 2 : lane), type = kind === 'erick' ? 'auto' : kind, d = DES[kind], u = R();
        const variant = kind === 'erick' ? 'Erick' : kind === 'auto' ? 'Auto' : variantFor(type, u), vd = A.veh[variant];
        const v = vehicle({
          type, variant, lane, s: spawnS(), speed: 0, des: d[0] + R() * (d[1] - d[0]),
          x: 0, z: 0, y: 0, pitch: 0, yaw: 0, lat: 0, latOff: br ? (type === 'bike' || type === 'auto' ? 0.6 + R() * 0.8 : (R() - 0.5) * 0.4) : lane === 1 && (type === 'auto' || type === 'bike') ? (kind === 'erick' ? 1.1 + R() * .9 : 0.4 + R() * 1.6) : (type === 'bike' ? (R() - 0.5) * 1.6 : (R() - 0.5) * 0.3),
          braking: false, active: true, cool: R() * 5, gap: 99, dims: { L: vd.L, W: vd.W, H: vd.H }, respawn: 0,
          skirt: 0, skirtTo: 0, skirtEnd: 0, skirtLane: -1, skirtFor: null, skirtAt: 0, backT: 0, backAt: 0, refused: -9, refusedBy: null, ringAt: 0,
          onward: null, onwardFrom: null, wayAt: 0, turnProgress: 0, turnEdge: null, pers: undefined, ph: 0, latBase: undefined, wAmp: 0,
          boxed: null, stillAt: 0, stillX: 0, stillZ: 0, passing: null, yieldTo: null, yieldAt: 0, yieldX: 0, yieldZ: 0, lastPass: null, cornerFor: null, cornerAt: -9, leaving: null, turnAside: 0, asideSide: 0, asideUntil: -9, giveUntil: -9, backLeft: 0, roomLane: -1, roomTimer: 0, roomL: Infinity, roomR: Infinity, turnLean: 0, dive: 0,
          id: this.vehicles.length, rank: R(), wait: 0, indic: R() < 0.62, sig: 0, stuck: 0, ghost: 0, filt: 0, filtT: 0, filtSide: 0, filtFor: null,
          steer: 0, kp: 0, accel: 0, roll: 0, rollRate: 0, lateralG: 0, distance: 0, simDt: 0, simLag: 0,
          wasX: 0, wasY: 0, wasZ: 0, wasYaw: 0, wasPitch: 0, wasRoll: 0, wasRot: 0,
        });
        v.speed = v.des * 0.8;
        v.seats = occupants(variant, type, vd, this.vehicles.length);
        v.rider = v.pillion = v.crew = null;   // who is on a bike: two-up.js
        v.lift = vd.lift;
        (byVar[variant] ||= []).push(v);
        this.vehicles.push(v);
      }
    }
    // Platoons can drop two vehicles on the same spot: push each one back to a real following gap.
    for (let lane = 0; lane < this.paths.length; lane++) {
      const p = this.paths[lane], list = this.vehicles.filter((v) => v.lane === lane).sort((a, b) => a.s - b.s);
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1], b = list[i], gap = (a.dims.L + b.dims.L) / 2 + 2.5 + R() * 6;
        if (b.s - a.s < gap) b.s = a.s + gap;
      }
      for (const v of list) v.s = v.s > p.len && p.wrap(p.len + 1) === p.len ? R() * p.len : p.wrap(v.s);   // open bridge routes clamp: don't stack cars at the end
    }
    for (const v of this.parking) {
      if (v.obb) v.obb.parkedCar = true;
      v.seats = []; v.active = true; v.lift = A.veh[v.variant].lift;
      (byVar[v.variant] ||= []).push(v);
    }
    this.units = new Set(); this.unitsAfar = new Map();   // patrols and ambulances, and their far batches
    this.groups = [];
    // everybody on and in the vehicles: two-up.js and seat-crew.js
    this.crew = new SeatCrew(scene, this.vehicles.filter((v) => v.type === 'bike').length, this.vehicles.reduce((n, v) => n + v.seats.length, 0), quality);
    this.crew.traffic = this;
    // lights4: lamp lenses look like lenses by day and glow from their own surface (per-instance emissive)
    this.headMat = lampLensMat(false, true);
    this.tailMat = lampLensMat(true, true);
    this.auxMat = auxLampMat(true);
    const farGroups = new Map();
    for (const [variant, list] of Object.entries(byVar)) {
      const vd = A.veh[variant];
      const near = this.batch(scene, vd, list.length, true);
      list.forEach((v) => {
        vehiclePlate(v);
        if (v.type === 'bike' && !v.parked) this.crew.cast(v);
        v.renderNear = near;
        v.pcol = vd.paint ? vd.paint.clone() : v.type === 'bike' ? paintColor(SCOOTER_PAINTS, SCOOTER_SUM) : paintColor();
        v.wr = vd.parts.find((q) => q.r)?.r || 0.32;
        v.wrot = 0;
        const distant = !v.parked && (vd.far || A.veh[DISTANT[v.type]]);
        if (!distant) return;
        if (!farGroups.has(distant)) farGroups.set(distant, []);
        farGroups.get(distant).push(v);
        v.farScale = [v.dims.W / distant.W, v.dims.H / distant.H, v.dims.L / distant.L];
        v.farLift = distant.lift * v.farScale[1];
      });
    }
    for (const [vd, list] of farGroups) {
      const far = this.batch(scene, vd, list.length, false);
      for (const v of list) v.renderFar = far;
    }
    // headlight beams on the road
    // low-beam pools that brighten the road under them, faded per car with distance
    this.beamMat = beamMaterial();
    this.beams = new THREE.InstancedMesh(beamGeometry(), this.beamMat, this.vehicles.length);
    this.beams.setColorAt(0, new THREE.Color(0));
    const contactGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const contactMat = contactMaterial();
    this.contacts = new THREE.InstancedMesh(contactGeo, contactMat, this.vehicles.length + this.parking.length);
    const trailGeo = new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2).translate(0,0,-.5);
    const trailMat = new THREE.MeshBasicMaterial({ map:tailPoolTexture(),color:new THREE.Color(0xf73722).multiplyScalar(.24),
      blending:THREE.AdditiveBlending,transparent:true,depthWrite:false,opacity:1 });
    this.trails = new THREE.InstancedMesh(trailGeo,trailMat,this.vehicles.length);
    this.trails.setColorAt(0, new THREE.Color());
    this.trails.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.trails.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.trails.frustumCulled = false; this.trails.renderOrder = 4; this.trails.userData.noReflect = true; scene.add(this.trails);
    // Drawn over the pools of light on the road: what a neighbour's lamps throw is dark under a car too.
    this.contacts.renderOrder = 5;
    this.contacts.frustumCulled = false; this.contacts.count = 0; this.contacts.userData.noReflect = true;
    this.contacts.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.contacts);
    this.beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.beams.frustumCulled = false; this.beams.renderOrder = 4; this.beams.userData.noReflect = true;
    scene.add(this.beams);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3(1, 1, 1);
    this._o = {};
    this._carTransform = new THREE.Matrix4();
    this._color = new THREE.Color();
    this.night = 1;
    this.dens = 1;
    this.stats = { watchdog: 0, ghost: 0, dormant: 0, zones: 0 };
    this.byLane = this.paths.map(() => []);
    if (!mapped) this.buildZones();
    // indicators, fog and reverse lamps are lenses on each model (group.aux, src/vehicles/vehicle-lamps.js)
    for (const v of this.vehicles) {
      v.active = false;
      if (!mapped) this.tryRespawn(v, null, []);
    }
  }

  batch(scene, vd, capacity, detailed) {
    const parts = [], paint = [], wheels = [], registrations = [];
    const add = (geo, mat) => {
      const mesh = new THREE.InstancedMesh(geo, mat, capacity);
      mesh.frustumCulled = false; mesh.count = 0; mesh.matrixAutoUpdate = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      // Every part uses the same vehicle slot. Upload its transform once,
      // keeping wheel spin, paint and light colours in separate attributes.
      // Casters have a different slot order and retain a private buffer.
      if (parts.length) mesh.instanceMatrix = parts[0].instanceMatrix;
      parts.push(mesh);
      return mesh;
    };
    for (const part of vd.parts) {
      let geo = part.geo, mat = part.mat;
      const tint = mat.userData.paint && !mat.map;
      if (tint) { mat = copyFinish(mat); mat.color.set(0xffffff); }
      if (part.wheel && geo.attributes.wc) {
        geo = geo.clone();
        geo.setAttribute('wspin', wheels[0]?.geometry.attributes.wspin ?? new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage));
        mat = wheelMat(mat);
      }
      const mesh = add(geo, mat);
      const ids = plateBatch(mesh);
      if (ids) registrations.push(ids);
      // Shadows from the main opaque shell are enough. Window, decal and
      // animated wheel meshes must never write an unanimated shadow.
      mesh.userData.shadowAllowed = detailed && !part.wheel && !mat.transparent;
      mesh.receiveShadow = detailed && !mat.transparent && !part.wheel;
      if (tint) {
        // All painted panels use the same vehicle slots. Allocate before
        // prewarm so a new model won't trigger a colour shader mid-drive.
        if (!paint.length) {
          mesh.setColorAt(0, mat.color);
          mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        } else mesh.instanceColor = paint[0].instanceColor;
        paint.push(mesh);
      }
      if (geo.attributes.wspin) wheels.push(mesh);
    }
    const black = new THREE.Color(0);
    const head = vd.head && add(vd.head, this.headMat);
    const tail = vd.tail && add(vd.tail, this.tailMat);
    for (const lamp of [head, tail]) lamp?.setColorAt(0, black);   // lamp shaders read per-instance colour from the start
    const geometry = detailed && A.shadows.get(vd.node.name.replace(/^veh_/, ''));
    const caster = geometry ? vehicleCaster(geometry, capacity) : null;
    if (caster) scene.add(caster);
    // the lit lenses, over the glass they shine through
    const aux = detailed && vd.aux ? add(vd.aux, this.auxMat) : null;
    if (aux) { aux.setColorAt(0, black); aux.renderOrder = .5; }
    const group = { n: 0, parts, paint, registrations, wheels, head, tail, aux, caster };
    this.groups.push(group);
    return group;
  }

  near(x, z, radius, found = []) {
    found.length = 0;
    const x0 = Math.floor((x - radius) / CELL), x1 = Math.floor((x + radius) / CELL);
    const z0 = Math.floor((z - radius) / CELL), z1 = Math.floor((z + radius) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const cell = this.cells.get(i * CELL_STRIDE + j);
      if (cell) for (let k=0;k<cell.length;k++) found.push(cell[k]);
    }
    return found;
  }

  reindex(v) {
    const key = keyAt(v.x, v.z);
    if (key === v.cell) return;
    this.unindex(v);
    // Small, ordered buckets avoid a Set iterator for each visited cell.
    let bucket=this.cells.get(key);
    if (!bucket) this.cells.set(key,bucket=this.spareCells?.pop() || []);
    bucket.push(v);
    v.cell = key;
  }

  unindex(v) {
    const cell = this.cells.get(v.cell);
    if (cell) {
      const index=cell.indexOf(v);
      if(index>=0) {
        for(let i=index+1;i<cell.length;i++) cell[i-1]=cell[i];
        cell.pop();
      }
      if (!cell.length) {
        this.cells.delete(v.cell);
        if ((this.spareCells ||= []).length<128) this.spareCells.push(cell);
      }
    }
    v.cell = undefined;
  }

  // A siren should not stop traffic on parallel streets or keep a queue
  // frozen at the lights. Only yield to a moving vehicle in this corridor.
  shouldYield(v, urgent) {
    if (urgent.speed < .5 || Math.abs(v.y - urgent.y) >= 2 || Math.cos(v.yaw - urgent.yaw) <= .6) return false;
    const dx = v.x - urgent.x, dz = v.z - urgent.z;
    const fx = Math.sin(urgent.yaw), fz = Math.cos(urgent.yaw);
    const ahead = dx * fx + dz * fz;
    return ahead > 0 && ahead < 45 && Math.abs(dx * fz - dz * fx) < (v.dims.W + urgent.dims.W) / 2 + .6;
  }

  // Metres a side by which a driver who has stood wedged for a quarter of a minute may shave whatever holds them. In a real
  // jam mirrors fold, somebody waves, somebody shoves; here everybody would stand to the centimetre for good.
  giveOf(v) {
    if (v.stillAt === undefined || v.lane === undefined) return 0;
    if (this.age - v.stillAt > 14 && this.age - v.refused < 1) v.giveUntil = this.age + 5;
    if (!(this.age < v.giveUntil)) return 0;
    return Math.min(v.dims.W * .3, .2 + .25 * THREE.MathUtils.clamp((this.age - v.stillAt - 25) / 15, 0, 1));
  }

  // moving = a live driving step: only what is ahead can stop you (the car behind / beside is
  // the other driver's problem), and oncoming traffic on its own carriageway never blocks.
  roomAt(v, obstacles, margin = 0, moving = false, previous = null) {
    const a = vehicleBox(v, this._a ||= {}), b = this._b ||= {}, give = moving ? this.giveOf(v) : 0;
    a.hw += margin * 0.25 - give; a.hl += margin - give * 1.5;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const reach = a.hl + a.hw;
    this.blocker = null;
    for (const other of this.near(v.x, v.z, 18, this._roomNearby ||= [])) {
      if (other === v || other === this.standsAt || !sameLevel(v.y, v.dims.H, other)) continue;
      const dx = other.x - v.x, dz = other.z - v.z, radius = reach + (other.dims.W + other.dims.L) * 0.5;
      if (Math.abs(dx) >= radius || Math.abs(dz) >= radius) continue;
      const push = this._roomPush ||= {};
      if (boxesOverlap(a, vehicleBox(other, b), push)) {
        const depth = Math.hypot(push.x, push.z);
        if (previous) {
          const old = this._roomOld ||= {}, step = Math.hypot(v.x - previous.x, v.z - previous.z);
          // The first step of a standing start is a hundredth of a millimetre: judge it by its direction.
          if (boxesOverlap(previous, b, old) && Math.hypot(old.x, old.z) > depth + Math.min(.0001, step * .05)) {
            // Two noses closing at an angle each see their own step change nothing. Once the bodies meet, only
            // somebody really drawing away from the other may go on.
            const away = dx * dx + dz * dz >= (other.x - previous.x) ** 2 + (other.z - previous.z) ** 2;
            if (away || !boxesOverlap(vehicleBox(v, this._roomBody ||= {}), b)) continue;
          }
        }
        // At walking pace flank along flank a finger's width will do. The skin only has to hold at the nose.
        if (previous && Math.abs(push.x * fx + push.z * fz) <= depth * .3 && Math.abs(v.x - previous.x) + Math.abs(v.z - previous.z) < .03) {
          const body = vehicleBox(v, this._roomBody ||= {}); body.hl += margin;
          if (!boxesOverlap(body, b)) continue;
        }
        // Whoever stands behind the boot, however close, never holds a driver up.
        if (!moving || push.x * fx + push.z * fz <= Math.min(.08, depth * .7)) {
          this.blocker = other;
          if (previous && this.living && v.lane !== undefined) {   // a patrol asks with a bare pose
            // The protective skin can reject motion without touching either body.
            // Reject a purely padded overlap before running the shared 3D
            // contact solver. Its upright lane bodies fit inside this OBB.
            a.hw=v.dims.W*.5-give; a.hl=v.dims.L*.5-give*1.5;
            if (!boxesOverlap(a,b)) { this.living.nearMiss(v,other); return false; }
            const start=performance.now();
            if (resolveVehicles(v,other,this.physics ?? this.living)) {
              this.reindex(other);
              this.reindex(v);
              this.contactStep=true;
            } else this.living.nearMiss(v,other);
            this.living.collisionMs+=performance.now()-start;
          }
          return false;
        }
        // Its own tail swung into somebody who stands beside or behind it.
        if (previous && (other.speed || 0) < .5) {
          const old = this._roomOld ||= {}, was = boxesOverlap(previous, b, old) ? Math.hypot(old.x, old.z) : 0;
          if (Math.hypot(push.x, push.z) > was + .0003) { this.blocker = other; return false; }
        }
      }
    }
    for (const other of this.obstacleGrid?.query(obstacles,v.x,v.z,reach) ?? obstacles) {
      const radius = reach + (other.convoy ? 1.33 : 0) + (other.dims ? (other.dims.L + other.dims.W) * 0.5 : other.r + 0.18);
      if (Math.abs(v.x - other.x) >= radius || Math.abs(v.z - other.z) >= radius) continue;
      if (other.dims) {
        if (!sameLevel(v.y, v.dims.H, other)) continue;
        vehicleBox(other, b);
        // Leave space for the rear corner of the escort SUV to swing out at turns.
        if (other.convoy) { b.hw += .48; b.hl += .85; }
        const push = this._roomPush ||= {};
        if (boxesOverlap(a, b, push)) {
          if (!previous) return false;
          const depth = Math.hypot(push.x, push.z), old = this._roomOld ||= {};
          if (boxesOverlap(previous, b, old) && Math.hypot(old.x, old.z) > depth + 1e-7) continue;   // coming clear of it
          // Going past with paint to spare is allowed: the skin beside the body only has to hold at the nose.
          const body = vehicleBox(v, this._roomBody ||= {}); body.hl += margin;
          if (Math.abs(push.x * fx + push.z * fz) > depth * .3 || boxesOverlap(body, b)) { this.blocker = other; return false; }
        }
      } else if (Math.abs(other.y - v.y) < 1.9 && circleOBB(other.x, other.z, other.r + 0.18, a, b)) { this.blocker = other; return false; }
    }
    return true;
  }

  wreckStep(vehicle, dt, focus, obstacles) {
    stepWreck(this, vehicle, dt, focus, obstacles, R);
  }

  // Metres of carriageway left and right of a lane between two points along it. Measured once for every two metres of
  // road, when somebody first drives there. Null on the river road, which has rails of its own.
  roomAlong(path, from, to) {
    if (!this.roomBeside || path.mainline || !path.open) return null;
    const n = Math.ceil(path.len / 2) + 1, room = path.room ||= new Float32Array(n * 2).fill(-1), out = this._room ||= { left: 0, right: 0 };
    out.left = out.right = Infinity;
    for (let k = Math.max(0, Math.floor(from / 2)), end = Math.min(n - 1, Math.ceil(to / 2)); k <= end; k++) {
      if (room[k * 2] === -1) {
        const p = path.sample(k * 2, this._roomAt ||= {});
        for (const side of [0, 1]) room[k * 2 + side] = this.roomBeside(p.x, p.z, p.y || 0, p.yaw, side ? -1 : 1, side ? 6 : 4) ?? Infinity;
      }
      out.left = Math.min(out.left, room[k * 2]); out.right = Math.min(out.right, room[k * 2 + 1]);
    }
    return out;
  }

  place(v) {
    const p = this.paths[v.lane].sample(v.s, this._o);
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), off = v.lat + v.latOff;
    // right vector of heading (sin,cos) is (cos,-sin) -> offset to the right
    v.x = p.x + c * off; v.z = p.z - s * off; v.pyaw = p.yaw; v.y = p.y || 0; v.pitch = p.pitch || 0;
  }

  hide(v) {
    standUp(v);
    this.physics?.unblock(v);
    this.living?.retire(v);
    releaseCrash(v);
    if(v.routeLane!=null) {v.lane=v.routeLane;v.routeLane=null;}
    v.turnProgress=v.turnAside=0;v.onward=v.onwardFrom=null;
    v.skirt=v.skirtTo=v.backT=v.backLeft=0;v.skirtFor=null;
    v.passing=v.yieldTo=v.lastPass=v.cornerFor=null;
    this.living?.fares.release(v);
    v.damageLevel=0;
    this.smoking.delete(v);
    v.condition = null;
    if (v.ownPaint) { v.pcol.copy(v.ownPaint); v.ownPaint = null; }   // the next car in this slot was never on fire
    v.plumeTime = 0;
    v.hazard = false;
    v.panelHits=v.crush=v.wear=null;
    v.lateralG=v.rollRate=v.dive=0;
    if (v.mind) { v.mind=null; v.trip=(v.trip || 0)+1; }
    v.active = false; v.respawn = 6; this.unindex(v);
    v.plan = null; v.sig = 0; v.stuck = 0; v.ghost = 0; v.wait = 0;
    const detail = this.details.get(v);
    if (detail) detail.group.visible = false;
  }

  // A car, wreck or patrol stands in the lane. Find the smaller sideways move that clears it: inside the kerbs,
  // with nothing coming the other way and nobody already alongside.
  planSkirt(v, path, obstacles) {
    const o = v.lead, c = Math.cos(v.pyaw), t = Math.sin(v.pyaw);
    const so = path.nearest(o.x, o.z, v.s + Math.max(0, v.gap), 40), q = path.sample(so, this._skirtAt ||= {});
    const hw = v.dims.W / 2, hl = v.dims.L / 2;
    const turn = o.yaw - q.yaw, oc = Math.abs(Math.cos(turn)), os = Math.abs(Math.sin(turn));
    const pw = (o.dims.W * oc + o.dims.L * os) / 2, pl = (o.dims.L * oc + o.dims.W * os) / 2;
    const across = (o.x - q.x) * Math.cos(q.yaw) - (o.z - q.z) * Math.sin(q.yaw);
    if (so < v.s) return false;
    const limit = off => path.mainline ? off < 0 && v.lane % 2 ? 4.4 : 2.4 : 4.8, side = pw + hw + .4;
    // Its own line may already pass. It only stopped because the car stands at an angle to it.
    const ways = Math.abs(across - v.latBase) >= side ? [v.latBase + .001] : [across - side, across + side].sort((a, b) => Math.abs(a - v.latBase) - Math.abs(b - v.latBase));
    const pose = this._skirtPose ||= {}; pose.dims = v.dims;
    const from = Math.max(v.s, so - pl - hl), to = Math.min(path.len - 1, so + pl + hl);
    // No way round over a footpath either.
    const room = this.roomAlong(path, from, to), left = room ? room.left - hw : Infinity, right = room ? room.right - hw : Infinity;
    for (const off of ways) {
      if (Math.abs(off) > limit(off) || off > left || -off > right) continue;
      let clear = true;
      for (let at = from; clear && at < to + 2; at += 2) {
        const p = path.sample(Math.min(at, to), this._skirtOn ||= {});
        pose.x = p.x + Math.cos(p.yaw) * off; pose.z = p.z - Math.sin(p.yaw) * off; pose.y = p.y || 0; pose.yaw = p.yaw;
        if (this.local && !this.local.clearAt(pose)) clear = false;
        // Both sides of the body need road under them too: a median or an open edge is no way round.
        else if (this.surfaceAt) for (const k of [-hw, 0, hw]) if (Math.abs(this.surfaceAt(pose.x + Math.cos(p.yaw) * k, pose.z - Math.sin(p.yaw) * k, pose.y) - pose.y) > .22) clear = false;
      }
      if (!clear) continue;
      const taken = b => {
        if (b === v || b === o || !Number.isFinite(b.x) || Math.abs((b.y || 0) - v.y) > 2) return false;
        const dx = b.x - o.x, dz = b.z - o.z, along = dx * t + dz * c, d = b.yaw === undefined ? 0 : b.yaw - v.pyaw;
        const bc = Math.abs(Math.cos(d)), bs = Math.abs(Math.sin(d));
        const bw = b.dims ? (b.dims.W * bc + b.dims.L * bs) / 2 : b.r ?? .4, bl = b.dims ? (b.dims.L * bc + b.dims.W * bs) / 2 : b.r ?? .4;
        if (Math.abs(across + dx * c - dz * t - off) > hw + bw + .3) return false;
        const oncoming = b.speed > .3 && Math.cos(d) < -.3, chasing = b.speed > v.speed + 1 && Math.cos(d) > .3;
        return along < pl + hl * 2 + bl + (oncoming ? 6 + b.speed * 6 : 1.5) && along > -(pl + bl + (chasing ? v.gap + hl * 2 + 6 + b.speed * 2 : 0));
      };
      // Going round can lead over the edge of a footpath, so whoever stands there counts as well.
      if (this.near(o.x, o.z, 60, this._skirtNear ||= []).some(taken) || obstacles.some(taken) || this.people?.().some(taken)) continue;
      v.skirtTo = off - v.latBase; v.skirtEnd = so + pl + hl + .5; v.skirtLane = v.lane; v.skirtFor = o;
      return true;
    }
    return false;
  }

  // The metre of the lane exactly abreast of a point, from one close to it. path.nearest() knows half metres only. A car
  // that moved by itself and kept such a metre was drawn up to 25 cm off with its next step along the lane, and one that
  // kept the old metre while it squeezed past somebody leapt by all it had gathered, up to 4 m.
  footOn(path, x, z, s) {
    const q = this._foot ||= {};
    for (let k = 0; k < 2; k++) {
      path.sample(s, q);
      const on = s + (x - q.x) * Math.sin(q.yaw) + (z - q.z) * Math.cos(q.yaw);
      s = path.open ? Math.max(0, Math.min(path.len, on)) : path.wrap(on);
    }
    return s;
  }

  // Nose against the car it was steering round: roll back, straightening up, to take a longer run at it.
  backUp(v, path, dt, obstacles) {
    const x = v.x, z = v.z, y = v.y, d = .85 * dt;
    if (v.turnProgress > .025) return this.backTurn(v, d, obstacles);
    if (v.turnProgress) {   // out of the corner again: on back along the street it came from
      v.s = this.footOn(path, v.x, v.z, path.nearest(v.x, v.z, v.turnEdge.from, 12));
      const q = path.sample(v.s, this._leaveAt ||= {});
      v.lat = (v.x - q.x) * Math.cos(q.yaw) - (v.z - q.z) * Math.sin(q.yaw) - v.latOff;
      v.pyaw = q.yaw; v.turnProgress = v.turnAside = 0; v.turnEdge = null;
    }
    const lean = angleDelta(v.yaw, v.pyaw), wind = d / (Math.max(1.1, v.dims.L * .6) * 1.4);
    let yaw = v.yaw - THREE.MathUtils.clamp(lean, -wind, wind);
    // Straight back while the nose would swing into what it was stuck behind.
    const swung = this._backSwing ||= {}; swung.dims = v.dims; swung.yaw = yaw;
    swung.x = x - Math.sin(yaw) * d; swung.z = z - Math.cos(yaw) * d;
    const nose = vehicleBox(swung, this._backNose ||= {}), into = b => b !== v && b.dims && Math.abs(b.x - x) < 14 && Math.abs(b.z - z) < 14 && sameLevel(y, v.dims.H, b) && boxesOverlap(nose, vehicleBox(b, this._backB ||= {}));
    nose.hw += .04; nose.hl += .04;
    const around = this.near(x, z, 18, this._backNear ||= []);
    if (yaw !== v.yaw && (around.some(into) || obstacles.some(into))) yaw = v.yaw;
    v.x -= Math.sin(yaw) * d; v.z -= Math.cos(yaw) * d;
    const s = this.footOn(path, v.x, v.z, path.nearest(v.x, v.z, v.s, 8)), q = path.sample(s, this._backAt ||= {});
    v.y = q.y || 0;
    const tail = this._backTail ||= {}; tail.dims = v.dims; tail.yaw = yaw; tail.y = v.y;
    tail.x = v.x; tail.z = v.z;
    // Only what stands behind matters. The front is already almost touching.
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), box = vehicleBox(v, this._backBox ||= {}), give = this.giveOf(v); box.hl += .3 - give * 1.5; box.hw -= give;
    const hit = b => {
      if (b === v || !b.dims || !sameLevel(v.y, v.dims.H, b) || (b.x - x) * fx + (b.z - z) * fz >= 0 || !boxesOverlap(box, vehicleBox(b, this._backB ||= {}))) return false;
      // The queue behind gives way first, last car first.
      if (b.backT !== undefined && b.active && !b.wreck && b.speed < .2 && !(b.backT > 0)) b.backT = Math.max(.8, v.backT);
      return true;
    };
    const person = b => !b.dims && Math.abs(b.y - v.y) < 1.9 && (b.x - x) * fx + (b.z - z) * fz < 0 && circleOBB(b.x, b.z, (b.r || .3) + .3, box, this._backB ||= {});
    if ((this.local && !this.local.clearAt(tail)) || around.some(b => hit(b) || this.deeper(v, tail, b, x, z)) || obstacles.some(b => hit(b) || person(b) || this.deeper(v, tail, b, x, z))) {
      v.x = x; v.z = z; v.y = y;
      return false;
    }
    v.s = s; v.yaw = yaw; v.pyaw = q.yaw; v.pitch = q.pitch || 0;
    v.lat = (v.x - q.x) * Math.cos(q.yaw) - (v.z - q.z) * Math.sin(q.yaw) - v.latOff;
    v.speed = 0; v.accel = 0; v.steer = 0; v.braking = false;
    v.wrot = (v.wrot - d / v.wr) % (Math.PI * 2);
    this.reindex(v);
    return true;
  }

  // Whether v, moved from (x, z) to this pose, would stand deeper in the body of b than before. Two side by side on one
  // lane do not stand quite parallel, so rolling straight back can still swing a flank into the other.
  deeper(v, pose, b, x, z) {
    if (b === v || !b.dims || Math.abs(b.x - x) > 14 || Math.abs(b.z - z) > 14 || !sameLevel(pose.y, v.dims.H, b)) return false;
    const other = vehicleBox(b, this._deepB ||= {}), box = vehicleBox(pose, this._deepA ||= {}), push = this._deepPush ||= {};
    if (!boxesOverlap(box, other, push)) return false;
    const now = Math.hypot(push.x, push.z), yaw = v.yaw, was = this._deepWas ||= {};
    was.x = x; was.z = z; was.yaw = yaw; was.dims = v.dims;
    if (now < this.giveOf(v)) return false;
    return !boxesOverlap(vehicleBox(was, box), other, push) || now > Math.hypot(push.x, push.z) + 1e-4;
  }

  // Nose to nose halfway round a corner: back along the way it came.
  backTurn(v, d, obstacles) {
    // Whoever went wide on the way in comes back to the line, unless somebody stands there.
    if (v.turnAside && this.backStep(v, d, obstacles, v.turnAside - Math.sign(v.turnAside) * Math.min(Math.abs(v.turnAside), d * .5))) return true;
    return this.backStep(v, d, obstacles, v.turnAside);
  }

  backStep(v, d, obstacles, aside) {
    const edge = v.turnEdge, len = edge.length ?? Math.hypot(edge.end.x - edge.start.x, edge.end.z - edge.start.z);
    const f = Math.max(.02, v.turnProgress - d / len), pose = this.living.dispatch.nav.turn(edge, f, this._backTurn ||= {});
    const offset = (v.lat + v.latOff) * (1 - f) + aside;
    pose.x += Math.cos(pose.yaw) * offset; pose.z -= Math.sin(pose.yaw) * offset;
    pose.yaw += (v.turnLean || 0) * Math.max(0, 1 - f * 2.5);
    if (this.surfaceAt) pose.y = this.surfaceAt(pose.x, pose.z, v.y);
    pose.dims = v.dims;
    const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), box = vehicleBox(pose, this._backBox ||= {}), give = this.giveOf(v); box.hl += .3 - give * 1.5; box.hw -= give;
    const hit = b => {
      if (b === v || (b.x - v.x) * fx + (b.z - v.z) * fz >= 0) return false;
      if (!b.dims) return Math.abs(b.y - v.y) < 1.9 && circleOBB(b.x, b.z, (b.r || .3) + .3, box, this._backB ||= {});
      if (!sameLevel(v.y, v.dims.H, b) || !boxesOverlap(box, vehicleBox(b, this._backB ||= {}))) return false;
      // The queue it came out of gives way first, last car first.
      if (v.leaving && b.backT !== undefined && b.active && !b.wreck && b.speed < .2 && !(b.backT > 0) && Math.cos(b.yaw - v.turnEdge.start.yaw) > .7) b.backT = Math.max(.8, Math.min(4, v.backT));
      return true;
    };
    // It came round here a moment ago, so there is room between the walls. Asked again to the centimetre, a corner it
    // grazed on the way in would never let it out.
    if (f >= v.turnProgress || (this.local && aside && !this.local.clearAt(pose)) || this.near(v.x, v.z, 18, this._backNear ||= []).some(b => hit(b) || this.deeper(v, pose, b, v.x, v.z)) || obstacles.some(b => hit(b) || this.deeper(v, pose, b, v.x, v.z))) return false;   // patrols are obstacles
    v.x = pose.x; v.y = pose.y; v.z = pose.z; v.yaw = v.pyaw = pose.yaw;
    v.turnProgress = f; v.turnAside = aside; v.steer = 0; v.braking = false;
    v.wrot = (v.wrot - d / v.wr) % (Math.PI * 2);
    this.reindex(v);
    return true;
  }

  wayOn(v, path, far = false) {
    const nav = this.living?.dispatch.nav;
    if (!nav) return null;
    const ids = this._wayLanes ||= [];
    ids.length = 0;
    for (let i = 0; i < (this.bubble?.lanes || 0); i++) ids.push(i);
    if (this.local) for (const id of this.local.windows.keys()) ids.push(id);
    return nav.onward(v, path, ids, far);
  }

  // signed along-path distance (loops wrap to the short way round)
  rel(path, d) {
    if (path.open) return d;
    d = ((d % path.len) + path.len) % path.len;
    return d > path.len / 2 ? d - path.len : d;
  }

  // Precompute where lane paths meet (ring merges, diverges and crossings at the Digha chowk).
  // One zone object per unordered pair of paths, shared by both sides so both drivers agree on who goes first.
  buildZones() {
    const P = this.paths, yAt = (p, i) => (p.y ? p.y[i] : 0);
    const idx = (p, k) => (p.open ? Math.max(0, Math.min(p.n - 1, k)) : ((k % p.n) + p.n) % p.n);
    const ringTan = (p, k) => {
      k = idx(p, k);
      for (const cz of [-C.ZEND, C.ZEND]) {
        const rx = p.x[k], rz = p.z[k] - cz, r = Math.hypot(rx, rz);
        if (r > 18 && r < 38 && Math.abs((rx * Math.sin(p.yaw[k]) + rz * Math.cos(p.yaw[k])) / r) < 0.45) return true;
      }
      return false;
    };
    const cells = laneCells(P), { first, lane, a, b, box, cellOf, from, end, inCell, around } = cells;
    this.portals = P[0]?.mainline ? lanePortals(P, cells.hashes, cells.owners, cellKey) : null;
    this.zones = P.map(() => []);
    // Every lane is walked once, past the stretches of all later lanes in its cells and their neighbours (ZONE_D < ZONE_CELL).
    // For each sample the nearest one of every lane there is noted: near[j] = [sample of i, sample of j, ...].
    const near = P.map(() => null), closest = new Float64Array(P.length).fill(Infinity), which = new Int32Array(P.length);
    const reach = ZONE_D + .01, beside = [], here = [];
    for (let i = 0; i < P.length; i++) {
      const pi = P[i], { x: px, z: pz, n } = pi, met = [];
      // a cell lists its stretches by lane: what is left of it behind this lane's own belongs to later lanes
      for (let s = first[i]; s < first[i + 1]; s++) from[cellOf[s]]++;
      for (let s = first[i]; s < first[i + 1]; s++) {
        const x0 = box[s * 4] - reach, x1 = box[s * 4 + 1] + reach, z0 = box[s * 4 + 2] - reach, z1 = box[s * 4 + 3] + reach;
        beside.length = 0;
        for (let q = cellOf[s] * 9, last = q + 9; q < last; q++) {
          const c = around[q];
          if (c >= 0) for (let e = from[c]; e < end[c]; e++) {
            const t = inCell[e];
            if (box[t * 4] > x1 || box[t * 4 + 1] < x0 || box[t * 4 + 2] > z1 || box[t * 4 + 3] < z0) continue;
            const pj = P[lane[t]];
            // Parallel marked lanes already use normal following and geometry checks.
            if (!(pi.mainline && pj.mainline) && !(pi.parallel && pi.parallel === pj.parallel)) beside.push(t);
          }
        }
        if (beside.length) for (let k = a[s]; k <= b[s]; k++) {
          const x = px[k], z = pz[k], y = yAt(pi, k);
          for (let t = 0; t < beside.length; t++) {
            const r = beside[t], j = lane[r], pj = P[j], qx = pj.x, qz = pj.z, last = b[r];
            let best = -1, bd = closest[j] === Infinity ? ZONE_D * ZONE_D : closest[j];
            for (let q = a[r]; q <= last; q++) {
              const dx = qx[q] - x, dz = qz[q] - z, d2 = dx * dx + dz * dz;
              if (d2 < bd && Math.abs(yAt(pj, q) - y) < 2) { bd = d2; best = q; }
            }
            if (best < 0) continue;
            if (closest[j] === Infinity) here.push(j);
            closest[j] = bd; which[j] = best;
          }
          for (const j of here) {
            if (!near[j]) { near[j] = []; met.push(j); }
            near[j].push(k, which[j]); closest[j] = Infinity;
          }
          here.length = 0;
        }
      }
      // in path order, so that tied yield decisions are always the same
      met.sort((a, b) => a - b);
      for (const j of met) {
        const pj = P[j]; let hits = near[j], start = 0;
        near[j] = null;
        // group marked samples into runs (loops may wrap through index 0)
        if (!pi.open) {
          while (start * 2 < hits.length && hits[start * 2] === start) start++;
          if (start === n) continue;
          if (start) hits = hits.slice(start * 2).concat(hits.slice(0, start * 2));
        }
        const order = (h) => (hits[h] - start + n) % n;
        for (let h = 0, next; h < hits.length; h = next) {
          for (next = h + 2; next < hits.length && order(next) - order(next - 2) <= 4;) next += 2;
          const ra = hits[h], qa = hits[h + 1], qb = hits[next - 1], c0 = order(h), c1 = order(next - 2);
          const dyaw = angleDelta(pi.yaw[ra], pj.yaw[qa]);
          if (Math.abs(dyaw) > 2.65 && (c1 - c0) > 5) continue;   // opposite parallel carriageways: keep short crossing conflicts
          // A side street that swings into a road and then runs along it merges, whatever angle it came in at.
          let along = dyaw;
          if ((c1 - c0) * pi.spacing > 20) {
            let m = h; while (order(m) < (c0 + c1) >> 1) m += 2;
            along = angleDelta(pi.yaw[hits[m]], pj.yaw[hits[m + 1]]);
          }
          let lenJ = (qb - qa) * pj.spacing; if (!pj.open && lenJ < 0) lenJ += pj.len;
          const ringI = ringTan(pi, ra - 16), ringJ = ringTan(pj, qa - 16);
          const z = {
            i, j, merge: Math.abs(along) < 0.7,
            sI: ra * pi.spacing, lenI: (c1 - c0 + 1) * pi.spacing,
            sJ: qa * pj.spacing, lenJ: Math.max(1, lenJ),
            penI: !ringI && ringJ ? ENTRY_YIELD : 0, penJ: !ringJ && ringI ? ENTRY_YIELD : 0,
            x: pi.x[ra], z: pi.z[ra],
          };
          this.zones[i].push(z); this.zones[j].push(z);
          this.stats.zones++;
        }
      }
    }
  }

  inView(v) {
    const cam = this.cam, f = this._frustum;
    if (!cam || !f) return false;
    const dx = v.x - cam.position.x, dz = v.z - cam.position.z, d2 = dx * dx + dz * dz;
    if (d2 < 900) return true;
    if (d2 > 640000) return false;
    const sp = this._vs ||= new THREE.Sphere();
    sp.center.set(v.x, v.y + 1, v.z); sp.radius = v.dims.L + 4;
    return f.intersectsSphere(sp);
  }

  // A street seen only through its houses is as good as out of view. Both ends of the car have to be covered.
  behindWall(v) {
    const eye = this.cam?.position;
    if (!this.wallAt || !eye) return false;
    for (const end of [-.5, .5]) for (const up of [.8, 1.6]) {
      const dx = v.x + Math.sin(v.yaw) * v.dims.L * end - eye.x, dz = v.z + Math.cos(v.yaw) * v.dims.L * end - eye.z;
      const dy = v.y + up - eye.y, d = Math.hypot(dx, dz);
      let covered = false;
      for (let at = 4; at < d && !covered; at += 2) covered = this.wallAt(eye.x + dx * at / d, eye.y + dy * at / d, eye.z + dz * at / d);
      if (!covered) return false;
    }
    return true;
  }

  // Whether two vehicles of one lane need the same strip of it. One still crossing over from the next lane takes
  // up everything between where it is and where it is going, for the driver behind it and for itself.
  sharesTrack(a, b) {
    const crossing = 0.6, offA = a.lat + a.latOff, offB = b.lat + b.latOff;
    const toA = Math.abs(a.lat) > crossing ? a.latOff : offA, toB = Math.abs(b.lat) > crossing ? b.latOff : offB;
    // Squeezing past at walking pace takes a hand's width; at speed nobody shaves a mirror, so slow down first.
    const room = (a.dims.W + b.dims.W) / 2 + 0.3 + Math.min(.55, Math.max(0, a.speed - b.speed - 2) * .06);
    return Math.min(offA, toA) - Math.max(offB, toB) < room && Math.min(offB, toB) - Math.max(offA, toA) < room;
  }

  // Round its corner and out of the lane a drives in, though it still counts as one of that lane until it is all the way
  // round. A queue used to wait for it to get through the crossing traffic on the far side.
  offLane(a, b, path, off) {
    const q = path.sample(b.s, this._offAt ||= {}), turn = b.yaw - q.yaw;
    const across = (b.x - q.x) * Math.cos(q.yaw) - (b.z - q.z) * Math.sin(q.yaw);
    return Math.abs(across - off) > (a.dims.W + b.dims.W * Math.abs(Math.cos(turn)) + b.dims.L * Math.abs(Math.sin(turn))) / 2 + .4;
  }

  // Who am I following? Same lane by path order, neighbours on straights by geometry, junction
  // conflicts by projecting the other driver onto my path, plus pedestrians / player / parked cars.
  findLead(a, obstacles) {
    const path = this.paths[a.lane], list = this.byLane[a.lane];
    const hw = a.dims.W / 2, offA = a.lat + a.latOff;
    let gap = 60, lead = null, leadV = 0, kind = null, boxed = null;
    // Halfway round a corner the old lane, its lights and its crossings are behind it: only what is in front counts.
    const turning = a.turnProgress > 0;
    if (!turning) for (let k = 1; k < list.length; k++) {
      let j = a.idx + k;
      if (j >= list.length) { if (path.open) break; j -= list.length; }
      const b = list[j]; if (b === a) break;
      let ds = b.s - a.s; if (ds < 0) ds += path.len;
      if (ds - 12 > gap) break;
      if (ds > (a.dims.L + b.dims.L) / 2 ? !this.sharesTrack(a, b) : Math.abs(offA - b.lat - b.latOff) >= hw + b.dims.W / 2 + 0.3) continue;   // a bike filtering past
      if (b.turnProgress && this.offLane(a, b, path, offA)) continue;
      gap = ds - (a.dims.L + b.dims.L) / 2; lead = b; leadV = b.speed; kind = 'lane';
      break;
    }
    a.laneLead = lead; a.laneGap = gap;
    const fx = Math.sin(a.yaw), fz = Math.cos(a.yaw);
    // Whoever is further off than the car already being followed cannot change the answer.
    const bend = !turning && !path.straight(a.s);
    for (const b of this.near(a.x, a.z, bend ? 18 : Math.min(40, Math.max(0, gap) + 26), this._leadNearby ||= [])) {
      if (b === a || (b.lane === a.lane && !turning) || (b === a.passing && b.yieldTo === a) || !sameLevel(a.y, a.dims.H, b)) continue;
      const hd = Math.cos(b.yaw - a.yaw);
      const dx = b.x - a.x, dz = b.z - a.z; if (dx * dx + dz * dz > 1600) continue;
      if (b.turnProgress && b.turnEdge && !a.turnProgress && a.speed > 2 && !(b.stuck > 1)) {
        const g = this.turnAhead(a, b, fx, fz);
        if (g < gap) { gap = g; lead = b; leadV = 0; kind = 'side'; }
      }
      const d = dx * fx + dz * fz; if (d <= 0 || (turning && d > 12)) continue;
      if (bend) {   // straight ahead is over the kerb here: whoever stands in the lane itself, a few metres on
        const g = this.bendGap(a, b, path, offA);
        if (g < gap && !(g < 1 && a.speed < 1.5 && !this.inTheWay(a, b, fx, fz))) { gap = g; lead = b; leadV = hd > .25 ? b.speed * hd : 0; kind = 'side'; }
        continue;
      }
      const dy = b.yaw - a.yaw;
      const bProjW = hd >= 0.5 ? b.dims.W / 2 : (Math.abs(b.dims.L * Math.sin(dy)) + Math.abs(b.dims.W * Math.cos(dy))) * 0.5;
      const bProjL = hd >= 0.5 ? b.dims.L / 2 : (Math.abs(b.dims.L * Math.cos(dy)) + Math.abs(b.dims.W * Math.sin(dy))) * 0.5;
      if (hd < 0.5 && d > Math.max(9, a.speed * 1.4 + 3)) continue;
      if (Math.abs(dx * fz - dz * fx) < hw + bProjW + (hd >= .94 ? .08 : .24)) {
        const g = d - a.dims.L / 2 - bProjL;
        // Its corner may stand beside the bonnet and not before it. Then there is nothing to wait for.
        if (g < 1 && g < gap && a.speed < 1.5 && !this.inTheWay(a, b, fx, fz)) continue;
        if (g < gap) { gap = g; lead = b; leadV = hd > 0.25 ? b.speed * hd : 0; kind = 'side'; }
      }
    }
    for (const o of this.obstacleGrid?.query(obstacles,a.x,a.z,60) ?? obstacles) {
      if (o.dims ? !sameLevel(a.y, a.dims.H, o) : Math.abs(o.y - a.y) > 1.9) continue;
      const dx = o.x - a.x, dz = o.z - a.z; if (dx * dx + dz * dz > 3600) continue;
      const d = dx * fx + dz * fz; if (d <= 0) continue;
      const l = dx * fz - dz * fx;
      let ow = o.dims ? o.dims.W / 2 : o.r, ol = o.dims ? o.dims.L / 2 : o.r;
      if (o.dims && o.yaw !== undefined) {   // a car left across the road is as wide as it is long
        const c = Math.abs(Math.cos(o.yaw - a.yaw)), t = Math.abs(Math.sin(o.yaw - a.yaw)), w = ow, h = ol;
        ow = w * c + h * t; ol = h * c + w * t;
      }
      if (Math.abs(l) < hw + ow + 0.4) {
        let g = d - a.dims.L / 2 - ol;
        // On a bend the straight-ahead test sweeps across the kerb and the median, so a car parked
        // beside the road would hold up the lane forever. Measure along and across the lane instead.
        if (turning) { if (d > 12 || (!(Math.abs(o.speed || 0) > .5) && !this.onTurn(a, o))) continue; }
        else if (!path.straight(a.s)) {
          const so = path.nearest(o.x, o.z, a.s, 30), q = path.sample(so, this._obsAt ||= {});
          const ox = o.x - q.x, oz = o.z - q.z, across = ox * Math.cos(q.yaw) - oz * Math.sin(q.yaw);
          const ahead = this.rel(path, so - a.s);
          if (ahead <= 0 || Math.abs(across - offA) >= hw + ow + 0.4) continue;
          g = ahead - a.dims.L / 2 - ol;
        }
        if (g < gap) { gap = g; lead = o; leadV = o.dims && o.yaw !== undefined ? Math.max(0, (o.speed || 0) * Math.cos(o.yaw - a.yaw)) : 0; kind = 'obs'; }
      }
    }
    if (a.skirtTo && this.people) for (const p of this.people()) {
      const dx = p.x - a.x, dz = p.z - a.z;
      if (Math.abs(dx) > 14 || Math.abs(dz) > 14 || Math.abs(p.y - a.y) > 1.9) continue;
      const d = dx * fx + dz * fz, g = d - a.dims.L / 2 - .4;
      if (d > 0 && g < gap && Math.abs(dx * fz - dz * fx) < hw + .6) { gap = g; lead = p; leadV = 0; kind = 'obs'; }
    }
    if (!turning && !(a.ghost > 0)) for (const z of this.zones[a.lane]) {
      const me = z.i === a.lane;
      const ea = this.rel(path, (me ? z.sI : z.sJ) - a.s), lenA = me ? z.lenI : z.lenJ;
      if (ea > LOOK || ea < -lenA - a.dims.L / 2) continue;
      const oj = me ? z.j : z.i, pj = this.paths[oj], sB = me ? z.sJ : z.sI, lenB = me ? z.lenJ : z.lenI;
      // priority key: distance to the zone, + a give-way penalty when entering the ring,
      // - assertiveness that builds while waiting (Indian-style nosing in, so an entry never starves)
      const keyA = ea + (ea > 0 ? (me ? z.penI : z.penJ) : 0) - patience(a), penB = me ? z.penJ : z.penI;
      for (const b of this.byLane[oj]) {
        const eb = this.rel(pj, sB - b.s);
        if (eb > LOOK || eb < -lenB - b.dims.L / 2) continue;
        // Whoever holds back because the street beyond is full lets the others through meanwhile. Two streets that
        // both kept their turn like that stood round a square of crossings for good.
        if (eb > 0 && b.boxed === z && b.speed < .3) continue;
        if (!sameLevel(a.y, a.dims.H, b)) continue;
        if (ea < 0 && (eb > 0 || (z.merge && eb > ea))) continue;   // I'm already in the zone: never back off for someone outside it or behind me
        const keyB = eb + (eb > 0 ? penB : 0) - patience(b) - (b.ghost > 0 && eb < 12 ? 99 : 0);   // let through by everybody
        if (!(eb < 0 && ea > 0) && (keyB > keyA || (keyB === keyA && b.id > a.id))) continue;   // I go first
        let g, lv;
        if (z.merge && eb <= ea) { g = ea - eb - (a.dims.L + b.dims.L) / 2; lv = b.speed; }   // zip in behind
        else if (z.merge) { g = ea - a.dims.L / 2 - 1; lv = 0; }                               // give way at the entry
        else { if (ea < 0) continue; g = ea - a.dims.L / 2 - b.dims.W / 2 - 0.8; lv = 0; }     // wait for the crossing to clear
        if (g < gap) { gap = g; lead = b; leadV = lv; kind = 'zone'; }
      }
      // don't block the box: wait before a crossing until there is room on the far side of it
      const ll = a.laneLead;
      if (!z.merge && ea > 0 && ea < 25 && ll && ll.speed < 1.5) {
        let ds = ll.s - a.s; if (!path.open && ds < 0) ds += path.len;
        if (ds - ll.dims.L / 2 < ea + lenA + a.dims.L + 1) {
          const g = ea - a.dims.L / 2 - 1;
          if (g < gap) { gap = g; lead = ll; leadV = 0; kind = 'lane'; boxed = z; }
        }
      }
    }
    a.boxed = boxed;
    a.gap = gap; a.lead = lead; a.leadV = leadV; a.leadKind = kind;
  }

  // Whoever keeps v from driving on: the body that refused its last step, the car it lets through, or the one it follows.
  waitsFor(v) {
    if (v.yieldTo) return v.yieldTo;
    if (this.age - v.refused < .3) return v.refusedBy;
    return this.age - v.cornerAt < .3 ? v.cornerFor : v.lead;
  }

  // The next eight metres of v, a pose for each metre: along its lane, or round the corner it means to take.
  wayAhead(v) {
    const path = v.path || this.paths[v.lane], nav = this.living?.dispatch.nav, way = this._way ||= Array.from({ length: 8 }, () => ({}));
    const planned = v.plan?.turns?.[0] ?? v.mind?.route?.turns[0] ?? v.onward, edge = planned?.path === path ? planned : null;
    const len = edge ? edge.length ?? Math.hypot(edge.end.x - edge.start.x, edge.end.z - edge.start.z) : 0;
    const off = (v.lat || 0) + (v.latOff || 0), want = v.latOff || 0, progress = v.turnProgress || v.progress || 0, lean = angleDelta(v.yaw, path.sample(v.s, this._wayAt ||= {}).yaw);
    for (let i = 0; i < 8; i++) {
      const at = i + 1, pose = way[i], round = edge && (progress ? progress * len + at : v.s + at - edge.from);
      let side = want + (off - want) * Math.exp(-at / 3.5);
      if (edge && round > 0 && round < len) {
        nav.turn(edge, round / len, pose); side = off * (1 - round / len);
      } else {
        if (edge && round >= len) { edge.dest.sample(edge.dest.wrap(edge.to + round - len), pose); side = 0; } else path.sample(path.wrap(v.s + at), pose);
        if (!progress) pose.yaw += lean * Math.exp(-at / 2);
      }
      pose.x += Math.cos(pose.yaw) * side; pose.z -= Math.sin(pose.yaw) * side; pose.y ??= v.y; pose.dims = v.dims;
    }
    return way;
  }

  // What it costs to let w past b: the metres b has to roll back (this.passBack, 0 when it is not in the way at all) and
  // more for a queue behind it. Infinity when that does not help: something else stands in front of w, or behind b.
  roomToPass(w, b) {
    const way = this.wayAhead(w), box = this._passBox ||= {}, other = this._passOther ||= {}, now = vehicleBox(w, this._passNow ||= {});
    let free = 0;
    this.passBack = 0;   // the metres alone
    const near = this.near(w.x, w.z, 24, this._passNear ||= []);
    const taken = (pose, but) => {
      vehicleBox(pose, box); box.hw += .06; box.hl += .14;
      return near.some(o => o !== w && o !== but && sameLevel(pose.y, w.dims.H, o) && boxesOverlap(box, vehicleBox(o, other)) && !(boxesOverlap(now, other) && (o.x - w.x) * Math.sin(w.yaw) + (o.z - w.z) * Math.cos(w.yaw) < 0));
    };
    while (free < 8 && !taken(way[free], b)) free++;
    if (!free) return Infinity;
    const tight = free < 3 ? 4 : 0;
    const back = this._passBack ||= {}, sin = Math.sin(b.yaw), cos = Math.cos(b.yaw);
    back.dims = b.dims; back.yaw = b.yaw; back.y = b.y;
    for (let d = 0; d <= 7; d += .5) {
      back.x = b.x - sin * d; back.z = b.z - cos * d;
      vehicleBox(back, other);
      let clear = true;
      for (let i = 0; i < free && clear; i++) { vehicleBox(way[i], box); box.hw += .1; box.hl += .16; clear = !boxesOverlap(box, other); }
      if (!clear) continue;
      if (!d) return tight;
      if (b.backT === undefined || (this.local && !this.local.clearAt(back))) return Infinity;
      // Everybody in the queue behind has to roll back as well.
      other.hl += .3; back.x = b.x; back.z = b.z;
      let queue = 0;
      for (const o of near) if (o !== b && sameLevel(b.y, b.dims.H, o) && (o.x - b.x) * sin + (o.z - b.z) * cos < 0 && boxesOverlap(other, vehicleBox(o, box))) {
        if (o === w) {   // beside it, not behind it
          if ((o.x - b.x) * sin + (o.z - b.z) * cos > -.35 * (b.dims.L + o.dims.L)) continue;
          return Infinity;
        }
        queue++;
      }
      this.passBack = d;
      return d + queue * 2 + tight;
    }
    return Infinity;
  }

  // Everybody v waits for is in the end waiting for v, across one street or round a whole block. Nobody in such a ring
  // ever moves on his own. Take the pair where the least is needed: the one in the way rolls back as far as it must and
  // stands there until the other has gone past. That opens the ring, and the rest follow.
  untangle(v) {
    const ring = this._ring ||= [];
    ring.length = 0;
    let u = v;
    while (u && !ring.includes(u)) {
      if (ring.length > 60 || u.stillAt === undefined || u.wreck || u.jacked || this.age - u.stillAt < 1.5) return false;
      ring.push(u); u = this.waitsFor(u);
    }
    if (u !== v) return false;
    let best = Infinity, first = null, second = null;
    for (let i = 0; i < ring.length; i++) {
      const w = ring[i], b = ring[(i + 1) % ring.length];
      if (w.yieldTo || w.backT > 0 || b.backT > 0) return false;   // it is being sorted out
      if (w.leadKind === 'lane' && w.lead === b && w.lane === b.lane && !w.boxed && !w.turnProgress && !b.turnProgress) continue;   // simply the queue
      const cost = this.roomToPass(w, b) + (w.boxed ? 3 : 0) + (b.turnProgress ? 1 : 0) + (w.lastPass === b ? 5 : 0);
      if (cost < best) { best = cost; first = w; second = b; }
    }
    const count = this.stats.ring ||= { met: 0, open: 0, back: 0, none: 0 };
    count.met++;
    for (const w of ring) w.ringAt = this.age + 2;
    if (!first) { count.none++; return false; }
    this.roomToPass(first, second);
    // Let past once already and still here: its tail does not clear the other one's nose. Now that one rolls back.
    const back = this.passBack || (first.lastPass === second ? 1.5 : 0);
    first.passing = first.lastPass = second; first.ghost = 6;
    second.yieldTo = first; second.yieldAt = this.age; second.yieldX = first.x; second.yieldZ = first.z;
    second.plan = null;
    if (back) { second.backT = Math.min(12, back / .85 + 1.5); second.backLeft = back; second.yieldAt += second.backT; second.backAt = this.age + second.backT + 6; count.back++; } else count.open++;
    return true;
  }

  // Whether the car v let through has gone, or makes no use of it.
  letThrough(v) {
    const w = v.yieldTo;
    if (w.passing !== v || !w.active || w.wreck || Math.hypot(w.x - v.yieldX, w.z - v.yieldZ) > 7) return true;
    return this.age > Math.max(v.yieldAt + 4, (w.stillAt || 0) + 3);
  }

  // Two who take a corner side by side both make for the middle of the same lane and end up flank to flank. The one that
  // is refused its step goes round wider or tighter, beside the other, and finds the lane's line again after the corner.
  edgeOver(v) {
    const b = this.blocker;
    if (v.yieldTo || this.age - v.stillAt < 2.5 || this.age < v.asideUntil + .4) return;
    if (!b?.dims) {   // a wall beside whoever does not drive on the line: the line itself is clear
      const off = (v.lat + v.latOff) * (1 - v.turnProgress) + v.turnAside;
      if (Math.abs(off) > .12) { v.asideSide = -Math.sign(off); v.asideUntil = this.age + 1.4; }
      return;
    }
    const away = (b.x - v.x) * Math.cos(v.yaw) - (b.z - v.z) * Math.sin(v.yaw) > 0 ? -1 : 1;
    // to the free side first; when that did not get it anywhere, the other one
    v.asideSide = this.age - v.asideUntil < 3 && v.asideSide === away ? -away : away;
    v.asideUntil = this.age + 2.2;
  }

  // On a straight street the lane's line may lead into the flank of somebody alongside, who is drawn to the same line.
  // The one refused that step drives on beside the other, a little further out if there is room, instead of standing.
  keepAbreast(v, path, ds, obstacles, skin, previous, x, z, yaw) {
    const b = this.blocker;
    if (!b?.dims || this.age - v.stillAt < 1.5 || v.change < 1) return false;
    const side = (b.x - x) * Math.cos(yaw) - (b.z - z) * Math.sin(yaw), ahead = (b.x - x) * Math.sin(yaw) + (b.z - z) * Math.cos(yaw);
    if (Math.abs(side) < (v.dims.W + b.dims.W) * .3 || Math.abs(ahead) > (v.dims.L + b.dims.L) / 2) return false;
    const on = this._abreast ||= {}, step = Math.min(ds, Math.hypot(v.x - x, v.z - z));
    const fx = Math.sin(yaw), fz = Math.cos(yaw), out = -Math.sign(side) * step;
    on.dims = v.dims; on.y = v.y; on.yaw = yaw;
    for (const k of [.3, 0]) {
      on.x = x + fx * step + fz * out * k; on.z = z + fz * step - fx * out * k;
      if ((k && this.local && !this.local.clearAt(on)) || !this.roomAt(on, obstacles, skin, true, previous)) continue;
      v.x = on.x; v.z = on.z; v.yaw = yaw; v.steer = 0;
      v.s = this.footOn(path, v.x, v.z, v.s);
      const q = path.sample(v.s, this._abreastAt ||= {});
      v.pyaw = q.yaw;
      v.lat = (v.x - q.x) * Math.cos(q.yaw) - (v.z - q.z) * Math.sin(q.yaw) - v.latOff;
      return true;
    }
    this.blocker = b;
    return false;
  }

  // The corner does not work out: a wall, a post or a rail stands in this car's way round it. Back out of it, go on
  // along the street and do not try it again.
  leaveTurn(v, path) {
    const edge = v.turnEdge, len = edge.length ?? Math.hypot(edge.end.x - edge.start.x, edge.end.z - edge.start.z);
    if (v.turnProgress * len > .6 && v.leaving !== edge) {
      if (v.backT > 0 || this.age < (v.backAt || 0)) return;
      v.leaving = edge; v.backT = Math.min(12, v.turnProgress * len / .85 + 1); v.backAt = this.age + v.backT + .2;
      return;
    }
    if (v.backT > 0 || this.age < (v.backAt || 0)) return;
    // From exactly where it stands, so nothing jumps. Too far off the lane or too much across it, the steering could
    // not hold that: roll back some more first.
    const s = this.footOn(path, v.x, v.z, path.nearest(v.x, v.z, edge.from, 12)), q = path.sample(s, this._leaveAt ||= {});
    const side = (v.x - q.x) * Math.cos(q.yaw) - (v.z - q.z) * Math.sin(q.yaw);
    if (v.turnProgress * len > .6 && (Math.abs(side) > 4 || Math.abs(angleDelta(v.yaw, q.yaw)) > .7)) { v.leaving = null; return; }
    v.s = s; v.lat = side - v.latOff;
    v.pyaw = q.yaw; v.leaving = null;
    v.turnProgress = v.turnAside = 0; v.turnEdge = null; v.stillAt = this.age; v.sig = 0;
    if (edge === v.onward) v.onward = v.onwardFrom = null;
    else if (v.mind) { v.mind.route = null; if (v.dims.L < 4.6) edge.closed = true; }
    this.stats.leftTurn = (this.stats.leftTurn || 0) + 1;
  }

  // Metres along a bending lane to somebody from another lane who stands across it, Infinity when that one is clear of it.
  bendGap(a, b, path, off) {
    const s = path.nearest(b.x, b.z, a.s, 36), q = path.sample(s, this._bendAt ||= {}), ahead = this.rel(path, s - a.s);
    if (ahead <= 0 || ahead > 16) return Infinity;
    const c = Math.abs(Math.cos(b.yaw - q.yaw)), t = Math.abs(Math.sin(b.yaw - q.yaw));
    const across = (b.x - q.x) * Math.cos(q.yaw) - (b.z - q.z) * Math.sin(q.yaw);
    if (Math.abs(across - off) >= (a.dims.W + b.dims.W * c + b.dims.L * t) / 2 + .1) return Infinity;
    return ahead - (a.dims.L + b.dims.L * c + b.dims.W * t) / 2;
  }

  // Whether the next few metres straight ahead of a run into the body of b.
  inTheWay(a, b, fx, fz) {
    const strip = vehicleBox(a, this._strip ||= {}), reach = 2;
    strip.x += fx * reach; strip.z += fz * reach; strip.hl += reach; strip.hw = Math.max(.1, strip.hw + .1 - this.giveOf(a));
    return boxesOverlap(strip, vehicleBox(b, this._stripB ||= {}));
  }

  // Whether something that stands still is in the way of the rest of a's corner. Straight ahead of the bonnet is the far
  // kerb there, and whatever is parked on it.
  onTurn(a, o) {
    const edge = a.turnEdge;
    if (!edge) return true;
    const pose = this._turnPose ||= {}, wide = o.dims ? 0 : (o.r || .3) + .35;
    if (!pose.dims) pose.dims = {};
    pose.dims.W = a.dims.W + .16; pose.dims.L = a.dims.L + .3; pose.dims.H = a.dims.H;
    const box = o.dims && vehicleBox(o, this._turnObs ||= {});
    for (let f = a.turnProgress; f < 1.45; f += .15) {
      const at = Math.min(1, f);
      this.living.dispatch.nav.turn(edge, at, pose);
      if (f > 1) { const on = (f - 1) * 8; pose.x += Math.sin(pose.yaw) * on; pose.z += Math.cos(pose.yaw) * on; }
      if (box) { if (boxesOverlap(vehicleBox(pose, this._turnBox ||= {}), box)) return true; continue; }
      const dx = o.x - pose.x, dz = o.z - pose.z, c = Math.cos(pose.yaw), s = Math.sin(pose.yaw);
      if (Math.abs(dx * c - dz * s) < pose.dims.W / 2 + wide && Math.abs(dx * s + dz * c) < pose.dims.L / 2 + wide) return true;
    }
    return false;
  }

  // How far a can go before the rest of b's turn crosses in front of it, unless a is through first.
  turnAhead(a, b, fx, fz) {
    const edge = b.turnEdge, len = edge.length ?? Math.hypot(edge.end.x - edge.start.x, edge.end.z - edge.start.z);
    const pose = this._aheadPose ||= {};
    for (let f = b.turnProgress; f < 1.1; f += .15) {
      const at = Math.min(1, f);
      this.living.dispatch.nav.turn(edge, at, pose);
      const dx = pose.x - a.x, dz = pose.z - a.z, d = dx * fx + dz * fz;
      const c = Math.abs(Math.cos(pose.yaw - a.yaw)), t = Math.abs(Math.sin(pose.yaw - a.yaw));
      const gap = d - (a.dims.L + b.dims.L * c + b.dims.W * t) / 2;
      if (gap <= 0 || Math.abs(dx * fz - dz * fx) > (a.dims.W + b.dims.W * c + b.dims.L * t) / 2 + .3) continue;
      const clear = (d + (a.dims.L + b.dims.L) / 2) / a.speed;
      if (clear + .5 > (at - b.turnProgress) * len / Math.max(2, b.speed)) return gap;
    }
    return Infinity;
  }

  // Kinematic bicycle on the lane: e = offset right of the lane line, heading = yaw. The car steers (pure
  // pursuit) toward a point Ld ahead at its wanted offset (v.latOff); the front wheel angle is limited by lock,
  // by lateral grip at speed and by how fast a driver winds the wheel. Offset and heading change only with the
  // distance rolled (ds), so a stopped car cannot slide sideways and a lane change is an S-shaped arc.
  steerAlongPath(v, dt, ds, prevOff, prevYaw, prevPathYaw) {
    const wb = Math.max(1.1, v.dims.L * 0.6), sp = Math.max(0.5, v.speed);
    // path curvature feed-forward (smoothed: polyline vertices make the raw value spiky)
    const path = this.paths[v.lane];
    if (ds > 1e-4) {
      let bend = angleDelta(v.pyaw, prevPathYaw) / ds, most = .25, quick = 6;
      if (path.open && !path.mainline && !path.straight(v.s)) {
        // A street corner is over in a few metres. Wind the wheel for the bend that is coming, not the one just passed.
        const at = v.s + .35 + sp * .32, a = path.sample(at - .75, this._kpA ||= {}).yaw, b = path.sample(at + .75, this._kpB ||= {}).yaw;
        bend = angleDelta(b, a) / 1.5; most = .45; quick = 14;
      }
      v.kp = THREE.MathUtils.lerp(v.kp || 0, THREE.MathUtils.clamp(bend, -most, most), 1 - Math.exp(-dt * quick));
    }
    let yaw = prevYaw, e = prevOff;
    const want = v.latOff, psi = angleDelta(yaw, v.pyaw);
    // Round something standing in the lane there are only a few metres to do it in: wind the wheel right over.
    const Ld = (v.skirtTo || v.pullOut) && v.speed < 4 ? 2.2 : THREE.MathUtils.clamp(3.2 + v.speed * 1.15, 4.5, 30);
    // angle to the aim point, relative to the car's heading (offset to the right = positive heading error)
    // (the heading term is weighted a little over 1 so the car settles onto the new line without weaving past it)
    const alpha = Math.atan2(want - e, Ld) - 1.3 * psi;
    const kappa = (v.kp || 0) + 2 * Math.sin(alpha) / Ld;
    const lock = v.type === 'bike' ? 0.7 : v.type === 'bus' || v.type === 'truck' ? 0.6 : 0.62;
    const grip = Math.atan(wb * 4.2 / (sp * sp));   // ~0.43 g lateral at most
    const dMax = Math.min(lock, grip);
    const want_d = THREE.MathUtils.clamp(Math.atan(kappa * wb), -dMax, dMax);
    const rate = 1.6 * dt;   // rad/s at the road wheels: a calm wind of the steering wheel
    const d = THREE.MathUtils.clamp((v.steer || 0) + THREE.MathUtils.clamp(want_d - (v.steer || 0), -rate, rate), -dMax, dMax);
    v.steer = d;
    if (ds > 0) {
      const k = Math.tan(d) / wb, mid = yaw + k * ds * 0.5;
      yaw += k * ds;
      e += Math.sin(angleDelta(mid, v.pyaw)) * ds;
    }
    // never wander more than a lane off its line, never point across the road
    // (one that already stands further off comes back by steering: it is not pulled over)
    const most = Math.max(4.5, Math.abs(prevOff - want));
    e = THREE.MathUtils.clamp(e, want - most, want + most);
    const rel = THREE.MathUtils.clamp(angleDelta(yaw, v.pyaw), -0.75, 0.75);
    v.yaw = v.pyaw + rel;
    v.lat = e - v.latOff;
    const yawNow = v.yaw;
    this.place(v);   // the lane line plus the integrated offset
    v.yaw = yawNow;
  }

  changeLane(v, nl, ds) {
    const path = this.paths[v.lane], np = this.paths[nl];
    const aheadX = v.x + Math.sin(v.pyaw) * ds, aheadZ = v.z + Math.cos(v.pyaw) * ds;
    const anchor = np.nearest(aheadX, aheadZ, v.s * np.len / path.len);
    const at = np.sample(anchor, this._laneSample ||= {});
    const remainder = (aheadX - at.x) * Math.sin(at.yaw) + (aheadZ - at.z) * Math.cos(at.yaw);
    const ns = np.wrap(anchor + remainder);
    const q = np.sample(ns, {});
    // keep visual continuity: start offset where we are, ease to 0
    const c = Math.cos(q.yaw), s = Math.sin(q.yaw);
    v.lat = (aheadX - q.x) * c - (aheadZ - q.z) * s - v.latOff;
    v.change = 0;
    v.lane = nl; v.s = ns;
  }

  // env-life: the share of each kind that is out at this hour: late at night mostly bikes and the trucks let in
  // after 22:00, few cars and hardly any buses or autos
  // river: on the Ganga Path itself, where most of the pool's three-wheelers wait to be lent to the city and other kinds
  // drive in their place. The number of vehicles out stays dens x pool. When all are needed at rush hour, all drive.
  densFor(v, river = false) {
    let dens = this.dens;
    if (river) {
      const three = Math.max(dens * THREE_RIVER / THREE_POOL, (dens - 1 + THREE_POOL) / THREE_POOL);
      dens = v.type === 'auto' ? three : (dens - THREE_POOL * three) / (1 - THREE_POOL);
    }
    const m = this.env?.nightMix || 0; if (!m) return dens;
    const k = v.type === 'bike' ? 1 + 1.4 * m : v.type === 'truck' ? 1 + 1.2 * m : v.type === 'bus' || v.type === 'auto' ? 1 - 0.75 * m : 1 - 0.35 * m;
    return dens * k;
  }
  // Where in the lane a bike clears the car ahead of it: left of it inside the kerb, else along the centre line.
  pastSide(v, b) {
    const at = b.lat + b.latOff, clear = (v.dims.W + b.dims.W) / 2 + .35;
    return at + clear <= v.roomL ? at + clear : at - clear >= -Math.min(1.7, v.roomR) ? at - clear : .95;
  }
  // Too near a crossing or the end of the street to stand at the kerb: the queue behind would reach across it.
  byCrossing(v, path) {
    if (path.open && (v.s < 20 || path.len - v.s < 35)) return true;
    for (const z of this.zones[v.lane] || []) {
      const me = z.i === v.lane, d = this.rel(path, (me ? z.sI : z.sJ) - v.s);
      if (d < 30 && d > -(me ? z.lenI : z.lenJ) - 12) return true;
    }
    return false;
  }
  // Whether the kerb stays far enough from the lane for as long as it takes to pull in and stand there.
  kerbRoom(v, path) {
    if (path.mainline || !path.open) return true;
    const room = this.roomAlong(path, v.s, v.s + 30);
    return !room || room.left - v.dims.W * .5 - .05 - v.latBase > 1.4;
  }
  // Is the strip beside the lane, from the rear bumper to where the vehicle would come to rest, empty of parked ones?
  kerbFree(v, obstacles) {
    const sin = Math.sin(v.yaw), cos = Math.cos(v.yaw), side = v.latBase + 2.1 - v.lat - v.latOff;
    const ahead = v.dims.L / 2 + 5 + v.speed * 1.6;
    for (const o of this.obstacleGrid?.query(obstacles, v.x, v.z, 40) ?? obstacles) {
      if (o === v || !o.dims || Math.abs(o.y - v.y) > 1.5) continue;
      const dx = o.x - v.x, dz = o.z - v.z, turn = o.yaw - v.yaw, ct = Math.abs(Math.cos(turn)), st = Math.abs(Math.sin(turn));
      const along = dx * sin + dz * cos, half = (o.dims.L * ct + o.dims.W * st) / 2;
      if (along + half < -v.dims.L / 2 || along - half > ahead) continue;
      const across = dx * cos - dz * sin, wide = (o.dims.L * st + o.dims.W * ct + v.dims.W) / 2 + .3;
      if (across > v.dims.W * .4 && across - wide < Math.max(0, side)) return false;
    }
    return true;
  }

  // Obstacles expose vehicle dimensions or a pedestrian collision radius.
  update(dt, obstacles, focus) {
    const grid=this.obstacleGrid ||= new ObstacleGrid();
    grid.begin(obstacles);
    this.hurried = null;   // the player's own vehicle on the move: slower traffic in the fast lane lets it by
    for (const o of obstacles) if (o.driven && o.speed > 8) { this.hurried = o; break; }
    try { this.moveTraffic(dt,obstacles,focus); }
    finally { grid.end(); }
  }

  moveTraffic(dt,obstacles,focus) {
    this.age += dt;
    const V = this.vehicles, n = V.length;
    const bubble = focus && this.bubble;
    if (focus) {
      // The opening, a respawn and fast travel dress the streets under the fade. Later arrivals stay out of sight.
      const from = this.dressAt ||= { x: Infinity, z: 0 };
      if (Math.hypot(focus.x - from.x, focus.z - from.z) > 60) this.dressUntil = this.age + 1.5;
      from.x = focus.x; from.z = focus.z;
    }
    if (bubble) this.followBubble(bubble, focus, obstacles);
    if (focus) this.raiseLanes?.(this.age < 2);
    if (focus) this.local?.update(focus, obstacles);
    if (focus) this.signals?.update(this.age, focus);
    for (const v of loose) this.wreckStep(v, dt, focus, obstacles);
    // Time of day: sunset is rush hour on Marine Drive, afternoons are steady, late night thins right out.
    // env-life: when the living city drives traffic (this.env), density follows ENV.trafficLevel (rush hours x weather)
    const E = this.env, nt = this.night;
    const dens = E ? E.dens : nt <= 0.24 ? 0.84 + 0.16 * nt / 0.24 : 1 - 0.55 * Math.min(1, (nt - 0.24) / 0.7);
    const eSpeed = E ? E.speed : 1, eHead = E ? E.head : 1, eDecel = E ? E.decel : 3.75;
    // rush-hour platoons: respawns come in pulses per lane, so cars travel in bunches with gaps between
    const pulse = E && E.platoon > 0.05 ? E.platoon : 0;
    this.dens += (dens - this.dens) * Math.min(1, dt * 0.4);
    // The unified map has many more street segments than active vehicles.
    const occupied = this._occupied ||= [];
    for (const lane of occupied) lane.length = 0;
    occupied.length = 0;
    for (const v of V) if (v.active) {
      const lane = this.byLane[v.lane];
      if (!lane.length) occupied.push(lane);
      lane.push(v);
    }
    for (const lane of occupied) {
      if (lane.length > 1) lane.sort((a, b) => a.s - b.s);
      for (let i = 0; i < lane.length; i++) lane[i].idx = i;
    }
    // sim14: distance-tiered simulation. A car out of view and past SIM_MID m from the player is driven every
    // 2nd frame, past SIM_FAR m every 4th, with the time it skipped; nothing it does there can be seen, and it
    // is back on every frame as soon as it is in view or close (so in-view motion stays exactly as smooth).
    const load = this.quality.high ? 0 : this.quality.budget || 0;
    const midRange = SIM_MID - load * 22, farRange = SIM_FAR - load * 45;
    const frameDt = dt, tick = this.simTick = (this.simTick || 0) + 1;
    for (let i = 0; i < n; i++) {
      const v = V[i];
      if (!v.active) { v.wasSet = false; continue; }
      v.simDt = frameDt;
      if (focus && !v.jacked) {
        const dx = v.x - focus.x, dz = v.z - focus.z, d2 = dx * dx + dz * dz;
        const every = d2 < midRange * midRange ? 1 : d2 < farRange * farRange && !(this.chunks?.lodAt(v.x, v.z) > 1) ? 2 : 4;   // chunks: world.chunks (streaming LOD tiers)
        if (every > 1 && !this.inView(v)) {
          v.simLag = (v.simLag || 0) + frameDt;
          if ((tick + i) % every !== 0 && v.simLag < every / 60 + 0.05) {
            v.simDt = 0; this.stats.simSkipped = (this.stats.simSkipped || 0) + 1;
            v.wasX = v.x; v.wasY = v.y; v.wasZ = v.z; v.wasYaw = v.yaw; v.wasPitch = v.pitch || 0; v.wasRoll = v.roll || 0; v.wasRot = v.wrot || 0; v.wasSet = true;
            continue;
          }
          v.simDt = Math.min(v.simLag, 0.1);
        }
        v.simLag = 0;
      }
      this.stats.simRun = (this.stats.simRun || 0) + 1;
      this.findLead(v, obstacles);
      v.wasX = v.x; v.wasY = v.y; v.wasZ = v.z; v.wasYaw = v.yaw; v.wasPitch = v.pitch || 0; v.wasRoll = v.roll || 0; v.wasRot = v.wrot || 0; v.wasSet = true;
    }
    for (let i = 0; i < n; i++) {
      const v = V[i];
      if (v.active && v.simDt === 0) continue;   // sim14: skipped this frame (see above)
      const dt = v.active && v.simDt ? v.simDt : frameDt;
      if (!v.active) {
        if (v.rank > this.densFor(v, bubble && v.lane < bubble.lanes)) continue;   // parked for the night
        if (pulse && Math.sin(this.age * 0.16 + v.lane * 2.1) < -0.25 * pulse) continue;   // between platoons
        v.respawn -= dt;
        if (v.respawn <= 0) this.tryRespawn(v, focus, obstacles);
        continue;
      }
      if (v.wreck) { this.wreckStep(v, dt, focus, obstacles); continue; }
      const fromFocus = focus ? Math.hypot(v.x - focus.x, v.z - focus.z) : 1e9, far = fromFocus > 60;
      // left the busy stretch around the player: come back in at its other end
      if (bubble && v.lane < bubble.lanes && fromFocus > bubble.reach && !this.inView(v)) { this.hide(v); v.respawn = R() * .5; continue; }
      // One that came down a ramp and drove on into the city goes back to its own road once it is far away.
      if (v.routeLane != null && focus && fromFocus > 1600 && v.lane !== v.routeLane && !v.turnProgress && !this.local?.windows.has(v.lane) && !v.mind?.pursuit && !this.inView(v)) { this.hide(v); v.respawn = 1 + R(); continue; }
      if (!v.mind?.pursuit && v.rank > this.densFor(v, bubble && v.lane < bubble.lanes) + 0.02 && R() < dt && far && !this.inView(v)) { this.hide(v); this.stats.dormant++; continue; }
      const oldS = v.s, oldLane = v.lane, oldLat = v.lat, oldOff = v.latOff;
      const oldX = v.x, oldY = v.y, oldZ = v.z, oldYaw = v.yaw, oldPitch = v.pitch, oldSpeed = v.speed, oldSteer = v.steer || 0;
      const path = this.paths[v.lane];
      const onRing = !path.straight(v.s);
      v.ghost = Math.max(0, v.ghost - dt);
      // every driver is different: personality, surging speed, drifting inside the lane
      if (v.pers === undefined) { v.pers = v.type === 'bus' || v.type === 'truck' ? 0.7 + R() * 0.3 : 0.82 + R() * 0.32; v.ph = R() * 50; v.latBase = v.latOff; v.wAmp = v.type === 'bike' ? 0.20 + R() * 0.26 : v.type === 'auto' ? 0.12 + R() * 0.17 : 0.025 + R() * 0.075; }
      // A car lent to a city street before its first drive goes home without a lane offset of its own.
      v.latBase ??= v.latOff;
      v.ph += dt * Math.min(1, v.speed / 2.8);
      if (v.backT > 0) {
        v.backT -= dt;
        v.speed = 0; v.accel = 0;
        if (this.backUp(v, path, dt, obstacles) && v.backLeft > 0 && (v.backLeft -= .85 * dt) <= 0) v.backT = 0;
        if (!(v.backT > 0)) v.backLeft = 0;
        // Back at the mouth of a corner it cannot get round: drop that corner before it noses in again.
        if (v.leaving && v.leaving === v.turnEdge && v.turnProgress < .05) { v.backT = v.backLeft = v.backAt = 0; this.leaveTurn(v, path); }
        continue;
      }
      // Something with wheels stands in the lane and there is no second lane to use: steer round it.
      const standing = v.lead?.dims && v.leadV < .3 && v.gap < 32 && (v.leadKind === 'obs' || v.lead.wreck) ? v.lead : null;
      if (v.skirtTo && (v.lane !== v.skirtLane || v.s > v.skirtEnd || !(Math.abs(v.skirtFor.speed || 0) < 1))) { v.skirtTo = 0; v.skirtFor = null; }
      if (standing && !v.skirtTo && !v.plan && !v.turnProgress && !v.jacked && !(v.stopT > 0) && !(v.mind?.hold > this.living?.t) && this.age > (v.skirtAt || 0)) {
        v.skirtAt = this.age + .35 + v.rank * .2;
        // It may only be waiting for the lights, or about to pull away.
        const lights = path.signals?.some(stop => stop.phase !== 2 && stop.s > v.s && stop.s < v.s + v.gap + 32);
        const still = this.still ||= new WeakMap();
        let since = still.get(standing);
        if (!since || Math.hypot(since.x - standing.x, since.z - standing.z) > .5) still.set(standing, since = { x: standing.x, z: standing.z, t: this.age });
        if (!lights && this.age - since.t > 3 && (!path.mainline || v.type === 'bike' || v.stuck > 2)) this.planSkirt(v, path, obstacles);
      }
      v.skirt = (v.skirt || 0) + THREE.MathUtils.clamp((v.skirtTo || 0) - (v.skirt || 0), -dt * 1.8, dt * 1.8);
      // bikes slip between / beside slow cars instead of queueing behind them
      if (v.type === 'bike' && !onRing && v.lead && (v.leadKind === 'lane' || (v.leadKind === 'obs' && v.lead.dims && v.leadV > .3)) && v.lead.type !== 'bike' && v.gap < 9 && v.leadV < 5 && !(v.stopT > 0)) {
        // In a street: past this very car, on whichever side there is road, and so on up to the stop line.
        if (path.localSpeed && v.leadKind === 'lane') { if (!(v.filtT > 0) || v.filtFor !== v.lead) { v.filtFor = v.lead; v.filtSide = this.pastSide(v, v.lead); } }
        else if (!(v.filtT > 0)) v.filtSide = path.localSpeed ? .95 : path.open ? 1.6 : v.lane === 0 ? 1.8 : (R() < 0.6 ? 2.4 : -1.8);
        v.filtT = 3;
      }
      v.filtT -= onRing ? dt * 4 : dt;
      const ft = path.borrow && v.mind?.dodge>this.living?.t ? -path.borrow*1.55 : v.filtT > 0 ? v.filtSide - v.latBase : 0;
      v.filt += THREE.MathUtils.clamp(ft - v.filt, -dt * 1.1, dt * 1.1);
      const sway = v.skirtTo ? 0 : v.wAmp;   // nobody weaves while threading past a standing car
      if (v.roomLane !== v.lane || (v.roomTimer -= dt) <= 0) {
        v.roomLane = v.lane; v.roomTimer = .16 + .08 * v.rank;
        const room = this.roomAlong(path, v.s - v.dims.L * .4, v.s + 4 + v.speed * 1.2), hw = v.dims.W * .5 + .05;
        v.roomL = room ? room.left - hw : Infinity; v.roomR = room ? room.right - hw : Infinity;
        if (v.roomL < -v.roomR) v.roomL = -(v.roomR = (v.roomR - v.roomL) / 2);   // too narrow for it: the middle of what there is
      }
      v.latOff = v.latBase + Math.sin(v.ph * (0.13 + v.pers * 0.1)) * sway + Math.sin(v.ph * 0.031) * sway * 0.28 + (v.pull || 0) + v.filt + v.skirt;
      v.latOff = Math.max(-v.roomR, Math.min(v.roomL, v.latOff));   // weaving, squeezing past or pulling in, but between the kerbs
      let target = v.des * v.pers * (1 + 0.037 * Math.sin(v.ph * 0.21)) * (onRing ? 0.49 : 1) * eSpeed;
      // The open road runs quicker than the town: cars and bikes at 60 to 85 km/h.
      if (path.mainline && (v.type === 'hatch' || v.type === 'sedan' || v.type === 'suv' || v.type === 'bike')) target *= 1.22;
      if (path.localSpeed) target = Math.min(target, path.localSpeed * (0.72 + v.rank * .36) * (1 - .25 * pulse) * eSpeed);   // slower in the rush
      // late at night a few bikes tear down the empty drive
      if (E && E.nightBikes > 0.05 && v.type === 'bike' && v.rank < 0.35) target *= 1 + 0.5 * E.nightBikes;
      // Preview the bend at 5 Hz. Limit lateral acceleration before entering it,
      // leaving the existing jerk and queue controller in charge of braking.
      if (v.bendLane !== v.lane || (v.bendTimer -= dt) <= 0) {
        v.bendLane = v.lane;
        v.bendTimer = .16 + .08 * v.rank;
        const ahead = Math.max(8, v.speed * 1.8);
        // Check each half independently. An S-bend can have the same
        // heading at both ends even when the first corner is tight.
        const sample = this._bendSample ||= {};
        const middle = path.sample(path.wrap(v.s + ahead * .5), sample).yaw;
        const heading = path.sample(path.wrap(v.s + ahead), sample).yaw;
        const entry = Math.abs(angleDelta(middle, v.pyaw));
        const exit = Math.abs(angleDelta(heading, middle));
        const grip = v.type === 'bus' || v.type === 'truck' ? 1.65 : v.type === 'bike' ? 2.8 : 2.25;
        const limit2 = angle => angle < .035 ? Infinity : grip * ahead * .5 / angle;
        // Keep two m/s² of comfortable braking distance for the second half.
        v.bendLimit = Math.max(3, Math.sqrt(Math.min(limit2(entry), limit2(exit) + 2 * ahead)));
      }
      if (v.mind) target *= v.mind.pace*(1-.55*(v.damageLevel || 0));
      target = Math.min(target, v.bendLimit * (1 - .19 * WET.wet));
      let signalGap = Infinity, ignoredRed = Infinity;
      if (path.signals && !v.turnProgress) for (const stop of path.signals) {
        const d = stop.s - v.s - v.dims.L / 2;
        if (stop.phase === 2 || d < -.3 || d > 55) continue;
        if (stop.phase === 1 && d < v.speed * .65 + v.speed ** 2 / 7) continue;
        if (v.mind?.runRed && stop.phase===0 && d>=0 && d<9) { ignoredRed=Math.min(d,ignoredRed); continue; }
        signalGap = Math.min(signalGap, Math.max(0, d - .8));
        // Reserve reaction distance while acceleration ramps down.
        const room = Math.max(0, signalGap - .65 * v.speed);
        target = Math.min(target, Math.sqrt(4 * room), room * 1.35);
      }
      if (path.checks) for (const s of path.checks) {
        const ahead = s - v.s;
        if (ahead < -10 || ahead > 145) continue;
        // Ease down before the cones, with room for buses to brake in rain.
        const distance = Math.max(0, ahead - 24);
        const a=v.mind?.traits;
        const excess=a && v.mind.ticket<=this.living.t && v.mind.hold<=this.living.t ?
          Math.max(0,a.urgency*.35+a.aggression*.35-a.compliance*.6-.29):0;
        target = Math.min(target, Math.sqrt((path.checkSpeed*(1+excess)) ** 2 + 4.2 * eSpeed * distance));
      }
      // Only a patrol approaching from behind on this carriageway gets priority.
      let yieldLane = v.mind?.state==='yield' && path.mainline && path.adjacent>=0;
      if (path.mainline && path.adjacent >= 0 && this.patrols?.length) {
        for (const unit of this.patrols) {
          if (unit.path !== path || unit.s >= v.s || v.s - unit.s > 52 || Math.abs(unit.y - v.y) > 2.5) continue;
          yieldLane = true;
          break;
        }
      }
      // The right-hand lane is for passing: whoever is slower moves left for a car coming up, or waiting, from behind.
      if (!yieldLane && this.hurried && path.mainline && path.adjacent >= 0 && v.lane % 2 === 0) {
        const p = this.hurried, dx = v.x - p.x, dz = v.z - p.z, s = Math.sin(v.pyaw), c = Math.cos(v.pyaw), ahead = dx * s + dz * c;
        yieldLane = ahead > 4 && ahead < (p.speed > v.speed + 2.5 ? 20 + p.speed * 3.2 : 15 + p.speed * .8) && Math.abs(dx * c - dz * s) < 4 && Math.abs(p.y - v.y) < 2.5 && Math.cos(p.yaw - v.pyaw) > .8;
      }
      // dense fog: some drivers crawl with their hazards on
      v.hazard = !!E && E.hazard > 0.05 && v.rank < 0.15 * E.hazard && !v.parked;
      // autos stop at the roadside for passengers
      const kerb = path.mainline ? v.lane % 2 === 1 : path.open ? path.curbLane && v.roomL - v.latBase > 1.4 : v.lane === 1;
      if (v.type === 'auto' && kerb && !onRing && !v.turnProgress && !(v.stopT > 0) && !v.plan && !(v.leadV < 1 && v.gap < 12) && R() < dt * 0.012 && !this.byCrossing(v, path) && this.kerbRoom(v, path) && this.kerbFree(v, obstacles)) {
        const q = path.sample(path.wrap(v.s + Math.max(5, v.speed * 1.4)), this._layBy ||= {}), off = v.latBase + 2.1;
        if (!path.mainline || !E?.canShelter || E.canShelter(q.x + Math.cos(q.yaw) * off, q.z - Math.sin(q.yaw) * off, q.y, v.dims.W * .6)) { v.stopT = 6 + R() * 10; v.sig = 1; }
      }
      // monsoon: some bikers pull over under a flyover / bridge deck and wait for the rain to ease
      if (E && v.type === 'bike' && !onRing && v.lane % 2 === 1 && (path.mainline || !path.open) && !v.plan) {
        if (E.rainPark > 0.05 && !(v.stopT > 0) && v.rank < 0.45 * E.rainPark && R() < dt * 1.5 && E.overhead?.(v.x, v.z, v.y)) {
          const q = path.sample(path.wrap(v.s + Math.max(5, v.speed * 1.4)), this._layBy ||= {});
          const offset = v.latBase + 2.1;
          const x = q.x + Math.cos(q.yaw) * offset, z = q.z - Math.sin(q.yaw) * offset;
          if (!E.canShelter || E.canShelter(x, z, q.y, v.dims.W * .6)) {
            v.stopT = 40 + R() * 90; v.sig = 1; v.rainStop = true; v.shelterApproach = 6;
          }
        } else if (v.rainStop && E.rainPark < 0.05) { v.rainStop = false; v.stopT = Math.min(v.stopT || 0, 1 + R() * 6); }
      }
      // A nearby emergency vehicle approaching from behind gets priority.
      const urgent = this.priorityVehicle;
      if (urgent && !v.jacked && !onRing && !v.plan && this.shouldYield(v, urgent)) {
        // The lateral pull needs forward movement. Let a stopped driver
        // start rolling again instead of renewing a stop in the travel lane.
        if (v.speed > .5 || v.pull > 2) v.stopT = Math.max(v.stopT || 0, 1.4);
      }
      if (v.stopT > 0) {
        // Roll on along the lane past anything standing at the kerb, and pull in behind it or beyond it.
        if (!((v.pull || 0) < 2.1) || this.kerbFree(v, obstacles)) v.pull = Math.min(2.1, (v.pull || 0) + dt * Math.min(1, v.speed * 0.22));
        const pulledOver = v.lat + v.latOff >= v.latBase + 1.72 &&
          (!v.rainStop || !E?.canShelter || E.canShelter(v.x, v.z, v.y, v.dims.W * .6));
        if (v.rainStop && !pulledOver && (v.shelterApproach -= dt) <= 0) {
          // A queue or barrier can prevent the pull-out. Join the lane again.
          v.rainStop = false; v.stopT = 0; v.sig = 0;
        } else {
          target = (v.rainStop ? pulledOver : v.pull > 2 || v.speed < .14) ? 0 : Math.min(target, 4.2);
          if (target === 0 && (!v.rainStop || pulledOver)) {
            v.stopT -= dt;
            if (v.stopT <= 0) { v.rainStop = false; v.sig = v.indic ? -1 : 0; }
          }
        }
      } else if (v.pull) { v.pull = Math.max(0, v.pull - dt * Math.min(0.76, v.speed * 0.14)); if (v.pull < 0.1 && v.sig === -1 && !v.plan) v.sig = 0; }
      const leadV = v.leadV || 0;
      // behind something standing still that is not part of the queue (a parked or stopped car) a driver leaves
      // room to steer out round it
      const room = v.leadKind === 'obs' && leadV < 0.5 && v.lead?.dims ? path.mainline ? 3 : 5 : 0;
      const cushion = 2.6 + room + Math.max(0, v.speed - leadV) * 0.58 + v.speed * 0.42 * eHead * (v.mind?.spacing ?? 1);
      let safe = Math.sqrt(Math.max(0, leadV * leadV + 2 * eDecel * (v.gap - cushion)));
      // Ease forward at walking pace when a parallel lane change leaves both
      // cars alongside each other. The footprint check still guards each step.
      if (v.leadKind === 'side' && leadV < .3 && v.speed < 1 && v.lead &&
          Math.cos(v.yaw - v.lead.yaw) > .91 && v.gap > -.12) safe = Math.max(safe, .72);
      // Two noses in each other's way where streets meet, each waiting for the other. Whoever is less far in rolls
      // back and the other eases past.
      const facing = v.leadKind === 'side' && v.lead.lead === v && v.lead.leadKind === 'side' && v.speed < 1 && v.lead.speed < .2 &&
        Math.cos(v.yaw - v.lead.yaw) <= .91 && Math.max(v.stuck, v.lead.stuck) > 3;
      // Something that does not drive off stands on the way round the corner.
      if (v.turnProgress && v.turnEdge && v.leadKind === 'obs' && leadV < .3 && v.lead && (v.lead.active === undefined || v.lead.stalled > 5) && v.speed < .4 &&
          !v.yieldTo && this.age - v.stillAt > 6) this.leaveTurn(v, path);
      const givesWay = facing && (v.gap < v.lead.gap || (v.gap === v.lead.gap && v.id > v.lead.id));
      if (facing && !givesWay) safe = Math.max(safe, .72);
      // pulling out round the stopped car it was stuck behind: creep on while the nose swings clear of it
      // (the footprint check below still stops it short of touching), instead of waiting for it to move
      const round = v.pullOut && v.lead && v.lead === v.pullFrom;
      const skirting = v.skirtTo && v.lead === v.skirtFor;
      // once its line clears the body it is alongside, not behind
      const abreast = skirting && Math.abs(v.lat) < .35;
      target = Math.min(target, round || skirting ? (v.gap > 0.9 || abreast ? 2.4 : skirting && v.gap > .3 ? .8 : 0) : safe);
      if (v.skirtTo) target = Math.min(target, 3.6);
      const swinging = v.pullOut || v.skirtTo || Math.abs(v.lat) > .5;
      const wedged = !v.yieldTo && (givesWay && v.stuck > 3) || (v.stuck > 6 + v.rank * 4 && this.age - v.refused < .3);   // corner to corner with another driver
      if (!abreast && (wedged || (!v.turnProgress && (v.gap < 1.6 && leadV < .3 && v.stuck > (swinging && standing ? 1.5 : 4) && (standing || v.pullOut)))) && this.age > (v.backAt || 0)) {
        // Back off as far as this car needs to swing out in one go, two lock-to-lock arcs.
        const run = 2.2 * Math.sqrt(Math.max(1.1, v.dims.L * .6) * 1.4 * (swinging ? Math.abs(v.lat) : 2.5));
        v.backT = wedged ? 2 : THREE.MathUtils.clamp((run - v.gap) / .85, 1.5, 7); v.backAt = this.age + v.backT + 4;
      }
      // still well off the new lane's line (pulling out round something): roll out slowly, the wheel on lock
      if (v.pullOut && Math.abs(v.lat) < 0.6) v.pullOut = false;
      if (v.pullOut) target = Math.min(target, 2.4 + 5 * (1 - Math.min(1, Math.abs(v.lat) / 3)));
      if (v.passing) { if (v.passing.yieldTo === v) target = Math.min(target, 1.8); else v.passing = null; }
      if (v.yieldTo) { if (this.letThrough(v)) v.yieldTo = null; else target = 0; }
      if (v.mind) {
        target=Math.min(target,v.mind.cap);
        if (v.mind.state==='accident') v.hazard=true;
      }
      let edge=v.mind?.route?.turns[0];
      if(edge && (edge.path!==path || v.s>edge.from+.01)) {
        v.mind.route=null;edge=null;v.turnProgress=v.turnAside=0;
      }
      // The mapped street runs out here. Drive on into the next one instead of disappearing at its last metre.
      const left = path.open ? path.len - v.s : Infinity;
      if (!edge && left < (path.blind ? 220 : 60)) {
        if (v.onward && (v.onward.path!==path || v.s>v.onward.from+.01)) { v.onward=null; v.onwardFrom=null; v.turnProgress=v.turnAside=0; }
        if (v.onwardFrom!==path) { v.onwardFrom=path; v.wayAt=this.age+2; v.onward=this.wayOn(v,path); }
        else if (!v.onward && this.age>v.wayAt) {   // past its last corner: look further round, and roll back if that needs more room
          v.wayAt=this.age+3; v.onward=this.wayOn(v,path,true);
          if (!v.onward) path.blind=true;   // nobody else is sent down here
          if (!v.onward && left<12 && v.speed<.2 && !v.yieldTo && this.age>(v.backAt || 0)) {
            // Far enough to reach the last corner of the street again, when there is one close by.
            let run = 7;
            for (const e of this.living.dispatch.nav.exits(path)) if (v.s - e.from < 12) run = Math.min(run === 7 ? 15 : run, Math.max(7, v.s - e.from + 3));
            v.backLeft=run; v.backT=run/.85+1; v.backAt=this.age+v.backT+6;
          }
        }
        edge=v.onward;
      }
      if(edge && edge.from-v.s<24) target=Math.min(target,edge.back ? 2.6 : 4);
      // Wait at the corner for whoever is coming through. Too close to stop for it means already committed.
      if (edge && !v.turnProgress) {
        const left = edge.from - v.s;
        if (left < 9 && left > .2 + v.speed * v.speed / 9 && !(v.ghost > 0) && !this.turnClear(v, edge, left)) { target = Math.min(target, Math.sqrt(4 * Math.max(0, left - .6))); v.cornerAt = this.age; }
      }
      const ending = !edge && left < 60 && focus && fromFocus < 260 && this.inView(v);
      if (ending) target = Math.min(target, Math.sqrt(4 * Math.max(0, left - 9)));
      if (v.condition) {
        const health = v.condition.health;
        if (!health) {
          target = 0;
          v.hazard = true;
          v.plan = null;
          v.accel = Math.min(0, v.accel || 0);
        } else target *= Math.min(1, .28 + health * .012);
      }
      if (v.jacked) target = 0;   // being dragged out of it
      let wantedAccel = THREE.MathUtils.clamp((target - v.speed) * 1.25, -6.3, TYPES[v.type].accel * 0.52);
      if(this.living && !v.mech) wantedAccel=limitAcceleration(v,wantedAccel,this.living.env.wetness || 0);
      // Nobody eases onto the pedal when the car in front has all but stopped.
      const slow = Math.min(v.speed, v.leadV || 0), need = (v.speed * v.speed - slow * slow) / (2 * Math.max(.5, v.gap - 1.5));
      const jerk = v.gap < Math.max(5, v.speed * 0.49) || need > 2.6 ? 20 : 5.5;
      const a0 = v.accel || 0;
      v.accel = a0 + THREE.MathUtils.clamp(wantedAccel - a0, -jerk * dt, jerk * dt);
      const waitingForGreen = signalGap < Infinity;
      const nextSpeed = v.condition?.health === 0 && v.speed < .15 ? 0 :
        Math.min(Math.sqrt(9 * signalGap), Math.max(0, v.speed + v.accel * dt));
      const ds = Math.min(signalGap, (v.speed + nextSpeed) * dt * 0.5);
      v.speed = nextSpeed;
      v.braking = v.accel < -0.72 || v.gap < 4.6 || (waitingForGreen && v.speed < 1);
      if (path.open && !edge && v.s + ds >= path.len - (ending ? 1 : 1.8)) {
        if (!ending) { this.hide(v); continue; }
        v.speed = 0;   // nowhere to go on to: wait at the end until nobody is looking
      } else v.s = path.wrap(v.s + ds);
      // lane changes on straights: overtaking, getting round something stopped, drifting back left
      const indicating=!!v.sig;
      v.cool -= dt;
      if (edge) {
        v.plan=null;
        if(edge.from-oldS<20) v.sig=Math.sign(Math.sin(edge.end.yaw-edge.start.yaw));
      } else if (v.plan) {   // indicate first, then go when the gap is there
        v.plan.t -= dt;
        if (v.plan.t <= 0) {
          if (Math.abs(v.lat) < 0.5 && (!onRing || v.plan.sq) && this.laneClear(v, v.plan.nl, obstacles, v.plan.sq)) { this.changeLane(v, v.plan.nl, ds); v.pullOut = v.plan.sq; v.pullFrom = v.plan.sq ? v.lead : null; v.plan = null; }
          else if (v.plan.t < -2.5) { v.plan = null; v.sig = 0; }
        }
      } else if (v.mind?.squeeze && !onRing && path.mainline && path.adjacent>=0 && !v.stopT && !v.pull &&
                 v.change>=1 && Math.abs(v.lat)<.3 && this.laneClear(v,path.adjacent,obstacles,true)) {
        v.plan={nl:path.adjacent,t:.22,sq:true,risky:true}; v.cool=6;
      } else if (yieldLane && !onRing && !v.stopT && !v.pull && v.change >= 1 &&
                 Math.abs(v.lat) < .3 && this.laneClear(v, path.adjacent, obstacles)) {
        v.plan = { nl: path.adjacent, t: .55, sq: false };
        v.sig = Math.sign(path.adjacent - v.lane);
        v.cool = 5;
      } else if (v.cool < 0 && Math.abs(v.lat) < 0.32 && (!path.open || path.mainline) && !(v.stopT > 0)) {
        // Stuck behind something that isn't moving (a parked car, an auto loading up, the player's car): edge out,
        // even on the chowk approach as long as the road is still straight there.
        const blocked = v.lead && v.leadKind !== 'zone' && leadV < 0.5 && v.gap < 14 && v.speed < 3 && path.straight(v.s, 40);
        const impulse = !onRing && v.pers > 1.07 && R() < dt * 0.026;   // aggressive drivers switch lanes just because
        const slowLead = !onRing && v.gap < 25 && v.lead && leadV < v.des * v.pers - 2;
        const keepLeft = !onRing && (path.mainline ? v.lane % 2 === 0 : v.lane === 0) && v.gap > 35 && R() < dt * (v.type === 'truck' || v.type === 'bus' ? 0.3 : path.mainline ? 0.12 : 0.02);
        if ((v.speed > 3 || blocked) && (impulse || blocked || slowLead || keepLeft)) {
          v.cool = 3 + R() * 3;
          const dirs = keepLeft && !blocked && !slowLead ? [1] : R() < 0.5 ? [-1, 1] : [1, -1];
          for (const d of dirs) {
            const nl = v.lane + d;
            if (path.mainline ? nl !== path.adjacent : nl < 0 || nl >= C.LANE_X.length) continue;
            if (v.type === 'auto' && (path.mainline ? nl % 2 === 0 : nl === 0) && !blocked) continue;   // autos keep left unless something blocks them
            if (this.laneClear(v, nl, obstacles, blocked)) {
              v.plan = { nl, t: blocked ? 1.1 + R() * 0.9 : 0.45 + R() * 0.9, sq: blocked };   // a blocked driver indicates, looks, then goes
              v.sig = v.indic || blocked ? d : 0;
              break;
            }
          }
        }
      }
      v.change = Math.min(1, (v.change ?? 1) + dt * 1.3);
      // the indicator goes off once the car is settled in its new lane (wheel straight), as a stalk self-cancels
      if (!v.plan && v.change > 0.9 && Math.abs(v.lat) < 0.35 && Math.abs(v.steer || 0) < 0.05 && Math.abs(v.sig) === 1 && !(v.stopT > 0) && !(v.pull > 0.1)) v.sig = 0;
      // Lateral motion is driven, not slid: the offset from the lane line only changes as the car rolls forward
      // along its heading, and the heading only turns as fast as the front wheels allow (kinematic bicycle).
      const prevOff = v.lane !== oldLane ? v.lat + v.latOff : oldLat + oldOff;
      const prevPathYaw = v.pyaw;
      const turning=edge && (v.turnProgress || v.s>=edge.from);
      let f, aside=0;
      if(turning) {
        const len=edge.length ?? Math.hypot(edge.end.x-edge.start.x,edge.end.z-edge.start.z);
        f=Math.min(1,(v.turnProgress || 0)+(v.turnProgress?ds:v.s-edge.from)/len);
        aside=v.turnAside;
        if(this.age<v.asideUntil) aside=THREE.MathUtils.clamp(aside+v.asideSide*ds*.6,-1.7,1.7);
        if(!v.turnProgress) v.turnLean=THREE.MathUtils.clamp(angleDelta(oldYaw,edge.start.yaw),-.75,.75);
        v.turnEdge=edge;
        this.living.dispatch.nav.turn(edge,f,v);
        const offset=(oldLat+oldOff)*(1-f)+aside; v.latOff=oldOff;   // weaving and filtering wait until it is round
        v.x+=Math.cos(v.yaw)*offset;v.z-=Math.sin(v.yaw)*offset;
        v.yaw+=v.turnLean*Math.max(0,1-f*2.5);   // it comes in at the heading it has, not at the lane's
        if(this.surfaceAt) v.y=this.surfaceAt(v.x,v.z,v.y);
        v.pyaw=v.yaw; v.s=edge.from;
        v.steer=THREE.MathUtils.clamp(Math.atan2(angleDelta(v.yaw,oldYaw)*v.dims.L*.6,Math.max(.01,ds)),-.6,.6);
      } else {
        this.place(v);
        this.steerAlongPath(v, dt, ds, prevOff, oldYaw, prevPathYaw);
      }
      // A lane change and a junction share the same footprint check.
      const previous = this._previousRoom ||= {};
      previous.x=oldX; previous.z=oldZ; previous.c=Math.cos(oldYaw); previous.s=Math.sin(oldYaw);
      const skin=v.passing ? .04 : .12;   // somebody waits for this one to squeeze past
      previous.hw=v.dims.W/2+skin*.25; previous.hl=v.dims.L/2+skin;
      this.contactStep=false; this.blocker=null;
      // The last bit of a corner is the new lane already, and nobody asks a lane for its walls.
      // Whoever is within a hand of a wall already, on the line or beside it, gets away from it by driving on.
      let walled = turning && f < .92 && this.local && !this.local.clearAt(v);
      if (walled && this.giveOf(v)) {
        const slim = this._slimAt ||= { dims: {} };
        slim.x = v.x; slim.y = v.y; slim.z = v.z; slim.yaw = v.yaw;
        const give = this.giveOf(v); slim.dims.W = v.dims.W - give * 2; slim.dims.L = v.dims.L - give * 3;
        walled = !this.local.clearAt(slim);
      }
      if (walled) {
        const stood = this._stoodAt ||= {};
        stood.x=oldX; stood.y=oldY; stood.z=oldZ; stood.yaw=oldYaw; stood.dims=v.dims;
        walled = this.local.clearAt(stood);
      }
      if (walled || !(this.roomAt(v, obstacles, skin, true, previous) || (!turning && this.keepAbreast(v, path, ds, obstacles, skin, previous, oldX, oldZ, oldYaw)))) {
        if (turning) this.edgeOver(v);
        if (this.contactStep) {   // paint on paint: count it as standing, or neither of them ever thinks of backing off
          v.braking=true; v.refused=this.age; v.refusedBy=this.blocker;
          v.stuck=v.speed<.4 ? v.stuck+dt : 0;
          continue;
        }
        v.s = oldS; v.lane = oldLane; v.lat = oldLat; v.latOff = oldOff;
        this.place(v);
        v.x = oldX; v.y = oldY; v.z = oldZ; v.pitch = oldPitch; v.yaw = oldYaw; v.steer = oldSteer;
        // Close up to a moving car at its speed. Stopping dead in a live lane put the next driver into the boot.
        const ahead = this.blocker?.dims && this.blocker;   // a post or a person does not drive off
        v.speed = ahead ? Math.min(oldSpeed, Math.max(0, (ahead.speed || 0) * Math.cos(ahead.yaw - v.yaw) - .5)) : 0;
        v.accel = -Math.min(5.5, (oldSpeed - v.speed) / dt); v.braking = true;
        v.leadKind ||= 'room'; v.refused = this.age; v.refusedBy = this.blocker;
        if (turning && !ahead && v.turnProgress && this.age - v.stillAt > 5) this.leaveTurn(v, path);
      } else {
        if(turning) {
          v.turnProgress=f; v.turnAside=aside;
          if(f>=1) {
            v.routeLane ??= oldLane;
            v.lane=edge.lane ?? this.living.dispatch.nav.index.get(edge.dest);v.s=edge.to;
            v.turnProgress=0;v.lat=aside-v.latOff;v.turnAside=0;v.sig=0;
            if(edge===v.onward) v.onward=v.onwardFrom=null;
            else {v.mind.route.turns.shift();this.living.journeys.stats.transfers++;}
          }
        }
        this.reindex(v);
        if (path.checks && v.mind && v.speed>path.checkSpeed*1.1 &&
            path.checks.some(s=>oldS<s && v.s>=s)) this.living.violation(v,'checkpoint speeding');
        if (ds>ignoredRed) this.living?.violation(v,'red light');
        if (!turning && v.mind && v.lane!==oldLane) {
          v.mind.merge={lane:v.lane,indicating,until:this.age+6};
        }
        const merge=v.mind?.merge;
        if (merge && (Math.abs(v.lat+v.latOff)<1.4 || this.age>merge.until)) {
          if (v.lane===merge.lane && this.age<=merge.until) this.living.merge(v,merge.indicating);
          v.mind.merge=null;
        }
      }
      // Preserve queues during a red phase. For other prolonged stops,
      // out of sight it quietly respawns, in sight a junction standoff gets nudged through.
      if (!waitingForGreen && v.speed < 0.4 && !(v.stopT > 0)) v.stuck += dt; else v.stuck = 0;
      if (v.stuck > 6 && !(v.condition?.burnUntil > this.physics?.t) && !v.mind?.pursuit && !(v.mind?.hold>this.living?.t) && !this.inView(v)) { this.hide(v); v.respawn = 0.5 + R(); this.stats.watchdog++; continue; }
      if (v.leadKind === 'zone' && v.speed < 1.5) v.wait += dt; else if (v.speed > 3) v.wait = 0;
      // Rolling to and fro on the spot is standing too.
      if (waitingForGreen || v.stopT > 0 || (v.x - v.stillX) ** 2 + (v.z - v.stillZ) ** 2 > 4.8) { v.stillAt = this.age; v.stillX = v.x; v.stillZ = v.z; }
      else if (this.age - v.stillAt > 3.5 && this.age > v.ringAt) { v.ringAt = this.age + .7 + v.rank * .6; this.untangle(v); }
      if (v.stuck > STUCK_GHOST && v.leadKind === 'zone') { v.wait += 4; v.stuck = STUCK_GHOST - 3; }
      const travelled = Math.hypot(v.x - oldX, v.z - oldZ);
      const turnRate = angleDelta(v.yaw, oldYaw) / Math.max(dt, 0.001);
      const bank = v.type === 'bike' ? THREE.MathUtils.clamp(-Math.atan(turnRate*v.speed/9.81), -.49, .49) : -turnRate*v.speed*.0034;
      if(this.living && v.type!=='bike') suspension(v,turnRate,dt);
      else v.roll = THREE.MathUtils.damp(v.roll || 0, bank, 7, dt);
      v.distance = (v.distance || 0) + travelled;
      v.wrot = (v.wrot + travelled / v.wr) % (Math.PI * 2);
    }
  }

  // Bumper distance it takes to lose this much closing speed without a panic stop.
  runIn(closing) {
    return closing > 0 ? closing * closing / (1.6 * (this.env?.decel ?? 3.75)) + closing * .5 + 2.5 : 0;
  }

  // Out of sight is not out of the way: whoever is already driving here has to be able to stop for the new
  // arrival, and it for them. Returns the speed to arrive at, or -1 when a car behind is coming up too fast.
  arrivalSpeed(v, path, speed) {
    const fx = Math.sin(v.pyaw), fz = Math.cos(v.pyaw);
    const near = this.near(v.x, v.z, 80, this._arriveNear ||= []);
    const along = b => {
      if (b === v || !b.active || !sameLevel(v.y, v.dims.H, b)) return 0;
      if (b.lane === v.lane) return this.rel(path, b.s - v.s);
      const dx = b.x - v.x, dz = b.z - v.z;
      if (Math.cos(b.yaw - v.pyaw) < .5 || Math.abs(dx * fz - dz * fx) > (v.dims.W + b.dims.W) / 2 + .38) return 0;
      return dx * fx + dz * fz;
    };
    for (const b of near) {
      const d = along(b); if (d <= 0) continue;
      const gap = d - (v.dims.L + b.dims.L) / 2;
      while (speed > 0 && this.runIn(speed - (b.speed || 0)) > gap) speed = Math.max(0, speed - 1);
    }
    for (const b of near) {
      const d = along(b); if (d >= 0) continue;
      if (this.runIn((b.speed || 0) - speed) > -d - (v.dims.L + b.dims.L) / 2) return -1;
    }
    return speed;
  }

  // Whether v can swing through a junction without cutting up a driver who could no longer stop for it.
  turnClear(v, edge, left) {
    const nav = this.living.dispatch.nav, pose = this._turnPose ||= {}, at = this._turnAt ||= {};
    const len = edge.length ?? Math.hypot(edge.end.x - edge.start.x, edge.end.z - edge.start.z);
    const pace = edge.back ? 2.2 : 3.4, slice = len / pace / 8;
    for (const b of this.near(v.x, v.z, 45, this._turnNear ||= [])) {
      if (b === v || !b.active || b.wreck || !sameLevel(v.y, v.dims.H, b)) continue;
      if (b.lane === v.lane) {   // Two abreast on one lane do not fit round a corner together. The one in front goes first.
        const ahead = b.s - v.s + (b.turnProgress ? b.turnProgress * len : 0), side = b.lat + b.latOff - v.lat - v.latOff;
        if (v.stuck < 8 && (ahead > 0 || (ahead === 0 && b.id < v.id)) && ahead < (v.dims.L + b.dims.L) / 2 + .8 &&
            Math.abs(side) < (v.dims.W + b.dims.W) / 2 + 1.6) { v.cornerFor = b; return false; }
        continue;
      }
      if (b.turnProgress) continue;
      if (b.speed < 2) {   // The street it wants is full. Wait here, not across the junction.
        nav.turn(edge, 1, pose);
        const dx = b.x - pose.x, dz = b.z - pose.z;
        if (v.stuck < 8 && Math.abs(dx * Math.sin(pose.yaw) + dz * Math.cos(pose.yaw)) < (v.dims.L + b.dims.L) / 2 && Math.abs(dx * Math.cos(pose.yaw) - dz * Math.sin(pose.yaw)) < (v.dims.W + b.dims.W) / 2) { v.cornerFor = b; return false; }
        continue;
      }
      // After ten seconds at the corner a driver noses out, and the oncoming ones have to brake a little harder.
      const path = this.paths[b.lane], stop = (b.speed * b.speed / 6 + b.speed * .5) * Math.max(.55, Math.min(1, 1.3 - (this.age - v.stillAt) * .03)), off = b.lat + b.latOff;
      for (let f = .25; f <= 1; f += .25) {
        nav.turn(edge, f, pose);
        const run = b.speed * (left + f * len) / pace;
        path.sample(path.wrap(b.s + run), at);
        const s = Math.sin(at.yaw), c = Math.cos(at.yaw), dx = pose.x - at.x - c * off, dz = pose.z - at.z + s * off;
        const ts = Math.abs(Math.sin(pose.yaw - at.yaw)), tc = Math.abs(Math.cos(pose.yaw - at.yaw));
        const wide = (v.dims.L * ts + v.dims.W * tc + b.dims.W) / 2 + .3, long = (v.dims.L * tc + v.dims.W * ts + b.dims.L) / 2 + .5;
        const along = dx * s + dz * c;
        if (Math.abs(dx * c - dz * s) < wide && Math.abs(along) < long + b.speed * slice && run + along - long < stop) { v.cornerFor = b; return false; }
      }
    }
    return true;
  }

  laneClear(v, nl, obstacles, squeeze = false) {
    const path = this.paths[v.lane], receiving = this.paths[nl];
    if (!receiving) return false;
    let x = C.LANE_X[nl] * Math.sign(v.x || 1), z = v.z, yaw = v.yaw, y = v.y;
    if (path.mainline) {
      const near = receiving.nearest(v.x, v.z, v.s * receiving.len / path.len, this.laneWindow ?? 72);
      ({ x, z, yaw, y } = receiving.sample(near, this._receivingLane ||= {}));
    }
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const half = b => (v.dims.L + (b.dims?.L ?? 1)) / 2, own = path.mainline ? (v.x - x) * fz - (v.z - z) * fx : v.latOff;
    const check = b => {
      if (b === v || Math.abs(b.y - y) > 2.5) return false;
      const dx = b.x - x, dz = b.z - z;
      let lateral = path.mainline ? Math.abs(dx * fz - dz * fx) : Math.abs(dx);
      // Both this driver and somebody still crossing into that lane take up everything between where they are and
      // where they are heading.
      if (b.lane === nl && !b.wreck) {
        const from = b.lat + b.latOff, to = b.latOff;
        lateral = Math.min(lateral, Math.max(0, Math.min(from, to) - Math.max(own, v.latOff), Math.min(own, v.latOff) - Math.max(from, to)));
      }
      const width = path.mainline ? v.dims.W / 2 + (b.dims ? b.dims.W / 2 : b.r ?? .5) + .38 : 2.2;
      // From well over to one side of its own lane it also cuts across whoever is coming up beside it there.
      if (path.mainline && b.lane === v.lane && !b.wreck) {
        const side = dx * fz - dz * fx;
        if (Math.abs(side - own) > width - .3 && (side - own) * (side - v.latOff) < 0) lateral = 0;
      }
      if (lateral > width) return false;
      const d = dx * fx + dz * fz;
      // Pushing in takes less room, but never less than whoever is behind needs to brake.
      const brake = closing => closing > 0 ? half(b) + closing * closing / 9 + closing * .4 + 1 : 0;
      return squeeze ? d > -Math.max(5 + (b.speed || 0) * .8, brake((b.speed || 0) - v.speed)) && d < Math.max(9, brake(v.speed - (b.speed || 0))) :
        d > -Math.max(14, half(b) + this.runIn((b.speed || 0) - v.speed)) && d < Math.max(22, half(b) + this.runIn(v.speed - (b.speed || 0)));
    };
    const near = this.near(x, z, squeeze ? 28 : 60, this._lcNear ||= []);
    for (let i = 0; i < near.length; i++) if (check(near[i])) return false;
    for (let i = 0; i < obstacles.length; i++) if (check(obstacles[i])) return false;
    return true;
  }

  // Respawn out of sight. Most join the tail of an existing bunch so the road keeps busy and empty stretches.
  tryRespawn(v, focus, obstacles) {
    const path = this.paths[v.lane], list = this.byLane?.[v.lane] || [];
    const bubble = focus && this.bubble && v.lane < this.bubble.lanes ? this.bubble : null;
    const local = path.localSpeed && this.local?.windows.get(v.lane);
    if ((path.localSpeed && !local) || path.blind) return;
    // Neighbourhood lanes are laid as the player arrives. Settle them on the street before the first car.
    if (path.residential && !path.fitted && this.fitLane) { path.fitted = true; this.fitLane(path, 2); }
    const feedFrom = local && (local.filling ? local.lo : Math.max(local.lo, local.s - 123));
    const feedTo = local && (local.filling ? local.hi : Math.min(local.hi, local.s - 55));
    const near = local ? (local.filling ? 18 : 55) : bubble?.near ?? 320;
    const saved=this.living?.journeys.candidate(v,local);
    for (let tries = 0; tries < 32; tries++) {
      // A journey gets first refusal at its predicted position. It still
      // has to pass visibility, height, occupancy and streaming guards.
      if (!tries && saved) v.s=saved.s;
      else if (local) {
        if (feedTo <= feedFrom) break;
        // Seed busy streets close to the focus first. Fall back to the whole
        // window if these slots are blocked, retaining all clearance checks.
        if (local.filling && local.busy && tries < 6) {
          const lo = Math.max(feedFrom, local.s - 108), hi = Math.min(feedTo, local.s + 85);
          v.s = lo + R() * (hi - lo);
        } else v.s = feedFrom + R() * (feedTo - feedFrom);
      } else if (tries === 0 && !focus) { /* keep the constructor's platoon spot */ }
      else if (list.length && R() < 0.65 && !bubble?.dress) {
        const b = list[(R() * list.length) | 0];
        v.s = path.wrap(b.s - (b.dims.L + v.dims.L) / 2 - 3 - R() * 9);
      } else if (bubble) {
        // upstream more often than not, so most new arrivals are heading for the player
        const d = bubble.near + R() * (bubble.reach - bubble.near - 60);
        v.s = path.wrap(bubble.s[v.lane] + (R() < 0.64 ? -d : d));
      } else v.s = path.open && R() < 0.5 ? R() * Math.min(path.len, 300) : R() * path.len;
      v.lat = 0; v.filt = 0; v.filtT = 0; v.pull = 0; v.stopT = 0;
      this.place(v);
      const away = focus ? Math.hypot(v.x - focus.x, v.z - focus.z) : 0;
      if (focus && away < near) continue;
      if (bubble && away > bubble.reach - 40) continue;
      v.yaw = v.pyaw;
      // never where it can be seen arriving, unless the whole stretch is being dressed at once
      const dress = bubble?.dress || (local?.filling && (this.age < this.dressUntil || away > 180));
      if (focus && !dress && (local || bubble || tries < 28) && this.inView(v) && !this.behindWall(v)) continue;
      if (!this.roomAt(v, obstacles, 2.5) || (local && !this.local.clearAt(v))) continue;
      const speed = this.arrivalSpeed(v, path, local ? Math.min(v.des, path.localSpeed) * .55 : v.des * .7);
      if (speed < 0) continue;
      // Past the last corner of a street that ends there is nowhere to go on to.
      if (focus && path.open && !path.mainline && path.len - v.s < 60 && !this.wayOn(v, path)) continue;
      v.speed = speed; v.active = true; v.stillAt = this.age; v.stuck = 0; v.ghost = 0; v.plan = null; v.sig = 0; v.steer = 0; v.kp = 0; v.bendTimer = 0; v.pullOut = false;
      if(!tries && saved) this.living.journeys.resume(v);
      this.reindex(v);
      return;
    }
    v.respawn = 2;
  }

  // The mapped road is far longer than anyone can see, so its traffic keeps to a stretch around the
  // player (this.bubble = { lanes, reach, near, s: [] }). When the player arrives somewhere new (the
  // start, a respawn, fast travel) the stretch is dressed in one go; after that vehicles only ever
  // join out of sight.
  followBubble(bubble, focus, obstacles) {
    const jumped = !bubble.at || Math.hypot(focus.x - bubble.at.x, focus.z - bubble.at.z) > 250;
    (bubble.at ||= { x: 0, z: 0 }).x = focus.x; bubble.at.z = focus.z;
    // Lane anchors are used only at respawn, never for steering.
    if (!jumped && (focus.x - bubble.anchorX) ** 2 + (focus.z - bubble.anchorZ) ** 2 < 9) return;
    bubble.anchorX = focus.x; bubble.anchorZ = focus.z;
    for (let lane = 0; lane < bubble.lanes; lane++) {
      const path = this.paths[lane];
      bubble.s[lane] = path.nearest(focus.x, focus.z, jumped ? path.len / 2 : bubble.s[lane], jumped ? path.n : 40);
    }
    if (!jumped) return;
    bubble.dress = true; bubble.near = 45;
    for (const v of this.vehicles) {
      if (v.parked || v.lane >= bubble.lanes || v.rank > this.densFor(v, true)) continue;
      if (v.active) this.hide(v);
      this.tryRespawn(v, focus, obstacles);
    }
    bubble.dress = false; bubble.near = bubble.away;
  }

  selectDetails(candidates) {
    if (this.age < this.nextDetailScan) return;
    this.nextDetailScan = this.age + 0.17;
    const focalPixels = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.cam.fov * .5)));
    const minPx = this.quality.ultra ? 64 : 104;
    const maxN = this.quality.ultra ? 8 : this.quality.fast ? 2 : Math.max(1, 5 - (this.quality.budget || 0));
    const scored = (this._detailScored ||= []);
    scored.length = 0;
    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i], v = c.v;
      if (v.panelHits && c.d < 55) { scored.push({v,pixels:10000-c.d}); continue; }
      if (!this.quality.high || v.rigid) continue;
      const span = Math.max(v.dims.H, .73 * v.dims.L);
      const radius = this.details.has(v) ? 1.22 : 1;
      const pixels = focalPixels * span * radius / Math.max(1, c.d);
      if (pixels > minPx) scored.push({ v, pixels });
    }
    if (scored.length > 1) scored.sort((a, b) => b.pixels - a.pixels);
    const selected = (this._detailSelected ||= new Set());
    selected.clear();
    for (let i = 0; i < scored.length && i < maxN; i++) selected.add(scored[i].v);
    for (const [v, model] of this.details) {
      if (selected.has(v)) continue;
      model.group.visible = false;
      repair(model);
      model.group.removeFromParent();
      let list = this.detailPool.get(v.variant);
      if (!list) this.detailPool.set(v.variant, list = []);
      if (list.length < 2) list.push(model); else model.dispose();
      this.details.delete(v);
    }
    for (const v of selected) {
      if (this.details.has(v)) continue;
      const vd = A.veh[v.variant];
      if (this.quality.high && hasHighModel(v.variant) && (!vd.hi || !vd.hiReady)) {
        if (this.detailLoads.size < 1 && !this.detailLoads.has(v.variant)) {
          this.detailLoads.add(v.variant);
          loadHi(v.variant).then(async () => {
            if (vd.hi && this.warmModel) await this.warmModel(vd.hi);
            if (vd.hi) vd.hiReady = true;
          }).catch(error => console.warn('Vehicle warm-up', error))
            .finally(() => { this.detailLoads.delete(v.variant); });
        }
        continue;
      }
      if (this.detailLoads.has(v.variant)) continue;
      let model = this.detailPool.get(v.variant)?.pop();
      if (!model) {
        model = new PlayerVehicle(this.scene, v.type, v.variant, { traffic: true, plateId: v.plateId });
        if (v.type === 'bike') this.crew.dismiss(model);   // before its materials are compiled
        if (this.warmModel) {
          model.group.visible = false;
          this.warmModel(model.group).then(() => { model._warmed = true; }).catch(() => { model._warmed = true; });
        } else model._warmed = true;
      } else model._warmed = true;
      if (!model.group.parent) this.scene.add(model.group);
      model.group.visible = !!model._warmed;
      model.setPlate(v.plateId);
      this.details.set(v, model);
    }
  }

  // Lane heights can be either the rendered street or the deck below it.
  // Fit both axles of close traffic to the visible surface without changing physics or
  // pulling a wreck, parked car or underpass vehicle onto a different deck.
  // Returns the change in height. The change in slope is left in this.surfacePitch.
  surfaceOffset(v, distance) {
    this.surfacePitch = 0;
    if (!this.driveSurfaceAt || distance >= 26 || v.parked || v.wreck || v.rigid) return 0;
    const h = (v.dims?.L || 0) * .3, yaw = v.yaw || 0, sx = Math.sin(yaw) * h, sz = Math.cos(yaw) * h, drop = Math.sin(v.pitch || 0) * h;
    const front = this.driveSurfaceAt(v.x + sx, v.z + sz, v.y - drop) - v.y + drop, rear = this.driveSurfaceAt(v.x - sx, v.z - sz, v.y + drop) - v.y - drop;
    if (!(Math.abs(front) < .09) || !(Math.abs(rear) < .09)) return 0;
    const near = 1 - THREE.MathUtils.smoothstep(distance, 16, 26);
    if (h) this.surfacePitch = (rear - front) / (2 * h) * near;
    return ((front + rear) / 2 + .003 - TYRE_LIFT) * near;
  }

  // A patrol or an ambulance has a model of its own. Its tyres go on the drawn road like those of the traffic.
  showUnit(u, clock) {
    this.units.add(u);
    const cam = this.cam?.position, d = cam ? Math.hypot(u.x - cam.x, u.y - cam.y, u.z - cam.z) : Infinity;
    const y = u.y + this.surfaceOffset(u, d), own = u.pitch;
    u.pitch = (own || 0) + this.surfacePitch;
    u.model.showTraffic(u, this.night, clock, 1, y);
    u.pitch = own;
  }

  // Far down the road the cabin, the doors and the crew of such a model come to a few pixels, in twenty draw calls. There
  // it is drawn as the traffic's far cars are, all of them together, and only the light bar stays its own.
  showUnitsAfar(cam, night) {
    for (const u of this.units) {
      const { model } = u, seen = model.group.visible && model.group.parent, { position, quaternion } = model.group;
      const d = seen ? position.distanceTo(cam.position) : 0;
      const far = d > (u.afar ? 410 : 420) && !u.dead && !u.wreck && A.veh[model.variant]?.far;
      if (!far) { if (u.afar) { for (const part of u.afar) part.visible = part !== u.seat || !u.condition?.blown; u.afar = null; } continue; }
      if (!u.afar) {
        u.afar = [...model.chassis.children, ...model.body.children].filter((o) => o !== model.body && o !== u.bar && o.visible);
        for (const part of u.afar) part.visible = false;
      }
      let group = this.unitsAfar.get(far);
      if (!group) this.unitsAfar.set(far, group = this.batch(this.scene, far, 24, false));
      if (group.n >= 24) continue;
      const slot = group.n++, { W, H, L } = u.dims, lift = far.lift * H / far.H;
      this._e.set(model.slope || 0, 0, 0); this._q.setFromEuler(this._e).premultiply(quaternion);
      this._p.copy(position); this._p.y += lift;
      group.parts[0].setMatrixAt(slot, this._carTransform.compose(this._p, this._q, this._s.set(W / far.W, H / far.H, L / far.L)));
      group.paint[0]?.setColorAt(slot, u.pcol);
      const lamps = lampLevels(night, u.braking, this._level ||= {});
      group.head?.setColorAt(slot, this._color.setScalar(lamps.head));
      group.tail?.setColorAt(slot, this._color.setScalar(lamps.tail));
    }
  }

  // alpha blends each moving vehicle between its last two ticks (see src/core/interp.js)
  writeMatrices(alpha = 1) {
    const m = this._m, q = this._q, e = this._e, p = this._p, sc = this._s;
    const col = this._color, carTransform = this._carTransform;
    const night = this.lights ?? this.night, cam = this.cam, fogLamp = this.env?.fogLamp || 0;   // env-life: headlights on at dusk, in rain and fog
    const cx = cam.position.x, cz = cam.position.z;
    cam.updateMatrixWorld();
    const view = this._frustum ||= new THREE.Frustum();
    const bounds = this._visibilitySphere ||= new THREE.Sphere();
    view.setFromProjectionMatrix((this._viewMatrix ||= new THREE.Matrix4()).multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse));
    let bi = 0, contacts = 0, tails = 0;
    const blinkPhase = this.age * BLINK_HZ, level = this._level ||= {};
    for (const g of this.groups) { g.n = 0; g.nearShadow = false; if (g.caster) g.caster.count = 0; }
    this.crew.begin(this.age);
    const candidates = this._candidates ||= [];
    const candPool = this._candPool ||= [];
    candidates.length = 0;
    let poolIdx = 0;
    const consider = (v) => {
      const dx = v.x - cx, dz = v.z - cz, d2 = dx * dx + dz * dz;
      if (d2 > 160000) return;
      const d = Math.sqrt(d2);
      bounds.center.set(v.x, v.y + v.dims.H * .5, v.z);
      bounds.radius = Math.max(v.dims.L * .63, v.dims.H * .82) + .45;
      if (d <= 23 || view.intersectsSphere(bounds)) {
        let entry = candPool[poolIdx];
        if (!entry) entry = candPool[poolIdx] = { v: null, d: 0 };
        entry.v = v; entry.d = d;
        // A car behind the player can still cast a shadow onto the street.
        // Keep its caster, but skip body and seat batches well outside the
        // view. Keep full batches at dusk and on wet roads for light spill.
        entry.shadowOnly = false;
        if ((this.quality.limited || this.quality.balanced) && d > 6 && d <= 23 && v.renderNear.caster && night <= .03 && WET.wet <= .1) {
          // Include the contact quad and interpolation displacement. Keep
          // any uncertain instance and its occupants in the colour pass.
          bounds.radius += 2;
          if (!this.quality.limited) {
            const drift=v.wasSet?Math.hypot(v.x-v.wasX,v.y-v.wasY,v.z-v.wasZ):0;
            bounds.radius=Math.max(bounds.radius,Math.hypot(.85*v.dims.W,.6*v.dims.L,v.dims.H)+1)+drift;
          }
          entry.shadowOnly = !view.intersectsSphere(bounds);
        }
        candidates.push(entry);
        poolIdx++;
      }
    };
    const nearList = this.near(cx, cz, 405, this._nearBuf ||= []);
    for (let i = 0; i < nearList.length; i++) consider(nearList[i]);
    for (let i = 0; i < this.parking.length; i++) consider(this.parking[i]);
    this.selectDetails(candidates);
    for (const detail of this.details.values()) detail.group.visible = false;
    const load = this.quality.budget || 0;
    for (let ci = 0; ci < candidates.length; ci++) {
      const { v, d } = candidates[ci];
      const simX = v.x, simY = v.y, simZ = v.z, simYaw = v.yaw, simPitch = v.pitch, simRoll = v.roll, simRot = v.wrot;
      const blend = alpha < 1 && v.wasSet && v.active && (simX - v.wasX) ** 2 + (simZ - v.wasZ) ** 2 < 25;
      if (blend) {
        v.x = v.wasX + (simX - v.wasX) * alpha; v.y = v.wasY + (simY - v.wasY) * alpha; v.z = v.wasZ + (simZ - v.wasZ) * alpha;
        v.yaw = turn(v.wasYaw, simYaw, alpha); v.pitch = v.wasPitch + ((simPitch || 0) - v.wasPitch) * alpha;
        v.roll = v.wasRoll + ((simRoll || 0) - v.wasRoll) * alpha; v.wrot = turn(v.wasRot, simRot || 0, alpha);
      }
      const detail = this.details.get(v);
      const useDetail = detail && detail._warmed;
      const cutoff = this.paths[v.lane]?.localSpeed ? (this.quality.low ? 38 : this.quality.fast ? 40 : 57)
        : this.quality.fast ? 46 : this.quality.ultra ? 205 : this.quality.high ? 145 : this.quality.low ? 58 : this.quality.limited ? 78 : 118;
      // Keep simulation density unchanged under load. Switch distant cars
      // to their lightweight mesh earlier, with hysteresis at the boundary.
      const lodRange = this.quality.high ? cutoff : cutoff * (1 - .125 * load);
      const far = !useDetail && v.renderFar && d > lodRange + (v.wasFar ? -12 : 12);
      v.wasFar = Boolean(far);
      const group = far ? v.renderFar : v.renderNear;
      const renderY = v.y + this.surfaceOffset(v, d), slope = (v.pitch || 0) + this.surfacePitch;
      const dive = (v.dive || 0) - (v.accel || 0) * 0.0024;
      e.set(slope + dive, v.yaw,
        v.type === 'bike' && v.parked ? .14 : (v.roll || 0), 'YXZ');
      q.setFromEuler(e);
      p.set(v.x, renderY + (far ? v.farLift : v.lift), v.z);
      if (v.down) {   // it lies on its side: fallen-bike.js
        const { across, up } = lyingAt(v.variant, v.roll, this._lying ||= {});
        p.x += Math.cos(v.yaw) * across; p.y += up; p.z -= Math.sin(v.yaw) * across;
      }
      if (v.rigid && v.wreck) {
        q.slerpQuaternions(v.rigid.previous,v.rigid.q,alpha);
        p.set(0,(far?v.farLift:v.lift)-v.rigid.h,0).applyQuaternion(q);
        p.x+=v.x;p.y+=v.y+v.rigid.h;p.z+=v.z;
      }
      if (far) sc.fromArray(v.farScale); else sc.set(1, 1, 1);
      carTransform.compose(p, q, sc);
      // signal lamps: indicators blink on the signalling side (both for hazards), fog lamps in dense fog
      const dead = Boolean(v.condition?.blown);   // burnt out: no lamp of it works again until it is repaired
      const sig = dead ? 0 : v.hazard ? 2 : v.sig, blinkOn = sig && !v.parked && (blinkPhase + (v.hazard ? 0 : v.id * 0.37)) % 1 < 0.5;
      const fogOn = fogLamp > 0.05 && !dead && !v.parked && v.type !== 'bike' ? 0.3 + 0.7 * fogLamp : 0;
      const sigL = blinkOn && (sig === 2 || sig > 0) ? INDICATOR : 0, sigR = blinkOn && (sig === 2 || sig < 0) ? INDICATOR : 0;
      const shadowOnly = candidates[ci].shadowOnly && group.caster && !useDetail;
      if (shadowOnly) {
        group.caster.setMatrixAt(group.caster.count++, carTransform);
      } else if (useDetail) { detail.group.visible = true; (v.lampSig ||= [0, 0, 0]).splice(0, 3, sigL, sigR, fogOn); const own = v.pitch; v.pitch = slope; detail.showTraffic(v, night, this.age, alpha, renderY); v.pitch = own; syncDents(detail,v); }
      else {
        const slot = group.n++;
        group.nearShadow ||= d < 52;
        if (group.caster && d < 70) group.caster.setMatrixAt(group.caster.count++, carTransform);
        group.parts[0].setMatrixAt(slot, carTransform);
        group.paint[0]?.setColorAt(slot, v.pcol);
        for (const ids of group.registrations) ids.setX(slot, v.plateId);
        group.wheels[0]?.geometry.attributes.wspin.setXYZW(slot, v.wrot || 0, v.steer || 0, v.wreck ? 0 : dive, v.type === 'bike' || v.wreck ? 0 : v.roll || 0);
        // lamps glow from the lens surface: unlit by day, low beam + tail at dusk / night / rain / fog,
        // brake lamps over the tail lamps; a burnt-out vehicle's lenses are sooty (negative level)
        const lamps = lampLevels(v.parked ? 0 : night, v.braking && !v.parked, level);
        group.head?.setColorAt(slot, col.setScalar(dead ? -1 : lamps.head));
        group.tail?.setColorAt(slot, col.setScalar(dead ? -1 : lamps.tail));
        group.aux?.setColorAt(slot, dead ? col.setRGB(0, 0, 0) : packLamps(col, sigL, sigR, fogOn, lamps.low, lamps.tail));
      }
      if (v.type === 'bike' && !v.parked) {
        this.crew.cast(v);
        this.crew.draw(v, useDetail ? this.crew.saddle(detail) : carTransform, d, shadowOnly, useDetail ? v.steer || 0 : 0);
      }
      if (!shadowOnly && d < 155) {
        p.set(v.x, renderY + .043, v.z);
        e.set(slope, v.yaw, 0, 'YXZ');
        sc.set(v.dims.W * 1.7, 1, v.dims.L * 1.2);
        (this._contactQ ||= new THREE.Quaternion()).setFromEuler(e);
        this.contacts.setMatrixAt(contacts++, m.compose(p, this._contactQ, sc));
      }
      if (!shadowOnly && !far && d < (this.quality.high ? 81 : this.quality.low || this.quality.limited ? 25 : 58)) this.crew.sit(v, carTransform, d);
      // Use the road pitch from the contact patch, excluding body roll and dive.
      if (!v.parked && !dead && d < 145 && (night > .03 || (v.braking && WET.wet > .1))) {
        const half = v.dims.L * .5, dy = Math.sin(v.pitch || 0) * half;
        const dx = Math.sin(v.yaw) * half, dz = Math.cos(v.yaw) * half;
        const brake = v.braking ? 1 : 0;
        const spill = night * (.09 + .06 * WET.wet) + brake * (.14 * night + .1 * WET.wet);   // a wet road mirrors the lamps themselves
        if (spill > .015) {
          const under = 1 - .5 / v.dims.L;   // the pool begins 25 cm under the tail, where it is still black
          p.set(v.x - dx * under, v.y + .052 + dy * under, v.z - dz * under);
          sc.set(v.dims.W * 1.25, 1, 1.25 + WET.wet * (.8 + Math.min(.8, v.speed * .05)));
          this.trails.setMatrixAt(tails, m.compose(p, this._contactQ, sc));
          this.trails.setColorAt(tails++, col.setScalar(spill * Math.min(1, (145 - d) / 55)));
        }
        if (night > .03 && d < 130) {
          p.set(v.x + dx, v.y + .065 - dy, v.z + dz);
          const [w, l] = BEAMS[v.type] ||= beamSize(v.type);
          sc.set(w, 1, l);
          this.beams.setMatrixAt(bi, m.compose(p, this._contactQ, sc));
          this.beams.setColorAt(bi++, col.setScalar(Math.min(1, (130 - d) / 40)));
        }
      }
      if (blend) { v.x = simX; v.y = simY; v.z = simZ; v.yaw = simYaw; v.pitch = simPitch; v.roll = simRoll; v.wrot = simRot; }
    }
    this.showUnitsAfar(cam, night);
    const upload = (attr, count) => {
      if (!attr || !count) return;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, count * attr.itemSize);
      attr.needsUpdate = true;
    };
    for (const group of this.groups) if (group.caster) {
      group.caster.visible = group.caster.count > 0;
      upload(group.caster.instanceMatrix, group.caster.count);
    }
    for (const { parts, n, nearShadow, caster, paint, registrations, wheels, head, tail, aux } of this.groups) {
      for (const mesh of parts) {
        mesh.count = n;
        mesh.visible = n > 0;
        mesh.castShadow = !caster && !!mesh.userData.shadowAllowed && nearShadow;
      }
      if (!n) continue;
      upload(parts[0].instanceMatrix, n);
      upload(wheels[0]?.geometry.attributes.wspin, n);
      upload(paint[0]?.instanceColor, n);
      for (const ids of registrations) upload(ids, n);
      upload(head?.instanceColor, n);
      upload(tail?.instanceColor, n);
      upload(aux?.instanceColor, n);
    }
    this.crew.end();
    this.trails.count = tails; this.trails.visible = tails > 0; upload(this.trails.instanceMatrix, tails);
    if (tails) upload(this.trails.instanceColor, tails);
    this.contacts.count = contacts; this.contacts.visible = contacts > 0;
    upload(this.contacts.instanceMatrix, contacts);
    this.beams.count = bi;
    if (bi) { upload(this.beams.instanceMatrix, bi); upload(this.beams.instanceColor, bi); }
    this.beamMat.opacity = Math.min(1, night * 1.2);
    this.beams.visible = bi > 0;
  }
}
