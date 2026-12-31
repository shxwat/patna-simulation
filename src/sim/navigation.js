import { distance, level } from './minds.js';

const CAR = { dims: { W: 1.85, L: 4.4, H: 1.6 } };

// Search only at lane portals. Existing paths own the detailed half-metre geometry.
// Costs are seconds. The geographic lower bound remains admissible at 24 m/s.
export class Navigation {
  constructor(traffic) {
    this.traffic = traffic;
    this.index = new Map();
    this.links = new Map();
    this.incoming = new Map();
    this.regions = new Map();
    this.delays = new Map();
    this.blocked = new Map();
    this.stats = {
      plans: 0,
      unreachable: 0,
      transfers: 0,
      parallel: 0,
      junctions: 0,
      invalid: 0,
      success: 0,
      expanded: 0,
      ms: 0,
      peak: 0,
      failures: {},
    };
    this.buildCursor = this.endCursor = 0;
    traffic.paths.forEach((p, i) => {
      if (p && !p.residential) this.index.set(p, i);
    });
  }
  exits(path) {
    if (this.links.has(path)) return this.links.get(path);
    const i = this.index.get(path),
      out = [];
    const connect = (dest, s, next) => {
      if (!this.index.has(dest) || dest.bikesOnly || path === dest) return;
      const a = path.sample(s, {}),
        b = dest.sample(next, {});
      if (Math.abs(a.y - b.y) > 0.9 || distance(a, b) > 3.4 || Math.cos(a.yaw - b.yaw) < -0.34) return;
      const link = path.mainline ? dest : dest.mainline ? path : null;
      if (link?.connector && !link.mainJoins.some(([x, z]) => Math.hypot(a.x - x, a.z - z) < 8)) return;
      const from = s - 4,
        to = next + 4;
      if (
        from < 0 ||
        to >= dest.len ||
        out.some((e) => e.dest === dest && Math.abs(e.from - from) < 6 && Math.abs(e.to - to) < 6)
      )
        return;
      const start = path.sample(from, {}),
        end = dest.sample(to, {});
      const dx = end.x - start.x,
        dz = end.z - start.z,
        len = Math.hypot(dx, dz);
      if (
        len < 4 ||
        len > 12 ||
        Math.abs(end.y - start.y) > 1.6 ||
        dx * Math.sin(start.yaw) + dz * Math.cos(start.yaw) < 1 ||
        dx * Math.sin(end.yaw) + dz * Math.cos(end.yaw) < 1
      )
        return;
      out.push({ path, dest, from, to, start, end });
    };
    for (const z of this.traffic.zones?.[i] || []) {
      const f = z.i === i,
        dest = this.traffic.paths[f ? z.j : z.i];
      // Conflict starts are clearance boundaries. Project the centre onto
      // the receiving lane instead of treating the first overlap as a node.
      let s = f ? z.sI : z.sJ,
        next = f ? z.sJ : z.sI;
      if (dest?.nearest && path.nearest) {
        const span = Math.min(16, z.lenI || 0) * 0.5;
        const pos = this.traffic.paths[z.i].sample(z.sI + span, {});
        const q = this.traffic.paths[z.j].nearest(pos.x, pos.z, z.sJ, 48);
        s = f ? z.sI + span : q;
        next = f ? q : z.sI + span;
      }
      connect(dest, s, next);
    }
    for (const e of this.traffic.portals?.[i] || []) connect(this.traffic.paths[e.j], e.s, e.next);
    out.sort((a, b) => a.from - b.from);
    for (const edge of out) {
      if (!this.incoming.has(edge.dest)) this.incoming.set(edge.dest, []);
      this.incoming.get(edge.dest).push(edge);
    }
    this.links.set(path, out);
    return out;
  }
  monitor(v, path, t) {
    if (!path.residential && v.speed < 1 && v.lead && v.gap < 12) this.delays.set(path, t + 8);
  }
  parallel(path, s, dest) {
    if (
      !path.mainline ||
      this.traffic.paths[path.adjacent] !== dest ||
      !dest?.nearest ||
      s + 24 >= path.len ||
      !path.straight(s, 24)
    )
      return null;
    const from = s + 2,
      start = path.sample(from, {});
    const anchor = dest.nearest(start.x, start.z, (from * dest.len) / path.len, 100);
    const to = anchor + 18;
    if (to >= dest.len || !dest.straight(anchor, 24)) return null;
    const near = dest.sample(anchor, {}),
      end = dest.sample(to, {});
    if (!level(near, start) || distance(near, start) > 5 || Math.cos(near.yaw - start.yaw) < 0.95) return null;
    return { path, dest, from, to, start, end, parallel: true };
  }
  // Lanes have moved. The links between them are found again a few at a time.
  rebuild() {
    this.links.clear();
    this.incoming.clear();
    this.regions.clear();
    this.buildCursor = this.endCursor = 0;
  }
  warm() {
    const paths = this.traffic.paths;
    // one long road through the city can take many milliseconds, a lane almost none
    const until = performance.now() + .7;
    while (this.buildCursor < paths.length && performance.now() < until) {
      const p = paths[this.buildCursor++];
      if (this.index.has(p)) this.exits(p);
      if (p?.nearest) this.bounds(p);
    }
    while (this.buildCursor === paths.length && this.endCursor < paths.length && performance.now() < until) {
      const p = paths[this.endCursor++];
      if (this.stops(p)) p.blind = true;
    }
  }
  bounds(p) {
    const box = (p.box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }), at = {};
    for (let s = 0; ; s += 8) {
      p.sample(Math.min(s, p.len), at);
      box.x0 = Math.min(box.x0, at.x); box.x1 = Math.max(box.x1, at.x);
      box.z0 = Math.min(box.z0, at.z); box.z1 = Math.max(box.z1, at.z);
      if (s >= p.len) return;
    }
  }
  // The map leaves a few short pieces of street hanging: no corner on them and no other lane as close to their last
  // metres as onward() looks. Whoever drove in stood at the end for good with a queue behind. Known from the start,
  // nobody is sent there. A long one keeps its traffic: that leaves it out of sight.
  stops(p) {
    if (!p?.open || !p.box || p.mainline || p.len < 34 || p.len > 130 || !this.index.has(p) || this.exits(p).length) return false;
    const reach = 27, at = {}, near = {};
    for (const short of [4, 14, 28]) {
      p.sample(p.len - 1.5 - short, at);
      for (const q of this.traffic.paths) {
        const b = q?.box;
        if (!b || q === p || q.autoStand || at.x < b.x0 - reach || at.x > b.x1 + reach || at.z < b.z0 - reach || at.z > b.z1 + reach) continue;
        q.sample(q.nearest(at.x, at.z, q.len / 2, q.n), near);
        // The lane beside it that runs the same way ends there as well.
        if (distance(at, near) < reach && Math.abs(at.y - near.y) <= 0.9 && !(q.open && q.len - q.nearest(at.x, at.z, q.len / 2, q.n) < short + 30 && Math.cos(near.yaw - at.yaw) > 0.9)) return false;
      }
    }
    return true;
  }
  // Coarse directed reachability. Each record bounds the last departure
  // metre from which the goal could be reached. Ignore temporary obstructions
  // here so closures never poison subsequent requests. Moving the goal between adjacent incoming portals
  // cannot change predecessor reachability. Cycles back to dest can extend
  // its own departure bound beyond the goal, so retain that bound separately.
  region(dest, goal) {
    if (this.links.size !== this.index.size) return null;
    const cached = this.regions.get(dest);
    if (cached && goal >= cached.lo && goal < cached.hi) {
      cached.last.set(dest, dest.open ? Math.max(goal, cached.cycle) : dest.len);
      this.stats.regionHits = (this.stats.regionHits || 0) + 1;
      return cached.last;
    }
    let lo = 0,
      hi = Infinity,
      cycle = -1;
    if (dest.open)
      for (const edge of this.incoming.get(dest) || []) {
        if (edge.to <= goal) lo = Math.max(lo, edge.to);
        else hi = Math.min(hi, edge.to);
      }
    const last = new Map([[dest, dest.open ? goal : dest.len]]),
      stack = [dest];
    while (stack.length) {
      const p = stack.pop(),
        until = last.get(p);
      for (const e of this.incoming.get(p) || []) {
        if (e.to > until) continue;
        const bound = e.path.open ? e.from : e.path.len;
        if (e.path === dest) cycle = Math.max(cycle, bound);
        if ((last.get(e.path) ?? -1) >= bound) continue;
        last.set(e.path, bound);
        stack.push(e.path);
      }
    }
    this.regions.set(dest, { lo, hi, last, cycle });
    if (this.regions.size > 24) this.regions.delete(this.regions.keys().next().value);
    return last;
  }
  route(path, s, dest, goal, t = 0) {
    const start = performance.now();
    let result = this.search(path, s, dest, goal, t);
    // The corners of a planned way are measured the first time somebody means to drive them.
    for (let i = 0; result && !this.drivable(result); i++) result = i < 4 ? this.search(path, s, dest, goal, t) : null;
    const ms = performance.now() - start;
    const stats = this.stats;
    stats.ms += ms;
    stats.peak = Math.max(stats.peak, ms);
    if (result) stats.success++;
    else {
      const reason =
        !this.index.has(path) || !this.index.has(dest)
          ? 'unindexed'
          : path === dest && path.open && goal < s
            ? 'behind'
            : path.mainline && dest.mainline && path !== dest && this.traffic.paths[path.adjacent] !== dest
              ? 'opposite'
              : !this.exits(path).length
                ? 'dead end'
                : 'disconnected or blocked';
      stats.failures[reason] = (stats.failures[reason] || 0) + 1;
    }
    return result;
  }
  // Settles the arc of every corner on the way. Closes the ones no car gets round without climbing a kerb.
  drivable(route) {
    let good = true;
    for (const edge of route.turns) {
      if (edge.parallel) continue;
      if (edge.over === undefined) edge.closed = !this.fits(CAR, edge) || edge.over > 0.3;
      if (edge.closed) good = false;
    }
    return good;
  }
  search(path, s, dest, goal, t) {
    this.stats.plans++;
    if (
      !this.index.has(dest) ||
      !this.index.has(path) ||
      !Number.isFinite(s + goal) ||
      s < 0 ||
      goal < 0 ||
      s > path.len ||
      goal > dest.len ||
      dest.bikesOnly
    ) {
      this.stats.invalid++;
      return null;
    }
    const merge = this.parallel(path, s, dest);
    if (merge && merge.to < goal && !(this.blocked.get(dest)?.until > t))
      return { turns: [merge], cost: 4 + (goal - merge.to) / 16, dest, goal };
    if (path === dest && path.mainline && goal > s + 60 && this.blocked.get(path)?.until > t) {
      const next = this.traffic.paths[path.adjacent],
        out = this.parallel(path, s, next);
      if (out && !(this.blocked.get(next)?.until > t)) {
        const back = this.parallel(next, out.to + 16, path);
        if (back && back.to < goal) return { turns: [out, back], cost: 9 + (goal - back.to) / 16, dest, goal };
      }
    }
    const region = this.region(dest, goal);
    if (region && (region.get(path) ?? -1) < s) {
      this.stats.unreachable++;
      return null;
    }
    const target = dest.sample(goal, {});
    const queue = [{ path, s, cost: 0, rank: 0, prev: null }],
      best = new Map();
    let found,
      bound = Infinity;
    // Each directed transfer has a fixed arrival coordinate. A cheaper
    // visit dominates previous visits there. Never truncate by hop count.
    while (queue.length) {
      let k = 0;
      for (let j = 1; j < queue.length; j++) if (queue[j].rank < queue[k].rank) k = j;
      const a = queue[k];
      queue[k] = queue.at(-1);
      queue.pop();
      if (a.rank >= bound) break;
      if (a.edge && best.get(a.edge) < a.cost) continue;
      this.stats.expanded++;
      const speed = Math.min(24, a.path.localSpeed || 16);
      const travel = (end) => {
        let length = end - a.s;
        if (length < 0 && !a.path.open) length += a.path.len;
        if (length < 0) return Infinity;
        const stop = this.blocked.get(a.path);
        if (stop?.until > t) {
          let gap = stop.s - a.s;
          if (gap < 0 && !a.path.open) gap += a.path.len;
          if (gap >= 0 && gap < length) return Infinity;
        }
        return length / speed + (this.delays.get(a.path) > t ? Math.min(16, length * 0.1) : 0);
      };
      if (a.path === dest && a.cost + travel(goal) < bound) {
        bound = a.cost + travel(goal);
        found = a;
      }
      for (const edge of this.exits(a.path)) {
        if (edge.closed) continue;
        if (region && (region.get(edge.dest) ?? -1) < edge.to) continue;
        const cost = a.cost + travel(edge.from) + 3;
        if (cost >= (best.get(edge) ?? Infinity) || cost >= bound) continue;
        best.set(edge, cost);
        queue.push({
          path: edge.dest,
          s: edge.to,
          cost,
          rank: cost + distance(edge.end, target) / 24,
          prev: a,
          edge,
        });
      }
    }
    if (!found) {
      this.stats.unreachable++;
      return null;
    }
    const turns = [];
    for (let a = found; a.edge; a = a.prev) turns.push(a.edge);
    return { turns: turns.reverse(), cost: bound, dest, goal };
  }
  // Blend through a junction along a cubic with tangents from both mapped lanes.
  // The caller must validate this candidate with the normal footprint solver.
  turn(edge, f, out) {
    const a = edge.start,
      b = edge.end,
      u = 1 - f;
    const reach = edge.reach || (edge.parallel || edge.back ? 6 : 3);
    const x1 = a.x + reach * Math.sin(a.yaw),
      z1 = a.z + reach * Math.cos(a.yaw);
    const x2 = b.x - reach * Math.sin(b.yaw),
      z2 = b.z - reach * Math.cos(b.yaw);
    out.x = u * u * u * a.x + 3 * u * u * f * x1 + 3 * u * f * f * x2 + f * f * f * b.x;
    out.z = u * u * u * a.z + 3 * u * u * f * z1 + 3 * u * f * f * z2 + f * f * f * b.z;
    out.y = a.y + f * (b.y - a.y);
    out.pitch = 0;
    out.yaw = Math.atan2(
      u * u * (x1 - a.x) + 2 * u * f * (x2 - x1) + f * f * (b.x - x2),
      u * u * (z1 - a.z) + 2 * u * f * (z2 - z1) + f * f * (b.z - z2)
    );
    return out;
  }
  // Where the traffic goes when its mapped street runs out. A mapped exit comes first, then any street that meets
  // the end, then turning back along the other side. ids are the lanes to look at.
  // far: this driver has already missed those, so it may cross a wider junction, from where it stands.
  onward(v, path, ids, far = false) {
    const lanes = this.traffic.paths,
      last = path.len - 1.5;
    const exits = this.index.has(path)
      ? this.exits(path).filter((e) => e.from > v.s + (far ? 2 : 6) && (e.dest.len - e.to > 40 || this.through(e)) && !e.dest.autoStand && !e.dest.blind)
          .map((e) => ({ ...e })).filter((e) => this.fits(v, e))
      : [];
    const ways = exits.filter((e) => e.over < 0.3);
    if (ways.length) return ways[Math.floor((v.rank || 0) * 97) % ways.length];
    const { bubble, local } = this.traffic;
    let best = null,
      least = Infinity;
    const wide = far ? 11 : 0,
      starts = far ? [4, 14, 28, last - v.s - 2.5] : [4, 14, 28];
    for (const id of ids) {
      const dest = lanes[id];
      if (!dest?.nearest || dest === path || dest.autoStand || dest.blind || (dest.bikesOnly && v.type !== 'bike')) continue;
      const known = bubble?.s[id] ?? local?.windows.get(id)?.s;
      // At the end itself, or a little short of it when the end is walled in.
      for (const short of starts) {
        const from = last - short;
        if (from < v.s + 2 || (!far && best?.short < short)) {
          if (far) continue;
          break;
        }
        const start = path.sample(from, {}),
          fx = Math.sin(start.yaw),
          fz = Math.cos(start.yaw);
        const near = dest.nearest(start.x, start.z, known ?? dest.len / 2, known === undefined ? dest.n : 420),
          at = dest.sample(near, {});
        if (Math.abs(at.y - start.y) > 0.9 || distance(at, start) > 16 + wide) continue;
        for (const ahead of [1, 5, 9, 14]) {
          const to = near + ahead;
          if (dest.len - to < 30) break;
          const end = dest.sample(to, {}),
            dx = end.x - start.x,
            dz = end.z - start.z,
            len = Math.hypot(dx, dz);
          const heading = Math.cos(end.yaw - start.yaw),
            back = heading < -0.8;
          if (len < (back ? 2.4 : 4) || len > 17 + wide || Math.abs(end.y - start.y) > 0.9 || (back && v.dims.L > 5)) continue;
          if (!back && (heading < -0.4 || dx * fx + dz * fz < 1 || dx * Math.sin(end.yaw) + dz * Math.cos(end.yaw) < 1)) continue;
          const cost = len + (1 - heading) * 6 + (dest.connector ? 6 : 0) + short;
          if (cost >= least) continue;
          const edge = { path, dest, lane: id, from, to, start, end, back, short };
          if (!this.fits(v, edge) || cost + edge.over * 24 >= least) continue;
          least = cost + edge.over * 24;
          best = edge;
        }
      }
    }
    // Nothing clean: whichever corner of the map touches the kerb least, rather than standing there for good.
    if (!best && exits.length) return exits.reduce((a, b) => (b.over < a.over ? b : a));
    if (best) {
      // A turn back is several times longer than the gap between the two lanes.
      let length = 0,
        a = best.start;
      for (let i = 1; i <= 12; i++) {
        const b = this.turn(best, i / 12, {});
        length += distance(a, b);
        a = b;
      }
      best.length = length;
    }
    return best;
  }
  // Where two decks meet the map has a piece of road a few metres long. It is a way on when another lane follows it.
  through(e) {
    return e.dest.connector && this.exits(e.dest).some((n) => n.from > e.to + 6 && n.dest !== e.path && n.dest.len - n.to > 40);
  }
  // The body has to clear walls all the way round, and the wheels have to stay on asphalt of one height. Swing wider
  // or tighter where the usual arc would cut over the corner of a footpath. edge.over is what is left over it (m).
  fits(v, edge) {
    const { local, kerbOver, surfaceAt } = this.traffic;
    const clear = local?.clearAt;
    if (!clear) { edge.over = 0; return true; }
    // A driver is never quite on the line: a corner with a hand's width to spare beats one that only just fits.
    const pose = { dims: v.dims },
      roomy = { dims: { ...v.dims, W: v.dims.W + 0.3 } },
      hw = v.dims.W * 0.48,
      hl = v.dims.L * 0.3,
      usual = edge.back ? 6 : 3,
      span = distance(edge.start, edge.end);
    let best = null,
      least = 0.7;
    for (const reach of [usual, usual * 1.45, usual * 0.65, usual * 0.3, usual * 2, ...(span > 12 && !edge.back ? [span * 0.45, span * 0.7] : [])]) {   // over a wide junction: straight on first, then round
      let over = 0;
      edge.reach = reach;
      for (let f = 0.125; f <= 1 && over < least; f += 0.125) {
        this.turn(edge, f, pose);
        if (!clear(this.turn(edge, f, roomy))) over = clear(pose) ? Math.max(over, 0.25) : Infinity;
        const c = Math.cos(pose.yaw),
          s = Math.sin(pose.yaw);
        for (let k = 0; k < 4 && over < least; k++) {
          const a = k & 1 ? hw : -hw,
            b = k & 2 ? hl : -hl,
            x = pose.x + c * a + s * b,
            z = pose.z - s * a + c * b;
          if (kerbOver) over = Math.max(over, kerbOver(x, z, pose.y));
          if (surfaceAt && Math.abs(surfaceAt(x, z, pose.y) - pose.y) > 0.3) over = Infinity;
        }
      }
      if (over < least) {
        least = over;
        best = reach;
        if (!over) break;
      }
    }
    edge.reach = best;
    edge.over = least;
    return best !== null;
  }
  foot(p, m) {
    if (!p.sidewalk || !m.destination || p.streetCrossing || p.sidewalk.verge) return;
    const { prev, next } = p.sidewalk;
    if (prev && next && distance(p, m.destination) > 4) {
      const d = distance(prev, m.destination) - distance(next, m.destination);
      if (Math.abs(d) > 0.6) p.footward = d < 0 ? 'prev' : 'next';
    }
  }
}
