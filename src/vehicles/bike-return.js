import * as THREE from 'three';
import { person } from '../people/person.js';
import { circleOBB, vehicleBox } from '../core/collision.js';
import { isWoman } from '../people/street-voice.js';
import { wallsBy } from '../people/lying.js';
import { lyingAt, raise, standUp } from './fallen-bike.js';
import { updateLanePosition } from './wreck-motion.js';

// Whoever was thrown off comes back for the bike. On their feet again they walk over, the rider lifts it, both get on and
// it drives off. One that no longer runs, or whose rider does not come back, is pushed to the side of the road and left
// there: by the rider, the second person or somebody passing by. No lane stays shut behind a fallen bike.
const { clamp, smoothstep, lerp } = THREE.MathUtils;
const TAKEOVER = 30, UNSEEN = 14;   // seconds after the fall: somebody else sees to it; nobody watched, it has been done
const LIFT = 1.25, REACH = .5, MOUNT = 1.2, TURN = .55, PACE = 1.05, WHEELS = .64;
const point = new THREE.Vector3(), place = new THREE.Vector3(), quaternion = new THREE.Quaternion(), euler = new THREE.Euler(), WHOLE = new THREE.Vector3(1, 1, 1);
const OLD = /retired|senior|elder/;
const hit = {};
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const burning = (v, t) => v.condition?.burnUntil > t;
const runs = (v) => !(v.mech?.drivable === false || v.condition && !(v.condition.health > 45));

export class BikeReturn {
  constructor(crew) { this.crew = crew; this.jobs = new Map(); this.stats = { back: 0, parked: 0, unseen: 0, helped: 0, last: 0 }; }

  fell(v, rider, pillion, player) {
    this.jobs.set(v, { v, rider, pillion, player, t: 0, phase: 'wait', due: 0, actors: [], plans: new Map(), marks: new Map(), no: new Set() });
    v.crew.seen = Infinity;   // the same two people get on again
  }

  // They got off by themselves and stand in the street a second later: these are the two to come back for it.
  off(v, who, p) {
    const job = this.jobs.get(v);
    if (!job) return;
    const pillion = v.pillion && (who === v.pillion || who.who === v.pillion.who && who.palette === v.pillion.palette && job.rider);
    if (pillion) job.pillion ||= p; else job.rider ||= p;
  }

  step(dt, crowd, world) {
    if (!this.jobs.size) return;
    this.crowd = crowd; this.world = world; this.living = this.crew.traffic.living;
    for (const job of [...this.jobs.values()]) {
      const { v } = job;
      job.t += dt;
      // taken by the player, or gone from the street
      if (!v.active || !v.vacant || v.jacked) { this.end(job); continue; }
      if (burning(v, this.living.t) || v.condition?.health === 0) { if (v.condition.health === 0) this.end(job); else if (job.phase !== 'wait') this.letGo(job); continue; }
      // struck once more while somebody had their hands on it
      if (job.phase !== 'wait' && job.phase !== 'parked' && v.wreck && Math.hypot(v.wreck.vx, v.wreck.vz) > .8) { this.letGo(job); continue; }
      this[job.phase](job, dt);
    }
  }

