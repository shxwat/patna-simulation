// A car on its side or its roof can be rocked back onto its wheels: the driver throws the weight of the
// cabin left or right, and pushes made in time with the swing add up. This only decides how hard he pushes;
// the solver (rigid-body.js) applies it as a torque about the car's own long axis, so kerbs, slopes and
// walls still decide whether it goes over.
import { Vector3 } from 'three';

const G = 9.81, EVERY = 1.05;
const axis = new Vector3(), roof = new Vector3();
const TIPPED = .78;   // cosine of the lean below which the wheels no longer steer the car

// steer: -1 right .. 1 left, as the wheel. Returns the torque per kilogram, positive rolls to the right.
export function rockTorque(c, steer, dt) {
  const b = c.rigid;
  if (!b) return 0;
  const s = b.shove ||= { side: 0, t: 0, charge: 0 };
  const resting = b.up < TIPPED && (b.hullTouch || b.grounded) && Math.hypot(c.vx, c.vz) < 7;
  const side = Math.abs(steer) > .3 ? Math.sign(steer) : 0;
  if (!resting) { if (b.up > .95) s.charge = 0; s.side = 0; return 0; }
  s.charge = Math.max(0, s.charge - dt * .12);
  // a held key keeps throwing, once every EVERY seconds, but gains less than well-timed pushes from both sides
  if (side !== s.side || side && s.t > EVERY) {
    if (side) s.charge = Math.min(1, s.charge + (side !== s.side ? .34 : .26));
    s.side = side; s.t = 0;
  }
  if (!side) return 0;
  s.t += dt;
  // One push: quickly there, held for half a second, then he runs out of travel.
  const push = Math.min(1, s.t / .14) * (s.t < .55 ? 1 : Math.max(.3, 1 - (s.t - .55) * 1.6));
  let torque = -side * Math.min(1, Math.abs(steer)) * push * G * b.h * (.42 + .9 * s.charge);
  // Already coming up onto its wheels: a push the wrong way at that moment does not throw it back down,
  // and somebody tapping both keys as fast as he can still gets there.
  axis.set(0, 0, 1).applyQuaternion(b.q); roof.set(0, 1, 0).applyQuaternion(b.q);
  const rising = b.omega.z * roof.x - b.omega.x * roof.z, helps = (axis.z * roof.x - axis.x * roof.z) * torque;
  if (helps < 0 && b.up > -.3) torque *= b.up > .2 && rising > .25 ? .15 : 1 - .75 * s.charge;
  return torque;
}
