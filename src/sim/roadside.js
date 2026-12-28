import { door } from './interactions.js';
import { distance, enter } from './minds.js';
import { person } from '../people/person.js';

// Drivers are people too. After a knock they get out, look at the damage, have it out with whoever did it and
// drive on; out of a burning car everybody runs. Each one leaves by the door beside their seat, walks with the
// crowd's own movement and rules, and the seat is empty until they are back in it.
const onFire = (v, t) => v.condition?.health === 0 && v.condition.burnUntil > t;
const NEAR = 75, CREWS = 4;
const NONE = [];
const HOOT = { auto: 1.35, bike: 1.2, bus: 1.15, truck: 1.1 };   // who leans on the horn soonest

export class Roadside {
  constructor(sim) {
    this.sim = sim;
    this.jobs = new Map();
    this.bails = [];
    this.vacant = new Set();
    this.burning = new WeakMap();
    this.due = 0;
    this.bangAt = 0;
    this.quiet = 0;
    this.stats = { out: 0, back: 0, argued: 0, fled: 0, stayed: 0, bailed: 0, honks: 0, blockedDoor: 0 };
  }

  // ---------- horn ----------
  // Horns are talk here, not alarm: only people right beside one look round.
  honk(v, m, t, rest) {
    if (t < this.quiet || t < m.horn) return false;
    this.quiet = t + .55 + .5 * m.traits.patience;
    m.horn = t + rest / (HOOT[v.type] || 1);
    this.stats.honks++;
    this.sim.sound?.ambientHorn(v);
    this.sim.crowd.hearHorn(v.x, v.y, v.z, t, 7);
    return true;
  }
  // What makes this driver sound it now. Returns nothing: a horn never changes how the car is driven.
  temper(v, m, t, queued, red) {
    const a = m.traits, lead = v.lead, slow = v.speed < 1.2;
    if (slow && lead && lead.dims && lead.lane === undefined && v.gap < 9 && !red) {
      // Somebody's car (the player's, mostly) stands in the way.
      m.block ||= t;
      const waited = t - m.block;
      if (waited > .8 + 3.2 * a.patience && this.honk(v, m, t, 1.6 + 4 * a.patience) && waited > 5 && a.aggression > .4) this.shout(v, 'side');
      return;
    }
    if (slow && lead && !lead.dims && v.leadKind === 'obs' && v.gap < 6) {
      m.block ||= t;
      if (t - m.block > .5 + 2 * a.patience && this.honk(v, m, t, 2.5 + 5 * a.patience) && t - m.block > 3) this.shout(v, 'scold');
      return;
    }
    m.block = 0;
    if (red) { m.waited = t; return; }
    // The light has changed and the one in front is still asleep.
    if (m.waited && t - m.waited < 3 && slow && lead && v.leadV < .3 && v.gap < 7) { if (this.honk(v, m, t, 5 + 6 * a.patience)) m.waited = 0; return; }
    if (queued && m.stress > .3 && a.patience < .62) { this.honk(v, m, t, 8 + 13 * a.patience); return; }
    // Passing: autos, buses and hurried bikes announce themselves.
    if (v.plan && m.passing !== v.plan) { m.passing = v.plan; if (v.speed > 4 && a.aggression + a.urgency > .8) this.honk(v, m, t, 6 + 8 * a.patience); }
  }
  shout(v, line) {
    const seat = v.seats?.find((s) => s.driver) || v.seats?.[0];
    if (!seat) return;
    const at = (this.mouth ||= { x: 0, y: 0, z: 0, tpl: 0 });
    at.x = v.x; at.y = v.y; at.z = v.z; at.tpl = seat.who;
    this.sim.crowd.street.say(at, line, .8);
  }

