import { say } from './street-voice.js';
import { onDuty } from '../sim/minds.js';
import { rng } from '../core/geo.js';
import { circleOBB, sameLevel, vehicleBox } from '../core/collision.js';

// What people on foot make of the things that happen around them: fear by distance and nerve, a step aside
// for a car, a crowd round a crash, a hand for the injured, a phone held up, and a memory of who did it.
// A person busy with one of these stays in 'stand' and carries a `deed`; crowd.js moves them with the
// direction and pace returned by step(), through the same walls, neighbours and kerbs as any walk.
const R = rng(6151 ^ (Number(new URLSearchParams(globalThis.location?.search).get('simSeed')) >>> 0));
const rr = (a, b) => a + R() * (b - a);
const CALM = new Set(['stand', 'walk', 'follow', 'sit', 'watch', 'crossWait']);
const FREE = new Set(['stand', 'walk']);
const COMES = new Set(['look', 'return', 'shock']);   // what somebody leaves off to help
const IDLE = new Set(['idle', 'idle2', 'fold', 'phoneI', 'pace', 'talk', 'talkI', 'agree', 'yes', 'headShake']);

// kind: severity, how far beyond the danger radius heads turn
const DANGER = { blast: [1, 2.6], fire: [0.72, 2], runover: [0.8, 1.9], crash: [0.45, 1.8], fight: [0.38, 1.7], threat: [0.5, 1.5], drag: [0.42, 1.8], shot: [1, 2.5] };
// kind: nearest and farthest place to stand and look from, how far word travels, seconds it stays interesting, onlookers
const SCENES = {
  blast: [11, 16, 72, 60, 20], fire: [9.5, 14, 58, 45, 16], crash: [3.6, 6.4, 26, 34, 11],
  casualty: [1.9, 3.7, 24, 40, 10], quarrel: [2.4, 4.6, 17, 30, 8],
};

export class StreetSense {
  constructor(crowd) {
    this.crowd = crowd;
    this.scenes = [];
    this.t = 0;
    this.out = [null, 0];
    this.spot = { x: 0, z: 0 };
    this.lookAt = 0;
    this.turn = 0;
    this.stats = { alarms: 0, fled: 0, cowered: 0, froze: 0, filmed: 0, helped: 0, gathered: 0, aside: 0, scolded: 0, threatened: 0, bumped: 0, splashed: 0 };
  }

  // 0 runs from anything, 1 walks towards it.
  nerve(p) {
    if (p.nerve !== undefined) return p.nerve;
    const a = this.crowd.living?.pedestrian(p).traits;
    let n = a ? 0.45 * a.confidence + 0.35 * (1 - a.fear) + 0.2 * a.aggression : this.crowd.hashOf(p, 41);
    if (p.role === 'elder') n *= 0.7;
    return (p.nerve = n);
  }

  gesture(p, kind, duration, side = 'Right') {
    const g = (p.gesture ||= { kind: null, elapsed: 0, duration: 0, side });
    g.kind = kind; g.elapsed = 0; g.duration = duration; g.side = side;
  }

  say(p, key, strength = 0.7, urgent = false) {
    say(this.crowd, p, key, strength, urgent);
  }

  // ---------- being frightened ----------
  // Everybody hears it at their own moment, so a crowd never turns or bolts on one frame.
  alarm(kind, x, z, r, y, except, player = false) {
    const [power, hear] = DANGER[kind] || DANGER.fight, reach = r * hear, tall = kind === 'blast' ? 7 : 1.6;
    this.stats.alarms++;
    for (const q of this.crowd.people) {
      if (q === except) continue;
      const dx = q.x - x, dz = q.z - z;
      if (Math.abs(dx) > reach || Math.abs(dz) > reach || !CALM.has(q.mode) && q.mode !== 'flee' && q.mode !== 'crossing') continue;
      if (y !== undefined && Math.abs(q.y - y) > tall) continue;
      const d = Math.hypot(dx, dz);
      if (d > reach) continue;
      if (player && d < r) q.wary = this.t + 90;
      if (q.mode === 'flee' && kind !== 'blast') continue;
      if (q.mode === 'watch' && r < 10) continue;   // came for the fight
      const s = (q.startle ||= {});
      if (s.on && s.power >= power && s.at > this.t) continue;
      const wake = this.crowd.personality(q)[2];
      s.on = true; s.kind = kind; s.x = x; s.z = z; s.r = r; s.power = power; s.d = d;
      s.at = this.t + 0.06 + 0.38 * (1 - wake) * this.crowd.hashOf(q, 43) + 0.012 * d;
      if (kind === 'blast' && d < r) q.flinch = Math.max(q.flinch || 0, 0.8 * (1 - d / r) + 0.2);
    }
  }