  // ---------- people ----------
  // Off the crowd's hands, on to ours: the same body, posed here.
  take(job, p) {
    const { crowd } = this, { people, pool } = crowd, i = people.indexOf(p), k = crowd.loose?.indexOf(p) ?? -1;
    if (i >= 0) people.splice(i, 1);
    if (k >= 0) crowd.loose.splice(k, 1);
    let avatar = pool.surrender(p);
    if (!avatar) {
      avatar = this.crew.avatarOf({ who: p.visualTpl ?? p.tpl, palette: p.palette, helmet: p.helmet });
      avatar.poolId = pool.templates.indexOf(avatar.tpl); avatar.root.scale.setScalar(p.s || 1); pool.count++;
      this.crew.scene.add(avatar.root);
    }
    crowd.helmeted?.delete(p); p.hm = null;
    const actor = { p, avatar, x: p.x, y: p.y, z: p.z, yaw: p.yaw, loose: k >= 0, age: 0 };
    actor.was = [avatar.root, ...Object.values(avatar.bones)].map((o) => [o, o.position.clone(), o.quaternion.clone()]);
    job.actors.push(actor);
    return actor;
  }
  // Out of the pose the crowd had them in, within a few steps' time.
  settle(actor, dt) {
    if (!actor.was) return;
    const w = 1 - smoothstep(actor.age += dt, 0, .3);
    if (w <= 0) { actor.was = null; return; }
    for (const [o, position, turn] of actor.was) { o.position.lerp(position, w); o.quaternion.slerp(turn, w); }
    actor.avatar.root.updateMatrixWorld(true);
  }
  // And back: they stand in the street like anybody else.
  give(job, actor) {
    const { crowd } = this, { p, avatar } = actor;
    Object.assign(p, { x: actor.x, y: actor.y, z: actor.z, yaw: actor.yaw, look: actor.yaw, spd: 0, animSpeed: 0, kx: 0, kz: 0, fall: 0, mode: 'stand', act: 'idle', timer: 2.5, service: false, av: avatar });
    p.path = [];
    crowd.people.push(p); crowd.pool.active.add(p);
    if (actor.loose) (crowd.loose ||= []).push(p);
    if (p.helmet !== undefined) (crowd.helmeted ||= new Set()).add(p);
    job.actors.splice(job.actors.indexOf(actor), 1);
  }
  release(p) { if (p) { p.service = false; if (p.mode === 'walk' || p.mode === 'stand') { p.mode = 'stand'; p.path.length = 0; p.timer = 2; p.act = 'idle'; } } }
  letGo(job) {
    for (const actor of [...job.actors]) this.give(job, actor);
    for (const p of [job.rider, job.pillion]) this.release(p);
    this.dismiss(job);
    const { v } = job;
    if (v.down) { v.down.still = 0; v.down.spin = 0; }   // and it falls over again
    job.phase = 'wait'; job.seated = false; job.on = null; job.due = job.t + 1.5;
  }
  end(job) {
    // The bike is taken from under them: they get off on the far side.
    const { walker } = this.crowd.street, { v } = job;
    if (!v.active && job.seated) for (const actor of [...job.actors]) {
      const pv = { ...this.bikeBody(v), body: this.body.clone() }, who = actor === job.on ? v.pillion : v.rider;
      this.crew.sendOff(who, pv, walker || v, () => true, actor.avatar);
      this.crowd.pool.count--;   // counted again when they stand in the street
      job.actors.splice(job.actors.indexOf(actor), 1);
    }
    for (const actor of [...job.actors]) this.give(job, actor);
    for (const p of [job.rider, job.pillion]) this.release(p);
    this.dismiss(job);
    // somebody drives off on it before their eyes
    const p = job.rider;
    if (!job.v.active && walker && apart(walker, job.v) < 5 && this.here(p) && p.mode === 'stand' && apart(p, walker) < 14) this.living.roadside.stranded(p, { x: job.v.x, z: job.v.z, yaw: job.v.yaw }, true);
    this.jobs.delete(job.v);
    if (job.v.crew) job.v.crew.seen = -9;
  }
  here(p) { return !!p && this.crowd.people.includes(p); }
  // On their feet, and nobody after them.
  ready(job, p) {
    if (!this.here(p) || p.thrown || p.fall > 0 || !(p.mode === 'stand' || p.mode === 'walk' || p.mode === 'flee' && (!job.player || p.timer < 0)) || p.hp <= 0) return false;
    if (p.service || !job.player) return true;
    const { car, walker } = this.crowd.street;
    return !(car && Math.abs(car.speed || 0) > 3 && apart(car, p) < 14) && !(walker && walker.alert > 0 && apart(walker, p) < 9);
  }
  // Whoever helped goes back to where they came from.
  dismiss(job) {
    const p = job.helper, { street } = this.crowd;
    job.helper = null;
    if (!p) return;
    this.release(p); p.pin = false; p.owns = undefined;
    if (this.here(p) && p.homeX !== undefined) Object.assign(p, { deed: 'return', held: 0, deedUntil: street.t + 8 + Math.hypot(p.homeX - p.x, p.homeZ - p.z) });
  }
  hire(p, pace) {
    const { street } = this.crowd;
    street.drop?.(p);
    if (p.gesture) p.gesture.kind = null;
    Object.assign(p, { service: true, pin: true, owns: p.owns || 'help', mode: 'stand', act: 'idle', timer: 5, spd: Math.min(p.spd || 0, 2.2), v: pace, scram: false, escape: null, streetCrossing: null, attention: null, chat: false, dive: null });
    p.path = [];
  }