  // ---------- what happened ----------
  // Every hard contact: the bang turns heads and draws a crowd, whoever and whatever was hit.
  bang(hit) {
    const { crowd, t, focus } = this.sim;
    // Whose doing it was, should the car burn later.
    if (hit.closing > 3.5 && hit.a?.driven && hit.b?.dims) hit.b.harmed = t;
    else if (hit.closing > 3.5 && hit.b?.driven) hit.a.harmed = t;
    if (hit.closing < 4 || t < this.bangAt || !focus || distance(hit.point, focus) > 90) return;
    this.bangAt = t + .7;
    const mine = this.sim.crowd.street.car, player = !!mine && (Math.hypot(mine.x - hit.point.x, mine.z - hit.point.z) < 6);
    crowd.panic(hit.point.x, hit.point.z, Math.min(13, 4 + hit.closing * .6), { y: hit.point.y - .8 }, 'crash', player);
    if (hit.closing > 5) crowd.street.scene('crash', hit.point.x, crowd.world.walkAt?.(hit.point.x, hit.point.z, hit.point.y) ?? hit.point.y, hit.point.z);
  }
  // The player's bumper leaning on a car: too soft for a claim, not for an opinion.
  nudge(v) {
    const m = this.sim.driver(v), t = this.sim.t;
    if (m.nudged > t) return;
    m.nudged = t + 3; m.horn = Math.min(m.horn, t); this.quiet = 0;
    this.honk(v, m, t, 2);
    if (m.traits.aggression > .35) this.shout(v, 'scold');
  }
  crash(v, other, point, dv) {
    const { t, focus } = this.sim, m = this.sim.driver(v), a = m.traits;
    if (this.jobs.has(v) || v.vacant || v.rigid?.up < .8 || v.jacked || v.type === 'bike' || this.jobs.size >= CREWS || !focus || distance(v, focus) > NEAR || !v.seats?.some((s) => s.driver)) return;
    if (dv > 9.5) { this.stats.stayed++; return; }   // hurt: waits in the seat for help
    if (a.fear > .8 && a.confidence < .4) { this.stats.stayed++; return; }
    this.jobs.set(v, { v, m, other, x: point.x, z: point.z, phase: 'wait', at: t + 1 + 1.8 * a.patience, tries: 0, anger: .55 * a.aggression + .45 * (1 - a.patience), p: null, end: t + 60 });
  }

  // ---------- in and out of the car ----------
  blocks() {
    const { obstacles } = this.sim, list = (this._block ||= []);
    list.length = 0;
    for (const o of this.solids || []) list.push(o);
    for (const o of obstacles) if (o.dims) list.push(o);
    return list;
  }
  getOut(v, seat, how) {
    const { crowd, dispatch } = this.sim;
    if (crowd.people.length >= crowd.layout.capacity - 1) return null;
    const own = Math.sign(seat.x) || 1, blocks = this.blocks();
    for (const side of [own, -own]) {
      const at = door(v, side, Math.max(-v.dims.L * .3, Math.min(v.dims.L * .3, seat.z)));
      const x = at.x, z = at.z;
      if (!dispatch.crew.clear(at, { ...at, x: v.x + (x - v.x) * .98, z: v.z + (z - v.z) * .98 }, blocks)) continue;
      const out = v.yaw + side * Math.PI / 2;
      const p = person({ ...at, zone: 'road', tpl: seat.who, visualTpl: seat.who, palette: seat.palette, s: Math.max(.95, seat.scale), mode: 'stand', act: 'idle', yaw: out, look: out,
        v: 1.5, spd: 0, path: [], timer: .4, hp: 3, pin: true, driver: true, side, ...how });
      crowd.initPerson(p);
      crowd.people.push(p);
      v.fullSeats ??= v.seats.slice();
      v.seats = v.seats.filter((s) => s !== seat);
      if (seat.driver) { v.vacant = true; this.vacant.add(v); }
      this.sim.sound?.contact('close', { x: at.x, y: v.y + 1, z: at.z });
      this.stats.out++;
      return p;
    }
    this.stats.blockedDoor++;
    return null;
  }
  getIn(v, p) {
    const people = this.sim.crowd.people, i = people.indexOf(p);
    if (i >= 0) people.splice(i, 1);
    this.fill(v);
    this.sim.sound?.contact('close', { x: v.x, y: v.y + 1, z: v.z });
    this.stats.back++;
  }
  fill(v) {
    if (v.fullSeats) { v.seats = v.fullSeats; v.fullSeats = null; }
    v.vacant = false;
    this.vacant.delete(v);
  }
  // The car has left the street (recycled, or taken by the player). Whoever was out of it stays out.
  release(v) {
    const job = this.jobs.get(v);
    if (job) { this.jobs.delete(v); if (job.p) this.stranded(job.p, v, v.jacked); }
    for (let i = this.bails.length - 1; i >= 0; i--) if (this.bails[i].v === v) this.bails.splice(i, 1);
    if (v.fullSeats || v.vacant) this.fill(v);
  }
  stranded(p, v, robbed) {
    p.service = false; p.exDriver = true; p.from = { x: v.x, z: v.z, yaw: v.yaw };
    (this.sim.crowd.loose ||= []).push(p);
    if (p.mode !== 'stand' && p.mode !== 'walk') return;
    p.path.length = 0;
    const { street } = this.sim.crowd;
    if (robbed) { street.start(p, 'scold', 7); p.target = street.walker || v; street.gesture(p, 'point', 1.6); street.say(p, 'thief', 1, true); }
    else { p.mode = 'stand'; p.timer = 2; }
  }

