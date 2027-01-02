// Release-candidate regressions in menus, focus, input, settings storage and audio pausing.
//   node tools/rc-ui-check.mjs [title|play|warmup|settings|touch ...]   (default: all, one after another)
//   RC_SOURCE=<dir> runs another copy of src/ (to confirm a check fails without its fix)
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const VISIT = 'debug&q=low&traffic=8&mode=custom&weather=clear&hour=13';
const options = process.env.RC_SOURCE ? { sourceRoot: process.env.RC_SOURCE } : {};
const failures = [];
let area = '';
const check = async (name, run) => {
  try { await run(); console.log('ok  ', area, name); }
  catch (error) { failures.push(`${area} ${name}`); console.log('FAIL', area, name, '-', error.message.split('\n').slice(0, 6).join(' ')); }
};
const until = (page, fn, arg, timeout = 15000) => page.waitForFunction(fn, arg, { timeout });
const visit = async (context, query) => {
  const opened = await openPage(context, '?' + query + '&' + VISIT, options);
  await until(opened.page, () => document.querySelector('.fail') || (window.__boot?.ready && !document.getElementById('loading')), null, 180000);
  return opened;
};
const paused = page => page.evaluate(() => !document.getElementById('pause').classList.contains('hidden'));
const tabStops = async (page, root, count) => {
  const seen = [];
  for (let i = 0; i < count; i++) {
    await page.keyboard.press('Tab');
    seen.push(await page.evaluate(root => document.activeElement.closest(root) ? 'inside' : document.activeElement.id || document.activeElement.tagName, root));
  }
  return seen.filter(stop => stop !== 'inside');
};
const context = (page, action) => page.evaluate(action => {
  window.lossExt ??= window.__game.renderer.getContext().getExtension('WEBGL_lose_context');
  window.lossExt[action]();
}, action);

