import * as THREE from 'three';
import { handJoints } from './hand-pose.js';

// The library's standing gestures were recorded in a guard: one foot a long step behind the other and the hips turned
// away. Someone waiting at a stall stands on both feet. The legs and the hips' place come from the plain idle, and
// what the hips did in the recording (the shift of weight, not the turn) goes to the spine.
const STANDING = ['idle2', 'talkI', 'fold', 'no', 'yes', 'agree', 'headShake', 'phoneI', 'talk', 'eat'];
const LOWER = /^(_rootJoint|Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase|Toe_End))$/;
const bone = (track) => track.name.slice(0, track.name.lastIndexOf('.')).replace(/^mixamorig:?/, '').replace(/_\d+$/, '');
const isTurn = (track) => track.name.endsWith('.quaternion');
const still = (track, values, size) => new track.constructor(track.name, [track.times[0], track.times[track.times.length - 1]], [...values.slice(0, size), ...values.slice(0, size)]);

function mean(track) {
  const out = new THREE.Quaternion(0, 0, 0, 0), first = new THREE.Quaternion().fromArray(track.values), q = new THREE.Quaternion();
  for (let i = 0; i < track.values.length; i += 4) {
    q.fromArray(track.values, i); const s = q.dot(first) < 0 ? -1 : 1;
    out.x += q.x * s; out.y += q.y * s; out.z += q.z * s; out.w += q.w * s;
  }
  return out.normalize();
}

// The plain idle itself stands with the ankles half a metre apart. Bring each thigh to a few degrees off the vertical,
// keep the sole flat, and lift the hips by what the straighter legs gain.
const SPREAD = .06;
function closeStance(clip) {
  const find = (n) => clip.tracks.find((t) => isTurn(t) && bone(t) === n), at = (t) => new THREE.Quaternion().fromArray(t.values);
  const down = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1), swing = new THREE.Quaternion(), q = new THREE.Quaternion(); let gain = 0;
  for (const [side, sign] of [['Left', 1], ['Right', -1]]) {
    const thigh = find(side + 'UpLeg'), shin = find(side + 'Leg'), foot = find(side + 'Foot');
    if (!thigh || !shin || !foot) return;
    down.set(0, 1, 0).applyQuaternion(at(thigh));
    const wide = down.x * sign; if (down.y > -.8 || wide < SPREAD || wide > .5) continue;   // another rig's axes, or already close
    const old = at(thigh).multiply(at(shin)), angle = Math.asin(wide) - Math.asin(SPREAD);
    swing.setFromAxisAngle(Z, -sign * angle);
    down.applyQuaternion(swing); if (Math.abs(down.x * sign - SPREAD) > .01) continue;
    const turn = (track, fix) => { for (let i = 0; i < track.values.length; i += 4) fix(q.fromArray(track.values, i)).toArray(track.values, i); };
    turn(thigh, (v) => v.premultiply(swing));
    const back = at(thigh).multiply(at(shin)).invert().multiply(old); turn(foot, (v) => v.premultiply(back));
    gain += (Math.cos(Math.asin(SPREAD)) - Math.cos(Math.asin(wide))) / 2;
  }
  const place = clip.tracks.find((t) => t.name.endsWith('.position') && bone(t) === 'Hips');
  if (place && gain) { const up = Math.abs(place.values[1]) > Math.abs(place.values[2]) ? 1 : 2; for (let i = up; i < place.values.length; i += 3) place.values[i] *= 1 + gain * .9; }
}

// How far one thigh points ahead of the other.
function stagger(clip) {
  const ahead = (n) => { const t = clip.tracks.find((k) => isTurn(k) && bone(k) === n); return t ? new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().fromArray(t.values)).z : 0; };
  return Math.abs(ahead('LeftUpLeg') - ahead('RightUpLeg'));
}

