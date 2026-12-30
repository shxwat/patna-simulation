import { animatePortrait } from '../pedestrians/portraits.js';
import { NEAR_SCAN, FAR_SCAN } from '../pedestrians/scan-review.js';
import { ScanContacts } from '../pedestrians/scan-contacts.js';
import { clothOf } from '../pedestrians/clothes.js';
import * as THREE from 'three';
import * as SkeletonUtils from '../../lib/addons/SkeletonUtils.js';

import { CAR_SEATED_TIME, getBones, reach, aimJoint } from './rig.js';
import { GroundReaction } from './reaction.js';
import { gaitName } from '../pedestrians/gait.js';
import { createOfficerEyes, lookAtTraffic, officerBlink } from '../pedestrians/officer-face.js';
import { poseHand } from './hand-pose.js';
import { carry } from './poise.js';
import { poseFace } from '../pedestrians/cast.js';

const Y = new THREE.Vector3(0, 1, 0);
const relaxedFinger = new THREE.Quaternion();
const _emA = new THREE.Vector3(), _emB = new THREE.Vector3();
const _emC = new THREE.Vector3(), _emD = new THREE.Vector3();
// Hand directions as [out from the body, up, ahead].
const HAND = {
  up: [.05, 1, .06], down: [0, -1, .1], ahead: [0, .08, 1], aheadDown: [0, -.75, .7], aheadOut: [.55, .05, .8], back: [0, .1, -1],
  upAhead: [-.1, .75, .65], acrossUp: [-.65, .7, .2], inward: [-1, 0, .1], out: [.75, 0, .6], backIn: [-.55, .3, -.75], capIn: [-.8, -.6, 0],
};
const ON_THE_MOVE = new Set(['raise', 'arms', 'cover', 'scold', 'wave', 'point', 'beckon', 'waveon', 'halt', 'pull']);
const phoneGeo = new THREE.BoxGeometry(.068,.119,.012);
const phoneMat = new THREE.MeshStandardMaterial({ color:0x262936,roughness:.43,metalness:.2 });
const cupGeo = new THREE.CylinderGeometry(.033,.024,.071,12,1,true).translate(0,.027,0);
const cupMat = new THREE.MeshStandardMaterial({ color:0x9f6242, roughness:.9,side:THREE.DoubleSide });
const current = new THREE.Vector3(), target = new THREE.Vector3(), pole = new THREE.Vector3();
const q = new THREE.Quaternion(), pq = new THREE.Quaternion();
const wristGoal = new THREE.Vector3(), fingers = new THREE.Vector3(), palm = new THREE.Vector3();
const upper = new THREE.Vector3(), lower = new THREE.Vector3();
const phoneAxis = new THREE.Vector3(), phoneSide = new THREE.Vector3(), phoneNormal = new THREE.Vector3();
const phoneFrame = new THREE.Matrix4();
const soleV = new THREE.Vector3(), want3 = new THREE.Vector3();
const rootQ = new THREE.Quaternion(), rel = new THREE.Quaternion(), dev = new THREE.Quaternion(), dq = new THREE.Quaternion(), q2 = new THREE.Quaternion(), Zaxis = new THREE.Vector3(0, 0, 1);
const want = new THREE.Vector3(), fwdV = new THREE.Vector3(), leftV = new THREE.Vector3();
const EASE = (v) => THREE.MathUtils.smoothstep(v, 0, 1);
export const PUNCH_CONTACT = 0.195;
export const PUNCH_LENGTH = 0.49;
const _spH = new THREE.Vector3(), _spT = new THREE.Vector3(), _spL = new THREE.Vector3();

// Pull a running torso back toward a natural forward pitch: about 4° jogging to 10° at a full sprint, measured
// hips to upper spine, with the neck and head counter-rotated so the gaze stays level.
function uprightSpine(bones, yaw, speed, lean = 0, weight = 1) {
  const hips = bones.Hips, top = bones.Spine2 || bones.Spine1, sp = bones.Spine;
  if (!hips || !top || !sp || weight <= 0.02) return;
  const lat = _spL.set(Math.cos(yaw), 0, -Math.sin(yaw));
  hips.getWorldPosition(_spH); top.getWorldPosition(_spT);
  const dy = Math.max(1e-4, _spT.y - _spH.y);
  const pitch = Math.atan2((_spT.x - _spH.x) * Math.sin(yaw) + (_spT.z - _spH.z) * Math.cos(yaw), dy);
  const target = (speed <= 3.7 ? THREE.MathUtils.lerp(0.068, 0.135, THREE.MathUtils.smoothstep(speed, 2.2, 3.3))
    : THREE.MathUtils.lerp(0.135, 0.18, THREE.MathUtils.smoothstep(speed, 3.7, 5.0))) + THREE.MathUtils.clamp(lean * 0.22, -0.025, 0.038);
  const excess = pitch - target, corr = excess * weight * (excess > 0 ? 1 : 0.45);
  if (Math.abs(corr) < 0.004) return;
  rotWorld(sp, lat, -corr * 0.62, !bones.Spine1);
  if (bones.Spine1) rotWorld(bones.Spine1, lat, -corr * 0.48, !bones.Spine2);
  if (bones.Spine2) rotWorld(bones.Spine2, lat, -corr * 0.28, false);
  if (bones.Neck) rotWorld(bones.Neck, lat, corr * 0.48, false);
  if (bones.Head) rotWorld(bones.Head, lat, corr * 0.48, false);
  hips.updateMatrixWorld(true);
}

// Clip choice by speed. The sprint clip's own pace is ~5.2 m/s and the run's ~2.8 m/s: the switch sits between
// the two (geometric mean), so neither plays at a cadence far from its own (a sprint at 3.6 m/s hung in the air).
export const gaitFor = gaitName;

export function advanceGait(p, tpl, distance, speed, gait, scale = 1) {
  // Interpolate step length through the same speed bands as the mixer.
  // A small speed fluctuation around a clip boundary must not double cadence.
  let length = tpl.gaits[gait]?.stride || tpl.gaits.walk?.stride || 1.25;
  if (tpl.gaits.run) length = THREE.MathUtils.lerp(length, tpl.gaits.run.stride, THREE.MathUtils.smoothstep(speed, 2.15, 2.95));
  if (tpl.gaits.sprint) length = THREE.MathUtils.lerp(length, tpl.gaits.sprint.stride, THREE.MathUtils.smoothstep(speed, 3.4, 4.3));
  const stride = length * scale;
  p.phase = ((p.phase ?? p.ph ?? 0) + distance / stride + 1) % 1;
}

// The soles of a template's shoes: the lowest rest-pose vertices skinned to each foot and toe bone, kept in
// that bone's own frame (so they follow the foot as it rolls heel to toe). Measured once per template.
const soleCache = new WeakMap();
function soleOf(tpl) {
  if (soleCache.has(tpl)) return soleCache.get(tpl);
  let result = null;
  const mesh = []; tpl.root.traverse((o) => { if (o.isSkinnedMesh) mesh.push(o); });
  mesh.sort((a, b) => (b.material.name === 'NPC_Shoes') - (a.material.name === 'NPC_Shoes')
    || b.geometry.attributes.position.count - a.geometry.attributes.position.count);
  // The largest mesh of a saree has no feet in it: the next one that has both is taken.
  for (const body of mesh) {
    if (result) break;
    const name = (b) => b.name.replace(/^mixamorig\d*:?/, '').replace(/_\d+$/, '');
    const bones = body.skeleton.bones, pos = body.geometry.attributes.position;
    const si = body.geometry.attributes.skinIndex, sw = body.geometry.attributes.skinWeight;
    const side = bones.map((b) => /^Left(Foot|ToeBase)$/.test(name(b)) ? 0 : /^Right(Foot|ToeBase)$/.test(name(b)) ? 1 : -1);
    const found = [[], []], v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      let best = -1, bw = 0;
      for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; best = si.getComponent(i, k); } }
      if (bw < 0.5 || side[best] < 0) continue;
      v.fromBufferAttribute(pos, i).applyMatrix4(body.bindMatrix);
      found[side[best]].push([best, v.clone()]);
    }
    if (found.every((f) => f.length > 8)) {
      result = found.map((points) => {
        const lo = Math.min(...points.map(([, p]) => p.y));
        const sole = points.filter(([, p]) => p.y < lo + 0.02).sort((a, b) => a[1].z - b[1].z);
        const keep = sole.filter((_, k) => k % Math.max(1, Math.ceil(sole.length / 14)) === 0 || k === sole.length - 1);
        const out = keep.map(([b, p]) => [name(bones[b]), p.clone().applyMatrix4(body.skeleton.boneInverses[b])]);
        // how far the shoe reaches past the joints, along the foot (heel, toe cap) and to either side
        const joint = (n) => { const b = points.find(([k]) => name(bones[k]).endsWith(n))?.[0]; return b === undefined ? null : new THREE.Vector3().setFromMatrixPosition(body.skeleton.boneInverses[b].clone().invert()); };
        const heel = joint('Foot'), toe = joint('ToeBase');
        if (heel && toe) {
          const dx = toe.x - heel.x, dz = toe.z - heel.z, len = Math.hypot(dx, dz) || 1, reach = [0, 0, 0, 0];
          for (const [, p] of points) if (p.y < lo + .05) {
            const x = p.x - heel.x, z = p.z - heel.z, along = (x * dx + z * dz) / len, side = (x * dz - z * dx) / len;
            reach[0] = Math.max(reach[0], -along); reach[1] = Math.max(reach[1], along - len); reach[2] = Math.min(reach[2], side); reach[3] = Math.max(reach[3], side);
          }
          out.reach = reach.map((v, k) => THREE.MathUtils.clamp(v, k === 2 ? -.07 : .03, k === 2 ? -.03 : k === 3 ? .07 : .12));
        }
        return out;
      });
      if (result.every((o) => o.reach)) for (const k of [0, 1]) result[0].reach[k] = result[1].reach[k] = Math.max(result[0].reach[k], result[1].reach[k]);   // a pair
    }
  }
  soleCache.set(tpl, result);
  return result;
}

// The clips carry their soles a few cm under the root. plantFeet lifts a posed avatar onto them; the baked tiers
// (people-far.js, people-cards.js) raise the whole clip by this much, or a person would sink as they walk away.
const STANDS = /^(idle2?|talkI?|phoneI?|fold|eat|agree|yes|no|headShake|pace|serve)$/;
export function soleLift(tpl, key, root, mixer) {
  const clip = tpl.clips[key], gait = tpl.gaits?.[key], ground = key === 'sitG', soles = clip && (gait || ground || STANDS.test(key)) && soleOf(tpl);
  if (!soles) return 0;
  const lifts = (tpl.soleLift ||= {});
  if (lifts[key] === undefined) {
    const bones = getBones(root), v = new THREE.Vector3(), n = gait ? 8 : 2; let low = Infinity;
    root.position.y = 0; mixer.stopAllAction();
    const action = mixer.clipAction(clip).reset().play();
    for (let i = 0; i < n; i++) {
      action.time = i / n * clip.duration; mixer.update(0); root.updateMatrixWorld(true);
      for (const [name, p] of soles.flat()) if (bones[name]) low = Math.min(low, v.copy(p).applyMatrix4(bones[name].matrixWorld).y);
    }
    // Sitting on the ground, a foot or the hem of a saree went 9 cm into the floor. What lies 3 cm down may stay there
    // (cloth is soft), and the seat rises no more than the rest asks for.
    if (ground) root.traverse((o) => {
      const at = o.isSkinnedMesh && o.geometry.attributes.position;
      if (at) for (let i = 0; i < at.count; i += 4) low = Math.min(low, o.applyBoneTransform(i, v.fromBufferAttribute(at, i)).applyMatrix4(o.matrixWorld).y);
    });
    lifts[key] = low === Infinity ? 0 : THREE.MathUtils.clamp(-low - (ground ? .03 : 0), 0, ground ? .11 : .09);
  }
  return lifts[key];
}