  // ---------- fire ----------
  watchFires(t) {
    const { crowd, focus, traffic } = this.sim, { street } = crowd;
    for (const list of [traffic.smoking || NONE, this.solids || NONE]) for (const v of list) {
      if (!onFire(v, t) || distance(v, focus) > 110) continue;
      if (v.mind) v.mind.hold = Math.max(v.mind.hold, v.condition.burnUntil + 3);   // stands where it is until the tank goes
      const seen = this.burning.get(v.condition);
      if (!seen || t > seen.next) {
        this.burning.set(v.condition, { next: t + 3.5 });
        crowd.panic(v.x, v.z, seen ? 8 : 11, { y: v.y }, 'fire');
        street.scene('fire', v.x, v.y, v.z, v);
        if (!seen && v.lane !== undefined && !v.parked && v.seats?.length && v.type !== 'bike') {
          this.jobs.get(v)?.p || v.seats.forEach((seat, i) => this.bails.push({ v, seat, at: t + .5 + i * .55, until: t + 9 }));
        }
      }
    }
  }
  bail(t) {
    for (let i = this.bails.length - 1; i >= 0; i--) {
      const b = this.bails[i], { v, seat } = b;
      if (t < b.at) continue;
      if (t > b.until || !v.active || v.jacked || !v.seats.includes(seat)) { this.bails.splice(i, 1); continue; }
      if (v.speed > 1.5) continue;
      const p = this.getOut(v, seat, { exDriver: true, from: { x: v.x, z: v.z, yaw: v.yaw }, service: false });
      b.at = t + .7;
      if (!p) continue;
      this.bails.splice(i, 1);
      const { crowd } = this.sim, d = distance(p, v) || 1;
      (crowd.loose ||= []).push(p);
      crowd.street.flee(p, (p.x - v.x) / d, (p.z - v.z) / d, 4 + 2 * (i % 3) * .5);
      crowd.street.gesture(p, 'arms', 2.6);
      crowd.street.say(p, seat.driver ? 'fire' : 'fear', 1, true);
      this.stats.bailed++;
    }
  }