  // ---------- ways ----------
  solids(job) {
    const { v } = job, list = this.crew.traffic.near(v.x, v.z, 16, []).filter((o) => o.dims);
    for (const o of this.living.roadside.blocks()) if (!list.includes(o)) list.push(o);
    return list;
  }
  open(a, b, solids, room = .34) {
    const n = Math.max(1, Math.ceil(apart(a, b) / .3));
    for (let i = 1; i <= n; i++) {
      const x = lerp(a.x, b.x, i / n), z = lerp(a.z, b.z, i / n);
      for (const o of solids) {
        if (Math.abs(o.y - (a.y ?? o.y)) > 2) continue;
        const dx = x - o.x, dz = z - o.z, c = Math.cos(o.yaw), s = Math.sin(o.yaw);
        if (Math.abs(dx * c - dz * s) < o.dims.W / 2 + room && Math.abs(dx * s + dz * c) < o.dims.L / 2 + room) return false;
      }
    }
    // railings, posts and stalls: as wide a berth as the crowd itself keeps, but not where they already are
    for (let i = 1; i <= n; i++) {
      const x = lerp(a.x, b.x, i / n), z = lerp(a.z, b.z, i / n);
      if (Math.hypot(x - a.x, z - a.z) > .5) for (const wall of wallsBy(this.world, x, z)) if (!wall.soft && circleOBB(x, z, .32, wall, hit, a.y ?? 0)) return false;
    }
    return !this.world.wallBetween?.(a.x, a.z, b.x, b.z, a.y) && !this.world.bounds?.(b.x, b.z, .25, true, b.x, a.y);
  }
  // Round the bike and whatever else stands about: over the corners.
  way(p, to, solids, room = .34) {
    // right against a flank: first a step away from it
    const from = { x: p.x, y: p.y, z: p.z }, push = {};
    for (let i = 0; i < 3; i++) for (const o of solids) if (Math.abs(o.y - p.y) < 2 && circleOBB(from.x, from.z, .4, vehicleBox(o), push)) { from.x += push.x; from.z += push.z; }
    const first = apart(from, p) > .05 ? [from] : [];
    if (this.open(from, to, solids, room)) return [...first, to];
    const nodes = [from, to];
    for (const o of solids) if (apart(o, to) < 11) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const a = sx * (o.dims.W / 2 + .7), b = sz * (o.dims.L / 2 + .7), c = Math.cos(o.yaw), s = Math.sin(o.yaw);
      nodes.push({ x: o.x + a * c + b * s, y: p.y, z: o.z - a * s + b * c });
    }
    const cost = nodes.map((_, i) => i ? Infinity : 0), via = [], done = new Set();
    while (done.size < nodes.length) {
      let i = -1;
      for (let k = 0; k < nodes.length; k++) if (!done.has(k) && cost[k] < Infinity && (i < 0 || cost[k] < cost[i])) i = k;
      if (i < 0) return null;
      if (i === 1) break;
      done.add(i);
      for (let k = 1; k < nodes.length; k++) {
        const c = cost[i] + apart(nodes[i], nodes[k]);
        if (!done.has(k) && c < cost[k] && this.open(nodes[i], nodes[k], solids, room)) { cost[k] = c; via[k] = i; }
      }
    }
    const path = [];
    for (let k = 1; k; k = via[k]) path.unshift({ x: nodes[k].x, y: nodes[k].y, z: nodes[k].z });
    return [...first, ...path];
  }
  // A place beside the bike in its own directions, from the line its tyres stand on.
  beside(v, x, z) {
    const across = v.down ? lyingAt(v.variant, v.roll).across : 0, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    return { x: v.x + c * (across + x) + s * z, y: v.y, z: v.z - s * (across + x) + c * z };
  }
  // The person walks there on the crowd's own legs. True once they have arrived.
  send(job, p, to, dt, near = .4) {
    const mark = job.marks.get(p);
    if (!mark || apart(mark, p) > .4) job.marks.set(p, { x: p.x, z: p.z, t: job.t });
    if (apart(p, to) < near) { p.mode = 'stand'; p.path.length = 0; p.timer = 5; p.look = Math.atan2(job.v.x - p.x, job.v.z - p.z); return true; }
    p.timer = 5;
    if (p.mode === 'walk' && p.path.length && job.t < (job.plans.get(p) || 0)) return false;
    const path = this.way(p, to, this.solids(job));
    job.plans.set(p, job.t + 2.5);
    if (path) { p.v = apart(p, to) > 7 ? 2.3 : 1.55; p.mode = 'walk'; p.path = path.map((q) => ({ ...q, round: true })); p.act = 'idle'; p.jam = 0; } else { p.mode = 'stand'; p.path.length = 0; }
    return false;
  }

  // ---------- step by step ----------
  wait(job) {
    if (job.t < job.due) return;
    job.due = job.t + .25;
    const { v } = job, { traffic } = this.crew, living = this.living;
    if (v.wreck && (v.wreck.vx || v.wreck.vz) || v.down && v.down.still < .5) return;
    // Nobody looks: then they have long picked it up.
    const far = (p) => !this.here(p) || !this.crowd.inView(p) && apart(p, living.focus) > 25;
    if (job.t > UNSEEN && !job.player && living.focus && apart(v, living.focus) > 25 && !traffic.inView(v) && far(job.rider) && far(job.pillion)) return this.unseen(job);
    if (job.t < 3) return;
    let who = null;
    if (this.ready(job, job.rider)) who = job.rider;
    else if (job.t > TAKEOVER) who = this.ready(job, job.pillion) ? job.pillion : this.passer(job);
    if (!who) return;
    this.hire(who, 1.6);
    job.lifter = who; job.helper = who === job.rider || who === job.pillion ? null : who;
    if (job.helper) { this.stats.helped++; if (!who.deed) { who.homeX = who.x; who.homeZ = who.z; } }
    job.limit = 24 + apart(who, v) / 1.2;
    job.phase = 'walk'; job.from = job.t; job.base = undefined; job.look = 0; job.clear = true; job.marks.delete(who); job.side = v.down ? -Math.sign(v.roll) || 1 : (who.x - v.x) * Math.cos(v.yaw) - (who.z - v.z) * Math.sin(v.yaw) > 0 ? 1 : -1;
    const lane = traffic.paths[v.lane], at = lane?.sample(lane.nearest(v.x, v.z, v.s, 24), {});
    job.park = who !== job.rider || !runs(v) || !at || Math.abs(at.y - v.y) > 1.5 || apart(at, v) > 4.6;
  }
  passer(job) {
    const { v } = job, { crowd } = this;
    let best = null, near = 28 + Math.max(0, job.t - TAKEOVER) * 2;
    for (const p of crowd.people) {
      if (p.zone === 'kid' || (p.s || 1) < .9 || p === job.rider || p === job.pillion || job.no.has(p) || p.hp <= 0 || p.fall > 0 || p.deed && p.deed !== 'watch' && p.deed !== 'return' || !crowd.street.free(p, v)) continue;
      // rather a man in his best years, even if he is a little further off: 130 kilos want lifting
      const d = apart(p, v) + (isWoman(p.visualTpl ?? p.tpl) || OLD.test(crowd.pool.templates[p.visualTpl ?? p.tpl]?.name) ? 14 : 0);
      if (d < near && crowd.street.openWay(p, v, true)) { best = p; near = d; }
    }
    return best || (job.t > TAKEOVER + 12 ? this.stranger(job) : null);
  }
  // An empty street: somebody comes round the corner, from where nobody looks.
  stranger(job) {
    const { v } = job, { crowd, world, living } = this, like = crowd.people.find((p) => p.zone === 'walk' && (p.s || 1) >= .95 && !p.exDriver) || job.rider;
    if (!like || !living.focus) return null;
    const lane = this.crew.traffic.paths[v.lane], along = lane?.sample(lane.nearest(v.x, v.z, v.s, 24), {});   // it lies any way round, the street does not
    for (let i = 0; i < 24; i++) {
      const a = (along?.yaw ?? v.yaw) + (i % 2 ? Math.PI : 0) + (i % 5 - 2) * .22, d = 32 + i * 1.6, x = v.x + Math.sin(a) * d, z = v.z + Math.cos(a) * d, y = this.ground(x, z, v.y);
      const p = { x, y, z, s: 1 };
      const road = job.t < TAKEOVER + 18 && world.pedestrianRoadAt?.(x, z, y);   // on a flyover there is nothing but road to come along
      if (Math.abs(y - v.y) > 1.8 || Math.hypot(x - living.focus.x, z - living.focus.z) < 24 || crowd.inView(p) || world.bounds?.(x, z, .4, true, x, y) || world.containsBuilding?.(x, z, .5) || road || !crowd.street.openWay(p, v, true)) continue;
      const one = person({ x, y, z, yaw: a + Math.PI, look: a + Math.PI, zone: 'road', tpl: like.tpl, visualTpl: like.visualTpl, palette: like.palette, s: like.s, hp: 3, path: [], mode: 'stand', timer: 3, v: 1.5, spd: 0, act: 'idle', exDriver: true, tempo: 1, phase: 0 });
      crowd.people.push(one); (crowd.loose ||= []).push(one);
      return one;
    }
    return null;
  }
  // Out of everybody's sight the bike is on its wheels again and its people sit on it.
  unseen(job) {
    const { v } = job, { crowd } = this;
    for (const p of [job.rider, job.pillion]) {
      const i = crowd.people.indexOf(p), k = crowd.loose?.indexOf(p) ?? -1;
      if (i >= 0) crowd.people.splice(i, 1);
      if (k >= 0) crowd.loose.splice(k, 1);
    }
    this.lift(v, 0);
    this.stats.unseen++;
    if (runs(v)) this.away(job); else { this.jobs.delete(v); this.crew.traffic.hide(v); }
  }
  lift(v, roll) {
    if (v.down) { raise(v, roll); if (!roll) standUp(v); this.crew.traffic.reindex(v); }
  }

  // Beside the grips, on the side the bike has fallen to. Is that taken, then over its wheels (`flip`).
  spot(job) {
    const { v, side } = job;
    return this.beside(v, side * (v.down ? job.flip ? .8 : 1.62 : .95), v.down ? [0, .45, -.45][job.shift || 0] : -.1);
  }
  choose(job, solids) {
    const { v, lifter } = job, all = [...solids, v];
    job.base ??= job.side;
    for (const flip of v.down ? [false, true] : [false]) for (let i = 0; i < 3; i++) {
      Object.assign(job, { flip, shift: i, side: flip ? -job.base : job.base });
      const at = this.spot(job);
      if (this.open(at, at, solids, .22) && (apart(at, lifter) < .5 || this.way(lifter, at, all))) return true;
    }
    Object.assign(job, { flip: false, shift: 0, side: job.base });
    return false;
  }
  walk(job, dt) {
    const { v, lifter } = job;
    if (!this.here(lifter) || lifter.mode !== 'walk' && lifter.mode !== 'stand') { job.lifter = null; return this.letGo(job); }
    const mark = job.marks.get(lifter), held = mark ? job.t - mark.t : 0, off = apart(lifter, v);
    // Too far away and no way through: the next one.
    if (off > 12 && held > 5 || job.t - job.from > job.limit) {
      job.no.add(lifter); job.marks.delete(lifter);
      if (lifter === job.rider) job.rider = null;
      if (lifter === job.pillion) job.pillion = null;
      this.release(lifter); this.dismiss(job); job.phase = 'wait';
      return;
    }
    this.second(job, dt);
    const solids = this.solids(job).filter((o) => o !== v);
    if (job.t > (job.look || 0)) { job.look = job.t + 1; job.clear = this.choose(job, solids); }
    if (!job.clear) this.makeRoom(job, solids, dt);
    const there = this.send(job, lifter, this.spot(job), dt, job.t - job.from > 14 ? .9 : .42) && !(lifter.animSpeed > .3);
    // Hemmed in between the vehicles they get through sideways.
    if (!there && !(held > 4 && off < 12)) return;
    job.actor = this.take(job, lifter);
    if (there) return this.begin(job);
    job.path = null; job.phase = 'squeeze';
  }
  begin(job) {
    const { v, actor } = job;
    Object.assign(actor, this.local(v, actor));
    actor.x0 = actor.lx; actor.z0 = actor.lz; actor.turn0 = actor.yaw; actor.t = 0;
    if (v.down) actor.roll = v.roll;
    job.phase = 'raise';
  }
  squeeze(job, dt) {
    const { v, actor } = job, to = this.spot(job);
    this.second(job, dt);
    job.path ||= this.way(actor, to, this.solids(job), .1) || [to];
    const next = job.path[0], d = apart(actor, next), step = Math.min(d, 1.15 * dt);
    if (d > .02) {
      const dir = Math.atan2(next.x - actor.x, next.z - actor.z);
      this.put(actor, actor.x + Math.sin(dir) * step, actor.z + Math.cos(dir) * step, actor.yaw + clamp(angle(dir - actor.yaw), -5 * dt, 5 * dt), 1.15, dt, v.y);
      this.settle(actor, dt);
    }
    if (d - step < .05) { job.path.shift(); if (!job.path.length) this.begin(job); }
  }
  // The other two-wheeler of the crash stands where the lifter has to: its rider paddles it a little out of the way.
  makeRoom(job, solids, dt) {
    const { traffic } = this.crew, at = this.spot(job);
    for (const o of solids) {
      if (o.type !== 'bike' || o.parked || o.vacant || o.down || !o.wreck || o.lane === undefined || Math.hypot(o.wreck.vx, o.wreck.vz) > .1 || this.open(at, at, [o], .4)) continue;
      const s = Math.sin(o.yaw), c = Math.cos(o.yaw), way = (o.x - at.x) * s + (o.z - at.z) * c >= 0 ? 1 : -1, rest = solids.filter((q) => q !== o && q !== o.wreck.o);
      for (const hand of [way, -way]) {
        const end = { x: o.x + s * hand * (o.dims.L / 2 + .15), y: o.y, z: o.z + c * hand * (o.dims.L / 2 + .15) };
        if (!this.open(o, end, rest, .3)) continue;
        o.x += s * hand * .5 * dt; o.z += c * hand * .5 * dt;
        o.wrot = ((o.wrot || 0) + hand * .5 * dt / (o.wr || .3)) % (Math.PI * 2);
        updateLanePosition(traffic, o, 1); traffic.reindex(o);
        break;
      }
    }
  }
  // Where the lifter is, seen from the line of the tyres
  local(v, a) {
    const o = this.beside(v, 0, 0), dx = a.x - o.x, dz = a.z - o.z, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    return { lx: dx * c - dz * s, lz: dx * s + dz * c };
  }
  stand(job, actor, x, z, yaw, speed, dt, act = 'idle') {
    const at = this.beside(job.v, x, z);
    this.put(actor, at.x, at.z, yaw, speed, dt, job.v.y, act);
  }
  put(actor, x, z, yaw, speed, dt, y, act = 'idle') {
    const { root } = actor.avatar;
    actor.x = x; actor.z = z; actor.yaw = yaw;
    const ground = this.ground(x, z, y);
    actor.y = actor.placed ? actor.y + clamp(ground - actor.y, -1.5 * dt, 1.5 * dt) : ground; actor.placed = true;
    root.visible = true;
    root.position.set(actor.x, actor.y, actor.z); root.rotation.set(0, yaw, 0, 'YXZ');
    actor.avatar.move(speed, dt, act, actor.p.gait || 'walk', 0, { groundAt: (px, pz) => this.ground(px, pz, actor.y) });
    root.updateMatrixWorld(true);
  }
  ground(x, z, y) { return (this.world.walkAt || this.world.heightAt).call(this.world, x, z, y + .3); }
  // The bike as it is drawn
  frame(v) {
    const lying = v.down ? lyingAt(v.variant, v.roll) : null, c = Math.cos(v.yaw), s = Math.sin(v.yaw);
    place.set(v.x + (lying ? c * lying.across : 0), v.y + v.lift + (lying?.up || 0), v.z - (lying ? s * lying.across : 0));
    return (this.matrix ||= new THREE.Matrix4()).compose(place, quaternion.setFromEuler(euler.set(v.pitch || 0, v.yaw, v.roll || 0, 'YXZ')), WHOLE);
  }
  // One hand on the grip, the other on the edge of the saddle.
  hands(job, actor, weight) {
    if (weight <= 0) return;
    const { v, side } = job, fit = this.crew.fitOf(v.variant), m = this.frame(v), front = side > 0 ? 'Left' : 'Right', back = side > 0 ? 'Right' : 'Left';
    actor.avatar.handTo(front, point.set(side * fit.bar[0], fit.bar[1] + .02, fit.bar[2]).applyMatrix4(m), weight);
    actor.avatar.handTo(back, point.set(side * .13, fit.hip - .06, fit.rearZ + .06).applyMatrix4(m), weight, 'open');
    actor.avatar.root.updateMatrixWorld(true);
  }

  raise(job, dt) {
    const { v, actor, side } = job, { bones } = actor.avatar;
    actor.t += dt;
    this.second(job, dt);
    this.wide(v, 1.15);
    const face = v.yaw - side * Math.PI / 2, down = !!v.down || actor.roll !== undefined;
    const reach = smoothstep(actor.t, 0, REACH), up = down ? smoothstep(actor.t, REACH, REACH + LIFT) : 1, end = down ? REACH + LIFT + .2 : .55;
    if (v.down) this.lift(v, actor.roll * (1 - up));
    const x = lerp(lerp(actor.x0, side * (down && !job.flip ? 1.42 : .78), reach), side * .78, up), z = lerp(actor.z0, -.08, Math.max(reach * .5, up));
    const pace = Math.abs(x - (actor.lastX ?? x)) / dt; actor.lastX = x;
    this.stand(job, actor, x, z, actor.turn0 + angle(face - actor.turn0) * reach, pace > .12 ? Math.min(pace, .9) : 0, dt, down && up < .3 ? 'crouch' : 'idle');
    if (down) {
      bones.Spine?.rotateX(.62 * reach * (1 - up)); bones.Head?.rotateX(.2 * reach * (1 - up));
      bones.Spine?.updateMatrixWorld(true);
    }
    this.settle(actor, dt);
    this.hands(job, actor, smoothstep(actor.t, .15, REACH));
    if (actor.t < end) return;
    v.roll = 0; actor.t = 0; job.at = job.t;
    job.phase = job.park ? 'turn' : 'mount';
    if (job.park && !this.goal(job)) job.phase = 'leave';
  }
  wide(v, hw) { if (v.wreck?.o) v.wreck.o.hw = hw; }   // the lane beside it keeps off the people

  // The second person comes along and waits behind the bike.
  second(job, dt) {
    const { v } = job, p = job.pillion;
    if (!p || job.park || job.lifter === p || job.on) return;
    if (!p.service) { if (!this.ready(job, p)) return; this.hire(p, 1.5); }
    if (p.mode !== 'walk' && p.mode !== 'stand') { p.service = false; return; }
    if (job.seated) return this.send(job, p, this.beside(v, this.step2(job) * .95, v.pillion.z - .12), dt, .45);
    if (!job.waits || job.t > job.waits.t) {
      // where they are if that is near enough, else behind the bike, on the side they get on from
      const solids = this.solids(job), side = this.step2(job), free = (q) => this.open(q, q, solids, .3), last = job.waits?.at;
      const at = last && free(last) ? last : [[1.2, -1.7], [2, -.9], [0, -2.3], [-1.2, -1.7], [-2.2, -.9]].map(([x, z]) => this.beside(v, x * side, z)).find(free);
      job.waits = { t: job.t + 2.5, at };
    }
    if (job.waits.at) this.send(job, p, job.waits.at, dt, .5);
    return false;
  }
  step2(job) { return job.v.pillion.style === 'aside' ? 1 : job.side; }
  bikeBody(v) {
    const body = this.body ||= new THREE.Object3D();
    this.frame(v).decompose(body.position, body.quaternion, body.scale); body.updateMatrixWorld(true);
    return { x: v.x, y: v.y, z: v.z, yaw: v.yaw, dims: v.dims, body };
  }
  // Getting off, played backwards; the last of it turns into the pose of the traffic's own rider.
  swing(job, actor, person, side, dt) {
    const { v } = job, at = this.beside(v, side * .78, person.z - .1);
    actor.t += dt;
    const k = smoothstep(actor.t, 0, .3), u = 1 - clamp((actor.t - .15) / MOUNT, 0, 1);
    actor.x = lerp(actor.x, at.x, k); actor.z = lerp(actor.z, at.z, k);
    const to = person.style === 'aside' ? v.yaw + side * Math.PI / 2 : v.yaw - side * Math.PI / 2;
    actor.turn0 ??= actor.yaw;
    actor.yaw = to; actor.avatar.root.visible = true;
    this.crew.swing({ pv: this.bikeBody(v), person, avatar: actor.avatar, side, x: actor.x, z: actor.z, to: to + angle(actor.turn0 - to) * (1 - k) }, u, dt, this.world);
    if (person === v.rider) this.hands(job, actor, (1 - k) * .9);
    const w = 1 - smoothstep(u, 0, .42);
    if (w > 0) this.crew.ride(v, person, actor.avatar, this.frame(v), 1, w);
    this.settle(actor, dt);
    return u <= 0;
  }
  mount(job, dt) {
    const { v, actor } = job;
    this.wide(v, 1.15);
    if (!job.seated) {
      this.second(job, dt);
      actor.turn0 = v.yaw - job.side * Math.PI / 2;
      if (this.swing(job, actor, v.rider, job.side, dt)) { job.seated = true; job.at = job.t; }
      return;
    }
    this.crew.ride(v, v.rider, actor.avatar, this.frame(v), 1, 1);
    const p = job.pillion;
    if (v.pillion && !job.on) {
      const there = this.second(job, dt) === true;
      if (there && !(p.animSpeed > .35)) { job.on = this.take(job, p); job.on.t = 0; job.on.side = this.step2(job); }
      // Still on the road, being looked after: the bike goes to them no more than they to it. It clears the lane.
      else if (!this.here(p) || job.t - job.at > (p.service ? 9 : 6) || job.t > 45 && !p.service) { v.pillion = null; this.release(p); job.pillion = null; }
      else return;
    }
    if (job.on && !this.swing(job, job.on, v.pillion, job.on.side, dt)) return;
    this.stats.back++; this.stats.last = job.t;
    this.away(job);
  }
  // On the road again: the traffic's own people sit on it from this very frame.
  away(job) {
    const { v } = job, { pool } = this.crowd;
    for (const { avatar } of job.actors) {
      const hats = []; avatar.root.traverse((o) => { if (o.name === 'helmet') hats.push(o); });
      for (const hat of hats) hat.removeFromParent();
      pool.release({ av: avatar });
    }
    job.actors.length = 0;
    this.wide(v, v.dims.W / 2);
    v.vacant = false; this.living.roadside.vacant.delete(v);
    v.crew.seen = this.crew.frame;
    if (v.ride) v.ride.x = v.ride.z = v.ride.vx = v.ride.vz = 0;
    if (v.mind) v.mind.hold = Math.min(v.mind.hold, this.living.t + .5);
    this.jobs.delete(v);
  }

  // ---------- to the side of the road ----------
  goal(job) {
    const { v } = job, { world } = this, { traffic } = this.crew, path = traffic.paths[v.lane];
    if (!path) return false;
    const q = path.sample(path.nearest(v.x, v.z, v.s, 24), {}), solids = this.solids(job).filter((o) => o !== v);
    const road = (x, z, m) => world.pedestrianRoadAt ? !!world.pedestrianRoadAt(x, z, v.y, m) : !world.offRoad?.(x, z);
    if (!road(v.x, v.z, .45)) return false;   // it lies beside the road as it is
    let best = null, edge = null;
    for (const along of [2, .6, 3.6, -1.2, 5.5, -3]) for (const side of [1, -1]) for (let d = .5; d < 15; d += .4) {
      const c = Math.cos(q.yaw), s = Math.sin(q.yaw), x = v.x + c * side * d + s * along, z = v.z - s * side * d + c * along;
      if (world.bounds?.(x, z, .7, true, v.x, v.y) || world.containsBuilding?.(x, z, .6) || world.wallBetween?.(v.x, v.z, x, z, v.y) || Math.abs(this.ground(x, z, v.y) - v.y) > .6) break;
      const spot = { x, y: v.y, z }, free = this.open(spot, spot, solids, .75) && this.open(v, spot, solids.filter((o) => !(o.speed > .5) && apart(o, v) > 2.4), .3);
      if (!free) continue;
      const cost = d + Math.abs(along - 1.5) * .5 + (job.tried || []).filter((k) => apart(k, spot) < 1.2).length * 20;
      if (!road(x, z, .45) && !world.dividerAt?.(x, z)) {   // best with all of its length on the pavement
        const far = !road(x, z, 1.05), price = cost + (far ? 0 : 4);
        if (!best || price < best.cost) best = { ...spot, cost: price };
        if (far) break; else continue;
      }
      const off = Math.abs((x - q.x) * c - (z - q.z) * s);
      if (!edge || off - Math.abs(along) * .2 > edge.off) edge = { ...spot, off: off - Math.abs(along) * .2 };
    }
    job.to = best || edge; job.stuck = 0;   // between two parapets as far to the side as there is room
    return !!job.to;
  }
  turn(job, dt) {
    const { v, actor, side } = job, k = smoothstep(actor.t += dt, 0, TURN), face = v.yaw - side * Math.PI / 2;
    this.stand(job, actor, side * lerp(.78, .6, k), lerp(-.08, .02, k), face + angle(v.yaw - face) * k, k > .1 && k < .9 ? .35 : 0, dt);
    this.hands(job, actor, 1);
    if (actor.t >= TURN) { job.phase = 'push'; job.pace = 0; job.at = job.t; }
  }
  push(job, dt) {
    const { v, actor, side, to } = job, { traffic } = this.crew, living = this.living, left = apart(v, to);
    this.wide(v, .95);
    const e = angle(Math.atan2(to.x - v.x, to.z - v.z) - v.yaw), was = { x: v.x, z: v.z, yaw: v.yaw };
    job.pace = lerp(job.pace, left < .25 ? 0 : PACE * Math.max(.3, Math.cos(e)) * Math.min(1, left + .35), 1 - Math.exp(-dt * 5));
    v.yaw += clamp(e, -1.15 * dt, 1.15 * dt) * Math.min(1, job.pace * 1.6) * (left < .5 ? 0 : 1);
    v.x += Math.sin(v.yaw) * job.pace * dt; v.z += Math.cos(v.yaw) * job.pace * dt;
    if (!living.clearsOthers(v, living.roadside.blocks().filter((o) => o !== v && o !== v.wreck?.o))) { Object.assign(v, was); job.pace = 0; job.stuck += dt; }
    const d = Math.hypot(v.x - was.x, v.z - was.z);
    v.wrot = ((v.wrot || 0) + d / (v.wr || .3)) % (Math.PI * 2);
    const y = v.y;
    updateLanePosition(traffic, v, 1); traffic.reindex(v);
    // each wheel on the ground it stands on: up the kerb with the front one first
    const s = Math.sin(v.yaw) * WHEELS, c = Math.cos(v.yaw) * WHEELS, front = this.ground(v.x + s, v.z + c, y), rear = this.ground(v.x - s, v.z - c, y);
    v.y = y + clamp((front + rear) / 2 - y, -.9 * dt, .9 * dt);
    v.pitch = (v.pitch || 0) + clamp(-Math.atan2(front - rear, 2 * WHEELS) - (v.pitch || 0), -1.1 * dt, 1.1 * dt);
    this.stand(job, actor, side * .6, .02, v.yaw, d / dt, dt);
    actor.avatar.bones.Spine?.rotateX(.12); actor.avatar.bones.Spine?.updateMatrixWorld(true);
    this.hands(job, actor, 1);
    if (left < .3 && job.pace < .12 || job.t - job.at > 40) job.phase = 'leave';
    else if (job.stuck > 4) { (job.tried ||= []).push(to); if (job.tried.length > 6 || !this.goal(job)) job.phase = 'leave'; }
  }
  // It stands there on its side stand. Nobody drives it any more; out of sight the traffic takes it back.
  leave(job) {
    const { v } = job;
    this.wide(v, v.dims.W / 2); v.roll = .14;
    this.stats.parked++; this.stats.last = job.t;
    if (v.wreck) v.wreck.stood = true;
    for (const actor of [...job.actors]) this.give(job, actor);
    for (const p of [job.rider, job.pillion]) this.release(p);
    this.dismiss(job);
    job.rider = job.pillion = null; job.phase = 'parked';
  }
  // Knocked back on the road it is seen to again.
  parked(job) {
    const { wreck } = job.v;
    if (wreck && Math.hypot(wreck.vx, wreck.vz) > .8) { wreck.stood = false; job.phase = 'wait'; job.t = TAKEOVER - 6; job.tried = null; }
  }
}
