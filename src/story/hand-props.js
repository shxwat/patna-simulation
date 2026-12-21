// Solve hands after the base clip in actor space so the props stay steady
// through wrist rotations, including when the train moves.
import { poseHand } from '../people/hand-pose.js';
import * as THREE from 'three';
import { aimJoint, reach } from '../people/rig.js';

export function holdProp(body, prop) {
  const b = body.bones,
    root = body.group;
  const bite = prop.getObjectByName('filled puri');
  const phone = prop.userData.prop === 'phone';
  if (!b.RightHandIndex1 || !b.LeftHandMiddle1) return null;
  root.add(prop);
  prop.scale.setScalar(1);
  prop.rotation.set(0, 0, 0);
  const start = body.time;
  const v = () => new THREE.Vector3();
  const wrist = v(),
    pole = v(),
    lip = v(),
    goal = v(),
    x = v(),
    y = v(),
    z = v(),
    base = v(),
    dir = v();
  const matrix = new THREE.Matrix4(),
    q = new THREE.Quaternion(),
    inv = q.clone(),
    parent = q.clone(),
    palm = q.clone();
  const step = THREE.MathUtils.smoothstep;
  function basis(across, forward, out) {
    y.copy(forward).normalize();
    z.crossVectors(across, y).normalize();
    x.crossVectors(y, z);
    return out.setFromRotationMatrix(matrix.makeBasis(x, y, z));
  }
  // Align the actual palm, independent of the imported skeleton's bone roll.
  function hand(side, point, forward, across) {
    const key = side + 'Hand',
      hand = b[key];
    const up = side === 'Left';
    wrist.copy(point).addScaledVector(forward.normalize(), up ? -0.073 : phone ? -0.066 : bite ? -.121 + .029 * grasp : -.112);
    pole.set(up ? 0.66 : phone ? -1.65 : -0.72, -1, -0.16).transformDirection(root.matrixWorld);
    reach(b[side + 'Arm'], b[side + 'ForeArm'], hand, root.localToWorld(wrist), pole, 1);
    hand.getWorldPosition(wrist);
    dir.subVectors(b[key + 'Middle1'].getWorldPosition(dir), wrist);
    base.subVectors(b[key + 'Index1'].getWorldPosition(base), b[key + 'Pinky1'].getWorldPosition(pole));
    basis(base, dir, inv).invert();
    basis(across.transformDirection(root.matrixWorld), forward.transformDirection(root.matrixWorld), q);
    hand.parent.getWorldQuaternion(parent).invert();
    hand.getWorldQuaternion(palm);
    hand.quaternion.copy(parent.multiply(q).multiply(inv).multiply(palm));
    hand.updateMatrixWorld(true);
  }
  const pickup = basis(v().set(0,.16,-1), v().set(.9,-.21,.21), q).clone().invert();
  const carry = q.clone();
  let grasp = 0;
  const forward = v(),
    across = v();
  if (prop.userData.prop === 'cigarette') {
    const mount = prop.userData.mounts.lips;
    const angle = new THREE.Quaternion().setFromEuler(new THREE.Euler(...mount.rotation));
    const grip = v(), offset = v(), target = v();
    const arm = [b.RightArm, b.RightForeArm, b.RightHand];
    const rest = arm.map(() => new THREE.Quaternion());
    const carry = new THREE.Quaternion().setFromEuler(new THREE.Euler(.54, -.48, 0));
    function fingers() {
      b.RightHandIndex3.getWorldPosition(grip);
      grip.lerp(b.RightHandMiddle3.getWorldPosition(base), .5);
      return grip;
    }
    return function puff() {
      const t = body.time - start;
      const lift = step(t, .12, .82) - step(t, 2.02, 2.68);
      const blend = step(t, 0, .27) - step(t, 2.53, 2.84);
      arm.forEach((bone, i) => rest[i].copy(bone.quaternion));
      root.updateWorldMatrix(true, true);

      // Fit the filter to the closed lip seam in the head's rotating frame.
      root.getWorldQuaternion(inv).invert();
      b.Head.getWorldQuaternion(q).premultiply(inv);
      root.worldToLocal(b.Head.getWorldPosition(lip));
      lip.add(base.fromArray(mount.position).applyQuaternion(q));
      prop.quaternion.copy(carry).slerp(q.multiply(angle), lift);
      offset.set(0, 0, .034).applyQuaternion(prop.quaternion);
      // Carry the filter and wrist along the same arc. The cigarette always
      // follows the finger pads, including while the elbow is extending.
      const arc = Math.sin(Math.PI * lift);
      target.set(-.235, .95, .208).lerp(lip, lift).add(offset);
      target.z += .16 * arc;
      target.x -= .045 * arc;
      hand('Right', target, forward.set(.8, -.42 + .84 * lift, .21 - .38 * lift),
        across.set(-.32, 1, -.14));
      for (const finger of ['Ring', 'Pinky']) {
        const key = 'RightHand' + finger;
        const k = finger === 'Ring' ? .18 : .26;
        b[key + '1'].rotateX(k);
        b[key + '2'].rotateX(k + .13 * lift);
      }
      // Align the pads on opposite sides of the paper without snapping
      // either finger to a fully bent IK solution.
      const centre = dir.copy(fingers());
      for (const finger of ['Index', 'Middle']) {
        const key = 'RightHand' + finger;
        const side = finger === 'Index' ? 1 : -1;
        goal.set(0, side * .013, 0).applyQuaternion(prop.quaternion);
        goal.applyQuaternion(root.getWorldQuaternion(q)).add(centre);
        aimJoint(b[key + '1'], b[key + '3'], goal);
      }
      b.RightHand.getWorldQuaternion(palm);
      goal.copy(target).sub(root.worldToLocal(fingers()));
      b.RightHand.getWorldPosition(wrist);
      wrist.add(goal.applyQuaternion(root.getWorldQuaternion(q)));
      reach(b.RightArm, b.RightForeArm, b.RightHand, wrist,
        pole.set(-.68, -1, -.12).transformDirection(root.matrixWorld), 1);
      b.RightForeArm.getWorldQuaternion(parent).invert();
      b.RightHand.quaternion.copy(parent.multiply(palm));
      arm.forEach((bone, i) => bone.quaternion.slerp(rest[i], 1 - blend));
      prop.position.copy(root.worldToLocal(fingers())).sub(offset);
      if (t > 1.35) prop.userData.setEmber(1 - .8 * step(t, 1.35, 2.1));
    };
  }
  if (!bite)
    return function hold() {
      const t = body.time - start;
      const k = phone
        ? step(t, 0, 0.98) * (1 - body.weights.lowerPhone)
        : step(t, body.sipAt, body.sipAt + 1.12) - step(t, body.sipAt + 1.84, body.sipAt + 2.92);
      const tilt = phone
        ? 0
        : step(t, body.sipAt + 0.92, body.sipAt + 1.52) - step(t, body.sipAt + 1.69, body.sipAt + 2.22);
      b.Spine2.rotateX((phone ? 0.096 : 0.048) * k);
      b.Neck.rotateX((phone ? 0.24 : 0.045) * k - 0.085 * tilt);
      b.Head.rotateX((phone ? 0.19 : 0.045) * k - 0.058 * tilt);
      root.updateWorldMatrix(true, true);
      root.worldToLocal(b.Head.getWorldPosition(lip));
      if (phone) {
        prop.rotation.set(0.49, Math.PI - .46, 0.04);
        goal.set(-0.15, lip.y - 0.36, 0.29).lerp(wrist.set(-0.073, lip.y - 0.196, 0.405), k);
      } else {
        prop.rotation.set(-0.64 * tilt, 0, 0.05 * k);
        // Pivot the near rim around the mouth instead of rotating the
        // cup centre into the jaw. Follow head turns during dialogue.
        root.getWorldQuaternion(inv).invert();
        b.Head.getWorldQuaternion(q).premultiply(inv);
        lip.add(base.set(0, 0, .13).applyQuaternion(q));
        lip.sub(base.set(0, .035, -.034).applyQuaternion(prop.quaternion));
        goal.set(-0.196, 1.135 + 0.012 * Math.sin(2 * t), 0.295).lerp(lip, k);
        goal.z += 0.1 * Math.sin(Math.PI * k);
        // The giver and receiver share a world-space transfer point. Move
        // the cup before solving the wrist so the grip travels with it.
        const transfer = prop.userData.transfer;
        if (transfer) goal.lerp(root.worldToLocal(base.copy(transfer.at)), transfer.weight);
      }
      prop.position.copy(goal);
      if (phone) {
        // The chassis is 72 x 155 x 8.5 mm. Support its back with the four
        // fingers and bring only the thumb around the near edge to the glass.
        const local = (x, y, z) => wrist.set(x, y, z).applyQuaternion(prop.quaternion).add(prop.position);
        goal.copy(local(0.025, -0.013, -0.033));
        hand(
          'Right',
          goal,
          forward.set(-0.88, 0.38, 0).applyQuaternion(prop.quaternion),
          across.set(0.38, 0.88, 0).applyQuaternion(prop.quaternion)
        );
        for (const name of ['Index', 'Middle', 'Ring', 'Pinky']) {
          for (let i = 1; i <= 3; i++) b['RightHand' + name + i].quaternion.identity();
        }
        // The longer fingers wrap around the far edge. The shorter pair
        // supports the back, stopping short of the glass at full flexion.
        b.RightHandIndex2.rotateX(.08);
        b.RightHandIndex3.rotateX(.46);
        b.RightHandMiddle2.rotateX(.37);
        b.RightHandMiddle3.rotateX(.7);
        b.RightHandRing2.rotateX(.4);
        b.RightHandRing3.rotateX(.63);
        b.RightHandPinky2.rotateX(.18);
        b.RightHandPinky3.rotateX(.36);
        local(0.043, -0.01, 0.019);
        pole.set(1, 0, 0.3).applyQuaternion(prop.quaternion).transformDirection(root.matrixWorld);
        reach(b.RightHandThumb1, b.RightHandThumb2, b.RightHandThumb3, root.localToWorld(wrist), pole, 1);
        b.RightHandThumb3.quaternion.identity();
        return;
      }
      // The palm tracks the side of the cup, with the fingers around the
      // near wall and the thumb on the opposite side. Tip the entire grip.
      q.setFromAxisAngle(y.set(0, 1, 0), .66).premultiply(prop.quaternion);
      forward.set(.26, .08, .96).applyQuaternion(q);
      across.set(0, 1, 0).applyQuaternion(prop.quaternion);
      goal.set(-.049, .006, .055).applyQuaternion(q).add(prop.position);
      hand('Right', goal, forward, across);
      poseHand(b, 'Right', 'cup');
      b.RightHandThumb1.rotateZ(-.08);
      b.RightHandThumb2.rotateZ(-.48);
      b.RightHandRing1.rotateX(-.11);
      b.RightHandPinky1.rotateX(-.12);
      b.RightHandIndex1.rotateX(-.05);
    };
  return function feed() {
    const t = body.time - start;
    const pick = step(t, 0.35, 1.25),
      lift = step(t, 1.43, 2.36),
      lower = step(t, 2.76, 3.96);
    const biteTime = step(t, 2.36, 2.55);
    const gaze = step(t, 0.12, 0.88) - step(t, 1.75, 2.34);
    const chew = (step(t, 2.5, 2.74) - step(t, 3.42, 3.88)) * Math.sin(t * 15);
    const recipient = body.recipient;
    if (!recipient?.bones?.Head) return;
    recipient.leanIn = step(t, 1.38, 2.35) - step(t, 2.7, 3.74);
    recipient.bite = 0.95 * (step(t, 2.13, 2.42) - step(t, 2.56, 2.73)) + 0.22 * Math.abs(chew);
    b.Neck.rotateX(0.192 * gaze + 0.07 * lift * (1 - lower));
    b.Head.rotateX(0.15 * gaze);
    root.updateWorldMatrix(true, true);
    const bowl = prop.position.set(0.176, 1.115 + 0.011 * Math.sin(2 * t) + 0.026 * gaze, 0.27);
    hand(
      'Left',
      goal.copy(bowl).addScaledVector(y.set(0, 1, 0), -0.039),
      forward.set(-0.49, .055, 1),
      across.set(1, 0, 0.49)
    );
    // Straighten the supporting fingers instead of inheriting a closed idle fist.
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const key = 'LeftHand' + finger;
      for (let i = 1; i <= 3; i++) b[key + i].quaternion.identity();
    }
    for (let i = 1; i <= 3; i++) b['LeftHandThumb' + i].quaternion.identity();
    // Support the curved rim with the pads of the outer fingers.
    for (const finger of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const key = 'LeftHand' + finger;
      b[key + '2'].rotateX(.28);
      b[key + '3'].rotateX(.19);
    }
    // Track the receiving actor, including her lean, instead of Raghu's mouth.
    recipient.bones.Head.getWorldPosition(lip);
    lip.addScaledVector(
      dir.set(0, 0, 1).transformDirection(recipient.group.matrixWorld),
      0.142 - 0.023 * biteTime
    );
    root.worldToLocal(lip);
    lip.y -= 0.008;

    // Start beside the bowl. A short finger pickup keeps the elbow low.
    goal.set(-0.038, 1.164, 0.252).lerp(bowl, pick);
    goal.y += 0.046 * pick + 0.049 * Math.sin(Math.PI * pick);
    goal.lerp(lip, lift);
    goal.x -= 0.037 * Math.sin(Math.PI * lift);
    goal.y += 0.012 * Math.sin(Math.PI * lift);
    goal.lerp(wrist.set(-0.09, 1.12, 0.25), lower);
    goal.z -= 0.035 * Math.sin(Math.PI * lower);
    const raised = lift * (1 - lower);
    const waiting = 1 - step(t, .35, .98) + lower;
    poseHand(b, 'Right', 'rest', waiting);
    grasp = step(t, .78, 1.33) - step(t, 2.55, 2.94);
    forward.set(.9 - .41 * raised, -.12 + .22 * raised - .09 * pick * (1-lift), .21 + .65 * raised + .38 * waiting);
    across.set(0, .16 + .63 * raised + .7 * waiting, -1);
    // Rotate the grip and the finger bend planes with the hand. A fixed
    // world-space pole folds fingers backwards as the wrist turns to feed.
    basis(across, forward, carry).multiply(pickup);
    wrist.set(0, .047 * pick * (1-lower), .011 * grasp).applyQuaternion(carry).add(goal);
    hand('Right', wrist, forward, across);
    // Oppose the thumb to three pads around the shell, then release at the lips.
    const pinch = step(t, 1.05, 1.43) - step(t, 2.55, 2.82);
    // Lift the outer fingers over the spare shells before the ring finger closes.
    const curl = step(t, .38, 1.02) - step(t, 2.85, 3.7);
    for (const finger of ['Ring', 'Pinky']) {
      const key = 'RightHand' + finger;
      b[key + '1'].rotateX((-.53 + .39 * raised) * curl);
      b[key + '2'].rotateX((.12 + .34 * raised) * curl);
      b[key + '3'].rotateX(.16 * curl);
    }
    if (pinch > 0) {
      for (const finger of ['Thumb', 'Index', 'Middle', 'Ring']) {
        const key = 'RightHand' + finger;
        const side = finger === 'Thumb' ? -1 : 1;
        if (finger === 'Thumb') wrist.set(-.027, .009, -.012);
        else if (finger === 'Ring') wrist.set(-.009, .017, .025);
        else wrist.set(.022, .019, finger === 'Middle' ? .012 : -.014);
        wrist.applyQuaternion(carry).add(goal);
        pole.set(.8, side, finger === 'Ring' ? .5 : -.15).applyQuaternion(carry).transformDirection(root.matrixWorld);
        reach(b[key + '1'], b[key + '2'], b[key + '3'], root.localToWorld(wrist), pole, pinch);
      }
    }
    if (t >= 1.43) bite.position.copy(goal).sub(bowl);
    bite.visible = t < 2.55;
  };
}
