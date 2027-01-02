import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
import { seedCompletedIntro } from './completed-intro.mjs';

const { browser, context } = await launch({ width: 1024, height: 600 });
try {
  let pose;
  for (const choice of ['new', 'checkpoint', 'world', 'replay']) {
    if (choice === 'world') await seedCompletedIntro(context, pose, true);
    const { page, errors, net } = await openPage(context, '?storymode&debug&live=0&q=low&loc=marine-drive');
    page.on('pageerror', console.error);
    page.setDefaultTimeout(120000);
    const start = page.locator('#playStory');
    const resume = page.locator('#playCity');
    await start.waitFor();
    assert.equal(await resume.isVisible(), true);
    assert.equal(await start.locator('strong').textContent(), { new: 'Story Mode', checkpoint: 'Continue Story', world: 'Replay Story', replay: 'Replay Story' }[choice]);
    assert.equal(net.files.some(([f]) => f.endsWith('.mp4') && !f.includes('ui/loading/')), false);
    await page.screenshot({ path: '/tmp/patna-title-' + choice + '.jpg' });
    if (choice === 'new') {
      pose = await page.evaluate(() => {
        const { x, y, z, yaw } = __game.walker;
        return { x, y, z: z - 3, yaw };
      });
      await page.locator('#titleSettings').click();
      assert.equal(await page.locator('#pause h2').textContent(), 'Settings');
      assert.equal(await page.locator('[data-act="reset"]').isVisible(), false);
      await page.keyboard.press('Escape');
      await start.click();
    } else if (choice === 'world') {
      await resume.click();
    } else await start.click();
    await page.waitForFunction(() => window.__game && !document.getElementById('loading'));
    assert.equal(await page.locator('#storyBadge').count(), 0);
    if (choice === 'world') {
      assert.equal(await page.evaluate(() => !!__game.story?.active), false);
      assert.equal(await page.evaluate(() => __game.career.state.chapter), 1);
      assert.ok(await page.evaluate(p => Math.hypot(__game.walker.x-p.x, __game.walker.z-p.z) < .5, pose));
      await page.keyboard.press('j');
      assert.equal(await page.evaluate(() => __game.career.open), false);
      await page.keyboard.press('Escape');
      await page.locator('[data-act="progress"]').click();
      assert.equal(await page.evaluate(() => __game.career.open), true);
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => __game.career.open), false);
      await page.keyboard.down('s');
      await page.waitForFunction(p => Math.hypot(__game.walker.x-p.x, __game.walker.z-p.z) > 1, pose);
      await page.keyboard.up('s');
      await page.waitForFunction(() => __game.walker.speed < .1);
      const walked = await page.evaluate(() => ({ x: __game.walker.x, z: __game.walker.z }));
      await page.reload();
      await resume.click();
      await page.waitForFunction(() => window.__game && !document.getElementById('loading'));
      assert.ok(await page.evaluate(p => Math.hypot(__game.walker.x-p.x, __game.walker.z-p.z) < .5, walked));
    } else {
      await page.waitForFunction(() => __game.story?.current?.id === 'train' && __game.story.clock > .2);
      // a replay leaves the finished act finished
      assert.equal(await page.evaluate(() => __game.career.state.run?.id ?? null), choice === 'replay' ? null : 'arrival');
      assert.equal(await page.evaluate(() => __game.career.state.chapter), choice === 'replay' ? 1 : 0);
    }
    assert.equal(await page.evaluate(() => __game.mode), 'foot');
    assert.deepEqual(errors, []);
    console.log('PASS', choice);
    await page.close();
  }
} finally {
  await browser.close();
}
