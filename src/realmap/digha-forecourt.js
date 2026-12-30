// The open forecourt on the city side of Ashok Rajpath between Gate No. 88 and Gate No. 96.
//
// verified (picture from above, March 2026, laid over the mapped footprints): behind the footway lies a strip of bare earth
//   10 to 20 m deep, and the houses stand behind it; on it cars stand singly and askew, a lorry about z -4334, single
//   trees with crowns 8 to 12 m across, stalls under blue and yellow sheets and heaps of building material (z -4080,
//   -4310, -4500, -4615). Cars parked in rows on this side are also in a ride of 2025.
// approx: the places are read off that picture to a metre or two, and moved clear of the footway; the kinds of cars, the
//   tin kiosks and their trades, what lies in the heaps.
// The sheds with sheets are stalls of the haat (digha-haat.js reads STALLS): goods, keepers, bulbs and closing time.
import { parkedVehicle } from '../vehicles/vehicle.js';
import * as THREE from 'three';
import { A } from '../core/assets.js';
import { boxesOverlap, circleOBB, vehicleBox } from '../core/collision.js';
import { centroid, specFor } from './houses.js';
import { LandmarkKit, frame, holdFrontage, placeParts, printSheet, takeGround } from './kurji-kit.js';
import { parkedCars } from './digha-parked.js';
import { pavedStreets } from './network.js';
import { plantTree } from './kurji-ground.js';

export const FORECOURT = { z0: -4636, z1: -4046, depth: 19 };
// Metres are counted from the kerb. [z, metres]
export const STALLS = [[-4083, 8.2], [-4078.6, 8.4], [-4198, 8.4], [-4306.5, 8.3], [-4302, 8.6], [-4467, 8.1], [-4487.5, 8.2], [-4492.2, 8.4], [-4501.5, 8.2], [-4506, 8.5], [-4585, 8.3], [-4613.5, 8.2], [-4618, 8.4]];
// [z, metres, size, kind: 0 neem, 1 peepal]
const TREES = [[-4094, 8.6, .95, 0], [-4108.5, 7.6, 1.15, 1], [-4147, 7.8, 1, 0], [-4190.5, 9.5, .9, 0], [-4204, 8, .85, 0], [-4236.5, 12, 1, 0], [-4257, 7.7, 1.15, 0], [-4286.5, 14, .85, 0], [-4322, 10.5, .8, 0],
  [-4352, 9, 1, 1], [-4440, 8, 1.1, 0], [-4456, 10, .8, 0], [-4478, 9.8, .75, 0], [-4511, 9, .85, 0], [-4545, 8.8, .8, 0], [-4560.5, 8, 1.05, 0], [-4576, 12, .95, 1], [-4605.5, 8.4, 1.1, 0], [-4629, 9.5, .8, 0]];
// [z, metres, degrees off the driving direction, model, kind]
const CARS = [[-4088.5, 7.6, 4, 'Ace', 'truck'], [-4141, 8.8, 75, 'Alto', 'hatch'], [-4153.2, 8.6, 88, 'Bolero', 'suv'], [-4178, 8.8, 86, 'Swift', 'hatch'], [-4181.8, 8.6, 92, 'Eeco', 'hatch'],
  [-4229, 8.6, 82, 'Omni', 'hatch'], [-4245.5, 9.4, 24, 'Ertiga', 'sedan'], [-4264.5, 8.6, 78, 'M800', 'hatch'], [-4281, 8.8, 38, 'Creta', 'sedan'], [-4292, 8.7, 97, 'Scorpio', 'suv'], [-4333.5, 7.9, 1, 'Truck', 'truck'], [-4313.4, 8.4, 12, 'Ace', 'truck'],
  [-4346, 8.8, 84, 'Swift', 'hatch'], [-4359.5, 8.7, 95, 'Baleno', 'hatch'], [-4433, 8.8, 88, 'Bolero', 'suv'], [-4447.5, 8.7, 80, 'Baleno', 'hatch'], [-4472, 8.8, 93, 'Scorpio', 'suv'], [-4518.5, 8.7, 74, 'Alto', 'hatch'], [-4537, 7.7, 6, 'Auto', 'auto'],
  [-4552, 8.8, 100, 'Eeco', 'hatch']];
