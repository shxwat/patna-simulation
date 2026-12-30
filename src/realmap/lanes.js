// Traffic lanes on the real road, in the same shape as traffic.js LanePath:
//   { n, len, spacing, x, z, y, yaw, pitch (typed arrays), wrap(s), sample(s, out), nearest(x, z, guess, win), straight(s) }
// Each mapped carriageway ends at the boundary of the imported road.
import { LANES } from './data.js';

const STEP = 0.5;
const CORNER = 3.5;   // m: tightest bend a lane asks for, about what a car makes on full lock

// Map streets turn in one point. No car can: on such a lane it swung wide, over the kerb across the road. Put an arc
// into each sharp corner, as long as the straights beside it have room for.
function roundCorners(p) {
  const out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = p[i - 1], v = p[i], b = p[i + 1];
    const la = Math.hypot(v[0] - a[0], v[1] - a[1]), lb = Math.hypot(b[0] - v[0], b[1] - v[1]);
    const ax = (a[0] - v[0]) / la, az = (a[1] - v[1]) / la, bx = (b[0] - v[0]) / lb, bz = (b[1] - v[1]) / lb;
    const turn = Math.abs(Math.atan2(ax * bz - az * bx, -ax * bx - az * bz));
    if (turn < 0.3) { out.push(v); continue; }
    const t = Math.min(CORNER * Math.tan(Math.min(turn, 2.6) / 2), la * 0.48, lb * 0.48), w = Math.cos(turn / 2), n = Math.ceil(turn / 0.25);
    const yu = v[2] + (a[2] - v[2]) * t / la, yv = v[2] + (b[2] - v[2]) * t / lb;
    for (let k = 0; k <= n; k++) {
      const f = k / n, u = 1 - f, wa = u * u, wv = 2 * u * f * w, wb = f * f, sum = wa + wv + wb;
      out.push([v[0] + (wa * ax + wb * bx) * t / sum, v[1] + (wa * az + wb * bz) * t / sum, yu + (yv - yu) * f]);
    }
  }
  out.push(p.at(-1));
  return out;
}

// The carriageways are stored to the decimetre, one point every few metres. Followed point by point a straight road
// steers a car 1.4 degrees aside and back every few lengths, and a whole convoy twitches at the same spot. A quadratic
// fitted through the neighbours of each point takes the rounding out and leaves the bends where they are; the curve
// through the fitted points turns a car evenly instead of at every point.
const FAIR = 6, STRAY = .15;   // points to either side; m a point may move
function fairLine(points) {
  let p = points;
  const n = p.length;
  for (let pass = 0; pass < 2; pass++) p = p.map((q, i) => {
    // fewer neighbours in a sharp bend: the lane stays on its own line there
    for (let K = Math.min(FAIR, i, n - 1 - i); K >= 2; K--) {
      const scale = 3 / ((4 * K * K - 1) * (2 * K + 3));
      let x = 0, z = 0;
      for (let k = -K; k <= K; k++) { const w = (3 * K * K + 3 * K - 1 - 5 * k * k) * scale; x += p[i + k][0] * w; z += p[i + k][1] * w; }
      if (Math.hypot(x - points[i][0], z - points[i][1]) < STRAY) return [x, z, q[2]];
    }
    return q;
  });
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(n - 1, i + 2)];
    const steps = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1])));
    for (let k = 0; k < steps; k++) {
      const t = k / steps, at = (j) => b[j] + .5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j])));
      out.push([at(0), at(1), b[2] + (c[2] - b[2]) * t]);
    }
  }
  out.push(p[n - 1]);
  return out;
}

export function buildLanePaths(cws) {
  return cws.flatMap((c, direction) => LANES.map((offset, lane) => {
    const points = Array.from(c.x, (x, i) => [x + c.nx[i] * offset, c.z[i] + c.nz[i] * offset, c.elevation(i)]);
    const path = new OpenLane(fairLine(points), direction === 0 ? 'Ganga Path eastbound' : 'Ganga Path westbound', false);
    path.mainline = true;
    path.adjacent = direction * LANES.length + (1 - lane);
    return path;
  }));
}

export class OpenLane {
  // set later for some lanes only; named here so that a thousand lanes share one layout
  mainline; adjacent; general; residential; bikesOnly; connector; deck; from; autoStand; blind; fitted; raised;
  localSpeed; checkSpeed; checks; signals; parallel; curbLane; mainJoins; shares; room;

