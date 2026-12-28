// Vehicle-local metres, +Z forward. Seat heights are the loaded cushion
// surface, not the pelvis joint. Controls are centre and half grip span.
// Named wheel meshes override the control coordinates when available.
// The rake lays the rim back from upright (radians): the big wheels of the bus and the truck lie almost flat.
// The hold is how far up the rim the hands are (radians above its middle), where the arms are too short for that.
// controlX: a wheel that does not stand straight in front of the seat. slide: how far the hands go round with it.
// over: how far the hands lie on top of a flat rim, fingers over its outer edge (radians), instead of reaching through it.
function fit(x, cushion, z, roof, pitch, controlY, controlZ, span, floor, ankleZ, rake = 0, hold = 0, controlX = x, slide, over = 0) {
  return { x, cushion, z, roof, pitch, controlY, controlZ, span, floor, ankleZ, rake, hold, controlX, slide, over };
}

export const driverFits = {
  Swift: fit(-0.35, 0.54, -0.1, 1.47, -0.09, 0.94, 0.32, 0.16, 0.32, 0.45),
  Baleno: fit(-0.36, 0.55, -0.1, 1.48, -0.1, 0.95, 0.32, 0.16, 0.31, 0.44),
  Alto: fit(-0.29, 0.47, -0.12, 1.39, -0.08, 0.88, 0.28, 0.14, 0.27, 0.39),
  Creta: fit(-0.38, 0.66, -0.04, 1.57, -0.09, 1.03, 0.36, 0.17, 0.37, 0.52),
  Brezza: fit(-0.34, 0.63, -0.09, 1.54, -0.08, 1.05, 0.33, 0.16, 0.35, 0.46),
  Ertiga: fit(-0.33, 0.61, 0.15, 1.67, -0.06, 0.99, 0.55, 0.17, 0.35, 0.69),
  Innova: fit(-0.39, 0.7, 0.04, 1.63, -0.07, 1.1, 0.46, 0.18, 0.43, 0.59),
  Scorpio: fit(-0.38, 0.77, -0.04, 1.73, -0.07, 1.2, 0.41, 0.16, 0.47, 0.54),
  Bolero: fit(-0.37, 0.798, -0.02, 1.67, -0.04, 1.17, 0.35, 0.17, 0.57, 0.44),
  Fortuner: fit(-0.4, 0.79, -0.045, 1.76, -0.12, 1.16, 0.31, 0.17, 0.5, 0.52),
  ScorpioS11: fit(-0.4, 0.86, -0.105, 1.79, -0.08, 1.18, 0.315, 0.184, 0.545, 0.47),
  Thar: fit(-0.4, 0.99, -0.165, 1.8, 0.055, 1.27, 0.215, 0.19, 0.62, 0.34),
  Roxx: fit(-0.4, 0.99, -0.165, 1.8, 0.055, 1.27, 0.215, 0.19, 0.62, 0.34),
  Bus: fit(-0.69, 1.862, 3.94, 3.13, 0.36, 1.888, 4.365, 0.245, 1.27, 4.45, 0.5, 0.65, -0.69, 0.15),
  Truck: fit(-0.61, 1.93, 3.105, 2.99, 0.17, 2.208, 3.62, 0.275, 1.56, 3.56, 1.12, -0.3, -0.642, 0.3, 0.9),
  Auto: fit(0, 0.71, 0.445, 1.59, 0.095, 1.1, 0.88, 0.36, 0.36, 0.72),
  Erick: fit(0, 0.8, 0.48, 1.75, 0.04, 1.12, 0.92, 0.37, 0.38, 0.78),
  Motorbike_02: fit(0, 0.76, -0.22, 1.79, 0.055, 1.02, 0.25, 0.25, 0.33, 0.14),
  Motorbike_03: fit(0, 0.74, -0.25, 1.83, 0.09, 1.03, 0.29, 0.29, 0.25, -0.34),
};

// Where passengers sit in the three-wheelers, in the same frame: cushion height, floor under the shoes, how far ahead of
// the hips the feet stand, what an outer hand can hold on to, and which way the bench faces (yaw). In the order in
// which the places fill up. `beside` is the edge of the driver's own seat: the driver moves over for them.
export const benches = {
  Auto: { roof: 1.6, size: 0.93, places: [
    { x: 0.32, z: -0.56, y: 0.715, floor: 0.37, reach: 0.40 },
    { x: -0.32, z: -0.56, y: 0.715, floor: 0.37, reach: 0.40 },
    { x: 0, z: -0.41, y: 0.715, floor: 0.38, reach: 0.37 },
    { x: 0.33, z: 0.38, y: 0.71, floor: 0.37, reach: 0.36, beside: true },
  ] },
  // The two rows face each other. They sit a little out of line, so that the feet stand beside each other.
  Erick: { roof: 1.755, size: 0.93, places: [
    { x: 0.27, z: -0.9, y: 0.85, floor: 0.39, reach: 0.37, grip: [0.516, 1.06, -0.6] },
    { x: -0.19, z: -0.9, y: 0.85, floor: 0.39, reach: 0.37, grip: [-0.516, 1.06, -0.6] },
    { x: -0.27, z: 0, y: 0.77, floor: 0.39, reach: 0.38, yaw: Math.PI, grip: [-0.516, 1.06, -0.3] },
    { x: 0.19, z: 0, y: 0.77, floor: 0.39, reach: 0.38, yaw: Math.PI, grip: [0.516, 1.06, -0.3] },
  ] },
};
// The rear bench of the cars whose cabin has one: where they sit on it, its height and the roof over their heads, measured
// in the models. In the others there is only the floor, and the seat comes from occupants().
const bench = (z, y, roof) => ({ z, y, roof });
export const rears = {
  M800: bench(-0.75, 0.48, 1.32), Omni: bench(-0.82, 0.76, 1.55), Eeco: bench(-0.9, 0.81, 1.7), Nano: bench(-0.78, 0.64, 1.59),
  City: bench(-0.9, 0.52, 1.42), Ertiga: bench(-1.1, 0.66, 1.65), AmbyTaxi: bench(-0.86, 0.61, 1.47), Ambassador: bench(-0.86, 0.61, 1.47),
  Innova: bench(-0.78, 0.74, 1.62), Bolero: bench(-0.76, 0.85, 1.71), ScorpioS11: bench(-0.98, 0.8, 1.85), Scorpio: bench(-1.05, 0.76, 1.75), Swift: bench(-0.93, 0.61, 1.45), Roxx: bench(-1.02, 0.97, 1.86),
};
export const BESIDE = -0.1;   // how far the driver moves over

// The first empty place of a three-wheeler, or -1 where nobody else fits.
export const freePlace = (v) => (benches[v.variant] || benches.Auto).places.findIndex((_, i) => !v.seats.some((s) => s.place === i));
// A place on a bench as a seat record. seat-crew.js fits it to whoever sits there.
export function benchSeat(variant, place, who, more) {
  const { x, y, z, yaw = 0 } = (benches[variant] || benches.Auto).places[place];
  return { x, y: y + 0.1, z, yaw, who, scale: 0.9, driver: false, place, ...more };
}
