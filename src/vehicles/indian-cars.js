import * as THREE from 'three';
import { mergeGeometries } from '../../lib/addons/BufferGeometryUtils.js';
import { driverFits } from './driver-fit.js';
import { DYN_VARIANT } from './vehicle-dynamics.js';
import { fitRegistrations } from './plates.js';
import { trafficCabin } from './car-interior.js';

// Maruti Omni, Eeco and 800, Hindustan Ambassador (private and taxi), Tata Nano, Honda City and Tata Ace,
// built by tools/blender/build_indian_cars.py (the 800, Omni and Eeco are modelled in small_cars.py there). Power, speed and mass are in vehicle-specs.js. Metres, vehicle frame: +Z forward, driver at -X.
const cars = {
  // cabin: half-width, latch Z, windscreen foot Z, floor, window sill, roof. fit: see driver-fit.js.
  // rows: Z of the benches behind the driver. plates: front [y, z], rear [y, z], width, height, yellow.
  Omni: {
    cabin: { body: .665, rear: .46, front: 1.38, sill: .43, belt: 1.05, roof: 1.58 }, rows: [-.17, -.86],
    fit: [-.31, .76, .72, 1.56, .02, 1.12, 1.1, .16, .5, 1.17], plates: [[.45, 1.708], [.72, -1.64], .42, .1],
    dyn: { h: .62, front: .56, drive: 'R', mu: .94, roll: .0125, inertia: .95, damp: .42 }, paint: 0xe9e8e2,
  },
  Eeco: {
    cabin: { body: .69, rear: .09, front: 1.1, sill: .46, belt: 1.17, roof: 1.74 }, rows: [-.33, -1],
    fit: [-.33, .8, .35, 1.7, -.03, 1.13, .78, .165, .52, .88], plates: [[.525, 1.812], [.8, -1.805], .46, .11],
    dyn: { h: .64, front: .54, drive: 'R', mu: .95, roll: .012 }, paint: 0xd9dcde,
  },
  M800: {
    cabin: { body: .66, rear: -.35, front: .62, sill: .33, belt: .95, roof: 1.35 }, rows: [-.8],
    fit: [-.29, .44, -.1, 1.345, -.08, .84, .3, .145, .26, .41], plates: [[.49, 1.696], [.72, -1.606], .42, .1],
    dyn: { h: .52, front: .62, inertia: .95 }, paint: 0x9c1b1b,
  },
  Ambassador: {
    cabin: { body: .74, rear: -.05, front: .86, sill: .42, belt: 1.04, roof: 1.51 }, rows: [-.98],
    fit: [-.36, .6, -.05, 1.49, -.05, .98, .42, .19, .37, .55], plates: [[.38, 2.165], [.71, -2.075], .5, .12],
    dyn: { h: .6, front: .54, drive: 'R', mu: .93, roll: .0128, damp: .36, inertia: 1.15 }, paint: 0xe8e6dc,
  },
  Nano: {
    cabin: { body: .68, rear: -.2, front: .72, sill: .38, belt: 1.05, roof: 1.6 }, rows: [-.86],
    fit: [-.31, .63, -.04, 1.58, -.05, 1, .36, .15, .35, .5], plates: [[.485, 1.566], [.5, -1.548], .42, .1],
    dyn: { h: .58, front: .43, drive: 'R', mu: .95, inertia: .92, rear: 1.26 }, paint: 0xe0a91c,
  },
  City: {
    cabin: { body: .74, rear: -.21, front: .84, sill: .35, belt: 1.01, roof: 1.44 }, rows: [-1],
    fit: [-.36, .5, -.05, 1.43, -.12, .93, .4, .17, .31, .55], plates: [[.44, 2.225], [.86, -2.16], .5, .12],
    dyn: { h: .54, front: .61 }, paint: 0x17365c,
  },
  Ace: {
    fit: [-.36, .87, .78, 1.79, .04, 1.12, 1.17, .175, .56, 1.3], plates: [[.485, 1.905], [.5, -1.905], .46, .11, true],
    dyn: { h: .66, front: .52, drive: 'R', mu: .9, body: 8.2, inertia: 1.05, rollFront: .52, roll: .0125 }, paint: 0xe7e6e0,
  },
};
cars.AmbyTaxi = { ...cars.Ambassador, plates: [...cars.Ambassador.plates, true], paint: 0xe3a008, livery: true };

