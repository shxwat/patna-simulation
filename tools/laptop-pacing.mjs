// Run serially, e.g. PATNA_BASE=/path/to/snapshot node tools/laptop-pacing.mjs drive
// The snapshot supplies src/ only. Chrome throttles CPU, not the physical GPU or RAM.
import assert from 'node:assert/strict';
import { launch, openPage } from './headless.mjs';

const mode = process.argv[2] || 'drive';
assert.ok(['drive', 'foot'].includes(mode));
// NATIVE=1 node tools/laptop-pacing.mjs drive atal-path
const native = process.env.NATIVE === '1';
const at = process.argv[3] || '';
const samples = Number(process.env.FRAMES || 480);
assert.ok(Number.isInteger(samples) && samples >= 100);
const density = process.env.DEFAULT_TRAFFIC === '1' ? '' : '&traffic=48';
const location = ['station', 'mahavir-mandir'].includes(at) ? 'patna-junction' : 'marine-drive';
const target = '?debug&autostart&start=' + mode +
  '&live=0&mode=custom&hour=15&weather=clear&simSeed=77' + density + '&q=balanced&loc=' + location +
  (at ? '&at=' + encodeURIComponent(at) : '') + (native ? '' : '&laptop=1');
const { browser, context } = await launch(native ? { width: 1800, height: 1050, scale: 2 } : { width: 1280, height: 720 });
try {
  await context.addInitScript(native => {
    let seed = 77;
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    if (native) return;
    Object.defineProperty(navigator, 'deviceMemory', { get: () => 4 });
    Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 });
  }, native);
  const { page, errors } = await openPage(context, target, { sourceRoot: process.env.PATNA_BASE });
  await page.waitForFunction(() => window.__game && !document.querySelector('#loading'), null, { timeout: 120000 });
  const cdp = await context.newCDPSession(page);
  if (!native) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 3 });
  await page.evaluate(async () => {
    for (let i = 0; i < 120; i++) await new Promise(requestAnimationFrame);
  });
  await page.keyboard.down('w');
  const result = await page.evaluate(async count => {
    const game = window.__game;
    const actor = game.mode === 'car' ? game.car : game.walker;
    const { x, z } = actor;
    const frames = [];
    let last = performance.now(), previous = game.renderer.info.render.frame, skipped = 0;
    while (frames.length < count && skipped < 480) {
      await new Promise(requestAnimationFrame);
      // Count presented game frames, not idle browser callbacks.
      const frame = game.renderer.info.render.frame;
      if (previous === frame) { skipped++; continue; }
      previous = frame;
      const now = performance.now();
      frames.push(now - last);
      last = now;
    }
    if (frames.length < count) throw new Error("Renderer stalled");
    frames.sort((a, b) => a - b);
    const fps = times => 1000 * times.length / times.reduce((sum, time) => sum + time, 0);
    return {
      samples: count, skipped, x, z, mode: game.mode, distance: Math.hypot(actor.x - x, actor.z - z),
      fps: fps(frames), low: fps(frames.slice(-Math.ceil(count / 100))),
      p95: frames[Math.ceil(count * .95) - 1], p99: frames[Math.ceil(count * .99) - 1],
      max: frames.at(-1), pace: game.pacing,
    };
  }, samples);
  console.log(JSON.stringify({ target, ...result, errors }));
  assert.deepEqual(errors, []);
  assert.equal(result.mode, mode === 'drive' ? 'car' : 'foot');
  assert.ok(result.distance > 1, 'No movement');
} finally {
  await browser.close();
}
