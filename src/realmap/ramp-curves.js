// Ramps climbed at full grade from the first metre: whoever crossed at their foot drove over a hump of 7 to 10 cm, and from
// the road the start of the slope was a crease. Lead each ramp level out of the crossing, then up a sag curve of 15 m,
// and take the rest of the height on the way to a point some 45 m off, at a grade that is a little steeper.
const FEET = new Set([1206596785, 1206596787, 1206596791, 1206596792, 1206596741, 1289812392]);
const LEVEL = 6, SAG = 21, REJOIN = 45;
export function easeRampFeet(links) {
  for (const l of links) {
    if (!FEET.has(+l.id) || l.foot) continue;
    const last = l.p.length - 1, first = l.y[0] < l.y[last], foot = first ? 0 : last, y0 = l.y[foot], total = l.s[last];
    const from = (s) => first ? s : total - s;   // distance from the foot
    let end = -1; for (let n = 1; n <= last; n++) { const i = first ? n : last - n; if (from(l.s[i]) >= REJOIN) { end = i; break; } }
    if (end < 0 || l.y[end] - y0 < .3) continue;
    const reach = from(l.s[end]), k = (l.y[end] - y0) / ((SAG - LEVEL) ** 2 + 2 * (SAG - LEVEL) * (reach - SAG));
    const height = (d) => d <= LEVEL ? y0 : d <= SAG ? y0 + k * (d - LEVEL) ** 2 : y0 + k * (SAG - LEVEL) ** 2 + 2 * k * (SAG - LEVEL) * (d - SAG);
    const extra = [LEVEL, 9, 12, 15, 18, SAG].filter((d) => l.s.every((s) => Math.abs(from(s) - d) > .8)).map((d) => first ? d : total - d);
    const points = [], heights = [], ids = [], distances = [], remap = [];
    const add = (s, x, z, y, id) => { points.push([x, z]); distances.push(s); heights.push(y); ids.push(id); };
    for (let i = 0; i <= last; i++) {
      const d = from(l.s[i]); remap[i] = points.length; add(l.s[i], l.p[i][0], l.p[i][1], d < reach ? height(d) : l.y[i], l.nodeIds[i]);
      if (i < last) for (const s of extra.filter((v) => v > l.s[i] && v < l.s[i + 1]).sort((a, b) => a - b)) {
        const t = (s - l.s[i]) / (l.s[i + 1] - l.s[i]);
        add(s, l.p[i][0] + (l.p[i + 1][0] - l.p[i][0]) * t, l.p[i][1] + (l.p[i + 1][1] - l.p[i][1]) * t, height(from(s)), null);
      }
    }
    const shift = ([i, value]) => [remap[i], value];
    Object.assign(l, { p: points, nodeIds: ids, s: distances, y: Float64Array.from(heights), joins: l.joins.map(shift) });
    if (l.pins) l.pins = l.pins.map(shift);
  }
}

// Round isolated bends only after the road graph's height constraints have
// been solved. Mesh, barriers, spatial queries and wheels use the same samples.
export function roundRampBends(links) {
  const shared = new Set(),
    seen = new Set();
  for (const l of links)
    for (const id of l.nodeIds) {
      if (seen.has(id)) shared.add(id);
      seen.add(id);
    }
  for (const l of links) {
    if (l.streetKey || l.foot || l.p.length < 3 || l.p.length !== l.nodeIds.length) continue;
    const fixed = new Set([...l.joins, ...(l.pins || [])].map(([i]) => i));
    const points = [],
      heights = [],
      ids = [],
      distances = [],
      remap = [];
    function append(x, y, z, id) {
      const prev = points.at(-1);
      distances.push(prev ? distances.at(-1) + Math.hypot(x - prev[0], z - prev[1]) : 0);
      points.push([x, z]);
      heights.push(y);
      ids.push(id);
    }
    l.p.forEach(([x, z], i) => {
      const id = l.nodeIds[i],
        y = l.y[i];
      remap[i] = points.length;
      const a = l.s[i] - l.s[i - 1],
        b = l.s[i + 1] - l.s[i];
      if (!id || fixed.has(i) || shared.has(id) || !(a > 3 && b > 3)) return append(x, y, z, id);
      const dx = (l.p[i - 1][0] - x) / a,
        dz = (l.p[i - 1][1] - z) / a;
      const ex = (l.p[i + 1][0] - x) / b,
        ez = (l.p[i + 1][1] - z) / b;
      const cos = -(dx * ex + dz * ez);
      if (cos > 0.997 || cos < 0.48) return append(x, y, z, id);
      // Limit deviation from the mapped centreline to 65 cm. Avoid tight
      // inner radii where the offset edge could fold over the carriageway.
      const sinHalf = Math.sqrt((1 - cos) * 0.5);
      const reach = Math.min(0.43 * a, 0.43 * b, 1.3 / sinHalf, 10);
      if ((reach * (1 + cos)) / (2 * sinHalf) < l.hw * 1.15) return append(x, y, z, id);
      remap[i] += 2;
      for (let k = 0; k <= 4; k++) {
        const t = k / 4,
          u = (1 - t) ** 2 * reach,
          v = t * t * reach;
        append(
          x + dx * u + ex * v,
          y + ((l.y[i - 1] - y) * u) / a + ((l.y[i + 1] - y) * v) / b,
          z + dz * u + ez * v,
          k === 2 ? id : null,
        );
      }
    });
    if (points.length === l.p.length) continue;
    const shift = ([i, value]) => [remap[i], value];
    l.p = points;
    l.nodeIds = ids;
    l.s = distances;
    l.y = Float64Array.from(heights);
    l.joins = l.joins.map(shift);
    if (l.pins) l.pins = l.pins.map(shift);
  }
}
