// No tree may stand in a road or come up through a deck. Trees reach the map from a dozen places (the baked districts, land
// cover, parks, the slopes, the medians), each with a rule of its own for free ground at the foot of the trunk. This is the
// one rule for the crown: trees.js puts every tree through it before it is drawn. tools/deck-foliage-check.mjs measures the
// result on the whole map with the trees' own meshes.
import { CW_IN, PARAPET } from './data.js';
import { underJunctionSpan } from './junction-spans.js';

// Outline of each species in metres at scale 1 (tree-impostor.js TREE_KINDS): the reach of the crown, and in six rings from
// the trunk outwards how low and how high it comes. Taken from the meshes of botany.js; measure again after a change there.
// The root flare counts for the trunk only.
const SHAPES = [
  { reach: 6.22, low: [-.4, 3.9, 3.5, 3.3, 3.4, 3.8], high: [10.9, 11.1, 10.8, 10.3, 9.9, 8.8] },        // neem
  { reach: 8.02, low: [-.4, 3.6, 3.7, 3.9, 3.6, 4.7], high: [13.5, 13.7, 13.1, 12.3, 12, 10.7] },         // peepal
  { reach: 2.08, low: [-.4, 2.5, 2.4, 2.4, 2.5, 2.7], high: [11.5, 11.5, 11.2, 10.5, 9.6, 8.1] },         // ashoka
  { reach: 5.47, low: [-.4, 6.9, 6.9, 7.6, 8.9, 10.8], high: [16.4, 17.7, 18.4, 18.5, 18.6, 17.6] },      // eucalyptus
  { reach: 4.63, low: [-.5, 5.1, 5.1, 5.2, 5.6, 6.5], high: [9.8, 10.5, 10.9, 11, 11, 11] },              // palm
];
export const PALM_REACH = SHAPES[4].reach;
const RINGS = 6, TURNS = 10, TURN = Array.from({ length: TURNS }, (_, a) => [Math.cos(a / TURNS * 6.2832), Math.sin(a / TURNS * 6.2832)]);
const HEADROOM = 4.8;        // free height kept over the asphalt of the Ganga Path, a ramp or a flyover
const STREET = 2.8;          // twigs over a street of the town may hang this low, as they do
const GIRDER = 2.7, SLAB = 1.25;
const MEDIAN_MAX = 14;       // as road.js
const SMALLER = [1, .82, .66, .52];

export function foliageClearance({ index, linkIndex, groundAt, streetCls, decks = [] }) {
  const q = {}, t = {};
  // decks that are no road yet (setu-yard.js)
  const onDeck = (d, x, z, r) => Math.abs((x - d.x) * d.tx + (z - d.z) * d.tz) < d.half + r && Math.abs((z - d.z) * d.tx - (x - d.x) * d.tz) < d.wide + r;
  // Is anything but free air between `low` and `high` at (x, z)?
  const meets = (x, z, low, high, stem) => {
    for (let ci = 0; ci < 2; ci++) {
      const r = index.query(x, z, 24, ci, q); if (!r) continue;
      const gap = r.c.gap[r.i], from = gap > MEDIAN_MAX ? CW_IN - .5 : -gap;
      if (r.u < from || r.u > PARAPET + .15 || r.i === 0 && r.along < -.3 || r.i === r.c.n - 1 && r.along > .3) continue;
      const y = r.c.elevation(r.i, r.along), median = r.u < CW_IN && gap <= MEDIAN_MAX;
      // what grows in the planted median stands on the deck itself
      if (median && low > y - .2 && (stem || low > y)) continue;
      if (low < y + HEADROOM && (r.c.b[r.i] !== 1 || high > y - GIRDER)) return true;
    }
    for (const seg of linkIndex.candidates(x, z) || []) {
      if (!linkIndex.sample(seg, x, z, t) || t.d > t.hw + .3) continue;
      const raised = t.y - groundAt(x, z) > 1.2;
      if (raised ? high > t.y - SLAB && low < t.y + (seg.l.foot ? 2.6 : HEADROOM) : low < t.y + STREET) return true;
    }
    for (const d of decks) if (high > d.low - .6 && onDeck(d, x, z, 0)) return true;
    // the station's flyovers arrive after its trees: no crown above head height below them
    if (high > groundAt(x, z) + 4.6 && underJunctionSpan(x, z, 0)) return true;
    return streetCls(x, z, 0) >= 0 && low < groundAt(x, z) + STREET;
  };
  const near = (x, z, reach) => {
    if (index.query(x, z, reach + PARAPET + 2, -1, q)) return true;
    for (const seg of linkIndex.candidates(x, z) || []) if (linkIndex.sample(seg, x, z, t) && t.d < t.hw + reach + .3) return true;
    return decks.some((d) => onDeck(d, x, z, reach)) || streetCls(x, z, reach) >= 0 || underJunctionSpan(x, z, Math.min(4, reach));
  };
  const clear = (kind, x, y, z, across, up) => {
    const { reach, low, high } = SHAPES[kind];
    for (let k = 0; k < RINGS; k++) {
      const r = k ? (k + .5) / RINGS * reach * across : 0;
      for (let a = 0; a < (k ? TURNS : 1); a++) if (meets(x + TURN[a][0] * r, z + TURN[a][1] * r, y + low[k] * up, y + high[k] * up, !k)) return false;
    }
    return true;
  };
  // row: [kind, 16 numbers of the matrix, tint]. The row itself where the tree stands clear, a smaller one where a young tree
  // still fits in the same place (under a deck, beside a street), or null.
  return function fit(row) {
    const kind = row[0], shape = SHAPES[kind]; if (!shape) return row;
    const x = row[13], y = row[14], z = row[15], across = Math.hypot(row[1], row[2], row[3]), up = Math.hypot(row[5], row[6], row[7]);
    if (!near(x, z, shape.reach * across)) return row;
    for (const s of SMALLER) {
      if (up * s < .3 && s < 1) break;
      if (!clear(kind, x, y, z, across * s, up * s)) continue;
      if (s === 1) return row;
      const out = Array.from(row); for (let i = 1; i < 12; i++) out[i] *= s;
      return out;
    }
    return null;
  };
}
