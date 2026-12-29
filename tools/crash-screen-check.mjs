// When the "Something went wrong" screen may appear while the game loads, and what happens before it does.
//   node tools/crash-screen-check.mjs          (~20 s, page only: src/main.js is replaced by a few lines)
// stray    errors the game never notices (browser, extensions, resize observers) leave the title and the slides alone
// crash    a start that crashes reloads once by itself, goes on from Play, and only then shows the screen, with the reason
// missing  a game module that does not download is tried three times more, each after a longer wait, and is then a download problem
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const { browser } = await launch({ width: 640, height: 335, scale: 2 });
const card = () => document.querySelector('.fail, #gpMsg')?.innerText.replace(/\s+/g, ' ') ?? '';

async function visit(main) {
  const context = await browser.newContext({ viewport: { width: 640, height: 335 } });
  const { page } = await openPage(context, 'legal.html');
  let opened = 0;
  page.on('domcontentloaded', () => opened++);
  await page.route(/\/src\/main\.js/, (route) => main === null ? route.fulfill({ status: 404, body: '' }) : route.fulfill({ contentType: 'text/javascript', body: main }));
  await page.goto('http://game.local/', { waitUntil: 'commit' });
  await page.waitForSelector('#press, .fail', { state: 'visible', timeout: 10000 });
  if (main !== null) await page.keyboard.press('Enter');
  return { page, opened: () => opened };
}

const stray = {
  'resize observer loop': () => {
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;width:10px;height:10px'; document.body.append(box);
    let n = 0; new ResizeObserver(() => { if (n++ < 3) box.style.width = 10 + n * 5 + 'px'; }).observe(box);
  },
  'rejection of an extension': () => { Promise.reject(new Error('Extension context invalidated.')); },
  'error of another site': () => { dispatchEvent(new ErrorEvent('error', { message: 'Script error.' })); },
  'script an extension could not load': () => { const s = document.createElement('script'); s.src = './nothing-here.js'; document.head.append(s); },
};
const later = (ms, then) => `await new Promise((go) => setTimeout(go, ${ms})); ${then}`;
const checks = Object.entries(stray).map(([name, run]) => [name, async () => {
  const { page, opened } = await visit('');
  for (const at of ['title', 'slides']) {
    if (at === 'slides') await page.click('#playCity');
    await page.evaluate(run); await page.waitForTimeout(6500);
    assert.equal(await page.evaluate(card), '', at);
  }
  assert.equal(opened(), 1);
}]);
checks.push(['a crash after Play: one more try, then the reason', async () => {
  const { page, opened } = await visit(later(2500, 'null.trim();'));
  await page.click('#playCity');
  await page.mainFrame().waitForFunction(() => performance.now() < 2000 && document.getElementById('loading')?.dataset.entering, null, { timeout: 8000 });
  assert.equal(await page.evaluate(card), '', 'the second try goes on with the slides');
  await page.waitForSelector('.fail', { timeout: 8000 });
  assert.match(await page.evaluate(card), /Something went wrong.*reading 'trim'.*main\.js:1.*Reload/);
  await page.waitForTimeout(1000);
  assert.equal(opened(), 2, 'it must not reload for ever');
}], ['a crash on the title: one more try, on the title', async () => {
  const { page, opened } = await visit(later(1500, "if (!sessionStorage.getItem('was')) { sessionStorage.setItem('was', 1); throw new Error('once'); }"));
  await page.waitForTimeout(5000);
  assert.equal(opened(), 2); assert.equal(await page.evaluate(card), '');
  assert.equal(await page.locator('#press:visible, #playCity:visible').count(), 1);
}], ['a module that is not there', async () => {
  const { page, opened } = await visit(null);
  await page.waitForSelector('.fail', { timeout: 45000 });
  assert.match(await page.evaluate(card), /Couldn’t load.*Retry/); assert.equal(opened(), 4);
  assert.notEqual(await page.evaluate(() => window.__theme?.playing), true, 'no music behind the message');
}], ['a module that arrives a moment later', async () => {
  const { page, opened } = await visit('');
  let asked = 0;
  await page.route(/\/src\/main\.js/, (route) => asked++ ? route.fulfill({ contentType: 'text/javascript', body: '' }) : route.fulfill({ status: 404, body: '' }));
  await page.reload({ waitUntil: 'commit' });
  // A rolling release can return 404 before the player reaches Play.
  await page.waitForFunction(() => sessionStorage.getItem('patna.retry'), null, { timeout: 2500 });
  await page.keyboard.press('Enter');
  await page.click('#playCity', { timeout: 2000 });
  await page.waitForTimeout(5000);
  assert.equal(opened(), 3); assert.equal(await page.evaluate(card), '');
  assert.equal(await page.evaluate(() => window.__playAsked), true, 'lost Play during the retry delay');
}]);
let failed = 0;
await Promise.all(checks.map(async ([name, run]) => {
  try { await run(); console.log('PASS', name); } catch (error) { failed++; console.log('FAIL', name, error.message); }
}));
await browser.close();
if (failed) process.exitCode = 1;
