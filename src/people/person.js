// Everybody in the crowd starts from the same record, with the fields that most lives come to use already in it.
// Added one by one, in whatever order life brings them, they gave seven hundred people over two hundred hidden layouts,
// and the engine then looks every property up the slow way, sixty times a second. "Not set" is still undefined.
// A class rather than a literal: past 128 fields a literal becomes a dictionary, which is slower again.
const U = undefined;

class Person {
  constructor() {
    this.x = this.z = this.yaw = this.spd = .5;   // always given; fractional so the engine keeps them as floats
    this.y = this.act = this.timer = this.mode = this.look = this.zone = this.v = this.path = this.hp = U;
    this.ar = this.tpl = this.ph = this.s = this.gait = this.gait0 = this.head = this.idle = this.tempo = U;
    this.mind = this.seed = this.keep = this.envSeen = this.role = this.dressed = this.visualTpl = U;
    this.palette = this.appearance = this.rs = this.umb = this.umbO = this.coverO = this.simLag = this.simSlot = U;
    this.personality = this.flinch = this.seeCar = this.slim = this.safeX = this.safeZ = this.safeY = U;
    this.animSpeed = this.balance = this.escapeStuck = this.crossStuck = this.districtLayout = this.citizen = U;
    this.area = this.lx = this.lz = this.chat = this.busy = this.sidewalk = this.phase = this.jam = this.jamX = U;
    this.jamZ = this.jams = this.veer = this.tight = this.wallCheck = this.wayOut = this.spot = this.G = U;
    this.inShelter = this.shelter = this.chunk = this.fi = this.fidget = this.cityWalk = this.footward = U;
    this.shop = this.gesture = this.keeper = this.streetCrossing = this.crossing = this.didShop = this.astray = U;
    this.pass = this.sideT = this.floor = this.face = this.home = this.mate = this.av = this.vat = this.vt = U;
    this.poseTime = this.fixedSpot = this.ct = this.case = this.turned = this.spk = this.attention = U;
    this.lastServed = this.lead = this.side = this.companion = this.roomAt = this.room = this.listenAfter = U;
    this.escape = this.escapeRetry = this.deed = this.deedUntil = this.held = this.nextAct = this.kx = this.kz = U;
    this.fall = this.body = this.doPunch = this.pin = this.heavy = this.startle = this.away = this.leaving = U;
    this.v0 = this.stateKey = this.edged = this.edgedBy = this.thrown = this.owns = this.after = this.b = U;
    this.cd = this.d = this.dive = this.dodgeT = this.downT = this.dvx = this.dvz = this.exDriver = U;
    this.fallClip = this.fam = this.fightBack = this.films = this.footTo = this.footing = this.from = this.fs = U;
    this.ft = this.fx = this.fz = this.homeX = this.homeZ = this.hurry = this.nerve = this.phone = this.prayed = U;
    this.ran = this.roomCheck = this.sated = this.scene = this.scram = this.service = this.st = this.strayed = U;
    this.target = this.trip = this.tx = this.tz = this.uh = this.upT = this.wa = this.wary = this.wr = U;
  }
}

export const person = (seed) => Object.assign(new Person(), seed);
