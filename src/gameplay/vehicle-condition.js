import { FIRE, specFor } from '../vehicles/vehicle-specs.js';

// Per-vehicle condition is independent of panel deformation and player HP.
// PhysicsEvents pools contacts. Consume values immediately and retain only
// the peak within the same impact, including a later, stronger solver hit.
export function recordImpact(car, hit) {
  const first = hit.a === car;
  const dv = first ? hit.dvA : hit.dvB;
  if ((!first && hit.b !== car) || !(dv > 3 && hit.energy > 0 && hit.closing > 3)) return 0;
  const front = (hit.point.x - car.x) * Math.sin(car.yaw) + (hit.point.z - car.z) * Math.cos(car.yaw);
  const severity = Math.min(hit.closing, dv);
  const lateral = hit.normal ? Math.abs(hit.normal.x * Math.cos(car.yaw) - hit.normal.z * Math.sin(car.yaw)) : 0;
  const side = lateral > 0.68 && Math.abs(front) < car.dims.L * 0.32;
  const exposed = car.type === 'bike' || car.type === 'auto';
  // A rear tap should not take out a front engine. Severe impacts still
  // damage the running gear even away from the engine compartment.
  const engineEnd = car.type === 'auto' ? -front : front;
  const factor = engineEnd > car.dims.L * 0.18 ? 0.75 : side ? 0.32 : 0.19;
  // dvA and dvB already carry the two masses: a truck hands most of the blow to the hatchback.
  // The shell decides how much of what is left gets past the crumple zone.
  const spec = specFor(car.type, car.variant);
  // Past about 65 km/h the crumple zone is used up and the engine itself takes the rest.
  const beyond = 1 + Math.max(0, severity - 18) / 18;
  const loss = Math.min(100, (severity - 3) ** 1.42 * factor * spec.shell * beyond);
  const threshold = exposed ? 4 : side ? 5.5 : 7;
  const injury = Math.max(0, severity - threshold) ** 1.45 * (exposed ? 1.25 : side ? 1 : 0.78);
  const c = (car.condition ??= { health: 100, burnUntil: 0 });
  // A pile-up has multiple independent impacts in the same tick. Track
  // peaks per participant and episode without retaining vehicles in saves.
  const peaks = hit.episode ? (hit.episode.peaks ??= new WeakMap()) : null;
  let peak = peaks?.get(c);
  if (!peak) {
    if (peaks) {
      peak = { loss: 0, injury: 0 };
      peaks.set(c, peak);
    } else {
      if (!c.recent || hit.t - c.recent.t >= 0.25) c.recent = { t: hit.t, loss: 0, injury: 0 };
      peak = c.recent;
    }
  }
  const extra = Math.max(0, injury - peak.injury);
  wear(car, Math.max(0, loss - peak.loss), hit.t);
  peak.loss = Math.max(loss, peak.loss);
  peak.injury = Math.max(injury, peak.injury);
  return extra;
}

// Takes engine health off and lights the car once it is down to what its fuel stands.
export function wear(car, loss, t) {
  const c = (car.condition ??= { health: 100, burnUntil: 0 });
  c.health = Math.max(0, c.health - loss);
  const fire = FIRE[specFor(car.type, car.variant).fuel];
  if (c.health > fire.at || c.burnUntil) return;
  c.health = 0;
  c.burnUntil = t + fire.burn;
}

// A car left on its roof: oil and fuel run over the hot engine. A moment's grace, then smoke, and fire a few
// seconds later. Put back on its wheels in time it only keeps the damage. Returns true while it is getting worse.
const GRACE = 1.3, LEAK = 17;   // seconds, engine health per second
export function leak(car, dt, t) {
  const b = car.rigid;
  const over = b && b.up < -.4 && b.airTime < .4 && !car.condition?.burnUntil;
  if (!over) { if (b) b.over = 0; return false; }
  b.over = (b.over || 0) + dt;
  if (b.over < GRACE) return false;
  wear(car, LEAK * dt, t);
  return true;
}

// Once, when a fire has burnt its time: the tank goes. Returns the strength of the blast.
export function burst(car, t) {
  const c = car.condition;
  if (!c?.burnUntil || c.blown || c.burnUntil > t) return 0;
  c.blown = true;
  // Burnt out while nobody was near (a remembered car streaming back in): the wreck is already cold.
  if (t - c.burnUntil > 2) return 0;
  return FIRE[specFor(car.type, car.variant).fuel].blast;
}

export function engineState(car, t) {
  const c = car.condition;
  if (!c || c.health > 55) return 'ok';
  if (c.health === 0) return c.burnUntil > t ? 'fire' : 'disabled';
  return c.health <= 25 ? 'heavy' : 'smoke';
}

// Flames on it: the engine fire, then the wreck for as long as it burns after the tank has gone (emitCondition).
export const ABLAZE = 22;   // seconds
export function ablaze(car, t) {
  const c = car.condition;
  return engineState(car, t) === 'fire' || !!(c?.blown && c.burnUntil && t - c.burnUntil < ABLAZE);
}

export function inRepairBay(car, bay) {
  if (!bay || Math.abs(car.y - bay.y) > 1.6) return false;
  const x = car.x - bay.x,
    z = car.z - bay.z;
  return (
    Math.abs(x * Math.cos(bay.yaw) - z * Math.sin(bay.yaw)) < 1.7 &&
    Math.abs(x * Math.sin(bay.yaw) + z * Math.cos(bay.yaw)) < 3.2
  );
}
