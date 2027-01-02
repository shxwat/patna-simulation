// Live browser playthrough. Only keyboard input controls the player.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
import { fullResolution } from './benchmarks/drive-full-resolution.mjs';
import { observeStoryFrames, stats } from './benchmarks/story-frames.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.argv[2] || '/tmp/patna-story';
mkdirSync(out, { recursive: true });
const check = process.argv.includes('--timing') ? 'timing' : process.argv.includes('--visual') ? 'visual' : null;
const { browser, context } = await launch(check ? { width: 1280, height: 720 } : { width: 1100, height: 640 });
const review = process.argv.includes('--review');
// Optional checkpoint fixture for reproducing the drive independently.
const resume = process.argv.includes('--resume-bike');
const night = process.argv.includes('--night');
const chai = process.argv.includes('--after-chai') || night;
if (chai) {
  const { fresh, saveKey } = await import('../src/gameplay/career-save.js');
  await context.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [
      saveKey,
      JSON.stringify({
        ...fresh(),
        chapter: 1,
        records: { arrival: { wins: 1, time: 480, grade: 'S' } },
        run: night ? { id: 'arrival', i: 0, left: 0, scene: 'lastOrder' } : null,
      }),
    ]
  );
} else if (resume) {
  const { fresh, saveKey } = await import('../src/gameplay/career-save.js');
  const run = { id: 'arrival', i: 0, left: 0, elapsed: 0, hits: 0, alerted: false, scene: 'bulletRide' };
  await context.addInitScript(
    ([key, save]) => localStorage.setItem(key, save),
    [saveKey, JSON.stringify({ ...fresh(), run })]
  );
}
if (check || process.argv.includes('--seeded'))
  await context.addInitScript(() => {
    let n = 77;
    Math.random = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296;
  });
