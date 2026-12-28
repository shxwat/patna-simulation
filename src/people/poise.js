import * as THREE from 'three';

// How a man carries himself. The clips of the bundled crowd hold the arms out from the body with the wrists cocked and
// the palms turned back, and swing the hips from side to side. Here the pelvis keeps still, the chest stays up and
// square to the way he goes, the arms hang free of the body and the palms face the thighs. The legs are the clip's own.
const UP = new THREE.Vector3(0, 1, 0);
const root = new THREE.Quaternion(), rootInv = new THREE.Quaternion(), world = new THREE.Quaternion(), parent = new THREE.Quaternion();
const dev = new THREE.Quaternion(), turn = new THREE.Quaternion(), euler = new THREE.Euler();
const a = new THREE.Vector3(), b = new THREE.Vector3(), from = new THREE.Vector3(), to = new THREE.Vector3(), along = new THREE.Vector3();
const forward = new THREE.Vector3(), out = new THREE.Vector3();

const turnBy = (bone, q) => {   // a turn in world space about the joint
  bone.getWorldQuaternion(world).premultiply(q);
  bone.parent.getWorldQuaternion(parent);
  bone.quaternion.copy(parent.invert().multiply(world));
  bone.updateMatrixWorld(true);
};
const reachFrom = (one, two, v) => v.copy(b.setFromMatrixPosition(two.matrixWorld)).sub(a.setFromMatrixPosition(one.matrixWorld)).normalize();

// The rest pose of hips and chest relative to the root: what "square and upright" is for this rig.
function restOf(avatar) {
  if (avatar.poiseRest) return avatar.poiseRest;
  const mesh = avatar.meshes.find((m) => m.isSkinnedMesh), rest = avatar.poiseRest = {};
  for (const name of ['Hips', 'Spine2']) {
    const at = mesh.skeleton.bones.indexOf(avatar.bones[name]);
    if (at < 0) return avatar.poiseRest = {};
    const m = mesh.bindMatrix.clone().invert().multiply(mesh.skeleton.boneInverses[at].clone().invert());
    rest[name] = new THREE.Quaternion().setFromRotationMatrix(m.premultiply(new THREE.Matrix4().extractRotation(avatar.root.matrixWorld.clone().invert().multiply(mesh.matrixWorld)))).invert();
  }
  return rest;
}

// Take out part of how far a bone is turned from upright. `at`: the joint that makes the correction.
function square(avatar, name, at, [pitch, yaw, roll], lean = 0) {
  const rest = restOf(avatar)[name], bone = avatar.bones[name], joint = avatar.bones[at];
  if (!rest || !bone || !joint) return;
  bone.getWorldQuaternion(dev).premultiply(rootInv).multiply(rest);
  euler.setFromQuaternion(dev, 'YXZ');
  turn.setFromEuler(euler.set(-euler.x * pitch - lean, -euler.y * yaw, -euler.z * roll, 'YXZ')).premultiply(root).multiply(rootInv);
  turnBy(joint, turn);
}

export function carry(avatar, weight, arms, moving) {
  const { bones } = avatar;
  avatar.root.updateMatrixWorld(true);
  avatar.root.getWorldQuaternion(root); rootInv.copy(root).invert();
  if (weight > 0) {
    square(avatar, 'Hips', 'Hips', [.35 * weight, .62 * weight, .72 * weight]);
    square(avatar, 'Spine2', 'Spine', [.55 * weight, .7 * weight, .7 * weight], .035 * weight);
  }
  forward.set(0, 0, 1).applyQuaternion(root);
  // a still pelvis sets the feet wider apart than the clip did: bring the thighs in again
  if (weight > 0 && moving > 0) for (const side of [1, -1]) {
    const thigh = bones[side > 0 ? 'LeftUpLeg' : 'RightUpLeg'];
    if (thigh) turnBy(thigh, turn.setFromAxisAngle(forward, -side * .034 * weight * moving));
  }
  if (arms <= 0) return;
  for (const side of ['Left', 'Right']) {
    const arm = bones[side + 'Arm'], fore = bones[side + 'ForeArm'], hand = bones[side + 'Hand'];
    const middle = bones[side + 'HandMiddle1'], index = bones[side + 'HandIndex1'], little = bones[side + 'HandPinky1'];
    if (!arm || !fore || !hand || !middle || !index || !little) continue;
    out.set(side === 'Left' ? 1 : -1, 0, 0).applyQuaternion(root);
    // The angle out from the body, seen from the front: a hand's breadth of air between wrist and thigh. Closer than that
    // the hands looked glued to his legs. On the move the arms swing wider than in the clip, and behind him as well.
    for (const [one, two, want, wide, back] of [[arm, fore, .23, .45, .14], [fore, hand, .12, .2, .12]]) {
      reachFrom(one, two, from);
      const o = from.dot(out), u = from.dot(UP), ahead = Math.asin(THREE.MathUtils.clamp(from.dot(forward), -1, 1));
      const swing = ahead + (ahead * wide - back) * moving * arms, f = Math.sin(swing), size = Math.cos(swing), angle = Math.atan2(o, -u);
      const now = angle + (want - angle) * .85 * arms * THREE.MathUtils.smoothstep(size, .3, .7);
      to.copy(forward).multiplyScalar(f).addScaledVector(out, Math.sin(now) * size).addScaledVector(UP, -Math.cos(now) * size).normalize();
      turnBy(one, turn.setFromUnitVectors(from, to));
    }
    // the hand in line with the forearm, a little closed towards the thigh
    reachFrom(fore, hand, along); reachFrom(hand, middle, from);
    to.copy(along).addScaledVector(out, -.05).addScaledVector(forward, .06).normalize();
    turnBy(hand, turn.identity().slerp(dev.setFromUnitVectors(from, to), arms));
    // the palm to the thigh: half of the roll in the forearm, so the wrist does not wring
    for (const [bone, share] of [[fore, .5], [hand, 1]]) {
      reachFrom(hand, middle, along);
      reachFrom(little, index, from).addScaledVector(along, -from.dot(along)).normalize();
      to.copy(forward).addScaledVector(out, -.12).addScaledVector(along, -to.dot(along)).normalize();
      const roll = Math.atan2(a.crossVectors(from, to).dot(along), from.dot(to));
      if (bone === fore) reachFrom(fore, hand, along);
      turnBy(bone, turn.setFromAxisAngle(along, roll * share * arms));
    }
  }
}