// The same for a full avatar whose feet are not planted (22 m and more away): measured once per clip on a spare rig.
const spare = new WeakMap();
function restingLift(tpl, key) {
  if (tpl.soleLift?.[key] !== undefined) return tpl.soleLift[key];
  if (!tpl.clips[key] || !tpl.gaits?.[key] && key !== 'sitG' && !STANDS.test(key)) return 0;
  let rig = spare.get(tpl);
  if (!rig) { const root = SkeletonUtils.clone(tpl.root); root.position.set(0, 0, 0); root.rotation.set(0, 0, 0); root.scale.setScalar(1); spare.set(tpl, rig = { root, mixer: new THREE.AnimationMixer(root) }); }
  return soleLift(tpl, key, rig.root, rig.mixer);
}

// SkeletonUtils.clone gives every skinned mesh of a person its own copy of the same skeleton: body and
// hair then each compute and upload the same bone matrices every frame. Meshes bound to the same bones with
// the same inverses share one skeleton (the renderer updates a skeleton once per frame).
function shareSkeleton(meshes) {
  const first = meshes.find((m) => m.skeleton)?.skeleton;
  if (!first) return;
  for (const m of meshes) {
    const sk = m.skeleton;
    if (!sk || sk === first || sk.bones.length !== first.bones.length) continue;
    if (sk.bones.some((b, i) => b !== first.bones[i]) || sk.boneInverses.some((q, i) => !q.equals(first.boneInverses[i]))) continue;
    m.skeleton = first; sk.dispose();
  }
}

const _pA = new THREE.Vector3(), _pB = new THREE.Vector3(), _pC = new THREE.Vector3(), _pD = new THREE.Vector3();
export function orientHand(hand, mid, index, pinky, wantDir, wantSpan, influence) {
  if (!hand || !mid || influence <= 0.01) return;
  hand.updateMatrixWorld(true);
  hand.getWorldPosition(_pA);
  mid.getWorldPosition(_pB).sub(_pA).normalize();
  if (_pB.lengthSq() < 0.1) return;
  q.setFromUnitVectors(_pB, wantDir);
  hand.getWorldQuaternion(pq);
  dev.copy(pq).premultiply(q);
  hand.parent.getWorldQuaternion(q2);
  hand.quaternion.slerp(q2.invert().multiply(dev), influence);
  if (index && pinky && wantSpan) {
    hand.updateMatrixWorld(true);
    index.getWorldPosition(_pC);
    pinky.getWorldPosition(_pD).sub(_pC);
    _pD.addScaledVector(wantDir, -_pD.dot(wantDir));
    _pB.copy(wantSpan).addScaledVector(wantDir, -wantSpan.dot(wantDir));
    if (_pD.lengthSq() > 1e-6 && _pB.lengthSq() > 1e-6) {
      _pD.normalize(); _pB.normalize();
      q.setFromUnitVectors(_pD, _pB);
      hand.getWorldQuaternion(pq);
      hand.parent.getWorldQuaternion(q2);
      hand.quaternion.slerp(q2.invert().multiply(q.multiply(pq)), influence);
    }
  }
  hand.updateMatrixWorld(true);
}

// One animated person (a clone of a template) with idle / walk / run actions.
// how far a landing foot may be moved off an edge, the nearest place first: along the shoe and across it, in metres
const REACH = [.06, .08, -.045, .045];
const SHIFTS = [0, .025, .05, .075, .1, .125, .15, .175, .2].flatMap((a) => [0, .03, .06, .09, .12].flatMap((b) => [[a, b], [a, -b], [-a, b], [-a, -b]]))
  .filter(([a, b], i, all) => (a || b) && all.findIndex((o) => o[0] === a && o[1] === b) === i).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

export class Avatar {
  // named here so that every body shares one layout, whatever kit it was dressed from
  tpl; root; meshes;
  wardrobe; wardrobeBase; outfit; turnRate; shoulderYaw; hy; gaze; eyeMaterial; face; mixer; act; w; cur;
  bones; clipPose; feet; sole; poolId; palette; gt; strike; hands; heldW; _sh; sprint; poise; yaw0; edgeCheck;
  edges; feetUp; hipDrop; hipFrom; hipSet; posed; movedAt; key; frozen; skeletons; slot; settleWait; adultNear;
  adultCompact; headForward; keyedPose; heldProp; callPhone; heldAct; scanNear; scanFar; scanContacts;

