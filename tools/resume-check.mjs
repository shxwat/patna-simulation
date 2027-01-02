// Coming back to a game left at the wheel: the same vehicle, in the same place, with the player in it.
//   node tools/resume-check.mjs [drive|bike|foot|deck|broken ...]
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
import { seedCompletedIntro } from './completed-intro.mjs';

const wanted = process.argv.slice(2);
const play = async (context) => {
  const { page, errors } = await openPage(context, '?debug&live=0&q=low&loc=marine-drive');
  page.setDefaultTimeout(90000);
  return { page, errors };
};
const into = async (page, word) => {
  await page.locator('#playCity').waitFor();
  assert.match(await page.locator('#playCity strong').textContent(), word);
  await page.locator('#playCity').click();
  await page.waitForFunction(() => window.__game && !document.getElementById('loading'));
};
const now = (page) => page.evaluate(() => {
  const { car, walker, mode } = __game;
  return { mode, hidden: !walker.group.visible, car: { type: car.type, variant: car.variant, plateId: car.plateId, x: car.x, y: car.y, z: car.z, yaw: car.yaw, driven: car.driven, health: car.condition?.health ?? 100 },
    walker: { x: walker.x, y: walker.y, z: walker.z }, ground: __game.world.heightAt(car.x, car.z, car.y) };
});
const off = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const spot = (page, test) => page.evaluate((test) => {   // a point in the middle of a lane
  const fits = new Function('p', 'q', 'return ' + test);
  for (const path of __game.traffic.paths) if (path.len > 200) { const q = { ...path.sample(path.len / 2, {}) }; if (fits(path, q)) return { x: q.x, y: q.y, z: q.z, yaw: q.yaw }; }
  return null;
}, test);

const parts = {
  // driven a way off, the page closed at the wheel
  async drive(context) {
    const { page, errors } = await play(context);
    await into(page, /^Play/);
    const at = await spot(page, '!p.deck && /Boring Road/.test(p.name || p.road || "")') ?? await spot(page, '!p.deck && Math.hypot(q.x - 3600, q.z + 4900) > 2000');
    await page.evaluate((at) => {
      const { car, walker } = __game;
      Object.assign(car, at, { vx: 0, vz: 0, speed: 0, vf: 0 }); walker.x = at.x + Math.cos(at.yaw) * 1.9; walker.z = at.z - Math.sin(at.yaw) * 1.9; walker.y = at.y;
    }, at);
    await page.waitForTimeout(2500);
    await page.keyboard.press('f');
    await page.waitForFunction(() => __game.mode === 'car');
    await page.keyboard.down('w'); await page.waitForTimeout(1500); await page.keyboard.up('w');
    await page.keyboard.down('Space'); await page.waitForFunction(() => Math.abs(__game.car.speed) < .1); await page.keyboard.up('Space');
    const left = await now(page); console.log('   ', JSON.stringify(left));
    // Exit game keeps this very place, and only says so when it is true
    await page.evaluate(() => { window.close = () => { window.closing = true; }; localStorage.removeItem('patna.career.v1'); });
    await page.keyboard.press('Escape'); await page.locator('#pause nav[data-for="home"] [data-act="exit"]').click();
    const exit = await page.evaluate(() => ({ text: document.querySelector('[data-pane="exit"] p').textContent, closing: window.closing, pose: JSON.parse(localStorage.getItem('patna.career.v1'))?.freePose }));
    assert.equal(exit.text, 'Your game is saved. You can close this tab now.'); assert.equal(exit.closing, true); assert.ok(exit.pose.driving && off(exit.pose, left.car) < 1);
    await page.reload();
    await into(page, /^Continue/);
    const back = await now(page);
    assert.equal(back.mode, 'car'); assert.deepEqual([back.hidden, back.car.driven], [left.hidden, left.car.driven]);
    assert.ok(off(left.car, back.car) < 1, 'the car moved ' + off(left.car, back.car)); assert.equal(back.car.plateId, left.car.plateId); assert.equal(back.car.variant, left.car.variant);
    await page.keyboard.down('w'); await page.waitForFunction((p) => Math.hypot(__game.car.x - p.x, __game.car.z - p.z) > 3, back.car); await page.keyboard.up('w');
    await page.keyboard.down('Space'); await page.waitForFunction(() => Math.abs(__game.car.speed) < .1); await page.keyboard.up('Space');
    await page.keyboard.press('f'); await page.waitForFunction(() => __game.mode === 'foot');
    return errors;
  },
  bike: (context) => seeded(context, { type: 'bike', variant: 'Pulsar150', driving: true }),
  deck: (context) => seeded(context, { type: 'auto', variant: 'Erick', driving: true }, '(p.deck || q.y > 5) && q.y > 5'),
  foot: (context) => seeded(context, { type: 'suv', variant: 'Scorpio', driving: false, health: 60 }),
  // a save somebody has edited, or of a vehicle that is no longer in the game
  async broken(context) {
    const errors = [];
    for (const ride of [{ type: 'car', variant: 'NoSuchCar', plateId: 1000001, paint: null, x: 3600, y: 0, z: -4900, yaw: 0, health: 100 }, { variant: 7 }]) {
      const fresh = await context.browser().newContext({ viewport: { width: 1024, height: 600 } });
      await seedCompletedIntro(fresh, { x: 3600, y: 0, z: -4915, yaw: 0, driving: true, ride });
      const { page, errors: seen } = await play(fresh);
      await into(page, /^Continue/);
      const back = await now(page);
      assert.equal(back.mode, 'foot'); assert.ok(off(back.walker, { x: 3600, z: -4915 }) < 1);
      errors.push(...seen); await fresh.close();
    }
    return errors;
  },
};
async function seeded(context, { driving, ...vehicle }, test = '!p.deck && Math.hypot(q.x - 3600, q.z + 4900) > 2000') {
  const probe = await context.browser().newContext({ viewport: { width: 640, height: 360 } });
  const first = await play(probe); await into(first.page, /^Play/);
  const at = await spot(first.page, test); await probe.close();
  assert.ok(at, 'no such road');
  const ride = { plateId: 1234567, paint: 0x3a5f8a, health: 100, taken: false, policeBar: false, ...vehicle, ...at };
  const stand = driving ? at : { ...at, x: at.x + 4 };
  await seedCompletedIntro(context, { ...stand, ...(driving && { driving }), ride });
  const { page, errors } = await play(context);
  await into(page, /^Continue/);
  await page.waitForTimeout(1500);
  const back = await now(page);
  console.log('   ', JSON.stringify(back));
  assert.equal(back.mode, driving ? 'car' : 'foot'); assert.equal(back.hidden, false); assert.equal(back.car.driven, !!driving);
  assert.equal(back.car.variant, ride.variant); assert.equal(back.car.plateId, ride.plateId); assert.equal(back.car.health, ride.health);
  assert.ok(off(back.car, at) < 1.5, 'moved ' + off(back.car, at)); assert.ok(Math.abs(back.car.y - at.y) < .6, 'height ' + back.car.y + ' for ' + at.y);
  if (!driving) assert.ok(off(back.walker, stand) < 1);
  await page.screenshot({ path: `/tmp/patna-resume-${vehicle.variant}.jpg` });
  return errors;
}

for (const [name, run] of Object.entries(parts)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const { browser, context } = await launch({ width: 1024, height: 600 });
  try { assert.deepEqual(await run(context), []); console.log('PASS', name); }
  catch (error) { console.log('FAIL', name, error.message); process.exitCode = 1; }
  finally { await browser.close(); }
}