  constructor(pts, name = '', smooth = true) {
    this.name = name;
    // drop near-duplicates, then a light open moving average on x, z and y
    let p = [pts[0]];
    for (const q of pts) { const l = p[p.length - 1]; if (Math.hypot(q[0] - l[0], q[1] - l[1]) > 0.6) p.push(q); }
    for (let pass = 0; pass < (smooth ? 3 : 0); pass++) {
      const n = p.length, out = new Array(n), K = 5;
      for (let i = 0; i < n; i++) { let sx = 0, sz = 0, sy = 0, c = 0; for (let k = -K; k <= K; k++) { const j = i + k; if (j < 0 || j >= n) continue; sx += p[j][0]; sz += p[j][1]; sy += p[j][2]; c++; } out[i] = [sx / c, sz / c, sy / c]; }
      out[0] = p[0]; out[n - 1] = p[n - 1]; p = out;
    }
    if (p.length > 2) p = roundCorners(p);
    const cum = [0];
    for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const n = this.n = Math.max(2, Math.floor(cum[cum.length - 1] / STEP));
    this.spacing = STEP; this.len = (n - 1) * STEP; this.open = true; this.rz = 1e9;
    this.x = new Float32Array(n); this.z = new Float32Array(n); this.y = new Float32Array(n); this.yaw = new Float32Array(n); this.pitch = new Float32Array(n);
    let j = 0;
    for (let i = 0; i < n; i++) {
      const s = i * STEP;
      while (j < cum.length - 2 && cum[j + 1] < s) j++;
      const t = Math.min(1, (s - cum[j]) / (cum[j + 1] - cum[j] || 1)), a = p[j], b = p[j + 1];
      this.x[i] = a[0] + (b[0] - a[0]) * t; this.z[i] = a[1] + (b[1] - a[1]) * t; this.y[i] = a[2] + (b[2] - a[2]) * t;
    }
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
      this.yaw[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a]);
      this.pitch[i] = -Math.atan2(this.y[b] - this.y[a], (b - a) * STEP);
    }
    // junction turns (sharp heading change within ~12 m) count as "not straight": slow down, no overtaking
    this.turn = new Uint8Array(n);
    const W = Math.round(12 / STEP);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - W), b = Math.min(n - 1, i + W);
      let d = this.yaw[b] - this.yaw[a]; d = Math.atan2(Math.sin(d), Math.cos(d));
      if (Math.abs(d) > 0.35) for (let k = Math.max(0, i - 4 * W); k <= Math.min(n - 1, i + 2 * W); k++) this.turn[k] = 1;
    }
  }
  wrap(s) { return Math.max(0, Math.min(this.len, s)); }
  sample(s, out) {
    s = this.wrap(s);
    const f = s / STEP, i = Math.min(this.n - 2, Math.floor(f)), k = i + 1, t = f - i;
    out.x = this.x[i] + (this.x[k] - this.x[i]) * t;
    out.z = this.z[i] + (this.z[k] - this.z[i]) * t;
    out.y = this.y[i] + (this.y[k] - this.y[i]) * t;
    out.pitch = this.pitch[i];
    let dy = this.yaw[k] - this.yaw[i]; if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI;
    out.yaw = this.yaw[i] + dy * t;
    return out;
  }
  nearest(x, z, guess, win = 60) {
    let best = guess, bd = 1e18; const g = Math.round(this.wrap(guess) / STEP);
    const end = Math.min(this.n - 1, g + win);
    for (let i = Math.max(0, g - win); i <= end; i++) {
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < bd) { bd = d; best = i * STEP; }
    }
    return best;
  }
  straight(s) { return !this.turn[Math.min(this.n - 1, Math.floor(this.wrap(s) / STEP))]; }
}