  constructor(tpl) {
    this.tpl = tpl;
    this.root = SkeletonUtils.clone(tpl.root);
    this.meshes = []; this.root.traverse((o) => { if (o.isMesh) this.meshes.push(o); });
    shareSkeleton(this.meshes);
    this.wardrobe = this.meshes.find((mesh) => mesh.material.name === 'NPC_Wardrobe');
    this.wardrobeBase = this.wardrobe?.material;
    if (tpl.pedestrian) this.outfit = this.meshes.map((mesh) => ({ mesh, base: mesh.material, cloth: clothOf(tpl, mesh.material.name) })).filter((part) => part.cloth || part.mesh === this.wardrobe);
    if (tpl.scan) {
      this.scanNear = this.root.getObjectByName(NEAR_SCAN);
      this.scanFar = this.root.getObjectByName(FAR_SCAN);
      this.scanContacts = new ScanContacts(this.root);
    }
    if (tpl.adults) {
      this.adultNear = this.meshes.filter(mesh => mesh.userData.crowdDetail === 1);
      this.adultCompact = this.meshes.filter(mesh => mesh.userData.crowdDetail === 2);
    }
    if (tpl.checkpoint || tpl.portrait) {
      this.shoulderYaw=this.turnRate=0;
      this.hy=0;
      if (tpl.pedestrian) createOfficerEyes(this);
      else animatePortrait(this);
    }
    this.face = this.meshes.find((mesh) => mesh.morphTargetDictionary?.Blink !== undefined);
    this.mixer = new THREE.AnimationMixer(this.root);
    this.act = {};
    this.act.idle = this.mixer.clipAction(tpl.clips.idle).play();
    this.w = { idle: 1 }; this.cur = 'idle';
    this.act.idle.setEffectiveWeight(1);
    this.bones = getBones(this.root);
    if (tpl.adults && this.bones.Head) {
      const invRest = this.bones.Head.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.headForward = new THREE.Vector3(0, 0, 1).applyQuaternion(invRest);
    }
    // three.js only rewrites a bone when its clip value changes, so the IK edits of one frame survive into the
    // next on any track that holds still (the cast's idle legs are constant). The pose the mixer last keyed is
    // restored before every update. The scan and adult rigs also use it to relax their fitted sole offsets.
    this.clipPose = Object.values(this.bones).map(bone => [bone, bone.quaternion.clone()]);
    if (tpl.scan || tpl.adults) this.keyedPose = this.clipPose;
    this.feet = ['Left', 'Right'].map((side) => ({
      thigh: this.bones[side + 'UpLeg'], shin: this.bones[side + 'Leg'], ankle: this.bones[side + 'Foot'],
      toe: this.bones[side + 'ToeBase'],
      lock: new THREE.Vector3(), planted: false, weight: 0,
    }));
    const soles = soleOf(tpl);
    this.sole = soles && soles.map((points) => points.map(([name, p]) => [this.bones[name], p]).filter(([b]) => b));
    if (this.sole && this.sole.some((points) => !points.length)) this.sole = null;
    if (this.sole) soles.forEach((points, i) => { this.feet[i].reach = points.reach; });
    this.pt = 0; this.pside = 1; this.phase = 0; this.fw = 0; this.lunge = 0; this.tempo = 1; this.seed = Math.random() * 6.28;
  }
  dispose() {
    this.root.removeFromParent();
    this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.root);
    this.scanContacts?.dispose();
    this.eyeMaterial?.dispose();
    for (const skeleton of new Set(this.meshes.map(m => m.skeleton).filter(Boolean))) skeleton.dispose();
  }

  alignAdultGaze(strength) {
    // Correct systematic chin tuck from the source rigs while keeping the
    // keyed glance, torso movement and the crowd's awareness yaw.
    const head = this.bones.Head;
    head.getWorldQuaternion(pq);
    pole.copy(this.headForward).applyQuaternion(pq);
    const pitch = Math.atan2(pole.y, Math.hypot(pole.x, pole.z));
    const comfort = -0.035 + 0.027 * Math.sin(this.gt * 1.28 + this.seed);
    const correction = THREE.MathUtils.clamp((pitch - comfort) * .84, -.29, .20) * strength;
    pole.crossVectors(Y, pole).normalize();
    q.setFromAxisAngle(pole, correction).multiply(pq);
    head.parent.getWorldQuaternion(pq);
    head.quaternion.copy(pq.invert().multiply(q));
  }

  reachControl(side, point, weight, clearLap = false) {
    const b = this.bones, hand = b[side+'Hand'];
    if (!hand || weight <= 0) return;
    hand.getWorldPosition(current);
    wristGoal.copy(point);
    // Move the wrist through space before solving the elbow. Blending two
    // independently solved rotations can flip the forearm midway to the rim.
    if (weight < 1) wristGoal.lerp(current, 1 - weight);
    const arm = b[side+'Arm'], fore = b[side+'ForeArm'];
    pole.set(side === 'Left' ? .45 : -.45, -.92, -.18).applyAxisAngle(Y, this.root.rotation.y);
    if (weight < 1 && arm && fore) {
      // Start in the animated elbow plane, then fold down towards the seat.
      arm.getWorldPosition(upper);
      lower.subVectors(current, upper).normalize();
      fore.getWorldPosition(target).sub(upper);
      target.addScaledVector(lower, -target.dot(lower));
      if (target.lengthSq() > .0001) pole.lerp(target.normalize(), 1 - weight);
      if (clearLap) {
        // Short cabins put the rim near the lap. Lead the wrist forward
        // so it never folds directly underneath the elbow pole.
        const arc = Math.sin(weight * Math.PI);
        target.set(0, 0, .12).applyAxisAngle(Y, this.root.rotation.y);
        wristGoal.addScaledVector(target, arc);
        target.set(side === 'Left' ? 1 : -1, 0, -.45).applyAxisAngle(Y, this.root.rotation.y);
        pole.addScaledVector(target, arc);
      }
    }
    reach(arm, fore, hand, wristGoal, pole, THREE.MathUtils.smoothstep(weight,0,.28));
  }

  gripControl(side, point, direction, span, weight) {
    const b = this.bones, hand = b[side+'Hand'], mid = b[side+'HandMiddle1'];
    if (!hand || weight <= 0) return;
    hand.getWorldPosition(current);
    const length = mid ? mid.getWorldPosition(palm).distanceTo(current)*.8 : .055;
    wristGoal.copy(point).addScaledVector(direction,-length);
    this.reachControl(side, wristGoal, weight);
    orientHand(hand,mid,b[side+'HandIndex1'],b[side+'HandPinky1'],direction,span,weight);
    poseHand(b, side, 'wheel', weight);
  }

  handTo(side, point, influence = 1, grip = 'handle') {
    if (grip) poseHand(this.bones, side, grip, THREE.MathUtils.smoothstep(influence, .35, .95));
    pole.set(side === 'Left' ? .45 : -.45, -.92, -.18).applyAxisAngle(Y, this.root.rotation.y);
    reach(this.bones[`${side}Arm`], this.bones[`${side}ForeArm`], this.bones[`${side}Hand`], point, pole, influence);
  }

  bikeContacts(v, influence = 1) {
    const {bar, ankle} = v.bikeFit;
    for (let i = 0; i < 2; i++) {
      const sign = i ? -1 : 1;
      target.set(sign * bar[0], bar[1], bar[2]);
      if (v.bars) target.sub(v.bars.position);
      this.gripBar(i ? 'Right' : 'Left', target, v.bars || v.body, influence);
      target.set(sign * ankle[0], ankle[1], ankle[2]);
      if (!i && v.bootDown) {
        target.x += .074 * v.bootDown;
        target.z += (.02 - target.z) * v.bootDown;
        target.y += (.077 - target.y) * v.bootDown;
      }
      const f = this.feet[i];
      pole.set(sign * .2, .18, 1).transformDirection(v.body.matrixWorld);
      reach(f.thigh, f.shin, f.ankle, v.body.localToWorld(target), pole, influence);
      if (influence === 1) this.restFoot(i, v.body);
    }
  }

  riderTurn(steering, bank, tuck = 0) {
    const b = this.bones;
    b.Spine1.rotateY(steering * .75);
    b.Spine.rotateX(Math.abs(steering) * .54);
    b.Head.rotateX(-.15 - tuck * .68 - Math.abs(steering) * .23);
    b.Head.rotateZ(-bank * .48);
    b.Head.rotateY(-steering * .45);
    b.Spine.updateMatrixWorld(true);
  }

  gripBar(side, bar, frame, influence) {
    // The wrist sits behind the rubber. Align the knuckles over its top,
    // then wrap the fingers around the front edge.
    const hand = this.bones[side + 'Hand'], middle = this.bones[side + 'HandMiddle1'];
    if (!hand || !middle) return this.handTo(side, frame.localToWorld(bar), influence);
    hand.getWorldPosition(current);
    const length = middle.getWorldPosition(palm).distanceTo(current);
    wristGoal.copy(bar); wristGoal.y += .044; wristGoal.z += .014 - length;
    frame.localToWorld(wristGoal);
    pole.set(side === 'Left' ? .45 : -.45, -.92, -.18).transformDirection(frame.matrixWorld);
    reach(this.bones[side+'Arm'], this.bones[side+'ForeArm'], hand, wristGoal, pole, influence);
    fingers.set(0, -.13, 1).transformDirection(frame.matrixWorld);
    palm.set(side === 'Left' ? 1 : -1, 0, 0).transformDirection(frame.matrixWorld);
    orientHand(hand, middle, this.bones[side+'HandIndex1'], this.bones[side+'HandPinky1'], fingers, palm, influence);
    poseHand(this.bones, side, 'bar', influence);
  }

  contactHand(side, handle, outside, influence = 1) {
    const arm=this.bones[side+'Arm'], fore=this.bones[side+'ForeArm'], hand=this.bones[side+'Hand'];
    if (!arm || !fore || !hand || influence<=0) return Infinity;
    const digit=this.bones[side+'HandMiddle1'] || this.bones[side+'HandIndex1'];
    hand.getWorldPosition(current);
    const palmLength=digit ? THREE.MathUtils.clamp(digit.getWorldPosition(palm).distanceTo(current)*.68,.035,.075) : .056;
    // Follow the line of the reach instead of forcing the fingers straight
    // down as the hinged handle arcs away from the shoulder.
    arm.getWorldPosition(upper);
    fingers.subVectors(handle,upper).normalize().addScaledVector(Y,-.32).normalize();
    wristGoal.copy(handle).addScaledVector(outside,.032).addScaledVector(fingers,-palmLength);
    pole.copy(outside).multiplyScalar(.38).addScaledVector(Y,-.91);
    // Keep the elbow trailing the wrist at close inside handles.
    target.set(0,0,-.34).applyAxisAngle(Y,this.root.rotation.y);
    pole.addScaledVector(target, 1 - THREE.MathUtils.smoothstep(upper.distanceTo(handle), .25, .56));
    reach(arm,fore,hand,wristGoal,pole,influence);
    hand.getWorldPosition(current);
    if (digit) {
      // Keep the palm within a comfortable bend of the forearm. The
      // fingers curl around the handle without an inverted wrist.
      fore.getWorldPosition(lower);
      target.subVectors(current,lower).normalize();
      const bend=target.angleTo(fingers);
      if (bend>.82) {
        q.setFromUnitVectors(target,fingers);
        fingers.copy(target).applyQuaternion(pq.identity().slerp(q,.82/bend));
      }
      digit.getWorldPosition(palm).sub(current).normalize();
      hand.getWorldQuaternion(pq);
      q.setFromUnitVectors(palm,fingers).multiply(pq);
      hand.parent.getWorldQuaternion(pq);
      hand.quaternion.slerp(pq.invert().multiply(q),influence);
      hand.updateMatrixWorld(true);
      digit.getWorldPosition(palm).sub(current).normalize().multiplyScalar(palmLength).add(current);
    } else palm.copy(current).addScaledVector(fingers,palmLength);
    poseHand(this.bones, side, 'handle', THREE.MathUtils.smoothstep(influence, .45, 1));
    this.doorContact = { side, target:(this.doorContact?.target || new THREE.Vector3()).copy(wristGoal),
      actual:(this.doorContact?.actual || new THREE.Vector3()).copy(current),
      palm:(this.doorContact?.palm || new THREE.Vector3()).copy(palm), error:current.distanceTo(wristGoal), weight:influence };
    arm.getWorldPosition(upper); fore.getWorldPosition(lower);
    this.doorContact.reach = upper.distanceTo(lower)+lower.distanceTo(current);
    return this.doorContact.error;
  }

  restFoot(index, frame) {
    const {ankle,toe} = this.feet[index];
    if (!ankle || !toe) return;
    ankle.getWorldPosition(current);
    target.set(0,-.29,1).transformDirection(frame.matrixWorld).add(current);
    aimJoint(ankle,toe,target);
  }

  footTo(index, point, influence = 1) {
    const f = this.feet[index];
    pole.set(0, .18, 1).applyAxisAngle(Y, this.root.rotation.y);
    reach(f.thigh, f.shin, f.ankle, point, pole, influence);
  }

  // Seated rigs can bypass move() entirely. Use their existing simulation
  // clock so a render-only pass never advances a blink twice.
  seatedGaze(clock, look) {
    if (!this.gaze?.isVector3) return;
    // Hold each fixation, then shift over about 65 ms. Derive the targets
    // from simulation time so repeated draws cannot advance the eyes.
    const t = clock + this.seed;
    const period = .55 + .13*this.seed;
    const n = Math.floor(t/period);
    const shift = THREE.MathUtils.smoothstep(t-n*period,0,.065);
    const x = THREE.MathUtils.lerp(Math.sin(n*2.37+this.seed), Math.sin((n+1)*2.37+this.seed), shift);
    const y = THREE.MathUtils.lerp(Math.cos(n*1.83+this.seed), Math.cos((n+1)*1.83+this.seed), shift);
    const blink = officerBlink(t*(.92+.025*this.seed));
    this.gaze.set(THREE.MathUtils.clamp(look*.18,-.085,.085)+.012*x, .006*y, blink);
  }
  seatPose(style, weight, hip, pitch = 0, roll = 0, look = 0, placement = weight) {
    const pose = seatedRig(this.tpl, style);
    for (const [key, rotation] of pose) this.bones[key]?.quaternion.slerp(rotation, weight);
    this.bones.Spine?.rotateX(pitch);
    this.bones.Spine1?.rotateZ(roll);
    this.bones.Head?.rotateY(look);
    if (hip && this.bones.Hips) {
      this.bones.Hips.getWorldPosition(current);
      target.copy(hip);
      if (this.root.parent && !this.root.parent.isScene) {
        this.root.parent.worldToLocal(current);
        this.root.parent.worldToLocal(target);
      }
      this.root.position.addScaledVector(target.sub(current), placement);
    }
    this.root.updateMatrixWorld(true);
  }
  punch(side = 1) {
    if (this.pt > 0 || this.cur === 'knock' || this.cur === 'getup' || !this.tpl.combat.jab || !this.tpl.combat.cross) return false;
    this.pt = 1e-4; this.pside = side;
    // mix the strikes like a real street fight: jabs from the lead hand, crosses and wild hooks from the rear
    const c = this.tpl.combat;
    this.strike = side > 0 ? (c.hook && Math.random() < 0.4 ? c.hook : c.cross) : c.jab;
    // power shots carry the body (and the lead foot) further in than a jab
    this.reachFwd = this.strike === c.jab ? 0.09 : this.strike === c.hook ? 0.14 : 0.18;
    return true;
  }

  // A composed walk: takes out a share k of the clip's side-to-side pelvis shift and of the pelvis, chest and
  // head yaw and roll about their own running average, so the shoulders and head stay level and the body
  // travels on a straight line (the legs keep their stride; foot IK runs after this and re-plants them).
  steady(k, dt) {
    const s = this.st ||= { n: {}, lat: 0 };
    this.root.updateMatrixWorld(true);
    this.root.getWorldQuaternion(rootQ);
    const yaw = this.root.rotation.y, lx = Math.cos(yaw), lz = -Math.sin(yaw);
    const a = 1 - Math.exp(-dt * 1.6);
    const hips = this.bones.Hips;
    if (hips) {
      hips.getWorldPosition(current);
      const lat = (current.x - this.root.position.x) * lx + (current.z - this.root.position.z) * lz;
      s.lat += (lat - s.lat) * a;
      current.x -= (lat - s.lat) * k * 0.4 * lx; current.z -= (lat - s.lat) * k * 0.4 * lz;
      hips.position.copy(hips.parent.worldToLocal(current));
      hips.updateMatrixWorld(true);
    }
    // the pelvis keeps its natural roll and twist (the legs hang from it); the spine's root takes out the
    // chest's swing, then the neck the head's
    for (const [name, at, w] of [['Spine2', 'Spine', k * 0.65], ['Head', 'Neck', k * 0.55]]) {
      const m = this.bones[name], b = this.bones[at] || m; if (!m) continue;
      m.getWorldQuaternion(q); rel.copy(rootQ).invert().multiply(q);
      const n = s.n[name] ||= rel.clone();
      n.slerp(rel, a);
      dev.copy(rel).multiply(dq.copy(n).invert());
      if (dev.w < 0) { dev.x = -dev.x; dev.y = -dev.y; dev.z = -dev.z; dev.w = -dev.w; }
      const twist = 2 * Math.atan2(dev.y, dev.w), roll = 2 * Math.atan2(dev.z, dev.w);
      dq.setFromAxisAngle(Y, -twist * w).multiply(q2.setFromAxisAngle(Zaxis, -roll * w));
      b.getWorldQuaternion(q); rel.copy(rootQ).invert().multiply(q);
      q.copy(rootQ).multiply(dq.multiply(rel));
      b.parent.getWorldQuaternion(pq);
      b.quaternion.copy(pq.invert().multiply(q));
      b.updateMatrixWorld(true);
    }
  }

  hand() { return this.bones[this.strike?.hand || 'RightHand']; }

  blendUpper(clip, time, weight, torso = 1) {
    if (!clip || weight <= 0) return;
    for (const [id, sampler] of clip.tracks) {
      const bone = this.bones[id];
      if (bone) bone.quaternion.slerp(q.fromArray(sampler.evaluate(time)), weight * (/^Spine/.test(id) ? torso : 1));
    }
  }

  // A gesture may be called off or replaced at any moment. The hands come down from where they are first.
  easeGesture(asked, dt) {
    const g = this.hands ||= { kind: null, t: 0, w: 0 };
    let goal = 0;
    g.t += dt;
    if (asked?.kind && (g.w < .02 || g.kind === asked.kind)) {
      if (g.w < .02 || g.kind !== asked.kind) { g.kind = asked.kind; g.t = asked.elapsed; }
      goal = THREE.MathUtils.smoothstep(Math.min(asked.elapsed, asked.duration - asked.elapsed), 0, .38);
    }
    g.w = Math.max(g.w - dt * 5, Math.min(g.w + dt * 6, goal));
    if (g.w > 0) this.applyEmote(g.kind, g.t, g.w); else g.kind = null;
  }

  applyEmote(kind, t, w) {
    if (!kind || w <= 0.01) return;
    const yaw = this.root.rotation.y, s = this.root.scale.x;
    if (!this.bones.RightHand || !this.bones.LeftHand) return;
    const fwd = _emC.set(Math.sin(yaw), 0, Math.cos(yaw));
    const lat = _emD.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const b = this.bones;
    const chest = b.Spine2 || b.Spine1, hips = b.Hips;
    const poleL = target.set(0.45 * lat.x - 0.16 * fwd.x, -0.78, 0.45 * lat.z - 0.16 * fwd.z);
    const poleR = current.set(-0.45 * lat.x - 0.16 * fwd.x, -0.78, -0.45 * lat.z - 0.16 * fwd.z);
    if (kind === 'greet' || kind === 'cheer') {
      for (const side of ['Right', 'Left']) {
        for (const digit of ['Index', 'Middle', 'Ring', 'Pinky']) {
          for (let i = 1; i <= 3; i++)
            b[side + 'Hand' + digit + i]?.quaternion.slerp(relaxedFinger, w);
        }
      }
    }
    if (kind === 'greet' && chest) {
      // Namaste: palms upright and flat together in front of sternum with a gentle bow
      if (b.Spine1) rotWorld(b.Spine1, lat, 0.09 * w, !!b.Head);
      if (b.Head) rotWorld(b.Head, lat, 0.09 * w, true);
      chest.getWorldPosition(_emA);
      const upDir = upper.set(0.32 * fwd.x, 0.94, 0.32 * fwd.z).normalize();
      const fwSpan = lower.set(fwd.x, -0.34, fwd.z).normalize();
      for (const [side, sg, p] of [['Left', 1, poleL], ['Right', -1, poleR]]) {
        _emB.copy(_emA).addScaledVector(fwd, 0.24 * s).addScaledVector(lat, sg * 0.022 * s);
        _emB.y += 0.055 * s;
        reach(b[side + 'Arm'], b[side + 'ForeArm'], b[side + 'Hand'], _emB, p, w);
        orientHand(b[side + 'Hand'], b[side + 'HandMiddle1'], b[side + 'HandIndex1'], b[side + 'HandPinky1'], upDir, fwSpan, w);
      }
    } else if (kind === 'wave' && b.RightArm && chest) {
      // Friendly open-palm wave at shoulder-head height
      b.RightArm.getWorldPosition(_emA);
      poseHand(b, 'Right', 'open', w);
      const sw = Math.sin(t * 7.2) * .065;
      _emB.copy(_emA).addScaledVector(lat, (-0.22 + sw) * s).addScaledVector(fwd, 0.20 * s);
      _emB.y += 0.31 * s;
      reach(b.RightArm, b.RightForeArm, b.RightHand, _emB, poleR, w);
      // The wrist follows the forearm with a short delay.
      const sway = .23 * Math.sin(t * 7.2 - .48);
      const upDir = upper.copy(fwd).multiplyScalar(.10).addScaledVector(lat, sway).setY(1).normalize();
      const outSpan = lower.set(-lat.x, 0, -lat.z).normalize();
      orientHand(b.RightHand, b.RightHandMiddle1, b.RightHandIndex1, b.RightHandPinky1, upDir, outSpan, w);
      if (b.Head) {
        rotWorld(b.Head, fwd, -0.055 * w, false);
        rotWorld(b.Head, Y, Math.sin(t * 1.8) * 0.08 * w, false);
      }
    } else if (kind === 'cheer' && chest) {
      // Rhythmic double-clap applause at chest height
      const sep = (0.022 + (0.5 + 0.5 * Math.cos(t * 9.6)) * 0.095) * s;
      const bounce = Math.sin(t * 9.6) * 0.018;
      if (b.Spine1) rotWorld(b.Spine1, lat, bounce * w, !!b.Head);
      if (b.Head) rotWorld(b.Head, lat, bounce * 1.4 * w, true);
      chest.getWorldPosition(_emA);
      for (const [side, sg, p] of [['Left', 1, poleL], ['Right', -1, poleR]]) {
        _emB.copy(_emA).addScaledVector(fwd, 0.24 * s).addScaledVector(lat, sg * sep);
        _emB.y += 0.04 * s;
        reach(b[side + 'Arm'], b[side + 'ForeArm'], b[side + 'Hand'], _emB, p, w);
        orientHand(b[side+'Hand'], b[side+'HandMiddle1'], b[side+'HandIndex1'], b[side+'HandPinky1'],
          upper.copy(fwd).setY(.85).normalize(), lower.copy(fwd).setY(-1.18).normalize(), w);
      }
    } else if (kind === 'stretch' && chest) {
      // Overhead / shoulder stretch cycle
      const u = 0.5 - 0.5 * Math.cos(Math.min(1, (t % 2.8) / 2.2) * Math.PI * 2);
      const k = w * u;
      if (k > 0.02) {
        if (b.Spine1) rotWorld(b.Spine1, lat, -0.085 * k, !!b.Head);
        if (b.Head) rotWorld(b.Head, lat, -0.07 * k, true);
        for (const [side, sg] of [['Left', 1], ['Right', -1]]) {
          const arm = b[side + 'Arm']; if (!arm) continue;
          arm.getWorldPosition(_emA);
          _emB.copy(_emA).addScaledVector(lat, sg * 0.22 * s).addScaledVector(fwd, 0.11 * s);
          _emB.y += 0.38 * s;
          reach(arm, b[side + 'ForeArm'], b[side + 'Hand'], _emB, sg > 0 ? poleL : poleR, k * 0.92);
          // Keep the wrists aligned with the raised forearms instead of
          // inheriting the bend of the arms-down idle animation.
          const lift = upper.copy(lat).multiplyScalar(sg * .32).addScaledVector(fwd, .12).setY(1).normalize();
          orientHand(b[side+'Hand'], b[side+'HandMiddle1'], b[side+'HandIndex1'], b[side+'HandPinky1'],
            lift, lower.copy(lat).multiplyScalar(sg), k);
          for (const digit of ['Index', 'Middle', 'Ring', 'Pinky']) {
            for (let i = 1; i <= 3; i++) b[side+'Hand'+digit+i]?.quaternion.slerp(relaxedFinger, k * .8);
          }
        }
      }
    } else if (kind === 'akimbo' && hips) {
      // Casual relaxed hand-on-hip stance
      hips.getWorldPosition(_emA);
      const side = (Math.floor(this.seed * 10) % 2) ? 'Right' : 'Left';
      const sg = side === 'Left' ? 1 : -1;
      _emB.copy(_emA).addScaledVector(lat, sg * 0.21 * s).addScaledVector(fwd, 0.02 * s);
      _emB.y += 0.09 * s;
      const p = target.set(sg * 0.65 * lat.x - 0.35 * fwd.x, -0.35, sg * 0.65 * lat.z - 0.35 * fwd.z);
      reach(b[side + 'Arm'], b[side + 'ForeArm'], b[side + 'Hand'], _emB, p, w * 0.95);

      if (b.Spine) rotWorld(b.Spine, fwd, sg * 0.025 * w, false);
    } else this.streetGesture(kind, t, w, fwd, lat);
  }

  // One arm by its hand: place from the shoulder (out from the body, up, ahead), where the fingers point and
  // which way the palm looks, all in the person's own frame.
  armTo(side, w, fwd, lat, out, up, ahead, fingers, palm, grip = 'open', from = side + 'Arm') {
    const b = this.bones, sg = side === 'Left' ? 1 : -1, s = this.root.scale.x, hand = b[side + 'Hand'];
    if (!b[side + 'Arm'] || !b[from] || !hand) return;
    b[from].getWorldPosition(_emB).addScaledVector(lat, sg * out * s).addScaledVector(fwd, ahead * s);
    _emB.y += up * s;
    pole.copy(lat).multiplyScalar(sg * .62).addScaledVector(fwd, -.16).setY(-.7);
    reach(b[side + 'Arm'], b[side + 'ForeArm'], hand, _emB, pole, w);
    poseHand(b, side, grip === 'point' ? 'fist' : grip, w);
    if (grip === 'point') for (let i = 1; i <= 3; i++) b[side + 'HandIndex' + i]?.quaternion.slerp(relaxedFinger, w);
    if (!b[side + 'HandMiddle1'] || !b[side + 'HandIndex1'] || !b[side + 'HandPinky1']) return;
    const along = upper.copy(lat).multiplyScalar(sg * fingers[0]).addScaledVector(fwd, fingers[2]);
    along.y = fingers[1]; along.normalize();
    const face = lower.copy(lat).multiplyScalar(sg * palm[0]).addScaledVector(fwd, palm[2]);
    face.y = palm[1];
    if (side === 'Right') face.cross(along); else face.crossVectors(along, face);
    orientHand(hand, b[side + 'HandMiddle1'], b[side + 'HandIndex1'], b[side + 'HandPinky1'], along, face.normalize(), w);
  }

  // What people do with their hands when something happens in the street.
  streetGesture(kind, t, w, fwd, lat) {
    const beat = Math.sin(t * 9.4 + this.seed * 6), slow = Math.sin(t * 3.1 + this.seed * 6);
    switch (kind) {
      case 'raise':   // crossing: a flat hand up at the drivers
        return this.armTo('Right', w, fwd, lat, .17, .33 + .015 * slow, .22, HAND.up, HAND.out);
      case 'pull':   // a trolley case behind
        return this.armTo('Left', w, fwd, lat, .07, -.50 + .008 * slow, -.17, HAND.down, HAND.back, 'fist');
      case 'halt':
        return this.armTo('Right', w, fwd, lat, .02, .10, .47, HAND.up, HAND.ahead);
      case 'waveon':
        return this.armTo('Left', w, fwd, lat, .30 - .13 * beat, .06 + .05 * beat, .30, HAND.acrossUp, HAND.back);
      case 'beckon':
        return this.armTo('Right', w, fwd, lat, .06, .10 + .02 * beat, .42, beat > 0 ? HAND.ahead : HAND.aheadDown, HAND.down);
      case 'point':
        return this.armTo('Right', w, fwd, lat, .02, .03 + .015 * slow, .50, HAND.ahead, HAND.down, 'point');
      case 'scold':
        if (this.bones.Spine1) rotWorld(this.bones.Spine1, lat, .06 * w, true);
        return this.armTo('Right', w, fwd, lat, .05, .06 + .05 * beat, .36 + .04 * beat, HAND.upAhead, HAND.inward, 'point');
      case 'what':
        this.armTo('Left', w, fwd, lat, .17, -.17 + .03 * slow, .27, HAND.aheadOut, HAND.up);
        return this.armTo('Right', w, fwd, lat, .17, -.17 + .03 * slow, .27, HAND.aheadOut, HAND.up);
      case 'easy':
        this.armTo('Left', w, fwd, lat, .05, -.03 + .012 * beat, .34, HAND.up, HAND.ahead);
        return this.armTo('Right', w, fwd, lat, .05, -.03 - .012 * beat, .34, HAND.up, HAND.ahead);
      case 'arms':
        this.armTo('Left', w, fwd, lat, .16, .34 + .05 * beat, .14, HAND.up, HAND.ahead);
        return this.armTo('Right', w, fwd, lat, .16, .34 - .05 * beat, .14, HAND.up, HAND.ahead);
      case 'head':
      case 'cover': {
        const down = kind === 'cover', ahead = down ? .05 : .04, high = down ? .10 : .17;
        if (down && this.bones.Head) rotWorld(this.bones.Head, lat, .5 * w, true);
        this.armTo('Left', w, fwd, lat, .085, high, ahead, HAND.backIn, HAND.capIn, 'open', 'Head');
        return this.armTo('Right', w, fwd, lat, .085, high, ahead, HAND.backIn, HAND.capIn, 'open', 'Head');
      }
    }
  }

  // Whole-body offsets in the avatar's own frame, applied before the legs are solved so the feet stay put:
  // the lunge into a strike, the guard's bounce and weave, the knock-back of a hit.
  bodyMotion(stance, flinch) {
    const s = this.root.scale.x, t = this.pt, fw = this.fw;
    let fwd = 0, up = 0, twist = 0;
    this.lunge = t > 0 && this.strike ? Math.sin(Math.PI * Math.min(1, t / PUNCH_LENGTH)) * this.reachFwd : 0;
    fwd += this.lunge;
    if (fw > 0.01) {
      const g = this.gt * this.tempo;
      // weight rocks between the feet, shoulders weave; knees sink into the stance
      fwd += (Math.sin(g * 2.3) * 0.022 + Math.sin(g * 0.9 + this.seed) * 0.018) * fw;
      up += (-0.05 + Math.abs(Math.sin(g * 4.4)) * 0.018) * stance;
      twist += (Math.sin(g * 1.7 + this.seed) * 0.05 - 0.12) * fw;   // bladed: lead shoulder toward the opponent
    } else if (flinch <= 0.02 && !this.pt && this.cur === 'idle') {
      const g = this.gt + this.seed;
      twist += Math.sin(g * 0.55) * 0.025;
    }
    if (flinch > 0.02) {
      const k = Math.sin(Math.PI * flinch);
      fwd -= k * (this.heavy ? 0.24 : 0.13);
      twist += k * (this.flinchTwist || 0);
    }
    if (fwd || up || twist) this.shiftRoot(fwd * s, up * s, twist);
  }

  upperBody(flinch) {
    const t = this.pt, strike = this.strike, fw = this.fw;
    if (fw > 0.01 && this.tpl.combat.jab) {
      // a live guard: hands breathe in and out of the jab's chamber; the torso stays mostly upright
      const g = this.gt * this.tempo, jab = this.tpl.combat.jab;
      this.blendUpper(jab, jab.contact * (0.3 + 0.08 * (0.5 + 0.5 * Math.sin(g * 4.6))), 0.9 * fw, 0.3);
    }
    if (t > 0 && strike) {
      const time = t <= PUNCH_CONTACT ? strike.contact * t / PUNCH_CONTACT
        : THREE.MathUtils.lerp(strike.contact, strike.duration, (t - PUNCH_CONTACT) / (PUNCH_LENGTH - PUNCH_CONTACT));
      // laid over the guard, so the hand leaves from and returns to the chamber instead of popping
      this.blendUpper(strike, time, EASE(t / 0.09) * (1 - EASE((t - 0.3) / (PUNCH_LENGTH - 0.3))), 0.55);
    }
    if (flinch > 0.02) {
      const hit = this.flinchClip || this.tpl.combat.recoil;
      if (hit) this.blendUpper(hit, (1 - flinch) * hit.duration, Math.sin(Math.PI * Math.min(1, flinch * 1.15)), this.heavy ? 1 : 0.7);
    } else { this.flinchClip = null; this.heavy = false; }
    this.root.updateMatrixWorld(true);
  }

  // Offset the whole body in its own frame (forward, up) and twist it, on top of the position the crowd gave it.
  shiftRoot(fwd, up = 0, twist = 0) {
    const r = this.root, yaw = r.rotation.y;
    r.position.x += Math.sin(yaw) * fwd; r.position.z += Math.cos(yaw) * fwd; r.position.y += up;
    if (twist) r.rotation.y += twist;
  }

  // Full-body one-shot mocap (knock-back, fall, get-up, dive): the crowd owns the clock.
  downPose(clip, t, dt) {
    const c = this.tpl.clips[clip];
    const a = this.act[clip] ||= this.mixer.clipAction(c).setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = true;
    if (this.cur !== clip) { a.reset().play(); this.cur = clip; }
    const k = 1 - Math.exp(-dt * 14);
    for (const [name, action] of Object.entries(this.act)) {
      const w = THREE.MathUtils.lerp(this.w[name] || 0, name === clip ? 1 : 0, k);
      this.w[name] = w < 0.003 ? 0 : w;
      action.enabled = this.w[name] > 0; action.setEffectiveWeight(this.w[name]);
      if (action.enabled) action.paused = true;
    }
    // the UAL one-shots snap back to their first pose on the very last key
    a.time = Math.min(t, c.duration - 0.034);   // the last frame leads back to the first
    if (this.hipSet) { this.bones.Hips.position.copy(this.hipFrom); this.hipSet = false; }
    this.mixer.update(0);
    if (this.clipPose) for (const [bone, pose] of this.clipPose) pose.copy(bone.quaternion);
    this.pt = 0; this.fw = 0;
    for (const f of this.feet) { f.weight = 0; f.planted = false; f.ok = false; }
  }

  streetAction(kind, time, held = 1) {
    const hand = this.bones.RightHand;
    if (!hand) return;
    if (this.tpl.pedestrian && (kind === 'phone' || kind === 'phoneI' || kind === 'pace')) {
      if (this.heldProp) this.heldProp.visible = false;
      this.holdPhone();
      return;
    }
    if (this.callPhone) this.callPhone.visible = false;
    const film = kind === 'film', selfie = kind === 'selfie' || film, serving = kind === 'serve', eating = kind === 'eat';
    if (this.heldProp) this.heldProp.visible = selfie || serving || eating;
    if (!selfie && !serving && !eating) return;
    if (!this.heldProp) {
      this.heldProp = new THREE.Mesh(phoneGeo,phoneMat);
      hand.add(this.heldProp);
    }
    poseHand(this.bones, 'Right', selfie ? 'phone' : 'cup', film || eating ? held : 1);
    this.heldProp.position.set(0, .061, selfie ? .027 : .048);
    this.heldProp.geometry = selfie ? phoneGeo : cupGeo;
    this.heldProp.material = selfie ? phoneMat : cupMat;
    const arm = this.bones.RightArm, hinge = this.bones.RightForeArm;
    if (!arm || !hinge) return;
    arm.getWorldPosition(current);
    target.set(selfie ? -.21 : -.025,
      selfie ? .23 + .05*Math.sin(time*1.8) : -.29 + .08*Math.sin(time*3.4),
      selfie ? .46 + .04*Math.sin(time*2.3) : .38 + .075*Math.sin(time*2.8));
    target.multiplyScalar(this.root.scale.x).applyAxisAngle(Y,this.root.rotation.y).add(current);
    pole.set(-.42,-.91,-.11).applyAxisAngle(Y,this.root.rotation.y);
    if (eating) {
      // a cup of tea at the chest, and a sip now and then
      const yaw = this.root.rotation.y, beat = (time + this.seed * 3) % 5.2, up = THREE.MathUtils.smoothstep(beat, 3, 3.7) * (1 - THREE.MathUtils.smoothstep(beat, 4.4, 5.1));
      const mix = (a, c) => a + (c - a) * up;
      this.armTo('Right', held, _emC.set(Math.sin(yaw), 0, Math.cos(yaw)), _emD.set(Math.cos(yaw), 0, -Math.sin(yaw)),
        mix(-.03, -.1), mix(-.27, .07), mix(.27, .2), [-.75, mix(.1, .45), .6], [-.5, 0, -.8], 'cup');
      return;
    }
    if (film) {
      // held up in front of the face, a little to the side, moving as they follow what happens
      const yaw = this.root.rotation.y;
      this.armTo('Right', held, _emC.set(Math.sin(yaw), 0, Math.cos(yaw)), _emD.set(Math.cos(yaw), 0, -Math.sin(yaw)),
        -.09 + .02 * Math.sin(time * .9 + this.seed * 5), .19 + .012 * Math.sin(time * 1.7), .37, HAND.up, HAND.back, 'phone');
      return;
    }
    reach(arm,hinge,hand,target,pole);
  }

  holdPhone() {
    const b = this.bones;
    const side = b.LeftHand.getWorldPosition(current).y > b.RightHand.getWorldPosition(target).y ? 'Left' : 'Right';
    const hand = b[side + 'Hand'], middle = b[side + 'HandMiddle1'];
    const index = b[side + 'HandIndex1'], pinky = b[side + 'HandPinky1'];
    if (!middle || !index || !pinky) return;
    poseHand(b, side, 'phone');
    const phone = this.callPhone ||= new THREE.Mesh(phoneGeo, phoneMat);
    if (phone.parent !== hand) hand.add(phone);
    hand.worldToLocal(middle.getWorldPosition(phone.position));
    phoneAxis.copy(phone.position).normalize();
    hand.worldToLocal(index.getWorldPosition(phoneSide));
    phoneSide.sub(hand.worldToLocal(pinky.getWorldPosition(phoneNormal)));
    phoneSide.addScaledVector(phoneAxis, -phoneAxis.dot(phoneSide)).normalize();
    phoneNormal.crossVectors(phoneSide, phoneAxis).normalize();
    phone.position.multiplyScalar(.7).addScaledVector(phoneNormal, side === 'Left' ? -.027 : .027);
    phone.quaternion.setFromRotationMatrix(phoneFrame.makeBasis(phoneSide, phoneAxis, phoneNormal));
    phone.visible = true;
  }

  // Bottom of a shoe now: the lowest of the sole points (rest-pose soles, in their foot/toe bone frames).
  soleY(i) {
    let lo = Infinity;
    for (const [bone, p] of this.sole[i]) { const y = soleV.copy(p).applyMatrix4(bone.matrixWorld).y; if (y < lo) lo = y; }
    return lo;
  }

  // Ground under a foot: the higher of heel (ankle) and toe ball, so a foot over a step edge rests on the step.
  footGround(f, x, z, groundAt) {
    const y = this.root.position.y;
    let g = groundAt(x, z, y);
    if (f.toe) {
      f.toe.getWorldPosition(soleV);
      g = Math.max(g, groundAt(x + (soleV.x - current.x) * 1.15, z + (soleV.z - current.z) * 1.15, y));
      // A foot in the air clears a kerb with its heel as well: it dragged through the edge it had just stepped off.
      if (!f.planted) g = Math.max(g, groundAt(x - (soleV.x - current.x) * .5, z - (soleV.z - current.z) * .5, y));
      // And with its sides, until it stands where it is going to stand.
      if (this.edges && (!f.planted || Math.hypot(f.lock.x - x, f.lock.z - z) > .012)) {
        const dx = soleV.x - current.x, dz = soleV.z - current.z, len = Math.hypot(dx, dz) || 1, top = this.overEdge(f, x, z, dx / len, dz / len, len, groundAt);
        if (top !== null && top < g + .2) g = Math.max(g, top);
      }
    }
    // past the edge of a roof or a wall there is nothing to stand on: the foot swings on, level, and does not reach down
    return g < y - 0.75 * this.root.scale.x ? y : g;
  }

  // Is there anything but even ground within the next stride or two? Looked up every few steps of the clock.
  edgesNear(groundAt) {
    const { x, y, z } = this.root.position, middle = groundAt(x, z, y);
    for (const [r, turn] of [[.4, 0], [.8, .39]]) for (let k = 0; k < 4; k++) {
      const a = turn + k * Math.PI / 4, dx = Math.sin(a) * r, dz = Math.cos(a) * r;
      if (Math.abs(groundAt(x + dx, z + dz, y) + groundAt(x - dx, z - dz, y) - 2 * middle) > .016) return true;
    }
    return false;
  }

  // A shoe is wider and longer than the line through its middle: the six points round its sole, `along` the foot and `side`ways.
  // Null when the ground under all of them is (nearly) as high as under `at`, or else the highest of them.
  overEdge(f, x, z, dx, dz, len, groundAt, within = .02) {
    const y = this.root.position.y, s = this.root.scale.x, [back, front, left, right] = f.reach || REACH, at = (along, side) => groundAt(x + dx * along + dz * side, z + dz * along - dx * side, y);
    let top = -Infinity, low = Infinity;
    for (const along of [-back * s, len * .5, len + front * s]) for (const side of [left * s, right * s]) { const h = at(along, side); if (h > top) top = h; if (h < low) low = h; }
    return top - low < within ? null : top;
  }

  // Where a heel or a side of the sole still comes down on a low edge (the cement round a house, a drain cover, the rim of
  // a street), the shoe stands on that edge.
  treadUnder(f, x, z, groundAt) {
    f.toe.getWorldPosition(soleV); f.ankle.getWorldPosition(want3);
    const dx = soleV.x - want3.x, dz = soleV.z - want3.z, len = Math.hypot(dx, dz); if (len < 1e-3) return -Infinity;
    const top = this.overEdge(f, x, z, dx / len, dz / len, len, groundAt, .014), y = this.root.position.y;
    return top !== null && top < groundAt(x, z, y) + .14 ? top : -Infinity;
  }

  // A foot about to land across a step edge (heel and toe over different treads, or a side of the shoe over a kerb) slides,
  // by the least it takes, onto one tread, as a person on stairs places each foot on a step instead of over the nosing.
  fitTread(f, groundAt) {
    f.toe.getWorldPosition(soleV);
    let dx = soleV.x - f.lock.x, dz = soleV.z - f.lock.z;
    const len = Math.hypot(dx, dz); if (len < 1e-3) return;
    dx /= len; dz /= len;
    if (this.overEdge(f, f.lock.x, f.lock.z, dx, dz, len, groundAt, .035) === null) return;
    const y = this.root.position.y, at = (along, side) => groundAt(f.lock.x + dx * along + dz * side, f.lock.z + dz * along - dx * side, y), toe = at(len, 0);
    if (Math.abs(at(-.08, 0) + at(len + .08, 0) - 2 * at(len / 2, 0)) < .02 && Math.abs(at(len, .05) + at(len, -.05) - 2 * toe) < .02 && Math.abs(at(len, .05) - toe) < .02) return;   // a slope, not an edge
    for (const [along, side] of SHIFTS) {
      const x = f.lock.x + dx * along + dz * side, z = f.lock.z + dz * along - dx * side;
      if (this.overEdge(f, x, z, dx, dz, len, groundAt) === null) { f.lock.x = x; f.lock.z = z; return; }
    }
  }

  // Use the shoe's bind-space vertical, preserving the idle clip's toe-out.
  // A toe-only contact otherwise leaves the whole heel suspended.
  levelShoe(f, weight) {
    if (!f.ankle || !f.toe || weight <= 0) return;
    if (!f.shoeUp) {
      const rig = this.meshes.find(m => m.skeleton?.bones.includes(f.ankle))?.skeleton;
      if (!rig) return;
      const inverse = rig.boneInverses[rig.bones.indexOf(f.ankle)];
      f.shoeUp = Y.clone().transformDirection(inverse);
      const toe = rig.boneInverses[rig.bones.indexOf(f.toe)];
      if (toe && f.toe.parent === f.ankle) {
        const local = toe.clone().invert().premultiply(inverse);
        f.restToe = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(local));
      }
    }
    pole.copy(f.shoeUp).transformDirection(f.ankle.matrixWorld);
    q.setFromUnitVectors(pole, Y);
    f.ankle.getWorldQuaternion(pq);
    q.multiply(pq);
    f.ankle.parent.getWorldQuaternion(pq);
    f.ankle.quaternion.slerp(pq.invert().multiply(q), weight);
    if (f.restToe) f.toe.quaternion.slerp(f.restToe, weight);
    f.ankle.updateMatrixWorld(true);
  }

  // Foot contact. Each foot keeps the clip's own height above the root plane, but laid on the ground under it
  // (and never below it: the retargeted UAL clips carry their soles a few cm under the root), so a sole sits
  // exactly on pavers, kerbs, steps and slopes. A planted foot is also locked in place against sliding; the
  // pelvis drops when the ground under a foot is lower than the body's own ground (a step down, a kerb edge).
  plantFeet(name, phase, dt, groundAt, motion) {
    const gait = this.tpl.gaits[name];
    const hips = this.bones.Hips;
    if (!groundAt || !this.sole || (!gait && !motion.standing)) {
      this.hipDrop = 0;
      if (!gait && !motion.standing && !this.feet.some(f => f.planted || f.weight >= 0.03)) return;
    }
    // Sole points ride the foot and toe bones. Refresh the whole leg chain from this frame's clip pose first:
    // a toe matrix left over from the last solve reads a lifted foot as the clip's own swing height, and the
    // solve then lifts it again every frame (a standing walker ended with a knee raised to the chest).
    (hips || this.root).updateWorldMatrix(true, true);
    const level = motion.flatIdle && motion.standing && groundAt && this.sole
      ? THREE.MathUtils.smoothstep(this.w.idle, .32, .96) : 0;
    if (level) for (const f of this.feet) this.levelShoe(f, level);
    const curvePhase = gait ? (phase + gait.offset) % 1 : 0;
    const ry = this.root.position.y, s = this.root.scale.x;
    if (!gait && motion.standing && groundAt && this.sole) this.settleFeet(dt);
    else for (const f of this.feet) { f.sx = -1; f.lift = 0; }
    let drop = 0, lift = Infinity, slack = Infinity;
    if (groundAt && this.sole && (this.edgeCheck = (this.edgeCheck || 0) - dt) <= 0) { this.edgeCheck = .15; this.edges = this.edgesNear(groundAt); }
    this.feet.forEach((f, i) => {
      if (!f.ankle || !f.shin || !f.thigh) return;
      const curve = gait?.contacts[i];
      const frame = curvePhase * (curve?.length || 0);
      const ix = Math.floor(frame);
      const contact = !groundAt ? 0 : curve ? THREE.MathUtils.lerp(curve[ix], curve[(ix + 1) % curve.length], frame - ix)
        : motion.standing && (!f.planted || f.weight > .15) ? 1 : 0;
      f.ankle.getWorldPosition(current);
      if (contact > 0.60 && !f.planted) {
        f.lock.copy(current);
        f.planted = true; f.lockYaw = this.root.rotation.y;
        if (groundAt && f.toe && this.edges) this.fitTread(f, groundAt);
        if (curve && groundAt) { const y = f.lock.y; f.lock.y = this.footGround(f, current.x, current.z, groundAt); motion.onStep?.(f.lock, i); f.lock.y = y; }
      }
      // (Standing, a foot left that far behind by the last stride is fetched by a step, not let go: it jumped there.)
      if (contact < 0.28 || Math.hypot(f.lock.x - current.x, f.lock.z - current.z) > (!gait && motion.standing ? .8 : .32)) f.planted = false;
      f.weight = THREE.MathUtils.lerp(f.weight, f.planted ? contact : 0, 1 - Math.exp(-dt * 30));
      f.contact = contact;
      if (!groundAt || !this.sole) return;
      // the clip's sole height above its own root plane, and the ground under where this foot will stand
      const at = f.weight >= 0.03 ? target.copy(f.lock).sub(current).clampLength(0, 0.30).multiplyScalar(f.weight).add(current) : target.copy(current);
      const sole = this.soleY(i);
      f.rise = Math.max(0, sole - ry) * (1 - level);
      // The fitted scan rest poses contain small sole height differences that should
      // disappear under body weight while keeping the mocap's swing clearance.
      if (this.keyedPose) {
        if (gait) f.rise *= 1 - THREE.MathUtils.smoothstep(f.weight, .58, .91);
        else if (motion.standing) f.rise = 0;
      }
      // A stop leaves one foot in the air: it comes down as a foot does, not in a single frame.
      if (!gait && motion.standing && this.feetUp?.[i] > f.rise) f.rise = Math.max(f.rise, this.feetUp[i] - .75 * s * dt);
      (this.feetUp ||= [0, 0])[i] = f.rise;
      f.ground = this.footGround(f, at.x, at.z, groundAt);
      if (f.toe && f.planted && this.edges) {
        // looked up as the foot comes down, and now and then after that: the ground under it may arrive later
        if ((f.look = (f.look ?? 0) - dt) <= 0 || Math.hypot(f.lock.x - f.treadX, f.lock.z - f.treadZ) > .03) { f.look = .4; f.treadX = f.lock.x; f.treadZ = f.lock.z; f.tread = this.treadUnder(f, f.lock.x, f.lock.z, groundAt); }
        f.edge = THREE.MathUtils.damp(f.edge || 0, Math.max(0, f.tread - f.ground), 25, dt);
      } else { f.look = 0; f.edge = THREE.MathUtils.damp(f.edge || 0, 0, 12, dt); }
      f.ground += f.edge;
      drop = Math.min(drop, f.ground - ry);
      if (contact > 0.5) {
        lift = Math.min(lift, f.ground + f.rise - sole);
        if (this.poise > .01) {
          // how much taller he would stand on a straight leg
          f.thigh.getWorldPosition(want3); f.shin.getWorldPosition(pole);
          slack = Math.min(slack, (want3.distanceTo(pole) + pole.distanceTo(current)) * .994 - want3.distanceTo(current));
        }
      }
    });
    // pelvis: up by what the standing feet need (the clip's own sole depth, so the legs keep their authored
    // length instead of bending at the knee), down to the lower foot's ground (legs cannot stretch to reach it),
    // eased so a step reads as a step
    const tall = slack === Infinity ? 0 : THREE.MathUtils.clamp(slack, 0, .045) * this.poise * (1 - THREE.MathUtils.smoothstep(this.sprint || 0, 2.1, 3.1));
    const want = THREE.MathUtils.clamp(Math.min(lift === Infinity ? 0 : lift, drop + 0.06 * s), -0.42 * s, 0.06 * s) + tall;
    this.hipDrop = THREE.MathUtils.damp(this.hipDrop || 0, want, want < (this.hipDrop || 0) ? 16 : 9, dt);
    if (Math.abs(this.hipDrop) < 1e-4) this.hipDrop = 0;
    if (hips && this.hipDrop) {
      hips.getWorldPosition(want3).y += this.hipDrop;
      (this.hipFrom ||= new THREE.Vector3()).copy(hips.position); this.hipSet = true;
      hips.position.copy(hips.parent.worldToLocal(want3));
      hips.updateMatrixWorld(true);
    }
    this.feet.forEach((f, i) => {
      if (!f.ankle || !f.shin || !f.thigh) return;
      const vertical = groundAt && this.sole && f.ground !== undefined;
      if (!vertical && f.weight < 0.03) return;
      f.ankle.getWorldPosition(current);
      const hold = this.keyedPose && gait ? THREE.MathUtils.smoothstep(f.weight, 0, .96) : f.weight;
      if (hold >= 0.03) target.copy(f.lock).sub(current).clampLength(0, 0.30).multiplyScalar(hold).add(current);
      else target.copy(current);
      if (vertical) target.y += f.ground + f.rise + (f.lift || 0) - this.soleY(i);
      else target.y = current.y + (f.lock.y - current.y) * f.weight;
      pole.set(0, 0.18, 1).applyAxisAngle(Y, this.root.rotation.y);
      f.ankle.getWorldQuaternion(f.rotation ||= new THREE.Quaternion());
      reach(f.thigh, f.shin, f.ankle, target, pole);
      if (groundAt && motion.alignFeet && (f.planted || f.weight > 0.03)) {
        const yaw=this.root.rotation.y, sx=Math.sin(yaw)*.16, sz=Math.cos(yaw)*.16;
        const forward=groundAt(target.x+sx,target.z+sz,this.root.position.y);
        const rear=groundAt(target.x-sx,target.z-sz,this.root.position.y);
        // a step edge is not a slope: only tilt the foot on ground that really slopes under it
        const pitch = Math.abs(forward - rear) < 0.12 && Math.abs(forward + rear - 2 * groundAt(target.x, target.z, this.root.position.y)) < .03 ? -Math.atan2(forward-rear,.32) : 0;
        pole.set(Math.cos(yaw),0,-Math.sin(yaw));
        q.setFromAxisAngle(pole,THREE.MathUtils.clamp(pitch,-.28,.28)*f.weight);
        f.rotation.premultiply(q);
      }
      f.ankle.parent.getWorldQuaternion(pq);
      f.ankle.quaternion.copy(pq.invert().multiply(f.rotation));
      f.ankle.updateMatrixWorld(true);
      if (vertical) {
        // the foot's tilt moved the sole: one more pass puts it back on the ground
        const err = f.ground + f.rise + (f.lift || 0) - this.soleY(i);
        if (Math.abs(err) > 0.004) {
          f.ankle.getWorldPosition(current); target.copy(current); target.y += err;
          reach(f.thigh, f.shin, f.ankle, target, pole.set(0, 0.18, 1).applyAxisAngle(Y, this.root.rotation.y));
          f.ankle.parent.getWorldQuaternion(pq);
          f.ankle.quaternion.copy(pq.invert().multiply(f.rotation));
          f.ankle.updateMatrixWorld(true);
        }
      }
    });
  }

  // Too far away for each foot to be planted: the whole body stands as high as its clip needs, as the baked tiers do.
  // Without this the shoes of everybody 22 to 36 m away were 5 to 8 cm down in the paving.
  // A shoe over a low edge (the cement round a house) takes them up with it.
  raise(name, dt, groundAt) {
    const hips = this.bones.Hips; if (!hips) return;
    let edge = 0; const y = this.root.position.y;
    if (groundAt && name !== 'sitG') for (const f of this.feet) for (const joint of [f.ankle, f.toe]) {
      if (!joint) continue;
      const e = joint.matrixWorld.elements, h = groundAt(e[12], e[14], y) - y; if (h > edge && h < .07) edge = h;
    }
    this.hipDrop = THREE.MathUtils.damp(this.hipDrop || 0, restingLift(this.tpl, name) * this.root.scale.x + edge, 12, dt);
    for (const f of this.feet) { f.weight = 0; f.planted = false; }
    if (Math.abs(this.hipDrop) < 1e-4) return;
    hips.getWorldPosition(want3).y += this.hipDrop;
    (this.hipFrom ||= new THREE.Vector3()).copy(hips.position); this.hipSet = true;
    hips.position.copy(hips.parent.worldToLocal(want3));
    hips.updateMatrixWorld(true);
  }

  // Standing still: a foot left out of place by the last stride of a stop, or by turning on the spot, takes a
  // short lifted step back under the body (one foot at a time, the furthest first), as a person settles into
  // their stance or shuffles round when turning, instead of holding a frozen mid-stride split or twisting on
  // a nailed foot. The step goes to where the standing clip puts that foot.
  settleFeet(dt) {
    const s = this.root.scale.x, yaw = this.root.rotation.y;
    let moving = null, worst = null, far = 0;
    this.feet.forEach((f) => {
      if (!f.ankle) return;
      f.ankle.getWorldPosition(f.home ||= new THREE.Vector3());
      if (f.sx >= 0) moving = f;
      else if (f.planted && f.weight > 0.5) {
        const d = Math.hypot(f.lock.x - f.home.x, f.lock.z - f.home.z) / (0.1 * s);
        const twist = Math.abs(Math.atan2(Math.sin(yaw - (f.lockYaw ?? yaw)), Math.cos(yaw - (f.lockYaw ?? yaw)))) / 0.5;
        const need = Math.max(d, twist);
        if (need > 1 && need > far) { far = need; worst = f; }
      }
    });
    if (!moving && worst && (this.settleWait = (this.settleWait || 0) - dt) <= 0) {
      moving = worst; worst.sx = 0; (worst.sFrom ||= new THREE.Vector3()).copy(worst.lock);
    }
    for (const f of this.feet) {
      if (f !== moving) { f.lift = 0; continue; }
      f.sx = Math.min(1, f.sx + dt / 0.3);
      const e = EASE(f.sx);
      f.lock.x = f.sFrom.x + (f.home.x - f.sFrom.x) * e; f.lock.z = f.sFrom.z + (f.home.z - f.sFrom.z) * e;
      f.lift = Math.sin(Math.PI * f.sx) * 0.055 * s;
      if (f.sx >= 1) { f.sx = -1; f.lift = 0; f.lockYaw = yaw; this.settleWait = 0.05; }
    }
  }

  // Boxer's footwork: each foot stays nailed to the ground until the body has drifted too far from it, then
  // takes a quick lifted step to where the stance wants it. Circling, stepping in and backing off all come out
  // of this, with no foot sliding. The lead (left) foot is ahead, the rear foot back and out.
  fightFeet(dt, w) {
    // a saree or kurta hem would tear between wide-set feet: those wearers keep a narrower stance
    const s = this.root.scale.x * (/saree|kurta/.test(this.tpl.name) ? 0.55 : 1), yaw = this.yaw0;
    fwdV.set(Math.sin(yaw), 0, Math.cos(yaw)); leftV.set(Math.cos(yaw), 0, -Math.sin(yaw));
    this.feet.forEach((f, i) => {
      if (!f.ankle || !f.shin || !f.thigh) return;
      const lead = i === 0;
      want.copy(f.anim)
        .addScaledVector(fwdV, (lead ? 0.15 + this.lunge * 0.9 : -0.15) * s)
        .addScaledVector(leftV, (lead ? 0.03 : -0.06) * s);
      if (!f.ok) { (f.fp ||= new THREE.Vector3()).copy(want); f.from ||= new THREE.Vector3(); f.st = -1; f.ok = true; }
      const other = this.feet[1 - i];
      if (f.st < 0 && !(other.st >= 0)) {
        const dx = want.x - f.fp.x, dz = want.z - f.fp.z;
        if (dx * dx + dz * dz > (0.1 * s) ** 2) { f.st = 0; f.from.copy(f.fp); }
      }
      let lift = 0;
      if (f.st >= 0) {
        f.st = Math.min(1, f.st + dt / 0.16);
        f.fp.lerpVectors(f.from, want, EASE(f.st));
        lift = Math.sin(Math.PI * f.st) * 0.055 * s;
        if (f.st >= 1) f.st = -1;
      } else f.fp.y = want.y;
      f.ankle.getWorldPosition(current);
      target.set(f.fp.x, f.fp.y + lift, f.fp.z).sub(current).multiplyScalar(w).add(current);
      pole.set(0, 0.25, 1).applyAxisAngle(Y, this.root.rotation.y + (lead ? 0.15 : -0.5));
      f.ankle.getWorldQuaternion(f.rotation ||= new THREE.Quaternion());
      reach(f.thigh, f.shin, f.ankle, target, pole);
      f.ankle.parent.getWorldQuaternion(pq);
      f.ankle.quaternion.copy(pq.invert().multiply(f.rotation));
      f.ankle.updateMatrixWorld(true);
    });
  }

  shadow(on) {
    if (this._sh === on) return;
    this._sh = on;
    for (const m of this.meshes) m.castShadow = on;
  }

  move(speed, dt, act = 'idle', gait = 'walk', head = 0, motion = {}) {
    const { groundAt, fighting = false, flinch = 0, lockFeet = true, idle = 'idle', tempo = 1 } = motion;
    this.gt = (this.gt || 0) + dt; this.tempo = tempo;
    // On compressed clips the mixer skips constant keys. Restore the last keyed
    // pose before solving again to keep IK and head offsets from accumulating.
    if (this.clipPose) for (const [bone, pose] of this.clipPose) bone.quaternion.copy(pose);
    if (motion.down && this.tpl.clips[motion.down[0]]) {
      if (this.callPhone) this.callPhone.visible = false;
      if (this.heldProp) this.heldProp.visible = false;
      this.downPose(motion.down[0], motion.down[1], dt);
      if (motion.reaction) (this.reaction ||= new GroundReaction()).apply(this,dt,motion.groundAt,motion.reaction);
      return;
    }
    this.reaction?.reset();
    this.fw = THREE.MathUtils.lerp(this.fw || 0, fighting ? 1 : 0, 1 - Math.exp(-dt * 6));
    if (this.fw < 0.004) this.fw = 0;
    if (flinch > 0.9 && !this.flinchClip) {
      this.flinchClip = Math.random() < 0.5 && this.tpl.combat.hitHead || this.tpl.combat.recoil;
      this.heavy = !!motion.heavy; this.flinchTwist = (Math.random() - 0.5) * (this.heavy ? 0.7 : 0.35);
    }
    const running = gaitFor(this.tpl, speed, gait); this.sprint = speed;
    const still = act === 'idle' && this.tpl.clips[idle] ? idle : act;
    const want = speed > 0.095 ? running : this.tpl.clips[still] && !this.tpl.combat[still] ? still : 'idle';
    if (motion.phase === undefined) advanceGait(this, this.tpl, speed * dt, speed, gait, this.root.scale.x);
    const phase = motion.phase ?? this.phase;
    const k = this.cur == null ? 1 : 1 - Math.exp(-dt * (want.startsWith('sit') || this.cur?.startsWith('sit') ? 5 : 9));
    if (want !== this.cur) {
      const a = this.act[want] ||= this.mixer.clipAction(this.tpl.clips[want]).play();
      if ((this.w[want] || 0) < 0.02 && !this.tpl.gaits[want]) a.time = Math.random() * a.getClip().duration;
      this.cur = want;
    }
    // Both clips sample the same footfall phase, including while changing pace.
    let other = null, share = 0;
    if (speed > 2.15 && speed < 2.95 && this.tpl.gaits.run) {
      const run = THREE.MathUtils.smoothstep(speed, 2.15, 2.95);
      other = want === 'run' ? gaitFor(this.tpl, 1, gait) : 'run';
      share = want === 'run' ? 1-run : run;
    } else if (speed > 3.4 && speed < 4.3 && this.tpl.gaits.run && this.tpl.gaits.sprint) {
      const sprint = THREE.MathUtils.smoothstep(speed, 3.4, 4.3);
      other = want === 'sprint' ? 'run' : 'sprint';
      share = want === 'sprint' ? 1-sprint : sprint;
    }
    if (other && other !== want && this.tpl.clips[other]) this.act[other] ||= this.mixer.clipAction(this.tpl.clips[other]).play();
    else share = 0;
    const landing = motion.landing;
    if (landing) {
      const a = this.act.land ||= this.mixer.clipAction(this.tpl.clips.land).setLoop(THREE.LoopOnce, 1).play();
      a.paused = true;
      a.time = Math.min(landing.time, this.tpl.clips.land.duration * .95);
    }
    for (const [name, action] of Object.entries(this.act)) {
      const gaitWeight = name === want ? 1 - share : name === other ? share : 0;
      const target = landing ? (name === 'land' ? landing.weight : gaitWeight * (1 - landing.weight)) : gaitWeight;
      const w = THREE.MathUtils.lerp(this.w[name] || 0, target, landing ? 1 - Math.exp(-dt * 18) : k);
      this.w[name] = w < 0.003 ? 0 : w;
      action.enabled = this.w[name] > 0;
      action.setEffectiveWeight(this.w[name]);
      const motion = this.tpl.gaits[name];
      if (motion && action.enabled) {
        action.paused = true;
        action.time = ((phase + motion.offset) % 1) * action.getClip().duration;
      } else if (action.enabled) {
        // one-shots (falls, get-ups) stay frozen on their last pose while they fade out; loops run at this person's tempo
        action.paused = action.loop === THREE.LoopOnce;
        action.timeScale = tempo;
      }
    }
    if (this.hipSet) { this.bones.Hips.position.copy(this.hipFrom); this.hipSet = false; }
    this.mixer.update(dt);

    if (this.clipPose) for (const [bone, pose] of this.clipPose) pose.copy(bone.quaternion);
    poseFace(this, motion, speed, act);
    if (motion.steady) this.steady(motion.steady * THREE.MathUtils.smoothstep(speed, 0.1, 0.7) * (1 - THREE.MathUtils.smoothstep(speed, 1.9, 2.5)) * (1 - this.fw), dt);
    if (!fighting && !this.pt && !landing && flinch < .02 && motion.standing && speed < .5) {
      // A slow weight transfer, with the rib cage counterbalancing the hips.
      // Foot planting below is applied last so the soles stay in place.
      const t = this.gt * tempo + this.seed;
      const rest = 1 - THREE.MathUtils.smoothstep(speed, .04, .5);
      const tilt = Math.sin(t * .94 + .45 * Math.sin(t*.47)) * .026 * rest;
      const inhale = Math.sin(t * 1.69) * .013 * rest;
      this.bones.Hips?.rotateZ(tilt);
      this.bones.Spine?.rotateZ(-tilt * .76);
      this.bones.Spine1?.rotateX(inhale);
      this.bones.Head?.rotateX(-inhale);
      this.bones.Head?.rotateZ(-tilt * .24);
    }
    if (motion.balance) {
      const { lean = 0, turn = 0 } = motion.balance;
      // the acceleration lean fades out at a run: the run clips carry their own, and adding it bent runners double
      const runFade = 1 - THREE.MathUtils.smoothstep(speed, 1.8, 3.6);
      this.bones.Hips?.rotateY(turn * .14);
      this.bones.Spine?.rotateX(lean * .42 * runFade);
      this.bones.Spine1?.rotateZ(-turn * .24);
      this.bones.Spine2?.rotateY(-turn * .20);
      this.bones.Head?.rotateX(-lean * .24 * runFade);
      this.bones.Head?.rotateZ(turn * .12);
    }
    // the player's own bearing (people/poise.js), wherever nothing else has a use for his arms
    const free = motion.poise && !fighting && !this.pt && !landing && flinch < .02 && (speed > .095 || act === 'idle' || act === 'talk');
    this.poise = THREE.MathUtils.damp(this.poise || 0, free ? 1 : 0, 10, dt);
    if (this.poise > .01) {
      const pace = 1 - THREE.MathUtils.smoothstep(speed, 2.1, 3.1);
      carry(this, this.poise * pace, this.poise * pace, THREE.MathUtils.smoothstep(speed, .2, .8));
    }
    // a runner's torso stays near upright (the sprint clips hunched it ~33° forward at full speed)
    if (speed > 2.2 && !this.pt && this.fw < 0.15 && !motion.down) uprightSpine(this.bones, this.root.rotation.y, speed, motion.balance?.lean || 0, THREE.MathUtils.smoothstep(speed, 2.2, 3.2));
    if (!this.tpl.story && this.bones.RightHandIndex1) {
      // Preserve authored object actions and fresh IK targets. Relax unoccupied
      // fingers into a light cascade, tightening the grip while running or guarding.
      const idleHands = speed > .095 || act === 'idle' || act === 'talk' || act === 'wave';
      const tension = Math.max(this.fw, this.pt ? 1 : 0, .35 * THREE.MathUtils.smoothstep(speed, 1.6, 5));
      for (const side of ['Left', 'Right']) {
        if (idleHands) poseHand(this.bones, side, act === 'wave' && side === 'Right' ? 'open' : motion.poise ? 'easy' : 'rest', motion.poise ? 1 : .74);
        if (tension) poseHand(this.bones, side, 'fist', tension);
      }
    }
    let doing = speed < .25 && !fighting && !this.pt && !landing && flinch < .02 ? act : null;
    // the phone held up and the cup come up to their place, and go down again before the hand is free
    const holds = doing === 'film' || doing === 'eat', swap = this.heldW > 0 && holds && doing !== this.heldAct;
    if (holds && !swap) this.heldAct = doing;
    this.heldW = THREE.MathUtils.clamp((this.heldW || 0) + (holds && !swap ? dt : -dt) * 3.4, 0, 1);
    if (this.heldW > 0 && (!holds || swap) && (!doing || !/^(phone|phoneI|pace|serve|selfie)$/.test(doing))) doing = this.heldAct;
    this.streetAction(doing, this.mixer.time, THREE.MathUtils.smoothstep(this.heldW, 0, 1));
    if (this.tpl.checkpoint || this.tpl.portrait) {
      const phase = motion.facePhase ?? this.seed;
      const t = this.gt + phase * 9;
      // A quiet glance between tasks. Leave authored interactions in control.
      const idle = speed < .25 && motion.standing && !fighting && !this.pt && act==='idle' && !this.tpl.checkpoint;
      const glance = idle ? .16*Math.sin(t*1.13)*THREE.MathUtils.smoothstep(Math.sin(t*.83),.1,.92) : 0;
      lookAtTraffic(this, head+glance, dt, phase);
      // Use the mapped portrait shader, leaving authored dialogue in control.
      if (this.acting && !this.tpl.story) {
        const friendly = act === 'wave' || act === 'greet' || act === 'cheer' || act === 'agree';
        this.acting.y = THREE.MathUtils.damp(this.acting.y, friendly ? .95 : act === 'talk' ? .42 : 0, 5, dt);
        this.acting.z = THREE.MathUtils.damp(this.acting.z, flinch > 0 ? -.8 : friendly ? .7 : -this.gaze.y*6, 8, dt);
        this.gaze.z = Math.max(officerBlink(t), Math.min(1, flinch*.8), this.acting.y*.09);
      }
    }
    else this.hy = THREE.MathUtils.lerp(this.hy || 0, head, 1 - Math.exp(-dt * 4));
    const follow = this.shoulderYaw && motion.standing && !fighting && !this.pt ? this.shoulderYaw * (1-THREE.MathUtils.smoothstep(speed,.1,.65)) : 0;
    if (follow) {
      // Distribute the turn above the pelvis so the planted feet stay put.
      for (const spine of [this.bones.Spine1,this.bones.Spine2]) {
        spine.parent.getWorldQuaternion(pq);
        pole.copy(Y).applyQuaternion(pq.invert());
        spine.quaternion.premultiply(q.setFromAxisAngle(pole,follow*.5));
      }
    }
    if ((this.tpl.checkpoint || this.tpl.portrait || Math.abs(this.hy) > 0.02 || flinch > 0) && this.bones.Head) {
      for (const [b, w] of [[this.bones.Neck, 0.4], [this.bones.Head, 0.6]]) {
        if (!b) continue;
        q.setFromAxisAngle(Y, (this.hy - follow - flinch * 0.16) * w);
        b.getWorldQuaternion(pq); q.multiply(pq);
        b.parent.getWorldQuaternion(pq);
        b.quaternion.copy(pq.invert().multiply(q));
      }
    }
    if (this.headForward && !fighting && flinch < .02 && (motion.standing || speed > .12)) {
      this.alignAdultGaze(1 - THREE.MathUtils.smoothstep(speed, 1.7, 3.4));
    }
    // stance legs only while (nearly) standing: an approaching fighter runs normally
    const stance = this.fw * (1 - THREE.MathUtils.smoothstep(speed, 0.45, 1.3));
    if (stance > 0.01) {
      for (const f of this.feet) f.ankle?.getWorldPosition(f.anim ||= new THREE.Vector3());
    }
    this.yaw0 = this.root.rotation.y;
    this.bodyMotion(stance, flinch);
    this.easeGesture(!stance && !flinch && (speed < .095 || ON_THE_MOVE.has(motion.gesture?.kind)) ? motion.gesture : null, dt);
    // World-space limb queries update their own branches. The renderer updates the full rig.
    if (stance > 0.01) this.fightFeet(dt, stance);
    else {
      for (const f of this.feet) f.ok = false;
      // somebody pacing with a phone or serving at a cart has no planted feet either
      if (motion.afar && (!lockFeet || !this.tpl.gaits[want] && !motion.standing)) this.raise(want, dt, groundAt);
      else if (lockFeet) this.plantFeet(want, phase, dt, groundAt, motion);
    }
    if (this.pt > 0) {
      this.pt += dt;
      if (this.pt >= PUNCH_LENGTH) this.pt = 0;
    }
    if (this.pt > 0 || this.fw > 0.01 || flinch > 0.02) this.upperBody(flinch);
  }
}

