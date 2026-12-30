// How each kind of vehicle drives (top speed in m/s, accelerations in m/s², mass against a hatchback) and its paints.
export const TYPES = {
  hatch: { maxV: 44, accel: 7.5, brake: 14, steer: 0.62, grip: 11, mass: 1.0, colors: [0xf2f2f0, 0xf2f2f0, 0xbfc3c8, 0xc0392b, 0x1f4e8c, 0x8a8f96, 0x7a1f2b, 0x2b2b2b] },
  sedan: { maxV: 50, accel: 8.5, brake: 15, steer: 0.58, grip: 11.5, mass: 1.1, colors: [0xf2f2f0, 0xf2f2f0, 0xbfc3c8, 0x2b2b2b, 0x1e3f6e, 0x6b6f74, 0x8e1b1b] },
  suv: { maxV: 47, accel: 8, brake: 14, steer: 0.55, grip: 10, mass: 1.4, colors: [0xf2f2f0, 0xf2f2f0, 0x1c1c1c, 0x5b5f63, 0x7a2020, 0xd8d4c8] },
  auto: { maxV: 18, accel: 3.4, brake: 9, steer: 0.75, grip: 9, mass: 0.6, colors: [0xf2c218, 0xf2c218, 0x1d1d1d] },
  bus: { maxV: 25, accel: 2.4, brake: 8, steer: 0.5, grip: 8, mass: 4, colors: [0xe9e2cf, 0xd04a2a, 0x2f6fb8] },
  truck: { maxV: 24, accel: 2.2, brake: 8, steer: 0.5, grip: 8, mass: 4, colors: [0xe07b1a, 0xd23b2a, 0x1f6fb5, 0xe2c21f] },
  bike: { maxV: 40, accel: 9.5, brake: 13, steer: 0.75, grip: 12, mass: 0.35, colors: [0xd0d0d0, 0xc0392b, 0x1f4e8c, 0x1a1a1a, 0xe2e2e2, 0x2c7a3c] },
};