// Street lanes interpolate their height between the mapped vertices of a way. Terrain, a merging ramp or an
// approach can stand well above or below that line between two vertices, which left cars hanging over the road or
// sunk into it. Fit those stretches to the surface the player drives on, using the lane's own level so a road under
// a flyover stays under it. Returns the runs [from, to] (samples) that lie inside an embankment, where no fit exists.
const FIT = .1, BURIED = 1.2, HEADROOM = 3;
// Every sample looked at is looked at twice. groundAt and bareAt (nothing but the ground at a place) spare heightAt
// from working out the ground again, or altogether.
export function fitLane(lane, heightAt, surfaceAt, stride = 8, groundAt = null, bareAt = null) {
  const { n, x, z, y, pitch } = lane, spans = [], buried = [], ground = [], bare = [];
  for (let i = 0; i < n + stride - 1; i += stride) {
    const k = Math.min(i, n - 1);
    const g = groundAt?.(x[k], z[k]), only = !!(groundAt && bareAt?.(x[k], z[k]));
    ground.push(g); bare.push(only);
    if (Math.abs((only ? g : heightAt(x[k], z[k], y[k], g)) + .045 - y[k]) <= FIT) continue;
    const a = Math.max(0, k - stride), b = Math.min(n - 1, k + stride), last = spans.at(-1);
    if (last && a <= last[1] + 6) last[1] = b; else spans.push([a, b]);
  }
  for (const [a, b] of spans) {
    // Average over about one wheelbase: the edge of a ramp is a step at one point, not under a whole car.
    const R = 3, lo = Math.max(0, a - R), hi = Math.min(n - 1, b + R), level = [];
    for (let i = lo; i <= hi; i++) {
      const h = surfaceAt(x[i], z[i], y[i]), d = h - y[i];
      if (d > BURIED) { const run = buried.at(-1); if (run && i <= run[1] + 1) run[1] = i; else buried.push([i, i]); }
      level.push(Math.abs(d) > BURIED ? y[i] : h);
    }
    for (let i = a; i <= b; i++) {
      let sum = 0, count = 0;
      for (let k = Math.max(lo, i - R); k <= Math.min(hi, i + R); k++) { sum += level[k - lo]; count++; }
      y[i] = sum / count;
    }
    for (let i = Math.max(0, a - 2); i <= Math.min(n - 1, b + 2); i++) {
      const p = Math.max(0, i - 2), q = Math.min(n - 1, i + 2);
      pitch[i] = -Math.atan2(y[q] - y[p], (q - p) * STEP);
    }
  }
  // A street drawn level through the foot of a ramp finds its own ground below the ramp and looks fine from there,
  // while the car on it is inside the slope. Look for a road just overhead as well.
  let from = -1;
  for (let i = 0; i < n + stride; i += stride) {
    const s = i / stride, over = i < n ? (bare[s] ? ground[s] : heightAt(x[i], z[i], y[i] + HEADROOM / 2, ground[s])) - y[i] : 0;
    if (over > .25 && over < HEADROOM) { if (from < 0) from = i; continue; }
    if (from >= 0 && i - from > stride) buried.push([Math.max(0, from - stride), Math.min(n - 1, i)]);
    from = -1;
  }
  buried.sort((a, b) => a[0] - b[0]);
  return buried.reduce((runs, run) => {
    const last = runs.at(-1);
    if (last && run[0] <= last[1] + 1) last[1] = Math.max(last[1], run[1]); else runs.push(run);
    return runs;
  }, []);
}

// A flyover that arrives after the lanes were laid stands on the street they were mapped along, and the traffic drove
// through the foot of its ramp. From every point where the deck is in a car's way, follow its surface both ways to the
// street below or to the end of the lane, and take the lane along. Where that cannot be done the lane ends short of it.
// Returns the raised runs [from, to] (samples).
export function raiseLane(lane, heightAt, surfaceAt) {
  const { n, x, z, y, pitch } = lane, raised = [], run = new Float32Array(n);
  let blocked = 0;
  for (let k = 0; k < n; k += 4) {
    let level = heightAt(x[k], z[k], y[k] + 1.5);
    if (level - y[k] < .12 || level - y[k] > 2.6) { blocked = 0; continue; }
    let ends = 0;
    const end = [k, k], top = level;
    for (const side of [0, 1]) {
      level = top;
      for (let i = k; ; i += side ? 1 : -1) {
        if (i < 0 || i >= n) { ends++; break; }
        const h = surfaceAt(x[i], z[i], level);
        if (Math.abs(h - level) > (h - y[i] < .06 ? .3 : .8)) break;   // over the side. Two decks meeting may differ by less
        run[i] = level = h; end[side] = i;
        if (h - y[i] < .06) { ends++; break; }
      }
    }
    if (ends < 2) {   // the deck turns away from this lane
      if (top - y[k] < .2 || ++blocked < 4) continue;
      const left = k - 20;
      lane.n = left > 160 ? left : 2;
      lane.len = (lane.n - 1) * STEP;
      break;
    }
    blocked = 0;
    for (let i = end[0]; i <= end[1]; i++) {
      let sum = 0, count = 0;
      for (let j = Math.max(end[0], i - 3); j <= Math.min(end[1], i + 3); j++) { sum += run[j]; count++; }
      y[i] = sum / count;
    }
    raised.push(end);
  }
  for (const [a, b] of raised) for (let i = Math.max(0, a - 2); i <= Math.min(n - 1, b + 2); i++) {
    const p = Math.max(0, i - 2), q = Math.min(n - 1, i + 2);
    pitch[i] = -Math.atan2(y[q] - y[p], (q - p) * STEP);
  }
  return raised;
}