const areas = {
  async title() {
    const { browser, context: ctx } = await launch({ width: 1000, height: 600 });
    try {
      const { page, errors } = await openPage(ctx, '?' + VISIT, options);
      await until(page, () => document.getElementById('loading')?.dataset.choosing, null, 180000);
      await check('a lost graphics context clears from the title once restored', async () => {
        await context(page, 'loseContext');
        await until(page, () => /Graphics paused/.test(document.body.innerText));
        await context(page, 'restoreContext');
        await until(page, () => !document.getElementById('gpMsg'));
        assert.equal(await page.evaluate(() => {
          const { left, top, width, height } = document.getElementById('playCity').getBoundingClientRect();
          return !!document.elementFromPoint(left + width / 2, top + height / 2)?.closest('#playCity');
        }), true, 'Play is covered');
      });
      await page.click('#titleSettings', { timeout: 5000 });
      await check('Tab stays inside the title settings', async () => assert.deepEqual(await tabStops(page, '#pause', 24), []));
      await page.locator('#pause nav [data-tab="sound"]').click();
      await page.locator('[data-key="sound"]').uncheck();
      await page.keyboard.press('Escape');
      await page.click('#playCity');
      await until(page, () => window.__game && !document.getElementById('loading'), null, 90000);
      await check('sound turned off on the title stays off in the game', async () =>
        assert.equal(await page.evaluate(() => window.__game.sound.on), false));
      await check('no errors', () => assert.deepEqual(errors, []));
    } finally { await browser.close(); }
  },

  async play() {
    const { browser, context: ctx } = await launch({ width: 1000, height: 600 });
    try {
      await ctx.addInitScript(() => {
        window.pads = [null, null];
        Navigator.prototype.getGamepads = () => window.pads;
      });
      const { page, errors } = await visit(ctx, 'autostart&start=drive');
      await page.keyboard.press('h');
      await until(page, () => window.__game.sound.ctx?.state === 'running');
      await check('W released under Cmd does not keep driving', async () => {
        // the events macOS delivers for Cmd down, W, both up: there is no keyup for W
        await page.evaluate(() => {
          const send = (type, init) => dispatchEvent(new KeyboardEvent(type, { bubbles: true, ...init }));
          send('keydown', { code: 'KeyW', key: 'w' });
          send('keydown', { code: 'MetaLeft', key: 'Meta', metaKey: true });
          send('keydown', { code: 'KeyD', key: 'd', metaKey: true });
          send('keyup', { code: 'MetaLeft', key: 'Meta' });
        });
        await page.waitForTimeout(1500);
        const now = await page.evaluate(() => [window.__game.car.pedal, window.__game.car.speed]);
        assert.ok(now[0] < .02 && now[1] < 3, `pedal ${now[0]}, speed ${now[1]}`);
        await page.evaluate(() => dispatchEvent(new Event('blur')));
      });
      await check('keys held at blur are released', async () => {
        await page.keyboard.down('w'); await page.waitForTimeout(300);
        await page.evaluate(() => dispatchEvent(new Event('blur')));
        await until(page, () => window.__game.car.pedal < .02);
        await page.keyboard.up('w');
      });
      await check('a gamepad in the second slot drives', async () => {
        await page.evaluate(() => {
          window.pads[1] = { index: 1, connected: true, mapping: 'standard', axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 7, value: +(i === 7) })) };
        });
        await until(page, () => window.__game.car.pedal > .8, null, 5000);
      });
      await check('unplugging it releases the throttle', async () => {
        await page.evaluate(() => { window.pads[1] = null; });
        await until(page, () => window.__game.car.pedal < .02, null, 5000);
      });
      await check('Esc closes the environment panel, then pauses', async () => {
        await page.keyboard.press('g');
        await until(page, () => window.__env.panel.open);
        await page.keyboard.press('Escape');
        assert.equal(await page.evaluate(() => window.__env.panel.open), false);
        assert.equal(await paused(page), false);
        await page.keyboard.press('Escape');
        assert.equal(await paused(page), true);
      });
      await page.evaluate(() => window.__env.panel.toggle(false));
      if (!await paused(page)) await page.keyboard.press('Escape');
      await check('Tab stays inside the pause menu', async () => assert.deepEqual(await tabStops(page, '#pause', 24), []));
      await check('the arrow keys and Enter work every page of the pause menu', async () => {
        const menu = () => page.evaluate(() => [document.getElementById('pause').dataset.page, document.activeElement.textContent || document.activeElement.dataset.key].join(' '));
        const type = async (...codes) => { for (const code of codes) await page.keyboard.press(code); };
        await type('Escape', 'Escape');
        assert.equal(await menu(), 'home Resume');
        assert.equal(await page.locator('#pause [data-act="progress"]').isVisible(), false);   // free roam has no garage
        await type('ArrowDown', 'ArrowDown', 'Enter');
        assert.equal(await menu(), 'settings Graphics');
        const before = await page.evaluate(() => JSON.parse(localStorage.getItem('gangapath.settings.v1') || '{}').shake ?? 1);
        await type('ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowLeft');
        assert.equal(await menu(), 'settings shake');
        assert.ok(Math.abs(await page.evaluate(() => JSON.parse(localStorage.getItem('gangapath.settings.v1')).shake) - before + .05) < 1e-6);
        await type('ArrowRight', 'Escape');
        assert.equal(await menu(), 'settings Camera');
        await type('Escape', 'ArrowDown', 'Enter');
        assert.equal(await menu(), 'controls Driving');
        await type('Escape', ...Array(5).fill('ArrowUp'), 'Enter');
        assert.equal(await menu(), 'leave Stay in the city');
        await type('Enter');
        assert.equal(await menu(), 'home Main menu');
        // Exit, and the way back is one key (resume-check.mjs looks at what it saves)
        await page.evaluate(() => { window.close = () => {}; });
        await type('ArrowDown', 'Enter');
        assert.equal(await menu(), 'exit Back to the game');
        await type('Enter');
        assert.equal(await paused(page), false);
        await type('Escape');
        assert.equal(await menu(), 'home Resume');
      });
      await check('a gamepad moves, chooses and goes back', async () => {
        await page.evaluate(() => { window.pads[0] = { index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; });
        const tap = async (i) => {
          for (const pressed of [true, false]) {
            await page.evaluate(([i, pressed]) => { window.pads[0].buttons[i].pressed = pressed; return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(done)))); }, [i, pressed]);
          }
        };
        await page.locator('#pause nav [data-act="controls"]').focus();
        await tap(12); await tap(0);
        assert.equal(await page.evaluate(() => document.getElementById('pause').dataset.page), 'settings');
        await tap(1); await tap(1);
        assert.equal(await paused(page), false);
        await tap(9);
        assert.equal(await paused(page), true);
        await page.evaluate(() => { window.pads[0] = null; });
      });
      await page.keyboard.press('Escape');
      await page.evaluate(() => window.__game.career.toggle());   // the story's screen, off the menu in free roam
      await check('Tab stays inside the career screen', async () => assert.deepEqual(await tabStops(page, '#career', 6), []));
      await page.keyboard.press('Escape');
      await page.evaluate(() => { if (document.pointerLockElement) document.exitPointerLock(); });
      if (await paused(page)) await page.keyboard.press('Escape');
      await page.keyboard.press('m');
      await until(page, () => window.__game.fullmap.open);
      await check('Tab reaches the map buttons and stays there', async () => {
        assert.deepEqual(await tabStops(page, '#fmap', 9), []);
        assert.equal(await page.evaluate(() => document.getElementById('help').classList.contains('hidden')), true);
      });
      await page.keyboard.press('m');
      await until(page, () => !window.__game.fullmap.open);
      await check('audio stops with a lost graphics context and returns with it', async () => {
        await until(page, () => window.__game.sound.ctx.state === 'running');
        await context(page, 'loseContext');
        await until(page, () => window.__game.sound.ctx.state === 'suspended', null, 5000);
        await context(page, 'restoreContext');
        await until(page, () => window.__game.sound.ctx.state === 'running', null, 30000);   // every GPU resource uploads again first
      });
      await check('sky lighting is baked again after the restore', async () => {
        // the ambient bake alone, on a white ball: a lost bake reads as black
        const light = await page.evaluate(async () => {
          const THREE = await import('three');
          const { renderer, scene } = window.__game;
          const probe = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, .1, 10);
          probe.environment = scene.environment;
          probe.add(new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshStandardMaterial({ roughness: 1 })));
          camera.position.z = 2;
          const target = new THREE.WebGLRenderTarget(8, 8), out = new Uint8Array(4), previous = renderer.getRenderTarget();
          renderer.setRenderTarget(target); renderer.render(probe, camera);
          renderer.readRenderTargetPixels(target, 4, 4, 1, 1, out);
          renderer.setRenderTarget(previous); target.dispose();
          return out[0] + out[1] + out[2];
        });
        assert.ok(light > 60, 'ambient ' + light);
      });
      await check('no errors', () => assert.deepEqual(errors, []));
    } finally { await browser.close(); }
  },

  async warmup() {
    const { browser, context: ctx } = await launch({ width: 900, height: 500 });
    try {
      // drop the context in the first shader warm-up, the heaviest moment for a small GPU
      await ctx.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
          const gl = original.call(this, type, ...rest);
          if (this.id === 'c' && gl) window.mainContext = gl;
          return gl;
        };
        const timer = setInterval(() => {
          if (!/Preparing the city/.test(document.getElementById('loadStage')?.textContent)) return;
          clearInterval(timer);
          const ext = window.mainContext.getExtension('WEBGL_lose_context');
          ext.loseContext();
          setTimeout(() => ext.restoreContext(), 700);
        }, 0);
      });
      await check('startup survives a context lost while shaders warm up', async () => {
        const { page, errors } = await openPage(ctx, '?autostart&start=drive&map=compact&mobile=1&' + VISIT, options);
        await until(page, () => window.mainContext && document.querySelector('.fail h2')?.textContent === 'Something went wrong' ||
          (window.__boot?.ready && !document.getElementById('loading')), null, 90000);
        assert.equal(await page.evaluate(() => document.querySelector('.fail')?.innerText ?? null), null);
        await page.keyboard.down('w');
        await until(page, () => window.__game.car.speed > 3, null, 30000);
        await page.keyboard.up('w');
        assert.deepEqual(errors.filter(text => !/context lost/i.test(text)), []);
      });
    } finally { await browser.close(); }
  },

  async settings() {
    const { browser } = await launch();
    try {
      for (const [name, saved] of [
        ['wrong types', '{"sensitivity":"x","volume":"loud","bloom":null,"shake":{},"quality":"medium","sound":"no"}'],
        ['out of range', '{"sensitivity":-40,"volume":900,"bloom":1e99}'],
        ['not JSON', '[1,2'],
      ]) await check('starts with damaged settings: ' + name, async () => {
        const ctx = await browser.newContext({ viewport: { width: 900, height: 500 } });
        await ctx.addInitScript(value => { localStorage['gangapath.settings.v1'] = value; localStorage['patna.career.v1'] = '{"cash":"abc"'; }, saved);
        const { page, errors } = await visit(ctx, 'autostart&start=drive&map=compact');
        assert.equal(await page.evaluate(() => document.querySelector('.fail')?.innerText ?? null), null);
        await page.keyboard.press('Escape');
        assert.doesNotMatch(await page.locator('[data-note]').innerText(), /undefined/);
        const gain = await page.evaluate(() => window.__game.sound.volume);
        assert.ok(gain >= 0 && gain <= 1, 'volume ' + gain);
        assert.deepEqual(errors, []);
        await ctx.close();
      });
    } finally { await browser.close(); }
  },

  async touch() {
    for (const [width, height] of [[360, 640], [640, 360], [844, 390]]) {
      const { browser, context: ctx } = await launch({ width, height, mobile: true });
      try {
        const { page, errors } = await visit(ctx, 'autostart&start=drive');
        await page.evaluate(() => { for (let i = 0; i < 3; i++) window.__game.police.report('collision'); });
        await until(page, () => window.__game.police.level > 0 && document.getElementById('wantedDetail').textContent);
        await check(`${width}x${height} the police card leaves the buttons clear`, async () => assert.deepEqual(await page.evaluate(() => {
          const card = document.getElementById('wanted').getBoundingClientRect();
          return [...document.querySelectorAll('#touch button, #mapWrap, #hpBar')].filter(button => {
            const b = button.getBoundingClientRect();
            return b.width && b.left < card.right && b.right > card.left && b.top < card.bottom && b.bottom > card.top;
          }).map(button => button.dataset.tap || button.dataset.hold || button.id || button.className);
        }), []));
        await page.locator('#touch [data-tap="Pause"]').tap();
        await check(`${width}x${height} pause menu buttons keep a normal size`, async () => {
          // in game coordinates: the page is rotated on a portrait phone
          const tallest = await page.evaluate(() => Math.max(...[...document.querySelectorAll('#pause nav button')].map(b => b.offsetHeight)));
          assert.ok(tallest < 80, 'tallest ' + tallest);
        });
        await check(`${width}x${height} the controls page describes touch controls`, async () => {
          await page.locator('[data-act="controls"]').tap();
          assert.match(await page.locator('[data-pane="controls"]').innerText(), /hold to drive/i);
        });
        await check(`${width}x${height} no errors`, () => assert.deepEqual(errors, []));
      } finally { await browser.close(); }
    }
  },
};

const wanted = process.argv.slice(2);
for (const name of wanted.length ? wanted : Object.keys(areas)) { area = name; await areas[name](); }
console.log(failures.length ? `${failures.length} failed` : 'passed');
process.exitCode = failures.length ? 1 : 0;