const base = (n) => n.replace(/^mixamorig:?/, '').replace(/_\d+$/, '');
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0);

// ---------- static posed people (bike riders, sitting) ----------
// Rotate a bone in WORLD space about its own pivot (children follow).
function rotWorld(bone, axis, ang, update = true) {
  if (!bone?.parent) return;
  bone.parent.getWorldQuaternion(_q2);
  bone.getWorldQuaternion(_q);
  const d = new THREE.Quaternion().setFromAxisAngle(axis, ang);
  bone.quaternion.copy(_q2.invert().multiply(d.multiply(_q)));
  if (update) bone.updateMatrixWorld(true);
}

function poseRider(root, pose) {
  root.updateMatrixWorld(true);
  const bones = {}; root.traverse((o) => { if (o.isBone) bones[base(o.name)] = o; });
  const B = (n) => bones[n] || bones['mixamorig' + n];
  if (pose === 'ride' || pose === 'sit') {
    for (const s of ['Left', 'Right']) {
      rotWorld(B(s + 'UpLeg'), X, -1.45);
      rotWorld(B(s + 'UpLeg'), Y, (s === 'Left' ? 1 : -1) * (pose === 'ride' ? .22 : .10));
      rotWorld(B(s + 'Leg'), X, pose === 'ride' ? 1.25 : 1.5);
    }
  }
  if (pose === 'ride') {
    rotWorld(B('Spine'), X, 0.18);
    for (const s of ['Left', 'Right']) {
      const sg = s === 'Left' ? 1 : -1;
      const arm = B(s + 'Arm');
      const fore = B(s + 'ForeArm'), hand = B(s + 'Hand');
      if (!arm || !fore || !hand) continue;
      // aim the upper arm forward-down toward the handlebar
      arm.getWorldPosition(_v); const fa = B(s + 'ForeArm').getWorldPosition(new THREE.Vector3());
      const cur = fa.sub(_v).normalize(), want = new THREE.Vector3(sg * 0.25, -0.55, 0.8).normalize();
      const d = new THREE.Quaternion().setFromUnitVectors(cur, want);
      arm.parent.getWorldQuaternion(_q2); arm.getWorldQuaternion(_q);
      arm.quaternion.copy(_q2.invert().multiply(d.multiply(_q))); arm.updateMatrixWorld(true);
      fore.getWorldPosition(_v); const hp = hand.getWorldPosition(new THREE.Vector3());
      const cur2 = hp.sub(_v).normalize(), want2 = new THREE.Vector3(sg * 0.05, -0.2, 1).normalize();
      fore.parent.getWorldQuaternion(_q2); fore.getWorldQuaternion(_q);
      fore.quaternion.copy(_q2.invert().multiply(new THREE.Quaternion().setFromUnitVectors(cur2, want2).multiply(_q))); fore.updateMatrixWorld(true);
    }
  }
  root.updateMatrixWorld(true);
  return B;
}

