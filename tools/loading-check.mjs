import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';
import fs from 'node:fs';
const out = process.argv[2];
if (out) fs.mkdirSync(out, { recursive: true });
for (const [width, height, mobile] of [
  [1280, 720, false],
  [800, 360, true],
  [390, 844, true],
  [1024, 768, false],
  [640, 320, true],
  [960, 540, false],
]) {
  const { browser, context } = await launch({ width, height, mobile });
  try {
    const calm = width === 1024;
    await context.addInitScript((w) => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: 8 });
      Object.defineProperty(navigator, 'deviceMemory', { value: w === 640 ? 2 : 8 });
      Object.defineProperty(navigator, 'connection', { value: { saveData: w === 960, effectiveType: '4g' } });
    }, width);
    const { page, errors, net } = await openPage(context, '?debug', { shellOnly: true });
    if (calm) {
      // the film stops when the wish for less motion comes, and does not start when it was there before
      if (await page.evaluate(() => document.querySelector('video').canPlayType('video/mp4'))) {
        await page.evaluate(async () => (await import('./src/ui/loading.js')).createLoadingBar());
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.waitForFunction(() => !document.querySelector('#loadFilm'), null, { timeout: 3000 });
      }
      await page.emulateMedia({ reducedMotion: 'reduce' });
      net.files.length = 0;
      await page.reload();
    }
    await page.evaluate(async () => {
      const { createLoadingBar } = await import('./src/ui/loading.js');
      const progress = (window.testProgress = createLoadingBar());
      progress(0.47, 'Building the road');
      progress(0.1, 'Old phase');
    });
    const shot = async (name) => {
      if (out) await page.screenshot({ path: out + '/' + width + '-' + name + '.png' });
    };
    await page.waitForTimeout(1100);
    if (width === 1280) {
      await page.evaluate(() => {
        const now = performance.now.bind(performance);
        performance.now = () => now() + 50000;
      });
      await page.locator('.slow button').waitFor({ timeout: 4000 });
      await page.locator('.slow button').click({ trial: true });
      await page.evaluate(() => {
        delete performance.now;
        window.testProgress(0.471, 'Building the road');
      });
      await page.locator('.slow').waitFor({ state: 'detached', timeout: 3000 });
    }
    await shot('load');
    assert(await page.locator('#playCity').isVisible(), 'Play is there before the game');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'playCity');
    assert.equal(await page.locator('#loadPercent').innerText(), '47%');
    assert.equal(await page.locator('.bar').getAttribute('aria-valuenow'), '47');
    // the stage is read out, not shown; word about the connection does stand there
    const stage = () => page.locator('#loadStage').evaluate((span) => [span.textContent, span.getBoundingClientRect().width > 1]);
    assert.deepEqual(await stage(), ['Building the road', false]);
    await page.evaluate(() => window.testProgress.note('Connection trouble. Trying again'));
    if (!mobile && width > 1000) assert.deepEqual(await stage(), ['Connection trouble. Trying again', true]);
    await page.evaluate(() => window.testProgress.note(null));
    assert.deepEqual(await stage(), ['Building the road', false]);
    const status = await page.evaluate(() => {
      const film = document.querySelector('video');
      const bounds = (sel) => document.querySelector(sel).getBoundingClientRect();
      const clip = ['.loadBrand', '#loadTip', '#loadPercent'].filter((sel) => {
        const r = bounds(sel);
        return r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1;
      });
      return {
        clip,
        playing: film?.currentTime > 0,
        codec: document.createElement('video').canPlayType('video/mp4'),
      };
    });
    console.log(width, status);
    assert.deepEqual(status.clip, []);
    if (calm || width === 640 || width === 960) assert(!net.files.some(([f]) => f.endsWith('.mp4')));
    else if (status.codec) {
      assert(status.playing);
      assert(net.files.some(([f]) => (mobile ? /title-mobile\.mp4$/ : /title(-hevc)?\.mp4$/).test(f)));
    }

    // Play before the game is ready: the slides, a tip, and no more film
    if (mobile) await page.locator('#playCity').tap(); else await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('#loadFilm') || !document.querySelector('#loadFilm').hasAttribute('src'), null, { timeout: 3000 });
    await page.waitForFunction(() => +getComputedStyle(document.querySelector('.slides div')).opacity > .9, null, { timeout: 3000 });
    const slides = await page.evaluate(async () => {
      const pictures = [...document.querySelectorAll('.slides img')];
      for (const img of pictures) if (!img.hasAttribute('src')) img.src = img.dataset.src;   // the later ones come a slide ahead
      await Promise.all(pictures.map((img) => img.decode()));
      const tip = document.querySelector('#loadTip').getBoundingClientRect(), now = document.querySelector('.loadNow').getBoundingClientRect();
      return { asked: window.__playAsked, start: document.querySelector('#start').checkVisibility(), pictures: pictures.length, small: pictures.every((img) => img.naturalWidth === 1280),
        seen: [...document.querySelectorAll('.slides div')].filter((div) => +getComputedStyle(div).opacity > .5).length, tip: tip.width > 0 && tip.bottom <= innerHeight && (innerHeight > innerWidth || tip.right <= now.left) };
    });
    assert.deepEqual(slides, { asked: true, start: false, pictures: 6, small: mobile, seen: 1, tip: true });
    await shot('slides');
    // the opening cinematic's gate (?intro=1) stands over the still
    await page.evaluate(() => {
      const loading = document.querySelector('#loading');
      delete loading.dataset.entering;
      loading.dataset.choosing = 'true';
      document.querySelector('#cinematic').hidden = false;
    });
    await page.waitForTimeout(450);
    await shot('gate');
    await page.locator('#gateSkip').click({ trial: true, timeout: 2500 });
    assert(await page.locator('#cineBegin').isVisible());
    assert(!(await page.locator('#loadStage').isVisible()));
    // the one retry by itself is behind us (crash-screen-check covers it): the message comes now
    await page.evaluate(() => { sessionStorage.setItem('patna.retry', Date.now() + ' 4'); window.__gpFatal(null, 'load'); });
    await shot('error');
    await page.locator('#loading button').click({ trial: true, timeout: 2000 });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
