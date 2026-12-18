import assert from 'node:assert/strict';
import { RoadIndex } from '../src/realmap/data.js';

// Compare cached and uncached radii against a full scan. Break ties in
// grid order, then insertion order, just like the original wheel queries.
function road(z) {
  const x = Array.from({ length: 101 }, (_, i) => (50 - i) * 3);
  const zero = x.map(() => 0), one = x.map(() => 1);
  return { n: x.length, x, z: x.map(() => z), nx: zero, nz: one, tx: one, tz: zero };
}
const roads = [road(6), road(-6)];
const index = new RoadIndex(roads);
const cells = index.nearCells.size;
const out = {};
let checks = 0;
for (const x of [-160, -48, -24.01, -24, -1.5, 0, 23.99, 24, 48, 149, 2000]) {
  for (const z of [-72, -24, -6, 0, 6, 24, 34, 100]) {
    for (const radius of [28, 24, 36, 30, 10, 60, 160, 28]) {
      for (const only of [-1, 0, 1]) {
        let best = radius ** 2, key = Infinity, expected = null;
        for (const [ci, c] of roads.entries()) {
          if (only >= 0 && ci !== only) continue;
          for (let i = 0; i < c.n; i++) {
            const along = x - c.x[i], u = z - c.z[i], d2 = along ** 2 + u ** 2;
            const cell = Math.floor(c.x[i] / 24) * 100003 + Math.floor(c.z[i] / 24);
            if (d2 < best || (expected && d2 === best && cell < key)) {
              best = d2;
              key = cell;
              expected = { c, ci, i, d: Math.sqrt(best), u, along };
            }
          }
        }
        assert.deepEqual(index.query(x, z, radius, only, out), expected);
        checks++;
      }
    }
  }
}
assert.equal(index.nearCells.size, cells);
console.log('Road sample checks passed', checks);
