import { bikes } from './bike-specs.js';
const PLAYER_CARS = new Map([
  ['Fortuner', 'Fortuner', 'suv'],
  ...Object.entries(bikes).map(([id, bike]) => [id, bike.name, 'bike']),
  ['ScorpioS11', 'Scorpio Classic S11', 'suv'],
  ['Scorpio', 'Scorpio N', 'suv'],
  ['Thar', 'Thar', 'suv'],
  ['Roxx', 'Thar Roxx', 'suv'],
  ['Bolero', 'Bolero', 'suv'],
  ['Swift', 'Swift Dzire', 'hatch'],
  ['Baleno', 'Baleno', 'hatch'],
  ['Alto', 'Alto', 'hatch'],
  ['Brezza', 'Brezza', 'sedan'],
  ['Ertiga', 'Ertiga', 'sedan'],
  ['Creta', 'Creta', 'sedan'],
  ['Innova', 'Innova', 'sedan'],
  // Built into traffic.glb. These models already have wheels and lamp meshes.
  ['M800', 'Old 800', 'hatch'],
  ['Omni', 'Omni', 'hatch'],
  ['Eeco', 'Eeco', 'hatch'],
  ['Nano', 'Nano', 'hatch'],
  ['City', 'City', 'sedan'],
  ['Ambassador', 'Ambassador', 'sedan'],
  ['AmbyTaxi', 'Ambassador Taxi', 'sedan'],
  ['Ace', 'Chhota Loader', 'truck'],
  ['Hatchback_01', 'Nano GenX', 'hatch'],
  ['Hatchback_02', 'Wagon R', 'hatch'],
  ['EV_01', 'Comet EV', 'hatch'],
  ['EV_02', 'Punch EV', 'suv'],
  ['SUV_04', 'Nexon', 'suv'],
  ['Luxury_02', 'Superb', 'sedan'],
  ['Luxury_01', 'C-Class', 'sedan'],
].map(([id, name, type]) => [id, { name, type }]));

// The garage shelves. Every vehicle here is free to take out.
export const garage = [
  ['suv', 'SUV', ['Fortuner', 'ScorpioS11', 'Scorpio', 'Thar', 'Roxx', 'Bolero', 'Creta', 'Brezza', 'SUV_04', 'EV_02']],
  ['car', 'Cars', ['Swift', 'Baleno', 'Alto', 'M800', 'City', 'Ambassador', 'Nano', 'Hatchback_01', 'Hatchback_02', 'Omni', 'Eeco', 'Ertiga', 'Innova']],
  ['luxury', 'Luxury & EV', ['Luxury_01', 'Luxury_02', 'EV_01']],
  ['bike', 'Bikes', ['Classic350', 'Pulsar150', 'YBR125', 'SplendorPlus', 'Motorbike_03', 'Motorbike_02']],
  ['local', 'Desi sawari', ['Auto', 'Erick', 'AmbyTaxi', 'Ace', 'Bus', 'Truck']],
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