  // ---------- a knock, told step by step ----------
  goal(job, ahead) {
    // Along the side to the corner, then in front of (or behind) the bumper that was hit.
    const { v, p } = job, half = v.dims.W * .5 + .5, end = (v.dims.L * .5 + .75) * ahead, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    const at = (side, along) => ({ x: v.x + c * side + s * along, y: v.y, z: v.z - s * side + c * along });
    const corner = at(half * p.side, end), centre = at(.25 * p.side, end), blocks = this.blocks(), { crew } = this.sim.dispatch;
    const path = [at(half * p.side, end * .8)];
    if (crew.clear(corner, p, blocks)) { path.push(corner); if (crew.clear(centre, corner, blocks)) path.push(centre); }
    return path;
  }
  walk(p, path, pace) { p.mode = 'walk'; p.path = path; p.v = pace; p.act = 'idle'; p.jam = 0; }
  rival(job) {
    const { crowd } = this.sim, { walker, car } = crowd.street, mine = job.other;
    const met = this.jobs.get(mine)?.p;
    if (met) return met;
    if (mine && mine.lane === undefined) return walker && distance(walker, job.v) < 16 ? walker : car && distance(car, job.v) < 14 ? car : null;
    return mine?.active && !mine.vacant && distance(mine, job.v) < 9 ? mine : null;
  }
  step(job, t) {
    const { v, m } = job, { crowd } = this.sim, { street } = crowd;
    if (!v.active || v.mind !== m || v.jacked) return this.release(v);
    m.hold = Math.max(m.hold, t + 2.5); m.cap = 0;
    if (m.state !== 'accident') enter(m, 'accident', t);
    if (job.phase === 'wait') {
      if (t < job.at || v.speed > .25) return t > job.end ? this.done(job, t) : undefined;
      if (onFire(v, t)) return this.done(job, t);
      if (!v.wreck && m.traits.compliance < .28 && m.traits.confidence > .5) {
        // Not their first dent. Gone before anybody can write down the number.
        this.done(job, t);
        m.hold = t; m.evading = t + 13; m.caution = t + 13;
        this.stats.fled++;
        return;
      }
      job.p = this.getOut(v, v.seats.find((s) => s.driver), { service: true });
      if (!job.p) { job.at = t + .8; if (++job.tries > 4) this.done(job, t); return; }
      const front = (job.x - v.x) * Math.sin(v.yaw) + (job.z - v.z) * Math.cos(v.yaw) >= 0 ? 1 : -1;
      job.phase = 'look'; job.t = t + 9; job.ahead = front;
      this.walk(job.p, this.goal(job, front), 1.7);
      return;
    }
    const p = job.p;
    if (!crowd.people.includes(p)) { this.jobs.delete(v); return this.fill(v); }
    if (onFire(v, t)) {
      this.jobs.delete(v); this.stranded(p, v, false);
      const d = distance(p, v) || 1;
      return street.flee(p, (p.x - v.x) / d, (p.z - v.z) / d, 5);
    }
    if (p.mode !== 'stand' && p.mode !== 'walk' || p.deed || p.startle?.on) {
      // Hit, frightened or in a fight. The car can wait; if it lasts, it stays where it is.
      if (p.mode === 'down' || p.mode === 'fight' || p.mode === 'flee') job.end = Math.max(job.end, t + 6);
      return;
    }
    if (t > job.end && job.phase !== 'back') return this.back(job, t);
    if (p.mode === 'walk' && p.path.length && t < job.t) return;
    if (p.mode === 'walk') { p.mode = 'stand'; p.path.length = 0; }
    p.timer = 5;
    if (job.phase === 'look') {
      p.look = Math.atan2(job.x - p.x, job.z - p.z);
      p.act = 'crouch'; job.phase = 'shock'; job.t = t + 1.6 + 1.4 * m.traits.patience;
    } else if (job.phase === 'shock') {
      if (t < job.t) return;
      p.act = 'idle'; street.gesture(p, job.anger > .5 ? 'what' : 'head', 1.9);
      street.say(p, 'driver', .85);
      const rival = this.rival(job);
      job.t = t + 1.7; job.phase = rival && job.anger > .22 ? 'argue' : 'call'; job.until = t + 6 + 12 * job.anger;
      if (job.phase === 'argue') this.stats.argued++;
    } else if (job.phase === 'argue') {
      const rival = this.rival(job);
      if (!rival || t > job.until) { job.phase = 'call'; job.t = t; job.until = t + 4; return; }
      const d = distance(p, rival);
      p.look = Math.atan2(rival.x - p.x, rival.z - p.z);
      if (t < job.t) return;
      if (d > (rival.dims ? rival.dims.W * .5 + 1.3 : 1.7) && d < 14 && !job.near) {
        // Up to them, round the bumper if need be.
        const k = (d - (rival.dims ? rival.dims.W * .5 + .9 : 1.25)) / d, at = { x: p.x + (rival.x - p.x) * k, y: p.y, z: p.z + (rival.z - p.z) * k };
        if (this.sim.dispatch.crew.clear(at, p, this.blocks())) { this.walk(p, [at], 1.6); job.t = t + 4; job.near = d < 3; return; }
        job.near = true;
      }
      const turn = (job.turn = (job.turn || 0) + 1), hot = job.anger > .55;
      p.act = turn % 3 ? 'idle' : 'talk';
      if (turn % 3) street.gesture(p, turn % 2 ? hot ? 'scold' : 'what' : hot ? 'point' : 'scold', 1.5 + .4 * m.traits.patience);
      if (turn % 2) street.say(p, turn % 4 === 1 ? 'driver' : 'scold', .85);
      street.scene('quarrel', p.x, p.y, p.z);
      job.t = t + 1.8 + 1.2 * m.traits.patience;
    } else if (job.phase === 'call') {
      if (t < job.t) return;
      if (v.damageLevel > .3 && !job.called) { job.called = true; p.act = 'phoneI'; job.t = t + 5; return; }
      p.act = 'idle';
      if (!(v.mech?.drivable === false || v.condition?.health === 0)) return this.back(job, t);
      // It is going nowhere: they stand by it, on the phone or with folded arms.
      job.t = t + 6 + 5 * m.traits.patience; job.end = t + 60;
      p.look = p.yaw + (job.turn = (job.turn || 0) + 1) % 2; p.act = job.turn % 2 ? 'fold' : 'phoneI';
    } else if (job.phase === 'back') {
      const at = door(v, p.side, .2);
      if (distance(p, at) < .95 || t > job.end) { this.getIn(v, p); this.done(job, t); }
      else { this.walk(p, [at], 1.7); job.t = t + 5; }
    }
  }
  back(job, t) {
    const { v, p } = job, half = v.dims.W * .5 + .5, end = (v.dims.L * .5 + .5) * job.ahead, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    job.phase = 'back'; job.t = t + 8; job.end = t + 14;
    this.walk(p, [{ x: v.x + c * half * p.side + s * end, z: v.z - s * half * p.side + c * end }, door(v, p.side, .2)], 1.75);
  }
  done(job, t) {
    this.jobs.delete(job.v);
    if (job.m === job.v.mind) { job.m.hold = t + .9; job.m.caution = t + 30; }
  }

