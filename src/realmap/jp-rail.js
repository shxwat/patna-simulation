// The route and the rail meshes share the same OSM track geometry and height samples.
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const ease = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
// The mapped viaduct at Digha Thana starts 60 m before Ashok Rajpath and crosses it and four lanes: 5.5 m of headroom,
// the 1.28 m of girder bridges-real.js hangs below the rail, and a hand's breadth. approx: the railway's own levels are not
// published; the bank before the viaduct climbs 1 in 60 to reach this in the 520 m of it that are kept.
const VIADUCT_RAIL = 5.5 + 1.28 + 0.22;
// an even grade with a quarter of its length rounded off at either end
const climb = (x) => { const t = clamp(x, 0, 1), a = 0.2, k = 1 / (1 - a); return t < a ? k * t * t / (2 * a) : t > 1 - a ? 1 - k * (1 - t) ** 2 / (2 * a) : k * (t - a / 2); };

export function mappedTrack(ways, groundAt, bridgeHeight, northLimit = Infinity) {
  if (!ways?.length) return null;
  const points = [], distance = [0], kinds = [];
  let endNode, trussStart = 0, trussEnd = 0;
  for (const [index, way] of ways.entries()) {
    const next = ways[index + 1];
    const startsAtNext = next && (next.nodes[0] === way.nodes[0] || next.nodes.at(-1) === way.nodes[0]);
    const reverse = index === 0 ? startsAtNext : way.nodes.at(-1) === endNode;
    if (endNode !== undefined && !reverse && way.nodes[0] !== endNode) return null;
    const coordinates = Array.from({ length: way.p.length / 2 }, (_, i) => [way.p[2 * i], way.p[2 * i + 1]]);
    if (reverse) coordinates.reverse();
    if (index === 0) {
      // Retain enough of the mapped south approach for a full train to enter.
      let remaining = 520;
      for (let i = coordinates.length - 1; i > 0; i--) {
        const [ax, az] = coordinates[i - 1], [bx, bz] = coordinates[i];
        const length = Math.hypot(bx - ax, bz - az);
        if (length > remaining) {
          coordinates[i - 1] = [lerp(bx, ax, remaining / length), lerp(bz, az, remaining / length)];
          coordinates.splice(0, i - 1);
          break;
        }
        remaining -= length;
      }
    }
    endNode = reverse ? way.nodes[0] : way.nodes.at(-1);
    if (!points.length) points.push(coordinates[0]);
    if (way.kind === 'truss') trussStart = distance.at(-1);
    for (let i = 1; i < coordinates.length; i++) {
      const [ax, az] = coordinates[i - 1], [bx, bz] = coordinates[i];
      if (ax >= northLimit) break;
      const fraction = bx > northLimit ? (northLimit - ax) / (bx - ax) : 1;
      const length = Math.hypot(bx - ax, bz - az) * fraction;
      if (length < 0.04) continue;
      const count = Math.ceil(length / (way.kind === 'truss' ? 16 : 4));
      const s = distance.at(-1);
      for (let j = 1; j <= count; j++) {
        const u = j / count * fraction;
        points.push([lerp(ax, bx, u), lerp(az, bz, u)]);
        distance.push(s + j / count * length);
        kinds.push(way.kind);
      }
    }
    if (way.kind === 'truss') trussEnd = distance.at(-1);
  }
  if (!(trussEnd - trussStart > 1000)) return null;
  const first = kinds.indexOf('viaduct'), viaductStart = first < 0 ? Infinity : distance[first], viaductEnd = first < 0 ? 0 : distance[kinds.lastIndexOf('viaduct') + 1];
  const heights = points.map(([x, z], i) => {
    const s = distance[i], ground = groundAt(x, z) + 0.22;
    if (s < trussStart) {
      const slope = lerp(ground, bridgeHeight, ease(s / trussStart));
      if (s > viaductEnd || first < 0) return slope;
      return Math.max(slope, ground - 0.22 + lerp(0.22, VIADUCT_RAIL, climb(s / (viaductStart - 5))));
    }
    if (s <= trussEnd) return bridgeHeight;
    return lerp(bridgeHeight, ground, ease((s - trussEnd) / 850));
  });
  // Round the break where the level stretch over the streets meets the long climb to the truss.
  const raw = heights.slice();
  for (let i = 1, a = 0; i < heights.length - 1 && distance[i] < viaductEnd; i++) {
    const reach = Math.min(60, distance[i], trussStart - distance[i], Math.max(0, distance[i] - viaductStart - 120));
    if (reach < 4) continue;
    while (distance[a] < distance[i] - reach) a++;
    let sum = 0, n = 0;
    for (let k = a; distance[k] <= distance[i] + reach; k++) { sum += raw[k]; n++; }
    heights[i] = sum / n;
  }
  // Filter abrupt steps from the land raster out of the rail grade while
  // preserving the constant-height section through the steel truss.
  for (let i = heights.length - 2; i >= 0; i--) {
    const rise = 0.045 * (distance[i + 1] - distance[i]);
    heights[i] = clamp(heights[i], heights[i + 1] - rise, heights[i + 1] + rise);
  }
  for (let i = 1; i < heights.length; i++) {
    const rise = 0.045 * (distance[i] - distance[i - 1]);
    heights[i] = clamp(heights[i], heights[i - 1] - rise, heights[i - 1] + rise);
  }
  return { points, distance, heights, kinds, trussStart, trussEnd, length: distance.at(-1), ids: ways.map(w => w.id) };
}

function positionAt(track, distance, out) {
  const { points, heights, distance: samples } = track;
  const s = clamp(distance, 0, track.length);
  let a = 0, b = samples.length - 1;
  while (b - a > 1) { const i = (a + b) >> 1; if (samples[i] > s) b = i; else a = i; }
  const t = (s - samples[a]) / (samples[b] - samples[a]);
  out.x = lerp(points[a][0], points[b][0], t);
  out.z = lerp(points[a][1], points[b][1], t);
  out.y = lerp(heights[a], heights[b], t);
}

const a = {}, b = {};
export function trainPose(track, s, out = {}) {
  positionAt(track, s, out);
  positionAt(track, s - 5, a);
  positionAt(track, s + 5, b);
  const dx = b.x - a.x, dz = b.z - a.z;
  out.yaw = Math.atan2(dx, dz);
  out.pitch = -Math.atan2(b.y - a.y, Math.hypot(dx, dz));
  return out;
}
