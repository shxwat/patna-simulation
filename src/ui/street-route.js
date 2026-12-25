// The way to a pin along the mapped streets. The lane graph the traffic drives on is made for patrols: it covers the
// arterials only and is not joined up, so most of the city cannot be reached over it. The streets themselves are:
// they share their junction points, and carry the one-way flag of a divided road.
const SPEED = [13, 11, 9, 7, 4.5, 2.5];   // m/s by street class: keeps the route on main roads
const PATH_SPEED = 14, REACH = 34, PIN_REACH = 450, CELL = 60;

const pairs = (p) => { const out = []; for (let i = 0; i < p.length; i += 2) out.push([p[i], p[i + 1]]); return out; };
const cellKey = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

export function createStreetRouter(world) {
  let net = null;

  function build() {
    const X = [], Z = [], out = [], ids = new Map(), cells = new Map(), segments = [];
    const node = (x, z) => {
      const k = Math.round(x) * 65536 + Math.round(z);
      let i = ids.get(k);
      if (i === undefined) { ids.set(k, i = X.length); X.push(x); Z.push(z); out.push([]); }
      return i;
    };
    const join = (a, b, speed, oneWay, deck, path) => {
      if (a === b) return;
      const length = Math.hypot(X[b] - X[a], Z[b] - Z[a]);
      out[a].push(b, length / speed);
      if (!oneWay) out[b].push(a, length / speed);
      const s = { a, b, speed, oneWay, deck, path }, seen = new Set();
      segments.push(s);
      // a long segment is filed in every cell it runs through
      for (let d = 0, n = Math.ceil(length / 30); d <= n; d++) {
        const k = cellKey(X[a] + (X[b] - X[a]) * d / n, Z[a] + (Z[b] - Z[a]) * d / n);
        if (seen.has(k)) continue;
        seen.add(k);
        let list = cells.get(k); if (!list) cells.set(k, list = []);
        list.push(s);
      }
    };
    const line = (points, speed, ow = 0, deck = false, path = false) => {
      if (ow < 0) points = [...points].reverse();
      let last = -1;
      for (const [x, z] of points) { const n = node(x, z); if (last >= 0) join(last, n, speed, !!ow, deck, path); last = n; }
    };
    for (const s of world.streets) line(s.pts, SPEED[s.cls] || 3, s.ow, !!s.br);
    for (const b of world.osm.bridges || []) if (b.k === 'road') line(pairs(b.p), 11, b.oneway ? 1 : 0, true);
    const { eb, wb, links } = world.osm.road;
    for (const way of [eb, wb]) {
      const points = [];
      for (let i = 0; i < way.x.length; i += 4) points.push([way.x[i], way.z[i]]);
      points.push([way.x.at(-1), way.z.at(-1)]);
      line(points, PATH_SPEED, 1, false, true);
    }
    for (const l of links) line(pairs(l.p), l.track ? 1 : 13, l.ow, false, true);   // a track: the lane below JP Setu
    // A ramp, or a street drawn from another survey, can end part-way along its neighbour, a step short of it.
    // A deck comes down to a street; a street that stops under a deck has nothing to do with it.
    const mend = (n, reach, deck) => {
      let first = Infinity;
      for (const { s, d } of near(cells, X, Z, X[n], Z[n], reach, 6)) {
        // the nearest neighbour only, not the carriageway across the median as well
        if (s.a === n || s.b === n || (s.deck && !deck) || d > first + 3) continue;
        first = Math.min(first, d);
        const c = d / 6 + 1;
        out[n].push(s.b, c); out[s.a].push(n, c);
        if (!s.oneWay) { out[n].push(s.a, c); out[s.b].push(n, c); }
      }
    };
    const uses = new Uint8Array(X.length);
    for (const s of segments) { uses[s.a]++; uses[s.b]++; }
    for (const s of segments) for (const n of [s.a, s.b]) if (uses[n] === 1) mend(n, s.path || s.deck ? 14 : 5, s.deck);
    return { X, Z, out, cells };
  }

  // the closest segments to a point, nearest first
  function near(cells, X, Z, x, z, reach, count) {
    const hits = [], seen = new Set(), ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    const rings = Math.ceil(reach / CELL);
    for (let ring = 0; ring <= rings; ring++) {
      for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        for (const s of cells.get((ci + i) * 65536 + cj + j) || []) {
          if (seen.has(s)) continue;
          seen.add(s);
          const dx = X[s.b] - X[s.a], dz = Z[s.b] - Z[s.a], l2 = dx * dx + dz * dz || 1;
          const f = Math.max(0, Math.min(1, ((x - X[s.a]) * dx + (z - Z[s.a]) * dz) / l2));
          const d = Math.hypot(X[s.a] + dx * f - x, Z[s.a] + dz * f - z);
          if (d <= reach) hits.push({ s, f, d, dx, dz, length: Math.sqrt(l2) });
        }
      }
      // one more ring than the first find, for a closer one across the cell edge
      if (hits.length && ring > 0) break;
    }
    return hits.sort((p, q) => p.d - q.d).slice(0, count);
  }

  /** @returns {[number, number][] | null} the corners from the player to the street nearest the pin */
  return function route(p, pin) {
    if (!world?.streets?.length || !world.osm?.road?.eb) return null;
    net ||= build();
    const { X, Z, out, cells } = net;
    const starts = near(cells, X, Z, p.x, p.z, REACH, 12);
    let goals = near(cells, X, Z, pin.x, pin.z, PIN_REACH, 6);
    if (!starts.length || !goals.length) return null;
    goals = goals.filter((g) => g.d < goals[0].d + 12);

    const cost = new Map(), prev = new Map(), heap = [];
    const guess = (n) => Math.hypot(X[n] - pin.x, Z[n] - pin.z) / PATH_SPEED;
    const push = (n, c, from) => {
      if (c >= (cost.get(n) ?? Infinity)) return;
      cost.set(n, c); prev.set(n, from);
      const e = [c + guess(n), n, c];
      let i = heap.push(e) - 1;
      while (i) { const up = (i - 1) >> 1; if (heap[up][0] <= e[0]) break; heap[i] = heap[up]; i = up; }
      heap[i] = e;
    };
    const pop = () => {
      const top = heap[0], e = heap.pop(), n = heap.length;
      if (n) {
        let i = 0;
        for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && heap[k + 1][0] < heap[k][0]) k++; if (heap[k][0] >= e[0]) break; heap[i] = heap[k]; i = k; }
        heap[i] = e;
      }
      return top;
    };
    let best = Infinity, tail = null;
    const ground = world.terrainAt?.(p.x, p.z), raised = Number.isFinite(p.y) && Number.isFinite(ground) && p.y - ground > 3;
    const ends = new Map();
    for (const g of goals) {
      const extra = g.d / 5, whole = g.length / g.s.speed;
      const put = (n, c) => { const list = ends.get(n) || []; list.push([c + extra, g]); ends.set(n, list); };
      put(g.s.a, whole * g.f);
      if (!g.s.oneWay) put(g.s.b, whole * (1 - g.f));
    }
    for (const h of starts) {
      const ways = h.s.oneWay ? [1] : [1, -1];
      for (const w of ways) {
        // off to the side costs a little, facing the other way costs a turn, and a deck overhead is the wrong road
        const facing = Number.isFinite(p.yaw) ? 1 - (h.dx * Math.sin(p.yaw) + h.dz * Math.cos(p.yaw)) / h.length * w : 0;
        const c = Math.max(0, h.d - 5) * .7 + facing * 7 + (!h.s.path && h.s.deck !== raised ? 25 : 0), whole = h.length / h.s.speed;
        const from = { x: X[h.s.a] + h.dx * h.f, z: Z[h.s.a] + h.dz * h.f };
        for (const g of goals) if (g.s === h.s && (g.f - h.f) * w >= 0) {
          const total = c + whole * Math.abs(g.f - h.f) + g.d / 5;
          if (total < best) { best = total; tail = { g, from }; }
        }
        push(w > 0 ? h.s.b : h.s.a, c + whole * (w > 0 ? 1 - h.f : h.f), from);
      }
    }
    while (heap.length) {
      const [rank, n, c] = pop();
      if (rank >= best) break;
      if (c > cost.get(n)) continue;
      for (const [more, g] of ends.get(n) || []) if (c + more < best) { best = c + more; tail = { g, node: n }; }
      const list = out[n];
      for (let i = 0; i < list.length; i += 2) push(list[i], c + list[i + 1], n);
    }
    if (!tail) return null;
    const { g } = tail, points = [[X[g.s.a] + g.dx * g.f, Z[g.s.a] + g.dz * g.f]];
    let at = tail.node ?? tail.from;
    for (; typeof at === 'number'; at = prev.get(at)) points.push([X[at], Z[at]]);
    points.push([at.x, at.z]);
    return points.reverse();
  };
}