function plantFeet(clip, idle) {
  const from = new Map(idle.tracks.map((t) => [t.name, t]));
  const hips = clip.tracks.find((t) => isTurn(t) && bone(t) === 'Hips'), spine = clip.tracks.find((t) => isTurn(t) && bone(t) === 'Spine');
  if (!hips || !spine || !from.has(hips.name)) return;
  const back = mean(hips).invert(), way = hips.createInterpolant(), bend = spine.createInterpolant(), h = new THREE.Quaternion(), s = new THREE.Quaternion();
  const times = hips.times.length > spine.times.length ? hips.times : spine.times, values = new Float32Array(times.length * 4);
  for (let i = 0; i < times.length; i++) h.copy(back).multiply(s.fromArray(way.evaluate(times[i]))).multiply(s.fromArray(bend.evaluate(times[i]))).toArray(values, i * 4);
  clip.tracks = clip.tracks.map((t) => {
    if (t === spine) return new THREE.QuaternionKeyframeTrack(t.name, times.slice(), values);
    const plain = LOWER.test(bone(t)) && from.get(t.name);
    return plain ? still(t, plain.values, isTurn(t) ? 4 : 3) : t;
  });
}

// `talk` was a furious argument: hands at the temples, the face thrown up at the sky. Keep its rhythm, at part of its
// reach, about the natural pose of the quiet talking clip.
function calm(clip, quiet, reach) {
  const from = new Map(quiet.tracks.map((t) => [t.name, t])), rest = new THREE.Quaternion(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), none = new THREE.Quaternion();
  clip.tracks = clip.tracks.map((t) => {
    const pose = isTurn(t) && !LOWER.test(bone(t)) && from.get(t.name);
    if (!pose) return t;
    rest.copy(mean(pose)); const back = mean(t).invert(), values = new Float32Array(t.values.length);
    for (let i = 0; i < values.length; i += 4) {
      turn.copy(back).multiply(q.fromArray(t.values, i)); if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      q.copy(rest).multiply(none.identity().slerp(turn, reach)).toArray(values, i);
    }
    return new THREE.QuaternionKeyframeTrack(t.name, t.times, values);
  });
}

// The recorded walk swings a flat open hand up to the belt, as if to shake somebody's. Shorten the swing about its own
// middle and let the fingers hang half closed, as they do on anybody who is not using them.
const LOOSE = handJoints('rest');
function looseArms(clip, reach) {
  const rest = new THREE.Quaternion(), q = new THREE.Quaternion();
  clip.tracks = clip.tracks.map((t) => {
    if (!isTurn(t)) return t;
    const name = bone(t), finger = LOOSE[name];
    if (finger) return still(t, finger.toArray(), 4);
    if (reach === 1 || !/^(Left|Right)(Arm|ForeArm|Hand)$/.test(name)) return t;
    rest.copy(mean(t));
    const k = name.endsWith('Arm') ? name.endsWith('ForeArm') ? reach * .85 : reach : reach * .55, values = new Float32Array(t.values.length);
    for (let i = 0; i < values.length; i += 4) { q.fromArray(t.values, i); if (q.dot(rest) < 0) q.set(-q.x, -q.y, -q.z, -q.w); q.slerp(rest, 1 - k).toArray(values, i); }
    return new THREE.QuaternionKeyframeTrack(t.name, t.times, values);
  });
}

export function steadyStance(clips) {
  if (!clips.idle) return clips;
  clips.idle.tracks = clips.idle.tracks.map((t) => new t.constructor(t.name, t.times, t.values.slice()));   // the samples are shared
  // Five of the grown-ups idle in that guard as well; their `talk` stands square.
  if (clips.talk && stagger(clips.idle) > .3 && stagger(clips.talk) < stagger(clips.idle) * .5) plantFeet(clips.idle, clips.talk);
  closeStance(clips.idle);
  for (const name of STANDING) if (clips[name] && clips[name] !== clips.idle) plantFeet(clips[name], clips.idle);
  if (clips.talk && clips.talkI && clips.talk !== clips.talkI) calm(clips.talk, clips.talkI, .26);
  // On the phone they stay where they are: `pace` strode to and fro on the spot.
  if (clips.pace && clips.phoneI) { clips.pace.tracks = clips.phoneI.tracks; clips.pace.duration = clips.phoneI.duration; }
  // `eat` was a man hurling something, feet wide. The hand with the cup is placed by the avatar (streetAction).
  if (clips.eat && clips.idle2 && clips.eat !== clips.idle2) calm(clips.eat, clips.idle2, .1);
  for (const [name, reach] of [['walk', .85], ['walk2', .7], ['walkF', 1], ['idle', 1], ['idle2', 1], ['yes', 1], ['no', 1], ['agree', 1], ['headShake', 1]]) if (clips[name]) looseArms(clips[name], reach);
  return clips;
}
