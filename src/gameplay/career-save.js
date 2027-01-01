import { garageIds, garageName } from '../vehicles/catalog.js';

// Only IDs are needed to carry older records across Act 1 upgrades.
// Importing the old route catalogue would also ship retired missions at startup.
const legacyIds = [
  'arrival',
  'welcome',
  'rush',
  'race',
  'escort',
  'medic',
  'rain',
  'chhath',
  'auto',
  'train',
  'king',
  'cab',
  'food',
  'patrol',
  'rescue',
  'watch',
  'detail',
  'help',
];
export const label = garageName;
export const saveKey = 'patna.career.v1';
export function fresh() {
  return {
    cash: 5000,
    rep: 0,
    chapter: 0,
    ride: 'Motorbike_03',
    owned: [...garageIds],
    tuned: [],
    home: false,
    fuel: 100,
    health: 100,
    run: null,
    records: {},
    cleanStreak: 0,
    bestStreak: 0,
  };
}
export function restore(raw) {
  const s = JSON.parse(raw);
  if (
    !s ||
    !Number.isInteger(s.chapter) ||
    s.chapter < 0 ||
    s.chapter > 10 ||
    ![s.cash, s.rep, s.fuel, s.health].every((n) => Number.isFinite(n) && n >= 0) ||
    s.fuel > 100 ||
    s.health > 100 ||
    !Array.isArray(s.owned) ||
    !s.owned.includes(s.ride) ||
    !s.owned.every((k) => garageIds.includes(k)) ||
    !Array.isArray(s.tuned) ||
    !s.tuned.every((k) => s.owned.includes(k))
  )
    return fresh();
  // The whole garage is free. Older saves only list the rides they paid for.
  s.owned = [...garageIds];
  // Optional fields extend v1 saves without invalidating an active checkpoint.
  const records = {};
  for (const id of legacyIds) {
    const row = s.records?.[id];
    if (
      row &&
      Number.isSafeInteger(row.wins) &&
      row.wins > 0 &&
      Number.isFinite(row.time) &&
      row.time >= 0 &&
      ['S', 'A', 'B', 'C'].includes(row.grade)
    )
      records[id] = row;
  }
  s.records = records;
  s.cleanStreak = Number.isSafeInteger(s.cleanStreak) && s.cleanStreak > 0 ? s.cleanStreak : 0;
  s.bestStreak = Math.max(s.cleanStreak, Number.isSafeInteger(s.bestStreak) ? s.bestStreak : 0);
  // A non-story run is opaque rollback data. Never offer it as an objective.
  const id = s.run?.id;
  const arrival = id === 'arrival';
  if (
    !legacyIds.includes(id) ||
    !Number.isInteger(s.run.i) ||
    s.run.i < 0 ||
    (arrival && s.run.i > 1) ||
    !Number.isFinite(s.run.left) ||
    s.run.left < 0 ||
    (arrival && s.run.left > 0)
  )
    s.run = null;
  if (s.run && arrival) {
    const r = s.run;
    if (!Number.isFinite(r.elapsed) || r.elapsed < 0) r.elapsed = 0;
    if (!Number.isSafeInteger(r.hits) || r.hits < 0) r.hits = 0;
    r.alerted = !!r.alerted;
  }
  for (const [owner, key] of [
    [s.run, 'pose'],
    [s, 'freePose'],
  ]) {
    const pose = owner?.[key];
    if (pose == null) continue;
    if (
      ![pose.x, pose.y, pose.z, pose.yaw].every(Number.isFinite) ||
      Math.abs(pose.x) > 30000 ||
      Math.abs(pose.z) > 30000 ||
      Math.abs(pose.y) > 200
    )
      delete owner[key];
  }
  const ride = s.freePose?.ride;
  if (ride != null && !(typeof ride.type === 'string' && typeof ride.variant === 'string' && Number.isSafeInteger(ride.plateId) &&
    (ride.paint === null || Number.isSafeInteger(ride.paint)) && [ride.x, ride.y, ride.z, ride.yaw, ride.health].every(Number.isFinite) &&
    Math.abs(ride.x) <= 30000 && Math.abs(ride.z) <= 30000 && Math.abs(ride.y) <= 200 && ride.health > 0 && ride.health <= 100))
    delete s.freePose.ride;
  return s;
}