// The stretches of a lane outside the buried runs, long enough to carry traffic.
export function openStretches(lane, buried, minimum = 65) {
  if (!buried.length) return [lane];
  const out = [], runs = [...buried, [lane.n, lane.n]];
  let from = 0;
  for (const [a, b] of runs) {
    if ((a - 1 - from) * STEP >= minimum) {
      const pts = [];
      for (let i = from; i < a; i++) pts.push([lane.x[i], lane.z[i], lane.y[i]]);
      const piece = new OpenLane(pts, lane.name, false);
      for (const key of ['localSpeed', 'parallel', 'curbLane', 'general']) if (lane[key] !== undefined) piece[key] = lane[key];
      out.push(piece);
    }
    from = b + 1;
  }
  return out;
}

// points [x, z, y] along a polyline with heights (a deck or a decoded link) from s0 to s1 (backwards if s1 < s0),
// shifted `left` metres to the left of the direction of travel (keep-left lanes on two-way roads)
export function polyPoints(w, s0, s1, left = 0, step = 2) {
  const p = w.p, cum = w.s || (() => { const c = [0]; for (let i = 1; i < p.length; i++) c.push(c[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1])); return c; })();
  const len = cum[cum.length - 1], dir = s1 >= s0 ? 1 : -1, out = [];
  const at = (s) => {
    s = Math.max(0, Math.min(len, s));
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
    const t = (s - cum[lo]) / (cum[hi] - cum[lo] || 1), a = p[lo], b = p[hi], Lg = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const tx = (b[0] - a[0]) / Lg * dir, tz = (b[1] - a[1]) / Lg * dir;
    return [a[0] + (b[0] - a[0]) * t + tz * left, a[1] + (b[1] - a[1]) * t - tx * left, w.y[lo] + (w.y[hi] - w.y[lo]) * t];   // left of heading (tx, tz) is (tz, -tx)
  };
  const L = Math.abs(s1 - s0);
  for (let d = 0; d <= L; d += step) out.push(at(s0 + dir * d));
  out.push(at(s1));
  return out;
}

// Use the surveyed directional routes on city streets. Motorway and bridge
// segments already have their own lanes and elevation-aware traffic.
export function cityTrafficRoutes(data, ground) {
  const paths = [];
  for (const direction of ['out','back']) {
    let points = [];
    const finish = () => {
      if (points.length > 1) {
        const lane = new OpenLane(points,'Patna Junction '+direction,false);
        if (lane.len > 90) paths.push(lane);
      }
      points = [];
    };
    const route = data.routes['drive-'+direction];
    for (let i=1; i<route.length; i++) {
      const [id,way] = route[i], tags = data.ways[way];
      if (/^(motorway|trunk)/.test(tags.highway) || tags.bridge==='yes' || Number(tags.layer)>0) {
        finish(); continue;
      }
      const a = data.nodes[route[i-1][0]], b = data.nodes[id];
      const dx=b[0]-a[0], dz=b[1]-a[1], length=Math.hypot(dx,dz);
      if (!length) continue;
      const left = tags.oneway==='yes' || tags.service==='parking_aisle' ? 0 : 1.35;
      const point = (p) => {
        const x=p[0]+left*dz/length,z=p[1]-left*dx/length;
        return [x,z,ground(x,z)];
      };
      if (!points.length) points.push(point(a));
      points.push(point(b));
    }
    finish();
  }
  return paths;
}
