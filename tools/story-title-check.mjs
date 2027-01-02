// Story mode stands beside Play: every kind of save still opens in free roam with one press, and no story save is lost.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
import { fresh, saveKey } from '../src/gameplay/career-save.js';

const run = { id: 'arrival', i: 0, left: 0, elapsed: 0, hits: 0, alerted: false, scene: 'mandir' };
const saves = {
  first: null,
  midway: { ...fresh(), cash: 4321, run },
  finished: { ...fresh(), chapter: 1, act1Complete: true, records: { arrival: { wins: 1, time: 300, grade: 'S' } } },
};
const words = { first: /Story Mode\s*Act 1 · Naya Shehar/i, midway: /Continue Story\s*Apni Kamai · Mahavir Mandir/i, finished: /Replay Story\s*Act 1/i };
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
      assert.equal(await play.locator('strong').textContent(), label);
      assert.equal(await page.evaluate(() => document.activeElement.id), 'playCity');
      await page.waitForFunction(() => window.__game && document.getElementById('loading')?.dataset.choosing);
      assert.match(await page.locator('#playStory').innerText(), words[name]);
    };
    await shows('Play');
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-title.png' });
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__game && !document.getElementById('loading'));
    assert.equal(await page.evaluate(() => __game.mode + ' ' + !!__game.story), 'foot false');
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-play.png' });

    await page.keyboard.press('Escape');
    await page.locator('[data-act="resume"]').waitFor();
    assert.equal(await page.locator('[data-act="progress"]').innerText(), 'Story');
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-pause.png' });
    await page.locator('[data-act="resume"]').click();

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

    // Services cost nothing, and the book offers the story alone.
    await page.keyboard.press('Escape');
    await page.locator('[data-act="progress"]').click();
    assert.match(await page.locator('#career').innerText(), /story/i);
    assert.doesNotMatch(await page.locator('#career').innerText(), /₹|garage|property|rep\b/i);
    if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/' + name + '-book.png' });

    // The story goes on where it was left, and free roam keeps its place meanwhile.
    if (name === 'midway') {
      await page.reload();
      // The loading screen goes only once the scene stands: no glimpse of free roam, and the station is already built.
      const first = page.evaluate(() => new Promise((resolve) => {
        const look = () => {
          const loading = document.getElementById('loading');
          if (loading && !loading.dataset.leaving) return setTimeout(look, 10);
          resolve([__game.story?.current?.id, __game.story?.begun, !!__game.scene.getObjectByName('patna-junction landmarks')]);
        };
        look();
      }));
      await page.locator('#playStory').click();
      assert.deepEqual(await first, ['mandir', true, true]);
      await page.waitForFunction(() => window.__game?.story?.current?.id === 'mandir' && !document.getElementById('loading'));
      const during = JSON.parse(await page.evaluate((key) => localStorage.getItem(key), saveKey));
      assert.ok(Math.hypot(during.freePose.x - walked[0], during.freePose.z - walked[1]) < 1);
    }
    console.log('PASS', name);
  } finally {
    await browser.close();
  }
}