const started = Date.now();
try {
  const { page, errors } = await openPage(
    context,
    '?storymode&debug&live=0&q=balanced&loc=marine-drive&mode=custom&hour=14' +
      (check
        ? '&simSeed=77&traffic=48&weather=clear'
        : process.argv.includes('--seeded')
          ? '&simSeed=77&weather=clear'
          : ''),
    check ? { transform: fullResolution } : {}
  );
  // A failed scene can return the player to free roam. Chapter completion
  // alone must not turn that into a successful playthrough.
  const sceneErrors = [];
  page.on('pageerror', (e) => console.log(e.stack));
  page.on('console', (m) => {
    if (m.type() === 'error' && /\[story\] (scene|end of)|\[career story\]/.test(m.text()))
      sceneErrors.push(m.text());
    if (/\[story|\[career|THREE\.WebGLProgram/.test(m.text())) console.log(m.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) console.log(r.status(), r.url());
  });
  await page.locator('#playStory').waitFor({ state: 'visible', timeout: 120000 });
  const chosen = Date.now();
  await page.locator('#playStory').click({ timeout: 120000 });
  await page.waitForFunction(() => window.__game?.story?.current && !document.querySelector('#loading'), null, {
    timeout: 60000,
  });
  console.log('Story ready after selection (ms)', Date.now() - chosen);
  let held = [],
    before,
    next = 0,
    index = 1;
  if (check) await page.evaluate(observeStoryFrames, check);
  const seen = new Set();
  let guided = false;
  while (Date.now() - started < 1500000) {
    const frame = await page.evaluate((index) => {
      const g = __game,
        s = g.story,
        a = g.mode === 'car' ? g.car : g.walker;
      const keys = [],
        id = s.current?.id,
        p = s.places;
      const d = (x, z) => Math.hypot(x - a.x, z - a.z);
      if (s.mode === 'playable') {
        if (g.mode === 'foot') {
          const goal = g.fullmap.waypoint || (id === 'walkToAuto' ? p.autoStand : p.chaiStall.counter);
          const turn = Math.atan2(goal.x - a.x, goal.z - a.z) - g.camS.yaw - g.camS.uYaw;
          if (s.hudPrompt && d(goal.x, goal.z) < (id === 'walkToAuto' ? 3.12 : 1.9)) keys.push('f');
          else {
            if (Math.abs(Math.cos(turn)) > 0.38) keys.push(Math.cos(turn) > 0 ? 'w' : 's');
            if (Math.abs(Math.sin(turn)) > 0.38) keys.push(Math.sin(turn) > 0 ? 'a' : 'd');
            let w = window.walkTest;
            if (!w || w.pin !== goal || (d(w.x, w.z) > 0.8 && s.clock > w.until)) {
              w = window.walkTest = { pin: goal, since: s.clock, x: a.x, z: a.z, until: 0 };
            }
            if (s.clock - w.since > 1.6 && s.clock > w.until) {
              w.until = s.clock + 1.9;
              w.since = w.until;
              w.cross = Math.abs(Math.sin(turn)) > 0.6 ? 'w' : 'a';
              w.primary = keys[0];
            }
            if (s.clock < w.until) {
              keys.length = 0;
              keys.push(w.until - s.clock > 0.73 ? w.cross : w.primary);
            }
          }
        } else {
          if (id === 'bulletRide' && a.speed > 1 && g.camS.mode !== 5) {
            if (
              g.walker.group.visible ||
              a.driver.visible ||
              !s.actors.get('raghu').group.visible ||
              !s.actors.get('mamaji').group.visible
            )
              throw Error('Expected only Raghu and Mama on the moving Bullet');
          }
          const route = id === 'bulletRide' ? p.bulletRoute : g.fullmap.waypoint.via.map((p) => [p.x, p.z]);
          if (window.lastRide !== id) {
            window.lastRide = id;
            index = 1;
            window.driver = { since: s.clock, x: a.x, z: a.z, recovery: 0, attempts: 0 };
          }
          while (index < route.length - 1 && d(...route[index]) < Math.max(5, a.speed * 0.72)) index++;
          const [x, z] = route[index];
          const angle = Math.atan2(x - a.x, z - a.z) - a.yaw;
          let turn = Math.atan2(Math.sin(angle), Math.cos(angle)) - 0.15 * a.steer;
          // ride round whoever is in the way, as a player would
          let ahead = 12, side = 0;
          for (const v of g.traffic.near(a.x, a.z, 14)) {
            if (v === a || Math.abs(v.y - a.y) > 2) continue;
            const c = Math.cos(a.yaw), q = Math.sin(a.yaw), dx = v.x - a.x, dz = v.z - a.z, forward = dx * q + dz * c, left = dx * c - dz * q;
            if (forward > 0.5 && forward < ahead && Math.abs(left) < (v.dims?.W ?? 0.8) / 2 + 0.9) { ahead = forward; side = left > 0 ? -1 : 1; }
          }
          if (side) turn += side * 0.34 * (1 - ahead / 14);
          const speed =
            side ? 4 : Math.abs(turn) > 0.32 ? 3 : (index >= 10 && index <= 16) || (index >= 38 && index <= 43) ? 4 : 8;
          if (d(...route.at(-1)) < 4.6 && index === route.length - 1) {
            if (a.speed > 0.7) keys.push('s');
          } else if (a.speed < speed) keys.push('w');
          else if (a.speed > speed + 1) keys.push('s');
          if (Math.abs(turn) > 0.05) keys.push(turn > 0 ? 'a' : 'd');
          // A wrong-way bike or a stationary queue can block the authored line.
          // Recover with normal controls. Never move the rider or clear traffic.
          const driver = window.driver;
          if (d(driver.x, driver.z) > 1.5) Object.assign(driver, { since: s.clock, x: a.x, z: a.z });
          if (s.clock - driver.since > 3 && s.clock > driver.recovery && d(...route.at(-1)) > 4.62) {
            if (++driver.attempts > 5) throw Error('Blocked on ' + id + ' near ' + a.x + ', ' + a.z);
            driver.back = 0.9 + 0.7 * driver.attempts;   // further back each time
            driver.recovery = s.clock + driver.back + 1;
            driver.since = driver.recovery;
          }
          const left = driver.recovery - s.clock;
          if (left > 0) {
            keys.length = 0;
            keys.push(left > 1 ? 's' : 'w');
            // the nose comes round to the road: in reverse the bars turn the other way
            if (Math.abs(turn) > 0.05) keys.push(turn > 0 === left > 1 ? 'd' : 'a');
          }
        }
      }
      return {
        state: [id, s.mode, g.mode].join('/'),
        keys,
        index,
        clock: s.clock.toFixed(1),
        pose: [a.x, a.y, a.z, a.yaw, a.speed].map((n) => n.toFixed(2)),
        guide: g.fullmap?.route?.authored ? g.fullmap.route.index : undefined,
        offRoute: g.mode === 'car' && s.mode === 'playable' && !g.fullmap?.route?.authored,
        hp: g.hp,
        complete: g.career.state.act1Complete,
      };
    }, index);
    if (sceneErrors.length) throw Error(sceneErrors.join('\n'));
    index = frame.index;
    if (process.argv.includes('--advance-lines') && frame.state.includes('/cutscene/'))
      await page.keyboard.press('Enter');
    if (frame.offRoute) throw Error('Lost Bullet route at ' + frame.pose.join(' '));
    if (frame.state === 'bulletRide/playable/car' && Number.isFinite(frame.guide) && frame.guide > 25)
      guided = true;
    for (const key of held) if (!frame.keys.includes(key)) await page.keyboard.up(key);
    for (const key of frame.keys) if (!held.includes(key)) await page.keyboard.down(key);
    held = frame.keys;
    const elapsed = (Date.now() - started) / 1000;
    if (frame.state !== before || elapsed >= next) {
      console.log(
        Math.round(elapsed),
        frame.state,
        frame.clock,
        frame.pose.join(' '),
        index,
        held.join(''),
        frame.hp,
        frame.guide
      );
      if (!check)
        await page.screenshot({
          path:
            out +
            '/' +
            (review ? elapsed.toFixed(2) : Math.round(elapsed)) +
            '-' +
            frame.state.split('/')[0] +
            '.jpg',
          timeout: 60000,
        });
      seen.add(frame.state);
      next = elapsed + (frame.state.includes('playable') ? 4 : review ? 0.75 : 3);
      before = frame.state;
    }
    if (frame.complete) break;
    if (errors.length) throw Error(errors.join('\n'));
    await page.waitForTimeout(frame.state.includes('playable') ? 55 : 350);
  }
  if (check) {
    const data = await page.evaluate(() => window.storyFrames);
    writeFileSync(out + '/frames.json', JSON.stringify(data));
    if (check === 'timing') {
      const groups = Object.groupBy(data.frames, (f) => f[0]);
      console.table({
        total: stats(data.frames),
        ...Object.fromEntries(
          Object.entries(groups)
            .filter(([, rows]) => rows.length > 1)
            .map(([key, rows]) => [key, stats(rows)])
        ),
      });
    } else console.log('Flash candidates', data.flashes);
  }
  assert.deepEqual(sceneErrors, []);
  for (const id of [
    ...(night ? [] : ['convoy', 'twoWeeks', 'mandir', 'firstShift', 'eveningShift']),
    'lastOrder',
    'rideHome',
    'confrontation',
    'assault',
    'morningAfter',
    'thana',
  ])
    assert.ok(
      [...seen].some((state) => state.startsWith(id + '/')),
      'Missing scene ' + id
    );
  assert.equal(await page.evaluate(() => __game.career.state.act1Complete), true);
  if (!resume && !chai) {
    assert.ok(seen.has('walkToAuto/playable/foot'));
    const scenes = new Set([...seen].map((state) => state.split('/')[0]));
    for (const id of [
      'train',
      'notification',
      'smile',
      'flashback',
      'arrival',
      'walkToAuto',
      'autoRide',
      'mamaArrival',
      'bulletRide',
      'chaiEnding',
    ]) {
      assert.ok(scenes.has(id), 'Missing scene ' + id);
    }
  }
  if (!chai)
    for (const state of ['bulletRide/playable/car', 'bulletRide/playable/foot', 'chaiEnding/cutscene/foot'])
      assert.ok(seen.has(state), state);
  assert.deepEqual(
    await page.evaluate(() => [__game.story.active, __game.career.state.chapter, __game.career.state.run]),
    [false, 1, null]
  );
  if (!chai) assert.ok(guided, 'Map should guide the ride through Digha');
  assert.deepEqual(errors, []);
  console.log(resume ? 'PASS resumed ride' : 'PASS live story');
} finally {
  await browser.close();
}