  react(p) {
    const s = p.startle, k = 1 - s.d / s.r;
    s.on = false;
    if (!CALM.has(p.mode) && p.mode !== 'crossing' && p.mode !== 'flee') return;
    const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz) || 1;
    if (k <= 0 || onDuty(p)) {
      // Too far off to be in danger, or paid to stand there: look round.
      const n = (p.attention ||= {});
      n.x = s.x; n.z = s.z; n.respond = this.t; n.until = this.t + rr(1.6, 4.5); n.gesture = null;
      if (p.mode === 'stand' && !p.deed && p.zone !== 'keeper') p.look = Math.atan2(-dx, -dz);
      return;
    }
    const n = this.nerve(p), fear = s.power * (0.42 + 0.8 * k) - 0.62 * n + rr(-0.12, 0.12);
    const crossing = p.mode === 'crossing' || p.mode === 'crossWait' || !!p.streetCrossing;
    if (!crossing && p.mode !== 'flee' && fear > 0.34 && (p.role === 'elder' ? R() < 0.45 : k > 0.35 && R() < 0.24)) {
      this.start(p, 'cower', rr(1.8, 4.2)); p.act = 'crouch';
      this.gesture(p, 'cover', 9); this.stats.cowered++;
      p.fx = dx / d; p.fz = dz / d;
      return;
    }
    if (fear > 0.13 || crossing || p.mode === 'flee') {
      this.flee(p, dx / d, dz / d, s.power > 0.7 ? rr(4, 7.5) : rr(2.4, 4.6));
      if (fear > 0.3 && R() < 0.4) this.gesture(p, 'arms', rr(1.6, 3.4));
      if (R() < 0.35) this.say(p, s.kind === 'blast' || s.kind === 'fire' ? (R() < 0.4 ? 'fire' : 'fear') : 'fear', 0.8);
      this.stats.fled++;
      return;
    }
    if (p.mode === 'watch') return;
    this.start(p, 'shock', rr(1.6, 3.6));
    p.tx = s.x; p.tz = s.z;
    if (s.power > 0.7 && R() < 0.6) this.gesture(p, 'head', rr(1.4, 3));
    this.stats.froze++;
  }

  flee(p, fx, fz, time) {
    this.drop(p);
    if (p.mode === 'sit' && p.zone !== 'follow') p.y = this.crowd.layout ? this.crowd.layout.standY(p) : p.y;
    p.mode = 'flee'; p.timer = time; p.fx = fx; p.fz = fz;
    p.escape = null; p.streetCrossing = null; p.chat = false; p.act = 'idle';
  }

  fires(p, r) {
    return this.scenes.filter((s) => (s.kind === 'fire' || s.kind === 'blast' && this.t - (s.start ?? this.t) < 6) && Math.hypot(s.x - p.x, s.z - p.z) < r && Math.abs(s.y - p.y) < 3);
  }
  burningNear(p, r) { return this.fires(p, r).length > 0; }

  // Out of breath and out of danger: turn round, look at what it was, and then go back to one's own business.
  settle(p, dir) {
    p.ran = false;
    if (p.exDriver || p.driver || p.service || p.zone === 'road' || p.zone === 'follow' || p.leaving || p.deed) return;
    // Somebody a creeping car has edged off the footpath has not been frightened. They have something to say.
    const x = p.homeX, z = p.homeZ;
    if (p.edged > this.t) { p.edged = 0; this.scold(p, p.edgedBy, 'scold'); p.homeX = x; p.homeZ = z; return; }
    this.start(p, 'shock', rr(1.6, 5));
    p.homeX = x; p.homeZ = z;
    p.tx = p.x - Math.sin(dir) * 9; p.tz = p.z - Math.cos(dir) * 9;
    const r = this.crowd.hashOf(p, 61);
    if (r < 0.3) this.gesture(p, 'head', rr(1.2, 2.4)); else if (r < 0.5) this.gesture(p, 'point', rr(1, 2));
  }

  // ---------- deeds ----------
  start(p, deed, time) {
    if (!p.deed) { p.homeX = p.x; p.homeZ = p.z; }
    if (p.mode === 'sit') p.y = this.crowd.layout ? this.crowd.layout.standY(p) : p.y;
    p.deed = deed; p.deedUntil = this.t + time; p.mode = 'stand'; p.act = 'idle'; p.held = 0; p.nextAct = 0;
    p.path.length = 0; p.chat = false; p.streetCrossing = null; p.escape = null;
    if (p.trip) p.trip.x = NaN;
  }

  drop(p) {
    if (!p.deed) return;
    p.deed = null; p.scene = null; p.target = null; p.path.length = 0;
    if (p.gesture) p.gesture.kind = null;
    p.act = 'idle';
    if (p.timer > 1e6) p.timer = rr(0.4, 2);   // was settled for good: sits down or joins their people again
  }

  // Back to where they were before it all started, then on with the day.
  finish(p) {
    for (const s of this.scenes) {
      // Not back to where the fire still is.
      if ((s.kind !== 'fire' && s.kind !== 'blast') || Math.hypot(s.x - p.homeX, s.z - p.homeZ) > 11) continue;
      p.deed = 'shock'; p.scene = null; p.tx = s.x; p.tz = s.z; p.act = this.crowd.hashOf(p, 59) < 0.5 ? 'fold' : 'idle';
      p.deedUntil = this.t + rr(3, 7);
      return;
    }
    const far = Math.hypot(p.homeX - p.x, p.homeZ - p.z);
    // Whoever only got a fright has not seen anything yet, and may still walk over with the others.
    if (p.deed !== 'shock') p.sated = this.t + rr(18, 40);
    this.drop(p);
    p.mode = 'stand'; p.timer = rr(0.2, 1.4);
    if (far > 0.9 && far < 60) { p.deed = 'return'; p.deedUntil = this.t + 8 + far; p.held = 0; }
  }

  step(p, dt) {
    const out = this.out, t = this.t;
    let dir = p.look, want = 0;
    switch (p.deed) {
      case 'cower':
        dir = p.yaw;
        if (t > p.deedUntil) { this.flee(p, p.fx, p.fz, rr(3, 6)); dir = Math.atan2(p.fx, p.fz); }
        break;
      case 'shock':
        dir = Math.atan2(p.tx - p.x, p.tz - p.z);
        if (t > p.deedUntil) this.finish(p);
        break;
      case 'aside': case 'return': {
        const x = p.deed === 'return' ? p.homeX : p.tx, z = p.deed === 'return' ? p.homeZ : p.tz;
        const d = Math.hypot(x - p.x, z - p.z);
        p.held = d > 0.4 && (p.animSpeed || 0) < 0.12 ? p.held + dt : 0;
        if (d > 0.4 && p.held < 1.6 && t < p.deedUntil && (p.deed === 'aside' || this.approach(p, x, z, dt))) {
          dir = p.deed === 'aside' ? Math.atan2(x - p.x, z - p.z) : out[0];
          want = p.deed === 'aside' ? 2.3 : Math.min(p.v, d * 1.6 + 0.4);
        } else if (p.deed === 'return') { this.drop(p); p.timer = rr(0.2, 1); p.look = p.yaw; }
        else this.scold(p, p.target, 'scold');
        break;
      }
      case 'scold': {
        const q = p.target;
        if (!q || t > p.deedUntil || Math.hypot(q.x - p.x, q.z - p.z) > 26) { this.finish(p); break; }
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        dir = Math.atan2(q.x - p.x, q.z - p.z);
        if (p.nerve > 0.62 && d > 2.2 && d < 8) want = 1.05;
        if (!p.gesture?.kind && t > p.nextAct) { p.nextAct = t + rr(0.4, 1.2); this.gesture(p, R() < 0.7 ? 'scold' : 'what', rr(1, 2)); }
        break;
      }
      case 'easy': {
        const q = p.target;
        if (!q || t > p.deedUntil) {
          const dx = p.x - (q?.x ?? p.x), dz = p.z - (q?.z ?? p.z - 1), d = Math.hypot(dx, dz) || 1;
          this.flee(p, dx / d, dz / d, rr(2.6, 5));
          break;
        }
        dir = Math.atan2(q.x - p.x, q.z - p.z);
        break;
      }
      case 'look': this.onlook(p, dt); dir = out[0]; want = out[1]; break;
      case 'help': this.tend(p, dt); dir = out[0]; want = out[1]; break;
      default: this.drop(p);
    }
    out[0] = dir; out[1] = want;
    return out;
  }

  onlook(p, dt) {
    const s = p.scene, out = this.out, t = this.t;
    out[0] = p.yaw; out[1] = 0;
    if (!s || s.over || t > p.deedUntil) return this.finish(p);
    const face = Math.atan2(s.x - p.x, s.z - p.z), d = Math.hypot(p.tx - p.x, p.tz - p.z), there = d <= 0.5;
    if (!there && !this.approach(p, p.tx, p.tz, dt)) {
      if (Math.hypot(s.x - p.x, s.z - p.z) > SCENES[s.kind][1] + 14) return this.finish(p);   // no way through, and nothing to see from here
      p.tx = p.x; p.tz = p.z;
    } else if (!there) {
      out[1] = Math.min(s.kind === 'quarrel' ? p.v * 1.1 : p.hurry ? 2.7 : p.v * 1.25, d * 1.6 + 0.35);
      p.act = 'idle';
      return;
    }
    out[0] = face;
    if (t < p.nextAct) return;
    p.nextAct = t + rr(2, 5);
    // The spread of what a Patna crowd does at a scene. Neighbours draw separately.
    const r = R(), grim = s.kind === 'casualty' || s.kind === 'blast' || s.kind === 'fire';
    if (p.films ?? (p.films = this.crowd.hashOf(p, 47) < 0.38 && p.role !== 'elder')) {
      if (p.act !== 'film') this.stats.filmed++;
      p.act = 'film'; p.nextAct = t + rr(5, 11);
    } else if (!s.called && r < 0.5 && grim) { s.called = true; p.act = 'phoneI'; p.nextAct = t + rr(6, 9); this.say(p, 'police', 0.7); }
    else if (r < 0.16) { p.act = 'idle'; this.gesture(p, 'point', rr(1.2, 2.2)); }
    else if (r < 0.3 && grim) { p.act = 'idle'; this.gesture(p, 'head', rr(1.3, 2.6)); }
    else if (r < 0.52) p.act = R() < 0.5 ? 'talk' : 'talkI';
    else if (r < 0.7) p.act = 'fold';
    else p.act = ['headShake', 'no', 'agree', 'idle', 'idle2'][(R() * 5) | 0];
  }

  // Something solid where they mean to stand: a wall, a stall, a car at the kerb.
  solid(x, z, y, r) {
    const W = this.crowd.world;
    for (const w of W.walkerWalls ? W.walkerWalls(x, z) : W.near(z)) if (circleOBB(x, z, r, w, undefined, y)) return true;
    return this.standing(x, z, y, 1).some((box) => circleOBB(x, z, r + .1, box));
  }
  standing(x, z, y, r) {
    const cars = this.traffic ? this.traffic.near(x, z, r + 8, []) : [];
    if (this.parked) for (const v of this.parked) if (Math.abs(v.x - x) < r + 8 && Math.abs(v.z - z) < r + 8) cars.push(v);
    return cars.filter((v) => (v.speed || 0) < 1 && sameLevel(y, 1.5, v)).map((v) => vehicleBox(v));
  }

  // On foot to x, z: straight while the way is clear, else by the way round that any walker would take. False when
  // there is none. `road`: over the carriageway if need be, for somebody who lies hurt on it.
  approach(p, x, z, dt, road = false) {
    const { crowd, out, t } = this, trip = (p.trip ||= {}), way = p.path;
    if (!(Math.hypot(trip.x - x, trip.z - z) < .6)) {
      way.length = 0;
      Object.assign(trip, { x, z, best: Infinity, still: 0, tries: 0, look: 0 });
    }
    while (way.length && Math.hypot(way[0].x - p.x, way[0].z - p.z) < .42) { way.shift(); trip.best = Infinity; trip.still = trip.look = 0; }
    const to = way[0] || trip, d = Math.hypot(to.x - p.x, to.z - p.z);
    if (d < trip.best - .1) { trip.best = d; trip.still = 0; } else trip.still += dt;
    out[0] = Math.atan2(to.x - p.x, to.z - p.z);
    const stuck = trip.still > .8;
    if (!stuck && (way.length || t < trip.look) || t < (crowd.detourAt || 0)) return true;
    trip.look = t + .4;
    const cars = this.standing(p.x, p.z, p.y, 8);
    if (!stuck && !this.inTheWay(p, x, z, cars)) return true;
    if (stuck && ++trip.tries > 4) return false;
    crowd.detourAt = t + .1;
    way.length = 0; way.push({ x, z });
    const round = crowd.wayRound(p, crowd.people, !road && !!crowd.world.pedestrianRoadAt, cars);
    way.length = 0;
    if (!round) return !stuck;
    way.push(...round);
    trip.best = Infinity; trip.still = 0;
    out[0] = Math.atan2(way[0].x - p.x, way[0].z - p.z);
    return true;
  }
  inTheWay(p, x, z, cars) {
    const W = this.crowd.world, d = Math.hypot(x - p.x, z - p.z), end = Math.min(5, d - .9);
    for (let k = .8; k < end; k += .4) {
      const qx = p.x + (x - p.x) * k / d, qz = p.z + (z - p.z) * k / d;
      for (const w of W.walkerWalls ? W.walkerWalls(qx, qz) : W.near(qz)) if (circleOBB(qx, qz, .3, w, undefined, p.y)) return true;
      for (const box of cars) if (circleOBB(qx, qz, .45, box)) return true;
    }
    return false;
  }

  // The place to kneel: beside the chest, at the shoulders or at the hip, on the given side of somebody on their back.
  beside(v, side) {
    const at = (this.knee ||= { x: 0, z: 0 }), s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    for (const along of [-.35, -.75, .1]) {
      at.x = v.x + c * .82 * side + s * along; at.z = v.z - s * .82 * side + c * along;
      if (!this.solid(at.x, at.z, v.y, .2)) return at;
    }
    return null;
  }
  // The side they come from, unless somebody kneels there already or there is no room.
  sideOf(p, v, people) {
    const near = (p.x - v.x) * Math.cos(v.yaw) - (p.z - v.z) * Math.sin(v.yaw) >= 0 ? 1 : -1;
    for (const side of [near, -near]) if (!people.some((q) => q !== p && q.deed === 'help' && q.scene?.ref === v && q.aide === side) && this.beside(v, side)) return side;
    return 0;
  }

  tend(p, dt) {
    const s = p.scene, v = s?.ref, out = this.out, t = this.t;
    out[0] = p.yaw; out[1] = 0;
    if (!v || s.over || t > p.deedUntil || v.mode !== 'down') return this.finish(p);
    if (!p.knelt) {
      const at = this.beside(v, p.aide), s1 = Math.sin(v.yaw), c1 = Math.cos(v.yaw);
      let x = at?.x ?? v.x, z = at?.z ?? v.z;
      // From the other side they go round by the feet or the head, not over the body.
      const over = ((p.x - v.x) * c1 - (p.z - v.z) * s1) * p.aide, along = (p.x - v.x) * s1 + (p.z - v.z) * c1;
      if (over < .3 && along > -2 && along < 1.1) {
        const end = along < -.5 ? -2.3 : 1.35;
        x = v.x + s1 * end + c1 * .55 * p.aide; z = v.z + c1 * end - s1 * .55 * p.aide;
      }
      const d = Math.hypot(x - p.x, z - p.z);
      if (d > 0.34) {
        if (this.approach(p, x, z, dt, true)) { out[1] = Math.min(p.path.length ? 2.2 : 3.2, d * 1.8 + 0.3); return; }
        out[1] = 0;
        if (d > 0.8) { p.barred = s.id; return this.finish(p); }   // no way to them
      }
    }
    out[0] = Math.atan2(v.x - p.x, v.z - p.z);
    p.act = 'crouch';
    if (!p.knelt) { p.knelt = true; v.tended = true; this.stats.helped++; this.say(p, 'help', 0.75); }
  }

  scold(p, target, line) {
    p.edged = 0;
    if (!target) return this.finish(p);
    this.start(p, 'scold', rr(2.2, 4.4));
    p.target = target;
    this.gesture(p, 'scold', rr(1.2, 2.2));
    this.say(p, line, 0.75);
    this.stats.scolded++;
  }

  // ---------- scenes ----------
  scene(kind, x, y, z, ref = null) {
    let s = this.scenes.find((q) => !q.over && (q.kind === 'casualty') === (kind === 'casualty') && Math.abs(q.y - y) < 3 && Math.hypot(q.x - x, q.z - z) < 9 && (!ref || !q.ref || q.ref === ref || kind !== 'casualty'));
    const spec = SCENES[kind];
    if (s) {
      if (SCENES[s.kind][0] < spec[0]) { s.kind = kind; s.start = this.t; }   // the fire has reached the tank: it begins again
      s.until = Math.max(s.until, this.t + spec[3]);
      s.ref ||= ref;
      return s;
    }
    if (this.scenes.length >= 6) {
      // Several hurt at once must not push out the fire that hurt them.
      const at = this.scenes.findIndex((q) => q.kind !== 'fire' && q.kind !== 'blast'), [old] = this.scenes.splice(Math.max(0, at), 1);
      old.over = true;
    }
    s = { id: this.made = (this.made || 0) + 1, kind, x, y, z, ref, until: this.t + spec[3], over: false, called: false, n: 0, aides: 0 };
    this.scenes.push(s);
    return s;
  }

  // A place on the ring that is off the carriageway, nearest to the way they come from.
  place(p, s, near, far) {
    const W = this.crowd.world, a0 = Math.atan2(p.x - s.x, p.z - s.z), out = this.spot;
    for (let k = 0; k < 9; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.33 + rr(-0.1, 0.1), r = rr(near, far) + (k > 4 ? 2.5 : 0);
      const x = s.x + Math.sin(a) * r, z = s.z + Math.cos(a) * r;
      if (W.pedestrianRoadAt?.(x, z, p.y) || W.bounds?.(x, z, 0.4, true, x, p.y)) continue;
      if ((W.walkerWalls ? W.walkerWalls(x, z) : W.near(z)).some((o) => Math.hypot(o.x - x, o.z - z) < Math.min(o.hw, o.hl) + 0.4)) continue;
      out.x = x; out.z = z;
      return true;
    }
    return false;
  }

  // They walk straight there: nobody sets off towards a wall, or over the carriageway unless somebody lies hurt on it.
  openWay(p, to, toRoad = false) {
    const W = this.crowd.world, d = Math.hypot(to.x - p.x, to.z - p.z), n = Math.ceil(d / 3);
    for (let i = 1; i < n; i++) {
      const x = p.x + (to.x - p.x) * i / n, z = p.z + (to.z - p.z) * i / n;
      if (!toRoad && W.pedestrianRoadAt?.(x, z, p.y) || W.bounds?.(x, z, .3, true, p.x, p.y)) return false;
    }
    return true;
  }

  // Nobody's business but their own at the moment, and able to walk over.
  free(p, s) {
    return FREE.has(p.mode) && !onDuty(p) && !p.leaving && !p.shelter && !p.boarding && !p.streetCrossing && !p.exDriver && !p.driver && !p.startle?.on &&
      p.zone !== 'keeper' && p.zone !== 'jog' && p.zone !== 'follow' && Math.abs(p.y - s.y) < 2.2;
  }

  gather(people) {
    const t = this.t, crowd = this.crowd, wet = crowd.raining, W = crowd.world;
    for (let i = this.scenes.length - 1; i >= 0; i--) {
      const s = this.scenes[i], v = s.ref;
      if (v) { s.x = v.x; s.z = v.z; if (v.mode !== undefined && v.mode !== 'down' && s.kind === 'casualty') s.until = Math.min(s.until, t + 4); }
      if (t > s.until || (v && v.active === false)) { s.over = true; this.scenes.splice(i, 1); continue; }
      const [near, far, reach, , cap] = SCENES[s.kind];
      s.n = 0; s.aides = 0;
      for (const p of people) if (p.scene === s) p.deed === 'help' ? s.aides++ : s.n++;
      if (s.start === undefined) s.start = t;
      // The hurt first: the nearest who has the heart for it, then one more. The longer somebody lies there alone, the
      // less heart it takes. Nobody goes to them beside a car on fire.
      if (v?.mode === 'down' && s.aides < 2 && t - s.start > 1.8 && t > (s.nextAide || 0) && !this.fires(v, 6).length) {
        const alone = s.aides ? 0 : t - s.start, heart = alone > 4 ? .15 : .3, share = alone > 4 ? 1 : .6;
        let best = null, near = 26;
        for (const p of people) {
          if (p === v || p.barred === s.id || p.deed && !COMES.has(p.deed) || !this.free(p, s) || crowd.hashOf(p, 53) > share || this.nerve(p) < heart) continue;
          const d = Math.hypot(p.x - s.x, p.z - s.z);
          if (d < near && this.openWay(p, s, true)) { best = p; near = d; }
        }
        const side = best && this.sideOf(best, v, people);
        if (side) {
          this.drop(best);
          this.start(best, 'help', 45);
          best.scene = s; best.aide = side; best.knelt = false; best.hurry = true; s.aides++;
          s.nextAide = t + rr(1.2, 3.2);   // two never set off on the same moment
        } else if (best) best.barred = s.id;
      }
      // Nobody gets to their feet a step before help arrives.
      if (s.aides && v.mode === 'down' && !v.tended && t - s.start < (v.owns ? 8 : 24)) v.timer = Math.max(v.timer, 1.5);
      if (t - s.start < (s.kind === 'blast' ? 5 : 1.1)) continue;   // nobody walks up while it is still going off
      for (const p of people) {
        if (s.n >= (wet ? cap >> 1 : cap)) break;
        if (p.deed && p.deed !== 'return' || p.sated > t || p === v || !this.free(p, s)) continue;
        const d = Math.hypot(p.x - s.x, p.z - s.z);
        if (d > reach || d < 0.6) continue;
        // The first few hesitate least: an empty ring round a burning car looks deserted.
        if (R() > (s.n < 6 ? s.kind === 'blast' ? 3.4 : 2.2 : 1) * (0.16 + 0.3 * crowd.personality(p)[2]) * (wet ? 0.35 : 1) * (1.25 - d / reach) * (d > 34 ? .3 : 1)) continue;
        if (!this.place(p, s, near, far) || !this.openWay(p, this.spot)) {
          // From across the road they watch where they are.
          if (d < near || d > far + 10 || W.pedestrianRoadAt?.(p.x, p.z, p.y)) continue;
          this.spot.x = p.x; this.spot.z = p.z;
        }
        this.start(p, 'look', rr(9, 26));
        p.deedUntil += Math.max(0, d - 14) / 1.4;   // the way there is not part of the watching
        p.scene = s; p.hurry = (R() < 0.4 || d > 30) && s.kind !== 'quarrel';
        p.tx = this.spot.x; p.tz = this.spot.z; s.n++; this.stats.gathered++;
      }
    }
  }

  // ---------- the player among them ----------
  // `walker` is the player on foot (null otherwise), `car` the entry of the player's own car in the threats.
  meet(people, walker, car, dt) {
    const t = this.t;
    if (walker) {
      const fx = Math.sin(walker.yaw), fz = Math.cos(walker.yaw), armed = walker.alert > 0 || (walker.av?.fw || 0) > 0.4;
      for (const p of people) {
        const dx = p.x - walker.x, dz = p.z - walker.z;
        if (Math.abs(dx) > 5.5 || Math.abs(dz) > 5.5 || Math.abs(p.y - walker.y) > 0.9 || onDuty(p)) continue;
        const d = Math.hypot(dx, dz), front = (dx * fx + dz * fz) / (d || 1), free = (FREE.has(p.mode) || p.mode === 'sit') && !p.streetCrossing && !p.boarding;
        if (!free) { p.staredAt = 0; continue; }
        if (armed && d < 3.3 && front > 0.72) {
          if (p.deed === 'scold' && p.target === walker) {
            // He has been warned and the fists are still up.
            if (t - (p.dared ||= t) > 2.2 && d < 2.6) { this.drop(p); p.mode = 'fight'; p.timer = rr(7, 12); p.cd = 0.5; p.angry = 2; p.dared = 0; }
          } else if (p.deed !== 'easy' && !(p.dared > t - 6)) {
            p.dared = t; p.wary = t + 90; this.stats.threatened++;
            if (this.nerve(p) > 0.6 && p.role !== 'elder') { this.scold(p, walker, 'stare'); p.deedUntil = t + 6; }
            else { this.start(p, 'easy', rr(0.7, 1.6)); p.target = walker; this.gesture(p, 'easy', 2.4); this.say(p, 'calm', 0.6); }
          }
          continue;
        }
        if (walker.speed > 0.9 && d < 0.86 && front > 0.25 && !(p.bumped > t)) {
          p.bumped = t + 3; this.stats.bumped++;
          const hard = walker.speed > 3.2;
          p.flinch = hard ? 0.75 : 0.42; p.heavy = hard;
          p.kx = dx / (d || 1) * (hard ? 1.6 : 0.7); p.kz = dz / (d || 1) * (hard ? 1.6 : 0.7);
          if (hard || this.nerve(p) > 0.4) { this.scold(p, walker, 'bump'); p.deedUntil = t + rr(1.4, 2.6); }
          continue;
        }
        if (p.deed) continue;
        if (p.wary > t && !(p.sated > t) && d < 5) {
          p.sated = t + 12;
          if (this.nerve(p) > 0.6) this.scold(p, walker, 'scold');
          else this.flee(p, dx / d, dz / d, rr(1.8, 3.4));
          continue;
        }
        p.staredAt = walker.speed < 0.1 && d < 2.6 && front > 0.92 ? (p.staredAt || 0) + dt : 0;
        if (p.staredAt > 2.6 && !(p.sated > t)) {
          p.staredAt = 0; p.sated = t + 9;
          this.start(p, 'scold', rr(1.8, 3)); p.target = walker;
          this.gesture(p, 'what', rr(1.4, 2.2)); this.say(p, p.zone === 'keeper' ? 'vendor' : 'stare', 0.6);
        }
      }
    }
    if (car) {
      const v = Math.hypot(car.vx, car.vz), moving = v > 0.35, fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
      const hooting = this.hoot > t;
      if (!moving && !hooting) return;
      const back = moving && car.vx * fx + car.vz * fz < 0 ? -1 : 1, half = (car.dims?.W || 1.8) / 2, long = (car.dims?.L || 4) / 2;
      const reach = long + Math.min(9, 2.2 + v * 1.5) + (hooting ? 4 : 0);
      for (const p of people) {
        const dx = p.x - car.x, dz = p.z - car.z;
        if (Math.abs(dx) > 14 || Math.abs(dz) > 14 || Math.abs(p.y - car.y) > 1.3 || p.boarding) continue;
        const ahead = (dx * fx + dz * fz) * back, side = dx * fz - dz * fx;
        if (ahead < long * 0.5 || ahead > reach || Math.abs(side) > half + 0.55 || p.deed === 'aside' || !(FREE.has(p.mode) || p.mode === 'sit') || p.streetCrossing) continue;
        const s = side >= 0 ? 1 : -1, move = half + 1.25 - Math.abs(side);
        this.start(p, 'aside', 3);
        p.tx = p.x + fz * s * move; p.tz = p.z - fx * s * move; p.target = car; p.wary = t + 30;
        if (v < 6) { p.edged = t + 9; p.edgedBy = car; }
        this.stats.aside++;
      }
    }
  }

  // A wheel through standing water. Whoever gets it shouts after the car.
  splash(p, th, side) {
    if (!FREE.has(p.mode) || p.deed || p.splashed > this.t || p.inShelter) return;
    p.splashed = this.t + 14; p.flinch = 0.6; this.stats.splashed++;
    p.kx = side * (th.vz / th.spd) * 0.7; p.kz = -side * (th.vx / th.spd) * 0.7;
    const at = {};
    at.x = th.x + th.vx * 3; at.z = th.z + th.vz * 3;
    if (this.nerve(p) > 0.3) this.scold(p, at, 'scold');
  }

  // ---------- ordinary minutes ----------
  // Nobody waits like a statue, and no two neighbours the same way: arms folded, a call, a stretch, a word with the
  // person beside them. Hawkers call to whoever passes, devotees join their hands, the constable keeps traffic moving.
  idle(people, walker, threats) {
    const t = this.t, n = people.length;
    if (!n) return;
    const share = Math.min(n, 48);
    for (let i = 0; i < share; i++) {
      const p = people[(this.turn = (this.turn + 1) % n)];
      if (p.mode === 'walk' && !p.deed && !p.hurry && p.sidewalk && !p.sidewalk.maidan) { this.pray(p); continue; }
      if (p.mode !== 'stand' || p.deed || p.gesture?.kind || p.attention || p.fidget > t || p.umbO > 0.02 || p.coverO > 0.02 || p.service || p.startle?.on) continue;
      const r = R();
      if (p.role === 'police') { p.fidget = t + rr(2.5, 6); this.direct(p, threats, r); continue; }
      if (p.zone === 'keeper') { p.fidget = t + rr(5, 13); this.hawk(p, people, walker, r); continue; }
      if (p.zone === 'devotee') { p.fidget = t + rr(7, 22); if (r < 0.7) this.gesture(p, 'greet', rr(2.6, 5)); continue; }
      if (p.G || p.chat || p.phone || p.boarding || p.zone === 'stall' || p.zone === 'follow' || p.timer < 2.5 || !IDLE.has(p.act || 'idle')) continue;
      p.fidget = t + rr(6, 19);
      let mate = null;
      if (r < 0.42) for (const q of people) {
        if (q === p || q.mode !== 'stand' || q.deed || q.chat || q.phone || q.zone === 'keeper' || onDuty(q) || !IDLE.has(q.act || 'idle') || q.timer < 4) continue;
        const d = Math.hypot(q.x - p.x, q.z - p.z);
        if (d < 1.7 && Math.abs(q.y - p.y) < 0.6) { mate = q; break; }
      }
      if (mate) {
        // A few words: one talks with their hands, the other nods. Next time it may be the other way round.
        p.look = Math.atan2(mate.x - p.x, mate.z - p.z); mate.look = Math.atan2(p.x - mate.x, p.z - mate.z);
        p.act = R() < 0.5 ? 'talk' : 'talkI'; mate.act = ['agree', 'idle', 'fold', 'yes', 'headShake'][(R() * 5) | 0];
        mate.fidget = t + rr(4, 9); p.fidget = t + rr(5, 11);
      } else if (r < 0.52) { p.act = p.idle; this.gesture(p, 'akimbo', rr(4, 9)); }
      else if (r < 0.56) { p.act = p.idle; this.gesture(p, 'stretch', 2.6); }
      else p.act = r < 0.68 ? 'fold' : r < 0.8 ? 'phoneI' : r < 0.86 ? 'pace' : p.idle;
    }
  }

  hawk(p, people, walker, r) {
    if (this.crowd.raining && r < 0.6) return;
    let to = walker && Math.hypot(walker.x - p.x, walker.z - p.z) < 7.5 && Math.abs(walker.y - p.y) < 1 ? walker : null, near = 8;
    for (const q of people) {
      if (q === p || Math.abs(q.y - p.y) > 1) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (q.zone === 'stall' && d < 2.6 && q.mode === 'stand') return;   // busy with a customer
      if (!to && q.mode === 'walk' && d < near) { to = q; near = d; }
    }
    if (!to) return;
    const turn = Math.atan2(to.x - p.x, to.z - p.z) - p.look, a = Math.atan2(Math.sin(turn), Math.cos(turn));
    if (Math.abs(a) > 1.9) return;
    p.act = 'idle';
    p.head = Math.max(-1, Math.min(1, a));
    this.gesture(p, r < 0.6 ? 'beckon' : 'raise', rr(1.6, 2.8));
    this.say(p, 'vendor', 0.65);
  }

  direct(p, threats, r) {
    let car = null, near = 24;
    for (const th of threats) {
      if (th.spd < 1.5 || th.player === undefined) continue;
      const d = Math.hypot(th.x - p.x, th.z - p.z);
      if (d < near && Math.abs((th.y ?? p.y) - p.y) < 1.6) { near = d; car = th; }
    }
    if (!car) return;
    const a = Math.atan2(car.x - p.x, car.z - p.z) - p.yaw;
    if (Math.cos(a) < 0.1) return;
    p.act = 'idle2';
    this.gesture(p, car.spd > 9 ? 'halt' : r < 0.75 ? 'waveon' : 'point', rr(1.6, 3.4));
    if (r < 0.2 && near < 14) this.say(p, 'cop', 0.6);
  }

  // Past a temple most people slow down, join their hands for a moment and go on.
  pray(p) {
    if (p.prayed > this.t || this.nearTemples === undefined) return;
    for (const g of this.nearTemples) {
      const d = Math.hypot(g.x - p.x, g.z - p.z);
      if (d > 15) continue;
      p.prayed = this.t + 240;
      if (this.crowd.hashOf(p, 67) > 0.55) return;
      this.start(p, 'shock', rr(2, 3.4));
      p.tx = g.x; p.tz = g.z;
      this.gesture(p, 'greet', 2.8);
      return;
    }
  }

  temples(focus) {
    this.shrines ||= (this.crowd.world.osm?.poi?.pois || []).filter((g) => /worship|temple|mandir/i.test(g.v + ' ' + (g.n || '')));
    this.nearTemples = this.shrines.filter((g) => Math.abs(g.x - focus.x) < 120 && Math.abs(g.z - focus.z) < 120);
  }

  update(t, dt, nearby, walker, threats, focus) {
    this.t = t;
    this.walker = walker;
    this.lookAt -= dt;
    if (this.lookAt > 0) return;
    const step = 0.2 - this.lookAt;
    this.lookAt = 0.2;
    let car = null;
    if (!walker) for (const th of threats) if (th.player) { car = th; break; }
    this.car = car;
    this.meet(nearby, walker, car, step);
    if (t > (this.templesAt || 0)) { this.templesAt = t + 5; this.temples(focus); }
    this.idle(nearby, walker, threats);
    if (this.scenes.length && (this.beat = (this.beat || 0) + 1) % 3 === 0) this.gather(nearby);
  }
}