// [z, metres, colour, board]
const KIOSKS = [[-4073.5, 7.9, 0x3f6f9c, 0], [-4116.5, 7.9, 0x5d8a6a, 1], [-4195, 7.8, 0x8b9aa2, 2], [-4241, 7.9, 0x3f7f78, 3], [-4297.5, 7.9, 0x9c5a3e, 1], [-4337.5, 11.8, 0x55758f, 2], [-4463, 7.8, 0x4f7f5c, 0], [-4497, 7.9, 0x6b86a0, 3], [-4530, 7.9, 0x8f6a3f, 1], [-4609, 7.9, 0x3f6f9c, 2]];
// heaps of sand (0) and stacks of bricks (1)
const HEAPS = [[-4224, 11, 1], [-4482, 9.6, 1], [-4624, 9.6, 0]];
const WOOD = 0x7a5a38, IRON = 0x4c5154, JARS = [0xc9772e, 0xb8b06a, 0x8f3a2c, 0xd2c9a4];

const BOARDS = [['पान भंडार', '#7d1f23', '#f1d66a'], ['चाय • नाश्ता', '#1f5d3a', '#f4efd9'], ['पंचर बनता है', '#e3c53c', '#9b1c1c'], ['मोबाइल रिचार्ज', '#1d4a86', '#f3f5f7']];
const boards = () => printSheet(1024, 256, (g, cell) => BOARDS.forEach(([s, back, ink], i) => cell(i, i % 2 * 512, Math.floor(i / 2) * 128, 512, 128, (w, h) => {
  g.fillStyle = back; g.fillRect(0, 0, w, h); g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(7, 7, w - 14, h - 14);
  g.font = '800 72px "Kohinoor Devanagari","Noto Sans Devanagari",Arial,sans-serif'; g.fillStyle = ink; g.fillText(s, w / 2, h / 2 + 4, w - 50);
  for (let k = 0; k < 26; k++) { g.fillStyle = 'rgba(96,84,66,.2)'; g.fillRect((k * 197) % w, (k * 71) % h, 6 + k % 5 * 7, 2 + k % 3); }
})));

// a tin box on bricks with its front flap propped up, the counter with jars, a bench before the tea stall
function kiosk(k, P, color, board) {
  const dark = new THREE.Color(color).multiplyScalar(.72).getHex(), w = 2.1, d = 1.45;
  for (const a of [-.9, .9]) for (const b of [-.6, .6]) k.box(.24, .36, .24, a, -.12, b, 0x8d4c37);
  k.box(w, .08, d, 0, .24, 0, WOOD).box(w, 1.95, .04, 0, .32, -d / 2, color).box(w, .62, .04, 0, .32, d / 2, color);
  for (const s of [-1, 1]) { k.box(.04, 1.95, d, s * w / 2, .32, 0, color); for (const b of [-.45, 0, .45]) k.box(.05, 1.95, .035, s * (w / 2 + .012), .32, b, dark); }
  k.box(w + .3, .05, d + .3, 0, 2.27, 0, 0x777c7c).box(w - .1, .05, .5, 0, .94, d / 2 - .05, WOOD);
  k.box(w - .1, 1.3, .03, 0, .95, -d / 2 + .05, 0x2b2925);                                              // dark inside
  for (const y of [1.3, 1.7]) k.box(w - .2, .03, .26, 0, y, -d / 2 + .2, WOOD);
  for (let i = 0; i < 12; i++) k.cyl(.07, .07, i < 6 ? 1.33 : 1.73, (i < 6 ? 1.33 : 1.73) + .2, -.82 + i % 6 * .33, -d / 2 + .2, JARS[(i * 5 + board) % 4], 6);
  for (let i = 0; i < 5; i++) k.cyl(.075, .075, .99, 1.2, -.8 + i * .24, d / 2 + .02, JARS[(i + board) % 4], 7);
  // the flap, held by two sticks
  k.add(new THREE.BoxGeometry(w, .03, 1).rotateX(.16).translate(0, 2.12, d / 2 + .5), dark);
  for (const s of [-1, 1]) k.add(new THREE.CylinderGeometry(.014, .014, 1.42, 5).rotateX(.72).translate(s * .95, 1.5, d / 2 + .48), WOOD);
  k.box(1.94, .46, .03, 0, 2.3, d / 2 + .17, IRON).face(P.regions[board], 1.86, .42, 0, 2.32, d / 2 + .19);
  if (board === 1) {   // tea: clay stove, kettle, bench
    k.cyl(.2, .24, 0, .42, 1.5, .55, 0x9b7355, 10).cyl(.13, .11, .42, .62, 1.5, .55, 0x8f9698, 10).box(1.5, .05, .28, -.1, .43, 1.75, WOOD);
    for (const a of [-.75, .55]) k.box(.06, .43, .24, a, 0, 1.75, WOOD);
  } else if (board === 2) {   // punctures: tyres, a tub of water
    for (let i = 0; i < 4; i++) k.add(new THREE.TorusGeometry(.26, .075, 6, 14).rotateX(Math.PI / 2).translate(1.45 + i % 2 * .03, .08 + i * .145, .35), 0x25262a);
    k.cyl(.3, .24, 0, .2, -1.45, .6, 0x3c4a50, 12).cyl(.27, .27, .17, .185, -1.45, .6, 0x6f8288, 12);
  }
}
function heap(k, kind) {
  if (!kind) for (const [r, h, x, z] of [[1.7, .95, 0, 0], [1.15, .6, 1.2, .5], [.9, .4, -1.1, .6]]) k.add(new THREE.ConeGeometry(r, h + .1, 11, 3).rotateY(x).scale(1, 1, .82).translate(x, h / 2 - .05, z), [0xa98f62, 0xb1986b, 0x9f865a][Math.round(r * 2) % 3]);
  else for (let y = 0; y < 8; y++) for (let i = 0; i < 9; i++) if (y < 6 || i < 6) k.box(.23, .072, .9, -1 + i * .245 + (y % 2) * .02, y * .078, ((i * 7 + y * 3) % 5 - 2) * .012, [0x8d4c37, 0x9a563d, 0x7e4433][(i * 5 + y) % 3]);
}

