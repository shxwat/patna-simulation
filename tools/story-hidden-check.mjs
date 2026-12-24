// Story mode is off the menu (src/story/enabled.js): every kind of save opens in free roam and no story save is lost.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
import { fresh, saveKey } from '../src/gameplay/career-save.js';

const run = { id: 'arrival', i: 0, left: 0, elapsed: 0, hits: 0, alerted: false, scene: 'mandir' };
const saves = {
  first: null,
  midway: { ...fresh(), cash: 4321, run },
  finished: { ...fresh(), chapter: 1, act1Complete: true, records: { arrival: { wins: 1, time: 300, grade: 'S' } } },
};
const names = process.argv[2] ? [process.argv[2]] : Object.keys(saves);
for (const name of names) {
  const { browser, context } = await launch({ width: 1024, height: 600 });
  try {
    await context.addInitScript(([key, save]) => {
      if (save && !localStorage.getItem(key)) localStorage.setItem(key, save);
    }, [saveKey, saves[name] && JSON.stringify(saves[name])]);
    const { page, errors, net } = await openPage(context, '?debug&live=0&q=low&loc=marine-drive');
    page.setDefaultTimeout(120000);
    const play = page.locator('#playCity');
    const shows = async (label) => {
      await play.waitFor();
      assert.equal(await page.locator('#playStory').isVisible(), false);
      assert.equal(await play.locator('strong').textContent(), label);
      assert.doesNotMatch(await page.locator('#start').innerText(), /act 1|naya shehar|new game|chapter/i);
    };
    await shows('Play');
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-title.png' });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__game && !document.getElementById('loading'));
    assert.equal(await page.evaluate(() => __game.mode + ' ' + !!__game.story), 'foot false');
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-play.png' });

    await page.keyboard.press('Escape');
    assert.equal(await page.locator('[data-act="progress"]').textContent(), 'Garage');
    await page.locator('[data-act="progress"]').click();
    const garage = await page.locator('#career').innerText();
    assert.match(garage, /Roadside service/);
    assert.doesNotMatch(garage, /act|story|chapter|rental/i);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-garage.png' });
    await page.locator('#career [data-do="close"]').click();

    const from = await page.evaluate(() => [__game.walker.x, __game.walker.z]);
    await page.keyboard.down('s');
    await page.waitForFunction(([x, z]) => Math.hypot(__game.walker.x - x, __game.walker.z - z) > 1, from);
    await page.keyboard.up('s');
    await page.waitForFunction(() => __game.walker.speed < 0.1);
    const walked = await page.evaluate(() => [__game.walker.x, __game.walker.z]);
    await page.reload();
    await shows('Continue');
    await play.click();
    await page.waitForFunction(() => window.__game && !document.getElementById('loading'));
    assert.ok(await page.evaluate(([x, z]) => Math.hypot(__game.walker.x - x, __game.walker.z - z) < 0.5, walked));

    const saved = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), saveKey));
    assert.equal(saved.run?.scene ?? null, name === 'midway' ? 'mandir' : null);
    assert.equal(saved.act1Complete === true, name === 'finished');
    if (name === 'midway') assert.equal(saved.cash, 4321);
    assert.equal(net.files.some(([f]) => /src\/story\/(index|chapter1)\.js$/.test(f)), false, 'story downloaded');
    assert.deepEqual(errors, []);

    // Switched back on, the unfinished act is where it was left.
    if (name === 'midway') {
      await page.close();
      const back = await openPage(context, '?storymode&debug&live=0&q=low&loc=marine-drive');
      await back.page.locator('#playCity').waitFor({ timeout: 120000 });
      assert.match(await back.page.locator('#playCity').innerText(), /Continue\s+Apni Kamai · Mahavir Mandir/);
      assert.equal(await back.page.locator('#playStory').isVisible(), true);
    }
    console.log('PASS', name);
  } finally {
    await browser.close();
  }
}
