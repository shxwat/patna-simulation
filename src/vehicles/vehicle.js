// Every vehicle in the traffic starts from the same record, with all the fields a drive can bring already in it.
// Added one by one, in whatever order the road brought them, three hundred vehicles ended up in over fifty hidden
// layouts. The engine can only take a fast path through four, and kept throwing its compiled code away and starting
// again. "Not set" is still undefined. A class rather than a literal: past 128 fields a literal becomes a dictionary.
const U = undefined;

class Vehicle {
  constructor() {
    // Numbers every vehicle is given at once. Fractional, so the engine keeps them as floats from the start.
    this.s = this.speed = this.des = this.x = this.z = this.y = this.pitch = this.yaw = this.lat = this.latOff = .5;
    this.cool = this.gap = this.respawn = this.skirt = this.skirtTo = this.skirtEnd = this.skirtAt = this.backT = .5;
    this.backAt = this.backLeft = this.refused = this.ringAt = this.wayAt = this.turnProgress = this.turnAside = .5;
    this.asideUntil = this.giveUntil = this.ph = this.wAmp = this.stillAt = this.stillX = this.stillZ = .5;
    this.yieldAt = this.yieldX = this.yieldZ = this.cornerAt = this.roomTimer = this.roomL = this.roomR = .5;
    this.turnLean = this.dive = this.rank = this.wait = this.stuck = this.ghost = this.filt = this.filtT = .5;
    this.steer = this.kp = this.accel = this.roll = this.rollRate = this.lateralG = this.distance = .5;
    this.simDt = this.simLag = this.wasX = this.wasY = this.wasZ = this.wasYaw = this.wasPitch = .5;
    this.wasRoll = this.wasRot = this.lift = .5;
    this.id = this.lane = this.skirtLane = this.roomLane = this.asideSide = this.filtSide = this.sig = 0;

    this.type = this.variant = this.dims = this.braking = this.active = this.indic = U;
    this.skirtFor = this.refusedBy = this.onward = this.onwardFrom = this.turnEdge = this.pers = this.latBase = U;
    this.boxed = this.passing = this.yieldTo = this.lastPass = this.cornerFor = this.leaving = this.filtFor = U;
    this.seats = this.rider = this.pillion = this.crew = this.plateId = this.wr = this.wrot = U;
    this.renderNear = this.renderFar = this.farScale = this.farLift = this.pcol = this.wasSet = this.wasFar = U;
    this.plan = this.change = this.pull = this.stopT = this.pyaw = this.bendTimer = this.bendLane = this.bendLimit = U;
    this.pullOut = this.pullFrom = this.cell = this.idx = this.lead = this.leadV = this.leadKind = U;
    this.laneLead = this.laneGap = this.laneDynamics = this.dyn = this.routeLane = this.trip = this.mind = U;
    this.ride = this.company = this.shellHalf = this.hazard = this.condition = this.damageLevel = this.plumeTime = U;
    this.wear = this.crush = this.panelHits = this.wreck = this.harmed = this.lampSig = this.down = U;
    this.jacked = this.taken = this.gone = this.vacant = this.interaction = this.rainStop = this.shelterApproach = U;
    this.fullSeats = this.passengers = this.vx = this.vz = U;
  }
}

export const vehicle = (seed) => Object.assign(new Vehicle(), seed);

// One that only stands at the roadside. Its numbers are often not set at all, and code asks for that, so it has a
// layout of its own; everything left out by the caller stays undefined.
class Parked {
  constructor() {
    this.x = this.y = this.z = this.yaw = this.speed = .5;
    this.variant = this.type = this.parked = this.dims = this.key = this.kerb = this.rl = this.col = this.pcol = U;
    this.obb = this.box = this.solid = this.gone = this.taken = this.vacant = this.locked = this.active = U;
    this.seats = this.lift = this.plateId = this.renderNear = this.renderFar = this.farScale = this.farLift = U;
    this.wr = this.wrot = this.wasFar = this.pitch = this.roll = this.steer = this.accel = this.distance = U;
    this.far = this.near = this.view = this.loc = this.row = this.dress = this.id = this.lampSig = this.hazard = U;
    this.condition = this.damageLevel = this.plumeTime = this.wear = this.crush = this.panelHits = U;
    this.vx = this.vz = this.wreck = this.harmed = this.down = this.shellHalf = this.obstacle = U;
  }
}

export const parkedVehicle = (seed) => Object.assign(new Parked(), seed);
