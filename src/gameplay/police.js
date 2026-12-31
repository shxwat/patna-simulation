import * as THREE from 'three';
import { circleOBB } from '../core/collision.js';
import { fitAmbulance } from '../vehicles/ambulance.js';
import { PlayerVehicle } from './player.js';
import { occupants, seatedPerson } from '../core/assets.js';
import { signTexture } from '../core/tex.js';

const wrecked = (v) => !!(v.dead || v.condition?.health === 0);
// Metres left in front: enough to turn out past a wreck or a patrol that has stopped for one.
const berth = (v) => wrecked(v) ? 7.5 : v.service && (v.speed || 0) < .6 ? 5.5 : 2.2;
const UNITS = [0, 1, 2, 2, 3, 4];
const REASONS = {
  checkpoint: 'Checkpoint damage', speeding: 'Checkpoint speeding', collision: 'Dangerous collision',
  vehicle: 'Vehicle theft', patrol: 'Patrol collision', pedestrian: 'Pedestrian hit', fight: 'Assault',
  blast: 'Explosion', pursuit: 'Prolonged pursuit', red: 'Red light violation',
};
const STOP_SECONDS = 3.8;
// A patrol parked at the end of its road sends the officer this far on foot.
const DISMOUNT = 14, DISMOUNT_PARKED = 40;
// How far an officer on foot follows a runner before giving up, and how far off a crime is seen by one.
const FOOT_CHASE = 48, EYES = 36;
// A patrol that is called off, or wrecked, stays in the street until nobody can see it go: this far off and out of view.
const UNSEEN = 130, FLEET = 9;
const LABELS = ['', 'Dispatch', 'Pursuit', 'Pursuit', 'Priority pursuit', 'Priority pursuit'];

// One patrol car or ambulance. All its fields are named, so that sending one out does not change its layout.
class Patrol {
  speed = .5; distance = .5; service; type; variant; model; seat; lights; pcol; dims; v; active;
  accel; ahead; arrival; backAt; backLeft; backT; blocked; braking; checkAt; condition; crew; crush; damageLevel;
  dead; exit; failure; followAt; followSpeed; gap; goal; halt; hazard; home; job; jobId; lane; lead; leadKind;
  leadV; lost; medical; mind; onScene; open; panelHits; passed; passing; path; patrol; person; phase; pitch;
  plan; playerChase; plumeTime; progress; reachable; refused; refusedBy; remote; retryAt; routeAt; s; skirt;
  slide; stalled; steer; stillAt; stillX; stillZ; stuck; surveyAt; until; vx; vz; waiting; wayAt; wear; wreck; x;
  y; yaw; yawRate; yieldAt; yieldTo; yieldX; yieldZ; z; afar; bar;
}

export class Police {
  constructor(scene, traffic, world) {
    this.world = world;
    this.scene = scene;
    this.traffic = traffic;
    this.units = [];
    this.grid = new Map();
    this.pathIndex = this.pathPoint = 0;
    this.neighbours = [];
    this.obstacles = [];
    this.peak = 0;
    this.events = new Map();
    this.level = 0;
    this.time = 0;
    this.charge = 0;
    this.status = '';
    this.releaseAt = 0;
    this.active = [];
    this.leaving = [];   // off the chase, still on the road: driving away, or burnt out where they stopped
    this.fleet = [];
    traffic.patrols = this.active;
    for (const jeep of world?.parked || []) if (jeep.checkpointJeep && jeep.model) {
      this.markBolero(jeep.model);
      jeep.seat = this.seatDriver(jeep.model, true);
    }
    this.reason = '';
    this.chaseTime = 0;
  }

  // Every patrol standing or moving in the street.
  get cars() {
    this.fleet.length = 0;
    for (const u of this.active) this.fleet.push(u);
    for (const u of this.leaving) this.fleet.push(u);
    return this.fleet;
  }
  get detained() { return this.time < this.releaseAt; }
  get searchSeconds() { return 8 + 2 * this.level; }

  get progress() {
    if (this.status === 'Police stop' && this.arrest && (!this.citation || this.arrest.source)) return null;
    if (this.status === 'Police stop') return this.hold / STOP_SECONDS;
    if (this.status === 'Searching') return this.charge / this.searchSeconds;
    return null;
  }

  // An unassigned city patrol can take the call itself. Keep the same
  // driver, path and model, and let only one controller move it per tick.
  patrolImpact(unit, closing) {
    if (this.detained || closing < 1.2) return;
    this.report('patrol', closing >= 8 ? 3 : closing >= 3 ? 2 : 1);
    if (unit.checkpointJeep) this.alertPost = unit;
    if (unit.service !== 'patrol' || unit.playerChase || !unit.active ||
        unit.job || unit.person || unit.progress || !unit.path || unit.condition?.health === 0) return;
    unit.playerChase = true;
    unit.stuck = unit.halt = 0;
    unit.accel = Math.min(0, unit.accel || 0);
    this.active.push(unit);
  }