  update(t, solids) {
    if (t < this.due) return;
    this.due = t + .2;
    this.solids = solids;
    this.watchFires(t);
    if (this.bails.length) this.bail(t);
    for (const job of this.jobs.values()) this.step(job, t);
    const { crowd, traffic, focus } = this.sim;
    // An empty car nobody will come back to goes when it is out of sight, and so does somebody who has lost theirs.
    // One that burns stays until the tank has gone, and the shell for as long as anybody is near it.
    for (const v of this.vacant) if (!this.jobs.has(v)) {
      const burnt = v.condition?.burnUntil > 0;
      if (distance(v, focus) > 60 && !traffic.inView(v) && !onFire(v, t)) traffic.hide(v);
      else if (burnt && v.mind) v.mind.hold = Math.max(v.mind.hold, t + 3);
    }
    const loose = crowd.loose;
    if (loose?.length && focus) for (let i = loose.length - 1; i >= 0; i--) {
      const p = loose[i], d = distance(p, focus), k = crowd.people.indexOf(p);
      if (k >= 0 && !(d > 130 || d > 45 && !p.service && !crowd.inView(p))) continue;   // (at work on a fallen bike: vehicles/bike-return.js)
      if (k >= 0) crowd.people.splice(k, 1);
      loose.splice(i, 1);
    }
  }
}
