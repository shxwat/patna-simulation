// No vehicle and no walker gets inside a ramp that stands on fill: every few metres of every such ramp, something is
// sent at it from the ground on both sides. It has to climb the bank or be stopped, never pass under the asphalt.
// And no car drops off the foot of a walled ramp that comes down to a street: where its edge is higher than a kerb a wall
// stands. Slip roads into the Ganga Path are open where they merge.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 320, height: 200 });
try {
  const { page, errors } = await openPage(context, '?capture&debug&intro=0&live=0&loc=marine-drive&q=low&mode=custom&hour=12&traffic=0&start=drive');
  await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
  const r = await page.evaluate(() => {
    const W = __game.world, bad = [];
    let sent = 0, climbed = 0, stopped = 0;
    for (const l of W.ways) for (let n = 1; n < (l.fillAt?.length || 0); n += 2) {
      const s = l.fillAt[n]; let i = 0; while (i < l.s.length - 2 && l.s[i + 1] < s) i++;
      const [ax, az] = l.p[i], [bx, bz] = l.p[i + 1], L = Math.hypot(bx - ax, bz - az), f = (s - l.s[i]) / L;
      const cx = ax + (bx - ax) * f, cz = az + (bz - az) * f, top = l.y[i] + (l.y[i + 1] - l.y[i]) * f, nx = (bz - az) / L, nz = -(bx - ax) / L;
      for (const side of [-1, 1]) for (const foot of [false, true]) {
        const from = l.hw + 3 + (top - W.terrainAt(cx, cz)) * 1.8;
        let x = cx + nx * side * from, z = cz + nz * side * from, y = W.walkAt(x, z, top - 1.4), held = 0;   // on the bank of the next ramp where one lies here
        if (y > top - 1 || W.buried(x, z, y) || [-10, -7, -4, 0, 4].some((h) => h > y && h < top + 1 && W.trafficSurfaceAt(x, z, h, .5)) || W.trafficSurfaceAt(x, z, top, .5)) continue;   // another road, not open ground
        sent++;
        const step = foot ? .1 : .3, radius = foot ? .32 : .95;
        for (let k = 0; k < from / step * 1.3 && held < 25; k++) {
          const ox = x, oz = z; x -= nx * side * step; z -= nz * side * step;
          // A house in the way (a rough box here: its street is not loaded) ends the run like a wall.
          if (W.containsBuilding(x, z, radius)) { held = 25; break; }
          for (let t = 0; t < 2; t++) { const b = W.bounds(x, z, radius, foot, ox, y); if (b) { x += b.x; z += b.z; } }
          if (W.wallBetween(ox, oz, x, z, y)) { x = ox; z = oz; }   // as player.js does
          y = foot ? W.walkAt(x, z, y) : W.heightAt(x, z, y);
          held = Math.hypot(x - ox, z - oz) < step * .3 ? held + 1 : 0;
          const u = (x - cx) * nx + (z - cz) * nz, v = Math.abs((x - cx) * nz - (z - cz) * nx);
          if (v < 1.5 && Math.abs(u) < l.hw - .4 && y < top - .9) { bad.push([l.id, Math.round(cx), Math.round(cz), foot ? 'walker' : 'car', side, +(top - y).toFixed(1)]); break; }
          if (y > top - .4) { climbed++; break; }
        }
        if (held >= 25) stopped++;
      }
    }
    // [way, x, z, drop] where the edge of a walled ramp is open, and how much of it was looked at
    const open = []; let edge = 0;
    for (const l of W.ways) if (l.embankment && !l.foot && !l.mainConnection) for (let i = 0; i + 1 < l.p.length; i++) {
      const [ax, az] = l.p[i], [bx, bz] = l.p[i + 1], L = Math.hypot(bx - ax, bz - az), nx = (bz - az) / L, nz = -(bx - ax) / L;
      for (let s = .25; s < L; s += .5) for (const side of [-1, 1]) {
        const x = ax + (bx - ax) * s / L, z = az + (bz - az) * s / L, y = l.y[i] + (l.y[i + 1] - l.y[i]) * s / L, at = (u) => [x + nx * side * u, z + nz * side * u];
        const drop = y - W.heightAt(...at(l.hw + 1), y + .3);
        if (drop < .3 || drop > 1.2) continue;
        edge++;
        if (!W.wallBetween(...at(l.hw - .4), ...at(l.hw + 1), y)) open.push([l.id, Math.round(x), Math.round(z), +drop.toFixed(2)]);
      }
    }
    return { sent, climbed, stopped, bad, edge, open };
  });
  console.log(`${r.sent} sent at the ramps: ${r.climbed} up on the road, ${r.stopped} stopped, ${r.bad.length} inside`);
  const by = {}; for (const b of r.bad) (by[b[0]] ||= []).push(b.slice(1).join(' '));
  for (const id in by) console.log(id, by[id].length, by[id].slice(0, 4).join(' | '));
  console.log(`${r.edge / 2} m of low ramp edge: ${r.open.length / 2} m without a wall`, r.open.slice(0, 4).join(' | '));
  assert.ok(r.sent > 200 && r.edge > 200, 'too few places tried');
  assert.equal(r.bad.length, 0, 'inside a ramp');
  assert.equal(r.open.length, 0, 'an open edge at the foot of a ramp');
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
