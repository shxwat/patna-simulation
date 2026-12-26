// The opening: the name alone, a key, the menu with its music, the slides, and the way down from the sky.
//   node tools/opening-check.mjs [title silent dive skip]      (default: all at once; dive and skip start the real game, ~60 s)
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const SHELL = "import { createLoadingBar } from './ui/loading.js'; import { theme } from './ui/opening.js'; import { settings } from './core/settings.js'; window.__settings = settings; createLoadingBar()(.3, 'Building the road');";
async function visit(query = '', { game = false, saved } = {}) {
  const { browser, context } = await launch({ width: 1000, height: 562 });
  if (saved) await context.addInitScript((s) => { localStorage['gangapath.settings.v1'] = s; }, JSON.stringify(saved));
  await context.addInitScript(() => {   // what the loudspeakers would get
    const Real = window.AudioContext; window.__ctx = [];
    window.AudioContext = class extends Real { constructor(o) { super(o); window.__ctx.push(this); } };
    const start = AudioBufferSourceNode.prototype.start; window.__sources = [];
    AudioBufferSourceNode.prototype.start = function (...a) { window.__sources.push([this.buffer?.duration.toFixed(1), this.loop, this.loopStart, this.loopEnd]); return start.apply(this, a); };
  });
  const { page, errors } = await openPage(context, 'legal.html');
  if (!game) await page.route(/\/src\/main\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: SHELL }));
  await page.goto('http://game.local/' + query, { waitUntil: 'commit' });
  await page.locator('#press').waitFor({ timeout: 10000 });
  return { page, errors, browser, wait: (f, t = 6000) => page.mainFrame().waitForFunction(f, null, { timeout: t }) };
}
const checks = {
  async title() {
    const { page, errors, browser, wait } = await visit();
    assert.equal(await page.isVisible('#playCity'), false, 'no menu before the first key');
    await page.keyboard.press('Shift'); assert.equal(await page.evaluate(() => !!window.__titleOpened), false, 'Shift is not a key to begin with');
    assert.equal(await page.evaluate(() => window.__ctx.length), 0, 'no sound is tried before a key');
    await page.keyboard.press('Enter');
    await wait(() => document.activeElement.id === 'playCity');
    assert.equal(await page.evaluate(() => !!window.__playAsked), false, 'the same key must not press Play');
    await wait(() => window.__theme.playing && window.__ctx[0].state === 'running');
    const sources = await page.evaluate(() => window.__sources);
    assert.deepEqual(sources.map((s) => s[1]).sort(), [false, true], 'the blow once, the theme round and round'); assert.deepEqual(sources.find((s) => s[1]).slice(2), [.5, 46.214286]);
    await page.waitForTimeout(1000); assert.equal(await page.locator('#press').count(), 0);
    await page.keyboard.press('Enter');
    await wait(() => window.__playAsked && document.getElementById('loading').dataset.entering && window.__theme.playing);
    await page.evaluate(() => window.__theme.end(.2)); await wait(() => window.__ctx[0].state === 'closed');
    assert.deepEqual(errors, []); await browser.close();
  },
  async silent() {
    const { page, errors, browser, wait } = await visit('', { saved: { sound: false } });
    await page.mouse.click(500, 300); await wait(() => document.activeElement.id === 'playCity');
    await page.waitForTimeout(800);
    assert.notEqual(await page.evaluate(() => window.__ctx[0]?.state), 'running', 'sound is off in the settings');
    await page.evaluate(() => { window.__settings.sound = true; window.__theme.level(); });
    await wait(() => window.__ctx[0].state === 'running');
    assert.deepEqual(errors, []); await browser.close();
  },
  async dive(skip = false) {
    const { page, errors, browser, wait } = await visit('?debug&press&arrive&live=0&q=balanced' + (skip ? '&mobile=1' : ''), { game: true });
    await page.keyboard.press('Enter'); await page.waitForTimeout(600); await page.keyboard.press('Enter');
    await wait(() => window.__boot?.ready || document.querySelector('.fail'), 120000);
    const path = await page.evaluate(async (skip) => {
      const { camera, car, walker } = window.__game, me = () => (window.__game.mode === 'foot' ? walker : car), hud = document.getElementById('hud'), rows = [], from = performance.now(), pad = document.getElementById('touch'); let shown = 0, was = null, early = false;
      while (performance.now() - from < 14000 && !(shown && performance.now() - shown > 1200)) {
        await new Promise(requestAnimationFrame);
        const s = me(), p = camera.position, now = performance.now();
        if (!shown && !hud.classList.contains('hidden')) shown = now;
        if (!shown && pad?.checkVisibility()) early = true;
        rows.push([(now - from) / 1000, p.y - s.y, Math.hypot(p.x - s.x, p.z - s.z), was ? p.distanceTo(was) : 0, !shown]); was = p.clone();
        if (skip && now - from > 1500) { skip = false; dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true })); }
      }
      return { rows, early, buttons: !!pad?.checkVisibility(), shown: (shown - from) / 1000 };
    }, skip);
    const top = Math.max(...path.rows.map((r) => r[1])), low = Math.min(...path.rows.map((r) => r[1])), end = path.rows.at(-1), near = Math.min(...path.rows.map((r) => Math.hypot(r[1], r[2])));
    console.log(skip ? 'skip' : 'dive', 'height', top.toFixed(0), 'lowest', low.toFixed(1), 'nearest', near.toFixed(1), 'drive after', path.shown.toFixed(1), 's, view', end[2].toFixed(1), 'm');
    assert.ok(top > 150, 'it begins over the city'); assert.ok(low > .3, 'never under the road'); assert.ok(near > 1.5, 'never through the player');
    assert.ok(end[2] < 14 && end[1] < 6, 'it ends behind the player'); assert.ok(path.shown > 0 && path.shown < (skip ? 4 : 13), 'the drive begins');
    assert.equal(path.early, false, 'no touch buttons on the way down'); assert.equal(path.buttons, skip, 'a phone gets its buttons with the drive');
    // the last step of the fall and the first of the drive: no jump
    const cut = path.rows.findIndex((r) => !r[4]); assert.ok(path.rows.slice(cut - 2, cut + 3).every((r) => r[3] < .8), 'no jump into the ordinary view');
    assert.equal(await page.evaluate(() => window.__theme.playing), false);
    assert.deepEqual(errors, []); await browser.close();
  },
  skip: () => checks.dive(true),
};
let failed = 0;
await Promise.all((process.argv.length > 2 ? process.argv.slice(2) : Object.keys(checks)).map(async (name) => {
  try { await checks[name](); console.log('PASS', name); } catch (error) { failed++; console.log('FAIL', name, error.message); }
}));
process.exit(failed ? 1 : 0);
