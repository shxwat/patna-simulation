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
  const loss = Math.min(100, (severity - 3) ** 1.42 * factor);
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
  c.health = Math.max(0, c.health - Math.max(0, loss - peak.loss));
  peak.loss = Math.max(loss, peak.loss);
  peak.injury = Math.max(injury, peak.injury);
  if (c.health <= 8 && !c.burnUntil) {
    c.health = 0;
    c.burnUntil = hit.t + 14;
  }
  return extra;
}

export function engineState(car, t) {
  const c = car.condition;
  if (!c || c.health > 55) return 'ok';
  if (c.health === 0) return c.burnUntil > t ? 'fire' : 'disabled';
  return c.health <= 25 ? 'heavy' : 'smoke';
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
