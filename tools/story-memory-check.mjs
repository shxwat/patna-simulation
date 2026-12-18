// Exercise both transitions through normal Story Mode, including the WebGL capture.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { launch, openPage } from './headless.mjs';

const output = process.argv[2] || '/tmp/story-memory';
mkdirSync(output, { recursive: true });
const { browser, context } = await launch({ width: 1100, height: 640 });
try {
  const { page, errors } = await openPage(context, (process.argv.includes('--short') ? '?scale=short&' : '?') + 'debug&live=0&q=balanced&loc=marine-drive&mode=custom&hour=14');
  page.setDefaultTimeout(120000);
  await page.click('#playStory');
  if (process.argv.includes('--short')) {
    await page.waitForURL(url => !url.searchParams.has('scale'));
    await page.waitForFunction(() => window.__game?.story?.active);
    assert.ok(await page.evaluate(() => __game.world.cws[0].len > 20000));
  }
  for (const scene of ['flashback', 'arrival']) {
    await page.waitForFunction(() => {
      const fade = document.querySelector('.st-fade[data-color="memory"]');
      return fade?.firstChild && Number(getComputedStyle(fade).opacity) > .65;
    });
    const range = await page.evaluate(() => {
      const canvas = document.querySelector('.st-fade canvas');
      const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let min = 255, max = 0;
      for (let i = 0; i < pixels.length; i += 128) {
        min = Math.min(min, pixels[i]);
        max = Math.max(max, pixels[i]);
      }
      return max - min;
    });
    assert.ok(range > 30, 'Outgoing shot must contain a rendered frame');
    await page.screenshot({ path: output + '/' + scene + '-memory.jpg' });
    await page.waitForFunction(id => window.__game.story.current?.id === id &&
      !document.querySelector('.st-fade canvas'), scene);
    await page.screenshot({ path: output + '/' + scene + '-clear.jpg' });
    console.log('PASS', scene, range);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
