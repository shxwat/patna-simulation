// Page-side invariants for traffic, crowd and patrols (tools/rc-traffic-check.mjs).
// Reads the live simulation after its tick. Never writes to an actor.
import { boxesOverlap, circleOBB, sameLevel, vehicleBox } from '/src/core/collision.js';

const LIMIT = 12;
export class TrafficProbe {
  constructor(game) {
    this.g = game;
    this.t = 0;
    this.ticks = 0;
    this.open = new Map();
    this.found = {};
    this.last = new Map();
    this.peak = { vehicles: 0, active: 0, people: 0, pool: 0, details: 0, units: 0, obstacles: 0 };
    this.idle = new Map();
    this.driven = 0;
    this.near = [];
    this.solids = [];
  }

  // Merge consecutive samples of one fault into an episode with its worst value.
  note(kind, key, value, detail) {
    const id = kind + ':' + key;
    let e = this.open.get(id);
    if (!e || this.t - e.end > 0.6) {
      e = { kind, key, start: +this.t.toFixed(2), end: this.t, worst: -1, detail: null };
      this.open.set(id, e);
      (this.found[kind] ||= []).push(e);
    }
    e.end = this.t;
    if (value > e.worst) { e.worst = value; e.detail = detail(); }
  }

  // The streets are dressed afresh where the player is put down. That is not popping.
  moved() { this.settled = this.t + 2; }

  // Both ends of the body behind a building, at bonnet and roof height.
  hidden(v) {
    const { world, camera } = this.g, eye = camera.position;
    return [-0.5, 0.5].every((k) => [0.8, 1.6].every((h) => {
      const x = v.x + Math.sin(v.yaw) * v.dims.L * k, z = v.z + Math.cos(v.yaw) * v.dims.L * k, y = v.y + h;
      for (let f = 0.02; f < 0.98; f += 0.01) if (world.audioBlockedAt?.(eye.x + (x - eye.x) * f, eye.y + (y - eye.y) * f, eye.z + (z - eye.z) * f)) return true;
      return false;
    }));
  }

  // Braking (m/s²) that a vehicle which has just joined a lane needs, or forces on the one behind it. A closing
  // speed of a brisk walk is parking, not braking.
  arrival(v) {
    const { traffic } = this.g, path = traffic.paths[v.lane];
    let worst = 0, other = null;
    for (const b of traffic.vehicles) {
      if (b === v || !b.active || b.lane !== v.lane) continue;
      const d = traffic.rel(path, b.s - v.s), closing = d > 0 ? v.speed - b.speed : b.speed - v.speed;
      if (closing <= 2.5 || Math.abs(d) > 90 || !sameLevel(v.y, v.dims.H, b)) continue;
      // A bike at the edge of the lane is passed, not followed. Compare the strips both drive over until settled.
      const strip = (o) => o.wreck ? [o.lat + o.latOff - o.dims.W / 2, o.lat + o.latOff + o.dims.W / 2]
        : [Math.min(o.lat + o.latOff, o.latOff) - o.dims.W / 2, Math.max(o.lat + o.latOff, o.latOff) + o.dims.W / 2];
      const [l0, r0] = strip(v), [l1, r1] = strip(b);
      if (l0 >= r1 || l1 >= r0) continue;
      const need = closing * closing / 2 / Math.max(0.1, Math.abs(d) - (v.dims.L + b.dims.L) / 2);
      if (need > worst) { worst = need; other = b; }
    }
    if (worst > 4) this.note('arrival', this.name(v) + '/' + this.name(other), worst, () => [this.describe(v), this.describe(other)]);
  }

  // Who the whole queue in front of v is waiting for.
  queueHead(v) {
    const seen = new Set([v]);
    let head = v;
    while (head.lead && !seen.has(head.lead) && (head.speed || 0) < 0.5) seen.add(head = head.lead);
    return head === v ? '' : this.name(head);
  }

  name(v) {
    const { traffic, living, police, car, world } = this.g;
    if (v === car) return 'player';
    if (living?.dispatch.pool.includes(v)) return (v.medical ? 'medic' : 'patrol') + living.dispatch.pool.indexOf(v);
    if (police.active.includes(v)) return 'chase' + police.units.indexOf(v);
    if (v.lane !== undefined && traffic.vehicles[v.id] === v) return 'ai' + v.id;
    const i = world.parked.indexOf(v);
    return i >= 0 ? 'parked' + i : v.checkpointJeep ? 'jeep' : 'other';
  }

  describe(v) {
    const path = this.g.traffic.paths[v.lane] || v.path, round = (n) => +(n ?? 0).toFixed(2);
    return {
      id: this.name(v), type: v.type, lane: v.lane, road: path?.name, main: !!path?.mainline, s: round(v.s), len: round(path?.len),
      x: round(v.x), y: round(v.y), z: round(v.z), yaw: round(v.yaw), speed: round(v.speed), lead: v.leadKind, gap: round(v.gap),
      wreck: !!v.wreck, mind: v.mind?.state, lat: round((v.lat || 0) + (v.latOff || 0)), turn: round(v.turnProgress),
      signals: !!path?.signals, pull: +(v.pull || 0).toFixed(2), stopT: +(v.stopT || 0).toFixed(1), filt: +(v.filt || 0).toFixed(2), skirt: +(v.skirt || 0).toFixed(2), variant: v.variant, stuck: round(v.stuck), pitch: round(v.pitch),
    };
  }