// city: the kerb line on the city side every half metre, as roadside() gives it
export function dighaForecourt(scene, W, terrain, solid, city) {
  const stats = { cars: 0, trees: 0, kiosks: 0, left: [] }, P = boards(), blocks = new Map();
  const at = (z, d) => { const p = city.reduce((best, q) => (Math.abs(q.z + q.nz * -d - z) < Math.abs(best.z + best.nz * -d - z) ? q : best)); return { p, x: p.x - p.nx * d, z: p.z - p.nz * d }; };
  const free = (x, z, r) => W.streetCls(x, z, r) < 0 && !W.containsBuilding(x, z, r) && !W.bounds(x, z, r, true, x, terrain.at(x, z)) && !W.near(z).some((o) => circleOBB(x, z, r, o, undefined, terrain.at(x, z) + .3)) && !W.houses?.poleNear?.(x, z, r + .1);
  // the whole outline on bare ground: free, and none of it on the footway, which is 15 cm higher
  const paved = pavedStreets(W), clear = (F, hw, hl) => [-1, -.5, 0, .5, 1].every((u) => [-1, -.6, -.2, .2, .6, 1].every((v) => { const [x, z] = F.at(u * hw, v * hl); return free(x, z, .35) && !paved(x, z, .1); }));

  // the place read off the picture, or the nearest free one: the mapped footprints are a metre or two off here and there
  const near = (z, d, ok) => { for (const e of [0, 1.2, -1.2, 2.4, -2.4, 3.8, -3.8, 5.5, -5.5]) for (const f of [0, .7, -.7, 1.6, 3]) { if (d + f < 7.2) continue; const o = at(z + e, d + f); if (ok(o)) return o; } return null; };

  for (const [z, d, size, kind] of TREES) {
    const o = near(z, d, (q) => free(q.x, q.z, .9)); if (!o) { stats.left.push(['tree', z]); continue; }
    plantTree(W, terrain, o.x, o.z, size, kind); stats.trees++;
  }
  const cars = [];
  for (const [z, d, turn, variant, type] of CARS) {
    const vd = A.veh?.[variant]; if (!vd) continue;
    const pose = ({ p, x, z: cz }) => { const yaw = Math.atan2(-p.tx, -p.tz) + turn * Math.PI / 180; return frame(x, cz, Math.sin(yaw), Math.cos(yaw)); };
    const o = near(z, d, (q) => {
      const F = pose(q), box = vehicleBox({ x: F.x, z: F.z, yaw: F.yaw, dims: { W: vd.W + 1.5, H: vd.H, L: vd.L + .6 } }, {});   // room for the doors
      return clear(F, vd.W / 2 + .1, vd.L / 2 + .1) && !cars.some((c) => boxesOverlap(box, vehicleBox(c, {})));
    }); if (!o) { stats.left.push([variant, z]); continue; }
    const F = pose(o), { yaw, x, z: cz } = F, key = 'parked:digha:' + z;
    for (const u of [-1.6, 0, 1.6]) for (const v of [-2, 0, 2]) holdFrontage(W, ...F.at(u, v));
    stats.cars++;
    if (W.state?.get(key)?.gone) continue;
    const v = parkedVehicle({ variant, type, parked: true, x, y: terrain.at(x, cz), z: cz, yaw, speed: 0, dims: { W: vd.W, H: vd.H, L: vd.L }, key });
    cars.push(v); v.obb = W.addOBB(x, cz, vd.W / 2, vd.L / 2, yaw, v.y - .2, vd.H + .2); v.obb.parkedCar = true;
  }
  parkedCars(scene, W, cars);
  const put = (z, d, hw, hl, height, build) => {
    const o = near(z, d, ({ p, x, z: cz }) => clear(frame(x, cz, p.nx, p.nz), hw, hl)); if (!o) { stats.left.push(['thing', z]); return false; }
    const { p, x, z: cz } = o, F = frame(x, cz, p.nx, p.nz);
    const k = new LandmarkKit(), key = Math.floor(z / 150), y = terrain.at(x, cz); build(k);
    if (!blocks.has(key)) blocks.set(key, { x, z: cz, y, k: new LandmarkKit() });
    const B = blocks.get(key);
    for (const list of ['solid', 'print']) for (const g of k[list]) B.k[list].push(g.rotateY(F.yaw).translate(x - B.x, y - B.y, cz - B.z));
    W.addOBB(x, cz, hw, hl, F.yaw, y - .2, height); takeGround(W, F, 0, 0, hw, hl, .3);
    return true;
  };
  for (const [z, d, color, board] of KIOSKS) if (put(z, d, 1.1, .8, 2.5, (k) => kiosk(k, P, color, board))) stats.kiosks++;
  for (const [z, d, kind] of HEAPS) put(z, d, kind ? 1.15 : 1.7, kind ? .5 : 1.2, kind ? .8 : .7, (k) => heap(k, kind));
  for (const { x, z, y, k } of blocks.values()) placeParts(scene, { name: 'Digha forecourt', F: frame(x, z, 0, 1), y, groups: [[k.solid, solid], [k.print, P.material]], range: 330 });

  // bare trodden earth: no grass, hedges or generic walls on it. The footway keeps its own.
  const spots = W.kurjiGround ||= [];
  for (let i = 0; i < city.length; i += 6) for (const d of [9.6, 12.6, 15.6]) {
    const p = city[i], x = p.x - p.nx * d, z = p.z - p.nz * d; if (W.containsBuilding(x, z, .3)) break;
    spots.push([x, z, 2.2]); for (const e of [-1, 0, 1]) holdFrontage(W, x - p.nx * e, z - p.nz * e);
  }
  return stats;
}

