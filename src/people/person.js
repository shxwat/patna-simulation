// Everybody in the crowd starts from the same record, with the fields that most lives come to use already in it.
// Added one by one, in whatever order life brings them, they gave seven hundred people over two hundred hidden layouts,
// and the engine then looks every property up the slow way, sixty times a second. "Not set" is still undefined.
// Keep it under 128 fields: past that the engine stores the whole record as a dictionary, which is slower again.
const U = undefined;
const blank = () => ({
  x: .5, z: .5, yaw: .5, spd: .5,   // always given; fractional so the engine keeps them as floats
  y: U,
  act: U, timer: U, mode: U, look: U, zone: U, v: U, path: U, hp: U, ar: U, tpl: U, ph: U, s: U, gait: U, gait0: U,
  head: U, idle: U, tempo: U, mind: U, seed: U, keep: U, envSeen: U, role: U, dressed: U, visualTpl: U, palette: U,
  appearance: U, rs: U, umb: U, umbO: U, coverO: U, simLag: U, simSlot: U, personality: U, flinch: U, seeCar: U,
  slim: U, safeX: U, safeZ: U, safeY: U, animSpeed: U, balance: U, escapeStuck: U, crossStuck: U, districtLayout: U,
  citizen: U, area: U, lx: U, lz: U, chat: U, busy: U, sidewalk: U, phase: U, jam: U, jamX: U, jamZ: U, jams: U, veer: U, tight: U,
  wallCheck: U, wayOut: U, spot: U, G: U, inShelter: U, shelter: U, chunk: U, fi: U, fidget: U, cityWalk: U,
  footward: U, shop: U, gesture: U, keeper: U, streetCrossing: U, crossing: U, didShop: U, astray: U, pass: U,
  sideT: U, floor: U, face: U, home: U, mate: U, av: U, vat: U, vt: U, poseTime: U, fixedSpot: U, ct: U, case: U,
  turned: U, spk: U, attention: U, lastServed: U, lead: U, side: U, companion: U, roomAt: U, room: U, listenAfter: U,
  escape: U, escapeRetry: U, deed: U, deedUntil: U, held: U, nextAct: U, kx: U, kz: U, fall: U, body: U, doPunch: U,
  pin: U, heavy: U, startle: U, away: U, leaving: U, v0: U, stateKey: U, edged: U, edgedBy: U, thrown: U, owns: U,
});

export const person = (seed) => Object.assign(blank(), seed);
