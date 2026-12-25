import { bikes } from './bike-specs.js';
// The ids are the names of the model files. What the player reads is made up: no real make or model anywhere on screen.
const PLAYER_CARS = new Map([
  ['Fortuner', 'Highcrest', 'suv'],
  ...Object.entries(bikes).map(([id, bike]) => [id, bike.name, 'bike']),
  ['ScorpioS11', 'Stormback Classic', 'suv'],
  ['Scorpio', 'Stormback X', 'suv'],
  ['Thar', 'Dustrunner', 'suv'],
  ['Roxx', 'Dustrunner 5', 'suv'],
  ['Bolero', 'Hardpost', 'suv'],
  ['Swift', 'Dartlet', 'hatch'],
  ['Baleno', 'Novelle', 'hatch'],
  ['Alto', 'Pipkin', 'hatch'],
  ['Brezza', 'Crestlet', 'sedan'],
  ['Ertiga', 'Kinfolk 7', 'sedan'],
  ['Creta', 'Corvane', 'sedan'],
  ['Innova', 'Longhaul 7', 'sedan'],
  // Built into traffic.glb. These models already have wheels and lamp meshes.
  ['M800', 'Old Pocket', 'hatch'],
  ['Omni', 'Boxvan', 'hatch'],
  ['Eeco', 'Boxvan Plus', 'hatch'],
  ['Nano', 'Minim', 'hatch'],
  ['City', 'Metroline', 'sedan'],
  ['Ambassador', 'Heritage Saloon', 'sedan'],
  ['AmbyTaxi', 'Heritage Taxi', 'sedan'],
  ['Ace', 'Mini Loader', 'truck'],
  ['Hatchback_01', 'Minim II', 'hatch'],
  ['Hatchback_02', 'Tallbox', 'hatch'],
  ['EV_01', 'Pebble EV', 'hatch'],
  ['EV_02', 'Boulder EV', 'suv'],
  ['SUV_04', 'Kestro', 'suv'],
  ['Luxury_02', 'Regalis', 'sedan'],
  ['Luxury_01', 'Monteval', 'sedan'],
].map(([id, name, type]) => [id, { name, type }]));

// The garage shelves. Every vehicle here is free to take out.
export const garage = [
  ['suv', 'SUV', ['Fortuner', 'ScorpioS11', 'Scorpio', 'Thar', 'Roxx', 'Bolero', 'Creta', 'Brezza', 'SUV_04', 'EV_02']],
  ['car', 'Cars', ['Swift', 'Baleno', 'Alto', 'M800', 'City', 'Ambassador', 'Nano', 'Hatchback_01', 'Hatchback_02', 'Omni', 'Eeco', 'Ertiga', 'Innova']],
  ['luxury', 'Luxury & EV', ['Luxury_01', 'Luxury_02', 'EV_01']],
  ['bike', 'Bikes', ['Classic350', 'Pulsar150', 'YBR125', 'SplendorPlus', 'Motorbike_03', 'Motorbike_02']],
  ['local', 'Local rides', ['Auto', 'Erick', 'AmbyTaxi', 'Ace', 'Bus', 'Truck']],
];
const LOCAL = {
  Motorbike_03: ['Used bike', 'bike'], Motorbike_02: ['Scooter 110', 'bike'],
  Auto: ['CNG Auto', 'auto'], Erick: ['E-rickshaw', 'auto'], Bus: ['City bus', 'bus'], Truck: ['Truck', 'truck'],
};
export const garageIds = garage.flatMap(([, , ids]) => ids);
export const garageName = id => vehicleName(id) ?? LOCAL[id][0];
export const garageType = id => vehicleType(id);

export const vehicleVariants = () => PLAYER_CARS.keys();
export const vehicleName = variant => PLAYER_CARS.get(variant)?.name;
export const vehicleType = variant => PLAYER_CARS.get(variant)?.type ?? LOCAL[variant]?.[1];