  bodies() {
    const { traffic, living, police, world, car, parked } = this.g, out = new Set();
    for (const v of traffic.vehicles) if (v.active) out.add(v);
    for (const u of living?.dispatch.pool || []) if (u.active) out.add(u);
    for (const u of police.active) out.add(u);
    for (const v of parked) out.add(v);
    for (const v of world.parked) if (!v.gone) out.add(v);
    out.add(car);
    return [...out].filter((v) => v.dims);
  }

  sample(dt, focus) {
    this.t += dt;
    this.ticks++;
    const { traffic, crowd, living, police } = this.g;
    // Popping needs every tick. The geometric checks repeat every tenth of a second.
    for (const v of traffic.vehicles) {
      const p = this.last.get(v.id), d = Math.hypot(v.x - focus.x, v.z - focus.z);
      if (p) {
        const jump = Math.hypot(v.x - p.x, v.z - p.z, v.y - p.y);
        const moved = v.active && p.active && jump > 1.2;
        if ((v.active !== p.active || moved) && this.t > (this.settled ?? 1.5)) {
          const was = p.active && p.seen < 220 && traffic.inView(moved ? { x: p.x, y: p.y, z: p.z, dims: v.dims } : v),   // the place it left, seen from here and now
            now = v.active && d < 170 && traffic.inView(v) && !this.hidden(v);
          if (was || now) this.note(moved ? 'jump' : v.active ? 'spawn' : 'vanish', v.id + '@' + this.ticks, 220 - d, () => ({ ...this.describe(v), distance: +d.toFixed(1), jump: +jump.toFixed(2) }));
        }
      }
      if (p && v.active && !v.wreck && (!p.active || Math.hypot(v.x - p.x, v.z - p.z) > 30 || v.lane !== p.lane && !p.turning)) this.arrival(v);
      // Two drivers running into each other with nobody else involved.
      if (p && v.wreck && !p.wreck && d > 60 && this.t > 2) this.note('crash', this.name(v), 1, () => ({ ...this.describe(v), d: +d.toFixed(0) }));
      const rec = p || {};
      rec.lane = v.lane; rec.wreck = !!v.wreck;
      // A turn ends in another lane at walking pace, behind a queue the driver was already following.
      rec.turning = v.turnProgress > 0;
      rec.x = v.x; rec.y = v.y; rec.z = v.z; rec.active = v.active;
      rec.seen = v.active && traffic.inView(v) ? d : Infinity;
      if (!p) this.last.set(v.id, rec);
      if (![v.x, v.y, v.z, v.yaw, v.speed, v.s, v.lat].every(Number.isFinite)) this.note('nan', v.id, 1, () => this.describe(v));
    }
    if (this.ticks % 6) return;
    this.step = dt * 6;
    this.vehicles(focus);
    this.people(focus);
    const active = traffic.vehicles.filter((v) => v.active).length;
    const count = { vehicles: traffic.vehicles.length, active, people: crowd.people.length, pool: living?.dispatch.pool.length || 0,
      details: traffic.details.size, units: police.units.length, obstacles: living?.obstacles.length || 0 };
    for (const k in count) this.peak[k] = Math.max(this.peak[k], count[k]);
  }

