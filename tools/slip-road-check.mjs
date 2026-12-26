// Every slip road that joins the Ganga Path lies level with it wherever their asphalt touches. A step in the middle of
// a merge stops a car like a wall nobody can see. Also the steepest ramp.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 320, height: 200 });
try {
  const { page, errors } = await openPage(context, '?capture&debug&intro=0&live=0&loc=marine-drive&q=low&mode=custom&hour=12&traffic=0&start=drive');
  await page.waitForFunction(() => window.__game, null, { timeout: 120000 });
  const roads = await page.evaluate(() => {
    const W = __game.world, out = [];
    for (const l of W.ways) {
      if (!l.joins?.some(([, type]) => type === 'main') || l.foot) continue;
      let step = 0, at = null, grade = 0;
      for (let i = 0; i + 1 < l.p.length; i++) {
        const [ax, az] = l.p[i], [bx, bz] = l.p[i + 1], n = Math.hypot(bx - ax, bz - az);
        if (n < .1) continue;
        if (n > 2) grade = Math.max(grade, Math.abs(l.y[i + 1] - l.y[i]) / n);
        for (let t = 0; t < n; t += 2) for (const s of [1, -1]) {
          const k = (l.hw + .55) * s, y = l.y[i] + (l.y[i + 1] - l.y[i]) * t / n;
          const x = ax + (bx - ax) * t / n + (bz - az) / n * k, z = az + (bz - az) * t / n - (bx - ax) / n * k, h = W.heightAt(x, z, 1.2);
          if (Math.abs(h) < .3 && h - y > step && h - y < 1.1 && W.trafficSurfaceAt(x, z, h, 0)) { step = h - y; at = [Math.round(x), Math.round(z)]; }
        }
      }
      out.push({ id: l.id, step: +step.toFixed(2), at, grade: +(grade * 100).toFixed(1) });
    }
    return out;
  });
  assert.ok(roads.length > 25, `only ${roads.length} slip roads found`);
  assert.deepEqual(roads.filter((r) => r.step > .15), [], 'steps in a merge');
  assert.deepEqual(roads.filter((r) => r.grade > 9), [], 'ramps too steep');
  assert.deepEqual(errors, []);
  console.log(`${roads.length} slip roads level where they merge; largest step ${Math.max(...roads.map((r) => r.step))} m, steepest ${Math.max(...roads.map((r) => r.grade))} %`);
} finally { await browser.close(); }
