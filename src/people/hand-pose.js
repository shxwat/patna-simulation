import { Euler, Quaternion } from 'three';

// Local joint angles in radians for the cast's Y-along-finger skeletons.
// Mirror abduction and thumb opposition, keeping flexion towards the palm.
// Each row is MCP, PIP, DIP, then knuckle spread. The thumb has its own axes.
const poses = {};
function define(name, thumb, fingers) {
  poses[name] = {};
  for (const side of ['Left', 'Right']) {
    const mirror = side === 'Left' ? -1 : 1;
    const joints = (poses[name][side] = []);
    const digit = (key, rotations) =>
      rotations.forEach(([x, y, z], i) => {
        const rotation = new Quaternion().setFromEuler(new Euler(x, y * mirror, z * mirror));
        joints.push([side + 'Hand' + key + (i + 1), rotation]);
      });
    digit('Thumb', thumb);
    fingers.forEach(([a, b, c, s], i) =>
      digit(['Index', 'Middle', 'Ring', 'Pinky'][i], [
        [a, 0, s],
        [b, 0, 0],
        [c, 0, 0],
      ])
    );
  }
}

define('open', [
  [0.15, -0.46, -0.82],
  [0.08, 0.32, 0.23],
  [0.06, 0.09, 0.12],
], [
  [-0.09, 0.11, 0.07, -0.135],
  [-0.07, 0.14, 0.08, -0.025],
  [-0.04, 0.18, 0.1, 0.097],
  [-0.025, 0.22, 0.13, 0.26],
]);
define('prayer', [
  [0.11, -0.38, -0.63],
  [0.07, 0.25, 0.22],
  [0.05, 0.07, 0.08],
], [
  [-0.04, 0.03, 0.02, -0.04],
  [-0.04, 0.03, 0.02, 0],
  [-0.04, 0.03, 0.02, 0.035],
  [-0.04, 0.04, 0.02, 0.08],
]);
define('rest', [
  [0.32, -0.53, -0.73],
  [0.16, 0.18, 0.38],
  [0.1, 0.04, 0.18],
], [
  [0.1, 0.25, 0.14, -0.06],
  [0.15, 0.34, 0.19, -0.01],
  [0.19, 0.41, 0.22, 0.065],
  [0.24, 0.47, 0.27, 0.16],
]);
// hanging loose: the fingers half closed and together, the thumb along the first of them
define('easy', [
  [0.36, -0.40, -0.44],
  [0.16, 0.12, 0.26],
  [0.12, 0.04, 0.22],
], [
  [0.26, 0.42, 0.24, -0.02],
  [0.33, 0.50, 0.28, 0],
  [0.40, 0.56, 0.31, 0.02],
  [0.46, 0.60, 0.34, 0.06],
]);
define('phone', [
  [0.45, -0.51, -0.74],
  [0.21, 0.18, 0.47],
  [0.15, 0.06, 0.23],
], [
  [0.02, 0.12, 0.08, -0.045],
  [0.05, 0.14, 0.09, 0],
  [0.08, 0.17, 0.12, 0.04],
  [0.16, 0.24, 0.16, 0.11],
]);
const opposed = [
  [0.61, -0.74, -0.64],
  [0.26, 0.23, 0.66],
  [0.17, 0.06, 0.49],
];
define('cup', opposed, [
  [0.51, 0.69, 0.39, -0.065],
  [0.58, 0.75, 0.45, 0],
  [0.64, 0.81, 0.48, 0.05],
  [0.7, 0.84, 0.52, 0.12],
]);
define('handle', opposed, [
  [0.4, 0.82, 0.52, -0.045],
  [0.48, 0.94, 0.61, 0],
  [0.54, 0.96, 0.63, 0.045],
  [0.61, 0.95, 0.58, 0.09],
]);
define('wheel', opposed, [
  [0.48, 0.92, 0.48, -0.04],
  [0.59, 1.02, 0.55, 0],
  [0.66, 1.08, 0.62, 0.04],
  [0.72, 1.06, 0.64, 0.09],
]);
define('bar', opposed, [
  [0.59, 1.05, 0.62, -0.04],
  [0.65, 1.13, 0.68, 0],
  [0.72, 1.15, 0.7, 0.04],
  [0.79, 1.12, 0.69, 0.08],
]);
define('fist', [
  [0.7, -0.86, -0.51],
  [0.25, 0.18, 0.88],
  [0.18, 0.02, 0.64],
], [
  [1.04, 1.37, 0.74, -0.02],
  [1.12, 1.46, 0.8, 0],
  [1.17, 1.48, 0.83, 0.03],
  [1.22, 1.42, 0.79, 0.07],
]);

// The joints of a pose, for baking it into a clip: { LeftHandIndex1: Quaternion, ... }
export const handJoints = (kind) => Object.fromEntries([...poses[kind].Left, ...poses[kind].Right]);

// Absolute targets avoid adding another curl each time a held pose is drawn.
export function poseHand(bones, side, kind, weight = 1) {
  if (!(weight > 0)) return;
  const joints = poses[kind][side];
  for (let i = 0; i < joints.length; i++) {
    const bone = bones[joints[i][0]];
    if (!bone) continue;
    if (weight >= 1) bone.quaternion.copy(joints[i][1]);
    else bone.quaternion.slerp(joints[i][1], weight);
  }
}