  vehicles(focus) {
    const { traffic, world } = this.g, a = {}, b = {}, push = {};
    const list = this.bodies(), cells = new Map();
    for (const v of list) {
      const key = Math.floor(v.x / 24) + ':' + Math.floor(v.z / 24);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(v);
    }
    const seen = new Set(), ids = new Map(list.map((v, i) => [v, i]));
    for (const v of list) {
      const ai = v.lane !== undefined && traffic.vehicles[v.id] === v, unit = !ai && v.path && v.active;
      if (!ai && !unit) continue;
      const cx = Math.floor(v.x / 24), cz = Math.floor(v.z / 24);
      for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) for (const o of cells.get(i + ':' + j) || []) {
        const m = ids.get(v), n = ids.get(o), pair = Math.min(m, n) * 4096 + Math.max(m, n);
        if (o === v || seen.has(pair)) continue;
        seen.add(pair);
        if (!sameLevel(v.y, v.dims.H, o) || !boxesOverlap(vehicleBox(v, a), vehicleBox(o, b), push)) continue;
        const depth = Math.hypot(push.x, push.z);
        const pairKey = [this.name(v), this.name(o)].sort().join('/');
        if (depth > 0.12) this.note(v.wreck || o.wreck ? 'wreckOverlap' : 'overlap', pairKey, depth, () => [this.describe(v), this.describe(o)]);
      }
      const d = Math.hypot(v.x - focus.x, v.z - focus.z);
      const path = traffic.paths[v.lane] || v.path;
      if (!v.wreck && d < 260) {
        // Contact patches at both axles. A pitched body on a ramp must still touch at each end.
        const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), h = v.dims.L * 0.3;
        let gap = 0, kerb = false;
        for (const k of [-h, 0, h]) {
          const x = v.x + fx * k, z = v.z + fz * k, y = v.y - Math.sin(v.pitch || 0) * k;
          const e = y - world.driveSurfaceAt(x, z, y);
          if (Math.abs(e) > Math.abs(gap)) { gap = e; kerb = world.streetLiftAt?.(x, z) > 0.1; }
        }
        // One wheel over a footpath corner is a kerb, not a lane at the wrong height.
        if (Math.abs(gap) > (kerb ? 0.3 : 0.16)) this.note(gap > 0 ? 'floating' : 'sunk', this.name(v), Math.abs(gap), () => ({ ...this.describe(v), lift: +gap.toFixed(3), d: +d.toFixed(1) }));
        if (!world.trafficSurfaceAt || world.waterDepth?.(v.x, v.z, v.y) > 0.3) this.note('water', this.name(v), 1, () => this.describe(v));
      }
      if (ai && !v.wreck && path) {
        const q = path.sample(v.s, {}), turn = v.turnProgress > 0;
        const heading = Math.cos(v.yaw - q.yaw), off = Math.hypot(v.x - q.x, v.z - q.z);
        if (!turn && heading < 0.7) this.note('heading', this.name(v), 1 - heading, () => this.describe(v));
        if (!turn && off > 6.5) this.note('offLane', this.name(v), off, () => this.describe(v));
        if (d < 120 && world.bounds(v.x, v.z, 0.35, false, v.x, v.y)) this.note('inWall', this.name(v), 1, () => this.describe(v));
      }
      if (ai || unit) {
        const held = v.speed < 0.15 && !v.wreck;
        const idle = held ? (this.idle.get(v) || 0) + this.step : 0;
        this.idle.set(v, idle);
        if (idle > 40 && d < 300) this.note('stalled', this.name(v), idle, () => ({ ...this.describe(v), d: +d.toFixed(1), lead2: v.lead ? this.name(v.lead) : '', head: this.queueHead(v), phase: path?.signals?.map((s) => [+(s.s - v.s).toFixed(1), s.phase]).filter(([k]) => k > -2 && k < 40), stopT: v.stopT, cap: v.mind?.cap, hold: v.mind?.hold - this.g.living?.t }));
      }
    }
  }

  people(focus) {
    const { crowd, traffic, world, walker, car, mode } = this.g, box = {}, push = {};
    const units = this.g.living?.dispatch.pool.filter((u) => u.active) || [];
    for (const p of crowd.people) {
      if (![p.x, p.y, p.z, p.yaw].every(Number.isFinite)) { this.note('pedNaN', p.stateKey || p.citizen || 'p', 1, () => ({ mode: p.mode })); continue; }
      const d = Math.hypot(p.x - focus.x, p.z - focus.z);
      if (d > 90) continue;
      const id = (p._probe ||= ++this.driven);
      const describe = () => ({ mode: p.mode, zone: p.zone, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), d: +d.toFixed(1), spd: +(p.spd || 0).toFixed(2), role: p.role });
      const near = traffic.near(p.x, p.z, 8, this.near);
      for (const v of [...near, ...units, ...this.g.parked, ...this.g.world.parked]) {
        if (Math.abs(v.x - p.x) > 8 || Math.abs(v.z - p.z) > 8 || v.gone || p.mode === 'boarding' || p.boarding || !sameLevel(p.y, 1.6, v)) continue;
        if (circleOBB(p.x, p.z, 0.12, vehicleBox(v, box), push)) this.note('pedInCar', id + '/' + this.name(v), Math.hypot(push.x, push.z), () => ({ ...describe(), car: this.describe(v) }));
      }
      if (d < 60 && p.mode !== 'sit') {
        const walls = world.walkerWalls ? world.walkerWalls(p.x, p.z) : world.near(p.z);
        for (const w of walls) if (circleOBB(p.x, p.z, 0.1, w, push, p.y)) { this.note('pedInWall', id, Math.hypot(push.x, push.z), () => ({ ...describe(), wall: w.kind || w.type || Object.keys(w).join() })); break; }
        const y = world.walkAt(p.x, p.z, p.y);
        if (Math.abs(p.y - y) > 0.3) this.note('pedHeight', id, Math.abs(p.y - y), () => ({ ...describe(), surface: +y.toFixed(2) }));
      }
      if (mode === 'foot' && Math.abs(p.y - walker.y) < 1 && Math.hypot(p.x - walker.x, p.z - walker.z) < 0.22) this.note('pedInPlayer', id, 1, describe);
    }
  }

  report() {
    const out = {};
    for (const [kind, list] of Object.entries(this.found)) {
      const all = list.map((e) => ({ ...e, seconds: +(e.end - e.start).toFixed(2), worst: +e.worst.toFixed(3) }));
      all.sort((p, q) => q.worst - p.worst);
      out[kind] = { count: all.length, list: all.slice(0, LIMIT) };
    }
    return { seconds: +this.t.toFixed(1), peak: this.peak, faults: out };
  }
}
