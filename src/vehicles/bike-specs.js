// Metres in the bike's frame. One set of mounts for the live and baked riders.
export const bikes = {
  SplendorPlus: {
    name: 'Commuter 100 Custom',
    model: 'YBR125',
    fork: 0.35,
    base: 1.236,
    hip: 0.872,
    bar: [0.245, 1.049, 0.218],
    ankle: [0.16, 0.397, -0.069],
    pitch: 0.14,
  },
  YBR125: {
    name: 'Streetline 125',
    model: 'YBR125',
    fork: 0.36,
    base: 1.29,
    hip: 0.88,
    bar: [0.245, 1.049, 0.228],
    ankle: [0.16, 0.397, -0.074],
    pitch: 0.15,
  },
  // Keep the original save / URL key for the replacement Pulsar.
  Pulsar150: {
    name: 'Voltline 135',
    model: 'Pulsar135LS',
    fork: 0.413,
    base: 1.325,
    hip: 0.933,
    bar: [0.337, 1.026, 0.303],
    ankle: [0.192, 0.396, -0.112],
    pitch: 0.27,
  },
  Classic350: {
    name: 'Old Guard 350',
    base: 1.39,
    hip: 0.892,
    bar: [0.334, 1.079, 0.206],
    ankle: [0.216, 0.394, 0.018],
    pitch: 0.126,
  },
};
