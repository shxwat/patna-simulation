// Reproduce a car crossing the Boring Canal Road shot at right angles.
// Exercise the actual story driver and collision geometry without streaming a city.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch();
try {
  const { page, errors } = await openPage(context, '?debug', { shellOnly: true });
  const clearance = await page.evaluate(async () => {
    const { Traffic } = await import('/src/vehicles/traffic.js');
    const { TYRE_LIFT } = await import('/src/core/assets.js');
    const v = { x: 2, y: 5, z: 6 };
    const fit = (lift, distance = 10) => Traffic.prototype.surfaceOffset.call(
      { driveSurfaceAt: (_x, _z, y) => y + lift }, v, distance
    );
    const gaps = [0, .02, .047].map(lift => +(TYRE_LIFT + fit(lift) - lift).toFixed(4));
    const ignored = [fit(5), fit(-5), fit(0, 26)];
    v.wreck = true;
    ignored.push(fit(0));
    return { gaps, ignored, y: v.y };
  });
  assert.deepEqual(clearance, { gaps: [.003, .003, .003], ignored: [0, 0, 0, 0], y: 5 });
  const runs = await page.evaluate(async () => {
    const { StoryVehicle } = await import('/src/story/actors.js');
    const { boxesOverlap, sameLevel, vehicleBox } = await import('/src/core/collision.js');
    function run(y, late = false) {
      const car = { x: 1.9, y, z: 14, speed: 0, yaw: Math.PI / 2, dims: { W: 1.74, L: 3.86, H: 1.53 } };
      const dims = { L: 2.65, W: 1.32, H: 1.75 };
      const pv = { dims, x: 0, y: 0, z: 0, yaw: 0, speed: 9, wheelbase: 2, groundVisuals() {}, render() {} };
      const auto = Object.assign(Object.create(StoryVehicle.prototype), {
        pv, dims, prev: {}, occupants: new Map(), road: { heightAt: () => 0 },
        stuck: 0, nearby: [], otherBox: {}, nextBox: {}, hideRider() {},
        story: {
          task: start => new Promise(start),
          traffic: {
            near(x, z, radius, list) {
              list.length = 0;
              if (!late || z > 11.55) list.push(car);
              return list;
            },
          },
        },
      });
      auto.drive([0, 30], { speed: 9 });
      let overlaps = 0;
      for (let i = 0; i < 600 && auto.drive_; i++) {
        auto.update(1 / 60);
        if (sameLevel(pv.y, dims.H, car) && boxesOverlap(vehicleBox(pv), vehicleBox(car))) overlaps++;
      }
      return { overlaps, z: pv.z, speed: pv.speed, finished: !auto.drive_ };
    }
    return [run(0), run(0, true), run(5)];
  });
  console.table(runs);
  for (const shot of runs) {
    assert.equal(shot.overlaps, 0);
    assert.ok(shot.finished && shot.speed === 0);
  }
  assert.ok(runs[0].z > 9 && runs[0].z < 11, 'Stop short of the side of a crossing car');
  assert.ok(runs[1].z > 11.55 && runs[1].z < 11.81, 'Reject a penetrating step after late entry');
  assert.ok(runs[2].z > 29.95, 'A different road deck must stay clear');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