// The houses behind the flood wall have no shop fronts on it; those across the forecourt look onto the road and do.
export function dighaFronts(W, behindWall, city) {
  // the wall with its middle at (x, z) that looks out by (nx, nz) onto the open forecourt: the class of the road, else null
  const fronts = (x, z, nx, nz) => {
    const p = city.reduce((best, q) => ((q.x - x) ** 2 + (q.z - z) ** 2 < (best.x - x) ** 2 + (best.z - z) ** 2 ? q : best)), off = (p.x - x) * p.nx + (p.z - z) * p.nz;
    if (off < 6 || off > FORECOURT.depth + 2 || nx * p.nx + nz * p.nz < .7) return null;
    for (let d = 1.5; d < off - 5; d += 1.5) if (W.containsBuilding(x + nx * d, z + nz * d, 0)) return null;
    return Math.max(1, W.streetCls(p.x + p.nx * 1.5, p.z + p.nz * 1.5, .5));
  };
  const tiles = W.streetTiles, install = tiles?.onInstall;
  if (!install) return;
  tiles.onInstall = (tile, list, foliage) => {
    for (const b of list) {
      const [x, z] = centroid(b.pts);
      if (z > FORECOURT.z1 + 16 || z < FORECOURT.z0 - 24 || x < 2660 || x > 2900) continue;
      const side = behindWall(b.pts);
      if (side > 0) specFor(b).kind = 'inst'; else if (side < 0) { b.fronts = fronts; if (b.type !== 4) b.type = 3; }   // houses.js asks fronts()
    }
    install(tile, list, foliage);
  };
}
