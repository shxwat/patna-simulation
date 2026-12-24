// Controlled checkpoint integration. Skip dialogue and place the actor at each playable objective.
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const review = process.argv[2];
if (review) mkdirSync(review, { recursive: true });
const { browser, context } = await launch({ width: 960, height: 540 });
try {
  const { page, errors } = await openPage(context, '?storymode&capture&live=0&mode=custom&q=low&loc=marine-drive&hour=14');
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text(), m.location().url);
  });
  page.on('pageerror', (e) => console.error(e.stack));
  await page.waitForFunction(() => window.__game?.career && !document.querySelector('#loading'), null, {
    timeout: 120000,
  });
  await page.evaluate(() => __game.career.toggle());
  assert.equal(await page.locator('#career [data-do="arrival"]').innerText(), 'Start');
  await page.locator('[data-do="arrival"]').click();
  await page.waitForFunction(() => __game.story?.current?.id === 'train');
  const freeRoamMap = await page.evaluateHandle(() => __game.walker.av.eyeMaterial.map);
  const seen = new Set();
  for (let i = 0; i < (review ? 6500 : 2200); ++i) {
    const status = await page.evaluate(
      ([i, review]) => {
        const g = __game,
          s = g.story,
          scene = s.current?.id;
        if (!s.active) return null;
        const state = [scene, s.mode, g.mode].join('/');
        if (s.mode === 'playable') {
          if (g.mode === 'foot') {
            const outfit = s.actors.get('raghu').body.avatar.eyeMaterial.map;
            if (!outfit || g.walker.av.eyeMaterial.map !== outfit) throw Error('Changed outfit during ' + scene);
          }
          if (scene === 'walkToAuto') {
            const props = s.actors.get('raghu').props;
            for (const key of ['suitcase', 'duffel']) {
              if (props.get(key)?.parent !== g.walker.group) throw Error('Missing playable luggage ' + key);
            }
          }
          if (!g.fullmap.waypoint?.mission) throw Error('No story pin before first map open');
          if (g.mode === 'car' && !g.fullmap.route?.authored) throw Error('Missing Digha route');
          if (scene === 'bulletRide' && g.mode === 'car') {
            const { autoDrop } = s.places.mamaHouse;
            const start = s.places.bulletGuide[0];
            if (Math.hypot(g.car.x - start.x, g.car.z - start.z) > 1) throw Error('Bullet starts off the guide');
            // Leave room for the chase camera behind the bike, clear of the pier at the auto stop.
            const clearance =
              (g.car.x - autoDrop.x) * Math.sin(g.car.yaw) + (g.car.z - autoDrop.z) * Math.cos(g.car.yaw);
            if (clearance < 8) throw Error('Digha pier obstructs the Bullet start');
          }
          const pin = g.fullmap.waypoint;
          const p = pin.via?.at(-1) || pin;
          const y = p.y ?? g.world.walkAt(p.x, p.z, g.walker.y);
          Object.assign(g.mode === 'car' ? g.car : g.walker, { x: p.x, y, z: p.z, speed: 0, vx: 0, vz: 0 });
          __press('KeyF');
        } else if (s.mode === 'cutscene') {
          if (s.current?.skippable === false || (review && s.current?.independent)) s.ui.advance();
          else s.skipScene();
        }
        // Capture mode's __step uses the free-roam camera. Present through
        // the real frame path when collecting shots of the director.
        for (let j = 0; j < (review ? 6 : 16); j++) __step(1 / 30, [], !review && j === 15 && i % 10 === 0);
        if (review && i % 3 === 0) g.frame(1 / 60);
        return state;
      },
      [i, !!review]
    );
    if (!status) break;
    if (!seen.has(status)) console.log(status);
    seen.add(status);
    if (review && i % 3 === 0) {
      await page.screenshot({
        path: review + '/' + String(i).padStart(4, '0') + '-' + status.split('/')[0] + '.jpg',
      });
    }
  }
  for (const id of [
    'walkToAuto/playable/foot',
    'bulletRide/playable/car',
    'bulletRide/playable/foot',
    'firstShift/playable/foot',
    'firstShift/playable/car',
    'eveningShift/playable/car',
    'rideHome/playable/car',
    'thana/cutscene/foot',
  ])
    assert.ok(seen.has(id), id);
  assert.deepEqual(
    await page.evaluate(() => [__game.story.active, __game.career.state.chapter, __game.career.state.run]),
    [false, 1, null]
  );
  const exit = await page.evaluate(() => {
    const g = __game;
    for (let i = 0; i < 60; i++) __step(1 / 60, [], false);
    const w = g.walker;
    const pose = { x: w.x, y: w.y, z: w.z };
    const floor = g.world.walkAt(w.x, w.z, w.y);
    const visible = w.group.visible;
    for (let i = 0; i < 60; i++) __step(1 / 60, ['KeyW'], i === 59);
    return { mode: g.mode, pose, floor, visible, distance: Math.hypot(w.x - pose.x, w.z - pose.z) };
  });
  console.log('Post-story walk', exit);
  assert.equal(exit.mode, 'foot');
  assert.ok(exit.visible && Math.abs(exit.pose.y - exit.floor) < 0.1 && exit.distance > 0.25);
  await page.evaluate(() => __game.career.toggle());
  assert.ok(await page.evaluate(map => __game.walker.av.eyeMaterial.map === map, freeRoamMap));
  await freeRoamMap.dispose();
  assert.equal(await page.locator('#career [data-do="arrival"]').innerText(), 'Replay Act 1');
  assert.equal(await page.locator('#career [data-do^="replay-"]').count(), 0);
  assert.doesNotMatch(await page.locator('#career').innerText(), /Jobs|Boring Road Rush|10 chapters/i);
  await page.locator('#career [data-do="tab1"]').click();
  await page.locator('#career [data-do="repair"]').waitFor();
  assert.equal(await page.evaluate(() => __game.career.state.act1Complete), true);
  assert.equal(await page.evaluate(() => __game.career.state.cash), 5000 + 48 + 612 + 824);
  assert.deepEqual(errors, []);
  console.log('PASS Act 1 ' + (review ? 'cutscenes' : 'skip') + ', playable checkpoints and garage');
} finally {
  await browser.close();
}
