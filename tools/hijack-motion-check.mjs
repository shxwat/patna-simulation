// Reproduce the steering handoff in an occupied Scorpio. Sample every tick,
// including phase boundaries that a screenshot sweep can miss.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 960, height: 540 });
try {
  const { page, errors } = await openPage(context,
    '?capture&map=compact&mode=custom&hour=14&live=0&q=balanced&traffic=24&z=-946&car=Fortuner');
  await page.waitForFunction(() => window.__step, null, { timeout: 120000 });
  const result = await page.evaluate(() => {
    const g = __game, w = g.walker;
    __press('KeyF');
    for (let i = 0; i < 360 && (i === 0 || g.jack); i++) __step(1/60, [], false);
    if (g.mode !== 'foot') throw Error('Failed to leave initial car');
    w.z += 7;
    w.vx = w.vz = 0;
    const car = g.traffic.vehicles.find(v => v.variant === 'ScorpioS11' && v.seats.length);
    if (!car) throw Error('Missing occupied Scorpio');
    const staged = { ...car, cell: undefined, x: w.x + 1.68, y: w.y, z: w.z + .24, yaw: 0, speed: 0, active: true };
    g.traffic.reindex(staged);
    if (!g.interactions.start({ kind: 'ai', v: staged })) throw Error('Failed to start hijack');
    const previous = {};
    let samples = 0, angle = 0, distance = 0;
    for (let i = 0; i < 720 && g.jack; i++) {
      __step(1/60, [], false);
      if (g.jack?.phase !== 'transfer') continue;
      samples++;
      for (const name of ['RightHand','LeftHand','RightForeArm','LeftForeArm']) {
        const bone = w.av.bones[name];
        const p = bone.getWorldPosition(w.group.position.clone());
        const q = bone.getWorldQuaternion(w.group.quaternion.clone());
        if (previous[name]) {
          angle = Math.max(angle, q.angleTo(previous[name].q));
          distance = Math.max(distance, p.distanceTo(previous[name].p));
        }
        previous[name] = { p, q };
      }
    }
    return { samples, angle, distance, mode: g.mode, finished: !g.jack };
  });
  console.log(result);
  assert.deepEqual(errors, []);
  assert.ok(result.finished && result.mode === 'car' && result.samples > 30);
  assert.ok(result.angle < .32 && result.distance < .11, 'Arm discontinuity at 60 Hz');
} finally {
  await browser.close();
}