  report(reason, minimum = 1) {
    if (this.detained || (this.events.get(reason) ?? -Infinity) > this.time) return;
    this.events.set(reason, this.time + (reason === 'checkpoint' ? 5 : 2.3));
    const before = this.level;
    this.level = Math.min(5, Math.max(minimum, this.level + 1));
    this.peak = Math.max(this.peak, this.level);
    this.reason = REASONS[reason] || 'Police alert';
    this.chaseTime = 0;
    this.lastReport = this.time;
    this.charge = 0;
    this.hold = 0;
    this.citation = !before && this.level === 1 && (reason === 'speeding' || reason === 'red');
    if (this.peak>=3 || reason==='patrol') this.arrest?.preload();
    if (!before) this.nextDispatch = this.time + 1.4;
    this.status = LABELS[this.level];
  }

  officerSees(at) {
    const near = (o) => Math.abs(o.y - at.y) < 1.6 && Math.hypot(o.x - at.x, o.z - at.z) < EYES && this.canReach(o, at);
    for (const u of this.active) if (near(u)) return true;
    for (const u of this.traffic.living?.dispatch.pool || []) if (u.active && !u.medical && near(u)) return true;
    for (const post of this.world?.cityPosts || []) {
      const p = post.agent;
      if (p && !p.away && p.hp > 0 && p.mode === 'stand' && near(p)) return true;
    }
    return false;
  }

  // Something done on foot in the street. An officer who sees it acts at once. Otherwise somebody who saw it has
  // to ring the control room, which takes them a few seconds, and with nobody about there is no complaint.
  complaint(reason, at, minimum = 1) {
    if (this.detained) return;
    if (this.level || this.officerSees(at)) { this.report(reason, minimum); return; }
    const call = this.call;
    if (call) { call.minimum = Math.max(call.minimum, minimum); call.at = Math.min(call.at, this.time + 2.5); return; }
    const caller = this.witness(at);
    if (caller) this.call = { reason, minimum, x: at.x, y: at.y, z: at.z, caller, at: this.time + 5 + 3 * caller.ph };
  }

  witness(at) {
    let best = null, least = 26;
    for (const p of this.traffic.people?.() || []) {
      if (p.mode === 'down' || p.mode === 'getup' || p.mode === 'fight' || p.away || p.service || p.hp <= 0 || Math.abs(p.y - at.y) > 2) continue;
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      // Someone a few steps off, rather than the person it is happening to.
      if (d > 1.8 && d < least) { best = p; least = d; }
    }
    return best;
  }

  ring() {
    const call = this.call, p = call.caller, street = this.traffic.living?.crowd.street;
    if (p.mode === 'down' || p.hp <= 0 || p.away) {
      // They never got through. Someone else has to.
      call.caller = this.witness(call);
      if (!call.caller) this.call = null; else call.at = this.time + 4;
      return;
    }
    if (!call.dialled && p.mode === 'stand' && call.at - this.time < 3.5) {
      call.dialled = true;
      p.act = 'phoneI'; p.nextAct = (street?.t || 0) + 6;
      street?.say(p, 'police', .8, true);
    }
    if (this.time < call.at) return;
    this.call = null;
    this.report(call.reason, call.minimum);
  }

  // Build in bounded slices while driving. Even an immediate alert has
  // the dispatch delay to prepare. Never retain a recycled residential lane.
  indexRoutes(limit) {
    const paths = this.traffic.paths;
    while (this.pathIndex < paths.length) {
      const path = paths[this.pathIndex];
      if (!path.residential && !path.bikesOnly) {
        const step = Math.max(1, Math.round(10 / path.spacing));
        for (let i = this.pathPoint; i < path.n; i += step) {
          const key = Math.floor(path.x[i] / 96) * 65536 + Math.floor(path.z[i] / 96);
          let cell = this.grid.get(key);
          if (!cell) this.grid.set(key, cell = []);
          cell.push(path, i);
          if (--limit === 0) { this.pathPoint = i + step; return; }
        }
      }
      this.pathIndex++;
      this.pathPoint = 0;
    }
  }

