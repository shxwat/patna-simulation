// What each vehicle is, from maker listings: kerb mass plus a driver (kg), engine power (kW), top speed
// (km/h) and fuel. `shell` is how much of a given blow reaches the running gear against a mid-size
// monocoque: ladder frames and five-star shells below 1, thin city cars above it (estimates by class).
import { DYN_VARIANT, DYN_TYPE } from './vehicle-dynamics.js';

const specs = {
  Fortuner: [150, 190, 'diesel', .78], ScorpioS11: [97, 165, 'diesel', .82], Scorpio: [129, 175, 'diesel', .76],
  Thar: [97, 155, 'diesel', .8], Roxx: [129, 180, 'diesel', .74], Bolero: [56, 126, 'diesel', .84],
  Creta: [85, 180, 'petrol', .94], Brezza: [76, 170, 'petrol', .94], SUV_04: [88, 180, 'petrol', .82, 1330], EV_02: [90, 140, 'ev', .84, 1430],
  Swift: [66, 170, 'petrol', 1.1], Baleno: [66, 178, 'petrol', 1.1], Alto: [49, 145, 'petrol', 1.3], Hatchback_02: [49, 150, 'petrol', 1.2, 885],
  Hatchback_01: [28, 105, 'petrol', 1.45, 675], Ertiga: [76, 170, 'petrol', 1.02], Innova: [110, 172, 'diesel', .88],
  Luxury_01: [150, 246, 'petrol', .74, 1715], Luxury_02: [140, 238, 'petrol', .76, 1605], EV_01: [31, 101, 'ev', 1.25, 890],
  Omni: [26, 108, 'petrol', 1.4, 860], Eeco: [59, 142, 'petrol', 1.2, 1010], M800: [27.6, 128, 'petrol', 1.45, 740], Nano: [28, 105, 'petrol', 1.45, 675],
  Ambassador: [55, 138, 'petrol', .92, 1230], AmbyTaxi: [38, 116, 'diesel', .92, 1260], City: [88, 192, 'petrol', .98, 1160], Ace: [12, 66, 'diesel', 1.1, 950],
  SplendorPlus: [5.9, 87, 'petrol', 1, 187], YBR125: [8, 108, 'petrol', 1, 201], Pulsar150: [9.9, 112, 'petrol', 1, 197], Classic350: [14.9, 114, 'petrol', 1, 270],
  Motorbike_02: [5.8, 83, 'petrol', 1, 182], Motorbike_03: [8, 100, 'petrol', 1, 205],
  Auto: [7.5, 65, 'cng', 1.2], Erick: [1.4, 32, 'ev', 1.4], Bus: [134, 92, 'diesel', .5], Truck: [110, 85, 'diesel', .5],
};
const byType = {
  hatch: [62, 160, 'petrol', 1.15], sedan: [80, 170, 'petrol', 1], suv: [100, 165, 'diesel', .82], auto: [7.5, 65, 'cng', 1.2],
  bus: [134, 92, 'diesel', .5], truck: [110, 85, 'diesel', .5], bike: [8, 100, 'petrol', 1, 200],
};
// Hardest pull away the driven tyres and clutch take, m/s².
const launch = { hatch: 3.9, sedan: 4.1, suv: 4, auto: 2.1, bus: 1.5, truck: 1.4, bike: 5.2 };
const ROLL = .15;   // rolling resistance, m/s²
const cache = new Map();

export function specFor(type, variant) {
  const key = type + ':' + variant;
  let s = cache.get(key);
  if (!s) {
    const [kw, top, fuel, shell, kg] = specs[variant] || byType[type] || byType.sedan;
    const mass = kg ?? DYN_VARIANT[variant]?.mass ?? DYN_TYPE[type]?.mass ?? 1250;
    const maxV = top / 3.6, power = kw * 820 / mass;   // W/kg at the wheels
    // Air drag is whatever holds this engine to the listed top speed.
    const drag = Math.max(.0001, (power / maxV - ROLL) / (maxV * maxV));
    s = { kw, top, fuel, shell, mass, maxV, power, drag, roll: ROLL, launch: Math.min(launch[type] ?? 4, 1.1 + power * .085) };
    cache.set(key, s);
  }
  return s;
}
// Pull at the wheels in m/s²: tyre and clutch limited from rest, engine power limited after that.
export const pull = (s, v, tune = 1) => Math.min(s.launch * Math.sqrt(tune), (s.power * tune) / Math.max(v, 1));
export const resistance = (s, v, offRoad) => s.roll + (offRoad ? 1.15 : 0) + v * v * s.drag;

// How a wreck burns: engine health where it catches, seconds before the tank goes, and the blast against
// petrol. Diesel is slow to light. Lithium packs burn long and jet instead of bursting.
export const FIRE = {
  petrol: { at: 12, burn: 13, blast: 1 }, diesel: { at: 7, burn: 17, blast: .8 },
  cng: { at: 14, burn: 9, blast: 1.25 }, ev: { at: 9, burn: 21, blast: .45 },
};