const seatRigCache = new WeakMap();
function seatedRig(template, style) {
  if (!seatRigCache.has(template)) seatRigCache.set(template, new Map());
  const cache = seatRigCache.get(template);
  if (!cache.has(style)) {
    const root = SkeletonUtils.clone(template.root);
    if (style === 'bike') poseRider(root, 'ride');
    else if (template.clips.sitC) {
      const mixer = new THREE.AnimationMixer(root);
      mixer.clipAction(template.clips.sitC).play(); mixer.setTime(CAR_SEATED_TIME);
    } else poseRider(root, 'sit');
    const pose = Object.entries(getBones(root)).map(([name, bone]) => [name, bone.quaternion.clone()]);
    cache.set(style, pose);
  }
  return cache.get(style);
}

// Bake a low-cost distant rider, expressed relative to the hips and facing +Z.
export function bakePose(tpl, pose = 'ride', fit) {
  const root = SkeletonUtils.clone(tpl.root);
  const B = poseRider(root, pose === 'commuter' ? 'ride' : pose);
  const joints = getBones(root);
  for (const side of ['Left','Right']) poseHand(joints, side, pose === 'ride' || pose === 'commuter' ? 'bar' : 'rest');
  root.updateMatrixWorld(true);
  const hips = (B('Hips') || root).getWorldPosition(new THREE.Vector3());
  if (pose === 'commuter') {
    const { bar, ankle } = fit;
    B('Spine').rotateX(fit.pitch);
    B('Head').rotateX(-.15);
    B('Spine').updateMatrixWorld(true);
    const local = (x,y,z) => new THREE.Vector3(x,y-fit.hip,z+.17).add(hips);
    for (const [side,sign] of [['Left',1],['Right',-1]]) {
      reach(B(side+'Arm'), B(side+'ForeArm'), B(side+'Hand'), local(sign*bar[0],bar[1]+.043,bar[2]-.056), new THREE.Vector3(sign*.45,-1,0));
      reach(B(side+'UpLeg'), B(side+'Leg'), B(side+'Foot'), local(sign*ankle[0],ankle[1],ankle[2]), new THREE.Vector3(sign*.28,.18,1));
    }
  }
  root.updateMatrixWorld(true);
  const out = [];
  if (pose === 'commuter') {
    const at = B('Head').getWorldPosition(new THREE.Vector3()).sub(hips);
    const geo = new THREE.SphereGeometry(.132, 12, 8, 0, 2*Math.PI, 0, 1.95).scale(.94,1,1.08);
    geo.translate(at.x, at.y+.105, at.z+.008);
    out.push({geo, mat:new THREE.MeshStandardMaterial({color:0x242429,roughness:.27})});
  }
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    o.skeleton.update();
    const src = o.geometry, n = src.attributes.position.count;
    const pos = new Float32Array(n * 3), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      o.getVertexPosition(i, v); v.applyMatrix4(o.matrixWorld); v.sub(hips);
      pos[i * 3] = v.x; pos[i * 3 + 1] = v.y; pos[i * 3 + 2] = v.z;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (tpl.portrait) g.setAttribute('faceRest',src.attributes.position);
    if (src.attributes.uv) g.setAttribute('uv', src.attributes.uv);
    if (src.index) g.setIndex(src.index);
    g.computeVertexNormals();
    out.push({ geo: g, mat: o.material });
  });
  return out;
}
