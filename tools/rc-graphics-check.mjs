// Release checks for draw reduction and context recovery:
//   node tools/rc-graphics-check.mjs [marine|station|restore|all]
// The same frame is rendered with and without src/render/detail-cull.js and must match.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const part = process.argv[2] || 'all';
// [name, actor x, z, look-at x, z, camera height above the ground, pixels allowed to change]
const VIEWS = {
  marine: ['?loc=marine-drive&start=drive&hour=15', [['drive', 3603, -4900, 3570, -4740], ['boring road', -432, -2572, -388, -2628], ['maidan', -120, 560, -330, 480], ['above the bridge', 3560, -4870, 3700, -5100, 60]]],
  dusk: ['?loc=marine-drive&start=drive&hour=20&weather=rain', [['drive', 3603, -4900, 3570, -4740], ['boring road', -432, -2572, -388, -2628]]],
  station: ['?loc=patna-junction&start=foot&hour=15', [['forecourt', -1792, -226, -1890, -300], ['flyover', -1700, -300, -1880, -200, 40]]],
};
const common = '&capture&debug&mode=custom&simSeed=77&q=balanced&traffic=48' ;

async function open(query) {
  const { browser, context } = await launch({ width: 1280, height: 720 });
  await context.addInitScript(() => { let n = 77; Math.random = () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296); });
  const { page, errors } = await openPage(context, query + common + '&slim=0', { sourceRoot: process.env.PATNA_BASE || undefined });
  await page.waitForFunction(() => window.__step, null, { timeout: 180000 });
  return { browser, page, errors };
}

async function compare(name) {
  const [query, views] = VIEWS[name];
  const { browser, page, errors } = await open(query);
  try {
    assert.ok(await page.evaluate(() => !!__game.scene.detailCull), 'detail culling is missing');
    if (query.includes('weather=rain')) assert.ok(await page.evaluate(() => __game.weather.wetness > .1 || __game.ENV.rain > .1), '?weather=rain is dry');
    for (const [label, x, z, lx, lz, up] of views) {
      const result = await page.evaluate(async ([x, z, lx, lz, up]) => {
        const g = __game, { scene, renderer } = g, actor = g.mode === 'car' ? g.car : g.walker;
        const place = () => { Object.assign(actor, { x, z, y: g.world.heightAt(x, z, actor.y), yaw: Math.atan2(lx - x, lz - z), speed: 0, vx: 0, vz: 0 }); };
        place(); g.camS.init = false; g.camS.yaw = actor.yaw; g.camS.uYaw = 0;
        window.__camHold = up ? c => { c.position.set(x, actor.y + up, z); c.up.set(0, 1, 0); c.lookAt(lx, actor.y + up / 4, lz); c.updateMatrixWorld(); } : null;
        const until = performance.now() + 45000, tiles = g.world.streetTiles;
        for (let i = 0; performance.now() < until; i++) {
          if (i < 130 && i % 20 === 0) place();
          g.frame(1 / 60);
          await new Promise(requestAnimationFrame);
          if (i > 200 && (!tiles || (tiles.coreReady(g.camera.position, actor) && !tiles.running.size))) break;
        }
        const now = performance.now;
        performance.now = () => 1e6;   // film grain
        const draw = (enabled) => {
          scene.detailCull.enabled = enabled;
          renderer.shadowMap.needsUpdate = true;
          let calls = 0;
          const direct = renderer.renderBufferDirect;
          renderer.renderBufferDirect = function () { calls++; return direct.apply(this, arguments); };
          g.post(scene, g.camera, g.weather.wetness, 2);
          renderer.renderBufferDirect = direct;
          const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, bytes = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
          return { calls, bytes };
        };
        const differ = (a, b) => { let n = 0, most = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d) { n++; if (d > most) most = d; } } return [n, most]; };
        for (let i = 0; i < 70; i++) draw(false);   // let the eased effects settle
        const all = draw(false), again = draw(false);
        const visible = () => { let n = 0; scene.traverse(o => { if (o.visible) n++; }); return n; };
        const before = visible(), less = draw(true), after = visible();
        performance.now = now;
        return { all: all.calls, less: less.calls, noise: differ(all.bytes, again.bytes), change: differ(all.bytes, less.bytes), restored: before === after };
      }, [x, z, lx, lz, up]);
      console.log(name, label, JSON.stringify(result));
      // Rain puddles ripple by a few levels between two renders of one frame.
      assert.ok(result.noise[0] < 200 && result.noise[1] <= 12, label + ': the reference frame is not repeatable');
      // A house hidden behind others may still have shown through a gap finer than a pixel (render/tile-bounds.js).
      assert.ok(result.change[0] < 200 && result.change[1] <= 24, label + ': culling changed the picture');
      assert.ok(result.less < result.all, label + ': nothing was saved');
      assert.ok(result.restored, label + ': visibility was not restored');
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
}

// Distant people live in a texture drawn on the GPU, and three swaps its shadow map object.
async function restore() {
  const { browser, page, errors } = await open(VIEWS.marine[0]);
  try {
    const result = await page.evaluate(async () => {
      const g = __game, { renderer, crowd, scene } = g, cards = crowd.cards;
      const run = async n => { for (let i = 0; i < n; i++) { g.frame(1 / 60); await new Promise(requestAnimationFrame); } };
      const ink = () => {
        const { target } = cards, bytes = new Uint8Array(target.width * 128 * 4);
        let n = 0;
        for (let y = 0; y + 128 <= target.height; y += 128) {
          renderer.readRenderTargetPixels(target, 0, y, target.width, 128, bytes);
          for (let i = 3; i < bytes.length; i += 4) if (bytes[i] > 40) n++;
        }
        return n;
      };
      const casters = () => {
        let n = 0;
        const direct = renderer.renderBufferDirect;
        renderer.renderBufferDirect = function (camera, s, geometry, material, mesh) { if (material.isMeshDepthMaterial && mesh.name === 'Vehicle shadow silhouette') n++; return direct.apply(this, arguments); };
        renderer.shadowMap.needsUpdate = true;
        g.frame(1 / 60);
        renderer.renderBufferDirect = direct;
        return n;
      };
      await run(200);
      const before = { ink: ink(), casters: casters(), ready: cards.rows.filter(r => r.ready).length };
      const lose = renderer.getContext().getExtension('WEBGL_lose_context');
      const event = name => new Promise(done => renderer.domElement.addEventListener(name, done, { once: true }));
      let gone = event('webglcontextlost'); lose.loseContext(); await gone;
      await new Promise(done => setTimeout(done, 300));
      gone = event('webglcontextrestored'); lose.restoreContext(); await gone;
      await run(500);
      return { before, after: { ink: ink(), casters: casters(), ready: cards.rows.filter(r => r.ready).length } };
    });
    console.log('restore', JSON.stringify(result));
    assert.ok(result.before.ink > 1000 && result.after.ink > result.before.ink * .98, 'distant people were not drawn again');
    assert.equal(result.after.ready, result.before.ready);
    assert.ok(result.before.casters > 0 && result.after.casters >= result.before.casters * .5, 'vehicle shadows were lost');
    assert.deepEqual(errors.filter(e => !/context/i.test(e)), []);
  } finally { await browser.close(); }
}

if (part === 'all') for (const name of Object.keys(VIEWS)) await compare(name);
else if (VIEWS[part]) await compare(part);
if (part === 'restore' || part === 'all') await restore();
console.log('graphics release checks passed');
