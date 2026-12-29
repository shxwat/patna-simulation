// Fullscreen (src/ui/fullscreen.js) in the real game: Play fills the screen, Alt + Enter and the setting change it.
//   node tools/fullscreen-check.mjs     SHOTS=<folder> keeps a picture of the setting
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser, context } = await launch({ width: 1280, height: 720 });
try {
  const { page, errors } = await openPage(context, '?debug&fullscreen&live=0&q=low&loc=marine-drive', { secure: true });
  page.setDefaultTimeout(120000);
  const full = (value) => page.waitForFunction((value) => !!document.fullscreenElement === value, value, { timeout: 5000 });
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('gangapath.settings.v1') ?? '{}').fullscreen);
  const paused = (value) => page.waitForFunction((value) => document.getElementById('pause')?.classList.contains('hidden') === !value, value, { timeout: 5000 });
  await page.waitForFunction(() => document.getElementById('loading')?.dataset.choosing);
  await full(false); await page.locator('#playCity').click(); await full(true);
  await page.waitForFunction(() => window.__game && !document.getElementById('loading')); await full(true);
  // Esc is the game's own while the browser leaves it to the game
  await page.keyboard.press('Escape'); await paused(true); await full(true);
  await page.locator('#pause nav [data-act="settings"]').click();
  const box = page.locator('#pause input[data-key="fullscreen"]'); assert.equal(await box.isChecked(), true);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/fullscreen-setting.png' });
  await box.locator('xpath=ancestor::label').click(); await full(false); assert.equal(await kept(), false);
  // the window stays a window
  for (let i = 0; i < 3; i++) await page.keyboard.press('Escape');   // the row, the list, the menu
  await paused(false); await page.waitForTimeout(300); await full(false);
  await page.keyboard.press('Alt+Enter'); await full(true); assert.equal(await kept(), true); await paused(false);
  await page.keyboard.press('Alt+Enter'); await full(false); assert.equal(await kept(), false);
  await page.keyboard.press('Alt+Enter'); await full(true);
  // the browser takes it away (Esc held down): that is remembered as well
  await page.evaluate(() => document.exitFullscreen()); await full(false); await page.waitForTimeout(200); assert.equal(await kept(), false);
  assert.deepEqual(errors, []);
  console.log('PASS fullscreen');
} finally { await browser.close(); }
