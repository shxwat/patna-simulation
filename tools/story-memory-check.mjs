// Exercise both transitions through normal Story Mode, including the WebGL capture.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { fresh, saveKey } from '../src/gameplay/career-save.js';
import { launch, openPage } from './headless.mjs';

const output = process.argv[2] || '/tmp/story-memory';
mkdirSync(output, { recursive: true });
const { browser, context } = await launch({ width: 1100, height: 640 });
try {
  const resume = process.argv.includes('--resume-smile');
  if (resume) {
    const run = { id: 'arrival', scene: 'smile', i: 0, left: 0 };
    await context.addInitScript(([key, save]) => localStorage.setItem(key, save), [
      saveKey, JSON.stringify({ ...fresh(), run }),
    ]);
  }
  const { page, errors } = await openPage(context, (process.argv.includes('--short') ? '?scale=short&' : '?') + 'storymode&debug&live=0&q=balanced&loc=marine-drive&mode=custom&hour=14');
  page.setDefaultTimeout(120000);
  await page.click(resume ? '#playCity' : '#playStory');
  if (process.argv.includes('--short')) {
    await page.waitForURL(url => !url.searchParams.has('scale'));
    await page.waitForFunction(() => window.__game?.story?.active);
    assert.ok(await page.evaluate(() => __game.world.cws[0].len > 20000));
  }
  // Inspect the real handover from the notification to the conversation.
  const phone = page.locator('.st-phone');
  if (!resume) {
    await page.waitForFunction(() => {
      const note = document.querySelector('.st-phone[data-note] .note');
      return note && Number(getComputedStyle(note).opacity) > .95;
    });
    const date = await phone.locator('.date').boundingBox();
    const banner = await phone.locator('.note').boundingBox();
    assert.ok(banner.y > date.y + date.height, 'Notification obscures the lock screen');
    assert.equal(await page.locator('.st-skip kbd').innerText(), 'ESC');
    await page.screenshot({ path: output + '/notification.jpg' });
  } else {
    await page.waitForFunction(() => window.__game?.story?.current?.id === 'smile');
  }
  await page.waitForFunction(() => {
    const bubbles = document.querySelectorAll('.st-phone[data-screen="chat"][data-show] .bubble:not(.typing)');
    return bubbles.length === 2 && Number(getComputedStyle(bubbles[1]).opacity) > .95;
  }, null, { timeout: 12000 });
  assert.match(await phone.innerText(), /Patna pahunch gaye/);
  await page.screenshot({ path: output + '/chat.jpg' });
  const distance = await page.evaluate(() => {
    const { story, camera } = __game;
    const raghu = story.actors.get('raghu').group;
    return camera.position.distanceTo(raghu.getWorldPosition(camera.position.clone()));
  });
  assert.ok(distance < 4, 'Phone chat lost the train camera, distance ' + distance);
  if (resume) {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => __game.story.current?.id === 'flashback');
  }
  await phone.waitFor({ state: 'detached', timeout: 10000 });
  if (resume) console.log('PASS smile checkpoint camera and Escape cleanup');
  for (const scene of resume ? [] : ['flashback', 'arrival']) {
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