export const INDIAN_CARS = Object.keys(cars);
export const TAXI_YELLOW = new THREE.Color(cars.AmbyTaxi.paint);
for (const [id, { fit, dyn }] of Object.entries(cars)) {
  const [x, cushion, z, roof, pitch, controlY, controlZ, span, floor, ankleZ] = fit;
  driverFits[id] = { x, cushion, z, roof, pitch, controlY, controlZ, span, floor, ankleZ };
  DYN_VARIANT[id] = dyn;
}

// Showroom paint and registration plates, on either level of detail.
export function dressIndianCar(node, id) {
  const car = cars[id];
  if (!car) return;
  node.traverse((o) => { if (o.isMesh && o.material.userData.paint) o.material.color.setHex(car.paint); });
  const [front, rear, width, height, commercial] = car.plates;
  // plates.js keeps its mounts private: borrow a listed vehicle's pair, then move it to this body
  fitRegistrations(node, commercial ? 'Truck' : 'Alto');
  for (const [name, [y, z]] of [['plate_front', front], ['plate_rear', rear]]) {
    const plate = node.getObjectByName(name);
    plate.position.set(0, y, z);
    plate.scale.set(width / .5, height / .12, 1);
  }
}

// A light cabin for traffic: seats stand where this body's driver and passengers really sit.
function cabinMesh({ body, belt, roof, sill, front }, fit, rows) {
  const dark = new THREE.Color(0x29292b), cloth = new THREE.Color(0x4b4640), pieces = [];
  const box = (color, w, h, l, x, y, z, tilt = 0) => {
    const g = new THREE.BoxGeometry(w, h, l).rotateX(tilt).translate(x, y, z), n = g.attributes.position.count;
    g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => color.toArray()[i % 3]), 3));
    pieces.push(g);
  };
  const [x, cushion, z, , , controlY, controlZ, span] = fit, back = rows.at(-1) - .32, tall = Math.min(.56, roof - cushion - .3);
  box(dark, body * 1.75, .04, front - back, 0, sill, (front + back) / 2);
  box(dark, body * 1.8, .2, .26, 0, belt - .12, front - .14);
  for (const side of [-1, 1]) {
    box(cloth, .44, .13, .46, side * -x, cushion - .07, z + .1);
    box(cloth, .44, tall, .1, side * -x, cushion + tall / 2, z - .19, -.16);
    box(cloth, .24, .14, .09, side * -x, cushion + tall + .06, z - .25, -.1);
    box(dark, .02, .16, front - back - .5, side * body * .97, belt - .13, (front + back) / 2);
  }
  for (const row of rows) {
    box(cloth, body * 1.7, .13, .42, 0, cushion - .06, row + .1);
    box(cloth, body * 1.7, tall * .9, .1, 0, cushion + tall * .45, row - .17, -.16);
  }
  box(dark, .06, .06, .26, x, controlY - .05, controlZ + .13, .5);
  const rim = new THREE.TorusGeometry(span, .016, 5, 20).rotateX(.42).translate(x, controlY, controlZ);
  rim.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rim.attributes.position.count * 3).fill(.02), 3));
  pieces.push(rim);
  const mesh = new THREE.Mesh(mergeGeometries(pieces), trafficCabin({ body, belt, roof, sill, front }, 1, true).material);
  mesh.name = 'int_traffic_cabin';
  return mesh;
}
export function fitIndianCabin(vehicle, id) {
  const car = cars[id];
  if (!car) return;
  if (car.livery) vehicle.paint = TAXI_YELLOW;
  if (!car.cabin) return;   // the Ace has its cab modelled
  vehicle.cabinProfile = car.cabin;
  vehicle.clearCabin = cabinMesh(car.cabin, car.fit, car.rows);
  vehicle.parts.push({ geo: vehicle.clearCabin.geometry, mat: vehicle.clearCabin.material });
}