  closestRoute(target, yaw) {
    let best = null, score = 88 ** 2;
    const cx = Math.floor(target.x / 96), cz = Math.floor(target.z / 96);
    for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) {
      const cell = this.grid.get(x * 65536 + z);
      if (!cell) continue;
      for (let k = 0; k < cell.length; k += 2) {
        const path = cell[k], i = cell[k+1];
        if (path.open && (i * path.spacing < 58 || i * path.spacing > path.len - 2)) continue;
        if (Math.abs((path.y?.[i] ?? 0) - target.y) > 3.8) continue;
        const d = (path.x[i]-target.x)**2 + (path.z[i]-target.z)**2;
        if (d >= score) continue;
        const facing = yaw === undefined ? 0 : (1-Math.cos(yaw-path.yaw[i]))*90;
        if (d + facing >= score) continue;
        score = d + facing;
        best = { path, s:i * path.spacing };
      }
    }
    if (best) best.s = best.path.nearest(target.x,target.z,best.s);
    return best;
  }

  // The shared graphics belong to the police fleet. A loan vehicle only
  // borrows its two plaques for the shift, including on animated doors.
  markBolero(model) {
    const {W,H,L} = model.dims;
    const map = this.livery ||= signTexture(['नगर पुलिस','CITY POLICE'],{
      w:512,h:208,bg:'#13345c',font:i=>i?'bold 66px Arial':'bold 66px "Kohinoor Devanagari","Noto Sans Devanagari",Arial'
    });
    const doorLabel = this.doorLabel ||= new THREE.MeshStandardMaterial({map,roughness:.66,polygonOffset:true,polygonOffsetFactor:-1});
    const labels = [];
    model.group.updateMatrixWorld(true);
    for (const side of [-1,1]) {
      // Raycast the door panel so the decal follows each side of the actual Bolero shell.

      const z = .12*L, y = H*.5;
      const origin = model.body.localToWorld(new THREE.Vector3(side*W,y,z));
      const dir = new THREE.Vector3(-side,0,0).transformDirection(model.body.matrixWorld);
      const ray = new THREE.Raycaster(origin,dir,0,W*1.15);
      const surface = ray.intersectObject(model.model,true).find(hit=>hit.object.material && !hit.object.material.transparent &&
        Math.abs(hit.face?.normal.x ?? 0) > .52);
      if (!surface) continue;
      const plaque = new THREE.Mesh(this.labelPlane ||= new THREE.PlaneGeometry(.67,.27),doorLabel);
      plaque.rotation.y = side*Math.PI/2;
      plaque.name = 'Police door';
      plaque.position.set(model.body.worldToLocal(surface.point).x + side*.025,y,z);
      model.body.add(plaque);
      model.doors.get(side)?.pivot.attach(plaque);
      labels.push(plaque);
    }
    return labels;
  }

  seatDriver(model, uniform = false) {
    const driver = occupants(model.variant,model.type,model.dims,this.units.length)[0];
    const seat = driver && new THREE.Group();
    if (driver) {
      seat.position.set(driver.x,driver.y,driver.z); seat.scale.setScalar(driver.scale);
      for (const mesh of seatedPerson(uniform ? 'police' : driver.who,'drive')) seat.add(mesh.clone());
      model.body.add(seat);
    }
    return seat;
  }

  // A full car: driver, front passenger and two behind. party picks who they are (0, 1, 2 …).
  seatParty(model, party = 0) {
    return occupants(model.variant,model.type,model.dims,party * 5 + 2).map(person => {
      const seat = new THREE.Group();
      seat.position.set(person.x,person.y,person.z); seat.scale.setScalar(person.scale);
      for (const mesh of seatedPerson(person.who,person.driver ? 'drive' : 'sitC')) seat.add(mesh.clone());
      model.body.add(seat);
      return seat;
    });
  }

  createUnit(service='player') {
    const pcol = new THREE.Color(0xe3e6e6);
    const medical = service === 'medical';
    const model = new PlayerVehicle(this.scene,'suv',medical ? 'Innova' : 'Bolero',{ traffic:true, patrol:true, detailed:false, paint:pcol });
    const { W,H,L } = model.dims;
    const mount = new THREE.Mesh(new THREE.BoxGeometry(W*.66,.075,.24),new THREE.MeshStandardMaterial({color:0x161c21,roughness:.46}));
    mount.position.set(0,H+.035,-L*.14);   // resting on the roof skin, between the rails of the carrier
    const lights = [];
    const lamp = new THREE.BoxGeometry(W*.265,.115,.192);
    for (const [side,color] of [[-1,0xf71a28],[1,0x2558ff]]) {
      const mat = new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.15,roughness:.26});
      const mesh = new THREE.Mesh(lamp,mat);
      mesh.position.set(side*W*.162,.095,0); mount.add(mesh); lights.push(mat);
    }
    model.body.add(mount);
    if (medical) {
      fitAmbulance(model);
      mount.position.set(0,2.055,-.32);
    } else this.markBolero(model);
    const seat = this.seatDriver(model, !medical);
    model.group.visible = false;
    const unit = Object.assign(new Patrol(), { service, type: model.type, variant: model.variant, model, seat, lights, bar: mount, pcol, dims:model.dims, speed:0, v:{}, active:false, distance:0 });
    if (service==='player') this.units.push(unit);
    return unit;
  }

  dispatch(route, solids, camera, focus) {
    const path = route.path;
    // Whoever was just called off and is still close takes the call before a new car is sent.
    const again = this.leaving.find(u => !u.dead && Math.hypot(u.x-focus.x,u.z-focus.z) < 200);
    if (again) {
      this.leaving.splice(this.leaving.indexOf(again),1);
      again.stuck = again.halt = 0; again.open = false; again.surveyAt = 0;
      this.active.push(again);
      return;
    }
    if (path.residential || path.bikesOnly) return;
    const order = this.active.length;
    for (const distance of [105+order*32, 145+order*28, 185+order*26]) {
      const s = path.wrap(route.s-distance);
      if (path.open && route.s-s < 58) continue;
      const pose = path.sample(s,{});
      const dims = this.units[0]?.dims ?? {W:1.85,L:4.35,H:1.96};
      if (Math.hypot(pose.x-focus.x,pose.z-focus.z)<63 || this.traffic.inView({...pose,dims}) &&
          Math.hypot(pose.x-camera.position.x,pose.z-camera.position.z)<88) continue;
      if (!this.traffic.roomAt({...pose,dims},[...solids,...this.cars],2)) continue;
      const unit = this.units.find(u=>!u.active) ?? (this.units.length < FLEET ? this.createUnit() : null);
      if (!unit) return;
      Object.assign(unit,pose,{slide:null,blocked:0,passed:0,path,s,active:true,speed:13,distance:0,accel:0,braking:false,steer:0,stuck:0,halt:0,open:false,surveyAt:0});
      unit.model.group.visible = true;
      this.active.push(unit);
      return;
    }
  }

  // Ends a patrol's part in the chase. One that can be seen does not vanish: it drives on, or lies there wrecked.
  retire(unit) {
    this.active.splice(this.active.indexOf(unit),1);
    const seen = this.traffic.inView(unit);
    if (unit.service==='patrol' && !unit.dead && !unit.slide && seen && this.arrest?.source!==unit) { unit.playerChase = false; return; }   // back to its city round
    if (seen || unit.dead) this.leaving.push(unit); else this.hide(unit);
  }

  hide(unit) {
    if (this.arrest?.source===unit) this.arrest.reset();
    unit.playerChase = false;
    unit.active = unit.dead = false; unit.model.group.visible = false; unit.speed = 0;
    unit.slide = null;
    this.traffic.smoking?.delete(unit);
    if (unit.condition) { this.mend?.(unit); unit.condition = null; }
    if (unit.seat) unit.seat.visible = true;
  }

  // Calls that are over and patrols that are finished, every tick, wanted or not.
  seeOff(dt, focus, solids) {
    for (let i=0; i<this.leaving.length; i++) {
      const u = this.leaving[i], d = Math.hypot(focus.x-u.x,focus.z-u.z);
      if (d > 420 || d > UNSEEN && !this.traffic.inView(u)) { this.leaving.splice(i--,1); this.hide(u); continue; }
      const block = this.obstacles;
      block.length = 0;
      for (const o of solids) block.push(o);
      for (const o of this.active) block.push(o);
      for (const o of this.leaving) if (o !== u) block.push(o);
      if (focus.dims && !block.includes(focus)) block.push(focus);
      let target = 0;
      // Not without its officer, who is still on the way back to it.
      if (!u.dead && this.arrest?.source!==u) {
        const left = u.path.open ? u.path.len-4-u.s : Infinity;
        target = this.clearSpeed(u, Math.min(u.path.straight(u.s) ? 12 : 8.5, Math.sqrt(8*Math.max(0,left))), block);
        if (d > 7) this.goRound(u, dt, block);
      }
      this.roll(u, target, dt, block);
      this.traffic.showUnit(u);
      const blown = u.condition?.blown;
      if (blown && u.seat) u.seat.visible = false;
      for (const light of u.lights) light.emissiveIntensity = blown ? 0 : .15;
    }
  }

  // How fast a patrol may go for what stands ahead of it.
  clearSpeed(u, target, block) {
    // While it is crossing over, what counts is the lane it is going to. roll() still keeps it off the wreck.
    const at = u.slide ? u.path.sample(u.s,this.lane ||= {}) : u;
    const fx = Math.sin(at.yaw), fz = Math.cos(at.yaw);
    const nearby = this.traffic.near(u.x,u.z,42,this.neighbours);
    u.ahead = null;
    for (let j=0; j<block.length+nearby.length; j++) {
      const v = j < block.length ? block[j] : nearby[j-block.length];
      if (v===u || Math.abs(v.y-u.y)>1.85) continue;
      const x = v.x-at.x, z = v.z-at.z, ahead = x*fx+z*fz;
      const w = v.dims?.W ?? 1, l = v.dims?.L ?? 1;
      const joins = v.slide && v.path===u.path;   // coming across into this lane: leave it the room
      if (ahead<=0 || ahead>40 || !joins && Math.abs(x*fz-z*fx)>(w+u.dims.W)*.52) continue;
      const safe = Math.sqrt(8*Math.max(0,ahead-(l+u.dims.L)*.5-berth(v)));
      if (safe < target) { target = safe; u.ahead = v; }
    }
    return target;
  }

  // Held up behind something that does not move, a burnt-out patrol above all: over into the lane alongside.
  goRound(u, dt, block) {
    const v = u.ahead;
    if (v && wrecked(v) && (v.speed || 0) < 3) u.blocked = 1;   // no waiting behind a burning car
    else u.blocked = v && !v.driven && (v.speed || 0) < .6 && u.speed < 4 ? (u.blocked || 0) + dt : 0;
    if (u.blocked < .7 || u.slide || this.time < (u.passed || 0)) return false;
    const beside = this.lanesBeside(u);
    for (const lane of beside) {
      const pose = lane.path.sample(lane.s,{}), ahead = lane.path.sample(lane.path.wrap(lane.s+7),{});
      pose.dims = ahead.dims = u.dims;
      if (!this.traffic.roomAt(pose,block,.6) || !this.traffic.roomAt(ahead,block,.6)) continue;
      // Too close behind it to turn out at once: a little back first. Too fast: brake, and ask again.
      const gap = Math.hypot(v.x-u.x,v.z-u.z)-((v.dims?.L ?? 1)+u.dims.L)*.5, len = THREE.MathUtils.clamp(gap*1.15,6.5,Math.max(8.5,u.speed*1.7));
      if (gap < u.speed*1.1) return false;
      u.slide = { x: u.x-pose.x, z: u.z-pose.z, u: 0, len, held: 0, back: Math.max(0,4.6-gap) };
      u.path = lane.path; u.s = lane.s;
      u.blocked = 0; u.passed = this.time + 4;
      return true;
    }
    u.passed = this.time + .5;
    return false;
  }

  lanesBeside(u) {
    const found = [], cx = Math.floor(u.x/96), cz = Math.floor(u.z/96), done = new Set([u.path]);
    for (let x=cx-1; x<=cx+1; x++) for (let z=cz-1; z<=cz+1; z++) {
      const cell = this.grid.get(x*65536+z);
      for (let k=0; cell && k<cell.length; k+=2) {
        const path = cell[k], i = cell[k+1];
        if (done.has(path) || Math.abs(path.x[i]-u.x)>9 || Math.abs(path.z[i]-u.z)>9 || Math.cos(path.yaw[i]-u.yaw)<.94) continue;
        done.add(path);
        const s = path.nearest(u.x,u.z,i*path.spacing), at = path.sample(s,{}), off = Math.hypot(at.x-u.x,at.z-u.z);
        if (Math.abs(at.y-u.y)<1.2 && off>1.8 && off<5.2 && !(path.open && s>path.len-20)) found.push({path,s,off});
      }
    }
    return found.sort((a,b) => a.off-b.off);
  }

  // One step along the lane. A change of lane is a slide across that dies away with the distance driven.
  roll(u, target, dt, block) {
    const oldSpeed=u.speed, desired=THREE.MathUtils.clamp((target-u.speed)*1.9,-8,4.5);
    u.accel += THREE.MathUtils.clamp(desired-u.accel,-22*dt,16*dt);
    u.speed = Math.max(0,u.speed+u.accel*dt);
    const step = (oldSpeed+u.speed)*.5*dt, s = u.path.wrap(u.s+step);
    const pose = u.path.sample(s,u.v);
    pose.dims = u.dims;
    const slide = u.slide;
    if (slide && this.backOff(u, dt, block)) return;
    let k = 0;
    if (slide) {
      k = Math.min(1,slide.u+step/slide.len);
      const rest = 1-k*k*(3-2*k), lean = 6*k*(1-k)/slide.len;   // how much is left to cross, and how fast it closes per metre
      pose.x += slide.x*rest; pose.z += slide.z*rest;
      const side = slide.x*Math.cos(pose.yaw)-slide.z*Math.sin(pose.yaw);
      pose.yaw += Math.atan(-side*lean);
    }
    if (this.freeStep(u,pose,block)) {
      u.distance += Math.hypot(pose.x-u.x,pose.z-u.z);
      const turn = Math.atan2(Math.sin(pose.yaw-u.yaw),Math.cos(pose.yaw-u.yaw));
      u.steer = THREE.MathUtils.lerp(u.steer??0,Math.atan2(turn*u.dims.L*.65,Math.max(.07,u.speed*dt)),1-Math.exp(-8*dt));
      Object.assign(u,pose); u.s = s;
      if (slide) { slide.u = k; slide.held = 0; if (k >= 1) u.slide = null; }
    } else { u.speed=0; u.accel=0; if (slide) slide.held += dt; }
    u.braking = u.speed < oldSpeed-.045 || target < 1;
  }

  // Room for a step. Whoever is behind and being left behind does not hold a car that is pulling out.
  freeStep(u, pose, block) {
    if (this.traffic.roomAt(pose,block,.06,true)) return true;
    if (!u.slide) return false;
    const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw);
    const left = (o) => (o.x-u.x)*fx+(o.z-u.z)*fz < -1.5 && Math.hypot(o.x-pose.x,o.z-pose.z) > Math.hypot(o.x-u.x,o.z-u.z);
    return !(this.traffic.blocker && !left(this.traffic.blocker)) && this.traffic.roomAt(pose,block.filter(o => !left(o)),.06,true);
  }

  // Halfway across with its nose against something: straight back a few metres, then across again.
  backOff(u, dt, block) {
    const slide = u.slide;
    if (slide.held > .8 && !slide.back) { slide.back = 4.5; slide.held = 0; }
    if (!slide.back) return false;
    const step = Math.min(slide.back,1.9*dt), pose = u.v;
    Object.assign(pose,{x:u.x-Math.sin(u.yaw)*step,z:u.z-Math.cos(u.yaw)*step,y:u.y,yaw:u.yaw+Math.PI,dims:u.dims});
    const clear = this.traffic.roomAt(pose,block,.15,true);
    if (clear) {
      u.x = pose.x; u.z = pose.z; u.distance -= step; slide.back -= step;
    }
    u.speed = u.accel = 0; u.braking = true; u.steer = 0;
    if (clear && slide.back > .01) return true;
    // From here the way across starts again, over the whole distance left.
    const s = u.path.nearest(u.x,u.z,u.s), at = u.path.sample(s,{});
    u.s = s; slide.x = u.x-at.x; slide.z = u.z-at.z; slide.u = slide.back = slide.held = 0; slide.len = 6.5;
    return true;
  }

  checkDriving(car, sites, limit) {
    this.approach = null;
    if (this.lastSite && (Math.abs(car.y-this.lastSite.y)>2.5 || Math.hypot(car.x-this.lastSite.x,car.z-this.lastSite.z)>36)) this.lastSite=null;
    for (const site of sites || []) {
      const dx = site.x - car.x, dz = site.z - car.z;
      const ahead = dx * site.tx + dz * site.tz;
      if (ahead < -8 || ahead > (site.city ? 65 : 105) || Math.abs(dx * site.nx + dz * site.nz) > (site.half ?? 4.1) ||
          Math.abs(site.y - car.y) > 2.5) continue;
      if (Math.cos(car.yaw - Math.atan2(site.tx, site.tz)) < .55) continue;
      if (site.city && this.world?.streetCls(car.x,car.z,0)<0) continue;
      this.approach = site;
      this.approachDistance=Math.max(0,Math.round(ahead/5)*5);
      if (ahead <= 2 && this.lastSite !== site) {
        this.lastSite = site;
        if (car.speed * 3.6 > limit + 5) this.report('speeding');
      }
      return;
    }
  }

  // Only a streamed, standing officer can stop the player. Check the short
  // segment against solid scenery so a wall or flyover separates the actors.
  canReach(from,to) {
    if(Math.abs(from.y-to.y)>1.6) return false;
    if(!this.world) return true;
    const n=Math.ceil(Math.hypot(from.x-to.x,from.z-to.z)/.8);
    for(let i=1;i<n;i++) {
      const x=from.x+(to.x-from.x)*i/n,z=from.z+(to.z-from.z)*i/n;
      if(this.world.bounds?.(x,z,.18,true,x,from.y) ||
        this.world.near?.(z).some(o=>circleOBB(x,z,.18,o,undefined,from.y))) return false;
    }
    return true;
  }

  // A patrol cannot leave the road. Once it has stood still there, its officer covers more ground,
  // and a suspect that officer cannot get to is out of contact. The long sight test runs four times a second.
  survey(unit, focus, dt) {
    unit.halt = unit.speed < .5 ? (unit.halt || 0) + dt : 0;
    if (unit.halt < 2) { unit.open = false; unit.surveyAt = 0; return; }
    if (this.time < unit.surveyAt) return;
    unit.surveyAt = this.time + .25;
    unit.open = Math.hypot(focus.x-unit.x, focus.z-unit.z) < DISMOUNT_PARKED && this.canReach(unit, focus);
  }

  inReach(unit, focus, d) {
    return d < DISMOUNT ? this.canReach(unit, focus) : unit.open && d < DISMOUNT_PARKED;
  }

  update(dt, focus, carMode, solids, camera) {
    this.time += dt;
    if (this.call) this.ring();
    if (this.pathIndex < this.traffic.paths.length) this.indexRoutes(this.level ? 1600 : 500);
    if (this.leaving.length) this.seeOff(dt, focus, solids);
    if (!this.level) {
      if (!this.detained && this.status) this.clear();
      if (!this.detained) this.callBack(dt, focus);
      return null;
    }
    if (this.time < this.nextDispatch && !this.active.length) this.route = null;
    else if (!this.routeAt || this.time >= this.routeAt) {
      this.route = this.closestRoute(focus,carMode && focus.speed>2 ? focus.yaw : undefined);
      this.routeAt = this.time + .45;
    }
    const route = this.route;
    const wanted = UNITS[this.level];
    if (route && this.time >= this.nextDispatch && this.active.length < wanted) {
      this.dispatch(route,solids,camera,focus);
      this.nextDispatch = this.time + Math.max(2,5-this.level*.5);
    }
    let near = null, nearest = Infinity, contact = null, seen = false;
    const stopSpeed = Math.abs(focus.speed) < (carMode ? 1.75 : .75);
    const deployed = this.arrest?.source;
    const block = this.obstacles;
    block.length = 0;
    for (const o of solids) block.push(o);
    const base = block.length;
    for (let i=0; i<this.active.length; i++) {
      const u = this.active[i];
      const d = Math.hypot(focus.x-u.x,focus.z-u.z);
      // Engine gone or on fire: it rolls to a stop and is out of the chase, and another car can be sent.
      if (u.condition?.health === 0) {
        if (this.arrest?.source === u && !this.arrest.out) this.arrest.reset();
        u.dead = true;
        this.retire(u);
        i--;
        continue;
      }
      // A patrol stranded on an old route should not occupy a dispatch
      // slot forever. Only recycle a stalled car outside the player's view.
      u.stuck = u.speed < .5 && d > 85 ? u.stuck + dt : 0;
      this.survey(u, focus, dt);
      if (d > 390 || (u.path.open && u.s >= u.path.len-1) ||
          (u.stuck > 8 && !this.traffic.inView(u))) {
        this.retire(u);
        i--;
        continue;
      }
      const gap = route?.path===u.path ? this.traffic.rel(u.path,route.s-u.s) : d;
      let target = route ? 16 + this.level*2.8 : 9;
      if (route?.path===u.path && gap>=-5) target = Math.min(target,Math.max(0,(gap-10)*.56)+(carMode?focus.speed*.75:0));
      // In the lane alongside it keeps pace too, instead of racing past the car it is after.
      const fx = Math.sin(u.yaw), fz = Math.cos(u.yaw), along = (focus.x-u.x)*fx+(focus.z-u.z)*fz;
      if (route && route.path!==u.path && d<70 && Math.abs(focus.y-u.y)<2 && Math.abs((focus.x-u.x)*fz-(focus.z-u.z)*fx)<9)
        target = Math.min(target,Math.max(0,(along-5)*.56)+(carMode?focus.speed*(along<-5?.55:.8):0));
      block.length = base;
      for (const other of this.active) if (other !== u) block.push(other);
      for (const other of this.leaving) block.push(other);
      target = this.clearSpeed(u,target,block);
      if (d > 12) {
        if (focus.dims) block.push(focus);
        this.goRound(u,dt,block);
        if (focus.dims) block.pop();
      }
      if (!u.path.straight(u.s)) target = Math.min(target,9.5);
      if (stopSpeed && this.inReach(u,focus,d)) target=0;
      // The patrol stays parked while its driver is outside, even if
      // the pursuit controller changes lanes or the suspect starts rolling.
      if (deployed === u) u.speed = u.accel = target = 0;
      this.roll(u,target,dt,block);
      this.traffic.showUnit(u);
      const pulse=Math.floor(this.time*12)%12, strong=1.5+this.traffic.night*3, dim=u.condition?.blown?0:.15;   // a burnt-out patrol has a dead light bar
      u.lights[0].emissiveIntensity = dim && (pulse===0 || pulse===2) ? strong : dim;
      u.lights[1].emissiveIntensity = dim && (pulse===6 || pulse===8) ? strong : dim;
      if (Math.abs(focus.y-u.y)<2) {
        if (d<nearest) { nearest=d; near=u; }
        if (d<53+9*this.level && (u.halt<4 || u.open || deployed===u)) seen=true;
        if ((!contact || this.arrest?.source===u) && stopSpeed && u.speed<.65 && this.inReach(u,focus,d)) contact=u;
      }
    }

    // A post vehicle is a fixed obstacle. Test the actual exit and walking
    // route in Arrest, since a ray from the seat hits its own shell.
    const post = this.alertPost;
    const postInRange = stopSpeed && post && Math.abs(post.y-focus.y)<1.6 &&
      Math.hypot(post.x-focus.x,post.z-focus.z)<DISMOUNT;
    if (postInRange && this.arrest?.source===post) contact=null;
    // Whoever is out on foot already makes the stop, wherever their patrol stands and even if it has burnt out.
    if (stopSpeed && this.arrest?.out && this.officerNear(focus)) contact = deployed;
    let atPost = postInRange && !contact ? post : null;
    // Inside the walls of a station whose constable is on his feet nobody is lost from sight, and he comes over from the gate.
    const yard = this.world?.policeStations?.find(s => s.holds(focus))?.post;
    const guarded = !!yard?.agent && !yard.agent.away && yard.agent.hp > 0;
    if(stopSpeed && !contact && !atPost) {
      for(const post of this.world?.cityPosts || []) {
        const agent=post.agent;
        if(!agent || agent.away || agent.hp<=0 || agent.mode!=='stand' ||
           Math.abs(agent.x-focus.x)>DISMOUNT || Math.abs(agent.z-focus.z)>DISMOUNT) continue;
        if(Math.hypot(agent.x-focus.x,agent.z-focus.z)<(carMode?(post===yard?DISMOUNT:9):4) && this.canReach(agent,focus)) {
          atPost=agent; break;
        }
      }
    }
    // Hold the same officer through a short loss of contact. Never
    // advance the latch or arrest timer while the suspect is moving.
    if (deployed && !this.arrest.returning && deployed !== (contact || atPost) &&
        (this.active.includes(deployed) || deployed === post || deployed.av) &&
        Math.abs(focus.speed) < (carMode ? 4 : 2) &&
        Math.hypot(deployed.x-focus.x,deployed.z-focus.z) < (deployed.open ? DISMOUNT_PARKED : DISMOUNT)+2 &&
        Math.abs(deployed.y-focus.y)<1.6 && !this.arrest.jobs.active) {
      this.contactGap = (this.contactGap || 0) + dt;
      if (this.contactGap < .65) {
        this.status = 'Police stop';
        if (this.arrest.out) this.arrest.attend(dt, focus);
        return null;
      }
    } else this.contactGap = 0;
    const chased = !carMode && !stopSpeed && !this.citation && this.footChase(dt, focus, near, nearest);
    const inContact = atPost || seen || chased || guarded;
    if (inContact && carMode && focus.speed > 8 && this.level < 5) {
      this.chaseTime += dt;
      if (this.chaseTime >= 18 + this.level * 6) this.report('pursuit');
    } else this.chaseTime = Math.max(0, this.chaseTime - dt);
    if (chased === 'caught') {
      this.hold = STOP_SECONDS;
      return this.bust();
    }
    if (chased) {
      this.hold = 0;
      this.status = 'Foot chase';
    } else if (atPost || contact) {
      this.hold = (this.hold ?? 0)+dt;
      this.status = 'Police stop';
      const ready = (this.citation && atPost) || !this.arrest ? this.hold >= STOP_SECONDS
        : this.arrest.approach(dt,contact || atPost,focus,carMode,this.citation);
      if (ready) {
        if (this.citation) {
          this.clear();
          return 'ticket';
        }
        return this.bust();
      }
    } else {
      this.callBack(dt, focus);
      this.hold=0;
      this.status = inContact ? (this.level===1 ? 'Police responding' : LABELS[this.level]) :
        this.time-this.lastReport>7 ? 'Searching' : LABELS[this.level];
    }
    if (this.time-this.lastReport > 7) this.charge = inContact ? Math.max(0,this.charge - dt*2) : this.charge+dt;
    if (this.charge >= this.searchSeconds) {
      this.level--;
      this.charge=0;
      while (this.active.length>UNITS[this.level]) this.retire(this.active.at(-1));
      if (!this.level) { this.clear(); return 'cleared'; }
    }
    this.nearest = near?.active ? near : null;
    return null;
  }

  bust() {
    this.level=0;
    this.approach=null;
    this.status='Busted';
    this.nearest=null;
    this.releaseAt=this.time+2.5;
    this.arrest?.detain(this);
    for (const unit of this.active) {
      unit.speed=0;unit.accel=0;unit.braking=true;
      unit.model.showTraffic(unit,this.traffic.night);
      for (const light of unit.lights) light.emissiveIntensity=unit.condition?.blown?0:.55;
    }
    return 'detained';
  }

  // A suspect on foot who runs is run after. The officer who is out keeps going, and a patrol standing close by
  // lets its officer out. Returns true while somebody is on their heels, 'caught' when they have them.
  footChase(dt, focus, near, nearest) {
    const arrest = this.arrest;
    if (!arrest?.pursue) return false;
    if (arrest.source && this.time >= (this.lostFoot || 0)) {
      if (arrest.chaseGap(focus) > (arrest.returning ? DISMOUNT_PARKED : FOOT_CHASE)) return false;
      if (arrest.car) { if (!arrest.out) return false; arrest.retarget(null); }
      const caught = arrest.pursue(dt, focus);
      if (caught === 'lost') { this.lostFoot = this.time + 12; return false; }
      return caught ? 'caught' : true;
    }
    if (arrest.source || arrest.jobs.active || !near || nearest > 30 || near.speed > .65 || this.time < (this.lostFoot || 0) || !this.inReach(near, focus, nearest)) return false;
    return arrest.begin(near, null);
  }

  // Can the officer on foot get to them? The sight test runs four times a second.
  officerNear(focus) {
    const pos = this.arrest.officer.root.position, { source } = this.arrest;
    // one from a post does not go far from it
    if (!source.model && Math.hypot(source.x-focus.x, source.z-focus.z) > DISMOUNT+2) return false;
    if (Math.abs(pos.y-focus.y) > 1.6 || Math.hypot(pos.x-focus.x, pos.z-focus.z) > DISMOUNT_PARKED) return false;
    if (this.time >= (this.nearAt || 0) || this.time < this.nearAt-.3) {
      this.nearAt = this.time + .25;
      this.nearBy = this.canReach({ x:pos.x, y:pos.y, z:pos.z }, focus);
    }
    return this.nearBy;
  }

  // The officer who is out goes back on foot. Only where nobody can see it are they simply gone.
  callBack(dt, focus) {
    const arrest = this.arrest;
    if (!arrest?.source) return;
    const pos = arrest.officer.root.position, d = Math.hypot(pos.x-focus.x, pos.z-focus.z);
    arrest.recall(dt, d > 160 || d > 45 && !this.traffic.inView({ x:pos.x, y:pos.y, z:pos.z, yaw:0, dims:arrest.source.dims }));
  }

  get detail() {
    if (this.detained && this.arrest?.jobs.active?.arrest) return 'In custody';
    if (this.detained) return 'Release in ' + Math.ceil(this.releaseAt - this.time) + 's';
    if (!this.level) return '';
    if (this.status === 'Police stop' && !this.citation && this.arrest) return this.arrest.reach ? 'Hands up' : 'Officer approaching';
    if (this.status === 'Police stop' && this.citation && this.arrest?.source) return 'Traffic stop · Officer approaching';
    if (this.status === 'Police stop') return (this.citation ? 'Traffic ticket · ' : 'Detention · ') + Math.ceil(STOP_SECONDS - this.hold) + 's';
    if (this.status === 'Foot chase') return 'Officer on foot behind you';
    if (this.status === 'Searching') return 'Next star clears in ' + Math.ceil(this.searchSeconds - this.charge) + 's';
    const n = this.active.length;
    return n ? n + (n === 1 ? ' patrol' : ' patrols') + ' responding' : 'Control room alerted';
  }

  clear() {
    if (this.arrest?.source && !this.arrest.out) this.arrest.reset();
    this.call=null;
    this.contactGap=0;
    while (this.active.length) this.retire(this.active.at(-1));
    this.releaseAt=0; this.approach=null; this.alertPost=null;
    this.peak=0; this.citation=false;
    this.route=null;
    this.obstacles.length=this.neighbours.length=0;
    this.reason=''; this.chaseTime=0; this.events.clear();
    this.level=0; this.charge=0; this.hold=0; this.status=''; this.routeAt=0; this.nearest=null;
  }
}
