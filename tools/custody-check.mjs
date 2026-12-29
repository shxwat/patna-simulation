// Arrested at the wheel in the running game: dark, then on foot at the gate of the nearest police station, free to walk.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 960, height: 540 });
try {
  const { page, errors } = await openPage(context, '?debug&autostart&intro=0&live=0&loc=marine-drive&q=balanced&mode=custom&hour=15&start=drive&weather=clear');
  await page.waitForFunction(() => window.__game?.world?.policeStations && !document.getElementById('loading'), null, { timeout: 120000 });
  await page.waitForTimeout(1000);
  // Each station: a free gateway on dry ground beside its street, and no two in one place.
  const sites = await page.evaluate(() => {
    const W = __game.world, S = W.policeStations;
    return S.map((s) => {
      const [x, z] = s.at(.55, .25), y = W.walkAt(x, z, s.y);
      let road = false; for (let d = 1; d < 9 && !road; d += .5) road = W.streetCls(...s.at(0, d), 0) >= 0;
      return { id: s.id, wall: !!W.bounds(x, z, .35, true, x, y), step: Math.abs(y - s.y), road, onRoad: W.streetCls(x, z, 0) >= 0, water: W.waterDepth(x, z, y),
        next: Math.min(...S.filter((o) => o !== s).map((o) => Math.hypot(o.x - s.x, o.z - s.z))) };
    });
  });
  assert.ok(sites.length >= 25, 'stations ' + sites.length);
  for (const s of sites) assert.ok(!s.wall && s.step < .15 && s.road && !s.onRoad && s.water < .1 && s.next > 400, 'gate of ' + JSON.stringify(s));

  const state = () => page.evaluate(() => {
    const g = __game, a = g.mode === 'car' ? g.car : g.walker, near = (p) => g.world.policeStations.map((s) => ({ id: s.id, d: Math.hypot(s.x - p.x, s.z - p.z) })).sort((a, b) => a.d - b.d)[0];
    return { mode: g.mode, x: a.x, z: a.z, ...near(a), held: g.police.detained, level: g.police.level, busy: g.fullmap.travel.busy, shade: getComputedStyle(document.getElementById('travelShade')).visibility };
  });
  const before = await state();
  assert.equal(before.mode, 'car');
  await page.evaluate(() => {   // an officer beside the car has them at the next tick
    const p = __game.police, update = p.update.bind(p); p.report('fight', 2);
    p.update = (...a) => { p.update = update; const f = a[1]; p.arrest.begin({ x: f.x + 2.5, z: f.z + 2.5, y: f.y, yaw: 0 }, __game.car); return p.bust(); };
  });
  await page.waitForFunction(() => __game.fullmap.travel.busy, null, { timeout: 30000 });
  await page.waitForFunction(() => !__game.fullmap.travel.busy, null, { timeout: 60000 });
  const after = await state();
  assert.ok(after.mode === 'foot' && after.id === before.id && after.d < 1.5, 'let go at ' + JSON.stringify({ before, after }));
  assert.ok(!after.held && !after.level && after.shade === 'hidden', 'still held ' + JSON.stringify(after));
  await page.keyboard.down('KeyS'); await page.waitForTimeout(1500); await page.keyboard.up('KeyS');
  const walked = await state();
  assert.ok(Math.hypot(walked.x - after.x, walked.z - after.z) > .8, 'cannot walk away');
  assert.deepEqual(errors, []);
  console.log({ stations: sites.length, caught: Math.round(before.d) + ' m off', out: after.id });
} finally { await browser.close(); }
